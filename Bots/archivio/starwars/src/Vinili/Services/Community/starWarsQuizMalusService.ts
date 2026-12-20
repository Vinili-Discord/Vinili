/**
 * Stato/annuncio/freeze malus quiz Star Wars.
 */
"use strict";

const __path = require("path") as typeof import("path");
const __eventCoreVinili = (rel: string) => __path.join(__path.resolve(__dirname, "../../../../../../src/Vinili"), rel);

const { EmbedBuilder } = require("discord.js") as typeof import("discord.js");
const { SiteDocument, SITE_DOCUMENT_TYPE, ActivityUserProfile } = require(__eventCoreVinili(
  "Community/schemas/communitySchemas",
));
const IDs = require(__eventCoreVinili("Config/ids"));
const { listQuizMalus, getQuizMalus, pickRandomQuizMalus } = require("../../Utils/Eventi/starWarsQuizMalusCatalog") as typeof import("../../Utils/Eventi/starWarsQuizMalusCatalog");
const {
  applyMalusToQuizDisplay,
  applyMalusToDisplayText,
} = require("../../Utils/Eventi/starWarsQuizMalusTransforms") as typeof import("../../Utils/Eventi/starWarsQuizMalusTransforms");
const {
  isStarWarsEventLive,
  resolveStarWarsEventConfig,
  getTestGuildIdSafe,
} = require("../../Utils/Eventi/starWarsEventConfig") as typeof import("../../Utils/Eventi/starWarsEventConfig");
const { canPostStarWarsToGuildChat, getRuntimeFlags } = require("../../Utils/Eventi/starWarsRuntimeGate") as typeof import("../../Utils/Eventi/starWarsRuntimeGate");
const {
  SW_MALUS_INTERVAL_MS,
  isWithinStarWarsMalusHours,
  assessStarWarsSpawnActivity,
} = require("../../Utils/Minigames/starWarsMinigameHooks") as typeof import("../../Utils/Minigames/starWarsMinigameHooks");
const { MINIGAME_EMBED_COLOR } = require(__eventCoreVinili("Minigames/services/minigameEmbeds"));
const {
  injectMinigameRolePingIntoBody,
} = require(__eventCoreVinili("Minigames/services/minigameDiscord"));
const {
  sendMinigameRolePing,
  takePendingMinigameRolePing,
  clearRolePingSentThisStart,
  clearPersistedRolePing,
  deleteOrphanMinigameRolePing,
} = require(__eventCoreVinili("Minigames/services/minigameRolePing"));
const { getConfig } = require(__eventCoreVinili("Minigames/services/minigameConfig"));
const { buildVcRichFromClassicFields } = require(__eventCoreVinili("../shared/embeds/vcPageEmbedV2"));
const { E } = require(__eventCoreVinili("../shared/emojis/emojiCatalog"));

function commemorativeEventRoleId() {
  return normalizeId(IDs.roles?.StarWarsEventParticipant || "1572319166638194779");
}

const DOC_TYPE = SITE_DOCUMENT_TYPE.STARWARS_EVENT_STATE;
const OWNER = "__starwars_quiz_malus__";
const DEDUPE = "sw_quiz_malus_active";
const LOOP_DEDUPE = "sw_quiz_malus_loop";
const SW_FACTION_PATH = "profile.events.starwars.factionId";
/** Safety cap: se nessun minigame parte, scade comunque. */
const DEFAULT_DURATION_MS = 20 * 60 * 1000;
const MALUS_INTERVAL_MS = SW_MALUS_INTERVAL_MS;
/** Se il due è scaduto durante un restart, non flood: aspetta almeno 1s poi un tick. */
const MALUS_LOOP_MIN_DELAY_MS = 1_000;

const loopState = new WeakSet();

function normalizeId(v?) {
  return String(v || "").trim();
}

function safeInt(v?, fb = 0) {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) ? Math.max(0, n) : fb;
}

function factionLabel(fid?) {
  const f = normalizeId(fid).toLowerCase();
  if (f === "repubblica") return "Republic";
  if (f === "separatisti") return "Separatists";
  if (f === "ribellione") return "Rebellion";
  if (f === "impero") return "Galactic Empire";
  if (f === "nuova_repubblica") return "New Republic";
  if (f === "nuovo_ordine") return "First Order";
  return f || "unknown";
}

function walletGuildId(client?) {
  try {
    const fromCfg = normalizeId(client?.config?.mainGuildId);
    if (fromCfg) return fromCfg;
  } catch (_) {}
  return normalizeId(IDs.guilds?.main);
}

/** Guild Discord malus/chat: sempre main (mai dirottare sul test). */
function eventDiscordGuildId(_client?) {
  return normalizeId(IDs.guilds?.main);
}

function remapChannelForGuild(guildId?, channelId?) {
  const gid = normalizeId(guildId);
  const base = normalizeId(channelId);
  if (!gid || !base) return base;
  try {
    const { remapChannelIdForGuild, isTestMirrorGuild } = require(__eventCoreVinili(
      "Config/testGuildMirrorRemap",
    )) as typeof import("../../../../../../src/Vinili/Config/testGuildMirrorRemap");
    if (isTestMirrorGuild(gid)) return remapChannelIdForGuild(gid, base) || base;
  } catch (_) {}
  return base;
}

function chatChannelId(client?, guildId?) {
  const base = normalizeId(IDs.channels?.chat);
  const gid = normalizeId(guildId) || eventDiscordGuildId(client);
  return remapChannelForGuild(gid, base);
}

async function getActiveMalusDoc() {
  const doc = await SiteDocument.findOne({ docType: DOC_TYPE, ownerId: OWNER, dedupeKey: DEDUPE })
    .lean()
    .catch(() => null);
  const payload = doc?.payload && typeof doc.payload === "object" ? doc.payload : null;
  if (!payload || payload.status !== "active") return null;
  const endsAt = Date.parse(String(payload.endsAt || ""));
  if (Number.isFinite(endsAt) && endsAt <= Date.now()) {
    await clearActiveMalus("expired");
    return null;
  }
  return payload;
}

async function setActiveMalus(payload?) {
  const guildId = normalizeId(payload?.guildId) || eventDiscordGuildId() || "0";
  await SiteDocument.findOneAndUpdate(
    { docType: DOC_TYPE, ownerId: OWNER, dedupeKey: DEDUPE },
    {
      $set: { payload, updatedAt: new Date(), guildId },
      $setOnInsert: { docType: DOC_TYPE, ownerId: OWNER, dedupeKey: DEDUPE },
    },
    { upsert: true },
  ).catch(() => null);
}

async function clearActiveMalus(reason = "cleared") {
  await SiteDocument.findOneAndUpdate(
    { docType: DOC_TYPE, ownerId: OWNER, dedupeKey: DEDUPE },
    {
      $set: {
        "payload.status": "ended",
        "payload.endedReason": String(reason || "").slice(0, 40),
        "payload.endedAt": new Date().toISOString(),
        updatedAt: new Date(),
      },
    },
  ).catch(() => null);
}

async function getMalusLoopState() {
  const doc = await SiteDocument.findOne({ docType: DOC_TYPE, ownerId: OWNER, dedupeKey: LOOP_DEDUPE })
    .lean()
    .catch(() => null);
  const payload = doc?.payload && typeof doc.payload === "object" ? doc.payload : null;
  return payload;
}

async function setMalusNextDueAt(nextDueAtMs?) {
  const ms = Number(nextDueAtMs);
  if (!Number.isFinite(ms) || ms <= 0) return;
  const guildId = eventDiscordGuildId() || normalizeId(IDs.guilds?.main) || "0";
  await SiteDocument.findOneAndUpdate(
    { docType: DOC_TYPE, ownerId: OWNER, dedupeKey: LOOP_DEDUPE },
    {
      $set: {
        payload: {
          nextDueAt: new Date(ms).toISOString(),
          intervalMs: MALUS_INTERVAL_MS,
          updatedAt: new Date().toISOString(),
        },
        updatedAt: new Date(),
        guildId,
      },
      $setOnInsert: { docType: DOC_TYPE, ownerId: OWNER, dedupeKey: LOOP_DEDUPE },
    },
    { upsert: true },
  ).catch(() => null);
}

/** Attesa residua dal due persistito (restart-safe). Overdue → delay minimo. */
async function resolveMalusLoopDelayMs() {
  const now = Date.now();
  const state = await getMalusLoopState();
  let due = Date.parse(String(state?.nextDueAt || ""));
  if (!Number.isFinite(due) || due <= 0) {
    /* Bootstrap: continua la cadenza dall'ultimo spawn, non riparti da 45m pieni. */
    const last = await SiteDocument.findOne({ docType: DOC_TYPE, ownerId: OWNER, dedupeKey: DEDUPE })
      .lean()
      .catch(() => null);
    const lastStart = Date.parse(String(last?.payload?.startedAt || ""));
    if (Number.isFinite(lastStart) && lastStart > 0) {
      due = lastStart + MALUS_INTERVAL_MS;
    } else {
      due = now + MALUS_INTERVAL_MS;
    }
    await setMalusNextDueAt(due);
  }
  return Math.max(MALUS_LOOP_MIN_DELAY_MS, due - now);
}

async function listFactionMembers(client?, factionIds = ["repubblica", "separatisti"]) {
  const gids = [...new Set([walletGuildId(client), normalizeId(IDs.guilds?.main)].filter(Boolean))];
  const wanted = new Set((Array.isArray(factionIds) ? factionIds : []).map((f) => normalizeId(f).toLowerCase()).filter(Boolean));
  const rows = await ActivityUserProfile.find({
    guildId: gids.length === 1 ? gids[0] : { $in: gids },
    [SW_FACTION_PATH]: { $in: [...wanted] },
  })
    .select({
      userId: 1,
      [SW_FACTION_PATH]: 1,
      "profile.totals.messagesDaily": 1,
      "profile.totals.messagesDailyKey": 1,
      "profile.totals.messagesWeekly": 1,
      "profile.totals.messagesWeeklyKey": 1,
      "profile.totals.voiceDailySeconds": 1,
      "profile.totals.voiceDailyKey": 1,
      "profile.totals.voiceWeeklySeconds": 1,
      "profile.totals.voiceWeeklyKey": 1,
    })
    .lean()
    .catch(() => []);

  const { getDayKey, getWeekKey } = require(__eventCoreVinili("Community/services/activityTime")) as typeof import("../../../../../../src/Vinili/Community/services/activityTime");
  const dayKey = String(getDayKey(new Date()));
  const weekKey = String(getWeekKey(new Date()));
  const byUser = new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    const uid = normalizeId(row?.userId);
    const fid = normalizeId(row?.profile?.events?.starwars?.factionId || row?.[SW_FACTION_PATH]).toLowerCase();
    if (!uid || !wanted.has(fid)) continue;
    /* attività recente, non l'esperienza di sempre (prima vinceva sempre chi aveva più EXP in assoluto):
       oggi conta il doppio della settimana; contatori di giorni/settimane vecchie = 0 */
    const t = row?.profile?.totals || {};
    const oggi = (v?, k?) => (String(k || "") === dayKey ? safeInt(v) : 0);
    const sett = (v?, k?) => (String(k || "") === weekKey ? safeInt(v) : 0);
    const activity =
      2 * (oggi(t.messagesDaily, t.messagesDailyKey) + Math.floor(oggi(t.voiceDailySeconds, t.voiceDailyKey) / 120)) +
      sett(t.messagesWeekly, t.messagesWeeklyKey) +
      Math.floor(sett(t.voiceWeeklySeconds, t.voiceWeeklyKey) / 120);
    const prev = byUser.get(uid);
    if (!prev || activity > prev.activity) byUser.set(uid, { userId: uid, factionId: fid, activity });
  }
  return [...byUser.values()];
}

/**
 * Freeze 1 più attivo + (count-1) random nella fazione.
 * Campo (sospensione) = globale su ogni fazione; Hansicle = una sola fazione.
 */
/** «Attivi» degli ultimi malus (uno per fazione): il prossimo non ripesca subito gli stessi. */
const lastActiveIds = new Set<string>();

function pickFreezeTargetsForFaction(members?, count = 3) {
  const list = (Array.isArray(members) ? members : []).slice();
  if (!list.length) {
    return { userIds: [], activeUserId: null, randomUserIds: [] };
  }
  list.sort((a, b) => b.activity - a.activity || a.userId.localeCompare(b.userId));
  /* «attivo»: a caso tra i 5 più attivi (chi è più attivo ha più probabilità), non sempre il primo;
     chi era l'attivo del malus precedente viene saltato se c'è qualcun altro */
  const top = list.filter((m) => m.activity > 0).slice(0, 5);
  const pool = top.length > 1 ? top.filter((m) => !lastActiveIds.has(m.userId)) : top;
  const scelta = pool.length ? pool : top.length ? top : list;
  const pesi = scelta.map((m, i) => Math.max(1, m.activity) * (scelta.length - i));
  let r = Math.random() * pesi.reduce((a, b) => a + b, 0);
  let activeUserId = scelta[0].userId;
  for (let i = 0; i < scelta.length; i += 1) {
    r -= pesi[i];
    if (r <= 0) {
      activeUserId = scelta[i].userId;
      break;
    }
  }
  lastActiveIds.add(activeUserId);
  if (lastActiveIds.size > 4) lastActiveIds.delete(lastActiveIds.values().next().value);
  const rest = list.filter((m) => m.userId !== activeUserId);
  for (let i = rest.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = rest[i];
    rest[i] = rest[j];
    rest[j] = t;
  }
  const needRandom = Math.max(0, count - 1);
  const randomUserIds = rest.slice(0, needRandom).map((m) => m.userId);
  return {
    userIds: [activeUserId, ...randomUserIds],
    activeUserId,
    randomUserIds,
  };
}

async function buildFreezeSelection(client?, malusId?) {
  const members = await listFactionMembers(client);
  const byFaction = { repubblica: [], separatisti: [] };
  for (const m of members) {
    if (byFaction[m.factionId]) byFaction[m.factionId].push(m);
  }
  const frozenUserIds = [];
  const frozenByFaction = {};
  const freezeDetailByFaction = {};
  let focusFaction = null;

  // Invertito: Congelamento ↔ Campo
  // Congelamento = per fazione (1+2 su ogni fazione)
  // Campo = globale (1+2 su una sola fazione)
  if (malusId === "hansicle") {
    for (const f of ["repubblica", "separatisti"]) {
      const picked = pickFreezeTargetsForFaction(byFaction[f], 3);
      if (picked.userIds.length) {
        frozenByFaction[f] = picked.userIds;
        freezeDetailByFaction[f] = picked;
        frozenUserIds.push(...picked.userIds);
      }
    }
  } else if (malusId === "sospensione") {
    const factions = ["repubblica", "separatisti"].filter((f) => byFaction[f]?.length);
    focusFaction = factions[Math.floor(Math.random() * factions.length)] || null;
    if (focusFaction) {
      const picked = pickFreezeTargetsForFaction(byFaction[focusFaction], 3);
      frozenByFaction[focusFaction] = picked.userIds;
      freezeDetailByFaction[focusFaction] = picked;
      frozenUserIds.push(...picked.userIds);
    }
  }

  return {
    frozenUserIds: [...new Set(frozenUserIds)],
    frozenByFaction,
    freezeDetailByFaction,
    focusFaction,
  };
}

function isUserFrozenByPayload(payload?, userId?) {
  const uid = normalizeId(userId);
  if (!uid || !payload) return false;
  const list = Array.isArray(payload.frozenUserIds) ? payload.frozenUserIds : [];
  return list.map(normalizeId).includes(uid);
}

async function isUserFrozenForQuiz(userId?) {
  const active = await getActiveMalusDoc();
  if (!active) return false;
  return isUserFrozenByPayload(active, userId);
}

function buildMalusAnnounceLines(def?, payload?) {
  const short = String(def?.short || "").trim();
  const lines = [
    `${E.VC_EXP} **Malus attivo:** ${short || def?.title || "effetto speciale"}`,
    String(def?.description || "").trim(),
  ].filter(Boolean);

  if (def?.id === "hansicle") {
    lines.push(`> ${E.VC_Flame} Ambito: **per fazione**`);
  }
  if (payload?.focusFaction && (def?.id === "sospensione" || def?.id === "geonosiana")) {
    lines.push(
      def.id === "sospensione"
        ? `> ${E.VC_Flame} Ambito: **globale**`
        : `> ${E.VC_Flame} Fazione bersaglio: **${factionLabel(payload.focusFaction)}**`,
    );
  }

  if (payload?.freezeDetailByFaction && typeof payload.freezeDetailByFaction === "object") {
    for (const [fid, detail] of Object.entries(payload.freezeDetailByFaction)) {
      const d = detail || {};
      const active = d.activeUserId ? `<@${d.activeUserId}>` : null;
      const randoms = (Array.isArray(d.randomUserIds) ? d.randomUserIds : []).map((id) => `<@${id}>`);
      const parts = [];
      if (active) parts.push(`attivo ${active}`);
      if (randoms.length) parts.push(`random ${randoms.join(", ")}`);
      if (parts.length) lines.push(`🧊 **${factionLabel(fid)}:** ${parts.join(" · ")}`);
    }
  } else if (payload?.frozenByFaction && typeof payload.frozenByFaction === "object") {
    for (const [fid, ids] of Object.entries(payload.frozenByFaction)) {
      const mentions = (Array.isArray(ids) ? ids : []).map((id) => `<@${id}>`).join(", ");
      if (mentions) lines.push(`🧊 **${factionLabel(fid)}:** ${mentions}`);
    }
  }

  lines.push(
    `> ${E.VC_pixeltime} Vale per **il prossimo minigame**, poi sparisce.`,
    `> ${E.VC_Winner} Guarda le tue statistiche dei minigiochi nel [tuo profilo](https://www.viniliecaffe.it/profilo/).`,
  );
  return lines;
}

function buildMalusAnnounceEmbed(def?, payload?, _durationMs?) {
  const lines = buildMalusAnnounceLines(def, payload);
  const embed = new EmbedBuilder()
    .setColor(MINIGAME_EMBED_COLOR)
    .setTitle(`${def.title} ${E.VC_Exclamation}`)
    .setDescription(lines.join("\n"));
  if (def?.artUrl) embed.setImage(String(def.artUrl));
  return embed;
}

/** Annuncio malus in Components V2 (stesso schema della “sequenza svanita”) + art CDN. */
async function buildMalusAnnounceV2Payload(def?, payload?, guildId?) {
  const lines = buildMalusAnnounceLines(def, payload);
  const artUrl = String(def?.artUrl || "").trim();
  let imageUrl = artUrl;
  let files = [];
  if (artUrl) {
    try {
      const { fetchRawImageAttachment } = require(__eventCoreVinili("Minigames/services/minigameImages"));
      const att = await fetchRawImageAttachment(artUrl, `malus-${def.id}.jpg`);
      if (att) {
        files = [att];
        imageUrl = `attachment://${att.name}`;
      }
    } catch (err) {
      global.logger?.warn?.("[SW Malus] art fetch:", err?.message || err);
    }
  } else {
    global.logger?.warn?.("[SW Malus] missing artUrl for", def?.id);
  }

  const body = buildVcRichFromClassicFields({
    guildId: guildId || payload?.guildId || "",
    color: MINIGAME_EMBED_COLOR,
    title: `${def.title} ${E.VC_Exclamation}`,
    description: lines.join("\n"),
    imageUrl,
    files,
  });
  return body;
}

async function announceAndActivateMalus(client?, { malusId = null, channelId = null, durationMs = DEFAULT_DURATION_MS, force = false } = {}) {
  const guildId = eventDiscordGuildId(client);
  /* Hard gate: niente malus in chat pubblica del MAIN finché publicEnabled=false. */
  if (!canPostStarWarsToGuildChat(client, guildId)) {
    return { ok: false, error: "main_locked" };
  }
  if (!force && !isStarWarsEventLive(client, new Date(), guildId)) {
    return { ok: false, error: "event_off" };
  }
  const existing = await getActiveMalusDoc();
  if (existing && !force) return { ok: false, error: "already_active", payload: existing };

  const def = malusId ? getQuizMalus(malusId) : pickRandomQuizMalus(existing?.malusId);
  if (!def) return { ok: false, error: "unknown_malus" };

  const chId = normalizeId(channelId) || chatChannelId(client, guildId);
  const channel =
    client?.channels?.cache?.get(chId) || (await client?.channels?.fetch?.(chId).catch(() => null));
  if (!channel?.isTextBased?.()) return { ok: false, error: "no_channel" };

  const channelGuildId = normalizeId(channel.guildId || channel.guild?.id);
  if (channelGuildId && !canPostStarWarsToGuildChat(client, channelGuildId)) {
    return { ok: false, error: "main_locked_channel" };
  }

  let freeze = { frozenUserIds: [], frozenByFaction: {}, freezeDetailByFaction: {}, focusFaction: null };
  if (def.freezesUsers) {
    freeze = await buildFreezeSelection(client, def.id);
  }
  let geoFaction = null;
  if (def.teamWin) {
    const members = await listFactionMembers(client);
    const factions = [...new Set(members.map((m) => m.factionId))].filter(Boolean);
    geoFaction = factions[Math.floor(Math.random() * factions.length)] || "repubblica";
  }

  const dur = Math.max(60_000, Number(durationMs) || DEFAULT_DURATION_MS);
  const now = Date.now();
  const payload: Record<string, any> = {
    status: "active",
    malusId: def.id,
    title: def.title,
    guildId,
    channelId: chId,
    startedAt: new Date(now).toISOString(),
    endsAt: new Date(now + dur).toISOString(),
    oneShot: true,
    attachedToGame: false,
    announceMessageId: null as string | null,
    frozenUserIds: freeze.frozenUserIds,
    frozenByFaction: freeze.frozenByFaction,
    freezeDetailByFaction: freeze.freezeDetailByFaction,
    focusFaction: freeze.focusFaction || geoFaction,
    geoFactionId: geoFaction,
  };

  let msg = null;
  try {
    /* Ping ruolo commemorativo SW (partecipante evento), stesso anti-doppione dei minigiochi. */
    const cfg = getConfig(client) || {};
    await sendMinigameRolePing(channel, { ...cfg, guildId }, commemorativeEventRoleId());
    const ping = takePendingMinigameRolePing(channel.id) || "";
    let body = await buildMalusAnnounceV2Payload(def, payload, guildId);
    if (ping) body = injectMinigameRolePingIntoBody(body, ping);
    msg = await channel.send(body).catch((err?) => {
      global.logger?.warn?.("[SW Malus] v2 send failed, classic fallback:", err?.message || err);
      return null;
    });
    if (!msg) {
      /* Fallback classico se V2 fallisce (permessi/API). */
      const embed = buildMalusAnnounceEmbed(def, payload, dur);
      const content = ping || undefined;
      const roles = [...String(ping).matchAll(/<@&(\d{16,22})>/g)].map((m) => m[1]);
      msg = await channel
        .send({
          content,
          embeds: [embed],
          allowedMentions: roles.length ? { parse: [], roles } : { parse: [] },
        })
        .catch(() => null);
    }
  } finally {
    try {
      clearRolePingSentThisStart(channel.id);
    } catch (_) {}
  }

  if (!msg?.id) {
    /* ping mandato ma annuncio fallito/interrotto → togli il messaggio orfano; niente malus attivo silenzioso */
    await deleteOrphanMinigameRolePing(channel).catch(() => null);
    return { ok: false, error: "announce_failed", def };
  }

  payload.announceMessageId = msg.id;
  await setActiveMalus(payload);
  /* annuncio ok: tieni il ping in chat, ma togli il tracking così un riavvio non lo cancella come orfano */
  await clearPersistedRolePing(channel.id).catch(() => null);

  return { ok: true, payload, def, messageId: msg.id };
}

/** Peek senza agganciarsi: per trasformare il display prima dell'invio. */
async function peekActiveMalus(client?) {
  void client;
  const active = await getActiveMalusDoc();
  if (!active) return null;
  const def = getQuizMalus(active.malusId);
  if (!def) return null;
  return { ...active, def };
}

async function resolveMalusForQuizStart(client?) {
  const active = await peekActiveMalus(client);
  if (!active) return null;
  if (!active.attachedToGame) {
    active.attachedToGame = true;
    await setActiveMalus(active);
  }
  return active;
}

/** Marca il malus come agganciato al minigame appena partito (one-shot). */
async function attachMalusToStartedGame(client?, gameType?) {
  const active = await peekActiveMalus(client);
  if (!active) return null;
  if (!active.attachedToGame) {
    active.attachedToGame = true;
    active.attachedGameType = String(gameType || "");
    await setActiveMalus(active);
  } else if (gameType && !active.attachedGameType) {
    active.attachedGameType = String(gameType || "");
    await setActiveMalus(active);
  }
  return active;
}

/** Campi da mergeare su payload round speciali / game state. */
function buildMalusPayloadFields(malus?) {
  if (!malus) return {};
  return {
    malusId: malus.malusId || null,
    malusTitle: malus.def?.title || malus.title || null,
    frozenUserIds: Array.isArray(malus.frozenUserIds) ? malus.frozenUserIds.map(normalizeId).filter(Boolean) : [],
    geoFactionId: malus.geoFactionId || malus.focusFaction || null,
    geonosianCorrectIds: Array.isArray(malus.geonosianCorrectIds) ? malus.geonosianCorrectIds : [],
    swMalusAttached: true,
  };
}

/** Peek + attach one-shot per qualsiasi minigame (classici e speciali Discord). */
async function bindActiveMalus(client?, gameType?) {
  const malus = await peekActiveMalus(client);
  if (!malus) return null;
  await attachMalusToStartedGame(client, gameType);
  return malus;
}

function malusGameFromPayload(payload?) {
  if (!payload || typeof payload !== "object") return null;
  if (!payload.malusId && !payload.swMalusAttached) return null;
  return {
    malusId: payload.malusId || null,
    malusTitle: payload.malusTitle || null,
    frozenUserIds: Array.isArray(payload.frozenUserIds) ? payload.frozenUserIds : [],
    geoFactionId: payload.geoFactionId || payload.focusFaction || null,
    geonosianCorrectIds: Array.isArray(payload.geonosianCorrectIds) ? payload.geonosianCorrectIds : [],
    swMalusAttached: Boolean(payload.swMalusAttached || payload.malusId),
  };
}

/** Copia i campi malus sullo stato in-memory del minigame. */
function stampMalusOntoGame(game?, malus?) {
  if (!game || !malus) return game;
  const fields = buildMalusPayloadFields(malus);
  game.swMalusAttached = true;
  game.malusId = game.malusId || fields.malusId || null;
  game.malusTitle = game.malusTitle || fields.malusTitle || null;
  game.frozenUserIds = Array.isArray(fields.frozenUserIds) ? fields.frozenUserIds : Array.isArray(game.frozenUserIds) ? game.frozenUserIds : [];
  game.geoFactionId = game.geoFactionId || fields.geoFactionId || null;
  if (!Array.isArray(game.geonosianCorrectIds)) game.geonosianCorrectIds = [];
  return game;
}

/** Dopo fine minigame: se il malus era one-shot e agganciato, chiudi. */
async function consumeMalusAfterGame(game?) {
  try {
    const active = await getActiveMalusDoc();
    if (!active) return false;
    const gameHadMalus = Boolean(game?.malusId) || Boolean(game?.swMalusAttached);
    if (active.oneShot && (active.attachedToGame || gameHadMalus)) {
      await clearActiveMalus("consumed_one_shot");
      return true;
    }
  } catch (err) {
    global.logger?.warn?.("[SW Quiz Malus] consume:", err?.message || err);
  }
  return false;
}

function applyActiveMalusToPrepared(prepared?, malus?) {
  if (!prepared || !malus?.def?.transformsText) {
    return {
      displayQuestion: prepared?.question,
      displayChoices: prepared?.choices || [],
      malusId: malus?.malusId || null,
    };
  }
  const transformed = applyMalusToQuizDisplay(malus.malusId, prepared.question, prepared.choices || []);
  return {
    displayQuestion: transformed.question,
    displayChoices: transformed.choices,
    malusId: malus.malusId,
  };
}

/** Applica malus testo a una o più stringhe di display (risposte canoniche restano intatte). */
function applyMalusToTextLines(malus?, lines = []) {
  const id = normalizeId(malus?.malusId || malus?.def?.id).toLowerCase();
  const transforms = Boolean(malus?.def?.transformsText) || ["yoda", "spotchka", "cortocircuito", "jarjar"].includes(id);
  if (!transforms || !id) {
    return Array.isArray(lines) ? lines.map((l) => String(l ?? "")) : [];
  }
  return (Array.isArray(lines) ? lines : []).map((l) => applyMalusToDisplayText(id, String(l ?? "")));
}

function applyMalusToSingleText(malus?, text?) {
  return applyMalusToTextLines(malus, [text])[0] || String(text || "");
}

/**
 * Gestione risposta con malus: freeze / mente geonosiana.
 * @returns {{ blocked?: boolean, pendingTeam?: boolean, teamReady?: boolean, correctUserIds?: string[] } | null}
 */
async function evaluateStarWarsQuizAnswerGates(message?, game?, isCorrect?) {
  const uid = normalizeId(message?.author?.id);
  if (!uid) return null;

  const malusId = normalizeId(game?.malusId).toLowerCase();
  if (Array.isArray(game.frozenUserIds) && game.frozenUserIds.map(normalizeId).includes(uid)) {
    await message.react("🧊").catch(() => null);
    return { blocked: true };
  }
  // Mongo freeze solo con malus freeze (o freeze list già sul game sopra)
  if (malusId === "hansicle" || malusId === "sospensione") {
    if (await isUserFrozenForQuiz(uid)) {
      await message.react("🧊").catch(() => null);
      return { blocked: true };
    }
  }

  if (!malusId) return null;
  if (!isCorrect) return null;

  if (malusId === "geonosiana") {
    const needFaction = normalizeId(game.geoFactionId || game.malusFocusFaction).toLowerCase();
    const { getStarWarsWallet } = require("./starWarsEventWalletService") as typeof import("./starWarsEventWalletService");
    let userFaction = "";
    for (const gid of [...new Set([walletGuildId(message.client), normalizeId(IDs.guilds?.main), normalizeId(message.guildId)].filter(Boolean))]) {
      const wallet = await getStarWarsWallet(gid, uid);
      userFaction = normalizeId(wallet?.factionId).toLowerCase();
      if (userFaction) break;
    }
    /* l'altra fazione risponde normalmente: chi indovina vince da solo */
    if (!needFaction || userFaction !== needFaction) return null;
    /* risposta giusta della fazione del malus: sparisce subito (anche da +snipe), così nessuno la copia */
    const nascondi = async () => {
      try {
        const { deleteMinigameMessageQuietly } = require(__eventCoreVinili("Minigames/services/minigameCooldowns"));
        await deleteMinigameMessageQuietly(message);
      } catch (_) {}
    };
    const set = new Set((Array.isArray(game.geonosianCorrectIds) ? game.geonosianCorrectIds : []).map(normalizeId).filter(Boolean));
    if (set.has(uid)) {
      if (set.size >= 3) {
        game.geonosianTeamReady = true;
        return { teamReady: true, correctUserIds: [...set] };
      }
      await nascondi();
      return { pendingTeam: true, correctUserIds: [...set] };
    }
    set.add(uid);
    game.geonosianCorrectIds = [...set];
    if (set.size < 3) {
      await nascondi();
      await message.channel
        ?.send({
          content: `🧠 Mente Geonosiana: **${set.size}/3** risposte corrette della **${factionLabel(needFaction)}** (<@${uid}> ce l'ha fatta).`,
          allowedMentions: { users: [] },
        })
        .catch(() => null);
      return { pendingTeam: true, correctUserIds: [...set] };
    }
    game.geonosianTeamReady = true;
    return { teamReady: true, correctUserIds: [...set] };
  }

  return null;
}

async function maybeAnnounceRandomMalus(client?) {
  const guildId = eventDiscordGuildId(client);
  if (!canPostStarWarsToGuildChat(client, guildId)) {
    /* Se un malus era partito per errore sul main, spegnilo subito. */
    const leaked = await getActiveMalusDoc();
    if (leaked) await clearActiveMalus("main_locked");
    return { ok: false, error: "main_locked" };
  }
  /* Sul test: niente auto-loop (ogni 45m). Solo +swspawn / force. */
  const testId = normalizeId(getTestGuildIdSafe() || IDs.guilds?.test);
  if (testId && guildId === testId && !getRuntimeFlags(client).previewAutoSpawn) {
    return { ok: false, error: "test_manual_only" };
  }
  if (!isStarWarsEventLive(client, new Date(), guildId)) return { ok: false, error: "event_off" };
  if (!isWithinStarWarsMalusHours()) return { ok: false, error: "outside_hours" };
  const active = await getActiveMalusDoc();
  if (active) return { ok: false, error: "already_active" };
  /* Stesso gate dei minigame: chat abbastanza viva + entrambe le fazioni (solo messaggi). */
  try {
    const cfg = getConfig(client) || {};
    const swAct = await assessStarWarsSpawnActivity(client, {
      ...cfg,
      channelId: normalizeId(cfg.channelId) || chatChannelId(client, guildId),
      guildId,
      starWarsEventLive: true,
    });
    if (!swAct?.ok) {
      return {
        ok: false,
        error: "insufficient_activity",
        reason: swAct?.reason || "unknown",
        band: swAct?.band,
        count: swAct?.count,
        minMessages: swAct?.minMessages,
        present: swAct?.present,
      };
    }
  } catch (err) {
    global.logger?.warn?.("[SW Quiz Malus] activity gate:", (err as any)?.message || err);
    return { ok: false, error: "activity_gate_error" };
  }
  return announceAndActivateMalus(client, { force: false });
}

function startStarWarsQuizMalusLoop(client?) {
  if (!client || loopState.has(client)) return;
  loopState.add(client);
  const schedule = () => {
    void (async () => {
      let wait = MALUS_INTERVAL_MS;
      try {
        wait = await resolveMalusLoopDelayMs();
      } catch (err) {
        global.logger?.warn?.("[SW Quiz Malus] schedule read:", err?.message || err);
        wait = MALUS_INTERVAL_MS;
      }
      const t = setTimeout(async () => {
        /* Persisti subito il prossimo due: un restart a metà tick non azzera i 45m. */
        try {
          await setMalusNextDueAt(Date.now() + MALUS_INTERVAL_MS);
        } catch (err) {
          global.logger?.warn?.("[SW Quiz Malus] schedule write:", err?.message || err);
        }
        try {
          await maybeAnnounceRandomMalus(client);
        } catch (err) {
          global.logger?.warn?.("[SW Quiz Malus] tick:", err?.message || err);
        }
        schedule();
      }, wait);
      t.unref?.();
    })();
  };
  schedule();
}

export = {
  DEFAULT_DURATION_MS,
  MALUS_INTERVAL_MS,
  listQuizMalus,
  getQuizMalus,
  getActiveMalusDoc,
  clearActiveMalus,
  announceAndActivateMalus,
  peekActiveMalus,
  resolveMalusForQuizStart,
  attachMalusToStartedGame,
  bindActiveMalus,
  buildMalusPayloadFields,
  malusGameFromPayload,
  stampMalusOntoGame,
  consumeMalusAfterGame,
  applyActiveMalusToPrepared,
  applyMalusToTextLines,
  applyMalusToSingleText,
  evaluateStarWarsQuizAnswerGates,
  isUserFrozenForQuiz,
  startStarWarsQuizMalusLoop,
  maybeAnnounceRandomMalus,
  factionLabel,
  listFactionMembers,
};

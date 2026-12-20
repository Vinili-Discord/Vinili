/**
 * Appelli Minecraft (LiteBans) — preview high staff.
 * Webhooks: /webhooks/site-mc-unban|unmute
 */
const IDs = require("../../../Config/ids") as typeof import("../../../Config/ids");
const { newSiteWorkflowMessageId } = require("../../http/discordWorkflowUiGate") as typeof import("../../http/discordWorkflowUiGate");
const { getBotState, setBotState } = require("../../../../shared/botState/botStateStore") as typeof import("../../../../shared/botState/botStateStore");
const { fetchDiscordOAuthMe } = require("../../http/discordOauthMe") as typeof import("../../http/discordOauthMe");
const {
  ensureWebsiteGuild,
  fetchWebsiteGuildMember,
} = require("../../http/websiteGuildMemberFetch") as typeof import("../../http/websiteGuildMemberFetch");
const { memberIsHighStaffEligible } = require("../../../Staff/utils/staffRoleHierarchy") as typeof import("../../../Staff/utils/staffRoleHierarchy");
const {
  isConfigured,
  normalizeMcName,
  resolvePlayer,
  hasActiveBan,
  hasActiveMute,
} = require("./liteBansService") as typeof import("./liteBansService");

const COOLDOWN_MS = 15 * 24 * 60 * 60 * 1000;
const unbanCooldownByUser = new Map();
const unmuteCooldownByUser = new Map();
let unbanCooldownLoaded = false;
let unmuteCooldownLoaded = false;

function normalizeHeaderSecret(raw?) {
  if (raw == null) return "";
  const s = String(raw).trim();
  if (!s) return "";
  const lower = s.toLowerCase();
  if (lower.startsWith("bearer ")) return s.slice(7).trim();
  return s;
}

function sanitizeText(v?, maxLen?) {
  return String(v || "").trim().replace(/\s+/g, " ").slice(0, maxLen);
}

async function loadCooldownMap(kind?, map?, loadedFlag?) {
  if (loadedFlag.value) return;
  loadedFlag.value = true;
  const key = kind === "unmute" ? "websiteMcUnmuteCooldowns" : "websiteMcUnbanCooldowns";
  try {
    const parsed = await getBotState(key, null);
    if (!parsed || typeof parsed !== "object") return;
    const now = Date.now();
    for (const [userId, until] of Object.entries(parsed)) {
      const uid = String(userId || "").trim();
      const ts = Number(until || 0);
      if (!uid || !Number.isFinite(ts) || ts <= now) continue;
      map.set(uid, ts);
    }
  } catch (err) {
    global.logger?.warn?.(`[site-mc-${kind}] load cooldowns:`, err?.message || err);
  }
}

async function persistCooldownMap(kind?, map?) {
  const key = kind === "unmute" ? "websiteMcUnmuteCooldowns" : "websiteMcUnbanCooldowns";
  const now = Date.now();
  const out: Record<string, number> = {};
  for (const [userId, until] of map.entries()) {
    const ts = Number(until || 0);
    if (!Number.isFinite(ts) || ts <= now) continue;
    out[userId] = ts;
  }
  await setBotState(key, out);
}

async function getCooldownUntil(kind?, userId?) {
  const map = kind === "unmute" ? unmuteCooldownByUser : unbanCooldownByUser;
  const loaded = kind === "unmute" ? { value: unmuteCooldownLoaded } : { value: unbanCooldownLoaded };
  await loadCooldownMap(kind, map, loaded);
  if (kind === "unmute") unmuteCooldownLoaded = loaded.value;
  else unbanCooldownLoaded = loaded.value;
  const uid = String(userId || "").trim();
  if (!uid) return 0;
  const ts = Number(map.get(uid) || 0);
  if (!Number.isFinite(ts) || ts <= Date.now()) {
    map.delete(uid);
    await persistCooldownMap(kind, map);
    return 0;
  }
  return ts;
}

async function setCooldownUntil(kind?, userId?, untilTs?) {
  const map = kind === "unmute" ? unmuteCooldownByUser : unbanCooldownByUser;
  const loaded = kind === "unmute" ? { value: unmuteCooldownLoaded } : { value: unbanCooldownLoaded };
  await loadCooldownMap(kind, map, loaded);
  if (kind === "unmute") unmuteCooldownLoaded = loaded.value;
  else unbanCooldownLoaded = loaded.value;
  const uid = String(userId || "").trim();
  const ts = Number(untilTs || 0);
  if (!uid || !Number.isFinite(ts) || ts <= 0) return;
  map.set(uid, ts);
  await persistCooldownMap(kind, map);
}

async function resolveOAuthUser(accessToken?) {
  const token = String(accessToken || "").trim();
  if (!token) return { ok: false, status: 401, error: "missing_token", message: "Token mancante." };
  const meOut = await fetchDiscordOAuthMe(token, { timeoutMs: 8000 });
  if (!meOut.ok) {
    return {
      ok: false,
      status: Number(meOut.status) || 502,
      error: meOut.error || "discord_unreachable",
      message: meOut.message || "Impossibile contattare Discord.",
    };
  }
  const meJson = meOut.me;
  const userId = String(meJson?.id || "").trim();
  if (!/^\d{17,20}$/.test(userId)) {
    return { ok: false, status: 401, error: "invalid_user", message: "Profilo Discord non valido." };
  }
  const displayName = String(meJson?.global_name || meJson?.globalName || meJson?.username || "").trim();
  const username = String(meJson?.username || "").trim();
  const avatarHash = String(meJson?.avatar || "").trim();
  const avatarUrl = avatarHash
    ? `https://cdn.discordapp.com/avatars/${userId}/${avatarHash}.png?size=128`
    : "";
  return { ok: true, userId, displayName, username, avatarUrl };
}

async function assertHighStaffPreview(client?, userId?) {
  const guildId = String(IDs.guilds?.main || "").trim();
  if (!guildId) {
    return { ok: false, status: 503, error: "misconfigured", message: "Guild principale non configurata." };
  }
  const guild =
    (await ensureWebsiteGuild(client, guildId, 4000).catch(() => null)) ||
    client.guilds.cache.get(guildId) ||
    (await client.guilds.fetch(guildId).catch(() => null));
  if (!guild) {
    return { ok: false, status: 503, error: "guild_unavailable", message: "Server Discord temporaneamente non disponibile." };
  }
  const member = await fetchWebsiteGuildMember(guild, userId, {
    timeoutMs: 3000,
    soft: true,
  }).catch(() => null);
  if (!member || !memberIsHighStaffEligible(member)) {
    return {
      ok: false,
      status: 403,
      error: "preview_forbidden",
      message: "Appelli Minecraft in preview: solo high staff.",
    };
  }
  return { ok: true, guild, member };
}

async function getMcAppealEligibility(client?, accessToken?, kind?, mcNameRaw?) {
  const k = kind === "unmute" ? "unmute" : "unban";
  if (!isConfigured()) {
    return {
      ok: false,
      status: 503,
      error: "litebans_unconfigured",
      message: "LiteBans non configurato sul server API.",
    };
  }
  const oauth = await resolveOAuthUser(accessToken);
  if (!oauth.ok) return oauth;
  const hs = await assertHighStaffPreview(client, oauth.userId);
  if (!hs.ok) return hs;

  const nick = normalizeMcName(mcNameRaw);
  if (!nick) {
    return {
      ok: true,
      status: 200,
      preview: true,
      is_banned: false,
      is_muted: false,
      can_submit: false,
      cooldown_until_ms: 0,
      message: "Inserisci un nick Minecraft per verificare lo stato su LiteBans.",
    };
  }

  const player = await resolvePlayer(nick);
  if (!player.ok) return player;

  const sanction =
    k === "unmute" ? await hasActiveMute(player.uuid) : await hasActiveBan(player.uuid);
  if (!sanction.ok && sanction.error === "query_failed") {
    return { ok: false, status: 502, error: "litebans_query_failed", message: "LiteBans non raggiungibile." };
  }
  const active = Boolean(sanction.active);
  const until = await getCooldownUntil(k, oauth.userId);
  const label = k === "unmute" ? "mute" : "ban";
  return {
    ok: true,
    status: 200,
    preview: true,
    is_banned: k === "unban" ? active : false,
    is_muted: k === "unmute" ? active : false,
    can_submit: active && !until,
    cooldown_until_ms: until || 0,
    mc_name: player.name,
    mc_uuid: player.uuid,
    message: active
      ? until
        ? `Hai già inviato una richiesta ${k} MC di recente: attendi il periodo di attesa.`
        : `Puoi inviare una richiesta ${k} Minecraft.`
      : `Nessun ${label} attivo su LiteBans per ${player.name}.`,
  };
}

async function submitMcAppeal(client?, payload?, kind?) {
  const k = kind === "unmute" ? "unmute" : "unban";
  if (!isConfigured()) {
    return {
      ok: false,
      status: 503,
      error: "litebans_unconfigured",
      message: "LiteBans non configurato sul server API.",
    };
  }
  const accessToken = normalizeHeaderSecret(payload?.accessToken || "");
  const oauth = await resolveOAuthUser(accessToken);
  if (!oauth.ok) return oauth;
  const hs = await assertHighStaffPreview(client, oauth.userId);
  if (!hs.ok) return hs;

  const nick = normalizeMcName(payload?.mcName || payload?.answers?.mcName);
  if (!nick) {
    return { ok: false, status: 400, error: "missing_mc_name", message: "Nick Minecraft obbligatorio." };
  }
  const player = await resolvePlayer(nick);
  if (!player.ok) return player;

  const sanction =
    k === "unmute" ? await hasActiveMute(player.uuid) : await hasActiveBan(player.uuid);
  if (!sanction.ok && sanction.error === "query_failed") {
    return { ok: false, status: 502, error: "litebans_query_failed", message: "LiteBans non raggiungibile." };
  }
  if (!sanction.active) {
    return {
      ok: false,
      status: 403,
      error: k === "unmute" ? "not_muted" : "not_banned",
      message:
        k === "unmute"
          ? "Nessun mute attivo su LiteBans per questo nick."
          : "Nessun ban attivo su LiteBans per questo nick.",
    };
  }

  const cooldownUntil = await getCooldownUntil(k, oauth.userId);
  if (cooldownUntil) {
    return {
      ok: false,
      status: 429,
      error: "cooldown",
      cooldown_until_ms: cooldownUntil,
      message: `Hai già inviato una richiesta ${k} MC: attendi il periodo di attesa.`,
    };
  }

  const answers = payload?.answers && typeof payload.answers === "object" ? payload.answers : {};
  const q1 = sanitizeText(answers.reason, 1600);
  const q2 = sanitizeText(answers.apology, 1600);
  const q3 = sanitizeText(answers.extra, 1600);
  const acceptedRules = Boolean(payload?.acceptedRules);
  if (!acceptedRules) {
    return { ok: false, status: 400, error: "rules_not_accepted", message: "Devi accettare le regole del server per inviare la richiesta." };
  }
  if (!q1 || !q2) {
    return { ok: false, status: 400, error: "incomplete", message: "Compila tutti i campi obbligatori." };
  }

  const subjectName =
    String(oauth.displayName || oauth.username || "").trim() || String(oauth.userId);
  const why =
    k === "unmute"
      ? "Come mai sei stato mutato sul server Minecraft?"
      : "Come mai sei stato bannato sul server Minecraft?";
  const bodyText = [
    `Utente: ${subjectName} (\`${oauth.userId}\`)`,
    `Nick Minecraft: ${player.name}`,
    `UUID Minecraft: ${player.uuid}`,
    "",
    `**${why}**`,
    q1,
    "",
    `**Le tue scuse allo staff e alla community**`,
    q2,
    "",
    `**Informazioni aggiuntive (opzionale)**`,
    q3 || "Nessuna",
  ].join("\n");

  const workflowKind = k === "unmute" ? "mc_unmute" : "mc_unban";
  const title = k === "unmute" ? "Richiesta Unmute Minecraft" : "Richiesta Unban Minecraft";
  const messageId = newSiteWorkflowMessageId();
  try {
    const { persistAppealWorkflowFromPayload } = require("../../workflow/siteStaffWorkflowStore") as typeof import("../../workflow/siteStaffWorkflowStore");
    await persistAppealWorkflowFromPayload(hs.guild, {
      messageId,
      channelId: "site",
      userId: oauth.userId,
      kind: workflowKind,
      status: "pending",
      title,
      body: bodyText,
      displayName: subjectName,
      avatarUrl: oauth.avatarUrl || "",
      createdAt: new Date(),
      workflowFields: {
        platform: "minecraft",
        mcName: player.name,
        mcUuid: player.uuid,
      },
    });
  } catch (_) {
    return {
      ok: false,
      status: 500,
      error: "send_failed",
      message: `Impossibile salvare la richiesta ${k} Minecraft. Riprova più tardi.`,
    };
  }

  const nextAt = Date.now() + COOLDOWN_MS;
  await setCooldownUntil(k, oauth.userId, nextAt);
  try {
    const { notifyInboxStaffNewItem } = require("../../workflow/siteStaffWorkflowNotifications") as typeof import("../../workflow/siteStaffWorkflowNotifications");
    void notifyInboxStaffNewItem({
      guild: hs.guild,
      queue: "appelli",
      subjectUserId: String(oauth.userId),
      subjectName,
      title: `Nuovo appello ${k} Minecraft`,
      body: `${subjectName} ha inviato una richiesta ${k} MC per ${player.name}.`,
      messageId: String(messageId),
      dedupeKey: `inbox:appelli:new:${messageId}`,
    }).catch(() => 0);
  } catch (_) {}

  return {
    ok: true,
    status: 200,
    cooldown_until_ms: nextAt,
    mc_name: player.name,
    mc_uuid: player.uuid,
    message: `Richiesta ${k} Minecraft inviata con successo.`,
  };
}

async function getWebsiteMcUnbanEligibility(client?, accessToken?, mcName?) {
  return getMcAppealEligibility(client, accessToken, "unban", mcName);
}
async function getWebsiteMcUnmuteEligibility(client?, accessToken?, mcName?) {
  return getMcAppealEligibility(client, accessToken, "unmute", mcName);
}
async function submitWebsiteMcUnban(client?, payload?) {
  return submitMcAppeal(client, payload, "unban");
}
async function submitWebsiteMcUnmute(client?, payload?) {
  return submitMcAppeal(client, payload, "unmute");
}

export = {
  getWebsiteMcUnbanEligibility,
  getWebsiteMcUnmuteEligibility,
  submitWebsiteMcUnban,
  submitWebsiteMcUnmute,
};

/**
 * Articoli approvati → blog, all'ora scelta dagli High Staff.
 *
 * Nel post del forum «approvazione articoli» (con tag «Approvato») un High Staff scrive:
 *   @Vinili programma: 05/12 18:00 Gaming, Musica
 *   (data anche 05/12/2026, «oggi», «domani»; tag del forum blog separati da virgola)
 *   @Vinili programma annulla   → toglie la programmazione
 *   @Vinili programma stato     → dice cosa è programmato
 *
 * All'ora giusta (scheduler dei bot) il post esce nel forum blog con lo stesso titolo, testo e immagini,
 * più «__Articolo a cura di @autore__» e il ping dei ruoli che hanno lo stesso nome dei tag;
 * poi il post originale viene chiuso e bloccato.
 */
const { Routes } = require("discord.js") as typeof import("discord.js");
const IDs = require("../../Config/ids") as typeof import("../../Config/ids");
const { E } = require("../../../shared/emojis/emojiCatalog") as typeof import("../../../shared/emojis/emojiCatalog");
const { BlogArticleSchedule } = require("../schemas/blogArticleScheduleSchema") as typeof import("../schemas/blogArticleScheduleSchema");

const TIME_ZONE = "Europe/Rome";
const MAX_TAGS = 5;
const MAX_CONTENT = 2000;
const MAX_ATTEMPTS = 5;
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_FILES_TOTAL = 24 * 1024 * 1024;
const STALE_CLAIM_MS = 10 * 60 * 1000;

/** client del bot (rest) o dello scheduler esterno (_rest) */
function restOf(client?) {
  return client?.rest || client?._rest || null;
}

function approvalForumId() {
  return String(IDs.channels?.approvazioneArticoli || "").trim();
}
function blogForumId() {
  return String(IDs.channels?.blog || "").trim();
}
function approvedTagId() {
  return String(IDs.forumTags?.articoliApprovato || "").trim();
}
function highStaffRoleId() {
  return String(IDs.roles?.Admin || "").trim();
}

/** «Film & Serie TV» e «༄ Film & Serie TV» → «filmserietv» */
function norm(value?) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

/* ---------- date e ore (ora italiana) ---------- */

function romeParts(ms?) {
  const f = new Intl.DateTimeFormat("en-GB", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const p: Record<string, number> = {};
  for (const x of f.formatToParts(new Date(ms))) if (x.type !== "literal") p[x.type] = Number(x.value);
  return { y: p.year, m: p.month, d: p.day, h: p.hour === 24 ? 0 : p.hour, min: p.minute };
}

/** ora italiana (anno, mese, giorno, ora, minuti) → istante vero */
function romeToDate(y?, m?, d?, h?, min?) {
  const guess = Date.UTC(y, m - 1, d, h, min);
  const offsetAt = (ms?) => {
    const r = romeParts(ms);
    return (Date.UTC(r.y, r.m - 1, r.d, r.h, r.min) - ms) / 60000;
  };
  let utc = guess - offsetAt(guess) * 60000;
  utc = guess - offsetAt(utc) * 60000;
  return new Date(utc);
}

function formatRome(date?) {
  return new Intl.DateTimeFormat("it-IT", {
    timeZone: TIME_ZONE,
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

/**
 * «05/12 18:00 Gaming, Musica» → { when, rest }
 * accetta gg/mm, gg/mm/aa, gg/mm/aaaa (anche con - o .), «oggi», «domani», «alle 18:00», «18.00»
 */
function parseWhen(text?) {
  const t = String(text || "").trim();
  const m = t.match(
    /^(oggi|domani|dopodomani|(\d{1,2})[\/.\-](\d{1,2})(?:[\/.\-](\d{2,4}))?)\s+(?:alle\s+|ore\s+)?(\d{1,2})(?:[:.](\d{2}))?\b\s*(.*)$/is,
  );
  if (!m) return null;
  const now = romeParts(Date.now());
  let y = now.y;
  let mo = now.m;
  let d = now.d;
  const word = m[1].toLowerCase();
  if (word === "oggi" || word === "domani" || word === "dopodomani") {
    const plus = word === "oggi" ? 0 : word === "domani" ? 1 : 2;
    const base = new Date(Date.UTC(now.y, now.m - 1, now.d + plus));
    y = base.getUTCFullYear();
    mo = base.getUTCMonth() + 1;
    d = base.getUTCDate();
  } else {
    d = Number(m[2]);
    mo = Number(m[3]);
    if (m[4]) {
      y = Number(m[4]);
      if (y < 100) y += 2000;
    }
  }
  const h = Number(m[5]);
  const min = Number(m[6] || 0);
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || min > 59) return { error: "data" };
  let when = romeToDate(y, mo, d, h, min);
  /* data senza anno già passata → l'anno prossimo */
  if (!m[4] && /^\d/.test(word) && when.getTime() < Date.now() - 60_000) when = romeToDate(y + 1, mo, d, h, min);
  /* 31/02 & co.: Date lo sposta, quindi si controlla che il giorno sia rimasto quello */
  const chk = romeParts(when.getTime());
  if (chk.d !== d || chk.m !== mo) return { error: "data" };
  return { when, rest: String(m[7] || "").trim() };
}

/* ---------- tag del blog e ruoli ---------- */

async function loadBlogTags(rest?) {
  const ch: any = await rest.get(Routes.channel(blogForumId()));
  return (Array.isArray(ch?.available_tags) ? ch.available_tags : []).map((t?) => ({
    id: String(t.id),
    name: String(t.name || ""),
  }));
}

/** «Gaming, Musica» (o anche senza virgole) → tag del forum blog trovati e parole non riconosciute */
function matchTags(text?, tags?) {
  const found = new Map();
  const unknown: string[] = [];
  const parts = String(text || "")
    .split(/[,;|\n]+/)
    .map((s) => s.replace(/^#/, "").trim())
    .filter(Boolean);
  const byNorm = new Map<string, any>(tags.map((t?) => [norm(t.name), t]));
  for (const part of parts) {
    const exact = byNorm.get(norm(part));
    if (exact) {
      found.set(exact.id, exact);
      continue;
    }
    /* più tag nella stessa parte senza virgola: si cercano i nomi dentro, dal più lungo */
    let left = ` ${part.toLowerCase()} `;
    let any = false;
    for (const t of [...tags].sort((a?, b?) => b.name.length - a.name.length)) {
      const n = t.name.toLowerCase().trim();
      if (n && left.includes(n)) {
        found.set(t.id, t);
        left = left.replace(n, " ");
        any = true;
      }
    }
    /* avanzi tipo «e» / «ed» tra due tag non contano */
    const rest = left.replace(/\b(e|ed|and)\b/g, " ").replace(/[&+]/g, " ").trim();
    if (!any) unknown.push(part);
    else if (rest) unknown.push(rest);
  }
  return { tags: [...found.values()], unknown };
}

/**
 * Gli unici ruoli che si pingano: i 10 ruoli hobby (self roles). I tag del blog sono in italiano, i ruoli in inglese.
 * Ogni voce: parole del tag (già «normalizzate»: minuscole, senza spazi né simboli) → ruoli da pingare,
 * ciascuno per id e, se l'id non c'è più (ruolo ricreato), per nome attuale.
 */
const RUOLI_HOBBY: { tag: string[]; ruoli: { id: string; nome: string }[] }[] = [
  { tag: ["musica", "music"], ruoli: [{ id: "1544830688686247946", nome: "Music" }] },
  { tag: ["gaming", "games", "giochi", "videogiochi", "videogames", "game"], ruoli: [{ id: "1544830686840496158", nome: "Gaming" }] },
  { tag: ["cucina", "cooking", "cucinare", "food", "ricette", "recipes"], ruoli: [{ id: "1544830681195221074", nome: "Cooking" }] },
  { tag: ["fotografia", "photograph", "photography", "foto", "photo"], ruoli: [{ id: "1544830677348913222", nome: "Photograph" }] },
  { tag: ["disegno", "drawing", "arte", "art", "illustrazione"], ruoli: [{ id: "1544830685179543693", nome: "Drawing" }] },
  { tag: ["sport", "sports"], ruoli: [{ id: "1544830690795847733", nome: "Sports" }] },
  {
    tag: ["filmserietv", "filmeserietv", "filmeserie", "filmserie", "film", "serietv", "serie", "filmsseries", "moviesseries", "movies", "series", "cinema"],
    ruoli: [{ id: "1544830693857689601", nome: "Films & Series" }],
  },
  { tag: ["scrittura", "writing", "scrivere"], ruoli: [{ id: "1544830695854313488", nome: "Writing" }] },
  { tag: ["lettura", "reading", "libri", "books", "leggere"], ruoli: [{ id: "1544830698664239244", nome: "Reading" }] },
  { tag: ["animemanga", "anime", "manga"], ruoli: [{ id: "1544830701042405459", nome: "Anime & Manga" }] },
];

/** per ogni tag i suoi ruoli hobby (nessuno se il tag non è un hobby) */
async function rolesForTags(rest?, guildId?, tags?) {
  const roles: any[] = (await rest.get(Routes.guildRoles(guildId)).catch(() => [])) || [];
  const out: { tag: any; roleId: string }[] = [];
  for (const t of tags) {
    const n = norm(t.name);
    const voce = RUOLI_HOBBY.find((v) => v.tag.includes(n));
    const ids: string[] = [];
    for (const r of voce?.ruoli || []) {
      const found = roles.find((x?) => String(x.id) === r.id) || roles.find((x?) => norm(x.name) === norm(r.nome));
      if (found) ids.push(String(found.id));
    }
    if (ids.length) for (const id of ids) out.push({ tag: t, roleId: id });
    else out.push({ tag: t, roleId: "" });
  }
  return out;
}

/* ---------- comando nel post ---------- */

function botMentionPrefix(content?, botId?) {
  const m = String(content || "").match(new RegExp(`^\\s*<@!?${botId}>\\s*`));
  return m ? String(content).slice(m[0].length) : null;
}

async function memberIsHighStaff(message?) {
  if (!message?.guild) return false;
  let member = message.member;
  if (!member) member = await message.guild.members.fetch(message.author.id).catch(() => null);
  const { memberIsHighStaffEligible } = require("../../Staff/utils/staffRoleHierarchy") as typeof import("../../Staff/utils/staffRoleHierarchy");
  return memberIsHighStaffEligible(member);
}

/** true se il messaggio era un comando «programma» (gestito qui), false altrimenti */
async function handleBlogScheduleMessage(message?, client?) {
  const botId = String(client?.user?.id || "");
  if (!botId || !message?.guild || message.author?.bot) return false;
  const thread = message.channel;
  if (!thread?.isThread?.() || String(thread.parentId || "") !== approvalForumId()) return false;
  const after = botMentionPrefix(message.content, botId);
  if (after == null) return false;
  const cmd = after.match(/^programma\b\s*:?\s*(.*)$/is);
  if (!cmd) return false;
  const args = String(cmd[1] || "").trim();

  const reply = (content?) =>
    message.reply({ content, allowedMentions: { repliedUser: false, parse: [] } }).catch(() => null);

  if (!(await memberIsHighStaff(message))) {
    await reply(`${E.VC_Attention || "⚠️"} Solo gli **High Staff** possono programmare gli articoli.`);
    return true;
  }

  const current = await BlogArticleSchedule.findOne({ sourceThreadId: thread.id, status: { $in: ["pending", "publishing"] } }).lean();

  if (/^(annulla|cancella|stop|rimuovi)\b/i.test(args)) {
    if (!current) {
      await reply("Non c'è nessuna programmazione attiva per questo articolo.");
      return true;
    }
    if (current.status === "publishing") {
      await reply("Lo sto pubblicando proprio adesso: non si può più annullare.");
      return true;
    }
    await BlogArticleSchedule.updateOne({ _id: current._id, status: "pending" }, { $set: { status: "cancelled" } });
    await reply(`${E.VC_Delete || "🗑️"} Programmazione annullata.`);
    return true;
  }

  if (!args || /^(stato|info|quando)\b/i.test(args)) {
    if (!current) {
      await reply(
        "Nessuna programmazione. Per programmare:\n`@Vinili programma: 05/12 18:00 Gaming, Musica`\n" +
          "-# data anche `05/12/2026`, `oggi` o `domani`; i tag del blog separati da virgola.",
      );
    } else {
      await reply(
        `${E.VC_Clock || "🕒"} Esce nel blog **${formatRome(new Date(current.publishAt))}**` +
          (current.roleIds?.length ? ` con ping a ${current.roleIds.map((r?) => `<@&${r}>`).join(" ")}` : "") +
          ".\n-# Per toglierla: `@Vinili programma annulla`",
      );
    }
    return true;
  }

  /* l'articolo deve essere approvato */
  const applied = Array.isArray(thread.appliedTags) ? thread.appliedTags.map(String) : [];
  if (approvedTagId() && !applied.includes(approvedTagId())) {
    await reply(`${E.VC_Attention || "⚠️"} Prima metti il tag **Approvato** al post, poi programmalo.`);
    return true;
  }

  const parsed: any = parseWhen(args);
  if (!parsed || parsed.error) {
    await reply(
      `${E.VC_Attention || "⚠️"} Non ho capito data e ora. Esempio:\n\`@Vinili programma: 05/12 18:00 Gaming, Musica\`\n` +
        "-# data `05/12`, `05/12/2026`, `oggi` o `domani`; ora `18:00`.",
    );
    return true;
  }
  if (parsed.when.getTime() < Date.now() + 30_000) {
    await reply(`${E.VC_Attention || "⚠️"} Quella data è già passata: scegline una nel futuro.`);
    return true;
  }

  const rest = restOf(client);
  let blogTags: any[] = [];
  try {
    blogTags = await loadBlogTags(rest);
  } catch (err) {
    global.logger?.warn?.("[BLOG SCHEDULE] tag blog", err?.message || err);
  }
  const { tags, unknown } = matchTags(parsed.rest, blogTags);
  const names = blogTags.map((t?) => `\`${t.name}\``).join(", ");
  if (!tags.length) {
    await reply(
      `${E.VC_Attention || "⚠️"} Indica almeno un tag del blog dopo l'ora.` + (names ? `\nTag disponibili: ${names}` : ""),
    );
    return true;
  }
  if (unknown.length) {
    await reply(
      `${E.VC_Attention || "⚠️"} Questi tag non esistono nel blog: ${unknown.map((u) => `\`${u}\``).join(", ")}` +
        (names ? `\nTag disponibili: ${names}` : ""),
    );
    return true;
  }
  if (tags.length > MAX_TAGS) {
    await reply(`${E.VC_Attention || "⚠️"} Al massimo ${MAX_TAGS} tag per post (limite di Discord).`);
    return true;
  }

  const pairs = await rolesForTags(rest, message.guild.id, tags);
  const roleIds = [...new Set(pairs.map((p) => p.roleId).filter(Boolean))];
  const senzaRuolo = pairs.filter((p) => !p.roleId).map((p) => p.tag.name);

  if (current?.status === "publishing") {
    await reply("Lo sto pubblicando proprio adesso: aspetta che finisca, poi riprogramma.");
    return true;
  }
  /* una sola programmazione attiva per articolo (evita doppio post se due HS programmano insieme) */
  await BlogArticleSchedule.updateMany(
    { sourceThreadId: thread.id, status: { $in: ["pending", "publishing"] } },
    { $set: { status: "cancelled" } },
  );
  await BlogArticleSchedule.create({
    guildId: message.guild.id,
    sourceThreadId: thread.id,
    authorId: String(thread.ownerId || ""),
    title: String(thread.name || "Articolo").slice(0, 100),
    tagIds: tags.map((t?) => t.id),
    roleIds,
    publishAt: parsed.when,
    scheduledBy: message.author.id,
  });

  const lines = [
    `${E.VC_Clock || "🕒"} Programmato: esce nel <#${blogForumId()}> **${formatRome(parsed.when)}**.`,
    `${E.VC_DoubleReply || "↳"} Tag: ${tags.map((t?) => `**${t.name}**`).join(", ")}`,
    roleIds.length ? `${E.VC_DoubleReply || "↳"} Ping: ${roleIds.map((r) => `<@&${r}>`).join(" ")}` : `${E.VC_DoubleReply || "↳"} Nessun ruolo da pingare.`,
  ];
  if (senzaRuolo.length) lines.push(`-# Nessun ruolo hobby per: ${senzaRuolo.join(", ")} (niente ping per questi).`);
  if (current) lines.push("-# Ha sostituito la programmazione di prima.");
  lines.push("-# Per toglierla: `@Vinili programma annulla`");
  await reply(lines.join("\n"));
  return true;
}

/** tag «Approvato» appena messo: nel post compare come programmarlo */
async function handleBlogApprovalTagChange(oldThread?, newThread?) {
  try {
    if (!newThread || String(newThread.parentId || "") !== approvalForumId()) return;
    const tag = approvedTagId();
    if (!tag) return;
    const before = (oldThread?.appliedTags || []).map(String);
    const after = (newThread.appliedTags || []).map(String);
    if (before.includes(tag) || !after.includes(tag)) return;
    const active = await BlogArticleSchedule.exists({ sourceThreadId: newThread.id, status: { $in: ["pending", "publishing", "sent"] } });
    if (active) return;
    await newThread
      .send({
        content:
          `${E.VC_Approved || "✅"} Articolo **approvato**! Un High Staff può programmarlo nel <#${blogForumId()}>:\n` +
          "`@Vinili programma: 05/12 18:00 Gaming, Musica`\n" +
          "-# data anche `05/12/2026`, `oggi` o `domani`; i tag del blog separati da virgola.",
        allowedMentions: { parse: [] },
      })
      .catch(() => null);
  } catch (err) {
    global.logger?.warn?.("[BLOG SCHEDULE] hint", err?.message || err);
  }
}

/* ---------- pubblicazione ---------- */

/** testo lungo → pezzi da max `size` caratteri, tagliando su a capo o spazi */
function splitText(text?, size = MAX_CONTENT) {
  const out: string[] = [];
  let left = String(text || "");
  while (left.length > size) {
    let cut = left.lastIndexOf("\n\n", size);
    if (cut < size * 0.5) cut = left.lastIndexOf("\n", size);
    if (cut < size * 0.5) cut = left.lastIndexOf(" ", size);
    if (cut < size * 0.5) cut = size;
    out.push(left.slice(0, cut).trimEnd());
    left = left.slice(cut).trimStart();
  }
  if (left) out.push(left);
  return out;
}

async function downloadFiles(attachments?) {
  const files: { name: string; data: Buffer }[] = [];
  const links: string[] = [];
  let total = 0;
  for (const a of attachments || []) {
    const url = String(a.url || "");
    const size = Number(a.size || 0);
    if (!url) continue;
    if (size > MAX_FILE_BYTES || total + size > MAX_FILES_TOTAL) {
      links.push(url);
      continue;
    }
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = Buffer.from(await res.arrayBuffer());
      total += data.length;
      files.push({ name: String(a.filename || "file").slice(0, 100), data });
    } catch {
      links.push(url);
    }
  }
  return { files, links };
}

function snowflakeTime(id?) {
  try {
    return Number((BigInt(String(id)) >> 22n) + 1420070400000n);
  } catch {
    return 0;
  }
}

/** nonce stabile: il retry dopo timeout non deve aprire un secondo post */
function blogPublishNonce(row?) {
  return String(row?._id || row?.sourceThreadId || "")
    .replace(/[^a-zA-Z0-9]/g, "")
    .slice(0, 25);
}

function publishWindowStart(row?) {
  const scheduled = new Date(row?.publishAt || 0).getTime();
  const claimed = new Date(row?.claimedAt || 0).getTime();
  const times = [scheduled, claimed].filter((n) => Number.isFinite(n) && n > 0);
  const anchor = times.length ? Math.min(...times) : Date.now();
  return anchor - 10 * 60 * 1000;
}

function threadOwnedByBot(thread?, botId?) {
  if (!botId) return true;
  return String(thread?.owner_id || "") === String(botId);
}

async function listBlogThreads(rest?, guildId?) {
  const forumId = blogForumId();
  const out: any[] = [];
  const seen = new Set<string>();
  const push = (threads?) => {
    for (const t of Array.isArray(threads) ? threads : []) {
      const id = String(t?.id || "");
      if (!id || seen.has(id)) continue;
      if (String(t?.parent_id || "") !== forumId) continue;
      seen.add(id);
      out.push(t);
    }
  };
  if (guildId) {
    const active: any = await rest.get(Routes.guildActiveThreads(guildId)).catch(() => null);
    push(active?.threads);
  }
  const archived: any = await rest
    .get(Routes.channelThreads(forumId, "public"), { query: new URLSearchParams({ limit: "25" }) })
    .catch(() => null);
  push(archived?.threads);
  return out;
}

/**
 * Se Discord ha già aperto il post e il client ha visto solo il timeout,
 * riprende quel thread invece di crearne un altro con lo stesso titolo.
 */
async function findPublishedBlogThreads(client?, rest?, row?, title?, sinceMs?) {
  const guildId = String(row?.guildId || "").trim();
  const botId = String(client?.user?.id || "").trim();
  const want = String(title || "").trim();
  if (!want) return [];
  const threads = await listBlogThreads(rest, guildId);
  const matches = threads.filter((t) => {
    if (String(t?.name || "").trim() !== want) return false;
    if (!threadOwnedByBot(t, botId)) return false;
    const created = snowflakeTime(t.id);
    return created >= sinceMs;
  });
  matches.sort((a, b) => snowflakeTime(a.id) - snowflakeTime(b.id));
  const free: any[] = [];
  for (const t of matches) {
    const taken = await BlogArticleSchedule.exists({
      resultThreadId: String(t.id),
      _id: { $ne: row._id },
    }).catch(() => null);
    if (!taken) free.push(t);
  }
  return free;
}

async function dropDuplicateBlogThreads(rest?, keepId?, extras?) {
  for (const t of extras || []) {
    const id = String(t?.id || "");
    if (!id || id === keepId) continue;
    await rest.delete(Routes.channel(id)).catch((err?) => {
      global.logger?.warn?.("[BLOG SCHEDULE] doppione non cancellato", id, err?.message || err);
    });
  }
}

async function ensureBlogChunks(client?, rest?, threadId?, chunks?, mentions?) {
  if (!threadId || !Array.isArray(chunks) || chunks.length <= 1) return;
  const msgs: any = await rest.get(Routes.channelMessages(threadId)).catch(() => null);
  if (!Array.isArray(msgs)) throw new Error("messaggi del post blog non letti");
  const botId = String(client?.user?.id || "").trim();
  const have = botId ? msgs.filter((m?) => String(m?.author?.id || "") === botId).length : msgs.length;
  for (let i = have; i < chunks.length; i += 1) {
    await rest.post(Routes.channelMessages(threadId), {
      body: { content: chunks[i], allowed_mentions: i === chunks.length - 1 ? mentions : { parse: [] } },
    });
  }
}

async function publishOne(client?, row?) {
  const rest = restOf(client);
  const sourceId = String(row.sourceThreadId);

  /* già creato su Discord (crash a metà): non ripubblicare */
  const existingId = String(row.resultThreadId || "").trim();
  if (existingId && existingId !== "__creating__") return existingId;
  const freshPre = await BlogArticleSchedule.findById(row._id).select("resultThreadId status").lean();
  const freshId = String(freshPre?.resultThreadId || "").trim();
  if (freshId && freshId !== "__creating__") return freshId;

  /* testo di adesso (se l'autore l'ha corretto dopo l'approvazione, esce la versione corretta) */
  const starter: any = await rest.get(Routes.channelMessage(sourceId, sourceId));
  const source: any = await rest.get(Routes.channel(sourceId)).catch(() => null);
  const text = String(starter?.content || "").trim();
  const { files, links } = await downloadFiles(starter?.attachments);

  const authorId = String(row.authorId || starter?.author?.id || "");
  /* ruoli ricalcolati adesso dai tag (se nel frattempo i ruoli o la tabella sono cambiati vale la versione nuova) */
  let roleIds: string[] = (row.roleIds || []).map(String);
  try {
    const wanted = new Set((row.tagIds || []).map(String));
    const tags = (await loadBlogTags(rest)).filter((t?) => wanted.has(t.id));
    if (tags.length && row.guildId) {
      const fresh = [...new Set((await rolesForTags(rest, String(row.guildId), tags)).map((p) => p.roleId).filter(Boolean))];
      if (fresh.length) roleIds = fresh;
    }
  } catch (err) {
    global.logger?.warn?.("[BLOG SCHEDULE] ruoli al momento della pubblicazione", err?.message || err);
  }
  const footer: string[] = [];
  if (authorId) footer.push(`__Articolo a cura di <@${authorId}>__`);
  if (roleIds.length) footer.push(`${E.VC_Ping} ︲${roleIds.map((r) => `<@&${r}>`).join(" ")}`);
  const tail = footer.join("\n\n");
  const body = [text, links.join("\n")].filter(Boolean).join("\n\n");

  /* il piè di pagina va in fondo all'ultimo messaggio (lì partono anche i ping) */
  const chunks = splitText(body);
  if (!chunks.length) chunks.push("");
  const last = chunks.length - 1;
  if (tail) {
    const joined = chunks[last] ? `${chunks[last]}\n\n${tail}` : tail;
    if (joined.length <= MAX_CONTENT) chunks[last] = joined;
    else chunks.push(tail);
  }
  const mentions = { users: authorId ? [authorId] : [], roles: roleIds, parse: [] };
  const title = String(row.title || source?.name || "Articolo").slice(0, 100);

  /*
   * Lock anti-doppio: solo chi trova ancora resultThreadId vuoto crea il thread Discord.
   * (bots-vinyls + bot-workers / retry dopo crash altrimenti facevano 2 post)
   */
  const locked = await BlogArticleSchedule.findOneAndUpdate(
    {
      _id: row._id,
      status: "publishing",
      $or: [{ resultThreadId: "" }, { resultThreadId: null }, { resultThreadId: { $exists: false } }],
    },
    { $set: { resultThreadId: "__creating__" } },
    { new: true },
  ).lean();
  if (!locked) {
    const again = await BlogArticleSchedule.findById(row._id).select("resultThreadId").lean();
    const id = String(again?.resultThreadId || "").trim();
    if (id && id !== "__creating__") return id;
    throw new Error("pubblicazione già in corso su un altro processo");
  }

  const sinceMs = publishWindowStart(row);
  const finish = async (threadId?) => {
    const keep = String(threadId || "").trim();
    if (!keep) throw new Error("thread blog non creato");
    await BlogArticleSchedule.updateOne({ _id: row._id }, { $set: { resultThreadId: keep } });
    const again = await findPublishedBlogThreads(client, rest, row, title, sinceMs);
    await dropDuplicateBlogThreads(
      rest,
      keep,
      again.filter((t) => String(t.id) !== keep),
    );
    await ensureBlogChunks(client, rest, keep, chunks, mentions);
    return keep;
  };

  let newId = "";
  try {
    const already = await findPublishedBlogThreads(client, rest, row, title, sinceMs);
    if (already.length) {
      newId = String(already[already.length - 1].id);
    } else {
      const created: any = await rest.post(Routes.threads(blogForumId()), {
        body: {
          name: title,
          applied_tags: (row.tagIds || []).slice(0, MAX_TAGS),
          message: {
            content: chunks[0] || "​",
            nonce: blogPublishNonce(row),
            enforce_nonce: true,
            allowed_mentions: chunks.length === 1 ? mentions : { parse: [] },
          },
        },
        files: files.length ? files : undefined,
      });
      newId = String(created?.id || "");
    }
    if (!newId) {
      const recovered = await findPublishedBlogThreads(client, rest, row, title, sinceMs);
      newId = String(recovered[recovered.length - 1]?.id || "");
    }
    return await finish(newId);
  } catch (err) {
    /* timeout o retry: Discord può aver già creato il post. Riprendilo, non sbloccare per rifarlo. */
    const recovered = await findPublishedBlogThreads(client, rest, row, title, sinceMs).catch(() => []);
    const keep = String(recovered[recovered.length - 1]?.id || "");
    if (keep) {
      try {
        return await finish(keep);
      } catch (finishErr) {
        await BlogArticleSchedule.updateOne({ _id: row._id }, { $set: { resultThreadId: keep } }).catch(() => null);
        throw finishErr;
      }
    }
    /* sblocca il placeholder solo se su Discord non c'è ancora il post */
    await BlogArticleSchedule.updateOne(
      { _id: row._id, resultThreadId: "__creating__" },
      { $set: { resultThreadId: "" } },
    ).catch(() => null);
    throw err;
  }
}

/** post originale: avviso con il link, poi chiuso e bloccato */
async function closeSource(client?, row?, newId?) {
  const rest = restOf(client);
  const sourceId = String(row.sourceThreadId);
  await rest
    .post(Routes.channelMessages(sourceId), {
      body: {
        content: `${E.VC_Approved || "✅"} Pubblicato nel blog: <#${newId}>. Il post viene chiuso.`,
        allowed_mentions: { parse: [] },
      },
    })
    .catch(() => null);
  await rest.patch(Routes.channel(sourceId), { body: { locked: true, archived: true } }).catch((err?) => {
    global.logger?.warn?.("[BLOG SCHEDULE] chiusura post", sourceId, err?.message || err);
  });
}

async function notifyFailure(client?, row?, error?) {
  await restOf(client)
    .post(Routes.channelMessages(String(row.sourceThreadId)), {
      body: {
        content:
          `${E.VC_Attention || "⚠️"} Non sono riuscito a pubblicare l'articolo nel blog dopo ${MAX_ATTEMPTS} tentativi` +
          ` (${String(error || "errore").slice(0, 150)}). Riprogrammalo con \`@Vinili programma: …\`.`,
        allowed_mentions: { parse: [] },
      },
    })
    .catch(() => null);
}

/** chiamata dallo scheduler ogni 30 secondi */
async function runDueBlogArticles(client?) {
  if (!restOf(client) || !blogForumId()) return;
  /* pubblicazione rimasta a metà (processo riavviato): si riprova — non toccare chi ha già un thread Discord */
  await BlogArticleSchedule.updateMany(
    {
      status: "publishing",
      claimedAt: { $lt: new Date(Date.now() - STALE_CLAIM_MS) },
      $or: [{ resultThreadId: "" }, { resultThreadId: null }, { resultThreadId: { $exists: false } }, { resultThreadId: "__creating__" }],
    },
    { $set: { status: "pending", resultThreadId: "" } },
  ).catch(() => null);
  /* crash dopo create Discord: completa come sent senza ripubblicare */
  const orphans = await BlogArticleSchedule.find({
    status: "publishing",
    claimedAt: { $lt: new Date(Date.now() - STALE_CLAIM_MS) },
    resultThreadId: { $nin: ["", null, "__creating__"] },
  })
    .limit(10)
    .lean()
    .catch(() => []);
  for (const row of orphans || []) {
    const newId = String(row.resultThreadId || "").trim();
    if (!newId) continue;
    await BlogArticleSchedule.updateOne(
      { _id: row._id },
      { $set: { status: "sent", sentAt: new Date(), lastError: "" } },
    ).catch(() => null);
    await closeSource(client, row, newId).catch(() => null);
  }

  for (let i = 0; i < 10; i += 1) {
    const row = await BlogArticleSchedule.findOneAndUpdate(
      { status: "pending", publishAt: { $lte: new Date() } },
      { $set: { status: "publishing", claimedAt: new Date() }, $inc: { attempts: 1 } },
      { sort: { publishAt: 1 }, new: true },
    ).lean();
    if (!row) return;
    try {
      const already = String(row.resultThreadId || "").trim();
      const newId =
        already && already !== "__creating__" ? already : await publishOne(client, row);
      await BlogArticleSchedule.updateOne(
        { _id: row._id },
        { $set: { status: "sent", sentAt: new Date(), resultThreadId: newId, lastError: "" } },
      );
      await closeSource(client, row, newId);
    } catch (err) {
      const msg = String(err?.message || err);
      /* un altro worker ha il lock: lascia stare, non rimettere pending subito */
      if (/già in corso/i.test(msg)) continue;
      const failed = Number(row.attempts || 1) >= MAX_ATTEMPTS;
      const stillCreating = await BlogArticleSchedule.findById(row._id).select("resultThreadId").lean();
      const rid = String(stillCreating?.resultThreadId || "").trim();
      if (rid && rid !== "__creating__") {
        await BlogArticleSchedule.updateOne(
          { _id: row._id },
          { $set: { status: "sent", sentAt: new Date(), resultThreadId: rid, lastError: "" } },
        );
        await closeSource(client, row, rid).catch(() => null);
        continue;
      }
      await BlogArticleSchedule.updateOne(
        { _id: row._id },
        { $set: { status: failed ? "failed" : "pending", lastError: msg.slice(0, 500), resultThreadId: rid === "__creating__" ? "" : rid } },
      );
      global.logger?.warn?.(`[BLOG SCHEDULE] pubblicazione fallita ${row.sourceThreadId} (tentativo ${row.attempts}):`, msg);
      if (failed) await notifyFailure(client, row, msg);
    }
  }
}

export = {
  handleBlogScheduleMessage,
  handleBlogApprovalTagChange,
  runDueBlogArticles,
  parseWhen,
  matchTags,
};

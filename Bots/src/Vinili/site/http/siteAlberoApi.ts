const { SiteDocument, SITE_DOCUMENT_TYPE } = require("../../Community/schemas/siteDocumentSchema") as typeof import("../../Community/schemas/siteDocumentSchema");
const { resolveWebsiteGuildMember } = require("./siteRoleRequestApi") as typeof import("./siteRoleRequestApi");
const IDs = require("../../Config/ids") as typeof import("../../Config/ids");
const { guildMemberDisplayAvatarUrlForSite, memberDisplayName } = require("../../../shared/discord/guildDiscordIdentity") as typeof import("../../../shared/discord/guildDiscordIdentity");
const { animatedDiscordCdnAvatarUrl } = require("./siteLiveAvatars") as typeof import("./siteLiveAvatars");
const { broadcastAlberoChanged } = require("../suggestions/siteSuggestionsBroadcast") as typeof import("../suggestions/siteSuggestionsBroadcast");
const { ALBERO_STICKER_IDS } = require("./alberoStickerIds") as typeof import("./alberoStickerIds");

const DOC = SITE_DOCUMENT_TYPE.XMAS_TREE_ORNAMENT;
const MAX_MSG = 90;
const MAX_ORNAMENTS = 800;
const MAX_PER_USER = 2;
const MAX_LIKES_GIVEN = 3;

let alberoIndexFixPromise: Promise<void> | null = null;
function ensureAlberoIndexes() {
  if (alberoIndexFixPromise) return alberoIndexFixPromise;
  alberoIndexFixPromise = (async () => {
    try {
      await SiteDocument.collection.dropIndex("xmas_tree_ornament_user_unique");
    } catch (_) {
      /* già assente o non ancora creato */
    }
  })();
  return alberoIndexFixPromise;
}
const COLORS = new Set(["ruby", "gold", "emerald", "frost", "amber", "wine"]);
const SHAPES = new Set(["sfera", "stella", "cuore", "goccia", "diamante"]);
const PATTERNS = new Set(["tinta", "righe", "pois", "fiocchi"]);
const FINISHES = new Set(["lucida", "opaca", "glitter", "metallizzata"]);
const FONTS = new Set(["classico", "elegante", "moderno"]);
const STROKE_TOOLS = new Set(["draw", "erase", "hl"]);
const MAX_LABEL = 28;
const MAX_STICKERS = 12;
const MAX_STROKES = 80;
const MAX_STROKE_POINTS = 120;
const MAX_IMAGE = 160000;

function resolveGuildId(client?) {
  return String(client?.config?.mainGuildId || IDs.guilds?.main || "").trim();
}

function romeParts(now = new Date()) {
  try {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Europe/Rome",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      hourCycle: "h23",
    }).formatToParts(now);
    return {
      y: Number(parts.find((p) => p.type === "year")?.value),
      m: Number(parts.find((p) => p.type === "month")?.value),
      d: Number(parts.find((p) => p.type === "day")?.value),
      h: Number(parts.find((p) => p.type === "hour")?.value),
    };
  } catch {
    return {
      y: now.getFullYear(),
      m: now.getMonth() + 1,
      d: now.getDate(),
      h: now.getHours(),
    };
  }
}

/** Albero community (Rome): 15 dic 12:00 → 25 dic 12:00. */
function isAlberoSeasonRome(now = new Date()) {
  const { y, m, d, h } = romeParts(now);
  if (!y || !m || !d) return false;
  if (m !== 12) return false;
  if (d > 15 && d < 25) return true;
  if (d === 15 && h >= 12) return true;
  if (d === 25 && h < 12) return true;
  return false;
}

function isAlberoPublicEnabled(now = new Date()) {
  const env = String(process.env.WEBSITE_ALBERO_HTTP || "").trim().toLowerCase();
  if (env === "0" || env === "false" || env === "off" || env === "no") return false;
  if (env === "1" || env === "true" || env === "yes" || env === "on") return true;
  return isAlberoSeasonRome(now);
}

function memberIsAlberoPreviewStaff(member?) {
  try {
    const { memberIsHighStaffEligible } = require("../../Staff/utils/staffRoleHierarchy") as typeof import("../../Staff/utils/staffRoleHierarchy");
    return Boolean(memberIsHighStaffEligible(member));
  } catch {
    return false;
  }
}

function assertAlberoAccess(resolved?) {
  if (isAlberoPublicEnabled()) return null;
  if (memberIsAlberoPreviewStaff(resolved?.member)) return null;
  return {
    ok: false,
    status: 503,
    error: "albero_disabled",
    message: "L'albero di Natale non è aperto in questo periodo.",
  };
}

function clamp01(n?) {
  const v = Number(n);
  if (!Number.isFinite(v)) return 0.5;
  return Math.min(0.94, Math.max(0.06, v));
}

function sanitizeMessage(raw?) {
  return String(raw || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_MSG);
}

function sanitizeColor(raw?) {
  const c = String(raw || "").trim().toLowerCase();
  return COLORS.has(c) ? c : "gold";
}

function sanitizeHex(raw?, fallback = "") {
  const s = String(raw || "").trim();
  if (/^#[0-9a-fA-F]{6}$/.test(s)) return s.toLowerCase();
  if (/^#[0-9a-fA-F]{3}$/.test(s)) {
    return `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`.toLowerCase();
  }
  return fallback;
}

function sanitizeDesign(raw?) {
  if (!raw || typeof raw !== "object") return null;
  const shape = SHAPES.has(String(raw.shape)) ? String(raw.shape) : "sfera";
  const pattern = PATTERNS.has(String(raw.pattern)) ? String(raw.pattern) : "tinta";
  const finish = FINISHES.has(String(raw.finish)) ? String(raw.finish) : "lucida";
  const labelFont = FONTS.has(String(raw.labelFont)) ? String(raw.labelFont) : "classico";
  const label = String(raw.label || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_LABEL);
  const colorHex = sanitizeHex(raw.colorHex);
  const labelColor = sanitizeHex(raw.labelColor, "#fff8e7");
  const patternColor = sanitizeHex(raw.patternColor, "#f0d9a0");
  let image = "";
  {
    const s = String(raw.image || "").trim();
    if (
      s &&
      s.length <= MAX_IMAGE &&
      /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(s)
    ) {
      image = s;
    }
  }
  const num = (v, min, max, fallback) => {
    const n = Number(v);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, n));
  };

  const strokes = [];
  const strokesIn = Array.isArray(raw.strokes) ? raw.strokes : [];
  for (const row of strokesIn.slice(0, MAX_STROKES)) {
    if (!row || typeof row !== "object") continue;
    const t = String(row.t || "");
    if (!STROKE_TOOLS.has(t)) continue;
    const ptsRaw = Array.isArray(row.pts) ? row.pts : [];
    const pts = [];
    for (let i = 0; i < ptsRaw.length && pts.length < MAX_STROKE_POINTS * 2; i += 1) {
      const n = Number(ptsRaw[i]);
      if (!Number.isFinite(n)) continue;
      pts.push(Math.min(1, Math.max(0, n)));
    }
    if (pts.length < 4) continue;
    strokes.push({
      t,
      c: sanitizeHex(row.c, "#fff1bd") || "#fff1bd",
      w: Math.min(48, Math.max(1, Math.floor(Number(row.w) || 7))),
      o: Math.min(1, Math.max(0.05, Number(row.o) || 1)),
      f: Math.min(1, Math.max(0, Number(row.f) || 0)),
      pts,
    });
  }

  const stickers = [];
  const stickersIn = Array.isArray(raw.stickers) ? raw.stickers : [];
  for (const row of stickersIn.slice(0, MAX_STICKERS)) {
    if (!row || typeof row !== "object") continue;
    const id = String(row.id || "").trim();
    if (!ALBERO_STICKER_IDS.has(id)) continue;
    const x = Number(row.x);
    const y = Number(row.y);
    stickers.push({
      id,
      x: Number.isFinite(x) ? Math.min(1, Math.max(0, x)) : 0.5,
      y: Number.isFinite(y) ? Math.min(1, Math.max(0, y)) : 0.5,
      s: Math.min(2.2, Math.max(0.3, Number(row.s) || 1)),
      r: ((Number(row.r) || 0) % 360 + 360) % 360,
    });
  }

  return {
    shape,
    pattern,
    finish,
    ...(colorHex ? { colorHex } : {}),
    label,
    labelFont,
    labelColor,
    patternColor,
    ...(image ? { image } : {}),
    baubleScale: num(raw.baubleScale, 0.7, 1.45, 1),
    baubleRotate: num(raw.baubleRotate, -180, 180, 0),
    labelX: num(raw.labelX, 0, 1, 0.5),
    labelY: num(raw.labelY, 0, 1, 0.52),
    labelScale: num(raw.labelScale, 0.45, 2.2, 1),
    labelRotate: num(raw.labelRotate, -180, 180, 0),
    strokes,
    stickers,
  };
}

function alberoOrnamentRoleId() {
  return String(IDs.roles?.AlberoOrnament || "1572318958277894336").trim();
}

async function resolveAlberoMember(client?, guildId?, userId?, member?) {
  let m = member;
  if (!m?.roles) {
    const guild =
      client?.guilds?.cache?.get(guildId) ||
      (await client?.guilds?.fetch?.(guildId).catch(() => null));
    m =
      guild?.members?.cache?.get(userId) ||
      (await guild?.members?.fetch?.(userId).catch(() => null));
  }
  return m?.roles ? m : null;
}

/** Assegna il ruolo commemorativo; userId resta in DB anche se la palla è anonima. */
async function grantAlberoOrnamentRole(client?, guildId?, userId?, member?) {
  const roleId = alberoOrnamentRoleId();
  if (!roleId || !guildId || !userId) return false;
  try {
    const m = await resolveAlberoMember(client, guildId, userId, member);
    if (!m) return false;
    if (m.roles.cache.has(roleId)) return true;
    await m.roles.add(roleId, "Pallina sull'albero community");
    return true;
  } catch (err: any) {
    global.logger?.warn?.("[ALBERO] role grant:", err?.message || err);
    return false;
  }
}

/** Toglie il ruolo se non restano palline (max 2: resta se ne hai ancora una). */
async function revokeAlberoOrnamentRoleIfEmpty(client?, guildId?, userId?, member?) {
  const roleId = alberoOrnamentRoleId();
  if (!roleId || !guildId || !userId) return false;
  try {
    const left = await SiteDocument.countDocuments({ docType: DOC, guildId, userId }).catch(() => -1);
    if (left < 0 || left > 0) return false;
    const m = await resolveAlberoMember(client, guildId, userId, member);
    if (!m) return false;
    if (!m.roles.cache.has(roleId)) return true;
    await m.roles.remove(roleId, "Nessuna pallina sull'albero community");
    return true;
  } catch (err: any) {
    global.logger?.warn?.("[ALBERO] role revoke:", err?.message || err);
    return false;
  }
}

function sanitizeLikedIds(raw?) {
  const out: string[] = [];
  const seen = new Set<string>();
  const src = Array.isArray(raw) ? raw : [];
  for (const v of src) {
    const id = String(v || "").trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
    if (out.length >= 500) break;
  }
  return out;
}

/** Stesso avatar che finisce sulla pallina (foto server → globale). */
function liveMemberAvatarUrl(member?) {
  if (!member) return "";
  const live = guildMemberDisplayAvatarUrlForSite(member, { size: 128, preferAnimated: true }) || "";
  return animatedDiscordCdnAvatarUrl(live, { size: 128 }) || live || "";
}

function serializeOrnament(doc?, viewerId?) {
  const payload = doc?.payload && typeof doc.payload === "object" ? doc.payload : {};
  const userId = String(doc?.userId || "").trim();
  const mine = Boolean(viewerId && userId === viewerId);
  const anonymous = Boolean(payload.anonymous);
  const design = payload.design ? sanitizeDesign(payload.design) : null;
  const likedUserIds = sanitizeLikedIds(doc?.likedUserIds);
  const likeCount = likedUserIds.length;
  const likedByMe = Boolean(viewerId && likedUserIds.includes(viewerId));
  return {
    id: String(doc?._id || ""),
    /* Nascondi userId agli altri se anonima (ownership resta lato DB). */
    userId: anonymous && !mine ? "" : userId,
    displayName: anonymous ? "Anonimo" : String(doc?.authorName || "Ospite").trim() || "Ospite",
    avatarUrl: anonymous ? null : String(doc?.authorAvatarUrl || "").trim() || null,
    message: String(doc?.content || "").trim(),
    color: sanitizeColor(payload.color),
    x: clamp01(payload.x),
    y: clamp01(payload.y),
    anonymous,
    mine,
    design,
    likeCount,
    likedByMe,
    updatedAt: doc?.updatedAt ? new Date(doc.updatedAt).toISOString() : null,
  };
}

async function listAlbero(client?, payload?) {
  const accessToken = String(payload?.accessToken || "").trim();
  let resolved: any = null;
  let viewerId = "";

  if (accessToken) {
    resolved = await resolveWebsiteGuildMember(client, accessToken);
    if (resolved?.ok) {
      const denied = assertAlberoAccess(resolved);
      if (denied) return denied;
      viewerId = String(resolved.userId || "").trim();
    } else if (!isAlberoPublicEnabled()) {
      return {
        ok: false,
        status: 503,
        error: "albero_disabled",
        message: "L'albero di Natale non è aperto in questo periodo.",
      };
    }
  } else if (!isAlberoPublicEnabled()) {
    return {
      ok: false,
      status: 503,
      error: "albero_disabled",
      message: "L'albero di Natale non è aperto in questo periodo.",
    };
  }

  const guildId = resolveGuildId(client);
  if (!guildId) {
    return { ok: false, status: 500, error: "misconfigured", message: "Guild non configurata." };
  }

  await ensureAlberoIndexes();

  const docs = await SiteDocument.find({ docType: DOC, guildId })
    .sort({ updatedAt: -1 })
    .limit(MAX_ORNAMENTS)
    .lean()
    .catch(() => []);

  const ornaments = (docs || []).map((d?) => serializeOrnament(d, viewerId));
  const mineList = ornaments.filter((o?) => o.mine);
  const likesGiven = viewerId
    ? (docs || []).reduce((n?, d?) => {
        const ids = sanitizeLikedIds(d?.likedUserIds);
        return n + (ids.includes(viewerId) ? 1 : 0);
      }, 0)
    : 0;

  const member = resolved?.ok ? resolved.member : null;
  const viewerAvatarUrl = member ? liveMemberAvatarUrl(member) || null : null;
  const viewerDisplayName = member
    ? memberDisplayName(member) || String(member?.user?.username || "").trim() || null
    : null;

  return {
    ok: true,
    status: 200,
    season: isAlberoSeasonRome(),
    count: ornaments.length,
    maxPerUser: MAX_PER_USER,
    maxLikesGiven: MAX_LIKES_GIVEN,
    likesGiven,
    likesLeft: Math.max(0, MAX_LIKES_GIVEN - likesGiven),
    /* compat: prima palla + elenco completo delle tue */
    mine: mineList[0] || null,
    mineList,
    ornaments,
    /* Avatar/nick server: l’editor OAuth altrimenti mostra la foto profilo globale. */
    viewerAvatarUrl,
    viewerDisplayName,
  };
}

async function upsertAlberoOrnament(client?, payload?) {
  const accessToken = String(payload?.accessToken || "").trim();
  if (!accessToken) {
    return { ok: false, status: 401, error: "missing_token", message: "Header Authorization: Bearer <token> richiesto." };
  }

  const resolved = await resolveWebsiteGuildMember(client, accessToken);
  if (!resolved.ok) return resolved;

  const denied = assertAlberoAccess(resolved);
  if (denied) return denied;

  const guildId = resolveGuildId(client);
  const userId = String(resolved.userId || "").trim();
  if (!guildId || !userId) {
    return { ok: false, status: 500, error: "misconfigured", message: "Guild/user non risolti." };
  }

  const message = sanitizeMessage(payload?.message);
  if (message.length < 2) {
    return { ok: false, status: 400, error: "message_short", message: "Scrivi almeno 2 caratteri sulla palla." };
  }

  const x = clamp01(payload?.x);
  const y = clamp01(payload?.y);
  const color = sanitizeColor(payload?.color);
  const anonymous = Boolean(payload?.anonymous);
  const member = resolved.member;
  const displayName = anonymous
    ? "Anonimo"
    : memberDisplayName(member) || String(member?.user?.username || "Ospite");
  const avatarUrl = anonymous ? "" : liveMemberAvatarUrl(member);

  await ensureAlberoIndexes();

  const ornamentId = String(payload?.id || payload?.ornamentId || "").trim();
  let existing = null;
  if (ornamentId) {
    existing = await SiteDocument.findOne({ _id: ornamentId, docType: DOC, guildId, userId }).lean().catch(() => null);
    if (!existing) {
      return { ok: false, status: 404, error: "not_found", message: "Pallina non trovata." };
    }
  } else {
    const mineCount = await SiteDocument.countDocuments({ docType: DOC, guildId, userId }).catch(() => 0);
    if (mineCount >= MAX_PER_USER) {
      return {
        ok: false,
        status: 409,
        error: "limit_reached",
        message: `Puoi appendere al massimo ${MAX_PER_USER} palline. Modifica o togli una di quelle che hai già.`,
      };
    }
  }

  const prevDesign = existing?.payload?.design ? sanitizeDesign(existing.payload.design) : null;
  const design =
    payload && Object.prototype.hasOwnProperty.call(payload, "design")
      ? sanitizeDesign(payload.design) || prevDesign
      : prevDesign;

  const setFields = {
    content: message,
    authorName: displayName,
    authorAvatarUrl: avatarUrl,
    payload: {
      x,
      y,
      color,
      anonymous,
      ...(design ? { design } : {}),
      seasonKey: String(romeParts().y || new Date().getFullYear()),
    },
  };

  let doc = null;
  if (existing) {
    doc = await SiteDocument.findOneAndUpdate(
      { _id: existing._id, docType: DOC, guildId, userId },
      { $set: setFields },
      { new: true },
    ).catch((err?) => {
      global.logger?.error?.("[ALBERO] update:", err?.message || err);
      return null;
    });
  } else {
    doc = await SiteDocument.create({
      docType: DOC,
      guildId,
      userId,
      likedUserIds: [],
      ...setFields,
    }).catch((err?) => {
      global.logger?.error?.("[ALBERO] create:", err?.message || err);
      return null;
    });
  }

  if (!doc) {
    return { ok: false, status: 500, error: "save_failed", message: "Non riesco a salvare la palla." };
  }

  /* Ruolo sempre su userId reale (anche se anonymous: l’id non viene esposto in serialize). */
  void grantAlberoOrnamentRole(client, guildId, userId, member);

  try {
    broadcastAlberoChanged("upsert");
  } catch (_) {}

  return {
    ok: true,
    status: 200,
    ornament: serializeOrnament(doc, userId),
  };
}

async function deleteAlberoOrnament(client?, payload?) {
  const accessToken = String(payload?.accessToken || "").trim();
  if (!accessToken) {
    return { ok: false, status: 401, error: "missing_token", message: "Header Authorization: Bearer <token> richiesto." };
  }

  const resolved = await resolveWebsiteGuildMember(client, accessToken);
  if (!resolved.ok) return resolved;

  const denied = assertAlberoAccess(resolved);
  if (denied) return denied;

  const guildId = resolveGuildId(client);
  const userId = String(resolved.userId || "").trim();
  if (!guildId || !userId) {
    return { ok: false, status: 500, error: "misconfigured", message: "Guild/user non risolti." };
  }

  await ensureAlberoIndexes();

  const ornamentId = String(payload?.id || payload?.ornamentId || "").trim();
  if (ornamentId) {
    const out = await SiteDocument.deleteOne({ _id: ornamentId, docType: DOC, guildId, userId }).catch(() => null);
    if (!out?.deletedCount) {
      return { ok: false, status: 404, error: "not_found", message: "Pallina non trovata." };
    }
  } else {
    /* compat: senza id toglie la più recente */
    const latest = await SiteDocument.findOne({ docType: DOC, guildId, userId }).sort({ updatedAt: -1 }).lean().catch(() => null);
    if (!latest?._id) {
      return { ok: false, status: 404, error: "not_found", message: "Non hai palline da togliere." };
    }
    await SiteDocument.deleteOne({ _id: latest._id }).catch(() => null);
  }

  void revokeAlberoOrnamentRoleIfEmpty(client, guildId, userId, resolved.member);

  try {
    broadcastAlberoChanged("delete");
  } catch (_) {}
  return { ok: true, status: 200, removed: true };
}

async function toggleAlberoLike(client?, payload?) {
  const accessToken = String(payload?.accessToken || "").trim();
  if (!accessToken) {
    return { ok: false, status: 401, error: "missing_token", message: "Header Authorization: Bearer <token> richiesto." };
  }

  const resolved = await resolveWebsiteGuildMember(client, accessToken);
  if (!resolved.ok) return resolved;

  const denied = assertAlberoAccess(resolved);
  if (denied) return denied;

  const guildId = resolveGuildId(client);
  const userId = String(resolved.userId || "").trim();
  const ornamentId = String(payload?.id || payload?.ornamentId || "").trim();
  if (!guildId || !userId) {
    return { ok: false, status: 500, error: "misconfigured", message: "Guild/user non risolti." };
  }
  if (!ornamentId) {
    return { ok: false, status: 400, error: "missing_id", message: "Indica la pallina da mettere mi piace." };
  }

  const doc = await SiteDocument.findOne({ _id: ornamentId, docType: DOC, guildId }).catch(() => null);
  if (!doc) {
    return { ok: false, status: 404, error: "not_found", message: "Pallina non trovata." };
  }
  if (String(doc.userId || "") === userId) {
    return { ok: false, status: 400, error: "own_ornament", message: "Non puoi mettere mi piace alla tua pallina." };
  }

  const liked = sanitizeLikedIds(doc.likedUserIds);
  const already = liked.includes(userId);

  if (already) {
    doc.likedUserIds = liked.filter((id) => id !== userId);
    await doc.save().catch(() => null);
    try {
      broadcastAlberoChanged("like");
    } catch (_) {}
    return {
      ok: true,
      status: 200,
      liked: false,
      ornament: serializeOrnament(doc, userId),
      likesLeft: Math.max(
        0,
        MAX_LIKES_GIVEN -
          (await SiteDocument.countDocuments({ docType: DOC, guildId, likedUserIds: userId }).catch(() => 0)),
      ),
    };
  }

  const given = await SiteDocument.countDocuments({ docType: DOC, guildId, likedUserIds: userId }).catch(() => 0);
  if (given >= MAX_LIKES_GIVEN) {
    return {
      ok: false,
      status: 409,
      error: "likes_exhausted",
      message: `Hai già usato i tuoi ${MAX_LIKES_GIVEN} mi piace. Togline uno da un'altra pallina per spostarlo.`,
      likesLeft: 0,
    };
  }

  doc.likedUserIds = [...liked, userId];
  await doc.save().catch(() => null);
  try {
    broadcastAlberoChanged("like");
  } catch (_) {}

  return {
    ok: true,
    status: 200,
    liked: true,
    ornament: serializeOrnament(doc, userId),
    likesLeft: Math.max(0, MAX_LIKES_GIVEN - (given + 1)),
  };
}

export = {
  listAlbero,
  upsertAlberoOrnament,
  deleteAlberoOrnament,
  toggleAlberoLike,
  isAlberoSeasonRome,
  isAlberoPublicEnabled,
};

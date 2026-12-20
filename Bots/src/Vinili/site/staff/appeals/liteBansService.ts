/**
 * LiteBans MySQL: resolve player + active ban/mute + revoke (website appelli MC).
 * Env: LITEBANS_MYSQL_HOST|PORT|USER|PASSWORD|DATABASE, LITEBANS_TABLE_PREFIX (default litebans_).
 */
let pool: any = null;
let poolFailed = false;

function env(name?, fallback = "") {
  return String(process.env[name] || fallback).trim();
}

function isConfigured() {
  return Boolean(env("LITEBANS_MYSQL_HOST") && env("LITEBANS_MYSQL_USER") && env("LITEBANS_MYSQL_DATABASE"));
}

function tablePrefix() {
  const raw = env("LITEBANS_TABLE_PREFIX", "litebans_");
  return raw || "litebans_";
}

function table(name?) {
  const safe = String(name || "").replace(/[^a-z0-9_]/gi, "");
  return `${tablePrefix()}${safe}`;
}

async function getPool() {
  if (pool) return pool;
  if (poolFailed) return null;
  if (!isConfigured()) return null;
  try {
    const mysql = require("mysql2/promise");
    pool = mysql.createPool({
      host: env("LITEBANS_MYSQL_HOST"),
      port: Number(env("LITEBANS_MYSQL_PORT", "3306")) || 3306,
      user: env("LITEBANS_MYSQL_USER"),
      password: env("LITEBANS_MYSQL_PASSWORD"),
      database: env("LITEBANS_MYSQL_DATABASE"),
      waitForConnections: true,
      connectionLimit: 4,
      enableKeepAlive: true,
      timezone: "Z",
    });
    return pool;
  } catch (err) {
    poolFailed = true;
    global.logger?.error?.("[litebans] pool init failed:", err?.message || err);
    return null;
  }
}

function normalizeMcName(name?) {
  return String(name || "")
    .trim()
    .replace(/\s+/g, "")
    .slice(0, 16);
}

function normalizeUuid(uuid?) {
  const raw = String(uuid || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-f0-9-]/g, "");
  if (!raw) return "";
  const hex = raw.replace(/-/g, "");
  if (!/^[a-f0-9]{32}$/.test(hex)) return raw.includes("-") ? raw : "";
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function uuidVariants(uuid?) {
  const dashed = normalizeUuid(uuid);
  if (!dashed) return [];
  const compact = dashed.replace(/-/g, "");
  return Array.from(new Set([dashed, compact, dashed.toUpperCase(), compact.toUpperCase()]));
}

async function mojangLookup(name?) {
  const nick = normalizeMcName(name);
  if (!/^[A-Za-z0-9_]{1,16}$/.test(nick)) return null;
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 6000);
  try {
    const res = await fetch(`https://api.mojang.com/users/profiles/minecraft/${encodeURIComponent(nick)}`, {
      signal: ctrl.signal,
      headers: { Accept: "application/json" },
    });
    if (!res.ok) return null;
    const json = await res.json().catch(() => null);
    const id = normalizeUuid(json?.id);
    const outName = String(json?.name || nick).trim() || nick;
    if (!id) return null;
    return { name: outName, uuid: id };
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

async function resolveFromHistory(p?, nick?) {
  const history = table("history");
  const [rows] = await p.query(
    `SELECT name, uuid FROM \`${history}\` WHERE LOWER(name) = LOWER(?) ORDER BY date DESC LIMIT 5`,
    [nick],
  );
  const list = Array.isArray(rows) ? rows : [];
  for (const row of list) {
    const uuid = normalizeUuid(row?.uuid);
    const name = String(row?.name || nick).trim() || nick;
    if (uuid) return { name, uuid };
  }
  return null;
}

async function resolvePlayer(name?) {
  const nick = normalizeMcName(name);
  if (!/^[A-Za-z0-9_]{1,16}$/.test(nick)) {
    return { ok: false, status: 400, error: "bad_mc_name", message: "Nick Minecraft non valido." };
  }
  const p = await getPool();
  if (!p) {
    return {
      ok: false,
      status: 503,
      error: "litebans_unconfigured",
      message: "LiteBans non configurato sul server API.",
    };
  }
  try {
    const fromDb = await resolveFromHistory(p, nick);
    if (fromDb) return { ok: true, status: 200, name: fromDb.name, uuid: fromDb.uuid };
  } catch (err) {
    global.logger?.warn?.("[litebans] history lookup:", err?.message || err);
  }
  const fromMojang = await mojangLookup(nick);
  if (fromMojang) return { ok: true, status: 200, name: fromMojang.name, uuid: fromMojang.uuid };
  return { ok: false, status: 404, error: "player_not_found", message: "Giocatore Minecraft non trovato." };
}

async function hasActivePunishment(kind?, uuid?) {
  const p = await getPool();
  if (!p) return { ok: false, configured: false, active: false };
  const variants = uuidVariants(uuid);
  if (!variants.length) return { ok: true, configured: true, active: false };
  const tbl = table(kind === "mute" ? "mutes" : "bans");
  const placeholders = variants.map(() => "?").join(",");
  const now = Date.now();
  try {
    const [rows] = await p.query(
      `SELECT id, uuid, reason, time, \`until\`, active
       FROM \`${tbl}\`
       WHERE uuid IN (${placeholders}) AND active = 1
         AND (\`until\` < 0 OR \`until\` = 0 OR \`until\` > ?)
       ORDER BY time DESC
       LIMIT 1`,
      [...variants, now],
    );
    const row = Array.isArray(rows) && rows[0] ? rows[0] : null;
    return {
      ok: true,
      configured: true,
      active: Boolean(row),
      punishment: row
        ? {
            id: row.id,
            uuid: normalizeUuid(row.uuid) || String(row.uuid || ""),
            reason: String(row.reason || ""),
            time: Number(row.time) || 0,
            until: Number(row.until) || 0,
          }
        : null,
    };
  } catch (err) {
    global.logger?.error?.(`[litebans] hasActive ${kind}:`, err?.message || err);
    return { ok: false, configured: true, active: false, error: "query_failed" };
  }
}

async function hasActiveBan(uuid?) {
  return hasActivePunishment("ban", uuid);
}

async function hasActiveMute(uuid?) {
  return hasActivePunishment("mute", uuid);
}

async function revokePunishment(kind?, uuid?, opts: Record<string, any> = {}) {
  const p = await getPool();
  if (!p) {
    return { ok: false, status: 503, error: "litebans_unconfigured", message: "LiteBans non configurato." };
  }
  const variants = uuidVariants(uuid);
  if (!variants.length) {
    return { ok: false, status: 400, error: "bad_uuid", message: "UUID Minecraft non valido." };
  }
  const tbl = table(kind === "mute" ? "mutes" : "bans");
  const byName = String(opts.byName || "Website").slice(0, 32);
  const byUuid = String(opts.byUuid || "CONSOLE").slice(0, 64);
  const reason = String(opts.reason || "Appello sito accettato").slice(0, 255);
  const placeholders = variants.map(() => "?").join(",");
  const now = Date.now();
  try {
    const [result] = await p.query(
      `UPDATE \`${tbl}\`
       SET active = 0,
           removed_by_uuid = ?,
           removed_by_name = ?,
           removed_by_reason = ?,
           removed_by_date = ?
       WHERE uuid IN (${placeholders}) AND active = 1`,
      [byUuid, byName, reason, now, ...variants],
    );
    const affected = Number(result?.affectedRows || 0);
    return {
      ok: true,
      status: 200,
      revoked: affected,
      message: affected > 0 ? `${kind === "mute" ? "Unmute" : "Unban"} LiteBans completato.` : "Nessuna sanzione attiva da revocare.",
    };
  } catch (err) {
    global.logger?.error?.(`[litebans] revoke ${kind}:`, err?.message || err);
    return { ok: false, status: 500, error: "revoke_failed", message: "Impossibile aggiornare LiteBans." };
  }
}

async function revokeBan(uuid?, opts?) {
  return revokePunishment("ban", uuid, opts);
}

async function revokeMute(uuid?, opts?) {
  return revokePunishment("mute", uuid, opts);
}

const LIST_KINDS = ["ban", "mute", "kick", "warn"] as const;
type ListKind = (typeof LIST_KINDS)[number];

function kindToTable(kind?) {
  if (kind === "mute") return table("mutes");
  if (kind === "kick") return table("kicks");
  if (kind === "warn") return table("warnings");
  return table("bans");
}

function hasUntilAndActive(kind?) {
  return kind === "ban" || kind === "mute" || kind === "warn";
}

async function countPunishments() {
  const p = await getPool();
  const empty = { all: 0, ban: 0, mute: 0, kick: 0, warn: 0 };
  if (!p) return { ok: false, configured: false, counts: empty };
  const counts = { ...empty };
  for (const kind of LIST_KINDS) {
    try {
      const [rows] = await p.query(`SELECT COUNT(*) AS c FROM \`${kindToTable(kind)}\``);
      counts[kind] = Number((Array.isArray(rows) && rows[0]?.c) || 0) || 0;
    } catch (err) {
      global.logger?.warn?.(`[litebans] count ${kind}:`, err?.message || err);
      counts[kind] = 0;
    }
  }
  counts.all = counts.ban + counts.mute + counts.kick + counts.warn;
  return { ok: true, configured: true, counts };
}

async function resolveNamesByUuid(p?, uuids?) {
  const history = table("history");
  const uniq = Array.from(new Set((uuids || []).map((u?) => String(u || "").trim()).filter(Boolean)));
  const map = new Map();
  if (!uniq.length) return map;
  /* LiteBans history: ultimo nick per uuid (varianti dashed/compact). */
  const variants = [];
  const ownerOf = new Map();
  for (const u of uniq) {
    for (const v of uuidVariants(u)) {
      variants.push(v);
      ownerOf.set(v, u);
      ownerOf.set(v.toLowerCase(), u);
    }
  }
  const chunk = 80;
  for (let i = 0; i < variants.length; i += chunk) {
    const slice = variants.slice(i, i + chunk);
    const ph = slice.map(() => "?").join(",");
    try {
      const [rows] = await p.query(
        `SELECT name, uuid FROM \`${history}\` WHERE uuid IN (${ph}) ORDER BY date DESC`,
        slice,
      );
      for (const row of Array.isArray(rows) ? rows : []) {
        const raw = String(row?.uuid || "");
        const key = ownerOf.get(raw) || ownerOf.get(raw.toLowerCase());
        const name = String(row?.name || "").trim();
        if (!key || !name) continue;
        const dashed = normalizeUuid(key) || key;
        const compact = dashed.replace(/-/g, "");
        if (!map.has(dashed)) map.set(dashed, name);
        if (compact && !map.has(compact)) map.set(compact, name);
        if (!map.has(key)) map.set(key, name);
      }
    } catch (err) {
      global.logger?.warn?.("[litebans] name resolve:", err?.message || err);
      break;
    }
  }
  return map;
}

function mapPunishmentRow(kind?, row?, nameMap?) {
  const uuid = normalizeUuid(row?.uuid) || String(row?.uuid || "");
  const byUuid = normalizeUuid(row?.banned_by_uuid) || String(row?.banned_by_uuid || "");
  const playerName =
    (uuid && (nameMap?.get(uuid) || nameMap?.get(uuid.replace(/-/g, "")))) ||
    (row?.uuid && nameMap?.get(String(row.uuid))) ||
    "";
  const staffName = String(row?.banned_by_name || "Console").trim() || "Console";
  const time = Number(row?.time) || 0;
  const until = hasUntilAndActive(kind) ? Number(row?.until) || 0 : 0;
  const active = hasUntilAndActive(kind) ? Number(row?.active) === 1 : false;
  const removedBy = String(row?.removed_by_name || "").trim();
  const removedAt = Number(row?.removed_by_date) || 0;
  let status = "active";
  let statusLabel = "";
  if (kind === "kick") {
    status = "kick";
    statusLabel = "";
  } else if (!active) {
    status = "removed";
    const verb = kind === "mute" ? "Smutato" : kind === "warn" ? "Rimosso" : "Sbannato";
    statusLabel = removedBy ? `${verb} da ${removedBy}` : "Revocata";
  } else if (until > 0 && until < Date.now()) {
    status = "expired";
    statusLabel = "Scaduta";
  } else if (until < 0 || until === 0) {
    status = "permanent";
    statusLabel = "Permanente";
  } else {
    status = "active";
    statusLabel = "";
  }
  return {
    id: Number(row?.id) || 0,
    kind,
    uuid,
    playerName: playerName || (uuid ? uuid.slice(0, 8) : "—"),
    staffName,
    staffUuid: byUuid,
    reason: String(row?.reason || "—").trim() || "—",
    time,
    until,
    active,
    removedBy,
    removedAt,
    status,
    statusLabel,
  };
}

async function listPunishments(opts: Record<string, any> = {}) {
  const p = await getPool();
  if (!p) {
    return {
      ok: false,
      status: 503,
      error: "litebans_unconfigured",
      message: "LiteBans non configurato sul server API.",
      items: [],
      counts: { all: 0, ban: 0, mute: 0, kick: 0, warn: 0 },
      page: 1,
      pageSize: 25,
      total: 0,
    };
  }
  const rawKind = String(opts.kind || "all").trim().toLowerCase();
  const kind =
    rawKind === "all" || !rawKind
      ? "all"
      : (LIST_KINDS as readonly string[]).includes(rawKind)
        ? rawKind
        : "all";
  const q = String(opts.q || "")
    .trim()
    .slice(0, 64);
  const page = Math.max(1, Math.min(500, Number(opts.page) || 1));
  const pageSize = Math.max(10, Math.min(100, Number(opts.pageSize) || 40));
  const offset = (page - 1) * pageSize;

  const countsOut = await countPunishments();
  const counts = countsOut.counts || { all: 0, ban: 0, mute: 0, kick: 0, warn: 0 };

  const kinds: ListKind[] = kind === "all" ? [...LIST_KINDS] : [kind as ListKind];
  const selectParts = [];
  const params = [];

  for (const k of kinds) {
    const tbl = kindToTable(k);
    const withMeta = hasUntilAndActive(k);
    const untilExpr = withMeta ? "`until`" : "0 AS `until`";
    const activeExpr = withMeta ? "active" : "0 AS active";
    const removedName = withMeta ? "removed_by_name" : "NULL AS removed_by_name";
    const removedDate = withMeta ? "removed_by_date" : "0 AS removed_by_date";
    let where = "1=1";
    const localParams = [];
    if (q) {
      const asUuid = normalizeUuid(q);
      if (asUuid) {
        const vars = uuidVariants(asUuid);
        where += ` AND uuid IN (${vars.map(() => "?").join(",")})`;
        localParams.push(...vars);
      } else {
        /* match nick via history oppure staff name */
        const history = table("history");
        where += ` AND (
          LOWER(banned_by_name) LIKE LOWER(?)
          OR uuid IN (SELECT h.uuid FROM \`${history}\` h WHERE LOWER(h.name) LIKE LOWER(?))
        )`;
        const like = `%${q.replace(/[%_]/g, "")}%`;
        localParams.push(like, like);
      }
    }
    selectParts.push(
      `(SELECT id, uuid, reason, banned_by_name, banned_by_uuid, time, ${untilExpr}, ${activeExpr}, ${removedName}, ${removedDate}, '${k}' AS kind
        FROM \`${tbl}\` WHERE ${where})`,
    );
    params.push(...localParams);
  }

  if (!selectParts.length) {
    return { ok: true, status: 200, items: [], counts, page, pageSize, total: 0, kind };
  }

  const unionSql = selectParts.join(" UNION ALL ");
  let total = kind === "all" ? counts.all : counts[kind] || 0;
  try {
    if (q) {
      const [countRows] = await p.query(`SELECT COUNT(*) AS c FROM (${unionSql}) AS u`, params);
      total = Number((Array.isArray(countRows) && countRows[0]?.c) || 0) || 0;
    }
    const [rows] = await p.query(
      `SELECT * FROM (${unionSql}) AS u ORDER BY time DESC LIMIT ? OFFSET ?`,
      [...params, pageSize, offset],
    );
    const list = Array.isArray(rows) ? rows : [];
    const nameMap = await resolveNamesByUuid(
      p,
      list.flatMap((r?) => [r?.uuid, r?.banned_by_uuid]),
    );
    const items = list.map((r?) => mapPunishmentRow(r?.kind, r, nameMap));
    return { ok: true, status: 200, items, counts, page, pageSize, total, kind };
  } catch (err) {
    global.logger?.error?.("[litebans] list:", err?.message || err);
    return {
      ok: false,
      status: 502,
      error: "litebans_query_failed",
      message: "LiteBans non raggiungibile o tabelle assenti.",
      items: [],
      counts,
      page,
      pageSize,
      total: 0,
      kind,
    };
  }
}

export = {
  isConfigured,
  normalizeMcName,
  normalizeUuid,
  resolvePlayer,
  hasActiveBan,
  hasActiveMute,
  revokeBan,
  revokeMute,
  countPunishments,
  listPunishments,
};

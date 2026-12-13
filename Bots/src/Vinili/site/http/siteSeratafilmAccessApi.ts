const crypto = require("crypto") as typeof import("crypto");
const fs = require("fs") as typeof import("fs");
const path = require("path") as typeof import("path");
const { resolveWebsiteCandidatureMember } = require("../staff/candidature/candidatureApplicationHandlers") as typeof import("../staff/candidature/candidatureApplicationHandlers");
const IDs = require("../../Config/ids") as typeof import("../../Config/ids");
const {
  resolveStaffProfileKind,
  PROFILE_FULL,
  PROFILE_PM_ONLY,
  PROFILE_BLOGGER_ONLY,
} = require("../../Staff/utils/staffProfilePanelRuntime") as typeof import("../../Staff/utils/staffProfilePanelRuntime");
const {
  canAccessSerataFilmPage,
  canServeSerataFilmStream,
  memberHasSerataEventRoleAccess,
} = require("../../Staff/utils/serataFilmAttendanceUtils") as typeof import("../../Staff/utils/serataFilmAttendanceUtils");
/* Pagina serata film: staff full (non soli PM/Blogger) + chi ha il ruolo commemorativo dell'evento in corso. */
/* il Director non è High Staff: entra come staff (PROFILE_FULL) */
const HIGH_STAFF_ACCESS_ROLE_IDS = [IDs.roles?.Founder, IDs.roles?.Admin, IDs.roles?.HighStaff]
  .map((id?) => String(id || "").trim())
  .filter(Boolean);

function memberHasHighStaffAccess(member?) {
  if (!member?.roles?.cache) return false;
  return HIGH_STAFF_ACCESS_ROLE_IDS.some((roleId?) => member.roles.cache.has(roleId));
}

function memberHasSeratafilmStaffAccess(member?) {
  const kind = resolveStaffProfileKind(member);
  if (kind === PROFILE_PM_ONLY || kind === PROFILE_BLOGGER_ONLY) return false;
  return kind === PROFILE_FULL || memberHasHighStaffAccess(member);
}

function memberHasSeratafilmPageAccess(member?) {
  return memberHasSeratafilmStaffAccess(member) || memberHasSerataEventRoleAccess(member, new Date());
}

const SERATA_FORBIDDEN_MESSAGE =
  "Questa pagina è per lo staff e per chi partecipa all’evento in corso (ruolo commemorativo su Discord).";

/**
 * Membro che può usare la pagina serata film (staff full o ruolo dell'evento in corso).
 * Non applica il blocco delle 20:45: lo fa chi chiama, dove serve.
 */
async function resolveSeratafilmMember(client?, accessToken?) {
  const resolved: any = await resolveWebsiteCandidatureMember(client, accessToken);
  if (!resolved?.ok) {
    return {
      ok: false,
      status: Number(resolved?.status) || 403,
      error: resolved?.error || "forbidden",
      message: resolved?.message || "Accesso negato.",
    };
  }
  const member = resolved.member;
  if (!memberHasSeratafilmPageAccess(member)) {
    return { ok: false, status: 403, error: "forbidden", message: SERATA_FORBIDDEN_MESSAGE };
  }
  return { ok: true, member, isStaff: memberHasSeratafilmStaffAccess(member) };
}
const ACCESS_CACHE_TTL_MS = 90_000;
const ACCESS_CACHE_MAX = 400;
const FILM_STREAM_TTL_MS = 4 * 60 * 60 * 1000;
const accessCache = new Map();

function normalizeHeaderSecret(raw?) {
  if (raw == null) return "";
  const s = String(raw).trim();
  if (!s) return "";
  const lower = s.toLowerCase();
  if (lower.startsWith("bearer ")) return s.slice(7).trim();
  return s;
}

function filmStreamSecret() {
  return String(process.env.VC_SERATAFILM_FILM_SECRET || process.env.SITE_WEBHOOK_SECRET || "").trim();
}

function accessCacheKey(token?) {
  return crypto.createHash("sha256").update(String(token || "")).digest("hex").slice(0, 40);
}

function pruneAccessCache() {
  const now = Date.now();
  for (const [key, entry] of accessCache) {
    if (!entry || Number(entry.exp || 0) <= now) accessCache.delete(key);
  }
  if (accessCache.size <= ACCESS_CACHE_MAX) return;
  const keys = [...accessCache.keys()];
  for (let i = 0; i < keys.length - ACCESS_CACHE_MAX; i += 1) {
    accessCache.delete(keys[i]);
  }
}

function readCachedAccess(token?) {
  const key = accessCacheKey(token);
  const entry = accessCache.get(key);
  if (!entry || Number(entry.exp || 0) <= Date.now()) {
    accessCache.delete(key);
    return null;
  }
  return entry;
}

function writeCachedAccess(token?, payload?) {
  pruneAccessCache();
  accessCache.set(accessCacheKey(token), {
    ...payload,
    exp: Date.now() + ACCESS_CACHE_TTL_MS,
  });
}

function createFilmStreamToken(userId?) {
  const uid = String(userId || "").trim();
  if (!uid) return "";
  const exp = Date.now() + FILM_STREAM_TTL_MS;
  const payload = `${uid}:${exp}`;
  const sig = crypto.createHmac("sha256", filmStreamSecret()).update(payload).digest("base64url");
  return Buffer.from(`${payload}:${sig}`).toString("base64url");
}

function verifyFilmStreamToken(st?) {
  try {
    const raw = Buffer.from(String(st || ""), "base64url").toString("utf8");
    const parts = raw.split(":");
    if (parts.length !== 3) return null;
    const [userId, expStr, sig] = parts;
    const exp = Number(expStr);
    if (!userId || !Number.isFinite(exp) || Date.now() > exp) return null;
    const payload = `${userId}:${expStr}`;
    const expect = crypto.createHmac("sha256", filmStreamSecret()).update(payload).digest("base64url");
    if (sig !== expect) return null;
    return { userId, exp };
  } catch (_) {
    return null;
  }
}

function buildFilmStreamUrl(userId?) {
  const st = createFilmStreamToken(userId);
  if (!st) return "";
  return `/webhooks/site-seratafilm-film?st=${encodeURIComponent(st)}`;
}

/**
 * Default CDN. Finché cdn.vinili.xyz non è attivo (NS/R2), resta il dominio vecchio R2.
 * Override: VC_SERATAFILM_FILM_URL (http/s) o VC_SERATAFILM_FILM_FILE (path locale).
 */
const DEFAULT_SERATAFILM_LINK_FILM =
  "https://cdn.vinili.xyz/images/seratafilm/limpero-colpisce-ancora.mp4";

function readSeratafilmLinkFilm() {
  const envUrl = String(process.env.VC_SERATAFILM_FILM_URL || "").trim();
  if (envUrl) return envUrl;
  const envPath = String(process.env.VC_SERATAFILM_FILM_FILE || "").trim();
  if (envPath) return envPath;
  return DEFAULT_SERATAFILM_LINK_FILM;
}

/** Locale su disco, oppure URL http(s) CDN (niente copia sulla VPS). */
function resolveSeratafilmFilmSource() {
  const link = readSeratafilmLinkFilm();
  if (/^https?:\/\//i.test(link)) {
    return { kind: "url", url: link };
  }
  const wwwRoot = String(process.env.VC_WWW_ROOT || "/var/www/viniliecaffe").trim() || "/var/www/viniliecaffe";
  if (link.startsWith("/")) {
    const full = path.join(wwwRoot, link.replace(/^\//, ""));
    if (fs.existsSync(full)) return { kind: "file", path: full };
  }
  if (link && fs.existsSync(link)) return { kind: "file", path: link };
  const fallback = path.join(wwwRoot, "images/evento-hogwarts/streamingcommunityz-web.mp4");
  if (fs.existsSync(fallback)) return { kind: "file", path: fallback };
  return { kind: "missing", path: "", url: "" };
}

/**
 * Copia locale del film (sulla VPS): nginx lo manda da sé con X-Accel-Redirect (salti nel film, chi chiude la
 * pagina, tanta gente insieme) senza passare dal CDN durante la serata. Prima il server rigirava il video dal
 * CDN pezzo per pezzo e, sotto carico, il CDN a volte rifiutava le richieste: il player si bloccava a caso.
 * Il file si scarica da solo in background la prima volta che serve (o all'avvio).
 */
const FILM_CACHE_DIR = String(process.env.VC_SERATAFILM_CACHE_DIR || "/var/www/seratafilm-cache").trim();
const FILM_CACHE_URI = "/_seratafilm_files/";
let filmDownload: Promise<void> | null = null;

function filmCacheName(url?) {
  try {
    return path.basename(new URL(String(url || "")).pathname).replace(/[^A-Za-z0-9._-]/g, "_");
  } catch {
    return "";
  }
}

function cachedFilmReady(url?) {
  const name = filmCacheName(url);
  if (!name) return "";
  const full = path.join(FILM_CACHE_DIR, name);
  try {
    const meta = JSON.parse(fs.readFileSync(`${full}.ok`, "utf8"));
    const st = fs.statSync(full);
    if (st.isFile() && Number(meta?.size) === st.size && st.size > 0) return name;
  } catch (_) {}
  return "";
}

function filmUrlFallbacks(url?) {
  const u = String(url || "").trim();
  if (!u) return [];
  const out = [u];
  if (/cdn\.vinili\.xyz/i.test(u)) out.push(u.replace(/cdn\.vinili\.xyz/gi, "cdn.viniliecaffe.it"));
  if (/cdn\.viniliecaffe\.it/i.test(u)) out.push(u.replace(/cdn\.viniliecaffe\.it/gi, "cdn.vinili.xyz"));
  return [...new Set(out)];
}

function ensureFilmCached(url?) {
  const primary = String(url || "").trim();
  const name = filmCacheName(primary);
  if (!name || filmDownload || cachedFilmReady(primary)) return;
  filmDownload = (async () => {
    const full = path.join(FILM_CACHE_DIR, name);
    const tmp = `${full}.part`;
    const candidates = filmUrlFallbacks(primary);
    let lastErr: any = null;
    try {
      fs.mkdirSync(FILM_CACHE_DIR, { recursive: true });
      /* con curl: il controllo anti-robot del CDN a volte rifiuta le richieste di Node dal server */
      const { execFile } = require("child_process") as typeof import("child_process");
      for (const u of candidates) {
        try {
          await new Promise<void>((ok, ko) =>
            execFile("curl", ["-sSfL", "-A", "ViniliSerataFilmCache/1", "-o", tmp, u], { timeout: 60 * 60 * 1000 }, (err) =>
              err ? ko(err) : ok(),
            ),
          );
          const size = fs.statSync(tmp).size;
          const head = await fetch(u, { method: "HEAD", headers: { "User-Agent": "ViniliSerataFilmCache/1" } }).catch(() => null);
          const expected = Number(head?.headers?.get("content-length") || 0);
          if (expected && expected !== size) throw new Error(`incompleto ${size}/${expected}`);
          if (size < 1024 * 1024) throw new Error(`file troppo piccolo (${size})`);
          fs.renameSync(tmp, full);
          fs.writeFileSync(`${full}.ok`, JSON.stringify({ size, url: u, at: new Date().toISOString() }));
          for (const f of fs.readdirSync(FILM_CACHE_DIR)) {
            if (f !== name && f !== `${name}.ok`) fs.rmSync(path.join(FILM_CACHE_DIR, f), { force: true });
          }
          console.log(`[SERATAFILM] film copiato sul server: ${name} (${Math.round(size / 1048576)} MB) da ${u}`);
          return;
        } catch (err) {
          lastErr = err;
          fs.rmSync(tmp, { force: true });
        }
      }
      throw lastErr || new Error("copia film fallita");
    } catch (err) {
      fs.rmSync(tmp, { force: true });
      global.logger?.warn?.("[SERATAFILM] copia del film non riuscita:", (err as any)?.message || err);
    } finally {
      filmDownload = null;
    }
  })();
}

/** All'avvio: prepara subito la copia del film della settimana. */
setTimeout(() => {
  try {
    const src = resolveSeratafilmFilmSource();
    if (src.kind === "url" && src.url) ensureFilmCached(src.url);
  } catch (_) {}
}, 30_000).unref?.();

function resolveFilmStreamUrlForUser(userId?) {
  /* Sempre same-origin: il player può leggere i frame (skip titoli) senza CORS CDN. */
  return buildFilmStreamUrl(userId);
}

async function proxyCdnVideoRange(req?, res?, remoteUrl?) {
  const url = String(remoteUrl || "").trim();
  if (!url) {
    res.status(404).type("text/plain").send("not_found");
    return;
  }
  const range = String(req.headers.range || "").trim();
  const headers: Record<string, string> = {
    Accept: "*/*",
    "User-Agent": "ViniliSerataFilmProxy/1",
  };
  if (range) headers.Range = range;
  let upstream;
  /* chi chiude la pagina o salta avanti: si smette di scaricare dal CDN (prima continuava fino alla fine) */
  const ctrl = new AbortController();
  res.on("close", () => ctrl.abort());
  try {
    upstream = await fetch(url, { headers, redirect: "follow", signal: ctrl.signal });
  } catch {
    res.status(502).type("text/plain").send("upstream_error");
    return;
  }
  if (!upstream.ok && upstream.status !== 206) {
    res.status(upstream.status === 404 ? 404 : 502).type("text/plain").send("upstream_status");
    return;
  }
  const outHeaders: Record<string, string> = {
    "Content-Type": upstream.headers.get("content-type") || "video/mp4",
    "Accept-Ranges": "bytes",
    "Cache-Control": "private, no-store",
    /* writeHead sostituisce i CORS del middleware: senza ACAO il canvas skip-titoli si sporca. */
    "Access-Control-Allow-Origin": String(res.getHeader("Access-Control-Allow-Origin") || "*"),
    "Cross-Origin-Resource-Policy": "cross-origin",
  };
  const cr = upstream.headers.get("content-range");
  const cl = upstream.headers.get("content-length");
  if (cr) outHeaders["Content-Range"] = cr;
  if (cl) outHeaders["Content-Length"] = cl;
  const vary = res.getHeader("Vary");
  if (vary) outHeaders.Vary = String(vary);
  res.writeHead(upstream.status, outHeaders);
  if (!upstream.body) {
    res.end();
    return;
  }
  const { Readable } = require("stream") as typeof import("stream");
  const body = Readable.fromWeb(upstream.body as any);
  body.on("error", () => res.destroy());
  body.pipe(res);
}

function pipeVideoRange(req?, res?, filePath?) {
  fs.stat(filePath, (err?, stat?) => {
    if (err || !stat || !stat.isFile()) {
      return res.status(404).type("text/plain").send("not_found");
    }
    const total = stat.size;
    const range = String(req.headers.range || "").trim();
    const commonHeaders: Record<string, string> = {
      "Content-Type": "video/mp4",
      "Accept-Ranges": "bytes",
      "Cache-Control": "private, no-store",
      "Access-Control-Allow-Origin": String(res.getHeader("Access-Control-Allow-Origin") || "*"),
      "Cross-Origin-Resource-Policy": "cross-origin",
    };
    const vary = res.getHeader("Vary");
    if (vary) commonHeaders.Vary = String(vary);
    const m = range.match(/^bytes=(\d*)-(\d*)$/i);
    if (m) {
      let start = m[1] === "" ? 0 : Number(m[1]);
      let end = m[2] === "" ? total - 1 : Number(m[2]);
      if (!Number.isFinite(start) || start < 0) start = 0;
      if (!Number.isFinite(end) || end >= total) end = total - 1;
      if (start > end || start >= total) {
        res.writeHead(416, { ...commonHeaders, "Content-Range": `bytes */${total}` });
        return res.end();
      }
      const chunkSize = end - start + 1;
      res.writeHead(206, {
        ...commonHeaders,
        "Content-Range": `bytes ${start}-${end}/${total}`,
        "Content-Length": chunkSize,
      });
      fs.createReadStream(filePath, { start, end }).pipe(res);
      return;
    }
    res.writeHead(200, {
      ...commonHeaders,
      "Content-Length": total,
    });
    fs.createReadStream(filePath).pipe(res);
  });
}

const SERATA_LOCKED_MESSAGE =
  "La pagina si chiude alle 20:45: da lì in poi ci si vede direttamente nel palco su Discord. Riapre a serata finita.";

async function verifySeratafilmHighStaffAccess(client?, accessToken?) {
  /* Lock sabato 20:45 → chiusura stage/evento: prima della cache staff. */
  if (!(await canAccessSerataFilmPage(new Date()))) {
    return {
      ok: false,
      status: 403,
      error: "serata_locked",
      message: SERATA_LOCKED_MESSAGE,
    };
  }

  const cached = readCachedAccess(accessToken);
  if (cached) {
    if (cached.ok) {
      return {
        ok: true,
        userId: cached.userId || "",
        isHighStaff: Boolean(cached.isHighStaff),
        cached: true,
      };
    }
    return {
      ok: false,
      status: Number(cached.status) || 403,
      error: cached.error || "forbidden",
      message: cached.message || "Accesso negato.",
      cached: true,
    };
  }

  const resolved: any = await resolveWebsiteCandidatureMember(client, accessToken);
  if (!resolved.ok) {
    const st = Number(resolved.status) || 403;
    writeCachedAccess(accessToken, {
      ok: false,
      status: st,
      error: resolved.error,
      message: resolved.message,
    });
    return {
      ok: false,
      status: st,
      error: resolved.error,
      message: resolved.message,
    };
  }
  const member = resolved.member;
  if (!memberHasSeratafilmPageAccess(member)) {
    writeCachedAccess(accessToken, {
      ok: false,
      status: 403,
      error: "forbidden",
      message: SERATA_FORBIDDEN_MESSAGE,
    });
    return {
      ok: false,
      status: 403,
      error: "forbidden",
      message: SERATA_FORBIDDEN_MESSAGE,
    };
  }
  const userId = String(member.user?.id || member.id || "").trim();
  const isHighStaff = memberHasHighStaffAccess(member);
  writeCachedAccess(accessToken, { ok: true, status: 200, userId, isHighStaff });
  return { ok: true, userId, isHighStaff };
}

async function handleSiteSeratafilmAccessGet(client?, req?, res?) {
  try {
    const accessToken = normalizeHeaderSecret(req.headers.authorization);
    if (!accessToken) {
      return res.status(401).json({
        ok: false,
        error: "missing_token",
        message: "Header Authorization: Bearer <token> richiesto.",
      });
    }

    const verified = await verifySeratafilmHighStaffAccess(client, accessToken);
    res.setHeader("Cache-Control", "private, no-store");
    if (!verified.ok) {
      return res.status(Number(verified.status) || 403).json({
        ok: false,
        error: verified.error || "forbidden",
        message: verified.message || "Accesso negato.",
        cached: Boolean(verified.cached),
      });
    }
    const filmStreamUrl = resolveFilmStreamUrlForUser(verified.userId);
    const isHighStaff = Boolean(verified.isHighStaff);
    return res.status(200).json({
      ok: true,
      allowed: true,
      isHighStaff,
      canManage: isHighStaff,
      filmStreamUrl,
      cached: Boolean(verified.cached),
    });
  } catch (err) {
    global.logger?.error?.("[WEBHOOK] site-seratafilm-access:", err);
    return res.status(500).json({ ok: false, error: "internal", message: "Errore interno." });
  }
}

async function handleSiteSeratafilmFilmGet(client?, req?, res?) {
  try {
    /* Stream indipendente dal lock pagina: resta su fino alla chiusura evento. */
    if (!(await canServeSerataFilmStream(new Date()))) {
      return res.status(403).type("text/plain").send("serata_locked");
    }
    const st = String(req.query?.st || "").trim();
    let allowed = Boolean(verifyFilmStreamToken(st));
    if (!allowed) {
      const accessToken = normalizeHeaderSecret(req.headers.authorization);
      if (accessToken) {
        /* Solo auth staff: non riusare verify completo (quel path applica il lock pagina). */
        const cached = readCachedAccess(accessToken);
        if (cached?.ok) {
          allowed = true;
        } else {
          const resolved: any = await resolveWebsiteCandidatureMember(client, accessToken);
          if (resolved?.ok && memberHasSeratafilmPageAccess(resolved.member)) {
            const userId = String(resolved.member.user?.id || resolved.member.id || "").trim();
            writeCachedAccess(accessToken, {
              ok: true,
              status: 200,
              userId,
              isHighStaff: memberHasHighStaffAccess(resolved.member),
            });
            allowed = true;
          }
        }
      }
    }
    if (!allowed) {
      return res.status(401).type("text/plain").send("unauthorized");
    }
    const src = resolveSeratafilmFilmSource();
    if (src.kind === "url" && src.url) {
      /* Copia locale: stream da disco con Range.
         Prima: X-Accel-Redirect verso /_seratafilm_files/ — su api.vinili.xyz la location
         non c’era → 200 vuoto e il player restava sulla locandina. */
      const cached = cachedFilmReady(src.url);
      if (cached) {
        const full = path.join(FILM_CACHE_DIR, cached);
        if (fs.existsSync(full)) return pipeVideoRange(req, res, full);
      }
      ensureFilmCached(src.url);
      return proxyCdnVideoRange(req, res, src.url);
    }
    if (src.kind !== "file" || !src.path) {
      return res.status(404).type("text/plain").send("not_found");
    }
    return pipeVideoRange(req, res, src.path);
  } catch (err) {
    global.logger?.error?.("[WEBHOOK] site-seratafilm-film:", err);
    return res.status(500).type("text/plain").send("internal");
  }
}

export = {
  resolveSeratafilmMember,
  SERATA_FORBIDDEN_MESSAGE,
  handleSiteSeratafilmAccessGet,
  handleSiteSeratafilmFilmGet,
};

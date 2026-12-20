const IDs = require("../../Config/ids") as typeof import("../../Config/ids");

function resolvePublicSiteBase() {
  return String(process.env.WEBSITE_PUBLIC_URL || "https://www.vinili.xyz")
    .trim()
    .replace(/\/+$/, "");
}

function resolveDiscordOauthClientIdForSite() {
  return String(
    process.env.DISCORD_OAUTH_CLIENT_ID ||
      process.env.WEBSITE_OAUTH_CLIENT_ID ||
      IDs?.bots?.ViniliCaffeBot ||
      "",
  ).trim();
}

function normalizeOauthRedirectUri(raw?) {
  const s = String(raw || "").trim();
  if (!s) return "";
  try {
    const u = new URL(s);
    if (u.protocol !== "https:" && u.hostname !== "localhost" && u.hostname !== "127.0.0.1") return "";
    u.hash = "";
    u.search = "";
    /* Discord confronta l'URI esatto: teniamo sempre lo slash finale sulla root */
    if (u.pathname === "" || u.pathname === "/") {
      u.pathname = "/";
      return u.toString();
    }
    return u.toString().replace(/\/+$/, "") + (s.endsWith("/") ? "/" : "");
  } catch {
    return "";
  }
}

/** Host ammessi per OAuth (www, apex, beta, store, shop — nuovo + legacy). */
function defaultOauthRedirectHosts() {
  return [
    "www.vinili.xyz",
    "vinili.xyz",
    "beta.vinili.xyz",
    "store.vinili.xyz",
    "www.store.vinili.xyz",
    "shop.vinili.xyz",
    "www.shop.vinili.xyz",
    "www.viniliecaffe.it",
    "viniliecaffe.it",
    "beta.viniliecaffe.it",
  ];
}

function listAllowedOauthRedirectUris() {
  const out = new Set();
  const primary = normalizeOauthRedirectUri(
    process.env.DISCORD_OAUTH_REDIRECT_URI || process.env.WEBSITE_OAUTH_REDIRECT_URI || `${resolvePublicSiteBase()}/`,
  );
  if (primary) out.add(primary);

  const extra = String(process.env.DISCORD_OAUTH_REDIRECT_URIS || process.env.WEBSITE_OAUTH_REDIRECT_URIS || "")
    .split(/[,;\s]+/)
    .map((x) => normalizeOauthRedirectUri(x))
    .filter(Boolean);
  for (const u of extra) out.add(u);

  for (const host of defaultOauthRedirectHosts()) {
    out.add(`https://${host}/`);
  }
  return Array.from(out);
}

function isAllowedOauthRedirectUri(raw?) {
  const n = normalizeOauthRedirectUri(raw);
  if (!n) return false;
  return listAllowedOauthRedirectUris().includes(n);
}

function originFromRequest(req?) {
  const headers = req?.headers || {};
  const origin = String(headers.origin || "").trim();
  if (origin) {
    try {
      return new URL(origin).origin;
    } catch {
      /* ignore */
    }
  }
  const referer = String(headers.referer || headers.referrer || "").trim();
  if (referer) {
    try {
      return new URL(referer).origin;
    } catch {
      /* ignore */
    }
  }
  const xfHost = String(headers["x-forwarded-host"] || "").split(",")[0].trim();
  const host = xfHost || String(headers.host || "").trim();
  if (host) {
    const proto = String(headers["x-forwarded-proto"] || "https").split(",")[0].trim() || "https";
    try {
      return new URL(`${proto}://${host}`).origin;
    } catch {
      /* ignore */
    }
  }
  return "";
}

/**
 * Redirect OAuth per questa richiesta: se arrivi da beta → beta, da www → www.
 * Fallback: DISCORD_OAUTH_REDIRECT_URI / sito pubblico.
 */
function resolveDiscordOauthRedirectUriForSite(req?) {
  const allowed = listAllowedOauthRedirectUris();
  const origin = originFromRequest(req);
  if (origin) {
    const cand = normalizeOauthRedirectUri(`${origin}/`);
    if (cand && allowed.includes(cand)) return cand;
  }
  const fromEnv = normalizeOauthRedirectUri(
    process.env.DISCORD_OAUTH_REDIRECT_URI || process.env.WEBSITE_OAUTH_REDIRECT_URI || "",
  );
  if (fromEnv && allowed.includes(fromEnv)) return fromEnv;
  return allowed[0] || `${resolvePublicSiteBase()}/`;
}

function normalizeSiteOAuthReturnPath(raw?) {
  const s = String(raw ?? "").trim();
  if (!s) return "";
  let decoded = s;
  try {
    decoded = decodeURIComponent(s);
  } catch {
    return "";
  }
  if (decoded.indexOf("://") !== -1) return "";
  if (!decoded.startsWith("/")) return "";
  if (decoded.startsWith("//")) return "";
  if (decoded.indexOf("\0") !== -1) return "";
  return decoded;
}

export = {
  resolvePublicSiteBase,
  resolveDiscordOauthClientIdForSite,
  resolveDiscordOauthRedirectUriForSite,
  normalizeSiteOAuthReturnPath,
  listAllowedOauthRedirectUris,
  isAllowedOauthRedirectUri,
  normalizeOauthRedirectUri,
};

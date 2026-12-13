/**
 * Proxy same-origin → api.vinili.xyz per path dinamici.
 * Importante: inoltrare Set-Cookie con getSetCookie()/append (Headers li mangia).
 */
const API = "https://api.vinili.xyz";

const PROXY_PREFIXES = ["/webhooks/", "/v1/", "/status-kuma/", "/js/i18n/locales/"];
const PROXY_EXACT = new Set([
  "/live-stats-extra.json",
  "/discord-invite.json",
  "/site-analytics.json",
  "/images/og-server-icon.gif",
]);

function shouldProxy(pathname) {
  const bare = pathname.length > 1 && pathname.endsWith("/") ? pathname.slice(0, -1) : pathname;
  if (PROXY_EXACT.has(pathname) || PROXY_EXACT.has(bare)) return true;
  return PROXY_PREFIXES.some((p) => bare === p.slice(0, -1) || pathname.startsWith(p) || bare.startsWith(p));
}

function targetUrl(request) {
  const src = new URL(request.url);
  if (src.pathname === "/images/og-server-icon.gif") {
    return new URL("/webhooks/site-guild-icon?size=512", API);
  }
  return new URL(`${src.pathname}${src.search}`, API);
}

import { LINGUE, TRADUZIONI, SICUREZZA } from "./_lingue.js";

const LINGUA_RE = new RegExp(`^/(${LINGUE.join("|")})(?=/|$)`);

/** Pagine tolte: il testo sta in home. Incluse slug storiche localizzate. */
const PAGINE_IN_HOME = new Set([
  "chi-siamo",
  "server-discord-italiano",
  "who-we-are",
  "quienes-somos",
  "qui-sommes-nous",
  "uber-uns",
  "quem-somos",
  "o-nas",
  "guanyu-women",
  "watashitachi-ni-tsuite",
  "uri-sogae",
  "man-nahnu",
  "over-ons",
  "hakkimizda",
  "hamare-bare-mein",
  "tentang-kami",
  "pro-nas",
  "ve-chung-toi",
  "despre-noi",
  "om-oss",
]);

function redirectHome(url) {
  return Response.redirect(new URL(`/${url.search}`, url.origin), 301);
}

function segmentoPagina(pathname, lang) {
  const parts = String(pathname || "/").split("/").filter(Boolean);
  if (lang && parts[0] === lang) return parts[1] || "";
  return parts[0] || "";
}

/**
 * Lingua nell'indirizzo: /it/classifiche/ e /en/leaderboards/ mostrano la pagina italiana /classifiche/
 * (anche i dati di navigazione …/__next.*.txt). L'indirizzo nel browser resta quello con la lingua.
 */
async function servePaginaConLingua(context, url, lang) {
  let rest = url.pathname.slice(lang.length + 1) || "/";
  for (const [da, a] of TRADUZIONI[lang] || []) {
    if (rest === da || rest.startsWith(`${da}/`)) {
      rest = a + rest.slice(da.length);
      break;
    }
  }
  /* cartella senza «/» finale: la si aggiunge (altrimenti Pages rimanda all'indirizzo senza lingua) */
  const ultimo = rest.split("/").pop() || "";
  if (!rest.endsWith("/") && !ultimo.includes(".")) rest += "/";
  if (rest === "/chi-siamo/" || rest === "/server-discord-italiano/") {
    return redirectHome(url);
  }
  const asset = new URL(`${rest}${url.search}`, url.origin);
  const res = await context.env.ASSETS.fetch(new Request(asset, context.request));
  const out = new Response(res.body, res);
  /* _headers non vale per le risposte delle funzioni: stesse intestazioni di sicurezza delle altre pagine */
  for (const [k, v] of Object.entries(SICUREZZA)) if (!out.headers.has(k)) out.headers.set(k, v);
  return out;
}

export async function onRequest(context) {
  const { request, next } = context;
  const url = new URL(request.url);
  const lang = LINGUA_RE.exec(url.pathname)?.[1];
  if (
    (request.method === "GET" || request.method === "HEAD") &&
    PAGINE_IN_HOME.has(segmentoPagina(url.pathname, lang))
  ) {
    return redirectHome(url);
  }
  if (lang && (request.method === "GET" || request.method === "HEAD")) {
    try {
      return await servePaginaConLingua(context, url, lang);
    } catch {
      return next();
    }
  }
  /* Proxy API: di solito lo fa `_redirects` 200 (path NON in _routes.json).
     Se la Function viene invocata lo stesso, non fare mai `next()` → altrimenti 404.html. */
  if (!shouldProxy(url.pathname)) return next();

  /* Film MP4: non proxyare da Pages (Range/buffer su file enormi). Il player punta già a api.*;
     se arriva ancora same-origin, rimanda al VPS. */
  if (/^\/webhooks\/site-seratafilm-film\/?$/i.test(url.pathname)) {
    return Response.redirect(new URL(`${url.pathname}${url.search}`, API), 302);
  }

  try {
    const target = targetUrl(request);
    const headers = new Headers(request.headers);
    headers.delete("host");
    headers.set("x-forwarded-host", url.host);
    headers.set("x-forwarded-proto", "https");
    /* IP vero del visitatore (per il ban IP del sito): quello che arriva dal browser si sovrascrive sempre */
    headers.set("x-vinili-ip", request.headers.get("cf-connecting-ip") || "");
    /* Origin del browser (www): così CORS/cookie lato API restano coerenti */
    if (!headers.has("origin") && url.origin) headers.set("origin", url.origin);

    const init = {
      method: request.method,
      headers,
      redirect: "manual",
    };
    if (request.method !== "GET" && request.method !== "HEAD") {
      init.body = request.body;
      init.duplex = "half";
    }

    const res = await fetch(target, init);
    const out = new Headers(res.headers);
    out.delete("cf-mitigated");
    /* Set-Cookie non sopravvive a `new Headers(res.headers)`: va ricopiato a mano */
    out.delete("set-cookie");
    const setCookies =
      typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : [];

    const response = new Response(res.body, {
      status: res.status,
      statusText: res.statusText,
      headers: out,
    });
    for (const line of setCookies) {
      if (line) response.headers.append("Set-Cookie", line);
    }
    return response;
  } catch {
    return new Response(JSON.stringify({ ok: false, error: "proxy_failed" }), {
      status: 502,
      headers: { "content-type": "application/json; charset=utf-8" },
    });
  }
}

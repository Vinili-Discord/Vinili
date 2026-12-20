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

/** Path legacy hub → `?t=` / `?view=` con merge query (slug, id, room, …). */
function hubLegacyRedirect(url) {
  let path = url.pathname.replace(/\/+$/, "") || "/";
  /* togli prefisso lingua /it/… e slug tradotto → italiano (/en/showcase/listing → /vetrina/scheda) */
  const langM = LINGUA_RE.exec(path);
  let langPrefix = "";
  let lang = "";
  if (langM) {
    lang = langM[1];
    langPrefix = `/${lang}`;
    path = path.slice(langM[0].length) || "/";
    path = path.replace(/\/+$/, "") || "/";
    for (const [da, a] of TRADUZIONI[lang] || []) {
      if (path === da || path.startsWith(`${da}/`)) {
        path = a + path.slice(da.length);
        break;
      }
    }
  }
  const qs = new URLSearchParams(url.searchParams);
  const go = (hub, tab, mutate) => {
    mutate?.(qs);
    qs.set("t", tab);
    let hubOut = hub;
    if (lang) {
      const hubBare = hub.replace(/\/+$/, "") || "/";
      for (const [da, a] of TRADUZIONI[lang] || []) {
        if (a === hubBare) {
          hubOut = da.endsWith("/") ? da : `${da}/`;
          break;
        }
      }
    }
    const q = qs.toString();
    return Response.redirect(new URL(`${langPrefix}${hubOut}${q ? `?${q}` : ""}${url.hash}`, url.origin), 301);
  };

  if (path === "/vetrina/scheda") return go("/vetrina/", "scheda");
  if (path === "/vetrina/modifica") return go("/vetrina/", "modifica");
  if (path === "/dashboard/guild") {
    return go("/dashboard/", "guild", (q) => {
      const moduleTab = q.get("t");
      if (moduleTab && moduleTab !== "guild") q.set("g", moduleTab);
      q.delete("t");
    });
  }
  if (path === "/dashboard/transcript") {
    return go("/dashboard/", "transcript", (q) => {
      const tok = q.get("t") || q.get("token");
      if (tok) q.set("token", tok);
      q.delete("t");
    });
  }
  if (path === "/quiz/music-quiz/crea" || path === "/music-quiz/crea") {
    return go("/quiz/", "music", (q) => q.set("view", "crea"));
  }
  if (path === "/quiz/music-quiz/pack" || path === "/music-quiz/pack") {
    return go("/quiz/", "music", (q) => q.set("view", "pack"));
  }
  if (path === "/quiz/music-quiz/party" || path === "/music-quiz/party") {
    return go("/quiz/", "music", (q) => q.set("view", "party"));
  }
  if (path === "/quiz/numeri/gioca") {
    return go("/quiz/", "numeri", (q) => q.set("view", "gioca"));
  }
  return null;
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
  /* slug italiano sotto /en/… (es. /en/bacheca/) → slug tradotto (/en/board/) */
  for (const [da, a] of TRADUZIONI[lang] || []) {
    if (rest === a || rest === `${a}/` || rest.startsWith(`${a}/`)) {
      const suffix = rest === a || rest === `${a}/` ? "/" : rest.slice(a.length);
      const destPath = `/${lang}${da}${suffix === "/" || suffix === "" ? "/" : suffix}`;
      return Response.redirect(new URL(`${destPath}${url.search}`, url.origin), 301);
    }
  }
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

/** Cambia a ogni fix /store/: forza 1 reload + drop SW/cache sul client. */
const STORE_BUILD = "20261217-mcstore3";

/** Host landing Survival RPG (root = homepage MC). */
const MC_LANDING_HOSTS = new Set(["minecraft.vinili.xyz", "www.minecraft.vinili.xyz"]);
/** Host negozio (root → /store/). */
const MC_STORE_ALIAS_HOSTS = new Set([
  "store.vinili.xyz",
  "www.store.vinili.xyz",
  "shop.vinili.xyz",
  "www.shop.vinili.xyz",
]);
/** Tutti gli host sito Minecraft. */
const MC_SITE_HOSTS = new Set([...MC_LANDING_HOSTS, ...MC_STORE_ALIAS_HOSTS]);
/** Host appelli Minecraft (root → /appelli/). */
const MC_APPEAL_HOSTS = new Set(["appeal.vinili.xyz", "www.appeal.vinili.xyz"]);
/** Host voto liste Minecraft (root → /vota/). */
const MC_VOTE_HOSTS = new Set(["vota.vinili.xyz", "www.vota.vinili.xyz"]);
/** Host regolamento Minecraft (root → /regole/). */
const MC_REGOLAMENTO_HOSTS = new Set(["regolamento.vinili.xyz", "www.regolamento.vinili.xyz"]);
const STORE_HOSTS = MC_SITE_HOSTS;

function isStoreHostRoot(pathname) {
  const path = pathname === "" ? "/" : pathname;
  if (path === "/") return true;
  const m = LINGUA_RE.exec(path);
  if (!m) return false;
  const rest = path.slice(m[0].length);
  return rest === "" || rest === "/";
}

function isMcStorePath(pathname) {
  const path = pathname === "" ? "/" : pathname;
  if (path === "/store" || path === "/store/") return true;
  const m = LINGUA_RE.exec(path);
  if (!m) return false;
  const rest = path.slice(m[0].length);
  return rest === "store" || rest === "store/";
}

function storeNoCacheHeaders(headers) {
  headers.set("cache-control", "no-store, no-cache, must-revalidate, max-age=0");
  headers.set("cdn-cache-control", "no-store");
  headers.set("cloudflare-cdn-cache-control", "no-store");
  headers.set("pragma", "no-cache");
  headers.set("expires", "0");
  headers.delete("etag");
  headers.delete("last-modified");
  headers.set("content-type", "text/html; charset=utf-8");
}

/** HTML /store/ con boot cache-bust (qualsiasi host: www, store, shop). */
async function serveStorePage(context, url) {
  try {
    const asset = new URL(`/store/?vb=${STORE_BUILD}`, url.origin);
    let res = await context.env.ASSETS.fetch(
      new Request(asset, { method: "GET", redirect: "manual", headers: { accept: "text/html", "cache-control": "no-cache" } }),
    );
    if ([301, 302, 307, 308].includes(res.status)) {
      const loc = res.headers.get("location") || "";
      const nextPath = loc.startsWith("http") ? new URL(loc).pathname : loc;
      if (nextPath.includes("/store")) {
        res = await context.env.ASSETS.fetch(
          new Request(new URL(`${nextPath.endsWith("/") ? nextPath : `${nextPath}/`}?vb=${STORE_BUILD}`, url.origin), {
            method: "GET",
            redirect: "manual",
            headers: { accept: "text/html", "cache-control": "no-cache" },
          }),
        );
      }
    }
    if (res.ok) {
      let html = await res.text();
      const boot =
        `<meta http-equiv="Cache-Control" content="no-store"/>` +
        `<script>(function(){var B=${JSON.stringify(STORE_BUILD)};try{if(localStorage.getItem("vc_store_build")===B)return;localStorage.setItem("vc_store_build",B);var done=function(){location.replace(location.pathname+location.search+(location.search?"&":"?")+"_="+encodeURIComponent(B)+location.hash)};if(navigator.serviceWorker){navigator.serviceWorker.getRegistrations().then(function(rs){return Promise.all(rs.map(function(r){return r.unregister()}))}).then(function(){return caches&&caches.keys?caches.keys():[]}).then(function(ks){return Promise.all((ks||[]).map(function(k){return caches.delete(k)}))}).then(done).catch(done)}else{done()}}catch(e){}})();<\/script>`;
      if (html.includes("<head>")) html = html.replace("<head>", `<head>${boot}`);
      else html = boot + html;
      const headers = new Headers(res.headers);
      for (const [k, v] of Object.entries(SICUREZZA)) if (!headers.has(k)) headers.set(k, v);
      storeNoCacheHeaders(headers);
      return new Response(html, { status: 200, headers });
    }
  } catch {
    /* 503 sotto */
  }
  return new Response("Store non disponibile.", {
    status: 503,
    headers: { "content-type": "text/plain; charset=utf-8", ...SICUREZZA },
  });
}

export async function onRequest(context) {
  const { request, next } = context;
  const url = new URL(request.url);
  const methodOk = request.method === "GET" || request.method === "HEAD";
  const path = url.pathname === "" ? "/" : url.pathname;

  const host = url.hostname.toLowerCase();

  /* Hub legacy: /vetrina/scheda, /dashboard/guild, /quiz/music-quiz/crea… → ?t= (merge query). */
  if (methodOk) {
    const hubJump = hubLegacyRedirect(url);
    if (hubJump) return hubJump;
  }

  /* appeal.vinili.xyz: root → appelli MC; resto del sito MC utilizzabile. */
  if (methodOk && MC_APPEAL_HOSTS.has(host) && !shouldProxy(path)) {
    if (isStoreHostRoot(path)) {
      return Response.redirect(new URL(`/appelli/${url.search}`, url.origin), 301);
    }
  }

  /* vota.vinili.xyz: root → voto liste MC; resto del sito MC utilizzabile. */
  if (methodOk && MC_VOTE_HOSTS.has(host) && !shouldProxy(path)) {
    if (isStoreHostRoot(path)) {
      return Response.redirect(new URL(`/vota/${url.search}`, url.origin), 301);
    }
  }

  /* regolamento.vinili.xyz: root → regole MC; resto del sito MC utilizzabile. */
  if (methodOk && MC_REGOLAMENTO_HOSTS.has(host) && !shouldProxy(path)) {
    if (isStoreHostRoot(path)) {
      return Response.redirect(new URL(`/regole/${url.search}`, url.origin), 301);
    }
  }

  /* minecraft.*: root → /play/ (landing SoftLink-safe). */
  if (methodOk && MC_LANDING_HOSTS.has(host) && !shouldProxy(path)) {
    if (isStoreHostRoot(path)) {
      return Response.redirect(new URL(`/play/${url.search}`, url.origin), 302);
    }
  }

  /* store/shop: root → /store/. */
  if (methodOk && MC_STORE_ALIAS_HOSTS.has(host) && !shouldProxy(path)) {
    if (isStoreHostRoot(path)) {
      return Response.redirect(new URL(`/store/${url.search}`, url.origin), 301);
    }
  }

  /* /store/ con cache-bust (www + host MC). */
  if (methodOk && isMcStorePath(path) && !shouldProxy(path)) {
    return serveStorePage(context, url);
  }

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

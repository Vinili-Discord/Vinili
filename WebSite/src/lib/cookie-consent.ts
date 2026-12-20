/** Consenso cookie + boot Google Analytics / Clarity / AdSense (stessa chiave del sito vecchio). */

export const GA_MEASUREMENT_ID = "G-YHM2D8LSVD";
export const CLARITY_PROJECT_ID = "zeshji2z30";
export const ADSENSE_CLIENT_ID = "ca-pub-9933035299522072";
export const COOKIE_CONSENT_KEY = "vc_cookie_consent";
/** Legacy del sito vecchio — letto in fallback. */
export const COOKIE_CONSENT_KEY_LEGACY = "vc_cookie_banner_ack_v3";

export type CookieConsentChoice = "accepted" | "rejected";

const CONSENT_MAX_AGE_SEC = 60 * 60 * 24 * 180; // 180 giorni, come /cookie/

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
    clarity?: (...args: unknown[]) => void;
    adsbygoogle?: unknown[];
    __vcGtagLoaded?: boolean;
    __vcClarityLoaded?: boolean;
    __vcAdSenseLoaded?: boolean;
  }
}

function normalizeChoice(raw: string | null | undefined): CookieConsentChoice | "" {
  const v = String(raw || "").trim();
  if (v === "accepted" || v === "rejected") return v;
  return "";
}

function readStore(store: Storage | undefined, key: string): CookieConsentChoice | "" {
  try {
    if (!store) return "";
    return normalizeChoice(store.getItem(key));
  } catch {
    return "";
  }
}

function readConsentCookie(): CookieConsentChoice | "" {
  try {
    const raw = String(document.cookie || "");
    for (const key of [COOKIE_CONSENT_KEY, COOKIE_CONSENT_KEY_LEGACY]) {
      if (new RegExp(`(?:^|; )${key}=accepted(?:;|$)`).test(raw)) return "accepted";
      if (new RegExp(`(?:^|; )${key}=rejected(?:;|$)`).test(raw)) return "rejected";
    }
  } catch {
    /* ignore */
  }
  return "";
}

function cookieDomainSuffix(): string {
  try {
    const h = String(window.location.hostname || "").toLowerCase();
    if (!h || h === "localhost" || h === "127.0.0.1" || h === "[::1]") return "";
    if (h.endsWith(".localhost")) return "";
    if (h === "vinili.xyz" || h.endsWith(".vinili.xyz")) return "; Domain=.vinili.xyz";
    if (h === "vinili.xyz" || h.endsWith(".vinili.xyz")) return "; Domain=.vinili.xyz";
    if (h === "vinili.it" || h.endsWith(".vinili.it")) return "; Domain=.vinili.it";
  } catch {
    /* ignore */
  }
  return "";
}

/** Legge la scelta persistita (localStorage → sessionStorage → cookie). */
export function readCookieConsent(): CookieConsentChoice | "" {
  if (typeof window === "undefined") return "";
  return (
    readStore(window.localStorage, COOKIE_CONSENT_KEY) ||
    readStore(window.sessionStorage, COOKIE_CONSENT_KEY) ||
    readStore(window.localStorage, COOKIE_CONSENT_KEY_LEGACY) ||
    readStore(window.sessionStorage, COOKIE_CONSENT_KEY_LEGACY) ||
    readConsentCookie()
  );
}

export function hasCookieChoice(): boolean {
  const c = readCookieConsent();
  return c === "accepted" || c === "rejected";
}

export function hasAnalyticsConsent(): boolean {
  return readCookieConsent() === "accepted";
}

function writeConsentCookie(name: string, value: string, maxAgeSec: number) {
  try {
    const secure = String(window.location.protocol || "").toLowerCase() === "https:" ? "; Secure" : "";
    const domain = cookieDomainSuffix();
    document.cookie = `${name}=${value}; Max-Age=${maxAgeSec}; Path=/; SameSite=Lax${secure}${domain}`;
    /* Host-only: se Domain=.vinili.xyz non c’era, serve anche senza Domain. */
    if (domain) {
      document.cookie = `${name}=${value}; Max-Age=${maxAgeSec}; Path=/; SameSite=Lax${secure}`;
    }
  } catch {
    /* ignore */
  }
}

/** Persiste accepted|rejected (localStorage + cookie 180g). Non carica i tag da sola. */
export function rememberCookieConsent(choice: CookieConsentChoice): void {
  const value: CookieConsentChoice = choice === "rejected" ? "rejected" : "accepted";
  try {
    window.localStorage.setItem(COOKIE_CONSENT_KEY, value);
  } catch {
    /* ignore */
  }
  try {
    window.sessionStorage.setItem(COOKIE_CONSENT_KEY, value);
  } catch {
    /* ignore */
  }
  try {
    window.localStorage.removeItem(COOKIE_CONSENT_KEY_LEGACY);
  } catch {
    /* ignore */
  }
  writeConsentCookie(COOKIE_CONSENT_KEY, value, CONSENT_MAX_AGE_SEC);
  writeConsentCookie(COOKIE_CONSENT_KEY_LEGACY, "", 0);
}

/** Azzera LS/SS + cookie (anche Domain=.vinili.xyz). */
export function clearCookieConsent(): void {
  if (typeof window === "undefined") return;
  for (const key of [COOKIE_CONSENT_KEY, COOKIE_CONSENT_KEY_LEGACY]) {
    try {
      window.localStorage.removeItem(key);
    } catch {
      /* ignore */
    }
    try {
      window.sessionStorage.removeItem(key);
    } catch {
      /* ignore */
    }
    writeConsentCookie(key, "", 0);
  }
  try {
    window.__vcGtagLoaded = false;
    window.__vcClarityLoaded = false;
    window.__vcAdSenseLoaded = false;
  } catch {
    /* ignore */
  }
}

/**
 * Abilita Google Analytics dopo «Accetta»: carica gtag.js solo a consenso
 * (niente script nel layout prima del banner).
 */
export function loadGtagIfConsented(): void {
  if (typeof window === "undefined") return;
  if (!hasAnalyticsConsent()) return;

  window.dataLayer = window.dataLayer || [];
  if (typeof window.gtag !== "function") {
    window.gtag = function gtag(...args: unknown[]) {
      window.dataLayer!.push(args);
    };
  }

  const boot = () => {
    try {
      window.gtag?.("consent", "update", {
        analytics_storage: "granted",
        ad_storage: "granted",
        ad_user_data: "granted",
        ad_personalization: "granted",
      });
      window.gtag?.("js", new Date());
      window.gtag?.("config", GA_MEASUREMENT_ID, {
        anonymize_ip: true,
        send_page_view: true,
      });
    } catch {
      /* ignore */
    }
  };

  if (window.__vcGtagLoaded || document.getElementById("vc-gtag")) {
    window.__vcGtagLoaded = true;
    boot();
    return;
  }
  window.__vcGtagLoaded = true;

  /* coda dataLayer prima che arrivi gtag.js (come lo snippet ufficiale) */
  boot();
  const s = document.createElement("script");
  s.async = true;
  s.id = "vc-gtag";
  s.src = `https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}`;
  const first = document.getElementsByTagName("script")[0];
  if (first?.parentNode) first.parentNode.insertBefore(s, first);
  else (document.head || document.documentElement).appendChild(s);
}

/** Microsoft Clarity — solo dopo consenso (heatmaps / session replay). */
export function loadClarityIfConsented(): void {
  if (typeof window === "undefined") return;
  if (!hasAnalyticsConsent()) return;
  if (window.__vcClarityLoaded || document.getElementById("vc-clarity")) {
    window.__vcClarityLoaded = true;
    return;
  }
  window.__vcClarityLoaded = true;

  /* Snippet ufficiale Clarity */
  type ClarityFn = ((...args: unknown[]) => void) & { q?: unknown[] };
  const w = window as unknown as { clarity?: ClarityFn };
  w.clarity =
    w.clarity ||
    function (...args: unknown[]) {
      const fn = w.clarity as ClarityFn;
      (fn.q = fn.q || []).push(args);
    };
  const t = document.createElement("script");
  t.async = true;
  t.id = "vc-clarity";
  t.src = `https://www.clarity.ms/tag/${CLARITY_PROJECT_ID}`;
  const y = document.getElementsByTagName("script")[0];
  if (y?.parentNode) y.parentNode.insertBefore(t, y);
  else (document.head || document.documentElement).appendChild(t);
}

/** Google AdSense — dopo consenso: marca caricato (script già in layout head). */
export function loadAdSenseIfConsented(): void {
  if (typeof window === "undefined") return;
  if (!hasAnalyticsConsent()) return;
  window.adsbygoogle = window.adsbygoogle || [];
  window.__vcAdSenseLoaded = true;
  if (document.getElementById("vc-adsense")) return;
  if (document.querySelector(`script[src*="adsbygoogle.js"]`)) return;

  const s = document.createElement("script");
  s.async = true;
  s.id = "vc-adsense";
  s.crossOrigin = "anonymous";
  s.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${ADSENSE_CLIENT_ID}`;
  const first = document.getElementsByTagName("script")[0];
  if (first?.parentNode) first.parentNode.insertBefore(s, first);
  else (document.head || document.documentElement).appendChild(s);
}

/** Accetta: abilita GA + Clarity + AdSense. */
export function loadAnalyticsIfConsented(): void {
  loadGtagIfConsented();
  loadClarityIfConsented();
  loadAdSenseIfConsented();
}

/** Nega storage di misurazione / ads (script già caricati restano, ma stop eventi). */
export function revokeAnalyticsConsent(): void {
  if (typeof window === "undefined") return;
  try {
    window.gtag?.("consent", "update", {
      analytics_storage: "denied",
      ad_storage: "denied",
      ad_user_data: "denied",
      ad_personalization: "denied",
    });
  } catch {
    /* ignore */
  }
  try {
    window.clarity?.("consent", false);
  } catch {
    /* ignore */
  }
}

/** Pagine legali: niente banner (come il sito vecchio). */
export function isCookieBannerSkippedPath(pathname: string): boolean {
  const path = String(pathname || "/").replace(/\/+$/, "") || "/";
  return (
    path === "/cookie" ||
    path === "/privacy" ||
    path === "/terms" ||
    path === "/copyright" ||
    path === "/dati"
  );
}

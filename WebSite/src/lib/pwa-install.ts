/** Detection + install PWA — condivisa tra /app/ e banner. */

export type InstallSurface =
  | "standalone"
  | "ios-safari"
  | "ios-other"
  | "android"
  | "desktop"
  | "in-app";

export type BIPEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: string }>;
};

/* v2: dal cambio di dominio (viniliecaffe.it → vinili.xyz) l'app installata prima non conta più: va reinstallata */
const LS_INSTALLED = "vc_pwa_installed_v2";
/** start_url della PWA sul vecchio dominio (viniliecaffe.it). Da solo non basta: la PWA nuova usava lo stesso id in transizione. */
export const OLD_PWA_APP_ID = "vinili-caffe-react1";
/** start_url / id della PWA su vinili.xyz */
export const NEW_PWA_APP_ID = "vinili";
/** messo dal worker del vecchio dominio sul 301 (e salvato in session dallo stripApp del boot) */
const SS_LEGACY = "vc-pwa-legacy";
/** il segno «installata» salvato sull'account vale solo se messo dopo il cambio di dominio */
const ACCOUNT_FLAG_SINCE = Date.UTC(2026, 11, 11, 23, 0);
/** Stesso flag del resume-boot: messo a 1 alla prima apertura dall’icona Home. */
const LS_SHELL = "vc-pwa-shell";
const CHROME_PREFS = "/webhooks/site-chrome-prefs";

type BipListener = (evt: BIPEvent | null) => void;

let captureStarted = false;
let bipHeld: BIPEvent | null = null;
const bipListeners = new Set<BipListener>();

function isLegacyDomainHost(host: string): boolean {
  const h = String(host || "").toLowerCase();
  return (
    h === "viniliecaffe.it" ||
    h === "www.viniliecaffe.it" ||
    h.endsWith(".viniliecaffe.it") ||
    h === "vinili.it" ||
    h === "www.vinili.it"
  );
}

/**
 * Vera app del vecchio dominio (rinvio / host legacy), non la PWA reinstallata su vinili.xyz
 * che in transizione aveva ancora ?app=vinili-caffe-react1.
 */
export function fromOldPwa(): boolean {
  try {
    if (isLegacyDomainHost(location.hostname)) return true;
    try {
      if (sessionStorage.getItem(SS_LEGACY) === "1") return true;
      if (new URLSearchParams(location.search).get("vc_legacy_pwa") === "1") return true;
    } catch {
      /* ignore */
    }
    try {
      if (document.referrer) {
        const ref = new URL(document.referrer);
        if (isLegacyDomainHost(ref.hostname)) return true;
      }
    } catch {
      /* ignore */
    }
    /* solo id legacy senza rinvio/host → PWA nuova (o start_url di transizione su vinili.xyz) */
    return false;
  } catch {
    return false;
  }
}

function displayStandalone(): boolean {
  try {
    if ((navigator as Navigator & { standalone?: boolean }).standalone === true) return true;
    const modes = ["standalone", "fullscreen", "minimal-ui", "window-controls-overlay"] as const;
    return modes.some((m) => window.matchMedia(`(display-mode: ${m})`).matches);
  } catch {
    return false;
  }
}

export function isStandalone(): boolean {
  try {
    /* la finestra della vecchia app mostra il sito nuovo, ma l'app di questo dominio non c'è */
    if (fromOldPwa()) return false;
    return displayStandalone();
  } catch {
    return false;
  }
}

/** iPhone / iPad anche con “Sito desktop” o iPadOS che si spaccia per Mac. */
export function isAppleTouchDevice(): boolean {
  const ua = navigator.userAgent || "";
  if (/iPhone|iPad|iPod/i.test(ua)) return true;
  try {
    if (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1) return true;
  } catch {
    /* ignore */
  }
  if (/Macintosh/i.test(ua) && typeof document !== "undefined" && "ontouchend" in document) return true;
  return false;
}

export function detectInstallSurface(): InstallSurface {
  if (typeof window === "undefined") return "desktop";
  if (isStandalone()) return "standalone";
  const ua = navigator.userAgent || "";
  const inApp =
    /Instagram|FBAN|FBAV|Line\/|TikTok|Twitter|LinkedInApp|Snapchat|Pinterest|MicroMessenger|; wv\)|WebView/i.test(
      ua,
    );
  if (inApp) return "in-app";

  if (isAppleTouchDevice()) {
    if (/CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo/i.test(ua)) return "ios-other";
    const safari = /Safari/i.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo|Chrome|Firefox/i.test(ua);
    return safari || /Macintosh/i.test(ua) ? "ios-safari" : "ios-other";
  }

  if (/Android/i.test(ua)) return "android";
  return "desktop";
}

export function markPwaInstalled() {
  try {
    localStorage.setItem(LS_INSTALLED, "1");
    localStorage.setItem(LS_SHELL, "1");
  } catch {
    /* ignore */
  }
}

export function rememberedPwaInstalled(): boolean {
  try {
    /* «vc-pwa-shell» lo mette anche l'apertura dalla vecchia app: conta solo il segno v2 */
    return localStorage.getItem(LS_INSTALLED) === "1";
  } catch {
    return false;
  }
}

/** Push sul profilo Discord: Safari e PWA iOS non condividono localStorage. */
export async function syncPwaInstalledToChromePrefs(token: string | null | undefined) {
  if (!token || typeof window === "undefined") return;
  try {
    await fetch(CHROME_PREFS, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      credentials: "omit",
      cache: "no-store",
      body: JSON.stringify({ prefs: { pwaInstalled: true, pwaInstalledAt: Date.now() } }),
    });
  } catch {
    /* ignore */
  }
}

async function pullPwaInstalledFromChromePrefs(token: string | null | undefined): Promise<boolean> {
  if (!token || typeof window === "undefined") return false;
  try {
    const r = await fetch(CHROME_PREFS, {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
      credentials: "omit",
      cache: "no-store",
    });
    if (!r.ok) return false;
    const body = (await r.json()) as { ok?: boolean; anonymous?: boolean; prefs?: { pwaInstalled?: boolean; pwaInstalledAt?: number } };
    if (body.anonymous) return false;
    if (body.prefs?.pwaInstalled === true && Number(body.prefs.pwaInstalledAt || 0) >= ACCOUNT_FLAG_SINCE) {
      markPwaInstalled();
      return true;
    }
  } catch {
    /* ignore */
  }
  return false;
}

/**
 * Standalone / related apps / flag locale / account chrome-prefs.
 * Su iOS Safari↔PWA lo storage è isolato: senza login o tap «Ce l'ho già» Safari non può saperlo.
 */
export async function detectPwaAlreadyInstalled(token?: string | null): Promise<boolean> {
  if (typeof window === "undefined") return false;
  /* dalla vecchia app: quella nuova non è installata (e non va segnata come tale sull'account) */
  if (fromOldPwa()) return false;
  if (isStandalone()) {
    markPwaInstalled();
    void syncPwaInstalledToChromePrefs(token);
    return true;
  }
  try {
    if (/[?&]app=/.test(String(location.search || ""))) {
      markPwaInstalled();
      void syncPwaInstalledToChromePrefs(token);
      return true;
    }
    if (sessionStorage.getItem("vc-pwa-cold-app")) {
      markPwaInstalled();
      void syncPwaInstalledToChromePrefs(token);
      return true;
    }
  } catch {
    /* ignore */
  }
  if (rememberedPwaInstalled()) return true;
  if (await pullPwaInstalledFromChromePrefs(token)) return true;
  try {
    const nav = navigator as Navigator & {
      getInstalledRelatedApps?: () => Promise<Array<{ platform?: string; url?: string }>>;
    };
    if (typeof nav.getInstalledRelatedApps === "function") {
      const apps = await nav.getInstalledRelatedApps();
      /* l'app Windows dello Store non è la PWA: non va segnata come installata sul telefono/PC */
      if (Array.isArray(apps) && apps.some((app) => app.platform === "webapp" || (!app.platform && Boolean(app.url)))) {
        markPwaInstalled();
        void syncPwaInstalledToChromePrefs(token);
        return true;
      }
    }
  } catch {
    /* ignore */
  }
  return false;
}

/** Conferma manuale (Safari iOS): marca locale + account. */
export async function confirmPwaInstalledByUser(token?: string | null) {
  markPwaInstalled();
  await syncPwaInstalledToChromePrefs(token);
}

export function getHeldBip(): BIPEvent | null {
  return bipHeld;
}

export function subscribeBip(listener: BipListener): () => void {
  ensurePwaInstallCapture();
  bipListeners.add(listener);
  if (bipHeld) listener(bipHeld);
  return () => {
    bipListeners.delete(listener);
  };
}

export async function promptHeldBip(token?: string | null): Promise<"accepted" | "dismissed" | "unavailable"> {
  ensurePwaInstallCapture();
  const evt = bipHeld;
  if (!evt) return "unavailable";
  try {
    await evt.prompt();
    const choice = await evt.userChoice;
    bipHeld = null;
    bipListeners.forEach((l) => l(null));
    if (choice.outcome === "accepted") {
      markPwaInstalled();
      void syncPwaInstalledToChromePrefs(token);
      return "accepted";
    }
    return "dismissed";
  } catch {
    bipHeld = null;
    bipListeners.forEach((l) => l(null));
    return "unavailable";
  }
}

/** Cattura BIP al primo import client — evita di perdere l'evento prima di /app/. */
export function ensurePwaInstallCapture(token?: string | null) {
  if (typeof window === "undefined" || captureStarted) return;
  captureStarted = true;

  if (isStandalone()) {
    markPwaInstalled();
    void syncPwaInstalledToChromePrefs(token);
  }

  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    bipHeld = e as BIPEvent;
    bipListeners.forEach((l) => l(bipHeld));
  });

  window.addEventListener("appinstalled", () => {
    markPwaInstalled();
    void syncPwaInstalledToChromePrefs(token);
    bipHeld = null;
    bipListeners.forEach((l) => l(null));
  });
}

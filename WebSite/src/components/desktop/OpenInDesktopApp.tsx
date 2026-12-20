"use client";

import { useEffect, useState } from "react";
import { MonitorSmartphone, X } from "lucide-react";
import { isDesktopApp } from "@/lib/desktop-app";
import { listenChromeOpen } from "@/lib/chrome-open";

const HIDE_KEY = "vc_open_desktop_hide";
const APP_COOKIE = "vc_win_app";
/** Package Family Name dello Store + Id applicazione nel manifest del pacchetto. */
const WINDOWS_APP_ID = "ViniliCaff.ViniliCaff_vyz88ex8a6sxw!App";
/** Host che l'app 0.7 dichiara: solo qui Windows conferma se è installata. */
const ASSOCIATED_HOSTS = new Set([
  "vinili.xyz",
  "www.vinili.xyz",
  "beta.vinili.xyz",
  "vinili.it",
  "www.vinili.it",
  "viniliecaffe.it",
  "www.viniliecaffe.it",
]);

function isWindows(): boolean {
  try {
    return /Windows/i.test(navigator.userAgent || "") || navigator.platform === "Win32";
  } catch {
    return false;
  }
}

/** viniliecaffe://evento/?x=1#y */
function deepLinkForHere(): string {
  const path = (location.pathname || "/").replace(/^\//, "");
  return `viniliecaffe://${path}${location.search || ""}${location.hash || ""}`;
}

function tryOpenApp() {
  const deep = deepLinkForHere();
  try {
    const iframe = document.createElement("iframe");
    iframe.style.display = "none";
    iframe.src = deep;
    document.body.appendChild(iframe);
    window.setTimeout(() => {
      try {
        iframe.remove();
      } catch {
        /* ignore */
      }
    }, 2500);
  } catch {
    /* ignore */
  }
  /* alcuni browser accettano solo navigazione top-level */
  try {
    const a = document.createElement("a");
    a.href = deep;
    a.style.display = "none";
    document.body.appendChild(a);
    a.click();
    a.remove();
  } catch {
    /* ignore */
  }
}

function cookieDomain(): string {
  const host = location.hostname.toLowerCase();
  if (host === "vinili.xyz" || host.endsWith(".vinili.xyz")) return ".vinili.xyz";
  if (host === "vinili.it" || host.endsWith(".vinili.it")) return ".vinili.it";
  if (host === "viniliecaffe.it" || host.endsWith(".viniliecaffe.it")) return ".viniliecaffe.it";
  return "";
}

function readAppCookie(): boolean {
  try {
    return document.cookie.split(";").some((part) => part.trim() === `${APP_COOKIE}=1`);
  } catch {
    return false;
  }
}

function writeAppCookie(installed: boolean) {
  const domain = cookieDomain();
  const domainPart = domain ? `; Domain=${domain}` : "";
  try {
    document.cookie = installed
      ? `${APP_COOKIE}=1; Path=/; Max-Age=31536000; SameSite=Lax; Secure${domainPart}`
      : `${APP_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax; Secure${domainPart}`;
  } catch {
    /* ignore */
  }
}

/**
 * true = installata, false = non installata, null = questo host non può verificarlo.
 * Sui sottodomini l'app 0.7 non risponde: si usa il cookie messo da vinili.xyz.
 */
async function storeAppInstalled(): Promise<boolean | null> {
  const nav = navigator as Navigator & {
    getInstalledRelatedApps?: () => Promise<Array<{ platform?: string; id?: string }>>;
  };
  if (typeof nav.getInstalledRelatedApps !== "function") return false;
  try {
    const apps = await nav.getInstalledRelatedApps();
    const found = Array.isArray(apps) && apps.some((app) => app.platform === "windows" && app.id === WINDOWS_APP_ID);
    if (found) return true;
    if (ASSOCIATED_HOSTS.has(location.hostname.toLowerCase())) return false;
    return null;
  } catch {
    return ASSOCIATED_HOSTS.has(location.hostname.toLowerCase()) ? false : null;
  }
}

/**
 * Discord/browser aprono sempre https://… nel browser.
 * Su Windows il banner «Apri nell'app» compare solo se l'app dello Store risulta installata.
 */
export function OpenInDesktopApp() {
  const [show, setShow] = useState(false);
  const [chromeOpen, setChromeOpen] = useState(false);

  useEffect(() => listenChromeOpen(setChromeOpen), []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (isDesktopApp()) return;
    if (!isWindows()) return;
    if (new URLSearchParams(location.search).get("app") === "desktop") return;
    try {
      if (sessionStorage.getItem(HIDE_KEY) === "1") return;
    } catch {
      /* ignore */
    }

    let alive = true;
    void storeAppInstalled().then((installed) => {
      if (!alive) return;
      if (installed === true) {
        writeAppCookie(true);
        setShow(true);
        return;
      }
      if (installed === false) {
        writeAppCookie(false);
        return;
      }
      if (readAppCookie()) setShow(true);
    });
    return () => {
      alive = false;
    };
  }, []);

  if (!show || chromeOpen) return null;

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[max(1rem,env(safe-area-inset-bottom))] z-[45] flex justify-center px-3">
      <div className="pointer-events-auto flex max-w-lg items-center gap-2 rounded-full bg-espresso/95 py-2 pl-3 pr-2 shadow-[0_16px_48px_-12px_rgba(0,0,0,0.75)] ring-1 ring-caramel/35 backdrop-blur-md">
        <MonitorSmartphone className="size-4 shrink-0 text-caramel" aria-hidden />
        <p className="min-w-0 flex-1 text-[0.8rem] font-semibold text-crema">Apri questa pagina nell&apos;app Vinili</p>
        <button
          type="button"
          onClick={() => tryOpenApp()}
          className="shrink-0 rounded-full bg-caramel px-3 py-1.5 text-[0.75rem] font-bold text-ink hover:brightness-110"
        >
          Apri
        </button>
        <button
          type="button"
          aria-label="Nascondi"
          title="Nascondi per questa sessione"
          onClick={() => {
            try {
              sessionStorage.setItem(HIDE_KEY, "1");
            } catch {
              /* ignore */
            }
            setShow(false);
          }}
          className="grid size-8 shrink-0 place-items-center rounded-full text-crema/70 hover:bg-crema/10 hover:text-crema"
        >
          <X className="size-4" />
        </button>
      </div>
    </div>
  );
}

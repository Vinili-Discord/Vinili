"use client";

import { useEffect } from "react";
import { recoverPwaShellIfBroken } from "@/lib/stale-chunk-recovery";
import { isStandalonePwa } from "@/lib/view-state";

/**
 * Toglie sipari neri rimasti appesi (boot/route/resume) dopo background o soft-nav fallita.
 * Non tocca se è in corso un hard-nav 404 intenzionale.
 */
function clearStuckPaintHolds() {
  try {
    if (window.__vc404HardNav) return;
    const root = document.documentElement;
    const main = document.querySelector("main") as HTMLElement | null;
    const mainOk = Boolean(main && main.offsetHeight > 80);
    if (!mainOk && !root.classList.contains("vc-boot-ready")) return;

    const hold =
      root.classList.contains("vc-boot-hold") ||
      root.classList.contains("vc-route-hold") ||
      root.classList.contains("vc-evento-hold");
    const curtain = document.getElementById("vc-boot-curtain");
    const resumeHold = document.getElementById("vc-pwa-resume-hold");
    if (!hold && !curtain && !resumeHold) return;

    root.classList.remove("vc-boot-hold", "vc-route-hold", "vc-evento-hold");
    root.classList.add("vc-boot-ready");
    curtain?.parentNode?.removeChild(curtain);
    resumeHold?.parentNode?.removeChild(resumeHold);
    try {
      window.__vcBootUnlock?.();
    } catch {
      /* ignore */
    }
  } catch {
    /* ignore */
  }
}

/**
 * iOS PWA: dopo molto tempo in background WebKit a volte ripristina la pagina
 * senza CSS (o da bfcache rotto). Hard reload; lo stash notifica resta in Cache API.
 * Anche telefono in tab: al ritorno da background toglie eventuali sipari neri bloccati.
 */
export function PwaShellHealth() {
  useEffect(() => {
    if (typeof window === "undefined") return;
    let hiddenAt = 0;

    const check = (reason: "bfcache" | "css" | "resume") => {
      try {
        /* Solo shell installata / già usata come PWA — evita reload in Safari tab */
        const shell =
          isStandalonePwa() ||
          (() => {
            try {
              return localStorage.getItem("vc-pwa-shell") === "1";
            } catch {
              return false;
            }
          })();
        if (!shell) return;
      } catch {
        return;
      }
      recoverPwaShellIfBroken(reason);
    };

    const onShow = (ev: PageTransitionEvent) => {
      window.setTimeout(() => clearStuckPaintHolds(), 120);
      if (ev.persisted) {
        window.setTimeout(() => check("bfcache"), 400);
        return;
      }
      /* piccolo delay: i fogli stile possono riattaccarsi al resume */
      window.setTimeout(() => check("resume"), 400);
    };

    const onVis = () => {
      if (document.visibilityState === "hidden") {
        hiddenAt = Date.now();
        return;
      }
      const away = hiddenAt > 0 ? Date.now() - hiddenAt : 0;
      hiddenAt = 0;
      /* anche pochi secondi in background: iOS a volte lascia body/sipario nascosti */
      window.setTimeout(() => clearStuckPaintHolds(), 160);
      /* dopo ≥25s in background iOS è il caso tipico “sminchiata” */
      if (away >= 25_000) {
        window.setTimeout(() => check("css"), 350);
      }
    };

    window.addEventListener("pageshow", onShow);
    document.addEventListener("visibilitychange", onVis);
    /* cintura: se per qualche path il sipario resta, dopo 2s dalla montatura lo togliamo se c’è contenuto */
    const bootClear = window.setTimeout(() => clearStuckPaintHolds(), 2000);
    return () => {
      window.removeEventListener("pageshow", onShow);
      document.removeEventListener("visibilitychange", onVis);
      window.clearTimeout(bootClear);
    };
  }, []);

  return null;
}

"use client";

import { useLayoutEffect, useState, type ReactNode } from "react";
import { currentUrlLocale, useSitePathname, withLocale } from "@/lib/locale-path";
import { knownRoutes, resolveSmart404, withSlash } from "@/lib/smart404";

function hardNavNow(href: string) {
  try {
    window.__vc404HardNav = true;
    document.documentElement.classList.add("vc-boot-hold");
    document.documentElement.classList.add("vc-route-hold");
  } catch {
    /* ignore */
  }
  try {
    window.location.replace(href);
  } catch {
    try {
      window.location.href = href;
    } catch {
      /* ignore */
    }
  }
}

/**
 * Soft-nav Next (export statico) a volte monta NotFound su URL che esistono.
 * Path noto / alias → sipario + hard reload, senza disegnare la 404.
 * Anti-loop: se lo stesso path ripete il fake-404 entro 5s, mostra la 404.
 */
export function Soft404Gate({ children }: { children: ReactNode }) {
  const pathname = useSitePathname() || "/";
  const bare = withSlash(pathname);
  const resolved = resolveSmart404(pathname);
  const looksFake = knownRoutes().has(bare) || resolved.kind === "redirect";

  const [giveUp, setGiveUp] = useState(false);

  useLayoutEffect(() => {
    if (!looksFake) return;
    try {
      const prevPath = sessionStorage.getItem("vc-404-fix-path") || "";
      const prevAt = Number(sessionStorage.getItem("vc-404-fix-at") || 0);
      if (prevPath === bare && Date.now() - prevAt < 5_000) {
        setGiveUp(true);
        return;
      }
      sessionStorage.setItem("vc-404-fix-path", bare);
      sessionStorage.setItem("vc-404-fix-at", String(Date.now()));
      sessionStorage.setItem("vc-prefer-hard-nav", String(Date.now()));
    } catch {
      /* ignore */
    }
    if (resolved.kind === "redirect") {
      hardNavNow(resolved.href);
    } else {
      const want =
        withLocale(bare, currentUrlLocale()) +
        (typeof location !== "undefined" ? location.search + location.hash : "");
      hardNavNow(want || bare);
    }
    /* Se il hard reload non parte (rete/iOS), non lasciare sipario nero eterno. */
    const failsafe = window.setTimeout(() => {
      try {
        window.__vc404HardNav = false;
        document.documentElement.classList.remove("vc-route-hold", "vc-boot-hold");
        window.__vcBootUnlock?.();
      } catch {
        /* ignore */
      }
      setGiveUp(true);
    }, 3500);
    return () => window.clearTimeout(failsafe);
  }, [bare, looksFake, resolved]);

  if (looksFake && !giveUp) return null;
  return children;
}

"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { useEventoChrome } from "@/components/evento/EventoChrome";
import { enableSeasonForces, isChristmasSeason } from "@/lib/site-effects";
import { SiteCursor } from "./SiteCursor";
import { NavBusyCursor } from "./NavBusyCursor";
import { TypingPause } from "./TypingPause";
import { PhonePreviewMode } from "./PhonePreviewMode";
import { ensurePwaInstallCapture } from "@/lib/pwa-install";
import { startFxSleep } from "@/lib/fx-sleep";

// Effetti "extra": all'apertura non disegnano niente, quindi si caricano dopo in un file a parte
// (alleggerisce il codice comune a tutte le pagine).
const HalloweenFx = dynamic(() => import("./HalloweenFx").then((m) => m.HalloweenFx), { ssr: false });
const ChristmasFx = dynamic(() => import("./ChristmasFx").then((m) => m.ChristmasFx), { ssr: false });
const StarWarsFx = dynamic(() => import("./StarWarsFx").then((m) => m.StarWarsFx), { ssr: false });
const CursorLight = dynamic(() => import("./CursorLight").then((m) => m.CursorLight), { ssr: false });
const CursorTrail = dynamic(() => import("./CursorTrail").then((m) => m.CursorTrail), { ssr: false });
const ClickSpark = dynamic(() => import("./ClickSpark").then((m) => m.ClickSpark), { ssr: false });
const TypeSfx = dynamic(() => import("./TypeSfx").then((m) => m.TypeSfx), { ssr: false });
const PullToRefresh = dynamic(() => import("./PullToRefresh").then((m) => m.PullToRefresh), { ssr: false });
const InstallPrompt = dynamic(() => import("./InstallPrompt").then((m) => m.InstallPrompt), { ssr: false });
const OldPwaNotice = dynamic(() => import("./OldPwaNotice").then((m) => m.OldPwaNotice), { ssr: false });
const SocialPhonePromo = dynamic(() => import("./SocialPhonePromo").then((m) => m.SocialPhonePromo), { ssr: false });

/** Effetti globali montati da SiteShell. Priorità: evento SW → Natale → Halloween. */
export function SiteEffects() {
  const evento = useEventoChrome();
  const [fxReady, setFxReady] = useState(false);
  /* subito in stagione al primo paint client: evita un frame di Halloween/vuoto a Dicembre */
  const [xmas, setXmas] = useState(() => typeof window !== "undefined" && isChristmasSeason());

  useEffect(() => {
    enableSeasonForces();
    const sync = () => setXmas(isChristmasSeason());
    sync();
    const poll = window.setInterval(sync, 60_000);
    return () => window.clearInterval(poll);
  }, []);

  useEffect(() => {
    /* effetti in pausa quando la scheda è nascosta o la finestra non è davanti */
    startFxSleep();
  }, []);

  useEffect(() => {
    ensurePwaInstallCapture();
    let cancelled = false;
    const arm = () => {
      if (cancelled) return;
      setFxReady(true);
    };
    /* Dopo sipario: non competere con LCP. Natale un filo dopo (decor CSS subito utili). */
    const delay = isChristmasSeason() ? 900 : 700;
    const timeoutHandle = window.setTimeout(arm, delay);
    const onReady = () => arm();
    if (document.documentElement.classList.contains("vc-boot-ready")) arm();
    else window.addEventListener("vc-boot-ready", onReady, { once: true });
    const poll = window.setInterval(() => {
      if (document.documentElement.classList.contains("vc-boot-ready")) {
        arm();
        window.clearInterval(poll);
      }
    }, 200);
    return () => {
      cancelled = true;
      window.clearInterval(poll);
      window.clearTimeout(timeoutHandle);
      window.removeEventListener("vc-boot-ready", onReady);
    };
  }, []);

  return (
    <>
      <PhonePreviewMode />
      <TypingPause />
      <SiteCursor />
      <NavBusyCursor />
      {/* app installata dal vecchio dominio: avviso di installare quella nuova (anche con gli effetti spenti) */}
      <OldPwaNotice />
      {fxReady ? (
        <>
          {evento ? <StarWarsFx /> : xmas ? <ChristmasFx /> : <HalloweenFx />}
          <CursorLight />
          <CursorTrail />
          <ClickSpark />
          <TypeSfx />
          <PullToRefresh />
          <SocialPhonePromo />
          <InstallPrompt />
        </>
      ) : null}
    </>
  );
}

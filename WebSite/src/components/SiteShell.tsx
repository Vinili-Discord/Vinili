"use client";

import { Suspense, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { ApiOutageBanner } from "./ApiOutageBanner";
import { Footer } from "./Footer";
import { McFooter } from "./McFooter";
import { McNavbar } from "./McNavbar";
import { Navbar } from "./Navbar";
import { SkipToContent } from "./SkipToContent";
import { useDeviceFx } from "./effects/DeviceFxProvider";
import { ScrollProgress } from "./magicui/scroll-progress";
import { EventoChromeProvider } from "./evento/EventoChrome";
import { EVENTO_CHROME_BYPASS } from "@/lib/evento-starwars";
import { SiteMotionRoot } from "./motion/SiteMotionRoot";
import { isDiscordActivity } from "@/lib/discordActivity";
import { QuizBackButton } from "./QuizBackButton";
import { useRegisterShellChrome, type SiteShellChrome } from "./ShellRoot";
import { useSitePathname } from "@/lib/locale-path";
import { isMcExperience, isMcSiteHost } from "@/lib/mc-site";
import { subscribeMcPageActive } from "@/lib/mc-page-active";

/* Caricati a parte (meno codice comune a tutte le pagine): il pop-up sponsor compare comunque dopo ~1 s,
   le barre dell'Attività servono solo dentro Discord. */
const SponsorAd = dynamic(() => import("./SponsorAd").then((m) => m.SponsorAd), { ssr: false });
const ActivityRouteBar = dynamic(() => import("@/components/music-quiz/ActivityRouteBar").then((m) => m.ActivityRouteBar), { ssr: false });
const ActivityLiveBar = dynamic(() => import("@/components/music-quiz/ActivityLiveBar").then((m) => m.ActivityLiveBar), { ssr: false });

function RichScrollProgress() {
  const { caps } = useDeviceFx();
  if (!caps.scrollChrome) return null;
  return <ScrollProgress className="top-0" />;
}

/**
 * Navbar + footer del sito (la parte che cambia con la pagina).
 * Provider, musica, effetti, notifiche e servizi stanno nel guscio fisso (ShellRoot, nel layout):
 * qui la pagina dice solo che guscio vuole.
 * `chrome="evento"`: stesse shell, link nav/footer = pagine evento + BGM SW.
 * `chrome="app"`: solo i servizi del sito (login, notifiche, errori…), senza navbar, footer, sponsor e musica:
 * la pagina disegna da sé il proprio guscio (dashboard del bot).
 * `chrome="activity"` / auto su discordsays: solo Music Quiz, niente nav/footer/sponsor/consent.
 */
export function SiteShell({
  children,
  chrome = "site",
}: {
  children: React.ReactNode;
  chrome?: SiteShellChrome;
}) {
  useRegisterShellChrome(chrome);
  const pathname = useSitePathname() || "/";
  const [activityHost, setActivityHost] = useState(false);
  /* null finché non leggiamo l’host (stesso su SSR e idratazione): evita nav Discord su minecraft.*. */
  const [mcSite, setMcSite] = useState<boolean | null>(null);
  useEffect(() => {
    const on = isDiscordActivity();
    setActivityHost(on);
    if (on) document.documentElement.dataset.vcActivity = "1";
    else delete document.documentElement.dataset.vcActivity;
  }, []);
  /* Host MC / path MC / board montata: chrome Minecraft (non Discord nav su /play www). */
  useEffect(() => {
    const sync = () =>
      setMcSite(isMcExperience(location.hostname, location.pathname) || isMcSiteHost(location.hostname));
    sync();
    const unsub = subscribeMcPageActive(sync);
    window.addEventListener("pageshow", sync);
    window.addEventListener("popstate", sync);
    window.addEventListener("focus", sync);
    document.addEventListener("visibilitychange", sync);
    return () => {
      unsub();
      window.removeEventListener("pageshow", sync);
      window.removeEventListener("popstate", sync);
      window.removeEventListener("focus", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [pathname]);

  const mode: SiteShellChrome = activityHost ? "activity" : chrome;
  const evento = mode === "evento" && EVENTO_CHROME_BYPASS;
  const app = mode === "app";
  const activity = mode === "activity";
  const bare = app || activity;
  /* Cormorant/Great Vibes solo marketing (+ vetrina): dashboard/activity usano Inter. */
  const path = pathname.replace(/^\/(en|es)(?=\/)/, "");
  const displayFonts = !bare || path.startsWith("/vetrina");
  /* Host MC o pagine/board MC: chrome Minecraft, non evento. */
  const useMcChrome = mcSite === true && !evento;
  const chromePending = mcSite === null && !evento && !bare;

  useEffect(() => {
    const el = document.documentElement;
    el.dataset.vcChrome = mode;
    el.dataset.vcFonts = displayFonts ? "display" : "compact";
    if (useMcChrome) el.dataset.vcMcSite = "1";
    else delete el.dataset.vcMcSite;
  }, [mode, displayFonts, useMcChrome]);

  return (
    <SiteMotionRoot smoothScroll={!bare}>
      <EventoChromeProvider active={evento}>
        {!bare ? <RichScrollProgress /> : null}
        {!activity ? <ApiOutageBanner /> : null}
        {activity ? (
          <>
            <SkipToContent />
            <main id="vc-main" className="min-h-dvh bg-espresso text-crema">
              <ActivityRouteBar />
              <ActivityLiveBar />
              {children}
            </main>
          </>
        ) : app ? (
          children
        ) : (
          <>
            <SkipToContent />
            {!evento && !useMcChrome && !chromePending ? <SponsorAd /> : null}
            <Suspense fallback={<div className="h-16" aria-hidden />}>
              {chromePending ? <div className="h-16" aria-hidden /> : useMcChrome ? <McNavbar /> : <Navbar />}
            </Suspense>
            {!useMcChrome && !chromePending ? <QuizBackButton /> : null}
            {/* alto almeno quanto lo schermo: il footer parte sotto e non "salta" mentre la pagina carica (CLS) */}
            <main id="vc-main" className="min-h-dvh">{children}</main>
            {chromePending ? null : useMcChrome ? <McFooter /> : <Footer />}
          </>
        )}
      </EventoChromeProvider>
    </SiteMotionRoot>
  );
}

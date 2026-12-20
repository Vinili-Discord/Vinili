"use client";

import { createContext, Suspense, useContext, useEffect, useLayoutEffect, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { MotionConfig } from "motion/react";
import { UiTextTranslator } from "./UiTextTranslator";
import { ScrollToTop } from "./ScrollToTop";
import { SiteEffects } from "./effects/SiteEffects";
import { BootGate } from "./effects/BootGate";
import { RealtimeBoot } from "./effects/RealtimeBoot";
import { ViewState } from "./effects/ViewState";
import { SourceGuard } from "./effects/SourceGuard";
import { StorageGc } from "./effects/StorageGc";
import { ErrorReporter } from "./effects/ErrorReporter";
import { VitalsReporter } from "./effects/VitalsReporter";
import { DeepLinkFocus } from "./effects/DeepLinkFocus";
import { DeviceFxProvider, useDeviceFx } from "./effects/DeviceFxProvider";
import { PresenceRoot } from "./presence/PresenceRoot";
import { ViewAsProvider } from "./view-as/ViewAsChrome";
import { UiProviders } from "./ui/providers";
import { EventoChromeProvider } from "./evento/EventoChrome";
import { EVENTO_CHROME_BYPASS } from "@/lib/evento-starwars";
import { GuildMentionsProvider } from "./GuildMentionsProvider";
import { isDiscordActivity } from "@/lib/discordActivity";
import { markNavigation } from "@/lib/device-fx";
import { desktopReportCrash } from "@/lib/desktop-app";
import { reportSiteEvent } from "@/lib/site-report";
import { useSitePathname } from "@/lib/locale-path";
import { isMcExperience } from "@/lib/mc-site";
import { subscribeMcPageActive } from "@/lib/mc-page-active";

const CookieConsent = dynamic(() => import("./CookieConsent").then((m) => m.CookieConsent), { ssr: false });
const AgeGate = dynamic(() => import("./AgeGate").then((m) => m.AgeGate), { ssr: false });
const NotifLiveToasts = dynamic(() => import("./notifications/NotifLiveToasts").then((m) => m.NotifLiveToasts), { ssr: false });
const NotifPageRead = dynamic(() => import("./notifications/NotifPageRead").then((m) => m.NotifPageRead), { ssr: false });
const PushSync = dynamic(() => import("./notifications/PushSync").then((m) => m.PushSync), { ssr: false });
const NotifNavigate = dynamic(() => import("./notifications/NotifNavigate").then((m) => m.NotifNavigate), { ssr: false });
const PwaKeepLinks = dynamic(() => import("./effects/PwaKeepLinks").then((m) => m.PwaKeepLinks), { ssr: false });
const PwaShellHealth = dynamic(() => import("./effects/PwaShellHealth").then((m) => m.PwaShellHealth), { ssr: false });
const VinylMusicRoot = dynamic(() => import("./vinyl/VinylMusicRoot").then((m) => m.VinylMusicRoot), { ssr: false });
const ItsTimeIntro = dynamic(() => import("./effects/ItsTimeIntro").then((m) => m.ItsTimeIntro), { ssr: false });
const EventoMusic = dynamic(() => import("./evento/EventoMusic").then((m) => m.EventoMusic), { ssr: false });
const DesktopContextMenu = dynamic(() => import("./effects/DesktopContextMenu").then((m) => m.DesktopContextMenu), { ssr: false });
const OfflineQueueBoot = dynamic(() => import("./effects/OfflineQueueBoot").then((m) => m.OfflineQueueBoot), { ssr: false });
const CommandPalette = dynamic(() => import("./CommandPalette").then((m) => m.CommandPalette), { ssr: false });
const VinnyAssistant = dynamic(() => import("./vinny/VinnyAssistant").then((m) => m.VinnyAssistant), { ssr: false });
const DesktopUpdateBar = dynamic(() => import("./DesktopUpdateBar").then((m) => m.DesktopUpdateBar), { ssr: false });
const DesktopShortcutsHelp = dynamic(
  () => import("./desktop/DesktopShortcutsHelp").then((m) => m.DesktopShortcutsHelp),
  { ssr: false },
);
const OpenInDesktopApp = dynamic(
  () => import("./desktop/OpenInDesktopApp").then((m) => m.OpenInDesktopApp),
  { ssr: false },
);

export type SiteShellChrome = "site" | "evento" | "app" | "activity";

const SetChromeCtx = createContext<((c: SiteShellChrome | null) => void) | null>(null);

/** La pagina dice al guscio fisso che tipo di guscio vuole (sito, evento, dashboard). */
export function useRegisterShellChrome(chrome: SiteShellChrome) {
  const set = useContext(SetChromeCtx);
  useLayoutEffect(() => {
    if (!set) return;
    set(chrome);
    return () => set(null);
  }, [set, chrome]);
}

function ShellMotion({ children }: { children: ReactNode }) {
  const { allowMotion, ready } = useDeviceFx();
  /* off device → always: Motion rispetta reduced-motion su tutta la shell */
  const reducedMotion = !ready ? "user" : allowMotion ? "never" : "always";
  return <MotionConfig reducedMotion={reducedMotion}>{children}</MotionConfig>;
}

/**
 * Guscio fisso del sito, montato una volta sola nel layout: provider, musica, effetti, notifiche e servizi
 * restano vivi tra una pagina e l'altra. Prima stavano dentro ogni pagina (SiteShell) e a ogni clic
 * venivano smontati e rimontati tutti: era quello a far «laggare» il cambio pagina.
 * Navbar, footer e contenuto restano in SiteShell (dentro la pagina), così il primo disegno non cambia.
 * Le pagine senza SiteShell (redirect, widget incorporato) non accendono i servizi.
 */
export function ShellRoot({ children }: { children: ReactNode }) {
  const [registered, setRegistered] = useState<SiteShellChrome | null>(null);
  const [activityHost, setActivityHost] = useState(false);
  const [filmPip, setFilmPip] = useState(false);
  const pathname = useSitePathname() || "/";
  const [mcUi, setMcUi] = useState(false);
  /* Vinny sotto i layer UI: niente overlay su quiz / serata film / sito Minecraft */
  const hideVinny =
    mcUi ||
    /\/quiz\/music-quiz(\/|$)/i.test(pathname) ||
    /\/music-quiz(\/|$)/i.test(pathname) ||
    /\/seratafilm(\/|$)/i.test(pathname);
  useEffect(() => {
    setActivityHost(isDiscordActivity());
    const syncMc = () => setMcUi(isMcExperience(window.location.hostname, window.location.pathname));
    syncMc();
    const unsub = subscribeMcPageActive(syncMc);
    /* app per computer: errore grave dell'ultima volta → log del sito */
    void desktopReportCrash(reportSiteEvent);
    /* indietro/avanti del browser: anche quello è un cambio pagina */
    window.addEventListener("popstate", markNavigation, { capture: true });
    return () => {
      unsub();
      window.removeEventListener("popstate", markNavigation, { capture: true });
    };
  }, []);
  useEffect(() => {
    setMcUi(isMcExperience(window.location.hostname, window.location.pathname));
  }, [pathname]);
  /* cambio pagina fatto da codice (router.push): segnato appena la pagina nuova è montata */
  useLayoutEffect(() => {
    markNavigation();
    setFilmPip(new URLSearchParams(window.location.search).get("filmPip") === "1");
  }, [pathname]);

  const mode: SiteShellChrome | null = registered ? (activityHost ? "activity" : registered) : null;
  const on = mode !== null;
  const evento = mode === "evento" && EVENTO_CHROME_BYPASS;
  const app = mode === "app";
  const activity = mode === "activity";
  const bare = app || activity || filmPip;

  return (
    <SetChromeCtx.Provider value={setRegistered}>
      <DeviceFxProvider>
        <ShellMotion>
          <UiProviders>
            <GuildMentionsProvider>
              <ViewAsProvider>
                {on ? (
                  <>
                    <ErrorReporter />
                    <UiTextTranslator />
                    {!activity ? <VitalsReporter /> : null}
                    <DeepLinkFocus />
                    {!filmPip ? <BootGate /> : null}
                    {!filmPip ? <RealtimeBoot /> : null}
                    {!activity && !filmPip ? <OfflineQueueBoot /> : null}
                    <StorageGc />
                    <SourceGuard />
                    <ViewState />
                    <Suspense fallback={null}>
                      {!activity ? <ScrollToTop /> : null}
                      {!activity ? (
                        <>
                          <NotifPageRead />
                          <PushSync />
                          <NotifNavigate />
                          <PwaKeepLinks />
                          <PwaShellHealth />
                        </>
                      ) : null}
                    </Suspense>
                    <PresenceRoot />
                  </>
                ) : null}
                {children}
                {on ? (
                  /* il segno «evento» sulla pagina lo mette SiteShell; qui serve solo a musica ed effetti */
                  <EventoChromeProvider active={evento} syncAttr={false}>
                    {!activity && !filmPip ? (
                      <>
                        <CookieConsent />
                        <AgeGate />
                        <NotifLiveToasts />
                      </>
                    ) : null}
                    {filmPip ? null : evento ? <EventoMusic /> : bare ? null : <VinylMusicRoot />}
                    {/* easter egg: "It's time" 1×/giorno alla prima pagina, poi stop */}
                    {!evento && !bare && !filmPip ? <ItsTimeIntro /> : null}
                    {!activity && !filmPip ? <SiteEffects /> : null}
                    {/* ricerca veloce Ctrl+K */}
                    {!activity && !filmPip ? <CommandPalette /> : null}
                    {/* Vinny: assistente IA del sito (niente overlay sulle risposte del Music Quiz) */}
                    {!activity && !filmPip && !hideVinny ? <VinnyAssistant /> : null}
                    {/* app del Microsoft Store non aggiornata: avviso fisso finché non aggiorni */}
                    {!activity && !filmPip ? <DesktopUpdateBar /> : null}
                    {/* scorciatoie tastiera stile Discord (? / Ctrl+/) */}
                    {!activity && !filmPip ? <DesktopShortcutsHelp /> : null}
                    {/* Windows: banner Apri nell'app solo se l'app dello Store è installata */}
                    {!activity && !filmPip && !bare ? <OpenInDesktopApp /> : null}
                    {/* tasto destro su misura per tutti (niente «Salva con nome»); nell'app anche Ctrl+S bloccato */}
                    {!activity && !filmPip ? <DesktopContextMenu /> : null}
                  </EventoChromeProvider>
                ) : null}
              </ViewAsProvider>
            </GuildMentionsProvider>
          </UiProviders>
        </ShellMotion>
      </DeviceFxProvider>
    </SetChromeCtx.Provider>
  );
}

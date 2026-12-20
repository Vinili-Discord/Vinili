"use client";

import dynamic from "next/dynamic";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";

import { Crosshair, Flag, Gem, Puzzle, Radio, Shield, Trophy } from "lucide-react";
import { EventoPage } from "@/components/evento/EventoPage";
import { EventoSortGate } from "@/components/evento/EventoSortGate";
import { BoardSkeleton } from "@/components/ui/EmptyState";
import {
  EVENTO_NAV,
  eventoTabHref,
  type EventoPageId,
} from "@/lib/evento-starwars";
import { page } from "@/lib/site";

const EventoHubStatus = dynamic(
  () => import("@/components/evento/EventoHubStatus").then((m) => m.EventoHubStatus),
  { loading: () => <BoardSkeleton className="mx-auto max-w-5xl px-6" /> },
);
const EventoInventoryPanel = dynamic(
  () => import("@/components/evento/EventoInventoryPanel").then((m) => m.EventoInventoryPanel),
);
const EventoCollectionsHub = dynamic(
  () => import("@/components/evento/EventoCollectionsHub").then((m) => m.EventoCollectionsHub),
);
const EventoCalendarHub = dynamic(
  () => import("@/components/evento/EventoCalendarHub").then((m) => m.EventoCalendarHub),
);
const EventoFactionHub = dynamic(
  () => import("@/components/evento/EventoFactionHub").then((m) => m.EventoFactionHub),
  { loading: () => <BoardSkeleton className="mx-auto max-w-5xl px-6" /> },
);
const EventoClassifiche = dynamic(
  () => import("@/components/evento/EventoClassifiche").then((m) => m.EventoClassifiche),
  { loading: () => <BoardSkeleton className="mx-auto max-w-5xl px-6" /> },
);
const MinieraGame = dynamic(
  () => import("@/components/evento/MinieraGame").then((m) => m.MinieraGame),
  { loading: () => <BoardSkeleton className="mx-auto max-w-3xl px-6" /> },
);
const AccademiaGame = dynamic(
  () => import("@/components/evento/AccademiaGame").then((m) => m.AccademiaGame),
  { loading: () => <BoardSkeleton className="mx-auto max-w-3xl px-6" /> },
);
const PuzzleBoard = dynamic(
  () => import("@/components/puzzle/PuzzleBoard").then((m) => m.PuzzleBoard),
  { loading: () => <BoardSkeleton className="mx-auto max-w-5xl px-6" /> },
);

/* Import diretto: il codice del gioco arriva con la tab invece che dopo i controlli d'accesso. */
import { GaraGame, GaraPrefetch } from "@/components/evento/GaraGame";

const TAB_IDS = new Set<string>(["hub", "fazione", "classifiche", "gara", "miniera", "accademia", "puzzle"]);

type Hero = { title: string; accent?: string; text?: string; icon: React.ReactNode };

const HERO: Record<string, Hero> = {
  hub: {
    icon: <Radio />,
    title: "Centro",
    accent: "di controllo",
    text: "Il ponte della tua nave ammiraglia dove controllare il tuo profilo, inventario, collezioni e il calendario degli eventi.",
  },
  fazione: { icon: <Shield />, title: "Sala", accent: "di guerra" },
  classifiche: {
    icon: <Trophy />,
    title: "Sala",
    accent: "classifiche",
    text: "Ologrammi di tutte le classifiche disponibili dell’evento.",
  },
  gara: {
    icon: <Flag />,
    title: "Podracing",
    accent: "Championship",
    text: "Mos Espa ti aspetta. Scegli il pilota e punta a vincere il Gran Premio di Tatooine.",
  },
  miniera: {
    icon: <Gem />,
    title: "Estrazione",
    accent: "Kyber",
    text: "Scava nei geodi di Ilum alla ricerca di cristalli Kyber.",
  },
  accademia: {
    icon: <Crosshair />,
    title: "Accademia",
    accent: "militare",
    text: "Un bersaglio alla volta: resta finché non lo colpisci, poi arriva il successivo. Più sei veloce, migliore è la cassa. Un addestramento ogni 4 ore.",
  },
  puzzle: {
    icon: <Puzzle />,
    title: "Puzzle",
    accent: "galattico",
    text: "Ricomponi le illustrazioni a tema galattico scegliendo fra sei livelli di difficoltà. Più sei veloce, più alto è il premio.",
  },
};

function parseTab(raw: string | null): EventoPageId {
  const t = String(raw || "hub").trim().toLowerCase() as EventoPageId;
  return TAB_IDS.has(t) ? t : "hub";
}

function EventoTabsInner() {
  const sp = useSearchParams();
  const tab = parseTab(sp.get("t"));
  const hero = HERO[tab] || HERO.hub!;
  const path = eventoTabHref(tab);

  return (
    <EventoPage pageId={tab} path={path} title={hero.title} accent={hero.accent} text={hero.text} icon={hero.icon}>
      {tab === "gara" ? <GaraPrefetch /> : null}
      <EventoSortGate mode={tab === "hub" ? "hub" : "redirect"}>
        {tab === "hub" ? (
          <>
            <EventoHubStatus />
            <EventoInventoryPanel />
            <EventoCollectionsHub />
            <EventoCalendarHub />
          </>
        ) : null}
        {tab === "fazione" ? <EventoFactionHub /> : null}
        {tab === "classifiche" ? <EventoClassifiche /> : null}
        {tab === "gara" ? <GaraGame /> : null}
        {tab === "miniera" ? <MinieraGame /> : null}
        {tab === "accademia" ? <AccademiaGame /> : null}
        {tab === "puzzle" ? <PuzzleBoard /> : null}
      </EventoSortGate>
    </EventoPage>
  );
}

function EventoTabsFallback() {
  const hero = HERO.hub!;
  return (
    <EventoPage pageId="hub" path={page("/evento/")} title={hero.title} accent={hero.accent} text={hero.text} icon={hero.icon}>
      <BoardSkeleton className="mx-auto max-w-5xl px-6" />
    </EventoPage>
  );
}

/** Hub evento: `?t=` seleziona sezione (default hub). */
export function EventoTabs() {
  return (
    <Suspense fallback={<EventoTabsFallback />}>
      <EventoTabsInner />
    </Suspense>
  );
}

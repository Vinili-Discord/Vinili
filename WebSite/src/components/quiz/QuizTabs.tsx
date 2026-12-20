"use client";

import dynamic from "next/dynamic";
import { Suspense, useCallback } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { motion } from "motion/react";
import {
  ArrowUpDown,
  Brain,
  Compass,
  Disc3,
  Grid2x2,
  Image as ImageIcon,
  LayoutGrid,
  Music2,
  Orbit,
  SpellCheck,
} from "lucide-react";
import { PageHero } from "@/components/PageHero";
import { QuizHubCards } from "@/components/number-quiz/QuizHubCards";
import { MusicQuizGate } from "@/components/music-quiz/MusicQuizGate";
import { cn } from "@/lib/cn";
import { parseQuizMusicView, parseQuizNumeriView } from "@/lib/quiz-tabs";
import { page } from "@/lib/site";

const DailyGamesPanel = dynamic(() => import("@/components/daily/DailyGamesPanel").then((m) => m.DailyGamesPanel));
const MusicQuizHub = dynamic(() => import("@/components/music-quiz/MusicQuizHub").then((m) => m.MusicQuizHub));
const MusicQuizCreate = dynamic(() => import("@/components/music-quiz/MusicQuizCreate").then((m) => m.MusicQuizCreate));
const MusicQuizPackPageClient = dynamic(() =>
  import("@/components/music-quiz/MusicQuizPackPageClient").then((m) => m.MusicQuizPackPageClient),
);
const MusicQuizPartyPageClient = dynamic(() =>
  import("@/components/music-quiz/MusicQuizPartyPageClient").then((m) => m.MusicQuizPartyPageClient),
);
const NumberQuizHub = dynamic(() => import("@/components/number-quiz/NumberQuizHub").then((m) => m.NumberQuizHub));
const NumberQuizPlay = dynamic(() => import("@/components/number-quiz/NumberQuizPlay").then((m) => m.NumberQuizPlay));
const DailyMusicGame = dynamic(() => import("@/components/daily/DailyMusicGame").then((m) => m.DailyMusicGame));
const DailyPastShelf = dynamic(() => import("@/components/daily/DailyPastShelf").then((m) => m.DailyPastShelf));
const AngleGame = dynamic(() => import("@/components/angle/AngleGame").then((m) => m.AngleGame));
const WordleModes = dynamic(() => import("@/components/duel/WordleModes").then((m) => m.WordleModes));

export type QuizTabId = "hub" | "music" | "numeri" | "canzone" | "copertina" | "angle" | "wordle" | "quad";

const TABS: Array<{ id: QuizTabId; label: string; icon: React.ReactNode }> = [
  { id: "hub", label: "Hub", icon: <LayoutGrid className="size-4" /> },
  { id: "music", label: "Music", icon: <Music2 className="size-4" /> },
  { id: "numeri", label: "Numeri", icon: <ArrowUpDown className="size-4" /> },
  { id: "canzone", label: "Canzone", icon: <Disc3 className="size-4" /> },
  { id: "copertina", label: "Copertina", icon: <ImageIcon className="size-4" /> },
  { id: "angle", label: "Angle", icon: <Compass className="size-4" /> },
  { id: "wordle", label: "Wordle", icon: <SpellCheck className="size-4" /> },
  { id: "quad", label: "Quordle", icon: <Grid2x2 className="size-4" /> },
];

const TAB_IDS = new Set<string>(TABS.map((t) => t.id));

const HERO: Record<
  QuizTabId,
  { icon: React.ReactNode; kicker: string; title: string; accent: string; text: string }
> = {
  hub: {
    icon: <Brain />,
    kicker: "Giochi",
    title: "I nostri",
    accent: "quiz",
    text: "Si gioca subito, anche senza accesso. Accedi con Discord per salvare i punteggi; se sei nel server prendi anche EXP.",
  },
  music: {
    icon: <Music2 />,
    kicker: "Quiz",
    title: "Music",
    accent: "Quiz",
    text: "Indovina la canzone da pochi secondi di ascolto, da solo, con gli amici o con la tua live.",
  },
  numeri: {
    icon: <ArrowUpDown />,
    kicker: "Quiz",
    title: "Number",
    accent: "Quiz",
    text: "Più o meno? Due voci a confronto: indovina quale ha il numero più alto. Musica, geografia, film, anime, Pokémon e tanto altro.",
  },
  canzone: {
    icon: <Disc3 />,
    kicker: "Quiz",
    title: "Indovina la canzone",
    accent: "del giorno",
    text: "Indovina la canzone del giorno: la senti per un secondo, poi sempre di più. Sei tentativi, uguale per tutti.",
  },
  copertina: {
    icon: <ImageIcon />,
    kicker: "Quiz",
    title: "La copertina",
    accent: "del giorno",
    text: "Indovina l'album dalla copertina a quadretti: a ogni errore si vede meglio. Sei tentativi, uguale per tutti.",
  },
  angle: {
    icon: <Compass />,
    kicker: "Quiz",
    title: "Indovina",
    accent: "l'angolo",
    text: "Indovina l'angolo sul vinile in quattro tentativi. Uno nuovo ogni giorno, uguale per tutti.",
  },
  wordle: {
    icon: <Orbit />,
    kicker: "Minigioco",
    title: "Wordle del",
    accent: "server",
    text: "Una parola nuova ogni giorno: hai sei tentativi. Accedi e entra nel server per ricevere EXP.",
  },
  quad: {
    icon: <Grid2x2 />,
    kicker: "Minigioco",
    title: "Quordle",
    accent: "a quattro",
    text: "Quattro parole insieme e nove tentativi condivisi. La sfida vera, ogni giorno.",
  },
};

function parseTab(raw: string | null): QuizTabId {
  const t = String(raw || "hub").trim().toLowerCase();
  return TAB_IDS.has(t) ? (t as QuizTabId) : "hub";
}

function QuizTabsInner() {
  const sp = useSearchParams();
  const router = useRouter();
  const tab = parseTab(sp.get("t"));
  const musicView = parseQuizMusicView(sp.get("view"));
  const numeriView = parseQuizNumeriView(sp.get("view"));
  const deepMusic = tab === "music" && musicView !== "hub";
  const deepNumeri = tab === "numeri" && numeriView !== "hub";
  const hero = HERO[tab];

  const setTab = useCallback(
    (id: QuizTabId) => {
      const next = id === "hub" ? page("/quiz/") : page(`/quiz/?t=${id}`);
      router.replace(next, { scroll: false });
    },
    [router],
  );

  return (
    <div>
      {!deepMusic && !deepNumeri ? (
        <PageHero compact icon={hero.icon} kicker={hero.kicker} title={hero.title} accent={hero.accent} text={hero.text} />
      ) : null}

      {!deepMusic && !deepNumeri ? (
      <div className="mx-auto mb-6 max-w-5xl px-4">
        <div className="flex gap-1 overflow-x-auto rounded-2xl bg-ink/50 p-1 ring-1 ring-sand/15 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {TABS.map((t) => {
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={cn(
                  "relative flex shrink-0 items-center justify-center gap-1.5 rounded-xl px-2.5 py-2.5 text-xs font-bold uppercase tracking-wide transition sm:flex-1 sm:px-2 sm:text-sm",
                  active ? "text-ink" : "text-crema/65 hover:text-crema",
                )}
              >
                {active ? <motion.span layoutId="quiz-hub-tab" className="absolute inset-0 rounded-xl bg-caramel" /> : null}
                <span className="relative">{t.icon}</span>
                <span className="relative">{t.label}</span>
              </button>
            );
          })}
        </div>
      </div>
      ) : null}

      {tab === "hub" ? (
        <>
          <DailyGamesPanel />
          <QuizHubCards
            cards={[
              {
                href: "/quiz/?t=music",
                title: "Music Quiz",
                text: "Indovina la canzone da pochi secondi di ascolto, da solo, con gli amici o con la tua live.",
                note: "Migliaia di artisti e playlist",
                icon: <Music2 className="size-7" />,
              },
              {
                href: "/quiz/?t=numeri",
                title: "Number Quiz",
                text: "Più o meno? Due voci a confronto: indovina quale numero è più alto.",
                note: "Oltre 100 categorie",
                icon: <ArrowUpDown className="size-7" />,
              },
              {
                href: "/quiz/?t=canzone",
                title: "Canzone del giorno",
                text: "La senti per un secondo, poi sempre di più: hai sei tentativi per dire che brano è.",
                note: "Una nuova ogni giorno",
                icon: <Disc3 className="size-7" />,
              },
              {
                href: "/quiz/?t=copertina",
                title: "Copertina del giorno",
                text: "Una copertina a quadretti che si vede meglio a ogni errore: di che album è?",
                note: "Una nuova ogni giorno",
                icon: <ImageIcon className="size-7" />,
              },
              {
                href: "/quiz/?t=angle",
                title: "Angle",
                text: "Indovina l'angolo sul vinile in quattro tentativi.",
                note: "Uno nuovo ogni giorno",
                icon: <Compass className="size-7" />,
              },
              {
                href: "/quiz/?t=wordle",
                title: "Wordle",
                text: "Una parola nuova ogni giorno: hai sei tentativi per indovinarla.",
                note: "Una partita al giorno",
                icon: <SpellCheck className="size-7" />,
              },
              {
                href: "/quiz/?t=quad",
                title: "Quordle",
                text: "Quattro parole insieme e nove tentativi condivisi.",
                note: "Per chi vuole la sfida vera",
                icon: <Grid2x2 className="size-7" />,
              },
            ]}
          />
        </>
      ) : null}

      {tab === "music" ? (
        <MusicQuizGate>
          {musicView === "crea" ? (
            <Suspense fallback={null}>
              <MusicQuizCreate />
            </Suspense>
          ) : musicView === "pack" ? (
            <Suspense fallback={null}>
              <MusicQuizPackPageClient />
            </Suspense>
          ) : musicView === "party" ? (
            <Suspense fallback={null}>
              <MusicQuizPartyPageClient />
            </Suspense>
          ) : (
            <MusicQuizHub />
          )}
        </MusicQuizGate>
      ) : null}

      {tab === "numeri" ? (
        numeriView === "gioca" ? (
          <Suspense fallback={null}>
            <NumberQuizPlay />
          </Suspense>
        ) : (
          <NumberQuizHub />
        )
      ) : null}

      {tab === "canzone" ? (
        <>
          <DailyMusicGame kind="song" />
          <DailyPastShelf kind="song" />
        </>
      ) : null}

      {tab === "copertina" ? (
        <>
          <DailyMusicGame kind="cover" />
          <DailyPastShelf kind="cover" />
        </>
      ) : null}

      {tab === "angle" ? (
        <Suspense fallback={null}>
          <AngleGame />
        </Suspense>
      ) : null}

      {tab === "wordle" ? <WordleModes game="wordle" /> : null}
      {tab === "quad" ? <WordleModes game="quad" /> : null}
    </div>
  );
}

function QuizTabsFallback() {
  const hero = HERO.hub;
  return (
    <div>
      <PageHero compact icon={hero.icon} kicker={hero.kicker} title={hero.title} accent={hero.accent} text={hero.text} />
      <div className="mx-auto mb-6 h-12 max-w-5xl px-4" />
    </div>
  );
}

/** Tab hub + giochi quiz: `?t=` seleziona (default hub). Wordle/Quordle restano nelle tab. */
export function QuizTabs() {
  return (
    <Suspense fallback={<QuizTabsFallback />}>
      <QuizTabsInner />
    </Suspense>
  );
}

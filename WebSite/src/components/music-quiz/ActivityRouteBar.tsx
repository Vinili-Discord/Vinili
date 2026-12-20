"use client";

import { useEffect } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { setLiveGame } from "@/lib/activityLive";
import { page } from "@/lib/site";
import { ACTIVITY_GAME_KEY, ActivityGameBar, type ActivityGame } from "./ActivityMusicQuizHome";

/**
 * Nell'Attività Discord, sulle pagine fuori dalla home (es. /quiz/?t=music, un pack):
 * la stessa barra dei giochi, che riporta alla home sul gioco scelto (navigazione interna, niente ricarica).
 * Non nella stanza di una partita, per non uscirne per sbaglio.
 */
export function ActivityRouteBar() {
  const pathname = usePathname() || "/";
  const searchParams = useSearchParams();
  const router = useRouter();
  const path = pathname.replace(/^\/(it|en|es|fr|de|pt|ru|zh|ja|ko|ar|nl|pl|tr|hi|id|uk|vi|ro|sv)(?=\/|$)/, "") || "/";
  const quizTab = String(searchParams.get("t") || "").trim().toLowerCase();
  const onQuizHub = path === "/quiz/" || path === "/quiz";
  const current: ActivityGame | null = path.startsWith("/quiz/music-quiz")
    ? "quiz"
    : onQuizHub
      ? quizTab === "music"
        ? "quiz"
        : quizTab === "numeri"
          ? "numeri"
          : quizTab === "canzone"
            ? "canzone"
            : quizTab === "copertina"
              ? "copertina"
              : quizTab === "angle"
                ? "angolo"
                : quizTab === "wordle"
                  ? "wordle"
                  : quizTab === "quad"
                    ? "quad"
                    : null
      : path.startsWith("/quiz/numeri")
        ? "numeri"
        : path.startsWith("/wordle/quattro") || (path.startsWith("/wordle") && searchParams.get("g") === "quad")
          ? "quad"
          : path.startsWith("/wordle")
            ? "wordle"
            : null;
  /* Attività: gli altri della chiamata vedono a cosa stai giocando */
  const home = path === "/";
  useEffect(() => {
    if (!home && current) setLiveGame(current);
  }, [home, current]);
  const onParty =
    path.startsWith("/quiz/music-quiz/party") ||
    (onQuizHub && quizTab === "music" && String(searchParams.get("view") || "").toLowerCase() === "party");
  if (home || onParty) return null;
  return (
    <ActivityGameBar
      game={current}
      onPick={(g) => {
        try {
          sessionStorage.setItem(ACTIVITY_GAME_KEY, g);
        } catch {
          /* ignore */
        }
        router.push(page("/"));
      }}
    />
  );
}

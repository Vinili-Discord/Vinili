"use client";

import { ReviewsBrowser } from "@/components/reviews/ReviewsBrowser";

/** Recensioni del bot: la stessa pagina di /recensioni, solo con il tipo "bot". */
export function BotReviewsBoard() {
  return <ReviewsBrowser initial={null} lockedKind="bot" className="pb-10" />;
}

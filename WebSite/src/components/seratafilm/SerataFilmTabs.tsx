"use client";

import { Suspense, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { GrazieBoard } from "@/components/seratafilm/GrazieBoard";

function SerataFilmTabsInner({ main }: { main: ReactNode }) {
  const sp = useSearchParams();
  const t = String(sp.get("t") || "")
    .trim()
    .toLowerCase();
  if (t === "grazie") return <GrazieBoard />;
  return <>{main}</>;
}

/** Stati hub `/seratafilm/?t=grazie` (ex sottopagine). */
export function SerataFilmTabs({ main }: { main: ReactNode }) {
  return (
    <Suspense fallback={main}>
      <SerataFilmTabsInner main={main} />
    </Suspense>
  );
}

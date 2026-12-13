"use client";

import { useEffect, useState } from "react";
import { PremiumBoard } from "@/components/dashboard/PremiumBoard";

type View = "premium" | "crediti" | "abbonamento" | "vantaggi";

/** Hub Premium: tab Attiva / Crediti / Abbonamento / Vantaggi (?tab=). */
export default function Page() {
  const [view, setView] = useState<View>("premium");
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("tab");
    if (q === "premium" || q === "crediti" || q === "abbonamento" || q === "vantaggi") setView(q);
  }, []);
  return <PremiumBoard view={view} />;
}

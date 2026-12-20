"use client";

import { useEffect, useState } from "react";
import { Copy, Gift, Loader2 } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { loadMyGiftcards, type McGiftcard } from "@/lib/mcGiftcards";

/** Lista codici giftcard unused/reserved dell’utente loggato. */
export function MyMcGiftcards() {
  const { token, ready, login } = useAuth();
  const [cards, setCards] = useState<McGiftcard[] | null>(null);

  useEffect(() => {
    if (!ready || !token) {
      setCards(null);
      return;
    }
    let alive = true;
    void loadMyGiftcards(token).then((r) => {
      if (!alive) return;
      if (!r.ok) {
        setCards([]);
        return;
      }
      setCards((r.data.cards || []).filter((c) => c.status === "unused" || c.status === "reserved"));
    });
    return () => {
      alive = false;
    };
  }, [ready, token]);

  if (!ready) return null;
  if (!token) {
    return (
      <p className="mc-ui mt-6 text-center text-lg text-[#b8d4ff]/100">
        <button type="button" onClick={() => login()} className="underline decoration-[var(--mc-gold)] underline-offset-4 hover:text-[var(--mc-gold)]">
          Accedi con Discord
        </button>{" "}
        per vedere i tuoi codici.
      </p>
    );
  }
  if (cards == null) {
    return (
      <div className="mt-6 grid place-items-center py-4">
        <Loader2 className="size-5 animate-spin text-[var(--mc-gold)]" />
      </div>
    );
  }
  if (!cards.length) return null;

  return (
    <div className="mt-8 border-4 border-[#1a1a1a] bg-black/40 p-4 sm:p-5">
      <p className="mc-label flex items-center gap-2 text-[0.55rem] text-[var(--mc-gold)]">
        <Gift className="size-3.5" /> I miei codici
      </p>
      <ul className="mt-3 space-y-2">
        {cards.map((c) => (
          <li key={c.code} className="flex flex-wrap items-center justify-between gap-2 border-2 border-[#1a1a1a] bg-black/50 px-3 py-2">
            <div>
              <code className="mc-ui text-xl tracking-wider text-[#e8ffe8]">{c.code}</code>
              <span className="mc-ui ml-3 text-base text-[#b8d4ff]">€{Number(c.amountEur).toFixed(2).replace(".", ",")} · {c.status === "reserved" ? "in uso" : "disponibile"}</span>
            </div>
            <button
              type="button"
              className="mc-label inline-flex items-center gap-1 border-2 border-[#1a1a1a] bg-[var(--mc-gold)] px-2.5 py-1 text-[0.5rem] text-[#0a0810]"
              onClick={() => void navigator.clipboard.writeText(c.code)}
            >
              <Copy className="size-3" /> Copia
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

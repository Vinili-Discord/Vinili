"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Trophy } from "lucide-react";
import { fetchEventoAccademia, submitEventoAccademia } from "@/lib/evento-api";
import { useAuth } from "@/lib/auth";
import { showToast } from "@/components/ui/toast";
import { EventoKicker, EventoLoginGate, EventoPanel, EventoSkeleton, EventoTitle } from "@/components/evento/EventoUi";
import { AccademiaArena, type AccademiaPoolTarget } from "@/components/evento/AccademiaArena";

export function AccademiaGame() {
  const { token, ready, login } = useAuth();
  const [loading, setLoading] = useState(true);
  const [pool, setPool] = useState<AccademiaPoolTarget[]>([]);
  const [played, setPlayed] = useState(false);
  const [score, setScore] = useState<number | null>(null);
  const [playable, setPlayable] = useState(false);
  const [playToken, setPlayToken] = useState<string | null>(null);
  const [arenaNonce, setArenaNonce] = useState(0);
  const playTokenRef = useRef<string | null>(null);
  const startedAtRef = useRef<number>(0);
  const finishingRef = useRef(false);
  /** Una volta chiusa la fascia (GET o POST already_played), non riaprire «Inizia». */
  const lockedPlayedRef = useRef(false);

  const reload = useCallback(async () => {
    if (!ready) return;
    setLoading(true);
    const st = await fetchEventoAccademia(token);
    setLoading(false);
    if (!st?.ok) {
      showToast(st?.message || "Accademia non disponibile.", true);
      return;
    }
    const serverPlayed = Boolean(st.played) || lockedPlayedRef.current;
    if (serverPlayed) lockedPlayedRef.current = true;
    setPlayable(Boolean(st.playable));
    setPlayed(serverPlayed);
    setScore(st.lastScore ?? null);
    if (serverPlayed) {
      setPlayToken(null);
      playTokenRef.current = null;
      setPool([]);
      finishingRef.current = false;
      return;
    }
    const tok = st.playToken ? String(st.playToken) : null;
    setPlayToken(tok);
    playTokenRef.current = tok;
    setPool(st.targets || []);
    finishingRef.current = false;
  }, [ready, token]);

  useEffect(() => {
    lockedPlayedRef.current = false;
    void reload();
  }, [reload]);

  async function onComplete(hits: string[]) {
    if (finishingRef.current) return;
    finishingRef.current = true;
    if (!token) return;
    const out = await submitEventoAccademia(
      token,
      hits.map((id) => ({ id })),
      { playToken: playTokenRef.current, startedAt: startedAtRef.current || Date.now() },
    );
    if (!out?.ok) {
      const already =
        out?.error === "already_played" || /già fatto questa prova/i.test(String(out?.message || ""));
      showToast(out?.message || "Invio fallito.", true);
      if (already) {
        lockedPlayedRef.current = true;
        setPlayed(true);
        setPool([]);
        setPlayToken(null);
        playTokenRef.current = null;
        /* non azzerare un punteggio già noto; il reload aggiorna se il server ce l'ha */
        void (async () => {
          const st = await fetchEventoAccademia(token);
          if (st?.ok) {
            if (st.lastScore != null) setScore(st.lastScore);
            if (st.played) lockedPlayedRef.current = true;
          }
        })();
        return;
      }
      finishingRef.current = false;
      setArenaNonce((n) => n + 1);
      return;
    }
    lockedPlayedRef.current = true;
    setScore(out.score ?? null);
    const crate = String(out.crateId || "").trim();
    const exp = Number(out.exp) || 0;
    const crateLabel =
      crate === "omega" ? "Cassa Omega" : crate === "beta" ? "Cassa Beta" : crate === "alpha" ? "Cassa Alpha" : crate;
    const timeLabel =
      typeof out.elapsedSec === "number" && Number.isFinite(out.elapsedSec) ? ` · ${out.elapsedSec}s` : "";
    showToast(
      crateLabel
        ? `Prova conclusa${timeLabel} · ${crateLabel}${exp ? ` + ${exp} exp` : ""}`
        : `Prova conclusa${timeLabel} · ${out.score ?? 0} punti`,
    );
    setPlayed(true);
    setPool([]);
    setPlayToken(null);
    playTokenRef.current = null;
  }

  if (loading) return <EventoSkeleton className="mx-auto max-w-2xl px-6" />;
  if (!token) {
    return (
      <div className="mx-auto max-w-lg px-6">
        <EventoLoginGate label="Accedi per le prove a tempo dell'Accademia militare." onLogin={login} />
      </div>
    );
  }

  if (played) {
    return (
      <div className="mx-auto max-w-lg px-6">
        <EventoPanel className="text-center" glow="gold">
          <Trophy className="mx-auto size-10 text-sand" aria-hidden />
          <EventoKicker>Prova completata</EventoKicker>
          <EventoTitle>{score != null ? `${score} punti` : "Fascia già chiusa"}</EventoTitle>
          <p className="mt-3 text-sm text-crema/65">Prossimo addestramento fra 4 ore. Che la Forza sia con te.</p>
        </EventoPanel>
      </div>
    );
  }

  if (!playable && !pool.length) {
    return null;
  }

  return (
    <div className="mx-auto max-w-2xl px-6">
      <EventoPanel glow="blue" className="!overflow-hidden !p-0">
        <AccademiaArena
          key={`${playToken || "accademia"}-${arenaNonce}`}
          pool={pool}
          hint={`Un bersaglio alla volta: resta finché non lo colpisci. Il prossimo compare dopo il colpo — conta la velocità.

≤12s → Cassa Omega + 300 exp
≤22s → Cassa Beta + 200 exp
oltre → Cassa Alpha + 100 exp`}
          startLabel="Inizia la prova"
          onStart={() => {
            startedAtRef.current = Date.now();
          }}
          onComplete={(hits) => void onComplete(hits)}
        />
      </EventoPanel>
    </div>
  );
}

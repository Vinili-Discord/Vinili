"use client";

import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { Crosshair, Timer, Zap } from "lucide-react";
import { EventoBtn } from "@/components/evento/EventoUi";
import { cn } from "@/lib/cn";

export type AccademiaPoolTarget = { id: string; points?: number; r?: number };

type TargetPhase = "in" | "live" | "hit";

type LiveTarget = {
  id: string;
  points: number;
  x: number;
  y: number;
  sizePct: number;
  phase: TargetPhase;
};

const EXIT_MS = 180;
/** Pausa breve dopo un colpo prima del prossimo bersaglio. */
const NEXT_GAP_MIN = 90;
const NEXT_GAP_MAX = 160;

function rand(min: number, max: number) {
  return min + Math.random() * (max - min);
}

function pickPos(prev: LiveTarget | null): { x: number; y: number } {
  for (let i = 0; i < 24; i += 1) {
    const x = rand(12, 88);
    const y = rand(14, 86);
    if (!prev || Math.hypot(prev.x - x, prev.y - y) >= 28) return { x, y };
  }
  if (prev) {
    return {
      x: prev.x < 50 ? rand(62, 88) : rand(12, 38),
      y: prev.y < 50 ? rand(58, 86) : rand(14, 40),
    };
  }
  return { x: rand(16, 84), y: rand(18, 82) };
}

type Props = {
  pool: AccademiaPoolTarget[];
  showChrome?: boolean;
  autoStart?: boolean;
  hint?: string;
  startLabel?: string;
  onStart?: () => void;
  onComplete: (hits: string[]) => void;
  className?: string;
};

/**
 * Arena Accademia: un solo bersaglio alla volta, resta finché non lo colpisci.
 * Il prossimo compare subito dopo. Vince chi svuota la coda più in fretta.
 */
export function AccademiaArena({
  pool,
  showChrome = true,
  autoStart = false,
  hint = "Un bersaglio alla volta: resta finché non lo colpisci. Svuota il campo il più in fretta possibile.",
  startLabel = "Inizia la prova",
  onStart,
  onComplete,
  className,
}: Props) {
  const [live, setLive] = useState<LiveTarget | null>(null);
  const [hits, setHits] = useState<string[]>([]);
  const [running, setRunning] = useState(false);
  const [ended, setEnded] = useState(false);
  const [elapsed, setElapsed] = useState(0);

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const spawnRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const exitTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const hitsRef = useRef<string[]>([]);
  const queueRef = useRef<AccademiaPoolTarget[]>([]);
  const liveRef = useRef<LiveTarget | null>(null);
  const runningRef = useRef(false);
  const finishingRef = useRef(false);
  const arenaRef = useRef<HTMLDivElement>(null);
  const hitLockRef = useRef<Set<string>>(new Set());
  const startedAtRef = useRef(0);
  const onCompleteRef = useRef(onComplete);
  const onStartRef = useRef(onStart);
  onCompleteRef.current = onComplete;
  onStartRef.current = onStart;

  const clearExitTimers = useCallback(() => {
    for (const t of exitTimersRef.current.values()) clearTimeout(t);
    exitTimersRef.current.clear();
  }, []);

  const clearTimers = useCallback(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    if (spawnRef.current) clearTimeout(spawnRef.current);
    timerRef.current = null;
    spawnRef.current = null;
    clearExitTimers();
  }, [clearExitTimers]);

  useEffect(() => () => clearTimers(), [clearTimers]);

  function syncLive(next: LiveTarget | null) {
    liveRef.current = next;
    setLive(next);
  }

  function finish(finalHits: string[]) {
    if (finishingRef.current) return;
    finishingRef.current = true;
    runningRef.current = false;
    setRunning(false);
    setEnded(true); /* non rimandare «Inizia» mentre il submit è in volo */
    clearTimers();
    syncLive(null);
    onCompleteRef.current(finalHits);
  }

  function scheduleSpawn(delayMs: number) {
    if (spawnRef.current) clearTimeout(spawnRef.current);
    spawnRef.current = setTimeout(() => {
      spawnRef.current = null;
      spawnOne();
    }, delayMs);
  }

  function spawnOne() {
    if (!runningRef.current) return;
    if (liveRef.current && (liveRef.current.phase === "in" || liveRef.current.phase === "live")) return;

    const next = queueRef.current.shift();
    if (!next) {
      finish(hitsRef.current);
      return;
    }

    const sizePct = Math.max(Number(next.r) > 0 ? Number(next.r) * 0.95 : 5.5, 4.8);
    const pos = pickPos(liveRef.current);
    const liveT: LiveTarget = {
      id: next.id,
      points: Number(next.points) || 1,
      x: pos.x,
      y: pos.y,
      sizePct,
      phase: "in",
    };
    syncLive(liveT);

    window.setTimeout(() => {
      if (!runningRef.current) return;
      const cur = liveRef.current;
      if (!cur || cur.id !== liveT.id || cur.phase !== "in") return;
      syncLive({ ...cur, phase: "live" });
    }, 100);
  }

  function removeTarget(id: string) {
    const exitT = exitTimersRef.current.get(id);
    if (exitT) clearTimeout(exitT);
    exitTimersRef.current.delete(id);
    if (liveRef.current?.id === id) syncLive(null);
    if (queueRef.current.length === 0) {
      finish(hitsRef.current);
      return;
    }
    scheduleSpawn(rand(NEXT_GAP_MIN, NEXT_GAP_MAX));
  }

  function beginHitExit(id: string) {
    if (!runningRef.current) return;
    const cur = liveRef.current;
    if (!cur || cur.id !== id || cur.phase === "hit") return;
    syncLive({ ...cur, phase: "hit" });
    const exitT = setTimeout(() => removeTarget(id), EXIT_MS);
    exitTimersRef.current.set(id, exitT);
  }

  function hit(id: string) {
    if (!runningRef.current || hitsRef.current.includes(id) || hitLockRef.current.has(id)) return;
    const cur = liveRef.current;
    if (!cur || cur.id !== id || cur.phase !== "live") return;
    hitLockRef.current.add(id);
    const next = [...hitsRef.current, id];
    hitsRef.current = next;
    setHits(next);
    beginHitExit(id);
  }

  function onArenaPointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    if (!runningRef.current) return;
    const arena = arenaRef.current;
    const t = liveRef.current;
    if (!arena || !t || t.phase !== "live") return;
    const rect = arena.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const px = ((e.clientX - rect.left) / rect.width) * 100;
    const py = ((e.clientY - rect.top) / rect.height) * 100;
    const r = Math.max(t.sizePct / 2, 5.5);
    const dx = px - t.x;
    const dy = ((py - t.y) * rect.height) / rect.width;
    if (Math.hypot(dx, dy) <= r) {
      e.preventDefault();
      hit(t.id);
    }
  }

  function start() {
    if (!pool.length || runningRef.current || finishingRef.current || ended) return;
    finishingRef.current = false;
    clearTimers();
    const shuffled = [...pool].sort(() => Math.random() - 0.5);
    queueRef.current = shuffled;
    syncLive(null);
    setHits([]);
    hitsRef.current = [];
    hitLockRef.current = new Set();
    setEnded(false);
    runningRef.current = true;
    setRunning(true);
    setElapsed(0);
    startedAtRef.current = performance.now();
    try {
      onStartRef.current?.();
    } catch {
      /* ignore */
    }
    scheduleSpawn(80 + Math.random() * 120);
    timerRef.current = setInterval(() => {
      if (!runningRef.current) return;
      setElapsed(Math.floor((performance.now() - startedAtRef.current) / 1000));
    }, 200);
  }

  useEffect(() => {
    if (autoStart && pool.length && !runningRef.current && !finishingRef.current) {
      start();
    }
     
  }, [autoStart, pool]);

  return (
    <div className={className}>
      {showChrome ? (
        <div className="flex items-center justify-between gap-3 border-b border-cyan-300/15 px-4 py-3 sm:px-5">
          <div className="flex items-center gap-2 text-sm text-crema/75">
            <Timer className="size-4 text-[#2ea8ff]" aria-hidden />
            <span className="font-display text-xl tabular-nums text-crema">{running ? `${elapsed}s` : "0s"}</span>
          </div>
          <div className="flex items-center gap-2 text-sm text-crema/75">
            <Zap className="size-4 text-cyan-300" aria-hidden />
            <span className="tabular-nums">
              {hits.length}/{pool.length || "—"} colpi
            </span>
          </div>
        </div>
      ) : null}

      {!running && !ended && showChrome ? (
        <div className="px-4 py-4 sm:px-5">
          <div className="mb-4 flex items-start gap-3">
            <Crosshair className="mt-0.5 size-5 shrink-0 text-[#2ea8ff]" aria-hidden />
            <p className="text-sm leading-relaxed text-crema/70 whitespace-pre-line">{hint}</p>
          </div>
          <EventoBtn className="w-full" onClick={start} disabled={!pool.length}>
            {startLabel}
          </EventoBtn>
        </div>
      ) : null}
      {!running && ended && showChrome ? (
        <div className="px-4 py-4 sm:px-5">
          <p className="text-sm text-crema/60">Prova inviata…</p>
        </div>
      ) : null}

      <div
        ref={arenaRef}
        className="relative aspect-[4/3] touch-manipulation overflow-hidden bg-[radial-gradient(ellipse_at_center,rgba(18,32,64,0.9),rgba(5,7,15,0.95))]"
        onPointerDown={onArenaPointerDown}
      >
        <div
          className="pointer-events-none absolute inset-0 opacity-30"
          style={{
            backgroundImage:
              "linear-gradient(rgba(46,168,255,0.12) 1px, transparent 1px), linear-gradient(90deg, rgba(46,168,255,0.12) 1px, transparent 1px)",
            backgroundSize: "28px 28px",
          }}
          aria-hidden
        />
        {!running ? (
          <p className="pointer-events-none absolute inset-0 flex items-center justify-center text-sm text-crema/35">
            Arena pronta
          </p>
        ) : null}
        {live ? (
          <button
            key={live.id}
            type="button"
            aria-label={`Bersaglio ${live.points}`}
            disabled={live.phase !== "live"}
            data-phase={live.phase}
            onPointerDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              if (live.phase === "live") hit(live.id);
            }}
            className={cn(
              "pointer-events-auto absolute rounded-full bg-gradient-to-br from-[#e4c76b] to-[#c9a227] ring-2 ring-sand/50",
              live.phase === "in" && "vc-accademia-in",
              live.phase === "live" && "vc-accademia-live",
              live.phase === "hit" && "vc-accademia-hit",
            )}
            style={{
              left: `${live.x}%`,
              top: `${live.y}%`,
              width: `${Math.max(live.sizePct, 5.2)}%`,
              height: `${Math.max(live.sizePct, 5.2)}%`,
              minWidth: 30,
              minHeight: 30,
              aspectRatio: "1",
              touchAction: "manipulation",
            }}
          />
        ) : null}
      </div>
    </div>
  );
}

/** Pool locale per lo step smistamento (nessun punteggio fazione). */
export function makeGateTargets(count = 15): AccademiaPoolTarget[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `gate-${i + 1}`,
    points: 1,
    r: 4.2 + (i % 3) * 0.6,
  }));
}

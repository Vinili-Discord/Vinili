"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ChevronDown, Music2, Pause, Play, SkipBack, SkipForward, Volume1, Volume2, VolumeX } from "lucide-react";
import { cn } from "@/lib/cn";
import { listenChromeOpen } from "@/lib/chrome-open";
import { usePastHero } from "@/lib/use-past-hero";
import { useMediaSession } from "@/lib/media-session";
import { pressStart2p, silkscreen, vt323 } from "@/lib/fonts";

const BOTTOM = "bottom-[max(0.75rem,env(safe-area-inset-bottom))]";
const mcFonts = `${pressStart2p.variable} ${vt323.variable} ${silkscreen.variable}`;

function fmtTime(sec: number) {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const s = Math.floor(sec);
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, "0")}`;
}

type Props = {
  label?: string;
  on: boolean;
  onToggle: () => void;
  volume: number;
  onVolume: (v: number) => void;
  seek?: number;
  onSeek?: (v: number) => void;
  seekEnabled?: boolean;
  duration?: number;
  hint?: string | null;
  failed?: string | null;
  /** Playlist OST: freccia avanti/indietro. */
  onPrev?: () => void;
  onNext?: () => void;
};

/**
 * Lettore flottante stile Minecraft (pannello inventario / jukebox) per gli host MC.
 * Stessa API di MusicDock, look pixel + bordi spessi + bottoni grass/stone.
 */
export function McMusicDock({
  label = "Minecraft OST",
  on,
  onToggle,
  volume,
  onVolume,
  seek = 0,
  onSeek,
  seekEnabled = false,
  duration = 0,
  hint,
  failed,
  onPrev,
  onNext,
}: Props) {
  const wrap = useRef<HTMLDivElement>(null);
  const [chromeOpen, setChromeOpen] = useState(false);
  const [panel, setPanel] = useState(false);
  const [hoverOpen, setHoverOpen] = useState(false);
  const [pinned, setPinned] = useState(false);
  const hoverTimer = useRef<number | null>(null);
  const deskOpen = pinned || hoverOpen;
  const [mutedUi, setMutedUi] = useState(false);
  const volBeforeMute = useRef(volume > 0 ? volume : 0.5);
  const pastHero = usePastHero();

  useMediaSession({
    title: label || "Minecraft OST",
    artist: "Minecraft",
    playing: on,
    onPlay: () => {
      if (!on) onToggle();
    },
    onPause: () => {
      if (on) onToggle();
    },
    duration,
    position: duration > 0 ? seek * duration : 0,
    onSeekTo: onSeek && duration > 0 ? (sec) => onSeek(sec / duration) : undefined,
  });

  useEffect(() => listenChromeOpen(setChromeOpen), []);

  useEffect(() => {
    if (pastHero) setPanel(false);
  }, [pastHero]);

  useEffect(() => {
    if (volume > 0.001) {
      volBeforeMute.current = volume;
      setMutedUi(false);
    } else {
      setMutedUi(true);
    }
  }, [volume]);

  useEffect(() => {
    if (!panel) return;
    const close = (e: PointerEvent) => {
      if (wrap.current?.contains(e.target as Node)) return;
      setPanel(false);
    };
    document.addEventListener("pointerdown", close, true);
    return () => document.removeEventListener("pointerdown", close, true);
  }, [panel]);

  useEffect(
    () => () => {
      if (hoverTimer.current) window.clearTimeout(hoverTimer.current);
    },
    [],
  );

  if (chromeOpen) return null;

  const hoverIn = () => {
    if (hoverTimer.current) window.clearTimeout(hoverTimer.current);
    hoverTimer.current = null;
    setHoverOpen(true);
  };
  const hoverOut = () => {
    if (hoverTimer.current) window.clearTimeout(hoverTimer.current);
    hoverTimer.current = window.setTimeout(() => setHoverOpen(false), 350);
  };

  const volPct = Math.round(Math.min(1, Math.max(0, volume)) * 100);
  const seekPct = Math.min(1, Math.max(0, seek));
  const curSec = duration > 0 ? seek * duration : 0;
  const showSeek = Boolean(seekEnabled && onSeek);
  const status = failed || hint || null;
  const playlist = Boolean(onPrev || onNext);

  const btnSquare =
    "inline-flex size-8 shrink-0 items-center justify-center border-2 border-[#1a1a1a] text-[#0a0810] shadow-[inset_1px_1px_0_rgba(255,255,255,0.28),inset_-1px_-1px_0_rgba(0,0,0,0.35)] transition hover:brightness-110 active:translate-y-px";

  const panelBody = (
    <div className="overflow-hidden border-4 border-[#1a1a1a] bg-[#c6c6c6] shadow-[6px_6px_0_#00000088]">
      <div className="flex items-center gap-2 border-b-4 border-[#1a1a1a] bg-[#8b8b8b] px-2.5 py-2">
        <span
          className="inline-flex size-7 shrink-0 items-center justify-center border-2 border-[#1a1a1a] bg-[#3d2a14] text-[var(--mc-gold)]"
          aria-hidden
        >
          <Music2 className="size-3.5" style={{ imageRendering: "pixelated" }} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="mc-label truncate text-[0.48rem] text-[var(--mc-gold)]" style={{ textShadow: "1px 1px 0 #000" }}>
            Jukebox
          </p>
          <p className="mc-ui truncate text-lg leading-tight text-[#1a1a1a]" title={label}>
            {label}
          </p>
        </div>
        {pinned ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setPinned(false);
              setHoverOpen(false);
            }}
            aria-label="Rimpicciolisci il lettore"
            title="Rimpicciolisci"
            className={cn(btnSquare, "hidden bg-[#9e9e9e] md:inline-flex")}
          >
            <ChevronDown className="size-3.5" />
          </button>
        ) : null}
      </div>

      <div className="space-y-2 bg-[#8b8b8b]/40 px-2.5 py-2.5">
        <div className="flex items-center justify-center gap-2">
          {playlist ? (
            <button
              type="button"
              onClick={() => onPrev?.()}
              aria-label="Brano precedente"
              className={cn(btnSquare, "bg-[#9e9e9e]")}
            >
              <SkipBack className="size-3.5 fill-current" />
            </button>
          ) : null}
          <button
            type="button"
            onClick={onToggle}
            aria-pressed={on}
            aria-label={on ? "Pausa" : "Play"}
            className={cn(btnSquare, "mc-btn-grass size-10")}
          >
            {on ? <Pause className="size-4 fill-current" /> : <Play className="size-4 fill-current pl-px" />}
          </button>
          {playlist ? (
            <button
              type="button"
              onClick={() => onNext?.()}
              aria-label="Brano successivo"
              className={cn(btnSquare, "bg-[#9e9e9e]")}
            >
              <SkipForward className="size-3.5 fill-current" />
            </button>
          ) : null}
        </div>

        {status ? (
          <p className={cn("mc-ui text-center text-base leading-tight", failed ? "text-[#aa0000]" : "text-[#1a3d18]")}>
            {status}
          </p>
        ) : (
          <p className="mc-label text-center text-[0.42rem] uppercase tracking-[0.12em] text-[#3a3a3a]">
            {on ? "In play" : "In pausa"}
          </p>
        )}

        {showSeek ? (
          <div>
            <input
              type="range"
              min={0}
              max={1000}
              step={1}
              value={Math.round(seekPct * 1000)}
              aria-label="Posizione brano"
              onChange={(e) => onSeek?.(Number(e.target.value) / 1000)}
              className="mc-seek h-2 w-full cursor-pointer appearance-none border-2 border-[#1a1a1a] bg-[#373737] accent-[var(--mc-grass)] [&::-webkit-slider-thumb]:size-3 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-[#1a1a1a] [&::-webkit-slider-thumb]:bg-[var(--mc-gold)]"
            />
            <div className="mc-ui mt-0.5 flex justify-between text-sm tabular-nums text-[#2a2a2a]">
              <span>{fmtTime(curSec)}</span>
              <span>{duration > 0 ? fmtTime(duration) : "—:—"}</span>
            </div>
          </div>
        ) : null}

        <div className="flex items-center gap-1.5 border-2 border-[#1a1a1a] bg-[#373737] px-2 py-1.5">
          <button
            type="button"
            aria-label={mutedUi || volume < 0.001 ? "Riattiva audio" : "Disattiva audio"}
            className={cn(btnSquare, "size-7 bg-[#9e9e9e]")}
            onClick={() => {
              if (mutedUi || volume < 0.001) {
                onVolume(volBeforeMute.current || 0.5);
              } else {
                volBeforeMute.current = volume;
                onVolume(0);
              }
            }}
          >
            {mutedUi || volume < 0.001 ? (
              <VolumeX className="size-3" />
            ) : volume < 0.45 ? (
              <Volume1 className="size-3" />
            ) : (
              <Volume2 className="size-3" />
            )}
          </button>
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={volPct}
            aria-label="Volume"
            onChange={(e) => onVolume(Number(e.target.value) / 100)}
            className="h-2 min-w-0 flex-1 cursor-pointer appearance-none border-2 border-[#1a1a1a] bg-[#1a1a1a] accent-[var(--mc-diamond)] [&::-webkit-slider-thumb]:size-3 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-[#1a1a1a] [&::-webkit-slider-thumb]:bg-[var(--mc-diamond)]"
          />
          <span className="mc-ui w-8 shrink-0 text-right text-sm tabular-nums text-[var(--mc-diamond)]">{volPct}</span>
        </div>
      </div>
    </div>
  );

  return (
    <div
      ref={wrap}
      data-vc-music-dock="1"
      data-vc-mc-jukebox="1"
      className={cn(
        "mc-store scheme-dark fixed right-3 z-[60] sm:right-4",
        mcFonts,
        BOTTOM,
        "flex w-[min(16rem,calc(100vw-1.5rem))] flex-col items-stretch md:block md:w-auto",
        "max-md:w-auto max-md:items-end max-md:gap-2",
        "transition-[opacity,transform] duration-300 ease-out",
        pastHero
          ? "pointer-events-none translate-y-3 opacity-0"
          : "pointer-events-auto translate-y-0 opacity-100",
      )}
      aria-hidden={pastHero || undefined}
      role="region"
      aria-label="Jukebox Minecraft"
    >
      <div
        className="hidden md:flex md:justify-end"
        onPointerEnter={(e) => e.pointerType === "mouse" && hoverIn()}
        onPointerLeave={(e) => e.pointerType === "mouse" && hoverOut()}
        onFocusCapture={hoverIn}
        onBlurCapture={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) hoverOut();
        }}
      >
        <AnimatePresence mode="popLayout" initial={false}>
          {deskOpen ? (
            <motion.div
              key="aperto"
              className="w-[16rem] origin-bottom-right"
              initial={{ opacity: 0, scale: 0.92, y: 6 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.92, y: 6 }}
              transition={{ type: "spring", stiffness: 420, damping: 32 }}
              onClick={(e) => {
                if (!(e.target as HTMLElement).closest("button,input,[role=slider]")) setPinned(true);
              }}
            >
              {panelBody}
            </motion.div>
          ) : (
            <motion.div
              key="pillola"
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              transition={{ type: "spring", stiffness: 420, damping: 32 }}
              className={cn(
                "flex max-w-[12rem] origin-bottom-right items-center gap-2 border-4 border-[#1a1a1a] bg-[#c6c6c6] py-1 pl-1 pr-2.5 shadow-[4px_4px_0_#00000088]",
                on && "ring-2 ring-[var(--mc-grass)]",
              )}
            >
              <button
                type="button"
                onClick={onToggle}
                aria-pressed={on}
                aria-label={on ? "Pausa" : "Play"}
                className={cn(btnSquare, "mc-btn-grass size-7")}
              >
                {on ? <Pause className="size-3 fill-current" /> : <Play className="size-3 fill-current pl-px" />}
              </button>
              <button
                type="button"
                onClick={() => setPinned(true)}
                aria-expanded={false}
                aria-label={`Apri il jukebox: ${label}`}
                title={label}
                className="mc-ui min-w-0 truncate text-left text-base leading-tight text-[#1a1a1a] transition hover:text-[#0a3d18]"
              >
                {label}
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {panel ? <div className="w-[min(16rem,calc(100vw-1.5rem))] md:hidden">{panelBody}</div> : null}

      <button
        type="button"
        className={cn(
          "inline-flex size-11 items-center justify-center border-4 border-[#1a1a1a] bg-[#c6c6c6] text-[#1a1a1a] shadow-[4px_4px_0_#00000088] transition hover:brightness-105 md:hidden",
          on && "mc-btn-grass text-[#0a1a08]",
        )}
        aria-pressed={on}
        aria-expanded={panel}
        aria-label={label}
        title={label}
        onClick={() => {
          setPanel(true);
          onToggle();
        }}
      >
        <Music2 className="size-5" />
      </button>
    </div>
  );
}

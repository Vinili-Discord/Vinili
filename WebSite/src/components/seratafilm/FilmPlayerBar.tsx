"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import {
  Maximize2,
  Minimize2,
  Pause,
  PictureInPicture2,
  Play,
  Volume2,
  VolumeX,
} from "lucide-react";
import { cn } from "@/lib/cn";
import { desktopHasFilmPip } from "@/lib/desktop-app";

function fmtTime(sec: number) {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const s = Math.floor(sec % 60);
  const m = Math.floor(sec / 60) % 60;
  const h = Math.floor(sec / 3600);
  if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  return `${m}:${String(s).padStart(2, "0")}`;
}

/** Empugnatura stile spada laser (easter egg Spotify Star Wars). */
function SaberHilt({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 20" className={cn("shrink-0", className)} aria-hidden>
      <defs>
        <linearGradient id="vc-saber-metal" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#d4d4d8" />
          <stop offset="45%" stopColor="#71717a" />
          <stop offset="100%" stopColor="#3f3f46" />
        </linearGradient>
        <linearGradient id="vc-saber-black" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#27272a" />
          <stop offset="100%" stopColor="#09090b" />
        </linearGradient>
      </defs>
      {/* pomello */}
      <rect x="1" y="6" width="5" height="8" rx="1.5" fill="url(#vc-saber-metal)" />
      {/* impugnatura nera scanalata */}
      <rect x="6" y="5" width="18" height="10" rx="1.5" fill="url(#vc-saber-black)" />
      <path d="M8 7.5h14M8 10h14M8 12.5h14" stroke="#52525b" strokeWidth="0.7" />
      {/* anello */}
      <rect x="24" y="4" width="4" height="12" rx="1" fill="url(#vc-saber-metal)" />
      {/* emettitore */}
      <rect x="28" y="5.5" width="10" height="9" rx="1" fill="#a1a1aa" />
      <rect x="36" y="7" width="6" height="6" rx="1" fill="#e4e4e7" />
      <rect x="41" y="8" width="4" height="4" rx="0.5" fill="#fafafa" />
      {/* bottone rosso */}
      <circle cx="20" cy="10" r="1.6" fill="#ef4444" />
      <circle cx="20" cy="10" r="0.7" fill="#fecaca" />
    </svg>
  );
}

function LightsaberSeek({
  progress,
  t,
  dur,
  disabled,
  seekId,
  onScrubStart,
  onScrubEnd,
  onSeek,
}: {
  progress: number;
  t: number;
  dur: number;
  disabled: boolean;
  seekId: string;
  onScrubStart: () => void;
  onScrubEnd: () => void;
  onSeek: (ratio: number) => void;
}) {
  const railRef = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const pendingRatio = useRef(0);
  const [local, setLocal] = useState<number | null>(null);
  const shown = local ?? progress;
  const pct = Math.min(100, Math.max(0, shown * 100));

  const ratioFromClientX = useCallback((clientX: number) => {
    const el = railRef.current;
    if (!el) return 0;
    const r = el.getBoundingClientRect();
    if (r.width <= 1) return 0;
    return Math.min(1, Math.max(0, (clientX - r.left) / r.width));
  }, []);

  const finish = useCallback(() => {
    if (!dragging.current) return;
    dragging.current = false;
    /* Un solo seek a fine drag: durante lo scrub solo UI (Range spam = buffer morto). */
    onSeek(pendingRatio.current);
    setLocal(null);
    onScrubEnd();
  }, [onScrubEnd, onSeek]);

  useEffect(() => {
    if (disabled) return;
    const onMove = (e: PointerEvent) => {
      if (!dragging.current) return;
      const ratio = ratioFromClientX(e.clientX);
      pendingRatio.current = ratio;
      setLocal(ratio);
    };
    const onUp = () => finish();
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  }, [disabled, finish, ratioFromClientX]);

  const startAt = (clientX: number) => {
    if (disabled) return;
    dragging.current = true;
    onScrubStart();
    const ratio = ratioFromClientX(clientX);
    pendingRatio.current = ratio;
    setLocal(ratio);
  };

  return (
    <div className="flex items-center gap-2 sm:gap-3">
      <span className="min-w-[2.5rem] text-right font-mono text-[0.7rem] tabular-nums text-sky-100/90 sm:text-xs">
        {fmtTime(local != null ? local * dur : t)}
      </span>
      <div className="relative h-9 min-w-0 flex-1">
        <SaberHilt className="pointer-events-none absolute left-0 top-1/2 z-[1] h-7 w-[2.65rem] -translate-y-1/2 sm:h-8 sm:w-12" />
        {/* Solo la lama è cliccabile — non l’impugnatura (prima lo scrub “scorreva troppo”). */}
        <div
          ref={railRef}
          role="slider"
          id={seekId}
          aria-label="Avanzamento"
          aria-valuemin={0}
          aria-valuemax={Math.max(0, Math.floor(dur))}
          aria-valuenow={Math.floor((local != null ? local * dur : t) || 0)}
          aria-disabled={disabled}
          tabIndex={disabled ? -1 : 0}
          className={cn(
            "absolute inset-y-0 left-10 right-0 z-10 touch-none sm:left-12",
            disabled ? "cursor-not-allowed" : "cursor-pointer",
          )}
          onPointerDown={(e) => {
            if (disabled || e.button !== 0) return;
            e.preventDefault();
            e.currentTarget.setPointerCapture?.(e.pointerId);
            startAt(e.clientX);
          }}
          onKeyDown={(e) => {
            if (disabled || dur <= 0) return;
            const step = e.shiftKey ? 0.05 : 0.01;
            let next = shown;
            if (e.key === "ArrowRight" || e.key === "ArrowUp") next = Math.min(1, shown + step);
            else if (e.key === "ArrowLeft" || e.key === "ArrowDown") next = Math.max(0, shown - step);
            else if (e.key === "Home") next = 0;
            else if (e.key === "End") next = 1;
            else return;
            e.preventDefault();
            onScrubStart();
            onSeek(next);
            onScrubEnd();
          }}
        >
          <div className="pointer-events-none absolute inset-y-0 left-0 right-0 flex items-center">
            <div className="h-[2px] w-full rounded-full bg-white/20" />
          </div>
          <div className="pointer-events-none absolute inset-y-0 left-0 right-0 flex items-center">
            <div
              className={cn(
                "relative h-[3px] rounded-r-full",
                local == null && "transition-[width] duration-75 ease-out",
              )}
              style={{
                width: `${pct}%`,
                background: "linear-gradient(90deg, #ffffff 0%, #e0f2fe 35%, #7dd3fc 70%, #38bdf8 100%)",
                boxShadow:
                  "0 0 4px #fff, 0 0 10px #7dd3fc, 0 0 18px #0ea5e9, 0 0 28px rgb(14 165 233 / 0.55)",
              }}
            >
              <span
                className="absolute right-0 top-1/2 size-2.5 -translate-y-1/2 rounded-full bg-white"
                style={{ boxShadow: "0 0 8px #fff, 0 0 14px #38bdf8" }}
              />
            </div>
          </div>
        </div>
      </div>
      <span className="min-w-[2.5rem] font-mono text-[0.7rem] tabular-nums text-white/45 sm:text-xs">{fmtTime(dur)}</span>
    </div>
  );
}

type Props = {
  video: HTMLVideoElement | null;
  visible: boolean;
  cinema: boolean;
  /** Barra spada laser (solo evento Star Wars). */
  lightsaber?: boolean;
  title?: string;
  onToggleCinema: () => void;
  /** Esci dal FS HTML al pointerdown (senza chiudere il film). */
  onPipArm?: () => void;
  /** App PC: apre finestra OS «Vinili Film» (Discord Applicazioni). */
  onDesktopFilmPip?: () => boolean | Promise<boolean>;
  /** Document PiP / popup: parent attacca lo stage. */
  onDocPipOpened?: (win: Window) => void;
  /** Fallback: mini player floating nella stessa pagina. */
  onDockPip?: () => void;
  onDocPipClose?: () => void;
  pipActive?: boolean;
  className?: string;
};

type DocPipGlobal = {
  requestWindow: (opts?: { width?: number; height?: number }) => Promise<Window>;
  window: Window | null;
};

function docPip(): DocPipGlobal | null {
  if (typeof window === "undefined") return null;
  return (window as unknown as { documentPictureInPicture?: DocPipGlobal }).documentPictureInPicture || null;
}

/** Controlli custom Serata film (niente UI nativa del browser). */
export function FilmPlayerBar({
  video,
  visible,
  cinema,
  lightsaber = false,
  title,
  onToggleCinema,
  onPipArm,
  onDesktopFilmPip,
  onDocPipOpened,
  onDockPip,
  onDocPipClose,
  pipActive = false,
  className,
}: Props) {
  const seekId = useId();
  const volId = useId();
  const [playing, setPlaying] = useState(false);
  const [t, setT] = useState(0);
  const [dur, setDur] = useState(0);
  const [vol, setVol] = useState(1);
  const [muted, setMuted] = useState(false);
  const [scrubbing, setScrubbing] = useState(false);
  const [nativePip, setNativePip] = useState(false);
  const [pipBtnOk, setPipBtnOk] = useState(false);
  const [pipHint, setPipHint] = useState("");
  const armedPipRef = useRef(false);
  const wasPlayingRef = useRef(false);
  const rangeScrubRef = useRef(false);
  const rangePendingRef = useRef(0);

  useEffect(() => {
    setPipBtnOk(Boolean(onDocPipOpened || onDockPip));
  }, [onDocPipOpened, onDockPip]);

  const sync = useCallback(() => {
    if (!video) return;
    setPlaying(!video.paused);
    if (!scrubbing) setT(Number(video.currentTime) || 0);
    const d = Number(video.duration);
    setDur(Number.isFinite(d) ? d : 0);
    setVol(video.volume);
    setMuted(video.muted || video.volume === 0);
    setNativePip(document.pictureInPictureElement === video);
  }, [video, scrubbing]);

  useEffect(() => {
    if (!video) return;
    sync();
    const ev = [
      "play",
      "pause",
      "timeupdate",
      "loadedmetadata",
      "durationchange",
      "volumechange",
      "seeking",
      "seeked",
      "enterpictureinpicture",
      "leavepictureinpicture",
    ] as const;
    for (const e of ev) video.addEventListener(e, sync);
    const id = window.setInterval(sync, 500);
    return () => {
      for (const e of ev) video.removeEventListener(e, sync);
      window.clearInterval(id);
    };
  }, [video, sync]);

  const togglePlay = () => {
    if (!video) return;
    if (video.paused) void video.play().catch(() => {});
    else video.pause();
  };

  const seekTo = (ratio: number) => {
    if (!video || !Number.isFinite(dur) || dur <= 0) return;
    const next = Math.max(0, Math.min(dur, ratio * dur));
    try {
      /* FastSeek se c’è: meno lavoro sul demuxer per salti grossi su MP4 lunghi. */
      if (typeof video.fastSeek === "function") video.fastSeek(next);
      else video.currentTime = next;
    } catch {
      try {
        video.currentTime = next;
      } catch {
        /* ignore */
      }
    }
    setT(next);
  };

  const beginScrub = () => {
    if (!video) return;
    wasPlayingRef.current = !video.paused;
    if (wasPlayingRef.current) {
      try {
        video.pause();
      } catch {
        /* ignore */
      }
    }
    setScrubbing(true);
  };

  const endScrub = () => {
    setScrubbing(false);
    if (!video) return;
    if (wasPlayingRef.current) {
      void video.play().catch(() => {});
    }
  };

  const setVolume = (v: number) => {
    if (!video) return;
    const next = Math.max(0, Math.min(1, v));
    video.volume = next;
    video.muted = next === 0;
    setVol(next);
    setMuted(next === 0);
  };

  const toggleMute = () => {
    if (!video) return;
    if (video.muted || video.volume === 0) {
      video.muted = false;
      if (video.volume === 0) video.volume = 0.8;
      setMuted(false);
      setVol(video.volume);
    } else {
      video.muted = true;
      setMuted(true);
    }
  };

  const pipOn = pipActive || nativePip;

  /**
   * Mai video.requestPictureInPicture() (PiP Windows → Discord male).
   * pointerdown: esci FS HTML · pointerup: apri Document PiP / popup / dock in-page.
   * Nell’app Vinili: SOLO finestra OS (mai dock/popup in parallelo → doppio PiP).
   */
  const openPipFloat = async () => {
    if (pipActive) {
      onDocPipClose?.();
      setPipHint("");
      return;
    }

    if (video && document.pictureInPictureElement === video) {
      void document.exitPictureInPicture().catch(() => {});
    }

    /* App Vinili: una sola finestra OS. Niente fallback dock (creava il doppio PiP). */
    if (desktopHasFilmPip() && onDesktopFilmPip) {
      try {
        const ok = await Promise.resolve(onDesktopFilmPip());
        if (ok) {
          setPipHint("");
          return;
        }
        setPipHint("Non sono riuscito ad aprire il mini player. Riprova.");
      } catch {
        setPipHint("Non sono riuscito ad aprire il mini player. Riprova.");
      }
      return;
    }

    const openPopup = () => {
      try {
        const w = window.open(
          "",
          "vinili-film-pip",
          "popup=yes,width=400,height=225,menubar=no,toolbar=no,location=no,status=no",
        );
        if (!w || w.closed) return null;
        try {
          w.document.title = "Vinili Film";
        } catch {
          /* ignore */
        }
        return w;
      } catch {
        return null;
      }
    };

    /* Prima il popup OS (Discord → Applicazioni lo elenca). Document PiP spesso no. */
    if (onDocPipOpened) {
      const w = openPopup();
      if (w) {
        onDocPipOpened(w);
        setPipHint("");
        return;
      }
    }

    const api = docPip();
    if (api && onDocPipOpened) {
      try {
        const w = await api.requestWindow({ width: 400, height: 225 });
        onDocPipOpened(w);
        setPipHint("");
        return;
      } catch (err) {
        console.warn("[serata] Document PiP:", err);
      }
    }

    /* Sempre disponibile: angolo della stessa pagina (niente popup). */
    if (onDockPip) {
      onDockPip();
      setPipHint("");
      return;
    }

    setPipHint("Mini player non disponibile in questo browser.");
  };

  const progress = dur > 0 ? Math.min(1, Math.max(0, t / dur)) : 0;

  return (
    <div
      className={cn(
        "pointer-events-none absolute inset-x-0 bottom-0 z-30 transition-opacity duration-300",
        visible ? "opacity-100" : "opacity-0",
        className,
      )}
      aria-hidden={!visible}
    >
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-36 bg-gradient-to-t from-ink/95 via-ink/55 to-transparent" />
      <div
        className={cn(
          "pointer-events-auto relative mx-auto flex w-full max-w-5xl flex-col gap-2 px-3 pb-3 pt-8 sm:px-5 sm:pb-4",
          !visible && "pointer-events-none",
        )}
      >
        {title ? (
          <p className="truncate px-1 text-[0.65rem] font-semibold uppercase tracking-[0.2em] text-sand/80">{title}</p>
        ) : null}

        {lightsaber ? (
          <LightsaberSeek
            progress={progress}
            t={t}
            dur={dur}
            disabled={dur <= 0}
            seekId={seekId}
            onScrubStart={beginScrub}
            onScrubEnd={endScrub}
            onSeek={seekTo}
          />
        ) : (
          <div className="flex items-center gap-3">
            <label htmlFor={seekId} className="sr-only">
              Avanzamento
            </label>
            <input
              id={seekId}
              type="range"
              min={0}
              max={1000}
              step={1}
              value={Math.round(progress * 1000)}
              disabled={dur <= 0}
              onPointerDown={() => {
                rangeScrubRef.current = true;
                beginScrub();
              }}
              onPointerUp={() => {
                if (rangeScrubRef.current) {
                  seekTo(rangePendingRef.current);
                  rangeScrubRef.current = false;
                }
                endScrub();
              }}
              onPointerCancel={() => {
                rangeScrubRef.current = false;
                endScrub();
              }}
              onChange={(e) => {
                const ratio = Number(e.target.value) / 1000;
                rangePendingRef.current = ratio;
                setT(ratio * dur);
                /* Seek solo a fine drag (pointerup); qui solo anteprima tempo. */
                if (!rangeScrubRef.current) seekTo(ratio);
              }}
              className="vc-film-seek h-1.5 w-full cursor-pointer appearance-none rounded-full bg-sand/20 accent-caramel"
              style={{
                background: `linear-gradient(to right, rgb(226 85 255 / 0.95) ${progress * 100}%, rgb(244 237 225 / 0.2) ${progress * 100}%)`,
              }}
            />
          </div>
        )}

        <div className="flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={togglePlay}
            className="inline-flex size-10 items-center justify-center rounded-full bg-espresso/90 text-sand ring-1 ring-sand/30 transition hover:bg-caramel/35"
            aria-label={playing ? "Pausa" : "Play"}
          >
            {playing ? <Pause className="size-4 fill-current" aria-hidden /> : <Play className="size-4 fill-current" aria-hidden />}
          </button>

          {!lightsaber ? (
            <p className="min-w-[5.5rem] px-1 font-mono text-[0.7rem] tabular-nums text-crema/80 sm:min-w-[7rem] sm:text-xs">
              {fmtTime(t)}
              <span className="text-crema/40"> / </span>
              {fmtTime(dur)}
            </p>
          ) : null}

          <div className="ml-auto flex items-center gap-1 sm:gap-2">
            <button
              type="button"
              onClick={toggleMute}
              className="inline-flex size-9 items-center justify-center rounded-full text-sand/90 transition hover:bg-sand/10"
              aria-label={muted ? "Audio on" : "Muto"}
            >
              {muted ? <VolumeX className="size-4" aria-hidden /> : <Volume2 className="size-4" aria-hidden />}
            </button>
            <label htmlFor={volId} className="sr-only">
              Volume
            </label>
            <input
              id={volId}
              type="range"
              min={0}
              max={100}
              value={muted ? 0 : Math.round(vol * 100)}
              onChange={(e) => setVolume(Number(e.target.value) / 100)}
              className="vc-film-vol hidden w-20 cursor-pointer appearance-none rounded-full bg-sand/20 sm:block"
              style={{
                background: `linear-gradient(to right, rgb(244 237 225 / 0.85) ${(muted ? 0 : vol) * 100}%, rgb(244 237 225 / 0.15) ${(muted ? 0 : vol) * 100}%)`,
                height: "0.35rem",
              }}
            />

            {pipBtnOk ? (
              <button
                type="button"
                onPointerDown={(e) => {
                  if (e.button !== 0) return;
                  e.stopPropagation();
                  armedPipRef.current = true;
                  /* Esci dal FS HTML QUI: al pointerup il gesto vale ancora per aprire la finestra. */
                  onPipArm?.();
                }}
                onPointerUp={(e) => {
                  if (e.button !== 0 || !armedPipRef.current) return;
                  e.preventDefault();
                  e.stopPropagation();
                  armedPipRef.current = false;
                  void openPipFloat();
                }}
                onPointerCancel={() => {
                  armedPipRef.current = false;
                }}
                onClick={(e) => {
                  /* Evita doppio fire; l’apertura è su pointerup. */
                  e.preventDefault();
                  e.stopPropagation();
                }}
                className={cn(
                  "inline-flex size-10 items-center justify-center rounded-full text-sand ring-1 ring-sand/30 transition hover:bg-caramel/35",
                  pipOn ? "bg-caramel/35" : "bg-espresso/90",
                )}
                aria-label={pipOn ? "Chiudi mini player" : "Mini player"}
                title="Mini player (finestra / angolo) — non il PiP di Windows"
                aria-pressed={pipOn}
              >
                <PictureInPicture2 className="size-4" aria-hidden />
              </button>
            ) : null}

            <button
              type="button"
              onClick={onToggleCinema}
              className="inline-flex size-10 items-center justify-center rounded-full bg-espresso/90 text-sand ring-1 ring-sand/30 transition hover:bg-caramel/35"
              aria-label={cinema ? "Riduci" : "Schermo intero"}
            >
              {cinema ? <Minimize2 className="size-4" aria-hidden /> : <Maximize2 className="size-4" aria-hidden />}
            </button>
          </div>
        </div>
        {pipHint ? (
          <p className="px-1 text-center text-[0.7rem] text-ember/90" role="status">
            {pipHint}
          </p>
        ) : null}
      </div>
    </div>
  );
}

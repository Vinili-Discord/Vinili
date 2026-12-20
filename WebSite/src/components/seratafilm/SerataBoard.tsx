"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLiveRefresh } from "@/lib/use-live-refresh";
import { useRouter } from "next/navigation";
import { Clapperboard, Scissors, Timer, Volume2 } from "lucide-react";
import { FilmPlayerBar } from "@/components/seratafilm/FilmPlayerBar";
import { FilmPipChrome } from "@/components/seratafilm/FilmPipChrome";
import {
  desktopCloseFilmPip,
  desktopFilmPipIsLarge,
  desktopFilmPipOpen,
  desktopHasFilmPip,
  desktopOpenFilmPip,
  desktopSetCinemaKiosk,
  desktopSetFilmPipSize,
  desktopSetFullscreen,
  desktopToggleFilmPipSize,
  isDesktopApp,
} from "@/lib/desktop-app";
import { copyStylesToDocPip, getDocPipApi, injectFilmDocPipCss } from "@/lib/doc-pip";
import { AuthGateCard } from "@/components/AuthGateCard";
import { useAuth } from "@/lib/auth";
import {
  COUNTDOWN_BEEP_AT_SEC,
  COUNTDOWN_LEAD_MS,
  COUNTDOWN_MP3,
  CREDITS_SKIP,
  FINAL_COUNTDOWN_MS,
  SERATA_EVENT,
  SERATA_SW_NIGHTS,
  SERATA_XMAS_NIGHTS,
  armSerataDryStart,
  clearSerataDryStart,
  countdownParts,
  filmPoster,
  filmStreamPlaybackUrl,
  filmSynopsis,
  filmTitle,
  isSerataDryArmed,
  isSerataSwScheduleLive,
  isSerataXmasScheduleLive,
  loadSerataAccess,
  liveFilmStartMs,
  nextFilmAtMs,
} from "@/lib/seratafilm";
import {
  DEFAULT_CREDITS_DETECT,
  createCreditsProbe,
  creditsDetectEarliestSeconds,
  probeCreditsOnVideo,
  resetCreditsProbe,
  type CreditsProbe,
} from "@/lib/serataCreditsDetect";
import { page } from "@/lib/site";
import { useSitePresence } from "@/lib/presenceState";
import { loadSerataFilmAttendance } from "@/lib/staffCard";
import { setSerataMuteBgm } from "@/lib/serata-mute-bgm";
import { cn } from "@/lib/cn";
import { FilmTicket } from "./FilmTicket";
import { useWakeLock } from "@/lib/use-wake-lock";

function Countdown({ now, target }: { now: number | null; target: number }) {
  const c = now == null ? { live: false, days: 0, hours: 0, minutes: 0, seconds: 0 } : countdownParts(target, now);
  if (c.live) {
    return <p className="font-display text-4xl text-sand sm:text-5xl">Serata in corso</p>;
  }
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    <div className="flex flex-wrap justify-center gap-3 sm:gap-5">
      {[
        { label: "giorni", v: c.days },
        { label: "ore", v: c.hours },
        { label: "min", v: c.minutes },
        { label: "sec", v: c.seconds },
      ].map((x) => (
        <div key={x.label} className="min-w-[4.5rem] rounded-2xl bg-espresso/70 px-3 py-3 ring-1 ring-sand/15 sm:min-w-[5.5rem]">
          <p className="font-display text-3xl lining-nums text-sand sm:text-4xl">{now == null ? "--" : pad(x.v)}</p>
          <p className="mt-1 text-[0.65rem] font-semibold uppercase tracking-[0.2em] text-crema/40">{x.label}</p>
        </div>
      ))}
    </div>
  );
}

/** Regole del biglietto nelle serate dell'evento: chi entra, entro quando, cosa succede se non ti presenti. */
function TicketRules() {
  return (
    <div className="relative mx-auto mt-8 max-w-xl overflow-hidden rounded-2xl bg-gradient-to-br from-espresso/80 via-roast/70 to-espresso/80 p-5 text-left ring-1 ring-caramel/25 shadow-[0_18px_50px_-20px_rgba(226, 85, 255,0.45)]">
      <span aria-hidden className="pointer-events-none absolute -right-10 -top-10 size-32 rounded-full bg-caramel/20 blur-3xl" />
      <span aria-hidden className="pointer-events-none absolute -bottom-12 -left-8 size-28 rounded-full bg-sand/10 blur-3xl" />
      <p className="relative text-[0.65rem] font-semibold uppercase tracking-[0.24em] text-caramel">Come funziona il biglietto</p>
      <ul className="relative mt-3 space-y-2.5 text-sm leading-relaxed text-crema/80">
        <li className="flex gap-3">
          <Scissors className="mt-0.5 size-4 shrink-0 text-sand drop-shadow-[0_0_8px_rgba(226, 85, 255,0.55)]" />
          <span>
            Chi ha il ruolo dell’evento su Discord può entrare qui e <strong className="text-sand">staccare la matrice</strong> per
            segnare la propria presenza, entro le <strong className="text-sand">20:45</strong> di sabato.
          </span>
        </li>
        <li className="flex gap-3">
          <Timer className="mt-0.5 size-4 shrink-0 text-ember drop-shadow-[0_0_8px_rgba(230,110,80,0.5)]" />
          <span>
            Se la stacchi e poi non resti almeno <strong className="text-sand">30 minuti</strong> nel palco, perdi{" "}
            <strong className="text-ember">10.000 crediti</strong> dell’evento.
          </span>
        </li>
      </ul>
    </div>
  );
}

function requestFs(el: HTMLElement | null) {
  if (!el) return;
  const anyEl = el as HTMLElement & {
    requestFullscreen?: () => Promise<void>;
    webkitRequestFullscreen?: () => void;
  };
  try {
    if (document.fullscreenElement === el) return;
    if (document.fullscreenElement && document.fullscreenElement !== el) {
      void document.exitFullscreen?.().catch(() => {});
    }
    if (anyEl.requestFullscreen) void anyEl.requestFullscreen().catch(() => {});
    else anyEl.webkitRequestFullscreen?.();
  } catch {
    /* ignore — browser può richiedere gesto */
  }
}

function isFilmPipPage() {
  try {
    return new URLSearchParams(window.location.search).get("filmPip") === "1";
  } catch {
    return false;
  }
}

function applyCinemaChrome(on: boolean) {
  try {
    document.documentElement.dataset.vcCinema = on ? "1" : "";
    if (!on) delete document.documentElement.dataset.vcCinema;
    /* Vinny / chrome flottante: fuori dal film a tutto schermo */
    if (on) document.documentElement.setAttribute("data-vc-hide-vinny", "1");
    else document.documentElement.removeAttribute("data-vc-hide-vinny");
  } catch {
    /* ignore */
  }
  /* Solo PiP nativo Windows (pillola): Document PiP resta, è quello buono per Discord. */
  if (on && typeof document !== "undefined" && document.pictureInPictureElement) {
    void document.exitPictureInPicture().catch(() => {});
  }
  /* La pagina ?filmPip=1 NON deve toccare fullscreen/kiosk della main:
     altrimenti al play del PiP il film sotto torna a tutto schermo. */
  if (isFilmPipPage()) return;
  desktopSetCinemaKiosk(on);
  desktopSetFullscreen(on);
}

function requestVideoFs(video: HTMLVideoElement | null) {
  if (!video) return;
  const anyV = video as HTMLVideoElement & {
    webkitEnterFullscreen?: () => void;
    webkitDisplayingFullscreen?: boolean;
  };
  try {
    if (anyV.webkitDisplayingFullscreen) return;
    anyV.webkitEnterFullscreen?.();
  } catch {
    /* iOS: serve gesto */
  }
}

function exitFs() {
  try {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
  } catch {
    /* ignore */
  }
}

async function waitVideoReady(video: HTMLVideoElement, ms = 4_000) {
  if (video.readyState >= 2) return true;
  return await new Promise<boolean>((resolve) => {
    let done = false;
    const finish = (ok: boolean) => {
      if (done) return;
      done = true;
      video.removeEventListener("loadeddata", onReady);
      video.removeEventListener("canplay", onReady);
      window.clearTimeout(timer);
      resolve(ok);
    };
    const onReady = () => finish(true);
    const timer = window.setTimeout(() => finish(video.readyState >= 2), ms);
    video.addEventListener("loadeddata", onReady);
    video.addEventListener("canplay", onReady);
  });
}

/** Allinea currentTime del mp3 al secondo visuale ancora da mostrare. */
function syncCountdownAudioOffset(a: HTMLAudioElement, remainingMs: number) {
  const r = Number(remainingMs);
  if (!Number.isFinite(r) || r <= 0) return;
  const n = Math.max(1, Math.min(10, Math.ceil(r / 1000)));
  const idx = 10 - n;
  const beepAt = COUNTDOWN_BEEP_AT_SEC[idx];
  if (!Number.isFinite(beepAt)) return;
  const target = Math.max(0, beepAt - 0.08);
  try {
    if (Math.abs((a.currentTime || 0) - target) > 0.35) a.currentTime = target;
  } catch {
    /* ignore */
  }
}

/** Cinema: countdown, BGM, ultimi 10s fullscreen + audio sync, autoplay, redirect a /grazie/, copertina. */
/** Data (AAAA-MM-GG) di un istante nel fuso di Roma. */
function romeDateKey(ms: number) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ms));
}

const FILM_PIP_STORAGE = "vcFilmPip";

function readFilmPipSync(): { t: number; playing: boolean } | null {
  try {
    const raw = localStorage.getItem(FILM_PIP_STORAGE);
    if (!raw) return null;
    const j = JSON.parse(raw) as { t?: number; playing?: boolean; at?: number };
    if (j.at && Date.now() - j.at > 120_000) return null;
    return { t: Number(j.t) || 0, playing: Boolean(j.playing) };
  } catch {
    return null;
  }
}

function writeFilmPipSync(v: HTMLVideoElement) {
  try {
    localStorage.setItem(
      FILM_PIP_STORAGE,
      JSON.stringify({ t: v.currentTime, playing: !v.paused, at: Date.now() }),
    );
  } catch {
    /* ignore */
  }
}

export function SerataBoard() {
  const [filmPipMode, setFilmPipMode] = useState(false);
  useEffect(() => {
    try {
      setFilmPipMode(new URLSearchParams(window.location.search).get("filmPip") === "1");
    } catch {
      setFilmPipMode(false);
    }
  }, []);
  const { ready, token } = useAuth();
  const router = useRouter();
  const [stream, setStream] = useState("");
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);
  const [stubTorn, setStubTorn] = useState(false);
  /* sabato a cui si riferisce la matrice letta dal bot (dopo mezzanotte e fino alle 4 è ancora quello di ieri) */
  const [stubSaturday, setStubSaturday] = useState("");
  const [canTear, setCanTear] = useState(false);
  const [canManage, setCanManage] = useState(false);
  const [dryArmed, setDryArmed] = useState(false);
  const [now, setNow] = useState<number | null>(null);
  const [filmPlaying, setFilmPlaying] = useState(false);
  const [showCredits, setShowCredits] = useState(false);
  const [streamErr, setStreamErr] = useState("");
  /** Cinema a tutto schermo (CSS): non dipende dal Fullscreen API / gesto. */
  const [cinemaFs, setCinemaFs] = useState(false);
  /** Utente ha chiuso il cinema: resta il player inline sulla pagina. */
  const [cinemaDismissed, setCinemaDismissed] = useState(false);
  /** Autoplay partito muto: chiedi di attivare l’audio. */
  const [needsUnmute, setNeedsUnmute] = useState(false);
  const [autoStarting, setAutoStarting] = useState(false);
  /** Controlli video: visibili al movimento, poi si nascondono. */
  const [showControls, setShowControls] = useState(true);
  /** Document Picture-in-Picture / popup (finestra custom, non PiP Windows). */
  const [docPipWin, setDocPipWin] = useState<Window | null>(null);
  const [docPipOk, setDocPipOk] = useState(false);
  /** Mini player floating in-page (fallback se popup/Doc PiP bloccati). */
  const [dockPip, setDockPip] = useState(false);
  /** Finestra OS «Vinili Film» (app): niente dock sulla pagina → altrimenti si vedono due player. */
  const [desktopPip, setDesktopPip] = useState(false);
  const desktopPipRef = useRef(false);
  desktopPipRef.current = desktopPip;
  const filmPipModeRef = useRef(false);
  filmPipModeRef.current = filmPipMode;
  /** PiP nativo del browser (schermata grigia): la copriamo con la nostra UI. */
  const [nativePipOn, setNativePipOn] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [videoEl, setVideoEl] = useState<HTMLVideoElement | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  /** Slot layout sulla pagina (aspect-video). */
  const slotRef = useRef<HTMLDivElement>(null);
  /**
   * Host stabile per lo stage: lo spostiamo tra slot e Doc PiP con appendChild.
   * Così React NON rimonta il <video> (prima la finestra PiP restava nera).
   */
  const stageHostRef = useRef<HTMLDivElement | null>(null);
  const playheadRef = useRef(0);
  const wantPlayingRef = useRef(false);
  const startedRef = useRef(false);
  const redirectedRef = useRef(false);
  const fsAskedRef = useRef(false);
  const primedRef = useRef(false);
  const controlsTimerRef = useRef(0);
  const cinemaDismissedRef = useRef(false);
  const cdAudioRef = useRef<HTMLAudioElement | null>(null);
  const cdTriggeredRef = useRef(false);
  const cdStartingRef = useRef(false);
  const cdWarmRef = useRef(false);
  const creditsProbeRef = useRef<CreditsProbe | null>(null);
  /** Scroll Y prima del cinema: in uscita si torna al film, non in cima. */
  const cinemaScrollRef = useRef(0);
  /** Cinema attivo (CSS e/o FS): il tasto FS nativo deve ridurre, non ri-espandere. */
  const cinemaActiveRef = useRef(false);
  /** Ignora fullscreenchange→exitCinema mentre apriamo Document PiP. */
  const ignoreFsExitRef = useRef(false);

  const ensureCountdownAudio = useCallback(() => {
    if (cdAudioRef.current) return cdAudioRef.current;
    try {
      const a = new Audio(COUNTDOWN_MP3);
      a.preload = "auto";
      a.volume = 1;
      a.muted = false;
      a.load();
      cdAudioRef.current = a;
      return a;
    } catch {
      return null;
    }
  }, []);

  /** Sblocca l’autoplay nel gesto utente (click dry-run / tap countdown). */
  const unlockCountdownAudio = useCallback(() => {
    const a = ensureCountdownAudio();
    if (!a) return;
    cdWarmRef.current = true;
    try {
      a.volume = 1;
      const resume = !a.paused && !a.muted;
      if (resume) return;
      a.muted = true;
      const p = a.play();
      if (p && typeof p.then === "function") {
        void p
          .then(() => {
            a.pause();
            try {
              a.currentTime = 0;
            } catch {
              /* ignore */
            }
            a.muted = false;
          })
          .catch(() => {
            a.muted = false;
          });
      } else {
        a.muted = false;
      }
    } catch {
      try {
        a.muted = false;
      } catch {
        /* ignore */
      }
    }
  }, [ensureCountdownAudio]);

  const playCountdownAudio = useCallback(
    (remainingMs: number) => {
      if (cdTriggeredRef.current || cdStartingRef.current) return;
      const a = ensureCountdownAudio();
      if (!a) return;
      cdStartingRef.current = true;
      cdWarmRef.current = true;
      try {
        a.muted = false;
        a.volume = 1;
        if (remainingMs < COUNTDOWN_LEAD_MS - 250) syncCountdownAudioOffset(a, remainingMs);
        else a.currentTime = 0;
      } catch {
        /* ignore */
      }
      const markOk = () => {
        cdTriggeredRef.current = true;
        cdStartingRef.current = false;
      };
      const markFail = () => {
        cdStartingRef.current = false;
      };
      a.addEventListener("playing", markOk, { once: true });
      const p = a.play();
      if (p && typeof p.then === "function") {
        void p.then(markOk).catch(markFail);
      } else {
        markFail();
      }
    },
    [ensureCountdownAudio],
  );
  const clock = now ?? Date.now();
  const title = filmTitle(SERATA_EVENT, clock);
  const poster = filmPoster(SERATA_EVENT, clock);
  const synopsis = filmSynopsis(SERATA_EVENT, clock);
  // serata già iniziata (entro 4 ore): il countdown resta a zero e il film si può avviare
  const liveStart = now == null ? null : liveFilmStartMs(SERATA_EVENT, now);
  const target = liveStart ?? nextFilmAtMs(SERATA_EVENT, clock);
  const leftMs = now == null ? Number.POSITIVE_INFINITY : Math.max(0, target - now);
  const inFinal10 = now != null && leftMs > 0 && leftMs <= FINAL_COUNTDOWN_MS;
  const inCountdownLead = now != null && leftMs > 0 && leftMs <= COUNTDOWN_LEAD_MS;
  const isLive = now != null && leftMs <= 0;
  /* schermo sempre acceso negli ultimi 15 minuti prima del film e durante la proiezione */
  useWakeLock(isLive || filmPlaying || (Number.isFinite(leftMs) && leftMs > 0 && leftMs <= 15 * 60 * 1000));
  const finalSec = Math.max(0, Math.ceil(leftMs / 1000));

  /* PreMiD / Attività Discord */
  const serataPresenceStartedRef = useRef<number | null>(null);
  if ((filmPlaying || isLive) && serataPresenceStartedRef.current == null) {
    serataPresenceStartedRef.current = Date.now();
  }
  if (!filmPlaying && !isLive) serataPresenceStartedRef.current = null;
  useSitePresence(
    {
      details: title ? `Serata film · ${title}` : "Serata film",
      state: filmPlaying
        ? "Guarda il film"
        : isLive
          ? "Serata in corso"
          : inFinal10 || inCountdownLead
            ? "Tra poco il film"
            : "Countdown alla serata",
      image: /^https:\/\//i.test(poster) ? poster : undefined,
      imageText: title || "Serata film",
      startedAt: serataPresenceStartedRef.current ?? undefined,
    },
    filmPlaying || isLive ? 2 : 1,
  );

  useEffect(() => {
    let alive = true;
    let timer = 0;
    const tick = () => {
      if (!alive) return;
      const n = Date.now();
      setNow(n);
      setDryArmed(isSerataDryArmed(n));
      const live = liveFilmStartMs(SERATA_EVENT, n);
      const at = live ?? nextFilmAtMs(SERATA_EVENT, n);
      const left = Math.max(0, at - n);
      // 250ms nel countdown e subito dopo lo zero (auto-start); altrimenti 1s
      const ms = (left > 0 && left <= COUNTDOWN_LEAD_MS) || (live != null && n - live < 3_000) ? 250 : 1_000;
      timer = window.setTimeout(tick, ms);
    };
    tick();
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, []);

  // Audio countdown.mp3 sync col “10…1” (sfCountdownSync3). Play dopo gesto (autoplay policy).
  useEffect(() => {
    const warm = () => {
      if (cdWarmRef.current) return;
      const a = ensureCountdownAudio();
      if (!a) return;
      cdWarmRef.current = true;
      try {
        a.load();
      } catch {
        /* ignore */
      }
      void fetch(COUNTDOWN_MP3, { mode: "cors", cache: "force-cache", credentials: "omit" }).catch(() => {});
    };

    const tick = () => {
      const filmAt = nextFilmAtMs(SERATA_EVENT, Date.now());
      const remaining = filmAt - Date.now();
      if (remaining <= 0) {
        try {
          cdAudioRef.current?.pause();
        } catch {
          /* ignore */
        }
        return;
      }
      if (remaining <= 180_000) warm();
      else ensureCountdownAudio();
      if (remaining <= COUNTDOWN_LEAD_MS) playCountdownAudio(remaining);
    };

    tick();
    const id = window.setInterval(tick, 1_000);
    const fast = window.setInterval(() => {
      if (cdTriggeredRef.current || cdStartingRef.current) return;
      const remaining = nextFilmAtMs(SERATA_EVENT, Date.now()) - Date.now();
      if (remaining <= 0) return;
      if (remaining <= 28_000 && remaining <= COUNTDOWN_LEAD_MS) playCountdownAudio(remaining);
    }, 250);

    return () => {
      window.clearInterval(id);
      window.clearInterval(fast);
    };
  }, [ensureCountdownAudio, playCountdownAudio]);

  // Reset flag quando si è di nuovo lontani dal countdown (non killare unlock muted).
  useEffect(() => {
    if (leftMs > COUNTDOWN_LEAD_MS + 2_000) {
      cdTriggeredRef.current = false;
      cdStartingRef.current = false;
      try {
        const a = cdAudioRef.current;
        if (a && !a.paused && !a.muted) a.pause();
      } catch {
        /* ignore */
      }
    }
    if (isLive || filmPlaying) {
      try {
        cdAudioRef.current?.pause();
      } catch {
        /* ignore */
      }
    }
  }, [leftMs, isLive, filmPlaying]);

  const pullAccess = useCallback(() => {
    if (!token) return Promise.resolve();
    return Promise.all([loadSerataAccess(token), loadSerataFilmAttendance(token)]).then(([r, att]) => {
      if (!r.ok) {
        // In proiezione non spegnere lo stream per un 403/rete momentaneo
        if (startedRef.current) return;
        setErr(r.message);
        setStream("");
        return;
      }
      setErr("");
      setCanManage(Boolean(r.canManage || r.isHighStaff));
      if (att.ok) {
        setStubTorn(Boolean(att.data.stubTorn || att.data.willAttend));
        setCanTear(Boolean(att.data.editable));
        setStubSaturday(String((att.data as { saturdayKey?: string | null }).saturdayKey || ""));
      }
      const next = filmStreamPlaybackUrl(String(r.filmStreamUrl || "").trim());
      if (!next) return;
      setStream((prev) => {
        // Ogni access firma un token nuovo: rimontare <video> (key/src) esce dal fullscreen e blocca.
        if (startedRef.current && prev) return prev;
        return next;
      });
    });
  }, [token]);

  const startDryRun = useCallback(
    (seconds = 20) => {
      startedRef.current = false;
      primedRef.current = false;
      fsAskedRef.current = false;
      cdTriggeredRef.current = false;
      cdStartingRef.current = false;
      redirectedRef.current = false;
      cinemaDismissedRef.current = false;
      setFilmPlaying(false);
      setCinemaFs(false);
      setCinemaDismissed(false);
      setNeedsUnmute(false);
      setAutoStarting(false);
      setShowCredits(false);
      applyCinemaChrome(false);
      /* Stesso gesto del click: sblocca l’mp3 (senza, Chrome blocca i beep a T−10). */
      unlockCountdownAudio();
      armSerataDryStart(seconds);
      setDryArmed(true);
      setNow(Date.now());
    },
    [unlockCountdownAudio],
  );

  const stopDryRun = useCallback(() => {
    clearSerataDryStart();
    setDryArmed(false);
    startedRef.current = false;
    primedRef.current = false;
    fsAskedRef.current = false;
    cdTriggeredRef.current = false;
    cdStartingRef.current = false;
    cinemaDismissedRef.current = false;
    setFilmPlaying(false);
    setCinemaFs(false);
    setCinemaDismissed(false);
    setNeedsUnmute(false);
    setAutoStarting(false);
    applyCinemaChrome(false);
    exitFs();
    try {
      cdAudioRef.current?.pause();
    } catch {
      /* ignore */
    }
    setNow(Date.now());
  }, []);

  useEffect(() => {
    if (!ready || !token) {
      setStream("");
      return;
    }
    let alive = true;
    setLoading(true);
    setErr("");
    void pullAccess().finally(() => {
      if (alive) setLoading(false);
    });
    return () => {
      alive = false;
    };
  }, [ready, token, pullAccess]);

  // Niente poll mentre il film gira: focus/visibility + URL firmato = kill playback
  useLiveRefresh(pullAccess, {
    intervalMs: 120_000,
    enabled: ready && Boolean(token) && !filmPlaying,
    boot: false,
    topics: ["serata"],
  });

  const goThanks = useCallback(() => {
    if (redirectedRef.current) return;
    redirectedRef.current = true;
    /* fine dry-run: non restare “live” per 4 ore in sessionStorage */
    if (isSerataDryArmed()) {
      clearSerataDryStart();
      setDryArmed(false);
    }
    cinemaDismissedRef.current = false;
    setCinemaFs(false);
    setCinemaDismissed(false);
    applyCinemaChrome(false);
    exitFs();
    router.push(page("/seratafilm/?t=grazie"));
  }, [router]);

  const enterCinema = useCallback((opts?: { browserFs?: boolean; force?: boolean }) => {
    /* Finestra OS PiP: riempie già il riquadro; niente FS HTML né fullscreen sulla main. */
    if (filmPipModeRef.current || isFilmPipPage()) {
      cinemaActiveRef.current = true;
      setCinemaFs(true);
      return;
    }
    /* Dopo Esc non riaprire a ogni click / retry autoplay. */
    if (cinemaDismissedRef.current && !opts?.force) return;
    try {
      cinemaScrollRef.current = window.scrollY;
    } catch {
      cinemaScrollRef.current = 0;
    }
    cinemaDismissedRef.current = false;
    cinemaActiveRef.current = true;
    setCinemaDismissed(false);
    setCinemaFs(true);
    applyCinemaChrome(true);
    if (opts?.browserFs !== false) {
      requestFs(stageRef.current);
      requestVideoFs(videoRef.current);
    }
  }, []);

  /**
   * Esc / esci FS nativo: togli cinema, stream resta in play.
   * Riporta lo scroll all’altezza del player (prima restava in cima pagina).
   */
  const exitCinema = useCallback(() => {
    cinemaDismissedRef.current = true;
    cinemaActiveRef.current = false;
    setCinemaDismissed(true);
    setCinemaFs(false);
    applyCinemaChrome(false);
    exitFs();
    try {
      const anyV = videoRef.current as (HTMLVideoElement & { webkitExitFullscreen?: () => void }) | null;
      anyV?.webkitExitFullscreen?.();
    } catch {
      /* ignore */
    }
    const y = cinemaScrollRef.current;
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        const el = stageRef.current;
        if (el) {
          try {
            el.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" as ScrollBehavior });
            return;
          } catch {
            /* fall through */
          }
        }
        try {
          window.scrollTo(0, y);
        } catch {
          /* ignore */
        }
      });
    });
  }, []);

  const unmuteFilm = useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    try {
      v.muted = false;
      const p = v.play();
      if (p && typeof p.then === "function") void p.catch(() => {});
    } catch {
      /* ignore */
    }
    setNeedsUnmute(false);
  }, []);

  const startFilm = useCallback(async (fromUser = false) => {
    const v = videoRef.current;
    if (!v || !stream) return false;
    /* già in play */
    if (!v.paused && v.readyState >= 2) {
      startedRef.current = true;
      setFilmPlaying(true);
      setStreamErr("");
      setAutoStarting(false);
      if (fromUser) enterCinema({ browserFs: true, force: true });
      else enterCinema({ browserFs: false });
      return true;
    }
    /* stato bloccato: started senza frame → sblocca i retry */
    if (startedRef.current && (v.paused || v.readyState < 2)) {
      startedRef.current = false;
    }
    if (startedRef.current) return false;

    /* Autoplay: cinema CSS sì; tap utente forza FS anche dopo Esc. */
    enterCinema({ browserFs: fromUser, force: fromUser });
    setStreamErr("");
    if (!fromUser) setAutoStarting(true);

    const markPlaying = (stillMuted: boolean) => {
      startedRef.current = true;
      setFilmPlaying(true);
      setStreamErr("");
      setAutoStarting(false);
      setNeedsUnmute(stillMuted);
      setShowControls(true);
      enterCinema({ browserFs: fromUser, force: fromUser });
    };

    const tryPlay = async (muted: boolean) => {
      v.defaultMuted = muted;
      v.muted = muted;
      await v.play();
      let stillMuted = muted;
      if (muted) {
        try {
          v.muted = false;
          stillMuted = Boolean(v.muted);
        } catch {
          stillMuted = true;
        }
      }
      markPlaying(stillMuted);
      return true;
    };

    /* Gesto utente: attesa breve; auto: muted subito, senza bloccare sullo ready lungo. */
    const waitMs = fromUser ? 1_200 : 1_800;
    let ready = await waitVideoReady(v, waitMs);
    if (startedRef.current) {
      setAutoStarting(false);
      return true;
    }
    if (!ready && v.readyState < 2) {
      try {
        v.load();
      } catch {
        /* ignore */
      }
      ready = await waitVideoReady(v, waitMs);
      if (startedRef.current) {
        setAutoStarting(false);
        return true;
      }
    }

    /* Già in play muted dal prime countdown → basta unmute. */
    if (!v.paused && v.readyState >= 2) {
      let stillMuted = false;
      try {
        v.muted = false;
        stillMuted = Boolean(v.muted);
      } catch {
        stillMuted = true;
      }
      markPlaying(stillMuted);
      return true;
    }

    if (fromUser) {
      try {
        return await tryPlay(false);
      } catch {
        try {
          return await tryPlay(true);
        } catch {
          setAutoStarting(false);
          setStreamErr("Il film non parte: riprova o ricarica la pagina.");
          return false;
        }
      }
    }

    /* Auto: muted prima (policy browser), poi audio. Se resta muto → chip Attiva audio. */
    try {
      return await tryPlay(true);
    } catch {
      try {
        return await tryPlay(false);
      } catch {
        setAutoStarting(false);
        return false;
      }
    }
  }, [stream, enterCinema]);

  /* Ultimi 10s: cinema CSS + prime muted sotto la copertina (sblocca autoplay a T=0). */
  useEffect(() => {
    if (!stream || !token) return;
    if (filmPipMode) return;
    if (leftMs > FINAL_COUNTDOWN_MS) {
      fsAskedRef.current = false;
      primedRef.current = false;
      return;
    }
    if (inFinal10) {
      enterCinema({ browserFs: true, force: true });
      if (!fsAskedRef.current) {
        fsAskedRef.current = true;
        requestFs(stageRef.current);
      }
      const v = videoRef.current;
      if (v && !primedRef.current && !startedRef.current) {
        primedRef.current = true;
        void (async () => {
          try {
            v.defaultMuted = true;
            v.muted = true;
            await waitVideoReady(v, 6_000);
            if (startedRef.current) return;
            await v.play();
            v.pause();
            try {
              v.currentTime = 0;
            } catch {
              /* ignore */
            }
            /* Play+pause muted sblocca l’autoplay a T=0 senza consumare i primi secondi. */
          } catch {
            primedRef.current = false;
          }
        })();
      }
    }
  }, [inFinal10, leftMs, stream, token, enterCinema, filmPipMode]);

  /* A serata live: avvio subito e riprova finché non parte (autoplay / stream lento). */
  useEffect(() => {
    if (filmPipMode) return;
    if (!stream || !token || !isLive || filmPlaying || startedRef.current || cinemaDismissed) return;
    let alive = true;
    let n = 0;
    setAutoStarting(true);
    const attempt = async () => {
      if (!alive || startedRef.current) return;
      const ok = await startFilm(false);
      if (ok || !alive || startedRef.current) return;
      n += 1;
      if (n >= 12) {
        setAutoStarting(false);
        return;
      }
      timer = window.setTimeout(() => {
        void attempt();
      }, Math.min(2_000, 280 + n * 220));
    };
    let timer = window.setTimeout(() => {
      void attempt();
    }, 40);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [isLive, stream, token, startFilm, filmPlaying, cinemaDismissed, filmPipMode]);

  /* Tap in countdown: Fullscreen + sblocca/riprova audio beep (gesto obbligatorio). */
  useEffect(() => {
    if (filmPipMode || cinemaDismissed) return;
    if (!inCountdownLead && !inFinal10 && !(isLive && !filmPlaying)) return;
    const arm = () => {
      if (cinemaDismissedRef.current) return;
      unlockCountdownAudio();
      const remaining = nextFilmAtMs(SERATA_EVENT, Date.now()) - Date.now();
      if (remaining > 0 && remaining <= COUNTDOWN_LEAD_MS) playCountdownAudio(remaining);
      enterCinema({ browserFs: true });
      requestFs(stageRef.current);
    };
    window.addEventListener("pointerdown", arm, { capture: true });
    return () => window.removeEventListener("pointerdown", arm, { capture: true });
  }, [
    inCountdownLead,
    inFinal10,
    isLive,
    filmPlaying,
    enterCinema,
    cinemaDismissed,
    filmPipMode,
    unlockCountdownAudio,
    playCountdownAudio,
  ]);

  useEffect(() => {
    if (cinemaDismissed) return;
    if (!cinemaFs && !inFinal10 && !(isLive && filmPlaying)) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [cinemaFs, inFinal10, isLive, filmPlaying, cinemaDismissed]);

  /* Esc = unica uscita. F11: in app lo gestisce SOLO il bridge Tauri (un toggle).
     Qui un secondo `desktopSetFullscreen(null)` + requestFs annullava F11 (doppio toggle). */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (cinemaFs || (isLive && filmPlaying && !cinemaDismissed) || inFinal10) {
          e.preventDefault();
          e.stopPropagation();
          exitCinema();
        }
        return;
      }
      if (e.key === "F11") {
        if (isDesktopApp()) {
          /* Bridge: preventDefault + schermo_intero. Niente invoke / HTML FS qui. */
          e.preventDefault();
          if (cinemaFs || filmPlaying || inFinal10) applyCinemaChrome(true);
          return;
        }
        e.preventDefault();
        const el = stageRef.current;
        if (!document.fullscreenElement && el) requestFs(el);
        if (cinemaFs || filmPlaying || inFinal10) applyCinemaChrome(true);
      }
    };
    const onFs = () => {
      const fsEl = document.fullscreenElement;
      const video = videoRef.current;
      const stage = stageRef.current;

      /* Tasto FS nativo sul video mentre siamo già in cinema (CSS o stage FS):
         dopo il countdown il player è già “pieno schermo” senza document FS,
         quindi il controllo prova a ENTRARE in FS — va trattato come riduci. */
      if (fsEl && video && fsEl === video) {
        if (cinemaActiveRef.current && !cinemaDismissedRef.current) {
          void document.exitFullscreen?.().catch(() => {});
          exitCinema();
          return;
        }
        /* Player inline (dopo aver ridotto): FS nativo = rientra in cinema. */
        try {
          cinemaScrollRef.current = window.scrollY;
        } catch {
          /* ignore */
        }
        cinemaDismissedRef.current = false;
        cinemaActiveRef.current = true;
        setCinemaDismissed(false);
        setCinemaFs(true);
        applyCinemaChrome(true);
        return;
      }

      if (fsEl && stage && fsEl === stage) {
        cinemaDismissedRef.current = false;
        cinemaActiveRef.current = true;
        setCinemaDismissed(false);
        setCinemaFs(true);
        applyCinemaChrome(true);
        return;
      }

      /* Uscita da document FS (stage o video): riduci.
         NON se stiamo aprendo Document PiP (altrimenti il film “rimpicciolisce” e il PiP muore). */
      if (!fsEl && cinemaActiveRef.current && !cinemaDismissedRef.current) {
        if (ignoreFsExitRef.current || getDocPipApi()?.window) return;
        exitCinema();
      }
    };
    window.addEventListener("keydown", onKey, true);
    document.addEventListener("fullscreenchange", onFs);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      document.removeEventListener("fullscreenchange", onFs);
    };
  }, [cinemaFs, isLive, filmPlaying, cinemaDismissed, inFinal10, exitCinema]);

  /* Controlli custom: mostra al movimento, nascondi dopo 2.5s. */
  useEffect(() => {
    if (!filmPlaying || inFinal10) {
      setShowControls(true);
      return;
    }
    const bump = () => {
      setShowControls(true);
      window.clearTimeout(controlsTimerRef.current);
      controlsTimerRef.current = window.setTimeout(() => setShowControls(false), 2_500);
    };
    bump();
    const el = stageRef.current;
    el?.addEventListener("pointermove", bump);
    el?.addEventListener("pointerdown", bump);
    return () => {
      window.clearTimeout(controlsTimerRef.current);
      el?.removeEventListener("pointermove", bump);
      el?.removeEventListener("pointerdown", bump);
    };
  }, [filmPlaying, inFinal10]);

  const toggleCinema = useCallback(() => {
    /* Dock / mini in-page: «ingrandisci» = esci dal riquadro e torna a schermo intero. */
    if (dockPip) {
      setDockPip(false);
      enterCinema({ browserFs: true, force: true });
      return;
    }
    /* PiP OS aperto dalla main: riporta il film qui a tutto schermo. */
    if (desktopPip) {
      desktopCloseFilmPip();
      setDesktopPip(false);
      enterCinema({ browserFs: true, force: true });
      return;
    }
    if (cinemaActiveRef.current && !cinemaDismissedRef.current) exitCinema();
    else enterCinema({ browserFs: true, force: true });
  }, [dockPip, desktopPip, enterCinema, exitCinema]);

  useEffect(() => {
    setDocPipOk(
      Boolean(getDocPipApi()) ||
        (typeof document !== "undefined" && Boolean(document.pictureInPictureEnabled)) ||
        isDesktopApp(),
    );
  }, []);

  useEffect(() => {
    const v = videoEl;
    if (!v) return;
    const sync = () => setNativePipOn(document.pictureInPictureElement === v);
    sync();
    v.addEventListener("enterpictureinpicture", sync);
    v.addEventListener("leavepictureinpicture", sync);
    return () => {
      v.removeEventListener("enterpictureinpicture", sync);
      v.removeEventListener("leavepictureinpicture", sync);
    };
  }, [videoEl]);

  const closeDocPip = useCallback(() => {
    const wasDesktopPip = desktopPipRef.current;
    const wasDock = dockPip;
    const hadDoc = Boolean(docPipWin);
    if (!wasDesktopPip && !wasDock && !hadDoc) return;

    const sync = readFilmPipSync();
    if (sync && Number.isFinite(sync.t) && sync.t > 0.25) {
      playheadRef.current = sync.t;
      wantPlayingRef.current = sync.playing || wasDesktopPip;
    } else {
      const cur = videoRef.current;
      if (cur && Number.isFinite(cur.currentTime) && cur.currentTime > 0.25) {
        playheadRef.current = cur.currentTime;
      }
      if (wasDesktopPip) wantPlayingRef.current = true;
    }
    try {
      docPipWin?.close();
    } catch {
      /* ignore */
    }
    try {
      getDocPipApi()?.window?.close();
    } catch {
      /* ignore */
    }
    if (wasDesktopPip) desktopCloseFilmPip();
    setDocPipWin(null);
    setDockPip(false);
    setDesktopPip(false);

    /* Video resta montato nello slot: seek + play + cinema (anche dopo X sul PiP). */
    if (wasDesktopPip) {
      const ripristina = (tentativo: number) => {
        const v = videoRef.current;
        if (!v) {
          if (tentativo < 10) window.setTimeout(() => ripristina(tentativo + 1), 80);
          return;
        }
        try {
          if (playheadRef.current > 0.4) v.currentTime = playheadRef.current;
        } catch {
          /* ignore */
        }
        try {
          v.muted = false;
        } catch {
          /* ignore */
        }
        wantPlayingRef.current = true;
        startedRef.current = true;
        setFilmPlaying(true);
        setNeedsUnmute(false);
        setShowControls(true);
        void v.play().catch(() => {});
        enterCinema({ browserFs: true, force: true });
      };
      window.setTimeout(() => ripristina(0), 40);
    }
  }, [docPipWin, dockPip, enterCinema]);

  /* X / chiusura OS del PiP: riprendi il film. Poll solo DOPO aver visto il PiP aperto
     (altrimenti, mentre nasce in background, !open → closeDocPip → di nuovo fullscreen). */
  useEffect(() => {
    if (!desktopPip || filmPipMode) return;
    let seenOpen = false;
    let alive = true;
    const onClosed = () => {
      if (seenOpen) closeDocPip();
    };
    window.addEventListener("vc-film-pip-closed", onClosed);
    const poll = window.setInterval(() => {
      void desktopFilmPipOpen().then((open) => {
        if (!alive || !desktopPipRef.current) return;
        if (open) {
          seenOpen = true;
          return;
        }
        if (seenOpen) closeDocPip();
      });
    }, 900);
    return () => {
      alive = false;
      window.removeEventListener("vc-film-pip-closed", onClosed);
      window.clearInterval(poll);
    };
  }, [desktopPip, filmPipMode, closeDocPip]);

  /** pointerdown sul tasto PiP: esci FS HTML senza exitCinema. */
  const onPipArm = useCallback(() => {
    if (!document.fullscreenElement) return;
    ignoreFsExitRef.current = true;
    void document
      .exitFullscreen()
      .catch(() => {})
      .finally(() => {
        window.setTimeout(() => {
          ignoreFsExitRef.current = false;
        }, 600);
      });
  }, []);

  /** App PC: una sola finestra OS «Vinili Film» (niente secondo dock sulla pagina). */
  const onDesktopFilmPip = useCallback(async () => {
    if (!desktopHasFilmPip()) return false;
    const v = videoRef.current;
    const u = new URL(window.location.href);
    u.searchParams.set("filmPip", "1");
    /* subito: pausa main + overlay (anche se l’OS window arriva un attimo dopo) */
    if (v) writeFilmPipSync(v);
    wantPlayingRef.current = false;
    if (v) {
      try {
        v.pause();
        v.muted = true;
        const anyV = v as HTMLVideoElement & { webkitExitFullscreen?: () => void };
        anyV.webkitExitFullscreen?.();
      } catch {
        /* ignore */
      }
    }
    setDockPip(false);
    setDesktopPip(true);
    ignoreFsExitRef.current = true;
    /* Esci dal cinema come Esc: la main deve ridursi da sola (prima restava fullscreen sotto al PiP). */
    exitCinema();
    desktopSetFullscreen(false);
    desktopSetCinemaKiosk(false);
    setShowControls(true);

    const ok = await desktopOpenFilmPip(u.toString());
    if (!ok) {
      /* orphan / deadlock raro: chiudi eventuali finestre nate dopo un false */
      desktopCloseFilmPip();
      setDesktopPip(false);
      window.setTimeout(() => {
        ignoreFsExitRef.current = false;
      }, 600);
      return false;
    }
    /* Forza piccolo subito (stato GRANDE poteva essere rimasto true dalla sessione prima). */
    void desktopSetFilmPipSize(false);
    const ripetiExit = () => {
      exitFs();
      applyCinemaChrome(false);
      desktopSetFullscreen(false);
      desktopSetCinemaKiosk(false);
      try {
        const anyV = videoRef.current as (HTMLVideoElement & { webkitExitFullscreen?: () => void }) | null;
        anyV?.webkitExitFullscreen?.();
      } catch {
        /* ignore */
      }
    };
    window.setTimeout(ripetiExit, 200);
    window.setTimeout(() => {
      ignoreFsExitRef.current = false;
      ripetiExit();
    }, 700);
    return true;
  }, [exitCinema]);

  /** Fallback browser: film in un riquadro fisso in basso a destra (stessa tab). */
  const onDockPip = useCallback(() => {
    const cur = videoRef.current;
    if (cur && Number.isFinite(cur.currentTime)) {
      playheadRef.current = cur.currentTime;
      wantPlayingRef.current = !cur.paused;
    }
    ignoreFsExitRef.current = true;
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    }
    cinemaActiveRef.current = false;
    setCinemaFs(false);
    applyCinemaChrome(false);
    setCinemaDismissed(true);
    cinemaDismissedRef.current = true;
    setDesktopPip(false);
    setDockPip(true);
    setShowControls(true);
    window.setTimeout(() => {
      ignoreFsExitRef.current = false;
    }, 600);
  }, []);

  const ensureStageHost = useCallback(() => {
    if (typeof document === "undefined") return null;
    if (!stageHostRef.current) {
      const host = document.createElement("div");
      host.setAttribute("data-vc-film-host", "");
      /* NON display:contents: altrimenti absolute/fixed del stage spariscono dalla pagina. */
      host.style.cssText = "position:absolute;inset:0;width:100%;height:100%;";
      stageHostRef.current = host;
    }
    return stageHostRef.current;
  }, []);

  /** Doc PiP oppure popup compatto — stesso host, niente PiP Windows. */
  const onDocPipOpened = useCallback(
    (w: Window) => {
      const cur = videoRef.current;
      if (cur && Number.isFinite(cur.currentTime)) {
        playheadRef.current = cur.currentTime;
        wantPlayingRef.current = !cur.paused;
      }
      try {
        copyStylesToDocPip(w);
        injectFilmDocPipCss(w);
        w.document.title = title ? `Vinili Film · ${title}` : "Vinili Film";
        w.document.documentElement.dataset.vcFilmDocPip = "1";
      } catch (err) {
        console.warn("[serata] float styles:", err);
      }
      const clear = () => setDocPipWin(null);
      w.addEventListener("pagehide", clear, { once: true });
      w.addEventListener("unload", clear, { once: true });
      setDocPipWin(w);
      setDocPipOk(true);
      setShowControls(true);

      /* Esci dal FS HTML senza chiudere il cinema CSS (altrimenti “no window” / exitCinema). */
      if (document.fullscreenElement) {
        ignoreFsExitRef.current = true;
        void document
          .exitFullscreen()
          .catch(() => {})
          .finally(() => {
            window.setTimeout(() => {
              ignoreFsExitRef.current = false;
            }, 500);
          });
      }
    },
    [title],
  );

  useEffect(() => {
    return () => {
      applyCinemaChrome(false);
      window.clearTimeout(controlsTimerRef.current);
      try {
        getDocPipApi()?.window?.close();
      } catch {
        /* ignore */
      }
    };
  }, []);

  /* Detector titoli di coda: campiona frame; seek indietro spegne il bottone. */
  useEffect(() => {
    if (!CREDITS_SKIP.enabled || !filmPlaying) {
      if (!filmPlaying) {
        setShowCredits(false);
        creditsProbeRef.current = null;
      }
      return;
    }
    if (!creditsProbeRef.current) {
      creditsProbeRef.current = createCreditsProbe(DEFAULT_CREDITS_DETECT);
    }
    const probe = creditsProbeRef.current;
    if (!probe) return;

    let alive = true;
    const sample = () => {
      if (!alive) return;
      const v = videoRef.current;
      if (!v || v.ended) return;
      const dur = Number(v.duration);
      const t = Number(v.currentTime);
      const fallback =
        Number.isFinite(dur) &&
        Number.isFinite(t) &&
        dur > 30 &&
        t + 0.2 >= Math.max(0, dur - CREDITS_SKIP.fromEndSeconds);
      const hit = probeCreditsOnVideo(v, probe, DEFAULT_CREDITS_DETECT, { forceFallback: fallback });
      setShowCredits(Boolean(hit));
      if (Number.isFinite(dur) && dur > 0 && t >= dur - 0.4) {
        goThanks();
      }
    };
    const tick = () => {
      if (!alive) return;
      sample();
      timer = window.setTimeout(tick, DEFAULT_CREDITS_DETECT.sampleEveryMs);
    };
    let timer = window.setTimeout(tick, 400);
    const onSeeked = () => {
      /* Seek fuori coda → spegni; in coda → ri-campiona (anche dopo scrub). */
      const v = videoRef.current;
      if (!v) return;
      const dur = Number(v.duration);
      const t = Number(v.currentTime);
      const earliest = creditsDetectEarliestSeconds(dur, DEFAULT_CREDITS_DETECT);
      const inWindow = Number.isFinite(dur) && Number.isFinite(t) && t >= earliest - 0.5;
      const stillFallback =
        Number.isFinite(dur) &&
        Number.isFinite(t) &&
        dur > 30 &&
        t + 0.2 >= Math.max(0, dur - CREDITS_SKIP.fromEndSeconds);
      if (!inWindow && !stillFallback) {
        resetCreditsProbe(probe);
        setShowCredits(false);
        return;
      }
      if (!stillFallback) resetCreditsProbe(probe);
      sample();
    };
    const vEl = videoRef.current;
    vEl?.addEventListener("seeked", onSeeked);
    return () => {
      alive = false;
      window.clearTimeout(timer);
      vEl?.removeEventListener("seeked", onSeeked);
    };
  }, [filmPlaying, goThanks, videoEl]);

  const onTimeUpdate = () => {
    const v = videoRef.current;
    if (!v) return;
    const t = Number(v.currentTime);
    if (Number.isFinite(t) && t > 0) playheadRef.current = t;
    wantPlayingRef.current = !v.paused;
    /* PiP OS: aggiorna sync così «Riporta qui» riprende dal punto giusto. */
    if (filmPipModeRef.current) writeFilmPipSync(v);
    const dur = Number(v.duration);
    if (Number.isFinite(dur) && dur > 0 && t >= dur - 0.4) {
      goThanks();
    }
  };

  const restorePlayhead = useCallback((v: HTMLVideoElement | null) => {
    if (!v) return;
    const t = playheadRef.current;
    const apply = () => {
      try {
        if (t > 0.4 && Math.abs((Number(v.currentTime) || 0) - t) > 0.35) {
          v.currentTime = t;
        }
      } catch {
        /* ignore */
      }
      /* Con PiP OS il main resta in pausa: non far ripartire il secondo player. */
      if (wantPlayingRef.current && v.paused && !desktopPipRef.current && !filmPipModeRef.current) {
        void v.play().catch(() => {});
      }
    };
    if (v.readyState >= 2) apply();
    else {
      v.addEventListener("loadeddata", apply, { once: true });
      v.addEventListener("canplay", apply, { once: true });
      window.setTimeout(apply, 80);
      window.setTimeout(apply, 250);
    }
  }, []);

  const showPlayer = Boolean(stream && token && !err);
  const coverVisible = showPlayer && !filmPlaying;
  const muteSiteBgm = filmPlaying || isLive || inCountdownLead || inFinal10;

  /* Usa musica globale (sito / evento SW): silenziala solo in countdown o durante il film. */
  useEffect(() => {
    setSerataMuteBgm(muteSiteBgm);
    return () => setSerataMuteBgm(false);
  }, [muteSiteBgm]);

  const stageCinema =
    filmPipMode ||
    (!cinemaDismissed && (cinemaFs || inFinal10 || (isLive && filmPlaying)) && !dockPip && !desktopPip);
  const inDocPip = Boolean(docPipWin && !docPipWin.closed);
  const pipOut = inDocPip || dockPip || desktopPip;
  /* Cinema / Doc PiP / dock: video a tutto il riquadro. Desktop OS: stage resta nello slot (coperta). */
  const stageFull = stageCinema || inDocPip || dockPip || filmPipMode;

  /* Mini player fuori: nascondi footer/hero «index» sotto (tagline tagliata). */
  useEffect(() => {
    if (filmPipMode) return;
    const root = document.documentElement;
    if (pipOut) root.dataset.vcSerataPip = "1";
    else delete root.dataset.vcSerataPip;
    return () => {
      delete root.dataset.vcSerataPip;
    };
  }, [pipOut, filmPipMode]);

  const [pipGrande, setPipGrande] = useState(false);
  useEffect(() => {
    if (!filmPipMode) return;
    let alive = true;
    /* Solo sync UI: NON forzare piccolo qui (faceva flash→ritorno dopo ogni ingrandisci). */
    const pull = () => {
      void desktopFilmPipIsLarge().then((v) => {
        if (alive) setPipGrande(Boolean(v));
      });
    };
    pull();
    const sync = window.setInterval(pull, 1500);
    return () => {
      alive = false;
      window.clearInterval(sync);
    };
  }, [filmPipMode]);

  const toggleFilmPipSize = useCallback(() => {
    const next = !pipGrande;
    void desktopSetFilmPipSize(next).then(async (ok) => {
      if (ok === true) {
        setPipGrande(Boolean(await desktopFilmPipIsLarge()));
        return;
      }
      const now = await desktopToggleFilmPipSize();
      setPipGrande(Boolean(now));
    });
  }, [pipGrande]);

  /* PiP desktop: seek iniziale + resync se la finestra viene riaperta senza reload. */
  useEffect(() => {
    if (!filmPipMode || !videoEl) return;
    let done = false;
    const applySync = (force: boolean) => {
      if (done && !force) return;
      done = true;
      const sync = readFilmPipSync();
      if (sync && Number.isFinite(sync.t) && sync.t > 0.25) {
        try {
          if (force || Math.abs((Number(videoEl.currentTime) || 0) - sync.t) > 0.8) {
            videoEl.currentTime = sync.t;
          }
        } catch {
          /* ignore */
        }
      }
      try {
        videoEl.muted = false;
        void videoEl.play().catch(() => {});
      } catch {
        /* ignore */
      }
    };
    const boot = () => applySync(false);
    if (videoEl.readyState >= 1) boot();
    else {
      videoEl.addEventListener("loadedmetadata", boot, { once: true });
      videoEl.addEventListener("canplay", boot, { once: true });
    }
    const t = window.setTimeout(boot, 400);
    const onResync = () => applySync(true);
    window.addEventListener("vc-film-pip-resync", onResync);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("vc-film-pip-resync", onResync);
      videoEl.removeEventListener("loadedmetadata", boot);
      videoEl.removeEventListener("canplay", boot);
    };
  }, [filmPipMode, videoEl]);

  /* Host sempre agganciato allo slot (visibile); in Doc PiP lo spostiamo nella finestrella. */
  useLayoutEffect(() => {
    const host = ensureStageHost();
    if (!host) return;
    if (inDocPip && docPipWin && !docPipWin.closed && docPipWin.document?.body) {
      host.style.cssText = "position:absolute;inset:0;width:100%;height:100%;";
      try {
        docPipWin.document.body.appendChild(host);
      } catch (err) {
        console.warn("[serata] append host→PiP:", err);
      }
      return;
    }
    host.style.cssText = "position:absolute;inset:0;width:100%;height:100%;";
    if (slotRef.current && host.parentElement !== slotRef.current) {
      try {
        slotRef.current.appendChild(host);
      } catch {
        /* ignore */
      }
    }
  }, [docPipWin, ensureStageHost, inDocPip, showPlayer]);

  /*
   * Stage sempre portaled nello stesso host DOM (slot ↔ Doc PiP).
   * Niente remount al reduce/FS; Doc PiP sposta solo l’host.
   */
  const stageNode = showPlayer ? (
            <div
              ref={stageRef}
              data-vc-film-stage=""
              className={cn(
                "overflow-hidden rounded-none bg-black",
                inDocPip
                  ? "fixed inset-0 z-[1] size-full ring-0"
                  : dockPip && !desktopPip
                    ? "fixed bottom-4 right-4 z-[300] aspect-video w-[min(22rem,calc(100vw-1.5rem))] shadow-[0_24px_80px_-20px_rgba(0,0,0,0.85)] ring-1 ring-sand/25 sm:bottom-5 sm:right-5"
                    : stageCinema
                      ? "fixed inset-0 z-[200] h-[100dvh] w-[100vw] ring-0"
                      : "absolute inset-0 ring-1 ring-sand/20",
              )}
              style={stageFull || filmPipMode ? { borderRadius: 0 } : undefined}
            >
              <video
                ref={(el) => {
                  videoRef.current = el;
                  setVideoEl(el);
                  if (el && playheadRef.current > 0.4) restorePlayhead(el);
                }}
                className={cn(
                  "vc-film-video bg-black",
                  filmPipMode || stageFull
                    ? "absolute inset-0 size-full object-cover"
                    : "size-full object-contain",
                )}
                style={stageFull || filmPipMode ? { borderRadius: 0, transform: "none" } : undefined}
                playsInline
                /* Blocca il PiP Windows nativo: Discord lo cattura male (“Immagine nell'immagine”). */
                disablePictureInPicture
                crossOrigin="anonymous"
                muted={isLive && !filmPlaying}
                autoPlay={isLive && !filmPlaying && !cinemaDismissed}
                preload="auto"
                poster={poster}
                src={stream || undefined}
                controls={false}
                onClick={() => {
                  if (!filmPlaying || inFinal10) return;
                  const v = videoRef.current;
                  if (!v) return;
                  if (v.paused) void v.play().catch(() => {});
                  else v.pause();
                  setShowControls(true);
                  /* Nel PiP OS non entrare in FS HTML (lascerebbe il main a tutto schermo). */
                  if (filmPipModeRef.current) return;
                  if (!document.fullscreenElement && !cinemaDismissedRef.current) {
                    requestFs(stageRef.current);
                  }
                }}
                onPlay={() => {
                  if (inFinal10 && !startedRef.current) return;
                  startedRef.current = true;
                  setFilmPlaying(true);
                  setStreamErr("");
                  setAutoStarting(false);
                  const v = videoRef.current;
                  if (v?.muted) setNeedsUnmute(true);
                }}
                onVolumeChange={() => {
                  const v = videoRef.current;
                  if (v && !v.muted && v.volume > 0) setNeedsUnmute(false);
                }}
                onError={() => {
                  if (startedRef.current && filmPlaying) return;
                  startedRef.current = false;
                  setFilmPlaying(false);
                  setAutoStarting(false);
                  setStreamErr("Stream non raggiungibile. Tocca per riprovare.");
                  try {
                    videoRef.current?.load();
                  } catch {
                    /* ignore */
                  }
                }}
                onEnded={goThanks}
                onTimeUpdate={onTimeUpdate}
              />

              {(filmPipMode || (filmPlaying && !inFinal10 && !coverVisible)) ? (
                <FilmPlayerBar
                  video={videoEl}
                  visible={showControls}
                  cinema={filmPipMode ? pipGrande : stageCinema && !pipOut}
                  lightsaber={Boolean(now != null && isSerataSwScheduleLive(now) && !isSerataXmasScheduleLive(now))}
                  title={title}
                  onToggleCinema={filmPipMode ? toggleFilmPipSize : toggleCinema}
                  onPipArm={filmPipMode ? undefined : onPipArm}
                  onDesktopFilmPip={filmPipMode ? undefined : onDesktopFilmPip}
                  onDocPipOpened={filmPipMode ? undefined : onDocPipOpened}
                  onDockPip={filmPipMode ? undefined : onDockPip}
                  onDocPipClose={filmPipMode ? undefined : closeDocPip}
                  pipActive={filmPipMode ? false : pipOut}
                />
              ) : null}

              {filmPipMode ? <FilmPipChrome title={title || undefined} visible={showControls} /> : null}

              {inFinal10 ? (
                <div
                  className="absolute inset-0 z-30 flex items-center justify-center bg-ink/95"
                  aria-live="assertive"
                  onClick={() => enterCinema({ browserFs: true, force: true })}
                >
                  <p className="font-display text-[min(40vw,12rem)] font-semibold leading-none text-sand tabular-nums drop-shadow-[0_0_40px_rgba(226, 85, 255,0.45)]">
                    {finalSec}
                  </p>
                </div>
              ) : null}

              {coverVisible && !inFinal10 ? (
                <div
                  className={cn(
                    "absolute inset-0 z-10 flex flex-col items-center justify-center overflow-hidden",
                    isLive ? "cursor-pointer" : "cursor-default",
                  )}
                  role={isLive ? "button" : undefined}
                  tabIndex={isLive ? 0 : undefined}
                  onClick={() => {
                    if (isLive) void startFilm(true);
                  }}
                  onKeyDown={(e) => {
                    if (isLive && (e.key === "Enter" || e.key === " ")) {
                      e.preventDefault();
                      void startFilm(true);
                    }
                  }}
                  aria-label={isLive ? `Avvia ${title}` : undefined}
                >
                  <img src={poster} alt="" className="absolute inset-0 size-full object-cover" />
                  <span className="absolute inset-0 bg-gradient-to-t from-ink/90 via-ink/40 to-ink/30" />
                  {isLive ? (
                    <span className="relative z-[1] flex flex-col items-center gap-2 px-4">
                      <span className="rounded-full bg-espresso/90 px-5 py-2.5 text-sm font-semibold uppercase tracking-[0.18em] text-sand shadow-lg ring-1 ring-sand/40 backdrop-blur-md">
                        {streamErr ? "Riprova" : autoStarting ? "Avvio in corso…" : "Tocca per avviare"}
                      </span>
                      {streamErr ? (
                        <span className="max-w-sm text-center text-xs text-crema/80">{streamErr}</span>
                      ) : autoStarting ? (
                        <span className="max-w-sm text-center text-xs text-crema/70">
                          Partenza automatica — se non parte, tocca qui
                        </span>
                      ) : null}
                    </span>
                  ) : null}
                </div>
              ) : null}

              {needsUnmute && filmPlaying && !coverVisible && showControls ? (
                <button
                  type="button"
                  onClick={unmuteFilm}
                  className={cn(
                    "pointer-events-auto absolute left-1/2 top-1/2 z-30 -translate-x-1/2 -translate-y-1/2",
                    "inline-flex items-center gap-2 rounded-full bg-espresso/95 px-5 py-3 text-sm font-semibold text-sand",
                    "shadow-xl ring-1 ring-sand/40 backdrop-blur-md hover:bg-caramel/40",
                  )}
                >
                  <Volume2 className="size-4" aria-hidden />
                  Attiva audio
                </button>
              ) : null}

              {showCredits && CREDITS_SKIP.enabled && filmPlaying && !coverVisible ? (
                <button
                  type="button"
                  onClick={goThanks}
                  className={cn(
                    "pointer-events-auto absolute bottom-24 right-3 z-40 rounded-full bg-espresso/95 px-4 py-2 text-sm font-semibold text-sand",
                    "shadow-lg ring-1 ring-sand/35 backdrop-blur-md hover:bg-caramel/35 sm:right-5",
                  )}
                >
                  {CREDITS_SKIP.label}
                </button>
              ) : null}
            </div>
  ) : null;

  /* Solo Document PiP cambia parent (rimount): ripristina playhead salvato. */
  useEffect(() => {
    if (!inDocPip && !filmPlaying) return;
    restorePlayhead(videoRef.current);
  }, [inDocPip, filmPlaying, restorePlayhead]);

  const cardClass = cn(
    "vc-serata-card relative bg-gradient-to-b from-caramel/15 to-roast p-6 ring-1 ring-sand/15 shadow-[0_30px_80px_-30px_rgba(226, 85, 255,0.4)] sm:p-10",
    stageCinema ? "overflow-visible rounded-none" : "overflow-hidden rounded-[2rem]",
  );
  const cardStyle = stageCinema
    ? ({ transform: "none", borderRadius: 0, overflow: "visible" } as const)
    : undefined;

  /* Finestra OS «Vinili Film»: player + chrome PiP (drag/size/chiudi sopra lo stage). */
  if (filmPipMode) {
    return (
      <div className="group/filmpip fixed inset-0 z-[9999] bg-black">
        {!ready || loading ? (
          <>
            <FilmPipChrome title={title || undefined} />
            <div className="grid size-full place-items-center text-sm text-sand/70">Caricamento film…</div>
          </>
        ) : !token ? (
          <>
            <FilmPipChrome title={title || undefined} />
            <div className="grid size-full place-items-center p-6">
              <AuthGateCard
                title="Sblocca l’accesso"
                text="Accedi con Discord per la serata film."
                why="Serve il login Discord per lo streaming."
              />
            </div>
          </>
        ) : err ? (
          <>
            <FilmPipChrome title={title || undefined} />
            <div className="grid size-full place-items-center p-6 text-center text-ember">{err}</div>
          </>
        ) : showPlayer ? (
          <div ref={slotRef} className="relative size-full overflow-hidden bg-black">
            {typeof document !== "undefined" && ensureStageHost()
              ? createPortal(stageNode, ensureStageHost()!)
              : stageNode}
          </div>
        ) : (
          <>
            <FilmPipChrome title={title || undefined} />
            <div className="grid size-full place-items-center text-sm text-crema/60">Stream non disponibile.</div>
          </>
        )}
      </div>
    );
  }

  /* Niente early-return fullscreen: smontava il <video> e «Riporta qui» restava audio senza film.
     Overlay «Mini player attivo» resta nello slot (sotto), come prima. */

  return (
    <section className="mx-auto max-w-4xl px-6 pb-24">
      {/* div plain: motion lascia transform sul card e Discord Go Live vede lo stream a pillola */}
      <div className={cardClass} style={cardStyle}>
        <div className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-[radial-gradient(ellipse_at_top,rgba(226, 85, 255,0.25),transparent_70%)]" />
        <div className="relative text-center">
          <p className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.28em] text-caramel">
            <Clapperboard className="size-3.5" /> Serata film
          </p>
          <h2 className="mt-4 font-display text-4xl font-semibold sm:text-5xl">
            Prossima serata: <span className="italic text-sand">{title}</span>
          </h2>
          {synopsis ? <p className="mx-auto mt-4 max-w-2xl text-sm leading-relaxed text-crema/70 sm:text-base">{synopsis}</p> : null}
          {now != null && poster ? (
            <FilmTicket
              title={title}
              poster={poster}
              atMs={target}
              token={token}
              /* la matrice vale solo se è della serata mostrata (prima, dopo mezzanotte il biglietto del sabato
                 dopo risultava già staccato con la matrice di ieri) */
              stubTorn={stubTorn && (!stubSaturday || stubSaturday === romeDateKey(target))}
              canTear={canTear && (!stubSaturday || stubSaturday === romeDateKey(target))}
              onTorn={() => {
                setStubTorn(true);
                setCanTear(false);
              }}
            />
          ) : null}
          {now != null && isSerataSwScheduleLive(now) && !isSerataXmasScheduleLive(now) ? <TicketRules /> : null}
          <div className="mt-8">
            <Countdown now={now} target={target} />
          </div>
          {now != null &&
          ((isSerataXmasScheduleLive(now) && SERATA_XMAS_NIGHTS.length) ||
            (isSerataSwScheduleLive(now) && !isSerataXmasScheduleLive(now) && SERATA_SW_NIGHTS.length)) ? (
            <ul className="mx-auto mt-8 grid max-w-3xl gap-2 text-left sm:grid-cols-2">
              {(isSerataXmasScheduleLive(now) ? SERATA_XMAS_NIGHTS : SERATA_SW_NIGHTS).map((n) => {
                const active = n.title === title;
                return (
                  <li
                    key={n.id}
                    className={cn(
                      "flex items-center gap-3 rounded-2xl bg-espresso/45 p-2.5 ring-1 ring-sand/10",
                      active && "ring-caramel/40",
                    )}
                  >
                    <img src={n.poster} alt="" className="h-16 w-11 shrink-0 rounded-md object-cover" />
                    <div className="min-w-0">
                      <p className="text-[0.65rem] font-semibold uppercase tracking-[0.18em] text-crema/45">
                        {n.date.slice(8)}/{n.date.slice(5, 7)} · 21:00
                      </p>
                      <p className={cn("truncate text-sm font-medium", active ? "text-sand" : "text-crema/85")}>{n.title}</p>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : null}
        </div>

        <div className="relative mt-10">
          {!ready || loading ? (
            <div className="h-48 animate-pulse rounded-2xl bg-espresso/50" />
          ) : !token ? (
            <AuthGateCard
              title="Sblocca l’accesso"
              text="Accedi con Discord per verificare l’accesso alla serata film."
              why="Serve il login Discord per lo streaming."
            />
          ) : err ? (
            <div className="rounded-2xl bg-ember/10 p-6 text-center ring-1 ring-ember/25">
              <p className="font-semibold text-ember">
                {/20:45|fine serata|chiusura dell|serata film/i.test(err) ? "Pagina chiusa per la serata" : "Accesso negato"}
              </p>
              <p className="mt-2 text-sm text-crema/70">{err}</p>
            </div>
          ) : showPlayer ? (
            <>
              <div ref={slotRef} className="relative aspect-video w-full overflow-hidden bg-black">
                {typeof document !== "undefined" && ensureStageHost()
                  ? createPortal(stageNode, ensureStageHost()!)
                  : stageNode}
                {/* Copre la schermata grigia del PiP nativo / slot vuoto del Document PiP. */}
                {pipOut || nativePipOn ? (
                  <div className="absolute inset-0 z-[60] flex flex-col items-center justify-center gap-4 bg-gradient-to-b from-espresso via-roast to-ink px-6 text-center ring-1 ring-sand/15">
                    {poster ? (
                      <img
                        src={poster}
                        alt=""
                        className="pointer-events-none absolute inset-0 size-full object-cover opacity-25 blur-md"
                      />
                    ) : null}
                    <span className="relative rounded-full bg-caramel/20 px-3 py-1 text-[0.65rem] font-semibold uppercase tracking-[0.2em] text-caramel ring-1 ring-caramel/35">
                      Mini player attivo
                    </span>
                    <p className="relative font-display text-2xl font-semibold text-sand sm:text-3xl">{title}</p>
                    <p className="relative max-w-sm text-sm text-crema/70">
                      {desktopPip
                        ? "Su Discord → Applicazioni scegli «Immagine nell'immagine» (il PiP)."
                        : dockPip
                          ? "Il film è in basso a destra. Per condividerlo da solo su Discord serve l’app Vinili aggiornata."
                          : "Su Discord condividi il PiP."}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        closeDocPip();
                        if (nativePipOn && document.pictureInPictureElement) {
                          void document.exitPictureInPicture().catch(() => {});
                        }
                      }}
                      className="relative rounded-full bg-caramel/25 px-5 py-2.5 text-sm font-semibold text-sand ring-1 ring-caramel/40 transition hover:bg-caramel/40"
                    >
                      Riporta qui
                    </button>
                  </div>
                ) : null}
              </div>

              {canManage && !stageCinema ? (
                <div className="mt-3 flex flex-col items-center gap-2 rounded-2xl bg-espresso/40 px-4 py-3 ring-1 ring-sand/15">
                  <p className="text-[0.65rem] font-semibold uppercase tracking-[0.18em] text-crema/45">
                    High staff · prova serata
                  </p>
                  {dryArmed ? (
                    <p className="text-xs font-semibold uppercase tracking-[0.16em] text-ember">
                      Dry-run attivo · non tocca le 21:00 vere
                    </p>
                  ) : (
                    <p className="max-w-md text-center text-xs text-crema/55">
                      Simula il countdown e l’avvio sul player qui sopra, senza spostare l’orario reale.
                    </p>
                  )}
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => startDryRun(20)}
                      className="rounded-full bg-caramel/20 px-4 py-2 text-xs font-semibold uppercase tracking-[0.16em] text-sand ring-1 ring-caramel/40 transition hover:bg-caramel/30"
                    >
                      {dryArmed ? "Rilancia (20s)" : "Prova avvio (20s)"}
                    </button>
                    {dryArmed ? (
                      <button
                        type="button"
                        onClick={stopDryRun}
                        className="rounded-full bg-crema/10 px-4 py-2 text-xs font-semibold uppercase tracking-[0.16em] text-crema/70 ring-1 ring-sand/25 transition hover:bg-crema/15"
                      >
                        Annulla dry-run
                      </button>
                    ) : null}
                  </div>
                </div>
              ) : null}
            </>
          ) : (
            <p className="text-center text-sm text-crema/50">Stream non disponibile al momento.</p>
          )}
        </div>
      </div>
    </section>
  );
}

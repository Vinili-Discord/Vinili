"use client";

/**
 * Musica giradischi globale (SiteShell): minutaggio/volume su disco + MusicDock.
 * Pausa su confessionale, /evento, /puzzle; su /seratafilm resta attiva (mute solo in countdown/film).
 */

import { sitePathname } from "@/lib/locale-path";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { MusicDock } from "@/components/MusicDock";
import { McMusicDock } from "@/components/McMusicDock";
import { isDesktopApp } from "@/lib/desktop-app";
import { isMcExperience } from "@/lib/mc-site";
import { subscribeMcPageActive } from "@/lib/mc-page-active";
import { isSearchCrawlerClient } from "@/lib/search-crawler";
import { loadYtApi, resolveVinylYt, type YtPlayer } from "@/lib/youtube-player";
import {
  getVinylMusicApi,
  notifyVinylMusic,
  setVinylMusicApi,
  type VinylMusicBus,
} from "@/lib/vinyl-music-bus";
import {
  readVinylMusic,
  resumeTimeFromSaved,
  writeVinylMusic,
} from "@/lib/vinyl-music-store";
import { subscribeSerataMuteBgm } from "@/lib/serata-mute-bgm";
import { listenSocialPhoneOpen } from "@/lib/social-phone-open";

function ensureYoutubePreconnect() {
  if (typeof document === "undefined") return;
  if (document.getElementById("vc-yt-preconnect")) return;
  const mark = document.createElement("meta");
  mark.id = "vc-yt-preconnect";
  document.head.appendChild(mark);
  for (const [rel, href] of [
    ["preconnect", "https://www.youtube.com"],
    ["preconnect", "https://www.youtube-nocookie.com"],
    ["dns-prefetch", "https://s.ytimg.com"],
    ["dns-prefetch", "https://i.ytimg.com"],
  ] as const) {
    const l = document.createElement("link");
    l.rel = rel;
    l.href = href;
    document.head.appendChild(l);
  }
}

function pathSuppressesSiteMusic(pathname: string) {
  const p = String(pathname || "").replace(/\/+$/, "") || "/";
  if (p === "/confessionale") return true;
  /* Evento Star Wars: BGM dedicato (EventoMusic). */
  if (p === "/evento" || p.startsWith("/evento/")) return true;
  if (p === "/puzzle" || p.startsWith("/puzzle/")) return true;
  /* Music Quiz / quiz musicali: si ascoltano i brani del gioco, la musica del sito si toglie */
  if (p === "/quiz/music-quiz" || p.startsWith("/quiz/music-quiz/")) return true;
  if ((p === "/quiz" || p === "/quiz/") && typeof window !== "undefined") {
    try {
      const qs = new URLSearchParams(window.location.search);
      if (String(qs.get("t") || "").toLowerCase() === "music") return true;
    } catch {
      /* ignore */
    }
  }
  if (p === "/quiz") {
    try {
      const t = new URLSearchParams(window.location.search).get("t");
      if (t === "music" || t === "canzone" || t === "copertina") return true;
    } catch {
      /* ignore */
    }
  }
  /* /seratafilm resta sulla musica sito (o EventoMusic se immersione SW). */
  return false;
}

/** Albero: niente MusicDock flottante (copre i controlli); play dalla toolbar. */
function pathHidesMusicDock(pathname: string) {
  const raw = String(pathname || "");
  const p = raw.replace(/\/+$/, "") || "/";
  return p === "/albero" || p.startsWith("/albero/") || /(?:^|\/)albero(?:\/|$)/i.test(raw);
}

export function VinylMusicRoot() {
  const pathname = usePathname();
  /** Host React-owned; dentro creiamo un div monouso per YT (altrimenti insertBefore/removeChild). */
  const host = useRef<HTMLDivElement>(null);
  const yt = useRef<YtPlayer | null>(null);
  /* carica YouTube in anticipo quando ci si avvicina al lettore (vedi più sotto) */
  const warmRef = useRef<(() => void) | null>(null);
  const ytMo = useRef<MutationObserver | null>(null);
  const readyRef = useRef(false);
  const booting = useRef(false);
  const wantPlay = useRef(false);
  const scrubbing = useRef(false);
  const seekingUi = useRef(false);
  const volumeRef = useRef(0.5);
  const suppressRef = useRef(false);

  const [ready, setReady] = useState(false);
  const [on, setOn] = useState(false);
  const [volume, setVolumeState] = useState(0.5);
  const [seek, setSeek] = useState(0);
  const [duration, setDuration] = useState(0);
  const [hint, setHint] = useState(false);
  const [suppress, setSuppress] = useState(false);
  const [hideDock, setHideDock] = useState(false);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [phoneOpen, setPhoneOpen] = useState(false);
  /** Seek di ripresa: dopo il primo PLAYING, non prima (altrimenti VOD lunghe restano in buffer). */
  const pendingSeekRef = useRef<number | null>(null);
  /** pre-caricamento: il brano parte muto per un attimo e si ferma, così al play è già scaricato */
  const prebufRef = useRef(false);
  const [trackTitle, setTrackTitle] = useState(() => resolveVinylYt().title);
  const playlistMode = useRef(Boolean(resolveVinylYt().playlistId));
  const loadedTrackId = useRef<string | null>(null);
  /* ssr:false: al primo paint già su /play|/store o host MC → jukebox, non MusicDock classico. */
  const [mcUi, setMcUi] = useState(() =>
    typeof window !== "undefined" &&
    isMcExperience(window.location.hostname, window.location.pathname),
  );

  useEffect(() => {
    const sync = () => {
      setMcUi(isMcExperience(window.location.hostname, window.location.pathname));
    };
    sync();
    const unsub = subscribeMcPageActive(sync);
    window.addEventListener("pageshow", sync);
    window.addEventListener("popstate", sync);
    window.addEventListener("focus", sync);
    document.addEventListener("visibilitychange", sync);
    return () => {
      unsub();
      window.removeEventListener("pageshow", sync);
      window.removeEventListener("popstate", sync);
      window.removeEventListener("focus", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [pathname]);
  useEffect(() => listenSocialPhoneOpen(setPhoneOpen), []);
  useEffect(() => {
    /* Crawler: niente iframe YT (GSC lo prendeva come video da indicizzare sulle pagine quiz). */
    if (isSearchCrawlerClient()) return;
    ensureYoutubePreconnect();
  }, []);

  useEffect(() => {
    volumeRef.current = volume;
  }, [volume]);
  useEffect(() => {
    suppressRef.current = suppress;
  }, [suppress]);

  useEffect(() => {
    let serataMute = false;
    const sync = () => {
      try {
        const path = sitePathname() || pathname || "/";
        setSuppress(pathSuppressesSiteMusic(path) || serataMute);
        setHideDock(pathHidesMusicDock(path));
      } catch {
        setSuppress(serataMute);
        setHideDock(false);
      }
    };
    sync();
    window.addEventListener("popstate", sync);
    const unsub = subscribeSerataMuteBgm((on) => {
      serataMute = on;
      sync();
    });
    return () => {
      window.removeEventListener("popstate", sync);
      unsub();
    };
  }, [pathname]);

  const persistNow = useCallback((extra?: { wantPlay?: boolean; t?: number }) => {
    const p = yt.current;
    let t = extra?.t;
    if (t == null) {
      try {
        t = p && readyRef.current ? p.getCurrentTime() : readVinylMusic().t;
      } catch {
        t = readVinylMusic().t;
      }
    }
    writeVinylMusic({
      trackId: resolveVinylYt().id,
      t: Number(t) || 0,
      vol: volumeRef.current,
      wantPlay: extra?.wantPlay != null ? extra.wantPlay : wantPlay.current && !suppressRef.current,
    });
  }, []);

  const forceAudible = useCallback((p: YtPlayer) => {
    try {
      /* prebuf muto / volume 0 → «parte» ma non si sente (soprattutto da toolbar /albero) */
      if (volumeRef.current < 0.05) {
        volumeRef.current = 0.5;
        setVolumeState(0.5);
        writeVinylMusic({ vol: 0.5 });
      }
      p.unMute();
      p.setVolume(Math.round(volumeRef.current * 100));
    } catch {
      /* ignore */
    }
  }, []);

  const applyPlayState = useCallback(() => {
    const p = yt.current;
    if (!p || !readyRef.current) return;
    if (suppressRef.current || scrubbing.current) {
      try {
        p.pauseVideo();
      } catch {
        /* ignore */
      }
      return;
    }
    try {
      if (wantPlay.current) {
        forceAudible(p);
        const st = p.getPlayerState();
        if (st !== 1 && st !== 3) p.playVideo();
        /* YT a volte resta muto dopo prebuf: ripeti unmute */
        window.setTimeout(() => {
          if (!wantPlay.current || suppressRef.current || !yt.current) return;
          forceAudible(yt.current);
        }, 120);
        window.setTimeout(() => {
          if (!wantPlay.current || suppressRef.current || !yt.current) return;
          forceAudible(yt.current);
        }, 600);
      } else {
        p.pauseVideo();
      }
    } catch {
      /* ignore */
    }
  }, [forceAudible]);

  const ensureYt = useCallback(() => {
    if (isSearchCrawlerClient()) return;
    if (yt.current || booting.current) return;
    const shell = host.current;
    if (!shell) return;
    booting.current = true;
    if (wantPlay.current) setLoading(true);
    const track = resolveVinylYt();
    playlistMode.current = Boolean(track.playlistId);
    loadedTrackId.current = track.id;
    setTrackTitle(track.title);
    const saved = readVinylMusic();
    loadYtApi()
      .then((YT) => {
        if (!host.current) {
          booting.current = false;
          setLoading(false);
          return;
        }
        /* YT rimpiazza il nodo: non passare mai un ref React diretto */
        host.current.innerHTML = "";
        const slot = document.createElement("div");
        host.current.appendChild(slot);
        const hideYtChrome = () => {
          const shell = host.current;
          if (!shell) return;
          shell.querySelectorAll("iframe").forEach((frame) => {
            const el = frame as HTMLIFrameElement;
            /* ogni iframe una volta sola: se no la sistemazione stessa riaccende l'osservatore (giro infinito, pagina bloccata) */
            if (el.dataset.vcNascosto === "1") return;
            el.dataset.vcNascosto = "1";
            el.setAttribute("tabindex", "-1");
            el.setAttribute("aria-hidden", "true");
            /* 1 px trasparente e chiuso nel contenitore ritagliato: invisibile ma «vivo»
               (a 0 px o con visibility:hidden alcuni browser non fanno partire il video) */
            el.setAttribute("width", "1");
            el.setAttribute("height", "1");
            el.style.cssText =
              "position:absolute!important;left:0!important;top:0!important;width:1px!important;height:1px!important;opacity:0!important;pointer-events:none!important;border:0!important;";
          });
        };
        /* YT a volte reinietta l’iframe dopo onReady e rimette il play grande. */
        try {
          ytMo.current?.disconnect();
        } catch {
          /* ignore */
        }
        const mo = new MutationObserver(hideYtChrome);
        ytMo.current = mo;
        /* solo iframe aggiunti (non gli attributi: li cambiamo noi stessi) */
        mo.observe(host.current, { childList: true, subtree: true });
        /* si parte già dal punto giusto: prima partiva da 0 e poi saltava, e su un video di ore
           il salto rifaceva tutto il caricamento */
        const durNota = (() => {
          try {
            return Number(localStorage.getItem(`vc-vinyl-dur:${track.id}`)) || 0;
          } catch {
            return 0;
          }
        })();
        const sameTrack0 = !saved.trackId || saved.trackId === track.id;
        const startAt = sameTrack0 ? Math.floor(resumeTimeFromSaved(saved, durNota)) : 0;
        const usaStart = !track.playlistId && startAt > 1 && (durNota <= 0 || startAt < durNota - 5);
        new YT.Player(slot, {
          ...(track.playlistId ? {} : { videoId: track.id }),
          width: 1,
          height: 1,
          host: "https://www.youtube-nocookie.com",
          playerVars: {
            autoplay: 0,
            controls: 0,
            disablekb: 1,
            fs: 0,
            modestbranding: 1,
            playsinline: 1,
            rel: 0,
            iv_load_policy: 3,
            ...(track.playlistId
              ? { listType: "playlist", list: track.playlistId, index: 0 }
              : usaStart
                ? { start: startAt }
                : {}),
          },
          events: {
            onReady: (e) => {
              yt.current = e.target;
              readyRef.current = true;
              booting.current = false;
              setReady(true);
              hideYtChrome();
              requestAnimationFrame(hideYtChrome);
              window.setTimeout(hideYtChrome, 0);
              window.setTimeout(hideYtChrome, 250);
              try {
                e.target.setVolume(Math.round(volumeRef.current * 100));
                const dur = e.target.getDuration() || 0;
                if (dur > 0) setDuration(dur);
                if (dur > 0) {
                  try {
                    localStorage.setItem(`vc-vinyl-dur:${track.id}`, String(Math.round(dur)));
                  } catch {
                    /* ignore */
                  }
                }
                const sameTrack = !saved.trackId || saved.trackId === track.id;
                const t = sameTrack && !track.playlistId ? resumeTimeFromSaved(saved, dur) : 0;
                /* Non seek subito: su VOD multi-ora blocca il primo frame. Dopo PLAYING.
                   Se si è già partiti da lì (start) il salto non serve. */
                const giaLi = usaStart && Math.abs(t - startAt) < 20;
                pendingSeekRef.current = t > 0.4 && !giaLi ? t : null;
                if (dur > 0) setSeek(Math.min(1, t / dur));
                try {
                  const meta = e.target.getVideoData?.();
                  if (meta?.title) setTrackTitle(meta.title);
                } catch {
                  /* ignore */
                }
              } catch {
                /* ignore */
              }
              applyPlayState();
              if (wantPlay.current && !suppressRef.current) {
                try {
                  e.target.playVideo();
                } catch {
                  setLoading(false);
                  setHint(true);
                }
              } else {
                setLoading(false);
                /* pre-caricamento muto (solo computer, niente risparmio dati): al play è già pronto */
                let puo = false;
                try {
                  const saveData = Boolean((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData);
                  puo = !saveData && window.matchMedia("(pointer: fine)").matches && document.visibilityState === "visible";
                } catch {
                  puo = false;
                }
                if (puo && !suppressRef.current) {
                  try {
                    prebufRef.current = true;
                    e.target.mute();
                    e.target.playVideo();
                    /* se in 8 secondi non è partito si lascia perdere */
                    window.setTimeout(() => {
                      if (!prebufRef.current) return;
                      prebufRef.current = false;
                      if (!wantPlay.current) {
                        try {
                          e.target.pauseVideo();
                          e.target.unMute();
                        } catch {
                          /* ignore */
                        }
                      }
                    }, 8000);
                  } catch {
                    prebufRef.current = false;
                  }
                }
              }
              notifyVinylMusic();
            },
            onStateChange: (e) => {
              if (e.data === YT.PlayerState.ENDED) {
                try {
                  if (playlistMode.current) {
                    /* Playlist OST: brano successivo (alla fine riparte dal primo). */
                    e.target.nextVideo?.();
                  } else {
                    e.target.seekTo(0, true);
                    if (wantPlay.current && !suppressRef.current) e.target.playVideo();
                  }
                } catch {
                  try {
                    if (playlistMode.current) e.target.playVideoAt?.(0);
                    else if (wantPlay.current && !suppressRef.current) e.target.playVideo();
                  } catch {
                    /* ignore */
                  }
                }
              }
              if (e.data === YT.PlayerState.BUFFERING && wantPlay.current) {
                setLoading(true);
              }
              /* fine del pre-caricamento muto: si ferma subito (a meno che nel frattempo l'utente abbia premuto play) */
              if (e.data === YT.PlayerState.PLAYING && prebufRef.current) {
                prebufRef.current = false;
                if (!wantPlay.current) {
                  try {
                    e.target.pauseVideo();
                    e.target.unMute();
                  } catch {
                    /* ignore */
                  }
                  return;
                }
                forceAudible(e.target);
              }
              if (e.data === YT.PlayerState.PLAYING) {
                const seekTo = pendingSeekRef.current;
                if (seekTo != null && seekTo > 0.4) {
                  pendingSeekRef.current = null;
                  try {
                    e.target.seekTo(seekTo, true);
                  } catch {
                    /* ignore */
                  }
                }
                try {
                  const meta = e.target.getVideoData?.();
                  if (meta?.title) setTrackTitle(meta.title);
                } catch {
                  /* ignore */
                }
                if (wantPlay.current) forceAudible(e.target);
                setOn(true);
                setLoading(false);
                setFailed(false);
                setHint(false);
                wantPlay.current = true;
                notifyVinylMusic();
              }
              if (e.data === YT.PlayerState.PAUSED) {
                setLoading(false);
              }
            },
            onError: () => {
              booting.current = false;
              setLoading(false);
              setFailed(true);
              setOn(false);
              notifyVinylMusic();
            },
          },
        });
      })
      .catch(() => {
        booting.current = false;
        setLoading(false);
        setFailed(true);
      });
  }, [applyPlayState, forceAudible]);

  useEffect(() => {
    const saved = readVinylMusic();
    volumeRef.current = saved.vol;
    setVolumeState(saved.vol);
    wantPlay.current = saved.wantPlay;
    if (saved.wantPlay) setHint(true);
    let saveData = false;
    try {
      saveData = Boolean((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData);
    } catch {
      /* ignore */
    }
    let online = true;
    try {
      online = navigator.onLine !== false;
    } catch {
      /* ignore */
    }
    let mediaHeavy = true;
    try {
      mediaHeavy = document.documentElement.dataset.vcCapMedia !== "0";
    } catch {
      /* ignore */
    }
    /* wantPlay: carica subito solo se rete/media ok; altrimenti al primo Play (gesto). */
    if (saved.wantPlay && !saveData && online && mediaHeavy) ensureYt();
    /* Warm: solo browser — nell'app WebView2 l'iframe YT a riposo mangia CPU/disk anche in pausa. */
    const timers: number[] = [];
    let armed = false;
    const skipWarm = isDesktopApp();
    const warm = () => {
      if (skipWarm || saveData || !online || !mediaHeavy || yt.current || booting.current) return;
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      ensureYt();
    };
    const armWarm = () => {
      if (skipWarm || armed || saved.wantPlay) return;
      armed = true;
      timers.push(window.setTimeout(warm, 300));
    };
    /* Prima: al primo clic o tasto OVUNQUE nella pagina si caricava il lettore YouTube (decine di MB e
       lavoro continuo) anche per chi non usa mai la musica. Ora solo avvicinandosi al lettore musica. */
    warmRef.current = armWarm;
    return () => {
      warmRef.current = null;
      for (const id of timers) window.clearTimeout(id);
      try {
        ytMo.current?.disconnect();
      } catch {
        /* ignore */
      }
      ytMo.current = null;
      try {
        yt.current?.destroy();
      } catch {
        /* ignore */
      }
      yt.current = null;
      readyRef.current = false;
      booting.current = false;
      try {
        if (host.current) host.current.innerHTML = "";
      } catch {
        /* ignore */
      }
    };
  }, [ensureYt]);

  /* Soft-nav Discord → /store|/play|/vota (o host MC): swap OST + jukebox, non lasciare il chill classico. */
  useEffect(() => {
    const want = resolveVinylYt();
    playlistMode.current = Boolean(want.playlistId);
    setTrackTitle(want.title);
    if (loadedTrackId.current === want.id) return;
    if (!yt.current && !booting.current && !readyRef.current) {
      loadedTrackId.current = null;
      return;
    }
    const resume = wantPlay.current;
    try {
      ytMo.current?.disconnect();
    } catch {
      /* ignore */
    }
    ytMo.current = null;
    try {
      yt.current?.destroy();
    } catch {
      /* ignore */
    }
    yt.current = null;
    readyRef.current = false;
    booting.current = false;
    loadedTrackId.current = null;
    setReady(false);
    setOn(false);
    setSeek(0);
    setDuration(0);
    try {
      if (host.current) host.current.innerHTML = "";
    } catch {
      /* ignore */
    }
    if (resume) {
      wantPlay.current = true;
      ensureYt();
      applyPlayState();
    }
  }, [mcUi, pathname, ensureYt, applyPlayState]);

  useEffect(() => {
    if (suppress) {
      try {
        yt.current?.pauseVideo();
      } catch {
        /* ignore */
      }
      setOn(false);
      setLoading(false);
      notifyVinylMusic();
      return;
    }
    applyPlayState();
    /* non forzare on=true: lo fa solo onStateChange PLAYING */
    if (wantPlay.current && readyRef.current) {
      try {
        const st = yt.current?.getPlayerState();
        if (st === 1) setOn(true);
        else if (st === 3) setLoading(true);
      } catch {
        /* ignore */
      }
    }
    notifyVinylMusic();
  }, [suppress, applyPlayState]);

  useEffect(() => {
    const id = window.setInterval(() => {
      if (scrubbing.current || seekingUi.current || suppressRef.current) return;
      const p = yt.current;
      if (!p || !readyRef.current) return;
      try {
        const dur = p.getDuration() || 0;
        const cur = p.getCurrentTime() || 0;
        if (dur > 0) {
          setDuration(dur);
          setSeek(Math.min(1, Math.max(0, cur / dur)));
        }
        if (wantPlay.current) persistNow({ t: cur, wantPlay: true });
        notifyVinylMusic();
      } catch {
        /* ignore */
      }
    }, 2000);
    return () => window.clearInterval(id);
  }, [persistNow]);

  useEffect(() => {
    const flush = () => persistNow();
    window.addEventListener("pagehide", flush);
    window.addEventListener("beforeunload", flush);
    const onVis = () => {
      if (document.visibilityState === "hidden") flush();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      flush();
      window.removeEventListener("pagehide", flush);
      window.removeEventListener("beforeunload", flush);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [persistNow]);

  const setVol = useCallback((v: number) => {
    const next = Math.min(1, Math.max(0, v));
    volumeRef.current = next;
    setVolumeState(next);
    try {
      yt.current?.setVolume(Math.round(next * 100));
    } catch {
      /* ignore */
    }
    writeVinylMusic({ vol: next });
    notifyVinylMusic();
  }, []);

  const setPlaying = useCallback(
    (next: boolean) => {
      wantPlay.current = next;
      setHint(false);
      if (next) {
        /* UI “in play” solo a audio reale; finché YT parte → loading */
        if (!readyRef.current || !yt.current) setLoading(true);
        else {
          try {
            const st = yt.current.getPlayerState();
            if (st !== 1) setLoading(true);
            else setOn(true);
          } catch {
            setLoading(true);
          }
        }
      } else {
        setLoading(false);
        setOn(false);
      }
      ensureYt();
      applyPlayState();
      if (!next) {
        try {
          const t = yt.current?.getCurrentTime() || 0;
          persistNow({ wantPlay: false, t });
        } catch {
          persistNow({ wantPlay: false });
        }
      } else {
        persistNow({ wantPlay: true });
      }
      notifyVinylMusic();
    },
    [applyPlayState, ensureYt, persistNow],
  );

  const toggle = useCallback(() => {
    setPlaying(!wantPlay.current);
  }, [setPlaying]);

  const skipPrev = useCallback(() => {
    const p = yt.current;
    if (!p || !readyRef.current || !playlistMode.current) return;
    try {
      p.previousVideo?.();
      wantPlay.current = true;
      setPlaying(true);
    } catch {
      /* ignore */
    }
  }, [setPlaying]);

  const skipNext = useCallback(() => {
    const p = yt.current;
    if (!p || !readyRef.current || !playlistMode.current) return;
    try {
      p.nextVideo?.();
      wantPlay.current = true;
      setPlaying(true);
    } catch {
      /* ignore */
    }
  }, [setPlaying]);

  const seekTo = useCallback(
    (seconds: number) => {
      const p = yt.current;
      if (!p || !readyRef.current) {
        writeVinylMusic({ t: Math.max(0, seconds) });
        return;
      }
      try {
        const dur = p.getDuration() || 0;
        let t = Math.max(0, seconds);
        if (dur > 0) t = ((t % dur) + dur) % dur;
        p.seekTo(t, true);
        if (dur > 0) setSeek(t / dur);
        persistNow({ t });
        notifyVinylMusic();
      } catch {
        /* ignore */
      }
    },
    [persistNow],
  );

  const seekRatio = useCallback(
    (ratio: number) => {
      seekingUi.current = true;
      const r = Math.min(1, Math.max(0, ratio));
      setSeek(r);
      const p = yt.current;
      try {
        const dur = p && readyRef.current ? p.getDuration() || 0 : 0;
        if (dur > 0) seekTo(r * dur);
      } catch {
        /* ignore */
      }
      window.setTimeout(() => {
        seekingUi.current = false;
      }, 250);
      notifyVinylMusic();
    },
    [seekTo],
  );

  const getCurrentTime = useCallback(() => {
    try {
      return yt.current && readyRef.current ? yt.current.getCurrentTime() || 0 : readVinylMusic().t;
    } catch {
      return readVinylMusic().t;
    }
  }, []);

  const getDuration = useCallback(() => {
    try {
      return yt.current && readyRef.current ? yt.current.getDuration() || 0 : 0;
    } catch {
      return 0;
    }
  }, []);

  const setScrubbing = useCallback(
    (v: boolean) => {
      scrubbing.current = v;
      if (!v) applyPlayState();
      else {
        try {
          yt.current?.pauseVideo();
        } catch {
          /* ignore */
        }
      }
    },
    [applyPlayState],
  );

  /* registra API sul bus per il Turntable */
  useEffect(() => {
    const bus: VinylMusicBus = {
      on: on && !suppress,
      volume,
      seek,
      ready,
      toggle,
      warm: () => {
        try {
          warmRef.current?.();
        } catch {
          /* ignore */
        }
      },
      setPlaying,
      setVolume: setVol,
      seekTo,
      seekRatio,
      getCurrentTime,
      getDuration,
      setScrubbing,
    };
    setVinylMusicApi(bus);
    return () => {
      if (getVinylMusicApi() === bus) setVinylMusicApi(null);
    };
  }, [on, suppress, volume, seek, ready, toggle, setPlaying, setVol, seekTo, seekRatio, getCurrentTime, getDuration, setScrubbing]);

  const ytHost =
    typeof document !== "undefined"
      ? createPortal(
          <div
            ref={host}
            aria-hidden
            /* 1×1 visibile al compositor (niente clip:0): WebView2/Chrome mutano YT se è totalmente ritagliato */
            className="pointer-events-none fixed left-0 top-0 -z-[1] overflow-hidden"
            style={{
              width: 1,
              height: 1,
              opacity: 0.01,
              border: 0,
            }}
          />,
          document.body,
        )
      : null;

  return (
    <>
      {/* Portal su body: un antenato con transform spezza `fixed` e Safari fa leakare il play YT. */}
      {ytHost}
      {!suppress && !phoneOpen && !hideDock ? (
        <div className="contents" onPointerOver={() => warmRef.current?.()} onFocusCapture={() => warmRef.current?.()}>
        {mcUi ? (
          <McMusicDock
            label={trackTitle}
            on={on}
            onToggle={toggle}
            volume={volume}
            onVolume={setVol}
            seek={seek}
            onSeek={seekRatio}
            seekEnabled
            duration={duration}
            onPrev={mcUi ? skipPrev : undefined}
            onNext={mcUi ? skipNext : undefined}
            hint={
              loading && !on
                ? "Caricamento…"
                : hint && !on
                  ? "Tocca play per riprendere"
                  : null
            }
            failed={failed && !on ? "Musica non disponibile" : null}
          />
        ) : (
          <MusicDock
            label={trackTitle}
            on={on}
            onToggle={toggle}
            volume={volume}
            onVolume={setVol}
            seek={seek}
            onSeek={seekRatio}
            seekEnabled
            duration={duration}
            hint={
              loading && !on
                ? "Caricamento…"
                : hint && !on
                  ? "Tocca play per riprendere"
                  : null
            }
            failed={failed && !on ? "Musica non disponibile" : null}
          />
        )}
        </div>
      ) : null}
    </>
  );
}

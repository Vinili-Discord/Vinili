"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import Image from "next/image";
import { AnimatePresence, motion } from "motion/react";
import { createPortal } from "react-dom";
import { ExternalLink, Maximize2, Minimize2, PictureInPicture2, Play, Radio, X } from "lucide-react";
import { useI18n, type Locale } from "@/lib/i18n";
import {
  LIVE_HIDE_AFTER_MISSES,
  LIVE_POLL_MS,
  TWITCH_LIVE_URL,
  externalUrl,
  fetchLive,
  resolveShown,
  withEmbedParent,
  type LiveStream,
} from "@/lib/live";
import { listenChromeOpen } from "@/lib/chrome-open";
import { usePastHero } from "@/lib/use-past-hero";
import { cn } from "@/lib/cn";
/** Telefono (touch + viewport stretto): niente PiP. Tablet/desktop restano. */
function isPhoneNoPip() {
  try {
    return window.matchMedia("(pointer: coarse)").matches && window.matchMedia("(max-width: 900px)").matches;
  } catch {
    return false;
  }
}

function intlTag(locale: Locale) {
  const map: Partial<Record<Locale, string>> = {
    it: "it-IT",
    en: "en-US",
    es: "es-ES",
    fr: "fr-FR",
    de: "de-DE",
    pt: "pt-BR",
  };
  return map[locale] || locale;
}

function countLine(
  locale: Locale,
  stream: LiveStream,
  t: (key: string, vars?: Record<string, string | number>) => string,
) {
  const n = new Intl.NumberFormat(intlTag(locale)).format(stream.viewerCount);
  return t(stream.kind === "vod" ? "live.views" : "live.viewers", { n });
}

function useShownStream(path: string, liveOnly: boolean) {
  const [stream, setStream] = useState<LiveStream | null>(null);
  const misses = useRef(0);
  const current = useRef<LiveStream | null>(null);

  useEffect(() => {
    current.current = stream;
  }, [stream]);

  useEffect(() => {
    let alive = true;
    const tick = async () => {
      if (document.hidden) return;
      const next = resolveShown(await fetchLive(path), liveOnly);
      if (!alive) return;
      if (next.action === "show") {
        misses.current = 0;
        setStream(next.stream);
        return;
      }
      if (next.action === "hide") {
        misses.current = 0;
        setStream(null);
        return;
      }
      misses.current += 1;
      if (next.action === "offline" && !current.current) misses.current = LIVE_HIDE_AFTER_MISSES;
      if (misses.current >= LIVE_HIDE_AFTER_MISSES) {
        misses.current = 0;
        setStream(null);
      }
    };
    const boot = window.setTimeout(() => void tick(), 350);
    // fallback lento: il WS `live_stream_changed` forza tick subito
    const id = window.setInterval(() => void tick(), Math.max(LIVE_POLL_MS, 120_000));
    const onVis = () => {
      if (!document.hidden) void tick();
    };
    const onLive = (ev: Event) => {
      const detail = String((ev as CustomEvent).detail || "");
      if (detail && detail !== "live_stream") return;
      void tick();
    };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("vc:live-refresh", onLive);
    return () => {
      alive = false;
      window.clearTimeout(boot);
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("vc:live-refresh", onLive);
    };
  }, [path, liveOnly]);

  return stream;
}

type DocPip = {
  requestWindow: (opts?: { width?: number; height?: number }) => Promise<Window>;
  window: Window | null;
};

function docPipApi(): DocPip | null {
  if (typeof window === "undefined") return null;
  return (window as unknown as { documentPictureInPicture?: DocPip }).documentPictureInPicture || null;
}

function copyStylesToPip(target: Window) {
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      const css = Array.from(sheet.cssRules)
        .map((r) => r.cssText)
        .join("\n");
      const st = target.document.createElement("style");
      st.textContent = css;
      target.document.head.appendChild(st);
    } catch {
      if (sheet.href) {
        const link = target.document.createElement("link");
        link.rel = "stylesheet";
        link.href = sheet.href;
        target.document.head.appendChild(link);
      }
    }
  }
  target.document.documentElement.className = document.documentElement.className;
  target.document.body.className = "m-0 overflow-hidden bg-espresso text-crema font-sans";
}

export function LiveCorner() {
  // Su telefono niente PiP (richiesta prodotto; desktop/tablet fine)
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    const sync = () => setPhone(isPhoneNoPip());
    sync();
    const mq = window.matchMedia("(max-width: 900px)");
    mq.addEventListener?.("change", sync);
    return () => mq.removeEventListener?.("change", sync);
  }, []);

  // Twitch: live + ultimo VOD (prima solo live → PiP invisibile se c’era solo VOD)
  const twitch = useShownStream(TWITCH_LIVE_URL, false);
  const [open, setOpen] = useState(false);
  const [theater, setTheater] = useState(false);
  const [pipWin, setPipWin] = useState<Window | null>(null);
  const [pipSupported, setPipSupported] = useState(false);
  const [chromeOpen, setChromeOpen] = useState(false);
  const pastHero = usePastHero();
  const twitchHere = Boolean(twitch);
  const [presence, setPresence] = useState(twitchHere);
  if (presence !== twitchHere) {
    setPresence(twitchHere);
    if (open && !twitchHere) setOpen(false);
  }

  useEffect(() => setPipSupported(Boolean(docPipApi())), []);
  useEffect(() => listenChromeOpen(setChromeOpen), []);

  useEffect(() => {
    if (open) return;
    setTheater(false);
    setPipWin((w) => {
      try {
        w?.close();
      } catch {
        /* ignore */
      }
      return null;
    });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (theater) setTheater(false);
        else setOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, theater]);

  // menù chrome aperti → nascondi PiP (non coprire nav / account / notif)
  useEffect(() => {
    if (chromeOpen) setOpen(false);
  }, [chromeOpen]);

  useEffect(() => {
    if (pastHero) setOpen(false);
  }, [pastHero]);

  // zucche / albero Natale BL: segnala PiP solo se l’angolo è davvero visibile
  useEffect(() => {
    if (phone || !twitch || chromeOpen || pastHero) {
      try {
        delete document.documentElement.dataset.vcLivePip;
      } catch {
        /* ignore */
      }
      return;
    }
    document.documentElement.dataset.vcLivePip = "1";
    return () => {
      try {
        delete document.documentElement.dataset.vcLivePip;
      } catch {
        /* ignore */
      }
    };
  }, [phone, twitch, chromeOpen, pastHero]);

  const openDocPip = async () => {
    const api = docPipApi();
    if (!api) return;
    if (api.window) {
      api.window.focus();
      return;
    }
    try {
      const w = await api.requestWindow({ width: 480, height: 320 });
      copyStylesToPip(w);
      w.document.title = "Vinili · Live";
      w.addEventListener("pagehide", () => setPipWin(null), { once: true });
      setPipWin(w);
      setTheater(false);
    } catch {
      setPipSupported(false);
    }
  };

  if (phone || !twitch || chromeOpen) return null;

  const stageNode = open ? (
    <LiveStage
      key={twitch.id}
      stream={twitch}
      theater={theater}
      pipSupported={pipSupported && !pipWin}
      onClose={() => setOpen(false)}
      onToggleTheater={() => setTheater((v) => !v)}
      onDocPip={() => void openDocPip()}
    />
  ) : null;

  return (
    <>
      <div
        data-vc-live-corner
        className={cn(
          "fixed bottom-4 left-4 z-[55] flex flex-col-reverse items-start gap-2 sm:bottom-5 sm:left-5",
          open
            ? theater
              ? "w-[min(56rem,calc(100vw-1.25rem))]"
              : "w-[min(28rem,calc(100vw-1.5rem))] sm:w-[min(34rem,calc(100vw-2.5rem))]"
            : "w-[min(17.5rem,calc(100vw-2rem))]",
          "transition-[opacity,transform,width] duration-300 ease-out",
          pastHero || pipWin
            ? "pointer-events-none translate-y-3 opacity-0"
            : "pointer-events-none translate-y-0 opacity-100",
        )}
        aria-hidden={pastHero || Boolean(pipWin) || undefined}
      >
        {!open && <LivePill stream={twitch} onOpen={() => setOpen(true)} />}
        <AnimatePresence>{open && !pipWin ? stageNode : null}</AnimatePresence>
      </div>
      {pipWin && open && stageNode
        ? createPortal(
            <div className="flex h-screen w-screen flex-col bg-espresso p-2">{stageNode}</div>,
            pipWin.document.body,
          )
        : null}
    </>
  );
}

function LivePill({ stream, onOpen }: { stream: LiveStream; onOpen: () => void }) {
  const { t } = useI18n();
  const live = stream.kind === "live";
  const label = live ? t("live.lastLive") : t("live.lastVod");
  const brand = t("live.twitch");

  return (
    <button
      type="button"
      onClick={onOpen}
      className="pointer-events-auto inline-flex max-w-full items-center gap-1.5 rounded-full bg-roast/90 py-1 pr-2.5 pl-2 text-left shadow-[0_12px_32px_-16px_rgba(226, 85, 255,0.55)] ring-1 ring-caramel/35 backdrop-blur-md transition-[transform,filter] duration-200 ease-out hover:-translate-y-0.5 active:scale-[0.97] hover:ring-caramel/60"
      aria-label={t("live.pillAria", { name: stream.displayName, platform: brand })}
    >
      <span className="relative flex size-2 shrink-0" aria-hidden>
        {live && (
          <span className="absolute inline-flex size-full rounded-full bg-ember opacity-70 motion-safe:animate-ping" />
        )}
        <span className={`relative m-auto size-1.5 rounded-full ${live ? "bg-ember" : "bg-sand"}`} />
      </span>
      <span className="text-[0.68rem] font-semibold tracking-[0.12em] text-caramel uppercase">{label}</span>
    </button>
  );
}

function LiveStage({
  stream,
  theater,
  pipSupported,
  onClose,
  onToggleTheater,
  onDocPip,
}: {
  stream: LiveStream;
  theater: boolean;
  pipSupported: boolean;
  onClose: () => void;
  onToggleTheater: () => void;
  onDocPip: () => void;
}) {
  const { t, locale } = useI18n();
  const titleId = useId();
  const live = stream.kind === "live";
  const href = externalUrl(stream.url, "twitch");
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeRef.current?.focus();
  }, []);

  return (
    <motion.section
      role="dialog"
      aria-modal="false"
      aria-labelledby={titleId}
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 8 }}
      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
      className="pointer-events-auto w-full overflow-hidden rounded-2xl bg-gradient-to-b from-caramel/15 to-roast shadow-[0_24px_60px_-28px_rgba(226, 85, 255,0.4)] ring-1 ring-caramel/45"
    >
      <header className="flex items-start gap-2.5 px-3 pt-2.5 pb-1.5">
        <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg bg-caramel/15 text-ember ring-1 ring-caramel/25">
          <Radio className="size-3.5" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[0.62rem] font-semibold tracking-[0.18em] text-caramel uppercase">
            {live ? t("live.lastLive") : t("live.lastVod")}
          </p>
          <h2 id={titleId} className="truncate font-display text-lg leading-tight font-semibold text-crema">
            {stream.displayName}
          </h2>
        </div>
        {pipSupported ? (
          <button
            type="button"
            onClick={onDocPip}
            aria-label="Picture-in-Picture"
            title="Finestra sempre in primo piano"
            className="rounded-full bg-crema/8 p-2 text-crema ring-1 ring-sand/25 transition hover:bg-crema/12"
          >
            <PictureInPicture2 className="size-4" aria-hidden />
          </button>
        ) : null}
        <button
          type="button"
          onClick={onToggleTheater}
          aria-label={theater ? "Riduci player" : "Ingrandisci player"}
          title={theater ? "Riduci" : "Ingrandisci"}
          className="rounded-full bg-crema/8 p-2 text-crema ring-1 ring-sand/25 transition hover:bg-crema/12"
        >
          {theater ? <Minimize2 className="size-4" aria-hidden /> : <Maximize2 className="size-4" aria-hidden />}
        </button>
        <button
          ref={closeRef}
          type="button"
          onClick={onClose}
          aria-label={t("live.close")}
          className="rounded-full bg-crema/8 p-2 text-crema ring-1 ring-sand/25 transition hover:bg-crema/12"
        >
          <X className="size-4" aria-hidden />
        </button>
      </header>

      <TwitchPlayer key={stream.id} stream={stream} />

      <div className="space-y-1.5 px-3 pt-2 pb-3">
        {stream.title && <p className="line-clamp-2 text-xs text-crema/90">{stream.title}</p>}
        <p className="text-[0.7rem] text-sand">
          {stream.category ? `${stream.category} · ` : ""}
          <span className="lining-nums">{countLine(locale, stream, t)}</span>
        </p>
        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
          {href && (
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-caramel to-ember px-2.5 py-1 text-xs font-semibold text-ink transition-[transform,filter] duration-200 ease-out hover:-translate-y-0.5 active:scale-[0.97]"
            >
              {t("live.openTwitch")}
              <ExternalLink className="size-3.5" aria-hidden />
            </a>
          )}
        </div>
      </div>
    </motion.section>
  );
}

function Poster({ stream, children }: { stream: LiveStream; children?: ReactNode }) {
  return (
    <div className="relative aspect-video w-full bg-espresso">
      {stream.thumbnailUrl ? (
        <Image src={stream.thumbnailUrl} alt="" fill sizes="(max-width: 640px) 90vw, 32rem" className="object-cover" unoptimized />
      ) : (
        <div className="size-full bg-[radial-gradient(circle_at_30%_20%,rgba(226, 85, 255,0.28),transparent_55%)]" />
      )}
      {children}
    </div>
  );
}

function PlayPlate({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="absolute inset-0 flex items-center justify-center bg-espresso/25"
    >
      <span className="flex size-14 items-center justify-center rounded-full bg-gradient-to-r from-caramel to-ember text-ink shadow-[0_16px_40px_-12px_rgba(226, 85, 255,0.8)] ring-1 ring-crema/30 transition hover:scale-105">
        <Play className="ml-0.5 size-6 fill-current" aria-hidden />
      </span>
    </button>
  );
}

function TwitchPlayer({ stream }: { stream: LiveStream }) {
  const { t } = useI18n();
  const [on, setOn] = useState(false);
  const src = on && stream.embedUrl ? withEmbedParent(stream.embedUrl) : "";

  if (!stream.embedUrl) return <Poster stream={stream} />;

  return (
    <Poster stream={stream}>
      {!on && <PlayPlate label={t("live.play")} onClick={() => setOn(true)} />}
      {on && (
        <div className="absolute inset-0 overflow-hidden bg-espresso">
          {/*
            Niente scale da 400×225: Twitch sceglieva bitrate basso e il PiP si vedeva sgranato.
            Iframe a tutta l’area aspect-video → qualità come un player normale (+ FS nativo Twitch).
          */}
          <iframe
            key={stream.id}
            src={src}
            title={t("live.playerTwitch")}
            className="absolute inset-0 size-full border-0"
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
            referrerPolicy="origin-when-cross-origin"
          />
        </div>
      )}
    </Poster>
  );
}

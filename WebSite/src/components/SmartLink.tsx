"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion } from "motion/react";
import { useEffect, useState, type ComponentProps, type MouseEvent, type PointerEvent } from "react";
import { useDeviceFx } from "@/components/effects/DeviceFxProvider";
import { reportSiteEvent } from "@/lib/site-report";
import { navProbeSnapshot, startNavProbe } from "@/lib/nav-probe";
import { rewriteHubLegacyHref } from "@/lib/hub-legacy";
import { stripLocale, useUrlLocale, withLocale } from "@/lib/locale-path";
import { isDiscordActivity } from "@/lib/discordActivity";
import { markNavigation } from "@/lib/device-fx";

type Props = Omit<ComponentProps<"a">, "href"> & { href: string };

/** Un solo fallback hard-nav attivo: click rapidi non devono lasciar scattare assign verso path vecchi. */
let softFailTimer = 0;
let softTickTimer = 0;

function clearSoftFallback() {
  if (softFailTimer) window.clearTimeout(softFailTimer);
  if (softTickTimer) window.clearInterval(softTickTimer);
  softFailTimer = 0;
  softTickTimer = 0;
}

/** Barra finale sul percorso, mai dopo ?query o #ancora (es. /pack/?slug=x resta così, non /pack/?slug=x/). */
function withTrailingSlash(path: string) {
  const raw = String(path || "/");
  const at = raw.search(/[?#]/);
  let p = at >= 0 ? raw.slice(0, at) : raw;
  const rest = at >= 0 ? raw.slice(at) : "";
  if (!p) p = "/";
  if (p !== "/" && !p.endsWith("/")) p = `${p}/`;
  return p + rest;
}

function pathKey(href: string) {
  try {
    const u = new URL(href, typeof location !== "undefined" ? location.origin : "https://www.vinili.xyz");
    /* la lingua nell'indirizzo (/en/…) non conta: è la stessa pagina */
    const p = withTrailingSlash(stripLocale(u.pathname || "/"));
    return `${p}${u.search}${u.hash}`;
  } catch {
    return href;
  }
}

/** Stesso path HTML, solo `?` / `#` diversi → tab hub, non nuova pagina. */
function samePathQueryOnly(a: string, b: string): boolean {
  try {
    const origin = typeof location !== "undefined" ? location.origin : "https://www.vinili.xyz";
    const ua = new URL(a, origin);
    const ub = new URL(b, origin);
    const pa = withTrailingSlash(stripLocale(ua.pathname || "/"));
    const pb = withTrailingSlash(stripLocale(ub.pathname || "/"));
    return pa === pb && (ua.search !== ub.search || ua.hash !== ub.hash);
  } catch {
    return false;
  }
}

/**
 * Percorsi interni (`/…`) → navigazione client (Link); URL esterni → `<a>`.
 * Hard assign solo se dopo ~12s la SPA non ha mosso l’URL (niente reload aggressivo).
 * Prima erano 4s: su telefono la prima apertura di una pagina spesso ci mette di più,
 * e il sito ricaricava tutto invece di aspettare (sembrava che il menu "non portasse").
 *
 * localeSoftNav1: Next soft-nav verso `/it/faq/` (o `/en/…`) finisce in 404 perché l’export
 * statico ha solo `/faq/`. Il Link usa il path italiano; i18n rimette la lingua con replaceState.
 * Hard reload / nuova scheda usano l’URL con lingua (rewrite nginx).
 */
const HARD_FALLBACK_MS_DESKTOP = 12_000;
const HARD_FALLBACK_MS_TOUCH = 4_000;
/** Se entro questo tempo i dati della pagina nuova (index.txt) non sono nemmeno arrivati, inutile aspettare 12 s. */
const NO_DATA_FALLBACK_MS_DESKTOP = 3_500;
/** Su telefono 3,5 s sembrano «il link non fa niente»; poi un hard load sembra un «torna indietro». */
const NO_DATA_FALLBACK_MS_TOUCH = 1_100;

/**
 * App installata su iPhone/iPad: lì Safari lascia appesa la richiesta dei dati della pagina nuova
 * (log del sito: "dati mai arrivati", stili caricati, telefono fermo) e ogni cambio pagina restava bloccato 12 s.
 * In quell'app i link fanno un caricamento normale della pagina, che invece funziona.
 */
function isIosInstalledApp() {
  try {
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
    if (!ios) return false;
    return window.matchMedia("(display-mode: standalone)").matches || Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
  } catch {
    return false;
  }
}

/** Telefono / tablet: soft-nav Next sull’export statico al primo tocco spesso non parte (prefetch ancora spento). */
function isCoarsePointer() {
  try {
    if (window.matchMedia("(pointer: coarse)").matches) return true;
    if ((navigator.maxTouchPoints || 0) > 0 && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)) return true;
  } catch {
    /* ignore */
  }
  return false;
}

function hardFallbackMs() {
  return isCoarsePointer() ? HARD_FALLBACK_MS_TOUCH : HARD_FALLBACK_MS_DESKTOP;
}

function noDataFallbackMs() {
  return isCoarsePointer() ? NO_DATA_FALLBACK_MS_TOUCH : NO_DATA_FALLBACK_MS_DESKTOP;
}

function beginHardHold() {
  try {
    document.documentElement.classList.add("vc-route-hold");
    document.documentElement.classList.add("vc-boot-hold");
  } catch {
    /* ignore */
  }
}

/**
 * I dati della pagina di destinazione sono arrivati? (path senza lingua)
 * Next 16 li chiede a pezzi (`/faq/__next.faq.__PAGE__.txt`, non solo `/faq/index.txt`) e spesso li ha già
 * precaricati prima del clic: prima si cercava solo index.txt dopo il clic, quindi ogni cambio pagina
 * più lento di 3,5 s (pagina pesante, PC impegnato) finiva in una ricarica completa «da sola».
 */
function pageDataArrived(destBare: string) {
  try {
    const path = withTrailingSlash(stripLocale(new URL(destBare, location.origin).pathname || "/"));
    return performance.getEntriesByType("resource").some((e) => {
      const name = e.name.split("?")[0] || "";
      return name.endsWith(".txt") && new URL(name).pathname.startsWith(path) && !new URL(name).pathname.slice(path.length).includes("/");
    });
  } catch {
    return true;
  }
}

/** Dopo un fake-404 si preferisce il caricamento completo, ma solo per un po' (prima: per tutta la sessione). */
const PREFER_HARD_MS = 10 * 60_000;
function preferHardNav() {
  try {
    const at = Number(sessionStorage.getItem("vc-prefer-hard-nav") || 0);
    return at > 1 && Date.now() - at < PREFER_HARD_MS;
  } catch {
    return false;
  }
}

/**
 * Precaricamento dei link: acceso solo dopo la misura del dispositivo e poi mai più spento.
 * Prima partiva acceso (valore di partenza), la misura lo spegneva dopo un attimo e Next annullava a metà
 * il precaricamento dei link visibili (Wiki, Sponsor nella barra): quella pagina restava «incastrata»,
 * il clic non faceva niente e dopo qualche secondo il sito ricaricava tutto.
 */
let prefetchArmed = false;
function usePrefetchOnce() {
  const { caps, ready } = useDeviceFx();
  const want = ready && caps.prefetch;
  const [on, setOn] = useState(() => prefetchArmed);
  useEffect(() => {
    if (want && !on) {
      prefetchArmed = true;
      setOn(true);
    }
  }, [want, on]);
  return on;
}

export function SmartLink({ href: rawHref, onClick, onPointerDown, ...rest }: Props) {
  const prefetch = usePrefetchOnce();
  const router = useRouter();
  const urlLocale = useUrlLocale();
  /* soft-nav Next = path italiano; href “vero” con lingua per hard load / nuova scheda.
   * Prima togli lingua, poi path legacy hub → ?t= (così SoftLink non apre stub come pagine). */
  const stripped = rawHref.startsWith("/") ? stripLocale(rawHref) : rawHref;
  const rewritten = stripped.startsWith("/") ? rewriteHubLegacyHref(stripped) : stripped;
  const bare = rewritten.startsWith("/") ? withTrailingSlash(rewritten) : rewritten;
  const hrefLocale = rewritten.startsWith("/") ? withLocale(bare, urlLocale) : rewritten;
  const href = bare;

  if (!href.startsWith("/")) {
    return <a href={href} onClick={onClick} {...rest} />;
  }

  const handleClick = (e: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(e);
    if (e.defaultPrevented) return;
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;

    const destSoft = href;
    const destHard = hrefLocale;
    const destKey = pathKey(destSoft);
    const fromKey = pathKey(`${location.pathname}${location.search}${location.hash}`);
    if (destKey === fromKey) return;

    clearSoftFallback();

    /*
     * Hub tab (`/dashboard/?t=`, `/vetrina/?t=scheda`, `/quiz/?view=`…): stesso HTML, solo query.
     * Hard-nav / fallback SoftLink ricaricano tutta la pagina — qui solo router.replace.
     */
    const fromHere = `${location.pathname}${location.search}${location.hash}`;
    if (samePathQueryOnly(destSoft, fromHere)) {
      e.preventDefault();
      markNavigation();
      try {
        sessionStorage.setItem("vc-pwa-inapp-nav", String(Date.now()));
      } catch {
        /* ignore */
      }
      try {
        router.replace(destSoft, { scroll: false });
      } catch {
        try {
          window.history.replaceState(null, "", destSoft);
        } catch {
          /* ignore */
        }
      }
      return;
    }

    /* Ancore (#articolo): soft-nav Next spesso non scrolla.
       Hard load sul path italiano (export statico): /it/terms/ su Pages può rompersi. */
    if (destSoft.includes("#") && !isDiscordActivity()) {
      e.preventDefault();
      markNavigation();
      try {
        sessionStorage.setItem("vc-pwa-inapp-nav", String(Date.now()));
      } catch {
        /* ignore */
      }
      location.assign(destSoft);
      return;
    }

    /* Attività Discord: un hard reload uccide READY dell'SDK (una sola handshake per iframe). */
    const inActivity = isDiscordActivity();
    const touch = isCoarsePointer();
    /*
     * iOS PWA, oppure telefono prima che il prefetch sia armato: soft-nav al primo tocco
     * resta ferma (nessun index.txt in volo) → sembra che «non cambia pagina».
     */
    if (!inActivity && (isIosInstalledApp() || (touch && !prefetchArmed))) {
      e.preventDefault();
      try {
        sessionStorage.setItem("vc-pwa-inapp-nav", String(Date.now()));
      } catch {
        /* ignore */
      }
      markNavigation();
      beginHardHold();
      location.assign(destHard);
      return;
    }

    /*
     * Soft-nav Next (export statico) a volte monta NotFound su pagine vere: dopo un fake-404 recente,
     * caricamento completo (per 10 minuti). Anche la Home ora cambia pagina senza ricaricare tutto:
     * se dovesse uscire la 404 finta, il controllo qui sotto la carica per intero.
     * Sito aggiornato mentre la scheda era in secondo piano (pwa-health-boot): pagina intera al clic,
     * così i file nuovi arrivano senza ricariche sotto gli occhi.
     */
    const deployStale = Boolean((window as Window & { __vcDeployStale?: number }).__vcDeployStale);
    const preferHard = preferHardNav() || deployStale;
    if (!inActivity && preferHard) {
      e.preventDefault();
      try {
        sessionStorage.setItem("vc-pwa-inapp-nav", String(Date.now()));
      } catch {
        /* ignore */
      }
      markNavigation();
      beginHardHold();
      location.assign(destHard);
      return;
    }

    markNavigation();
    startNavProbe(fromKey, destSoft, pathKey);
    const clickedAt = performance.now();
    try {
      /* pwaInAppNav1: navigazione dentro l'app — la home non deve "riprendere" la pagina di prima */
      sessionStorage.setItem("vc-pwa-inapp-nav", String(Date.now()));
    } catch {
      /* ignore */
    }

    if (inActivity) {
      /* Soft-nav only: niente location.assign di fallback */
      return;
    }

    const noDataMs = noDataFallbackMs();
    const hardMs = hardFallbackMs();

    softTickTimer = window.setInterval(() => {
      const now = pathKey(`${location.pathname}${location.search}${location.hash}`);
      /* soft-nav arrivata ma ha montato NotFound (URL ok, schermata 404) → hard load */
      if (now !== fromKey) {
        if (now === destKey && document.getElementById("vc-404-title")) {
          try {
            sessionStorage.setItem("vc-prefer-hard-nav", String(Date.now()));
          } catch {
            /* ignore */
          }
          reportSiteEvent("nav-reload", `soft-nav → 404 finta, ricarico ${destHard}`, {
            from: fromKey,
            online: navigator.onLine,
            ...(navProbeSnapshot() || {}),
          });
          clearSoftFallback();
          beginHardHold();
          try {
            location.assign(destHard);
          } catch {
            /* ignore */
          }
          return;
        }
        /* URL mosso e non è 404: ok */
        if (!document.getElementById("vc-404-title")) return clearSoftFallback();
        /* URL mosso ma 404 ancora in paint: aspetta un attimo */
        if (performance.now() - clickedAt > 1_200) return clearSoftFallback();
        return;
      }
      /* dati della pagina mai arrivati: si carica subito la pagina invece di aspettare 12 s */
      if (performance.now() - clickedAt > noDataMs && !pageDataArrived(destSoft)) {
        reportSiteEvent("nav-reload", `dati della pagina mai arrivati dopo ${noDataMs / 1000}s, carico ${destHard}`, {
          from: fromKey,
          online: navigator.onLine,
          ...(navProbeSnapshot() || {}),
        });
        clearSoftFallback();
        beginHardHold();
        try {
          location.assign(destHard);
        } catch {
          /* ignore */
        }
      }
    }, 80);

    softFailTimer = window.setTimeout(() => {
      softFailTimer = 0;
      if (softTickTimer) {
        window.clearInterval(softTickTimer);
        softTickTimer = 0;
      }
      const now = pathKey(`${location.pathname}${location.search}${location.hash}`);
      if (now !== fromKey) return;
      /* Soft nav bloccata: hard load verso la destinazione cliccata (mai verso home a caso). */
      /* nel log del sito: quante volte succede e su che dispositivi (telefoni lenti?) */
      reportSiteEvent("nav-reload", `navigazione ferma dopo ${hardMs / 1000}s, ricarico ${destHard}`, {
        from: fromKey,
        online: navigator.onLine,
        conn: (navigator as Navigator & { connection?: { effectiveType?: string } }).connection?.effectiveType || null,
        ...(navProbeSnapshot() || {}),
      });
      beginHardHold();
      try {
        location.assign(destHard);
      } catch {
        /* ignore */
      }
    }, hardMs);
  };

  /* appena tocchi il link la pagina inizia a caricare (anche dove il precaricamento è spento) */
  const handlePointerDown = (e: PointerEvent<HTMLAnchorElement>) => {
    onPointerDown?.(e);
    if (!prefetch) {
      try {
        router.prefetch(href);
      } catch {
        /* ignore */
      }
    }
  };

  /* null = comportamento normale di Next (pagine statiche: precarica tutto); false = niente */
  return <Link href={href} prefetch={prefetch ? null : false} onClick={handleClick} onPointerDown={handlePointerDown} {...rest} />;
}

export const MotionLink = motion.create(SmartLink);

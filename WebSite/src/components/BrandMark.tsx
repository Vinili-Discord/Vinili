"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useSitePathname } from "@/lib/locale-path";
import { cn } from "@/lib/cn";
import { SmartLink } from "./SmartLink";
import { HeaderNameMarquee } from "./effects/HeaderNameMarquee";

/* versione piccola (80 px, WebP) servita dal sito: il logo si vede a 40 px, il PNG originale pesava 33 KB */
const FALLBACK = "/logo-disco-80.webp";
/* stesso simbolo animato: 80 px, ~170 KB, una volta sola in cache */
const ANIMATED = "/logo-animato-80.webp";
/* stesso nome del server Discord («🛸 V I N I L I 🪐 • …»): finché non arriva quello vero */
const FALLBACK_NAME = "🛸 V I N I L I 🪐";
/* Ombra scura: le lucine di Natale dietro l’header trasparente non “mangiano” il bianco. */
const NAME_CLS =
  "min-w-0 font-sans text-sm font-medium uppercase leading-none tracking-[0.04em] text-crema [font-variant-ligatures:none] [text-shadow:0_1px_2px_rgba(8,4,18,0.95),0_0_14px_rgba(8,4,18,0.75)]";
const TAG_CLS =
  "mt-0.5 min-w-0 font-sans text-[0.62rem] font-medium uppercase leading-none tracking-[0.12em] text-crema/50 [font-variant-ligatures:none] [text-shadow:0_1px_2px_rgba(8,4,18,0.9)]";
/**
 * Dingbat Unicode (U+26xx/27xx): senza VS16 (U+FE0F) il browser li disegna come testo
 * monocolore (es. ❄ bianco invece di ❄️ emoji). Santa 🎅 non serve VS16.
 */
function withEmojiPresentation(ch: string): string {
  const cp = ch.codePointAt(0) ?? 0;
  if (cp >= 0x2600 && cp <= 0x27bf) return `${ch}\uFE0F`;
  return ch;
}

/**
 * Discord usa lettere “decorative” (es. ɑ al posto di a) che con `uppercase`
 * diventano glifi fuori dal subset Inter → tofu/quadratino.
 * Tiene tutte le emoji del nome (🛸🪐, quelle di Natale…): cambiano con la stagione.
 */
function scrubDiscordText(raw: string): string {
  return String(raw || "")
    .replace(/\u0251/g, "a") // ɑ
    .replace(/\u2C6D/g, "A") // Ɑ
    /* Togli ZWSP + text-style VS15; FE0F lo rimettiamo sotto dove serve. */
    .replace(/[\u200B-\u200D\uFE0E\uFE0F]/g, "")
    .normalize("NFKC")
    .normalize("NFC")
    .replace(/\p{Extended_Pictographic}/gu, (ch) => withEmojiPresentation(ch))
    .replace(/\s+/g, " ")
    .trim();
}

/** Pezzi della riga sotto (dopo •) da non mostrare nel brand del sito. */
function scrubBrandTagline(raw: string): string {
  return String(raw || "")
    .replace(/\p{Extended_Pictographic}️?/gu, "")
    .split(/\s*[•·|]\s*/)
    .map((p) => p.trim())
    .filter((p) => p && !/^evento\s+star\s*wars$/i.test(p) && !/^star\s*wars$/i.test(p))
    .join(" • ")
    .replace(/\s+/g, " ")
    .trim();
}

function splitGuildBrand(raw: string): { main: string; tagline: string } {
  const cleaned = scrubDiscordText(raw);
  const cut = cleaned.indexOf("•");
  const left = (cut > 0 ? cleaned.slice(0, cut) : cleaned).trim();
  /* riga sotto: solo parole (le emoji stanno nel nome); niente «Evento Star Wars» */
  const right = scrubBrandTagline(cut > 0 ? cleaned.slice(cut + 1) : "");
  if (/vinili\s*&\s*caff|vinyls|v\s*i\s*n\s*y\s*l\s*s/i.test(left)) {
    /* \uFE0F opzionale: emoji dingbat (❄️) altrimenti il match sul suffix fallisce. */
    const prefix = (left.match(/^(?:\p{Extended_Pictographic}\uFE0F?\s*)+/u) || [""])[0];
    const suffix = (left.match(/(?:\s*\p{Extended_Pictographic}\uFE0F?)+$/u) || [""])[0];
    const main = `${prefix}VINILI${suffix}`.replace(/\s+/g, " ").trim();
    return {
      main: main || FALLBACK_NAME,
      tagline: right,
    };
  }
  return { main: left || FALLBACK_NAME, tagline: right };
}

/**
 * Logo guild Discord (GIF animata se il server ce l’ha) + wordmark.
 * Niente rotazione CSS: l’animazione è quella del logo Discord.
 * `navUnderline`: home = linea sempre; altre pagine = solo hover.
 */
export function BrandMark({ className, navUnderline }: { className?: string; navUnderline?: boolean }) {
  const pathname = useSitePathname() || "/";
  const [icon, setIcon] = useState(ANIMATED);
  const [main, setMain] = useState(FALLBACK_NAME);
  const [tagline, setTagline] = useState("");
  const isHome = pathname === "/" || pathname === "";
  const boxRef = useRef<HTMLSpanElement>(null);
  /* nome largo quanto la riga sotto (fin dove c'è spazio): si allargano le lettere */
  const [nameSpacing, setNameSpacing] = useState<number | null>(null);

  useLayoutEffect(() => {
    const box = boxRef.current;
    if (!box || !tagline) {
      setNameSpacing(null);
      return;
    }
    const misura = (text: string, cls: string, ls?: string) => {
      const s = document.createElement("span");
      s.className = cls;
      s.style.cssText = `position:absolute;visibility:hidden;white-space:nowrap;${ls ? `letter-spacing:${ls};` : ""}`;
      s.textContent = text;
      box.appendChild(s);
      const w = s.getBoundingClientRect().width;
      s.remove();
      return w;
    };
    const fit = () => {
      const avail = box.clientWidth;
      if (!avail) return;
      const target = Math.min(misura(tagline, TAG_CLS), avail) - 2;
      const base = misura(main, NAME_CLS, "0px");
      const chars = Array.from(main).length;
      if (chars < 2 || target <= base) {
        setNameSpacing(null);
        return;
      }
      /* non oltre ~0.5em: con poco testo sotto le lettere resterebbero troppo larghe */
      setNameSpacing(Math.min((target - base) / chars, 7));
    };
    fit();
    const ro = typeof ResizeObserver === "function" ? new ResizeObserver(fit) : null;
    ro?.observe(box);
    void document.fonts?.ready.then(fit);
    return () => ro?.disconnect();
  }, [main, tagline]);

  useEffect(() => {
    let alive = true;
    fetch("/discord-invite.json", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (!alive || !j) return;
        const guild = j.guild || j;
        const gName = String(guild?.name || "").trim();
        if (gName) {
          const parts = splitGuildBrand(gName);
          setMain(parts.main);
          setTagline(parts.tagline);
        }
        /* il logo del sito è il simbolo senza sfondo (quello con la scena del periodo resta solo su Discord):
           dall'invito prendiamo soltanto il nome del server */
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const underline = navUnderline ? (isHome ? "always" : "hover") : false;

  return (
    <SmartLink
      href="/"
      className={cn("group relative z-[1] flex h-10 min-w-0 items-center gap-2", className)}
      aria-current={isHome ? "page" : undefined}
    >
      { }
      {/* simbolo animato (i solchi girano), sempre: è piccolo e lento, come l'icona animata del server.
          Fermo solo se l'animato non carica. */}
      <img
        key={icon}
        src={icon}
        alt=""
        width={40}
        height={40}
        className="size-10 shrink-0 object-contain drop-shadow-[0_0_10px_rgba(226,85,255,0.35)]"
        onError={() => setIcon(FALLBACK)}
      />
      {/* nome e, sotto, le parole del server (anche da telefono): se non ci stanno scorrono */}
      <span
        ref={boxRef}
        className="flex min-w-0 max-w-[11rem] flex-col justify-center gap-0.5 overflow-hidden sm:max-w-[16rem] xl:max-w-[19rem]"
      >
        <HeaderNameMarquee
          text={main}
          underline={underline}
          className={NAME_CLS}
          style={nameSpacing != null ? { letterSpacing: `${nameSpacing}px` } : undefined}
        />
        {tagline ? (
          /* riga sotto lunga (es. «Evento Star Wars • Italia • Social • Gaming»): scorre per leggerla tutta */
          <HeaderNameMarquee
            text={tagline}
            className={TAG_CLS}
          />
        ) : null}
      </span>
    </SmartLink>
  );
}

"use client";

import { useEffect, useState } from "react";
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

/** Solo «V I N I L I» (+ emoji di stagione ai lati): niente Star Wars / tagline. */
function brandMainOnly(raw: string): string {
  const cleaned = scrubDiscordText(raw);
  const left = (cleaned.split(/[•·]/)[0] || cleaned).split("|")[0].trim();
  const prefix = (left.match(/^(?:\p{Extended_Pictographic}\uFE0F?\s*)+/u) || [""])[0];
  const suffix = (left.match(/(?:\s*\p{Extended_Pictographic}\uFE0F?)+$/u) || [""])[0];
  if (/v\s*i\s*n\s*i\s*l\s*i|vinili|vinyls/i.test(left)) {
    return `${prefix}V I N I L I${suffix}`.replace(/\s+/g, " ").trim() || FALLBACK_NAME;
  }
  return FALLBACK_NAME;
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
  const isHome = pathname === "/" || pathname === "";

  useEffect(() => {
    let alive = true;
    fetch("/discord-invite.json", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (!alive || !j) return;
        const guild = j.guild || j;
        const gName = String(guild?.name || "").trim();
        if (gName) setMain(brandMainOnly(gName));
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
      <span className="flex min-w-0 max-w-[11rem] items-center overflow-hidden sm:max-w-[16rem] xl:max-w-[19rem]">
        <HeaderNameMarquee text={main} underline={underline} className={NAME_CLS} />
      </span>
    </SmartLink>
  );
}

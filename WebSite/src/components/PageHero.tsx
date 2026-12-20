"use client";

import { motion } from "motion/react";
import {
  HeroBackdrop,
  HERO_ATMO_BAND,
  HERO_ATMO_VIDEO,
  HERO_ATMO_VIDEO_MOBILE,
} from "@/components/HeroBackdrop";
import { useReducedMotionSafe } from "@/lib/use-reduced-motion-safe";

const ease = [0.22, 1, 0.36, 1] as const;

/** Testata pagine interne: stessa atmosfera della home, crop più stretto (no card / no testo finto). */
export function PageHero({
  kicker,
  title,
  accent,
  text,
  icon,
  imageSrc = HERO_ATMO_BAND,
  imageSrcMobile,
  videoSrc = HERO_ATMO_VIDEO,
  videoSrcMobile = HERO_ATMO_VIDEO_MOBILE,
  tone = "site",
  compact = false,
}: {
  kicker: string;
  title: string;
  accent?: string;
  text?: string;
  icon?: React.ReactNode;
  imageSrc?: string;
  imageSrcMobile?: string;
  videoSrc?: string | null;
  videoSrcMobile?: string | null;
  tone?: "site" | "evento";
  /** Hero basso: meno padding e titolo più piccolo (minigiochi). */
  compact?: boolean;
}) {
  const reduce = useReducedMotionSafe();
  const isEvento = tone === "evento";
  return (
    <section
      data-compact={compact ? "" : undefined}
      className={
        compact
          ? "vc-page-hero relative isolate overflow-x-hidden pb-4 pt-24 sm:pb-5 sm:pt-28"
          : "vc-page-hero relative isolate overflow-x-hidden pb-20 pt-36 sm:pb-28 sm:pt-44"
      }
    >
      <HeroBackdrop
        poster={isEvento ? imageSrc : imageSrc || HERO_ATMO_BAND}
        posterMobile={imageSrcMobile}
        videoSrc={isEvento ? null : videoSrc}
        videoSrcMobile={isEvento ? null : videoSrcMobile}
        priority
        imgClassName="size-full object-cover opacity-55 sm:opacity-60"
        objectPosition={isEvento ? "center" : "50% 42%"}
      />
      <div
        className="absolute inset-0 -z-10"
        style={{
          background: isEvento
            ? [
                "radial-gradient(ellipse 80% 50% at 50% -5%, rgba(120,160,255,0.14), transparent 55%)",
                "linear-gradient(to bottom, rgba(5,7,15,0.45), rgba(10,16,32,0.78) 50%, rgba(5,7,15,0.94) 82%, #05070f)",
              ].join(", ")
            : [
                "radial-gradient(ellipse 90% 45% at 50% 0%, rgba(226, 85, 255,0.16), transparent 55%)",
                "linear-gradient(to bottom, rgba(11, 6, 23,0.5) 0%, rgba(11, 6, 23,0.78) 42%, rgba(11, 6, 23,0.94) 78%, #0b0617 100%)",
              ].join(", "),
        }}
      />

      <div className="scheme-dark mx-auto max-w-4xl px-6 text-center">
        <motion.p
          initial={reduce ? false : { y: 12, opacity: 0 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, ease }}
          className={
            isEvento
              ? "inline-flex items-center gap-2 rounded-full bg-black/50 px-4 py-1.5 text-[0.65rem] font-semibold uppercase tracking-[0.26em] text-[#e4c76b] ring-1 ring-[#c9a227]/35"
              : "inline-flex items-center gap-2 rounded-full bg-crema/10 px-4 py-1.5 text-xs font-medium uppercase tracking-[0.25em] text-sand shadow-[inset_0_1px_0_rgba(243, 236, 255,0.08)] ring-1 ring-sand/30 backdrop-blur-md"
          }
        >
          <span className={isEvento ? "text-[#f0d78c] [&>svg]:size-3.5" : "text-ember [&>svg]:size-3.5"}>
            {icon}
          </span>{" "}
          {kicker}
        </motion.p>
        <h1
          className={
            isEvento
              ? "mx-auto mt-6 max-w-4xl text-balance font-display text-5xl font-semibold leading-[1.12] tracking-tight text-[#f0e6c8] sm:text-7xl"
              : compact
                ? "mx-auto mt-3 max-w-4xl text-balance font-display text-3xl font-semibold leading-[1.15] text-crema sm:text-4xl"
                : "mx-auto mt-6 max-w-4xl text-balance font-display text-5xl font-semibold leading-[1.15] text-crema sm:text-7xl"
          }
        >
          {title}
          {accent ? (
            <>
              {" "}
              <span className={isEvento ? "italic text-[#e4c76b]" : "italic text-sand"}>{accent}</span>
            </>
          ) : null}
        </h1>
        {text ? (
          <motion.p
            initial={reduce ? false : { y: 10, opacity: 0 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.08, duration: 0.5, ease }}
            className={
              isEvento
                ? "mx-auto mt-5 max-w-[38rem] text-pretty text-lg leading-relaxed text-[#f0e6c8]/72"
                : compact
                  ? "mx-auto mt-2 max-w-[38rem] text-pretty text-sm leading-snug text-crema/70"
                  : "mx-auto mt-5 max-w-[38rem] text-pretty text-lg leading-relaxed text-crema/80"
            }
          >
            {text}
          </motion.p>
        ) : null}
      </div>
    </section>
  );
}

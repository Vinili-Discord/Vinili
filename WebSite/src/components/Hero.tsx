"use client";

import { useEffect, useRef, useState } from "react";
import { motion, useScroll, useTransform } from "motion/react";
import { useReducedMotionSafe } from "@/lib/use-reduced-motion-safe";
import { useInViewFx } from "@/lib/use-in-view-fx";
import { useRichFx } from "@/components/effects/DeviceFxProvider";
import { isGeckoEngine } from "@/lib/device-fx";
import { ChevronDown, Sparkles } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { useI18n } from "@/lib/i18n";
import { HeroBackdrop } from "./HeroBackdrop";
import { HeroStage } from "./HeroStage";
import { GradientText, Magnet } from "./react-bits";
import { RotatingText } from "./ui/rotating-text";

const EMBERS = Array.from({ length: 8 }, (_, i) => ({
  left: `${(i * 37 + 11) % 100}%`,
  size: 3 + ((i * 7) % 4),
  delay: (i * 0.9) % 7,
  duration: 9 + ((i * 5) % 7),
  drift: (i % 2 ? 1 : -1) * (10 + ((i * 13) % 30)),
}));

const ease = [0.22, 1, 0.36, 1] as const;

type WelcomePayload = {
  ok?: boolean;
  badge?: string;
  i18nKey?: string;
  gender?: string;
};

export function Hero() {
  const { t, locale } = useI18n();
  const { ready, token } = useAuth();
  const [welcome, setWelcome] = useState(t("home.welcome"));
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end start"] });
  const bgY = useTransform(scrollYProgress, [0, 1], ["0%", "16%"]);
  const fade = useTransform(scrollYProgress, [0.6, 0.98], [1, 0]);
  const reduce = useReducedMotionSafe();
  const richFx = useRichFx();
  const heroInView = useInViewFx(ref, { rootMargin: "10% 0px", threshold: 0.08 });
  const [gecko, setGecko] = useState(false);
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
    setGecko(isGeckoEngine());
  }, []);
  /* Chromium: spegne embers/bob fuori viewport; Gecko: niente loop Infinity. */
  const liveFx = mounted && !reduce && richFx && !gecko && heroInView;
  /* parallax solo in vista: altrimenti useScroll tiene vivo il frame loop Motion */
  const scrollFx = mounted && !reduce && richFx && !gecko && heroInView;

  useEffect(() => {
    if (!ready) return;
    if (!token) {
      setWelcome(t("home.welcome"));
      return;
    }
    let alive = true;
    fetch("/webhooks/site-welcome-pronouns", {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
      cache: "no-store",
    })
      .then((r) => r.json())
      .then((j: WelcomePayload) => {
        if (!alive) return;
        const key = String(j?.i18nKey || "").trim();
        if (key === "home.welcomeM" || key === "home.welcomeF" || key === "home.welcome") {
          setWelcome(t(key));
          return;
        }
        const badge = String(j?.badge || "").trim();
        if (badge) {
          setWelcome(badge);
          return;
        }
        setWelcome(t("home.welcome"));
      })
      .catch(() => {
        if (alive) setWelcome(t("home.welcome"));
      });
    return () => {
      alive = false;
    };
  }, [ready, token, locale, t]);

  return (
    <section ref={ref} data-vc-hero className="relative isolate flex min-h-dvh items-center overflow-hidden pt-24">
      <motion.div style={scrollFx ? { y: bgY } : undefined} className="absolute inset-0 -z-20">
        <HeroBackdrop priority imgClassName="size-full scale-[1.08] object-cover" objectPosition="55% 40%" />
      </motion.div>
      <div className="vc-hero-veil absolute inset-0 -z-10" aria-hidden />

      {mounted && liveFx && (
        <div className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
          {EMBERS.map((e, i) => (
            <motion.span
              key={i}
              className="absolute bottom-0 rounded-full bg-ember shadow-[0_0_12px_3px_rgba(95, 230, 255,0.55)]"
              style={{ left: e.left, width: e.size, height: e.size }}
              initial={{ transform: "translate3d(0px, 0px, 0px)", opacity: 0 }}
              animate={{ transform: `translate3d(${e.drift}px, -95vh, 0px)`, opacity: [0, 0.85, 0.85, 0] }}
              transition={{ duration: e.duration, delay: e.delay, repeat: Infinity, ease: "easeOut" }}
            />
          ))}
        </div>
      )}

      <motion.div
        style={scrollFx ? { opacity: fade } : undefined}
        className="scheme-dark mx-auto grid w-full max-w-6xl items-center gap-10 px-6 pb-24 lg:grid-cols-[minmax(0,0.92fr)_minmax(0,1.08fr)] lg:gap-10"
      >
        <div className="@container min-w-0 text-center lg:text-left">
          <motion.p
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, ease }}
            className="inline-flex max-w-full flex-nowrap items-center gap-2 whitespace-nowrap rounded-full bg-crema/10 px-4 py-1.5 text-xs font-medium uppercase tracking-[0.25em] text-sand shadow-[inset_0_1px_0_rgba(243,236,255,0.08)] ring-1 ring-sand/30 backdrop-blur-md"
          >
            <Sparkles className="size-3.5 shrink-0 text-ember" />
            {t("home.badgeLead")}{" "}
            <RotatingText words={t("home.badgeWords").split("|")} className="text-ember" />
          </motion.p>

          {/* speedLcp1: niente opacity 0 sui testi in cima (LCP). h1 `block` sotto al badge; stessa famiglia tipografica, pesi diversi. */}
          <motion.h1
            initial={{ y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1, duration: 0.9, ease }}
            className="mt-8 block w-full font-display font-semibold leading-none tracking-tight"
          >
            <span className="inline-flex max-w-full flex-nowrap items-baseline justify-center whitespace-nowrap text-[clamp(2.6rem,10.5cqw,4.85rem)] lg:justify-start">
              <span className="font-display text-[0.92em] font-medium italic leading-none tracking-[-0.02em] text-sand">
                {welcome}
              </span>
              <span className="font-display text-[0.92em] font-medium italic leading-none tracking-[-0.02em] text-sand">
                {"\u00A0"}
              </span>
              <GradientText className="pb-[0.05em] pr-[0.04em] pt-[0.06em] text-[1em] font-semibold italic leading-none tracking-tight text-crema drop-shadow-[0_2px_24px_rgba(226,85,255,0.2)]">
                Vinili
              </GradientText>
            </span>
          </motion.h1>

          <motion.p
            initial={reduce ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.22, duration: 0.7, ease }}
            className="mx-auto mt-5 max-w-xl text-pretty text-base leading-relaxed text-crema/80 sm:text-lg lg:mx-0 lg:mt-6"
          >
            {t("home.lead")}
          </motion.p>

          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.4, duration: 0.8, ease }}
            className="mt-10 flex flex-wrap items-center justify-center gap-3 lg:justify-start"
          >
            <Magnet strength={0.32} padding={56}>
              <a
                href="#esplora"
                className="inline-flex rounded-full bg-crema/8 px-6 py-3.5 font-semibold text-crema ring-1 ring-crema/25 transition-[transform,background-color,color,box-shadow] duration-200 ease-out hover:bg-crema/14 hover:ring-sand/40 active:scale-[0.97]"
              >
                {t("home.exploreCta")}
              </a>
            </Magnet>
          </motion.div>
        </div>

        {/* Card promo reale: Turntable + Entra (CTA Discord primaria) */}
        <HeroStage className="lg:justify-self-end" />
      </motion.div>

      <motion.a
        href="#numeri"
        aria-label={t("home.scroll")}
        className="absolute bottom-6 left-1/2 flex -translate-x-1/2 flex-col items-center gap-1.5 text-sand transition-colors hover:text-crema"
        animate={liveFx ? { transform: ["translateY(0px)", "translateY(8px)", "translateY(0px)"] } : { transform: "translateY(0px)" }}
        transition={liveFx ? { duration: 2.2, repeat: Infinity, ease: "easeInOut" } : { duration: 0 }}
      >
        <span className="text-[0.68rem] font-semibold uppercase tracking-[0.28em] text-caramel/90">
          {t("home.scrollHint")}
        </span>
        <span className="flex size-9 items-center justify-center rounded-full bg-crema/8 ring-1 ring-sand/25">
          <ChevronDown className="size-5" />
        </span>
      </motion.a>
    </section>
  );
}

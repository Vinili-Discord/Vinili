"use client";

import { motion } from "motion/react";
import { Bot, PartyPopper, TrendingUp } from "lucide-react";
import { WHY } from "@/lib/site";
import { useI18n } from "@/lib/i18n";
import { Reveal } from "./Reveal";
import { GlareHover, ScrollFloat, ShinyText, TrueFocus } from "./react-bits";
import { Spotlight } from "./ui/spotlight-card";

const ICONS = [TrendingUp, PartyPopper, Bot];

export function Why() {
  const { t } = useI18n();
  return (
    <section id="perche" className="mx-auto max-w-6xl scroll-mt-28 px-6 py-20 sm:py-24">
      <Reveal className="mb-12 max-w-2xl">
        <p className="text-xs font-semibold uppercase tracking-[0.3em] text-caramel">
          <ShinyText speed={4.2}>{t("why.kicker")}</ShinyText>
        </p>
        <div className="mt-3 space-y-1">
          <ScrollFloat
            className="my-0 font-display text-4xl font-semibold leading-tight text-balance sm:text-5xl"
            textClassName="font-display text-4xl font-semibold sm:text-5xl"
            stagger={0.012}
            distance={42}
            offset={["start 95%", "start 68%"]}
          >
            {t("why.title")}
          </ScrollFloat>
          <TrueFocus
            sentence={t("why.titleEm")}
            className="font-display text-4xl italic text-sand sm:text-5xl [&_*]:!duration-300"
            intervalMs={1400}
          />
        </div>
      </Reveal>

      <div className="grid gap-4 md:grid-cols-3 md:gap-5">
        {WHY.map((w, i) => {
          const Icon = ICONS[i];
          return (
            <Reveal key={w.n} delay={i * 0.12}>
              <GlareHover className="h-full rounded-3xl" glareColor="rgba(243, 236, 255,0.28)">
                <motion.article
                  whileHover="hover"
                  className="group/spot group relative h-full overflow-hidden rounded-3xl bg-gradient-to-b from-caramel/[0.14] via-roast to-espresso p-7 ring-1 ring-sand/15 transition-[box-shadow,ring-color] duration-300 hover:ring-caramel/35 hover:shadow-[0_24px_50px_-28px_rgba(226, 85, 255,0.55)] light:from-caramel/[0.2] light:via-roast light:to-mocha/55 light:ring-sand/28 light:hover:ring-caramel/45 light:hover:shadow-[0_24px_50px_-22px_rgba(176,23,217,0.4)]"
                >
                  <Spotlight />
                  <motion.div
                    variants={{ hover: { x: -28, y: 10, rotate: 90 } }}
                    transition={{ type: "spring", stiffness: 120, damping: 16 }}
                    className="absolute -right-20 -top-20 size-48 rounded-full bg-[repeating-radial-gradient(circle,#0b0705_0_1.5px,#22133f_1.5px_3px)] shadow-[0_10px_30px_rgba(0,0,0,0.6)] ring-1 ring-sand/20"
                  >
                    <div className="absolute inset-[36%] rounded-full bg-gradient-to-br from-caramel to-ember" />
                    <div className="absolute inset-[48%] rounded-full bg-espresso" />
                  </motion.div>

                  <div className="relative inline-flex size-12 items-center justify-center rounded-2xl bg-caramel/20 text-ember ring-1 ring-caramel/35">
                    <Icon className="size-6" />
                  </div>
                  <span className="absolute bottom-4 right-6 font-display text-7xl font-semibold lining-nums text-caramel/[0.12]">
                    {w.n}
                  </span>
                  <h3 className="relative mt-5 font-display text-3xl font-semibold">{t(w.titleKey)}</h3>
                  <p className="relative mt-3 leading-relaxed text-crema/70">{t(w.textKey)}</p>
                </motion.article>
              </GlareHover>
            </Reveal>
          );
        })}
      </div>
    </section>
  );
}

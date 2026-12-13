"use client";

import { Children, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { motion, useScroll, useTransform, type MotionValue } from "motion/react";
import { useReducedMotionSafe } from "@/lib/use-reduced-motion-safe";
import { useDeviceFx } from "@/components/effects/DeviceFxProvider";
import { cn } from "@/lib/cn";

type ScrollOffset = NonNullable<Parameters<typeof useScroll>[0]>["offset"];

type Props = {
  children: ReactNode;
  className?: string;
  textClassName?: string;
  scrollContainerRef?: RefObject<HTMLElement | null>;
  stagger?: number;
  distance?: number;
  /** Range Motione `useScroll` — più stretto = animazione più rapida allo scroll. */
  offset?: ScrollOffset;
};

/* stessa curva di prima (GSAP power2.out) */
const easeOut = (t: number) => 1 - (1 - t) * (1 - t);

/** Una lettera: sale e compare nel suo pezzo di scorrimento (come la timeline GSAP con stagger). */
function FloatChar({
  char,
  progress,
  from,
  to,
  lift,
}: {
  char: string;
  progress: MotionValue<number>;
  from: number;
  to: number;
  lift: number;
}) {
  const opacity = useTransform(progress, [from, to], [0, 1], { ease: easeOut });
  const y = useTransform(progress, [from, to], [lift, 0], { ease: easeOut });
  const yPct = useTransform(y, (v) => `${v}%`);
  return (
    <motion.span data-char className="inline-block will-change-transform" style={{ opacity, y: yPct }}>
      {char}
    </motion.span>
  );
}

/**
 * React Bits · ScrollFloat (TS+TW): testo che sale allo scroll.
 * Prima con GSAP ScrollTrigger, che però teneva un ciclo di fotogrammi infinito su tutte le pagine.
 * Ora Motion `useScroll`: lavora solo quando la pagina scorre (stesso effetto, lettera per lettera).
 */
export function ScrollFloat({
  children,
  className,
  textClassName,
  scrollContainerRef,
  stagger = 0.03,
  distance = 100,
  offset = ["start 92%", "start 58%"] as ScrollOffset,
}: Props) {
  const containerRef = useRef<HTMLHeadingElement>(null);
  const reduce = useReducedMotionSafe();
  const { allowMotion, ready } = useDeviceFx();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const text = useMemo(() => {
    const parts = Children.toArray(children);
    return parts.every((p) => typeof p === "string" || typeof p === "number") ? parts.join("") : null;
  }, [children]);

  const { scrollYProgress } = useScroll({
    target: containerRef,
    container: scrollContainerRef,
    offset,
  });

  const animate = mounted && text !== null && !reduce && !(ready && !allowMotion);
  const lift = Math.max(40, distance * 0.8);

  let split: ReactNode = null;
  if (text !== null) {
    const words = text.split(/(\s+)/);
    const total = Array.from(text.replace(/\s+/g, "")).length;
    /* durata 1 per lettera, partenze sfalsate di `stagger` (come tl.to(..., { stagger, duration: 1 })) */
    const span = 1 + stagger * Math.max(0, total - 1);
    let idx = 0;
    split = words.map((word, wi) =>
      word.trim() === "" ? (
        word
      ) : (
        <span key={`w${wi}`} className="inline-block whitespace-nowrap">
          {Array.from(word).map((char, ci) => {
            const i = idx++;
            if (!animate) {
              return (
                <span key={`c${wi}-${ci}`} data-char className="inline-block">
                  {char}
                </span>
              );
            }
            const from = (i * stagger) / span;
            const to = (i * stagger + 1) / span;
            return <FloatChar key={`c${wi}-${ci}`} char={char} progress={scrollYProgress} from={from} to={to} lift={lift} />;
          })}
        </span>
      ),
    );
  }

  return (
    <h2 ref={containerRef} className={cn("relative overflow-hidden pb-[0.3em]", className)}>
      {text !== null ? <span className="sr-only">{text}</span> : null}
      <span className={cn("inline-block leading-snug", textClassName)} aria-hidden={text !== null ? true : undefined}>
        {split ?? children}
      </span>
    </h2>
  );
}

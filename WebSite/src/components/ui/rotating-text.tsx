"use client";

import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { useRichFx } from "@/components/effects/DeviceFxProvider";
import { cn } from "@/lib/cn";

/**
 * Rotating Text (da React Bits): parola che cambia, lettere dal basso.
 * Larghezza = parola corrente (niente buco della parola più lunga); `mode="wait"` evita il fantasma.
 */
export function RotatingText({ words, interval = 2400, className }: { words: string[]; interval?: number; className?: string }) {
  const rich = useRichFx();
  const [i, setI] = useState(0);
  const list = useMemo(() => words.map((w) => String(w || "").trim()).filter(Boolean), [words]);

  useEffect(() => {
    if (!rich || list.length < 2) return;
    const id = window.setInterval(() => setI((n) => (n + 1) % list.length), interval);
    return () => window.clearInterval(id);
  }, [rich, list.length, interval]);

  const word = list[i] || "";
  return (
    <motion.span
      layout
      transition={{ type: "spring", stiffness: 320, damping: 32 }}
      className={cn("relative inline-flex overflow-hidden align-bottom", className)}
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.span key={word} className="inline-flex whitespace-pre" layout="position">
          <span className="sr-only">{word}</span>
          {Array.from(word).map((ch, k) => (
            <motion.span
              key={`${word}-${k}`}
              aria-hidden
              initial={{ y: "110%", opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: "-120%", opacity: 0 }}
              transition={{ type: "spring", stiffness: 380, damping: 28, delay: k * 0.025 }}
              className="inline-block"
            >
              {ch === " " ? "\u00a0" : ch}
            </motion.span>
          ))}
        </motion.span>
      </AnimatePresence>
    </motion.span>
  );
}

"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import { useTheme, type ThemePref } from "@/lib/theme";
import { cn } from "@/lib/cn";
import { AnimatedThemeToggler } from "./magicui/animated-theme-toggler";

const PREFS: { id: ThemePref; label: string; icon: typeof Sun }[] = [
  { id: "light", label: "Chiaro", icon: Sun },
  { id: "dark", label: "Scuro", icon: Moon },
  { id: "auto", label: "Auto", icon: Monitor },
];

/** Switch chiaro/scuro con reveal Magic UI (View Transitions). */
export function ThemeSwitch({ className }: { className?: string }) {
  return <AnimatedThemeToggler className={className} variant="circle" duration={480} />;
}

/** Three-way light / dark / auto (for user menu or footer). */
export function ThemePrefRow({ className, variant = "default" }: { className?: string; variant?: "default" | "minecraft" }) {
  const { pref, setPref } = useTheme();
  const mc = variant === "minecraft";
  return (
    <div
      className={cn(
        mc
          ? "flex items-center gap-1 border-2 border-[#1a1a1a] bg-black/35 p-1"
          : "flex items-center gap-1 rounded-xl bg-crema/6 p-1 ring-1 ring-sand/12",
        className,
      )}
      role="radiogroup"
      aria-label="Tema"
    >
      {PREFS.map(({ id, label, icon: Icon }) => {
        const on = pref === id;
        return (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={label}
            title={label}
            onClick={() => setPref(id)}
            className={cn(
              "flex flex-1 items-center justify-center gap-1.5 px-2 py-1.5 transition-colors",
              mc
                ? cn(
                    "mc-ui text-base",
                    on
                      ? "bg-[var(--mc-grass)]/30 text-[var(--mc-gold)]"
                      : "text-[#c8e8ff]/70 hover:bg-white/5 hover:text-[#c8e8ff]",
                  )
                : cn(
                    "rounded-lg text-xs font-medium",
                    on ? "bg-caramel/20 text-ember ring-1 ring-caramel/30" : "text-crema/55 hover:bg-crema/8 hover:text-crema",
                  ),
            )}
          >
            <Icon className="size-3.5" />
            <span className="hidden min-[380px]:inline">{label}</span>
          </button>
        );
      })}
    </div>
  );
}

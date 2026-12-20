"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Pipette } from "lucide-react";
import { cn } from "@/lib/cn";

type Swatch = { id: string; label: string; hex: string };

type Props = {
  value: string;
  swatches: Swatch[];
  onChange: (hex: string, swatchId?: string) => void;
  selectedId?: string | null;
  className?: string;
  size?: "sm" | "md";
};

function normalizeHex(h: string) {
  const v = h.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(v)) return v;
  if (/^#[0-9a-f]{3}$/.test(v)) return `#${v[1]}${v[1]}${v[2]}${v[2]}${v[3]}${v[3]}`;
  return "#d4a24a";
}

function hexToHsv(hex: string) {
  const n = normalizeHex(hex).slice(1);
  const r = parseInt(n.slice(0, 2), 16) / 255;
  const g = parseInt(n.slice(2, 4), 16) / 255;
  const b = parseInt(n.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  if (d) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  const s = max === 0 ? 0 : d / max;
  return { h, s, v: max };
}

function hsvToHex(h: number, s: number, v: number) {
  const c = v * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = v - c;
  let r = 0;
  let g = 0;
  let b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  const to = (n: number) =>
    Math.round((n + m) * 255)
      .toString(16)
      .padStart(2, "0");
  return `#${to(r)}${to(g)}${to(b)}`;
}

/** Palette + picker HSV custom (niente dialog OS). */
export function AlberoColorPicker({
  value,
  swatches,
  onChange,
  selectedId,
  className,
  size = "md",
}: Props) {
  const hex = normalizeHex(value);
  const dim = size === "sm" ? "size-7" : "size-8";
  const customActive = !selectedId || !swatches.some((s) => s.id === selectedId);
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const hsv = hexToHsv(hex);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function setHsv(next: Partial<{ h: number; s: number; v: number }>) {
    const h = next.h ?? hsv.h;
    const s = next.s ?? hsv.s;
    const v = next.v ?? hsv.v;
    onChange(hsvToHex(h, s, v));
  }

  return (
    <div ref={rootRef} className={cn("relative flex flex-wrap items-center gap-2", className)}>
      {swatches.map((s) => {
        const on = selectedId === s.id;
        return (
          <button
            key={s.id}
            type="button"
            aria-label={s.label}
            aria-pressed={on}
            title={s.label}
            onClick={() => {
              setOpen(false);
              onChange(s.hex, s.id);
            }}
            className={cn(
              dim,
              "rounded-full shadow-sm transition ring-offset-2 ring-offset-[#140b28]",
              on ? "ring-2 ring-[#5fe6ff]" : "ring-1 ring-white/15 hover:ring-[#5fe6ff]/50",
            )}
            style={{ background: s.hex }}
          />
        );
      })}
      <button
        type="button"
        aria-label="Colore personalizzato"
        aria-expanded={open}
        aria-controls={panelId}
        title="Colore personalizzato"
        onClick={() => setOpen((v) => !v)}
        className={cn(
          dim,
          "relative inline-flex items-center justify-center overflow-hidden rounded-full bg-[conic-gradient(from_0deg,#c23b4a,#d4a24a,#2f7a55,#4a7fb8,#7a4a9a,#d46a9a,#c23b4a)] shadow-sm ring-offset-2 ring-offset-[#140b28]",
          customActive || open ? "ring-2 ring-[#5fe6ff]" : "ring-1 ring-white/20",
        )}
      >
        <span className="pointer-events-none absolute inset-[3px] rounded-full bg-[#140b28]" aria-hidden />
        <span className="pointer-events-none absolute inset-[7px] rounded-full" style={{ background: hex }} aria-hidden />
        <Pipette className="relative z-[1] size-3 text-[#f3ecff] drop-shadow" aria-hidden />
      </button>

      {open ? (
        <div
          id={panelId}
          role="dialog"
          aria-label="Selettore colore"
          className="absolute bottom-[calc(100%+0.5rem)] left-0 z-30 w-[min(100%,17.5rem)] rounded-2xl bg-[#1a1030] p-3 shadow-[0_20px_50px_rgba(0,0,0,0.55)] ring-1 ring-[#5fe6ff]/25"
        >
          <div
            className="relative h-36 w-full cursor-crosshair touch-none overflow-hidden rounded-xl"
            style={{ background: `hsl(${hsv.h} 100% 50%)` }}
            onPointerDown={(e) => {
              const el = e.currentTarget;
              el.setPointerCapture(e.pointerId);
              const move = (ev: PointerEvent) => {
                const r = el.getBoundingClientRect();
                const s = Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width));
                const v = 1 - Math.min(1, Math.max(0, (ev.clientY - r.top) / r.height));
                setHsv({ s, v });
              };
              move(e.nativeEvent);
              const up = () => {
                el.releasePointerCapture(e.pointerId);
                el.removeEventListener("pointermove", move);
                el.removeEventListener("pointerup", up);
              };
              el.addEventListener("pointermove", move);
              el.addEventListener("pointerup", up);
            }}
          >
            <div className="absolute inset-0 bg-gradient-to-r from-white to-transparent" />
            <div className="absolute inset-0 bg-gradient-to-t from-black to-transparent" />
            <span
              className="pointer-events-none absolute size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow"
              style={{ left: `${hsv.s * 100}%`, top: `${(1 - hsv.v) * 100}%`, background: hex }}
            />
          </div>

          <label className="mt-3 block">
            <span className="sr-only">Tonalità</span>
            <input
              type="range"
              min={0}
              max={360}
              value={Math.round(hsv.h)}
              onChange={(e) => setHsv({ h: Number(e.target.value) })}
              className="albero-hue h-2.5 w-full cursor-pointer appearance-none rounded-full"
              style={{
                background:
                  "linear-gradient(90deg,#f00,#ff0,#0f0,#0ff,#00f,#f0f,#f00)",
              }}
            />
          </label>

          <div className="mt-3 flex items-center gap-2">
            <span className="size-8 shrink-0 rounded-lg ring-1 ring-white/20" style={{ background: hex }} />
            <input
              value={hex}
              onChange={(e) => {
                const v = e.target.value.trim();
                if (/^#[0-9a-fA-F]{6}$/.test(v) || /^#[0-9a-fA-F]{3}$/.test(v)) onChange(normalizeHex(v));
              }}
              spellCheck={false}
              className="min-w-0 flex-1 rounded-xl bg-black/40 px-3 py-2 font-mono text-xs uppercase text-[#f3ecff] outline-none ring-1 ring-white/15 focus:ring-[#5fe6ff]/50"
              aria-label="Hex"
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}

"use client";

import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import { RotateCw, Trash2 } from "lucide-react";
import { cn } from "@/lib/cn";
import { colorMeta, type AlberoColor, type AlberoDesign } from "@/lib/albero";
import { paintAlberoStroke, type AlberoShape, type AlberoStickerInstance } from "@/lib/alberoDesign";
import { getAlberoSticker } from "@/lib/alberoStickerCatalog";
import { AlberoStickerIcon } from "@/components/albero/AlberoStickerIcon";

type LabelPatch = Partial<
  Pick<AlberoDesign, "label" | "labelX" | "labelY" | "labelScale" | "labelRotate">
>;
type StickerPatch = Partial<Pick<AlberoStickerInstance, "x" | "y" | "s" | "r">>;

type DragState = {
  t: "label" | "sticker";
  mode: "move" | "scale" | "rot";
  i: number;
  x: number;
  y: number;
  lx: number;
  ly: number;
  ls: number;
  lr: number;
};

const STICKER_CORNERS = [
  "left-0 top-0 -translate-x-1/2 -translate-y-1/2",
  "right-0 top-0 translate-x-1/2 -translate-y-1/2",
  "left-0 bottom-0 -translate-x-1/2 translate-y-1/2",
  "right-0 bottom-0 translate-x-1/2 translate-y-1/2",
] as const;

type Props = {
  color: AlberoColor;
  design?: AlberoDesign | null;
  displayName: string;
  avatarUrl?: string | null;
  anonymous?: boolean;
  selected?: boolean;
  className?: string;
  preview?: boolean;
  /** Nasconde i tratti (es. mentre disegni su canvas dedicato). */
  hideStrokes?: boolean;
  /** Box testo trascinabile (tab Dettagli). */
  labelInteractive?: boolean;
  onLabelChange?: (patch: LabelPatch) => void;
  /** Sticker con gizmo (tab Decorazioni). */
  stickerInteractive?: boolean;
  onStickerRemove?: (index: number) => void;
  onStickerChange?: (index: number, patch: StickerPatch) => void;
};

/**
 * Path in viewBox 0..100 — cima a y≈18 (attacco gancio), corpo centrato.
 * Il gancio SVG (y 2→18) è saldato alla cima.
 */
export const SHAPE_PATHS: Record<AlberoShape, string> = {
  sfera: "M50 90 C30 90 16 74 16 54 C16 34 30 18 50 18 C70 18 84 34 84 54 C84 74 70 90 50 90 Z",
  stella:
    "M50 18 L56.5 39.5 L79 40.2 L61 53.5 L67.5 76 L50 63.5 L32.5 76 L39 53.5 L21 40.2 L43.5 39.5 Z",
  cuore:
    "M50 92 C 24 74 8 54 14 34 C 18 20 32 16 42 26 C 46 32 48 36 50 42 C 52 36 54 32 58 26 C 68 16 82 20 86 34 C 92 54 76 74 50 92 Z",
  goccia: "M50 18 C50 18 82 48 82 66 C82 80 68 90 50 90 C32 90 18 80 18 66 C18 48 50 18 50 18 Z",
  diamante: "M50 18 L84 54 L50 90 L16 54 Z",
};

/** Punto d’appoggio del cappuccio (cima forma). Il cuore poggia nel solco, non in aria. */
const CAP_SEAT: Record<AlberoShape, { top: string; lift: string }> = {
  sfera: { top: "18%", lift: "-74%" },
  goccia: { top: "18%", lift: "-74%" },
  diamante: { top: "18%", lift: "-74%" },
  stella: { top: "18%", lift: "-74%" },
  cuore: { top: "40%", lift: "-68%" },
};

function shade(hex: string, amount: number) {
  const n = hex.replace("#", "");
  if (n.length !== 6) return hex;
  const adj = (c: number) => Math.max(0, Math.min(255, Math.round(c + amount * 255)));
  const r = adj(parseInt(n.slice(0, 2), 16));
  const g = adj(parseInt(n.slice(2, 4), 16));
  const b = adj(parseInt(n.slice(4, 6), 16));
  return `#${r.toString(16).padStart(2, "0")}${g.toString(16).padStart(2, "0")}${b.toString(16).padStart(2, "0")}`;
}

function fillBackground(design: AlberoDesign | null | undefined, baseHex: string, metaHex: string) {
  if (!design) return `linear-gradient(145deg, ${metaHex}, #140c08 125%)`;
  const accent = design.patternColor || "#f0d9a0";
  if (design.pattern === "righe") {
    return `repeating-linear-gradient(135deg, ${baseHex} 0 9px, ${accent}99 9px 15px)`;
  }
  return `linear-gradient(160deg, ${shade(baseHex, 0.18)} 0%, ${baseHex} 42%, ${shade(baseHex, -0.35)} 100%)`;
}

function finishOverlay(finish: AlberoDesign["finish"]): CSSProperties {
  if (finish === "opaca") {
    return {
      background: "rgba(18, 8, 12, 0.28)",
      mixBlendMode: "multiply",
      boxShadow: "inset 0 0 22px rgba(0,0,0,0.45)",
    };
  }
  if (finish === "glitter") {
    return {
      backgroundImage:
        "radial-gradient(circle at 28% 18%, rgba(255,255,255,0.22), transparent 36%), linear-gradient(160deg, rgba(255,236,180,0.12), transparent 50%)",
      mixBlendMode: "soft-light",
    };
  }
  if (finish === "metallizzata") {
    return {
      backgroundImage:
        "linear-gradient(115deg, transparent 22%, rgba(255,255,255,0.5) 48%, transparent 68%), linear-gradient(200deg, rgba(255,255,255,0.12), transparent 40%)",
      mixBlendMode: "soft-light",
    };
  }
  return {
    backgroundImage: "radial-gradient(circle at 30% 22%, rgba(255,255,255,0.42), transparent 46%)",
    mixBlendMode: "soft-light",
  };
}

function patternOverlay(design: AlberoDesign | null | undefined): CSSProperties | null {
  if (!design || design.pattern === "tinta" || design.pattern === "fiocchi") return null;
  const accent = design.patternColor || "#f0d9a0";
  if (design.pattern === "righe") {
    return {
      backgroundImage: `repeating-linear-gradient(135deg, transparent 0 7px, ${accent}cc 7px 13px)`,
      mixBlendMode: "overlay",
      opacity: 0.92,
    };
  }
  return null;
}

function fontFamily(font?: AlberoDesign["labelFont"]) {
  if (font === "elegante") return "Georgia, 'Times New Roman', serif";
  if (font === "moderno") return "ui-sans-serif, system-ui, sans-serif";
  return "ui-rounded, 'Trebuchet MS', sans-serif";
}

/** Fiocco di neve a 6 bracci. */
function SnowflakeGlyph({ color }: { color: string }) {
  return (
    <g stroke={color} strokeWidth="1.35" strokeLinecap="round" fill="none">
      <path d="M0 -8 V8 M-6.9 -4 L6.9 4 M-6.9 4 L6.9 -4" />
      <path d="M0 -5.2 L-1.6 -7 M0 -5.2 L1.6 -7 M0 5.2 L-1.6 7 M0 5.2 L1.6 7" />
      <path d="M-4.5 -2.6 L-6.6 -2.2 M-4.5 -2.6 L-5.2 -4.6" />
      <path d="M4.5 2.6 L6.6 2.2 M4.5 2.6 L5.2 4.6" />
      <path d="M4.5 -2.6 L6.6 -2.2 M4.5 -2.6 L5.2 -4.6" />
      <path d="M-4.5 2.6 L-6.6 2.2 M-4.5 2.6 L-5.2 4.6" />
      <circle cx="0" cy="0" r="1.15" fill={color} stroke="none" />
    </g>
  );
}

function seeded(uid: string) {
  let s = 2166136261;
  for (let i = 0; i < uid.length; i++) s = Math.imul(s ^ uid.charCodeAt(i), 16777619);
  return () => {
    s = Math.imul(s ^ (s >>> 15), s | 1);
    s ^= s + Math.imul(s ^ (s >>> 7), s | 61);
    return ((s ^ (s >>> 14)) >>> 0) / 4294967296;
  };
}

function PoisMarks({ color, uid }: { color: string; uid: string }) {
  const dots: { x: number; y: number; r: number }[] = [];
  for (let row = 0; row < 9; row++) {
    for (let col = 0; col < 8; col++) {
      const x = 8 + col * 12.4 + (row % 2 ? 6.2 : 0);
      const y = 16 + row * 9.2;
      if (x < 7 || x > 93 || y < 17 || y > 91) continue;
      const r = 3.15 + ((col + row) % 3) * 0.28;
      dots.push({ x, y, r });
    }
  }
  return (
    <svg className="pointer-events-none absolute inset-0 size-full" viewBox="0 0 100 100" aria-hidden>
      <defs>
        <radialGradient id={`pois-hi-${uid}`} cx="32%" cy="28%" r="70%">
          <stop offset="0%" stopColor="#fffdf6" stopOpacity="0.7" />
          <stop offset="42%" stopColor={color} stopOpacity="1" />
          <stop offset="100%" stopColor={color} stopOpacity="1" />
        </radialGradient>
      </defs>
      {dots.map((d, i) => (
        <g key={`${uid}-p${i}`}>
          <circle cx={d.x} cy={d.y} r={d.r + 0.35} fill="rgba(0,0,0,0.22)" />
          <circle cx={d.x} cy={d.y} r={d.r} fill={`url(#pois-hi-${uid})`} />
        </g>
      ))}
    </svg>
  );
}

function GlitterMarks({ uid }: { uid: string }) {
  const rnd = seeded(uid);
  const flakes = Array.from({ length: 86 }, (_, i) => {
    const x = 8 + rnd() * 84;
    const y = 16 + rnd() * 74;
    const s = 0.45 + rnd() * 1.35;
    const rot = rnd() * 360;
    const kind = i % 3;
    const gold = rnd() > 0.42;
    const o = 0.42 + rnd() * 0.58;
    return { x, y, s, rot, kind, gold, o };
  });
  return (
    <svg className="pointer-events-none absolute inset-0 size-full" viewBox="0 0 100 100" aria-hidden>
      {flakes.map((f, i) => (
        <g
          key={`${uid}-g${i}`}
          transform={`translate(${f.x} ${f.y}) rotate(${f.rot}) scale(${f.s})`}
          opacity={f.o}
          fill={f.gold ? "#ffe9a8" : "#fffef8"}
        >
          {f.kind === 0 ? (
            <path d="M0 -2.4 L0.55 -0.35 L2.4 0 L0.55 0.35 L0 2.4 L-0.55 0.35 L-2.4 0 L-0.55 -0.35 Z" />
          ) : f.kind === 1 ? (
            <rect x="-1.05" y="-1.05" width="2.1" height="2.1" transform="rotate(45)" />
          ) : (
            <circle r="0.85" />
          )}
        </g>
      ))}
    </svg>
  );
}

function SnowflakeMarks({ color, uid }: { color: string; uid: string }) {
  const spots = [
    [26, 30, 0.95, 8],
    [70, 26, 0.72, -12],
    [50, 46, 1.1, 18],
    [34, 64, 0.8, 4],
    [72, 62, 0.68, -20],
    [52, 76, 0.58, 10],
    [20, 50, 0.55, 28],
    [80, 44, 0.5, -16],
  ] as const;
  return (
    <svg className="pointer-events-none absolute inset-0 size-full" viewBox="0 0 100 100" aria-hidden>
      {spots.map(([x, y, s, rot], i) => (
        <g key={`${uid}-fl${i}`} transform={`translate(${x} ${y}) rotate(${rot}) scale(${s})`} opacity={0.92}>
          <SnowflakeGlyph color={color} />
        </g>
      ))}
    </svg>
  );
}

/** Cameo anonimo: silhouette + maschera, non icona UI. */
function AnonCameo({ gold = "#e8c56a", uid }: { gold?: string; uid: string }) {
  const sky = `anon-sky-${uid}`;
  const skin = `anon-skin-${uid}`;
  const gld = `anon-gold-${uid}`;
  return (
    <svg viewBox="0 0 100 100" className="size-full" aria-hidden>
      <defs>
        <radialGradient id={sky} cx="42%" cy="28%" r="72%">
          <stop offset="0%" stopColor="#3a2458" />
          <stop offset="55%" stopColor="#1a1028" />
          <stop offset="100%" stopColor="#0c0814" />
        </radialGradient>
        <linearGradient id={skin} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#2a1c18" />
          <stop offset="100%" stopColor="#140c0a" />
        </linearGradient>
        <linearGradient id={gld} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#fff1c4" />
          <stop offset="45%" stopColor={gold} />
          <stop offset="100%" stopColor="#8a5e16" />
        </linearGradient>
      </defs>
      <circle cx="50" cy="50" r="48" fill={`url(#${sky})`} />
      {/* spalle */}
      <ellipse cx="50" cy="92" rx="32" ry="18" fill={`url(#${skin})`} />
      <path d="M22 88 C28 70 38 64 50 64 C62 64 72 70 78 88" fill="#1a1014" />
      {/* collo + testa */}
      <ellipse cx="50" cy="58" rx="8" ry="10" fill="#1c1210" />
      <ellipse cx="50" cy="38" rx="18" ry="21" fill="#241614" />
      <ellipse cx="50" cy="36" rx="16.5" ry="19" fill="#1a1010" />
      {/* capelli */}
      <path
        d="M32 40 C30 22 40 14 50 14 C64 14 72 24 69 40 C66 28 58 22 50 22 C40 22 34 28 32 40 Z"
        fill="#0a0608"
      />
      {/* maschera veneziana */}
      <path
        d="M28 40 C32 32 40 30 50 30 C60 30 68 32 72 40 C70 46 62 50 50 50 C38 50 30 46 28 40 Z"
        fill={`url(#${gld})`}
      />
      <path
        d="M28 40 C32 34 40 32 50 32 C60 32 68 34 72 40 C69 37 60 35 50 35 C40 35 31 37 28 40 Z"
        fill="#fff6d0"
        opacity="0.35"
      />
      <ellipse cx="40" cy="40" rx="5.2" ry="4.2" fill="#12081c" />
      <ellipse cx="60" cy="40" rx="5.2" ry="4.2" fill="#12081c" />
      <path d="M45.5 41.5 H54.5" stroke="#8a5e16" strokeWidth="1.1" strokeLinecap="round" />
      <path d="M72 38 C80 32 78 22 70 24" fill="none" stroke={`url(#${gld})`} strokeWidth="2.2" strokeLinecap="round" />
      <circle cx="70" cy="23.5" r="2.1" fill="#fff1c4" />
      {/* alone */}
      <circle cx="50" cy="50" r="47" fill="none" stroke={gold} strokeWidth="1.4" opacity="0.45" />
    </svg>
  );
}

/** Disegna strokes con supporto gomma (destination-out). */
function StrokesCanvas({ strokes, className }: { strokes: AlberoDesign["strokes"]; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const parent = canvas.parentElement;
    const size = Math.max(64, Math.floor(parent?.clientWidth || 160));
    if (canvas.width !== size) {
      canvas.width = size;
      canvas.height = size;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, size, size);
    for (const stroke of strokes || []) paintAlberoStroke(ctx, stroke, size);
  }, [strokes]);

  return <canvas ref={ref} className={cn("pointer-events-none absolute inset-0 size-full", className)} aria-hidden />;
}

export function AlberoBaubleVisual({
  color,
  design,
  displayName,
  avatarUrl,
  anonymous,
  selected,
  className,
  preview,
  hideStrokes,
  labelInteractive,
  onLabelChange,
  stickerInteractive,
  onStickerRemove,
  onStickerChange,
}: Props) {
  const uid = useId().replace(/:/g, "");
  const meta = colorMeta(color);
  const baseHex = design?.colorHex || meta.hex;
  const shape = design?.shape || "sfera";
  const clipId = `alb-clip-${uid}`;
  const bg = useMemo(() => fillBackground(design, baseHex, meta.hex), [design, baseHex, meta.hex]);
  const overlay = useMemo(() => patternOverlay(design), [design]);
  const isAnon = Boolean(anonymous) || displayName === "Anonimo";
  const faceUrl = design?.image || (!isAnon && avatarUrl) || null;
  const labelText = design?.label?.trim() || "";
  const lx = design?.labelX ?? 0.5;
  const ly = design?.labelY ?? 0.52;
  const ls = design?.labelScale ?? 1;
  const lr = design?.labelRotate ?? 0;
  const dragRef = useRef<DragState | null>(null);
  const shellRef = useRef<HTMLSpanElement>(null);
  const [stickerSel, setStickerSel] = useState<number | null>(null);
  const [labelSel, setLabelSel] = useState(false);
  const stickerLenRef = useRef(0);
  const stickerCount = design?.stickers?.length ?? 0;
  const showLabelGizmo = Boolean(labelInteractive && labelSel && labelText);
  const showStickerGizmo = Boolean(stickerInteractive && stickerSel != null);

  useEffect(() => {
    if (!stickerInteractive) {
      setStickerSel(null);
      stickerLenRef.current = stickerCount;
      return;
    }
    if (stickerCount > stickerLenRef.current) setStickerSel(stickerCount - 1);
    else {
      setStickerSel((cur) => (cur != null && cur >= stickerCount ? (stickerCount ? stickerCount - 1 : null) : cur));
    }
    stickerLenRef.current = stickerCount;
  }, [stickerCount, stickerInteractive]);

  useEffect(() => {
    if (!labelInteractive) setLabelSel(false);
  }, [labelInteractive]);

  useEffect(() => {
    if (!labelText) setLabelSel(false);
  }, [labelText]);

  function clearSelection() {
    setStickerSel(null);
    setLabelSel(false);
  }

  function onShellPointerDown(e: ReactPointerEvent) {
    if (!labelInteractive && !stickerInteractive) return;
    /* click a vuoto (non su gizmo/testo/sticker) → togli selezione */
    if ((e.target as HTMLElement).closest("[data-alb-gizmo]")) return;
    clearSelection();
  }

  function onGizmoDown(mode: "move" | "scale" | "rot", e: ReactPointerEvent) {
    if (!labelInteractive || !onLabelChange) return;
    e.preventDefault();
    e.stopPropagation();
    setLabelSel(true);
    setStickerSel(null);
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragRef.current = { t: "label", mode, i: 0, x: e.clientX, y: e.clientY, lx, ly, ls, lr };
  }

  function onStickerGizmoDown(index: number, mode: "move" | "scale" | "rot", e: ReactPointerEvent) {
    if (!stickerInteractive || !onStickerChange) return;
    const st = design?.stickers?.[index];
    if (!st) return;
    e.preventDefault();
    e.stopPropagation();
    setStickerSel(index);
    setLabelSel(false);
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragRef.current = {
      t: "sticker",
      mode,
      i: index,
      x: e.clientX,
      y: e.clientY,
      lx: st.x,
      ly: st.y,
      ls: st.s,
      lr: st.r,
    };
  }

  function onGizmoMove(e: ReactPointerEvent) {
    const d = dragRef.current;
    if (!d) return;
    const box = shellRef.current?.getBoundingClientRect();
    if (!box) return;
    const cx = box.left + d.lx * box.width;
    const cy = box.top + d.ly * box.height;
    if (d.t === "label") {
      if (!onLabelChange) return;
      if (d.mode === "move") {
        const nx = Math.min(0.82, Math.max(0.18, d.lx + (e.clientX - d.x) / Math.max(1, box.width)));
        const ny = Math.min(0.82, Math.max(0.22, d.ly + (e.clientY - d.y) / Math.max(1, box.height)));
        onLabelChange({ labelX: nx, labelY: ny });
        return;
      }
      if (d.mode === "scale") {
        const a0 = Math.hypot(d.x - cx, d.y - cy);
        const a1 = Math.hypot(e.clientX - cx, e.clientY - cy);
        const next = Math.min(2.2, Math.max(0.45, d.ls * (a1 / Math.max(8, a0))));
        onLabelChange({ labelScale: next });
        return;
      }
      const a0 = Math.atan2(d.y - cy, d.x - cx);
      const a1 = Math.atan2(e.clientY - cy, e.clientX - cx);
      let deg = d.lr + ((a1 - a0) * 180) / Math.PI;
      if (deg > 180) deg -= 360;
      if (deg < -180) deg += 360;
      onLabelChange({ labelRotate: Math.round(deg) });
      return;
    }
    if (!onStickerChange) return;
    if (d.mode === "move") {
      const nx = Math.min(0.86, Math.max(0.14, d.lx + (e.clientX - d.x) / Math.max(1, box.width)));
      const ny = Math.min(0.86, Math.max(0.16, d.ly + (e.clientY - d.y) / Math.max(1, box.height)));
      onStickerChange(d.i, { x: nx, y: ny });
      return;
    }
    if (d.mode === "scale") {
      const a0 = Math.hypot(d.x - cx, d.y - cy);
      const a1 = Math.hypot(e.clientX - cx, e.clientY - cy);
      const next = Math.min(2.2, Math.max(0.3, d.ls * (a1 / Math.max(8, a0))));
      onStickerChange(d.i, { s: Math.round(next * 100) / 100 });
      return;
    }
    const a0 = Math.atan2(d.y - cy, d.x - cx);
    const a1 = Math.atan2(e.clientY - cy, e.clientX - cx);
    let deg = d.lr + ((a1 - a0) * 180) / Math.PI;
    deg = ((deg % 360) + 360) % 360;
    onStickerChange(d.i, { r: Math.round(deg) });
  }

  function onGizmoUp() {
    dragRef.current = null;
  }

  return (
    <span
      ref={shellRef}
      className={cn("relative block size-full overflow-visible", className)}
      style={{
        filter: selected ? "drop-shadow(0 0 6px rgba(95,230,255,0.65))" : undefined,
      }}
      onPointerDown={onShellPointerDown}
    >
      {/* Cappuccio corto: stesso metallo del colore pallina. */}
      <span
        className="pointer-events-none absolute left-1/2 z-30 w-[clamp(0.9rem,23%,2.75rem)] drop-shadow-[0_1px_1px_rgba(0,0,0,0.45)]"
        style={{ top: CAP_SEAT[shape].top, transform: `translate(-50%, ${CAP_SEAT[shape].lift})` }}
      >
        <svg viewBox="0 0 40 46" className="block w-full overflow-visible" aria-hidden>
          <defs>
            <linearGradient id={`cap-body-${uid}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={shade(baseHex, 0.42)} />
              <stop offset="38%" stopColor={shade(baseHex, 0.06)} />
              <stop offset="100%" stopColor={shade(baseHex, -0.42)} />
            </linearGradient>
            <linearGradient id={`cap-metal-${uid}`} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor={shade(baseHex, -0.38)} />
              <stop offset="18%" stopColor={shade(baseHex, 0.12)} />
              <stop offset="50%" stopColor={shade(baseHex, 0.5)} />
              <stop offset="82%" stopColor={shade(baseHex, 0.12)} />
              <stop offset="100%" stopColor={shade(baseHex, -0.38)} />
            </linearGradient>
            <linearGradient id={`cap-ring-${uid}`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor={shade(baseHex, 0.52)} />
              <stop offset="45%" stopColor={shade(baseHex, 0.08)} />
              <stop offset="100%" stopColor={shade(baseHex, -0.4)} />
            </linearGradient>
          </defs>
          <circle cx="20" cy="9" r="7.2" fill="none" stroke={shade(baseHex, -0.5)} strokeWidth="3.3" />
          <circle cx="20" cy="9" r="7.2" fill="none" stroke={`url(#cap-ring-${uid})`} strokeWidth="2.35" />
          <ellipse cx="17.6" cy="6.6" rx="2" ry="1.15" fill={shade(baseHex, 0.55)} opacity="0.55" />
          <path
            d="M18.2 16.2 C18.2 15.2 18.9 14.6 20 14.6 C21.1 14.6 21.8 15.2 21.8 16.2 V20.2 C28.6 21.4 33.2 28.8 32.6 42.8 C29.2 44.6 23.8 45.4 20 45.4 C16.2 45.4 10.8 44.6 7.4 42.8 C6.8 28.8 11.4 21.4 18.2 20.2 Z"
            fill={`url(#cap-body-${uid})`}
          />
          <path
            d="M18.2 16.2 C18.2 15.2 18.9 14.6 20 14.6 C21.1 14.6 21.8 15.2 21.8 16.2 V20.2 C28.6 21.4 33.2 28.8 32.6 42.8 C29.2 44.6 23.8 45.4 20 45.4 C16.2 45.4 10.8 44.6 7.4 42.8 C6.8 28.8 11.4 21.4 18.2 20.2 Z"
            fill={`url(#cap-metal-${uid})`}
            opacity="0.5"
          />
          {[9.4, 13.6, 17.8, 22, 26.2].map((x, i) => (
            <path
              key={`${uid}-fl-${i}`}
              d={`M${x} 23.4 C${x - 0.12} 30 ${x - 0.18} 37 ${x - 0.08} 43.2 L${x + 2.45} 43.2 C${x + 2.55} 37 ${x + 2.5} 30 ${x + 2.35} 23.4 Z`}
              fill={i % 2 === 0 ? "rgba(255,248,216,0.32)" : "rgba(72,46,10,0.22)"}
            />
          ))}
        </svg>
      </span>

      <svg className="absolute h-0 w-0" aria-hidden>
        <defs>
          <clipPath id={clipId} clipPathUnits="objectBoundingBox">
            <path transform="scale(0.01)" d={SHAPE_PATHS[shape]} />
          </clipPath>
        </defs>
      </svg>

      <span
        className={cn("relative block size-full overflow-hidden", selected ? "ring-2 ring-[#5fe6ff]/70" : "ring-1 ring-white/20")}
        style={{
          clipPath: `url(#${clipId})`,
          WebkitClipPath: `url(#${clipId})`,
          background: bg,
          boxShadow: `0 0 12px ${meta.glow}, 0 4px 10px -3px rgba(0,0,0,0.65)`,
        }}
      >
        {faceUrl ? (
          <span className="absolute inset-[4%] overflow-hidden" aria-hidden>
            <img
              src={faceUrl}
              alt=""
              draggable={false}
              className="size-full object-cover object-center"
              style={{ objectPosition: "50% 42%" }}
            />
            <span
              className="pointer-events-none absolute inset-0"
              style={{
                background: `radial-gradient(ellipse 72% 72% at 50% 52%, transparent 52%, ${baseHex}bb 100%)`,
              }}
            />
          </span>
        ) : isAnon ? (
          <span className="absolute inset-[6%] overflow-hidden" aria-hidden>
            <AnonCameo uid={uid} gold={design?.patternColor || "#e8c56a"} />
            <span
              className="pointer-events-none absolute inset-0"
              style={{
                background: `radial-gradient(ellipse 72% 72% at 50% 52%, transparent 52%, ${baseHex}bb 100%)`,
              }}
            />
          </span>
        ) : (
          <span className="absolute left-1/2 top-[54%] flex size-[52%] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-[#2a1c12]/80 text-[0.7em] font-semibold text-[#f3ecff]">
            {(displayName[0] || "·").toUpperCase()}
          </span>
        )}

        {overlay ? <span className="pointer-events-none absolute inset-0 z-[2]" style={overlay} aria-hidden /> : null}
        {design?.pattern === "fiocchi" ? (
          <span className="pointer-events-none absolute inset-0 z-[2]">
            <SnowflakeMarks color={design.patternColor || "#fff8e7"} uid={uid} />
          </span>
        ) : null}
        {design?.pattern === "pois" ? (
          <span className="pointer-events-none absolute inset-0 z-[2]">
            <PoisMarks color={design.patternColor || "#f0d9a0"} uid={uid} />
          </span>
        ) : null}
        {design ? (
          <span className="pointer-events-none absolute inset-0 z-[3]" style={finishOverlay(design.finish)} aria-hidden />
        ) : null}
        {design?.finish === "glitter" ? (
          <span className="pointer-events-none absolute inset-0 z-[4]">
            <GlitterMarks uid={uid} />
          </span>
        ) : null}

        {!hideStrokes && design?.strokes?.length ? <StrokesCanvas strokes={design.strokes} className="z-[5]" /> : null}

        {design?.stickers?.map((st, i) => {
          const def = getAlberoSticker(st.id);
          if (!def) return null;
          const sizePct = preview ? 28 : 34;
          const isSel = showStickerGizmo && stickerSel === i;
          return (
            <span
              key={`${uid}-k${i}`}
              data-alb-gizmo={stickerInteractive ? "sticker" : undefined}
              className={cn(
                "absolute z-[6]",
                stickerInteractive ? "cursor-move touch-none" : "pointer-events-none",
                isSel && "z-[8]",
              )}
              style={{
                left: `${st.x * 100}%`,
                top: `${st.y * 100}%`,
                width: `${sizePct * st.s}%`,
                height: `${sizePct * st.s}%`,
                transform: `translate(-50%, -50%) rotate(${st.r}deg)`,
              }}
              onPointerDown={
                stickerInteractive ? (e) => onStickerGizmoDown(i, "move", e) : undefined
              }
              onPointerMove={stickerInteractive ? onGizmoMove : undefined}
              onPointerUp={stickerInteractive ? onGizmoUp : undefined}
              onPointerCancel={stickerInteractive ? onGizmoUp : undefined}
            >
              <AlberoStickerIcon sticker={def} placed className="size-full drop-shadow-[0_2px_3px_rgba(0,0,0,0.45)]" />
            </span>
          );
        })}

        {labelText ? (
          <span
            data-alb-gizmo={labelInteractive ? "label" : undefined}
            className={cn(
              "absolute z-10 max-w-[78%] text-center font-semibold leading-tight drop-shadow-[0_1px_2px_rgba(0,0,0,0.65)]",
              labelInteractive ? "cursor-move touch-none" : "pointer-events-none",
            )}
            style={{
              left: `${lx * 100}%`,
              top: `${ly * 100}%`,
              color: design?.labelColor || "#fff8e7",
              fontFamily: fontFamily(design?.labelFont),
              /* sull’albero: ~14% del lato pallina; in editor preview resta leggibile */
              fontSize: preview
                ? `calc(0.92rem * ${ls})`
                : `calc(var(--alb-size, 160px) * 0.145 * ${ls})`,
              transform: `translate(-50%, -50%) rotate(${lr}deg)`,
            }}
            onPointerDown={labelInteractive ? (e) => onGizmoDown("move", e) : undefined}
            onPointerMove={labelInteractive ? onGizmoMove : undefined}
            onPointerUp={labelInteractive ? onGizmoUp : undefined}
            onPointerCancel={labelInteractive ? onGizmoUp : undefined}
          >
            {showLabelGizmo ? (
              <span className="pointer-events-none absolute -inset-3 rounded-md border border-[#5fe6ff]/80 shadow-[0_0_0_1px_rgba(16,9,31,0.45)]" aria-hidden />
            ) : null}
            {labelText}
            {showLabelGizmo ? (
              <>
                <button
                  type="button"
                  data-alb-gizmo="label"
                  aria-label="Ruota testo"
                  className="absolute left-1/2 top-0 z-[2] flex size-6 -translate-x-1/2 -translate-y-[130%] items-center justify-center rounded-full bg-[#f3ecff] text-[#12081f] shadow"
                  onPointerDown={(e) => onGizmoDown("rot", e)}
                  onPointerMove={onGizmoMove}
                  onPointerUp={onGizmoUp}
                  onPointerCancel={onGizmoUp}
                >
                  <RotateCw className="size-3.5" />
                </button>
                <button
                  type="button"
                  data-alb-gizmo="label"
                  aria-label="Ridimensiona testo"
                  className="absolute bottom-0 right-0 z-[2] size-3 translate-x-1/2 translate-y-1/2 rounded-sm bg-[#f3ecff] ring-1 ring-[#12081f]/40"
                  onPointerDown={(e) => onGizmoDown("scale", e)}
                  onPointerMove={onGizmoMove}
                  onPointerUp={onGizmoUp}
                  onPointerCancel={onGizmoUp}
                />
                <button
                  type="button"
                  data-alb-gizmo="label"
                  aria-label="Togli testo"
                  className="absolute bottom-0 left-0 z-[2] flex size-6 -translate-x-1/2 translate-y-[110%] items-center justify-center rounded-full bg-[#f3ecff] text-[#12081f] shadow"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    onLabelChange?.({ label: "" });
                    setLabelSel(false);
                  }}
                >
                  <Trash2 className="size-3.5" />
                </button>
              </>
            ) : null}
          </span>
        ) : null}

        <span className="pointer-events-none absolute left-[22%] top-[24%] size-[14%] rounded-full bg-white/35" aria-hidden />
      </span>

      {showStickerGizmo && stickerSel != null && design?.stickers?.[stickerSel] ? (
        <StickerGizmo
          st={design.stickers[stickerSel]}
          index={stickerSel}
          preview={preview}
          onDown={onStickerGizmoDown}
          onMove={onGizmoMove}
          onUp={onGizmoUp}
          onRemove={() => {
            onStickerRemove?.(stickerSel);
            setStickerSel(null);
          }}
        />
      ) : null}
    </span>
  );
}

function StickerGizmo({
  st,
  index,
  preview,
  onDown,
  onMove,
  onUp,
  onRemove,
}: {
  st: AlberoStickerInstance;
  index: number;
  preview?: boolean;
  onDown: (index: number, mode: "move" | "scale" | "rot", e: ReactPointerEvent) => void;
  onMove: (e: ReactPointerEvent) => void;
  onUp: () => void;
  onRemove: () => void;
}) {
  const sizePct = preview ? 28 : 34;
  return (
    <span
      data-alb-gizmo="sticker"
      className="absolute z-[32] touch-none"
      style={{
        left: `${st.x * 100}%`,
        top: `${st.y * 100}%`,
        width: `${sizePct * st.s}%`,
        height: `${sizePct * st.s}%`,
        transform: `translate(-50%, -50%) rotate(${st.r}deg)`,
      }}
      onPointerDown={(e) => onDown(index, "move", e)}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
    >
      <span
        className="pointer-events-none absolute inset-0 rounded-[3px] border-2 border-[#fff6e4] shadow-[0_0_0_1px_rgba(18,8,31,0.35)]"
        aria-hidden
      />
      {STICKER_CORNERS.map((pos) => (
        <button
          key={pos}
          type="button"
          aria-label="Ridimensiona"
          className={cn(
            "absolute z-[2] size-2.5 rounded-[2px] bg-[#fff6e4] shadow ring-1 ring-[#c9a24a]/70",
            pos,
          )}
          onPointerDown={(e) => onDown(index, "scale", e)}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
        />
      ))}
      <button
        type="button"
        aria-label="Ruota"
        className="absolute left-1/2 top-0 z-[2] flex size-7 -translate-x-1/2 -translate-y-[135%] items-center justify-center rounded-full bg-[#fff6e4] text-[#3a2410] shadow-md ring-1 ring-[#c9a24a]/40"
        onPointerDown={(e) => onDown(index, "rot", e)}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
      >
        <RotateCw className="size-3.5" strokeWidth={2.4} />
      </button>
      <button
        type="button"
        aria-label="Rimuovi decorazione"
        className="absolute bottom-0 left-1/2 z-[2] flex size-7 -translate-x-1/2 translate-y-[135%] items-center justify-center rounded-full bg-[#fff6e4] text-rose-700 shadow-md ring-1 ring-rose-400/35"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation();
          onRemove();
        }}
      >
        <Trash2 className="size-3.5" strokeWidth={2.2} />
      </button>
    </span>
  );
}

export function AlberoShapeGlyph({ shape, active }: { shape: AlberoShape; active?: boolean }) {
  return (
    <svg viewBox="0 0 100 100" className="size-7" aria-hidden>
      <ellipse cx="50" cy="7" rx="5" ry="5.2" fill="none" stroke={active ? "#e4c36a" : "#e4c36a99"} strokeWidth="2.2" />
      <path
        d="M42 20 C41.6 12.5 44 10 50 10 C56 10 58.4 12.5 58 20 C55 21.2 45 21.2 42 20 Z"
        fill={active ? "#d4a84b" : "#d4a84b99"}
      />
      <path
        d={SHAPE_PATHS[shape]}
        fill={active ? "#f3ecff" : "#f3ecff55"}
        stroke={active ? "#5fe6ff" : "#f3ecff33"}
        strokeWidth="2"
      />
    </svg>
  );
}

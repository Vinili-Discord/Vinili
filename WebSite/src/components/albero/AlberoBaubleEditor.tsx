"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  Check,
  Eraser,
  Highlighter,
  ImagePlus,
  Loader2,
  Paintbrush,
  Palette,
  Redo2,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  TreePine,
  Type,
  Undo2,
  UserRound,
  VenetianMask,
  X,
} from "lucide-react";
import { AlberoBaubleVisual, AlberoShapeGlyph } from "@/components/albero/AlberoBaubleVisual";
import { AlberoColorPicker } from "@/components/albero/AlberoColorPicker";
import { AlberoStickerIcon } from "@/components/albero/AlberoStickerIcon";
import { Range } from "@/components/ui/Range";
import { cn } from "@/lib/cn";
import {
  ALBERO_COLORS,
  ALBERO_FINISHES,
  ALBERO_FONTS,
  ALBERO_PATTERNS,
  ALBERO_SHAPES,
  MAX_ALBERO_LABEL,
  MAX_ALBERO_STICKERS,
  emptyAlberoDesign,
  type AlberoColor,
  type AlberoDesign,
} from "@/lib/albero";
import { MAX_ALBERO_IMAGE, paintAlberoStroke, type AlberoStroke, type AlberoStrokeTool } from "@/lib/alberoDesign";
import { alberoStickersGrouped, getAlberoSticker } from "@/lib/alberoStickerCatalog";

export type AlberoEditorDraft = {
  message: string;
  color: AlberoColor;
  anonymous: boolean;
  design: AlberoDesign;
};

type Props = {
  open: boolean;
  draft: AlberoEditorDraft;
  displayName: string;
  avatarUrl: string | null;
  saving?: boolean;
  removing?: boolean;
  isUpdate?: boolean;
  onChange: (next: AlberoEditorDraft) => void;
  onClose: () => void;
  onSave: () => void;
  onRemove?: () => void;
  /** avviso da mostrare sopra il tasto (es. dedica mancante) */
  hint?: string;
  /** cambia valore = porta l'utente al campo della dedica */
  focusMessageKey?: number;
};

type TabId = "disegno" | "aspetto" | "dettagli" | "decorazioni";

const TABS: { id: TabId; label: string; icon: typeof Paintbrush }[] = [
  { id: "disegno", label: "Disegno", icon: Paintbrush },
  { id: "aspetto", label: "Aspetto", icon: Palette },
  { id: "dettagli", label: "Dettagli", icon: Type },
  { id: "decorazioni", label: "Decorazioni", icon: Sparkles },
];

/** Palette estesa (stile ilnostroalbero) + id colore named Vinili. */
const BODY_SWATCHES = [
  ...ALBERO_COLORS.map((c) => ({ id: c.id, label: c.label, hex: c.hex })),
  { id: "hex:viola", label: "Viola", hex: "#7a4a9a" },
  { id: "hex:rosa", label: "Rosa", hex: "#d46a9a" },
  { id: "hex:crema", label: "Crema", hex: "#e8d5b5" },
];

const BRUSH_SWATCHES = [
  { id: "cream", label: "Crema", hex: "#fff1bd" },
  { id: "white", label: "Bianco", hex: "#ffffff" },
  { id: "gold", label: "Oro", hex: "#d4a24a" },
  { id: "red", label: "Rosso", hex: "#c23b4a" },
  { id: "green", label: "Verde", hex: "#2f7a55" },
  { id: "blue", label: "Azzurro", hex: "#8eb8c8" },
  { id: "ink", label: "Inchiostro", hex: "#f3ecff" },
];

const PATTERN_SWATCHES = [
  { id: "gold", label: "Oro", hex: "#f0d9a0" },
  { id: "cream", label: "Crema", hex: "#fff8e7" },
  { id: "white", label: "Bianco", hex: "#ffffff" },
  { id: "red", label: "Rosso", hex: "#c23b4a" },
  { id: "green", label: "Verde", hex: "#2f7a55" },
  { id: "blue", label: "Azzurro", hex: "#8eb8c8" },
];

const LABEL_SWATCHES = [
  { id: "cream", label: "Crema", hex: "#fff8e7" },
  { id: "white", label: "Bianco", hex: "#ffffff" },
  { id: "gold", label: "Oro", hex: "#f0d9a0" },
  { id: "ink", label: "Verde scuro", hex: "#f3ecff" },
  { id: "red", label: "Rosso", hex: "#c23b4a" },
];

function setDesign(draft: AlberoEditorDraft, patch: Partial<AlberoDesign>): AlberoEditorDraft {
  return { ...draft, design: { ...draft.design, ...patch } };
}

function nearestNamedColor(hex: string): AlberoColor {
  const h = hex.toLowerCase();
  let best: AlberoColor = "gold";
  let bestDist = Infinity;
  for (const c of ALBERO_COLORS) {
    const d = hexDist(h, c.hex);
    if (d < bestDist) {
      bestDist = d;
      best = c.id;
    }
  }
  return best;
}

function hexDist(a: string, b: string) {
  const pa = parseHex(a);
  const pb = parseHex(b);
  if (!pa || !pb) return 999;
  return Math.abs(pa.r - pb.r) + Math.abs(pa.g - pb.g) + Math.abs(pa.b - pb.b);
}

async function compressBaubleImage(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error("File non valido.");
  const bmp = await createImageBitmap(file);
  const max = 420;
  const s = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * s));
  const h = Math.max(1, Math.round(bmp.height * s));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas non disponibile.");
  ctx.drawImage(bmp, 0, 0, w, h);
  let q = 0.78;
  let url = canvas.toDataURL("image/jpeg", q);
  while (url.length > MAX_ALBERO_IMAGE && q > 0.42) {
    q -= 0.08;
    url = canvas.toDataURL("image/jpeg", q);
  }
  if (url.length > MAX_ALBERO_IMAGE) throw new Error("Immagine troppo pesante.");
  return url;
}

function parseHex(h: string) {
  const m = /^#([0-9a-f]{6})$/i.exec(h.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <p className="text-[0.65rem] font-bold uppercase tracking-[0.16em] text-[#f3ecff]/45">{title}</p>
      <div className="mt-2">{children}</div>
    </div>
  );
}

function ChipRow({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{children}</div>;
}

function Chip({
  pressed,
  onClick,
  children,
  className,
}: {
  pressed: boolean;
  onClick: () => void;
  children: ReactNode;
  className?: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={cn(
        "inline-flex h-10 items-center justify-center rounded-full px-3 text-xs font-semibold ring-1 transition",
        pressed ? "bg-[#5fe6ff]/20 ring-[#f3ecff]/30" : "bg-white/10 ring-[#f3ecff]/10 hover:bg-white/10",
        className,
      )}
    >
      {children}
    </button>
  );
}

export function AlberoBaubleEditor({
  open,
  draft,
  displayName,
  avatarUrl,
  saving,
  removing,
  isUpdate,
  onChange,
  onClose,
  onSave,
  onRemove,
  hint,
  focusMessageKey,
}: Props) {
  const [tab, setTab] = useState<TabId>("aspetto");
  const [tool, setTool] = useState<AlberoStrokeTool>("draw");
  const [brushColor, setBrushColor] = useState("#fff1bd");
  const [brushSize, setBrushSize] = useState(7);
  const [brushOpacity, setBrushOpacity] = useState(100);
  const [brushSoftness, setBrushSoftness] = useState(28);
  const [stickerQuery, setStickerQuery] = useState("");
  const [undoStack, setUndoStack] = useState<AlberoStroke[][]>([]);
  const [redoStack, setRedoStack] = useState<AlberoStroke[][]>([]);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const messageRef = useRef<HTMLTextAreaElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const [imageBusy, setImageBusy] = useState(false);
  const [imageErr, setImageErr] = useState("");
  const drawingRef = useRef(false);
  const currentPts = useRef<number[]>([]);

  const stickerGroups = useMemo(() => alberoStickersGrouped(stickerQuery), [stickerQuery]);

  const bodyHex = draft.design.colorHex || colorMetaHex(draft.color);
  const bodySelectedId = draft.design.colorHex
    ? BODY_SWATCHES.find((s) => s.id.startsWith("hex:") && s.hex.toLowerCase() === draft.design.colorHex!.toLowerCase())?.id ||
      null
    : draft.color;

  useEffect(() => {
    if (!open) return;
    setTab("aspetto");
    setUndoStack([]);
    setRedoStack([]);
  }, [open]);

  /* dedica mancante: apri «Dettagli» e metti il cursore nel campo */
  useEffect(() => {
    if (!open || !focusMessageKey) return;
    setTab("dettagli");
    const id = window.setTimeout(() => {
      messageRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      messageRef.current?.focus();
    }, 80);
    return () => window.clearTimeout(id);
  }, [focusMessageKey, open]);

  /* Blocca lo scroll della pagina sotto al modal */
  useEffect(() => {
    if (!open) return;
    const body = document.body;
    const html = document.documentElement;
    const prevBodyOverflow = body.style.overflow;
    const prevHtmlOverflow = html.style.overflow;
    const prevPad = body.style.paddingRight;
    const sb = Math.max(0, window.innerWidth - html.clientWidth);
    body.style.overflow = "hidden";
    html.style.overflow = "hidden";
    if (sb > 0) body.style.paddingRight = `${sb}px`;
    const blockTouch = (e: TouchEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest("[data-albero-editor-scroll]")) return;
      e.preventDefault();
    };
    document.addEventListener("touchmove", blockTouch, { passive: false });
    return () => {
      body.style.overflow = prevBodyOverflow;
      html.style.overflow = prevHtmlOverflow;
      body.style.paddingRight = prevPad;
      document.removeEventListener("touchmove", blockTouch);
    };
  }, [open]);

  const pushUndo = useCallback((prev: AlberoStroke[]) => {
    setUndoStack((s) => [...s.slice(-40), prev]);
    setRedoStack([]);
  }, []);

  const undo = () => {
    setUndoStack((stack) => {
      if (!stack.length) return stack;
      const prev = stack[stack.length - 1];
      setRedoStack((r) => [...r, draft.design.strokes || []]);
      onChange(setDesign(draft, { strokes: prev }));
      return stack.slice(0, -1);
    });
  };

  const redo = () => {
    setRedoStack((stack) => {
      if (!stack.length) return stack;
      const next = stack[stack.length - 1];
      setUndoStack((u) => [...u, draft.design.strokes || []]);
      onChange(setDesign(draft, { strokes: next }));
      return stack.slice(0, -1);
    });
  };

  const clearStrokes = () => {
    pushUndo(draft.design.strokes || []);
    onChange(setDesign(draft, { strokes: [] }));
  };

  const resetDesign = () => {
    pushUndo(draft.design.strokes || []);
    onChange({
      ...draft,
      design: emptyAlberoDesign(),
      color: "gold",
    });
  };

  const setBodyColor = (hex: string, swatchId?: string) => {
    if (swatchId && !swatchId.startsWith("hex:")) {
      onChange({
        ...draft,
        color: swatchId as AlberoColor,
        design: { ...draft.design, colorHex: undefined },
      });
      return;
    }
    onChange({
      ...draft,
      color: nearestNamedColor(hex),
      design: { ...draft.design, colorHex: hex },
    });
  };

  const pointerToNorm = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const r = canvas.getBoundingClientRect();
    return {
      x: Math.min(1, Math.max(0, (e.clientX - r.left) / Math.max(1, r.width))),
      y: Math.min(1, Math.max(0, (e.clientY - r.top) / Math.max(1, r.height))),
    };
  };

  const onDrawStart = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (tab !== "disegno") return;
    e.preventDefault();
    const p = pointerToNorm(e);
    if (!p) return;
    drawingRef.current = true;
    currentPts.current = [p.x, p.y];
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const paintAllStrokes = (extra?: AlberoStroke | null) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const size = canvas.width;
    ctx.clearRect(0, 0, size, size);
    for (const stroke of draft.design.strokes || []) paintAlberoStroke(ctx, stroke, size);
    if (extra) paintAlberoStroke(ctx, extra, size);
  };

  const onDrawMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const p = pointerToNorm(e);
    if (!p) return;
    currentPts.current.push(p.x, p.y);
    const pts = currentPts.current;
    if (pts.length < 4) return;
    paintAllStrokes({
      t: tool,
      c: brushColor,
      w: brushSize,
      o: brushOpacity / 100,
      f: brushSoftness / 100,
      pts,
    });
  };

  const onDrawEnd = () => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    const pts = currentPts.current;
    currentPts.current = [];
    if (pts.length < 4) return;
    pushUndo(draft.design.strokes || []);
    const stroke: AlberoStroke = {
      t: tool,
      c: brushColor,
      w: brushSize,
      o: brushOpacity / 100,
      f: brushSoftness / 100,
      pts: pts.slice(0, 240),
    };
    onChange(setDesign(draft, { strokes: [...(draft.design.strokes || []), stroke] }));
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || tab !== "disegno") return;
    const parent = canvas.parentElement;
    const size = Math.min(parent?.clientWidth || 220, 280);
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, size, size);
    for (const stroke of draft.design.strokes || []) paintAlberoStroke(ctx, stroke, size);
  }, [draft.design.strokes, tab, open]);

  const addSticker = (id: string) => {
    const list = draft.design.stickers || [];
    if (list.length >= MAX_ALBERO_STICKERS) return;
    const angle = (list.length * 47) % 360;
    const radius = 0.18 + (list.length % 3) * 0.06;
    const x = 0.5 + Math.cos((angle * Math.PI) / 180) * radius;
    const y = 0.5 + Math.sin((angle * Math.PI) / 180) * radius;
    onChange(
      setDesign(draft, {
        stickers: [...list, { id, x, y, s: 1, r: 0 }],
      }),
    );
  };

  const removeSticker = (index: number) => {
    const list = draft.design.stickers || [];
    if (index < 0 || index >= list.length) return;
    onChange(setDesign(draft, { stickers: list.filter((_, i) => i !== index) }));
  };

  const patchSticker = (index: number, patch: { x?: number; y?: number; s?: number; r?: number }) => {
    const list = draft.design.stickers || [];
    const cur = list[index];
    if (!cur) return;
    const next = [...list];
    next[index] = { ...cur, ...patch };
    onChange(setDesign(draft, { stickers: next }));
  };

  if (!open) return null;

  const patternSelected =
    PATTERN_SWATCHES.find((s) => s.hex.toLowerCase() === (draft.design.patternColor || "#f0d9a0").toLowerCase())?.id ||
    null;
  const labelSelected =
    LABEL_SWATCHES.find((s) => s.hex.toLowerCase() === (draft.design.labelColor || "#fff8e7").toLowerCase())?.id || null;
  const brushSelected = BRUSH_SWATCHES.find((s) => s.hex.toLowerCase() === brushColor.toLowerCase())?.id || null;

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center overscroll-none sm:items-center">
      <button
        type="button"
        className="absolute inset-0 bg-black/55 backdrop-blur-[2px]"
        aria-label="Chiudi"
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal
        aria-label="Crea la tua pallina"
        className="relative z-10 flex max-h-[min(94dvh,48rem)] w-full max-w-4xl flex-col overflow-hidden rounded-t-[1.75rem] bg-[#12081f] text-[#f3ecff] shadow-[0_24px_80px_rgba(0,0,0,0.65)] ring-1 ring-[#5fe6ff]/25 sm:rounded-[1.75rem]"
      >
        <header className="flex items-center justify-between gap-2 border-b border-[#f3ecff]/10 px-4 py-3">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex size-10 items-center justify-center rounded-full bg-[#f3ecff]/5"
            aria-label="Torna all’albero"
          >
            <X className="size-4" />
          </button>
          <h2 className="font-display text-xl font-semibold tracking-tight">Crea la tua pallina</h2>
          <button
            type="button"
            onClick={resetDesign}
            className="inline-flex size-10 items-center justify-center rounded-full bg-[#f3ecff]/5"
            aria-label="Ripristina la decorazione"
          >
            <RotateCcw className="size-4" />
          </button>
        </header>

        <div className="grid min-h-0 flex-1 grid-cols-1 md:grid-cols-[minmax(18rem,22rem)_minmax(0,1fr)]">
          <aside className="relative flex min-h-[13rem] items-center justify-center border-b border-[#f3ecff]/10 bg-gradient-to-b from-[#1a1030] via-[#12081f] to-[#0b0617] p-4 md:min-h-0 md:border-b-0 md:border-r md:py-8">
            <span className="pointer-events-none absolute left-3 top-3 text-[0.6rem] font-bold uppercase tracking-[0.2em] text-[#f3ecff]/40">
              Anteprima
            </span>
            <div
              className="relative size-[11.25rem] overflow-visible sm:size-[13rem] md:size-[16.5rem]"
              style={{
                transform: `rotate(${draft.design.baubleRotate || 0}deg) scale(${draft.design.baubleScale || 1})`,
              }}
            >
              <AlberoBaubleVisual
                color={draft.color}
                design={draft.design}
                displayName={draft.anonymous ? "Anonimo" : displayName}
                avatarUrl={avatarUrl}
                anonymous={draft.anonymous}
                preview
                hideStrokes={tab === "disegno"}
                labelInteractive={tab === "dettagli" && Boolean(draft.design.label?.trim())}
                onLabelChange={(patch) => onChange(setDesign(draft, patch))}
                stickerInteractive={tab === "decorazioni"}
                onStickerRemove={removeSticker}
                onStickerChange={patchSticker}
              />
              {tab === "disegno" ? (
                <canvas
                  ref={canvasRef}
                  className="absolute inset-0 z-20 size-full touch-none"
                  onPointerDown={onDrawStart}
                  onPointerMove={onDrawMove}
                  onPointerUp={onDrawEnd}
                  onPointerCancel={onDrawEnd}
                />
              ) : null}
            </div>
          </aside>

          <div className="flex min-h-0 min-w-0 flex-col">
          <div data-albero-editor-scroll className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-4 pt-3">
          <div role="tablist" aria-label="Opzioni della pallina" className="grid grid-cols-4 gap-1 rounded-2xl bg-[#f3ecff]/6 p-1">
            {TABS.map((t) => {
              const Icon = t.icon;
              const on = tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={on}
                  onClick={() => setTab(t.id)}
                  className={cn(
                    "flex flex-col items-center gap-1 rounded-xl px-1 py-2 text-[0.65rem] font-semibold transition",
                    on ? "bg-[#5fe6ff]/20 text-[#f3ecff]" : "text-[#f3ecff]/65 hover:bg-white/10",
                  )}
                >
                  <Icon className="size-4" />
                  {t.label}
                </button>
              );
            })}
          </div>

          {tab === "disegno" ? (
            <div className="mt-4 space-y-4">
              <div className="grid grid-cols-3 gap-1 rounded-2xl bg-black/40 p-1 ring-1 ring-[#f3ecff]/10">
                {(
                  [
                    { id: "draw" as const, label: "Pennello", Icon: Paintbrush },
                    { id: "erase" as const, label: "Gomma", Icon: Eraser },
                    { id: "hl" as const, label: "Evidenziatore", Icon: Highlighter },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    aria-pressed={tool === t.id}
                    onClick={() => setTool(t.id)}
                    className={cn(
                      "flex flex-col items-center justify-center gap-1 rounded-xl px-1 py-2.5 text-[0.65rem] font-semibold tracking-wide transition",
                      tool === t.id
                        ? "bg-[#5fe6ff]/22 text-[#e9fbff] shadow-[inset_0_0_0_1px_rgba(95,230,255,0.35)]"
                        : "text-[#f3ecff]/55 hover:bg-white/[0.06] hover:text-[#f3ecff]/80",
                    )}
                  >
                    <t.Icon className="size-4" strokeWidth={1.85} />
                    {t.label}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={!undoStack.length}
                  onClick={undo}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full bg-black/40 px-3.5 text-xs font-medium text-[#f3ecff]/80 ring-1 ring-[#f3ecff]/10 transition hover:bg-white/[0.07] disabled:pointer-events-none disabled:opacity-30"
                >
                  <Undo2 className="size-3.5" />
                  Annulla
                </button>
                <button
                  type="button"
                  disabled={!redoStack.length}
                  onClick={redo}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full bg-black/40 px-3.5 text-xs font-medium text-[#f3ecff]/80 ring-1 ring-[#f3ecff]/10 transition hover:bg-white/[0.07] disabled:pointer-events-none disabled:opacity-30"
                >
                  <Redo2 className="size-3.5" />
                  Ripeti
                </button>
                <button
                  type="button"
                  disabled={!(draft.design.strokes?.length)}
                  onClick={clearStrokes}
                  className="ml-auto inline-flex h-9 items-center gap-1.5 rounded-full bg-black/40 px-3.5 text-xs font-medium text-rose-200/85 ring-1 ring-rose-300/15 transition hover:bg-rose-400/10 disabled:pointer-events-none disabled:opacity-30"
                >
                  <Trash2 className="size-3.5" />
                  Pulisci
                </button>
              </div>
              <Section title="Colore">
                <AlberoColorPicker
                  value={brushColor}
                  swatches={BRUSH_SWATCHES}
                  selectedId={brushSelected}
                  onChange={(hex) => setBrushColor(hex)}
                />
              </Section>
              <label className="block text-xs font-semibold text-[#f3ecff]/80">
                Dimensione {brushSize} px
                <Range
                  className="mt-2"
                  min={2}
                  max={28}
                  value={brushSize}
                  aria-label="Dimensione tratto"
                  onChange={setBrushSize}
                />
              </label>
              <label className="block text-xs font-semibold text-[#f3ecff]/80">
                Sfumatura {brushSoftness}%
                <Range
                  className="mt-2"
                  min={0}
                  max={100}
                  value={brushSoftness}
                  aria-label="Sfumatura tratto"
                  onChange={setBrushSoftness}
                />
              </label>
              <label className="block text-xs font-semibold text-[#f3ecff]/80">
                Opacità {brushOpacity}%
                <Range
                  className="mt-2"
                  min={15}
                  max={100}
                  value={brushOpacity}
                  aria-label="Opacità tratto"
                  onChange={setBrushOpacity}
                />
              </label>
            </div>
          ) : null}

          {tab === "aspetto" ? (
            <div className="mt-4 space-y-5">
              <Section title="Forma">
                <div className="grid grid-cols-5 gap-2">
                  {ALBERO_SHAPES.map((s) => {
                    const on = draft.design.shape === s.id;
                    return (
                      <button
                        key={s.id}
                        type="button"
                        aria-label={s.label}
                        aria-pressed={on}
                        title={s.label}
                        onClick={() => onChange(setDesign(draft, { shape: s.id }))}
                        className={cn(
                          "flex aspect-square flex-col items-center justify-center gap-1 rounded-2xl ring-1 transition",
                          on ? "bg-[#5fe6ff]/20 ring-[#f3ecff]/30" : "bg-white/10 ring-[#f3ecff]/10 hover:bg-white/10",
                        )}
                      >
                        <AlberoShapeGlyph shape={s.id} active={on} />
                        <span className="text-[0.58rem] font-semibold leading-none">{s.label}</span>
                      </button>
                    );
                  })}
                </div>
              </Section>

              <Section title="Colore">
                <AlberoColorPicker
                  value={bodyHex}
                  swatches={BODY_SWATCHES}
                  selectedId={bodySelectedId}
                  onChange={setBodyColor}
                />
              </Section>

              <Section title="Motivo">
                <ChipRow>
                  {ALBERO_PATTERNS.map((p) => (
                    <Chip
                      key={p.id}
                      pressed={draft.design.pattern === p.id}
                      onClick={() => onChange(setDesign(draft, { pattern: p.id }))}
                    >
                      {p.label}
                    </Chip>
                  ))}
                </ChipRow>
                {draft.design.pattern !== "tinta" ? (
                  <div className="mt-3">
                    <p className="mb-2 text-[0.65rem] font-semibold text-[#f3ecff]/55">Colore motivo</p>
                    <AlberoColorPicker
                      size="sm"
                      value={draft.design.patternColor || "#f0d9a0"}
                      swatches={PATTERN_SWATCHES}
                      selectedId={patternSelected}
                      onChange={(hex) => onChange(setDesign(draft, { patternColor: hex }))}
                    />
                  </div>
                ) : null}
              </Section>

              <Section title="Finitura">
                <ChipRow>
                  {ALBERO_FINISHES.map((f) => (
                    <Chip
                      key={f.id}
                      pressed={draft.design.finish === f.id}
                      onClick={() => onChange(setDesign(draft, { finish: f.id }))}
                    >
                      {f.label}
                    </Chip>
                  ))}
                </ChipRow>
              </Section>

              <Section title="Dimensione sull’albero">
                <label className="block text-xs font-semibold text-[#f3ecff]/80">
                  {Math.round((draft.design.baubleScale || 1) * 100)}%
                  <Range
                    className="mt-2"
                    min={70}
                    max={145}
                    value={Math.round((draft.design.baubleScale || 1) * 100)}
                    aria-label="Dimensione pallina"
                    onChange={(n) => onChange(setDesign(draft, { baubleScale: n / 100 }))}
                  />
                </label>
              </Section>
              <Section title="Rotazione">
                <label className="block text-xs font-semibold text-[#f3ecff]/80">
                  {Math.round(draft.design.baubleRotate || 0)}°
                  <Range
                    className="mt-2"
                    min={-180}
                    max={180}
                    value={Math.round(draft.design.baubleRotate || 0)}
                    aria-label="Rotazione pallina"
                    onChange={(n) => onChange(setDesign(draft, { baubleRotate: n }))}
                  />
                </label>
              </Section>
            </div>
          ) : null}

          {tab === "dettagli" ? (
            <div className="mt-4 space-y-4">
              <div role="radiogroup" aria-label="Come appendere la palla" className="grid grid-cols-2 gap-2">
                {(
                  [
                    { anon: false, title: "Col mio nome", text: "Avatar e nome" },
                    { anon: true, title: "In anonimo", text: "Niente nome né avatar" },
                  ] as const
                ).map((o) => {
                  const on = draft.anonymous === o.anon;
                  return (
                    <button
                      key={o.title}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => onChange({ ...draft, anonymous: o.anon })}
                      className={cn(
                        "relative flex items-center gap-2 rounded-2xl p-3 text-left ring-1",
                        on ? "bg-[#5fe6ff]/20 ring-[#f3ecff]/30" : "bg-white/10 ring-[#f3ecff]/10",
                      )}
                    >
                      <span className="flex size-9 items-center justify-center overflow-hidden rounded-full bg-[#f3ecff]/10">
                        {o.anon ? <VenetianMask className="size-4" /> : avatarUrl ? <img src={avatarUrl} alt="" className="size-full object-cover" /> : <UserRound className="size-4" />}
                      </span>
                      <span className="min-w-0">
                        <span className="block text-sm font-semibold">{o.title}</span>
                        <span className="block text-[0.65rem] text-[#f3ecff]/55">{o.text}</span>
                      </span>
                      {on ? <Check className="absolute right-2 top-2 size-3.5" /> : null}
                    </button>
                  );
                })}
              </div>

              <Section title="Immagine sulla pallina">
                <input
                  ref={imageInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="sr-only"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (!file) return;
                    setImageErr("");
                    setImageBusy(true);
                    try {
                      const image = await compressBaubleImage(file);
                      onChange(setDesign(draft, { image }));
                    } catch (err) {
                      setImageErr(err instanceof Error ? err.message : "Immagine non valida.");
                    } finally {
                      setImageBusy(false);
                    }
                  }}
                />
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={imageBusy}
                    onClick={() => imageInputRef.current?.click()}
                    className="inline-flex h-10 items-center gap-2 rounded-full bg-black/40 px-3.5 text-xs font-semibold ring-1 ring-[#f3ecff]/15 transition hover:bg-white/[0.07] disabled:opacity-50"
                  >
                    {imageBusy ? <Loader2 className="size-3.5 animate-spin" /> : <ImagePlus className="size-3.5" />}
                    {draft.design.image ? "Cambia immagine" : "Carica un’immagine"}
                  </button>
                  {draft.design.image ? (
                    <button
                      type="button"
                      onClick={() => onChange(setDesign(draft, { image: undefined }))}
                      className="inline-flex h-10 items-center gap-2 rounded-full bg-black/40 px-3.5 text-xs font-semibold text-rose-200/85 ring-1 ring-rose-300/15"
                    >
                      <Trash2 className="size-3.5" />
                      Rimuovi
                    </button>
                  ) : null}
                </div>
                <p className="mt-2 text-[0.65rem] text-[#f3ecff]/45">
                  Se non carichi nulla resta la foto profilo (nascosta in anonimo).
                </p>
                {imageErr ? <p className="mt-1 text-xs text-rose-300">{imageErr}</p> : null}
              </Section>

              <label className="block text-xs font-semibold">
                Testo sulla pallina
                <input
                  value={draft.design.label || ""}
                  onChange={(e) => onChange(setDesign(draft, { label: e.target.value.slice(0, MAX_ALBERO_LABEL) }))}
                  maxLength={MAX_ALBERO_LABEL}
                  placeholder="Es. Buon Natale"
                  className="mt-1 w-full rounded-xl bg-black/35 px-3 py-2.5 text-sm outline-none ring-1 ring-[#f3ecff]/12"
                />
              </label>
              {draft.design.label?.trim() ? (
                <div className="space-y-3">
                  <p className="text-[0.65rem] text-[#f3ecff]/50">
                    Trascina il testo nell’anteprima per spostarlo. Usa i cursori o i manici per dimensione e rotazione.
                  </p>
                  <label className="block text-xs font-semibold text-[#f3ecff]/80">
                    Dimensione testo {Math.round((draft.design.labelScale || 1) * 100)}%
                    <Range
                      className="mt-2"
                      min={45}
                      max={220}
                      value={Math.round((draft.design.labelScale || 1) * 100)}
                      aria-label="Dimensione testo"
                      onChange={(n) => onChange(setDesign(draft, { labelScale: n / 100 }))}
                    />
                  </label>
                  <label className="block text-xs font-semibold text-[#f3ecff]/80">
                    Rotazione testo {Math.round(draft.design.labelRotate || 0)}°
                    <Range
                      className="mt-2"
                      min={-180}
                      max={180}
                      value={Math.round(draft.design.labelRotate || 0)}
                      aria-label="Rotazione testo"
                      onChange={(n) => onChange(setDesign(draft, { labelRotate: n }))}
                    />
                  </label>
                </div>
              ) : null}

              <Section title="Carattere">
                <div className="grid grid-cols-3 gap-2">
                  {ALBERO_FONTS.map((f) => (
                    <Chip
                      key={f.id}
                      pressed={draft.design.labelFont === f.id}
                      onClick={() => onChange(setDesign(draft, { labelFont: f.id }))}
                    >
                      {f.label}
                    </Chip>
                  ))}
                </div>
              </Section>

              <Section title="Colore del testo">
                <AlberoColorPicker
                  size="sm"
                  value={draft.design.labelColor || "#fff8e7"}
                  swatches={LABEL_SWATCHES}
                  selectedId={labelSelected}
                  onChange={(hex) => onChange(setDesign(draft, { labelColor: hex }))}
                />
              </Section>

              <label className="block text-xs font-semibold">
                Dedica pubblica
                <textarea
                  ref={messageRef}
                  value={draft.message}
                  onChange={(e) => onChange({ ...draft, message: e.target.value.slice(0, 90) })}
                  rows={3}
                  maxLength={90}
                  placeholder="Il tuo desiderio…"
                  className={cn(
                    "mt-1 w-full resize-none rounded-xl bg-black/35 px-3 py-2.5 text-sm outline-none ring-1 ring-[#f3ecff]/12 focus:ring-[#5fe6ff]/60",
                    hint && draft.message.trim().length < 2 && "ring-2 ring-[#ffb468]/80",
                  )}
                />
                <span className="mt-1 block text-right text-[0.65rem] text-[#f3ecff]/40">{draft.message.length}/90</span>
              </label>
            </div>
          ) : null}

          {tab === "decorazioni" ? (
            <div className="mt-4 space-y-4">
              <p className="text-xs font-semibold text-[#f3ecff]/55">
                {(draft.design.stickers?.length || 0) > 0
                  ? `${draft.design.stickers!.length}/${MAX_ALBERO_STICKERS} sulla palla · trascina, ruota o ridimensiona`
                  : "Scegli una decorazione da mettere sulla palla"}
              </p>
              {(draft.design.stickers?.length || 0) > 0 ? (
                <div className="space-y-2">
                  <ul className="flex flex-wrap gap-1.5">
                    {draft.design.stickers!.map((st, i) => {
                      const def = getAlberoSticker(st.id);
                      if (!def) return null;
                      return (
                        <li key={`${st.id}-${i}`}>
                          <button
                            type="button"
                            onClick={() => removeSticker(i)}
                            className="inline-flex items-center gap-1.5 rounded-full bg-black/40 py-1 pl-1 pr-2 text-xs font-semibold ring-1 ring-[#f3ecff]/12 hover:bg-rose-400/15 hover:ring-rose-300/40"
                            aria-label={`Rimuovi ${def.label}`}
                          >
                            <AlberoStickerIcon sticker={def} className="size-6" />
                            {def.label}
                            <X className="size-3 text-[#f3ecff]/50" />
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                  <button
                    type="button"
                    onClick={() => onChange(setDesign(draft, { stickers: [] }))}
                    className="text-xs font-semibold text-rose-300/80 underline-offset-2 hover:underline"
                  >
                    Togli tutte
                  </button>
                </div>
              ) : null}
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#f3ecff]/40" />
                <input
                  value={stickerQuery}
                  onChange={(e) => setStickerQuery(e.target.value)}
                  placeholder="Cerca…"
                  className="w-full rounded-xl bg-black/35 py-2.5 pl-9 pr-3 text-sm outline-none ring-1 ring-[#f3ecff]/12"
                />
              </div>
              {stickerGroups.map((group) => (
                <section key={group.id} className="space-y-2">
                  <h3 className="text-[0.7rem] font-bold uppercase tracking-[0.16em] text-[#5fe6ff]/80">{group.label}</h3>
                  <ul className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                    {group.items.map((s) => (
                      <li key={s.id}>
                        <button
                          type="button"
                          onClick={() => addSticker(s.id)}
                          disabled={(draft.design.stickers?.length || 0) >= MAX_ALBERO_STICKERS}
                          className="flex w-full flex-col items-center gap-1.5 rounded-2xl bg-black/35 px-2 py-2.5 text-center hover:bg-[#5fe6ff]/15 disabled:opacity-40"
                        >
                          <AlberoStickerIcon sticker={s} className="size-12" />
                          <span className="line-clamp-2 text-[0.7rem] font-semibold leading-tight">{s.label}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          ) : null}
          </div>
          <footer className="border-t border-[#f3ecff]/10 bg-[#12081f] px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
            {hint ? (
              <p role="alert" className="mb-2.5 rounded-xl bg-[#ffb468]/12 px-3 py-2 text-center text-xs font-semibold text-[#ffd7a0] ring-1 ring-[#ffb468]/30">
                {hint}
              </p>
            ) : null}
            <button
              type="button"
              disabled={saving}
              onClick={onSave}
              className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-caramel to-ember text-sm font-semibold text-ink disabled:opacity-60"
            >
              {saving ? <Loader2 className="size-4 animate-spin" /> : isUpdate ? <Sparkles className="size-4" /> : <TreePine className="size-4" />}
              {isUpdate ? "Aggiorna palla" : "Scegli un ramo"}
            </button>
            {isUpdate && onRemove ? (
              <button
                type="button"
                disabled={removing || saving}
                onClick={onRemove}
                className="mt-2 inline-flex h-11 w-full items-center justify-center gap-2 rounded-2xl bg-white/10 text-sm font-semibold text-rose-300 ring-1 ring-rose-400/25 disabled:opacity-60"
              >
                {removing ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
                Rimuovi dall’albero
              </button>
            ) : null}
          </footer>
          </div>
        </div>
      </div>
    </div>
  );
}

function colorMetaHex(id: AlberoColor) {
  return ALBERO_COLORS.find((c) => c.id === id)?.hex || "#d4a24a";
}

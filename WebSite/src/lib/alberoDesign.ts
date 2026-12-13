/** Design custom della pallina (editor + payload API). */

export type AlberoShape = "sfera" | "stella" | "cuore" | "goccia" | "diamante";
export type AlberoPattern = "tinta" | "righe" | "pois" | "fiocchi";
export type AlberoFinish = "lucida" | "opaca" | "glitter" | "metallizzata";
export type AlberoLabelFont = "classico" | "elegante" | "moderno";
export type AlberoStrokeTool = "draw" | "erase" | "hl";

export type AlberoStroke = {
  t: AlberoStrokeTool;
  c: string;
  w: number;
  o: number;
  /** Sfumatura / morbidezza del tratto 0..1. */
  f?: number;
  pts: number[];
};

/** Disegna un tratto su canvas (pennello, evidenziatore, gomma). */
export function paintAlberoStroke(ctx: CanvasRenderingContext2D, stroke: AlberoStroke, size: number) {
  if (!stroke?.pts || stroke.pts.length < 4) return;
  const w = Math.max(1, (Number(stroke.w) || 7) * (size / 220));
  const feather = Math.min(1, Math.max(0, Number(stroke.f) || 0));
  const alpha = Math.max(0.05, Math.min(1, Number(stroke.o) || 1));
  ctx.save();
  ctx.lineWidth = w;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.shadowBlur = feather * w * 1.9;
  if (stroke.t === "erase") {
    ctx.globalCompositeOperation = "destination-out";
    ctx.strokeStyle = "rgba(0,0,0,1)";
    ctx.globalAlpha = alpha;
    ctx.shadowColor = "rgba(0,0,0,1)";
  } else {
    ctx.globalCompositeOperation = "source-over";
    ctx.strokeStyle = stroke.c || "#fff1bd";
    ctx.globalAlpha = stroke.t === "hl" ? alpha * 0.42 : alpha;
    ctx.shadowColor = String(stroke.c || "#fff1bd");
  }
  ctx.beginPath();
  ctx.moveTo(stroke.pts[0] * size, stroke.pts[1] * size);
  for (let i = 2; i < stroke.pts.length; i += 2) {
    ctx.lineTo(stroke.pts[i] * size, stroke.pts[i + 1] * size);
  }
  ctx.stroke();
  ctx.restore();
}

export type AlberoStickerInstance = {
  id: string;
  x: number;
  y: number;
  s: number;
  r: number;
};

export type AlberoDesign = {
  shape: AlberoShape;
  pattern: AlberoPattern;
  finish: AlberoFinish;
  colorHex?: string;
  label?: string;
  labelFont?: AlberoLabelFont;
  labelColor?: string;
  patternColor?: string;
  /** Foto custom (data URL jpeg/png), altrimenti avatar Discord. */
  image?: string;
  /** Scala della palla sull’albero (0.7–1.45). */
  baubleScale?: number;
  /** Rotazione della palla in gradi. */
  baubleRotate?: number;
  labelX?: number;
  labelY?: number;
  labelScale?: number;
  labelRotate?: number;
  strokes?: AlberoStroke[];
  stickers?: AlberoStickerInstance[];
};

export const ALBERO_SHAPES: { id: AlberoShape; label: string }[] = [
  { id: "sfera", label: "Sfera" },
  { id: "stella", label: "Stella" },
  { id: "cuore", label: "Cuore" },
  { id: "goccia", label: "Goccia" },
  { id: "diamante", label: "Diamante" },
];

export const ALBERO_PATTERNS: { id: AlberoPattern; label: string }[] = [
  { id: "tinta", label: "Tinta unita" },
  { id: "righe", label: "Righe" },
  { id: "pois", label: "Pois" },
  { id: "fiocchi", label: "Fiocchi" },
];

export const ALBERO_FINISHES: { id: AlberoFinish; label: string }[] = [
  { id: "lucida", label: "Lucida" },
  { id: "opaca", label: "Opaca" },
  { id: "glitter", label: "Glitter" },
  { id: "metallizzata", label: "Metallizzata" },
];

export const ALBERO_FONTS: { id: AlberoLabelFont; label: string }[] = [
  { id: "classico", label: "Classico" },
  { id: "elegante", label: "Elegante" },
  { id: "moderno", label: "Moderno" },
];

export const DEFAULT_ALBERO_DESIGN: AlberoDesign = {
  shape: "sfera",
  pattern: "tinta",
  finish: "lucida",
  label: "",
  labelFont: "classico",
  labelColor: "#fff8e7",
  patternColor: "#f0d9a0",
  baubleScale: 1,
  baubleRotate: 0,
  labelX: 0.5,
  labelY: 0.52,
  labelScale: 1,
  labelRotate: 0,
  strokes: [],
  stickers: [],
};

export const MAX_ALBERO_STICKERS = 12;
export const MAX_ALBERO_STROKES = 80;
export const MAX_ALBERO_STROKE_POINTS = 120;
export const MAX_ALBERO_LABEL = 28;
export const MAX_ALBERO_IMAGE = 160_000;

function clamp(n: unknown, min: number, max: number, fallback: number) {
  const v = Number(n);
  if (!Number.isFinite(v)) return fallback;
  return Math.min(max, Math.max(min, v));
}

export function sanitizeAlberoImage(raw: unknown): string {
  const s = String(raw || "").trim();
  if (!s || s.length > MAX_ALBERO_IMAGE) return "";
  if (!/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(s)) return "";
  return s;
}

const SHAPES = new Set<string>(ALBERO_SHAPES.map((s) => s.id));
const PATTERNS = new Set<string>(ALBERO_PATTERNS.map((p) => p.id));
const FINISHES = new Set<string>(ALBERO_FINISHES.map((f) => f.id));
const FONTS = new Set<string>(ALBERO_FONTS.map((f) => f.id));
const TOOLS = new Set<string>(["draw", "erase", "hl"]);

function clamp01(n: unknown, fallback = 0.5) {
  const v = Number(n);
  if (!Number.isFinite(v)) return fallback;
  return Math.min(1, Math.max(0, v));
}

function sanitizeHex(raw: unknown, fallback = ""): string {
  const s = String(raw || "").trim();
  if (/^#[0-9a-fA-F]{6}$/.test(s)) return s.toLowerCase();
  if (/^#[0-9a-fA-F]{3}$/.test(s)) {
    const r = s[1];
    const g = s[2];
    const b = s[3];
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  return fallback;
}

export function emptyAlberoDesign(partial?: Partial<AlberoDesign>): AlberoDesign {
  return {
    ...DEFAULT_ALBERO_DESIGN,
    ...partial,
    strokes: partial?.strokes ? [...partial.strokes] : [],
    stickers: partial?.stickers ? [...partial.stickers] : [],
  };
}

/** Sanitize client-side (prima del POST). `allowedStickerIds` = Set dal catalogo. */
export function sanitizeAlberoDesign(
  raw: unknown,
  allowedStickerIds: Set<string> | ReadonlySet<string>,
): AlberoDesign | null {
  if (!raw || typeof raw !== "object") return null;
  const d = raw as Record<string, unknown>;
  const shape = SHAPES.has(String(d.shape)) ? (String(d.shape) as AlberoShape) : "sfera";
  const pattern = PATTERNS.has(String(d.pattern)) ? (String(d.pattern) as AlberoPattern) : "tinta";
  const finish = FINISHES.has(String(d.finish)) ? (String(d.finish) as AlberoFinish) : "lucida";
  const labelFont = FONTS.has(String(d.labelFont)) ? (String(d.labelFont) as AlberoLabelFont) : "classico";
  const label = String(d.label || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_ALBERO_LABEL);
  const colorHex = sanitizeHex(d.colorHex);
  const labelColor = sanitizeHex(d.labelColor, "#fff8e7");
  const patternColor = sanitizeHex(d.patternColor, "#f0d9a0");
  const image = sanitizeAlberoImage(d.image);

  const strokesIn = Array.isArray(d.strokes) ? d.strokes : [];
  const strokes: AlberoStroke[] = [];
  for (const row of strokesIn.slice(0, MAX_ALBERO_STROKES)) {
    if (!row || typeof row !== "object") continue;
    const s = row as Record<string, unknown>;
    const t = String(s.t || "");
    if (!TOOLS.has(t)) continue;
    const ptsRaw = Array.isArray(s.pts) ? s.pts : [];
    const pts: number[] = [];
    for (let i = 0; i < ptsRaw.length && pts.length < MAX_ALBERO_STROKE_POINTS * 2; i++) {
      const n = Number(ptsRaw[i]);
      if (!Number.isFinite(n)) continue;
      pts.push(Math.min(1, Math.max(0, n)));
    }
    if (pts.length < 4) continue;
    strokes.push({
      t: t as AlberoStrokeTool,
      c: sanitizeHex(s.c, "#fff1bd") || "#fff1bd",
      w: Math.min(48, Math.max(1, Math.floor(Number(s.w) || 7))),
      o: Math.min(1, Math.max(0.05, Number(s.o) || 1)),
      f: Math.min(1, Math.max(0, Number(s.f) || 0)),
      pts,
    });
  }

  const stickersIn = Array.isArray(d.stickers) ? d.stickers : [];
  const stickers: AlberoStickerInstance[] = [];
  for (const row of stickersIn.slice(0, MAX_ALBERO_STICKERS)) {
    if (!row || typeof row !== "object") continue;
    const s = row as Record<string, unknown>;
    const id = String(s.id || "").trim();
    if (!allowedStickerIds.has(id)) continue;
    stickers.push({
      id,
      x: clamp01(s.x, 0.5),
      y: clamp01(s.y, 0.5),
      s: Math.min(2.2, Math.max(0.3, Number(s.s) || 1)),
      r: ((Number(s.r) || 0) % 360 + 360) % 360,
    });
  }

  return {
    shape,
    pattern,
    finish,
    ...(colorHex ? { colorHex } : {}),
    label,
    labelFont,
    labelColor,
    patternColor,
    ...(image ? { image } : {}),
    baubleScale: clamp(d.baubleScale, 0.7, 1.45, 1),
    baubleRotate: clamp(d.baubleRotate, -180, 180, 0),
    labelX: clamp01(d.labelX, 0.5),
    labelY: clamp01(d.labelY, 0.52),
    labelScale: clamp(d.labelScale, 0.45, 2.2, 1),
    labelRotate: clamp(d.labelRotate, -180, 180, 0),
    strokes,
    stickers,
  };
}

/** Stickers coprono l’avatar; i tratti restano sopra la foto. */
export function designHasArt(design?: AlberoDesign | null): boolean {
  if (!design) return false;
  return Boolean(design.stickers?.length);
}

import { apiUrl } from "./api";
import {
  emptyAlberoDesign,
  sanitizeAlberoDesign,
  type AlberoDesign,
} from "./alberoDesign";
import { ALBERO_STICKER_IDS } from "./alberoStickerCatalog";

export type AlberoColor = "ruby" | "gold" | "emerald" | "frost" | "amber" | "wine";

export type { AlberoDesign } from "./alberoDesign";
export {
  ALBERO_FINISHES,
  ALBERO_FONTS,
  ALBERO_PATTERNS,
  ALBERO_SHAPES,
  DEFAULT_ALBERO_DESIGN,
  designHasArt,
  emptyAlberoDesign,
  MAX_ALBERO_LABEL,
  MAX_ALBERO_STICKERS,
  sanitizeAlberoDesign,
} from "./alberoDesign";

export type AlberoOrnament = {
  id: string;
  userId: string;
  displayName: string;
  avatarUrl: string | null;
  message: string;
  color: AlberoColor;
  x: number;
  y: number;
  anonymous?: boolean;
  mine: boolean;
  likeCount?: number;
  likedByMe?: boolean;
  updatedAt: string | null;
  design?: AlberoDesign | null;
};

export type AlberoPayload = {
  ok: true;
  season: boolean;
  count: number;
  maxPerUser?: number;
  maxLikesGiven?: number;
  likesGiven?: number;
  likesLeft?: number;
  mine: AlberoOrnament | null;
  mineList?: AlberoOrnament[];
  ornaments: AlberoOrnament[];
  /** Foto/nick server Discord (stessi usati al salvataggio). */
  viewerAvatarUrl?: string | null;
  viewerDisplayName?: string | null;
};

export type AlberoResult =
  | { status: "ok"; data: AlberoPayload }
  | { status: "auth" }
  | { status: "forbidden" }
  | { status: "disabled" }
  | { status: "error"; message?: string };

export const ALBERO_COLORS: { id: AlberoColor; label: string; hex: string; glow: string }[] = [
  { id: "ruby", label: "Rubino", hex: "#c23b4a", glow: "rgba(194,59,74,0.55)" },
  { id: "gold", label: "Oro", hex: "#d4a24a", glow: "rgba(212,162,74,0.55)" },
  { id: "emerald", label: "Smeraldo", hex: "#2f7a55", glow: "rgba(47,122,85,0.5)" },
  { id: "frost", label: "Gelo", hex: "#8eb8c8", glow: "rgba(142,184,200,0.5)" },
  { id: "amber", label: "Ambra", hex: "#c9783a", glow: "rgba(201,120,58,0.55)" },
  { id: "wine", label: "Vinaccia", hex: "#7a2f48", glow: "rgba(122,47,72,0.5)" },
];

export const ALBERO_MAX_PER_USER = 2;
export const ALBERO_MAX_LIKES = 3;

/** Centro default: fronte dell’albero 3D (encoding angolo + altezza). */
export const TREE_DEFAULT = { x: 0.5, y: 0.38 };

/** Aspect della media salotto (jpg/mp4). */
export const ALBERO_MEDIA_ASPECT = 16 / 9;

/** object-position allineato a AlberoScene (desktop sticky). */
export const ALBERO_COVER_POS = { x: 0.58, y: 0.45 };

/** Layout object-fit:cover della media nel contenitore. */
export function alberoCoverLayout(
  cw: number,
  ch: number,
  posX = ALBERO_COVER_POS.x,
  posY = ALBERO_COVER_POS.y,
) {
  const ca = cw / Math.max(1, ch);
  if (ca > ALBERO_MEDIA_ASPECT) {
    const mw = cw;
    const mh = cw / ALBERO_MEDIA_ASPECT;
    return { mx: 0, my: (ch - mh) * posY, mw, mh };
  }
  const mh = ch;
  const mw = ch * ALBERO_MEDIA_ASPECT;
  return { mx: (cw - mw) * posX, my: 0, mw, mh };
}

/** Client → coordinate 0–1 nello spazio media. */
export function clientToAlberoMedia(clientX: number, clientY: number, rect: DOMRect) {
  const { mx, my, mw, mh } = alberoCoverLayout(rect.width, rect.height);
  return {
    x: (clientX - rect.left - mx) / Math.max(1, mw),
    y: (clientY - rect.top - my) / Math.max(1, mh),
  };
}

/** Media 0–1 → % CSS sul contenitore (per posizionare le palle). */
export function alberoMediaToCssPercent(x: number, y: number, cw: number, ch: number) {
  const { mx, my, mw, mh } = alberoCoverLayout(cw, ch);
  return {
    left: ((mx + x * mw) / Math.max(1, cw)) * 100,
    top: ((my + y * mh) / Math.max(1, ch)) * 100,
  };
}

/** Dimensione palla in px in base a quante ce ne sono (più palle → più piccole). */
export function baubleSizeForCount(count: number, compact = false): number {
  const n = Math.max(1, count);
  let base = 34;
  if (n >= 80) base = 22;
  else if (n >= 40) base = 24;
  else if (n >= 20) base = 28;
  else if (n >= 10) base = 30;
  if (compact) base = Math.max(20, base - 4);
  return base;
}

export function colorMeta(id: string) {
  return ALBERO_COLORS.find((c) => c.id === id) || ALBERO_COLORS[1];
}

export async function loadAlbero(token?: string | null): Promise<AlberoResult> {
  try {
    const headers: Record<string, string> = { Accept: "application/json" };
    if (token) headers.Authorization = `Bearer ${token}`;
    const r = await fetch(apiUrl("/webhooks/site-albero"), { headers, cache: "no-store" });
    if (r.status === 401) return { status: "auth" };
    if (r.status === 403) return { status: "forbidden" };
    const j = await r.json().catch(() => null);
    if (r.status === 503 || j?.error === "albero_disabled") return { status: "disabled" };
    if (!r.ok || !j?.ok) {
      return { status: "error", message: String(j?.message || "Errore caricamento albero.") };
    }
    return { status: "ok", data: j as AlberoPayload };
  } catch {
    return { status: "error", message: "Rete non disponibile." };
  }
}

export async function saveAlberoOrnament(
  token: string,
  body: {
    id?: string | null;
    message: string;
    x: number;
    y: number;
    color: AlberoColor;
    anonymous?: boolean;
    design?: AlberoDesign | null;
  },
): Promise<{ ok: true; ornament: AlberoOrnament } | { ok: false; message: string }> {
  try {
    const design = body.design
      ? sanitizeAlberoDesign(body.design, ALBERO_STICKER_IDS) || emptyAlberoDesign()
      : undefined;
    const r = await fetch(apiUrl("/webhooks/site-albero"), {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ ...body, design }),
      cache: "no-store",
    });
    const j = await r.json().catch(() => null);
    if (!r.ok || !j?.ok || !j?.ornament) {
      return { ok: false, message: String(j?.message || "Salvataggio non riuscito.") };
    }
    return { ok: true, ornament: j.ornament as AlberoOrnament };
  } catch {
    return { ok: false, message: "Rete non disponibile." };
  }
}

export async function deleteAlberoOrnament(
  token: string,
  id?: string | null,
): Promise<{ ok: true } | { ok: false; message: string }> {
  try {
    const qs = id ? `?id=${encodeURIComponent(id)}` : "";
    const r = await fetch(apiUrl(`/webhooks/site-albero${qs}`), {
      method: "DELETE",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
      },
      cache: "no-store",
    });
    const j = await r.json().catch(() => null);
    if (!r.ok || !j?.ok) {
      return { ok: false, message: String(j?.message || "Rimozione non riuscita.") };
    }
    return { ok: true };
  } catch {
    return { ok: false, message: "Rete non disponibile." };
  }
}

export async function likeAlberoOrnament(
  token: string,
  id: string,
): Promise<
  | { ok: true; liked: boolean; ornament: AlberoOrnament; likesLeft: number }
  | { ok: false; message: string; likesLeft?: number }
> {
  try {
    const r = await fetch(apiUrl("/webhooks/site-albero/like"), {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ id }),
      cache: "no-store",
    });
    const j = await r.json().catch(() => null);
    if (!r.ok || !j?.ok || !j?.ornament) {
      return {
        ok: false,
        message: String(j?.message || "Mi piace non riuscito."),
        likesLeft: typeof j?.likesLeft === "number" ? j.likesLeft : undefined,
      };
    }
    return {
      ok: true,
      liked: Boolean(j.liked),
      ornament: j.ornament as AlberoOrnament,
      likesLeft: Math.max(0, Math.floor(Number(j.likesLeft) || 0)),
    };
  } catch {
    return { ok: false, message: "Rete non disponibile." };
  }
}

/** Chioma 3D: y = altezza, x = angolo intorno al tronco (0–1). */
export function pointOnTree(x: number, y: number): boolean {
  return y >= 0.16 && y <= 0.72 && x >= 0 && x <= 1;
}

export function snapToTree(x: number, y: number): { x: number; y: number } {
  const yy = Math.min(0.72, Math.max(0.16, y));
  let xx = x;
  if (!Number.isFinite(xx)) xx = TREE_DEFAULT.x;
  xx = ((xx % 1) + 1) % 1;
  return { x: xx, y: yy };
}

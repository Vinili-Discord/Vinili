import { copyImageToClipboard, desktopSaveFile, shouldUseOsFileShare } from "@/lib/desktop-app";
import { sizedDiscordCdn } from "@/lib/discord-cdn";
import { cdnUrl } from "@/lib/site";
import { fmt, wrappedPeriodLabel, type WrappedPayload } from "@/lib/wrapped";
import { moodForStoryKey, type WrappedMood } from "@/lib/wrappedMoods";
import { buildStoryCards, type StoryCard } from "@/lib/wrappedStories";

export type WrappedShareFormat = "story" | "square";

export type WrappedShareCard = {
  id: string;
  label: string;
  format: WrappedShareFormat;
  width: number;
  height: number;
  blob: Blob;
  file: File;
  objectUrl: string;
};

const FONT_DISPLAY = '"Cormorant Garamond", "Cormorant", Georgia, serif';
const FONT_BODY = "Inter, system-ui, sans-serif";
/** JPEG più veloce del PNG; 810px basta su Stories/WhatsApp. */
const STORY_W = 810;
const STORY_H = 1440;
const SQUARE = 810;
const JPEG_Q = 0.86;

type CacheEntry = { key: string; cards: WrappedShareCard[]; at: number };
let cache: CacheEntry | null = null;
let inflight: { key: string; promise: Promise<WrappedShareCard[]> } | null = null;

function cacheKey(data: WrappedPayload) {
  return `${data.user.id}:${data.period || "yearly"}:${data.monthKey || data.year}:${data.allTime.level}:${data.allTime.messagesTotal}:${data.allTime.voiceTotalSeconds}:${data.allTime.votesTotal}:${data.archetype.id}:highlights14deck:${buildStoryCards(data).length}`;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function loadImage(src: string, cors = true, timeoutMs = 900): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (!src) {
      resolve(null);
      return;
    }
    const img = new Image();
    let done = false;
    const finish = (v: HTMLImageElement | null) => {
      if (done) return;
      done = true;
      resolve(v);
    };
    const t = window.setTimeout(() => finish(null), timeoutMs);
    if (cors) img.crossOrigin = "anonymous";
    img.decoding = "async";
    img.onload = () => {
      window.clearTimeout(t);
      finish(img);
    };
    img.onerror = () => {
      window.clearTimeout(t);
      finish(null);
    };
    img.src = src;
  });
}

function paintAvatar(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | null,
  cx: number,
  cy: number,
  size: number,
  initials: string,
) {
  const r = size / 2;
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r + 4, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(226, 85, 255,0.55)";
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();
  if (img) {
    const scale = Math.max(size / img.naturalWidth, size / img.naturalHeight);
    const dw = img.naturalWidth * scale;
    const dh = img.naturalHeight * scale;
    ctx.drawImage(img, cx - dw / 2, cy - dh / 2, dw, dh);
  } else {
    ctx.fillStyle = "#2a1a4a";
    ctx.fillRect(cx - r, cy - r, size, size);
    ctx.fillStyle = "#d9c8ff";
    ctx.font = `600 ${Math.round(size * 0.36)}px ${FONT_DISPLAY}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(initials.slice(0, 2).toUpperCase(), cx, cy + 2);
  }
  ctx.restore();
}

function canvasToJpegBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("jpeg_failed"))),
      "image/jpeg",
      JPEG_Q,
    );
  });
}

function revokeCards(cards: WrappedShareCard[] | null | undefined) {
  for (const c of cards || []) {
    try {
      URL.revokeObjectURL(c.objectUrl);
    } catch {
      /* ignore */
    }
  }
}

/** Blob URL fresco da blob (le URL vecchie possono essere già revocate). */
export function objectUrlFromCard(card: WrappedShareCard): string {
  return URL.createObjectURL(card.blob);
}

/** Taglia il testo con "…" finché sta nella larghezza. */
function fit(ctx: CanvasRenderingContext2D, text: string, maxW: number) {
  let t = text;
  if (ctx.measureText(t).width <= maxW) return t;
  while (t.length > 2 && ctx.measureText(`${t}…`).width > maxW) t = t.slice(0, -1);
  return `${t.trimEnd()}…`;
}

/* il nome senza emoji (su un'immagine escono spesso come quadratini) */
function plainName(raw: string) {
  const out = String(raw || "")
    .replace(/[\p{Extended_Pictographic}\u{1F3FB}-\u{1F3FF}\u{FE0F}\u{200D}\u{20E3}]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
  return out || String(raw || "").trim() || "Tu";
}

/** «1.234 messaggi» → numero e unità (h e min per esteso) */
function splitStat(stat?: string) {
  const m = String(stat || "").match(/^([\d.,]+)\s*(.*)$/);
  if (!m) return { num: String(stat || ""), unit: "" };
  /* «41% di sera»: il % resta attaccato al numero */
  const pct = (m[2] || "").startsWith("%");
  const rest = pct ? m[2]!.slice(1).trim() : m[2] || "";
  const unit = rest === "h" ? "ore" : rest === "min" ? "minuti" : rest;
  return { num: pct ? `${m[1]!}%` : m[1]!, unit };
}

/* retino a puntini, come una stampa */
function paintDots(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string, step = 18, r = 2.2) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.fillStyle = color;
  for (let yy = y + step / 2; yy < y + h; yy += step) {
    for (let xx = x + step / 2; xx < x + w; xx += step) {
      ctx.beginPath();
      ctx.arc(xx, yy, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

/** Logo Discord (24×24) per il badge del riquadro giradischi. */
const DISCORD_PATH =
  "M20.317 4.3698a19.7913 19.7913 0 00-4.8851-1.5152.0741.0741 0 00-.0785.0371c-.211.3753-.4447.8648-.6083 1.2495-1.8447-.2762-3.68-.2762-5.4868 0-.1636-.3933-.4058-.8742-.6177-1.2495a.077.077 0 00-.0785-.037 19.7363 19.7363 0 00-4.8852 1.515.0699.0699 0 00-.0321.0277C.5334 9.0458-.319 13.5799.0992 18.0578a.0824.0824 0 00.0312.0561c2.0528 1.5076 4.0413 2.4228 5.9929 3.0294a.0777.0777 0 00.0842-.0276c.4616-.6304.8731-1.2952 1.226-1.9942a.076.076 0 00-.0416-.1057c-.6528-.2476-1.2743-.5495-1.8722-.8923a.077.077 0 01-.0076-.1277c.1258-.0943.2517-.1923.3718-.2914a.0743.0743 0 01.0776-.0105c3.9278 1.7933 8.18 1.7933 12.0614 0a.0739.0739 0 01.0785.0095c.1202.099.246.1981.3728.2924a.077.077 0 01-.0066.1276 12.2986 12.2986 0 01-1.873.8914.0766.0766 0 00-.0407.1067c.3604.698.7719 1.3628 1.225 1.9932a.076.076 0 00.0842.0286c1.961-.6067 3.9495-1.5219 6.0023-3.0294a.077.077 0 00.0313-.0552c.5004-5.177-.8382-9.6739-3.5485-13.6604a.061.061 0 00-.0312-.0286zM8.02 15.3312c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9555-2.4189 2.157-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.9555 2.4189-2.1569 2.4189zm7.9748 0c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9554-2.4189 2.1569-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.946 2.4189-2.1568 2.4189Z";

/**
 * Riquadro del giradischi nell'angolo in basso a destra, come la scheda «Entra» della home:
 * vetro caldo inclinato che esce dal bordo, badge Discord, giradischi col disco del server e tasto «Entra».
 * Disegnato a mano (niente immagine sgranata).
 */
/** Parte piena di `giradischi.png` (489×275): il riquadro col giradischi, senza il bagliore trasparente intorno. */
const DECK_CARD_BOX = { x: 134 / 489, y: 82 / 275, w: 214 / 489, h: 154 / 275 };

/**
 * Riquadro «Entra» della home (immagine originale `giradischi.png`) che esce dall'angolo in basso a destra,
 * inclinato. Se l'immagine non c'è, lo disegna a mano.
 */
function paintDeckCorner(
  ctx: CanvasRenderingContext2D,
  deck: HTMLImageElement | null,
  logo: HTMLImageElement | null,
  width: number,
  height: number,
  story: boolean,
) {
  if (!deck || !deck.naturalWidth) {
    paintDeckCard(ctx, logo, width, height, story);
    return;
  }
  /* larghezza del riquadro sulla card; l'immagine intera è più grande per il bagliore intorno */
  const cardW = story ? width * 0.56 : width * 0.42;
  const scale = cardW / (DECK_CARD_BOX.w * deck.naturalWidth);
  const iw = deck.naturalWidth * scale;
  const ih = deck.naturalHeight * scale;
  const cardH = DECK_CARD_BOX.h * ih;
  /* centro del riquadro: esce dall'angolo ma lascia vedere disco e «Entra» */
  const cx = width - cardW * 0.34;
  const cy = height - cardH * (story ? 0.42 : 0.4);
  const ox = (DECK_CARD_BOX.x + DECK_CARD_BOX.w / 2) * iw;
  const oy = (DECK_CARD_BOX.y + DECK_CARD_BOX.h / 2) * ih;
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.translate(cx, cy);
  ctx.rotate((-9 * Math.PI) / 180);
  ctx.shadowColor = "rgba(0,0,0,0.55)";
  ctx.shadowBlur = cardW * 0.1;
  ctx.shadowOffsetY = cardW * 0.03;
  ctx.drawImage(deck, -ox, -oy, iw, ih);
  ctx.restore();
}

function paintDeckCard(ctx: CanvasRenderingContext2D, logo: HTMLImageElement | null, width: number, height: number, story: boolean) {
  const w = story ? width * 0.6 : width * 0.42;
  const h = w * 0.86;
  /* esce dall'angolo ma lascia vedere disco e tasto «Entra» */
  const cx = width - w * 0.34;
  const cy = height - h * (story ? 0.42 : 0.4);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate((-9 * Math.PI) / 180);
  const x = -w / 2;
  const y = -h / 2;
  const r = w * 0.09;

  /* vetro caldo con bagliore */
  ctx.shadowColor = "rgba(0,0,0,0.6)";
  ctx.shadowBlur = w * 0.12;
  ctx.shadowOffsetY = w * 0.04;
  roundRect(ctx, x, y, w, h, r);
  const g = ctx.createLinearGradient(x, y, x + w, y + h);
  g.addColorStop(0, "rgba(70, 36, 120,0.97)");
  g.addColorStop(0.55, "rgba(36, 18, 70,0.97)");
  g.addColorStop(1, "rgba(20, 10, 40,0.97)");
  ctx.fillStyle = g;
  ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.lineWidth = Math.max(1.5, w * 0.006);
  ctx.strokeStyle = "rgba(95, 230, 255,0.35)";
  ctx.stroke();
  const glow = ctx.createRadialGradient(x + w * 0.25, y + h * 0.1, 0, x + w * 0.25, y + h * 0.1, w * 0.8);
  glow.addColorStop(0, "rgba(95, 230, 255,0.22)");
  glow.addColorStop(1, "rgba(95, 230, 255,0)");
  roundRect(ctx, x, y, w, h, r);
  ctx.fillStyle = glow;
  ctx.fill();

  /* piatto del giradischi */
  const px = x + w * 0.1;
  const py = y + h * 0.16;
  const pw = w * 0.8;
  const ph = h * 0.6;
  roundRect(ctx, px, py, pw, ph, w * 0.05);
  const pg = ctx.createLinearGradient(px, py, px, py + ph);
  pg.addColorStop(0, "#2e1a52");
  pg.addColorStop(1, "#150b2b");
  ctx.fillStyle = pg;
  ctx.fill();
  ctx.strokeStyle = "rgba(240, 228, 255,0.12)";
  ctx.lineWidth = Math.max(1, w * 0.004);
  ctx.stroke();

  /* disco */
  const rr = ph * 0.43;
  const rcx = px + pw * 0.42;
  const rcy = py + ph * 0.5;
  paintRecord(ctx, logo, rcx, rcy, rr);

  /* braccio */
  const ax = px + pw * 0.86;
  const ay = py + ph * 0.16;
  ctx.lineCap = "round";
  ctx.strokeStyle = "#b9aee0";
  ctx.lineWidth = Math.max(2, w * 0.016);
  ctx.beginPath();
  ctx.moveTo(ax, ay);
  ctx.lineTo(ax - pw * 0.02, ay + ph * 0.5);
  ctx.lineTo(rcx + rr * 0.55, rcy + rr * 0.5);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(ax, ay, w * 0.035, 0, Math.PI * 2);
  ctx.fillStyle = "#1e1238";
  ctx.fill();
  ctx.strokeStyle = "rgba(240, 228, 255,0.25)";
  ctx.lineWidth = Math.max(1, w * 0.005);
  ctx.stroke();

  /* badge Discord in alto a sinistra */
  const bs = w * 0.13;
  const bx = x + w * 0.06;
  const by = y + h * 0.02 - bs * 0.35;
  roundRect(ctx, bx, by, bs, bs, bs * 0.28);
  ctx.fillStyle = "#5865F2";
  ctx.shadowColor = "rgba(88,101,242,0.6)";
  ctx.shadowBlur = bs * 0.5;
  ctx.fill();
  ctx.shadowColor = "transparent";
  try {
    const p = new Path2D(DISCORD_PATH);
    ctx.save();
    const k = (bs * 0.62) / 24;
    ctx.translate(bx + bs * 0.19, by + bs * 0.2);
    ctx.scale(k, k);
    ctx.fillStyle = "#ffffff";
    ctx.fill(p);
    ctx.restore();
  } catch {
    /* Path2D non disponibile: resta il badge */
  }

  /* tasto «Entra» */
  const bw = w * 0.42;
  const bh = h * 0.13;
  const btx = x + (w - bw) / 2;
  const bty = y + h * 0.81;
  roundRect(ctx, btx, bty, bw, bh, bh / 2);
  const bg = ctx.createLinearGradient(btx, bty, btx, bty + bh);
  bg.addColorStop(0, "#e255ff");
  bg.addColorStop(1, "#8a2bb0");
  ctx.fillStyle = bg;
  ctx.shadowColor = "rgba(226, 85, 255,0.55)";
  ctx.shadowBlur = bh * 0.6;
  ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.fillStyle = "#f7f1ff";
  ctx.font = `700 ${Math.round(bh * 0.46)}px ${FONT_BODY}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("Entra", btx + bw / 2, bty + bh / 2 + 1);
  ctx.restore();
  ctx.textBaseline = "alphabetic";
}

/** Palette di scorta se due mood hanno paper troppo simili. */
const SHARE_PAPER_FALLBACK = ["#d4512c", "#183b45", "#efe3cc", "#1e4d9c", "#4f6428", "#7b2f55", "#e6a935", "#2b2150"] as const;

/* il vinile: il logo del disco, o solchi disegnati se non si carica */
function paintRecord(ctx: CanvasRenderingContext2D, logo: HTMLImageElement | null, cx: number, cy: number, r: number) {
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.55)";
  ctx.shadowBlur = 40;
  ctx.shadowOffsetY = 18;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = "#111";
  ctx.fill();
  ctx.restore();
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  if (logo) ctx.drawImage(logo, cx - r, cy - r, r * 2, r * 2);
  else {
    for (let i = 0; i < 20; i++) {
      ctx.beginPath();
      ctx.arc(cx, cy, r - i * (r / 24), 0, Math.PI * 2);
      ctx.strokeStyle = i % 2 ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.5)";
      ctx.lineWidth = r / 24;
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.3, 0, Math.PI * 2);
    ctx.fillStyle = "#e255ff";
    ctx.fill();
  }
  ctx.restore();
}

/** Pochi brani in evidenza: la card non è un resoconto completo. */
const SHARE_TRACK_ORDER = ["messages", "voice", "days", "peak", "games", "owl", "channel", "support", "particular", "board", "skull"] as const;

function pickShareHighlights(stories: StoryCard[], max = 5): StoryCard[] {
  const pool = stories.filter((c) => c.stat && !["hello", "share", "role", "thanks", "boost", "voicechannel"].includes(c.key));
  const byKey = new Map(pool.map((c) => [c.key, c]));
  const out: StoryCard[] = [];
  for (const k of SHARE_TRACK_ORDER) {
    const hit = byKey.get(k);
    if (hit) {
      out.push(hit);
      byKey.delete(k);
      if (out.length >= max) return out;
    }
  }
  for (const c of byKey.values()) {
    out.push(c);
    if (out.length >= max) break;
  }
  return out;
}

/**
 * Card da condividere: busta vinile grande + poche highlight leggibili
 * (stile copertina / etichetta caffè, non dashboard).
 */
async function makeCard(
  data: WrappedPayload,
  format: WrappedShareFormat,
  avatar: HTMLImageElement | null,
  logo: HTMLImageElement | null,
  deck: HTMLImageElement | null = null,
): Promise<WrappedShareCard> {
  const story = format === "story";
  const width = story ? STORY_W : SQUARE;
  const height = story ? STORY_H : SQUARE;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) throw new Error("no_2d");

  const stories = buildStoryCards(data);
  const role = stories.find((c) => c.key === "role");
  const highlights = pickShareHighlights(stories, story ? 5 : 4);
  const a = data.allTime;
  const name = plainName(data.user.displayName || data.user.username || "Tu");
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0] || "")
    .join("");
  const period = wrappedPeriodLabel(data);
  const pad = story ? 48 : 34;
  const roleLabel = (role?.title || data.archetype.label || "").toUpperCase();

  /* fondo espresso + fascia terracotta a retino */
  ctx.fillStyle = "#10091f";
  ctx.fillRect(0, 0, width, height);
  ctx.save();
  ctx.beginPath();
  /* stessa fascia diagonale in storia e quadrata (la quadrata ricalca la storia, in piccolo) */
  ctx.moveTo(0, height * (story ? 0.1 : 0.12));
  ctx.lineTo(width, 0);
  ctx.lineTo(width, height * (story ? 0.42 : 0.46));
  ctx.lineTo(0, height * (story ? 0.52 : 0.58));
  ctx.closePath();
  ctx.fillStyle = "#d63cf0";
  ctx.fill();
  ctx.clip();
  paintDots(ctx, 0, 0, width, height, "rgba(30, 10, 60,0.28)", 15, 2.1);
  ctx.restore();

  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";

  /* brand */
  let y = story ? 78 : 52;
  ctx.fillStyle = "#5fe6ff";
  ctx.font = `700 ${story ? 17 : 13}px ${FONT_BODY}`;
  ctx.fillText(`VINILI · ${period.toUpperCase()}`, pad, y);

  y += story ? 58 : 40;
  ctx.fillStyle = "#f3ecff";
  ctx.font = `600 ${story ? 64 : 42}px ${FONT_DISPLAY}`;
  ctx.fillText("Il tuo", pad, y);
  const wIl = ctx.measureText("Il tuo ").width;
  ctx.fillStyle = "#5fe6ff";
  ctx.font = `italic 600 ${story ? 64 : 42}px ${FONT_DISPLAY}`;
  ctx.fillText("Rewind", pad + wIl, y);

  /* busta grande: protagonista della card */
  const S = story ? 460 : 290;
  const sx = (width - S) / 2 - (story ? 28 : 24);
  const sy = y + (story ? 28 : 20);
  paintRecord(ctx, logo, sx + S * 0.97, sy + S / 2, S * 0.46);

  ctx.save();
  ctx.translate(sx + S / 2, sy + S / 2);
  ctx.rotate((-2.4 * Math.PI) / 180);
  ctx.translate(-(sx + S / 2), -(sy + S / 2));
  ctx.shadowColor = "rgba(0,0,0,0.65)";
  ctx.shadowBlur = 56;
  ctx.shadowOffsetY = 26;
  ctx.fillStyle = "#f1eaff";
  ctx.fillRect(sx, sy, S, S);
  ctx.shadowColor = "transparent";
  paintDots(ctx, sx + S * 0.52, sy + S * 0.55, S * 0.48, S * 0.45, "rgba(214, 60, 240,0.28)", story ? 16 : 12, story ? 2.4 : 1.7);

  const ip = story ? 36 : 22;
  ctx.fillStyle = "rgba(20, 11, 40,0.65)";
  ctx.font = `700 ${story ? 16 : 11}px ${FONT_BODY}`;
  ctx.textAlign = "left";
  ctx.fillText("VINILI REWIND", sx + ip, sy + ip + (story ? 13 : 9));
  ctx.textAlign = "right";
  ctx.fillText("33 GIRI", sx + S - ip, sy + ip + (story ? 13 : 9));

  const av = story ? 132 : 78;
  const acx = sx + ip + av / 2;
  const acy = sy + ip + (story ? 48 : 30) + av / 2;
  ctx.beginPath();
  ctx.arc(acx, acy, av / 2 + (story ? 7 : 5), 0, Math.PI * 2);
  ctx.fillStyle = "#d63cf0";
  ctx.fill();
  paintAvatar(ctx, avatar, acx, acy, av, initials || "?");

  ctx.textAlign = "left";
  ctx.fillStyle = "#180d2f";
  ctx.font = `600 ${story ? 56 : 34}px ${FONT_DISPLAY}`;
  ctx.fillText(fit(ctx, name, S - ip * 2), sx + ip, sy + S - ip - (story ? 52 : 32));
  ctx.fillStyle = "#d63cf0";
  ctx.font = `700 ${story ? 18 : 12}px ${FONT_BODY}`;
  ctx.fillText(fit(ctx, `LATO A · ${roleLabel}`, S - ip * 2), sx + ip, sy + S - ip - (story ? 14 : 8));
  ctx.restore();

  /* una riga di meta: livello + rank, tipografia etichetta */
  const metaY = sy + S + (story ? 42 : 28);
  ctx.textAlign = "center";
  ctx.fillStyle = "rgba(243, 236, 255,0.72)";
  ctx.font = `700 ${story ? 18 : 13}px ${FONT_BODY}`;
  const meta = [
    `Lv. ${fmt(a.level)}`,
    `#${fmt(a.allTimeRank)}`,
    a.betterThanPct > 0 ? `Top ${Math.max(1, 100 - a.betterThanPct)}%` : "",
  ]
    .filter(Boolean)
    .join("   ·   ");
  ctx.fillText(meta, width / 2, metaY);

  /* riquadri 2 colonne; footer sotto */
  const top = metaY + (story ? 28 : 20);
  const footerReserve = story ? 52 : 36;
  const gapX = story ? 14 : 10;
  const gapY = story ? 12 : 10;
  const nHi = highlights.length;
  const hiRows = Math.ceil(nHi / 2);
  const gridRows = Math.max(1, hiRows);
  const gridBottom = height - footerReserve;

  if (nHi) {
    const gridW = width - pad * 2;
    const cellW = (gridW - gapX) / 2;
    const cellH = Math.min(story ? 136 : 120, (gridBottom - top - gapY * Math.max(0, gridRows - 1)) / Math.max(1, gridRows));
    const usedPapers: string[] = [];

    highlights.forEach((t, i) => {
      const col = i % 2;
      const row = Math.floor(i / 2);
      const x = pad + col * (cellW + gapX);
      const cy = top + row * (cellH + gapY);
      const m = moodForStoryKey(t.key);
      const { num, unit } = splitStat(t.stat);

      let paper = m.paper;
      let ink = m.ink;
      let mark = m.mark;
      if (usedPapers.includes(paper.toLowerCase())) {
        paper = SHARE_PAPER_FALLBACK[i % SHARE_PAPER_FALLBACK.length]!;
        const dark =
          paper === "#183b45" ||
          paper === "#1e4d9c" ||
          paper === "#4f6428" ||
          paper === "#7b2f55" ||
          paper === "#2b2150" ||
          paper === "#d4512c";
        ink = dark ? "#f7f1ff" : "#180d2f";
        mark = dark ? (paper === "#d4512c" ? "#1a0833" : "#5fe6ff") : "#d63cf0";
        if (paper === "#d4512c") {
          ink = "#f7f1ff";
          mark = "#1a0833";
        }
      }
      usedPapers.push(paper.toLowerCase());

      roundRect(ctx, x, cy, cellW, cellH, story ? 20 : 14);
      ctx.fillStyle = paper;
      ctx.fill();

      const tp = story ? 16 : 12;
      const kickFs = Math.round(Math.min(story ? 13 : 11, cellH * 0.12));
      const unitFs = Math.round(Math.min(story ? 13 : 11, cellH * 0.11));
      const headH = tp + kickFs + 6;
      const footH = unit ? tp + unitFs + 4 : tp;
      const midTop = cy + headH;
      const midBot = cy + cellH - footH;
      const midH = Math.max(16, midBot - midTop);
      const innerW = cellW - tp * 2;

      ctx.textAlign = "left";
      ctx.textBaseline = "alphabetic";
      ctx.fillStyle = mark;
      ctx.font = `700 ${kickFs}px ${FONT_BODY}`;
      ctx.fillText(fit(ctx, t.kicker.toUpperCase(), innerW), x + tp, cy + tp + kickFs);

      let numFs = Math.min(story ? 40 : 26, midH * 0.78);
      ctx.font = `600 ${Math.round(numFs)}px ${FONT_DISPLAY}`;
      while (numFs > 14 && ctx.measureText(String(num)).width > innerW) {
        numFs -= 1;
        ctx.font = `600 ${Math.round(numFs)}px ${FONT_DISPLAY}`;
      }
      const maxGlyph = midH * 0.86;
      if (numFs > maxGlyph) numFs = Math.max(14, maxGlyph);
      ctx.font = `600 ${Math.round(numFs)}px ${FONT_DISPLAY}`;
      const numText = fit(ctx, String(num), innerW);
      const nm = ctx.measureText(numText);
      const asc = Math.max(nm.actualBoundingBoxAscent || 0, numFs * 0.7);
      const desc = Math.max(nm.actualBoundingBoxDescent || 0, numFs * 0.1);
      const base = midTop + (midH - (asc + desc)) / 2 + asc;
      ctx.fillStyle = ink;
      ctx.fillText(numText, x + tp, base);

      if (unit) {
        ctx.globalAlpha = 0.7;
        ctx.fillStyle = ink;
        ctx.font = `700 ${unitFs}px ${FONT_BODY}`;
        ctx.fillText(fit(ctx, unit.toUpperCase(), innerW), x + tp, cy + cellH - tp);
        ctx.globalAlpha = 1;
      }
    });

  }

  /* dopo i riquadri: il riquadro del giradischi che esce dall'angolo in basso a destra (come la home) */
  paintDeckCorner(ctx, deck, logo, width, height, story);

  ctx.fillStyle = "rgba(243, 236, 255,0.5)";
  ctx.font = `600 ${story ? 17 : 12}px ${FONT_BODY}`;
  /* a sinistra: a destra c'è il riquadro del giradischi */
  ctx.textAlign = "left";
  ctx.textBaseline = "bottom";
  ctx.fillText("vinili.xyz/rewind", pad, height - (story ? 24 : 14));

  const blob = await canvasToJpegBlob(canvas);
  const slug = data.period === "monthly" ? String(data.monthKey || data.year) : String(data.year);
  const fileName = `vinili-wrapped-${slug}-${format}.jpg`;
  const file = new File([blob], fileName, { type: "image/jpeg" });
  const objectUrl = URL.createObjectURL(blob);

  return {
    id: format,
    label: story ? "Storia (9:16)" : "Quadrata (1:1)",
    format,
    width,
    height,
    blob,
    file,
    objectUrl,
  };
}

async function buildAll(data: WrappedPayload, onFirst?: (card: WrappedShareCard) => void): Promise<WrappedShareCard[]> {
  const avatarUrl = sizedDiscordCdn(data.user.avatarUrl, 256, { animate: false });
  const [avatar, logo, deck] = await Promise.all([
    loadImage(avatarUrl, true, 800),
    /* il logo sta sul CDN (altra origine): senza CORS "sporca" la tela e l'immagine non si può più esportare */
    loadImage(cdnUrl("/images/logo-disco.png"), true, 900),
    /* riquadro «Entra» della home, immagine originale (stessa origine: la tela resta esportabile) */
    loadImage("/images/giradischi.png?v=rw1", true, 1200),
  ]);

  /* se un'immagine blocca comunque l'esportazione, la card si rifà senza immagini invece di fallire */
  const make = async (format: WrappedShareFormat) => {
    try {
      return await makeCard(data, format, avatar, logo, deck);
    } catch {
      return makeCard(data, format, null, null, null);
    }
  };
  const story = await make("story");
  onFirst?.(story);
  const square = await make("square");
  return [story, square];
}

/** Prefetch in idle: apre lo sheet già caldo. */
export function prefetchWrappedShareCards(data: WrappedPayload) {
  if (typeof window === "undefined") return;
  const key = cacheKey(data);
  if (cache?.key === key) return;
  if (inflight?.key === key) return;
  const run = () => {
    void buildWrappedShareCards(data).catch(() => {});
  };
  const w = window as Window & { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number };
  if (typeof w.requestIdleCallback === "function") {
    w.requestIdleCallback(run, { timeout: 2500 });
  } else {
    setTimeout(run, 400);
  }
}

/** Prepara 2 JPEG (storia + quadrata). Cache + progressivo (prima la storia). */
export async function buildWrappedShareCards(
  data: WrappedPayload,
  opts?: { onFirst?: (card: WrappedShareCard) => void },
): Promise<WrappedShareCard[]> {
  const key = cacheKey(data);
  if (cache?.key === key && cache.cards.length) {
    /* Rinnova gli object URL: non devono mai dipendere da un revoke timed. */
    const refreshed = cache.cards.map((c) => {
      try {
        URL.revokeObjectURL(c.objectUrl);
      } catch {
        /* ignore */
      }
      return { ...c, objectUrl: URL.createObjectURL(c.blob) };
    });
    cache = { key, cards: refreshed, at: Date.now() };
    opts?.onFirst?.(refreshed[0]);
    return refreshed;
  }
  if (inflight?.key === key) return inflight.promise;

  const promise = buildAll(data, opts?.onFirst)
    .then((cards) => {
      if (cache) revokeCards(cache.cards);
      cache = { key, cards, at: Date.now() };
      return cards;
    })
    .finally(() => {
      if (inflight?.key === key) inflight = null;
    });
  inflight = { key, promise };
  return promise;
}

/* ───────────── un'immagine per ogni schermata ───────────── */

/** Va a capo a parole; se non entra in maxLines taglia l'ultima riga con «…». */
function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxW: number, maxLines = 99): string[] {
  const words = String(text || "").split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(next).width <= maxW || !cur) cur = next;
    else {
      lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    kept[maxLines - 1] = fit(ctx, `${kept[maxLines - 1]} ${lines.slice(maxLines).join(" ")}`, maxW);
    return kept;
  }
  return lines.map((l) => (ctx.measureText(l).width > maxW ? fit(ctx, l, maxW) : l));
}

type SlideImages = { avatar: HTMLImageElement | null; logo: HTMLImageElement | null };

/**
 * La singola schermata come immagine, nello stile della card finale: fondo espresso con la fascia
 * diagonale a retino, intestazione «Vinili · Rewind», e al centro la scheda coi suoi colori
 * (numero enorme, titolo evidenziato, frase) con il disco che spunta da dietro. Sotto: chi sei e l'indirizzo.
 */
async function makeSlideCard(
  data: WrappedPayload,
  card: StoryCard,
  index: number,
  format: WrappedShareFormat,
  imgs: SlideImages,
): Promise<WrappedShareCard> {
  const story = format === "story";
  const width = story ? STORY_W : SQUARE;
  const height = story ? STORY_H : SQUARE;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) throw new Error("no_2d");

  const mood: WrappedMood = moodForStoryKey(card.key);
  const role = card.key === "role";
  const hello = card.key === "hello";
  /* il ruolo, come nella schermata, è una copertina color evidenziatore */
  const paper = role ? mood.mark : mood.paper;
  const ink = role ? mood.paper : mood.ink;
  const name = plainName(data.user.displayName || data.user.username || "Tu");
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0] || "")
    .join("");
  const period = wrappedPeriodLabel(data);
  const pad = story ? 56 : 40;
  const title = hello ? `Ciao, ${name}` : card.title;
  const stat = card.stat ? splitStat(card.stat) : null;

  /* fondo: espresso + fascia diagonale nel colore di luce della scheda, col retino */
  ctx.fillStyle = "#10091f";
  ctx.fillRect(0, 0, width, height);
  const glow = ctx.createRadialGradient(width * 0.5, height * 0.35, 10, width * 0.5, height * 0.35, Math.max(width, height) * 0.7);
  glow.addColorStop(0, `${mood.accent}33`);
  glow.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);
  ctx.save();
  ctx.beginPath();
  if (story) {
    ctx.moveTo(0, height * 0.3);
    ctx.lineTo(width, height * 0.18);
    ctx.lineTo(width, height * 0.66);
    ctx.lineTo(0, height * 0.78);
  } else {
    ctx.moveTo(width * 0.58, 0);
    ctx.lineTo(width, 0);
    ctx.lineTo(width, height);
    ctx.lineTo(width * 0.4, height);
  }
  ctx.closePath();
  ctx.fillStyle = mood.accent;
  ctx.fill();
  ctx.clip();
  paintDots(ctx, 0, 0, width, height, "rgba(30, 10, 60,0.2)", 16, 2);
  ctx.restore();

  /* intestazione */
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  let y = story ? 112 : 70;
  ctx.fillStyle = "#5fe6ff";
  ctx.font = `700 ${story ? 20 : 15}px ${FONT_BODY}`;
  ctx.fillText(`VINILI · REWIND ${period.toUpperCase()}`, pad, y);
  if (story) {
    y += 78;
    ctx.fillStyle = "#f3ecff";
    ctx.font = `600 76px ${FONT_DISPLAY}`;
    ctx.fillText("Il mio", pad, y);
    const w = ctx.measureText("Il mio ").width;
    ctx.fillStyle = "#5fe6ff";
    ctx.font = `italic 600 76px ${FONT_DISPLAY}`;
    ctx.fillText("Rewind", pad + w, y);
  }

  /* la scheda */
  const cx = pad;
  const cw = width - pad * 2 - (story ? 0 : 0);
  const cTop = story ? y + 60 : y + 30;
  const cBottomMax = story ? height - 190 : height - 70;
  const ip = story ? 52 : 34;
  const innerW = cw - ip * 2 - (story ? 0 : 0);

  /* prima misuro, poi disegno: rimpicciolisco finché tutto non sta nella scheda */
  type Op = (dy: number) => void;
  /* si parte un po' più grandi e si rimpicciolisce: le schede corte riempiono di più lo spazio */
  let scale = 1.22;
  let ops: Op[] = [];
  let contentH = 0;
  const maxContent = cBottomMax - cTop - ip * 2;
  for (let attempt = 0; attempt < 14; attempt++) {
    ops = [];
    let h = 0;
    const k = (story ? 1 : 0.72) * scale;
    /* etichetta in alto (pillola con pallino) */
    {
      const fs = Math.round(17 * k);
      ctx.font = `700 ${fs}px ${FONT_BODY}`;
      const label = card.kicker.toUpperCase();
      const pw = Math.min(innerW, ctx.measureText(label).width + fs * 3.2);
      const ph = Math.round(fs * 2.3);
      const top = h;
      ops.push((dy) => {
        ctx.font = `700 ${fs}px ${FONT_BODY}`;
        roundRect(ctx, cx + ip, dy + top, pw, ph, ph / 2);
        ctx.strokeStyle = `${ink}55`;
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = mood.mark === paper ? ink : mood.mark;
        ctx.beginPath();
        ctx.arc(cx + ip + fs * 1.1, dy + top + ph / 2, fs * 0.28, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = ink;
        ctx.textBaseline = "middle";
        ctx.fillText(fit(ctx, label, pw - fs * 2.6), cx + ip + fs * 1.9, dy + top + ph / 2 + 1);
        ctx.textBaseline = "alphabetic";
      });
      h += ph;
    }
    /* saluto: la tua foto al centro del disco */
    if (hello) {
      const r = Math.round(140 * k);
      const top = h + Math.round(36 * k);
      ops.push((dy) => {
        const ccx = cx + ip + r;
        const ccy = dy + top + r;
        paintRecord(ctx, imgs.logo, ccx, ccy, r);
        ctx.beginPath();
        ctx.arc(ccx, ccy, r * 0.46, 0, Math.PI * 2);
        ctx.fillStyle = paper;
        ctx.fill();
        paintAvatar(ctx, imgs.avatar, ccx, ccy, r * 0.84, initials || "?");
      });
      h = top + r * 2;
    }
    /* il numero enorme */
    if (stat && !role) {
      const maxFs = Math.round(230 * k);
      ctx.font = `600 ${maxFs}px ${FONT_DISPLAY}`;
      const nw = ctx.measureText(stat.num).width;
      const fs = nw > innerW ? Math.floor((maxFs * innerW) / nw) : maxFs;
      ctx.font = `600 ${fs}px ${FONT_DISPLAY}`;
      /* le cifre di questo carattere scendono sotto la riga (3, 4, 5, 7, 9): misuro quanto */
      const m = ctx.measureText(stat.num);
      const asc = Math.max(m.actualBoundingBoxAscent || 0, fs * 0.6);
      const desc = Math.max(0, m.actualBoundingBoxDescent || 0);
      const top = h + Math.round(26 * k);
      const base = top + Math.round(asc);
      ops.push((dy) => {
        ctx.fillStyle = ink;
        ctx.font = `600 ${fs}px ${FONT_DISPLAY}`;
        ctx.fillText(stat.num, cx + ip - fs * 0.03, dy + base);
      });
      h = base + desc;
      if (stat.unit) {
        const ufs = Math.round(26 * k);
        const ub = h + Math.round(ufs * 1.5);
        ops.push((dy) => {
          ctx.globalAlpha = 0.72;
          ctx.fillStyle = ink;
          ctx.font = `700 ${ufs}px ${FONT_BODY}`;
          ctx.fillText(fit(ctx, stat.unit.toUpperCase(), innerW), cx + ip, dy + ub);
          ctx.globalAlpha = 1;
        });
        h = ub;
      }
    }
    /* il titolo: evidenziato (etichetta incollata) se c'è il numero, enorme se no */
    if (title && title !== card.stat) {
      const big = !stat || role;
      const fs = Math.round((big ? (role ? 88 : 96) : 54) * k);
      ctx.font = `600 ${fs}px ${FONT_DISPLAY}`;
      const lines = wrapLines(ctx, title, innerW - (big ? 0 : fs * 0.3), big ? 4 : 3);
      const lh = Math.round(fs * (big ? 0.98 : 1.18));
      const top = h + Math.round((big ? 30 : 34) * k);
      ops.push((dy) => {
        ctx.font = `600 ${fs}px ${FONT_DISPLAY}`;
        lines.forEach((ln, i) => {
          const by = dy + top + lh * i + Math.round(fs * 0.8);
          if (!big) {
            const w = ctx.measureText(ln).width;
            ctx.fillStyle = ink;
            ctx.fillRect(cx + ip, by - fs * 0.82, w + fs * 0.3, fs * 1.08);
            ctx.fillStyle = paper;
            ctx.fillText(ln, cx + ip + fs * 0.15, by);
          } else {
            ctx.fillStyle = ink;
            ctx.fillText(ln, cx + ip, by);
          }
        });
      });
      h = top + lh * lines.length + Math.round(fs * 0.12);
    }
    /* la frase */
    if (card.body) {
      const fs = Math.round(30 * k);
      ctx.font = `500 ${fs}px ${FONT_BODY}`;
      const lines = wrapLines(ctx, card.body, innerW, story ? 6 : 4);
      const lh = Math.round(fs * 1.32);
      const top = h + Math.round(30 * k);
      ops.push((dy) => {
        ctx.font = `500 ${fs}px ${FONT_BODY}`;
        ctx.fillStyle = ink;
        ctx.globalAlpha = 0.86;
        lines.forEach((ln, i) => ctx.fillText(ln, cx + ip, dy + top + lh * i + fs));
        ctx.globalAlpha = 1;
      });
      h = top + lh * lines.length;
    }
    /* la nota in fondo (pillola piena) */
    if (card.footnote) {
      const fs = Math.round(22 * k);
      ctx.font = `700 ${fs}px ${FONT_BODY}`;
      /* se non sta su una riga va a capo (al massimo due) */
      const lines = wrapLines(ctx, card.footnote, innerW - fs * 2, 2);
      const lh = Math.round(fs * 1.3);
      const pw = Math.max(...lines.map((l) => ctx.measureText(l).width)) + fs * 2;
      const ph = Math.round(fs * 0.9 + lh * lines.length);
      const top = h + Math.round(26 * k);
      ops.push((dy) => {
        ctx.font = `700 ${fs}px ${FONT_BODY}`;
        roundRect(ctx, cx + ip, dy + top, pw, ph, Math.min(ph / 2, fs * 1.1));
        ctx.fillStyle = ink;
        ctx.fill();
        ctx.fillStyle = paper;
        ctx.textBaseline = "middle";
        lines.forEach((ln, i) => ctx.fillText(ln, cx + ip + fs, dy + top + fs * 0.45 + lh * i + lh / 2 + 1));
        ctx.textBaseline = "alphabetic";
      });
      h = top + ph;
    }
    contentH = h;
    if (h <= maxContent) break;
    scale *= 0.92;
  }

  const ch = Math.min(cBottomMax - cTop, contentH + ip * 2);
  /* nella storia la scheda sta al centro dello spazio libero */
  const cy = story ? cTop + Math.max(0, (cBottomMax - cTop - ch) / 2) : cTop;
  const radius = story ? 34 : 24;

  /* il disco che spunta da dietro la scheda, in alto a destra */
  const rr = story ? 200 : 150;
  paintRecord(ctx, imgs.logo, cx + cw - rr * 0.35, cy + rr * 0.55, rr);

  ctx.save();
  ctx.translate(cx + cw / 2, cy + ch / 2);
  ctx.rotate((-1.6 * Math.PI) / 180);
  ctx.translate(-(cx + cw / 2), -(cy + ch / 2));
  ctx.shadowColor = "rgba(0,0,0,0.6)";
  ctx.shadowBlur = 50;
  ctx.shadowOffsetY = 26;
  roundRect(ctx, cx, cy, cw, ch, radius);
  ctx.fillStyle = paper;
  ctx.fill();
  ctx.shadowColor = "transparent";
  /* retino nell'angolo in basso a destra, come sulla busta */
  ctx.save();
  roundRect(ctx, cx, cy, cw, ch, radius);
  ctx.clip();
  paintDots(ctx, cx + cw * 0.62, cy + ch * 0.62, cw * 0.38, ch * 0.38, `${ink}1f`, story ? 16 : 12, story ? 2.4 : 1.8);
  ctx.restore();
  roundRect(ctx, cx, cy, cw, ch, radius);
  ctx.strokeStyle = `${ink}22`;
  ctx.lineWidth = 2;
  ctx.stroke();
  for (const op of ops) op(cy + ip);
  if (role) {
    /* firma sulla copertina, come nella schermata */
    ctx.fillStyle = ink;
    ctx.globalAlpha = 0.8;
    ctx.font = `700 ${story ? 17 : 13}px ${FONT_BODY}`;
    ctx.textAlign = "right";
    ctx.fillText("LATO A", cx + cw - ip, cy + ip + (story ? 26 : 20));
    ctx.textAlign = "left";
    ctx.globalAlpha = 1;
  }
  ctx.restore();

  /* sotto: chi sei + indirizzo */
  if (story) {
    const av = 64;
    const by = height - 104;
    paintAvatar(ctx, imgs.avatar, pad + av / 2, by, av, initials || "?");
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#f3ecff";
    ctx.font = `600 38px ${FONT_DISPLAY}`;
    ctx.fillText(fit(ctx, name, width - pad * 2 - av - 24), pad + av + 22, by - 12);
    ctx.fillStyle = "rgba(243, 236, 255,0.55)";
    ctx.font = `600 18px ${FONT_BODY}`;
    ctx.fillText("vinili.xyz/rewind", pad + av + 22, by + 22);
  } else {
    ctx.textAlign = "left";
    ctx.textBaseline = "bottom";
    ctx.fillStyle = "rgba(243, 236, 255,0.6)";
    ctx.font = `600 14px ${FONT_BODY}`;
    ctx.fillText(fit(ctx, `${name} · vinili.xyz/rewind`, width - pad * 2), pad, height - 22);
  }

  const blob = await canvasToJpegBlob(canvas);
  const slug = data.period === "monthly" ? String(data.monthKey || data.year) : String(data.year);
  const fileName = `vinili-rewind-${slug}-${String(index + 1).padStart(2, "0")}-${card.key}-${format}.jpg`;
  const file = new File([blob], fileName, { type: "image/jpeg" });
  return {
    id: format,
    label: story ? "Storia (9:16)" : "Quadrata (1:1)",
    format,
    width,
    height,
    blob,
    file,
    objectUrl: URL.createObjectURL(blob),
  };
}

let slideImgs: { key: string; promise: Promise<SlideImages> } | null = null;
const slideCache = new Map<string, WrappedShareCard[]>();

function loadSlideImages(data: WrappedPayload): Promise<SlideImages> {
  const key = `${data.user.id}:${data.user.avatarUrl || ""}`;
  if (slideImgs?.key === key) return slideImgs.promise;
  const avatarUrl = sizedDiscordCdn(data.user.avatarUrl, 256, { animate: false });
  const promise = Promise.all([loadImage(avatarUrl, true, 800), loadImage(cdnUrl("/images/logo-disco.png"), true, 900)]).then(
    ([avatar, logo]) => ({ avatar, logo }),
  );
  slideImgs = { key, promise };
  return promise;
}

/** Le 2 immagini (storia + quadrata) di una singola schermata del Rewind. */
export async function buildWrappedSlideCards(
  data: WrappedPayload,
  card: StoryCard,
  index: number,
  opts?: { onFirst?: (card: WrappedShareCard) => void },
): Promise<WrappedShareCard[]> {
  const key = `${cacheKey(data)}:${index}:${card.key}:${card.title}:${card.stat || ""}`;
  const hit = slideCache.get(key);
  if (hit) {
    opts?.onFirst?.(hit[0]);
    return hit;
  }
  /* i caratteri del sito devono essere pronti, se no la tela usa quelli di riserva */
  try {
    await Promise.race([document.fonts?.ready, new Promise((r) => setTimeout(r, 600))]);
  } catch {
    /* ignore */
  }
  const imgs = await loadSlideImages(data);
  const make = async (format: WrappedShareFormat) => {
    try {
      return await makeSlideCard(data, card, index, format, imgs);
    } catch {
      return makeSlideCard(data, card, index, format, { avatar: null, logo: null });
    }
  };
  const storyCard = await make("story");
  opts?.onFirst?.(storyCard);
  const square = await make("square");
  const list = [storyCard, square];
  slideCache.set(key, list);
  return list;
}

export function canShareFiles(files: File[]): boolean {
  try {
    return typeof navigator !== "undefined" && typeof navigator.canShare === "function" && navigator.canShare({ files });
  } catch {
    return false;
  }
}

export async function shareWrappedCard(
  card: WrappedShareCard,
  text: string,
): Promise<"shared" | "copied" | "downloaded" | "aborted"> {
  /* Solo mobile: su Windows Condividi→Discord mente («copiato» a vuoto). */
  try {
    if (shouldUseOsFileShare() && canShareFiles([card.file])) {
      await navigator.share({
        title: "Vinili Rewind",
        text,
        files: [card.file],
      });
      return "shared";
    }
  } catch (err) {
    if ((err as { name?: string })?.name === "AbortError") return "aborted";
  }

  if (await copyImageToClipboard(card.blob)) return "copied";

  /* app per computer: lì il download normale non parte */
  const fromApp = await desktopSaveFile(card.blob, card.file.name);
  if (fromApp === "aborted") return "aborted";
  if (fromApp === "copied") return "copied";
  if (fromApp !== "unsupported") return "downloaded";

  const url = URL.createObjectURL(card.blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = card.file.name;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => {
    try {
      URL.revokeObjectURL(url);
    } catch {
      /* ignore */
    }
  }, 2_000);
  return "downloaded";
}

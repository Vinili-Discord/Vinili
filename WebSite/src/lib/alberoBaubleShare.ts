import { createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { toBlob as htmlToBlob } from "html-to-image";
import { AlberoBaubleVisual, SHAPE_PATHS } from "@/components/albero/AlberoBaubleVisual";
import { copyImageToClipboard, desktopSaveFile, shouldUseOsFileShare } from "@/lib/desktop-app";
import { colorMeta, type AlberoOrnament } from "@/lib/albero";
import type { AlberoShape } from "@/lib/alberoDesign";
import { SITE_ORIGIN } from "@/lib/site";

const CARD_W = 720;
const CARD_H = 960;
const BAUBLE = 420;

export type AlberoShareCard = {
  blob: Blob;
  file: File;
  objectUrl: string;
};

function loadImage(src: string, cors = true, timeoutMs = 6000): Promise<HTMLImageElement | null> {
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
    if (cors && !src.startsWith("data:") && !src.startsWith("blob:")) img.crossOrigin = "anonymous";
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

async function waitReady(root: HTMLElement) {
  const imgs = [...root.querySelectorAll("img")];
  await Promise.all(
    imgs.map((img) =>
      img.complete && img.naturalWidth > 0
        ? Promise.resolve()
        : new Promise<void>((ok) => {
            const done = () => ok();
            img.addEventListener("load", done, { once: true });
            img.addEventListener("error", done, { once: true });
            window.setTimeout(done, 4000);
          }),
    ),
  );
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  /* strokes canvas dipinti in useEffect */
  await new Promise((r) => window.setTimeout(r, 180));
}

async function imgToDataUrl(src: string): Promise<string | null> {
  if (!src) return null;
  if (src.startsWith("data:")) return src;
  try {
    const r = await fetch(src, { mode: "cors", credentials: "omit", cache: "force-cache" });
    if (!r.ok) throw new Error("fetch");
    const blob = await r.blob();
    return await new Promise((ok, ko) => {
      const fr = new FileReader();
      fr.onload = () => ok(String(fr.result || "") || null);
      fr.onerror = () => ko(new Error("fr"));
      fr.readAsDataURL(blob);
    });
  } catch {
    try {
      const im = await loadImage(src, true, 6000);
      if (!im) return null;
      const c = document.createElement("canvas");
      c.width = Math.max(1, im.naturalWidth || im.width);
      c.height = Math.max(1, im.naturalHeight || im.height);
      c.getContext("2d")!.drawImage(im, 0, 0);
      return c.toDataURL("image/jpeg", 0.92);
    } catch {
      return null;
    }
  }
}

/** Inline foto/avatar in data URL così html-to-image non perde CORS. */
async function inlineFaceImages(root: HTMLElement) {
  await Promise.all(
    [...root.querySelectorAll("img")].map(async (img) => {
      const src = img.currentSrc || img.src;
      if (!src || src.startsWith("data:")) return;
      const data = await imgToDataUrl(src);
      if (data) img.src = data;
    }),
  );
}

function coverDraw(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
) {
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  if (!iw || !ih) return;
  const scale = Math.max(dw / iw, dh / ih);
  const sw = dw / scale;
  const sh = dh / scale;
  const sx = (iw - sw) / 2;
  const sy = Math.max(0, (ih - sh) * 0.38);
  ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxW: number, maxLines = 6) {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width > maxW && line) {
      lines.push(line);
      line = word;
      if (lines.length >= maxLines) break;
    } else line = next;
  }
  if (line && lines.length < maxLines) lines.push(line);
  return lines;
}

/**
 * Card su canvas con la FOTO vera nella forma (cuore/sfera/…).
 * Usata se html-to-image fallisce — non deve più uscire una pallina vuota/orrenda.
 */
async function renderCardOnCanvas(ornament: AlberoOrnament): Promise<Blob> {
  const scale = 2;
  const canvas = document.createElement("canvas");
  canvas.width = CARD_W * scale;
  canvas.height = CARD_H * scale;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas");
  ctx.scale(scale, scale);

  const meta = colorMeta(ornament.color);
  const anonymous = Boolean(ornament.anonymous) || ornament.displayName === "Anonimo";
  const who = anonymous ? "Anonimo" : ornament.displayName;
  const message = String(ornament.message || "").trim();
  const shape = (ornament.design?.shape || "sfera") as AlberoShape;
  const baseHex = ornament.design?.colorHex || meta.hex;

  const bg = ctx.createRadialGradient(CARD_W / 2, 160, 40, CARD_W / 2, 420, 520);
  bg.addColorStop(0, `${meta.hex}66`);
  bg.addColorStop(0.5, "#12081f");
  bg.addColorStop(1, "#07040f");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, CARD_W, CARD_H);

  ctx.textAlign = "center";
  ctx.fillStyle = "rgba(255,207,138,0.85)";
  ctx.font = "700 12px ui-sans-serif, system-ui, sans-serif";
  ctx.fillText("ALBERO DI NATALE", CARD_W / 2, 52);

  ctx.font = "600 32px Georgia, 'Times New Roman', serif";
  const prefix = "Pallina di ";
  ctx.fillStyle = "#f3ecff";
  const prefixW = ctx.measureText(prefix).width;
  ctx.font = "italic 600 32px Georgia, 'Times New Roman', serif";
  const whoW = ctx.measureText(who).width;
  let x = CARD_W / 2 - (prefixW + whoW) / 2;
  const yTitle = 96;
  ctx.font = "600 32px Georgia, 'Times New Roman', serif";
  ctx.textAlign = "left";
  ctx.fillStyle = "#f3ecff";
  ctx.fillText(prefix, x, yTitle);
  x += prefixW;
  ctx.font = "italic 600 32px Georgia, 'Times New Roman', serif";
  ctx.fillStyle = "#ffd7a0";
  ctx.fillText(who, x, yTitle);

  const bx = (CARD_W - BAUBLE) / 2;
  const by = 128;

  /* ombra */
  ctx.save();
  ctx.translate(bx + BAUBLE / 2, by + BAUBLE * 0.72);
  ctx.fillStyle = "rgba(0,0,0,0.35)";
  ctx.beginPath();
  ctx.ellipse(0, 0, BAUBLE * 0.28, 18, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.translate(bx, by);
  const s = BAUBLE / 100;
  const path = new Path2D(SHAPE_PATHS[shape] || SHAPE_PATHS.sfera);

  /* corpo + clip foto */
  ctx.save();
  ctx.scale(s, s);
  const body = ctx.createLinearGradient(20, 12, 78, 92);
  body.addColorStop(0, baseHex);
  body.addColorStop(0.55, baseHex);
  body.addColorStop(1, "#1a0c14");
  ctx.fillStyle = body;
  ctx.fill(path);
  ctx.clip(path);

  const faceRaw = ornament.design?.image || (!anonymous ? ornament.avatarUrl : null);
  const faceData = faceRaw ? (faceRaw.startsWith("data:") ? faceRaw : await imgToDataUrl(faceRaw)) : null;
  const faceImg = faceData ? await loadImage(faceData, false, 8000) : null;
  if (faceImg) {
    coverDraw(ctx, faceImg, 2, 2, 96, 96);
    /* vignetta bordo colore */
    const vig = ctx.createRadialGradient(50, 52, 28, 50, 52, 52);
    vig.addColorStop(0, "rgba(0,0,0,0)");
    vig.addColorStop(1, `${baseHex}cc`);
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, 100, 100);
  } else if (!anonymous) {
    ctx.fillStyle = "rgba(42,28,18,0.85)";
    ctx.beginPath();
    ctx.arc(50, 54, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#f3ecff";
    ctx.font = "700 28px ui-sans-serif, system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText((who[0] || "·").toUpperCase(), 50, 55);
  }
  ctx.restore(); /* fine clip in coordinate 0..100 */

  /* lucentezza */
  ctx.save();
  ctx.scale(s, s);
  ctx.clip(path);
  const shine = ctx.createRadialGradient(34, 30, 2, 40, 36, 28);
  shine.addColorStop(0, "rgba(255,255,255,0.35)");
  shine.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = shine;
  ctx.fillRect(0, 0, 100, 100);
  ctx.restore();

  /* gancio / cappuccio */
  ctx.strokeStyle = "#e8c45a";
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.ellipse(BAUBLE / 2, 22, 11, 11, 0, Math.PI * 0.15, Math.PI * 1.85);
  ctx.stroke();
  const capY = shape === "cuore" ? BAUBLE * 0.38 : BAUBLE * 0.17;
  const cap = ctx.createLinearGradient(BAUBLE / 2 - 16, capY - 8, BAUBLE / 2 + 16, capY + 10);
  cap.addColorStop(0, "#f0d78a");
  cap.addColorStop(0.5, "#c9a227");
  cap.addColorStop(1, "#8a6a18");
  ctx.fillStyle = cap;
  ctx.beginPath();
  ctx.moveTo(BAUBLE / 2 - 16, capY);
  ctx.quadraticCurveTo(BAUBLE / 2 - 14, capY - 14, BAUBLE / 2, capY - 14);
  ctx.quadraticCurveTo(BAUBLE / 2 + 14, capY - 14, BAUBLE / 2 + 16, capY);
  ctx.quadraticCurveTo(BAUBLE / 2 + 10, capY + 8, BAUBLE / 2, capY + 6);
  ctx.quadraticCurveTo(BAUBLE / 2 - 10, capY + 8, BAUBLE / 2 - 16, capY);
  ctx.fill();
  ctx.restore(); /* translate bx,by */

  if (message) {
    ctx.fillStyle = "rgba(243,236,255,0.9)";
    ctx.font = "500 20px ui-sans-serif, system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    const lines = wrapText(ctx, message, CARD_W - 96, 5);
    const startY = by + BAUBLE + 28;
    lines.forEach((ln, i) => ctx.fillText(ln, CARD_W / 2, startY + i * 28));
  }

  ctx.textAlign = "center";
  ctx.fillStyle = "rgba(95,230,255,0.9)";
  ctx.font = "700 11px ui-sans-serif, system-ui, sans-serif";
  ctx.fillText("VINILI", CARD_W / 2, CARD_H - 52);
  ctx.fillStyle = "rgba(243,236,255,0.45)";
  ctx.font = "13px ui-sans-serif, system-ui, sans-serif";
  ctx.fillText("vinili.xyz/albero", CARD_W / 2, CARD_H - 32);

  return await new Promise((ok, ko) =>
    canvas.toBlob((b) => (b ? ok(b) : ko(new Error("blob"))), "image/png"),
  );
}

/** Cattura la card DOM (pallina React vera: foto, sticker, tratti). */
async function captureDomCard(node: HTMLElement): Promise<Blob> {
  await inlineFaceImages(node);
  await waitReady(node);

  const blob = await htmlToBlob(node, {
    pixelRatio: 2,
    cacheBust: true,
    skipAutoScale: true,
    preferredFontFormat: "woff2",
    style: {
      transform: "none",
      margin: "0",
    },
  });
  if (!blob || blob.size < 800) throw new Error("empty_capture");
  return blob;
}

function slugName(name: string) {
  return (
    String(name || "pallina")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 40) || "pallina"
  );
}

/** Genera card PNG della pallina (visuale reale + dedica + firma Vinili). */
export async function renderAlberoBaubleShareCard(ornament: AlberoOrnament): Promise<AlberoShareCard> {
  const host = document.createElement("div");
  host.setAttribute("aria-hidden", "true");
  host.style.cssText = `position:fixed;left:-10000px;top:0;width:${CARD_W}px;height:${CARD_H}px;pointer-events:none;z-index:-1;overflow:hidden;`;
  document.body.appendChild(host);

  const meta = colorMeta(ornament.color);
  const anonymous = Boolean(ornament.anonymous) || ornament.displayName === "Anonimo";
  const who = anonymous ? "Anonimo" : ornament.displayName;
  const message = String(ornament.message || "").trim();

  /* foto già in data URL prima del mount: evita race CORS in html-to-image */
  let design = ornament.design;
  if (design?.image && !design.image.startsWith("data:")) {
    const data = await imgToDataUrl(design.image);
    if (data) design = { ...design, image: data };
  }
  let avatarUrl = ornament.avatarUrl;
  if (avatarUrl && !avatarUrl.startsWith("data:")) {
    avatarUrl = (await imgToDataUrl(avatarUrl)) || avatarUrl;
  }

  let root: Root | null = null;
  let blob: Blob;
  try {
    root = createRoot(host);
    root.render(
      createElement(
        "div",
        {
          id: "alb-share-card",
          style: {
            width: CARD_W,
            height: CARD_H,
            boxSizing: "border-box",
            padding: "48px 40px 40px",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            background: `radial-gradient(ellipse 90% 70% at 50% 18%, ${meta.hex}55 0%, #12081f 55%, #07040f 100%)`,
            color: "#f3ecff",
            fontFamily: "ui-sans-serif, system-ui, sans-serif",
          },
        },
        createElement(
          "p",
          {
            style: {
              margin: 0,
              fontSize: 12,
              fontWeight: 700,
              letterSpacing: "0.28em",
              textTransform: "uppercase",
              color: "rgba(255,207,138,0.85)",
            },
          },
          "Albero di Natale",
        ),
        createElement(
          "h1",
          {
            style: {
              margin: "10px 0 0",
              fontFamily: "Georgia, 'Times New Roman', serif",
              fontSize: 34,
              fontWeight: 600,
              textAlign: "center",
              lineHeight: 1.15,
            },
          },
          "Pallina di ",
          createElement("span", { style: { fontStyle: "italic", color: "#ffd7a0" } }, who),
        ),
        createElement(
          "div",
          {
            id: "alb-share-bauble",
            style: {
              marginTop: 36,
              width: BAUBLE,
              height: BAUBLE,
              ["--alb-size" as string]: `${BAUBLE}px`,
            },
          },
          createElement(AlberoBaubleVisual, {
            color: ornament.color,
            design,
            displayName: who,
            avatarUrl,
            anonymous,
            preview: true,
          }),
        ),
        createElement(
          "p",
          {
            style: {
              margin: "36px 24px 0",
              maxHeight: 160,
              overflow: "hidden",
              fontSize: 20,
              lineHeight: 1.45,
              textAlign: "center",
              color: "rgba(243,236,255,0.88)",
              whiteSpace: "pre-wrap",
            },
          },
          message || " ",
        ),
        createElement(
          "div",
          { style: { marginTop: "auto", paddingTop: 28, textAlign: "center" } },
          createElement(
            "p",
            {
              style: {
                margin: 0,
                fontSize: 11,
                fontWeight: 700,
                letterSpacing: "0.32em",
                textTransform: "uppercase",
                color: "rgba(95,230,255,0.85)",
              },
            },
            "Vinili",
          ),
          createElement(
            "p",
            { style: { margin: "6px 0 0", fontSize: 13, color: "rgba(243,236,255,0.45)" } },
            "vinili.xyz/albero",
          ),
        ),
      ),
    );

    await waitReady(host);
    const card = host.querySelector("#alb-share-card") as HTMLElement | null;
    if (!card) throw new Error("card_missing");

    try {
      blob = await captureDomCard(card);
    } catch {
      blob = await renderCardOnCanvas({ ...ornament, design, avatarUrl });
    }
  } catch {
    blob = await renderCardOnCanvas({
      ...ornament,
      design,
      avatarUrl,
    });
  } finally {
    try {
      root?.unmount();
    } catch {
      /* ignore */
    }
    host.remove();
  }

  const file = new File([blob], `albero-${slugName(who)}.png`, { type: "image/png" });
  return { blob, file, objectUrl: URL.createObjectURL(blob) };
}

function canShareFiles(files: File[]) {
  try {
    return typeof navigator.share === "function" && (!navigator.canShare || navigator.canShare({ files }));
  } catch {
    return false;
  }
}

export async function shareAlberoBaubleCard(
  card: AlberoShareCard,
  ornament: AlberoOrnament,
): Promise<"shared" | "copied" | "downloaded" | "aborted"> {
  const who = ornament.anonymous ? "Anonimo" : ornament.displayName;
  const text = `Pallina di ${who} sull’albero Vinili\n${SITE_ORIGIN}/albero/`;
  /* Solo mobile: su Windows Condividi→Discord mente («copiato» a vuoto). */
  try {
    if (shouldUseOsFileShare() && canShareFiles([card.file])) {
      await navigator.share({ title: "Pallina Albero Vinili", text, files: [card.file] });
      return "shared";
    }
  } catch (err) {
    if ((err as { name?: string })?.name === "AbortError") return "aborted";
  }

  if (await copyImageToClipboard(card.blob)) return "copied";

  const fromApp = await desktopSaveFile(card.blob, card.file.name);
  if (fromApp === "aborted") return "aborted";
  if (fromApp === "copied") return "copied";
  if (fromApp !== "unsupported") return "downloaded";

  const a = document.createElement("a");
  a.href = card.objectUrl;
  a.download = card.file.name;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  return "downloaded";
}

export async function downloadAlberoBaubleCard(card: AlberoShareCard): Promise<"downloaded" | "aborted"> {
  const fromApp = await desktopSaveFile(card.blob, card.file.name);
  if (fromApp === "aborted") return "aborted";
  if (fromApp !== "unsupported") return "downloaded";

  const a = document.createElement("a");
  a.href = card.objectUrl;
  a.download = card.file.name;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  return "downloaded";
}

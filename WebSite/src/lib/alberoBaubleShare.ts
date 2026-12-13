import { createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { AlberoBaubleVisual } from "@/components/albero/AlberoBaubleVisual";
import { desktopSaveFile } from "@/lib/desktop-app";
import { colorMeta, type AlberoOrnament } from "@/lib/albero";
import { SITE_ORIGIN } from "@/lib/site";

const CARD_W = 720;
const CARD_H = 960;
const BAUBLE = 420;

export type AlberoShareCard = {
  blob: Blob;
  file: File;
  objectUrl: string;
};

function loadImage(src: string, cors = true, timeoutMs = 2500): Promise<HTMLImageElement | null> {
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
    if (cors && !src.startsWith("data:")) img.crossOrigin = "anonymous";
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

async function waitForImages(root: HTMLElement, ms = 1800) {
  const imgs = [...root.querySelectorAll("img")];
  await Promise.all(
    imgs.map(
      (img) =>
        img.complete
          ? Promise.resolve()
          : new Promise<void>((ok) => {
              const done = () => ok();
              img.addEventListener("load", done, { once: true });
              img.addEventListener("error", done, { once: true });
              window.setTimeout(done, ms);
            }),
    ),
  );
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
}

/** Cattura un nodo DOM in PNG via SVG foreignObject (niente dipendenze). */
async function captureNodePng(node: HTMLElement, scale = 2): Promise<Blob> {
  const w = Math.max(1, Math.round(node.offsetWidth));
  const h = Math.max(1, Math.round(node.offsetHeight));
  const clone = node.cloneNode(true) as HTMLElement;
  clone.style.margin = "0";
  clone.style.transform = "none";

  /* inline <img> → data URL dove possibile (evita taint / CORS) */
  const srcImgs = [...node.querySelectorAll("img")];
  const cloneImgs = [...clone.querySelectorAll("img")];
  await Promise.all(
    cloneImgs.map(async (cimg, i) => {
      const src = srcImgs[i]?.currentSrc || srcImgs[i]?.src || cimg.src;
      if (!src || src.startsWith("data:")) return;
      try {
        const im = await loadImage(src, true);
        if (!im) return;
        const c = document.createElement("canvas");
        c.width = im.naturalWidth || im.width;
        c.height = im.naturalHeight || im.height;
        const ctx = c.getContext("2d");
        if (!ctx) return;
        ctx.drawImage(im, 0, 0);
        cimg.setAttribute("src", c.toDataURL("image/png"));
      } catch {
        /* lascia src originale: se fallisce il draw, fallback sotto */
      }
    }),
  );

  const xhtml = new XMLSerializer().serializeToString(clone);
  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${w * scale}" height="${h * scale}" viewBox="0 0 ${w} ${h}">
  <foreignObject width="100%" height="100%">
    <div xmlns="http://www.w3.org/1999/xhtml" style="width:${w}px;height:${h}px;background:transparent">${xhtml}</div>
  </foreignObject>
</svg>`;
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }));
  try {
    const img = await loadImage(url, false, 4000);
    if (!img) throw new Error("capture_failed");
    const canvas = document.createElement("canvas");
    canvas.width = w * scale;
    canvas.height = h * scale;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("canvas");
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob>((ok, ko) =>
      canvas.toBlob((b) => (b ? ok(b) : ko(new Error("blob"))), "image/png"),
    );
    return blob;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function slugName(name: string) {
  return String(name || "pallina")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40) || "pallina";
}

/** Genera card PNG della pallina (visuale + dedica + firma Vinili). */
export async function renderAlberoBaubleShareCard(ornament: AlberoOrnament): Promise<AlberoShareCard> {
  const host = document.createElement("div");
  host.setAttribute("aria-hidden", "true");
  host.style.cssText =
    "position:fixed;left:-10000px;top:0;width:" +
    CARD_W +
    "px;height:" +
    CARD_H +
    "px;pointer-events:none;z-index:-1;overflow:hidden;";
  document.body.appendChild(host);

  const meta = colorMeta(ornament.color);
  const anonymous = Boolean(ornament.anonymous) || ornament.displayName === "Anonimo";
  const who = anonymous ? "Anonimo" : ornament.displayName;
  const message = String(ornament.message || "").trim();

  let root: Root | null = null;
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
            style: {
              marginTop: 36,
              width: BAUBLE,
              height: BAUBLE,
              ["--alb-size" as string]: `${BAUBLE}px`,
            },
          },
          createElement(AlberoBaubleVisual, {
            color: ornament.color,
            design: ornament.design,
            displayName: who,
            avatarUrl: ornament.avatarUrl,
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

    await waitForImages(host);
    await new Promise((r) => window.setTimeout(r, 80));

    const card = host.querySelector("#alb-share-card") as HTMLElement | null;
    if (!card) throw new Error("card_missing");
    const blob = await captureNodePng(card, 2);
    const file = new File([blob], `albero-${slugName(who)}.png`, { type: "image/png" });
    return { blob, file, objectUrl: URL.createObjectURL(blob) };
  } finally {
    try {
      root?.unmount();
    } catch {
      /* ignore */
    }
    host.remove();
  }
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
): Promise<"shared" | "downloaded" | "aborted"> {
  const who = ornament.anonymous ? "Anonimo" : ornament.displayName;
  const text = `Pallina di ${who} sull’albero Vinili\n${SITE_ORIGIN}/albero/`;
  try {
    if (canShareFiles([card.file])) {
      await navigator.share({ title: "Pallina Albero Vinili", text, files: [card.file] });
      return "shared";
    }
  } catch (err) {
    if ((err as { name?: string })?.name === "AbortError") return "aborted";
  }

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

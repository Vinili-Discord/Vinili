/** Document Picture-in-Picture (finestra custom browser — non il PiP di Windows). */

export type DocPipApi = {
  requestWindow: (opts?: {
    width?: number;
    height?: number;
    preferInitialWindowPlacement?: boolean;
  }) => Promise<Window>;
  window: Window | null;
};

export function getDocPipApi(): DocPipApi | null {
  if (typeof window === "undefined") return null;
  return (window as unknown as { documentPictureInPicture?: DocPipApi }).documentPictureInPicture || null;
}

export function copyStylesToDocPip(target: Window, bodyClass = "m-0 overflow-hidden bg-black text-crema font-sans") {
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      const css = Array.from(sheet.cssRules)
        .map((r) => r.cssText)
        .join("\n");
      const st = target.document.createElement("style");
      st.textContent = css;
      target.document.head.appendChild(st);
    } catch {
      if (sheet.href) {
        const link = target.document.createElement("link");
        link.rel = "stylesheet";
        link.href = sheet.href;
        target.document.head.appendChild(link);
      }
    }
  }
  target.document.documentElement.className = document.documentElement.className;
  target.document.body.className = bodyClass;
}

/** CSS dedicated allo stream film: angoli dritti, video full-bleed. */
export function injectFilmDocPipCss(target: Window) {
  const streamCss = target.document.createElement("style");
  streamCss.textContent = `
    html, body {
      margin: 0 !important;
      padding: 0 !important;
      width: 100% !important;
      height: 100% !important;
      overflow: hidden !important;
      background: #000 !important;
      border-radius: 0 !important;
    }
    [data-vc-film-stage] {
      position: fixed !important;
      inset: 0 !important;
      width: 100% !important;
      height: 100% !important;
      border-radius: 0 !important;
      overflow: hidden !important;
      background: #000 !important;
    }
    .vc-film-video {
      position: absolute !important;
      inset: 0 !important;
      width: 100% !important;
      height: 100% !important;
      object-fit: cover !important;
      border-radius: 0 !important;
      transform: none !important;
      filter: none !important;
    }
  `;
  target.document.head.appendChild(streamCss);
}

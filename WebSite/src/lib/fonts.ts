import localFont from "next/font/local";

/** Font del sito: file in `src/fonts/` (niente fonts.googleapis / fonts.gstatic a runtime). */
export const inter = localFont({
  src: [
    { path: "../fonts/inter-latin.woff2", weight: "400", style: "normal" },
    { path: "../fonts/inter-latin-600.woff2", weight: "600", style: "normal" },
    { path: "../fonts/inter-latin-700.woff2", weight: "700", style: "normal" },
  ],
  variable: "--font-inter",
  display: "swap",
});

/**
 * Display: niente preload (6 file competerebbero con LCP dell'hero).
 * Restano in un'unica famiglia così italic/pesi funzionano via CSS.
 */
export const cormorant = localFont({
  src: [
    { path: "../fonts/cormorant-latin-500.woff2", weight: "500", style: "normal" },
    { path: "../fonts/cormorant-latin-600.woff2", weight: "600", style: "normal" },
    { path: "../fonts/cormorant-latin-700.woff2", weight: "700", style: "normal" },
    { path: "../fonts/cormorant-latin-500-italic.woff2", weight: "500", style: "italic" },
    { path: "../fonts/cormorant-latin-600-italic.woff2", weight: "600", style: "italic" },
    { path: "../fonts/cormorant-latin-700-italic.woff2", weight: "700", style: "italic" },
  ],
  variable: "--font-cormorant",
  display: "swap",
  preload: false,
});

export const greatVibes = localFont({
  src: [{ path: "../fonts/great-vibes-latin.woff2", weight: "400", style: "normal" }],
  variable: "--font-great-vibes",
  display: "swap",
  preload: false,
});

/** Store Minecraft: pixel titles (Press Start 2P). */
export const pressStart2p = localFont({
  src: [{ path: "../fonts/press-start-2p-latin.woff2", weight: "400", style: "normal" }],
  variable: "--font-mc-pixel",
  display: "swap",
  preload: false,
});

/** Store Minecraft: UI leggibile stile terminale (VT323). */
export const vt323 = localFont({
  src: [{ path: "../fonts/vt323-latin.woff2", weight: "400", style: "normal" }],
  variable: "--font-mc-ui",
  display: "swap",
  preload: false,
});

/** Store Minecraft: label/bottoni (Silkscreen). */
export const silkscreen = localFont({
  src: [{ path: "../fonts/silkscreen-latin.woff2", weight: "400", style: "normal" }],
  variable: "--font-mc-label",
  display: "swap",
  preload: false,
});

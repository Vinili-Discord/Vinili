import type { MetadataRoute } from "next";
export const dynamic = "force-static";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Vinili • Nitro • Social • Gaming",
    short_name: "Vinili",
    description: "Community Discord Italiana.",
    /* id allineato allo start_url nuovo: l'id vecchio (vinili-caffe-react1) faceva scattare gli avvisi «reinstalla» anche sulla PWA nuova */
    id: "/?app=vinili",
    start_url: "/?app=vinili",
    display: "standalone",
    background_color: "#0b0617",
    theme_color: "#0b0617",
    lang: "it",
    related_applications: [
      {
        platform: "webapp",
        url: "https://www.vinili.xyz/manifest.webmanifest",
      },
      {
        platform: "windows",
        id: "ViniliCaff.ViniliCaff_vyz88ex8a6sxw!App",
        url: "https://apps.microsoft.com/detail/9PL71VFFNXRW",
      },
    ],
    prefer_related_applications: false,
    /* icone servite dal sito: sulla CDN la 512 e la 192 maskable mancavano (404) e il popup «installa» mostrava un'immagine rotta */
    icons: [
      {
        src: "/pwa-icon-192.png?v=20261210vinili1",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/pwa-icon-512.png?v=20261210vinili1",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/pwa-icon-192-maskable.png?v=20261210vinili1",
        sizes: "192x192",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: "/pwa-icon-512-maskable.png?v=20261210vinili1",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}

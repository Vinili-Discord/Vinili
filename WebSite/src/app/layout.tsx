import type { ReactNode } from "react";
import type { Metadata, Viewport } from "next";
import { AuthProvider } from "@/lib/auth";
import { I18nFromAuth } from "@/lib/i18n";
import { ThemeProvider, THEME_BOOT_SCRIPT } from "@/lib/theme";
import { GoogleAnalytics } from "@/components/GoogleAnalytics";
import { SiteTrackers } from "@/components/SiteTrackers";
import { SwRegister } from "@/components/SwRegister";
import { ShellRoot } from "@/components/ShellRoot";
import { SPONSOR_AD_BOOT } from "@/lib/sponsor-ad";
import { SOURCE_GUARD_BOOT } from "@/lib/source-guard-boot";
import { BOOT_GATE_BOOT } from "@/lib/boot-gate-boot";
import { PWA_RESUME_BOOT } from "@/lib/pwa-resume-boot";
import { PWA_NOTIF_NAV_BOOT } from "@/lib/pwa-notif-nav-boot";
import { STORAGE_GC_BOOT } from "@/lib/storage-gc-boot";
import { PWA_HEALTH_BOOT } from "@/lib/pwa-health-boot";
import { EXT_CONSOLE_BOOT } from "@/lib/ext-console-boot";
import { API_FETCH_BOOT } from "@/lib/api";
import { API_CACHE_BOOT } from "@/lib/api-cache-boot";
import { DASH_SIDE_BOOT } from "@/lib/dash-side-boot";
import { SSR_TEXT_SNAPSHOT_BOOT } from "@/lib/hydration-diff";
import { SITE_TITLE_HOME, SITE_TITLE_TEMPLATE } from "@/lib/page-title";
import { SITE_EMBED_COLOR, SITE_THEME_COLOR, siteLogoOgImage } from "@/lib/og";
import { ADSENSE_CLIENT_ID } from "@/lib/cookie-consent";
import { cormorant, greatVibes, inter } from "@/lib/fonts";
import "./globals.css";

// Indexing: HTML indexable for www. La beta resta noindex via header nginx X-Robots-Tag.
// Title/OG: `Pagina ǀ Vinili` (prima la pagina, per Google); home: marchio + cosa offre
export const metadata: Metadata = {
  title: {
    default: SITE_TITLE_HOME,
    template: SITE_TITLE_TEMPLATE,
  },
  description:
    "Vinili: Community Discord Italiana chill dove parlare di tutto. Ruoli, eventi, giveaway, bot esclusivi.",
  metadataBase: new URL("https://www.vinili.xyz"),
  // default home; le sottopagine override via pageSocialMeta.alternates.canonical
  alternates: { canonical: "/" },
  openGraph: {
    // niente title qui: eredita il <title> risolto (pagina ǀ marchio)
    description: "Community Discord Italiana chill dove parlare di tutto. Ruoli, eventi, giveaway, bot esclusivi.",
    url: "https://www.vinili.xyz/",
    siteName: "Vinili",
    locale: "it_IT",
    type: "website",
    images: [siteLogoOgImage()],
  },
  twitter: {
    card: "summary",
    description: "Community Discord Italiana chill: ruoli, eventi, giveaway, bot esclusivi.",
    images: [siteLogoOgImage().url],
  },
  other: {
    // Unfurl Discord classico: accent fucsia neon (PWA chrome = viewport.themeColor).
    "theme-color": SITE_EMBED_COLOR,
  },
  robots: { index: true, follow: true },
  icons: {
    icon: [
      /* ?v=… evita la scheda browser con la favicon vecchia (disco caffè) ancora in cache */
      { url: "/favicon.ico?v=20261210vinili", sizes: "any" },
      { url: "/favicon-32.png?v=20261210vinili", type: "image/png", sizes: "32x32" },
    ],
    shortcut: "/favicon.ico?v=20261210vinili",
    apple: [{ url: "/apple-touch-icon.png?v=20261210vinili", sizes: "180x180" }],
  },
};

export const viewport: Viewport = {
  themeColor: [
    { color: SITE_THEME_COLOR },
    { media: "(prefers-color-scheme: light)", color: "#e8e0f7" },
    { media: "(prefers-color-scheme: dark)", color: SITE_THEME_COLOR },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  return (
    <html
      lang="it"
      suppressHydrationWarning
      className={`${inter.variable} ${cormorant.variable} ${greatVibes.variable} antialiased vc-boot-hold`}
    >
      <head>
        {/* prima di tutto: spegne rumore estensioni / lastError in console */}
        <script dangerouslySetInnerHTML={{ __html: EXT_CONSOLE_BOOT }} />
        {API_FETCH_BOOT ? <script dangerouslySetInnerHTML={{ __html: API_FETCH_BOOT }} /> : null}
        {/* letture API: richieste uguali condivise e memoria breve (svuotata a ogni salvataggio) */}
        <script dangerouslySetInnerHTML={{ __html: API_CACHE_BOOT }} />
        {/* avatar, emoji e media di Discord arrivano da qui: collegamento aperto in anticipo */}
        <link rel="preconnect" href="https://cdn.discordapp.com" crossOrigin="" />
        <link rel="dns-prefetch" href="https://media.discordapp.net" />
        {/* immagini dell'intestazione, foto dei contest e cursori: senza crossOrigin, come le <img> */}
        <link rel="preconnect" href="https://cdn.vinili.xyz" />
        {/* WS realtime + eventuali media API: preconnect anche con fetch same-origin */}
        <link rel="preconnect" href="https://api.vinili.xyz" crossOrigin="" />
        {/* YouTube: preconnect solo quando parte il giradischi (VinylMusicRoot) */}
        {/* AdSense: meta + script (claim / crawler); push annunci solo dopo consenso cookie */}
        <meta name="google-adsense-account" content={ADSENSE_CLIENT_ID} />
        <script
          async
          src={`https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${ADSENSE_CLIENT_ID}`}
          crossOrigin="anonymous"
        />
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
        {/* dashboard: spazio della sidebar fissata deciso prima del primo disegno (niente salti) */}
        <script dangerouslySetInnerHTML={{ __html: DASH_SIDE_BOOT }} />
        <script dangerouslySetInnerHTML={{ __html: SPONSOR_AD_BOOT }} />
        {/* PWA riaperta dopo tanto: se il CSS del deploy vecchio non c'è più, ricarica */}
        <script dangerouslySetInnerHTML={{ __html: PWA_HEALTH_BOOT }} />
        <script dangerouslySetInnerHTML={{ __html: STORAGE_GC_BOOT }} />
        {/* notif pending PRIMA del resume: iOS apre start_url al tap push */}
        <script dangerouslySetInnerHTML={{ __html: PWA_NOTIF_NAV_BOOT }} />
        <script dangerouslySetInnerHTML={{ __html: PWA_RESUME_BOOT }} />
        <script dangerouslySetInnerHTML={{ __html: BOOT_GATE_BOOT }} />
        <script dangerouslySetInnerHTML={{ __html: SOURCE_GUARD_BOOT }} />
      </head>
      <body className="min-h-dvh bg-espresso font-sans text-crema selection:bg-caramel/40">
        <AuthProvider>
          <I18nFromAuth>
            <ThemeProvider>
              <SwRegister />
              <ShellRoot>{children}</ShellRoot>
              {/* Google Analytics + Clarity + AdSense (dopo consenso cookie); niente Tag Manager né Pixel */}
              <GoogleAnalytics />
              <SiteTrackers />
            </ThemeProvider>
          </I18nFromAuth>
        </AuthProvider>
        {/* testo della pagina arrivata dal server, prima che React la prenda: ErrorReporter lo confronta se c'è un errore #418 */}
        <script dangerouslySetInnerHTML={{ __html: SSR_TEXT_SNAPSHOT_BOOT }} />
      </body>
    </html>
  );
}

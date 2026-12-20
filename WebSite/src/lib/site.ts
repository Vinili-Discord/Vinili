// Dati condivisi del sito: link, sezioni, testi. Un solo posto da aggiornare.

import { PARTNER_MANAGER_CANDIDATURE_ENABLED } from "@/lib/applications";
import { isAlberoSeason, isPropositiSeason, isWrappedSeason, isWrappedSeasonLive } from "@/lib/site-effects";

export const SITE_ORIGIN = "https://www.vinili.xyz";
/** Host brand Minecraft (negozio). Alias storici: store/shop. */
export const MINECRAFT_ORIGIN = "https://minecraft.vinili.xyz";
export const STORE_ORIGIN = "https://store.vinili.xyz";
export const SHOP_ORIGIN = "https://shop.vinili.xyz";
/** Host dedicato appelli Minecraft. */
export const APPEAL_ORIGIN = "https://appeal.vinili.xyz";
/** Host dedicato voto liste Minecraft. */
export const VOTA_ORIGIN = "https://vota.vinili.xyz";
/** Host dedicato regolamento Minecraft. */
export const REGOLAMENTO_ORIGIN = "https://regolamento.vinili.xyz";

const MC_HOST_RE =
  /^(minecraft|www\.minecraft|store|www\.store|shop|www\.shop|appeal|www\.appeal|vota|www\.vota|regolamento|www\.regolamento)\.vinili\.xyz$/i;

/** Host sito Minecraft (minecraft/store/shop/appeal/vota/regolamento, anche www.*). Cookie Domain=.vinili.xyz. */
export function isMcStoreHost(hostname?: string | null): boolean {
  return MC_HOST_RE.test(String(hostname || "").trim());
}

/** Solo appeal.* → landing appelli. */
export function isMcAppealHost(hostname?: string | null): boolean {
  return /^(appeal|www\.appeal)\.vinili\.xyz$/i.test(String(hostname || "").trim());
}

/** Solo vota.* → landing voto liste. */
export function isMcVoteHost(hostname?: string | null): boolean {
  return /^(vota|www\.vota)\.vinili\.xyz$/i.test(String(hostname || "").trim());
}

/** Solo regolamento.* → landing regole MC. */
export function isMcRegolamentoHost(hostname?: string | null): boolean {
  return /^(regolamento|www\.regolamento)\.vinili\.xyz$/i.test(String(hostname || "").trim());
}
/**
 * Host API stabile (VPS nginx → site-api:3020). Path: `/webhooks/site-*`, alias `/v1/site-*`, `/health`.
 * `USE_API_ORIGIN` + `apiUrl` / boot fetch in `@/lib/api` spostano il traffico qui.
 */
export const API_ORIGIN = "https://api.vinili.xyz";
/**
 * false = fetch same-origin `/webhooks/*`:
 *   - Cloudflare Pages: `functions/_middleware.js` (+ `_redirects`) → api
 *   - VPS fallback: nginx rewrite → api
 * Cookie sessione: Domain in base all’host (.vinili.xyz; legacy .viniliecaffe.it ancora accettato).
 * WebSocket realtime resta su API_ORIGIN (upgrade WS).
 */
export const USE_API_ORIGIN = false;

/** Media statici su Cloudflare R2 (cdn.vinili.xyz). */
export const CDN_ORIGIN = "https://cdn.vinili.xyz";
const CDN_CACHE_V = "c1";

/** `/images/*` e `/audio/*` → CDN (hero incluso). */
export function cdnUrl(path: string): string {
  const raw = String(path || "").trim();
  if (!raw) return raw;
  if (/^(https?:|data:|blob:)/i.test(raw)) return raw;
  const q = raw.indexOf("?");
  const pathname = (q >= 0 ? raw.slice(0, q) : raw).trim();
  const query = q >= 0 ? raw.slice(q) : "";
  const p = pathname.startsWith("/") ? pathname : `/${pathname}`;
  /* `?v=`: Cloudflare teneva copie vecchie dei file (cache di 1 giorno); con un indirizzo nuovo riprende quelle
     con la cache di un anno. Cambiare CDN_CACHE_V solo se serve far riscaricare tutto. */
  if (p.startsWith("/images/") || p.startsWith("/audio/")) return `${CDN_ORIGIN}${p}${query || `?v=${CDN_CACHE_V}`}`;
  return `${p}${query}`;
}

export const DISCORD_INVITE = "https://discord.gg/vinili";

/** Social ufficiali (footer + promo). */
export const SOCIAL_LINKS = [
  { id: "instagram", label: "Instagram", href: "https://www.instagram.com/vinili.ds/" },
  { id: "discord", label: "Discord", href: DISCORD_INVITE },
  { id: "tiktok", label: "TikTok", href: "https://www.tiktok.com/@vinili.ds" },
] as const;

/**
 * Quando dashboard e vetrina saranno aperte a tutti, metti `true`:
 * sblocca anche recensioni + feedback (nav, explore, homepage).
 */
export const DASHBOARD_VETRINA_PUBLIC = false;

/**
 * Sotto-voci Network Bot + Minecraft (recensioni/feedback):
 * pubbliche per tutti se true; altrimenti solo high staff.
 */
export const NETWORK_BOT_MC_PUBLIC = false;

/** Bot/MC Network: aperti a tutti oppure solo high staff in preview. */
export function networkBotMcUnlocked(highStaff?: boolean | null): boolean {
  return NETWORK_BOT_MC_PUBLIC || Boolean(highStaff);
}

/** labelKey / hintKey → `t()` da `@/lib/i18n` (shell chrome). */
export type NavLink = {
  labelKey: string;
  href: string;
  hintKey?: string;
  /** SOON blur: highStaff | evento | albero | wrapped | propositi | dashVetrina */
  gate?: "highStaff" | "evento" | "albero" | "wrapped" | "propositi" | "dashVetrina";
  /** bollino «Novità» sulla voce e «!» sul gruppo, solo per chi la può aprire */
  isNew?: boolean;
  /** bollino rosso «Aperto» (es. candidature) */
  badge?: "open";
};

/** Blur / non cliccabile in nav, footer, explore. */
export function navLinkLocked(
  l: NavLink,
  opts: { highStaff?: boolean; eventoNavOpen?: boolean } = {},
): boolean {
  if (l.gate === "dashVetrina") return !DASHBOARD_VETRINA_PUBLIC;
  if (l.gate === "highStaff") return !opts.highStaff;
  if (l.gate === "evento") return !opts.eventoNavOpen;
  /* Albero / Wrapped / Propositi: pubblici in stagione; fuori stagione solo high staff (link normali, niente SOON). */
  if (l.gate === "albero") return !(opts.highStaff || isAlberoSeason());
  if (l.gate === "wrapped") return !(opts.highStaff || isWrappedSeason());
  if (l.gate === "propositi") return !(opts.highStaff || isPropositiSeason());
  return false;
}

/** Badge «in corso»: solo mentre la stagione pubblica è davvero aperta (non preview HS fuori periodo). */
export function navLinkSeasonLive(l: NavLink, now = new Date()): boolean {
  if (l.gate === "albero") return isAlberoSeason(now);
  /* Wrapped: annuale in stagione, oppure primi 7 gg del mese (nuovo wrap mensile). */
  if (l.gate === "wrapped") return isWrappedSeasonLive(now);
  if (l.gate === "propositi") return isPropositiSeason(now);
  /* Evento SW: vedi `@/lib/nav-season` (evita import circolare con evento-starwars). */
  return false;
}

/** Chi ha già tutti i percorsi candidatura aperti non vede il bollino «Aperte». */
export type NavOpenBadgeTracks = {
  hasStaffTrack?: boolean;
  isPm?: boolean;
  isBlogger?: boolean;
} | null;

export function candidatureTracksComplete(tracks?: NavOpenBadgeTracks): boolean {
  if (!tracks?.hasStaffTrack || !tracks?.isBlogger) return false;
  /* PM archiviato: basta staff + blogger (non serve più isPm). */
  if (!PARTNER_MANAGER_CANDIDATURE_ENABLED) return true;
  return Boolean(tracks.isPm);
}

/** Bollino rosso fisso «Aperto» (candidature, ecc.). */
export function navLinkOpenBadge(l: NavLink, tracks?: NavOpenBadgeTracks): boolean {
  if (l.badge !== "open") return false;
  if (candidatureTracksComplete(tracks)) return false;
  return true;
}

/** Confessionale ↔ Buoni propositi: in stagione si sostituisce la voce in Giochi. */
export function confessionaleOrPropositiNavLink(now = new Date()): NavLink {
  if (isPropositiSeason(now)) {
    return {
      labelKey: "nav.propositi",
      href: page("/propositi/"),
      hintKey: "nav.hint.propositi",
      gate: "propositi",
    };
  }
  return {
    labelKey: "nav.confessionale",
    href: page("/confessionale/"),
    hintKey: "nav.hint.confessionale",
  };
}

/** Gruppi nav con swap Confessionale/Propositi (ricalcolare dopo tick stagione). */
export function navGroupsForSeason(now = new Date()): NavGroup[] {
  const swap = confessionaleOrPropositiNavLink(now);
  return NAV_GROUPS.map((g) => {
    if (g.labelKey !== "nav.games") return g;
    return {
      ...g,
      links: g.links.map((l) =>
        l.labelKey === "nav.confessionale" || l.labelKey === "nav.propositi" ? swap : l,
      ),
    };
  });
}

export function navMobileSectionsForSeason(now = new Date()): NavGroup[] {
  const groups = navGroupsForSeason(now);
  return [
    {
      labelKey: "nav.main",
      links: [
        { labelKey: "nav.wiki", href: page("/wiki/"), hintKey: "nav.hint.wiki" },
        { labelKey: "nav.sponsor", href: page("/sponsor/"), hintKey: "nav.hint.sponsor", isNew: true },
      ],
    },
    ...groups,
  ];
}

export type NavGroup = { labelKey: string; links: NavLink[] };

/** Catalogo percorsi (sitemap e smart 404). Non è un gate: `page()` è sempre un link interno. */
export const REACT_PAGES = new Set([
  "/",
  "/faq/",
  "/regole/",
  "/wiki/",
  "/classifiche/",
  "/rewind/",
  "/albero/",
  "/status/",
  "/perks/",
  "/vote/",
  "/recensioni/",
  "/ruoli/",
  "/donazioni/",
  "/sponsor/",
  "/store/",
  "/play/",
  "/user/",
  "/profilo/",
  "/feedback/",

  "/confessionale/",
  "/propositi/",
  "/bacheca/",
  "/candidature/",
  "/appelli/",
  "/vota/",
  "/sanzioni/",
  "/tickets/",
  "/quiz/",
  "/evento/",

  "/privacy/",
  "/cookie/",
  "/terms/",
  "/copyright/",
  "/dati/",
  "/vetrina/",
  "/vetrina/embed/",

  "/seratafilm/",
  "/notifications/",
  "/app/",
  "/personalizza/",
  "/dashboard/",
  "/staff/",
]);
/** Percorso interno con slash finale (`trailingSlash`), query e hash invariati. */
export function page(path: string): string {
  const raw = String(path ?? "").trim();
  if (/^https?:\/\//i.test(raw)) return raw;

  const hashAt = raw.indexOf("#");
  const hash = hashAt >= 0 ? raw.slice(hashAt) : "";
  const beforeHash = hashAt >= 0 ? raw.slice(0, hashAt) : raw;
  const queryAt = beforeHash.indexOf("?");
  const query = queryAt >= 0 ? beforeHash.slice(queryAt) : "";
  let pathname = queryAt >= 0 ? beforeHash.slice(0, queryAt) : beforeHash;

  if (!pathname || pathname === "/") return `/${query}${hash}`;
  if (!pathname.startsWith("/")) pathname = `/${pathname}`;
  if (!pathname.endsWith("/")) pathname = `${pathname}/`;
  return `${pathname}${query}${hash}`;
}

/** Link diretti desktop (come snav legacy). */
export const NAV_DIRECT: NavLink[] = [
  { labelKey: "nav.wiki", href: page("/wiki/") },
  { labelKey: "nav.sponsor", href: page("/sponsor/"), isNew: true },
];

/** Alias: alcuni componenti usavano ancora NAV_MAIN. */
export const NAV_MAIN = NAV_DIRECT;

/** Gruppi a tendina desktop / drawer mobile — allineati al sito vecchio. */
export const NAV_GROUPS: NavGroup[] = [
  {
    labelKey: "nav.support",
    links: [
      { labelKey: "nav.voteServer", href: page("/vote/"), hintKey: "nav.hint.vote" },
      { labelKey: "nav.reviews", href: page("/recensioni/"), hintKey: "nav.hint.reviews" },
      { labelKey: "nav.donations", href: page("/donazioni/"), hintKey: "nav.hint.donations", isNew: true },
      { labelKey: "nav.perks", href: page("/perks/"), hintKey: "nav.hint.perks" },
    ],
  },
  {
    labelKey: "nav.community",
    links: [
      { labelKey: "nav.bachecaWall", href: page("/bacheca/"), hintKey: "nav.hint.bachecaWall" },
      { labelKey: "nav.users", href: page("/classifiche/"), hintKey: "nav.hint.users" },
      { labelKey: "nav.roles", href: page("/ruoli/"), hintKey: "nav.hint.roles" },
      { labelKey: "nav.rules", href: page("/regole/"), hintKey: "nav.hint.rules" },
      { labelKey: "nav.faq", href: page("/faq/"), hintKey: "nav.hint.faq" },
    ],
  },
  {
    labelKey: "nav.games",
    links: [
      { labelKey: "nav.confessionale", href: page("/confessionale/"), hintKey: "nav.hint.confessionale" },
      { labelKey: "nav.quiz", href: page("/quiz/"), hintKey: "nav.hint.quiz", isNew: true },
      { labelKey: "nav.wrapped", href: page("/rewind/"), hintKey: "nav.hint.wrapped", gate: "wrapped" },
      { labelKey: "nav.albero", href: page("/albero/"), hintKey: "nav.hint.albero", gate: "albero" },
    ],
  },
  {
    labelKey: "nav.requests",
    links: [
      { labelKey: "nav.appeals", href: page("/appelli/"), hintKey: "nav.hint.appeals" },
      { labelKey: "nav.applications", href: page("/candidature/"), hintKey: "nav.hint.applications", badge: "open" },
      { labelKey: "nav.suggestions", href: page("/feedback/"), hintKey: "nav.hint.suggestions" },
      { labelKey: "nav.tickets", href: page("/tickets/"), hintKey: "nav.hint.tickets" },
    ],
  },
];

/** Drawer mobile: PRINCIPALE + gruppi. */
export const NAV_MOBILE_SECTIONS: NavGroup[] = [
  {
    labelKey: "nav.main",
    links: [
      { labelKey: "nav.wiki", href: page("/wiki/"), hintKey: "nav.hint.wiki" },
      { labelKey: "nav.sponsor", href: page("/sponsor/"), hintKey: "nav.hint.sponsor", isNew: true },
    ],
  },
  ...NAV_GROUPS,
];

export const WHY = [
  { n: "01", titleKey: "why.1.title", textKey: "why.1.text" },
  { n: "02", titleKey: "why.2.title", textKey: "why.2.text" },
  { n: "03", titleKey: "why.3.title", textKey: "why.3.text" },
];

/** Link legali + status in footer (copyright sta sul testo ©). */
export const LEGAL: NavLink[] = [
  { labelKey: "footer.status", href: page("/status/") },
  { labelKey: "footer.installApp", href: page("/app/") },
  { labelKey: "footer.terms", href: page("/terms/") },
  { labelKey: "footer.privacy", href: page("/privacy/") },
  { labelKey: "footer.cookies", href: page("/cookie/") },
  { labelKey: "footer.yourData", href: page("/dati/") },
  { labelKey: "footer.guidelines", href: page("/vetrina/?t=linee-guida") },

];

export const COPYRIGHT_HREF = page("/copyright/");

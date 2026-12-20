import {
  STORE_ORIGIN,
  SITE_ORIGIN,
  SHOP_ORIGIN,
  MINECRAFT_ORIGIN,
  APPEAL_ORIGIN,
  VOTA_ORIGIN,
  REGOLAMENTO_ORIGIN,
  isMcStoreHost,
  isMcAppealHost,
  isMcVoteHost,
  isMcRegolamentoHost,
  page,
} from "@/lib/site";
import { isMcPageActive } from "@/lib/mc-page-active";

/** IP server Minecraft (mostrato nello switcher nav). */
export const MC_SERVER_IP = "mc.vinili.xyz";

/** Host del sito Minecraft ufficiale (minecraft / store / shop / appeal / vota). */
export function isMcSiteHost(hostname?: string | null): boolean {
  return isMcStoreHost(hostname);
}

/** Prefisso lingua URL (`/it/play/`, `/en/store/`, …) — stesso set di locale-path. */
const MC_LOCALE_PREFIX =
  /^\/(it|en|es|fr|de|pt|ru|zh|ja|ko|ar|nl|pl|tr|hi|id|uk|vi|ro|sv)(?=\/|$)/i;

/**
 * Path che montano sempre board MC anche su www (desktop redirect / soft-nav).
 * Solo /play e /store: /vota su www non deve rubare il chrome Discord
 * (voto Discord è /vote/; voto MC sta su minecraft/vota.*).
 * Su host MC tutta l’esperienza è MC (anche /sanzioni /appelli /candidature /vota /regole).
 */
export function isMcPagePath(pathname?: string | null): boolean {
  const raw = String(pathname || "");
  const p = raw.replace(MC_LOCALE_PREFIX, "").replace(/\/+$/, "") || "/";
  return (
    p === "/store" ||
    p.startsWith("/store/") ||
    p === "/play" ||
    p.startsWith("/play/")
  );
}

/**
 * Esperienza Minecraft (jukebox OST + dock pixel + nascondi Vinny + chrome MC):
 * host MC, path always-MC (/play /store), oppure board/gate MC montata.
 * Non leggere `dataset.vcMcSite`: SiteShell lo scrive da qui → restava sticky.
 */
export function isMcExperience(hostname?: string | null, pathname?: string | null): boolean {
  if (isMcPageActive()) return true;
  if (isMcSiteHost(hostname)) return true;
  if (isMcPagePath(pathname)) return true;
  return false;
}

export { isMcAppealHost, isMcVoteHost, isMcRegolamentoHost };

export function mcSiteOrigin(): string {
  if (typeof location !== "undefined" && isMcSiteHost(location.hostname)) {
    return `${location.protocol}//${location.host}`;
  }
  return MINECRAFT_ORIGIN;
}

export function discordSiteOrigin(): string {
  return SITE_ORIGIN;
}

/**
 * Link nav del sito MC.
 * Logo / switcher → `/play/` (landing SoftLink-safe; `/` monta la home Discord).
 * Negozio → `/store/`. Su appeal.* → `/appelli/`. Su vota.* → `/vota/`. Su regolamento.* → `/regole/`.
 */
export const MC_NAV_LINKS = [
  { id: "negozio", label: "Negozio", href: "/store/", match: (p: string) => p.startsWith("/store") },
  { id: "regole", label: "Regole", href: "/regole/", match: (p: string) => p.startsWith("/regole") },
  { id: "vota", label: "Vota", href: "/vota/", match: (p: string) => p.startsWith("/vota") },
  { id: "candidature", label: "Candidature", href: "/candidature/", match: (p: string) => p.startsWith("/candidature") },
  { id: "sanzioni", label: "Sanzioni", href: "/sanzioni/", match: (p: string) => p.startsWith("/sanzioni") },
  { id: "appelli", label: "Appelli", href: "/appelli/", match: (p: string) => p.startsWith("/appelli") },
  { id: "ticket", label: "Ticket", href: "/tickets/", match: (p: string) => p.startsWith("/tickets") },
] as const;

/** Landing Survival RPG (SoftLink-safe). */
export const MC_HOME_HREF = "/play/";

export function mcHomeHref(): string {
  if (typeof location !== "undefined" && isMcAppealHost(location.hostname)) return "/appelli/";
  if (typeof location !== "undefined" && isMcVoteHost(location.hostname)) return "/vota/";
  if (typeof location !== "undefined" && isMcRegolamentoHost(location.hostname)) return "/regole/";
  return MC_HOME_HREF;
}

export function mcNavHref(href: string): string {
  /* Su host MC resta relativo; da www (e ovunque) → sempre minecraft.vinili.xyz. */
  if (typeof location !== "undefined" && isMcSiteHost(location.hostname)) {
    return page(href === "/" || href === "/play" || href === "/play/" ? mcHomeHref() : href);
  }
  if (href === "/" || href === "" || href === "/play" || href === "/play/") return `${MINECRAFT_ORIGIN}/play/`;
  return `${MINECRAFT_ORIGIN}${page(href)}`;
}

export { STORE_ORIGIN, SHOP_ORIGIN, SITE_ORIGIN, MINECRAFT_ORIGIN, APPEAL_ORIGIN, VOTA_ORIGIN, REGOLAMENTO_ORIGIN };

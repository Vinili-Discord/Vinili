import { page } from "@/lib/site";

/** Tab hub `/vetrina/?t=` (embed resta path dedicato). */
export type VetrinaTabId =
  | "home"
  | "le-mie"
  | "invia"
  | "mod"
  | "vota"
  | "confronta"
  | "linee-guida"
  | "scheda"
  | "modifica";

const TABS = new Set<string>([
  "home",
  "le-mie",
  "invia",
  "mod",
  "vota",
  "confronta",
  "linee-guida",
  "scheda",
  "modifica",
]);

export function vetrinaTabHref(t: VetrinaTabId, extra?: Record<string, string>): string {
  if (t === "home") return page("/vetrina/");
  const qs = new URLSearchParams({ t, ...(extra || {}) });
  return page(`/vetrina/?${qs.toString()}`);
}

export function vetrinaSchedaHref(slug: string, extra?: Record<string, string>): string {
  const s = String(slug || "").trim();
  if (!s) return vetrinaTabHref("home");
  return vetrinaTabHref("scheda", { slug: s, ...(extra || {}) });
}

export function vetrinaModificaHref(id: string): string {
  const raw = String(id || "").trim();
  if (!raw) return vetrinaTabHref("le-mie");
  return vetrinaTabHref("modifica", { id: raw });
}

export function parseVetrinaTab(raw: string | null | undefined): VetrinaTabId {
  const t = String(raw || "home")
    .trim()
    .toLowerCase();
  return TABS.has(t) ? (t as VetrinaTabId) : "home";
}

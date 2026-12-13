import { page } from "@/lib/site";

/** Tab tool hub `/vetrina/?t=` (scheda/modifica/embed restano path). */
export type VetrinaTabId = "home" | "le-mie" | "invia" | "mod" | "vota" | "confronta" | "linee-guida";

const TABS = new Set<string>(["home", "le-mie", "invia", "mod", "vota", "confronta", "linee-guida"]);

export function vetrinaTabHref(t: VetrinaTabId, extra?: Record<string, string>): string {
  if (t === "home") return page("/vetrina/");
  const qs = new URLSearchParams({ t, ...(extra || {}) });
  return page(`/vetrina/?${qs.toString()}`);
}

export function parseVetrinaTab(raw: string | null | undefined): VetrinaTabId {
  const t = String(raw || "home")
    .trim()
    .toLowerCase();
  return TABS.has(t) ? (t as VetrinaTabId) : "home";
}

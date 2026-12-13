import { page } from "@/lib/site";

/** Tab account hub `/dashboard/?t=` (guild resta path). */
export type DashAccountTab = "hub" | "profilo" | "premium" | "server" | "sviluppatore";

/** Sotto-sezioni Premium (`&s=`). */
export type DashPremiumSection = "premium" | "crediti" | "abbonamento" | "vantaggi";

const ACCOUNT_TABS = new Set<string>(["hub", "profilo", "premium", "server", "sviluppatore"]);
const PREMIUM_SECTIONS = new Set<string>(["premium", "crediti", "abbonamento", "vantaggi"]);

export function dashTabHref(t: DashAccountTab, s?: DashPremiumSection): string {
  if (t === "hub") return page("/dashboard/");
  if (t === "premium") {
    if (!s || s === "premium") return page("/dashboard/?t=premium");
    return page(`/dashboard/?t=premium&s=${s}`);
  }
  return page(`/dashboard/?t=${t}`);
}

export function parseDashAccountTab(raw: string | null | undefined): DashAccountTab {
  const t = String(raw || "hub")
    .trim()
    .toLowerCase();
  return ACCOUNT_TABS.has(t) ? (t as DashAccountTab) : "hub";
}

export function parseDashPremiumSection(raw: string | null | undefined): DashPremiumSection {
  const s = String(raw || "premium")
    .trim()
    .toLowerCase();
  return PREMIUM_SECTIONS.has(s) ? (s as DashPremiumSection) : "premium";
}

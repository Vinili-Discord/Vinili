import { page } from "@/lib/site";

/** Tab account hub `/dashboard/?t=` (guild/transcript inclusi). */
export type DashAccountTab = "hub" | "profilo" | "premium" | "server" | "sviluppatore" | "guild" | "transcript";

/** Sotto-sezioni Premium (`&s=`). */
export type DashPremiumSection = "premium" | "crediti" | "abbonamento" | "vantaggi";

const ACCOUNT_TABS = new Set<string>(["hub", "profilo", "premium", "server", "sviluppatore", "guild", "transcript"]);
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

/** Pannello server: `/dashboard/?t=guild&id=&s=&g=` (`g` = tab modulo, non collide con `t`). */
export function dashGuildHref(guildId: string, section?: string, moduleTab?: string | null): string {
  const id = String(guildId || "").trim();
  const qs = new URLSearchParams({ t: "guild" });
  if (/^\d{17,22}$/.test(id)) qs.set("id", id);
  if (section) qs.set("s", section);
  if (moduleTab) qs.set("g", moduleTab);
  return page(`/dashboard/?${qs.toString()}`);
}

export function dashTranscriptHref(token?: string): string {
  const qs = new URLSearchParams({ t: "transcript" });
  const tok = String(token || "").trim();
  if (tok) qs.set("token", tok);
  return page(`/dashboard/?${qs.toString()}`);
}

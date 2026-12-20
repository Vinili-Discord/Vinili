"use client";

import { cn } from "@/lib/cn";

export type McStoreSection =
  | "hub"
  | "pacchetti"
  | "upgrade"
  | "pass"
  | "key"
  | "keyvip"
  | "spawner"
  | "collezioni"
  | "amuleti"
  | "giftcard";

export const MC_STORE_SECTIONS = [
  { id: "pacchetti" as const, label: "Ranks" },
  { id: "upgrade" as const, label: "Upgrade" },
  { id: "pass" as const, label: "Pass" },
  { id: "key" as const, label: "Key" },
  { id: "keyvip" as const, label: "Key VIP" },
  { id: "spawner" as const, label: "Spawner" },
  { id: "collezioni" as const, label: "Collezioni" },
  { id: "amuleti" as const, label: "Amuleti" },
  { id: "giftcard" as const, label: "Giftcard" },
] as const;

export function mcStoreSectionFromToken(raw?: string | null): McStoreSection {
  const h = String(raw || "")
    .replace(/^#/, "")
    .trim()
    .toLowerCase();
  if (h === "pacchetti" || h === "packs" || h === "ranks") return "pacchetti";
  if (h === "upgrade" || h === "upgrades") return "upgrade";
  if (h === "pass" || h === "battlepass" || h === "bp") return "pass";
  if (h === "keyvip" || h === "key-vip" || h === "vipkey" || h === "vip-key") return "keyvip";
  if (h === "key" || h === "keys") return "key";
  if (h === "spawner" || h === "spawners") return "spawner";
  if (h === "collezioni" || h === "collections" || h === "sets" || h === "armature") return "collezioni";
  if (h === "amuleti" || h === "amulets" || h === "amulet") return "amuleti";
  if (h === "giftcard" || h === "gift" || h === "giftcards") return "giftcard";
  return "hub";
}

/** @deprecated usa mcStoreSectionFromToken */
export const mcStoreSectionFromHash = mcStoreSectionFromToken;

export function mcStoreSectionFromLocation(): McStoreSection {
  if (typeof location === "undefined") return "hub";
  try {
    const q = new URLSearchParams(location.search).get("t");
    if (q) return mcStoreSectionFromToken(q);
  } catch {
    /* ignore */
  }
  return mcStoreSectionFromToken(location.hash);
}

const ACTIVE_CLASS: Record<Exclude<McStoreSection, "hub">, string> = {
  pacchetti: "mc-btn-grass text-[#0a1a08]",
  upgrade: "mc-btn-diamond",
  pass: "mc-btn-gold text-[#2a1a00]",
  key: "mc-btn-diamond",
  keyvip: "mc-btn-gold text-[#2a1a00]",
  spawner: "mc-btn-gold text-[#2a1a00]",
  collezioni: "mc-btn-diamond",
  amuleti: "mc-btn-grass text-[#0a1a08]",
  giftcard: "mc-btn-gold text-[#2a1a00]",
};

/** Tab sezioni store (stessa pagina `/store/`, hash `#pacchetti` ecc.). */
export function McStoreNav({
  active,
  onSelect,
}: {
  active: McStoreSection;
  onSelect: (section: McStoreSection) => void;
}) {
  return (
    <nav aria-label="Sezioni store" className="flex flex-wrap items-center justify-center gap-2 sm:gap-2.5" role="tablist">
      <button
        type="button"
        role="tab"
        aria-selected={active === "hub"}
        onClick={() => onSelect("hub")}
        className={cn(
          "mc-label border-4 border-[#1a1a1a] px-3.5 py-2 text-[0.58rem] transition active:scale-[0.98] sm:text-[0.64rem]",
          active === "hub"
            ? "mc-btn-grass text-[#0a1a08]"
            : "bg-[#1a1a1a] text-[#c8e8ff] hover:text-[var(--mc-gold)]",
        )}
      >
        Overview
      </button>
      {MC_STORE_SECTIONS.map((s) => {
        const on = active === s.id;
        return (
          <button
            key={s.id}
            type="button"
            role="tab"
            aria-selected={on}
            onClick={() => onSelect(s.id)}
            className={cn(
              "mc-label border-4 border-[#1a1a1a] px-3.5 py-2 text-[0.58rem] transition active:scale-[0.98] sm:text-[0.64rem]",
              on ? ACTIVE_CLASS[s.id] : "bg-[#1a1a1a] text-[#c8e8ff] hover:text-[var(--mc-gold)]",
            )}
          >
            {s.label}
          </button>
        );
      })}
    </nav>
  );
}

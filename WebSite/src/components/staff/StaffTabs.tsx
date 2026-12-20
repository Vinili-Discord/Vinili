"use client";

import dynamic from "next/dynamic";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";

import { NavActivitySeen } from "@/components/NavActivitySeen";
import { StaffShell } from "@/components/staff/StaffShell";
import { StaffToolsHub } from "@/components/staff/StaffToolsHub";
import { NAV_ACTIVITY_PATHS } from "@/lib/nav-activity";
import { type StaffPageId } from "@/lib/staff";

const GuideBrowser = dynamic(() => import("@/components/staff/GuideBrowser").then((m) => m.GuideBrowser));
const GestioneBoard = dynamic(() => import("@/components/staff/GestioneBoard").then((m) => m.GestioneBoard));
const CompitiBoard = dynamic(() => import("@/components/staff/CompitiBoard").then((m) => m.CompitiBoard));
const SalesHub = dynamic(() => import("@/components/staff/SalesHub").then((m) => m.SalesHub));
const PauseBoard = dynamic(() => import("@/components/staff/PauseBoard").then((m) => m.PauseBoard));

const TAB_IDS = new Set<string>([
  "profilo",
  "pm",
  "punti-tolti",
  "notifiche",
  "guida",
  "gestione",
  "compiti",
  "vendite",
  "pause",
]);

const TOOL_TABS = new Set<StaffPageId>(["profilo", "pm", "punti-tolti", "notifiche"]);

type Hero = { title: string; accent?: string; text?: string };

const HERO: Record<StaffPageId, Hero> = {
  profilo: {
    title: "Profilo",
    accent: "staff",
    text: "Scheda staff e notifiche in un unico posto.",
  },
  pm: {
    title: "Profilo",
    accent: "staff",
    text: "Il programma Partner Manager è archiviato.",
  },
  "punti-tolti": {
    title: "Profilo",
    accent: "staff",
    text: "Il programma Partner Manager è archiviato.",
  },
  notifiche: {
    title: "Notifiche",
    accent: "staff",
    text: "Inbox e workflow staff.",
  },
  guida: {
    title: "Guida",
    accent: "operativa",
    text: "Manuale dello staff: procedure, ruoli e regole del server.",
  },
  gestione: {
    title: "Gestione",
    accent: "staff",
    text: "Organico dello staff, promozioni e retrocessioni.",
  },
  compiti: {
    title: "Compiti",
    accent: "settimanali",
    text: "Libro dei compiti: scegli, consegna e revisione High Staff.",
  },
  vendite: {
    title: "Le",
    accent: "vendite",
    text: "Il tuo link referral e le tue vendite; per l’High Staff anche pagamenti, sponsor e VIP.",
  },
  pause: {
    title: "Pause",
    accent: "calendario",
    text: "Calendario, richieste e chat sulla pratica.",
  },
};

function parseTab(sp: { get: (k: string) => string | null }): StaffPageId {
  const t = String(sp.get("t") || "")
    .trim()
    .toLowerCase();
  /* PM archiviato: vecchi link ?t=pm|punti-tolti → profilo */
  if (t === "pm" || t === "punti-tolti") return "profilo";
  if (TAB_IDS.has(t)) return t as StaffPageId;
  const legacy = String(sp.get("tab") || "")
    .trim()
    .toLowerCase();
  if (legacy === "ordini" || legacy === "referral") return "vendite";
  if (legacy === "pm" || legacy === "punti-tolti") return "profilo";
  if (TAB_IDS.has(legacy)) return legacy as StaffPageId;
  return "profilo";
}

function StaffTabsInner() {
  const sp = useSearchParams();
  const tab = parseTab(sp);
  const hero = HERO[tab];
  const salesSection = sp.get("s") || (tab === "vendite" ? sp.get("tab") : null);
  const salesInitial =
    salesSection === "ordini" ? "ordini" : salesSection === "giftcard" ? "giftcard" : "referral";

  return (
    <StaffShell
      title={hero.title}
      accent={hero.accent}
      text={hero.text}
      requireCompiti={tab === "compiti"}
      requirePmShop={tab === "pm"}
      requirePuntiTolti={tab === "punti-tolti"}
      requireGestione={tab === "gestione"}
      activeTab={tab}
    >
      {tab === "compiti" ? <NavActivitySeen path={NAV_ACTIVITY_PATHS.compiti} /> : null}
      {tab === "vendite" ? <NavActivitySeen path={NAV_ACTIVITY_PATHS.vendite} /> : null}
      {TOOL_TABS.has(tab) ? (
        <StaffToolsHub initial={tab as "profilo" | "pm" | "punti-tolti" | "notifiche"} />
      ) : null}
      {tab === "guida" ? <GuideBrowser /> : null}
      {tab === "gestione" ? <GestioneBoard /> : null}
      {tab === "compiti" ? <CompitiBoard /> : null}
      {tab === "vendite" ? <SalesHub initial={salesInitial} /> : null}
      {tab === "pause" ? <PauseBoard /> : null}
    </StaffShell>
  );
}

function StaffTabsFallback() {
  return (
    <StaffShell title="Area" accent="staff" text="Caricamento…">
      <div className="h-40 animate-pulse rounded-2xl bg-crema/6" />
    </StaffShell>
  );
}

/** Hub unico `/staff/?t=` (guida, gestione, compiti, vendite, pause + strumenti). */
export function StaffTabs() {
  return (
    <Suspense fallback={<StaffTabsFallback />}>
      <StaffTabsInner />
    </Suspense>
  );
}

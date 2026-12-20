"use client";

import dynamic from "next/dynamic";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";

import { BotShowcase } from "@/components/dashboard/BotShowcase";
import {
  dashTabHref,
  parseDashAccountTab,
  parseDashPremiumSection,
  type DashAccountTab,
} from "@/lib/dashboard-tabs";

const ProfileBoard = dynamic(() => import("@/components/dashboard/ProfileBoard").then((m) => m.ProfileBoard));
const PremiumBoard = dynamic(() => import("@/components/dashboard/PremiumBoard").then((m) => m.PremiumBoard));
const ServerPicker = dynamic(() => import("@/components/dashboard/ServerPicker").then((m) => m.ServerPicker));
const DevBoard = dynamic(() => import("@/components/dashboard/DevBoard").then((m) => m.DevBoard));
const GuildPanel = dynamic(() => import("@/components/dashboard/GuildPanel").then((m) => m.GuildPanel));
const TranscriptViewer = dynamic(() => import("@/components/dashboard/TranscriptViewer").then((m) => m.TranscriptViewer));
const DashboardShell = dynamic(() => import("@/components/dashboard/DashboardShell").then((m) => m.DashboardShell));

function DashboardTabsInner() {
  const sp = useSearchParams();
  /* Legacy: /dashboard/premium/?tab=crediti → ora t=premium&s=crediti (redirect nginx). */
  const legacyTab = sp.get("tab");
  const rawT = sp.get("t") || (legacyTab && ["premium", "crediti", "abbonamento", "vantaggi"].includes(legacyTab) ? "premium" : null);
  const tab = parseDashAccountTab(rawT);
  const premiumSection = parseDashPremiumSection(sp.get("s") || legacyTab);

  return (
    <>
      {tab === "hub" ? <BotShowcase /> : null}
      {tab === "profilo" ? <ProfileBoard /> : null}
      {tab === "premium" ? <PremiumBoard view={premiumSection} /> : null}
      {tab === "server" ? <ServerPicker /> : null}
      {tab === "sviluppatore" ? <DevBoard /> : null}
      {tab === "guild" ? <GuildPanel /> : null}
      {tab === "transcript" ? (
        <DashboardShell title="Transcript" lead="Apri un transcript dal link del ticket (?token=…)." bare>
          <TranscriptViewer />
        </DashboardShell>
      ) : null}
    </>
  );
}

function DashboardTabsFallback() {
  return <div className="mx-auto max-w-6xl px-4 py-24"><div className="h-40 animate-pulse rounded-2xl bg-crema/6" /></div>;
}

/** Hub account `/dashboard/?t=` (profilo, premium, server, guild, transcript, …). */
export function DashboardTabs() {
  return (
    <Suspense fallback={<DashboardTabsFallback />}>
      <DashboardTabsInner />
    </Suspense>
  );
}

export type { DashAccountTab };
export { dashTabHref };

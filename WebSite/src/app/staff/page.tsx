import type { Metadata } from "next";
import dynamic from "next/dynamic";
import { DiscordComponentEmbed } from "@/components/DiscordComponentEmbed";
import { SiteShell } from "@/components/SiteShell";
import { pageSocialMeta } from "@/lib/og";

const StaffTabs = dynamic(() => import("@/components/staff/StaffTabs").then((m) => m.StaffTabs), {
  loading: () => null,
});

const DESC = "Area staff Vinili: guida, gestione, compiti, vendite, pause e strumenti.";

export const metadata: Metadata = {
  ...pageSocialMeta({ path: "/staff/", title: "Area staff", description: DESC }),
  robots: { index: false },
};

export default function Page() {
  return (
    <SiteShell>
      <DiscordComponentEmbed path="/staff/" title="Area staff" description={DESC} pageLabel="Apri area staff" />
      <StaffTabs />
    </SiteShell>
  );
}

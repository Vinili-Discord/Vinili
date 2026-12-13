import type { Metadata } from "next";
import dynamic from "next/dynamic";
import { DiscordComponentEmbed } from "@/components/DiscordComponentEmbed";
import { SiteShell } from "@/components/SiteShell";
import { pageSocialMeta } from "@/lib/og";

const StaffShell = dynamic(
  () => import("@/components/staff/StaffShell").then((m) => m.StaffShell),
  { loading: () => null },
);
const StaffToolsHub = dynamic(
  () => import("@/components/staff/StaffToolsHub").then((m) => m.StaffToolsHub),
  { loading: () => null },
);

const DESC = "Area staff Vinili: scheda, shop PM, punti tolti e notifiche.";

export const metadata: Metadata = {
  ...pageSocialMeta({ path: "/staff/", title: "Profilo staff", description: DESC }),
  robots: { index: false },
};

export default function Page() {
  return (
    <SiteShell>
      <DiscordComponentEmbed path="/staff/" title="Profilo staff" description={DESC} pageLabel="Apri area staff" />
      <StaffShell title="Profilo" accent="staff" text="Scheda, shop PM, punti tolti e notifiche in un unico posto.">
        <StaffToolsHub />
      </StaffShell>
    </SiteShell>
  );
}

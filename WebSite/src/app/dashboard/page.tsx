import type { Metadata } from "next";
import dynamic from "next/dynamic";
import { DiscordComponentEmbed } from "@/components/DiscordComponentEmbed";
import { pageSocialMeta } from "@/lib/og";

const DashboardTabs = dynamic(
  () => import("@/components/dashboard/DashboardTabs").then((m) => m.DashboardTabs),
  { loading: () => null },
);

export const metadata: Metadata = {
  ...pageSocialMeta({
    path: "/dashboard/",
    title: "Vinili · Dashboard",
    description: "Il bot Vinili: ticket, moderazione, partnership, annunci, dirette e molto altro, da impostare comodamente dal sito.",
  }),
  robots: { index: false },
};

export default function DashboardPage() {
  return (
    <>
      <DiscordComponentEmbed
        path="/dashboard/"
        title="Vinili"
        description="Il bot Vinili: ticket, moderazione, partnership, annunci, dirette e molto altro, da impostare comodamente dal sito."
      />
      <DashboardTabs />
    </>
  );
}

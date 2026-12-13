import type { Metadata } from "next";
import dynamic from "next/dynamic";
import { DiscordComponentEmbed } from "@/components/DiscordComponentEmbed";
import { pageSocialMeta } from "@/lib/og";
import { VetrinaShell } from "@/components/vetrina/VetrinaChrome";
import { VetrinaSeoHeading } from "@/components/vetrina/VetrinaSeoHeading";

const VetrinaTabs = dynamic(() => import("@/components/vetrina/VetrinaTabs").then((m) => m.VetrinaTabs), {
  loading: () => null,
});

const DESC = "La Vetrina di Vinili: server e bot Discord con schede, voti e recensioni della community.";

export const metadata: Metadata = {
  ...pageSocialMeta({ path: "/vetrina/", title: "Vetrina", description: DESC }),
};

export default function Page() {
  return (
    <VetrinaShell>
      <DiscordComponentEmbed path="/vetrina/" title="Vetrina" description={DESC} />
      <VetrinaSeoHeading title="Vetrina" text={DESC} />
      <VetrinaTabs />
    </VetrinaShell>
  );
}

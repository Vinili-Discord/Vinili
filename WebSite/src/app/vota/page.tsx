import type { Metadata } from "next";
import { DiscordComponentEmbed } from "@/components/DiscordComponentEmbed";
import { SiteShell } from "@/components/SiteShell";
import { VotaMcPortal } from "@/components/vota/VotaMcPortal";
import { pageSocialMeta } from "@/lib/og";
import { VOTA_ORIGIN } from "@/lib/site";

const DESC =
  "Vota il server Minecraft Vinili sulle liste esterne: aiuta mc.vinili.xyz a salire in classifica.";

export const metadata: Metadata = {
  ...pageSocialMeta({
    path: "/vota/",
    title: "Vota Minecraft",
    description: DESC,
  }),
  alternates: { canonical: `${VOTA_ORIGIN}/` },
  robots: { index: false, follow: false },
  openGraph: {
    ...pageSocialMeta({ path: "/vota/", title: "Vota Minecraft", description: DESC }).openGraph,
    url: `${VOTA_ORIGIN}/`,
  },
};

export default function McVotaPage() {
  return (
    <SiteShell>
      <DiscordComponentEmbed path="/vota/" pageUrl={`${VOTA_ORIGIN}/`} title="Vota Minecraft" description={DESC} />
      <VotaMcPortal />
    </SiteShell>
  );
}

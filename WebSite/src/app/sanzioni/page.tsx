import type { Metadata } from "next";
import { DiscordComponentEmbed } from "@/components/DiscordComponentEmbed";
import { SanzioniBoard } from "@/components/sanzioni/SanzioniBoard";
import { SiteShell } from "@/components/SiteShell";
import { pageSocialMeta } from "@/lib/og";

const DESC = "Pannello sanzioni Minecraft (LiteBans): ban, mute, kick e warn.";

export const metadata: Metadata = {
  ...pageSocialMeta({
    path: "/sanzioni/",
    title: "Sanzioni Minecraft",
    description: DESC,
  }),
  robots: { index: false, follow: false },
};

export default function SanzioniPage() {
  return (
    <SiteShell>
      <DiscordComponentEmbed path="/sanzioni/" title="Sanzioni Minecraft" description={DESC} />
      <SanzioniBoard />
    </SiteShell>
  );
}

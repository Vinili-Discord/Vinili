import type { Metadata } from "next";
import { DiscordComponentEmbed } from "@/components/DiscordComponentEmbed";
import { pageSocialMeta } from "@/lib/og";
import { AppelliMcPortal } from "@/components/appelli/AppelliMcPortal";
import { SiteShell } from "@/components/SiteShell";

export const metadata: Metadata = {
  ...pageSocialMeta({
    path: "/appelli/",
    title: "Appelli",
    description: "Chiedi la revoca di un ban o di un mute ricevuto sul server Discord di Vinili.",
  }),
};

export default function AppelliPage() {
  return (
    <SiteShell>
      <DiscordComponentEmbed
        path="/appelli/"
        title="Appelli"
        description="Richiedi l"
      />
      <AppelliMcPortal />
    </SiteShell>
  );
}

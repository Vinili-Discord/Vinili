import type { Metadata } from "next";
import { DiscordComponentEmbed } from "@/components/DiscordComponentEmbed";
import { pageSocialMeta } from "@/lib/og";
import { SiteShell } from "@/components/SiteShell";
import { CandidatureMcPortal } from "@/components/candidature/CandidatureMcPortal";

export const metadata: Metadata = {
  ...pageSocialMeta({
    path: "/candidature/",
    title: "Candidature",
    description: "Candidati allo staff di Vinili: scegli il ruolo e compila il modulo.",
  }),
};

export default function CandidaturePage() {
  return (
    <SiteShell>
      <DiscordComponentEmbed
        path="/candidature/"
        title="Candidature"
        description="Candidati allo staff di Vinili: scegli il ruolo e compila il modulo."
      />
      <CandidatureMcPortal />
    </SiteShell>
  );
}

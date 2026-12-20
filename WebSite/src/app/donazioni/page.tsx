import type { Metadata } from "next";
import { DiscordComponentEmbed } from "@/components/DiscordComponentEmbed";
import { pageSocialMeta } from "@/lib/og";
import { DonateMcPortal } from "@/components/donate/DonateMcPortal";
import { SiteShell } from "@/components/SiteShell";
import { NavActivitySeen } from "@/components/NavActivitySeen";

export const metadata: Metadata = {
  ...pageSocialMeta({ path: "/donazioni/", title: "Negozio", description: "Sostieni Vinili con una donazione su PayPal: aiuta a tenere accesi i bot e a organizzare gli eventi. In cambio ricevi il ruolo Donator, VIP o VIP+." }),
};

export default function DonazioniPage() {
  return (
    <SiteShell>
      <NavActivitySeen path="/donazioni" />
      <DiscordComponentEmbed
        path="/donazioni/"
        title="Negozio"
        description="Sostieni Vinili con una donazione su PayPal: aiuta a tenere accesi i bot e a organizzare gli eventi. In cambio ricevi il ruolo Donator, VIP o VIP+."
      />
      <DonateMcPortal />
    </SiteShell>
  );
}

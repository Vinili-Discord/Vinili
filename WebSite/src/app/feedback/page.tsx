import type { Metadata } from "next";
import dynamic from "next/dynamic";
import { DiscordComponentEmbed } from "@/components/DiscordComponentEmbed";
import { pageSocialMeta } from "@/lib/og";
import { Lightbulb } from "lucide-react";
import { PageHero } from "@/components/PageHero";
import { SiteShell } from "@/components/SiteShell";
import { NavActivitySeen } from "@/components/NavActivitySeen";

const SiteFeedback = dynamic(
  () => import("@/components/feedback/SiteFeedback").then((m) => m.SiteFeedback),
  { loading: () => null },
);

export const metadata: Metadata = {
  ...pageSocialMeta({
    path: "/feedback/",
    title: "Feedback",
    description: "Idee, segnalazioni e proposte per migliorare Vinili.",
  }),
};

export default function FeedbackPage() {
  return (
    <SiteShell>
      <NavActivitySeen path="/feedback" />
      <DiscordComponentEmbed
        path="/feedback/"
        title="Feedback"
        description="Idee, segnalazioni e proposte per migliorare Vinili."
      />
      <PageHero
        icon={<Lightbulb />}
        kicker="Feedback"
        title="Il tuo feedback per"
        accent="Vinili"
        text="Un’idea o un problema, di qualsiasi categoria. Le segnalazioni bug le vedono solo lo staff e chi le ha mandate."
      />
      <SiteFeedback />
    </SiteShell>
  );
}

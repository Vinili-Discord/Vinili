import type { Metadata } from "next";
import { DiscordComponentEmbed } from "@/components/DiscordComponentEmbed";
import { SiteShell } from "@/components/SiteShell";
import { QuizTabs } from "@/components/quiz/QuizTabs";
import { NavActivitySeen } from "@/components/NavActivitySeen";
import { pageSocialMeta } from "@/lib/og";

const DESCRIPTION = "Tutti i quiz di Vinili: indovina la canzone, sfida i numeri, trova la parola del giorno.";

export const metadata: Metadata = {
  ...pageSocialMeta({ path: "/quiz/", title: "Quiz", description: DESCRIPTION }),
};

export default function QuizPage() {
  return (
    <SiteShell>
      <NavActivitySeen path="/quiz" />
      <DiscordComponentEmbed path="/quiz/" title="Quiz" description={DESCRIPTION} />
      <QuizTabs />
    </SiteShell>
  );
}

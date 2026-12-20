import type { Metadata } from "next";
import dynamic from "next/dynamic";
import { NotebookPen } from "lucide-react";
import { PageHero } from "@/components/PageHero";
import { SiteShell } from "@/components/SiteShell";
import { loadReviews } from "@/lib/reviews";
import { DiscordComponentEmbed } from "@/components/DiscordComponentEmbed";
import { pageSocialMeta } from "@/lib/og";
import { SITE_ORIGIN } from "@/lib/site";
import { BoardSkeleton } from "@/components/ui/EmptyState";
import { NavActivitySeen } from "@/components/NavActivitySeen";

const ReviewsBrowser = dynamic(
  () => import("@/components/reviews/ReviewsBrowser").then((m) => m.ReviewsBrowser),
  { loading: () => <BoardSkeleton className="mx-auto max-w-5xl px-6" /> },
);

export const metadata: Metadata = {
  ...pageSocialMeta({
    path: "/recensioni/",
    title: "Recensioni",
    description: "Cosa pensano i membri di Vinili del network e dello staff.",
  }),
};

export default async function RecensioniPage() {
  const initial = await loadReviews("server", null, SITE_ORIGIN);
  return (
    <SiteShell>
      <NavActivitySeen path="/recensioni" />
      <DiscordComponentEmbed
        path="/recensioni/"
        title="Recensioni"
        description="Cosa pensano i membri di Vinili del network e dello staff."
      />
      <PageHero
        icon={<NotebookPen />}
        kicker="Recensioni"
        title="Le recensioni di"
        accent="Vinili"
        text="Le esperienze di chi c’è già: sul network e con lo staff. Se ti va, lascia anche tu la tua."
      />
      <ReviewsBrowser initial={initial} />
    </SiteShell>
  );
}

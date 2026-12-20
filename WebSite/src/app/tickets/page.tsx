import type { Metadata } from "next";
import dynamic from "next/dynamic";
import { DiscordComponentEmbed } from "@/components/DiscordComponentEmbed";
import { pageSocialMeta } from "@/lib/og";
import { SiteShell } from "@/components/SiteShell";
import { BoardSkeleton } from "@/components/ui/EmptyState";

const TicketsPortal = dynamic(() => import("@/components/tickets/TicketsPortal").then((m) => m.TicketsPortal), {
  loading: () => <BoardSkeleton className="mx-auto max-w-5xl px-3 sm:px-6" />,
});

export const metadata: Metadata = {
  ...pageSocialMeta({ path: "/tickets/", title: "Tickets", description: "Assistenza dello staff di Vinili: apri un ticket e scrivi direttamente con chi può aiutarti." }),
  robots: { index: false },
};

export default function TicketsPage() {
  return (
    <SiteShell>
      <DiscordComponentEmbed
        path="/tickets/"
        title="Tickets"
        description="Assistenza dello staff di Vinili: apri un ticket e scrivi direttamente con chi può aiutarti."
      />
      <TicketsPortal />
    </SiteShell>
  );
}

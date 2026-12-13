import type { Metadata } from "next";
import { EventoTabs } from "@/components/evento/EventoTabs";
import { eventoPageMeta } from "@/lib/evento-starwars";
import { pageSocialMeta } from "@/lib/og";

const meta = eventoPageMeta("hub");

export const metadata: Metadata = {
  ...pageSocialMeta({
    path: meta.path,
    title: meta.title,
    description: meta.description,
  }),
};

export default function EventoHubPage() {
  return <EventoTabs />;
}

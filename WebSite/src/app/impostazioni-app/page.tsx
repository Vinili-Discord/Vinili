import type { Metadata } from "next";
import { Settings2 } from "lucide-react";
import { PageHero } from "@/components/PageHero";
import { SiteShell } from "@/components/SiteShell";
import { DesktopAppSettings } from "@/components/desktop/DesktopAppSettings";
import { pageSocialMeta } from "@/lib/og";

export const metadata: Metadata = {
  ...pageSocialMeta({
    path: "/impostazioni-app/",
    title: "Impostazioni app",
    description: "Preferenze dell'app Vinili per computer: notifiche, zoom, scorciatoie e avvio.",
  }),
  robots: { index: false, follow: false },
};

export default function ImpostazioniAppPage() {
  return (
    <SiteShell>
      <PageHero
        compact
        icon={<Settings2 />}
        kicker="Computer"
        title="La tua"
        accent="app"
        text="Notifiche Windows, tema e avvio di Vinili sul PC."
      />
      <div className="relative px-4 pb-24 sm:px-6">
        <div
          className="pointer-events-none absolute inset-x-0 -top-16 -z-10 h-64 opacity-70"
          style={{
            background: "radial-gradient(ellipse 55% 80% at 50% 0%, rgba(226,85,255,0.12), transparent 70%)",
          }}
          aria-hidden
        />
        <DesktopAppSettings />
      </div>
    </SiteShell>
  );
}

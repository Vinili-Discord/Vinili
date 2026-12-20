import type { Metadata } from "next";
import { DiscordComponentEmbed } from "@/components/DiscordComponentEmbed";
import { RegoleMcPortal } from "@/components/rules/RegoleMcPortal";
import { SiteShell } from "@/components/SiteShell";
import { loadBuildRules } from "@/lib/rules";
import { pageSocialMeta } from "@/lib/og";
import { REGOLAMENTO_ORIGIN } from "@/lib/site";

const DESC = "Regolamento Discord Vinili e regole Survival RPG su Minecraft.";

export const metadata: Metadata = {
  ...pageSocialMeta({
    path: "/regole/",
    title: "Regole",
    description: DESC,
  }),
  alternates: { canonical: `${REGOLAMENTO_ORIGIN}/` },
  openGraph: {
    ...pageSocialMeta({ path: "/regole/", title: "Regole", description: DESC }).openGraph,
    url: `${REGOLAMENTO_ORIGIN}/`,
  },
};

export default async function RegolePage() {
  const rules = await loadBuildRules();
  return (
    <SiteShell>
      <DiscordComponentEmbed
        path="/regole/"
        pageUrl={`${REGOLAMENTO_ORIGIN}/`}
        title="Regole"
        description={DESC}
      />
      <RegoleMcPortal initial={rules} />
    </SiteShell>
  );
}

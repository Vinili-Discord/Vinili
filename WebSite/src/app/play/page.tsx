import type { Metadata } from "next";
import { DiscordComponentEmbed } from "@/components/DiscordComponentEmbed";
import { SiteShell } from "@/components/SiteShell";
import { McLanding, McPlayTitle } from "@/components/McLanding";
import { pageSocialMeta } from "@/lib/og";
import { MINECRAFT_ORIGIN } from "@/lib/site";

const social = pageSocialMeta({
  path: "/play/",
  title: "Vinili Minecraft · Survival RPG",
  description:
    "Survival RPG custom Vinili: classi, quest, dungeon, economia viva. Entra con mc.vinili.xyz.",
});

export const metadata: Metadata = {
  ...social,
  title: {
    absolute: "Vinili Minecraft · Survival RPG",
  },
  alternates: { canonical: MINECRAFT_ORIGIN + "/" },
  robots: { index: false, follow: false },
  openGraph: {
    ...social.openGraph,
    title: "Vinili Minecraft · Survival RPG",
    url: MINECRAFT_ORIGIN + "/",
  },
};

/** Landing Survival RPG — SoftLink-safe (non usare `/`: monta la home Discord). */
export default function McPlayPage() {
  return (
    <SiteShell>
      <McPlayTitle />
      <DiscordComponentEmbed
        path="/play/"
        pageUrl={MINECRAFT_ORIGIN + "/"}
        title="Vinili Minecraft · Survival RPG"
        description="Craft, combatti, cresci. Survival RPG custom con classi, quest e dungeon."
      />
      <McLanding />
    </SiteShell>
  );
}

import type { Metadata } from "next";
import { DiscordComponentEmbed } from "@/components/DiscordComponentEmbed";
import { NavActivitySeen } from "@/components/NavActivitySeen";
import { SiteShell } from "@/components/SiteShell";
import { McStoreBoard } from "@/components/store/McStoreBoard";
import { McStoreGate } from "@/components/store/McStoreGate";
import { pageSocialMeta } from "@/lib/og";
import { STORE_ORIGIN } from "@/lib/site";

const social = pageSocialMeta({
  path: "/store/",
  title: "Store Minecraft · Vinili",
  description:
    "Store ufficiale Minecraft Vinili: pacchetti, upgrade, battlepass, key, spawner e giftcard.",
});

export const metadata: Metadata = {
  ...social,
  title: { absolute: "Store Minecraft · Vinili" },
  alternates: { canonical: STORE_ORIGIN + "/" },
  robots: { index: false, follow: false },
  openGraph: {
    ...social.openGraph,
    url: STORE_ORIGIN + "/",
  },
};

export default function StorePage() {
  return (
    <SiteShell>
      <NavActivitySeen path="/store" />
      <DiscordComponentEmbed
        path="/store/"
        pageUrl={STORE_ORIGIN + "/"}
        title="Store Minecraft Vinili"
        description="Pacchetti, key, spawner e giftcard del server Minecraft."
      />
      <McStoreGate>
        <McStoreBoard />
      </McStoreGate>
    </SiteShell>
  );
}

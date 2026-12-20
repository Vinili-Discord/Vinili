/** Liste esterne per votare il server Minecraft Vinili (link out, come Discord → Top.gg). */

export type McVotePlatformId = "minecraft_mp" | "minecraftservers" | "topminecraft";

export type McVotePlatform = {
  id: McVotePlatformId;
  name: string;
  href: string;
  /** Cooldown tipico della lista (ore). */
  cooldownHours: number;
  tagline: string;
  accent: string;
};

/**
 * Card «Vota su …» — aggiorna `href` quando il server è listato sulla piattaforma.
 * Finché non c’è una pagina voto dedicata, il link apre la lista (o la ricerca Vinili).
 */
export const MC_VOTE_PLATFORMS: McVotePlatform[] = [
  {
    id: "minecraft_mp",
    name: "Minecraft-MP",
    href: "https://minecraft-mp.com/servers/search/?search=vinili",
    cooldownHours: 24,
    tagline: "Lista internazionale: un voto ogni 24 ore per salire in classifica.",
    accent: "#62c43a",
  },
  {
    id: "minecraftservers",
    name: "MinecraftServers.org",
    href: "https://minecraftservers.org/",
    cooldownHours: 24,
    tagline: "Una delle liste più usate: ogni voto porta nuovi player.",
    accent: "#55ffff",
  },
  {
    id: "topminecraft",
    name: "Top Minecraft Servers",
    href: "https://topminecraftservers.org/",
    cooldownHours: 24,
    tagline: "Ranking globale: più voti = più visibilità per mc.vinili.xyz.",
    accent: "#ffd83d",
  },
];

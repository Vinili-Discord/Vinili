/** Catalogo store Minecraft Vinili — pacchetti, key, spawner, giftcard. */

export type McRankId = "jazzista" | "popstar" | "rapper" | "rockstar" | "trapper" | "metalhead";

export type McKeyIcon =
  | "key_rookie"
  | "key_scout"
  | "key_explorer"
  | "key_tracker"
  | "key_archiver"
  | "key_vanguard"
  | "key_mentor"
  | "key_strategist"
  | "key_booster"
  | "key_eventi"
  | "key_voter";

/** Icone cosmetici UltraCosmetics (da cosmetici_vip.yml). */
export type McCosmeticIcon =
  | "cosmetic_bat"
  | "cosmetic_sheep"
  | "cosmetic_axolotl"
  | "cosmetic_glacial"
  | "cosmetic_astronaut"
  | "cosmetic_goat"
  | "cosmetic_bee"
  | "cosmetic_smashdown"
  | "cosmetic_fire"
  | "cosmetic_smoke"
  | "cosmetic_dolphin"
  | "cosmetic_golem"
  | "cosmetic_blizzard"
  | "cosmetic_dragon"
  | "cosmetic_lightning";

export type McEggIcon =
  | "egg_cow"
  | "egg_sheep"
  | "egg_chicken"
  | "egg_zombie"
  | "egg_skeleton"
  | "egg_creeper"
  | "egg_blaze"
  | "egg_golem"
  | "egg_silverfish"
  | "egg_magma"
  | "egg_piglin";

export type McIcon =
  | "diamond"
  | "emerald"
  | "gold"
  | "iron"
  | "key"
  | McKeyIcon
  | McEggIcon
  | "giftcard"
  | "shulker"
  | "shulker_box"
  | "book"
  | "steak"
  | "gapple"
  | "egapple"
  | "money"
  | "backpack"
  | "xp"
  | "powder_zombie"
  | "powder_skeleton"
  | "essence_zombie"
  | "essence_skeleton"
  | "essence_enderman"
  | "essence_fire"
  | "membrane_spectral"
  | "scale_abyss"
  | "silk_dark"
  | "chest"
  | "chat"
  | "wand"
  | "tag"
  | "armor"
  | "helmet"
  | "chestplate"
  | "leggings"
  | "boots"
  | "sword"
  | "pickaxe"
  | "axe"
  | "pet"
  | "discord"
  | "perk_react"
  | "perk_role"
  | "perk_boost"
  | "amuleto_sazieta"
  | "amuleto_rigenerazione"
  | "amuleto_vento"
  | "amuleto_minatore"
  | "amuleto_titano"
  | McCosmeticIcon;

export function isMcAmuletIcon(icon: McIcon): boolean {
  return icon.startsWith("amuleto_");
}

export function isMcKeyIcon(icon: McIcon): icon is McKeyIcon | "key" {
  return icon === "key" || icon.startsWith("key_");
}

export function isMcCosmeticIcon(icon: McIcon): icon is McCosmeticIcon {
  return icon.startsWith("cosmetic_");
}

/** Slot inventario: icona + quantità (stile Minecraft). */
export type McStack = {
  icon: McIcon;
  /** Quantità in basso a destra (numero, "$150k", "∞"…). */
  qty?: string | number;
  /** Nome per accessibilità / title. */
  label: string;
  /** Descrizione breve (es. cosmetici in gallery). */
  desc?: string;
};

export type McChatTag = {
  id: string;
  label: string;
  src: string;
};

const MC_TAG_VER = "t45";
const mcBadge = (file: string) => `/images/mc/${file}.png?v=${MC_TAG_VER}`;

/** 9 tag chat default: 6 cosmetiche + 3 rank (Jazzista / Rapper / Metalhead). */
export const MC_DEFAULT_CHAT_TAGS: McChatTag[] = [
  { id: "aura", label: "Aura", src: `/images/mc/tags/aura.png?v=${MC_TAG_VER}` },
  { id: "cuoricino", label: "Cuoricino", src: `/images/mc/tags/cuoricino.png?v=${MC_TAG_VER}` },
  { id: "pasticcino", label: "Pasticcino", src: `/images/mc/tags/pasticcino.png?v=${MC_TAG_VER}` },
  { id: "riccone", label: "Riccone", src: `/images/mc/tags/riccone.png?v=${MC_TAG_VER}` },
  { id: "satana", label: "Satana", src: `/images/mc/tags/satana.png?v=${MC_TAG_VER}` },
  { id: "tossico", label: "Tossico", src: `/images/mc/tags/tossico.png?v=${MC_TAG_VER}` },
  { id: "jazzista", label: "Jazzista", src: `/images/mc/tags/jazzista.png?v=${MC_TAG_VER}` },
  { id: "rapper", label: "Rapper", src: `/images/mc/tags/rapper.png?v=${MC_TAG_VER}` },
  { id: "metalhead", label: "Metalhead", src: `/images/mc/tags/metalhead.png?v=${MC_TAG_VER}` },
];

export function mcChatTagsPreview(count: number): McChatTag[] {
  const n = Math.max(0, Math.min(MC_DEFAULT_CHAT_TAGS.length, Math.floor(Number(count) || 0)));
  return MC_DEFAULT_CHAT_TAGS.slice(0, n);
}

/** Pezzo del set kit (tooltip stile Minecraft). */
export type McSetPiece = {
  name: string;
  icon: McIcon;
  enchants: string[];
};

export type McPerk = {
  /** Stack visuali (sostituiscono i nomi item in testo). */
  stacks?: McStack[];
  /** Nota breve (enchant, crate type, ecc.). */
  note?: string;
  /** Solo testo (perk Discord / non itemizzabili). */
  text?: string;
  icon?: McIcon;
  /** Quante delle 9 tag chat default mostrare sotto lo stack. */
  chatTags?: number;
  /** Set completo: hover/tap apre tooltip MC pezzo per pezzo. */
  setTooltip?: McSetPiece[];
};

/** Ruolo Discord incluso nel pack (icone 3D da Grafica/Ruoli/3d/out). */
export type McDiscordRole = {
  id: "donator" | "vip" | "vip_plus";
  label: string;
  badge: string;
  badgeW: number;
  badgeH: number;
};

const MC_ROLE_ICON_VER = "r1";
const mcRoleIcon = (file: string) => `/images/mc/roles/${file}.png?v=${MC_ROLE_ICON_VER}`;

export const MC_DISCORD_ROLE_DONATOR: McDiscordRole = {
  id: "donator",
  label: "Donator",
  badge: mcRoleIcon("donator"),
  badgeW: 96,
  badgeH: 96,
};
export const MC_DISCORD_ROLE_VIP: McDiscordRole = {
  id: "vip",
  label: "VIP",
  badge: mcRoleIcon("vip"),
  badgeW: 96,
  badgeH: 96,
};
export const MC_DISCORD_ROLE_VIP_PLUS: McDiscordRole = {
  id: "vip_plus",
  label: "VIP+",
  badge: mcRoleIcon("vip-plus"),
  badgeW: 96,
  badgeH: 96,
};

export type McRank = {
  id: McRankId;
  name: string;
  /** Opzionale: se manca, UI mostra il nome tipografico. */
  badge?: string;
  badgeW?: number;
  badgeH?: number;
  /** Pill in alto a destra sulla card rank (es. «Top Pack», «Più scelto»). */
  ribbon?: string;
  /** Ruolo Discord ottenuto con il pack (icona in card + colonna vantaggi). */
  discordRole: McDiscordRole;
  price: string;
  priceNum: number;
  kitDays: number;
  blurb: string;
  /** Es. include rank inferiori. */
  includesNote?: string;
  accent: string;
  glow: string;
  initial: McPerk[];
  kit: McPerk[];
  discord: McPerk[];
};

/** Pacchetto semplice (key / spawner / giftcard). */
export type McStorePack = {
  id: string;
  name: string;
  price: string;
  priceNum: number;
  blurb: string;
  accent: string;
  glow: string;
  stacks: McStack[];
  note?: string;
};

/** Arma esclusiva di una collezione (enchant + skill). */
export type McCollectionWeapon = {
  name: string;
  icon: McIcon;
  /** Es. Spada / Ascia in Netherite. */
  kind: string;
  enchants: string[];
  /** Effetti tenuta in mano. */
  held?: string[];
  bossDamage?: string;
  skills: { trigger: string; effect: string }[];
};

/** Collezione armatura + armi esclusive. */
export type McCollection = {
  id: string;
  name: string;
  price: string;
  priceNum: number;
  blurb: string;
  accent: string;
  glow: string;
  armor: {
    material: string;
    pieces: McSetPiece[];
    setBonus: string[];
  };
  weapons: McCollectionWeapon[];
};

/** Texture da Grafica/Minecraft/texture_immagini (PNG trasparenti). Il resto resta jpg legacy. */
const MC_ICON_PNG = new Set<McIcon>([
  "diamond",
  "emerald",
  "gold",
  "iron",
  "key",
  "key_rookie",
  "key_scout",
  "key_explorer",
  "key_tracker",
  "key_archiver",
  "key_vanguard",
  "key_mentor",
  "key_strategist",
  "key_booster",
  "key_eventi",
  "key_voter",
  "egg_cow",
  "egg_sheep",
  "egg_chicken",
  "egg_zombie",
  "egg_skeleton",
  "egg_creeper",
  "egg_blaze",
  "egg_golem",
  "egg_silverfish",
  "egg_magma",
  "egg_piglin",
  "giftcard",
  "shulker",
  "shulker_box",
  "book",
  "steak",
  "gapple",
  "egapple",
  "xp",
  "powder_zombie",
  "powder_skeleton",
  "essence_zombie",
  "essence_skeleton",
  "essence_enderman",
  "essence_fire",
  "membrane_spectral",
  "scale_abyss",
  "silk_dark",
  "wand",
  "tag",
  "armor",
  "helmet",
  "chestplate",
  "leggings",
  "boots",
  "sword",
  "pickaxe",
  "money",
  "pet",
  "chat",
  "discord",
  "perk_react",
  "perk_role",
  "perk_boost",
  "cosmetic_bat",
  "cosmetic_sheep",
  "cosmetic_axolotl",
  "cosmetic_glacial",
  "cosmetic_astronaut",
  "cosmetic_goat",
  "cosmetic_bee",
  "cosmetic_smashdown",
  "cosmetic_fire",
  "cosmetic_smoke",
  "cosmetic_dolphin",
  "cosmetic_golem",
  "cosmetic_blizzard",
  "cosmetic_dragon",
  "cosmetic_lightning",
  "amuleto_sazieta",
  "amuleto_rigenerazione",
  "amuleto_vento",
  "amuleto_minatore",
  "amuleto_titano",
]);

/** Query bust: PNG aggiornate da texture_immagini non devono restare in cache CDN. */
const MC_ICON_VER = "t43";

export const MC_ICON_URL = (icon: McIcon) => {
  const file = icon === "key" ? "key_rookie" : icon === "axe" ? "pickaxe" : icon;
  const png =
    MC_ICON_PNG.has(icon) ||
    isMcKeyIcon(icon) ||
    icon === "axe" ||
    icon === "sword" ||
    icon === "pickaxe";
  return `/images/mc/items/${file}.${png ? "png" : "jpg"}?v=${MC_ICON_VER}`;
};

export const MC_STORE_BUY_URL = "https://discord.gg/vinili";

export function formatMcEuro(n: number): string {
  return `€${n.toFixed(2).replace(".", ",")}`;
}

function s(icon: McIcon, label: string, qty?: string | number, desc?: string): McStack {
  const stack: McStack = qty === undefined ? { icon, label } : { icon, label, qty };
  if (desc) stack.desc = desc;
  return stack;
}

/** Gusci = shulker portatile (shift + tasto destro). */
const SHULKER_PORTABLE_NOTE = "Con shift e tasto destro potrai aprire la tua shulker box portatile";
function gusciDiShulker(qty: number): McPerk {
  return { stacks: [s("shulker", "Gusci di shulker", qty)], note: SHULKER_PORTABLE_NOTE };
}
function shulkerBox(qty: number): McPerk {
  return { stacks: [s("shulker_box", "Shulker Box", qty)] };
}

function cos(icon: McIcon, label: string, category: string, desc: string): McStack {
  return s(icon, label, undefined, `${category} · ${desc}`);
}

const COS_BAT = cos("cosmetic_bat", "Pipistrello", "Pet", "Evoca un pipistrello che ti segue.");
const COS_SHEEP = cos("cosmetic_sheep", "Pecora", "Pet", "Evoca una pecora che ti segue.");
const COS_AXOLOTL = cos("cosmetic_axolotl", "Axolotl", "Pet", "Evoca un axolotl che ti segue.");
const COS_GLACIAL = cos("cosmetic_glacial", "Destriero Glaciale", "Mount", "Cavalca un destriero di ghiaccio.");
const COS_ASTRONAUT = cos("cosmetic_astronaut", "Casco da Astronauta", "Suit", "Indossa il casco della tuta spaziale.");
const COS_GOAT = cos("cosmetic_goat", "Capra", "Pet", "Evoca una capra che ti segue.");
const COS_BEE = cos("cosmetic_bee", "Ape", "Pet", "Evoca un’ape che ti segue.");
const COS_SMASH = cos("cosmetic_smashdown", "Smashdown", "Gadget", "Schianta il terreno intorno a te.");
const COS_FIRE = cos("cosmetic_fire", "Cavalcatura di Fuoco", "Mount", "Cavalca una creatura infuocata.");
const COS_SMOKE = cos("cosmetic_smoke", "Nuvola di Fumo", "Effetto morte", "Lascia una nuvola di fumo alla morte.");
const COS_DOLPHIN = cos("cosmetic_dolphin", "Delfino", "Pet", "Evoca un delfino che ti segue.");
const COS_GOLEM = cos("cosmetic_golem", "Golem di Ferro", "Pet", "Evoca un golem che ti segue.");
const COS_BLIZZARD = cos("cosmetic_blizzard", "Blizzard Blaster", "Gadget", "Spara una tempesta di neve.");
const COS_DRAGON = cos("cosmetic_dragon", "Drago", "Mount", "Cavalca un imponente drago.");
const COS_LIGHTNING = cos("cosmetic_lightning", "Fulmine", "Effetto morte", "Fa cadere un fulmine quando muori.");

/** Cosmetici cumulativi per rank. */
function cosmeticsFor(
  rank: "jazzista" | "popstar" | "rapper" | "rockstar" | "trapper" | "metalhead",
): McPerk {
  if (rank === "jazzista") return { stacks: [COS_BAT, COS_SHEEP] };
  if (rank === "popstar") return { stacks: [COS_BAT, COS_SHEEP, COS_AXOLOTL, COS_GLACIAL, COS_ASTRONAUT] };
  if (rank === "rapper")
    return { stacks: [COS_BAT, COS_SHEEP, COS_AXOLOTL, COS_GLACIAL, COS_ASTRONAUT, COS_GOAT, COS_BEE] };
  if (rank === "rockstar")
    return {
      stacks: [
        COS_BAT,
        COS_SHEEP,
        COS_AXOLOTL,
        COS_GLACIAL,
        COS_ASTRONAUT,
        COS_GOAT,
        COS_BEE,
        COS_SMASH,
        COS_FIRE,
        COS_SMOKE,
      ],
    };
  if (rank === "trapper")
    return {
      stacks: [
        COS_BAT,
        COS_SHEEP,
        COS_AXOLOTL,
        COS_GLACIAL,
        COS_ASTRONAUT,
        COS_GOAT,
        COS_BEE,
        COS_SMASH,
        COS_FIRE,
        COS_SMOKE,
        COS_DOLPHIN,
        COS_GOLEM,
        COS_BLIZZARD,
      ],
    };
  return {
    stacks: [
      COS_BAT,
      COS_SHEEP,
      COS_AXOLOTL,
      COS_GLACIAL,
      COS_ASTRONAUT,
      COS_GOAT,
      COS_BEE,
      COS_SMASH,
      COS_FIRE,
      COS_SMOKE,
      COS_DOLPHIN,
      COS_GOLEM,
      COS_BLIZZARD,
      COS_DRAGON,
      COS_LIGHTNING,
    ],
  };
}

const DISCORD_DONATOR: McPerk[] = [
  {
    icon: "discord",
    text: "Link e immagini in chat, soundboard, sticker ed emoji di altri server, cambio nickname",
  },
  {
    icon: "perk_boost",
    text: "Bypass requisiti giveaway, colori PLUS, +quote/+repost e ×4 EXP boost",
  },
];

const DISCORD_VIP: McPerk[] = [
  { icon: "discord", text: "Tutti i vantaggi Donator + reazioni ai messaggi e spoiler/anticipazioni eventi" },
  { icon: "perk_react", text: "Cooldown comandi 15s e reazioni automatiche alle @menzioni (max 3)" },
  { icon: "perk_role", text: "1 vocale privata e 1 ruolo personalizzato sfumato (Personalizza)" },
  { icon: "perk_boost", text: "×5 EXP boost e −25% su donazioni e sponsor a tempo" },
];

const DISCORD_VIP_PLUS: McPerk[] = [
  { icon: "discord", text: "Tutti i vantaggi VIP + sfondo custom card +rank e accesso anticipato al sito" },
  { icon: "perk_react", text: "Cooldown comandi a 1s e reazioni automatiche alle @menzioni (max 5)" },
  { icon: "perk_role", text: "2° ruolo personalizzato sfumato (Personalizza)" },
  { icon: "perk_boost", text: "×6 EXP boost e −35% su donazioni e sponsor a tempo" },
];

function piece(icon: McIcon, name: string, enchants: string[]): McSetPiece {
  return { icon, name, enchants };
}

/** Set diamante kit: 0 Jazzista … 5 Metalhead. */
function diamondSet(level: 0 | 1 | 2 | 3 | 4 | 5): McSetPiece[] {
  if (level === 0) {
    return [
      piece("helmet", "Elmo di diamante", ["Protezione I", "Indistruttibilità I"]),
      piece("chestplate", "Corazza di diamante", ["Protezione I", "Indistruttibilità I"]),
      piece("leggings", "Gambali di diamante", ["Protezione I", "Indistruttibilità I"]),
      piece("boots", "Stivali di diamante", ["Protezione I", "Indistruttibilità I"]),
      piece("sword", "Spada di diamante", ["Affilatezza I", "Indistruttibilità I"]),
      piece("pickaxe", "Piccone di diamante", ["Efficienza I", "Indistruttibilità I"]),
    ];
  }
  if (level === 1) {
    return [
      piece("helmet", "Elmo di diamante", ["Protezione II", "Indistruttibilità II"]),
      piece("chestplate", "Corazza di diamante", ["Protezione II", "Indistruttibilità II"]),
      piece("leggings", "Gambali di diamante", ["Protezione II", "Indistruttibilità II"]),
      piece("boots", "Stivali di diamante", ["Protezione II", "Indistruttibilità II"]),
      piece("sword", "Spada di diamante", ["Affilatezza II", "Indistruttibilità II"]),
      piece("pickaxe", "Piccone di diamante", ["Efficienza II", "Indistruttibilità II"]),
    ];
  }
  if (level === 2) {
    return [
      piece("helmet", "Elmo di diamante", ["Protezione III", "Indistruttibilità II"]),
      piece("chestplate", "Corazza di diamante", ["Protezione III", "Indistruttibilità II"]),
      piece("leggings", "Gambali di diamante", ["Protezione III", "Indistruttibilità II"]),
      piece("boots", "Stivali di diamante", ["Protezione III", "Indistruttibilità II"]),
      piece("sword", "Spada di diamante", ["Affilatezza III", "Indistruttibilità II"]),
      piece("pickaxe", "Piccone di diamante", ["Efficienza III", "Indistruttibilità II"]),
    ];
  }
  if (level === 3) {
    return [
      piece("helmet", "Elmo di diamante", ["Protezione IV", "Indistruttibilità III"]),
      piece("chestplate", "Corazza di diamante", ["Protezione IV", "Indistruttibilità III"]),
      piece("leggings", "Gambali di diamante", ["Protezione IV", "Indistruttibilità III"]),
      piece("boots", "Stivali di diamante", ["Protezione IV", "Indistruttibilità III"]),
      piece("sword", "Spada di diamante", ["Affilatezza IV", "Indistruttibilità III"]),
      piece("pickaxe", "Piccone di diamante", ["Efficienza IV", "Fortuna II", "Indistruttibilità III"]),
    ];
  }
  if (level === 4) {
    return [
      piece("helmet", "Elmo di diamante", ["Protezione IV", "Indistruttibilità III"]),
      piece("chestplate", "Corazza di diamante", ["Protezione IV", "Indistruttibilità III"]),
      piece("leggings", "Gambali di diamante", ["Protezione IV", "Indistruttibilità III"]),
      piece("boots", "Stivali di diamante", ["Protezione IV", "Indistruttibilità III"]),
      piece("sword", "Spada di diamante", ["Affilatezza V", "Indistruttibilità III"]),
      piece("pickaxe", "Piccone di diamante", ["Efficienza V", "Fortuna III", "Indistruttibilità III"]),
    ];
  }
  return [
    piece("helmet", "Elmo di diamante", ["Protezione IV", "Ripristino", "Indistruttibilità III"]),
    piece("chestplate", "Corazza di diamante", ["Protezione IV", "Ripristino", "Indistruttibilità III"]),
    piece("leggings", "Gambali di diamante", ["Protezione IV", "Ripristino", "Indistruttibilità III"]),
    piece("boots", "Stivali di diamante", [
      "Protezione IV",
      "Caduta morbida IV",
      "Ripristino",
      "Indistruttibilità III",
    ]),
    piece("sword", "Spada di diamante", ["Affilatezza V", "Bottino III", "Indistruttibilità III"]),
    piece("pickaxe", "Piccone di diamante", [
      "Efficienza V",
      "Fortuna III",
      "Ripristino",
      "Indistruttibilità III",
    ]),
  ];
}

/** Pacchetti rank — loot e perk da brief ufficiale. */
export const MC_RANKS: McRank[] = [
  {
    id: "jazzista",
    name: "Jazzista",
    badge: mcBadge("jazzista"),
    badgeW: 198,
    badgeH: 48,
    price: "€10,99",
    priceNum: 10.99,
    kitDays: 2,
    blurb: "Entry pack: kit ogni 2 giorni e grado Discord Donator.",
    discordRole: MC_DISCORD_ROLE_DONATOR,
    accent: "#ff6bb5",
    glow: "rgba(255,107,181,0.35)",
    initial: [
      { stacks: [s("money", "Denaro", "$25k"), s("xp", "Livelli", 10)] },
      { stacks: [s("wand", "Sellwand 1.15×", 30)] },
      { stacks: [s("book", "Libro anonimo", 1)] },
      {
        stacks: [s("key_voter", "Key Voter", 1), s("key_booster", "Key Booster", 1), s("key_rookie", "Key Rookie", 1)],
      },
      { stacks: [s("backpack", "Zaino /pv 1", 1)] },
      gusciDiShulker(1),
      { stacks: [s("tag", "Tag chat", 2)], chatTags: 2 },
      cosmeticsFor("jazzista"),
    ],
    kit: [
      { stacks: [s("armor", "Set diamante", 1)], setTooltip: diamondSet(0) },
      { stacks: [s("steak", "Bistecche", 16), s("gapple", "Mele d’oro", 2)] },
      { stacks: [s("iron", "Ferro", 12), s("diamond", "Diamanti", 4)] },
      { stacks: [s("powder_zombie", "Polvere zombie", 3), s("powder_skeleton", "Polvere scheletro", 3)] },
      { stacks: [s("key_voter", "Key Voter", 1), s("key_rookie", "Key Rookie", 1)] },
      { stacks: [s("money", "Denaro", "+$2.5k"), s("xp", "Livelli", 2)] },
    ],
    discord: DISCORD_DONATOR,
  },
  {
    id: "popstar",
    name: "Popstar",
    badge: mcBadge("popstar"),
    badgeW: 184,
    badgeH: 48,
    price: "€17,99",
    priceNum: 17.99,
    kitDays: 3,
    blurb: "Più loot e cosmetici Donator; kit ogni 3 giorni.",
    includesNote: "Il kit include anche quello di Jazzista.",
    discordRole: MC_DISCORD_ROLE_DONATOR,
    accent: "#ff9f43",
    glow: "rgba(255,159,67,0.4)",
    initial: [
      { stacks: [s("money", "Denaro", "$60k"), s("xp", "Livelli", 15)] },
      { stacks: [s("wand", "Sellwand 1.35×", 60)] },
      { stacks: [s("book", "Libri anonimi", 2)] },
      gusciDiShulker(1),
      {
        stacks: [
          s("key_voter", "Key Voter", 2),
          s("key_booster", "Key Booster", 2),
          s("key_scout", "Key Scout", 1),
          s("key_explorer", "Key Explorer", 1),
        ],
      },
      { stacks: [s("backpack", "Zaini /pv 1–2", 2)] },
      { stacks: [s("tag", "Tag chat", 3)], chatTags: 3 },
      cosmeticsFor("popstar"),
    ],
    kit: [
      { stacks: [s("armor", "Set diamante", 1)], setTooltip: diamondSet(1) },
      { stacks: [s("steak", "Bistecche", 24), s("gapple", "Mele d’oro", 6)] },
      { stacks: [s("iron", "Ferro", 24), s("diamond", "Diamanti", 8)] },
      { stacks: [s("powder_zombie", "Polvere zombie", 5), s("powder_skeleton", "Polvere scheletro", 5)] },
      {
        stacks: [s("key_voter", "Key Voter", 1), s("key_booster", "Key Booster", 1), s("key_scout", "Key Scout", 1)],
      },
      { stacks: [s("money", "Denaro", "+$5k"), s("xp", "Livelli", 4)] },
    ],
    discord: DISCORD_DONATOR,
  },
  {
    id: "rapper",
    name: "Rapper",
    badge: mcBadge("rapper"),
    badgeW: 172,
    badgeH: 48,
    price: "€26,99",
    priceNum: 26.99,
    kitDays: 4,
    blurb: "Passaggio a Discord VIP, amuleto e kit ogni 4 giorni.",
    includesNote: "Il kit include anche quelli di Popstar e Jazzista.",
    discordRole: MC_DISCORD_ROLE_VIP,
    accent: "#f0c64a",
    glow: "rgba(240,198,74,0.4)",
    initial: [
      { stacks: [s("money", "Denaro", "$110k"), s("xp", "Livelli", 25)] },
      { stacks: [s("wand", "Sellwand 1.6×", 120)] },
      { stacks: [s("book", "Libri anonimi", 3), s("book", "Libro custom casuale liv. 2", 1)] },
      gusciDiShulker(2),
      shulkerBox(1),
      { stacks: [s("amuleto_sazieta", "Amuleto della Sazietà", 1)] },
      {
        stacks: [
          s("key_voter", "Key Voter", 3),
          s("key_booster", "Key Booster", 3),
          s("key_explorer", "Key Explorer", 2),
          s("key_tracker", "Key Tracker", 1),
        ],
      },
      { stacks: [s("backpack", "Zaini /pv 1–3", 3)] },
      { stacks: [s("tag", "Tag chat", 5)], chatTags: 5 },
      cosmeticsFor("rapper"),
    ],
    kit: [
      { stacks: [s("armor", "Set diamante", 1)], setTooltip: diamondSet(2) },
      gusciDiShulker(1),
      {
        stacks: [s("steak", "Bistecche", 32), s("gapple", "Mele d’oro", 10), s("egapple", "Mela d’oro incantata", 1)],
      },
      { stacks: [s("iron", "Ferro", 32), s("gold", "Oro", 12), s("diamond", "Diamanti", 12)] },
      {
        stacks: [
          s("powder_zombie", "Polvere zombie", 6),
          s("powder_skeleton", "Polvere scheletro", 6),
          s("essence_zombie", "Essenza zombie", 3),
          s("essence_skeleton", "Essenza scheletro", 3),
        ],
      },
      {
        stacks: [
          s("key_booster", "Key Booster", 1),
          s("key_explorer", "Key Explorer", 1),
          s("key_tracker", "Key Tracker", 1),
        ],
      },
      { stacks: [s("book", "Libro anonimo", 1), s("wand", "Sellwand 1.25×", 25)] },
      { stacks: [s("money", "Denaro", "+$10k"), s("xp", "Livelli", 6)] },
    ],
    discord: DISCORD_VIP,
  },
  {
    id: "rockstar",
    name: "Rockstar",
    badge: mcBadge("rockstar"),
    badgeW: 204,
    badgeH: 48,
    ribbon: "Più scelto",
    price: "€36,99",
    priceNum: 36.99,
    kitDays: 4,
    blurb: "Il più scelto: kit ogni 4 giorni e Discord VIP.",
    includesNote: "Il kit include anche tutti i kit precedenti.",
    discordRole: MC_DISCORD_ROLE_VIP,
    accent: "#7dd3fc",
    glow: "rgba(125,211,252,0.42)",
    initial: [
      { stacks: [s("money", "Denaro", "$180k"), s("xp", "Livelli", 35)] },
      { stacks: [s("wand", "Sellwand 1.85×", 200)] },
      { stacks: [s("book", "Libri anonimi", 4), s("book", "Libro custom casuale liv. 2", 1)] },
      gusciDiShulker(4),
      shulkerBox(1),
      { stacks: [s("amuleto_vento", "Amuleto del Vento", 1)] },
      {
        stacks: [
          s("key_voter", "Key Voter", 4),
          s("key_booster", "Key Booster", 4),
          s("key_tracker", "Key Tracker", 2),
          s("key_archiver", "Key Archiver", 2),
        ],
      },
      { stacks: [s("backpack", "Zaini /pv 1–4", 4)] },
      { stacks: [s("tag", "Tag chat", 6)], chatTags: 6 },
      cosmeticsFor("rockstar"),
    ],
    kit: [
      { stacks: [s("armor", "Set diamante", 1)], setTooltip: diamondSet(3) },
      gusciDiShulker(1),
      {
        stacks: [s("steak", "Bistecche", 48), s("gapple", "Mele d’oro", 16), s("egapple", "Mela d’oro incantata", 1)],
      },
      { stacks: [s("iron", "Ferro", 48), s("gold", "Oro", 24), s("diamond", "Diamanti", 18)] },
      {
        stacks: [
          s("essence_zombie", "Essenza zombie", 4),
          s("essence_skeleton", "Essenza scheletro", 4),
          s("essence_enderman", "Essenza enderman", 2),
        ],
      },
      {
        stacks: [
          s("key_booster", "Key Booster", 1),
          s("key_tracker", "Key Tracker", 1),
          s("key_archiver", "Key Archiver", 1),
        ],
      },
      { stacks: [s("book", "Libro anonimo", 1), s("wand", "Sellwand 1.45×", 35)] },
      { stacks: [s("money", "Denaro", "+$18k"), s("xp", "Livelli", 10)] },
    ],
    discord: DISCORD_VIP,
  },
  {
    id: "trapper",
    name: "Trapper",
    badge: mcBadge("trapper"),
    badgeW: 188,
    badgeH: 48,
    price: "€46,99",
    priceNum: 46.99,
    kitDays: 5,
    blurb: "Discord VIP+, custom tag e kit ogni 5 giorni.",
    includesNote: "Il kit include anche tutti i kit precedenti.",
    discordRole: MC_DISCORD_ROLE_VIP_PLUS,
    accent: "#a78bfa",
    glow: "rgba(167,139,250,0.45)",
    initial: [
      { stacks: [s("money", "Denaro", "$280k"), s("xp", "Livelli", 45)] },
      { stacks: [s("wand", "Sellwand 2.15×", 350)] },
      { stacks: [s("book", "Libri anonimi", 5), s("book", "Libri custom casuali liv. 2", 2)] },
      gusciDiShulker(4),
      shulkerBox(2),
      { stacks: [s("amuleto_minatore", "Amuleto del Minatore", 1)] },
      {
        stacks: [s("tag", "Voucher custom tag", 1)],
        note: "crea una tag personalizzata in chat dal ticket Custom Tags sul sito Minecraft",
      },
      {
        stacks: [
          s("key_voter", "Key Voter", 5),
          s("key_booster", "Key Booster", 5),
          s("key_archiver", "Key Archiver", 2),
          s("key_vanguard", "Key Vanguard", 2),
        ],
      },
      { stacks: [s("backpack", "Zaini /pv 1–5", 5)] },
      { stacks: [s("tag", "Tag chat default", 8)], chatTags: 8 },
      cosmeticsFor("trapper"),
    ],
    kit: [
      { stacks: [s("armor", "Set diamante", 1)], setTooltip: diamondSet(4) },
      gusciDiShulker(2),
      {
        stacks: [s("steak", "Bistecche", 64), s("gapple", "Mele d’oro", 20), s("egapple", "Mele d’oro incantate", 2)],
      },
      {
        stacks: [
          s("iron", "Ferro", 64),
          s("gold", "Oro", 32),
          s("diamond", "Diamanti", 24),
          s("emerald", "Smeraldi", 12),
        ],
      },
      {
        stacks: [
          s("essence_zombie", "Essenza zombie", 6),
          s("essence_skeleton", "Essenza scheletro", 6),
          s("essence_enderman", "Essenza enderman", 4),
          s("essence_fire", "Essenza infuocata", 2),
          s("membrane_spectral", "Membrana spettrale", 1),
        ],
      },
      {
        stacks: [
          s("key_booster", "Key Booster", 2),
          s("key_archiver", "Key Archiver", 1),
          s("key_vanguard", "Key Vanguard", 1),
        ],
      },
      { stacks: [s("book", "Libri anonimi", 2), s("wand", "Sellwand 1.7×", 45)] },
      { stacks: [s("money", "Denaro", "+$28k"), s("xp", "Livelli", 14)] },
    ],
    discord: DISCORD_VIP_PLUS,
  },
  {
    id: "metalhead",
    name: "Metalhead",
    badge: mcBadge("metalhead"),
    badgeW: 220,
    badgeH: 48,
    ribbon: "Top Pack",
    price: "€58,99",
    priceNum: 58.99,
    kitDays: 6,
    blurb: "Top pack: sellwand infinita, tutti i cosmetici e Discord VIP+.",
    includesNote: "Il kit include anche tutti gli altri 5 kit.",
    discordRole: MC_DISCORD_ROLE_VIP_PLUS,
    accent: "#ef4444",
    glow: "rgba(239,68,68,0.45)",
    initial: [
      { stacks: [s("money", "Denaro", "$420k"), s("xp", "Livelli", 60)] },
      { stacks: [s("wand", "Sellwand 2.5× infinita", "∞")] },
      {
        stacks: [
          s("book", "Libri anonimi", 6),
          s("book", "Libro liv. 2", 1),
          s("book", "Libro liv. 3", 1),
        ],
      },
      gusciDiShulker(6),
      shulkerBox(3),
      { stacks: [s("amuleto_rigenerazione", "Amuleto della Rigenerazione", 1)] },
      {
        stacks: [s("tag", "Voucher custom tags", 2)],
        note: "crea tag personalizzate in chat dal ticket Custom Tags sul sito Minecraft",
      },
      {
        stacks: [
          s("key_voter", "Key Voter", 6),
          s("key_booster", "Key Booster", 6),
          s("key_vanguard", "Key Vanguard", 2),
          s("key_mentor", "Key Mentor", 2),
          s("key_strategist", "Key Strategist", 1),
          s("key", "Key VIP", 1, "Cassa speciale"),
        ],
      },
      { stacks: [s("backpack", "Zaini /pv 1–7", 7)] },
      { stacks: [s("tag", "Tag chat default", 9)], chatTags: 9 },
      cosmeticsFor("metalhead"),
    ],
    kit: [
      { stacks: [s("armor", "Set diamante top", 1)], setTooltip: diamondSet(5) },
      gusciDiShulker(2),
      {
        stacks: [s("steak", "Bistecche", 64), s("gapple", "Mele d’oro", 32), s("egapple", "Mele d’oro incantate", 3)],
      },
      {
        stacks: [
          s("iron", "Ferro", 64),
          s("gold", "Oro", 48),
          s("diamond", "Diamanti", 32),
          s("emerald", "Smeraldi", 24),
        ],
      },
      {
        stacks: [
          s("essence_zombie", "Essenza zombie", 8),
          s("essence_skeleton", "Essenza scheletro", 8),
          s("essence_enderman", "Essenza enderman", 5),
          s("essence_fire", "Essenza infuocata", 4),
          s("membrane_spectral", "Membrana spettrale", 2),
          s("scale_abyss", "Scaglia abissale", 2),
          s("silk_dark", "Filo di seta oscura", 4),
        ],
      },
      {
        stacks: [
          s("key_voter", "Key Voter", 2),
          s("key_booster", "Key Booster", 2),
          s("key_vanguard", "Key Vanguard", 1),
          s("key_mentor", "Key Mentor", 1),
          s("key_strategist", "Key Strategist", 1),
        ],
      },
      { stacks: [s("book", "Libri anonimi", 2), s("book", "Libro liv. 2", 1), s("wand", "Sellwand 2×", 60)] },
      { stacks: [s("money", "Denaro", "+$45k"), s("xp", "Livelli", 20)] },
    ],
    discord: DISCORD_VIP_PLUS,
  },
];

export const MC_KEY_PACKS: McStorePack[] = [
  {
    id: "keys-i",
    name: "Key Pack I",
    price: "€5,99",
    priceNum: 5.99,
    blurb: "14 key: entry per aprire crate.",
    accent: "#62c43a",
    glow: "rgba(98,196,58,0.35)",
    stacks: [
      s("key_voter", "Key Voter", 5),
      s("key_booster", "Key Booster", 3),
      s("key_rookie", "Key Rookie", 3),
      s("key_scout", "Key Scout", 2),
      s("key_explorer", "Key Explorer", 1),
    ],
  },
  {
    id: "keys-ii",
    name: "Key Pack II",
    price: "€10,99",
    priceNum: 10.99,
    blurb: "23 key: mid + un assaggio di Vanguard.",
    accent: "#55ffff",
    glow: "rgba(85,255,255,0.35)",
    stacks: [
      s("key_voter", "Key Voter", 10),
      s("key_booster", "Key Booster", 6),
      s("key_explorer", "Key Explorer", 3),
      s("key_tracker", "Key Tracker", 2),
      s("key_archiver", "Key Archiver", 1),
      s("key_vanguard", "Key Vanguard", 1),
    ],
  },
  {
    id: "keys-iii",
    name: "Key Pack III",
    price: "€18,99",
    priceNum: 18.99,
    blurb: "32 key: Archiver, Vanguard, Mentor e Strategist.",
    accent: "#ffd83d",
    glow: "rgba(255,216,61,0.4)",
    stacks: [
      s("key_voter", "Key Voter", 15),
      s("key_booster", "Key Booster", 10),
      s("key_archiver", "Key Archiver", 3),
      s("key_vanguard", "Key Vanguard", 2),
      s("key_mentor", "Key Mentor", 1),
      s("key_strategist", "Key Strategist", 1),
    ],
  },
  {
    id: "keys-iv",
    name: "Key Pack IV",
    price: "€27,99",
    priceNum: 27.99,
    blurb: "47 key MEGA: da Rookie a Strategist.",
    note: "MEGA",
    accent: "#a78bfa",
    glow: "rgba(167,139,250,0.42)",
    stacks: [
      s("key_voter", "Key Voter", 15),
      s("key_booster", "Key Booster", 10),
      s("key_rookie", "Key Rookie", 3),
      s("key_scout", "Key Scout", 3),
      s("key_explorer", "Key Explorer", 3),
      s("key_tracker", "Key Tracker", 3),
      s("key_archiver", "Key Archiver", 3),
      s("key_vanguard", "Key Vanguard", 3),
      s("key_mentor", "Key Mentor", 2),
      s("key_strategist", "Key Strategist", 2),
    ],
  },
];

export const MC_SPAWNER_PACKS: McStorePack[] = [
  {
    id: "spawner-farm",
    name: "Spawner Pack Farm",
    price: "€6,99",
    priceNum: 6.99,
    blurb: "Animali da farm + SellWand 1.5×.",
    accent: "#62c43a",
    glow: "rgba(98,196,58,0.35)",
    stacks: [
      s("egg_cow", "Spawner mucca", 2),
      s("egg_sheep", "Spawner pecora", 2),
      s("egg_chicken", "Spawner pollo", 2),
      s("wand", "SellWand 1.5×", 100),
    ],
    note: "Stackabili fino a 5/5 · raccoglibili solo con Silk Touch",
  },
  {
    id: "spawner-ostili",
    name: "Spawner Pack Ostili",
    price: "€13,99",
    priceNum: 13.99,
    blurb: "Mob hostili + SellWand 1.75×.",
    accent: "#ff4a4a",
    glow: "rgba(255,74,74,0.38)",
    stacks: [
      s("egg_zombie", "Spawner zombie", 2),
      s("egg_skeleton", "Spawner scheletro", 2),
      s("egg_creeper", "Spawner creeper", 2),
      s("egg_blaze", "Spawner blaze", 2),
      s("wand", "SellWand 1.75×", 100),
    ],
    note: "Stackabili fino a 5/5 · raccoglibili solo con Silk Touch",
  },
  {
    id: "spawner-endgame",
    name: "Spawner Pack Endgame",
    price: "€23,99",
    priceNum: 23.99,
    blurb: "Mob endgame + SellWand 2.0×.",
    accent: "#ffd83d",
    glow: "rgba(255,216,61,0.4)",
    stacks: [
      s("egg_golem", "Spawner iron golem", 3),
      s("egg_silverfish", "Spawner silverfish", 3, "Droppano anche carbone"),
      s("egg_magma", "Spawner magma cube", 2),
      s("egg_piglin", "Spawner piglin", 1),
      s("wand", "SellWand 2.0×", 150),
    ],
    note: "Stackabili fino a 5/5 · raccoglibili solo con Silk Touch",
  },
];

export const MC_GIFTCARDS: McStorePack[] = [10, 15, 25, 35, 50, 75].map((n) => ({
  id: `gift-${n}`,
  name: `Giftcard €${n}`,
  price: formatMcEuro(n),
  priceNum: n,
  blurb: `Credito store da ${formatMcEuro(n)}.`,
  accent: "#ffd83d",
  glow: "rgba(255,216,61,0.35)",
  stacks: [s("giftcard", `Giftcard €${n}`, 1)],
}));

/** Singolo amuleto (descrivibile in tab Amuleti). */
export type McAmulet = {
  id: string;
  name: string;
  icon: McIcon;
  effect: string;
};

export const MC_AMULETS: McAmulet[] = [
  {
    id: "sazieta",
    name: "Amuleto della Sazietà",
    icon: "amuleto_sazieta",
    effect: "Fame infinita mentre lo tieni in mano o off-hand.",
  },
  {
    id: "rigenerazione",
    name: "Amuleto della Rigenerazione",
    icon: "amuleto_rigenerazione",
    effect: "Rigenerazione I passiva + tasto destro cura +4 cuori (ricarica 45s).",
  },
  {
    id: "vento",
    name: "Amuleto del Vento",
    icon: "amuleto_vento",
    effect: "Speed II e Salto I passivi + tasto destro scatto aereo in avanti (ricarica 15s).",
  },
  {
    id: "minatore",
    name: "Amuleto del Minatore",
    icon: "amuleto_minatore",
    effect: "Haste II e Night Vision passivi.",
  },
  {
    id: "titano",
    name: "Amuleto del Titano",
    icon: "amuleto_titano",
    effect: "Resistance I e Fire Resistance passivi + tasto destro +4 cuori d’assorbimento per 15s (ricarica 60s).",
  },
];

/** Pacchetto completo amuleti. */
export const MC_AMULET_PACK: McStorePack = {
  id: "amuleti-completo",
  name: "Pacchetto Completo Amuleti",
  price: "€14,99",
  priceNum: 14.99,
  blurb: "Tutti e 5 gli amuleti custom + $50k e 10 livelli EXP.",
  accent: "#62c43a",
  glow: "rgba(98,196,58,0.4)",
  stacks: [
    s("amuleto_sazieta", "Amuleto della Sazietà", 1),
    s("amuleto_rigenerazione", "Amuleto della Rigenerazione", 1),
    s("amuleto_vento", "Amuleto del Vento", 1),
    s("amuleto_minatore", "Amuleto del Minatore", 1),
    s("amuleto_titano", "Amuleto del Titano", 1),
    s("money", "Denaro", "$50k"),
    s("xp", "Livelli", 10),
  ],
  note: "Include tutti gli amuleti del server",
};

/** Bundle Key VIP (cassa speciale). */
export const MC_KEY_VIP_PACKS: McStorePack[] = [
  {
    id: "keyvip-1",
    name: "1 Key VIP",
    price: "€23,99",
    priceNum: 23.99,
    blurb: "Una cassa speciale Key VIP.",
    accent: "#ffd83d",
    glow: "rgba(255,216,61,0.42)",
    stacks: [s("key", "Key VIP", 1, "Cassa speciale")],
  },
  {
    id: "keyvip-3",
    name: "3 Key VIP",
    price: "€60,99",
    priceNum: 60.99,
    blurb: "Tre aperture della cassa speciale.",
    accent: "#ff9f43",
    glow: "rgba(255,159,67,0.42)",
    stacks: [s("key", "Key VIP", 3, "Cassa speciale")],
  },
  {
    id: "keyvip-5",
    name: "5 Key VIP",
    price: "€95,99",
    priceNum: 95.99,
    blurb: "Cinque aperture della cassa speciale.",
    accent: "#ef4444",
    glow: "rgba(239,68,68,0.45)",
    stacks: [s("key", "Key VIP", 5, "Cassa speciale")],
  },
];

/**
 * Drop Key VIP (pesi su 1000 = 100,0%).
 * Extra (12,5% residuo): Libri anonimi 5,5% · SellWand 2× 4% · Collezione Virtuoso 3%.
 * Solo tabella informativa in store.
 */
export type McKeyVipDrop = {
  id: string;
  label: string;
  /** Peso su 1000. */
  weight: number;
  /** Percentuale ufficiale mostrata (una decimale). */
  chanceLabel: string;
  icon: McIcon;
  rarity: "common" | "uncommon" | "rare" | "epic" | "legendary";
  note?: string;
};

export const MC_KEY_VIP_DROPS: McKeyVipDrop[] = [
  { id: "jazzista", label: "Voucher Jazzista", weight: 300, chanceLabel: "30%", icon: "tag", rarity: "common" },
  { id: "popstar", label: "Voucher Popstar", weight: 220, chanceLabel: "22%", icon: "tag", rarity: "common" },
  { id: "rapper", label: "Voucher Rapper", weight: 140, chanceLabel: "14%", icon: "tag", rarity: "uncommon" },
  { id: "rockstar", label: "Voucher Rockstar", weight: 80, chanceLabel: "8%", icon: "tag", rarity: "uncommon" },
  { id: "custom-tag", label: "Voucher Custom Tag", weight: 80, chanceLabel: "8%", icon: "tag", rarity: "uncommon" },
  { id: "libri", label: "Libri Anonimi", weight: 55, chanceLabel: "5,5%", icon: "book", rarity: "uncommon", note: "Premio extra" },
  { id: "trapper", label: "Voucher Trapper", weight: 40, chanceLabel: "4%", icon: "tag", rarity: "rare" },
  { id: "sellwand", label: "SellWand 2×", weight: 40, chanceLabel: "4%", icon: "wand", rarity: "rare", note: "Premio extra" },
  { id: "virtuoso", label: "Collezione Virtuoso", weight: 30, chanceLabel: "3%", icon: "armor", rarity: "epic", note: "Premio extra" },
  { id: "metalhead", label: "Voucher Metalhead", weight: 15, chanceLabel: "1,5%", icon: "tag", rarity: "legendary" },
];

export const MC_KEY_VIP_NOTE =
  "Se possiedi già il grado vinto, puoi vendere il voucher in asta (/ah) oppure convertirlo con Shift + tasto destro in $50.000, 3 Libri Anonimi e 1 Mentor Key.";

function armorPieces(
  material: "Diamante" | "Netherite",
  enchantsArmor: string[],
  enchantsBoots: string[],
): McSetPiece[] {
  return [
    piece("helmet", `Elmo di ${material.toLowerCase()}`, enchantsArmor),
    piece("chestplate", `Corazza di ${material.toLowerCase()}`, enchantsArmor),
    piece("leggings", `Gambali di ${material.toLowerCase()}`, enchantsArmor),
    piece("boots", `Stivali di ${material.toLowerCase()}`, enchantsBoots),
  ];
}

/** Collezioni armatura + armi esclusive. */
export const MC_COLLECTIONS: McCollection[] = [
  {
    id: "virtuoso",
    name: "Collezione del Virtuoso",
    price: "€12,99",
    priceNum: 12.99,
    blurb: "Set diamante indistruttibile + Lama Armonica.",
    accent: "#7dd3fc",
    glow: "rgba(125,211,252,0.42)",
    armor: {
      material: "Diamante",
      pieces: armorPieces(
        "Diamante",
        ["Protezione IV", "Indistruttibilità IV"],
        ["Protezione IV", "Indistruttibilità IV", "Caduta morbida IV"],
      ),
      setBonus: [
        "+3 cuori extra",
        "Speed I · Haste I",
        "−20% danni dai Boss (−5% a pezzo)",
        "+40% danno ai Boss (+10% a pezzo)",
      ],
    },
    weapons: [
      {
        name: "Lama Armonica",
        icon: "sword",
        kind: "Spada di diamante indistruttibile",
        enchants: ["Affilatezza V", "Bottino III"],
        held: ["Speed I in mano"],
        bossDamage: "+25% danni ai Boss",
        skills: [
          { trigger: "Tasto destro", effect: "Onda Sonora (34 cuori di danno)" },
          { trigger: "Shift + destro", effect: "Melodia Curativa (Rigenerazione II per 6s)" },
        ],
      },
    ],
  },
  {
    id: "eclissi",
    name: "Collezione Eclissi Elettrica",
    price: "€21,99",
    priceNum: 21.99,
    blurb: "Set netherite indistruttibile + Spada Scossa Astrale.",
    accent: "#a78bfa",
    glow: "rgba(167,139,250,0.45)",
    armor: {
      material: "Netherite",
      pieces: armorPieces(
        "Netherite",
        ["Protezione V", "Indistruttibilità V"],
        ["Protezione V", "Indistruttibilità V", "Caduta morbida IV"],
      ),
      setBonus: [
        "+5 cuori extra",
        "Resistance I · Speed II · Night Vision",
        "−32% danni dai Boss (−8% a pezzo)",
        "+48% danno ai Boss (+12% a pezzo)",
      ],
    },
    weapons: [
      {
        name: "Spada Scossa Astrale",
        icon: "sword",
        kind: "Spada di netherite indistruttibile",
        enchants: ["Affilatezza VI", "Aspetto di fuoco II", "Indistruttibilità V"],
        held: ["Speed II in mano", "Night Vision in mano"],
        bossDamage: "+45% danni ai Boss",
        skills: [
          { trigger: "Tasto destro", effect: "Ondata Glaciale (50 danno)" },
          {
            trigger: "Shift + destro",
            effect: "Scatto Volt (balzo con esplosione + Forza II per 10s)",
          },
        ],
      },
    ],
  },
  {
    id: "sinfonia",
    name: "Collezione Sinfonia Infernale",
    price: "€34,99",
    priceNum: 34.99,
    blurb: "Set netherite top + Lama Requiem Supremo e Ascia Accordo Sismico.",
    accent: "#ef4444",
    glow: "rgba(239,68,68,0.48)",
    armor: {
      material: "Netherite",
      pieces: [
        piece("helmet", "Elmo di netherite", ["Protezione V", "Spine III", "Indistruttibilità V"]),
        piece("chestplate", "Corazza di netherite", [
          "Protezione V",
          "Spine III",
          "Indistruttibilità V",
        ]),
        piece("leggings", "Gambali di netherite", ["Protezione V", "Indistruttibilità V"]),
        piece("boots", "Stivali di netherite", [
          "Protezione V",
          "Indistruttibilità V",
          "Caduta morbida IV",
        ]),
      ],
      setBonus: [
        "+7 cuori extra",
        "Resistance I · Forza I · Rigenerazione I · Fire Resistance",
        "−44% danni dai Boss (−11% a pezzo)",
        "+60% danno ai Boss (+15% a pezzo)",
      ],
    },
    weapons: [
      {
        name: "Lama Requiem Supremo",
        icon: "sword",
        kind: "Spada di netherite indistruttibile",
        enchants: ["Affilatezza VI", "Bottino IV", "Indistruttibilità V"],
        held: ["Speed II in mano", "Forza I in mano"],
        bossDamage: "+70% danni ai Boss",
        skills: [
          { trigger: "Tasto destro", effect: "Esplosioni Metal (68 danno)" },
          {
            trigger: "Shift + destro",
            effect: "Evoca 2 Piglin Bruti alleati + Forza II e Rigenerazione II",
          },
        ],
      },
      {
        name: "Ascia Accordo Sismico",
        icon: "axe",
        kind: "Ascia di netherite indistruttibile",
        enchants: ["Affilatezza VI", "Efficienza V", "Indistruttibilità V"],
        held: ["Haste II in mano", "Fire Resistance in mano"],
        bossDamage: "+70% danni ai Boss",
        skills: [
          { trigger: "Tasto destro", effect: "Onda Sismica (68 danno)" },
          {
            trigger: "Shift + destro",
            effect: "Contromossa Pioggia Tossica + Forza II per 10s",
          },
        ],
      },
    ],
  },
];

export const MC_BATTLEPASS = {
  id: "battlepass",
  name: "Battlepass Premium",
  price: "€3,99",
  priceNum: 3.99,
  blurb: "Passa al binario premium del battlepass di stagione.",
};

const MC_RANK_ORDER: McRankId[] = ["jazzista", "popstar", "rapper", "rockstar", "trapper", "metalhead"];

/** Prezzo upgrade (solo la differenza) da un rank inferiore a uno superiore. */
export function mcUpgradePrice(from: McRankId, to: McRankId): number | null {
  const fromRank = MC_RANKS.find((r) => r.id === from);
  const toRank = MC_RANKS.find((r) => r.id === to);
  if (!fromRank || !toRank) return null;
  if (MC_RANK_ORDER.indexOf(to) <= MC_RANK_ORDER.indexOf(from)) return null;
  const diff = Math.round((toRank.priceNum - fromRank.priceNum) * 100) / 100;
  return diff > 0 ? diff : null;
}

export type McUpgradePath = {
  from: McRank;
  to: McRank;
  priceNum: number;
  price: string;
};

/** Percorsi upgrade adiacenti (meno rumore con 6 rank). */
export function mcAllUpgradePaths(): McUpgradePath[] {
  const out: McUpgradePath[] = [];
  for (let i = 0; i < MC_RANK_ORDER.length - 1; i++) {
    const fromId = MC_RANK_ORDER[i];
    const toId = MC_RANK_ORDER[i + 1];
    const priceNum = mcUpgradePrice(fromId, toId);
    const from = MC_RANKS.find((r) => r.id === fromId);
    const to = MC_RANKS.find((r) => r.id === toId);
    if (priceNum == null || !from || !to) continue;
    out.push({ from, to, priceNum, price: formatMcEuro(priceNum) });
  }
  return out;
}

/** Upgrade verso un rank specifico (da tutti i rank inferiori). */
export function mcUpgradesTo(to: McRankId): McUpgradePath[] {
  const out: McUpgradePath[] = [];
  const toIdx = MC_RANK_ORDER.indexOf(to);
  if (toIdx <= 0) return out;
  for (let i = 0; i < toIdx; i++) {
    const fromId = MC_RANK_ORDER[i];
    const priceNum = mcUpgradePrice(fromId, to);
    const from = MC_RANKS.find((r) => r.id === fromId);
    const toRank = MC_RANKS.find((r) => r.id === to);
    if (priceNum == null || !from || !toRank) continue;
    out.push({ from, to: toRank, priceNum, price: formatMcEuro(priceNum) });
  }
  return out;
}

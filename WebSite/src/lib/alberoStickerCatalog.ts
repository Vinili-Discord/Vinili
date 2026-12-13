export type AlberoStickerCategory =
  | "alberi"
  | "pacchi"
  | "neve"
  | "stelle"
  | "dolci"
  | "animali"
  | "casa"
  | "babbo"
  | "musica"
  | "natura";

export type AlberoStickerDef = {
  id: string;
  label: string;
  category: AlberoStickerCategory;
  glyph: string;
};

export const ALBERO_STICKER_CATEGORIES: { id: AlberoStickerCategory; label: string }[] = [
  { id: "alberi", label: "Pini" },
  { id: "pacchi", label: "Pacchi" },
  { id: "neve", label: "Neve" },
  { id: "stelle", label: "Cielo" },
  { id: "dolci", label: "Dolci" },
  { id: "animali", label: "Animali" },
  { id: "casa", label: "Casa" },
  { id: "babbo", label: "Personaggi" },
  { id: "musica", label: "Musica" },
  { id: "natura", label: "Natura" },
];

/** Id stabili per API; etichette nostre, non copiate da altri alberi. */
export const ALBERO_STICKERS: AlberoStickerDef[] = [
  { id: "abete-classico", label: "Pino", category: "alberi", glyph: "🎄" },
  { id: "abete-innevato", label: "Pino sotto la neve", category: "alberi", glyph: "🌲" },
  { id: "abete-luci", label: "Pino a luci", category: "alberi", glyph: "✨🎄" },
  { id: "abete-rosa", label: "Pino rosa", category: "alberi", glyph: "💗🎄" },
  { id: "abete-biscotto", label: "Pino di frolla", category: "alberi", glyph: "🍪🎄" },
  { id: "ghirlanda-agrifoglio", label: "Corona agrifoglio", category: "alberi", glyph: "🎀" },
  { id: "ghirlanda-stellata", label: "Corona stellata", category: "alberi", glyph: "⭐🎀" },
  { id: "ramo-pino", label: "Ramo", category: "alberi", glyph: "🌿" },
  { id: "vischio", label: "Vischio", category: "alberi", glyph: "🍀" },
  { id: "luci-natalizie", label: "Catena di luci", category: "alberi", glyph: "💡" },

  { id: "pacco-rosso", label: "Scatola rossa", category: "pacchi", glyph: "🎁" },
  { id: "pacco-kraft", label: "Scatola carta", category: "pacchi", glyph: "📦" },
  { id: "regalo-innevato", label: "Scatola innevata", category: "pacchi", glyph: "❄️🎁" },
  { id: "pila-regali", label: "Torre di scatole", category: "pacchi", glyph: "🎁🎁" },
  { id: "borsa-regali", label: "Borsa", category: "pacchi", glyph: "🛍️" },
  { id: "pallina-righe", label: "Pallina a righe", category: "pacchi", glyph: "🔴" },
  { id: "pallina-ghiaccio", label: "Pallina ghiaccio", category: "pacchi", glyph: "🔵" },
  { id: "pallina-stellata", label: "Pallina stelle", category: "pacchi", glyph: "🟣" },
  { id: "calza-natale", label: "Calza", category: "pacchi", glyph: "🧦" },
  { id: "calza-righe", label: "Calza a righe", category: "pacchi", glyph: "🧶" },
  { id: "fiocco-raso", label: "Nastro", category: "pacchi", glyph: "🎀" },
  { id: "festoni", label: "Festoni", category: "pacchi", glyph: "🎊" },

  { id: "fiocco-neve", label: "Cristallo sei punte", category: "neve", glyph: "❄️" },
  { id: "fiocco-dorato", label: "Cristallo oro", category: "neve", glyph: "✨❄️" },
  { id: "fiocco-rosa", label: "Cristallo rosa", category: "neve", glyph: "🌸❄️" },
  { id: "cristallo-ghiaccio", label: "Ghiaccio", category: "neve", glyph: "💎" },
  { id: "pupazzo-classico", label: "Pupazzo", category: "neve", glyph: "⛄" },
  { id: "pupazzo-berretto", label: "Pupazzo col cappello", category: "neve", glyph: "🧣⛄" },
  { id: "pupazzo-blu", label: "Pupazzo blu", category: "neve", glyph: "🥶⛄" },
  { id: "palla-vetro", label: "Sfera di vetro", category: "neve", glyph: "🔮" },
  { id: "pattini", label: "Pattini", category: "neve", glyph: "⛸️" },
  { id: "slitta-neve", label: "Slitta", category: "neve", glyph: "🛷" },

  { id: "stella-cometa", label: "Cometa", category: "stelle", glyph: "☄️" },
  { id: "stella-dorata", label: "Stella", category: "stelle", glyph: "⭐" },
  { id: "stella-ghiaccio", label: "Stella ghiaccio", category: "stelle", glyph: "🌟" },
  { id: "scintilla-rossa", label: "Scintilla", category: "stelle", glyph: "🎇" },
  { id: "cielo-stelle", label: "Cielo stellato", category: "stelle", glyph: "🌌" },
  { id: "luna-vigilia", label: "Luna", category: "stelle", glyph: "🌙" },
  { id: "notte-stellata", label: "Notte", category: "stelle", glyph: "🌃" },
  { id: "aureola", label: "Aureola", category: "stelle", glyph: "😇" },
  { id: "angelo-natale", label: "Angelo", category: "stelle", glyph: "👼" },
  { id: "fuochi-festa", label: "Fuochi", category: "stelle", glyph: "🎆" },

  { id: "bastoncino-zucchero", label: "Bastoncino", category: "dolci", glyph: "🍬" },
  { id: "bastoncino-vischio", label: "Lecca lecca", category: "dolci", glyph: "🍭" },
  { id: "omino-zenzero", label: "Omino di spezie", category: "dolci", glyph: "🍪" },
  { id: "omino-papillon", label: "Omino col papillon", category: "dolci", glyph: "🤵🍪" },
  { id: "biscotto-stella", label: "Biscotto stella", category: "dolci", glyph: "⭐🍪" },
  { id: "caramella-menta", label: "Caramella", category: "dolci", glyph: "🍬" },
  { id: "cioccolata-calda", label: "Cioccolata", category: "dolci", glyph: "☕" },
  { id: "tazza-marshmallow", label: "Tazza marshmallow", category: "dolci", glyph: "🍫☕" },
  { id: "panettone", label: "Panettone", category: "dolci", glyph: "🍰" },
  { id: "casetta-zenzero", label: "Casetta di spezie", category: "dolci", glyph: "🏠🍪" },

  { id: "renna-naso", label: "Renna", category: "animali", glyph: "🦌" },
  { id: "renna-dorata", label: "Renna oro", category: "animali", glyph: "✨🦌" },
  { id: "volpe-sciarpa", label: "Volpe", category: "animali", glyph: "🦊" },
  { id: "orso-polare", label: "Orso", category: "animali", glyph: "🐻‍❄️" },
  { id: "pinguino", label: "Pinguino", category: "animali", glyph: "🐧" },
  { id: "gufo-inverno", label: "Gufo", category: "animali", glyph: "🦉" },
  { id: "pettirosso", label: "Pettirosso", category: "animali", glyph: "🐦" },
  { id: "gatto-natale", label: "Gatto", category: "animali", glyph: "🐱" },
  { id: "cane-cappello", label: "Cane", category: "animali", glyph: "🐶" },
  { id: "coniglio-nevi", label: "Coniglio", category: "animali", glyph: "🐰" },

  { id: "casetta-innevata", label: "Casetta", category: "casa", glyph: "🏡" },
  { id: "chalet-bosco", label: "Chalet", category: "casa", glyph: "🏔️" },
  { id: "camino-acceso", label: "Camino", category: "casa", glyph: "🔥" },
  { id: "candela-rossa", label: "Candela", category: "casa", glyph: "🕯️" },
  { id: "candela-inverno", label: "Candela blu", category: "casa", glyph: "🪔" },
  { id: "lanterna", label: "Lanterna", category: "casa", glyph: "🏮" },
  { id: "finestra-luce", label: "Finestra", category: "casa", glyph: "🪟" },
  { id: "maglione", label: "Maglione", category: "casa", glyph: "🧥" },
  { id: "guanti-lana", label: "Guanti", category: "casa", glyph: "🧤" },
  { id: "sciarpa-vigilia", label: "Sciarpa", category: "casa", glyph: "🧣" },

  { id: "babbo-natale", label: "Babbo", category: "babbo", glyph: "🎅" },
  { id: "babbo-verde", label: "Babbo verde", category: "babbo", glyph: "🎄🎅" },
  { id: "cappello-babbo", label: "Cappello rosso", category: "babbo", glyph: "🎩" },
  { id: "berretto-elfo", label: "Berretto elfo", category: "babbo", glyph: "🪖" },
  { id: "elfo", label: "Elfo", category: "babbo", glyph: "🧝" },
  { id: "gnomo-innevato", label: "Gnomo", category: "babbo", glyph: "🧙" },
  { id: "gnomo-bosco", label: "Gnomo del bosco", category: "babbo", glyph: "🧚" },
  { id: "sacco-regali", label: "Sacco", category: "babbo", glyph: "🎒" },
  { id: "lettera-babbo", label: "Lettera", category: "babbo", glyph: "✉️" },
  { id: "schiaccianoci", label: "Schiaccianoci", category: "babbo", glyph: "🥜" },

  { id: "campana-dorata", label: "Campana", category: "musica", glyph: "🔔" },
  { id: "campana-ghiaccio", label: "Campana ghiaccio", category: "musica", glyph: "❄️🔔" },
  { id: "campanelle", label: "Campanelle", category: "musica", glyph: "🔔🔔" },
  { id: "tamburo-rosso", label: "Tamburo", category: "musica", glyph: "🥁" },
  { id: "spartito", label: "Spartito", category: "musica", glyph: "🎼" },
  { id: "note-oro", label: "Note", category: "musica", glyph: "🎵" },
  { id: "trombetta", label: "Tromba", category: "musica", glyph: "📯" },
  { id: "vinile-natale", label: "Vinile", category: "musica", glyph: "💿" },
  { id: "cuffie-regalo", label: "Cuffie", category: "musica", glyph: "🎧" },

  { id: "agrifoglio-rosso", label: "Agrifoglio", category: "natura", glyph: "🍒" },
  { id: "vischio-verde", label: "Ramo vischio", category: "natura", glyph: "🌿" },
  { id: "pigne-dorate", label: "Pigna", category: "natura", glyph: "🌰" },
  { id: "bacche-rosse", label: "Bacche", category: "natura", glyph: "🔴🍃" },
  { id: "stella-natale-fiore", label: "Poinsettia", category: "natura", glyph: "🌺" },
  { id: "bosco-innevato", label: "Bosco", category: "natura", glyph: "🌲❄️" },
  { id: "villaggio", label: "Villaggio", category: "natura", glyph: "🏘️" },
  { id: "montagne", label: "Montagne", category: "natura", glyph: "⛰️" },
  { id: "strada-neve", label: "Strada", category: "natura", glyph: "🛤️" },
  { id: "trenino", label: "Trenino", category: "natura", glyph: "🚂" },
];

export const ALBERO_STICKER_IDS = new Set(ALBERO_STICKERS.map((s) => s.id));

const BY_ID = new Map(ALBERO_STICKERS.map((s) => [s.id, s]));

export function getAlberoSticker(id: string): AlberoStickerDef | null {
  return BY_ID.get(String(id || "").trim()) || null;
}

export function filterAlberoStickers(query: string, category: AlberoStickerCategory | "" = ""): AlberoStickerDef[] {
  const q = String(query || "")
    .trim()
    .toLowerCase();
  return ALBERO_STICKERS.filter((s) => {
    if (category && s.category !== category) return false;
    if (!q) return true;
    return s.label.toLowerCase().includes(q) || s.id.includes(q);
  });
}

export function alberoStickersGrouped(query: string): { id: AlberoStickerCategory; label: string; items: AlberoStickerDef[] }[] {
  const q = String(query || "")
    .trim()
    .toLowerCase();
  return ALBERO_STICKER_CATEGORIES.map((cat) => ({
    ...cat,
    items: ALBERO_STICKERS.filter((s) => {
      if (s.category !== cat.id) return false;
      if (!q) return true;
      return s.label.toLowerCase().includes(q) || s.id.includes(q);
    }),
  })).filter((g) => g.items.length > 0);
}

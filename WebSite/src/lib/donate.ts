import type { Perk } from "./perks";

// Donazioni. Il perk "Ripristina il counting" del VIP+ è nascosto
// anche sul sito attuale (countingRestoreOff1), quindi qui non c'è.

export const PAYPAL = "https://paypal.me/vinilishop";
const P = "[[Personalizza|/personalizza/]]";
const S = "[[Sponsor|/sponsor/]]";

const VIP_DISCOUNT: Perk = {
  text: `**−25%** su donazioni e ${S} a tempo determinato`,
  isNew: true,
};

const VIP_PLUS_DISCOUNT: Perk = {
  text: `**−35%** su donazioni e ${S} a tempo determinato`,
  isNew: true,
};

export type Tier = { id: string; role: string; cup: string; amount: number; from?: boolean; badge?: string; cta: string; size: number; perks: Perk[] };

export const TIERS: Tier[] = [
  {
    id: "donator",
    role: "Donator",
    cup: "Un singolo",
    amount: 2.5,
    badge: "Il più economico",
    cta: "Offri un singolo",
    size: 0.78,
    perks: [
      { text: "Allegare link e immagini in chat" },
      { text: "Usare le soundboard di altri server" },
      { text: "Mandare sticker ed emoji di altri server" },
      { text: "Bypass dei requisiti nei giveaway" },
      { text: "Cambiare il tuo nickname" },
      { text: `Sblocchi i colori **PLUS** in ${P}`, isNew: true },
      { text: "Sblocchi i comandi +quote e +repost" },
      { text: "**X4** EXP boost" },
    ],
  },
  {
    id: "vip",
    role: "VIP",
    cup: "Un EP",
    amount: 7.5,
    badge: "Il più scelto",
    cta: "Offri un EP",
    size: 0.92,
    perks: [
      { text: "Tutti i perks del **Donator**" },
      { text: "Aggiungere reazioni ai messaggi in chat" },
      { text: "Attesa fra un comando e l’altro da 30 a **15 secondi**", isNew: true },
      { text: `Una vocale privata per te e i tuoi amici tramite ${P}`, isNew: true },
      { text: `Reazioni automatiche quando ti @menzionano (max. 3) tramite ${P}`, isNew: true },
      { text: `Un ruolo personalizzato con colore **sfumato** tramite ${P}`, isNew: true },
      { text: "Spoiler e anticipazione di eventi e nuove feature", isNew: true },
      { text: "**X5** EXP boost" },
      VIP_DISCOUNT,
    ],
  },
  {
    id: "vipplus",
    role: "VIP+",
    cup: "L'LP intero",
    amount: 12.5,
    badge: "Novità",
    cta: "Offri l'LP",
    size: 1,
    perks: [
      { text: "Tutti i perks del **VIP**" },
      { text: "Attesa fra un comando e l’altro da 30 a **1 secondo**", isNew: true },
      { text: "Uno sfondo a tua scelta per la card di +rank, da cambiare quando vuoi dal sito", isNew: true },
      { text: `Un secondo ruolo personalizzato con colore **sfumato** tramite ${P}`, isNew: true },
      { text: `Reazioni automatiche quando ti @menzionano (max. 5) tramite ${P}`, isNew: true },
      { text: "Accesso anticipato a nuove funzioni sul sito", isNew: true },
      { text: "**X6** EXP boost", isNew: true },
      VIP_PLUS_DISCOUNT,
    ],
  },
];

export const WHERE = [
  { title: "La VPS", text: "Il computer che tiene accesi il sito e i bot, giorno e notte." },
  { title: "Bot & database", text: "Il lavoro sui bot e le copie di sicurezza di tutto quello che ricordano." },
  { title: "Eventi & giveaway", text: "I premi degli eventi, i giveaway e le serate della community." },
];

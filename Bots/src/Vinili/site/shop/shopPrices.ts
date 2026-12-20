/**
 * Listino lato bot, per controllare che l'importo chiesto dal sito sia giusto
 * prima di confermare un pagamento in automatico.
 * DA TENERE ALLINEATO con WebSite/src/lib/donate.ts, lib/sponsor.ts e lib/promo.ts.
 * Se non torna, l'ordine non si rompe: lo conferma lo staff a mano.
 */

const DONATION_EUR: Record<string, number> = { donator: 2.5, vip: 7.5, vipPlus: 12.5 };

const DURATIONS: Record<string, Record<string, number>> = {
  channel: { "7": 5, "14": 10, "30": 15, perm: 40 },
  blog: { "7": 2.5, "14": 5, "30": 7.5, perm: 20 },
  website: { "7": 5, "14": 10, "30": 15, perm: 50 },
};
const EVENT_PACKS: Record<string, number> = { "1": 2.5, "3": 5, "5": 7.5, season: 35 };
const EXTRA_EVERYONE = 2;
const USER_PING_TEMP = 3;
const USER_PING_PERM = 10;

/** Copia di WebSite/src/lib/promo.ts (PROMOS). */
const PROMOS = [
  { percent: 25, start: "2026-11-16T12:00:00+01:00", ends: "2026-11-27T00:00:00+01:00" },
  { percent: 50, start: "2026-11-27T00:00:00+01:00", ends: "2026-12-04T12:00:00+01:00" },
];

function promoPercentAt(ms = Date.now()) {
  const p = PROMOS.find((x) => ms >= Date.parse(x.start) && ms < Date.parse(x.ends));
  return p ? p.percent : 0;
}

/** Stessa regola del sito: vince lo sconto più alto; lo sconto VIP non vale sulle cose permanenti. */
function linePrice(n: number, promoPct: number, supporterPct: number, permanent: boolean) {
  const pct = Math.max(promoPct, permanent ? 0 : supporterPct);
  if (pct <= 0) return n;
  return Math.round(n * (100 - pct)) / 100;
}

type Lines = { price: number; permanent: boolean }[];

function sponsorLines(sp?): Lines | null {
  if (!sp?.product) return null;
  const lines: Lines = [];
  let allowPings = false;
  let permMain = false;
  if (sp.product === "events") {
    const key = sp.eventsCount == null ? "season" : String(sp.eventsCount);
    const p = EVENT_PACKS[key];
    if (p == null) return null;
    lines.push({ price: p, permanent: false });
    /* i passaggi non hanno ping da comprare */
    allowPings = false;
  } else {
    const table = DURATIONS[sp.product];
    if (!table) return null;
    const key = sp.durationDays == null ? "perm" : String(sp.durationDays);
    const p = table[key];
    if (p == null) return null;
    permMain = key === "perm";
    lines.push({ price: p, permanent: permMain });
    allowPings = sp.product === "channel" || sp.product === "blog";
  }
  const extra = Math.max(0, Math.round(Number(sp.extraEveryone) || 0));
  if (extra > 0) {
    if (!allowPings) return null;
    lines.push({ price: EXTRA_EVERYONE * extra, permanent: false });
  }
  if (sp.newUserPing) {
    if (!allowPings) return null;
    const perm = (sp.product === "channel" || sp.product === "blog") && permMain;
    lines.push({ price: perm ? USER_PING_PERM : USER_PING_TEMP, permanent: perm });
  }
  return lines;
}

/** Prezzo giusto per questo ordine e questo utente (null = non lo so calcolare). */
function expectedPrice(
  order: { kind: string; tier?: string | null; sponsor?: any; giftCreditEur?: number | null },
  supporterPct: number,
  ms = Date.now(),
) {
  const promo = promoPercentAt(ms);
  let lines: Lines | null = null;
  if (order.kind === "donazione") {
    const base = DONATION_EUR[String(order.tier || "")];
    lines = base == null ? null : [{ price: base, permanent: false }];
  } else if (order.kind === "giftcard" || order.kind === "mc_pack") {
    const { mcPackPrice } = require("./mcGiftcards") as typeof import("./mcGiftcards");
    const base = mcPackPrice(order.tier);
    /* giftcard / pack MC: niente sconto VIP/promo sul listino store */
    lines = base == null ? null : [{ price: base, permanent: true }];
  } else {
    lines = sponsorLines(order.sponsor);
  }
  if (!lines) return null;
  const total = lines.reduce((s, l) => s + linePrice(l.price, promo, supporterPct, l.permanent), 0);
  const credit = Math.max(0, Number(order.giftCreditEur) || 0);
  return Math.round(Math.max(0, total - credit) * 100) / 100;
}

export = { expectedPrice, promoPercentAt };

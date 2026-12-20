/**
 * Giftcard store Minecraft: mint codice 12 char, reserve/redeem su ordini shop.
 * Listino allineato a WebSite/src/lib/mcStore.ts (gift + pack riscattabili).
 */
const crypto = require("crypto") as typeof import("crypto");
const IDs = require("../../Config/ids") as typeof import("../../Config/ids");
const { SiteDocument, SITE_DOCUMENT_TYPE } = require("../../Community/schemas/communitySchemas") as typeof import("../../Community/schemas/communitySchemas");

const DOC = SITE_DOCUMENT_TYPE.MC_GIFTCARD_CODE;
const CODE_LEN = 12;
const CODE_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";

const GIFTCARD_EUR: Record<string, number> = {
  "gift-10": 10,
  "gift-15": 15,
  "gift-25": 25,
  "gift-35": 35,
  "gift-50": 50,
  "gift-75": 75,
};

/** Pack MC acquistabili con giftcard (ranks, upgrade, key, spawner, …). */
const MC_PACK_EUR: Record<string, number> = {
  ...GIFTCARD_EUR,
  jazzista: 10.99,
  popstar: 17.99,
  rapper: 26.99,
  rockstar: 36.99,
  trapper: 46.99,
  metalhead: 58.99,
  "upgrade-jazzista-popstar": 7,
  "upgrade-popstar-rapper": 9,
  "upgrade-rapper-rockstar": 10,
  "upgrade-rockstar-trapper": 10,
  "upgrade-trapper-metalhead": 12,
  "keys-i": 5.99,
  "keys-ii": 10.99,
  "keys-iii": 18.99,
  "keys-iv": 27.99,
  "keyvip-1": 23.99,
  "keyvip-3": 60.99,
  "keyvip-5": 95.99,
  "spawner-farm": 6.99,
  "spawner-ostili": 13.99,
  "spawner-endgame": 23.99,
  "amuleti-completo": 14.99,
  battlepass: 3.99,
  virtuoso: 12.99,
  eclissi: 21.99,
  sinfonia: 34.99,
};

const STATUS = Object.freeze({
  UNUSED: "unused",
  RESERVED: "reserved",
  REDEEMED: "redeemed",
  VOID: "void",
});

function mainGuildId(client?) {
  return String(client?.config?.mainGuildId || IDs.guilds?.main || "").trim();
}

function normalizeCode(raw?) {
  return String(raw || "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 24);
}

function randomCode() {
  const bytes = crypto.randomBytes(CODE_LEN);
  let out = "";
  for (let i = 0; i < CODE_LEN; i += 1) {
    out += CODE_ALPHABET[bytes[i]! % CODE_ALPHABET.length];
  }
  return out;
}

function giftcardAmountForPackId(packId?) {
  const id = String(packId || "").trim();
  if (GIFTCARD_EUR[id] != null) return GIFTCARD_EUR[id];
  const m = /^gift-(\d+)$/i.exec(id);
  if (m) {
    const n = Number(m[1]);
    if (Number.isFinite(n) && n > 0) return n;
  }
  return null;
}

function mcPackPrice(packId?) {
  const id = String(packId || "").trim();
  if (!id) return null;
  if (MC_PACK_EUR[id] != null) return MC_PACK_EUR[id];
  return giftcardAmountForPackId(id);
}

function isGiftcardPackId(packId?) {
  return giftcardAmountForPackId(packId) != null;
}

function serializeGiftDoc(doc?) {
  if (!doc) return null;
  const p = doc.payload && typeof doc.payload === "object" ? doc.payload : {};
  return {
    code: String(doc.boardSlug || ""),
    amountEur: Number(p.amountEur) || 0,
    status: String(doc.status || STATUS.UNUSED),
    buyerUserId: String(doc.userId || "") || null,
    orderId: String(doc.orderId || p.orderId || "") || null,
    packId: String(p.packId || "") || null,
    reservedForOrderId: String(p.reservedForOrderId || "") || null,
    redeemedAt: p.redeemedAt || null,
    redeemedByUserId: String(p.redeemedByUserId || "") || null,
    mintedBy: String(p.mintedBy || "") || null,
    note: String(p.note || "") || null,
    createdAt: doc.createdAt || null,
  };
}

async function findByCode(code?) {
  const c = normalizeCode(code);
  if (c.length < 8) return null;
  return SiteDocument.findOne({ docType: DOC, boardSlug: c });
}

async function mintGiftcardCode(opts: {
  amountEur: number;
  buyerUserId?: string | null;
  orderId?: string | null;
  packId?: string | null;
  mintedBy?: string | null;
  note?: string | null;
  guildId?: string | null;
  client?: any;
}) {
  const amountEur = Math.round(Number(opts.amountEur) * 100) / 100;
  if (!Number.isFinite(amountEur) || amountEur <= 0) {
    return { ok: false, error: "amount", message: "Importo giftcard non valido." };
  }
  const guildId = String(opts.guildId || mainGuildId(opts.client) || "").trim();
  for (let attempt = 0; attempt < 16; attempt += 1) {
    const code = randomCode();
    try {
      const doc = await SiteDocument.create({
        docType: DOC,
        guildId,
        boardSlug: code,
        userId: String(opts.buyerUserId || "").trim() || "",
        orderId: String(opts.orderId || "").trim() || "",
        status: STATUS.UNUSED,
        payload: {
          amountEur,
          packId: String(opts.packId || "").trim() || null,
          mintedBy: String(opts.mintedBy || "").trim() || null,
          note: String(opts.note || "").trim().slice(0, 200) || null,
          reservedForOrderId: null,
          redeemedAt: null,
          redeemedByUserId: null,
        },
      });
      return { ok: true, code, doc, card: serializeGiftDoc(doc) };
    } catch (err: any) {
      if (err?.code === 11000) continue;
      throw err;
    }
  }
  return { ok: false, error: "collision", message: "Non sono riuscito a generare un codice univoco." };
}

async function listGiftcardsForUser(userId?) {
  const uid = String(userId || "").trim();
  if (!uid) return [];
  const rows = await SiteDocument.find({ docType: DOC, userId: uid })
    .sort({ createdAt: -1 })
    .limit(50)
    .lean();
  return (rows || []).map(serializeGiftDoc).filter(Boolean);
}

function uniqueCodes(raw?) {
  const list = Array.isArray(raw) ? raw : typeof raw === "string" ? raw.split(/[\s,;]+/) : [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of list) {
    const c = normalizeCode(item);
    if (c.length < 8 || seen.has(c)) continue;
    seen.add(c);
    out.push(c);
    if (out.length >= 12) break;
  }
  return out;
}

/**
 * Valida codici unused (o reserved per lo stesso ordine) e somma il credito.
 */
async function previewGiftCodes(codesRaw?, opts: { orderId?: string | null } = {}) {
  const codes = uniqueCodes(codesRaw);
  if (!codes.length) return { ok: true, codes: [], creditEur: 0, cards: [] as any[] };
  const orderId = String(opts.orderId || "").trim();
  const docs = await SiteDocument.find({ docType: DOC, boardSlug: { $in: codes } });
  const byCode = new Map(docs.map((d?) => [String(d.boardSlug), d]));
  const cards = [];
  let credit = 0;
  for (const code of codes) {
    const doc = byCode.get(code);
    if (!doc) return { ok: false, error: "not_found", message: `Codice \`${code}\` non trovato.`, code };
    const p = doc.payload && typeof doc.payload === "object" ? doc.payload : {};
    const st = String(doc.status || "");
    const reservedFor = String(p.reservedForOrderId || "");
    if (st === STATUS.REDEEMED || st === STATUS.VOID) {
      return { ok: false, error: "used", message: `Il codice \`${code}\` non è più utilizzabile.`, code };
    }
    if (st === STATUS.RESERVED && orderId && reservedFor && reservedFor !== orderId) {
      return { ok: false, error: "reserved", message: `Il codice \`${code}\` è già riservato su un altro ordine.`, code };
    }
    if (st !== STATUS.UNUSED && !(st === STATUS.RESERVED && orderId && reservedFor === orderId)) {
      return { ok: false, error: "unavailable", message: `Il codice \`${code}\` non è disponibile.`, code };
    }
    const amount = Number(p.amountEur) || 0;
    credit += amount;
    cards.push(serializeGiftDoc(doc));
  }
  return { ok: true, codes, creditEur: Math.round(credit * 100) / 100, cards };
}

async function reserveGiftCodes(codesRaw?, orderId?, userId?) {
  const order = String(orderId || "").trim();
  if (!order) return { ok: false, error: "order", message: "Ordine mancante." };
  const preview: any = await previewGiftCodes(codesRaw, { orderId: order });
  if (!preview.ok) return preview;
  if (!preview.codes.length) return { ok: true, codes: [], creditEur: 0, cards: [] };
  const now = new Date();
  for (const code of preview.codes) {
    const doc: any = await findByCode(code);
    if (!doc) return { ok: false, error: "not_found", message: `Codice \`${code}\` non trovato.` };
    const p = { ...(doc.payload && typeof doc.payload === "object" ? doc.payload : {}) };
    doc.status = STATUS.RESERVED;
    p.reservedForOrderId = order;
    p.reservedAt = now.toISOString();
    p.reservedByUserId = String(userId || "").trim() || null;
    doc.payload = p;
    doc.markModified?.("payload");
    await doc.save();
  }
  return preview;
}

async function redeemGiftCodesForOrder(orderId?, redeemedByUserId?) {
  const order = String(orderId || "").trim();
  if (!order) return { ok: false, error: "order", message: "Ordine mancante." };
  const rows = await SiteDocument.find({
    docType: DOC,
    status: STATUS.RESERVED,
    "payload.reservedForOrderId": order,
  });
  const now = new Date();
  const codes = [];
  for (const doc of rows || []) {
    const p = { ...(doc.payload && typeof doc.payload === "object" ? doc.payload : {}) };
    doc.status = STATUS.REDEEMED;
    p.redeemedAt = now.toISOString();
    p.redeemedByUserId = String(redeemedByUserId || "").trim() || null;
    p.redeemOrderId = order;
    doc.payload = p;
    doc.orderId = order;
    doc.markModified?.("payload");
    await doc.save();
    codes.push(String(doc.boardSlug));
  }
  return { ok: true, codes };
}

async function releaseGiftCodesForOrder(orderId?) {
  const order = String(orderId || "").trim();
  if (!order) return { ok: true, released: 0 };
  const rows = await SiteDocument.find({
    docType: DOC,
    status: STATUS.RESERVED,
    "payload.reservedForOrderId": order,
  });
  let released = 0;
  for (const doc of rows || []) {
    const p = { ...(doc.payload && typeof doc.payload === "object" ? doc.payload : {}) };
    doc.status = STATUS.UNUSED;
    p.reservedForOrderId = null;
    p.reservedAt = null;
    p.reservedByUserId = null;
    doc.payload = p;
    doc.markModified?.("payload");
    await doc.save();
    released += 1;
  }
  return { ok: true, released };
}

async function voidGiftcardCode(code?, actorUserId?) {
  const doc: any = await findByCode(code);
  if (!doc) return { ok: false, error: "not_found", message: "Codice non trovato." };
  if (String(doc.status) === STATUS.REDEEMED) {
    return { ok: false, error: "redeemed", message: "Codice già riscattato." };
  }
  const p = { ...(doc.payload && typeof doc.payload === "object" ? doc.payload : {}) };
  doc.status = STATUS.VOID;
  p.voidedAt = new Date().toISOString();
  p.voidedBy = String(actorUserId || "").trim() || null;
  doc.payload = p;
  doc.markModified?.("payload");
  await doc.save();
  return { ok: true, card: serializeGiftDoc(doc) };
}

export = {
  STATUS,
  GIFTCARD_EUR,
  MC_PACK_EUR,
  normalizeCode,
  giftcardAmountForPackId,
  mcPackPrice,
  isGiftcardPackId,
  serializeGiftDoc,
  mintGiftcardCode,
  listGiftcardsForUser,
  uniqueCodes,
  previewGiftCodes,
  reserveGiftCodes,
  redeemGiftCodesForOrder,
  releaseGiftCodesForOrder,
  voidGiftcardCode,
  findByCode,
};

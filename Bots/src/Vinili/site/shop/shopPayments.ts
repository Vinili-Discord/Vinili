/**
 * Ordini dal sito con conferma automatica via email PayPal.
 *
 * 1. Il sito crea l'ordine prima di pagare: il bot ricalcola il prezzo (sempre il prezzo pieno del sito).
 * 2. Quando la persona clicca «Paga su PayPal» il sito lo segnala (paypalOpenedAt).
 * 3. paypalMailWatcher legge l'email «hai ricevuto denaro» e chiama matchPayment:
 *    vale l'ordine con lo stesso importo il cui clic su PayPal è di poco prima dell'email.
 *    Se due ordini uguali sono stati aperti quasi insieme non si indovina: decide lo staff.
 * Se qualcosa non torna l'ordine va allo staff, come prima.
 */
const IDs = require("../../Config/ids") as typeof import("../../Config/ids");
const { ShopPayment, SHOP_PAYMENT_STATUS } = require("../../Community/schemas/shopPaymentSchema") as typeof import("../../Community/schemas/shopPaymentSchema");

const RESERVE_MS = 48 * 60 * 60 * 1000;
const MAX_WAITING_PER_USER = 3;
const ACTIVE = [SHOP_PAYMENT_STATUS.WAITING, SHOP_PAYMENT_STATUS.MANUAL];

const cents = (n: number) => Math.round(Number(n) * 100);
const eurFromCents = (c: number) => Math.round(c) / 100;

function formatEur(n: number) {
  return `${Number(n).toLocaleString("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
}

function isPaypalMailConfigured() {
  return Boolean(String(process.env.PAYPAL_IMAP_USER || "").trim() && String(process.env.PAYPAL_IMAP_PASS || "").trim());
}

/** L'email deve arrivare entro 2 ore dal clic su «Paga su PayPal». */
const PAY_WINDOW_MS = 2 * 60 * 60 * 1000;
/** Con più ordini uguali, vince solo un clic unico in questi minuti prima dell'email. */
const CLOSE_CLICK_MS = 15 * 60 * 1000;

function sameSponsor(a?, b?) {
  if (!a && !b) return true;
  if (!a || !b) return false;
  return (
    a.product === b.product &&
    (a.durationDays ?? null) === (b.durationDays ?? null) &&
    (a.eventsCount ?? null) === (b.eventsCount ?? null) &&
    Number(a.extraEveryone || 0) === Number(b.extraEveryone || 0) &&
    Boolean(a.newUserPing) === Boolean(b.newUserPing)
  );
}

function serializeOrder(o?) {
  return {
    id: String(o._id),
    amountEur: Number(o.amountEur),
    baseEur: Number(o.baseEur),
    status: String(o.status),
    ticketId: String(o.ticketId || "") || null,
    autoCheck: isPaypalMailConfigured() && Number(o.amountEur) > 0,
    label: String(o.label || ""),
    kind: String(o.kind || ""),
    tier: o.tier != null ? String(o.tier) : null,
    giftUserId: String(o.giftUserId || "") || null,
    giftUserName: String(o.giftUserName || "") || null,
    giftCodes: Array.isArray(o.giftCodes) ? o.giftCodes.map(String) : [],
    giftCreditEur: Number(o.giftCreditEur) || 0,
    issuedGiftCode: String(o.issuedGiftCode || "") || null,
  };
}

function normalizeGiftFromBody(body?, buyerUserId?) {
  const raw = body?.gift && typeof body.gift === "object" ? body.gift : body;
  const id = String(raw?.giftUserId || raw?.userId || "").trim();
  if (!/^\d{16,20}$/.test(id)) return { giftUserId: "", giftUserName: "", giftUserAvatarUrl: "" };
  if (buyerUserId && id === String(buyerUserId)) {
    return { error: "self_gift", message: "Non puoi regalartelo: scegli un’altra persona o tienilo per te." };
  }
  return {
    giftUserId: id,
    giftUserName: String(raw?.giftUserName || raw?.name || "").trim().slice(0, 80),
    giftUserAvatarUrl: String(raw?.giftUserAvatarUrl || raw?.avatarUrl || "").trim().slice(0, 400),
  };
}

const TIER_RANK: Record<string, number> = { donator: 1, vip: 2, vipPlus: 3 };

function normalizeOwnedTier(raw?) {
  const t = String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/\+/g, "plus")
    .replace(/[^a-z]/g, "");
  if (t === "vipplus" || t === "vippluss") return "vipPlus";
  if (t === "vip") return "vip";
  if (t === "donator" || t === "donor") return "donator";
  return null;
}

/** Upgrade = hai già acquistato un pacchetto più basso (o nessuno). Altrimenti il regalo è obbligatorio. */
function giftRequiredFor(purchasedTier?, targetTier?) {
  const target = normalizeOwnedTier(targetTier);
  if (!target) return false;
  const owned = normalizeOwnedTier(purchasedTier);
  const ownedRank = owned ? TIER_RANK[owned] || 0 : 0;
  const targetRank = TIER_RANK[target] || 0;
  return ownedRank >= targetRank;
}

/** Destinatario del regalo: no se ha già ACQUISTATO quel pacchetto o uno superiore (ruolo vinto/temporaneo ok). */
function giftBlockedForRecipient(purchasedTier?, targetTier?) {
  return giftRequiredFor(purchasedTier, targetTier);
}

/** Ordine store interamente coperto da giftcard: ticket + fulfill subito. */
async function fulfillZeroPayOrder(client?, order?) {
  if (!order || Number(order.amountEur) > 0) return null;
  if (String(order.status) === SHOP_PAYMENT_STATUS.PAID) return serializeOrder(order);
  let ticket = null;
  if (!order.ticketId) {
    const note =
      order.kind === "giftcard"
        ? `Ordine **${order.label}** pagato interamente con giftcard.`
        : `Ordine store **${order.label}** pagato interamente con giftcard. Lo staff consegna il pack in-game.`;
    ticket = await createOrderTicket(client, order, { note, notifyStaff: order.kind === "mc_pack" });
    order.ticketId = String(ticket._id);
    await order.save().catch(() => null);
  } else {
    const { SiteWebTicket } = require("../../../MultiGuild/tickets/data/siteWebTicketSchemas") as typeof import("../../../MultiGuild/tickets/data/siteWebTicketSchemas");
    ticket = await SiteWebTicket.findById(String(order.ticketId)).catch(() => null);
  }
  if (!ticket) return serializeOrder(order);
  const { fulfillShopOrder } = require("../tickets/webTicketShopOrder") as typeof import("../tickets/webTicketShopOrder");
  const out: any = await fulfillShopOrder(client, ticket, {
    userId: String(client?.user?.id || order.userId || ""),
    auto: true,
    payerName: "Giftcard",
  });
  if (out?.ok) {
    order.status = SHOP_PAYMENT_STATUS.PAID;
    order.paidAt = new Date();
    order.payerName = "Giftcard";
    await order.save().catch(() => null);
  }
  const fresh = await ShopPayment.findById(String(order._id)).catch(() => order);
  return serializeOrder(fresh || order);
}

/* ── ticket dell'ordine ── */

async function createOrderTicket(client?, order?, opts: { note?: string; notifyStaff?: boolean } = {}) {
  const { SiteWebTicket, nextWebTicketNumber } = require("../../../MultiGuild/tickets/data/siteWebTicketSchemas") as typeof import("../../../MultiGuild/tickets/data/siteWebTicketSchemas");
  const { buildWebTicketChannelName, resolveGuildId } = require("../tickets/ticketNames") as typeof import("../tickets/ticketNames");
  const { createSystemMessage, emitTicketEvent, notifyStaffNewTicket } = require("../tickets/ticketNotify") as typeof import("../tickets/ticketNotify");
  const { serializeTicket } = require("../tickets/ticketSerialize") as typeof import("../tickets/ticketSerialize");
  const guildId = resolveGuildId(client) || String(order.guildId);
  const ticketNumber = await nextWebTicketNumber(guildId);
  const ticket = await SiteWebTicket.create({
    guildId,
    ticketNumber,
    userId: order.userId,
    authorName: order.userName,
    authorAvatarUrl: order.userAvatarUrl,
    category: "high",
    subject: buildWebTicketChannelName({ category: "high", authorName: order.userName }),
    status: "open",
    lastMessageAt: new Date(),
    lastMessagePreview: `Ordine ${order.label}`,
    lastAuthorKind: "system",
    messageCount: 1,
    shopOrderKind: order.kind,
    shopOrderTier: order.tier || null,
    shopOrderLabel: order.label,
    shopOrderAmountEur: order.amountEur,
    shopOrderRefCode: order.refCode || null,
    shopOrderStatus: "pending",
    shopOrderSponsor: order.sponsor || null,
    shopOrderPaymentId: String(order._id),
    shopOrderGiftUserId: order.giftUserId || null,
    shopOrderGiftUserName: order.giftUserName || null,
  });
  const giftNote = order.giftUserId
    ? ` Regalo per **${order.giftUserName || order.giftUserId}**.`
    : "";
  const sys = await createSystemMessage(ticket, opts.note || `Ordine **${order.label}** · ${formatEur(order.amountEur)}.${giftNote}`);
  await ticket.save();
  const serialized = serializeTicket(ticket);
  emitTicketEvent({ type: "web_ticket_created", ticket: serialized, message: sys });
  emitTicketEvent({ type: "web_tickets_list_changed", at: new Date().toISOString() });
  if (opts.notifyStaff) void notifyStaffNewTicket(client, guildId, ticket);
  return ticket;
}

/** Il sito ha aperto il ticket con lo screen (ripiego): collega ordine e ticket. */
async function linkOrderToTicket(orderId?, userId?, ticket?) {
  const order = await ShopPayment.findById(String(orderId || "")).catch(() => null);
  if (!order || String(order.userId) !== String(userId) || !ACTIVE.includes(order.status)) return;
  order.status = SHOP_PAYMENT_STATUS.MANUAL;
  order.ticketId = String(ticket._id);
  await order.save();
  ticket.shopOrderPaymentId = String(order._id);
  ticket.shopOrderAmountEur = order.amountEur;
  if (order.giftUserId) {
    ticket.shopOrderGiftUserId = order.giftUserId;
    ticket.shopOrderGiftUserName = order.giftUserName || null;
  }
  if (order.sponsor) {
    ticket.shopOrderSponsor = { ...(ticket.shopOrderSponsor || {}), ...order.sponsor };
    ticket.markModified?.("shopOrderSponsor");
  }
  await ticket.save();
}

/** Ordine confermato o rifiutato a mano dallo staff: aggiorna anche il pagamento. */
async function syncOrderFromTicket(ticket: any, outcome: "paid" | "cancelled") {
  const id = String(ticket?.shopOrderPaymentId || "");
  if (!id) return;
  await ShopPayment.updateOne(
    { _id: id, status: { $in: ACTIVE } },
    { $set: { status: outcome === "paid" ? SHOP_PAYMENT_STATUS.PAID : SHOP_PAYMENT_STATUS.CANCELLED, paidAt: outcome === "paid" ? new Date() : null } },
  ).catch(() => null);
}

/** Chiamato quando arriva un'email PayPal con quell'importo. */
async function matchPayment(client: any, info: { amountEur: number; payerName?: string; mailKey: string; mailDate?: Date }) {
  const when = info.mailDate instanceof Date && !Number.isNaN(info.mailDate.getTime()) ? info.mailDate : new Date();
  const candidates: any[] = await ShopPayment.find({
    amountEur: eurFromCents(cents(info.amountEur)),
    status: { $in: ACTIVE },
    paypalOpenedAt: { $gte: new Date(when.getTime() - PAY_WINDOW_MS), $lte: new Date(when.getTime() + 2 * 60 * 1000) },
  }).sort({ paypalOpenedAt: -1 });
  if (!candidates.length) return null;
  let order = candidates[0];
  const sameUser = candidates.every((c) => String(c.userId) === String(order.userId));
  if (candidates.length > 1 && !sameUser) {
    const close = candidates.filter((c) => when.getTime() - new Date(c.paypalOpenedAt).getTime() <= CLOSE_CLICK_MS);
    if (close.length !== 1) {
      /* due persone hanno pagato lo stesso importo quasi insieme: non si indovina */
      global.logger?.warn?.(`[SHOP] pagamento da ${formatEur(info.amountEur)} con ${candidates.length} ordini possibili: decide lo staff`);
      return { orderId: "", auto: false, ambiguous: true };
    }
    order = close[0];
  }

  const payer = String(info.payerName || "").slice(0, 120);
  const { SiteWebTicket } = require("../../../MultiGuild/tickets/data/siteWebTicketSchemas") as typeof import("../../../MultiGuild/tickets/data/siteWebTicketSchemas");
  let ticket = order.ticketId ? await SiteWebTicket.findById(order.ticketId).catch(() => null) : null;
  const paidLine = `PayPal ha ricevuto **${formatEur(order.amountEur)}**${payer ? ` da ${payer}` : ""}.`;

  if (!order.autoOk) {
    /* il prezzo non torna col listino: lo guarda lo staff */
    const note = `${paidLine} L’importo non corrisponde al listino, quindi lo staff controlla prima di confermare.`;
    if (!ticket) ticket = await createOrderTicket(client, order, { note, notifyStaff: true });
    else {
      const { createSystemMessage } = require("../tickets/ticketNotify") as typeof import("../tickets/ticketNotify");
      await createSystemMessage(ticket, note);
    }
    order.status = SHOP_PAYMENT_STATUS.MANUAL;
    order.ticketId = String(ticket._id);
    order.payerName = payer;
    order.mailKey = info.mailKey;
    await order.save();
    return { orderId: String(order._id), auto: false };
  }

  if (!ticket) {
    ticket = await createOrderTicket(client, order, {
      note: `Ordine **${order.label}**. ${paidLine}`,
      /* pack MC: staff deve consegnare in-game (donazioni/giftcard auto non servono ping) */
      notifyStaff: order.kind === "mc_pack",
    });
  }
  if (String(ticket.shopOrderStatus) === "pending") {
    const { fulfillShopOrder } = require("../tickets/webTicketShopOrder") as typeof import("../tickets/webTicketShopOrder");
    const out: any = await fulfillShopOrder(client, ticket, { userId: String(client?.user?.id || ""), auto: true, payerName: payer });
    if (!out?.ok) {
      global.logger?.warn?.("[SHOP] conferma automatica non riuscita:", out?.message);
      order.status = SHOP_PAYMENT_STATUS.MANUAL;
      order.ticketId = String(ticket._id);
      await order.save();
      return { orderId: String(order._id), auto: false };
    }
  }
  order.status = SHOP_PAYMENT_STATUS.PAID;
  order.paidAt = new Date();
  order.payerName = payer;
  order.mailKey = info.mailKey;
  order.ticketId = String(ticket._id);
  await order.save();
  return { orderId: String(order._id), auto: true };
}

/* ── API per il sito ── */

async function handleShopOrderCreatePost(client?, req?, res?) {
  try {
    const { resolveMemberOrStaff } = require("../tickets/ticketCommands") as typeof import("../tickets/ticketCommands");
    const actor: any = await resolveMemberOrStaff(client, req);
    if (!actor.ok) return res.status(actor.status).json({ ok: false, error: actor.error, message: actor.message });

    const { normalizeShopOrderFromBody } = require("../tickets/webTicketShopOrder") as typeof import("../tickets/webTicketShopOrder");
    const f: any = normalizeShopOrderFromBody({ shopOrder: req.body || {} });
    if (!f) return res.status(400).json({ ok: false, error: "invalid", message: "Ordine non valido." });
    if (f.shopOrderKind === "sponsor") {
      const sp = f.shopOrderSponsor;
      if (!sp) return res.status(400).json({ ok: false, error: "invalid", message: "Scegli cosa sponsorizzare." });
      if (!sp.title || !sp.text) return res.status(400).json({ ok: false, error: "invalid", message: "Scrivi nome e testo del tuo annuncio." });
      if (!sp.inviteUrl) return res.status(400).json({ ok: false, error: "invalid", message: "Manca il link d’invito." });
    }

    const {
      previewGiftCodes,
      reserveGiftCodes,
      releaseGiftCodesForOrder,
      mcPackPrice,
      isGiftcardPackId,
    } = require("./mcGiftcards") as typeof import("./mcGiftcards");

    /* giftcard pack richiesto come mc_pack → forza kind giftcard */
    let orderKind = f.shopOrderKind;
    if (orderKind === "mc_pack" && isGiftcardPackId(f.shopOrderTier)) orderKind = "giftcard";

    const giftCodesRaw = f.shopOrderGiftCodes || req.body?.giftCodes || [];
    if ((orderKind === "giftcard" || orderKind === "mc_pack") && giftCodesRaw?.length) {
      /* ok */
    } else if (orderKind !== "giftcard" && orderKind !== "mc_pack" && giftCodesRaw?.length) {
      return res.status(400).json({
        ok: false,
        error: "giftcodes_not_allowed",
        message: "Le giftcard non si applicano a donazioni o sponsor.",
      });
    }

    /* prezzo giusto secondo il bot (listino + promo + sconto VIP comprato) */
    const { expectedPrice } = require("./shopPrices") as typeof import("./shopPrices");
    const { getSupporterDiscountForUser } = require("../../Community/utils/donationPurchaseStore") as typeof import("../../Community/utils/donationPurchaseStore");
    const { getPurchasedDonationTier } = require("../../Community/utils/donationPurchaseStore") as typeof import("../../Community/utils/donationPurchaseStore");
    const guildId = String(IDs.guilds?.main || "").trim();
    const supporter: any = await getSupporterDiscountForUser(guildId, actor.userId, actor.member?.roles).catch(() => null);

    let listPrice = null;
    if (orderKind === "giftcard" || orderKind === "mc_pack") {
      listPrice = mcPackPrice(f.shopOrderTier);
      if (listPrice == null) {
        return res.status(400).json({ ok: false, error: "pack", message: "Pacchetto store non riconosciuto." });
      }
    }

    let giftCreditEur = 0;
    let giftCodes = [];
    if (orderKind === "giftcard" || orderKind === "mc_pack") {
      const preview: any = await previewGiftCodes(giftCodesRaw);
      if (!preview.ok) return res.status(400).json({ ok: false, error: preview.error, message: preview.message });
      giftCodes = preview.codes || [];
      giftCreditEur = Number(preview.creditEur) || 0;
    }

    const expected = expectedPrice(
      {
        kind: orderKind,
        tier: f.shopOrderTier,
        sponsor: f.shopOrderSponsor,
        giftCreditEur: orderKind === "giftcard" || orderKind === "mc_pack" ? giftCreditEur : 0,
      },
      Number(supporter?.percent) || 0,
    );
    const asked = Number(f.shopOrderAmountEur);
    const autoOk = expected != null && Math.abs(expected - asked) < 0.015;
    /* base = listino pieno; amount = da pagare su PayPal */
    const fullBase =
      orderKind === "giftcard" || orderKind === "mc_pack"
        ? Number(listPrice)
        : autoOk
          ? expectedPrice({ kind: orderKind, tier: f.shopOrderTier, sponsor: f.shopOrderSponsor, giftCreditEur: 0 }, Number(supporter?.percent) || 0)
          : asked;
    const payAmount =
      orderKind === "giftcard" || orderKind === "mc_pack"
        ? Math.round(Math.max(0, Number(fullBase) - giftCreditEur) * 100) / 100
        : autoOk
          ? (expected as number)
          : asked;

    const gift: any = normalizeGiftFromBody(req.body, actor.userId);
    if (gift.error) return res.status(400).json({ ok: false, error: gift.error, message: gift.message });
    if (f.shopOrderKind === "donazione") {
      const purchased = await getPurchasedDonationTier(guildId, actor.userId).catch(() => null);
      if (giftRequiredFor(purchased, f.shopOrderTier) && !gift.giftUserId) {
        return res.status(400).json({
          ok: false,
          error: "gift_required",
          message: "Hai già acquistato questo pacchetto (o uno superiore): scegli a chi regalarlo.",
        });
      }
      if (gift.giftUserId) {
        const giftPurchased = await getPurchasedDonationTier(guildId, gift.giftUserId).catch(() => null);
        if (giftBlockedForRecipient(giftPurchased, f.shopOrderTier)) {
          return res.status(400).json({
            ok: false,
            error: "gift_already_purchased",
            message: "Quella persona ha già acquistato questo pacchetto (o uno superiore). Scegline un’altra.",
          });
        }
      }
    }

    /* stesso ordine già aperto (finestra riaperta): riusa l'importo */
    const existing = await ShopPayment.findOne({
      userId: actor.userId,
      status: SHOP_PAYMENT_STATUS.WAITING,
      reservedUntil: { $gt: new Date() },
      kind: orderKind,
      label: f.shopOrderLabel,
      baseEur: fullBase,
    }).sort({ createdAt: -1 });
    if (existing && sameSponsor(existing.sponsor, f.shopOrderSponsor)) {
      if (f.shopOrderSponsor) {
        existing.sponsor = { ...f.shopOrderSponsor, imageUrl: existing.sponsor?.imageUrl || "" };
        existing.markModified("sponsor");
      }
      existing.giftUserId = gift.giftUserId || "";
      existing.giftUserName = gift.giftUserName || "";
      existing.giftUserAvatarUrl = gift.giftUserAvatarUrl || "";
      if (orderKind === "giftcard" || orderKind === "mc_pack") {
        await releaseGiftCodesForOrder(String(existing._id)).catch(() => null);
        existing.giftCodes = giftCodes;
        existing.giftCreditEur = giftCreditEur;
        existing.amountEur = payAmount;
        existing.autoOk = true;
        await existing.save();
        if (giftCodes.length) {
          const reserved: any = await reserveGiftCodes(giftCodes, String(existing._id), actor.userId);
          if (!reserved.ok) {
            return res.status(400).json({ ok: false, error: reserved.error, message: reserved.message });
          }
        }
      }
      await saveBanner(existing, req.body?.bannerImage);
      await existing.save();
      if ((orderKind === "giftcard" || orderKind === "mc_pack") && Number(existing.amountEur) <= 0) {
        const paid = await fulfillZeroPayOrder(client, existing).catch(() => null);
        if (paid) return res.json({ ok: true, order: paid });
      }
      return res.json({ ok: true, order: serializeOrder(existing) });
    }

    /* non tenere troppi importi riservati per la stessa persona */
    const waiting = await ShopPayment.find({ userId: actor.userId, status: SHOP_PAYMENT_STATUS.WAITING }).sort({ createdAt: -1 });
    for (const old of waiting.slice(MAX_WAITING_PER_USER - 1)) {
      await releaseGiftCodesForOrder(String(old._id)).catch(() => null);
      old.status = SHOP_PAYMENT_STATUS.CANCELLED;
      await old.save().catch(() => null);
    }

    const amountEur = payAmount;
    const resolvedBase = Number(fullBase) || amountEur;

    const { displayNameForMember, avatarForMember } = require("../tickets/ticketNames") as typeof import("../tickets/ticketNames");
    const order = new ShopPayment({
      guildId,
      userId: actor.userId,
      userName: displayNameForMember(actor.member) || "",
      userAvatarUrl: avatarForMember(actor.member) || "",
      kind: orderKind,
      tier: f.shopOrderTier,
      label: f.shopOrderLabel,
      baseEur: resolvedBase,
      amountEur,
      autoOk: orderKind === "giftcard" || orderKind === "mc_pack" ? true : autoOk,
      refCode: f.shopOrderRefCode,
      sponsor: f.shopOrderSponsor ? { ...f.shopOrderSponsor, imageIndex: null } : null,
      giftUserId: gift.giftUserId || "",
      giftUserName: gift.giftUserName || "",
      giftUserAvatarUrl: gift.giftUserAvatarUrl || "",
      giftCodes,
      giftCreditEur,
      reservedUntil: new Date(Date.now() + RESERVE_MS),
    });
    await saveBanner(order, req.body?.bannerImage);
    await order.save();
    if (giftCodes.length) {
      const reserved: any = await reserveGiftCodes(giftCodes, String(order._id), actor.userId);
      if (!reserved.ok) {
        await releaseGiftCodesForOrder(String(order._id)).catch(() => null);
        order.status = SHOP_PAYMENT_STATUS.CANCELLED;
        await order.save().catch(() => null);
        return res.status(400).json({ ok: false, error: reserved.error, message: reserved.message });
      }
    }
    if ((orderKind === "giftcard" || orderKind === "mc_pack") && Number(order.amountEur) <= 0) {
      const paid = await fulfillZeroPayOrder(client, order).catch((err) => {
        global.logger?.warn?.("[SHOP] zero-pay fulfill:", err?.message || err);
        return null;
      });
      if (paid) return res.json({ ok: true, order: paid });
    }
    return res.json({ ok: true, order: serializeOrder(order) });
  } catch (err) {
    global.logger?.error?.("[SHOP] crea ordine:", err);
    return res.status(500).json({ ok: false, error: "internal", message: "Errore interno. Riprova tra poco." });
  }
}

/** Cerca membri del server per regalare un pacchetto. */
async function handleShopMemberSearchGet(client?, req?, res?) {
  try {
    const { resolveMemberOrStaff } = require("../tickets/ticketCommands") as typeof import("../tickets/ticketCommands");
    const actor: any = await resolveMemberOrStaff(client, req);
    if (!actor.ok) return res.status(actor.status).json({ ok: false, error: actor.error, message: actor.message });
    const q = String(req.query?.q || "").trim().slice(0, 32);
    if (q.length < 2 && !/^\d{16,20}$/.test(q)) {
      return res.json({ ok: true, users: [], blocked: [] });
    }
    const targetTier = normalizeOwnedTier(req.query?.tier);
    const guildId = String(IDs.guilds?.main || "").trim();
    const guild =
      client.guilds?.cache?.get?.(guildId) ||
      (await client.guilds.fetch(guildId).catch(() => null));
    if (!guild) return res.status(503).json({ ok: false, error: "guild", message: "Server non disponibile." });
    const { displayNameForMember, avatarForMember } = require("../tickets/ticketNames") as typeof import("../tickets/ticketNames");
    const { getPurchasedDonationTiersMap } = require("../../Community/utils/donationPurchaseStore") as typeof import("../../Community/utils/donationPurchaseStore");

    let members: any[] = [];
    if (/^\d{16,20}$/.test(q)) {
      const one = await guild.members.fetch(q).catch(() => null);
      if (one) members = [one];
    } else {
      /* una sola chiamata Discord (search = fetch con query sul client REST) */
      const found =
        typeof guild.members?.search === "function"
          ? await guild.members.search({ query: q, limit: 12 }).catch(() => null)
          : await guild.members.fetch({ query: q, limit: 12 }).catch(() => null);
      if (found && typeof found.values === "function") members = [...found.values()];
      else if (Array.isArray(found)) members = found;
      else if (found && typeof found[Symbol.iterator] === "function") members = [...found];
    }

    const candidates = [];
    for (const m of members) {
      if (!m || m.user?.bot) continue;
      const id = String(m.id || m.user?.id);
      if (!id || id === String(actor.userId)) continue;
      candidates.push({
        id,
        name: displayNameForMember(m) || String(m.user?.username || "Utente"),
        avatarUrl: avatarForMember(m) || "",
      });
      if (candidates.length >= 12) break;
    }

    const purchasedMap = targetTier
      ? await getPurchasedDonationTiersMap(
          guildId,
          candidates.map((c) => c.id),
        ).catch(() => new Map())
      : new Map();

    const users = [];
    const blocked = [];
    const tierLabel =
      targetTier === "vipPlus" ? "VIP+" : targetTier === "vip" ? "VIP" : targetTier === "donator" ? "Donator" : "questo pacchetto";
    for (const c of candidates) {
      const purchased = purchasedMap.get(c.id) || null;
      if (targetTier && giftBlockedForRecipient(purchased, targetTier)) {
        const bought =
          purchased === "vipPlus" ? "VIP+" : purchased === "vip" ? "VIP" : purchased === "donator" ? "Donator" : tierLabel;
        blocked.push({
          ...c,
          reason: `Ha già acquistato ${bought}: non puoi regalargli ${tierLabel}.`,
        });
        continue;
      }
      users.push(c);
      if (users.length >= 10) break;
    }
    res.setHeader("Cache-Control", "private, max-age=5");
    return res.json({ ok: true, users, blocked });
  } catch (err) {
    global.logger?.error?.("[SHOP] member search:", err);
    return res.status(500).json({ ok: false, error: "internal", message: "Errore interno." });
  }
}

async function saveBanner(order?, dataUrl?) {
  if (!order?.sponsor || typeof dataUrl !== "string" || !dataUrl.startsWith("data:image/")) return;
  const { saveTicketImages } = require("../tickets/ticketMedia") as typeof import("../tickets/ticketMedia");
  const [url] = await saveTicketImages(`order-${String(order._id)}`, [dataUrl]).catch(() => []);
  if (url) {
    order.sponsor = { ...order.sponsor, imageUrl: url };
    order.markModified?.("sponsor");
  }
}

/** Il sito segnala il clic su «Paga su PayPal»: serve a capire di chi è il pagamento. */
async function handleShopOrderOpenedPost(client?, req?, res?) {
  try {
    const { resolveMemberOrStaff } = require("../tickets/ticketCommands") as typeof import("../tickets/ticketCommands");
    const actor: any = await resolveMemberOrStaff(client, req);
    if (!actor.ok) return res.status(actor.status).json({ ok: false, error: actor.error, message: actor.message });
    const order = await ShopPayment.findById(String(req.params?.orderId || "")).catch(() => null);
    if (!order || String(order.userId) !== String(actor.userId)) return res.status(404).json({ ok: false, error: "not_found", message: "Ordine non trovato." });
    if (ACTIVE.includes(order.status)) {
      order.paypalOpenedAt = new Date();
      order.reservedUntil = new Date(Date.now() + RESERVE_MS);
      await order.save();
    }
    return res.json({ ok: true, order: serializeOrder(order) });
  } catch (err) {
    return res.status(500).json({ ok: false, error: "internal", message: "Errore interno." });
  }
}

async function handleShopOrderGet(client?, req?, res?) {
  try {
    const { resolveMemberOrStaff } = require("../tickets/ticketCommands") as typeof import("../tickets/ticketCommands");
    const actor: any = await resolveMemberOrStaff(client, req);
    if (!actor.ok) return res.status(actor.status).json({ ok: false, error: actor.error, message: actor.message });
    const order = await ShopPayment.findById(String(req.params?.orderId || "")).lean().catch(() => null);
    if (!order || String(order.userId) !== String(actor.userId)) return res.status(404).json({ ok: false, error: "not_found", message: "Ordine non trovato." });
    res.setHeader("Cache-Control", "no-store");
    return res.json({ ok: true, order: serializeOrder(order) });
  } catch (err) {
    return res.status(500).json({ ok: false, error: "internal", message: "Errore interno." });
  }
}

export = {
  isPaypalMailConfigured,
  matchPayment,
  linkOrderToTicket,
  syncOrderFromTicket,
  handleShopOrderCreatePost,
  handleShopOrderGet,
  handleShopOrderOpenedPost,
  handleShopMemberSearchGet,
  giftRequiredFor,
  giftBlockedForRecipient,
  normalizeOwnedTier,
};

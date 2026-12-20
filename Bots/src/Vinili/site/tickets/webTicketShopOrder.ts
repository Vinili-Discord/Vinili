/**
 * Ordini donazione/sponsor aperti dal checkout sito:
 * staff conferma con bottone o scrivendo «Ordine confermato/completato»
 * → bot assegna ruolo (donazione) + embed ringraziamento acquisto.
 */
const IDs = require("../../Config/ids") as typeof import("../../Config/ids");
const {
  SiteWebTicket,
  WEB_TICKET_STATUS,
} = require("../../../MultiGuild/tickets/data/siteWebTicketSchemas") as typeof import("../../../MultiGuild/tickets/data/siteWebTicketSchemas");
const { createSystemMessage, emitTicketEvent } = require("./ticketNotify") as typeof import("./ticketNotify");
const { serializeTicketForActor, serializeTicket } = require("./ticketSerialize") as typeof import("./ticketSerialize");
const {
  buildTicketPermissions,
  memberCanAccessTicketCategory,
  memberIsHighStaff,
  resolveClientGuild,
} = require("./ticketStaffAccess") as typeof import("./ticketStaffAccess");
const { displayNameForMember } = require("./ticketNames") as typeof import("./ticketNames");
const { getGuildMemberCached } = require("../../../shared/discord/interactionEntityCache") as typeof import("../../../shared/discord/interactionEntityCache");

const ROLE_STACK = {
  donator: [IDs.roles?.Donator].filter(Boolean),
  vip: [IDs.roles?.Donator, IDs.roles?.VIP].filter(Boolean),
  vipPlus: [IDs.roles?.Donator, IDs.roles?.VIP, IDs.roles?.VIPplus].filter(Boolean),
};

const ORDER_CONFIRM_RE = /^\s*ordine\s+(confermato|completato)\s*[.!…]?\s*$/i;

function normalizeTier(raw?) {
  const t = String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/\+/g, "plus")
    .replace(/[^a-z]/g, "");
  if (t === "donator" || t === "donor") return "donator";
  if (t === "vip") return "vip";
  if (t === "vipplus" || t === "vippluss") return "vipPlus";
  return "";
}

function normalizeShopOrderFromBody(body?) {
  const raw = body?.shopOrder && typeof body.shopOrder === "object" ? body.shopOrder : body;
  if (!raw || typeof raw !== "object") return null;
  const kind = String(raw.kind || "").trim().toLowerCase();
  if (kind !== "donazione" && kind !== "sponsor" && kind !== "giftcard" && kind !== "mc_pack") return null;
  const label = String(raw.label || "").trim().slice(0, 120);
  const amountEur = Number(raw.amountEur);
  /* amountEur 0 ok se pagato tutto con giftcard */
  if (!label || !Number.isFinite(amountEur) || amountEur < 0) return null;
  let tier = "";
  if (kind === "donazione") {
    tier = normalizeTier(raw.tier || label);
    if (!tier) {
      const L = label.toLowerCase();
      if (/\bvip\+/.test(L) || /vip\s*plus/.test(L)) tier = "vipPlus";
      else if (/\bvip\b/.test(L)) tier = "vip";
      else if (/donator/.test(L)) tier = "donator";
    }
    if (!tier) return null;
  } else if (kind === "giftcard" || kind === "mc_pack") {
    const { mcPackPrice, isGiftcardPackId } = require("../shop/mcGiftcards") as typeof import("../shop/mcGiftcards");
    tier = String(raw.tier || "").trim().slice(0, 48);
    if (!tier || mcPackPrice(tier) == null) return null;
    if (kind === "giftcard" && !isGiftcardPackId(tier)) return null;
    if (kind === "mc_pack" && isGiftcardPackId(tier)) {
      /* giftcard pack → kind giftcard */
    }
  }
  const refCode = String(raw.refCode || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, "")
    .slice(0, 32);
  let sponsor = null;
  if (kind === "sponsor") {
    const { normalizeSponsorDetail } = require("../sponsor/sponsorCampaigns") as typeof import("../sponsor/sponsorCampaigns");
    sponsor = normalizeSponsorDetail(raw.sponsor);
  }
  const giftUserId = String(raw.giftUserId || "").trim();
  const giftOk = /^\d{16,20}$/.test(giftUserId);
  const { uniqueCodes } = require("../shop/mcGiftcards") as typeof import("../shop/mcGiftcards");
  const giftCodes = uniqueCodes(raw.giftCodes || raw.giftCardCodes);
  return {
    shopOrderSponsor: sponsor,
    shopOrderKind: kind,
    shopOrderTier: tier || null,
    shopOrderLabel: label,
    shopOrderAmountEur: Math.round(amountEur * 100) / 100,
    shopOrderRefCode: refCode || null,
    shopOrderStatus: "pending",
    shopOrderCompletedAt: null,
    shopOrderCompletedBy: null,
    shopOrderGiftUserId: giftOk ? giftUserId : null,
    shopOrderGiftUserName: giftOk ? String(raw.giftUserName || "").trim().slice(0, 80) || null : null,
    shopOrderGiftCodes: giftCodes,
  };
}

function ticketHasPendingShopOrder(ticket?) {
  return String(ticket?.shopOrderStatus || "") === "pending" && Boolean(ticket?.shopOrderKind);
}

function isShopOrderConfirmPhrase(content?) {
  return ORDER_CONFIRM_RE.test(String(content || ""));
}

function serializeShopOrderFields(doc?) {
  const status = String(doc?.shopOrderStatus || "").trim();
  if (!status && !doc?.shopOrderKind) return null;
  return {
    shopOrderKind: String(doc.shopOrderKind || "").trim() || null,
    shopOrderTier: String(doc.shopOrderTier || "").trim() || null,
    shopOrderLabel: String(doc.shopOrderLabel || "").trim() || null,
    shopOrderAmountEur: Number(doc.shopOrderAmountEur) > 0 ? Number(doc.shopOrderAmountEur) : null,
    shopOrderRefCode: String(doc.shopOrderRefCode || "").trim() || null,
    shopOrderStatus: status || null,
    shopOrderCompletedAt: doc.shopOrderCompletedAt ? new Date(doc.shopOrderCompletedAt).toISOString() : null,
    shopOrderRejectReason: String(doc.shopOrderRejectReason || "").trim() || null,
    shopOrderCampaignId: String(doc.shopOrderCampaignId || "").trim() || null,
    shopOrderGiftUserId: String(doc.shopOrderGiftUserId || "").trim() || null,
    shopOrderGiftUserName: String(doc.shopOrderGiftUserName || "").trim() || null,
    shopOrderSponsor: serializeSponsorDetail(doc.shopOrderSponsor),
  };
}

function serializeSponsorDetail(d?) {
  if (!d || typeof d !== "object" || !d.product) return null;
  const { absoluteMediaUrl } = require("../sponsor/sponsorCampaigns") as typeof import("../sponsor/sponsorCampaigns");
  return {
    product: String(d.product),
    durationDays: d.durationDays ?? null,
    eventsCount: d.eventsCount ?? null,
    extraEveryone: Number(d.extraEveryone) || 0,
    pings: Array.isArray(d.pings) ? d.pings.map((p) => (p ? new Date(p).toISOString() : null)) : [],
    emoji: String(d.emoji || ""),
    newUserPing: d.newUserPing === true,
    title: String(d.title || ""),
    text: String(d.text || ""),
    inviteUrl: String(d.inviteUrl || ""),
    imageUrl: absoluteMediaUrl(d.imageUrl),
    endAt: d.endAt ? new Date(d.endAt).toISOString() : null,
    activated: d.activated !== false,
  };
}

async function grantDonationRoles(member?, tier?) {
  const ids = ROLE_STACK[tier] || [];
  const missing = ids.filter((id) => id && !member.roles.cache.has(id));
  if (!missing.length) return { ok: true, added: [] };
  await member.roles.add(missing, `Shop order ticket · pacchetto ${tier}`);
  return { ok: true, added: missing.map(String) };
}

async function announcePurchase(member?, tier?, client?) {
  const {
    sendDonationPackageAnnounceNow,
  } = require("../../Community/utils/donationPackageSupportersAnnounce") as typeof import("../../Community/utils/donationPackageSupportersAnnounce");
  return sendDonationPackageAnnounceNow(member, tier, { isPurchase: true, client: client || member.client });
}

async function recordReferralFromOrder(client?, ticket?) {
  const buyer = String(ticket.userId || "").trim();
  const kind = String(ticket.shopOrderKind || "");
  try {
    const api = require("../staff/siteStaffReferralApi") as typeof import("../staff/siteStaffReferralApi");
    if (kind === "donazione") {
      const tier = normalizeTier(ticket.shopOrderTier);
      if (!tier) return { ok: false };
      return api.tryRecordReferralSaleFromPending(client, buyer, tier);
    }
    if (kind === "sponsor") {
      return tryRecordSponsorReferral(client, ticket, api);
    }
  } catch (_) {}
  return { ok: false };
}

async function tryRecordSponsorReferral(client?, ticket?, api?) {
  const { SiteDocument, SITE_DOCUMENT_TYPE } = require("../../Community/schemas/communitySchemas") as typeof import("../../Community/schemas/communitySchemas");
  const buyer = String(ticket.userId || "").trim();
  const amountEur = Number(ticket.shopOrderAmountEur) || 0;
  if (!buyer || amountEur <= 0 || !api?.createSale) return { ok: false };

  let staffUserId = "";
  let code = String(ticket.shopOrderRefCode || "").trim();
  const mainGid = String(IDs.guilds?.main || ticket.guildId || "").trim();

  const pending = await api.readPendingReferral(mainGid, buyer).catch(() => null);
  if (pending?.staffUserId) {
    staffUserId = String(pending.staffUserId);
    code = String(pending.code || code || "");
  }
  if (!staffUserId && code) {
    const doc = await SiteDocument.findOne({
      docType: SITE_DOCUMENT_TYPE.STAFF_REFERRAL_CODE || "staff_referral_code",
      boardSlug: code,
    })
      .lean()
      .catch(() => null);
    if (doc?.userId) staffUserId = String(doc.userId);
  }
  if (!staffUserId) return { ok: false, reason: "no_staff" };

  return api.createSale(client, {
    staffUserId,
    buyerUserId: buyer,
    kind: "sponsor",
    amountEur,
    code,
    source: "shop_order_ticket",
    sponsorLabel: String(ticket.shopOrderLabel || ""),
  });
}

async function fulfillShopOrder(client?, ticket?, actor?) {
  if (!ticketHasPendingShopOrder(ticket)) {
    return { ok: false, status: 409, error: "no_pending_order", message: "Nessun ordine in attesa su questo ticket." };
  }
  if (String(ticket.status) === WEB_TICKET_STATUS.CLOSED) {
    return { ok: false, status: 409, error: "closed", message: "Ticket chiuso." };
  }

  const kind = String(ticket.shopOrderKind);
  const tier = normalizeTier(ticket.shopOrderTier);
  const guild = await resolveClientGuild(client, ticket.guildId);
  if (!guild) {
    return { ok: false, status: 503, error: "guild", message: "Guild non disponibile." };
  }
  const giftUserId = String(ticket.shopOrderGiftUserId || "").trim();
  const beneficiaryId = giftUserId || String(ticket.userId || "").trim();
  const member = await getGuildMemberCached(guild, beneficiaryId, { preferFresh: true }).catch(() => null);
  if (!member) {
    return {
      ok: false,
      status: 404,
      error: "member",
      message: giftUserId ? "La persona a cui vuoi regalare non è sul server." : "Utente non trovato sul server.",
    };
  }

  if (kind === "donazione") {
    if (!tier) {
      return { ok: false, status: 400, error: "tier", message: "Pacchetto donazione non riconosciuto." };
    }
    if (giftUserId) {
      try {
        const { giftBlockedForRecipient } = require("../shop/shopPayments") as typeof import("../shop/shopPayments");
        const { getPurchasedDonationTier } = require("../../Community/utils/donationPurchaseStore") as typeof import("../../Community/utils/donationPurchaseStore");
        const giftPurchased = await getPurchasedDonationTier(ticket.guildId, giftUserId).catch(() => null);
        if (giftBlockedForRecipient(giftPurchased, tier)) {
          return {
            ok: false,
            status: 409,
            error: "gift_already_purchased",
            message: "Quella persona ha già acquistato questo pacchetto (o uno superiore).",
          };
        }
      } catch (_) {}
    }
    try {
      await grantDonationRoles(member, tier);
    } catch (err) {
      return {
        ok: false,
        status: 500,
        error: "role_add_failed",
        message: `Non sono riuscito ad assegnare il ruolo: ${err?.message || err}`,
      };
    }
    /* refresh member dopo add */
    const fresh = await getGuildMemberCached(guild, beneficiaryId, { preferFresh: true }).catch(() => member);
    await announcePurchase(fresh || member, tier, client).catch(() => null);
  }

  let giftcardCodeNote = "";
  if (kind === "giftcard") {
    const {
      mintGiftcardCode,
      giftcardAmountForPackId,
      redeemGiftCodesForOrder,
    } = require("../shop/mcGiftcards") as typeof import("../shop/mcGiftcards");
    const amount = giftcardAmountForPackId(tier) || Number(ticket.shopOrderAmountEur) || 0;
    const paymentId = String(ticket.shopOrderPaymentId || "").trim();
    const minted: any = await mintGiftcardCode({
      amountEur: amount,
      buyerUserId: String(ticket.userId || ""),
      orderId: paymentId || String(ticket._id || ""),
      packId: tier,
      mintedBy: String(actor?.userId || "") || null,
      client,
      guildId: ticket.guildId,
    });
    if (!minted?.ok) {
      return {
        ok: false,
        status: 500,
        error: minted?.error || "mint_failed",
        message: minted?.message || "Non sono riuscito a generare il codice giftcard.",
      };
    }
    giftcardCodeNote = ` Il tuo codice giftcard: **\`${minted.code}\`** (valore ${amount.toLocaleString("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €). Conservalo: serve al checkout store.`;
    try {
      if (paymentId) {
        const { ShopPayment } = require("../../Community/schemas/shopPaymentSchema") as typeof import("../../Community/schemas/shopPaymentSchema");
        await ShopPayment.updateOne({ _id: paymentId }, { $set: { issuedGiftCode: minted.code } }).catch(() => null);
      }
    } catch (_) {}
    if (paymentId) {
      await redeemGiftCodesForOrder(paymentId, String(ticket.userId || "")).catch(() => null);
    }
  }

  if (kind === "mc_pack") {
    const paymentId = String(ticket.shopOrderPaymentId || "").trim();
    if (paymentId) {
      const { redeemGiftCodesForOrder } = require("../shop/mcGiftcards") as typeof import("../shop/mcGiftcards");
      await redeemGiftCodesForOrder(paymentId, String(ticket.userId || "")).catch(() => null);
    }
  }

  let sponsorNote = "";
  if (kind === "sponsor" && ticket.shopOrderSponsor?.product) {
    const { createCampaignFromTicket } = require("../sponsor/sponsorCampaigns") as typeof import("../sponsor/sponsorCampaigns");
    const made: any = await createCampaignFromTicket(client, ticket, actor).catch((err) => ({ ok: false, message: String(err?.message || err) }));
    if (made?.ok && made.campaign) {
      ticket.shopOrderCampaignId = String(made.campaign._id);
      ticket.shopOrderSponsor = {
        ...ticket.shopOrderSponsor,
        endAt: made.campaign.endAt || null,
        activated: made.activated !== false,
      };
      ticket.markModified?.("shopOrderSponsor");
      sponsorNote =
        made.activated === false
          ? " Il bot non è riuscito a creare tutto da solo: lo staff lo sistema dalla pagina Ordini."
          : sponsorReadyText(made.campaign);
    } else {
      sponsorNote = " Non sono riuscito ad attivare la sponsor in automatico: lo staff la sistema a mano.";
    }
  }

  await recordReferralFromOrder(client, ticket).catch(() => null);

  ticket.shopOrderStatus = "completed";
  ticket.shopOrderCompletedAt = new Date();
  ticket.shopOrderCompletedBy = String(actor?.userId || "");
  await ticket.save();

  const staffName = displayNameForMember(actor?.member) || "Staff";
  const label = String(ticket.shopOrderLabel || tier || kind);
  const amount = Number(ticket.shopOrderAmountEur);
  const amountTxt = Number.isFinite(amount)
    ? `${amount.toLocaleString("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`
    : "";
  const who = actor?.auto ? "Pagamento PayPal ricevuto" + (actor?.payerName ? ` da ${actor.payerName}` : "") : "";
  const giftName = String(ticket.shopOrderGiftUserName || ticket.shopOrderGiftUserId || "").trim();
  const giftBit = giftUserId ? ` (regalo a **${giftName || giftUserId}**)` : "";
  let sysText =
    kind === "donazione"
      ? (who ? `${who}: pacchetto **${label}** assegnato in automatico` : `Ordine completato da **${staffName}**: pacchetto **${label}** assegnato`) +
        giftBit +
        (amountTxt ? ` (${amountTxt})` : "") +
        `. Grazie per l’acquisto!`
      : kind === "giftcard"
        ? (who ? `${who}: giftcard **${label}**` : `Ordine completato da **${staffName}**: giftcard **${label}**`) +
          (amountTxt ? ` · ${amountTxt}` : "") +
          `. Grazie!` +
          giftcardCodeNote
        : kind === "mc_pack"
          ? (who ? `${who}: ordine store **${label}**` : `Pagamento verificato da **${staffName}**: **${label}**`) +
            (amountTxt ? ` · ${amountTxt}` : "") +
            `. Grazie! Lo staff consegna il pack in-game.`
          : (who ? `${who}: **${label}**` : `Pagamento verificato da **${staffName}**: **${label}**`) +
            (amountTxt ? ` · ${amountTxt}` : "") +
            `. Grazie!` +
            (sponsorNote || " Lo staff procede con l’attivazione della sponsor.");

  try {
    const { syncOrderFromTicket } = require("../shop/shopPayments") as typeof import("../shop/shopPayments");
    await syncOrderFromTicket(ticket, "paid");
    require("../sponsor/sponsorCampaigns").notifySalesChanged();
  } catch (_) {}

  const sys = await createSystemMessage(ticket, sysText);
  const serialized = serializeTicket(ticket);
  emitTicketEvent({ type: "web_ticket_message", ticketId: serialized.id, message: sys, ticket: serialized });
  emitTicketEvent({ type: "web_ticket_updated", ticket: serialized });

  return { ok: true, ticket, systemMessage: sys };
}

function sponsorReadyText(c?) {
  const until = c?.endAt
    ? ` Resta attiva fino al **${new Date(c.endAt).toLocaleDateString("it-IT", { day: "numeric", month: "long" })}**.`
    : "";
  if (c?.product === "channel") return ` Il tuo canale è online${c.channelId ? `: <#${c.channelId}>` : ""}.${until}`;
  if (c?.product === "blog") return ` Il tuo post nel blog è online.${until}`;
  if (c?.product === "website") return ` Il tuo pop-up è già online in tutte le pagine del sito.${until}`;
  if (c?.product === "events") return ` Lo staff ti inserisce nelle prossime serate e negli eventi.${until}`;
  return until;
}

async function rejectShopOrder(client?, ticket?, actor?, reason?) {
  if (!ticketHasPendingShopOrder(ticket)) {
    return { ok: false, status: 409, error: "no_pending_order", message: "Nessun ordine in attesa su questo ticket." };
  }
  const why = String(reason || "").trim().slice(0, 300);
  ticket.shopOrderStatus = "rejected";
  ticket.shopOrderRejectReason = why || null;
  ticket.shopOrderCompletedAt = new Date();
  ticket.shopOrderCompletedBy = String(actor?.userId || "");
  await ticket.save();
  try {
    const { syncOrderFromTicket } = require("../shop/shopPayments") as typeof import("../shop/shopPayments");
    await syncOrderFromTicket(ticket, "cancelled");
    require("../sponsor/sponsorCampaigns").notifySalesChanged();
  } catch (_) {}
  const staffName = displayNameForMember(actor?.member) || "Staff";
  const sys = await createSystemMessage(
    ticket,
    `Pagamento non trovato da **${staffName}**` + (why ? `: ${why}` : ".") + " Rispondi qui se pensi sia un errore.",
  );
  const serialized = serializeTicket(ticket);
  emitTicketEvent({ type: "web_ticket_message", ticketId: serialized.id, message: sys, ticket: serialized });
  emitTicketEvent({ type: "web_ticket_updated", ticket: serialized });
  return { ok: true, ticket, systemMessage: sys };
}

async function handleSiteWebTicketsShopOrderConfirmPost(client?, req?, res?) {
  const { resolveMemberOrStaff, loadTicketForActor } = require("./ticketCommands") as typeof import("./ticketCommands");
  const actor = await resolveMemberOrStaff(client, req, { needStaff: true });
  if (!actor.ok) {
    return res.status(actor.status).json({ ok: false, error: actor.error, message: actor.message });
  }
  if (!actor.isStaff) {
    return res.status(403).json({ ok: false, error: "forbidden", message: "Solo lo staff può confermare l’ordine." });
  }
  const loaded = await loadTicketForActor(req.params?.ticketId, actor);
  if (!loaded.ok) {
    return res.status(loaded.status).json({ ok: false, error: loaded.error, message: loaded.message });
  }
  const ticket = loaded.ticket;
  if (!memberCanAccessTicketCategory(actor.member, String(ticket.category || "high"))) {
    return res.status(403).json({ ok: false, error: "forbidden", message: "Non hai accesso a questa categoria." });
  }
  const perms = buildTicketPermissions(actor.member, ticket, actor.userId, {
    isOwner: loaded.isOwner,
    isAdded: loaded.isAdded,
  });
  const claimer = String(ticket.claimedBy || "").trim();
  /* pagamenti: confermare o rifiutare è solo dell'High Staff */
  void perms;
  void claimer;
  if (!memberIsHighStaff(actor.member)) {
    return res.status(403).json({
      ok: false,
      error: "forbidden",
      message: "Solo l’High Staff può confermare o rifiutare un pagamento.",
    });
  }

  const result: any =
    String(req.body?.action || "") === "reject"
      ? await rejectShopOrder(client, ticket, actor, req.body?.reason)
      : await fulfillShopOrder(client, ticket, actor);
  if (!result.ok) {
    return res.status(result.status || 400).json({
      ok: false,
      error: result.error,
      message: result.message,
    });
  }

  const outTicket = serializeTicketForActor(actor, result.ticket, {
    isOwner: false,
    isAdded: false,
  });
  return res.status(200).json({
    ok: true,
    ticket: outTicket,
    message: result.systemMessage,
  });
}

/** Se lo staff scrive la frase di conferma, completa l’ordine (dopo il messaggio). */
async function maybeFulfillShopOrderFromStaffMessage(client?, ticket?, actor?, content?) {
  if (!ticketHasPendingShopOrder(ticket)) return null;
  if (!isShopOrderConfirmPhrase(content)) return null;
  if (!actor?.isStaff || !memberIsHighStaff(actor.member)) return null;
  return fulfillShopOrder(client, ticket, actor);
}

export = {
  normalizeShopOrderFromBody,
  ticketHasPendingShopOrder,
  isShopOrderConfirmPhrase,
  serializeShopOrderFields,
  fulfillShopOrder,
  rejectShopOrder,
  handleSiteWebTicketsShopOrderConfirmPost,
  maybeFulfillShopOrderFromStaffMessage,
};

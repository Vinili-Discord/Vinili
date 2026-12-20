/**
 * API giftcard MC: mint staff, preview codici, lista miei codici.
 */
const IDs = require("../../Config/ids") as typeof import("../../Config/ids");
const {
  mintGiftcardCode,
  listGiftcardsForUser,
  previewGiftCodes,
  giftcardAmountForPackId,
  mcPackPrice,
  voidGiftcardCode,
  GIFTCARD_EUR,
} = require("./mcGiftcards") as typeof import("./mcGiftcards");

function json(res?, status?, body?) {
  return res.status(status).json(body);
}

async function handleGiftcardPreviewPost(client?, req?, res?) {
  try {
    const { resolveMemberOrStaff } = require("../tickets/ticketCommands") as typeof import("../tickets/ticketCommands");
    const actor: any = await resolveMemberOrStaff(client, req);
    if (!actor.ok) return json(res, actor.status, { ok: false, error: actor.error, message: actor.message });
    const packId = String(req.body?.packId || req.body?.tier || "").trim();
    const listPrice = packId ? mcPackPrice(packId) : null;
    const preview: any = await previewGiftCodes(req.body?.giftCodes || req.body?.codes, {
      orderId: req.body?.orderId || null,
    });
    if (!preview.ok) return json(res, 400, { ok: false, error: preview.error, message: preview.message });
    const creditEur = Number(preview.creditEur) || 0;
    const dueEur =
      listPrice == null ? null : Math.round(Math.max(0, Number(listPrice) - creditEur) * 100) / 100;
    return json(res, 200, {
      ok: true,
      codes: preview.codes,
      cards: preview.cards,
      creditEur,
      listPrice,
      dueEur,
    });
  } catch (err) {
    global.logger?.error?.("[giftcard] preview:", err);
    return json(res, 500, { ok: false, error: "internal", message: "Errore interno." });
  }
}

async function handleMyGiftcardsGet(client?, req?, res?) {
  try {
    const { resolveMemberOrStaff } = require("../tickets/ticketCommands") as typeof import("../tickets/ticketCommands");
    const actor: any = await resolveMemberOrStaff(client, req);
    if (!actor.ok) return json(res, actor.status, { ok: false, error: actor.error, message: actor.message });
    const cards = await listGiftcardsForUser(actor.userId);
    return json(res, 200, { ok: true, cards });
  } catch (err) {
    global.logger?.error?.("[giftcard] mine:", err);
    return json(res, 500, { ok: false, error: "internal", message: "Errore interno." });
  }
}

async function handleStaffGiftcardsPost(client?, req?, res?) {
  try {
    const { assertWebsiteStaffAccess, normalizeHeaderSecret } = require("../staff/siteStaffAccessApi") as typeof import("../staff/siteStaffAccessApi");
    const token = normalizeHeaderSecret(req.headers?.authorization);
    const access: any = await assertWebsiteStaffAccess(client, token, { req });
    if (!access?.ok) return json(res, access?.status || 403, access);
    const { memberIsHighStaffEligible } = require("../../Staff/utils/staffRoleHierarchy") as typeof import("../../Staff/utils/staffRoleHierarchy");
    if (!memberIsHighStaffEligible(access.member)) {
      return json(res, 403, { ok: false, error: "forbidden", message: "Solo High Staff può generare giftcard." });
    }
    const action = String(req.body?.action || "mint").trim();
    if (action === "void") {
      const out: any = await voidGiftcardCode(req.body?.code, access.member?.id);
      if (!out.ok) return json(res, 400, out);
      return json(res, 200, { ok: true, card: out.card });
    }
    const packId = String(req.body?.packId || "").trim();
    let amountEur = giftcardAmountForPackId(packId);
    if (amountEur == null) {
      amountEur = Math.round(Number(req.body?.amountEur) * 100) / 100;
    }
    if (!Number.isFinite(amountEur) || amountEur <= 0) {
      return json(res, 400, {
        ok: false,
        error: "amount",
        message: "Indica un pack gift-* o un importo valido.",
        packs: Object.keys(GIFTCARD_EUR),
      });
    }
    const buyerUserId = String(req.body?.buyerUserId || "").trim() || null;
    const minted: any = await mintGiftcardCode({
      amountEur,
      buyerUserId,
      packId: packId || `gift-${amountEur}`,
      mintedBy: String(access.member?.id || ""),
      note: String(req.body?.note || "").trim().slice(0, 200) || null,
      client,
      guildId: IDs.guilds?.main,
    });
    if (!minted.ok) return json(res, 500, minted);
    return json(res, 200, { ok: true, code: minted.code, card: minted.card });
  } catch (err) {
    global.logger?.error?.("[giftcard] staff:", err);
    return json(res, 500, { ok: false, error: "internal", message: "Errore interno." });
  }
}

async function handleStaffGiftcardsGet(client?, req?, res?) {
  try {
    const { assertWebsiteStaffAccess, normalizeHeaderSecret } = require("../staff/siteStaffAccessApi") as typeof import("../staff/siteStaffAccessApi");
    const token = normalizeHeaderSecret(req.headers?.authorization);
    const access: any = await assertWebsiteStaffAccess(client, token, { req });
    if (!access?.ok) return json(res, access?.status || 403, access);
    const { memberIsHighStaffEligible } = require("../../Staff/utils/staffRoleHierarchy") as typeof import("../../Staff/utils/staffRoleHierarchy");
    if (!memberIsHighStaffEligible(access.member)) {
      return json(res, 403, { ok: false, error: "forbidden", message: "Solo High Staff." });
    }
    return json(res, 200, {
      ok: true,
      packs: Object.entries(GIFTCARD_EUR).map(([id, amountEur]) => ({ id, amountEur, label: `Giftcard €${amountEur}` })),
    });
  } catch (err) {
    return json(res, 500, { ok: false, error: "internal", message: "Errore interno." });
  }
}

export = {
  handleGiftcardPreviewPost,
  handleMyGiftcardsGet,
  handleStaffGiftcardsPost,
  handleStaffGiftcardsGet,
};

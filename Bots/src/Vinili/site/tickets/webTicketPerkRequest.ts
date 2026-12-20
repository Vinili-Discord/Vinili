/**
 * Ticket Perks dal sito: selfie, follower o supporter.
 * All'apertura l'utente sceglie il tipo e manda la prova.
 * Alla conferma lo staff il bot assegna il ruolo. Il selfie dà il ruolo Verified, uguale per tutti.
 */
const IDs = require("../../Config/ids") as typeof import("../../Config/ids");
const { WEB_TICKET_STATUS } = require("../../../MultiGuild/tickets/data/siteWebTicketSchemas") as typeof import("../../../MultiGuild/tickets/data/siteWebTicketSchemas");
const { createSystemMessage, emitTicketEvent } = require("./ticketNotify") as typeof import("./ticketNotify");
const { serializeTicketForActor, serializeTicket } = require("./ticketSerialize") as typeof import("./ticketSerialize");
const { memberCanAccessTicketCategory, resolveClientGuild } = require("./ticketStaffAccess") as typeof import("./ticketStaffAccess");
const { displayNameForMember } = require("./ticketNames") as typeof import("./ticketNames");
const { getGuildMemberCached } = require("../../../shared/discord/interactionEntityCache") as typeof import("../../../shared/discord/interactionEntityCache");

const PERK_KINDS = Object.freeze({
  selfie: "selfie",
  follower: "follower",
  supporter: "supporter",
});

const PERK_LABELS = Object.freeze({
  selfie: "Verifica selfie",
  follower: "Ruolo Follower",
  supporter: "Ruolo Supporter",
});

const VERIFIED_ROLE = Object.freeze({
  id: String(IDs.roles?.Verified || IDs.roles?.Verificato || ""),
  label: "Verified",
});

function normalizePerkKind(value?) {
  const kind = String(value || "").trim().toLowerCase();
  return PERK_KINDS[kind] ? kind : "";
}

function perkFieldsFromBody(body?, category?) {
  if (String(category || "") !== "perks") return null;
  const perkKind = normalizePerkKind(body?.perkKind);
  if (!perkKind) return { error: "perk_required", message: "Scegli se serve la verifica selfie, il ruolo Follower o il ruolo Supporter." };
  return {
    perkKind,
    perkStatus: "pending",
    perkRoleKey: perkKind === "selfie" ? null : perkKind,
    perkRoleId: null,
  };
}

function serializePerkRequestFields(doc?) {
  const perkKind = normalizePerkKind(doc?.perkKind);
  if (!perkKind) return null;
  return {
    perkKind,
    perkLabel: PERK_LABELS[perkKind] || perkKind,
    perkStatus: String(doc?.perkStatus || "").trim() || null,
    perkRoleKey: String(doc?.perkRoleKey || "").trim() || null,
    perkRoleLabel: roleLabel(doc?.perkRoleKey),
    perkCompletedAt: doc?.perkCompletedAt ? new Date(doc.perkCompletedAt).toISOString() : null,
    perkRejectReason: String(doc?.perkRejectReason || "").trim() || null,
  };
}

function roleLabel(roleKey?) {
  const key = String(roleKey || "").trim();
  if (key === "follower") return "Follower";
  if (key === "supporter") return "Supporter";
  if (key === "selfie" || key === "he" || key === "she" || key === "they") return VERIFIED_ROLE.label;
  return "";
}

function perkWelcomeText(ticketNumber?, perkKind?) {
  const label = PERK_LABELS[perkKind] || "Perks";
  if (perkKind === "selfie") {
    return `Ticket #${ticketNumber} aperto · ${label}. Lo staff controlla la prova e, alla conferma, il bot assegna il ruolo Verified.`;
  }
  return `Ticket #${ticketNumber} aperto · ${label}. Lo staff controlla la prova e, alla conferma, il bot assegna il ruolo.`;
}

async function fulfillPerkRequest(client?, ticket?, actor?, roleKey?) {
  if (!ticket || normalizePerkKind(ticket.perkKind) === "" || String(ticket.perkStatus || "") !== "pending") {
    return { ok: false, status: 409, error: "no_pending_perk", message: "Nessuna richiesta perk in attesa su questo ticket." };
  }
  if (String(ticket.status) === WEB_TICKET_STATUS.CLOSED) {
    return { ok: false, status: 409, error: "closed", message: "Ticket chiuso." };
  }
  const kind = normalizePerkKind(ticket.perkKind);
  let chosen = String(roleKey || "").trim().toLowerCase();
  let roleId = "";
  let label = "";
  if (kind === "selfie") {
    chosen = "selfie";
    roleId = VERIFIED_ROLE.id;
    label = VERIFIED_ROLE.label;
    if (!roleId) {
      return { ok: false, status: 500, error: "role_missing", message: "Ruolo Verified non configurato." };
    }
  } else {
    chosen = kind;
    roleId = String(kind === "follower" ? IDs.roles?.Follower : IDs.roles?.SocialSupporter || "").trim();
    label = kind === "follower" ? "Follower" : "Supporter";
    if (!roleId) {
      return { ok: false, status: 500, error: "role_missing", message: "Ruolo non configurato." };
    }
  }

  const guild = await resolveClientGuild(client, ticket.guildId);
  if (!guild) return { ok: false, status: 503, error: "guild", message: "Guild non disponibile." };
  const member = await getGuildMemberCached(guild, String(ticket.userId || ""), { preferFresh: true }).catch(() => null);
  if (!member) return { ok: false, status: 404, error: "member", message: "Utente non trovato sul server." };

  const already = member.roles?.cache?.has?.(roleId);
  if (!already) {
    const added = await member.roles.add(roleId, `Ticket Perks · ${label}`).then(() => true).catch(() => false);
    if (!added) {
      return { ok: false, status: 502, error: "role_failed", message: "Non sono riuscito ad assegnare il ruolo. Riprova." };
    }
  }
  if (kind === "selfie") {
    const legacy = ["1544830810358685728", "1544830813135315014"].filter((id) => id !== roleId && member.roles?.cache?.has?.(id));
    if (legacy.length) await member.roles.remove(legacy, `Ticket Perks · ${label}`).catch(() => null);
  }

  ticket.perkStatus = "completed";
  ticket.perkRoleKey = chosen;
  ticket.perkRoleId = roleId;
  ticket.perkCompletedAt = new Date();
  ticket.perkCompletedBy = String(actor?.userId || "");
  ticket.perkRejectReason = null;
  await ticket.save();

  const staffName = displayNameForMember(actor?.member) || "Staff";
  const sys = await createSystemMessage(
    ticket,
    already
      ? `**${staffName}** ha confermato la richiesta. Avevi già il ruolo **${label}**.`
      : `**${staffName}** ha confermato la richiesta. Ti ho assegnato il ruolo **${label}**.`,
  );
  const serialized = serializeTicket(ticket);
  emitTicketEvent({ type: "web_ticket_message", ticketId: serialized.id, message: sys, ticket: serialized });
  emitTicketEvent({ type: "web_ticket_updated", ticket: serialized });
  return { ok: true, ticket, systemMessage: sys };
}

async function rejectPerkRequest(ticket?, actor?, reason?) {
  if (!ticket || !normalizePerkKind(ticket.perkKind) || String(ticket.perkStatus || "") !== "pending") {
    return { ok: false, status: 409, error: "no_pending_perk", message: "Nessuna richiesta perk in attesa su questo ticket." };
  }
  const why = String(reason || "").trim().slice(0, 300);
  ticket.perkStatus = "rejected";
  ticket.perkRejectReason = why || null;
  ticket.perkCompletedAt = new Date();
  ticket.perkCompletedBy = String(actor?.userId || "");
  await ticket.save();
  const staffName = displayNameForMember(actor?.member) || "Staff";
  const sys = await createSystemMessage(
    ticket,
    `**${staffName}** non ha confermato la prova` + (why ? `: ${why}.` : ".") + " Puoi rispondere qui se pensi sia un errore.",
  );
  const serialized = serializeTicket(ticket);
  emitTicketEvent({ type: "web_ticket_message", ticketId: serialized.id, message: sys, ticket: serialized });
  emitTicketEvent({ type: "web_ticket_updated", ticket: serialized });
  return { ok: true, ticket, systemMessage: sys };
}

async function handleSiteWebTicketsPerkConfirmPost(client?, req?, res?) {
  const { resolveMemberOrStaff, loadTicketForActor } = require("./ticketCommands") as typeof import("./ticketCommands");
  const actor = await resolveMemberOrStaff(client, req, { needStaff: true });
  if (!actor.ok) {
    return res.status(actor.status).json({ ok: false, error: actor.error, message: actor.message });
  }
  if (!actor.isStaff) {
    return res.status(403).json({ ok: false, error: "forbidden", message: "Solo lo staff può confermare la richiesta." });
  }
  const loaded = await loadTicketForActor(req.params?.ticketId, actor);
  if (!loaded.ok) {
    return res.status(loaded.status).json({ ok: false, error: loaded.error, message: loaded.message });
  }
  const ticket = loaded.ticket;
  if (String(ticket.category || "") !== "perks" || !memberCanAccessTicketCategory(actor.member, "perks")) {
    return res.status(403).json({ ok: false, error: "forbidden", message: "Non hai accesso ai ticket Perks." });
  }

  const result =
    String(req.body?.action || "") === "reject"
      ? await rejectPerkRequest(ticket, actor, req.body?.reason)
      : await fulfillPerkRequest(client, ticket, actor, req.body?.roleKey);
  if (!result.ok) {
    return res.status(result.status || 400).json({
      ok: false,
      error: result.error,
      message: result.message,
    });
  }
  const outTicket = serializeTicketForActor(actor, result.ticket, { isOwner: false, isAdded: false });
  return res.status(200).json({ ok: true, ticket: outTicket, message: result.systemMessage });
}

export = {
  perkFieldsFromBody,
  serializePerkRequestFields,
  perkWelcomeText,
  handleSiteWebTicketsPerkConfirmPost,
};

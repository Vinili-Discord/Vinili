/** Candidature: accettazione e pex del candidato. */
const IDs = require("../../../Config/ids") as typeof import("../../../Config/ids");
const { getGuildChannelCached, getGuildMemberCached } = require("../../../../shared/discord/interactionEntityCache") as typeof import("../../../../shared/discord/interactionEntityCache");
const { getOrCreateStaffDoc, deleteThreadForMessage, ensureStaff } = require("../../../Staff/utils/staffDocUtils") as typeof import("../../../Staff/utils/staffDocUtils");
const { clearStaffPendingPurgeAt } = require("../../../Community/services/userLeaveBackupService") as typeof import("../../../Community/services/userLeaveBackupService");
const { sendPartnerManagerWelcome, sendHelperWelcome, sendBloggerWelcome } = require("../../../Staff/utils/staffWelcomeMessages") as typeof import("../../../Staff/utils/staffWelcomeMessages");
const { HELPER_ROLE_ID, PARTNER_MANAGER_ROLE_ID, BLOGGER_ROLE_ID, MC_HELPER_ROLE_ID, normalizeApplicationType, getTargetRoleIdByType } = require("./candidatureEligibility") as typeof import("./candidatureEligibility");
const { APPLICATION_ACCEPTED_COLOR, applicationTypeLabel, setApplicationMessageStatusColor } = require("./candidatureEmbeds") as typeof import("./candidatureEmbeds");

const candidatePexLocks = new Set();

async function sendCandidatePexWelcome(guild?, member?, targetRoleId?, type?) {
  try {
    const appType = normalizeApplicationType(type);
    if (appType === "mchelper" || String(targetRoleId) === String(HELPER_ROLE_ID)) {
      const staffChat =
        guild.channels.cache.get(IDs.channels.staffChat) ||
        (await getGuildChannelCached(guild, IDs.channels.staffChat));
      await sendHelperWelcome(staffChat, member);
      return;
    }
    if (String(targetRoleId) === String(PARTNER_MANAGER_ROLE_ID)) {
      await sendPartnerManagerWelcome(guild.client, member);
      return;
    }
    if (BLOGGER_ROLE_ID && String(targetRoleId) === String(BLOGGER_ROLE_ID)) {
      await sendBloggerWelcome(guild.client, member);
    }
  } catch (err) {
    global.logger?.warn?.("[candidature] welcome failed:", err?.message || err);
  }
}

async function sendCandidatePexLog(guild?, member?, targetRoleId?, roleBeforeId?, reason?) {
  const { sendPexDepexLog } = require("../../../Staff/events/interaction/resocontoHandlers") as typeof import("../../../Staff/events/interaction/resocontoHandlers");
  await sendPexDepexLog(
    guild,
    "pex",
    member.user || member,
    roleBeforeId,
    targetRoleId,
    reason,
  ).catch((err?) => {
    global.logger?.warn?.("[candidature] pex log failed:", err?.message || err);
  });
}

async function ensureMemberHasRole(guild?, userId?, roleId?, failMsg?) {
  const id = String(roleId || "").trim();
  if (!id) return null;
  const member = guild.members.cache.get(String(userId)) || (await getGuildMemberCached(guild, String(userId)));
  if (!member) return "Utente non trovato nel server.";
  if (member.roles.cache.has(id)) return null;
  const ok = await member.roles
    .add(id)
    .then(() => true)
    .catch(() => false);
  if (ok) return null;
  const refreshed = await getGuildMemberCached(guild, String(userId), { preferFresh: true }).catch(() => null);
  if (refreshed?.roles?.cache?.has?.(id)) return null;
  return failMsg || "Impossibile assegnare il ruolo target.";
}

async function completeCandidatePexAfterRole(guild?, member?, type?, reason?, sourceMessage?, opts: Record<string, any> = {}) {
  const appType = normalizeApplicationType(type);
  const targetRoleId = getTargetRoleIdByType(appType);
  const roleBeforeId = String(IDs.roles.Member || "");
  const recovery = Boolean(opts.recovery);

  if (!recovery && targetRoleId) {
    const profileDoc = await getOrCreateStaffDoc(guild.id, member.id);
    const s = ensureStaff(profileDoc);
    if (!Array.isArray(s.rolesHistory)) s.rolesHistory = [];
    s.rolesHistory.push({
      oldRole: roleBeforeId,
      newRole: String(targetRoleId),
      reason: String(reason || "").trim(),
      date: new Date(),
    });
    profileDoc.markModified("staff");
    await profileDoc.save();
    await clearStaffPendingPurgeAt(guild.id, member.id);
  }

  if (targetRoleId) {
    await sendCandidatePexLog(guild, member, targetRoleId, roleBeforeId, reason);
    try {
      const { notifyStaffPexDepex, memberDisplayName } = require("../siteStaffEventNotifications") as typeof import("../siteStaffEventNotifications");
      void notifyStaffPexDepex({
        guild,
        kind: "pex",
        targetUserId: member.id,
        targetName: memberDisplayName(member, member.user, member.id),
        oldRoleId: roleBeforeId,
        newRoleId: String(targetRoleId),
        reason: String(reason || "").trim(),
        actorUserId: String(opts.decidedBy || ""),
        actorName: String(opts.decidedByName || "Staff").trim(),
        sourceHint: `candidature-pex:${member.id}:${String(sourceMessage?.id || "")}`,
      }).catch(() => 0);
    } catch (_) {}
  }
  await sendCandidatePexWelcome(guild, member, targetRoleId, appType);

  if (sourceMessage) {
    await setApplicationMessageStatusColor(
      sourceMessage,
      APPLICATION_ACCEPTED_COLOR,
      String(opts.decidedBy || ""),
      String(opts.decidedByName || ""),
    );
    await deleteThreadForMessage(guild, sourceMessage);
  }

  try {
    const { enqueueSiteInAppNotification } = require("../../notifications/siteInAppNotificationsService") as typeof import("../../notifications/siteInAppNotificationsService");
    const label = applicationTypeLabel(appType);
    const msgId = String(sourceMessage?.id || "");
    const openUrl = msgId
      ? `/candidature/?chat=${encodeURIComponent(`candidature:${msgId}`)}`
      : "/candidature/";
    const body =
      appType === "blogger"
        ? `La tua candidatura è stata accettata: ora sei ${label}.`
        : `La tua candidatura è stata accettata: ora hai accesso come ${label}. Controlla i messaggi di benvenuto inviati nello staff.`;
    await enqueueSiteInAppNotification({
      guildId: guild.id,
      userId: member.id,
      title: recovery ? "Candidatura accettata (recupero)" : "Candidatura accettata",
      body,
      kind: "workflow_decision",
      channel: "personal",
      openUrl,
      dedupeKey: `cand-pex-${appType}-${member.id}-${msgId}${recovery ? "-recovery" : ""}`,
      dedupeWindowMs: 86_400_000,
      replaceDedupe: true,
    });
  } catch (_) {}
}

async function applyCandidatePex(guild?, actor?, type?, userId?, reason?, sourceMessage?) {
  const appType = normalizeApplicationType(type);
  const targetRoleId = getTargetRoleIdByType(appType);
  if (!targetRoleId) return "Ruolo target non configurato.";

  const member = guild.members.cache.get(String(userId)) || (await getGuildMemberCached(guild, String(userId)));
  if (!member) return "Utente non trovato nel server.";

  const alreadyHelper = member.roles.cache.has(String(targetRoleId));
  if (alreadyHelper && appType !== "mchelper") {
    await completeCandidatePexAfterRole(guild, member, appType, reason, sourceMessage, {
      recovery: true,
      decidedBy: String(actor?.id || actor || ""),
      decidedByName: String(actor?.displayName || actor?.username || actor?.globalName || ""),
    });
    return `Utente già pexato su quel ruolo: ho reinviato pex e benvenuto.`;
  }

  if (!alreadyHelper) {
    const err = await ensureMemberHasRole(
      guild,
      userId,
      targetRoleId,
      appType === "helper" ? "Impossibile assegnare il ruolo Discord Staff." : "Impossibile assegnare il ruolo Helper.",
    );
    if (err) return err;
  }

  if (appType === "mchelper") {
    const sideId = String(MC_HELPER_ROLE_ID || IDs.roles.McHelper || "").trim();
    if (!sideId) return "Ruolo Helper MC non configurato.";
    const err = await ensureMemberHasRole(
      guild,
      userId,
      sideId,
      "Ruolo Helper assegnato, ma non sono riuscito ad aggiungere il ruolo Minecraft.",
    );
    if (err) return err;
  }

  await completeCandidatePexAfterRole(guild, member, appType, reason, sourceMessage, {
    recovery: alreadyHelper,
    decidedBy: String(actor?.id || actor || ""),
    decidedByName: String(actor?.displayName || actor?.username || actor?.globalName || ""),
  });
  return `Pex completato per <@${member.id}>.`;
}

export = { applyCandidatePex };

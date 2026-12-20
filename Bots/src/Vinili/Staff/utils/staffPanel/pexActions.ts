const IDs = require("../../../Config/ids") as typeof import("../../../Config/ids");
const { getOrCreateStaffDoc, ensureStaff, applyStaffLadderTrackResetToObject } = require("../staffDocUtils") as typeof import("../staffDocUtils");
const { initPartnerManagerFieldsIfMissing } = require("../staffPmUtils") as typeof import("../staffPmUtils");
const { getStaffRoleEmojiByRoleId } = require("../../../Community/utils/staffRoleEmoji") as typeof import("../../../Community/utils/staffRoleEmoji");
const { getGuildChannelCached } = require("../../../../shared/discord/interactionEntityCache") as typeof import("../../../../shared/discord/interactionEntityCache");
const { memberHasStaffRole } = require("../../../Community/utils/staffListUtils") as typeof import("../../../Community/utils/staffListUtils");
const { clearStaffPendingPurgeAt } = require("../../../Community/services/userLeaveBackupService") as typeof import("../../../Community/services/userLeaveBackupService");
const { resolveStaffPexDepexChannel } = require("../staffChannelUtils") as typeof import("../staffChannelUtils");
const { E } = require("../../../../shared/emojis/emojiCatalog") as typeof import("../../../../shared/emojis/emojiCatalog");
const {
  ROLE_MEMBER,
  ROLE_PARTNER_MANAGER,
  ROLE_BLOGGER,
  ROLE_STAFF,
  STAFF_LADDER_ROLES,
  pushRolesHistoryWithActor,
  mirrorTrackHistory,
  firePexDepexSiteNotif,
  ensureRoleState,
  createMemberResolver,
  applyPexSideEffects,
  getHighestLadderRole,
  resolveGuildActorMember,
  assertStaffCareerHierarchy,
  getNextLadderRoleId,
} = require("./helpers") as typeof import("./helpers");

async function runProspectStaffPex(guild?, client?, targetUser?, actorUser?, reason?, targetRoleId = ROLE_STAFF) {
  if (String(targetUser.id) === String(actorUser.id)) {
    return { ok: false, message: `${E.VC_Attention} Non puoi usare questa azione su te stesso.` };
  }
  const resolveMember = createMemberResolver(guild);
  const member = await resolveMember(targetUser.id);
  if (!member) {
    return { ok: false, message: `${E.VC_Attention} Utente non trovato nel server.` };
  }
  if (getHighestLadderRole(member)) {
    return {
      ok: false,
      message:
        `${E.VC_Attention} L'utente ha già un ruolo nella scala staff. Usa **Pex** da **Gestione** sul sito staff.`,
    };
  }
  const roleAfter = String(targetRoleId || "");
  if (!roleAfter || !STAFF_LADDER_ROLES.includes(roleAfter)) {
    return { ok: false, message: `${E.vegax} Ruolo target non valido per il PEX iniziale staff.` };
  }
  /* staffCareerRankGuard1 */
  {
    const actorMember = await resolveGuildActorMember(guild, actorUser);
    const rankGate = assertStaffCareerHierarchy(actorMember, member, { destinationRoleId: roleAfter });
    if (!rankGate.ok) return rankGate;
  }
  const roleAfterName = guild.roles.cache.get(roleAfter)?.name || roleAfter;
  if (member.roles.cache.has(roleAfter)) {
    return { ok: false, message: `${E.VC_Attention} L'utente ha già il ruolo ${roleAfterName}.` };
  }
  if (ROLE_MEMBER && !member.roles.cache.has(ROLE_MEMBER)) {
    return {
      ok: false,
      message:
        `${E.VC_Attention} Per la prima promozione serve il ruolo **Member** sull'utente.`,
    };
  }
  const roleBeforeForHistory =
    getHighestLadderRole(member) ||
    (ROLE_PARTNER_MANAGER && member.roles.cache.has(ROLE_PARTNER_MANAGER) ? ROLE_PARTNER_MANAGER : "") ||
    ROLE_MEMBER ||
    "";
  const staffChat =
    guild.channels.cache.get(IDs.channels?.staffChat) ||
    (await getGuildChannelCached(guild, IDs.channels?.staffChat));
  const pexDepexChannel = await resolveStaffPexDepexChannel(guild, client || guild.client);
  const staffDoc = await getOrCreateStaffDoc(guild.id, targetUser.id);
  const hadLadderRoleBeforePex = Boolean(getHighestLadderRole(member));
  const wasPmOnlyBeforePex = Boolean(
    ROLE_PARTNER_MANAGER && member.roles.cache.has(ROLE_PARTNER_MANAGER) && !hadLadderRoleBeforePex,
  );
  if (wasPmOnlyBeforePex) {
    applyStaffLadderTrackResetToObject(ensureStaff(staffDoc));
  }
  await member.roles.add(roleAfter);
  const baseRoleVerification = await ensureRoleState(member, roleAfter, true);
  if (!baseRoleVerification.ok) {
    return { ok: false, message: `${E.vegax} Pex non applicato: impossibile assegnare ${roleAfterName}.` };
  }
  try {
    await applyPexSideEffects(
      baseRoleVerification.member,
      roleAfter,
      client || guild.client,
      staffChat,
      targetUser,
      hadLadderRoleBeforePex,
    );
  } catch (err) {
    global.logger.error(err);
    return { ok: false, message: `${E.vegax} Pex: errore side-effect ruoli.` };
  }
  const profileDoc = staffDoc;
  const s = ensureStaff(profileDoc);
  const histEntry = pushRolesHistoryWithActor(s, {
    oldRole: roleBeforeForHistory,
    newRole: roleAfter,
    reason,
    kind: "pex",
    actorUser,
  });
  profileDoc.markModified("staff");
  await profileDoc.save();
  await mirrorTrackHistory(guild.id, targetUser.id, histEntry, "pex");
  await clearStaffPendingPurgeAt(guild.id, targetUser.id);
  const rb = roleBeforeForHistory ? guild.roles.cache.get(roleBeforeForHistory) : null;
  const ra = guild.roles.cache.get(roleAfter);
  const actionEmoji = getStaffRoleEmojiByRoleId(roleAfter);
  await pexDepexChannel
    ?.send?.({
      content: `**${E.success} PEX** ${targetUser}
${actionEmoji} \`${rb?.name || "Member"}\` ${E.VC_Arrow} \`${ra?.name || roleAfter}\`
${E.VC_reason} __${reason}__`,
    __skipNoticeEmbed: true,
    })
    .catch(() => null);
  firePexDepexSiteNotif(guild, {
    kind: "pex",
    targetUser,
    oldRoleId: roleBeforeForHistory,
    newRoleId: roleAfter,
    reason,
    actorUser,
    sourceHint: "prospect-pex",
  });
  return { ok: true };
}

async function runProspectStaffPexToPartnerManager(guild?, client?, targetUser?, actorUser?, reason?) {
  if (String(targetUser.id) === String(actorUser.id)) {
    return { ok: false, message: `${E.VC_Attention} Non puoi usare questa azione su te stesso.` };
  }
  /* staffCareerRankGuard1: PM non è scala, ma blocca se il target ha già grado >= attore */
  {
    const resolveMemberEarly = createMemberResolver(guild);
    const targetEarly = await resolveMemberEarly(targetUser.id);
    const actorMember = await resolveGuildActorMember(guild, actorUser);
    if (targetEarly) {
      const rankGate = assertStaffCareerHierarchy(actorMember, targetEarly, {});
      if (!rankGate.ok) return rankGate;
    }
  }
  const resolveMember = createMemberResolver(guild);
  const member = await resolveMember(targetUser.id);
  if (!member) {
    return { ok: false, message: `${E.VC_Attention} Utente non trovato nel server.` };
  }
  if (!ROLE_PARTNER_MANAGER) {
    return { ok: false, message: `${E.vegax} Ruolo Partner Manager non configurato negli ID.` };
  }
  if (member.roles.cache.has(ROLE_PARTNER_MANAGER)) {
    return { ok: false, message: `${E.VC_Attention} L'utente ha già il ruolo Partner Manager.` };
  }
  if (ROLE_MEMBER && !member.roles.cache.has(ROLE_MEMBER)) {
    return {
      ok: false,
      message:
        `${E.VC_Attention} Per questa promozione serve il ruolo **Member** sull'utente.`,
    };
  }
  const roleBeforeForHistory = getHighestLadderRole(member) || (ROLE_MEMBER || "");
  const roleAfter = ROLE_PARTNER_MANAGER;
  const staffChat =
    guild.channels.cache.get(IDs.channels?.staffChat) ||
    (await getGuildChannelCached(guild, IDs.channels?.staffChat));
  const pexDepexChannel = await resolveStaffPexDepexChannel(guild, client || guild.client);
  const staffDoc = await getOrCreateStaffDoc(guild.id, targetUser.id);
  const hadStaffRolesBeforePex = memberHasStaffRole(member);
  await member.roles.add(roleAfter);
  const baseRoleVerification = await ensureRoleState(member, roleAfter, true);
  if (!baseRoleVerification.ok) {
    return { ok: false, message: `${E.vegax} Pex non applicato: impossibile assegnare Partner Manager.` };
  }
  try {
    await applyPexSideEffects(
      baseRoleVerification.member,
      roleAfter,
      client || guild.client,
      staffChat,
      targetUser,
      hadStaffRolesBeforePex,
    );
  } catch (err) {
    global.logger.error(err);
    return { ok: false, message: `${E.vegax} Pex: errore side-effect ruoli.` };
  }
  const profileDoc = staffDoc;
  const s = ensureStaff(profileDoc);
  initPartnerManagerFieldsIfMissing(s);
  const histEntry = pushRolesHistoryWithActor(s, {
    oldRole: roleBeforeForHistory,
    newRole: roleAfter,
    reason,
    kind: "pex",
    actorUser,
  });
  profileDoc.markModified("staff");
  await profileDoc.save();
  await mirrorTrackHistory(guild.id, targetUser.id, histEntry, "pex");
  await clearStaffPendingPurgeAt(guild.id, targetUser.id);
  const rb = roleBeforeForHistory ? guild.roles.cache.get(roleBeforeForHistory) : null;
  const ra = guild.roles.cache.get(roleAfter);
  const actionEmoji = getStaffRoleEmojiByRoleId(roleAfter);
  await pexDepexChannel
    ?.send?.({
      content: `**${E.success} PEX** ${targetUser}
${actionEmoji} \`${rb?.name || "Member"}\` ${E.VC_Arrow} \`${ra?.name || roleAfter}\`
${E.VC_reason} __${reason}__`,
    __skipNoticeEmbed: true,
    })
    .catch(() => null);
  firePexDepexSiteNotif(guild, {
    kind: "pex",
    targetUser,
    oldRoleId: roleBeforeForHistory,
    newRoleId: roleAfter,
    reason,
    actorUser,
    sourceHint: "prospect-pex-pm",
  });
  return { ok: true };
}

/** Pex Blogger (add-on): senza scala Staff / side-effect Helper. */
async function runProspectStaffPexToBlogger(guild?, client?, targetUser?, actorUser?, reason?) {
  if (String(targetUser.id) === String(actorUser.id)) {
    return { ok: false, message: `${E.VC_Attention} Non puoi usare questa azione su te stesso.` };
  }
  {
    const resolveMemberEarly = createMemberResolver(guild);
    const targetEarly = await resolveMemberEarly(targetUser.id);
    const actorMember = await resolveGuildActorMember(guild, actorUser);
    if (targetEarly) {
      const rankGate = assertStaffCareerHierarchy(actorMember, targetEarly, {});
      if (!rankGate.ok) return rankGate;
    }
  }
  const resolveMember = createMemberResolver(guild);
  const member = await resolveMember(targetUser.id);
  if (!member) {
    return { ok: false, message: `${E.VC_Attention} Utente non trovato nel server.` };
  }
  if (!ROLE_BLOGGER) {
    return { ok: false, message: `${E.vegax} Ruolo Blogger non configurato negli ID.` };
  }
  if (member.roles.cache.has(ROLE_BLOGGER)) {
    return { ok: false, message: `${E.VC_Attention} L'utente ha già il ruolo Blogger.` };
  }
  if (ROLE_MEMBER && !member.roles.cache.has(ROLE_MEMBER)) {
    return {
      ok: false,
      message:
        `${E.VC_Attention} Per questa promozione serve il ruolo **Member** sull'utente.`,
    };
  }
  const roleBeforeForHistory =
    getHighestLadderRole(member) ||
    (ROLE_PARTNER_MANAGER && member.roles.cache.has(ROLE_PARTNER_MANAGER) ? ROLE_PARTNER_MANAGER : "") ||
    (ROLE_MEMBER || "");
  const roleAfter = ROLE_BLOGGER;
  const pexDepexChannel = await resolveStaffPexDepexChannel(guild, client || guild.client);
  const staffDoc = await getOrCreateStaffDoc(guild.id, targetUser.id);
  await member.roles.add(roleAfter);
  const baseRoleVerification = await ensureRoleState(member, roleAfter, true);
  if (!baseRoleVerification.ok) {
    return { ok: false, message: `${E.vegax} Pex non applicato: impossibile assegnare Blogger.` };
  }
  const profileDoc = staffDoc;
  const s = ensureStaff(profileDoc);
  const histEntry = pushRolesHistoryWithActor(s, {
    oldRole: roleBeforeForHistory,
    newRole: roleAfter,
    reason,
    kind: "pex",
    actorUser,
  });
  profileDoc.markModified("staff");
  await profileDoc.save();
  await mirrorTrackHistory(guild.id, targetUser.id, histEntry, "pex");
  await clearStaffPendingPurgeAt(guild.id, targetUser.id);
  const rb = roleBeforeForHistory ? guild.roles.cache.get(roleBeforeForHistory) : null;
  const ra = guild.roles.cache.get(roleAfter);
  const actionEmoji = getStaffRoleEmojiByRoleId(roleAfter) || E.VC_Blogger || "📝";
  await pexDepexChannel
    ?.send?.({
      content: `**${E.success} PEX** ${targetUser}
${actionEmoji} \`${rb?.name || "Member"}\` ${E.VC_Arrow} \`${ra?.name || "Blogger"}\`
${E.VC_reason} __${reason}__`,
      __skipNoticeEmbed: true,
    })
    .catch(() => null);
  firePexDepexSiteNotif(guild, {
    kind: "pex",
    targetUser,
    oldRoleId: roleBeforeForHistory,
    newRoleId: roleAfter,
    reason,
    actorUser,
    sourceHint: "prospect-pex-blogger",
  });
  try {
    const { sendBloggerWelcome } = require("../staffWelcomeMessages") as typeof import("../staffWelcomeMessages");
    await sendBloggerWelcome(client || guild.client, baseRoleVerification.member || member);
  } catch (err) {
    global.logger?.warn?.("[pex] blogger welcome failed:", err?.message || err);
  }
  return { ok: true };
}

async function runProfileStaffPex(guild?, client?, targetUser?, actorUser?, reason?) {
  if (String(targetUser.id) === String(actorUser.id)) {
    return { ok: false, message: `${E.VC_Attention} Non puoi usare questa azione su te stesso.` };
  }
  const resolveMember = createMemberResolver(guild);
  const member = await resolveMember(targetUser.id);
  if (!member) {
    return { ok: false, message: `${E.VC_Attention} Utente non trovato nel server.` };
  }
  const roleBefore = getHighestLadderRole(member);
  if (!roleBefore) {
    return {
      ok: false,
      message:
        `${E.VC_Attention} Nessun ruolo nella scala staff (Staff→Founder) rilevato. Per casi speciali (ruoli manuali) usa **Gestione** sul sito staff.`,
    };
  }
  const roleAfter = getNextLadderRoleId(roleBefore);
  if (!roleAfter) {
    return { ok: false, message: `${E.VC_Attention} L'utente è già al massimo della scala staff.` };
  }
  if (member.roles.cache.has(roleAfter)) {
    return { ok: false, message: `${E.VC_Attention} ${targetUser} ha già il ruolo successivo.` };
  }
  /* staffCareerRankGuard1 */
  {
    const actorMember = await resolveGuildActorMember(guild, actorUser);
    const rankGate = assertStaffCareerHierarchy(actorMember, member, { destinationRoleId: roleAfter });
    if (!rankGate.ok) return rankGate;
  }
  const staffChat =
    guild.channels.cache.get(IDs.channels?.staffChat) ||
    (await getGuildChannelCached(guild, IDs.channels?.staffChat));
  const pexDepexChannel = await resolveStaffPexDepexChannel(guild, client || guild.client);
  const staffDoc = await getOrCreateStaffDoc(guild.id, targetUser.id);
  const hadLadderRoleBeforePex = Boolean(getHighestLadderRole(member));
  await member.roles.add(roleAfter);
  const baseRoleVerification = await ensureRoleState(member, roleAfter, true);
  if (!baseRoleVerification.ok) {
    return { ok: false, message: `${E.vegax} Pex non applicato: impossibile assegnare il ruolo successivo.` };
  }
  try {
    await applyPexSideEffects(
      baseRoleVerification.member,
      roleAfter,
      client || guild.client,
      staffChat,
      targetUser,
      hadLadderRoleBeforePex,
    );
  } catch (err) {
    global.logger.error(err);
    return { ok: false, message: `${E.vegax} Pex: errore side-effect ruoli.` };
  }
  const profileDoc = staffDoc;
  const s = ensureStaff(profileDoc);
  if (roleAfter === ROLE_PARTNER_MANAGER) initPartnerManagerFieldsIfMissing(s);
  const histEntry = pushRolesHistoryWithActor(s, {
    oldRole: roleBefore,
    newRole: roleAfter,
    reason,
    kind: "pex",
    actorUser,
  });
  profileDoc.markModified("staff");
  await profileDoc.save();
  await mirrorTrackHistory(guild.id, targetUser.id, histEntry, "pex");
  await clearStaffPendingPurgeAt(guild.id, targetUser.id);
  const rb = guild.roles.cache.get(roleBefore);
  const ra = guild.roles.cache.get(roleAfter);
  const actionEmoji = getStaffRoleEmojiByRoleId(roleAfter);
  await pexDepexChannel
    ?.send?.({
      content: `**${E.success} PEX** ${targetUser}
${actionEmoji} \`${rb?.name || roleBefore}\` ${E.VC_Arrow} \`${ra?.name || roleAfter}\`
${E.VC_reason} __${reason}__`,
    __skipNoticeEmbed: true,
    })
    .catch(() => null);
  firePexDepexSiteNotif(guild, {
    kind: "pex",
    targetUser,
    oldRoleId: roleBefore,
    newRoleId: roleAfter,
    reason,
    actorUser,
    sourceHint: "profile-pex",
  });
  return { ok: true };
}

/** Ripristino dopo depex automatico "Dimissioni (Esce dal server)". */
async function runRestoreLeaveStaff(guild?, client?, targetUser?, actorUser?, reason?) {
  const resolveMember = createMemberResolver(guild);
  const member = await resolveMember(targetUser.id);
  if (!member) {
    return { ok: false, message: `${E.VC_Attention} Utente non trovato nel server.` };
  }
  if (getHighestLadderRole(member)) {
    return {
      ok: false,
      message: `${E.VC_Attention} L'utente è già in scala staff: non serve il ripristino leave.`,
    };
  }

  const { ActivityUserProfile } = require("../../../Community/schemas/communitySchemas") as typeof import("../../../Community/schemas/communitySchemas");
  const { remapRoleIdForward } = require("../../../Config/emergencyRoleIdRemap") as typeof import("../../../Config/emergencyRoleIdRemap");
  const isLeaveServerDepexReason = (text?) =>
    /\besce dal server\b|\buscito dal server\b/i.test(String(text || ""));

  const doc = await ActivityUserProfile.findOne(
    { guildId: guild.id, userId: targetUser.id },
    { "staff.rolesHistory": 1, staffRolesHistoryRetention: 1 },
  )
    .lean()
    .catch(() => null);
  const rows = []
    .concat(Array.isArray(doc?.staff?.rolesHistory) ? doc.staff.rolesHistory : [])
    .concat(Array.isArray(doc?.staffRolesHistoryRetention) ? doc.staffRolesHistoryRetention : [])
    .filter(Boolean)
    .sort((a?, b?) => (new Date(b?.date || 0) as any) - (new Date(a?.date || 0) as any));

  let restoreRoleId = "";
  for (const row of rows) {
    const kind = String(row?.kind || "").toLowerCase();
    const reasonText = String(row?.reason || "");
    if (kind && kind !== "depex") continue;
    if (!isLeaveServerDepexReason(reasonText)) continue;
    const oldId =
      remapRoleIdForward(String(row?.oldRole || "").trim()) || String(row?.oldRole || "").trim();
    if (oldId && STAFF_LADDER_ROLES.includes(oldId)) {
      restoreRoleId = oldId;
      break;
    }
  }
  if (!restoreRoleId) {
    return {
      ok: false,
      message: `${E.VC_Attention} Nessun depex «uscita dal server» ripristinabile trovato.`,
    };
  }

  // organicoLeaveValKeep1: assicura che vals/warn/pause restino sul profilo prima del re-pex
  // (dal blob live in grace, o dallo snapshot leave backup se il live è vuoto).
  await ensureStaffBlobForLeaveRestore(guild.id, targetUser.id).catch((err?) => {
    global.logger?.warn?.(
      "[pex] ensureStaffBlobForLeaveRestore:",
      targetUser.id,
      err?.message || err,
    );
  });

  const finalReason =
    String(reason || "").trim().length >= 3
      ? String(reason).trim()
      : "Ripristino dopo uscita dal server";
  return runProspectStaffPex(guild, client, targetUser, actorUser, finalReason, restoreRoleId);
}

function staffBlobHasValuables(staff?) {
  if (!staff || typeof staff !== "object") return false;
  const pos = Array.isArray(staff.positiveReasons) ? staff.positiveReasons.length : 0;
  const neg = Array.isArray(staff.negativeReasons) ? staff.negativeReasons.length : 0;
  const warn = Array.isArray(staff.warnReasons) ? staff.warnReasons.length : 0;
  const auto = Array.isArray(staff.autoValutazioni) ? staff.autoValutazioni.length : 0;
  const pauses = Array.isArray(staff.pauses) ? staff.pauses.length : 0;
  const hist = Array.isArray(staff.rolesHistory) ? staff.rolesHistory.length : 0;
  return (
    pos + neg + warn + auto + pauses > 0 ||
    Number(staff.positiveCount || 0) > 0 ||
    Number(staff.negativeCount || 0) > 0 ||
    Number(staff.warnCount || 0) > 0 ||
    Number(staff.valutazioniCount || 0) > 0 ||
    hist > 0
  );
}

async function ensureStaffBlobForLeaveRestore(guildId?, userId?) {
  const gid = String(guildId || "").trim();
  const uid = String(userId || "").trim();
  if (!gid || !uid) return;
  const { ActivityUserProfile, UserLeaveBackup } = require("../../../Community/schemas/communitySchemas") as typeof import("../../../Community/schemas/communitySchemas");
  const current = await ActivityUserProfile.findOne({ guildId: gid, userId: uid })
    .select("staff staffPendingPurgeAt")
    .lean()
    .catch(() => null);
  if (staffBlobHasValuables(current?.staff)) {
    /* già ok: grace leave ha tenuto vals/warn */
    return;
  }
  const bak = await UserLeaveBackup.findOne({ guildId: gid, userId: uid })
    .select("backupDoc.staff")
    .lean()
    .catch(() => null);
  const fromBak = bak?.backupDoc?.staff;
  if (!staffBlobHasValuables(fromBak)) return;
  await ActivityUserProfile.updateOne(
    { guildId: gid, userId: uid },
    {
      $set: {
        staff: fromBak,
        updatedAt: new Date(),
      },
      $setOnInsert: { guildId: gid, userId: uid, createdAt: new Date() },
    },
    { upsert: true },
  ).catch(() => null);
}

export = {
  runProspectStaffPex,
  runProspectStaffPexToPartnerManager,
  runProspectStaffPexToBlogger,
  runProfileStaffPex,
  runRestoreLeaveStaff,
};

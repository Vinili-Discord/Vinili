const { EmbedBuilder, PermissionsBitField } = require("discord.js") as typeof import("discord.js");
const IDs = require("../../Config/ids") as typeof import("../../Config/ids");
const { getGuildChannelCached, getGuildMemberCached, getGuildRoleCached } = require("../../../shared/discord/interactionEntityCache") as typeof import("../../../shared/discord/interactionEntityCache");
const { syncMutedMirrorRoleFromMemberUpdate } = require("./mutedMirrorRoleService") as typeof import("./mutedMirrorRoleService");
const { createModCase, getModConfig, logModCase } = require("../utils/moderation") as typeof import("../utils/moderation");
const { isWhitelistedExecutor } = require("../../Security/services/antiNukeService") as typeof import("../../Security/services/antiNukeService");

const { E } = require("../../../shared/emojis/emojiCatalog") as typeof import("../../../shared/emojis/emojiCatalog");
const EXTRA_PROTECTED_ROLE_IDS = Object.freeze([
  "1442568888096391260",
  "1442568890075971724",
  "1472903558792740956",
]);

const STAFF_ACTOR_ROLE_KEYS = Object.freeze([
  "Founder",
  "Manager",
  "Admin",
  "Director",
  "SeniorModerator",
  "Mod",
  "Helper",
  "Staff",
  "PartnerManager",
  "CommunityManager",
]);

const PROTECTED_ROLE_KEYS = Object.freeze([
  "Founder",
  "Manager",
  "Admin",
  "Director",
  "SeniorModerator",
  "Mod",
  "Helper",
  "Staff",
  "Perms1",
  "Perms2",
]);

const GUARD_REASON =
  `${E.VC_Lock} Assegnazione manuale ruoli staff vietata: quarantena automatica`;
const DEDUPE_MS = 12_000;
const recentActions = new Map();

let protectedRoleIdSet = null;
let staffActorRoleIdSet = null;

function roleIdFromKey(key?) {
  return String(IDs.roles?.[key] || "").trim();
}

function buildRoleIdSet(keys?, extraIds = []) {
  const set = new Set();
  for (const key of keys) {
    const id = roleIdFromKey(key);
    if (id) set.add(id);
  }
  for (const id of extraIds) {
    const norm = String(id || "").trim();
    if (norm) set.add(norm);
  }
  return set;
}

function getProtectedRoleIdSet() {
  if (!protectedRoleIdSet) {
    protectedRoleIdSet = buildRoleIdSet(PROTECTED_ROLE_KEYS, (EXTRA_PROTECTED_ROLE_IDS as any));
  }
  return protectedRoleIdSet;
}

function isRecentDuplicate(guildId?, executorId?, targetId?) {
  const key = `${guildId}:${executorId}:${targetId}`;
  const now = Date.now();
  const prev = Number(recentActions.get(key) || 0);
  if (prev && now - prev < DEDUPE_MS) return true;
  recentActions.set(key, now);
  if (recentActions.size > 500) {
    for (const [k, ts] of recentActions.entries()) {
      if (now - Number(ts) > DEDUPE_MS) recentActions.delete(k);
    }
  }
  return false;
}

function memberIsFounder(member?) {
  const founderId = roleIdFromKey("Founder");
  if (!founderId || !member?.roles?.cache) return false;
  return member.roles.cache.has(founderId);
}

function isConfigDeveloper(userId?) {
  const uid = String(userId || "").trim();
  if (!uid) return false;
  try {
    const config = require("../../config.json") as typeof import("../../config.json");
    const developers = Array.isArray(config?.developers) ? config.developers : [];
    return developers.some((id?) => String(id || "").trim() === uid);
  } catch {
    return false;
  }
}

function isAllowedManualStaffRoleAssigner(guild?, executorMember?, actorId?) {
  const uid = String(actorId || "").trim();
  if (!uid) return false;
  if (memberIsFounder(executorMember)) return true;
  if (isConfigDeveloper(uid)) return true;
  try {
    if (isWhitelistedExecutor(guild, uid)) return true;
  } catch (_) {}
  return false;
}

function filterProtectedAddedRoles(addedRoles?) {
  const protectedIds = getProtectedRoleIdSet();
  return (Array.isArray(addedRoles) ? addedRoles : []).filter((role?) => {
    const id = String(role?.id || role || "").trim();
    return id && protectedIds.has(id);
  });
}

function isBotExecutor(guild?, executorId?) {
  const id = String(executorId || "").trim();
  if (!id) return true;
  const clientId = String(guild?.client?.user?.id || "").trim();
  if (clientId && id === clientId) return true;
  const botOfficial = roleIdFromKey("BotUfficiale");
  if (botOfficial && id === botOfficial) return true;
  return false;
}

async function removeProtectedRolesFromTarget(guild?, targetMember?, protectedRoles?) {
  const me = guild?.members?.me;
  if (!me?.permissions?.has(PermissionsBitField.Flags.ManageRoles)) {
    return { removed: [], ok: false };
  }
  const removable = protectedRoles.filter((role?) => {
    const pos = Number(role?.position ?? guild.roles.cache.get(String(role?.id || ""))?.position ?? 0);
    return pos < Number(me.roles.highest.position || 0);
  });
  if (!removable.length) return { removed: [], ok: false };
  const ok = await targetMember.roles
    .remove(removable, `${GUARD_REASON} (rollback ruoli)`)
    .then(() => true)
    .catch(() => false);
  return { removed: ok ? removable : [], ok };
}

async function applyStaffGuardMuteQuarantine(member?, client?, context: Record<string, any> = {}) {
  const guild = member?.guild;
  if (!guild || !member?.id) return { ok: false, reason: "invalid_member" };

  const mutedRoleId = String(IDs.roles?.Muted || "").trim();
  if (!mutedRoleId) return { ok: false, reason: "missing_muted_role" };

  const me = guild.members.me;
  if (!me?.permissions?.has(PermissionsBitField.Flags.ManageRoles)) {
    return { ok: false, reason: "missing_manage_roles" };
  }

  const mutedRole = await getGuildRoleCached(guild, mutedRoleId, { ttlMs: 30_000 });
  if (!mutedRole || mutedRole.position >= me.roles.highest.position) {
    return { ok: false, reason: "muted_role_too_high" };
  }

  if (member.roles.cache.has(mutedRoleId)) {
    return { ok: true, reason: "already_muted" };
  }

  const beforeMember = member;
  const added = await member.roles.add(mutedRoleId, GUARD_REASON).then(() => true).catch(() => false);
  if (!added) return { ok: false, reason: "add_muted_failed" };

  const afterMember =
    (await getGuildMemberCached(guild, member.id, { preferFresh: true, ttlMs: 1 }).catch(() => null)) ||
    beforeMember;
  await syncMutedMirrorRoleFromMemberUpdate(beforeMember, afterMember).catch((err?) => {
    global.logger?.warn?.(
      "[staffRoleAssignmentGuard] muted mirror sync:",
      guild.id,
      member.id,
      err?.message || err,
    );
  });

  if (client) {
    try {
      const config = await getModConfig(guild.id);
      const { doc, created } = await createModCase({
        guildId: guild.id,
        action: "MUTE",
        userId: member.id,
        modId: client.user.id,
        reason: GUARD_REASON,
        durationMs: null,
        context: context || {},
        dedupe: { enabled: true, windowMs: 15_000, matchReason: true },
      });
      if (created) {
        await logModCase({ client, guild, modCase: doc, config });
      }
    } catch (err) {
      global.logger?.warn?.(
        "[staffRoleAssignmentGuard] mod case failed:",
        guild.id,
        member.id,
        err?.message || err,
      );
    }
  }

  return { ok: true, reason: "muted" };
}

async function sendStaffGuardLog(guild?, lines?) {
  const channelId = String(IDs.channels?.moderazioneStaff || "").trim();
  if (!guild || !channelId || !Array.isArray(lines) || !lines.length) return;
  const channel =
    guild.channels.cache.get(channelId) || (await getGuildChannelCached(guild, channelId).catch(() => null));
  if (!channel?.isTextBased?.()) return;
  const embed = new EmbedBuilder()
    .setColor("#E74C3C")
    .setTitle(`${E.VC_Lock} Blocco assegnazione ruoli staff`)
    .setDescription(lines.join("\n"));
  await channel.send({ embeds: [embed] }).catch((err?) => {
    global.logger?.warn?.("[staffRoleAssignmentGuard] log send failed:", guild.id, err?.message || err);
  });
}

async function handleStaffRoleAssignmentGuard({
  guild,
  targetMember,
  addedRoles,
  executorId,
  executor,
  client,
}) {
  if (!guild || !targetMember) return { handled: false };

  const protectedAdded = filterProtectedAddedRoles(addedRoles);
  if (!protectedAdded.length) return { handled: false };

  const actorId = String(executorId || executor?.id || "").trim();
  if (!actorId || isBotExecutor(guild, actorId)) return { handled: false };

  const executorMember =
    executor ||
    guild.members.cache.get(actorId) ||
    (await getGuildMemberCached(guild, actorId, { ttlMs: 5_000 }).catch(() => null));

    if (isAllowedManualStaffRoleAssigner(guild, executorMember, actorId)) {
    return { handled: false, allowed: true };
  }

  if (isRecentDuplicate(guild.id, actorId, targetMember.id)) {
    return { handled: true, deduped: true };
  }

  const rollback = await removeProtectedRolesFromTarget(guild, targetMember, protectedAdded);

  let muteResult = { ok: false, reason: "missing_executor" };
  if (executorMember) {
    muteResult = await applyStaffGuardMuteQuarantine(executorMember, client, {
      targetUserId: targetMember.id,
      protectedRoleIds: protectedAdded.map((r?) => String(r?.id || "")).filter(Boolean),
    });
  }

  const roleLines = protectedAdded
    .slice(0, 12)
    .map((role?) => `${E.VC_Arrow} ${role}`)
    .join("\n");

  await sendStaffGuardLog(guild, [
    `${E.VC_Staff} **Responsabile:** <@${actorId}> \`${actorId}\``,
    `${E.VC_User} **Target:** ${targetMember.user || targetMember} \`${targetMember.id}\``,
    `${E.VC_tools} **Ruoli bloccati:**`,
    roleLines,
    rollback.ok
      ? `${E.success} Ruoli rimossi dal target.`
      : `${E.cancel} Rollback ruoli non riuscito (permessi/gerarchia).`,
    muteResult.ok
      ? `${E.VC_Lock} Responsabile in quarantena (mute: ruoli rimossi + ruolo Muted).`
      : `${E.cancel} Quarantena non applicata: \`${muteResult.reason}\`.`,
  ]);

  return {
    handled: true,
    rollback: rollback.ok,
    quarantined: Boolean(muteResult.ok),
  };
}

export = {
  handleStaffRoleAssignmentGuard,
};

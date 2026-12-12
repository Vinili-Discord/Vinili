/** Community ops: data di verifica dei membri e ruolo d'anzianità (soglie dalla dashboard). */
const mongoose = require("mongoose") as typeof import("mongoose");
const { ActivityUserProfile } = require("../schemas/communitySchemas") as typeof import("../schemas/communitySchemas");
const IDs: any = require("../../Config/ids") as typeof import("../../Config/ids");

const MAIN_GUILD_ID = IDs.guilds.main;
const VERIFIED_ROLE_IDS = [IDs.roles.Member,].filter(Boolean);

async function upsertVerifiedMember(guildId?, userId?, verifiedAt = new Date()) {
  if (mongoose.connection?.readyState !== 1) return null;
  await ActivityUserProfile.findOneAndUpdate(
    { guildId, userId },
    {
      $setOnInsert: {
        guildId,
        userId,
        "profile.verificationTenure.verifiedAt": verifiedAt,
        "profile.verificationTenure.stage": 1,
      },
    },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  );
  await ActivityUserProfile.updateOne(
    {
      guildId,
      userId,
      $or: [
        { "profile.verificationTenure.verifiedAt": { $exists: false } },
        { "profile.verificationTenure.verifiedAt": null },
      ],
    },
    {
      $set: {
        "profile.verificationTenure.verifiedAt": verifiedAt,
        "profile.verificationTenure.stage": 1,
      },
    },
  ).catch(() => null);
  return ActivityUserProfile.findOne({ guildId, userId });
}

/**
 * Ruolo d'anzianità giusto per un membro (dopo un mute, rientrando, quando completa la verifica).
 * Le soglie e i ruoli sono quelli della dashboard (Annunci automatici → Anzianità): qui restano solo
 * i controlli del principale (niente ruoli a chi è mutato o in timeout).
 */
async function applyTenureForMember(member?, record?) {
  if (!member?.guild) return;
  const mutedRoleId = String(IDs.roles?.Muted || "").trim();
  if (mutedRoleId && member.roles?.cache?.has?.(mutedRoleId)) return;
  const timeoutUntil =
    Number(member?.communicationDisabledUntilTimestamp || 0) ||
    (member?.communicationDisabledUntil ? new Date(member.communicationDisabledUntil).getTime() : 0);
  if (Number.isFinite(timeoutUntil) && timeoutUntil > Date.now()) return;
  /* Snapshot mute ancora aperto: non rimettere Stammgast/ecc. sopra al mute. */
  try {
    const { shouldDeferRoleRestoreForMuteMirror } = require("../../Moderation/services/muteSnapshot") as typeof import("../../Moderation/services/muteSnapshot");
    if (await shouldDeferRoleRestoreForMuteMirror(member)) return;
  } catch (_) {}
  const A = require("../../../MultiGuild/services/announcementsRuntime") as typeof import("../../../MultiGuild/services/announcementsRuntime");
  /* Preferisci verificationTenure.verifiedAt: dopo leave/rejoin Discord joinedAt è "oggi"
     e altrimenti torneresti Nuovo anche con mesi di carriera salvati. */
  let sinceMs = 0;
  const verifiedAt = record?.profile?.verificationTenure?.verifiedAt;
  if (verifiedAt) {
    const t = new Date(verifiedAt).getTime();
    if (Number.isFinite(t) && t > 0) sinceMs = t;
  }
  if (!sinceMs) {
    try {
      const doc = await ActivityUserProfile.findOne({ guildId: member.guild.id, userId: member.id })
        .select("profile.verificationTenure.verifiedAt")
        .lean();
      const at = (doc as any)?.profile?.verificationTenure?.verifiedAt;
      if (at) {
        const t = new Date(at).getTime();
        if (Number.isFinite(t) && t > 0) sinceMs = t;
      }
    } catch (_) {}
  }
  await A.reapplyTenureForMember(member, sinceMs > 0 ? sinceMs : undefined);
}

async function backfillVerificationTenure(client?) {
  const guilds = Array.from(client.guilds.cache.values());
  for (const guild of guilds) {
    await (guild as any).members.fetch().catch(() => null);
    const targetMembers = String((guild as any).id) === String(MAIN_GUILD_ID || "")
      ? (guild as any).members.cache.filter((m?) => !m.user?.bot && VERIFIED_ROLE_IDS.some((roleId?) => m.roles.cache.has(roleId)))
      : (guild as any).members.cache.filter((m?) => !m.user?.bot && VERIFIED_ROLE_IDS.some((roleId?) => m.roles.cache.has(roleId)));

    for (const member of targetMembers.values()) {
      const verifiedAt = member.joinedAt || new Date();
      await ActivityUserProfile.findOneAndUpdate(
        { guildId: (guild as any).id, userId: member.id },
        {
          $setOnInsert: {
            guildId: (guild as any).id,
            userId: member.id,
            "profile.verificationTenure.verifiedAt": verifiedAt,
            "profile.verificationTenure.stage": 1,
          },
        },
        { upsert: true, new: true, setDefaultsOnInsert: true },
      ).catch(() => null);
      await ActivityUserProfile.updateOne(
        {
          guildId: (guild as any).id,
          userId: member.id,
          $or: [
            { "profile.verificationTenure.verifiedAt": { $exists: false } },
            { "profile.verificationTenure.verifiedAt": null },
          ],
        },
        {
          $set: {
            "profile.verificationTenure.verifiedAt": verifiedAt,
            "profile.verificationTenure.stage": 1,
          },
        },
      ).catch(() => null);
      const record = await ActivityUserProfile.findOne({
        guildId: (guild as any).id,
        userId: member.id,
      }).catch(() => null);
      if (!record) continue;
      await applyTenureForMember(member, record);
    }
  }
}

export = {
  upsertVerifiedMember,
  applyTenureForMember,
  backfillVerificationTenure,
};

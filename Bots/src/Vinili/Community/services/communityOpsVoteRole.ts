/** Community ops: ruolo voto (Voter) su ActivityUserProfile + sweep scadenza. */
const { ActivityUserProfile } = require("../schemas/communitySchemas") as typeof import("../schemas/communitySchemas");

const DISCADIA_VOTE_ROOT = "profile.totals.exp.bumpVoteRewards.discadia_vote";
const VOTE_ROLE_EXPIRES_AT_PATH = `${DISCADIA_VOTE_ROOT}.voteRole.expiresAt`;
const VOTE_ROLE_GRANTED_AT_PATH = `${DISCADIA_VOTE_ROOT}.voteRole.grantedAt`;

const CLEANUP_BATCH = 150;
const CLEANUP_INTERVAL_MS = 60_000;

async function upsertVoteRole(guildId?, userId?, expiresAt?) {
  if (!guildId || !userId || !expiresAt) return null;
  return ActivityUserProfile.findOneAndUpdate(
    { guildId, userId },
    {
      $setOnInsert: { guildId, userId },
      $set: { [VOTE_ROLE_EXPIRES_AT_PATH]: expiresAt, [VOTE_ROLE_GRANTED_AT_PATH]: new Date() },
    },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  );
}

async function clearVoteRoleExpiry(guildId?, userId?) {
  if (!guildId || !userId) return;
  await ActivityUserProfile.updateOne(
    { guildId: String(guildId), userId: String(userId) },
    { $set: { [VOTE_ROLE_EXPIRES_AT_PATH]: null } },
  ).catch(() => null);
}

/**
 * Toglie il ruolo Voter quando `voteRole.expiresAt` è passato.
 * Il path classico (Vote Manager) scriveva solo expiresAt + add role, senza sweep.
 */
async function cleanupExpiredVoteRoles(client?) {
  if (!client) return 0;
  const IDs = require("../../Config/ids") as typeof import("../../Config/ids");
  const { resolveVoteRoleIdForGuild } = require("../utils/resolveVoteRoleId") as typeof import("../utils/resolveVoteRoleId");
  const now = new Date();
  const docs = await ActivityUserProfile.find({
    [VOTE_ROLE_EXPIRES_AT_PATH]: { $lte: now, $type: "date" },
  })
    .select({ guildId: 1, userId: 1, [VOTE_ROLE_EXPIRES_AT_PATH]: 1 })
    .limit(CLEANUP_BATCH)
    .lean()
    .catch(() => []);

  if (!Array.isArray(docs) || !docs.length) return 0;

  let cleared = 0;
  for (const doc of docs) {
    const guildId = String(doc?.guildId || "");
    const userId = String(doc?.userId || "");
    if (!guildId || !userId) continue;

    /* Re-check: un nuovo voto può aver allungato expiresAt dopo la query. */
    const fresh = await ActivityUserProfile.findOne({ guildId, userId })
      .select(VOTE_ROLE_EXPIRES_AT_PATH)
      .lean()
      .catch(() => null);
    const expiresAtRaw = fresh?.profile?.totals?.exp?.bumpVoteRewards?.discadia_vote?.voteRole?.expiresAt || null;
    if (!expiresAtRaw) {
      cleared += 1;
      continue;
    }
    const expiresAtMs = new Date(expiresAtRaw).getTime();
    if (!Number.isFinite(expiresAtMs) || expiresAtMs > Date.now()) continue;

    const guild =
      client.guilds?.cache?.get?.(guildId) ||
      (await client.guilds?.fetch?.(guildId).catch(() => null));
    if (guild) {
      const roleId =
        (await resolveVoteRoleIdForGuild(guild).catch(() => "")) || String(IDs.roles?.Voter || "");
      if (roleId) {
        const member = await guild.members.fetch(userId).catch(() => null);
        if (member?.roles?.cache?.has?.(roleId)) {
          await member.roles.remove(roleId, "Ruolo Voter scaduto").catch(() => null);
        }
      }
    }

    await clearVoteRoleExpiry(guildId, userId);
    cleared += 1;
  }

  return cleared;
}

let voteRoleExpiryTimer: ReturnType<typeof setInterval> | null = null;

function startVoteRoleExpiryLoop(client?) {
  if (voteRoleExpiryTimer || !client) return;
  const tick = () =>
    void cleanupExpiredVoteRoles(client).catch((err?) =>
      global.logger?.warn?.("[VOTE ROLE] cleanup:", err?.message || err),
    );
  voteRoleExpiryTimer = setInterval(tick, CLEANUP_INTERVAL_MS);
  voteRoleExpiryTimer.unref?.();
  setTimeout(tick, 25_000).unref?.();
}

export = {
  upsertVoteRole,
  clearVoteRoleExpiry,
  cleanupExpiredVoteRoles,
  startVoteRoleExpiryLoop,
  VOTE_ROLE_EXPIRES_AT_PATH,
};

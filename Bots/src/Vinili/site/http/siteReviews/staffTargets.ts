const { resolveSiteAvatarUrl } = require("../siteLiveAvatars") as typeof import("../siteLiveAvatars");
const {
  STAFF_ROLE_ID,
  MC_HELPER_ROLE_ID,
  STAFF_CACHE_TTL_MS,
} = require("./constants") as typeof import("./constants");
const { displayNameForMember } = require("./helpers") as typeof import("./helpers");

let staffCache = {
  guildId: "",
  expiresAt: 0,
  list: [],
  ids: new Set(),
};

let highStaffCache = {
  guildId: "",
  expiresAt: 0,
  userIds: [],
};

function addScope(entry?, scope?) {
  const s = String(scope || "").trim();
  if (!s) return;
  if (!Array.isArray(entry.scopes)) entry.scopes = [];
  if (!entry.scopes.includes(s)) entry.scopes.push(s);
}

async function getStaffTargets(client?, guild?) {
  const guildId = String(guild?.id || "").trim();
  if (
    guildId &&
    staffCache.guildId === guildId &&
    staffCache.expiresAt > Date.now() &&
    Array.isArray(staffCache.list)
  ) {
    return staffCache;
  }

  const { highStaffRoleIds } = require("../../../Staff/utils/staffRoleHierarchy") as typeof import("../../../Staff/utils/staffRoleHierarchy");
  if (!guild || (!STAFF_ROLE_ID && !highStaffRoleIds().length && !MC_HELPER_ROLE_ID)) {
    staffCache = { guildId, expiresAt: Date.now() + STAFF_CACHE_TTL_MS, list: [], ids: new Set() };
    return staffCache;
  }

  try {
    const { ensureGuildMembersLoaded } = require("../../staff/siteStaffRosterCache") as typeof import("../../staff/siteStaffRosterCache");
    await ensureGuildMembersLoaded(guild);
  } catch (_) {}
  const byId = new Map();

  const collect = async (roleId?, scope?) => {
    if (!roleId) return;
    const role = guild.roles.cache.get(roleId) || (await guild.roles.fetch(roleId).catch(() => null));
    const members = role ? Array.from(role.members.values()) : [];
    for (const member of members) {
      if (!member || (member as any).user?.bot) continue;
      const id = String((member as any).id);
      let entry = byId.get(id);
      if (!entry) {
        entry = {
          id,
          name: displayNameForMember(member),
          avatarUrl:
            resolveSiteAvatarUrl(guild, (member as any).id, "", { size: 128, preferAnimated: true }) || "",
          scopes: [],
        };
        byId.set(id, entry);
      }
      addScope(entry, scope);
    }
  };

  /* Discord staff / HS → lane discord; McHelper → lane minecraft (anche se ha entrambi). */
  await collect(STAFF_ROLE_ID, "discord");
  for (const roleId of highStaffRoleIds()) await collect(roleId, "discord");
  await collect(MC_HELPER_ROLE_ID, "minecraft");

  const list = Array.from(byId.values())
    .map((entry?) => ({
      ...entry,
      scopes: Array.isArray(entry.scopes) && entry.scopes.length ? entry.scopes : ["discord"],
    }))
    .sort((a?, b?) => a.name.localeCompare(b.name, "it", { sensitivity: "base" }));
  const ids = new Set(list.map((entry?) => entry.id));
  staffCache = { guildId, expiresAt: Date.now() + STAFF_CACHE_TTL_MS, list, ids };
  return staffCache;
}

async function getHighStaffUserIds(guild?) {
  const guildId = String(guild?.id || "").trim();
  if (guildId && highStaffCache.guildId === guildId && highStaffCache.expiresAt > Date.now()) {
    return Array.isArray(highStaffCache.userIds) ? highStaffCache.userIds : [];
  }
  const { highStaffRoleIds } = require("../../../Staff/utils/staffRoleHierarchy") as typeof import("../../../Staff/utils/staffRoleHierarchy");
  const roleIds = highStaffRoleIds();
  if (!guild || !roleIds.length) {
    highStaffCache = { guildId, expiresAt: Date.now() + STAFF_CACHE_TTL_MS, userIds: [] };
    return [];
  }
  try {
    const { ensureGuildMembersLoaded } = require("../../staff/siteStaffRosterCache") as typeof import("../../staff/siteStaffRosterCache");
    await ensureGuildMembersLoaded(guild);
  } catch (_) {}
  const userIds = [];
  const seen = new Set();
  for (const roleId of roleIds) {
    const role = guild.roles.cache.get(roleId) || (await guild.roles.fetch(roleId).catch(() => null));
    if (!role) continue;
    for (const member of role.members.values()) {
      if (!member || (member as any).user?.bot) continue;
      const id = String((member as any).id);
      if (seen.has(id)) continue;
      seen.add(id);
      userIds.push(id);
    }
  }
  highStaffCache = { guildId, expiresAt: Date.now() + STAFF_CACHE_TTL_MS, userIds };
  return userIds;
}

export = { getStaffTargets, getHighStaffUserIds };

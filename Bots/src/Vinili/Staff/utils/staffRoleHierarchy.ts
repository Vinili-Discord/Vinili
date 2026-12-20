const IDs = require("../../Config/ids") as typeof import("../../Config/ids");
const {
  remapRoleIdForward,
  memberHasAnyRemappedRole,
} = require("../../Config/emergencyRoleIdRemap") as typeof import("../../Config/emergencyRoleIdRemap");

/** Scala Discord: Staff → Admin → Manager → Founder. Helper/Mod = solo Minecraft. */
const STAFF_LADDER_KEYS_HIGH_TO_LOW = Object.freeze([
  "Founder",
  "Manager",
  "Admin",
  "Staff",
]);

function staffRoleId(key?) {
  const raw = String(IDs.roles?.[key] || "").trim();
  if (!raw) return "";
  return remapRoleIdForward(raw) || raw;
}

function staffLadderRoleIds(keys = STAFF_LADDER_KEYS_HIGH_TO_LOW) {
  return keys.map(staffRoleId).filter(Boolean);
}

/** Remap-aware role check (post emergency role restore). */
function memberHasRoleId(member?, roleIdOrIds?) {
  return memberHasAnyRemappedRole(member, roleIdOrIds);
}

function memberHasConfiguredRole(member?, roleKey?) {
  const id = staffRoleId(roleKey);
  if (!id) return false;
  return memberHasRoleId(member, id);
}

function getHighestStaffLadderRoleId(member?, keys = STAFF_LADDER_KEYS_HIGH_TO_LOW) {
  if (!member?.roles?.cache) return null;
  for (const key of keys) {
    const id = staffRoleId(key);
    if (id && memberHasRoleId(member, id)) return id;
  }
  return null;
}

function memberHasAnyRoleKey(member?, keys?) {
  if (!member?.roles?.cache) return false;
  const ids = staffLadderRoleIds(keys);
  if (ids.some((id?) => memberHasRoleId(member, id))) return true;
  /* Server test: i ruoli staff sono snowflake diversi (mirror remap). */
  try {
    const guildId = String(member.guild?.id || "").trim();
    const {
      isTestMirrorGuild,
      remapRoleIdForGuild,
    } = require("../../Config/testGuildMirrorRemap") as typeof import("../../Config/testGuildMirrorRemap");
    if (!isTestMirrorGuild(guildId)) return false;
    return ids.some((id?) => {
      const mapped = remapRoleIdForGuild(guildId, id);
      return Boolean(mapped && memberHasRoleId(member, mapped));
    });
  } catch (_) {
    return false;
  }
}

const STAFF_PROMOTION_ROLE_UP = Object.freeze({
  [staffRoleId("Member")]: staffRoleId("Staff"),
  [staffRoleId("Staff")]: staffRoleId("Admin"),
  [staffRoleId("Admin")]: staffRoleId("Manager"),
});

const STAFF_COORDINATOR_ROLE_KEYS = Object.freeze([
  "Founder",
  "Manager",
  "Admin",
]);

/** Livello high: CEO (Founder), Manager e Admin. */
const STAFF_HIGH_STAFF_ELIGIBLE_KEYS = Object.freeze([
  "Founder",
  "Manager",
  "Admin",
]);

function highStaffRoleIds() {
  return staffLadderRoleIds(STAFF_HIGH_STAFF_ELIGIBLE_KEYS);
}

function memberIsHighStaffEligible(member?) {
  return memberHasAnyRoleKey(member, STAFF_HIGH_STAFF_ELIGIBLE_KEYS);
}

function memberHasDirectorRole(_member?) {
  return false;
}

function memberCanReviewAppelli(member?) {
  return memberIsHighStaffEligible(member);
}

/** Staffer del mese / della settimana — tolti su ogni depex. */
function stafferAwardRoleIds() {
  return [
    staffRoleId("StafferDelMese"),
    staffRoleId("StafferDellaSettimana"),
  ].filter(Boolean);
}

async function stripStafferAwardRoles(member?) {
  const ids = stafferAwardRoleIds();
  if (!ids.length || !member?.roles?.remove) return member;
  const held = ids.filter((id?) => memberHasRoleId(member, id));
  if (!held.length) return member;
  await member.roles.remove(held).catch(() => null);
  return member;
}

export = {
  STAFF_LADDER_KEYS_HIGH_TO_LOW,
  STAFF_HIGH_STAFF_ELIGIBLE_KEYS,
  STAFF_PROMOTION_ROLE_UP,
  STAFF_COORDINATOR_ROLE_KEYS,
  staffRoleId,
  staffLadderRoleIds,
  memberHasRoleId,
  memberHasConfiguredRole,
  getHighestStaffLadderRoleId,
  memberHasAnyRoleKey,
  highStaffRoleIds,
  memberIsHighStaffEligible,
  memberHasDirectorRole,
  memberCanReviewAppelli,
  stafferAwardRoleIds,
  stripStafferAwardRoles,
};

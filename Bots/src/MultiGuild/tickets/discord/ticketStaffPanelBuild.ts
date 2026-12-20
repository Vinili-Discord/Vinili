const { OverwriteType } = require("discord.js") as typeof import("discord.js");
const { GuildFeatureBucket } = require("../../schemas/guildFeatureBucketSchema") as typeof import("../../schemas/guildFeatureBucketSchema");
const IDs = require("../../../Vinili/Config/ids") as typeof import("../../../Vinili/Config/ids");
const { memberCanAccessPerksTicket } = require("./ticketPerksStaffRoles") as typeof import("./ticketPerksStaffRoles");
const { memberCanAccessPartnershipTicket } = require("./ticketPartnershipStaffRoles") as typeof import("./ticketPartnershipStaffRoles");
const { userAvatarUrlDynamic } = require("../../../shared/discord/guildDiscordIdentity") as typeof import("../../../shared/discord/guildDiscordIdentity");
const { getGuildMemberCached } = require("../../../shared/discord/interactionEntityCache") as typeof import("../../../shared/discord/interactionEntityCache");
const STAFF_ROLE_ID = IDs.roles.Staff;
const HIGHSTAFF_ROLE_ID = IDs.roles.Admin;
const SUPPORT_TICKET_STAFF_ROLE_IDS = [
  IDs.roles.Founder,
  IDs.roles.Manager,
  IDs.roles.Admin,
  IDs.roles.Director,
  IDs.roles.SeniorModerator,
  IDs.roles.Mod,
  IDs.roles.Helper,
  IDs.roles.Staff,
]
  .map((id?) => String(id || "").trim())
  .filter(Boolean);

function hasStaffTicketRole(member?, ticketType?) {
  if (!member?.roles?.cache) return false;
  const type = String(ticketType || "")
    .trim()
    .toLowerCase();
  if (type === "mc_report" || type === "mc_tags" || type === "mc_account" || type === "mc_password") {
    try {
      const { memberHasAnyRoleKey, memberIsHighStaffEligible } = require("../../../Vinili/Staff/utils/staffRoleHierarchy") as typeof import("../../../Vinili/Staff/utils/staffRoleHierarchy");
      if (memberIsHighStaffEligible(member)) return true;
      /* Custom tags, cambio account e reset password: solo high staff. */
      if (type !== "mc_report") return false;
      return memberHasAnyRoleKey(member, ["McHelper", "Helper", "Mod", "SeniorModerator", "Director"]);
    } catch {
      const highIds = [IDs.roles?.Founder, IDs.roles?.Manager, IDs.roles?.Admin].map((id?) => String(id || "").trim()).filter(Boolean);
      if (highIds.some((id) => member.roles.cache.has(id))) return true;
      if (type !== "mc_report") return false;
      return ["McHelper", "Helper", "Mod", "SeniorModerator", "Director"].some((key) => {
        const id = String(IDs.roles?.[key] || "").trim();
        return Boolean(id && member.roles.cache.has(id));
      });
    }
  }
    if (type === "perks") {
    return memberCanAccessPerksTicket(member);
  }
  if (type === "partnership") {
    return memberCanAccessPartnershipTicket(member);
  }
  if (type === "high" || type === "highstaff") {
    try {
      const { memberIsHighStaffEligible } = require("../../../Vinili/Staff/utils/staffRoleHierarchy") as typeof import("../../../Vinili/Staff/utils/staffRoleHierarchy");
      return memberIsHighStaffEligible(member);
    } catch {
      return [IDs.roles?.Founder, IDs.roles?.Manager, IDs.roles?.Admin]
        .map((id?) => String(id || "").trim())
        .filter(Boolean)
        .some((id) => member.roles.cache.has(id));
    }
  }
  try {
    const { memberHasRoleId } = require("../../../Vinili/Staff/utils/staffRoleHierarchy") as typeof import("../../../Vinili/Staff/utils/staffRoleHierarchy");
    return SUPPORT_TICKET_STAFF_ROLE_IDS.some((id?) => memberHasRoleId(member, id));
  } catch {
    return SUPPORT_TICKET_STAFF_ROLE_IDS.some((id?) => member.roles.cache.has(id));
  }
}

function isTicketOpenedByMember(ticketDoc?, memberOrUserId?) {
  const openerId = String(ticketDoc?.userId || "").trim();
  const actorId = String(memberOrUserId?.id || memberOrUserId || "").trim();
  return Boolean(openerId && actorId && openerId === actorId);
}

function memberCanActAsTicketStaff(member?, ticketDoc?) {
  if (isTicketOpenedByMember(ticketDoc, member)) return false;
  return hasStaffTicketRole(member, ticketDoc?.ticketType);
}

export = {
  hasStaffTicketRole,
  isTicketOpenedByMember,
  memberCanActAsTicketStaff,
};
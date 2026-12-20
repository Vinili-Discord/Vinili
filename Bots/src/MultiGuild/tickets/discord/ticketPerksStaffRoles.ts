const IDs = require("../../../Vinili/Config/ids") as typeof import("../../../Vinili/Config/ids");
const { memberIsHighStaffEligible, memberHasRoleId } = require("../../../Vinili/Staff/utils/staffRoleHierarchy") as typeof import("../../../Vinili/Staff/utils/staffRoleHierarchy");

const { highStaffRoleIds } = require("../../../Vinili/Staff/utils/staffRoleHierarchy") as typeof import("../../../Vinili/Staff/utils/staffRoleHierarchy");
const STAFF_ROLE_ID = IDs.roles.Staff;
const PERKS_STAFF_ROLE_IDS = [...highStaffRoleIds(), STAFF_ROLE_ID].filter(Boolean);
/** Ping ticket perks: Admin, Manager e CEO. */
const PERKS_PING_ROLE_IDS = highStaffRoleIds();

function memberCanAccessPerksTicket(member?) {
  if (!member?.roles?.cache) return false;
  if (memberIsHighStaffEligible(member)) return true;
  return Boolean(STAFF_ROLE_ID && memberHasRoleId(member, STAFF_ROLE_ID));
}

export = { PERKS_STAFF_ROLE_IDS, PERKS_PING_ROLE_IDS, memberCanAccessPerksTicket };

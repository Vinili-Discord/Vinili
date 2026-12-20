const IDs = require("../../Config/ids") as typeof import("../../Config/ids");

/** Reviewer per-user vuoti: tutti i resoconti vanno all'High Staff (ruolo). */
const RESOCONTO_SEGMENT_REVIEWER_USER_IDS = {
  pm: [],
  blogger: [],
  staff: [],
  /* Legacy alias → stesso pool HS. */
  helper: [],
  mod: [],
  senior_moderator: [],
  director: [],
};

const STAFF_ROLE_ID_TO_REVIEWER_USER_IDS = {
  [String(IDs.roles?.Staff || "")]: RESOCONTO_SEGMENT_REVIEWER_USER_IDS.staff,
  [String(IDs.roles?.Helper || "")]: RESOCONTO_SEGMENT_REVIEWER_USER_IDS.staff,
  [String(IDs.roles?.Mod || "")]: RESOCONTO_SEGMENT_REVIEWER_USER_IDS.staff,
  [String(IDs.roles?.SeniorModerator || "")]: RESOCONTO_SEGMENT_REVIEWER_USER_IDS.staff,
  [String(IDs.roles?.Director || "")]: RESOCONTO_SEGMENT_REVIEWER_USER_IDS.staff,
};

function normalizeUserIds(ids?) {
  return [...new Set((Array.isArray(ids) ? ids : []).map((id?) => String(id || "").trim()).filter((id?) => /^\d{16,22}$/.test(id)))];
}

function getResocontoReviewerUserIdsForSegment(segment?, staffRoleId = null) {
  const seg = String(segment || "").trim();
  if (seg && RESOCONTO_SEGMENT_REVIEWER_USER_IDS[seg]) {
    return normalizeUserIds(RESOCONTO_SEGMENT_REVIEWER_USER_IDS[seg]);
  }
  const rid = String(staffRoleId || "").trim();
  if (rid && STAFF_ROLE_ID_TO_REVIEWER_USER_IDS[rid]) {
    return normalizeUserIds(STAFF_ROLE_ID_TO_REVIEWER_USER_IDS[rid]);
  }
  return [];
}

function getResocontoSegmentsForReviewerUserId(userId?) {
  const uid = String(userId || "").trim();
  if (!/^\d{16,22}$/.test(uid)) return [];
  return Object.keys(RESOCONTO_SEGMENT_REVIEWER_USER_IDS).filter((segment?) =>
    getResocontoReviewerUserIdsForSegment(segment).includes(uid),
  );
}

function getResocontoReviewerRoleIds() {
  const { highStaffRoleIds } = require("./staffRoleHierarchy") as typeof import("./staffRoleHierarchy");
  return highStaffRoleIds().filter((id?) => /^\d{16,22}$/.test(id));
}

/**
 * Segmenti che l'High Staff non gestisce più:
 * - pm → archiviato col kill-switch Partner Manager
 * - blogger → tolto dall'inbox HS (stesso trattamento dei PM)
 */
function isResocontoSegmentActiveForHighStaff(segment?) {
  const seg = String(segment || "").trim().toLowerCase();
  if (seg === "blogger" || seg === "b") return false;
  if (seg === "pm" || seg === "p" || seg === "partnermanager") {
    try {
      const { isMainPartnerProgramEnabled } = require("../../Partner/core/partnerManagerProgramKillSwitch") as typeof import("../../Partner/core/partnerManagerProgramKillSwitch");
      return isMainPartnerProgramEnabled();
    } catch (_) {
      return false;
    }
  }
  return true;
}

/** workflowKind da escludere da inbox/conteggi/notifiche HS. */
function excludedHighStaffResocontoWorkflowKinds() {
  const out = [];
  if (!isResocontoSegmentActiveForHighStaff("blogger")) out.push("b");
  if (!isResocontoSegmentActiveForHighStaff("pm")) out.push("p");
  return out;
}

function memberHasResocontoReviewerRole(member?) {
  if (!member?.roles?.cache) return false;
  return getResocontoReviewerRoleIds().some((roleId?) => member.roles.cache.has(String(roleId)));
}

function memberIsResocontoReviewerForSegment(member?, segment?, staffRoleId = null) {
  const uid = String(member?.id || "").trim();
  if (!uid) return false;
  if (getResocontoReviewerUserIdsForSegment(segment, staffRoleId).includes(uid)) return true;
  return memberHasResocontoReviewerRole(member);
}

function memberIsExcludedFromResocontoReviewerReward(member?) {
  if (!member?.roles?.cache) return false;
  const blockedRoleIds = [
    IDs.roles?.Founder,
    IDs.roles?.Manager,
  ]
    .map((id?) => String(id || "").trim())
    .filter(Boolean);
  return blockedRoleIds.some((roleId?) => member.roles.cache.has(roleId));
}

function getResocontoButtonAllowedRoleIds(payload: Record<string, any> = {}) {
  const managerId = String(IDs.roles?.Manager || "").trim();
  const founderId = String(IDs.roles?.Founder || "").trim();
  return [...new Set([managerId, founderId, ...getResocontoReviewerRoleIds()].filter((id?) => /^\d{16,22}$/.test(id)))];
}

function memberHasResocontoButtonAccess(member?, payload: Record<string, any> = {}) {
  if (!member?.id) return false;
  const alwaysRoleIds = getResocontoButtonAllowedRoleIds(payload);
  if (member?.roles?.cache && alwaysRoleIds.some((roleId?) => member.roles.cache.has(String(roleId)))) {
    return true;
  }
  if (memberHasResocontoReviewerRole(member)) return true;

  const kind = String(payload.kind || "");
  if (kind === "p") {
    return memberIsResocontoReviewerForSegment(member, "pm");
  }
  if (kind === "b") {
    return memberIsResocontoReviewerForSegment(member, "blogger");
  }

  const staffRoleId = String(payload.roleId || "").trim();
  return memberIsResocontoReviewerForSegment(member, null, staffRoleId);
}

export = {
  getResocontoReviewerUserIdsForSegment,
  getResocontoSegmentsForReviewerUserId,
  getResocontoReviewerRoleIds,
  isResocontoSegmentActiveForHighStaff,
  excludedHighStaffResocontoWorkflowKinds,
  memberHasResocontoReviewerRole,
  memberIsResocontoReviewerForSegment,
  memberIsExcludedFromResocontoReviewerReward,
  getResocontoButtonAllowedRoleIds,
  memberHasResocontoButtonAccess,
};

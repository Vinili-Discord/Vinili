const { memberDisplayName } = require("../../../../shared/discord/guildDiscordIdentity") as typeof import("../../../../shared/discord/guildDiscordIdentity");
const {
  ADMIN_ROLE_ID,
  STAFF_ROLE_ID,
  MC_HELPER_ROLE_ID,
  IDs,
} = require("./constants") as typeof import("./constants");

function resolveGuildId(client?) {
  return String(client?.config?.mainGuildId || IDs.guilds?.main || "").trim();
}

function normalizeRating(value?) {
  const n = Math.round(Number(value) || 0);
  return Math.max(1, Math.min(5, n));
}

function sanitizeContent(value?) {
  return String(value || "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .trim()
    .slice(0, 1200);
}

function sanitizeReplyContent(value?) {
  return String(value || "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .trim()
    .slice(0, 800);
}

function memberCanReplyAsServer(member?) {
  if (!member || member.user?.bot) return false;
  const hasRole = (id?) => {
    const v = String(id || "").trim();
    return Boolean(v && member.roles?.cache?.has?.(v));
  };
  if (hasRole(ADMIN_ROLE_ID)) return true;
  try {
    const { memberIsHighStaffEligible } = require("../../../Staff/utils/staffRoleHierarchy") as typeof import("../../../Staff/utils/staffRoleHierarchy");
    if (memberIsHighStaffEligible(member)) return true;
  } catch (_) {}
  try {
    if (String(member.guild?.ownerId || "") === String(member.id)) return true;
  } catch (_) {
      }
  return false;
}

function displayNameForMember(member?) {
    return memberDisplayName(member) || "Utente";
}

async function resolveGuild(client?) {
  const guildId = resolveGuildId(client);
  if (!guildId) return null;
  return client.guilds.cache.get(guildId) || (await client.guilds.fetch(guildId).catch(() => null));
}

function normalizeContentLang(value?) {
  const raw = String(value || "").trim().toLowerCase();
  if (raw === "en" || raw.indexOf("en-") === 0) return "en";
  return "it";
}

function isPublicReviewKind(kind?) {
  const k = String(kind || "").trim().toLowerCase();
  return k === "server" || k === "bot" || k === "staff" || k === "minecraft";
}

function normalizeStaffScope(value?, allowed?) {
  const raw = String(value || "").trim().toLowerCase();
  const scopes = Array.isArray(allowed) ? allowed.map((x?) => String(x || "").trim().toLowerCase()).filter(Boolean) : [];
  if (raw === "discord" || raw === "minecraft") {
    if (!scopes.length || scopes.includes(raw)) return raw;
  }
  if (scopes.length === 1) return scopes[0];
  return "";
}

function memberHasMcStaffRole(member?) {
  if (!member?.roles?.cache || !MC_HELPER_ROLE_ID) return false;
  return member.roles.cache.has(MC_HELPER_ROLE_ID);
}

function memberHasStaffOrHighStaffRole(member?) {
  if (!member?.roles?.cache) return false;
  if (STAFF_ROLE_ID && member.roles.cache.has(STAFF_ROLE_ID)) return true;
  try {
    const { memberIsHighStaffEligible } = require("../../../Staff/utils/staffRoleHierarchy") as typeof import("../../../Staff/utils/staffRoleHierarchy");
    if (memberIsHighStaffEligible(member)) return true;
  } catch (_) {}
  return false;
}

/** Staff Discord (Staff/HS) o staff Minecraft (McHelper): non recensisce lo staff. */
function memberIsReviewStaff(member?) {
  return memberHasStaffOrHighStaffRole(member) || memberHasMcStaffRole(member);
}

function memberCanWriteStaffReview(member?) {
  if (!member?.roles?.cache) return false;
  return !memberIsReviewStaff(member);
}

function reviewPagePathForKind(kind?) {
  return String(kind || "").trim().toLowerCase() === "bot" ? "/dashboard/recensioni/" : "/recensioni";
}

function reviewNotifOpenUrl(reviewId?, kind?, opts: Record<string, any> = {}) {
  const id = String(reviewId || "").trim();
  const base = reviewPagePathForKind(kind);
  const k = String(kind || "").trim().toLowerCase();
  const reviewHash = id ? `#vc-review-${id}` : "";
  if (k === "staff") {
    const params = new URLSearchParams({ board: "staff" });
    const staffer = String(opts.stafferId || "").trim();
    if (/^\d{5,32}$/.test(staffer)) params.set("staffer", staffer);
    const scope = String(opts.staffScope || "").trim().toLowerCase();
    if (scope === "discord" || scope === "minecraft") params.set("scope", scope);
    return `${base}?${params.toString()}${reviewHash}`;
  }
  /* Network: deep-link sulla sotto-voce Server / Bot / Minecraft */
  if (k === "bot" || k === "minecraft") {
    return id ? `/recensioni/#${k}` : `/recensioni/#${k}`;
  }
  return id ? `${base}${reviewHash}` : base;
}

export = {
  resolveGuildId,
  normalizeRating,
  sanitizeContent,
  sanitizeReplyContent,
  memberCanReplyAsServer,
  displayNameForMember,
  resolveGuild,
  normalizeContentLang,
  isPublicReviewKind,
  normalizeStaffScope,
  memberHasMcStaffRole,
  memberHasStaffOrHighStaffRole,
  memberIsReviewStaff,
  memberCanWriteStaffReview,
  reviewPagePathForKind,
  reviewNotifOpenUrl,
};


const IDs = require("../../Config/ids") as typeof import("../../Config/ids");
const { SiteDocument } = require("../../Community/schemas/communitySchemas") as typeof import("../../Community/schemas/communitySchemas");
const { normalizeSuggestionBoard, boardListQuery, scrubDiscordDefaultAvatarUrl, avatarHashFromDiscordUrl, suggestionBugListClause, BUG_KIND_VALUES } = require("./suggestionFields") as typeof import("./suggestionFields");
const { resolveWebsiteGuildMember } = require("../../site/http/siteRoleRequestApi") as typeof import("../../site/http/siteRoleRequestApi");
const {
  applyLiveAvatarToSuggestionLike,
  collectUserIdsFromSuggestionLikeDocs,
  prefetchGuildMembersForIds,
  prefetchUsersForIds,
} = require("../../site/http/siteLiveAvatars") as typeof import("../../site/http/siteLiveAvatars");
const { SG, MAX_IMAGES, memberCanModerateSuggestions, serveSiteSuggestionFile } = require("./suggestionFiles") as typeof import("./suggestionFiles");
const { serializeSuggestion } = require("./suggestionSerialize") as typeof import("./suggestionSerialize");
const { displayNameForMember, addSiteSuggestionComment, updateSiteSuggestionComment, deleteSiteSuggestionComment, setSiteSuggestionCommentVote } = require("./suggestionComments") as typeof import("./suggestionComments");
const { staffAcceptSiteSuggestion, staffRejectSiteSuggestion, staffSetSiteSuggestionDecision, staffDeleteSiteSuggestion } = require("./suggestionStaff") as typeof import("./suggestionStaff");
const { createSiteSuggestion, setSiteSuggestionVote, updateOwnSiteSuggestion, deleteOwnSiteSuggestion } = require("./suggestionOwn") as typeof import("./suggestionOwn");

const LIST_LIMIT = 60;

const { memberCanAccessStaffFeedbackBoard } = require("../../Staff/utils/staffGuideAccess") as typeof import("../../Staff/utils/staffGuideAccess");

async function resolveGuild(client?) {
  const guildId = String(client?.config?.mainGuildId || IDs.guilds?.main || "").trim();
  if (!guildId) return null;
  return client.guilds.cache.get(guildId) || (await client.guilds.fetch(guildId).catch(() => null));
}

async function getSiteSuggestions(client?, payload: Record<string, any> = {}) {
  const guild = await resolveGuild(client);
  if (!guild) {
    return { ok: false, status: 503, error: "guild_unavailable", message: "Server Discord non disponibile." };
  }

  const board = normalizeSuggestionBoard(payload.board);
  let viewer = null;
  let canAccessStaffBoard = false;
  const accessToken = String(payload.accessToken || "").trim();

  const resolved = accessToken ? await resolveWebsiteGuildMember(client, accessToken).catch(() => null) : null;
  if (resolved && resolved.ok) {
    canAccessStaffBoard = memberCanAccessStaffFeedbackBoard(resolved.member);
    viewer = {
      id: resolved.userId,
      name: displayNameForMember(resolved.member),
      canModerateSuggestions: memberCanModerateSuggestions(resolved.member),
      canAccessStaffBoard,
    };
  }

  // feedbackShowRejected1: lista pubblica include rejected (community + staff); niente filtro $ne.
  const viewerIdEarly = viewer && viewer.id ? String(viewer.id) : "";
  const bugClause = suggestionBugListClause(canAccessStaffBoard, viewerIdEarly);
  const listQuery: Record<string, any> = {
    docType: SG,
    guildId: guild.id,
    ...boardListQuery(board),
  };
  if (bugClause) listQuery.$and = [bugClause];
  const ideaDocsP = SiteDocument.find(listQuery)
    .sort({ updatedAt: -1, createdAt: -1 })
    .limit(LIST_LIMIT)
    .lean()
    .catch(() => []);
  /* Le segnalazioni bug di ogni categoria restano in lista anche se le idee riempiono il limite. */
  const bugQuery: Record<string, any> | null = canAccessStaffBoard
    ? { docType: SG, guildId: guild.id, ...boardListQuery(board), feedbackKind: { $in: [...BUG_KIND_VALUES] } }
    : viewerIdEarly
      ? { docType: SG, guildId: guild.id, ...boardListQuery(board), feedbackKind: { $in: [...BUG_KIND_VALUES] }, userId: viewerIdEarly }
      : null;
  const bugDocsP = bugQuery
    ? SiteDocument.find(bugQuery).sort({ updatedAt: -1, createdAt: -1 }).limit(LIST_LIMIT).lean().catch(() => [])
    : Promise.resolve([]);
  const [ideaDocs, bugDocs] = await Promise.all([ideaDocsP, bugDocsP]);
  const listDocs = [...(Array.isArray(bugDocs) ? bugDocs : []), ...(Array.isArray(ideaDocs) ? ideaDocs : [])];

  if (board === "staff" && !canAccessStaffBoard) {
    return {
      ok: false,
      status: 403,
      error: "forbidden",
      message: "La bacheca Staff è riservata allo staff (Partner Manager esclusi).",
      viewer,
      board: "staff",
    };
  }

  const viewerId = viewer && viewer.id ? String(viewer.id) : "";
  let docs = Array.isArray(listDocs) ? listDocs : [];

  const authorIds = collectUserIdsFromSuggestionLikeDocs(docs);
  await prefetchGuildMembersForIds(guild, authorIds);
  const missingMembers = authorIds
    .map((id?) => String(id || "").trim())
    .filter((id?) => id && !guild.members?.cache?.has?.(id));
  await prefetchUsersForIds(client, missingMembers);

  const seenIds = new Set();
  const suggestions = [];
  for (const d of docs) {
    const id = String(d && d._id ? d._id : "").trim();
    if (!id || seenIds.has(id)) continue;
    seenIds.add(id);
    const serialized = applyLiveAvatarToSuggestionLike(
      serializeSuggestion(d, viewerId, { leanList: true }),
      guild,
      {
        size: 128,
        // feedbackAvatar1: static PNG CDN only; never Discord embed defaults (site coffee fallback).
        preferAnimated: false,
        allowDefault: false,
        client,
      },
    );
    if (serialized) {
      serialized.authorAvatarUrl = scrubDiscordDefaultAvatarUrl(serialized.authorAvatarUrl);
      serialized.authorAvatarHash =
        avatarHashFromDiscordUrl(serialized.authorAvatarUrl) || String(serialized.authorAvatarHash || "").trim();
      if (Array.isArray(serialized.comments)) {
        serialized.comments = serialized.comments.map((c?) => {
          if (!c) return c;
          c.authorAvatarUrl = scrubDiscordDefaultAvatarUrl(c.authorAvatarUrl);
          c.authorAvatarHash = avatarHashFromDiscordUrl(c.authorAvatarUrl) || String(c.authorAvatarHash || "").trim();
          return c;
        });
      }
    }
    suggestions.push(serialized);
  }

  return {
    ok: true,
    status: 200,
    board,
    suggestions,
    viewer,
  };
}

export = {
  getSiteSuggestions,
  createSiteSuggestion,
  updateOwnSiteSuggestion,
  deleteOwnSiteSuggestion,
  addSiteSuggestionComment,
  updateSiteSuggestionComment,
  deleteSiteSuggestionComment,
  setSiteSuggestionCommentVote,
  setSiteSuggestionVote,
  staffAcceptSiteSuggestion,
  staffRejectSiteSuggestion,
  staffSetSiteSuggestionDecision,
  staffDeleteSiteSuggestion,
  serveSiteSuggestionFile,
  MAX_IMAGES,
};

const { minigameStateFindOneLean } = require("../botState/domainStatesStore") as typeof import("../botState/domainStatesStore");

async function isClassicMinigameActive(guildId?, channelId?) {
  const gid = String(guildId || "").trim();
  const cid = String(channelId || "").trim();
  if (!gid || !cid) return false;
  const state = await minigameStateFindOneLean({ guildId: gid, channelId: cid }).catch(() => null);
  if (!state) return false;
  const endsAt =
    state.endsAt instanceof Date ? state.endsAt.getTime() : new Date(state.endsAt).getTime();
  return Number.isFinite(endsAt) && endsAt > Date.now();
}

async function isStarWarsSpecialActive() {
  try {
    const { SiteDocument, SITE_DOCUMENT_TYPE } = require("../../Vinili/Community/schemas/communitySchemas") as typeof import("../../Vinili/Community/schemas/communitySchemas");
    const rows = await SiteDocument.find({
      docType: SITE_DOCUMENT_TYPE.STARWARS_EVENT_STATE,
      ownerId: "__starwars_mg__",
      "payload.status": "active",
    })
      .select("payload.expiresAt payload.status")
      .lean()
      .catch(() => []);
    const now = Date.now();
    for (const row of Array.isArray(rows) ? rows : []) {
      const expiresAt = Date.parse(String(row?.payload?.expiresAt || ""));
      if (!Number.isFinite(expiresAt) || expiresAt > now) return true;
    }
  } catch (_) {}
  return false;
}

async function isChatHubMinigameActive(guildId?, channelId?) {
  if (await isClassicMinigameActive(guildId, channelId)) return true;
  return isStarWarsSpecialActive();
}

export = { isChatHubMinigameActive };

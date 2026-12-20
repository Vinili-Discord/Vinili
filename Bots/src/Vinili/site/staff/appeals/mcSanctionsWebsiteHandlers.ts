/**
 * Elenco sanzioni Minecraft (LiteBans) — preview high staff.
 * Webhook: GET /webhooks/site-mc-sanctions
 */
const IDs = require("../../../Config/ids") as typeof import("../../../Config/ids");
const { fetchDiscordOAuthMe } = require("../../http/discordOauthMe") as typeof import("../../http/discordOauthMe");
const {
  ensureWebsiteGuild,
  fetchWebsiteGuildMember,
} = require("../../http/websiteGuildMemberFetch") as typeof import("../../http/websiteGuildMemberFetch");
const { memberIsHighStaffEligible } = require("../../../Staff/utils/staffRoleHierarchy") as typeof import("../../../Staff/utils/staffRoleHierarchy");
const { isConfigured, listPunishments } = require("./liteBansService") as typeof import("./liteBansService");

function normalizeHeaderSecret(raw?) {
  if (raw == null) return "";
  const s = String(raw).trim();
  if (!s) return "";
  if (s.toLowerCase().startsWith("bearer ")) return s.slice(7).trim();
  return s;
}

async function resolveOAuthUser(accessToken?) {
  const token = String(accessToken || "").trim();
  if (!token) return { ok: false, status: 401, error: "missing_token", message: "Token mancante." };
  const meOut = await fetchDiscordOAuthMe(token, { timeoutMs: 8000 });
  if (!meOut.ok) {
    return {
      ok: false,
      status: Number(meOut.status) || 502,
      error: meOut.error || "discord_unreachable",
      message: meOut.message || "Impossibile contattare Discord.",
    };
  }
  const userId = String(meOut.me?.id || "").trim();
  if (!/^\d{17,20}$/.test(userId)) {
    return { ok: false, status: 401, error: "invalid_user", message: "Profilo Discord non valido." };
  }
  return { ok: true, userId };
}

async function assertHighStaff(client?, userId?) {
  const guildId = String(IDs.guilds?.main || "").trim();
  if (!guildId) {
    return { ok: false, status: 503, error: "misconfigured", message: "Guild principale non configurata." };
  }
  const guild =
    (await ensureWebsiteGuild(client, guildId, 4000).catch(() => null)) ||
    client.guilds.cache.get(guildId) ||
    (await client.guilds.fetch(guildId).catch(() => null));
  if (!guild) {
    return { ok: false, status: 503, error: "guild_unavailable", message: "Server Discord temporaneamente non disponibile." };
  }
  const member = await fetchWebsiteGuildMember(guild, userId, {
    timeoutMs: 3000,
    soft: true,
  }).catch(() => null);
  if (!member || !memberIsHighStaffEligible(member)) {
    return {
      ok: false,
      status: 403,
      error: "preview_forbidden",
      message: "Pannello sanzioni in preview: solo high staff.",
    };
  }
  return { ok: true };
}

async function getWebsiteMcSanctions(client?, accessToken?, query: Record<string, any> = {}) {
  const oauth = await resolveOAuthUser(accessToken);
  if (!oauth.ok) return oauth;
  const gate = await assertHighStaff(client, oauth.userId);
  if (!gate.ok) return gate;

  if (!isConfigured()) {
    return {
      ok: false,
      status: 503,
      error: "litebans_unconfigured",
      message: "LiteBans non configurato sul server API.",
      preview: true,
      items: [],
      counts: { all: 0, ban: 0, mute: 0, kick: 0, warn: 0 },
    };
  }

  const out = await listPunishments({
    kind: query.kind,
    q: query.q,
    page: query.page,
    pageSize: query.pageSize,
  });
  return { ...out, preview: true };
}

export = {
  normalizeHeaderSecret,
  getWebsiteMcSanctions,
};

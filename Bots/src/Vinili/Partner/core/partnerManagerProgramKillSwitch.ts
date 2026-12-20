/**
 * Programma Partner Manager + partnership sul server ufficiale Vinili: archiviato.
 * I tenant MultiGuild con +setup partnership restano operativi.
 *
 * Per riattivare sul main: mettere `ENABLED` a true e ripristinare UI sito/candidature
 * (vedi Bots/archivio/partner-manager/README.md).
 */
const IDs = require("../../Config/ids") as typeof import("../../Config/ids");

/** `false` = programma archiviato sul main. */
const ENABLED = false;

function isMainPartnerProgramEnabled() {
  return ENABLED === true;
}

function isMainPartnerProgramGuild(guildId?: string | null) {
  const gid = String(guildId || "").trim();
  if (!gid) return false;
  try {
    const { isViniliFullFeatureGuild } = require("../../../MultiGuild/core/guildFeatureScope") as typeof import("../../../MultiGuild/core/guildFeatureScope");
    if (isViniliFullFeatureGuild(gid)) return true;
  } catch (_) {}
  try {
    const { isViniliProtectedGuild } = require("../../../MultiGuild/core/viniliProtectedGuilds") as typeof import("../../../MultiGuild/core/viniliProtectedGuilds");
    if (isViniliProtectedGuild(gid)) return true;
  } catch (_) {}
  const main = String(IDs.guilds?.main || "").trim();
  return Boolean(main && gid === main);
}

/** Partnership / PM shop / candidature PM disabilitati su questo guild. */
function isMainPartnerProgramDisabledForGuild(guildId?: string | null) {
  if (isMainPartnerProgramEnabled()) return false;
  return isMainPartnerProgramGuild(guildId);
}

export = {
  ENABLED,
  isMainPartnerProgramEnabled,
  isMainPartnerProgramGuild,
  isMainPartnerProgramDisabledForGuild,
};

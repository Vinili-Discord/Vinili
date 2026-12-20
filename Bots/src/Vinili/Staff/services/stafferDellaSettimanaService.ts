"use strict";

const IDs = require("../../Config/ids") as typeof import("../../Config/ids");
const { GlobalSettings } = require("../../Community/schemas/communitySchemas") as typeof import("../../Community/schemas/communitySchemas");
const {
  getStaffWeekKeyNow,
} = require("../../Staff/utils/stafferDellaSettimanaWeekKey") as typeof import("../../Staff/utils/stafferDellaSettimanaWeekKey");
/* Marker: stafferMonthBridge1 */
/* Feature dismessa: Staffer della settimana non assegna più bonus né gira in cron. */

function stafferDellaSettimanaRoleId() {
  return String(IDs.roles?.StafferDellaSettimana || "").trim();
}

async function persistStafferDellaSettimanaState(guildId?, userId?, weekKey?) {
  const gid = String(guildId || "").trim();
  if (!gid) return;
  await GlobalSettings.findOneAndUpdate(
    { guildId: gid },
    {
      $set: {
        stafferDellaSettimanaState: {
          userId: userId ? String(userId) : null,
          weekKey: weekKey ? String(weekKey) : null,
          updatedAt: new Date(),
        },
      },
      $setOnInsert: { guildId: gid },
    },
    { upsert: true },
  ).catch(() => null);
}

/** Feature dismessa: niente più bonus pausa/scambi da Staffer della settimana. */
async function onStafferDellaSettimanaRoleAdded(guildId?, userId?) {
  const weekKey = getStaffWeekKeyNow();
  await persistStafferDellaSettimanaState(guildId, userId, weekKey);
  return { ok: true, skipped: "feature_removed", granted: 0 };
}

async function tickStafferDellaSettimanaWeek(_client?) {
  return { ok: true, skipped: "feature_removed", holders: 0, granted: [] };
}

let loopStarted = false;
/** Feature dismessa: non avviare il cron domenicale. */
function startStafferDellaSettimanaLoop(_client?) {
  if (loopStarted) return null;
  loopStarted = true;
  return null;
}

export = {
  stafferDellaSettimanaRoleId,
  onStafferDellaSettimanaRoleAdded,
  tickStafferDellaSettimanaWeek,
  startStafferDellaSettimanaLoop,
};

/**
 * Accademia militare: avviso (sito + push) quando apre la prossima fascia (ogni 4h UTC).
 * Solo chi ha già giocato almeno una prova. Allineamento iniziale con i già giocati.
 */
"use strict";

const __path = require("path") as typeof import("path");
const __eventCoreVinili = (rel: string) => __path.join(__path.resolve(__dirname, "../../../../../../src/Vinili"), rel);

const { enqueueSiteInAppNotification } = require(__eventCoreVinili(
  "site/notifications/siteInAppNotificationsService",
)) as typeof import("../../../../../../src/Vinili/site/notifications/siteInAppNotificationsService");
const { shouldStartExternalWorkerLoop } = require(__eventCoreVinili(
  "../shared/runtime/externalWorkerGate",
)) as typeof import("../../../../../../src/shared/runtime/externalWorkerGate");
const {
  claimAccademiaReadyNotifications,
  syncAccademiaRemindersFromPlayed,
} = require("./starWarsSiteGamesService") as typeof import("./starWarsSiteGamesService");

const ACCADEMIA_URL = "https://www.vinili.xyz/evento/?t=accademia";
const TICK_MS = 60_000;

let timer: ReturnType<typeof setInterval> | null = null;
let running = false;
let syncedOnce = false;

async function runAccademiaRemindTick(client?) {
  if (running) return { skipped: true };
  running = true;
  try {
    if (!syncedOnce) {
      syncedOnce = true;
      await syncAccademiaRemindersFromPlayed().catch((err?) => {
        global.logger?.warn?.("[SW ACCADEMIA REMIND] sync failed:", err?.message || err);
        return null;
      });
    }
    const ready = await claimAccademiaReadyNotifications(client);
    let sent = 0;
    for (const r of ready) {
      try {
        const { shouldSkipSiteInAppNotif } = require(__eventCoreVinili(
          "site/http/siteNotifPrefs",
        )) as typeof import("../../../../../../src/Vinili/site/http/siteNotifPrefs");
        if (await shouldSkipSiteInAppNotif(r.guildId, r.userId, { kind: "accademia_reminder" })) continue;
      } catch {
        /* in dubbio si manda */
      }
      const ok = await enqueueSiteInAppNotification({
        guildId: r.guildId,
        userId: r.userId,
        title: "Accademia militare",
        body: "Nuova fascia di addestramento: puoi rifare la prova di mira.",
        kind: "accademia_reminder",
        openUrl: ACCADEMIA_URL,
        dedupeKey: `accademia_ready_${r.at}`,
        dedupeWindowMs: 2 * 60 * 60 * 1000,
        pushTtlSeconds: 60 * 60 * 4,
      }).catch((err?) => {
        global.logger?.warn?.("[SW ACCADEMIA REMIND] notif failed:", r.userId, err?.message || err);
        return false;
      });
      if (ok) sent += 1;
    }
    return { ok: true, ready: ready.length, sent };
  } catch (err) {
    global.logger?.error?.("[SW ACCADEMIA REMIND] tick failed:", err?.message || err);
    return { ok: false };
  } finally {
    running = false;
  }
}

function startStarWarsAccademiaRemindLoop(client?) {
  if (!shouldStartExternalWorkerLoop("COMMUNITY_POLL")) return null;
  if (!client || timer) return timer;
  void runAccademiaRemindTick(client);
  timer = setInterval(() => {
    void runAccademiaRemindTick(client);
  }, TICK_MS);
  timer.unref?.();
  return timer;
}

export = { startStarWarsAccademiaRemindLoop, runAccademiaRemindTick };

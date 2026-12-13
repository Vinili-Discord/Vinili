/**
 * Promemoria calendario avvento Star Wars (Europe/Rome 00:00):
 * sito + push; DM Discord solo se push sito non attiva.
 * Destinatari = smistati (factionId). Skip se il giorno è già riscattato.
 */
"use strict";

const cron = require("node-cron") as typeof import("node-cron");
const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require("discord.js") as typeof import("discord.js");

const __path = require("path") as typeof import("path");
const __eventCoreVinili = (rel: string) => __path.join(__path.resolve(__dirname, "../../../../../../src/Vinili"), rel);

const IDs = require(__eventCoreVinili("Config/ids")) as typeof import("../../../../../../src/Vinili/Config/ids");
const { ActivityUserProfile } = require(__eventCoreVinili("Community/schemas/communitySchemas")) as typeof import("../../../../../../src/Vinili/Community/schemas/communitySchemas");
const { sendDm } = require(__eventCoreVinili("Community/utils/noDmList")) as typeof import("../../../../../../src/Vinili/Community/utils/noDmList");
const { enqueueSiteInAppNotification } = require(__eventCoreVinili(
  "site/notifications/siteInAppNotificationsService",
)) as typeof import("../../../../../../src/Vinili/site/notifications/siteInAppNotificationsService");
const { shouldSkipDiscordDmForActiveWebPush } = require(__eventCoreVinili(
  "site/http/siteNotifPrefs",
)) as typeof import("../../../../../../src/Vinili/site/http/siteNotifPrefs");
const {
  getClientGuildCached,
  getGuildMemberCached,
  getUserCached,
} = require(__eventCoreVinili("../shared/discord/interactionEntityCache")) as typeof import("../../../../../../src/shared/discord/interactionEntityCache");
const { isBotPresentInGuild } = require(__eventCoreVinili(
  "../shared/discord/botGuildPresence",
)) as typeof import("../../../../../../src/shared/discord/botGuildPresence");
const { shouldStartExternalWorkerLoop } = require(__eventCoreVinili(
  "../shared/runtime/externalWorkerGate",
)) as typeof import("../../../../../../src/shared/runtime/externalWorkerGate");
const { adventSlotForRomeDate } = require("../../Utils/Eventi/starWarsEventCalendar") as typeof import("../../Utils/Eventi/starWarsEventCalendar");
const { getAdventDay } = require("../../Utils/Eventi/starWarsAdventCatalog") as typeof import("../../Utils/Eventi/starWarsAdventCatalog");

const DEFAULT_TZ = "Europe/Rome";
/* Hub evento (l’avvento non ha più una pagina dedicata: /evento/avvento → /evento/). */
const AVVENTO_URL = "https://www.vinili.xyz/evento/";
const SW_FACTION_PATH = "profile.events.starwars.factionId";
const SW_CLAIMED_PATH = "profile.events.starwars.advent.claimed";
const SW_REMINDED_PATH = "profile.events.starwars.advent.lastRemindedDay";

let cronMain: any = null;
let cronBackup: any = null;
let tickRunning = false;
let bootCatchupDone = false;

function normalizeId(v?) {
  return String(v || "").trim();
}

function mainGuildId(client?) {
  return normalizeId(client?.config?.mainGuildId || IDs.guilds?.main);
}

function alreadyClaimedToday(profile?, day?) {
  const claimed = profile?.events?.starwars?.advent?.claimed;
  if (!claimed || typeof claimed !== "object") return false;
  return Boolean(claimed[String(day)]);
}

async function claimRemindDay(guildId?, userId?, day?) {
  const gid = normalizeId(guildId);
  const uid = normalizeId(userId);
  const d = String(day || "");
  if (!gid || !uid || !d) return false;
  const res = await ActivityUserProfile.findOneAndUpdate(
    {
      guildId: gid,
      userId: uid,
      [SW_FACTION_PATH]: { $exists: true, $type: "string", $ne: "" },
      $or: [
        { [SW_REMINDED_PATH]: { $ne: d } },
        { [SW_REMINDED_PATH]: { $exists: false } },
        { [SW_REMINDED_PATH]: null },
        { [SW_REMINDED_PATH]: "" },
      ],
    },
    { $set: { [SW_REMINDED_PATH]: d } },
    { new: true },
  ).catch(() => null);
  return Boolean(res);
}

async function releaseRemindDay(guildId?, userId?, day?) {
  await ActivityUserProfile.updateOne(
    {
      guildId: normalizeId(guildId),
      userId: normalizeId(userId),
      [SW_REMINDED_PATH]: String(day || ""),
    },
    { $unset: { [SW_REMINDED_PATH]: 1 } },
  ).catch(() => null);
}

function rewardLabelForDay(day?) {
  const def = getAdventDay(day);
  return String(def?.label || `Giorno ${day}`).trim();
}

function buildSiteOpts(guildId?, userId?, day?) {
  const label = rewardLabelForDay(day);
  return {
    guildId: normalizeId(guildId),
    userId: normalizeId(userId),
    title: `Avvento · giorno ${day}`,
    body: `È disponibile la casella di oggi: ${label}. Ritirala sul sito prima di mezzanotte.`,
    kind: "advent_reminder",
    openUrl: AVVENTO_URL,
    dedupeKey: `advent_reminder_${day}`,
    dedupeWindowMs: 20 * 60 * 60 * 1000,
  };
}

function buildDmPayload(day?) {
  const label = rewardLabelForDay(day);
  const embed = new EmbedBuilder()
    .setColor(0xd4a017)
    .setTitle(`Calendario dell'Avvento · giorno ${day}`)
    .setDescription(`Nuova casella disponibile: **${label}**.\nRitirala sul sito prima di mezzanotte.`)
    .setURL(AVVENTO_URL);
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel("Apri l'Avvento").setURL(AVVENTO_URL),
  );
  return { embeds: [embed], components: [row] };
}

async function dispatchAdventRemind(client?, opts: Record<string, any> = {}) {
  const gid = normalizeId(opts.guildId || mainGuildId(client));
  const uid = normalizeId(opts.userId);
  const day = Math.floor(Number(opts.day));
  if (!gid || !uid || !Number.isFinite(day) || day < 1 || day > 25) return { ok: false };

  if (!isBotPresentInGuild(client, gid)) {
    return { ok: true, skippedBotAbsent: true };
  }

  const guild = await getClientGuildCached(client, gid);
  const member = guild ? await getGuildMemberCached(guild, uid) : null;
  if (!guild || !member) return { ok: true, skippedNotInGuild: true };

  try {
    const { shouldSkipSiteInAppNotif } = require(__eventCoreVinili("site/http/siteNotifPrefs")) as typeof import("../../../../../../src/Vinili/site/http/siteNotifPrefs");
    if (await shouldSkipSiteInAppNotif(gid, uid, { kind: "advent_reminder" })) {
      return { ok: true, skippedMuted: true };
    }
  } catch {
    /* in dubbio si manda */
  }

  const claimed = await claimRemindDay(gid, uid, day);
  if (!claimed) return { ok: true, skippedDuplicate: true };

  const siteOpts = buildSiteOpts(gid, uid, day);
  let siteOk = false;
  try {
    siteOk = await enqueueSiteInAppNotification({
      ...siteOpts,
      pushTtlSeconds: 60 * 60 * 14,
    });
  } catch (err) {
    global.logger?.warn?.("[SW ADVENT REMIND] site notif failed:", uid, err?.message || err);
    siteOk = false;
  }
  if (!siteOk) {
    await releaseRemindDay(gid, uid, day);
    return { ok: false, siteEnqueueFailed: true };
  }

  const skipDmForPush = await shouldSkipDiscordDmForActiveWebPush(gid, uid, siteOpts).catch(() => false);
  if (skipDmForPush) return { ok: true, delivered: true, skippedDiscordForWebPush: true };

  let user = member.user || (await getUserCached(client, uid));
  if (!user && client?.users?.fetch) user = await client.users.fetch(uid).catch(() => null);
  if (!user) return { ok: true, delivered: false };

  const sent = await sendDm(user, buildDmPayload(day), {
    guildId: gid,
    category: "advent",
    skipIfWebPush: true,
    webPushNotifMeta: siteOpts,
  }).catch(() => null);

  return { ok: true, delivered: Boolean(sent) };
}

/**
 * @param {{ onlyUnclaimed?: boolean }} [opts]
 * onlyUnclaimed=true (default): salta chi ha già ritirato il giorno corrente.
 */
async function runAdventRemindTick(client?, opts: Record<string, any> = {}) {
  if (tickRunning) return { skipped: true };
  tickRunning = true;
  try {
    const gid = mainGuildId(client);
    if (!gid || !client) return { ok: false };
    const day = adventSlotForRomeDate(new Date());
    if (day == null) return { ok: true, skippedSeasonClosed: true };

    const onlyUnclaimed = opts.onlyUnclaimed !== false;
    let scanned = 0;
    let sent = 0;
    let skippedClaimed = 0;

    const cursor = ActivityUserProfile.find({
      guildId: gid,
      [SW_FACTION_PATH]: { $exists: true, $type: "string", $ne: "" },
    })
      .select({
        userId: 1,
        [SW_FACTION_PATH]: 1,
        [`${SW_CLAIMED_PATH}.${day}`]: 1,
        [SW_REMINDED_PATH]: 1,
      })
      .lean()
      .cursor();

    for await (const doc of cursor) {
      scanned += 1;
      const uid = normalizeId(doc?.userId);
      if (!uid) continue;
      if (onlyUnclaimed && alreadyClaimedToday(doc.profile, day)) {
        skippedClaimed += 1;
        continue;
      }
      const out = await dispatchAdventRemind(client, { guildId: gid, userId: uid, day });
      if (out?.delivered || out?.skippedDiscordForWebPush) sent += 1;
    }

    /* riepilogo solo con BOOT_VERBOSE=1: nel registro sembrava un errore */
    if (String(process.env.BOOT_VERBOSE || "").trim() === "1") {
      global.logger?.info?.(
        `[SW ADVENT REMIND] day=${day} scanned=${scanned} nudged=${sent} skippedClaimed=${skippedClaimed}`,
      );
    }
    return { ok: true, day, scanned, sent, skippedClaimed };
  } catch (err) {
    global.logger?.error?.("[SW ADVENT REMIND] tick failed:", err?.message || err);
    return { ok: false, error: String(err?.message || err) };
  } finally {
    tickRunning = false;
  }
}

function startStarWarsAdventRemindLoop(client?) {
  if (!shouldStartExternalWorkerLoop("COMMUNITY_POLL")) return null;
  if (!client) return null;

  if (!cronMain) {
    cronMain = cron.schedule(
      "0 0 * * *",
      () => {
        void runAdventRemindTick(client, { onlyUnclaimed: true }).catch((e?) =>
          global.logger?.error?.("[SW ADVENT REMIND] 00:00 failed:", e),
        );
      },
      { timezone: DEFAULT_TZ, noOverlap: true },
    );

    cronBackup = cron.schedule(
      "5 0 * * *",
      () => {
        void runAdventRemindTick(client, { onlyUnclaimed: true }).catch((e?) =>
          global.logger?.error?.("[SW ADVENT REMIND] 00:05 failed:", e),
        );
      },
      { timezone: DEFAULT_TZ, noOverlap: true },
    );

    if (String(process.env.BOOT_VERBOSE || "").trim() === "1") {
      global.logger?.info?.("[SW ADVENT REMIND] cron Europe/Rome 00:00+00:05");
    }
  }

  /* Al boot: avvisa subito chi non ha ancora ritirato la casella di oggi. */
  if (!bootCatchupDone && adventSlotForRomeDate(new Date()) != null) {
    bootCatchupDone = true;
    setTimeout(() => {
      void runAdventRemindTick(client, { onlyUnclaimed: true }).catch((e?) =>
        global.logger?.error?.("[SW ADVENT REMIND] boot catch-up failed:", e),
      );
    }, 12_000);
  }

  return cronMain;
}

export = {
  startStarWarsAdventRemindLoop,
  runAdventRemindTick,
  dispatchAdventRemind,
};

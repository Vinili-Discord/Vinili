const {
  EXTRA_FIXED_MOVIE_NIGHTS,
  getRomeDateKey,
  getExtraFixedMovieNight,
  getFixedMovieTitleForDate,
  getFixedMovieDescriptionForDate,
  formatExtraMovieNightStaffDateLabel,
  resolveExtraMovieNightDateKey,
  getExtraMovieNightState,
  patchExtraMovieNightState,
  getMovieNightEventStartDate,
  shouldAttemptMovieNightStageCloseRecovery,
} = require("./movieNightSchedule") as typeof import("./movieNightSchedule");
const { findExtraMovieNightEvent, MOVIE_NIGHT_EVENT_CHANNEL_ID } = require("./movieNightEvents") as typeof import("./movieNightEvents");
const {
  EVENTS_ROLE_ID,
  SERATA_FILM_ROLE_ID,
  STAFF_COMMUNICATION_ROLE_ID,
  buildDiscordEventUrl,
  buildMovieNightStaffCommunicationMessage,
  buildFinalMovieNightAnnouncementMessage,
  buildMovieNightStartAnnouncementMessage,
  STAR_WARS_EVENT_ROLE_ID,
} = require("./movieNightMessages") as typeof import("./movieNightMessages");
const { fetchItalianMovieDescription } = require("./movieNightDescriptions") as typeof import("./movieNightDescriptions");
const { ensureMovieNightScheduledEventPoster } = require("./movieNightEventPoster") as typeof import("./movieNightEventPoster");
const { ANNOUNCEMENT_CHANNEL_ID } = require("./movieNightVotes") as typeof import("./movieNightVotes");
const { fetchAnnouncementChannel, fetchStaffCommunicationChannel, pruneOlderMovieNightStaffCommunications } = require("./movieNightStatus") as typeof import("./movieNightStatus");
const {
  openMovieNightStagePermissions,
  isSerataFilmStageLive,
  isSerataFilmScheduledEventActive,
} = require("./movieNightStage") as typeof import("./movieNightStage");
const { getClientGuildCached, getGuildChannelCached } = require("../../../shared/discord/interactionEntityCache") as typeof import("../../../shared/discord/interactionEntityCache");
const IDs = require("../../Config/ids") as typeof import("../../Config/ids");
const { startSerataFilmSession } = require("../../Staff/services/staffAutoValutazioniService") as typeof import("../../Staff/services/staffAutoValutazioniService");

async function resolveExtraAnnouncementDescription(eventDateKey?, title?) {
  const key = String(eventDateKey || "").trim();
  const fromSchedule = key
    ? String(EXTRA_FIXED_MOVIE_NIGHTS.get(key)?.description || "").trim()
    : "";
  if (fromSchedule) return fromSchedule;
  const fromDate = getFixedMovieDescriptionForDate(
    key ? new Date(`${key}T12:00:00+01:00`) : new Date(),
  );
  if (fromDate) return fromDate;
  return fetchItalianMovieDescription(title);
}

async function runExtraMovieNightFinalAnnouncementCheck(client?, opts: Record<string, any> = {}) {
  const now = opts.now || new Date();
  const slot = String(opts.slot || "").trim().toLowerCase(); // eve | day
  const eventDateKey =
    slot === "eve"
      ? (() => {
          const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
          return getExtraFixedMovieNight(tomorrow) ? getRomeDateKey(tomorrow) : "";
        })()
      : resolveExtraMovieNightDateKey(now);
  if (!eventDateKey) return { skipped: true, reason: "no_extra_movie_tonight" };
  const title = String(EXTRA_FIXED_MOVIE_NIGHTS.get(eventDateKey)?.title || "").trim();
  if (!title) return { skipped: true, reason: "extra_title_missing", eventDateKey };
  const all = await getExtraMovieNightState();
  const state = all[eventDateKey] && typeof all[eventDateKey] === "object" ? all[eventDateKey] : {};
  const alreadyKey = slot === "eve" ? "finalEveMessageId" : "finalDayMessageId";
  if (!opts.force && state[alreadyKey]) {
    return { skipped: true, reason: "already_announced", eventDateKey, slot };
  }
  const channel = await fetchAnnouncementChannel(client);
  if (!channel?.isTextBased?.() || !channel?.send) {
    return { skipped: true, reason: "announcement_channel_unavailable", eventDateKey };
  }
  const description = await resolveExtraAnnouncementDescription(eventDateKey, title);
  const guildId = String(IDs.guilds?.main || client?.config?.mainGuildId || "");
  const guild = guildId ? await getClientGuildCached(client, guildId).catch(() => null) : null;
  const event = guild ? await findExtraMovieNightEvent(guild, eventDateKey, now) : null;
  if (event) {
    await ensureMovieNightScheduledEventPoster(event, { now }).catch((err?) => {
      global.logger?.warn?.("[MOVIE NIGHT EXTRA] poster apply failed:", err?.message || err);
    });
  }
  const announceSlot = slot === "eve" ? "friday" : "saturday";
  const message = await channel.send({
    content: buildFinalMovieNightAnnouncementMessage({
      title,
      description,
      eventUrl: buildDiscordEventUrl(guildId || IDs.guilds?.main, event?.id || state.eventId),
      saturdayKey: eventDateKey,
      announceSlot,
    }),
    allowedMentions: { roles: [...new Set([EVENTS_ROLE_ID, SERATA_FILM_ROLE_ID, STAR_WARS_EVENT_ROLE_ID].filter(Boolean))] },
    __skipNoticeEmbed: true,
  });
  await patchExtraMovieNightState(eventDateKey, {
    title,
    description,
    eventId: String(event?.id || state.eventId || ""),
    guildId: String(guild?.id || guildId || ""),
    [alreadyKey]: String(message.id || ""),
    finalAnnouncedAt: new Date().toISOString(),
  });
  try {
    const staffChannel = await fetchStaffCommunicationChannel(client);
    /* Serate di Natale: non valgono per lo staff, quindi niente comunicazione (che parla di valutazioni negative). */
    const { isChristmasMovieNightDateKey } = require("./movieNightSchedule") as typeof import("./movieNightSchedule");
    const staffOptional = isChristmasMovieNightDateKey(eventDateKey);
    if (!staffOptional && staffChannel?.isTextBased?.() && staffChannel?.send && !state.staffCommunicationMessageId) {
      const labelDate = slot === "eve" ? new Date(now.getTime() + 24 * 60 * 60 * 1000) : now;
      const staffMsg = await staffChannel.send({
        content: buildMovieNightStaffCommunicationMessage({
          title,
          dateLabel: formatExtraMovieNightStaffDateLabel(labelDate, { eve: slot === "eve" }),
        }),
        allowedMentions: { roles: [STAFF_COMMUNICATION_ROLE_ID] },
        __skipNoticeEmbed: true,
      });
      await patchExtraMovieNightState(eventDateKey, {
        staffCommunicationMessageId: String(staffMsg?.id || ""),
      });
      await pruneOlderMovieNightStaffCommunications(client, { keepMessageId: String(staffMsg?.id || "") }).catch((err?) => {
        global.logger?.warn?.("[MOVIE NIGHT EXTRA] pulizia comunicazioni staff:", err?.message || err);
      });
    }
  } catch (err) {
    global.logger?.warn?.("[MOVIE NIGHT EXTRA] staff communication failed:", err?.message || err);
  }
  global.logger?.info?.("[MOVIE NIGHT EXTRA] final announce", { eventDateKey, slot, title, messageId: message.id });
  return { ok: true, eventDateKey, slot, title, messageId: String(message.id || "") };
}

/** Dopo questo, niente recovery “apertura palco” (evita ripost a caso a fine serata). */
const EXTRA_EVENT_START_LATE_MS = 30 * 60 * 1000;

async function runExtraMovieNightEventStartCheck(client?, opts: Record<string, any> = {}) {
  const now = opts.now || new Date();
  const eventDateKey = resolveExtraMovieNightDateKey(now);
  if (!eventDateKey) return { skipped: true, reason: "no_extra_movie" };
  const title = String(EXTRA_FIXED_MOVIE_NIGHTS.get(eventDateKey)?.title || "").trim();
  if (!title) return { skipped: true, reason: "extra_title_missing" };
  const all = await getExtraMovieNightState();
  const state = all[eventDateKey] && typeof all[eventDateKey] === "object" ? all[eventDateKey] : {};
  if (!opts.force && state.eventStartMessageId) {
    return { skipped: true, reason: "already_started", eventDateKey };
  }
  if (!opts.force && state.stageCloseMessageId) {
    return { skipped: true, reason: "already_closed", eventDateKey };
  }
  const mainGuildId = String(IDs.guilds?.main || client?.config?.mainGuildId || "");
  const guild = mainGuildId ? await getClientGuildCached(client, mainGuildId).catch(() => null) : null;
  if (!guild) return { skipped: true, reason: "guild_unavailable" };
  const event = await findExtraMovieNightEvent(guild, eventDateKey, now);
  if (!event) return { skipped: true, reason: "no_event" };
  const status = Number(event.status || 0);
  if (status === 3 || status === 4) return { skipped: true, reason: "event_ended" };
  const startMs = Number(event.scheduledStartTimestamp || getMovieNightEventStartDate(event)?.getTime() || 0);
  /* Niente anticipo: lo sweep ogni 2 min altrimenti partiva a :44 per un evento :45. */
  if (status === 1 && startMs && now.getTime() < startMs) {
    return { skipped: true, reason: "event_not_due" };
  }
  /* Niente ripost ore dopo: se abbiamo saltato la finestra, basta. */
  if (!opts.force && startMs && now.getTime() > startMs + EXTRA_EVENT_START_LATE_MS) {
    return { skipped: true, reason: "event_start_window_passed", eventDateKey };
  }
  const permissionsOpened = await openMovieNightStagePermissions(guild);
  const channel = guild.channels.cache.get(ANNOUNCEMENT_CHANNEL_ID) || (await getGuildChannelCached(guild, ANNOUNCEMENT_CHANNEL_ID));
  if (!channel?.isTextBased?.() || !channel?.send) {
    return { skipped: true, reason: "announcement_channel_unavailable", permissionsOpened };
  }
  const message = await channel.send({
    content: buildMovieNightStartAnnouncementMessage(title),
    allowedMentions: { parse: ["everyone"], roles: [SERATA_FILM_ROLE_ID, STAR_WARS_EVENT_ROLE_ID].filter(Boolean) },
    __skipNoticeEmbed: true,
  });
  await patchExtraMovieNightState(eventDateKey, {
    title,
    eventId: String(event.id || ""),
    guildId: String(guild.id || ""),
    eventStartMessageId: String(message.id || ""),
    eventStartAnnouncedAt: new Date().toISOString(),
    stagePermissionsOpenedAt: permissionsOpened ? new Date().toISOString() : state.stagePermissionsOpenedAt || "",
  });
  await startSerataFilmSession(event).catch((err?) => {
    global.logger?.warn?.("[MOVIE NIGHT EXTRA] staff session start failed:", err?.message || err);
  });
  return { ok: true, eventDateKey, title, messageId: String(message.id || ""), permissionsOpened };
}

async function runExtraMovieNightStageCloseCheck(client?, opts: Record<string, any> = {}) {
  const now = opts.now || new Date();
  const eventDateKey = resolveExtraMovieNightDateKey(now);
  if (!eventDateKey) return { skipped: true, reason: "no_extra_movie" };
  if (!shouldAttemptMovieNightStageCloseRecovery(now) && !opts.force) {
    return { skipped: true, reason: "outside_window" };
  }
  const title = String(EXTRA_FIXED_MOVIE_NIGHTS.get(eventDateKey)?.title || getFixedMovieTitleForDate(now) || "il film scelto").trim();
  const all = await getExtraMovieNightState();
  const state = all[eventDateKey] && typeof all[eventDateKey] === "object" ? all[eventDateKey] : {};
  if (!opts.force && state.stageCloseMessageId) {
    return { skipped: true, reason: "already_closed", eventDateKey };
  }
  const mainGuildId = String(IDs.guilds?.main || client?.config?.mainGuildId || "");
  const guild = mainGuildId ? await getClientGuildCached(client, mainGuildId).catch(() => null) : null;
  if (!guild) return { skipped: true, reason: "guild_unavailable" };
  if (!opts.force && (await isSerataFilmStageLive(guild))) {
    return { skipped: true, reason: "stage_still_live" };
  }
  if (!opts.force && (await isSerataFilmScheduledEventActive(guild))) {
    return { skipped: true, reason: "event_still_active" };
  }
  /* Se la chiusura vera è già in canale (dedupe per data), solo allinea lo stato EXTRA. */
  try {
    const { findRecentMovieNightEndAnnouncementInChannel } = require("./movieNightReviewThread") as typeof import("./movieNightReviewThread");
    const { resolveTextChannelForMovieNight } = require("./movieNightStatus") as typeof import("./movieNightStatus");
    const channel = await resolveTextChannelForMovieNight(guild);
    const existing = channel
      ? await findRecentMovieNightEndAnnouncementInChannel(channel, guild.client, eventDateKey)
      : null;
    if (existing?.id && !opts.force) {
      await patchExtraMovieNightState(eventDateKey, {
        title,
        stageCloseMessageId: String(existing.id),
        stageClosedAt: new Date(Number(existing.createdTimestamp || Date.now())).toISOString(),
        reviewThreadId: String(existing.thread?.id || state.reviewThreadId || ""),
      });
      return { ok: true, skipped: true, reason: "close_already_in_channel", eventDateKey, messageId: String(existing.id) };
    }
  } catch (err) {
    global.logger?.warn?.("[MOVIE NIGHT EXTRA] close channel dedupe failed:", err?.message || err);
  }
  const { handleMovieNightStageClose } = require("./movieNightStageCloseFlow") as typeof import("./movieNightStageCloseFlow");
  // riusa la chiusura stage standard ma con weekKey = eventDateKey per tracking review
  const result = await handleMovieNightStageClose(
    { guild, channelId: MOVIE_NIGHT_EVENT_CHANNEL_ID, client: guild.client },
    { now, force: Boolean(opts.force), movieTitleOverride: title, weekKeyOverride: eventDateKey },
  );
  if (result?.ok || result?.nextState?.stageCloseMessageId) {
    await patchExtraMovieNightState(eventDateKey, {
      title,
      stageCloseMessageId: String(result?.messageId || result?.nextState?.stageCloseMessageId || ""),
      stageClosedAt: new Date().toISOString(),
      reviewThreadId: String(result?.threadId || result?.nextState?.reviewThreadId || ""),
    });
  }
  return result || { skipped: true, reason: "stage_close_noop", eventDateKey };
}

export = {
  runExtraMovieNightFinalAnnouncementCheck,
  runExtraMovieNightEventStartCheck,
  runExtraMovieNightStageCloseCheck,
};

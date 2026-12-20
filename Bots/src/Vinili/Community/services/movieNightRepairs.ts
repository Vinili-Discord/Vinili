/** Serata film: riparazione di annunci e messaggi staff venuti male. */
const { getRomeWeekKey, getRomeSaturdayKeyForWeek, shouldAllowMovieNightStaffCommunication, resolveMovieNightStaffAnnounceSlot, getMovieNightStartupRecoverySlot, isMovieNightFixedScheduleSkipWeek, getFixedMovieTitleForWeek, getFixedMovieDescriptionForDate } = require("./movieNightSchedule") as typeof import("./movieNightSchedule");
const { EVENTS_ROLE_ID, SERATA_FILM_ROLE_ID, buildDiscordEventUrl, buildFinalMovieNightAnnouncementMessage, buildMovieNightStaffCommunicationPayload } = require("./movieNightMessages") as typeof import("./movieNightMessages");
const { movieDescriptionNeedsRefresh, fetchItalianMovieDescription } = require("./movieNightDescriptions") as typeof import("./movieNightDescriptions");
const { hydrateMovieNightStateForWeek, resolveFinalMovieTitle } = require("./movieNightVotes") as typeof import("./movieNightVotes");
const { STATE_KEY, STAFF_COMMUNICATION_CHANNEL_ID, isStageCloseMessageForWeekKey, fetchAnnouncementChannel, fetchStaffCommunicationChannel, isMovieNightFinalPublicAnnouncePresent, movieNightStaffCommunicationStatePatch, fetchFinalAnnouncementMessage, resolveMovieNightStaffCommunicationStatus, pruneOlderMovieNightStaffCommunications } = require("./movieNightStatus") as typeof import("./movieNightStatus");
const { getBotState, setBotState } = require("../../../shared/botState/botStateStore") as typeof import("../../../shared/botState/botStateStore");
const { isMongoReady } = require("../../../shared/db/mongoConnect") as typeof import("../../../shared/db/mongoConnect");
const IDs = require("../../Config/ids") as typeof import("../../Config/ids");

let movieNightFinalRepairRunning = false;

async function maybePublishMovieNightStaffCommunication(client, { state, saturdayKey, weekKey, now, announceSlot, title }) {
  if (isMovieNightFixedScheduleSkipWeek(now)) {
    return { ok: true, skipped: true, reason: "fixed_schedule_skip", weekKey };
  }
  const resolvedTitle =
    String(title || state?.finalMovieTitle || "").trim() ||
    getFixedMovieTitleForWeek(now) ||
    (await resolveFinalMovieTitle(client, state, now).catch(() => null));
  if (!resolvedTitle) {
    global.logger?.warn?.("[MOVIE NIGHT STAFF] titolo non disponibile", weekKey ? `week=${weekKey}` : "");
    return { ok: false, reason: "title_unavailable", weekKey };
  }

  const staffStatus = await resolveMovieNightStaffCommunicationStatus(client, state, saturdayKey, resolvedTitle, now, weekKey);
  if (staffStatus.done) {
    const messageId = staffStatus.messageId || String(state?.staffCommunicationMessageId || "");
    await pruneOlderMovieNightStaffCommunications(client, { keepMessageId: messageId }).catch((err?) => {
      global.logger?.warn?.("[MOVIE NIGHT STAFF] pulizia comunicazioni:", err?.message || err);
    });
    return {
      ok: true,
      skipped: true,
      messageId,
      weekKey,
    };
  }

  const channel = await fetchStaffCommunicationChannel(client);
  if (!channel?.isTextBased?.() || !channel?.send) {
    return { ok: false, reason: "staff_channel_unavailable", weekKey, channelId: STAFF_COMMUNICATION_CHANNEL_ID };
  }

  if (isMovieNightFixedScheduleSkipWeek(now)) {
    return { ok: true, skipped: true, reason: "fixed_schedule_skip", weekKey };
  }

  try {
    const message = await channel.send(
      buildMovieNightStaffCommunicationPayload({
        title: resolvedTitle,
        now,
        announceSlot,
      }),
    );
    const messageId = String(message.id || "");
    await pruneOlderMovieNightStaffCommunications(client, { keepMessageId: messageId }).catch((err?) => {
      global.logger?.warn?.("[MOVIE NIGHT STAFF] pulizia comunicazioni:", err?.message || err);
    });
    return { ok: true, messageId, weekKey };
  } catch (err) {
    const result = {
      ok: false,
      reason: "staff_send_failed",
      weekKey,
      detail: String(err?.message || err || ""),
    };
    global.logger?.warn?.(
      "[MOVIE NIGHT STAFF] invio fallito:",
      result.reason,
      weekKey ? `week=${weekKey}` : "",
      result.detail ? `(${result.detail})` : "",
    );
    return result;
  }
}

function inferFinalAnnounceSlotFromMessage(content?) {
  return /\*\*Domani\*\*/.test(String(content || "")) ? "friday" : "saturday";
}

async function repairFinalMovieNightAnnouncementDescription(client?) {
  if (movieNightFinalRepairRunning) return { skipped: true, reason: "already_running" };
  movieNightFinalRepairRunning = true;
  try {
    const state = await getBotState(STATE_KEY, null);
    const messageId = String(state?.finalAnnouncementMessageId || "").trim();
    const now = new Date();
    const weekKey = getRomeWeekKey(now);
    const title =
      (await resolveFinalMovieTitle(client, state, now).catch(() => null)) ||
      getFixedMovieTitleForWeek(now) ||
      String(state?.finalMovieTitle || "").trim();
    if (!messageId || !title) return { skipped: true, reason: "no_announcement" };

    const savedTitle = String(state?.finalMovieTitle || "").trim();
    const savedDesc = String(state?.finalMovieDescription || "").trim();
    /* annunci vecchi col blocco della Coppa delle Case (evento Hogwarts): vanno riscritti */
    const savedHogwartsBlock = state?.finalAnnouncementHogwartsBlock === true;
    const message = await fetchFinalAnnouncementMessage(client, messageId);
    if (!message?.edit) return { skipped: true, reason: "message_unavailable", title };
    if (!isStageCloseMessageForWeekKey(message, weekKey)) {
      return { skipped: true, reason: "message_wrong_week", title };
    }

    const announceSlot = inferFinalAnnounceSlotFromMessage(message.content);
    const saturdayKey = String(getRomeSaturdayKeyForWeek(now) || state?.finalAnnouncedSaturdayKey || "").trim();
    const needsDescriptionFetch =
      savedTitle !== title ||
      !savedDesc ||
      movieDescriptionNeedsRefresh(savedDesc) ||
      savedHogwartsBlock;
    const fixedDesc = getFixedMovieDescriptionForDate(now);
    const description = fixedDesc || (needsDescriptionFetch ? await fetchItalianMovieDescription(title) : savedDesc);
    const content = buildFinalMovieNightAnnouncementMessage({
      title,
      description,
      eventUrl: buildDiscordEventUrl(state?.guildId || IDs.guilds?.main, state?.eventId),
      saturdayKey,
      announceSlot,
    });
    const previousContent = String(message.content || "");
    if (content === previousContent && savedTitle === title) {
      return { skipped: true, reason: "already_correct", title };
    }

    await message.edit({
      content,
      allowedMentions: { roles: [...new Set([EVENTS_ROLE_ID, SERATA_FILM_ROLE_ID].filter(Boolean))] },
    });
    await setBotState(STATE_KEY, {
      ...state,
      weekKey,
      finalMovieTitle: title,
      finalMovieDescription: description,
      finalAnnouncedSaturdayKey: saturdayKey || state?.finalAnnouncedSaturdayKey || "",
      finalAnnouncementHogwartsBlock: false,
      finalMovieDescriptionRepairedAt: new Date().toISOString(),
    });
    return { ok: true, title, messageId, description };
  } finally {
    movieNightFinalRepairRunning = false;
  }
}

async function repairMovieNightStaffCommunication(client?, opts: Record<string, any> = {}) {
  const state = await getBotState(STATE_KEY, null);
  const now = opts.now || new Date();
  if (isMovieNightFixedScheduleSkipWeek(now) && !opts.force) {
    return { skipped: true, reason: "fixed_schedule_skip" };
  }
  if (!opts.force && !shouldAllowMovieNightStaffCommunication(now)) {
    return { skipped: true, reason: "outside_staff_communication_window" };
  }
  const weekKey = getRomeWeekKey(now);
  const saturdayKey = getRomeSaturdayKeyForWeek(now);
  const hydrated = await hydrateMovieNightStateForWeek(client, state, weekKey);
  const publicPresent = await isMovieNightFinalPublicAnnouncePresent(client, hydrated, weekKey, now);
  if (!publicPresent) return { skipped: true, reason: "no_public_announce" };
  const slotHint = getMovieNightStartupRecoverySlot(now) || "";
  const announceSlot = resolveMovieNightStaffAnnounceSlot(now, slotHint);
  if (!announceSlot) return { skipped: true, reason: "outside_staff_communication_window" };
  const title =
    (await resolveFinalMovieTitle(client, hydrated, now).catch(() => null)) ||
    hydrated?.finalMovieTitle ||
    getFixedMovieTitleForWeek(now);
  const staffResult: any = await maybePublishMovieNightStaffCommunication(client, {
    state: hydrated,
    saturdayKey,
    weekKey,
    now,
    announceSlot,
    title,
  });
  const staffPatch = movieNightStaffCommunicationStatePatch(staffResult, saturdayKey);
  if (Object.keys(staffPatch).length) {
    await setBotState(STATE_KEY, {
      ...(hydrated && typeof hydrated === "object" ? hydrated : {}),
      ...staffPatch,
    });
  }
  if (staffResult?.ok && staffResult.skipped) return { ok: true, skipped: true, title };
  if (staffResult?.ok) return { ok: true, sent: true, messageId: staffPatch.staffCommunicationMessageId, title };
  return { ok: false, reason: staffResult?.reason || "staff_send_failed" };
}

async function ensureMovieNightStaffCommunicationOnStartup(client?, opts: Record<string, any> = {}) {
  const { isRecoveryPrimaryShard } = require("../utils/supportersChannelEmbedRecoveryUtils") as typeof import("../utils/supportersChannelEmbedRecoveryUtils");
  if (!isRecoveryPrimaryShard(client)) return { ok: false, reason: "not_primary_shard" };
  if (!isMongoReady()) return { ok: false, reason: "mongo_not_ready" };
  const now = opts.now || new Date();
  if (isMovieNightFixedScheduleSkipWeek(now) && !opts.force) {
    return { ok: true, skipped: true, reason: "fixed_schedule_skip" };
  }
  return repairMovieNightStaffCommunication(client, opts);
}

/** Messaggi già mandati con il link della pagina serata film sbagliato (portava alla posta dello staff)
 * o ancora sul vecchio dominio: al riavvio si correggono gli ultimi messaggi del bot. */
const LINK_SERATA_SBAGLIATO = /(\*\*pagina serata film\*\* \(<[^>\s]*?)\/staff\/inbox\/(>\))/g;
const LEGACY_SITE_HOST = /https?:\/\/(?:www\.)?(?:viniliecaffe\.it|vinili\.it)(?=[\/\s>)\].,]|$)/gi;

function rewriteMovieNightSiteLinks(content?) {
  const { sitePublicOrigin } = require("../../site/http/discordWorkflowUiGate") as typeof import("../../site/http/discordWorkflowUiGate");
  const origin = String(sitePublicOrigin() || "https://www.vinili.xyz").replace(/\/+$/, "");
  let next = String(content || "");
  LINK_SERATA_SBAGLIATO.lastIndex = 0;
  next = next.replace(LINK_SERATA_SBAGLIATO, "$1/seratafilm/$2");
  next = next.replace(LEGACY_SITE_HOST, origin);
  return next;
}

async function fixSerataFilmLinkInRecentMessages(client?) {
  const fixed: string[] = [];
  const botId = String(client?.user?.id || "");
  for (const fetchChannel of [fetchAnnouncementChannel, fetchStaffCommunicationChannel]) {
    const channel = await fetchChannel(client).catch(() => null);
    if (!channel?.messages?.fetch) continue;
    const recent = await channel.messages.fetch({ limit: 100 }).catch(() => null);
    for (const message of recent?.values?.() || []) {
      if (botId && String(message.author?.id || "") !== botId) continue;
      const content = String(message.content || "");
      const next = rewriteMovieNightSiteLinks(content);
      if (!next || next === content) continue;
      try {
        await message.edit({ content: next, allowedMentions: { parse: [] } });
        fixed.push(String(message.id));
      } catch (err) {
        global.logger?.warn?.("[MOVIE NIGHT] link serata film non corretto:", message.id, err?.message || err);
      }
    }
  }
  if (fixed.length) console.log("[MOVIE NIGHT] link serata film corretti:", fixed.join(", "));
  return { ok: true, fixed };
}

/** All'avvio (dal ready, subito): annuncio della settimana ridisegnato (trama, ping), link della serata film
 * corretto nei messaggi rimasti (evento e staff) e poster dell'evento della settimana rimesso. */
async function fixMovieNightMessagesNow(client?) {
  try {
    const r = await repairFinalMovieNightAnnouncementDescription(client).catch((e?) => ({ ok: false, error: String(e?.message || e) }));
    /* noop già a posto (already_correct): niente log a ogni restart */
    if (r && !(r as any).skipped) {
      console.log("[MOVIE NIGHT] annuncio ridisegnato:", JSON.stringify(r).slice(0, 200));
    }
  } catch (_) {}
  await fixSerataFilmLinkInRecentMessages(client).catch((e?) => console.log("[MOVIE NIGHT] link: errore", e?.message || e));
  await pruneOlderMovieNightStaffCommunications(client).catch((e?) => console.log("[MOVIE NIGHT STAFF] pulizia:", e?.message || e));
  try {
    const { findCurrentWeekMovieNightEvent } = require("./movieNightEvents") as typeof import("./movieNightEvents");
    const { ensureMovieNightScheduledEventPoster } = require("./movieNightEventPoster") as typeof import("./movieNightEventPoster");
    const guild = await client.guilds.fetch(String(IDs.guilds?.main || "")).catch(() => null);
    const event = guild ? await findCurrentWeekMovieNightEvent(guild, new Date()).catch(() => null) : null;
    if (!event) return;
    await ensureMovieNightScheduledEventPoster(event, { force: true, reason: "SERATA FILM: poster della settimana" });
  } catch (_) {}
}

export = { fixMovieNightMessagesNow, fixSerataFilmLinkInRecentMessages, maybePublishMovieNightStaffCommunication, repairFinalMovieNightAnnouncementDescription, repairMovieNightStaffCommunication, ensureMovieNightStaffCommunicationOnStartup };

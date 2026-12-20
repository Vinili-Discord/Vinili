const { ChannelType } = require("discord.js") as typeof import("discord.js");
const { getOrCreateStaffDoc } = require("../../../Staff/utils/staffDocUtils") as typeof import("../../../Staff/utils/staffDocUtils");
const IDs = require("../../../Config/ids") as typeof import("../../../Config/ids");
const { getOnePausePerMonthWarning, getOneWeekBetweenWarning, normalizePauseRoleChoice, PAUSE_ROLE_STAFF, PAUSE_ROLE_PM, PAUSE_ROLE_BOTH } = require("./pauseHandlersUtils") as typeof import("./pauseHandlersUtils");
const { getGuildChannelCached, getClientChannelCached } = require("../../../../shared/discord/interactionEntityCache") as typeof import("../../../../shared/discord/interactionEntityCache");
const { hydrateGuildMembersForRolePings } = require("../../../Community/utils/threadRoleMembers") as typeof import("../../../Community/utils/threadRoleMembers");
const { getTodayUtc: getRomeTodayUtc } = require("./pauseDates") as typeof import("./pauseDates");
const { normalizeHalfDay, halfDayLabel, canRequestHalfDayToday, getHalfDayConflict, getHalfDayLimitWarnings } = require("./pauseHalfDay") as typeof import("./pauseHalfDay");
const { E } = require("../../../../shared/emojis/emojiCatalog") as typeof import("../../../../shared/emojis/emojiCatalog");
const MS_PER_DAY = 24 * 60 * 60 * 1000;
const IT_MONTHS = { gennaio: 1, feb: 2, febbraio: 2, mar: 3, marzo: 3, apr: 4, aprile: 4, mag: 5, maggio: 5, giu: 6, giugno: 6, lug: 7, luglio: 7, ago: 8, agosto: 8, set: 9, sett: 9, settembre: 9, ott: 10, ottobre: 10, nov: 11, novembre: 11, dic: 12, dicembre: 12 };
const PAUSE_REQUEST_ROLE_IDS = [
  IDs.roles.PartnerManager,
  IDs.roles.Staff,
  IDs.roles.SeniorModerator,
  IDs.roles.Director,
  IDs.roles.Admin,
  IDs.roles.Manager,
  IDs.roles.Founder,
].filter(Boolean);

/** "oggi" in ora di Roma (non UTC: tra mezzanotte e l'una sarebbe ancora ieri) */
function getTodayUtc() {
  return getRomeTodayUtc();
}

function parseUserDateInput(raw?) {
  if (!raw || typeof raw !== "string") return null;
  const value = raw.trim().toLowerCase();
  if (value === "oggi" || value === "today") {
    const today = getTodayUtc();
    return { day: today.getUTCDate(), month: today.getUTCMonth() + 1, year: today.getUTCFullYear(), hasYear: true };
  }
  if (value === "domani" || value === "tomorrow") {
    const today = getTodayUtc();
    const tomorrow = new Date(today.getTime() + MS_PER_DAY);
    return { day: tomorrow.getUTCDate(), month: tomorrow.getUTCMonth() + 1, year: tomorrow.getUTCFullYear(), hasYear: true };
  }
  const slash = value.match(/^(\d{1,2})[\/\-.](\d{1,2})(?:[\/\-.](\d{2,4}))?$/);
  if (slash) {
    const day = Number(slash[1]);
    const month = Number(slash[2]);
    let year = slash[3] ? Number(slash[3]) : null;
    if (year !== null && year < 100) year += 2000;
    return { day, month, year, hasYear: year !== null };
  }
  const words = value.match(/^(\d{1,2})\s+([a-zàèéìòù]+)(?:\s+(\d{2,4}))?$/i);
  if (!words) return null;
  const day = Number(words[1]);
  const monthName = words[2].normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const month = IT_MONTHS[monthName];
  if (!month) return null;
  let year = words[3] ? Number(words[3]) : null;
  if (year !== null && year < 100) year += 2000;
  return { day, month, year, hasYear: year !== null };
}

function buildUtcDate(day?, month?, year?) {
  if (!day || !month || !year) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    return null;
  }
  return date;
}

function formatDateDDMMYYYY(date?) {
  const dd = String(date.getUTCDate()).padStart(2, "0");
  const mm = String(date.getUTCMonth() + 1).padStart(2, "0");
  const yyyy = String(date.getUTCFullYear());
  return `${dd}/${mm}/${yyyy}`;
}

function normalizePauseDates(startRaw?, endRaw?) {
  const startParsed = parseUserDateInput(startRaw);
  const endParsed = parseUserDateInput(endRaw);
  if (!startParsed || !endParsed) return null;
  const currentYear = getTodayUtc().getUTCFullYear();
  let startYear = startParsed.hasYear ? startParsed.year : currentYear;
  let endYear;
  if (endParsed.hasYear) {
    endYear = endParsed.year;
  } else if (startParsed.hasYear) {
    endYear = startYear;
  } else {
    endYear = currentYear;
  }
  let startDate = buildUtcDate(startParsed.day, startParsed.month, startYear);
  let endDate = buildUtcDate(endParsed.day, endParsed.month, endYear);
  if (!startDate || !endDate) return null;
  if (!endParsed.hasYear && endDate < startDate) {
    endYear += 1;
    endDate = buildUtcDate(endParsed.day, endParsed.month, endYear);
    if (!endDate) return null;
  }
  if (!startParsed.hasYear && endParsed.hasYear && startDate > endDate) {
    startYear = endYear - 1;
    startDate = buildUtcDate(startParsed.day, startParsed.month, startYear);
    if (!startDate) return null;
  }
  if (endDate < startDate) return null;
  return { dataRichiesta: formatDateDDMMYYYY(startDate), dataRitorno: formatDateDDMMYYYY(endDate), startDate };
}

function formatRuoloPausaRichiestoInMessage(guild?, normalizedOrRawRole?) {
  const n = normalizePauseRoleChoice(normalizedOrRawRole);
  const staffRole = guild?.roles?.cache?.get(String(IDs.roles?.Staff || ""));
  const pmRole = guild?.roles?.cache?.get(String(IDs.roles?.PartnerManager || ""));
  const staffName = staffRole?.name || "Staff";
  const pmName = pmRole?.name || "Partner Manager";
  if (n === PAUSE_ROLE_BOTH) return `${staffName} e ${pmName}`;
  if (n === PAUSE_ROLE_PM) return pmName;
  if (n === PAUSE_ROLE_STAFF) return staffName;
  return String(normalizedOrRawRole || "").trim() || staffName;
}

async function createPauseRequest({ guild, userId, requesterMention, rawStart, rawEnd, reason, member = null, requestedRole = null, halfDay = null }) {
  /* pauseHalfDay1: mezza giornata = una data sola + fascia; si può chiedere anche per oggi se la fascia non è iniziata */
  const halfSlot = normalizeHalfDay(halfDay);
  const memberHasStaff = Boolean(member?.roles?.cache?.has(IDs.roles.Staff));
  const memberHasPm = Boolean(member?.roles?.cache?.has(IDs.roles.PartnerManager));
  const fallbackRole = memberHasPm && !memberHasStaff ? "PartnerManager" : PAUSE_ROLE_STAFF;
  const normalizedRequestedRole = normalizePauseRoleChoice(requestedRole) || fallbackRole;
  const guildId = String(guild?.id ?? "").trim();
  const uid = String(userId ?? "").trim();
  if (!guild || !guildId || !uid) return { ok: false, error: `${E.VC_Alert} Dati pausa non validi.` };
  const mention =
    typeof requesterMention === "string" && /<@!?\d+>/.test(requesterMention)
      ? requesterMention
      : `<@${uid}>`;
  const client = guild.client;
  const normalized = normalizePauseDates(rawStart, halfSlot ? rawStart : rawEnd);
  if (!normalized) {
    return { ok: false, error: `${E.VC_Alert} Date non valide. Formati supportati: \`oggi\`, \`domani\`, \`GG/MM\`, \`GG/MM/AAAA\`, \`1 agosto\`, \`1 agosto 2027\`.` };
  }
  const romeToday = getRomeTodayUtc();
  const sameDay = Boolean(halfSlot) && normalized.startDate.getTime() === romeToday.getTime();
  if (halfSlot) {
    if (normalized.startDate < romeToday) {
      return { ok: false, error: `${E.VC_Alert} Non puoi chiedere una mezza giornata per una data già passata.` };
    }
    if (sameDay && !canRequestHalfDayToday(halfSlot)) {
      return {
        ok: false,
        error: `${E.VC_Alert} La fascia **${halfDayLabel(halfSlot)}** di oggi è già iniziata: per oggi la mattina si chiede entro le 9, il pomeriggio entro le 14.`,
      };
    }
  } else if (normalized.startDate <= getTodayUtc()) {
    return { ok: false, error: `${E.VC_Alert} La pausa deve iniziare almeno da domani. Per oggi puoi chiedere solo una mezza giornata.` };
  }
  if (!String(reason || "").trim()) {
    return { ok: false, error: `${E.VC_Alert} Devi specificare una motivazione valida.` };
  }
  const stafferDoc = await getOrCreateStaffDoc(guildId, uid);
  if (!stafferDoc) {
    global.logger?.error?.("[createPauseRequest] getOrCreateStaffDoc returned null", { guildId, userId: uid });
    return { ok: false, error: `${E.VC_Alert} Impossibile creare il record staff (guild/user non validi).` };
  }
  if (!stafferDoc.staff) stafferDoc.staff = {};
  if (!Array.isArray(stafferDoc.staff.pauses)) stafferDoc.staff.pauses = [];
  if (halfSlot) {
    const conflict = getHalfDayConflict(stafferDoc.staff.pauses, { day: normalized.startDate, slot: halfSlot });
    if (conflict) return { ok: false, error: `${E.VC_Alert} ${conflict}` };
  }
  /* pauseBothSplit1: Entrambi → due richieste indipendenti (Staff + Partner Manager) */
  const roleTracks =
    normalizedRequestedRole === PAUSE_ROLE_BOTH
      ? [PAUSE_ROLE_STAFF, PAUSE_ROLE_PM]
      : [normalizedRequestedRole];
  const pauseGroupId =
    roleTracks.length > 1
      ? `both:${uid}:${normalized.dataRichiesta}:${normalized.dataRitorno}:${Date.now().toString(36)}`
      : null;
  const createdAt = new Date();
  for (const track of roleTracks) {
    stafferDoc.staff.pauses.push({
      dataRichiesta: normalized.dataRichiesta,
      dataRitorno: normalized.dataRitorno,
      motivazione: reason,
      ruoloRichiesto: track,
      pauseGroupId,
      halfDay: halfSlot,
      richiestaInGiornata: sameDay,
      status: "pending",
      createdAt,
    });
  }
  stafferDoc.markModified("staff");
  try {
    await stafferDoc.save();
  } catch (err) {
    global.logger?.error?.("[createPauseRequest] save failed", err);
    return { ok: false, error: `${E.VC_Alert} Errore nel salvataggio della richiesta pausa. Riprova o contatta chi gestisce il bot.` };
  }
  const createdPauses = stafferDoc.staff.pauses.slice(-roleTracks.length);
  const pauseIds = createdPauses.map((p?) => String(p?._id || "")).filter(Boolean);
  const primaryPause = createdPauses[0];
  const pauseId = pauseIds[0] || "";

  const requisitiNonRispettati = [];
  if (halfSlot) {
    for (const w of getHalfDayLimitWarnings(stafferDoc.staff.pauses, { day: normalized.startDate, excludePauseIds: pauseIds })) {
      requisitiNonRispettati.push(`${E.VC_Attention} ${w}`);
    }
  } else if (getOnePausePerMonthWarning(stafferDoc, { ...normalized, excludePauseIds: pauseIds })) {
    requisitiNonRispettati.push(`${E.VC_Attention} **Una pausa al mese:** hai già una richiesta pausa in questo mese.`);
  }
  if (!halfSlot && getOneWeekBetweenWarning(stafferDoc, pauseIds)) {
    requisitiNonRispettati.push(`${E.VC_Attention} **Almeno 1 settimana tra richieste:** l'ultima richiesta pausa è stata fatta da meno di 7 giorni.`);
  }
  /* avvisi nella pratica sul sito (l'High Staff può accettare comunque) */
  if (requisitiNonRispettati.length) {
    const avvisi = requisitiNonRispettati.map((r?) => String(r).replace(/^<a?:\w+:\d+>\s*/, "").replace(/\*\*/g, ""));
    for (const p of createdPauses) p.requisitiNonRispettati = avvisi;
    stafferDoc.markModified("staff");
    await stafferDoc.save().catch((err?) => global.logger?.error?.("[createPauseRequest] save avvisi", err));
  }

  try {
    const { upsertPauseWorkflowFromPause, syncPausesToWorkflowStore } = require("../../workflow/siteStaffWorkflowStore") as typeof import("../../workflow/siteStaffWorkflowStore");
    for (const createdPause of createdPauses) {
      await upsertPauseWorkflowFromPause(client, guild, uid, createdPause);
    }
    void syncPausesToWorkflowStore(guild.client, guild.id).catch(() => 0);
  } catch (_) {}

  /* pauseHalfDay1: mezza giornata per oggi nei limiti → accettata subito; l'High Staff può revocarla dalla pratica */
  let autoAccepted = false;
  if (halfSlot && sameDay && !requisitiNonRispettati.length) {
    try {
      const { updatePauseInDb } = require("./pauseDb") as typeof import("./pauseDb");
      const { acceptPauseRequestWeb } = require("./pauseWebActionsRuntime") as typeof import("./pauseWebActionsRuntime");
      const botMember = guild.members?.me || null;
      autoAccepted = true;
      for (const createdPause of createdPauses) {
        const thisId = String(createdPause?._id || "");
        if (!thisId) continue;
        await updatePauseInDb(guildId, uid, thisId, { autoAccepted: true });
        const accepted = await acceptPauseRequestWeb(client, guild, botMember, uid, thisId);
        if (!accepted?.ok) {
          autoAccepted = false;
          await updatePauseInDb(guildId, uid, thisId, { autoAccepted: false });
        }
      }
    } catch (err) {
      autoAccepted = false;
      global.logger?.error?.("[createPauseRequest] auto-accept mezza giornata", err);
    }
  }

  try {
    const { notifyInboxStaffNewItem } = require("../../workflow/siteStaffWorkflowNotifications") as typeof import("../../workflow/siteStaffWorkflowNotifications");
    const subjectName =
      String(member?.displayName || member?.user?.globalName || member?.user?.username || "").trim() ||
      uid;
    const period = halfSlot
      ? `${normalized.dataRichiesta}${sameDay ? " (oggi)" : ""} · ${halfDayLabel(halfSlot).toLowerCase()}`
      : `${normalized.dataRichiesta} → ${normalized.dataRitorno}`;
    for (const createdPause of createdPauses) {
      const thisId = String(createdPause?._id || "");
      if (!thisId) continue;
      const trackLabel = formatRuoloPausaRichiestoInMessage(guild, createdPause.ruoloRichiesto);
      void notifyInboxStaffNewItem({
        guild,
        queue: "pause",
        subjectUserId: uid,
        subjectName,
        title: autoAccepted ? "Mezza giornata accettata in automatico" : halfSlot ? "Nuova richiesta mezza giornata" : "Nuova richiesta pausa",
        body: autoAccepted
          ? `${subjectName} ha una mezza giornata di pausa · ${trackLabel} (${period}). Se non va bene puoi revocarla dalla pratica.`
          : `${subjectName} ha richiesto ${halfSlot ? "una mezza giornata" : "una pausa"} · ${trackLabel} (${period}).`,
        pauseId: thisId,
        dedupeKey: `inbox:pause:new:${thisId}`,
      }).catch(() => 0);
    }
  } catch (_) {}
  try {
    const { broadcastSiteStaffPausesChanged } = require("../../suggestions/siteSuggestionsBroadcast") as typeof import("../../suggestions/siteSuggestionsBroadcast");
    broadcastSiteStaffPausesChanged();
  } catch (_) {}
  return {
    ok: true,
    pauseId,
    pauseIds,
    roleTracks,
    pauseGroupId,
    primaryPauseId: pauseId,
    halfDay: halfSlot,
    autoAccepted,
  };
}

export = { PAUSE_REQUEST_ROLE_IDS, createPauseRequest };
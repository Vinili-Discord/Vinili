/**
 * Valutazioni settimanali combo (da questa regola):
 * - VP solo se limiti ≥ doppio E compito completato
 * - VN solo se limiti normali mancati E compito non completato
 * - Compito mancato da solo → nessuna VN
 */
const IDs = require("../../Config/ids") as typeof import("../../Config/ids");
const { getUserOverviewStats } = require("../../Community/services/activityService") as typeof import("../../Community/services/activityService");
const {
  STAFF_ACTIVITY_LIMITS,
  evaluateStaffWeeklyLimitsWithSwap,
  evaluateStaffWeeklyLimitsAtMultiplier,
  toSafeNumber,
} = require("../../Staff/services/resocontoLimits") as typeof import("../../Staff/services/resocontoLimits");
const {
  STAFF_LIMITS_POSITIVE_MULTIPLIER,
} = require("../../Staff/services/resocontoAutoValShared") as typeof import("../../Staff/services/resocontoAutoValShared");
const {
  overviewLooksLikeEmptyFallback,
  collectResocontoVoiceExcludeIds,
  buildResocontoOverviewOptions,
} = require("../../Staff/services/resocontoActivity") as typeof import("../../Staff/services/resocontoActivity");
const { resolveStaffRole } = require("../../Staff/services/resocontoMembers") as typeof import("../../Staff/services/resocontoMembers");
const { currentRomeIsoWeekKey } = require("./compitiCalendar") as typeof import("./compitiCalendar");
const { STATUS, emptyWeek, sanitizeWeekEntry, loadMap, saveMap, pruneWeekMap, shouldSkipNegativeValutazione } = require("./compitiWeeks") as typeof import("./compitiWeeks");

const REASON_COMBO_POSITIVE =
  "Limiti settimanali superati almeno del doppio e compito settimanale completato.";
const REASON_COMBO_NEGATIVE =
  "Limiti settimanali non raggiunti e compito settimanale non completato.";

const POSITIVE_NEEDLES = [
  "limiti settimanali superati almeno del doppio e compito settimanale completato",
  "limiti settimanali superati almeno del doppio",
  "compito settimanale completato",
];
const NEGATIVE_NEEDLES = [
  "limiti settimanali non raggiunti e compito settimanale non completato",
  "limiti settimanali non raggiunti",
  "compito settimanale non completato",
];

/** Domenica (Rome YMD) della settimana ISO → chiave resoconto. */
function resocontoWeekKeyFromIsoWeekKey(isoWeekKey?) {
  const m = /^(\d{4})-W(\d{2})$/.exec(String(isoWeekKey || "").trim());
  if (!m) return null;
  const year = Number(m[1]);
  const week = Number(m[2]);
  if (!Number.isFinite(year) || !Number.isFinite(week) || week < 1 || week > 53) return null;
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const day = jan4.getUTCDay() || 7;
  const monday = new Date(jan4);
  monday.setUTCDate(jan4.getUTCDate() - day + 1 + (week - 1) * 7);
  const sunday = new Date(monday);
  sunday.setUTCDate(monday.getUTCDate() + 6);
  const y = sunday.getUTCFullYear();
  const mo = sunday.getUTCMonth() + 1;
  const d = sunday.getUTCDate();
  return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

function isCompitoApproved(status?) {
  return String(status || "") === STATUS.APPROVED;
}

function isCompitoFailed(status?) {
  const s = String(status || "");
  return s === STATUS.MISSED || s === STATUS.REJECTED;
}

function isCompitoOpen(status?) {
  const s = String(status || "");
  return s === STATUS.DRAFT || s === STATUS.SUBMITTED || s === "";
}

async function loadCompitoWeekEntry(guildId?, userId?, isoWeekKey?) {
  const map = await loadMap(guildId, userId);
  return sanitizeWeekEntry(map[String(isoWeekKey || "")] || emptyWeek());
}

async function markCompitoValutazioneApplied(guildId?, userId?, isoWeekKey?) {
  const wk = String(isoWeekKey || "").trim();
  if (!wk) return;
  const map = await loadMap(guildId, userId);
  const entry = sanitizeWeekEntry(map[wk] || emptyWeek());
  if (entry.valutazioneApplied) return;
  entry.valutazioneApplied = true;
  entry.updatedAt = Date.now();
  map[wk] = entry;
  await saveMap(guildId, userId, pruneWeekMap(map, wk));
}

async function evaluateStaffLimitsForMember(guild?, member?) {
  const guildId = String(guild?.id || "");
  const userId = String(member?.id || "");
  const staffRoleId = resolveStaffRole(member);
  if (!guildId || !userId || !staffRoleId) {
    return {
      staffRoleId: staffRoleId || null,
      canEvaluate: false,
      reachedWeeklyLimits: false,
      reachedDoubleWeeklyLimits: false,
      weeklyMessages: 0,
      weeklyVoiceHours: 0,
      overviewUnavailable: true,
    };
  }
  const now = new Date();
  const resocontoScope = buildResocontoOverviewOptions(guild, now);
  const resocontoVoiceExclude = collectResocontoVoiceExcludeIds(guild);
  const overview = await getUserOverviewStats(
    guildId,
    userId,
    7,
    resocontoVoiceExclude.size > 0 ? resocontoVoiceExclude : null,
    resocontoScope,
  ).catch(() => null);
  const overviewUnavailable = overviewLooksLikeEmptyFallback(overview);
  const limits = STAFF_ACTIVITY_LIMITS[String(staffRoleId)];
  const d7 = overview?.windows?.d7;
  const weeklyMessages = Math.max(0, Math.floor(toSafeNumber(d7?.text ?? 0)));
  const weeklyVoiceSeconds = Math.max(0, Math.floor(toSafeNumber(d7?.voiceSeconds ?? 0)));
  const weeklyVoiceHours = weeklyVoiceSeconds / 3600;
  const canEvaluate = Boolean(limits) && !overviewUnavailable;
  const limitsEvaluation = limits
    ? evaluateStaffWeeklyLimitsWithSwap(weeklyMessages, weeklyVoiceHours, limits)
    : null;
  const doubleLimitsEvaluation = limits
    ? evaluateStaffWeeklyLimitsAtMultiplier(
        weeklyMessages,
        weeklyVoiceHours,
        limits,
        STAFF_LIMITS_POSITIVE_MULTIPLIER,
      )
    : null;
  return {
    staffRoleId,
    canEvaluate,
    reachedWeeklyLimits: Boolean(canEvaluate && limitsEvaluation?.reached),
    reachedDoubleWeeklyLimits: Boolean(canEvaluate && doubleLimitsEvaluation?.reached),
    weeklyMessages,
    weeklyVoiceHours,
    overviewUnavailable,
  };
}

/**
 * Applica la valutazione combo dopo un esito compito (approve / miss / final reject).
 * Ritorna ok:true anche su skip intenzionale (così il caller può segnare valutazioneApplied).
 * Per approve senza doppio ancora: skipped need_double_limits → ok:false così il resoconto può riprovare.
 */
async function applyWeeklyComboFromCompitoOutcome(client?, guildId?, userId?, isoWeekKey?, compitoOutcome?) {
  const outcome = String(compitoOutcome || "").trim(); // positive | negative
  const weekKey = String(isoWeekKey || currentRomeIsoWeekKey()).trim();
  if (!client || !guildId || !userId || !weekKey) return { ok: false, skipped: "invalid" };
  if (outcome === "negative" && shouldSkipNegativeValutazione(weekKey)) {
    return { ok: true, skipped: "soft_launch" };
  }

  const guild =
    client.guilds?.cache?.get?.(guildId) || (await client.guilds.fetch(guildId).catch(() => null));
  if (!guild) return { ok: false, skipped: "no_guild" };
  const member =
    guild.members?.cache?.get?.(userId) || (await guild.members.fetch(userId).catch(() => null));
  if (!member) return { ok: false, skipped: "no_member" };

  const limits = await evaluateStaffLimitsForMember(guild, member);
  if (outcome === "positive") {
    if (!limits.canEvaluate) return { ok: false, skipped: "limits_unavailable" };
    if (!limits.reachedDoubleWeeklyLimits) return { ok: false, skipped: "need_double_limits" };
    return applyComboValutazione(guild, member, weekKey, limits.staffRoleId, "positive");
  }
  if (outcome === "negative") {
    if (!limits.canEvaluate) {
      /* senza stats non diamo VN */
      return { ok: true, skipped: "limits_unavailable_no_vn" };
    }
    if (limits.reachedWeeklyLimits) {
      return { ok: true, skipped: "limits_ok_no_vn" };
    }
    return applyComboValutazione(guild, member, weekKey, limits.staffRoleId, "negative");
  }
  return { ok: false, skipped: "bad_outcome" };
}

async function applyComboValutazione(guild?, member?, isoWeekKey?, staffRoleId?, type?) {
  const resocontoWeekKey = resocontoWeekKeyFromIsoWeekKey(isoWeekKey);
  const roleId = String(staffRoleId || resolveStaffRole(member) || "").trim();
  /* Stessa chiave dei resoconti: un solo auto-val a settimana (niente doppio compiti+limiti). */
  const key = resocontoWeekKey && roleId
    ? `weekly_limits:${resocontoWeekKey}:${roleId}`
    : `staff_week_combo:${isoWeekKey}`;
  const reason = type === "negative" ? REASON_COMBO_NEGATIVE : REASON_COMBO_POSITIVE;
  try {
    const { ensureAutoValutazione } = require("../../Staff/services/staffAutoValutazioniService") as typeof import("../../Staff/services/staffAutoValutazioniService");
    const out = await ensureAutoValutazione(guild, member, key, type, reason);
    if (out?.ok) {
      await markCompitoValutazioneApplied(guild.id, member.id, isoWeekKey).catch(() => null);
    }
    return out?.ok ? { ok: true, created: Boolean(out.created), skipped: out.skipped || null } : { ok: false };
  } catch (err) {
    global.logger?.warn?.("[COMPITI COMBO] valutazione", err?.message || err);
    return { ok: false, skipped: "error" };
  }
}

/**
 * Usato dai resoconti domenica 15: decide VP/VN in base a limiti + stato compito.
 * Se il compito è ancora aperto, non applica (aspetta domenica 18 / approvazione HS).
 */
function decideComboFromResoconto({
  reachedWeeklyLimits,
  reachedDoubleWeeklyLimits,
  canEvaluateWeeklyLimits,
  compitoStatus,
  inPause,
  graceNewStaff,
}) {
  if (!canEvaluateWeeklyLimits || inPause || graceNewStaff) {
    return { apply: null, skipped: graceNewStaff ? "grace" : inPause ? "pause" : "ineligible" };
  }
  if (isCompitoApproved(compitoStatus)) {
    if (reachedDoubleWeeklyLimits) return { apply: "positive", skipped: null };
    if (reachedWeeklyLimits) return { apply: null, skipped: "below_double_limits" };
    return { apply: null, skipped: "compito_ok_limits_missed" };
  }
  if (isCompitoFailed(compitoStatus)) {
    if (!reachedWeeklyLimits) return { apply: "negative", skipped: null };
    return { apply: null, skipped: "limits_ok_compito_missed" };
  }
  if (isCompitoOpen(compitoStatus) || compitoStatus === STATUS.SKIPPED) {
    return { apply: null, skipped: compitoStatus === STATUS.SKIPPED ? "compito_skipped" : "compito_open" };
  }
  return { apply: null, skipped: "compito_unknown" };
}

export = {
  REASON_COMBO_POSITIVE,
  REASON_COMBO_NEGATIVE,
  POSITIVE_NEEDLES,
  NEGATIVE_NEEDLES,
  resocontoWeekKeyFromIsoWeekKey,
  isCompitoApproved,
  isCompitoFailed,
  isCompitoOpen,
  loadCompitoWeekEntry,
  markCompitoValutazioneApplied,
  evaluateStaffLimitsForMember,
  applyWeeklyComboFromCompitoOutcome,
  decideComboFromResoconto,
  currentRomeIsoWeekKey,
};

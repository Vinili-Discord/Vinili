/**
 * Economia fazioni: banca, shop truppe, attacco orario.
 * Dichiarazioni per ora UTC; lo scontro risolve quando entrambe hanno scelto (o a fine ora).
 * Esempio 1 (entrambe attaccano): vincitore 15%, perdente 10%.
 * Esempio 2 (una sola attacca / l'altra difende o non agisce): attaccante 100%, difensore 70%.
 */
"use strict";


const __path = require("path") as typeof import("path");
const __eventCoreVinili = (rel: string) => __path.join(__path.resolve(__dirname, "../../../../../../src/Vinili"), rel);

const { SiteDocument, SITE_DOCUMENT_TYPE, ActivityUserProfile } = require(__eventCoreVinili("Community/schemas/communitySchemas"));
const { isValidGuildUserId } = require(__eventCoreVinili("../shared/db/validateWriteIds"));
const { resolveStarWarsEventConfig } = require("../../Utils/Eventi/starWarsEventConfig") as typeof import("../../Utils/Eventi/starWarsEventConfig");
const { resolveFeatureStateNow, FEATURES, EPOCHS } = require("../../Utils/Eventi/starWarsEventCalendar") as typeof import("../../Utils/Eventi/starWarsEventCalendar");
const { unitsForEpoch, EPOCH_FACTIONS, publicShopCatalog } = require("../../Utils/Eventi/starWarsEconomyCatalog") as typeof import("../../Utils/Eventi/starWarsEconomyCatalog");
const { getStarWarsWallet, ROOT, publicWallet } = require("./starWarsEventWalletService") as typeof import("./starWarsEventWalletService");
const { ADVENT_EVENT_KEY } = require("../../Utils/Eventi/starWarsAdventCatalog") as typeof import("../../Utils/Eventi/starWarsAdventCatalog");

const BANK_OWNER = "__starwars_faction_bank__";
const WAR_OWNER = "__starwars_war_log__";

function normalizeId(v?) {
  return String(v || "").trim();
}
function safeInt(v?, fb = 0) {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) ? Math.max(0, n) : fb;
}

function bankDedupe(eventKey?, factionId?) {
  return `sw_bank_${eventKey}_${factionId}`;
}

function warDedupe(eventKey?, hourKey?) {
  return `sw_war_${eventKey}_${hourKey}`;
}

function unitsDiff(before?, after?) {
  const dead: Record<string, number> = {};
  for (const [k, v] of Object.entries(before || {})) {
    const lost = safeInt(v) - safeInt((after || {})[k]);
    if (lost > 0) dead[k] = lost;
  }
  return dead;
}

function labeledUnitRows(unitsMap?, factionId?, epoch?) {
  const catalog = unitsForEpoch(epoch);
  const byId = new Map<string, any>(catalog.map((u?) => [u.id, u] as [string, any]));
  const rows = [];
  for (const [id, raw] of Object.entries(unitsMap || {})) {
    const qty = safeInt(raw);
    if (qty < 1) continue;
    const u = byId.get(id);
    const label =
      (u?.labels && factionId && u.labels[factionId]) ||
      (u?.labels && Object.values(u.labels)[0]) ||
      id;
    rows.push({
      id,
      label: String(label),
      qty,
      powerEach: safeInt(u?.power),
      power: qty * safeInt(u?.power),
      tier: safeInt(u?.tier, 1),
      type: u?.type || null,
    });
  }
  rows.sort((a?, b?) => b.power - a.power || a.label.localeCompare(b.label, "it"));
  return rows;
}

function factionLabelSafe(epoch?, factionId?) {
  try {
    const { factionDisplayName } = require("./starWarsPeiStandingService") as typeof import("./starWarsPeiStandingService");
    return factionDisplayName(epoch, factionId) || String(factionId || "");
  } catch (_) {
    try {
      const { getFactionMeta } = require("../../Utils/Eventi/starWarsSortingBank") as typeof import("../../Utils/Eventi/starWarsSortingBank");
      return getFactionMeta(factionId)?.label || String(factionId || "");
    } catch (_) {
      return String(factionId || "");
    }
  }
}

function modeLabel(mode?) {
  if (mode === "engagement") return "Scontro pieno";
  if (mode === "raid") return "Raid";
  if (mode === "standoff") return "Stallo";
  return "Guerra";
}

function buildSideReport({ factionId, epoch, stance, deployed, beforeUnits, surviveFactor, hangarAfter }) {
  const survivors = scaleUnits(beforeUnits, surviveFactor);
  const deadUnits = unitsDiff(beforeUnits, survivors);
  return {
    factionId,
    factionLabel: factionLabelSafe(epoch, factionId),
    stance: normalizeStance(stance),
    deployed: Boolean(deployed),
    surviveFactor: Number(surviveFactor) || 0,
    before: {
      units: { ...(beforeUnits || {}) },
      count: countUnits(beforeUnits),
      power: unitPower(beforeUnits, epoch),
      rows: labeledUnitRows(beforeUnits, factionId, epoch),
    },
    survivors: {
      units: { ...survivors },
      count: countUnits(survivors),
      power: unitPower(survivors, epoch),
      rows: labeledUnitRows(survivors, factionId, epoch),
    },
    dead: {
      units: { ...deadUnits },
      count: countUnits(deadUnits),
      power: unitPower(deadUnits, epoch),
      rows: labeledUnitRows(deadUnits, factionId, epoch),
    },
    hangarAfter: {
      units: { ...(hangarAfter || {}) },
      count: countUnits(hangarAfter),
      power: unitPower(hangarAfter, epoch),
      rows: labeledUnitRows(hangarAfter, factionId, epoch),
    },
  };
}

async function saveWarReport(report?) {
  if (!report?.id || !report?.eventKey || !report?.hourKey) return null;
  const dedupeKey = warDedupe(report.eventKey, report.hourKey);
  await SiteDocument.findOneAndUpdate(
    { docType: DOC_TYPE, ownerId: WAR_OWNER, dedupeKey },
    {
      $set: { payload: report, updatedAt: new Date() },
      $setOnInsert: { docType: DOC_TYPE, ownerId: WAR_OWNER, dedupeKey, guildId: "0" },
    },
    { upsert: true },
  ).catch(() => null);
  return report;
}

/**
 * Claim esclusivo dello slot guerra per (eventKey, hourKey).
 * Senza questo due deploy simultanei risolvono due volte → due report (Raid/Stallo gemelli).
 */
async function claimWarResolveSlot(eventKey?, hourKey?) {
  const dedupeKey = warDedupe(eventKey, hourKey);
  try {
    await SiteDocument.create({
      docType: DOC_TYPE,
      ownerId: WAR_OWNER,
      dedupeKey,
      guildId: "0",
      payload: {
        pending: true,
        eventKey: String(eventKey || ""),
        hourKey: String(hourKey || ""),
        claimedAt: new Date().toISOString(),
      },
    });
    return { claimed: true, dedupeKey };
  } catch (err: any) {
    if (Number(err?.code) === 11000) return { claimed: false, dedupeKey };
    /* senza indice unique: se esiste già non riprovare */
    const existing = await SiteDocument.findOne({ docType: DOC_TYPE, ownerId: WAR_OWNER, dedupeKey })
      .select("_id")
      .lean()
      .catch(() => null);
    if (existing) return { claimed: false, dedupeKey };
    try {
      await SiteDocument.create({
        docType: DOC_TYPE,
        ownerId: WAR_OWNER,
        dedupeKey,
        guildId: "0",
        payload: {
          pending: true,
          eventKey: String(eventKey || ""),
          hourKey: String(hourKey || ""),
          claimedAt: new Date().toISOString(),
        },
      });
      return { claimed: true, dedupeKey };
    } catch (_) {
      return { claimed: false, dedupeKey };
    }
  }
}

/** Ordine stabile left/right (alfabetico) così il registro non scambia le fazioni a seconda di chi clicca. */
function canonicalFactionPair(a?, b?) {
  const left = String(a || "");
  const right = String(b || "");
  return left <= right ? [left, right] : [right, left];
}

function publicWarSummary(payload?, viewerFactionId?) {
  if (!payload || typeof payload !== "object") return null;
  const winner = payload.winner ? String(payload.winner) : null;
  const youWon = viewerFactionId && winner ? winner === viewerFactionId : null;
  return {
    id: String(payload.id || ""),
    hourKey: String(payload.hourKey || ""),
    resolvedAt: payload.resolvedAt || null,
    epoch: payload.epoch || null,
    mode: payload.mode || null,
    modeLabel: modeLabel(payload.mode),
    winner,
    winnerLabel: winner ? factionLabelSafe(payload.epoch, winner) : null,
    youWon,
    message: payload.message || null,
    left: {
      factionId: payload.left?.factionId || null,
      factionLabel: payload.left?.factionLabel || null,
      stance: payload.left?.stance || null,
      beforeCount: safeInt(payload.left?.before?.count),
      deadCount: safeInt(payload.left?.dead?.count),
      survivorsCount: safeInt(payload.left?.survivors?.count),
    },
    right: {
      factionId: payload.right?.factionId || null,
      factionLabel: payload.right?.factionLabel || null,
      stance: payload.right?.stance || null,
      beforeCount: safeInt(payload.right?.before?.count),
      deadCount: safeInt(payload.right?.dead?.count),
      survivorsCount: safeInt(payload.right?.survivors?.count),
    },
  };
}

const DOC_TYPE = SITE_DOCUMENT_TYPE.STARWARS_EVENT_STATE;

function currentHourKey(now = new Date()) {
  return now.toISOString().slice(0, 13);
}

function normalizeStance(v?) {
  const s = String(v || "").trim().toLowerCase();
  return s === "attack" || s === "defend" ? s : null;
}

function normalizeBankItems(raw?) {
  const out: Record<string, number> = {};
  const src = raw && typeof raw === "object" ? raw : {};
  for (const id of ["bacta", "sconto_mercato_nero"]) {
    const n = safeInt(src[id]);
    if (n > 0) out[id] = n;
  }
  return out;
}

function normalizeBankBuffs(raw?) {
  const out: Record<string, any> = {};
  const src = raw && typeof raw === "object" ? raw : {};
  const row = src.sconto_mercato_nero;
  if (row && typeof row === "object") {
    out.sconto_mercato_nero = {
      active: true,
      activatedAt: row.activatedAt ? String(row.activatedAt) : null,
      expiresAt: row.expiresAt ? String(row.expiresAt) : null,
    };
  }
  return out;
}

async function getFactionBank(eventKey?, factionId?) {
  const doc = await SiteDocument.findOne({
    docType: DOC_TYPE,
    ownerId: BANK_OWNER,
    dedupeKey: bankDedupe(eventKey, factionId),
  })
    .lean()
    .catch(() => null);
  const payload = doc?.payload && typeof doc.payload === "object" ? doc.payload : null;
  return {
    factionId,
    credits: safeInt(payload?.credits),
    units: payload?.units && typeof payload.units === "object" ? { ...payload.units } : {},
    items: normalizeBankItems(payload?.items),
    buffs: normalizeBankBuffs(payload?.buffs),
    lastAttackAt: payload?.lastAttackAt || null,
    stance: normalizeStance(payload?.stance),
    stanceHour: payload?.stanceHour ? String(payload.stanceHour).slice(0, 13) : null,
    stanceUnits:
      payload?.stanceUnits && typeof payload.stanceUnits === "object" ? { ...payload.stanceUnits } : {},
    resolvedHour: payload?.resolvedHour ? String(payload.resolvedHour).slice(0, 13) : null,
    updatedAt: payload?.updatedAt || null,
  };
}

/**
 * Scrittura banca. Se `expectedUpdatedAt` è valorizzato (anche null), è compare-and-swap:
 * fallisce (return null) se un altro writer ha già salvato. Senza expected = overwrite (wipe).
 */
async function saveFactionBank(eventKey?, factionId?, bank?, { expectedUpdatedAt }: { expectedUpdatedAt?: string | null } = {}) {
  const nowIso = new Date().toISOString();
  const payload = {
    credits: safeInt(bank.credits),
    units: bank.units || {},
    items: normalizeBankItems(bank.items),
    buffs: normalizeBankBuffs(bank.buffs),
    lastAttackAt: bank.lastAttackAt || null,
    stance: normalizeStance(bank.stance),
    stanceHour: bank.stanceHour ? String(bank.stanceHour).slice(0, 13) : null,
    stanceUnits: bank.stanceUnits && typeof bank.stanceUnits === "object" ? { ...bank.stanceUnits } : {},
    resolvedHour: bank.resolvedHour ? String(bank.resolvedHour).slice(0, 13) : null,
    updatedAt: nowIso,
  };
  const dedupeKey = bankDedupe(eventKey, factionId);
  const filter: Record<string, unknown> = { docType: DOC_TYPE, ownerId: BANK_OWNER, dedupeKey };
  const cas = arguments.length >= 4 && Object.prototype.hasOwnProperty.call(arguments[3] || {}, "expectedUpdatedAt");
  if (cas) {
    if (expectedUpdatedAt) filter["payload.updatedAt"] = expectedUpdatedAt;
    else {
      filter.$or = [
        { "payload.updatedAt": { $exists: false } },
        { "payload.updatedAt": null },
        { "payload.updatedAt": "" },
      ];
    }
  }
  const upsert = !cas || !expectedUpdatedAt;
  const doc = await SiteDocument.findOneAndUpdate(
    filter,
    {
      $set: { payload, updatedAt: new Date() },
      ...(upsert
        ? { $setOnInsert: { docType: DOC_TYPE, ownerId: BANK_OWNER, dedupeKey, guildId: "0" } }
        : {}),
    },
    { upsert, new: true },
  ).catch(() => null);
  if (cas && !doc) return null;
  if (bank && typeof bank === "object") bank.updatedAt = nowIso;
  return payload;
}

const BANK_CAS_TRIES = 12;

/** Lettura-modifica-scrittura con retry se un altro processo ha salvato in mezzo. */
async function mutateFactionBank(eventKey?, factionId?, fn?) {
  for (let i = 0; i < BANK_CAS_TRIES; i++) {
    const bank = await getFactionBank(eventKey, factionId);
    const expectedUpdatedAt = bank.updatedAt || null;
    const result = await fn(bank);
    if (result && result.abort) return result;
    const saved = await saveFactionBank(eventKey, factionId, bank, { expectedUpdatedAt });
    if (saved) return { ok: true, bank, result: result && result.value };
  }
  return {
    ok: false,
    abort: true,
    status: 409,
    error: "bank_busy",
    message: "Banca fazione occupata, riprova tra un attimo.",
  };
}

/** Overlay arsenale fazione su wallet pubblico (truppe + bacta/sconto). */
async function attachFactionArsenalToWallet(wallet?, eventKey?) {
  if (!wallet?.factionId) return wallet;
  const bank = await getFactionBank(eventKey, wallet.factionId);
  let factionBuffs: Record<string, any> = {};
  try {
    const { normalizeBuffs } = require("./starWarsUtilityItemsService") as typeof import("./starWarsUtilityItemsService");
    const {
      UTILITY_ITEM_LABELS,
      UTILITY_ITEM_BLURBS,
    } = require("../../Utils/Eventi/starWarsUtilityItemsCatalog") as typeof import("../../Utils/Eventi/starWarsUtilityItemsCatalog");
    factionBuffs = normalizeBuffs(bank.buffs) || {};
    if (factionBuffs.sconto_mercato_nero) {
      factionBuffs.sconto_mercato_nero.label = UTILITY_ITEM_LABELS.sconto_mercato_nero;
      factionBuffs.sconto_mercato_nero.blurb = UTILITY_ITEM_BLURBS.sconto_mercato_nero;
    }
  } catch (_) {
    factionBuffs = {};
  }
  const items = { ...(wallet.items || {}) };
  items.bacta = safeInt(bank.items?.bacta);
  items.sconto_mercato_nero = safeInt(bank.items?.sconto_mercato_nero);
  const buffs = { ...(wallet.buffs || {}) };
  if (factionBuffs.sconto_mercato_nero) buffs.sconto_mercato_nero = factionBuffs.sconto_mercato_nero;
  else delete buffs.sconto_mercato_nero;
  return {
    ...wallet,
    army: bank.units && typeof bank.units === "object" ? { ...bank.units } : {},
    items,
    buffs,
  };
}

function stanceForHour(bank?, hourKey?) {
  if (!bank?.stanceHour || bank.stanceHour !== hourKey) return null;
  return normalizeStance(bank.stance);
}

function isHourResolved(bank?, hourKey?) {
  return Boolean(hourKey && bank?.resolvedHour === hourKey);
}

/**
 * Risolve lo scontro per un'ora: entrambi attaccano → 15%/10%; una sola attacca → 100%/70%.
 * Stance assente = ritiro passivo (come Difendi).
 * Scrive sempre un resoconto nel registro guerre.
 */
async function resolveBattleForHour(eventKey?, leftId?, rightId?, epoch?, hourKey?) {
  const [canonLeftId, canonRightId] = canonicalFactionPair(leftId, rightId);
  const claim = await claimWarResolveSlot(eventKey, hourKey);
  if (!claim.claimed) {
    return { ok: true, alreadyResolved: true, hourKey };
  }

  let left = await getFactionBank(eventKey, canonLeftId);
  let right = await getFactionBank(eventKey, canonRightId);
  if (isHourResolved(left, hourKey) || isHourResolved(right, hourKey)) {
    return { ok: true, alreadyResolved: true, hourKey };
  }

  const leftStance = stanceForHour(left, hourKey);
  const rightStance = stanceForHour(right, hourKey);
  const leftAttack = leftStance === "attack";
  const rightAttack = rightStance === "attack";

  const leftCombat = combatUnitsForHour(left, hourKey);
  const rightCombat = combatUnitsForHour(right, hourKey);
  const leftBefore = { ...leftCombat.map };
  const rightBefore = { ...rightCombat.map };

  let leftFactor = 0;
  let rightFactor = 0;
  let winner = null;
  let mode = "standoff";
  let message = "Nessuna delle due fazioni ha attaccato: le forze schierate sono state perse.";

  let spoils = null;
  if (!leftAttack && !rightAttack) {
    /* Nessun attacco: le truppe schierate in difesa tornano nell'hangar, nessuno perde nulla. */
    message = "Nessun attacco quest'ora: le truppe schierate sono tornate nell'hangar.";
    leftFactor = 1;
    rightFactor = 1;
    applyCombatOutcome(left, hourKey, 1);
    applyCombatOutcome(right, hourKey, 1);
    left.resolvedHour = hourKey;
    right.resolvedHour = hourKey;
    await saveFactionBank(eventKey, canonLeftId, left);
    await saveFactionBank(eventKey, canonRightId, right);
  } else {
    const leftPower = unitPower(leftBefore, epoch);
    const rightPower = unitPower(rightBefore, epoch);

    if (leftAttack && rightAttack) {
      /* Scontro pieno: vince la potenza maggiore (pari = nessun vincitore). Vincitore tiene il 70%, sconfitto il 40%. */
      mode = "engagement";
      if (leftPower === rightPower) {
        winner = null;
        leftFactor = 0.55;
        rightFactor = 0.55;
        message = "Scontro pieno in parità: entrambe le fazioni tengono il 55%.";
      } else {
        winner = leftPower > rightPower ? canonLeftId : canonRightId;
        leftFactor = winner === canonLeftId ? WAR_WIN_KEEP : WAR_ENGAGE_LOSE_KEEP;
        rightFactor = winner === canonRightId ? WAR_WIN_KEEP : WAR_ENGAGE_LOSE_KEEP;
        message = `Scontro pieno: prevale ${factionLabelSafe(epoch, winner)}. Vincitore 70%, sconfitto 40% delle forze.`;
      }
    } else {
      /* Raid: chi ha più potenza vince e non perde nulla, chi perde tiene il 70%. In parità vince chi difende. */
      mode = "raid";
      const attackerId = leftAttack ? canonLeftId : canonRightId;
      const attackerPower = leftAttack ? leftPower : rightPower;
      const defenderPower = leftAttack ? rightPower : leftPower;
      winner = attackerPower > defenderPower ? attackerId : leftAttack ? canonRightId : canonLeftId;
      leftFactor = winner === canonLeftId ? 1.0 : WAR_RAID_LOSE_KEEP;
      rightFactor = winner === canonRightId ? 1.0 : WAR_RAID_LOSE_KEEP;
      message = `Raid: prevale ${factionLabelSafe(epoch, winner)}. Il vincitore tiene tutte le truppe, lo sconfitto il 70%.`;
    }

    applyCombatOutcome(left, hourKey, leftFactor);
    applyCombatOutcome(right, hourKey, rightFactor);
    /* Bottino: al vincitore il 25% del valore delle truppe perse dallo sconfitto. */
    if (winner) {
      const loserBefore = winner === canonLeftId ? rightBefore : leftBefore;
      const loserFactor = winner === canonLeftId ? rightFactor : leftFactor;
      const lostValue = unitsValue(unitsDiff(loserBefore, scaleUnits(loserBefore, loserFactor)), epoch);
      const credits = Math.floor(lostValue * WAR_SPOILS_SHARE);
      if (credits > 0) {
        const winBank = winner === canonLeftId ? left : right;
        winBank.credits = safeInt(winBank.credits) + credits;
        spoils = { factionId: winner, credits };
        message += ` Bottino: +${credits.toLocaleString("it-IT")} crediti alla banca.`;
      }
    }
    left.resolvedHour = hourKey;
    right.resolvedHour = hourKey;
    await saveFactionBank(eventKey, canonLeftId, left);
    await saveFactionBank(eventKey, canonRightId, right);
  }

  const leftSide = buildSideReport({
    factionId: canonLeftId,
    epoch,
    stance: leftStance,
    deployed: leftCombat.deployed,
    beforeUnits: leftBefore,
    surviveFactor: leftFactor,
    hangarAfter: left.units,
  });
  const rightSide = buildSideReport({
    factionId: canonRightId,
    epoch,
    stance: rightStance,
    deployed: rightCombat.deployed,
    beforeUnits: rightBefore,
    surviveFactor: rightFactor,
    hangarAfter: right.units,
  });

  const report = {
    id: `${eventKey}_${hourKey}`,
    eventKey,
    hourKey,
    epoch,
    resolvedAt: new Date().toISOString(),
    mode,
    modeLabel: modeLabel(mode),
    winner,
    winnerLabel: winner ? factionLabelSafe(epoch, winner) : null,
    message,
    spoils,
    left: leftSide,
    right: rightSide,
    totals: {
      troopsDeployed: leftSide.before.count + rightSide.before.count,
      troopsDead: leftSide.dead.count + rightSide.dead.count,
      troopsSurvived: leftSide.survivors.count + rightSide.survivors.count,
      powerDeployed: leftSide.before.power + rightSide.before.power,
      powerLost: leftSide.dead.power + rightSide.dead.power,
    },
  };
  await saveWarReport(report);
  try {
    void (require("./starWarsFactionAnnouncementsService") as typeof import("./starWarsFactionAnnouncementsService")).announceWarResult(null, report);
  } catch (_) {}

  return {
    ok: true,
    hourKey,
    mode,
    winner,
    leftId: canonLeftId,
    rightId: canonRightId,
    leftFactor,
    rightFactor,
    message,
    spoils,
    reportId: report.id,
    myPowerHidden: true,
    enemySurvivingHidden: true,
  };
}

async function listWarReports(client?, { limit = 40, viewerFactionId = null } = {}) {
  const cfg = resolveStarWarsEventConfig(client);
  const eventKey = cfg.eventKey || ADVENT_EVENT_KEY;
  const lim = Math.min(80, Math.max(1, safeInt(limit, 40)));
  const prefix = `sw_war_${eventKey}_`;
  const docs = await SiteDocument.find({
    docType: DOC_TYPE,
    ownerId: WAR_OWNER,
    dedupeKey: { $regex: `^${prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}` },
  })
    .sort({ updatedAt: -1 })
    .limit(lim)
    .lean()
    .catch(() => []);
  const seenHours = new Set();
  const wars = [];
  for (const d of docs || []) {
    const payload = d?.payload && typeof d.payload === "object" ? d.payload : null;
    if (!payload || payload.pending) continue;
    const summary = publicWarSummary(payload, viewerFactionId);
    if (!summary) continue;
    /* Duplicati storici da race: tieni solo il più recente per ora. */
    const hk = String(summary.hourKey || summary.id || "");
    if (hk && seenHours.has(hk)) continue;
    if (hk) seenHours.add(hk);
    wars.push(summary);
  }
  return { ok: true, eventKey, wars, count: wars.length };
}

async function getWarReport(client?, { warId, viewerFactionId = null }: { warId?: any; viewerFactionId?: any } = {}) {
  const cfg = resolveStarWarsEventConfig(client);
  const eventKey = cfg.eventKey || ADVENT_EVENT_KEY;
  const rawId = String(warId || "").trim();
  if (!rawId) return { ok: false, status: 400, error: "bad_id", message: "Guerra non indicata." };
  const hourKey = rawId.startsWith(`${eventKey}_`) ? rawId.slice(eventKey.length + 1) : rawId;
  const dedupeKey = warDedupe(eventKey, hourKey);
  const doc = await SiteDocument.findOne({ docType: DOC_TYPE, ownerId: WAR_OWNER, dedupeKey })
    .lean()
    .catch(() => null);
  const payload = doc?.payload && typeof doc.payload === "object" ? doc.payload : null;
  if (!payload) {
    return { ok: false, status: 404, error: "not_found", message: "Resoconto non trovato." };
  }
  const summary = publicWarSummary(payload, viewerFactionId);
  return {
    ok: true,
    status: 200,
    /* Non sovrascrivere left/right con publicWarSummary (solo conteggi, senza rows). */
    war: {
      ...payload,
      modeLabel: summary?.modeLabel || payload.modeLabel || modeLabel(payload.mode),
      winnerLabel: summary?.winnerLabel || payload.winnerLabel || null,
      youWon: summary?.youWon ?? null,
    },
  };
}

/** Chiude ore precedenti ancora pendenti (attacco senza risposta → raid vs ritiro). */
async function resolveStaleHours(eventKey?, leftId?, rightId?, epoch?, currentHour?) {
  const left = await getFactionBank(eventKey, leftId);
  const right = await getFactionBank(eventKey, rightId);
  const hours = new Set();
  for (const b of [left, right]) {
    if (b.stanceHour && b.stanceHour < currentHour && b.resolvedHour !== b.stanceHour) {
      hours.add(b.stanceHour);
    }
  }
  const results = [];
  for (const h of [...hours].sort()) {
    results.push(await resolveBattleForHour(eventKey, leftId, rightId, epoch, h));
  }
  return results;
}

/**
 * Crediti di sistema → banca fazione (minigame, premi, ecc.).
 * Non scala il wallet personale e non conta come contributo utente (+deposita).
 * Se passa userId, aggiorna solo volume PEI.
 */
async function addFactionBankCredits(client?, factionId?, amount?, { guildId = null, userId = null, reason = "" }: { guildId?: any; userId?: any; reason?: string } = {}) {
  const fid = normalizeId(factionId).toLowerCase();
  const add = safeInt(amount);
  if (!fid || add <= 0) return { ok: false, credits: 0 };
  const cfg = resolveStarWarsEventConfig(client);
  const eventKey = cfg.eventKey || ADVENT_EVENT_KEY;
  const mutated = await mutateFactionBank(eventKey, fid, (bank) => {
    bank.credits = safeInt(bank.credits) + add;
    return { value: { credits: bank.credits } };
  });
  if (!mutated.ok) return { ok: false, credits: 0 };
  const bank = mutated.bank;
  const uid = normalizeId(userId);
  const gid = normalizeId(guildId);
  if (uid && gid) {
    try {
      const { grantStarWarsCreditsVolumePei } = require("./starWarsRewardsService") as typeof import("./starWarsRewardsService");
      await grantStarWarsCreditsVolumePei(client, {
        guildId: gid,
        userId: uid,
        amount: add,
        reason: "faction_bank_system",
      });
    } catch (_) {}
  }
  try {
    void (require("./starWarsFactionAnnouncementsService") as typeof import("./starWarsFactionAnnouncementsService")).announceBankIncome(client, { factionId: fid, amount: add, userId: uid || null, reason });
  } catch (_) {}
  return { ok: true, credits: bank.credits, added: add, factionId: fid };
}

/**
 * Unico modo per versare crediti personali → banca fazione (+deposita).
 * Scala wallet, incrementa banca e factionBankGiven.
 */
async function depositPersonalCreditsToFaction(
  client?,
  { guildId, userId, amount }: { guildId?: string | null; userId?: string | null; amount?: number | null } = {},
) {
  const g = normalizeId(guildId);
  const u = normalizeId(userId);
  const add = safeInt(amount);
  if (!isValidGuildUserId(g, u)) {
    return { ok: false, status: 400, error: "bad_ids", message: "Utente non valido." };
  }
  if (add < 1) {
    return { ok: false, status: 400, error: "bad_amount", message: "Indica un importo intero almeno di 1 credito." };
  }

  const cfg = resolveStarWarsEventConfig(client);
  const eventKey = cfg.eventKey || ADVENT_EVENT_KEY;
  const features = resolveFeatureStateNow(new Date());
  const economyOk = Boolean(features.economyOn) || !cfg.publicEnabled;
  if (!economyOk) {
    return { ok: false, status: 403, error: "economy_off", message: "L'economia fazioni non è attiva." };
  }

  try {
    const { ensureEpochAlignment } = require("./starWarsTransversalService") as typeof import("./starWarsTransversalService");
    await ensureEpochAlignment(client, { guildId: g, userId: u });
  } catch (_) {}
  const wallet = await getStarWarsWallet(g, u, eventKey);
  if (!wallet.factionId) {
    return {
      ok: false,
      status: 403,
      error: "no_faction",
      message: "Devi prima completare lo smistamento.",
    };
  }
  if (safeInt(wallet.credits) < add) {
    return {
      ok: false,
      status: 409,
      error: "insufficient_credits",
      message: `Crediti insufficienti (hai ${safeInt(wallet.credits).toLocaleString("it-IT")}).`,
      wallet,
    };
  }

  const nowIso = new Date().toISOString();
  const updated = await ActivityUserProfile.findOneAndUpdate(
    { guildId: g, userId: u, [`${ROOT}.credits`]: { $gte: add } },
    {
      $inc: {
        [`${ROOT}.credits`]: -add,
        [`${ROOT}.factionBankGiven`]: add,
        [`${ROOT}.creditsVolume`]: add,
      },
      $set: { [`${ROOT}.updatedAt`]: nowIso, [`${ROOT}.eventKey`]: eventKey },
    },
    { new: true },
  ).catch(() => null);

  if (!updated) {
    return {
      ok: false,
      status: 409,
      error: "insufficient_credits",
      message: "Crediti insufficienti.",
    };
  }

  const mutated = await mutateFactionBank(eventKey, wallet.factionId, (bank) => {
    bank.credits = safeInt(bank.credits) + add;
    return { value: true };
  });
  if (!mutated.ok) {
    return {
      ok: false,
      status: 409,
      error: "bank_busy",
      message: mutated.message || "Banca fazione occupata, riprova.",
    };
  }
  const bank = mutated.bank;
  try {
    void (require("./starWarsFactionAnnouncementsService") as typeof import("./starWarsFactionAnnouncementsService")).announceBankIncome(client, { factionId: wallet.factionId, amount: add, userId: u, reason: "versamento" });
  } catch (_) {}

  /* PEI da volume già incluso via $inc creditsVolume: sync pei come buyUnit */
  const peiGain = add / 100000;
  if (peiGain > 0) {
    await ActivityUserProfile.updateOne(
      { guildId: g, userId: u },
      { $inc: { [`${ROOT}.pei`]: peiGain } },
    ).catch(() => null);
  }

  let pub = publicWallet(updated.profile?.events?.starwars, eventKey);
  try {
    pub = await attachFactionArsenalToWallet(pub, eventKey);
  } catch (_) {}
  /* factionBankGiven già incrementato sul doc; publicWallet da updated potrebbe essere pre-refresh pei */
  pub = {
    ...pub,
    credits: safeInt(pub.credits),
    factionBankGiven: safeInt(pub.factionBankGiven) || safeInt(wallet.factionBankGiven) + add,
  };

  return {
    ok: true,
    status: 200,
    deposited: add,
    factionId: wallet.factionId,
    bankCredits: bank.credits,
    factionBankGiven: pub.factionBankGiven,
    wallet: pub,
    bank,
  };
}

/* Regole guerra (bilanciamento): quota truppe che restano. */
const WAR_WIN_KEEP = 0.7;
const WAR_ENGAGE_LOSE_KEEP = 0.4;
const WAR_RAID_LOSE_KEEP = 0.7;
const WAR_SPOILS_SHARE = 0.25;

/** Valore in crediti (prezzo negozio) di un gruppo di unità. */
function unitsValue(unitsMap?, epoch?) {
  let value = 0;
  for (const u of unitsForEpoch(epoch)) value += safeInt(unitsMap?.[u.id]) * safeInt(u.cost);
  return value;
}

function unitPower(unitsMap?, epoch?) {
  const catalog = unitsForEpoch(epoch);
  let power = 0;
  for (const u of catalog) {
    const qty = safeInt(unitsMap?.[u.id]);
    power += qty * u.power;
  }
  return power;
}

function scaleUnits(unitsMap?, factor?) {
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(unitsMap || {})) {
    const n = Math.floor(safeInt(v) * factor);
    if (n > 0) out[k] = n;
  }
  return out;
}

function countUnits(unitsMap?) {
  let n = 0;
  for (const v of Object.values(unitsMap || {})) n += safeInt(v);
  return n;
}

function addUnits(base?, add?) {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(base || {})) {
    const n = safeInt(v);
    if (n > 0) out[k] = n;
  }
  for (const [k, v] of Object.entries(add || {})) {
    const n = safeInt(v);
    if (n > 0) out[k] = safeInt(out[k]) + n;
  }
  return out;
}

function subtractUnits(base?, take?) {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(base || {})) {
    const n = safeInt(v);
    if (n > 0) out[k] = n;
  }
  for (const [k, v] of Object.entries(take || {})) {
    const id = String(k);
    const n = safeInt(v);
    if (!n) continue;
    const left = safeInt(out[id]) - n;
    if (left > 0) out[id] = left;
    else delete out[id];
  }
  return out;
}

/** Normalizza schieramento contro hangar disponibile. */
function normalizeDeploy(raw?, available?) {
  const out: Record<string, number> = {};
  const src = raw && typeof raw === "object" ? raw : {};
  const hangar = available && typeof available === "object" ? available : {};
  for (const [k, v] of Object.entries(src)) {
    const id = String(k || "").trim();
    if (!id) continue;
    const n = Math.min(safeInt(v), safeInt(hangar[id]));
    if (n > 0) out[id] = n;
  }
  return out;
}

/** Unità in combattimento per l'ora: schierate se presenti, altrimenti tutto l'hangar (passivo). */
function combatUnitsForHour(bank?, hourKey?) {
  if (bank?.stanceHour === hourKey && bank.stanceUnits && typeof bank.stanceUnits === "object") {
    if (countUnits(bank.stanceUnits) > 0) return { map: { ...bank.stanceUnits }, deployed: true };
  }
  return { map: { ...(bank?.units || {}) }, deployed: false };
}

function applyCombatOutcome(bank?, hourKey?, factor?) {
  const combat = combatUnitsForHour(bank, hourKey);
  const survivors = scaleUnits(combat.map, factor);
  if (combat.deployed) {
    bank.units = addUnits(bank.units || {}, survivors);
    bank.stanceUnits = {};
  } else {
    bank.units = survivors;
    bank.stanceUnits = {};
  }
  return bank;
}

async function buyUnit(client, { guildId, userId, unitId, qty = 1 }) {
  const g = normalizeId(guildId);
  const u = normalizeId(userId);
  const uid = normalizeId(unitId);
  const amount = Math.max(1, safeInt(qty, 1));
  const cfg = resolveStarWarsEventConfig(client);
  const eventKey = cfg.eventKey || ADVENT_EVENT_KEY;
  const features = resolveFeatureStateNow(new Date());
  if (!isValidGuildUserId(g, u)) return { ok: false, status: 400, error: "bad_ids" };

  const wallet = await getStarWarsWallet(g, u, eventKey);
  if (!wallet.factionId) {
    return { ok: false, status: 403, error: "no_faction", message: "Devi prima fare lo smistamento." };
  }
  try {
    const { permissionsForTier } = require("../../Utils/Eventi/starWarsFactionRanksCatalog") as typeof import("../../Utils/Eventi/starWarsFactionRanksCatalog");
    if (!permissionsForTier(wallet.factionRankTier).buyTroops) {
      return {
        ok: false,
        status: 403,
        error: "rank_forbidden",
        message: "Il tuo rango non può acquistare truppe.",
      };
    }
  } catch (_) {}
  const epoch = features.epoch || wallet.epoch || EPOCHS.CLONE_WARS;
  const catalog = unitsForEpoch(epoch);
  const unit = catalog.find((x?) => x.id === uid);
  if (!unit) return { ok: false, status: 404, error: "unknown_unit", message: "Unità non in catalogo." };
  if (!unit.labels[wallet.factionId]) {
    return { ok: false, status: 403, error: "wrong_faction", message: "Unità non della tua fazione." };
  }
  let discountMult = 1;
  try {
    const { shopDiscountMultiplier } = require("./starWarsUtilityItemsService") as typeof import("./starWarsUtilityItemsService");
    discountMult = await shopDiscountMultiplier(g, u);
  } catch (_) {}
  const baseCost = unit.cost * amount;
  const cost = Math.max(1, Math.floor(baseCost * discountMult));

  /* Shop truppe: paga SOLO dalla banca fazione (non crediti personali). */
  const mutated = await mutateFactionBank(eventKey, wallet.factionId, (bank) => {
    if (safeInt(bank.credits) < cost) {
      return {
        abort: true,
        ok: false,
        status: 409,
        error: "insufficient_bank_credits",
        message: `Crediti banca insufficienti (banca: ${safeInt(bank.credits).toLocaleString("it-IT")}).`,
        bankCredits: safeInt(bank.credits),
      };
    }
    bank.credits = safeInt(bank.credits) - cost;
    bank.units = bank.units && typeof bank.units === "object" ? { ...bank.units } : {};
    bank.units[uid] = safeInt(bank.units[uid]) + amount;
    return { value: { credits: bank.credits } };
  });
  if (!mutated.ok) {
    if (mutated.abort) return mutated;
    return {
      ok: false,
      status: 409,
      error: "bank_busy",
      message: mutated.message || "Banca fazione occupata, riprova.",
    };
  }
  const bank = mutated.bank;
  try {
    (require("./starWarsFactionAnnouncementsService") as typeof import("./starWarsFactionAnnouncementsService")).announceTroopPurchase(client, {
      userId: u,
      factionId: wallet.factionId,
      unitLabel: unit.labels[wallet.factionId] || uid,
      qty: amount,
      cost,
      bankCredits: bank.credits,
    });
  } catch (_) {}

  const pub = await attachFactionArsenalToWallet(wallet, eventKey);
  return {
    ok: true,
    status: 200,
    unitId: uid,
    qty: amount,
    cost,
    baseCost,
    discountMult,
    paidFrom: "faction_bank",
    bankCredits: safeInt(bank.credits),
    wallet: pub,
    bank,
  };
}

async function attackFaction(
  client?,
  {
    guildId,
    userId,
    defend = false,
    useBacta = false,
    deploy = null,
  }: {
    guildId?: string | null;
    userId?: string | null;
    defend?: boolean;
    useBacta?: boolean;
    deploy?: Record<string, number> | null;
  } = {},
) {
  const g = normalizeId(guildId);
  const u = normalizeId(userId);
  const cfg = resolveStarWarsEventConfig(client);
  const eventKey = cfg.eventKey || ADVENT_EVENT_KEY;
  const features = resolveFeatureStateNow(new Date());
  const epoch = features.epoch || EPOCHS.CLONE_WARS;
  const factions = EPOCH_FACTIONS[epoch] || EPOCH_FACTIONS[EPOCHS.CLONE_WARS];
  try {
    (require("./starWarsFactionAnnouncementsService") as typeof import("./starWarsFactionAnnouncementsService")).rememberClient(client);
  } catch (_) {}

  const wallet = await getStarWarsWallet(g, u, eventKey);
  if (!wallet.factionId || !factions.includes(wallet.factionId)) {
    return { ok: false, status: 403, error: "no_faction", message: "Fazione non valida per questa epoca." };
  }
  try {
    const { permissionsForTier } = require("../../Utils/Eventi/starWarsFactionRanksCatalog") as typeof import("../../Utils/Eventi/starWarsFactionRanksCatalog");
    if (!permissionsForTier(wallet.factionRankTier).war) {
      return {
        ok: false,
        status: 403,
        error: "rank_forbidden",
        message: "Il tuo rango non può dichiarare attacco o difesa.",
      };
    }
  } catch (_) {}
  const myId = wallet.factionId;
  const enemyId = factions.find((f?) => f !== myId);
  if (!enemyId) return { ok: false, status: 500, error: "no_enemy" };

  const hourKey = currentHourKey();
  await resolveStaleHours(eventKey, myId, enemyId, epoch, hourKey);

  const stance = defend ? "defend" : "attack";
  let deployed: Record<string, number> = {};
  let canUpdateDeploy = false;
  let bactaUsed = false;
  let bactaHealed = null;

  const mutated = await mutateFactionBank(eventKey, myId, (myBank) => {
    const existingStance = stanceForHour(myBank, hourKey);
    canUpdateDeploy = Boolean(existingStance) && !isHourResolved(myBank, hourKey);

    if (isHourResolved(myBank, hourKey)) {
      return {
        abort: true,
        ok: false,
        status: 429,
        error: "cooldown",
        message: "La fazione ha già scelto per quest'ora.",
      };
    }
    if (!existingStance && myBank.lastAttackAt && String(myBank.lastAttackAt).startsWith(hourKey)) {
      return {
        abort: true,
        ok: false,
        status: 429,
        error: "cooldown",
        message: "La fazione ha già scelto per quest'ora.",
      };
    }
    if (existingStance && !canUpdateDeploy) {
      return {
        abort: true,
        ok: false,
        status: 429,
        error: "cooldown",
        message: "La fazione ha già scelto per quest'ora.",
      };
    }

    if (canUpdateDeploy) {
      if (normalizeStance(existingStance) !== stance) {
        return {
          abort: true,
          ok: false,
          status: 409,
          error: "stance_locked",
          message:
            "Hai già dichiarato attacco o difesa per quest'ora: puoi solo modificare quante truppe schierare, non cambiare modalità.",
        };
      }
      if (useBacta) {
        return {
          abort: true,
          ok: false,
          status: 409,
          error: "bacta_locked",
          message: "Bacta si usa solo al primo schieramento dell'ora.",
        };
      }
      myBank.units = addUnits(myBank.units || {}, myBank.stanceUnits || {});
      myBank.stanceUnits = {};
    }

    bactaUsed = false;
    bactaHealed = null;
    if (useBacta && !defend) {
      const { computeBactaHeal } = require("./starWarsUtilityItemsService") as typeof import("./starWarsUtilityItemsService");
      const bactaQty = safeInt(myBank.items?.bacta);
      if (bactaQty < 1) {
        return {
          abort: true,
          ok: false,
          status: 409,
          error: "no_bacta",
          message: "La fazione non ha Bacta da usare in attacco.",
        };
      }
      const heal = computeBactaHeal(myBank.units);
      if (!heal.hadArmy) {
        return {
          abort: true,
          ok: false,
          status: 409,
          error: "no_army",
          message: "Non ci sono truppe nell'arsenale della fazione da curare con Bacta.",
        };
      }
      myBank.items = { ...(myBank.items || {}) };
      const left = bactaQty - 1;
      if (left > 0) myBank.items.bacta = left;
      else delete myBank.items.bacta;
      myBank.units = heal.after;
      bactaUsed = true;
      bactaHealed = heal.healed;
    }

    deployed = normalizeDeploy(deploy, myBank.units);
    if (countUnits(deployed) < 1) {
      return {
        abort: true,
        ok: false,
        status: 400,
        error: "no_deploy",
        message: "Schiera almeno un'unità dall'arsenale della fazione.",
      };
    }

    myBank.units = subtractUnits(myBank.units, deployed);
    myBank.stanceUnits = deployed;
    myBank.stance = stance;
    myBank.stanceHour = hourKey;
    myBank.lastAttackAt = new Date().toISOString();
    return { value: true };
  });
  if (!mutated.ok) {
    if (mutated.abort) return mutated;
    return {
      ok: false,
      status: 409,
      error: "bank_busy",
      message: mutated.message || "Banca fazione occupata, riprova.",
    };
  }

  const enemyBank = await getFactionBank(eventKey, enemyId);
  const enemyStance = stanceForHour(enemyBank, hourKey);

  if (!enemyStance) {
    const updated = canUpdateDeploy;
    return {
      ok: true,
      status: 200,
      mode: defend ? "defend_pending" : "attack_pending",
      pending: true,
      updated,
      hourKey,
      stance,
      deploy: deployed,
      deployCount: countUnits(deployed),
      deployPower: unitPower(deployed, epoch),
      bactaUsed,
      bactaHealed,
      message: updated
        ? "Schieramento aggiornato."
        : defend
          ? "Difesa dichiarata."
          : "Attacco dichiarato.",
    };
  }

  const resolved = await resolveBattleForHour(eventKey, myId, enemyId, epoch, hourKey);
  const myWon = resolved.winner === myId;
  let message;
  if (resolved.mode === "standoff") {
    message = resolved.message;
  } else if (resolved.mode === "engagement") {
    message = !resolved.winner
      ? "Scontro pieno in parità: entrambe le fazioni tengono il 55%."
      : myWon
        ? "Scontro pieno: la tua fazione ha prevalso e tiene il 70% delle truppe (sconfitti 40%)."
        : "Scontro pieno: la fazione avversaria ha prevalso; tenete il 40% delle truppe.";
  } else {
    message = myWon
      ? "Raid: avete prevalso e mantenete tutte le truppe; gli avversari tengono il 70%."
      : "Raid: l'avversario ha prevalso; tenete il 70% delle truppe.";
  }
  if (resolved.spoils?.credits) {
    message += resolved.spoils.factionId === myId
      ? ` Bottino: +${Number(resolved.spoils.credits).toLocaleString("it-IT")} crediti alla vostra banca.`
      : " L'avversario incassa il bottino.";
  }

  const fresh = await getFactionBank(eventKey, myId);
  return {
    ok: true,
    status: 200,
    mode: resolved.mode || (defend ? "defend" : "attack"),
    pending: false,
    hourKey,
    winner: resolved.winner,
    myPowerHidden: true,
    mySurviving: fresh.units,
    enemySurvivingHidden: true,
    deploy: deployed,
    deployCount: countUnits(deployed),
    deployPower: unitPower(deployed, epoch),
    bactaUsed,
    bactaHealed,
    message,
  };
}

async function getEconomySnapshot(client, { guildId, userId }) {
  const cfg = resolveStarWarsEventConfig(client);
  const eventKey = cfg.eventKey || ADVENT_EVENT_KEY;
  const features = resolveFeatureStateNow(new Date());
  const epoch = features.epoch || EPOCHS.CLONE_WARS;
  const wallet = userId ? await getStarWarsWallet(guildId, userId, eventKey) : null;
  const factions = EPOCH_FACTIONS[epoch] || [];
  const banks: Record<string, any> = {};
  const hourKey = currentHourKey();
  for (const f of factions) {
    const b = await getFactionBank(eventKey, f);
    const own = wallet?.factionId && f === wallet.factionId;
    banks[f] = {
      factionId: f,
      /* conteggio/potenza solo per la propria fazione */
      unitCount: own ? Object.values(b.units || {}).reduce((a?, n?) => a + safeInt(n), 0) : null,
      powerVisible: false,
      lastAttackAt: b.lastAttackAt,
      stance: own ? stanceForHour(b, hourKey) : null,
      pending: own ? Boolean(stanceForHour(b, hourKey) && b.resolvedHour !== hourKey) : null,
    };
  }
  let shopDiscountMult = 1;
  if (userId) {
    try {
      const { shopDiscountMultiplier } = require("./starWarsUtilityItemsService") as typeof import("./starWarsUtilityItemsService");
      shopDiscountMult = await shopDiscountMultiplier(guildId, userId);
    } catch (_) {}
  }
  const shopRaw = publicShopCatalog(epoch, wallet?.factionId || null);
  const shop =
    shopDiscountMult < 1 && shopRaw?.units
      ? {
          ...shopRaw,
          discountMult: shopDiscountMult,
          units: shopRaw.units.map((u?) => ({
            ...u,
            cost: Math.max(1, Math.floor(Number(u.cost || 0) * shopDiscountMult)),
            baseCost: u.cost,
            discountMult: shopDiscountMult,
          })),
        }
      : shopRaw;

  const walletOut = wallet ? await attachFactionArsenalToWallet(wallet, eventKey) : null;
  let bankCredits = 0;
  let ownStance = null;
  let ownPending = false;
  let ownHourActed = false;
  let ownStanceUnits = {};
  let ownDeployCount = 0;
  let ownDeployPower = 0;
  let ownHangarUnits = {};
  if (walletOut?.factionId) {
    const ownBank = await getFactionBank(eventKey, walletOut.factionId);
    ownHangarUnits = ownBank.units && typeof ownBank.units === "object" ? { ...ownBank.units } : {};
    bankCredits = safeInt(ownBank.credits);
    ownStance = stanceForHour(ownBank, hourKey);
    ownPending = Boolean(ownStance && ownBank.resolvedHour !== hourKey);
    ownHourActed =
      Boolean(ownStance) ||
      isHourResolved(ownBank, hourKey) ||
      (Boolean(ownBank.lastAttackAt) && String(ownBank.lastAttackAt).startsWith(hourKey));
    if (ownStance && ownBank.stanceUnits && typeof ownBank.stanceUnits === "object") {
      ownStanceUnits = { ...ownBank.stanceUnits };
      ownDeployCount = countUnits(ownStanceUnits);
      ownDeployPower = unitPower(ownStanceUnits, epoch);
    }
  }
  let canBuyTroops = false;
  let canWar = false;
  try {
    const { permissionsForTier } = require("../../Utils/Eventi/starWarsFactionRanksCatalog") as typeof import("../../Utils/Eventi/starWarsFactionRanksCatalog");
    const perms = permissionsForTier(walletOut?.factionRankTier);
    canBuyTroops = Boolean(perms.buyTroops);
    canWar = Boolean(perms.war);
  } catch (_) {}
  const economyGate = Boolean(features.economyOn) || !cfg.publicEnabled;
  const warOpen = economyGate && canWar && (!ownHourActed || ownPending);

  return {
    ok: true,
    economyOn: Boolean(features.economyOn),
    economyPhase: features.economyPhase,
    epoch,
    shop,
    shopDiscountMult,
    wallet: walletOut,
    bankCredits,
    banks,
    canBuyTroops,
    canWar,
    buyEnabled: economyGate && canBuyTroops,
    attackEnabled: warOpen,
    hourKey,
    stance: ownStance,
    pendingStance: ownPending,
    hourActed: ownHourActed,
    stanceUnits: ownPending ? ownStanceUnits : {},
    hangarUnits: ownHangarUnits,
    deployCount: ownPending ? ownDeployCount : 0,
    deployPower: ownPending ? ownDeployPower : 0,
  };
}

/** Hub pagina Fazione: banca + arsenale + oggetti + contributo personale. */
async function getFactionHubSnapshot(client, { guildId, userId }) {
  const cfg = resolveStarWarsEventConfig(client);
  const eventKey = cfg.eventKey || ADVENT_EVENT_KEY;
  const features = resolveFeatureStateNow(new Date());
  const epoch = features.epoch || EPOCHS.CLONE_WARS;
  const g = normalizeId(guildId);
  const u = normalizeId(userId);
  if (!u) {
    return { ok: false, status: 401, error: "missing_user", message: "Accedi con Discord." };
  }

  let wallet = await getStarWarsWallet(g, u, eventKey);
  wallet = await attachFactionArsenalToWallet(wallet, eventKey);
  if (!wallet.factionId) {
    return {
      ok: false,
      status: 403,
      error: "no_faction",
      message: "Devi prima completare lo smistamento.",
      wallet,
    };
  }

  const bank = await getFactionBank(eventKey, wallet.factionId);
  const hourKey = currentHourKey();
  const power = unitPower(bank.units, epoch);
  const hangarCount = Object.values(bank.units || {}).reduce((a?, n?) => a + safeInt(n), 0);
  const shopCatalog = publicShopCatalog(epoch, wallet.factionId);
  const unitLabels = Object.fromEntries((shopCatalog.units || []).map((x?) => [x.id, x.label]));

  let utilityItems = [];
  let utilityLabels = {};
  try {
    const {
      publicUtilityCatalog,
      UTILITY_ITEM_LABELS,
      FACTION_UTILITY_ITEM_IDS,
    } = require("../../Utils/Eventi/starWarsUtilityItemsCatalog") as typeof import("../../Utils/Eventi/starWarsUtilityItemsCatalog");
    utilityLabels = { ...UTILITY_ITEM_LABELS };
    utilityItems = publicUtilityCatalog().filter((row?) => FACTION_UTILITY_ITEM_IDS.includes(row.id));
  } catch (_) {}

  let factionLabel = wallet.factionId;
  try {
    const { factionDisplayName } = require("./starWarsPeiStandingService") as typeof import("./starWarsPeiStandingService");
    factionLabel = factionDisplayName(epoch, wallet.factionId) || wallet.factionId;
  } catch (_) {
    try {
      const { getFactionMeta } = require("../../Utils/Eventi/starWarsSortingBank") as typeof import("../../Utils/Eventi/starWarsSortingBank");
      factionLabel = getFactionMeta(wallet.factionId)?.label || wallet.factionId;
    } catch (_) {}
  }

  let buffs = {};
  try {
    const { normalizeBuffs } = require("./starWarsUtilityItemsService") as typeof import("./starWarsUtilityItemsService");
    buffs = normalizeBuffs(bank.buffs);
  } catch (_) {
    buffs = {};
  }

  const myGiven = safeInt(wallet.factionBankGiven);
  const bankCredits = safeInt(bank.credits);
  const rank = wallet.factionRank || null;
  const canBuyTroops = Boolean(rank?.canBuyTroops);
  const canWar = Boolean(rank?.canWar);
  const canManageRanks = Boolean(rank?.canManageRanks);
  const economyGate = Boolean(features.economyOn) || !cfg.publicEnabled;
  const ownStance = stanceForHour(bank, hourKey);
  const ownPending = Boolean(ownStance && bank.resolvedHour !== hourKey);
  const ownHourActed =
    Boolean(ownStance) ||
    isHourResolved(bank, hourKey) ||
    (Boolean(bank.lastAttackAt) && String(bank.lastAttackAt).startsWith(hourKey));
  const warOpen = economyGate && canWar && (!ownHourActed || ownPending);
  let ownStanceUnits = {};
  let ownDeployCount = 0;
  let ownDeployPower = 0;
  try {
    if (ownStance && bank.stanceUnits && typeof bank.stanceUnits === "object") {
      ownStanceUnits = { ...bank.stanceUnits };
      ownDeployCount = countUnits(ownStanceUnits);
      ownDeployPower = unitPower(ownStanceUnits, epoch);
    }
  } catch (_) {
    ownStanceUnits = {};
    ownDeployCount = 0;
    ownDeployPower = 0;
  }

  let shop = null;
  let shopDiscountMult = 1;
  if (canBuyTroops) {
    try {
      const { shopDiscountMultiplier } = require("./starWarsUtilityItemsService") as typeof import("./starWarsUtilityItemsService");
      shopDiscountMult = await shopDiscountMultiplier(g, u);
    } catch (_) {}
    const shopRaw = publicShopCatalog(epoch, wallet.factionId);
    shop =
      shopDiscountMult < 1 && shopRaw?.units
        ? {
            ...shopRaw,
            discountMult: shopDiscountMult,
            units: shopRaw.units.map((x?) => ({
              ...x,
              cost: Math.max(1, Math.floor(Number(x.cost || 0) * shopDiscountMult)),
              baseCost: x.cost,
              discountMult: shopDiscountMult,
            })),
          }
        : shopRaw;
  }

  return {
    ok: true,
    status: 200,
    eventKey,
    epoch,
    economyOn: Boolean(features.economyOn),
    economyPhase: features.economyPhase,
    factionId: wallet.factionId,
    factionLabel,
    factionRank: rank,
    canBuyTroops,
    canWar,
    canManageRanks,
    buyEnabled: economyGate && canBuyTroops,
    attackEnabled: warOpen,
    shop,
    shopDiscountMult,
    hourKey,
    stance: ownStance,
    pendingStance: ownPending,
    hourActed: ownHourActed,
    stanceUnits: ownPending ? ownStanceUnits : {},
    deployCount: ownPending ? ownDeployCount : 0,
    deployPower: ownPending ? ownDeployPower : 0,
    bank: {
      credits: bankCredits,
      units: bank.units || {},
      items: bank.items || {},
      buffs,
      power,
      unitCount: hangarCount,
      lastAttackAt: bank.lastAttackAt || null,
    },
    contribution: {
      given: myGiven,
      sharePct: bankCredits > 0 ? Math.min(100, Math.round((myGiven / bankCredits) * 1000) / 10) : 0,
    },
    unitLabels,
    utilityItems,
    utilityLabels,
    wallet,
  };
}

export = {
  getFactionBank,
  saveFactionBank,
  addFactionBankCredits,
  depositPersonalCreditsToFaction,
  attachFactionArsenalToWallet,
  buyUnit,
  attackFaction,
  getEconomySnapshot,
  getFactionHubSnapshot,
  unitPower,
  resolveBattleForHour,
  resolveStaleHours,
  currentHourKey,
  listWarReports,
  getWarReport,
};

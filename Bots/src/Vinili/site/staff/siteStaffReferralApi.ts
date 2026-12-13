/**
 * Referral link staff: codice /r/CODICE → pending sul buyer → vendita + % (guida compiti).
 * Marker: staffReferral1
 */
const IDs = require("../../Config/ids") as typeof import("../../Config/ids");
const { SiteDocument, SITE_DOCUMENT_TYPE } = require("../../Community/schemas/communitySchemas") as typeof import("../../Community/schemas/communitySchemas");
const { getProfile, upsertProfile } = require("../../Community/services/profileStore") as typeof import("../../Community/services/profileStore");
const {
  assertWebsiteStaffAccess,
  normalizeHeaderSecret,
} = require("./siteStaffAccessApi") as typeof import("./siteStaffAccessApi");
const { resolveBoardsUser } = require("../boards/boardBanners") as typeof import("../boards/boardBanners");

/** Pagina «Vendite»: ricarica da sola quando cambia una vendita. */
function salesChanged() {
  try {
    require("../sponsor/sponsorCampaigns").notifySalesChanged();
  } catch (_) {}
}

const REF_CODE = SITE_DOCUMENT_TYPE.STAFF_REFERRAL_CODE;
const REF_SALE = SITE_DOCUMENT_TYPE.STAFF_REFERRAL_SALE;
const PENDING_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const SALE_DEDUP_MS = 7 * 24 * 60 * 60 * 1000;
const SITE_ORIGIN = "https://www.vinili.xyz";

/** Listini allineati a WebSite donate.ts / sponsor.ts (base, senza sconti VIP). */
const PACKAGE_EUR: Record<string, number> = {
  donator: 2.5,
  vip: 7.5,
  vipPlus: 12.5,
};

/** % da guida compiti. */
function resolveCommission(opts: {
  kind: string;
  sponsorDays?: number | null;
  sponsorEvent?: boolean;
  amountEur?: number;
}): { percent: number; amountEur: number; commissionEur: number } {
  const kind = String(opts.kind || "").trim();
  let percent = 0;
  let amountEur = 0;
  if (kind === "donator") {
    percent = 5;
    amountEur = PACKAGE_EUR.donator;
  } else if (kind === "vip") {
    percent = 10;
    amountEur = PACKAGE_EUR.vip;
  } else if (kind === "vipPlus") {
    percent = 15;
    amountEur = PACKAGE_EUR.vipPlus;
  } else if (kind === "sponsor") {
    const days = opts.sponsorDays == null || String(opts.sponsorDays) === "" ? null : Number(opts.sponsorDays);
    if (opts.sponsorEvent || days === 7) percent = 5;
    else if (days === 14) percent = 10;
    else if (days === 30) percent = 15;
    else percent = 5; /* permanente / altro: minimo 5% */
    amountEur = Math.max(0, Number(opts.amountEur) || 0);
  }
  const commissionEur = Math.round(amountEur * percent) / 100;
  return { percent, amountEur, commissionEur };
}

function mainGuildId(client?) {
  return String(client?.config?.mainGuildId || IDs.guilds?.main || "").trim();
}

function sanitizeCode(raw?) {
  return String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, "")
    .slice(0, 32);
}

function slugFromUsername(username?) {
  const base = sanitizeCode(String(username || "").replace(/\./g, "")) || "staff";
  return base.slice(0, 24);
}

async function json(res?, status?, body?) {
  return res.status(status).json(body);
}

const identityCache = new Map(); /* uid -> { at, value } */
const IDENTITY_TTL_MS = 10 * 60 * 1000;

function identityFromUser(uid, u?) {
  if (!u) return null;
  return {
    userId: uid,
    displayName: String(u.globalName || u.username || uid),
    username: String(u.username || ""),
    avatarUrl: typeof u.displayAvatarURL === "function" ? u.displayAvatarURL({ size: 128 }) : "",
  };
}

async function staffIdentity(client?, userId?) {
  const uid = String(userId || "").trim();
  if (!uid) return { userId: "", displayName: "", username: "", avatarUrl: "" };
  const hit = identityCache.get(uid);
  if (hit && Date.now() - hit.at < IDENTITY_TTL_MS) return hit.value;
  try {
    /* prima cache Discord / membro guild: niente round-trip che può restare appeso */
    const cached =
      client?.users?.cache?.get?.(uid) ||
      client?.guilds?.cache?.get?.(mainGuildId(client))?.members?.cache?.get?.(uid)?.user ||
      null;
    let value = identityFromUser(uid, cached);
    if (!value && typeof client?.users?.fetch === "function") {
      const fetched = await Promise.race([
        client.users.fetch(uid).catch(() => null),
        new Promise((resolve) => setTimeout(() => resolve(null), 2500)),
      ]);
      value = identityFromUser(uid, fetched);
    }
    if (!value) value = { userId: uid, displayName: uid, username: "", avatarUrl: "" };
    identityCache.set(uid, { at: Date.now(), value });
    return value;
  } catch (_) {
    const fallback = { userId: uid, displayName: uid, username: "", avatarUrl: "" };
    identityCache.set(uid, { at: Date.now(), value: fallback });
    return fallback;
  }
}

/** Evita di aprire 100 fetch Discord in parallelo (High Staff → spinner infinito). */
async function mapIdentities(client?, ids?) {
  const unique = [...new Set((ids || []).map((id) => String(id || "").trim()).filter(Boolean))];
  const out = new Map();
  const CONCURRENCY = 8;
  for (let i = 0; i < unique.length; i += CONCURRENCY) {
    const chunk = unique.slice(i, i + CONCURRENCY);
    await Promise.all(
      chunk.map(async (id) => {
        out.set(id, await staffIdentity(client, id));
      }),
    );
  }
  return out;
}

async function findCodeDoc(code?) {
  const c = sanitizeCode(code);
  if (!c) return null;
  return SiteDocument.findOne({ docType: REF_CODE, boardSlug: c }).lean();
}

async function findCodeByStaff(staffUserId?) {
  const uid = String(staffUserId || "").trim();
  if (!uid) return null;
  return SiteDocument.findOne({ docType: REF_CODE, userId: uid }).lean();
}

async function ensureStaffCode(client?, staffUserId?, username?) {
  const uid = String(staffUserId || "").trim();
  if (!uid) return null;
  const existing = await findCodeByStaff(uid);
  if (existing?.boardSlug) return existing;
  let base = slugFromUsername(username);
  let code = base;
  for (let i = 0; i < 12; i += 1) {
    const hit = await findCodeDoc(code);
    if (!hit) break;
    code = `${base}${i + 2}`.slice(0, 32);
  }
  try {
    await SiteDocument.create({
      docType: REF_CODE,
      userId: uid,
      boardSlug: code,
      guildId: mainGuildId(client),
      status: "active",
    });
  } catch (err) {
    /* race: rileggi */
    const again = await findCodeByStaff(uid);
    if (again) return again;
    throw err;
  }
  return findCodeByStaff(uid);
}

/**
 * I codici si creano la prima volta che lo staff apre Vendite.
 * Se qualcuno digita lo username Discord di uno staffer ancora senza codice,
 * lo riconosciamo e glielo creiamo al volo.
 */
async function findActiveStaffByCodeHint(client?, code?) {
  const c = sanitizeCode(code);
  if (!c || c.length < 2) return null;
  const gid = mainGuildId(client);
  const guild = client?.guilds?.cache?.get?.(gid) || (await client?.guilds?.fetch?.(gid).catch?.(() => null));
  if (!guild?.members) return null;
  const { getHighestStaffLadderRoleId } = require("../../Staff/utils/staffRoleHierarchy") as typeof import("../../Staff/utils/staffRoleHierarchy");
  const found =
    typeof guild.members.search === "function"
      ? await guild.members.search({ query: c, limit: 20 }).catch(() => null)
      : await guild.members.fetch({ query: c, limit: 20 }).catch(() => null);
  const list = found && typeof found.values === "function" ? [...found.values()] : [];
  let exact = null;
  let soft = null;
  for (const m of list) {
    if (!m || m.user?.bot || !getHighestStaffLadderRoleId(m)) continue;
    const slug = slugFromUsername(m.user?.username);
    const nickSlug = slugFromUsername(m.nickname || m.displayName || "");
    if (slug === c || nickSlug === c) {
      exact = m;
      break;
    }
    if (!soft && (slug.startsWith(c) || c.startsWith(slug) || (nickSlug && (nickSlug.startsWith(c) || c.startsWith(nickSlug))))) {
      soft = m;
    }
  }
  return exact || soft;
}

async function resolveReferralCodeDoc(client?, rawCode?) {
  const c = sanitizeCode(rawCode);
  if (!c) return null;
  const existing = await findCodeDoc(c);
  if (existing && String(existing.status || "active") !== "void") return existing;
  const member = await findActiveStaffByCodeHint(client, c).catch(() => null);
  if (!member) return null;
  return ensureStaffCode(client, member.id || member.user?.id, member.user?.username);
}

function linksForCode(code?) {
  const c = sanitizeCode(code);
  /* Export statico: niente /r/[code]; query ?c= */
  return {
    code: c,
    landing: `${SITE_ORIGIN}/r/?c=${encodeURIComponent(c)}`,
    donazioni: `${SITE_ORIGIN}/r/?c=${encodeURIComponent(c)}&to=donazioni`,
    sponsor: `${SITE_ORIGIN}/r/?c=${encodeURIComponent(c)}&to=sponsor`,
  };
}

async function readPendingReferral(guildId?, buyerUserId?) {
  const doc = await getProfile(guildId, buyerUserId, "profile.staffReferral").catch(() => null);
  const r = doc?.profile?.staffReferral;
  if (!r?.staffUserId || !r?.code) return null;
  const at = r.at ? new Date(r.at).getTime() : 0;
  if (!Number.isFinite(at) || Date.now() - at > PENDING_TTL_MS) return null;
  return {
    code: String(r.code),
    staffUserId: String(r.staffUserId),
    at: new Date(at).toISOString(),
    source: String(r.source || ""),
  };
}

async function setPendingReferral(guildId?, buyerUserId?, pending?) {
  if (!pending) {
    await upsertProfile(guildId, buyerUserId, {
      $set: {
        "profile.staffReferral.code": null,
        "profile.staffReferral.staffUserId": null,
        "profile.staffReferral.at": null,
        "profile.staffReferral.source": null,
      },
    }).catch(() => null);
    return;
  }
  await upsertProfile(guildId, buyerUserId, {
    $set: {
      "profile.staffReferral.code": String(pending.code),
      "profile.staffReferral.staffUserId": String(pending.staffUserId),
      "profile.staffReferral.at": new Date(pending.at || Date.now()),
      "profile.staffReferral.source": String(pending.source || "link"),
    },
  }).catch(() => null);
}

async function bindReferralCode(client?, code?, buyerUserId?, source = "link") {
  const raw = sanitizeCode(code);
  const buyer = String(buyerUserId || "").trim();
  if (!raw || !buyer) return { ok: false, status: 400, error: "invalid", message: "Codice staffer non valido." };
  const doc = await resolveReferralCodeDoc(client, raw);
  if (!doc || String(doc.status || "active") === "void") {
    return {
      ok: false,
      status: 404,
      error: "unknown_code",
      message: "Questo codice staffer non esiste. Usa lo username Discord dello staffer (quello in Vendite).",
    };
  }
  const c = String(doc.boardSlug || raw);
  const staffUserId = String(doc.userId || "");
  if (!staffUserId) {
    return { ok: false, status: 404, error: "unknown_code", message: "Questo codice staffer non esiste." };
  }
  if (staffUserId === buyer) {
    return { ok: false, status: 400, error: "self_referral", message: "Non puoi usare il tuo stesso codice staffer." };
  }
  /* staff deve essere ancora nello staff */
  try {
    const gid = mainGuildId(client);
    const guild = client?.guilds?.cache?.get?.(gid) || (await client?.guilds?.fetch?.(gid).catch(() => null));
    const member = guild ? await guild.members.fetch(staffUserId).catch(() => null) : null;
    const { getHighestStaffLadderRoleId } = require("../../Staff/utils/staffRoleHierarchy") as typeof import("../../Staff/utils/staffRoleHierarchy");
    if (!member || !getHighestStaffLadderRoleId(member)) {
      return { ok: false, status: 404, error: "inactive_staff", message: "Questo codice staffer non è più attivo." };
    }
  } catch (_) {}

  const pending = { code: c, staffUserId, at: Date.now(), source: String(source || "link") };
  await setPendingReferral(mainGuildId(client), buyer, pending);
  const staff = await staffIdentity(client, staffUserId);
  return {
    ok: true,
    status: 200,
    pending: { ...pending, at: new Date(pending.at).toISOString() },
    staff,
    links: linksForCode(c),
  };
}

function serializeSale(doc?, staffMap?: Map<string, any>, buyerMap?: Map<string, any>) {
  const payload = doc?.payload && typeof doc.payload === "object" ? doc.payload : {};
  const staffUserId = String(doc?.userId || "");
  const buyerUserId = String(doc?.requesterId || "");
  return {
    id: String(doc?._id || ""),
    staffUserId,
    buyerUserId,
    kind: String(doc?.planKey || ""),
    amountEur: Number(doc?.amount) || 0,
    percent: Number(payload.percent) || 0,
    commissionEur: Number(payload.commissionEur) || 0,
    status: String(doc?.status || "pending_payout"),
    sponsorMeta: payload.sponsorMeta || null,
    code: String(payload.code || ""),
    correctedBy: String(payload.correctedBy || "") || null,
    note: String(doc?.description || ""),
    createdAt: doc?.createdAt ? new Date(doc.createdAt).toISOString() : null,
    staff: staffMap?.get(staffUserId) || null,
    buyer: buyerMap?.get(buyerUserId) || null,
  };
}

async function recentDuplicateSale(staffUserId?, buyerUserId?, kind?) {
  const since = new Date(Date.now() - SALE_DEDUP_MS);
  return SiteDocument.findOne({
    docType: REF_SALE,
    userId: String(staffUserId),
    requesterId: String(buyerUserId),
    planKey: String(kind),
    status: { $ne: "void" },
    createdAt: { $gte: since },
  })
    .select({ _id: 1 })
    .lean();
}

async function createSale(client?, opts: Record<string, any> = {}) {
  const staffUserId = String(opts.staffUserId || "").trim();
  const buyerUserId = String(opts.buyerUserId || "").trim();
  const kind = String(opts.kind || "").trim();
  if (!staffUserId || !buyerUserId || !kind) {
    return { ok: false, status: 400, error: "invalid", message: "Dati vendita incompleti." };
  }
  if (staffUserId === buyerUserId) {
    return { ok: false, status: 400, error: "self_referral", message: "Self-referral non consentito." };
  }
  if (!["donator", "vip", "vipPlus", "sponsor"].includes(kind)) {
    return { ok: false, status: 400, error: "bad_kind", message: "Tipo vendita non valido." };
  }
  const dup = await recentDuplicateSale(staffUserId, buyerUserId, kind);
  if (dup) {
    return { ok: false, status: 409, error: "duplicate", message: "Vendita già registrata di recente per questo utente." };
  }

  if (kind === "sponsor" && !(Number(opts.amountEur) > 0)) {
    return { ok: false, status: 400, error: "amount_required", message: "Indica l’importo della sponsor." };
  }
  const commission = resolveCommission({
    kind,
    sponsorDays: opts.sponsorDays,
    sponsorEvent: Boolean(opts.sponsorEvent),
    amountEur: Number(opts.amountEur) || 0,
  });
  const amountEur = commission.amountEur;
  const commissionEur = commission.commissionEur;

  const codeDoc = await findCodeByStaff(staffUserId);
  const doc = await SiteDocument.create({
    docType: REF_SALE,
    guildId: mainGuildId(client),
    userId: staffUserId,
    requesterId: buyerUserId,
    planKey: kind,
    amount: String(amountEur),
    currency: "EUR",
    status: "pending_payout",
    description: String(opts.note || "").slice(0, 500),
    dedupeKey: `${buyerUserId}:${kind}:${Date.now()}`,
    payload: {
      percent: commission.percent,
      commissionEur,
      code: String(codeDoc?.boardSlug || opts.code || ""),
      sponsorMeta:
        kind === "sponsor"
          ? {
              days: opts.sponsorDays ?? null,
              event: Boolean(opts.sponsorEvent),
              label: String(opts.sponsorLabel || ""),
            }
          : null,
      source: String(opts.source || "auto"),
    },
  });

  void tryCreditReferralCompito(client, {
    staffUserId,
    kind,
    saleId: String(doc._id),
  }).catch(() => null);

  /* consuma pending sul buyer (evita riuso accidentale) */
  await setPendingReferral(mainGuildId(client), buyerUserId, null);

  salesChanged();
  return { ok: true, status: 200, sale: serializeSale(doc) };
}

/**
 * Dopo grant VIP/Donator a pagamento: se il buyer ha pending referral, crea la vendita.
 */
async function tryRecordReferralSaleFromPending(client?, buyerUserId?, tier?) {
  const buyer = String(buyerUserId || "").trim();
  let kind = String(tier || "").trim();
  if (kind === "vipplus") kind = "vipPlus";
  if (!buyer || !["donator", "vip", "vipPlus"].includes(kind)) return { ok: false, reason: "skip" };
  const pending = await readPendingReferral(mainGuildId(client), buyer);
  if (!pending?.staffUserId) return { ok: false, reason: "no_pending" };
  return createSale(client, {
    staffUserId: pending.staffUserId,
    buyerUserId: buyer,
    kind,
    code: pending.code,
    source: "pending_auto",
  });
}

async function tryCreditReferralCompito(client?, opts: Record<string, any> = {}) {
  const staffUserId = String(opts.staffUserId || "").trim();
  const kind = String(opts.kind || "").trim();
  const saleId = String(opts.saleId || "").trim();
  if (!staffUserId) return { ok: false };
  const taskId = kind === "sponsor" ? "find_sponsor" : "sell_vip";
  const {
    tryReferralSubmitCompito,
  } = require("./compitiTicks") as typeof import("./compitiTicks");
  return tryReferralSubmitCompito(client, {
    userId: staffUserId,
    taskId,
    evidence: `Referral vendita ${kind} (sale ${saleId})`,
  });
}

async function listSalesForStaff(staffUserId?, limit = 50) {
  return SiteDocument.find({ docType: REF_SALE, userId: String(staffUserId) })
    .sort({ createdAt: -1 })
    .limit(Math.min(100, Math.max(1, limit)))
    .lean();
}

async function listAllSales(limit = 80) {
  return SiteDocument.find({ docType: REF_SALE })
    .sort({ createdAt: -1 })
    .limit(Math.min(200, Math.max(1, limit)))
    .lean();
}

function sumCommissions(rows?) {
  let pending = 0;
  let paid = 0;
  for (const r of rows || []) {
    const p = r?.payload && typeof r.payload === "object" ? r.payload : {};
    const c = Number(p.commissionEur) || 0;
    if (String(r.status) === "paid") paid += c;
    else if (String(r.status) !== "void") pending += c;
  }
  return {
    pendingEur: Math.round(pending * 100) / 100,
    paidEur: Math.round(paid * 100) / 100,
  };
}

/* ── HTTP ── */

async function handleReferralPublicGet(client?, req?, res?) {
  try {
    const raw = sanitizeCode(req.params?.code || req.query?.code);
    const doc = await resolveReferralCodeDoc(client, raw);
    if (!doc) {
      return json(res, 404, {
        ok: false,
        error: "unknown_code",
        message: "Questo codice staffer non esiste. Usa lo username Discord dello staffer (quello in Vendite).",
      });
    }
    const code = String(doc.boardSlug || raw);
    const staff = await staffIdentity(client, doc.userId);
    return json(res, 200, { ok: true, code, staff, links: linksForCode(code) });
  } catch (err) {
    global.logger?.error?.("[referral] public get:", err);
    return json(res, 500, { ok: false, error: "internal", message: "Errore interno." });
  }
}

async function handleReferralBindPost(client?, req?, res?) {
  try {
    const token = normalizeHeaderSecret(req.headers?.authorization);
    const auth: any = await resolveBoardsUser(token);
    if (!auth?.ok) return json(res, auth?.status || 401, auth || { ok: false, error: "unauthorized" });
    const code = sanitizeCode(req.body?.code || req.params?.code);
    const out = await bindReferralCode(client, code, auth.userId, "link");
    return json(res, out.status || 200, out);
  } catch (err) {
    global.logger?.error?.("[referral] bind:", err);
    return json(res, 500, { ok: false, error: "internal", message: "Errore interno." });
  }
}

async function handleReferralPendingGet(client?, req?, res?) {
  try {
    const token = normalizeHeaderSecret(req.headers?.authorization);
    if (!token) return json(res, 200, { ok: true, pending: null, staff: null });
    const auth: any = await resolveBoardsUser(token);
    if (!auth?.ok) return json(res, 200, { ok: true, pending: null, staff: null });
    const pending = await readPendingReferral(mainGuildId(client), auth.userId);
    if (!pending) return json(res, 200, { ok: true, pending: null, staff: null });
    const staff = await staffIdentity(client, pending.staffUserId);
    return json(res, 200, { ok: true, pending, staff, links: linksForCode(pending.code) });
  } catch (err) {
    global.logger?.error?.("[referral] pending:", err);
    return json(res, 500, { ok: false, error: "internal", message: "Errore interno." });
  }
}

async function handleReferralClearPost(client?, req?, res?) {
  try {
    const token = normalizeHeaderSecret(req.headers?.authorization);
    const auth: any = await resolveBoardsUser(token);
    if (!auth?.ok) return json(res, 401, { ok: false, error: "unauthorized" });
    await setPendingReferral(mainGuildId(client), auth.userId, null);
    return json(res, 200, { ok: true, pending: null });
  } catch (err) {
    return json(res, 500, { ok: false, error: "internal", message: "Errore interno." });
  }
}

async function handleStaffReferralGet(client?, req?, res?) {
  try {
    const token = normalizeHeaderSecret(req.headers?.authorization);
    const access: any = await assertWebsiteStaffAccess(client, token, { req });
    if (!access?.ok) return json(res, access?.status || 403, access);
    const me = String(access.member?.id || "").trim();
    if (!me) return json(res, 403, { ok: false, error: "forbidden" });

    const { memberIsHighStaffEligible } = require("../../Staff/utils/staffRoleHierarchy") as typeof import("../../Staff/utils/staffRoleHierarchy");
    const isHigh = memberIsHighStaffEligible(access.member);

    const username = String(access.member?.user?.username || "");
    const codeDoc = await ensureStaffCode(client, me, username);
    const code = String(codeDoc?.boardSlug || "");
    const rows = await listSalesForStaff(me, 60);
    const totals = sumCommissions(rows);
    const buyerMap = await mapIdentities(
      client,
      rows.map((r) => r.requesterId),
    );
    const sales = rows.map((r) => serializeSale(r, undefined, buyerMap));

    let allSales = null;
    let allTotals = null;
    if (isHigh) {
      const all = await listAllSales(100);
      const staffMap = await mapIdentities(
        client,
        all.map((r) => r.userId),
      );
      const buyerMap2 = await mapIdentities(
        client,
        all.map((r) => r.requesterId),
      );
      allSales = all.map((r) => serializeSale(r, staffMap, buyerMap2));
      allTotals = sumCommissions(all);
    }

    const meIdentity = await staffIdentity(client, me);
    return json(res, 200, {
      ok: true,
      me: { userId: me, ...meIdentity },
      links: linksForCode(code),
      sales,
      totals,
      isHighStaff: isHigh,
      allSales,
      allTotals,
      packagePrices: PACKAGE_EUR,
      commissionHints: {
        donator: "5%",
        vip: "10%",
        vipPlus: "15%",
        sponsor7: "5%",
        sponsor14: "10%",
        sponsor30: "15%",
        sponsorEvent: "5%",
      },
    });
  } catch (err) {
    global.logger?.error?.("[referral] staff get:", err);
    return json(res, 500, { ok: false, error: "internal", message: "Errore interno." });
  }
}

async function handleStaffReferralPost(client?, req?, res?) {
  try {
    const token = normalizeHeaderSecret(req.headers?.authorization);
    const access: any = await assertWebsiteStaffAccess(client, token, { req });
    if (!access?.ok) return json(res, access?.status || 403, access);
    const { memberIsHighStaffEligible } = require("../../Staff/utils/staffRoleHierarchy") as typeof import("../../Staff/utils/staffRoleHierarchy");
    const isHigh = memberIsHighStaffEligible(access.member);
    const me = String(access.member?.id || "").trim();
    const action = String(req.body?.action || "").trim();

    if (action === "register_sale") {
      if (!isHigh) return json(res, 403, { ok: false, error: "forbidden", message: "Solo High Staff." });
      let staffUserId = String(req.body?.staffUserId || "").trim();
      const buyerUserId = String(req.body?.buyerUserId || "").trim();
      const kind = String(req.body?.kind || "").trim();
      if (!staffUserId && buyerUserId) {
        const pending = await readPendingReferral(mainGuildId(client), buyerUserId);
        if (pending?.staffUserId) staffUserId = pending.staffUserId;
      }
      if (!staffUserId) staffUserId = me;
      const out = await createSale(client, {
        staffUserId,
        buyerUserId,
        kind,
        amountEur: req.body?.amountEur,
        sponsorDays: req.body?.sponsorDays,
        sponsorEvent: Boolean(req.body?.sponsorEvent),
        sponsorLabel: req.body?.sponsorLabel,
        note: req.body?.note,
        source: "high_manual",
      });
      return json(res, out.status || 200, out);
    }

    if (action === "correct_staff") {
      if (!isHigh) return json(res, 403, { ok: false, error: "forbidden", message: "Solo High Staff." });
      const saleId = String(req.body?.saleId || "").trim();
      const newStaff = String(req.body?.staffUserId || "").trim();
      if (!saleId || !newStaff) return json(res, 400, { ok: false, error: "invalid" });
      const doc: any = await SiteDocument.findOne({ _id: saleId, docType: REF_SALE });
      if (!doc) return json(res, 404, { ok: false, error: "not_found" });
      const payload = { ...(doc.payload || {}), correctedBy: me };
      const codeDoc = await findCodeByStaff(newStaff);
      if (codeDoc?.boardSlug) payload.code = codeDoc.boardSlug;
      doc.userId = newStaff;
      doc.payload = payload;
      doc.markModified("payload");
      await doc.save();
      salesChanged();
      return json(res, 200, { ok: true, sale: serializeSale(doc.toObject?.() || doc) });
    }

    if (action === "set_status") {
      if (!isHigh) return json(res, 403, { ok: false, error: "forbidden", message: "Solo High Staff." });
      const saleId = String(req.body?.saleId || "").trim();
      const status = String(req.body?.status || "").trim();
      if (!["pending_payout", "paid", "void"].includes(status)) {
        return json(res, 400, { ok: false, error: "bad_status" });
      }
      const doc: any = await SiteDocument.findOne({ _id: saleId, docType: REF_SALE });
      if (!doc) return json(res, 404, { ok: false, error: "not_found" });
      doc.status = status;
      await doc.save();
      salesChanged();
      return json(res, 200, { ok: true, sale: serializeSale(doc.toObject?.() || doc) });
    }

    return json(res, 400, { ok: false, error: "unknown_action" });
  } catch (err) {
    global.logger?.error?.("[referral] staff post:", err);
    return json(res, 500, { ok: false, error: "internal", message: "Errore interno." });
  }
}

export = {
  resolveCommission,
  PACKAGE_EUR,
  PENDING_TTL_MS,
  ensureStaffCode,
  resolveReferralCodeDoc,
  bindReferralCode,
  readPendingReferral,
  setPendingReferral,
  tryRecordReferralSaleFromPending,
  createSale,
  linksForCode,
  handleReferralPublicGet,
  handleReferralBindPost,
  handleReferralPendingGet,
  handleReferralClearPost,
  handleStaffReferralGet,
  handleStaffReferralPost,
};

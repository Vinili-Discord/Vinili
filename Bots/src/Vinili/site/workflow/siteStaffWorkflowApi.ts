const IDs = require("../../Config/ids") as typeof import("../../Config/ids");
const { assertWebsiteStaffAccess, normalizeHeaderSecret, memberCanViewResocontiInbox } = require("../staff/siteStaffAccessApi") as typeof import("../staff/siteStaffAccessApi");
const { memberIsHighStaffEligible, memberCanReviewAppelli, memberHasDirectorRole } = require("../../Staff/utils/staffRoleHierarchy") as typeof import("../../Staff/utils/staffRoleHierarchy");
const { SiteDocument, SITE_DOCUMENT_TYPE } = require("../../Community/schemas/communitySchemas") as typeof import("../../Community/schemas/communitySchemas");
const {
  acceptPauseRequestWeb,
  rejectPauseRequestWeb,
  cancelPauseRequestWeb,
} = require("../../site/staff/pause/pauseWebActionsRuntime") as typeof import("../../site/staff/pause/pauseWebActionsRuntime");
const {
  memberHasCandidatureReviewAccess,
  webRejectCandidateApplication,
  webAcceptCandidateApplication,
} = require("../../site/staff/candidature/candidatureApplicationHandlers") as typeof import("../../site/staff/candidature/candidatureApplicationHandlers");
const { decideUnbanAppeal, decideUnmuteAppeal, decideMcAppeal } = require("../staff/siteStaffAppealsRuntime") as typeof import("../staff/siteStaffAppealsRuntime");
const {
  listStaffWorkflowForInbox,
  getStaffWorkflowDetailFromDb,
  scheduleStaffWorkflowBackfill,
  upsertStaffWorkflowItem,
  buildWorkflowDedupeKey,
} = require("./siteStaffWorkflowStore") as typeof import("./siteStaffWorkflowStore");
const { decideResocontoFromWeb } = require("../../Staff/events/interaction/resocontoHandlers") as typeof import("../../Staff/events/interaction/resocontoHandlers");
const { memberHasResocontoButtonAccess } = require("../../Staff/utils/resocontoAccess") as typeof import("../../Staff/utils/resocontoAccess");

const WORKFLOW_DOC = SITE_DOCUMENT_TYPE.STAFF_WORKFLOW;
const QUEUES = new Set(["summary", "pause", "candidature", "appelli", "resoconti", "revisione"]);
/* punti-tolti usa /site-staff-pm-points-removed — vecchio JS manda ancora queue=punti-tolti */
/* siteApiW3 / workflowCacheFix1 / workflowCacheFix2: solo globalThis (niente const locale → no TDZ) */
/* inboxLoadFast1: summary TTL più lungo — boot fa summary+list e non deve ricostruire ogni 15s */
/* inboxBadgeLive1: TTL corto — pending nuovi non devono restare invisibili sulla campanella */
/* inboxApiBoot1: TTL 45s (invalidate su write già c’è) + list∥summary su includeSummary */
const WORKFLOW_SUMMARY_TTL_MS = 45_000;

function getWorkflowSummaryCache() {
  if (!globalThis.__vcWorkflowSummaryCache) globalThis.__vcWorkflowSummaryCache = new Map();
  return globalThis.__vcWorkflowSummaryCache;
}
function getWorkflowSummaryInflight() {
  if (!globalThis.__vcWorkflowSummaryInflight) globalThis.__vcWorkflowSummaryInflight = new Map();
  return globalThis.__vcWorkflowSummaryInflight;
}

function invalidateWorkflowSummaryCache() {
  getWorkflowSummaryCache().clear();
  getWorkflowSummaryInflight().clear();
}

function workflowSummaryCacheKey(member?, canManageHighStaff?, resocontoWeekKey?, guild?) {
  const uid = String(member?.id || "").trim();
  const bits = [
    canManageHighStaff ? "1" : "0",
    memberCanReviewAppelli(member) ? "1" : "0",
    memberHasCandidatureReviewAccess(member, guild) ? "1" : "0",
    memberCanViewResocontiInbox(member) ? "1" : "0",
    String(resocontoWeekKey || ""),
  ].join(":");
  return `${uid}|${bits}`;
}

function stripDiscordDecorations(text?) {
  return String(text || "")
    .replace(/<a?:[\w~]+:\d+>/g, "")
    .replace(/<[@#&!]?\d+>/g, "")
    .replace(/[*_`~|]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function parseWorkflowScope(raw?) {
  const scope = String(raw || "all").trim().toLowerCase();
  return scope === "pending" ? "pending" : "all";
}

function parseWorkflowListQuery(query?) {
  const scope = parseWorkflowScope(query?.scope);
  const page = Math.max(1, Number(query?.page) || 1);
  const pageSize = Math.min(50, Math.max(5, Number(query?.pageSize || query?.limit) || 20));
  const filter = String(query?.filter || query?.kind || query?.type || "")
    .trim()
    .toLowerCase();
  const week = String(query?.week || query?.weekKey || "").trim();
  const userId = String(query?.userId || query?.uid || "").trim();
  return {
    scope,
    page,
    pageSize,
    filter: filter === "all" ? "" : filter,
    week: /^\d{4}-\d{2}-\d{2}$/.test(week) ? week : "",
    userId: /^\d{16,22}$/.test(userId) ? userId : "",
  };
}

async function countPendingWorkflow(guildId?, queue?, extras: Record<string, any> = {}) {
  const filter: Record<string, any> = {
    docType: WORKFLOW_DOC,
    guildId: String(guildId || ""),
    workflowQueue: String(queue || ""),
    status: "pending",
  };
  const weekKey = String(extras.weekKey || "").trim();
  if (weekKey && /^\d{4}-\d{2}-\d{2}$/.test(weekKey)) {
    filter.workflowWeekKey = weekKey;
  }
  if (String(queue || "") === "resoconti") {
    try {
      const { excludedHighStaffResocontoWorkflowKinds } = require("../../Staff/utils/resocontoAccess") as typeof import("../../Staff/utils/resocontoAccess");
      const excluded = excludedHighStaffResocontoWorkflowKinds();
      if (excluded.length) filter.workflowKind = { $nin: excluded };
    } catch (_) {}
  }
  return SiteDocument.countDocuments(filter).catch(() => 0);
}

async function resolveMainGuild(client?) {
  const guildId = String(IDs.guilds.main || "").trim();
  if (!guildId) return null;
  return client.guilds.cache.get(guildId) || (await client.guilds.fetch(guildId).catch(() => null));
}

async function buildWorkflowSummary(client?, member?, canManageHighStaff?) {
  const guild = await resolveMainGuild(client);
  if (!guild) {
    return { ok: false, status: 503, error: "guild_unavailable", message: "Server non disponibile." };
  }

  let resocontoWeekKey = "";
  try {
    const { getResocontoCycleWeekKey } = require("../../Staff/services/weeklyStaffResocontoService") as typeof import("../../Staff/services/weeklyStaffResocontoService");
    resocontoWeekKey = String(getResocontoCycleWeekKey() || "").trim();
  } catch {
    resocontoWeekKey = "";
  }

  const cacheKey = workflowSummaryCacheKey(member, canManageHighStaff, resocontoWeekKey, guild);
  const now = Date.now();
  const hit = getWorkflowSummaryCache().get(cacheKey);
  if (hit && now - hit.at < WORKFLOW_SUMMARY_TTL_MS) {
    return { ...hit.payload, cached: true };
  }
  let inflight = getWorkflowSummaryInflight().get(cacheKey);
  if (inflight) return inflight;

  inflight = (async () => {
    const canReviewAppelli = memberCanReviewAppelli(member);
    const summary = {
      pause: 0,
      candidature: 0,
      appelli: 0,
      resoconti: 0,
      revisione: 0,
    };

    const canReviewCandidature = memberHasCandidatureReviewAccess(member, guild);
    const canViewResoconti = memberCanViewResocontiInbox(member);
    /* boardsRevHsOnly1: revisione bacheca = High Staff only */
    const canReviewBoards = canManageHighStaff;
    /* inboxApiBoot1: un solo aggregate $group invece di 5 countDocuments */
    const wantedQueues = [];
    if (canManageHighStaff) wantedQueues.push("pause");
    if (canReviewAppelli) wantedQueues.push("appelli");
    if (canReviewCandidature) wantedQueues.push("candidature");
    if (canViewResoconti) wantedQueues.push("resoconti");
    if (canReviewBoards) wantedQueues.push("revisione");
    try {
      if (wantedQueues.length) {
        let excludedResoKinds = [];
        try {
          const { excludedHighStaffResocontoWorkflowKinds } = require("../../Staff/utils/resocontoAccess") as typeof import("../../Staff/utils/resocontoAccess");
          excludedResoKinds = excludedHighStaffResocontoWorkflowKinds();
        } catch (_) {}
        const match: Record<string, any> = {
          docType: WORKFLOW_DOC,
          guildId: String(guild.id || ""),
          status: "pending",
          workflowQueue: { $in: wantedQueues },
        };
        if (excludedResoKinds.length && wantedQueues.includes("resoconti")) {
          match.$or = [
            { workflowQueue: { $ne: "resoconti" } },
            { workflowKind: { $nin: excludedResoKinds } },
          ];
        }
        const grouped = await SiteDocument.aggregate([
          { $match: match },
          {
            $group: {
              _id: {
                q: "$workflowQueue",
                wk: { $ifNull: ["$workflowWeekKey", ""] },
              },
              n: { $sum: 1 },
            },
          },
        ])
          .option({ maxTimeMS: 4000 })
          .catch(() => null);
        if (Array.isArray(grouped)) {
          for (const row of grouped) {
            const q = String(row?._id?.q || "").trim();
            const wk = String(row?._id?.wk || "").trim();
            const n = Number(row?.n) || 0;
            if (!q || !Object.prototype.hasOwnProperty.call(summary, q)) continue;
            if (q === "resoconti" && resocontoWeekKey) {
              if (wk && wk !== resocontoWeekKey) continue;
              if (!wk) {
                /* weekKey assente → conta comunque (legacy) */
              }
            }
            summary[q] += n;
          }
        } else {
          throw new Error("summary_agg_failed");
        }
      }
    } catch (_) {
      const [pauseN, appelliN, candidatureN, resocontiN, revisioneN] = await Promise.all([
        canManageHighStaff ? countPendingWorkflow(guild.id, "pause") : Promise.resolve(0),
        canReviewAppelli ? countPendingWorkflow(guild.id, "appelli") : Promise.resolve(0),
        canReviewCandidature ? countPendingWorkflow(guild.id, "candidature") : Promise.resolve(0),
        canViewResoconti
          ? countPendingWorkflow(guild.id, "resoconti", { weekKey: resocontoWeekKey })
          : Promise.resolve(0),
        canReviewBoards ? countPendingWorkflow(guild.id, "revisione") : Promise.resolve(0),
      ]);
      summary.pause = pauseN;
      summary.appelli = appelliN;
      summary.candidature = candidatureN;
      summary.resoconti = resocontiN;
      summary.revisione = revisioneN;
    }

    const payload = {
      ok: true,
      status: 200,
      summary,
      permissions: {
        highStaff: canManageHighStaff,
        candidatureReview: canReviewCandidature,
        appelliReview: canReviewAppelli,
        director: memberHasDirectorRole(member),
        canViewResoconti,
        boardsReview: canReviewBoards,
      },
      revision: `${summary.pause}:${summary.candidature}:${summary.appelli}:${summary.resoconti}:${summary.revisione}:${resocontoWeekKey}`,
    };
    getWorkflowSummaryCache().set(cacheKey, { at: Date.now(), payload });
    if (getWorkflowSummaryCache().size > 200) {
      const cutoff = Date.now() - WORKFLOW_SUMMARY_TTL_MS;
      for (const [k, v] of getWorkflowSummaryCache()) {
        if (!v || v.at < cutoff) getWorkflowSummaryCache().delete(k);
      }
    }
    return payload;
  })().finally(() => {
    getWorkflowSummaryInflight().delete(cacheKey);
  });

  getWorkflowSummaryInflight().set(cacheKey, inflight);
  return inflight;
}

async function fetchWorkflowItemDetail(client?, guild?, access?, queue?, itemId?, userId?) {
  const canManageHighStaff = memberIsHighStaffEligible(access.member);
  const q = String(queue || "").trim().toLowerCase();
  const id = String(itemId || "").trim();
  if (q === "pause" && !canManageHighStaff) {
    return { ok: false, status: 403, error: "forbidden", message: "Solo High Staff." };
  }
  if (q === "revisione" && !canManageHighStaff) {
    return { ok: false, status: 403, error: "forbidden", message: "Solo High Staff." };
  }
  if (q === "candidature" && !memberHasCandidatureReviewAccess(access.member, guild)) {
    return { ok: false, status: 403, error: "forbidden", message: "Non autorizzato." };
  }
  if (q === "appelli" && !memberCanReviewAppelli(access.member)) {
    return { ok: false, status: 403, error: "forbidden", message: "Solo High Staff o Director." };
  }
  if (q === "resoconti") {
    const viewerId = String(access.member?.id || "").trim();
    const subjectId = String(userId || "").trim();
    const canInbox = memberCanViewResocontiInbox(access.member);
    const isSelf = Boolean(viewerId && subjectId && viewerId === subjectId);
    if (!canInbox && !isSelf) {
      return {
        ok: false,
        status: 403,
        error: "forbidden",
        message: "Puoi vedere solo i tuoi resoconti, oppure avere accesso review.",
      };
    }
  }

  /* inboxLoadFast1: upsert revisione in background — non bloccare l'apertura scheda */
  if (q === "revisione" && id) {
    void (async () => {
      try {
        const { SiteDocument, SITE_DOCUMENT_TYPE } = require("../../Community/schemas/communitySchemas") as typeof import("../../Community/schemas/communitySchemas");
        const listing = await SiteDocument.findOne({
          docType: SITE_DOCUMENT_TYPE.BOARD_LISTING,
          _id: id,
        })
          .lean()
          .catch(() => null);
        if (!listing) return;
        const { upsertBoardsRevisioneWorkflow } = require("../boards/siteBoardsInboxBridge") as typeof import("../boards/siteBoardsInboxBridge");
        await upsertBoardsRevisioneWorkflow(listing, {
          status: listing.status || "pending",
          notify: false,
        }).catch(() => null);
      } catch (_) {}
    })();
  }

  const detail = await getStaffWorkflowDetailFromDb(client, guild.id, q, id, userId);
  if (!detail) {
    return { ok: false, status: 404, error: "not_found", message: "Voce non trovata." };
  }
  return { ok: true, status: 200, queue: q, item: detail };
}

async function handleSiteStaffWorkflowGet(client?, req?, res?) {
  try {
    const accessToken = normalizeHeaderSecret(req.headers.authorization);
    const access = await assertWebsiteStaffAccess(client, accessToken, { req });
    if (!access.ok) {
      return res.status(access.status).json({ ok: false, error: access.error, message: access.message });
    }

    const queue = String(req.query?.queue || "summary").trim().toLowerCase();
    if (queue === "punti-tolti") {
      return res.status(200).json({
        ok: true,
        queue: "punti-tolti",
        items: [],
        pagination: { page: 1, pageSize: 20, total: 0, totalPages: 1 },
        summary: {},
        redirect: "/webhooks/site-staff-pm-points-removed",
      });
    }
    if (!QUEUES.has(queue)) {
      return res.status(400).json({ ok: false, error: "bad_queue", message: "Coda non valida." });
    }

    const guild = await resolveMainGuild(client);
    if (!guild) {
      return res.status(503).json({ ok: false, error: "guild_unavailable", message: "Server non disponibile." });
    }

    const canManageHighStaff = memberIsHighStaffEligible(access.member);
    const listQuery = parseWorkflowListQuery(req.query);
    const itemId = String(req.query?.itemId || req.query?.id || "").trim();
    const userId = String(req.query?.userId || "").trim();
    const forceSync = String(req.query?.sync || "").trim() === "1";
    /* inboxLoadFast1: summary già arriva da queue=summary / prefetch — list non la ricalcola */
    const includeSummary =
      String(req.query?.includeSummary || "").trim() === "1" ||
      String(req.query?.summary || "").trim() === "1";

    if (forceSync && queue !== "resoconti") {
      void scheduleStaffWorkflowBackfill(client, guild, access.member, {
        force: true,
        awaitCompletion: false,
      }).catch(() => null);
    }

    if (itemId && queue !== "summary") {
      const detailOut = await fetchWorkflowItemDetail(client, guild, access, queue, itemId, userId);
      return res.status(Number(detailOut.status) || 500).json(detailOut);
    }

    if (queue === "summary") {
      const out = await buildWorkflowSummary(client, access.member, canManageHighStaff);
      if (out && out.ok && out.revision) {
        const etag = `"wfs-${out.revision}"`;
        res.setHeader("ETag", etag);
        res.setHeader("Cache-Control", "private, no-cache");
        const inm = String(req.headers["if-none-match"] || "").trim();
        if (inm && inm === etag) {
          return res.status(304).end();
        }
      }
      return res.status(Number(out.status) || 500).json(out);
    }

    if (queue === "pause" && !canManageHighStaff) {
      return res.status(403).json({ ok: false, error: "forbidden", message: "Solo High Staff." });
    }
    if (queue === "revisione" && !canManageHighStaff) {
      return res.status(403).json({ ok: false, error: "forbidden", message: "Solo High Staff." });
    }
    if (queue === "candidature" && !memberHasCandidatureReviewAccess(access.member, guild)) {
      return res.status(403).json({ ok: false, error: "forbidden", message: "Non autorizzato a revisionare candidature." });
    }
    if (queue === "appelli" && !memberCanReviewAppelli(access.member)) {
      return res.status(403).json({ ok: false, error: "forbidden", message: "Solo High Staff o Director." });
    }
    if (queue === "resoconti") {
      const viewerId = String(access.member?.id || access.user?.id || "").trim();
      const canInbox = memberCanViewResocontiInbox(access.member);
      const scopedUid = String(listQuery.userId || "").trim();
      const isSelfScoped = Boolean(scopedUid && viewerId && scopedUid === viewerId);
      /* resoProfile1: self vede i propri; reviewer/HS la coda o qualsiasi profilo */
      if (!canInbox && !isSelfScoped) {
        return res.status(403).json({
          ok: false,
          error: "forbidden",
          message: "Puoi vedere solo i tuoi resoconti, oppure avere accesso review.",
        });
      }
      if (!canInbox && isSelfScoped) {
        listQuery.scope = "all";
      }
    }

    const fastBoot =
      String(req.query?.fast || "").trim() === "1" ||
      includeSummary ||
      Number(listQuery.page || 1) === 1;
    /* inboxApiBoot1: list ∥ summary — niente await sequenziale sul primo paint */
    const listPromise = listStaffWorkflowForInbox(client, guild, access.member, queue, {
      ...listQuery,
      forceSync,
      fast: fastBoot,
      hydrateCacheOnly: fastBoot,
      skipExactCount: Number(listQuery.page || 1) === 1,
    });
    const summaryPromise = includeSummary
      ? buildWorkflowSummary(client, access.member, canManageHighStaff).catch(() => null)
      : Promise.resolve(null);
    const [listOut, summaryOut] = await Promise.all([listPromise, summaryPromise]);
    return res.status(200).json({
      ok: true,
      queue,
      scope: listQuery.scope,
      filter: listQuery.filter || null,
      userId: listQuery.userId || null,
      week: listOut.week || null,
      weeks: Array.isArray(listOut.weeks) ? listOut.weeks : undefined,
      source: "database",
      count: listOut.items.length,
      items: listOut.items,
      pagination: listOut.pagination,
      ...(summaryOut?.ok && summaryOut.summary
        ? { summary: summaryOut.summary, permissions: summaryOut.permissions }
        : {}),
    });
  } catch (err) {
    global.logger?.error?.("[WEBHOOK] site-staff-workflows GET:", err);
    return res.status(500).json({ ok: false, error: "internal", message: "Errore interno." });
  }
}

async function handleSiteStaffWorkflowPost(client?, req?, res?) {
  try {
    const accessToken = normalizeHeaderSecret(req.headers.authorization);
    const access = await assertWebsiteStaffAccess(client, accessToken, { req });
    if (!access.ok) {
      return res.status(access.status).json({ ok: false, error: access.error, message: access.message });
    }

    const body = req.body && typeof req.body === "object" ? req.body : {};
    const queue = String(body.queue || "").trim().toLowerCase();
    const action = String(body.action || "").trim().toLowerCase();
    if (!QUEUES.has(queue) || queue === "summary") {
      return res.status(400).json({ ok: false, error: "bad_queue", message: "Coda non valida." });
    }

    const guild = await resolveMainGuild(client);
    if (!guild) {
      return res.status(503).json({ ok: false, error: "guild_unavailable", message: "Server non disponibile." });
    }

    const canManageHighStaff = memberIsHighStaffEligible(access.member);
    let result = null;

    if (queue === "pause") {
      if (!canManageHighStaff) {
        return res.status(403).json({ ok: false, error: "forbidden", message: "Solo High Staff." });
      }
      const userId = String(body.userId || "").trim();
      const pauseId = String(body.pauseId || body.id || "").trim();
      if (!userId || !pauseId) {
        return res.status(400).json({ ok: false, error: "missing_fields", message: "userId e pauseId richiesti." });
      }
      if (action === "accept") {
        result = await acceptPauseRequestWeb(client, guild, access.member, userId, pauseId);
      } else if (action === "reject") {
        result = await rejectPauseRequestWeb(client, guild, access.member, userId, pauseId);
      } else if (action === "cancel") {
        result = await cancelPauseRequestWeb(client, guild, access.member, userId, pauseId);
      } else {
        return res.status(400).json({ ok: false, error: "bad_action", message: "Azione non valida." });
      }
    } else if (queue === "candidature") {
      if (!memberHasCandidatureReviewAccess(access.member, guild)) {
        return res.status(403).json({ ok: false, error: "forbidden", message: "Non autorizzato." });
      }
      /* candidatureSiteAccept1: type/userId possono mancare sul client; i handler li risolvono dallo store. */
      const messageId = String(body.messageId || body.id || "").trim();
      const type = String(body.type || body.kind || "").trim();
      const userId = String(body.userId || "").trim();
      if (!messageId) {
        return res.status(400).json({ ok: false, error: "missing_fields", message: "messageId richiesto." });
      }
      if (action === "accept") {
        result = await webAcceptCandidateApplication(
          guild,
          access.member,
          messageId,
          type,
          userId,
          body.reason || body.motivo,
        );
      } else if (action === "reject") {
        result = await webRejectCandidateApplication(guild, access.member, messageId, type, userId);
      } else {
        return res.status(400).json({ ok: false, error: "bad_action", message: "Azione non valida." });
      }
    } else if (queue === "appelli") {
      if (!memberCanReviewAppelli(access.member)) {
        return res.status(403).json({ ok: false, error: "forbidden", message: "Solo High Staff o Director." });
      }
      const messageId = String(body.messageId || "").trim();
      const userId = String(body.userId || "").trim();
      const kind = String(body.kind || "").trim();
      if (!messageId || !userId || !kind) {
        return res.status(400).json({ ok: false, error: "missing_fields", message: "messageId, userId e kind richiesti." });
      }
      if (action === "accept") {
        if (kind === "mc_unban" || kind === "mc_unmute") {
          result = await decideMcAppeal(guild, userId, messageId, true, access.member, kind);
        } else {
          result =
            kind === "unmute"
              ? await decideUnmuteAppeal(guild, userId, messageId, true, access.member)
              : await decideUnbanAppeal(guild, userId, messageId, true, access.member);
        }
      } else if (action === "reject") {
        if (kind === "mc_unban" || kind === "mc_unmute") {
          result = await decideMcAppeal(guild, userId, messageId, false, access.member, kind);
        } else {
          result =
            kind === "unmute"
              ? await decideUnmuteAppeal(guild, userId, messageId, false, access.member)
              : await decideUnbanAppeal(guild, userId, messageId, false, access.member);
        }
      } else {
        return res.status(400).json({ ok: false, error: "bad_action", message: "Azione non valida." });
      }
    } else if (queue === "resoconti") {
      const messageId = String(body.messageId || "").trim();
      const userId = String(body.userId || "").trim();
      const kind = String(body.kind || "").trim().toLowerCase();
      const roleId = String(body.roleId || "").trim();
      const channelId = String(body.channelId || "").trim();
      const actionKey = String(body.actionKey || "").trim();
      const overrideActionKey = String(body.overrideActionKey || body.altActionKey || "").trim();
      const reason = String(body.reason || body.motivo || "").trim();
      if (!messageId || !userId || !kind) {
        return res.status(400).json({
          ok: false,
          error: "missing_fields",
          message: "messageId, userId e kind richiesti.",
        });
      }
      if (!memberHasResocontoButtonAccess(access.member, { kind, userId, roleId })) {
        return res.status(403).json({
          ok: false,
          error: "forbidden",
          message: "Non autorizzato a gestire questo resoconto.",
        });
      }
      if (action !== "accept" && action !== "reject") {
        return res.status(400).json({ ok: false, error: "bad_action", message: "Azione non valida." });
      }
      result = await decideResocontoFromWeb(guild, access.member, {
        action,
        messageId,
        userId,
        kind,
        roleId,
        channelId,
        actionKey,
        overrideActionKey,
        reason,
      });
    } else if (queue === "revisione") {
      /* boardsRevHsOnly1 */
      if (!canManageHighStaff) {
        return res.status(403).json({ ok: false, error: "forbidden", message: "Solo High Staff." });
      }
      const { decideBoardsFromWorkflow } = require("../boards/siteBoardsInboxBridge") as typeof import("../boards/siteBoardsInboxBridge");
      result = await decideBoardsFromWorkflow(
        client,
        { accessToken, member: access.member },
        body,
      );
    } else {
      return res.status(400).json({ ok: false, error: "bad_queue", message: "Coda non valida." });
    }

    const status = Number(result?.status) || (result?.ok ? 200 : 400);
    if (result?.ok) invalidateWorkflowSummaryCache();
    return res.status(status).json({
      ok: Boolean(result?.ok),
      message: stripDiscordDecorations(result?.message) || (result?.ok ? "Operazione completata." : "Operazione non riuscita."),
      ...(result?.item ? { item: result.item } : {}),
      ...(result?.giorniScalati != null ? { giorniScalati: result.giorniScalati } : {}),
      ...(result?.needsReason ? { needsReason: true, actionKey: result.actionKey || null } : {}),
      ...(Array.isArray(result?.alternatives) ? { alternatives: result.alternatives } : {}),
      ...(result?.error ? { error: result.error } : {}),
    });
  } catch (err) {
    global.logger?.error?.("[WEBHOOK] site-staff-workflows POST:", err);
    return res.status(500).json({ ok: false, error: "internal", message: "Errore interno." });
  }
}

export = {
  handleSiteStaffWorkflowGet,
  handleSiteStaffWorkflowPost,
  invalidateWorkflowSummaryCache,
};

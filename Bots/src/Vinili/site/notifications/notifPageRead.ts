/** Notifiche del sito: segna come lette quelle della pagina che l'utente sta guardando. */
const { SiteDocument } = require("../../Community/schemas/communitySchemas") as typeof import("../../Community/schemas/communitySchemas");
const { normalizeUserId, normalizeKind } = require("./notifKinds") as typeof import("./notifKinds");
const { TICKET_ID_RE, normalizeTicketId, entityIdFromHashToken, ticketIdFromOpenUrl } = require("./notifCopy") as typeof import("./notifCopy");
const { inboxQuery, migrateLegacyInAppNotificationsForUser } = require("./notifStore") as typeof import("./notifStore");
const { invalidateUnreadCountCache, fireNotifDismissPush, broadcastInboxChanged } = require("./notifPush") as typeof import("./notifPush");
const { isValidNotificationId } = require("./notifRead") as typeof import("./notifRead");
const { removeInboxItemByDedupeKey } = require("./notifRemove") as typeof import("./notifRemove");

function normalizeNotifPathnameServer(url?) {
  try {
    const u = new URL(String(url || "/"), "https://vinili.xyz");
    return String(u.pathname || "/").replace(/\/+$/, "") || "/";
  } catch (_) {
    return "";
  }
}

/** Hub staff unico `/staff/?t=` → tab effettiva (pause, inbox, …). */
function staffHubTabFromSearch(searchParams?) {
  const t = String(searchParams?.get?.("t") || "")
    .trim()
    .toLowerCase();
  if (!t) return "";
  if (t === "notifiche" || t === "inbox") return "inbox";
  if (t === "pause") return "pause";
  if (t === "punti-tolti" || t === "pm" || t === "pm-punti") return t;
  if (t === "compiti" || t === "vendite" || t === "gestione" || t === "guida" || t === "profilo" || t === "ordini") {
    return t;
  }
  return t;
}

function pageContextFromUrlServer(pageUrl?) {
  try {
    const u = new URL(String(pageUrl || "/"), "https://vinili.xyz");
    const path = String(u.pathname || "/").replace(/\/+$/, "") || "/";
    let inbox = String(u.searchParams.get("inbox") || "")
      .trim()
      .toLowerCase();
    const tab = String(u.searchParams.get("tab") || "")
      .trim()
      .toLowerCase();
    if (/\/staff\/inbox$/i.test(path) && tab) inbox = tab;
    const staffTab = /^\/staff$/i.test(path) ? staffHubTabFromSearch(u.searchParams) : "";
    /* Redirect smart404: /staff/inbox → /staff/?t=notifiche */
    if (staffTab === "inbox" && !inbox) inbox = "notifiche";
    if (staffTab === "pause" && !inbox) inbox = "pause";
    let ticket =
      String(u.searchParams.get("ticketId") || "")
        .trim()
        .toLowerCase() ||
      String(u.searchParams.get("ticket") || "")
        .trim()
        .toLowerCase() ||
      (/\/tickets$/i.test(path) || /\/feedback$/i.test(path) || /\/confessionale$/i.test(path) || /\/propositi$/i.test(path) || /\/recensioni$/i.test(path)
        ? String(u.searchParams.get("id") || u.searchParams.get("suggestion") || "")
            .trim()
            .toLowerCase()
        : "");
    if (!TICKET_ID_RE.test(ticket)) ticket = "";
    // hash tipo #vc-suggestion-<id> / #ticketId → stessa discussione aperta
    if (!ticket) ticket = entityIdFromHashToken(u.hash);
    const staffOpen = String(u.searchParams.get("staffOpen") || "")
      .trim()
      .toLowerCase();
    const profileUserId = String(u.searchParams.get("id") || "")
      .trim();
    const pauseId = String(u.searchParams.get("pauseId") || "").trim();
    const resoId = String(u.searchParams.get("resoId") || "").trim();
    return {
      path,
      inbox,
      ticket,
      staffOpen,
      staffTab,
      profileUserId,
      pauseId,
      resoId,
      href: String(pageUrl || ""),
    };
  } catch (_) {
    return {
      path: "",
      inbox: "",
      ticket: "",
      staffOpen: "",
      staffTab: "",
      profileUserId: "",
      pauseId: "",
      resoId: "",
      href: "",
    };
  }
}

function hubTabFromHref(href?) {
  try {
    const u = new URL(String(href || "/"), "https://vinili.xyz");
    return String(u.searchParams.get("t") || u.searchParams.get("tab") || "")
      .trim()
      .toLowerCase();
  } catch (_) {
    return "";
  }
}

/**
 * Giochi del giorno veri (non hub /quiz né music-quiz).
 * openUrl storico è /quiz/, ma visitare l’hub o Music Quiz non deve consumare il promemoria.
 */
function isDailyGamesVisitPath(path?, href?) {
  const p = String(path || "");
  if (/^\/wordle(\/|$)/i.test(p)) return true;
  if (/^\/quiz\/(canzone|copertina|angle|numeri)(\/|$)/i.test(p)) return true;
  if (/^\/quiz$/i.test(p)) {
    const t = hubTabFromHref(href);
    return t === "wordle" || t === "quad" || t === "quattro" || t === "angle" || t === "canzone" || t === "copertina" || t === "numeri";
  }
  return false;
}

/** Avvento: solo la casella avvento, non tutto l’hub /evento (guerra/shop). */
function isAdventVisitPath(path?, href?) {
  const p = String(path || "");
  if (/^\/evento\/avvento$/i.test(p)) return true;
  if (!/^\/evento$/i.test(p)) return false;
  const t = hubTabFromHref(href);
  return t === "avvento" || t === "advent";
}

/** Accademia: path legacy o hub ?t=accademia. */
function isAccademiaVisitPath(path?, href?) {
  const p = String(path || "");
  if (/^\/evento\/accademia$/i.test(p)) return true;
  if (!/^\/evento$/i.test(p)) return false;
  return hubTabFromHref(href) === "accademia";
}

/** Guerra: hub fazione, dove si dichiara attacco o difesa. */
function isWarVisitPath(path?, href?) {
  const p = String(path || "");
  if (/^\/evento\/fazione$/i.test(p)) return true;
  if (!/^\/evento$/i.test(p)) return false;
  return hubTabFromHref(href) === "fazione";
}

/** Gara: path legacy o hub ?t=gara. */
function isGaraVisitPath(path?, href?) {
  const p = String(path || "");
  if (/^\/evento\/gara$/i.test(p)) return true;
  if (!/^\/evento$/i.test(p)) return false;
  return hubTabFromHref(href) === "gara";
}

/** Hub con ?t= : openUrl generico senza tab non si consuma aprendo un’altra tab. */
function hubExactMatchRequiresTab(destPath?) {
  return /^\/(staff|evento|quiz|vetrina|dashboard)$/i.test(String(destPath || ""));
}

/** Path legacy collassati → tab hub corrente. */
function collapsedHubMatch(destPath?, ctx?) {
  const dest = String(destPath || "");
  const path = String(ctx?.path || "");
  const staffTab = String(ctx?.staffTab || "");
  const hubT = hubTabFromHref(ctx?.href);

  if (/^\/staff\/compiti$/i.test(dest) && /^\/staff$/i.test(path) && staffTab === "compiti") return true;
  if (/^\/staff\/organico$/i.test(dest) && /^\/staff$/i.test(path) && staffTab === "gestione") return true;
  if (/^\/staff\/gestione$/i.test(dest) && /^\/staff$/i.test(path) && staffTab === "gestione") return true;
  if (/^\/staff\/vendite$/i.test(dest) && /^\/staff$/i.test(path) && staffTab === "vendite") return true;
  if (/^\/staff\/guida$/i.test(dest) && /^\/staff$/i.test(path) && staffTab === "guida") return true;
  if (/^\/staff\/pm$/i.test(dest) && /^\/staff$/i.test(path) && (staffTab === "pm" || staffTab === "punti-tolti")) return true;
  if (/^\/staff\/punti-tolti$/i.test(dest) && /^\/staff$/i.test(path) && staffTab === "punti-tolti") return true;
  if (/^\/staff\/profilo$/i.test(dest) && /^\/staff$/i.test(path) && staffTab === "profilo") return true;

  if (/^\/vetrina\/le-mie$/i.test(dest) && /^\/vetrina$/i.test(path) && hubT === "le-mie") return true;
  if (/^\/vetrina\/mod$/i.test(dest) && /^\/vetrina$/i.test(path) && hubT === "mod") return true;
  if (/^\/vetrina\/invia$/i.test(dest) && /^\/vetrina$/i.test(path) && hubT === "invia") return true;
  if (/^\/vetrina\/vota$/i.test(dest) && /^\/vetrina$/i.test(path) && hubT === "vota") return true;
  if (/^\/vetrina\/confronta$/i.test(dest) && /^\/vetrina$/i.test(path) && hubT === "confronta") return true;

  if (/^\/dashboard\/(profilo|premium|server|sviluppatore)$/i.test(dest) && /^\/dashboard$/i.test(path)) {
    const leaf = dest.split("/").pop() || "";
    return hubT === leaf;
  }
  return false;
}

function openUrlMatchesPageContextServer(openUrl?, ticketId?, ctx?) {
  if (!ctx || !ctx.path || ctx.path === "/") return false;
  let tid = String(ticketId || "")
    .trim()
    .toLowerCase();
  if (!/^[a-f0-9]{24}$/i.test(tid)) tid = "";
  let destPath = "";
  let destInbox = "";
  let destTid = tid;
  const raw = String(openUrl || "").trim();
  try {
    const u = new URL(raw || "/", "https://vinili.xyz");
    destPath = String(u.pathname || "/").replace(/\/+$/, "") || "/";
    destInbox = String(u.searchParams.get("inbox") || "")
      .trim()
      .toLowerCase();
    if (!destTid) {
      destTid =
        String(u.searchParams.get("ticketId") || "")
          .trim()
          .toLowerCase() ||
        String(u.searchParams.get("ticket") || "")
          .trim()
          .toLowerCase() ||
        String(u.searchParams.get("id") || "")
          .trim()
          .toLowerCase() ||
        String(u.searchParams.get("suggestion") || "")
          .trim()
          .toLowerCase() ||
        entityIdFromHashToken(u.hash);
      if (!TICKET_ID_RE.test(destTid)) destTid = "";
    }
  } catch (_) {
    destPath = normalizeNotifPathnameServer(raw);
  }
  if (destTid && ctx.ticket && destTid === ctx.ticket) return true;
  if (destInbox && ctx.inbox && destInbox === ctx.inbox) {
    if (
      (/\/notifications$/i.test(destPath) || /\/staff\/inbox$/i.test(destPath)) &&
      (/\/notifications$/i.test(ctx.path) ||
        /\/staff\/inbox$/i.test(ctx.path) ||
        (/^\/staff$/i.test(ctx.path) && (ctx.staffTab === "inbox" || ctx.inbox === "notifiche" || ctx.inbox === "inbox")))
    ) {
      return true;
    }
  }
  /* pauseNotifVisitFix1: NON segnare lette le pause solo perché si apre /user/
     (prima ogni visita profilo cancellava la campanella). Serve staffOpen + match id/pauseId. */
  if (
    destInbox === "pause" ||
    /inbox=pause\b/i.test(raw) ||
    /\/staff\/pause/i.test(destPath) ||
    /staffopen=pause\b/i.test(raw)
  ) {
    if (
      /\/staff\/pause$/i.test(ctx.path) ||
      ctx.inbox === "pause" ||
      (/^\/staff$/i.test(ctx.path) && ctx.staffTab === "pause")
    ) {
      return true;
    }
    if (/\/user$/i.test(ctx.path) && String(ctx.staffOpen || "") === "pause") {
      try {
        const dest = new URL(raw || "/", "https://vinili.xyz");
        const destUid = String(dest.searchParams.get("id") || "").trim();
        const destPid = String(dest.searchParams.get("pauseId") || "").trim();
        const sameUser =
          !destUid ||
          !ctx.profileUserId ||
          String(ctx.profileUserId) === destUid;
        const samePause = !destPid || !ctx.pauseId || String(ctx.pauseId) === destPid;
        if (sameUser && samePause) return true;
      } catch (_) {}
    }
  }
  if (
    (destInbox === "appelli" || /inbox=appelli\b/i.test(raw) || /\/appelli/i.test(destPath)) &&
    (/\/appelli$/i.test(ctx.path) || ctx.inbox === "appelli")
  ) {
    return true;
  }
  if (
    (destInbox === "candidature" || /inbox=candidature\b/i.test(raw) || /\/candidature/i.test(destPath)) &&
    (/\/candidature$/i.test(ctx.path) || ctx.inbox === "candidature")
  ) {
    return true;
  }
  if (destInbox === "resoconti" || /inbox=resoconti\b/i.test(raw) || /staffopen=resocont/i.test(raw)) {
    if (/\/staff\/resoconti$/i.test(ctx.path) || ctx.inbox === "resoconti") return true;
    if (/\/user$/i.test(ctx.path) && /^resocont/i.test(String(ctx.staffOpen || ""))) {
      try {
        const dest = new URL(raw || "/", "https://vinili.xyz");
        const destUid = String(dest.searchParams.get("id") || "").trim();
        const destRid = String(dest.searchParams.get("resoId") || "").trim();
        const sameUser =
          !destUid ||
          !ctx.profileUserId ||
          String(ctx.profileUserId) === destUid;
        const sameReso = !destRid || !ctx.resoId || String(ctx.resoId) === destRid;
        if (sameUser && sameReso) return true;
      } catch (_) {}
    }
  }
  /* pauseResoNotifProfile1: openUrl profilo ↔ visita /user SOLO con stesso staffOpen + id */
  if (
    /\/user$/i.test(ctx.path) &&
    /\/user$/i.test(destPath) &&
    /staffopen=(pause|resocont|pm-punti)/i.test(raw)
  ) {
    try {
      const dest = new URL(raw || "/", "https://vinili.xyz");
      const destOpen = String(dest.searchParams.get("staffOpen") || "")
        .trim()
        .toLowerCase();
      const ctxOpen = String(ctx.staffOpen || "").trim().toLowerCase();
      if (destOpen && ctxOpen && destOpen === ctxOpen) {
        const destUid = String(dest.searchParams.get("id") || "").trim();
        if (!destUid || !ctx.profileUserId || String(ctx.profileUserId) === destUid) {
          return true;
        }
      }
    } catch (_) {}
  }
  if (!destPath || destPath === "/") return false;
  /* notifVisitExact1: se openUrl punta a un ticket/feedback/discussione specifica,
     matcha SOLO se quella discussione è aperta — non basta essere sulla lista /feedback o /tickets. */
  if (/\/tickets$/i.test(destPath) && destTid) {
    return Boolean(ctx.ticket && ctx.ticket === destTid && /\/tickets$/i.test(ctx.path));
  }
  if (destPath === ctx.path) {
    if (destTid) return Boolean(ctx.ticket && ctx.ticket === destTid);
    if (destInbox && ctx.inbox && destInbox !== ctx.inbox) return false;
    /*
     * Hub ?t= (staff/evento/quiz/vetrina/dashboard): openUrl generico senza tab
     * NON si consuma aprendo un’altra sezione dello stesso hub.
     */
    if (hubExactMatchRequiresTab(destPath)) {
      let destTab = "";
      try {
        const dest = new URL(raw || "/", "https://vinili.xyz");
        destTab = /^\/staff$/i.test(destPath)
          ? staffHubTabFromSearch(dest.searchParams)
          : String(dest.searchParams.get("t") || dest.searchParams.get("tab") || "")
              .trim()
              .toLowerCase();
      } catch (_) {}
      if (/^\/staff$/i.test(destPath)) {
        if (!destTab && !destInbox && !/staffopen=/i.test(raw)) return false;
        if (destTab && ctx.staffTab && destTab === ctx.staffTab) return true;
        if (destInbox && ctx.inbox && destInbox === ctx.inbox) return true;
        return false;
      }
      if (!destTab) return false;
      const ctxT = hubTabFromHref(ctx.href);
      return Boolean(ctxT && destTab === ctxT);
    }
    return true;
  }
  /*
   * Prefisso path: mai per hub root (/quiz/, /vetrina/, …) — altrimenti
   * openUrl /quiz/ + visita /quiz/music-quiz/… mangia i promemoria giochi del giorno.
   */
  if (
    !destTid &&
    !hubExactMatchRequiresTab(destPath) &&
    ctx.path.indexOf(`${destPath}/`) === 0
  ) {
    return true;
  }
  /* /evento/avvento → hub /evento solo con tab avvento */
  if (/^\/evento\/avvento$/i.test(destPath) && isAdventVisitPath(ctx.path, ctx.href)) return true;
  if (/^\/evento\/accademia$/i.test(destPath) && isAccademiaVisitPath(ctx.path, ctx.href)) return true;
  if (/^\/evento\/gara$/i.test(destPath) && isGaraVisitPath(ctx.path, ctx.href)) return true;
  /* legacy /staff/inbox → hub ?t=notifiche */
  if (/^\/staff\/inbox$/i.test(destPath) && /^\/staff$/i.test(ctx.path) && (ctx.staffTab === "inbox" || ctx.inbox === "notifiche")) {
    return true;
  }
  if (/^\/staff\/pause$/i.test(destPath) && /^\/staff$/i.test(ctx.path) && ctx.staffTab === "pause") {
    return true;
  }
  if (collapsedHubMatch(destPath, ctx)) return true;
  /* /quiz → solo tab/path dei giochi del giorno (non music-quiz) */
  if (/^\/quiz$/i.test(destPath) && isDailyGamesVisitPath(ctx.path, ctx.href)) return true;
  return false;
}

/**
 * pushBadgeVisitFix1: visita pagina competenza → mark read (+ dedicated inbox alerts)
 * e dismiss push su tutti i device anche senza id locali nel client.
 */
async function markSiteInAppNotificationsReadForPage(userId?, pageUrl?, extra: Record<string, any> = {}) {
  const uid = normalizeUserId(userId);
  const href = String(pageUrl || "").trim();
  if (!uid || !href) return 0;
  const ctx = pageContextFromUrlServer(href);
  if (!ctx.path || ctx.path === "/") return 0;
  await migrateLegacyInAppNotificationsForUser(uid).catch(() => null);
  const doc = await SiteDocument.findOne(inboxQuery(uid)).catch(() => null);
  const extraIds = Array.isArray(extra?.ids)
    ? [...new Set(extra.ids.map((x?) => String(x || "").trim()).filter((id?) => isValidNotificationId(id)))]
    : [];
  const extraTickets = Array.isArray(extra?.ticketIds)
    ? [
        ...new Set(
          extra.ticketIds
            .map((x?) => String(x || "").trim().toLowerCase())
            .filter((x?) => /^[a-f0-9]{24}$/i.test(x)),
        ),
      ]
    : [];
  const extraOpenUrls = Array.isArray(extra?.openUrls)
    ? [...new Set(extra.openUrls.map((x?) => String(x || "").trim()).filter(Boolean))].slice(0, 40)
    : [];
  if (ctx.ticket && !extraTickets.includes(ctx.ticket)) extraTickets.push(ctx.ticket);

  const markedIds = [];
  const openUrls = [...extraOpenUrls];
  const consumeKeys = [];
  let n = 0;
  const now = new Date();
  if (doc && Array.isArray(doc.inAppNotifItems) && doc.inAppNotifItems.length) {
    for (let i = 0; i < doc.inAppNotifItems.length; i += 1) {
      const it = doc.inAppNotifItems[i];
      if (!it) continue;
      const nid = String(it._id || "").trim();
      const tid = normalizeTicketId(it.ticketId) || ticketIdFromOpenUrl(it.openUrl);
      const ou = String(it.openUrl || "").trim();
      const forceById = nid && extraIds.includes(nid);
      const forceByTicket = tid && extraTickets.includes(tid);
      const kindPage = normalizeKind(it.notifKind || it.kind);
      const dkPage = String(it.dedupeKey || "").toLowerCase();
      const dkRaw = String(it.dedupeKey || "").trim();
      /* voteRemKeep1: reminder voto non si consumano per visita /vote (solo voto reale / tap) */
      if (!forceById && !forceByTicket && (kindPage === "vote_reminder" || /vote_reminder_/.test(dkPage))) continue;

      const byPage = openUrlMatchesPageContextServer(ou, tid, ctx);
      const byDailyReminder = kindPage === "wordle_reminder" && isDailyGamesVisitPath(ctx.path, href);
      const byAdventReminder = kindPage === "advent_reminder" && isAdventVisitPath(ctx.path, href);
      const byAccademiaReminder = kindPage === "accademia_reminder" && isAccademiaVisitPath(ctx.path, href);
      const byGaraReminder = kindPage === "gara_reminder" && isGaraVisitPath(ctx.path, href);
      const byWarReminder = kindPage === "war_reminder" && isWarVisitPath(ctx.path, href);
      if (
        !forceById &&
        !forceByTicket &&
        !byPage &&
        !byDailyReminder &&
        !byAdventReminder &&
        !byAccademiaReminder &&
        !byGaraReminder &&
        !byWarReminder
      ) {
        continue;
      }

      /* Promemoria giornalieri / evento: visita = cancellazione (non solo “letta”). */
      if (
        kindPage === "wordle_reminder" ||
        kindPage === "advent_reminder" ||
        kindPage === "accademia_reminder" ||
        kindPage === "gara_reminder" ||
        kindPage === "war_reminder"
      ) {
        if (dkRaw) consumeKeys.push(dkRaw);
        if (nid) markedIds.push(nid);
        if (ou && !openUrls.includes(ou)) openUrls.push(ou);
        continue;
      }

      if (!it.readAt) {
        it.readAt = now;
        n += 1;
      }
      if (nid) markedIds.push(nid);
      if (ou && !openUrls.includes(ou)) openUrls.push(ou);
    }
    if (n > 0) {
      await doc.save().catch(() => null);
      try {
        invalidateUnreadCountCache(uid);
        broadcastInboxChanged(uid);
      } catch (_) {}
    }
  }

  for (const key of [...new Set(consumeKeys)]) {
    try {
      const removed = await removeInboxItemByDedupeKey(uid, key);
      if (removed) n += 1;
    } catch (_) {}
  }

  /* Solo se abbiamo match o hint espliciti — evita push dismiss a ogni pagina random */
  /* notifVisitExact1: lista /tickets|/feedback da sola NON basta per dismiss —
     serve match reale (markedIds) o discussione aperta (ctx.ticket) / coda inbox. */
  const hasHints =
    markedIds.length > 0 ||
    extraIds.length > 0 ||
    extraTickets.length > 0 ||
    openUrls.length > 0 ||
    Boolean(ctx.inbox) ||
    Boolean(ctx.ticket) ||
    /\/staff\/(pause|inbox|resoconti)$/i.test(ctx.path) ||
    (/^\/staff$/i.test(ctx.path) && (ctx.staffTab === "pause" || ctx.staffTab === "inbox")) ||
    /\/(appelli|candidature)$/i.test(ctx.path);
  if (hasHints) {
    fireNotifDismissPush(uid, {
      ids: markedIds.length ? markedIds : extraIds,
      ticketIds: extraTickets,
      openUrls,
      pageUrl: href,
      force: true,
    });
  }
  return n;
}

export = { pageContextFromUrlServer, openUrlMatchesPageContextServer, markSiteInAppNotificationsReadForPage };

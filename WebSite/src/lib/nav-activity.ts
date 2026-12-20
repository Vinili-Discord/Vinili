"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { SeasonNavTone } from "@/components/SeasonLiveNav";
import type { NavActivityBadgeInfo } from "@/components/NavActivityBadge";
import { useAuth } from "@/lib/auth";
import { subscribeSiteRealtime } from "@/lib/site-realtime";
import { useLiveRefresh } from "@/lib/use-live-refresh";

/** Path normalizzati (senza trailing slash) per badge / last-seen. */
export const NAV_ACTIVITY_PATHS = {
  confessionale: "/confessionale",
  feedback: "/feedback",
  reviews: "/recensioni",
  bacheca: "/bacheca",
  quiz: "/quiz",
  wrapped: "/rewind",
  vote: "/vote",
  tickets: "/tickets",
  compiti: "/staff/compiti",
  /* solo «Novità» alla prima visita */
  donazioni: "/donazioni",
  sponsor: "/sponsor",
  vendite: "/staff/vendite",
} as const;

export type NavActivityPath = (typeof NAV_ACTIVITY_PATHS)[keyof typeof NAV_ACTIVITY_PATHS];

type NavActivitySummary = {
  confessionaleLatestAt: number;
  feedbackLatestAt: number;
  feedbackUserReplyAt: number;
  isFeedbackStaff: boolean;
  reviewsLatestAt: number;
  reviewsUserReplyAt: number;
  isReviewsStaff: boolean;
  bachecaLatestAt: number;
  quizDayStartAt: number;
  wrappedMonthStartAt: number;
  compitiWeekStartAt: number;
  compitiMonthStartAt: number;
  voteCanVote: boolean;
  ticketsUnclaimed: number;
  ticketsUserUnread: number;
  isTicketStaff: boolean;
};

type SeenMap = Record<string, number>;

const LS_KEY = "vc_nav_feat_seen_v1";
const CHROME_PREFS = "/webhooks/site-chrome-prefs";
const ACTIVITY_API = "/webhooks/site-nav-activity";
const SEEN_EVENT = "vc:nav-feat-seen";

function normalizePath(raw?: string | null): string {
  const s = String(raw || "").trim().split("?")[0].split("#")[0];
  if (!s) return "";
  const withSlash = s.startsWith("/") ? s : `/${s}`;
  return withSlash.replace(/\/+$/, "") || "/";
}

export function navActivityPathFromHref(href?: string | null): NavActivityPath | "" {
  const raw = String(href || "").trim();
  if (!raw) return "";
  /* Hub staff collassato: `/staff/?t=compiti|vendite` → chiavi legacy path. */
  try {
    const u = new URL(raw.includes("://") ? raw : `https://vinili.local${raw.startsWith("/") ? raw : `/${raw}`}`);
    const base = normalizePath(u.pathname);
    if (base === "/staff") {
      const t = String(u.searchParams.get("t") || u.searchParams.get("tab") || "")
        .trim()
        .toLowerCase();
      if (t === "compiti") return NAV_ACTIVITY_PATHS.compiti;
      if (t === "vendite") return NAV_ACTIVITY_PATHS.vendite;
    }
  } catch {
    /* ignore */
  }
  const p = normalizePath(href);
  if (!p) return "";
  for (const key of Object.values(NAV_ACTIVITY_PATHS)) {
    if (p === key || p.startsWith(`${key}/`)) return key;
  }
  return "";
}

function readLocalSeen(): SeenMap {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as SeenMap;
    if (!parsed || typeof parsed !== "object") return {};
    const out: SeenMap = {};
    for (const [k, v] of Object.entries(parsed)) {
      const path = normalizePath(k);
      const ts = Number(v);
      if (path && Number.isFinite(ts) && ts > 0) out[path] = Math.floor(ts);
    }
    return out;
  } catch {
    return {};
  }
}

function writeLocalSeen(map: SeenMap) {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(map));
  } catch {
    /* ignore */
  }
}

function emitSeenChanged() {
  try {
    window.dispatchEvent(new Event(SEEN_EVENT));
  } catch {
    /* ignore */
  }
}

function mergeSeen(a: SeenMap, b: SeenMap): SeenMap {
  const out: SeenMap = { ...a };
  for (const [k, v] of Object.entries(b)) {
    out[k] = Math.max(Number(out[k]) || 0, Number(v) || 0);
  }
  return out;
}

async function pushChromeSeen(token: string, patch: SeenMap) {
  if (!patch || !Object.keys(patch).length) return;
  try {
    await fetch(CHROME_PREFS, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      credentials: "omit",
      cache: "no-store",
      body: JSON.stringify({ prefs: { navFeatSeen: patch } }),
    });
  } catch {
    /* ignore */
  }
}

/** Percorsi locali più recenti di quelli sul server → da rispedire (PC ↔ telefono). */
function localSeenAhead(local: SeenMap, remote: SeenMap): SeenMap {
  const out: SeenMap = {};
  for (const [k, v] of Object.entries(local)) {
    const ts = Math.floor(Number(v) || 0);
    const remoteTs = Math.floor(Number(remote[k]) || 0);
    if (ts > 0 && ts > remoteTs) out[k] = ts;
  }
  return out;
}

async function pullChromeSeen(token: string): Promise<SeenMap> {
  try {
    const r = await fetch(CHROME_PREFS, {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
      credentials: "omit",
      cache: "no-store",
    });
    if (!r.ok) return {};
    const j = (await r.json()) as { ok?: boolean; anonymous?: boolean; prefs?: { navFeatSeen?: SeenMap } };
    if (!j?.ok || j.anonymous) return {};
    const src = j.prefs?.navFeatSeen;
    if (!src || typeof src !== "object") return {};
    const out: SeenMap = {};
    for (const [k, v] of Object.entries(src)) {
      const path = normalizePath(k);
      const ts = Number(v);
      if (path && Number.isFinite(ts) && ts > 0) out[path] = Math.floor(ts);
    }
    return out;
  } catch {
    return {};
  }
}

/** Marca la pagina come vista (local + sync account se loggato). */
export function markNavSeenWithToken(pathOrHref: string, token: string | null | undefined, at = Date.now()) {
  const path = navActivityPathFromHref(pathOrHref) || normalizePath(pathOrHref);
  if (!path || path === "/") return;
  if (
    path !== NAV_ACTIVITY_PATHS.confessionale &&
    path !== NAV_ACTIVITY_PATHS.feedback &&
    path !== NAV_ACTIVITY_PATHS.reviews &&
    path !== NAV_ACTIVITY_PATHS.bacheca &&
    path !== NAV_ACTIVITY_PATHS.quiz &&
    path !== NAV_ACTIVITY_PATHS.wrapped &&
    path !== NAV_ACTIVITY_PATHS.compiti &&
    path !== NAV_ACTIVITY_PATHS.donazioni &&
    path !== NAV_ACTIVITY_PATHS.sponsor &&
    path !== NAV_ACTIVITY_PATHS.vendite
  ) {
    return;
  }
  const ts = Math.max(0, Math.floor(Number(at) || Date.now()));
  const next = mergeSeen(readLocalSeen(), { [path]: ts });
  writeLocalSeen(next);
  emitSeenChanged();
  if (token) void pushChromeSeen(token, { [path]: ts });
}

async function loadActivitySummary(token?: string | null): Promise<NavActivitySummary | null> {
  try {
    const headers: Record<string, string> = { Accept: "application/json" };
    if (token) headers.Authorization = `Bearer ${token}`;
    const r = await fetch(ACTIVITY_API, { headers, cache: "no-store", credentials: token ? "include" : "omit" });
    if (!r.ok) return null;
    const j = (await r.json()) as Partial<NavActivitySummary> & { ok?: boolean };
    if (!j?.ok) return null;
    return {
      confessionaleLatestAt: Number(j.confessionaleLatestAt) || 0,
      feedbackLatestAt: Number(j.feedbackLatestAt) || 0,
      feedbackUserReplyAt: Number(j.feedbackUserReplyAt) || 0,
      isFeedbackStaff: Boolean(j.isFeedbackStaff),
      reviewsLatestAt: Number(j.reviewsLatestAt) || 0,
      reviewsUserReplyAt: Number(j.reviewsUserReplyAt) || 0,
      isReviewsStaff: Boolean(j.isReviewsStaff),
      bachecaLatestAt: Number(j.bachecaLatestAt) || 0,
      quizDayStartAt: Number(j.quizDayStartAt) || 0,
      wrappedMonthStartAt: Number(j.wrappedMonthStartAt) || 0,
      compitiWeekStartAt: Number(j.compitiWeekStartAt) || 0,
      compitiMonthStartAt: Number(j.compitiMonthStartAt) || 0,
      voteCanVote: Boolean(j.voteCanVote),
      ticketsUnclaimed: Math.max(0, Number(j.ticketsUnclaimed) || 0),
      ticketsUserUnread: Math.max(0, Number(j.ticketsUserUnread) || 0),
      isTicketStaff: Boolean(j.isTicketStaff),
    };
  } catch {
    return null;
  }
}

function isNewer(latestAt: number, seenAt: number) {
  return latestAt > 0 && latestAt > Math.max(0, seenAt);
}

export type NavActivityFlags = {
  ready: boolean;
  byPath: Partial<Record<NavActivityPath, boolean>>;
  badgeByPath: Partial<Record<NavActivityPath, Exclude<NavActivityBadgeInfo, null>>>;
  hasPath: (href?: string | null) => boolean;
  badgeFor: (href?: string | null) => NavActivityBadgeInfo;
  hasAnyIn: (hrefs: Array<string | null | undefined>) => boolean;
  /** Prima visita fatta → nasconde isNew «Novità». */
  hasVisited: (href?: string | null) => boolean;
  /** Ultima visita (ms, 0 = mai): badge «In corso» spento dopo averlo visto. */
  seenAt: (href?: string | null) => number;
  /** Ticket: staff unclaimed o messaggi non letti per chi ha aperto. */
  ticketsAlert: boolean;
};

export function useNavActivityBadges(): NavActivityFlags {
  const { ready: authReady, token, user } = useAuth();
  const [summary, setSummary] = useState<NavActivitySummary | null>(null);
  const [seen, setSeen] = useState<SeenMap>({});
  const [ready, setReady] = useState(false);
  const userId = user?.id || "";

  const refreshSeen = useCallback(() => {
    setSeen(readLocalSeen());
  }, []);

  const pull = useCallback(async () => {
    const localBefore = readLocalSeen();
    const [remote, chrome] = await Promise.all([
      loadActivitySummary(token),
      token ? pullChromeSeen(token) : Promise.resolve({} as SeenMap),
    ]);
    const chromeMap = chrome && typeof chrome === "object" ? chrome : {};
    const merged = mergeSeen(localBefore, chromeMap);
    writeLocalSeen(merged);
    setSeen(merged);
    /* se questo device ha visite più nuove (es. PC), le manda al server → telefono le riceve */
    if (token) {
      const ahead = localSeenAhead(localBefore, chromeMap);
      if (Object.keys(ahead).length) void pushChromeSeen(token, ahead);
    }
    if (remote) setSummary(remote);
    setReady(true);
  }, [token]);

  useEffect(() => {
    if (!authReady) return;
    void pull();
  }, [authReady, pull]);

  useEffect(() => {
    refreshSeen();
    const onSeen = () => refreshSeen();
    const onStorage = (e: StorageEvent) => {
      if (e.key === LS_KEY) refreshSeen();
    };
    window.addEventListener(SEEN_EVENT, onSeen);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(SEEN_EVENT, onSeen);
      window.removeEventListener("storage", onStorage);
    };
  }, [refreshSeen]);

  /* WS: letto su un altro device → aggiorna subito i bollini (solo stesso account) */
  useEffect(() => {
    if (!authReady || !token || !userId) return;
    return subscribeSiteRealtime((p) => {
      if (p.type !== "nav_seen_changed") return;
      if (p.userId && p.userId !== userId) return;
      void pull();
    });
  }, [authReady, token, userId, pull]);

  useLiveRefresh(pull, {
    intervalMs: 90_000,
    enabled: authReady,
    boot: false,
    topics: ["confessionale", "suggestions", "reviews", "bacheca", "vote", "tickets", "nav_seen"],
  });

  const badgeByPath = useMemo(() => {
    const out: Partial<Record<NavActivityPath, Exclude<NavActivityBadgeInfo, null>>> = {};
    if (!summary) return out;

    const put = (path: NavActivityPath, tone: SeasonNavTone, label?: string) => {
      out[path] = label ? { tone, label } : { tone };
    };

    if (isNewer(summary.confessionaleLatestAt, Number(seen[NAV_ACTIVITY_PATHS.confessionale]) || 0)) {
      put(NAV_ACTIVITY_PATHS.confessionale, "new");
    }
    if (isNewer(summary.bachecaLatestAt, Number(seen[NAV_ACTIVITY_PATHS.bacheca]) || 0)) {
      put(NAV_ACTIVITY_PATHS.bacheca, "new");
    }
    if (isNewer(summary.quizDayStartAt, Number(seen[NAV_ACTIVITY_PATHS.quiz]) || 0)) {
      put(NAV_ACTIVITY_PATHS.quiz, "new");
    }
    if (isNewer(summary.wrappedMonthStartAt, Number(seen[NAV_ACTIVITY_PATHS.wrapped]) || 0)) {
      put(NAV_ACTIVITY_PATHS.wrapped, "new");
    }

    /* Feedback: rosso staff, verde utente con risposta */
    {
      const seenAt = Number(seen[NAV_ACTIVITY_PATHS.feedback]) || 0;
      if (summary.isFeedbackStaff && isNewer(summary.feedbackLatestAt, seenAt)) {
        put(NAV_ACTIVITY_PATHS.feedback, "live");
      } else if (!summary.isFeedbackStaff && isNewer(summary.feedbackUserReplyAt, seenAt)) {
        put(NAV_ACTIVITY_PATHS.feedback, "new");
      }
    }

    /* Recensioni: rosso staff, verde autore con risposta server */
    {
      const seenAt = Number(seen[NAV_ACTIVITY_PATHS.reviews]) || 0;
      if (summary.isReviewsStaff && isNewer(summary.reviewsLatestAt, seenAt)) {
        put(NAV_ACTIVITY_PATHS.reviews, "live");
      } else if (!summary.isReviewsStaff && isNewer(summary.reviewsUserReplyAt, seenAt)) {
        put(NAV_ACTIVITY_PATHS.reviews, "new");
      }
    }

    /* Compiti: arancione + testo settimana/mese */
    if (token) {
      const seenAt = Number(seen[NAV_ACTIVITY_PATHS.compiti]) || 0;
      const weekNew = isNewer(summary.compitiWeekStartAt, seenAt);
      const monthNew = isNewer(summary.compitiMonthStartAt, seenAt);
      if (weekNew || monthNew) {
        const preferMonth =
          monthNew && (!weekNew || summary.compitiMonthStartAt >= summary.compitiWeekStartAt);
        put(NAV_ACTIVITY_PATHS.compiti, "mid", preferMonth ? "Nuovo mese" : "Nuova settimana");
      }
    }

    /* Vota: arancione se può votare */
    if (token && summary.voteCanVote) {
      put(NAV_ACTIVITY_PATHS.vote, "mid");
    }

    /* Ticket: rosso — staff unclaimed oppure opener con messaggi non letti */
    if (
      token &&
      ((summary.isTicketStaff && summary.ticketsUnclaimed > 0) || summary.ticketsUserUnread > 0)
    ) {
      put(NAV_ACTIVITY_PATHS.tickets, "live");
    }

    return out;
  }, [summary, seen, token]);

  const byPath = useMemo(() => {
    const out: Partial<Record<NavActivityPath, boolean>> = {};
    for (const [k, v] of Object.entries(badgeByPath)) {
      if (v) out[k as NavActivityPath] = true;
    }
    return out;
  }, [badgeByPath]);

  const badgeFor = useCallback(
    (href?: string | null): NavActivityBadgeInfo => {
      const p = navActivityPathFromHref(href);
      return p ? badgeByPath[p] || null : null;
    },
    [badgeByPath],
  );

  const hasPath = useCallback(
    (href?: string | null) => Boolean(badgeFor(href)),
    [badgeFor],
  );

  const hasAnyIn = useCallback(
    (hrefs: Array<string | null | undefined>) => hrefs.some((h) => hasPath(h)),
    [hasPath],
  );

  const hasVisited = useCallback(
    (href?: string | null) => {
      const p = navActivityPathFromHref(href);
      return Boolean(p && Number(seen[p]) > 0);
    },
    [seen],
  );

  const seenAt = useCallback(
    (href?: string | null) => {
      const p = navActivityPathFromHref(href);
      return p ? Number(seen[p]) || 0 : 0;
    },
    [seen],
  );

  const ticketsAlert = Boolean(byPath[NAV_ACTIVITY_PATHS.tickets]);

  return { ready, byPath, badgeByPath, hasPath, badgeFor, hasAnyIn, hasVisited, seenAt, ticketsAlert };
}

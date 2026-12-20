"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { AnimatePresence } from "motion/react";
import { Bot, CalendarDays, CircleDot, Ellipsis, Globe, HeartHandshake, Info, LogIn, MessageCircle, PenLine, Pickaxe, RotateCcw, Shield, Users, type LucideIcon } from "lucide-react";
import { Reveal } from "@/components/Reveal";
import { useAuth } from "@/lib/auth";
import { useFeedbackApi } from "@/lib/feedback-api";
import {
  KINDS,
  STATUS,
  feedbackCategoriesFor,
  feedbackScopesFor,
  topicFromScopeCategory,
  type Board,
  type FeedbackCategory,
  type FeedbackScope,
  type Kind,
  type Status,
  type Suggestion,
  type Topic,
  type Viewer,
} from "@/lib/feedback";
import { cn } from "@/lib/cn";
import { readDeepLink } from "@/lib/deeplink";
import { useLiveRefresh } from "@/lib/use-live-refresh";
import { Pagination, pageSlice } from "@/components/ui/Pagination";
import { EmptyState } from "@/components/ui/EmptyState";
import { Select } from "@/components/ui/Select";
import { Composer } from "./Composer";
import { FeedbackSheet } from "./FeedbackSheet";
import { NoteCard } from "./NoteCard";
import { useI18n } from "@/lib/i18n";

const PAGE_SIZE = 12;

type Sort = "new" | "votes" | "old";
const SORTS: { id: Sort; label: string }[] = [
  { id: "new", label: "Più recenti" },
  { id: "votes", label: "Più votati" },
  { id: "old", label: "Più vecchi" },
];

const SCOPE_ICONS: Record<FeedbackScope, LucideIcon> = {
  sito: Globe,
  discord: MessageCircle,
  bots: Bot,
  minecraft: Pickaxe,
};

const CATEGORY_ICONS: Record<FeedbackCategory, LucideIcon> = {
  generale: CircleDot,
  eventi: CalendarDays,
  altro: Ellipsis,
};

function Pill({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn("whitespace-nowrap rounded-full px-3.5 py-1.5 text-sm font-semibold transition-colors", on ? "bg-caramel text-ink" : "bg-crema/6 text-crema/65 ring-1 ring-sand/15 hover:text-crema")}
    >
      {children}
    </button>
  );
}

/**
 * La lavagna del bar: ogni idea o problema è un biglietto appeso.
 * Archivio dal contesto (FeedbackApiProvider): sito di default, feedback del bot nella dashboard.
 */
export function FeedbackBoard({
  className = "mx-auto max-w-6xl px-6 pb-20",
  title = "Idee e feedback",
  highStaff = false,
  area,
}: {
  className?: string;
  title?: string;
  /** High staff: vede anche Bots/Minecraft. */
  highStaff?: boolean;
  /** Pagina pubblica: area + categoria; Staff è bacheca separata. */
  area?: {
    scope: FeedbackScope;
    category: FeedbackCategory;
    staffBoard: boolean;
    staffAllowed?: boolean;
    onSelect: (next: { scope?: FeedbackScope; category?: FeedbackCategory; staffBoard?: boolean }) => void;
    onStaffAccess?: (allowed: boolean) => void;
  };
} = {}) {
  const scopes = feedbackScopesFor(highStaff);
  const api = useFeedbackApi();
  const { ready, token, login } = useAuth();
  const { t } = useI18n();
  const [board, setBoard] = useState<Board>(() =>
    area?.staffBoard || readDeepLink().boardStaff ? "staff" : "community",
  );
  const [list, setList] = useState<Suggestion[] | null>(null);
  const [viewer, setViewer] = useState<Viewer>(null);
  const [error, setError] = useState("");
  const [status, setStatus] = useState<Status | "all">("all");
  const [kind, setKind] = useState<Kind | "all">("all");
  const [topic, setTopic] = useState<Topic | "all">("all");
  const [sort, setSort] = useState<Sort>("new");
  const [pageNum, setPageNum] = useState(1);
  const [openId, setOpenId] = useState<string | null>(() => readDeepLink().suggestionId || null);
  const [composer, setComposer] = useState<{ edit?: Suggestion } | null>(null);
  const [toast, setToast] = useState("");
  const listId = `feedback-list-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const deeplinkBoot = useRef(Boolean(readDeepLink().suggestionId || readDeepLink().boardStaff));
  const triedStaffFlip = useRef(false);
  const reportStaff = useRef(area?.onStaffAccess);
  useEffect(() => {
    reportStaff.current = area?.onStaffAccess;
  });

  useEffect(() => {
    if (!area) return;
    setBoard(area.staffBoard ? "staff" : "community");
  }, [area?.staffBoard]);

  const pull = useCallback(async () => {
    if (!ready) return;
    const r = await api.load(board, token);
    if (!r.ok) {
      setError(r.message);
      setList([]);
      if (board === "staff") {
        setBoard("community");
        area?.onSelect({ staffBoard: false });
      }
      return;
    }
    setError("");
    setList(r.data.suggestions);
    setViewer(r.data.viewer);
    if (api.boards) reportStaff.current?.(Boolean(r.data.viewer?.canAccessStaffBoard));
  }, [ready, token, board, api, area]);

  useEffect(() => {
    void pull();
  }, [pull]);

  useEffect(() => {
    const sync = () => {
      const d = readDeepLink();
      if (d.boardStaff) setBoard("staff");
      if (d.suggestionId) setOpenId(d.suggestionId);
    };
    sync();
    window.addEventListener("hashchange", sync);
    window.addEventListener("popstate", sync);
    return () => {
      window.removeEventListener("hashchange", sync);
      window.removeEventListener("popstate", sync);
    };
  }, []);

  useEffect(() => {
    const want = openId && /^[a-f0-9]{24}$/i.test(openId) ? `#vc-suggestion-${openId}` : "";
    const cur = location.hash || "";
    if (want) {
      if (cur.toLowerCase() !== want.toLowerCase()) {
        history.replaceState(history.state, "", `${location.pathname}${location.search}${want}`);
        window.dispatchEvent(new Event("vc:notif-page"));
      }
    } else if (/^#(?:vc-suggestion-)?[a-f0-9]{24}$/i.test(cur)) {
      history.replaceState(history.state, "", `${location.pathname}${location.search}`);
      window.dispatchEvent(new Event("vc:notif-page"));
    }
  }, [openId]);

  useLiveRefresh(pull, { intervalMs: 90_000, enabled: ready, boot: false, topics: api.liveTopics });

  const replace = useCallback((s: Suggestion) => setList((l) => (l ? l.map((x) => (x.id === s.id ? s : x)) : l)), []);
  const flash = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(""), 2600);
  };

  const vote = async (s: Suggestion, d: "up" | "down") => {
    if (!token) return login();
    const up = d === "up" ? !s.upvotedByViewer : false;
    const down = d === "down" ? !s.downvotedByViewer : false;
    replace({ ...s, upvotedByViewer: up, downvotedByViewer: down, upvoteCount: s.upvoteCount - +s.upvotedByViewer + +up, downvoteCount: s.downvoteCount - +s.downvotedByViewer + +down });
    const r = await api.vote(token, s.id, d);
    if (r.ok) replace(r.data);
    else {
      replace(s);
      flash(r.message);
    }
  };

  const shown = useMemo(() => {
    if (!list) return [];
    const f = list.filter((s) => {
      if (status !== "all" && s.status !== status) return false;
      if (kind !== "all" && s.kind !== kind) return false;
      /* Le segnalazioni bug restano visibili in ogni categoria, a chi può vederle. */
      if (s.kind !== "bug" && topic !== "all" && s.tag !== topic) return false;
      return true;
    });
    const score = (s: Suggestion) => s.upvoteCount - s.downvoteCount;
    return f.sort((a, b) =>
      sort === "votes" ? score(b) - score(a) || +new Date(b.createdAt) - +new Date(a.createdAt) : sort === "old" ? +new Date(a.createdAt) - +new Date(b.createdAt) : +new Date(b.createdAt) - +new Date(a.createdAt),
    );
  }, [list, status, kind, topic, sort]);

  /* Filtra sul tag dell’area/categoria corrente (anche in bacheca Staff). */
  useEffect(() => {
    if (!area) {
      setTopic("all");
      return;
    }
    if (!api.topics) {
      setTopic("all");
      return;
    }
    setTopic(topicFromScopeCategory(area.scope, area.category));
  }, [area?.scope, area?.category, area?.staffBoard, api.topics]);

  useEffect(() => {
    if (!deeplinkBoot.current || !openId || !list) return;
    if (!list.some((s) => s.id === openId)) return;
    setStatus("all");
    setKind("all");
    setTopic("all");
    deeplinkBoot.current = false;
  }, [openId, list]);

  useEffect(() => {
    if (!openId || !list || triedStaffFlip.current) return;
    if (list.some((s) => s.id === openId)) return;
    if (board !== "community" || !viewer?.canAccessStaffBoard) return;
    triedStaffFlip.current = true;
    setBoard("staff");
    setList(null);
    setPageNum(1);
    area?.onSelect({ staffBoard: true });
  }, [openId, list, board, viewer, area]);

  const counts = useMemo(() => {
    const c = { pending: 0, accepted: 0, rejected: 0 };
    for (const s of list ?? []) c[s.status]++;
    return c;
  }, [list]);

  const filtered = status !== "all" || kind !== "all" || topic !== "all";
  const { page: pageSafe, totalPages, slice } = pageSlice(shown, pageNum, PAGE_SIZE);
  const current = list?.find((s) => s.id === openId) ?? null;
  const canSeeStaff = Boolean((api.boards && viewer?.canAccessStaffBoard) || area?.staffAllowed);
  const categoryChips = feedbackCategoriesFor(kind === "all" ? undefined : kind);

  useEffect(() => {
    if (!openId || !shown.length) return;
    const idx = shown.findIndex((s) => s.id === openId);
    if (idx < 0) return;
    const want = Math.floor(idx / PAGE_SIZE) + 1;
    if (pageNum !== want) setPageNum(want);
  }, [openId, shown, pageNum]);

  const newNote = () => (token ? setComposer({}) : login());

  const pickScope = (s: FeedbackScope) => {
    if (area && s === area.scope) return;
    setList(null);
    setOpenId(null);
    setPageNum(1);
    area?.onSelect({ scope: s, category: "generale" });
  };

  const pickCategory = (c: FeedbackCategory) => {
    if (area && c === area.category) return;
    setList(null);
    setOpenId(null);
    setPageNum(1);
    area?.onSelect({ category: c });
  };

  const pickStaffBoard = (on: boolean) => {
    if (area && on === area.staffBoard) return;
    setList(null);
    setOpenId(null);
    setPageNum(1);
    area?.onSelect({ staffBoard: on });
  };

  return (
    <div className={className}>
      <Reveal>
        <div className="grid gap-3 md:grid-cols-[1.3fr_1fr]">
          <div className="flex gap-3 rounded-2xl bg-crema/[0.04] p-5 text-sm leading-relaxed text-crema/70 ring-1 ring-sand/10">
            <Info className="mt-0.5 size-4 shrink-0 text-caramel" />
            <p>
              <strong className="text-crema">Come funziona:</strong> premi «Nuovo feedback», scegli se è un’idea o un problema, spiegalo e, se aiuta, allega qualche foto. Le idee restano pubbliche. Le segnalazioni bug, di qualsiasi categoria, le vedono solo lo staff e chi le ha mandate.
            </p>
          </div>
          <div className="flex gap-3 rounded-2xl bg-caramel/10 p-5 text-sm leading-relaxed text-crema/75 ring-1 ring-caramel/25">
            <HeartHandshake className="mt-0.5 size-4 shrink-0 text-caramel" />
            <p>
              <strong className="text-crema">Linee guida:</strong> si discute con rispetto, anche quando non si è d’accordo, e non si fa pubblicità ad altri progetti.
            </p>
          </div>
        </div>
      </Reveal>

      <section className="scheme-dark mt-12 rounded-[2rem] bg-[#1b1d19] p-4 shadow-[inset_0_0_80px_rgba(0,0,0,0.6)] ring-8 ring-[#37225a] sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="font-script text-4xl text-crema/80">{title}</p>
            <p className="text-sm text-crema/45 lining-nums">
              {counts.pending} in valutazione · {counts.accepted} accettati · {counts.rejected} rifiutati
            </p>
          </div>
          <button
            type="button"
            onClick={newNote}
            className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-caramel to-ember px-5 py-2.5 font-semibold text-ink shadow-[0_12px_30px_-10px_rgba(226, 85, 255,0.7)] transition-[transform,filter,box-shadow] duration-200 ease-out hover:-translate-y-0.5 active:scale-[0.97]"
          >
            {token ? <PenLine className="size-4" /> : <LogIn className="size-4" />} {token ? t("feedback.newNote") : t("feedback.loginToWrite")}
          </button>
        </div>

        {area ? (
          <div className="mt-5 space-y-3">
            {canSeeStaff ? (
              <div className="inline-flex rounded-full bg-black/30 p-1 ring-1 ring-crema/10" role="tablist" aria-label="Bacheca">
                {(
                  [
                    { id: false, label: "Community", Icon: Users },
                    { id: true, label: "Staff", Icon: Shield },
                  ] as const
                ).map((b) => {
                  const on = area.staffBoard === b.id;
                  return (
                    <button
                      key={String(b.id)}
                      type="button"
                      role="tab"
                      aria-selected={on}
                      onClick={() => pickStaffBoard(b.id)}
                      className={cn(
                        "inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-sm font-semibold transition-colors",
                        on ? "bg-crema text-espresso" : "text-crema/60 hover:text-crema",
                      )}
                    >
                      <b.Icon className="size-3.5" />
                      {b.label}
                    </button>
                  );
                })}
              </div>
            ) : null}
            <div className="flex flex-wrap gap-2" role="tablist" aria-label="Area del feedback">
              {scopes.map((s) => {
                const on = area.scope === s.id;
                const Icon = SCOPE_ICONS[s.id];
                return (
                  <button
                    key={s.id}
                    type="button"
                    role="tab"
                    aria-selected={on}
                    onClick={() => pickScope(s.id)}
                    className={cn(
                      "inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-sm font-semibold ring-1 transition-colors",
                      on ? "bg-crema text-espresso ring-crema" : "text-crema/55 ring-sand/12 hover:text-crema",
                    )}
                  >
                    <Icon className="size-3.5" />
                    {s.label}
                  </button>
                );
              })}
            </div>
            {api.topics ? (
              <div className="flex flex-wrap gap-2" role="tablist" aria-label="Categoria">
                {categoryChips.map((c) => {
                  const on = area.category === c.id;
                  const Icon = CATEGORY_ICONS[c.id];
                  return (
                    <button
                      key={c.id}
                      type="button"
                      role="tab"
                      aria-selected={on}
                      onClick={() => pickCategory(c.id)}
                      className={cn(
                        "inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-sm font-semibold ring-1 transition-colors",
                        on ? "bg-crema/15 text-crema ring-sand/35" : "text-crema/55 ring-sand/12 hover:text-crema",
                      )}
                    >
                      <Icon className="size-3.5" />
                      {c.label}
                    </button>
                  );
                })}
              </div>
            ) : null}
          </div>
        ) : api.boards && viewer?.canAccessStaffBoard ? (
          <div className="mt-5 inline-flex rounded-full bg-black/30 p-1 ring-1 ring-crema/10">
            {(["community", "staff"] as Board[]).map((b) => {
              const on = board === b;
              return (
                <button
                  key={b}
                  type="button"
                  aria-pressed={on}
                  onClick={() => {
                    if (on) return;
                    setBoard(b);
                    setList(null);
                    setOpenId(null);
                    setPageNum(1);
                  }}
                  className={cn("inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-sm font-semibold transition-colors", on ? "bg-crema text-espresso" : "text-crema/60 hover:text-crema")}
                >
                  {b === "staff" ? <Shield className="size-4" /> : <Users className="size-4" />} {b === "staff" ? "Staff" : "Community"}
                </button>
              );
            })}
          </div>
        ) : null}

        <div className="mt-5 space-y-2.5">
          <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
            <Pill on={status === "all"} onClick={() => (setStatus("all"), setPageNum(1))}>
              Tutti
            </Pill>
            {(Object.keys(STATUS) as Status[]).map((s) => (
              <Pill key={s} on={status === s} onClick={() => (setStatus(s), setPageNum(1))}>
                {STATUS[s]}
              </Pill>
            ))}
            <span className="mx-1 w-px shrink-0 bg-crema/10" />
            {KINDS.map((k) => (
              <Pill key={k.id} on={kind === k.id} onClick={() => (setKind(kind === k.id ? "all" : k.id), setPageNum(1))}>
                {k.label}
              </Pill>
            ))}
          </div>
          <div className="flex items-center justify-end gap-2">
            <Select
              aria-label="Ordine"
              size="pill"
              value={sort}
              onChange={(v) => (setSort(v as Sort), setPageNum(1))}
              options={SORTS.map((s) => ({ value: s.id, label: s.label }))}
              className="min-w-[9.5rem] shrink-0 bg-crema/6 text-crema/80"
            />
          </div>
        </div>

        {error && <p className="mt-6 rounded-xl bg-[#a83a2c]/15 px-4 py-3 text-sm text-[#f0a493] light:text-[#a83a2c]">{error}</p>}

        <div id={listId} className="mt-8 scroll-mt-28">
          {list === null ? (
            <div className="columns-1 gap-6 sm:columns-2 lg:columns-3">
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <div key={i} className="mb-6 h-48 animate-pulse rounded-sm bg-crema/10" />
              ))}
            </div>
          ) : shown.length === 0 ? (
            <EmptyState
              icon={HeartHandshake}
              title={filtered ? t("feedback.emptyFilteredTitle") : t("feedback.emptyTitle")}
              text={filtered ? t("feedback.emptyFilteredText") : t("feedback.emptyText")}
              action={
                filtered ? (
                  <button type="button" onClick={() => (setStatus("all"), setKind("all"), setTopic("all"))} className="inline-flex items-center gap-2 rounded-full bg-crema/8 px-4 py-2 text-sm font-semibold ring-1 ring-sand/25">
                    <RotateCcw className="size-4" /> {t("feedback.resetFilters")}
                  </button>
                ) : undefined
              }
            />
          ) : (
            <>
              <div className="columns-1 gap-6 sm:columns-2 lg:columns-3">
                {slice.map((s, i) => (
                  <NoteCard key={s.id} s={s} i={i} onOpen={() => setOpenId(s.id)} onVote={(d) => vote(s, d)} />
                ))}
              </div>
              <Pagination page={pageSafe} totalPages={totalPages} onChange={setPageNum} scrollToId={listId} />
            </>
          )}
        </div>
      </section>

      <AnimatePresence>
        {current && (
          <FeedbackSheet
            key={current.id}
            s={current}
            token={token}
            viewer={viewer}
            onClose={() => setOpenId(null)}
            onLogin={login}
            onUpdate={replace}
            onRemoved={(id) => (setList((l) => l?.filter((x) => x.id !== id) ?? l), setOpenId(null))}
            onRestored={(item) => (setList((l) => (l ? [item, ...l.filter((x) => x.id !== item.id)] : [item])), setOpenId(item.id))}
            onEdit={() => setComposer({ edit: current })}
            onVote={(d) => vote(current, d)}
          />
        )}
      </AnimatePresence>
      <AnimatePresence>
        {composer && token && (
          <Composer
            token={token}
            board={board}
            editing={composer.edit}
            highStaff={highStaff}
            preferredScope={area?.scope}
            preferredCategory={area?.category}
            onClose={() => setComposer(null)}
            onSaved={(s, isNew) => {
              setComposer(null);
              if (isNew) setList((l) => [s, ...(l ?? [])]);
              else replace(s);
              flash(isNew ? (s.kind === "bug" ? "Segnalazione inviata. La vedete solo tu e lo staff." : "Suggerimento pubblicato.") : "Suggerimento aggiornato.");
            }}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {toast ? (
          <div className="pointer-events-none fixed inset-x-0 bottom-6 z-[80] flex justify-center px-4">
            <p className="rounded-full bg-ink px-4 py-2 text-sm font-semibold text-paper shadow-lg">{toast}</p>
          </div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

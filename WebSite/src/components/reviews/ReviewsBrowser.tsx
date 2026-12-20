"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, LayoutGroup, motion } from "motion/react";
import { ArrowUpRight, Bot, Loader2, MessageCircle, Network, Pickaxe, Store, Users, type LucideIcon } from "lucide-react";
import {
  loadReviews,
  networkKindsFor,
  reviewTabsFor,
  type ReviewKind,
  type ReviewsData,
  type StaffScope,
} from "@/lib/reviews";
import { NETWORK_BOT_MC_PUBLIC, networkBotMcUnlocked } from "@/lib/site";
import { useAuth } from "@/lib/auth";
import { loadStaffAccess } from "@/lib/staff";
import { cn } from "@/lib/cn";
import { readDeepLink } from "@/lib/deeplink";
import { Pagination, pageSlice } from "@/components/ui/Pagination";
import { EmptyState } from "@/components/ui/EmptyState";
import { useLiveRefresh } from "@/lib/use-live-refresh";
import { Composer } from "./Composer";
import { ReviewCard } from "./ReviewCard";
import { Stars } from "./Stars";

const PAGE_SIZE = 12;

const KIND_ICONS: Record<ReviewKind, LucideIcon> = {
  server: Store,
  staff: Users,
  bot: Bot,
  minecraft: Pickaxe,
};

const STAFF_SCOPES: { id: StaffScope; label: string; Icon: LucideIcon }[] = [
  { id: "discord", label: "Discord", Icon: MessageCircle },
  { id: "minecraft", label: "Minecraft", Icon: Pickaxe },
];

type Sort = "recent" | "liked" | "high" | "low";
const SORTS: { id: Sort; label: string }[] = [
  { id: "recent", label: "Più recenti" },
  { id: "liked", label: "Più apprezzate" },
  { id: "high", label: "Voto più alto" },
  { id: "low", label: "Voto più basso" },
];

type TabId = "network" | "staff";

function tabForKind(k: ReviewKind): TabId {
  return k === "staff" ? "staff" : "network";
}

/**
 * Recensioni con media, distribuzione, composer ed elenco.
 * Tab: Network (Server/Bot/Minecraft) | Lo staff.
 */
export function ReviewsBrowser({
  initial,
  lockedKind,
  className = "mx-auto max-w-5xl px-6 pb-16",
}: {
  initial: ReviewsData | null;
  /** Dashboard bot: solo quella voce, senza tab Network/Staff. */
  lockedKind?: ReviewKind;
  /** @deprecated usa lockedKind */
  kinds?: { id: ReviewKind }[];
  className?: string;
}) {
  const { ready, token, login } = useAuth();
  const fixedKind = lockedKind || undefined;
  const [highStaff, setHighStaff] = useState(false);
  const [kind, setKind] = useState<ReviewKind>(fixedKind || "server");
  const [tab, setTab] = useState<TabId>(fixedKind === "staff" ? "staff" : "network");
  const [staffScope, setStaffScope] = useState<StaffScope>("discord");
  const [data, setData] = useState<ReviewsData | null>(initial);
  const [loading, setLoading] = useState(false);
  const [sort, setSort] = useState<Sort>("recent");
  const [pageNum, setPageNum] = useState(1);
  const [round, setRound] = useState(0);
  const networkOpen = networkBotMcUnlocked(highStaff);
  const networkKinds = useMemo(() => networkKindsFor(highStaff), [highStaff]);
  const reviewTabs = useMemo(() => reviewTabsFor(highStaff), [highStaff]);
  /* Staff Minecraft solo quando MC è pubblico (niente preview HS su questa lane). */
  const staffScopes = useMemo(
    () => STAFF_SCOPES.filter((s) => s.id === "discord" || NETWORK_BOT_MC_PUBLIC),
    [],
  );

  const reload = useCallback(() => setRound((n) => n + 1), []);

  useEffect(() => {
    if (!token) {
      setHighStaff(false);
      return;
    }
    let alive = true;
    loadStaffAccess(token).then((r) => {
      if (!alive) return;
      setHighStaff(Boolean(r.ok && (r.data.isHighStaff || r.data.canManage)));
    });
    return () => {
      alive = false;
    };
  }, [token]);

  useLiveRefresh(reload, { intervalMs: 90_000, enabled: ready, boot: false, topics: ["reviews"] });

  const [focusId, setFocusId] = useState(() => readDeepLink().reviewId || "");
  useEffect(() => {
    const read = () => {
      const d = readDeepLink();
      if (d.boardStaff) {
        setData(null);
        setTab("staff");
        setKind("staff");
      }
      const hash = (typeof location !== "undefined" ? location.hash : "").replace(/^#/, "").toLowerCase();
      if (hash === "bot" || hash.startsWith("bot")) {
        setData(null);
        setTab("network");
        setKind(networkOpen ? "bot" : "server");
      } else if (hash === "minecraft" || hash.startsWith("minecraft")) {
        setData(null);
        setTab("network");
        setKind(networkOpen ? "minecraft" : "server");
      } else if (hash === "server") {
        setData(null);
        setTab("network");
        setKind("server");
      }
      if (d.reviewId) setFocusId(d.reviewId);
    };
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, [networkOpen]);

  useEffect(() => {
    if (fixedKind) return;
    if ((kind === "bot" || kind === "minecraft") && !networkOpen) {
      setKind("server");
      setTab("network");
    }
  }, [kind, networkOpen, fixedKind]);

  const listRef = useRef<HTMLDivElement>(null);
  const [holdHeight, setHoldHeight] = useState(0);
  const loadedKind = useRef<ReviewKind | null>(null);
  const acceptEmpty = useRef(false);
  useEffect(() => {
    if (!ready) return;
    let alive = true;
    setHoldHeight(listRef.current?.offsetHeight || 0);
    setLoading(true);
    loadReviews(kind, token).then((d) => {
      if (!alive) return;
      if (d) {
        setData((prev) => {
          const sameKind = loadedKind.current === kind;
          if (sameKind && prev?.reviews?.length && !d.reviews?.length && !acceptEmpty.current) return prev;
          return d;
        });
        acceptEmpty.current = false;
        loadedKind.current = kind;
      }
      setLoading(false);
      requestAnimationFrame(() => alive && setHoldHeight(0));
    });
    return () => {
      alive = false;
    };
  }, [kind, token, ready, round]);

  useEffect(() => {
    if (!NETWORK_BOT_MC_PUBLIC && staffScope === "minecraft") setStaffScope("discord");
  }, [staffScope]);

  const viewerId = String(data?.viewer?.id || "").trim();
  const reviews = useMemo(() => {
    const list = data?.reviews ?? [];
    if (kind !== "staff") return list;
    const ids = new Set((data?.staffers ?? []).map((s) => String(s.id || "").trim()).filter(Boolean));
    if (viewerId) ids.add(viewerId);
    return list.filter((r) => {
      if (ids.size && !ids.has(String(r.staffUserId || "").trim())) return false;
      return ((r.staffScope || "discord") as StaffScope) === staffScope;
    });
  }, [data?.reviews, data?.staffers, viewerId, kind, staffScope]);
  const sorted = useMemo(() => {
    const list = [...reviews];
    if (sort === "liked") list.sort((a, b) => b.likeCount - a.likeCount);
    else if (sort === "high") list.sort((a, b) => b.rating - a.rating);
    else if (sort === "low") list.sort((a, b) => a.rating - b.rating);
    return list;
  }, [reviews, sort]);

  const avg = reviews.length ? reviews.reduce((s, r) => s + r.rating, 0) / reviews.length : 0;
  const dist = [5, 4, 3, 2, 1].map((n) => ({ n, count: reviews.filter((r) => r.rating === n).length }));
  const viewer = data?.viewer ?? null;
  const { page: pageSafe, totalPages, slice } = pageSlice(sorted, pageNum, PAGE_SIZE);
  useEffect(() => {
    if (!focusId) return;
    const idx = sorted.findIndex((r) => r.id === focusId);
    if (idx < 0) return;
    setPageNum(Math.floor(idx / PAGE_SIZE) + 1);
    setFocusId("");
  }, [focusId, sorted]);

  const selectTab = (next: TabId) => {
    if (next === tab) return;
    setData(null);
    setTab(next);
    setKind(next === "staff" ? "staff" : "server");
    setPageNum(1);
  };

  const selectNetworkKind = (k: ReviewKind) => {
    if (k === kind) return;
    setData(null);
    setTab("network");
    setKind(k);
    setPageNum(1);
  };

  return (
    <div className={className}>
      {!fixedKind ? (
      <>
      <LayoutGroup id="review-tabs">
        <div className="grid gap-2 sm:grid-cols-2" role="tablist" aria-label="Tipo di recensioni">
          {reviewTabs.map((t) => {
            const active = tab === t.id;
            const Icon = t.id === "staff" ? Users : Network;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => selectTab(t.id)}
                className={cn("relative isolate flex items-center gap-3 rounded-2xl p-4 text-left transition-colors", active ? "text-espresso" : "text-crema/70 hover:text-crema")}
              >
                {active && (
                  <motion.span layoutId="review-tab" className="absolute inset-0 -z-10 rounded-2xl bg-gradient-to-br from-crema to-sand" transition={{ type: "spring", stiffness: 380, damping: 32 }} />
                )}
                {!active && <span className="absolute inset-0 -z-10 rounded-2xl bg-gradient-to-b from-caramel/[0.08] via-roast/80 to-roast ring-1 ring-sand/12" />}
                <Icon className="size-5 shrink-0" />
                <span>
                  <span className="block font-semibold">{t.label}</span>
                  <span className={cn("block text-xs", active ? "text-espresso/60" : "text-crema/45")}>{t.hint}</span>
                </span>
              </button>
            );
          })}
        </div>
      </LayoutGroup>

      {tab === "network" && networkKinds.length > 1 ? (
        <div className="mt-4 flex flex-wrap gap-2" role="tablist" aria-label="Dove lasciare la recensione">
          {networkKinds.map((k) => {
            const active = kind === k.id && tabForKind(kind) === "network";
            const Icon = KIND_ICONS[k.id];
            return (
              <button
                key={k.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => selectNetworkKind(k.id)}
                className={cn(
                  "inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-sm font-semibold ring-1 transition-colors",
                  active ? "bg-crema/15 text-crema ring-sand/35" : "text-crema/55 ring-sand/12 hover:text-crema",
                )}
              >
                <Icon className="size-3.5" />
                {k.label}
              </button>
            );
          })}
        </div>
      ) : null}

      {tab === "staff" && staffScopes.length > 1 ? (
        <div className="mt-4 flex flex-wrap gap-2" role="tablist" aria-label="Staff Discord o Minecraft">
          {staffScopes.map((s) => {
            const active = staffScope === s.id;
            return (
              <button
                key={s.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  if (active) return;
                  setStaffScope(s.id);
                  setPageNum(1);
                }}
                className={cn(
                  "inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-sm font-semibold ring-1 transition-colors",
                  active ? "bg-crema/15 text-crema ring-sand/35" : "text-crema/55 ring-sand/12 hover:text-crema",
                )}
              >
                <s.Icon className="size-3.5" />
                {s.label}
              </button>
            );
          })}
        </div>
      ) : null}
      </>
      ) : null}

      <div className={cn("grid gap-4 lg:grid-cols-[18rem_1fr]", !fixedKind && "mt-8")}>
        <div className="rounded-3xl bg-gradient-to-b from-caramel/[0.1] via-roast/85 to-roast p-6 ring-1 ring-sand/12">
          <AnimatePresence mode="wait">
            <motion.div key={`${kind}-${staffScope}-${reviews.length}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              <p className="font-display text-6xl font-semibold lining-nums">{reviews.length ? avg.toFixed(1).replace(".", ",") : "—"}</p>
              <Stars value={avg} size="size-5" className="mt-2" />
              <p className="mt-2 text-sm text-crema/50">
                {reviews.length} {reviews.length === 1 ? "recensione" : "recensioni"}
              </p>
              <div className="mt-5 space-y-1.5">
                {dist.map((d) => (
                  <div key={d.n} className="flex items-center gap-2 text-xs text-crema/50">
                    <span className="w-3 tabular-nums">{d.n}</span>
                    <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-crema/8">
                      <motion.span
                        className="block h-full rounded-full bg-ember"
                        initial={{ width: 0 }}
                        animate={{ width: `${reviews.length ? (d.count / reviews.length) * 100 : 0}%` }}
                        transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
                      />
                    </span>
                    <span className="w-6 text-right tabular-nums">{d.count}</span>
                  </div>
                ))}
              </div>
              {data?.externalUrl && kind === "server" && (
                <a href={data.externalUrl} target="_blank" rel="noopener" className="mt-5 inline-flex items-center gap-1 text-xs text-caramel hover:underline">
                  Recensiscici anche su Disboard <ArrowUpRight className="size-3.5" />
                </a>
              )}
            </motion.div>
          </AnimatePresence>
        </div>
        <Composer
          key={`${kind}-${staffScope}`}
          kind={kind}
          token={token}
          viewer={viewer}
          staffers={data?.staffers ?? []}
          preferredStaffScope={kind === "staff" ? staffScope : undefined}
          staffScopeOptions={kind === "staff" ? staffScopes.map((s) => s.id) : undefined}
          onStaffScopeChange={
            kind === "staff" && staffScopes.length > 1
              ? (scope) => {
                  setStaffScope(scope);
                  setPageNum(1);
                }
              : undefined
          }
          onLogin={login}
          onSaved={() => {
            acceptEmpty.current = true;
            reload();
          }}
        />
      </div>

      <div className="mt-10 flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-3xl font-semibold">Dalle recensioni</h2>
        <div className="flex flex-wrap gap-1.5">
          {SORTS.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => {
                setSort(s.id);
                setPageNum(1);
              }}
              className={cn("rounded-full px-3 py-1.5 text-xs font-medium ring-1 transition-colors", sort === s.id ? "bg-crema/12 text-crema ring-sand/30" : "text-crema/55 ring-sand/12 hover:text-crema")}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>

      <div
        id="reviews-list"
        ref={listRef}
        className="relative mt-5 scroll-mt-28"
        style={holdHeight ? { minHeight: holdHeight } : undefined}
      >
        {loading && (
          <div className="absolute inset-x-0 top-0 z-10 flex justify-center">
            <Loader2 className="size-5 animate-spin text-crema/50" />
          </div>
        )}
        {sorted.length === 0 && loading ? (
          <div className="columns-1 gap-4 md:columns-2 [&>*]:mb-4 [&>*]:break-inside-avoid" aria-busy aria-label="Caricamento recensioni">
            {Array.from({ length: 4 }, (_, i) => (
              <div key={i} className="rounded-3xl bg-roast/70 p-6 ring-1 ring-sand/10">
                <div className="flex items-center gap-3">
                  <span className="animate-pulse size-10 rounded-full bg-crema/[0.08]" />
                  <span className="flex-1 space-y-1.5">
                    <span className="animate-pulse block h-3.5 w-1/3 rounded bg-crema/[0.08]" />
                    <span className="animate-pulse block h-3 w-1/4 rounded bg-crema/[0.05]" />
                  </span>
                </div>
                <span className="animate-pulse mt-5 block h-3 rounded bg-crema/[0.06]" />
                <span className="animate-pulse mt-2 block h-3 w-5/6 rounded bg-crema/[0.06]" />
                <span className="animate-pulse mt-2 block h-3 w-2/3 rounded bg-crema/[0.06]" />
              </div>
            ))}
          </div>
        ) : sorted.length === 0 && !loading ? (
          <EmptyState icon={Store} title="Ancora nessuna recensione" text="Scrivi la prima recensione per questo tipo." />
        ) : (
          <div className={cn("columns-1 gap-4 transition-opacity md:columns-2 [&>*]:mb-4 [&>*]:break-inside-avoid", loading && "opacity-50")}>
            {slice.map((r, i) => (
              <ReviewCard
                key={r.id}
                r={r}
                i={i}
                token={token}
                viewerId={viewer?.id}
                canReply={!!viewer && (kind === "staff" ? viewer.id === r.staffUserId : viewer.canReplyAsServer)}
                onChanged={reload}
              />
            ))}
          </div>
        )}
      </div>
      <Pagination page={pageSafe} totalPages={totalPages} onChange={setPageNum} scrollToId="reviews-list" />
    </div>
  );
}

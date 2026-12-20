"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Loader2, Search, ShieldAlert } from "lucide-react";
import { AuthGateCard } from "@/components/AuthGateCard";
import { useAuth } from "@/lib/auth";
import { loadStaffAccess } from "@/lib/staff";
import {
  SANCTION_TABS,
  formatExpiry,
  formatSanctionDate,
  kindLabel,
  loadMcSanctions,
  mcHeadUrl,
  type SanctionCounts,
  type SanctionItem,
  type SanctionKind,
} from "@/lib/mcSanctions";
import { pressStart2p, silkscreen, vt323 } from "@/lib/fonts";
import { retainMcPage } from "@/lib/mc-page-active";
import { page } from "@/lib/site";
import { cn } from "@/lib/cn";

const EMPTY_COUNTS: SanctionCounts = { all: 0, ban: 0, mute: 0, kick: 0, warn: 0 };

const stoneBg =
  "repeating-linear-gradient(0deg, rgba(255,255,255,0.03) 0 8px, transparent 8px 16px), repeating-linear-gradient(90deg, rgba(0,0,0,0.12) 0 8px, transparent 8px 16px), linear-gradient(180deg, #3a3a3a 0%, #2a2a2a 40%, #1c1c1c 100%)";

const mcInset =
  "inset 2px 2px 0 rgba(255,255,255,0.12), inset -2px -2px 0 rgba(0,0,0,0.45)";

const mcFonts = `${pressStart2p.variable} ${vt323.variable} ${silkscreen.variable}`;

function parseKind(raw: string | null): SanctionKind {
  const t = String(raw || "all").trim().toLowerCase();
  if (t === "ban" || t === "mute" || t === "kick" || t === "warn") return t;
  return "all";
}

function StonePanel({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div
      className={cn("overflow-hidden border-4 border-[#1a1a1a]", className)}
      style={{
        background: stoneBg,
        boxShadow: "inset 3px 3px 0 rgba(255,255,255,0.08), inset -3px -3px 0 rgba(0,0,0,0.5)",
      }}
    >
      {children}
    </div>
  );
}

function PlayerCell({ name, uuid }: { name: string; uuid: string }) {
  const src = mcHeadUrl(name.includes("-") || name.length > 16 ? uuid || name : name, 36);
  return (
    <span className="inline-flex min-w-0 items-center gap-2.5">
      <img
        src={src}
        alt=""
        width={36}
        height={36}
        className="size-9 shrink-0 bg-[#1a1a1a] ring-2 ring-[#1a1a1a]"
        style={{ imageRendering: "pixelated" }}
        loading="lazy"
        decoding="async"
      />
      <span className="mc-ui min-w-0 truncate text-lg text-[#e8f0ff]">{name || "—"}</span>
    </span>
  );
}

function StaffCell({ name }: { name: string }) {
  const isConsole = !name || /^console$/i.test(name);
  const src = isConsole ? mcHeadUrl("Steve", 28) : mcHeadUrl(name, 28);
  return (
    <span className="inline-flex min-w-0 items-center gap-2">
      <img
        src={src}
        alt=""
        width={28}
        height={28}
        className="size-7 shrink-0 bg-[#1a1a1a] ring-2 ring-[#1a1a1a]"
        style={{ imageRendering: "pixelated" }}
        loading="lazy"
        decoding="async"
      />
      <span className="mc-ui min-w-0 truncate text-base text-[#c8e8ff]/90">{isConsole ? "Console" : name}</span>
    </span>
  );
}

function kindBadgeClass(k: SanctionKind) {
  if (k === "ban") return "bg-[var(--mc-redstone)]/20 text-[var(--mc-redstone)]";
  if (k === "mute") return "bg-[var(--mc-lapis)]/25 text-[#8ab4ff]";
  if (k === "kick") return "bg-[var(--mc-gold)]/20 text-[var(--mc-gold)]";
  if (k === "warn") return "bg-[var(--mc-grass)]/25 text-[var(--mc-grass)]";
  return "bg-white/10 text-[#c8e8ff]";
}

function McSkyBg() {
  return (
    <div className="pointer-events-none absolute inset-0 -z-10">
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(70% 55% at 50% 22%, rgba(98,196,58,0.28), transparent 58%), radial-gradient(50% 40% at 80% 70%, rgba(85,255,255,0.14), transparent 55%), radial-gradient(45% 35% at 15% 75%, rgba(255,216,61,0.12), transparent 50%), linear-gradient(180deg, #1a3a6e 0%, #1a3d18 38%, #2a180c 72%, #12081a 100%)",
        }}
      />
      <div
        className="absolute inset-0 opacity-[0.22]"
        style={{
          backgroundImage:
            "linear-gradient(rgba(255,255,255,0.06) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.06) 1px, transparent 1px)",
          backgroundSize: "32px 32px",
        }}
        aria-hidden
      />
      <div className="absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-espresso to-transparent" aria-hidden />
    </div>
  );
}

function SanzioniBoardInner() {
  const { ready, token } = useAuth();
  const router = useRouter();
  const sp = useSearchParams();
  const kind = parseKind(sp.get("t") || sp.get("kind"));
  const qParam = String(sp.get("q") || "").trim();

  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [query, setQuery] = useState(qParam);
  const [pageNum, setPageNum] = useState(1);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [items, setItems] = useState<SanctionItem[]>([]);
  const [counts, setCounts] = useState<SanctionCounts>(EMPTY_COUNTS);
  const [total, setTotal] = useState(0);
  const pageSize = 40;

  useEffect(() => retainMcPage(), []);

  useEffect(() => {
    setQuery(qParam);
  }, [qParam]);

  useEffect(() => {
    if (!ready) return;
    let alive = true;
    void (async () => {
      if (!token) {
        if (alive) setAllowed(false);
        return;
      }
      const r = await loadStaffAccess(token);
      if (!alive) return;
      setAllowed(Boolean(r.ok && r.data.isHighStaff));
    })();
    return () => {
      alive = false;
    };
  }, [ready, token]);

  const replaceQuery = useCallback(
    (mutate: (next: URLSearchParams) => void) => {
      const next = new URLSearchParams(sp.toString());
      mutate(next);
      const qs = next.toString();
      router.replace(page(qs ? `/sanzioni/?${qs}` : "/sanzioni/"), { scroll: false });
    },
    [router, sp],
  );

  /* Ricerca live: mentre digiti → busy subito, poi debounce sulla query URL. */
  useEffect(() => {
    const t = query.trim();
    if (t === qParam) return;
    setBusy(true);
    setErr("");
    const id = window.setTimeout(() => {
      replaceQuery((next) => {
        if (t) next.set("q", t);
        else next.delete("q");
      });
      setPageNum(1);
    }, 280);
    return () => window.clearTimeout(id);
  }, [query, qParam, replaceQuery]);

  const load = useCallback(async () => {
    if (!token || !allowed) return;
    setBusy(true);
    setErr("");
    const r = await loadMcSanctions(token, { kind, q: qParam, page: pageNum, pageSize });
    setBusy(false);
    if (!r.ok) {
      setItems([]);
      setErr(r.message);
      return;
    }
    setItems(r.data.items || []);
    setCounts(r.data.counts || EMPTY_COUNTS);
    setTotal(Number(r.data.total) || 0);
  }, [token, allowed, kind, qParam, pageNum]);

  useEffect(() => {
    void load();
  }, [load]);

  const setTab = (id: SanctionKind) => {
    setBusy(true);
    setErr("");
    replaceQuery((next) => {
      if (id === "all") next.delete("t");
      else next.set("t", id);
      next.delete("kind");
    });
    setPageNum(1);
  };

  const submitSearch = (e?: React.FormEvent) => {
    e?.preventDefault();
    const t = query.trim();
    if (t === qParam) {
      void load();
      return;
    }
    setBusy(true);
    setErr("");
    replaceQuery((next) => {
      if (t) next.set("q", t);
      else next.delete("q");
    });
    setPageNum(1);
  };

  const title = useMemo(() => {
    if (kind === "all") return "TUTTE";
    return kindLabel(kind).toUpperCase();
  }, [kind]);

  const pages = Math.max(1, Math.ceil(total / pageSize));
  const colSpan = kind === "all" ? 6 : 5;

  if (!ready || allowed === null) {
    return (
      <div className={`mc-store relative isolate flex min-h-[50vh] items-center justify-center ${mcFonts}`}>
        <McSkyBg />
        <Loader2 className="size-8 animate-spin text-[var(--mc-gold)]" />
      </div>
    );
  }

  if (!token) {
    return (
      <div className={`mc-store relative isolate ${mcFonts}`}>
        <McSkyBg />
        <div className="mx-auto max-w-xl px-4 py-24">
          <StonePanel className="p-6 sm:p-8">
            <AuthGateCard title="Accedi per continuare" text="Accedi con Discord per aprire il pannello sanzioni." />
          </StonePanel>
        </div>
      </div>
    );
  }

  if (!allowed) {
    return (
      <div className={`mc-store relative isolate ${mcFonts}`}>
        <McSkyBg />
        <div className="mx-auto max-w-xl px-4 py-24 text-center">
          <StonePanel className="p-8">
            <ShieldAlert className="mx-auto size-10 text-[var(--mc-gold)]" />
            <p className="mc-title mt-4 text-sm text-[var(--mc-gold)]">Solo high staff</p>
            <p className="mc-ui mt-3 text-lg text-[#b8ffe0]">Il pannello sanzioni Minecraft è in preview per l’high staff.</p>
          </StonePanel>
        </div>
      </div>
    );
  }

  return (
    <div className={`mc-store relative isolate text-[#e8f0ff] ${mcFonts}`}>
      <McSkyBg />

      <section className="relative flex min-h-[36svh] flex-col items-center justify-center overflow-hidden px-4 pb-8 pt-24 sm:min-h-[40svh] sm:px-6 sm:pb-10 sm:pt-28">
        <div className="mx-auto flex w-full max-w-3xl flex-col items-center text-center">
          <img
            src="/images/logo-mc-v4.png"
            alt="Vinili"
            width={326}
            height={147}
            className="h-auto w-full max-w-[min(88vw,18rem)] object-contain drop-shadow-[0_0_28px_rgba(98,196,58,0.35)]"
            style={{ imageRendering: "pixelated" }}
            decoding="async"
          />
          <h1 className="mc-title mt-7 text-[clamp(0.9rem,2.6vw,1.35rem)] text-[var(--mc-gold)]">Pannello sanzioni</h1>
          <p className="mc-ui mt-3 max-w-xl text-xl text-[#b8ffe0] sm:text-2xl">
            LiteBans · ban, mute, kick e warn del server Minecraft
          </p>
        </div>
      </section>

      <div className="mx-auto max-w-6xl space-y-6 px-4 pb-28 sm:px-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div
            role="tablist"
            aria-label="Tipo sanzione"
            className="inline-flex flex-wrap border-4 border-[#1a1a1a] bg-black/40 p-1"
            style={{ boxShadow: mcInset }}
          >
            {SANCTION_TABS.map((tab) => {
              const active = kind === tab.id;
              const n = counts[tab.id] || 0;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setTab(tab.id)}
                  className={cn(
                    "mc-label inline-flex items-center gap-2 border-2 border-[#1a1a1a] px-3 py-2.5 text-[0.58rem] transition sm:px-4",
                    active
                      ? "mc-btn-grass shadow-[inset_2px_2px_0_rgba(255,255,255,0.25),inset_-2px_-2px_0_rgba(0,0,0,0.25)]"
                      : "bg-[#2b2b2b] text-[#c8e8ff] hover:brightness-110",
                  )}
                >
                  {tab.label}
                  <span className={cn("tabular-nums", active ? "text-[#0a1a08]/85" : "text-[var(--mc-gold)]")}>
                    {n.toLocaleString("it-IT")}
                  </span>
                </button>
              );
            })}
          </div>

          <form onSubmit={submitSearch} className="flex w-full max-w-md items-stretch gap-0 lg:w-auto">
            <input
              type="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setBusy(true);
                setErr("");
              }}
              placeholder="Nome giocatore o UUID"
              autoComplete="off"
              spellCheck={false}
              className="mc-ui min-w-0 flex-1 border-4 border-r-0 border-[#1a1a1a] bg-[#1a1a1a]/85 px-3 py-2.5 text-lg text-[#e8f0ff] outline-none placeholder:text-[#c8e8ff]/35 focus:border-[var(--mc-gold)]"
              style={{ boxShadow: "inset 2px 2px 0 rgba(0,0,0,0.55)" }}
            />
            <button
              type="submit"
              disabled={busy}
              className="mc-btn-diamond inline-flex items-center justify-center border-4 border-[#1a1a1a] px-3.5 transition hover:brightness-110 disabled:opacity-80"
              aria-label={busy ? "Cerco…" : "Cerca"}
              aria-busy={busy}
            >
              {busy ? <Loader2 className="size-4 animate-spin" /> : <Search className="size-4" />}
            </button>
          </form>
        </div>

        <div className="text-center sm:text-left">
          <p className="mc-label text-[0.58rem] text-[var(--mc-gold)]">Vista corrente</p>
          <h2 className="mc-title mt-2 text-[clamp(1.1rem,3vw,1.75rem)] text-[#e8f0ff]">{title}</h2>
          {busy ? (
            <p className="mc-ui mt-2 inline-flex items-center gap-2 text-lg text-[var(--mc-gold)]" aria-live="polite">
              <Loader2 className="size-4 animate-spin" />
              Cerco…
              {query.trim() ? <span className="text-[#b8ffe0]">“{query.trim()}”</span> : null}
            </p>
          ) : null}
        </div>

        <StonePanel className="relative">
          {busy ? (
            <div
              className="absolute inset-0 z-10 flex items-center justify-center bg-black/55 backdrop-blur-[1px]"
              aria-busy="true"
              aria-live="polite"
            >
              <div className="flex flex-col items-center gap-3 border-4 border-[#1a1a1a] bg-[#1c1c1c] px-6 py-5 shadow-[4px_4px_0_rgba(0,0,0,0.55)]">
                <Loader2 className="size-7 animate-spin text-[var(--mc-gold)]" />
                <p className="mc-label text-[0.62rem] text-[var(--mc-gold)]">Cerco nel LiteBans…</p>
                {query.trim() ? (
                  <p className="mc-ui max-w-xs truncate text-center text-lg text-[#b8ffe0]">{query.trim()}</p>
                ) : null}
              </div>
            </div>
          ) : null}
          <div className={cn("overflow-x-auto", busy && "pointer-events-none opacity-40")}>
            <table className="min-w-full text-left">
              <thead>
                <tr className="border-b-4 border-[#1a1a1a] bg-black/35">
                  {kind === "all" ? (
                    <th className="mc-label px-4 py-3 text-[0.55rem] text-[var(--mc-gold)]">Tipo</th>
                  ) : null}
                  <th className="mc-label px-4 py-3 text-[0.55rem] text-[var(--mc-gold)]">Giocatore</th>
                  <th className="mc-label px-4 py-3 text-[0.55rem] text-[var(--mc-gold)]">
                    {kind === "mute" ? "Mutato da" : kind === "kick" ? "Kickato da" : kind === "warn" ? "Warn da" : "Bannato da"}
                  </th>
                  <th className="mc-label px-4 py-3 text-[0.55rem] text-[var(--mc-gold)]">Motivazione</th>
                  <th className="mc-label px-4 py-3 text-[0.55rem] text-[var(--mc-gold)]">Data</th>
                  <th className="mc-label px-4 py-3 text-[0.55rem] text-[var(--mc-gold)]">Scadenza</th>
                </tr>
              </thead>
              <tbody>
                {!busy && err ? (
                  <tr>
                    <td colSpan={colSpan} className="mc-ui px-4 py-12 text-center text-lg text-[var(--mc-redstone)]">
                      {err}
                    </td>
                  </tr>
                ) : null}
                {!busy && !err && !items.length ? (
                  <tr>
                    <td colSpan={colSpan} className="mc-ui px-4 py-12 text-center text-lg text-[#c8e8ff]/55">
                      Nessuna sanzione trovata.
                      {counts.all === 0 ? " (database LiteBans vuoto o non collegato)" : null}
                    </td>
                  </tr>
                ) : null}
                {busy && !items.length ? (
                  <tr>
                    <td colSpan={colSpan} className="h-48" aria-hidden />
                  </tr>
                ) : null}
                {items.map((it) => (
                  <tr
                    key={`${it.kind}-${it.id}-${it.time}`}
                    className="border-b border-[#1a1a1a]/80 last:border-0 hover:bg-black/25"
                  >
                    {kind === "all" ? (
                      <td className="px-4 py-3.5">
                        <span
                          className={cn(
                            "mc-label inline-block border-2 border-[#1a1a1a] px-2 py-1 text-[0.55rem]",
                            kindBadgeClass(it.kind),
                          )}
                        >
                          {kindLabel(it.kind)}
                        </span>
                      </td>
                    ) : null}
                    <td className="px-4 py-3.5">
                      <PlayerCell name={it.playerName} uuid={it.uuid} />
                    </td>
                    <td className="px-4 py-3.5">
                      <StaffCell name={it.staffName} />
                    </td>
                    <td className="mc-ui max-w-[28rem] px-4 py-3.5 text-base text-[#c8e8ff]/80">{it.reason}</td>
                    <td className="mc-ui whitespace-nowrap px-4 py-3.5 text-base text-[#c8e8ff]/55">
                      {formatSanctionDate(it.time)}
                    </td>
                    <td className="mc-ui whitespace-nowrap px-4 py-3.5 text-base text-[#c8e8ff]/55">{formatExpiry(it)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {pages > 1 ? (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t-4 border-[#1a1a1a] bg-black/30 px-4 py-3">
              <span className="mc-ui text-base text-[#c8e8ff]/60">
                Pagina {pageNum} / {pages} · {total.toLocaleString("it-IT")} risultati
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={pageNum <= 1 || busy}
                  onClick={() => {
                    setBusy(true);
                    setPageNum((p) => Math.max(1, p - 1));
                  }}
                  className="mc-label border-2 border-[#1a1a1a] bg-[#2b2b2b] px-3 py-2 text-[0.55rem] text-[#c8e8ff] disabled:opacity-40"
                >
                  Precedente
                </button>
                <button
                  type="button"
                  disabled={pageNum >= pages || busy}
                  onClick={() => {
                    setBusy(true);
                    setPageNum((p) => Math.min(pages, p + 1));
                  }}
                  className="mc-label border-2 border-[#1a1a1a] bg-[#2b2b2b] px-3 py-2 text-[0.55rem] text-[#c8e8ff] disabled:opacity-40"
                >
                  Successiva
                </button>
              </div>
            </div>
          ) : null}
        </StonePanel>
      </div>
    </div>
  );
}

export function SanzioniBoard() {
  return (
    <Suspense
      fallback={
        <div className={`mc-store relative isolate flex min-h-[50vh] items-center justify-center ${mcFonts}`}>
          <Loader2 className="size-8 animate-spin text-[var(--mc-gold)]" />
        </div>
      }
    >
      {/* Gate high staff è dentro Inner (stesso pannello “Solo high staff”). */}
      <SanzioniBoardInner />
    </Suspense>
  );
}

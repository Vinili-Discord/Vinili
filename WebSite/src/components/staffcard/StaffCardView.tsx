"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Coins,
  Gavel,
  Handshake,
  Loader2,
  Search,
  Settings2,
  ShieldAlert,
  ShoppingBag,
  ThumbsDown,
  ThumbsUp,
  TriangleAlert,
  Users,
  PauseCircle,
  Sprout,
  Trophy,
} from "lucide-react";
import { Avatar } from "@/components/Avatar";
import { showToast } from "@/components/ui";
import type { StaffAccess } from "@/lib/staff";
import { cleanRole, loadCard, loadManage, type ManageData, type RosterMember, type StaffCard } from "@/lib/staffCard";
import { cn } from "@/lib/cn";
import { PartnerHistorySection } from "@/components/profile/PartnerHistorySection";
import { ManagePanel } from "./ManagePanel";
import { Resoconto } from "./Resoconto";
import { Sheet } from "./Sheet";
import { PauseSheet, PmSheet, PtSheet, ValSheet, WarnSheet, type StatCtx } from "./StatSheets";

type SheetKind = "pos" | "neg" | "warn" | "pause" | "pm" | "pt" | "manage";

const profileHref = (id: string) => `/user/?id=${id}&tab=staff`;

/* ── navigazione tra i profili dello staff ── */

function Navigator({ roster, current, onGo }: { roster: { label: string; members: RosterMember[] }[]; current: string; onGo: (id: string) => void }) {
  const flat = useMemo(() => roster.flatMap((s) => s.members), [roster]);
  const i = flat.findIndex((m) => m.userId === current);
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const off = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", off);
    return () => document.removeEventListener("mousedown", off);
  }, [open]);
  if (!flat.length) return null;
  const go = (id?: string) => id && (setOpen(false), onGo(id));
  const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  /* Dopo depex current non è più in lista (i < 0): freccia → primo / ← ultimo, non bloccare lo switch. */
  const prevId = i < 0 ? flat[flat.length - 1]?.userId : i > 0 ? flat[i - 1]?.userId : undefined;
  const nextId = i < 0 ? flat[0]?.userId : i >= 0 && i < flat.length - 1 ? flat[i + 1]?.userId : undefined;

  return (
    <div ref={box} className="relative flex items-center gap-1 rounded-full bg-roast/80 p-1 ring-1 ring-sand/15" aria-label="Navigazione profili staff">
      <button type="button" aria-label="Profilo staff precedente" disabled={!prevId} onClick={() => go(prevId)} className="rounded-full p-2 text-crema/60 hover:bg-crema/8 hover:text-crema disabled:opacity-30">
        <ChevronLeft className="size-4" />
      </button>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-sm font-semibold hover:bg-crema/8">
        <Users className="size-4 text-caramel" /> Lista staff <span className="text-crema/45 lining-nums">{i >= 0 ? `${i + 1}/${flat.length}` : flat.length}</span>
        <ChevronDown className={cn("size-4 transition-transform", open && "rotate-180")} />
      </button>
      <button type="button" aria-label="Profilo staff successivo" disabled={!nextId} onClick={() => go(nextId)} className="rounded-full p-2 text-crema/60 hover:bg-crema/8 hover:text-crema disabled:opacity-30">
        <ChevronRight className="size-4" />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            className="absolute left-1/2 top-full z-40 mt-2 w-80 max-w-[calc(100vw-2rem)] -translate-x-1/2 overflow-hidden rounded-2xl bg-roast/95 shadow-[0_20px_50px_-20px_rgba(0,0,0,0.9)] ring-1 ring-sand/15 backdrop-blur-xl"
          >
            <label htmlFor="staff-card-search" className="flex items-center gap-2 border-b border-sand/10 px-3">
              <Search className="size-4 text-crema/40" />
              <input id="staff-card-search" name="staff-card-search" autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cerca uno staffer…" className="w-full bg-transparent py-2.5 text-sm outline-none placeholder:text-crema/35" />
            </label>
            <div className="max-h-80 overflow-y-auto p-1.5">
              {roster.map((s) => {
                const list = s.members.filter((m) => !q || norm(m.displayName + " " + (m.username || "")).includes(norm(q)));
                if (!list.length) return null;
                return (
                  <div key={s.label} className="mb-1">
                    <p className="px-2 pb-1 pt-2 text-[0.65rem] font-bold uppercase tracking-[0.2em] text-caramel">{cleanRole(s.label)}</p>
                    {list.map((m) => (
                      <button key={m.userId} type="button" onClick={() => go(m.userId)} className={cn("flex w-full items-center gap-2.5 rounded-xl px-2 py-1.5 text-left text-sm hover:bg-crema/[0.06]", m.userId === current && "bg-caramel/12 text-ember")}>
                        <Avatar userId={m.userId} src={m.avatarUrl} name={m.displayName} className="size-7 text-xs" />
                        <span className="min-w-0 flex-1 truncate">{m.displayName}</span>
                        {m.onPause && <span className="text-[0.6rem] font-bold uppercase text-sand">pausa</span>}
                      </button>
                    ))}
                  </div>
                );
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/* ── riquadro numerico cliccabile ── */

function Tile({
  value,
  label,
  icon,
  tone,
  onClick,
  badge,
  compact,
}: {
  value: number | string;
  label: string;
  icon: React.ReactNode;
  tone?: "pos" | "neg" | "warn";
  onClick?: () => void;
  badge?: number;
  /** Una sola tile: riga orizzontale, niente buco in griglia. */
  compact?: boolean;
}) {
  const Comp = onClick ? "button" : "div";
  return (
    <Comp
      {...(onClick ? { type: "button" as const, onClick } : {})}
      className={cn(
        "relative rounded-2xl bg-gradient-to-b from-caramel/[0.08] via-roast/80 to-roast text-left ring-1 ring-sand/12 transition-[transform,background-color,box-shadow,opacity] duration-200 ease-out",
        compact ? "flex w-full max-w-md items-center gap-4 p-4 sm:p-5" : "flex flex-col items-start p-4",
        onClick && "hover:-translate-y-0.5 hover:ring-caramel/40",
      )}
    >
      <span
        className={cn(
          "flex shrink-0 items-center justify-center rounded-xl ring-1 [&>svg]:size-4",
          compact ? "size-11" : "size-9",
          tone === "pos" ? "bg-[#3f7d4e]/20 text-[#9fd3ac] light:text-[#2f6b3f] ring-[#3f7d4e]/35" : tone === "neg" || tone === "warn" ? "bg-[#a83a2c]/15 text-[#f0a493] light:text-[#a83a2c] ring-[#a83a2c]/30" : "bg-caramel/15 text-ember ring-caramel/25",
        )}
      >
        {icon}
      </span>
      <span className={cn("min-w-0", compact ? "flex flex-col" : "contents")}>
        <span className={cn("font-display font-semibold leading-none lining-nums", compact ? "text-4xl" : "mt-3 text-3xl")}>{value}</span>
        <span className={cn("text-xs text-crema/55", compact ? "mt-1" : "mt-1")}>{label}</span>
      </span>
      {badge ? <span className="absolute right-3 top-3 rounded-full bg-ember px-2 py-0.5 text-[0.65rem] font-bold text-ink lining-nums">{badge}</span> : null}
    </Comp>
  );
}

function Block({ title, icon, link, children }: { title: string; icon: React.ReactNode; link?: { href: string; label: string }; children: React.ReactNode }) {
  return (
    <section className="rounded-3xl bg-gradient-to-b from-caramel/[0.1] via-roast/85 to-roast p-5 ring-1 ring-sand/12 sm:p-6">
      <div className="mb-4 flex items-center justify-between gap-3">
        <p className="flex items-center gap-2 font-display text-2xl font-semibold [&>svg]:size-5 [&>svg]:text-caramel">
          {icon} {title}
        </p>
        {link && (
          <a href={link.href} className="text-sm font-semibold text-caramel hover:text-ember">
            {link.label}
          </a>
        )}
      </div>
      {children}
    </section>
  );
}

/** La scheda Staff del profilo (sito vecchio: user-profile-staff-tab + staff-profile-render). */
export function StaffCardView({
  token,
  userId,
  access,
  onNavigate,
  onTenure,
  extraFlags,
  middle,
  onFlags,
  historyGuildId,
}: {
  token: string;
  userId: string;
  access: StaffAccess;
  onNavigate: (id: string) => void;
  /** altri contrassegni accanto a "Nuovo in staff" (es. i badge partnership scelti) */
  extraFlags?: React.ReactNode;
  /** parte partnership (badge, obiettivi): sta in mezzo al profilo staff, dopo i riquadri */
  middle?: React.ReactNode;
  /** contrassegni (In pausa, Nuovo in staff, Staffer del mese…): se c'è, li mostra la testata del profilo */
  onFlags?: (node: React.ReactNode | null) => void;
  /** "In staff dal …": la mostra la testata del profilo, accanto a "Nel server dal …" */
  onTenure?: (label: string | null) => void;
  /** server principale: cronologia partnership (+history) di quel server */
  historyGuildId?: string | null;
}) {
  const [card, setCard] = useState<StaffCard | null>(null);
  const [err, setErr] = useState("");
  const [prospect, setProspect] = useState(false);
  const [mng, setMng] = useState<ManageData | null>(null);
  const [sheet, setSheet] = useState<SheetKind | null>(null);
  const [reload, setReload] = useState(0);
  const [cardLoading, setCardLoading] = useState(true);
  const onTenureRef = useRef(onTenure);
  useEffect(() => {
    onTenureRef.current = onTenure;
  }, [onTenure]);

  useEffect(() => {
    let alive = true;
    setCardLoading(true);
    setProspect(false);
    loadCard(token, userId).then((r) => {
      if (!alive) return;
      setCardLoading(false);
      if (r.ok) {
        setCard(r.data);
        setProspect(false);
        setErr("");
        /* blogger_only: niente "In staff dal …" — non è profilo ladder */
        onTenureRef.current?.(
          String(r.data.role?.kind || "") === "blogger_only" ? null : r.data.career?.tenure?.label || null,
        );
      } else if ("prospect" in r && r.prospect) {
        setCard(null);
        setProspect(true);
        setErr("");
        onTenureRef.current?.(null);
      } else {
        setCard(null);
        setProspect(false);
        setErr(r.message);
        onTenureRef.current?.(null);
      }
    });
    loadManage(token, userId).then((r) => alive && r.ok && setMng(r.data));
    return () => {
      alive = false;
    };
  }, [token, userId, reload]);

  const refresh = useCallback(() => setReload((n) => n + 1), []);

  // da notifica (?staffOpen=pause|pm|pm-punti-tolti): appena la scheda è pronta si apre il pannello giusto
  const openedFromLink = useRef(false);
  useEffect(() => {
    if (!card || openedFromLink.current) return;
    openedFromLink.current = true;
    const open = new URLSearchParams(location.search).get("staffOpen") || "";
    const map: Record<string, SheetKind> = { pause: "pause", pm: "pm", "pm-punti-tolti": "pt", "punti-tolti": "pt" };
    if (map[open]) setSheet(map[open]);
  }, [card]);
  const roster = useMemo(() => (mng?.sections ?? []).map((s) => ({ label: s.roleLabel, members: s.members })), [mng]);
  const me = mng?.sections.flatMap((s) => s.members).find((m) => m.userId === userId);
  const flags = [
    me?.onPause && { k: "pause", t: "In pausa", c: "bg-sand/15 text-sand", icon: <PauseCircle className="size-3.5 text-[#614690]" aria-hidden /> },
    me?.isNew && { k: "new", t: "Nuovo in staff", c: "bg-ember/15 text-ember", icon: <Sprout className="size-3.5 text-[#3f8f4e]" aria-hidden /> },
    me?.isStaffDelMese && { k: "mese", t: "Staffer del mese", c: "bg-ember/15 text-ember", icon: <Trophy className="size-3.5 text-[#ac16c6]" aria-hidden /> },
  ].filter(Boolean) as { k: string; t: string; c: string; icon: React.ReactNode }[];
  /* nella testata del profilo, accanto ai ruoli, come i loro adesivi */
  const flagsKey = flags.map((f) => f.k).join(",");
  const onFlagsRef = useRef(onFlags);
  useEffect(() => {
    onFlagsRef.current = onFlags;
  }, [onFlags]);
  useEffect(() => {
    if (!card) {
      onFlagsRef.current?.(null);
      return;
    }
    if (String(card.role?.kind || "") === "blogger_only") {
      onFlagsRef.current?.(null);
      return;
    }
    onFlagsRef.current?.(
      flags.length ? (
        <>
          {flags.map((f, i) => (
            <span key={f.k} className={cn("inline-flex items-center gap-1.5 rounded-lg bg-paper px-2.5 py-1 text-xs font-bold text-ink shadow-[0_6px_14px_-6px_rgba(0,0,0,0.8)]", i % 2 ? "rotate-2" : "-rotate-2")}>
              {f.icon}
              {f.t}
            </span>
          ))}
        </>
      ) : null,
    );
     
  }, [flagsKey, Boolean(card), card?.role?.kind]);

  const canManageProspect = Boolean(mng?.canManage && !mng.readOnly && mng.member && (mng.actions?.length ?? 0));

  /* Prospect / errore: tieni sempre lo switcher roster, altrimenti dopo un depex resti bloccato. */
  if (!card && (prospect || err || !cardLoading)) {
    if (cardLoading && !mng) {
      return (
        <div className="flex h-64 items-center justify-center gap-2 text-crema/55">
          <Loader2 className="size-5 animate-spin" /> Sto recuperando le statistiche dell’utente…
        </div>
      );
    }
    if (prospect || err) {
      return (
        <div className="mx-auto max-w-5xl space-y-6 px-4 pb-20 sm:px-6">
          <div className="relative z-30 flex flex-wrap items-center justify-center gap-3">
            <Navigator roster={roster} current={userId} onGo={onNavigate} />
            {prospect && canManageProspect && (
              <button
                type="button"
                onClick={() => setSheet("manage")}
                className="relative z-30 inline-flex shrink-0 items-center justify-center gap-2 rounded-full bg-gradient-to-r from-caramel to-ember px-5 py-2.5 text-sm font-semibold text-ink"
              >
                <Settings2 className="size-4" /> Gestisci
              </button>
            )}
          </div>
          <p className="mx-auto max-w-xl rounded-3xl bg-gradient-to-b from-caramel/[0.1] via-roast/85 to-roast p-8 text-center text-crema/70 ring-1 ring-sand/12">
            {prospect
              ? "Non è nello staff. Usa la lista per passare a un altro profilo, oppure Gestisci per un nuovo pex."
              : err}
          </p>
          <AnimatePresence>
            {sheet === "manage" && mng && (
              <Sheet key="manage-prospect" kicker="Gestione" title="Gestisci" onClose={() => setSheet(null)}>
                <ManagePanel token={token} userId={userId} data={mng} onDone={() => (setSheet(null), refresh())} />
              </Sheet>
            )}
          </AnimatePresence>
        </div>
      );
    }
  }

  if (!card)
    return (
      <div className="flex h-64 items-center justify-center gap-2 text-crema/55">
        <Loader2 className="size-5 animate-spin" /> Sto recuperando le statistiche dell’utente…
      </div>
    );

  const isHS = Boolean(access?.isHighStaff);
  const isBloggerOnly = String(card.role?.kind || "") === "blogger_only";
  const subjectBadgeKinds = new Set((card.role?.badges ?? []).map((b) => String(b.kind || "").toLowerCase()));
  /* High Staff eligible: Founder / Manager / Admin / HighStaff — niente val/warn sul loro profilo. */
  const subjectIsHigh = Boolean(
    card.role?.isFounder ||
      subjectBadgeKinds.has("founder") ||
      subjectBadgeKinds.has("manager") ||
      subjectBadgeKinds.has("admin") ||
      subjectBadgeKinds.has("highstaff"),
  );
  const subjectIsFounder = Boolean(card.role?.isFounder || subjectBadgeKinds.has("founder"));
  const actions = new Set(mng?.actions ?? []);
  const ctx: StatCtx = {
    token,
    userId,
    card,
    isHighStaff: isHS,
    canReportPuntiTolti: Boolean(access?.canReviewPmPointsRemoved),
    actions,
    onChanged: refresh,
  };
  const p = card.partner;
  const showPm = Boolean(card.role?.isPm && p);
  const canManageCareer = Boolean(
    mng?.canManage && !mng.readOnly && !card.isSelf && mng.member && actions.size && !subjectIsFounder,
  );
  const q = card.pause?.quota ?? { remaining: null as number | null };
  const showValWarnTiles = !subjectIsHigh;
  const showPauseTile = !subjectIsFounder;
  const showPmTiles = Boolean(showPm && p);
  const pmTileCount = showPmTiles ? 3 + (access?.canViewPmPointsRemoved || card.isSelf ? 1 : 0) : 0;
  const statTileCount = (showValWarnTiles ? 3 : 0) + (showPauseTile ? 1 : 0) + pmTileCount;
  const showStatTiles = statTileCount > 0;
  const loneStatTile = statTileCount === 1;

  /* Blogger: niente scheda staff (val/pause/carriera/strumenti) — solo resoconti articoli (+ gestisci per HS). */
  if (isBloggerOnly) {
    return (
      <div className="mx-auto max-w-5xl space-y-6 px-4 pb-20 sm:px-6">
        <div className="relative z-30 flex flex-wrap items-center justify-center gap-3">
          <Navigator roster={roster} current={userId} onGo={onNavigate} />
          {canManageCareer && (
            <button
              type="button"
              onClick={() => setSheet("manage")}
              className="relative z-30 inline-flex shrink-0 items-center justify-center gap-2 rounded-full bg-gradient-to-r from-caramel to-ember px-5 py-2.5 text-sm font-semibold text-ink"
            >
              <Settings2 className="size-4" /> Gestisci
            </button>
          )}
        </div>

        {(access?.canViewResoconti || card.isSelf) && (
          <Resoconto key={userId} token={token} userId={userId} canDecide={Boolean(access?.canViewResoconti && isHS)} onChanged={refresh} />
        )}

        <AnimatePresence>
          {sheet === "manage" && mng && (
            <Sheet key="manage" kicker={card.identity.displayName} title="Gestisci" onClose={() => setSheet(null)}>
              <ManagePanel token={token} userId={userId} data={mng} onDone={() => (setSheet(null), refresh())} />
            </Sheet>
          )}
        </AnimatePresence>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 pb-20 sm:px-6">
      <div className="relative z-30 flex flex-wrap items-center justify-center gap-3">
        <Navigator roster={roster} current={userId} onGo={onNavigate} />
        {canManageCareer && (
          <button
            type="button"
            onClick={() => setSheet("manage")}
            className="relative z-30 inline-flex shrink-0 items-center justify-center gap-2 rounded-full bg-gradient-to-r from-caramel to-ember px-5 py-2.5 text-sm font-semibold text-ink"
          >
            <Settings2 className="size-4" /> Gestisci
          </button>
        )}
      </div>

      {/* flag / tenure: i badge ruolo stanno già nell’AlbumCover */}
      {(!onFlags && flags.length > 0) || extraFlags ? (
        <div className="flex flex-wrap items-center justify-center gap-2">
          {(onFlags ? [] : flags).map((f) => (
            <span key={f.k} className={cn("rounded-full px-2.5 py-1 text-xs font-semibold", f.c)}>
              {f.t}
            </span>
          ))}
          {extraFlags}
        </div>
      ) : null}

      {/* riquadri: ognuno apre il suo pannello (1 sola → barra compatta, niente buco in griglia) */}
      {showStatTiles && (
        <div
          className={cn(
            loneStatTile ? "flex" : "grid grid-cols-2 gap-3 sm:grid-cols-3",
            !loneStatTile && statTileCount >= 4 && "lg:grid-cols-4",
          )}
        >
          {showValWarnTiles && (
            <>
              <Tile value={card.valutazioni?.positive ?? 0} label="Valutazioni positive" icon={<ThumbsUp />} tone="pos" onClick={() => setSheet("pos")} />
              <Tile value={card.valutazioni?.negative ?? 0} label="Valutazioni negative" icon={<ThumbsDown />} tone="neg" onClick={() => setSheet("neg")} />
              <Tile value={card.warn?.count ?? 0} label="Warn staff" icon={<TriangleAlert />} tone="warn" onClick={() => setSheet("warn")} />
            </>
          )}
          {showPauseTile && (
            <Tile
              value={q.remaining ?? "—"}
              label="Giorni di pausa rimanenti"
              icon={<CalendarDays />}
              onClick={() => setSheet("pause")}
              badge={card.pause?.pendingCount}
              compact={loneStatTile}
            />
          )}
          {showPmTiles && p && (
            <>
              <Tile value={p.points} label="Punti PM" icon={<Coins />} onClick={() => setSheet("pm")} />
              <Tile value={p.partnerCount} label="Partner" icon={<Handshake />} onClick={() => setSheet("pm")} />
              <Tile value={p.redeemSpend} label="Spesi in shop" icon={<ShoppingBag />} onClick={() => setSheet("pm")} />
              {(access?.canViewPmPointsRemoved || card.isSelf) && <Tile value={p.pendingPuntiTolti ?? 0} label="Punti tolti in attesa" icon={<ShieldAlert />} onClick={() => setSheet("pt")} />}
            </>
          )}
        </div>
      )}

      {middle}

      {/* +history del server: solo sui profili Partner Manager, non su Helper/Mod/ecc. */}
      {historyGuildId && showPm ? <PartnerHistorySection token={token} guildId={historyGuildId} /> : null}

      {!subjectIsHigh && (access?.canViewResoconti || card.isSelf) && (
        <Resoconto key={userId} token={token} userId={userId} canDecide={Boolean(access?.canViewResoconti && isHS)} onChanged={refresh} />
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Block title="Carriera" icon={<Gavel />}>
          <ol className="relative space-y-4 border-l border-sand/20 pl-5">
            {(card.career?.rolesHistory ?? []).map((r, i) => (
              <li key={i} className="relative min-w-0">
                <span className="absolute -left-[1.6rem] top-1.5 size-2.5 rounded-full bg-caramel ring-4 ring-roast" />
                <p className="text-sm font-semibold break-words">
                  {cleanRole(r.oldRole) || "—"} → <span className="text-ember">{cleanRole(r.newRole) || "—"}</span>
                </p>
                {r.dateLabel ? <p className="mt-0.5 text-xs text-crema/45">{r.dateLabel}</p> : null}
                {r.reason ? <p className="mt-1 text-xs leading-relaxed text-crema/55 break-words whitespace-pre-wrap">{r.reason}</p> : null}
              </li>
            ))}
            {!card.career?.rolesHistory?.length && <li className="text-sm text-crema/45">Cronologia non disponibile.</li>}
          </ol>
        </Block>

        {card.modstats && (
          <Block title="Sanzioni" icon={<ShieldAlert />}>
            <div className="grid grid-cols-3 gap-2">
              {(["d7", "d30", "all"] as const).map((k) => {
                const s = card.modstats![k];
                return (
                  <div key={k} className="rounded-2xl bg-crema/[0.04] p-3 ring-1 ring-sand/10">
                    <p className="text-xs text-crema/50">{k === "d7" ? "7 giorni" : k === "d30" ? "30 giorni" : "Totale"}</p>
                    <p className="font-display text-3xl font-semibold lining-nums">{s.total}</p>
                    <p className="mt-1 text-[0.7rem] leading-relaxed text-crema/45 lining-nums">
                      {s.ban} ban · {s.mute} mute
                      <br />
                      {s.kick} kick · {s.warn} warn
                    </p>
                  </div>
                );
              })}
            </div>
          </Block>
        )}
      </div>

      <AnimatePresence>
        {sheet && (
          <Sheet
            key={sheet}
            kicker={card.identity.displayName}
            title={{ pos: "Valutazioni positive", neg: "Valutazioni negative", warn: "Warn staff", pause: "Pause", pm: "Punti PM e shop", pt: "Punti tolti", manage: "Gestisci carriera" }[sheet]}
            onClose={() => setSheet(null)}
          >
            {sheet === "pos" && <ValSheet ctx={ctx} kind="pos" />}
            {sheet === "neg" && <ValSheet ctx={ctx} kind="neg" />}
            {sheet === "warn" && <WarnSheet ctx={ctx} />}
            {sheet === "pause" && <PauseSheet ctx={ctx} />}
            {sheet === "pm" && <PmSheet ctx={ctx} />}
            {sheet === "pt" && <PtSheet ctx={ctx} />}
            {sheet === "manage" && mng && <ManagePanel token={token} userId={userId} data={mng} onDone={() => (setSheet(null), refresh())} />}
          </Sheet>
        )}
      </AnimatePresence>
    </div>
  );
}

export { profileHref };

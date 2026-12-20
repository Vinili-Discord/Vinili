"use client";

import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { useSitePathname } from "@/lib/locale-path";

import { AnimatePresence, motion, useMotionValueEvent, useScroll } from "motion/react";
import {
  BookOpen,
  CalendarDays,
  ChevronDown,
  Clapperboard,
  HandCoins,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Menu,
  MessageSquareText,
  Sparkles,
  UserRound,
  Users,
  X,
} from "lucide-react";
import {
  NAV_DIRECT,
  navGroupsForSeason,
  navLinkLocked,
  navLinkOpenBadge,
  navMobileSectionsForSeason,
  page,
  type NavLink,
  type NavOpenBadgeTracks,
} from "@/lib/site";
import { seasonLiveUnseen } from "@/lib/nav-link-badge";
import { NavActivityBadge, type NavActivityBadgeInfo } from "./NavActivityBadge";
import { pickSeasonNavTone, SeasonLiveNavDot, SeasonLiveNavTag, useNavSeasonTick } from "./SeasonLiveNav";
import { useNavActivityBadges } from "@/lib/nav-activity";
import { avatarUrl, displayName, useAuth } from "@/lib/auth";
import { loadStaffAccess, staffAccountNavFor, type StaffAccess } from "@/lib/staff";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/cn";
import { setChromeOpen } from "@/lib/chrome-open";
import { useBodyScrollLock } from "@/lib/use-body-scroll-lock";
import { EventoNavIcon, NavIcon } from "@/lib/nav-icons";
import { useCloseOnScroll } from "@/lib/use-close-on-scroll";
import { useAutoHideNav } from "@/lib/use-auto-hide-nav";
import { readViewAs, viewAsAllowedSticky } from "@/lib/view-as";
import { Avatar } from "@/components/Avatar";
import { SoonLockedLabel } from "@/components/ui/Censored";
import { SmartLink } from "./SmartLink";
import { UserMenu } from "./UserMenu";
import { NavNotifBell } from "./NavNotifBell";
import { BrandMark } from "./BrandMark";
import { DiscordMark } from "./DiscordButton";
import { navUnderlineClass } from "./NavUnderline";
import { ThemePrefRow } from "./ThemeToggle";
import { useViewAsChrome } from "./view-as/ViewAsChrome";
import { useDeviceFx } from "./effects/DeviceFxProvider";
import {
  BULB_COLORS,
  BULB_COLORS_BEFANA,
  BULB_COLORS_NEW_YEAR,
  NavStringLights,
} from "./effects/ChristmasDecor";
import {
  isBefanaSeason,
  isChristmasSeason,
  isNewYearSeason,
} from "@/lib/site-effects";
import {
  eventoEventiNavForViewer,
  eventoPrimaryNavForViewer,
  isEventoClassificheGraceOpen,
  isEventoHighStaff,
  isEventoPublicWindowOpen,
  type EventoNavItemView,
} from "@/lib/evento-starwars";
import { useEventoChrome } from "./evento/EventoChrome";
import { useEventoSortGate } from "./evento/EventoSortContext";
import { ContestNavPill } from "./contest/ContestNavPill";
import { McDirtSwitcher } from "./McDirtSwitcher";
import { PromoNavDot, PromoNavTag, isPromoHref } from "./promo/Promo";

/** Lucine DENTRO l’header, dietro i link (z-0): i testi restano sopra. */
function NavXmasLights() {
  const { caps, ready } = useDeviceFx();
  const [on, setOn] = useState(false);
  const [palette, setPalette] = useState(BULB_COLORS);
  useEffect(() => {
    const sync = () => {
      const season = isChristmasSeason();
      setOn(season);
      if (!season) return;
      if (isBefanaSeason()) setPalette(BULB_COLORS_BEFANA);
      else if (isNewYearSeason()) setPalette(BULB_COLORS_NEW_YEAR);
      else setPalette(BULB_COLORS);
    };
    sync();
    const id = window.setInterval(sync, 60_000);
    return () => window.clearInterval(id);
  }, []);
  if (!on || !ready) return null;
  return <NavStringLights live={Boolean(caps.continuous && caps.motion)} palette={palette} />;
}

function canHoverNav() {
  try {
    return window.matchMedia("(hover: hover) and (pointer: fine)").matches;
  } catch {
    return true;
  }
}

/** Un solo dropdown nav aperto: chi apre claima e gli altri chiudono (anche se pinned). */
const NAV_DROP_CLAIM = "vc:nav-drop-claim";

function claimNavDrop(id: string) {
  try {
    window.dispatchEvent(new CustomEvent(NAV_DROP_CLAIM, { detail: { id } }));
  } catch {
    /* ignore */
  }
}

function useExclusiveNavDrop(id: string, collapse: () => void) {
  useEffect(() => {
    const onClaim = (e: Event) => {
      const other = (e as CustomEvent<{ id?: string }>).detail?.id;
      if (other && other !== id) collapse();
    };
    window.addEventListener(NAV_DROP_CLAIM, onClaim);
    return () => window.removeEventListener(NAV_DROP_CLAIM, onClaim);
  }, [id, collapse]);
}

/* seasonLiveUnseen: condiviso con Explore (`nav-link-badge`) */

function linkLocked(l: NavLink, highStaff: boolean, eventoNavOpen = false) {
  return navLinkLocked(l, { highStaff, eventoNavOpen });
}

function SoonNavItem({
  label: _label,
  soon,
  icon,
  className,
}: {
  label: string;
  soon: string;
  icon?: ReactNode;
  className?: string;
}) {
  /* label intenzionalmente non montata: niente testo reale da ispeziona */
  void _label;
  return <SoonLockedLabel soon={soon} icon={icon} className={className} />;
}

function pathActive(pathname: string, href: string) {
  const p = pathname.endsWith("/") ? pathname : `${pathname}/`;
  const h = href.endsWith("/") ? href : `${href}/`;
  if (h === "/") return p === "/";
  return p === h || p.startsWith(h);
}

/** Hub `/evento/` + tab `?t=` (legacy path ancora riconosciuti). */
function eventoLinkActive(pathname: string, href: string, id: string, search = "") {
  const p = pathname.endsWith("/") ? pathname : `${pathname}/`;
  const t = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search).get("t") || "";
  const onHub = p === "/evento/";
  if (id === "hub") return onHub && !t;
  if (onHub) return t === id;
  if (id === "puzzle") return p === "/puzzle/" || p.startsWith("/puzzle/");
  const h = href.split("?")[0] || "";
  const hp = h.endsWith("/") ? h : `${h}/`;
  return p === hp || p.startsWith(hp);
}

/** Dropdown “Eventi” (Accademia / Gara / Miniera / Puzzle) — blur se locked. */
function EventoEventiDrop({ items, soon }: { items: EventoNavItemView[]; soon: string }) {
  const pathname = useSitePathname() || "/";
  const search = useSearchParams()?.toString() || "";
  const [hover, setHover] = useState(false);
  const [pinned, setPinned] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const uid = useId();
  const open = hover || pinned;
  const groupActive = items.some((l) => !l.locked && eventoLinkActive(pathname, l.href, l.id, search));

  const collapse = useCallback(() => {
    setHover(false);
    setPinned(false);
  }, []);

  useExclusiveNavDrop(uid, collapse);

  useEffect(() => {
    setChromeOpen(`navdrop-${uid}`, open);
    return () => setChromeOpen(`navdrop-${uid}`, false);
  }, [open, uid]);

  useEffect(() => {
    if (open) claimNavDrop(uid);
  }, [open, uid]);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) collapse();
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && collapse();
    document.addEventListener("mousedown", close);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", onKey);
    };
  }, [open, collapse]);

  useCloseOnScroll(pinned, collapse);

  if (!items.length) return null;

  return (
    <div
      ref={box}
      className="relative"
      onMouseEnter={() => {
        if (!canHoverNav()) return;
        claimNavDrop(uid);
        setHover(true);
      }}
      onMouseLeave={() => setHover(false)}
    >
      <button
        type="button"
        onClick={() => {
          setPinned((p) => {
            const next = !p;
            if (next) claimNavDrop(uid);
            return next;
          });
        }}
        aria-expanded={open}
        className={navUnderlineClass(groupActive)}
      >
        <Sparkles className="size-3.5 shrink-0 opacity-75" aria-hidden />
        Eventi
        <ChevronDown className={cn("size-3.5 opacity-60 transition-transform", open && "rotate-180")} aria-hidden />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.15 }}
            className="absolute left-1/2 top-full z-[70] mt-1 min-w-[14rem] -translate-x-1/2 origin-top overflow-hidden rounded-2xl bg-[#060f1c]/95 p-1.5 shadow-[0_20px_50px_-20px_rgba(0,0,0,0.9)] ring-1 ring-cyan-300/25 backdrop-blur-xl"
          >
            <ul className="py-0.5">
              {items.map((l) => {
                const on = eventoLinkActive(pathname, l.href, l.id, search);
                const ico = <EventoNavIcon id={l.id} />;
                return (
                  <li key={l.href}>
                    {l.locked ? (
                      <SoonNavItem
                        label={l.label}
                        soon={soon}
                        icon={ico}
                        className="justify-start rounded-xl px-3 py-2 text-sm font-medium text-crema/45"
                      />

                    ) : (
                      <SmartLink
                        href={l.href}
                        onClick={collapse}
                        className={cn(
                          "flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium transition-colors",
                          on
                            ? "bg-cyan-400/15 text-cyan-100 ring-1 ring-cyan-300/35"
                            : "text-crema/80 hover:bg-cyan-400/10 hover:text-crema",
                        )}
                      >
                        {ico}
                        {l.label}
                      </SmartLink>
                    )}
                  </li>
                );
              })}
            </ul>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function NavDrop({
  labelKey,
  links,
  highStaff,
  eventoNavOpen,
  openBadgeTracks,
  activityHas,
  activityBadge,
  activityVisited,
  activitySeenAt,
}: {
  labelKey: string;
  links: NavLink[];
  highStaff: boolean;
  eventoNavOpen: boolean;
  openBadgeTracks?: NavOpenBadgeTracks;
  activityHas: (href?: string | null) => boolean;
  activityBadge: (href?: string | null) => NavActivityBadgeInfo;
  activityVisited: (href?: string | null) => boolean;
  activitySeenAt: (href?: string | null) => number;
}) {
  const { t } = useI18n();
  const pathname = useSitePathname() || "/";
  const { tick: seasonTick, ready: seasonReady } = useNavSeasonTick();
  const [hover, setHover] = useState(false);
  const [pinned, setPinned] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const uid = useId();
  const soon = t("auth.comingSoon");
  const label = t(labelKey);
  const open = hover || pinned;
  const groupActive = links.some((l) => !linkLocked(l, highStaff, eventoNavOpen) && pathActive(pathname, l.href));
  const seasonLiveGroup =
    seasonReady &&
    links.some((l) => {
      void seasonTick;
      return seasonLiveUnseen(l, activitySeenAt);
    });
  const openBadgeGroup = links.some(
    (l) => !linkLocked(l, highStaff, eventoNavOpen) && navLinkOpenBadge(l, openBadgeTracks),
  );
  const newGroup = links.some(
    (l) => Boolean(l.isNew) && !linkLocked(l, highStaff, eventoNavOpen) && !activityVisited(l.href),
  );
  const activityGroup = links.some((l) => !linkLocked(l, highStaff, eventoNavOpen) && activityHas(l.href));
  const activityLiveGroup = links.some((l) => !linkLocked(l, highStaff, eventoNavOpen) && activityBadge(l.href)?.tone === "live");
  const activityMidGroup = links.some((l) => !linkLocked(l, highStaff, eventoNavOpen) && activityBadge(l.href)?.tone === "mid");

  const collapse = useCallback(() => {
    setHover(false);
    setPinned(false);
  }, []);

  useExclusiveNavDrop(uid, collapse);

  useEffect(() => {
    setChromeOpen(`navdrop-${uid}`, open);
    return () => setChromeOpen(`navdrop-${uid}`, false);
  }, [open, uid]);

  useEffect(() => {
    if (open) claimNavDrop(uid);
  }, [open, uid]);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) collapse();
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && collapse();
    document.addEventListener("mousedown", close);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", onKey);
    };
  }, [open, collapse]);

  // Click sticky: resta aperto finché non scrolli
  useCloseOnScroll(pinned, collapse);

  return (
    <div
      ref={box}
      className="relative"
      onMouseEnter={() => {
        if (!canHoverNav()) return;
        claimNavDrop(uid);
        setHover(true);
      }}
      onMouseLeave={() => setHover(false)}
    >
      <button
        type="button"
        onClick={() => {
          setPinned((p) => {
            const next = !p;
            if (next) claimNavDrop(uid);
            return next;
          });
        }}
        aria-expanded={open}
        className={navUnderlineClass(groupActive)}
      >
        <NavIcon labelKey={labelKey} className="size-3.5 shrink-0 opacity-75" />
        {label}
        {links.some((l) => isPromoHref(l.href)) ? <PromoNavDot className="-ml-0.5 self-start mt-1" /> : null}
        {(() => {
          const tone = pickSeasonNavTone({
            live: seasonLiveGroup || activityLiveGroup || openBadgeGroup,
            mid: newGroup || activityMidGroup,
            activity: activityGroup,
          });
          return tone ? <SeasonLiveNavDot className="-ml-0.5 self-center" tone={tone} /> : null;
        })()}
        <ChevronDown className={cn("size-3.5 opacity-60 transition-transform", open && "rotate-180")} aria-hidden />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.15 }}
            className="absolute left-1/2 top-full z-[70] mt-1 min-w-[14rem] -translate-x-1/2 origin-top overflow-hidden rounded-2xl bg-roast/95 p-1.5 shadow-[0_20px_50px_-20px_rgba(0,0,0,0.9)] ring-1 ring-sand/15 backdrop-blur-xl"
          >
            <ul className="py-0.5">
              {links.map((l) => {
                const on = pathActive(pathname, l.href);
                const locked = linkLocked(l, highStaff, eventoNavOpen);
                const live = seasonReady && !locked && seasonLiveUnseen(l, activitySeenAt);
                const openBadge = !locked && navLinkOpenBadge(l, openBadgeTracks);
                const fresh = !locked && Boolean(l.isNew) && !activityVisited(l.href);
                const activity = !locked && !live && !openBadge && !fresh && activityHas(l.href);
                const ico = <NavIcon labelKey={l.labelKey} className="size-3.5 shrink-0 opacity-70" />;
                return (
                  <li key={l.href}>
                    {locked ? (
                      <SoonNavItem
                        label={t(l.labelKey)}
                        soon={soon}
                        icon={ico}
                        className="justify-start rounded-xl px-3 py-2 text-sm font-medium text-crema/45"
                      />
                    ) : (
                      <SmartLink
                        href={l.href}
                        onClick={collapse}
                        className={cn(
                          "flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium transition-colors",
                          on ? "bg-caramel/12 text-ember" : "text-crema/80 hover:bg-crema/8 hover:text-crema",
                        )}
                      >
                        {ico}
                        {t(l.labelKey)}
                        {live ? (
                          <SeasonLiveNavTag className="ml-auto" />
                        ) : openBadge ? (
                          <SeasonLiveNavTag className="ml-auto" label={t("nav.open")} tone="live" />
                        ) : fresh ? (
                          <SeasonLiveNavTag className="ml-auto" label={t("nav.new")} tone="mid" />
                        ) : activity ? (
                          <NavActivityBadge badge={activityBadge(l.href)} />
                        ) : null}
                        {!live && !openBadge && isPromoHref(l.href) ? <PromoNavTag className="ml-auto" /> : null}
                      </SmartLink>
                    )}
                  </li>
                );
              })}
            </ul>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function canOpenDashBacheca(staff: StaffAccess | null, stickyOk: boolean) {
  /* in anteprima "Visualizza come" si vede il sito come quel ruolo: niente link da Founder */
  if (readViewAs()) return false;
  if (stickyOk) return true;
  return Boolean(staff?.isFounder || staff?.viewAsAllowed);
}

/** Account solo nel drawer mobile: login / profilo / staff / tema (le notifiche hanno la campanella nella navbar). */
function MobileDrawerAccount({
  onClose,
  activityHas,
  activityBadge,
}: {
  onClose: () => void;
  activityHas: (href?: string | null) => boolean;
  activityBadge: (href?: string | null) => NavActivityBadgeInfo;
}) {
  const { t } = useI18n();
  const { ready, user, token, login, logout } = useAuth();
  const [staff, setStaff] = useState<StaffAccess | null>(null);
  const [stickyOk, setStickyOk] = useState(false);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    if (!token) {
      setStaff(null);
      return;
    }
    let alive = true;
    loadStaffAccess(token).then((r) => alive && setStaff(r.ok ? r.data : null));
    return () => {
      alive = false;
    };
  }, [token]);

  useEffect(() => {
    setStickyOk(viewAsAllowedSticky());
  }, []);

  /* Prima di qualsiasi return: altrimenti React #310 (hooks in più dopo login). */
  const { tick: seasonTick, ready: seasonReady } = useNavSeasonTick();
  void seasonTick;

  if (!ready && !user) {
    return <div className="h-12 w-full animate-pulse rounded-xl bg-crema/8" aria-hidden />;
  }

  if (!token) {
    return (
      <button
        type="button"
        onClick={() => {
          onClose();
          login();
        }}
        className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-[#5865f2] px-5 py-3.5 text-sm font-semibold text-white shadow-[0_10px_28px_-12px_rgba(88,101,242,0.85)]"
      >
        <DiscordMark className="size-4" animated /> {t("auth.loginDiscord")}
      </button>
    );
  }

  const dashOpen = canOpenDashBacheca(staff, stickyOk);
  const soon = t("auth.comingSoon");
  /* 24 ore dopo la chiusura: il link porta alle classifiche finali. */
  const eventoGrace = isEventoClassificheGraceOpen();
  const eventoLive = seasonReady && isEventoPublicWindowOpen();
  const eventoOpen = isEventoPublicWindowOpen() || eventoGrace;
  const links = [
    {
      href: page("/profilo/"),
      label: t("auth.profile"),
      icon: <UserRound className="size-4" />,
      locked: false,
      live: false,
    },
    {
      href: page(eventoGrace ? "/evento/?t=classifiche" : "/evento/"),

      label: t("nav.evento"),
      icon: <Sparkles className="size-4" />,
      locked: !eventoOpen,
      live: eventoLive,
    },
    {
      href: page("/dashboard/"),
      label: t("auth.dashboard"),
      icon: <LayoutDashboard className="size-4" />,
      locked: !dashOpen,
      live: false,
    },
    {
      href: page("/vetrina/"),
      label: t("auth.bacheca"),
      icon: <MessageSquareText className="size-4" />,
      locked: !dashOpen,
      live: false,
    },
  ];
  const staffLinks =
    staff && user
      ? staffAccountNavFor(staff).map((x) => {
          const Icon =
            x.id === "seratafilm"
              ? Clapperboard
              : x.id === "gestione"
                ? Users
                : x.id === "compiti"
                  ? ListChecks
                  : x.id === "pause"
                    ? CalendarDays
                    : x.id === "vendite"
                      ? HandCoins
                      : BookOpen;
          return { href: x.href, label: x.label, icon: <Icon className="size-4" /> };
        })
      : [];
  const staffActivity = staffLinks.some((l) => activityHas(l.href));
  const accountTone = pickSeasonNavTone({
    live: eventoLive || staffLinks.some((l) => activityBadge(l.href)?.tone === "live"),
    mid: staffLinks.some((l) => activityBadge(l.href)?.tone === "mid"),
    activity: staffActivity,
  });

  return (
    <div
      className={cn(
        "w-full overflow-hidden rounded-xl ring-1 transition-[background-color,box-shadow]",
        expanded
          ? "bg-gradient-to-t from-caramel/[0.08] via-roast/85 to-roast p-3 ring-sand/15"
          : "bg-roast/90 ring-sand/12",
      )}
    >
      {/* Pannello sopra il tasto account (si apre verso l’alto nel drawer). */}
      <AnimatePresence initial={false}>
        {expanded ? (
          <motion.div
            id="vc-mobile-account-panel"
            key="account-panel"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden"
          >
            <div className="grid grid-cols-2 gap-1.5">
              {links.map((l) =>
                l.locked ? (
                  <SoonLockedLabel
                    key={l.href}
                    soon={soon}
                    icon={l.icon}
                    className="rounded-xl bg-crema/5 px-3 py-2.5 text-sm font-medium ring-1 ring-sand/10"
                  />
                ) : (
                  <SmartLink
                    key={l.href}
                    href={l.href}
                    onClick={() => window.setTimeout(onClose, 0)}
                    className="inline-flex items-center gap-2 rounded-xl bg-crema/5 px-3 py-2.5 text-sm font-medium text-crema/85 ring-1 ring-sand/10 transition-colors hover:bg-crema/10"
                  >
                    {l.icon}
                    <span className="truncate">{l.label}</span>
                    {l.live ? <SeasonLiveNavTag className="ml-auto shrink-0" /> : null}
                  </SmartLink>
                ),
              )}
            </div>
            {staffLinks.length ? (
              <>
                <p className="mb-1.5 mt-3 px-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-caramel">Area staff</p>
                <div className="grid grid-cols-2 gap-1.5">
                  {staffLinks.map((l) => (
                    <SmartLink
                      key={l.href}
                      href={l.href}
                      onClick={() => window.setTimeout(onClose, 0)}
                      className="relative inline-flex items-center gap-2 rounded-xl bg-crema/5 px-3 py-2.5 text-sm font-medium text-crema/85 ring-1 ring-sand/10 transition-colors hover:bg-crema/10"
                    >
                      {l.icon}
                      <span className="truncate">{l.label}</span>
                      <NavActivityBadge badge={activityBadge(l.href)} />
                    </SmartLink>
                  ))}
                </div>
              </>
            ) : null}
            <div className="mt-3 border-t border-sand/10 pt-3">
              <p className="mb-1.5 px-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-crema/40">{t("auth.theme")}</p>
              <ThemePrefRow />
            </div>
            <button
              type="button"
              onClick={() => {
                onClose();
                logout();
              }}
              className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-sm font-medium text-crema/75 ring-1 ring-sand/15 transition-colors hover:bg-crema/8 hover:text-red-300"
            >
              <LogOut className="size-4" /> {t("auth.logout")}
            </button>
          </motion.div>
        ) : null}
      </AnimatePresence>

      {user ? (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          aria-controls="vc-mobile-account-panel"
          className={cn(
            "flex w-full items-center gap-2.5 rounded-xl px-2 py-2 text-left transition-colors",
            expanded ? "mt-3 ring-1 ring-sand/10 hover:bg-crema/[0.04]" : "hover:bg-crema/[0.05]",
          )}
        >
          <Avatar userId={user.id} src={avatarUrl(user, 64)} name={displayName(user)} className="size-9 shrink-0" />
          <div className="min-w-0 flex-1 leading-tight">
            <p className="truncate text-sm font-semibold text-crema">{displayName(user)}</p>
            <p className="truncate text-xs text-crema/55">@{user.username}</p>
          </div>
          {accountTone ? <SeasonLiveNavDot className="self-center" tone={accountTone} /> : null}
          <ChevronDown
            className={cn(
              "size-3.5 shrink-0 text-crema/50 transition-transform duration-200",
              /* chiuso → freccia su (si apre in alto); aperto → freccia giù */
              expanded ? "rotate-0" : "rotate-180",
            )}
            aria-hidden
          />
        </button>
      ) : null}
    </div>
  );
}

export function Navbar() {
  const { caps } = useDeviceFx();
  const softBlur = caps.blur;
  const { t } = useI18n();
  const { bar } = useViewAsChrome();
  const { token } = useAuth();
  const pathname = useSitePathname() || "/";
  const eventoSearch = useSearchParams()?.toString() || "";

  const { scrollY } = useScroll();
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const [highStaff, setHighStaff] = useState(false);
  const [staffAccess, setStaffAccess] = useState<StaffAccess | null>(null);
  const eventoChrome = useEventoChrome();
  const { needsSort: eventoNeedsSort } = useEventoSortGate();
  const eventoNavOpen = isEventoPublicWindowOpen();
  /* Dentro lo shell evento: Hub top-level + dropdown Eventi; feature finite spariscono.
   * Non smistati: solo Hub (niente Fazione / Eventi). */
  const eventoPrimary: EventoNavItemView[] = eventoChrome
    ? eventoPrimaryNavForViewer(staffAccess).filter((l) => !eventoNeedsSort || l.id === "hub")
    : [];
  const eventoEventi: EventoNavItemView[] =
    eventoChrome && !eventoNeedsSort ? eventoEventiNavForViewer(staffAccess) : [];
  const soon = t("auth.comingSoon");
  const { tick: seasonTick, ready: seasonReady } = useNavSeasonTick();
  const navActivity = useNavActivityBadges();
  const navGroups = navGroupsForSeason();
  const navMobile = navMobileSectionsForSeason();
  void seasonTick;
  const headerRef = useRef<HTMLElement>(null);
  const navHidden = useAutoHideNav(headerRef, open);

  useMotionValueEvent(scrollY, "change", (y) => setScrolled(y > 24));

  useEffect(() => {
    if (!token) {
      setHighStaff(false);
      setStaffAccess(null);
      return;
    }
    let alive = true;
    loadStaffAccess(token).then((r) => {
      if (!alive) return;
      if (r.ok) {
        setStaffAccess(r.data);
        setHighStaff(isEventoHighStaff(r.data));
      } else {
        setStaffAccess(null);
        setHighStaff(false);
      }
    });
    return () => {
      alive = false;
    };
  }, [token]);

  useBodyScrollLock(open);

  useEffect(() => {
    setChromeOpen("mobile-nav", open);
    return () => setChromeOpen("mobile-nav", false);
  }, [open]);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <>
      <motion.header
        ref={headerRef}
        initial={{ y: -40, opacity: 0 }}
        animate={{ y: navHidden ? "-115%" : 0, opacity: 1 }}
        transition={{ duration: navHidden ? 0.45 : 0.35, ease: [0.22, 1, 0.36, 1] }}
          className={cn(
          /* scheme-dark: chrome sempre cosmico — in light la barra lavanda sopra l’hero era illeggibile/orribile */
          "scheme-dark fixed inset-x-0 z-50 transition-[background-color,box-shadow,border-color,backdrop-filter] duration-500",
          /* --vc-titlebar-h: barra della finestra dell'app per computer (0.6.1+), 0 nel browser */
          bar ? "top-[calc(var(--vc-titlebar-h,0px)+var(--vc-view-as-h,3.1rem))]" : "top-[var(--vc-titlebar-h,0px)]",
            scrolled
            ? cn(
                "border-b border-sand/15 shadow-[0_12px_40px_-18px_rgba(0,0,0,0.85)]",
                softBlur ? "bg-roast/80 backdrop-blur-xl vc-ui-blur" : "bg-roast/95",
                eventoChrome && "border-cyan-300/20 shadow-[0_12px_40px_-18px_rgba(5,7,15,0.9)]",
              )
            : cn(
                "border-b border-transparent bg-transparent",
                eventoChrome && softBlur && "bg-[#060f1c]/72 backdrop-blur-xl",
              ),
        )}
      >
        {/* Lucine dietro i testi della nav (non sul layer FX globale). */}
        {!eventoChrome ? <NavXmasLights /> : null}
        {/*
          Mobile: flex brand | azioni (se usi grid 3 col con ul hidden, il chrome finisce in colonna 2 e overlap).
          Desktop: brand sx · link centro · chrome dx.
        */}
        <nav className="relative z-10 flex w-full items-center gap-2 px-3 py-2.5 sm:px-5 sm:py-3 lg:grid lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] lg:px-6">
          <div className="flex min-w-0 flex-1 items-center gap-1.5 sm:gap-2 lg:w-full lg:justify-self-start">
            <BrandMark navUnderline />
          </div>

          <ul className="hidden items-center justify-self-center gap-0.5 lg:flex">
            {eventoChrome ? (
              <>
                <li>
                  <SmartLink href={page("/")} className={navUnderlineClass(pathActive(pathname, page("/")))}>
                    <EventoNavIcon id="sito" />
                    Sito
                  </SmartLink>
                </li>
                <li aria-hidden className="mx-1.5 h-4 w-px shrink-0 bg-crema/20" />
                {eventoPrimary.map((l) => (
                  <li key={l.href}>
                    {l.locked ? (
                      <SoonNavItem
                        label={l.label}
                        soon={soon}
                        icon={<EventoNavIcon id={l.id} />}
                        className={cn(navUnderlineClass(false), "text-crema/45")}
                      />
                    ) : (
                      <SmartLink href={l.href} className={navUnderlineClass(eventoLinkActive(pathname, l.href, l.id, eventoSearch))}>
                        <EventoNavIcon id={l.id} />
                        {l.label}
                      </SmartLink>

                    )}
                  </li>
                ))}
                {eventoEventi.length ? (
                  <li>
                    <EventoEventiDrop items={eventoEventi} soon={soon} />
                  </li>
                ) : null}
              </>
            ) : (
              <>
                {NAV_DIRECT.map((l) => (
                  <li key={l.href}>
                    <SmartLink href={l.href} className={navUnderlineClass(pathActive(pathname, l.href))}>
                      <NavIcon labelKey={l.labelKey} className="size-3.5 shrink-0 opacity-75" />
                      {t(l.labelKey)}
                      {l.isNew && !navActivity.hasVisited(l.href) ? (
                        <SeasonLiveNavTag label={t("nav.new")} tone="mid" />
                      ) : isPromoHref(l.href) ? (
                        <PromoNavTag />
                      ) : null}
                    </SmartLink>
                  </li>
                ))}
                <li aria-hidden className="mx-1.5 h-4 w-px shrink-0 bg-crema/20" />
                {navGroups.map((g) => (
                  <li key={g.labelKey}>
                    <NavDrop
                      labelKey={g.labelKey}
                      links={g.links}
                      highStaff={highStaff}
                      eventoNavOpen={eventoNavOpen}
                      openBadgeTracks={staffAccess}
                      activityHas={navActivity.hasPath}
                      activityBadge={navActivity.badgeFor}
                      activityVisited={navActivity.hasVisited}
                      activitySeenAt={navActivity.seenAt}
                    />
                  </li>
                ))}
              </>
            )}
          </ul>

          <div className="flex shrink-0 items-center justify-self-end gap-1 sm:gap-1.5">
            {!eventoChrome ? <ContestNavPill /> : null}
            {!eventoChrome ? <McDirtSwitcher /> : null}
            <NavNotifBell />
            {/* Desktop: account in navbar. Mobile: solo nel menu hamburger. */}
            <UserMenu className="hidden lg:flex" />
            <button
              type="button"
              onClick={() => setOpen(true)}
              className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-crema/8 text-crema ring-1 ring-crema/15 transition-[transform,background-color,box-shadow] duration-200 ease-out hover:bg-crema/15 active:scale-[0.96] lg:hidden"
              aria-expanded={open}
              aria-controls="vc-menu"
              aria-label={t("nav.openMenu")}
            >
              <Menu className="size-[1.15rem]" strokeWidth={2.25} />
            </button>
          </div>
        </nav>
      </motion.header>

      <AnimatePresence>
        {open ? (
          <>
            <motion.button
              type="button"
              aria-label={t("nav.closeMenu")}
              className="fixed inset-0 z-[60] bg-ink/70 lg:hidden"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setOpen(false)}
            />
            <motion.aside
              id="vc-menu"
              role="dialog"
              aria-modal="true"
              aria-label={t("nav.menuAria")}
              className={cn(
                "fixed inset-y-0 left-0 z-[60] flex w-full flex-col bg-roast shadow-2xl sm:w-[20rem] sm:border-r sm:border-sand/12 lg:hidden",
                softBlur && "backdrop-blur-xl vc-ui-blur",
              )}
              initial={{ x: "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: "-100%" }}
              transition={{ type: "spring", stiffness: 420, damping: 40 }}
            >
              <div className="flex shrink-0 items-center justify-between gap-3 border-b border-sand/10 px-4 py-3.5">
                <span className="font-display text-xl font-semibold text-crema">{t("nav.menuTitle")}</span>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="inline-flex size-9 items-center justify-center rounded-lg text-crema/50 transition-colors hover:bg-crema/5 hover:text-crema"
                  aria-label={t("nav.closeMenu")}
                >
                  <X className="size-[1.15rem]" />
                </button>
              </div>

              <div className="min-h-0 flex-1 space-y-6 overflow-y-auto overscroll-contain px-4 py-5">
              {eventoChrome ? (
                <>
                  <motion.section
                    initial={{ opacity: 0, y: 16 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
                  >
                    <h3 className="mb-2 flex items-center gap-1.5 text-[0.65rem] font-semibold uppercase tracking-[0.22em] text-cyan-300/75">
                      Navigazione
                    </h3>
                    <ul className="grid grid-cols-2 gap-2">
                      <li>
                        <SmartLink
                          href={page("/")}
                          onClick={() => {
                            window.setTimeout(() => setOpen(false), 0);
                          }}
                          className="flex min-h-[3.1rem] flex-col items-center justify-center gap-1 rounded-2xl bg-crema/[0.05] px-2.5 py-2.5 text-center text-sm font-semibold leading-snug text-crema/90 ring-1 ring-sand/12 transition-[transform,background-color] duration-200 ease-out hover:bg-crema/10 active:scale-[0.98]"
                        >
                          <EventoNavIcon id="sito" />
                          Sito
                        </SmartLink>
                      </li>
                      {eventoPrimary.map((l) => {
                        const on = eventoLinkActive(pathname, l.href, l.id, eventoSearch);
                        const ico = <EventoNavIcon id={l.id} />;
                        return (
                          <li key={l.href}>
                            {l.locked ? (
                              <SoonNavItem
                                label={l.label}
                                soon={soon}
                                icon={ico}
                                className="min-h-[3.1rem] flex-col gap-1 rounded-2xl bg-crema/[0.05] px-2.5 py-2.5 text-center text-sm font-semibold leading-snug text-crema/45 ring-1 ring-sand/12"
                              />
                            ) : (
                              <SmartLink
                                href={l.href}
                                onClick={() => {
                                  window.setTimeout(() => setOpen(false), 0);
                                }}
                                className={cn(
                                  "flex min-h-[3.1rem] flex-col items-center justify-center gap-1 rounded-2xl px-2.5 py-2.5 text-center text-sm font-semibold leading-snug ring-1 transition-[transform,background-color,color] duration-200 ease-out active:scale-[0.98]",
                                  on
                                    ? "bg-cyan-400/15 text-cyan-100 ring-cyan-300/35"
                                    : "bg-crema/[0.05] text-crema/90 ring-sand/12 hover:bg-crema/10",
                                )}
                              >
                                {ico}
                                {l.label}
                              </SmartLink>
                            )}
                          </li>
                        );
                      })}

                    </ul>
                  </motion.section>
                  {eventoEventi.length ? (
                    <motion.section
                      initial={{ opacity: 0, y: 16 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
                    >
                      <h3 className="mb-2 flex items-center gap-1.5 text-[0.65rem] font-semibold uppercase tracking-[0.22em] text-cyan-300/75">
                        <Sparkles className="size-3 opacity-90" aria-hidden />
                        Eventi
                      </h3>
                      <ul className="grid grid-cols-2 gap-2">
                        {eventoEventi.map((l) => {
                          const on = eventoLinkActive(pathname, l.href, l.id, eventoSearch);
                          const ico = <EventoNavIcon id={l.id} />;
                          return (
                            <li key={l.href}>
                              {l.locked ? (
                                <SoonNavItem
                                  label={l.label}
                                  soon={soon}
                                  icon={ico}
                                  className="min-h-[3.1rem] flex-col gap-1 rounded-2xl bg-crema/[0.05] px-2.5 py-2.5 text-center text-sm font-semibold leading-snug text-crema/45 ring-1 ring-sand/12"
                                />
                              ) : (
                                <SmartLink
                                  href={l.href}
                                  onClick={() => {
                                    window.setTimeout(() => setOpen(false), 0);
                                  }}
                                  className={cn(
                                    "flex min-h-[3.1rem] flex-col items-center justify-center gap-1 rounded-2xl px-2.5 py-2.5 text-center text-sm font-semibold leading-snug ring-1 transition-[transform,background-color,color] duration-200 ease-out active:scale-[0.98]",
                                    on
                                      ? "bg-cyan-400/15 text-cyan-100 ring-cyan-300/35"
                                      : "bg-crema/[0.05] text-crema/90 ring-sand/12 hover:bg-crema/10",
                                  )}
                                >
                                  {ico}
                                  {l.label}
                                </SmartLink>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    </motion.section>
                  ) : null}
                </>
              ) : (
                navMobile.map((g, gi) => (
                <motion.section
                  key={g.labelKey}
                  initial={{ opacity: 0, y: 16 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.04 * gi, duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
                >
                  <h3 className="mb-2 flex items-center gap-1.5 text-[0.65rem] font-semibold uppercase tracking-[0.22em] text-caramel">
                    <NavIcon labelKey={g.labelKey} className="size-3 opacity-90" />
                    {t(g.labelKey)}
                  </h3>
                  <ul className="grid grid-cols-2 gap-2">
                    {g.links.map((l) => {
                      const on = pathActive(pathname, l.href);
                      const locked = linkLocked(l, highStaff, eventoNavOpen);
                      const live = seasonReady && !locked && seasonLiveUnseen(l, navActivity.seenAt);
                      const openBadge = !locked && navLinkOpenBadge(l, staffAccess);
                      const fresh = !locked && Boolean(l.isNew) && !navActivity.hasVisited(l.href);
                      const actBadge = !locked ? navActivity.badgeFor(l.href) : null;
                      const ico = <NavIcon labelKey={l.labelKey} className="size-3.5 shrink-0 opacity-75" />;
                      const dotTone = live || openBadge
                        ? "live"
                        : fresh
                          ? "mid"
                          : actBadge?.tone || (isPromoHref(l.href) ? "mid" : null);
                      return (
                      <li key={l.href}>
                          {locked ? (
                            <SoonNavItem
                              label={t(l.labelKey)}
                              soon={soon}
                              icon={ico}
                              className="min-h-[3.1rem] flex-col gap-1 rounded-2xl bg-crema/[0.05] px-2.5 py-2.5 text-center text-sm font-semibold leading-snug text-crema/45 ring-1 ring-sand/12"
                            />
                          ) : (
                        <SmartLink
                          href={l.href}
                          onClick={() => {
                            window.setTimeout(() => setOpen(false), 0);
                          }}
                              className={cn(
                                "relative flex min-h-[3.1rem] flex-col items-center justify-center gap-1 rounded-2xl px-2.5 py-2.5 text-center text-sm font-semibold leading-snug ring-1 transition-[transform,background-color,color] duration-200 ease-out active:scale-[0.98]",
                                on
                                  ? "bg-caramel/15 text-ember ring-caramel/35"
                                  : "bg-crema/[0.05] text-crema/90 ring-sand/12 hover:bg-crema/10",
                              )}
                            >
                              {ico}
                              {t(l.labelKey)}
                              {/* sul telefono niente etichette: solo un puntino discreto nell'angolo */}
                              {dotTone ? (
                                <span className="absolute right-2 top-2 flex size-2" aria-hidden>
                                  {dotTone === "live" ? <span className="absolute inline-flex size-full animate-ping rounded-full bg-ember/60" /> : null}
                                  <span
                                    className={cn(
                                      "relative inline-flex size-2 rounded-full",
                                      dotTone === "live" ? "bg-ember" : dotTone === "new" ? "bg-[#3fbf7f]" : "bg-[#ce38e9]",
                                    )}
                                  />
                                </span>
                              ) : null}
                        </SmartLink>
                          )}
                      </li>
                      );
                    })}
                  </ul>
                </motion.section>
              ))
              )}

              <motion.div
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.22, duration: 0.4 }}
              >
                <h3
                  className={cn(
                    "mb-2 text-[0.65rem] font-semibold uppercase tracking-[0.22em]",
                    eventoChrome ? "text-cyan-300/75" : "text-caramel",
                  )}
                >
                  {t("auth.account")}
                </h3>
                <MobileDrawerAccount
                  onClose={() => setOpen(false)}
                  activityHas={navActivity.hasPath}
                  activityBadge={navActivity.badgeFor}
                />
              </motion.div>
              </div>
            </motion.aside>
          </>
        ) : null}
      </AnimatePresence>
    </>
  );
}

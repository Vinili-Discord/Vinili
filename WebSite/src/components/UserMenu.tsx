"use client";

import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { BookOpen, CalendarDays, ChevronDown, Clapperboard, HandCoins, LayoutDashboard, ListChecks, LogOut, MessageSquareText, Sparkles, UserRound, Users } from "lucide-react";
import { DiscordMark } from "@/components/DiscordButton";
import { loadStaffAccess, staffAccountNavFor, type StaffAccess } from "@/lib/staff";
import { avatarUrl, displayName, useAuth } from "@/lib/auth";
import { useI18n } from "@/lib/i18n";
import { page } from "@/lib/site";
import { cn } from "@/lib/cn";
import { setChromeOpen } from "@/lib/chrome-open";
import { useCloseOnScroll } from "@/lib/use-close-on-scroll";
import { readViewAs, viewAsAllowedSticky } from "@/lib/view-as";
import { isEventoPublicWindowOpen } from "@/lib/evento-starwars";
import { Avatar } from "@/components/Avatar";
import { SoonLockedLabel } from "@/components/ui/Censored";
import { useNavActivityBadges } from "@/lib/nav-activity";
import { NavActivityBadge } from "./NavActivityBadge";
import { pickSeasonNavTone, SeasonLiveNavDot, SeasonLiveNavTag, useNavSeasonTick } from "./SeasonLiveNav";
import { ThemePrefRow } from "./ThemeToggle";
import { SmartLink } from "./SmartLink";

/** Come sito vecchio: Dashboard/Bacheca sbloccate solo a founder (o view-as). */
function canOpenDashBacheca(staff: StaffAccess | null, stickyOk: boolean) {
  /* in anteprima "Visualizza come" si vede il sito come quel ruolo: niente link da Founder */
  if (readViewAs()) return false;
  if (stickyOk) return true;
  return Boolean(staff?.isFounder || staff?.viewAsAllowed);
}

function SoonRow({ icon, label: _label, soon }: { icon: ReactNode; label: string; soon: string }) {
  void _label;
  return <SoonLockedLabel soon={soon} icon={icon} overlay />;
}

type UserMenuVariant = "default" | "minecraft";

/** Navbar: Accedi da ospite; avatar + menu account (profilo / dashboard / bacheca / tema / esci). */
export function UserMenu({ className, variant = "default" }: { className?: string; variant?: UserMenuVariant }) {
  const mc = variant === "minecraft";
  const { ready, user, token, login, logout, error } = useAuth();
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const uid = useId();
  const [staff, setStaff] = useState<StaffAccess | null>(null);
  const [stickyOk, setStickyOk] = useState(false);

  // "Area staff" come nel menu del sito vecchio: solo per chi è staff (lo decide il bot)
  useEffect(() => {
    if (mc || !token) return setStaff(null);
    let alive = true;
    loadStaffAccess(token).then((r) => alive && setStaff(r.ok ? r.data : null));
    return () => {
      alive = false;
    };
  }, [token, mc]);

  // sessionStorage solo dopo mount (evita hydration mismatch #418)
  useEffect(() => {
    setStickyOk(viewAsAllowedSticky());
  }, []);

  useEffect(() => {
    setChromeOpen(`account-${uid}`, open);
    return () => setChromeOpen(`account-${uid}`, false);
  }, [open, uid]);

  const closeMenu = useCallback(() => setOpen(false), []);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => !box.current?.contains(e.target as Node) && closeMenu();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && closeMenu();
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open, closeMenu]);

  // Solo click (niente hover): chiude automaticamente allo scroll
  useCloseOnScroll(open, closeMenu);

  /* Prima di qualsiasi return: altrimenti React #310 (hooks in più dopo login). */
  const { tick: seasonTick, ready: seasonReady } = useNavSeasonTick();
  const navActivity = useNavActivityBadges();
  void seasonTick;

  if (!ready && !user) {
    return (
      <span
        className={cn(mc ? "size-10 animate-pulse border-2 border-[#1a1a1a] bg-black/40" : "size-10 animate-pulse rounded-full bg-crema/10", className)}
        aria-hidden
      />
    );
  }

  if (!token) {
    return (
      <div className={cn("relative flex items-center gap-2", className)}>
        <button
          type="button"
          onClick={login}
          aria-label={t("auth.loginDiscord")}
          className={
            mc
              ? "mc-label mc-btn-grass inline-flex h-10 items-center gap-2 border-2 border-[#1a1a1a] px-3 text-[0.55rem] text-[#0a1a08] shadow-[inset_2px_2px_0_rgba(255,255,255,0.25),inset_-2px_-2px_0_rgba(0,0,0,0.25)] transition hover:brightness-110 active:scale-[0.97]"
              : "inline-flex h-10 items-center gap-2 rounded-full bg-[#5865f2] px-4 text-sm font-semibold text-white shadow-[0_8px_20px_-10px_rgba(88,101,242,0.9)] transition-[transform,filter] duration-200 ease-out hover:-translate-y-0.5 active:scale-[0.97]"
          }
        >
          <DiscordMark className="size-[1.15rem]" animated />{" "}
          <span className="hidden sm:inline">{t("auth.loginDiscord")}</span>
        </button>
        {error && (
          <p
            className={cn(
              "absolute right-0 top-full mt-2 w-56 px-3 py-2 text-xs",
              mc
                ? "border-2 border-[#1a1a1a] bg-[#1c1c1c] text-[#c8e8ff]/80"
                : "rounded-xl bg-roast text-crema/80 ring-1 ring-red-400/40",
            )}
          >
            {error}
          </p>
        )}
      </div>
    );
  }

  const dashOpen = canOpenDashBacheca(staff, stickyOk);
  const soon = t("auth.comingSoon");
  const eventoLive = seasonReady && isEventoPublicWindowOpen();
  const eventoOpen = isEventoPublicWindowOpen();
  const staffLinks = !mc && staff && user ? staffAccountNavFor(staff) : [];
  const staffBadges = staffLinks.map((x) => navActivity.badgeFor(x.href)).filter(Boolean);
  const accountTone = mc
    ? null
    : pickSeasonNavTone({
        live: eventoLive || staffBadges.some((b) => b?.tone === "live"),
        mid: staffBadges.some((b) => b?.tone === "mid"),
        activity: staffBadges.some((b) => b?.tone === "new"),
      });

  return (
    <div ref={box} className={cn("relative", className)}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label={t("auth.accountMenu")}
        /* come il menu account della dashboard: avatar, nome + @username, freccia */
        className={cn(
          "flex h-10 items-center gap-2 p-1 transition-[transform,background-color,box-shadow] duration-200 ease-out active:scale-[0.97] sm:pl-1 sm:pr-2",
          mc
            ? cn(
                "border-2 border-[#1a1a1a] bg-black/35",
                open ? "bg-[var(--mc-grass)]/20" : "hover:bg-black/50",
              )
            : cn(
                "rounded-xl ring-1",
                open ? "bg-crema/[0.07] ring-sand/25" : "ring-sand/10 hover:bg-crema/[0.05] hover:ring-sand/20",
              ),
        )}
      >
        {user ? (
          <Avatar userId={user.id} src={avatarUrl(user, 64)} name={displayName(user)} className="size-7" />
        ) : (
          <span className={cn("flex size-7 items-center justify-center", mc ? "border border-[#1a1a1a] bg-black/40" : "rounded-full bg-crema/10")}>
            <UserRound className="size-4" strokeWidth={2.25} />
          </span>
        )}
        <span className="hidden min-w-0 text-left leading-tight sm:block">
          <span className={cn("block max-w-[9rem] truncate", mc ? "mc-ui text-base text-[#c8e8ff]" : "text-[0.8rem] font-semibold text-crema")}>
            {user ? displayName(user) : t("auth.account")}
          </span>
          {user ? (
            <span className={cn("block max-w-[9rem] truncate", mc ? "mc-ui text-sm text-[#c8e8ff]/55" : "text-[0.68rem] text-crema/55")}>
              @{user.username}
            </span>
          ) : null}
        </span>
        {accountTone ? <SeasonLiveNavDot className="self-center" tone={accountTone} /> : null}
        <ChevronDown
          className={cn(
            "hidden size-3.5 shrink-0 transition sm:block",
            mc ? "text-[#c8e8ff]/55" : "text-crema/50",
            open && "rotate-180",
          )}
          aria-hidden
        />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -6, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.97 }}
            transition={{ duration: 0.18 }}
            className={cn(
              "absolute right-0 top-full z-[70] mt-2 max-h-[calc(100dvh-6rem)] w-64 origin-top-right overflow-y-auto p-1.5",
              mc
                ? "border-4 border-[#1a1a1a] bg-[#1c1c1c] shadow-[0_16px_40px_-12px_rgba(0,0,0,0.85)]"
                : "rounded-2xl bg-roast/95 shadow-[0_20px_50px_-20px_rgba(0,0,0,0.9)] ring-1 ring-sand/15 backdrop-blur-xl",
            )}
          >
            {user && (
              <div
                className={cn(
                  "mb-1 flex items-center gap-2.5 px-2.5 pb-2.5 pt-1.5",
                  mc ? "border-b-2 border-[#1a1a1a]" : "border-b border-sand/10",
                )}
              >
                <Avatar userId={user.id} src={avatarUrl(user, 64)} name={displayName(user)} className="size-9" />
                <div className="min-w-0">
                  <p className={cn("truncate", mc ? "mc-ui text-lg text-[#c8e8ff]" : "text-sm font-semibold text-crema")}>
                    {displayName(user)}
                  </p>
                  <p className={cn("truncate", mc ? "mc-ui text-sm text-[#c8e8ff]/55" : "text-xs text-crema/55")}>@{user.username}</p>
                </div>
              </div>
            )}

            {!mc ? (
              <>
                <SmartLink
                  href={page("/profilo/")}
                  onClick={() => window.setTimeout(() => setOpen(false), 0)}
                  className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm text-crema/80 transition-[transform,background-color,color] duration-150 ease-out hover:bg-crema/8 hover:text-crema active:scale-[0.98]"
                >
                  <UserRound className="size-4" /> {t("auth.profile")}
                </SmartLink>
                {eventoOpen ? (
                  <SmartLink
                    href={page("/evento/")}
                    onClick={() => window.setTimeout(() => setOpen(false), 0)}
                    className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm text-crema/80 transition-[transform,background-color,color] duration-150 ease-out hover:bg-crema/8 hover:text-crema active:scale-[0.98]"
                  >
                    <Sparkles className="size-4" /> {t("nav.evento")}
                    {eventoLive ? <SeasonLiveNavTag className="ml-auto" /> : null}
                  </SmartLink>
                ) : (
                  <SoonRow icon={<Sparkles className="size-4" />} label={t("nav.evento")} soon={soon} />
                )}
                {dashOpen ? (
                  <>
                    <SmartLink
                      href={page("/dashboard/")}
                      onClick={() => window.setTimeout(() => setOpen(false), 0)}
                      className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm text-crema/80 transition-[transform,background-color,color] duration-150 ease-out hover:bg-crema/8 hover:text-crema active:scale-[0.98]"
                    >
                      <LayoutDashboard className="size-4" /> {t("auth.dashboard")}
                    </SmartLink>
                    <SmartLink
                      href={page("/vetrina/")}
                      onClick={() => window.setTimeout(() => setOpen(false), 0)}
                      className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm text-crema/80 transition-[transform,background-color,color] duration-150 ease-out hover:bg-crema/8 hover:text-crema active:scale-[0.98]"
                    >
                      <MessageSquareText className="size-4" /> {t("auth.bacheca")}
                    </SmartLink>
                  </>
                ) : (
                  <>
                    <SoonRow icon={<LayoutDashboard className="size-4" />} label={t("auth.dashboard")} soon={soon} />
                    <SoonRow icon={<MessageSquareText className="size-4" />} label={t("auth.bacheca")} soon={soon} />
                  </>
                )}
                {staffLinks.length ? (
                  <>
                    <div className="my-1 border-t border-sand/10" />
                    <p className="px-3 pb-1 pt-1.5 text-[10px] font-semibold uppercase tracking-[0.2em] text-caramel">Area staff</p>
                    {staffLinks.map((x) => {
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
                      /* «Novità» su Vendite fino alla prima visita (sincronizzato sull'account) */
                      const fresh = x.id === "vendite" && navActivity.ready && !navActivity.hasVisited(x.href);
                      return (
                        <SmartLink
                          key={x.href}
                          href={x.href}
                          onClick={() => window.setTimeout(() => setOpen(false), 0)}
                          className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm text-crema/80 transition-[transform,background-color,color] duration-150 ease-out hover:bg-crema/8 hover:text-crema active:scale-[0.98]"
                        >
                          <Icon className="size-4" /> {x.label}
                          {fresh ? <SeasonLiveNavTag className="ml-auto" label={t("nav.new")} tone="mid" /> : <NavActivityBadge badge={navActivity.badgeFor(x.href)} />}
                        </SmartLink>
                      );
                    })}
                  </>
                ) : null}
              </>
            ) : null}

            <div className={cn("my-1", mc ? "border-t-2 border-[#1a1a1a]" : "border-t border-sand/10")} />
            <div className="px-2 py-1.5">
              <p
                className={cn(
                  "mb-1.5 px-1 uppercase tracking-[0.2em]",
                  mc ? "mc-label text-[0.55rem] text-[var(--mc-gold)]" : "text-[10px] font-semibold text-crema/40",
                )}
              >
                {t("auth.theme")}
              </p>
              <ThemePrefRow variant={mc ? "minecraft" : "default"} />
            </div>
            <div className={cn("my-1", mc ? "border-t-2 border-[#1a1a1a]" : "border-t border-sand/10")} />

            <button
              type="button"
              onClick={() => {
                setOpen(false);
                logout();
              }}
              className={cn(
                "flex w-full items-center gap-2 px-3 py-2 transition-[transform,background-color,color] duration-150 ease-out active:scale-[0.98]",
                mc
                  ? "mc-ui text-lg text-[#c8e8ff]/85 hover:bg-[var(--mc-nether)]/25 hover:text-[var(--mc-gold)]"
                  : "rounded-xl text-sm text-crema/80 hover:bg-crema/8 hover:text-red-300",
              )}
            >
              <LogOut className="size-4" /> {t("auth.logout")}
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

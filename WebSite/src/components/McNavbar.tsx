"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ChevronDown, LogOut, Menu, X } from "lucide-react";
import { DiscordMark } from "@/components/DiscordButton";
import { Avatar } from "@/components/Avatar";
import { useSitePathname } from "@/lib/locale-path";
import { MC_NAV_LINKS, mcHomeHref, mcNavHref } from "@/lib/mc-site";
import { cn } from "@/lib/cn";
import { setChromeOpen } from "@/lib/chrome-open";
import { useBodyScrollLock } from "@/lib/use-body-scroll-lock";
import { useAutoHideNav } from "@/lib/use-auto-hide-nav";
import { pressStart2p, silkscreen, vt323 } from "@/lib/fonts";
import { avatarUrl, displayName, useAuth } from "@/lib/auth";
import { useI18n } from "@/lib/i18n";
import { SmartLink } from "./SmartLink";
import { UserMenu } from "./UserMenu";
import { NavNotifBell } from "./NavNotifBell";
import { navUnderlineClass } from "./NavUnderline";
import { McDirtSwitcher } from "./McDirtSwitcher";
import { ThemePrefRow } from "./ThemeToggle";
import { useViewAsChrome } from "./view-as/ViewAsChrome";

function pathActive(pathname: string, match: (p: string) => boolean) {
  const p = pathname.endsWith("/") || pathname === "/" ? pathname : `${pathname}/`;
  return match(p === "//" ? "/" : p) || match(pathname);
}

/** Account nel drawer: avatar, nome e azioni, senza menu a comparsa tagliato in basso. */
function McDrawerAccount({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  const { ready, user, token, login, logout } = useAuth();
  const [open, setOpen] = useState(false);

  if (!ready && !user) {
    return <div className="h-16 w-full animate-pulse border-4 border-[#1a1a1a] bg-black/40" aria-hidden />;
  }

  if (!token) {
    return (
      <button
        type="button"
        onClick={() => {
          onClose();
          login();
        }}
        className="mc-label mc-btn-grass inline-flex h-12 w-full items-center justify-center gap-2 border-4 border-[#1a1a1a] px-3 text-[0.62rem] text-[#0a1a08] shadow-[inset_2px_2px_0_rgba(255,255,255,0.25),inset_-2px_-2px_0_rgba(0,0,0,0.25)]"
      >
        <DiscordMark className="size-4" animated />
        {t("auth.loginDiscord")}
      </button>
    );
  }

  return (
    <div className="overflow-hidden border-4 border-[#1a1a1a] bg-[#141414] shadow-[inset_2px_2px_0_rgba(255,255,255,0.06)]">
      <AnimatePresence initial={false}>
        {open ? (
          <motion.div
            key="mc-account-panel"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden"
          >
            <div className="space-y-3 border-b-4 border-[#1a1a1a] p-3">
              <div>
                <p className="mc-label mb-2 text-[0.55rem] text-[var(--mc-gold)]">{t("auth.theme")}</p>
                <ThemePrefRow variant="minecraft" />
              </div>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  logout();
                }}
                className="mc-ui inline-flex h-11 w-full items-center justify-center gap-2 border-2 border-[#1a1a1a] bg-[#2b2b2b] text-lg text-[#c8e8ff]"
              >
                <LogOut className="size-4" />
                {t("auth.logout")}
              </button>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={t("auth.accountMenu")}
        className={cn(
          "flex w-full items-center gap-2.5 px-2.5 py-2.5 text-left transition-colors",
          open ? "bg-[var(--mc-grass)]/15" : "hover:bg-white/[0.04]",
        )}
      >
        <span className="shrink-0 border-2 border-[#1a1a1a] bg-black p-0.5">
          {user ? (
            <Avatar
              userId={user.id}
              src={avatarUrl(user, 64)}
              name={displayName(user)}
              className="size-11 rounded-none"
            />
          ) : (
            <span className="block size-11 bg-black/40" />
          )}
        </span>
        <span className="min-w-0 flex-1 leading-tight">
          <span className="mc-label mb-1 block text-[0.55rem] text-[var(--mc-gold)]">{t("auth.account")}</span>
          <span className="mc-ui line-clamp-2 text-xl leading-[1.05] text-[#e8f0ff]">{user ? displayName(user) : t("auth.account")}</span>
          {user ? <span className="mc-ui block truncate text-base text-[#9fd4ff]">@{user.username}</span> : null}
        </span>
        <ChevronDown className={cn("size-4 shrink-0 text-[#c8e8ff]/70 transition", open ? "rotate-0" : "rotate-180")} aria-hidden />
      </button>
    </div>
  );
}

/** Navbar del sito Minecraft (store/shop): solo Negozio, Sanzioni, Appelli. */
export function McNavbar() {
  const pathname = useSitePathname() || "/";
  const { bar } = useViewAsChrome();
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const headerRef = useRef<HTMLElement>(null);
  const navHidden = useAutoHideNav(headerRef, open);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useBodyScrollLock(open);
  useEffect(() => {
    setChromeOpen("mobile-nav", open);
    return () => setChromeOpen("mobile-nav", false);
  }, [open]);
  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  return (
    <>
      <motion.header
        ref={headerRef}
        initial={{ y: -40, opacity: 0 }}
        animate={{ y: navHidden ? "-115%" : 0, opacity: 1 }}
        transition={{ duration: navHidden ? 0.45 : 0.35, ease: [0.22, 1, 0.36, 1] }}
        className={cn(
          `mc-store scheme-dark fixed inset-x-0 z-50 ${pressStart2p.variable} ${vt323.variable} ${silkscreen.variable}`,
          bar ? "top-[calc(var(--vc-titlebar-h,0px)+var(--vc-view-as-h,3.1rem))]" : "top-[var(--vc-titlebar-h,0px)]",
          scrolled
            ? "border-b border-[#1a1a1a] bg-[#1a1a1a]/95 shadow-[0_12px_40px_-18px_rgba(0,0,0,0.9)] backdrop-blur-xl"
            : "border-b border-transparent bg-transparent",
        )}
      >
        <nav className="relative z-10 flex w-full items-center gap-2 px-3 py-2.5 sm:px-5 sm:py-3 md:grid md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] md:px-6">
          <div className="flex min-w-0 flex-1 items-center md:w-full md:justify-self-start">
            <SmartLink
              href={mcNavHref(mcHomeHref())}
              className="flex min-w-0 items-center"
              aria-label="Homepage Minecraft"
              title="Homepage"
            >
              <img
                src="/images/logo-mc-v4.png"
                alt="Vinili"
                width={120}
                height={54}
                className="h-8 w-auto object-contain sm:h-9"
                style={{ imageRendering: "pixelated" }}
                decoding="async"
              />
            </SmartLink>
          </div>

          <ul className="hidden items-center justify-self-center gap-1 md:flex">
            {MC_NAV_LINKS.map((l) => {
              const active = pathActive(pathname, l.match);
              return (
                <li key={l.id}>
                  <SmartLink
                    href={mcNavHref(l.href)}
                    className={cn(
                      navUnderlineClass(active),
                      "mc-ui text-lg",
                      active ? "text-[var(--mc-gold)]" : "text-[#c8e8ff]/85",
                    )}
                  >
                    {l.label}
                  </SmartLink>
                </li>
              );
            })}
          </ul>

          <div className="ml-auto flex shrink-0 items-center justify-end gap-1.5 md:ml-0 md:w-full md:justify-self-end">
            <McDirtSwitcher />
            <NavNotifBell />
            <UserMenu variant="minecraft" className="hidden md:flex" />
            <button
              type="button"
              onClick={() => setOpen(true)}
              className="inline-flex size-10 items-center justify-center rounded-lg bg-black/30 text-[#c8e8ff] ring-1 ring-white/10 md:hidden"
              aria-label="Apri menu"
              aria-expanded={open}
            >
              <Menu className="size-5" />
            </button>
          </div>
        </nav>
      </motion.header>

      <AnimatePresence>
        {open ? (
          <>
            <motion.button
              type="button"
              aria-label="Chiudi menu"
              className="fixed inset-0 z-[75] bg-black/70 md:hidden"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setOpen(false)}
            />
            <motion.aside
              className={`mc-store fixed inset-y-0 right-0 z-[80] flex w-[min(100%,20rem)] flex-col border-l-4 border-[#1a1a1a] bg-[#1c1c1c] p-4 pb-[max(1rem,env(safe-area-inset-bottom))] md:hidden ${pressStart2p.variable} ${vt323.variable} ${silkscreen.variable}`}
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ type: "spring", stiffness: 380, damping: 36 }}
            >
              <div className="mb-4 flex items-center justify-between">
                <p className="mc-label text-[0.62rem] text-[var(--mc-gold)]">Menu Minecraft</p>
                <button type="button" onClick={() => setOpen(false)} className="rounded-lg p-2 text-[#c8e8ff]" aria-label="Chiudi">
                  <X className="size-5" />
                </button>
              </div>
              <ul className="min-h-0 flex-1 space-y-1 overflow-y-auto">
                {MC_NAV_LINKS.map((l) => {
                  const active = pathActive(pathname, l.match);
                  return (
                    <li key={l.id}>
                      <SmartLink
                        href={mcNavHref(l.href)}
                        onClick={() => setOpen(false)}
                        className={cn(
                          "mc-ui block rounded-lg px-3 py-3 text-xl ring-1 ring-white/10",
                          active ? "bg-[var(--mc-grass)]/25 text-[var(--mc-gold)]" : "bg-black/25 text-[#c8e8ff]",
                        )}
                      >
                        {l.label}
                      </SmartLink>
                    </li>
                  );
                })}
              </ul>
              <div className="mt-4 shrink-0 space-y-3 border-t-4 border-[#1a1a1a] pt-4">
                <div className="flex items-center gap-2">
                  <McDirtSwitcher />
                  <span className="mc-label text-[0.55rem] text-[#c8e8ff]/70">Sito Discord</span>
                </div>
                <McDrawerAccount onClose={() => setOpen(false)} />
              </div>
            </motion.aside>
          </>
        ) : null}
      </AnimatePresence>
    </>
  );
}

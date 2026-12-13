"use client";

import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { motion } from "motion/react";
import { useSitePathname } from "@/lib/locale-path";
import {
  BookOpen,
  CalendarDays,
  Clapperboard,
  HandCoins,
  ListChecks,
  ShieldCheck,
  Users,
  type LucideIcon,
} from "lucide-react";
import { Avatar } from "@/components/Avatar";
import { SmartLink } from "@/components/SmartLink";
import { useAuth } from "@/lib/auth";
import { cn } from "@/lib/cn";
import { page } from "@/lib/site";
import {
  canAccessGestione,
  canAccessInbox,
  canAccessPmShop,
  canAccessPuntiTolti,
  loadStaffAccess,
  staffNavFor,
  staffTabHref,
  type StaffAccess,
  type StaffPageId,
} from "@/lib/staff";

function staffTabIcon(id: string): LucideIcon {
  if (id === "seratafilm") return Clapperboard;
  if (id === "gestione") return Users;
  if (id === "compiti") return ListChecks;
  if (id === "pause") return CalendarDays;
  if (id === "vendite") return HandCoins;
  return BookOpen;
}

type StaffCtx = {
  token: string;
  access: StaffAccess;
  reload: () => void;
};

const Ctx = createContext<StaffCtx | null>(null);

export function useStaff(): StaffCtx {
  const v = useContext(Ctx);
  if (!v) throw new Error("useStaff fuori da StaffShell");
  return v;
}

/** Prima pagina staff consentita (nav), altrimenti guida. */
function staffFallbackHref(access: StaffAccess): string {
  const nav = staffNavFor(access);
  return nav[0]?.href || staffTabHref("guida");
}

type Props = {
  title: string;
  accent?: string;
  kicker?: string;
  text?: string;
  /** Compiti: richiede canCompiti dall'access API. */
  requireCompiti?: boolean;
  /** Shop premi Partner Manager. */
  requirePmShop?: boolean;
  /** Cronologia / review punti tolti. */
  requirePuntiTolti?: boolean;
  /** Inbox workflow (code review). */
  requireInbox?: boolean;
  /** Gestione pex/depex (High Staff / gestore PM). */
  requireGestione?: boolean;
  /** Tab attiva hub (`?t=`): evidenzia la voce nav corrispondente. */
  activeTab?: StaffPageId;
  children: React.ReactNode;
};

function loadingBody() {
  return (
    <div className="space-y-3" aria-label="Caricamento">
      <div className="h-10 animate-pulse rounded-2xl bg-crema/8" />
      <div className="h-40 animate-pulse rounded-2xl bg-crema/6" />
    </div>
  );
}

/** Shell densità-strumento: gate site-staff-access + nav laterale. Senza permesso → redirect, mai pagina deny. */
export function StaffShell({
  title,
  accent,
  kicker = "Area staff",
  text,
  requireCompiti,
  requirePmShop,
  requirePuntiTolti,
  requireInbox,
  requireGestione,
  activeTab,
  children,
}: Props) {
  const { ready, token } = useAuth();
  const router = useRouter();
  const pathname = useSitePathname() || "/staff/";
  const [access, setAccess] = useState<StaffAccess | null>(null);
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  const [redirecting, setRedirecting] = useState(false);

  useEffect(() => {
    if (!ready) return;
    if (!token) {
      setAccess(null);
      setLoading(false);
      return;
    }
    let alive = true;
    setLoading(true);
    loadStaffAccess(token).then((r) => {
      if (!alive) return;
      if (!r.ok) {
        setAccess(null);
        setLoading(false);
        return;
      }
      setAccess(r.data);
      setLoading(false);
    });
    return () => {
      alive = false;
    };
  }, [ready, token, tick]);

  const pageBlocked = useMemo(() => {
    if (!access) return false;
    if (requireCompiti && !access.canCompiti) return true;
    if (requirePmShop && !canAccessPmShop(access)) return true;
    if (requirePuntiTolti && !canAccessPuntiTolti(access)) return true;
    if (requireInbox && !canAccessInbox(access)) return true;
    if (requireGestione && !canAccessGestione(access)) return true;
    return false;
  }, [access, requireCompiti, requirePmShop, requirePuntiTolti, requireInbox, requireGestione]);

  /* Senza login / senza staff / pagina non consentita → esci subito (niente schermata deny). */
  useEffect(() => {
    if (!ready || loading) return;
    if (!token) {
      setRedirecting(true);
      router.replace(page("/"));
      return;
    }
    if (!access) {
      setRedirecting(true);
      router.replace(page("/"));
      return;
    }
    if (pageBlocked) {
      setRedirecting(true);
      router.replace(page(staffFallbackHref(access)));
    }
  }, [ready, loading, token, access, pageBlocked, router]);

  const nav = useMemo(() => (access && !pageBlocked ? staffNavFor(access) : []), [access, pageBlocked]);

  const pathNorm = pathname.replace(/\/+$/, "") || "/";
  const isActive = (item: { id: string; href: string }) => {
    if (item.id === "seratafilm") {
      return pathNorm === "/seratafilm" || pathNorm.startsWith("/seratafilm/");
    }
    if (activeTab) return item.id === activeTab;
    const h = item.href.replace(/\/+$/, "") || "/";
    if (h.startsWith("/staff")) return false;
    return pathNorm === h || pathNorm.startsWith(`${h}/`);
  };

  const gatedOut = !ready || loading || redirecting || !token || !access || pageBlocked;

  let body: React.ReactNode;
  if (gatedOut) {
    body = loadingBody();
  } else {
    body = <Ctx.Provider value={{ token, access, reload: () => setTick((n) => n + 1) }}>{children}</Ctx.Provider>;
  }

  return (
    <div className="mx-auto max-w-6xl px-4 pb-20 pt-28 sm:px-6 sm:pt-32">
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4 border-b border-sand/10 pb-5">
        <div>
          <p className="text-[0.7rem] font-semibold uppercase tracking-[0.28em] text-caramel">{kicker}</p>
          <h1 className="mt-1 font-display text-3xl font-semibold lining-nums sm:text-4xl">
            {title}
            {accent ? <span className="italic text-sand"> {accent}</span> : null}
          </h1>
          {text ? <p className="mt-1.5 max-w-2xl text-sm text-crema/60">{text}</p> : null}
        </div>
        {access && !pageBlocked ? (
          <div className="flex items-center gap-2.5 rounded-2xl bg-roast/60 px-3 py-2 ring-1 ring-sand/12">
            <Avatar
              userId={access.identity.userId}
              src={access.identity.avatarUrl}
              name={access.identity.displayName}
              className="size-8 text-xs"
            />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-crema">{access.identity.displayName}</p>
              <p className="flex items-center gap-1 text-[0.7rem] text-crema/45">
                <ShieldCheck className="size-3 text-ember" />
                {access.isHighStaff ? "High Staff" : "Staff"}
              </p>
            </div>
          </div>
        ) : null}
      </header>

      {nav.length ? (
        <div className="mb-6">
          <nav
            aria-label="Navigazione staff"
            role="tablist"
            className="flex w-full gap-1 rounded-2xl bg-crema/[0.04] p-1.5 ring-1 ring-sand/15"
          >
            {nav.map((item) => {
              const on = isActive(item);
              const Icon = staffTabIcon(item.id);
              return (
                <SmartLink
                  key={item.id}
                  href={item.href}
                  role="tab"
                  aria-selected={on}
                  className={cn(
                    "relative flex min-w-0 flex-1 items-center justify-center gap-1.5 rounded-xl px-2 py-2.5 text-xs font-semibold transition-colors sm:gap-2 sm:px-3 sm:text-sm",
                    on ? "text-crema" : "text-crema/55 hover:text-crema",
                  )}
                >
                  {on ? (
                    <motion.span
                      layoutId="staff-shell-tab"
                      className="absolute inset-0 rounded-xl bg-gradient-to-br from-caramel/25 to-ember/10 ring-1 ring-caramel/40 shadow-[0_0_28px_-10px_var(--color-caramel)]"
                      transition={{ type: "spring", stiffness: 420, damping: 34 }}
                    />
                  ) : null}
                  {/* niente badge qui: «Nuova settimana» resta solo nel menu account */}
                  <Icon className="relative size-4 shrink-0" aria-hidden />
                  <span className="relative truncate">{item.label}</span>
                </SmartLink>
              );
            })}
          </nav>
        </div>
      ) : null}

      <div className="min-w-0">{body}</div>
    </div>
  );
}

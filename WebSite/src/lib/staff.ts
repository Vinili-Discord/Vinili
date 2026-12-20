// Area staff: gate GET /webhooks/site-staff-access (+ flag permessi per nav e pagine).
// Handler: Vinili/Utils/Web/siteStaffAccessApi.js

import { page } from "@/lib/site";

export type StaffIdentity = {
  userId: string;
  displayName: string;
  username: string;
  avatarUrl: string;
};

export type StaffAccess = {
  ok: true;
  canManage: boolean;
  isHighStaff: boolean;
  /** Ladder staff (Helper→Founder): con PM archiviato, per nascondere badge candidature basta anche Blogger. */
  hasStaffTrack?: boolean;
  isPm: boolean;
  isBlogger?: boolean;
  isPmGestore: boolean;
  canManagePm: boolean;
  canCompiti: boolean;
  canConfessionale: boolean;
  canViewResoconti: boolean;
  canViewPmPointsRemoved: boolean;
  canReviewPmPointsRemoved: boolean;
  candidatureReview: boolean;
  appelliReview: boolean;
  director: boolean;
  isFounder?: boolean;
  viewAsAllowed?: boolean;
  identity: StaffIdentity;
  permissions?: Record<string, boolean>;
};

/** Tab hub `/staff/?t=` (strumenti + sezioni path collassate). */
export type StaffPageId =
  | "profilo"
  | "pm"
  | "punti-tolti"
  | "notifiche"
  | "guida"
  | "gestione"
  | "compiti"
  | "vendite"
  | "pause";

export type StaffNavItem = {
  id: StaffPageId | "seratafilm";
  href: string;
  label: string;
  hint: string;
  /** Se impostato, il link compare solo con quel flag true su StaffAccess. */
  need?: keyof StaffAccess;
  /** Compare se almeno uno dei flag è true. */
  needAny?: (keyof StaffAccess)[];
  /** Solo menu account (navbar / drawer), non nella sidebar StaffShell. */
  accountMenuOnly?: boolean;
};

/** Href tab hub staff (`/staff/` o `/staff/?t=…`). */
export function staffTabHref(id: StaffPageId): string {
  if (id === "profilo") return page("/staff/");
  return page(`/staff/?t=${id}`);
}

/** Programma Partner Manager archiviato sul server Vinili (shop PM / punti tolti / candidature). */
export const PARTNER_MANAGER_PROGRAM_ENABLED = false;

/** Nav area staff (strumenti profilo/PM/punti/notifiche via `?t=`, non in sidebar). */
export const STAFF_NAV: StaffNavItem[] = [
  { id: "guida", href: staffTabHref("guida"), label: "Guida", hint: "Manualistica staff" },
  {
    id: "gestione",
    href: staffTabHref("gestione"),
    label: "Gestione",
    hint: "Pex / depex staff",
    needAny: PARTNER_MANAGER_PROGRAM_ENABLED ? ["canManage", "canManagePm"] : ["canManage"],
  },
  { id: "compiti", href: staffTabHref("compiti"), label: "Compiti", hint: "Compiti settimanali", need: "canCompiti" },
  /* Referral + Ordini insieme: lo staff vede il suo referral, l'High Staff anche ordini/sponsor/VIP (Director escluso) */
  {
    id: "vendite",
    href: staffTabHref("vendite"),
    label: "Vendite",
    hint: "Referral, pagamenti e sponsor",
    needAny: ["canCompiti", "isHighStaff", "hasStaffTrack"],
  },
  /* Pause: ladder (+ PM se programma attivo). Non i soli Blogger. */
  {
    id: "pause",
    href: staffTabHref("pause"),
    label: "Pause",
    hint: "Calendario pause",
    needAny: PARTNER_MANAGER_PROGRAM_ENABLED
      ? ["canCompiti", "isPm", "isHighStaff"]
      : ["canCompiti", "isHighStaff"],
  },
  {
    id: "seratafilm",
    href: page("/seratafilm/"),
    label: "Serata Film",
    hint: "Serata cinema dello staff",
    need: "canCompiti",
    accountMenuOnly: true,
  },
];

export function canAccessGestione(access: StaffAccess): boolean {
  if (!PARTNER_MANAGER_PROGRAM_ENABLED) return Boolean(access.canManage);
  return Boolean(access.canManage || access.canManagePm);
}

export function canAccessPmShop(_access: StaffAccess): boolean {
  if (!PARTNER_MANAGER_PROGRAM_ENABLED) return false;
  return Boolean(_access.isPm || _access.isHighStaff);
}

export function canAccessPuntiTolti(_access: StaffAccess): boolean {
  if (!PARTNER_MANAGER_PROGRAM_ENABLED) return false;
  return Boolean(_access.canViewPmPointsRemoved || _access.isPm || _access.isHighStaff);
}

export function canAccessInbox(access: StaffAccess): boolean {
  return Boolean(
    access.candidatureReview || access.appelliReview || access.isHighStaff || access.canViewResoconti,
  );
}

type Res<T> = { ok: true; data: T } | { ok: false; message: string; status?: number; error?: string };

export async function loadStaffAccess(token: string): Promise<Res<StaffAccess>> {
  try {
    const r = await fetch("/webhooks/site-staff-access", {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
      cache: "no-store",
      credentials: "same-origin",
    });
    const data = (await r.json().catch(() => null)) as Partial<StaffAccess> & {
      ok?: boolean;
      message?: string;
      error?: string;
      staff?: boolean;
      highStaff?: boolean;
    } | null;
    if (!r.ok || !data?.ok) {
      return {
        ok: false,
        status: r.status,
        error: String(data?.error || ""),
        message:
          String(data?.message || "").trim() ||
          (r.status === 401
            ? "Accedi con Discord per continuare."
            : r.status === 403
              ? "Questa area è riservata allo staff del server Vinili."
              : "Accesso staff non disponibile."),
      };
    }
    const perms = (data.permissions || {}) as Record<string, boolean>;
    const isHighStaff = Boolean(data.isHighStaff ?? data.highStaff ?? perms.highStaff);
    const canManage = Boolean(data.canManage ?? perms.canManage ?? isHighStaff);
    const canCompiti = Boolean(
      Object.prototype.hasOwnProperty.call(data, "canCompiti")
        ? data.canCompiti
        : Object.prototype.hasOwnProperty.call(perms, "canCompiti")
          ? perms.canCompiti
          : false,
    );
    const identity = data.identity || {
      userId: "",
      displayName: "Staff",
      username: "",
      avatarUrl: "",
    };
    return {
      ok: true,
      data: {
        ok: true,
        canManage,
        isHighStaff,
        hasStaffTrack:
          data.hasStaffTrack != null || perms.hasStaffTrack != null
            ? Boolean(data.hasStaffTrack ?? perms.hasStaffTrack)
            : /* fallback pre-deploy API */ Boolean((data.canCompiti ?? perms.canCompiti) || isHighStaff),
        isPm: Boolean(data.isPm ?? perms.isPm),
        isBlogger: Boolean(data.isBlogger ?? perms.isBlogger),
        isPmGestore: Boolean(data.isPmGestore ?? perms.isPmGestore),
        canManagePm: Boolean(data.canManagePm ?? perms.canManagePm),
        canCompiti,
        canConfessionale: Boolean(data.canConfessionale ?? perms.canConfessionale),
        canViewResoconti: Boolean(data.canViewResoconti ?? perms.canViewResoconti),
        canViewPmPointsRemoved: Boolean(data.canViewPmPointsRemoved ?? perms.canViewPmPointsRemoved),
        canReviewPmPointsRemoved: Boolean(data.canReviewPmPointsRemoved ?? perms.canReviewPmPointsRemoved),
        candidatureReview: Boolean(data.candidatureReview ?? perms.candidatureReview),
        appelliReview: Boolean(data.appelliReview ?? perms.appelliReview),
        director: Boolean(data.director ?? perms.director),
        isFounder: Boolean(data.isFounder),
        viewAsAllowed: Boolean(data.viewAsAllowed),
        identity: {
          userId: String(identity.userId || ""),
          displayName: String(identity.displayName || "Staff").trim() || "Staff",
          username: String(identity.username || ""),
          avatarUrl: String(identity.avatarUrl || ""),
        },
        permissions: perms,
      },
    };
  } catch {
    return { ok: false, message: "Rete non disponibile. Riprova." };
  }
}

function staffNavAllowed(access: StaffAccess, item: StaffNavItem): boolean {
  if (item.needAny?.length) return item.needAny.some((k) => Boolean(access[k]));
  if (!item.need) return true;
  return Boolean(access[item.need]);
}

/** Sidebar StaffShell (senza voci accountMenuOnly). */
export function staffNavFor(access: StaffAccess): StaffNavItem[] {
  return STAFF_NAV.filter((item) => !item.accountMenuOnly && staffNavAllowed(access, item));
}

/** Menu account (navbar / drawer mobile): include anche Serata Film ecc. */
export function staffAccountNavFor(access: StaffAccess): StaffNavItem[] {
  return STAFF_NAV.filter((item) => staffNavAllowed(access, item));
}

export type ApiRes<T> = Res<T>;

export async function staffFetch<T>(
  path: string,
  token: string,
  init: { method?: string; body?: unknown } = {},
): Promise<Res<T>> {
  try {
    const r = await fetch(path, {
      method: init.method || "GET",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
        ...(init.body != null ? { "Content-Type": "application/json" } : {}),
      },
      body: init.body != null ? JSON.stringify(init.body) : undefined,
      cache: "no-store",
      credentials: "same-origin",
    });
    const data = (await r.json().catch(() => null)) as (T & { ok?: boolean; message?: string; error?: string }) | null;
    if (!r.ok || data?.ok === false) {
      return {
        ok: false,
        status: r.status,
        error: String(data?.error || ""),
        message: String(data?.message || "").trim() || `Errore ${r.status}`,
      };
    }
    return { ok: true, data: data as T };
  } catch {
    return { ok: false, message: "Rete non disponibile. Riprova." };
  }
}

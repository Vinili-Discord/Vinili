// Gestione staff: GET/POST /webhooks/site-staff-manage
// Handler: Vinili/Utils/Web/siteStaffManageApi.js — UI: staff-manage-page.js

import { staffFetch, type ApiRes } from "./staff";

const BASE = "/webhooks/site-staff-manage";

export const MANAGE_REASON_MIN = 3;
export const MANAGE_REASON_MAX = 500;

export type ManageIdentity = {
  userId: string;
  displayName: string;
  username?: string;
  avatarUrl?: string;
};

export type ManageRosterMember = ManageIdentity & {
  onPause?: boolean;
  isNew?: boolean;
  isPmOnly?: boolean;
  profileKind?: string;
  positive?: number;
  negative?: number;
  warn?: number;
};

export type ManageSection = {
  roleId?: string;
  roleLabel: string;
  color?: string;
  members: ManageRosterMember[];
};

export type ManageReasonEntry = { id: number; text: string };

export type ManageProspectChoice = {
  id: string;
  label: string;
  fromLabel?: string;
  roleId?: string;
  roleLabel?: string;
};

export type ManageMemberDetail = ManageIdentity & {
  displayRoleLabel?: string;
  profileKind?: string;
  isPmOnly?: boolean;
  isProspect?: boolean;
  isPm?: boolean;
  onPause?: boolean;
  ladderRoleLabel?: string | null;
  pexTargetLabel?: string | null;
  depexTargetLabel?: string | null;
  canPex?: boolean;
  canPexProspect?: boolean;
  prospectPexChoices?: ManageProspectChoice[];
  canPexPm?: boolean;
  canPexBlogger?: boolean;
  canDepexLadder?: boolean;
  canDepexPm?: boolean;
  canDepexBlogger?: boolean;
  canDepexFull?: boolean;
  isBlogger?: boolean;
  isBloggerOnly?: boolean;
  careerRankBlocked?: boolean;
  careerRankBlockMessage?: string | null;
  viewerIsFounder?: boolean;
  valutazioni?: {
    positive: number;
    negative: number;
    positiveEntries?: ManageReasonEntry[];
    negativeEntries?: ManageReasonEntry[];
  };
  warn?: { count: number; entries?: ManageReasonEntry[] };
  partner?: {
    pointsEarned?: number;
    pointsSpendable?: number;
    redeemSpend?: number;
    partnerCount?: number;
  };
  pause?: {
    onPause?: boolean;
    summary?: {
      pendingPause?: { id?: string; status?: string; statusLabel?: string } | null;
      activePause?: { id?: string; status?: string; statusLabel?: string } | null;
    };
  } | null;
};

export type ManagePayload = {
  ok: true;
  canManage: boolean;
  readOnly?: boolean;
  selfService?: boolean;
  selfActions?: string[];
  pmManageOnly?: boolean;
  viewer: ManageIdentity;
  counts?: { total?: number; onPause?: number; pm?: number };
  sections: ManageSection[];
  member: ManageMemberDetail | null;
  actions: string[];
};

export type ManageAction =
  | "pex"
  | "pex_pm"
  | "pex_blogger"
  | "pex_staff"
  | "pex_admin"
  | "pex_manager"
  | "restore_leave"
  | "depex"
  | "depex_pm"
  | "depex_blogger"
  | "depex_full"
  | "val_pos"
  | "val_neg"
  | "val_pos_rm"
  | "val_neg_rm"
  | "warn_add"
  | "warn_rm"
  | "pause_accept"
  | "pause_reject"
  | "pause_cancel";

export function loadManage(
  token: string,
  opts: { userId?: string; roster?: 0 | 1; fresh?: boolean } = {},
): Promise<ApiRes<ManagePayload>> {
  const q = new URLSearchParams();
  if (opts.userId) q.set("userId", opts.userId);
  if (opts.roster === 0) q.set("roster", "0");
  if (opts.fresh) q.set("fresh", "1");
  const qs = q.toString();
  return staffFetch<ManagePayload>(`${BASE}${qs ? `?${qs}` : ""}`, token);
}

export function postManage(
  token: string,
  body: {
    action: ManageAction | string;
    userId: string;
    reason?: string;
    removeId?: number;
    pauseId?: string;
  },
): Promise<ApiRes<{ ok: true; message?: string; member?: ManageMemberDetail }>> {
  return staffFetch(`${BASE}`, token, { method: "POST", body });
}

export const ACTION_LABELS: Record<string, string> = {
  pex: "Pex",
  pex_pm: "Pex → Partner Manager",
  pex_blogger: "Pex → Blogger",
  pex_staff: "Pex → Discord Staff",
  pex_admin: "Pex → Admin",
  pex_manager: "Pex → Manager",
  restore_leave: "Ripristina dopo uscita",
  depex: "Depex (scala)",
  depex_pm: "Depex Partner Manager",
  depex_blogger: "Depex Blogger",
  depex_full: "Depex completo",
  val_pos: "Valutazione +",
  val_neg: "Valutazione −",
  warn_add: "Warn staff",
  pause_accept: "Accetta pausa",
  pause_reject: "Rifiuta pausa",
  pause_cancel: "Annulla pausa",
};

// Cronologia pex/depex: GET /webhooks/site-staff-organico (pexHistory), anche quelli vecchi importati dal canale.
export type PexHistoryItem = {
  kind: "pex" | "depex";
  userId: string;
  displayName: string;
  username?: string;
  avatarUrl?: string;
  fromRole?: string;
  toRole?: string;
  reason?: string | null;
  actorId?: string | null;
  actorName?: string | null;
  imported?: boolean;
  dateIso?: string | null;
  dateLabel?: string | null;
  /** Depex automatico uscita server: si può ripristinare subito da Gestione. */
  canRestoreLeave?: boolean;
  restoreRoleId?: string | null;
  restoreRoleLabel?: string | null;
};

export type PexHistoryPayload = {
  ok: true;
  pexHistory: PexHistoryItem[];
  historyStats?: { total: number; pexCount: number; depexCount: number } | null;
};

export function loadPexHistory(token: string, userId?: string | null) {
  const qs = userId ? `?userId=${encodeURIComponent(userId)}` : "";
  return staffFetch<PexHistoryPayload>(`/webhooks/site-staff-organico${qs}`, token);
}

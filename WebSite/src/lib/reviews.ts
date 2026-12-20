// Recensioni: /webhooks/site-reviews (GET ?kind=server|staff|bot|minecraft, POST, DELETE /:id, POST /:id/like, POST /:id/server-reply)
// Regole del bot: testo 12–1200 caratteri, voto 1–5, una recensione per tipo (e per staffer+scope) che si può aggiornare,
// niente like alla propria, risposta "del locale" solo con il permesso (o lo staffer recensito).

import { networkBotMcUnlocked } from "@/lib/site";

export type ReviewKind = "server" | "staff" | "bot" | "minecraft";
export type StaffScope = "discord" | "minecraft";

export type ReviewKindInfo = { id: ReviewKind; label: string; hint: string };

/** Tutte le sotto-voci Network (anche quelle ancora nascoste al pubblico). */
export const NETWORK_KINDS_ALL: ReviewKindInfo[] = [
  { id: "server", label: "Server", hint: "Com'è stare sul Discord" },
  { id: "bot", label: "Bot", hint: "Com'è usare Vinili" },
  { id: "minecraft", label: "Minecraft", hint: "Com'è sul server MC" },
];

/** Sotto-voci Network visibili (Bot/MC: pubblici o high staff). */
export function networkKindsFor(highStaff?: boolean | null): ReviewKindInfo[] {
  return NETWORK_KINDS_ALL.filter((k) => k.id === "server" || networkBotMcUnlocked(highStaff));
}

/** @deprecated preferisci `networkKindsFor(highStaff)` */
export const NETWORK_KINDS: ReviewKindInfo[] = networkKindsFor(false);

export function reviewTabsFor(_highStaff?: boolean | null): { id: "network" | "staff"; label: string; hint: string }[] {
  return [
    { id: "network", label: "Network", hint: "Il nostro network" },
    { id: "staff", label: "Lo staff", hint: "Chi ti ha aiutato" },
  ];
}

/** @deprecated preferisci `reviewTabsFor(highStaff)` */
export const REVIEW_TABS = reviewTabsFor(false);

/** @deprecated usa NETWORK_KINDS + REVIEW_TABS */
export const KINDS: ReviewKindInfo[] = [
  { id: "server", label: "Il server", hint: "Com'è stare nel server" },
  { id: "staff", label: "Lo staff", hint: "Chi ti ha aiutato" },
];

export const BOT_KINDS: ReviewKindInfo[] = [{ id: "bot", label: "Il bot", hint: "Com'è usare Vinili" }];

export type Review = {
  id: string;
  kind: ReviewKind;
  userId: string;
  staffUserId: string | null;
  staffScope?: StaffScope | null;
  rating: number;
  content: string;
  authorName: string;
  authorAvatarUrl?: string;
  staffName?: string;
  staffAvatarUrl?: string;
  createdAt: string;
  updatedAt?: string;
  likeCount: number;
  likedByViewer: boolean;
  serverReply?: { content: string; updatedAt?: string } | null;
};

export type Staffer = { id: string; name: string; avatarUrl?: string; scopes?: StaffScope[] };

export type Viewer = {
  id: string;
  name: string;
  canReplyAsServer: boolean;
  canWriteStaffReview: boolean;
  serverReview: Review | null;
  botReview: Review | null;
  minecraftReview?: Review | null;
  staffReviews: Review[];
} | null;

export type ReviewsData = { reviews: Review[]; staffers: Staffer[]; viewer: Viewer; externalUrl?: string };

const auth = (token?: string | null): HeadersInit => (token ? { Authorization: `Bearer ${token}` } : {});

export async function loadReviews(kind: ReviewKind, token?: string | null, origin = ""): Promise<ReviewsData | null> {
  try {
    const r = await fetch(`${origin}/webhooks/site-reviews?kind=${kind}`, { cache: "no-store", headers: auth(token) });
    const j = await r.json();
    if (!j?.ok) return null;
    return { reviews: j.reviews?.[kind] ?? [], staffers: j.staffers ?? [], viewer: j.viewer ?? null, externalUrl: j.externalReviewsUrl || undefined };
  } catch {
    return null;
  }
}

type Result<T = object> = ({ ok: true } & T) | { ok: false; message: string };

async function call<T>(url: string, token: string, init: RequestInit): Promise<Result<T>> {
  try {
    const r = await fetch(url, { ...init, headers: { ...auth(token), "Content-Type": "application/json" } });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j?.ok === false) return { ok: false, message: j?.message || `Errore ${r.status}` };
    return { ok: true, ...(j as T) };
  } catch {
    return { ok: false, message: "Connessione non riuscita, riprova." };
  }
}

export const submitReview = (
  token: string,
  body: { kind: ReviewKind; rating: number; content: string; staffUserId?: string; staffScope?: StaffScope },
) => call<{ message?: string }>("/webhooks/site-reviews", token, { method: "POST", body: JSON.stringify({ ...body, contentLang: "it" }) });

export const deleteReview = (token: string, id: string) => call(`/webhooks/site-reviews/${encodeURIComponent(id)}`, token, { method: "DELETE" });

export const toggleLike = (token: string, id: string) =>
  call<{ liked: boolean; likeCount: number }>(`/webhooks/site-reviews/${encodeURIComponent(id)}/like`, token, { method: "POST", body: "{}" });

export const replyAsServer = (token: string, id: string, content: string) =>
  call(`/webhooks/site-reviews/${encodeURIComponent(id)}/server-reply`, token, { method: "POST", body: JSON.stringify({ content }) });

export const MIN_LEN = 12;
export const MAX_LEN = 1200;
export const REPLY_MIN = 8;

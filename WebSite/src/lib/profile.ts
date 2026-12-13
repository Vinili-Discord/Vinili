// Profilo utente: GET /webhooks/site-users?board=profile&userId=… (handler Vinili/Utils/Web/siteUsersLeaderboardApi.js)
// La card +rank è una GIF generata da /webhooks/site-rank-card-public?userId=…
// Le impostazioni (compleanno, privacy, reazioni…) stanno in Personalizza, non qui.

import { apiUrl } from "./api";
import { readableGuildName } from "./discord-fancy-text";
import { normalizeLevelsSim, type LevelsSimConfig } from "./levelSim";

export type DiscordRole = { id: string; name: string; color?: string; emoji?: string; iconUrl?: string };
export type SharedMember = { id: string; username?: string; displayName?: string; avatarUrl?: string; isOwner?: boolean };
export type CustomRole = DiscordRole & { color2?: string; colorMode?: "solid" | "gradient"; createdAt?: string; memberCount?: number; sharedMembers?: SharedMember[] };
export type CustomVoice = { id: string; name: string; emoji?: string; createdAt?: string; memberCount?: number; sharedMembers?: SharedMember[] };
export type Birthday = { day: number; month: number; birthYear?: number; showAge?: boolean; isToday?: boolean; age?: number; label?: string };
export type MultiplierSource = { key: string; label: string; type: string; multiplier: number; color?: string; active?: boolean; applied?: boolean };
export type Candy = { id: string; name: string; thumbUrl: string; silhouetteUrl: string; owned: boolean };

export type ProfileData = {
  userId: string;
  username: string;
  displayName: string;
  avatarUrl?: string;
  joinedAt?: string;
  inGuild: boolean;
  roles: DiscordRole[];
  birthday: Birthday | null;
  custom: { role: CustomRole | null; secondaryRole: CustomRole | null; voice: CustomVoice | null };
  multiplier: number;
  multiplierSources: MultiplierSource[];
  /** Tassi/curva/catalogo per il calcolatore (dal bot; fallback locale se assente). */
  levelsSim: LevelsSimConfig;
  candy: { visible: boolean; ownedCount: number; total: number; items: Candy[] } | null;
  level: { rank?: number; level: number; exp: number; currentLevelExp: number; nextLevelExp: number; progressPercent: number } | null;
  weekly: { rank?: number; weeklyExp: number } | null;
  messages: { rank?: number; messagesTotal: number; messagesWeekly: number; messagesDaily: number } | null;
  voice: { rank?: number; voiceTotalSeconds: number; voiceWeeklySeconds: number; voiceDailySeconds: number } | null;
  minigames: { rank?: number; minigameTotalExp: number; minigameWeeklyExp: number; bestStreak: number; currentStreak: number } | null;
};

export type ProfileResult = { status: "ok"; data: ProfileData } | { status: "notfound" } | { status: "error" };

export const isUserId = (s: string | null | undefined): s is string => !!s && /^\d{17,20}$/.test(s);

/** Ruoli "separatore" del server (es. "ㅤㅤ・BADGEs・ㅤㅤ"): non sono ruoli veri. */
const isSeparator = (name: string) => /^[\sㅤㅤ]*[・•·-]/.test(name) || /ㅤ{2,}/.test(name);
export const cleanRole = (n: string) => n.replace(/^[\s ]*(?:༄|✦|✧|★|☆|◆|◇|•|·|❖|✵)+[\s ]*/u, "").trim() || n;

export async function loadProfile(userId: string, origin = "", token = ""): Promise<ProfileResult> {
  try {
    const q = new URLSearchParams({ board: "profile", userId, perPage: "1" });
    const headers: Record<string, string> = { Accept: "application/json" };
    if (token) headers.Authorization = `Bearer ${token}`;
    const r = await fetch(`${origin}/webhooks/site-users?${q}`, {
      cache: "no-store",
      credentials: "same-origin",
      headers,
    });
    if (!r.ok) return { status: "error" };
    const j = await r.json();
    if (!j?.ok) return { status: "error" };
    if (j.notFound || !j.profile) return { status: "notfound" };
    const p = j.profile;
    const rows = j.rows && typeof j.rows === "object" ? j.rows : {};
    const cp = p.customProfile || {};
    const hc = p.halloweenCandy;
    return {
      status: "ok",
      data: {
        userId: String(p.userId || userId),
        username: String(p.username || rows.level?.username || ""),
        displayName: String(p.displayName || rows.level?.displayName || p.username || "Utente"),
        avatarUrl: p.avatarUrl || rows.level?.avatarUrl || undefined,
        joinedAt: p.joinedAt || undefined,
        inGuild: j.inGuild !== false && p.inGuild !== false,
        roles: (Array.isArray(p.roles) ? p.roles : []).filter((x: DiscordRole) => x?.name && !isSeparator(x.name)),
        birthday: p.birthday?.day && p.birthday?.month ? p.birthday : null,
        custom: { role: cp.role || null, secondaryRole: cp.secondaryRole || null, voice: cp.voice || null },
        multiplier: Number(rows.weekly?.expMultiplier ?? p.expMultiplierResolved ?? 1) || 1,
        multiplierSources: Array.isArray(p.weeklyMultiplierSources) ? p.weeklyMultiplierSources : [],
        levelsSim: normalizeLevelsSim(p.levelsSim, Number(rows.weekly?.expMultiplier ?? p.expMultiplierResolved ?? 1) || 1),
        candy: hc?.visible && Array.isArray(hc.items) ? { visible: true, ownedCount: Number(hc.ownedCount) || 0, total: Number(hc.total) || hc.items.length, items: hc.items } : null,
        level: rows.level || null,
        weekly: rows.weekly || null,
        messages: rows.messages || null,
        voice: rows.voice || null,
        minigames: rows.minigames || null,
      },
    };
  } catch {
    return { status: "error" };
  }
}

/** Img src → api (non www): trailingSlash su www loopa /webhooks/* senza slash. */
export const rankCardUrl = (userId: string) =>
  apiUrl(`/webhooks/site-rank-card-public?userId=${encodeURIComponent(userId)}`);

/** Badge principali, in ordine, dai ruoli (allineati a officialGuildIds / scala staff). */
const BADGE_ROLES: [string, string][] = [
  ["1442568886988963923", "Founder"],
  ["1521562607339704442", "Manager"],
  ["1442568893435478097", "Admin"],
  ["1502322782602530977", "Director"],
  ["1544831228690046976", "High Staff"],
  ["1544831236868931636", "Senior Moderator"],
  ["1442568901887000618", "Moderator"],
  ["1442568904311570555", "Helper"],
  ["1442568910070349985", "Staff"],
  ["1544831242510270464", "Partner Manager"],
  ["1544831233404575835", "Staff del Mese"],
  ["1550462300291604551", "Staffer della Settimana"],
  ["1544830838443741194", "Member of The Month"],
  ["1544830834849087630", "Top Weekly Text"],
  ["1544830836686200992", "Top Weekly Voc"],
  ["1544830832227782699", "MVP"],
  ["1544830868575625276", "VIP+"],
  ["1544830866616754257", "VIP"],
  ["1544830850552823849", "Double Booster"],
  ["1329497467481493607", "Booster"],
  ["1544830864565735515", "Donator"],
];
export function badges(roles: DiscordRole[]) {
  const ids = new Set(roles.map((r) => r.id));
  return BADGE_ROLES.filter(([id]) => ids.has(id)).map(([id, label]) => {
    const live = roles.find((r) => r.id === id);
    return { id, label: live?.name || label, iconUrl: live?.iconUrl };
  });
}

/** Ruoli con scheda staff (/staff/?tab=profilo). */
const STAFF_PROFILE_ROLE_IDS = new Set([
  "1442568886988963923", // Founder
  "1521562607339704442", // Manager
  "1442568893435478097", // Admin
  "1502322782602530977", // Director
  "1544831228690046976", // High Staff
  "1544831236868931636", // Senior Moderator
  "1442568901887000618", // Mod
  "1442568904311570555", // Helper
  "1442568910070349985", // Staff
  "1544831242510270464", // Partner Manager
  "1544831233404575835", // Staff del Mese
  "1550462300291604551", // Staffer della Settimana
]);

export function hasStaffProfile(roles: DiscordRole[]) {
  return roles.some((r) => STAFF_PROFILE_ROLE_IDS.has(r.id));
}

const nf = new Intl.NumberFormat("it-IT");
export const fmt = (n?: number) => nf.format(Math.round(n ?? 0));
export const hours = (s?: number) => nf.format(Math.round((s ?? 0) / 3600));
export const mult = (n: number) => `×${(Number.isFinite(n) && n > 0 ? n : 1).toFixed(1).replace(".", ",")}`;
export const dateIt = (iso?: string) => (iso ? new Date(iso).toLocaleDateString("it-IT", { day: "numeric", month: "long", year: "numeric" }) : "");

/** Fonti del moltiplicatore come le mostra il sito attuale: "Base" + ruoli. */
export function multiplierRows(src: MultiplierSource[]) {
  let base = 1;
  const list: MultiplierSource[] = [];
  for (const s of src) {
    const t = String(s.type || "").toLowerCase();
    if (t === "base" || t === "global" || t === "server" || t === "event") base = Math.max(base, Number(s.multiplier) || 1);
    else list.push(s);
  }
  return [{ key: "base", label: "Base", type: "base", multiplier: base, active: true } as MultiplierSource, ...list];
}

/* ───────────── profilo per server ───────────── */

export type ProfileGuild = { id: string; name: string; iconUrl: string | null; isMain: boolean };

export type GuildProfile = {
  guild: { id: string; name: string };
  userId: string;
  username: string;
  displayName: string;
  avatarUrl?: string;
  joinedAt?: string;
  isPartnerManager: boolean;
  birthday: Birthday | null;
};

/** Server in comune tra te e la persona del profilo (con il bot). Serve il login. */
export async function loadProfileGuilds(token: string, userId: string): Promise<ProfileGuild[]> {
  try {
    const q = new URLSearchParams({ profileGuilds: "1", userId });
    const r = await fetch(apiUrl(`/webhooks/site-users?${q}`), { cache: "no-store", headers: { Authorization: `Bearer ${token}` } });
    const j = await r.json().catch(() => null);
    if (!(r.ok && j?.ok && Array.isArray(j.guilds))) return [];
    return (j.guilds as ProfileGuild[]).map((g) => ({ ...g, name: readableGuildName(g.name, g.name || "Server") }));
  } catch {
    return [];
  }
}

/** La persona in un altro server: nome e foto lì, da quando c'è, compleanno, se è Partner Manager. */
export async function loadGuildProfile(token: string, guildId: string, userId: string): Promise<{ ok: true; data: GuildProfile } | { ok: false; message: string }> {
  try {
    const q = new URLSearchParams({ board: "guildprofile", guild: guildId, userId });
    const r = await fetch(apiUrl(`/webhooks/site-users?${q}`), { cache: "no-store", headers: { Authorization: `Bearer ${token}` } });
    const j = await r.json().catch(() => null);
    if (!r.ok || !j?.ok || !j.profile) return { ok: false, message: String(j?.message || "Profilo non disponibile in questo server.") };
    const p = j.profile;
    return {
      ok: true,
      data: {
        guild: { id: String(j.guild?.id || guildId), name: readableGuildName(j.guild?.name || "", "Server") },
        userId: String(p.userId),
        username: String(p.username || ""),
        displayName: String(p.displayName || p.username || "Utente"),
        avatarUrl: p.avatarUrl || undefined,
        joinedAt: p.joinedAt || undefined,
        isPartnerManager: p.isPartnerManager === true,
        birthday: p.birthday?.day && p.birthday?.month ? p.birthday : null,
      },
    };
  } catch {
    return { ok: false, message: "Errore di rete." };
  }
}

/** Il profilo di un altro server nella forma della testata (senza dati del principale). */
export function guildProfileAsData(g: GuildProfile): ProfileData {
  return {
    userId: g.userId,
    username: g.username,
    displayName: g.displayName,
    avatarUrl: g.avatarUrl,
    joinedAt: g.joinedAt,
    inGuild: true,
    roles: [],
    birthday: g.birthday,
    custom: { role: null, secondaryRole: null, voice: null },
    multiplier: 1,
    multiplierSources: [],
    levelsSim: normalizeLevelsSim(null, 1),
    candy: null,
    level: null,
    weekly: null,
    messages: null,
    voice: null,
    minigames: null,
  };
}

/* ───────────── tab Staff di un Partner Manager (altri server) ───────────── */

export type GuildStaffBadge = { id: string; emoji: string; title: string };
export type GuildStaffObjective = GuildStaffBadge & { desc: string; current: number; target: number; done: boolean };
export type GuildStaffManager = { userId: string; displayName: string; avatarUrl: string | null };
export type GuildStaff = {
  scores: { total: number; daily: number; weekly: number };
  awardsPercent: number;
  selectedBadges: GuildStaffBadge[];
  badges: GuildStaffBadge[];
  objectives: GuildStaffObjective[];
  managers: GuildStaffManager[];
};

export async function loadGuildStaff(token: string, guildId: string, userId: string): Promise<{ ok: true; data: GuildStaff } | { ok: false; message: string }> {
  try {
    const q = new URLSearchParams({ board: "guildstaff", guild: guildId, userId });
    const r = await fetch(apiUrl(`/webhooks/site-users?${q}`), { cache: "no-store", headers: { Authorization: `Bearer ${token}` } });
    const j = await r.json().catch(() => null);
    if (!r.ok || !j?.ok || !j.staff) return { ok: false, message: String(j?.message || "Statistiche non disponibili.") };
    return { ok: true, data: j.staff as GuildStaff };
  } catch {
    return { ok: false, message: "Errore di rete." };
  }
}

/**
 * Avanzamento di un obiettivo partnership per la barra.
 * Gli obiettivi di classifica (top_global_rank_N) vanno al contrario: "current" è la posizione migliore
 * raggiunta (più bassa = meglio, 0 = mai in classifica) e "target" la posizione da raggiungere.
 */
export function objectiveProgress(o: { id: string; current: number; target: number; done: boolean }) {
  if (o.id.startsWith("top_global_rank_")) {
    const best = o.current;
    if (o.done) return { pct: 100, label: best ? `#${best}` : "fatto" };
    if (!best) return { pct: 0, label: `serve #${o.target}` };
    return { pct: Math.max(4, Math.min(99, Math.round((o.target / best) * 100))), label: `#${best} · serve #${o.target}` };
  }
  const target = Math.max(1, o.target);
  const cur = Math.min(o.current, target);
  return { pct: o.done ? 100 : Math.round((cur / target) * 100), label: `${cur}/${target}` };
}

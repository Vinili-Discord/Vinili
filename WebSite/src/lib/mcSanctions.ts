/** Pannello sanzioni Minecraft (LiteBans) — preview high staff. */

export type SanctionKind = "all" | "ban" | "mute" | "kick" | "warn";

export type SanctionCounts = {
  all: number;
  ban: number;
  mute: number;
  kick: number;
  warn: number;
};

export type SanctionItem = {
  id: number;
  kind: Exclude<SanctionKind, "all">;
  uuid: string;
  playerName: string;
  staffName: string;
  staffUuid?: string;
  reason: string;
  time: number;
  until: number;
  active: boolean;
  removedBy?: string;
  removedAt?: number;
  status: string;
  statusLabel: string;
};

export type SanctionsPayload = {
  ok: boolean;
  preview?: boolean;
  items: SanctionItem[];
  counts: SanctionCounts;
  page: number;
  pageSize: number;
  total: number;
  kind: SanctionKind;
  message?: string;
};

type Res<T> = { ok: true; data: T } | { ok: false; message: string; status?: number; disabled?: boolean };

async function call<T>(path: string, token: string): Promise<Res<T>> {
  try {
    const r = await fetch(path, {
      method: "GET",
      cache: "no-store",
      headers: { Authorization: `Bearer ${token}` },
    });
    const j = await r.json().catch(() => null);
    if (j?.error === "candidature_http_disabled") {
      return { ok: false, disabled: true, message: "Il modulo è chiuso in questo momento." };
    }
    if (!j || !j.ok) {
      return { ok: false, status: r.status, message: j?.message || "Caricamento non riuscito." };
    }
    return { ok: true, data: j as T };
  } catch {
    return { ok: false, message: "Errore di rete: controlla la connessione e riprova." };
  }
}

export function loadMcSanctions(
  token: string,
  opts: { kind?: SanctionKind; q?: string; page?: number; pageSize?: number } = {},
) {
  const sp = new URLSearchParams();
  if (opts.kind && opts.kind !== "all") sp.set("kind", opts.kind);
  else sp.set("kind", "all");
  if (opts.q?.trim()) sp.set("q", opts.q.trim());
  if (opts.page) sp.set("page", String(opts.page));
  if (opts.pageSize) sp.set("pageSize", String(opts.pageSize));
  const q = sp.toString();
  return call<SanctionsPayload>(`/webhooks/site-mc-sanctions?${q}`, token);
}

export function mcHeadUrl(nameOrUuid: string, size = 40) {
  const raw = String(nameOrUuid || "").trim();
  if (!raw || raw === "—") return `https://mc-heads.net/avatar/Steve/${size}`;
  return `https://mc-heads.net/avatar/${encodeURIComponent(raw)}/${size}`;
}

export function formatSanctionDate(ms: number) {
  if (!ms || ms < 0) return "—";
  return new Date(ms).toLocaleString("it-IT", {
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatExpiry(item: SanctionItem) {
  if (item.kind === "kick") return "—";
  if (item.status === "permanent" || item.until < 0 || item.until === 0) {
    return item.statusLabel || "Permanente";
  }
  const when = formatSanctionDate(item.until);
  if (item.statusLabel) return `${when} (${item.statusLabel})`;
  return when;
}

export const SANCTION_TABS: Array<{ id: SanctionKind; label: string }> = [
  { id: "all", label: "TUTTE" },
  { id: "ban", label: "BAN" },
  { id: "mute", label: "MUTE" },
  { id: "kick", label: "KICK" },
  { id: "warn", label: "WARN" },
];

export function kindLabel(kind: string) {
  if (kind === "ban") return "Ban";
  if (kind === "mute") return "Mute";
  if (kind === "kick") return "Kick";
  if (kind === "warn") return "Warn";
  return "Sanzione";
}

import { apiUrl } from "./api";
import { isSessionMarker } from "./auth";

export type VinnyRole = "user" | "assistant";

export type VinnyMessage = {
  role: VinnyRole;
  content: string;
};

export type AskVinnyResult =
  | { ok: true; reply: string; learned?: boolean; learnKind?: string | null }
  | { ok: false; status: number; error: string; message: string };

/* v2: reset cronologia dopo grounding FAQ + xAI (evita risposte sbagliate in history). */
const STORAGE_KEY = "vc_vinny_chat_v2";

export function loadVinnyHistory(): VinnyMessage[] {
  if (typeof sessionStorage === "undefined") return [];
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((m) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
      .map((m) => ({ role: m.role as VinnyRole, content: String(m.content).slice(0, 2000) }))
      .slice(-16);
  } catch {
    return [];
  }
}

export function saveVinnyHistory(messages: VinnyMessage[]) {
  if (typeof sessionStorage === "undefined") return;
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(messages.slice(-16)));
  } catch {
    /* quota / private mode */
  }
}

export async function askVinny(messages: VinnyMessage[], token?: string | null): Promise<AskVinnyResult> {
  try {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Accept: "application/json",
    };
    const bare = String(token || "").trim();
    if (bare && !isSessionMarker(bare)) headers.Authorization = `Bearer ${bare}`;

    const r = await fetch(apiUrl("/webhooks/site-vinny"), {
      method: "POST",
      headers,
      credentials: "include",
      body: JSON.stringify({ messages: messages.slice(-8) }),
      cache: "no-store",
    });
    const data = (await r.json().catch(() => ({}))) as {
      ok?: boolean;
      reply?: string;
      error?: string;
      message?: string;
      learned?: boolean;
      learnKind?: string | null;
    };
    if (!r.ok || !data?.ok || !data.reply) {
      return {
        ok: false,
        status: r.status,
        error: String(data?.error || "failed"),
        message: String(data?.message || "Vinny non risponde. Riprova."),
      };
    }
    return {
      ok: true,
      reply: String(data.reply),
      learned: Boolean(data.learned),
      learnKind: data.learnKind ?? null,
    };
  } catch {
    return {
      ok: false,
      status: 0,
      error: "network",
      message: "Niente rete: controlla la connessione e riprova.",
    };
  }
}

import { MC_SERVER_IP } from "@/lib/mc-site";

export type McStatus = {
  online: boolean;
  players: number | null;
  max: number | null;
};

const EMPTY: McStatus = { online: false, players: null, max: null };

function num(v: unknown): number | null {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : null;
}

/** Ping pubblico Java (mcsrvstat → mcstatus.io). */
export async function fetchMcStatus(host = MC_SERVER_IP): Promise<McStatus> {
  const h = String(host || MC_SERVER_IP).trim() || MC_SERVER_IP;
  try {
    const r = await fetch(`https://api.mcsrvstat.us/3/${encodeURIComponent(h)}`, { cache: "no-store" });
    if (r.ok) {
      const j = (await r.json()) as {
        online?: boolean;
        players?: { online?: number; max?: number };
      };
      if (j && typeof j === "object") {
        return {
          online: Boolean(j.online),
          players: num(j.players?.online),
          max: num(j.players?.max),
        };
      }
    }
  } catch {
    /* fallback sotto */
  }
  try {
    const r = await fetch(`https://api.mcstatus.io/v2/status/java/${encodeURIComponent(h)}`, {
      cache: "no-store",
    });
    if (!r.ok) return EMPTY;
    const j = (await r.json()) as {
      online?: boolean;
      players?: { online?: number; max?: number };
    };
    return {
      online: Boolean(j.online),
      players: num(j.players?.online),
      max: num(j.players?.max),
    };
  } catch {
    return EMPTY;
  }
}

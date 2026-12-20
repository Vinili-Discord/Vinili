// Ordine a prezzo pieno: il bot riconosce il pagamento PayPal dall'email (importo + momento del clic su PayPal).

export type ShopOrder = {
  id: string;
  /** da pagare (listino − credito giftcard) */
  amountEur: number;
  baseEur: number;
  status: "waiting" | "manual" | "paid" | "cancelled";
  ticketId: string | null;
  /** false = il bot non legge ancora le email: si manda lo screen allo staff */
  autoCheck: boolean;
  label: string;
  kind?: "donazione" | "sponsor" | "giftcard" | "mc_pack";
  tier?: string | null;
  giftCodes?: string[];
  giftCreditEur?: number;
  issuedGiftCode?: string | null;
};

type Res<T> = { ok: true; data: T } | { ok: false; message: string };

async function call<T>(path: string, token: string, body?: unknown): Promise<Res<T>> {
  try {
    const r = await fetch(path, {
      method: body !== undefined ? "POST" : "GET",
      cache: "no-store",
      headers: { Authorization: `Bearer ${token}`, ...(body !== undefined ? { "Content-Type": "application/json" } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const j = await r.json().catch(() => null);
    if (!j?.ok) return { ok: false, message: j?.message || "Qualcosa non è andato, riprova." };
    return { ok: true, data: j as T };
  } catch {
    return { ok: false, message: "Connessione instabile: riprova." };
  }
}

export type ShopGiftUser = {
  id: string;
  name: string;
  avatarUrl?: string;
};

export type ShopOrderInput = {
  kind: "donazione" | "sponsor" | "giftcard" | "mc_pack";
  tier?: string | null;
  label: string;
  amountEur: number;
  refCode?: string | null;
  sponsor?: Record<string, unknown> | null;
  /** banner della sponsor (data URL), facoltativo */
  bannerImage?: string | null;
  giftUserId?: string | null;
  giftUserName?: string | null;
  giftUserAvatarUrl?: string | null;
  /** Codici giftcard da applicare (solo giftcard / mc_pack). */
  giftCodes?: string[];
};

export const createShopOrder = (token: string, input: ShopOrderInput) => call<{ order: ShopOrder }>("/webhooks/site-shop-order", token, input);

export const loadShopOrder = (token: string, id: string) => call<{ order: ShopOrder }>(`/webhooks/site-shop-order/${encodeURIComponent(id)}`, token);

/** Segnala il clic su «Paga su PayPal»: il bot usa questo momento per riconoscere il pagamento. */
export const markShopOrderOpened = (token: string, id: string) =>
  call<{ order: ShopOrder }>(`/webhooks/site-shop-order/${encodeURIComponent(id)}/opened`, token, {});

export type ShopGiftBlocked = ShopGiftUser & { reason: string };

export type ShopMemberSearchResult = {
  users: ShopGiftUser[];
  blocked: ShopGiftBlocked[];
};

/** Cerca membri del server a cui regalare un pacchetto; chi ha già acquistato torna in `blocked` col motivo. */
export async function searchShopMembers(token: string, q: string, tier?: string | null): Promise<ShopMemberSearchResult> {
  const query = String(q || "").trim();
  if (query.length < 2 && !/^\d{16,20}$/.test(query)) return { users: [], blocked: [] };
  try {
    const p = new URLSearchParams({ q: query });
    if (tier) p.set("tier", String(tier));
    const r = await fetch(`/webhooks/site-shop-member-search?${p}`, {
      cache: "no-store",
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
    });
    const j = await r.json().catch(() => null);
    if (!r.ok || !j?.ok) return { users: [], blocked: [] };
    const users = (Array.isArray(j.users) ? j.users : [])
      .map((u: any) => ({
        id: String(u.id || ""),
        name: String(u.name || "Utente"),
        avatarUrl: String(u.avatarUrl || ""),
      }))
      .filter((u: ShopGiftUser) => /^\d{16,20}$/.test(u.id));
    const blocked = (Array.isArray(j.blocked) ? j.blocked : [])
      .map((u: any) => ({
        id: String(u.id || ""),
        name: String(u.name || "Utente"),
        avatarUrl: String(u.avatarUrl || ""),
        reason: String(u.reason || "Ha già acquistato questo pacchetto."),
      }))
      .filter((u: ShopGiftBlocked) => /^\d{16,20}$/.test(u.id));
    return { users, blocked };
  } catch {
    return { users: [], blocked: [] };
  }
}

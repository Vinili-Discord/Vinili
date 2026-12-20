/** Client giftcard store MC: preview codici + mint staff. */

export type McGiftcard = {
  code: string;
  amountEur: number;
  status: string;
  buyerUserId?: string | null;
  createdAt?: string | null;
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

export function previewGiftcards(
  token: string,
  input: { giftCodes: string[]; packId?: string | null; orderId?: string | null },
) {
  return call<{
    codes: string[];
    cards: McGiftcard[];
    creditEur: number;
    listPrice: number | null;
    dueEur: number | null;
  }>("/webhooks/site-shop-giftcard-preview", token, input);
}

export function loadMyGiftcards(token: string) {
  return call<{ cards: McGiftcard[] }>("/webhooks/site-shop-giftcards/mine", token);
}

export function staffMintGiftcard(
  token: string,
  input: { packId?: string; amountEur?: number; buyerUserId?: string; note?: string },
) {
  return call<{ code: string; card: McGiftcard }>("/webhooks/site-staff-giftcards", token, { action: "mint", ...input });
}

export function staffGiftcardPacks(token: string) {
  return call<{ packs: { id: string; amountEur: number; label: string }[] }>("/webhooks/site-staff-giftcards", token);
}

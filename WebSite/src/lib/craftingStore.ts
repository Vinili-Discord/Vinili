/**
 * Checkout CraftingStore (buy.vinili.xyz).
 * Catalogo UI su store.vinili.xyz; «Acquista» apre /package/{id} su CS.
 *
 * DNS checklist (finché CS non verifica buy.vinili.xyz):
 * 1. Cloudflare: CNAME `buy` → target dashboard CS (…dns.craftingstore.net o …cfdns… con proxy arancione)
 * 2. TXT `verify.buy` → token dashboard
 * 3. SSL Cloudflare Flexible o Full (non Full Strict)
 * 4. Dashboard CS → Domain → “I’ve updated my DNS”
 * 5. Controlla che buy.vinili.xyz apra CraftingStore, non il sito Vinili
 *
 * Dopo aver creato i package su CS, metti l’id numerico nella mappa sotto
 * (URL: https://buy.vinili.xyz/package/{id}).
 */

const DEFAULT_ORIGIN = "https://buy.vinili.xyz";

export const CRAFTINGSTORE_ORIGIN = String(
  (typeof process !== "undefined" && process.env.NEXT_PUBLIC_CRAFTINGSTORE_ORIGIN) || DEFAULT_ORIGIN,
)
  .trim()
  .replace(/\/+$/, "") || DEFAULT_ORIGIN;

/**
 * packId Vinili → id numerico package CraftingStore.
 * `null` = non ancora creato / non linkato.
 */
export const CRAFTINGSTORE_PACKAGE_IDS: Record<string, number | null> = {
  jazzista: 1624610,
  popstar: 1624612,
  rapper: 1624613,
  rockstar: 1624615,
  trapper: 1624618,
  metalhead: 1624621,
  "upgrade-jazzista-popstar": 1624622,
  "upgrade-popstar-rapper": 1624624,
  "upgrade-rapper-rockstar": 1624625,
  "upgrade-rockstar-trapper": 1624628,
  "upgrade-trapper-metalhead": 1624633,
  "keys-i": 1624639,
  "keys-ii": 1624640,
  "keys-iii": 1624643,
  "keys-iv": 1624645,
  "keyvip-1": 1624646,
  "keyvip-3": 1624651,
  "keyvip-5": 1624655,
  "spawner-farm": 1624657,
  "spawner-ostili": 1624658,
  "spawner-endgame": 1624660,
  virtuoso: 1624663,
  eclissi: 1624664,
  sinfonia: 1624667,
  "amuleti-completo": 1624669,
  battlepass: 1624670,
};

export function craftingStorePackageId(packId: string): number | null {
  const id = CRAFTINGSTORE_PACKAGE_IDS[String(packId || "").trim()];
  if (id == null || !Number.isFinite(id) || id <= 0) return null;
  return id;
}

/** URL checkout CS, o null se il pack non è mappato. */
export function craftingStorePackageUrl(packId: string): string | null {
  const id = craftingStorePackageId(packId);
  if (id == null) return null;
  return `${CRAFTINGSTORE_ORIGIN}/package/${id}`;
}

export function isCraftingStorePack(packId: string): boolean {
  return craftingStorePackageId(packId) != null;
}

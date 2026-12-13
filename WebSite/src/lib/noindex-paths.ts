/** Percorsi esclusi da sitemap e con robots noindex (thin / gated / app session). */
export const NOINDEX_PATHS = new Set([
  "/user/",
  "/dashboard/",
  "/staff/",
  "/confessionale/",
  "/notifications/",
  "/personalizza/",
  "/dati/",
  "/rewind/",
  "/evento/",
  "/r/",
  "/seratafilm/",
  "/tickets/",
  "/appelli/",
  "/candidature/",
  "/profilo/",
  "/feedback/",
  "/propositi/",
  "/albero/",
  "/quiz/music-quiz/crea/",
  "/quiz/music-quiz/pack/",
  "/quiz/music-quiz/party/",
  "/quiz/numeri/gioca/",
  "/vetrina/scheda/",
]);


export function isNoindexPath(path: string): boolean {
  let p = String(path || "/").trim() || "/";
  if (!p.startsWith("/")) p = `/${p}`;
  if (p.length > 1 && !p.endsWith("/")) p = `${p}/`;
  if (NOINDEX_PATHS.has(p)) return true;
  if (p.startsWith("/dashboard/") || p.startsWith("/staff/")) return true;
  if (p.includes("accesso-richiesto")) return true;
  return false;
}

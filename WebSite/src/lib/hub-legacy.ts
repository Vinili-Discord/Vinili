import slugsJson from "@/lib/i18n/slugs.json";

const SLUGS = (slugsJson as { segmenti: Record<string, Record<string, string>> }).segmenti;
/** slug tradotto → italiano (listing→scheda, …). */
const SLUG_TO_IT = (() => {
  const m = new Map<string, string>();
  for (const [it, langs] of Object.entries(SLUGS)) {
    m.set(it, it);
    for (const loc of Object.values(langs || {})) {
      if (loc) m.set(String(loc), it);
    }
  }
  return m;
})();

function pathnameToItalian(pathname: string): string {
  const segs = pathname.replace(/\/+$/, "").split("/").filter(Boolean);
  if (!segs.length) return "/";
  return `/${segs.map((s) => SLUG_TO_IT.get(s) || s).join("/")}`;
}

/**
 * Path legacy (scheda/guild/crea…) → hub `?t=` / `?view=`.
 * Usato da SoftLink (niente hard load) e allineato a functions/_middleware.js.
 */
export function rewriteHubLegacyHref(rawHref: string): string {
  const raw = String(rawHref || "").trim();
  if (!raw.startsWith("/")) return raw;

  const hashAt = raw.indexOf("#");
  const hash = hashAt >= 0 ? raw.slice(hashAt) : "";
  const beforeHash = hashAt >= 0 ? raw.slice(0, hashAt) : raw;
  const qAt = beforeHash.indexOf("?");
  let pathname = qAt >= 0 ? beforeHash.slice(0, qAt) : beforeHash;
  const qs = new URLSearchParams(qAt >= 0 ? beforeHash.slice(qAt + 1) : "");

  pathname = pathnameToItalian(pathname.replace(/\/+$/, "") || "/");

  const setTab = (hub: string, tab: string, mutate?: (q: URLSearchParams) => void) => {
    mutate?.(qs);
    qs.set("t", tab);
    const q = qs.toString();
    return `${hub}${q ? `?${q}` : ""}${hash}`;
  };

  if (pathname === "/vetrina/scheda") return setTab("/vetrina/", "scheda");
  if (pathname === "/vetrina/modifica") return setTab("/vetrina/", "modifica");

  if (pathname === "/dashboard/guild") {
    return setTab("/dashboard/", "guild", (q) => {
      const moduleTab = q.get("t");
      if (moduleTab && moduleTab !== "guild") q.set("g", moduleTab);
      q.delete("t");
    });
  }
  if (pathname === "/dashboard/transcript") {
    return setTab("/dashboard/", "transcript", (q) => {
      const tok = q.get("t") || q.get("token");
      if (tok) q.set("token", tok);
      q.delete("t");
    });
  }

  if (pathname === "/quiz/music-quiz/crea" || pathname === "/music-quiz/crea") {
    return setTab("/quiz/", "music", (q) => q.set("view", "crea"));
  }
  if (pathname === "/quiz/music-quiz/pack" || pathname === "/music-quiz/pack") {
    return setTab("/quiz/", "music", (q) => q.set("view", "pack"));
  }
  if (pathname === "/quiz/music-quiz/party" || pathname === "/music-quiz/party") {
    return setTab("/quiz/", "music", (q) => q.set("view", "party"));
  }
  if (pathname === "/quiz/numeri/gioca") {
    return setTab("/quiz/", "numeri", (q) => q.set("view", "gioca"));
  }

  return raw;
}

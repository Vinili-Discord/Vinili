import type { MetadataRoute } from "next";
import { isNoindexPath } from "@/lib/noindex-paths";
import { REACT_PAGES, SITE_ORIGIN } from "@/lib/site";

export const dynamic = "force-static";

/**
 * Solo URL italiane canoniche.
 * Le varianti /en/… /de/… servono la stessa pagina IT con canonical → IT:
 * metterle in sitemap generava «Pagina alternativa con tag canonical» in Coverage.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  return [...REACT_PAGES]
    .filter((path) => !isNoindexPath(path))
    .sort()
    .map((path) => ({
      url: `${SITE_ORIGIN}${path}`,
      lastModified: now,
      changeFrequency: (path === "/" ? "daily" : "weekly") as "daily" | "weekly",
      priority: path === "/" ? 1 : 0.7,
    }));
}

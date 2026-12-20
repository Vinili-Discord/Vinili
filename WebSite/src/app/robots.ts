import type { MetadataRoute } from "next";
import { SITE_ORIGIN } from "@/lib/site";

export const dynamic = "force-static";

/**
 * Allineato a `noindex-paths` + aree private.
 * Così Google non spreca crawl su pagine già noindex / gated.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: [
        "/dashboard/",
        "/staff/",
        "/confessionale/",
        "/personalizza/",
        "/dati/",
        "/r/",
        "/rewind/",
        "/evento/",
        "/seratafilm/",
        "/notifications/",
        "/tickets/",
        "/appelli/",
        "/sanzioni/",
        "/candidature/",
        "/profilo/",
        "/feedback/",
        "/propositi/",
        "/albero/",
        "/store/",
        "/user/",
        "/quiz/music-quiz/crea/",
        "/quiz/music-quiz/pack/",
        "/quiz/music-quiz/party/",
        "/quiz/numeri/gioca/",
        "/vetrina/scheda/",
        "/vetrina/modifica/",
        "/vetrina/embed/",
        "/*/accesso-richiesto/",
      ],
    },
    sitemap: `${SITE_ORIGIN}/sitemap.xml`,
    host: SITE_ORIGIN,
  };
}

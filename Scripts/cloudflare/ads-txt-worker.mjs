/**
 * Serve ads.txt / app-ads.txt / robots.txt su apex (vinili.xyz) con 200,
 * così il crawler AdSense non resta bloccato sul 301 apex→www.
 * + root CDN: cdn.vinili.xyz/ → 301 www (GSC 404).
 */
const LINE = "google.com, pub-9933035299522072, DIRECT, f08c47fec0942fa0\n";
const ROBOTS = `User-Agent: *
Allow: /
Disallow: /dashboard/
Disallow: /staff/
Disallow: /confessionale/
Disallow: /personalizza/
Disallow: /dati/
Disallow: /r/
Disallow: /rewind/
Disallow: /evento/
Disallow: /seratafilm/
Disallow: /notifications/
Disallow: /tickets/
Disallow: /appelli/
Disallow: /candidature/
Disallow: /profilo/
Disallow: /feedback/
Disallow: /propositi/
Disallow: /albero/
Disallow: /user/
Disallow: /quiz/music-quiz/crea/
Disallow: /quiz/music-quiz/pack/
Disallow: /quiz/music-quiz/party/
Disallow: /quiz/numeri/gioca/
Disallow: /vetrina/scheda/
Disallow: /vetrina/modifica/
Disallow: /vetrina/embed/
Disallow: /*/accesso-richiesto/

Host: https://www.vinili.xyz
Sitemap: https://www.vinili.xyz/sitemap.xml
`;

const CDN_ROBOTS = `User-agent: *
Disallow: /
`;

function plain(body) {
  return new Response(body, {
    status: 200,
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "cache-control": "public, max-age=3600",
      "x-content-type-options": "nosniff",
    },
  });
}

export default {
  async fetch(request) {
    const url = new URL(request.url);
    const host = url.hostname.toLowerCase();
    const path = url.pathname.replace(/\/+$/, "") || "/";

    if (host === "cdn.vinili.xyz") {
      if (path === "/robots.txt") return plain(CDN_ROBOTS);
      if (path === "/" || path === "/index.html") {
        return Response.redirect("https://www.vinili.xyz/", 301);
      }
      return new Response("Not found", { status: 404 });
    }

    if (path === "/ads.txt" || path === "/app-ads.txt") return plain(LINE);
    if (path === "/robots.txt") return plain(ROBOTS);
    return fetch(request);
  },
};

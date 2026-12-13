/**
 * Serve ads.txt / app-ads.txt / robots.txt su apex (vinili.xyz) con 200,
 * così il crawler AdSense non resta bloccato sul 301 apex→www.
 * Pochi path: non conta come traffico del vecchio www-pages worker.
 */
const LINE = "google.com, pub-9933035299522072, DIRECT, f08c47fec0942fa0\n";
const ROBOTS = `User-Agent: *
Allow: /
Disallow: /dashboard/
Disallow: /staff/
Disallow: /confessionale/
Disallow: /personalizza/
Disallow: /dati/
Disallow: /seratafilm/
Disallow: /vetrina/mod/
Disallow: /vetrina/invia/
Disallow: /vetrina/le-mie/
Disallow: /*/accesso-richiesto/

Host: https://www.vinili.xyz
Sitemap: https://www.vinili.xyz/sitemap.xml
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
    const path = new URL(request.url).pathname.replace(/\/+$/, "") || "/";
    if (path === "/ads.txt" || path === "/app-ads.txt") return plain(LINE);
    if (path === "/robots.txt") return plain(ROBOTS);
    /* path inatteso: lascia passare (non dovremmo essere route-ati altrove) */
    return fetch(request);
  },
};

/**
 * cdn.vinili.xyz/ → 301 www (GSC 404 sulla root CDN).
 * Media path restano su R2 via fetch origin / pass-through non serve:
 * questo worker è bindato SOLO su path esatti /, /index.html, /robots.txt.
 */
const WWW = "https://www.vinili.xyz/";

const ROBOTS = `User-agent: *
Disallow: /
`;

export default {
  async fetch(request) {
    const url = new URL(request.url);
    const p = url.pathname;
    if (p === "/robots.txt") {
      return new Response(ROBOTS, {
        headers: {
          "content-type": "text/plain; charset=utf-8",
          "cache-control": "public, max-age=3600",
          "x-robots-tag": "noindex, nofollow",
        },
      });
    }
    if (p === "/" || p === "/index.html") {
      return Response.redirect(WWW, 301);
    }
    return new Response("Not found", { status: 404 });
  },
};

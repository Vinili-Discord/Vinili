/** discord.vinili.xyz → invite Discord ufficiale. */
const INVITE = "https://discord.com/invite/vinili";

export default {
  async fetch(request) {
    const status = request.method === "GET" || request.method === "HEAD" ? 301 : 308;
    return new Response(null, {
      status,
      headers: {
        location: INVITE,
        "cache-control": "public, max-age=86400",
      },
    });
  },
};

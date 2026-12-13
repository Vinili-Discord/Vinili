import { proxyToApi } from "../_proxy-api.js";

export async function onRequest(context) {
  try {
    return await proxyToApi(context.request, {
      rewritePath: "/webhooks/site-guild-icon?size=512",
    });
  } catch {
    return new Response("proxy_failed", { status: 502 });
  }
}

import { proxyToApi } from "../../../_proxy-api.js";

export async function onRequest(context) {
  try {
    return await proxyToApi(context.request);
  } catch {
    return new Response(JSON.stringify({ ok: false, error: "proxy_failed" }), {
      status: 502,
      headers: { "content-type": "application/json; charset=utf-8" },
    });
  }
}

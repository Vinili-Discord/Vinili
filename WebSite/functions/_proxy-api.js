/** Proxy same-origin → api.vinili.xyz (Set-Cookie ricopiato a mano). */
const API = "https://api.vinili.xyz";

export async function proxyToApi(request, { rewritePath } = {}) {
  const src = new URL(request.url);
  const path = rewritePath || `${src.pathname}${src.search}`;
  const target = new URL(path, API);

  /* Film MP4: Range/buffer su Pages è un disastro → redirect al VPS. */
  if (/^\/webhooks\/site-seratafilm-film\/?$/i.test(src.pathname)) {
    return Response.redirect(new URL(`${src.pathname}${src.search}`, API), 302);
  }

  const headers = new Headers(request.headers);
  headers.delete("host");
  headers.set("x-forwarded-host", src.host);
  headers.set("x-forwarded-proto", "https");
  headers.set("x-vinili-ip", request.headers.get("cf-connecting-ip") || "");
  if (!headers.has("origin") && src.origin) headers.set("origin", src.origin);

  const init = {
    method: request.method,
    headers,
    redirect: "manual",
  };
  if (request.method !== "GET" && request.method !== "HEAD") {
    init.body = request.body;
    init.duplex = "half";
  }

  const res = await fetch(target, init);
  const out = new Headers(res.headers);
  out.delete("cf-mitigated");
  out.delete("set-cookie");
  const setCookies = typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : [];
  const response = new Response(res.body, {
    status: res.status,
    statusText: res.statusText,
    headers: out,
  });
  for (const line of setCookies) {
    if (line) response.headers.append("Set-Cookie", line);
  }
  return response;
}

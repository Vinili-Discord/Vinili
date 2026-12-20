/**
 * Coverage GSC:
 *  - cdn.vinili.xyz/ → 301 www (niente 404)
 *  - api.vinili.xyz/ → 301 www (niente vecchio dominio / soft 404)
 *
 * Uso: node Scripts/cloudflare/_fix-cdn-api-roots.mjs
 *
 * Nota: discord.vinili.xyz → invite è il Worker `vinili-discord-invite`
 * (Scripts/cloudflare/wrangler.discord-invite.toml), non una Redirect Rule.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
for (const f of [path.join(ROOT, ".env"), path.join(ROOT, "Bots", ".env")]) {
  if (!fs.existsSync(f)) continue;
  for (const line of fs.readFileSync(f, "utf8").split(/\r?\n/)) {
    const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/.exec(line);
    if (!m) continue;
    let v = m[2];
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    if (!process.env[m[1]]) process.env[m[1]] = v;
  }
}

const tok =
  process.env.CLOUDFLARE_API_TOKEN ||
  process.env.CF_API_TOKEN ||
  process.env.CF_ZONE_DNS_TOKEN ||
  "";
if (!tok) {
  console.error("Manca CLOUDFLARE_API_TOKEN");
  process.exit(1);
}

async function cf(p, { method = "GET", body } = {}) {
  const r = await fetch(`https://api.cloudflare.com/client/v4${p}`, {
    method,
    headers: {
      authorization: `Bearer ${tok}`,
      "content-type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.success === false) {
    throw new Error(`${method} ${p}: ${JSON.stringify(j.errors || j)}`);
  }
  return j;
}

const zoneName = process.env.CF_ZONE_NAME || "vinili.xyz";
/* Zone ID noto (Scripts/cloudflare/_fix-adsense-ads-txt.mjs) se il token non elenca le zone */
let zoneId =
  process.env.CF_ZONE_ID ||
  process.env.CLOUDFLARE_ZONE_ID ||
  (zoneName === "vinili.xyz" ? "d84a31ca5867aab6c994f781b94bd964" : "");
if (!zoneId) {
  const z = await cf(`/zones?name=${encodeURIComponent(zoneName)}`);
  zoneId = z.result?.[0]?.id || "";
}
if (!zoneId) {
  const all = await cf("/zones?per_page=50");
  console.log(
    "Zone visibili:",
    (all.result || []).map((z) => `${z.name}:${z.id}`).join(", ") || "(nessuna)",
  );
  throw new Error(`Zona non trovata: ${zoneName}`);
}
console.log(`Zona ${zoneName} → ${zoneId}`);

const phase = "http_request_dynamic_redirect";
let entry;
try {
  entry = await cf(`/zones/${zoneId}/rulesets/phases/${phase}/entrypoint`);
} catch {
  entry = null;
}

const wanted = [
  {
    ref: "vc_cdn_root_to_www",
    description: "Vinili: cdn root → www (GSC 404)",
    expression: '(http.host eq "cdn.vinili.xyz" and http.request.uri.path eq "/")',
    action: "redirect",
    action_parameters: {
      from_value: {
        status_code: 301,
        target_url: { value: "https://www.vinili.xyz/" },
        preserve_query_string: false,
      },
    },
  },
  {
    ref: "vc_api_root_to_www",
    description: "Vinili: api root → www (no old domain)",
    expression: '(http.host eq "api.vinili.xyz" and (http.request.uri.path eq "/" or http.request.uri.path eq "/index.html"))',
    action: "redirect",
    action_parameters: {
      from_value: {
        status_code: 301,
        target_url: { value: "https://www.vinili.xyz/" },
        preserve_query_string: false,
      },
    },
  },
];

const existing = Array.isArray(entry?.result?.rules) ? entry.result.rules : [];
const byRef = new Map(existing.map((r) => [r.ref || r.id, r]));
const nextRules = [];
for (const w of wanted) {
  const prev = byRef.get(w.ref);
  nextRules.push(prev ? { ...prev, ...w, id: prev.id } : w);
}
for (const r of existing) {
  if (r.ref && wanted.some((w) => w.ref === r.ref)) continue;
  /* togli vecchi redirect api → viniliecaffe se presenti */
  const expr = String(r.expression || "");
  const target = JSON.stringify(r.action_parameters || {});
  if (/api\.vinili\.xyz/.test(expr) && /viniliecaffe\.it/.test(target)) {
    console.log("Rimuovo regola legacy api→viniliecaffe:", r.ref || r.id);
    continue;
  }
  nextRules.push(r);
}

if (entry?.result?.id) {
  await cf(`/zones/${zoneId}/rulesets/${entry.result.id}`, {
    method: "PUT",
    body: {
      description: entry.result.description || "Vinili redirects",
      rules: nextRules,
    },
  });
} else {
  await cf(`/zones/${zoneId}/rulesets`, {
    method: "POST",
    body: {
      name: "default",
      kind: "zone",
      phase,
      description: "Vinili redirects",
      rules: wanted,
    },
  });
}

console.log(`Redirect rules ok (${wanted.length} Vinili).`);

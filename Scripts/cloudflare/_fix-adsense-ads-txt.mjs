/**
 * Sistema il 301 apex→www che fa risultare ads.txt «Non trovato» in AdSense.
 *
 * Serve un token con permesso Zone → Redirect Rules (Edit) sulla zona vinili.xyz:
 *   CF_API_TOKEN=... node Scripts/cloudflare/_fix-adsense-ads-txt.mjs
 *
 * Cosa fa:
 *  - trova la regola Single Redirect apex → www
 *  - aggiunge esclusione per /ads.txt, /app-ads.txt, /robots.txt
 *  - così https://vinili.xyz/ads.txt risponde 200 (Worker vinili-ads-txt o Pages)
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
function loadEnv(file) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/.exec(line);
    if (!m) continue;
    let v = m[2];
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'")))
      v = v.slice(1, -1);
    if (!process.env[m[1]]) process.env[m[1]] = v;
  }
}
loadEnv(path.join(ROOT, ".env"));

const TOKEN = String(process.env.CF_API_TOKEN || process.env.CLOUDFLARE_API_TOKEN || "").trim();
const ZONE = "d84a31ca5867aab6c994f781b94bd964";
if (!TOKEN) {
  console.error("Manca CF_API_TOKEN (Zone · Redirect Rules · Edit su vinili.xyz).");
  process.exit(1);
}

async function cf(p, { method = "GET", body } = {}) {
  const res = await fetch(`https://api.cloudflare.com/client/v4${p}`, {
    method,
    headers: { authorization: `Bearer ${TOKEN}`, "content-type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.success === false) {
    throw new Error(`${method} ${p}: ${data?.errors?.[0]?.message || res.statusText}`);
  }
  return data;
}

const EXCLUDE =
  ' and not (http.request.uri.path in {"/ads.txt" "/app-ads.txt" "/robots.txt"})';

const entry = await cf(`/zones/${ZONE}/rulesets/phases/http_request_dynamic_redirect/entrypoint`);
const rulesetId = entry.result?.id;
const rules = Array.isArray(entry.result?.rules) ? entry.result.rules : [];
if (!rulesetId) {
  console.error("Nessun ruleset Single Redirect sulla zona. Crea/modifica a mano in Dashboard.");
  process.exit(2);
}

let changed = 0;
const next = rules.map((r) => {
  const expr = String(r.expression || "");
  const looksApexWww =
    /http\.host\s+eq\s+"vinili\.xyz"/.test(expr) ||
    /vinili\.xyz/.test(expr) && /www\.vinili\.xyz/.test(JSON.stringify(r.action_parameters || {}));
  if (!looksApexWww) return r;
  if (expr.includes("/ads.txt")) {
    console.log("regola già con esclusione ads.txt:", r.description || r.id);
    return r;
  }
  changed += 1;
  return {
    ...r,
    expression: `(${expr})${EXCLUDE}`.replace(/^\(\((.*)\)\)$/, "($1)"),
    description: r.description || "Vinili: apex → www (esclusi ads.txt/robots)",
  };
});

if (!changed) {
  console.log("Nessuna regola apex→www da aggiornare (oppure già ok). Regole:");
  for (const r of rules) console.log("-", r.description || r.id, "→", r.expression);
  process.exit(0);
}

await cf(`/zones/${ZONE}/rulesets/${rulesetId}`, {
  method: "PUT",
  body: {
    description: entry.result.description || "Vinili redirects",
    rules: next,
  },
});
console.log(`Aggiornate ${changed} regole. Verifica: curl -sI https://vinili.xyz/ads.txt  → 200`);

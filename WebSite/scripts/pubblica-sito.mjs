#!/usr/bin/env node
/**
 * Pubblica il sito statico.
 *
 *   node scripts/pubblica-sito.mjs            → Cloudflare Pages (default)
 *   node scripts/pubblica-sito.mjs --build    → prima next build + flatten + embeds
 *   node scripts/pubblica-sito.mjs --vps      → solo VPS (vecchio flusso nginx)
 *   node scripts/pubblica-sito.mjs --both     → Pages + VPS (cutover / rollback)
 *
 * Env Pages:
 *   CLOUDFLARE_API_TOKEN o CF_API_TOKEN  (opz.; altrimenti OAuth `npx wrangler login`)
 *   CLOUDFLARE_ACCOUNT_ID o VC_R2_ACCOUNT_ID
 *   CF_PAGES_PROJECT  (default: viniliecaffe-sito)
 *   CF_PAGES_BRANCH   (default: main)
 *
 * Alternativa comoda: deploy automatici da Git (stesso progetto).
 * In Dashboard: root WebSite, build `npm run build`, out `out`.
 * Non caricare il `.env` dei bot nelle Variables (limite Free + segreti).
 */
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { existsSync, writeFileSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const SITO = fileURLToPath(new URL("..", import.meta.url));
const REPO = join(SITO, "..");
const OUT = join(SITO, "out");
const HOST = process.env.VC_SITO_HOST || "vinili-standby";
const BASE = "/var/www/viniliecaffe-sito-versioni";
const LINK = "/var/www/viniliecaffe-sito";
const PROJECT = String(process.env.CF_PAGES_PROJECT || "viniliecaffe-sito").trim();
const BRANCH = String(process.env.CF_PAGES_BRANCH || "main").trim();
const WANT_VPS = process.argv.includes("--vps") || process.argv.includes("--both");
const WANT_PAGES = !process.argv.includes("--vps") || process.argv.includes("--both");

const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { stdio: "inherit", cwd: SITO, ...opts });
const ssh = (script) => run("ssh", ["-o", "BatchMode=yes", HOST, script]);

function loadEnvFile(file) {
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/.exec(line);
    if (!m) continue;
    let v = m[2];
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    if (!process.env[m[1]]) process.env[m[1]] = v;
  }
}

for (const f of [join(REPO, ".env"), join(REPO, "Bots", ".env"), join(SITO, ".env")]) loadEnvFile(f);

if (process.argv.includes("--build")) {
  const nodeOpts = [process.env.NODE_OPTIONS, "--disable-warning=ExperimentalWarning"]
    .filter(Boolean)
    .join(" ")
    .trim();
  const env = { ...process.env, NODE_OPTIONS: nodeOpts };
  run(process.execPath, ["node_modules/next/dist/bin/next", "build"], { env });
  run(process.execPath, [join(REPO, "Scripts", "flatten-segments.mjs")], { env });
  run(process.execPath, [join(REPO, "Scripts", "inject-discord-component-embeds.mjs")], { env });
}
if (!existsSync(join(OUT, "index.html"))) {
  console.error("Manca out/index.html: prima costruisci il sito (npm run build).");
  process.exit(1);
}

/* edge Pages: _redirects + _headers */
run(process.execPath, ["scripts/pages-edge.mjs", "--dir", "out"]);

async function publishVps() {
  const tmp = mkdtempSync(join(tmpdir(), "vc-sito-"));
  const regole = execFileSync("node", ["scripts/nginx-regole.mjs"], { cwd: SITO });
  const mappe = execFileSync("node", ["scripts/nginx-regole.mjs", "--mappe"], { cwd: SITO });
  writeFileSync(join(tmp, "vc-sito-regole.conf"), regole);
  writeFileSync(join(tmp, "vc-sito-mappe.conf"), mappe);

  const versione = new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14);
  const dir = `${BASE}/${versione}`;
  console.log(`Copio il sito sul server (${HOST}:${dir})…`);

  await new Promise((ok, ko) => {
    const tar = spawn("tar", ["-czf", "-", "-C", OUT, "."], { stdio: ["ignore", "pipe", "inherit"] });
    const up = spawn("ssh", ["-o", "BatchMode=yes", HOST, `mkdir -p ${dir} && tar -xzf - -C ${dir}`], {
      stdio: ["pipe", "inherit", "inherit"],
    });
    tar.stdout.pipe(up.stdin);
    up.on("exit", (c) => (c === 0 ? ok() : ko(new Error(`copia fallita (${c})`))));
    tar.on("exit", (c) => c !== 0 && ko(new Error(`tar fallito (${c})`)));
  });

  run("scp", ["-q", join(tmp, "vc-sito-regole.conf"), join(tmp, "vc-sito-mappe.conf"), `${HOST}:/tmp/`]);

  ssh(
    [
      "set -e",
      "sudo cp -f /etc/nginx/snippets/vc-sito-regole.conf /tmp/vc-sito-regole.old 2>/dev/null || true",
      "sudo cp -f /etc/nginx/conf.d/vc-sito-mappe.conf /tmp/vc-sito-mappe.old 2>/dev/null || true",
      "sudo install -m 644 /tmp/vc-sito-regole.conf /etc/nginx/snippets/vc-sito-regole.conf",
      "sudo install -m 644 /tmp/vc-sito-mappe.conf /etc/nginx/conf.d/vc-sito-mappe.conf",
      "if ! sudo nginx -t -q; then",
      "  sudo cp -f /tmp/vc-sito-regole.old /etc/nginx/snippets/vc-sito-regole.conf 2>/dev/null || true",
      "  sudo cp -f /tmp/vc-sito-mappe.old /etc/nginx/conf.d/vc-sito-mappe.conf 2>/dev/null || true",
      `  rm -rf ${dir}; echo 'nginx non accetta le regole: sito lasciato com era'; exit 1`,
      "fi",
      `ln -sfn ${dir} ${LINK}.nuovo && mv -Tf ${LINK}.nuovo ${LINK}`,
      "sudo systemctl reload nginx",
      `cd ${BASE} && ls -1d 2* | sort | head -n -3 | xargs -r rm -rf`,
      `echo "Sito VPS pubblicato: versione ${versione}"`,
    ].join("\n"),
  );
}

function readWranglerOauthToken() {
  const home = process.env.USERPROFILE || process.env.HOME || "";
  const appdata = process.env.APPDATA || join(home, "AppData", "Roaming");
  const candidates = [
    join(appdata, "xdg.config", ".wrangler", "config", "default.toml"),
    join(home, ".wrangler", "config", "default.toml"),
    join(appdata, ".wrangler", "config", "default.toml"),
    join(home, ".config", ".wrangler", "config", "default.toml"),
  ];
  for (const file of candidates) {
    if (!existsSync(file)) continue;
    const raw = readFileSync(file, "utf8");
    const m = /^\s*oauth_token\s*=\s*"([^"]+)"/m.exec(raw) || /^\s*oauth_token\s*=\s*'([^']+)'/m.exec(raw);
    if (m?.[1]) return m[1];
  }
  return "";
}

function ensureCfAuth() {
  let token = String(process.env.CLOUDFLARE_API_TOKEN || process.env.CF_API_TOKEN || "").trim();
  if (!token) token = readWranglerOauthToken();
  if (token) process.env.CLOUDFLARE_API_TOKEN = token;
  const account = String(
    process.env.CLOUDFLARE_ACCOUNT_ID || process.env.CF_ACCOUNT_ID || process.env.VC_R2_ACCOUNT_ID || "",
  ).trim();
  if (account) process.env.CLOUDFLARE_ACCOUNT_ID = account;
  return { token, account };
}

async function cfApi(token, path, { method = "GET", body } = {}) {
  const res = await fetch(`https://api.cloudflare.com/client/v4${path}`, {
    method,
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.success === false) {
    const err = data?.errors?.[0]?.message || res.statusText || "cf_error";
    throw new Error(`${method} ${path}: ${err}`);
  }
  return data;
}

async function ensurePagesProject(token, accountId) {
  const list = await cfApi(token, `/accounts/${accountId}/pages/projects`);
  const existing = (list.result || []).find((p) => p.name === PROJECT);
  if (existing) return existing;
  console.log(`Creo progetto Pages «${PROJECT}»…`);
  const created = await cfApi(token, `/accounts/${accountId}/pages/projects`, {
    method: "POST",
    body: {
      name: PROJECT,
      production_branch: BRANCH,
      deployment_configs: {
        production: { compatibility_date: "2024-11-01" },
        preview: { compatibility_date: "2024-11-01" },
      },
    },
  });
  return created.result;
}

async function ensureCustomDomains(pagesToken, accountId, dnsToken = pagesToken) {
  const domains = [
    "www.vinili.xyz",
    "vinili.xyz",
    "store.vinili.xyz",
    "shop.vinili.xyz",
    "minecraft.vinili.xyz",
    "appeal.vinili.xyz",
    "vota.vinili.xyz",
    "regolamento.vinili.xyz",
  ];
  if (pagesToken) {
    try {
      const list = await cfApi(pagesToken, `/accounts/${accountId}/pages/projects/${PROJECT}/domains`);
      const have = new Set((list.result || []).map((d) => String(d.name || "").toLowerCase()));
      for (const name of domains) {
        if (have.has(name.toLowerCase())) {
          console.log(`Dominio Pages già collegato: ${name}`);
          continue;
        }
        try {
          await cfApi(pagesToken, `/accounts/${accountId}/pages/projects/${PROJECT}/domains`, {
            method: "POST",
            body: { name },
          });
          console.log(`Dominio Pages aggiunto: ${name}`);
        } catch (e) {
          console.warn(`Dominio ${name}: ${e.message}`);
        }
      }
    } catch (e) {
      console.warn(`Pages domains: ${e.message}`);
    }
  }

  /* DNS: CNAME www/store/shop/minecraft/appeal/vota/regolamento → project.pages.dev (proxied). */
  const zoneTok = dnsToken || pagesToken;
  if (!zoneTok) return;
  try {
    const zones = await cfApi(zoneTok, `/zones?name=vinili.xyz`);
    const zoneId = zones?.result?.[0]?.id;
    if (!zoneId) {
      console.warn("DNS: zona vinili.xyz non visibile con CF_ZONE_DNS_TOKEN (collega CNAME in Dashboard).");
      return;
    }
    const target = `${PROJECT}.pages.dev`;
    for (const name of ["www", "store", "shop", "minecraft", "appeal", "vota", "regolamento"]) {
      const fqdn = `${name}.vinili.xyz`;
      try {
        const recs = await cfApi(zoneTok, `/zones/${zoneId}/dns_records?type=CNAME&name=${fqdn}`);
        const row = recs?.result?.[0];
        if (row && String(row.content).toLowerCase() === target.toLowerCase()) {
          console.log(`DNS ${name} già → Pages`);
        } else if (row) {
          await cfApi(zoneTok, `/zones/${zoneId}/dns_records/${row.id}`, {
            method: "PATCH",
            body: { type: "CNAME", name, content: target, proxied: true },
          });
          console.log(`DNS ${name} aggiornato → ${target}`);
        } else {
          await cfApi(zoneTok, `/zones/${zoneId}/dns_records`, {
            method: "POST",
            body: { type: "CNAME", name, content: target, proxied: true },
          });
          console.log(`DNS ${name} creato → ${target}`);
        }
      } catch (e) {
        console.warn(`DNS ${name}: ${e.message}`);
      }
    }
  } catch (e) {
    console.warn(`DNS: ${e.message} (collega a mano in Dashboard → Pages → Custom domains)`);
  }
}

function publishPages() {
  const { token, account } = ensureCfAuth();
  if (!account) {
    console.error("Manca CLOUDFLARE_ACCOUNT_ID (oppure VC_R2_ACCOUNT_ID nel .env).");
    process.exit(2);
  }

  return (async () => {
    const env = { ...process.env, CLOUDFLARE_ACCOUNT_ID: account };
    if (token) env.CLOUDFLARE_API_TOKEN = token;
    /*
     * Win: npx.cmd senza shell → EINVAL; con shell i path con "&" (es. Vinili)
     * vanno quotati altrimenti cmd spezza il comando.
     */
    const win = process.platform === "win32";
    const q = (s) => (win ? `"${String(s).replace(/"/g, '""')}"` : String(s));
    const runWrangler = (args, opts = {}) => {
      if (win) {
        const line = ["npx", "--yes", "wrangler@4", ...args.map(q)].join(" ");
        return spawnSync(line, {
          cwd: SITO,
          env,
          stdio: opts.encoding ? "pipe" : "inherit",
          windowsHide: true,
          shell: true,
          encoding: opts.encoding,
        });
      }
      return spawnSync("npx", ["--yes", "wrangler@4", ...args], {
        cwd: SITO,
        env,
        stdio: opts.encoding ? "pipe" : "inherit",
        encoding: opts.encoding,
      });
    };

    /* progetto assente → create (idempotente quanto basta) */
    const listed = runWrangler(["pages", "project", "list"], { encoding: "utf8" });
    if (listed.error) {
      console.error("wrangler list:", listed.error.message);
    }
    if (!String(listed.stdout || "").includes(PROJECT)) {
      console.log(`Creo progetto Pages «${PROJECT}»…`);
      runWrangler(["pages", "project", "create", PROJECT, "--production-branch", BRANCH]);
    }

    console.log(`Deploy Cloudflare Pages «${PROJECT}»…`);
    const r = runWrangler([
      "pages",
      "deploy",
      OUT,
      "--project-name",
      PROJECT,
      "--branch",
      BRANCH,
      "--commit-dirty=true",
    ]);
    if (r.status !== 0) {
      console.error(
        "Deploy Pages fallito. Se manca il login: npx wrangler login\n" +
          "Oppure imposta CLOUDFLARE_API_TOKEN (Account · Cloudflare Pages · Edit).",
        r.error ? `\n${r.error.message}` : "",
      );
      process.exit(r.status || 1);
    }

    /* Pages domains: token account; DNS zona: CF_ZONE_DNS_TOKEN (spesso separato). */
    const pagesTok = String(process.env.CLOUDFLARE_API_TOKEN || process.env.CF_API_TOKEN || token || "").trim();
    const dnsTok = String(process.env.CF_ZONE_DNS_TOKEN || "").trim() || pagesTok;
    if (pagesTok || dnsTok) {
      try {
        await ensureCustomDomains(pagesTok || dnsTok, account, dnsTok || pagesTok);
      } catch (e) {
        console.warn(`Domini/DNS: ${e.message}`);
      }
    }
    console.log(`Pages: https://${PROJECT}.pages.dev  (www/apex → Pages)`);
  })();
}

if (WANT_PAGES) await publishPages();
if (WANT_VPS) await publishVps();
if (!WANT_PAGES && !WANT_VPS) {
  console.error("Niente da pubblicare.");
  process.exit(1);
}

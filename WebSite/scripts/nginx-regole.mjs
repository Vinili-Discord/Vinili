// Sito sulla VPS (nginx): trasforma le regole di sito-nginx.json
// (indirizzi tradotti /en/who-we-are/, lingua nell'indirizzo, indirizzi vecchi) in regole nginx.
// Le regole verso l'API (webhooks, json, status) stanno a mano in Deploy/nginx-sito.conf.
//
//   node scripts/nginx-regole.mjs > out/_nginx/regole.conf   (lo fa pubblica-sito.mjs)
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const cfg = JSON.parse(readFileSync(fileURLToPath(new URL("../sito-nginx.json", import.meta.url)), "utf8"));

/** Sorgente stile path-to-regexp → regex nginx + numero di gruppi per nome. */
function regex(source) {
  const nomi = [];
  let re = "";
  for (let i = 0; i < source.length; ) {
    const c = source[i];
    if (c === ":") {
      const m = /^:([A-Za-z_]\w*)(\([^)]*\))?(\*)?/.exec(source.slice(i));
      nomi.push(m[1]);
      re += m[2] ? m[2] : m[3] ? "(.*)" : "([^/]+)";
      i += m[0].length;
    } else if (c === "(") {
      /* gruppo regex già scritto (redirects): così com'è */
      let depth = 0;
      let j = i;
      for (; j < source.length; j++) {
        if (source[j] === "(") depth++;
        else if (source[j] === ")" && --depth === 0) break;
      }
      re += source.slice(i, j + 1);
      nomi.push(null);
      i = j + 1;
    } else {
      re += /[.+?^${}|[\]\\]/.test(c) ? `\\${c}` : c;
      i++;
    }
  }
  return { re: `^${re}$`, nomi };
}

function destinazione(dest, nomi) {
  return dest.replace(/:([A-Za-z_]\w*)\*?/g, (_, n) => `$${nomi.indexOf(n) + 1}`);
}

/* --mappe: le intestazioni (sicurezza, cache) da mettere in /etc/nginx/conf.d */
if (process.argv.includes("--mappe")) {
  const val = (src, key) =>
    cfg.headers.find((h) => h.source === src)?.headers.find((x) => x.key === key)?.value ?? "";
  const tutte = "/((?!vetrina/embed(?:/|$)).*)";
  const esc = (s) => s.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  const out = [
    "# Generato da WebSite/scripts/nginx-regole.mjs --mappe da sito-nginx.json: non modificare a mano.",
    "map $uri $vc_sito_csp {",
    `    ~^/vetrina/embed(/|$) "${esc(val("/vetrina/embed", "Content-Security-Policy"))}";`,
    `    default "${esc(val(tutte, "Content-Security-Policy"))}";`,
    "}",
    "map $uri $vc_sito_coop {",
    `    ~^/vetrina/embed(/|$) "";`,
    `    default "${esc(val(tutte, "Cross-Origin-Opener-Policy"))}";`,
    "}",
    "map $uri $vc_sito_cache {",
    `    ~^/(webhooks|status-kuma|js/i18n)/ "";`,
    `    ~^/(sw\\.js|manifest\\.webmanifest)$ "no-cache";`,
    `    ~^/_next/static/ "${val("/_next/static/(.*)", "Cache-Control")}";`,
    `    ~*\\.(png|jpg|jpeg|webp|gif|svg|ico|woff2|woff|mp4|webm|mp3)$ "${val("/:file(.*)\\.(png|jpg|jpeg|webp|gif|svg|ico|woff2|woff)", "Cache-Control")}";`,
    `    ~*\\.(js|css)$ "public, max-age=3600";`,
    `    default "public, max-age=0, must-revalidate";`,
    "}",
    "",
  ];
  process.stdout.write(out.join("\n"));
  process.exit(0);
}

const LINGUE = /^\/(it|en|es|fr|de|pt|ru|zh|ja|ko|ar|nl|pl|tr|hi|id|uk|vi|ro|sv)(\/|$)/;
const q = (s) => `"${s}"`;

const righe = ["# Generato da WebSite/scripts/nginx-regole.mjs da sito-nginx.json: non modificare a mano."];
const server = [];
const lingua = [];

/* Placeholder Discord non sostituiti ({{FOO_URL}}) → 410: Google li toglie più in fretta del 404 */
righe.push(
  "",
  "# junk template {{VAR}} (GSC 404)",
  "location ~* /\\{\\{[A-Z0-9_]+\\}\\} {",
  "    return 410;",
  "}",
);

for (const r of cfg.redirects ?? []) {
  /* Query in source (_redirects Pages): nginx le ignora, non sono path rewrite. */
  if (String(r.source || "").includes("?")) continue;
  const { re, nomi } = regex(r.source);
  /* :id → $1 anche nei redirect (come nei rewrite), altrimenti nginx lascia ":id" letterale */
  server.push(`rewrite ${q(re)} ${q(destinazione(r.destination, nomi))} ${r.permanent ? "permanent" : "redirect"};`);
}
for (const r of cfg.rewrites ?? []) {
  if (/^https?:/.test(r.destination)) continue; /* API: a mano nel file del server */
  const { re, nomi } = regex(r.source);
  const riga = `rewrite ${q(re)} ${q(destinazione(r.destination, nomi))} last;`;
  (LINGUE.test(r.source) || r.source.startsWith("/:lang(") ? lingua : server).push(riga);
}

righe.push("", "# indirizzi vecchi", ...server);
righe.push(
  "",
  "# lingua nell'indirizzo e pagine col nome tradotto: stessa pagina italiana",
  "location ~ ^/(it|en|es|fr|de|pt|ru|zh|ja|ko|ar|nl|pl|tr|hi|id|uk|vi|ro|sv)(/|$) {",
  ...lingua.map((l) => `    ${l}`),
  "    try_files $uri $uri/index.html =404;",
  "}",
);
process.stdout.write(righe.join("\n") + "\n");

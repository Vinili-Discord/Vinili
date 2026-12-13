/**
 * Traduce le voci DICTS.it (shell) mancanti nei pack /js/i18n/locales/*.json
 * senza i filtri looksItalian / isBrandOrProper di traduci.mjs.
 *
 *   node Scripts/i18n/fill-shell.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..", "..");
const SITE = path.join(ROOT, "WebSite");
const CACHE = path.join(HERE, "dati", "cache");
const SORGENTI = path.join(HERE, "dati", "sorgenti.json");

const LANGS = {
  en: "en",
  es: "es",
  fr: "fr",
  de: "de",
  pt: "pt",
  ru: "ru",
  zh: "zh-CN",
  ja: "ja",
  ko: "ko",
  ar: "ar",
  nl: "nl",
  pl: "pl",
  tr: "tr",
  hi: "hi",
  id: "id",
  uk: "uk",
  vi: "vi",
  ro: "ro",
  sv: "sv",
};
const CURATED = new Set(["en", "es"]);

const readJson = (f, fb) => {
  try {
    return JSON.parse(fs.readFileSync(f, "utf8"));
  } catch {
    return fb;
  }
};
const writeJson = (f, data) => {
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, JSON.stringify(data, null, 0) + "\n");
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function shellDict() {
  const ts = require(path.join(SITE, "node_modules", "typescript"));
  const file = path.join(SITE, "src", "lib", "i18n.ts");
  const sf = ts.createSourceFile(file, fs.readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true);
  const dicts = {};
  const visit = (n) => {
    if (ts.isVariableDeclaration(n) && n.name.getText() === "DICTS" && n.initializer && ts.isObjectLiteralExpression(n.initializer)) {
      for (const p of n.initializer.properties) {
        if (!ts.isPropertyAssignment(p) || !ts.isObjectLiteralExpression(p.initializer)) continue;
        const lang = p.name.getText().replace(/["']/g, "");
        dicts[lang] = {};
        for (const q of p.initializer.properties) {
          if (!ts.isPropertyAssignment(q)) continue;
          const key = q.name.getText().replace(/^["']|["']$/g, "");
          if (ts.isStringLiteral(q.initializer) || ts.isNoSubstitutionTemplateLiteral(q.initializer)) {
            dicts[lang][key] = q.initializer.text;
          }
        }
      }
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return dicts;
}

const MULTI = [
  "https://translate.googleapis.com/translate_a/t?client=gtx",
  "https://clients5.google.com/translate_a/t?client=dict-chrome-ex",
];
let multiAt = 0;

async function gtxMulti(lines, lang) {
  let last;
  for (let attempt = 0; attempt < 8; attempt++) {
    const base = MULTI[multiAt % MULTI.length];
    const body = new URLSearchParams();
    for (const l of lines) body.append("q", l);
    try {
      const res = await fetch(`${base}&sl=it&tl=${encodeURIComponent(LANGS[lang] || lang)}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
          "User-Agent": "Mozilla/5.0",
        },
        body,
      });
      if (res.status === 429 || res.status >= 500) {
        multiAt++;
        await sleep(1200 * (attempt + 1));
        continue;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const arr = Array.isArray(data) ? data : [data];
      const out = arr.map((x) => (Array.isArray(x) ? String(x[0] ?? "") : String(x ?? "")));
      if (out.length !== lines.length) throw new Error("risposta incompleta");
      return out;
    } catch (e) {
      last = e;
      multiAt++;
      await sleep(600 * (attempt + 1));
    }
  }
  throw last || new Error("Google non risponde");
}

/** Keep {placeholders} intact by shielding them. */
function protect(s) {
  const toks = [];
  const out = String(s).replace(/\{[^}]+\}|<[^>]+>|https?:\/\/\S+/g, (m) => {
    const i = toks.length;
    toks.push(m);
    return `⟦${i}⟧`;
  });
  return { out, toks };
}
function unprotect(s, toks) {
  return String(s).replace(/⟦(\d+)⟧/g, (_, i) => toks[Number(i)] ?? _);
}

async function translateBatch(lang, items) {
  const shielded = items.map((s) => protect(s));
  const lines = shielded.map((p) => p.out.replace(/\s+/g, " ").trim());
  const back = await gtxMulti(lines, lang);
  const map = {};
  back.forEach((tr, i) => {
    map[items[i]] = unprotect(tr, shielded[i].toks);
  });
  return map;
}

async function main() {
  const dicts = shellDict();
  const shell = dicts.it || {};
  const en = dicts.en || {};
  const sorgenti = readJson(SORGENTI, { shell });
  sorgenti.shell = shell;
  writeJson(SORGENTI, { ...sorgenti, shell });

  /* seed curated into caches */
  for (const lang of CURATED) {
    const c = readJson(path.join(CACHE, `${lang}.json`), {});
    for (const [k, it] of Object.entries(shell)) {
      if (dicts[lang]?.[k]) c[it] = dicts[lang][k];
      else if (!(it in c)) c[it] = en[k] || it;
    }
    const sorted = Object.fromEntries(Object.entries(c).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
    writeJson(path.join(CACHE, `${lang}.json`), sorted);
  }

  for (const lang of Object.keys(LANGS)) {
    if (CURATED.has(lang)) continue;
    const c = readJson(path.join(CACHE, `${lang}.json`), {});
    const need = [];
    for (const it of Object.values(shell)) {
      if (!(it in c) || c[it] === it) {
        /* identity ok for pure non-Italian / brand-y shorts if already set; still translate Italian */
        if (!(it in c)) need.push(it);
      }
    }
    const uniq = [...new Set(need)];
    if (!uniq.length) {
      console.log(`${lang}: shell ok`);
    } else {
      console.log(`${lang}: traduco ${uniq.length} voci shell…`);
      for (let i = 0; i < uniq.length; i += 40) {
        const chunk = uniq.slice(i, i + 40);
        try {
          const map = await translateBatch(lang, chunk);
          for (const [src, tr] of Object.entries(map)) {
            c[src] = tr && tr.trim() ? tr : en[Object.entries(shell).find(([, v]) => v === src)?.[0]] || src;
          }
        } catch (e) {
          console.log(`  ${lang}: batch fallito (${e.message}), fallback EN`);
          for (const src of chunk) {
            const key = Object.entries(shell).find(([, v]) => v === src)?.[0];
            c[src] = (key && en[key]) || src;
          }
        }
        await sleep(120);
      }
      const sorted = Object.fromEntries(Object.entries(c).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
      writeJson(path.join(CACHE, `${lang}.json`), sorted);
    }

    const pack = {};
    for (const [k, it] of Object.entries(shell)) {
      pack[k] = c[it] != null ? c[it] : en[k] || it;
    }
    writeJson(path.join(SITE, "public", "js", "i18n", "locales", `${lang}.json`), pack);
    console.log(`${lang}: pack ${Object.keys(pack).length} chiavi`);
  }

  /* ui-*.json: assicurati che le nuove frasi IT del cookie (e shell) ci siano */
  for (const lang of Object.keys(LANGS)) {
    const c = readJson(path.join(CACHE, `${lang}.json`), {});
    const ui = readJson(path.join(SITE, "src", "lib", "i18n", `ui-${lang}.json`), {});
    let added = 0;
    for (const it of Object.values(shell)) {
      if (c[it] != null && c[it] !== it && ui[it] == null) {
        ui[it] = c[it];
        added++;
      }
    }
    if (added) {
      writeJson(path.join(SITE, "src", "lib", "i18n", `ui-${lang}.json`), ui);
      console.log(`ui-${lang}: +${added} frasi shell`);
    }
  }
  console.log("fatto.");
}

await main();

/**
 * Genera Bots/.../siteVinnyCorpusPack.ts da fonti ufficiali del sito + wiki snapshot.
 * Uso: node Deploy/build-vinny-corpus.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const website = path.join(root, "WebSite/src");

function readJson(p) {
  return JSON.parse(fs.readFileSync(p, "utf8"));
}

function stripWikiLinks(s) {
  return String(s || "")
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, "$1 ($2)")
    .replace(/\*\*/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function walk(dir, acc = []) {
  if (!fs.existsSync(dir)) return acc;
  for (const name of fs.readdirSync(dir)) {
    const p = path.join(dir, name);
    const st = fs.statSync(p);
    if (st.isDirectory()) walk(p, acc);
    else acc.push(p);
  }
  return acc;
}

/** Visibilità: public | login | staff | seasonal | spoiler-risk */
function visibilityForPath(pathname) {
  const p = String(pathname || "");
  if (p.startsWith("/staff/") || p === "/staff/") return "staff";
  if (p.startsWith("/dashboard/") || p === "/dashboard/") return "login";
  if (p.startsWith("/r/") || p === "/r/") return "staff";
  if (["/albero/", "/rewind/", "/propositi/", "/evento/"].some((x) => p === x || p.startsWith(x))) return "seasonal";
  if (p.startsWith("/quiz/") || p.includes("music-quiz") || p.includes("wordle")) return "spoiler-risk";
  if (
    ["/profilo/", "/notifications/", "/tickets/", "/personalizza/", "/dati/", "/appelli/", "/confessionale/", "/bacheca/"].some(
      (x) => p === x || p.startsWith(x),
    )
  )
    return "login";
  return "public";
}

const BLOCKED_WIKI = new Set(["staff", "moderation", "admin", "partner", "ticket", "dev", "mod", "highstaff"]);

function wikiChunks(file, botLabel) {
  const data = readJson(file);
  const out = [];
  let n = 0;
  for (const cat of data.categories || []) {
    const key = String(cat.id || "").toLowerCase();
    const vis = BLOCKED_WIKI.has(key) ? "staff" : "public";
    for (const c of cat.commands || []) {
      const inv = String(c.invoke || "").trim();
      if (!inv) continue;
      const desc = stripWikiLinks(c.description || c.blurb || "");
      const aliases = Array.isArray(c.aliases) && c.aliases.length ? ` Alias: ${c.aliases.join(", ")}.` : "";
      const usage = c.usage ? ` Uso: ${c.usage}.` : "";
      out.push({
        id: `wiki-${botLabel}-${n++}`,
        source: "wiki",
        visibility: vis,
        title: `${botLabel} ${cat.title || key}: ${inv}`,
        text: `${inv} — ${desc || "comando"}.${aliases}${usage} Path guida: /wiki/`,
        tags: ["wiki", botLabel, key, inv, vis],
        path: "/wiki/",
      });
    }
  }
  return out;
}

function pageChunks() {
  const files = walk(path.join(website, "app")).filter((p) => p.endsWith(`${path.sep}page.tsx`));
  const out = [];
  for (const file of files) {
    const rel = path.relative(path.join(website, "app"), path.dirname(file)).replace(/\\/g, "/");
    let pathname = rel === "." ? "/" : `/${rel}/`;
    pathname = pathname.replace(/\/+/g, "/");
    if (pathname.includes("[")) continue; // dynamic routes: skip or generic
    const src = fs.readFileSync(file, "utf8");
    const title =
      src.match(/title:\s*["'`]([^"'`]+)["'`]/)?.[1] ||
      src.match(/title:\s*meta\.title/)?.[0] && "Evento" ||
      pathname;
    const description =
      src.match(/description:\s*["'`]([^"'`]+)["'`]/)?.[1] ||
      src.match(/DESCRIPTION\s*=\s*["'`]([^"'`]+)["'`]/)?.[1] ||
      "";
    if (!description && title === pathname) continue;
    const vis = visibilityForPath(pathname);
    out.push({
      id: `page-${pathname}`,
      source: "page",
      visibility: vis,
      title: `Pagina sito: ${title} (${pathname})`,
      text: `${stripWikiLinks(description) || "Pagina del sito Vinili."} Percorso: ${pathname}. Visibilità tipica: ${vis}.`,
      tags: ["page", "sito", pathname, vis],
      path: pathname,
    });
  }
  return out;
}

function parseFaqTs() {
  const faqTs = fs.readFileSync(path.join(website, "lib/faq.ts"), "utf8");
  const items = [];
  const re =
    /id:\s*"([^"]+)"[\s\S]*?category:\s*"([^"]+)"[\s\S]*?title:\s*"([^"]+)"[\s\S]*?body:\s*"((?:\\.|[^"\\])*)"/g;
  let m;
  while ((m = re.exec(faqTs))) {
    items.push({
      id: m[1],
      category: m[2],
      title: m[3],
      body: stripWikiLinks(m[4].replace(/\\n/g, "\n").replace(/\\"/g, '"')),
    });
  }
  return items;
}

function rulesChunks() {
  const snap = readJson(path.join(website, "lib/rules-snapshot.json"));
  const out = [
    {
      id: "rules-disclaimer-snap",
      source: "rules",
      visibility: "public",
      title: "Disclaimer regolamento",
      text: String(snap.disclaimer || ""),
      tags: ["regole", "public"],
      path: "/regole/",
    },
  ];
  for (const r of snap.rules || []) {
    out.push({
      id: `rules-snap-${r.id}`,
      source: "rules",
      visibility: "public",
      title: `${r.id} ${r.title}`,
      text: String(r.body || ""),
      tags: ["regole", r.category, "public"],
      path: "/regole/",
    });
  }
  return out;
}

const howto = [
  // kept short set + boost; pack already had many — rebuild includes fuller list below via previous howto + pages
];

const HOWTO_FULL = [
  ["discord", "Come invito un amico sul server?", "Dal sito: pulsante Discord in cima. Oppure link d’invito ufficiale. Chi entra: regole + presentazione.", "public", "/"],
  ["discord", "Come cambio nickname sul server?", "Da Discord (nickname del server). Su Vinili spesso serve unlock da /perks/ (livello/boost/donazione).", "public", "/perks/"],
  ["discord", "Come segnalo un utente?", "Non rispondere. Staff in chat o /tickets/ con prove.", "public", "/tickets/"],
  ["boost", "Come faccio a boostare il server?", "Da Discord: menu server → Boost/Potenzia. Serve Nitro o boost account. Perks in /perks/.", "public", "/perks/"],
  ["voto", "Come voto Vinili?", "/vote/ → Discadia/Top.gg. Spesso EXP + ruolo Voter.", "public", "/vote/"],
  ["prefisso", "Qual è il prefisso comandi?", "Di solito + (es. +help +rank) e slash /. Guida /wiki/.", "public", "/wiki/"],
  ["musica", "Come metto musica in vocale?", "Entra in vocale e usa +play / comandi in /wiki/. Volume ok, niente disturbare.", "public", "/wiki/"],
  ["sito", "Cos’è Personalizza?", "/personalizza/: rank card, colori, custom role/voc se sbloccati. Login Discord.", "login", "/personalizza/"],
  ["sito", "Cos’è il Confessionale?", "Spazio per sfogarsi/segnalare anche senza firmarsi. Urgenze mod: /tickets/.", "login", "/confessionale/"],
  ["sito", "Music Quiz / Wordle: dove sono?", "/quiz/ e /music-quiz/. Vinny non dà spoiler/soluzioni.", "spoiler-risk", "/quiz/"],
  ["eventi", "Dove sono le regole evento?", "Annunci Discord. Cambiano ogni stagione. /evento/ per hub pubblico.", "seasonal", "/evento/"],
  ["staff-area", "Cos’è /staff/ sul sito?", "Area riservata allo staff (non pubblica). I membri usano chat staff o /tickets/.", "staff", "/staff/"],
  ["dashboard", "Cos’è la Dashboard?", "Pannello per chi gestisce il bot Vinili sul PROPRIO server. Login + permessi admin.", "login", "/dashboard/"],
  ["appelli", "Come faccio un appeal ban/mute?", "Pagina /appelli/ con login Discord, se sei eleggibile.", "login", "/appelli/"],
  ["dati", "Come esporto/cancello i miei dati?", "Pagina /dati/ dopo login Discord.", "login", "/dati/"],
  ["status", "Come vedo se i bot sono online?", "Pagina /status/ in tempo reale.", "public", "/status/"],
  ["serata", "Cos’è Serata Film?", "Si guarda insieme in vocale; countdown su /seratafilm/.", "public", "/seratafilm/"],
  ["app", "Come installo l’app?", "Pagina /app/: PWA telefono o download Windows.", "public", "/app/"],
  ["ruoli", "Cosa sono i ruoli custom?", "Ruoli inventati dai membri: /ruoli/ e /personalizza/ se sbloccati.", "public", "/ruoli/"],
  ["feedback", "Come do feedback?", "/feedback/: idee/segnalazioni e voti sulle proposte.", "public", "/feedback/"],
  ["bacheca", "Cos’è la Bacheca?", "Wall community su /bacheca/ (login per interagire).", "login", "/bacheca/"],
  ["sponsor", "Come sponsorizzo?", "/sponsor/: canale dedicato, blog, spazio sito; prezzi in pagina.", "public", "/sponsor/"],
  ["donazioni", "Come dono?", "/donazioni/ PayPal paypal.me/vinilishop → Donator/VIP/VIP+.", "public", "/donazioni/"],
  ["privacy", "Password Discord sul sito?", "No, OAuth ufficiale. Dettagli /privacy/ /cookie/ /terms/.", "public", "/privacy/"],
  ["albero", "Cos’è l’Albero?", "Attività stagionale /albero/. Se fuori stagione può essere chiusa.", "seasonal", "/albero/"],
  ["rewind", "Cos’è Rewind/Wrapped?", "/rewind/: riepilogo community stagionale; disponibilità a stagione.", "seasonal", "/rewind/"],
];

const botFaq = readJson(path.join(website, "lib/bot-faq-data.json"));
const siteFaq = parseFaqTs();

const chunks = [];

for (const x of siteFaq) {
  chunks.push({
    id: `site-faq-${x.id}`,
    source: "faq",
    visibility: "public",
    title: x.title,
    text: x.body,
    tags: ["faq", x.category, "public"],
    path: "/faq/",
  });
}

for (const [i, x] of botFaq.items.entries()) {
  chunks.push({
    id: `bot-faq-${i}`,
    source: "bot-faq",
    visibility: "public",
    title: x.title,
    text: stripWikiLinks(String(x.body || "").replace(/\n+/g, " ")),
    tags: ["bot-faq", x.category, x.tag, "public", "dashboard"],
    path: "/faq/#bot",
  });
}

for (const [tag, q, a, visibility, p] of HOWTO_FULL) {
  chunks.push({
    id: `howto-${tag}-${chunks.length}`,
    source: "howto",
    visibility,
    title: q,
    text: a,
    tags: [tag, "howto", visibility],
    path: p,
  });
}

chunks.push(...pageChunks());
chunks.push(...rulesChunks());
chunks.push(...wikiChunks(path.join(website, "lib/wiki-prod.json"), "Vinili"));
chunks.push(...wikiChunks(path.join(website, "lib/wiki-coffee.json"), "Console"));
chunks.push(...wikiChunks(path.join(website, "lib/wiki-groove.json"), "Groove"));

// Policy meta
chunks.push({
  id: "meta-visibility-policy",
  source: "meta",
  visibility: "public",
  title: "Come Vinny decide cosa dire",
  text: "Ogni pezzo ha una visibility: public (ok a tutti), login (funzioni con Discord login), staff (area/staff-only: non linkare /staff/ ai membri; in anteprima HS puoi spiegare fatti non segreti), seasonal (controlla se la stagione è aperta), spoiler-risk (mai soluzioni quiz/eventi). Se non sei sicuro: non inventare e di’ di non saperlo con certezza.",
  tags: ["meta", "policy", "public"],
  path: "/faq/",
});

const pack = {
  generatedAt: new Date().toISOString(),
  chunkCount: chunks.length,
  chunks,
  // legacy fields kept empty-ish for older loaders
  siteFaq,
  botFaq: botFaq.items,
  howto: HOWTO_FULL.map(([tag, q, a]) => ({ tag, q, a })),
  vetrinaGuide: [],
};

const dest = path.join(root, "Bots/src/Vinili/site/http/siteVinnyCorpusPack.ts");
const body = `"use strict";

/** Corpus Vinny: pagine sito + FAQ + wiki snapshot + regole. Generato: ${pack.generatedAt} */
const PACK = ${JSON.stringify(pack, null, 2)};

export = PACK;
`;
fs.writeFileSync(dest, body);
console.log("wrote", dest, "chunks", chunks.length, "bytes", body.length);
const byVis = {};
for (const c of chunks) byVis[c.visibility] = (byVis[c.visibility] || 0) + 1;
console.log("by visibility", byVis);

"use strict";

/**
 * Retrieval Vinny: corpus a chunk + ranking lessicale (BM25-lite).
 * Niente fine-tuning: a ogni domanda prende solo i pezzi rilevanti.
 */

export type VinnyVisibility = "public" | "login" | "staff" | "seasonal" | "spoiler-risk";

export type VinnyChunk = {
  id: string;
  source: string;
  title: string;
  text: string;
  tags?: string[];
  visibility?: VinnyVisibility | string;
  path?: string;
};

type IndexedChunk = VinnyChunk & {
  tokens: string[];
  tf: Map<string, number>;
  len: number;
};

const STOP = new Set([
  "a",
  "ad",
  "al",
  "alla",
  "allo",
  "ai",
  "agli",
  "che",
  "chi",
  "come",
  "con",
  "cosa",
  "cose",
  "da",
  "dai",
  "dal",
  "dalla",
  "di",
  "dei",
  "del",
  "della",
  "dello",
  "e",
  "ed",
  "è",
  "gli",
  "i",
  "il",
  "in",
  "io",
  "la",
  "le",
  "lo",
  "ma",
  "mi",
  "nei",
  "nel",
  "nella",
  "non",
  "o",
  "per",
  "più",
  "po",
  "qual",
  "quale",
  "quali",
  "quando",
  "quanto",
  "quella",
  "quelle",
  "quelli",
  "quello",
  "questa",
  "queste",
  "questi",
  "questo",
  "se",
  "si",
  "sono",
  "su",
  "sul",
  "sulla",
  "tra",
  "tu",
  "un",
  "una",
  "uno",
  "vi",
  "voi",
  "the",
  "and",
  "for",
  "with",
]);

/** Espansione query IT (sinonimi / alias community). */
const EXPAND: Record<string, string[]> = {
  gratis: ["pagare", "pagamento", "soldi", "costo", "donazioni"],
  pagare: ["gratis", "donazioni", "vip"],
  livello: ["livelli", "exp", "esperienza", "rank", "perks", "classifiche"],
  livelli: ["livello", "exp", "perks"],
  musica: ["canzone", "coda", "vocale", "spotify", "wiki"],
  partnership: ["partner", "pm", "partnermanager", "invito"],
  partner: ["partnership", "pm"],
  staff: ["candidature", "helper", "moderazione"],
  candidatura: ["candidature", "staff", "helper"],
  ticket: ["tickets", "supporto", "aiuto"],
  regole: ["regolamento", "sanzioni", "mute", "ban"],
  regolamento: ["regole"],
  vetrina: ["scheda", "voto", "recensione", "server", "bot"],
  comando: ["comandi", "wiki", "prefisso", "slash"],
  comandi: ["comando", "wiki", "bot"],
  donazione: ["donazioni", "vip", "paypal", "perks"],
  donazioni: ["donazione", "vip", "donator"],
  boost: ["booster", "nitro", "perks", "boostare", "potenzia", "potenziare"],
  boostare: ["boost", "booster", "nitro", "perks", "server"],
  booster: ["boost", "boostare", "nitro", "perks"],
  nitro: ["boost", "booster", "boostare"],
  privacy: ["eta", "età", "dati", "password"],
  eta: ["età", "anni", "privacy", "13", "14"],
  età: ["eta", "anni", "privacy"],
  quiz: ["wordle", "music-quiz", "giochi"],
  evento: ["eventi", "stagione", "classifica"],
  eventi: ["evento", "stagione"],
  founder: ["fondatore", "creatore", "owner", "proprietario", "staff"],
  fondatore: ["founder", "creatore", "owner"],
  creatore: ["founder", "fondatore"],
  staffer: ["staff", "organico", "helper", "mod", "moderatore"],
  staff: ["staffer", "organico", "team", "ruolo"],
  organico: ["staff", "roster", "team"],
  manager: ["founder", "admin", "staff"],
  admin: ["administrator", "staff", "manager"],
  helper: ["staff", "mod"],
  moderatore: ["mod", "staff", "senior"],
};

function fold(s?) {
  return String(s || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function tokenize(s?) {
  const raw = fold(s)
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/[^a-z0-9/+._-]+/gi, " ")
    .split(/\s+/)
    .filter(Boolean);
  const out = [];
  for (const t of raw) {
    if (t.length < 2 && !/^\d+$/.test(t)) continue;
    if (STOP.has(t)) continue;
    out.push(t);
    const extra = EXPAND[t];
    if (extra) for (const e of extra) if (!STOP.has(e)) out.push(fold(e));
  }
  return out;
}

function buildTf(tokens?) {
  const tf = new Map();
  for (const t of tokens || []) tf.set(t, (tf.get(t) || 0) + 1);
  return tf;
}

function indexChunks(chunks?) {
  const list = Array.isArray(chunks) ? chunks : [];
  const indexed: IndexedChunk[] = [];
  const df = new Map();
  for (const c of list) {
    if (!c || !c.text) continue;
    const bag = `${c.title || ""}\n${c.text}\n${(c.tags || []).join(" ")}`;
    const tokens = tokenize(bag);
    if (!tokens.length) continue;
    const tf = buildTf(tokens);
    const seen = new Set(tf.keys());
    for (const term of seen) df.set(term, (df.get(term) || 0) + 1);
    indexed.push({
      ...c,
      tokens,
      tf,
      len: tokens.length,
    });
  }
  const N = Math.max(1, indexed.length);
  const idf = new Map();
  for (const [term, d] of df) {
    idf.set(term, Math.log(1 + (N - d + 0.5) / (d + 0.5)));
  }
  const avgLen = indexed.reduce((s, c) => s + c.len, 0) / N;
  return { indexed, idf, avgLen, N };
}

function bm25Score(queryTokens?, chunk?: IndexedChunk, idf?, avgLen?) {
  if (!chunk || !queryTokens?.length) return 0;
  const k1 = 1.4;
  const b = 0.75;
  const titleFold = fold(chunk.title || "");
  const tagFold = fold((chunk.tags || []).join(" "));
  let score = 0;
  const seenQ = new Set(queryTokens);
  for (const term of seenQ) {
    const f = chunk.tf.get(term) || 0;
    if (!f) {
      if (titleFold.includes(term)) score += 1.1;
      else if (tagFold.includes(term)) score += 0.55;
      continue;
    }
    const idfV = idf.get(term) || 0.1;
    const denom = f + k1 * (1 - b + b * (chunk.len / Math.max(1, avgLen)));
    score += idfV * ((f * (k1 + 1)) / denom);
    if (titleFold.includes(term)) score += 0.85 * idfV;
    if (tagFold.includes(term)) score += 0.35 * idfV;
  }
  return score;
}

function formatHit(c?: VinnyChunk) {
  const src = c?.source || "meta";
  const vis = String(c?.visibility || "public").trim() || "public";
  const path = String(c?.path || "").trim();
  const title = String(c?.title || "").trim();
  const text = String(c?.text || "").trim();
  const pathBit = path ? ` path=${path}` : "";
  return `[${src}|${vis}${pathBit}] ${title}\n${text}`;
}

/**
 * @returns {{ text: string, hits: VinnyChunk[], scores: number[] }}
 */
function retrieveChunks(query?, chunks?, opts?) {
  const k = Math.max(1, Math.min(20, Number(opts?.k) || 8));
  const maxChars = Math.max(800, Math.min(14000, Number(opts?.maxChars) || 6500));
  const minScore = Number(opts?.minScore);
  const floor = Number.isFinite(minScore) ? minScore : 0.35;
  const qTokens = tokenize(query);
  const { indexed, idf, avgLen } = indexChunks(chunks);
  if (!indexed.length) return { text: "", hits: [], scores: [] };

  const ranked = indexed
    .map((c) => ({ c, score: bm25Score(qTokens, c, idf, avgLen) }))
    .sort((a, b) => b.score - a.score);

  const hits = [];
  const scores = [];
  let used = 0;
  for (const row of ranked) {
    if (hits.length >= k) break;
    if (row.score < floor && hits.length >= 3) break;
    const block = formatHit(row.c);
    if (used + block.length > maxChars && hits.length >= 3) break;
    hits.push(row.c);
    scores.push(Number(row.score.toFixed(3)));
    used += block.length + 2;
  }

  /* se la query è vaghissima, dai comunque i top 3 del corpus statico */
  if (!hits.length) {
    for (const row of ranked.slice(0, 3)) {
      hits.push(row.c);
      scores.push(Number(row.score.toFixed(3)));
    }
  }

  return {
    text: hits.map(formatHit).join("\n\n"),
    hits,
    scores,
  };
}

export = {
  tokenize,
  retrieveChunks,
  formatHit,
};

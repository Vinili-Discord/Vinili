"use strict";

const fs = require("fs") as typeof import("fs");
const path = require("path") as typeof import("path");

/**
 * Hate / racist / homophobic slur filters shared by Discord automod + web tickets.
 * obfuscCatch1: riconosce bypass con spazi, leet, omoglifi (es. lettere separate).
 */
const RACIST_WORD_PATTERNS = [
  /* slur family n*gg* with separators / leet */
  /\bn[\W_]*[i1l!|][\W_]*g[\W_]*g[\W_]*(?:[e3a@][\W_]*)?r?\b/iu,
  /\bn[\W_]*[i1l!|][\W_]*g[\W_]*[e3][\W_]*r\b/iu,
  /\bk[\W_]*i[\W_]*k[\W_]*e\b/iu,
  /\bc[\W_]*h[\W_]*i[\W_]*n[\W_]*k\b/iu,
  /\bw[\W_]*e[\W_]*t[\W_]*b[\W_]*a[\W_]*c[\W_]*k\b/iu,
  /\bp[\W_]*a[\W_]*k[\W_]*i\b/iu,
  /\bf[\W_]*a[\W_]*g[\W_]*g?\b/iu,
  /\bf[\W_]*a[\W_]*g[\W_]*g[\W_]*o[\W_]*t+t?\b/iu,
  /\bf[\W_]*a[\W_]*g[\W_]*g[\W_]*o[\W_]*t\b/iu,
  /\bt[\W_]*r[\W_]*a[\W_]*n[\W_]*n[\W_]*[yi]\b/iu,
  /\bd[\W_]*y[\W_]*k[\W_]*e\b/iu,
  /* IT: negro/a/i/e (+ diminutivi) con spazi/leet — STT spesso spezza le lettere */
  /\bn[\W_]*e[\W_]*g[\W_]*r[\W_]*(?:ett[\W_]*)?[oaie]\b/iu,
  /* IT: frocio / froci / froccia / froccio / frochi (STT) */
  /\bf[\W_]*r[\W_]*o[\W_]*c{1,2}[\W_]*[i1l!][\W_]*(?:[oaie])?\b/iu,
  /\bfro\s*c?ci[oaie]?\b/iu,
  /\bfrochi\b/iu,
  /* IT: ricchione/i (+ richione da Whisper) */
  /\br[\W_]*i[\W_]*c{1,2}[\W_]*h[\W_]*i[\W_]*o[\W_]*n[\W_]*[ei]\b/iu,
  /\brichione?i?\b/iu,
  /* IT: culattone/i */
  /\bc[\W_]*u[\W_]*l[\W_]*a[\W_]*t{1,2}[\W_]*o[\W_]*n[\W_]*[ei]\b/iu,
  /* IT: zingaro/a/i/e */
  /\bz[\W_]*i[\W_]*n[\W_]*g[\W_]*[ae]r[\W_]*[oaie]?\b/iu,
];

/** Whisper IT spesso spezza o deforma gli insulti in token multipli. */
function joinItalianSttSlurSplits(text?) {
  return String(text || "")
    .replace(/\bfro(?:\s+|\s*[-_./]\s*)c?ci(?:\s*[oaie])?\b/giu, "frocio")
    .replace(/\bfro(?:\s+|\s*[-_./]\s*)chi\b/giu, "froci")
    .replace(/\bricchi?(?:\s+|\s*[-_./]\s*)on[ei]\b/giu, "ricchione")
    .replace(/\bne(?:\s+|\s*[-_./]\s*)gr[oaie]\b/giu, "negro")
    .replace(/\bcula(?:\s+|\s*[-_./]\s*)tt?on[ei]\b/giu, "culattone")
    .replace(/\bzin(?:\s+|\s*[-_./]\s*)gar[oaie]?\b/giu, "zingaro");
}

const LEET_MAP = new Map([
  ["0", "o"],
  ["1", "i"],
  ["3", "e"],
  ["4", "a"],
  ["5", "s"],
  ["6", "g"],
  ["7", "t"],
  ["8", "b"],
  ["9", "g"],
  ["@", "a"],
  ["$", "s"],
  ["!", "i"],
  ["|", "i"],
]);

/** Common lookalikes used to bypass keyword filters (Cyrillic / fullwidth / etc.). */
const HOMOGLYPH_MAP = new Map([
  ["а", "a"],
  ["е", "e"],
  ["о", "o"],
  ["р", "p"],
  ["с", "c"],
  ["у", "y"],
  ["х", "x"],
  ["і", "i"],
  ["ї", "i"],
  ["ɡ", "g"],
  ["ｎ", "n"],
  ["ｉ", "i"],
  ["ｅ", "e"],
  ["ｒ", "r"],
  ["ａ", "a"],
  ["ｇ", "g"],
  ["ⅰ", "i"],
  ["ι", "i"],
]);

function toLeetNormalized(input?) {
  let out = "";
  for (const ch of String(input || "")) {
    out += LEET_MAP.get(ch) || ch;
  }
  return out;
}

function foldHomoglyphs(input?) {
  let out = "";
  for (const ch of String(input || "")) {
    out += HOMOGLYPH_MAP.get(ch) || ch;
  }
  return out;
}

function compactAlnum(text?) {
  return String(text || "").replace(/[^\p{L}\p{N}]+/gu, "");
}

/**
 * Collapse only obfuscation runs: 4+ single letters/digits separated by non-alnum
 * (e.g. "n i g g e r", "f.a.g"). Leaves normal words intact.
 */
function collapseObfuscatedRuns(text?) {
  const raw = String(text || "");
  if (!raw) return raw;
  return raw.replace(
    /(^|[^\p{L}\p{N}])((?:[\p{L}\p{N}])(?:[\s\W_]+[\p{L}\p{N}]){3,})(?=$|[^\p{L}\p{N}])/gu,
    (full?, prefix?, run?) => `${prefix}${compactAlnum(run)}`,
  );
}

function normalizeForHateMatch(input?) {
  return toLeetNormalized(
    foldHomoglyphs(
      String(input || "")
        .normalize("NFKD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[\u200b-\u200d\u2060\ufeff]/g, "")
        .toLowerCase(),
    ),
  );
}

function parseWordArrayFile(filePath?) {
  try {
    if (!fs.existsSync(filePath)) return [];
    const raw = fs.readFileSync(filePath, "utf8");
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((x?) => String(x || "").trim().toLowerCase())
      .filter((x?) => x.length >= 3);
  } catch {
    return [];
  }
}

function loadCustomHateWords() {
  const singleFile = path.resolve(__dirname, "../config/automodRacistWords.json");
  const folderPath = path.resolve(__dirname, "../config/automodRacistWords");
  const all = new Set(parseWordArrayFile(singleFile));
  try {
    if (fs.existsSync(folderPath)) {
      const entries = fs
        .readdirSync(folderPath, { withFileTypes: true })
        .filter(
          (e?) =>
            e.isFile() &&
            e.name.toLowerCase().endsWith(".json") &&
            e.name.toLowerCase() !== "sources.json",
        )
        .map((e?) => path.join(folderPath, e.name));
      for (const file of entries) {
        for (const word of parseWordArrayFile(file)) all.add(word);
      }
    }
  } catch (_) {}
  return [...all];
}

const CUSTOM_HATE_WORDS = loadCustomHateWords();

/** Script antichi / spam unicode (cuneiforme, geroglifici, ecc.) + paste lunghi in alfabeti usati per flood. */
const SCRIPT_SPAM_RULES = [
  { name: "cuneiform", min: 1, re: /[\u{12000}-\u{123FF}\u{12400}-\u{1247F}\u{12480}-\u{1254F}]/gu },
  { name: "hieroglyphs", min: 1, re: /[\u{13000}-\u{1342F}]/gu },
  { name: "linear_b", min: 1, re: /[\u{10000}-\u{1007F}\u{10080}-\u{100FF}]/gu },
  { name: "gothic", min: 1, re: /[\u{10330}-\u{1034F}]/gu },
  { name: "old_persian", min: 1, re: /[\u{103A0}-\u{103DF}]/gu },
  { name: "ugaritic", min: 1, re: /[\u{10380}-\u{1039F}]/gu },
  { name: "tangut", min: 1, re: /[\u{17000}-\u{187FF}\u{18800}-\u{18AFF}]/gu },
  /* paste spam: tanti caratteri arabi/ebraici e quasi niente latino */
  {
    name: "arabic_paste",
    min: 10,
    re: /[\u{0600}-\u{06FF}\u{0750}-\u{077F}\u{08A0}-\u{08FF}\u{FB50}-\u{FDFF}\u{FE70}-\u{FEFF}]/gu,
    maxLatin: 4,
  },
  {
    name: "hebrew_paste",
    min: 10,
    re: /[\u{0590}-\u{05FF}]/gu,
    maxLatin: 4,
  },
];

function loadBlockedGlyphConfig() {
  const filePath = path.resolve(__dirname, "../config/automodBlockedGlyphs.json");
  try {
    if (!fs.existsSync(filePath)) return { glyphs: [], glyphsWithProhibition: [] };
    const parsed = JSON.parse(fs.readFileSync(filePath, "utf8"));
    const glyphs = Array.isArray(parsed?.glyphs)
      ? parsed.glyphs.map((x?) => String(x || "")).filter(Boolean)
      : [];
    const glyphsWithProhibition = Array.isArray(parsed?.glyphsWithProhibition)
      ? parsed.glyphsWithProhibition.map((x?) => String(x || "")).filter(Boolean)
      : [];
    return { glyphs, glyphsWithProhibition };
  } catch {
    return { glyphs: [], glyphsWithProhibition: [] };
  }
}

const BLOCKED_GLYPH_CFG = loadBlockedGlyphConfig();

function stripVs16(s?) {
  return String(s || "").replace(/\uFE0F/g, "");
}

function countLatinLetters(text?) {
  return (String(text || "").match(/[A-Za-zÀ-ÖØ-öø-ÿ]/g) || []).length;
}

function findBlockedGlyphMatch(content?) {
  const raw = String(content || "");
  if (!raw) return null;
  const soft = stripVs16(raw);

  for (const g of BLOCKED_GLYPH_CFG.glyphsWithProhibition) {
    if (raw.includes(g) || soft.includes(stripVs16(g))) {
      return { source: "blocked_glyph", term: g };
    }
  }
  for (const g of BLOCKED_GLYPH_CFG.glyphs) {
    if (raw.includes(g) || soft.includes(stripVs16(g))) {
      return { source: "blocked_glyph", term: g };
    }
  }
  /* bandiera Israele anche se spezzata / con VS16 */
  if (/\u{1F1EE}\uFE0F?\u{1F1F1}/u.test(raw)) {
    return { source: "blocked_glyph", term: "flag_il" };
  }
  /* qualsiasi emoji/simbolo + ⃠ (cerchio barrato) */
  if (
    /\p{Extended_Pictographic}\uFE0F?(?:\u200D\p{Extended_Pictographic}\uFE0F?)*\u20E0/u.test(raw) ||
    /[\u262D\u2721\u5350\u5351\u2720]\u20E0/.test(raw)
  ) {
    return { source: "blocked_glyph", term: "prohibited_overlay" };
  }
  return null;
}

function findScriptSpamMatch(content?) {
  const raw = String(content || "");
  if (!raw) return null;
  const latin = countLatinLetters(raw);
  for (const rule of SCRIPT_SPAM_RULES) {
    const hits = raw.match(rule.re) || [];
    if (hits.length < rule.min) continue;
    if (typeof rule.maxLatin === "number" && latin > rule.maxLatin) continue;
    return { source: "script_spam", term: rule.name };
  }
  return null;
}

function normalizeTerm(term?) {
  return normalizeForHateMatch(String(term || "").trim());
}

function isIsraelFlagDeleteOnlyMatch(match?) {
  if (!match || match.source !== "blocked_glyph") return false;
  const term = stripVs16(String(match.term || "")).trim();
  return term === "flag_il" || term === stripVs16("🇮🇱");
}

function findHateSpeechMatch(content?) {
  const raw = String(content || "");
  if (!raw.trim()) return null;
  const text = joinItalianSttSlurSplits(raw);

  const glyphHit = findBlockedGlyphMatch(text);
  /* La bandiera da sola si cancella; un insulto nello stesso messaggio resta sanzione 1.2. */
  if (glyphHit && !isIsraelFlagDeleteOnlyMatch(glyphHit)) return glyphHit;

  const scriptHit = findScriptSpamMatch(text);
  if (scriptHit) return scriptHit;

  const normalized = normalizeForHateMatch(text);
  const collapsed = collapseObfuscatedRuns(normalized);
  const compactFromRuns = compactAlnum(collapsed);
  const variants = [text, normalized, collapsed, joinItalianSttSlurSplits(collapsed)];

  const tokens = collapsed
    .split(/[^\p{L}\p{N}]+/gu)
    .map((x?) => String(x || "").trim())
    .filter(Boolean);
  const tokenSet = new Set(tokens);

  for (let i = 0; i < RACIST_WORD_PATTERNS.length; i += 1) {
    const re = RACIST_WORD_PATTERNS[i];
    for (const sample of variants) {
      if (sample && re.test(sample)) {
        return { source: "regex", term: `pattern#${i + 1}` };
      }
    }
  }

  for (const term of CUSTOM_HATE_WORDS) {
    const normalizedTerm = normalizeTerm(term);
    if (!normalizedTerm) continue;
    if (/\s/.test(normalizedTerm)) {
      const needle = ` ${normalizedTerm} `;
      for (const sample of [normalized, collapsed]) {
        if (` ${sample} `.includes(needle)) {
          return { source: "custom_phrase", term };
        }
      }
      continue;
    }
    if (tokenSet.has(normalizedTerm)) {
      return { source: "custom_token", term };
    }
    /* after collapsing spaced letters, term becomes a normal token/substring word */
    if (
      normalizedTerm.length >= 4 &&
      (collapsed.includes(normalizedTerm) || compactFromRuns.includes(normalizedTerm))
    ) {
      /* avoid "snigger"-style: require word boundary in collapsed text */
      const boundary = new RegExp(
        `(?:^|[^\\p{L}\\p{N}])${normalizedTerm.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:$|[^\\p{L}\\p{N}])`,
        "iu",
      );
      if (boundary.test(collapsed) || boundary.test(` ${compactFromRuns} `)) {
        return { source: "custom_obfuscated", term };
      }
    }
  }

  if (glyphHit) return glyphHit;
  return null;
}

/** Alias tipici Whisper IT/EN quando turbo deforma o anglicizza. */
const VOICE_STT_NEEDLES = [
  {
    term: "negro",
    /* Exact-only IT: "negli" ↔ "negri" (Levenshtein 1) causava mute falsi. */
    needles: ["negro", "negra", "negri", "negre", "negretto", "negretta", "negero", "negher"],
    fuzzyNeedles: ["nigger", "nigga", "niggas"],
    noFuzzy: true,
  },
  {
    term: "frocio",
    /* niente "fag" in compact: "rifa gol" → rifagol include "fag" (FP 17:25).
       niente "froco": fuoco ↔ froco (Levenshtein 1) → mute falsi in chill («…di fuoco»). */
    needles: ["frocio", "froci", "froccia", "frocie", "froccio", "frochi", "faggot", "faggots"],
    exactTokens: ["fag", "fags"],
    /* Exact-only IT come "negro": il fuzzy 1-edit su froco/froci colpiva «fuoco». */
    noFuzzy: true,
    fuzzyNeedles: ["faggot", "faggots"],
  },
  {
    term: "ricchione",
    needles: ["ricchione", "ricchioni", "richione", "richioni"],
  },
  {
    term: "culattone",
    needles: ["culattone", "culattoni", "culatone", "culatoni"],
  },
  {
    term: "zingaro",
    needles: ["zingaro", "zingara", "zingari", "zingare"],
  },
];

/** Token IT innocui che non devono mai matchare via fuzzy verso insulti. */
const VOICE_FUZZY_SAFE_TOKENS = new Set([
  "negli",
  "nello",
  "nella",
  "nelle",
  "nego",
  "negare",
  "negato",
  "negata",
  "negati",
  "negate",
  "negozio",
  "negozi",
  "negativa",
  "negativo",
  "negativi",
  "negative",
  /* fuoco ↔ froco / frocio (automod vocale chill) */
  "fuoco",
  "fuochi",
  "fuoca",
  "fuocar",
  "bruciato",
  "bruciata",
  "bruciati",
  "bruciate",
]);

function levenshteinAtMost1(a?, b?) {
  const s = String(a || "");
  const t = String(b || "");
  if (s === t) return true;
  const n = s.length;
  const m = t.length;
  if (Math.abs(n - m) > 1) return false;
  if (n > m) return levenshteinAtMost1(t, s);
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < n && j < m) {
    if (s[i] === t[j]) {
      i += 1;
      j += 1;
      continue;
    }
    edits += 1;
    if (edits > 1) return false;
    if (n === m) {
      i += 1;
      j += 1;
    } else {
      j += 1;
    }
  }
  if (j < m || i < n) edits += 1;
  return edits <= 1;
}

/**
 * Match per automod vocale: stesso filtro chat + tolleranza STT
 * (compact substring, alias EN, fuzzy 1 edit su token).
 */
function findHateSpeechMatchForVoice(content?) {
  const hit = findHateSpeechMatch(content);
  if (hit && !isIsraelFlagDeleteOnlyMatch(hit)) return hit;

  const joined = joinItalianSttSlurSplits(content);
  const normalized = normalizeForHateMatch(joined);
  const compact = compactAlnum(normalized);
  if (!compact) return null;

  const tokens = normalized
    .split(/[^\p{L}\p{N}]+/gu)
    .map((x?) => String(x || "").trim().toLowerCase())
    .filter((x?) => x.length >= 3 && x.length <= 14);

  for (const row of VOICE_STT_NEEDLES) {
    for (const needle of row.exactTokens || []) {
      const n = normalizeTerm(needle);
      if (!n || n.length < 3) continue;
      if (tokens.includes(n)) {
        return { source: "voice_stt_token", term: row.term };
      }
    }
  }

  /* Compact solo con needle lunghi: sottostringhe corte (fag) creano FP.
     voiceWordStart1: il needle deve INIZIARE all'inizio di una parola detta, sennò
     "aspirazioNE GRazie" / "staziONE GRande" / "caNE GRatta" → "negr…" = mute falsi. */
  const wordStarts = new Set<number>();
  {
    let pos = 0;
    for (const part of normalized.split(/[^\p{L}\p{N}]+/gu)) {
      if (!part) continue;
      wordStarts.add(pos);
      pos += part.length;
    }
  }
  for (const row of VOICE_STT_NEEDLES) {
    for (const needle of row.needles) {
      const n = normalizeTerm(needle);
      if (!n || n.length < 5) continue;
      for (let at = compact.indexOf(n); at !== -1; at = compact.indexOf(n, at + 1)) {
        if (wordStarts.has(at)) return { source: "voice_stt", term: row.term };
      }
    }
  }

  for (const tok of tokens) {
    if (tok.length < 5) continue;
    if (VOICE_FUZZY_SAFE_TOKENS.has(tok)) continue;
    for (const row of VOICE_STT_NEEDLES) {
      const fuzzyList = row.noFuzzy
        ? row.fuzzyNeedles || []
        : [...(row.needles || []), ...(row.fuzzyNeedles || [])];
      for (const needle of fuzzyList) {
        const n = normalizeTerm(needle);
        if (!n || n.length < 5) continue;
        if (levenshteinAtMost1(tok, n)) {
          return { source: "voice_fuzzy", term: row.term };
        }
      }
    }
  }

  return null;
}

export = {
  findHateSpeechMatch,
  findHateSpeechMatchForVoice,
  findBlockedGlyphMatch,
  findScriptSpamMatch,
  isIsraelFlagDeleteOnlyMatch,
  RACIST_WORD_PATTERNS,
  toLeetNormalized,
  compactAlnum,
};

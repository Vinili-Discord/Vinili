"use strict";

const fs = require("fs") as typeof import("fs");
const path = require("path") as typeof import("path");

const MAX_MSG = 1000;
const MAX_HISTORY = 6;
const WINDOW_MS = 10 * 60 * 1000;
const MAX_HITS = 20;

const hitsByKey = new Map();
let envKeysHydrated = false;

const { HARD_RULES, listStaticChunks } = require("./siteVinnyKnowledge") as typeof import("./siteVinnyKnowledge");
const { retrieveChunks } = require("./siteVinnyRetrieval") as typeof import("./siteVinnyRetrieval");
const { loadMemoryChunks, maybeLearnFromTurn, extractTeachPayload } =
  require("./siteVinnyMemory") as typeof import("./siteVinnyMemory");

/** Se site-api è partito prima della chiave, recupera XAI/GROQ/OPENAI dai .env senza riavvio completo. */
function hydrateLlmKeysFromDotenv() {
  if (envKeysHydrated) return;
  envKeysHydrated = true;
  const want = ["XAI_API_KEY", "VINNY_XAI_API_KEY", "VINNY_XAI_MODEL", "GROQ_API_KEY", "VINNY_GROQ_API_KEY", "VINNY_GROQ_MODEL", "OPENAI_API_KEY", "VINNY_OPENAI_API_KEY", "VINNY_OPENAI_MODEL"];
  if (want.every((k?) => process.env[k] != null && String(process.env[k]).trim())) return;
  const root = path.resolve(__dirname, "../../..");
  const files = [
    path.join(process.cwd(), ".env"),
    path.resolve(root, "../../.env"),
    path.resolve(root, "../.env"),
    path.join(root, ".env"),
  ];
  for (const envPath of files) {
    try {
      if (!fs.existsSync(envPath)) continue;
      for (const line of fs.readFileSync(envPath, "utf8").split(/\n/)) {
        const t = line.trim();
        if (!t || t.startsWith("#")) continue;
        const eq = t.indexOf("=");
        if (eq < 1) continue;
        const key = t.slice(0, eq).trim();
        if (!want.includes(key)) continue;
        if (process.env[key] != null && String(process.env[key]).trim()) continue;
        let val = t.slice(eq + 1).trim();
        if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
          val = val.slice(1, -1);
        }
        if (key) process.env[key] = val;
      }
    } catch (_) {}
  }
}

/**
 * Preferenza: xAI Grok → Groq → OpenAI.
 * Cursor non c’entra: niente limiti Cursor.
 */
function resolveLlm() {
  hydrateLlmKeysFromDotenv();
  const xaiKey = String(process.env.XAI_API_KEY || process.env.VINNY_XAI_API_KEY || "").trim();
  if (xaiKey) {
    return {
      kind: "xai",
      apiKey: xaiKey,
      url: "https://api.x.ai/v1/chat/completions",
      /* modelli disponibili sull’account; override con VINNY_XAI_MODEL */
      model: String(process.env.VINNY_XAI_MODEL || "grok-4.7").trim() || "grok-4.7",
    };
  }
  const groqKey = String(process.env.GROQ_API_KEY || process.env.VINNY_GROQ_API_KEY || "").trim();
  if (groqKey) {
    /* llama-3.3-70b-versatile e simili: ritirati / 404 su molti account Groq */
    const groqDead = new Set(["llama-3.3-70b-versatile", "llama-3.1-70b-versatile", "llama3-70b-8192"]);
    let groqModel = String(process.env.VINNY_GROQ_MODEL || "openai/gpt-oss-20b").trim() || "openai/gpt-oss-20b";
    if (groqDead.has(groqModel)) groqModel = "openai/gpt-oss-20b";
    return {
      kind: "groq",
      apiKey: groqKey,
      url: "https://api.groq.com/openai/v1/chat/completions",
      model: groqModel,
    };
  }
  const openaiKey = String(process.env.OPENAI_API_KEY || process.env.VINNY_OPENAI_API_KEY || "").trim();
  if (openaiKey) {
    return {
      kind: "openai",
      apiKey: openaiKey,
      url: "https://api.openai.com/v1/chat/completions",
      model: String(process.env.VINNY_OPENAI_MODEL || "gpt-4o-mini").trim() || "gpt-4o-mini",
    };
  }
  return null;
}

function clientIp(req?) {
  try {
    const cf = String(req?.headers?.["cf-connecting-ip"] || "").trim();
    if (cf) return cf;
  } catch (_) {}
  try {
    const xf = String(req?.headers?.["x-forwarded-for"] || "")
      .split(",")[0]
      .trim();
    if (xf) return xf;
  } catch (_) {}
  try {
    const ip = String(req?.ip || req?.socket?.remoteAddress || "").trim();
    if (ip) return ip;
  } catch (_) {}
  return "unknown";
}

function takeRateSlot(key?) {
  const k = String(key || "unknown");
  const now = Date.now();
  const prev = Array.isArray(hitsByKey.get(k)) ? hitsByKey.get(k) : [];
  const recent = prev.filter((t?) => now - Number(t) < WINDOW_MS);
  if (recent.length >= MAX_HITS) {
    hitsByKey.set(k, recent);
    return false;
  }
  recent.push(now);
  hitsByKey.set(k, recent);
  if (hitsByKey.size > 5000) {
    for (const [id, arr] of hitsByKey) {
      const keep = (arr || []).filter((t?) => now - Number(t) < WINDOW_MS);
      if (!keep.length) hitsByKey.delete(id);
      else hitsByKey.set(id, keep);
    }
  }
  return true;
}

function clip(s?, n?) {
  const t = String(s || "").trim();
  if (t.length <= n) return t;
  return `${t.slice(0, Math.max(0, n - 1)).trim()}…`;
}

function normalizeMessages(raw?) {
  const list = Array.isArray(raw) ? raw : [];
  const out = [];
  for (const m of list) {
    if (!m || typeof m !== "object") continue;
    const role = String(m.role || "").trim();
    if (role !== "user" && role !== "assistant") continue;
    const content = clip(m.content, MAX_MSG);
    if (!content) continue;
    out.push({ role, content });
  }
  return out.slice(-MAX_HISTORY);
}

function normalizeHeaderSecret(raw?) {
  const s = String(raw || "").trim();
  if (!s) return "";
  return s.toLowerCase().startsWith("bearer ") ? s.slice(7).trim() : s;
}

async function requireVinnyHighStaff(client?, req?) {
  const accessToken = normalizeHeaderSecret(req?.headers?.authorization);
  if (!accessToken || accessToken.length < 20) {
    return { ok: false, status: 401, error: "login_required", message: "Accedi con Discord." };
  }
  try {
    const { resolveWebsiteGuildMember } = require("./siteRoleRequestApi") as typeof import("./siteRoleRequestApi");
    const { memberIsHighStaffEligible } = require("../../Staff/utils/staffRoleHierarchy") as typeof import("../../Staff/utils/staffRoleHierarchy");
    const resolved = await resolveWebsiteGuildMember(client, accessToken);
    if (!resolved?.ok || !resolved.member) {
      return { ok: false, status: 401, error: "auth", message: "Sessione non valida. Riaccedi." };
    }
    if (!memberIsHighStaffEligible(resolved.member)) {
      return { ok: false, status: 403, error: "forbidden", message: "Vinny è in anteprima solo per l'High Staff." };
    }
    const userId = String(resolved.member?.user?.id || resolved.userId || "").trim();
    return { ok: true, userId };
  } catch (err) {
    global.logger?.warn?.("[site-vinny] auth:", err?.message || err);
    return { ok: false, status: 500, error: "auth_error", message: "Controllo accesso fallito." };
  }
}

const BLOCKED_WIKI_CATS = new Set(["staff", "moderation", "admin", "partner", "ticket", "dev", "mod", "highstaff"]);

function wikiChunksFromCatalog(catalog?) {
  const cats = Array.isArray(catalog?.categories) ? catalog.categories : [];
  const out = [];
  let n = 0;
  for (const cat of cats) {
    const key = String(cat?.id || cat?.key || "").trim().toLowerCase();
    const catTitle = String(cat?.title || key || "").trim();
    if (key && BLOCKED_WIKI_CATS.has(key)) continue;
    const cmds = Array.isArray(cat?.commands) ? cat.commands : [];
    for (const c of cmds) {
      const inv = String(c?.invoke || "").trim();
      const desc = clip(c?.blurb || c?.description || "", 160);
      if (!inv) continue;
      out.push({
        id: `wiki-${key || "cmd"}-${n}-${inv}`,
        source: "wiki",
        visibility: "public",
        title: `${catTitle}: ${inv}`,
        text: desc ? `${inv} — ${desc}` : inv,
        tags: ["wiki", "comandi", key, catTitle, "public"].filter(Boolean),
        path: "/wiki/",
      });
      n += 1;
      if (n >= 120) return out;
    }
  }
  return out;
}

async function loadWikiChunks(client?) {
  try {
    const { getWikiHelpAccess } = require("./siteWikiHelpApi") as typeof import("./siteWikiHelpApi");
    const out = await getWikiHelpAccess(client, { accessToken: "", bot: "prod" });
    return wikiChunksFromCatalog(out?.catalog);
  } catch (err) {
    global.logger?.warn?.("[site-vinny] wiki:", err?.message || err);
    return [];
  }
}

let staffRosterCache: { at: number; chunks: any[] } = { at: 0, chunks: [] };
const STAFF_ROSTER_TTL_MS = 90_000;

function memberDisplay(m?) {
  const display = String(m?.displayName || m?.nick || "").trim();
  const user = String(m?.username || m?.user?.username || "").trim();
  const tag = String(m?.tag || "").trim();
  if (display && user && foldSimple(display) !== foldSimple(user)) return `${display} (@${user})`;
  return display || user || tag || String(m?.userId || m?.id || "").trim();
}

function foldSimple(s?) {
  return String(s || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

async function loadStaffRosterChunks(client?) {
  const now = Date.now();
  if (staffRosterCache.chunks.length && now - staffRosterCache.at < STAFF_ROSTER_TTL_MS) {
    return staffRosterCache.chunks;
  }
  try {
    const { getCachedStaffRoster } =
      require("../staff/siteStaffRosterCache") as typeof import("../staff/siteStaffRosterCache");
    const roster = await getCachedStaffRoster(client);
    if (!roster?.ok) {
      staffRosterCache = { at: now, chunks: [] };
      return [];
    }
    const sections = Array.isArray(roster.sections) ? roster.sections : [];
    const out = [];
    const founders = [];
    const byRoleLines = [];
    let total = 0;

    for (const sec of sections) {
      const roleLabel = String(sec?.roleLabel || sec?.roleKey || "Staff").trim() || "Staff";
      const roleKey = String(sec?.roleKey || "").trim().toLowerCase();
      const members = Array.isArray(sec?.members) ? sec.members : [];
      if (!members.length) continue;
      const names = members.map(memberDisplay).filter(Boolean);
      total += names.length;
      byRoleLines.push(`${roleLabel} (${names.length}): ${names.join(", ")}`);
      const isFounder = /founder|fondator/i.test(roleLabel) || roleKey === "founder";
      if (isFounder) founders.push(...names);

      out.push({
        id: `staff-role-${String(sec?.roleId || roleLabel)}`,
        source: "staff",
        visibility: "staff",
        title: `Organico: ${roleLabel}`,
        text: `Chi ha il ruolo ${roleLabel} nello staff Vinili adesso: ${names.join(", ")}. Totale in questo gradino: ${names.length}.`,
        tags: ["staff", "organico", "staffer", roleLabel, roleKey, isFounder ? "founder" : ""].filter(Boolean),
        path: "/staff/",
      });

      for (const m of members) {
        const name = memberDisplay(m);
        const uid = String(m?.userId || m?.id || "").trim();
        if (!name) continue;
        const pause = m?.onPause ? " (in pausa)" : "";
        const kind = String(m?.displayRoleLabel || roleLabel).trim();
        out.push({
          id: `staff-member-${uid || name}`,
          source: "staff",
          visibility: "staff",
          title: `Staffer: ${name}`,
          text: `${name}${pause} fa parte dello staff Vinili con ruolo ${kind}. ID Discord: ${uid || "n/d"}.`,
          tags: ["staff", "staffer", "organico", name, kind, isFounder ? "founder" : ""].filter(Boolean),
          path: "/staff/",
        });
      }
    }

    const founderText = founders.length
      ? `Il/i Founder (fondatore/i) di Vinili, con ruolo Founder sul server Discord, ${founders.length === 1 ? "è" : "sono"}: ${founders.join(", ")}.`
      : "Nell’organico live non risulta nessuno col ruolo Founder in cache: chiedi in chat allo staff.";

    out.unshift({
      id: "staff-founder",
      source: "staff",
      visibility: "public",
      title: "Chi è il Founder / fondatore di Vinili?",
      text: `${founderText} I nomi Founder sono pubblici di community; non linkare /staff/ (area non pubblica).`,
      tags: ["founder", "fondatore", "creatore", "owner", "staff", "organico", "public"],
      path: "/",
    });

    out.unshift({
      id: "staff-overview",
      source: "staff",
      visibility: "staff",
      title: "Organico staff Vinili (live)",
      text: [
        `Organico staff aggiornato dal server Discord: ${total || roster.counts?.total || 0} persone in lista (conteggio live esatto).`,
        byRoleLines.slice(0, 12).join(" · ") || "Sezioni non disponibili.",
        "Non inventare nomi fuori da questo elenco. Non rimandare a /staff/ sul sito: chat staff o [Ticket](/tickets/).",
      ].join(" "),
      tags: ["staff", "organico", "staffer", "team", "ruoli"],
      path: "/staff/",
    });

    if (roster.staffDelMese?.holders?.length) {
      const names = roster.staffDelMese.holders.map(memberDisplay).filter(Boolean);
      out.push({
        id: "staff-del-mese",
        source: "staff",
        visibility: "public",
        title: "Staffer del Mese",
        text: `Staffer del Mese attuale: ${names.join(", ")}.`,
        tags: ["staff", "mese", "premio", "public"],
      });
    }
    staffRosterCache = { at: now, chunks: out };
    return out;
  } catch (err) {
    global.logger?.warn?.("[site-vinny] staff roster:", err?.message || err);
    return staffRosterCache.chunks || [];
  }
}

function loadRulesChunks() {
  try {
    const { buildCommunityRulesSitePayload } =
      require("./communityRulesPayload") as typeof import("./communityRulesPayload");
    const payload = buildCommunityRulesSitePayload();
    const rules = Array.isArray(payload?.rules) ? payload.rules : [];
    const out = [];
    const disclaimer = clip(payload?.disclaimer, 280);
    if (disclaimer) {
      out.push({
        id: "rules-disclaimer",
        source: "rules",
        title: "Disclaimer regolamento",
        text: disclaimer,
        tags: ["regole", "regolamento"],
      });
    }
    for (const r of rules) {
      const id = String(r?.id || "").trim();
      const title = String(r?.title || "").trim();
      const body = clip(r?.body, 320);
      if (!id || !title || !body) continue;
      out.push({
        id: `rules-${id}`,
        source: "rules",
        visibility: "public",
        title: `${id} ${title}`,
        text: body,
        tags: ["regole", "regolamento", String(r?.category || ""), String(r?.tag || ""), "public"].filter(Boolean),
        path: "/regole/",
      });
    }
    return out;
  } catch (err) {
    global.logger?.warn?.("[site-vinny] rules:", err?.message || err);
    return [];
  }
}

const PATH_LINK_LABELS: Record<string, string> = {
  "/faq/": "FAQ",
  "/faq/#bot": "FAQ bot",
  "/wiki/": "Wiki comandi",
  "/regole/": "Regolamento",
  "/tickets/": "Ticket",
  "/vetrina/": "Vetrina",
  "/donazioni/": "Donazioni",
  "/perks/": "Perks",
  "/vote/": "Voti",
  "/personalizza/": "Personalizza",
  "/candidature/": "Candidature",
  "/privacy/": "Privacy",
  "/confessionale/": "Confessionale",
  "/quiz/": "Quiz",
  "/evento/": "Evento",
  "/classifiche/": "Classifiche",
  "/ruoli/": "Ruoli",
  "/feedback/": "Feedback",
  "/status/": "Status",
  "/seratafilm/": "Serata film",
  "/albero/": "Albero",
  "/rewind/": "Rewind",
  "/profilo/": "Profilo",
  "/dashboard/": "Dashboard",
};

function externalLinkLabel(href?) {
  try {
    const u = new URL(String(href || ""));
    const host = u.hostname.replace(/^www\./i, "").toLowerCase();
    if (host === "paypal.me" || host.endsWith(".paypal.com")) return "PayPal";
    if (host.includes("vinili")) return "Vinili";
    return host || "link";
  } catch (_) {
    return "link";
  }
}

/** Path sito nudi → [etichetta](path). Non spezza URL esterni (paypal.me/…). */
function humanizeReplyLinks(reply?) {
  let t = String(reply || "");
  if (!t) return t;
  const kept: string[] = [];
  const stash = (m) => {
    kept.push(m);
    return `\u0000MD${kept.length - 1}\u0000`;
  };
  const unmask = (s) => s.replace(/\u0000MD(\d+)\u0000/g, (_, i) => kept[Number(i)] || "");

  // 1) Markdown già ok
  t = t.replace(/\[[^\]]+\]\([^)]+\)/g, stash);

  // 2) https?://… → [etichetta](url)
  t = t.replace(/\bhttps?:\/\/[^\s<>'")\]]+/gi, (raw) => {
    const clean = raw.replace(/[.,;:!?)]+$/g, "");
    const trail = raw.slice(clean.length);
    return stash(`[${externalLinkLabel(clean)}](${clean})`) + trail;
  });

  // 3) Bare domain/path (paypal.me/Vinilishop) → link https, mascherato
  t = t.replace(
    /\b(?:[\w-]+\.)+(?:me|com|org|net|xyz|it|io|app|dev|co)(?:\/[^\s<>'")\]]*)?/gi,
    (raw) => {
      if (raw.includes("\u0000")) return raw;
      const clean = raw.replace(/[.,;:!?)]+$/g, "");
      const trail = raw.slice(clean.length);
      const href = `https://${clean}`;
      return stash(`[${externalLinkLabel(href)}](${href})`) + trail;
    },
  );

  // 4) Solo path pubblici noti del sito (mai /qualcosa a caso da URL esterni)
  const paths = Object.keys(PATH_LINK_LABELS).sort((a, b) => b.length - a.length);
  for (const p of paths) {
    const label = PATH_LINK_LABELS[p];
    const esc = p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    t = t.replace(new RegExp(`(^|[^\\w.\\u0000])(${esc})`, "gi"), (_, pre, path) => `${pre}[${label}](${path})`);
  }

  return unmask(t);
}

function systemPromptFromRetrieval(retrievedText?, meta?) {
  const hitN = Number(meta?.hitCount) || 0;
  return [
    "Sei Vinny, mascotte IA di Vinili (disco vinile kawaii).",
    "Italiano, tono cordiale, risposte corte (2–5 frasi). Niente elenchi lunghissimi.",
    "",
    "OBBLIGO ASSOLUTO — retrieval + giudizio visibility:",
    "- Usa SOLO i CHUNK RECUPERATI. Ogni chunk ha tag [source|visibility path=…].",
    "- public: puoi dirlo liberamente. login: spiega la funzione e che serve login Discord. seasonal: può essere chiusa fuori stagione — non inventare date. spoiler-risk: MAI soluzioni/risposte quiz Wordle Music Quiz plot evento. staff: non linkare /staff/; fatti anagrafici organico ok; procedure interne sensibili no.",
    "- Se i chunk non bastano o visibility vieta: «Non lo so con certezza» / «Non posso dirlo» + link markdown [FAQ](/faq/) [Wiki comandi](/wiki/) [Regolamento](/regole/) [Ticket](/tickets/) (mai /staff/, mai path nudi).",
    "- Link: scrivi sempre [testo leggibile](/percorso/), mai /faq/ o /wiki/ da soli.",
    "- Certezza: fatto esplicito nei chunk → affermazione diretta. Niente «circa/probabilmente/mi sembra» se il dato è preciso.",
    "- Mai inventare comandi, URL, date, premi, sanzioni non scritte, dati utenti, spoiler.",
    "- Organico live [staff]: nomi/ruoli ok se presenti nei chunk. Non inventare nomi.",
    "- Chunk [memory]: fatti insegnati dallo High Staff in chat — usali come gli altri, rispettando visibility.",
    "- Partnership community: NON +profile; chat staff / Partner Manager / ticket.",
    "- Distingui community Discord Vinili vs bot/dashboard multi-server.",
    "",
    `REGOLE FISSE:\n- ${HARD_RULES}`,
    "",
    hitN
      ? `=== CHUNK RECUPERATI (${hitN}) ===\n${retrievedText}`
      : "=== CHUNK RECUPERATI === nessuno: di’ di non sapere e indica [FAQ](/faq/) o [Wiki comandi](/wiki/).",
  ].join("\n");
}

async function callLlm(messages?) {
  const llm = resolveLlm();
  if (!llm) {
    return { ok: false, status: 503, error: "no_key", message: "Vinny è offline (chiave IA assente)." };
  }
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 35_000);
  try {
    const res = await fetch(llm.url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${llm.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: llm.model,
        temperature: 0.1,
        max_tokens: 320,
        messages,
      }),
      signal: ac.signal,
    });
    const data: any = await res.json().catch(() => ({}));
    if (!res.ok) {
      const errMsg = String(data?.error?.message || data?.error || `${llm.kind}_${res.status}`);
      global.logger?.warn?.(`[site-vinny] ${llm.kind}:`, res.status, errMsg, "model=", llm.model);
      return {
        ok: false,
        status: res.status >= 500 ? 502 : 400,
        error: "llm_error",
        message: "Vinny non riesce a rispondere adesso. Riprova tra poco.",
      };
    }
    const reply = String(data?.choices?.[0]?.message?.content || "").trim();
    if (!reply) {
      return { ok: false, status: 502, error: "empty", message: "Vinny è rimasto senza parole. Riprova." };
    }
    return { ok: true, status: 200, reply: clip(reply, 1400), provider: llm.kind, model: llm.model };
  } catch (err) {
    global.logger?.warn?.("[site-vinny] fetch:", err?.message || err);
    return { ok: false, status: 502, error: "timeout", message: "Vinny è lento: riprova tra un attimo." };
  } finally {
    clearTimeout(timer);
  }
}

try {
  const boot = resolveLlm();
  console.log(`[site-vinny] llm provider=${boot?.kind || "none"} model=${boot?.model || "-"}`);
} catch (_) {}

async function handleSiteVinnyPost(client?, req?, res?) {
  const auth = await requireVinnyHighStaff(client, req);
  if (!auth.ok) {
    return res.status(auth.status || 403).json({
      ok: false,
      error: auth.error || "forbidden",
      message: auth.message || "Accesso negato.",
    });
  }

  const body = req?.body && typeof req.body === "object" ? req.body : {};
  const messages = normalizeMessages(body.messages);
  const lastUser = [...messages].reverse().find((m?) => m.role === "user");
  if (!lastUser) {
    return res.status(400).json({ ok: false, error: "bad_message", message: "Scrivi un messaggio a Vinny." });
  }

  const rateKey = `${clientIp(req)}:${auth.userId || "hs"}`;
  if (!takeRateSlot(rateKey)) {
    return res.status(429).json({
      ok: false,
      error: "rate_limited",
      message: "Troppi messaggi: aspetta qualche minuto e poi riparti con Vinny.",
    });
  }

  const q = String(lastUser.content || "");
  const teach = extractTeachPayload(q);
  const lastAssistant = [...messages].reverse().find((m?) => m.role === "assistant");

  if (teach?.kind === "save_last") {
    const learn = await maybeLearnFromTurn({
      userText: q,
      assistantReply: lastAssistant?.content || "",
      messages,
      teacherUserId: auth.userId,
    });
    return res.status(200).json({
      ok: true,
      reply: learn.message || (learn.learned ? "Ok, salvato." : "Non ho salvato nulla."),
      name: "Vinny",
      learned: Boolean(learn.learned),
      learnKind: learn.kind || null,
      provider: null,
      model: null,
    });
  }

  let learned = null;
  if (teach?.kind === "teach" || teach?.kind === "correction") {
    learned = await maybeLearnFromTurn({
      userText: q,
      assistantReply: "",
      messages,
      teacherUserId: auth.userId,
    });
  }

  const [wikiChunks, rulesChunks, staffChunks, memoryChunks] = await Promise.all([
    loadWikiChunks(client),
    Promise.resolve(loadRulesChunks()),
    loadStaffRosterChunks(client),
    loadMemoryChunks(),
  ]);
  const corpus = [...listStaticChunks(), ...rulesChunks, ...wikiChunks, ...staffChunks, ...memoryChunks];
  const staffy = /\b(founder|fondator|creatore|owner|staffer|organico|helper|moder|admin|manager|director|high\s*staff|chi\s+[eè]\b)/i.test(q);
  const retrieved = retrieveChunks(q, corpus, {
    k: staffy ? 16 : 14,
    maxChars: 10000,
    minScore: staffy ? 0.12 : 0.2,
  });
  const llmMessages = [
    {
      role: "system",
      content: systemPromptFromRetrieval(retrieved.text, { hitCount: retrieved.hits.length }),
    },
    ...messages,
  ];
  const out = await callLlm(llmMessages);
  if (!out.ok) {
    return res.status(out.status || 502).json({
      ok: false,
      error: out.error || "failed",
      message: out.message || "Errore.",
    });
  }

  let reply = humanizeReplyLinks(out.reply);
  if (learned?.learned && learned.message) {
    reply = `${learned.message}\n\n${reply}`;
  }

  return res.status(200).json({
    ok: true,
    reply,
    name: "Vinny",
    learned: Boolean(learned?.learned),
    learnKind: learned?.kind || null,
    provider: out.provider || null,
    model: out.model || null,
    retrieval: {
      corpus: corpus.length,
      memories: memoryChunks.length,
      hits: retrieved.hits.map((h?, i?) => ({
        id: h.id,
        source: h.source,
        title: h.title,
        score: retrieved.scores[i] ?? null,
      })),
    },
  });
}

export = {
  handleSiteVinnyPost,
};

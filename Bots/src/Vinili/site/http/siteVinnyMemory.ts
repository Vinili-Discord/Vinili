"use strict";

/**
 * Memoria Vinny: impara da chat High Staff (fatti espliciti / correzioni / «salva»).
 * Persistenza Mongo dedicata + chunk nel retrieval. Non è fine-tuning del modello.
 */

const mongoose = require("mongoose") as typeof import("mongoose");

const { Schema, models, model } = mongoose;

const vinnyMemorySchema = new Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 180 },
    text: { type: String, required: true, trim: true, maxlength: 2000 },
    visibility: {
      type: String,
      default: "public",
      enum: ["public", "login", "staff", "seasonal", "spoiler-risk"],
    },
    tags: { type: [String], default: [] },
    teacherUserId: { type: String, default: "", trim: true, maxlength: 32 },
    sourceTurn: { type: String, default: "", trim: true, maxlength: 400 },
    kind: { type: String, default: "teach", trim: true, maxlength: 24 },
    active: { type: Boolean, default: true },
  },
  { timestamps: true, collection: "vinny_memories" },
);

vinnyMemorySchema.index({ active: 1, updatedAt: -1 });
vinnyMemorySchema.index({ title: 1, text: 1 });

const VinnyMemory: any = models.VinnyMemory || model("VinnyMemory", vinnyMemorySchema);

const MAX_ACTIVE = 500;
const CACHE_TTL_MS = 45_000;
let cache: { at: number; chunks: any[] } = { at: 0, chunks: [] };

function clip(s?, n?) {
  const t = String(s || "").trim();
  if (t.length <= n) return t;
  return `${t.slice(0, Math.max(0, n - 1)).trim()}…`;
}

function guessVisibility(text?) {
  const t = String(text || "").toLowerCase();
  if (/spoiler|soluzione|risposta del (quiz|wordle)|wordle di oggi/.test(t)) return "spoiler-risk";
  if (/\/staff\/|procedura interna|high staff only|solo staff/.test(t)) return "staff";
  if (/stagione|evento in corso|albero|rewind|wrapped/.test(t)) return "seasonal";
  if (/login|ticket|personalizza|profilo/.test(t)) return "login";
  return "public";
}

function extractTeachPayload(userText?) {
  const raw = String(userText || "").trim();
  if (!raw) return null;

  const teach =
    raw.match(/^(?:ricorda(?:\s+che)?|impara(?:\s+che)?|salva(?:\s+che)?|annot[ae]|d['’]ora in poi)\s*[:\-]?\s*(.+)$/is) ||
    raw.match(/^(?:aggiungi al (?:corpus|memoria)|nota per vinny)\s*[:\-]?\s*(.+)$/is);
  if (teach?.[1]) {
    const fact = clip(teach[1], 1800);
    if (fact.length < 8) return null;
    return {
      kind: "teach",
      title: clip(`Fatto insegnato: ${fact}`, 160),
      text: fact,
      visibility: guessVisibility(fact),
    };
  }

  const saveReply = /^(?:ricorda(?:\s+questa)?(?:\s+risposta)?|salva(?:\s+questa)?(?:\s+risposta)?|esatto[,!]?\s*ricorda|giusto[,!]?\s*salva|ok ricorda)\s*[.!]?\s*$/i.test(
    raw,
  );
  if (saveReply) return { kind: "save_last", title: "", text: "", visibility: "public" };

  const correction = raw.match(/^(?:no[,:]?\s+|in realt[aà]\s+|sbagliato[,:]?\s+|corri(?:gi|ggi)\s*[:\-]?\s*)(.+)$/is);
  if (correction?.[1] && correction[1].trim().length >= 8) {
    const fact = clip(correction[1], 1800);
    return {
      kind: "correction",
      title: clip(`Correzione: ${fact}`, 160),
      text: fact,
      visibility: guessVisibility(fact),
    };
  }

  return null;
}

async function loadMemoryChunks() {
  const now = Date.now();
  if (cache.chunks.length && now - cache.at < CACHE_TTL_MS) return cache.chunks;
  try {
    const rows = await VinnyMemory.find({ active: true })
      .sort({ updatedAt: -1 })
      .limit(MAX_ACTIVE)
      .lean()
      .exec();
    const chunks = (rows || []).map((r?, i?) => ({
      id: `memory-${String(r._id || i)}`,
      source: "memory",
      visibility: String(r.visibility || "public"),
      title: String(r.title || "Memoria Vinny"),
      text: String(r.text || ""),
      tags: ["memory", "learned", ...(Array.isArray(r.tags) ? r.tags : [])].map(String),
      path: "/",
    }));
    cache = { at: now, chunks };
    return chunks;
  } catch (err) {
    global.logger?.warn?.("[site-vinny] memory load:", err?.message || err);
    return cache.chunks || [];
  }
}

async function upsertMemory(opts: any = {}) {
  const title = opts?.title;
  const text = opts?.text;
  const visibility = opts?.visibility;
  const teacherUserId = opts?.teacherUserId;
  const sourceTurn = opts?.sourceTurn;
  const kind = opts?.kind;
  const t = clip(title, 180);
  const body = clip(text, 2000);
  if (!t || !body || body.length < 8) return null;
  try {
    const existing = await VinnyMemory.findOne({
      active: true,
      title: t,
      text: body,
    })
      .lean()
      .exec();
    if (existing?._id) {
      await VinnyMemory.updateOne({ _id: existing._id }, { $set: { updatedAt: new Date() } }).exec();
      cache.at = 0;
      return { id: String(existing._id), created: false };
    }
    const doc = await VinnyMemory.create({
      title: t,
      text: body,
      visibility: visibility || guessVisibility(body),
      teacherUserId: String(teacherUserId || "").trim(),
      sourceTurn: clip(sourceTurn, 400),
      kind: String(kind || "teach"),
      active: true,
      tags: ["memory"],
    });
    const count = await VinnyMemory.countDocuments({ active: true }).exec();
    if (count > MAX_ACTIVE) {
      const old = await VinnyMemory.find({ active: true }).sort({ updatedAt: 1 }).limit(count - MAX_ACTIVE).select("_id").lean().exec();
      const ids = (old || []).map((x?) => x._id);
      if (ids.length) await VinnyMemory.updateMany({ _id: { $in: ids } }, { $set: { active: false } }).exec();
    }
    cache.at = 0;
    return { id: String(doc._id), created: true };
  } catch (err) {
    global.logger?.warn?.("[site-vinny] memory save:", err?.message || err);
    return null;
  }
}

/**
 * Applica apprendimento sul turno corrente.
 * @returns {{ learned: boolean, kind?: string, message?: string }}
 */
async function maybeLearnFromTurn(opts: any = {}) {
  const userText = opts?.userText;
  const assistantReply = opts?.assistantReply;
  const messages = opts?.messages;
  const teacherUserId = opts?.teacherUserId;
  const parsed = extractTeachPayload(userText);
  if (!parsed) return { learned: false };

  if (parsed.kind === "save_last") {
    const prevUser = [...(messages || [])]
      .reverse()
      .find((m?) => m.role === "user" && String(m.content || "").trim() !== String(userText || "").trim());
    const reply = clip(assistantReply, 1800);
    const q = clip(prevUser?.content, 200);
    if (!reply || reply.length < 12) {
      return { learned: false, message: "Non c’è una risposta da salvare." };
    }
    const title = q ? clip(`Q: ${q}`, 160) : "Risposta salvata";
    const text = q ? `Domanda: ${q}\nRisposta ufficiale Vinny: ${reply}` : reply;
    const saved = await upsertMemory({
      title,
      text,
      visibility: guessVisibility(`${q} ${reply}`),
      teacherUserId,
      sourceTurn: userText,
      kind: "save_last",
    });
    if (!saved) return { learned: false, message: "Salvataggio memoria fallito." };
    return { learned: true, kind: "save_last", message: "Ok, ho salvato l’ultima risposta in memoria." };
  }

  const saved = await upsertMemory({
    title: parsed.title,
    text: parsed.text,
    visibility: parsed.visibility,
    teacherUserId,
    sourceTurn: userText,
    kind: parsed.kind,
  });
  if (!saved) return { learned: false, message: "Non sono riuscito a memorizzare." };
  return {
    learned: true,
    kind: parsed.kind,
    message:
      parsed.kind === "correction"
        ? "Ok, ho corretto e tenuto a mente."
        : "Ok, ho imparato e lo userò nelle prossime risposte.",
  };
}

export = {
  loadMemoryChunks,
  maybeLearnFromTurn,
  extractTeachPayload,
  VinnyMemory,
};

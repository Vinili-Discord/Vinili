/**
 * Automod vocale — SOLO voce umana in chill (vocaleLounge1).
 * Niente testo chat, niente altre vocali, niente lounge 2/3.
 * STT sul ring per-utente → hate → Sanziona reg. 1.2.
 */
const fs = require("fs") as typeof import("fs");
const os = require("os") as typeof import("os");
const path = require("path") as typeof import("path");
const { Collection } = require("discord.js") as typeof import("discord.js");

const IDs = require("../../Config/ids") as typeof import("../../Config/ids");
const {
  CAPTURE_MAX_SEC,
  PCM_SAMPLE_RATE,
  PCM_CHANNELS,
  extractVoiceCaptureUserClip,
  listVoiceCaptureUserStates,
  startVoiceContinuousCapture,
  stopVoiceContinuousCapture,
  isVoiceCaptureActive,
  isVoiceCaptureConnectionLive,
} = require("../../Community/services/voiceContinuousCaptureService") as typeof import("../../Community/services/voiceContinuousCaptureService");
const {
  transcribeClipAudioFile,
  resolveTranscriptionProvider,
  isSttGloballyRateLimited,
} = require("../../Community/services/voiceClipTranscribe") as typeof import("../../Community/services/voiceClipTranscribe");
const { findHateSpeechMatchForVoice } = require("../utils/automodHateSpeechMatch") as typeof import("../utils/automodHateSpeechMatch");
const {
  countPreviousRuleCases,
  resolveStaffRegolaSanction,
  buildDefaultReason,
  buildDynoArgs,
} = require("../utils/staffRegolamentoSteps") as typeof import("../utils/staffRegolamentoSteps");
const { executeDynoModerationCommand } = require("../utils/dynoModerationCommands") as typeof import("../utils/dynoModerationCommands");
const { isAutoModRoleExemptMember } = require("./automodExempt") as typeof import("./automodExempt");

const RULE_DOT = "1.2";
const PROTECTED_ROLE_KEYS = [
  "Staff",
  "Helper",
  "Mod",
  "SeniorModerator",
  "HighStaff",
  "Director",
  "Admin",
  "Manager",
  "Founder",
];
const TICK_MS = 300;
/* Finestra corta = meno latenza CPU (medium). */
const WINDOW_SEC = 2.4;
/* tetto della finestra: copre una frase intera anche se il controllo arriva in ritardo (coda STT) */
const MAX_WINDOW_SEC = 10;
const SILENCE_END_MS = 320;
const FORCE_CHECK_WHILE_SPEAKING_MS = 4_000;
const COOLDOWN_CLEAN_MS = 400;
const COOLDOWN_HIT_MS = 90_000;
const COOLDOWN_ERR_MS = 3_500;
/* Groq whisper ~20 RPM: dopo un 429 non riprovate ogni 3s o saturate la coda. */
const COOLDOWN_RATE_LIMIT_MS = 20_000;
const COOLDOWN_EMPTY_RETRY_MS = 500;
const EMPTY_RETRY_MAX = 2;
const MIN_PCM_BYTES = PCM_SAMPLE_RATE * PCM_CHANNELS * 2 * 0.35;
const MIN_PCM_RMS = 80;
/* Niente prompt: su Discord Whisper inventava frasi. */
const VOICE_STT_PROMPT = "";
const WAV_RATE = 16_000;
/* Free Groq 20 RPM: un solo STT automod in volo, niente raffiche. */
const STT_IN_FLIGHT_CAP = 1;

/* voiceOpenAiReserve1: con OpenAI di riserva si trascrivono 2 persone insieme (Groq pieno → OpenAI) */
function hasOpenAiReserve() {
  return Boolean(resolveTranscriptionProvider("openai"));
}

function sttSlotsForVoiceHumans(humanCount?) {
  const n = Math.max(0, Math.floor(Number(humanCount) || 0));
  if (n <= 0) return 1;
  return Math.min(hasOpenAiReserve() ? 2 : STT_IN_FLIGHT_CAP, n);
}

/* voiceConfidence1: soglie di Whisper per "qui non stava parlando nessuno" / "sto tirando a indovinare" */
const MAX_NO_SPEECH_PROB = 0.6;
const MIN_AVG_LOGPROB = -1.0;

/** Il pezzo di frase con la parola vietata è affidabile? (senza segmenti: sì, non si può sapere) */
function matchIsConfident(segments?: any[] | null): { ok: boolean; info: string } {
  if (!Array.isArray(segments) || !segments.length) return { ok: true, info: "no-segments" };
  let hits = segments.filter((s?) => findHateSpeechMatchForVoice(String(s?.text || "")));
  if (!hits.length) hits = segments; /* parola spezzata tra due pezzi: si guardano tutti */
  const good = hits.some((s?) => {
    const ns = Number(s?.no_speech_prob);
    const lp = Number(s?.avg_logprob);
    const speechOk = !Number.isFinite(ns) || ns <= MAX_NO_SPEECH_PROB;
    const probOk = !Number.isFinite(lp) || lp >= MIN_AVG_LOGPROB;
    return speechOk && probOk;
  });
  const s0 = hits[0] || {};
  return { ok: good, info: `no_speech=${Number(s0.no_speech_prob).toFixed(2)} logprob=${Number(s0.avg_logprob).toFixed(2)}` };
}
const STT_JUNK_RE =
  /^(?:\.{1,}|…+|grazie\.?|grazie a tutti\.?|thanks\.?|thank you(?: for watching)?\.?|il video|sottotitoli?.+|subscribe|music|\[.*\]|\(.*\))$/iu;

const userGate = new Map();
let transcriptionMissingLogged = false;
let emptyChillSince = 0;
let joinFailCooldownUntil = 0;
let sttInFlight = 0;
let lastAlwaysOnNudgeAt = 0;

function envDisabled() {
  return String(process.env.VOICE_AUTOMOD_STT || "1").trim() === "0";
}

function targetVoiceChannelId() {
  return String(IDs?.channels?.vocaleLounge1 || "1442569101225496819").trim();
}

function mainGuildId() {
  return String(IDs?.guilds?.main || "").trim();
}

function getGate(userId?) {
  const uid = String(userId || "");
  let row = userGate.get(uid);
  if (!row) {
    row = {
      inFlight: false,
      cooldownUntil: 0,
      lastAudioSeen: 0,
      lastCheckAt: 0,
      lastTranscript: "",
      emptyRetries: 0,
    };
    userGate.set(uid, row);
  }
  return row;
}

function isJunkTranscript(text?, durationSec?) {
  const t = String(text || "").replace(/\s+/g, " ").trim();
  if (!t) return true;
  if (t.length < 2) return true;
  if (STT_JUNK_RE.test(t)) return true;
  /* Solo punteggiatura / emoji */
  if (!/[\p{L}\p{N}]/u.test(t)) return true;
  const words = t.split(/\s+/).filter(Boolean).length;
  const sec = Math.max(0.01, Number(durationSec) || 0);
  /* Frasi lunghe su audio cortissimo = allucinazione tipica. */
  if (sec > 0 && words >= 5 && words / sec > 3.5) return true;
  if (sec < 0.8 && words >= 6) return true;
  return false;
}

function rmDirSafe(dir?) {
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch {
  }
}

function pcmRms(pcm?) {
  if (!pcm?.length || pcm.length < 4) return 0;
  let sum = 0;
  let n = 0;
  for (let i = 0; i + 1 < pcm.length; i += 2) {
    const s = pcm.readInt16LE(i);
    sum += s * s;
    n += 1;
  }
  return n ? Math.sqrt(sum / n) : 0;
}

/** 48k mono PCM → WAV 16k (media a blocchi, niente decimazione grezza). */
function pcmBufferToWav16k(pcmBuffer?, outPath?) {
  const frameBytes = PCM_CHANNELS * 2;
  let pcm = pcmBuffer;
  if (!pcm?.length || pcm.length < frameBytes) throw new Error("silent");
  const remainder = pcm.length % frameBytes;
  if (remainder) pcm = pcm.subarray(0, pcm.length - remainder);
  if (pcm.length < MIN_PCM_BYTES) throw new Error("silent");
  if (pcmRms(pcm) < MIN_PCM_RMS) throw new Error("silent");

  const step = Math.max(1, Math.round(PCM_SAMPLE_RATE / WAV_RATE));
  const inSamples = Math.floor(pcm.length / 2);
  const outSamples = Math.floor(inSamples / step);
  if (outSamples < Math.floor(WAV_RATE * 0.3)) throw new Error("silent");
  const data = Buffer.alloc(outSamples * 2);
  for (let i = 0; i < outSamples; i += 1) {
    let sum = 0;
    let n = 0;
    const base = i * step;
    for (let k = 0; k < step; k += 1) {
      const idx = (base + k) * 2;
      if (idx + 1 >= pcm.length) break;
      sum += pcm.readInt16LE(idx);
      n += 1;
    }
    const sample = n ? Math.round(sum / n) : 0;
    data.writeInt16LE(Math.max(-32768, Math.min(32767, sample)), i * 2);
  }
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(WAV_RATE, 24);
  header.writeUInt32LE(WAV_RATE * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(data.length, 40);
  fs.writeFileSync(outPath, Buffer.concat([header, data]));
}

function resolveSanctionChannel(guild?) {
  const sid = String(IDs?.channels?.sanzioniUtenti || "").trim();
  const stid = String(IDs?.channels?.staffCmds || "").trim();
  const sanz = sid ? guild?.channels?.cache?.get(sid) : null;
  if (sanz?.isTextBased?.()) return sanz;
  const staff = stid ? guild?.channels?.cache?.get(stid) : null;
  if (staff?.isTextBased?.()) return staff;
  return null;
}

function createBotSanctionProxy(guild?, client?, channel?, audio?: { buffer: Buffer; name: string } | null) {
  const me = guild?.members?.me || null;
  /* voiceClipEvidence1: al primo messaggio della sanzione si allega l'audio della frase */
  let audioPending = Boolean(audio?.buffer?.length);
  const withAudio = (payload?: any) => {
    if (!audioPending) return payload;
    audioPending = false;
    const file = { attachment: audio.buffer, name: audio.name };
    if (typeof payload === "string") return { content: payload, files: [file] };
    if (payload && typeof payload === "object") return { ...payload, files: [...(payload.files || []), file] };
    return payload;
  };
  const sendChannel = channel
    ? new Proxy(channel, {
        get(target, prop, receiver) {
          if (prop === "send") return (payload?: any) => target.send(withAudio(payload));
          const v = Reflect.get(target, prop, receiver);
          return typeof v === "function" ? v.bind(target) : v;
        },
      })
    : channel;
  channel = sendChannel;
  return {
    id: `voice-automod-${Date.now()}`,
    channel,
    channelId: channel?.id,
    invokeChannel: channel,
    invokeChannelId: channel?.id,
    guild,
    author: client.user,
    member: me,
    client,
    mentions: { users: new Collection(), channels: new Collection(), roles: new Collection() },
    fromSanzionaAppCommand: true,
    fromVoiceAutomod: true,
    forceModCase: true,
    deletable: false,
    async reply(payload?) {
      if (typeof channel?.send === "function") return channel.send(payload).catch(() => null);
      return null;
    },
  };
}

/** Audio della frase da allegare (wav 16 kHz mono: 10 s ≈ 320 KB, Discord lo riproduce direttamente). */
async function readEvidenceAudio(wavPath: string): Promise<{ buffer: Buffer; name: string } | null> {
  try {
    const buffer = fs.readFileSync(wavPath);
    if (!buffer.length) return null;
    return { buffer, name: "frase-vocale.wav" };
  } catch (_) {
    return null;
  }
}

function shouldInspectUser(gate?, lastAudioAt?, now?) {
  if (!lastAudioAt || lastAudioAt <= 0) return false;
  if (gate.inFlight) return false;
  if (now < Number(gate.cooldownUntil || 0)) return false;
  const newAudio = lastAudioAt > Number(gate.lastAudioSeen || 0);
  if (!newAudio) return false;
  const quietFor = now - lastAudioAt;
  /* Fine enunciato: silenzio breve dopo audio nuovo → 1 STT (non brucia RPM). */
  if (quietFor >= SILENCE_END_MS) return true;
  /* Parlato continuo lunghissimo */
  if (now - Number(gate.lastCheckAt || 0) >= FORCE_CHECK_WHILE_SPEAKING_MS) return true;
  return false;
}

function chillHumanIds(voiceChannel?) {
  const ids = new Set();
  for (const m of voiceChannel?.members?.values?.() || []) {
    if (!m?.user || m.user.bot) continue;
    ids.add(String(m.id));
  }
  return ids;
}

function protectedRoleIdSet(guildId?) {
  const ids = new Set(
    PROTECTED_ROLE_KEYS.map((k?) => String(IDs?.roles?.[k] || "").trim()).filter(Boolean),
  );
  try {
    const { getTenantModerationExtrasSync } = require("../../../MultiGuild/core/tenantModerationSettings") as typeof import("../../../MultiGuild/core/tenantModerationSettings");
    for (const raw of getTenantModerationExtrasSync(guildId)?.protectedRoleIds || []) {
      const id = String(raw || "").trim();
      if (id) ids.add(id);
    }
  } catch (_) {}
  return ids;
}

function memberHasProtectedRole(member?, guild?) {
  if (!member?.roles?.cache) return false;
  if (String(guild?.ownerId || "") === String(member.id || "")) return true;
  const protectedIds = protectedRoleIdSet(guild?.id);
  for (const roleId of protectedIds) {
    if (member.roles.cache.has(roleId)) return true;
  }
  return false;
}

function shouldSkipVoiceAutomodTarget(member?, guild?) {
  if (!member || !guild) return true;
  if (member.user?.bot) return true;
  if (memberHasProtectedRole(member, guild)) return true;
  if (isAutoModRoleExemptMember(guild, member)) return true;
  return false;
}

async function ensureChillCapture(client?, guild?) {
  const targetId = targetVoiceChannelId();
  const voiceChannel = guild.channels.cache.get(targetId) || (await guild.channels.fetch(targetId).catch(() => null));
  if (!voiceChannel?.isVoiceBased?.()) return false;

  const humans = chillHumanIds(voiceChannel);
  if (!humans.size) {
    if (!emptyChillSince) emptyChillSince = Date.now();
    /* Aspetta 45s vuota prima di mollare: evita leave/join se qualcuno rientra subito. */
    if (Date.now() - emptyChillSince < 45_000) {
      return isVoiceCaptureActive(guild.id) && isVoiceCaptureConnectionLive(guild.id);
    }
    if (isVoiceCaptureActive(guild.id)) {
      const snap = listVoiceCaptureUserStates(guild.id);
      if (snap && String(snap.voiceChannelId) === targetId) {
        await stopVoiceContinuousCapture(guild.id, client).catch(() => false);
      }
    }
    return false;
  }
  emptyChillSince = 0;

  const nudgeAlwaysOnRadio = () => {
    const nowNudge = Date.now();
    if (nowNudge - lastAlwaysOnNudgeAt < 12_000) return;
    lastAlwaysOnNudgeAt = nowNudge;
    try {
      const { ensureAlwaysOnForGuild } = require("../../../shared/music/services/musicAlwaysOn") as typeof import("../../../shared/music/services/musicAlwaysOn");
      void ensureAlwaysOnForGuild(client, guild.id, { force: true }).catch(() => {});
    } catch (_) {}
  };

  if (isVoiceCaptureActive(guild.id) && isVoiceCaptureConnectionLive(guild.id)) {
    const snap = listVoiceCaptureUserStates(guild.id);
    if (snap && String(snap.voiceChannelId) === targetId) {
      nudgeAlwaysOnRadio();
      return true;
    }
  }

  if (Date.now() < joinFailCooldownUntil) {
    return isVoiceCaptureActive(guild.id) && isVoiceCaptureConnectionLive(guild.id);
  }

  const started = await startVoiceContinuousCapture({
    guildId: guild.id,
    voiceChannel,
    client,
    botUserId: client?.user?.id,
    allowNativeJoin: true,
  }).catch(() => null);
  if (!started?.ok) {
    joinFailCooldownUntil = Date.now() + 30_000;
    return false;
  }
  joinFailCooldownUntil = 0;
  nudgeAlwaysOnRadio();
  return true;
}

async function applyRuleSanction({ guild, client, userId, match, transcript, audio = null }: Record<string, any>) {
  const member =
    guild.members.cache.get(userId) ||
    (await guild.members.fetch(userId).catch(() => null));
  if (shouldSkipVoiceAutomodTarget(member, guild)) {
    return { ok: false, reason: "protected" };
  }

  const previousCount = await countPreviousRuleCases(guild.id, userId, RULE_DOT);
  const resolved = resolveStaffRegolaSanction(RULE_DOT, previousCount);
  if (!resolved) return { ok: false, reason: "unresolved" };

  const term = String(match?.term || match?.source || "blacklist").slice(0, 80);
  const quote = String(transcript || "").replace(/\s+/g, " ").trim().slice(0, 140);
  const extra = quote
    ? `Automod vocale chill («${term}»): «${quote}»`
    : `Automod vocale chill («${term}»)`;
  const reason = buildDefaultReason(RULE_DOT, resolved.stepIndex, extra);
  const dyno = buildDynoArgs(userId, resolved, reason);
  if (!dyno?.cmd || !dyno.args?.length) return { ok: false, reason: "unsupported" };

  const channel = resolveSanctionChannel(guild);
  if (!channel) return { ok: false, reason: "no_channel" };

  const proxy = createBotSanctionProxy(guild, client, channel, audio);
  await executeDynoModerationCommand(dyno.cmd, proxy, dyno.args, client);
  return { ok: true, cmd: dyno.cmd, stepIndex: resolved.stepIndex };
}

async function inspectUser({ client, guild, userId, maxInFlight }) {
  const gate = getGate(userId);
  const cap = Math.max(1, Math.floor(Number(maxInFlight) || 1));
  if (sttInFlight >= cap) return;
  if (isSttGloballyRateLimited()) {
    gate.cooldownUntil = Date.now() + COOLDOWN_RATE_LIMIT_MS;
    return;
  }
  gate.inFlight = true;
  sttInFlight += 1;
  const now = Date.now();
  try {
    const member =
      guild.members.cache.get(userId) ||
      (await guild.members.fetch(userId).catch(() => null));
    /* voiceFullUtterance1: si legge tutto il parlato dall'ultimo controllo (+ un po' di margine),
       non solo gli ultimi 2,4 s: prima le parole all'inizio di una frase lunga non venivano mai trascritte. */
    const prevCheckAt = Number(gate.lastCheckAt || 0);
    const sinceCheckSec = prevCheckAt > 0 ? (now - prevCheckAt) / 1000 + 0.8 : MAX_WINDOW_SEC;
    const windowSec = Math.min(MAX_WINDOW_SEC, Math.max(WINDOW_SEC, sinceCheckSec));
    const extracted = extractVoiceCaptureUserClip(guild.id, userId, windowSec, { minSec: 0.45 });
    gate.lastCheckAt = now;
    const protectedTarget = shouldSkipVoiceAutomodTarget(member, guild);

    if (!extracted?.ok) {
      /* Non avanzare lastAudioSeen: ritenta lo stesso enunciato dopo cooldown. */
      gate.cooldownUntil = now + COOLDOWN_CLEAN_MS;
      return;
    }
    if (String(extracted.voiceChannelId || "") !== targetVoiceChannelId()) {
      gate.cooldownUntil = now + COOLDOWN_CLEAN_MS;
      return;
    }

    const audioAt = Number(extracted.lastAudioAt || 0);
    const tmpDir = path.join(os.tmpdir(), "vc-voice-automod", `${guild.id}-${userId}-${now}`);
    fs.mkdirSync(tmpDir, { recursive: true });
    const wavPath = path.join(tmpDir, "utterance.wav");
    try {
      pcmBufferToWav16k(extracted.pcm, wavPath);
      const transcribed = await transcribeClipAudioFile(wavPath, {
        language: "it",
        provider: "auto",
        /* turbo: stesso tetto RPM free, meno coda / timeout slot */
        model: "whisper-large-v3-turbo",
        prompt: VOICE_STT_PROMPT,
        verbose: true,
        /* con OpenAI di riserva non si aspetta Groq: se è occupato si passa subito a OpenAI */
        groqMaxWaitMs: hasOpenAiReserve() ? 1_500 : 8_000,
      });
      if (!transcribed?.ok || !String(transcribed.text || "").trim()) {
        if (transcribed?.reason === "rate_limited") {
          /* atteso sotto carico Groq: niente warn a minuto (già gestito in voiceClipTranscribe) */
          gate.cooldownUntil = now + COOLDOWN_RATE_LIMIT_MS;
          return;
        }
        gate.emptyRetries = Number(gate.emptyRetries || 0) + 1;
        if (gate.emptyRetries >= EMPTY_RETRY_MAX) {
          gate.lastAudioSeen = Math.max(Number(gate.lastAudioSeen || 0), audioAt);
          gate.emptyRetries = 0;
          gate.cooldownUntil = now + COOLDOWN_CLEAN_MS;
        } else {
          gate.cooldownUntil = now + COOLDOWN_EMPTY_RETRY_MS;
        }
        return;
      }
      const text = String(transcribed.text || "").replace(/\s+/g, " ").trim();
      /* Se Whisper ha solo echoato il prompt, tratta come vuoto. */
      if (/^conversazione in italiano\.?$/iu.test(text)) {
        gate.emptyRetries = Number(gate.emptyRetries || 0) + 1;
        if (gate.emptyRetries >= EMPTY_RETRY_MAX) {
          gate.lastAudioSeen = Math.max(Number(gate.lastAudioSeen || 0), audioAt);
          gate.emptyRetries = 0;
        }
        gate.cooldownUntil = now + COOLDOWN_EMPTY_RETRY_MS;
        return;
      }
      gate.emptyRetries = 0;
      gate.lastAudioSeen = Math.max(Number(gate.lastAudioSeen || 0), audioAt);
      if (isJunkTranscript(text, extracted.durationSec)) {
        gate.cooldownUntil = now + COOLDOWN_CLEAN_MS;
        return;
      }
      gate.lastTranscript = text.slice(0, 280);
      const match = findHateSpeechMatchForVoice(text);
      if (!match) {
        gate.cooldownUntil = now + COOLDOWN_CLEAN_MS;
        return;
      }
      /* voiceConfidence1: il pezzo con la parola è audio "vuoto" o Whisper sta tirando a indovinare → niente */
      const conf = matchIsConfident((transcribed as any).segments);
      if (!conf.ok) {
        gate.cooldownUntil = now + COOLDOWN_CLEAN_MS;
        return;
      }
      /* voiceDoubleCheck1: stesso audio riascoltato dal modello più preciso; si sanziona solo se sente anche lui la parola */
      const second = await transcribeClipAudioFile(wavPath, {
        language: "it",
        provider: "auto",
        model: "whisper-large-v3",
        prompt: VOICE_STT_PROMPT,
        verbose: true,
      }).catch(() => null);
      const secondText = String(second?.text || "").replace(/\s+/g, " ").trim();
      if (second?.ok && secondText) {
        const secondMatch = findHateSpeechMatchForVoice(secondText);
        if (!secondMatch || !matchIsConfident((second as any).segments).ok) {
          gate.cooldownUntil = now + COOLDOWN_CLEAN_MS;
          return;
        }
      }
      /* secondo ascolto non disponibile (Groq e OpenAI pieni): vale il primo */
      if (protectedTarget) {
        /* Staff/exempt: ascolta ma non sanziona */
        gate.cooldownUntil = now + COOLDOWN_HIT_MS;
        return;
      }
      const out = await applyRuleSanction({
        guild,
        client,
        userId,
        match,
        transcript: text,
        audio: await readEvidenceAudio(wavPath),
      });
      /* niente log dei mute riusciti (la prova è nel canale sanzioni, con l'audio); solo se la sanzione fallisce */
      if (!out?.ok) global.logger?.warn?.("[voiceAutomod] sanzione non applicata:", String(userId), out?.reason || "fail");
      gate.cooldownUntil = now + (out?.ok ? COOLDOWN_HIT_MS : COOLDOWN_ERR_MS);
    } finally {
      rmDirSafe(tmpDir);
    }
  } catch (_) {
    gate.cooldownUntil = Date.now() + COOLDOWN_ERR_MS;
  } finally {
    gate.inFlight = false;
    sttInFlight = Math.max(0, sttInFlight - 1);
  }
}

async function tick(client?) {
  if (envDisabled()) return;
  if (!resolveTranscriptionProvider("auto")) {
    if (!transcriptionMissingLogged) {
      transcriptionMissingLogged = true;
      global.logger?.warn?.("[voiceAutomod] STT non configurato (local-whisper / GROQ / OPENAI): skip.");
    }
    return;
  }

  const gid = mainGuildId();
  if (!gid) return;
  const guild = client?.guilds?.cache?.get(gid) || (await client?.guilds?.fetch?.(gid).catch(() => null));
  if (!guild) return;

  const ready = await ensureChillCapture(client, guild);
  if (!ready) return;
  if (isSttGloballyRateLimited()) return;

  const snap = listVoiceCaptureUserStates(guild.id);
  if (!snap || String(snap.voiceChannelId) !== targetVoiceChannelId()) return;
  if (!isVoiceCaptureConnectionLive(guild.id)) return;

  const chill =
    guild.channels.cache.get(targetVoiceChannelId()) ||
    (await guild.channels.fetch(targetVoiceChannelId()).catch(() => null));
  if (!chill?.isVoiceBased?.()) return;
  const humansInChill = chillHumanIds(chill);
  const maxInFlight = sttSlotsForVoiceHumans(humansInChill.size);

  const now = Date.now();
  /* Candidati pronti (fine enunciato / force). Fairness: chi aspetta da più tempo prima. */
  const candidates = [...(snap.users || [])]
    .map((row?) => {
      const userId = String(row?.userId || "").trim();
      const lastAudioAt = Number(row?.lastAudioAt || 0);
      if (!userId || !humansInChill.has(userId)) return null;
      const gate = getGate(userId);
      if (!shouldInspectUser(gate, lastAudioAt, now)) return null;
      const member = guild.members.cache.get(userId);
      const protectedTarget = shouldSkipVoiceAutomodTarget(member, guild);
      return {
        userId,
        lastAudioAt,
        lastCheckAt: Number(gate.lastCheckAt || 0),
        protectedTarget: !!protectedTarget,
      };
    })
    .filter(Boolean)
    .sort((a?, b?) => {
      /* Membri normali prima: staff exempt non deve saturare Whisper. */
      if (a.protectedTarget !== b.protectedTarget) return a.protectedTarget ? 1 : -1;
      const wait = a.lastCheckAt - b.lastCheckAt;
      if (wait !== 0) return wait;
      return b.lastAudioAt - a.lastAudioAt;
    });

  for (const row of candidates) {
    if (sttInFlight >= maxInFlight) break;
    void inspectUser({ client, guild, userId: row.userId, maxInFlight });
  }
}

function startVoiceAutomodListenLoop(client?) {
  if (!client || client._voiceAutomodListenStarted) return;
  if (envDisabled()) return;
  client._voiceAutomodListenStarted = true;
  const run = () => {
    tick(client).catch(() => {});
  };
  run();
  const timer = setInterval(run, TICK_MS);
  timer.unref?.();
  client._voiceAutomodListenInterval = timer;
}

export = {
  startVoiceAutomodListenLoop,
  targetVoiceChannelId,
};

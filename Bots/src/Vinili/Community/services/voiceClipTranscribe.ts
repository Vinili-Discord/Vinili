const fs = require("fs") as typeof import("fs");
const { spawn } = require("child_process") as typeof import("child_process");
const ffmpegStatic = require("ffmpeg-static") as typeof import("ffmpeg-static");

/* Groq on_demand whisper: 20 RPM. Una richiesta ogni ~3.2s, coda condivisa. */
const GROQ_MIN_GAP_MS = 3_200;
let groqCooldownUntil = 0;
let lastGroqStartAt = 0;
let groqChain = Promise.resolve();
let lastRateLimitLogAt = 0;
let localDownUntil = 0;
/* OpenAI billing morto / quota: non martellare a ogni clip. */
let openaiDownUntil = 0;
let lastOpenaiBillingLogAt = 0;

type ProviderKind = "local" | "groq" | "openai";
type Provider = { kind: ProviderKind; apiKey: string; baseUrl?: string };

function localWhisperBaseUrl() {
  /* Solo se esplicitamente configurato: local-whisper non è più sul VPS (si usa Groq). */
  if (String(process.env.LOCAL_WHISPER_DISABLED || "").trim() === "1") return "";
  const enabled = String(process.env.LOCAL_WHISPER_ENABLED || "").trim() === "1";
  const raw = String(process.env.LOCAL_WHISPER_URL || process.env.VOICE_LOCAL_WHISPER_URL || "").trim();
  if (!raw && !enabled) return "";
  if (raw) return raw.replace(/\/+$/, "");
  return "http://127.0.0.1:8090";
}

function resolveTranscriptionProvider(preferred?): Provider | null {
  const openaiKey = String(process.env.OPENAI_API_KEY || process.env.VOICE_TRANSCRIBE_API_KEY || "").trim();
  const groqKey = String(process.env.GROQ_API_KEY || "").trim();
  const localUrl = localWhisperBaseUrl();
  const pref = String(preferred || "auto").toLowerCase();
  if (pref === "local" && localUrl) return { kind: "local", apiKey: "local", baseUrl: localUrl };
  if (pref === "openai" && openaiKey && Date.now() >= openaiDownUntil) return { kind: "openai", apiKey: openaiKey };
  if (pref === "groq" && groqKey) return { kind: "groq", apiKey: groqKey };
  /* auto: Groq large-v3 (qualità), poi OpenAI, locale solo se cloud giù / RPM. */
  if (pref === "auto" || !pref) {
    if (groqKey && Date.now() >= groqCooldownUntil) return { kind: "groq", apiKey: groqKey };
    if (openaiKey && Date.now() >= openaiDownUntil) return { kind: "openai", apiKey: openaiKey };
    if (localUrl && Date.now() >= localDownUntil) return { kind: "local", apiKey: "local", baseUrl: localUrl };
    if (groqKey) return { kind: "groq", apiKey: groqKey };
  }
  if (groqKey) return { kind: "groq", apiKey: groqKey };
  if (openaiKey && Date.now() >= openaiDownUntil) return { kind: "openai", apiKey: openaiKey };
  if (localUrl && Date.now() >= localDownUntil) return { kind: "local", apiKey: "local", baseUrl: localUrl };
  return null;
}

function sleep(ms?) {
  return new Promise((r) => setTimeout(r, Math.max(0, Number(ms) || 0)));
}

/* Groq ha anche un tetto di secondi audio all'ora/giorno: lì l'attesa è di minuti/ore, va rispettata tutta. */
const GROQ_MAX_COOLDOWN_MS = 3 * 60 * 60 * 1000;

function markGroqCooldown(ms?, fromApi = false) {
  /* Free tier 20 RPM: dopo un 429 meglio pausare ≥15s, non 3.5s. */
  const wait = Math.max(15_000, Math.min(GROQ_MAX_COOLDOWN_MS, Number(ms) || 20_000));
  const until = Date.now() + wait;
  /* una riga sola quando la pausa diventa lunga (non a ogni tentativo) */
  if (fromApi && wait >= 60_000 && until > groqCooldownUntil + 60_000) {
    const ora = new Date(until).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Rome" });
    global.logger?.warn?.(`[clip] trascrizione voce in pausa: limite Groq raggiunto, riprende alle ${ora}`);
  }
  groqCooldownUntil = Math.max(groqCooldownUntil, until);
}

function markLocalDown(ms?) {
  const wait = Math.max(5_000, Math.min(120_000, Number(ms) || 20_000));
  localDownUntil = Math.max(localDownUntil, Date.now() + wait);
}

function isOpenaiBillingError(err?) {
  const msg = String(err?.message || err || "");
  return /billing_not_active|billing|insufficient_quota|account is not active/i.test(msg);
}

function markOpenaiDown(ms?, detail?) {
  const wait = Math.max(30 * 60_000, Math.min(24 * 60 * 60_000, Number(ms) || 6 * 60 * 60_000));
  const until = Date.now() + wait;
  openaiDownUntil = Math.max(openaiDownUntil, until);
  const now = Date.now();
  if (now - lastOpenaiBillingLogAt < 30 * 60_000) return;
  lastOpenaiBillingLogAt = now;
  const ora = new Date(until).toLocaleTimeString("it-IT", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Rome",
  });
  global.logger?.warn?.(
    `[clip] OpenAI STT disabilitato (billing/quota), riprova dopo le ${ora}:`,
    String(detail || "").slice(0, 120),
  );
}

/** «try again in 3.2s» / «7m23.5s» / «1h2m3s» / «450ms» → millisecondi. */
function parseRetryAfterMs(body?) {
  const m = String(body || "").match(/try again in ((?:\d+(?:\.\d+)?h)?(?:\d+(?:\.\d+)?m(?!s))?(?:\d+(?:\.\d+)?s)?(?:\d+(?:\.\d+)?ms)?)/i);
  if (m && m[1]) {
    const part = (re: RegExp) => Number((m[1].match(re) || [])[1] || 0);
    const ms =
      part(/(\d+(?:\.\d+)?)h/i) * 3_600_000 +
      part(/(\d+(?:\.\d+)?)m(?!s)/i) * 60_000 +
      part(/(\d+(?:\.\d+)?)s/i) * 1_000 +
      part(/(\d+(?:\.\d+)?)ms/i);
    if (ms > 0) return Math.ceil(ms) + 250;
  }
  return 3500;
}

function isRateLimitError(err?) {
  const msg = String(err?.message || err || "");
  return /rate_limit_exceeded|429|requests per minute|RPM|groq_slot_timeout|groq_slot_busy/i.test(msg);
}

function isLocalUnavailableError(err?) {
  const msg = String(err?.message || err || "");
  return /local[_ ]?(whisper|stt)|ECONNREFUSED|fetch failed|network|ENOTFOUND|timed out|local_down/i.test(msg);
}

function logRateLimitOnce(detail?) {
  const now = Date.now();
  /* limite Groq: lo dice già markGroqCooldown una volta sola; mentre è in pausa niente righe ripetute */
  if (/rate[_ ]limit|groq_slot_timeout|429/i.test(String(detail || ""))) return;
  if (now - lastRateLimitLogAt < 10 * 60_000) return;
  lastRateLimitLogAt = now;
  global.logger?.warn?.("[clip] STT rate limit:", String(detail || "").slice(0, 140));
}

/** Serializza Groq: max ~18/min, niente raffiche 429. */
async function acquireGroqSlot(maxWaitMs = 8_000) {
  const run = async () => {
    const start = Date.now();
    while (true) {
      const now = Date.now();
      const wait = Math.max(0, groqCooldownUntil - now, lastGroqStartAt + GROQ_MIN_GAP_MS - now);
      if (wait <= 0) {
        lastGroqStartAt = Date.now();
        return;
      }
      if (now - start + wait > maxWaitMs) {
        /* attesa corta richiesta (voice automod con OpenAI di riserva): Groq solo occupato, niente cooldown */
        if (maxWaitMs < 3_000) throw new Error("groq_slot_busy");
        /* Non restare in coda: marca cooldown e fallisci come rate-limit. */
        markGroqCooldown(Math.min(30_000, Math.max(wait, 5_000)));
        throw new Error("groq_slot_timeout");
      }
      await sleep(Math.min(wait, 400));
    }
  };
  const next = groqChain.then(run, run);
  groqChain = next.catch(() => {});
  return next;
}

function runFfmpegToMp3(inputPath?, outputPath?) {
  return new Promise((resolve?, reject?) => {
    const ffmpeg = ffmpegStatic || "ffmpeg";
    const args = ["-y", "-i", inputPath, "-ac", "1", "-ar", "16000", "-b:a", "64k", outputPath];
    const proc = spawn(ffmpeg as any, args, { stdio: ["ignore", "ignore", "pipe"] });
    let err = "";
    proc.stderr?.on("data", (chunk?) => {
      err += String(chunk || "");
    });
    proc.on("error", reject);
    proc.on("close", (code?) => {
      if (code === 0 && fs.existsSync(outputPath)) resolve(outputPath);
      else reject(new Error(err.trim() || `ffmpeg exit ${code}`));
    });
  });
}

async function prepareAudioForTranscription(sourcePath?) {
  const lower = String(sourcePath || "").toLowerCase();
  if (lower.endsWith(".mp3") || lower.endsWith(".wav") || lower.endsWith(".m4a")) {
    return sourcePath;
  }
  const mp3Path = sourcePath.replace(/\.[^.]+$/, "") + ".transcribe.mp3";
  await runFfmpegToMp3(sourcePath, mp3Path);
  return mp3Path;
}

function italianSttPrompt() {
  /* Default vuoto: le istruzioni venivano echoate. La continuità la passa voiceAutomod come prompt. */
  return "";
}

function audioMimeAndName(filePath?) {
  const lower = String(filePath || "").toLowerCase();
  if (lower.endsWith(".wav")) return { mime: "audio/wav", name: "clip.wav" };
  if (lower.endsWith(".m4a")) return { mime: "audio/mp4", name: "clip.m4a" };
  if (lower.endsWith(".flac")) return { mime: "audio/flac", name: "clip.flac" };
  return { mime: "audio/mpeg", name: "clip.mp3" };
}

async function postTranscriptionRequest({ provider, apiKey, baseUrl, filePath, language, prompt, model, verbose = false, groqMaxWaitMs = 8_000 }: Record<string, any>): Promise<{ text: string; segments: any[] | null }> {
  const form = new FormData();
  const { mime, name } = audioMimeAndName(filePath);
  const blob = new Blob([fs.readFileSync(filePath)], { type: mime });
  form.append("file", blob, name);
  /* verbose: segmenti con no_speech_prob / avg_logprob (voice automod scarta i pezzi incerti) */
  form.append("response_format", verbose ? "verbose_json" : "json");
  form.append("temperature", "0");
  if (language) form.append("language", language);
  if (prompt) form.append("prompt", String(prompt).slice(0, 800));

  if (provider === "local") {
    const url = `${String(baseUrl || localWhisperBaseUrl()).replace(/\/+$/, "")}/v1/audio/transcriptions`;
    form.append("model", String(model || process.env.LOCAL_WHISPER_MODEL || "small").trim() || "small");
    const ac = new AbortController();
    /* CPU + coda seriale: 3 min di default (prima 90s → broken pipe / fallback Groq). */
    const t = setTimeout(() => ac.abort(), Math.max(30_000, Number(process.env.LOCAL_WHISPER_TIMEOUT_MS) || 180_000));
    try {
      const res = await fetch(url, { method: "POST", body: form, signal: ac.signal });
      if (!res.ok) {
        const body = await res.text().catch(() => "");
        throw new Error(body || `local whisper ${res.status}`);
      }
      const data: any = await res.json();
      return { text: String(data?.text || "").trim(), segments: Array.isArray(data?.segments) ? data.segments : null };
    } catch (err) {
      const timedOut = err?.name === "AbortError";
      /* timeout = coda lenta, non servizio morto; cooldown solo su refuse/network */
      if (!timedOut) markLocalDown(20_000);
      const msg = timedOut ? "local_whisper_timeout" : err?.message || err;
      throw new Error(`local_whisper_failed ${msg}`);
    } finally {
      clearTimeout(t);
    }
  }

  if (provider === "groq") {
    /* large-v3 > turbo sulla fedeltà IT; stesso tetto RPM free. */
    const groqModel = String(model || "").trim() || "whisper-large-v3";
    form.append("model", groqModel);
    await acquireGroqSlot(groqMaxWaitMs);
    const groqTimeoutMs = Math.max(15_000, Number(process.env.GROQ_STT_TIMEOUT_MS) || 45_000);
    const res = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}` },
      body: form,
      signal: AbortSignal.timeout(groqTimeoutMs),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      if (res.status === 429 || /rate_limit/i.test(body)) {
        markGroqCooldown(parseRetryAfterMs(body), true);
      }
      throw new Error(body || `groq transcribe ${res.status}`);
    }
    const data: any = await res.json();
    return { text: String(data?.text || "").trim(), segments: Array.isArray(data?.segments) ? data.segments : null };
  }

  form.append("model", String(model || "whisper-1").trim() || "whisper-1");
  const openaiTimeoutMs = Math.max(15_000, Number(process.env.OPENAI_STT_TIMEOUT_MS) || 45_000);
  const res = await fetch("https://api.openai.com/v1/audio/transcriptions", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}` },
    body: form,
    signal: AbortSignal.timeout(openaiTimeoutMs),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(body || `openai transcribe ${res.status}`);
  }
  const data: any = await res.json();
  return { text: String(data?.text || "").trim(), segments: Array.isArray(data?.segments) ? data.segments : null };
}

function pickProviders(preferred?): Provider[] {
  const pref = String(preferred || "auto").toLowerCase();
  if (pref && pref !== "auto") {
    const one = resolveTranscriptionProvider(pref);
    return one ? [one] : [];
  }
  const out: Provider[] = [];
  const seen = new Set<string>();
  const push = (p: Provider | null) => {
    if (!p || seen.has(p.kind)) return;
    seen.add(p.kind);
    out.push(p);
  };
  /* Groq first; locale solo se LOCAL_WHISPER_URL/ENABLED. Niente fallback a 8090 morto. */
  if (Date.now() < groqCooldownUntil) {
    if (Date.now() >= openaiDownUntil) push(resolveTranscriptionProvider("openai"));
    push(resolveTranscriptionProvider("local"));
    push(resolveTranscriptionProvider("groq"));
  } else {
    push(resolveTranscriptionProvider("groq"));
    if (Date.now() >= openaiDownUntil) push(resolveTranscriptionProvider("openai"));
    push(resolveTranscriptionProvider("local"));
  }
  return out;
}

async function transcribeClipAudioFile(filePath?, opts: Record<string, any> = {}) {
  const providers = pickProviders(opts.provider);
  if (!providers.length) return { ok: false, text: "", reason: "transcription_not_configured" };
  let prepared = "";
  try {
    prepared = await prepareAudioForTranscription(filePath);
    const language = String(opts.language || "it").trim().toLowerCase().split("-")[0] || "it";
    const prompt =
      opts.prompt != null
        ? String(opts.prompt)
        : language === "it"
          ? italianSttPrompt()
          : "";

    let lastErr = null;
    for (const provider of providers) {
      try {
        const out = await postTranscriptionRequest({
          provider: provider.kind,
          apiKey: provider.apiKey,
          baseUrl: provider.baseUrl,
          filePath: prepared,
          language,
          prompt,
          model: provider.kind === "groq" || provider.kind === "local" ? opts.model : undefined,
          verbose: opts.verbose === true,
          groqMaxWaitMs: Number(opts.groqMaxWaitMs) > 0 ? Number(opts.groqMaxWaitMs) : 8_000,
        });
        return { ok: true, text: out.text, segments: out.segments, provider: provider.kind };
      } catch (err) {
        lastErr = err;
        if (provider.kind === "local" && isLocalUnavailableError(err)) {
          markLocalDown(60_000);
          logRateLimitOnce(`local_down ${err?.message || err}`);
          continue;
        }
        if (provider.kind === "groq" && isRateLimitError(err)) {
          /* slot pieno / 429: niente warn a raffica, solo rate_limited in uscita */
          continue;
        }
        if (provider.kind === "openai" && isOpenaiBillingError(err)) {
          markOpenaiDown(6 * 60 * 60_000, err?.message || err);
          continue;
        }
        /* altri errori provider: prova il successivo se c’è */
        if (providers.length > 1) {
          global.logger?.warn?.(`[clip] STT ${provider.kind} fail:`, err?.message || err);
          continue;
        }
        break;
      }
    }

    if (isRateLimitError(lastErr)) {
      return { ok: false, text: "", reason: "rate_limited" };
    }
    if (lastErr) {
      global.logger?.warn?.("[clip] transcribe:", lastErr?.message || lastErr);
    }
    return { ok: false, text: "", reason: "transcription_failed" };
  } catch (err) {
    if (isRateLimitError(err)) {
      logRateLimitOnce(err?.message || err);
      return { ok: false, text: "", reason: "rate_limited" };
    }
    global.logger?.warn?.("[clip] transcribe:", err?.message || err);
    return { ok: false, text: "", reason: "transcription_failed" };
  } finally {
    if (prepared && prepared !== filePath) {
      try {
        fs.unlinkSync(prepared);
      } catch {
        /* ignore */
      }
    }
  }
}

function isSttGloballyRateLimited() {
  if (localWhisperBaseUrl() && Date.now() >= localDownUntil) return false;
  const openaiOk = Boolean(resolveTranscriptionProvider("openai")) && Date.now() >= openaiDownUntil;
  return Date.now() < groqCooldownUntil && !openaiOk;
}

export = {
  transcribeClipAudioFile,
  resolveTranscriptionProvider,
  isSttGloballyRateLimited,
  localWhisperBaseUrl,
};

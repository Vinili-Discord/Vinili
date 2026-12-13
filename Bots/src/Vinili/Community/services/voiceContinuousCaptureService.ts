const {
  getVoiceConnection,
  joinVoiceChannel,
  entersState,
  VoiceConnectionStatus,
  EndBehaviorType,
} = require("@discordjs/voice") as typeof import("@discordjs/voice");
const prism = require("prism-media") as typeof import("prism-media");

const PCM_SAMPLE_RATE = 48000;
/* voiceRamLite1: ring mono (½ RAM) + fino a 60s; decode Discord opus stereo → downmix on write */
const DECODE_CHANNELS = 2;
const PCM_CHANNELS = 1;
const PCM_BYTES_PER_SEC = PCM_SAMPLE_RATE * PCM_CHANNELS * 2;
/* Ring PCM: default 60s (clip 1–60); override con VC_VOICE_PCM_RING_SEC */
const CAPTURE_MAX_SEC = Math.max(
  10,
  Math.min(60, Math.floor(Number(process.env.VC_VOICE_PCM_RING_SEC || 60) || 60)),
);
const PAD_TICK_MS = 200;

function downmixStereoChunkToMono(pcmStereo?) {
  const frameBytes = DECODE_CHANNELS * 2;
  if (!pcmStereo?.length) return pcmStereo;
  if (pcmStereo.length < frameBytes) return Buffer.alloc(0);
  const frames = Math.floor(pcmStereo.length / frameBytes);
  const out = Buffer.alloc(frames * 2);
  for (let i = 0; i < frames; i += 1) {
    const off = i * frameBytes;
    const l = pcmStereo.readInt16LE(off);
    const r = pcmStereo.readInt16LE(off + 2);
    out.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round((l + r) / 2))), i * 2);
  }
  return out;
}
/* Marker: clipAllVoices3 — undeaf music + force resub solo se zombie; mix tutte le track */
/* clipSpeechClarity1: mix window più larga + gain meno aggressivo (meno distorsione) */

let opusUnavailableLogged = false;

function markCaptureOpusUnavailable(capture?, err?) {
  if (capture?.opusDisabled) return;
  capture.opusDisabled = true;
  if (!opusUnavailableLogged) {
    opusUnavailableLogged = true;
    global.logger?.warn?.(
      "[VOICE CAPTURE] Opus decoder non disponibile, capture vocale disattivata:",
      err?.message || err,
    );
  }
  stopCaptureSubscriptions(capture);
}

const captureByGuild = new Map();
/** Evita join nativi paralleli sullo stesso guild (AbortError / “operation was aborted”). */
const nativeJoinInFlightByGuild = new Map();
const captureStartInFlightByGuild = new Map();
const nativeJoinCooldownUntilByGuild = new Map();
let lastNativeJoinFailLogAt = 0;

class PcmRingBuffer {
  declare buffer: any;
  declare capacity: any;
  declare head: any;
  declare lastAppendAt: any;
  declare lastAppendLen: any;
  declare lastWriteAt: any;
  declare size: any;
  constructor(maxSeconds?) {
    this.capacity = Math.max(1, maxSeconds) * PCM_BYTES_PER_SEC;
    this.buffer = Buffer.alloc(this.capacity);
    this.head = 0;
    this.size = 0;
    this.lastWriteAt = 0;
    this.lastAppendAt = 0;
    this.lastAppendLen = 0;
  }

  padSilenceToNow() {
    if (!this.lastWriteAt) return;
    const now = Date.now();
    const elapsedMs = now - this.lastWriteAt;
    const MIN_SILENCE_GAP_MS = 50;
    if (elapsedMs < MIN_SILENCE_GAP_MS) return;
    let silenceBytes = Math.floor((elapsedMs / 1000) * PCM_BYTES_PER_SEC);
    const sampleBytes = PCM_CHANNELS * 2;
    silenceBytes -= silenceBytes % sampleBytes;
    if (silenceBytes <= 0) return;
    const toWrite = Math.min(silenceBytes, this.capacity);
    this._writeRaw(Buffer.alloc(toWrite));
    this.lastWriteAt = now;
    this.lastAppendAt = 0;
    this.lastAppendLen = 0;
  }

  _writeRaw(chunk?) {
    if (!chunk?.length) return;
    let data = chunk;
    if (data.length >= this.capacity) {
      data = data.subarray(data.length - this.capacity);
    }
    const len = data.length;
    const tail = this.capacity - this.head;
    if (len <= tail) {
      data.copy(this.buffer, this.head);
    } else {
      data.copy(this.buffer, this.head, 0, tail);
      data.copy(this.buffer, 0, tail, len);
    }
    this.head = (this.head + len) % this.capacity;
    this.size = Math.min(this.capacity, this.size + len);
  }

  write(chunk?) {
    if (!chunk?.length) return;
    this.padSilenceToNow();
    this._writeRaw(chunk);
    const now = Date.now();
    this.lastWriteAt = now;
    this.lastAppendAt = now;
    this.lastAppendLen = chunk.length;
  }

  /**
   * Mix into the shared timeline: same ~20ms window → add into last append;
   * otherwise append (after silence pad). Keeps every speaker on one clock.
   */
  writeMix(chunk?) {
    if (!chunk?.length) return;
    this.padSilenceToNow();
    const now = Date.now();
    /* 55ms: due frame Opus (~20ms) da speaker diversi spesso arrivano sfasati >30ms */
    const sameWindow =
      this.lastAppendAt &&
      now - this.lastAppendAt < 55 &&
      this.lastAppendLen >= chunk.length &&
      this.size >= chunk.length;

    if (sameWindow) {
      const len = chunk.length;
      for (let i = 0; i + 1 < len; i += 2) {
        const pos = (this.head - len + i + this.capacity * 2) % this.capacity;
        const a = this.buffer.readInt16LE(pos);
        const b = chunk.readInt16LE(i);
        /* somma lineare soft (no tanh) — tanh schiacciava la voce */
        let sum = a + b;
        if (sum > 32767) sum = 32767;
        else if (sum < -32768) sum = -32768;
        this.buffer.writeInt16LE(sum, pos);
      }
      this.lastWriteAt = now;
      return;
    }

    this._writeRaw(chunk);
    this.lastWriteAt = now;
    this.lastAppendAt = now;
    this.lastAppendLen = chunk.length;
  }

  readLast(seconds?) {
    /* Accetta frazioni di secondo (una sola parola ~0.3s); prima era sempre ≥1s. */
    const sec = Math.max(0, Number(seconds) || 0);
    let want = Math.min(this.size, Math.floor(sec * PCM_BYTES_PER_SEC));
    want -= want % 2;
    if (want < 2) return Buffer.alloc(0);
    const out = Buffer.alloc(want);
    const start = (this.head - want + this.capacity) % this.capacity;
    if (start + want <= this.capacity) {
      this.buffer.copy(out, 0, start, start + want);
      return out;
    }
    const first = this.capacity - start;
    this.buffer.copy(out, 0, start, this.capacity);
    this.buffer.copy(out, first, 0, want - first);
    return out;
  }

  bufferedSeconds() {
    return Math.floor(this.size / PCM_BYTES_PER_SEC);
  }

  bufferedSecondsExact() {
    return this.size / PCM_BYTES_PER_SEC;
  }
}

function pcmBufferHasAudio(buffer?, threshold = 12) {
  if (!buffer?.length) return false;
  for (let i = 0; i + 1 < buffer.length; i += 2) {
    if (Math.abs(buffer.readInt16LE(i)) > threshold) return true;
  }
  return false;
}

function needsForceResubscribe(row?) {
  if (!row || isSubscriptionDead(row)) return true;
  /* Mai ricevuto audio = zombie (seed pre-SSRC / pre-undeafen) */
  if (!row.lastAudioAt) return true;
  /* Speak recente senza audio recente = stream morto */
  if (row.spokeAt && row.spokeAt > row.lastAudioAt && Date.now() - row.lastAudioAt > 4_000) {
    return true;
  }
  /* Sub viva ma silenziosa da troppo con speak in corso */
  if (
    row.lastAudioAt &&
    Date.now() - row.lastAudioAt > 12_000 &&
    row.spokeAt &&
    row.spokeAt > row.lastAudioAt
  ) {
    return true;
  }
  return false;
}

function softClipSample(sample?) {
  /* clipSpeechClarity1: soft-knee leggero (tanh distorceva troppo il parlato) */
  if (sample > 32767) return 32767;
  if (sample < -32768) return -32768;
  const a = Math.abs(sample);
  if (a <= 28000) return sample | 0;
  const sign = sample < 0 ? -1 : 1;
  const t = (a - 28000) / (32768 - 28000);
  const shaped = 28000 + (4767 * t) / (1 + 1.4 * t);
  return Math.round(sign * Math.min(32767, shaped));
}

function mixPcmBuffers(buffers?) {
  const tracks = buffers.filter((buf?) => buf?.length);
  if (!tracks.length) return Buffer.alloc(0);
  const size = Math.max(...tracks.map((buf?) => buf.length));
  if (tracks.length === 1) {
    const single = tracks[0];
    if (single.length === size) return peakNormalizePcm(Buffer.from(single));
    const out = Buffer.alloc(size);
    single.copy(out, size - single.length);
    return peakNormalizePcm(out);
  }

  const floats = new Float64Array(size / 2);
  for (let i = 0; i + 1 < size; i += 2) {
    let sum = 0;
    let active = 0;
    for (const track of tracks) {
      const offset = size - track.length;
      const pos = i - offset;
      if (pos < 0 || pos + 1 >= track.length) continue;
      const sample = track.readInt16LE(pos);
      if (Math.abs(sample) <= 24) continue;
      sum += sample;
      active += 1;
    }
    if (!active) {
      floats[i / 2] = 0;
      continue;
    }
    floats[i / 2] = active > 1 ? sum / Math.sqrt(active) : sum;
  }

  let peak = 1;
  for (let i = 0; i < floats.length; i += 1) {
    const a = Math.abs(floats[i]);
    if (a > peak) peak = a;
  }
  const target = 24000;
  const gain = peak > 1 ? Math.min(2.2, target / peak) : 1;
  const out = Buffer.alloc(size);
  for (let i = 0; i < floats.length; i += 1) {
    out.writeInt16LE(softClipSample(floats[i] * gain), i * 2);
  }
  return out;
}

function peakNormalizePcm(buffer?, target = 24000) {
  if (!buffer?.length) return buffer;
  let peak = 1;
  for (let i = 0; i + 1 < buffer.length; i += 2) {
    const a = Math.abs(buffer.readInt16LE(i));
    if (a > peak) peak = a;
  }
  if (peak < 512) return buffer;
  /* max 2.2x: gain 3.5x + tanh rendeva la voce “robotica” / incomprensibile */
  const gain = Math.min(2.2, target / peak);
  if (gain >= 0.98 && gain <= 1.08) return buffer;
  const out = Buffer.alloc(buffer.length);
  for (let i = 0; i + 1 < buffer.length; i += 2) {
    out.writeInt16LE(softClipSample(buffer.readInt16LE(i) * gain), i);
  }
  return out;
}

function resolveConnection(guildId?) {
  const conn = getVoiceConnection(String(guildId || ""));
  if (!conn || conn.state?.status === VoiceConnectionStatus.Destroyed) return null;
  return conn;
}

/**
 * Radio/Musica via Lavalink non espongono un receiver locale: per ascoltare gli utenti
 * serve una VoiceConnection @discordjs/voice. Se c’è solo Shoukaku, la liberiamo e joinamo nativo.
 */
async function ensureNativeVoiceConnectionForCapture(guildId?, voiceChannel?, client?) {
  const gid = String(guildId || "").trim();
  if (!gid || !voiceChannel?.isVoiceBased?.() || !voiceChannel.guild?.voiceAdapterCreator) {
    return { ok: false, reason: "invalid", connection: null };
  }

  const existingFlight = nativeJoinInFlightByGuild.get(gid);
  if (existingFlight) return existingFlight;

  const coolUntil = Number(nativeJoinCooldownUntilByGuild.get(gid) || 0);
  if (Date.now() < coolUntil) {
    const live = resolveConnection(gid);
    if (live && String(live.joinConfig?.channelId || "") === String(voiceChannel.id) && live.state?.status === VoiceConnectionStatus.Ready) {
      return { ok: true, connection: live, reused: true };
    }
    return { ok: false, reason: "join_cooldown", connection: null };
  }

  const flight = (async () => {
    let connection = resolveConnection(gid);
    if (connection && String(connection.joinConfig?.channelId || "") === String(voiceChannel.id)) {
      try {
        if (connection.state?.status !== VoiceConnectionStatus.Ready) {
          await entersState(connection, VoiceConnectionStatus.Ready, 8_000);
        }
        return { ok: true, connection, reused: true };
      } catch (_) {
        try {
          connection.destroy();
        } catch (_) {}
        connection = null;
      }
    }

    const clientRef = client || voiceChannel.client;
    let hadShoukaku = false;
    try {
      const sh = clientRef?.shoukaku;
      hadShoukaku = Boolean(sh?.connections?.get?.(gid) || sh?.players?.get?.(gid));
    } catch (_) {}

    if (hadShoukaku) {
      try {
        const { forceClearShoukakuGuildVoice } = require("../../../shared/music/services/musicVoice") as typeof import("../../../shared/music/services/musicVoice");
        await forceClearShoukakuGuildVoice(clientRef, gid);
      } catch (_) {}
      try {
        const { musicPurgeTts } = require("../../../shared/music/services/musicVoice") as typeof import("../../../shared/music/services/musicVoice");
        await musicPurgeTts(gid, clientRef).catch(() => null);
      } catch (_) {}
      /* Discord deve digerire il leave Lavalink prima del join nativo. */
      await new Promise((r?) => setTimeout(r, 1200));
    }

    try {
      connection = joinVoiceChannel({
        channelId: String(voiceChannel.id),
        guildId: gid,
        adapterCreator: voiceChannel.guild.voiceAdapterCreator,
        selfDeaf: false,
        selfMute: false,
      });
      await entersState(connection, VoiceConnectionStatus.Ready, 20_000);
      nativeJoinCooldownUntilByGuild.delete(gid);
      return { ok: true, connection, reused: false };
    } catch (err) {
      try {
        connection?.destroy?.();
      } catch (_) {}
      /* Niente retry ogni 2.5s: altrimenti leave/join ×4 a ogni riavvio. */
      nativeJoinCooldownUntilByGuild.set(gid, Date.now() + 30_000);
      const now = Date.now();
      if (now - lastNativeJoinFailLogAt > 120_000) {
        lastNativeJoinFailLogAt = now;
        global.logger?.warn?.("[VOICE CAPTURE] join nativo fallito:", err?.message || err);
      }
      return { ok: false, reason: "join_failed", connection: null };
    }
  })();

  /* Hold PRIMA di qualsiasi await: alwaysOn non deve riprendere Lavalink a metà join. */
  nativeJoinInFlightByGuild.set(gid, flight);
  try {
    return await flight;
  } finally {
    if (nativeJoinInFlightByGuild.get(gid) === flight) nativeJoinInFlightByGuild.delete(gid);
  }
}

function isVoiceCaptureConnectionLive(guildId?) {
  const gid = String(guildId || "").trim();
  const capture = captureByGuild.get(gid);
  if (!capture) return false;
  const conn = capture.connection || resolveConnection(gid);
  if (!conn || conn.state?.status === VoiceConnectionStatus.Destroyed) return false;
  if (String(conn.joinConfig?.channelId || "") !== String(capture.voiceChannelId || "")) return false;
  return true;
}

/** Join nativo / start capture in corso: la radio non deve riprendere Lavalink (altrimenti AbortError). */
function isVoiceCaptureHoldActive(guildId?) {
  const gid = String(guildId || "").trim();
  if (!gid) return false;
  if (nativeJoinInFlightByGuild.has(gid) || captureStartInFlightByGuild.has(gid)) return true;
  return isVoiceCaptureActive(gid);
}

async function ensureCaptureReceive(guild?, capture?) {
  const me = guild?.members?.me;
  if (!me?.voice) return;
  if (me.voice.deaf || me.voice.selfDeaf) {
    capture.restoreBotDeaf = true;
    await me.voice.setDeaf(false).catch(() => {
      capture.restoreBotDeaf = false;
    });
  }
  /* Radio nativa: se resta selfMute Discord non manda l’audio in canale. */
  if (me.voice.mute || me.voice.selfMute) {
    await me.voice.setMute(false).catch(() => null);
  }
}

async function restoreCaptureReceive(guild?, capture?) {
  if (!capture?.restoreBotDeaf) return;
  const me = guild?.members?.me;
  if (!me?.voice?.channelId) return;
  await me.voice.setDeaf(true).catch(() => null);
}

function destroyUserSubscription(row?) {
  if (!row) return;
  try {
    row.subscription?.destroy();
  } catch {
  }
  try {
    row.decoder?.removeAllListeners?.("data");
  } catch {
  }
  try {
    row.decoder?.destroy?.();
  } catch {
  }
}

function isSubscriptionDead(row?) {
  if (!row?.subscription) return true;
  try {
    if (row.subscription.destroyed) return true;
    if (row.subscription.readableEnded) return true;
    if (row.subscription.closed) return true;
  } catch {
    return true;
  }
  return false;
}

function subscribeCaptureUser(capture?, userId?, { force = false } = {}) {
  const uid = String(userId || "").trim();
  if (!uid || uid === String(capture.botUserId || "") || capture.opusDisabled) return;

  const connection = capture.connection;
  if (!connection) return;

  const existing = capture.users.get(uid);
  /* clipAllVoices3: non distruggere sub sane (force a ogni speak tagliava le altre voci) */
  if (existing && !needsForceResubscribe(existing) && !force) return;
  /* Anche con force: se la sub riceve già audio, non toccarla */
  if (existing && !needsForceResubscribe(existing)) return;

  if (existing) {
    destroyUserSubscription(existing);
  }

  const OpusDecoder = prism.opus.Decoder;

  try {
    const ring = existing?.ring || new PcmRingBuffer(CAPTURE_MAX_SEC);
    const decoder = new OpusDecoder({
      frameSize: 960,
      channels: DECODE_CHANNELS,
      rate: PCM_SAMPLE_RATE,
    });
    const subscription = connection.receiver.subscribe(uid, {
      end: { behavior: EndBehaviorType.Manual },
    });

    subscription.on("error", () => {});
    decoder.on("error", () => {});
    decoder.on("data", (chunk?) => {
      try {
        const mono = downmixStereoChunkToMono(chunk);
        if (!mono?.length) return;
        ring.write(mono);
        const row = capture.users.get(uid);
        if (row) row.lastAudioAt = Date.now();
        try {
          capture.masterRing?.writeMix(mono);
        } catch {
        }
      } catch {
      }
    });
    subscription.pipe(decoder);

    capture.users.set(uid, {
      subscription,
      decoder,
      ring,
      subscribedAt: Date.now(),
      lastAudioAt: existing?.lastAudioAt || 0,
      spokeAt: existing?.spokeAt || 0,
    });
  } catch (err) {
    markCaptureOpusUnavailable(capture, err);
  }
}

function seedCaptureMembers(capture?, voiceChannel?, { force = false } = {}) {
  if (!voiceChannel?.members) return;
  for (const member of voiceChannel.members.values()) {
    if (member.user?.bot) continue;
    subscribeCaptureUser(capture, member.id, { force });
  }
}

function startCapturePadTicker(capture?) {
  stopCapturePadTicker(capture);
  capture.padTimer = setInterval(() => {
    try {
      capture.masterRing?.padSilenceToNow();
    } catch {
    }
    for (const row of capture.users.values()) {
      try {
        row.ring?.padSilenceToNow();
      } catch {
      }
    }
  }, PAD_TICK_MS);
  if (typeof capture.padTimer.unref === "function") capture.padTimer.unref();
}

function stopCapturePadTicker(capture?) {
  if (!capture?.padTimer) return;
  try {
    clearInterval(capture.padTimer);
  } catch {
  }
  capture.padTimer = null;
}

function stopCaptureSubscriptions(capture?) {
  stopCapturePadTicker(capture);
  for (const row of capture.users.values()) {
    destroyUserSubscription(row);
  }
  capture.users.clear();
  try {
    capture.connection?.receiver?.speaking?.off?.("start", capture.onSpeakingStart);
  } catch {
  }
}

async function startVoiceContinuousCapture({ guildId, voiceChannel, client, botUserId, allowNativeJoin = false }) {
  const gid = String(guildId || "").trim();
  if (!gid || !voiceChannel?.isVoiceBased?.()) return { ok: false, reason: "invalid" };

  const existingFlight = captureStartInFlightByGuild.get(gid);
  if (existingFlight) return existingFlight;

  const flight = (async () => {
    let connection = resolveConnection(gid);
    if (
      allowNativeJoin &&
      (!connection || String(connection.joinConfig?.channelId || "") !== String(voiceChannel.id))
    ) {
      const ensured = await ensureNativeVoiceConnectionForCapture(gid, voiceChannel, client);
      if (!ensured?.ok || !ensured.connection) {
        return { ok: false, reason: ensured?.reason || "no_connection" };
      }
      connection = ensured.connection;
    }
    if (!connection) return { ok: false, reason: "no_connection" };

    const existing = captureByGuild.get(gid);
    if (existing && String(existing.voiceChannelId) === String(voiceChannel.id) && isVoiceCaptureConnectionLive(gid)) {
      existing.connection = connection;
      await ensureCaptureReceive(voiceChannel.guild, existing);
      seedCaptureMembers(existing, voiceChannel, { force: false });
      if (!existing.padTimer) startCapturePadTicker(existing);
      if (allowNativeJoin && client) {
        try {
          const { ensureAlwaysOnForGuild } = require("../../../shared/music/services/musicAlwaysOn") as typeof import("../../../shared/music/services/musicAlwaysOn");
          void ensureAlwaysOnForGuild(client, gid, { force: true }).catch(() => {});
        } catch (_) {}
      }
      return { ok: true, reused: true };
    }
    if (existing) await stopVoiceContinuousCapture(gid, client);

    const capture = {
      guildId: gid,
      voiceChannelId: String(voiceChannel.id),
      voiceChannelName: String(voiceChannel.name || "Vocale"),
      connection,
      client,
      botUserId: String(botUserId || client?.user?.id || ""),
      users: new Map(),
      masterRing: new PcmRingBuffer(CAPTURE_MAX_SEC),
      startedAt: Date.now(),
      restoreBotDeaf: false,
      onSpeakingStart: null,
      padTimer: null,
      holdNativeForListen: Boolean(allowNativeJoin),
    };

    // Undeafen PRIMA di subscribe: da deaf Discord non manda l'audio degli altri.
    await ensureCaptureReceive(voiceChannel.guild, capture);
    /* Lascia propagare selfDeaf=false al voice server prima del seed. */
    await new Promise((r?) => setTimeout(r, 350));

    capture.onSpeakingStart = (userId?) => {
      const uid = String(userId || "").trim();
      if (!uid) return;
      const row = capture.users.get(uid);
      if (row) row.spokeAt = Date.now();
      /* clipAllVoices3: force solo se zombie / mai audio — altrimenti lascia la sub viva */
      subscribeCaptureUser(capture, uid, { force: needsForceResubscribe(row) });
    };

    connection.receiver.speaking.on("start", capture.onSpeakingStart);
    seedCaptureMembers(capture, voiceChannel, { force: true });
    startCapturePadTicker(capture);
    captureByGuild.set(gid, capture);

    /* Secondo seed dopo Ready/undeafen stabile */
    setTimeout(() => {
      const live = captureByGuild.get(gid);
      if (!live || live !== capture) return;
      try {
        const ch =
          voiceChannel.guild?.channels?.cache?.get(capture.voiceChannelId) || voiceChannel;
        seedCaptureMembers(live, ch, { force: false });
      } catch {
      }
    }, 1200).unref?.();

    /* Con join nativo (chill+automod): attacca subito la radio 24/7 sullo stesso socket. */
    if (allowNativeJoin && client) {
      try {
        const { ensureAlwaysOnForGuild } = require("../../../shared/music/services/musicAlwaysOn") as typeof import("../../../shared/music/services/musicAlwaysOn");
        void ensureAlwaysOnForGuild(client, gid, { force: true }).catch(() => {});
      } catch (_) {}
    }

    return { ok: true };
  })();

  captureStartInFlightByGuild.set(gid, flight);
  try {
    return await flight;
  } finally {
    if (captureStartInFlightByGuild.get(gid) === flight) captureStartInFlightByGuild.delete(gid);
  }
}

async function stopVoiceContinuousCapture(guildId?, client?) {
  const gid = String(guildId || "").trim();
  const capture = captureByGuild.get(gid);
  if (!capture) return false;

  stopCaptureSubscriptions(capture);
  try {
    const { stopNativeAlwaysOnRadio } = require("../../../shared/music/services/nativeAlwaysOnRadio") as typeof import("../../../shared/music/services/nativeAlwaysOnRadio");
    stopNativeAlwaysOnRadio(gid);
  } catch (_) {}
  const guild = client?.guilds?.cache?.get(gid) || capture.client?.guilds?.cache?.get(gid);
  if (guild) await restoreCaptureReceive(guild, capture);
  captureByGuild.delete(gid);
  return true;
}

function syncCaptureVoiceChannelMember(guildId?, member?) {
  const capture = captureByGuild.get(String(guildId || "").trim());
  if (!capture || !member || member.user?.bot) return;
  if (String(member.voice?.channelId || "") !== capture.voiceChannelId) return;
  const existing = capture.users.get(String(member.id));
  subscribeCaptureUser(capture, member.id, { force: needsForceResubscribe(existing) });
}

function getVoiceCaptureInfo(guildId?) {
  const capture = captureByGuild.get(String(guildId || "").trim());
  if (!capture) return null;
  try {
    capture.masterRing?.padSilenceToNow();
  } catch {
  }
  const rings = [...capture.users.values()].map((row?) => row.ring).filter(Boolean);
  for (const ring of rings) {
    try {
      ring.padSilenceToNow();
    } catch {
    }
  }
  const userSec = rings.length ? Math.max(...rings.map((ring?) => ring.bufferedSeconds())) : 0;
  const masterSec = capture.masterRing ? capture.masterRing.bufferedSeconds() : 0;
  const bufferedSec = Math.max(userSec, masterSec);
  return {
    active: true,
    voiceChannelId: capture.voiceChannelId,
    voiceChannelName: capture.voiceChannelName,
    bufferedSec,
    startedAt: capture.startedAt,
    users: capture.users.size,
  };
}

function extractVoiceCaptureClip(guildId?, seconds?) {
  const capture = captureByGuild.get(String(guildId || "").trim());
  if (!capture) return { ok: false, reason: "not_capturing" };

  try {
    capture.masterRing?.padSilenceToNow();
  } catch {
  }
  const rings = [...capture.users.values()].map((row?) => row.ring).filter(Boolean);
  for (const ring of rings) {
    try {
      ring.padSilenceToNow();
    } catch {
    }
  }

  const userSec = rings.length ? Math.max(...rings.map((ring?) => ring.bufferedSeconds())) : 0;
  const masterSec = capture.masterRing ? capture.masterRing.bufferedSeconds() : 0;
  const availableSec = Math.max(userSec, masterSec);
  if (availableSec < 1) return { ok: false, reason: "empty", availableSec: 0 };

  const durationSec = Math.max(1, Math.min(CAPTURE_MAX_SEC, availableSec, Math.floor(Number(seconds) || 1)));

  /* clipAllVoices3: mix SEMPRE dai ring per-utente (silence-pad + allineamento).
   * Include anche track “soft” (voce bassa) — non solo picchi fortissimi. */
  if (rings.length) {
    const rawBuffers = rings.map((ring?) => ring.readLast(durationSec)).filter((buf?) => buf?.length);
    const pcmBuffers = rawBuffers.filter((buf?) => pcmBufferHasAudio(buf, 8));
    const tracks = pcmBuffers.length ? pcmBuffers : rawBuffers.filter((buf?) => pcmBufferHasAudio(buf, 1));
    if (tracks.length >= 1) {
      const pcm =
        tracks.length === 1
          ? peakNormalizePcm(Buffer.from(tracks[0]))
          : mixPcmBuffers(tracks);
      if (pcm.length && pcmBufferHasAudio(pcm, 1)) {
        return {
          ok: true,
          pcm,
          durationSec,
          voiceChannelName: capture.voiceChannelName,
          availableSec,
          source: tracks.length > 1 ? "users_mix" : "users_one",
          tracks: tracks.length,
        };
      }
    }
  }

  if (capture.masterRing && masterSec >= 1) {
    const masterPcm = capture.masterRing.readLast(durationSec);
    if (masterPcm.length && pcmBufferHasAudio(masterPcm)) {
      return {
        ok: true,
        pcm: peakNormalizePcm(masterPcm),
        durationSec,
        voiceChannelName: capture.voiceChannelName,
        availableSec,
        source: "master",
        tracks: 1,
      };
    }
  }

  if (!rings.length) return { ok: false, reason: "empty", availableSec: 0 };
  return { ok: false, reason: "silent", availableSec };
}

function isVoiceCaptureActive(guildId?) {
  return captureByGuild.has(String(guildId || "").trim());
}

function listVoiceCaptureUserStates(guildId?) {
  const capture = captureByGuild.get(String(guildId || "").trim());
  if (!capture) return null;
  const users = [];
  for (const [userId, row] of capture.users.entries()) {
    users.push({
      userId: String(userId),
      lastAudioAt: Number(row?.lastAudioAt || 0),
      spokeAt: Number(row?.spokeAt || 0),
      bufferedSec: Number(row?.ring?.bufferedSeconds?.() || 0),
    });
  }
  return {
    voiceChannelId: String(capture.voiceChannelId || ""),
    users,
  };
}

function trimPcmToSpeech(pcm?, threshold = 70, padMs = 80) {
  if (!pcm?.length || pcm.length < 4) return pcm;
  let first = -1;
  let last = -1;
  for (let i = 0; i + 1 < pcm.length; i += 2) {
    if (Math.abs(pcm.readInt16LE(i)) > threshold) {
      if (first < 0) first = i;
      last = i;
    }
  }
  if (first < 0 || last < first) return pcm;
  const padBytes = Math.floor((PCM_SAMPLE_RATE * padMs) / 1000) * 2;
  const start = Math.max(0, first - padBytes);
  const end = Math.min(pcm.length, last + 2 + padBytes);
  const sliced = pcm.subarray(start - (start % 2), end - (end % 2));
  return sliced.length >= 4 ? sliced : pcm;
}

function extractVoiceCaptureUserClip(guildId?, userId?, seconds?, options: Record<string, any> = {}) {
  const capture = captureByGuild.get(String(guildId || "").trim());
  if (!capture) return { ok: false, reason: "not_capturing" };
  const uid = String(userId || "").trim();
  if (!uid) return { ok: false, reason: "no_user" };
  const row = capture.users.get(uid);
  if (!row?.ring) return { ok: false, reason: "no_user" };

  try {
    row.ring.padSilenceToNow();
  } catch {
  }

  const minSec = Math.max(0.25, Number(options.minSec) || 0.3);
  const availableSec =
    typeof row.ring.bufferedSecondsExact === "function"
      ? row.ring.bufferedSecondsExact()
      : row.ring.bufferedSeconds();
  if (availableSec < minSec) {
    return {
      ok: false,
      reason: "empty",
      availableSec,
      lastAudioAt: Number(row.lastAudioAt || 0),
      spokeAt: Number(row.spokeAt || 0),
      voiceChannelId: String(capture.voiceChannelId || ""),
    };
  }

  const wantSec = Math.max(minSec, Number(seconds) || minSec);
  const durationSec = Math.min(CAPTURE_MAX_SEC, availableSec, wantSec);
  const raw = row.ring.readLast(durationSec);
  if (!raw?.length || !pcmBufferHasAudio(raw, 6)) {
    return {
      ok: false,
      reason: "silent",
      availableSec,
      lastAudioAt: Number(row.lastAudioAt || 0),
      spokeAt: Number(row.spokeAt || 0),
      voiceChannelId: String(capture.voiceChannelId || ""),
    };
  }

  const trimmed = trimPcmToSpeech(raw, 60, 60);
  const speech = trimmed?.length && pcmBufferHasAudio(trimmed, 6) ? trimmed : raw;

  return {
    ok: true,
    pcm: peakNormalizePcm(Buffer.from(speech)),
    durationSec: speech.length / PCM_BYTES_PER_SEC,
    availableSec,
    lastAudioAt: Number(row.lastAudioAt || 0),
    spokeAt: Number(row.spokeAt || 0),
    voiceChannelId: String(capture.voiceChannelId || ""),
  };
}

export = {
  CAPTURE_MAX_SEC,
  PCM_SAMPLE_RATE,
  PCM_CHANNELS,
  extractVoiceCaptureClip,
  extractVoiceCaptureUserClip,
  listVoiceCaptureUserStates,
  getVoiceCaptureInfo,
  isVoiceCaptureActive,
  isVoiceCaptureConnectionLive,
  isVoiceCaptureHoldActive,
  ensureNativeVoiceConnectionForCapture,
  startVoiceContinuousCapture,
  stopVoiceContinuousCapture,
  syncCaptureVoiceChannelMember,
};

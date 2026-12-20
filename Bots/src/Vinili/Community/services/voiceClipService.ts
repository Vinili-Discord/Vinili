const fs = require("fs") as typeof import("fs");
const path = require("path") as typeof import("path");
const os = require("os") as typeof import("os");
const { spawn } = require("child_process") as typeof import("child_process");
const { AttachmentBuilder } = require("discord.js") as typeof import("discord.js");
const { getVoiceConnection, VoiceConnectionStatus } = require("@discordjs/voice") as typeof import("@discordjs/voice");
const ffmpegStatic = require("ffmpeg-static") as typeof import("ffmpeg-static");
const { resolveBoardPostChannel } = require("../utils/Quote/quotePostChannel") as typeof import("../utils/Quote/quotePostChannel");
const { nextClipCount } = require("../utils/Quote/quoteCounter") as typeof import("../utils/Quote/quoteCounter");
const { accountUsername, guildMemberDisplayAvatarUrlDynamic } = require("../../../shared/discord/guildDiscordIdentity") as typeof import("../../../shared/discord/guildDiscordIdentity");
const { DEFAULT_FOOTER_TEXT } = require("../../../shared/embeds/defaultFooter") as typeof import("../../../shared/embeds/defaultFooter");
const { transcribeClipAudioFile } = require("./voiceClipTranscribe") as typeof import("./voiceClipTranscribe");
const { registerClipBoardPost } = require("./repostService") as typeof import("./repostService");
const { TENANT_EMBED_COLOR } = require("../../../MultiGuild/utils/tenantEmbedBranding") as typeof import("../../../MultiGuild/utils/tenantEmbedBranding");
const {
  CAPTURE_MAX_SEC,
  PCM_CHANNELS,
  PCM_SAMPLE_RATE,
  extractVoiceCaptureClip,
  getVoiceCaptureInfo,
  isVoiceCaptureActive,
} = require("./voiceContinuousCaptureService") as typeof import("./voiceContinuousCaptureService");
const { isTenantClipTranscriptionEnabledSync } = require("../../../MultiGuild/core/tenantGuildSettings") as typeof import("../../../MultiGuild/core/tenantGuildSettings");

const CLIP_MIN_SEC = 1;
const CLIP_DEFAULT_SEC = 30;
/* negli embed scritti come oggetto il colore va come numero: "#826bc2" faceva rifiutare il messaggio da Discord
   (la risposta di +clip restava ferma su "Estrazione in corso…") */
const CLIP_COLOR = parseInt(String(TENANT_EMBED_COLOR).replace("#", ""), 16) || 0x826bc2;
const MIN_MP3_BYTES = 8_192;
const exportingClipByGuild = new Set();

function resolveBotPrefix(client?) {
  return String(client?.config?.prefix || "+").trim() || "+";
}

function resolveClipConfig(client?) {
  const cfg = client?.config?.voiceClip;
  const maxDurationSec = Math.max(CLIP_MIN_SEC, Math.min(CAPTURE_MAX_SEC, Number(cfg?.maxDurationSec) || CAPTURE_MAX_SEC));
  const defaultDurationSec = Math.max(CLIP_MIN_SEC, Math.min(maxDurationSec, Number(cfg?.defaultDurationSec) || CLIP_DEFAULT_SEC));
  return {
    maxDurationSec,
    defaultDurationSec,
    language: String(cfg?.language || "it").trim().toLowerCase().split("-")[0] || "it",
    provider: String(cfg?.provider || "auto").trim().toLowerCase(),
  };
}

function parseClipDurationToken(raw?) {
  const token = String(raw || "").trim().toLowerCase();
  if (!token) return null;
  /* Accetta 30, 30s, 30sec, 30secs, 30 secondi */
  const m = token.match(/^(\d+(?:\.\d+)?)\s*(?:secondi?|secs|sec|s)?$/);
  if (!m) return NaN;
  return Number(m[1]);
}

function parseClipDurationSec(rawArgs?, client?) {
  const cfg = resolveClipConfig(client);
  const prefix = resolveBotPrefix(client);
  const exampleSec = cfg.defaultDurationSec;
  const help = `es. \`${prefix}clip ${exampleSec}\` o \`${prefix}clip ${exampleSec}s\` (min ${CLIP_MIN_SEC}, max ${cfg.maxDurationSec})`;
  const token = String(Array.isArray(rawArgs) ? rawArgs[0] : rawArgs || "").trim();
  if (!token) return { ok: true, seconds: cfg.defaultDurationSec };
  const n = parseClipDurationToken(token);
  if (!Number.isFinite(n) || n == null || n <= 0) {
    return { ok: false, message: `Indica i secondi da estrarre, ${help}.` };
  }
  const seconds = Math.floor(n);
  if (seconds < CLIP_MIN_SEC || seconds > cfg.maxDurationSec) {
    return {
      ok: false,
      message: `Durata clip non valida. Usa un valore tra **${CLIP_MIN_SEC}** e **${cfg.maxDurationSec}** secondi.`,
    };
  }
  return { ok: true, seconds };
}

function rmDirSafe(dir?) {
  if (!dir) return;
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch {
  }
}

function runFfmpeg(args?, timeoutMs = 60_000) {
  return new Promise((resolve?, reject?) => {
    const ffmpeg = ffmpegStatic || "ffmpeg";
    const proc = spawn((ffmpeg as any), args, { stdio: ["ignore", "ignore", "pipe"] });
    let err = "";
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try {
        proc.kill("SIGKILL");
      } catch {
        /* ignore */
      }
      reject(new Error("ffmpeg_timeout"));
    }, Math.max(5_000, Number(timeoutMs) || 60_000));
    proc.stderr?.on("data", (chunk?) => {
      err += String(chunk || "");
    });
    proc.on("error", (e?) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(e);
    });
    proc.on("close", (code?) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (code === 0) ((resolve as any)() as any);
      else reject(new Error(err.trim() || `ffmpeg exit ${code}`));
    });
  });
}

/* clipSpeechClarity1: downmix mono + EQ voce + denoise leggero + loudnorm (niente tanh squash) */
function downmixStereoPcmToMono(pcmStereo?) {
  const frameBytes = PCM_CHANNELS * 2;
  if (!pcmStereo?.length || PCM_CHANNELS < 2) return pcmStereo;
  const frames = Math.floor(pcmStereo.length / frameBytes);
  if (frames <= 0) return Buffer.alloc(0);
  const out = Buffer.alloc(frames * 2);
  for (let i = 0; i < frames; i += 1) {
    const off = i * frameBytes;
    const l = pcmStereo.readInt16LE(off);
    const r = pcmStereo.readInt16LE(off + 2);
    out.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round((l + r) / 2))), i * 2);
  }
  return out;
}

async function pcmBufferToMp3(pcmBuffer?, outPath?) {
  const frameBytes = PCM_CHANNELS * 2;
  let pcm = pcmBuffer;
  if (!pcm?.length || pcm.length < frameBytes) throw new Error("silent");
  const remainder = pcm.length % frameBytes;
  if (remainder) pcm = pcm.subarray(0, pcm.length - remainder);
  pcm = downmixStereoPcmToMono(pcm);
  if (!pcm?.length || pcm.length < 2) throw new Error("silent");

  const tmpDir = path.dirname(outPath);
  const pcmPath = path.join(tmpDir, "slice.pcm");
  fs.writeFileSync(pcmPath, pcm);
  /* Filtri leggeri: EQ voce + loudnorm. Niente afftdn/compressor aggressivi (mangiavano le consonanti). */
  const speechAf = [
    "highpass=f=80",
    "lowpass=f=8000",
    "loudnorm=I=-16:TP=-1.5:LRA=11",
  ].join(",");
  await runFfmpeg([
    "-y",
    "-f",
    "s16le",
    "-ar",
    String(PCM_SAMPLE_RATE),
    "-ac",
    "1",
    "-i",
    pcmPath,
    "-af",
    speechAf,
    "-ac",
    "1",
    "-ar",
    "48000",
    "-c:a",
    "libmp3lame",
    "-b:a",
    "256k",
    "-q:a",
    "2",
    outPath,
  ]);
  const size = fs.statSync(outPath).size;
  if (!Number.isFinite(size) || size < MIN_MP3_BYTES) throw new Error("silent");
}

function resolveBotVoiceChannelId(guild?, client?) {
  const guildId = String(guild?.id || "");
  if (!guildId) return null;
  const conn = getVoiceConnection(guildId);
  if (conn && conn.state?.status !== VoiceConnectionStatus.Destroyed) {
    const connChannelId = String(conn.joinConfig?.channelId || "").trim();
    if (connChannelId) return connChannelId;
  }
  const musicConn = client?.shoukaku?.connections?.get(guildId);
  const musicChannelId = String(musicConn?.channelId || "").trim();
  if (musicChannelId) return musicChannelId;
  return String(guild?.members?.me?.voice?.channelId || "").trim() || null;
}

function isGuildClipRecording(guildId?) {
  return exportingClipByGuild.has(String(guildId || "").trim());
}

function validateClipExportAccess(guild?, memberVoiceChannel?, client?) {
  const guildId = String(guild?.id || "");
  const prefix = resolveBotPrefix(client);
  if (!guildId) return { ok: false, message: "Server non valido." };
  if (exportingClipByGuild.has(guildId)) {
    return { ok: false, message: "C'è già un clip in elaborazione in questo server." };
  }
  if (!memberVoiceChannel?.isVoiceBased?.()) {
    return { ok: false, message: "Devi essere in un canale vocale." };
  }
  const botChannelId = resolveBotVoiceChannelId(guild, client);
  if (!botChannelId) {
    return {
      ok: false,
      message: `Il bot non è in vocale. Usa \`${prefix}join\` o avvia la musica, poi \`${prefix}clip\`.`,
    };
  }
  if (botChannelId !== String(memberVoiceChannel.id)) {
    return {
      ok: false,
      message: "Devi essere nello stesso vocale del bot per estrarre un clip.",
    };
  }
  if (!isVoiceCaptureActive(guildId)) {
    return {
      ok: false,
      message: `Registrazione vocale non attiva. Fai entrare il bot in vocale con \`${prefix}join\` o musica.`,
    };
  }
  const capture = getVoiceCaptureInfo(guildId);
  if (!capture?.bufferedSec) {
    return {
      ok: false,
      message: "Non c'è ancora audio nel buffer. Parla in vocale e riprova tra qualche secondo.",
    };
  }
  return { ok: true, capture };
}

function escapeItalicMarkdown(text?) {
  return String(text || "").replace(/\*/g, "\\*").replace(/_/g, "\\_");
}

function formatClipTranscription(text?) {
  const raw = String(text || "").trim();
  if (!raw) return "_Nessun testo riconosciuto nel clip._";
  const clipped = raw.length > 3600 ? `${raw.slice(0, 3599)}…` : raw;
  return `*${escapeItalicMarkdown(clipped)}*`;
}

function buildClipBoardEmbed({ requester, requesterId, voiceChannelName, durationSec, transcription, totalPosts, prefix, guildId = "" }: Record<string, any>) {
  const profileName = accountUsername(requester) || "Utente";
  const iconURL = guildMemberDisplayAvatarUrlDynamic(requester, { size: 128 }) || undefined;
  const safePrefix = String(prefix || "+").trim() || "+";
  const uid = String(requesterId || requester?.id || requester?.user?.id || "").trim();
  const { tagBoardEmbed } = require("../utils/boardDrafts") as typeof import("../utils/boardDrafts");
  /* testi della dashboard (Bacheca › Clip); i predefiniti sono quelli di sempre */
  const clipVars = {
    prefix: safePrefix,
    count: String(totalPosts ?? 0),
    reposter: uid ? `<@${uid}>` : "",
    author: uid ? `<@${uid}>` : "",
    body: formatClipTranscription(transcription),
    text: String(transcription || "").trim(),
    channel: String(voiceChannelName || ""),
    duration: String(durationSec ?? ""),
  };
  let title = "🎙️ Clip vocale";
  let description = [`Ultimi **${durationSec}s** da **${voiceChannelName}**`, "", "**Trascrizione**", formatClipTranscription(transcription)].join("\n");
  let footerHint = `† · ৎ ${safePrefix}clip · Post #${totalPosts}`;
  let fieldName = "Clip di";
  try {
    const { getBoardKindPresentationSync, fillBoardTemplate } = require("../utils/boardsPresentation") as typeof import("../utils/boardsPresentation");
    const pr = getBoardKindPresentationSync(guildId || requester?.guild?.id, "clip");
    title = fillBoardTemplate(pr.embedTitle, clipVars) || title;
    description = fillBoardTemplate(pr.embedDescription, clipVars) || description;
    footerHint = fillBoardTemplate(pr.embedFooter, clipVars) || footerHint;
    fieldName = String(pr.fieldAuthor || fieldName);
  } catch {
    /* testi di sempre */
  }
  return tagBoardEmbed({
    color: CLIP_COLOR,
    author: { name: profileName, icon_url: iconURL },
    title: String(title).slice(0, 256),
    description: String(description).slice(0, 4096),
    fields: uid ? [{ name: fieldName.slice(0, 256), value: `<@${uid}>`, inline: true }] : [],
    footer: {
      text: `${footerHint} · ${DEFAULT_FOOTER_TEXT}`.slice(0, 2048),
    },
    timestamp: new Date().toISOString(),
  }, {
    guildId: String(guildId || requester?.guild?.id || ""),
    kind: "clip",
    slot: "post",
    vars: { ...clipVars, username: String(profileName || ""), avatar: String(iconURL || "") },
  });
}

function buildClipAckEmbed({ requesterId, boardUrl, voiceChannelName, durationSec, prefix, guildId, count = null }) {
  const linkLine = boardUrl ? `[Apri la clip](${boardUrl})` : "Clip pubblicata.";
  const safePrefix = String(prefix || "+").trim() || "+";
  const countStr = count == null || count === "" ? "" : String(count);
  let description = [
    `🎙️ <@${requesterId}> ha pubblicato un clip vocale da **${voiceChannelName}** (${durationSec}s).`,
    linkLine,
  ].join("\n");
  let footer = `✧ * . ˊ ${safePrefix}clip`;
  let clipPhrase = `ha pubblicato un clip vocale da **${voiceChannelName}** (${durationSec}s).`;
  try {
    const {
      getBoardKindPresentationSync,
      fillBoardTemplate,
    } = require("../utils/boardsPresentation") as typeof import("../utils/boardsPresentation");
    const pr = getBoardKindPresentationSync(guildId, "clip");
    const { pickRepostAckPhrase } = require("../utils/repostAckPhrases") as typeof import("../utils/repostAckPhrases");
    clipPhrase = fillBoardTemplate(pickRepostAckPhrase(guildId, "clip"), {
      channel: String(voiceChannelName || ""),
      duration: String(durationSec ?? ""),
    });
    const vars = {
      prefix: safePrefix,
      reposter: `<@${requesterId}>`,
      phrase: clipPhrase,
      link: linkLine,
      channel: String(voiceChannelName || ""),
      duration: String(durationSec ?? ""),
      count: countStr,
    };
    description = fillBoardTemplate(pr.ackDescription, vars) || description;
    footer = fillBoardTemplate(pr.ackFooter, vars) || footer;
  } catch {
    /* fallback live */
  }
  if (countStr && footer.includes("{count}")) footer = footer.split("{count}").join(countStr);
  const { tagBoardEmbed } = require("../utils/boardDrafts") as typeof import("../utils/boardDrafts");
  return tagBoardEmbed(
    {
      color: CLIP_COLOR,
      description: String(description).slice(0, 4096),
      footer: { text: String(footer).slice(0, 2048) },
      timestamp: new Date().toISOString(),
    },
    {
      guildId,
      kind: "clip",
      slot: "reply",
      vars: {
        prefix: safePrefix,
        reposter: `<@${requesterId}>`,
        phrase: clipPhrase,
        link: linkLine,
        channel: String(voiceChannelName || ""),
        duration: String(durationSec ?? ""),
        url: String(boardUrl || ""),
        count: countStr,
      },
    },
  );
}

function messageJumpUrl(guildId?, channelId?, messageId?) {
  const g = String(guildId || "").trim();
  const c = String(channelId || "").trim();
  const m = String(messageId || "").trim();
  if (!g || !c || !m) return "";
  return `https://discord.com/channels/${g}/${c}/${m}`;
}

async function exportClipFromCommand(ctx?) {
  const { guild, requester, voiceChannel, commandChannel, client, seconds } = ctx;
  const guildId = String(guild.id);
  const requesterId = String(requester?.id || requester?.user?.id || "");
  const access = validateClipExportAccess(guild, voiceChannel, client);
  if (!access.ok) return { ok: false, message: access.message };

  const extracted = extractVoiceCaptureClip(guildId, seconds);
  if (!extracted.ok) {
    if (extracted.reason === "silent") {
      return {
        ok: false,
        message:
          "Nessun audio utile negli ultimi secondi richiesti. Dopo un riavvio il buffer riparte da zero: parla un momento in vocale e riprova.",
      };
    }
    if (extracted.reason === "not_capturing") {
      return {
        ok: false,
        message:
          "Il bot non sta ancora registrando questo vocale (spesso dopo un riavvio). Resta in call qualche secondo e riprova.",
      };
    }
    if (extracted.reason === "empty") {
      const avail = Math.floor(Number(extracted.availableSec) || 0);
      return {
        ok: false,
        message: avail > 0
          ? `Buffer audio ancora troppo corto (${avail}s). Parla un momento e riprova.`
          : "Buffer audio vuoto (dopo un riavvio riparte da zero). Parla un momento in vocale e riprova.",
      };
    }
    return { ok: false, message: "Impossibile estrarre il clip dal buffer vocale." };
  }

  const tmpDir = path.join(os.tmpdir(), "vc-clip-export", `${guildId}-${Date.now()}`);
  fs.mkdirSync(tmpDir, { recursive: true });
  exportingClipByGuild.add(guildId);

  try {
    const mp3Path = path.join(tmpDir, "clip.mp3");
    await pcmBufferToMp3(extracted.pcm, mp3Path);

    const cfg = resolveClipConfig(client);
    let transcription = "";
    if (isTenantClipTranscriptionEnabledSync(guildId)) {
      /* Non bloccare la clip se STT è lento/appeso: pubblichiamo senza testo. */
      const sttBudgetMs = Math.max(8_000, Number(process.env.VC_CLIP_STT_BUDGET_MS) || 25_000);
      try {
        const transcribed = await Promise.race([
          transcribeClipAudioFile(mp3Path, {
            language: cfg.language,
            provider: cfg.provider,
            groqMaxWaitMs: Math.min(8_000, sttBudgetMs),
          }),
          new Promise<{ ok: false; text: string; reason: string }>((resolve) => {
            setTimeout(() => resolve({ ok: false, text: "", reason: "stt_budget" }), sttBudgetMs);
          }),
        ]);
        transcription = transcribed.ok ? transcribed.text : "";
        if (!transcribed.ok && transcribed.reason === "stt_budget") {
          global.logger?.warn?.("[clip] STT saltata: budget tempo esaurito");
        }
      } catch (err: any) {
        global.logger?.warn?.("[clip] STT:", err?.message || err);
      }
    }

    /* bachecaSite1: sul server principale la clip va sulla Bacheca del sito, non nel canale */
    const bachecaSite = require("../../site/bacheca/bachecaSite") as typeof import("../../site/bacheca/bachecaSite");
    if (bachecaSite.isBachecaSiteGuild(guildId)) {
      let siteTotal;
      try {
        siteTotal = await nextClipCount(guildId);
      } catch (err) {
        global.logger?.warn?.("[clip] counter failed:", err?.message || err);
        return { ok: false, message: "Contatore clip non disponibile. Riprova tra poco." };
      }
      const { registerBachecaClip } = require("../../site/bacheca/bachecaClip") as typeof import("../../site/bacheca/bachecaClip");
      const saved = await registerBachecaClip({ guildId, requester, requesterId, mp3Path, transcription, totalPosts: siteTotal });
      if (!saved.ok) return { ok: false, message: "Non riesco a salvare la clip in Bacheca. Riprova tra poco." };
      const {
        resolveCommandPrefixForGuild: prefixFor,
      } = require("../../../MultiGuild/core/tenantGuildSettings") as typeof import("../../../MultiGuild/core/tenantGuildSettings");
      const ackEmbed = buildClipAckEmbed({
        requesterId,
        boardUrl: saved.boardUrl,
        voiceChannelName: extracted.voiceChannelName || voiceChannel.name,
        durationSec: extracted.durationSec,
        prefix: prefixFor(guildId, client),
        guildId,
        count: siteTotal,
      });
      return { ok: true, ackEmbed, boardUrl: saved.boardUrl, durationSec: extracted.durationSec };
    }

    const quoteChannel = await resolveBoardPostChannel(guild, "clip");
    const postChannel = quoteChannel || commandChannel;
    if (!postChannel?.isTextBased?.()) {
      return { ok: false, message: "Impossibile pubblicare la clip." };
    }

    let totalPosts;
    try {
      totalPosts = await nextClipCount(guildId);
    } catch (err) {
      global.logger?.warn?.("[clip] counter failed:", err?.message || err);
      return { ok: false, message: "Contatore clip non disponibile. Riprova tra poco." };
    }

    const {
      resolveCommandPrefixForGuild,
    } = require("../../../MultiGuild/core/tenantGuildSettings") as typeof import("../../../MultiGuild/core/tenantGuildSettings");
    const prefix = resolveCommandPrefixForGuild(guildId, client);
    const voiceChannelName = extracted.voiceChannelName || voiceChannel.name;
    const boardEmbed = buildClipBoardEmbed({
      requester,
      requesterId,
      voiceChannelName,
      durationSec: extracted.durationSec,
      transcription,
      totalPosts,
      prefix,
      guildId,
    });

    let boardMsg = null;
    const registered = await registerClipBoardPost({
      guild,
      guildId,
      requesterId,
      requester,
      postChannel,
      boardEmbed,
      mp3Path,
      transcription,
      totalPosts,
    }).catch((err?) => {
      global.logger?.warn?.("[clip] repost register:", err?.message || err);
      return null;
    });
    if (registered?.ok && registered.boardMessage) {
      boardMsg = registered.boardMessage;
    } else {
            const attachment = new AttachmentBuilder(mp3Path, { name: "clip.mp3" });
      const { withBoardDraft } = require("../utils/boardDrafts") as typeof import("../utils/boardDrafts");
      boardMsg = await postChannel
        .send(
          withBoardDraft({
            files: [attachment],
            embeds: [boardEmbed],
            allowedMentions: { users: [requesterId] },
          }),
        )
        .catch(() => null);
    }

    const boardUrl = messageJumpUrl(guildId, postChannel.id, boardMsg?.id);
    const ackEmbed = buildClipAckEmbed({
      requesterId,
      boardUrl,
      voiceChannelName,
      durationSec: extracted.durationSec,
      prefix,
      guildId,
      count: totalPosts,
    });

    return { ok: true, ackEmbed, boardUrl, durationSec: extracted.durationSec };
  } catch (err) {
    global.logger?.warn?.("[clip] export:", err?.message || err);
    const msg = String(err?.message || err || "") === "silent"
      ? "Nessun audio utile negli ultimi secondi richiesti."
      : "Esportazione clip fallita. Riprova tra qualche secondo.";
    return { ok: false, message: msg };
  } finally {
    exportingClipByGuild.delete(guildId);
    rmDirSafe(tmpDir);
  }
}

export = {
  CAPTURE_MAX_SEC,
  CLIP_MIN_SEC,
  CLIP_DEFAULT_SEC,
  buildClipAckEmbed,
  buildClipBoardEmbed,
  exportClipFromCommand,
  isGuildClipRecording,
  parseClipDurationSec,
  pcmBufferToMp3,
  resolveClipConfig,
  validateClipExportAccess,
};
const { EmbedBuilder } = require("discord.js") as typeof import("discord.js");
const { safeMessageReply } = require("../../../../shared/discord/replyRuntime") as typeof import("../../../../shared/discord/replyRuntime");
const { E } = require("../../../../shared/emojis/emojiCatalog") as typeof import("../../../../shared/emojis/emojiCatalog");
const {
  exportClipFromCommand,
  parseClipDurationSec,
} = require("../../../Community/services/voiceClipService") as typeof import("../../../Community/services/voiceClipService");
const { EPHEMERAL_TTL_SHORT_MS, scheduleMessageDeletion } = require("../../../../shared/utils/ephemeralMessageTtl") as typeof import("../../../../shared/utils/ephemeralMessageTtl");
const { TENANT_EMBED_COLOR } = require("../../../../MultiGuild/utils/tenantEmbedBranding") as typeof import("../../../../MultiGuild/utils/tenantEmbedBranding");
const { isTenantBoardFeatureEnabledSync } = require("../../../../MultiGuild/core/tenantGuildSettings") as typeof import("../../../../MultiGuild/core/tenantGuildSettings");

const CLIP_DISABLED_MESSAGE = "Le clip sono disattivate su questo server.";

async function replacePending(pending?, message?, payload?, { ephemeralFail = false } = {}) {
  if (pending?.editable) {
    try {
      await pending.edit(payload);
      if (ephemeralFail) scheduleMessageDeletion(pending, EPHEMERAL_TTL_SHORT_MS);
      return pending;
    } catch (err: any) {
      global.logger?.warn?.("[clip] pending.edit fallito:", err?.message || err);
    }
  }
  const sent = await safeMessageReply(message, payload);
  if (ephemeralFail && sent) scheduleMessageDeletion(sent, EPHEMERAL_TTL_SHORT_MS);
  if (pending?.deletable) await pending.delete().catch(() => null);
  return sent;
}

export = {
  name: "clip",
  allowEmptyArgs: true,
  async execute(message?, args?) {
    if (!message?.guild) {
      return safeMessageReply(message, {
        embeds: [
          new EmbedBuilder()
            .setColor("Red")
            .setDescription(`${E.vegax} Questo comando funziona solo in un server.`),
        ],
        allowedMentions: { repliedUser: false },
      });
    }

    if (!isTenantBoardFeatureEnabledSync(message.guild.id, "clip")) {
      return safeMessageReply(message, {
        embeds: [
          new EmbedBuilder()
            .setColor("Red")
            .setDescription(`${E.vegax} ${CLIP_DISABLED_MESSAGE}`),
        ],
        allowedMentions: { repliedUser: false },
      });
    }

    const voiceChannel = message.member?.voice?.channel;
    if (!voiceChannel) {
      const warn = await safeMessageReply(message, {
        embeds: [
          new EmbedBuilder()
            .setColor("#ED4245")
            .setDescription(`${E.vegax} Devi essere in un canale vocale.`),
        ],
        allowedMentions: { repliedUser: false },
      });
      if (warn) scheduleMessageDeletion(warn, EPHEMERAL_TTL_SHORT_MS);
      return;
    }

    const parsed = parseClipDurationSec(args, message.client);
    if (!parsed.ok) {
      const fail = await safeMessageReply(message, {
        embeds: [
          new EmbedBuilder()
            .setColor("#ED4245")
            .setDescription(`${E.vegax} ${parsed.message}`),
        ],
        allowedMentions: { repliedUser: false },
      });
      if (fail) scheduleMessageDeletion(fail, EPHEMERAL_TTL_SHORT_MS);
      return;
    }

    const pending = await safeMessageReply(message, {
      embeds: [
        new EmbedBuilder()
          .setColor(TENANT_EMBED_COLOR)
          .setDescription(`🎙️ Estrazione ultimi **${parsed.seconds}s** in corso…`),
      ],
      allowedMentions: { repliedUser: false },
    });

    let result: any = null;
    try {
      result = await exportClipFromCommand({
        guild: message.guild,
        requester: message.member || message.author,
        voiceChannel,
        commandChannel: message.channel,
        client: message.client,
        seconds: parsed.seconds,
      });
    } catch (err: any) {
      global.logger?.warn?.("[clip] export throw:", err?.message || err);
      result = { ok: false, message: "Esportazione clip fallita. Riprova tra qualche secondo." };
    }

    if (!result?.ok) {
      const failEmbed = new EmbedBuilder()
        .setColor("#ED4245")
        .setDescription(`${E.vegax} ${result?.message || "Clip non riuscita."}`);
      await replacePending(
        pending,
        message,
        { embeds: [failEmbed], components: [], allowedMentions: { repliedUser: false } },
        { ephemeralFail: true },
      );
      return;
    }

    const { withBoardDraft } = require("../../utils/boardDrafts") as typeof import("../../utils/boardDrafts");
    const ackPayload = withBoardDraft(
      { embeds: [result.ackEmbed as any], components: [], allowedMentions: { users: [message.author.id] } },
      { edit: true },
    );

    const edited = await replacePending(pending, message, ackPayload);
    if (edited) return;

    /* Ultimo tentativo: ack semplice senza draft (se Discord rifiuta V2/edit) */
    try {
      const plain = EmbedBuilder.from(result.ackEmbed as any);
      await replacePending(pending, message, {
        embeds: [plain],
        components: [],
        allowedMentions: { users: [message.author.id] },
      });
    } catch (err: any) {
      global.logger?.warn?.("[clip] ack fallback:", err?.message || err);
    }
  },
};

const {
  ContextMenuCommandBuilder,
  ApplicationCommandType,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  ActionRowBuilder,
  MessageFlags,
} = require("discord.js") as typeof import("discord.js");
const { E } = require("../../../../shared/emojis/emojiCatalog") as typeof import("../../../../shared/emojis/emojiCatalog");
const {
  supportedTraduciLangHint,
} = require("../../utils/traduciLang") as typeof import("../../utils/traduciLang");

const EPHEMERAL = MessageFlags.Ephemeral;
const IN_LANG = "traduci_lang";

function extractMessageText(message?) {
  const content = String(message?.content || "").trim();
  if (content) return content;
  const embeds = Array.isArray(message?.embeds) ? message.embeds : [];
  for (const emb of embeds) {
    const parts = [emb?.description, emb?.title, emb?.footer?.text]
      .map((x) => String(x || "").trim())
      .filter(Boolean);
    if (parts.length) return parts.join("\n");
  }
  return "";
}

function buildTraduciModal(interaction?, message?) {
  const modal = new ModalBuilder()
    .setCustomId(`traduci_m:${interaction.user.id}:${message.channelId}:${message.id}`)
    .setTitle("Traduci messaggio");
  modal.addComponents(
    new ActionRowBuilder().addComponents(
      new TextInputBuilder()
        .setCustomId(IN_LANG)
        .setLabel("Lingua di destinazione")
        .setStyle(TextInputStyle.Short)
        .setPlaceholder(supportedTraduciLangHint())
        .setRequired(true)
        .setMinLength(2)
        .setMaxLength(32),
    ),
  );
  return modal;
}

export = {
  expectsModal: true,
  category: "Utility",
  data: new ContextMenuCommandBuilder().setName("Traduci").setType(ApplicationCommandType.Message),

  async execute(interaction?) {
    if (!interaction.guild) {
      await interaction.reply({
        content: `${E.VC_Cross} Disponibile solo nel server.`,
        flags: EPHEMERAL,
      });
      return;
    }
    const message = interaction.targetMessage;
    if (!message) {
      await interaction.reply({
        content: `${E.VC_Cross} Messaggio non trovato.`,
        flags: EPHEMERAL,
      });
      return;
    }
    const text = extractMessageText(message);
    if (!text) {
      await interaction.reply({
        content: `${E.VC_Cross} Questo messaggio non ha testo da tradurre.`,
        flags: EPHEMERAL,
      });
      return;
    }
    try {
      await interaction.showModal(buildTraduciModal(interaction, message));
    } catch (err) {
      const code = err?.code ?? err?.rawError?.code;
      if (code === 10062 || code === 40060) return;
      throw err;
    }
  },
};

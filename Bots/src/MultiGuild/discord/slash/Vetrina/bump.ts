/**
 * /bump — riporta in cima alla Vetrina di Vinili la scheda del server dove lo usi.
 * Come Disboard: una volta ogni 2 ore per server, lo può fare chiunque nel server. Risposta visibile a tutti.
 */
const { SlashCommandBuilder, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags } = require("discord.js") as typeof import("discord.js");

const SITE = "https://www.vinili.xyz";
const VETRINA = `${SITE}/vetrina/`;
/** Immagine grande del messaggio quando il server non ha un banner. */
/* ?v= così Discord non tiene in cache il banner brand vecchio (caffè) */
const FALLBACK_IMAGE = "https://cdn.vinili.xyz/images/vetrina-bump-banner-vinili.jpg?v=20261210";
const COLOR = 0xe255ff;
const COLOR_WAIT = 0xe255ff;

function isHttp(u?: string) {
  return /^https:\/\//i.test(String(u || ""));
}

function linkRow(buttons: { label: string; url: string; emoji?: string }[]) {
  const row = new ActionRowBuilder() as any;
  for (const b of buttons) {
    const btn = new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel(b.label).setURL(b.url);
    if (b.emoji) btn.setEmoji(b.emoji);
    row.addComponents(btn);
  }
  return row;
}

export = {
  category: "Utility",
  /* il bump si vede da tutti, come quello di Disboard */
  alwaysPublicReply: true,
  publicReply: true,
  helpDescription: "Riporta in cima alla Vetrina di Vinili la scheda di questo server.",
  data: new SlashCommandBuilder()
    .setName("bump")
    .setDescription("Riporta in cima alla Vetrina di Vinili la scheda di questo server")
    .setDMPermission(false),

  async execute(interaction?, client?) {
    const guild = interaction.guild;
    if (!guild) return interaction.reply({ content: "Usa /bump dentro un server.", flags: MessageFlags.Ephemeral }).catch(() => null);
    await interaction.deferReply().catch(() => null);
    const c = client || interaction.client;
    let out: any = null;
    try {
      const { bumpGuildListing } = require("../../../../Vinili/site/boards/boardVotes") as typeof import("../../../../Vinili/site/boards/boardVotes");
      out = await bumpGuildListing(c, String(guild.id), {
        id: String(interaction.user.id),
        name: String(interaction.user.globalName || interaction.user.username || ""),
        channelId: String(interaction.channelId || ""),
      });
    } catch (err) {
      global.logger?.warn?.("[/bump] vetrina:", err?.message || err);
      out = { ok: false, message: "Non riesco a fare il bump adesso, riprova tra poco." };
    }

    /* ringraziamento (tab Bump) → messaggio separato nel canale, gestito da onListingBumped */

    const botAvatar = c.user?.displayAvatarURL?.({ size: 128 }) || undefined;
    const listingUrl = out?.slug ? `${SITE}/vetrina/scheda/?slug=${encodeURIComponent(out.slug)}` : VETRINA;
    const next = out?.nextBumpAt ? Math.floor(new Date(out.nextBumpAt).getTime() / 1000) : null;

    if (out?.ok) {
      const name = String(out.name || guild.name);
      const lines = [
        `Grazie <@${interaction.user.id}>: **${name}** è tornato in cima alla [Vetrina](${listingUrl}).`,
        "",
        "**Fatti trovare da chi cerca una nuova community.**",
        "Ogni bump riporta il server tra i primi dell'elenco: più bump, più persone lo scoprono.",
      ];
      if (next) lines.push("", `⏰ Il prossimo bump si può fare <t:${next}:R>.`);
      /* icona/banner live del server Discord se ci sono, così non restano quelli vecchi salvati in scheda */
      const liveIcon =
        typeof guild.iconURL === "function" ? guild.iconURL({ size: 256, extension: "png" }) || guild.iconURL({ size: 256 }) : null;
      const liveBanner =
        typeof guild.bannerURL === "function" ? guild.bannerURL({ size: 1024, extension: "png" }) || guild.bannerURL({ size: 1024 }) : null;
      const banner = isHttp(liveBanner) ? liveBanner : isHttp(out.bannerUrl) ? out.bannerUrl : FALLBACK_IMAGE;
      const thumb = isHttp(liveIcon) ? liveIcon : isHttp(out.iconUrl) ? out.iconUrl : null;
      const embed = new EmbedBuilder()
        .setColor(COLOR)
        .setAuthor({ name: "Vinili · Vetrina", iconURL: botAvatar, url: VETRINA })
        .setTitle("Bump fatto! 🚀")
        .setURL(listingUrl)
        .setDescription(lines.join("\n"))
        .setImage(banner);
      if (thumb) embed.setThumbnail(thumb);
      return interaction
        .editReply({
          embeds: [embed],
          components: [
            linkRow([
              { label: "Apri la scheda", url: listingUrl, emoji: "💿" },
              { label: "Vota il server", url: out?.slug ? `${SITE}/vetrina/vota/?slug=${encodeURIComponent(out.slug)}` : VETRINA, emoji: "⭐" },
            ]),
          ],
        })
        .catch(() => null);
    }

    if (out?.error === "no_listing") {
      const embed = new EmbedBuilder()
        .setColor(COLOR_WAIT)
        .setAuthor({ name: "Vinili · Vetrina", iconURL: botAvatar, url: VETRINA })
        .setTitle("Questo server non è ancora in vetrina")
        .setDescription(
          ["Metti il server nella **Vetrina di Vinili**: una scheda con descrizione, recensioni e voti.", "Quando è approvata, con `/bump` lo riporti in cima ogni 2 ore."].join("\n"),
        )
        .setImage(FALLBACK_IMAGE);
      return interaction.editReply({ embeds: [embed], components: [linkRow([{ label: "Metti il server in vetrina", url: `${SITE}/vetrina/invia/`, emoji: "✨" }])] }).catch(() => null);
    }

    const embed = new EmbedBuilder()
      .setColor(COLOR_WAIT)
      .setAuthor({ name: "Vinili · Vetrina", iconURL: botAvatar, url: VETRINA })
      .setTitle(out?.error === "bump_cooldown" ? "Ancora un attimo ⏳" : "Bump non riuscito")
      .setDescription(
        out?.error === "bump_cooldown" && next
          ? `Il server è già stato bumpato da poco.\nIl prossimo bump si può fare <t:${next}:R> (alle <t:${next}:t>).`
          : String(out?.message || "Bump non riuscito, riprova tra poco."),
      );
    return interaction.editReply({ embeds: [embed], components: [] }).catch(() => null);
  },
};

const IDs = require("../../../../Config/ids") as typeof import("../../../../Config/ids");

const { E } = require("../../../../../shared/emojis/emojiCatalog") as typeof import("../../../../../shared/emojis/emojiCatalog");
const build_guidabloggers = () => {
  const forumId = String(IDs.channels.approvazioneArticoli || IDs.channels.automodExemptExtra || "").trim();
  const bloggersChat = String(IDs.channels.bloggersChat || "").trim();
  return (
    `${E.VC_Blogger} **__GUIDA BLOGGERS__**\n\n` +
    `> ${E.VC_Attention} Pubblica i tuoi articoli nel forum ${forumId ? `<#${forumId}>` : "approvazione articoli"}. Il bot assegna subito il tag **In attesa**; aspetta eventuali correzioni e l'**approvazione** di Admin, Manager o CEO.\n` +
    `${E.VC_DoubleReply} Il **numero minimo** di articoli **approvati** da fare in una settimana è __\`2\`__;\n` +
    `${E.VC_DoubleReply} Contano i post con tag **Approvato**nella settimana del resoconto;\n` +
    `${E.VC_DoubleReply} Sotto quota: **depex**;\n` +
    `${E.VC_Reply} Materiale NSFW o che viola i ToS di Discord è vietato.\n\n` +
    `${E.VC_Exclamation} **Dove lavorare:**\n` +
    (forumId ? `> Forum articoli: <#${forumId}>\n` : "") +
    (bloggersChat ? `> Chat Blogger: <#${bloggersChat}>\n` : "")
  );
};

export = {
  guidabloggers: build_guidabloggers,
};

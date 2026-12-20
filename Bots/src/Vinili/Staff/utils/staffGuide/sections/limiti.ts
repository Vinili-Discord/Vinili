const IDs = require("../../../../Config/ids") as typeof import("../../../../Config/ids");

const { E } = require("../../../../../shared/emojis/emojiCatalog") as typeof import("../../../../../shared/emojis/emojiCatalog");
const build_limiti = () =>
  `${E.VC_Info} I **\`limiti settimanali\`** sono dei **messaggi** e delle **ore vocali** che entro una __settimana__ si devono __raggiungere__.\n` +
  `> ${E.VC_Attention} **Superare** i limiti di __poco__ potrebbe comportare un **depex**, mentre **superarli** di __tanto__ **__non garantisce__** una promozione ad Admin.\n` +
  `${E.VC_Arrow} <@&${IDs.roles.Staff}>\n` +
  `${E.VC_DoubleReply} **__550__** messaggi\n` +
  `${E.VC_Reply} **__5,5h__** in vocale\n` +
  `> ${E.VC_Attention} Verrà **valutato** anche il **modo** in cui questi __limiti__ vengono raggiunti, ovvero se lo **staffer** è stato costante o no.\n\n` +
  `${E.VC_Arrow} **__LIMITI SETTIMANALI SULLE SANZIONI__**\n` +
  `${E.VC_Dot} Ogni <@&${IDs.roles.Staff}> dovrà __eseguire__ almeno: **\`1 sanzione\`**\n` +
  "> Chi __rispetterà__ questi limiti riceverà **una valutazione positiva**.\n" +
  `> ${E.VC_Attention} Per messaggi e ore vocali: la **positiva** richiede almeno il **doppio** dei limiti **e** il compito settimanale; la **negativa** solo se mancano i limiti **normali** **e** anche il compito.`;

export = {
  limiti: build_limiti,
};

const IDs = require("../../../../Config/ids") as typeof import("../../../../Config/ids");
const { E } = require("../../../../../shared/emojis/emojiCatalog") as typeof import("../../../../../shared/emojis/emojiCatalog");
const build_warnstaff = () =>
  `${E.banhammer} I **warn staff** vengono __assegnati__ dopo **3 valutazioni negative**. Raggiunti i \`2\` **warn staff** si valuta il **depex completo**. Al **terzo warn** il depex completo è **automatico**.\n` +
  `> Admin, Manager o CEO possono decidere di graziare qualcuno al secondo warn, ma in caso di **terzo warn** lo staffer viene depexato **__completamente__**.\n` +
  `${E.VC_Attention} I **warn staff** non possono essere __rimossi__. Il **reset** dei __warn staff__ avviene ogni **__6 mesi__**.`;

export = {
  warnstaff: build_warnstaff,
};

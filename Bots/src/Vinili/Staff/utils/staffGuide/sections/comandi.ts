const IDs = require("../../../../Config/ids") as typeof import("../../../../Config/ids");

const { E } = require("../../../../../shared/emojis/emojiCatalog") as typeof import("../../../../../shared/emojis/emojiCatalog");
const build_comandi = () =>
  `${E.VC_StarPink} Visto l'alto flusso di utenti che entrano solo per trollare o flammare, abbiamo una guida dedicata ai comandi di moderazione.\n` +
  `> ${E.VC_Quest} Per i tempi e le regole seguite sempre la sezione **Regolamento** della guida. Inoltre avete tutti un limite di sanzioni settimanali per una valutazione positiva. Non è un obbligo ma aiuta a capire chi è più attivo e a tenere pulito il server.\n\n` +
  `${E.VC_BanHammer} **LISTA DEI COMANDI**\n\n` +
  `\`+purge\` ${E.VC_Arrow} Serve per cancellare i messaggi di un determinato canale o utente, utilizzabile da <@&` +
  IDs.roles.Admin +
  ">, <@&" +
  IDs.roles.Manager +
  "> e <@&" +
  IDs.roles.Founder +
  ">.\n" +
  `\`+warn\` ${E.VC_Arrow} Serve per dare un avviso a un utente, eseguibile da tutto lo <@&` +
  IDs.roles.Staff +
  ">. I warn vengono dati anche a chi apre un ticket sul sito e non risponde nell'arco delle 24 ore oppure trolla all'interno.\n" +
  `\`+mute\` / \`+unmute\` ${E.VC_Arrow} Utilizzabili da tutto lo <@&` +
  IDs.roles.Staff +
  ">. Il mute silenzia un membro che infrange le regole e lo mette in quarantena (toglie i ruoli e ne mette uno con cui non può fare nulla).\n" +
  `\`+kick\` ${E.VC_Arrow} Serve per buttare fuori, in modo temporaneo, un utente dal server. Utilizzabile da tutto lo <@&` +
  IDs.roles.Staff +
  ">.\n" +
  `\`+delwarn\` / \`+clearwarn\` ${E.VC_Arrow} Rimozione di un warn o di tutti i warn. Utilizzabili da tutto lo <@&` +
  IDs.roles.Staff +
  ">.\n" +
  `\`+ban\` ${E.VC_Arrow} Comando estremo: banna permanentemente un utente. Utilizzabile da <@&` +
  IDs.roles.Admin +
  ">, <@&" +
  IDs.roles.Manager +
  "> e <@&" +
  IDs.roles.Founder +
  ">.\n" +
  `\`+modlogs\` ${E.VC_Arrow} Controlla quante sanzioni ha un utente: utile per capire se ha già infranto una regola e quale tempistica applicare.\n` +
  `\`+duration\` e \`+reason\` ${E.VC_Arrow} Cambiano durata e reason di una sanzione, utilizzabili da <@&` +
  IDs.roles.Admin +
  ">, <@&" +
  IDs.roles.Manager +
  "> e <@&" +
  IDs.roles.Founder +
  ">.\n" +
  `\`+case\` ${E.VC_Arrow} Controlla dettagliatamente un caso di moderazione.\n` +
  `\`+moderations\` ${E.VC_Arrow} Mostra le sanzioni **temporanee** attive su un utente.\n` +
  `\`+warnings\` ${E.VC_Arrow} Mostra tutti i **warn** ottenuti da un utente.\n` +
  `\`+unban\` ${E.VC_Arrow} Rimuove un ban. Utilizzabile da <@&` +
  IDs.roles.Admin +
  ">, <@&" +
  IDs.roles.Manager +
  "> e <@&" +
  IDs.roles.Founder +
  ">.\n\n" +
  `## ${E.VC_Alert} Prendi tempo per sanzionare!\n` +
  "È meglio una sanzione legittima con una motivazione corretta e una tempistica giusta rispetto a un utente che si lamenta dello staff del server!";

export = {
  comandi: build_comandi,
};

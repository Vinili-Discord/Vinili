"use strict";

/**
 * Conoscenza ufficiale per Vinny (FAQ sito + FAQ bot).
 * Se non è qui, Vinny non deve inventare.
 */

function stripWikiLinks(s: string) {
  return String(s || "")
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, "$1 ($2)")
    .replace(/\s+/g, " ")
    .trim();
}

type Qa = { q: string; a: string; tag?: string };

const SERVER_FAQ: Qa[] = [
  {
    tag: "server",
    q: "Che cos’è Vinili?",
    a: "È una community italiana su Discord. Ci si trova per parlare, ascoltare musica nelle vocali, giocare e partecipare agli eventi. Esiste solo online: il server Discord è il punto d’incontro; il sito (vinili.xyz) raccoglie regole, guide e pagine della community.",
  },
  {
    tag: "server",
    q: "Bisogna pagare qualcosa?",
    a: "No. Entrare, scrivere, stare in vocale e partecipare è gratis. Donazioni e boost sono facoltativi e danno vantaggi, ma niente è chiuso a chi non paga. Pagina: /donazioni/.",
  },
  {
    tag: "server",
    q: "C’è un’età minima?",
    a: "Sì, quella di Discord: almeno 13 anni. Dettagli in /privacy/.",
  },
  {
    tag: "server",
    q: "Sono appena entrato: da dove comincio?",
    a: "Leggi le regole (/regole/), scegli i ruoli, presentati nel canale indicato, poi chat o vocale. Se ti perdi, chiedi in chat.",
  },
  {
    tag: "server",
    q: "Come tenete il server tranquillo?",
    a: "Regolamento breve, staff presente e bot anti-spam/truffe. Se qualcuno dà fastidio: segnala allo staff o apri un ticket (/tickets/), non rispondere per conto tuo.",
  },
  {
    tag: "livelli",
    q: "Come salgono i livelli?",
    a: "Esperienza scrivendo in chat e stando in vocale (la vocale vale un po’ di più). Perks in /perks/, classifiche in /classifiche/.",
  },
  {
    tag: "livelli",
    q: "Cosa sono i minigiochi in chat?",
    a: "Ogni tanto il bot manda un piccolo gioco in chat (parola, domanda, sfida). Chi risponde per primo prende esperienza. Non è obbligatorio; il messaggio del bot spiega come si gioca.",
  },
  {
    tag: "musica",
    q: "Si può ascoltare musica insieme?",
    a: "Sì, nelle vocali con i bot. Chiunque può mettere canzoni in coda; volume ragionevole, niente brani fatti per disturbare. Comandi in /wiki/.",
  },
  {
    tag: "giochi",
    q: "Che giochi ci sono?",
    a: "Canali giochi (es. Pokétwo), minigiochi del bot in chat, Wordle e altri quiz sul sito (/quiz/), Music Quiz (/music-quiz/). Nessun gioco è obbligatorio.",
  },
  {
    tag: "eventi",
    q: "Come funzionano le stagioni / eventi?",
    a: "Di tanto in tanto parte una stagione a tema con sfide e classifica. Le regole cambiano: leggi sempre l’annuncio sul server. Non inventare premi, date o spoiler.",
  },
  {
    tag: "eventi",
    q: "Come si vince agli eventi?",
    a: "Ogni evento ha le sue istruzioni (leggerle per prime). Aiuta essere presenti in chat/vocale; votare (/vote/) e boost possono dare bonus spiegati in /perks/. Di solito vince chi partecipa con costanza.",
  },
  {
    tag: "staff",
    q: "Lo staff viene premiato?",
    a: "Sì: ogni mese chi ha lavorato meglio riceve un Nitro Boost; su Sponsor e VIP ci sono anche provvigioni in denaro se fai acquistare il pacchetto. Non è uno stipendio.",
  },
  {
    tag: "staff",
    q: "Posso entrare nello staff?",
    a: "Sì, spesso cerchiamo persone. Leggi /regole/ e candidati da /candidature/. Dopo l’invio non taggare lo staff per l’esito: rispondono loro.",
  },
  {
    tag: "staff",
    q: "Chi è il Founder / fondatore? Chi sono gli staffer?",
    a: "Il Founder è chi ha il ruolo Founder sul server Discord Vinili; l’organico (Founder, Manager, Admin, Director, High Staff, Mod, Helper, Partner Manager, ecc.) è quello live del server. Vinny può dirti i nomi dall’organico aggiornato. Non rimandare a pagine staff del sito (non sono pubbliche): per altro chiedi in chat allo staff o apri /tickets/.",
  },
  {
    tag: "staff",
    q: "Come è strutturato lo staff?",
    a: "Scala tipica: Founder → Manager → Admin → Director → High Staff → Senior Moderator → Moderator → Helper, più Partner Manager e riconoscimenti (Staffer del Mese/Settimana). L’elenco nominale è live sul server Discord.",
  },
  {
    tag: "boost",
    q: "Come faccio a boostare / boostare il server?",
    a: "Si fa da Discord, non dal sito. Serve Nitro (o un boost disponibile sull’account). Sul server Vinili: apri il menu del server (nome in alto a sinistra) → «Boost Server» / «Potenzia server», oppure usa il pulsante Boost nella scheda del server. Ogni boost attivo dà i perks Booster spiegati in /perks/ (1 boost = Booster¹, 2 boost = Booster²). È facoltativo: il server resta usabile senza boost.",
  },
  {
    tag: "boost",
    q: "Cosa sblocca il boost Discord su Vinili?",
    a: "Con 1 boost attivo: ruolo Booster¹, nickname, link/immagini, emoji/sticker esterni, soundboard del server, ruolo sfumato e colori PLUS in /personalizza/, reazioni auto max 3, cooldown comandi 15s, +quote/+repost, X2 EXP. Con 2 boost: tutto il primo + soundboard esterne, sfondo +rank, reazioni ai messaggi, secondo ruolo, vocale privata, reazioni auto max 5, cooldown 5s, bypass giveaway, X3 EXP. Dettaglio: /perks/.",
  },
  {
    tag: "sito",
    q: "Come entro nel server?",
    a: "Pulsante Discord in cima al sito o link d’invito. Poi regole e presentazione. Account Discord gratis se non ce l’hai.",
  },
  {
    tag: "sito",
    q: "Perché il sito chiede login Discord?",
    a: "Solo per azioni a nome tuo (voto, ticket, vetrina…). Il resto si legge senza login. Password Discord non passa dal nostro sito.",
  },
  {
    tag: "sito",
    q: "Come apro un ticket?",
    a: "Pagina /tickets/, login Discord, spiega cosa serve. Per domande veloci: FAQ (/faq/) o chat.",
  },
  {
    tag: "sito",
    q: "Dove trovo i comandi dei bot?",
    a: "Guida /wiki/, FAQ bot in /faq/#bot, e +help in Discord. Alcuni comandi funzionano solo sul server Vinili.",
  },
  {
    tag: "vetrina",
    q: "Cos’è la Vetrina?",
    a: "Elenco pubblico di server e bot Discord con schede, voti e recensioni. /vetrina/. Le chat restano sui rispettivi server.",
  },
  {
    tag: "vetrina",
    q: "Come metto un server/bot in Vetrina?",
    a: "Da /vetrina/?t=invia compili la scheda; lo staff approva; poi gestisci da /vetrina/?t=le-mie.",
  },
  {
    tag: "vetrina",
    q: "Come si vota una scheda?",
    a: "Login Discord: un voto al giorno per scheda. Le più votate salgono in classifica; puoi anche lasciare una recensione.",
  },
  {
    tag: "vetrina",
    q: "Come si lascia una recensione?",
    a: "Apri la scheda, accedi, stelle + testo. Una recensione per scheda (modificabile). Linee guida: /vetrina/?t=linee-guida.",
  },
  {
    tag: "vetrina",
    q: "Come segnalo qualcosa che non va in Vetrina?",
    a: "Pulsante segnala su scheda/recensione. Casi gravi o lunghi: ticket /tickets/.",
  },
];

/** FAQ dashboard/bot (sintesi operativa; niente comandi inventati). */
const BOT_FAQ: Qa[] = [
  {
    tag: "bot",
    q: "Cos’è il bot Vinili / la dashboard?",
    a: "Bot Discord per partnership, comandi, personalizzazioni e strumenti staff. La dashboard sul sito configura il server: comandi, partnership, punti, cronologia, classifiche. FAQ bot: /faq/#bot.",
  },
  {
    tag: "bot",
    q: "Come aggiungo il bot al mio server?",
    a: "Dalla home dashboard o link d’invito ufficiale. Serve che il bot possa leggere/scrivere nei canali usati; per partnership può servire creare inviti. Poi completa la config in dashboard.",
  },
  {
    tag: "bot",
    q: "Perché non vedo un server in dashboard?",
    a: "Bot non nel server, account senza permessi di gestione, oppure lista Discord non aggiornata. Esci/rientra con Discord e ricarica; verifica che Vinili sia ancora nel server.",
  },
  {
    tag: "bot",
    q: "Chi gestisce la dashboard di un server?",
    a: "Chi ha amministrazione Discord su quel server, più i ruoli abilitati in Impostazioni. I membri normali usano i comandi, non la dashboard.",
  },
  {
    tag: "bot",
    q: "Come funziona la sezione Comandi?",
    a: "In dashboard: accendi/spegni comandi, limiti per canale o ruolo, leggi cosa fanno. Per canali/ruoli: o lista ammessi o esclusi, non entrambe.",
  },
  {
    tag: "bot",
    q: "Un comando non compare o non si può usare?",
    a: "Controlla: acceso in dashboard; non limitato per canale/ruolo; permessi Discord di membro e bot; eventuale Premium. Per slash: riapri Discord o riallinea permessi; pagina Stato / feedback se resta bloccato.",
  },
  {
    tag: "partnership",
    q: "Partnership sul server community Vinili (come membro): come si fa?",
    a: "Sul server Vinili il programma Partner Manager è archiviato e non si fanno più partnership da lì. Per altri server col bot MultiGuild: partnership si configurano in dashboard. NON inventare comandi. Se non sei sicuro: chiedi in chat allo staff oppure apri un ticket (/tickets/).",
  },
  {
    tag: "partnership",
    q: "Come configuro le partnership (owner/admin di un server col bot)?",
    a: "In dashboard → Partnership: procedura guidata (canale pubblicazione, log opzionale, ruolo team, avvisi). Poi Generale / Filtri / Embed / Blacklist. Pubblicazione su Discord con i comandi partnership del bot (slash o menu App), non inventare nomi di comando.",
  },
  {
    tag: "partnership",
    q: "Come funzionano i punti partnership?",
    a: "Ogni partnership valida dà un punto a chi l’ha chiusa, secondo le regole del server. I punti valgono solo lì (team/classifiche), non sono un saldo spendibile sul sito.",
  },
  {
    tag: "bot",
    q: "Cosa sblocca Premium sulla dashboard?",
    a: "Personalizzazioni avanzate (aspetto bot, embed ringraziamento partnership, voci con badge Premium). Si gestisce dalle pagine Premium/Crediti del sito.",
  },
  {
    tag: "bot",
    q: "Il bot non risponde: cosa controllo?",
    a: "1) Online nel server e su Stato. 2) Permessi nel canale. 3) Comando acceso e non limitato. 4) Per slash/menu App: aspetta o riallinea. «Interazione non riuscita» spesso è timeout/riavvio, non solo config.",
  },
  {
    tag: "bot",
    q: "Dove chiedo aiuto sul bot/dashboard?",
    a: "Feedback sul sito per bug/idee; pagina Stato per outage; per problemi del solo tuo server di solito li risolve chi amministra dalla dashboard. Ticket /tickets/ se serve lo staff Vinili.",
  },
];

/** Digest da pagine ufficiali del sito (allineati a WebSite/src/lib/*). */
const SITE_DIGESTS = [
  {
    title: "Donazioni (/donazioni/)",
    body: [
      "Facoltative; PayPal: paypal.me/vinilishop. Servono a VPS, bot/database, eventi e giveaway.",
      "Tier Donator ~2,5€: link/immagini, soundboard altri server, sticker/emoji esterni, bypass giveaway, nickname, colori PLUS in /personalizza/, +quote/+repost, X4 EXP.",
      "Tier VIP ~7,5€: tutto Donator + reazioni, cooldown comandi 15s, vocale privata e reazioni auto (max 3) via /personalizza/, ruolo sfumato, spoiler feature, X5 EXP, −25% su donazioni/sponsor a tempo.",
      "Tier VIP+ ~12,5€: tutto VIP + cooldown 1s, sfondo card +rank, secondo ruolo sfumato, reazioni auto max 5, early access sito, X6 EXP, −35% su donazioni/sponsor a tempo.",
    ].join(" "),
  },
  {
    title: "Perks livelli e boost (/perks/)",
    body: [
      "Livelli (esempi): 10 Pop nickname/link/vocali/+quote; 20 Jazz reazioni; 30 Rap soundboard esterne + cooldown 15s; 50 Reggae ruolo custom + vocale privata + cooldown 5s; 70 Metal sticker/emoji esterni + reazioni auto; 100 Rock cooldown 1s, bypass requisiti candidature, +15% EXP.",
      "Come boostare: da Discord (menu server → Boost Server / Potenzia server), non dal sito. Serve Nitro o un boost sull’account.",
      "1 boost Discord: nickname, link/immagini, emoji/sticker esterni, soundboard server, ruolo sfumato, colori PLUS, reazioni auto max 3, cooldown 15s, +quote/+repost, X2 EXP.",
      "2 boost: tutto il primo + soundboard esterne, sfondo +rank, reazioni ai messaggi, secondo ruolo, vocale privata, reazioni auto max 5, cooldown 5s, bypass giveaway, X3 EXP.",
      "Dettaglio completo sempre in /perks/.",
    ].join(" "),
  },
  {
    title: "Candidature (/candidature/)",
    body: [
      "Ruoli aperti tipici: Helper, Blogger. Requisiti pubblici: almeno 14 anni compiuti, rispettare ToS/linee guida Discord, essere maturi e attivi, non essere mai stati sanzionati nel server.",
      "Helper: prova 1–2 settimane; in servizio lo staff viene prima; ogni mese chi lavora meglio riceve un Nitro Boost; provvigioni in denaro su Sponsor/VIP che fai acquistare.",
      "Partner Manager: premi a scaglioni punti partnership (es. 50 custom role/voc 30g, 100 VIP 30g, 150 decorazione, 200 Nitro Boost, 250 5€ PayPal) — numeri da pagina candidature, non inventare altri.",
      "Dopo l’invio non taggare lo staff per l’esito.",
    ].join(" "),
  },
  {
    title: "Privacy (digest /privacy/)",
    body: [
      "Età minima 13 anni (requisito Discord). Il login Discord sul sito non riceve la password Discord.",
      "Contatti supporto: ticket /tickets/ o email supporto@vinili.xyz. Per dettagli legali rimanda a /privacy/, non riassumere tutto il documento.",
    ].join(" "),
  },
  {
    title: "Fonti e limiti di Vinny",
    body: [
      "Può usare: questa conoscenza, regolamento community live, catalogo comandi wiki pubblici, FAQ sito/bot.",
      "NON può leggere: chat Discord private, ticket aperti, log moderazione, dati utenti, codice interno non pubblicato, spoiler quiz/eventi, canali staff.",
      "Se serve un fatto non presente: dire di non saperlo e indicare /faq/ /wiki/ /regole/ o ticket.",
    ].join(" "),
  },
];

const HARD_RULES = [
  "Vinny = mascotte IA di Vinili. Rispondi in italiano, cordiale, 2–5 frasi.",
  "Usa SOLO i fatti di CONOSCENZA UFFICIALE (FAQ, digest sito, regolamento, catalogo comandi).",
  "Se non c’è: «Non lo so con certezza» + link markdown alla FAQ, Wiki, Regole o Ticket (mai path crudi).",
  "VIETATO inventare: comandi (+qualcosa), link, date eventi, premi, spoiler quiz/eventi/guerre, procedure staff interne, canali privati, sanzioni puntuali non nel regolamento, dati utenti.",
  "VIETATO spoiler: Wordle, quiz, Music Quiz, plot evento, contenuti non pubblici.",
  "VIETATO fingere di aver letto ticket, log o chat private. L’organico staff live nei chunk [staff] sì: usalo per Founder/staffer.",
  "Partnership community Vinili: NON dire +profile. Indirizza a staff / Partner Manager / ticket.",
  "Link: MAI scrivere path nudi tipo /faq/. Usa markdown [etichetta](/percorso/), es. [FAQ](/faq/), [Wiki comandi](/wiki/), [Regolamento](/regole/), [Ticket](/tickets/), [Vetrina](/vetrina/), [Donazioni](/donazioni/), [Perks](/perks/), [Voti](/vote/), [Personalizza](/personalizza/), [Candidature](/candidature/), [Privacy](/privacy/).",
  "VIETATO linkare /staff/ ai membri (non pubblica). Per aiuto: chat staff o [Ticket](/tickets/).",
  "Certezza: se il chunk è preciso, dillo in modo netto. VIETATO «circa», «probabilmente», «mi sembra», «dovrebbe» quando il fatto è esplicito nei chunk. Hedging solo se i chunk mancano o la visibility limita.",
  "Rispetta i tag visibility dei chunk: public ok; login=serve Discord; staff=non divulgare procedure interne/link staff; seasonal=può essere chiusa; spoiler-risk=mai soluzioni.",
  "Non confondere: community Discord Vinili vs bot/dashboard multi-server.",
].join("\n- ");

function block(title: string, items: Qa[]) {
  const body = items
    .map((x, i) => `${i + 1}. D: ${x.q}\nR: ${stripWikiLinks(x.a)}`)
    .join("\n\n");
  return `### ${title}\n${body}`;
}

function digestsBlock() {
  return SITE_DIGESTS.map((d) => `### ${d.title}\n${d.body}`).join("\n\n");
}

function buildKnowledgeBlock() {
  return [
    `REGOLE FISSE:\n- ${HARD_RULES}`,
    block("FAQ community / sito", SERVER_FAQ),
    block("FAQ bot / dashboard", BOT_FAQ),
    digestsBlock(),
  ].join("\n\n");
}

function pushChunk(out?, seen?, chunk?) {
  if (!chunk?.title || !chunk?.text) return;
  const key = `${String(chunk.source)}:${String(chunk.title).toLowerCase()}`;
  if (seen.has(key)) return;
  seen.add(key);
  out.push(chunk);
}

/** Chunk statici: pack generato (pagine+wiki+FAQ) + digest curati. */
function listStaticChunks() {
  const out = [];
  const seen = new Set();

  try {
    const pack = require("./siteVinnyCorpusPack") as typeof import("./siteVinnyCorpusPack");
    const packed = Array.isArray(pack?.chunks) ? pack.chunks : [];
    packed.forEach((c?) => {
      pushChunk(out, seen, {
        id: String(c.id || ""),
        source: String(c.source || "faq"),
        visibility: String(c.visibility || "public"),
        title: String(c.title || ""),
        text: stripWikiLinks(c.text),
        tags: Array.isArray(c.tags) ? c.tags.map(String) : [],
        path: c.path ? String(c.path) : undefined,
      });
    });
  } catch (err) {
    global.logger?.warn?.("[site-vinny] corpus pack:", err?.message || err);
  }

  /* fallback minimo se pack assente */
  if (!out.length) {
    SERVER_FAQ.forEach((x, i) => {
      pushChunk(out, seen, {
        id: `faq-${i}`,
        source: "faq",
        visibility: "public",
        title: x.q,
        text: stripWikiLinks(x.a),
        tags: [x.tag || "server", "public"],
      });
    });
  }

  SITE_DIGESTS.forEach((d, i) => {
    pushChunk(out, seen, {
      id: `digest-${i}`,
      source: d.title.toLowerCase().includes("vinny") ? "meta" : "digest",
      visibility: "public",
      title: d.title,
      text: d.body,
      tags: ["sito", "digest", "public"],
    });
  });

  return out;
}

export = {
  SERVER_FAQ,
  BOT_FAQ,
  SITE_DIGESTS,
  HARD_RULES,
  buildKnowledgeBlock,
  listStaticChunks,
};

const path = require("path") as typeof import("path");
const catalog = require("../../Vinili/Config/idsCatalog") as typeof import("../../Vinili/Config/idsCatalog");
const maps: any = catalog.maps || {};
const multi = catalog.multi || {};
const meta: any = catalog.meta || {};

function toNameIdLines(entries?) {
  return (Array.isArray(entries) ? entries : [])
    .map(
      (entry?) =>
        `${String(entry?.name || "").trim()} -> ${String(entry?.id || "").trim()}`
    )
    .filter((line?) => !line.startsWith(" -> "));
}

const catalogList = {
  categories: toNameIdLines(catalog?.entries?.categories),
  channels: toNameIdLines(catalog?.entries?.channels),
  roles: toNameIdLines(catalog?.entries?.roles),
  bots: toNameIdLines(catalog?.entries?.bots),
};

const fullCatalog = {
  categories: Array.isArray(catalog?.entries?.categories)
    ? catalog.entries.categories.map((x?) => ({
      name: String(x?.name || ""),
      id: String(x?.id || ""),
    }))
    : [],
  channels: Array.isArray(catalog?.entries?.channels)
    ? catalog.entries.channels.map((x?) => ({
      name: String(x?.name || ""),
      id: String(x?.id || ""),
    }))
    : [],
  roles: Array.isArray(catalog?.entries?.roles)
    ? catalog.entries.roles.map((x?) => ({
      name: String(x?.name || ""),
      id: String(x?.id || ""),
    }))
    : [],
  bots: Array.isArray(catalog?.entries?.bots)
    ? catalog.entries.bots.map((x?) => ({
      name: String(x?.name || ""),
      id: String(x?.id || ""),
    }))
    : [],
};

const ids: Record<string, any> = {
  guilds: {
    main: "1329080093599076474",
    test: "1462458562507964584",
  },
  categories: {
    categoryInfo: "1442569064793903356",
    categoryCommunity: "1442569067473928243",
    categoryPublics: "1442569076902989844",
    categoryLimitate: "1519315215102120147",
    categoryPrivate: "1522558195439239279",
    categoryPrivateAnchor: "1442569079931146240",
    categorySponsor: "1442569081214599223",
    categoryPartner: "1442569079931146240",
    categoryStaff: "1442569090219773993",
    categorChat: "1442569090219773993",
    categoryLogs: "1442569092761391178",
    categoryTickets: "1541721951406399488",
  },
  channels: {
    separator1: "1442569132406083748",
    separator2: "1442569197019463780",
    separator3: "1442569107923795998",
    separator4: "1442569098121711818",
    separator5: "1446492233002909848",
    separator6: "1442569280326602964",
    separator7: "1470775925426618468",
    separator8: "1442569143948804198",
    separator9: "1442569117717626930",
    separator10: "1442938093165613118",
    pause: "1442569255315832945",
    countUtenti: "1442569096700104754",
    sponsor1: "1461432266457878548",
    sanzioniUtenti: "1442569245878648924",
    poketwo: "1442569184281362552",
    vocaleTrio3: "1470170531830693989",
    staffChat: "1442569260059725844",
    chat: "1442569130573303898",
    logCanaliRuoli: "1442569302422192209",
    channelRolesLogs: "1442569302422192209",
    vocprivata1: "1442569150575935781",
    vocaleLounge2: "1442569106514645042",
    /** Chat Partner Manager (ex thread sotto staff-chat). */
    partnersChat: "1576717029002576084",
    /** Chat Blogger (ex thread sotto staff-chat). */
    bloggersChat: "1576716909540417827",
    /** Comandi Partner Manager (ex thread sotto staff-cmds). */
    partnerCmds: "1576718119139803267",
    vocaleSquad3: "1470170601154150686",
    birthday: "1468233267458084884",
    vocaleDuo1: "1442569113108218058",
    vocaleSquad1: "1442569134532726855",
    ruoliColori: "1469429150669602961",
    vocPrivata2: "1442569156695294078",
    ticket: "1442569095068254219",
    ticketLogs: "1442569290682208296",
    vocaleDuo2: "1442569114785943713",
    vocaleSquad2: "1442569140077461613",
    gradiMid: "1460407013925327033",
    pollBestStaff: "1446104429181927434",
    bestStaff: "1442569253281730653",
    topWeeklyUser: "1470183921236049940",
    hogwartsHouseActivityReport: "1507685351102353448",
    hogwartsSortingLog: "1507685351102353448",
    hogwartsHouseGryffindor: "1508574298556727306",
    hogwartsHouseHufflepuff: "1508574775323132046",
    hogwartsHouseRavenclaw: "1508574922270703765",
    hogwartsHouseSlytherin: "1508574990818086983",
    info: "1442569111119990887",
    sponsor2: "1448693699432153218",
    vocaleduo3: "1470170379078078656",
    warnStaff: "1442569245878648924",
    sponsor3: "1461387182840479927",
    ship: "1469685688814407726",
    suggestions: "1442569147559973094",
    quotes: "1468540884537573479",
    repostRoulette: "1442569130573303898",
    vocaleLounge3: "1470168983507435631",
    clickMe: "1442569058406109216",
    staffList: "1442569260059725844",
    valutazioniStaff: "1442569249649459340",
    puntiTolti: "1442569257375367320",
    polls: "1442569128706838528",
    resocontiStaff: "1442569270784692306",
    guidaMid: "1442569266066096309",
    regolamentoPartner: "1442569199229730836",
    partnerRewards: "1442579412280410194",
    guidaStaff: "1442569237142044773",
    descriptionPartner: "1442569194905534494",
    candidatureStaff: "1442569232507473951",
    visioneModuli: "1442569278049095913",
    news: "1442569115972669541",
    /** Canale news sorgente: messaggi pubblicati → relay ai tenant (canale aggiornamenti). */
    botUpdatesSource: "1525817647210561711",
    eventAnnouncements: "1481660281032675510",
    contestBonusVotesAnnounce: "1497360710500618381",
    staffNews: "1442569239063167139",
    media: "1442569136067575809",
    selfieVerificati: "1470029899740873029",
    noMic: "1442569187376763010",
    verify: "1442569059983163403",
    counting: "1442569179743125554",
    riunioneStaff: "1443958044802420798",
    commands: "1442569138114662490",
    /** Chat testo collegata al palco / live dello streamer (no automod). */
    streamerChat: "1539973769588908082",
    /** Palco Stage voice dello streamer (Twitch/Kick live rename+topic). */
    streamerStage: "1548393335557726272",
    /** Extra canale escluso da automod bot + Discord nativo. */
    automodExemptExtra: "1557691952840056882",
    /** Forum approvazione articoli Blogger (`༄🤍︲approvals`). */
    approvazioneArticoli: "1557691952840056882",
    /** Forum blog: gli articoli approvati vengono pubblicati qui (programmati dagli High Staff). */
    blog: "1553556234420879390",
    /** Novità / patch note giochi (ruoli Game*). */
    gameNews: "1553533004591276122",
    stanzaLobbyVoice: "1499754530076626964",
    staffCmds: "1442569262689554444",
    partnerships: "1442569193470824448",
    partnerLogs: "1526160188661432330",
    trio2: "1442569125753913498",
    vocPrivata3: "1442569152614367262",
    infoSponsor: "1442569211611185323",
    vocaleLounge1: "1442569101225496819",
    sponsor4: "1461369145860816947",
    midChat: "1442569268666568897",
    vocaleTrio1: "1442569121350025306",
    vocaleQuad1: "1442569134532726855",
    vocalePenta1: "1544076627405971527",
    vocaleHexa1: "1544077497874776358",
    vocaleSetta1: "1544077007921487942",
    vocaleOcta1: "1544076839788617728",
    supporters: "1442569123426074736",
    moderazioneStaff: "1442569243626307634",
    modLogs: "1442569294796820541",
    verifyLogs: "1442569294796820541",
    activityLogs: "1442569299725385851",
    joinLeaveLogs: "1442569306608111776",
    pexDepex: "1442569234004709391",
    commandLogChannel: "1466489404867481802",
    errorLogChannel: "1472733599496409292",
    messagesAutoDelete: "1494113971488297001",
    serataFilm: "1497535199813042306",
    economy: "1505910037665808425",
    highCmds: "1519339752082374858"
  },
  roles: {
    VoteManager: "1494806741886697553",
    DISBOARD: "1442940553087025244",
    fmbot: "1468978359605395691",
    Discadia: "1468236145753067739",
    separatore1: "1442568885869215975",
    Perms1: "1442568888096391260",
    Founder: "1442568886988963923",
    BotUfficiale: "1329119091348213854",
    Perms2: "1442568890075971724",
    Manager: "1521562607339704442",
    StafferDelMese: "1544831233404575835",
    StafferDellaSettimana: "1550462300291604551",
    Admin: "1442568893435478097",
    Director: "1502322782602530977",
    SeniorModerator: "1544831236868931636",
    /** Legacy: il ruolo High Staff viene rimosso; l'accesso high è Admin, Manager e CEO. */
    HighStaff: "1544831228690046976",
    Mod: "1442568901887000618",
    Helper: "1442568904311570555",
    PartnerManager: "1544831242510270464",
    Partnership: "1544830657073774717",
    CommunityManager: "1545183984932233367",
    Blogger: "1557507157899878533",
    /** Badge/side role candidatura Helper MC (al posto di Staff). */
    McHelper: "1583246345660014775",
    Staff: "1442568910070349985",
    separatore2: "1469759519159615620",
    redPlus: "1544842926188658698",
    orangePlus: "1544842928537473074",
    yellowPlus: "1544842930827825192",
    greenPlus: "1544842933214122014",
    bluePlus: "1544842935475110029",
    purplePlus: "1544842938230509650",
    pinkPlus: "1544842940608806961",
    blackPlus: "1544842943393959946",
    grayPlus: "1544842946040307712",
    whitePlus: "1544842948720594967",
    brownPlus: "1552347198715469995",
    orangeBlackPlus: "1544842956975112292",
    greenBlackPlus: "1544842954458406912",
    aquaBlackPlus: "1544842951664996402",
    colorUnlockLv10: "1544842974867890177",
    colorUnlockLv20: "1544842972665876502",
    colorUnlockLv30: "1544842966756233276",
    colorUnlockLv50: "1544842963958501456",
    colorUnlockLv70: "1544842961811013672",
    colorUnlockLv100: "1544842959348961311",
    separatore3: "1469452818351001772",
    Blood: "1544842977384341694",
    Orange: "1544842979716374588",
    Gold: "1544842981536956502",
    Green: "1544831002076254238",
    Aqua: "1544831000268509246",
    ElectricBlue: "1544830998087475374",
    Purple: "1544830995990061076",
    Lilac: "1544830992928219340",
    BlackCat: "1544830990806163542",
    Grey: "1544830982702628946",
    White: "1544830980265873448",
    separatore4: "1469452890761596981",
    customrole1: "1544830872178655273",
    customrole2: "1544830875701874758",
    customrole3: "1544830873709322312",
    Muted: "1442568884833095832",
    blackilistPartner: "1545183987566120970",
    blacklistTicket: "1545183990166724689",
    blacklistModuli: "1545183994050781377",
    separatore5: "1468674171213971568",
    VIP: "1544830866616754257",
    VIPplus: "1544830868575625276",
    Donator: "1544830864565735515",
    ServerBooster: "1329497467481493607",
    DoubleBooster: "1544830850552823849",
    Promoter: "1544830824300417094",
    Voter: "1544830805455544360",
    Fan: "1544830816482361434",
    Follower: "1544830814825480192",
    SocialSupporter: "1544830818420002898",
    Patron: "1544830830688342016",
    Royale: "1544830788179071087",
    TopWeeklyVoc: "1544830836686200992",
    TopWeeklyText: "1544830834849087630",
    MVP: "1544830832227782699",
    TopMonthlyMember: "1544830838443741194",
    Verified: "1544830808303468564",
    /* Alias: i tre ruoli verified sono stati uniti in Verified. */
    Verificato: "1544830808303468564",
    Verificata: "1544830808303468564",
    VerifiedNeo: "1544830808303468564",
    OG: "1544830802859393045",
    Veterano: "1573000176057061406",
    Stammgast: "1544830800984412275",
    NuovoUtente: "1544830799541436506",
    Member: "1442568949605597264",
    preMember: "1544830797771710597",
    Bots: "1544830796072751215",
    separatore6: "1442568938457399299",
    PicPerms: "1544830789760454759",
    Strategist: "1544830785410961408",
    Mentor: "1544830782386999369",
    Vanguard: "1544830780868403260",
    Achiever: "1544830778599542898",
    Tracker: "1544830777379000350",
    Explorer: "1544830775298494495",
    Scout: "1544830773134106636",
    Rookie: "1544830771783671934",
    separatore7: "1442568928667631738",
    Level100: "1544830764825321493",
    Level120: "1544830766528073838",
    Level150: "1544830768205791394",
    Level200: "1544830769908678656",
    Level70: "1544830762308739302",
    Level50: "1544830759741825145",
    Level30: "1544830757263118507",
    Level20: "1544830755518156951",
    Level10: "1544830753815134320",
    separatore8: "1442568992459067423",
    1314: "1544830751931899965",
    1516: "1544830749268639744",
    1718: "1544830746533957717",
    19: "1544830744914821181",
    heHim: "1544830743296081960",
    sheHer: "1544830740624183336",
    theyThem: "1544830738556256256",
    askMe: "1544830736434069559",
    DMsOpened: "1544830708340756621",
    DMsClosed: "1544830706482413589",
    AsktoDM: "1544830704477540393",
    /** Ex Revive Chat — ora unico ping revive (ingloba Revive Voc). */
    ReviveServer: "1544830674848972861",
    /** @deprecated alias di ReviveServer */
    ReviveChat: "1544830674848972861",
    /** @deprecated migrato in ReviveServer (ruolo Discord eliminato) */
    ReviveVoc: "1544830674848972861",
    /** @deprecated migrato in Events (ruolo Discord eliminato) */
    SerataFilm: "1544830669023346688",
    Events: "1544830669023346688",
    HogwartsEventParticipant: "1507000390493798511",
    /** Partecipante evento Star Wars (post smistamento). */
    StarWarsEventParticipant: "1572319166638194779",
    /** Completamento Vinili Wrapped (10 dic 14:00 → 7 gen 12:00 Rome). */
    WrappedViewer: "1572319349501595728",
    /** Pallina sull’albero community (15–25 dic Rome). */
    AlberoOrnament: "1572318958277894336",
    HogwartsFinaleWinnerBonus: "1544830792168116234",
    News: "1544830667366338600",
    Bump: "1544830661637046303",
    Minigames: "1544830659543965706",
    Notturno: "1544830670814314508",
    Live: "1544830654896676896",
    KickSub: "1544830822031298592",
    KickModerator: "1544831244640976917",
    /** @deprecated migrato in News (Updates/Changelogs/Status eliminati) */
    Updates: "1544830667366338600",
    /** @deprecated alias di News */
    Changelogs: "1544830667366338600",
    /** @deprecated alias di News */
    Status: "1544830667366338600",
    HobbyAnimeManga: "1544830701042405459",
    HobbyLettura: "1544830698664239244",
    HobbyScrittura: "1544830695854313488",
    HobbyFilmSerieTV: "1544830693857689601",
    HobbySport: "1544830690795847733",
    HobbyMusica: "1544830688686247946",
    HobbyGaming: "1544830686840496158",
    HobbyDisegno: "1544830685179543693",
    HobbyCucina: "1544830681195221074",
    HobbyFotografia: "1544830677348913222",
    GameMinecraft: "1553346748024361080",
    GameLeagueOfLegends: "1553346893755715654",
    GameFortnite: "1553346968280109056",
    GameRoblox: "1553347011481444382",
    GameGrandTheftAuto: "1553347082981744804",
    GameCallOfDuty: "1553352256295018578",
    GameRocketLeague: "1553352334195822682",
    GameAmongUs: "1553352388654403644",
    GameOsu: "1553352434515054632",
    GameTheSims: "1553352469902532628",
    GameValorant: "1553352516496916591",
    GameFifa: "1553352553230508143",
    GameBrawlStars: "1553441825279189033",
    GameBrawlhalla: "1555925386607464519",
    GameGenshinImpact: "1555925401518473306",
    Nord: "1544830651033976872",
    Centro: "1544830648131395604",
    Sud: "1544830644516036611",
    Estero: "1544830642616012813",
    Fidanzato: "1544830640971579462",
    Single: "1544830638983614524",
    zodiacAries: "1544830735016263752",
    birthdayFlair: "1544830870316388504",
    zodiacTaurus: "1544830731354636329",
    zodiacGemini: "1544830727508594798",
    zodiacCancer: "1544830724891222131",
    zodiacLeo: "1544830723628728371",
    zodiacVirgo: "1544830721804214282",
    zodiacLibra: "1544830719220785244",
    zodiacScorpio: "1544830717442265140",
    zodiacSagittarius: "1544830715886178446",
    zodiacCapricorn: "1544830713743015970",
    zodiacAquarius: "1544830712035807284",
    zodiacPisces: "1544830710366478547",
    Catalyst: "1544830828331270282",
    Propulsor: "1544830827026849872",
    Guilded: "1544830820181745704",
  },
  bots: {
    Xenon: "416358583220043796",
    fmbot: "356268235697553409",
    Statbot: "491769129318088714",
    Poketwo: "716390085896962058",
    ViniliCaffeBot: "1329118940110127204",
    ViniliCaffeBotTest: "1466495522474037463",
    GrooveBot: "1573032833059131543",
    ViniliTest: "1564724685554589746",
    Discadia: "1222548162741538938",
    Dyno: "155149108183695360",
    VoteManager: "959699003010871307",
    Wick: "548410451818708993",
    DISBOARD: "302050872383242240",
    MyServer: "315926021457051650",
    ActivityRank: "534589798267224065",
  },
  /* Automod: webhook non in lista → messaggio cancellato (solo ID, mai il token). */
  webhooks: {
    whitelist: ["1581027522357760091"],
  },
  emojis: {
    loadingAnimatedId: meta?.emojis?.loadingAnimatedId || null,
    loadingFallbackId: meta?.emojis?.loadingFallbackId || null,
  },
  links: {
    vote: meta?.links?.vote || null,
    invite: meta?.links?.invite || null,
  },
  named: maps,
  namedEntries: catalog.entries,
  namedMulti: multi,
  namedRaw: catalog.raw,
  full: fullCatalog,
  catalogList,
  raw: {
    guilds: { main: meta.guildMain || null },
    categories: { ...(maps?.categories || {}) },
    channels: { ...(maps?.channels || {}) },
    roles: { ...(maps?.roles || {}) },
    bots: { ...(maps?.bots || {}) },
    emojis: { ...(meta?.emojis || {}) },
    links: { ...(meta?.links || {}) },
  },
  allowedPrefixCommandsChannelId: "1442569138114662490",
  /** User Discord esclusi dal resoconto **solo** Partner Manager (canale + promemoria DM). */
  resocontoExcludePmUserIds: ["295500038401163264"],
  /** Tag forum `#approvals` (articoli Blogger). */
  forumTags: {
    articoliInAttesa: "1557692303823609866",
    articoliApprovato: "1557692358055690243",
    articoliRifiutato: "1557692431284305960",
    articoliDaPubblicare: "1560263568098725938",
  },
};

try {
  /* File lives in shared/ids — Vinili/config.json is two levels up then Vinili/ */
  const config = require(path.join(__dirname, "..", "..", "Vinili", "config.json"));
  const cfgMain = String(config.mainGuildId || "").trim();
  if (/^\d{16,20}$/.test(cfgMain)) {
    ids.guilds.main = cfgMain;
    if (ids.raw?.guilds) ids.raw.guilds.main = cfgMain;
  }
} catch (err) {
  global.logger?.warn?.("[ids] config load:", err?.message || err);
}

ids.aliases = {
  categories: { ...ids.categories },
  channels: { ...ids.channels },
  roles: { ...ids.roles },
  bots: { ...ids.bots },
};

ids.aliasEntries = {
  categories: Object.fromEntries(
    Object.entries(ids.categories).map(([k, id]) => [k, { name: "", id }])
  ),
  channels: Object.fromEntries(
    Object.entries(ids.channels).map(([k, id]) => [k, { name: "", id }])
  ),
  roles: Object.fromEntries(
    Object.entries(ids.roles).map(([k, id]) => [k, { name: "", id }])
  ),
  bots: Object.fromEntries(
    Object.entries(ids.bots).map(([k, id]) => [k, { name: "", id }])
  ),
};

/** Ruoli che sbloccano il sito in manutenzione (build-time da build-site.mjs). */
ids.websiteMaintenanceBypassRoleIds = [
  ids.roles.Founder,
  ids.roles.Manager,
  ids.roles.Admin,
  ids.roles.Director,
  ids.roles.SeniorModerator,
  ids.roles.Mod,
  ids.roles.Helper,
  ids.roles.Staff,
  ids.roles.CommunityManager,
  ids.roles.PartnerManager,
];

ids.publicVoiceHubChannelIds = [
  ids.channels.vocaleDuo1,
  ids.channels.vocaleTrio1,
  ids.channels.vocaleQuad1,
  ids.channels.vocalePenta1,
  ids.channels.vocaleHexa1,
  ids.channels.vocaleSetta1,
  ids.channels.vocaleOcta1,
].map((id?) => String(id || "").trim()).filter(Boolean);

try {
  require("../../Vinili/Config/emergencyIdRemap").applyEmergencyIdRemapToIds(ids);
} catch (_) {
  try {
    require("../../Vinili/Config/emergencyRoleIdRemap").applyEmergencyRoleRemapToIds(ids);
  } catch (_) {}
}

export = ids;
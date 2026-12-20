/** Minigiochi: messaggio in chat durante una partita. */
const IDs = require("../../Config/ids") as typeof import("../../Config/ids");
const { normalizeUserAnswerText } = require("./minigameText") as typeof import("./minigameText");
const { getActivityWindowMs, getActivityScopeKey, recordActivity, canCountMessageForActivity } = require("./minigameActivity") as typeof import("./minigameActivity");
const { activeGames, isMinigameChannelClosing, isMinigameRehydrateBlocked, clearActiveGame } = require("./minigameState") as typeof import("./minigameState");
const { purgeExpiredMinigameDbState } = require("./minigameRound") as typeof import("./minigameRound");
const { getConfig } = require("./minigameConfig") as typeof import("./minigameConfig");
const { ensureTreasureHuntGame, handleTreasureHuntIncomingMessage } = require("./minigameTreasureHunt") as typeof import("./minigameTreasureHunt");
const stale = require("./minigameHandlersStale") as typeof import("./minigameHandlersStale");
const guess = require("./minigameHandlersGuess") as typeof import("./minigameHandlersGuess");
const quiz = require("./minigameHandlersQuiz") as typeof import("./minigameHandlersQuiz");
const hangman = require("./minigameHandlersHangman") as typeof import("./minigameHandlersHangman");
const culture = require("./minigameHandlersCulture") as typeof import("./minigameHandlersCulture");

const { isStaleOrInvalidActiveGame, closeStaleActiveMinigameChannel } = stale;

/** Server test con staging Star Wars attivo (testGuildForceLive): i minigiochi seguono le regole dell'evento. */
function isStarWarsStagingGuild(client?, guildId?) {
  try {
    const { isStarWarsForceLiveOnTestGuild } = require("../../../../archivio/starwars/src/Vinili/Utils/Eventi/starWarsEventConfig") as typeof import("../../../../archivio/starwars/src/Vinili/Utils/Eventi/starWarsEventConfig");
    return Boolean(isStarWarsForceLiveOnTestGuild(client, guildId));
  } catch {
    return false;
  }
}

async function handleMinigameMessage(message?, client?) {
  const baseCfg = getConfig(client);
  if (!baseCfg?.enabled) return false;
  if (!message?.guild) return false;
  if (message.author?.bot) return false;
  const chId = String(message.channelId || "");
  if (!chId) return false;

  // Round in chiusura: ignora risposte (TTL gestisce lock stantii — NON sbloccare qui)
  if (isMinigameChannelClosing(chId)) return true;

  const officialChatId = String(baseCfg.channelId || "");
  const mediaId = String(IDs.channels.media || "").trim();
  const gameHere = activeGames.get(chId);

  // Activity: solo chat (e media fuori SW). In SW contano solo messaggi di utenti smistati.
  if (!gameHere && canCountMessageForActivity(message)) {
    const swLive =
      Boolean(baseCfg.starWarsEventLive) || isStarWarsStagingGuild(client || message.client, message.guild.id);
    const inOfficialChat = chId === officialChatId;
    const inMedia = Boolean(mediaId && chId === mediaId);
    if (swLive ? inOfficialChat : inOfficialChat || inMedia) {
      let countIt = true;
      if (swLive) {
        try {
          const {
            isStarWarsSortedParticipant,
          } = require("../../../../archivio/starwars/src/Vinili/Services/Community/starWarsDiscordMinigamesService") as typeof import("../../../../archivio/starwars/src/Vinili/Services/Community/starWarsDiscordMinigamesService");
          countIt = await isStarWarsSortedParticipant(client || message.client, message.guildId, message.author?.id);
        } catch {
          countIt = false;
        }
      }
      if (countIt) {
        recordActivity(getActivityScopeKey(baseCfg), getActivityWindowMs(baseCfg), message.author?.id);
      }
    }
  }

  // Accetta risposte su QUALSIASI canale con partita attiva (swspawn / canale ufficiale)
  if (!gameHere && chId !== officialChatId) return false;

  // cfg.channelId DEVE essere il canale del messaggio, altrimenti win/close silenziosi
  const cfg = {
    ...baseCfg,
    guildId: String(message.guild.id || ""),
    channelId: chId,
    /* server test in staging (testGuildForceLive): stesse regole Star Wars del principale a evento aperto */
    starWarsEventLive: Boolean(baseCfg.starWarsEventLive) || isStarWarsStagingGuild(client || message.client, message.guild.id),
  };

  let game = gameHere;
  if (!game && chId === officialChatId) {
    game = await ensureTreasureHuntGame(client, cfg);
  }
  if (game?.type === "treasureHunt") {
    if (isStaleOrInvalidActiveGame(game)) {
      await closeStaleActiveMinigameChannel(client, cfg, chId, game, message.channel);
      return false;
    }
    if (game.hadParticipation === undefined) game.hadParticipation = false;
    game.hadParticipation = true;
    return handleTreasureHuntIncomingMessage(message, client, cfg);
  }
  if (!game) {
    if (isMinigameRehydrateBlocked(chId)) {
      await clearActiveGame(client, cfg).catch(() => { });
    } else {
      await purgeExpiredMinigameDbState(client, cfg);
    }
    return false;
  }
  if (isStaleOrInvalidActiveGame(game)) {
    await closeStaleActiveMinigameChannel(client, cfg, chId, game, message.channel);
    return false;
  }

  /* Evento SW: senza smistamento non si participa ai minigame in rotazione. Fail-closed sul gate. */
  if (cfg.starWarsEventLive) {
    try {
      const {
        isStarWarsSortedParticipant,
      } = require("../../../../archivio/starwars/src/Vinili/Services/Community/starWarsDiscordMinigamesService") as typeof import("../../../../archivio/starwars/src/Vinili/Services/Community/starWarsDiscordMinigamesService");
      const ok = await isStarWarsSortedParticipant(client || message.client, message.guildId, message.author?.id);
      if (!ok) {
        /* non smistato: solo la reazione d'errore, niente messaggio in chat */
        const { reactMinigameWrongEmoji } = require("./minigameDiscord") as typeof import("./minigameDiscord");
        await reactMinigameWrongEmoji(message).catch(() => null);
        const { noteSwClassicAttempt } = require("./minigameSwQuietClose") as typeof import("./minigameSwQuietClose");
        await noteSwClassicAttempt(client, cfg, game, message.author?.id, message.channelId, message.id).catch(() => {});
        return true;
      }
    } catch (err) {
      global.logger?.warn?.("[MINIGAMES] Star Wars sort gate failed (message); denying play", {
        guildId: message.guildId,
        userId: message.author?.id,
        err: (err as any)?.message || String(err),
      });
      return true;
    }
  }

  if (game._roundClosed || game._claiming || isMinigameChannelClosing(chId)) return true;

  if (game.hadParticipation === undefined) game.hadParticipation = false;
  game.hadParticipation = true;

  // Malus freeze SW: lista in-memory sul game; Mongo solo per malus freeze
  try {
    const uid = String(message.author?.id || "");
    const frozenIds = Array.isArray(game.frozenUserIds) ? game.frozenUserIds.map(String) : [];
    if (uid && frozenIds.includes(uid)) {
      await message.react("🧊").catch(() => null);
      if (cfg.starWarsEventLive) {
        const { noteSwClassicAttempt } = require("./minigameSwQuietClose") as typeof import("./minigameSwQuietClose");
        await noteSwClassicAttempt(client, cfg, game, uid, message.channelId, message.id).catch(() => {});
      }
      return true;
    }
    const malusId = String(game.malusId || "").toLowerCase();
    if (malusId === "hansicle" || malusId === "sospensione") {
      const { isUserFrozenForQuiz } = require("../../../../archivio/starwars/src/Vinili/Services/Community/starWarsQuizMalusService");
      if (await isUserFrozenForQuiz(uid)) {
        await message.react("🧊").catch(() => null);
        return true;
      }
    }
  } catch (_) {}

  if (game._roundClosed || game._claiming || isMinigameChannelClosing(chId)) return true;

  /* flash/memory: risposte non contano finché acceptsAt è nel futuro.
     Solo memory cancella i msg (sequenza segreta); sugli altri flash ignora senza cancellare la chat. */
  if (Number(game.acceptsAt || 0) > Date.now()) {
    if (String(game.type || "") === "memoryEmoji") {
      const { deleteMinigameMessageQuietly } = require("./minigameCooldowns") as typeof import("./minigameCooldowns");
      await deleteMinigameMessageQuietly(message);
    }
    return true;
  }

  /* freni allo spam: dopo una risposta sbagliata qualche secondo di attesa; a impiccato e numero
     una risposta ogni 5 secondi a testa (anche per chi salta la modalità lenta di Discord) */
  {
    const { minigameWrongCooldownLeft, isMinigameSlowAnswerBlocked, deleteMinigameMessageQuietly } = require("./minigameCooldowns") as typeof import("./minigameCooldowns");
    if (minigameWrongCooldownLeft(message) > 0 || isMinigameSlowAnswerBlocked(message, game)) {
      /* in attesa: il messaggio non conta e sparisce (anche da +snipe) */
      await deleteMinigameMessageQuietly(message);
      return true;
    }
  }

  const content = String(message.content || "").trim();
  const contentForGuess = normalizeUserAnswerText(content);

  const { noteSwClassicChatAttempt } = require("./minigameSwQuietClose") as typeof import("./minigameSwQuietClose");
  const guessResult = await guess.handleGuessMessage(message, client, cfg, game, content, contentForGuess);
  if (guessResult !== null) {
    await noteSwClassicChatAttempt(message, client, cfg, game, guessResult).catch(() => {});
    return guessResult;
  }
  const quizResult = await quiz.handleQuizMessage(message, client, cfg, game, content, contentForGuess);
  if (quizResult !== null) {
    await noteSwClassicChatAttempt(message, client, cfg, game, quizResult).catch(() => {});
    return quizResult;
  }
  const hangmanResult = await hangman.handleHangmanMessage(message, client, cfg, game, content, contentForGuess);
  if (hangmanResult !== null) {
    await noteSwClassicChatAttempt(message, client, cfg, game, hangmanResult).catch(() => {});
    return hangmanResult;
  }
  const cultureResult = await culture.handleCultureMessage(message, client, cfg, game, content, contentForGuess);
  if (cultureResult !== null) {
    await noteSwClassicChatAttempt(message, client, cfg, game, cultureResult).catch(() => {});
    return cultureResult;
  }
  return false;
}

export = { handleMinigameMessage };

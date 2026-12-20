/** Trova il bot: reazione sul messaggio nascosto in un canale testuale, oppure bot in vocale. */
const { ChannelType, PermissionsBitField } = require("discord.js") as typeof import("discord.js");
const { isVoiceChannelEligibleForFindBotMinigame } = require("../../Minigames/utils/findBotVoiceChannelEligibility") as typeof import("../../Minigames/utils/findBotVoiceChannelEligibility");
const { warnMinigame } = require("./minigameLog") as typeof import("./minigameLog");
const { resolveMinigamePromptAttachment } = require("./minigameImages") as typeof import("./minigameImages");
const { buildFindBotEmbed, buildFindBotButtonEmbed, buildFindBotVoiceEmbed, buildWinEmbed, resolveWinEmbedImageUrl, buildTimeoutFindBotEmbed, buildTimeoutFindBotVoiceEmbed } = require("./minigameEmbeds") as typeof import("./minigameEmbeds");
const { getChannelCached, pickRandomItem } = require("./minigameUtils") as typeof import("./minigameUtils");
const { getBotState, setBotState } = require("../../../shared/botState/botStateStore") as typeof import("../../../shared/botState/botStateStore");
const { normalizeRewardExp } = require("./minigameText") as typeof import("./minigameText");
const { activeGames, clearNoParticipationDelay, clearActiveGame, beginMinigameWinClose, endMinigameWinClose } = require("./minigameState") as typeof import("./minigameState");
const { sendMinigameRolePing } = require("./minigameRolePing") as typeof import("./minigameRolePing");
const { sendMinigameMessage } = require("./minigameDiscord") as typeof import("./minigameDiscord");
const { minigameDraftVars } = require("./minigameDraftSend") as typeof import("./minigameDraftSend");
const {
  handleExpReward,
  mergeHalloweenCandyDropIntoMessage,
  mergeStarWarsQuizRewardIntoMessage,
  winDraftExpFromAward,
  awardMinigameWinToUser,
} = require("./minigameRewards") as typeof import("./minigameRewards");
const { markSent, saveActiveGame, deleteFindMinigameRemoteMessage, sendMinigameTimeoutAndClose, scheduleMinuteHint, findBotVoiceSessionByGuild, leaveFindBotVoiceChannel } = require("./minigameRound") as typeof import("./minigameRound");
const { getConfig } = require("./minigameConfig") as typeof import("./minigameConfig");
const { shouldUseStarWarsTheme } = require("../utils/starWarsMinigameHooks") as typeof import("../utils/starWarsMinigameHooks");

const { E } = require("../../../shared/emojis/emojiCatalog") as typeof import("../../../shared/emojis/emojiCatalog");
const FIND_BOT_CLAIM_EMOJI = E.VC_Heart;
const FIND_BOT_CLAIM_EMOJI_ID = "1448672728822448141";

function findBotClaimEmojiMatches(reactionOrEmoji?) {
  const id = String(reactionOrEmoji?.emoji?.id || reactionOrEmoji?.id || "").trim();
  if (id && id === FIND_BOT_CLAIM_EMOJI_ID) return true;
  const name = String(reactionOrEmoji?.emoji?.name || reactionOrEmoji?.name || "").trim();
  if (name === "VC_Heart") return true;
  const raw = String(reactionOrEmoji?.emoji || reactionOrEmoji || "");
  return Boolean(FIND_BOT_CLAIM_EMOJI && raw.includes(FIND_BOT_CLAIM_EMOJI_ID));
}

async function seedFindBotClaimReaction(message?) {
  if (!message?.react || !FIND_BOT_CLAIM_EMOJI) return;
  await message.react(FIND_BOT_CLAIM_EMOJI).catch(() => null);
}

async function finalizeFindMinigameTimeout(client?, cfg?, mainChannelId?, mainChannel?, game?, buildTimeoutEmbed?) {
  if (!game) return;
  if (game.type === "findBot") {
    const won = await catchUpFindBotFromReactions(client, cfg, game).catch(() => false);
    if (won) return;
    if (cfg?.starWarsEventLive) {
      try {
        const guild = mainChannel?.guild;
        const hiddenChannelId = String(game.channelId || "").trim();
        const hiddenMessageId = String(game.messageId || game.gameMessageId || "").trim();
        const hiddenChannel = guild?.channels?.cache?.get(hiddenChannelId) || (await guild?.channels?.fetch?.(hiddenChannelId).catch(() => null));
        const hiddenMsg = hiddenChannel?.messages?.fetch ? await hiddenChannel.messages.fetch(hiddenMessageId).catch(() => null) : null;
        const { noteSwClassicAttempt } = require("./minigameSwQuietClose") as typeof import("./minigameSwQuietClose");
        for (const reaction of hiddenMsg?.reactions?.cache?.values?.() || []) {
          if (!findBotClaimEmojiMatches(reaction)) continue;
          const users = await reaction.users.fetch().catch(() => null);
          for (const user of users?.values?.() || []) {
            if (!user || user.bot) continue;
            await noteSwClassicAttempt(client, { ...cfg, channelId: String(mainChannelId || cfg.channelId || "") }, game, user.id, null, null);
          }
        }
      } catch (err) {
        warnMinigame(err);
      }
    }
  }
  if (game.type === "findBotVoice") {
    await leaveFindBotVoiceChannel(mainChannel?.guild?.id);
  } else {
    await deleteFindMinigameRemoteMessage(mainChannel?.guild, game);
  }
  await sendMinigameTimeoutAndClose(client, cfg, mainChannelId, mainChannel, game, buildTimeoutEmbed());
}

function scheduleFindMinigameTimeout(client?, cfg?, mainChannelId?, mainChannel?, customId?, durationMs?, buildTimeoutEmbed?) {
  const timer = setTimeout(async () => {
    const game = activeGames.get(mainChannelId);
    if (!game || game.customId !== customId) return;
    await finalizeFindMinigameTimeout(client, cfg, mainChannelId, mainChannel, game, buildTimeoutEmbed);
  }, durationMs);
  timer.unref?.();
  return timer;
}

/** Palco della serata film: mai usato per «Trova il bot». */
const MOVIE_NIGHT_STAGE_ID = "1497535199813042306";
const FIND_BOT_USED_KEY = (guildId: string) => `findBotUsedChannels.${guildId}`;

/**
 * Canali dove può nascondersi il messaggio di «Trova il bot»: canali testuali visibili a tutti e chat delle
 * vocali dove tutti possono entrare e leggere (palco cinema escluso).
 * Giro senza ripetizioni: un canale torna solo quando sono stati usati tutti (salvato su Mongo).
 */
async function pickRandomFindBotChannel(guild?, requiredRoleId?, excludeChannelId = null, excludedChannelIds = null) {
  if (!guild) return null;
  await guild.channels.fetch().catch(() => {});
  const me = guild.members.me || guild.members.cache.get(guild.client?.user?.id);
  const roleToCheck = requiredRoleId ? guild.roles.cache.get(requiredRoleId) : guild.roles.everyone;
  const excludedSet = new Set(
    [excludeChannelId, MOVIE_NIGHT_STAGE_ID].filter(Boolean).concat(Array.isArray(excludedChannelIds) ? excludedChannelIds.filter((id?) => id != null && String(id).trim()) : []),
  );
  const F = PermissionsBitField.Flags;

  const channels = guild.channels.cache.filter((channel?) => {
    const isText = channel.type === ChannelType.GuildText || channel.type === ChannelType.GuildAnnouncement;
    const isVoice = channel.type === ChannelType.GuildVoice;
    if (!isText && !isVoice) return false;
    if (excludedSet.has(channel.id)) return false;
    if (!channel.viewable) return false;
    if (me && !me.permissions?.has(F.Administrator) && !channel.permissionsFor(me)?.has([F.ViewChannel, F.SendMessages])) return false;
    const memberPerms = channel.permissionsFor(roleToCheck);
    if (!memberPerms?.has(F.ViewChannel)) return false;
    /* chat della vocale: solo se tutti possono entrare e leggere i messaggi */
    if (isVoice && !memberPerms.has([F.Connect, F.ReadMessageHistory])) return false;
    return true;
  });

  const list: any[] = Array.from(channels.values());
  if (!list.length) return null;
  const gid = String(guild.id || "");
  let used: string[] = [];
  try {
    const saved = await getBotState(FIND_BOT_USED_KEY(gid), null);
    used = Array.isArray(saved?.ids) ? saved.ids.map(String) : [];
  } catch (_) {}
  let free = list.filter((c?) => !used.includes(String(c.id)));
  if (!free.length) {
    /* giro finito: si ricomincia, ma non dall'ultimo canale usato */
    const last = used[used.length - 1];
    used = [];
    free = list.length > 1 ? list.filter((c?) => String(c.id) !== last) : list;
  }
  const picked: any = pickRandomItem(free);
  if (picked) {
    used.push(String(picked.id));
    await setBotState(FIND_BOT_USED_KEY(gid), { ids: used.slice(-500), at: new Date().toISOString() }).catch(() => null);
  }
  return picked;
}

function countHumanMembersInVoiceChannel(channel?, botUserId = "") {
  if (!channel?.members) return 0;
  const botId = String(botUserId || "");
  return channel.members.filter((member?) => !member.user?.bot && String(member.id) !== botId).size;
}

function guildVoiceBusyForFindBotMinigame(guildId?, guild = null) {
  const gid = String(guildId || "").trim();
  if (!gid || findBotVoiceSessionByGuild.has(gid)) return false;
  /* Vinili già in una vocale (radio e musica passano da Lavalink, non da qui): è occupato */
  if (String(guild?.members?.me?.voice?.channelId || "").trim()) return true;
  try {
    const { getVoiceConnection, VoiceConnectionStatus } = require("@discordjs/voice") as typeof import("@discordjs/voice");
    const conn = getVoiceConnection(gid);
    return Boolean(conn && conn.state?.status !== VoiceConnectionStatus.Destroyed);
  } catch {
    return false;
  }
}

function hasFindBotVoiceSession(guildId?, channelId = "") {
  const gid = String(guildId || "").trim();
  if (!gid) return false;
  const session = findBotVoiceSessionByGuild.get(gid);
  if (!session) return false;
  const cid = String(channelId || "").trim();
  if (!cid) return true;
  return String(session.channelId || "") === cid;
}

async function joinFindBotVoiceChannel(guild?, voiceChannel?) {
  const gid = String(guild?.id || "").trim();
  if (!gid || !voiceChannel?.id) return false;
  const { joinVoiceChannel, VoiceConnectionStatus, entersState } = require("@discordjs/voice") as typeof import("@discordjs/voice");
  await leaveFindBotVoiceChannel(gid);
  const liveGuild = guild?.voiceAdapterCreator ? guild : await guild.fetch().catch(() => guild);
  if (!liveGuild?.voiceAdapterCreator) return false;
  const channelId = String(voiceChannel.id);
  /* Pending PRIMA di join: voiceStateUpdate “bot solo in VC” altrimenti chiama leaveTtsGuild e butta fuori il minigame. */
  findBotVoiceSessionByGuild.set(gid, {
    channelId,
    connection: null,
    pending: true,
  });
  try {
    const connection = joinVoiceChannel({
      channelId,
      guildId: gid,
      adapterCreator: liveGuild.voiceAdapterCreator,
      selfDeaf: true,
      selfMute: true,
    });
    await entersState(connection, VoiceConnectionStatus.Ready, 15_000);
    findBotVoiceSessionByGuild.set(gid, {
      channelId,
      connection,
    });
    return true;
  } catch (err) {
    warnMinigame(err);
    await leaveFindBotVoiceChannel(gid);
    return false;
  }
}

async function pickRandomEmptyVoiceChannel(guild?, requiredRoleId?, excludedChannelIds = null) {
  if (!guild) return null;
  await guild.channels.fetch().catch(() => {});
  const me = guild.members.me || guild.members.cache.get(guild.client?.user?.id);
  const botUserId = String(me?.id || guild.client?.user?.id || "");
  const roleToCheck = requiredRoleId ? guild.roles.cache.get(requiredRoleId) : guild.roles.everyone;
  const client = guild.client;

  const channels = guild.channels.cache.filter((channel?) => {
    if (channel.type !== ChannelType.GuildVoice) return false;
    if (!isVoiceChannelEligibleForFindBotMinigame(channel, client, excludedChannelIds)) return false;
    if (!channel.viewable) return false;
    if (countHumanMembersInVoiceChannel(channel, botUserId) > 0) return false;
    const otherBots = channel.members?.filter((member?) => member.user?.bot && String(member.id) !== botUserId).size || 0;
    if (otherBots > 0) return false;
    if (
      me &&
      !me.permissions?.has(PermissionsBitField.Flags.Administrator) &&
      !channel.permissionsFor(me)?.has([PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.Connect])
    ) {
      return false;
    }
    const memberPerms = channel.permissionsFor(roleToCheck);
    if (!memberPerms?.has([PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.Connect])) return false;
    return true;
  });

  const list = Array.from(channels.values());
  return pickRandomItem(list);
}

/** Chi è nascosto: Vinili, oppure Caffè/Groove se Vinili era occupato in vocale. */
function findBotVoiceHiderId(guild?, game?) {
  const session = findBotVoiceSessionByGuild.get(String(guild?.id || "").trim());
  return String(session?.helperId || game?.helperId || guild?.members?.me?.id || guild?.client?.user?.id || "");
}

function resolveFindBotVoiceBotChannelId(guild?, game?) {
  const session = findBotVoiceSessionByGuild.get(String(guild?.id || "").trim());
  const fromSession = String(session?.channelId || "").trim();
  const fromGame = String(game?.channelId || game?.voiceChannelId || "").trim();
  const hiderId = findBotVoiceHiderId(guild, game);
  const fromVoice = String(guild?.voiceStates?.cache?.get(hiderId)?.channelId || "").trim();
  /* la vocale scelta per il gioco vale più di dove si trova il bot (prima: se Vinili restava nella vocale della radio,
     quella diventava la vocale da trovare, piena di gente) */
  if (fromSession || fromGame) return fromSession || fromGame;
  return fromVoice || fromSession || fromGame;
}

function syncFindBotVoiceTargetChannel(guild?, game?, channelId?) {
  const nextId = String(channelId || "").trim();
  if (!game || !nextId) return;
  const prevId = String(game.channelId || game.voiceChannelId || "").trim();
  if (prevId === nextId) return;
  game.channelId = nextId;
  game.voiceChannelId = nextId;
  const gid = String(guild?.id || "").trim();
  const session = findBotVoiceSessionByGuild.get(gid);
  if (session) session.channelId = nextId;
}

function getActiveFindBotVoiceGame(client?) {
  const cfg = getConfig(client);
  const mainChannelId = String(cfg?.channelId || "").trim();
  if (!mainChannelId) return null;
  const game = activeGames.get(mainChannelId);
  if (!game || game.type !== "findBotVoice") return null;
  return { cfg, game, mainChannelId };
}

function shouldDeferTtsLeaveForFindBotVoiceMinigame(client?, guildId?, channelId?) {
  const gid = String(guildId || "").trim();
  const cid = String(channelId || "").trim();
  /* Sessione pending/ready: copre la race join → empty-VC leave prima di activeGames.set */
  if (hasFindBotVoiceSession(gid, cid)) return true;
  const active = getActiveFindBotVoiceGame(client);
  if (!active) return false;
  if (String(active.game.guildId || "") !== gid) return false;
  const guild = client?.guilds?.cache?.get(gid) || null;
  const botVoiceId = guild
    ? resolveFindBotVoiceBotChannelId(guild, active.game)
    : String(active.game.channelId || active.game.voiceChannelId || "");
  if (!cid) return Boolean(botVoiceId);
  return String(botVoiceId || "") === cid;
}

async function startFindBotGame(client?, cfg?) {
  const channelId = cfg.channelId;
  if (!channelId) return false;
  if (activeGames.has(channelId)) return false;

  const durationMs = Math.max(60000, Number(cfg?.findBot?.durationMs || 300000));
  const rewardExp = normalizeRewardExp(cfg?.findBot?.rewardExp ?? 100);
  const requiredRoleId = cfg?.findBot?.requiredRoleId || null;
  const excludedChannelIds = cfg?.findBot?.excludedChannelIds || null;

  const mainChannel = await getChannelCached(client, channelId);
  if (!mainChannel?.guild) return false;

  let targetChannel = await pickRandomFindBotChannel(mainChannel.guild, requiredRoleId, channelId, excludedChannelIds);
  if (!targetChannel) {
    targetChannel = await pickRandomFindBotChannel(mainChannel.guild, requiredRoleId, null, excludedChannelIds);
  }
  if (!targetChannel) return false;

  const roleId = cfg.roleId;
  await sendMinigameRolePing(mainChannel, cfg, roleId);

  const { attachment: findBotAttachment } = await resolveMinigamePromptAttachment(
    cfg,
    "Trova il bot",
    ["Cerca il messaggio nascosto in un canale del server.", "Reagisci con il cuore quando lo trovi!"],
    "find_bot",
    client,
  );
  const findBotEmbed = buildFindBotEmbed(rewardExp, durationMs);
  if (findBotAttachment) findBotEmbed.setImage(`attachment://${findBotAttachment.name}`);
  const mainMessage = await sendMinigameMessage(
    mainChannel,
    { embeds: [findBotEmbed], files: findBotAttachment ? [findBotAttachment] : [] },
    { type: "findBot", kind: "start", vars: minigameDraftVars(mainChannel, { exp: rewardExp, durationMs }) },
  ).catch(() => null);

  const customId = `minigame_findbot:${Date.now()}`;
  let findBotNearImage = null;
  let findBotNearFiles = [];
  if (shouldUseStarWarsTheme(cfg)) {
    try {
      const { STAR_WARS_CLASSIC_EMBED_ART } = require("../utils/starWarsMinigameHooks") as typeof import("../utils/starWarsMinigameHooks");
      findBotNearImage = STAR_WARS_CLASSIC_EMBED_ART?.findBotNear || null;
    } catch (_) {}
    if (findBotNearImage) {
      try {
        const { fetchRawImageAttachment } = require("./minigameImages") as typeof import("./minigameImages");
        const att = await fetchRawImageAttachment(findBotNearImage, "findbot_near.jpg");
        if (att) {
          findBotNearFiles = [att];
          findBotNearImage = `attachment://${att.name}`;
        }
      } catch (_) {}
    }
  }
  /* il messaggio nascosto arriva tra 1 e 10 secondi dopo l'annuncio (non subito: troppo facile) */
  await new Promise((r) => setTimeout(r, 1000 + Math.floor(Math.random() * 9000)));
  if (activeGames.has(channelId)) return false;
  const gameMessage = await sendMinigameMessage(targetChannel, {
    embeds: [buildFindBotButtonEmbed(rewardExp, durationMs, findBotNearImage)],
    files: findBotNearFiles,
  }).catch((err?) => {
    global.logger?.error?.("[MINIGAMES] FindBot: send to target channel failed", { channelId: targetChannel.id, channelName: targetChannel.name, err: err?.message || err });
    return null;
  });
  if (!gameMessage) return false;
  await seedFindBotClaimReaction(gameMessage);

  const timeout = scheduleFindMinigameTimeout(client, cfg, channelId, mainChannel, customId, durationMs, buildTimeoutFindBotEmbed);
  const hintTimeout = await scheduleMinuteHint(client, targetChannel.id, durationMs, channelId,);

  activeGames.set(channelId, {
    type: "findBot",
    rewardExp,
    startedAt: Date.now(),
    endsAt: Date.now() + durationMs,
    timeout,
    hintTimeout,
    channelId: targetChannel.id,
    messageId: gameMessage?.id || null,
    mainMessageId: mainMessage?.id || null,
    customId,
    claimEmoji: FIND_BOT_CLAIM_EMOJI,
  });

  const saved = await saveActiveGame(client, cfg, {
    type: "findBot",
    rewardExp,
    startedAt: new Date(),
    endsAt: new Date(Date.now() + durationMs),
    targetChannelId: targetChannel.id,
    gameMessageId: gameMessage?.id || null,
    mainMessageId: mainMessage?.id || null,
    customId,
  });

  if (!saved) return false;
  markSent(channelId);

  return true;
}

async function startFindBotVoiceGame(client?, cfg?) {
  const channelId = cfg.channelId;
  if (!channelId) return false;
  if (activeGames.has(channelId)) return false;

  const durationMs = Math.max(60000, Number(cfg?.findBotVoice?.durationMs || cfg?.findBot?.durationMs || 300000));
  const rewardExp = normalizeRewardExp(cfg?.findBotVoice?.rewardExp ?? cfg?.findBot?.rewardExp ?? 100);
  const requiredRoleId = cfg?.findBotVoice?.requiredRoleId || cfg?.findBot?.requiredRoleId || null;
  const excludedChannelIds = cfg?.findBotVoice?.excludedChannelIds || cfg?.findBot?.excludedChannelIds || null;

  const mainChannel = await getChannelCached(client, channelId);
  if (!mainChannel?.guild) return false;
  const guildId = String(mainChannel.guild.id || "");
  /* Vinili già in vocale (radio, musica, TTS): si nasconde Caffè o Groove, quello libero */
  const vinileOccupato = guildVoiceBusyForFindBotMinigame(guildId, mainChannel.guild);
  const H = require("../../../shared/minigames/findBotVoiceHelper") as typeof import("../../../shared/minigames/findBotVoiceHelper");
  const helper = vinileOccupato ? await H.pickFreeFindBotVoiceHelper(mainChannel.guild) : null;
  if (vinileOccupato && !helper) return false;

  const targetVoice = await pickRandomEmptyVoiceChannel(mainChannel.guild, requiredRoleId, excludedChannelIds);
  if (!targetVoice) return false;

  if (helper) {
    const ok = await H.requestFindBotVoiceHelperJoin(mainChannel.guild, helper, targetVoice.id, Date.now() + durationMs + 60_000);
    if (!ok) return false;
    findBotVoiceSessionByGuild.set(guildId, { channelId: String(targetVoice.id), connection: null, helperId: helper.userId });
  } else {
    const joined = await joinFindBotVoiceChannel(mainChannel.guild, targetVoice);
    if (!joined) return false;
  }

  const roleId = cfg.roleId;
  await sendMinigameRolePing(mainChannel, cfg, roleId);

  const { attachment } = await resolveMinigamePromptAttachment(
    cfg,
    "Trova il bot in vocale",
    ["Il bot si è nascosto in una vocale vuota del server.", "Entra in quella vocale per vincere!"],
    "find_bot",
    client,
  );
  const introEmbed = buildFindBotVoiceEmbed(rewardExp, durationMs);
  if (attachment) introEmbed.setImage(`attachment://${attachment.name}`);
  const mainMessage = await sendMinigameMessage(
    mainChannel,
    { embeds: [introEmbed], files: attachment ? [attachment] : [] },
    { type: "findBotVoice", kind: "start", vars: minigameDraftVars(mainChannel, { exp: rewardExp, durationMs }) },
  ).catch(() => null);

  const customId = `minigame_findbotvoice:${Date.now()}`;
  const timeout = scheduleFindMinigameTimeout(
    client,
    cfg,
    channelId,
    mainChannel,
    customId,
    durationMs,
    buildTimeoutFindBotVoiceEmbed,
  );
  const hintTimeout = await scheduleMinuteHint(client, targetVoice.id, durationMs, channelId);

  activeGames.set(channelId, {
    type: "findBotVoice",
    guildId,
    rewardExp,
    startedAt: Date.now(),
    endsAt: Date.now() + durationMs,
    timeout,
    hintTimeout,
    channelId: targetVoice.id,
    voiceChannelId: targetVoice.id,
    mainMessageId: mainMessage?.id || null,
    customId,
    helperId: helper?.userId || null,
  });

  const saved = await saveActiveGame(client, cfg, {
    type: "findBotVoice",
    rewardExp,
    startedAt: new Date(),
    endsAt: new Date(Date.now() + durationMs),
    targetChannelId: targetVoice.id,
    mainMessageId: mainMessage?.id || null,
    customId,
    helperId: helper?.userId || null,
  });

  if (!saved) return false;
  markSent(channelId);
  return true;
}

async function applyFindBotMalusGate(client?, user?, game?, guild?) {
  if (!game?.malusId && !game?.swMalusAttached) return { ok: true };
  try {
    const {
      evaluateStarWarsQuizAnswerGates,
    } = require("../../../../archivio/starwars/src/Vinili/Services/Community/starWarsQuizMalusService");
    const messageLike = {
      author: user,
      client,
      guildId: guild?.id || null,
      react: async () => null,
      reply: async () => null,
    };
    const gate = await evaluateStarWarsQuizAnswerGates(messageLike, game, true);
    if (gate?.blocked || gate?.pendingTeam) return { ok: false, gate };
    if (gate?.teamReady && Array.isArray(gate.correctUserIds)) {
      game.geonosianCorrectIds = gate.correctUserIds;
    }
    return { ok: true, gate };
  } catch (_) {
    return { ok: true };
  }
}

async function consumeFindBotMalus(game?) {
  try {
    const { consumeMalusAfterGame } = require("../../../../archivio/starwars/src/Vinili/Services/Community/starWarsQuizMalusService");
    await consumeMalusAfterGame(game);
  } catch (_) {}
}

async function handleFindBotClaimWin(client?, guild?, user?, game?, cfg?, { ephemeralReply = null } = {}) {
  if (!guild || !user || user.bot || !game || game.type !== "findBot") return false;
  const winCfg = { ...cfg, guildId: String(guild.id || cfg?.guildId || "") };
  const channelId = String(winCfg.channelId || "");
  if (!channelId) return false;
  const malusGate = await applyFindBotMalusGate(client, user, game, guild);
  if (!malusGate.ok) {
    if (typeof ephemeralReply === "function") {
      await ephemeralReply(`${E.cancel} Malus attivo: non puoi reclamare ora.`).catch?.(() => null);
    }
    return false;
  }
  {
    const { minigameWinBlockReason, sendMinigameWinBlockedNotice } = require("./minigameWinLimits") as typeof import("./minigameWinLimits");
    const reason = await minigameWinBlockReason(guild.id, user.id);
    if (reason) {
      if (typeof ephemeralReply === "function") await ephemeralReply(`${E.cancel} ${reason}`).catch?.(() => null);
      else await sendMinigameWinBlockedNotice(await getChannelCached(client, channelId), user.id, reason);
      return false;
    }
  }
  clearNoParticipationDelay(channelId);
  const closed = await beginMinigameWinClose(client, winCfg, game);
  if (!closed) {
    if (typeof ephemeralReply === "function") {
      await ephemeralReply(`${E.cancel} Partita già conclusa.`).catch?.(() => null);
    }
    return false;
  }
  try {
    const award = await awardMinigameWinToUser({
      client,
      guild,
      userId: user.id,
      cfg,
      game,
      rewardExp: game.rewardExp,
      channelId: cfg.channelId || null,
    });
    const winEmbed = buildWinEmbed(
      user.id,
      award.effectiveExp,
      award.nextTotal,
      award.details,
      await resolveWinEmbedImageUrl(winCfg, user.id),
    );
    const mainChannel = await getChannelCached(client, cfg.channelId);
    if (mainChannel) {
      const draftExp = winDraftExpFromAward(award, award.effectiveExp, award.nextTotal);
      await sendMinigameMessage(
        mainChannel,
        mergeStarWarsQuizRewardIntoMessage(
          mergeHalloweenCandyDropIntoMessage({ embeds: [winEmbed] }, award, user.id),
          award,
          user.id,
        ),
        {
          type: "findBot",
          kind: "win",
          vars: minigameDraftVars(mainChannel, {
            user: `<@${user.id}>`,
            exp: draftExp.exp,
            total: draftExp.total,
            streak: award.details?.newStreak ?? (award as any).newStreak ?? 1,
          }),
          mentionUserId: user.id,
        },
      ).catch(() => {});
    }
    if (typeof ephemeralReply === "function") {
      await ephemeralReply(`${E.VC_Events} Hai vinto!`).catch?.(() => null);
    }
    if (award.member) {
      await handleExpReward(client, award.member, award.nextTotal);
    }
    try {
      await deleteFindMinigameRemoteMessage(guild, game);
    } catch (err) {
      warnMinigame(err);
    }
    await consumeFindBotMalus(game);
    return true;
  } catch (err) {
    warnMinigame(err);
    return false;
  } finally {
    await clearActiveGame(client, winCfg, game).catch(() => {});
    endMinigameWinClose(channelId);
  }
}

async function catchUpFindBotFromReactions(client?, cfg?, game?) {
  if (!client || !cfg || !game || game.type !== "findBot") return false;
  const targetChannelId = String(game.channelId || "").trim();
  const messageId = String(game.messageId || "").trim();
  if (!targetChannelId || !messageId) return false;
  const channel =
    client.channels.cache.get(targetChannelId) ||
    (await client.channels.fetch(targetChannelId).catch(() => null));
  if (!channel?.messages?.fetch) return false;
  const msg = await channel.messages.fetch(messageId).catch(() => null);
  if (!msg?.reactions?.cache) return false;
  const reaction =
    [...(msg.reactions.cache.values() || [])].find((row?) => findBotClaimEmojiMatches(row)) || null;
  if (!reaction) return false;
  const users = await reaction.users.fetch().catch(() => null);
  if (!users?.size) return false;
  const claimants = [...users.values()]
    .filter((u?) => u && !u.bot)
    .sort((a?, b?) => String(a.id).localeCompare(String(b.id)));
  for (const user of claimants) {
    if (cfg.starWarsEventLive) {
      try {
        const {
          isStarWarsSortedParticipant,
        } = require("../../../../archivio/starwars/src/Vinili/Services/Community/starWarsDiscordMinigamesService") as typeof import("../../../../archivio/starwars/src/Vinili/Services/Community/starWarsDiscordMinigamesService");
        const ok = await isStarWarsSortedParticipant(client, msg.guildId || cfg.guildId, user.id);
        if (!ok) continue;
      } catch (_) {}
    }
    const guild = msg.guild || channel.guild;
    const won = await handleFindBotClaimWin(client, guild, user, game, cfg);
    if (won) {
      global.logger?.info?.(`[MINIGAMES] FindBot catch-up win from ${user.id}`);
      return true;
    }
  }
  return false;
}

async function handleFindBotVoiceWin(client?, guild?, member?, game?, cfg?) {
  const winCfg = { ...cfg, guildId: String(guild?.id || cfg?.guildId || "") };
  const channelId = String(winCfg.channelId || "");
  if (!channelId || !member?.user || member.user.bot) return false;
  const malusGate = await applyFindBotMalusGate(client, member.user, game, guild);
  if (!malusGate.ok) return false;
  {
    const { minigameWinBlockReason, sendMinigameWinBlockedNotice } = require("./minigameWinLimits") as typeof import("./minigameWinLimits");
    const reason = await minigameWinBlockReason(guild?.id, member.user.id);
    if (reason) {
      await sendMinigameWinBlockedNotice(await getChannelCached(client, channelId), member.user.id, reason);
      return false;
    }
  }
  clearNoParticipationDelay(channelId);
  const closed = await beginMinigameWinClose(client, winCfg, game);
  if (!closed) return false;
  try {
    const award = await awardMinigameWinToUser({
      client,
      guild,
      userId: member.id,
      cfg,
      game,
      rewardExp: game.rewardExp,
      channelId,
    });
    const winEmbed = buildWinEmbed(
      member.id,
      award.effectiveExp,
      award.nextTotal,
      award.details,
      await resolveWinEmbedImageUrl(cfg, member.id),
    );
    const mainChannel = await getChannelCached(client, channelId);
    if (mainChannel) {
      await sendMinigameMessage(
        mainChannel,
        mergeStarWarsQuizRewardIntoMessage(
          mergeHalloweenCandyDropIntoMessage(
            {
              content: `${member}`,
              embeds: [winEmbed],
            },
            award,
            member.id,
          ),
          award,
          member.id,
        ),
        {
          type: "findBotVoice",
          kind: "win",
          vars: minigameDraftVars(mainChannel, {
            user: `<@${member.id}>`,
            ...winDraftExpFromAward(award, award.effectiveExp, award.nextTotal),
            streak: award.details?.newStreak ?? (award as any).newStreak ?? 1,
          }),
          mentionUserId: member.id,
        },
      ).catch(() => {});
    }
    if (award.member) {
      await handleExpReward(client, award.member, award.nextTotal);
    }
    await consumeFindBotMalus(game);
    return true;
  } catch (err) {
    warnMinigame(err);
    return false;
  } finally {
    await leaveFindBotVoiceChannel(guild.id);
    await clearActiveGame(client, winCfg, game).catch(() => {});
    endMinigameWinClose(channelId);
  }
}

export = {
  FIND_BOT_CLAIM_EMOJI,
  FIND_BOT_CLAIM_EMOJI_ID,
  findBotClaimEmojiMatches,
  seedFindBotClaimReaction,
  scheduleFindMinigameTimeout,
  pickRandomFindBotChannel,
  joinFindBotVoiceChannel,
  resolveFindBotVoiceBotChannelId,
  syncFindBotVoiceTargetChannel,
  getActiveFindBotVoiceGame,
  findBotVoiceHiderId,
  shouldDeferTtsLeaveForFindBotVoiceMinigame,
  startFindBotGame,
  startFindBotVoiceGame,
  handleFindBotClaimWin,
  catchUpFindBotFromReactions,
  handleFindBotVoiceWin,
};

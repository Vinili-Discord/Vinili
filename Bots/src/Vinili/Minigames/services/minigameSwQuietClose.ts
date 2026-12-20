/** Evento SW: chiusura silenziosa se il minigioco non è stato risolto e ha risposto al massimo una persona. */
const { minigameStateFindOneAndUpdate, minigameStateFindOneLean } = require("../../../shared/botState/domainStatesStore") as typeof import("../../../shared/botState/domainStatesStore");
const { warnMinigame } = require("./minigameLog") as typeof import("./minigameLog");

const ATTEMPT_MESSAGE_CAP = 120;

function uniqueIds(values?) {
  const out = [];
  const seen = new Set();
  for (const raw of Array.isArray(values) ? values : []) {
    const id = String(raw || "").trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

function attemptMessageKey(channelId?, messageId?) {
  const ch = String(channelId || "").trim();
  const mid = String(messageId || "").trim();
  if (!ch || !mid) return "";
  return `${ch}:${mid}`;
}

function swAttemptUserCount(game?) {
  return uniqueIds(game?.swAttemptUserIds).length;
}

function shouldQuietCloseStarWarsMinigame(cfg?, game?) {
  if (!cfg?.starWarsEventLive || !game) return false;
  return swAttemptUserCount(game) <= 1;
}

function rememberSwAttempt(game?, userId?, channelId?, messageId?) {
  if (!game || typeof game !== "object") return false;
  const uid = String(userId || "").trim();
  if (!uid) return false;
  const users = uniqueIds(game.swAttemptUserIds);
  if (!users.includes(uid)) users.push(uid);
  game.swAttemptUserIds = users;
  const key = attemptMessageKey(channelId, messageId);
  const messages = uniqueIds(game.swAttemptMessages);
  if (key && !messages.includes(key) && messages.length < ATTEMPT_MESSAGE_CAP) messages.push(key);
  game.swAttemptMessages = messages;
  game.hadParticipation = true;
  return true;
}

async function persistSwAttempts(client?, cfg?, game?) {
  const channelId = String(cfg?.channelId || "").trim();
  const guildId = String(cfg?.guildId || "").trim();
  if (!channelId || !guildId || !game) return;
  try {
    const prev = await minigameStateFindOneLean({ guildId, channelId }).catch(() => null);
    const swAttemptUserIds = uniqueIds([...(prev?.swAttemptUserIds || []), ...(game.swAttemptUserIds || [])]);
    const swAttemptMessages = uniqueIds([...(prev?.swAttemptMessages || []), ...(game.swAttemptMessages || [])]).slice(0, ATTEMPT_MESSAGE_CAP);
    const swHintMessages = uniqueIds([...(prev?.swHintMessages || []), ...(game.swHintMessages || [])]).slice(0, 20);
    game.swAttemptUserIds = swAttemptUserIds;
    game.swAttemptMessages = swAttemptMessages;
    game.swHintMessages = swHintMessages;
    await minigameStateFindOneAndUpdate(
      { guildId, channelId },
      { $set: { swAttemptUserIds, swAttemptMessages, swHintMessages } },
    );
  } catch (err) {
    warnMinigame(err);
  }
}

function collectMessageText(node?, out = []) {
  if (!node) return out;
  if (Array.isArray(node)) {
    for (const item of node) collectMessageText(item, out);
    return out;
  }
  if (typeof node !== "object") return out;
  for (const key of ["content", "title", "description", "text"]) {
    const value = node[key];
    if (typeof value === "string" && value.trim()) out.push(value);
  }
  if (node.data && typeof node.data === "object") collectMessageText(node.data, out);
  if (node.embeds) collectMessageText(node.embeds, out);
  if (node.components) collectMessageText(node.components, out);
  return out;
}

function messageLooksLikeMinigameHint(message?) {
  const text = collectMessageText(message).join("\n");
  return /Indizio/.test(text) || /Più alto!|Più basso!|Dopo!|Prima!/.test(text);
}

async function noteSwHintMessage(client?, channel?, sent?) {
  const messageId = String(sent?.id || "").trim();
  const channelId = String(channel?.id || sent?.channelId || "").trim();
  if (!messageId || !channelId) return;
  let starWarsEventLive = false;
  try {
    const { getConfig } = require("./minigameConfig") as typeof import("./minigameConfig");
    starWarsEventLive = Boolean(getConfig(client || channel?.client)?.starWarsEventLive);
  } catch (_) {}
  if (!starWarsEventLive) return;
  const { activeGames } = require("./minigameState") as typeof import("./minigameState");
  let gameChannelId = "";
  let game = activeGames.get(channelId) || null;
  if (game) gameChannelId = channelId;
  if (!game) {
    for (const [key, row] of activeGames.entries()) {
      if (String(row?.channelId || "") === channelId || String(key) === channelId) {
        game = row;
        gameChannelId = String(key);
        break;
      }
    }
  }
  if (!game || !gameChannelId) return;
  const hints = uniqueIds(game.swHintMessages);
  const key = attemptMessageKey(channelId, messageId);
  if (key && !hints.includes(key)) hints.push(key);
  game.swHintMessages = hints;
  const guildId = String(channel?.guild?.id || game.guildId || "").trim();
  await persistSwAttempts(client, { channelId: gameChannelId, guildId }, game);
}

async function noteSwClassicAttempt(client?, cfg?, game?, userId?, channelId?, messageId?) {
  if (!cfg?.starWarsEventLive || !game) return;
  if (!rememberSwAttempt(game, userId, channelId, messageId)) return;
  await persistSwAttempts(client, cfg, game);
}

async function classicMessageWasAttempt(message?, client?, handlerResult?) {
  if (handlerResult === true) return true;
  const fresh = await message?.fetch?.().catch(() => null);
  if (!fresh) return true;
  const botId = String(client?.user?.id || message?.client?.user?.id || "").trim();
  for (const reaction of fresh.reactions?.cache?.values?.() || []) {
    if (reaction?.me) return true;
    if (botId && reaction?.users?.cache?.has?.(botId)) return true;
  }
  return false;
}

async function noteSwClassicChatAttempt(message?, client?, cfg?, game?, handlerResult?) {
  if (!cfg?.starWarsEventLive || !game || !message) return;
  if (game.type === "findBot" || game.type === "findBotVoice") return;
  const wasAttempt = await classicMessageWasAttempt(message, client, handlerResult);
  if (!wasAttempt) return;
  await noteSwClassicAttempt(
    client,
    { ...cfg, guildId: String(message.guildId || cfg.guildId || ""), channelId: String(cfg.channelId || message.channelId || "") },
    game,
    message.author?.id,
    message.channelId,
    message.id,
  );
}

function attachPersistedSwAttempts(game?, state?) {
  if (!game || typeof game !== "object") return game;
  if (!Array.isArray(game.swAttemptUserIds) || !game.swAttemptUserIds.length) {
    game.swAttemptUserIds = uniqueIds(state?.swAttemptUserIds);
  }
  if (!Array.isArray(game.swAttemptMessages) || !game.swAttemptMessages.length) {
    game.swAttemptMessages = uniqueIds(state?.swAttemptMessages);
  }
  if (!Array.isArray(game.swHintMessages) || !game.swHintMessages.length) {
    game.swHintMessages = uniqueIds(state?.swHintMessages);
  }
  if (!game.startedAt && state?.startedAt) game.startedAt = state.startedAt;
  if (!game.gameMessageId && state?.gameMessageId) game.gameMessageId = String(state.gameMessageId);
  if (!game.mainMessageId && state?.mainMessageId) game.mainMessageId = String(state.mainMessageId);
  if (!game.messageId && state?.gameMessageId) game.messageId = String(state.gameMessageId);
  if (!game.channelId && state?.targetChannelId) game.channelId = String(state.targetChannelId);
  return game;
}

async function deleteChannelMessage(client?, channelId?, messageId?) {
  const chId = String(channelId || "").trim();
  const mid = String(messageId || "").trim();
  if (!client || !chId || !mid) return;
  const channel = client.channels?.cache?.get(chId) || (await client.channels?.fetch?.(chId).catch(() => null));
  if (!channel?.messages?.fetch) return;
  const msg = await channel.messages.fetch(mid).catch(() => null);
  if (msg?.deletable) await msg.delete().catch(() => null);
}

async function deleteNearbyRolePing(channel?, spawnMessageId?) {
  const spawnId = String(spawnMessageId || "").trim();
  if (!channel?.messages?.fetch || !spawnId) return;
  const batch = await channel.messages.fetch({ limit: 15, before: spawnId }).catch(() => null);
  if (!batch?.size) return;
  const botId = String(channel.client?.user?.id || "").trim();
  for (const msg of batch.values()) {
    if (botId && String(msg.author?.id || "") !== botId) continue;
    if (!/^<@&\d{5,}>$/.test(String(msg.content || "").trim())) continue;
    if (msg.deletable) await msg.delete().catch(() => null);
  }
}

async function deleteRoundHintMessages(client?, channelIds?, game?) {
  const startedRaw = game?.startedAt;
  const startedMs = startedRaw instanceof Date ? startedRaw.getTime() : Number(startedRaw) || Date.parse(String(startedRaw || ""));
  const botId = String(client?.user?.id || "").trim();
  for (const channelId of uniqueIds(channelIds)) {
    const channel = client?.channels?.cache?.get(channelId) || (await client?.channels?.fetch?.(channelId).catch(() => null));
    if (!channel?.messages?.fetch) continue;
    const batch = await channel.messages.fetch({ limit: 50 }).catch(() => null);
    if (!batch?.size) continue;
    for (const msg of batch.values()) {
      if (botId && String(msg.author?.id || "") !== botId) continue;
      if (Number.isFinite(startedMs) && startedMs > 0 && Number(msg.createdTimestamp || 0) + 2000 < startedMs) continue;
      if (!messageLooksLikeMinigameHint(msg)) continue;
      if (msg.deletable) await msg.delete().catch(() => null);
    }
  }
}

async function deleteBotRepliesToAttempts(client?, attemptKeys?) {
  const byChannel = new Map();
  for (const key of uniqueIds(attemptKeys)) {
    const [channelId, messageId] = String(key).split(":");
    if (!channelId || !messageId) continue;
    if (!byChannel.has(channelId)) byChannel.set(channelId, new Set());
    byChannel.get(channelId).add(messageId);
  }
  for (const [channelId, messageIds] of byChannel.entries()) {
    const channel = client?.channels?.cache?.get(channelId) || (await client?.channels?.fetch?.(channelId).catch(() => null));
    if (!channel?.messages?.fetch) continue;
    const batch = await channel.messages.fetch({ limit: 50 }).catch(() => null);
    if (!batch?.size) continue;
    const botId = String(client?.user?.id || "").trim();
    for (const msg of batch.values()) {
      if (botId && String(msg.author?.id || "") !== botId) continue;
      const refId = String(msg.reference?.messageId || msg.reference?.message_id || "").trim();
      if (!refId || !messageIds.has(refId)) continue;
      if (msg.deletable) await msg.delete().catch(() => null);
    }
  }
}

async function quietCloseStarWarsClassicRound(client?, cfg?, channel?, game?) {
  const mainChannelId = String(cfg?.channelId || channel?.id || "").trim();
  const mainChannel = channel?.messages?.fetch ? channel : null;
  const spawnId = String(game?.mainMessageId || game?.gameMessageId || game?.messageId || game?.promptMessageId || "").trim();
  const spawnChannelId = String(game?.type === "findBot" || game?.type === "findBotVoice" ? mainChannelId : mainChannelId).trim();
  if (mainChannel && spawnId) await deleteNearbyRolePing(mainChannel, spawnId);
  try {
    const { deleteOrphanMinigameRolePing } = require("./minigameRolePing") as typeof import("./minigameRolePing");
    if (mainChannel) await deleteOrphanMinigameRolePing(mainChannel).catch(() => false);
  } catch (err) {
    warnMinigame(err);
  }

  const spawnIds = uniqueIds([game?.mainMessageId, game?.gameMessageId, game?.messageId, game?.promptMessageId]);
  for (const mid of spawnIds) {
    await deleteChannelMessage(client, spawnChannelId, mid);
  }
  const remoteChannelId = String(game?.channelId || game?.targetChannelId || "").trim();
  const remoteMessageId = String(game?.messageId || game?.gameMessageId || "").trim();
  if (remoteChannelId && remoteMessageId && remoteChannelId !== spawnChannelId) {
    await deleteChannelMessage(client, remoteChannelId, remoteMessageId);
  }

  for (const key of uniqueIds(game?.swAttemptMessages)) {
    const [channelId, messageId] = String(key).split(":");
    await deleteChannelMessage(client, channelId, messageId);
  }
  for (const key of uniqueIds(game?.swHintMessages)) {
    const [channelId, messageId] = String(key).split(":");
    await deleteChannelMessage(client, channelId, messageId);
  }
  await deleteBotRepliesToAttempts(client, game?.swAttemptMessages);
  await deleteRoundHintMessages(
    client,
    [mainChannelId, remoteChannelId, ...(uniqueIds(game?.swHintMessages).map((key) => String(key).split(":")[0]))],
    game,
  );
}

export = {
  shouldQuietCloseStarWarsMinigame,
  noteSwClassicAttempt,
  noteSwClassicChatAttempt,
  noteSwHintMessage,
  attachPersistedSwAttempts,
  quietCloseStarWarsClassicRound,
};

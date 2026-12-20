/** Minigiochi: indizi e aggiornamento della partita in corso. */
const { buildHangmanBoardAttachment } = require("./minigameImages") as typeof import("./minigameImages");
const { buildHangmanEmbed, buildMinuteHintEmbed, buildGenericHintEmbed } = require("./minigameEmbeds") as typeof import("./minigameEmbeds");
const { getChannelCached } = require("./minigameUtils") as typeof import("./minigameUtils");
const { sendMinigameMessage, editMinigameRoundImage } = require("./minigameDiscord") as typeof import("./minigameDiscord");

function shouldRevealHangmanSolutionOnBoard(cfg?, game?, channelId = "") {
  if (!game || game.type !== "hangman") return false;
  return true;
}

async function revealHangmanSolutionBoard(channelOrMessage?, game?, cfg = null) {
  if (!game || game.type !== "hangman") return;
  const word = String(game.word || "").trim();
  if (!word) return;
  const fullWordShown = word.split("").join(" ");
  const messageLike =
    channelOrMessage?.channel
      ? channelOrMessage
      : { channel: channelOrMessage, client: channelOrMessage?.client || null };
  if (!messageLike.channel) return;
  if (cfg && !shouldRevealHangmanSolutionOnBoard(cfg, game, messageLike.channel.id)) return;
  await updateHangmanBoardMessage(messageLike, game, fullWordShown);
}

async function updateHangmanBoardMessage(message?, game?, shownWord?) {
  const channel = message.channel;
  const gameMsg = game.gameMessageId && channel
    ? await channel.messages.fetch(game.gameMessageId).catch(() => null)
    : null;
  if (!gameMsg) return;
  const hmMax = Math.max(3, Number(game.maxMisses || 5));
  const hangmanSolvedAttachment = await buildHangmanBoardAttachment(
    game,
    [shownWord, `Max ${hmMax} errori a testa`],
    message.client,
    "",
  );
  const endsRaw = game?.endsAt;
  const endsMs = endsRaw instanceof Date ? endsRaw.getTime() : Number(endsRaw);
  const remainingMs = Number.isFinite(endsMs) && endsMs > 0 ? Math.max(1000, endsMs - Date.now()) : 60_000;
  const hangmanSolvedEmbed = buildHangmanEmbed(game.rewardExp, remainingMs);
  if (hangmanSolvedAttachment) {
    hangmanSolvedEmbed.setImage(`attachment://${hangmanSolvedAttachment.name}`);
  }
  await editMinigameRoundImage(gameMsg, {
    attachment: hangmanSolvedAttachment,
    embed: hangmanSolvedEmbed,
  });
}

async function scheduleMinuteHint(client?, hintChannelId?, durationMs?, channelId?, hintBeforeExpiryMs = 60 * 1000) {
  if (!hintChannelId || !durationMs || durationMs <= 60 * 1000) return null;
  const mainChannel = await getChannelCached(client, channelId);
  if (!mainChannel) return null;
  const beforeMs = Math.max(60 * 1000, Math.min(durationMs - 30 * 1000, Math.floor(Number(hintBeforeExpiryMs) || 60 * 1000)));
  const delay = durationMs - beforeMs;
  if (delay < 5 * 1000) return null;
  const timer = setTimeout(async () => {
    const sent = await sendMinigameMessage(mainChannel, { embeds: [buildMinuteHintEmbed(hintChannelId)] })
      .catch(() => null);
    try {
      const { noteSwHintMessage } = require("./minigameSwQuietClose") as typeof import("./minigameSwQuietClose");
      await noteSwHintMessage(client, mainChannel, sent);
    } catch (_) {}
  }, delay);
  timer.unref?.();
  return timer;
}

async function scheduleGenericHint(client?, channelId?, durationMs?, hintText?) {
  if (!channelId || !durationMs || durationMs <= 60 * 1000 || !hintText)
    return null;
  const channel = await getChannelCached(client, channelId);
  if (!channel) return null;
  const delay = durationMs - 60 * 1000;
  const timer = setTimeout(async () => {
    const sent = await sendMinigameMessage(channel, { embeds: [buildGenericHintEmbed(hintText)] })
      .catch(() => null);
    try {
      const { noteSwHintMessage } = require("./minigameSwQuietClose") as typeof import("./minigameSwQuietClose");
      await noteSwHintMessage(client, channel, sent);
    } catch (_) {}
  }, delay);
  timer.unref?.();
  return timer;
}

export = {
  shouldRevealHangmanSolutionOnBoard,
  revealHangmanSolutionBoard,
  updateHangmanBoardMessage,
  scheduleMinuteHint,
  scheduleGenericHint,
};

const IDs = require("../../Config/ids") as typeof import("../../Config/ids");
const { sendRepostRoulette, isRepostDisabledInGuild } = require("./repostService") as typeof import("./repostService");
const { isMultiGuildLayerEnabled } = require("../../../MultiGuild/core/env") as typeof import("../../../MultiGuild/core/env");
const { isViniliProtectedGuild } = require("../../../MultiGuild/core/viniliProtectedGuilds") as typeof import("../../../MultiGuild/core/viniliProtectedGuilds");
const { canInvokePrefixCommand } = require("../../../MultiGuild/core/accessPolicy") as typeof import("../../../MultiGuild/core/accessPolicy");
const { resolveRouletteChannelId } = require("../utils/Quote/repostRoulettePostChannel") as typeof import("../utils/Quote/repostRoulettePostChannel");
const { isChatHubMinigameActive } = require("../../../shared/discord/chatHubMinigameGate") as typeof import("../../../shared/discord/chatHubMinigameGate");
const { isChatHubChannelAlive } = require("../../../shared/discord/chatHubRecentActivity") as typeof import("../../../shared/discord/chatHubRecentActivity");
const {
  CHAT_HUB_SOURCES,
  CHAT_HUB_KINDS,
  DEFAULT_CROSS_BOT_GAP_MS,
  DEFAULT_SAME_BOT_GAP_MS,
  DEFAULT_AFTER_MINIGAME_GAP_MS,
  recordChatHubBotPost,
  extendChatHubQuietForMs,
  msUntilChatHubAllowsPost,
  claimChatHubSlot,
} = require("../../../shared/discord/chatHubBotPacing") as typeof import("../../../shared/discord/chatHubBotPacing");

const AFTER_MINIGAME_DELAY_MS = Math.max(
  90_000,
  Number(process.env.VC_REPOST_ROULETTE_AFTER_MINIGAME_MS || DEFAULT_AFTER_MINIGAME_GAP_MS),
);
const MIN_GAP_BETWEEN_REPOSTS_MS = Math.max(
  45 * 60 * 1000,
  Number(process.env.VC_REPOST_ROULETTE_MIN_GAP_MS || 45 * 60 * 1000),
);
const CHAT_HUB_CROSS_BOT_GAP_MS = Math.max(
  3 * 60 * 1000,
  Number(process.env.VC_CHAT_HUB_CROSS_BOT_GAP_MS || DEFAULT_CROSS_BOT_GAP_MS),
);
const CHAT_HUB_SAME_BOT_GAP_MS = Math.max(
  60_000,
  Number(process.env.VC_CHAT_HUB_SAME_BOT_GAP_MS || DEFAULT_SAME_BOT_GAP_MS),
);
const REPOST_RETRY_MS = Math.max(60_000, Number(process.env.VC_REPOST_ROULETTE_RETRY_MS || 90_000));
const REPOST_MAX_ATTEMPTS = Math.max(1, Math.min(8, Number(process.env.VC_REPOST_ROULETTE_MAX_ATTEMPTS || 5)));

const pendingByChannel = new Map();
const lastRepostAtByChannel = new Map();

function shouldRunRepostRouletteForGuild(guildId?) {
  const gid = String(guildId || "").trim();
  if (!gid || isRepostDisabledInGuild(gid)) return false;
  if (!resolveRouletteChannelId(gid)) return false;
  if (!isMultiGuildLayerEnabled() || isViniliProtectedGuild(gid)) return true;
  const gate = canInvokePrefixCommand(gid, "utility");
  if (!gate.managed) return true;
  return Boolean(gate.ok);
}

function isMainChatHubChannel(channelId?) {
  const id = String(channelId || "").trim();
  if (!id) return false;
  const chatId = String(IDs.channels?.chat || "").trim();
  const rouletteId = String(IDs.channels?.repostRoulette || "").trim();
  return id === chatId || (rouletteId && id === rouletteId);
}

function isMinigameChannelBusyInProcess(channelId?) {
  try {
    const { isMinigameChannelBusy } = require("../../Minigames/services/minigameService") as typeof import("../../Minigames/services/minigameService");
    return Boolean(isMinigameChannelBusy(channelId));
  } catch {
    return false;
  }
}

function canSendRepostNow(channelId?) {
  const last = Number(lastRepostAtByChannel.get(String(channelId || "")) || 0);
  if (!last) return true;
  return Date.now() - last >= MIN_GAP_BETWEEN_REPOSTS_MS;
}

async function dispatchRepostRoulette(client?, guildId?, channelId?) {
  if (!client || !shouldRunRepostRouletteForGuild(guildId)) return false;
  if (!isMainChatHubChannel(channelId)) return false;
  if (!canSendRepostNow(channelId)) return false;
  if (isMinigameChannelBusyInProcess(channelId)) return false;
  if (await isChatHubMinigameActive(guildId, channelId)) return false;
  if (!(await isChatHubChannelAlive(client, channelId))) return false;

  const slotOk = await claimChatHubSlot(channelId, {
    kind: CHAT_HUB_KINDS.REPOST,
    source: CHAT_HUB_SOURCES.VINILI,
    crossBotGapMs: CHAT_HUB_CROSS_BOT_GAP_MS,
    sameBotGapMs: CHAT_HUB_SAME_BOT_GAP_MS,
    kindGapMs: MIN_GAP_BETWEEN_REPOSTS_MS,
    afterKindGaps: { [CHAT_HUB_KINDS.MINIGAME]: AFTER_MINIGAME_DELAY_MS },
    maxWaitMs: 12 * 60 * 1000,
    pollMs: 20_000,
  });
  if (!slotOk) return false;
  if (isMinigameChannelBusyInProcess(channelId)) return false;
  if (await isChatHubMinigameActive(guildId, channelId)) return false;
  if (!(await isChatHubChannelAlive(client, channelId))) return false;

  const sent = await sendRepostRoulette(client, guildId).catch(() => false);
  if (sent) {
    lastRepostAtByChannel.set(String(channelId), Date.now());
    recordChatHubBotPost(channelId, CHAT_HUB_SOURCES.VINILI, CHAT_HUB_KINDS.REPOST);
  }
  return Boolean(sent);
}

function clearPendingRepost(channelId?) {
  const cid = String(channelId || "").trim();
  const prev = pendingByChannel.get(cid);
  if (prev) clearTimeout(prev);
  pendingByChannel.delete(cid);
}

function scheduleRepostAttempt(client?, guildId?, channelId?, delayMs?, attempt?) {
  const gid = String(guildId || "").trim();
  const cid = String(channelId || "").trim();
  if (!client || !gid || !cid) return;
  clearPendingRepost(cid);
  const wait = Math.max(5_000, Math.floor(Number(delayMs) || 0));
  const timer = setTimeout(() => {
    pendingByChannel.delete(cid);
    void (async () => {
      if (!shouldRunRepostRouletteForGuild(gid) || !isMainChatHubChannel(cid)) return;
      if (!(await isChatHubChannelAlive(client, cid))) return;
      const busy =
        isMinigameChannelBusyInProcess(cid) || (await isChatHubMinigameActive(gid, cid));
      if (busy) {
        if (attempt < REPOST_MAX_ATTEMPTS) {
          extendChatHubQuietForMs(cid, REPOST_RETRY_MS);
          scheduleRepostAttempt(client, gid, cid, REPOST_RETRY_MS, attempt + 1);
        }
        return;
      }
      const gapWait = msUntilChatHubAllowsPost(cid, CHAT_HUB_SOURCES.VINILI, {
        kind: CHAT_HUB_KINDS.REPOST,
        crossBotGapMs: CHAT_HUB_CROSS_BOT_GAP_MS,
        sameBotGapMs: CHAT_HUB_SAME_BOT_GAP_MS,
        kindGapMs: MIN_GAP_BETWEEN_REPOSTS_MS,
        afterKindGaps: { [CHAT_HUB_KINDS.MINIGAME]: AFTER_MINIGAME_DELAY_MS },
      });
      if (gapWait > 0) {
        if (attempt < REPOST_MAX_ATTEMPTS) {
          scheduleRepostAttempt(client, gid, cid, gapWait, attempt + 1);
        }
        return;
      }
      const sent = await dispatchRepostRoulette(client, gid, cid);
      if (!sent && attempt < REPOST_MAX_ATTEMPTS) {
        scheduleRepostAttempt(client, gid, cid, REPOST_RETRY_MS, attempt + 1);
      }
    })().catch((err?) => {
      global.logger?.warn?.("[REPOST ROULETTE] deferred:", err?.message || err);
    });
  }, wait);
  if (typeof timer.unref === "function") timer.unref();
  pendingByChannel.set(cid, timer);
}

function scheduleRepostRouletteAfterMinigame(client?, guildId?, channelId?) {
  const gid = String(guildId || "").trim();
  const cid = String(channelId || "").trim();
  if (!client || !gid || !cid || !isMainChatHubChannel(cid)) return;
  if (!shouldRunRepostRouletteForGuild(gid)) return;
  extendChatHubQuietForMs(cid, AFTER_MINIGAME_DELAY_MS);
  scheduleRepostAttempt(client, gid, cid, AFTER_MINIGAME_DELAY_MS, 0);
}

export = {
  scheduleRepostRouletteAfterMinigame,
};
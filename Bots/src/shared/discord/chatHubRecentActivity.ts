/** Chat hub: la chat è viva solo se ci sono messaggi umani recenti, non solo traffico bot. */
const ACTIVITY_WINDOW_MS = Math.max(
  5 * 60 * 1000,
  Number(process.env.VC_CHAT_HUB_LIVE_WINDOW_MS || 12 * 60 * 1000) || 12 * 60 * 1000,
);
const MIN_HUMAN_MESSAGES = Math.max(1, Number(process.env.VC_CHAT_HUB_LIVE_MIN_MESSAGES || 5) || 5);
const MIN_UNIQUE_USERS = Math.max(1, Number(process.env.VC_CHAT_HUB_LIVE_MIN_USERS || 2) || 2);
const MAX_SILENCE_MS = Math.max(
  2 * 60 * 1000,
  Number(process.env.VC_CHAT_HUB_LIVE_MAX_SILENCE_MS || 8 * 60 * 1000) || 8 * 60 * 1000,
);
const CACHE_MS = 25_000;
const MARKER_LOOKBACK_MS = 10 * 60 * 1000;
const MAX_ROUND_MS = 12 * 60 * 1000;
const AFTER_END_GRACE_MS = 15_000;
const cache = new Map();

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
  if (node.fields) collectMessageText(node.fields, out);
  return out;
}

function messageText(message?) {
  return collectMessageText(message).join("\n");
}

function isHumanChatMessage(message?) {
  if (!message || message.system || message.webhookId) return false;
  if (message.author?.bot) return false;
  return Boolean(String(message.author?.id || "").trim());
}

function isCommandLikeChatMessage(message?) {
  const text = String(message?.content || "").trim();
  if (!text) return false;
  return /^[+!./]/.test(text);
}

function minigameMarkerKind(message?) {
  if (!message?.author?.bot) return "";
  const content = String(message.content || "").trim();
  const text = messageText(message);
  if (/Un utente ha vinto|Tempo scaduto|Nessuno ha vinto|Nessuno ha indovinato|hai vinto e guadagnato/i.test(text)) {
    return "end";
  }
  if (/per rispondere|Rispondi a memoria/i.test(text)) return "start";
  if (/^<@&\d+>$/.test(content)) return "ping";
  return "";
}

function buildMinigameWindows(messages?) {
  const events = [];
  for (const message of messages || []) {
    const kind = minigameMarkerKind(message);
    if (!kind) continue;
    const ts = Number(message?.createdTimestamp || 0);
    if (!ts) continue;
    events.push({ ts, kind });
  }
  events.sort((a, b) => a.ts - b.ts);
  const windows = [];
  let open = null;
  for (const event of events) {
    if (event.kind === "ping") {
      if (!open) open = { start: event.ts, confirmed: false };
      continue;
    }
    if (event.kind === "start") {
      if (!open) open = { start: event.ts, confirmed: true };
      else open.confirmed = true;
      continue;
    }
    if (event.kind === "end" && open?.confirmed) {
      windows.push({ start: open.start, end: event.ts + AFTER_END_GRACE_MS });
      open = null;
    }
  }
  if (open?.confirmed) {
    windows.push({
      start: open.start,
      end: Math.min(Date.now(), open.start + MAX_ROUND_MS),
    });
  }
  return windows;
}

function isInsideMinigameWindow(ts?, windows?) {
  const at = Number(ts || 0);
  if (!at) return false;
  return (windows || []).some((window) => at >= window.start && at <= window.end);
}

function isConversationChatMessage(message?, windows?) {
  if (!isHumanChatMessage(message)) return false;
  if (isCommandLikeChatMessage(message)) return false;
  if (isInsideMinigameWindow(message?.createdTimestamp, windows)) return false;
  return true;
}

async function fetchRecentChannelMessages(channel?, lookbackMs?) {
  if (!channel?.messages?.fetch) return [];
  const cutoff = Date.now() - Math.max(60_000, Number(lookbackMs) || ACTIVITY_WINDOW_MS);
  const out = [];
  let before = null;
  for (let page = 0; page < 8; page += 1) {
    const batch = await channel.messages
      .fetch(before ? { limit: 100, before } : { limit: 100 })
      .catch(() => null);
    if (!batch?.size) break;
    let oldestTs = Date.now();
    let reachedCutoff = false;
    for (const msg of batch.values()) {
      const ts = Number(msg?.createdTimestamp || 0);
      if (ts && ts < oldestTs) oldestTs = ts;
      if (ts && ts < cutoff) {
        reachedCutoff = true;
        continue;
      }
      out.push(msg);
    }
    const last = batch.last?.() || [...batch.values()].sort((a, b) => Number(a.createdTimestamp || 0) - Number(b.createdTimestamp || 0))[0];
    before = last?.id || null;
    if (reachedCutoff || batch.size < 100 || !before) break;
    if (oldestTs < cutoff) break;
  }
  return out;
}

async function readRecentHumanActivity(channel?) {
  if (!channel?.messages?.fetch) return { messages: 0, users: 0, lastAt: 0 };
  const cutoff = Date.now() - ACTIVITY_WINDOW_MS;
  const recent = await fetchRecentChannelMessages(channel, ACTIVITY_WINDOW_MS + MARKER_LOOKBACK_MS);
  const windows = buildMinigameWindows(recent);
  const users = new Set();
  let messages = 0;
  let lastAt = 0;
  for (const msg of recent) {
    const ts = Number(msg?.createdTimestamp || 0);
    if (!ts || ts < cutoff) continue;
    if (!isConversationChatMessage(msg, windows)) continue;
    messages += 1;
    users.add(String(msg.author.id));
    if (ts > lastAt) lastAt = ts;
  }
  return { messages, users: users.size, lastAt };
}

async function countConversationMessages(channel?, windowMs?) {
  if (!channel?.messages?.fetch) return 0;
  const span = Math.max(60_000, Number(windowMs) || ACTIVITY_WINDOW_MS);
  const cutoff = Date.now() - span;
  const recent = await fetchRecentChannelMessages(channel, span + MARKER_LOOKBACK_MS);
  const windows = buildMinigameWindows(recent);
  let count = 0;
  for (const msg of recent) {
    const ts = Number(msg?.createdTimestamp || 0);
    if (!ts || ts < cutoff) continue;
    if (isConversationChatMessage(msg, windows)) count += 1;
  }
  return count;
}

async function isChatHubAlive(channel?) {
  const channelId = String(channel?.id || "").trim();
  if (!channelId) return false;
  const cached = cache.get(channelId);
  if (cached && Date.now() - cached.at < CACHE_MS) return Boolean(cached.alive);
  const stats = await readRecentHumanActivity(channel);
  const silentFor = stats.lastAt ? Date.now() - stats.lastAt : Number.POSITIVE_INFINITY;
  const alive =
    stats.messages >= MIN_HUMAN_MESSAGES &&
    stats.users >= MIN_UNIQUE_USERS &&
    silentFor <= MAX_SILENCE_MS;
  cache.set(channelId, { at: Date.now(), alive });
  return alive;
}

async function isChatHubChannelAlive(client?, channelId?) {
  const id = String(channelId || "").trim();
  if (!client || !id) return false;
  const channel = client.channels?.cache?.get(id) || (await client.channels?.fetch?.(id).catch(() => null));
  return isChatHubAlive(channel);
}

export = {
  ACTIVITY_WINDOW_MS,
  MIN_HUMAN_MESSAGES,
  MIN_UNIQUE_USERS,
  isChatHubAlive,
  isChatHubChannelAlive,
  isConversationChatMessage,
  countConversationMessages,
  readRecentHumanActivity,
};

const { ActionRowBuilder, AttachmentBuilder, ButtonBuilder, ButtonStyle } = require("discord.js") as typeof import("discord.js");
const { buildImageButtonPayload, canvasStatusLine } = require("./guiPanelPayload") as typeof import("./guiPanelPayload");
const { formatEconomyAmount } = require("./economyDisplayHelpers") as typeof import("./economyDisplayHelpers");
const { buildBetAmountButton, betBounds, clampBetAmount } = require("./economyBetModal") as typeof import("./economyBetModal");
const { economyConfig, lockRpsPvpStakes, normalizeRps, playRps, refundRpsPvpStake, settleRpsPvp } = require("../../Services/Community/activeEconomyService") as typeof import("../../Services/Community/activeEconomyService");
const { markSessionStakeCooldown, sessionSpendOptions } = require("./economyCommandHelpers") as typeof import("./economyCommandHelpers");
const { createPersistedGuiSessionApi, SESSION_DB_TTL_MS } = require("../../Services/Community/economyGuiSessionStore") as typeof import("../../Services/Community/economyGuiSessionStore");
const { runEconomyRender } = require("../../../shared/render/economyRenderQueue") as typeof import("../../../shared/render/economyRenderQueue");

const PREFIX = "rps_gui";
const SESSION_TTL_MS = SESSION_DB_TTL_MS;
const PVP_INVITE_TTL_MS = 90 * 1000;
const PVP_PICK_TTL_MS = 3 * 60 * 1000;
const RENDER_CACHE_MAX = 64;
const IDLE_CACHE_KEY = "png:idle";
const pvpUserLocks = new Map();
const sessionApi = createPersistedGuiSessionApi("rps", {
  ttlMs: SESSION_TTL_MS,
  onEvict: (session?) => releasePvpUsers(session),
});
const renderCache = new Map();
let defaultIdleCache = null;
let warmupPromise = null;

function now() {
  return Date.now();
}

function sessionKey(messageId?) {
  return String(messageId || "").trim();
}

function clampBet(value?, cfg?, balance = null) {
  return clampBetAmount(value, cfg, balance);
}

function betStep(cfg?) {
  return Math.max(1, Math.floor(Number(cfg?.minBet) || 5));
}

function makeSession({ ownerId, guildId, bet, cfg, playerName, mode = "bot", opponentId = "", opponentName = "Rivale", currency = null, client = null }) {
  let cur = currency;
  try {
    const { defaultBetCurrency, resolveBetCurrency } = require("../../Services/Community/activeEconomyService") as typeof import("../../Services/Community/activeEconomyService");
    cur = resolveBetCurrency(currency || defaultBetCurrency(client), client);
  } catch {
    cur = currency || "caffe";
  }
  return {
    mode: mode === "pvp" ? "pvp" : "bot",
    ownerId: String(ownerId || ""),
    opponentId: String(opponentId || ""),
    guildId: String(guildId || ""),
    bet: clampBet(bet, cfg),
    currency: cur,
    playerName: String(playerName || "Tu").trim() || "Tu",
    opponentName: String(opponentName || "Rivale").trim() || "Rivale",
    phase: mode === "pvp" ? "pending" : "bot",
    stakesLocked: false,
    challengerChoice: "",
    opponentChoice: "",
    lastResult: null,
    panelAnimating: false,
    createdAt: now(),
    updatedAt: now(),
  };
}

function userLockKey(guildId?, userId?) {
  return `${String(guildId || "").trim()}:${String(userId || "").trim()}`;
}

function bindPvpUsers(session?, messageId?) {
  const gid = String(session?.guildId || "");
  const mid = String(messageId || "");
  if (!gid || !mid || session.mode !== "pvp") return;
  const phase = String(session.phase || "");
  if (phase !== "pending" && phase !== "pick" && phase !== "playing") return;
  pvpUserLocks.set(userLockKey(gid, session.ownerId), mid);
  pvpUserLocks.set(userLockKey(gid, session.opponentId), mid);
}

function releasePvpUsers(session?) {
  if (session?.mode !== "pvp") return;
  const gid = String(session.guildId || "");
  pvpUserLocks.delete(userLockKey(gid, session.ownerId));
  pvpUserLocks.delete(userLockKey(gid, session.opponentId));
}

function releasePvpLocksByMessageId(messageId?) {
  const mid = String(messageId || "").trim();
  if (!mid) return;
  for (const [key, value] of [...pvpUserLocks.entries()]) {
    if (value === mid) pvpUserLocks.delete(key);
  }
}

function findActivePvpMessageId(guildId?, userId?) {
  const key = userLockKey(guildId, userId);
  const mid = pvpUserLocks.get(key) || "";
  if (!mid) return "";
  const live = sessionApi.sessions?.get?.(mid);
  if (live) {
    const phase = String(live.phase || "");
    if (live.mode === "pvp" && (phase === "pending" || phase === "pick" || phase === "playing")) return mid;
    releasePvpUsers(live);
    releasePvpLocksByMessageId(mid);
    return "";
  }
  releasePvpLocksByMessageId(mid);
  return "";
}

function isParticipant(session?, userId?) {
  const uid = String(userId || "");
  return uid === String(session?.ownerId || "") || uid === String(session?.opponentId || "");
}

function setSession(messageId?, session?) {
  const live = sessionApi.setSession(messageId, session);
  bindPvpUsers(live, messageId);
  return live;
}

async function getSession(messageId?, guildId = "", ownerIdHint = "") {
  const live = await sessionApi.getSession(messageId, guildId, ownerIdHint);
  if (live) bindPvpUsers(live, live.messageId || messageId);
  return live;
}

function deleteSession(messageId?, session = null) {
  const mid = String(messageId || "").trim();
  if (session) releasePvpUsers(session);
  releasePvpLocksByMessageId(mid);
  return sessionApi.deleteSession(messageId, session);
}

function controlId(action?, ownerId?) {
  return `${PREFIX}:${action}:${ownerId}`;
}

function isRpsGuiCustomId(customId?) {
  return String(customId || "").startsWith(`${PREFIX}:`);
}

function parseRpsGuiCustomId(customId?) {
  const parts = String(customId || "").split(":");
  if (parts[0] !== PREFIX || parts.length < 3) return null;
  return { action: parts[1], ownerId: parts[2] };
}

function buildBotRows(session?, cfg?, disabled = false, balance = null) {
  const ownerId = session.ownerId;
  const step = betStep(cfg);
  const { min, max } = betBounds(cfg, balance);
  const locked = disabled || Boolean(session.panelAnimating);
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(controlId("minus", ownerId))
        .setLabel(`-${step}`)
        .setEmoji("➖")
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(locked || session.bet <= min),
      buildBetAmountButton(controlId("bet", ownerId), { disabled: locked }),
      new ButtonBuilder()
        .setCustomId(controlId("plus", ownerId))
        .setLabel(`+${step}`)
        .setEmoji("➕")
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(locked || session.bet >= max),
    ),
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(controlId("sasso", ownerId))
        .setLabel("Sasso")
        .setEmoji("✊")
        .setStyle(ButtonStyle.Primary)
        .setDisabled(locked),
      new ButtonBuilder()
        .setCustomId(controlId("carta", ownerId))
        .setLabel("Carta")
        .setEmoji("✋")
        .setStyle(ButtonStyle.Primary)
        .setDisabled(locked),
      new ButtonBuilder()
        .setCustomId(controlId("forbici", ownerId))
        .setLabel("Forbici")
        .setEmoji("✌️")
        .setStyle(ButtonStyle.Primary)
        .setDisabled(locked),
    ),
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(controlId("close", ownerId))
        .setLabel("Chiudi")
        .setEmoji("<a:V_Cross:1482532424570376253>")
        .setStyle(ButtonStyle.Danger)
        .setDisabled(disabled),
    ),
  ];
}

function buildPvpInviteRows(session?, disabled = false) {
  const ownerId = session.ownerId;
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(controlId("accept", ownerId))
        .setLabel("Accetta sfida")
        .setEmoji("<a:V_Verified:1482532479637127188>")
        .setStyle(ButtonStyle.Success)
        .setDisabled(disabled),
      new ButtonBuilder()
        .setCustomId(controlId("decline", ownerId))
        .setLabel("Rifiuta")
        .setEmoji("<a:V_Cross:1482532424570376253>")
        .setStyle(ButtonStyle.Danger)
        .setDisabled(disabled),
      new ButtonBuilder()
        .setCustomId(controlId("cancel", ownerId))
        .setLabel("Annulla")
        .setEmoji("🚫")
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(disabled),
    ),
  ];
}

function buildPvpPickRows(session?, disabled = false) {
  const ownerId = session.ownerId;
  const locked = disabled || Boolean(session.panelAnimating);
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(controlId("sasso", ownerId)).setLabel("Sasso").setEmoji("✊").setStyle(ButtonStyle.Primary).setDisabled(locked),
      new ButtonBuilder().setCustomId(controlId("carta", ownerId)).setLabel("Carta").setEmoji("✋").setStyle(ButtonStyle.Primary).setDisabled(locked),
      new ButtonBuilder().setCustomId(controlId("forbici", ownerId)).setLabel("Forbici").setEmoji("✌️").setStyle(ButtonStyle.Primary).setDisabled(locked),
    ),
  ];
}

function buildRows(session?, cfg?, disabled = false, balance = null) {
  if (session.mode === "pvp") {
    if (session.phase === "pending") return buildPvpInviteRows(session, disabled);
    if (session.phase === "pick") return buildPvpPickRows(session, disabled);
    return [];
  }
  return buildBotRows(session, cfg, disabled, balance);
}

function spinAnimationDurationMs() {
  try {
    const renderRpsCanvas = require("../Render/rpsCanvas") as typeof import("../Render/rpsCanvas");
    if (typeof renderRpsCanvas.spinAnimationDurationMs === "function") {
      return renderRpsCanvas.spinAnimationDurationMs();
    }
  } catch (_) {}
  return 3200;
}

function renderCacheKey(session?, animating?) {
  const last = session.lastResult;
  const player = last?.result?.player || "";
  const bot = last?.result?.bot || "";
  const bet = Math.max(0, Math.floor(Number(session.bet) || 0));
  const mode = String(session.mode || "bot");
  const phase = String(session.phase || "");
  const names = `${String(session.playerName || "")}|${String(session.opponentName || "")}`;
  if (!last) return `idle:${mode}:${phase}:${bet}:${names}`;
  if (animating && last) return `gif:${mode}:${player}|${bot}:${last.win ? 1 : 0}:${last.draw ? 1 : 0}:${bet}:${names}`;
  return `png:${mode}:${player}|${bot}:${last.win ? 1 : 0}:${last.draw ? 1 : 0}:${bet}:${names}`;
}

function attachmentFromCache(entry?) {
  if (!entry?.buffer?.length) return { files: [], image: null, isGif: false };
  const fileName = entry.fileName || "rps-panel.png";
  const isGif = fileName.endsWith(".gif");
  return {
    files: [new AttachmentBuilder(Buffer.from(entry.buffer), { name: fileName })],
    image: `attachment://${fileName}`,
    isGif,
  };
}

function rememberRenderCache(key?, buffer?, fileName?) {
  const isGif = fileName.endsWith(".gif");
  renderCache.set(key, { buffer, fileName, image: `attachment://${fileName}`, isGif });
  if (renderCache.size > RENDER_CACHE_MAX) {
    const oldest = renderCache.keys().next().value;
    if (oldest) renderCache.delete(oldest);
  }
}

async function renderRpsAttachment(session?, { animating = false, notice = "" } = {}) {
  const last = session.lastResult;
  const key = renderCacheKey(session, Boolean(animating && last));
  const hit = renderCache.get(key);
  if (hit) return attachmentFromCache(hit);
  try {
    const renderRpsCanvas = require("../Render/rpsCanvas") as typeof import("../Render/rpsCanvas");
        const canvasNotice =
      session.mode === "pvp" && session.phase === "pending" ? "" : notice;
    const rendered: any = await runEconomyRender(() =>
      renderRpsCanvas({
      bet: session.bet,
      phase: session.phase,
      playerName: session.playerName,
      opponentName: session.opponentName,
      playerChoice: last?.result?.player || "",
      botChoice: last?.result?.bot || "",
      win: Boolean(last?.win),
      draw: Boolean(last?.draw),
      hasResult: Boolean(last),
      animating: Boolean(animating && last),
      isPvp: session.mode === "pvp",
      winnerName: last?.winnerId === session.ownerId ? session.playerName : last?.winnerId === session.opponentId ? session.opponentName : "",
      statusLine: canvasStatusLine(canvasNotice),
    }),
    );
    const fileName = rendered.format === "gif" ? "rps-match.gif" : "rps-panel.png";
    rememberRenderCache(key, rendered.buffer, fileName);
    return attachmentFromCache(renderCache.get(key));
  } catch (error) {
    global.logger?.warn?.("[RPS GUI] render:", error?.message || error);
    if (defaultIdleCache) return attachmentFromCache(defaultIdleCache);
    return { files: [], image: null, isGif: false };
  }
}

async function resolvePanelAttachment(session?, animating = false, notice = "") {
  const out = await renderRpsAttachment(session, { animating, notice });
  if (out.files?.length) return out;
  if (defaultIdleCache) return attachmentFromCache(defaultIdleCache);
  return out;
}

async function warmupRpsPanel() {
  if (defaultIdleCache) return;
  if (warmupPromise) return warmupPromise;
  warmupPromise = (async () => {
    try {
      const renderRpsCanvas = require("../Render/rpsCanvas") as typeof import("../Render/rpsCanvas");
      if (typeof renderRpsCanvas.warmup === "function") renderRpsCanvas.warmup();
      const rendered = await renderRpsCanvas({
        bet: 0,
        playerName: "Tu",
        opponentName: "Rivale",
        hasResult: false,
        animating: false,
      });
      const fileName = "rps-panel.png";
      defaultIdleCache = { buffer: rendered.buffer, fileName, image: `attachment://${fileName}`, isGif: false };
      rememberRenderCache(IDLE_CACHE_KEY, defaultIdleCache.buffer, fileName);
    } catch (_) {}
  })();
  return warmupPromise;
}

setImmediate(() => {
  warmupRpsPanel().catch(() => {});
});

function scheduleRpsIdlePanel(message?, session?, cfg?, notice = "", disabled = false) {
  const messageId = String(message?.id || "");
  if (!message?.edit || !messageId) return;
  const delayMs = spinAnimationDurationMs();
  setTimeout(() => {
    void getSession(messageId, session?.guildId, session?.ownerId).then((live?) => {
      if (!live) return;
      live.panelAnimating = false;
      const pvpDone = live.mode === "pvp";
      if (pvpDone) live.phase = "done";
      setSession(messageId, live);
      buildRpsGuiPayload(live, cfg, notice, disabled || pvpDone, false)
        .then((payload?) => message.edit(payload).catch(() => {}))
        .then(() => {
          if (pvpDone) deleteSession(messageId, live);
        })
        .catch(() => {});
    });
  }, delayMs);
}

function formatRpsRoundNotice(result?) {
  if (!result?.ok) return "";
  if (result.game === "rps_pvp") return formatRpsPvpNotice(result);
  if (result.draw) return `🤝 Pareggio: ti tornano **${formatEconomyAmount(result.payout)}**.`;
  if (result.win) return `🏆 Hai vinto **${formatEconomyAmount(result.payout)}**.`;
  return `<a:V_Cross:1482532424570376253> Hai perso.\n<a:V_pixeltime:1482535344103620771> Puoi rigiocare quando il cooldown lo permette.`;
}

function formatRpsPvpNotice(result?) {
  if (result.draw) return `🤝 **Pareggio!** Le puntate tornano a entrambi i giocatori.`;
  const winnerName = result.winnerId === result.challengerId ? result.challengerName : result.opponentName;
  return `🏆 **${winnerName}** vince il montepremi: **${formatEconomyAmount(result.payout)}**.`;
}

async function buildRpsGuiPayload(session?, cfg?, notice = "", disabled = false, animating = false, balance = null) {
  const attachment = await resolvePanelAttachment(session, animating, notice);
  const payload = buildImageButtonPayload({
    files: attachment.files || [],
    components: buildRows(session, cfg, disabled, balance),
  });
  if (session.mode === "pvp" && session.phase === "pending" && notice) {
    payload.content = String(notice).slice(0, 1800);
    (payload as any).allowedMentions = {
      repliedUser: false,
      users: [String(session.opponentId || "")].filter(Boolean),
    };
  }
  return payload;
}

async function buildRpsBetPayload(session?, cfg?, notice = "", balance = null) {
  const attachment = await resolvePanelAttachment(session, false, notice);
  return buildImageButtonPayload({
    files: attachment.files || [],
    components: buildRows(session, cfg, false, balance),
  });
}

function interactionMessageAdapter(interaction?) {
  return {
    guild: interaction.guild,
    member: interaction.member,
    author: interaction.user,
  };
}

async function playRpsSession(client?, messageLike?, session?, choice?) {
  const result = await playRps(client, messageLike, String(session.bet), choice, null, sessionSpendOptions(session));
  if (!result.ok) return { ok: false, message: result.message };
  markSessionStakeCooldown(session);
  session.lastResult = result;
  session.updatedAt = now();
  return { ok: true, result };
}

function choiceSide(session?, userId?) {
  if (String(userId) === String(session.ownerId)) return "challenger";
  if (String(userId) === String(session.opponentId)) return "opponent";
  return "";
}

function setPvpChoice(session?, userId?, choiceRaw?) {
  const choice = normalizeRps(choiceRaw);
  if (!choice) return { ok: false, message: "Mossa non valida." };
  const side = choiceSide(session, userId);
  if (!side) return { ok: false, message: "Non fai parte di questa sfida." };
  if (session.phase !== "pick") return { ok: false, message: "Non puoi scegliere ora." };
  if (side === "challenger" && session.challengerChoice) return { ok: false, message: "Hai già scelto la tua mossa." };
  if (side === "opponent" && session.opponentChoice) return { ok: false, message: "Hai già scelto la tua mossa." };
  if (side === "challenger") session.challengerChoice = choice;
  else session.opponentChoice = choice;
  session.updatedAt = now();
  return { ok: true, choice, side, ready: Boolean(session.challengerChoice && session.opponentChoice) };
}

async function finalizePvpMatch(client?, guild?, session?, actorId?) {
  const settled = await settleRpsPvp(
    client,
    guild,
    session.ownerId,
    session.opponentId,
    session.challengerChoice,
    session.opponentChoice,
    session.bet,
    actorId,
    session.currency,
  );
  if (!settled.ok) return { ok: false, message: settled.message };
  settled.challengerId = session.ownerId;
  settled.opponentId = session.opponentId;
  settled.challengerName = session.playerName;
  settled.opponentName = session.opponentName;
  session.lastResult = settled;
  session.phase = "done";
  session.panelAnimating = true;
  session.updatedAt = now();
  return { ok: true, result: settled };
}

async function refundLockedPvpStakes(client?, session?, actorId?, reason?) {
  if (!session.stakesLocked) return { ok: true, amount: 0 };
  const amount = Math.max(0, Math.floor(Number(session.bet) || 0));
  const why = String(reason || "rps: rimborso pvp");
  await refundRpsPvpStake(client, session.guildId, session.ownerId, amount, actorId, session.currency, why);
  await refundRpsPvpStake(client, session.guildId, session.opponentId, amount, actorId, session.currency, why);
  session.stakesLocked = false;
  return { ok: true, amount };
}

async function refundOnClose(client?, session?, actorId?) {
  if (session.mode === "pvp" && session.stakesLocked && (session.phase === "pick" || session.phase === "playing")) {
    const out = await refundLockedPvpStakes(client, session, actorId, "rps: rimborso chiusura");
    session.phase = "done";
    session.panelAnimating = false;
    session.challengerChoice = null;
    session.opponentChoice = null;
    session.updatedAt = now();
    return out;
  }
  session.panelAnimating = false;
  return { ok: true, amount: 0 };
}

function schedulePvpInviteExpiry(message?, session?, cfg?) {
  const messageId = String(message?.id || "");
  if (!message?.edit || !messageId) return;
  setTimeout(() => {
    void getSession(messageId, session?.guildId, session?.ownerId).then((live?) => {
      if (!live || live.mode !== "pvp" || live.phase !== "pending") return;
      deleteSession(messageId, live);
      buildRpsGuiPayload(live, cfg, "<a:V_pixeltime:1482535344103620771> Sfida scaduta: nessuna risposta.", true, false)
        .then((payload?) => message.edit(payload).catch(() => {}))
        .catch(() => {});
    });
  }, PVP_INVITE_TTL_MS);
}

function schedulePvpPickExpiry(message?, session?, cfg?, client?) {
  const messageId = String(message?.id || "");
  if (!message?.edit || !messageId) return;
  setTimeout(async () => {
    const live = await getSession(messageId, session?.guildId, session?.ownerId);
    if (!live || live.mode !== "pvp" || live.phase !== "pick") return;
    if (live.challengerChoice && live.opponentChoice) return;
    await refundLockedPvpStakes(client, live, live.ownerId, "rps: timeout scelta pvp");
    deleteSession(messageId, live);
    buildRpsGuiPayload(live, cfg, "<a:V_pixeltime:1482535344103620771> Tempo scaduto: puntate rimborsate.", true, false)
      .then((payload?) => message.edit(payload).catch(() => {}))
      .catch(() => {});
  }, PVP_PICK_TTL_MS);
}

async function acceptPvpChallenge(client?, interaction?, session?, cfg?) {
  const guild = interaction.guild;
  const opponentId = String(interaction.user?.id || "");
  if (opponentId !== session.opponentId) return { ok: false, message: "Solo l'avversario sfidato può accettare." };
  const locked = await lockRpsPvpStakes(
    client,
    guild,
    session.ownerId,
    session.opponentId,
    session.bet,
    opponentId,
    session.currency,
  );
  if (!locked.ok) return locked;
  if (locked.currency) session.currency = locked.currency;
  session.stakesLocked = true;
  session.phase = "pick";
  session.updatedAt = now();
  setSession(interaction.message.id, session);
  schedulePvpPickExpiry(interaction.message, session, cfg, client);
  return { ok: true, notice: "<a:V_Verified:1482532479637127188> Sfida accettata! Scegli sasso, carta o forbici." };
}

async function declinePvpChallenge(interaction?, session?) {
  const uid = String(interaction.user?.id || "");
  if (uid !== session.opponentId) return { ok: false, message: "Solo l'avversario può rifiutare la sfida." };
  if (session.phase !== "pending") return { ok: false, message: "Questa sfida non è più in attesa." };
  deleteSession(interaction.message.id);
  return { ok: true, notice: `<a:V_Cross:1482532424570376253> **${session.opponentName}** ha rifiutato la sfida.`, disabled: true };
}

async function cancelPvpChallenge(interaction?, session?) {
  if (String(interaction.user?.id || "") !== session.ownerId) return { ok: false, message: "Solo chi ha lanciato la sfida può annullarla." };
  if (session.phase !== "pending") return { ok: false, message: "Non puoi annullare ora." };
  deleteSession(interaction.message.id);
  return { ok: true, notice: "🚫 Sfida annullata.", disabled: true };
}

export = {
  SESSION_TTL_MS,
  PVP_INVITE_TTL_MS,
  PVP_PICK_TTL_MS,
  acceptPvpChallenge,
  buildRpsBetPayload,
  buildRpsGuiPayload,
  cancelPvpChallenge,
  clampBet,
  choiceSide,
  declinePvpChallenge,
  deleteSession,
  economyConfig,
  finalizePvpMatch,
  findActivePvpMessageId,
  formatRpsPvpNotice,
  formatRpsRoundNotice,
  getSession,
  interactionMessageAdapter,
  isParticipant,
  isRpsGuiCustomId,
  makeSession,
  parseRpsGuiCustomId,
  playRpsSession,
  refundLockedPvpStakes,
  refundOnClose,
  schedulePvpInviteExpiry,
  scheduleRpsIdlePanel,
  setPvpChoice,
  setSession,
  spinAnimationDurationMs,
  warmupRpsPanel,
};
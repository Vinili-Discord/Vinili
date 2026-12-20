const { AuditLogEvent, EmbedBuilder, PermissionsBitField } = require("discord.js") as typeof import("discord.js");
const IDs = require("../../Config/ids") as typeof import("../../Config/ids");
const { getGuildChannelCached, getGuildMemberCached } = require("../../../shared/discord/interactionEntityCache") as typeof import("../../../shared/discord/interactionEntityCache");
const { handleWebhookCreationAction: antiNukeHandleWebhookCreationAction, handleWebhookUpdateAction: antiNukeHandleWebhookUpdateAction, handleWebhookDeletionAction: antiNukeHandleWebhookDeletionAction, } = require("../../Security/services/antiNukeService") as typeof import("../../Security/services/antiNukeService");
const { isViniliFullFeatureGuild } = require("../../../MultiGuild/core/guildFeatureScope") as typeof import("../../../MultiGuild/core/guildFeatureScope");
const { E } = require("../../../shared/emojis/emojiCatalog") as typeof import("../../../shared/emojis/emojiCatalog");
const WEBHOOK_CREATE_ACTION = AuditLogEvent?.WebhookCreate ?? 50;
const WEBHOOK_UPDATE_ACTION = AuditLogEvent?.WebhookUpdate ?? 51;
const WEBHOOK_DELETE_ACTION = AuditLogEvent?.WebhookDelete ?? 52;
const DEDUPE_TTL_MS = 15000;
const AUDIT_FETCH_LIMIT = 20;
const AUDIT_LOOKBACK_MS = 120 * 1000;
const AUDIT_RETRY_ATTEMPTS = 3;
const AUDIT_RETRY_DELAY_MS = 700;
const localWebhookDedupeStore = new Map();

function toDiscordTimestamp(value = new Date(), style = "F") {
  const ms = new Date(value).getTime();
  if (!Number.isFinite(ms)) return "<t:0:F>";
  return `<t:${Math.floor(ms / 1000)}:${style}>`;
}

function formatAuditActor(actor?) {
  if (!actor) return "sconosciuto";
  const flags = [];
  if (actor?.bot) flags.push("BOT");
  const suffix = flags.length ? ` [${flags.join("/")}]` : "";
  return `${actor}${suffix} \`${actor.id}\``;
}

function webhookTypeLabel(value?) {
  const type = Number(value || 0);
  if (type === 1) return "Normal (Incoming)";
  if (type === 2) return "Channel Follower";
  if (type === 3) return "Application";
  return `Sconosciuto (${type || 0})`;
}

async function shouldMonitorExecutor(guild?, executor?) {
  if (!guild || !executor?.id) return false;
  if (executor.bot) return false;
  const { memberIsHighStaffEligible } = require("../../Staff/utils/staffRoleHierarchy") as typeof import("../../Staff/utils/staffRoleHierarchy");
  const member = guild.members.cache.get(String(executor.id)) || (await getGuildMemberCached(guild, String(executor.id)));
  if (!member) return true;
  return !memberIsHighStaffEligible(member);
}

async function resolveLogChannel(guild?) {
  const channelId = IDs.channels.activityLogs;
  if (!guild || !channelId) return null;
  return guild.channels.cache.get(channelId) || (await getGuildChannelCached(guild, channelId));
}

function getStore(client?) {
  const store = client ? (client._webhookAuditDedupe || (client._webhookAuditDedupe = new Map())) : localWebhookDedupeStore;
  const now = Date.now();
  for (const [key, ts] of store.entries()) {
    if (now - Number(ts || 0) > DEDUPE_TTL_MS) store.delete(key);
  }
  return store;
}

async function getLatestWebhookEntry(guild?, channelId?) {
  if (!guild?.members?.me?.permissions?.has?.(PermissionsBitField.Flags.ViewAuditLog)) return null;
  const logs = await guild.fetchAuditLogs({ limit: AUDIT_FETCH_LIMIT }).catch(() => null);
  if (!logs?.entries?.size) return null;

  const now = Date.now();
  const actions = new Set([WEBHOOK_CREATE_ACTION, WEBHOOK_UPDATE_ACTION, WEBHOOK_DELETE_ACTION]);
  const candidates = [];

  logs.entries.forEach((item?) => {
    if (!actions.has(item?.action)) return;
    const created = Number(item?.createdTimestamp || 0);
    if (!created || now - created > AUDIT_LOOKBACK_MS) return;

    const targetChannelId = String(channelId || "");
    const extraChannelId = String(item?.extra?.channel?.id || "");
    const targetWebhookChannelId = String(item?.target?.channelId || "");

    let score = 0;
    if (targetChannelId) {
      const matchesChannel = (extraChannelId && extraChannelId === targetChannelId) || (targetWebhookChannelId && targetWebhookChannelId === targetChannelId);
      if (!matchesChannel && (extraChannelId || targetWebhookChannelId)) {
        return;
      }
      if (extraChannelId && extraChannelId === targetChannelId) score += 4;
      if (targetWebhookChannelId && targetWebhookChannelId === targetChannelId) score += 3;
      if (!extraChannelId && !targetWebhookChannelId) score += 1;
    } else {
      score += 1;
    }

    candidates.push({ item, score, created });
  });

  if (!candidates.length) return null;
  candidates.sort((a?, b?) => {
    if (b.score !== a.score) return b.score - a.score;
    return b.created - a.created;
  });

  return candidates[0] || null;
}

function wait(ms?) {
  return new Promise((resolve?) => {
    const timer = setTimeout(resolve, ms);
    timer.unref?.();
  });
}

async function waitForWebhookAuditEntry(guild?, channelId?) {
  for (let attempt = 0; attempt < AUDIT_RETRY_ATTEMPTS; attempt += 1) {
    const match = await getLatestWebhookEntry(guild, channelId);
    if (match?.item) return match;
    if (attempt < AUDIT_RETRY_ATTEMPTS - 1) {
      await wait(AUDIT_RETRY_DELAY_MS);
    }
  }
  return null;
}

export = {
  name: "webhooksUpdate",
  async execute(channel?) {
    try {
      const guild = channel?.guild;
      if (!guild) return;
      if (!isViniliFullFeatureGuild(guild.id)) return;

      const match = await waitForWebhookAuditEntry(guild, channel?.id || null);
      if (!match?.item) return;
      const entry = match.item;
      const executorId = String(entry?.executor?.id || "");

      const dedupeKey = `${guild.id}:${entry.action}:${entry.id || "unknown"}`;
      const store = getStore(guild?.client || null);
      if (store.has(dedupeKey)) return;
      store.set(dedupeKey, Date.now());

      const logChannel = await resolveLogChannel(guild);
      const responsible = formatAuditActor(entry.executor);
      const targetName = String(entry?.target?.name || "sconosciuto");
      const targetId = String(entry?.target?.id || "sconosciuto");
      const action = Number(entry.action || 0);
      const monitorableExecutor = await shouldMonitorExecutor(guild, entry.executor);

      let title = `${E.VC_webhooks} Webhook Aggiornato`;
      let color = "#F59E0B";
      let sectionTitle = `**${E.VC_tools} Cambiamenti**`;
      if (action === WEBHOOK_CREATE_ACTION) {
        title = `${E.VC_webhooks} Webhook Creato`;
        color = "#57F287";
        sectionTitle = `**${E.VC_tools} Impostazioni**`;
      } else if (action === WEBHOOK_DELETE_ACTION) {
        title = `${E.VC_webhooks} Webhook Eliminato`;
        color = "#ED4245";
        sectionTitle = `**${E.VC_tools} Impostazioni precedenti**`;
      }

      const channelText = entry?.extra?.channel ? `${entry.extra.channel}`
        : channel
          ? `${channel}`
          : "#sconosciuto";
      const appId = String(entry?.target?.applicationId || "").trim();
      const typeText = webhookTypeLabel(entry?.target?.type);

      const lines = [
        `${E.VC_Staff} **Responsabile:** ${responsible}`,
        `${E.VC_User} **Target:** ${targetName} \`${targetId}\``,
        `${E.VC_Clock} ${toDiscordTimestamp(new Date(), "F")}`,
        "",
        sectionTitle,
      ];

      if (action === WEBHOOK_UPDATE_ACTION) {
        const changes = Array.isArray(entry?.changes) ? entry.changes : [];
        const nameChange = changes.find((c?) => String(c?.key || "") === "name");
        const channelChange = changes.find((c?) => String(c?.key || "") === "channel_id");
        const avatarChange = changes.find((c?) => String(c?.key || "") === "avatar_hash");
        if (nameChange) {
          lines.push(`${E.VC_Modifica} **Nome**`);
          lines.push(`  ${String(nameChange?.old ?? "sconosciuto")} ${E.VC_Arrow} ${String(nameChange?.new ?? targetName)}`);
        } else {
          lines.push(`${E.VC_Modifica} **Nome:** ${targetName}`);
        }
        if (channelChange) {
          lines.push(`${E.VC_Modifica} **Canale:**`);
          lines.push(`  ${channelChange?.old ? `<#${channelChange.old}>` : "none"} ${E.VC_Arrow} ${channelChange?.new ? `<#${channelChange.new}>` : "none"}`);
        }
        if (avatarChange) {
          lines.push(`${E.VC_Modifica} **Avatar aggiornato:** Sì`);
        }
      } else {
        lines.push(`${E.VC_Modifica} **Canale:** ${channelText}`);
        if (appId) {
          lines.push(`${E.VC_Modifica} **Application Id:** \`${appId}\``);
        }
        lines.push(`${E.VC_Modifica} **Nome:** ${targetName}`);
        lines.push(`${E.VC_Modifica} **Tipo:** ${typeText}`);
      }

      if (monitorableExecutor && logChannel?.isTextBased?.()) {
        const embed = new EmbedBuilder()
          .setColor(color)
          .setTitle(title)
          .setDescription(lines.join("\n"));
        await logChannel.send({ embeds: [embed] }).catch(() => { });
      }

      const targetWebhookId = /^\d{16,20}$/.test(targetId) ? targetId : "";
      if (action === WEBHOOK_CREATE_ACTION) {
        await antiNukeHandleWebhookCreationAction({ guild, executorId, webhookId: targetWebhookId, channelId: String(channel?.id || entry?.extra?.channel?.id || "") });
      } else if (action === WEBHOOK_UPDATE_ACTION) {
        await antiNukeHandleWebhookUpdateAction({ guild, executorId, webhookId: targetWebhookId });
      } else if (action === WEBHOOK_DELETE_ACTION) {
        await antiNukeHandleWebhookDeletionAction({ guild, executorId, webhookId: targetWebhookId });
      }
    } catch (error) {
      global.logger?.error?.("[webhookUpdate] log failed:", error);
    }
  },
};
const { handleMusicBotVoiceDisconnect, shouldDeferTtsLeaveForMusicEmptyVc } = require("../../../shared/music/services/lavalinkMusicService") as typeof import("../../../shared/music/services/lavalinkMusicService");
const { leaveTtsGuild, handleTtsBotVoiceMove, isTtsPostJoinVoiceGraceActive } = require("../../../shared/tts/services/ttsService") as typeof import("../../../shared/tts/services/ttsService");

export = {
  name: "voiceStateUpdate",
  async execute(oldState?, newState?, client?) {
    const guild = newState?.guild || oldState?.guild;
    if (!guild) return;
    if (!client?.user?.id) return;
    /* nascosto per «Trova il bot»: resta da solo in vocale apposta, non deve uscire */
    {
      const { isFindBotVoiceHelperActive } = require("../../../shared/minigames/findBotVoiceHelper") as typeof import("../../../shared/minigames/findBotVoiceHelper");
      if (isFindBotVoiceHelperActive(guild.id)) return;
    }

    {
      let stay = Boolean(client?.config?.tts?.stayConnected);
      try {
        const gid = String(newState?.guild?.id || oldState?.guild?.id || "");
        if (gid) {
          const { resolveGuildTtsOverlay } = require("../../../MultiGuild/services/voiceRuntime") as typeof import("../../../MultiGuild/services/voiceRuntime");
          stay = Boolean(resolveGuildTtsOverlay(gid, client?.config).stayConnected);
        }
      } catch (_) {}
      if (stay) return;
    }

    if (
      oldState.id === client.user.id &&
      oldState.channelId &&
      newState.channelId &&
      String(oldState.channelId) !== String(newState.channelId)
    ) {
      const newChannelId = String(newState.channelId);
      const channel =
        guild.channels?.cache?.get(newChannelId) ||
        (await guild.channels?.fetch?.(newChannelId).catch(() => null));
      if (channel?.isVoiceBased?.()) {
        await handleTtsBotVoiceMove({
          voiceChannel: channel,
          oldChannelId: oldState.channelId,
        }).catch((err?) => {
          global.logger?.warn?.(
            "[voiceStateUpdate] handleTtsBotVoiceMove failed:",
            err?.message || err,
          );
        });
      }
    }

    if (
      oldState.id === client.user.id &&
      oldState.channelId &&
      !newState.channelId
    ) {
      await handleMusicBotVoiceDisconnect(client, guild).catch((err?) => {
        global.logger?.warn?.(
          "[voiceStateUpdate] handleMusicBotVoiceDisconnect failed:",
          err?.message || err,
        );
      });
      await guild.members.fetch({ user: client.user.id, force: true }).catch(() => null);
      await leaveTtsGuild(guild.id, client).catch((err?) => {
        global.logger?.warn?.(
          "[voiceStateUpdate] leaveTtsGuild failed:",
          err?.message || err,
        );
      });
      return;
    }

    const botMember = guild.members.me || guild.members.cache.get(client.user.id);
    const botChannel = botMember?.voice?.channel;
    if (!botChannel) return;
    if (isTtsPostJoinVoiceGraceActive(guild.id)) return;

    const humans = botChannel.members.filter((m?) => !m.user.bot);
    if (humans.size === 0) {
      if (shouldDeferTtsLeaveForMusicEmptyVc(client, guild.id)) {
      } else {
        await leaveTtsGuild(guild.id, client).catch((err?) => {
          global.logger?.warn?.(
            "[voiceStateUpdate] leaveTtsGuild failed:",
            err?.message || err,
          );
        });
      }
    }
  },
};

/*!
 * Copyright (c) 2024–2026 Vinili. Tutti i diritti riservati.
 * Uso, copia, modifica e distribuzione vietati senza autorizzazione scritta.
 * SPDX-License-Identifier: LicenseRef-Proprietary-ViniliCaffe — vedi LICENSE.
 */
const discord = require("discord.js") as typeof import("discord.js");
/* messaggi tradotti nei server che hanno scelto un'altra lingua (dizionari di Scripts/i18n/traduci.mjs) */
try {
  (require("../shared/i18n/outgoingTranslator") as typeof import("../shared/i18n/outgoingTranslator")).installOutgoingTranslator(discord);
} catch (err) {
  console.warn("[i18n] traduttore dei messaggi non attivo:", (err as Error)?.message || err);
}
const twinE = require("../shared/emojis/twinSafeEmojis") as typeof import("../shared/emojis/twinSafeEmojis");
const { Client, IntentsBitField } = discord;
const GatewayIntentBits = discord.GatewayIntentBits || IntentsBitField?.Flags || {};
const Partials = discord.Partials || {};
const path = require("path") as typeof import("path");
const { EventEmitter } = require("events") as typeof import("events");
const APP_ROOT = __dirname;
const {acquireSingleInstanceLock,listFoldersIfExists,loadEnvFiles,}= require("../shared/runtime/fsRuntime") as typeof import("../shared/runtime/fsRuntime");
const { initializeCommandCollections } = require("../shared/runtime/clientRuntime") as typeof import("../shared/runtime/clientRuntime");

loadEnvFiles(APP_ROOT);
try {
  require("../shared/scheduling/nodeCronMissFilter").installNodeCronMissFilter();
} catch (_) {}
/* Music/TTS shared: snapshot + hook Coffee prima di qualsiasi require music/tts */
process.env.MUSIC_QUEUE_SNAPSHOT_PATH =
  process.env.MUSIC_QUEUE_SNAPSHOT_PATH || path.join(APP_ROOT, "Data", "musicQueueSnapshot.json");
process.env.TTS_QUEUE_SNAPSHOT_PATH =
  process.env.TTS_QUEUE_SNAPSHOT_PATH || path.join(APP_ROOT, "Data", "ttsQueueSnapshot.json");
try {
  const { setMusicBotHooks } = require("../shared/music/musicBotHooks") as typeof import("../shared/music/musicBotHooks");
  const loadSharedTts = () =>
    require("../shared/tts/services/ttsService") as typeof import("../shared/tts/services/ttsService");
  const loadVoiceCapture = () =>
    require("../Vinili/Community/services/voiceContinuousCaptureService") as typeof import("../Vinili/Community/services/voiceContinuousCaptureService");
  setMusicBotHooks({
    profile: "coffee",
    nowPlayingTitle: "Now playing",
    nowPlayingVerifiedPrefix: twinE.ok,
    enableVoiceCapture: true,
    purgeTtsVoicePersistence: async (guildId?, client?) => {
      const tts = loadSharedTts();
      if (typeof tts.purgeTtsVoicePersistence === "function") {
        return tts.purgeTtsVoicePersistence(guildId, client);
      }
    },
    leaveTtsGuild: async (guildId?, client?) => {
      const tts = loadSharedTts();
      if (typeof tts.leaveTtsGuild === "function") {
        return tts.leaveTtsGuild(guildId, client);
      }
    },
    startVoiceContinuousCapture: async (opts?) => loadVoiceCapture().startVoiceContinuousCapture(opts),
    stopVoiceContinuousCapture: async (guildId?, client?) => loadVoiceCapture().stopVoiceContinuousCapture(guildId, client),
    isVoiceCaptureActive: (guildId?) => loadVoiceCapture().isVoiceCaptureActive(guildId),
  });
} catch (_) {}
try {
  const {
    installEmbedFooterPatch,
    installOutgoingMessageEmbedPatch,
    setEmbedBrandDefaultColor,
  } = require("../shared/embeds/defaultFooter") as typeof import("../shared/embeds/defaultFooter");
  // Caffè keeps the shared copyright footer, but uses coffee brown — not tenant purple.
  setEmbedBrandDefaultColor("#5fe6ff");
  installEmbedFooterPatch();
  installOutgoingMessageEmbedPatch(discord);
} catch (_) {}
{
  const { createConsoleLogs } = require("../shared/logging/consoleLogs") as typeof import("../shared/logging/consoleLogs");
  const { createBotLogger } = require("../shared/logging/createBotLogger") as typeof import("../shared/logging/createBotLogger");
  const coffeeLogConfig: any = require("./config.json") as typeof import("./config.json");
  const baseLogs = createConsoleLogs({ withBuffers: false });
  global.logger = Object.assign(
    createBotLogger({
      baseLogs,
      resolveLogLevel: () => String(coffeeLogConfig.logLevel || "info"),
    }),
    { logs: baseLogs },
  );
}
if (process.env.RUN_UNDER_LOADER !== "1") {
  acquireSingleInstanceLock("vinili-caffe-test-bot");
}

const { installProcessHandlers } = require("../shared/handlers/processHandlers") as typeof import("../shared/handlers/processHandlers");
const { buildInitialClientPresenceOptions, installBotPresenceHooks, patchClientPresenceGuard } = require("../shared/discord/botPresenceActivity") as typeof import("../shared/discord/botPresenceActivity");
const { installGatewayShardListenerCeiling } = require("../shared/discord/gatewayListenerCeiling") as typeof import("../shared/discord/gatewayListenerCeiling");
const {
  buildDiscordClientMemoryOptions,
  resolveGatewayIntents,
  resolveGatewayPartials,
} = require("../shared/discord/clientMemoryOptions") as typeof import("../shared/discord/clientMemoryOptions");
installProcessHandlers({
  flag: "__viniliTestProcessHandlersInstalled",
  ignoreWarnings: true,
  exitDelayMs: 200,
});

/* perfP0: Coffee non usa supporter vanity → niente GuildPresences */
const intentList = resolveGatewayIntents(discord, { includePresences: false });
const partialList = resolveGatewayPartials(discord);
const coffeeConfig = require("./config.json") as typeof import("./config.json");
const { buildDiscordJsRestOptions, preferIpv4Dns } = require("../shared/discord/discordRestTuning") as typeof import("../shared/discord/discordRestTuning");
const { installRestRttProbe } = require("../shared/discord/discordRestPing") as typeof import("../shared/discord/discordRestPing");
preferIpv4Dns();
const client = new Client({
  intents: intentList,
  partials: partialList,
  ...buildDiscordClientMemoryOptions(discord),
  presence: buildInitialClientPresenceOptions(coffeeConfig),
  rest: buildDiscordJsRestOptions({ timeout: 15_000, retries: 2 }),
  /* se Discord risponde lento, discord.js ritenta l'invio: con il nonce Discord scarta il doppione (prima uscivano messaggi doppi) */
  enforceNonce: true,
});
installRestRttProbe(client);

function resolveEventListenersCeiling(configLike?) {
  const raw = Number(configLike?.eventListeners ?? 50);
  if (!Number.isFinite(raw) || raw <= 0) return 50;
  return Math.max(10, Math.floor(raw));
}

function applyListenerCeiling(clientRef?, configLike?) {
  if (!clientRef) return;
  const maxListeners = resolveEventListenersCeiling(configLike);
  try {
    clientRef.setMaxListeners(maxListeners);
  } catch (_) {}
  try {
    if (Number(EventEmitter.defaultMaxListeners || 0) < maxListeners) {
      EventEmitter.defaultMaxListeners = maxListeners;
    }
  } catch (_) {}
}

try {
  client.config = coffeeConfig;
  patchClientPresenceGuard(client);
} catch (err) {
  global.logger.error(
    " config.json mancante o non valido:",
    err && err.message ? err.message : err,
  );
  process.exit(1);
}

const { getToken, getMongoUrl, ensureToken, assertBotTokenIdentity } = require("../shared/config/env") as typeof import("../shared/config/env");
const { connectMongo, isMongoReady } = require("../shared/db/mongoConnect") as typeof import("../shared/db/mongoConnect");
client.config.token = getToken(client.config, "DISCORD_TOKEN_TEST");
client.config.mongoURL = getMongoUrl(client.config);
ensureToken(client.config.token, "Bot Test (DISCORD_TOKEN_TEST)");
assertBotTokenIdentity(client.config.token, {
  botLabel: "Caffè (test)",
  expectedClientId: process.env.DISCORD_CLIENT_ID_TEST,
  forbiddenClientId: process.env.DISCORD_CLIENT_ID_OFFICIAL,
});
applyListenerCeiling(client, client.config);
installGatewayShardListenerCeiling(client);
installBotPresenceHooks(client);

client.logs = global.logger.logs;
initializeCommandCollections(client);

{
  const { installBootTables } = require("../shared/runtime/createBootTablesInstaller") as typeof import("../shared/runtime/createBootTablesInstaller");
  installBootTables(
    client,
    ["Community", "Voice", "Moderation", "Staff", "core", "Config", "site"],
    APP_ROOT,
  );

  const { createButtonHandlersLoader } = require("../shared/runtime/createButtonHandlersLoader") as typeof import("../shared/runtime/createButtonHandlersLoader");
  createButtonHandlersLoader({
    isNonHandlerFile: (relativeKey?) => {
      const rel = String(relativeKey || "").replace(/\\/g, "/");
      const base = path.basename(rel).replace(/\.(cjs|mjs|js|cts|mts|ts)$/i, "");
      if (base === "index" || base === "components" || base.endsWith("Helpers")) return true;
      if (rel === "topChannel/components.ts" || rel === "topChannel/components.js") return true;
      return false;
    },
    resolveDirs: () => [
      path.join(APP_ROOT, "Voice", "discord", "buttons"),
      path.join(APP_ROOT, "Community", "discord", "buttons"),
      path.resolve(APP_ROOT, "..", "shared", "music", "discord", "buttons"),
    ],
  })(client);

  require("./core/handlers/commandHandler")(client);
  require("./core/handlers/prefixHandler")(client);

  const { installEventLoader } = require("../shared/runtime/createEventLoader") as typeof import("../shared/runtime/createEventLoader");
  const { defaultModuleEventFolderLabel } = require("../shared/runtime/discoverModuleEventFiles") as typeof import("../shared/runtime/discoverModuleEventFiles");
  installEventLoader(client, {
    folderLabelForRel: defaultModuleEventFolderLabel,
  });

  const { installTriggersLoader } = require("../shared/runtime/createTriggersLoader") as typeof import("../shared/runtime/createTriggersLoader");
  installTriggersLoader(client);
}

const slashRoot = path.join(APP_ROOT, "Staff", "discord", "slash");

(async () => {
  if (typeof client.prefixCommands === "function") {
    await client.prefixCommands().catch((err?) => {
      global.logger.error(" prefixCommands:", err);
    });
  }

  if (typeof client.handleEvents === "function") {
    client.handleEvents(APP_ROOT);
  }

  if (typeof client.handleCommands === "function") {
    // Flat slash files under Staff/discord/slash
    await client.handleCommands(["."], slashRoot).catch((err?) => {
      global.logger.error(" handleCommands:", err);
    });
  }

  if (typeof client.loadButtonHandlers === "function") {
    await client.loadButtonHandlers().catch((err?) => {
      global.logger.error(" loadButtonHandlers:", err);
    });
  }

  if (typeof client.handleTriggers === "function") {
    await client.handleTriggers(APP_ROOT).catch((err?) => {
      global.logger.error(" handleTriggers:", err);
    });
  }

  if (typeof client.logBootTables === "function") {
    client.logBootTables();
  }

  const mongoConnected = await connectMongo(client);
  if (!mongoConnected || !isMongoReady()) {
    global.logger.error("[DATABASE] Startup aborted: MongoDB is required before login.");
    process.exit(1);
  }

  global.__coffeeDiscordClient = client;

  const loginWithRetry = async () => {
    const maxAttempts = 10;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        await client.login(client.config.token);
        return;
      } catch (err) {
        const status = Number(err?.status || err?.httpStatus || err?.code || 0);
        const retryable = status === 503 || status === 502 || status === 500 || status === 429;
        global.logger.error(`Login fallito (tentativo ${attempt}/${maxAttempts}):`, err);
        if (!retryable || attempt >= maxAttempts) {
          process.exit(1);
          return;
        }
        const waitMs = Math.min(45_000, 1500 * attempt * attempt);
        global.logger.warn?.(`[LOGIN] Discord API ${status || "error"} — retry tra ${Math.round(waitMs / 1000)}s`);
        await new Promise((r?) => setTimeout(r, waitMs));
      }
    }
  };
  void loginWithRetry();
})();
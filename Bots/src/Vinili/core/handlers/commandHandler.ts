const { Routes } = require("discord-api-types/v10") as typeof import("discord-api-types/v10");
const fs = require("fs") as typeof import("fs");
const path = require("path") as typeof import("path");
const ascii = require("ascii-table");
const IDs = require("../../Config/ids") as typeof import("../../Config/ids");
const { getProtectedGuildIds, isViniliProtectedGuild } = require("../../../MultiGuild/core/viniliProtectedGuilds") as typeof import("../../../MultiGuild/core/viniliProtectedGuilds");
const { isMultiGuildLayerEnabled } = require("../../../MultiGuild/core/env") as typeof import("../../../MultiGuild/core/env");
const { isTenantFeatureEnabled } = require("../../../MultiGuild/core/accessPolicy") as typeof import("../../../MultiGuild/core/accessPolicy");
const { resolveGuildAccess } = require("../../../MultiGuild/core/guildRegistry") as typeof import("../../../MultiGuild/core/guildRegistry");
const { isCommandDeployRequired, markCommandDeployComplete } = require("../../../shared/runtime/commandDeployCache") as typeof import("../../../shared/runtime/commandDeployCache");
const {
  purgeObsoleteApplicationCommands,
  purgeGuildCommandsShadowingGlobals,
  DEFAULT_OBSOLETE_SLASH_NAMES,
} = require("../../../shared/discord/purgeObsoleteApplicationCommands") as typeof import("../../../shared/discord/purgeObsoleteApplicationCommands");
const {
  splitApplicationCommandsForDeploy,
  deployGlobalApplicationCommands,
  ensureActivityEntryPoint,
  deployGuildApplicationCommands,
  clearGuildApplicationCommands,
  GLOBAL_TENANT_COMMAND_NAMES,
} = require("../../../shared/discord/applicationCommandDeployScopes") as typeof import("../../../shared/discord/applicationCommandDeployScopes");

const LOG_COMMANDS = String(process.env.LOG_COMMANDS || "0") === "1";
const BOT_DEPLOY_CACHE_KEY = "official";

function shouldForceSlashDeploy() {
  const value = String(process.env.FORCE_SLASH_DEPLOY || process.env.FORCE_COMMAND_DEPLOY || "").trim().toLowerCase();
  return value === "1" || value === "true" || value === "yes";
}

function findGiveawayDeployCommand(commands = []) {
  return (Array.isArray(commands) ? commands : []).find(
    (cmd?) => String(cmd?.name || "").trim().toLowerCase() === "giveaway",
  ) || null;
}

function resolveCommandLoadRoots(commandFolders?, basePath?) {
  const { listFoldersIfExists } = require("../../../shared/runtime/fsRuntime") as typeof import("../../../shared/runtime/fsRuntime");
  const roots = [];
  if (Array.isArray(commandFolders) && commandFolders[0] && commandFolders[0].basePath) {
    for (const row of commandFolders) {
      const bp = String(row?.basePath || "").trim();
      if (!bp) continue;
      const folders = Array.isArray(row.folders) ? row.folders : listFoldersIfExists(bp);
      roots.push({ basePath: bp, folders });
    }
  } else if (basePath) {
    roots.push({
      basePath,
      folders: Array.isArray(commandFolders) ? commandFolders : listFoldersIfExists(basePath),
    });
  }
  const mgBase = path.resolve(__dirname, "..", "..", "..", "MultiGuild", "discord", "slash");
  const alreadyMg = roots.some((r?) => path.resolve(r.basePath) === mgBase);
  if (!alreadyMg && fs.existsSync(mgBase)) {
    roots.push({ basePath: mgBase, folders: listFoldersIfExists(mgBase) });
  }
  // Slash partnership: preferisci MultiGuild/discord/slash/Partnership (re-export); fallback Vinili/Partner
  const mgPartnershipSlash = path.join(mgBase, "Partnership");
  const partnerSlash = path.resolve(__dirname, "..", "..", "Partner", "discord", "slash");
  const alreadyPartner = roots.some((r?) => path.resolve(r.basePath) === partnerSlash);
  if (!fs.existsSync(mgPartnershipSlash) && !alreadyPartner && fs.existsSync(partnerSlash)) {
    roots.push({
      basePath: partnerSlash,
      folders: [""],
      category: "Partnership",
    });
  }
  const giveawaySlash = path.resolve(__dirname, "..", "..", "Giveaway", "discord", "slash");
  if (!roots.some((r?) => path.resolve(r.basePath) === giveawaySlash) && fs.existsSync(giveawaySlash)) {
    roots.push({ basePath: giveawaySlash, folders: [""], category: "Admin" });
  }
  const staffSlash = path.resolve(__dirname, "..", "..", "Staff", "discord", "slash");
  if (!roots.some((r?) => path.resolve(r.basePath) === staffSlash) && fs.existsSync(staffSlash)) {
    roots.push({ basePath: staffSlash, folders: [""], category: "Staff" });
  }
  const communitySlash = path.resolve(__dirname, "..", "..", "Community", "discord", "slash");
  if (!roots.some((r?) => path.resolve(r.basePath) === communitySlash) && fs.existsSync(communitySlash)) {
    roots.push({ basePath: communitySlash, folders: [""], category: "Community" });
  }
  return roots;
}

export = (client?) => {
  client.handleCommands = async (commandFolders?, basePath?) => {
    const statusMap = new Map();
    client.commandArray = [];
    client.commands.clear();

    const parseCommandMeta = (command?) => {
      const commandJson = typeof command?.data?.toJSON === "function" ? command.data.toJSON() : null;
      const name = command?.data?.name || commandJson?.name || command?.name || null;
      const type = command?.data?.type ?? commandJson?.type ?? 1;
      return { name, type, json: commandJson };
    };

    const roots = resolveCommandLoadRoots(commandFolders, basePath);
    for (const root of roots) {
      for (const folder of root.folders || []) {
        const folderPath = folder === "" ? root.basePath : path.join(root.basePath, folder);
        if (!fs.existsSync(folderPath) || !fs.statSync(folderPath).isDirectory()) continue;
        const categoryLabel = root.category || folder || "Partnership";
        const commandFiles = fs
          .readdirSync(folderPath)
          .filter((f?) => {
            if (!/\.(cjs|mjs|js|cts|mts|ts)$/i.test(f) || f.endsWith(".d.ts")) return false;
            const base = f.replace(/\.(cjs|mjs|js|cts|mts|ts)$/i, "");
            /* *Helpers = moduli interni, non comandi deployabili (come Buttons) */
            if (base.endsWith("Helpers")) return false;
            return true;
          });

        for (const file of commandFiles) {
          const filePath = path.join(folderPath, file);
          const key = `${categoryLabel}/${file}`;
          try {
            delete require.cache[require.resolve(filePath)];
            const command = require(filePath);
            const meta = parseCommandMeta(command);
            if (!meta.name) {
              global.logger.error(`[COMMANDS] Invalid command file ${file}`);
              statusMap.set(key, "Invalid");
              continue;
            }

            const obsoleteName = String(meta.name || "")
              .trim()
              .toLowerCase();
            if (
              (Array.isArray(DEFAULT_OBSOLETE_SLASH_NAMES) ? DEFAULT_OBSOLETE_SLASH_NAMES : []).some(
                (n?) => String(n || "").trim().toLowerCase() === obsoleteName,
              )
            ) {
              statusMap.set(key, "Skipped");
              continue;
            }

            if (typeof command.category === "undefined") {
              command.category = categoryLabel;
            }
            if (!String(command.helpDescription || "").trim()) {
              command.helpDescription = String(command.description || "").trim();
            }

            const commandKey = `${String(meta.name).trim().toLowerCase()}:${meta.type}`;
            if (client.commands.has(commandKey) || client.commands.has(`${meta.name}:${meta.type}`)) {
              global.logger.warn?.(`[COMMANDS] Duplicate skipped ${key} (${commandKey})`);
              statusMap.set(key, "Duplicate");
              continue;
            }
            client.commands.set(`${meta.name}:${meta.type}`, command);

            if (command.skipDeploy) {
              statusMap.set(key, "Skipped");
              continue;
            }

            const deployJson = meta.json || command.data.toJSON();
            command._helpDataJson = deployJson;
            const deployName = String(deployJson?.name || meta.name || "").trim().toLowerCase();
            const deployType = Number(deployJson?.type ?? meta.type ?? 1);
            const alreadyDeploy = client.commandArray.some(
              (c?) =>
                String(c?.name || "").trim().toLowerCase() === deployName &&
                Number(c?.type ?? 1) === deployType,
            );
            if (alreadyDeploy) {
              global.logger.warn?.(`[COMMANDS] Duplicate deploy skipped ${key}`);
              statusMap.set(key, "Duplicate");
              continue;
            }
            client.commandArray.push(deployJson);
            statusMap.set(key, "Loaded");
          } catch (err) {
            global.logger.error(`[COMMANDS] Failed to load ${file}:`, err);
            statusMap.set(key, "Error loading");
          }
        }
      }
    }

    if (LOG_COMMANDS) {
      const table = new ascii().setHeading("Folder", "File", "Status");
      for (const [key, status] of Array.from(statusMap.entries()).sort((a?, b?) =>
        a[0].localeCompare(b[0]),
      )) {
        if (status === "Skipped") continue;
        const [folder, file] = key.split("/");
        table.addRow(folder, file, status);
      }
      global.logger.info(table.toString());
      global.logger.info(`[COMMANDS] Loaded ${client.commands.size} SlashCommands.`);
    }

    if (String(process.env.SITE_API_PROCESS || "").trim() === "1") {
      return;
    }

    const token=process.env.DISCORD_TOKEN||process.env.DISCORD_TOKEN_OFFICIAL||client?.config?.token;
    const clientId=process.env.DISCORD_CLIENT_ID||process.env.DISCORD_CLIENT_ID_OFFICIAL||IDs.bots.ViniliCaffeBot;
    const isPrimary = !client.shard || client.shard.ids?.[0] === 0;
    if (!isPrimary) {
      if (LOG_COMMANDS) global.logger.info(`[COMMANDS] Deploy slash eseguito solo sul primary shard, skip su questo processo.`);
      return;
    }
    const { globalCommands, mainGuildCommands } = splitApplicationCommandsForDeploy(client.commandArray);
    const protectedGuildIds = getProtectedGuildIds();

    const deployCheck = isCommandDeployRequired(BOT_DEPLOY_CACHE_KEY, { clientId }, globalCommands);
    const mainGuildDeployChecks = protectedGuildIds.map((guildId?) => ({
      guildId,
      ...isCommandDeployRequired(BOT_DEPLOY_CACHE_KEY, { clientId, guildId }, mainGuildCommands),
    }));
    const forceDeploy = shouldForceSlashDeploy();
    const mainGuildDeployRequired =
      forceDeploy || mainGuildDeployChecks.some((row?) => row.required);
    const { createTunedREST } = require("../../../shared/discord/discordRestTuning") as typeof import("../../../shared/discord/discordRestTuning");
    const rest = createTunedREST(token);

    if (deployCheck.required || forceDeploy) {
      if (LOG_COMMANDS) {
        global.logger.info(
          `[COMMANDS] Deploy globali richiesto. scope=${deployCheck.scopeKey} prev=${deployCheck.previousHash || "none"} next=${deployCheck.hash}${forceDeploy ? " force=true" : ""} count=${globalCommands.length}`,
        );
      }
      try {
        const me: any = await rest.get(Routes.currentApplication());
        const tokenAppId = me?.id || null;
        if (tokenAppId && String(tokenAppId) !== String(clientId) && LOG_COMMANDS) {
          global.logger.warn(`[COMMANDS] Token appartiene all'app ${tokenAppId}, ma in codice usi clientId ${clientId}. Imposta DISCORD_CLIENT_ID uguale all'Application ID dell'app del token.`);
        }
      } catch (e) {
        if (LOG_COMMANDS) global.logger.warn("[COMMANDS] Impossibile verificare app del token:", e?.message || e);
      }

      try {
        if (LOG_COMMANDS) client.logs.info("[FUNCTION] Refreshing global application (/) commands...");
        await deployGlobalApplicationCommands(rest, clientId, globalCommands);
        markCommandDeployComplete(BOT_DEPLOY_CACHE_KEY, { clientId }, deployCheck.hash);
        if (LOG_COMMANDS) {
          client.logs.success(
            `[FUNCTION] Global commands deployed (${globalCommands.map((c?) => c.name).join(", ") || "none"}).`,
          );
        }
      } catch (error) {
        global.logger.error("[COMMANDS] Failed to deploy global commands:", error);
        if (error?.code === 20012 || error?.status === 403) {
          global.logger.error(
            '[COMMANDS] 20012/403: Se token e ID sono giusti, controlla su Developer Portal che l\'app NON sia in un Team, oppure che il tuo account abbia permesso "Admin" sul Team. Le app in Team possono registrare comandi solo da chi ha i permessi sul Team.',
          );
        }
        client.logs.error("[FUNCTION] Error loading slash commands.");
      }
    } else if (LOG_COMMANDS) {
      global.logger.info(`[COMMANDS] Nessuna modifica ai comandi globali, deploy REST saltato. scope=${deployCheck.scopeKey} hash=${deployCheck.hash}`);
    }

    /* pulsante «Avvia» dell'Attività (Music Quiz dentro Discord) */
    try {
      const esito = await ensureActivityEntryPoint(rest, clientId);
      if (esito !== "presente") global.logger.info(`[COMMANDS] Comando di avvio dell'Attività: ${esito}`);
    } catch {
      /* non blocca l'avvio */
    }

    if (mainGuildDeployRequired) {
      for (const row of mainGuildDeployChecks) {
        if (!forceDeploy && !row.required) continue;
        try {
          if (LOG_COMMANDS) {
            global.logger.info(
              `[COMMANDS] Deploy guild ${row.guildId}: ${mainGuildCommands.length} comandi (main/protected).`,
            );
          }
          await deployGuildApplicationCommands(rest, clientId, row.guildId, mainGuildCommands);
          markCommandDeployComplete(BOT_DEPLOY_CACHE_KEY, { clientId, guildId: row.guildId }, row.hash);
        } catch (error) {
          global.logger.error(
            `[COMMANDS] Failed to deploy guild commands for ${row.guildId}:`,
            error?.message || error,
          );
        }
      }
    } else if (LOG_COMMANDS) {
      global.logger.info("[COMMANDS] Nessuna modifica ai comandi guild main/protected, deploy saltato.");
    }

    try {
      await purgeObsoleteApplicationCommands(rest, clientId, protectedGuildIds);
    } catch (e) {
      global.logger?.warn?.("[COMMANDS] Purge comandi slash obsoleti:", e?.message || e);
    }

    /* /bump (e altri tenant globali) non devono restare anche come comando di gilda → doppione in Integrazioni */
    try {
      const shadowed = await purgeGuildCommandsShadowingGlobals(
        rest,
        clientId,
        protectedGuildIds,
        GLOBAL_TENANT_COMMAND_NAMES,
      );
      if (shadowed > 0) {
        global.logger?.info?.(`[COMMANDS] Rimossi ${shadowed} comandi guild che facevano ombra ai globali.`);
      }
    } catch (e) {
      global.logger?.warn?.("[COMMANDS] Purge guild shadow globali:", e?.message || e);
    }

    /* Se manca un comando guild atteso (es. Traduci), rifai il PUT anche se la cache dice «ok». */
    try {
      const { Routes: R } = require("discord-api-types/v10") as typeof import("discord-api-types/v10");
      for (const guildId of protectedGuildIds) {
        if (!guildId || !mainGuildCommands.length) continue;
        let remote;
        try {
          remote = await rest.get(R.applicationGuildCommands(clientId, guildId));
        } catch {
          continue;
        }
        if (!Array.isArray(remote)) continue;
        const have = new Set(
          remote.map(
            (c?) =>
              `${String(c?.name || "")
                .trim()
                .toLowerCase()}:${Number(c?.type ?? 1)}`,
          ),
        );
        const missing = mainGuildCommands.filter((c?) => {
          const key = `${String(c?.name || "")
            .trim()
            .toLowerCase()}:${Number(c?.type ?? 1)}`;
          return key !== ":" && !have.has(key);
        });
        if (!missing.length) continue;
        global.logger?.warn?.(
          `[COMMANDS] Guild ${guildId}: mancano ${missing.map((c?) => c.name).join(", ")} → redeploy guild.`,
        );
        await deployGuildApplicationCommands(rest, clientId, guildId, mainGuildCommands);
        const row = mainGuildDeployChecks.find((x?) => String(x.guildId) === String(guildId));
        if (row?.hash) {
          markCommandDeployComplete(BOT_DEPLOY_CACHE_KEY, { clientId, guildId }, row.hash);
        }
      }
    } catch (e) {
      global.logger?.warn?.("[COMMANDS] Ensure guild commands:", e?.message || e);
    }

    if (isMultiGuildLayerEnabled()) {
      const giveawayCmd = findGiveawayDeployCommand(mainGuildCommands);
      for (const guild of client.guilds.cache.values()) {
        if (isViniliProtectedGuild(guild.id)) continue;
        try {
          if (giveawayCmd && isTenantFeatureEnabled(guild.id, "giveaway")) {
            const tenantGiveawayBody = [giveawayCmd];
            const deployRow = isCommandDeployRequired(
              BOT_DEPLOY_CACHE_KEY,
              { clientId, guildId: guild.id, scope: "tenant-giveaway" },
              tenantGiveawayBody,
            );
            if (forceDeploy || deployRow.required) {
              await deployGuildApplicationCommands(rest, clientId, guild.id, tenantGiveawayBody);
              markCommandDeployComplete(
                BOT_DEPLOY_CACHE_KEY,
                { clientId, guildId: guild.id, scope: "tenant-giveaway" },
                deployRow.hash,
              );
              if (LOG_COMMANDS) {
                global.logger.info(
                  `[COMMANDS] Deploy /giveaway su tenant ${guild.id} (${resolveGuildAccess(guild.id)?.entry?.label || guild.name || "?"}).`,
                );
              }
            }
          } else {
            await clearGuildApplicationCommands(rest, clientId, guild.id).catch(() => null);
          }
        } catch (error) {
          global.logger?.warn?.(
            `[COMMANDS] Tenant slash sync failed for ${guild.id}:`,
            error?.message || error,
          );
        }
      }
    }
  };
};
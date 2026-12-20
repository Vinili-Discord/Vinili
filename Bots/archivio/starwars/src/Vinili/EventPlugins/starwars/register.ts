/**
 * Plugin Star Wars — entrypoint unico per minigiochi Discord auto-spawn.
 * Prefix SW restano caricati ma gated a runtime (kill-switch + starWarsRuntimeGate).
 */
"use strict";

const { isStarWarsRuntimeDisabled } = require("./runtimeKillSwitch") as typeof import("./runtimeKillSwitch");

function registerStarWarsPlugin(client?) {
  if (isStarWarsRuntimeDisabled(client)) {
    return { ok: true, enabled: false };
  }
  try {
    const { startStarWarsMinigamesLoop } = require("../../Services/Community/starWarsDiscordMinigamesService") as typeof import("../../Services/Community/starWarsDiscordMinigamesService");
    startStarWarsMinigamesLoop(client);
  } catch (err) {
    global.logger?.warn?.("[EventPlugin:starwars] minigames loop:", err?.message || err);
  }
  try {
    const { startStarWarsQuizMalusLoop } = require("../../Services/Community/starWarsQuizMalusService") as typeof import("../../Services/Community/starWarsQuizMalusService");
    startStarWarsQuizMalusLoop(client);
  } catch (err) {
    global.logger?.warn?.("[EventPlugin:starwars] quiz malus loop:", err?.message || err);
  }
  try {
    const { startStarWarsEconomyChannelLockLoop } = require("../../Services/Community/starWarsEconomyChannelLockService") as typeof import("../../Services/Community/starWarsEconomyChannelLockService");
    startStarWarsEconomyChannelLockLoop(client);
  } catch (err) {
    global.logger?.warn?.("[EventPlugin:starwars] economy channel lock:", err?.message || err);
  }
  try {
    const { startStarWarsAdventRemindLoop } = require("../../Services/Community/starWarsAdventRemindService") as typeof import("../../Services/Community/starWarsAdventRemindService");
    startStarWarsAdventRemindLoop(client);
  } catch (err) {
    global.logger?.warn?.("[EventPlugin:starwars] advent remind:", err?.message || err);
  }
  try {
    const { startStarWarsGaraRemindLoop } = require("../../Services/Community/starWarsGaraRemindService") as typeof import("../../Services/Community/starWarsGaraRemindService");
    startStarWarsGaraRemindLoop(client);
  } catch (err) {
    global.logger?.warn?.("[EventPlugin:starwars] gara remind:", err?.message || err);
  }
  try {
    const { startStarWarsAccademiaRemindLoop } = require("../../Services/Community/starWarsAccademiaRemindService") as typeof import("../../Services/Community/starWarsAccademiaRemindService");
    startStarWarsAccademiaRemindLoop(client);
  } catch (err) {
    global.logger?.warn?.("[EventPlugin:starwars] accademia remind:", err?.message || err);
  }
  if (String(process.env.BOOT_VERBOSE || "").trim() === "1") {
    global.logger?.info?.("[EventPlugin:starwars] registered");
  }
  return { ok: true, enabled: true };
}

export = { registerStarWarsPlugin, isStarWarsRuntimeDisabled };

const IDs = require("../../Config/ids") as typeof import("../../Config/ids");
const { createCommandUsageLogger } = require("../../../shared/logging/createCommandUsageLogger") as typeof import("../../../shared/logging/createCommandUsageLogger");
const { createInteractionCommandLogging } = require("../../../shared/discord/createCommandLoggingEvents") as typeof import("../../../shared/discord/createCommandLoggingEvents");

const twinE = require("../../../shared/emojis/twinSafeEmojis") as typeof import("../../../shared/emojis/twinSafeEmojis");
const usageLogger = createCommandUsageLogger(IDs, {
  truncateFields: false,
  requireTextBased: true,
  userFieldIcon: twinE.user,
});
const event = createInteractionCommandLogging({
  logCommandUsage: usageLogger.logCommandUsage,
  channelId: IDs.channels.commandLogChannel,
});

export = Object.assign(event, usageLogger);

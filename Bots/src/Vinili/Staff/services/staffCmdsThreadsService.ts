const { ThreadAutoArchiveDuration, ChannelType, MessageType } = require("discord.js") as typeof import("discord.js");
const IDs = require("../../Config/ids") as typeof import("../../Config/ids");
const { getGuildChannelCached } = require("../../../shared/discord/interactionEntityCache") as typeof import("../../../shared/discord/interactionEntityCache");
const {
  getStaffCmdsThreadIds,
  setStaffCmdsThreadId,
  getStaffCmdsHubMessageId,
  setStaffCmdsHubMessageId,
  getPartnerPmDailyThreadId,
  setPartnerPmDailyThreadId,
} = require("../../Community/services/globalSettingsBucket") as typeof import("../../Community/services/globalSettingsBucket");
const { addUserIdsToThread, hydrateGuildMembersForRolePings, collectHumanMemberIdsWithRole } = require("../../Community/utils/threadRoleMembers") as typeof import("../../Community/utils/threadRoleMembers");
const { setStaffCmdsThreadIdsCache } = require("../../Staff/utils/staffCmdsChannelUtils") as typeof import("../../Staff/utils/staffCmdsChannelUtils");
const {
  resolveStaffThreadQualifyingRoleIds,
  memberHasStaffThreadAccess,
  memberQualifiesForStaffThreadSpec,
} = require("../../Staff/utils/staffThreadQualification") as typeof import("../../Staff/utils/staffThreadQualification");
const {
  resolveExistingStaffThread,
  normalizeThreadName,
} = require("../../Staff/utils/staffManagedThreadResolve") as typeof import("../../Staff/utils/staffManagedThreadResolve");

let ensureCmdsThreadsPromise = null;

/** Nomi italiani legacy: si cercano e si rinominano, senza ricreare il thread. */
const STAFF_CMDS_THREAD_NAME_ALIASES = {
  pm: ["Comandi Partner Manager"],
  high: ["Comandi High Staff"],
};

/* pm cmds: migrato a IDs.channels.partnerCmds. Resta solo high cmds come thread. */
const STAFF_CMDS_THREAD_SPECS = [
  {
    key: "high",
    name: "༄🌡️︲high᲼cmds",
    roleIds: () => [IDs.roles?.Founder, IDs.roles?.Manager, IDs.roles?.Admin].filter(Boolean).map(String),
    introLines: (mentions?) => [
      `${mentions} **Commands High Staff**`,
      "Comandi riservati all'High Staff (backup, security, moderazione avanzata, giveaway, ecc.).",
    ],
  },
];

function specRoleIds(spec?) {
  return resolveStaffThreadQualifyingRoleIds(spec);
}

function memberQualifiesForSpec(member?, spec?) {
  return memberQualifiesForStaffThreadSpec(member, spec);
}

function buildStaffCmdsParentRoleOverwrite(roleId?) {
  return {
    ViewChannel: true,
    ReadMessageHistory: true,
    SendMessages: false,
    SendMessagesInThreads: true,
    AttachFiles: true,
    EmbedLinks: true,
    AddReactions: true,
    UseExternalEmojis: true,
  };
}

function isTransientOverwriteError(err?) {
  const msg = String(err?.message || err || "");
  return (
    /other side closed/i.test(msg) ||
    /ECONNRESET|ETIMEDOUT|EAI_AGAIN|socket hang up|UND_ERR/i.test(msg) ||
    Number(err?.status ?? err?.statusCode ?? 0) >= 500
  );
}

/** Ruolo cancellato / ID non più valido (es. Partner Manager archiviato). */
function isMissingOverwriteTargetError(err?) {
  const msg = String(err?.message || err || "");
  return /not a User nor a Role|Unknown Role|Unknown Member|Invalid Form Body/i.test(msg);
}

async function guildHasRole(guild?, roleId?) {
  const rid = String(roleId || "").trim();
  if (!guild || !rid) return false;
  if (guild.roles?.cache?.get?.(rid)) return true;
  if (typeof guild.roles?.fetch !== "function") return false;
  const role = await guild.roles.fetch(rid).catch(() => null);
  return Boolean(role);
}

async function ensureStaffCmdsParentRoleOverwrite(parent?, roleId?) {
  if (!parent?.permissionOverwrites?.edit || !roleId) return;
  const rid = String(roleId);
  if (!(await guildHasRole(parent.guild, rid))) return;
  const perms = buildStaffCmdsParentRoleOverwrite(rid);
  const reason = "Accesso thread comandi staff (solo thread, non canale padre)";
  let lastErr = null;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      await parent.permissionOverwrites.edit(rid, perms, { reason });
      return;
    } catch (err) {
      lastErr = err;
      if (isMissingOverwriteTargetError(err)) return;
      if (!isTransientOverwriteError(err) || attempt === 2) break;
      await new Promise((r) => setTimeout(r, 350 * (attempt + 1)));
    }
  }
  if (lastErr && !isTransientOverwriteError(lastErr) && !isMissingOverwriteTargetError(lastErr)) {
    global.logger?.warn?.("[STAFF CMDS THREAD] Overwrite ruolo fallito:", rid, lastErr?.message || lastErr);
  }
}

async function ensureStaffCmdsParentRoleOverwrites(parent?) {
  /* Admin, Manager e CEO: Partner Manager è archiviato (ID ruolo non più valido su Discord). */
  for (const roleId of [IDs.roles?.Founder, IDs.roles?.Manager, IDs.roles?.Admin]) {
    const highRole = String(roleId || "").trim();
    if (highRole) await ensureStaffCmdsParentRoleOverwrite(parent, highRole);
  }
}

async function deleteThreadOpeningMessage(thread?) {
  if (!thread?.id) return;
  try {
    if (typeof thread.fetchStarterMessage === "function") {
      const starter = await thread.fetchStarterMessage().catch(() => null);
      if (starter?.deletable) {
        await starter.delete("Rimozione messaggio apertura thread comandi staff").catch(() => {});
        return;
      }
    }
  } catch (_) {}
  const batch = await thread.messages.fetch({ limit: 5 }).catch(() => null);
  if (!batch?.size) return;
  for (const m of batch.values()) {
    const t = Number(m.type);
    if (t === MessageType.ThreadCreated || t === MessageType.ThreadStarterMessage) {
      await m.delete().catch(() => {});
      return;
    }
  }
}

async function populateThreadMembers(thread?, guild?, spec?, opts: Record<string, any> = {}) {
  const roleIds = specRoleIds(spec);
  const logTag = opts.logTag || "[STAFF CMDS THREAD]";
  if (thread?.members?.fetch) {
    await thread.members.fetch().catch(() => null);
  }
  if (opts.hydrate !== false) {
    await hydrateGuildMembersForRolePings(guild, logTag);
  }
  const totals = { added: 0, failed: 0, skipped: 0 };
  const allowedUserIds = new Set();
  for (const roleId of roleIds) {
    const memberIds = await collectHumanMemberIdsWithRole(guild, roleId, { logTag, hydrate: false });
    for (const userId of memberIds) {
      let member = guild.members.cache.get(userId) || null;
      if (!member && String(spec.key) === "high") {
        member = await guild.members.fetch(userId).catch(() => null);
      }
      if (member && !memberQualifiesForSpec(member, spec)) {
        totals.skipped += 1;
        continue;
      }
      allowedUserIds.add(String(userId));
    }
  }
  if (allowedUserIds.size) {
    const userStats = await addUserIdsToThread(thread, [...allowedUserIds], { logTag });
    totals.added += userStats.added;
    totals.failed += userStats.failed;
    totals.skipped += userStats.skipped;
  }
  const reviewerUserIds = spec.reviewerUserIds?.() || [];
  if (reviewerUserIds.length) {
    const userStats = await addUserIdsToThread(thread, reviewerUserIds, { logTag });
    totals.added += userStats.added;
    totals.failed += userStats.failed;
    totals.skipped += userStats.skipped;
  }
    try {
    const { pruneUnauthorizedStaffThreadMembers } = require("../../Staff/utils/staffManagedThreadsGuard") as typeof import("../../Staff/utils/staffManagedThreadsGuard");
    await pruneUnauthorizedStaffThreadMembers(thread, {
      zone: "cmds",
      spec,
      memberQualifiesForSpec,
    }, null);
  } catch (_) {}
  return totals;
}

async function sendThreadIntro(thread?, spec?) {
  const roleIds = spec.roleIds?.() || [];
  const userIds = spec.reviewerUserIds?.() || [];
  const mentions = [
    ...roleIds.map((rid?) => `<@&${rid}>`),
    ...userIds.map((uid?) => `<@${uid}>`),
  ].join(" ");
  const content = spec.introLines(mentions).join("\n");
  await thread
    .send({
      content,
      allowedMentions: { roles: roleIds, users: userIds },
    })
    .catch((err?) => {
      global.logger?.warn?.("[STAFF CMDS THREAD] Intro fallita:", spec.key, err?.message || err);
    });
}

async function deleteThreadIfAny(client?, threadId?) {
  const id = String(threadId || "").trim();
  if (!/^\d{16,22}$/.test(id)) return;
  const ch = client.channels?.cache?.get(id) || (await client.channels.fetch(id).catch(() => null));
  if (!ch?.isThread?.()) return;
  await ch.delete("Sostituzione thread comandi staff").catch((err?) => {
    global.logger?.warn?.("[STAFF CMDS THREAD] Eliminazione thread fallita:", id, err?.message || err);
  });
}

async function createStaffCmdsThread(parent?, guild?, spec?) {
  let name = String(spec.name || "Commands staff").replace(/\s+/g, " ").trim();
  if (name.length > 100) name = name.slice(0, 100);
  const thread = await parent.threads
    .create({
      name,
      type: ChannelType.PrivateThread,
      autoArchiveDuration: ThreadAutoArchiveDuration.OneWeek,
      invitable: false,
      reason: `Thread comandi staff — ${spec.name}`,
    })
    .catch((err?) => {
      global.logger?.error?.("[STAFF CMDS THREAD] Creazione fallita:", spec.key, err?.message || err);
      return null;
    });
  if (!thread) return null;
  await deleteThreadOpeningMessage(thread);
  await populateThreadMembers(thread, guild, spec);
  await sendThreadIntro(thread, spec);
  return thread;
}

async function ensureStaffCmdsThreadName(thread?, spec?) {
  const wanted = String(spec?.name || "").replace(/\s+/g, " ").trim();
  if (!thread?.setName || !wanted) return thread;
  if (normalizeThreadName(thread.name) === normalizeThreadName(wanted)) return thread;
  const renamed = await thread.setName(wanted.slice(0, 100), "Rinomina thread Commands staff").catch((err?) => {
    global.logger?.warn?.("[STAFF CMDS THREAD] Rinomina fallita:", spec.key, err?.message || err);
    return null;
  });
  return renamed || thread;
}

async function ensureStaffCmdsThread(client?, guild?, parent?, spec?, savedId?) {
  const logTag = "[STAFF CMDS THREAD]";
  const existing = await resolveExistingStaffThread(client, parent, spec.name, savedId, logTag, {
    aliasNames: STAFF_CMDS_THREAD_NAME_ALIASES[spec.key] || [],
    acceptSavedUnderParent: true,
  });
  if (existing) {
    if (String(existing.id) !== String(savedId || "")) {
      await setStaffCmdsThreadId(spec.key, existing.id);
    }
    return ensureStaffCmdsThreadName(existing, spec);
  }

  /* Non ricreare thread cancellati a mano: al boot bastava un id morto in BotState per rifarli. */
  if (savedId) {
    await setStaffCmdsThreadId(spec.key, null);
    global.logger?.warn?.(
      `${logTag} thread assente (key=${spec.key} saved=${savedId}) — NON ricreato, id pulito.`,
    );
  }
  return null;
}

async function retireStaffCmdsHubMessage(parent?) {
  if (!parent?.messages?.fetch) return;
  const existingId = await getStaffCmdsHubMessageId();
  if (existingId) {
    const msg = await parent.messages.fetch(existingId).catch(() => null);
    if (msg?.deletable) await msg.delete().catch(() => null);
    else if (msg?.pinned) await msg.unpin().catch(() => null);
    await setStaffCmdsHubMessageId(null);
  }
  const recent = await parent.messages.fetch({ limit: 25 }).catch(() => null);
  if (!recent?.size) return;
  for (const message of recent.values()) {
    if (Number(message.type) === MessageType.ChannelPinnedMessage) {
      await message.delete().catch(() => null);
    }
  }
}

async function ensureStaffCmdsThreadsOnReadyImpl(client?) {
  const guildId = String(IDs.guilds?.main || "");
  const parentId = String(IDs.channels?.staffCmds || "").trim();
  if (!guildId || !parentId) {
    global.logger?.warn?.("[STAFF CMDS THREAD] Manca main guild o staffCmds in ids.");
    return;
  }
  const guild = client.guilds.cache.get(guildId) || (await client.guilds.fetch(guildId).catch(() => null));
  if (!guild) return;
  const parent = guild.channels.cache.get(parentId) || (await getGuildChannelCached(guild, parentId));
  if (!parent?.threads?.create) {
    global.logger?.warn?.("[STAFF CMDS THREAD] Canale non valido per thread:", parentId);
    return;
  }
  await ensureStaffCmdsParentRoleOverwrites(parent);
  const saved = await getStaffCmdsThreadIds();
  const partnerCmds = String(IDs.channels?.partnerCmds || "").trim();
  /* Seed BotState/cache col canale dedicato PM cmds (niente più thread pm). */
  if (partnerCmds && String(saved?.pm || "") !== partnerCmds) {
    await setStaffCmdsThreadId("pm", partnerCmds);
  }
  const savedAfter = { ...saved, ...(partnerCmds ? { pm: partnerCmds } : {}) };
  setStaffCmdsThreadIdsCache(savedAfter);
  const threadIds = { ...savedAfter };
  for (const spec of STAFF_CMDS_THREAD_SPECS) {
    const thread = await ensureStaffCmdsThread(client, guild, parent, spec, savedAfter[spec.key]);
    if (thread?.id) threadIds[spec.key] = String(thread.id);
  }
  setStaffCmdsThreadIdsCache(threadIds);
  await hydrateGuildMembersForRolePings(guild, "[STAFF CMDS THREAD]");
  for (const spec of STAFF_CMDS_THREAD_SPECS) {
    const threadId = threadIds[spec.key];
    if (!threadId) continue;
    const thread =
      client.channels?.cache?.get(threadId) || (await client.channels.fetch(threadId).catch(() => null));
    if (thread?.isThread?.()) {
      const stats = await populateThreadMembers(thread, guild, spec, { hydrate: false });
      if (spec.key === "pm" && stats && (stats.added > 0 || stats.failed > 0)) {
        global.logger?.info?.(
          `[STAFF CMDS THREAD] PM sync membri: added=${stats.added} failed=${stats.failed} skipped=${stats.skipped}`,
        );
      }
    }
  }
  await retireStaffCmdsHubMessage(parent);
  await retireLegacyPartnerPmCommandsThread(client);
}

function ensureStaffCmdsThreadsOnReady(client?) {
  if (ensureCmdsThreadsPromise) return ensureCmdsThreadsPromise;
  ensureCmdsThreadsPromise = ensureStaffCmdsThreadsOnReadyImpl(client).finally(() => {
    ensureCmdsThreadsPromise = null;
  });
  return ensureCmdsThreadsPromise;
}

async function retireLegacyPartnerPmCommandsThread(client?) {
  const legacyId = await getPartnerPmDailyThreadId();
  if (!legacyId) return;
  await deleteThreadIfAny(client, legacyId);
  await setPartnerPmDailyThreadId(null);
}

async function syncStaffCmdsThreadsForMemberChange(oldMember?, newMember?) {
  if (String(newMember.guild?.id || "") !== String(IDs.guilds?.main || "")) return;
  const client = newMember.client;
  const saved = await getStaffCmdsThreadIds();
  setStaffCmdsThreadIdsCache(saved);
  for (const spec of STAFF_CMDS_THREAD_SPECS) {
    const threadId = saved[spec.key];
    if (!threadId) continue;
    const thread =
      client.channels?.cache?.get(threadId) || (await client.channels.fetch(threadId).catch(() => null));
    /* Canali dedicati (non thread): accesso via ruoli/overwrites, niente members.add. */
    if (!thread?.isThread?.() || !thread.members) continue;
    const had = memberHasStaffThreadAccess(oldMember, spec);
    const has = memberHasStaffThreadAccess(newMember, spec);
    if (had === has) continue;
    if (had === true && has === false) {
      await thread.members.remove(newMember.id).catch(() => {});
      continue;
    }
    if (has !== true) continue;
    const parentId = String(IDs.channels?.staffCmds || "").trim();
    const parent =
      newMember.guild.channels.cache.get(parentId) ||
      (await getGuildChannelCached(newMember.guild, parentId).catch(() => null));
    if (parent) {
      for (const roleId of spec.roleIds?.() || []) {
        await ensureStaffCmdsParentRoleOverwrite(parent, roleId);
      }
    }
    await thread.members.add(newMember.id).catch(() => {});
  }
}

function startStaffCmdsThreadsLoop(client?) {
  setImmediate(() => {
    getStaffCmdsThreadIds()
      .then((ids?) => setStaffCmdsThreadIdsCache(ids))
      .catch(() => null);
    ensureStaffCmdsThreadsOnReady(client).catch((err?) =>
      global.logger?.warn?.("[STAFF CMDS THREAD] Avvio immediato fallito:", err?.message || err),
    );
  });
}

export = {
  STAFF_CMDS_THREAD_SPECS,
  startStaffCmdsThreadsLoop,
  syncStaffCmdsThreadsForMemberChange,
  memberQualifiesForSpec,
};
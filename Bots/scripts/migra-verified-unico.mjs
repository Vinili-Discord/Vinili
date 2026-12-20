#!/usr/bin/env node
/**
 * Unisce i tre ruoli Verified in uno solo, uguale per tutti.
 *
 *   node Bots/scripts/migra-verified-unico.mjs           prova, non scrive
 *   node Bots/scripts/migra-verified-unico.mjs --apply   esegue
 *
 * Tiene ༄ Verified (ex he/him), sposta chi ha she/her o they/them,
 * aggiorna backup e snapshot, poi cancella gli altri due ruoli.
 */
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const KEEP = "1544830808303468564";
const DROP = ["1544830810358685728", "1544830813135315014"];
const LEGACY = new Set([KEEP, ...DROP]);
const GUILD = "1329080093599076474";
const ROLE_NAME = "༄ Verified";
const ROLE_PERMS = "67158016";
const PIC_PERMS = "1544830789760454759";
const MUTED = "1442568884833095832";
const APPLY = process.argv.includes("--apply");

function loadEnv(file) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!m) continue;
    let v = m[2].trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    if (!process.env[m[1]]) process.env[m[1]] = v;
  }
}

const here = path.dirname(fileURLToPath(import.meta.url));
loadEnv("/opt/bot/.env");
loadEnv("/opt/bot/bots-ts/.env");
loadEnv(path.join(here, "..", ".env"));

const token = String(process.env.DISCORD_TOKEN_OFFICIAL || "").trim();
const mongoUrl = String(process.env.MONGO_URL || "").trim();
if (!token) {
  console.error("Manca DISCORD_TOKEN_OFFICIAL");
  process.exit(1);
}

function mongoDriver() {
  const require = createRequire(import.meta.url);
  const candidates = [
    "/opt/bot/bots-ts/node_modules/mongodb",
    path.join(here, "..", "node_modules", "mongodb"),
    path.join(here, "..", "..", "node_modules", "mongodb"),
  ];
  for (const c of candidates) {
    try {
      return require(c);
    } catch {}
  }
  throw new Error("Driver mongodb non trovato");
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function api(method, route, body) {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const res = await fetch(`https://discord.com/api/v10${route}`, {
      method,
      headers: {
        Authorization: `Bot ${token}`,
        "Content-Type": "application/json",
        "X-Audit-Log-Reason": "Migrazione ruoli Verified",
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (res.status === 429) {
      const retry = Number(res.headers.get("retry-after") || 1);
      await sleep(Math.ceil(retry * 1000) + 250);
      continue;
    }
    const text = await res.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = text;
    }
    if (!res.ok) {
      const msg = typeof json === "object" ? json?.message : String(json || "");
      throw new Error(`${method} ${route} → ${res.status} ${msg}`);
    }
    return json;
  }
  throw new Error(`${method} ${route} → troppi 429`);
}

function mapRoleIds(ids) {
  const out = [];
  let changed = false;
  for (const raw of Array.isArray(ids) ? ids : []) {
    const id = String(raw || "").trim();
    if (!id) continue;
    if (LEGACY.has(id)) {
      if (id !== KEEP) changed = true;
      if (!out.includes(KEEP)) out.push(KEEP);
      else if (id === KEEP) changed = true;
      continue;
    }
    if (!out.includes(id)) out.push(id);
  }
  if (!changed && Array.isArray(ids) && ids.map(String).join(",") !== out.join(",")) changed = true;
  return { ids: out, changed };
}

function mapRoleFingerprints(roles) {
  if (!Array.isArray(roles)) return { roles, changed: false };
  const out = [];
  let changed = false;
  let kept = false;
  for (const role of roles) {
    const id = String(role?.id || "");
    if (!LEGACY.has(id)) {
      out.push(role);
      continue;
    }
    changed = changed || id !== KEEP || String(role?.name || "") !== ROLE_NAME;
    if (kept) continue;
    kept = true;
    out.push({ ...role, id: KEEP, name: ROLE_NAME });
  }
  return { roles: out, changed };
}

async function listMembers() {
  const members = [];
  let after = "0";
  for (;;) {
    const batch = await api("GET", `/guilds/${GUILD}/members?limit=1000&after=${after}`);
    if (!Array.isArray(batch) || !batch.length) break;
    members.push(...batch);
    after = batch[batch.length - 1].user.id;
    if (batch.length < 1000) break;
  }
  return members;
}

function rewriteAnnouncementMap(map) {
  const guild = map?.[GUILD];
  const rules = guild?.roles?.rules;
  if (!Array.isArray(rules)) return { changed: false, rules: 0 };
  const hits = rules.filter((rule) => (rule?.roleIds || []).some((id) => LEGACY.has(String(id))));
  if (!hits.length) return { changed: false, rules: 0 };
  const marks = ["ʰᵉᐟʰⁱᵐ", "ˢʰᵉᐟʰᵉʳ", "ⁿ^ᐟꜝ", "he/him", "she/her", "they/them"];
  const already =
    hits.length === 1 &&
    (hits[0].roleIds || []).length === 1 &&
    String(hits[0].roleIds[0]) === KEEP &&
    !marks.some((mark) => JSON.stringify(hits[0]).includes(mark));
  if (already) return { changed: false, rules: 1 };
  const base = hits.find((rule) => (rule.roleIds || []).map(String).includes(KEEP)) || hits[0];
  const rewrite = (value) => {
    if (typeof value === "string") {
      let out = value;
      for (const mark of marks) out = out.split(mark).join("");
      return out.replace(/Verified\s{2,}/g, "Verified ");
    }
    if (Array.isArray(value)) return value.map(rewrite);
    if (value && typeof value === "object") {
      const next = {};
      for (const [k, v] of Object.entries(value)) next[k] = rewrite(v);
      return next;
    }
    return value;
  };
  const merged = {
    ...base,
    name: "Nuovx Verified",
    enabled: hits.some((rule) => rule.enabled),
    roleIds: [KEEP],
    draft: rewrite(base.draft),
    dm: rewrite(base.dm),
  };
  const first = rules.indexOf(hits[0]);
  const nextRules = rules.filter((rule) => !(rule?.roleIds || []).some((id) => LEGACY.has(String(id))));
  nextRules.splice(Math.min(first, nextRules.length), 0, merged);
  guild.roles.rules = nextRules;
  return { changed: true, rules: hits.length };
}

const roles = await api("GET", `/guilds/${GUILD}/roles`);
const keepRole = roles.find((r) => r.id === KEEP);
if (!keepRole) {
  console.error("Ruolo da tenere non trovato");
  process.exit(1);
}
const dropRoles = DROP.map((id) => roles.find((r) => r.id === id)).filter(Boolean);
console.log(`ruolo tenuto: ${keepRole.name} (${KEEP}) permessi ${keepRole.permissions}`);
for (const role of dropRoles) console.log(`ruolo da cancellare: ${role.name} (${role.id})`);

const members = await listMembers();
const movers = members.filter((m) => (m.roles || []).some((id) => DROP.includes(id)));
const already = members.filter((m) => (m.roles || []).includes(KEEP)).length;
console.log(`membri letti ${members.length} · già sul ruolo tenuto ${already} · da spostare ${movers.length}`);

let db = null;
let mongo = null;
if (mongoUrl) {
  const { MongoClient } = mongoDriver();
  mongo = new MongoClient(mongoUrl);
  await mongo.connect();
  db = mongo.db();
}

const leaveDocs = db
  ? await db.collection("userleavebackups").find({
      $or: [{ restoreRoleIds: { $in: [...LEGACY] } }, { rejoinTrackedRoleIds: { $in: [...LEGACY] } }],
    }).toArray()
  : [];
const profileDocs = db
  ? await db.collection("activityuserprofiles").find({
      $or: [
        { "profile.muteRoleSnapshot.roleIds": { $in: [...LEGACY] } },
        { "profile.discordState.roleIds": { $in: [...LEGACY] } },
        { "profile.discordState.roles.id": { $in: [...LEGACY] } },
      ],
    }).project({
      userId: 1,
      "profile.muteRoleSnapshot.roleIds": 1,
      "profile.discordState.roleIds": 1,
      "profile.discordState.roles": 1,
    }).toArray()
  : [];
const historyDocs = db
  ? await db.collection("userfulldiscordstatehistories").find({
      $or: [{ "state.roleIds": { $in: [...LEGACY] } }, { "state.roles.id": { $in: [...LEGACY] } }],
    }).project({ "state.roleIds": 1, "state.roles": 1 }).toArray()
  : [];
const ticketDocs = db
  ? await db.collection("sitewebtickets").find({
      $or: [{ perkRoleId: { $in: DROP } }, { perkRoleKey: { $in: ["he", "she", "they"] } }],
    }).project({ perkRoleId: 1, perkRoleKey: 1 }).toArray()
  : [];

let announceChanged = false;
let announceHits = 0;
let compact = null;
if (db) {
  compact = await db.collection("botstates").findOne({ key: "__bot_state_compact__" });
  const map = compact?.value?.["multiGuildAnnouncements.v1"];
  const rewritten = rewriteAnnouncementMap(map);
  announceChanged = rewritten.changed;
  announceHits = rewritten.rules;
}

console.log(`backup uscita ${leaveDocs.length} · profili ${profileDocs.length} · storico ${historyDocs.length} · ticket ${ticketDocs.length} · annunci da unire ${announceChanged ? announceHits : 0}`);

if (!APPLY) {
  console.log("prova: nessuna modifica. Rilancia con --apply");
  if (mongo) await mongo.close();
  process.exit(0);
}

if (String(process.env.VC_SUPPRESS_SOCIAL_ROLE_ANNOUNCES || "").trim() !== "1") {
  console.error("Prima di --apply imposta VC_SUPPRESS_SOCIAL_ROLE_ANNOUNCES=1 e riavvia il bot, così la migrazione non annuncia di nuovo chi è già verificato.");
  if (mongo) await mongo.close();
  process.exit(1);
}

const unionPerms = [keepRole, ...dropRoles].reduce((acc, role) => acc | BigInt(role.permissions || 0), 0n);
const nextPerms = String(unionPerms > 0n ? unionPerms : BigInt(ROLE_PERMS));
if (keepRole.name !== ROLE_NAME || String(keepRole.permissions) !== nextPerms) {
  await api("PATCH", `/guilds/${GUILD}/roles/${KEEP}`, { name: ROLE_NAME, permissions: nextPerms });
  console.log(`ruolo rinominato in ${ROLE_NAME}, permessi ${nextPerms}`);
}

let moved = 0;
let failed = 0;
for (const member of movers) {
  const userId = member.user.id;
  const have = new Set(member.roles || []);
  try {
    if (!have.has(KEEP)) {
      await api("PUT", `/guilds/${GUILD}/members/${userId}/roles/${KEEP}`);
      have.add(KEEP);
    }
    for (const id of DROP) {
      if (!have.has(id)) continue;
      await api("DELETE", `/guilds/${GUILD}/members/${userId}/roles/${id}`);
    }
    if (!have.has(MUTED) && !have.has(PIC_PERMS)) {
      await api("PUT", `/guilds/${GUILD}/members/${userId}/roles/${PIC_PERMS}`);
    }
    moved += 1;
  } catch (err) {
    failed += 1;
    console.error(`membro ${userId}: ${err.message}`);
  }
  await sleep(350);
}
console.log(`spostati ${moved}, errori ${failed}`);
if (failed) {
  console.error("Mi fermo prima di cancellare i ruoli.");
  if (mongo) await mongo.close();
  process.exit(1);
}

if (db) {
  for (const doc of leaveDocs) {
    const restore = mapRoleIds(doc.restoreRoleIds);
    const tracked = mapRoleIds(doc.rejoinTrackedRoleIds);
    if (!restore.changed && !tracked.changed) continue;
    await db.collection("userleavebackups").updateOne(
      { _id: doc._id },
      { $set: { restoreRoleIds: restore.ids, rejoinTrackedRoleIds: tracked.ids } },
    );
  }
  for (const doc of profileDocs) {
    const set = {};
    const mute = mapRoleIds(doc.profile?.muteRoleSnapshot?.roleIds);
    if (mute.changed) set["profile.muteRoleSnapshot.roleIds"] = mute.ids;
    const stateIds = mapRoleIds(doc.profile?.discordState?.roleIds);
    if (stateIds.changed) set["profile.discordState.roleIds"] = stateIds.ids;
    const fingers = mapRoleFingerprints(doc.profile?.discordState?.roles);
    if (fingers.changed) set["profile.discordState.roles"] = fingers.roles;
    if (Object.keys(set).length) {
      await db.collection("activityuserprofiles").updateOne({ _id: doc._id }, { $set: set });
    }
  }
  for (const doc of historyDocs) {
    const set = {};
    const ids = mapRoleIds(doc.state?.roleIds);
    if (ids.changed) set["state.roleIds"] = ids.ids;
    const fingers = mapRoleFingerprints(doc.state?.roles);
    if (fingers.changed) set["state.roles"] = fingers.roles;
    if (Object.keys(set).length) {
      await db.collection("userfulldiscordstatehistories").updateOne({ _id: doc._id }, { $set: set });
    }
  }
  for (const doc of ticketDocs) {
    await db.collection("sitewebtickets").updateOne(
      { _id: doc._id },
      { $set: { perkRoleId: KEEP, perkRoleKey: "selfie" } },
    );
  }
  if (announceChanged && compact) {
    await db.collection("botstates").updateOne(
      { key: "__bot_state_compact__" },
      { $set: { "value.multiGuildAnnouncements.v1": compact.value["multiGuildAnnouncements.v1"] } },
    );
  }
  console.log("archivio aggiornato");
}

const afterMembers = await listMembers();
const leftover = afterMembers.filter((m) => (m.roles || []).some((id) => DROP.includes(id)));
if (leftover.length) {
  console.error(`ancora ${leftover.length} membri sui ruoli vecchi: non cancello`);
  if (mongo) await mongo.close();
  process.exit(1);
}

for (const id of DROP) {
  const still = roles.find((r) => r.id === id) || dropRoles.find((r) => r.id === id);
  if (!still && !(await api("GET", `/guilds/${GUILD}/roles`)).some((r) => r.id === id)) continue;
  await api("DELETE", `/guilds/${GUILD}/roles/${id}`);
  console.log(`cancellato ${id}`);
}

const finalRoles = await api("GET", `/guilds/${GUILD}/roles`);
const verifiedLeft = finalRoles.filter((r) => /verified/i.test(r.name) && r.id !== "1544830797771710597");
console.log("ruoli verified rimasti:", verifiedLeft.map((r) => `${r.name} ${r.id}`).join(" · ") || "nessuno");
if (mongo) await mongo.close();
console.log("migrazione completata");

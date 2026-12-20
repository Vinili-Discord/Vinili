/**
 * Tuning REST Discord condiviso: keep-alive undici + opzioni Client/REST.
 * Non riduce la RTT di rete verso Discord (~50ms EU), ma evita handshake TLS
 * ripetuti e ritardi da offset/retry aggressivi.
 */
let sharedAgent = null;

function preferIpv4Dns() {
  try {
    const dns = require("dns") as typeof import("dns");
    if (typeof dns.setDefaultResultOrder === "function") {
      dns.setDefaultResultOrder("ipv4first");
    }
  } catch (_) {}
}

function getSharedDiscordRestAgent() {
  if (sharedAgent) return sharedAgent;
  try {
    const { Agent } = require("undici") as typeof import("undici");
    sharedAgent = new Agent({
      connections: 16,
      pipelining: 1,
      keepAliveTimeout: 60_000,
      keepAliveMaxTimeout: 120_000,
      connect: {
        timeout: 8_000,
        // Preferisci IPv4 se disponibile (su OVH EU spesso path migliore di IPv6).
        // undici rispetta anche dns.setDefaultResultOrder.
      },
    });
  } catch (_) {
    sharedAgent = null;
  }
  return sharedAgent;
}

/** Opzioni `rest` per `new Client({ rest })`. */
function buildDiscordJsRestOptions(overrides: Record<string, any> = {}) {
  preferIpv4Dns();
  const agent = getSharedDiscordRestAgent();
  const out: Record<string, any> = {
    /* Default d.js è 50ms oltre il reset rate-limit: abbassa coda post-429. */
    offset: 0,
    retries: 2,
    timeout: 15_000,
    ...overrides,
  };
  if (agent && out.agent == null) out.agent = agent;
  return out;
}

/** Opzioni per `new REST({ ... })` standalone (deploy comandi, site-api, ecc.). */
function buildStandaloneRestOptions(overrides: Record<string, any> = {}) {
  preferIpv4Dns();
  const agent = getSharedDiscordRestAgent();
  const timeout = Math.max(3000, Number(overrides.timeout) || 12_000);
  const out: Record<string, any> = {
    version: "10",
    offset: 0,
    retries: 2,
    ...overrides,
    timeout,
  };
  if (agent && out.agent == null) out.agent = agent;
  return out;
}

/**
 * Anti-doppione per i messaggi nei canali: se Discord risponde lento la libreria ritenta il POST
 * e, se il primo era già arrivato, il messaggio usciva due volte. Con `nonce` + `enforce_nonce`
 * Discord riconosce il secondo invio uguale e restituisce il messaggio già creato invece di duplicarlo.
 * Vale per ogni REST di discord.js (anche `rest.post(Routes.channelMessages(...))` diretti).
 */
let messageNonceGuardInstalled = false;
function makeMessageNonce() {
  const ms = BigInt(Date.now() - 1420070400000);
  return ((ms << 22n) | BigInt(Math.floor(Math.random() * 0x3fffff))).toString();
}
function installMessageNonceGuard() {
  if (messageNonceGuardInstalled) return;
  messageNonceGuardInstalled = true;
  try {
    const { REST } = require("discord.js") as typeof import("discord.js");
    const proto: any = (REST as any)?.prototype;
    if (!proto || typeof proto.post !== "function" || proto.__vcNonceGuard) return;
    const original = proto.post;
    proto.post = function vcPostWithNonce(fullRoute: string, options: any = {}) {
      try {
        const body = options?.body;
        const route = String(fullRoute || "");
        if (
          /^\/channels\/\d+\/messages\/?$/.test(route) &&
          body &&
          typeof body === "object" &&
          !Array.isArray(body) &&
          body.nonce == null
        ) {
          options = { ...options, body: { ...body, nonce: makeMessageNonce(), enforce_nonce: true } };
        } else if (
          /^\/channels\/\d+\/threads\/?$/.test(route) &&
          body &&
          typeof body === "object" &&
          !Array.isArray(body) &&
          body.message &&
          typeof body.message === "object" &&
          !Array.isArray(body.message) &&
          body.message.nonce == null
        ) {
          /* stesso rischio del messaggio: il retry dopo timeout ricreava il post del forum */
          options = {
            ...options,
            body: {
              ...body,
              message: { ...body.message, nonce: makeMessageNonce(), enforce_nonce: true },
            },
          };
        }
      } catch (_) {}
      return original.call(this, fullRoute, options);
    };
    proto.__vcNonceGuard = true;
  } catch (_) {}
}
installMessageNonceGuard();

function createTunedREST(token?, overrides: Record<string, any> = {}) {
  const { REST } = require("discord.js") as typeof import("discord.js");
  const rest = new REST(buildStandaloneRestOptions(overrides));
  if (token) rest.setToken(String(token));
  return rest;
}

export = {
  preferIpv4Dns,
  getSharedDiscordRestAgent,
  buildDiscordJsRestOptions,
  buildStandaloneRestOptions,
  createTunedREST,
  installMessageNonceGuard,
};

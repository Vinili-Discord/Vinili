/**
 * Verifica Cloudflare Turnstile (Vetrina, ticket, checkout…).
 * Chiavi: env `TURNSTILE_SITE_KEY` / `TURNSTILE_SECRET` (preferite),
 * oppure `config.boards.turnstile`. Se manca il secret → ok (skipped) in dev.
 */
"use strict";

function envTrim(name?) {
  return String(process.env[String(name || "")] || "").trim();
}

function expectedHostnames() {
  const raw = envTrim("TURNSTILE_HOSTNAMES");
  if (!raw) return null;
  const set = new Set(
    raw
      .split(",")
      .map((h) => h.trim().toLowerCase())
      .filter(Boolean),
  );
  return set.size ? set : null;
}

function boardsTurnstileKeys(client?) {
  const envSite = envTrim("TURNSTILE_SITE_KEY") || envTrim("TURNSTILE_SITEKEY");
  const envSecret = envTrim("TURNSTILE_SECRET") || envTrim("TURNSTILE_SECRET_KEY");
  try {
    const { boardsConfig } = require("../boards/boardReviews") as typeof import("../boards/boardReviews");
    const cfg: any = boardsConfig(client);
    return {
      siteKey: envSite || String(cfg?.turnstileSiteKey || "").trim(),
      secretKey: envSecret || String(cfg?.turnstileSecretKey || "").trim(),
    };
  } catch (_) {
    return { siteKey: envSite, secretKey: envSecret };
  }
}

async function verifySiteTurnstile(client?, token?, ip?) {
  const { secretKey } = boardsTurnstileKeys(client);
  const tok = String(token || "").trim();
  if (!secretKey) return { ok: true as const, skipped: true as const };
  if (!tok || tok.length > 2048) {
    return { ok: false as const, error: "missing_turnstile", message: "Completa la verifica anti-robot." };
  }
  try {
    const body = new URLSearchParams();
    body.set("secret", secretKey);
    body.set("response", tok);
    if (ip) body.set("remoteip", String(ip));
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body,
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      return {
        ok: false as const,
        error: "turnstile_error",
        message: "Verifica anti-robot non disponibile. Riprova tra poco.",
      };
    }
    const data: any = await res.json().catch(() => null);
    if (!(data && data.success === true)) {
      return {
        ok: false as const,
        error: "turnstile_failed",
        message: "Verifica anti-robot non riuscita. Riprova.",
        codes: data?.["error-codes"] || [],
      };
    }
    const hosts = expectedHostnames();
    if (hosts) {
      const hostname = String(data.hostname || "")
        .trim()
        .toLowerCase();
      if (!hostname || !hosts.has(hostname)) {
        global.logger?.warn?.("[turnstile] hostname non consentito:", hostname || "(vuoto)");
        return {
          ok: false as const,
          error: "turnstile_hostname",
          message: "Verifica anti-robot non valida per questo dominio.",
        };
      }
    }
    return { ok: true as const, hostname: data.hostname || null };
  } catch (err: any) {
    global.logger?.warn?.("[turnstile] verify:", err?.message || err);
    return {
      ok: false as const,
      error: "turnstile_error",
      message: "Verifica anti-robot non disponibile. Riprova tra poco.",
    };
  }
}

function publicTurnstileMeta(client?) {
  const keys = boardsTurnstileKeys(client);
  return {
    turnstileSiteKey: keys.siteKey,
    turnstileRequired: Boolean(keys.secretKey),
  };
}

export = {
  boardsTurnstileKeys,
  verifySiteTurnstile,
  publicTurnstileMeta,
};

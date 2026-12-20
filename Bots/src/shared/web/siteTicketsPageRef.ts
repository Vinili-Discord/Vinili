"use strict";

const DEFAULT_SITE_ORIGIN = "https://www.vinili.xyz";
function canonicalSiteHost(hostname?) {
  const h = String(hostname || "")
    .trim()
    .toLowerCase();
  if (!h) return "";
  if (h === "vinili.xyz") return "www.vinili.xyz";
  if (h === "viniliecaffe.it" || h === "www.viniliecaffe.it" || h === "vinili.it" || h === "www.vinili.it") {
    return "www.vinili.xyz";
  }
  if (h.endsWith(".viniliecaffe.it") || h.endsWith(".vinili.it")) {
    const sub = h.split(".")[0];
    if (sub === "www" || sub === "beta") return sub === "beta" ? "beta.vinili.xyz" : "www.vinili.xyz";
    return `${sub}.vinili.xyz`;
  }
  return h;
}

function sitePublicOrigin() {
  const raw = String(
    process.env.WEBSITE_PUBLIC_ORIGIN ||
      process.env.WEBSITE_PUBLIC_URL ||
      process.env.VC_SITE_URL ||
      process.env.SITE_URL ||
      DEFAULT_SITE_ORIGIN,
  ).trim();
  try {
    const u = new URL(raw.includes("://") ? raw : `https://${raw}`);
    const host = canonicalSiteHost(u.hostname);
    if (host) u.hostname = host;
    if (u.protocol !== "http:" && u.protocol !== "https:") u.protocol = "https:";
    return u.origin;
  } catch {
    return DEFAULT_SITE_ORIGIN;
  }
}

function siteTicketsPageUrl() {
  return `${sitePublicOrigin().replace(/\/+$/, "")}/tickets/`;
}

function siteTicketsPageDiscordRef(category?) {
  const cat = String(category || "").trim();
  const url = siteTicketsPageUrl();
  if (!cat) return `[ticket sul sito](${url})`;
  return `[ticket \`${cat.toUpperCase()}\` sul sito](${url})`;
}

function siteUserProfilePageUrl() {
  return `${sitePublicOrigin().replace(/\/+$/, "")}/personalizza/`;
}

function siteUserProfilePageDiscordRef() {
  return `[Personalizza](${siteUserProfilePageUrl()})`;
}

function siteUserProfilePagePlainRef() {
  return `Personalizza: ${siteUserProfilePageUrl()}`;
}

export = {
  sitePublicOrigin,
  siteTicketsPageDiscordRef,
  siteUserProfilePageDiscordRef,
  siteUserProfilePagePlainRef,
};

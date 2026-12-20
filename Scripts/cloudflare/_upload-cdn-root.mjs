/**
 * Carica index.html + robots.txt sulla root di cdn.vinili.xyz (R2).
 * Uso: node Scripts/cloudflare/_upload-cdn-root.mjs
 */
import crypto from "node:crypto";
import fs from "node:fs";
import https from "node:https";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
for (const f of [path.join(ROOT, ".env"), path.join(ROOT, "Bots", ".env")]) {
  if (!fs.existsSync(f)) continue;
  for (const line of fs.readFileSync(f, "utf8").split(/\r?\n/)) {
    const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/.exec(line);
    if (!m) continue;
    let v = m[2];
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    if (!process.env[m[1]]) process.env[m[1]] = v;
  }
}

const accountId = process.env.VC_R2_ACCOUNT_ID || process.env.R2_ACCOUNT_ID || process.env.CLOUDFLARE_ACCOUNT_ID || "";
const accessKeyId = process.env.VC_R2_ACCESS_KEY_ID || "";
const secretAccessKey = process.env.VC_R2_SECRET_ACCESS_KEY || "";
const bucket = process.env.VC_R2_BUCKET || "vc-media";
const origin = (process.env.VC_PHOTOS_CDN_ORIGIN || "https://cdn.vinili.xyz").replace(/\/+$/, "");
if (!accountId || !accessKeyId || !secretAccessKey) {
  console.error("Mancano VC_R2_* in .env");
  process.exit(2);
}

const files = [
  {
    key: "index.html",
    type: "text/html; charset=utf-8",
    body: `<!doctype html>
<html lang="it">
<head>
<meta charset="utf-8">
<title>Vinili CDN</title>
<meta name="robots" content="noindex, nofollow">
<link rel="canonical" href="https://www.vinili.xyz/">
<meta http-equiv="refresh" content="0;url=https://www.vinili.xyz/">
</head>
<body>
<p>CDN media Vinili — <a href="https://www.vinili.xyz/">vai al sito</a>.</p>
</body>
</html>
`,
  },
  {
    key: "robots.txt",
    type: "text/plain; charset=utf-8",
    body: `User-agent: *
Disallow: /
`,
  },
];

function hmac(keyBuf, data) {
  return crypto.createHmac("sha256", keyBuf).update(data, "utf8").digest();
}
function sha256Hex(s) {
  return crypto.createHash("sha256").update(s, "utf8").digest("hex");
}

async function putObject(key, body, contentType) {
  const host = `${accountId}.r2.cloudflarestorage.com`;
  const buf = Buffer.from(body, "utf8");
  const cacheControl = "public, max-age=3600";
  const now = new Date();
  const amz = now.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
  const day = amz.slice(0, 8);
  const payloadHash = sha256Hex(buf);
  const canonicalUri = `/${bucket}/${key.split("/").map(encodeURIComponent).join("/")}`;
  const canonicalHeaders =
    `cache-control:${cacheControl}\n` +
    `content-type:${contentType}\n` +
    `host:${host}\n` +
    `x-amz-content-sha256:${payloadHash}\n` +
    `x-amz-date:${amz}\n`;
  const signedHeaders = "cache-control;content-type;host;x-amz-content-sha256;x-amz-date";
  const canonicalRequest = ["PUT", canonicalUri, "", canonicalHeaders, signedHeaders, payloadHash].join("\n");
  const credentialScope = `${day}/auto/s3/aws4_request`;
  const stringToSign = ["AWS4-HMAC-SHA256", amz, credentialScope, sha256Hex(canonicalRequest)].join("\n");
  const kDate = hmac(`AWS4${secretAccessKey}`, day);
  const kRegion = hmac(kDate, "auto");
  const kService = hmac(kRegion, "s3");
  const kSigning = hmac(kService, "aws4_request");
  const signature = crypto.createHmac("sha256", kSigning).update(stringToSign, "utf8").digest("hex");
  const authorization =
    `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${credentialScope}, ` +
    `SignedHeaders=${signedHeaders}, Signature=${signature}`;

  await new Promise((resolve, reject) => {
    const req = https.request(
      {
        host,
        method: "PUT",
        path: canonicalUri,
        headers: {
          "cache-control": cacheControl,
          "content-type": contentType,
          host,
          "x-amz-content-sha256": payloadHash,
          "x-amz-date": amz,
          authorization,
          "content-length": String(buf.length),
        },
      },
      (res) => {
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => {
          const text = Buffer.concat(chunks).toString("utf8");
          if (res.statusCode >= 200 && res.statusCode < 300) {
            console.log(`✔ ${origin}/${key}`);
            resolve();
          } else {
            reject(new Error(`HTTP ${res.statusCode}: ${text.slice(0, 400)}`));
          }
        });
      },
    );
    req.on("error", reject);
    req.end(buf);
  });
}

for (const f of files) {
  await putObject(f.key, f.body, f.type);
}
console.log("CDN root ok.");

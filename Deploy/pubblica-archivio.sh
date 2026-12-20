#!/usr/bin/env bash
# Pubblica file .ts dell'archivio eventi (Bots/archivio/…), che pubblica.sh non copre (lavora solo su Bots/src).
# Compila sulla VPS con esbuild come pubblica.sh, salva un backup e riavvia i processi indicati.
#   bash Deploy/pubblica-archivio.sh "archivio/starwars/src/Vinili/Services/Community/x.ts" "bots-vinyls bot-workers site-api"
# (site-api serve i webhook /webhooks/site-evento — senza riavvio resta il codice vecchio in RAM)
set -euo pipefail
FILES="${1:?file (relativi a Bots/, es. archivio/starwars/src/…/x.ts)}"
PROCS="${2:?processi da riavviare}"
DEPLOY_DIR="$(cd "$(dirname "$0")" && pwd)"
BOTS_DIR="$(cd "$DEPLOY_DIR/../Bots" && pwd)"
SSH_HOST="${VC_SSH_HOST:-vinili-standby}"
for f in $FILES; do
  [ -f "$BOTS_DIR/$f" ] || { echo "manca Bots/$f" >&2; exit 1; }
  case "$f" in archivio/*.ts) ;; *) echo "solo file .ts sotto archivio/: $f" >&2; exit 1 ;; esac
  scp -q "$BOTS_DIR/$f" "$SSH_HOST:/tmp/vcarch_$(echo "$f" | tr '/' '_')"
done
ssh "$SSH_HOST" "FILES='$FILES' PROCS='$PROCS' bash -s" <<'REMOTE'
set -euo pipefail
export NVM_DIR="$HOME/.nvm"; . "$NVM_DIR/nvm.sh" >/dev/null
BAK="$HOME/vc_bot_bak_$(date +%Y%m%d-%H%M%S)-archivio"
mkdir -p "$BAK"
cd /opt/bot/bots-ts
BAK_DIR="$BAK" node <<'NODE'
const fs = require("fs"), path = require("path"), esbuild = require("esbuild");
const root = "/opt/bot/bots-ts", bak = process.env.BAK_DIR;
const tsconfig = JSON.parse(fs.readFileSync(path.join(root, "tsconfig.json"), "utf8"));
for (const rel of String(process.env.FILES).trim().split(/\s+/)) {
  const tmp = `/tmp/vcarch_${rel.replace(/\//g, "_")}`;
  const res = esbuild.transformSync(fs.readFileSync(tmp, "utf8"), {
    loader: "ts", format: "cjs", platform: "node", target: "node20", keepNames: true, sourcefile: rel,
    tsconfigRaw: { compilerOptions: tsconfig.compilerOptions },
  });
  const code = String(res.code || "").replace(/\b\w+_module\.exports\b/g, "module.exports");
  const jsRel = rel.replace(/\.ts$/, ".js"), dest = path.join(root, jsRel);
  if (fs.existsSync(dest)) {
    fs.mkdirSync(path.join(bak, path.dirname(jsRel)), { recursive: true });
    fs.copyFileSync(dest, path.join(bak, jsRel));
  }
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, code);
  require("child_process").execFileSync(process.execPath, ["--check", dest], { stdio: "inherit" });
  fs.unlinkSync(tmp);
  console.log("pubblicato:", jsRel);
}
NODE
for p in $PROCS; do pm2 restart "$p" >/dev/null && echo "riavviato: $p"; done
echo "backup in $BAK"
REMOTE

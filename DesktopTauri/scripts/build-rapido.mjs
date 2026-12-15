/**
 * Build da iterazione: exe pronto da avviare, senza installer NSIS e senza LTO.
 * Per Store / download pubblico resta `tauri build` (profilo release).
 *
 *   node scripts/build-rapido.mjs
 *   node scripts/build-rapido.mjs --run   # avvia subito vinili.exe
 */
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const runAfter = process.argv.includes("--run");
const tauriCli = path.join(root, "node_modules", "@tauri-apps", "cli", "tauri.js");

const env = { ...process.env };
if (!env.TAURI_SIGNING_PRIVATE_KEY) {
  const keyPath = path.join(process.env.USERPROFILE || "", ".tauri", "viniliecaffe-updater.key");
  if (existsSync(keyPath)) {
    /* firma updater opzionale: senza chiave la build va comunque (niente signature) */
  }
}

console.log("Build rapida (release-fast, --no-bundle)…");
const r = spawnSync(
  process.execPath,
  [tauriCli, "build", "--no-bundle", "--", "--profile", "release-fast"],
  { cwd: root, env, stdio: "inherit", shell: false },
);
if (r.status !== 0) process.exit(r.status || 1);

const exe = path.join(root, "src-tauri", "target", "release-fast", "vinili.exe");
const exeAlt = path.join(root, "src-tauri", "target", "release", "vinili.exe");
const bin = existsSync(exe) ? exe : exeAlt;
console.log("OK →", bin);
if (runAfter && existsSync(bin)) {
  spawnSync(bin, [], { cwd: path.dirname(bin), stdio: "ignore", detached: true, shell: false });
  process.exit(0);
}

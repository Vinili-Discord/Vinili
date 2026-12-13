#!/usr/bin/env node
/**
 * Pubblica file dei bot sul VPS: prova la compilazione, installa, riavvia e controlla che i processi restino online.
 *
 * Uso (dalla cartella del progetto):
 *   node Deploy/pubblica-bot.mjs --processi "bots-vinyls bot-workers" Vinili/Moderation/services/x.ts ...
 *   node Deploy/pubblica-bot.mjs --processi bot-workers --modificati        (file dei bot non ancora salvati in Git)
 *   node Deploy/pubblica-bot.mjs --processi bot-workers --da <commit>       (file cambiati da quel commit)
 * Opzioni:
 *   --prova      solo compilazione e controlli sul VPS, non installa niente
 *   --host X     host ssh (predefinito: vinili-standby)
 *   --etichetta  nome per la copia di sicurezza (predefinito: data)
 * I percorsi dei file possono essere relativi a Bots/src oppure al progetto (Bots/src/...).
 * Il pulitore del server tiene solo le ultime 10 copie di sicurezza.
 */
import { spawnSync, execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC = path.join(ROOT, "Bots", "src");
const require = createRequire(import.meta.url);

function arg(name, fallback = null) {
  const i = process.argv.indexOf(name);
  return i > -1 ? process.argv[i + 1] : fallback;
}
const has = (name) => process.argv.includes(name);
const fail = (msg) => {
  console.error(`✖ ${msg}`);
  process.exit(1);
};

const host = arg("--host", "vinili-standby");
const processi = String(arg("--processi", "") || "").trim();
const soloProva = has("--prova");
const etichetta = String(arg("--etichetta", "") || new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "")).replace(/[^\w.-]/g, "_");

/* file da pubblicare */
const flagsConValore = new Set(["--host", "--processi", "--etichetta", "--da"]);
let files = [];
for (let i = 2; i < process.argv.length; i += 1) {
  const a = process.argv[i];
  if (flagsConValore.has(a)) { i += 1; continue; }
  if (a.startsWith("--")) continue;
  files.push(a);
}
const git = (...a) => execFileSync("git", a, { cwd: ROOT, encoding: "utf8" });
if (has("--modificati")) {
  const out = git("status", "--porcelain", "--untracked-files=all", "--", "Bots/src");
  files.push(...out.split(/\r?\n/).filter(Boolean).filter((l) => !l.startsWith(" D") && !l.startsWith("D ")).map((l) => l.slice(3).replace(/^"|"$/g, "")));
}
if (arg("--da")) {
  const out = git("diff", "--name-only", "--diff-filter=ACMR", `${arg("--da")}`, "--", "Bots/src");
  files.push(...out.split(/\r?\n/).filter(Boolean));
}
files = [...new Set(files.map((f) => f.replace(/\\/g, "/").replace(/^Bots\/src\//, "")))];
if (!files.length) fail("nessun file: indica i file, --modificati oppure --da <commit>");
for (const f of files) if (!fs.existsSync(path.join(SRC, f))) fail(`file non trovato: Bots/src/${f}`);
if (!soloProva && !processi) fail('indica --processi "nome1 nome2" (o --prova per la sola compilazione)');

/* pacchetto (tar di npm: path Unicode ok, es. cartelle bot) */
function loadTar() {
  try { return require("tar"); } catch {}
  /* tar incluso in npm, accanto a node (Windows) o in lib/node_modules (Linux/Mac) */
  const nodeDir = path.dirname(process.execPath);
  for (const p of [
    path.join(nodeDir, "node_modules", "npm", "node_modules", "tar"),
    path.join(nodeDir, "..", "lib", "node_modules", "npm", "node_modules", "tar"),
  ]) {
    try { return require(p); } catch {}
  }
  fail("modulo tar non trovato (serve npm installato)");
}
const tar = loadTar();
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "pubblica-bot-"));
const tgz = path.join(tmp, "bot.tgz");
const lista = path.join(tmp, "lista.txt");
fs.writeFileSync(lista, files.join("\n") + "\n");
tar.c({ gzip: true, file: tgz, cwd: SRC, portable: true, sync: true }, files);
console.log(`▸ ${files.length} file · ${Math.round(fs.statSync(tgz).size / 1024)} KB → ${host}`);
for (const f of files) console.log(`   ${f}`);

/* caricamento */
const W = `/tmp/vc_deploy_${etichetta}`;
const run = (cmd, args) => {
  const r = spawnSync(cmd, args, { stdio: "inherit" });
  return r.status ?? 1;
};
if (run("ssh", [host, `mkdir -p ${W} ~/vc_deploy`])) fail("ssh non riuscito");
if (run("scp", ["-q", tgz, lista, `${host}:${W}/`])) fail("caricamento non riuscito");
if (run("scp", ["-q", path.join(ROOT, "Deploy", "bot-remoto.sh"), `${host}:vc_deploy/remoto.sh`])) fail("caricamento script non riuscito");

const remoto = (mode) => run("ssh", [host, `sed -i 's/\\r$//' ~/vc_deploy/remoto.sh; VC_W=${W} VC_TAG=${etichetta} bash ~/vc_deploy/remoto.sh ${mode} '${processi}'`]);
console.log("▸ prova di compilazione sul VPS");
if (remoto("prova")) fail("prova fallita: niente installato");
let esito = 0;
if (!soloProva) {
  console.log(`▸ installazione e riavvio: ${processi}`);
  esito = remoto("installa");
}
run("ssh", [host, `rm -rf ${W}`]);
fs.rmSync(tmp, { recursive: true, force: true });
if (esito) fail("installato, ma qualche processo non è a posto: guarda i log");
console.log(soloProva ? "✔ prova riuscita (niente installato)" : "✔ pubblicato");

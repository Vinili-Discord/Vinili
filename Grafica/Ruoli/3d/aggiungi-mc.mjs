// Icone dei rank VIP del server Minecraft (stesso stile delle icone dei ruoli).
// node Grafica/Ruoli/3d/aggiungi-mc.mjs  → aggiunge le voci a dati.js (pos 900+)
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
const qui = import.meta.dirname;
const lucide = path.resolve(qui, "../../../WebSite/node_modules/lucide-react/dist/esm/icons");
async function nodi(nome) {
  let file = path.join(lucide, `${nome}.mjs`);
  for (let i = 0; i < 4; i++) {
    const t = fs.readFileSync(file, "utf8");
    if (t.includes("__iconData")) break;
    const m = t.match(/from ['"]\.\/([\w-]+\.mjs)['"]/);
    if (!m) break;
    file = path.join(lucide, m[1]);
  }
  return (await import(pathToFileURL(file).href)).__iconData.node;
}
const SAX = [
  /* collo ricurvo e bocchino */
  { d: "M16.7 6.4C16.7 3.6 14.5 2.1 11.8 2.3L7.9 2.7 7.6 4.5 11.6 4.1C13.1 4 13.9 4.8 13.9 6.4z", fill: true },
  /* corpo, curva e campana svasata */
  { d: "M13.9 6V15.2c0 1.8-1.2 3.2-2.9 3.2-1.5 0-2.7-1-2.7-2.6V12.7l1.9-2.3H3.2l1.9 2.3V16c0 3 2.4 5.4 5.6 5.4 3.4 0 6-2.6 6-6.4V6z", fill: true },
  /* chiavi */
  { d: "M15.3 8.4a.7.7 0 1 1 0 .01M15.3 11a.7.7 0 1 1 0 .01M15.3 13.6a.7.7 0 1 1 0 .01", cut: true, w: 1.1 },
];
/* chitarra elettrica: corpo a doppia spalla, manico e paletta */
const ELETTRICA = [
  { d: "M14.6 8.2 19.4 3.4l1.9-.3-.3 1.9-4.8 4.8z", fill: true },
  { d: "M9.6 9.2C10.6 8 12.4 7.9 13.4 9l.7-.8 1.9 1.9-.8.7c1.1 1 1 2.8-.2 3.8l-.6.5c.5 1.6-.1 3.3-1.5 4.3l-1.4 1c-1.7 1.2-4 1-5.5-.5l-1.9-1.9c-1.5-1.5-1.7-3.8-.5-5.5l1-1.4c1-1.4 2.7-2 4.3-1.5z", fill: true },
  { d: "M8.3 13.5l2.2 2.2M10.3 11.5l2.2 2.2", cut: true, w: 1.1 },
];
const voci = [
  { id: "mc-jazzista", nome: "Jazzista", tipo: "p", valore: "sax", colore: "42>24", percorsi: SAX },
  { id: "mc-metalhead", nome: "Metalhead", tipo: "l", valore: "hand-metal", colore: "215/0.12/0.78" },
  { id: "mc-popstar", nome: "Popstar", tipo: "l", valore: "star", colore: "330>285" },
  { id: "mc-rapper", nome: "Rapper", tipo: "l", valore: "mic", colore: "46>32" },
  { id: "mc-rockstar", nome: "Rockstar", tipo: "p", valore: "elettrica", colore: "356/0.85/0.56", percorsi: ELETTRICA },
  { id: "mc-trapper", nome: "Trapper", tipo: "l", valore: "headphones", colore: "280>185" },
];
let d = fs.readFileSync(path.join(qui, "dati.js"), "utf8").split("\n").filter((l) => !l.includes('"mc-')).join("\n").replace(/\n*$/, "\n");
let pos = 900;
for (const v of voci) {
  const voce = { ...v, pos: pos++ };
  if (v.tipo === "l") voce.nodi = await nodi(v.valore);
  d += `window.RUOLI.push(${JSON.stringify(voce)});\n`;
}
fs.writeFileSync(path.join(qui, "dati.js"), d);
console.log("aggiunte", voci.length);

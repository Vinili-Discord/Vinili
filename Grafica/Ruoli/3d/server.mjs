// Server locale: serve la pagina delle icone e salva i PNG in ./out
// node Grafica/Ruoli/3d/server.mjs   →  http://localhost:4790/
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
const dir = import.meta.dirname;
fs.mkdirSync(path.join(dir, "out"), { recursive: true });
const tipi = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".png": "image/png" };
http.createServer((req, res) => {
  if (req.method === "POST" && req.url.startsWith("/save/")) {
    /* nomi dei ruoli: lettere accentate e apici sì, separatori di cartella e caratteri vietati no */
    const name = path.basename(decodeURIComponent(req.url.slice(6))).replace(/[\\/:*?"<>|\x00-\x1f]/g, "-").replace(/^\.+/, "");
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      const b64 = Buffer.concat(chunks).toString("utf8").replace(/^data:[^,]*,/, "");
      fs.writeFileSync(path.join(dir, "out", name), Buffer.from(b64, "base64"));
      res.end("ok " + name);
    });
    return;
  }
  const rel = decodeURIComponent(req.url.split("?")[0]).replace(/^\/+/, "") || "index.html";
  const file = path.join(dir, path.normalize(rel));
  if (!file.startsWith(dir) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.statusCode = 404; return res.end("404"); }
  res.setHeader("content-type", tipi[path.extname(file)] || "application/octet-stream");
  res.setHeader("cache-control", "no-store");
  fs.createReadStream(file).pipe(res);
}).listen(4790, () => console.log("icone http://localhost:4790/"));

/**
 * Pacchetto per il Microsoft Store (MSIX). La firma la mette Microsoft quando lo carichi in Partner Center: gratis.
 *
 *   1. node .\node_modules\@tauri-apps\cli\tauri.js build --no-bundle
 *   2. node scripts/pacchetto-store.mjs            → dist-store/Vinili_<versione>.msix
 *      node scripts/pacchetto-store.mjs --prova    → stesso pacchetto con un'identità finta (solo per controllarlo)
 *
 * I tre dati dell'identità vanno in store.json (Partner Center → l'app → Gestione prodotto → Identità del prodotto):
 *   "name"                 = Package/Identity/Name
 *   "publisher"            = Package/Identity/Publisher (inizia con CN=)
 *   "publisherDisplayName" = Package/Properties/PublisherDisplayName
 *
 * È lo stesso eseguibile dell'installabile del sito: se si accorge di venire dallo Store spegne gli aggiornamenti
 * da sé (li fa lo Store), registra i link col pacchetto e usa l'ID del pacchetto per le notifiche.
 */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");
const TAURI = path.join(ROOT, "src-tauri");
const prova = process.argv.includes("--prova");

const conf = JSON.parse(fs.readFileSync(path.join(TAURI, "tauri.conf.json"), "utf8"));
const ver = String(conf.version).split(".").map((n) => parseInt(n, 10) || 0);
while (ver.length < 3) ver.push(0);
/* lo Store vuole 4 numeri e l'ultimo a 0 */
const version = `${ver[0]}.${ver[1]}.${ver[2]}.0`;

let id = { name: "ViniliCaffe.Prova", publisher: "CN=Prova", publisherDisplayName: "Vinili" };
if (!prova) {
  const f = path.join(ROOT, "store.json");
  const s = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : {};
  if (!s.name || !s.publisher?.startsWith("CN=") || !s.publisherDisplayName || /XXXX/.test(JSON.stringify(s))) {
    throw new Error("Mancano i dati dell'identità in DesktopTauri/store.json (Partner Center → Identità del prodotto).");
  }
  id = s;
}

/* VC_EXE: eseguibile costruito altrove (es. con CARGO_TARGET_DIR diverso) */
const exe = process.env.VC_EXE || path.join(TAURI, "target", "release", "vinili.exe");
if (!fs.existsSync(exe)) throw new Error("Manca l'eseguibile: prima «tauri build --no-bundle».");

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const layout = path.join(TAURI, "target", "store", "layout");
fs.rmSync(layout, { recursive: true, force: true });
fs.mkdirSync(path.join(layout, "Assets"), { recursive: true });
fs.copyFileSync(exe, path.join(layout, "vinili.exe"));
for (const a of ["StoreLogo.png", "Square44x44Logo.png", "Square150x150Logo.png", "Square71x71Logo.png"]) {
  fs.copyFileSync(path.join(TAURI, "icons", a), path.join(layout, "Assets", a));
}
/* icone piccole senza sfondo (barra, menu della barra, Start): senza queste Windows mette il logo
   su un riquadro del colore di sistema (viola, blu…). Le sceglie dal resources.pri creato più sotto. */
for (const f of fs.readdirSync(path.join(TAURI, "icons", "store")).filter((n) => n.endsWith(".png"))) {
  fs.copyFileSync(path.join(TAURI, "icons", "store", f), path.join(layout, "Assets", f));
}
/* icone delle voci del menu della barra delle applicazioni (accanto all'eseguibile, come nell'installabile) */
fs.mkdirSync(path.join(layout, "icone-barra"), { recursive: true });
for (const f of fs.readdirSync(path.join(TAURI, "icone-barra")).filter((n) => n.endsWith(".ico"))) {
  fs.copyFileSync(path.join(TAURI, "icone-barra", f), path.join(layout, "icone-barra", f));
}

const manifest = `<?xml version="1.0" encoding="utf-8"?>
<Package
  xmlns="http://schemas.microsoft.com/appx/manifest/foundation/windows10"
  xmlns:uap="http://schemas.microsoft.com/appx/manifest/uap/windows10"
  xmlns:desktop="http://schemas.microsoft.com/appx/manifest/desktop/windows10"
  xmlns:uap3="http://schemas.microsoft.com/appx/manifest/uap/windows10/3"
  xmlns:rescap="http://schemas.microsoft.com/appx/manifest/foundation/windows10/restrictedcapabilities"
  IgnorableNamespaces="uap uap3 desktop rescap">
  <Identity Name="${esc(id.name)}" Publisher="${esc(id.publisher)}" Version="${version}" ProcessorArchitecture="x64" />
  <Properties>
    <DisplayName>Vinili</DisplayName>
    <PublisherDisplayName>${esc(id.publisherDisplayName)}</PublisherDisplayName>
    <Logo>Assets\\StoreLogo.png</Logo>
  </Properties>
  <Dependencies>
    <TargetDeviceFamily Name="Windows.Desktop" MinVersion="10.0.17763.0" MaxVersionTested="10.0.26100.0" />
  </Dependencies>
  <Resources>
    <Resource Language="it-IT" />
  </Resources>
  <Applications>
    <Application Id="App" Executable="vinili.exe" EntryPoint="Windows.FullTrustApplication">
      <uap:VisualElements
        DisplayName="Vinili"
        Description="La community di Vinili in una finestra sua, con notifiche e musica."
        BackgroundColor="transparent"
        Square150x150Logo="Assets\\Square150x150Logo.png"
        Square44x44Logo="Assets\\Square44x44Logo.png">
        <uap:DefaultTile Square71x71Logo="Assets\\Square71x71Logo.png" />
      </uap:VisualElements>
      <Extensions>
        <uap:Extension Category="windows.protocol">
          <uap:Protocol Name="viniliecaffe">
            <uap:DisplayName>Vinili</uap:DisplayName>
          </uap:Protocol>
        </uap:Extension>
        <uap3:Extension Category="windows.appUriHandler">
          <uap3:AppUriHandler>
            <uap3:Host Name="vinili.xyz" />
            <uap3:Host Name="www.vinili.xyz" />
            <uap3:Host Name="beta.vinili.xyz" />
            <uap3:Host Name="minecraft.vinili.xyz" />
            <uap3:Host Name="store.vinili.xyz" />
            <uap3:Host Name="shop.vinili.xyz" />
            <uap3:Host Name="appeal.vinili.xyz" />
            <uap3:Host Name="vota.vinili.xyz" />
            <uap3:Host Name="regolamento.vinili.xyz" />
            <uap3:Host Name="vinili.it" />
            <uap3:Host Name="www.vinili.it" />
            <uap3:Host Name="viniliecaffe.it" />
            <uap3:Host Name="www.viniliecaffe.it" />
          </uap3:AppUriHandler>
        </uap3:Extension>
        <uap:Extension Category="windows.shareTarget">
          <uap:ShareTarget>
            <uap:SupportedFileTypes>
              <uap:SupportsAnyFileType />
            </uap:SupportedFileTypes>
            <uap:DataFormat>Text</uap:DataFormat>
            <uap:DataFormat>Uri</uap:DataFormat>
            <uap:DataFormat>Bitmap</uap:DataFormat>
          </uap:ShareTarget>
        </uap:Extension>
        <desktop:Extension Category="windows.startupTask" Executable="vinili.exe" EntryPoint="Windows.FullTrustApplication">
          <desktop:StartupTask TaskId="AvvioViniliCaffe" Enabled="false" DisplayName="Vinili" />
        </desktop:Extension>
      </Extensions>
    </Application>
  </Applications>
  <Capabilities>
    <Capability Name="internetClient" />
    <rescap:Capability Name="runFullTrust" />
  </Capabilities>
</Package>
`;
fs.writeFileSync(path.join(layout, "AppxManifest.xml"), manifest);

/* makeappx dal Windows SDK (la versione più nuova installata) */
const kits = "C:\\Program Files (x86)\\Windows Kits\\10\\bin";
const sdk = fs.existsSync(kits)
  ? fs.readdirSync(kits).filter((d) => /^10\./.test(d) && fs.existsSync(path.join(kits, d, "x64", "makeappx.exe"))).sort().pop()
  : null;
if (!sdk) throw new Error("Manca makeappx.exe: installa il Windows SDK.");
const makeappx = path.join(kits, sdk, "x64", "makeappx.exe");

/* indice delle risorse: dice a Windows quale icona usare per ogni misura (targetsize, senza sfondo) */
const makepri = path.join(kits, sdk, "x64", "makepri.exe");
const priconfig = path.join(TAURI, "target", "store", "priconfig.xml");
execFileSync(makepri, ["createconfig", "/cf", priconfig, "/dq", "it-IT", "/pv", "10.0.0", "/o"], { stdio: "inherit" });
execFileSync(
  makepri,
  ["new", "/pr", layout, "/cf", priconfig, "/mn", path.join(layout, "AppxManifest.xml"), "/of", path.join(layout, "resources.pri"), "/o"],
  { stdio: "inherit" },
);

const outDir = path.join(ROOT, "dist-store");
fs.mkdirSync(outDir, { recursive: true });
const out = path.join(outDir, `Vinili_${version}${prova ? "_prova" : ""}.msix`);
execFileSync(makeappx, ["pack", "/d", layout, "/p", out, "/o"], { stdio: "inherit" });
const mb = (fs.statSync(out).size / 1024 / 1024).toFixed(2);
console.log(`\nPronto: ${path.relative(ROOT, out)} (${mb} MB). ${prova ? "Solo prova: identità finta." : "Caricalo in Partner Center → Pacchetti."}`);

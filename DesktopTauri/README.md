# Vinili per computer (Tauri)

L'app apre il sito vero (`www.vinili.xyz`) in una finestra sua e aggiunge: icona vicino all'orologio con menu
(su Windows una finestrella nello stile del sito, `avvio/menu.html`), notifiche del computer (scelta per tipo, suoni,
«Tra un'ora», clic → pagina giusta, icona che lampeggia), centro attività delle ultime notifiche, pallino delle non
lette, Rich Presence su Discord (pagina o brano con copertina e avanzamento; pagine private nascoste; bottone «Apri
Discord» nel menu), scorciatoie globali configurabili (play/pausa, mostra/nascondi, mini lettore, muto, notifiche),
pannello in ascolto always-on-top (mute e seek), download in `Downloads/Vinili`,
modalità serata a schermo intero, condivisione OS (`viniliecaffe://share…` e Share
Target nello Store), avvio con Windows, aggiornamenti automatici (dallo Store: avviso fisso finché non aggiorni),
link `viniliecaffe://`, pagina senza connessione.

## Build veloce (iterazione) vs build Store

| Cosa stai facendo | Comando | Tempo tipico |
| --- | --- | --- |
| Provare UI / menu / chrome | `npm run dev` | secondi dopo la prima |
| Exe locale senza installer | `npm run build:fast` (o `build:fast:run`) | pochi minuti, niente LTO/NSIS |
| Store + download pubblico | `tauri build` (sotto) | lento: LTO + NSIS |

Non rifare la build Store a ogni fix del menu: `dev` o `build:fast` bastano finché non pubblichi.

## Nuova versione per Windows

1. Alza `version` in `src-tauri/tauri.conf.json` (e in `package.json`, `src-tauri/Cargo.toml`).
2. Build firmata per gli aggiornamenti (la chiave privata sta in `%USERPROFILE%\.tauri\viniliecaffe-updater.key`,
   **mai** nel repository; se la perdi, le app già installate non accettano più aggiornamenti):

   ```powershell
   $env:TAURI_SIGNING_PRIVATE_KEY = Get-Content "$env:USERPROFILE\.tauri\viniliecaffe-updater.key" -Raw
   $env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD = ""
   node .\node_modules\@tauri-apps\cli\tauri.js build
   ```

3. `node scripts/pubblica-download.mjs "Cosa cambia"` → copia l'installabile in `WebSite/public/download/`
   e aggiorna `latest.json`.
4. Pubblica il sito (`WebSite`: `node scripts/pubblica-sito.mjs --build`): il tasto «Scarica per Windows» della pagina `/app/` dà la versione nuova e le
   app installate si aggiornano da sole (controllano all'avvio e ogni 6 ore, o dal menu «Controlla aggiornamenti»).

Nota: se la cartella repo ha ancora una `&` nel nome, `npx`/`npm run` possono fallire: usa `node` come sopra.

## Dalla 0.6.0: nome «Vinili»

L'eseguibile si chiama `vinili.exe` e si installa in `%LOCALAPPDATA%\Vinili`. L'installer (`src-tauri/windows/hooks.nsh`)
toglie da solo la vecchia «Vinili & Caffè» (cartella, collegamenti, voce in «App installate») senza toccare i dati
(accesso e preferenze restano: l'identificativo `it.viniliecaffe.desktop` non cambia). «Avvia con Windows» segue il
nuovo percorso al primo avvio. L'app accetta i domini `vinili.xyz` e `vinili.xyz` (e legacy `vinili.it`).

## Microsoft Store (gratis, firma di Microsoft)

Dallo Store l'app arriva come pacchetto MSIX: la firma la mette Microsoft (niente certificato da comprare) e
sparisce l'avviso «Windows ha protetto il PC». È lo stesso eseguibile del sito: quando si accorge di venire dallo
Store lascia gli aggiornamenti allo Store, toglie «Avvia con Windows» dal menu (si accende da Impostazioni → App →
Avvio) e usa l'ID del pacchetto per le notifiche.

Una volta sola:

1. Account sviluppatore gratuito su https://storedeveloper.microsoft.com (individuale).
2. Partner Center → App e giochi → Nuovo prodotto → **App MSIX o PWA** → prenota il nome «Vinili».
3. Partner Center → l'app → Gestione prodotto → **Identità del prodotto**: copia i tre valori in `store.json`
   (`Package/Identity/Name`, `Package/Identity/Publisher`, `Package/Properties/PublisherDisplayName`).

A ogni versione:

```powershell
node .\node_modules\@tauri-apps\cli\tauri.js build --no-bundle
node scripts/pacchetto-store.mjs
```

Poi Partner Center → nuovo invio → Pacchetti → carica `dist-store/Vinili_<versione>.0.msix`, compila
scheda (descrizione, screenshot, età) e invia alla certificazione. Il permesso «runFullTrust» va motivato: è
un'app desktop (Tauri/WebView2) che mostra il sito e usa icona nell'area di notifica e notifiche.

## Mac e Linux

GitHub → Actions → «App per computer» → Run workflow (`.github/workflows/app-desktop.yml`). Gli installabili
(`.dmg`, `.deb`, `.AppImage`) si scaricano dagli Artifacts del lancio. Su Mac l'app non è firmata: al primo avvio
tasto destro → Apri. Per firmarla e farla aprire normalmente serve l'account Apple Developer (99 $/anno).

## Firma digitale per Windows (toglie l'avviso «Windows ha protetto il PC»)

Serve un certificato di firma del codice (Code Signing). Due strade:

- **Azure Trusted Signing** (il più economico, circa 10 $/mese): imposta le env
  `AZURE_TRUSTED_SIGNING_ENDPOINT`, `AZURE_TRUSTED_SIGNING_ACCOUNT`,
  `AZURE_TRUSTED_SIGNING_CERTIFICATE_PROFILE`, poi:
  ```powershell
  node .\scripts\merge-windows-sign.mjs
  npm i -g @azure/trusted-signing-cli   # una volta
  node .\node_modules\@tauri-apps\cli\tauri.js build --config src-tauri/tauri.windows-sign.json
  ```
  In alternativa: `VC_WINDOWS_SIGN_COMMAND` con il comando completo (`%1` = file da firmare).
- **Certificato classico (OV/EV)** installato sul PC: in `tauri.conf.json` sotto `bundle.windows`
  `"certificateThumbprint": "<impronta>"`, `"digestAlgorithm": "sha256"`,
  `"timestampUrl": "http://timestamp.digicert.com"`.

Poi si rifà la build: Tauri firma da solo app e installabile. Lo Store MSIX resta firmato da Microsoft.

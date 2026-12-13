# Rich Presence: PreMiD e Attività di Discord

Il sito scrive «cosa stai facendo» in `<html data-vc-presence="…">` (vedi `src/lib/presenceState.ts`).
Lo fanno Music Quiz (quiz, domanda, punti) e Serata film (titolo + stato). Le altre pagine usano il percorso in `presence.ts`.

## 1. PreMiD (stato su Discord mentre navighi il sito)

File: `premid/websites/V/Vinili & Caffè/` (`metadata.json`, `presence.ts`), allineato a PreMiD/Activities
(il nome cartella **deve** coincidere con `service`: `Vinili & Caffè`).

Provarla in locale:
1. Installa l'estensione PreMiD e l'app desktop (premid.app).
2. Clona `https://github.com/PreMiD/Activities`, `npm install`.
3. Copia `Integrations/premid/websites/V/Vinili & Caffè` sopra `Activities/websites/V/Vinili & Caffè`.
4. `npx pmd dev "Vinili & Caffè"`, attiva «Activity Developer Mode» e apri https://www.vinili.xyz.

Aggiornamenti: PR su `PreMiD/Activities` (es. #11629). Il nome «Sta giocando a …» è l'app Discord `1329118940110127204`.

Note metadata:
- `url` / `regExp` → `vinili.xyz` (+ legacy `viniliecaffe.it`)
- bump `version` (semver) a ogni modifica a presence/metadata

## 2. Attività di Discord (Music Quiz dentro Discord)

Il sito capisce da solo quando è aperto dentro Discord (`*.discordsays.com`): fa il login con Discord,
parte dal Music Quiz e aggiorna «Sta giocando a …» con quiz, domanda e punti.

Da fare una volta nel Developer Portal, applicazione `1329118940110127204`:

1. **Activities → Settings**: attiva le Attività.
2. **Activities → URL Mappings**:
   | Prefisso | Destinazione |
   |---|---|
   | `/` (root) | `www.vinili.xyz` |
   | `/dzpreview` | `cdnt-preview.dzcdn.net` |
   | `/dzimg` | `cdn-images.dzcdn.net` |
   | `/dzimg2` | `e-cdns-images.dzcdn.net` |
   | `/discordcdn` | `cdn.discordapp.com` |
   | `/vcapi` | `api.vinili.xyz` |
   | `/vccdn` | `cdn.vinili.xyz` |
3. **OAuth2 → Redirects**: aggiungi `https://127.0.0.1` (richiesto dall'SDK, non viene usato).
4. **Installation**: l'app deve essere nel server; l'Attività si avvia dal pulsante 🚀 in un canale vocale.

I prefissi devono restare uguali a `ACTIVITY_URL_MAPPINGS` in `src/lib/discordActivity.ts`.

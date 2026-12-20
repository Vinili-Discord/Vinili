# Partner Manager + partnership (main Vinili) — archivio

Programma **Partner Manager** e partnership sul server ufficiale Vinili: **archiviato** (non più usato in produzione).

## Stato live

Kill-switch: `Bots/src/Vinili/Partner/core/partnerManagerProgramKillSwitch.ts` → `ENABLED = false`.

Effetti sul **main** (guild Vinili / full-feature):

- `/partnership` e flussi partnership main → non operativi (`isPartnershipOperational` = false)
- audit partnership main → spento
- sync descrizione partner main → spento
- candidature `partnermanager` → rifiutate
- webhook shop PM / punti tolti / azioni PM → **410** `partner_manager_archived`
- flags staff `isPm` / shop / punti tolti → spenti in access API
- ticket web categoria **partnership** → nascosta + create/switch **410** `partnership_archived`
- pannelli Discord ticket partnership → non pubblicabili sul main
- resoconti settimanali **PM** → non generati / esclusi dall’inbox High Staff

Resoconti **blogger** (indipendenti dal kill-switch PM): non più in carico all’High Staff
(stesso trattamento inbox/generazione dei PM archiviati).

**Resta caricato** (necessario ai tenant MultiGuild):

- modulo `Bots/src/Vinili/Partner/` (slash/prefix/dashboard tenant)
- partnership MultiGuild (`+setup`, dashboard guild)
- referral / vendite Sponsor·VIP (non è il programma PM)
- sweep perk temporanei già riscattati (cleanup)

Sito:

- `PARTNER_MANAGER_PROGRAM_ENABLED = false` in `WebSite/src/lib/staff.ts`
- candidature PM nascoste (`applications.ts`)
- tab Shop PM / Punti tolti reindirizzati al profilo
- view-as «Partner Manager» rimosso

DB / ID ruoli·canali: **non cancellati** (storico + GDPR).

## Riattivazione

1. `partnerManagerProgramKillSwitch.ts` → `ENABLED = true`
2. `WebSite/src/lib/staff.ts` → `PARTNER_MANAGER_PROGRAM_ENABLED = true`
3. `WebSite/src/lib/applications.ts` → `PARTNER_MANAGER_CANDIDATURE_ENABLED = true`
4. Ripubblicare sito + riavviare bot
5. (Opz.) ripristinare preset view-as PM e copy FAQ

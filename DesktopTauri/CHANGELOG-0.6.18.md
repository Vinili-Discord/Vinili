# Vinili 0.6.18 — note di versione

## Per Partner Center (IT · max ~500 caratteri consigliati)

```
Più controllo sull’app
• Impostazioni nell’app: avvio, chiusura, notifiche e download
• Link di vinili.xyz da Discord/browser: banner «Apri nell’app»
• Anteprima come… (Founder) sull’icona occhio nella barra schede
• Zoom e scorciatoie dalla barra; tema chiaro/scuro allineato al sito
• Mute per tipo (15 min / 1 ora / fino a domani) e fascia silenziosa a orari liberi
```

## Per Partner Center (EN)

```
More control over the app
• In-app settings: startup, close behavior, notifications and downloads
• vinili.xyz links from Discord/browser: “Open in app” banner
• Preview as… (Founder) via the eye icon on the tab bar
• Zoom and shortcuts from the chrome bar; light/dark theme synced with the site
• Per-type mute (15 min / 1 hour / until tomorrow) and custom quiet hours
```

## Dettaglio tecnico (interno)

- `/impostazioni-app/` + `prefs_azione` / `menu_stato` (avvio pagina, ripristina schede, chiudi→tray|esci, toast solo sfondo, badge, link nuova scheda, download dir, cache, reset)
- Deep link `https://…` + `viniliecaffe://` (`open_deep_link`, argv / single-instance)
- Store: `AppUriHandlers` + `windows-app-web-link`; sito: `OpenInDesktopApp`
- Chrome: ViewAs icon-only (`chrome_set_view_as`), zoom nativo `set_zoom`
- `preferenze.rs`: `mute_fino` flessibile, silenzio custom, `download_dir`, `rfd` cartella
- `schede.rs`: sessione/ripristino, `__vcLinkNewTab`, `clear_all_browsing_data`

# Vinili 0.6.17 — note di versione

## Per Partner Center (IT · max ~500 caratteri consigliati)

```
Navigazione come su Discord
• Schede indipendenti: apri più pagine insieme e passa da una all’altra
• Frecce indietro/avanti e cerca (come Ctrl+K) nella barra in alto
• Campanella notifiche nella barra dell’app (non più nella navbar del sito)
• Più stabile «Avvia con Windows» (fix della 0.6.16)
```

## Per Partner Center (EN)

```
Discord-style navigation
• Independent tabs: open multiple pages and switch between them
• Back/forward and search (like Ctrl+K) in the top bar
• Notification bell in the app chrome (no longer in the site navbar)
• More reliable “Start with Windows” (0.6.16 fix)
```

## Dettaglio tecnico (interno)

- Tauri `unstable` multiwebview: Window `main` + webview `chrome` + `tab-N`
- `schede.rs`: create/switch/close, history.back/forward, eventi sito
- `avvio/chrome.html`: UI Discord-like
- Sito: `vc-open-command-palette` / `vc-open-notifs`; campanella navbar nascosta in app

# Vinili 0.6.20 — note di versione

## Per Partner Center (IT · max ~500 caratteri consigliati)

```
Schermo intero come si deve
• F11 mette a tutto schermo l’intera app (non solo la pagina del sito)
• In schermo intero sparisce anche la barra schede
• Escape (o di nuovo F11) riporta la finestra normale
• Funziona anche con il focus sulla barra in alto
```

## Per Partner Center (EN)

```
Fullscreen done right
• F11 makes the whole app fullscreen (not just the website page)
• The tab bar hides while fullscreen
• Escape (or F11 again) restores the normal window
• Works even when focus is on the top chrome bar
```

## Dettaglio tecnico (interno)

- `schermo_intero`: stato `APP_FULLSCREEN` (su Windows borderless `is_fullscreen()` è inaffidabile)
- F11 nel bridge e in `chrome.html`: niente `document.fullscreenElement` della pagina; annulla il FS HTML forzato da WebView2
- In FS: chrome nascosto (`chrome_h` → 0) + `schede::layout` a tutta finestra
- `show_main` non spegne più lo schermo intero F11 (solo kiosk forza FS)

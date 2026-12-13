# Vinili 0.6.15 — note di versione

## Per Partner Center (IT · max ~500 caratteri consigliati)

```
Serata film · Immagine nell'immagine
• PiP OS più stabile: si apre davvero, non torna più a tutto schermo da solo
• Ingrandisci / rimpicciolisci senza tagli sullo schermo e senza “flash”
• Chiusura PiP (X o Riporta qui): il film torna nella finestra principale
• Controlli che si nascondono da soli mentre guardi
• Apertura più veloce se il PiP era già stato usato
• Logo nella barra titolo con fallback se il CDN non risponde
```

## Per Partner Center (EN)

```
Film night · Picture-in-Picture
• More reliable OS PiP: opens for real, no longer snaps back to fullscreen
• Enlarge / shrink stays on-screen without flashing
• Closing PiP (X or Bring back) restores the film in the main window
• Player controls auto-hide while watching
• Faster reopen when PiP was already used
• Title bar logo fallback if the CDN fails
```

## Dettaglio tecnico (interno)

- Race fix: poll chiusura PiP solo dopo aver visto la finestra aperta (prima `!open` in spawn → `closeDocPip` → cinema di nuovo)
- `imposta_misura`: ripiazza in basso a destra con misura logica + clamp nell’area utile
- Riapertura PiP senza `location.replace` (resync via evento)
- Evento `vc-film-pip-closed` dalla main + `film_pip_aperto`
- Overlay mini player nello slot (niente early-return che smontava il `<video>`)
- Neve CSS: drift originale; lucine in navbar

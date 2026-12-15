//! Musica del sito fuori dal sito: lo stato (titolo, play/pausa, copertina) arriva dalla pagina ogni secondo
//! e va al tasto sotto l'anteprima nella barra e al mini lettore.
//! Tasti multimediali della tastiera e pannello del volume di Windows li gestisce già il motore del sito
//! (WebView2, con la Media Session del sito): niente doppioni qui.

use std::sync::Mutex;

use serde::Serialize;
use tauri::{AppHandle, Emitter};

#[derive(Clone, Default, Serialize, PartialEq)]
pub struct StatoMusica {
    pub titolo: String,
    pub artista: String,
    pub suona: bool,
    pub copertina: String,
    /// 0…1
    pub volume: f64,
    /// 0…1 del brano
    pub avanzamento: f64,
    /// secondi
    pub durata: f64,
    /// Path del sito (es. /music-quiz/).
    pub path: String,
}

static STATO: Mutex<Option<StatoMusica>> = Mutex::new(None);

pub fn stato() -> StatoMusica {
    STATO.lock().unwrap().clone().unwrap_or_default()
}

/// Nuovo stato dalla pagina: se è cambiato aggiorna barra e mini lettore.
pub fn aggiorna(app: &AppHandle, s: StatoMusica) {
    {
        let mut g = STATO.lock().unwrap();
        if g.as_ref() == Some(&s) {
            return;
        }
        /* Discord: solo quando cambiano titolo o play/pausa (non a ogni secondo di avanzamento) */
        let prima = g.as_ref().map(|p| (p.titolo.clone(), p.suona));
        if prima != Some((s.titolo.clone(), s.suona)) {
            crate::presenza_musica(app, &s);
        }
        *g = Some(s.clone());
    }
    let _ = app.emit_to("lettore", "vc-musica", s.clone());
    let _ = app.run_on_main_thread(move || crate::barra::segna_musica(s.suona));
}

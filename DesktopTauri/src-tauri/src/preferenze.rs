//! Preferenze dell'app (scelte dal menu dell'icona vicino all'orologio), salvate in preferenze.json.

use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::{AppHandle, Manager};

/// Gruppi di notifiche che si possono accendere o spegnere uno per uno.
pub const GRUPPI: [(&str, &str); 6] = [
    ("ticket", "Ticket"),
    ("menzioni", "Menzioni e risposte"),
    ("bacheca", "Bacheca e vetrina"),
    ("voti", "Voti e premi"),
    ("eventi", "Eventi e serate"),
    ("altro", "Altre notifiche"),
];

/// Suoni toast Windows selezionabili (id API → etichetta IT).
pub const SUONI: [(&str, &str); 5] = [
    ("Default", "Classico"),
    ("IM", "Messaggio"),
    ("Mail", "Posta"),
    ("Reminder", "Promemoria"),
    ("SMS", "SMS"),
];

/// Default distinti per gruppo (così ogni tipo suona diverso).
pub fn suono_default(gruppo: &str) -> &'static str {
    match gruppo {
        "ticket" => "Reminder",
        "menzioni" => "IM",
        "bacheca" => "Mail",
        "voti" => "SMS",
        "eventi" => "Default",
        _ => "Default",
    }
}

/// Scorciatoie globali: (id, etichetta, shortcut default).
pub const SCORCIATOIE: [(&str, &str, &str); 5] = [
    ("musica", "Play / pausa", "ctrl+alt+KeyM"),
    ("mostra", "Mostra / nascondi", "ctrl+alt+KeyV"),
    ("lettore", "Mini lettore", "ctrl+alt+KeyL"),
    ("mute", "Muto volume", "ctrl+alt+shift+KeyM"),
    ("notifiche", "Apri notifiche", "ctrl+alt+KeyN"),
];

#[derive(Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct Preferenze {
    pub ticket: bool,
    pub menzioni: bool,
    pub bacheca: bool,
    pub voti: bool,
    pub eventi: bool,
    pub altro: bool,
    pub suoni: bool,
    /// Suono toast per gruppo (`ticket` → `Reminder`, …). Vuoto = default del gruppo.
    #[serde(default)]
    pub suoni_gruppo: HashMap<String, String>,
    pub discord: bool,
    /// Orario silenzioso (notifiche senza suono): indice di SILENZIO, 0 = spento.
    pub silenzio: u8,
    /// Modalità serata / kiosk.
    pub kiosk: bool,
    /// Path kiosk (default home).
    pub kiosk_path: String,
    /// Scorciatoie abilitate per azione.
    pub sc_musica: bool,
    pub sc_mostra: bool,
    pub sc_lettore: bool,
    pub sc_mute: bool,
    pub sc_notifiche: bool,
    /// Zoom pagina (0.75…1.5).
    pub zoom: f64,
    /// Barra chrome più bassa.
    pub chrome_compatto: bool,
    /// `dark` o `light`.
    pub tema: String,
    /// Gruppo notifiche → unix sec fino a cui non mostrare toast.
    pub mute_fino: HashMap<String, i64>,
    /// Pagina se non ripristini le schede: `home` | `ultima` | `quiz` | `evento`.
    #[serde(default = "default_avvio_pagina")]
    pub avvio_pagina: String,
    /// Riapri le schede dell’ultima sessione.
    #[serde(default = "default_true")]
    pub ripristina_schede: bool,
    /// `tray` = nascondi; `esci` = chiudi l’app.
    #[serde(default = "default_chiudi")]
    pub chiudi_finestra: String,
    /// Toast Windows solo se la finestra non è in primo piano.
    #[serde(default)]
    pub toast_solo_sfondo: bool,
    /// Con `silenzio == 4`: ora inizio (0–23).
    #[serde(default = "default_silenzio_da")]
    pub silenzio_da: u8,
    /// Con `silenzio == 4`: ora fine (0–23).
    #[serde(default = "default_silenzio_a")]
    pub silenzio_a: u8,
    /// Cartella download (vuota = Downloads/Vinili).
    #[serde(default)]
    pub download_dir: String,
    /// Badge numerico sulla taskbar.
    #[serde(default = "default_true")]
    pub badge_taskbar: bool,
    /// Badge campanella sulla barra schede.
    #[serde(default = "default_true")]
    pub badge_chrome: bool,
    /// Lampeggio icona tray / attenzione taskbar.
    #[serde(default = "default_true")]
    pub badge_lampeggio: bool,
    /// `_blank` / Ctrl+click → nuova scheda (false = stessa scheda).
    #[serde(default = "default_true")]
    pub link_nuova_scheda: bool,
}

fn default_true() -> bool {
    true
}
fn default_avvio_pagina() -> String {
    "home".into()
}
fn default_chiudi() -> String {
    "tray".into()
}
fn default_silenzio_da() -> u8 {
    22
}
fn default_silenzio_a() -> u8 {
    7
}

/// Orari silenziosi tra cui scegliere: (etichetta, ora d'inizio, ora di fine).
/// Indice 4 = personalizzato (`silenzio_da` / `silenzio_a`).
pub const SILENZIO: [(&str, u8, u8); 5] = [
    ("Mai", 0, 0),
    ("Dalle 22 alle 7", 22, 7),
    ("Dalle 23 alle 8", 23, 8),
    ("Da mezzanotte alle 9", 0, 9),
    ("Personalizzato", 0, 0),
];

impl Default for Preferenze {
    fn default() -> Self {
        Self {
            ticket: true,
            menzioni: true,
            bacheca: true,
            voti: true,
            eventi: true,
            altro: true,
            suoni: true,
            suoni_gruppo: HashMap::new(),
            discord: true,
            silenzio: 0,
            kiosk: false,
            kiosk_path: "/".into(),
            sc_musica: true,
            sc_mostra: true,
            sc_lettore: true,
            sc_mute: true,
            sc_notifiche: true,
            zoom: 1.0,
            chrome_compatto: false,
            tema: "dark".into(),
            mute_fino: HashMap::new(),
            avvio_pagina: default_avvio_pagina(),
            ripristina_schede: true,
            chiudi_finestra: default_chiudi(),
            toast_solo_sfondo: false,
            silenzio_da: default_silenzio_da(),
            silenzio_a: default_silenzio_a(),
            download_dir: String::new(),
            badge_taskbar: true,
            badge_chrome: true,
            badge_lampeggio: true,
            link_nuova_scheda: true,
        }
    }
}

pub fn unix_ora() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}

impl Preferenze {
    /// Path iniziale se non ripristini le schede (`ultima` la risolve il chiamante).
    pub fn path_avvio_fisso(&self) -> Option<&'static str> {
        match self.avvio_pagina.as_str() {
            "quiz" => Some("/quiz/"),
            "evento" => Some("/evento/"),
            "home" => Some("/"),
            _ => None,
        }
    }

    pub fn set_avvio_pagina(&mut self, v: &str) {
        if matches!(v, "home" | "ultima" | "quiz" | "evento") {
            self.avvio_pagina = v.to_string();
        }
    }

    pub fn set_chiudi_finestra(&mut self, v: &str) {
        if v == "tray" || v == "esci" {
            self.chiudi_finestra = v.to_string();
        }
    }

    /// Adesso siamo nell'orario silenzioso scelto?
    pub fn in_silenzio(&self) -> bool {
        if self.silenzio == 0 {
            return false;
        }
        let (da, a) = if self.silenzio == 4 {
            (self.silenzio_da.min(23), self.silenzio_a.min(23))
        } else {
            let Some(&(_, da, a)) = SILENZIO.get(self.silenzio as usize) else {
                return false;
            };
            (da, a)
        };
        if self.silenzio == 4 && da == a {
            return false;
        }
        let ora = ora_locale();
        if da <= a {
            ora >= da && ora < a
        } else {
            ora >= da || ora < a
        }
    }
    pub fn gruppo(&self, id: &str) -> bool {
        match id {
            "ticket" => self.ticket,
            "menzioni" => self.menzioni,
            "bacheca" => self.bacheca,
            "voti" => self.voti,
            "eventi" => self.eventi,
            _ => self.altro,
        }
    }
    pub fn scorciatoia_on(&self, id: &str) -> bool {
        match id {
            "musica" => self.sc_musica,
            "mostra" => self.sc_mostra,
            "lettore" => self.sc_lettore,
            "mute" => self.sc_mute,
            "notifiche" => self.sc_notifiche,
            _ => true,
        }
    }
    pub fn inverti(&mut self, id: &str) {
        match id {
            "ticket" => self.ticket = !self.ticket,
            "menzioni" => self.menzioni = !self.menzioni,
            "bacheca" => self.bacheca = !self.bacheca,
            "voti" => self.voti = !self.voti,
            "eventi" => self.eventi = !self.eventi,
            "altro" => self.altro = !self.altro,
            "suoni" => self.suoni = !self.suoni,
            "discord" => self.discord = !self.discord,
            "kiosk" => self.kiosk = !self.kiosk,
            "sc_musica" => self.sc_musica = !self.sc_musica,
            "sc_mostra" => self.sc_mostra = !self.sc_mostra,
            "sc_lettore" => self.sc_lettore = !self.sc_lettore,
            "sc_mute" => self.sc_mute = !self.sc_mute,
            "sc_notifiche" => self.sc_notifiche = !self.sc_notifiche,
            "chrome_compatto" => self.chrome_compatto = !self.chrome_compatto,
            _ => {}
        }
    }

    pub fn clamp_zoom(z: f64) -> f64 {
        if z.is_finite() {
            z.clamp(0.75, 1.5)
        } else {
            1.0
        }
    }

    pub fn mute_gruppo_attivo(&self, id: &str) -> bool {
        self.mute_fino
            .get(id)
            .is_some_and(|&fino| fino > unix_ora())
    }

    pub fn muta_gruppo_1h(&mut self, id: &str) {
        /* secondo tap = ripristina subito */
        if self.mute_gruppo_attivo(id) {
            self.mute_fino.remove(id);
        } else {
            self.mute_fino
                .insert(id.to_string(), unix_ora() + 3600);
        }
    }

    /// `sec` > 0 = muto fino a ora+sec; `sec` == 0 = togli mute.
    pub fn muta_gruppo_sec(&mut self, id: &str, sec: i64) {
        if !GRUPPI.iter().any(|(g, _)| *g == id) {
            return;
        }
        if sec <= 0 {
            self.mute_fino.remove(id);
        } else {
            self.mute_fino
                .insert(id.to_string(), unix_ora().saturating_add(sec));
        }
    }

    pub fn muta_gruppo_domani(&mut self, id: &str) {
        if !GRUPPI.iter().any(|(g, _)| *g == id) {
            return;
        }
        self.mute_fino
            .insert(id.to_string(), unix_fino_mezzanotte());
    }

    pub fn set_download_dir(&mut self, path: &str) {
        let t = path.trim();
        if t.is_empty() {
            self.download_dir.clear();
            return;
        }
        /* solo path assoluti ragionevoli */
        if t.len() < 400 && (t.contains(':') || t.starts_with('/')) {
            self.download_dir = t.to_string();
        }
    }

    pub fn set_tema(&mut self, tema: &str) {
        if tema == "light" || tema == "dark" {
            self.tema = tema.to_string();
        }
    }

    /// Id suono Windows per un gruppo (scelta utente o default).
    pub fn suono_di(&self, gruppo: &str) -> String {
        if let Some(s) = self.suoni_gruppo.get(gruppo) {
            let t = s.trim();
            if SUONI.iter().any(|(id, _)| *id == t) {
                return t.to_string();
            }
        }
        suono_default(gruppo).to_string()
    }

    pub fn set_suono_gruppo(&mut self, gruppo: &str, suono: &str) {
        if !GRUPPI.iter().any(|(id, _)| *id == gruppo) {
            return;
        }
        if !SUONI.iter().any(|(id, _)| *id == suono) {
            return;
        }
        self.suoni_gruppo.insert(gruppo.to_string(), suono.to_string());
    }
}

pub struct StatoPreferenze(pub Mutex<Preferenze>);

/// Unix sec della prossima mezzanotte locale (mute «fino a domani»).
pub fn unix_fino_mezzanotte() -> i64 {
    let ora = unix_ora();
    #[cfg(windows)]
    {
        let t = unsafe { windows::Win32::System::SystemInformation::GetLocalTime() };
        let rest = (23i64 - i64::from(t.wHour)) * 3600
            + (59i64 - i64::from(t.wMinute)) * 60
            + (60i64 - i64::from(t.wSecond));
        return ora + rest.max(1);
    }
    #[cfg(not(windows))]
    {
        let s = ora;
        let in_day = s.rem_euclid(86_400);
        ora + (86_400 - in_day).max(1)
    }
}

/// Ora del computer (0–23).
fn ora_locale() -> u8 {
    #[cfg(windows)]
    {
        let t = unsafe { windows::Win32::System::SystemInformation::GetLocalTime() };
        t.wHour as u8
    }
    #[cfg(not(windows))]
    {
        /* fuori da Windows: ora UTC (basta per non suonare di notte più o meno) */
        let s = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_secs())
            .unwrap_or(0);
        ((s / 3600) % 24) as u8
    }
}

fn percorso(app: &AppHandle) -> Option<PathBuf> {
    app.path()
        .app_config_dir()
        .ok()
        .map(|d| d.join("preferenze.json"))
}

pub fn carica(app: &AppHandle) -> Preferenze {
    percorso(app)
        .and_then(|p| std::fs::read_to_string(p).ok())
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

pub fn salva(app: &AppHandle, p: &Preferenze) {
    if let Some(path) = percorso(app) {
        if let Some(dir) = path.parent() {
            let _ = std::fs::create_dir_all(dir);
        }
        let _ = std::fs::write(path, serde_json::to_string_pretty(p).unwrap_or_default());
    }
}

pub fn leggi(app: &AppHandle) -> Preferenze {
    app.try_state::<StatoPreferenze>()
        .map(|s| s.0.lock().unwrap().clone())
        .unwrap_or_default()
}

/// Gruppo di una notifica del sito, dal suo tipo (kind).
pub fn gruppo_da_tipo(kind: &str) -> &'static str {
    let k = kind.to_lowercase();
    if k.contains("ticket") || k.contains("appell") || k.contains("candidatur") {
        "ticket"
    } else if k.contains("board")
        || k.contains("bacheca")
        || k.contains("vetrina")
        || k.contains("revisione")
        || k.contains("scheda")
    {
        "bacheca"
    } else if k.contains("mention")
        || k.contains("menzion")
        || k.contains("reply")
        || k.contains("rispost")
        || k.contains("ping")
        || k.contains("comment")
    {
        "menzioni"
    } else if k.contains("vote")
        || k.contains("voto")
        || k.contains("reward")
        || k.contains("premi")
        || k.contains("level")
        || k.contains("livell")
    {
        "voti"
    } else if k.contains("event")
        || k.contains("serata")
        || k.contains("film")
        || k.contains("giveaway")
        || k.contains("starwars")
    {
        "eventi"
    } else {
        "altro"
    }
}

//! Download media in «Downloads/Vinili» con stato per il menu tray.

use serde::Serialize;
use std::io::Write;
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::{AppHandle, Manager};
use tauri_plugin_opener::OpenerExt;

#[derive(Clone, Serialize)]
pub struct Stato {
    /// 0…100, oppure -1 se idle
    pub percentuale: i32,
    pub messaggio: String,
    pub percorso: String,
}

impl Default for Stato {
    fn default() -> Self {
        Self {
            percentuale: -1,
            messaggio: String::new(),
            percorso: String::new(),
        }
    }
}

pub struct StatoDownload(pub Mutex<Stato>);

fn cartella_default() -> Option<PathBuf> {
    #[cfg(windows)]
    {
        let home = std::env::var_os("USERPROFILE")?;
        Some(PathBuf::from(home).join("Downloads").join("Vinili"))
    }
    #[cfg(not(windows))]
    {
        let home = std::env::var_os("HOME")?;
        Some(PathBuf::from(home).join("Downloads").join("Vinili"))
    }
}

fn cartella(app: &AppHandle) -> Option<PathBuf> {
    let custom = crate::preferenze::leggi(app).download_dir;
    let t = custom.trim();
    if !t.is_empty() {
        let p = PathBuf::from(t);
        if p.is_absolute() {
            return Some(p);
        }
    }
    cartella_default()
}

/// Percorso effettivo (per menu_stato / UI).
pub fn percorso_cartella(app: &AppHandle) -> String {
    cartella(app)
        .map(|p| p.display().to_string())
        .unwrap_or_default()
}

/// Dialog cartella → salva in preferenze.
pub fn scegli_cartella(app: &AppHandle) -> Option<String> {
    let start = cartella(app);
    let mut dlg = rfd::FileDialog::new().set_title("Cartella download Vinili");
    if let Some(p) = start {
        dlg = dlg.set_directory(p);
    }
    let picked = dlg.pick_folder()?;
    let s = picked.display().to_string();
    if let Some(state) = app.try_state::<crate::preferenze::StatoPreferenze>() {
        let mut pr = state.0.lock().unwrap();
        pr.set_download_dir(&s);
        crate::preferenze::salva(app, &pr);
    }
    let _ = std::fs::create_dir_all(&picked);
    Some(s)
}

pub fn reset_cartella(app: &AppHandle) {
    if let Some(state) = app.try_state::<crate::preferenze::StatoPreferenze>() {
        let mut pr = state.0.lock().unwrap();
        pr.set_download_dir("");
        crate::preferenze::salva(app, &pr);
    }
}

fn nome_sicuro(nome: &str) -> String {
    let n: String = nome
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || "._- ()".contains(c) {
                c
            } else {
                '_'
            }
        })
        .take(120)
        .collect();
    if n.trim().is_empty() {
        "download.bin".into()
    } else {
        n
    }
}

fn nome_da_url(url: &str) -> String {
    url::Url::parse(url)
        .ok()
        .and_then(|u| {
            u.path_segments()
                .and_then(|mut s| s.next_back())
                .map(|s| s.to_string())
        })
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "download.bin".into())
}

fn aggiorna(app: &AppHandle, percentuale: i32, messaggio: &str, percorso: &str) {
    if let Some(s) = app.try_state::<StatoDownload>() {
        *s.0.lock().unwrap() = Stato {
            percentuale,
            messaggio: messaggio.to_string(),
            percorso: percorso.to_string(),
        };
    }
    crate::aggiorna_menu(app);
}

pub fn leggi(app: &AppHandle) -> Stato {
    app.try_state::<StatoDownload>()
        .map(|s| s.0.lock().unwrap().clone())
        .unwrap_or_default()
}

/// Scarica un URL https in Downloads/Vinili (thread dedicato).
pub fn salva_url(app: &AppHandle, url: String, nome: Option<String>) -> Result<String, String> {
    if !(url.starts_with("https://") || url.starts_with("http://")) {
        return Err("solo http(s)".into());
    }
    let dir = cartella(app).ok_or("cartella Download non trovata")?;
    let _ = std::fs::create_dir_all(&dir);
    let file = nome_sicuro(&nome.unwrap_or_else(|| nome_da_url(&url)));
    let dest = dir.join(&file);
    aggiorna(app, 0, "Download in corso…", "");
    let app = app.clone();
    let dest_s = dest.display().to_string();
    let dest_thread = dest_s.clone();
    std::thread::spawn(move || {
        let esito = (|| -> Result<(), String> {
            let resp = ureq::get(&url)
                .set("User-Agent", "ViniliECaffeDesktop/0.5.7")
                .call()
                .map_err(|e| e.to_string())?;
            let len = resp
                .header("Content-Length")
                .and_then(|h| h.parse::<u64>().ok())
                .unwrap_or(0);
            let mut reader = resp.into_reader();
            let mut out = std::fs::File::create(&dest).map_err(|e| e.to_string())?;
            let mut buf = [0u8; 64 * 1024];
            let mut done: u64 = 0;
            let mut last_pct = -1i32;
            loop {
                let n = std::io::Read::read(&mut reader, &mut buf).map_err(|e| e.to_string())?;
                if n == 0 {
                    break;
                }
                out.write_all(&buf[..n]).map_err(|e| e.to_string())?;
                done += n as u64;
                if len > 0 {
                    let pct = ((done * 100) / len).min(99) as i32;
                    if pct != last_pct {
                        last_pct = pct;
                        aggiorna(&app, pct, &format!("Download {pct}%…"), "");
                    }
                }
            }
            out.flush().map_err(|e| e.to_string())?;
            Ok(())
        })();
        match esito {
            Ok(()) => aggiorna(&app, 100, "Download completato", &dest_thread),
            Err(e) => aggiorna(&app, -1, &format!("Download fallito: {e}"), ""),
        }
    });
    Ok(dest_s)
}

/// Salva bytes (base64) nella cartella Download.
pub fn salva_bytes(app: &AppHandle, nome: String, base64: String) -> Result<String, String> {
    use base64::Engine;
    let dir = cartella(app).ok_or("cartella Download non trovata")?;
    let _ = std::fs::create_dir_all(&dir);
    let file = nome_sicuro(&nome);
    let dest = dir.join(&file);
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(base64.trim())
        .map_err(|e| e.to_string())?;
    if bytes.len() > 40 * 1024 * 1024 {
        return Err("file troppo grande".into());
    }
    aggiorna(app, 50, "Salvataggio…", "");
    std::fs::write(&dest, &bytes).map_err(|e| e.to_string())?;
    let s = dest.display().to_string();
    aggiorna(app, 100, "Salvato", &s);
    Ok(s)
}

/// Apre la cartella Download dell'app.
pub fn apri_cartella(app: &AppHandle) {
    if let Some(dir) = cartella(app) {
        let _ = std::fs::create_dir_all(&dir);
        let _ = app.opener().open_path(dir.display().to_string(), None::<&str>);
    }
}

//! PiP film: finestrella overlay (come il mini lettore), non una seconda app a tutto schermo.
//! Serve un HWND a parte così Discord Go Live può scegliere solo il film («Applicazioni»).

use tauri::{AppHandle, Manager, PhysicalPosition, WebviewUrl, WebviewWindowBuilder};

pub const ETICHETTA: &str = "film-pip";

fn url_ok(url: &str) -> Option<url::Url> {
    let u = url::Url::parse(url).ok()?;
    if u.scheme() != "https" {
        return None;
    }
    let host = u.host_str()?.to_ascii_lowercase();
    let ok = host == "vinili.xyz"
        || host.ends_with(".vinili.xyz")
        || host == "viniliecaffe.it"
        || host.ends_with(".viniliecaffe.it")
        || host == "vinili.it"
        || host.ends_with(".vinili.it");
    if ok {
        Some(u)
    } else {
        None
    }
}

pub fn aperta(app: &AppHandle) -> bool {
    app.get_webview_window(ETICHETTA)
        .map(|w| w.is_visible().unwrap_or(true))
        .unwrap_or(false)
}

fn metti_in_basso_a_destra(w: &tauri::WebviewWindow) {
    if let Ok(Some(m)) = w.current_monitor() {
        let wa = m.work_area();
        if let Ok(sz) = w.outer_size() {
            let x = wa.position.x + wa.size.width as i32 - sz.width as i32 - 16;
            let y = wa.position.y + wa.size.height as i32 - sz.height as i32 - 16;
            let _ = w.set_position(PhysicalPosition::new(x, y));
        }
    }
}

/// Apre / aggiorna il PiP (URL del sito con ?filmPip=1).
pub fn apri(app: &AppHandle, url: String) {
    let Some(parsed) = url_ok(&url) else {
        return;
    };
    if let Some(w) = app.get_webview_window(ETICHETTA) {
        let href = parsed.to_string();
        let _ = w.eval(&format!(
            "try{{window.location.replace({})}}catch(e){{}}",
            serde_json::to_string(&href).unwrap_or_else(|_| "\"\"".into())
        ));
        metti_in_basso_a_destra(&w);
        let _ = w.show();
        let _ = w.set_focus();
        return;
    }
    let app = app.clone();
    let parsed = parsed.clone();
    std::thread::spawn(move || crea(&app, parsed));
}

fn crea(app: &AppHandle, parsed: url::Url) {
    let b = WebviewWindowBuilder::new(app, ETICHETTA, WebviewUrl::External(parsed));
    #[cfg(windows)]
    let b = b.additional_browser_args(crate::ARGOMENTI_WEBVIEW);
    let Ok(w) = b
        /* Nome che Discord mostra in «Applicazioni» (come il PiP nativo). */
        .title("Immagine nell'immagine")
        .inner_size(560.0, 315.0)
        .min_inner_size(320.0, 180.0)
        .resizable(true)
        .decorations(false)
        .shadow(true)
        .always_on_top(true)
        /* in taskbar/Discord: deve restare elencabile come sorgente */
        .skip_taskbar(false)
        .background_color(tauri::window::Color(0x00, 0x00, 0x00, 0xff))
        .visible(false)
        .build()
    else {
        return;
    };
    metti_in_basso_a_destra(&w);
    let _ = w.show();
    let _ = w.set_focus();
}

pub fn chiudi(app: &AppHandle) {
    if let Some(w) = app.get_webview_window(ETICHETTA) {
        let _ = w.close();
    }
}

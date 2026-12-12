//! Finestra «Vinili Film»: mini player a parte (sempre in primo piano) da condividere su Discord Go Live.
//! Stesso processo dell’app (stesso login), ma resta aperta se nascondi / esci dalla finestra principale.

use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder};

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

/// Apre / aggiorna la finestra film (URL del sito con ?filmPip=1).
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
        .title("Vinili Film")
        .inner_size(1280.0, 720.0)
        .min_inner_size(640.0, 360.0)
        .resizable(true)
        .decorations(true)
        .always_on_top(true)
        /* in taskbar: Discord «Applicazioni» la elenca come finestra a parte */
        .skip_taskbar(false)
        .background_color(tauri::window::Color(0x00, 0x00, 0x00, 0xff))
        .visible(false)
        .build()
    else {
        return;
    };
    let _ = w.show();
    let _ = w.set_focus();
}

pub fn chiudi(app: &AppHandle) {
    if let Some(w) = app.get_webview_window(ETICHETTA) {
        let _ = w.close();
    }
}

//! Schede indipendenti (una webview figlio per scheda) + chrome Discord-like.
//! Richiede la feature Cargo `unstable` (Window::add_child).

use std::sync::{Mutex, OnceLock};

use serde::Serialize;
use tauri::{
    AppHandle, LogicalPosition, LogicalSize, Manager, Webview, WebviewUrl, Window,
};
use tauri::webview::{PageLoadEvent, WebviewBuilder};
use tauri_plugin_opener::OpenerExt;

use crate::{is_inside, preferenze, unread_count, ultima_pagina, sito_raggiungibile, show_main, SITE, BRIDGE_JS};

#[cfg(windows)]
use crate::ARGOMENTI_WEBVIEW;

pub const WIN: &str = "main";
pub const CHROME: &str = "chrome";
pub const CHROME_H: f64 = 36.0;
const MAX_SCHEDE: usize = 8;

#[derive(Clone, Serialize)]
pub struct SchedaInfo {
    pub id: String,
    pub title: String,
    pub path: String,
    pub attiva: bool,
}

struct Stato {
    ids: Vec<String>,
    attiva: String,
    titoli: std::collections::HashMap<String, String>,
    paths: std::collections::HashMap<String, String>,
    next: u32,
}

impl Default for Stato {
    fn default() -> Self {
        Self {
            ids: Vec::new(),
            attiva: String::new(),
            titoli: std::collections::HashMap::new(),
            paths: std::collections::HashMap::new(),
            next: 0,
        }
    }
}

fn stato() -> std::sync::MutexGuard<'static, Stato> {
    static STATO: OnceLock<Mutex<Stato>> = OnceLock::new();
    STATO
        .get_or_init(|| Mutex::new(Stato::default()))
        .lock()
        .unwrap_or_else(|e| e.into_inner())
}

fn win(app: &AppHandle) -> Option<Window> {
    app.get_window(WIN)
}

pub fn attiva_webview(app: &AppHandle) -> Option<Webview> {
    let id = stato().attiva.clone();
    if id.is_empty() {
        return None;
    }
    app.get_webview(&id)
}

pub fn eval_attiva(app: &AppHandle, js: &str) {
    if let Some(w) = attiva_webview(app) {
        let _ = w.eval(js);
    }
}

fn url_iniziale(app: &AppHandle, path_override: Option<&str>) -> WebviewUrl {
    let kiosk = crate::kiosk_attivo(app);
    let flag = if kiosk { "kiosk" } else { "desktop" };
    let ultima = path_override
        .map(|p| p.to_string())
        .unwrap_or_else(|| {
            if kiosk {
                let p = preferenze::leggi(app).kiosk_path;
                if p.starts_with('/') {
                    p
                } else {
                    "/".into()
                }
            } else {
                ultima_pagina(app)
            }
        });
    if sito_raggiungibile() {
        let path = if ultima == "/" {
            format!("/?app={flag}")
        } else if ultima.contains('?') {
            if ultima.contains("app=") {
                ultima
            } else {
                format!("{ultima}&app={flag}")
            }
        } else {
            format!("{ultima}?app={flag}")
        };
        WebviewUrl::External(format!("{SITE}{path}").parse().expect("url sito"))
    } else {
        let avvio = if ultima == "/" {
            "index.html".to_string()
        } else {
            format!("index.html?p={ultima}")
        };
        WebviewUrl::App(avvio.into())
    }
}

fn init_scripts(app: &AppHandle) -> (String, String) {
    let meta = format!(
        "window.__vcDesktopVersion={:?};window.__vcDesktopOs={:?};window.__vcDesktopKiosk={};",
        app.package_info().version.to_string(),
        std::env::consts::OS,
        crate::kiosk_attivo(app)
    );
    (BRIDGE_JS.to_string(), meta)
}

fn content_builder(app: &AppHandle, label: &str, url: WebviewUrl) -> WebviewBuilder<tauri::Wry> {
    let (bridge, meta) = init_scripts(app);
    let handle = app.clone();
    let b = WebviewBuilder::new(label, url)
        .initialization_script(&bridge)
        .initialization_script(&meta)
        .on_page_load(move |webview, payload| {
            if payload.event() != PageLoadEvent::Finished {
                return;
            }
            let _ = webview.eval(BRIDGE_JS);
            let _ = webview.eval(format!(
                "window.__vcDesktopVersion=window.__vcDesktopVersion||{:?};window.__vcDesktopOs=window.__vcDesktopOs||{:?};",
                webview.app_handle().package_info().version.to_string(),
                std::env::consts::OS,
            ));
            let _ = webview.eval(
                "(function(){try{var c=window.__TAURI__&&window.__TAURI__.core;if(c)c.invoke('schede_meta',{title:document.title||'',path:location.pathname||'/'})}catch(e){}})();",
            );
        })
        .on_navigation(move |u| {
            if is_inside(&u) {
                return true;
            }
            if u.scheme() == "blob" || u.scheme() == "data" {
                return true;
            }
            let _ = handle.opener().open_url(u.as_str(), None::<&str>);
            false
        });
    #[cfg(windows)]
    let b = b.additional_browser_args(ARGOMENTI_WEBVIEW);
    b
}

pub fn layout(app: &AppHandle) {
    let Some(window) = win(app) else {
        return;
    };
    let Ok(phys) = window.inner_size() else {
        return;
    };
    let scale = window.scale_factor().unwrap_or(1.0);
    let w = (phys.width as f64 / scale).max(320.0);
    let h = (phys.height as f64 / scale).max(200.0);
    let body = (h - CHROME_H).max(120.0);

    if let Some(chrome) = app.get_webview(CHROME) {
        let _ = chrome.set_position(tauri::Position::Logical(LogicalPosition::new(0.0, 0.0)));
        let _ = chrome.set_size(tauri::Size::Logical(LogicalSize::new(w, CHROME_H)));
    }
    let ids = stato().ids.clone();
    for id in ids {
        if let Some(wv) = app.get_webview(&id) {
            let _ = wv.set_position(tauri::Position::Logical(LogicalPosition::new(0.0, CHROME_H)));
            let _ = wv.set_size(tauri::Size::Logical(LogicalSize::new(w, body)));
        }
    }
}

fn refresh_chrome(app: &AppHandle) {
    let lista = lista(app);
    if let Ok(json) = serde_json::to_string(&lista) {
        if let Some(chrome) = app.get_webview(CHROME) {
            let _ = chrome.eval(format!(
                "window.__vcChrome && window.__vcChrome.setSchede({json})"
            ));
        }
    }
    let n = unread_count();
    if let Some(chrome) = app.get_webview(CHROME) {
        let _ = chrome.eval(format!(
            "window.__vcChrome && window.__vcChrome.setUnread({n})"
        ));
    }
}

pub fn lista(app: &AppHandle) -> Vec<SchedaInfo> {
    let _ = app;
    let s = stato();
    s.ids
        .iter()
        .map(|id| SchedaInfo {
            id: id.clone(),
            title: s
                .titoli
                .get(id)
                .cloned()
                .unwrap_or_else(|| "Vinili".into()),
            path: s.paths.get(id).cloned().unwrap_or_else(|| "/".into()),
            attiva: *id == s.attiva,
        })
        .collect()
}

fn show_only(app: &AppHandle, attiva: &str) {
    let ids = stato().ids.clone();
    for id in ids {
        if let Some(wv) = app.get_webview(&id) {
            if id == attiva {
                let _ = wv.show();
            } else {
                let _ = wv.hide();
            }
        }
    }
}

/// Crea la finestra OS + chrome + prima scheda (modalità normale, non kiosk).
pub fn crea_finestra(app: &AppHandle) -> tauri::Result<()> {
    let nascosta = std::env::args().any(|a| a == "--nascosta");
    let mut wb = tauri::window::WindowBuilder::new(app, WIN)
        .title("Vinili")
        .inner_size(1280.0, 820.0)
        .min_inner_size(900.0, 600.0)
        .visible(!nascosta)
        .skip_taskbar(false);
    #[cfg(target_os = "macos")]
    {
        wb = wb.title_bar_style(tauri::TitleBarStyle::Overlay).hidden_title(true);
    }
    #[cfg(not(target_os = "macos"))]
    {
        wb = wb.decorations(false).shadow(true);
    }
    let window = wb.build()?;
    #[cfg(not(target_os = "macos"))]
    {
        let _ = window.set_decorations(false);
    }

    let size = window.inner_size().unwrap_or(tauri::PhysicalSize::new(1280, 820));
    let scale = window.scale_factor().unwrap_or(1.0);
    let w = size.width as f64 / scale;
    let h = size.height as f64 / scale;

    let chrome_b = WebviewBuilder::new(CHROME, WebviewUrl::App("chrome.html".into()));
    #[cfg(windows)]
    let chrome_b = chrome_b.additional_browser_args(ARGOMENTI_WEBVIEW);
    let _chrome = window.add_child(
        chrome_b,
        LogicalPosition::new(0.0, 0.0),
        LogicalSize::new(w, CHROME_H),
    )?;

    let tab_id = "tab-0".to_string();
    let url = url_iniziale(app, None);
    let tab_b = content_builder(app, &tab_id, url);
    let tab = window.add_child(
        tab_b,
        LogicalPosition::new(0.0, CHROME_H),
        LogicalSize::new(w, (h - CHROME_H).max(120.0)),
    )?;
    let _ = tab.show();

    {
        let mut s = stato();
        s.ids = vec![tab_id.clone()];
        s.attiva = tab_id.clone();
        s.titoli.insert(tab_id.clone(), "Vinili".into());
        s.paths.insert(tab_id.clone(), "/".into());
        s.next = 1;
    }

    let app_resize = app.clone();
    window.on_window_event(move |ev| {
        if matches!(ev, tauri::WindowEvent::Resized(_) | tauri::WindowEvent::ScaleFactorChanged { .. }) {
            layout(&app_resize);
        }
    });

    layout(app);
    let a = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(400));
        refresh_chrome(&a);
    });
    Ok(())
}

pub fn attiva(app: &AppHandle, id: &str) {
    let ok = stato().ids.iter().any(|x| x == id);
    if !ok {
        return;
    }
    stato().attiva = id.to_string();
    show_only(app, id);
    refresh_chrome(app);
    show_main(app);
}

pub fn nuova(app: &AppHandle, path: Option<String>) -> Result<(), String> {
    let count = stato().ids.len();
    if count >= MAX_SCHEDE {
        return Err("Hai già troppe schede aperte.".into());
    }
    let id = {
        let mut s = stato();
        let id = format!("tab-{}", s.next);
        s.next += 1;
        id
    };
    let Some(window) = win(app) else {
        return Err("finestra assente".into());
    };
    let size = window.inner_size().map_err(|e| e.to_string())?;
    let scale = window.scale_factor().unwrap_or(1.0);
    let w = size.width as f64 / scale;
    let h = size.height as f64 / scale;
    let url = url_iniziale(app, path.as_deref());
    let tab_b = content_builder(app, &id, url);
    let tab = window
        .add_child(
            tab_b,
            LogicalPosition::new(0.0, CHROME_H),
            LogicalSize::new(w, (h - CHROME_H).max(120.0)),
        )
        .map_err(|e| e.to_string())?;
    let _ = tab.show();
    {
        let mut s = stato();
        s.ids.push(id.clone());
        s.attiva = id.clone();
        s.titoli.insert(id.clone(), "Vinili".into());
        s.paths.insert(id.clone(), path.unwrap_or_else(|| "/".into()));
    }
    show_only(app, &id);
    layout(app);
    refresh_chrome(app);
    Ok(())
}

pub fn chiudi(app: &AppHandle, id: &str) {
    let nuova_attiva = {
        let mut s = stato();
        if s.ids.len() <= 1 {
            drop(s);
            if let Some(w) = attiva_webview(app) {
                if let Ok(u) = format!("{SITE}/?app=desktop").parse() {
                    let _ = w.navigate(u);
                }
            }
            return;
        }
        s.ids.retain(|x| x != id);
        s.titoli.remove(id);
        s.paths.remove(id);
        if s.attiva == id {
            s.attiva = s.ids.last().cloned().unwrap_or_default();
        }
        s.attiva.clone()
    };
    if let Some(wv) = app.get_webview(id) {
        let _ = wv.close();
    }
    show_only(app, &nuova_attiva);
    layout(app);
    refresh_chrome(app);
}

pub fn indietro(app: &AppHandle) {
    eval_attiva(app, "history.back()");
}

pub fn avanti(app: &AppHandle) {
    eval_attiva(app, "history.forward()");
}

pub fn cerca(app: &AppHandle) {
    eval_attiva(
        app,
        "try{window.dispatchEvent(new CustomEvent('vc-open-command-palette'))}catch(e){}",
    );
}

pub fn apri_notif(app: &AppHandle) {
    eval_attiva(
        app,
        "try{window.dispatchEvent(new CustomEvent('vc-open-notifs'))}catch(e){}",
    );
    show_main(app);
}

pub fn aggiorna_meta(app: &AppHandle, label: &str, title: &str, path: &str) {
    if !label.starts_with("tab-") {
        return;
    }
    {
        let mut s = stato();
        let t = title.trim();
        let titolo = if t.is_empty() || t == "Vinili" {
            path_label(path)
        } else {
            t.chars().take(40).collect()
        };
        s.titoli.insert(label.to_string(), titolo);
        s.paths.insert(label.to_string(), path.to_string());
    }
    refresh_chrome(app);
}

fn path_label(path: &str) -> String {
    let p = path.trim_matches('/');
    if p.is_empty() {
        return "Home".into();
    }
    let last = p.split('/').next().unwrap_or(p);
    let mut cs = last.chars();
    match cs.next() {
        Some(c) => format!("{}{}", c.to_uppercase(), cs.as_str()).chars().take(24).collect(),
        None => "Vinili".into(),
    }
}

pub fn naviga_attiva(app: &AppHandle, path: &str) {
    let clean = if path.starts_with('/') {
        path.to_string()
    } else {
        format!("/{path}")
    };
    let joiner = if clean.contains('?') { '&' } else { '?' };
    let url = format!("{SITE}{clean}{joiner}app=desktop");
    if let (Some(w), Ok(u)) = (attiva_webview(app), url.parse()) {
        let _ = w.navigate(u);
    }
}

pub fn ricarica_attiva(app: &AppHandle) {
    eval_attiva(app, "location.reload()");
}

pub fn notify_unread(app: &AppHandle) {
    refresh_chrome(app);
}

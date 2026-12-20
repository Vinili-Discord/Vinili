//! Schede indipendenti (una webview figlio per scheda) + chrome Discord-like.
//! Richiede la feature Cargo `unstable` (Window::add_child).

use std::sync::{Mutex, OnceLock};

use serde::{Deserialize, Serialize};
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
const CHROME_H_COMPACT: f64 = 28.0;
const MAX_SCHEDE: usize = 8;
fn chrome_h(app: &AppHandle) -> f64 {
    /* F11 / kiosk: niente barra — la scheda riempie tutta la finestra. */
    if crate::app_fullscreen_attivo() || crate::kiosk_attivo(app) {
        return 0.0;
    }
    if preferenze::leggi(app).chrome_compatto {
        CHROME_H_COMPACT
    } else {
        CHROME_H
    }
}

fn js_zoom_flag(z: f64) -> String {
    /* solo flag JS: lo zoom vero è WebView2 set_zoom (niente CSS zoom → niente fascia vuota) */
    format!("window.__vcDesktopZoom={z};try{{document.documentElement.style.zoom=''}}catch(e){{}}")
}

/// Applica zoom a tutte le schede del sito (fattore nativo WebView, non CSS).
pub fn applica_zoom(app: &AppHandle, zoom: f64) {
    let z = preferenze::Preferenze::clamp_zoom(zoom);
    let js = js_zoom_flag(z);
    let ids = stato().ids.clone();
    for id in ids {
        if let Some(wv) = app.get_webview(&id) {
            let _ = wv.set_zoom(z);
            let _ = wv.eval(&js);
        }
    }
    if let Some(w) = crate::main_webview_window(app) {
        let _ = w.set_zoom(z);
        let _ = w.eval(&js);
    }
}

/// Dopo cambio chrome compatto / tema / zoom: ridisegna layout e chrome.
pub fn aggiorna_prefs_chrome(app: &AppHandle) {
    layout(app);
    refresh_chrome_prefs(app);
    let z = preferenze::leggi(app).zoom;
    applica_zoom(app, z);
}

fn refresh_chrome_prefs(app: &AppHandle) {
    let p = preferenze::leggi(app);
    if let Ok(json) = serde_json::to_string(&serde_json::json!({
        "compatto": p.chrome_compatto,
        "tema": p.tema,
        "zoom": p.zoom,
    })) {
        if let Some(chrome) = app.get_webview(CHROME) {
            let _ = chrome.eval(format!(
                "window.__vcChrome&&window.__vcChrome.setPrefs({json})"
            ));
        }
    }
}

/// Aggiorna solo la % zoom nella barra (dopo set_zoom da scorciatoie / UI).
pub fn refresh_chrome_zoom(app: &AppHandle, zoom: f64) {
    let p = preferenze::leggi(app);
    if let Ok(json) = serde_json::to_string(&serde_json::json!({
        "compatto": p.chrome_compatto,
        "tema": p.tema,
        "zoom": zoom,
    })) {
        if let Some(chrome) = app.get_webview(CHROME) {
            let _ = chrome.eval(format!(
                "window.__vcChrome&&window.__vcChrome.setPrefs({json})"
            ));
        }
    }
}

/// Blocca il resume PWA (localStorage condiviso) prima di aprire Home / nuova scheda.
const JS_WANT_HOME: &str = r#"try{localStorage.setItem("vc-pwa-want-home",JSON.stringify({t:Date.now()}));localStorage.setItem("vc-pwa-resume",JSON.stringify({p:"/",t:Date.now()}));sessionStorage.setItem("vc-pwa-want-home","1");}catch(e){}"#;

fn marca_home_senza_resume(app: &AppHandle) {
    let ids = stato().ids.clone();
    for id in ids {
        if let Some(wv) = app.get_webview(&id) {
            let _ = wv.eval(JS_WANT_HOME);
        }
    }
}

#[derive(Clone, Serialize)]
pub struct SchedaInfo {
    pub id: String,
    pub title: String,
    pub path: String,
    pub attiva: bool,
}

#[derive(Clone, Serialize, Deserialize)]
struct SessioneScheda {
    id: String,
    path: String,
}

#[derive(Clone, Serialize, Deserialize, Default)]
struct SessioneFile {
    attiva: String,
    schede: Vec<SessioneScheda>,
}

fn file_sessione(app: &AppHandle) -> Option<std::path::PathBuf> {
    app.path()
        .app_config_dir()
        .ok()
        .map(|d| d.join("schede-sessione.json"))
}

fn path_session_ok(p: &str) -> bool {
    let p = p.trim();
    p.starts_with('/')
        && !p.starts_with("//")
        && p.len() < 300
        && !p.contains("callback")
        && !p.starts_with("/auth")
        && !p.starts_with("/login")
        && p.chars()
            .all(|c| c.is_ascii_alphanumeric() || "/-_.?=&%".contains(c))
}

fn carica_sessione(app: &AppHandle) -> SessioneFile {
    let raw = file_sessione(app)
        .and_then(|f| std::fs::read_to_string(f).ok())
        .and_then(|s| serde_json::from_str::<SessioneFile>(&s).ok())
        .unwrap_or_default();
    let mut schede: Vec<SessioneScheda> = Vec::new();
    for s in raw.schede {
        if schede.len() >= MAX_SCHEDE {
            break;
        }
        if !s.id.starts_with("tab-") || !path_session_ok(&s.path) {
            continue;
        }
        /* migrazione: vecchia Home fissata → scheda normale */
        let id = if s.id == "tab-home" {
            "tab-0".into()
        } else {
            s.id
        };
        if schede.iter().any(|x| x.id == id) {
            continue;
        }
        schede.push(SessioneScheda { id, path: s.path });
    }
    if schede.is_empty() {
        schede.push(SessioneScheda {
            id: "tab-0".into(),
            path: "/".into(),
        });
    }
    let attiva = if schede.iter().any(|s| s.id == raw.attiva)
        || (raw.attiva == "tab-home" && schede.iter().any(|s| s.id == "tab-0"))
    {
        if raw.attiva == "tab-home" {
            "tab-0".into()
        } else {
            raw.attiva
        }
    } else {
        schede[0].id.clone()
    };
    SessioneFile { attiva, schede }
}

fn salva_sessione_now(app: &AppHandle) {
    let snap = {
        let s = stato();
        SessioneFile {
            attiva: s.attiva.clone(),
            schede: s
                .ids
                .iter()
                .map(|id| SessioneScheda {
                    id: id.clone(),
                    path: s.paths.get(id).cloned().unwrap_or_else(|| "/".into()),
                })
                .collect(),
        }
    };
    if let Some(f) = file_sessione(app) {
        if let Some(d) = f.parent() {
            let _ = std::fs::create_dir_all(d);
        }
        let _ = std::fs::write(
            f,
            serde_json::to_string_pretty(&snap).unwrap_or_default(),
        );
    }
}

fn salva_sessione(app: &AppHandle) {
    salva_sessione_now(app);
}

struct Stato {
    ids: Vec<String>,
    attiva: String,
    titoli: std::collections::HashMap<String, String>,
    paths: std::collections::HashMap<String, String>,
    /// Storia navigazione per scheda attiva (frecce chrome).
    can_back: bool,
    can_fwd: bool,
    next: u32,
}

impl Default for Stato {
    fn default() -> Self {
        Self {
            ids: Vec::new(),
            attiva: String::new(),
            titoli: std::collections::HashMap::new(),
            paths: std::collections::HashMap::new(),
            can_back: false,
            can_fwd: false,
            next: 0,
        }
    }
}

/// Sfondo scuro: evita flash bianco WebView2 all'avvio / nuova scheda.
const BG: tauri::window::Color = tauri::window::Color(0x12, 0x09, 0x22, 0xff);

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
    let pref = preferenze::leggi(app);
    let meta = format!(
        "window.__vcDesktopVersion={:?};window.__vcDesktopOs={:?};window.__vcDesktopKiosk={};window.__vcDesktopZoom={};window.__vcDesktopTema={:?};window.__vcLinkNewTab={};{}",
        app.package_info().version.to_string(),
        std::env::consts::OS,
        crate::kiosk_attivo(app),
        pref.zoom,
        pref.tema,
        if pref.link_nuova_scheda { "true" } else { "false" },
        js_zoom_flag(pref.zoom),
    );
    (BRIDGE_JS.to_string(), meta)
}

/// Aggiorna la preferenza link → nuova scheda su tutte le tab aperte.
pub fn applica_link_nuova_scheda(app: &AppHandle) {
    let on = preferenze::leggi(app).link_nuova_scheda;
    let js = format!("window.__vcLinkNewTab={}", if on { "true" } else { "false" });
    for id in stato().ids.clone() {
        if let Some(wv) = app.get_webview(&id) {
            let _ = wv.eval(&js);
        }
    }
}

/// Svuota cookie/cache WebView2 di tutte le schede contenuto, poi ricarica.
pub fn svuota_cache(app: &AppHandle) {
    let ids = stato().ids.clone();
    for id in ids {
        if let Some(wv) = app.get_webview(&id) {
            let _ = wv.clear_all_browsing_data();
        }
    }
    ricarica_attiva(app);
}

fn content_builder(app: &AppHandle, label: &str, url: WebviewUrl) -> WebviewBuilder<tauri::Wry> {
    let (bridge, meta) = init_scripts(app);
    let handle = app.clone();
    let label_nav = label.to_string();
    let handle_nav = app.clone();
    let b = WebviewBuilder::new(label, url)
        .background_color(BG)
        .initialization_script(&bridge)
        .initialization_script(&meta)
        .on_page_load(move |webview, payload| {
            if payload.event() != PageLoadEvent::Finished {
                return;
            }
            let z = preferenze::Preferenze::clamp_zoom(preferenze::leggi(webview.app_handle()).zoom);
            let _ = webview.set_zoom(z);
            let _ = webview.eval(BRIDGE_JS);
            let _ = webview.eval(&js_zoom_flag(z));
            let _ = webview.eval(format!(
                "window.__vcDesktopVersion=window.__vcDesktopVersion||{:?};window.__vcDesktopOs=window.__vcDesktopOs||{:?};",
                webview.app_handle().package_info().version.to_string(),
                std::env::consts::OS,
            ));
            /* titolo SPA arriva in ritardo: ritenta subito dopo il load */
            let _ = webview.eval(
                "(function(){function s(){try{var c=window.__TAURI__&&window.__TAURI__.core;if(c)c.invoke('schede_meta',{title:document.title||'',path:location.pathname||'/'})}catch(e){}}s();setTimeout(s,80);setTimeout(s,400);setTimeout(s,1200);})();",
            );
        })
        .on_navigation(move |u| {
            if is_inside(&u) {
                /* etichetta scheda dal path subito, senza aspettare document.title */
                let path = {
                    let p = u.path();
                    if p.is_empty() {
                        "/".to_string()
                    } else {
                        p.to_string()
                    }
                };
                aggiorna_meta(&handle_nav, &label_nav, "", &path);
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
    let ch = chrome_h(app);
    let body_top = ch;
    let body = (h - body_top).max(120.0);

    if let Some(chrome) = app.get_webview(CHROME) {
        let _ = chrome.set_position(tauri::Position::Logical(LogicalPosition::new(0.0, 0.0)));
        let _ = chrome.set_size(tauri::Size::Logical(LogicalSize::new(w, ch)));
    }
    let ids = stato().ids.clone();
    for id in ids {
        if let Some(wv) = app.get_webview(&id) {
            let _ = wv.set_position(tauri::Position::Logical(LogicalPosition::new(0.0, body_top)));
            let _ = wv.set_size(tauri::Size::Logical(LogicalSize::new(w, body)));
        }
    }
}

/** Ex comando menu chrome: resta no-op (barra fissa a 36px, niente pannello). */
pub fn set_chrome_menu(app: &AppHandle, open: bool) {
    let _ = (app, open);
}

fn refresh_chrome(app: &AppHandle) {
    let lista = lista(app);
    let (can_back, can_fwd) = {
        let s = stato();
        (s.can_back, s.can_fwd)
    };
    if let Ok(json) = serde_json::to_string(&lista) {
        if let Some(chrome) = app.get_webview(CHROME) {
            let _ = chrome.eval(format!(
                "window.__vcChrome && window.__vcChrome.setSchede({json})"
            ));
            let _ = chrome.eval(format!(
                "window.__vcChrome && window.__vcChrome.setNav({{back:{back},fwd:{fwd}}})",
                back = if can_back { "true" } else { "false" },
                fwd = if can_fwd { "true" } else { "false" },
            ));
        }
    }
    let n = if preferenze::leggi(app).badge_chrome {
        unread_count()
    } else {
        0
    };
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
        .background_color(BG)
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
    let ch = chrome_h(app);

    let chrome_b = WebviewBuilder::new(CHROME, WebviewUrl::App("chrome.html".into())).background_color(BG);
    #[cfg(windows)]
    let chrome_b = chrome_b.additional_browser_args(ARGOMENTI_WEBVIEW);
    let _chrome = window.add_child(
        chrome_b,
        LogicalPosition::new(0.0, 0.0),
        LogicalSize::new(w, ch),
    )?;

    let pref = preferenze::leggi(app);
    let sess = if pref.ripristina_schede {
        carica_sessione(app)
    } else {
        let path = if let Some(p) = pref.path_avvio_fisso() {
            p.to_string()
        } else if pref.avvio_pagina == "ultima" {
            ultima_pagina(app)
        } else {
            "/".into()
        };
        SessioneFile {
            attiva: "tab-0".into(),
            schede: vec![SessioneScheda {
                id: "tab-0".into(),
                path,
            }],
        }
    };
    let attiva_id = sess.attiva.clone();
    let mut next_n: u32 = 1;
    for sc in &sess.schede {
        if let Some(n) = sc.id.strip_prefix("tab-").and_then(|x| x.parse::<u32>().ok()) {
            next_n = next_n.max(n + 1);
        }
        let path_ov = if sc.path.is_empty() {
            Some("/")
        } else {
            Some(sc.path.as_str())
        };
        let url = url_iniziale(app, path_ov);
        let tab_b = content_builder(app, &sc.id, url);
        let tab = window.add_child(
            tab_b,
            LogicalPosition::new(0.0, ch),
            LogicalSize::new(w, (h - ch).max(120.0)),
        )?;
        let _ = tab.set_zoom(preferenze::Preferenze::clamp_zoom(preferenze::leggi(app).zoom));
        if sc.id == attiva_id {
            let _ = tab.show();
        } else {
            let _ = tab.hide();
        }
    }

    {
        let mut s = stato();
        s.ids = sess.schede.iter().map(|x| x.id.clone()).collect();
        s.attiva = attiva_id.clone();
        for sc in &sess.schede {
            s.titoli.insert(
                sc.id.clone(),
                if sc.path == "/" || sc.path.is_empty() {
                    "Home".into()
                } else {
                    "Vinili".into()
                },
            );
            s.paths.insert(sc.id.clone(), sc.path.clone());
        }
        s.next = next_n;
    }

    let app_resize = app.clone();
    window.on_window_event(move |ev| {
        if matches!(ev, tauri::WindowEvent::Resized(_) | tauri::WindowEvent::ScaleFactorChanged { .. }) {
            layout(&app_resize);
        }
    });

    layout(app);
    refresh_chrome_prefs(app);
    let a = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(400));
        refresh_chrome(&a);
        refresh_chrome_prefs(&a);
        applica_zoom(&a, preferenze::leggi(&a).zoom);
    });
    Ok(())
}

pub fn attiva(app: &AppHandle, id: &str) {
    let ok = stato().ids.iter().any(|x| x == id);
    if !ok {
        return;
    }
    {
        let mut s = stato();
        s.attiva = id.to_string();
        /* frecce: reset finché la scheda non riporta la sua storia */
        s.can_back = false;
        s.can_fwd = false;
    }
    show_only(app, id);
    refresh_chrome(app);
    salva_sessione(app);
    eval_attiva(
        app,
        "try{window.__vcHist&&window.__vcHist.report&&window.__vcHist.report()}catch(e){}",
    );
    show_main(app);
}

pub fn riordina(app: &AppHandle, ids: Vec<String>) {
    let mut s = stato();
    if ids.is_empty() || ids.len() != s.ids.len() {
        return;
    }
    if !ids.iter().all(|id| s.ids.iter().any(|x| x == id)) {
        return;
    }
    s.ids = ids;
    drop(s);
    refresh_chrome(app);
    salva_sessione(app);
}

pub fn scheda_succ(app: &AppHandle) {
    let next = {
        let s = stato();
        if s.ids.len() < 2 {
            return;
        }
        let i = s.ids.iter().position(|x| *x == s.attiva).unwrap_or(0);
        s.ids[(i + 1) % s.ids.len()].clone()
    };
    attiva(app, &next);
}

pub fn scheda_prec(app: &AppHandle) {
    let prev = {
        let s = stato();
        if s.ids.len() < 2 {
            return;
        }
        let i = s.ids.iter().position(|x| *x == s.attiva).unwrap_or(0);
        let j = if i == 0 { s.ids.len() - 1 } else { i - 1 };
        s.ids[j].clone()
    };
    attiva(app, &prev);
}

pub fn chiudi_attiva(app: &AppHandle) {
    let id = stato().attiva.clone();
    if !id.is_empty() {
        chiudi(app, &id);
    }
}

pub fn home_attiva(app: &AppHandle) {
    /* want-home + app=desktop: altrimenti il boot PWA riporta all'ultima pagina (localStorage) */
    marca_home_senza_resume(app);
    let url = format!("{SITE}/?app=desktop");
    eval_attiva(
        app,
        &format!("{JS_WANT_HOME};try{{location.href={url:?}}}catch(e){{}}"),
    );
    {
        let mut s = stato();
        let id = s.attiva.clone();
        if !id.is_empty() {
            s.paths.insert(id.clone(), "/".into());
            s.titoli.insert(id, "Home".into());
            s.can_back = false;
            s.can_fwd = false;
        }
    }
    refresh_chrome(app);
    salva_sessione(app);
}

pub fn url_attiva(_app: &AppHandle) -> String {
    let s = stato();
    let path = s
        .paths
        .get(&s.attiva)
        .cloned()
        .unwrap_or_else(|| "/".into());
    let clean = if path.starts_with('/') {
        path
    } else {
        format!("/{path}")
    };
    format!("{SITE}{clean}")
}

pub fn apri_esterno(app: &AppHandle) {
    let url = url_attiva(app);
    let _ = app.opener().open_url(&url, None::<&str>);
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
    let ch = chrome_h(app);
    /* + nuova scheda: sempre home vera (mai ultima_pagina / resume PWA) */
    marca_home_senza_resume(app);
    let start = path
        .filter(|p| !p.trim().is_empty() && p.trim() != "/")
        .unwrap_or_else(|| "/".into());
    let url = if start == "/" {
        WebviewUrl::External(
            format!("{SITE}/?app=desktop")
                .parse()
                .map_err(|e: url::ParseError| e.to_string())?,
        )
    } else {
        url_iniziale(app, Some(&start))
    };
    let tab_b = content_builder(app, &id, url);
    let tab = window
        .add_child(
            tab_b,
            LogicalPosition::new(0.0, ch),
            LogicalSize::new(w, (h - ch).max(120.0)),
        )
        .map_err(|e| e.to_string())?;
    let _ = tab.set_zoom(preferenze::Preferenze::clamp_zoom(preferenze::leggi(app).zoom));
    let _ = tab.show();
    {
        let mut s = stato();
        s.ids.push(id.clone());
        s.attiva = id.clone();
        s.titoli.insert(id.clone(), "Home".into());
        s.paths.insert(id.clone(), start);
        s.can_back = false;
        s.can_fwd = false;
    }
    show_only(app, &id);
    layout(app);
    refresh_chrome(app);
    salva_sessione(app);
    Ok(())
}

pub fn chiudi(app: &AppHandle, id: &str) {
    let nuova_attiva = {
        let mut s = stato();
        if s.ids.len() <= 1 {
            drop(s);
            /* ultima scheda: Home + tray */
            marca_home_senza_resume(app);
            crate::memorizza_ultima(app, "/");
            let url = format!("{SITE}/?app=desktop");
            eval_attiva(
                app,
                &format!("{JS_WANT_HOME};try{{location.href={url:?}}}catch(e){{}}"),
            );
            {
                let mut s = stato();
                let attiva = s.attiva.clone();
                if !attiva.is_empty() {
                    s.paths.insert(attiva.clone(), "/".into());
                    s.titoli.insert(attiva, "Home".into());
                    s.can_back = false;
                    s.can_fwd = false;
                }
            }
            refresh_chrome(app);
            salva_sessione(app);
            crate::hide_main(app);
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
    salva_sessione(app);
}

pub fn indietro(app: &AppHandle) {
    eval_attiva(
        app,
        "try{window.__vcHist?window.__vcHist.back():history.back()}catch(e){history.back()}",
    );
}

pub fn avanti(app: &AppHandle) {
    eval_attiva(
        app,
        "try{window.__vcHist?window.__vcHist.forward():history.forward()}catch(e){history.forward()}",
    );
}

pub fn aggiorna_nav(app: &AppHandle, label: &str, back: bool, fwd: bool) {
    if !label.starts_with("tab-") {
        return;
    }
    {
        let mut s = stato();
        if s.attiva != label {
            return;
        }
        s.can_back = back;
        s.can_fwd = fwd;
    }
    if let Some(chrome) = app.get_webview(CHROME) {
        let _ = chrome.eval(format!(
            "window.__vcChrome && window.__vcChrome.setNav({{back:{back},fwd:{fwd}}})",
            back = if back { "true" } else { "false" },
            fwd = if fwd { "true" } else { "false" },
        ));
    }
}

pub fn cerca(app: &AppHandle) {
    /* toggle anche se il sito in produzione non ha ancora il listener toggle */
    eval_attiva(
        app,
        r#"(function(){try{
          var el=document.querySelector('[data-vc-cmdk], [aria-label="Ricerca veloce"]');
          if(el){el.dispatchEvent(new MouseEvent('mousedown',{bubbles:true}));return;}
          window.dispatchEvent(new CustomEvent('vc-open-command-palette'));
        }catch(e){}})()"#,
    );
}

/// Modal scorciatoie stile Discord (nel tab attivo).
pub fn apri_scorciatoie(app: &AppHandle) {
    show_main(app);
    eval_attiva(
        app,
        r#"(function(){try{window.dispatchEvent(new CustomEvent('vc-desktop-shortcuts'));}catch(e){}})()"#,
    );
}

pub fn apri_notif(app: &AppHandle) {
    show_main(app);
    eval_attiva(
        app,
        r#"(function(){try{
          var open=false;
          try{open=Array.prototype.some.call(document.documentElement.attributes,function(a){return String(a.name||'').indexOf('data-vc-chrome-open-notif')===0});}catch(e){}
          if(!open){open=!!document.querySelector('[data-vc-notif-panel]');}
          if(open){
            window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
            document.dispatchEvent(new MouseEvent('mousedown',{bubbles:true}));
            return;
          }
          window.dispatchEvent(new CustomEvent('vc-open-notifs'));
        }catch(e){}})()"#,
    );
}

pub fn aggiorna_meta(app: &AppHandle, label: &str, title: &str, path: &str) {
    if !label.starts_with("tab-") {
        return;
    }
    let path_ok = if path_session_ok(path) {
        path.to_string()
    } else {
        "/".into()
    };
    {
        let mut s = stato();
        let t = title.trim();
        let titolo = if t.is_empty() || t == "Vinili" {
            path_label(&path_ok)
        } else {
            t.chars().take(40).collect()
        };
        s.titoli.insert(label.to_string(), titolo);
        s.paths.insert(label.to_string(), path_ok);
    }
    refresh_chrome(app);
    salva_sessione(app);
}

fn path_label(path: &str) -> String {
    let p = path.trim_matches('/');
    if p.is_empty() {
        return "Home".into();
    }
    let last = p.split('/').next().unwrap_or(p);
    match last {
        "play" => "Minecraft".into(),
        "store" => "Negozio".into(),
        "pacchetti" => "Pacchetti".into(),
        "key" => "Key".into(),
        "spawner" => "Spawner".into(),
        "giftcard" => "Giftcard".into(),
        "appelli" => "Appelli".into(),
        "sanzioni" => "Sanzioni".into(),
        _ => {
            let mut cs = last.chars();
            match cs.next() {
                Some(c) => format!("{}{}", c.to_uppercase(), cs.as_str())
                    .chars()
                    .take(24)
                    .collect(),
                None => "Vinili".into(),
            }
        }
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

/// Apre la pagina impostazioni del sito nell'app (stesso flusso delle altre pagine).
pub fn apri_impostazioni(app: &AppHandle) {
    /* se c'è già una scheda lì, la attiva; altrimenti naviga quella corrente */
    let esistente = {
        let s = stato();
        s.ids
            .iter()
            .find(|id| {
                s.paths
                    .get(*id)
                    .is_some_and(|p| p.starts_with("/impostazioni-app"))
            })
            .cloned()
    };
    if let Some(id) = esistente {
        attiva(app, &id);
        return;
    }
    naviga_attiva(app, "/impostazioni-app/");
}

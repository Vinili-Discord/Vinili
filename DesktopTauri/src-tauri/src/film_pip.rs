//! PiP film: angolo, sempre sopra, senza barra — HWND vero per Discord → Applicazioni.
//! Angoli SQUADRATI (Win11 altrimenti arrotonda e Discord li cattura).
//! PiP “normale”: ~400×225. Grande: ~48% monitor, sempre dentro l’area utile.

use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

use tauri::{AppHandle, LogicalSize, Manager, PhysicalPosition, Size, WebviewUrl, WebviewWindowBuilder};

pub const ETICHETTA: &str = "film-pip";

const LARGHEZZA: f64 = 400.0;
const ALTEZZA: f64 = 225.0;
const MIN_W: f64 = 280.0;
const MIN_H: f64 = 158.0;
const MAX_W: f64 = 1280.0;
const MAX_H: f64 = 720.0;
const PICCOLO_MAX_W: f64 = 640.0;
const PICCOLO_MAX_H: f64 = 360.0;
const MARGINE: i32 = 16;

static GRANDE: AtomicBool = AtomicBool::new(false);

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

/** Piccolo (~400×225) o grande (~48% monitor, max 1280×720). */
fn misura_pip(w: &tauri::WebviewWindow, grande: bool) -> (f64, f64) {
    if let Ok(Some(m)) = w.current_monitor() {
        let scale = m.scale_factor().max(1.0);
        let wa = m.work_area();
        let screen_w = wa.size.width as f64 / scale;
        let screen_h = wa.size.height as f64 / scale;
        if grande {
            let width = (screen_w * 0.48).clamp(560.0, MAX_W.min(screen_w - 48.0));
            let height = (width * 9.0 / 16.0).clamp(315.0, MAX_H.min(screen_h - 64.0));
            return (width, height);
        }
        let width = LARGHEZZA.min(screen_w * 0.28).clamp(MIN_W, PICCOLO_MAX_W);
        let height = (width * 9.0 / 16.0).clamp(MIN_H, PICCOLO_MAX_H);
        return (width, height);
    }
    if grande {
        (960.0, 540.0)
    } else {
        (LARGHEZZA, ALTEZZA)
    }
}

/** Ancora basso-destra usando la misura logica appena impostata (outer_size è spesso stale). */
fn metti_angolo_misura(w: &tauri::WebviewWindow, lw: f64, lh: f64) {
    if let Ok(Some(m)) = w.current_monitor() {
        let scale = m.scale_factor().max(1.0);
        let wa = m.work_area();
        let pw = (lw * scale).round() as i32;
        let ph = (lh * scale).round() as i32;
        let x = wa.position.x + wa.size.width as i32 - pw - MARGINE;
        let y = wa.position.y + wa.size.height as i32 - ph - MARGINE;
        let _ = w.set_position(PhysicalPosition::new(x.max(wa.position.x), y.max(wa.position.y)));
    }
}

/** Tiene la finestra interamente nell’area utile (niente taglio / niente “volante”). */
fn clamp_in_work(w: &tauri::WebviewWindow) {
    let Ok(Some(m)) = w.current_monitor() else {
        return;
    };
    let wa = m.work_area();
    let Ok(pos) = w.outer_position() else {
        return;
    };
    let Ok(sz) = w.outer_size() else {
        return;
    };
    let max_x = wa.position.x + wa.size.width as i32 - sz.width as i32 - MARGINE;
    let max_y = wa.position.y + wa.size.height as i32 - sz.height as i32 - MARGINE;
    let x = pos.x.clamp(wa.position.x + MARGINE, max_x.max(wa.position.x + MARGINE));
    let y = pos.y.clamp(wa.position.y + MARGINE, max_y.max(wa.position.y + MARGINE));
    if x != pos.x || y != pos.y {
        let _ = w.set_position(PhysicalPosition::new(x, y));
    }
}

/** Stili PiP (sempre sopra, no barra). Non tocca size/posizione. */
fn forza_stili(w: &tauri::WebviewWindow) {
    let _ = w.set_min_size(Some(Size::Logical(LogicalSize::new(MIN_W, MIN_H))));
    let _ = w.set_max_size(Some(Size::Logical(LogicalSize::new(MAX_W, MAX_H))));
    let _ = w.set_decorations(false);
    let _ = w.set_shadow(false);
    let _ = w.set_always_on_top(true);
    #[cfg(windows)]
    stilizza_per_discord(w);
}

fn forza_pip(w: &tauri::WebviewWindow, posiziona: bool) {
    if posiziona {
        GRANDE.store(false, Ordering::Relaxed);
        let (lw, lh) = misura_pip(w, false);
        let _ = w.set_size(Size::Logical(LogicalSize::new(lw, lh)));
        metti_angolo_misura(w, lw, lh);
    }
    forza_stili(w);
}

/** Imposta misura + ripiazza in basso a destra (sempre dentro lo schermo). */
pub fn imposta_misura(app: &AppHandle, grande: bool) -> bool {
    let Some(w) = app.get_webview_window(ETICHETTA) else {
        return false;
    };
    GRANDE.store(grande, Ordering::Relaxed);
    let (lw, lh) = misura_pip(&w, grande);
    let _ = w.set_size(Size::Logical(LogicalSize::new(lw, lh)));
    metti_angolo_misura(&w, lw, lh);
    /* Secondo colpo size+pos dopo layout Win (senza stilizza → niente flash al piccolo). */
    let w2 = w.clone();
    let g = grande;
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_millis(40));
        let (lw2, lh2) = misura_pip(&w2, g);
        let _ = w2.set_size(Size::Logical(LogicalSize::new(lw2, lh2)));
        metti_angolo_misura(&w2, lw2, lh2);
        clamp_in_work(&w2);
    });
    let _ = w.set_focus();
    true
}

pub fn alterna_misura(app: &AppHandle) -> bool {
    let next = !GRANDE.load(Ordering::Relaxed);
    if !imposta_misura(app, next) {
        return GRANDE.load(Ordering::Relaxed);
    }
    next
}

pub fn e_grande() -> bool {
    GRANDE.load(Ordering::Relaxed)
}

#[cfg(windows)]
fn stilizza_per_discord(w: &tauri::WebviewWindow) {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::Graphics::Dwm::{
        DwmSetWindowAttribute, DWMWA_BORDER_COLOR, DWMWA_COLOR_NONE, DWMWA_WINDOW_CORNER_PREFERENCE,
        DWMWCP_DONOTROUND,
    };
    use windows::Win32::UI::WindowsAndMessaging::{
        GetWindowLongPtrW, SetWindowLongPtrW, SetWindowPos, GWL_EXSTYLE, GWL_STYLE, SWP_FRAMECHANGED,
        SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE, SWP_NOZORDER, WS_CAPTION, WS_POPUP, WS_SYSMENU,
        WS_THICKFRAME, WS_VISIBLE, WS_EX_APPWINDOW, WS_EX_LAYERED, WS_EX_TOOLWINDOW, WS_EX_TOPMOST,
    };

    let Ok(hwnd_raw) = w.hwnd() else {
        return;
    };
    let hwnd = HWND(hwnd_raw.0 as *mut _);

    unsafe {
        let mut style = GetWindowLongPtrW(hwnd, GWL_STYLE) as u32;
        style &= !(WS_CAPTION.0 | WS_SYSMENU.0);
        style |= WS_POPUP.0 | WS_VISIBLE.0;
        style &= !WS_THICKFRAME.0;
        SetWindowLongPtrW(hwnd, GWL_STYLE, style as isize);

        let mut ex = GetWindowLongPtrW(hwnd, GWL_EXSTYLE) as u32;
        ex |= WS_EX_APPWINDOW.0 | WS_EX_TOPMOST.0;
        ex &= !(WS_EX_TOOLWINDOW.0 | WS_EX_LAYERED.0);
        SetWindowLongPtrW(hwnd, GWL_EXSTYLE, ex as isize);

        let corner = DWMWCP_DONOTROUND;
        let _ = DwmSetWindowAttribute(
            hwnd,
            DWMWA_WINDOW_CORNER_PREFERENCE,
            &corner as *const _ as *const _,
            std::mem::size_of_val(&corner) as u32,
        );
        let no_border = DWMWA_COLOR_NONE;
        let _ = DwmSetWindowAttribute(
            hwnd,
            DWMWA_BORDER_COLOR,
            &no_border as *const _ as *const _,
            std::mem::size_of_val(&no_border) as u32,
        );

        let _ = SetWindowPos(
            hwnd,
            None,
            0,
            0,
            0,
            0,
            SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_FRAMECHANGED,
        );
    }
}

/// Apre / aggiorna il PiP. Se già aperto: Niente reload (lentissimo) — solo show + misura.
pub fn apri(app: &AppHandle, url: String) -> bool {
    let Some(parsed) = url_ok(&url) else {
        return false;
    };
    if let Some(w) = app.get_webview_window(ETICHETTA) {
        /* Reload completo = 2–5s di Next. Tiene la pagina e risynca il playhead. */
        let _ = w.eval(
            "try{window.dispatchEvent(new CustomEvent('vc-film-pip-resync'))}catch(e){}",
        );
        forza_pip(&w, true);
        let _ = w.show();
        let _ = w.set_focus();
        let _ = parsed; /* URL già validato; pagina ?filmPip=1 già caricata */
        return true;
    }
    let app = app.clone();
    std::thread::spawn(move || {
        let _ = crea(&app, parsed);
    });
    true
}

fn crea(app: &AppHandle, parsed: url::Url) -> bool {
    let b = WebviewWindowBuilder::new(app, ETICHETTA, WebviewUrl::External(parsed));
    #[cfg(windows)]
    let b = b.additional_browser_args(crate::ARGOMENTI_WEBVIEW);
    let b = b.initialization_script(crate::BRIDGE_JS);
    let Ok(w) = b
        .title("Immagine nell'immagine")
        .inner_size(LARGHEZZA, ALTEZZA)
        .min_inner_size(MIN_W, MIN_H)
        .max_inner_size(MAX_W, MAX_H)
        .resizable(true)
        .decorations(false)
        .shadow(false)
        .always_on_top(true)
        .skip_taskbar(false)
        .background_color(tauri::window::Color(0x00, 0x00, 0x00, 0xff))
        .visible(true)
        .build()
    else {
        eprintln!("[film-pip] WebviewWindowBuilder fallito");
        return false;
    };
    forza_pip(&w, true);
    let _ = w.set_focus();
    let w2 = w.clone();
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_millis(60));
        forza_stili(&w2);
        clamp_in_work(&w2);
    });
    true
}

pub fn chiudi(app: &AppHandle) {
    GRANDE.store(false, Ordering::Relaxed);
    if let Some(w) = app.get_webview_window(ETICHETTA) {
        let _ = w.close();
    }
}

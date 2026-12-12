//! PiP film: sembra un PiP (niente barra titolo, sempre sopra, angolo), ma è un HWND vero
//! così Discord → Applicazioni lo prende con qualità decente (854×480).

use std::sync::mpsc;
use std::time::Duration;

use tauri::{AppHandle, LogicalSize, Manager, PhysicalPosition, Size, WebviewUrl, WebviewWindowBuilder};

pub const ETICHETTA: &str = "film-pip";

/** Abbastanza pixel per Discord; abbastanza piccolo da sembrare PiP. */
const LARGHEZZA: f64 = 854.0;
const ALTEZZA: f64 = 480.0;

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

fn metti_angolo(w: &tauri::WebviewWindow) {
    if let Ok(Some(m)) = w.current_monitor() {
        let wa = m.work_area();
        if let Ok(sz) = w.outer_size() {
            let x = wa.position.x + wa.size.width as i32 - sz.width as i32 - 16;
            let y = wa.position.y + wa.size.height as i32 - sz.height as i32 - 16;
            let _ = w.set_position(PhysicalPosition::new(x, y));
        }
    }
}

fn forza_pip(w: &tauri::WebviewWindow) {
    let _ = w.set_size(Size::Logical(LogicalSize::new(LARGHEZZA, ALTEZZA)));
    let _ = w.set_min_size(Some(Size::Logical(LogicalSize::new(480.0, 270.0))));
    let _ = w.set_max_size(Some(Size::Logical(LogicalSize::new(1280.0, 720.0))));
    let _ = w.set_decorations(false);
    let _ = w.set_shadow(true);
    let _ = w.set_always_on_top(true);
    metti_angolo(w);
    #[cfg(windows)]
    stilizza_come_pip_windows(w);
}

/// Bordo ridimensionabile senza caption: Discord la vede come app, l’utente come PiP.
#[cfg(windows)]
fn stilizza_come_pip_windows(w: &tauri::WebviewWindow) {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::UI::WindowsAndMessaging::{
        GetWindowLongPtrW, SetWindowLongPtrW, SetWindowPos, GWL_EXSTYLE, GWL_STYLE, SWP_FRAMECHANGED,
        SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE, SWP_NOZORDER, WS_CAPTION, WS_POPUP, WS_SYSMENU,
        WS_THICKFRAME, WS_VISIBLE, WS_EX_APPWINDOW, WS_EX_TOOLWINDOW, WS_EX_TOPMOST,
    };

    let Ok(hwnd_raw) = w.hwnd() else {
        return;
    };
    let hwnd = HWND(hwnd_raw.0 as *mut _);

    unsafe {
        let mut style = GetWindowLongPtrW(hwnd, GWL_STYLE) as u32;
        style &= !(WS_CAPTION.0 | WS_SYSMENU.0);
        style |= WS_POPUP.0 | WS_THICKFRAME.0 | WS_VISIBLE.0;
        SetWindowLongPtrW(hwnd, GWL_STYLE, style as isize);

        let mut ex = GetWindowLongPtrW(hwnd, GWL_EXSTYLE) as u32;
        /* APPWINDOW: elenco Applicazioni Discord; niente TOOLWINDOW (scompare dalla cattura). */
        ex |= WS_EX_APPWINDOW.0 | WS_EX_TOPMOST.0;
        ex &= !WS_EX_TOOLWINDOW.0;
        SetWindowLongPtrW(hwnd, GWL_EXSTYLE, ex as isize);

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

/// Apre / aggiorna il PiP. `false` se URL non valido o la finestra non si crea.
pub fn apri(app: &AppHandle, url: String) -> bool {
    let Some(parsed) = url_ok(&url) else {
        return false;
    };
    if let Some(w) = app.get_webview_window(ETICHETTA) {
        let href = parsed.to_string();
        let _ = w.eval(&format!(
            "try{{window.location.replace({})}}catch(e){{}}",
            serde_json::to_string(&href).unwrap_or_else(|_| "\"\"".into())
        ));
        forza_pip(&w);
        let _ = w.show();
        let _ = w.set_focus();
        return true;
    }
    /* Come lettore/menu: su Windows crea fuori dal thread del click, altrimenti si pianta.
       Stessi ARGOMENTI_WEBVIEW: se diversi WebView2 NON apre la seconda finestra. */
    let app = app.clone();
    let (tx, rx) = mpsc::channel();
    std::thread::spawn(move || {
        let ok = crea(&app, parsed);
        let _ = tx.send(ok);
    });
    rx.recv_timeout(Duration::from_secs(12)).unwrap_or(false)
}

fn crea(app: &AppHandle, parsed: url::Url) -> bool {
    let b = WebviewWindowBuilder::new(app, ETICHETTA, WebviewUrl::External(parsed));
    #[cfg(windows)]
    let b = b.additional_browser_args(crate::ARGOMENTI_WEBVIEW);
    let Ok(w) = b
        .title("Immagine nell'immagine")
        .inner_size(LARGHEZZA, ALTEZZA)
        .min_inner_size(480.0, 270.0)
        .max_inner_size(1280.0, 720.0)
        .resizable(true)
        .decorations(false)
        .shadow(true)
        .always_on_top(true)
        .skip_taskbar(false)
        .background_color(tauri::window::Color(0x00, 0x00, 0x00, 0xff))
        .visible(false)
        .build()
    else {
        eprintln!("[film-pip] WebviewWindowBuilder fallito");
        return false;
    };
    forza_pip(&w);
    let _ = w.show();
    let _ = w.set_focus();
    let w2 = w.clone();
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_millis(120));
        forza_pip(&w2);
    });
    true
}

pub fn chiudi(app: &AppHandle) {
    if let Some(w) = app.get_webview_window(ETICHETTA) {
        let _ = w.close();
    }
}

//! Barra delle applicazioni di Windows:
//! - numero delle notifiche non lette sull'icona (1…9, poi «9+»);
//! - tasti sotto l'anteprima della finestra: Notifiche, Play/Pausa, Mini lettore;
//! - menu col tasto destro sull'icona (jump list): le pagine aperte a tutti più usate, anche ad app chiusa.

use tauri::image::Image;
use tauri::AppHandle;

/// Cifre 3x5 (righe dall'alto, 3 bit per riga) per il numero sull'icona.
const CIFRE: [[u8; 5]; 11] = [
    [0b111, 0b101, 0b101, 0b101, 0b111], // 0
    [0b010, 0b110, 0b010, 0b010, 0b111], // 1
    [0b111, 0b001, 0b111, 0b100, 0b111], // 2
    [0b111, 0b001, 0b111, 0b001, 0b111], // 3
    [0b101, 0b101, 0b111, 0b001, 0b001], // 4
    [0b111, 0b100, 0b111, 0b001, 0b111], // 5
    [0b111, 0b100, 0b111, 0b101, 0b111], // 6
    [0b111, 0b001, 0b010, 0b010, 0b010], // 7
    [0b111, 0b101, 0b111, 0b101, 0b111], // 8
    [0b111, 0b101, 0b111, 0b001, 0b111], // 9
    [0b000, 0b010, 0b111, 0b010, 0b000], // +
];

/// Pallino fucsia (colore del sito) col numero delle non lette (32x32), per l'icona nella barra delle applicazioni.
pub fn icona_numero(n: u32) -> Image<'static> {
    let size = 32usize;
    let mut rgba = vec![0u8; size * size * 4];
    let c = (size as f32 - 1.0) / 2.0;
    for y in 0..size {
        for x in 0..size {
            let d = ((x as f32 - c).powi(2) + (y as f32 - c).powi(2)).sqrt();
            if d <= 15.5 {
                let a = if d > 14.5 {
                    ((15.5 - d) * 255.0) as u8
                } else {
                    255
                };
                let i = (y * size + x) * 4;
                rgba[i] = 0xe2;
                rgba[i + 1] = 0x55;
                rgba[i + 2] = 0xff;
                rgba[i + 3] = a;
            }
        }
    }
    let testo: Vec<usize> = if n > 9 { vec![9, 10] } else { vec![n as usize] };
    /* una cifra grande (scala 4), due più piccole (scala 3) */
    let scala = if testo.len() == 1 { 4 } else { 3 };
    let larg = testo.len() * 3 * scala + (testo.len() - 1) * scala;
    let alt = 5 * scala;
    let x0 = (size - larg) / 2;
    let y0 = (size - alt) / 2;
    for (k, &cifra) in testo.iter().enumerate() {
        let bx = x0 + k * 4 * scala;
        for (r, riga) in CIFRE[cifra].iter().enumerate() {
            for col in 0..3 {
                if riga & (0b100 >> col) == 0 {
                    continue;
                }
                for dy in 0..scala {
                    for dx in 0..scala {
                        let px = bx + col * scala + dx;
                        let py = y0 + r * scala + dy;
                        let i = (py * size + px) * 4;
                        rgba[i] = 0xff;
                        rgba[i + 1] = 0xff;
                        rgba[i + 2] = 0xff;
                        rgba[i + 3] = 0xff;
                    }
                }
            }
        }
    }
    Image::new_owned(rgba, size as u32, size as u32)
}

/// Mette tasti sotto l'anteprima e menu col tasto destro. Va chiamata sul thread principale.
pub fn installa(app: &AppHandle) {
    #[cfg(windows)]
    win::installa(app);
    #[cfg(not(windows))]
    let _ = app;
}

/// Aggiorna il tasto Play/Pausa sotto l'anteprima. Va chiamata sul thread principale.
pub fn segna_musica(in_play: bool) {
    #[cfg(windows)]
    win::segna_musica(in_play);
    #[cfg(not(windows))]
    let _ = in_play;
}

#[cfg(windows)]
mod win {
    use std::cell::RefCell;
    use std::sync::atomic::{AtomicU32, Ordering};
    use std::sync::OnceLock;

    use tauri::{AppHandle, Manager};
    use windows::core::{Interface, HSTRING, PCWSTR};
    use windows::Win32::Foundation::{HWND, LPARAM, LRESULT, WPARAM};
    use windows::Win32::Graphics::Gdi::{CreateBitmap, DeleteObject, HGDIOBJ};
    use windows::Win32::Storage::EnhancedStorage::PKEY_Title;
    use windows::Win32::System::Com::StructuredStorage::PROPVARIANT;
    use windows::Win32::System::Com::{CoCreateInstance, CLSCTX_INPROC_SERVER};
    use windows::Win32::UI::Shell::Common::{IObjectArray, IObjectCollection};
    use windows::Win32::UI::Shell::PropertiesSystem::IPropertyStore;
    use windows::Win32::UI::Shell::{
        DefSubclassProc, DestinationList, EnumerableObjectCollection, ICustomDestinationList,
        IShellLinkW, ITaskbarList3, SetWindowSubclass, ShellLink, TaskbarList, THBF_ENABLED,
        THBN_CLICKED, THB_FLAGS, THB_ICON, THB_TOOLTIP, THUMBBUTTON,
    };
    use windows::Win32::UI::WindowsAndMessaging::{
        CreateIconIndirect, RegisterWindowMessageW, HICON, ICONINFO, WM_COMMAND,
    };

    static APP: OnceLock<AppHandle> = OnceLock::new();
    static MSG_CREATO: AtomicU32 = AtomicU32::new(0);

    const T_NOTIFICHE: u32 = 1;
    const T_MUSICA: u32 = 2;
    const T_LETTORE: u32 = 3;

    struct Barra {
        lista: ITaskbarList3,
        hwnd: HWND,
        aggiunti: bool,
        in_play: bool,
        ic_notifiche: HICON,
        ic_play: HICON,
        ic_pausa: HICON,
        ic_lettore: HICON,
    }

    thread_local! {
        static BARRA: RefCell<Option<Barra>> = const { RefCell::new(None) };
    }

    /// Disegna un'icona bianca 32x32 da una funzione «quanto è coperto questo punto» (con 4x4 campioni per pixel).
    fn icona(f: impl Fn(f32, f32) -> bool) -> HICON {
        let n = 32usize;
        let mut bgra = vec![0u8; n * n * 4];
        for y in 0..n {
            for x in 0..n {
                let mut cop = 0u32;
                for sy in 0..4 {
                    for sx in 0..4 {
                        if f(
                            x as f32 + (sx as f32 + 0.5) / 4.0,
                            y as f32 + (sy as f32 + 0.5) / 4.0,
                        ) {
                            cop += 1;
                        }
                    }
                }
                let a = (cop * 255 / 16) as u8;
                let i = (y * n + x) * 4;
                /* bianco con trasparenza */
                bgra[i] = 0xff;
                bgra[i + 1] = 0xff;
                bgra[i + 2] = 0xff;
                bgra[i + 3] = a;
            }
        }
        unsafe {
            let colore = CreateBitmap(n as i32, n as i32, 1, 32, Some(bgra.as_ptr() as *const _));
            let maschera_dati = vec![0u8; n * n / 8];
            let maschera = CreateBitmap(
                n as i32,
                n as i32,
                1,
                1,
                Some(maschera_dati.as_ptr() as *const _),
            );
            let info = ICONINFO {
                fIcon: true.into(),
                xHotspot: 0,
                yHotspot: 0,
                hbmMask: maschera,
                hbmColor: colore,
            };
            let ic = CreateIconIndirect(&info).unwrap_or_default();
            let _ = DeleteObject(HGDIOBJ(colore.0));
            let _ = DeleteObject(HGDIOBJ(maschera.0));
            ic
        }
    }

    fn icone() -> (HICON, HICON, HICON, HICON) {
        /* Notifiche: campanella */
        let notifiche = icona(|x, y| {
            /* cupola e corpo che si allarga verso il basso */
            let cupola = ((x - 16.0).powi(2) + (y - 13.0).powi(2)).sqrt() <= 7.5 && y <= 13.0;
            let mezza = 7.5 + (y - 13.0).max(0.0) / 8.0 * 3.0;
            let corpo = (13.0..21.0).contains(&y) && (x - 16.0).abs() <= mezza;
            let bordo = (21.0..23.0).contains(&y) && (x - 16.0).abs() <= 11.0;
            let batacchio = ((x - 16.0).powi(2) + (y - 25.0).powi(2)).sqrt() <= 2.6 && y >= 23.5;
            let gancio = ((x - 16.0).powi(2) + (y - 5.0).powi(2)).sqrt() <= 1.6;
            cupola || corpo || bordo || batacchio || gancio
        });
        /* Play: triangolo */
        let play = icona(|x, y| {
            if !(10.0..25.0).contains(&x) {
                return false;
            }
            let meta = (x - 10.0) / 15.0 * 9.0;
            (y - 16.0).abs() <= 9.0 - meta
        });
        /* Pausa: due barre */
        let pausa = icona(|x, y| {
            (8.0..25.0).contains(&y) && ((9.0..14.0).contains(&x) || (18.0..23.0).contains(&x))
        });
        /* Mini lettore: finestra grande con la finestrella piena in basso a destra */
        let lettore = icona(|x, y| {
            let fuori = (4.0..28.0).contains(&x) && (6.0..26.0).contains(&y);
            let vuoto = (6.0..26.0).contains(&x) && (8.0..24.0).contains(&y);
            let piccola = (15.0..24.5).contains(&x) && (15.0..21.5).contains(&y);
            (fuori && !vuoto) || piccola
        });
        (notifiche, play, pausa, lettore)
    }

    fn tasto(id: u32, ic: HICON, tip: &str) -> THUMBBUTTON {
        let mut b = THUMBBUTTON {
            dwMask: THB_ICON | THB_TOOLTIP | THB_FLAGS,
            iId: id,
            hIcon: ic,
            dwFlags: THBF_ENABLED,
            ..Default::default()
        };
        for (i, c) in tip.encode_utf16().take(259).enumerate() {
            b.szTip[i] = c;
        }
        b
    }

    fn tasti(b: &Barra) -> [THUMBBUTTON; 3] {
        [
            tasto(T_NOTIFICHE, b.ic_notifiche, "Notifiche"),
            if b.in_play {
                tasto(T_MUSICA, b.ic_pausa, "Pausa")
            } else {
                tasto(T_MUSICA, b.ic_play, "Play")
            },
            tasto(T_LETTORE, b.ic_lettore, "Mini lettore"),
        ]
    }

    fn aggiungi_tasti() {
        BARRA.with(|c| {
            if let Some(b) = c.borrow_mut().as_mut() {
                let t = tasti(b);
                unsafe {
                    if b.aggiunti {
                        let _ = b.lista.ThumbBarUpdateButtons(b.hwnd, &t);
                    } else if b.lista.ThumbBarAddButtons(b.hwnd, &t).is_ok() {
                        b.aggiunti = true;
                    }
                }
            }
        });
    }

    pub fn segna_musica(in_play: bool) {
        let cambia = BARRA.with(|c| {
            if let Some(b) = c.borrow_mut().as_mut() {
                if b.in_play != in_play {
                    b.in_play = in_play;
                    return true;
                }
            }
            false
        });
        if cambia {
            aggiungi_tasti();
        }
    }

    unsafe extern "system" fn sotto(
        hwnd: HWND,
        msg: u32,
        wp: WPARAM,
        lp: LPARAM,
        _id: usize,
        _dati: usize,
    ) -> LRESULT {
        if msg == WM_COMMAND && ((wp.0 >> 16) & 0xffff) as u32 == THBN_CLICKED {
            let quale = (wp.0 & 0xffff) as u32;
            if let Some(app) = APP.get() {
                let a = app.clone();
                /* fuori dal giro dei messaggi della finestra */
                let _ = app.run_on_main_thread(move || match quale {
                    T_NOTIFICHE => crate::apri_pagina(&a, "/notifications/"),
                    T_MUSICA => crate::musica_play_pausa(&a),
                    T_LETTORE => crate::lettore::apri(&a),
                    _ => {}
                });
            }
            return LRESULT(0);
        }
        let creato = MSG_CREATO.load(Ordering::Relaxed);
        if creato != 0 && msg == creato {
            /* Windows ha (ri)creato il pulsante nella barra: si rimettono i tasti */
            BARRA.with(|c| {
                if let Some(b) = c.borrow_mut().as_mut() {
                    b.aggiunti = false;
                }
            });
            aggiungi_tasti();
        }
        unsafe { DefSubclassProc(hwnd, msg, wp, lp) }
    }

    fn jump_list() -> windows::core::Result<()> {
        let exe_path = std::env::current_exe().map_err(|_| windows::core::Error::empty())?;
        let exe = HSTRING::from(exe_path.as_os_str());
        /* le icone delle voci stanno accanto all'eseguibile (installabile e Store), nella cartella icone-barra */
        let cartella_icone = exe_path.parent().map(|d| d.join("icone-barra"));
        /* solo pagine aperte a tutti: il menu si vede anche senza accesso e ad app chiusa */
        let voci: [(&str, &str, &str); 6] = [
            ("Home", "viniliecaffe://home/", "home.ico"),
            ("Nuova scheda", "viniliecaffe://azione/nuova", "nuova.ico"),
            ("Giochi del giorno", "viniliecaffe://quiz/", "giochi.ico"),
            ("Classifiche", "viniliecaffe://classifiche/", "classifiche.ico"),
            ("Il mio profilo", "viniliecaffe://profilo/", "profilo.ico"),
            ("Notifiche", "viniliecaffe://notifications/", "notifiche.ico"),
        ];
        unsafe {
            let lista: ICustomDestinationList =
                CoCreateInstance(&DestinationList, None, CLSCTX_INPROC_SERVER)?;
            let mut min = 0u32;
            let _tolti: IObjectArray = lista.BeginList(&mut min)?;
            let insieme: IObjectCollection =
                CoCreateInstance(&EnumerableObjectCollection, None, CLSCTX_INPROC_SERVER)?;
            for (titolo, arg, icona) in voci {
                let link: IShellLinkW = CoCreateInstance(&ShellLink, None, CLSCTX_INPROC_SERVER)?;
                link.SetPath(&exe)?;
                link.SetArguments(&HSTRING::from(arg))?;
                /* l'icona della voce (dado, coppa, persona, campanella); se il file manca, quella dell'app */
                match cartella_icone.as_ref().map(|d| d.join(icona)).filter(|f| f.is_file()) {
                    Some(f) => link.SetIconLocation(&HSTRING::from(f.as_os_str()), 0)?,
                    None => link.SetIconLocation(&exe, 0)?,
                }
                link.SetDescription(&HSTRING::from(titolo))?;
                let ps: IPropertyStore = link.cast()?;
                ps.SetValue(&PKEY_Title, &PROPVARIANT::from(titolo))?;
                ps.Commit()?;
                insieme.AddObject(&link)?;
            }
            let arr: IObjectArray = insieme.cast()?;
            lista.AddUserTasks(&arr)?;
            lista.CommitList()?;
        }
        Ok(())
    }

    pub fn installa(app: &AppHandle) {
        let _ = APP.set(app.clone());
        let _ = jump_list();
        let Some(w) = app.get_window(crate::schede::WIN) else {
            return;
        };
        let Ok(h) = w.hwnd() else { return };
        let hwnd = HWND(h.0 as _);
        unsafe {
            MSG_CREATO.store(
                RegisterWindowMessageW(PCWSTR(HSTRING::from("TaskbarButtonCreated").as_ptr())),
                Ordering::Relaxed,
            );
            let Ok(lista) =
                CoCreateInstance::<_, ITaskbarList3>(&TaskbarList, None, CLSCTX_INPROC_SERVER)
            else {
                return;
            };
            if lista.HrInit().is_err() {
                return;
            }
            let (ic_notifiche, ic_play, ic_pausa, ic_lettore) = icone();
            BARRA.with(|c| {
                *c.borrow_mut() = Some(Barra {
                    lista,
                    hwnd,
                    aggiunti: false,
                    in_play: false,
                    ic_notifiche,
                    ic_play,
                    ic_pausa,
                    ic_lettore,
                });
            });
            let _ = SetWindowSubclass(hwnd, Some(sotto), 0x7663, 0);
        }
        /* se il pulsante nella barra esiste già (finestra visibile) i tasti si mettono subito */
        aggiungi_tasti();
    }
}

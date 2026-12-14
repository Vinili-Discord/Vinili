//! «Avvia con Windows»: registro HKCU (installabile) + StartupTask (MSIX/Store).
//! Oltre alla chiave Run serve anche StartupApproved\Run: se Windows (o l’utente) la
//! disattiva da Impostazioni → Avvio, la Run resta ma l’app non parte — e lo switch
//! sembrava «acceso» lo stesso. Non fare mai `.join()` di RequestEnableAsync sul thread UI.

use std::path::PathBuf;

const RUN_SUBKEY: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";
const APPROVED_SUBKEY: &str = r"Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run";
/// Nome voce in Esegui / Avvio (deve coincidere con StartupApproved).
const RUN_VALUE: &str = "Vinili";
/// Nomi storici da migrare/pulire (rebrand e vecchie chiavi).
const RUN_ALIASES: &[&str] = &["ViniliECaffe", "Vinili & Caffè", "Vinili e Caffe"];
/// Abilitato in StartupApproved (come auto-launch / Task Manager).
const APPROVED_ENABLED: [u8; 12] = [0x02, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00];

fn exe_path() -> Option<PathBuf> {
    std::env::current_exe().ok()
}

fn comando_nascosta() -> Option<String> {
    let p = exe_path()?;
    Some(format!("\"{}\" --nascosta", p.display()))
}

#[cfg(windows)]
fn run_names() -> impl Iterator<Item = &'static str> {
    std::iter::once(RUN_VALUE).chain(RUN_ALIASES.iter().copied())
}

#[cfg(windows)]
fn registro_ha_valore(name: &str) -> bool {
    let Ok(hkcu) = winreg::RegKey::predef(winreg::enums::HKEY_CURRENT_USER).open_subkey(RUN_SUBKEY) else {
        return false;
    };
    hkcu.get_value::<String, _>(name).is_ok()
}

/// true se Windows non ha bloccato la voce (mancante = ok; ultimi 8 byte a zero = abilitata).
#[cfg(windows)]
fn approved_ok(name: &str) -> bool {
    let Ok(hkcu) = winreg::RegKey::predef(winreg::enums::HKEY_CURRENT_USER).open_subkey(APPROVED_SUBKEY) else {
        return true;
    };
    let Ok(bytes) = hkcu.get_raw_value(name) else {
        return true;
    };
    let data = bytes.bytes;
    if data.len() < 8 {
        return true;
    }
    data[data.len().saturating_sub(8)..].iter().all(|b| *b == 0)
}

#[cfg(windows)]
fn approved_imposta(name: &str, on: bool) {
    use winreg::{enums::REG_BINARY, RegValue};
    let hkcu = winreg::RegKey::predef(winreg::enums::HKEY_CURRENT_USER);
    let Ok((key, _)) = hkcu.create_subkey(APPROVED_SUBKEY) else {
        return;
    };
    if on {
        let val = RegValue {
            vtype: REG_BINARY,
            bytes: APPROVED_ENABLED.to_vec(),
        };
        let _ = key.set_raw_value(name, &val);
    } else {
        let _ = key.delete_value(name);
    }
}

#[cfg(windows)]
fn pulisci_alias() {
    let hkcu = winreg::RegKey::predef(winreg::enums::HKEY_CURRENT_USER);
    if let Ok(key) = hkcu.open_subkey_with_flags(RUN_SUBKEY, winreg::enums::KEY_ALL_ACCESS) {
        for name in RUN_ALIASES {
            let _ = key.delete_value(name);
        }
    }
    if let Ok(key) = hkcu.open_subkey_with_flags(APPROVED_SUBKEY, winreg::enums::KEY_ALL_ACCESS) {
        for name in RUN_ALIASES {
            let _ = key.delete_value(name);
        }
    }
}

#[cfg(windows)]
fn registro_attivo() -> bool {
    registro_ha_valore(RUN_VALUE) && approved_ok(RUN_VALUE)
}

#[cfg(windows)]
fn registro_imposta(on: bool) -> bool {
    let hkcu = winreg::RegKey::predef(winreg::enums::HKEY_CURRENT_USER);
    let Ok((key, _)) = hkcu.create_subkey(RUN_SUBKEY) else {
        return false;
    };
    if on {
        let Some(cmd) = comando_nascosta() else {
            return false;
        };
        if key.set_value(RUN_VALUE, &cmd).is_err() {
            return false;
        }
        approved_imposta(RUN_VALUE, true);
        pulisci_alias();
        true
    } else {
        let _ = key.delete_value(RUN_VALUE);
        for name in run_names() {
            let _ = key.delete_value(name);
            approved_imposta(name, false);
        }
        true
    }
}

#[cfg(windows)]
fn store_task_attivo() -> bool {
    use windows::ApplicationModel::{StartupTask, StartupTaskState};
    let Ok(op) = StartupTask::GetAsync(&windows::core::HSTRING::from("AvvioViniliCaffe")) else {
        return false;
    };
    let Ok(t) = op.join() else {
        return false;
    };
    matches!(
        t.State(),
        Ok(StartupTaskState::Enabled) | Ok(StartupTaskState::EnabledByPolicy)
    )
}

/// Abilita/disabilita StartupTask. Da chiamare **fuori** dal thread UI (altrimenti il consenso si blocca).
#[cfg(windows)]
fn store_task_cambia(want_on: bool) -> bool {
    use windows::ApplicationModel::{StartupTask, StartupTaskState};
    let Ok(op) = StartupTask::GetAsync(&windows::core::HSTRING::from("AvvioViniliCaffe")) else {
        return false;
    };
    let Ok(t) = op.join() else {
        return false;
    };
    let state = t.State().unwrap_or(StartupTaskState::Disabled);
    if want_on {
        if matches!(state, StartupTaskState::Enabled | StartupTaskState::EnabledByPolicy) {
            return true;
        }
        t.RequestEnableAsync()
            .ok()
            .and_then(|o| o.join().ok())
            .map(|st| matches!(st, StartupTaskState::Enabled | StartupTaskState::EnabledByPolicy))
            .unwrap_or(false)
    } else {
        if matches!(state, StartupTaskState::Enabled) {
            let _ = t.Disable();
        }
        !matches!(
            t.State().unwrap_or(StartupTaskState::Disabled),
            StartupTaskState::Enabled | StartupTaskState::EnabledByPolicy
        )
    }
}

#[cfg(windows)]
fn apri_impostazioni_avvio() {
    let _ = std::process::Command::new("cmd")
        .args(["/C", "start", "", "ms-settings:startupapps"])
        .spawn();
}

/// Dopo un aggiornamento l'eseguibile può cambiare posto (es. da «Vinili & Caffè\vinili-e-caffe.exe» a
/// «Vinili\vinili.exe»): se «Avvia con Windows» era acceso, la chiave Run va riscritta col percorso nuovo,
/// altrimenti al prossimo avvio del PC non parte niente. Riallinea anche StartupApproved e i vecchi nomi.
pub fn ripara_percorso() {
    #[cfg(windows)]
    {
        if crate::store::da_store() {
            return;
        }
        let aveva = run_names().any(registro_ha_valore);
        if !aveva {
            /* alias disabilitati orfani (solo StartupApproved): li togliamo per non confondere Impostazioni */
            pulisci_alias();
            return;
        }
        let Some(cmd) = comando_nascosta() else {
            return;
        };
        let attuale = winreg::RegKey::predef(winreg::enums::HKEY_CURRENT_USER)
            .open_subkey(RUN_SUBKEY)
            .ok()
            .and_then(|k| k.get_value::<String, _>(RUN_VALUE).ok())
            .unwrap_or_default();
        let need_rewrite = attuale != cmd || !registro_ha_valore(RUN_VALUE) || !approved_ok(RUN_VALUE);
        if need_rewrite {
            let _ = registro_imposta(true);
        } else {
            pulisci_alias();
        }
    }
}

/// true se l'app riparte con Windows (task Store oppure chiave Run non bloccata).
pub fn attivo() -> bool {
    #[cfg(windows)]
    {
        if crate::store::da_store() && store_task_attivo() {
            return true;
        }
        registro_attivo()
    }
    #[cfg(not(windows))]
    {
        false
    }
}

/// Inverte lo stato. Su Store prova il StartupTask in questo thread (non UI), poi il registro.
/// Se si voleva accendere e resta spento, apre Impostazioni → App → Avvio.
pub fn cambia() -> bool {
    #[cfg(windows)]
    {
        let want_on = !attivo();
        if crate::store::da_store() {
            let _ = store_task_cambia(want_on);
        }
        let _ = registro_imposta(want_on);
        let on = attivo();
        if want_on && !on {
            apri_impostazioni_avvio();
        }
        on
    }
    #[cfg(not(windows))]
    {
        false
    }
}

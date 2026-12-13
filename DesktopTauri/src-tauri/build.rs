fn main() {
    // i comandi dell'app diventano permessi (allow-set-unread, allow-notify, allow-open-external)
    // da concedere al sito in capabilities/default.json
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(
        tauri_build::AppManifest::new().commands(&[
            "set_unread",
            "notify",
            "open_external",
            "set_activity",
            "media_state",
            "media_stato",
            "media_toggle",
            "apri_app",
            "apri_lettore",
            "lettore_chiudi",
            "apri_film_pip",
            "film_pip_chiudi",
            "film_pip_trascina",
            "film_pip_alterna_misura",
            "film_pip_imposta_misura",
            "film_pip_e_grande",
            "film_pip_aperto",
            "media_volume",
            "media_mute",
            "media_seek",
            "apri_discord",
            "salva_media",
            "salva_bytes",
            "crash_precedente",
            "schermo_intero",
            "stato_aggiornamento",
            "apri_store",
            "menu_stato",
            "menu_azione",
            "menu_misura",
            "menu_chiudi",
            "finestra",
            "finestra_stato",
        ]),
    ))
    .expect("build di Tauri");
}

//! Rich Presence su Discord: sul profilo compare cosa stai guardando nell'app
//! («Su Vinili — Rewind») o, se la musica suona, «Sta ascoltando» con copertina, artista
//! e barra di avanzamento. Le pagine private (staff, ticket, dashboard…) non si vedono.
//! Gira su un thread suo; se Discord è chiuso riprova più tardi.

use std::sync::mpsc::{channel, Receiver, Sender};
use std::sync::Mutex;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use discord_rich_presence::{activity, DiscordIpc, DiscordIpcClient};

/// Applicazione Discord di Vinili (la stessa dell'attività PreMiD).
const CLIENT_ID: &str = "1329118940110127204";
const SITE: &str = "https://www.vinili.xyz";
const LOGO: &str = "https://www.vinili.xyz/pwa-icon-512.png?v=20261210vinyls1";
const INVITO: &str = "https://discord.gg/vinili";

/// Pagine che riguardano solo te o lo staff: su Discord compare solo «Sul sito».
const PRIVATE: [&str; 12] = [
    "/staff", "/dashboard", "/tickets", "/confessionale", "/seratafilm", "/appelli",
    "/candidature", "/dati", "/personalizza", "/notifications", "/user", "/vetrina/mod",
];

fn privata(percorso: &str) -> bool {
    PRIVATE.iter().any(|p| percorso == *p || percorso.starts_with(&format!("{p}/")) || percorso.starts_with(&format!("{p}?")))
}

#[derive(Clone)]
struct Brano {
    titolo: String,
    artista: String,
    copertina: String,
    tempi: Option<(i64, i64)>,
}

pub enum Msg {
    Pagina { titolo: String, percorso: String },
    /// musica del sito: brano, se sta suonando, inizio e fine (secondi Unix) per la barra di avanzamento
    Musica {
        titolo: String,
        artista: String,
        copertina: String,
        suona: bool,
        tempi: Option<(i64, i64)>,
    },
    Voce { on: bool, label: String },
    Spegni,
}

pub struct Presenza(pub Mutex<Sender<Msg>>);

/// Dal titolo della pagina («Rewind ǀ Vinili») tiene il pezzo che non è il marchio.
fn nome_pagina(titolo: &str) -> String {
    let parti: Vec<&str> = titolo
        .split(['ǀ', '|', '·'])
        .map(|p| p.trim())
        .filter(|p| !p.is_empty())
        .collect();
    if parti.len() < 2 {
        return "Home".to_string();
    }
    parti
        .into_iter()
        .find(|p| !p.starts_with("Vinili"))
        .map(|p| p.chars().take(100).collect())
        .unwrap_or_else(|| "Home".to_string())
}

pub fn avvia() -> Presenza {
    let (tx, rx) = channel::<Msg>();
    std::thread::spawn(move || ciclo(rx));
    Presenza(Mutex::new(tx))
}

fn ciclo(rx: Receiver<Msg>) {
    let inizio = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0);
    let mut client: Option<DiscordIpcClient> = None;
    let mut ultimo_tentativo: Option<Instant> = None;
    let mut ultima: Option<(String, String)> = None;
    let mut in_ascolto: Option<Brano> = None;
    let mut in_voce: Option<String> = None;
    loop {
        let msg = match rx.recv_timeout(Duration::from_secs(30)) {
            Ok(m) => Some(m),
            Err(std::sync::mpsc::RecvTimeoutError::Timeout) => None,
            Err(_) => return,
        };
        match msg {
            Some(Msg::Spegni) => {
                if let Some(mut c) = client.take() {
                    let _ = c.clear_activity();
                    let _ = c.close();
                }
                ultima = None;
                continue;
            }
            Some(Msg::Pagina { titolo, percorso }) => ultima = Some((titolo, percorso)),
            Some(Msg::Musica { titolo, artista, copertina, suona, tempi }) => {
                in_ascolto = (suona && !titolo.trim().is_empty()).then(|| Brano {
                    titolo: titolo.chars().take(120).collect(),
                    artista: artista.chars().take(120).collect(),
                    /* Discord mostra solo immagini https (niente dati incollati nella pagina) */
                    copertina: if copertina.starts_with("https://") && copertina.len() < 250 { copertina } else { String::new() },
                    tempi,
                });
                if ultima.is_none() {
                    ultima = Some((String::new(), "/".to_string()));
                }
            }
            Some(Msg::Voce { on, label }) => {
                in_voce = if on {
                    let t = label.chars().take(120).collect::<String>();
                    if t.trim().is_empty() {
                        None
                    } else {
                        Some(t)
                    }
                } else {
                    None
                };
            }
            None => {}
        }
        let Some((titolo, percorso)) = ultima.clone() else {
            continue;
        };

        /* connessione a Discord (aperto sul PC); se non c'è si riprova al massimo ogni 30 secondi */
        if client.is_none() {
            if ultimo_tentativo
                .map(|t| t.elapsed() < Duration::from_secs(30))
                .unwrap_or(false)
            {
                continue;
            }
            ultimo_tentativo = Some(Instant::now());
            let mut c = DiscordIpcClient::new(CLIENT_ID);
            if c.connect().is_err() {
                continue;
            }
            client = Some(c);
        }

        let nascosta = privata(&percorso);
        let pagina = if nascosta { "Sul sito".to_string() } else { nome_pagina(&titolo) };
        let link = if nascosta || !percorso.starts_with('/') {
            SITE.to_string()
        } else {
            format!("{SITE}{percorso}")
        };
        let bottoni = vec![
            activity::Button::new(if nascosta { "Apri il sito" } else { "Apri la pagina" }, &link),
            activity::Button::new("Entra nel server", INVITO),
        ];
        let sotto = format!("Vinili · {pagina}");
        /* name forza «Vinili» al posto del nome app sul Portal («Vinili & Caffè») */
        let attivita = match &in_ascolto {
            /* «Sta ascoltando Vinili»: brano, artista, copertina e barra di avanzamento */
            Some(b) => {
                let mut tempi = activity::Timestamps::new();
                if let Some((da, a)) = b.tempi {
                    /* Discord RPC: secondi Unix (non ms) */
                    tempi = tempi.start(da).end(a);
                }
                let artista = if b.artista.trim().is_empty() { "Vinili" } else { b.artista.as_str() };
                activity::Activity::new()
                    .name("Vinili")
                    .activity_type(activity::ActivityType::Listening)
                    .status_display_type(activity::StatusDisplayType::Name)
                    .details(&b.titolo)
                    .state(artista)
                    .timestamps(tempi)
                    .assets(
                        activity::Assets::new()
                            .large_image(if b.copertina.is_empty() { LOGO } else { b.copertina.as_str() })
                            .large_text(&b.titolo)
                            .small_image(LOGO)
                            .small_text(&sotto),
                    )
                    .buttons(bottoni)
            }
            None if in_voce.as_ref().is_some_and(|l| !l.trim().is_empty()) => {
                let etichetta = in_voce.as_ref().unwrap();
                activity::Activity::new()
                    .name("Vinili")
                    .activity_type(activity::ActivityType::Playing)
                    .status_display_type(activity::StatusDisplayType::Name)
                    .details("In vocale")
                    .state(etichetta)
                    .timestamps(activity::Timestamps::new().start(inizio))
                    .assets(
                        activity::Assets::new()
                            .large_image(LOGO)
                            .large_text("Vinili")
                            .small_image(LOGO)
                            .small_text(&sotto),
                    )
                    .buttons(bottoni)
            }
            None => activity::Activity::new()
                .name("Vinili")
                .activity_type(activity::ActivityType::Playing)
                .status_display_type(activity::StatusDisplayType::Name)
                .details("Su Vinili")
                .state(&pagina)
                .timestamps(activity::Timestamps::new().start(inizio))
                .assets(activity::Assets::new().large_image(LOGO).large_text("Vinili"))
                .buttons(bottoni),
        };
        let ok = client
            .as_mut()
            .map(|c| c.set_activity(attivita).is_ok())
            .unwrap_or(false);
        if !ok {
            /* Discord chiuso nel frattempo: si riconnette al prossimo giro */
            client = None;
        }
    }
}

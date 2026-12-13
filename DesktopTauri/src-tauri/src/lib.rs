//! Vinili per computer (Tauri).
//! Il sito vero in una finestra sua (sempre aggiornato) più quello che un sito non può fare:
//! icona vicino all'orologio con menu, notifiche di Windows (clic → pagina giusta, scelta per tipo, suoni),
//! pallino delle non lette, icona che lampeggia alle notifiche nuove, Rich Presence su Discord, scorciatoie globali, avvio automatico,
//! aggiornamenti automatici, link viniliecaffe://, pagina senza connessione; numero delle non lette, tasti musica
//! e menu sulla barra delle applicazioni, mini lettore, «non disturbare»,
//! riapertura sull'ultima pagina, centro attività, modalità serata, download.

mod aggiornamenti;
mod attivita;
mod barra;
mod download;
mod film_pip;
mod lettore;
mod media;
mod menu;
mod notifiche;
mod preferenze;
mod presenza;
mod store;
mod avvio_windows;

use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::sync::Mutex;

use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{
    AppHandle, Manager, UserAttentionType, WebviewUrl,
    WebviewWindow, WebviewWindowBuilder, WindowEvent,
};
use tauri::webview::PageLoadEvent;
use tauri_plugin_autostart::MacosLauncher;
use tauri_plugin_deep_link::DeepLinkExt;
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};
use tauri_plugin_opener::OpenerExt;

use preferenze::{Preferenze, StatoPreferenze, GRUPPI, SCORCIATOIE, SILENZIO};

const SITE: &str = "https://www.vinili.xyz";
const INVITO_DISCORD: &str = "https://discord.gg/vinili";
const TRAY_ID: &str = "vc-tray";

static UNREAD: AtomicU32 = AtomicU32::new(0);
static HIDE_HINT_SHOWN: AtomicBool = AtomicBool::new(false);
/// Dopo «Esci» con il PiP film aperto: il secondo Esci spegne tutto.
static FILM_ESCI_ARMATO: AtomicBool = AtomicBool::new(false);
/// L'icona vicino all'orologio sta già lampeggiando.
static LAMPEGGIA: AtomicBool = AtomicBool::new(false);
/// Ultima pagina del sito aperta (per riaprire l'app da lì).
static ULTIMA: Mutex<String> = Mutex::new(String::new());
/// Modalità serata attiva in questa sessione (argomento o preferenza).
static KIOSK: AtomicBool = AtomicBool::new(false);

/// Script messo in ogni pagina: crea window.vcDesktop (lo usa il sito), manda i link esterni nel browser,
/// dice all'app su che pagina sei (per Discord) e mette in pausa animazioni ed effetti quando l'app è nascosta.
/// Argomenti del motore web (WebView2), uguali per tutte le finestre (se diversi, Windows non apre la seconda).
/// AudioServiceOutOfProcess spento: l'audio esce dal processo principale del motore web e non da uno nascosto,
/// così condividendo la sola finestra dell'app su Discord si sente anche il suono.
/// I primi tre sono quelli che Tauri mette già di suo.
#[cfg(windows)]
pub(crate) const ARGOMENTI_WEBVIEW: &str =
    "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection,AudioServiceOutOfProcess";

/// Barra della finestra (dalla 0.6.1): pulsanti stile macOS a sinistra (rosso chiudi, giallo riduci, verde
/// ingrandisci), al centro solo «Vinili» col disco, trascinabile, doppio clic = ingrandisci. Vive in uno
/// shadow DOM e imposta --vc-titlebar-h (senza padding-top sull'html: altrimenti il sito scende due volte).
/// Su Mac i semafori sono quelli veri del sistema: qui solo lo spazio e il titolo. In serata (kiosk) e a
/// schermo intero HTML non c'è.
const BARRA_JS: &str = r##"
(function () {
  /* iframe (Windows inietta gli init script anche lì): non toccare */
  try { if (window.top && window.top !== window) return; } catch (e) { return; }
  if (window.__vcDesktopKiosk) return;
  var VER = 5;
  var H = 28;
  var LOGO = "https://cdn.vinili.xyz/images/logo-disco.png";
  var LOGO_FALLBACKS = [
    "https://vinili.xyz/images/logo-disco.png",
    "https://www.vinili.xyz/images/logo-disco.png",
    "https://vinili.xyz/logo-disco.png",
    "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="30" fill="#1a0b2e"/><circle cx="32" cy="32" r="22" fill="none" stroke="#e255ff" stroke-width="3"/><circle cx="32" cy="32" r="6" fill="#e255ff"/></svg>')
  ];
  var mac = window.__vcDesktopOs === "macos";
  var core = function () { return window.__TAURI__ && window.__TAURI__.core; };
  var invoke = function (cmd, args) { var c = core(); return c ? c.invoke(cmd, args || {}).catch(function () { return null; }) : Promise.resolve(null); };
  var css = document.getElementById("vc-titlebar-css");
  if (!css) {
    css = document.createElement("style");
    css.id = "vc-titlebar-css";
    (document.head || document.documentElement).appendChild(css);
  }
  var setH = function (h) {
    /* solo variabile: niente padding-top sull'html (prima abbassava due volte il sito) */
    css.textContent = "html{--vc-titlebar-h:" + h + "px!important}";
    try {
      document.documentElement.style.setProperty("--vc-titlebar-h", h + "px");
      document.documentElement.style.paddingTop = "";
    } catch (e) {}
  };
  setH(H);
  if (window.__vcTitlebarVer !== VER) {
    window.__vcTitlebar = false;
    window.__vcTitlebarVer = VER;
    var vecchia = document.getElementById("vc-titlebar");
    if (vecchia) vecchia.remove();
  }
  if (window.__vcTitlebar) {
    if (window.__vcTitlebarRemount) window.__vcTitlebarRemount();
    return;
  }
  window.__vcTitlebar = true;

  /* icone stile macOS: × − + / ripristina */
  var ico = {
    chiudi: '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3.2 3.2l5.6 5.6M8.8 3.2L3.2 8.8"/></svg>',
    riduci: '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 6h7"/></svg>',
    ingrandisci: '<svg viewBox="0 0 12 12" aria-hidden="true"><path class="plus" d="M6 2.6v6.8M2.6 6h6.8"/><path class="back" d="M3.2 7.2V3.2H7.2M8.8 4.8v4H4.8"/></svg>'
  };
  var html =
    '<style>' +
    ':host{all:initial}' +
    '.bar{box-sizing:border-box;height:' + H + 'px;display:flex;align-items:center;gap:10px;padding:0 12px' + (mac ? ' 0 78px' : '') + ';' +
    'background:linear-gradient(180deg,rgba(18,9,34,.92),rgba(11,6,23,.82));backdrop-filter:blur(16px) saturate(1.35);-webkit-backdrop-filter:blur(16px) saturate(1.35);' +
    'border-bottom:1px solid rgba(226,85,255,.12);' +
    'font:600 12px/1 system-ui,"Segoe UI",Roboto,sans-serif;color:rgba(244,236,255,.78);user-select:none;-webkit-user-select:none;position:relative;cursor:default}' +
    '.lights{display:flex;gap:7px;align-items:center;position:relative;z-index:2;padding:4px 2px;margin:-4px 0}' +
    '.l{all:unset;box-sizing:border-box;width:12px;height:12px;border-radius:50%;display:grid;place-items:center;cursor:default;' +
    'position:relative;box-shadow:inset 0 0 0 .5px rgba(0,0,0,.35),inset 0 1px 0 rgba(255,255,255,.22);' +
    'transition:filter .12s ease,transform .12s ease,box-shadow .12s ease}' +
    '.l:before{content:"";position:absolute;inset:-5px;border-radius:50%}' +
    '.chiudi{background:linear-gradient(180deg,#ff746c,#ff5f57)}.riduci{background:linear-gradient(180deg,#ffd04a,#febc2e)}.ingrandisci{background:linear-gradient(180deg,#3ddc56,#28c840)}' +
    '.l svg{width:8px;height:8px;opacity:0;transition:opacity .1s ease;fill:none;stroke-width:1.4;stroke-linecap:round;stroke-linejoin:round;pointer-events:none}' +
    '.chiudi svg{stroke:#4d0000}.riduci svg{stroke:#5c3b00}.ingrandisci svg{stroke:#0b3d12}' +
    '.ingrandisci .back{display:none}.ingrandisci .plus{display:block}' +
    '.bar.max .ingrandisci .plus{display:none}.bar.max .ingrandisci .back{display:block}' +
    '.lights:hover .l svg,.l:hover svg,.l:focus-visible svg{opacity:1}' +
    '.l:hover{filter:brightness(1.08);transform:scale(1.06)}' +
    '.l:active{filter:brightness(.86);transform:scale(.96)}' +
    '.lights:hover .chiudi{box-shadow:inset 0 0 0 .5px rgba(0,0,0,.35),inset 0 1px 0 rgba(255,255,255,.22),0 0 0 1px rgba(255,95,87,.25),0 0 12px rgba(255,95,87,.45)}' +
    '.lights:hover .riduci{box-shadow:inset 0 0 0 .5px rgba(0,0,0,.35),inset 0 1px 0 rgba(255,255,255,.22),0 0 0 1px rgba(254,188,46,.25),0 0 12px rgba(254,188,46,.4)}' +
    '.lights:hover .ingrandisci{box-shadow:inset 0 0 0 .5px rgba(0,0,0,.35),inset 0 1px 0 rgba(255,255,255,.22),0 0 0 1px rgba(40,200,64,.25),0 0 12px rgba(40,200,64,.4)}' +
    '.bar.off .l{background:rgba(255,255,255,.16);box-shadow:inset 0 0 0 .5px rgba(0,0,0,.2)}' +
    '.bar.off .l svg{opacity:0!important}' +
    '.bar.off .lights:hover .chiudi{background:linear-gradient(180deg,#ff746c,#ff5f57)}.bar.off .lights:hover .riduci{background:linear-gradient(180deg,#ffd04a,#febc2e)}.bar.off .lights:hover .ingrandisci{background:linear-gradient(180deg,#3ddc56,#28c840)}' +
    '.bar.off .lights:hover .l svg{opacity:1!important}' +
    '.titolo{position:absolute;left:0;right:0;top:0;bottom:0;display:flex;align-items:center;justify-content:center;gap:6px;pointer-events:none;' +
    'letter-spacing:.03em;transition:opacity .2s}' +
    '.titolo b{font-weight:700;font-size:12px;background:linear-gradient(90deg,#f3c6ff,#e255ff 45%,#5fe6ff);-webkit-background-clip:text;background-clip:text;color:transparent}' +
    '.logo{width:15px;height:15px;object-fit:contain;display:block;flex-shrink:0;opacity:.92;filter:drop-shadow(0 0 6px rgba(226,85,255,.35))}' +
    '.bar.off .titolo{opacity:.5}.bar.off .logo{opacity:.55;filter:none}' +
    '</style>' +
    '<div class="bar" part="bar">' +
    (mac ? '' :
      '<div class="lights">' +
      '<button class="l chiudi" data-a="chiudi" aria-label="Chiudi" title="Chiudi">' + ico.chiudi + '</button>' +
      '<button class="l riduci" data-a="riduci" aria-label="Riduci a icona" title="Riduci a icona">' + ico.riduci + '</button>' +
      '<button class="l ingrandisci" data-a="ingrandisci" aria-label="Ingrandisci" title="Ingrandisci">' + ico.ingrandisci + '</button>' +
      '</div>') +
    '<div class="titolo"><img class="logo" src="' + LOGO + '" alt="" width="15" height="15" decoding="async" data-logo-i="0"/><b>Vinili</b></div>' +
    '</div>';

  var host = null, bar = null;
  var wireLogo = function (root) {
    if (!root) return;
    var img = root.querySelector("img.logo");
    if (!img || img.__vcLogoWired) return;
    img.__vcLogoWired = true;
    img.addEventListener("error", function () {
      var i = Number(img.getAttribute("data-logo-i") || "0");
      if (i >= LOGO_FALLBACKS.length) {
        img.style.display = "none";
        return;
      }
      img.setAttribute("data-logo-i", String(i + 1));
      img.src = LOGO_FALLBACKS[i];
    });
  };
  var mount = function () {
    if (host && host.isConnected) return;
    /* fuori da body: React/Next spesso svuota body e cancellava la barra */
    var radice = document.documentElement;
    if (!radice) return;
    host = document.getElementById("vc-titlebar");
    if (host && host.isConnected) {
      bar = host.shadowRoot && host.shadowRoot.querySelector(".bar");
      refresh();
      return;
    }
    host = document.createElement("div");
    host.id = "vc-titlebar";
    host.setAttribute("data-vc-titlebar", "");
    host.style.cssText = "position:fixed;top:0;left:0;right:0;height:" + H + "px;z-index:2147483646;display:block;pointer-events:auto";
    var root = host.attachShadow({ mode: "open" });
    root.innerHTML = html;
    bar = root.querySelector(".bar");
    wireLogo(root);
    if (bar && !document.hasFocus()) bar.classList.add("off");
    if (bar) bar.addEventListener("mousedown", function (e) {
      if (e.button !== 0) return;
      var btn = e.target && e.target.closest ? e.target.closest("button") : null;
      if (btn) return;
      if (e.detail === 2) { invoke("finestra", { azione: "ingrandisci" }).then(refresh); return; }
      invoke("finestra", { azione: "trascina" });
    });
    root.querySelectorAll("button[data-a]").forEach(function (b) {
      b.addEventListener("mousedown", function (e) { e.stopPropagation(); });
      b.addEventListener("click", function (e) {
        e.preventDefault();
        invoke("finestra", { azione: b.getAttribute("data-a") }).then(function () { setTimeout(refresh, 120); });
      });
    });
    radice.appendChild(host);
    refresh();
  };
  var refresh = function () {
    if (!host) return;
    /* Su Windows borderless is_fullscreen è spesso un falso positivo e faceva
       sparire tutta la barra: nascondi SOLO con fullscreen HTML (video) o kiosk. */
    var nascondi = !!document.fullscreenElement || !!window.__vcDesktopKiosk;
    host.style.display = nascondi ? "none" : "block";
    setH(nascondi ? 0 : H);
    invoke("finestra_stato").then(function (s) {
      if (!s || !bar) return;
      bar.classList.toggle("max", !!s.massimizzata);
    });
  };
  var t = null;
  window.addEventListener("resize", function () { clearTimeout(t); t = setTimeout(refresh, 120); });
  document.addEventListener("fullscreenchange", refresh);
  window.addEventListener("focus", function () { if (bar) bar.classList.remove("off"); });
  window.addEventListener("blur", function () { if (bar) bar.classList.add("off"); });
  var tick = function () { mount(); };
  window.__vcTitlebarRemount = tick;
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", tick); else tick();
  window.addEventListener("load", tick);
  setInterval(tick, 800);
})();
"##;

pub(crate) const BRIDGE_JS: &str = r#"
(function () {
  if (window.vcDesktop) return;
  var core = function () { return window.__TAURI__ && window.__TAURI__.core; };
  var call = function (cmd, args) { try { var c = core(); if (c) c.invoke(cmd, args || {}); } catch (e) {} };
  var inside = function (href) {
    try {
      var u = new URL(href, location.href);
      if (u.protocol === "tauri:" || u.hostname === "tauri.localhost") return true;
      if (u.protocol !== "https:") return false;
      if (/(^|\.)(vinili|viniliecaffe)\.(?:it|xyz)$/.test(u.hostname)) return true;
      if (/(^|\.)discord\.com$/.test(u.hostname)) return /^\/(oauth2|login|api\/oauth2)/.test(u.pathname);
      return false;
    } catch (e) { return false; }
  };
  window.vcDesktop = {
    isDesktop: true,
    platform: navigator.userAgent.indexOf("Windows") >= 0 ? "windows" : "altro",
    setUnread: function (n) { call("set_unread", { n: Math.max(0, Math.floor(Number(n) || 0)) }); },
    notify: function (p) {
      p = p && typeof p === "object" ? p : {};
      call("notify", { title: String(p.title || "Vinili"), body: String(p.body || ""), path: String(p.path || ""), kind: String(p.kind || ""), id: String(p.id || "") });
    },
    openMiniPlayer: function () { call("apri_lettore"); },
    /** PiP film (Discord Go Live → Applicazioni). Promise<boolean>: false se la finestra non nasce. */
    openFilmPip: function (url) {
      var c = core();
      return c
        ? c.invoke("apri_film_pip", { url: String(url || "") }).catch(function () { return false; })
        : Promise.resolve(false);
    },
    closeFilmPip: function () { call("film_pip_chiudi"); },
    /** Trascina la finestra PiP film (senza barra di sistema). */
    dragFilmPip: function () { call("film_pip_trascina"); },
    /** Alterna misura PiP film (piccolo ↔ grande). Promise<boolean>: true se grande. */
    toggleFilmPipSize: function () {
      var c = core();
      return c
        ? c.invoke("film_pip_alterna_misura").catch(function () { return false; })
        : Promise.resolve(false);
    },
    /** Imposta misura esplicita. Promise<boolean>: true se grande. */
    setFilmPipSize: function (grande) {
      var c = core();
      return c
        ? c.invoke("film_pip_imposta_misura", { grande: !!grande }).catch(function () { return false; })
        : Promise.resolve(false);
    },
    filmPipIsLarge: function () {
      var c = core();
      return c
        ? c.invoke("film_pip_e_grande").catch(function () { return false; })
        : Promise.resolve(false);
    },
    filmPipOpen: function () {
      var c = core();
      return c
        ? c.invoke("film_pip_aperto").catch(function () { return false; })
        : Promise.resolve(false);
    },
    openDiscord: function () { call("apri_discord"); },
    saveMedia: function (url, name) {
      var c = core();
      return c ? c.invoke("salva_media", { url: String(url || ""), nome: name ? String(name) : null }).catch(function () { return null; }) : Promise.resolve(null);
    },
    saveBytes: function (name, b64) {
      var c = core();
      return c ? c.invoke("salva_bytes", { nome: String(name || "file.bin"), base64: String(b64 || "") }).catch(function () { return null; }) : Promise.resolve(null);
    },
    /* dalla 0.5.0: app dello Store con una versione nuova da installare (avviso fisso nel sito) */
    storeUpdate: function () { var c = core(); return c ? c.invoke("stato_aggiornamento").catch(function () { return false; }) : Promise.resolve(false); },
    openStoreUpdate: function () { call("apri_store"); },
    /* errore grave dell'app dall'ultima volta (testo o null): il sito lo manda nel log */
    takeCrash: function () { var c = core(); return c ? c.invoke("crash_precedente").catch(function () { return null; }) : Promise.resolve(null); }
  };
  /* schermo intero: F11 per tutta l'app; Escape lo toglie (come nel browser).
     Un video a schermo intero (player del sito) porta a schermo intero anche la finestra. */
  var isKiosk = function () { try { return /(?:^|[?&])app=kiosk(?:&|$)/.test(location.search); } catch (e) { return false; } };
  document.addEventListener("fullscreenchange", function () {
    call("schermo_intero", { on: !!document.fullscreenElement });
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "F11") {
      e.preventDefault();
      if (!isKiosk()) call("schermo_intero", { on: null });
      return;
    }
    /* Escape: togli lo schermo intero della finestra (F11). Con FS HTML ci pensa il browser (+ fullscreenchange). */
    if (e.key === "Escape" && !document.fullscreenElement && !isKiosk()) {
      call("schermo_intero", { on: false });
    }
  }, true);
  /* link con target=_blank e window.open: il sito resta qui, il resto si apre nel browser */
  document.addEventListener("click", function (e) {
    var a = e.target && e.target.closest ? e.target.closest("a[href]") : null;
    if (!a) return;
    var href = a.href;
    if (!/^https?:/i.test(href)) return;
    if (inside(href)) { if (a.target === "_blank") { e.preventDefault(); location.href = href; } return; }
    e.preventDefault();
    call("open_external", { url: href });
  }, true);
  var nativeOpen = window.open;
  window.open = function (url) {
    if (url && !inside(String(url))) { call("open_external", { url: String(new URL(String(url), location.href)) }); return null; }
    if (url) { location.href = String(new URL(String(url), location.href)); return null; }
    return nativeOpen.apply(window, arguments);
  };
  /* Discord: la pagina in cui sei (titolo e percorso), solo sul sito */
  var lastSent = "";
  var sendPage = function () {
    if (!/(^|\.)(vinili|viniliecaffe)\.(?:it|xyz)$/.test(location.hostname)) return;
    var key = document.title + "|" + location.pathname;
    if (key === lastSent) return;
    lastSent = key;
    call("set_activity", { title: document.title || "", path: location.pathname || "/" });
  };
  var startObs = function () {
    var t = document.querySelector("title");
    if (t) new MutationObserver(sendPage).observe(t, { childList: true, characterData: true, subtree: true });
    sendPage();
    setInterval(sendPage, 5000);
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", startObs); else startObs();
  /* musica del sito: titolo, play/pausa e copertina all'app (controlli di Windows, barra, mini lettore) */
  var lastMedia = "";
  var sendMedia = function () {
    if (!/(^|\.)(vinili|viniliecaffe)\.(?:it|xyz)$/.test(location.hostname)) return;
    var ms = navigator.mediaSession;
    if (!ms) return;
    var m = ms.metadata;
    var art = "";
    try { if (m && m.artwork && m.artwork.length) art = String(m.artwork[0].src || ""); } catch (e) {}
    var vm = window.__vcMusic || {};
    var p = { title: m ? String(m.title || "") : "", artist: m ? String(m.artist || "") : "", playing: ms.playbackState === "playing", artwork: art,
      volume: Math.round((Number(vm.volume) || 0) * 100) / 100, seek: Math.round((Number(vm.seek) || 0) * 1000) / 1000, duration: Math.round(Number(vm.duration) || 0) };
    var key = JSON.stringify(p);
    if (key === lastMedia) return;
    lastMedia = key;
    call("media_state", p);
  };
  setInterval(sendMedia, 1000);
  /* riposo da nascosta: CSS + canvas RAF (data-vc-app-rest → perf-pause) + video/YT fermi */
  window.__vcAppRest = function (on) {
    var root = document.documentElement;
    if (on) root.setAttribute("data-vc-app-rest", "1");
    else root.removeAttribute("data-vc-app-rest");
    try {
      if (typeof window.dispatchEvent === "function") {
        window.dispatchEvent(new CustomEvent("vc:perf-pause", { detail: { pause: !!on } }));
      }
    } catch (e) {}
    try {
      if (on) root.setAttribute("data-vc-perf-pause", "");
      else if (!root.hasAttribute("data-vc-typing") && !root.hasAttribute("data-vc-chrome-open")) {
        root.removeAttribute("data-vc-perf-pause");
      }
    } catch (e) {}
    var id = "vc-app-rest";
    var st = document.getElementById(id);
    if (on && !st) {
      st = document.createElement("style");
      st.id = id;
      st.textContent = "*,*::before,*::after{animation-play-state:paused!important;transition:none!important}video{visibility:hidden}";
      (document.head || document.documentElement).appendChild(st);
    } else if (!on && st) { st.remove(); }
    try {
      document.querySelectorAll("video").forEach(function (v) {
        try { if (on) v.pause(); } catch (e) {}
      });
    } catch (e) {}
  };
})();
"#;

/// Il sito sta su due domini (quello di prima e quello nuovo, durante e dopo il trasferimento):
/// l'app li considera entrambi «casa», così il cambio di dominio non richiede una versione nuova.
fn dominio_nostro(h: &str) -> bool {
    /* anche .xyz: il sito ora è su www.vinili.xyz (senza, l'app apriva il sito nel browser) */
    ["vinili.it", "viniliecaffe.it", "vinili.xyz"]
        .iter()
        .any(|base| h == *base || h.ends_with(&format!(".{base}")))
}

fn is_inside(u: &url::Url) -> bool {
    if u.scheme() == "tauri" || u.host_str() == Some("tauri.localhost") {
        return true;
    }
    if u.scheme() != "https" {
        return false;
    }
    match u.host_str() {
        Some(h) if dominio_nostro(h) => true,
        /* di Discord resta dentro solo l'accesso (OAuth) */
        Some(h) if h == "discord.com" || h.ends_with(".discord.com") => {
            let p = u.path();
            p.starts_with("/oauth2") || p.starts_with("/login") || p.starts_with("/api/oauth2")
        }
        _ => false,
    }
}

fn main_window(app: &AppHandle) -> Option<WebviewWindow> {
    app.get_webview_window("main")
}

fn riposo(app: &AppHandle, on: bool) {
    if let Some(w) = main_window(app) {
        let _ = w.eval(format!("window.__vcAppRest && window.__vcAppRest({on})"));
    }
}

fn show_main(app: &AppHandle) {
    if let Some(w) = main_window(app) {
        if !kiosk_attivo(app) {
            let _ = w.set_fullscreen(false);
        }
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
        /* dal mini lettore a volte Windows lascia il focus sul pannello: forza la finestra davanti */
        #[cfg(windows)]
        {
            use windows::Win32::UI::WindowsAndMessaging::{BringWindowToTop, SetForegroundWindow};
            if let Ok(hwnd) = w.hwnd() {
                unsafe {
                    let _ = BringWindowToTop(hwnd);
                    let _ = SetForegroundWindow(hwnd);
                }
            }
        }
    }
    riposo(app, false);
}

fn hide_main(app: &AppHandle) {
    if let Some(w) = main_window(app) {
        let _ = w.hide();
    }
    riposo(app, true);
}

/// Apre una pagina del sito nell'app (usata anche dal clic sulle notifiche).
pub(crate) fn apri_pagina(app: &AppHandle, path: &str) {
    /* notifica «c'è una nuova versione»: si apre lo Store */
    if path == "store:" {
        aggiornamenti::apri_store(app);
        return;
    }
    let clean = if path.starts_with('/') {
        path.to_string()
    } else {
        format!("/{}", path)
    };
    if let (Some(w), Ok(u)) = (main_window(app), url::Url::parse(&format!("{SITE}{clean}"))) {
        let _ = w.navigate(u);
    }
    show_main(app);
}

/// viniliecaffe://rewind → https://www.vinili.xyz/rewind/
/// viniliecaffe://azione/musica e azione/lettore: le azioni del menu col tasto destro sulla barra.
/// viniliecaffe://share?url=…&text=… · viniliecaffe://kiosk
fn open_deep_link(app: &AppHandle, link: &str) {
    if let Some(rest) = link.strip_prefix("viniliecaffe://") {
        let rest = rest.trim_start_matches('/');
        if rest == "kiosk" || rest.starts_with("kiosk?") {
            attiva_kiosk(app, true);
            return;
        }
        if rest.starts_with("share") {
            apri_condivisione(app, rest);
            return;
        }
        match rest.trim_matches('/') {
            "azione/musica" => musica_play_pausa(app),
            "azione/lettore" => lettore::apri(app),
            "azione/mute" => musica_mute(app),
            "discord" => apri_discord_cmd(app.clone()),
            r => apri_pagina(app, &format!("/{}", r.trim_start_matches('/'))),
        }
    }
}

fn apri_condivisione(app: &AppHandle, rest: &str) {
    let q = rest.split_once('?').map(|(_, q)| q).unwrap_or("");
    let mut shared_url = String::new();
    let mut text = String::new();
    for part in q.split('&') {
        if let Some((k, v)) = part.split_once('=') {
            let dec = urlencoding_decode(v);
            match k {
                "url" => shared_url = dec,
                "text" | "title" => text = dec,
                _ => {}
            }
        }
    }
    let path = if url::Url::parse(&shared_url).ok().and_then(|u| u.host_str().map(dominio_nostro)).unwrap_or(false) {
        url::Url::parse(&shared_url)
            .map(|u| format!("{}{}", u.path(), if u.query().is_some() { format!("?{}", u.query().unwrap_or("")) } else { String::new() }))
            .unwrap_or_else(|_| "/vetrina/".into())
    } else if !shared_url.is_empty() {
        format!("/vetrina/?condividi={}", urlencoding_encode(&shared_url))
    } else if !text.is_empty() {
        format!("/vetrina/?condividi={}", urlencoding_encode(&text))
    } else {
        "/vetrina/".into()
    };
    apri_pagina(app, &path);
    let body = if text.is_empty() {
        "Apri dalla condivisione di Windows.".to_string()
    } else {
        text.chars().take(120).collect()
    };
    notifiche::mostra(app, "Contenuto ricevuto", &body, &path, "sistema", "");
}

fn urlencoding_decode(s: &str) -> String {
    let bytes: Vec<u8> = {
        let mut out = Vec::new();
        let b = s.as_bytes();
        let mut i = 0;
        while i < b.len() {
            match b[i] {
                b'+' => {
                    out.push(b' ');
                    i += 1;
                }
                b'%' if i + 2 < b.len() => {
                    let h = || -> Option<u8> {
                        let hi = (b[i + 1] as char).to_digit(16)?;
                        let lo = (b[i + 2] as char).to_digit(16)?;
                        Some(((hi as u8) << 4) | (lo as u8))
                    };
                    if let Some(c) = h() {
                        out.push(c);
                        i += 3;
                    } else {
                        out.push(b[i]);
                        i += 1;
                    }
                }
                c => {
                    out.push(c);
                    i += 1;
                }
            }
        }
        out
    };
    String::from_utf8_lossy(&bytes).into_owned()
}

fn urlencoding_encode(s: &str) -> String {
    let mut out = String::new();
    for b in s.bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => out.push(b as char),
            _ => out.push_str(&format!("%{b:02X}")),
        }
    }
    out
}

/// Tasto «Segna come letta» della notifica di Windows: lo fa il sito (che ha l'accesso dell'utente).
pub(crate) fn segna_letta(app: &AppHandle, id: &str) {
    if let Some(w) = main_window(app) {
        let js = serde_json::to_string(id).unwrap_or_else(|_| "\"\"".into());
        let _ = w.eval(format!(
            "window.__vcDesktopMarkRead && window.__vcDesktopMarkRead({js})"
        ));
    }
}

fn file_ultima(app: &AppHandle) -> Option<std::path::PathBuf> {
    app.path()
        .app_config_dir()
        .ok()
        .map(|d| d.join("ultima-pagina.txt"))
}

/// Pagina da cui riaprire l'app: l'ultima vista, tranne accesso e pagine di passaggio.
fn ultima_pagina(app: &AppHandle) -> String {
    let p = file_ultima(app)
        .and_then(|f| std::fs::read_to_string(f).ok())
        .unwrap_or_default();
    let p = p.trim();
    let ok = p.starts_with('/')
        && !p.starts_with("//")
        && p.len() < 200
        && !p.contains("callback")
        && !p.starts_with("/auth")
        && !p.starts_with("/login")
        && p.chars()
            .all(|c| c.is_ascii_alphanumeric() || "/-_.".contains(c));
    if ok {
        p.to_string()
    } else {
        "/".to_string()
    }
}

/// Play/pausa della musica del sito (la barra della musica ascolta questo evento).
fn musica_play_pausa(app: &AppHandle) {
    if let Some(w) = main_window(app) {
        let _ =
            w.eval("window.dispatchEvent(new CustomEvent('vc-desktop-media',{detail:'toggle'}))");
    }
}

/// Volume prima del muto (così funziona anche col sito già online, che capisce solo `volume`).
static MUTE_PRIMA: Mutex<Option<f64>> = Mutex::new(None);

fn musica_mute(app: &AppHandle) {
    let ora = media::stato().volume;
    let (nuovo, muto) = if ora > 0.001 {
        *MUTE_PRIMA.lock().unwrap() = Some(ora);
        (0.0, true)
    } else {
        let v = MUTE_PRIMA.lock().unwrap().take().unwrap_or(0.5).clamp(0.05, 1.0);
        (v, false)
    };
    if let Some(w) = main_window(app) {
        /* volume: lo capiscono tutte le versioni del sito; mute: per quando è aggiornato */
        let _ = w.eval(&format!(
            "window.dispatchEvent(new CustomEvent('vc-desktop-media',{{detail:{{type:'volume',value:{nuovo}}}}}));\
             window.dispatchEvent(new CustomEvent('vc-desktop-media',{{detail:{{type:'mute',on:{muto}}}}}));"
        ));
    }
}

fn musica_seek(app: &AppHandle, value: f64) {
    let v = if value.is_finite() {
        value.clamp(0.0, 1.0)
    } else {
        return;
    };
    if let Some(w) = main_window(app) {
        let _ = w.eval(&format!(
            "window.dispatchEvent(new CustomEvent('vc-desktop-media',{{detail:{{type:'seek',value:{v}}}}}))"
        ));
    }
}

fn kiosk_attivo(app: &AppHandle) -> bool {
    KIOSK.load(Ordering::Relaxed) || preferenze::leggi(app).kiosk || std::env::args().any(|a| a == "--kiosk")
}

fn attiva_kiosk(app: &AppHandle, on: bool) {
    KIOSK.store(on, Ordering::Relaxed);
    if let Some(state) = app.try_state::<StatoPreferenze>() {
        let mut pr = state.0.lock().unwrap();
        pr.kiosk = on;
        preferenze::salva(app, &pr);
    }
    if let Some(w) = main_window(app) {
        let _ = w.set_fullscreen(on);
        let _ = w.set_skip_taskbar(on);
        if on {
            let path = preferenze::leggi(app).kiosk_path;
            let path = if path.starts_with('/') { path } else { "/".into() };
            let url = format!(
                "{SITE}{}{}",
                path,
                if path.contains('?') { "&app=kiosk" } else { "?app=kiosk" }
            );
            if let Ok(u) = url::Url::parse(&url) {
                let _ = w.navigate(u);
            }
            let _ = w.show();
            let _ = w.set_focus();
        }
    }
    refresh_tray(app);
}

/// Nuova notifica e app non in primo piano: l'icona nella barra delle applicazioni lampeggia
/// finché non apri l'app, quella vicino all'orologio alterna il pallino rosso per qualche secondo.
pub(crate) fn lampeggia(app: &AppHandle) {
    let Some(w) = main_window(app) else { return };
    if w.is_visible().unwrap_or(false) && w.is_focused().unwrap_or(false) {
        return;
    }
    let _ = w.request_user_attention(Some(UserAttentionType::Informational));
    if LAMPEGGIA.swap(true, Ordering::Relaxed) {
        return;
    }
    let app = app.clone();
    std::thread::spawn(move || {
        let normale = app.default_window_icon().cloned();
        let pallino = barra::icona_numero(UNREAD.load(Ordering::Relaxed).max(1));
        for i in 0..10 {
            if let Some(tray) = app.tray_by_id(TRAY_ID) {
                let _ = tray.set_icon(if i % 2 == 0 { Some(pallino.clone()) } else { normale.clone() });
            }
            std::thread::sleep(std::time::Duration::from_millis(450));
        }
        if let Some(tray) = app.tray_by_id(TRAY_ID) {
            let _ = tray.set_icon(normale);
        }
        LAMPEGGIA.store(false, Ordering::Relaxed);
    });
}

/// Avvisa il sito (avviso fisso «aggiorna dallo Store») che lo stato dell'aggiornamento è cambiato.
pub(crate) fn avvisa_sito_aggiornamento(app: &AppHandle) {
    if let Some(w) = main_window(app) {
        let _ = w.eval(format!(
            "window.dispatchEvent(new CustomEvent('vc-desktop-update',{{detail:{}}}))",
            aggiornamenti::store_nuova()
        ));
    }
}

pub(crate) fn aggiorna_menu(app: &AppHandle) {
    refresh_tray(app);
}

fn refresh_tray(app: &AppHandle) {
    let n = UNREAD.load(Ordering::Relaxed);
    if let Some(tray) = app.tray_by_id(TRAY_ID) {
        let tip = if n > 0 {
            format!("Vinili — {n} notifiche")
        } else {
            "Vinili".to_string()
        };
        let _ = tray.set_tooltip(Some(tip));
        /* Windows: il menu è la finestrella dell'app (menu.rs); altrove quello del sistema */
        #[cfg(not(windows))]
        if let Ok(menu) = build_tray_menu(app) {
            let _ = tray.set_menu(Some(menu));
        }
    }
    menu::aggiorna(app);
}

#[tauri::command]
fn set_unread(app: AppHandle, n: u32) {
    let n = n.min(99);
    let before = UNREAD.swap(n, Ordering::Relaxed);
    if let Some(w) = main_window(&app) {
        /* sull'icona nella barra: pallino rosso col numero (solo Windows: su Mac e Linux la funzione non esiste) */
        #[cfg(windows)]
        if n != before {
            let _ = w.set_overlay_icon(if n > 0 {
                Some(barra::icona_numero(n))
            } else {
                None
            });
        }
        /* Mac (icona nel Dock) e Linux: il numero sull'icona */
        #[cfg(not(windows))]
        if n != before {
            let _ = w.set_badge_count(if n > 0 { Some(n as i64) } else { None });
        }
    }
    if n > before {
        lampeggia(&app);
    }
    refresh_tray(&app);
}

#[tauri::command]
fn notify(
    app: AppHandle,
    title: String,
    body: String,
    path: String,
    kind: Option<String>,
    id: Option<String>,
) {
    notifiche::mostra(
        &app,
        &title,
        &body,
        &path,
        kind.as_deref().unwrap_or(""),
        id.as_deref().unwrap_or(""),
    );
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
fn media_state(
    app: AppHandle,
    title: String,
    artist: String,
    playing: bool,
    artwork: String,
    volume: Option<f64>,
    seek: Option<f64>,
    duration: Option<f64>,
) {
    let t: String = title.chars().take(200).collect();
    let a: String = artist.chars().take(200).collect();
    let c = if artwork.starts_with("https://") && artwork.len() < 600 {
        artwork
    } else {
        String::new()
    };
    media::aggiorna(
        &app,
        media::StatoMusica {
            titolo: t,
            artista: a,
            suona: playing,
            copertina: c,
            volume: volume.unwrap_or(0.0).clamp(0.0, 1.0),
            avanzamento: seek.unwrap_or(0.0).clamp(0.0, 1.0),
            durata: duration.unwrap_or(0.0).max(0.0),
        },
    );
}

/// Discord: la canzone che suona (se l'utente ha lasciato acceso «Mostra su Discord»).
pub(crate) fn presenza_musica(app: &AppHandle, s: &media::StatoMusica) {
    if !preferenze::leggi(app).discord {
        return;
    }
    /* inizio e fine del brano: su Discord compare la barra di avanzamento */
    let ora = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs_f64())
        .unwrap_or(0.0);
    let tempi = (s.durata > 0.0).then(|| {
        let inizio = ora - s.avanzamento * s.durata;
        (inizio as i64, (inizio + s.durata) as i64)
    });
    if let Some(p) = app.try_state::<presenza::Presenza>() {
        let _ = p.0.lock().unwrap().send(presenza::Msg::Musica {
            titolo: s.titolo.clone(),
            artista: s.artista.clone(),
            copertina: s.copertina.clone(),
            suona: s.suona,
            tempi,
        });
    }
}

/// Volume dal mini lettore (0…1) → barra musica del sito.
#[tauri::command]
fn media_volume(app: AppHandle, volume: f64) {
    let v = if volume.is_finite() { volume.clamp(0.0, 1.0) } else { return };
    if let Some(w) = main_window(&app) {
        let _ = w.eval(&format!(
            "window.dispatchEvent(new CustomEvent('vc-desktop-media',{{detail:{{type:'volume',value:{v}}}}}))"
        ));
    }
}

#[tauri::command]
fn media_mute(app: AppHandle) {
    musica_mute(&app);
}

#[tauri::command]
fn media_seek(app: AppHandle, value: f64) {
    musica_seek(&app, value);
}

#[tauri::command]
fn apri_discord(app: AppHandle) {
    apri_discord_cmd(app);
}

fn apri_discord_cmd(app: AppHandle) {
    let _ = app.opener().open_url(INVITO_DISCORD, None::<&str>);
}

#[tauri::command]
fn salva_media(app: AppHandle, url: String, nome: Option<String>) -> Result<String, String> {
    download::salva_url(&app, url, nome)
}

#[tauri::command]
fn salva_bytes(app: AppHandle, nome: String, base64: String) -> Result<String, String> {
    download::salva_bytes(&app, nome, base64)
}

fn file_crash(app: &AppHandle) -> Option<std::path::PathBuf> {
    app.path().app_config_dir().ok().map(|d| d.join("ultimo-errore.txt"))
}

/// Errore grave dell'ultima volta (scritto quando l'app si è chiusa per un errore): lo legge e lo cancella.
/// Schermo intero della finestra principale: `on` = true/false, oppure null per alternare (F11).
/// In modalità serata (kiosk) non si spegne: Escape/F11 non devono far uscire.
#[tauri::command]
fn schermo_intero(app: AppHandle, on: Option<bool>) {
    if let Some(w) = app.get_webview_window("main") {
        let ora = w.is_fullscreen().unwrap_or(false);
        let voglio = on.unwrap_or(!ora);
        if !voglio && kiosk_attivo(&app) {
            return;
        }
        /* Con on esplicito: applica sempre (su Win borderless is_fullscreen mente e il FS restava). */
        if on.is_some() || voglio != ora {
            let _ = w.set_fullscreen(voglio);
        }
    }
}

/// Barra personalizzata (dalla 0.6.1): i tre pulsanti e il trascinamento chiamano questo.
#[tauri::command]
fn finestra(window: WebviewWindow, azione: String) {
    match azione.as_str() {
        "riduci" => {
            let _ = window.minimize();
        }
        "ingrandisci" => {
            if window.is_maximized().unwrap_or(false) {
                let _ = window.unmaximize();
            } else {
                let _ = window.maximize();
            }
        }
        /* come la X di sistema: passa da CloseRequested (si nasconde vicino all'orologio) */
        "chiudi" => {
            let _ = window.close();
        }
        "trascina" => {
            let _ = window.start_dragging();
        }
        _ => {}
    }
}

#[derive(serde::Serialize)]
struct StatoFinestra {
    massimizzata: bool,
    schermo_intero: bool,
}

#[tauri::command]
fn finestra_stato(window: WebviewWindow) -> StatoFinestra {
    StatoFinestra {
        massimizzata: window.is_maximized().unwrap_or(false),
        schermo_intero: window.is_fullscreen().unwrap_or(false),
    }
}

#[tauri::command]
fn crash_precedente(app: AppHandle) -> Option<String> {
    let f = file_crash(&app)?;
    let t = std::fs::read_to_string(&f).ok()?;
    let _ = std::fs::remove_file(&f);
    Some(t.chars().take(1500).collect())
}

#[tauri::command]
fn media_stato() -> media::StatoMusica {
    media::stato()
}

#[tauri::command]
fn media_toggle(app: AppHandle) {
    musica_play_pausa(&app);
}

#[tauri::command]
fn apri_app(app: AppHandle) {
    show_main(&app);
}

/// Tutto quello che serve al menu vicino all'orologio per disegnarsi.
#[tauri::command]
fn menu_stato(app: AppHandle) -> serde_json::Value {
    let pref = preferenze::leggi(&app);
    let m = media::stato();
    let dl = download::leggi(&app);
    serde_json::json!({
        "nonLette": UNREAD.load(Ordering::Relaxed),
        "store": store::da_store(),
        "nuovaVersione": aggiornamenti::store_nuova(),
        "avvio": avvio_windows::attivo(),
        "gruppi": GRUPPI.iter().map(|(id, label)| serde_json::json!({ "id": id, "label": label, "on": pref.gruppo(id) })).collect::<Vec<_>>(),
        "suoni": pref.suoni,
        "silenzio": pref.silenzio,
        "orari": SILENZIO.iter().map(|(l, _, _)| *l).collect::<Vec<_>>(),
        "discord": pref.discord,
        "kiosk": kiosk_attivo(&app),
        "scorciatoie": SCORCIATOIE.iter().map(|(id, label, sc)| serde_json::json!({
            "id": id, "label": label, "sc": sc, "on": pref.scorciatoia_on(id)
        })).collect::<Vec<_>>(),
        "attivita": attivita::carica(&app),
        "download": { "percentuale": dl.percentuale, "messaggio": dl.messaggio, "percorso": dl.percorso },
        "musica": { "titolo": m.titolo, "artista": m.artista, "suona": m.suona, "copertina": m.copertina },
        "versione": app.package_info().version.to_string(),
    })
}

/// Un clic nel menu: interruttori e scelte restano col menu aperto, il resto lo chiude e fa la cosa.
#[tauri::command]
fn menu_azione(app: AppHandle, id: String) {
    let resta = id.starts_with("pref:")
        || id.starts_with("silenzio:")
        || id.starts_with("sc:")
        || id == "avvio"
        || id == "musica"
        || id == "kiosk";
    if !resta {
        menu::chiudi(&app);
    }
    on_menu(&app, &id);
    /* avvio: aggiorna il menu a fine thread (dopo registro/StartupTask), non subito */
    if resta && id != "avvio" {
        menu::aggiorna(&app);
    }
}

#[tauri::command]
fn menu_misura(app: AppHandle, altezza: f64) {
    menu::misura(&app, altezza);
}

#[tauri::command]
fn menu_chiudi(app: AppHandle) {
    menu::chiudi(&app);
}

/// Dallo Store: c'è una versione nuova da installare?
#[tauri::command]
fn stato_aggiornamento() -> bool {
    aggiornamenti::store_nuova()
}

#[tauri::command]
fn apri_store(app: AppHandle) {
    aggiornamenti::apri_store(&app);
}

/// Tasto «mini lettore» della barra musica del sito.
#[tauri::command]
fn apri_lettore(app: AppHandle) {
    lettore::apri(&app);
}

#[tauri::command]
fn lettore_chiudi(app: AppHandle) {
    lettore::chiudi(&app);
}

/// PiP film: overlay condividibile su Discord (non il PiP grigio di Windows).
#[tauri::command]
fn apri_film_pip(app: AppHandle, url: String) -> bool {
    film_pip::apri(&app, url)
}

#[tauri::command]
fn film_pip_chiudi(app: AppHandle) {
    film_pip::chiudi(&app);
}

#[tauri::command]
fn film_pip_trascina(app: AppHandle) {
    if let Some(w) = app.get_webview_window(film_pip::ETICHETTA) {
        let _ = w.start_dragging();
    }
}

#[tauri::command]
fn film_pip_alterna_misura(app: AppHandle) -> bool {
    film_pip::alterna_misura(&app)
}

#[tauri::command]
fn film_pip_imposta_misura(app: AppHandle, grande: bool) -> bool {
    film_pip::imposta_misura(&app, grande)
}

#[tauri::command]
fn film_pip_e_grande() -> bool {
    film_pip::e_grande()
}

#[tauri::command]
fn film_pip_aperto(app: AppHandle) -> bool {
    film_pip::aperta(&app)
}

#[tauri::command]
fn open_external(app: AppHandle, url: String) {
    if let Ok(u) = url::Url::parse(&url) {
        if u.scheme() == "https" || u.scheme() == "http" {
            let _ = app.opener().open_url(u.as_str(), None::<&str>);
        }
    }
}

#[tauri::command]
fn set_activity(app: AppHandle, title: String, path: String) {
    /* ultima pagina vista: l'app si riapre da lì */
    {
        let mut u = ULTIMA.lock().unwrap();
        if *u != path {
            *u = path.clone();
            if let Some(f) = file_ultima(&app) {
                if let Some(d) = f.parent() {
                    let _ = std::fs::create_dir_all(d);
                }
                let _ = std::fs::write(f, &path);
            }
        }
    }
    if !preferenze::leggi(&app).discord {
        return;
    }
    if let Some(p) = app.try_state::<presenza::Presenza>() {
        let _ = p.0.lock().unwrap().send(presenza::Msg::Pagina {
            titolo: title,
            percorso: path,
        });
    }
}

/// Menu del sistema (Mac e Linux; su Windows c'è la finestrella di menu.rs).
#[cfg_attr(windows, allow(dead_code))]
fn build_tray_menu(app: &AppHandle) -> tauri::Result<Menu<tauri::Wry>> {
    let n = UNREAD.load(Ordering::Relaxed);
    let pref: Preferenze = preferenze::leggi(app);
    let autostart_on = avvio_windows::attivo();

    let open = MenuItem::with_id(app, "apri", "Apri Vinili", true, Some("Ctrl+Alt+V"))?;
    let musica = MenuItem::with_id(
        app,
        "musica",
        "Musica: play/pausa",
        true,
        Some("Ctrl+Alt+M"),
    )?;
    let giochi = MenuItem::with_id(app, "pag:/quiz/", "Giochi del giorno", true, None::<&str>)?;
    /* solo pagine aperte a tutti (niente pagine dello staff o fuori stagione) */
    let classifiche = MenuItem::with_id(app, "pag:/classifiche/", "Classifiche", true, None::<&str>)?;
    let profilo = MenuItem::with_id(app, "pag:/profilo/", "Il mio profilo", true, None::<&str>)?;
    let notif_label = if n > 0 {
        format!("Notifiche ({n})")
    } else {
        "Notifiche".to_string()
    };
    let notif = MenuItem::with_id(app, "pag:/notifications/", notif_label, true, None::<&str>)?;

    /* quali notifiche ricevere, suoni e Discord */
    let mut scelte: Vec<CheckMenuItem<tauri::Wry>> = Vec::new();
    for (id, label) in GRUPPI {
        scelte.push(CheckMenuItem::with_id(
            app,
            format!("pref:{id}"),
            label,
            true,
            pref.gruppo(id),
            None::<&str>,
        )?);
    }
    let suoni = CheckMenuItem::with_id(
        app,
        "pref:suoni",
        "Suoni delle notifiche",
        true,
        pref.suoni,
        None::<&str>,
    )?;

    /* orario silenzioso: le notifiche arrivano senza suono */
    let mut orari: Vec<CheckMenuItem<tauri::Wry>> = Vec::new();
    for (i, (label, _, _)) in SILENZIO.iter().enumerate() {
        orari.push(CheckMenuItem::with_id(
            app,
            format!("silenzio:{i}"),
            *label,
            true,
            pref.silenzio as usize == i,
            None::<&str>,
        )?);
    }
    let voci_o: Vec<&dyn tauri::menu::IsMenuItem<tauri::Wry>> = orari
        .iter()
        .map(|c| c as &dyn tauri::menu::IsMenuItem<tauri::Wry>)
        .collect();
    let silenzio = Submenu::with_items(app, "Non disturbare (senza suoni)", true, &voci_o)?;

    /* un solo sottomenu per tutto quello che riguarda le notifiche */
    let sep_n = PredefinedMenuItem::separator(app)?;
    let mut voci: Vec<&dyn tauri::menu::IsMenuItem<tauri::Wry>> = scelte
        .iter()
        .map(|c| c as &dyn tauri::menu::IsMenuItem<tauri::Wry>)
        .collect();
    voci.push(&sep_n);
    voci.push(&suoni);
    voci.push(&silenzio);
    let sotto = Submenu::with_items(app, "Impostazioni notifiche", true, &voci)?;
    let lettore_v = MenuItem::with_id(app, "lettore", "Pannello in ascolto", true, None::<&str>)?;
    let discord_apri = MenuItem::with_id(app, "discord", "Apri Discord", true, None::<&str>)?;
    let kiosk_v = CheckMenuItem::with_id(
        app,
        "kiosk",
        "Modalità serata",
        true,
        kiosk_attivo(app),
        None::<&str>,
    )?;

    let discord = CheckMenuItem::with_id(
        app,
        "pref:discord",
        "Mostra il tuo stato su Discord",
        true,
        pref.discord,
        None::<&str>,
    )?;
    let auto = CheckMenuItem::with_id(
        app,
        "avvio",
        "Avvia con Windows",
        true,
        autostart_on,
        None::<&str>,
    )?;
    let aggiorna = MenuItem::with_id(
        app,
        "aggiorna",
        "Controlla aggiornamenti",
        true,
        None::<&str>,
    )?;
    let reload = MenuItem::with_id(app, "ricarica", "Ricarica", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "esci", "Esci", true, None::<&str>)?;
    let s1 = PredefinedMenuItem::separator(app)?;
    let s2 = PredefinedMenuItem::separator(app)?;
    let s3 = PredefinedMenuItem::separator(app)?;
    /* ultime notifiche */
    let voci_att: Vec<MenuItem<tauri::Wry>> = attivita::carica(app)
        .into_iter()
        .take(8)
        .enumerate()
        .filter_map(|(i, v)| {
            let label: String = v.title.chars().take(40).collect();
            MenuItem::with_id(app, format!("att:{}", i), label, true, None::<&str>).ok()
        })
        .collect();
    let paths_att: Vec<String> = attivita::carica(app).into_iter().take(8).map(|v| v.path).collect();
    let _ = paths_att; /* usati via att:i → ripreso da file in on_menu */
    let mut att_refs: Vec<&dyn tauri::menu::IsMenuItem<tauri::Wry>> = voci_att
        .iter()
        .map(|c| c as &dyn tauri::menu::IsMenuItem<tauri::Wry>)
        .collect();
    let att_vuoto = MenuItem::with_id(app, "att_none", "(nessuna di recente)", false, None::<&str>)?;
    if att_refs.is_empty() {
        att_refs.push(&att_vuoto);
    }
    let sotto_att = Submenu::with_items(app, "Ultime notifiche", true, &att_refs)?;
    let comuni: [&dyn tauri::menu::IsMenuItem<tauri::Wry>; 13] = [
        &open, &musica, &lettore_v, &discord_apri, &kiosk_v, &s1, &giochi, &classifiche, &profilo, &notif, &sotto_att, &s2, &sotto,
    ];
    let store_agg = MenuItem::with_id(
        app,
        "store_agg",
        "⬆ Nuova versione: aggiorna dallo Store",
        true,
        None::<&str>,
    )?;
    let s0 = PredefinedMenuItem::separator(app)?;
    let mut voci: Vec<&dyn tauri::menu::IsMenuItem<tauri::Wry>> = Vec::new();
    if aggiornamenti::store_nuova() {
        voci.push(&store_agg);
        voci.push(&s0);
    }
    voci.extend(comuni);
    voci.push(&discord);
    voci.push(&auto);
    voci.push(&s3);
    if !store::da_store() {
        voci.push(&aggiorna);
    }
    voci.push(&reload);
    voci.push(&quit);
    Menu::with_items(app, &voci)
}

fn on_menu(app: &AppHandle, id: &str) {
    match id {
        "apri" => show_main(app),
        "musica" => musica_play_pausa(app),
        "mute" => musica_mute(app),
        "lettore" => lettore::apri(app),
        "discord" => apri_discord_cmd(app.clone()),
        "kiosk" => {
            let on = !kiosk_attivo(app);
            attiva_kiosk(app, on);
        }
        "download_cartella" => download::apri_cartella(app),
        "att_svuota" => {
            attivita::svuota(app);
            refresh_tray(app);
        }
        "avvio" => {
            /* Mai join WinRT sul thread UI: il consenso si pianta. Registro subito + task Store in background. */
            let a = app.clone();
            std::thread::spawn(move || {
                avvio_windows::cambia();
                let b = a.clone();
                let _ = a.run_on_main_thread(move || {
                    refresh_tray(&b);
                    menu::aggiorna(&b);
                });
            });
        }
        /* dallo Store gli aggiornamenti li fa lo Store: si apre la pagina dell'app */
        "aggiorna" if store::da_store() => aggiornamenti::apri_store(app),
        "aggiorna" => aggiornamenti::controlla(app.clone(), true),
        "store_agg" => aggiornamenti::apri_store(app),
        "ricarica" => {
            if let Some(w) = main_window(app) {
                let q = if kiosk_attivo(app) { "kiosk" } else { "desktop" };
                let _ = w.navigate(url::Url::parse(&format!("{SITE}/?app={q}")).unwrap());
            }
        }
        "esci" => {
            if kiosk_attivo(app) {
                /* in serata: chiudere la finestra la riapre a schermo intero */
                if let Some(w) = main_window(app) {
                    let _ = w.show();
                    let _ = w.set_fullscreen(true);
                    let _ = w.set_focus();
                }
            } else if film_pip::aperta(app) {
                if FILM_ESCI_ARMATO.swap(true, Ordering::Relaxed) {
                    /* secondo Esci: spegne anche il film */
                    film_pip::chiudi(app);
                    app.exit(0);
                } else {
                    /* il film resta per Discord Go Live */
                    hide_main(app);
                    menu::chiudi(app);
                    notifiche::mostra(
                        app,
                        "Film ancora aperto",
                        "Hai chiuso Vinili, ma il PiP del film resta per Discord. Chiudilo oppure Esci di nuovo per spegnere tutto.",
                        "/",
                        "sistema",
                        "",
                    );
                }
            } else {
                FILM_ESCI_ARMATO.store(false, Ordering::Relaxed);
                app.exit(0);
            }
        }
        other => {
            if let Some(path) = other.strip_prefix("pag:") {
                apri_pagina(app, path);
            } else if let Some(i) = other.strip_prefix("att:").and_then(|x| x.parse::<usize>().ok()) {
                if let Some(v) = attivita::carica(app).get(i) {
                    apri_pagina(app, &v.path.clone());
                }
            } else if let Some(sid) = other.strip_prefix("sc:") {
                if let Some(state) = app.try_state::<StatoPreferenze>() {
                    let mut pr = state.0.lock().unwrap();
                    pr.inverti(&format!("sc_{sid}"));
                    preferenze::salva(app, &pr);
                }
                registra_scorciatoie(app);
                refresh_tray(app);
            } else if let Some(i) = other
                .strip_prefix("silenzio:")
                .and_then(|x| x.parse::<u8>().ok())
            {
                if let Some(state) = app.try_state::<StatoPreferenze>() {
                    let mut pr = state.0.lock().unwrap();
                    pr.silenzio = i;
                    preferenze::salva(app, &pr);
                }
                refresh_tray(app);
            } else if let Some(p) = other.strip_prefix("pref:") {
                if let Some(state) = app.try_state::<StatoPreferenze>() {
                    let mut pr = state.0.lock().unwrap();
                    pr.inverti(p);
                    preferenze::salva(app, &pr);
                    if p == "discord" && !pr.discord {
                        if let Some(ps) = app.try_state::<presenza::Presenza>() {
                            let _ = ps.0.lock().unwrap().send(presenza::Msg::Spegni);
                        }
                    }
                    if p == "kiosk" {
                        drop(pr);
                        attiva_kiosk(app, preferenze::leggi(app).kiosk);
                        return;
                    }
                }
                refresh_tray(app);
            }
        }
    }
}

fn registra_scorciatoie(app: &AppHandle) {
    let pref = preferenze::leggi(app);
    let _ = app.global_shortcut().unregister_all();
    for (id, _, sc) in SCORCIATOIE {
        if !pref.scorciatoia_on(id) {
            continue;
        }
        if let Ok(shortcut) = sc.parse::<Shortcut>() {
            let _ = app.global_shortcut().register(shortcut);
        }
    }
}

fn gestisci_scorciatoia(app: &AppHandle, sc: &Shortcut) {
    let pref = preferenze::leggi(app);
    let ctrl_alt = Modifiers::CONTROL | Modifiers::ALT;
    let ctrl_alt_shift = ctrl_alt | Modifiers::SHIFT;
    if sc.matches(ctrl_alt_shift, Code::KeyM) && pref.sc_mute {
        musica_mute(app);
    } else if sc.matches(ctrl_alt, Code::KeyM) && pref.sc_musica {
        musica_play_pausa(app);
    } else if sc.matches(ctrl_alt, Code::KeyV) && pref.sc_mostra {
        let visible = main_window(app).and_then(|w| w.is_visible().ok()).unwrap_or(false);
        if visible {
            if !kiosk_attivo(app) {
                hide_main(app);
            }
        } else {
            show_main(app);
        }
    } else if sc.matches(ctrl_alt, Code::KeyL) && pref.sc_lettore {
        lettore::apri(app);
    } else if sc.matches(ctrl_alt, Code::KeyN) && pref.sc_notifiche {
        apri_pagina(app, "/notifications/");
    }
}

/// Prova TCP breve verso il sito: se risponde apriamo subito l'URL remoto (niente splash → hop).
fn sito_raggiungibile() -> bool {
    use std::net::{TcpStream, ToSocketAddrs};
    use std::time::Duration;
    let Ok(mut addrs) = ("www.vinili.xyz", 443).to_socket_addrs() else {
        return false;
    };
    let Some(addr) = addrs.next() else {
        return false;
    };
    TcpStream::connect_timeout(&addr, Duration::from_millis(450)).is_ok()
}

fn create_main_window(app: &AppHandle) -> tauri::Result<WebviewWindow> {
    let handle = app.clone();
    let kiosk = kiosk_attivo(app);
    if kiosk {
        KIOSK.store(true, Ordering::Relaxed);
    }
    /* online → sito remoto subito; offline → splash locale con «Riprova» */
    let ultima = if kiosk {
        let p = preferenze::leggi(app).kiosk_path;
        if p.starts_with('/') { p } else { "/".into() }
    } else {
        ultima_pagina(app)
    };
    let flag = if kiosk { "kiosk" } else { "desktop" };
    let url = if sito_raggiungibile() {
        let path = if ultima == "/" {
            format!("/?app={flag}")
        } else {
            format!("{ultima}{}", if ultima.contains('?') { format!("&app={flag}") } else { format!("?app={flag}") })
        };
        /* path già validato in ultima_pagina */
        WebviewUrl::External(format!("{SITE}{path}").parse().expect("url sito"))
    } else {
        let avvio = if ultima == "/" {
            "index.html".to_string()
        } else {
            format!("index.html?p={ultima}")
        };
        WebviewUrl::App(avvio.into())
    };
    let b = WebviewWindowBuilder::new(app, "main", url);
    #[cfg(windows)]
    let b = b.additional_browser_args(ARGOMENTI_WEBVIEW);
    /* barra personalizzata (dalla 0.6.1): niente barra di sistema, la disegna BARRA_JS.
       Su Mac restano i semafori veri sopra il sito (titolo nascosto); su Windows/Linux finestra senza bordi. */
    #[cfg(target_os = "macos")]
    let b = b.title_bar_style(tauri::TitleBarStyle::Overlay).hidden_title(true);
    #[cfg(not(target_os = "macos"))]
    let b = b.decorations(false).shadow(true);
    let w = b
        .title("Vinili")
        .inner_size(1280.0, 820.0)
        .min_inner_size(900.0, 600.0)
        .background_color(tauri::window::Color(0x0e, 0x09, 0x06, 0xff))
        .visible(!std::env::args().any(|a| a == "--nascosta") || kiosk)
        .fullscreen(kiosk)
        .skip_taskbar(kiosk)
        .initialization_script(BRIDGE_JS)
        .initialization_script(format!(
            "window.__vcDesktopVersion={:?};window.__vcDesktopOs={:?};window.__vcDesktopKiosk={};",
            app.package_info().version.to_string(),
            std::env::consts::OS,
            kiosk
        ))
        .initialization_script(BARRA_JS)
        /* cintura: su Windows a volte gli init script non restano sulla pagina del sito */
        .on_page_load(|window, payload| {
            if payload.event() != PageLoadEvent::Finished {
                return;
            }
            if window.label() != "main" {
                return;
            }
            let _ = window.eval(BRIDGE_JS);
            let _ = window.eval(format!(
                "window.__vcDesktopVersion=window.__vcDesktopVersion||{:?};window.__vcDesktopOs=window.__vcDesktopOs||{:?};",
                window.app_handle().package_info().version.to_string(),
                std::env::consts::OS,
            ));
            let _ = window.eval(BARRA_JS);
        })
        .on_navigation(move |u| {
            if is_inside(u) {
                return true;
            }
            /* file creati dalla pagina (immagini del Rewind, esportazioni): sono download, restano qui
               e li salva l'app; prima finivano al browser, che non li apre, e non si scaricava niente */
            if u.scheme() == "blob" || u.scheme() == "data" {
                return true;
            }
            /* tutto il resto (YouTube, Twitch, social…) nel browser */
            let _ = handle.opener().open_url(u.as_str(), None::<&str>);
            false
        })
        .build()?;
    /* cintura+bretelle: anche se window-state aveva salvato decorations/fullscreen */
    #[cfg(not(target_os = "macos"))]
    {
        let _ = w.set_decorations(false);
    }
    if !kiosk {
        let _ = w.set_fullscreen(false);
    }
    /* ripeti la barra per un po' dopo l'avvio: Next può montare dopo Finished */
    let ripeti = w.clone();
    tauri::async_runtime::spawn(async move {
        for _ in 0..20 {
            tokio::time::sleep(std::time::Duration::from_millis(500)).await;
            let _ = ripeti.eval(BARRA_JS);
        }
    });
    Ok(w)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        /* una sola app aperta: riaprirla porta davanti quella che c'è (e passa i link viniliecaffe://) */
        .plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
            show_main(app);
            if let Some(link) = argv.iter().find(|a| a.starts_with("viniliecaffe://")) {
                open_deep_link(app, link);
            }
        }))
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_opener::init())
        /* Non ripristinare decorations né fullscreen: altrimenti resti bloccato a tutto
           schermo / con la barra Windows sopra la nostra. */
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_state_flags(
                    tauri_plugin_window_state::StateFlags::all()
                        & !tauri_plugin_window_state::StateFlags::DECORATIONS
                        & !tauri_plugin_window_state::StateFlags::FULLSCREEN,
                )
                /* PiP / lettore / menu: mai ripristinare size (il PiP restava 1280×720). */
                .with_denylist(&[film_pip::ETICHETTA, lettore::ETICHETTA, menu::ETICHETTA])
                .build(),
        )
        .plugin(tauri_plugin_autostart::init(MacosLauncher::LaunchAgent, Some(vec!["--nascosta"])))
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, sc, ev| {
                    if ev.state() != ShortcutState::Pressed {
                        return;
                    }
                    gestisci_scorciatoia(app, sc);
                })
                .build(),
        )
        .manage(presenza::avvia())
        .manage(download::StatoDownload(Mutex::new(download::Stato {
            percentuale: -1,
            ..Default::default()
        })))
        .invoke_handler(tauri::generate_handler![
            set_unread,
            notify,
            open_external,
            set_activity,
            media_state,
            media_stato,
            media_toggle,
            apri_app,
            apri_lettore,
            lettore_chiudi,
            apri_film_pip,
            film_pip_chiudi,
            film_pip_trascina,
            film_pip_alterna_misura,
            film_pip_imposta_misura,
            film_pip_e_grande,
            film_pip_aperto,
            media_volume,
            media_mute,
            media_seek,
            apri_discord,
            salva_media,
            salva_bytes,
            crash_precedente,
            schermo_intero,
            stato_aggiornamento,
            apri_store,
            menu_stato,
            menu_azione,
            menu_misura,
            menu_chiudi,
            finestra,
            finestra_stato
        ])
        .setup(|app| {
            let handle = app.handle().clone();
            /* dopo l'aggiornamento al nome «Vinili» l'eseguibile sta in un'altra cartella: «Avvia con Windows» lo segue */
            avvio_windows::ripara_percorso();
            app.manage(StatoPreferenze(Mutex::new(preferenze::carica(&handle))));
            /* errore grave: si scrive su file (versione, sistema, punto del codice) e alla prossima apertura
               il sito lo manda nel log, così si vede senza aspettare che qualcuno lo segnali */
            if let Some(f) = file_crash(&handle) {
                let versione = handle.package_info().version.to_string();
                std::panic::set_hook(Box::new(move |info| {
                    let testo = format!(
                        "versione {versione} · {} {} · {}",
                        std::env::consts::OS,
                        std::env::consts::ARCH,
                        info.to_string().chars().take(1200).collect::<String>()
                    );
                    if let Some(d) = f.parent() {
                        let _ = std::fs::create_dir_all(d);
                    }
                    let _ = std::fs::write(&f, testo);
                }));
            }
            create_main_window(&handle)?;
            /* barra delle applicazioni: tasti sotto l'anteprima e menu col tasto destro */
            barra::installa(&handle);
            /* aperta da un link viniliecaffe:// o dal menu della barra ad app chiusa */
            if let Some(link) = std::env::args().find(|a| a.starts_with("viniliecaffe://")) {
                open_deep_link(&handle, &link);
            }

            /* scorciatoie globali (se un altro programma le usa già, si va avanti senza) */
            registra_scorciatoie(&handle);

            /* link viniliecaffe:// (registrati anche quando si prova senza installabile) */
            /* (dallo Store li registra il pacchetto) */
            #[cfg(windows)]
            if !store::da_store() {
                let _ = app.deep_link().register_all();
            }
            let dl = handle.clone();
            app.deep_link().on_open_url(move |event| {
                if let Some(u) = event.urls().first() {
                    open_deep_link(&dl, u.as_str());
                }
            });

            /* icona vicino all'orologio */
            let icona = TrayIconBuilder::with_id(TRAY_ID)
                .icon(app.default_window_icon().cloned().expect("icona dell'app"))
                .tooltip("Vinili")
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| on_menu(app, event.id.as_ref()))
                .on_tray_icon_event(|tray, event| match event {
                    TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } => {
                        menu::chiudi(tray.app_handle());
                        show_main(tray.app_handle());
                    }
                    /* Windows: tasto destro → il menu dell'app, nello stile del sito */
                    #[cfg(windows)]
                    TrayIconEvent::Click { button: MouseButton::Right, button_state: MouseButtonState::Up, position, .. } => {
                        menu::apri(tray.app_handle(), position.x, position.y);
                    }
                    _ => {}
                });
            #[cfg(not(windows))]
            let icona = icona.menu(&build_tray_menu(&handle)?);
            icona.build(app)?;

            /* il menu dell'icona pronto da subito: il primo tasto destro lo apre al volo */
            #[cfg(windows)]
            menu::prepara(&handle);
            /* dallo Store: avviso finché non installi la versione nuova */
            aggiornamenti::segui_store(handle.clone());
            /* aggiornamenti: un controllo poco dopo l'avvio, poi ogni 6 ore (dallo Store aggiorna lo Store) */
            let up = handle.clone();
            if !store::da_store() {
            tauri::async_runtime::spawn(async move {
                tokio_sleep(20).await;
                loop {
                    aggiornamenti::controlla(up.clone(), false);
                    tokio_sleep(6 * 60 * 60).await;
                }
            });
            }
            Ok(())
        })
        .on_window_event(|window, event| match event {
            /* chiudere la finestra la nasconde: l'app resta vicino all'orologio per le notifiche */
            WindowEvent::CloseRequested { api, .. } if window.label() == "main" => {
                api.prevent_close();
                let app = window.app_handle();
                if kiosk_attivo(app) {
                    let _ = window.set_fullscreen(true);
                    let _ = window.show();
                    let _ = window.set_focus();
                    return;
                }
                hide_main(app);
                /* con «Vinili Film» aperto non chiudiamo il film: serve a Discord */
                if !HIDE_HINT_SHOWN.swap(true, Ordering::Relaxed) {
                    let msg = if film_pip::aperta(app) {
                        "La finestra principale è nascosta; il PiP del film resta per Discord. Icona vicino all'orologio → Esci per spegnere tutto."
                    } else {
                        "La trovi vicino all'orologio: così ricevi le notifiche. Per chiuderla del tutto: tasto destro sull'icona → Esci."
                    };
                    notifiche::mostra(
                        app,
                        "Vinili è ancora aperta",
                        msg,
                        "/",
                        "sistema",
                        "",
                    );
                }
            }
            WindowEvent::Destroyed if window.label() == film_pip::ETICHETTA => {
                FILM_ESCI_ARMATO.store(false, Ordering::Relaxed);
                /* Avvisa la main: rimonta il film (X del PiP / chiudi OS). */
                if let Some(main) = window.app_handle().get_webview_window("main") {
                    let _ = main.eval(
                        "try{window.dispatchEvent(new CustomEvent('vc-film-pip-closed'))}catch(e){}",
                    );
                }
            }
            WindowEvent::Focused(true) if window.label() == "main" => riposo(window.app_handle(), false),
            /* il menu vicino all'orologio si chiude appena clicchi altrove */
            WindowEvent::Focused(false) if window.label() == menu::ETICHETTA => menu::perso_focus(window.app_handle()),
            _ => {}
        })
        .run(tauri::generate_context!())
        .expect("avvio di Vinili");
}

async fn tokio_sleep(secs: u64) {
    tokio::time::sleep(std::time::Duration::from_secs(secs)).await;
}

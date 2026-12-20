/**
 * Ponte con l'app per computer (DesktopApp, Electron): esiste solo dentro l'app, nel browser non fa niente.
 * L'app espone window.vcDesktop dal suo preload (setUnread, notify).
 */
type VcDesktop = {
  isDesktop: true;
  platform?: string;
  setUnread?: (n: number) => void;
  notify?: (payload: { title?: string; body?: string; path?: string; kind?: string; id?: string }) => void;
  /** dalla 0.3.2: apre il mini lettore dell'app (finestrella sempre in primo piano) */
  openMiniPlayer?: () => void;
  /** apre la finestra OS «Vinili Film» (Go Live Discord); può restituire Promise<boolean> */
  openFilmPip?: (url: string) => void | boolean | Promise<boolean>;
  closeFilmPip?: () => void;
  /** trascina la finestra PiP film (pointerdown sulla maniglia) */
  dragFilmPip?: () => void;
  /** alterna misura PiP film (piccolo ↔ grande) */
  toggleFilmPipSize?: () => boolean | Promise<boolean>;
  /** imposta misura PiP film: true = grande */
  setFilmPipSize?: (grande: boolean) => boolean | Promise<boolean>;
  /** true se il PiP film è in misura grande */
  filmPipIsLarge?: () => boolean | Promise<boolean>;
  /** true se la finestra OS PiP film è aperta */
  filmPipOpen?: () => boolean | Promise<boolean>;
  /** dalla 0.5.7: apre l'invito Discord */
  openDiscord?: () => void;
  /** dalla 0.5.7: salva un URL https in Downloads/Vinili */
  saveMedia?: (url: string, name?: string) => Promise<string | null>;
  /** dalla 0.5.7: salva bytes (base64) in Downloads/Vinili */
  saveBytes?: (name: string, b64: string) => Promise<string | null>;
  /** dalla 0.4.0: errore grave dell'app dall'ultima apertura (testo) o null */
  takeCrash?: () => Promise<string | null>;
  /** dalla 0.5.0: app del Microsoft Store con una versione nuova da installare */
  storeUpdate?: () => Promise<boolean>;
  /** dalla 0.5.0: apre l'app nel Microsoft Store (tasto «Aggiorna») */
  openStoreUpdate?: () => void;
  /** Discord Rich Presence «In vocale» */
  setVoicePresence?: (on: boolean, label?: string) => void;
  /** percorso pagina brano per «Apri scheda» dal mini lettore */
  setMusicPath?: (path: string) => void;
  sharePage?: () => Promise<boolean>;
};

function bridge(): VcDesktop | null {
  if (typeof window === "undefined") return null;
  const d = (window as unknown as { vcDesktop?: VcDesktop }).vcDesktop;
  return d && d.isDesktop ? d : null;
}

export function isDesktopApp(): boolean {
  return Boolean(bridge());
}

/**
 * Schermo intero finestra app (comando Tauri `schermo_intero`).
 * `true`/`false` forza; `null` alterna (come F11).
 * Con cinema CSS senza Fullscreen API HTML la titlebar resta: usa anche `desktopSetCinemaKiosk`.
 */
export function desktopSetFullscreen(on: boolean | null) {
  if (typeof window === "undefined") return;
  try {
    const core = (window as unknown as { __TAURI__?: { core?: { invoke?: (c: string, a?: object) => unknown } } }).__TAURI__?.core;
    if (typeof core?.invoke === "function") void core.invoke("schermo_intero", { on });
  } catch {
    /* ignore */
  }
}

/** Nasconde la titlebar custom dell’app (come kiosk / fullscreen HTML). */
export function desktopSetCinemaKiosk(on: boolean) {
  if (typeof window === "undefined") return;
  try {
    const w = window as Window & { __vcDesktopKiosk?: boolean; __vcTitlebarRemount?: () => void };
    w.__vcDesktopKiosk = on ? true : false;
    w.__vcTitlebarRemount?.();
    window.dispatchEvent(new Event("resize"));
  } catch {
    /* ignore */
  }
}

/** Se l'app si era chiusa per un errore, lo manda nel log del sito (una volta). */
export async function desktopReportCrash(report: (kind: string, message: string, detail?: Record<string, unknown>) => void) {
  const d = bridge();
  if (typeof d?.takeCrash !== "function") return;
  try {
    const testo = await d.takeCrash();
    if (!testo) return;
    const w = window as Window & { __vcDesktopVersion?: string; __vcDesktopOs?: string };
    report("desktop-crash", String(testo).slice(0, 400), { versione: w.__vcDesktopVersion, sistema: w.__vcDesktopOs, completo: testo });
  } catch {
    /* ignore */
  }
}

/** App del Microsoft Store: c'è una versione nuova? Segue i cambi (evento dell'app) finché la pagina è aperta. */
export function watchDesktopStoreUpdate(cb: (nuova: boolean) => void): () => void {
  const d = bridge();
  if (typeof d?.storeUpdate !== "function") return () => {};
  let alive = true;
  d.storeUpdate()
    .then((v) => alive && cb(Boolean(v)))
    .catch(() => {});
  const on = (e: Event) => cb(Boolean((e as CustomEvent).detail));
  window.addEventListener("vc-desktop-update", on);
  return () => {
    alive = false;
    window.removeEventListener("vc-desktop-update", on);
  };
}

export function desktopOpenStoreUpdate() {
  try {
    bridge()?.openStoreUpdate?.();
  } catch {
    /* ignore */
  }
}

/** L'app per computer ha il suo mini lettore? */
export function desktopHasMiniPlayer(): boolean {
  return typeof bridge()?.openMiniPlayer === "function";
}

/** Apre il mini lettore dell'app; false se non c'è (sito nel browser o app vecchia). */
export function desktopOpenMiniPlayer(): boolean {
  const d = bridge();
  if (typeof d?.openMiniPlayer !== "function") return false;
  try {
    d.openMiniPlayer();
    return true;
  } catch {
    return false;
  }
}

/** Finestra «Vinili Film» a parte (taskbar / Discord Applicazioni). */
export function desktopHasFilmPip(): boolean {
  return typeof bridge()?.openFilmPip === "function";
}

/** `true` solo se l’app conferma che il PiP OS è aperto. */
export async function desktopOpenFilmPip(url: string): Promise<boolean> {
  const d = bridge();
  if (typeof d?.openFilmPip !== "function") return false;
  try {
    const r = await Promise.resolve(d.openFilmPip(url));
    return r !== false && r !== null && r !== undefined;
  } catch {
    return false;
  }
}

export function desktopCloseFilmPip(): boolean {
  const d = bridge();
  if (typeof d?.closeFilmPip !== "function") return false;
  try {
    d.closeFilmPip();
    return true;
  } catch {
    return false;
  }
}

/** Inizia il drag della finestra PiP (chiamare su pointerdown della maniglia). */
export function desktopDragFilmPip(): boolean {
  const d = bridge();
  if (typeof d?.dragFilmPip === "function") {
    try {
      d.dragFilmPip();
      return true;
    } catch {
      /* ignore */
    }
  }
  /* fallback: comando Tauri diretto (webview PiP con bridge) */
  try {
    const core = (window as unknown as { __TAURI__?: { core?: { invoke?: (c: string) => unknown } } }).__TAURI__?.core;
    if (typeof core?.invoke === "function") {
      void core.invoke("film_pip_trascina");
      return true;
    }
  } catch {
    /* ignore */
  }
  return false;
}

function tauriInvoke<T>(cmd: string): Promise<T | null> {
  try {
    const core = (window as unknown as { __TAURI__?: { core?: { invoke?: (c: string) => Promise<T> } } }).__TAURI__?.core;
    if (typeof core?.invoke === "function") return core.invoke(cmd).catch(() => null);
  } catch {
    /* ignore */
  }
  return Promise.resolve(null);
}

/** Alterna piccolo ↔ grande sul PiP film OS. `true` = ora è grande. */
export async function desktopToggleFilmPipSize(): Promise<boolean> {
  const d = bridge();
  if (typeof d?.toggleFilmPipSize === "function") {
    try {
      return Boolean(await Promise.resolve(d.toggleFilmPipSize()));
    } catch {
      /* fall through */
    }
  }
  const r = await tauriInvoke<boolean>("film_pip_alterna_misura");
  return Boolean(r);
}

/** Imposta misura esplicita (evita invertire se lo stato era fuori sync). `true` = grande. */
export async function desktopSetFilmPipSize(grande: boolean): Promise<boolean | null> {
  const d = bridge();
  if (typeof d?.setFilmPipSize === "function") {
    try {
      return Boolean(await Promise.resolve(d.setFilmPipSize(grande)));
    } catch {
      /* fall through */
    }
  }
  try {
    const core = (window as unknown as { __TAURI__?: { core?: { invoke?: (c: string, a?: object) => Promise<boolean> } } }).__TAURI__?.core;
    if (typeof core?.invoke === "function") {
      return Boolean(await core.invoke("film_pip_imposta_misura", { grande: Boolean(grande) }));
    }
  } catch {
    /* ignore */
  }
  return null;
}

export async function desktopFilmPipIsLarge(): Promise<boolean> {
  const d = bridge();
  if (typeof d?.filmPipIsLarge === "function") {
    try {
      return Boolean(await Promise.resolve(d.filmPipIsLarge()));
    } catch {
      /* fall through */
    }
  }
  const r = await tauriInvoke<boolean>("film_pip_e_grande");
  return Boolean(r);
}

/** true se la finestra OS «Vinili Film» esiste ed è visibile. */
export async function desktopFilmPipOpen(): Promise<boolean> {
  const d = bridge();
  if (typeof d?.filmPipOpen === "function") {
    try {
      return Boolean(await Promise.resolve(d.filmPipOpen()));
    } catch {
      /* fall through */
    }
  }
  const r = await tauriInvoke<boolean>("film_pip_aperto");
  return Boolean(r);
}

export function desktopOpenDiscord(): boolean {
  const d = bridge();
  if (typeof d?.openDiscord !== "function") return false;
  try {
    d.openDiscord();
    return true;
  } catch {
    return false;
  }
}

/** Pallino con il numero di notifiche non lette sull'icona dell'app (barra delle applicazioni e vicino all'orologio). */
export function desktopSetUnread(n: number) {
  try {
    bridge()?.setUnread?.(Math.max(0, Math.min(99, Math.floor(Number(n) || 0))));
  } catch {
    /* ignore */
  }
}

/** Discord Rich Presence «In vocale» (app desktop). */
export function desktopSetVoicePresence(on: boolean, label?: string) {
  try {
    bridge()?.setVoicePresence?.(!!on, String(label || "").slice(0, 80));
  } catch {
    /* ignore */
  }
}

/** Percorso pagina del brano in riproduzione (mini lettore → «Apri scheda»). */
export function desktopSetMusicPath(path: string) {
  try {
    const p = String(path || "").trim();
    if (!p.startsWith("/")) return;
    bridge()?.setMusicPath?.(p.slice(0, 200));
  } catch {
    /* ignore */
  }
}

/** Notifica di Windows; il clic riapre l'app sulla pagina indicata (percorso del sito, es. "/rewind/"). */
/** `kind`: tipo della notifica del sito (ticket, menzioni, voti…): nell'app decide suono e se mostrarla. */
/** `id`: notifica del sito; con l'id la notifica di Windows ha anche il tasto «Segna come letta». */
export function desktopNotify(title: string, body?: string, href?: string, kind?: string, id?: string) {
  const d = bridge();
  if (!d?.notify) return;
  let path = "/notifications/";
  try {
    if (href) {
      const u = new URL(href, window.location.origin);
      if (u.origin === window.location.origin) path = `${u.pathname}${u.search}`;
    }
  } catch {
    /* resta la pagina notifiche */
  }
  try {
    d.notify({
      title: String(title || "Vinili").slice(0, 120),
      body: String(body || "").slice(0, 300),
      path,
      kind: String(kind || ""),
      id: id ? String(id).slice(0, 80) : "",
    });
  } catch {
    /* ignore */
  }
}

/** La finestra dell'app non è davanti all'utente (nascosta vicino all'orologio, ridotta o dietro altre finestre). */
export function desktopWindowAway(): boolean {
  if (!isDesktopApp() || typeof document === "undefined") return false;
  return document.hidden || !document.hasFocus();
}

type SavePickerWindow = Window & {
  showSaveFilePicker?: (opts: {
    suggestedName?: string;
    types?: { description?: string; accept: Record<string, string[]> }[];
  }) => Promise<{ createWritable: () => Promise<{ write: (data: Blob) => Promise<void>; close: () => Promise<void> }> }>;
};

async function blobToBase64(blob: Blob): Promise<string> {
  const buf = await blob.arrayBuffer();
  const bytes = new Uint8Array(buf);
  let bin = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

/**
 * Nell'app per computer i download «classici» (link blob: con download) non partono: l'app li tratta
 * come link esterni. Qui il file si salva con la finestra «Salva con nome» di Windows; se non c'è,
 * l'immagine va negli appunti. Fuori dall'app non fa niente («unsupported»).
 * Dalla 0.5.7 prova prima la cartella Downloads/Vinili via saveBytes.
 */
export async function desktopSaveFile(blob: Blob, fileName: string): Promise<"saved" | "aborted" | "copied" | "unsupported"> {
  if (!isDesktopApp() || typeof window === "undefined") return "unsupported";
  const d = bridge();
  if (typeof d?.saveBytes === "function" && blob.size <= 35 * 1024 * 1024) {
    try {
      const b64 = await blobToBase64(blob);
      const path = await d.saveBytes(fileName, b64);
      if (path) return "saved";
    } catch {
      /* fallback picker */
    }
  }
  const w = window as SavePickerWindow;
  if (typeof w.showSaveFilePicker === "function") {
    try {
      const ext = (fileName.match(/\.[a-z0-9]+$/i)?.[0] || ".jpg").toLowerCase();
      const handle = await w.showSaveFilePicker({
        suggestedName: fileName,
        types: [{ description: "Immagine", accept: { [blob.type || "image/jpeg"]: [ext] } }],
      });
      const out = await handle.createWritable();
      await out.write(blob);
      await out.close();
      return "saved";
    } catch (err) {
      if ((err as { name?: string })?.name === "AbortError") return "aborted";
      /* finestra non disponibile: si prova con gli appunti */
    }
  }
  try {
    if (blob.type.startsWith("image/") && typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
      /* negli appunti le immagini vanno in PNG */
      const png = blob.type === "image/png" ? blob : await toPng(blob);
      await navigator.clipboard.write([new ClipboardItem({ "image/png": png })]);
      return "copied";
    }
  } catch {
    /* niente */
  }
  return "unsupported";
}

/** Scarica un URL https nella cartella Download dell'app. */
export async function desktopSaveMedia(url: string, name?: string): Promise<string | null> {
  const d = bridge();
  if (typeof d?.saveMedia !== "function") return null;
  try {
    return (await d.saveMedia(url, name)) || null;
  } catch {
    return null;
  }
}

async function toPng(blob: Blob): Promise<Blob> {
  const bmp = await createImageBitmap(blob);
  const c = document.createElement("canvas");
  c.width = bmp.width;
  c.height = bmp.height;
  c.getContext("2d")?.drawImage(bmp, 0, 0);
  return new Promise((ok, ko) => c.toBlob((b) => (b ? ok(b) : ko(new Error("png"))), "image/png"));
}

/**
 * Su telefono il menu Condividi del sistema va bene.
 * Su Windows PC → Discord spesso dice «copiato» senza mettere l'immagine: meglio gli appunti PNG.
 */
export function shouldUseOsFileShare(): boolean {
  if (typeof navigator === "undefined" || typeof navigator.share !== "function") return false;
  const ua = navigator.userAgent || "";
  if (/Android|iPhone|iPad|iPod/i.test(ua)) return true;
  return false;
}

/** Copia un'immagine negli appunti (PNG) — su Discord si incolla con Ctrl+V. */
export async function copyImageToClipboard(blob: Blob): Promise<boolean> {
  try {
    if (typeof ClipboardItem === "undefined" || !navigator.clipboard?.write) return false;
    const png = blob.type === "image/png" ? blob : await toPng(blob);
    await navigator.clipboard.write([new ClipboardItem({ "image/png": png })]);
    return true;
  } catch {
    return false;
  }
}

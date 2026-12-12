import { isDesktopApp } from "@/lib/desktop-app";
// Notifiche push del sito: un solo service worker (/sw.js, registrato da SwRegister) e le API del bot
// /webhooks/site-notifications/push/{vapid-public-key,subscribe,unsubscribe,test} (siteInAppNotificationsApi.ts).
// L'iscrizione si ripara da sola: a ogni apertura (PushSync) si controlla che esista, che usi la chiave
// del server e la si ri-registra sul server (che così sa che il dispositivo è vivo).
// I ticket le richiedono agli utenti (non allo staff) per aprirne uno.

// UN solo indirizzo per il service worker, usato anche da SwRegister: con due versioni diverse il browser
// sostituiva il SW a ogni visita (uno lo registrava la pagina, l'altro le notifiche) e le iscrizioni push ne soffrivano.
// Da cambiare solo qui quando serve forzare l'aggiornamento di sw.js.
export const SW_URL = "/sw.js?v=20261212pushEdge1";
const b64ToBytes = (b64: string) => {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
};

/** Edge vuole un ArrayBuffer “puro”, non una view su un buffer più grande. */
function vapidKeyForSubscribe(key: Uint8Array): BufferSource {
  const copy = new Uint8Array(key.byteLength);
  copy.set(key);
  return copy;
}

/* nell'app per computer le push del browser non ci sono (il servizio push di Edge incorporato non risponde e
   l'iscrizione resta appesa): lì le notifiche le manda l'app stessa come notifiche di Windows */
export const pushSupported = () =>
  typeof window !== "undefined" &&
  !isDesktopApp() &&
  "serviceWorker" in navigator &&
  "PushManager" in window &&
  "Notification" in window;

function deviceClass(): "phone" | "desktop" {
  return /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent) ? "phone" : "desktop";
}

const sameBytes = (a: ArrayBuffer | null | undefined, b: Uint8Array) => {
  if (!a) return false;
  const x = new Uint8Array(a);
  return x.length === b.length && x.every((v, i) => v === b[i]);
};

let vapidKeyCache: Uint8Array | null = null;
async function serverKey(): Promise<Uint8Array | null> {
  if (vapidKeyCache) return vapidKeyCache;
  const r = await fetch("/webhooks/site-notifications/push/vapid-public-key", { cache: "no-store" })
    .then((x) => x.json())
    .catch(() => null);
  if (!r?.publicKey) return null;
  vapidKeyCache = b64ToBytes(String(r.publicKey));
  return vapidKeyCache;
}

async function postSubscribe(token: string, sub: PushSubscription) {
  const r = await fetch("/webhooks/site-notifications/push/subscribe", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      subscription: sub.toJSON(),
      userAgent: navigator.userAgent,
      deviceClass: deviceClass(),
      standalone: window.matchMedia?.("(display-mode: standalone)")?.matches === true,
    }),
  }).catch(() => null);
  return Boolean(r?.ok);
}

async function postUnsubscribe(token: string, endpoint: string) {
  await fetch("/webhooks/site-notifications/push/unsubscribe", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ endpoint }),
  }).catch(() => null);
}

async function registration(): Promise<ServiceWorkerRegistration> {
  const reg = await navigator.serviceWorker.register(SW_URL, { scope: "/", updateViaCache: "none" });
  await navigator.serviceWorker.ready;
  /* Edge: subscribe fallisce se lo SW non è ancora active. */
  if (!reg.active) {
    await new Promise<void>((resolve) => {
      const worker = reg.installing || reg.waiting;
      if (!worker) {
        resolve();
        return;
      }
      if (worker.state === "activated") {
        resolve();
        return;
      }
      worker.addEventListener("statechange", () => {
        if (worker.state === "activated" || reg.active) resolve();
      });
      window.setTimeout(() => resolve(), 8000);
    });
  }
  return reg;
}

function pushErrMessage(err: unknown): string {
  const name = String((err as { name?: string })?.name || "");
  const msg = String((err as { message?: string })?.message || err || "");
  if (/NotAllowedError|denied|permission/i.test(name + msg)) {
    return "Permesso negato: in Edge/Chrome apri il lucchetto accanto all'indirizzo → Notifiche → Consenti, poi riprova.";
  }
  if (/AbortError|canceled|cancelled/i.test(name + msg)) {
    return "Attivazione annullata. Riprova dal pulsante «Attiva» (il browser deve mostrare il popup).";
  }
  if (/InvalidStateError|no active Service Worker|service worker/i.test(name + msg)) {
    return "Service worker non pronto. Ricarica la pagina e riprova ad attivare le notifiche.";
  }
  if (/AbortError|Registration failed|push service|GCM|FCM|WNS/i.test(name + msg)) {
    return "Il servizio push del browser non risponde (su Edge capita). Riprova, oppure usa Chrome. Controlla anche che Windows non blocchi le notifiche per Edge.";
  }
  return "Sincronizzazione delle notifiche non riuscita. Riprova, o usa Chrome.";
}

export async function pushIsOn(): Promise<boolean> {
  /* nell'app per computer le notifiche le manda l'app (notifiche di Windows): contano come attive */
  if (isDesktopApp()) return true;
  if (!pushSupported() || Notification.permission !== "granted") return false;
  const reg = await navigator.serviceWorker.getRegistration("/");
  return !!(await reg?.pushManager.getSubscription());
}

/**
 * Controlla l'iscrizione di questo dispositivo e la registra sul server. Ne crea una nuova solo se manca
 * (revocata dal browser) o usa un'altra chiave del server: rifarla a ogni giro cambierebbe indirizzo per niente.
 */
export async function syncPushSubscription(token: string): Promise<{ ok: boolean; message?: string }> {
  if (!token || !pushSupported()) return { ok: false, message: "Push non supportate." };
  if (Notification.permission !== "granted") return { ok: false, message: "Permesso notifiche assente." };
  if (navigator.onLine === false) return { ok: false, message: "Sei offline: le push si sincronizzano al ritorno online." };
  try {
    const key = await serverKey();
    if (!key) return { ok: false, message: "Notifiche push non configurate sul server." };
    const reg = await registration();
    let sub = await reg.pushManager.getSubscription();
    if (sub) {
      const existingKey = sub.options?.applicationServerKey;
      if (existingKey && !sameBytes(existingKey, key)) {
        await postUnsubscribe(token, sub.endpoint);
        await sub.unsubscribe().catch(() => false);
        sub = null;
      }
    }
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: vapidKeyForSubscribe(key),
      });
    }
    if (!(await postSubscribe(token, sub))) return { ok: false, message: "Salvataggio dell'iscrizione non riuscito." };
    return { ok: true };
  } catch (err) {
    return { ok: false, message: pushErrMessage(err) };
  }
}

/**
 * Va chiamata da un click (i browser chiedono il permesso solo dopo un gesto).
 * Importante: Niente setState / await PRIMA di chiamare questa funzione nel handler —
 * altrimenti Edge/Chrome non mostrano il popup e negano in silenzio.
 */
export async function enablePush(token: string): Promise<{ ok: boolean; message?: string }> {
  if (!pushSupported())
    return {
      ok: false,
      message: "Questo browser non supporta le notifiche push. Su iPhone aggiungi il sito alla schermata Home.",
    };

  /* Primo await = permesso: deve restare nel gesto utente (niente lavoro prima). */
  let perm: NotificationPermission = Notification.permission;
  if (perm !== "granted") {
    try {
      perm = await Notification.requestPermission();
    } catch (err) {
      return { ok: false, message: pushErrMessage(err) };
    }
  }
  if (perm !== "granted") {
    if (perm === "denied") {
      return {
        ok: false,
        message:
          "Notifiche bloccate per vinili.xyz: apri il lucchetto (o ⓘ) accanto all'indirizzo → Notifiche → Consenti, poi riprova.",
      };
    }
    return {
      ok: false,
      message: "Permesso non concesso. Se non è apparso il popup, riprova subito dopo il click su «Attiva».",
    };
  }
  const r = await syncPushSubscription(token);
  if (!r.ok) return { ok: false, message: r.message || "Non sono riuscito ad attivare le notifiche. Riprova, o usa Chrome." };
  return { ok: true };
}

/** Spegne le push su questo dispositivo (e lo toglie dal server). */
export async function disablePush(token: string): Promise<{ ok: boolean; message?: string }> {
  try {
    const reg = await navigator.serviceWorker.getRegistration("/");
    const sub = await reg?.pushManager.getSubscription();
    if (!sub) return { ok: true };
    await postUnsubscribe(token, sub.endpoint);
    await sub.unsubscribe();
    return { ok: true };
  } catch {
    return { ok: false, message: "Non sono riuscito a disattivare le notifiche. Riprova." };
  }
}

/** Notifica di prova a questo dispositivo: dimostra che tutta la catena (server → servizio push → telefono) funziona. */
export async function testPush(token: string): Promise<{ ok: boolean; message: string }> {
  const synced = await syncPushSubscription(token);
  if (!synced.ok) return { ok: false, message: synced.message || "Notifiche non attive su questo dispositivo." };
  const reg = await navigator.serviceWorker.getRegistration("/");
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return { ok: false, message: "Notifiche non attive su questo dispositivo." };
  const r = await fetch("/webhooks/site-notifications/push/test", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ endpoint: sub.endpoint }),
  })
    .then(async (x) => ({ status: x.status, data: (await x.json().catch(() => ({}))) as { ok?: boolean; error?: string; message?: string } }))
    .catch(() => null);
  if (!r) return { ok: false, message: "Server non raggiungibile. Riprova tra poco." };
  if (r.data?.ok) return { ok: true, message: "Inviata! Se non la vedi entro qualche secondo, controlla le notifiche del sito nelle impostazioni del dispositivo (e la modalità Full immersion)." };
  if (r.status === 429) return { ok: false, message: r.data?.message || "Aspetta qualche secondo e riprova." };
  if (r.data?.error === "endpoint_gone") return { ok: false, message: "Il servizio push ha rifiutato questo dispositivo: disattiva e riattiva le notifiche." };
  return { ok: false, message: "Invio non riuscito. Riprova tra poco." };
}

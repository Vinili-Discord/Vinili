/** Evento stagionale Star Wars — hub `/evento/` + sottopagine.
 *  Accesso: finestra pubblica (`EVENTO_PUBLIC_ENABLED` + dopo `EVENTO_PUBLIC_OPEN`).
 *  Niente anteprima High Staff — stessi orari per tutti.
 *  Pagine attività: calendariato a mezzogiorno Rome (allineato a starWarsEventCalendar).
 */

import { page } from "@/lib/site";
import type { StaffAccess } from "@/lib/staff";
import { adventSlotForRomeDate } from "@/lib/evento-avvento";

export const EVENTO_KICKER = "In una galassia lontana lontana";
export const EVENTO_BRAND = "Star Wars";

/**
 * Bypass chrome sito su /evento e /puzzle: navbar VC → nav evento + tema SW.
 * (Accesso pagine resta HS / finestra pubblica — questo è solo immersione UI.)
 */
export const EVENTO_CHROME_BYPASS = true;

/**
 * Master switch sito: con true la finestra pubblica si apre da sola
 * il 1° dic 12:00 Rome (`EVENTO_PUBLIC_OPEN`) e chiude il 28 feb 21:00.
 * Prima di quella data resta chiuso per tutti (anche High Staff).
 * Allineato a `starWarsEvent.publicEnabled` sul bot.
 */
export const EVENTO_PUBLIC_ENABLED = true;

/** Apertura pubblica evento (Rome): 1 dicembre 2026 12:00. */
export const EVENTO_PUBLIC_OPEN = {
  timeZone: "Europe/Rome",
  year: 2026,
  month: 12,
  day: 1,
  hour: 12,
  minute: 0,
} as const;

/** Chiusura totale evento (Rome): 28 febbraio 2027 21:00 — anche HS / nav / pagine. */
export const EVENTO_PUBLIC_CLOSE = {
  timeZone: "Europe/Rome",
  year: 2027,
  month: 2,
  day: 28,
  hour: 21,
  minute: 0,
} as const;

/** Fazioni smistamento — nomi EN allineati ai ruoli/canali Discord stagionali. */
export const EVENTO_FACTIONS = [
  {
    id: "repubblica",
    name: "Republic",
    blurb: "Order, senate and fleet of the Galactic Republic.",
  },
  {
    id: "separatisti",
    name: "Separatists",
    blurb: "Confederacy of Independent Systems.",
  },
] as const;

export type EventoFactionId = (typeof EVENTO_FACTIONS)[number]["id"];

export type EventoPageId =
  | "hub"
  | "fazione"
  | "classifiche"
  | "avvento"
  | "smistamento"
  | "accademia"
  | "gara"
  | "miniera"
  | "puzzle";

export type EventoNavItem = {
  id: EventoPageId;
  href: string;
  label: string;
  teaser: string;
  soon?: boolean;
  /** Visibile/aperta dopo EVENTO_PUBLIC_OPEN. */
  publicFromOpen?: boolean;
  /** Se true, richiede anche la finestra feature (mezzogiorno). */
  featureGated?: boolean;
  /** Voce sotto dropdown “Eventi” (Accademia/Gara/Miniera/Puzzle). */
  eventiMenu?: boolean;
};

/** Finestre Rome `YYYY-MM-DDTHH:mm` — end esclusivo; null = non chiude. */
type FeatureWindow = { start: string; end: string | null };

const FEATURE_WINDOWS: Partial<Record<EventoPageId, FeatureWindow[]>> = {
  smistamento: [{ start: "2026-12-01T12:00", end: "2027-02-28T21:00" }],
  hub: [{ start: "2026-12-01T00:00", end: "2027-02-28T21:00" }],
  fazione: [{ start: "2026-12-01T00:00", end: "2027-02-28T21:00" }],
  classifiche: [{ start: "2026-12-01T00:00", end: "2027-02-28T21:00" }],
  gara: [{ start: "2026-12-04T12:00", end: "2026-12-09T12:00" }],
  miniera: [{ start: "2027-01-03T12:00", end: "2027-01-05T12:00" }],
  accademia: [
    { start: "2026-12-14T12:00", end: "2026-12-20T12:00" },
    { start: "2027-01-13T12:00", end: "2027-01-22T12:00" },
  ],

  puzzle: [{ start: "2027-02-03T12:00", end: "2027-02-08T12:00" }],
};

/** Href tab hub evento (`/evento/` o `/evento/?t=…`). */
export function eventoTabHref(id: EventoPageId): string {
  if (id === "hub" || id === "avvento" || id === "smistamento") return page("/evento/");
  return page(`/evento/?t=${id}`);
}

/** Nav hub evento (tutto su `/evento/?t=`, puzzle incluso; non in menu Giochi).
 *  Smistamento non è più una voce: obbligatorio all’ingresso hub. */
export const EVENTO_NAV: EventoNavItem[] = [
  {
    id: "hub",
    href: eventoTabHref("hub"),
    label: "Hub",
    teaser:
      "Il ponte della tua nave ammiraglia dove controllare il tuo profilo, inventario, collezioni e il calendario degli eventi.",
    publicFromOpen: true,
  },
  {
    id: "fazione",
    href: eventoTabHref("fazione"),
    label: "Sala di guerra",
    teaser: "Sala di guerra: caveau, hangar, ranghi e registro battaglie.",
    publicFromOpen: true,
  },
  {
    id: "classifiche",
    href: eventoTabHref("classifiche"),
    label: "Classifiche",
    teaser: "Ologrammi di tutte le classifiche disponibili dell’evento.",
    publicFromOpen: true,
  },
  /* Dropdown Eventi: Accademia prima (attiva ora), poi le altre in ordine di sblocco. */
  {
    id: "accademia",
    href: eventoTabHref("accademia"),
    label: "Accademia militare",
    teaser: "Prova a tempo per allenare mira e reazione in campo. Puoi fare un addestramento ogni 4 ore.",
    publicFromOpen: true,
    featureGated: true,
    eventiMenu: true,
  },
  {
    id: "gara",
    href: eventoTabHref("gara"),
    label: "Podracing Championship",
    teaser: "Mos Espa ti aspetta. Scegli il pilota e punta a vincere il Gran Premio di Tatooine.",
    publicFromOpen: true,
    featureGated: true,
    eventiMenu: true,
  },
  {
    id: "miniera",
    href: eventoTabHref("miniera"),
    label: "Estrazione Kyber",
    teaser: "Scava nei geodi di Ilum alla ricerca di cristalli Kyber.",
    publicFromOpen: true,
    featureGated: true,
    eventiMenu: true,
  },
  {
    id: "puzzle",
    href: eventoTabHref("puzzle"),
    label: "Puzzle galattico",
    teaser:
      "Ricomponi le rappresentazioni artistiche galattiche in 6 difficoltà differenti. Meno tempo ci impieghi, maggiore sarà il premio.",
    publicFromOpen: true,
    featureGated: true,
    eventiMenu: true,
  },
];

export const EVENTO_PATHS = [page("/evento/")];


export function eventoPageMeta(id: EventoPageId) {
  const item = EVENTO_NAV.find((n) => n.id === id) || EVENTO_NAV[0]!;
  return {
    path: item.href,
    title: item.id === "hub" ? `Evento ${EVENTO_BRAND}` : item.label,
    description: item.teaser,
  };
}

export function isEventoHighStaff(
  access: Pick<StaffAccess, "isHighStaff" | "canManage"> & { highStaff?: boolean } | null | undefined,
): boolean {
  if (!access) return false;
  return Boolean(access.isHighStaff || access.canManage || access.highStaff);
}

function romeStamp(now = new Date()): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: EVENTO_PUBLIC_OPEN.timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    })
      .formatToParts(now)
      .filter((p) => p.type !== "literal")
      .map((p) => [p.type, p.value]),
  ) as Record<string, string>;
  const hour = parts.hour === "24" ? "00" : parts.hour;
  return `${parts.year}-${parts.month}-${parts.day}T${hour}:${parts.minute}`;
}

function eventoCloseStamp(): string {
  return `${EVENTO_PUBLIC_CLOSE.year}-${String(EVENTO_PUBLIC_CLOSE.month).padStart(2, "0")}-${String(EVENTO_PUBLIC_CLOSE.day).padStart(2, "0")}T${String(EVENTO_PUBLIC_CLOSE.hour).padStart(2, "0")}:${String(EVENTO_PUBLIC_CLOSE.minute).padStart(2, "0")}`;
}

function eventoOpenStamp(): string {
  return `${EVENTO_PUBLIC_OPEN.year}-${String(EVENTO_PUBLIC_OPEN.month).padStart(2, "0")}-${String(EVENTO_PUBLIC_OPEN.day).padStart(2, "0")}T${String(EVENTO_PUBLIC_OPEN.hour).padStart(2, "0")}:${String(EVENTO_PUBLIC_OPEN.minute).padStart(2, "0")}`;
}

/** Stagione evento ancora attiva (prima della chiusura 28 feb 21:00 Rome). */
export function isEventoSeasonOpen(now = new Date()): boolean {
  return romeStamp(now) < eventoCloseStamp();
}

/** Ore dopo la chiusura in cui le classifiche restano visibili (allineato a site-api). */
export const EVENTO_CLASSIFICHE_GRACE_HOURS = 24;

function eventoClassificheGraceEndStamp(): string {
  const c = EVENTO_PUBLIC_CLOSE;
  const d = new Date(Date.UTC(c.year, c.month - 1, c.day, c.hour, c.minute) + EVENTO_CLASSIFICHE_GRACE_HOURS * 3_600_000);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}T${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
}

/** Evento chiuso ma classifiche ancora consultabili (24 ore dopo la chiusura). */
export function isEventoClassificheGraceOpen(now = new Date()): boolean {
  if (isEventoSeasonOpen(now)) return false;
  return romeStamp(now) < eventoClassificheGraceEndStamp();
}

/**
 * Immersione UI SW (token/hero/chrome): dall’apertura Rome (1 dic 12:00) fino alla chiusura stagione.
 * Allineata alla finestra pubblica (niente anteprima HS).
 */
export function isEventoImmersionActive(now = new Date()): boolean {
  if (!isEventoSeasonOpen(now)) return false;
  return romeStamp(now) >= eventoOpenStamp();
}

/** Pubblico solo se master switch ON + dopo il 1° dic 12:00 Rome e prima della chiusura. */
export function isEventoPublicWindowOpen(now = new Date()): boolean {
  if (!EVENTO_PUBLIC_ENABLED) return false;
  if (!isEventoSeasonOpen(now)) return false;
  return romeStamp(now) >= eventoOpenStamp();
}

/** Avvento solo 1–25 dic 2026 (Rome). Dal 26 sparisce da nav e pagine. */
export function isEventoAvventoSeasonOpen(now = new Date()): boolean {
  return adventSlotForRomeDate(now) != null;
}

/** Dal 26 dic 2026 (Rome) l’avvento è chiuso per tutti. */
export function isEventoAvventoEnded(now = new Date()): boolean {
  const stamp = romeStamp(now).slice(0, 10);
  return stamp >= "2026-12-26";
}

/**
 * Hub: avvento + switcher.
 * - 1–25 dic: sì
 * - fuori stagione avvento: no
 */
export function canShowEventoAvventoOnHub(
  _access?: Pick<StaffAccess, "isHighStaff" | "canManage"> & { highStaff?: boolean } | null,
  now = new Date(),
): boolean {
  if (isEventoAvventoEnded(now)) return false;
  return isEventoAvventoSeasonOpen(now);
}

/** Feature calendar (mezzogiorno) — hub/fazione fino a chiusura evento; avvento solo in stagione. */
export function isEventoFeatureUnlocked(pageId: EventoPageId, now = new Date()): boolean {
  if (!isEventoSeasonOpen(now)) return false;
  if (pageId === "avvento") return isEventoAvventoSeasonOpen(now);
  const windows = FEATURE_WINDOWS[pageId];
  if (!windows?.length) return pageId === "hub" || pageId === "fazione";
  const stamp = romeStamp(now);
  return windows.some((w) => stamp >= w.start && (w.end == null || stamp < w.end));
}

/** Feature già conclusa (niente blur: sparisce dal menu). Prima dell’apertura → false. */
export function isEventoFeatureEnded(pageId: EventoPageId, now = new Date()): boolean {
  if (!isEventoSeasonOpen(now)) return true;
  if (pageId === "avvento") return isEventoAvventoEnded(now);
  const windows = FEATURE_WINDOWS[pageId];
  if (!windows?.length) return false;
  const stamp = romeStamp(now);
  const activeOrUpcoming = windows.some((w) => w.end == null || stamp < w.end);
  return !activeOrUpcoming;
}

export function isEventoPagePublic(pageId: EventoPageId): boolean {
  const item = EVENTO_NAV.find((n) => n.id === pageId);
  return Boolean(item?.publicFromOpen);
}

/**
 * Stessi orari per tutti: finestra evento + pagina public + feature calendar sbloccata.
 * Nessuna anteprima High Staff.
 */
export function canAccessEventoPage(
  pageId: EventoPageId,
  _access?: Pick<StaffAccess, "isHighStaff" | "canManage"> & { highStaff?: boolean } | null,
  now = new Date(),
): boolean {
  /* Chiusura totale 28 feb 21:00 — solo le classifiche restano 24 ore. */
  if (!isEventoSeasonOpen(now)) return pageId === "classifiche" && isEventoClassificheGraceOpen(now);
  if (pageId === "avvento") {
    if (isEventoAvventoEnded(now)) return false;
    if (!isEventoAvventoSeasonOpen(now)) return false;
  }
  if (!isEventoPublicWindowOpen(now)) return false;
  if (!isEventoPagePublic(pageId)) return false;
  return isEventoFeatureUnlocked(pageId, now);
}

/** Voce menu sito: SOON finché non è aperta la finestra pubblica. */
export function canSeeEventoInNav(
  _access?: Pick<StaffAccess, "isHighStaff" | "canManage"> & { highStaff?: boolean } | null,
  now = new Date(),
): boolean {
  if (!isEventoSeasonOpen(now)) return isEventoClassificheGraceOpen(now);
  return isEventoPublicWindowOpen(now);
}

export type EventoNavItemView = EventoNavItem & { locked: boolean };

/** Tutte le voci evento: blur se non ancora aperte; spariscono a fine finestra. */
export function eventoNavForViewer(
  _access?: Pick<StaffAccess, "isHighStaff" | "canManage"> & { highStaff?: boolean } | null,
  now = new Date(),
): EventoNavItemView[] {
  if (!isEventoSeasonOpen(now)) {
    return isEventoClassificheGraceOpen(now)
      ? EVENTO_NAV.filter((item) => item.id === "classifiche").map((item) => ({ ...item, locked: false }))
      : [];
  }
  const pub = isEventoPublicWindowOpen(now);
  return EVENTO_NAV.map((item) => {
    const unlocked = pub && isEventoPagePublic(item.id) && isEventoFeatureUnlocked(item.id, now);
    return { ...item, locked: !unlocked };
  }).filter((item) => {
    if (isEventoFeatureEnded(item.id, now)) return false;
    if (!pub) return false;
    if (!item.publicFromOpen) return false;
    return true;
  });
}

/** Hub (+ eventuali voci top-level, senza dropdown Eventi). */
export function eventoPrimaryNavForViewer(
  access: Pick<StaffAccess, "isHighStaff" | "canManage"> & { highStaff?: boolean } | null | undefined,
  now = new Date(),
): EventoNavItemView[] {
  return eventoNavForViewer(access, now).filter((item) => !item.eventiMenu);
}

/** Accademia / Gara / Miniera / Puzzle → dropdown “Eventi”.
 *  Attive (sbloccate) sempre in cima; SOON dopo. */
export function eventoEventiNavForViewer(
  access: Pick<StaffAccess, "isHighStaff" | "canManage"> & { highStaff?: boolean } | null | undefined,
  now = new Date(),
): EventoNavItemView[] {
  const items = eventoNavForViewer(access, now).filter((item) => item.eventiMenu);
  return items.slice().sort((a, b) => Number(a.locked) - Number(b.locked));
}

// Candidature (Staffer Discord / Partner Manager / Blogger / Helper MC) e appelli (unban / unmute).
// Domande: copia di candidatureApplicationsCatalog.ts (il bot rifiuta campi mancanti).
// Se l'API è spenta nel .env del bot risponde 503 "candidature_http_disabled": va mostrato come "chiuso", non come errore.

export type RoleType = "helper" | "partnermanager" | "blogger" | "mchelper";
export type Question = {
  id: string;
  text: string;
  placeholder?: string;
  kind: "short" | "paragraph" | "choice" | "multi_choice";
  hint?: string;
  options?: { value: string; label: string }[];
};

/** Allineato a PARTNER_MANAGER_PROGRAM_ENABLED / kill-switch bot. */
export const PARTNER_MANAGER_CANDIDATURE_ENABLED = false;

const opts = (...v: string[]) => v.map((x) => ({ value: x, label: x }));

const ALL_ROLES: { id: RoleType; label: string; questions: Question[] }[] = [
  {
    id: "helper",
    label: "Staffer",
    questions: [
      { id: "id_discord", text: "ID Discord", kind: "short" },
      { id: "eta", text: "Età", placeholder: "Scrivi la tua età", kind: "short" },
      { id: "tos_linee_guida", text: "Cosa sono i Termini di servizio e le linee guida di Discord?", kind: "paragraph" },
      {
        id: "motivo_candidatura",
        text: "Cosa saresti disposto a fare per sostenere il server?",
        kind: "multi_choice",
        hint: "Puoi sceglierne più di una.",
        options: opts("Facendo attività vocale", "Scrivendo nei canali", "Pensando a eventi per il server", "Giveaway di Nitro, decorazioni o altro", "Boostando il server", "Aiutando economicamente il server"),
      },
      { id: "gestione_community", text: "Se hai già gestito community su Discord, di cosa si occupavano (anime, giochi, musica, sport…)?", kind: "paragraph" },
      { id: "staff_altri_server", text: "Fai già parte dello staff di altri server? Se sì, quali?", kind: "paragraph" },
      { id: "comandi_dyno", text: "Quali sono, secondo te, i comandi di moderazione più importanti?", kind: "paragraph" },
      { id: "gestione_discussione", text: "Come ti comporti se due utenti litigano in una chat o in vocale?", kind: "paragraph" },
      { id: "vocale", text: "Puoi stare in vocale? E se sì, puoi anche parlare?", kind: "choice", options: opts("Sì", "No") },
      { id: "definizione_caps_wall_of_text", text: "Cosa si intende per «caps» e per «wall of text»?", kind: "paragraph" },
      { id: "definizione_flood_spam", text: "Che differenza c’è fra flood e spam?", kind: "paragraph" },
      { id: "compito_staffer", text: "Secondo te, che cosa fa chi è nello staff?", kind: "paragraph" },
      { id: "caratteristiche_vinili_caffe", text: "Come descriveresti Vinili a chi non lo conosce? Cosa lo rende diverso dagli altri server?", kind: "paragraph" },
      { id: "valutazione_abilita_staffer", text: "Come valuti le tue capacità come membro dello staff?", kind: "choice", options: opts("Pessime", "Scarse", "Buone", "Eccellenti") },
      { id: "motivi_candidatura", text: "Perché dovremmo scegliere te? Dacci due motivi.", kind: "paragraph" },
      {
        id: "fascia_oraria_disponibilita",
        text: "In quale fascia oraria sei solitamente disponibile su discord?",
        kind: "multi_choice",
        hint: "Puoi sceglierne più di una.",
        options: opts("Mattino (07:00 - 12:30)", "Pomeriggio (12:30 - 18:30)", "Sera (18:30 - 00:00)", "Notte (00:00 - 07:00)"),
      },
      { id: "tempo_dedicato_server", text: "Quanto tempo riesci a dedicare giornalmente al server?", kind: "choice", options: opts("Da 1 a 3 ore", "Da 3 a 5 ore", "Da 5 a 8 ore", "8+ ore") },
    ],
  },
  {
    id: "partnermanager",
    label: "Partner Manager",
    questions: [
      { id: "id_discord", text: "ID Discord", kind: "short" },
      { id: "partnership_tra_server", text: "Descrivi brevemente come si effettua una partnership tra server", kind: "paragraph" },
      { id: "partner_giorno", text: "Quante partner fai al giorno?", kind: "choice", options: [{ value: "-15", label: "15-" }, { value: "15+", label: "15+" }] },
      { id: "staff_altri_server", text: "Hai già questo ruolo in altri server? Se sì, quali?", placeholder: "Indica quali server", kind: "paragraph" },
    ],
  },
  {
    id: "blogger",
    label: "Blogger",
    questions: [
      { id: "id_discord", text: "ID Discord", kind: "short" },
      { id: "eta", text: "Età", placeholder: "Scrivi la tua età", kind: "short" },
      {
        id: "topic_blog",
        text: "Di quali argomenti vorresti scrivere?",
        kind: "multi_choice",
        hint: "Puoi sceglierne più di una.",
        options: opts("Anime & Manga", "Lettura", "Scrittura", "Film & Serie TV", "Sport", "Musica", "Gaming", "Disegno", "Cucina", "Fotografia"),
      },
      { id: "scelta_argomento", text: "Come scegli l’argomento di un articolo?", kind: "paragraph" },
      { id: "flusso_lavoro", text: "Come lo scrivi, dall’idea alla pubblicazione?", kind: "paragraph" },
      { id: "fonti", text: "Quali fonti usi, e quante?", kind: "paragraph" },
      { id: "info_poco_chiare", text: "Come ti comporti quando trovi informazioni ridotte, contrastanti o poco chiare?", kind: "paragraph" },
      { id: "articolo_corretto_mediocre", text: "Cosa distingue, per te, un buon articolo da uno mediocre?", kind: "paragraph" },
      { id: "esempio_articolo", text: "Fai un esempio di articolo riguardante il topic per cui ti candidi.", kind: "paragraph" },
      { id: "notizia_popolare", text: "Se una notizia è molto popolare ma poco rilevante, la sceglieresti comunque? Motiva la risposta.", kind: "paragraph" },
    ],
  },
  {
    id: "mchelper",
    label: "Helper",
    questions: [
      { id: "id_discord", text: "ID Discord", kind: "short" },
      { id: "eta", text: "Età", placeholder: "Scrivi la tua età", kind: "short" },
      { id: "nick_minecraft", text: "Qual è il tuo nickname Minecraft (Java)?", placeholder: "Es. Steve_123", kind: "short" },
      { id: "esperienza_mc", text: "Da quanto giochi a Minecraft e su che tipo di server (Survival, RPG, Skyblock…)?", kind: "paragraph" },
      { id: "staff_altri_server", text: "Hai già fatto parte dello staff di altri server Minecraft? Se sì, quali e con quale ruolo?", kind: "paragraph" },
      { id: "cheat_client", text: "Cosa faresti se sospettassi che un giocatore stia usando un cheat client?", kind: "paragraph" },
      { id: "grief_furto", text: "Come gestisci un caso di grief o furto segnalato da un giocatore?", kind: "paragraph" },
      { id: "comandi_moderazione", text: "Quali sono, secondo te, i comandi di moderazione più importanti su un server Minecraft?", kind: "paragraph" },
      { id: "compito_staffer", text: "Secondo te, che cosa fa chi è nello staff Minecraft di Vinili?", kind: "paragraph" },
      { id: "caratteristiche_server", text: "Come descriveresti il Survival RPG di Vinili a chi non lo conosce?", kind: "paragraph" },
      { id: "valutazione_abilita_staffer", text: "Quanto valuti le tue abilità da Staffer Minecraft?", kind: "choice", options: opts("Pessime", "Scarse", "Buone", "Eccellenti") },
      { id: "motivi_candidatura", text: "Perché dovremmo scegliere te? Indica due motivi.", kind: "paragraph" },
      {
        id: "fascia_oraria_disponibilita",
        text: "In quale fascia oraria sei solitamente online su Minecraft?",
        kind: "multi_choice",
        hint: "Puoi sceglierne più di una.",
        options: opts("Mattino (07:00 - 12:30)", "Pomeriggio (12:30 - 18:30)", "Sera (18:30 - 00:00)", "Notte (00:00 - 07:00)"),
      },
      { id: "tempo_dedicato_server", text: "Quanto tempo riesci a dedicare giornalmente al server Minecraft?", kind: "choice", options: opts("Da 1 a 3 ore", "Da 3 a 5 ore", "Da 5 a 8 ore", "8+ ore") },
    ],
  },
];

const DISCORD_ROLE_IDS: RoleType[] = ["helper", "partnermanager", "blogger"];
const MC_ROLE_IDS: RoleType[] = ["mchelper"];

export const ROLES = ALL_ROLES.filter(
  (r) => DISCORD_ROLE_IDS.includes(r.id) && (r.id !== "partnermanager" || PARTNER_MANAGER_CANDIDATURE_ENABLED),
);
export const MC_ROLES = ALL_ROLES.filter((r) => MC_ROLE_IDS.includes(r.id));

export const REQUIREMENTS = [
  "Avere almeno 14 anni (compiuti)",
  "Rispettare i [[Termini di servizio|https://discord.com/terms]] e le [[linee guida|https://discord.com/guidelines]] di Discord",
  "Essere maturi e attivi",
];

export const MC_REQUIREMENTS = [
  "Avere almeno 14 anni (compiuti)",
  "Avere un account Minecraft Java e accedere al server Vinili",
  "Essere maturi, attivi e rispettosi in-game",
  "Non essere mai stato sanzionato in modo grave sul server Minecraft",
];

/** Intro ruolo (come la vecchia pagina statica): info + incentivi. */
export const ROLE_INTROS: Partial<
  Record<
    RoleType,
    {
      title: string;
      body?: string;
      highlight?: string;
      /** Nota aggiuntiva sotto l’highlight (es. provvigioni). */
      note?: string;
      /** Catalogo premi PM (allineato a partnerManagerRewardTiers). */
      tiers?: { points: number; reward: string }[];
    }
  >
> = {
  helper: {
    title: "Info Staffer",
    body: "Chi entra come Staffer Discord fa un periodo di prova di una o due settimane. Quando sei online, il lavoro da staff viene prima del resto.",
    highlight: "Ogni mese chi nello staff ha lavorato meglio riceve un Nitro Boost.",
    note:
      "Inoltre ricevi provvigioni in denaro sugli acquisti Sponsor e VIP: se un membro compra uno di questi pacchetti grazie a te, ti spetta una quota sul prezzo pagato.",
  },
  partnermanager: {
    title: "Staff pagato",
    tiers: [
      { points: 50, reward: "Custom Role e Custom Voc per 30 giorni" },
      { points: 100, reward: "Ruolo VIP per 30 giorni" },
      { points: 150, reward: "Decorazione a scelta (max 15,99 €)" },
      { points: 200, reward: "Nitro Boost" },
      { points: 250, reward: "5 € PayPal" },
    ],
  },
  mchelper: {
    title: "Info Helper",
    body: "Chi entra come Helper fa un periodo di prova di una o due settimane sul Survival RPG. Quando sei online in-game, la moderazione e l’aiuto ai giocatori vengono prima del resto.",
    highlight: "Aiuti i giocatori, gestisci segnalazioni e mantieni il server sicuro insieme allo staff.",
  },
};

/** Le scelte multiple vanno al bot come elenco puntato, come sul sito attuale. */
export const encodeMulti = (vals: string[]) => vals.map((v) => `• ${v}`).join("\n");

export type RoleEligibility = { eligible: boolean; code?: string; message?: string; roleLabel?: string; cooldown_until_ms?: number };
export type Eligibility = {
  inGuild: boolean;
  noModuliBlocked?: boolean;
  helper: RoleEligibility;
  partnermanager: RoleEligibility;
  blogger?: RoleEligibility;
  mchelper?: RoleEligibility;
};

type Res<T> = { ok: true; data: T } | { ok: false; message: string; disabled?: boolean; status?: number };

async function call<T>(path: string, token: string, body?: unknown): Promise<Res<T>> {
  try {
    const r = await fetch(path, {
      method: body === undefined ? "GET" : "POST",
      cache: "no-store",
      headers: { Authorization: `Bearer ${token}`, ...(body !== undefined ? { "Content-Type": "application/json" } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const j = await r.json().catch(() => null);
    if (j?.error === "candidature_http_disabled") return { ok: false, disabled: true, message: "Il modulo è chiuso in questo momento." };
    if (!j || !j.ok) return { ok: false, status: r.status, message: j?.message || "Invio non riuscito: riprova più tardi." };
    return { ok: true, data: j as T };
  } catch {
    return { ok: false, message: "Errore di rete: controlla la connessione e riprova." };
  }
}

export const loadEligibility = (token: string) => call<Eligibility>("/webhooks/site-candidature/eligibility", token);
export const submitApplication = (token: string, type: RoleType, answers: Record<string, string>) =>
  call<{ message: string; cooldown_until_ms?: number }>("/webhooks/site-candidature", token, { type, answers });

/* ── appelli ── */

export type AppealType = "unban" | "unmute";
export type McAppealType = "unban" | "unmute";
export type AppealState = { active: boolean; can_submit: boolean; cooldown_until_ms: number; message: string };
export type McAppealState = AppealState & {
  mc_name?: string;
  mc_uuid?: string;
  preview?: boolean;
};
export const APPEAL_MAX = 1600;

export async function loadAppealState(token: string, type: AppealType): Promise<Res<AppealState>> {
  const r = await call<{ is_banned?: boolean; is_muted?: boolean; can_submit: boolean; cooldown_until_ms: number; message: string }>(`/webhooks/site-${type}/eligibility`, token);
  if (!r.ok) return r;
  return { ok: true, data: { active: !!(type === "unban" ? r.data.is_banned : r.data.is_muted), can_submit: r.data.can_submit, cooldown_until_ms: r.data.cooldown_until_ms, message: r.data.message } };
}
export const submitAppeal = (token: string, type: AppealType, answers: { reason: string; apology: string; extra: string }) =>
  call<{ message: string }>(`/webhooks/site-${type}`, token, { answers, acceptedRules: true });

/** Appelli Minecraft (LiteBans) — preview high staff. */
export async function loadMcAppealState(
  token: string,
  type: McAppealType,
  mcName: string,
): Promise<Res<McAppealState>> {
  const nick = String(mcName || "").trim();
  const q = nick ? `?mcName=${encodeURIComponent(nick)}` : "";
  const r = await call<{
    is_banned?: boolean;
    is_muted?: boolean;
    can_submit: boolean;
    cooldown_until_ms: number;
    message: string;
    mc_name?: string;
    mc_uuid?: string;
    preview?: boolean;
  }>(`/webhooks/site-mc-${type}/eligibility${q}`, token);
  if (!r.ok) return r;
  return {
    ok: true,
    data: {
      active: !!(type === "unban" ? r.data.is_banned : r.data.is_muted),
      can_submit: r.data.can_submit,
      cooldown_until_ms: r.data.cooldown_until_ms,
      message: r.data.message,
      mc_name: r.data.mc_name,
      mc_uuid: r.data.mc_uuid,
      preview: r.data.preview !== false,
    },
  };
}

export const submitMcAppeal = (
  token: string,
  type: McAppealType,
  payload: { mcName: string; reason: string; apology: string; extra: string },
) =>
  call<{ message: string }>(`/webhooks/site-mc-${type}`, token, {
    mcName: payload.mcName,
    answers: { reason: payload.reason, apology: payload.apology, extra: payload.extra },
    acceptedRules: true,
  });

export const dateTimeIt = (ms: number) => new Date(ms).toLocaleString("it-IT", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });

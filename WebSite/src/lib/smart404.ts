import { REACT_PAGES } from "@/lib/site";

/**
 * Alias e suggerimenti 404 — port lean di WebSite/js/vc-smart-404.js.
 * Solo percorsi già noti (REACT_PAGES + destinazioni alias). Niente inventati.
 */

/** Redirect esatti dal sito vecchio (path normalizzato senza slash finale, come là). */
export const SMART_404_ALIASES: Record<string, string> = {
  "/richieste": "/staff/?t=pause",
  "/richieste/stato": "/staff/?t=pause",
  "/staff/ticket": "/tickets/",
  "/staff/tickets": "/tickets/",
  "/staff/directory": "/staff/?t=guida",
  "/staff/organico": "/staff/?t=gestione",
  "/staff/gestione": "/staff/?t=gestione",
  "/staff/guida": "/staff/?t=guida",
  "/staff/compiti": "/staff/?t=compiti",
  "/staff/vendite": "/staff/?t=vendite",
  "/staff/pause": "/staff/?t=pause",
  "/staff/pm": "/staff/?t=pm",
  "/staff/punti-tolti": "/staff/?t=punti-tolti",
  "/staff/inbox": "/staff/?t=notifiche",
  "/staff/profilo": "/staff/?t=profilo",
  "/staff/ordini": "/staff/?t=vendite&s=ordini",
  "/staff/referral": "/staff/?t=vendite",
  "/staff/valutazioni": "/staff/",
  "/staff/moderazione": "/staff/?t=guida",
  "/notifiche": "/notifications/",
  "/messaggi": "/notifications/",
  "/inbox": "/staff/?t=notifiche",
  "/profilo": "/user/",
  "/account": "/user/",
  "/premium": "/perks/",
  "/vetrina/linee-guida-recensioni": "/vetrina/?t=linee-guida",
  "/vetrina/linee-guida": "/vetrina/?t=linee-guida",
  "/vetrina/le-mie": "/vetrina/?t=le-mie",
  "/vetrina/invia": "/vetrina/?t=invia",
  "/vetrina/mod": "/vetrina/?t=mod",
  "/vetrina/vota": "/vetrina/?t=vota",
  "/vetrina/confronta": "/vetrina/?t=confronta",
  "/wordle": "/quiz/?t=wordle",
  "/wordle/quattro": "/quiz/?t=quad",
  "/evento/avvento": "/evento/",
  "/evento/smistamento": "/evento/",
  "/evento/fazione": "/evento/?t=fazione",
  "/evento/classifiche": "/evento/?t=classifiche",
  "/evento/gara": "/evento/?t=gara",
  "/evento/miniera": "/evento/?t=miniera",
  "/evento/accademia": "/evento/?t=accademia",
  "/puzzle": "/evento/?t=puzzle",
  "/music-quiz": "/quiz/?t=music",
  "/music-quiz/crea": "/quiz/?t=music&view=crea",
  "/music-quiz/pack": "/quiz/?t=music&view=pack",
  "/music-quiz/party": "/quiz/?t=music&view=party",
  "/quiz/music-quiz/crea": "/quiz/?t=music&view=crea",
  "/quiz/music-quiz/pack": "/quiz/?t=music&view=pack",
  "/quiz/music-quiz/party": "/quiz/?t=music&view=party",
  "/quiz/numeri/gioca": "/quiz/?t=numeri&view=gioca",
  "/vetrina/scheda": "/vetrina/?t=scheda",
  "/vetrina/modifica": "/vetrina/?t=modifica",
  "/dashboard/guild": "/dashboard/?t=guild",
  "/dashboard/transcript": "/dashboard/?t=transcript",
  "/dashboard/profilo": "/dashboard/?t=profilo",
  "/dashboard/premium": "/dashboard/?t=premium",
  "/dashboard/server": "/dashboard/?t=server",
  "/dashboard/sviluppatore": "/dashboard/?t=sviluppatore",
  "/dashboard/faq": "/faq/",
  "/dashboard/feedback": "/feedback/",
  "/dashboard/recensioni": "/recensioni/",
  "/store/pacchetti": "/store/?t=pacchetti",
  "/store/key": "/store/?t=key",
  "/store/spawner": "/store/?t=spawner",
  "/store/giftcard": "/store/?t=giftcard",
};




export type Smart404Result =
  | { kind: "redirect"; href: string }
  | { kind: "suggest"; href: string; label: string; hint: string }
  | { kind: "none"; hint: string };

export function normPath(pathname: string): string {
  let p = String(pathname || "/").split("?")[0].split("#")[0];
  p = p.replace(/\/index\.html$/i, "");
  p = p.replace(/\/+$/, "");
  return p || "/";
}

/** Path con trailing slash per confronti col catalogo React. */
export function withSlash(path: string): string {
  if (!path || path === "/") return "/";
  const bare = path.replace(/\/+$/, "");
  return `${bare}/`;
}

function aliasDestPath(dest: string): string {
  return withSlash(normPath(dest));
}

/** Catalogo noto: pagine React + destinazioni alias (senza query). */
export function knownRoutes(): Set<string> {
  const set = new Set<string>(REACT_PAGES);
  for (const dest of Object.values(SMART_404_ALIASES)) {
    set.add(aliasDestPath(dest));
  }
  return set;
}

export function parentCandidates(pathname: string): string[] {
  const parts = normPath(pathname).split("/").filter(Boolean);
  const out: string[] = [];
  while (parts.length > 1) {
    parts.pop();
    out.push(`/${parts.join("/")}/`);
  }
  return out;
}

/** Risolve alias / genitore noto. */
export function resolveSmart404(pathname: string): Smart404Result {
  const path = normPath(pathname);
  const known = knownRoutes();

  const alias = SMART_404_ALIASES[path];
  if (alias) {
    return { kind: "redirect", href: alias };
  }

  const parents = parentCandidates(path);
  for (const cand of parents) {
    if (known.has(cand)) {
      return {
        kind: "suggest",
        href: cand,
        label: `Prova ${cand}`,
        hint: "Questa pagina non esiste più. Puoi tornare indietro, alla home, o alla sezione più vicina.",
      };
    }
  }

  if (parents.length) {
    // Genitore non in catalogo React: non inventiamo il link; solo hint.
    return {
      kind: "none",
      hint: "Questa pagina non esiste più. Torna indietro o alla home.",
    };
  }

  return {
    kind: "none",
    hint: "Questa pagina non esiste. Torna indietro o alla home.",
  };
}

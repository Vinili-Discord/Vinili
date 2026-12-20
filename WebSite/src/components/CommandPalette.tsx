"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, CornerDownLeft, Search } from "lucide-react";
import { navLinkLocked, navMobileSectionsForSeason, page } from "@/lib/site";
import { useAuth } from "@/lib/auth";
import { loadStaffAccess, type StaffAccess } from "@/lib/staff";
import { readViewAs, viewAsAllowedSticky } from "@/lib/view-as";
import { isEventoHighStaff, isEventoPublicWindowOpen } from "@/lib/evento-starwars";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/cn";

/** chi: «account» = serve l'accesso, «founder» = come Dashboard/Vetrina nel menu, «staff» = Serata film */
type Voce = { label: string; hint?: string; href: string; gruppo: string; chi?: "account" | "founder" | "staff" };

/** Pagine in più rispetto al menu (profilo, notifiche, dashboard…). */
const EXTRA: Voce[] = [
  { label: "Home", href: page("/"), gruppo: "Principale" },
  { label: "Il mio profilo", hint: "Livello, statistiche e badge", href: page("/profilo/"), gruppo: "Principale", chi: "account" },
  { label: "Notifiche", hint: "Tutte le tue notifiche", href: page("/notifications/"), gruppo: "Principale", chi: "account" },
  { label: "Dashboard", hint: "Gestisci i bot nel tuo server", href: page("/dashboard/"), gruppo: "Principale", chi: "founder" },
  { label: "Vetrina", hint: "Server e bot da scoprire", href: page("/vetrina/"), gruppo: "Principale", chi: "founder" },
  { label: "Serata film", hint: "Vota il film della serata", href: page("/seratafilm/"), gruppo: "Giochi", chi: "staff" },
  { label: "Wordle", hint: "La parola del giorno", href: page("/quiz/?t=wordle"), gruppo: "Giochi" },

  { label: "App per computer e telefono", hint: "Scarica l'app", href: page("/app/"), gruppo: "Altro" },
  { label: "Stato dei servizi", hint: "Bot e sito funzionano?", href: page("/status/"), gruppo: "Altro" },
];

/** «Film & Serie TV» → «film serie tv», senza accenti: per cercare senza badare a come si scrive */
function piatto(s: string) {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
}

/**
 * Ricerca veloce (Ctrl+K o ⌘K): si scrive un pezzo del nome e si salta alla pagina, senza passare dai menu.
 * Frecce su/giù per scegliere, Invio per aprire, Esc per chiudere.
 */
export function CommandPalette() {
  const { t } = useI18n();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const lista = useRef<HTMLUListElement>(null);
  const { token } = useAuth();
  const [staff, setStaff] = useState<StaffAccess | null>(null);

  /* stessi permessi del menu: nella ricerca solo le pagine che puoi aprire davvero */
  useEffect(() => {
    if (!token) {
      setStaff(null);
      return;
    }
    let alive = true;
    loadStaffAccess(token).then((r) => alive && setStaff(r.ok ? r.data : null));
    return () => {
      alive = false;
    };
  }, [token]);

  const voci = useMemo<Voce[]>(() => {
    const highStaff = staff ? isEventoHighStaff(staff) : false;
    const eventoNavOpen = isEventoPublicWindowOpen();
    const founder = !readViewAs() && (viewAsAllowedSticky() || Boolean(staff?.isFounder || staff?.viewAsAllowed));
    const puoi = (v: Voce) =>
      !v.chi ||
      (v.chi === "account" && Boolean(token)) ||
      (v.chi === "founder" && founder) ||
      (v.chi === "staff" && Boolean(staff?.canCompiti) && !readViewAs());
    const dalMenu: Voce[] = [];
    for (const g of navMobileSectionsForSeason()) {
      for (const l of g.links) {
        if (navLinkLocked(l, { highStaff, eventoNavOpen })) continue;
        dalMenu.push({ label: t(l.labelKey), hint: l.hintKey ? t(l.hintKey) : undefined, href: l.href, gruppo: t(g.labelKey) });
      }
    }
    const visti = new Set<string>();
    return [...EXTRA.filter(puoi), ...dalMenu].filter((v) => (visti.has(v.href) ? false : (visti.add(v.href), true)));
    /* `open`: si ricalcola a ogni apertura (stagioni ed evento cambiano con l'ora) */
  }, [t, token, staff, open]);

  const trovate = useMemo(() => {
    const parole = piatto(q).split(/\s+/).filter(Boolean);
    if (!parole.length) return voci;
    return voci
      .map((v) => {
        const testo = piatto(`${v.label} ${v.hint || ""} ${v.gruppo}`);
        if (!parole.every((p) => testo.includes(p))) return null;
        /* prima quelle che iniziano con quello che hai scritto */
        const punti = piatto(v.label).startsWith(parole[0]) ? 0 : piatto(v.label).includes(parole[0]) ? 1 : 2;
        return { v, punti };
      })
      .filter((x): x is { v: Voce; punti: number } => Boolean(x))
      .sort((a, b) => a.punti - b.punti)
      .map((x) => x.v);
  }, [q, voci]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    const onChrome = () => setOpen((v) => !v);
    window.addEventListener("keydown", onKey);
    window.addEventListener("vc-open-command-palette", onChrome);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("vc-open-command-palette", onChrome);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    setQ("");
    setSel(0);
    const id = window.setTimeout(() => input.current?.focus(), 20);
    return () => window.clearTimeout(id);
  }, [open]);

  useEffect(() => setSel(0), [q]);

  useEffect(() => {
    lista.current?.querySelector<HTMLElement>(`[data-i="${sel}"]`)?.scrollIntoView({ block: "nearest" });
  }, [sel]);

  const vai = (v?: Voce) => {
    if (!v) return;
    setOpen(false);
    router.push(v.href);
  };

  const onInputKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSel((s) => Math.min(trovate.length - 1, s + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSel((s) => Math.max(0, s - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      vai(trovate[sel]);
    } else if (e.key === "Escape") {
      e.preventDefault();
      setOpen(false);
    }
  };

  return (
    <AnimatePresence>
      {open ? (
        <motion.div
          key="vc-cmdk"
          className="fixed inset-0 z-[120] flex items-start justify-center bg-black/55 px-4 pt-[12vh] backdrop-blur-sm"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setOpen(false);
          }}
          role="dialog"
          aria-modal="true"
          aria-label="Ricerca veloce"
          data-vc-cmdk="1"
        >
          <motion.div
            className="relative w-full max-w-xl overflow-hidden rounded-3xl bg-[radial-gradient(ellipse_at_15%_0%,rgba(226, 85, 255,0.22),transparent_55%),linear-gradient(180deg,#160e24,#0c0814)] shadow-[0_30px_90px_-20px_rgba(0,0,0,0.8),0_0_60px_-20px_rgba(226, 85, 255,0.45)] ring-1 ring-sand/25"
            initial={{ opacity: 0, y: -14, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10, scale: 0.98 }}
            transition={{ type: "spring", stiffness: 420, damping: 32 }}
          >
            <div className="flex items-center gap-3 border-b border-sand/15 px-5 py-4">
              <Search className="size-5 shrink-0 text-caramel" aria-hidden />
              <input
                ref={input}
                value={q}
                onChange={(e) => setQ(e.target.value)}
                onKeyDown={onInputKey}
                placeholder="Dove vuoi andare? Profilo, giochi, ticket…"
                className="min-w-0 flex-1 bg-transparent text-base text-crema placeholder:text-crema/35 focus:outline-none"
                aria-label="Cerca una pagina"
              />
              <kbd className="hidden rounded-md bg-crema/8 px-1.5 py-0.5 text-[0.65rem] font-semibold text-crema/50 ring-1 ring-sand/15 sm:block">
                Esc
              </kbd>
            </div>
            <ul ref={lista} className="max-h-[52vh] overflow-y-auto p-2" role="listbox">
              {trovate.length ? (
                trovate.map((v, i) => (
                  <li key={v.href} data-i={i} role="option" aria-selected={i === sel}>
                    <button
                      type="button"
                      onMouseEnter={() => setSel(i)}
                      onClick={() => vai(v)}
                      className={cn(
                        "flex w-full items-center gap-3 rounded-2xl px-3.5 py-2.5 text-left transition",
                        i === sel
                          ? "bg-gradient-to-r from-caramel/25 to-ember/10 ring-1 ring-caramel/35 shadow-[0_0_24px_-10px_rgba(226, 85, 255,0.7)]"
                          : "hover:bg-crema/[0.05]",
                      )}
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-crema">{v.label}</span>
                        {v.hint ? <span className="block truncate text-xs text-crema/50">{v.hint}</span> : null}
                      </span>
                      <span className="shrink-0 text-[0.65rem] uppercase tracking-[0.16em] text-sand/60">{v.gruppo}</span>
                      {i === sel ? (
                        <CornerDownLeft className="size-4 shrink-0 text-caramel" aria-hidden />
                      ) : (
                        <ArrowRight className="size-4 shrink-0 text-crema/20" aria-hidden />
                      )}
                    </button>
                  </li>
                ))
              ) : (
                <li className="px-4 py-8 text-center text-sm text-crema/50">Nessuna pagina trovata per «{q}».</li>
              )}
            </ul>
            <div className="flex items-center justify-between border-t border-sand/10 px-5 py-2.5 text-[0.7rem] text-crema/40">
              <span>↑ ↓ per scegliere · Invio per aprire</span>
              <span>Ctrl K</span>
            </div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}

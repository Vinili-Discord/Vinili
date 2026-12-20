"use client";

import { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Keyboard, X } from "lucide-react";
import { isDesktopApp } from "@/lib/desktop-app";
import { cn } from "@/lib/cn";
import { useReducedMotionSafe } from "@/lib/use-reduced-motion-safe";

type Scorciatoia = { id: string; label: string; sc: string; on: boolean };

type Prefs = {
  scorciatoie?: Scorciatoia[];
};

const APP_SHORTCUTS: { group: string; items: { label: string; keys: string }[] }[] = [
  {
    group: "Schede",
    items: [
      { label: "Nuova scheda", keys: "Ctrl · T" },
      { label: "Chiudi scheda", keys: "Ctrl · W" },
      { label: "Ricarica", keys: "Ctrl · R" },
      { label: "Scheda successiva", keys: "Ctrl · Tab" },
      { label: "Scheda precedente", keys: "Ctrl · Shift · Tab" },
      { label: "Home", keys: "Alt · Home" },
      { label: "Cerca", keys: "Ctrl · K" },
    ],
  },
  {
    group: "Zoom",
    items: [
      { label: "Ingrandisci", keys: "Ctrl · +" },
      { label: "Riduci", keys: "Ctrl · −" },
      { label: "Ripristina 100%", keys: "Ctrl · 0" },
    ],
  },
  {
    group: "Finestra",
    items: [
      { label: "Schermo intero", keys: "F11" },
      { label: "Esci da schermo intero", keys: "Esc" },
      { label: "Questa guida", keys: "Ctrl · /" },
    ],
  },
];

async function inv<T = unknown>(cmd: string, args?: object): Promise<T | null> {
  try {
    const core = (window as unknown as { __TAURI__?: { core?: { invoke?: (c: string, a?: object) => Promise<T> } } })
      .__TAURI__?.core;
    if (typeof core?.invoke !== "function") return null;
    return await core.invoke(cmd, args || {});
  } catch {
    return null;
  }
}

function fmtKeys(sc: string) {
  return String(sc || "")
    .replace(/Key/g, "")
    .replace(/ctrl/gi, "Ctrl")
    .replace(/alt/gi, "Alt")
    .replace(/shift/gi, "Shift")
    .replace(/\+/g, " · ");
}

function KeyChip({ text }: { text: string }) {
  return (
    <span className="inline-flex items-center gap-1">
      {text.split("·").map((part, i) => (
        <span key={`${part}-${i}`} className="inline-flex items-center gap-1">
          {i > 0 ? <span className="text-crema/30">·</span> : null}
          <kbd className="rounded-md bg-crema/[0.08] px-1.5 py-0.5 font-mono text-[0.7rem] font-semibold text-crema/85 ring-1 ring-sand/15">
            {part.trim()}
          </kbd>
        </span>
      ))}
    </span>
  );
}

function Switch({ on }: { on: boolean }) {
  return (
    <span
      className={cn(
        "relative h-[1.2rem] w-9 shrink-0 rounded-full transition-colors",
        on ? "bg-caramel" : "bg-crema/15",
      )}
      aria-hidden
    >
      <span
        className={cn(
          "absolute top-0.5 size-[0.95rem] rounded-full bg-espresso shadow transition-transform",
          on ? "translate-x-[1.15rem]" : "translate-x-0.5",
        )}
      />
    </span>
  );
}

/** Modal scorciatoie stile Discord: solo nell'app desktop. */
export function DesktopShortcutsHelp() {
  const reduce = useReducedMotionSafe();
  const [open, setOpen] = useState(false);
  const [desktop, setDesktop] = useState(false);
  const [prefs, setPrefs] = useState<Prefs | null>(null);
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async () => {
    const s = await inv<Prefs>("menu_stato");
    if (s) setPrefs(s);
  }, []);

  useEffect(() => {
    setDesktop(isDesktopApp());
  }, []);

  useEffect(() => {
    if (!desktop) return;
    const openModal = () => {
      setOpen(true);
      void reload();
    };
    window.addEventListener("vc-desktop-shortcuts", openModal);
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      if (e.key !== "/") return;
      e.preventDefault();
      openModal();
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("vc-desktop-shortcuts", openModal);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [desktop, reload]);

  useEffect(() => {
    if (!open) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onEsc, true);
    return () => window.removeEventListener("keydown", onEsc, true);
  }, [open]);

  const toggleSc = async (id: string) => {
    if (busy) return;
    setBusy(true);
    try {
      await inv("prefs_azione", { id: `sc:${id}` });
      await reload();
    } finally {
      setBusy(false);
    }
  };

  if (!desktop) return null;

  return (
    <AnimatePresence>
      {open ? (
        <motion.div
          className="fixed inset-0 z-[120] flex items-center justify-center p-4 sm:p-8"
          initial={reduce ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
        >
          <button
            type="button"
            className="absolute inset-0 bg-espresso/75 backdrop-blur-sm"
            aria-label="Chiudi"
            onClick={() => setOpen(false)}
          />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="vc-shortcuts-title"
            initial={reduce ? false : { opacity: 0, y: 16, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduce ? undefined : { opacity: 0, y: 10, scale: 0.98 }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            className="relative z-10 flex max-h-[min(36rem,86dvh)] w-full max-w-lg flex-col overflow-hidden rounded-[1.5rem] bg-gradient-to-b from-[#1c1030] to-[#120a22] shadow-[0_28px_80px_-20px_rgba(0,0,0,0.85)] ring-1 ring-sand/20"
          >
            <header className="flex items-center gap-3 border-b border-sand/10 px-5 py-4">
              <span className="grid size-10 place-items-center rounded-xl bg-caramel/15 text-caramel ring-1 ring-caramel/30">
                <Keyboard className="size-5" />
              </span>
              <div className="min-w-0 flex-1">
                <h2 id="vc-shortcuts-title" className="font-display text-xl font-semibold text-crema">
                  Scorciatoie da tastiera
                </h2>
                <p className="text-xs text-crema/45">Tutte le combinazioni dell&apos;app · Ctrl+/</p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="grid size-9 place-items-center rounded-xl text-crema/55 transition hover:bg-crema/10 hover:text-crema"
                aria-label="Chiudi"
              >
                <X className="size-4" />
              </button>
            </header>

            <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
              <section className="mb-5">
                <p className="mb-2 text-[0.7rem] font-bold uppercase tracking-[0.16em] text-crema/40">Globali</p>
                <p className="mb-3 text-xs text-crema/45">Funzionano anche a app in secondo piano. Puoi spegnerle.</p>
                <ul className="overflow-hidden rounded-2xl ring-1 ring-sand/12 divide-y divide-sand/10">
                  {(prefs?.scorciatoie || []).map((sc) => (
                    <li key={sc.id}>
                      <button
                        type="button"
                        onClick={() => void toggleSc(sc.id)}
                        className="flex w-full items-center gap-3 px-3.5 py-3 text-left transition hover:bg-crema/[0.04]"
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-semibold text-crema">{sc.label}</span>
                          <span className="mt-1 block">
                            <KeyChip text={fmtKeys(sc.sc)} />
                          </span>
                        </span>
                        <Switch on={!!sc.on} />
                      </button>
                    </li>
                  ))}
                  {!prefs?.scorciatoie?.length ? (
                    <li className="px-3.5 py-4 text-sm text-crema/45">Caricamento…</li>
                  ) : null}
                </ul>
              </section>

              {APP_SHORTCUTS.map((g) => (
                <section key={g.group} className="mb-5 last:mb-1">
                  <p className="mb-2 text-[0.7rem] font-bold uppercase tracking-[0.16em] text-crema/40">{g.group}</p>
                  <ul className="overflow-hidden rounded-2xl ring-1 ring-sand/12 divide-y divide-sand/10">
                    {g.items.map((it) => (
                      <li key={it.label} className="flex items-center justify-between gap-3 px-3.5 py-3">
                        <span className="text-sm font-semibold text-crema">{it.label}</span>
                        <KeyChip text={it.keys} />
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}

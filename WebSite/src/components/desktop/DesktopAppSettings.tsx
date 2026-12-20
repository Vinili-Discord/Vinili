"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Bell, BellOff, Clock, FolderOpen, Monitor, Moon, RotateCcw, Settings2, Trash2, Volume2 } from "lucide-react";
import { isDesktopApp } from "@/lib/desktop-app";
import { page } from "@/lib/site";
import { SmartLink } from "@/components/SmartLink";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/cn";
import { useReducedMotionSafe } from "@/lib/use-reduced-motion-safe";

type Gruppo = { id: string; label: string; on: boolean };
type SuonoOpt = { id: string; label: string };
type Prefs = {
  gruppi?: Gruppo[];
  suoni?: boolean;
  suoniDisponibili?: SuonoOpt[];
  suoniGruppo?: { id: string; suono: string }[];
  silenzio?: number;
  orari?: string[];
  discord?: boolean;
  avvio?: boolean;
  muteFino?: Record<string, number>;
  avvioPagina?: string;
  ripristinaSchede?: boolean;
  chiudiFinestra?: string;
  toastSoloSfondo?: boolean;
  silenzioDa?: number;
  silenzioA?: number;
  downloadDir?: string;
  downloadDirCustom?: boolean;
  badgeTaskbar?: boolean;
  badgeChrome?: boolean;
  badgeLampeggio?: boolean;
  linkNuovaScheda?: boolean;
};

type TabId = "notifiche" | "sistema";

const TABS: { id: TabId; label: string; icon: typeof Bell; blurb: string }[] = [
  { id: "notifiche", label: "Notifiche", icon: Bell, blurb: "Cosa arriva e quando" },
  { id: "sistema", label: "App", icon: Monitor, blurb: "Avvio, chiusura e altro" },
];

const ORE = Array.from({ length: 24 }, (_, i) => ({
  value: String(i),
  label: `${String(i).padStart(2, "0")}:00`,
}));

const MUTE_OPTS = [
  { value: "900", label: "15 min" },
  { value: "3600", label: "1 ora" },
  { value: "domani", label: "Fino a domani" },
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

function Switch({ on }: { on: boolean }) {
  return (
    <span
      className={cn(
        "relative h-[1.35rem] w-10 shrink-0 rounded-full transition-colors duration-200",
        on ? "bg-caramel shadow-[0_0_18px_-4px_rgba(226,85,255,0.85)]" : "bg-crema/15",
      )}
      aria-hidden
    >
      <span
        className={cn(
          "absolute top-0.5 size-[1.1rem] rounded-full bg-espresso shadow transition-transform duration-200",
          on ? "translate-x-[1.35rem]" : "translate-x-0.5",
        )}
      />
    </span>
  );
}

function Row({
  label,
  hint,
  on,
  onClick,
  trailing,
}: {
  label: string;
  hint?: string;
  on?: boolean;
  onClick?: () => void;
  trailing?: React.ReactNode;
}) {
  const Comp = onClick ? "button" : "div";
  return (
    <Comp
      type={onClick ? "button" : undefined}
      onClick={onClick}
      className={cn(
        "flex w-full items-center gap-4 px-4 py-3.5 text-left transition",
        onClick && "hover:bg-crema/[0.04] active:bg-crema/[0.06]",
      )}
    >
      <span className="min-w-0 flex-1">
        <span className="block text-[0.95rem] font-semibold tracking-tight text-crema">{label}</span>
        {hint ? <span className="mt-0.5 block text-[0.78rem] leading-snug text-crema/50">{hint}</span> : null}
      </span>
      {trailing ?? (typeof on === "boolean" ? <Switch on={on} /> : null)}
    </Comp>
  );
}

function Panel({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        "overflow-hidden rounded-[1.35rem] bg-gradient-to-b from-crema/[0.06] to-crema/[0.02] ring-1 ring-sand/12",
        className,
      )}
    >
      <div className="divide-y divide-sand/10">{children}</div>
    </div>
  );
}

/** Etichette chiare per le fasce silenziose (indice = SILENZIO lato app). */
function fasciaUi(i: number, fallback: string, da?: number, a?: number) {
  const map = [
    { title: "Sempre suoni", sub: "Nessuna pausa notturna" },
    { title: "22:00 – 07:00", sub: "Di notte" },
    { title: "23:00 – 08:00", sub: "Tarda sera" },
    { title: "00:00 – 09:00", sub: "Notte e mattina" },
    {
      title: "Personalizzato",
      sub:
        typeof da === "number" && typeof a === "number"
          ? `${String(da).padStart(2, "0")}:00 – ${String(a).padStart(2, "0")}:00`
          : "Scegli tu gli orari",
    },
  ] as const;
  return map[i] ?? { title: fallback, sub: "" };
}

function restoMute(fino: number, now: number) {
  const sec = Math.max(0, fino - now);
  const min = Math.ceil(sec / 60);
  if (min <= 1) return "meno di 1 min";
  if (min < 60) return `${min} min`;
  return `${Math.floor(min / 60)} h ${min % 60} min`;
}

/** Preferenze dell'app desktop (Tauri): solo dentro Vinili per computer. */
export function DesktopAppSettings() {
  const reduce = useReducedMotionSafe();
  const [desktop, setDesktop] = useState(false);
  const [prefs, setPrefs] = useState<Prefs | null>(null);
  const [tab, setTab] = useState<TabId>("notifiche");
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);
  const [nowSec, setNowSec] = useState(() => Math.floor(Date.now() / 1000));
  const rootRef = useRef<HTMLDivElement>(null);

  const reload = useCallback(async () => {
    const s = await inv<Prefs>("menu_stato");
    if (!s) return;
    /* scarta mute scaduti così la UI non resta “muto” a vuoto */
    const now = Math.floor(Date.now() / 1000);
    const muteFino: Record<string, number> = {};
    for (const [k, v] of Object.entries(s.muteFino || {})) {
      const n = Number(v) || 0;
      if (n > now) muteFino[k] = n;
    }
    setPrefs({ ...s, muteFino });
  }, []);

  useEffect(() => {
    setDesktop(isDesktopApp());
  }, []);

  useEffect(() => {
    if (!desktop) return;
    void reload();
    const t = window.setInterval(() => void reload(), 4000);
    const clock = window.setInterval(() => setNowSec(Math.floor(Date.now() / 1000)), 1000);
    return () => {
      window.clearInterval(t);
      window.clearInterval(clock);
    };
  }, [desktop, reload]);

  const act = async (id: string, note?: string) => {
    if (busy) return;
    setBusy(true);
    try {
      await inv("prefs_azione", { id });
      await reload();
      if (note) {
        setFlash(note);
        window.setTimeout(() => setFlash(null), 2200);
      }
      if (id === "avvio") {
        window.setTimeout(() => void reload(), 500);
        window.setTimeout(() => void reload(), 1400);
      }
    } finally {
      setBusy(false);
    }
  };

  const setMute = async (g: Gruppo, quanto: string) => {
    if (busy || !prefs) return;
    const now = Math.floor(Date.now() / 1000);
    setPrefs((p) => {
      if (!p) return p;
      const muteFino = { ...(p.muteFino || {}) };
      if (quanto === "0") delete muteFino[g.id];
      else if (quanto === "domani") {
        const d = new Date();
        d.setHours(24, 0, 0, 0);
        muteFino[g.id] = Math.floor(d.getTime() / 1000);
      } else muteFino[g.id] = now + (Number(quanto) || 3600);
      return { ...p, muteFino };
    });
    const note =
      quanto === "0"
        ? `${g.label}: suono di nuovo`
        : quanto === "domani"
          ? `${g.label}: muto fino a domani`
          : quanto === "900"
            ? `${g.label}: muto 15 min`
            : `${g.label}: muto 1 h`;
    await act(`mute:${g.id}:${quanto}`, note);
  };

  const goTab = (id: TabId) => {
    setTab(id);
    const el = rootRef.current;
    if (!el) return;
    const top = el.getBoundingClientRect().top + window.scrollY - 96;
    window.scrollTo({ top: Math.max(0, top), behavior: reduce ? "auto" : "smooth" });
  };

  if (!desktop) {
    return (
      <div className="relative mx-auto max-w-xl overflow-hidden rounded-[2rem] px-8 py-12 text-center ring-1 ring-sand/15">
        <div
          className="pointer-events-none absolute inset-0 -z-10"
          style={{
            background:
              "radial-gradient(ellipse 70% 50% at 50% 0%, rgba(226,85,255,0.18), transparent 60%), linear-gradient(180deg, rgba(23,14,38,0.95), rgba(11,6,23,0.98))",
          }}
        />
        <span className="inline-flex size-14 items-center justify-center rounded-2xl bg-caramel/15 text-caramel ring-1 ring-caramel/30">
          <Settings2 className="size-7" />
        </span>
        <h2 className="mt-5 font-display text-3xl font-semibold text-crema">Solo nell&apos;app</h2>
        <p className="mx-auto mt-3 max-w-sm text-crema/60">
          Qui regoli notifiche Windows e avvio. Nel browser non c&apos;è nulla da cambiare: apri Vinili sul PC.
        </p>
        <SmartLink
          href={page("/")}
          className="mt-8 inline-flex rounded-full bg-caramel px-6 py-3 text-sm font-bold text-ink transition hover:brightness-110"
        >
          Torna alla home
        </SmartLink>
      </div>
    );
  }

  if (!prefs) {
    return (
      <div className="mx-auto grid max-w-5xl gap-6 px-1 lg:grid-cols-[14rem_minmax(0,1fr)]" aria-busy>
        <div className="hidden h-64 animate-pulse rounded-[1.35rem] bg-crema/[0.04] lg:block" />
        <div className="h-80 animate-pulse rounded-[1.35rem] bg-crema/[0.04]" />
      </div>
    );
  }

  const activeTab = TABS.find((t) => t.id === tab)!;

  return (
    <div ref={rootRef} className="relative mx-auto max-w-5xl scroll-mt-28">
      <AnimatePresence>
        {flash ? (
          <motion.div
            initial={reduce ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            className="pointer-events-none fixed bottom-[max(1.5rem,env(safe-area-inset-bottom))] left-1/2 z-[60] -translate-x-1/2 rounded-full bg-caramel px-4 py-2 text-xs font-bold text-ink shadow-[0_12px_40px_-12px_rgba(226,85,255,0.9)]"
          >
            {flash}
          </motion.div>
        ) : null}
      </AnimatePresence>

      <div className="grid gap-6 lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-8">
        <nav className="lg:sticky lg:top-28 lg:self-start" aria-label="Sezioni impostazioni">
          <div className="flex gap-2 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible lg:pb-0">
            {TABS.map((t) => {
              const Icon = t.icon;
              const on = t.id === tab;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => goTab(t.id)}
                  className={cn(
                    "flex min-w-[9.5rem] items-center gap-3 rounded-2xl px-3.5 py-3 text-left transition lg:min-w-0",
                    on
                      ? "bg-gradient-to-br from-caramel/25 to-ember/10 text-crema ring-1 ring-caramel/40"
                      : "text-crema/60 ring-1 ring-transparent hover:bg-crema/[0.04] hover:text-crema",
                  )}
                >
                  <span
                    className={cn(
                      "grid size-9 place-items-center rounded-xl",
                      on ? "bg-caramel/20 text-caramel" : "bg-crema/[0.06] text-crema/50",
                    )}
                  >
                    <Icon className="size-4" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold">{t.label}</span>
                    <span className="hidden text-[0.7rem] text-crema/45 lg:block">{t.blurb}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </nav>

        <div>
          <AnimatePresence mode="wait">
            <motion.div
              key={tab}
              initial={reduce ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduce ? undefined : { opacity: 0, y: -6 }}
              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            >
              <div className="mb-5">
                <h3 className="font-display text-2xl font-semibold text-crema">{activeTab.label}</h3>
                <p className="mt-1 text-sm text-crema/50">{activeTab.blurb}</p>
              </div>

              {tab === "notifiche" ? (
                <div className="space-y-5">
                  <Panel>
                    {(prefs.gruppi || []).map((g) => (
                      <Row key={g.id} label={g.label} on={!!g.on} onClick={() => void act(`pref:${g.id}`)} />
                    ))}
                    <div className="flex w-full items-center gap-3 px-4 py-3.5">
                      <button
                        type="button"
                        onClick={() => void act("pref:suoni")}
                        className="flex min-w-0 flex-1 items-center gap-4 text-left transition hover:opacity-95"
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block text-[0.95rem] font-semibold tracking-tight text-crema">Suoni</span>
                          <span className="mt-0.5 block text-[0.78rem] leading-snug text-crema/50">
                            Le notifiche fanno anche rumore
                          </span>
                        </span>
                        <Switch on={!!prefs.suoni} />
                      </button>
                      <button
                        type="button"
                        title="Prova suono"
                        aria-label="Prova suono"
                        onClick={() => void act("test_suono", "Prova inviata")}
                        className="grid size-10 shrink-0 place-items-center rounded-xl text-crema/55 ring-1 ring-sand/12 transition hover:bg-caramel/20 hover:text-caramel"
                      >
                        <Volume2 className="size-4" />
                      </button>
                    </div>
                  </Panel>

                  {prefs.suoni ? (
                    <div>
                      <p className="mb-2 text-[0.7rem] font-bold uppercase tracking-[0.16em] text-crema/40">
                        Suono per tipo
                      </p>
                      <Panel>
                        {(prefs.gruppi || []).map((g) => {
                          const cur =
                            prefs.suoniGruppo?.find((x) => x.id === g.id)?.suono ||
                            prefs.suoniDisponibili?.[0]?.id ||
                            "Default";
                          return (
                            <div key={`snd-${g.id}`} className="flex flex-wrap items-center gap-3 px-4 py-3.5">
                              <span className="min-w-0 flex-1 text-[0.95rem] font-semibold text-crema">{g.label}</span>
                              <div className="w-[9.5rem] shrink-0">
                                <Select
                                  size="sm"
                                  value={cur}
                                  onChange={(v) => void act(`suono:${g.id}:${v}`)}
                                  aria-label={`Suono per ${g.label}`}
                                  options={(prefs.suoniDisponibili || []).map((s) => ({
                                    value: s.id,
                                    label: s.label,
                                  }))}
                                />
                              </div>
                              <button
                                type="button"
                                title={`Prova suono ${g.label}`}
                                aria-label={`Prova suono ${g.label}`}
                                onClick={() => void act(`test_suono:${g.id}`)}
                                className="grid size-9 place-items-center rounded-xl text-crema/55 transition hover:bg-caramel/20 hover:text-caramel"
                              >
                                <Volume2 className="size-4" />
                              </button>
                            </div>
                          );
                        })}
                      </Panel>
                    </div>
                  ) : null}

                  <div className="space-y-5">
                    <div>
                      <div className="mb-3 flex items-start gap-3 px-1">
                        <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-xl bg-caramel/15 text-caramel ring-1 ring-caramel/25">
                          <Moon className="size-4" />
                        </span>
                        <div>
                          <p className="text-sm font-semibold text-crema">Di notte, senza suono</p>
                          <p className="mt-0.5 text-[0.78rem] leading-snug text-crema/50">
                            I pop-up arrivano lo stesso, ma restano muti in questa fascia.
                          </p>
                        </div>
                      </div>
                      <div className="grid gap-2 sm:grid-cols-2">
                        {(prefs.orari || ["Mai", "22-7", "23-8", "0-9", "Custom"]).map((label, i) => {
                          const ui = fasciaUi(i, label, prefs.silenzioDa, prefs.silenzioA);
                          const on = prefs.silenzio === i;
                          return (
                            <button
                              key={`${label}-${i}`}
                              type="button"
                              onClick={() => void act(`silenzio:${i}`)}
                              className={cn(
                                "flex items-center gap-3 rounded-2xl px-4 py-3.5 text-left transition ring-1",
                                on
                                  ? "bg-gradient-to-br from-caramel/25 to-ember/10 ring-caramel/45"
                                  : "bg-crema/[0.03] ring-sand/12 hover:bg-crema/[0.06] hover:ring-sand/20",
                              )}
                            >
                              <span
                                className={cn(
                                  "grid size-5 shrink-0 place-items-center rounded-full ring-2",
                                  on ? "ring-caramel bg-caramel" : "ring-crema/25 bg-transparent",
                                )}
                                aria-hidden
                              >
                                {on ? <span className="size-1.5 rounded-full bg-ink" /> : null}
                              </span>
                              <span className="min-w-0">
                                <span className="block text-sm font-semibold text-crema">{ui.title}</span>
                                {ui.sub ? <span className="mt-0.5 block text-[0.72rem] text-crema/45">{ui.sub}</span> : null}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                      {prefs.silenzio === 4 ? (
                        <div className="mt-3 flex flex-wrap items-center gap-3 rounded-2xl bg-crema/[0.03] px-4 py-3 ring-1 ring-sand/12">
                          <span className="text-sm font-semibold text-crema">Dalle</span>
                          <div className="w-[6.5rem]">
                            <Select
                              size="sm"
                              value={String(prefs.silenzioDa ?? 22)}
                              onChange={(v) =>
                                void act(`silenzio_custom:${v}:${prefs.silenzioA ?? 7}`)
                              }
                              options={ORE}
                              aria-label="Ora inizio silenzio"
                            />
                          </div>
                          <span className="text-sm font-semibold text-crema">alle</span>
                          <div className="w-[6.5rem]">
                            <Select
                              size="sm"
                              value={String(prefs.silenzioA ?? 7)}
                              onChange={(v) =>
                                void act(`silenzio_custom:${prefs.silenzioDa ?? 22}:${v}`)
                              }
                              options={ORE}
                              aria-label="Ora fine silenzio"
                            />
                          </div>
                        </div>
                      ) : null}
                    </div>

                    <div>
                      <div className="mb-3 flex items-start gap-3 px-1">
                        <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-xl bg-crema/[0.06] text-crema/70 ring-1 ring-sand/15">
                          <BellOff className="size-4" />
                        </span>
                        <div>
                          <p className="text-sm font-semibold text-crema">Pausa temporanea</p>
                          <p className="mt-0.5 text-[0.78rem] leading-snug text-crema/50">
                            Niente avvisi di quel tipo per un po&apos;. Scegli quanto dura o annulla.
                          </p>
                        </div>
                      </div>
                      <Panel>
                        {(prefs.gruppi || []).map((g) => {
                          const fino = Number(prefs.muteFino?.[g.id] || 0);
                          const muto = fino > nowSec;
                          return (
                            <div key={g.id} className="flex flex-wrap items-center gap-3 px-4 py-3.5">
                              <span
                                className={cn(
                                  "grid size-9 shrink-0 place-items-center rounded-xl",
                                  muto ? "bg-ember/20 text-ember" : "bg-crema/[0.06] text-crema/45",
                                )}
                              >
                                {muto ? <Clock className="size-4" /> : <Bell className="size-4" />}
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className="block text-[0.95rem] font-semibold text-crema">{g.label}</span>
                                <span className="mt-0.5 block text-[0.72rem] text-crema/45">
                                  {muto ? `Muto ancora ${restoMute(fino, nowSec)}` : "Attivo adesso"}
                                </span>
                              </span>
                              {muto ? (
                                <button
                                  type="button"
                                  onClick={() => void setMute(g, "0")}
                                  className="rounded-full bg-ember/25 px-3 py-1.5 text-[0.7rem] font-bold uppercase tracking-wide text-crema"
                                >
                                  Annulla
                                </button>
                              ) : (
                                <div className="w-[9.5rem] shrink-0">
                                  <Select
                                    size="sm"
                                    value=""
                                    placeholder="Pausa…"
                                    onChange={(v) => {
                                      if (v) void setMute(g, v);
                                    }}
                                    aria-label={`Pausa ${g.label}`}
                                    options={MUTE_OPTS}
                                  />
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </Panel>
                    </div>

                    <Panel>
                      <Row
                        label="Avvisi solo se non stai guardando"
                        hint="Se sei già su Vinili, niente finestrella in basso"
                        on={!!prefs.toastSoloSfondo}
                        onClick={() =>
                          void act(prefs.toastSoloSfondo ? "toast_solo_sfondo:off" : "toast_solo_sfondo:on")
                        }
                      />
                    </Panel>
                  </div>
                </div>
              ) : null}

              {tab === "sistema" ? (
                <div className="space-y-5">
                  <Panel>
                    <Row
                      label="Stato su Discord"
                      hint="Gli amici vedono che stai usando Vinili"
                      on={!!prefs.discord}
                      onClick={() => void act("pref:discord")}
                    />
                    <Row
                      label="Avvia con Windows"
                      hint="Si apre da solo quando accendi il PC"
                      on={!!prefs.avvio}
                      onClick={() => void act("avvio")}
                    />
                    <Row
                      label="Riapri le pagine di prima"
                      hint="Quando riapri l&apos;app, trovi le stesse pagine di ieri"
                      on={!!prefs.ripristinaSchede}
                      onClick={() =>
                        void act(prefs.ripristinaSchede ? "ripristina_schede:off" : "ripristina_schede:on")
                      }
                    />
                    <div className="flex flex-wrap items-center gap-3 px-4 py-3.5">
                      <span className="min-w-0 flex-1">
                        <span className="block text-[0.95rem] font-semibold text-crema">Pagina all&apos;avvio</span>
                        <span className="mt-0.5 block text-[0.78rem] text-crema/50">
                          Se non ripristini le pagine di prima
                        </span>
                      </span>
                      <div className="w-[10.5rem] shrink-0">
                        <Select
                          size="sm"
                          value={prefs.avvioPagina || "home"}
                          onChange={(v) => void act(`avvio_pagina:${v}`)}
                          aria-label="Pagina all'avvio"
                          options={[
                            { value: "home", label: "Home" },
                            { value: "ultima", label: "Ultima pagina" },
                            { value: "quiz", label: "Quiz" },
                            { value: "evento", label: "Evento" },
                          ]}
                        />
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 px-4 py-3.5">
                      <span className="min-w-0 flex-1">
                        <span className="block text-[0.95rem] font-semibold text-crema">Quando chiudi</span>
                        <span className="mt-0.5 block text-[0.78rem] text-crema/50">
                          Il pulsante rosso in alto a sinistra
                        </span>
                      </span>
                      <div className="w-[11.5rem] shrink-0">
                        <Select
                          size="sm"
                          value={prefs.chiudiFinestra || "tray"}
                          onChange={(v) => void act(`chiudi_finestra:${v}`)}
                          aria-label="Quando chiudi"
                          options={[
                            { value: "tray", label: "Resta vicino all'orologio" },
                            { value: "esci", label: "Chiudi del tutto" },
                          ]}
                        />
                      </div>
                    </div>
                    <Row
                      label="Apri i link in un&apos;altra pagina"
                      hint="Clic con il tasto centrale o Ctrl: nuova pagina dentro Vinili"
                      on={prefs.linkNuovaScheda !== false}
                      onClick={() =>
                        void act(prefs.linkNuovaScheda !== false ? "link_nuova_scheda:off" : "link_nuova_scheda:on")
                      }
                    />
                  </Panel>

                  <div>
                    <p className="mb-2 text-[0.7rem] font-bold uppercase tracking-[0.16em] text-crema/40">Avvisi visivi</p>
                    <Panel>
                      <Row
                        label="Numero sull&apos;icona"
                        hint="Quanti avvisi non letti, sull&apos;icona in basso"
                        on={prefs.badgeTaskbar !== false}
                        onClick={() =>
                          void act(prefs.badgeTaskbar !== false ? "badge_taskbar:off" : "badge_taskbar:on")
                        }
                      />
                      <Row
                        label="Numero sulla campanella"
                        hint="In alto, sulla barra delle pagine"
                        on={prefs.badgeChrome !== false}
                        onClick={() =>
                          void act(prefs.badgeChrome !== false ? "badge_chrome:off" : "badge_chrome:on")
                        }
                      />
                      <Row
                        label="Lampeggia quando arriva qualcosa"
                        hint="L&apos;icona vicino all&apos;orologio ti chiama se non stai guardando"
                        on={prefs.badgeLampeggio !== false}
                        onClick={() =>
                          void act(prefs.badgeLampeggio !== false ? "badge_lampeggio:off" : "badge_lampeggio:on")
                        }
                      />
                    </Panel>
                  </div>

                  <div>
                    <p className="mb-2 text-[0.7rem] font-bold uppercase tracking-[0.16em] text-crema/40">File salvati</p>
                    <Panel>
                      <div className="flex flex-wrap items-center gap-3 px-4 py-3.5">
                        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-crema/[0.06] text-crema/55">
                          <FolderOpen className="size-4" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-[0.95rem] font-semibold text-crema">Dove salvare i file</span>
                          <span className="mt-0.5 block truncate text-[0.72rem] text-crema/45" title={prefs.downloadDir}>
                            {prefs.downloadDir || "Cartella Download → Vinili"}
                          </span>
                        </span>
                        <button
                          type="button"
                          onClick={() => void act("download_cartella_scegli", "Cartella aggiornata")}
                          className="rounded-full bg-caramel/20 px-3 py-1.5 text-[0.75rem] font-bold text-caramel ring-1 ring-caramel/30 hover:bg-caramel/30"
                        >
                          Scegli
                        </button>
                        {prefs.downloadDirCustom ? (
                          <button
                            type="button"
                            onClick={() => void act("download_cartella_reset", "Tornata alla cartella normale")}
                            className="rounded-full px-3 py-1.5 text-[0.75rem] font-bold text-crema/60 ring-1 ring-sand/15 hover:text-crema"
                          >
                            Normale
                          </button>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => void act("download_cartella")}
                          className="rounded-full px-3 py-1.5 text-[0.75rem] font-bold text-crema/60 ring-1 ring-sand/15 hover:text-crema"
                        >
                          Apri
                        </button>
                      </div>
                    </Panel>
                  </div>

                  <div>
                    <p className="mb-2 text-[0.7rem] font-bold uppercase tracking-[0.16em] text-crema/40">Se qualcosa non va</p>
                    <Panel>
                      <button
                        type="button"
                        onClick={() => void act("cache_svuota", "Dati temporanei cancellati")}
                        className="flex w-full items-center gap-3 px-4 py-3.5 text-left transition hover:bg-crema/[0.04]"
                      >
                        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-crema/[0.06] text-crema/55">
                          <Trash2 className="size-4" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-[0.95rem] font-semibold text-crema">Pulisci dati temporanei</span>
                          <span className="mt-0.5 block text-[0.78rem] text-crema/50">
                            Se non riesci ad accedere o una pagina si blocca
                          </span>
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (window.confirm("Azzerare tutte le preferenze dell'app?")) {
                            void act("prefs_reset", "Preferenze azzerate");
                          }
                        }}
                        className="flex w-full items-center gap-3 px-4 py-3.5 text-left transition hover:bg-crema/[0.04]"
                      >
                        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-ember/15 text-ember">
                          <RotateCcw className="size-4" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-[0.95rem] font-semibold text-crema">Torna alle impostazioni iniziali</span>
                          <span className="mt-0.5 block text-[0.78rem] text-crema/50">
                            Come appena installata (le pagine aperte restano)
                          </span>
                        </span>
                      </button>
                    </Panel>
                  </div>
                </div>
              ) : null}
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}

"use client";

import { useEffect, useId, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { BookOpen, Check, CheckCircle2, Clock, Info, Loader2, MicOff, Send, ShieldBan } from "lucide-react";
import { AuthGateCard } from "@/components/AuthGateCard";
import { SubjectWorkflowChats } from "@/components/staff/SubjectWorkflowChats";
import { useFormDraft } from "@/components/ui/form-drafts";
import { useAuth } from "@/lib/auth";
import {
  APPEAL_MAX,
  dateTimeIt,
  loadMcAppealState,
  submitMcAppeal,
  type McAppealState,
  type McAppealType,
} from "@/lib/applications";
import { pressStart2p, silkscreen, vt323 } from "@/lib/fonts";
import { page } from "@/lib/site";
import { cn } from "@/lib/cn";

type AppealDraft = { mcName: string; reason: string; apology: string; extra: string; rules: boolean };

const stoneBg =
  "repeating-linear-gradient(0deg, rgba(255,255,255,0.03) 0 8px, transparent 8px 16px), repeating-linear-gradient(90deg, rgba(0,0,0,0.12) 0 8px, transparent 8px 16px), linear-gradient(180deg, #3a3a3a 0%, #2a2a2a 40%, #1c1c1c 100%)";

const mcInset =
  "inset 2px 2px 0 rgba(255,255,255,0.12), inset -2px -2px 0 rgba(0,0,0,0.45)";

const TEXT: Record<McAppealType, { label: string; icon: React.ReactNode; why: string; rules: string; info: string[] }> = {
  unban: {
    label: "Unban MC",
    icon: <ShieldBan className="size-4" />,
    why: "Come mai sei stato bannato sul server Minecraft?",
    rules:
      "Confermo di aver letto e compreso le regole del server Minecraft e mi impegno a rispettarle. Sono consapevole che qualsiasi ulteriore violazione potrà comportare un ban permanente.",
    info: [
      "Riceverai risposta tramite i DM Discord dal bot",
      "Assicurati di avere i DM attivi",
      "Le richieste false o spam possono comportare ban permanente",
      "Puoi inviare una nuova richiesta ogni 15 giorni (cooldown)",
    ],
  },
  unmute: {
    label: "Unmute MC",
    icon: <MicOff className="size-4" />,
    why: "Come mai sei stato mutato sul server Minecraft?",
    rules:
      "Confermo di aver letto e compreso le regole del server Minecraft e mi impegno a rispettarle. Sono consapevole che qualsiasi ulteriore violazione può comportare un mute più lungo o un ban.",
    info: [
      "Riceverai risposta tramite i DM Discord dal bot",
      "Assicurati di avere i DM attivi",
      "Chi manda richieste false o ripetute rischia sanzioni più lunghe",
      "Puoi inviare una nuova richiesta ogni 15 giorni (cooldown)",
    ],
  },
};

function Field({
  label,
  value,
  set,
  optional,
  rows = 4,
  singleLine,
}: {
  label: string;
  value: string;
  set: (v: string) => void;
  optional?: boolean;
  rows?: number;
  singleLine?: boolean;
}) {
  const id = useId();
  const fieldCls =
    "mt-2 w-full border-2 border-[#1a1a1a] bg-[#1a1a1a]/80 px-3 py-2.5 text-[#e8f0ff] outline-none shadow-[inset_2px_2px_0_rgba(0,0,0,0.55)] focus:border-[var(--mc-gold)]";
  if (singleLine) {
    return (
      <label htmlFor={id} className="block">
        <span className="mc-label text-[0.62rem] font-bold uppercase tracking-[0.16em] text-[var(--mc-gold)]">
          {label} {optional ? <span className="text-[#9fd4ff]">(opzionale)</span> : null}
        </span>
        <input
          id={id}
          name="mc-name"
          type="text"
          autoComplete="off"
          spellCheck={false}
          value={value}
          onChange={(e) => set(e.target.value.slice(0, 16))}
          className={cn("mc-ui text-xl", fieldCls)}
          placeholder="Nick Java"
        />
      </label>
    );
  }
  return (
    <label htmlFor={id} className="block">
      <span className="mc-label text-[0.62rem] font-bold uppercase tracking-[0.16em] text-[var(--mc-gold)]">
        {label} {optional ? <span className="text-[#9fd4ff]">(opzionale)</span> : null}
      </span>
      <textarea
        id={id}
        name="appeal-field"
        value={value}
        onChange={(e) => set(e.target.value.slice(0, APPEAL_MAX))}
        rows={rows}
        className={cn("mc-ui resize-y text-xl leading-snug", fieldCls)}
      />
    </label>
  );
}

function StonePanel({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div
      className={cn("overflow-hidden border-4 border-[#1a1a1a]", className)}
      style={{
        background: stoneBg,
        boxShadow: "inset 3px 3px 0 rgba(255,255,255,0.08), inset -3px -3px 0 rgba(0,0,0,0.5)",
      }}
    >
      {children}
    </div>
  );
}

function McAppealForm({ type, token }: { type: McAppealType; token: string }) {
  const t = TEXT[type];
  const [state, setState] = useState<McAppealState | null>(null);
  const [loadErr, setLoadErr] = useState<{ text: string; disabled?: boolean } | null>(null);
  const [form, setForm] = useState<AppealDraft>({ mcName: "", reason: "", apology: "", extra: "", rules: false });
  const a = form;
  const rules = form.rules;
  const setRules = (v: boolean | ((r: boolean) => boolean)) =>
    setForm((f) => ({ ...f, rules: typeof v === "function" ? v(f.rules) : v }));
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(false);
  const [err, setErr] = useState("");
  const [sent, setSent] = useState(false);

  const draft = useFormDraft(`mc:${type}:form`, form, setForm, {
    watch: true,
    debounceMs: 280,
    isEmpty: (d) => !d.mcName.trim() && !d.reason.trim() && !d.apology.trim() && !d.extra.trim() && !d.rules,
  });

  const checkEligibility = async (nick: string) => {
    const name = nick.trim();
    if (!name) {
      setState(null);
      setLoadErr(null);
      return;
    }
    setChecking(true);
    setLoadErr(null);
    const r = await loadMcAppealState(token, type, name);
    setChecking(false);
    if (!r.ok) {
      setState(null);
      setLoadErr({ text: r.message, disabled: r.disabled });
      return;
    }
    setState(r.data);
  };

  useEffect(() => {
    setState(null);
    setLoadErr(null);
    setSent(false);
    const nick = form.mcName.trim();
    if (!nick) return;
    const tmr = window.setTimeout(() => void checkEligibility(nick), 450);
    return () => window.clearTimeout(tmr);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- re-check on type / nick
  }, [token, type, form.mcName]);

  const submit = async () => {
    if (!a.mcName.trim()) return setErr("Inserisci il nick Minecraft.");
    if (!a.reason.trim() || !a.apology.trim()) return setErr("Compila tutti i campi obbligatori.");
    if (!rules) return setErr("Devi accettare le regole del server per inviare la richiesta.");
    setBusy(true);
    setErr("");
    const r = await submitMcAppeal(token, type, {
      mcName: a.mcName.trim(),
      reason: a.reason.trim(),
      apology: a.apology.trim(),
      extra: a.extra.trim(),
    });
    setBusy(false);
    if (!r.ok) return setErr(r.message);
    draft.clear();
    setSent(true);
  };

  if (sent) {
    return (
      <StonePanel className="p-8 text-center sm:p-10">
        <CheckCircle2 className="mx-auto size-12 text-[var(--mc-emerald)]" />
        <p className="mc-title mt-5 text-[0.85rem] text-[var(--mc-gold)] sm:text-[1rem]">Richiesta inviata</p>
        <p className="mc-ui mx-auto mt-4 max-w-lg text-xl leading-snug text-[#b8d4ff]">
          Il bot ti scriverà in privato su Discord. Se entro 15 giorni non ricevi niente, la richiesta è da considerare
          respinta.
        </p>
      </StonePanel>
    );
  }

  return (
    <div className="space-y-5">
      <StonePanel>
        <div
          className="border-b-4 border-[#1a1a1a] px-5 py-4 sm:px-7"
          style={{ background: "linear-gradient(135deg, rgba(98,196,58,0.22), transparent 55%), rgba(0,0,0,0.28)" }}
        >
          <p className="mc-title text-[0.72rem] text-[var(--mc-emerald)] sm:text-[0.85rem]">Modulo {t.label}</p>
          <p className="mc-ui mt-2 text-lg text-[#b8d4ff]">Indica il nick Java e motiva la richiesta.</p>
        </div>

        <div className="space-y-5 px-5 py-6 sm:px-7">
          <Field label="Nick Minecraft" value={a.mcName} set={(v) => setForm((x) => ({ ...x, mcName: v }))} singleLine />

          {checking ? (
            <div className="mc-ui flex items-center gap-2 text-lg text-[#9fd4ff]">
              <Loader2 className="size-4 animate-spin text-[var(--mc-diamond)]" /> Controllo LiteBans…
            </div>
          ) : null}

          {loadErr ? (
            <div
              className="mc-ui border-2 border-[#1a1a1a] px-4 py-3 text-lg text-[#ffb4a8]"
              style={{ background: "rgba(196,58,58,0.22)", boxShadow: mcInset }}
            >
              {loadErr.text}
            </div>
          ) : null}

          {state ? (
            <div
              className="flex items-start gap-3 border-2 border-[#1a1a1a] p-4"
              style={{
                background: state.can_submit ? "rgba(98,196,58,0.14)" : "rgba(0,0,0,0.35)",
                boxShadow: mcInset,
              }}
            >
              {state.cooldown_until_ms ? (
                <Clock className="mt-0.5 size-5 shrink-0 text-[var(--mc-gold)]" />
              ) : state.can_submit ? (
                <Info className="mt-0.5 size-5 shrink-0 text-[var(--mc-diamond)]" />
              ) : (
                <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-[var(--mc-emerald)]" />
              )}
              <div className="min-w-0">
                <p className="mc-label text-[0.58rem] font-bold uppercase tracking-[0.2em] text-[var(--mc-gold)]">
                  Stato LiteBans
                </p>
                <p className="mc-ui mt-1 text-xl leading-snug text-[#e8f0ff]">
                  {state.message}
                  {state.mc_uuid ? (
                    <span className="mt-1 block text-base text-[#9fd4ff]">
                      {state.mc_name || a.mcName} · {state.mc_uuid}
                    </span>
                  ) : null}
                  {state.cooldown_until_ms > 0 ? ` Potrai riprovare dal ${dateTimeIt(state.cooldown_until_ms)}.` : null}
                </p>
              </div>
            </div>
          ) : null}

          {state?.can_submit ? (
            <>
              <Field label={t.why} value={a.reason} set={(v) => setForm((x) => ({ ...x, reason: v }))} />
              <Field
                label="Le tue scuse allo staff e alla community"
                value={a.apology}
                set={(v) => setForm((x) => ({ ...x, apology: v }))}
              />
              <Field
                label="Informazioni aggiuntive"
                optional
                rows={3}
                value={a.extra}
                set={(v) => setForm((x) => ({ ...x, extra: v }))}
              />
              <button
                type="button"
                role="checkbox"
                aria-checked={rules}
                onClick={() => setRules((r) => !r)}
                className="flex w-full gap-3 border-2 border-[#1a1a1a] bg-black/35 p-4 text-left transition hover:brightness-110"
                style={{ boxShadow: mcInset }}
              >
                <span
                  className={cn(
                    "mt-0.5 flex size-6 shrink-0 items-center justify-center border-2 border-[#1a1a1a]",
                    rules ? "mc-btn-grass" : "bg-[#2b2b2b]",
                  )}
                  style={{ boxShadow: mcInset }}
                >
                  {rules ? <Check className="size-3.5" /> : null}
                </span>
                <span>
                  <span className="mc-label block text-[0.62rem] font-bold uppercase tracking-[0.14em] text-[var(--mc-gold)]">
                    Accetto le regole del server
                  </span>
                  <span className="mc-ui mt-1.5 block text-lg leading-snug text-[#b8d4ff]">{t.rules}</span>
                </span>
              </button>
            </>
          ) : null}

          {err ? (
            <p
              className="mc-ui border-2 border-[#1a1a1a] px-4 py-3 text-lg text-[#ffb4a8]"
              style={{ background: "rgba(196,58,58,0.22)" }}
            >
              {err}
            </p>
          ) : null}

          {state?.can_submit ? (
            <button
              type="button"
              onClick={submit}
              disabled={busy}
              className="mc-label mc-btn-grass inline-flex w-full items-center justify-center gap-2 border-4 border-[#1a1a1a] px-6 py-3.5 text-[0.7rem] shadow-[inset_2px_2px_0_rgba(255,255,255,0.25),inset_-2px_-2px_0_rgba(0,0,0,0.25)] transition hover:brightness-110 disabled:opacity-60 sm:w-auto"
            >
              {busy ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
              {busy ? "Invio…" : `Invia ${t.label}`}
            </button>
          ) : null}
        </div>
      </StonePanel>
    </div>
  );
}

export function McAppelliBoard() {
  const { ready, token } = useAuth();
  const reduce = useReducedMotion() ?? false;
  const [type, setType] = useState<McAppealType>("unban");
  const t = TEXT[type];

  useEffect(() => {
    const sp = new URLSearchParams(location.search);
    const q = sp.get("tab") || sp.get("tipo") || location.hash.slice(1);
    if (q === "unmute" || q === "mc_unmute") setType("unmute");
  }, []);

  return (
    <div className={`mc-store relative isolate ${pressStart2p.variable} ${vt323.variable} ${silkscreen.variable}`}>
      <section className="relative flex min-h-[42svh] flex-col items-center justify-center overflow-hidden px-4 pb-10 pt-24 sm:min-h-[48svh] sm:px-6 sm:pb-12 sm:pt-28">
        <div className="pointer-events-none absolute inset-0 -z-10">
          <div
            className="absolute inset-0"
            style={{
              background:
                "radial-gradient(70% 55% at 50% 22%, rgba(98,196,58,0.28), transparent 58%), radial-gradient(50% 40% at 80% 70%, rgba(85,255,255,0.14), transparent 55%), radial-gradient(45% 35% at 15% 75%, rgba(255,216,61,0.12), transparent 50%), linear-gradient(180deg, #1a3a6e 0%, #1a3d18 38%, #2a180c 72%, #12081a 100%)",
            }}
          />
          <div
            className="absolute inset-0 opacity-[0.22]"
            style={{
              backgroundImage:
                "linear-gradient(rgba(255,255,255,0.06) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.06) 1px, transparent 1px)",
              backgroundSize: "32px 32px",
            }}
            aria-hidden
          />
          <div className="absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-espresso to-transparent" aria-hidden />
        </div>

        <div className="mx-auto flex w-full max-w-3xl flex-col items-center text-center">
          <motion.img
            src="/images/logo-mc-v4.png"
            alt="Vinili"
            width={326}
            height={147}
            initial={reduce ? false : { y: 14 }}
            animate={{ y: 0 }}
            transition={{ duration: 0.65 }}
            className="h-auto w-full max-w-[min(88vw,20rem)] object-contain drop-shadow-[0_0_28px_rgba(98,196,58,0.35)]"
            style={{ imageRendering: "pixelated" }}
            decoding="async"
          />
          <motion.h1
            initial={reduce ? false : { y: 12 }}
            animate={{ y: 0 }}
            transition={{ duration: 0.65, delay: 0.05 }}
            className="mc-title mt-7 text-[clamp(0.9rem,2.6vw,1.4rem)] text-[var(--mc-gold)]"
          >
            Appelli Minecraft
          </motion.h1>
          <motion.p
            initial={reduce ? false : { y: 10 }}
            animate={{ y: 0 }}
            transition={{ duration: 0.6, delay: 0.08 }}
            className="mc-ui mt-3 max-w-xl text-xl text-[#b8ffe0] sm:text-2xl"
          >
            Unban e unmute sul server (LiteBans). Anteprima high staff.
          </motion.p>
        </div>
      </section>

      <section className="mx-auto max-w-2xl space-y-6 px-4 pb-28 sm:px-6">
        <div className="flex justify-center">
          <div
            role="tablist"
            aria-label="Tipo di richiesta Minecraft"
            className="inline-flex border-4 border-[#1a1a1a] bg-black/40 p-1"
            style={{ boxShadow: mcInset }}
          >
            {(Object.keys(TEXT) as McAppealType[]).map((k) => {
              const active = type === k;
              return (
                <button
                  key={k}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setType(k)}
                  className={cn(
                    "mc-label inline-flex items-center gap-2 border-2 border-[#1a1a1a] px-4 py-2.5 text-[0.62rem] transition",
                    active
                      ? "mc-btn-grass shadow-[inset_2px_2px_0_rgba(255,255,255,0.25),inset_-2px_-2px_0_rgba(0,0,0,0.25)]"
                      : "bg-[#2b2b2b] text-[#c8e8ff] hover:brightness-110",
                  )}
                >
                  {TEXT[k].icon} {TEXT[k].label}
                </button>
              );
            })}
          </div>
        </div>

        {!ready ? (
          <div className="h-48 animate-pulse border-4 border-[#1a1a1a]" style={{ background: stoneBg }} />
        ) : !token ? (
          <StonePanel className="p-6 sm:p-8">
            <AuthGateCard title="Accedi per continuare" text="Accedi con Discord per inviare la richiesta Minecraft." />
          </StonePanel>
        ) : (
          <div className="space-y-6">
            <SubjectWorkflowChats token={token} queue="appelli" />
            <AnimatePresence mode="wait">
              <motion.div
                key={type}
                initial={reduce ? false : { opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduce ? undefined : { opacity: 0, y: -8 }}
                transition={{ duration: 0.2 }}
              >
                <McAppealForm type={type} token={token} />
              </motion.div>
            </AnimatePresence>
          </div>
        )}

        <StonePanel>
          <div className="border-b-4 border-[#1a1a1a] bg-black/35 px-5 py-4 sm:px-7">
            <p className="mc-title text-[0.72rem] text-[var(--mc-gold)] sm:text-[0.82rem]">Informazioni</p>
          </div>
          <ul className="space-y-3 px-5 py-5 sm:px-7">
            {t.info.map((i) => (
              <li key={i} className="mc-ui flex gap-2.5 text-lg text-[#c8e8ff]">
                <Check className="mt-1 size-4 shrink-0 text-[var(--mc-emerald)]" /> {i}
              </li>
            ))}
          </ul>
          <div className="border-t-4 border-[#1a1a1a] px-5 py-4 sm:px-7">
            <a
              href={page("/regole/")}
              className="mc-label mc-btn-diamond inline-flex items-center gap-2 border-4 border-[#1a1a1a] px-4 py-2.5 text-[0.62rem] shadow-[inset_2px_2px_0_rgba(255,255,255,0.25),inset_-2px_-2px_0_rgba(0,0,0,0.25)] transition hover:brightness-110"
            >
              <BookOpen className="size-4" /> Leggi le regole Minecraft
            </a>
          </div>
        </StonePanel>
      </section>
    </div>
  );
}

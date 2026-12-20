"use client";

import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Loader2,
  Send,
  Shield,
} from "lucide-react";
import { AuthGateCard } from "@/components/AuthGateCard";
import { SubjectWorkflowChats } from "@/components/staff/SubjectWorkflowChats";
import { clearDraft, useFormDraft } from "@/components/ui/form-drafts";
import { showToast } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import {
  MC_REQUIREMENTS,
  MC_ROLES,
  ROLE_INTROS,
  dateTimeIt,
  encodeMulti,
  loadEligibility,
  submitApplication,
  type Eligibility,
  type Question,
  type RoleType,
} from "@/lib/applications";
import { pressStart2p, silkscreen, vt323 } from "@/lib/fonts";
import { cn } from "@/lib/cn";
import { enqueue, isOfflineApiFailure, OFFLINE_TOAST_CANDIDATURE } from "@/lib/offline-queue";

type Answers = Record<string, string | string[]>;

const STEP = 4;
const draftName = (t: RoleType) => `candidature:${t}`;

const stoneBg =
  "repeating-linear-gradient(0deg, rgba(255,255,255,0.03) 0 8px, transparent 8px 16px), repeating-linear-gradient(90deg, rgba(0,0,0,0.12) 0 8px, transparent 8px 16px), linear-gradient(180deg, #3a3a3a 0%, #2a2a2a 40%, #1c1c1c 100%)";

const mcInset =
  "inset 2px 2px 0 rgba(255,255,255,0.12), inset -2px -2px 0 rgba(0,0,0,0.45)";

const INFO = [
  "L’esito arriva sul server Discord e nelle notifiche del sito",
  "Non serve aprire un ticket per chiedere l’esito",
  "Se entro 15 giorni non hai notizie, puoi ricandidarti",
  "Le risposte restano salvate in questo browser finché non invii",
];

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

function Field({
  q,
  n,
  value,
  set,
  readOnly,
  invalid,
}: {
  q: Question;
  n: number;
  value: string | string[] | undefined;
  set: (v: string | string[]) => void;
  readOnly?: boolean;
  invalid?: boolean;
}) {
  const id = `mc-cand-${q.id}`;
  const fieldCls = cn(
    "mt-2 w-full border-2 border-[#1a1a1a] bg-[#1a1a1a]/80 px-3 py-2.5 text-[#e8f0ff] outline-none shadow-[inset_2px_2px_0_rgba(0,0,0,0.55)] focus:border-[var(--mc-gold)]",
    invalid && "border-[var(--mc-redstone)]",
    readOnly && "cursor-not-allowed opacity-80",
  );
  const head = (
    <span className="mc-label text-[0.62rem] font-bold uppercase tracking-[0.16em] text-[var(--mc-gold)]">
      {n}. {q.text}
    </span>
  );

  if (q.kind === "choice") {
    const cur = typeof value === "string" ? value : "";
    return (
      <fieldset className="space-y-2">
        <legend className="w-full">{head}</legend>
        {q.hint ? <p className="mc-ui text-base text-[#9fd4ff]">{q.hint}</p> : null}
        <div className="space-y-2" role="radiogroup" aria-label={q.text}>
          {q.options!.map((o) => {
            const on = cur === o.value;
            return (
              <button
                key={o.value}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => set(o.value)}
                className={cn(
                  "mc-ui flex w-full items-center gap-3 border-2 border-[#1a1a1a] px-3 py-2.5 text-left text-lg transition hover:brightness-110",
                  on ? "bg-[var(--mc-grass)]/25 text-[#e8ffe8]" : "bg-black/35 text-[#c8e8ff]",
                )}
                style={{ boxShadow: mcInset }}
              >
                <span
                  className={cn(
                    "flex size-5 shrink-0 items-center justify-center border-2 border-[#1a1a1a]",
                    on ? "mc-btn-grass" : "bg-[#2b2b2b]",
                  )}
                >
                  {on ? <Check className="size-3" /> : null}
                </span>
                {o.label}
              </button>
            );
          })}
        </div>
      </fieldset>
    );
  }

  if (q.kind === "multi_choice") {
    const cur = Array.isArray(value) ? value : [];
    return (
      <fieldset className="space-y-2">
        <legend className="w-full">{head}</legend>
        {q.hint ? <p className="mc-ui text-base text-[#9fd4ff]">{q.hint}</p> : null}
        <div className="space-y-2">
          {q.options!.map((o) => {
            const on = cur.includes(o.value);
            return (
              <button
                key={o.value}
                type="button"
                role="checkbox"
                aria-checked={on}
                onClick={() => set(on ? cur.filter((x) => x !== o.value) : [...cur, o.value])}
                className={cn(
                  "mc-ui flex w-full items-center gap-3 border-2 border-[#1a1a1a] px-3 py-2.5 text-left text-lg transition hover:brightness-110",
                  on ? "bg-[var(--mc-grass)]/25 text-[#e8ffe8]" : "bg-black/35 text-[#c8e8ff]",
                )}
                style={{ boxShadow: mcInset }}
              >
                <span
                  className={cn(
                    "flex size-5 shrink-0 items-center justify-center border-2 border-[#1a1a1a]",
                    on ? "mc-btn-grass" : "bg-[#2b2b2b]",
                  )}
                >
                  {on ? <Check className="size-3" /> : null}
                </span>
                {o.label}
              </button>
            );
          })}
        </div>
      </fieldset>
    );
  }

  return (
    <label htmlFor={id} className="block">
      {head}
      {q.hint ? <p className="mc-ui mt-1 text-base text-[#9fd4ff]">{q.hint}</p> : null}
      {q.kind === "short" ? (
        <input
          id={id}
          value={(value as string) ?? ""}
          readOnly={readOnly}
          onChange={(e) => set(e.target.value)}
          placeholder={q.placeholder}
          className={cn("mc-ui text-xl", fieldCls)}
        />
      ) : (
        <textarea
          id={id}
          value={(value as string) ?? ""}
          onChange={(e) => set(e.target.value)}
          rows={4}
          placeholder={q.placeholder || "Scrivi qui…"}
          className={cn("mc-ui min-h-[6rem] resize-y text-xl leading-snug", fieldCls)}
        />
      )}
    </label>
  );
}

export function McCandidatureBoard() {
  const { ready, token, user, login } = useAuth();
  const reduce = useReducedMotion() ?? false;
  const role = MC_ROLES[0];
  const type: RoleType = role?.id || "mchelper";
  const questions = role?.questions || [];
  const steps = Math.max(1, Math.ceil(questions.length / STEP));

  const [elig, setElig] = useState<Eligibility | null>(null);
  const [eligErr, setEligErr] = useState<{ text: string; disabled?: boolean } | null>(null);
  const [answers, setAnswers] = useState<Answers>({});
  const [step, setStep] = useState(0);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ message: string; until?: number } | null>(null);
  const [missing, setMissing] = useState<Set<string>>(() => new Set());
  const review = step === steps;
  const me = elig?.mchelper;

  const draft = useFormDraft(draftName(type), answers, setAnswers, {
    watch: true,
    debounceMs: 280,
    isEmpty: (a) =>
      Object.keys(a)
        .filter((k) => k !== "id_discord")
        .every((k) => {
          const v = a[k];
          return Array.isArray(v) ? v.length === 0 : !String(v ?? "").trim();
        }),
  });

  useEffect(() => {
    if (!token) return;
    loadEligibility(token).then((r) => {
      if (r.ok) setElig(r.data);
      else setEligErr({ text: r.message, disabled: r.disabled });
    });
  }, [token]);

  useEffect(() => {
    if (!draft.restored || !user) return;
    setAnswers((a) => (a.id_discord === user.id ? a : { ...a, id_discord: user.id }));
  }, [draft.restored, user]);

  const set = (id: string, v: string | string[]) => {
    setAnswers((a) => ({ ...a, [id]: v }));
    setMissing((m) => {
      if (!m.has(id)) return m;
      const next = new Set(m);
      next.delete(id);
      return next;
    });
  };

  const filled = (q: Question) => {
    const v = answers[q.id];
    return Array.isArray(v) ? v.length > 0 : !!String(v ?? "").trim();
  };
  const pageQs = questions.slice(step * STEP, step * STEP + STEP);
  const firstEmpty = useMemo(() => questions.findIndex((q) => !filled(q)), [questions, answers]);

  const flagMissing = (ids: string[]) => {
    setMissing(new Set(ids));
    setErr("");
    window.setTimeout(() => {
      document.getElementById(`mc-field-${ids[0]}`)?.scrollIntoView({ block: "center", behavior: "smooth" });
    }, 60);
  };

  const next = () => {
    const miss = pageQs.filter((q) => !filled(q)).map((q) => q.id);
    if (miss.length) return flagMissing(miss);
    setErr("");
    setMissing(new Set());
    setStep((s) => s + 1);
    window.scrollTo({ top: (document.getElementById("mc-modulo")?.offsetTop ?? 0) - 80, behavior: "smooth" });
  };

  const submit = async () => {
    if (!token) return login();
    if (firstEmpty >= 0) {
      setStep(Math.floor(firstEmpty / STEP));
      return flagMissing(questions.filter((q) => !filled(q)).map((q) => q.id));
    }
    setBusy(true);
    setErr("");
    const payload: Record<string, string> = {};
    for (const q of questions) {
      const v = answers[q.id];
      payload[q.id] = Array.isArray(v) ? encodeMulti(v) : String(v ?? "").trim();
    }
    const r = await submitApplication(token, type, payload);
    setBusy(false);
    if (!r.ok) {
      if (isOfflineApiFailure(undefined, r.message)) {
        enqueue("candidature", { type, answers: payload });
        showToast(OFFLINE_TOAST_CANDIDATURE);
        draft.clear();
        clearDraft(draftName(type));
        setDone({ message: "Candidatura in coda: la inviamo appena torni online." });
        return;
      }
      return setErr(r.message);
    }
    draft.clear();
    clearDraft(draftName(type));
    setDone({ message: r.data.message, until: r.data.cooldown_until_ms });
  };

  const show = (v: string | string[] | undefined) => (Array.isArray(v) ? v.join(", ") : v || "—");
  const intro = ROLE_INTROS.mchelper;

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
            Candidature Minecraft
          </motion.h1>
          <motion.p
            initial={reduce ? false : { y: 10 }}
            animate={{ y: 0 }}
            transition={{ duration: 0.6, delay: 0.08 }}
            className="mc-ui mt-3 max-w-xl text-xl text-[#b8ffe0] sm:text-2xl"
          >
            Candidati come Helper sul Survival RPG
          </motion.p>
        </div>
      </section>

      <section className="mx-auto max-w-2xl space-y-6 px-4 pb-28 sm:px-6">
        {!ready ? (
          <div className="h-48 animate-pulse border-4 border-[#1a1a1a]" style={{ background: stoneBg }} />
        ) : !token ? (
          <StonePanel className="p-6 sm:p-8">
            <AuthGateCard title="Accedi per candidarti" text="Accedi con Discord per compilare il modulo Helper." />
          </StonePanel>
        ) : (
          <div className="space-y-6">
            <SubjectWorkflowChats token={token} queue="candidature" />

            <StonePanel>
              <div className="border-b-4 border-[#1a1a1a] bg-black/35 px-5 py-4 sm:px-7">
                <p className="mc-title text-[0.72rem] text-[var(--mc-gold)] sm:text-[0.82rem]">Requisiti</p>
              </div>
              <ul className="space-y-3 px-5 py-5 sm:px-7">
                {MC_REQUIREMENTS.map((r) => (
                  <li key={r} className="mc-ui flex gap-2.5 text-lg text-[#c8e8ff]">
                    <Check className="mt-1 size-4 shrink-0 text-[var(--mc-emerald)]" />
                    <span>{r.replace(/\[\[([^\|\]]+)\|[^\]]+\]\]/g, "$1").replace(/\[\[([^\]]+)\]\]/g, "$1")}</span>
                  </li>
                ))}
              </ul>
            </StonePanel>

            {eligErr ? (
              <StonePanel className="p-8 text-center">
                <p className="mc-title text-[0.85rem] text-[var(--mc-gold)]">
                  {eligErr.disabled ? "Candidature chiuse" : "Verifica non riuscita"}
                </p>
                <p className="mc-ui mt-3 text-xl text-[#b8d4ff]">{eligErr.text}</p>
              </StonePanel>
            ) : !elig ? (
              <StonePanel className="flex h-40 items-center justify-center">
                <p className="mc-ui flex items-center gap-2 text-xl text-[#9fd4ff]">
                  <Loader2 className="size-5 animate-spin text-[var(--mc-diamond)]" /> Controllo se puoi candidarti…
                </p>
              </StonePanel>
            ) : done ? (
              <StonePanel className="p-8 text-center sm:p-10">
                <CheckCircle2 className="mx-auto size-12 text-[var(--mc-emerald)]" />
                <p className="mc-title mt-5 text-[0.85rem] text-[var(--mc-gold)] sm:text-[1rem]">Candidatura inviata</p>
                <p className="mc-ui mx-auto mt-4 max-w-lg text-xl leading-snug text-[#b8d4ff]">{done.message}</p>
                {done.until ? (
                  <p className="mc-ui mt-3 text-lg text-[#9fd4ff]">Di nuovo dal {dateTimeIt(done.until)}</p>
                ) : null}
              </StonePanel>
            ) : !me?.eligible ? (
              <StonePanel className="p-8 text-center">
                <AlertTriangle className="mx-auto size-10 text-[var(--mc-gold)]" />
                <p className="mc-title mt-4 text-[0.8rem] text-[var(--mc-gold)]">Non puoi candidarti ora</p>
                <p className="mc-ui mt-3 text-xl text-[#b8d4ff]">
                  {me?.code === "cooldown" && me.cooldown_until_ms
                    ? `Hai già inviato una candidatura: potrai riprovare dal ${dateTimeIt(me.cooldown_until_ms)}.`
                    : me?.message || "Le candidature per questo ruolo non sono aperte."}
                </p>
              </StonePanel>
            ) : (
              <div id="mc-modulo" className="scroll-mt-24 space-y-5">
                <div className="flex justify-center">
                  <div
                    className="mc-label inline-flex items-center gap-2 border-4 border-[#1a1a1a] bg-black/40 px-4 py-2.5 text-[0.62rem] text-[#c8e8ff]"
                    style={{ boxShadow: mcInset }}
                  >
                    <Shield className="size-4 text-[var(--mc-gold)]" />
                    Helper · {questions.length} domande
                    {me.eligible ? (
                      <span className="inline-flex items-center gap-1 text-[var(--mc-emerald)]">
                        <CheckCircle2 className="size-3.5" /> ok
                      </span>
                    ) : null}
                  </div>
                </div>

                {intro?.body ? (
                  <StonePanel>
                    <div
                      className="border-b-4 border-[#1a1a1a] px-5 py-4 sm:px-7"
                      style={{
                        background:
                          "linear-gradient(135deg, rgba(98,196,58,0.22), transparent 55%), rgba(0,0,0,0.28)",
                      }}
                    >
                      <p className="mc-title text-[0.72rem] text-[var(--mc-emerald)] sm:text-[0.85rem]">
                        {intro.title}
                      </p>
                      <p className="mc-ui mt-2 text-lg text-[#b8d4ff]">{intro.body}</p>
                    </div>
                    {intro.highlight ? (
                      <p className="mc-ui px-5 py-4 text-lg text-[#c8e8ff] sm:px-7">{intro.highlight}</p>
                    ) : null}
                  </StonePanel>
                ) : null}

                <StonePanel>
                  <div
                    className="flex flex-wrap items-center justify-between gap-3 border-b-4 border-[#1a1a1a] px-5 py-4 sm:px-7"
                    style={{
                      background:
                        "linear-gradient(135deg, rgba(98,196,58,0.22), transparent 55%), rgba(0,0,0,0.28)",
                    }}
                  >
                    <div>
                      <p className="mc-title text-[0.72rem] text-[var(--mc-emerald)] sm:text-[0.85rem]">
                        Modulo Helper
                      </p>
                      <p className="mc-ui mt-1 text-lg text-[#b8d4ff]">
                        {review ? "Riepilogo" : `Parte ${step + 1} di ${steps}`}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5" aria-label={`Passo ${step + 1} di ${steps + 1}`}>
                      {Array.from({ length: steps + 1 }, (_, i) => (
                        <span
                          key={i}
                          className={cn(
                            "size-2.5 border border-[#1a1a1a]",
                            i <= step ? "bg-[var(--mc-gold)]" : "bg-[#2b2b2b]",
                          )}
                        />
                      ))}
                    </div>
                  </div>

                  <form
                    className="space-y-5 px-5 py-6 sm:px-7"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (review) void submit();
                      else next();
                    }}
                  >
                    <AnimatePresence mode="wait" initial={false}>
                      <motion.div
                        key={`mc-${step}`}
                        initial={reduce ? false : { opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={reduce ? undefined : { opacity: 0, y: -6 }}
                        transition={{ duration: 0.2 }}
                        className="space-y-5"
                      >
                        {review ? (
                          <dl className="space-y-3">
                            {questions.map((q, i) => (
                              <div
                                key={q.id}
                                className="border-2 border-[#1a1a1a] bg-black/35 px-4 py-3"
                                style={{ boxShadow: mcInset }}
                              >
                                <dt className="mc-label text-[0.55rem] text-[var(--mc-gold)]">
                                  {i + 1}. {q.text}
                                </dt>
                                <dd className="mc-ui mt-1.5 whitespace-pre-line break-words text-lg text-[#e8f0ff]">
                                  {show(answers[q.id])}
                                </dd>
                              </div>
                            ))}
                          </dl>
                        ) : (
                          pageQs.map((q, i) => (
                            <div key={q.id} id={`mc-field-${q.id}`} className="scroll-mt-28">
                              <Field
                                q={q}
                                n={step * STEP + i + 1}
                                value={answers[q.id]}
                                set={(v) => set(q.id, v)}
                                readOnly={q.id === "id_discord"}
                                invalid={missing.has(q.id)}
                              />
                            </div>
                          ))
                        )}
                      </motion.div>
                    </AnimatePresence>

                    {err ? (
                      <p
                        className="mc-ui border-2 border-[#1a1a1a] px-4 py-3 text-lg text-[#ffb4a8]"
                        style={{ background: "rgba(196,58,58,0.22)" }}
                        role="alert"
                      >
                        {err}
                      </p>
                    ) : null}

                    <div className="flex flex-wrap items-center justify-between gap-3 border-t-4 border-[#1a1a1a] pt-5">
                      <button
                        type="button"
                        onClick={() => (setErr(""), setStep((s) => Math.max(0, s - 1)))}
                        disabled={step === 0}
                        className="mc-label inline-flex items-center gap-2 border-2 border-[#1a1a1a] bg-[#2b2b2b] px-4 py-2.5 text-[0.62rem] text-[#c8e8ff] transition hover:brightness-110 disabled:invisible"
                      >
                        <ArrowLeft className="size-4" /> Indietro
                      </button>
                      {review ? (
                        <button
                          type="submit"
                          disabled={busy}
                          className="mc-label mc-btn-grass inline-flex items-center gap-2 border-4 border-[#1a1a1a] px-5 py-3 text-[0.7rem] shadow-[inset_2px_2px_0_rgba(255,255,255,0.25),inset_-2px_-2px_0_rgba(0,0,0,0.25)] transition hover:brightness-110 disabled:opacity-60"
                        >
                          {busy ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
                          {busy ? "Invio…" : "Invia candidatura"}
                        </button>
                      ) : (
                        <button
                          type="submit"
                          className="mc-label mc-btn-diamond inline-flex items-center gap-2 border-4 border-[#1a1a1a] px-5 py-3 text-[0.7rem] shadow-[inset_2px_2px_0_rgba(255,255,255,0.25),inset_-2px_-2px_0_rgba(0,0,0,0.25)] transition hover:brightness-110"
                        >
                          {step === steps - 1 ? "Rileggi" : "Avanti"} <ArrowRight className="size-4" />
                        </button>
                      )}
                    </div>
                  </form>
                </StonePanel>
              </div>
            )}
          </div>
        )}

        <StonePanel>
          <div className="border-b-4 border-[#1a1a1a] bg-black/35 px-5 py-4 sm:px-7">
            <p className="mc-title text-[0.72rem] text-[var(--mc-gold)] sm:text-[0.82rem]">Informazioni</p>
          </div>
          <ul className="space-y-3 px-5 py-5 sm:px-7">
            {INFO.map((i) => (
              <li key={i} className="mc-ui flex gap-2.5 text-lg text-[#c8e8ff]">
                {i.includes("15 giorni") ? (
                  <Clock className="mt-1 size-4 shrink-0 text-[var(--mc-gold)]" />
                ) : (
                  <Check className="mt-1 size-4 shrink-0 text-[var(--mc-emerald)]" />
                )}{" "}
                {i}
              </li>
            ))}
          </ul>
        </StonePanel>
      </section>
    </div>
  );
}

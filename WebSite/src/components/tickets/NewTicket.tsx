"use client";

import { EmojiInsertButton, emojiPickText, insertAtCaret } from "./EmojiInsertButton";
import { useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { BellRing, Camera, Check, Crown, Flag, Gem, Handshake, ImagePlus, KeyRound, LifeBuoy, Loader2, Send, Tag, UserPlus, UserRound, X } from "lucide-react";
import { useFormDraft } from "@/components/ui/form-drafts";
import { imageToDataUrl } from "@/lib/feedback";
import { MAX_CONTENT, MAX_IMAGE_BYTES, MAX_IMAGES, createTicket, enablePush, loadMeta, pushIsOn, type Category, type Ticket } from "@/lib/tickets";
import { cn } from "@/lib/cn";
import { EmojiText } from "@/components/discord/EmojiText";
import { UploadRightsHint } from "@/components/UploadRightsHint";
import { imageFilesFromClipboard } from "@/components/ui/image-attach";
import { turnstileGate } from "@/components/ui";

const DMCA_STARTER =
  "Segnalazione copyright\n\n1) Identità e indirizzo e-mail:\n2) Opera protetta e, ove disponibile, prova di titolarità o legittimazione a segnalare:\n3) URL o descrizione precisa del materiale contestato:\n4) Motivazione della richiesta di rimozione:\n";

type PerkKind = "selfie" | "follower" | "supporter";
type NewTicketDraft = { cat: string | null; text: string; perkKind: PerkKind | null };

const PERK_CHOICES: { id: PerkKind; label: string; hint: string; proof: string; icon: React.ReactNode }[] = [
  {
    id: "selfie",
    label: "Verifica selfie",
    hint: "Ruolo Verified, uguale per tutti.",
    proof: "Foto in cui si vede bene il viso, con in mano un foglio con il tuo nickname oppure il telefono aperto sul tuo profilo Discord.",
    icon: <Camera className="size-4" />,
  },
  {
    id: "follower",
    label: "Ruolo Follower",
    hint: "Segui Instagram o TikTok del server.",
    proof: "Screen del follow su Instagram @vinili.ds o TikTok @vinili.ds. Ne basta uno.",
    icon: <UserPlus className="size-4" />,
  },
  {
    id: "supporter",
    label: "Ruolo Supporter",
    hint: "Bio del profilo Discord.",
    proof: "Screen della bio con .gg/vinili, discord.gg/vinili o vinili.xyz.",
    icon: <Gem className="size-4" />,
  },
];

const ICONS: Record<string, React.ReactNode> = {
  supporto: <LifeBuoy className="size-5" />,
  partnership: <Handshake className="size-5" />,
  high: <Crown className="size-5" />,
  perks: <Gem className="size-5" />,
  mc_report: <Flag className="size-5" />,
  mc_tags: <Tag className="size-5" />,
  mc_account: <UserRound className="size-5" />,
  mc_password: <KeyRound className="size-5" />,
};

const MC_PLACEHOLDER: Record<string, string> = {
  mc_report: "Nick del player, cosa è successo e quando. Allega gli screen.",
  mc_tags: "Scrivi la tag che vuoi in chat, con colori o simboli.",
  mc_account: "Nick attuale, nick nuovo e una prova che l’account è tuo.",
  mc_password: "Nick Minecraft e una prova che l’account è tuo. Non scrivere la password.",
};

const readRaw = (f: File) =>
  new Promise<string>((ok, ko) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result));
    r.onerror = ko;
    r.readAsDataURL(f);
  });

/** Apertura di un ticket: categoria, notifiche (richieste dal bot per gli utenti), primo messaggio. */
export function NewTicket({ token, categories, isStaff, onCreated, onCancel }: { token: string; categories: Category[]; isStaff: boolean; onCreated: (t: Ticket) => void; onCancel?: () => void }) {
  const [form, setForm] = useState<NewTicketDraft>({ cat: null, text: "", perkKind: null });
  const cat = form.cat;
  const text = form.text;
  const perkKind = form.perkKind;
  const setCat = (id: string | null) => setForm((f) => ({ ...f, cat: id, perkKind: id === "perks" ? f.perkKind : null }));
  const setText = (v: string) => setForm((f) => ({ ...f, text: v }));
  const setPerkKind = (id: PerkKind) => setForm((f) => ({ ...f, perkKind: id }));
  const perkChoice = PERK_CHOICES.find((p) => p.id === perkKind) || null;
  const [images, setImages] = useState<string[]>([]);
  const [push, setPush] = useState<boolean | null>(isStaff ? true : null);
  const [pushBusy, setPushBusy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const messageRef = useRef<HTMLTextAreaElement>(null);

  const draft = useFormDraft("web_ticket_new", form, setForm, {
    watch: true,
    notify: false,
    debounceMs: 280,
    isEmpty: (d) => !d.cat && !d.text.trim() && !d.perkKind,
  });

  useEffect(() => {
    if (!isStaff) pushIsOn().then(setPush).catch(() => setPush(false));
  }, [isStaff]);

  useEffect(() => {
    try {
      const q = new URLSearchParams(window.location.search);
      if (q.get("dmca") !== "1") return;
      const supporto = categories.find((c) => c.id === "supporto")?.id || categories[0]?.id || null;
      setForm((f) => ({
        cat: f.cat || supporto,
        text: f.text.trim() ? f.text : DMCA_STARTER,
        perkKind: f.perkKind || null,
      }));
    } catch {
      /* ignore */
    }
  }, [categories]);

  const turnOnPush = () => {
    /* enablePush PRIMA di setState: altrimenti Edge/Chrome non aprono il popup permesso. */
    const pending = enablePush(token);
    setPushBusy(true);
    setErr("");
    void pending.then((r) => {
      setPushBusy(false);
      if (r.ok) setPush(true);
      else setErr(r.message || "Non sono riuscito ad attivare le notifiche.");
    });
  };

  const addFiles = async (files: FileList | File[] | null) => {
    if (!files) return;
    const out: string[] = [];
    for (const f of Array.from(files as ArrayLike<File>).slice(0, MAX_IMAGES - images.length)) {
      if (!/^image\//.test(f.type)) continue;
      try {
        out.push(f.type === "image/gif" && f.size <= MAX_IMAGE_BYTES ? await readRaw(f) : await imageToDataUrl(f));
      } catch {}
    }
    setImages((x) => [...x, ...out].slice(0, MAX_IMAGES));
  };

  const onPasteImages = (e: React.ClipboardEvent) => {
    const files = imageFilesFromClipboard(e.clipboardData);
    if (!files.length) return;
    e.preventDefault();
    void addFiles(files);
  };

  const submit = async () => {
    if (!cat) return setErr("Scegli una categoria.");
    if (cat === "perks" && !perkKind) return setErr("Scegli se serve la verifica selfie, il ruolo Follower o il ruolo Supporter.");
    if (cat === "perks" && !images.length) return setErr("Senza l’immagine della prova non puoi aprire il ticket.");
    if (cat !== "perks" && !text.trim() && !images.length) return setErr("Scrivi il motivo del ticket.");
    setErr("");
    let captcha = "";
    if (!isStaff) {
      const meta = await loadMeta(token);
      const siteKey = meta.ok ? String(meta.data.turnstileSiteKey || "").trim() : "";
      const needCaptcha = Boolean(meta.ok && meta.data.turnstileRequired && siteKey);
      if (needCaptcha) {
        const tok = await turnstileGate({
          siteKey,
          title: "Verifica anti-robot",
          message: "Conferma di non essere un robot prima di aprire il ticket.",
          confirmLabel: "Apri il ticket",
        });
        if (tok == null) return;
        if (!tok) return setErr("Completa la verifica anti-robot.");
        captcha = tok;
      }
    }
    setBusy(true);
    const r = await createTicket(token, cat, text.trim(), images, { turnstileToken: captcha, perkKind: cat === "perks" ? perkKind : null });
    setBusy(false);
    if (!r.ok) {
      if (r.error === "push_required") setPush(false);
      return setErr(r.message);
    }
    draft.clear();
    onCreated(r.data.ticket);
  };

  return (
    <div className="mx-auto w-full max-w-2xl p-4 sm:p-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.3em] text-caramel">Nuovo ticket</p>
          <h2 className="mt-0.5 font-display text-2xl font-semibold sm:text-3xl">Di cosa hai bisogno?</h2>
        </div>
        {onCancel && (
          <button type="button" onClick={onCancel} aria-label="Annulla" className="rounded-full p-2 text-crema/55 hover:bg-crema/8 hover:text-crema">
            <X className="size-5" />
          </button>
        )}
      </div>

      <div
        role="radiogroup"
        aria-label="Categoria"
        className={cn(
          "mt-4 grid items-stretch gap-2.5",
          categories.length === 3
            ? "sm:grid-cols-3"
            : categories.length === 1
              ? "grid-cols-1"
              : "sm:grid-cols-2",
        )}
      >
        {categories.map((c) => {
          const on = cat === c.id;
          return (
            <button
              key={c.id}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => setCat(c.id)}
              className={cn(
                "flex h-full gap-3 rounded-2xl p-3.5 text-left ring-1 transition-[transform,background-color,box-shadow,opacity] duration-200 ease-out",
                categories.length === 3 ? "flex-col sm:gap-2.5" : "flex-row",
                on ? "bg-gradient-to-b from-caramel/15 to-roast ring-caramel/60" : "bg-gradient-to-b from-caramel/[0.08] via-roast/80 to-roast ring-sand/15 hover:ring-sand/30",
              )}
            >
              <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-xl ring-1", on ? "bg-caramel text-ink ring-caramel" : "bg-crema/6 text-sand ring-sand/20")}>{ICONS[c.id] ?? <LifeBuoy className="size-5" />}</span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5 font-semibold">
                  <EmojiText text={c.label} /> {on && <Check className="size-4 text-ember" />}
                </span>
                <span className="mt-0.5 block text-sm leading-snug text-crema/55"><EmojiText text={c.description} /></span>
              </span>
            </button>
          );
        })}
      </div>

      {cat === "perks" && (
        <div className="mt-4">
          <p className="text-sm font-semibold text-crema/70">Cosa ti serve?</p>
          <div role="radiogroup" aria-label="Tipo di richiesta Perks" className="mt-2 grid gap-2">
            {PERK_CHOICES.map((choice) => {
              const on = perkKind === choice.id;
              return (
                <button
                  key={choice.id}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => setPerkKind(choice.id)}
                  className={cn(
                    "flex items-start gap-3 rounded-2xl p-3.5 text-left ring-1 transition-[background-color,box-shadow] duration-200",
                    on ? "bg-gradient-to-b from-caramel/15 to-roast ring-caramel/60" : "bg-crema/[0.04] ring-sand/15 hover:ring-sand/30",
                  )}
                >
                  <span className={cn("mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-xl ring-1", on ? "bg-caramel text-ink ring-caramel" : "bg-crema/6 text-sand ring-sand/20")}>{choice.icon}</span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5 font-semibold">
                      {choice.label} {on && <Check className="size-4 text-ember" />}
                    </span>
                    <span className="mt-0.5 block text-sm leading-snug text-crema/55">{choice.hint}</span>
                  </span>
                </button>
              );
            })}
          </div>
          {perkChoice && <p className="mt-2 text-sm leading-relaxed text-crema/65">{perkChoice.proof}</p>}
          <p className="mt-2 text-sm leading-relaxed text-crema/65">Senza l’immagine della prova il ticket non si può aprire.</p>
        </div>
      )}

      {push === false && (
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="mt-4 flex flex-wrap items-center gap-3 rounded-2xl bg-caramel/10 p-4 ring-1 ring-caramel/30">
          <BellRing className="size-5 shrink-0 text-ember" />
          <p className="min-w-0 flex-1 text-sm leading-relaxed text-crema/80">
            <strong className="text-crema">Attiva le notifiche</strong> per essere avvisato su ogni aggiornamento del ticket: servono per aprirne uno.
          </p>
          <button type="button" onClick={turnOnPush} disabled={pushBusy} className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-caramel to-ember px-4 py-2 text-sm font-semibold text-ink disabled:opacity-60">
            {pushBusy ? <Loader2 className="size-4 animate-spin" /> : <BellRing className="size-4" />} Attiva
          </button>
        </motion.div>
      )}

      <label htmlFor="message" className="mt-4 block">
        <span className="text-sm font-semibold text-crema/70">Il tuo messaggio</span>
        <textarea id="message" name="message"
          ref={messageRef}
          value={text}
          onChange={(e) => setText(e.target.value.slice(0, MAX_CONTENT))}
          onPaste={onPasteImages}
          rows={4}
          placeholder={cat === "perks" ? "Nota facoltativa per lo staff…" : (cat && MC_PLACEHOLDER[cat]) || "Spiega in breve il motivo del ticket…"}
          className="mt-1.5 w-full resize-y rounded-2xl bg-espresso/70 p-3.5 leading-relaxed outline-none ring-1 ring-sand/15 placeholder:text-crema/30 focus:ring-2 focus:ring-caramel/70"
        />
      </label>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {images.map((src, i) => (
          <span key={i} className="relative">
            <img src={src} alt="" className="size-16 rounded-lg object-cover ring-1 ring-sand/20" />
            <button type="button" aria-label={`Rimuovi immagine ${i + 1}`} onClick={() => setImages((x) => x.filter((_, j) => j !== i))} className="absolute -right-2 -top-2 rounded-full bg-crema p-1 text-espresso shadow">
              <X className="size-3" />
            </button>
          </span>
        ))}
        {images.length < MAX_IMAGES && (
          <button type="button" onClick={() => fileRef.current?.click()} className="inline-flex items-center gap-2 rounded-full bg-crema/6 px-3.5 py-2 text-sm font-semibold text-crema/70 ring-1 ring-sand/15 hover:text-crema">
            <ImagePlus className="size-4" /> {cat === "perks" ? "Allega la prova" : "Allega immagini"}
          </button>
        )}
        <EmojiInsertButton
          token={token}
          preferAbove={false}
          label="Aggiungi un'emoji"
          onPick={(pick) => setText(insertAtCaret(text, emojiPickText(pick), messageRef.current, MAX_CONTENT).next)}
          className="inline-flex items-center gap-2 rounded-full bg-crema/6 px-3.5 py-2 text-sm font-semibold text-crema/70 ring-1 ring-sand/15 hover:text-crema [&>svg]:size-4"
        >
          Emoji
        </EmojiInsertButton>
        <input name="attachments" ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => (addFiles(e.target.files), (e.target.value = ""))} />
        <span className="ml-auto text-xs text-crema/40 lining-nums">
          {text.length} / {MAX_CONTENT}
        </span>
      </div>
      <UploadRightsHint className="mt-2" />

      {err && <p className="mt-4 rounded-xl bg-[#a83a2c]/15 px-4 py-3 text-sm text-[#f0a493] light:text-[#a83a2c]">{err}</p>}

      <button
        type="button"
        onClick={submit}
        disabled={busy || push === false || (cat === "perks" && (!perkKind || !images.length))}
        className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-caramel to-ember px-6 py-3 font-semibold text-ink shadow-[0_12px_30px_-10px_rgba(226, 85, 255,0.7)] transition-[transform,filter,box-shadow] duration-200 ease-out hover:-translate-y-0.5 active:scale-[0.97] disabled:opacity-50"
      >
        {busy ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />} Apri il ticket
      </button>
    </div>
  );
}

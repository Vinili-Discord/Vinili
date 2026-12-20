"use client";

import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, Feather, Loader2, LogIn, MessageCircle, Pickaxe, Trash2 } from "lucide-react";
import { clearDraft, useFormDraft } from "@/components/ui/form-drafts";
import {
  deleteReview,
  submitReview,
  MAX_LEN,
  MIN_LEN,
  type Review,
  type ReviewKind,
  type StaffScope,
  type Staffer,
  type Viewer,
} from "@/lib/reviews";
import { cn } from "@/lib/cn";
import { confirmDialog } from "@/components/ui";
import { Avatar } from "../Avatar";
import { StarPicker } from "./Stars";

type ReviewDraft = { rating: number; content: string; staffId: string; staffScope: StaffScope | "" };

const STAFF_SCOPE_OPTS: { id: StaffScope; label: string; Icon: typeof MessageCircle }[] = [
  { id: "discord", label: "Discord", Icon: MessageCircle },
  { id: "minecraft", label: "Minecraft", Icon: Pickaxe },
];

function scopesOf(s: Staffer): StaffScope[] {
  const raw = Array.isArray(s.scopes) ? s.scopes : [];
  const out = raw.filter((x): x is StaffScope => x === "discord" || x === "minecraft");
  return out.length ? out : ["discord"];
}

/** "Lascia la tua firma nel guestbook": scrivi o modifica la tua recensione. */
export function Composer({
  kind,
  token,
  viewer,
  staffers,
  preferredStaffScope,
  staffScopeOptions,
  onStaffScopeChange,
  onLogin,
  onSaved,
}: {
  kind: ReviewKind;
  token: string | null;
  viewer: Viewer;
  staffers: Staffer[];
  preferredStaffScope?: StaffScope;
  /** Scope staff selezionabili (es. solo Discord finché MC non è pubblico). */
  staffScopeOptions?: StaffScope[];
  onStaffScopeChange?: (scope: StaffScope) => void;
  onLogin: () => void;
  onSaved: () => void;
}) {
  const scopeOpts = useMemo(() => {
    const allowed = staffScopeOptions?.length ? staffScopeOptions : (["discord"] as StaffScope[]);
    return STAFF_SCOPE_OPTS.filter((s) => allowed.includes(s.id));
  }, [staffScopeOptions]);
  const [form, setForm] = useState<ReviewDraft>({
    rating: 0,
    content: "",
    staffId: "",
    staffScope: preferredStaffScope || "discord",
  });
  const staffId = form.staffId;
  const staffScope = (form.staffScope || preferredStaffScope || "discord") as StaffScope;
  const rating = form.rating;
  const text = form.content;
  const setStaffId = (id: string) => {
    const target = staffers.find((s) => s.id === id);
    const scopes = target ? scopesOf(target) : (["discord"] as StaffScope[]);
    const lane = preferredStaffScope || (form.staffScope as StaffScope) || "discord";
    const prefer = scopes.includes(lane) ? lane : scopes[0] || "discord";
    setForm((f) => ({
      ...f,
      staffId: id,
      staffScope: prefer,
    }));
  };
  const pickStaffScope = (s: StaffScope) => {
    setForm((f) => {
      const keep = f.staffId && staffers.some((x) => x.id === f.staffId && scopesOf(x).includes(s));
      return { ...f, staffScope: s, staffId: keep ? f.staffId : "" };
    });
    onStaffScopeChange?.(s);
  };
  const setRating = (n: number) => setForm((f) => ({ ...f, rating: n }));
  const setText = (c: string) => setForm((f) => ({ ...f, content: c }));

  useEffect(() => {
    if (!preferredStaffScope) return;
    setForm((f) => {
      if (f.staffScope === preferredStaffScope) return f;
      const keep = f.staffId && staffers.some((x) => x.id === f.staffId && scopesOf(x).includes(preferredStaffScope));
      return { ...f, staffScope: preferredStaffScope, staffId: keep ? f.staffId : "" };
    });
  }, [preferredStaffScope, staffers]);

  const visibleStaffers = useMemo(() => {
    if (kind !== "staff") return staffers;
    const lane = preferredStaffScope || staffScope || "discord";
    return staffers.filter((s) => scopesOf(s).includes(lane));
  }, [staffers, kind, preferredStaffScope, staffScope]);

  const existing: Review | null = useMemo(() => {
    if (!viewer) return null;
    if (kind === "server") return viewer.serverReview;
    if (kind === "bot") return viewer.botReview;
    if (kind === "minecraft") return viewer.minecraftReview ?? null;
    return (
      viewer.staffReviews.find(
        (r) =>
          r.staffUserId === staffId &&
          (staffScope
            ? (r.staffScope || "discord") === staffScope
            : true),
      ) ?? null
    );
  }, [viewer, kind, staffId, staffScope]);

  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const draft = useFormDraft(`reviews:${kind}`, form, setForm, {
    watch: true,
    enabled: !existing,
    debounceMs: 280,
    isEmpty: (d) => !d.content.trim() && !d.rating && !d.staffId,
  });

  useEffect(() => {
    if (existing) {
      setForm((f) => ({
        ...f,
        rating: existing.rating,
        content: existing.content,
        staffScope: (existing.staffScope as StaffScope) || f.staffScope || "discord",
      }));
      clearDraft(`reviews:${kind}`);
    }
  }, [existing?.id, existing?.rating, existing?.content, existing?.staffScope, kind]);

  if (!token) {
    return (
      <div className="flex flex-col items-center gap-4 rounded-3xl bg-gradient-to-b from-caramel/[0.1] via-roast/85 to-roast p-8 text-center ring-1 ring-sand/12">
        <Feather className="size-7 text-caramel" />
        <p className="font-display text-2xl">Vuoi lasciare la tua firma?</p>
        <p className="max-w-sm text-sm text-crema/60">Accedi con Discord per scrivere una recensione e mettere mi piace a quelle degli altri.</p>
        <button type="button" onClick={onLogin} className="inline-flex items-center gap-2 rounded-full bg-[#5865f2] px-5 py-2.5 text-sm font-semibold text-white">
          <LogIn className="size-4" /> Accedi con Discord
        </button>
      </div>
    );
  }

  if (kind === "staff" && viewer && !viewer.canWriteStaffReview) {
    return (
      <div className="rounded-3xl bg-gradient-to-b from-caramel/[0.1] via-roast/85 to-roast p-6 text-center text-sm text-crema/60 ring-1 ring-sand/12">
        Fai parte dello staff: le recensioni allo staff le lasciano i membri. 🙂
      </div>
    );
  }

  const len = text.trim().length;
  const valid = rating > 0 && len >= MIN_LEN && (kind !== "staff" || (!!staffId && !!staffScope));

  const save = async () => {
    if (!valid || !token) return;
    setBusy(true);
    setMsg(null);
    const res = await submitReview(token, {
      kind,
      rating,
      content: text.trim(),
      ...(kind === "staff" ? { staffUserId: staffId, staffScope: staffScope as StaffScope } : {}),
    });
    setBusy(false);
    setMsg(res.ok ? { ok: true, text: res.message || (existing ? "Recensione aggiornata!" : "Grazie, recensione pubblicata!") } : { ok: false, text: res.message });
    if (res.ok) {
      draft.clear();
      onSaved();
    }
  };

  const remove = async () => {
    if (!existing || !token) return;
    const sure = await confirmDialog({
      title: "Eliminare la recensione?",
      message: "Sparisce dalla pagina insieme a like e risposte. Non si può annullare.",
      confirmLabel: "Elimina",
      danger: true,
    });
    if (!sure) return;
    setBusy(true);
    const res = await deleteReview(token, existing.id);
    setBusy(false);
    setMsg(res.ok ? { ok: true, text: "Recensione eliminata." } : { ok: false, text: res.message });
    if (res.ok) {
      setForm((f) => ({ ...f, rating: 0, content: "" }));
      onSaved();
    }
  };

  const placeholder =
    kind === "server"
      ? "Racconta com'è stare sul Discord…"
      : kind === "bot"
        ? "Racconta come ti trovi con Vinili…"
        : kind === "minecraft"
          ? "Racconta com'è sul server Minecraft…"
          : "Come ti sei trovato con questa persona dello staff?";

  return (
    <div className="rounded-3xl bg-gradient-to-br from-mocha/80 to-roast p-6 ring-1 ring-sand/15 sm:p-7">
      <p className="flex items-center gap-2 font-display text-2xl font-semibold">
        <Feather className="size-5 text-caramel" /> {existing ? "La tua recensione" : "Lascia la tua firma"}
      </p>

      {kind === "staff" && (
        <div className="mt-5 space-y-5">
          {scopeOpts.length > 1 ? (
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-crema/45">Dove li recensisci?</p>
              <div className="mt-2 flex flex-wrap gap-2" role="tablist" aria-label="Staff Discord o Minecraft">
                {scopeOpts.map((s) => {
                  const on = staffScope === s.id;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      role="tab"
                      aria-selected={on}
                      onClick={() => pickStaffScope(s.id)}
                      className={cn(
                        "inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-sm font-semibold ring-1 transition-colors",
                        on ? "bg-caramel/20 text-crema ring-caramel/50" : "bg-crema/5 text-crema/70 ring-sand/15 hover:text-crema",
                      )}
                    >
                      <s.Icon className="size-3.5" aria-hidden />
                      {s.label}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-crema/45">Chi vuoi recensire?</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {visibleStaffers.length === 0 ? (
                <p className="text-sm text-crema/50">
                  {staffScope === "minecraft"
                    ? "Nessuno staff Minecraft recensibile al momento."
                    : "Nessuno staff Discord recensibile al momento."}
                </p>
              ) : (
                visibleStaffers.map((s) => {
                  const done = viewer?.staffReviews.some(
                    (r) => r.staffUserId === s.id && (r.staffScope || "discord") === staffScope,
                  );
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setStaffId(s.id)}
                      aria-pressed={staffId === s.id}
                      className={cn(
                        "inline-flex items-center gap-2 rounded-full py-1 pl-1 pr-3 text-sm ring-1 transition-colors",
                        staffId === s.id ? "bg-caramel/20 text-crema ring-caramel/50" : "bg-crema/5 text-crema/70 ring-sand/15 hover:text-crema",
                      )}
                    >
                      <Avatar userId={s.id} src={s.avatarUrl} name={s.name} className="size-7 text-xs" />
                      <span className="max-w-32 truncate">{s.name}</span>
                      {done && <Check className="size-3.5 text-emerald-300" />}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      <div className="mt-5">
        <StarPicker value={rating} onChange={setRating} />
      </div>
      <textarea
        name="review"
        value={text}
        onChange={(e) => setText(e.target.value.slice(0, MAX_LEN))}
        rows={4}
        placeholder={placeholder}
        className="mt-4 w-full resize-y rounded-2xl bg-espresso px-4 py-3 text-crema ring-1 ring-sand/15 placeholder:text-crema/35 focus:outline-none focus:ring-2 focus:ring-caramel/50"
      />
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <span className={cn("text-xs tabular-nums", len > 0 && len < MIN_LEN ? "text-amber-300" : "text-crema/40")}>
          {len < MIN_LEN ? `ancora ${MIN_LEN - len} caratteri` : `${len}/${MAX_LEN}`}
        </span>
        {existing ? (
          <button type="button" onClick={() => void remove()} disabled={busy} className="inline-flex items-center gap-1.5 text-sm text-crema/50 hover:text-red-300 disabled:opacity-40">
            <Trash2 className="size-4" /> Elimina
          </button>
        ) : null}
        <button
          type="button"
          onClick={save}
          disabled={!valid || busy}
          className="ml-auto inline-flex items-center gap-2 rounded-full bg-gradient-to-b from-caramel to-[#c119df] px-5 py-2.5 text-sm font-semibold text-ink shadow-[0_10px_24px_-12px_rgba(226, 85, 255,0.9)] disabled:opacity-40"
        >
          {busy && <Loader2 className="size-4 animate-spin" />}
          {existing ? "Aggiorna" : "Pubblica"}
        </button>
      </div>
      <AnimatePresence>
        {msg && (
          <motion.p initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className={cn("mt-3 text-sm", msg.ok ? "text-emerald-300" : "text-red-300")}>
            {msg.text}
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  );
}

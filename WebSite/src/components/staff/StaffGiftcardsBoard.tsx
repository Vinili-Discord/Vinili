"use client";

import { useCallback, useEffect, useState } from "react";
import { Copy, Gift, Loader2, Check } from "lucide-react";
import { useStaff } from "@/components/staff/StaffShell";
import { showToast } from "@/components/ui";
import { cn } from "@/lib/cn";
import { staffGiftcardPacks, staffMintGiftcard } from "@/lib/mcGiftcards";

const CUSTOM = "__custom__";

/** High Staff: genera codici giftcard MC. */
export function StaffGiftcardsBoard() {
  const { token } = useStaff();
  const [packs, setPacks] = useState<{ id: string; amountEur: number; label: string }[]>([]);
  const [packId, setPackId] = useState("gift-25");
  const [customEur, setCustomEur] = useState("25");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [lastCode, setLastCode] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    void staffGiftcardPacks(token).then((r) => {
      if (!alive) return;
      setLoading(false);
      if (!r.ok) return;
      const list = r.data.packs || [];
      setPacks(list);
      if (list.length && !list.some((p) => p.id === packId)) setPackId(list[0].id);
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const mint = useCallback(async () => {
    setBusy(true);
    setLastCode(null);
    setCopied(false);
    const body =
      packId === CUSTOM
        ? { amountEur: Number(customEur.replace(",", ".")), note: note.trim() || undefined }
        : { packId, note: note.trim() || undefined };
    const r = await staffMintGiftcard(token, body);
    setBusy(false);
    if (!r.ok) return showToast(r.message, true);
    const code = String(r.data.code || "");
    setLastCode(code);
    showToast("Giftcard generata");
  }, [token, packId, customEur, note]);

  const copy = async () => {
    if (!lastCode) return;
    try {
      await navigator.clipboard.writeText(lastCode);
      setCopied(true);
      showToast("Codice copiato");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      showToast("Copia non riuscita", true);
    }
  };

  if (loading) {
    return (
      <div className="grid place-items-center py-16">
        <Loader2 className="size-6 animate-spin text-caramel" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-lg space-y-6">
      <div className="rounded-3xl bg-crema/[0.04] p-6 ring-1 ring-sand/15">
        <p className="flex items-center gap-2 text-sm font-semibold text-crema">
          <Gift className="size-4 text-caramel" /> Genera giftcard
        </p>
        <p className="mt-1 text-xs leading-relaxed text-crema/50">
          Crea un codice univoco da 12 caratteri. Il destinatario lo riscatta in checkout store (ranks, upgrade e pack).
        </p>

        <label className="mt-5 block text-xs font-medium text-crema/60">Importo</label>
        <select
          value={packId}
          onChange={(e) => setPackId(e.target.value)}
          className="mt-1.5 w-full rounded-2xl bg-espresso px-4 py-3 text-sm text-crema ring-1 ring-sand/15 outline-none focus:ring-caramel/40"
        >
          {packs.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
          <option value={CUSTOM}>Importo personalizzato…</option>
        </select>

        {packId === CUSTOM ? (
          <input
            type="text"
            inputMode="decimal"
            value={customEur}
            onChange={(e) => setCustomEur(e.target.value)}
            placeholder="Es. 40"
            className="mt-3 w-full rounded-2xl bg-espresso px-4 py-3 text-sm text-crema ring-1 ring-sand/15 outline-none focus:ring-caramel/40"
          />
        ) : null}

        <label className="mt-4 block text-xs font-medium text-crema/60">Nota (opzionale)</label>
        <input
          value={note}
          onChange={(e) => setNote(e.target.value.slice(0, 200))}
          placeholder="Es. premio evento, rimborso…"
          className="mt-1.5 w-full rounded-2xl bg-espresso px-4 py-3 text-sm text-crema ring-1 ring-sand/15 outline-none focus:ring-caramel/40"
        />

        <button
          type="button"
          disabled={busy}
          onClick={() => void mint()}
          className={cn(
            "mt-5 flex w-full items-center justify-center gap-2 rounded-full bg-gradient-to-br from-caramel to-ember px-6 py-3.5 text-sm font-semibold text-espresso shadow-[0_14px_40px_-12px_var(--color-caramel)] transition hover:brightness-110 disabled:opacity-60",
          )}
        >
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Gift className="size-4" />}
          Genera codice
        </button>
      </div>

      {lastCode ? (
        <div className="rounded-3xl bg-gradient-to-br from-caramel/15 to-crema/[0.03] p-6 ring-1 ring-caramel/35">
          <p className="text-xs font-medium text-crema/55">Codice generato</p>
          <p className="mt-2 font-mono text-2xl tracking-[0.2em] text-crema">{lastCode}</p>
          <button
            type="button"
            onClick={() => void copy()}
            className="mt-4 inline-flex items-center gap-2 rounded-full bg-crema/[0.08] px-4 py-2 text-sm font-semibold text-crema ring-1 ring-sand/20 hover:bg-crema/12"
          >
            {copied ? <Check className="size-4 text-caramel" /> : <Copy className="size-4" />}
            {copied ? "Copiato" : "Copia"}
          </button>
        </div>
      ) : null}
    </div>
  );
}

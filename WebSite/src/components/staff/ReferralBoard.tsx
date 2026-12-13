"use client";

import { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, Coins, Copy, Crown, HandCoins, Link2, Loader2, Megaphone, PenLine, Share2, ShoppingBag, Users, Wallet, X } from "lucide-react";
import { useStaff } from "@/components/staff/StaffShell";
import { Avatar } from "@/components/Avatar";
import { Select, showToast } from "@/components/ui";
import { cn } from "@/lib/cn";
import { useLiveRefresh } from "@/lib/use-live-refresh";
import { loadStaffReferralMe, staffReferralAction, type ReferralSale, type StaffReferralMe } from "@/lib/staffReferral";

function eur(n: number) {
  return `${Number(n || 0).toLocaleString("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
}

function kindLabel(s: ReferralSale) {
  if (s.kind === "donator") return "Donator";
  if (s.kind === "vip") return "VIP";
  if (s.kind === "vipPlus") return "VIP+";
  if (s.kind === "sponsor") {
    const m = s.sponsorMeta;
    if (m?.label) return m.label;
    if (m?.event) return "Sponsor · evento";
    return m?.days ? `Sponsor · ${m.days} giorni` : "Sponsor";
  }
  return s.kind;
}

/** Le chiavi del bot in parole: quanto prende lo staffer su ogni pacchetto. */
const COMMISSION_ROWS: { key: string; label: string; icon: typeof Crown }[] = [
  { key: "donator", label: "Donator", icon: Crown },
  { key: "vip", label: "VIP", icon: Crown },
  { key: "vipPlus", label: "VIP+", icon: Crown },
  { key: "sponsor7", label: "Sponsor 7 giorni", icon: Megaphone },
  { key: "sponsor14", label: "Sponsor 14 giorni", icon: Megaphone },
  { key: "sponsor30", label: "Sponsor 30 giorni", icon: Megaphone },
  { key: "sponsorEvent", label: "Sponsor evento o permanente", icon: Megaphone },
];

const STATUS: Record<string, { label: string; cls: string }> = {
  paid: { label: "Pagata", cls: "bg-[#3fb67a]/15 text-[#7be0a5] ring-[#3fb67a]/30" },
  void: { label: "Annullata", cls: "bg-crema/[0.05] text-crema/45 ring-sand/15" },
  pending: { label: "Da pagare", cls: "bg-caramel/15 text-crema ring-caramel/35" },
};

function SaleRow({ sale, high, onRefresh }: { sale: ReferralSale; high?: boolean; onRefresh: () => void }) {
  const { token } = useStaff();
  const [busy, setBusy] = useState("");
  const st = STATUS[sale.status] || STATUS.pending;
  const act = async (status: "paid" | "void") => {
    setBusy(status);
    const r = await staffReferralAction(token, { action: "set_status", saleId: sale.id, status });
    setBusy("");
    if (!r.ok) return showToast(r.message, true);
    showToast(status === "paid" ? "Segnata come pagata" : "Vendita annullata");
    onRefresh();
  };
  return (
    <li className="flex flex-wrap items-center gap-3 px-4 py-3">
      {sale.buyer ? (
        <Avatar src={sale.buyer.avatarUrl} name={sale.buyer.displayName} userId={sale.buyer.userId} className="size-9 rounded-full" noPresence />
      ) : (
        <span className="grid size-9 place-items-center rounded-full bg-crema/[0.06] text-crema/45">
          <ShoppingBag className="size-4" />
        </span>
      )}
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-crema">
          {kindLabel(sale)} <span className="font-normal text-crema/45">· {sale.buyer?.displayName || "acquirente"}</span>
        </p>
        <p className="truncate text-xs text-crema/45">
          {sale.createdAt ? new Date(sale.createdAt).toLocaleDateString("it-IT", { day: "numeric", month: "short" }) : "—"}
          {high && sale.staff ? ` · venduta da ${sale.staff.displayName}` : ""}
          {` · spesa ${eur(sale.amountEur)}`}
        </p>
      </div>
      <div className="text-right">
        <p className="font-display text-lg font-semibold lining-nums text-crema">{eur(sale.commissionEur)}</p>
        <p className="text-[0.7rem] text-crema/40">{sale.percent}%</p>
      </div>
      <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1", st.cls)}>{st.label}</span>
      {high && sale.status !== "void" ? (
        <div className="flex w-full justify-end gap-1.5 sm:w-auto">
          {sale.status !== "paid" ? (
            <button
              type="button"
              disabled={!!busy}
              onClick={() => void act("paid")}
              className="inline-flex items-center gap-1 rounded-full bg-[#3fb67a]/20 px-3 py-1 text-xs font-semibold text-[#7be0a5] ring-1 ring-[#3fb67a]/40 disabled:opacity-50"
            >
              {busy === "paid" ? <Loader2 className="size-3 animate-spin" /> : <Check className="size-3" />} Pagata
            </button>
          ) : null}
          <button
            type="button"
            disabled={!!busy}
            onClick={() => void act("void")}
            className="inline-flex items-center gap-1 rounded-full bg-crema/[0.05] px-3 py-1 text-xs font-semibold text-crema/55 ring-1 ring-sand/15 hover:text-[#f0a493] disabled:opacity-50"
          >
            {busy === "void" ? <Loader2 className="size-3 animate-spin" /> : <X className="size-3" />} Annulla
          </button>
        </div>
      ) : null}
    </li>
  );
}

function Money({ label, value, tone }: { label: string; value: number; tone: "wait" | "ok" }) {
  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-3xl p-5 ring-1",
        tone === "wait" ? "bg-gradient-to-br from-caramel/15 to-crema/[0.02] ring-caramel/30" : "bg-gradient-to-br from-[#3fb67a]/12 to-crema/[0.02] ring-[#3fb67a]/25",
      )}
    >
      <span aria-hidden className={cn("pointer-events-none absolute -right-8 -top-8 size-28 rounded-full blur-2xl", tone === "wait" ? "bg-caramel/30" : "bg-[#3fb67a]/25")} />
      <p className={cn("relative text-xs font-semibold uppercase tracking-widest", tone === "wait" ? "text-caramel" : "text-[#7be0a5]")}>{label}</p>
      <p className="relative mt-1 font-display text-3xl font-semibold lining-nums text-crema">{eur(value)}</p>
    </div>
  );
}

type View = "mine" | "all" | "register";

/** Referral: il tuo link, come funziona, quanto guadagni, le tue vendite. High Staff: anche tutte le vendite e la registrazione a mano. */
export function ReferralBoard() {
  const { token, access } = useStaff();
  const [data, setData] = useState<StaffReferralMe | null>(null);
  const [err, setErr] = useState("");
  const [view, setView] = useState<View>("mine");
  const [copied, setCopied] = useState("");
  const high = Boolean(access.isHighStaff);

  const refresh = useCallback(async () => {
    if (!token) return;
    try {
      const r = await Promise.race([
        loadStaffReferralMe(token),
        new Promise<never>((_, reject) => window.setTimeout(() => reject(new Error("timeout")), 25_000)),
      ]);
      if (!r.ok) {
        setErr(r.message || "Non riesco a caricare le vendite.");
        return;
      }
      setErr("");
      setData(r.data);
    } catch {
      setErr("Caricamento troppo lento. Riprova tra poco.");
    }
  }, [token]);

  useEffect(() => {
    void refresh();
  }, [refresh]);
  /* tempo reale: il bot avvisa quando una vendita viene registrata, pagata o annullata */
  useLiveRefresh(refresh, { topics: ["sales"], intervalMs: 90_000, boot: false });

  const copy = async (id: string, url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(id);
      showToast("Link copiato");
      setTimeout(() => setCopied(""), 1500);
    } catch {
      showToast("Copia non riuscita", true);
    }
  };

  if (err && !data)
    return (
      <div className="space-y-3 rounded-2xl bg-[#a83a2c]/15 px-4 py-4 text-sm text-[#f0a493] ring-1 ring-[#a83a2c]/25">
        <p>{err}</p>
        <button
          type="button"
          onClick={() => {
            setErr("");
            void refresh();
          }}
          className="rounded-full bg-crema/10 px-3 py-1.5 text-xs font-semibold text-crema ring-1 ring-sand/20 hover:bg-crema/15"
        >
          Riprova
        </button>
      </div>
    );
  if (!data)
    return (
      <div className="grid place-items-center gap-2 py-20 text-crema/50">
        <Loader2 className="size-6 animate-spin text-caramel" />
        <p className="text-xs">Carico le vendite…</p>
      </div>
    );

  const views: { id: View; label: string; icon: typeof Link2 }[] = [
    { id: "mine", label: "Il mio link", icon: Link2 },
    ...(high
      ? [
          { id: "all" as View, label: "Vendite di tutti", icon: Users },
          { id: "register" as View, label: "Registra a mano", icon: PenLine },
        ]
      : []),
  ];

  return (
    <div className="space-y-8">
      {views.length > 1 ? (
        <div className="flex flex-wrap gap-2">
          {views.map((v) => {
            const Icon = v.icon;
            const on = view === v.id;
            return (
              <button
                key={v.id}
                type="button"
                onClick={() => setView(v.id)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold ring-1 transition-[background-color,box-shadow,color]",
                  on ? "bg-caramel/20 text-crema ring-caramel/45 shadow-[0_0_20px_-8px_var(--color-caramel)]" : "bg-crema/[0.04] text-crema/60 ring-sand/15 hover:text-crema",
                )}
              >
                <Icon className={cn("size-4", on && "text-caramel")} /> {v.label}
              </button>
            );
          })}
        </div>
      ) : null}

      <AnimatePresence mode="wait">
        <motion.div key={view} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.2 }} className="space-y-8">
          {view === "mine" ? (
            <>
              {/* il link */}
              <section className="relative overflow-hidden rounded-[2rem] bg-gradient-to-br from-caramel/15 via-crema/[0.04] to-ember/10 p-6 ring-1 ring-caramel/30 sm:p-8">
                <span aria-hidden className="pointer-events-none absolute -left-16 -top-16 size-56 rounded-full bg-caramel/25 blur-3xl" />
                <span aria-hidden className="pointer-events-none absolute -bottom-20 right-0 size-56 rounded-full bg-ember/15 blur-3xl" />
                <div className="relative flex items-center gap-3">
                  <Avatar src={data.me.avatarUrl} name={data.me.displayName} userId={data.me.userId} className="size-11 rounded-full" />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold uppercase tracking-widest text-caramel">Il tuo link</p>
                    <p className="truncate font-display text-xl font-semibold text-crema">{data.me.displayName}</p>
                  </div>
                </div>
                <div className="relative mt-5 flex flex-col gap-2 sm:flex-row">
                  <p className="min-w-0 flex-1 truncate rounded-2xl bg-espresso/70 px-4 py-3.5 font-mono text-sm text-crema/85 ring-1 ring-sand/15">{data.links.landing.replace(/^https:\/\//, "")}</p>
                  <button
                    type="button"
                    onClick={() => void copy("landing", data.links.landing)}
                    className="inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-caramel to-ember px-5 py-3.5 font-semibold text-ink shadow-[0_12px_32px_-12px_var(--color-ember)] transition-[filter,transform] hover:brightness-110 active:scale-[0.98]"
                  >
                    {copied === "landing" ? <Check className="size-4" /> : <Copy className="size-4" />} {copied === "landing" ? "Copiato" : "Copia link"}
                  </button>
                </div>
                <p className="relative mt-3 text-sm text-crema/60">
                  Codice da scrivere nel checkout:{" "}
                  <button
                    type="button"
                    onClick={() => void copy("code", data.links.code)}
                    className="inline-flex items-center gap-1 rounded-full bg-crema/[0.07] px-2.5 py-0.5 font-mono font-semibold text-crema ring-1 ring-sand/15 hover:bg-crema/10"
                  >
                    {copied === "code" ? <Check className="size-3 text-[#7be0a5]" /> : null}
                    {data.links.code}
                  </button>
                  <span className="text-crema/40"> · di solito è il tuo username Discord</span>
                </p>
                <div className="relative mt-3 flex flex-wrap items-center gap-2 text-xs text-crema/50">
                  <span>Oppure manda direttamente a:</span>
                  {(
                    [
                      ["donazioni", "Donazioni", data.links.donazioni],
                      ["sponsor", "Sponsor", data.links.sponsor],
                    ] as const
                  ).map(([id, label, url]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => void copy(id, url)}
                      className="inline-flex items-center gap-1 rounded-full bg-crema/[0.06] px-3 py-1 font-semibold text-crema/75 ring-1 ring-sand/15 hover:bg-crema/10"
                    >
                      {copied === id ? <Check className="size-3 text-[#7be0a5]" /> : <Copy className="size-3 text-caramel" />} {label}
                    </button>
                  ))}
                </div>
              </section>

              {/* come funziona */}
              <section className="grid gap-3 sm:grid-cols-3">
                {(
                  [
                    [Share2, "Condividi il link", "Mandalo a chi pensa di donare o sponsorizzare."],
                    [ShoppingBag, "Qualcuno compra", "Entro 30 giorni dall’apertura del link, anche senza rifarlo cliccare."],
                    [HandCoins, "Ricevi la tua parte", "Una percentuale di quello che ha speso, pagata dall’High Staff."],
                  ] as const
                ).map(([Icon, title, text], i) => (
                  <div key={title} className="relative overflow-hidden rounded-3xl bg-crema/[0.03] p-5 ring-1 ring-sand/12">
                    <span className="absolute right-4 top-3 font-display text-4xl font-bold text-crema/[0.06]">{i + 1}</span>
                    <Icon className="size-5 text-caramel" />
                    <p className="mt-3 font-semibold text-crema">{title}</p>
                    <p className="mt-1 text-sm leading-relaxed text-crema/55">{text}</p>
                  </div>
                ))}
              </section>

              {/* quanto guadagni */}
              <section>
                <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-crema/75">
                  <Coins className="size-4 text-caramel" /> Quanto guadagni
                </h3>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {COMMISSION_ROWS.filter((r) => data.commissionHints[r.key]).map((r) => (
                    <div key={r.key} className="flex items-center justify-between gap-2 rounded-2xl bg-crema/[0.03] px-3.5 py-2.5 ring-1 ring-sand/12">
                      <span className="min-w-0 truncate text-sm text-crema/70">{r.label}</span>
                      <span className="font-display text-lg font-semibold text-crema">{data.commissionHints[r.key]}</span>
                    </div>
                  ))}
                </div>
              </section>

              {/* soldi */}
              <section className="grid gap-3 sm:grid-cols-2">
                <Money label="Da ricevere" value={data.totals.pendingEur} tone="wait" />
                <Money label="Già ricevuti" value={data.totals.paidEur} tone="ok" />
              </section>

              {/* vendite */}
              <section>
                <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-crema/75">
                  <Wallet className="size-4 text-caramel" /> Le tue vendite
                </h3>
                {data.sales.length ? (
                  <ul className="divide-y divide-sand/10 overflow-hidden rounded-3xl bg-crema/[0.03] ring-1 ring-sand/15">
                    {data.sales.map((s) => (
                      <SaleRow key={s.id} sale={s} onRefresh={() => void refresh()} />
                    ))}
                  </ul>
                ) : (
                  <p className="rounded-3xl border border-dashed border-sand/15 px-6 py-10 text-center text-sm text-crema/50">
                    Ancora nessuna vendita. Condividi il tuo link: appena qualcuno compra, la vedi comparire qui.
                  </p>
                )}
              </section>
            </>
          ) : null}

          {view === "all" && high ? (
            <section className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <Money label="Da pagare allo staff" value={data.allTotals?.pendingEur || 0} tone="wait" />
                <Money label="Già pagate" value={data.allTotals?.paidEur || 0} tone="ok" />
              </div>
              {data.allSales?.length ? (
                <ul className="divide-y divide-sand/10 overflow-hidden rounded-3xl bg-crema/[0.03] ring-1 ring-sand/15">
                  {data.allSales.map((s) => (
                    <SaleRow key={s.id} sale={s} high onRefresh={() => void refresh()} />
                  ))}
                </ul>
              ) : (
                <p className="rounded-3xl border border-dashed border-sand/15 px-6 py-10 text-center text-sm text-crema/50">Nessuna vendita registrata.</p>
              )}
            </section>
          ) : null}

          {view === "register" && high ? <RegisterSaleForm onDone={() => void refresh()} /> : null}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

function RegisterSaleForm({ onDone }: { onDone: () => void }) {
  const { token } = useStaff();
  const [buyerUserId, setBuyer] = useState("");
  const [staffUserId, setStaff] = useState("");
  const [kind, setKind] = useState("vip");
  const [amountEur, setAmount] = useState("10");
  const [sponsorDays, setDays] = useState("14");
  const [sponsorEvent, setEvent] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const field = "mt-1.5 w-full rounded-2xl bg-espresso/70 px-4 py-3 text-sm text-crema outline-none ring-1 ring-sand/15 focus:ring-2 focus:ring-caramel/70";
  const selectCls = "mt-1.5 w-full rounded-2xl bg-espresso/70 px-4 py-3 font-medium ring-sand/20 hover:bg-espresso/90 focus-visible:ring-caramel/70";
  const kindOptions = [
    { value: "donator", label: "Donator" },
    { value: "vip", label: "VIP" },
    { value: "vipPlus", label: "VIP+" },
    { value: "sponsor", label: "Sponsor" },
  ];
  const durataOptions = [
    { value: "7", label: "7 giorni" },
    { value: "14", label: "14 giorni" },
    { value: "30", label: "30 giorni" },
    { value: "perm", label: "Permanente" },
    { value: "event", label: "Durante un evento" },
  ];

  return (
    <form
      className="relative max-w-2xl space-y-4 overflow-hidden rounded-3xl bg-gradient-to-br from-crema/[0.06] to-crema/[0.02] p-6 ring-1 ring-sand/15"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        const body: Record<string, unknown> = { action: "register_sale", buyerUserId: buyerUserId.trim(), staffUserId: staffUserId.trim() || undefined, kind, note };
        if (kind === "sponsor") {
          body.amountEur = Number(amountEur) || 0;
          body.sponsorEvent = sponsorEvent;
          body.sponsorDays = sponsorEvent ? null : Number(sponsorDays) || 14;
        }
        const r = await staffReferralAction(token, body);
        setBusy(false);
        if (!r.ok) return showToast(r.message, true);
        showToast("Vendita registrata");
        setBuyer("");
        setNote("");
        onDone();
      }}
    >
      <span aria-hidden className="pointer-events-none absolute -right-12 -top-12 size-40 rounded-full bg-caramel/15 blur-3xl" />
      <div className="relative">
        <p className="flex items-center gap-2 font-display text-xl font-semibold text-crema">
          <PenLine className="size-5 text-caramel" /> Registra una vendita a mano
        </p>
        <p className="mt-1 text-sm text-crema/50">Per le vendite che il bot non ha visto (per esempio pagamenti fatti fuori dal sito).</p>
      </div>
      <div className="relative grid gap-4 sm:grid-cols-2">
        <label className="block text-sm text-crema/70">
          ID Discord di chi ha comprato
          <input value={buyerUserId} onChange={(e) => setBuyer(e.target.value)} required className={cn(field, "font-mono")} placeholder="17–20 cifre" />
        </label>
        <label className="block text-sm text-crema/70">
          ID dello staffer (facoltativo)
          <input value={staffUserId} onChange={(e) => setStaff(e.target.value)} className={cn(field, "font-mono")} placeholder="vuoto = dal suo link, o te" />
        </label>
        <div className="block text-sm text-crema/70">
          <span>Cosa ha comprato</span>
          <Select
            aria-label="Cosa ha comprato"
            value={kind}
            onChange={setKind}
            options={kindOptions}
            className={selectCls}
          />
        </div>
        {kind === "sponsor" ? (
          <label className="block text-sm text-crema/70">
            Quanto ha speso (€)
            <input type="number" step="0.01" min="0" value={amountEur} onChange={(e) => setAmount(e.target.value)} className={field} />
          </label>
        ) : null}
        {kind === "sponsor" ? (
          <div className="block text-sm text-crema/70">
            <span>Durata</span>
            <Select
              aria-label="Durata sponsor"
              value={sponsorEvent ? "event" : sponsorDays || "perm"}
              onChange={(v) => {
                if (v === "event") {
                  setEvent(true);
                  return;
                }
                setEvent(false);
                setDays(v === "perm" ? "" : v);
              }}
              options={durataOptions}
              className={selectCls}
            />
          </div>
        ) : null}
        <label className="block text-sm text-crema/70 sm:col-span-2">
          Nota
          <input value={note} onChange={(e) => setNote(e.target.value)} className={field} />
        </label>
      </div>
      <button
        type="submit"
        disabled={busy}
        className="relative inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-caramel to-ember px-6 py-3 text-sm font-bold text-ink shadow-[0_12px_30px_-12px_var(--color-ember)] disabled:opacity-50"
      >
        {busy ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} Registra
      </button>
    </form>
  );
}

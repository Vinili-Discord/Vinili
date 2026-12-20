"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { BadgeCheck, Check, Clock, Loader2, Package, Sparkles, X } from "lucide-react";
import { confirmShopOrder, type Ticket } from "@/lib/tickets";
import { page } from "@/lib/site";
import { cn } from "@/lib/cn";

function euro(n: number | null | undefined) {
  return n != null ? `${Number(n).toLocaleString("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €` : "";
}

function longDate(iso: string | null | undefined) {
  return iso ? new Date(iso).toLocaleDateString("it-IT", { day: "numeric", month: "long" }) : "";
}

/** Ordine dal checkout dentro il ticket: avanzamento per chi compra, bottoni per lo staff. */
export function ShopOrderStaffBar({ token, ticket, onDone, onError }: { token: string; ticket: Ticket; onDone: () => void; onError: (m: string) => void }) {
  const [busy, setBusy] = useState("");
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const status = ticket.shopOrderStatus;
  if (!ticket.shopOrderKind || !status) return null;

  const staff = Boolean(ticket.permissions?.isStaffViewer || ticket.permissions?.isHighStaff);
  const isSponsor = ticket.shopOrderKind === "sponsor";
  const sp = ticket.shopOrderSponsor;
  const pending = status === "pending";
  const done = status === "completed";
  const rejected = status === "rejected";

  const lastLabel = isSponsor ? (sp?.product === "events" ? "In programma" : "Online") : "Ruolo assegnato";
  const steps = [
    { label: "Ordine inviato", on: true },
    { label: "Pagamento verificato", on: done },
    { label: lastLabel, on: done && (!isSponsor || sp?.activated !== false) },
  ];
  const activeIdx = pending ? 1 : done ? 3 : 1;

  const act = async (reject: boolean) => {
    setBusy(reject ? "no" : "ok");
    const r = await confirmShopOrder(token, ticket.id, reject ? { reject: true, reason } : {});
    setBusy("");
    if (!r.ok) return onError(r.message);
    setRejecting(false);
    onDone();
  };

  return (
    <div className="relative mx-4 mb-3 overflow-hidden rounded-3xl bg-gradient-to-br from-crema/[0.07] to-crema/[0.02] px-4 py-4 ring-1 ring-sand/15 sm:mx-6 sm:px-5">
      <span aria-hidden className={cn("pointer-events-none absolute -left-12 -top-12 size-36 rounded-full blur-3xl", rejected ? "bg-[#a83a2c]/25" : done ? "bg-[#3fb67a]/20" : "bg-caramel/20")} />

      <div className="relative flex flex-wrap items-center gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-caramel/15 ring-1 ring-caramel/30">
          {done ? <Sparkles className="size-5 text-caramel" /> : <Package className="size-5 text-caramel" />}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold text-crema">{ticket.shopOrderLabel || "Ordine"}</p>
          <p className="text-xs text-crema/50">
            {euro(ticket.shopOrderAmountEur)}
            {ticket.shopOrderGiftUserId ? ` · regalo a ${ticket.shopOrderGiftUserName || ticket.shopOrderGiftUserId}` : ""}
            {done && isSponsor && sp?.endAt ? ` · attiva fino al ${longDate(sp.endAt)}` : ""}
            {done && isSponsor && sp && !sp.endAt && sp.product !== "events" ? " · permanente" : ""}
          </p>
        </div>
        {staff && !pending ? (
          <a href={page("/staff/?t=vendite&s=ordini")} className="text-xs text-crema/45 hover:text-crema">
            Pagina ordini
          </a>
        ) : null}
      </div>

      {rejected ? (
        <p className="relative mt-3 flex items-start gap-2 rounded-2xl bg-[#a83a2c]/15 px-3 py-2.5 text-sm text-[#f0a493] ring-1 ring-[#a83a2c]/30">
          <X className="mt-0.5 size-4 shrink-0" />
          <span>
            Lo staff non ha trovato il pagamento{ticket.shopOrderRejectReason ? `: ${ticket.shopOrderRejectReason}` : "."} Scrivi qui sotto se pensi sia un errore.
          </span>
        </p>
      ) : (
        <ol className="relative mt-4 grid grid-cols-3 gap-2">
          {steps.map((s, i) => (
            <li key={s.label}>
              <div className="h-1 overflow-hidden rounded-full bg-crema/10">
                <motion.div
                  initial={false}
                  animate={{ width: s.on ? "100%" : i === activeIdx ? "45%" : "0%" }}
                  transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
                  className={cn("h-full rounded-full", s.on ? "bg-gradient-to-r from-caramel to-ember shadow-[0_0_10px_var(--color-caramel)]" : "bg-caramel/50 motion-safe:animate-pulse")}
                />
              </div>
              <p className={cn("mt-1.5 flex items-center gap-1 text-[0.7rem] font-semibold sm:text-xs", s.on ? "text-crema" : i === activeIdx ? "text-caramel" : "text-crema/35")}>
                {s.on ? <Check className="size-3" strokeWidth={3} /> : i === activeIdx ? <Clock className="size-3" /> : null}
                {s.label}
              </p>
            </li>
          ))}
        </ol>
      )}

      {staff && pending ? (
        <div className="relative mt-4">
          <AnimatePresence initial={false}>
            {rejecting ? (
              <motion.input
                key="why"
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                autoFocus
                value={reason}
                onChange={(e) => setReason(e.target.value.slice(0, 300))}
                placeholder="Perché? (facoltativo)"
                className="mb-3 w-full rounded-2xl bg-espresso/70 px-4 py-2.5 text-sm text-crema outline-none ring-1 ring-[#a83a2c]/40 placeholder:text-crema/30"
              />
            ) : null}
          </AnimatePresence>
          <div className="flex flex-wrap items-center gap-2">
            {!rejecting ? (
              <>
                <button
                  type="button"
                  disabled={!!busy}
                  onClick={() => void act(false)}
                  className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-[#3fb67a] to-[#7be0a5] px-4 py-2 text-sm font-semibold text-ink shadow-[0_10px_28px_-10px_#3fb67a] transition-[filter] hover:brightness-110 disabled:opacity-50"
                >
                  {busy === "ok" ? <Loader2 className="size-4 animate-spin" /> : <BadgeCheck className="size-4" />} Pagamento ricevuto
                </button>
                <button type="button" disabled={!!busy} onClick={() => setRejecting(true)} className="rounded-full px-3 py-2 text-sm font-semibold text-crema/55 hover:text-[#f0a493]">
                  Non lo trovo
                </button>
              </>
            ) : (
              <>
                <button type="button" disabled={!!busy} onClick={() => void act(true)} className="inline-flex items-center gap-2 rounded-full bg-[#a83a2c]/80 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
                  {busy === "no" ? <Loader2 className="size-4 animate-spin" /> : <X className="size-4" />} Conferma: non pagato
                </button>
                <button type="button" onClick={() => setRejecting(false)} className="px-3 py-2 text-sm text-crema/50 hover:text-crema">
                  Annulla
                </button>
              </>
            )}
            <span className="ml-auto hidden text-xs text-crema/40 sm:inline">
              {isSponsor ? "Alla conferma il bot pubblica la sponsor da solo" : "Alla conferma il bot dà il ruolo"}
            </span>
          </div>
        </div>
      ) : null}
    </div>
  );
}

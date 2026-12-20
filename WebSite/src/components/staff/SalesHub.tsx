"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Gift, Link2, Receipt } from "lucide-react";
import { useStaff } from "@/components/staff/StaffShell";
import { ReferralBoard } from "@/components/staff/ReferralBoard";
import { OrdersBoard } from "@/components/staff/OrdersBoard";
import { StaffGiftcardsBoard } from "@/components/staff/StaffGiftcardsBoard";
import { cn } from "@/lib/cn";

type Tab = "referral" | "ordini" | "giftcard";

/**
 * Pagina unica «Vendite»:
 * - tutto lo staff: il proprio link referral e le proprie vendite;
 * - High Staff: anche ordini, sponsor, VIP, giftcard e tutte le vendite referral.
 * I permessi veri li controlla il bot: qui si nasconde solo quello che non si può usare.
 */
export function SalesHub({ initial = "referral" }: { initial?: Tab }) {
  const { access } = useStaff();
  const high = Boolean(access.isHighStaff);
  const [tab, setTab] = useState<Tab>(initial);

  useEffect(() => {
    setTab(initial);
  }, [initial]);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const raw = q.get("s") || q.get("tab");
    if (raw === "ordini" || raw === "referral" || raw === "giftcard") setTab(raw);
  }, []);

  const shown: Tab = (tab === "ordini" || tab === "giftcard") && !high ? "referral" : tab;
  const tabs: { id: Tab; label: string; hint: string; icon: typeof Link2 }[] = [
    { id: "referral", label: "Referral", hint: high ? "Il tuo link e tutte le vendite" : "Il tuo link e le tue vendite", icon: Link2 },
    ...(high
      ? [
          { id: "ordini" as Tab, label: "Ordini", hint: "Pagamenti, sponsor e VIP", icon: Receipt },
          { id: "giftcard" as Tab, label: "Giftcard", hint: "Genera codici store MC", icon: Gift },
        ]
      : []),
  ];

  const pick = (id: Tab) => {
    setTab(id);
    try {
      const url = new URL(window.location.href);
      url.searchParams.set("t", "vendite");
      url.searchParams.delete("tab");
      if (id === "referral") url.searchParams.delete("s");
      else url.searchParams.set("s", id);
      window.history.replaceState(null, "", url.toString());
    } catch {
      /* ignore */
    }
  };

  return (
    <div className="space-y-8">
      {tabs.length > 1 ? (
        <div role="tablist" aria-label="Sezioni vendite" className="inline-flex flex-wrap gap-1.5 rounded-2xl bg-crema/[0.04] p-1.5 ring-1 ring-sand/15">
          {tabs.map((t) => {
            const on = shown === t.id;
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => pick(t.id)}
                className={cn("relative rounded-xl px-4 py-2.5 text-left transition-colors", on ? "text-crema" : "text-crema/55 hover:text-crema")}
              >
                {on ? (
                  <motion.span
                    layoutId="sales-tab"
                    className="absolute inset-0 rounded-xl bg-gradient-to-br from-caramel/25 to-ember/10 ring-1 ring-caramel/40 shadow-[0_0_28px_-10px_var(--color-caramel)]"
                    transition={{ type: "spring", stiffness: 420, damping: 34 }}
                  />
                ) : null}
                <span className="relative flex items-center gap-2 text-sm font-semibold">
                  <Icon className={cn("size-4", on ? "text-caramel" : "")} /> {t.label}
                </span>
                <span className="relative mt-0.5 block text-[0.7rem] text-crema/45">{t.hint}</span>
              </button>
            );
          })}
        </div>
      ) : null}

      <AnimatePresence mode="wait">
        <motion.div key={shown} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.2 }}>
          {shown === "ordini" ? <OrdersBoard /> : shown === "giftcard" ? <StaffGiftcardsBoard /> : <ReferralBoard />}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

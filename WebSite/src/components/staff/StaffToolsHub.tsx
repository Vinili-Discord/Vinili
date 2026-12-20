"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Bell, Gift, MinusCircle, UserRound } from "lucide-react";
import { useStaff } from "@/components/staff/StaffShell";
import { StaffProfileRedirect } from "@/components/staffcard/StaffProfileRedirect";
import { SmartLink } from "@/components/SmartLink";
import { cn } from "@/lib/cn";
import { page } from "@/lib/site";
import { canAccessPmShop, canAccessPuntiTolti, staffTabHref, type StaffPageId } from "@/lib/staff";

type Tab = Extract<StaffPageId, "profilo" | "pm" | "punti-tolti" | "notifiche">;

/**
 * Hub «Profilo / strumenti» staff: scheda, shop PM, punti tolti, notifiche.
 * Vecchie route /staff/pm|punti-tolti|profilo|inbox → `/staff/?t=…`.
 */
export function StaffToolsHub({ initial = "profilo" }: { initial?: Tab }) {
  const { access } = useStaff();
  const canPm = canAccessPmShop(access);
  const canPunti = canAccessPuntiTolti(access);
  const [tab, setTab] = useState<Tab>(initial);

  useEffect(() => {
    setTab(initial);
  }, [initial]);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const raw = q.get("t") || q.get("tab");
    if (raw === "profilo" || raw === "pm" || raw === "punti-tolti" || raw === "notifiche") setTab(raw);
  }, []);

  const tabs: { id: Tab; label: string; hint: string; icon: typeof UserRound; show: boolean }[] = [
    { id: "profilo", label: "Scheda", hint: "Profilo staff sul sito", icon: UserRound, show: true },
    { id: "pm", label: "Shop PM", hint: "Premi Partner Manager", icon: Gift, show: canPm },
    { id: "punti-tolti", label: "Punti tolti", hint: "Cronologia e review", icon: MinusCircle, show: canPunti },
    { id: "notifiche", label: "Notifiche", hint: "Inbox staff", icon: Bell, show: true },
  ];
  const visible = tabs.filter((t) => t.show);
  const shown: Tab = visible.some((t) => t.id === tab) ? tab : "profilo";

  const pick = (id: Tab) => {
    setTab(id);
    try {
      window.history.replaceState(null, "", staffTabHref(id));
    } catch {
      /* ignore */
    }
  };

  return (
    <div className="space-y-8">
      {visible.length > 1 ? (
        <div role="tablist" aria-label="Strumenti staff" className="inline-flex flex-wrap gap-1.5 rounded-2xl bg-crema/[0.04] p-1.5 ring-1 ring-sand/15">
          {visible.map((t) => {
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
                    layoutId="staff-tools-tab"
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
          {shown === "notifiche" ? (
            <div className="rounded-2xl bg-espresso/40 p-6 ring-1 ring-sand/15">
              <p className="text-sm text-crema/70">Le notifiche e l’inbox staff stanno nella pagina notifiche, filtro staff.</p>
              <SmartLink
                href={page("/notifications/?view=staff")}
                className="mt-4 inline-flex rounded-full bg-caramel/25 px-5 py-2.5 text-sm font-semibold text-sand ring-1 ring-caramel/40 transition hover:bg-caramel/40"
              >
                Apri notifiche staff
              </SmartLink>
            </div>
          ) : shown === "pm" ? (
            <StaffProfileRedirect embedded staffOpen="pm" />
          ) : shown === "punti-tolti" ? (
            <StaffProfileRedirect embedded staffOpen="punti-tolti" />
          ) : (
            <StaffProfileRedirect embedded />
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

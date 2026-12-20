"use client";

import { Sparkles } from "lucide-react";
import { useI18n } from "@/lib/i18n";

/** Placeholder pagine legate a dashboard/vetrina finché non sono pubbliche. */
export function DashVetrinaSoon({ title }: { title: string }) {
  const { t } = useI18n();
  return (
    <div className="mx-auto flex max-w-lg flex-col items-center px-6 py-20 text-center sm:py-28">
      <span className="inline-flex size-14 items-center justify-center rounded-2xl bg-crema/8 text-sand ring-1 ring-sand/20">
        <Sparkles className="size-7" aria-hidden />
      </span>
      <p className="mt-5 text-xs font-semibold uppercase tracking-[0.28em] text-caramel">{t("auth.comingSoon")}</p>
      <h1 className="mt-3 font-display text-3xl font-semibold text-crema sm:text-4xl">{title}</h1>
      <p className="mt-3 text-sm leading-relaxed text-crema/60 sm:text-base">
        Torna disponibile insieme a Dashboard e Vetrina, quando saranno aperte a tutti.
      </p>
    </div>
  );
}

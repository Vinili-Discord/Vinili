"use client";

import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { Clapperboard } from "lucide-react";
import { apiUrl } from "@/lib/api";

type TonightSponsor = { name: string; inviteUrl?: string };

/** «La serata film di questa sera è sponsorizzata da …»: compare solo nelle sere scelte dallo staff. */
export function SerataSponsorBanner() {
  const [sponsor, setSponsor] = useState<TonightSponsor | null>(null);
  const [filmPip, setFilmPip] = useState(false);

  useEffect(() => {
    setFilmPip(new URLSearchParams(window.location.search).get("filmPip") === "1");
  }, []);

  useEffect(() => {
    if (filmPip) return;
    let alive = true;
    fetch(apiUrl("/webhooks/site-seratafilm-sponsor"), { headers: { Accept: "application/json" } })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (alive && j?.sponsor?.name) setSponsor({ name: String(j.sponsor.name), inviteUrl: String(j.sponsor.inviteUrl || "") });
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [filmPip]);

  if (filmPip || !sponsor) return null;

  return (
    <motion.div
      initial={{ opacity: 0, y: 10, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
      className="relative mb-8 overflow-hidden rounded-3xl bg-gradient-to-r from-caramel/20 via-espresso/60 to-ember/15 px-5 py-4 ring-1 ring-caramel/35 shadow-[0_0_50px_-18px_var(--color-caramel)] sm:px-7"
    >
      <span aria-hidden className="pointer-events-none absolute -left-10 -top-10 size-36 rounded-full bg-caramel/25 blur-3xl" />
      <span aria-hidden className="pointer-events-none absolute -bottom-12 right-10 size-32 rounded-full bg-ember/20 blur-3xl" />
      <p className="relative flex items-center gap-3 text-sm text-crema/85 sm:text-base">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-caramel/20 ring-1 ring-caramel/40">
          <Clapperboard className="size-4 text-caramel" />
        </span>
        <span>
          La serata film di questa sera è sponsorizzata da{" "}
          {sponsor.inviteUrl ? (
            <a href={sponsor.inviteUrl} target="_blank" rel="noopener noreferrer sponsored" className="font-semibold text-crema underline-offset-4 hover:underline">
              {sponsor.name}
            </a>
          ) : (
            <strong className="font-semibold text-crema">{sponsor.name}</strong>
          )}
        </span>
      </p>
    </motion.div>
  );
}

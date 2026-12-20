"use client";

import { useEffect, useState } from "react";
import { Ticket } from "lucide-react";
import { McHighStaffGate } from "@/components/McHighStaffGate";
import { PageHero } from "@/components/PageHero";
import { TicketsApp } from "@/components/tickets/TicketsApp";
import { pressStart2p, silkscreen, vt323 } from "@/lib/fonts";
import { isMcStoreHost } from "@/lib/site";

const mcFonts = `${pressStart2p.variable} ${vt323.variable} ${silkscreen.variable}`;

/** Ticket Discord su www; sul sito Minecraft solo le categorie del server. */
export function TicketsPortal() {
  const [mc, setMc] = useState<boolean | null>(null);
  useEffect(() => {
    setMc(isMcStoreHost(location.hostname));
  }, []);

  if (mc === null) {
    return <div className="mx-auto min-h-[22rem] max-w-5xl px-3 sm:px-6" />;
  }

  if (!mc) {
    return (
      <>
        <PageHero
          compact
          kicker="Assistenza"
          title="Tickets"
          accent="live"
          text="Apri un ticket e scrivi con lo staff: le risposte arrivano qui."
          icon={<Ticket />}
        />
        <div className="px-3 pb-6 sm:px-6 sm:pb-8">
          <TicketsApp />
        </div>
      </>
    );
  }

  return (
    <McHighStaffGate
      deniedText="I ticket Minecraft sono in preview per l’high staff."
      loginText="Accedi con Discord per aprire un ticket Minecraft."
    >
      <div className={`mc-store mc-tickets relative ${mcFonts}`}>
        <section className="relative flex min-h-[36svh] flex-col items-center justify-center overflow-hidden px-4 pb-8 pt-24 sm:min-h-[40svh] sm:px-6 sm:pb-10 sm:pt-28">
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
            <img
              src="/images/logo-mc-v4.png"
              alt="Vinili"
              width={326}
              height={147}
              className="h-auto w-full max-w-[min(88vw,18rem)] object-contain drop-shadow-[0_0_28px_rgba(98,196,58,0.35)]"
              style={{ imageRendering: "pixelated" }}
              decoding="async"
            />
            <h1 className="mc-title mt-7 text-[clamp(0.9rem,2.6vw,1.35rem)] text-[var(--mc-gold)]">Ticket Minecraft</h1>
            <p className="mc-ui mt-3 max-w-xl text-xl text-[#b8ffe0] sm:text-2xl">
              Segnalazioni, tag, cambio account e reset password.
            </p>
          </div>
        </section>
        <div className="px-3 pb-28 sm:px-6">
          <TicketsApp />
        </div>
      </div>
    </McHighStaffGate>
  );
}

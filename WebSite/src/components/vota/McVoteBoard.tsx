"use client";

import { useEffect } from "react";
import { motion, useReducedMotion } from "motion/react";
import { ArrowUpRight, Heart } from "lucide-react";
import { McHighStaffGate } from "@/components/McHighStaffGate";
import { MC_VOTE_PLATFORMS } from "@/lib/mcVote";
import { MC_SERVER_IP } from "@/lib/mc-site";
import { pressStart2p, silkscreen, vt323 } from "@/lib/fonts";
import { cn } from "@/lib/cn";

const ease = [0.22, 1, 0.36, 1] as const;
const mcFonts = `${pressStart2p.variable} ${vt323.variable} ${silkscreen.variable}`;
const PAGE_TITLE = "Vota · Vinili Minecraft";

const stoneBg =
  "repeating-linear-gradient(0deg, rgba(255,255,255,0.03) 0 8px, transparent 8px 16px), repeating-linear-gradient(90deg, rgba(0,0,0,0.12) 0 8px, transparent 8px 16px), linear-gradient(180deg, #3a3a3a 0%, #2a2a2a 40%, #1c1c1c 100%)";

function McSkyBg() {
  return (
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
  );
}

function StonePanel({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div
      className={cn("overflow-hidden border-4 border-[#1a1a1a]", className)}
      style={{
        background: stoneBg,
        boxShadow: "inset 3px 3px 0 rgba(255,255,255,0.08), inset -3px -3px 0 rgba(0,0,0,0.5)",
      }}
    >
      {children}
    </div>
  );
}

/** Board voto Minecraft: card → liste esterne (high staff gate fuori). */
export function McVoteBoard() {
  const reduce = useReducedMotion() ?? false;

  useEffect(() => {
    document.title = PAGE_TITLE;
    try {
      const invoke = (
        window as unknown as { __TAURI__?: { core?: { invoke?: (c: string, a: object) => unknown } } }
      ).__TAURI__?.core?.invoke;
      void invoke?.("schede_meta", { title: PAGE_TITLE, path: location.pathname || "/vota/" });
    } catch {
      /* ignore */
    }
  }, []);

  return (
    <McHighStaffGate
      deniedText="La pagina voto Minecraft è in preview per l’high staff."
      loginText="Accedi con Discord per aprire la pagina voto Minecraft."
    >
      <div className={cn("mc-store relative isolate min-h-dvh overflow-hidden", mcFonts)}>
        <McSkyBg />
        <div className="relative mx-auto max-w-5xl px-4 pb-24 pt-24 sm:px-6 sm:pt-28">
          <motion.header
            initial={reduce ? false : { opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease }}
            className="mb-10 flex flex-col items-center text-center"
          >
            <img
              src="/images/logo-mc-v4.png"
              alt="Vinili"
              width={326}
              height={147}
              className="h-auto w-full max-w-[min(88vw,18rem)] object-contain drop-shadow-[0_0_28px_rgba(98,196,58,0.35)]"
              style={{ imageRendering: "pixelated" }}
              decoding="async"
              fetchPriority="high"
            />
            <p className="mc-label mt-7 text-[0.55rem] text-[var(--mc-gold)]">Sostieni il server</p>
            <h1 className="mc-title mt-3 text-[clamp(0.95rem,2.8vw,1.45rem)] text-[var(--mc-gold)]">Vota Minecraft</h1>
            <p className="mc-ui mx-auto mt-4 max-w-2xl text-xl leading-snug text-[#b8ffe0] sm:text-2xl">
              Come su Discord con Top.gg: apri una lista, vota e aiuta{" "}
              <span className="text-[#e8f0ff]">{MC_SERVER_IP}</span> a salire in classifica. Un voto tipico ogni 24
              ore per piattaforma.
            </p>
          </motion.header>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {MC_VOTE_PLATFORMS.map((p, i) => (
              <motion.div
                key={p.id}
                initial={reduce ? false : { opacity: 0, y: 18 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.4, delay: reduce ? 0 : 0.06 * i, ease }}
              >
                <StonePanel className="flex h-full flex-col">
                  <div
                    className="border-b-4 border-[#1a1a1a] px-5 py-5"
                    style={{
                      background: `linear-gradient(135deg, ${p.accent}33, transparent 65%), rgba(0,0,0,0.28)`,
                    }}
                  >
                    <p className="mc-label text-[0.5rem] text-[#9fd4ff]">Ogni {p.cooldownHours} ore</p>
                    <h2 className="mc-ui mt-2 text-2xl text-[#e8f0ff]" style={{ textShadow: "2px 2px 0 #000" }}>
                      {p.name}
                    </h2>
                  </div>
                  <div className="flex flex-1 flex-col gap-5 px-5 py-5">
                    <p className="mc-ui text-lg leading-snug text-[#b8d4ff]">{p.tagline}</p>
                    <a
                      href={p.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mc-label mt-auto inline-flex items-center justify-center gap-2 border-4 border-[#1a1a1a] px-4 py-3 text-[0.62rem] text-[#0a0810] shadow-[inset_2px_2px_0_rgba(255,255,255,0.25),inset_-2px_-2px_0_rgba(0,0,0,0.25)] transition hover:brightness-110"
                      style={{ background: p.accent }}
                    >
                      Vota su {p.name}
                      <ArrowUpRight className="size-4" aria-hidden />
                    </a>
                  </div>
                </StonePanel>
              </motion.div>
            ))}
          </div>

          <StonePanel className="mt-8 px-5 py-5 sm:px-6">
            <p className="mc-ui flex items-start gap-3 text-lg leading-snug text-[#b8d4ff] sm:text-xl">
              <Heart className="mt-1 size-5 shrink-0 text-[var(--mc-redstone)]" aria-hidden />
              <span>
                I link aprono siti esterni. Quando il server è pubblicato su una lista, aggiorniamo l’URL diretto
                della pagina voto. IP da condividere:{" "}
                <span className="text-[#e8f0ff]">{MC_SERVER_IP}</span>.
              </span>
            </p>
          </StonePanel>
        </div>
      </div>
    </McHighStaffGate>
  );
}

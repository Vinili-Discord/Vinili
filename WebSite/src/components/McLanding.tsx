"use client";

import { useEffect, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { ArrowRight, Check, Copy, Pickaxe, ScrollText, Shield, Swords, TreePine, Users, Wand2 } from "lucide-react";
import { SmartLink } from "@/components/SmartLink";
import { McHighStaffGate } from "@/components/McHighStaffGate";
import { pressStart2p, silkscreen, vt323 } from "@/lib/fonts";
import { MC_SERVER_IP } from "@/lib/mc-site";
import { fetchMcStatus, type McStatus } from "@/lib/mcStatus";
import { page } from "@/lib/site";
import { cn } from "@/lib/cn";

const ease = [0.22, 1, 0.36, 1] as const;
const mcFonts = `${pressStart2p.variable} ${vt323.variable} ${silkscreen.variable}`;
const PAGE_TITLE = "Vinili Minecraft · Survival RPG";

const PILLARS = [
  {
    id: "classi",
    title: "Classi & progressione",
    text: "Scegli il tuo stile, sali di livello e sblocca abilità uniche mentre il mondo scala con te.",
    icon: Wand2,
    accent: "var(--mc-diamond)",
  },
  {
    id: "quest",
    title: "Quest & lore",
    text: "Missioni ramificate, NPC e storie che ti spingono oltre il simple grind survival.",
    icon: ScrollText,
    accent: "var(--mc-gold)",
  },
  {
    id: "dungeon",
    title: "Dungeon & boss",
    text: "Istanze, loot custom e scontri di gruppo pensati per party e build diverse.",
    icon: Swords,
    accent: "var(--mc-redstone)",
  },
  {
    id: "mondo",
    title: "Mondo vivo",
    text: "Economia, craft custom, eventi live e un survival RPG che non si ferma mai.",
    icon: TreePine,
    accent: "var(--mc-grass)",
  },
] as const;

const STEPS = [
  { n: "01", title: "Copia l’IP", text: MC_SERVER_IP },
  { n: "02", title: "Entra in game", text: "Java · Survival RPG" },
  { n: "03", title: "Inizia l’avventura", text: "Classi, quest, dungeon" },
] as const;

const HERO_TAGS = ["Classi", "Quest", "Dungeon", "Economia", "Eventi", "Craft custom"] as const;

/** Titolo browser + titlebar app (schede_meta) — fuori dal gate così non resta “Store”. */
export function McPlayTitle() {
  useEffect(() => {
    document.title = PAGE_TITLE;
    try {
      const invoke = (
        window as unknown as { __TAURI__?: { core?: { invoke?: (c: string, a: object) => unknown } } }
      ).__TAURI__?.core?.invoke;
      void invoke?.("schede_meta", { title: PAGE_TITLE, path: location.pathname || "/play/" });
    } catch {
      /* ignore */
    }
  }, []);
  return null;
}

function FloatingBlock({
  className,
  delay,
  duration,
  reduced,
}: {
  className?: string;
  delay: number;
  duration: number;
  reduced: boolean;
}) {
  return (
    <motion.div
      className={cn("pointer-events-none absolute border-2 border-black/60 shadow-[4px_4px_0_rgba(0,0,0,0.45)]", className)}
      style={{ imageRendering: "pixelated" }}
      aria-hidden
      initial={reduced ? false : { y: 0, rotate: 0 }}
      animate={reduced ? undefined : { y: [0, -18, 0], rotate: [0, 2.5, 0] }}
      transition={{ duration, delay, repeat: Infinity, ease: "easeInOut" }}
    />
  );
}

function McOnlineCounter() {
  const [status, setStatus] = useState<McStatus | null>(null);
  const reduced = useReducedMotion() ?? false;

  useEffect(() => {
    let alive = true;
    const pull = async () => {
      const next = await fetchMcStatus();
      if (alive) setStatus(next);
    };
    void pull();
    const id = window.setInterval(() => void pull(), 30_000);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, []);

  const loading = status == null;
  const online = Boolean(status?.online);
  const players = status?.players;
  const max = status?.max;

  let label = "Controllo server…";
  if (!loading) {
    if (online && players != null) {
      label = max != null ? `${players} / ${max} online` : `${players} online`;
    } else if (online) {
      label = "Online";
    } else {
      label = "Server offline";
    }
  }

  return (
    <div
      className="mc-label inline-flex items-center gap-2.5 border-4 border-[#1a1a1a] bg-black/55 px-3.5 py-2.5 text-[0.58rem] shadow-[4px_4px_0_rgba(0,0,0,0.55)] sm:px-4 sm:text-[0.64rem]"
      aria-live="polite"
      title={online ? `Giocatori su ${MC_SERVER_IP}` : `Stato di ${MC_SERVER_IP}`}
    >
      <span className="relative inline-flex size-2.5 shrink-0">
        <span
          className={cn(
            "absolute inset-0 rounded-full",
            loading ? "bg-[#c8e8ff]/50" : online ? "bg-[var(--mc-emerald)]" : "bg-[var(--mc-redstone)]",
          )}
        />
        {!reduced && online ? (
          <motion.span
            className="absolute inset-0 rounded-full bg-[var(--mc-emerald)]"
            animate={{ scale: [1, 2.2], opacity: [0.55, 0] }}
            transition={{ duration: 1.6, repeat: Infinity, ease: "easeOut" }}
          />
        ) : null}
      </span>
      <Users className="size-3.5 shrink-0 text-[var(--mc-diamond)]" aria-hidden />
      <span className={cn(online ? "text-[var(--mc-emerald)]" : loading ? "text-[#c8e8ff]/70" : "text-[var(--mc-redstone)]")}>
        {label}
      </span>
    </div>
  );
}

function CopyIpButton({ className }: { className?: string }) {
  const [copied, setCopied] = useState(false);

  const onCopy = async () => {
    try {
      await navigator.clipboard?.writeText(MC_SERVER_IP);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      /* ignore */
    }
  };

  return (
    <button
      type="button"
      onClick={() => void onCopy()}
      className={cn(
        "mc-label group inline-flex items-center gap-2.5 border-4 border-[#1a1a1a] px-5 py-3.5 text-[0.68rem] text-[#0a1a08] transition active:scale-[0.98] sm:px-6 sm:py-4 sm:text-[0.78rem]",
        "mc-btn-grass shadow-[5px_5px_0_#0a1a08]",
        className,
      )}
    >
      {copied ? <Check className="size-4 shrink-0 sm:size-5" aria-hidden /> : <Copy className="size-4 shrink-0 sm:size-5" aria-hidden />}
      {copied ? "IP copiato" : `Copia IP · ${MC_SERVER_IP}`}
    </button>
  );
}

/** Landing Survival RPG — homepage di minecraft.vinili.xyz */
export function McLanding() {
  const reduced = useReducedMotion() ?? false;

  return (
    <McHighStaffGate
      deniedText="Il sito Minecraft è in preview per l’high staff."
      loginText="Accedi con Discord per aprire il sito Minecraft."
    >
      <div className={cn("mc-store relative isolate overflow-hidden text-[#e8f0ff]", mcFonts)}>
        {/* ── Hero ── */}
        <section className="relative flex min-h-[100dvh] flex-col justify-center pb-24 pt-[calc(6rem+var(--vc-titlebar-h,0px))] sm:pb-28 sm:pt-[calc(7rem+var(--vc-titlebar-h,0px))]">
          <div className="pointer-events-none absolute inset-0 -z-10" aria-hidden>
            <div
              className="absolute inset-0"
              style={{
                background:
                  "radial-gradient(60% 50% at 50% 28%, rgba(255,216,61,0.26), transparent 60%), radial-gradient(45% 40% at 10% 68%, rgba(98,196,58,0.32), transparent 55%), radial-gradient(42% 36% at 90% 58%, rgba(85,255,255,0.18), transparent 52%), linear-gradient(180deg, #071428 0%, #12345c 20%, #164528 46%, #2a1c0c 74%, #080604 100%)",
              }}
            />
            <div
              className="absolute inset-0 opacity-[0.2]"
              style={{
                backgroundImage:
                  "linear-gradient(rgba(255,255,255,0.07) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.07) 1px, transparent 1px)",
                backgroundSize: "32px 32px",
              }}
            />
            <div className="absolute inset-x-0 bottom-0 h-[38%] bg-gradient-to-t from-[#080604] via-[#1a1208]/90 to-transparent" />
            <div
              className="absolute inset-x-0 bottom-[14%] h-20 opacity-80"
              style={{
                background:
                  "repeating-linear-gradient(90deg, #3d8c28 0 28px, #62c43a 28px 56px, #2f6b1e 56px 84px)",
                clipPath:
                  "polygon(0 45%, 7% 18%, 16% 48%, 26% 8%, 38% 40%, 50% 2%, 62% 44%, 74% 10%, 86% 38%, 100% 14%, 100% 100%, 0 100%)",
              }}
            />
            <div
              className="absolute inset-x-0 bottom-0 h-[14%]"
              style={{
                background:
                  "repeating-linear-gradient(90deg, #5a3a14 0 36px, #8b6914 36px 72px, #3d2810 72px 108px)",
                boxShadow: "inset 0 10px 0 rgba(0,0,0,0.35)",
              }}
            />

            <FloatingBlock reduced={reduced} delay={0} duration={5.5} className="left-[6%] top-[18%] size-12 bg-[#62c43a] sm:left-[10%] sm:size-14 md:size-16" />
            <FloatingBlock reduced={reduced} delay={0.8} duration={6.2} className="right-[8%] top-[22%] size-10 bg-[#55ffff]/90 sm:right-[12%] sm:size-12 md:size-14" />
            <FloatingBlock reduced={reduced} delay={1.4} duration={7} className="left-[14%] top-[52%] size-9 bg-[#ffd83d] sm:left-[18%] sm:size-11" />
            <FloatingBlock reduced={reduced} delay={0.4} duration={5.8} className="right-[16%] top-[48%] size-11 bg-[#ff4a4a]/85 sm:size-12" />
            <FloatingBlock reduced={reduced} delay={1.1} duration={6.5} className="left-[42%] top-[16%] hidden size-8 bg-[#4a7cff] sm:block" />

            {!reduced ? (
              <motion.div
                className="absolute left-1/2 top-[14%] h-56 w-[min(90%,52rem)] -translate-x-1/2 rounded-full bg-[radial-gradient(ellipse,rgba(255,216,61,0.4),transparent_70%)] blur-3xl"
                animate={{ opacity: [0.4, 0.8, 0.4], scale: [0.94, 1.06, 0.94] }}
                transition={{ duration: 8, repeat: Infinity, ease: "easeInOut" }}
              />
            ) : null}
          </div>

          <div className="relative z-10 mx-auto w-full max-w-6xl px-4 sm:px-6">
            <motion.div
              initial={reduced ? false : { opacity: 0, y: 32 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.75, ease }}
              className="flex flex-col items-center text-center"
            >
              <div className="flex flex-wrap items-center justify-center gap-2.5 sm:gap-3">
                <p className="mc-label inline-flex items-center gap-2 border-2 border-[#1a1a1a] bg-black/50 px-3.5 py-2 text-[0.58rem] text-[var(--mc-gold)] shadow-[4px_4px_0_rgba(0,0,0,0.5)] sm:text-[0.64rem]">
                  <Shield className="size-3.5" aria-hidden />
                  Survival RPG · custom
                </p>
                <McOnlineCounter />
              </div>

              <img
                src="/images/logo-mc-v4.png"
                alt="Vinili Minecraft"
                width={420}
                height={189}
                className="mt-7 h-[4.75rem] w-auto object-contain sm:mt-8 sm:h-28 md:h-36"
                style={{ imageRendering: "pixelated" }}
                decoding="async"
                fetchPriority="high"
              />

              <h1 className="mc-title mt-6 max-w-4xl text-[clamp(1.35rem,5vw,2.65rem)] leading-[1.35] text-[var(--mc-gold)] sm:mt-8">
                Survival RPG
              </h1>
              <p className="mc-ui mx-auto mt-4 max-w-2xl text-[1.35rem] leading-snug text-[#c8e8ff] sm:mt-5 sm:text-[1.65rem] md:text-[1.85rem]">
                Craft, combatti, cresci. Un mondo custom con classi, quest, dungeon, economia viva e
                tantissime meccaniche oltre il survival classico.
              </p>

              <ul className="mt-7 flex max-w-3xl flex-wrap items-center justify-center gap-2 sm:mt-8 sm:gap-2.5">
                {HERO_TAGS.map((tag) => (
                  <li
                    key={tag}
                    className="mc-label border-2 border-[#1a1a1a] bg-black/40 px-2.5 py-1.5 text-[0.52rem] text-[#b8ffe0] shadow-[2px_2px_0_rgba(0,0,0,0.45)] sm:px-3 sm:text-[0.58rem]"
                  >
                    {tag}
                  </li>
                ))}
              </ul>

              <div className="mt-8 flex flex-wrap items-center justify-center gap-3 sm:mt-10 sm:gap-4">
                <CopyIpButton />
                <SmartLink
                  href={page("/store/")}
                  className="mc-label group inline-flex items-center gap-2.5 border-4 border-[#1a1a1a] bg-[#1a1a1a] px-5 py-3.5 text-[0.68rem] text-[var(--mc-gold)] shadow-[5px_5px_0_#050505] transition hover:brightness-110 active:scale-[0.98] sm:px-6 sm:py-4 sm:text-[0.78rem]"
                >
                  Negozio
                  <ArrowRight className="size-4 transition group-hover:translate-x-0.5 sm:size-5" aria-hidden />
                </SmartLink>
              </div>
            </motion.div>
          </div>

          {!reduced ? (
            <motion.div
              className="absolute bottom-6 left-1/2 z-10 -translate-x-1/2 sm:bottom-8"
              animate={{ y: [0, 7, 0], opacity: [0.45, 0.95, 0.45] }}
              transition={{ duration: 2.2, repeat: Infinity, ease: "easeInOut" }}
              aria-hidden
            >
              <div className="h-9 w-6 border-2 border-[var(--mc-gold)]/70 bg-black/30">
                <div className="mx-auto mt-1.5 h-2.5 w-1.5 bg-[var(--mc-gold)]" />
              </div>
            </motion.div>
          ) : null}
        </section>

        {/* ── Pillars ── */}
        <section className="relative border-t-4 border-[#1a1a1a] bg-[#0c0c0c]">
          <div
            className="pointer-events-none absolute inset-0 opacity-[0.12]"
            style={{
              backgroundImage:
                "repeating-linear-gradient(0deg, rgba(255,255,255,0.04) 0 8px, transparent 8px 16px), repeating-linear-gradient(90deg, rgba(0,0,0,0.2) 0 8px, transparent 8px 16px)",
            }}
            aria-hidden
          />
          <div className="relative mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-24">
            <motion.div
              initial={reduced ? false : { opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-80px" }}
              transition={{ duration: 0.55, ease }}
              className="text-center sm:text-left"
            >
              <p className="mc-label text-[0.58rem] text-[var(--mc-emerald)] sm:text-[0.64rem]">Cosa trovi</p>
              <h2 className="mc-title mt-3 text-[clamp(1.05rem,3.2vw,1.65rem)] text-[#e8f0ff]">
                Un survival che gioca come un RPG
              </h2>
              <p className="mc-ui mx-auto mt-4 max-w-2xl text-xl text-[#9fd4ff] sm:mx-0 sm:text-2xl">
                Non è solo farm e build: è progressione, rischio, loot e un server pieno di sistemi custom.
              </p>
            </motion.div>

            <ul className="mt-12 grid gap-4 sm:grid-cols-2 sm:gap-5">
              {PILLARS.map((p, i) => {
                const Icon = p.icon;
                return (
                  <motion.li
                    key={p.id}
                    initial={reduced ? false : { opacity: 0, y: 18 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true, margin: "-40px" }}
                    transition={{ duration: 0.5, delay: reduced ? 0 : i * 0.06, ease }}
                    className="border-4 border-[#1a1a1a] bg-[#141414]/90 p-6 sm:p-7"
                    style={{
                      boxShadow: `inset 3px 3px 0 rgba(255,255,255,0.05), 5px 5px 0 rgba(0,0,0,0.55), 0 0 0 1px ${p.accent}33`,
                    }}
                  >
                    <div className="flex items-start gap-4">
                      <span
                        className="inline-flex size-12 shrink-0 items-center justify-center border-2 border-[#1a1a1a] bg-black/40 sm:size-14"
                        style={{ color: p.accent }}
                      >
                        <Icon className="size-6" aria-hidden />
                      </span>
                      <div>
                        <h3 className="mc-title text-[0.78rem] sm:text-[0.9rem]" style={{ color: p.accent }}>
                          {p.title}
                        </h3>
                        <p className="mc-ui mt-2.5 text-[1.25rem] leading-snug text-[#b8d4ff] sm:text-[1.4rem]">
                          {p.text}
                        </p>
                      </div>
                    </div>
                  </motion.li>
                );
              })}
            </ul>
          </div>
        </section>

        {/* ── Join ── */}
        <section className="relative border-t-4 border-[#1a1a1a]">
          <div
            className="absolute inset-0 -z-10"
            style={{
              background:
                "radial-gradient(50% 60% at 50% 0%, rgba(98,196,58,0.18), transparent 60%), linear-gradient(180deg, #121212 0%, #0a0a0a 100%)",
            }}
          />
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-24">
            <motion.div
              initial={reduced ? false : { opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-60px" }}
              transition={{ duration: 0.5, ease }}
              className="flex flex-col items-center gap-8 text-center lg:flex-row lg:items-end lg:justify-between lg:text-left"
            >
              <div className="max-w-xl">
                <p className="mc-label text-[0.58rem] text-[var(--mc-gold)] sm:text-[0.64rem]">Entra ora</p>
                <h2 className="mc-title mt-3 text-[clamp(1.05rem,3vw,1.55rem)] text-[#e8f0ff]">
                  Tre passi, poi sei in world
                </h2>
                <p className="mc-ui mt-4 text-xl text-[#9fd4ff] sm:text-2xl">
                  IP ufficiale <span className="text-[var(--mc-emerald)]">{MC_SERVER_IP}</span>. Copia, entra, scegli
                  la tua strada.
                </p>
              </div>
              <CopyIpButton />
            </motion.div>

            <ol className="mt-12 grid gap-4 sm:grid-cols-3">
              {STEPS.map((s, i) => (
                <motion.li
                  key={s.n}
                  initial={reduced ? false : { opacity: 0, y: 14 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true }}
                  transition={{ duration: 0.45, delay: reduced ? 0 : i * 0.08, ease }}
                  className="border-4 border-[#1a1a1a] bg-black/35 px-5 py-6"
                >
                  <p className="mc-label text-[0.58rem] text-[var(--mc-diamond)]">{s.n}</p>
                  <p className="mc-title mt-3 text-[0.78rem] text-[var(--mc-gold)] sm:text-[0.85rem]">{s.title}</p>
                  <p className="mc-ui mt-2.5 text-xl text-[#c8e8ff]">{s.text}</p>
                </motion.li>
              ))}
            </ol>

            <div className="mt-12 flex flex-wrap items-center justify-center gap-3 lg:justify-start">
              <SmartLink
                href={page("/store/")}
                className="mc-label group inline-flex items-center gap-2.5 border-4 border-[#1a1a1a] px-5 py-3.5 text-[0.68rem] text-[#2a1a00] shadow-[5px_5px_0_#0a0800] transition hover:brightness-110 active:scale-[0.98] sm:text-[0.78rem] mc-btn-gold"
              >
                <Pickaxe className="size-4 sm:size-5" aria-hidden />
                Esplora il negozio
                <ArrowRight className="size-4 transition group-hover:translate-x-0.5 sm:size-5" aria-hidden />
              </SmartLink>
              <SmartLink
                href={page("/sanzioni/")}
                className="mc-label inline-flex items-center gap-2 border-4 border-[#1a1a1a] bg-[#1a1a1a] px-5 py-3.5 text-[0.68rem] text-[#c8e8ff] transition hover:text-[var(--mc-gold)] active:scale-[0.98] sm:text-[0.78rem]"
              >
                Sanzioni
              </SmartLink>
            </div>
          </div>
        </section>
      </div>
    </McHighStaffGate>
  );
}

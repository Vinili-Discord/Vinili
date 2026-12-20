"use client";

import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  AlignLeft,
  Ban,
  BookOpen,
  ChevronDown,
  ExternalLink,
  EyeOff,
  Gavel,
  Link as LinkIcon,
  Lock,
  Megaphone,
  MessagesSquare,
  RefreshCw,
  Scale,
  Search,
  Shield,
  TriangleAlert,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import { loadMcRules, ruleAnchor } from "@/lib/mcRules";
import type { Rule, RulesData } from "@/lib/rules";
import { pressStart2p, silkscreen, vt323 } from "@/lib/fonts";
import { SmartLink } from "@/components/SmartLink";
import { page } from "@/lib/site";
import { cn } from "@/lib/cn";
import { Highlight, norm } from "@/components/Highlight";

const PAGE_TITLE = "Regole · Vinili Minecraft";
const ease = [0.22, 1, 0.36, 1] as const;
const mcFonts = `${pressStart2p.variable} ${vt323.variable} ${silkscreen.variable}`;

const stoneBg =
  "repeating-linear-gradient(0deg, rgba(255,255,255,0.03) 0 8px, transparent 8px 16px), repeating-linear-gradient(90deg, rgba(0,0,0,0.12) 0 8px, transparent 8px 16px), linear-gradient(180deg, #3a3a3a 0%, #2a2a2a 40%, #1c1c1c 100%)";

const ICONS: Record<string, LucideIcon> = {
  shield: Shield,
  comments: MessagesSquare,
  "balance-scale": Scale,
  users: Users,
  bullhorn: Megaphone,
  refresh: RefreshCw,
  lock: Lock,
  ban: Ban,
  link: LinkIcon,
  "align-left": AlignLeft,
  warning: TriangleAlert,
  "eye-slash": EyeOff,
};
const iconFor = (name?: string) => (name && ICONS[name]) || Gavel;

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

function RuleRow({
  rule,
  open,
  onToggle,
  query,
}: {
  rule: Rule;
  open: boolean;
  onToggle: () => void;
  query: string;
}) {
  const Icon = iconFor(rule.icon);
  const anchor = ruleAnchor(rule.id);
  const [copied, setCopied] = useState(false);

  const copyLink = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(`${location.origin}${location.pathname}#${anchor}`);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      /* ignore */
    }
  };

  return (
    <li id={anchor} className="scroll-mt-28 border-b border-white/10 last:border-b-0">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className={cn(
          "flex w-full items-center gap-3 px-4 py-4 text-left transition sm:gap-4 sm:px-5",
          open ? "bg-black/35" : "hover:bg-black/20",
        )}
      >
        <span className="mc-ui w-10 shrink-0 text-lg tabular-nums text-[#9fd4ff]/80">{rule.id}</span>
        <Icon
          className={cn("size-5 shrink-0", open ? "text-[var(--mc-gold)]" : "text-[var(--mc-emerald)]")}
          aria-hidden
        />
        <span className="min-w-0 flex-1">
          <span className="mc-ui block text-xl text-[#e8f0ff] sm:text-2xl">
            <Highlight text={rule.title} query={query} />
          </span>
          {rule.tag ? (
            <span className="mc-label mt-1 block text-[0.48rem] text-[#9fd4ff]/70">{rule.tag}</span>
          ) : null}
        </span>
        <ChevronDown
          className={cn("size-5 shrink-0 text-[#9fd4ff]/70 transition", open && "rotate-180")}
          aria-hidden
        />
      </button>
      <AnimatePresence initial={false}>
        {open ? (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.28, ease }}
            className="overflow-hidden"
          >
            <div className="space-y-4 border-t border-white/10 px-4 py-4 sm:px-5 sm:pl-[4.5rem]">
              <p className="mc-ui text-lg leading-snug text-[#b8d4ff] sm:text-xl">
                <Highlight text={rule.body} query={query} />
              </p>
              {rule.links?.length ? (
                <ul className="flex flex-wrap gap-2">
                  {rule.links.map((l) => {
                    const href = l.href.startsWith("http") ? l.href : page(l.href);
                    const external = href.startsWith("http");
                    return (
                      <li key={l.href + l.label}>
                        {external ? (
                          <a
                            href={href}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="mc-label mc-btn-diamond inline-flex items-center gap-1.5 border-4 border-[#1a1a1a] px-3 py-2 text-[0.55rem]"
                          >
                            {l.label}
                            <ExternalLink className="size-3.5" aria-hidden />
                          </a>
                        ) : (
                          <SmartLink
                            href={href}
                            className="mc-label mc-btn-diamond inline-flex items-center gap-1.5 border-4 border-[#1a1a1a] px-3 py-2 text-[0.55rem]"
                          >
                            {l.label}
                          </SmartLink>
                        )}
                      </li>
                    );
                  })}
                </ul>
              ) : null}
              <button
                type="button"
                onClick={copyLink}
                className="mc-label inline-flex items-center gap-2 text-[0.5rem] text-[#9fd4ff]/80 underline-offset-4 hover:underline"
              >
                {copied ? "Link copiato" : "Copia link alla regola"}
              </button>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </li>
  );
}

/** Board regolamento Minecraft (pixel), stessa shell delle altre pagine MC. */
export function McRulesBoard() {
  const reduce = useReducedMotion() ?? false;
  const data: RulesData = useMemo(() => loadMcRules(), []);
  const [cat, setCat] = useState<string>("all");
  const [q, setQ] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);

  useEffect(() => {
    document.title = PAGE_TITLE;
    try {
      const invoke = (
        window as unknown as { __TAURI__?: { core?: { invoke?: (c: string, a: object) => unknown } } }
      ).__TAURI__?.core?.invoke;
      void invoke?.("schede_meta", { title: PAGE_TITLE, path: location.pathname || "/regole/" });
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    const hash = String(location.hash || "").replace(/^#/, "");
    if (!hash.startsWith("r-")) return;
    const match = data.rules.find((r) => ruleAnchor(r.id) === hash);
    if (match) {
      setCat(match.category);
      setOpenId(match.id);
      window.setTimeout(() => document.getElementById(hash)?.scrollIntoView({ behavior: "smooth", block: "start" }), 80);
    }
  }, [data.rules]);

  const query = norm(q);
  const filtered = useMemo(() => {
    return data.rules.filter((r) => {
      if (cat !== "all" && r.category !== cat) return false;
      if (!query) return true;
      const blob = norm(`${r.id} ${r.title} ${r.body} ${r.tag || ""}`);
      return blob.includes(query);
    });
  }, [data.rules, cat, query]);

  return (
    <div className={cn("mc-store relative isolate min-h-dvh overflow-hidden", mcFonts)}>
      <McSkyBg />
      <div className="relative mx-auto max-w-4xl px-4 pb-24 pt-24 sm:px-6 sm:pt-28">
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
          <p className="mc-label mt-7 text-[0.55rem] text-[var(--mc-gold)]">Survival RPG</p>
          <h1 className="mc-title mt-3 text-[clamp(0.95rem,2.8vw,1.45rem)] text-[var(--mc-gold)]">Regole Minecraft</h1>
          <p className="mc-ui mx-auto mt-4 max-w-2xl text-xl leading-snug text-[#b8ffe0] sm:text-2xl">
            Regolamento in-game: chat, gameplay, mondo, economia e rapporti con lo staff.
          </p>
        </motion.header>

        <StonePanel className="mb-6 px-4 py-4 sm:px-5">
          <p className="mc-ui flex items-start gap-3 text-lg leading-snug text-[#b8d4ff] sm:text-xl">
            <BookOpen className="mt-1 size-5 shrink-0 text-[var(--mc-diamond)]" aria-hidden />
            <span>{data.disclaimer}</span>
          </p>
        </StonePanel>

        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
          <label className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#9fd4ff]/70" aria-hidden />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Cerca una regola…"
              className="mc-ui w-full border-4 border-[#1a1a1a] bg-black/40 py-3 pl-10 pr-10 text-lg text-[#e8f0ff] outline-none placeholder:text-[#9fd4ff]/45"
            />
            {q ? (
              <button
                type="button"
                onClick={() => setQ("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[#9fd4ff]/80"
                aria-label="Pulisci ricerca"
              >
                <X className="size-4" />
              </button>
            ) : null}
          </label>
        </div>

        <div className="mb-5 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setCat("all")}
            className={cn(
              "mc-label border-4 border-[#1a1a1a] px-3 py-2 text-[0.55rem]",
              cat === "all" ? "mc-btn-grass" : "bg-black/35 text-[#c8e8ff]",
            )}
          >
            Tutte
          </button>
          {data.categories.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setCat(c.id)}
              className={cn(
                "mc-label border-4 border-[#1a1a1a] px-3 py-2 text-[0.55rem]",
                cat === c.id ? "mc-btn-gold" : "bg-black/35 text-[#c8e8ff]",
              )}
            >
              {c.label}
            </button>
          ))}
        </div>

        <StonePanel>
          {filtered.length ? (
            <ul>
              {filtered.map((rule) => (
                <RuleRow
                  key={rule.id}
                  rule={rule}
                  query={query}
                  open={openId === rule.id}
                  onToggle={() => setOpenId((cur) => (cur === rule.id ? null : rule.id))}
                />
              ))}
            </ul>
          ) : (
            <p className="mc-ui px-5 py-8 text-center text-xl text-[#9fd4ff]/80">Nessuna regola trovata.</p>
          )}
        </StonePanel>
      </div>
    </div>
  );
}

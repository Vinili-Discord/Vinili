"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence, useReducedMotion } from "motion/react";
import { ArrowRight, ChevronLeft, ChevronRight, Infinity as InfinityIcon, X } from "lucide-react";
import {
  MC_AMULETS,
  MC_AMULET_PACK,
  MC_BATTLEPASS,
  MC_COLLECTIONS,
  MC_GIFTCARDS,
  MC_ICON_URL,
  isMcAmuletIcon,
  MC_KEY_PACKS,
  MC_KEY_VIP_DROPS,
  MC_KEY_VIP_NOTE,
  MC_KEY_VIP_PACKS,
  MC_RANKS,
  MC_SPAWNER_PACKS,
  MC_STORE_BUY_URL,
  isMcCosmeticIcon,
  isMcKeyIcon,
  mcAllUpgradePaths,
  mcChatTagsPreview,
  type McChatTag,
  type McCollection,
  type McDiscordRole,
  type McIcon,
  type McPerk,
  type McRank,
  type McRankId,
  type McSetPiece,
  type McStack,
  type McStorePack,
} from "@/lib/mcStore";
import { pressStart2p, silkscreen, vt323 } from "@/lib/fonts";
import {
  McStoreNav,
  MC_STORE_SECTIONS,
  mcStoreSectionFromLocation,
  type McStoreSection,
} from "@/components/store/McStoreNav";
import { McStoreBuyCta } from "@/components/store/McStoreBuyCta";
import { MyMcGiftcards } from "@/components/store/MyMcGiftcards";
const ease = [0.22, 1, 0.36, 1] as const;

/** Texture “stone” Minecraft: rumore a blocchi via CSS. */
const stoneBg =
  "repeating-linear-gradient(0deg, rgba(255,255,255,0.03) 0 8px, transparent 8px 16px), repeating-linear-gradient(90deg, rgba(0,0,0,0.12) 0 8px, transparent 8px 16px), linear-gradient(180deg, #3a3a3a 0%, #2a2a2a 40%, #1c1c1c 100%)";

function BuyLink({
  label,
  className,
  style,
}: {
  label: string;
  className?: string;
  style?: React.CSSProperties;
}) {
  return (
    <a href={MC_STORE_BUY_URL} target="_blank" rel="noopener noreferrer" className={className} style={style}>
      {label}
      <ArrowRight className="size-4 shrink-0 transition group-hover:translate-x-0.5" aria-hidden />
    </a>
  );
}

/** Card upgrade: tab dedicata → griglia larga, una card per salto. */
function UpgradeBoard({ onSelect }: { onSelect?: (id: McRankId) => void }) {
  const paths = mcAllUpgradePaths();
  return (
    <ul className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
      {paths.map((p) => (
        <li key={`${p.from.id}-${p.to.id}`}>
          <article
            className="flex h-full flex-col overflow-hidden border-4 border-[#1a1a1a] transition hover:brightness-110"
            style={{
              background: stoneBg,
              boxShadow: `0 22px 48px -24px ${p.to.accent}, inset 3px 3px 0 rgba(255,255,255,0.08), inset -3px -3px 0 rgba(0,0,0,0.5)`,
            }}
          >
            <button
              type="button"
              onClick={() => onSelect?.(p.to.id)}
              className="flex flex-1 flex-col items-center gap-5 px-6 py-8 text-center sm:px-8 sm:py-10"
              style={{
                background: `linear-gradient(160deg, ${p.to.accent}33, transparent 55%), rgba(0,0,0,0.28)`,
              }}
            >
              <div className="flex flex-wrap items-center justify-center gap-3 sm:gap-4">
                {p.from.badge ? (
                  <img
                    src={p.from.badge}
                    alt={p.from.name}
                    width={p.from.badgeW || 120}
                    height={p.from.badgeH || 32}
                    className="h-10 w-auto object-contain opacity-90 sm:h-12"
                    decoding="async"
                    draggable={false}
                  />
                ) : (
                  <span className="mc-title text-[0.7rem] sm:text-[0.85rem]" style={{ color: p.from.accent }}>
                    {p.from.name}
                  </span>
                )}
                <ArrowRight className="size-7 shrink-0 text-[var(--mc-diamond)] sm:size-8" aria-hidden />
                {p.to.badge ? (
                  <img
                    src={p.to.badge}
                    alt={p.to.name}
                    width={p.to.badgeW || 120}
                    height={p.to.badgeH || 32}
                    className="h-10 w-auto object-contain sm:h-12"
                    decoding="async"
                    draggable={false}
                  />
                ) : (
                  <span className="mc-title text-[0.7rem] sm:text-[0.85rem]" style={{ color: p.to.accent }}>
                    {p.to.name}
                  </span>
                )}
              </div>
              <h3 className="mc-title text-[clamp(0.72rem,2.2vw,1.05rem)] leading-relaxed" style={{ color: p.to.accent }}>
                {p.from.name}
                <span className="mx-2 text-[var(--mc-diamond)]">→</span>
                {p.to.name}
              </h3>
              <p className="mc-ui max-w-xs text-lg text-[#b8d4ff] sm:text-xl">Solo la differenza di prezzo</p>
            </button>
            <div className="mt-auto flex flex-col items-center gap-4 border-t-4 border-[#1a1a1a] bg-black/40 px-5 py-5 sm:flex-row sm:justify-between sm:px-6 sm:py-6">
              <p className="mc-price text-lg tabular-nums text-[var(--mc-emerald)] sm:text-xl">{p.price}</p>
              <McStoreBuyCta
                packId={`upgrade-${p.from.id}-${p.to.id}`}
                label={`Upgrade ${p.from.name} → ${p.to.name}`}
                amountEuro={p.priceNum}
                kind="mc_pack"
                className="mc-label group inline-flex w-full items-center justify-center gap-2 border-4 border-[#1a1a1a] px-5 py-3 text-[0.68rem] text-[#0a0810] transition hover:brightness-110 sm:w-auto sm:text-[0.72rem]"
                style={{ background: p.to.accent }}
              >
                Upgrade a {p.to.name}
                <ArrowRight className="size-3.5 shrink-0 transition group-hover:translate-x-0.5" aria-hidden />
              </McStoreBuyCta>
            </div>
          </article>
        </li>
      ))}
    </ul>
  );
}

/** Slot inventario Minecraft: icona + qty in basso a destra. */
function ItemSlot({ stack, size = "md" }: { stack: McStack; size?: "sm" | "md" | "lg" | "xl" }) {
  const box =
    size === "sm"
      ? "size-8 sm:size-9"
      : size === "xl"
        ? "size-28 sm:size-36"
        : size === "lg"
          ? "size-12 sm:size-14"
          : "size-11 sm:size-12";
  const img =
    size === "sm"
      ? "size-6 sm:size-7"
      : size === "xl"
        ? "size-20 sm:size-28"
        : size === "lg"
          ? "size-9 sm:size-11"
          : "size-8 sm:size-9";
  const qtyClass =
    size === "xl"
      ? "text-[1.75rem] sm:text-[2.1rem]"
      : size === "lg"
        ? "text-[1.15rem] sm:text-[1.25rem]"
        : "text-[1.05rem] sm:text-[1.15rem]";
  const qty = stack.qty === undefined || stack.qty === "" ? null : String(stack.qty);
  return (
    <span
      className={`relative inline-flex ${box} shrink-0 items-center justify-center border-2 border-[#1a1a1a] shadow-[inset_2px_2px_0_rgba(255,255,255,0.12),inset_-2px_-2px_0_rgba(0,0,0,0.45)]`}
      style={{ background: "#2b2b2b", imageRendering: "pixelated" }}
      title={stack.label}
    >
      {isMcAmuletIcon(stack.icon) ? (
        <span className={`${img} relative overflow-hidden`} style={{ imageRendering: "pixelated" }}>
          <img
            src={MC_ICON_URL(stack.icon)}
            alt=""
            className="mc-amulet-strip absolute left-0 top-0 w-full"
            style={{ imageRendering: "pixelated" }}
            decoding="async"
            draggable={false}
          />
        </span>
      ) : (
        <img
          src={MC_ICON_URL(stack.icon)}
          alt=""
          width={size === "xl" ? 112 : 48}
          height={size === "xl" ? 112 : 48}
          className={`${img} object-contain`}
          style={{ imageRendering: "pixelated" }}
          decoding="async"
          draggable={false}
        />
      )}
      {qty ? (
        <span
          className={`mc-ui pointer-events-none absolute bottom-0 right-0 translate-x-[2px] translate-y-[2px] font-bold leading-none text-white ${qtyClass}`}
          style={{ textShadow: "2px 2px 0 #000, -2px -2px 0 #000, 2px -2px 0 #000, -2px 2px 0 #000" }}
        >
          {qty}
        </span>
      ) : null}
    </span>
  );
}

const mcLabelClass = "mc-ui text-[1.35rem] leading-snug sm:text-[1.5rem]";
const mcLinkClass = `${mcLabelClass} text-left text-[#55ffff] underline decoration-[#55ffff]/45 underline-offset-2 transition hover:text-[#aaf7ff] hover:decoration-[#aaf7ff]`;

/** Slot + nome; se onOpen il label è il link. */
function StackLine({ stack, note, onOpen }: { stack: McStack; note?: string; onOpen?: () => void }) {
  return (
    <span className="inline-flex min-w-0 max-w-full items-center gap-3">
      <ItemSlot stack={stack} size="lg" />
      <span className="min-w-0">
        {onOpen ? (
          <button type="button" onClick={onOpen} className={`${mcLinkClass} block`}>
            {stack.label}
          </button>
        ) : (
          <span className={`${mcLabelClass} block text-[#e8f0ff]`}>{stack.label}</span>
        )}
        {note ? <span className="mc-ui mt-0.5 block text-[1.1rem] leading-snug text-[#9fd4ff] sm:text-[1.2rem]">{note}</span> : null}
      </span>
    </span>
  );
}

/** Modale: scheletro armatura MC + enchant del pezzo selezionato. */
function ArmorSetModal({
  title,
  pieces,
  selected,
  onSelect,
  onClose,
  reduce,
}: {
  title: string;
  pieces: McSetPiece[];
  selected: number;
  onSelect: (i: number) => void;
  onClose: () => void;
  reduce: boolean;
}) {
  const n = pieces.length;
  const safe = Math.max(0, Math.min(n - 1, selected));
  const piece = pieces[safe];
  const armor = pieces.slice(0, 4);
  const tools = pieces.slice(4);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
        e.preventDefault();
        onSelect(((safe - 1) % n + n) % n);
      } else if (e.key === "ArrowRight" || e.key === "ArrowDown") {
        e.preventDefault();
        onSelect(((safe + 1) % n + n) % n);
      }
    };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [safe, n, onClose, onSelect]);

  if (typeof document === "undefined") return null;

  const slotBtn = (p: McSetPiece, idx: number) => (
    <button
      key={p.name}
      type="button"
      onClick={() => onSelect(idx)}
      aria-label={p.name}
      aria-pressed={idx === safe}
      className={[
        "relative transition",
        idx === safe ? "brightness-125 ring-2 ring-[#55ffff]" : "hover:brightness-110",
      ].join(" ")}
      title={p.name}
    >
      <ItemSlot stack={{ icon: p.icon, label: p.name }} size="lg" />
    </button>
  );

  const mcFonts = `${pressStart2p.variable} ${vt323.variable} ${silkscreen.variable}`;

  return createPortal(
    <motion.div
      className={`mc-store fixed inset-0 z-[180] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm sm:p-8 ${mcFonts}`}
      initial={reduce ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.2 }}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <motion.div
        className="relative w-full max-w-lg overflow-hidden border-4 border-[#1a1a1a] shadow-[0_28px_80px_-24px_rgba(0,0,0,0.85)]"
        style={{ background: stoneBg }}
        initial={reduce ? false : { y: 16, scale: 0.98 }}
        animate={{ y: 0, scale: 1 }}
        transition={{ duration: 0.28, ease }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b-4 border-[#1a1a1a] bg-black/35 px-4 py-3">
          <div>
            <p className="mc-label text-[0.58rem] font-bold uppercase tracking-[0.2em] text-[var(--mc-emerald)]">
              Set kit
            </p>
            <p className="mc-title text-sm text-[#55ffff] sm:text-base">{title}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex size-9 items-center justify-center border-2 border-[#1a1a1a] bg-[#2b2b2b] text-crema transition hover:brightness-110"
            aria-label="Chiudi"
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>

        <div className="flex flex-col items-center gap-5 px-4 py-6 sm:flex-row sm:items-start sm:justify-center sm:gap-8 sm:px-6 sm:py-8">
          {/* Colonna armatura (elmo → stivali) + tools a destra */}
          <div className="flex items-start gap-3">
            <div className="flex flex-col gap-2">{armor.map((p, i) => slotBtn(p, i))}</div>
            <div className="flex flex-col gap-2 pt-[calc(2*(3rem+0.5rem))] sm:pt-[calc(2*(3.5rem+0.5rem))]">
              {tools.map((p, i) => slotBtn(p, i + 4))}
            </div>
          </div>

          {/* Tooltip solo del pezzo scelto */}
          <div className="mc-set-tooltip w-full max-w-[14.5rem] px-2.5 py-2 sm:mt-1">
            <p className="mc-ui text-[1.15rem] leading-tight text-[#55ffff]" style={{ textShadow: "1px 1px 0 #000" }}>
              {piece.name}
            </p>
            <div className="mt-1.5 space-y-0.5">
              {piece.enchants.map((line) => (
                <p
                  key={line}
                  className="mc-ui text-[1.02rem] leading-tight text-[#aaaaaa]"
                  style={{ textShadow: "1px 1px 0 #000" }}
                >
                  {line}
                </p>
              ))}
            </div>
            <p className="mc-ui mt-3 text-sm text-[#7a7a7a]">
              {safe + 1}/{n} · clicca uno slot
            </p>
          </div>
        </div>
      </motion.div>
    </motion.div>,
    document.body,
  );
}

const BUNDLE_TITLE: Partial<Record<McIcon, string>> = {
  key: "Key",
  key_rookie: "Key",
  key_scout: "Key",
  key_explorer: "Key",
  key_tracker: "Key",
  key_archiver: "Key",
  key_vanguard: "Key",
  key_mentor: "Key",
  key_strategist: "Key",
  key_booster: "Key",
  key_eventi: "Key",
  key_voter: "Key",
  book: "Libri",
  xp: "Livelli",
  powder_zombie: "Drop Mob",
  powder_skeleton: "Drop Mob",
  essence_zombie: "Drop Mob",
  essence_skeleton: "Drop Mob",
  essence_enderman: "Drop Mob",
  essence_fire: "Drop Mob",
  membrane_spectral: "Drop Mob",
  scale_abyss: "Drop Mob",
  silk_dark: "Drop Mob",
  tag: "Tag",
  steak: "Cibo",
  gapple: "Cibo",
  egapple: "Cibo",
  iron: "Minerali",
  gold: "Minerali",
  diamond: "Minerali",
  emerald: "Minerali",
};

function bundleItemLabel(stack: McStack): string {
  let name = stack.label;
  if (isMcKeyIcon(stack.icon)) name = name.replace(/^Key\s+/i, "");
  if (stack.icon === "book") name = name.replace(/^Libri?\s+/i, "");
  const qty = stack.qty === undefined || stack.qty === "" ? null : String(stack.qty);
  return qty ? `${name} ×${qty}` : name;
}

function bundleKey(stack: McStack): string {
  if (isMcKeyIcon(stack.icon)) return "Key";
  if (isMcCosmeticIcon(stack.icon)) return "Cosmetici";
  return BUNDLE_TITLE[stack.icon] || `solo:${stack.icon}`;
}

/** Stesso tipo (key, libri…): il titolo è il link → modale uno alla volta. */
function StackBundle({
  stacks,
  note,
  onOpenGallery,
  linkOpen,
}: {
  stacks: McStack[];
  note?: string;
  onOpenGallery: (title: string, items: McStack[]) => void;
  /** Singolo item speciale (armatura / tag): il label apre il modale. */
  linkOpen?: () => void;
}) {
  if (stacks.length === 1) return <StackLine stack={stacks[0]} note={note} onOpen={linkOpen} />;

  const groups: McStack[][] = [];
  for (const stack of stacks) {
    const last = groups[groups.length - 1];
    if (last && bundleKey(last[0]) === bundleKey(stack) && !bundleKey(stack).startsWith("solo:")) {
      last.push(stack);
    } else {
      groups.push([stack]);
    }
  }

  return (
    <div className="flex flex-col gap-2.5">
      {groups.map((group, gi) => {
        const lead = group[0];
        const gKey = `${bundleKey(lead)}-${group.map((x) => x.label).join("|")}`;
        const attachNote = note && gi === groups.length - 1 ? note : undefined;
        if (group.length === 1) return <StackLine key={gKey} stack={lead} note={attachNote} />;
        const heading = isMcCosmeticIcon(lead.icon)
          ? "Cosmetici"
          : BUNDLE_TITLE[lead.icon] || lead.label;
        const slotIcon = isMcCosmeticIcon(lead.icon) ? ("pet" as McIcon) : lead.icon;
        return (
          <span key={gKey} className="inline-flex min-w-0 items-center gap-3">
            <ItemSlot stack={{ icon: slotIcon, label: heading }} size="lg" />
            <span className="min-w-0">
              <button
                type="button"
                onClick={() => onOpenGallery(heading, group)}
                className={`${mcLinkClass} block`}
              >
                {heading}
              </button>
              {attachNote ? (
                <span className="mc-ui mt-0.5 block text-[1.1rem] leading-snug text-[#9fd4ff] sm:text-[1.2rem]">
                  {attachNote}
                </span>
              ) : null}
            </span>
          </span>
        );
      })}
    </div>
  );
}

/** Modale gallery: un item alla volta (come le tag). */
function StackGalleryModal({
  title,
  items,
  index,
  onIndex,
  onClose,
  reduce,
}: {
  title: string;
  items: McStack[];
  index: number;
  onIndex: (i: number) => void;
  onClose: () => void;
  reduce: boolean;
}) {
  const n = items.length;
  const safe = ((index % n) + n) % n;
  const item = items[safe];
  const go = (delta: number) => onIndex(((safe + delta) % n + n) % n);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        onIndex(((safe - 1) % n + n) % n);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        onIndex(((safe + 1) % n + n) % n);
      }
    };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [safe, n, onClose, onIndex]);

  if (typeof document === "undefined") return null;

  const mcFonts = `${pressStart2p.variable} ${vt323.variable} ${silkscreen.variable}`;

  return createPortal(
    <motion.div
      className={`mc-store fixed inset-0 z-[180] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm sm:p-8 ${mcFonts}`}
      initial={reduce ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.2 }}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <motion.div
        className="relative w-full max-w-md overflow-hidden border-4 border-[#1a1a1a] shadow-[0_28px_80px_-24px_rgba(0,0,0,0.85)]"
        style={{ background: stoneBg }}
        initial={reduce ? false : { y: 16, scale: 0.98 }}
        animate={{ y: 0, scale: 1 }}
        transition={{ duration: 0.28, ease }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b-4 border-[#1a1a1a] bg-black/35 px-4 py-3 sm:px-5">
          <div>
            <p className="mc-label text-[0.7rem] font-bold uppercase tracking-[0.2em] text-[var(--mc-emerald)] sm:text-[0.78rem]">
              {title}
            </p>
            <p className="mc-title mt-1 text-base text-[var(--mc-gold)] sm:text-lg">{item.label}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex size-10 items-center justify-center border-2 border-[#1a1a1a] bg-[#2b2b2b] text-crema transition hover:brightness-110"
            aria-label="Chiudi"
          >
            <X className="size-5" aria-hidden />
          </button>
        </div>

        <div className="relative flex items-center gap-2 px-3 py-12 sm:gap-4 sm:px-5 sm:py-16">
          <button
            type="button"
            onClick={() => go(-1)}
            className="inline-flex size-12 shrink-0 items-center justify-center border-4 border-[#1a1a1a] bg-[#2b2b2b] text-crema transition hover:brightness-110 sm:size-14"
            aria-label="Precedente"
          >
            <ChevronLeft className="size-7 sm:size-8" aria-hidden />
          </button>

          <div className="relative flex min-h-[12rem] flex-1 flex-col items-center justify-center gap-5 overflow-hidden sm:min-h-[14rem]">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={`${item.icon}-${item.label}-${safe}`}
                initial={reduce ? false : { opacity: 0, x: 18 }}
                animate={{ opacity: 1, x: 0 }}
                exit={reduce ? undefined : { opacity: 0, x: -18 }}
                transition={{ duration: 0.22, ease }}
                className="flex flex-col items-center gap-5"
              >
                <ItemSlot stack={item} size="xl" />
                <div className="flex max-w-sm flex-col items-center gap-2 px-2 text-center">
                  <p className="mc-ui text-[2rem] leading-tight text-[#e8f0ff] sm:text-[2.5rem]">
                    {bundleItemLabel(item)}
                  </p>
                  {item.desc ? (
                    <p className="mc-ui text-[1.25rem] leading-snug text-[#9fd4ff] sm:text-[1.4rem]">
                      {item.desc}
                    </p>
                  ) : null}
                </div>
              </motion.div>
            </AnimatePresence>
          </div>

          <button
            type="button"
            onClick={() => go(1)}
            className="inline-flex size-12 shrink-0 items-center justify-center border-4 border-[#1a1a1a] bg-[#2b2b2b] text-crema transition hover:brightness-110 sm:size-14"
            aria-label="Successivo"
          >
            <ChevronRight className="size-7 sm:size-8" aria-hidden />
          </button>
        </div>

        <div className="flex items-center justify-between border-t-4 border-[#1a1a1a] bg-black/35 px-4 py-3 sm:px-5">
          <p className="mc-ui text-2xl tabular-nums text-[var(--mc-diamond)] sm:text-3xl">
            {safe + 1} / {n}
          </p>
          <div className="flex gap-1.5">
            {items.map((it, i) => (
              <button
                key={`${it.label}-${i}`}
                type="button"
                onClick={() => onIndex(i)}
                aria-label={`Vai a ${it.label}`}
                aria-current={i === safe}
                className={[
                  "size-2 border border-[#1a1a1a] transition",
                  i === safe ? "bg-caramel" : "bg-sand/30 hover:bg-sand/55",
                ].join(" ")}
              />
            ))}
          </div>
        </div>
      </motion.div>
    </motion.div>,
    document.body,
  );
}

function ItemIcon({ icon, alt, size = "lg" }: { icon: McIcon; alt: string; size?: "sm" | "md" | "lg" }) {
  return <ItemSlot stack={{ icon, label: alt || icon }} size={size} />;
}

function ChatTagModal({
  tags,
  index,
  onIndex,
  onClose,
  reduce,
}: {
  tags: McChatTag[];
  index: number;
  onIndex: (i: number) => void;
  onClose: () => void;
  reduce: boolean;
}) {
  const n = tags.length;
  const safe = ((index % n) + n) % n;
  const tag = tags[safe];
  const go = (delta: number) => onIndex(((safe + delta) % n + n) % n);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        onIndex(((safe - 1) % n + n) % n);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        onIndex(((safe + 1) % n + n) % n);
      }
    };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [safe, n, onClose, onIndex]);

  if (typeof document === "undefined") return null;

  const mcFonts = `${pressStart2p.variable} ${vt323.variable} ${silkscreen.variable}`;

  return createPortal(
    <AnimatePresence>
      <motion.div
        key="chat-tag-modal"
        className={`mc-store fixed inset-0 z-[180] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm sm:p-8 ${mcFonts}`}
        initial={reduce ? false : { opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={reduce ? undefined : { opacity: 0 }}
        transition={{ duration: 0.2 }}
        onClick={onClose}
        role="dialog"
        aria-modal="true"
        aria-label="Anteprima tag chat"
      >
        <motion.div
          className="relative w-full max-w-md overflow-hidden border-4 border-[#1a1a1a] shadow-[0_28px_80px_-24px_rgba(0,0,0,0.85)]"
          style={{ background: stoneBg }}
          initial={reduce ? false : { y: 16, scale: 0.98 }}
          animate={{ y: 0, scale: 1 }}
          exit={reduce ? undefined : { y: 10, scale: 0.98 }}
          transition={{ duration: 0.28, ease }}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between border-b-4 border-[#1a1a1a] bg-black/35 px-4 py-3 sm:px-5">
            <div>
              <p className="mc-label text-[0.7rem] font-bold uppercase tracking-[0.2em] text-[var(--mc-emerald)] sm:text-[0.78rem]">
                Tag chat
              </p>
              <p className="mc-title mt-1 text-base text-[var(--mc-gold)] sm:text-lg">{tag.label}</p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex size-10 items-center justify-center border-2 border-[#1a1a1a] bg-[#2b2b2b] text-crema transition hover:brightness-110"
              aria-label="Chiudi"
            >
              <X className="size-5" aria-hidden />
            </button>
          </div>

          <div className="relative flex items-center gap-2 px-3 py-12 sm:gap-4 sm:px-5 sm:py-16">
            <button
              type="button"
              onClick={() => go(-1)}
              className="inline-flex size-12 shrink-0 items-center justify-center border-4 border-[#1a1a1a] bg-[#2b2b2b] text-crema transition hover:brightness-110 sm:size-14"
              aria-label="Tag precedente"
            >
              <ChevronLeft className="size-7 sm:size-8" aria-hidden />
            </button>

            <div className="relative flex min-h-[16rem] flex-1 flex-col items-center justify-center gap-6 overflow-hidden sm:min-h-[20rem]">
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={tag.id}
                  initial={reduce ? false : { opacity: 0, x: 18 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={reduce ? undefined : { opacity: 0, x: -18 }}
                  transition={{ duration: 0.22, ease }}
                  className="flex w-full flex-col items-center gap-6 px-2"
                >
                  <img
                    src={tag.src}
                    alt={tag.label}
                    className="h-auto w-[min(100%,34rem)] max-w-full object-contain"
                    style={{ imageRendering: "pixelated", height: "clamp(4.5rem, 18vw, 7.5rem)" }}
                    decoding="async"
                    draggable={false}
                  />
                  <p className="mc-ui px-2 text-center text-[2rem] leading-tight text-[#e8f0ff] sm:text-[2.5rem]">
                    {tag.label}
                  </p>
                </motion.div>
              </AnimatePresence>
            </div>

            <button
              type="button"
              onClick={() => go(1)}
              className="inline-flex size-12 shrink-0 items-center justify-center border-4 border-[#1a1a1a] bg-[#2b2b2b] text-crema transition hover:brightness-110 sm:size-14"
              aria-label="Tag successiva"
            >
              <ChevronRight className="size-7 sm:size-8" aria-hidden />
            </button>
          </div>

          <div className="flex items-center justify-between border-t-4 border-[#1a1a1a] bg-black/35 px-4 py-3 sm:px-5">
            <p className="mc-ui text-2xl tabular-nums text-[var(--mc-diamond)] sm:text-3xl">
              {safe + 1} / {n}
            </p>
            <div className="flex gap-1.5">
              {tags.map((t, i) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onIndex(i)}
                  aria-label={`Vai a ${t.label}`}
                  aria-current={i === safe}
                  className={[
                    "size-2 border border-[#1a1a1a] transition",
                    i === safe ? "bg-caramel" : "bg-sand/30 hover:bg-sand/55",
                  ].join(" ")}
                />
              ))}
            </div>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>,
    document.body,
  );
}

function DiscordRoleBadge({ role, size = "md" }: { role: McDiscordRole; size?: "sm" | "md" | "lg" }) {
  const box = size === "lg" ? "size-14 sm:size-16" : size === "sm" ? "size-8 sm:size-9" : "size-11 sm:size-12";
  return (
    <img
      src={role.badge}
      alt={`Ruolo Discord ${role.label}`}
      width={role.badgeW}
      height={role.badgeH}
      className={`${box} shrink-0 object-contain drop-shadow-[0_6px_16px_rgba(0,0,0,0.55)]`}
      decoding="async"
      draggable={false}
    />
  );
}

function PerkList({
  title,
  items,
  accent,
  discordRole,
  onOpenTags,
  onOpenArmor,
  onOpenGallery,
}: {
  title: string;
  items: McPerk[];
  accent: string;
  discordRole?: McDiscordRole;
  onOpenTags: (tags: McChatTag[]) => void;
  onOpenArmor: (title: string, pieces: McSetPiece[]) => void;
  onOpenGallery: (title: string, items: McStack[]) => void;
}) {
  return (
    <div>
      <h4
        className="mc-title border-b-2 border-[#1a1a1a] pb-2 text-[0.72rem] sm:text-[0.8rem]"
        style={{ color: accent, textShadow: `2px 2px 0 #000, 0 0 16px ${accent}` }}
      >
        {title}
      </h4>
      {discordRole ? (
        <div className="mt-4 flex items-center gap-3 border-b border-[#1a1a1a]/60 pb-4">
          <DiscordRoleBadge role={discordRole} size="lg" />
          <p className="mc-ui text-[1.25rem] leading-snug text-[#b8d4ff] sm:text-[1.4rem]">
            Ruolo Discord <span className="text-[#e8f0ff]">{discordRole.label}</span>
          </p>
        </div>
      ) : null}
      <ul className="mt-4 space-y-3">
        {items.map((line, i) => {
          const key = line.text || line.note || line.stacks?.map((s) => s.label).join("-") || String(i);
          const tagPreview = line.chatTags ? mcChatTagsPreview(line.chatTags) : [];
          const setTitle = line.stacks?.[0]?.label || "Set";
          if (line.stacks?.length) {
            const linkOpen = line.setTooltip?.length
              ? () => onOpenArmor(setTitle, line.setTooltip || [])
              : tagPreview.length
                ? () => onOpenTags(tagPreview)
                : undefined;
            return (
              <li key={key}>
                <StackBundle
                  stacks={line.stacks}
                  note={line.note}
                  onOpenGallery={onOpenGallery}
                  linkOpen={linkOpen}
                />
              </li>
            );
          }
          return (
            <li key={key} className="mc-ui flex items-center gap-3 text-[1.35rem] leading-snug text-[#e8f0ff] sm:text-[1.5rem]">
              {line.icon ? <ItemIcon icon={line.icon} alt="" /> : null}
              <span>{line.text}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function RankPillar({
  rank,
  active,
  onSelect,
  reduce,
}: {
  rank: McRank;
  active: boolean;
  onSelect: () => void;
  reduce: boolean;
}) {
  const featured = Boolean(rank.ribbon);
  return (
    <motion.button
      type="button"
      layout={!reduce}
      onClick={onSelect}
      aria-pressed={active}
      className={[
        "group relative flex h-full w-full flex-col overflow-hidden text-left outline-none transition",
        "border-4 focus-visible:ring-2 focus-visible:ring-caramel/70",
        featured ? "lg:-mt-2" : "",
        active ? "border-[#f5e6c8] brightness-110" : "border-[#1a1a1a] hover:border-[#8a8a8a]",
      ].join(" ")}
      style={{
        background: stoneBg,
        boxShadow: active
          ? `0 22px 48px -18px ${rank.glow}, inset 0 0 0 2px ${rank.accent}`
          : "inset 3px 3px 0 rgba(255,255,255,0.08), inset -3px -3px 0 rgba(0,0,0,0.5)",
      }}
    >
      <div
        className="pointer-events-none absolute inset-0 opacity-70"
        style={{
          background: `radial-gradient(90% 70% at 50% 15%, ${rank.glow} 0%, transparent 58%)`,
        }}
      />

      {/* Badge rank: protagonista (larghezza piena del pannello) */}
      <div className="relative flex flex-1 flex-col items-center justify-center gap-5 px-3 pb-5 pt-8 sm:gap-6 sm:px-4 sm:pb-6 sm:pt-10">
        {rank.ribbon ? (
          <span
            className="absolute right-3 top-3 border-2 border-[#1a1a1a] px-2 py-0.5 text-[0.65rem] font-bold uppercase tracking-[0.16em] text-espresso"
            style={{ background: rank.accent }}
          >
            {rank.ribbon}
          </span>
        ) : null}
        {rank.badge ? (
          <img
            src={rank.badge}
            alt={rank.name}
            width={rank.badgeW || 200}
            height={rank.badgeH || 48}
            className={[
              "h-auto object-contain drop-shadow-[0_10px_28px_rgba(0,0,0,0.6)]",
              featured
                ? "w-[min(100%,26rem)] max-h-[8.5rem] sm:max-h-[10.5rem]"
                : "w-[min(100%,22rem)] max-h-[7rem] sm:max-h-[8.75rem]",
            ].join(" ")}
            style={{ imageRendering: "pixelated" }}
            decoding="async"
            draggable={false}
          />
        ) : (
          <span
            className={[
              "mc-title text-center drop-shadow-[0_10px_28px_rgba(0,0,0,0.6)]",
              featured ? "text-[clamp(0.85rem,2.4vw,1.25rem)]" : "text-[clamp(0.72rem,2vw,1.05rem)]",
            ].join(" ")}
            style={{ color: rank.accent }}
          >
            {rank.name}
          </span>
        )}
        <p
          className={[
            "mc-price tabular-nums",
            featured ? "text-sm sm:text-base" : "text-xs sm:text-sm",
          ].join(" ")}
        >
          {rank.price}
        </p>
        <p className="mc-ui flex items-center gap-1.5 text-center text-base text-[var(--mc-emerald)]">
          <InfinityIcon className="size-3.5 shrink-0 text-[var(--mc-diamond)]" aria-hidden />
          Permanente · kit ogni {rank.kitDays}g
        </p>
        <div className="mt-1 flex items-center gap-2">
          <DiscordRoleBadge role={rank.discordRole} size="sm" />
          <span className="mc-ui text-sm text-[#b8d4ff] sm:text-base">{rank.discordRole.label}</span>
        </div>
      </div>

      {/* Strip minerali in anteprima */}
      <div
        className="relative flex flex-wrap items-center justify-center gap-1 border-t-4 border-[#1a1a1a] px-2 py-2.5"
        style={{ background: "rgba(0,0,0,0.35)" }}
        aria-hidden
      >
        {rank.initial
          .flatMap((p) => p.stacks || [])
          .slice(0, 6)
          .map((stack, j) => (
            <ItemSlot key={`${rank.id}-${stack.icon}-${stack.label}-${j}`} stack={stack} size="sm" />
          ))}
      </div>
    </motion.button>
  );
}

function PackCard({ pack, reduce }: { pack: McStorePack; reduce: boolean }) {
  return (
    <motion.article
      initial={reduce ? false : { opacity: 0, y: 14 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-40px" }}
      transition={{ duration: 0.45, ease }}
      className="flex h-full flex-col overflow-hidden border-4 border-[#1a1a1a]"
      style={{
        background: stoneBg,
        boxShadow: `0 18px 40px -22px ${pack.glow}, inset 3px 3px 0 rgba(255,255,255,0.08), inset -3px -3px 0 rgba(0,0,0,0.5)`,
      }}
    >
      <div
        className="border-b-4 border-[#1a1a1a] px-5 py-5"
        style={{ background: `linear-gradient(135deg, ${pack.glow}, transparent 65%), rgba(0,0,0,0.3)` }}
      >
        <h3 className="mc-title text-[0.72rem] sm:text-[0.82rem]" style={{ color: pack.accent }}>
          {pack.name}
        </h3>
        <p className="mc-ui mt-2 text-lg text-[#c8e8ff]">{pack.blurb}</p>
        {pack.note ? <p className="mc-ui mt-1 text-base text-[var(--mc-gold)]">{pack.note}</p> : null}
      </div>
      <ul className="flex flex-1 flex-wrap content-start gap-2 px-4 py-4">
        {pack.stacks.map((stack, i) => (
          <li key={`${pack.id}-${stack.icon}-${stack.label}-${i}`}>
            <ItemSlot stack={stack} size="md" />
          </li>
        ))}
      </ul>
      <div className="mt-auto flex flex-wrap items-center justify-between gap-3 border-t-4 border-[#1a1a1a] bg-black/35 px-4 py-4">
        <p className="mc-price text-sm tabular-nums sm:text-base">{pack.price}</p>
        <McStoreBuyCta
          packId={pack.id}
          label={pack.name}
          amountEuro={pack.priceNum}
          className="mc-label group inline-flex items-center gap-1.5 border-4 border-[#1a1a1a] px-4 py-2 text-[0.62rem] text-[#0a0810] transition hover:brightness-110"
          style={{ background: pack.accent }}
        >
          Acquista
          <ArrowRight className="size-3.5 shrink-0 transition group-hover:translate-x-0.5" aria-hidden />
        </McStoreBuyCta>
      </div>
    </motion.article>
  );
}

function CollectionCard({
  collection,
  reduce,
  onOpenArmor,
}: {
  collection: McCollection;
  reduce: boolean;
  onOpenArmor: (title: string, pieces: McSetPiece[]) => void;
}) {
  return (
    <motion.article
      initial={reduce ? false : { opacity: 0, y: 14 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-40px" }}
      transition={{ duration: 0.45, ease }}
      className="flex h-full flex-col overflow-hidden border-4 border-[#1a1a1a]"
      style={{
        background: stoneBg,
        boxShadow: `0 22px 48px -24px ${collection.glow}, inset 3px 3px 0 rgba(255,255,255,0.08), inset -3px -3px 0 rgba(0,0,0,0.5)`,
      }}
    >
      <div
        className="border-b-4 border-[#1a1a1a] px-5 py-5 sm:px-6"
        style={{
          background: `linear-gradient(135deg, ${collection.glow}, transparent 65%), rgba(0,0,0,0.3)`,
        }}
      >
        <h3 className="mc-title text-[0.7rem] sm:text-[0.82rem]" style={{ color: collection.accent }}>
          {collection.name}
        </h3>
        <p className="mc-ui mt-2 text-lg text-[#c8e8ff] sm:text-xl">{collection.blurb}</p>
      </div>

      <div className="flex flex-1 flex-col gap-5 px-5 py-5 sm:px-6">
        <div>
          <p className="mc-label text-[0.55rem] text-[var(--mc-emerald)]">Armatura 4/4 · {collection.armor.material}</p>
          <button
            type="button"
            onClick={() => onOpenArmor(`Set ${collection.name}`, collection.armor.pieces)}
            className="mt-3 flex flex-wrap gap-2 transition hover:brightness-110"
            aria-label={`Apri set ${collection.name}`}
          >
            {collection.armor.pieces.map((p) => (
              <ItemSlot key={p.name} stack={{ icon: p.icon, label: p.name }} size="md" />
            ))}
          </button>
          <ul className="mt-3 space-y-1">
            {collection.armor.setBonus.map((line) => (
              <li key={line} className="mc-ui text-base leading-snug text-[#b8d4ff] sm:text-lg">
                · {line}
              </li>
            ))}
          </ul>
        </div>

        {collection.weapons.map((w) => (
          <div key={w.name}>
            <div className="flex items-start gap-3">
              <ItemSlot stack={{ icon: w.icon, label: w.name }} size="md" />
              <div className="min-w-0 flex-1">
                <p className="mc-title text-[0.58rem] sm:text-[0.64rem]" style={{ color: collection.accent }}>
                  {w.name}
                </p>
                <p className="mc-ui mt-1 text-base text-[#9fd4ff]">{w.kind}</p>
                <p className="mc-ui mt-1 text-base text-[#e8f0ff]">{w.enchants.join(" · ")}</p>
                {w.held?.length ? (
                  <p className="mc-ui mt-1 text-base text-[#c8e8ff]">{w.held.join(" · ")}</p>
                ) : null}
                {w.bossDamage ? (
                  <p className="mc-ui mt-1 text-base text-[var(--mc-gold)]">{w.bossDamage}</p>
                ) : null}
                <ul className="mt-2 space-y-1">
                  {w.skills.map((sk) => (
                    <li key={`${w.name}-${sk.trigger}`} className="mc-ui text-base leading-snug text-[#b8ffe0]">
                      <span className="text-[var(--mc-diamond)]">{sk.trigger}:</span> {sk.effect}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="mt-auto flex flex-wrap items-center justify-between gap-3 border-t-4 border-[#1a1a1a] bg-black/35 px-5 py-4 sm:px-6">
        <p className="mc-price text-sm tabular-nums sm:text-base">{collection.price}</p>
        <McStoreBuyCta
          packId={collection.id}
          label={collection.name}
          amountEuro={collection.priceNum}
          kind="mc_pack"
          className="mc-label group inline-flex items-center gap-1.5 border-4 border-[#1a1a1a] px-4 py-2 text-[0.62rem] text-[#0a0810] transition hover:brightness-110"
          style={{ background: collection.accent }}
        >
          Acquista
          <ArrowRight className="size-3.5 shrink-0 transition group-hover:translate-x-0.5" aria-hidden />
        </McStoreBuyCta>
      </div>
    </motion.article>
  );
}

const SECTION_COPY: Record<Exclude<McStoreSection, "hub">, { title: string; blurb: string; accent: string }> = {
  pacchetti: {
    title: "Ranks",
    blurb: "Da Jazzista a Metalhead. Tocca un rank: sotto trovi loot, kit e perk Discord.",
    accent: "text-[var(--mc-emerald)]",
  },
  upgrade: {
    title: "Upgrade",
    blurb: "Hai già un pacchetto? Passi al successivo pagando solo la differenza.",
    accent: "text-[var(--mc-diamond)]",
  },
  pass: {
    title: "Battlepass",
    blurb: "Sblocca il binario premium del pass di stagione.",
    accent: "text-[var(--mc-gold)]",
  },
  key: {
    title: "Key pack",
    blurb: "Bundle di key crate, dal Pack I al IV MEGA.",
    accent: "text-[var(--mc-diamond)]",
  },
  keyvip: {
    title: "Key VIP",
    blurb: "Cassa speciale: voucher rank, custom tag e premi extra.",
    accent: "text-[var(--mc-gold)]",
  },
  spawner: {
    title: "Spawner pack",
    blurb: "Farm, Ostili o Endgame. Stackabili 5/5, raccoglibili solo con Silk Touch.",
    accent: "text-[var(--mc-gold)]",
  },
  collezioni: {
    title: "Collezioni",
    blurb: "Armature e armi esclusive con bonus set e skill.",
    accent: "text-[var(--mc-diamond)]",
  },
  amuleti: {
    title: "Amuleti",
    blurb: "Pacchetto completo: tutti e 5 gli amuleti + soldi ed EXP.",
    accent: "text-[var(--mc-emerald)]",
  },
  giftcard: {
    title: "Giftcard",
    blurb: "Credito store da regalare o usare quando vuoi.",
    accent: "text-[var(--mc-gold)]",
  },
};

export function McStoreBoard() {
  const reduce = useReducedMotion() ?? false;
  const [section, setSection] = useState<McStoreSection>("hub");
  const [active, setActive] = useState<McRankId>("metalhead");
  const [tagModal, setTagModal] = useState<{ tags: McChatTag[]; index: number } | null>(null);
  const [armorModal, setArmorModal] = useState<{ title: string; pieces: McSetPiece[]; selected: number } | null>(
    null,
  );
  const [galleryModal, setGalleryModal] = useState<{ title: string; items: McStack[]; index: number } | null>(null);

  useEffect(() => {
    const sync = () => setSection(mcStoreSectionFromLocation());
    sync();
    window.addEventListener("hashchange", sync);
    window.addEventListener("popstate", sync);
    return () => {
      window.removeEventListener("hashchange", sync);
      window.removeEventListener("popstate", sync);
    };
  }, []);

  const selectSection = (next: McStoreSection) => {
    setSection(next);
    try {
      const url = new URL(window.location.href);
      /* Tab: hash (niente sottopagine). Pulisci ?t= legacy. */
      url.searchParams.delete("t");
      url.hash = next === "hub" ? "" : next;
      window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
    } catch {
      /* ignore */
    }
  };

  const rank = MC_RANKS.find((r) => r.id === active) || MC_RANKS[MC_RANKS.length - 1];
  const showPacchetti = section === "pacchetti";
  const showUpgrade = section === "upgrade";
  const showPass = section === "pass";
  const showKey = section === "key";
  const showKeyVip = section === "keyvip";
  const showSpawner = section === "spawner";
  const showCollezioni = section === "collezioni";
  const showAmuleti = section === "amuleti";
  const showGift = section === "giftcard";
  const showHub = section === "hub";
  const sectionMeta = section !== "hub" ? SECTION_COPY[section] : null;

  return (
    <div
      className={`mc-store relative isolate ${pressStart2p.variable} ${vt323.variable} ${silkscreen.variable}`}
    >
      {/* HERO / HUB */}
      <section
        className={
          showHub
            ? "relative flex min-h-[100svh] flex-col items-center justify-center overflow-hidden px-4 pb-16 pt-24 sm:px-6 sm:pb-20 sm:pt-28"
            : "relative overflow-hidden px-4 pb-8 pt-24 sm:px-6 sm:pb-10 sm:pt-28"
        }
      >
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
          <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-espresso to-transparent" aria-hidden />
        </div>

        <div className="mx-auto flex w-full max-w-5xl flex-col items-center text-center">
          <img
            src="/images/logo-mc-v4.png"
            alt="Vinili"
            width={326}
            height={147}
            className={
              showHub
                ? "mx-auto h-auto w-full max-w-[min(92vw,26rem)] object-contain drop-shadow-[0_0_28px_rgba(98,196,58,0.35)]"
                : "mx-auto h-auto w-full max-w-[min(70vw,16rem)] object-contain drop-shadow-[0_0_28px_rgba(98,196,58,0.35)]"
            }
            decoding="async"
            fetchPriority="high"
          />
          <h1
            className={
              showHub
                ? "mc-title mt-8 max-w-3xl text-[clamp(0.95rem,2.8vw,1.55rem)] text-[var(--mc-gold)]"
                : "mc-title mt-5 max-w-3xl text-[clamp(0.85rem,2.4vw,1.25rem)] text-[var(--mc-gold)]"
            }
          >
            {showHub ? "Store ufficiale Minecraft" : sectionMeta?.title || "Store"}
          </h1>
          <p className="mc-ui mt-3 max-w-xl text-xl text-[#b8ffe0] sm:text-2xl">
            {showHub
              ? "Scegli una sezione dallo store: ranks, key, key VIP, collezioni, amuleti e altro."
              : sectionMeta?.blurb}
          </p>
          <div className="mt-7 w-full max-w-3xl">
            <McStoreNav active={section} onSelect={selectSection} />
          </div>

          {showHub ? (
            <ul className="mt-12 grid w-full max-w-4xl gap-4 sm:grid-cols-2">
              {MC_STORE_SECTIONS.map((s) => (
                <li key={s.id}>
                  <button
                    type="button"
                    onClick={() => selectSection(s.id)}
                    className="mc-label flex h-full w-full flex-col items-start gap-2 border-4 border-[#1a1a1a] bg-black/40 px-5 py-6 text-left text-[0.68rem] text-[var(--mc-gold)] shadow-[4px_4px_0_rgba(0,0,0,0.5)] transition hover:brightness-110 active:scale-[0.99]"
                  >
                    <span className="text-[#c8e8ff]">{s.label}</span>
                    <span className="mc-ui text-lg font-normal normal-case tracking-normal text-[#9fd4ff]">
                      {SECTION_COPY[s.id].blurb}
                    </span>
                    <span className="mt-auto inline-flex items-center gap-1.5 pt-3 text-[var(--mc-emerald)]">
                      Apri
                      <ArrowRight className="size-4" aria-hidden />
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </section>

      {/* PACKAGES */}
      {showPacchetti ? (
      <section id="pacchetti" className="scroll-mt-24 px-4 pb-20 sm:px-6 sm:pb-28">
        <div className="mx-auto max-w-6xl">
          <div className="grid gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
            {MC_RANKS.map((r) => (
              <RankPillar
                key={r.id}
                rank={r}
                active={active === r.id}
                onSelect={() => setActive(r.id)}
                reduce={reduce}
              />
            ))}
          </div>

          <AnimatePresence mode="wait">
            <motion.div
              key={rank.id}
              initial={reduce ? false : { y: 14 }}
              animate={{ y: 0 }}
              exit={reduce ? undefined : { y: -8 }}
              transition={{ duration: 0.35, ease }}
              className="mt-5 overflow-hidden border-4 border-[#1a1a1a]"
              style={{
                background: stoneBg,
                boxShadow: `0 24px 60px -28px ${rank.glow}, inset 3px 3px 0 rgba(255,255,255,0.08), inset -3px -3px 0 rgba(0,0,0,0.5)`,
              }}
            >
              <div
                className="flex flex-col gap-5 border-b-4 border-[#1a1a1a] px-5 py-6 sm:flex-row sm:items-center sm:justify-between sm:px-8"
                style={{
                  background: `linear-gradient(135deg, ${rank.glow}, transparent 60%), rgba(0,0,0,0.25)`,
                }}
              >
                <div className="flex min-w-0 flex-col items-start gap-3">
                  {rank.badge ? (
                    <img
                      src={rank.badge}
                      alt={rank.name}
                      width={rank.badgeW || 200}
                      height={rank.badgeH || 48}
                      className="h-auto max-h-20 w-auto max-w-[min(100%,28rem)] object-contain object-left sm:max-h-24"
                      style={{ imageRendering: "pixelated" }}
                      decoding="async"
                      draggable={false}
                    />
                  ) : (
                    <h3 className="mc-title text-[clamp(0.9rem,2.4vw,1.35rem)]" style={{ color: rank.accent }}>
                      {rank.name}
                    </h3>
                  )}
                  <p className="mc-ui text-lg text-[#c8e8ff]">{rank.blurb}</p>
                  {rank.includesNote ? (
                    <p
                      className="mc-ui mt-1 text-base leading-snug text-[var(--mc-gold)] sm:text-lg"
                      style={{ textShadow: "1px 1px 0 #000" }}
                    >
                      {rank.includesNote}
                    </p>
                  ) : null}
                </div>
                <div className="flex flex-wrap items-center gap-3 sm:justify-end">
                  <p className="mc-price text-sm tabular-nums sm:text-base">{rank.price}</p>
                  <McStoreBuyCta
                    packId={rank.id}
                    label={rank.name}
                    amountEuro={rank.priceNum}
                    kind="mc_pack"
                    className="mc-label group inline-flex items-center gap-2 border-4 border-[#1a1a1a] px-5 py-2.5 text-[0.68rem] text-[#0a0810] shadow-[inset_2px_2px_0_rgba(255,255,255,0.25),inset_-2px_-2px_0_rgba(0,0,0,0.25)] transition hover:brightness-110"
                    style={{ background: rank.accent }}
                  >
                    Prendi {rank.name}
                    <ArrowRight className="size-3.5 shrink-0 transition group-hover:translate-x-0.5" aria-hidden />
                  </McStoreBuyCta>
                </div>
              </div>

              <div className="grid gap-8 px-5 py-7 sm:px-8 lg:grid-cols-3">
                <PerkList
                  title="Bonus iniziale"
                  items={rank.initial}
                  accent={rank.accent}
                  onOpenTags={(tags) => setTagModal({ tags, index: 0 })}
                  onOpenArmor={(title, pieces) => setArmorModal({ title, pieces, selected: 0 })}
                  onOpenGallery={(title, items) => setGalleryModal({ title, items, index: 0 })}
                />
                <PerkList
                  title={`Kit ogni ${rank.kitDays} giorni`}
                  items={rank.kit}
                  accent={rank.accent}
                  onOpenTags={(tags) => setTagModal({ tags, index: 0 })}
                  onOpenArmor={(title, pieces) => setArmorModal({ title, pieces, selected: 0 })}
                  onOpenGallery={(title, items) => setGalleryModal({ title, items, index: 0 })}
                />
                <PerkList
                  title="Vantaggi Discord"
                  items={rank.discord}
                  accent={rank.accent}
                  discordRole={rank.discordRole}
                  onOpenTags={(tags) => setTagModal({ tags, index: 0 })}
                  onOpenArmor={(title, pieces) => setArmorModal({ title, pieces, selected: 0 })}
                  onOpenGallery={(title, items) => setGalleryModal({ title, items, index: 0 })}
                />
              </div>
            </motion.div>
          </AnimatePresence>
        </div>
      </section>
      ) : null}

      {/* UPGRADE */}
      {showUpgrade ? (
        <section id="upgrade" className="scroll-mt-24 px-4 pb-20 sm:px-6 sm:pb-28">
          <div className="mx-auto max-w-7xl">
            <UpgradeBoard
              onSelect={(id) => {
                setActive(id);
                selectSection("pacchetti");
              }}
            />
          </div>
        </section>
      ) : null}

      {/* PASS */}
      {showPass ? (
        <section id="pass" className="scroll-mt-24 px-4 pb-20 sm:px-6 sm:pb-28">
          <div className="mx-auto max-w-6xl">
            <div
              className="relative overflow-hidden border-4 border-[#1a1a1a] px-6 py-10 sm:px-10 sm:py-12"
              style={{
                background: stoneBg,
                boxShadow: "inset 3px 3px 0 rgba(255,255,255,0.08), inset -3px -3px 0 rgba(0,0,0,0.5)",
              }}
            >
              <div
                className="pointer-events-none absolute -right-10 -top-10 size-48 opacity-60"
                style={{ background: "radial-gradient(circle, rgba(85,255,255,0.55), transparent 70%)" }}
                aria-hidden
              />
              <div
                className="pointer-events-none absolute -bottom-8 -left-8 size-40 opacity-40"
                style={{ background: "radial-gradient(circle, rgba(255,216,61,0.5), transparent 70%)" }}
                aria-hidden
              />
              <div className="relative flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
                <div className="flex max-w-xl items-start gap-4">
                  <ItemIcon icon="book" alt="" />
                  <div>
                    <h2 className="mc-title text-[clamp(0.8rem,2vw,1.15rem)] text-[var(--mc-diamond)]">
                      {MC_BATTLEPASS.name}
                    </h2>
                    <p className="mc-ui mt-3 text-xl text-[#b8ffe0]">{MC_BATTLEPASS.blurb}</p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-4">
                  <p className="mc-price text-base tabular-nums sm:text-lg">{MC_BATTLEPASS.price}</p>
                  <McStoreBuyCta
                    packId={MC_BATTLEPASS.id}
                    label={MC_BATTLEPASS.name}
                    amountEuro={MC_BATTLEPASS.priceNum}
                    kind="mc_pack"
                    className="mc-label mc-btn-gold group inline-flex items-center gap-2 border-4 border-[#1a1a1a] px-6 py-3 text-[0.7rem] shadow-[inset_2px_2px_0_rgba(255,255,255,0.25),inset_-2px_-2px_0_rgba(0,0,0,0.25)] transition hover:brightness-110"
                  >
                    Sblocca Premium
                    <ArrowRight className="size-4 shrink-0 transition group-hover:translate-x-0.5" aria-hidden />
                  </McStoreBuyCta>
                </div>
              </div>
            </div>
          </div>
        </section>
      ) : null}

      {tagModal ? (
        <ChatTagModal
          tags={tagModal.tags}
          index={tagModal.index}
          onIndex={(i) => setTagModal((cur) => (cur ? { ...cur, index: i } : cur))}
          onClose={() => setTagModal(null)}
          reduce={reduce}
        />
      ) : null}

      {armorModal ? (
        <ArmorSetModal
          title={armorModal.title}
          pieces={armorModal.pieces}
          selected={armorModal.selected}
          onSelect={(i) => setArmorModal((cur) => (cur ? { ...cur, selected: i } : cur))}
          onClose={() => setArmorModal(null)}
          reduce={reduce}
        />
      ) : null}

      {galleryModal ? (
        <StackGalleryModal
          title={galleryModal.title}
          items={galleryModal.items}
          index={galleryModal.index}
          onIndex={(i) => setGalleryModal((cur) => (cur ? { ...cur, index: i } : cur))}
          onClose={() => setGalleryModal(null)}
          reduce={reduce}
        />
      ) : null}

      {/* KEY */}
      {showKey ? (
      <section id="key" className="scroll-mt-24 px-4 pb-20 sm:px-6 sm:pb-28">
        <div className="mx-auto max-w-6xl">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {MC_KEY_PACKS.map((pack) => (
              <PackCard key={pack.id} pack={pack} reduce={reduce} />
            ))}
          </div>
        </div>
      </section>
      ) : null}

      {/* KEY VIP */}
      {showKeyVip ? (
        <section id="keyvip" className="scroll-mt-24 px-4 pb-20 sm:px-6 sm:pb-28">
          <div className="mx-auto max-w-6xl space-y-8">
            <div className="grid gap-4 sm:grid-cols-3">
              {MC_KEY_VIP_PACKS.map((pack) => (
                <PackCard key={pack.id} pack={pack} reduce={reduce} />
              ))}
            </div>
            <div
              className="overflow-hidden border-4 border-[#1a1a1a]"
              style={{
                background: stoneBg,
                boxShadow: "inset 3px 3px 0 rgba(255,255,255,0.08), inset -3px -3px 0 rgba(0,0,0,0.5)",
              }}
            >
              <div className="border-b-4 border-[#1a1a1a] bg-black/35 px-5 py-4 sm:px-6">
                <p className="mc-label text-[0.55rem] text-[var(--mc-gold)]">Drop ufficiali</p>
                <p className="mc-ui mt-2 text-lg text-[#b8d4ff]">{MC_KEY_VIP_NOTE}</p>
              </div>
              <ul className="divide-y-2 divide-[#1a1a1a]">
                {MC_KEY_VIP_DROPS.map((d) => (
                  <li key={d.id} className="flex items-center gap-3 px-5 py-3 sm:px-6">
                    <ItemSlot stack={{ icon: d.icon, label: d.label }} size="sm" />
                    <span className="mc-ui min-w-0 flex-1 text-lg text-[#e8f0ff]">
                      {d.label}
                      {d.note ? <span className="text-[#9fd4ff]"> · {d.note}</span> : null}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>
      ) : null}

      {/* SPAWNER */}
      {showSpawner ? (
      <section id="spawner" className="scroll-mt-24 px-4 pb-20 sm:px-6 sm:pb-28">
        <div className="mx-auto max-w-6xl">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {MC_SPAWNER_PACKS.map((pack) => (
              <PackCard key={pack.id} pack={pack} reduce={reduce} />
            ))}
          </div>
        </div>
      </section>
      ) : null}

      {/* COLLEZIONI */}
      {showCollezioni ? (
        <section id="collezioni" className="scroll-mt-24 px-4 pb-20 sm:px-6 sm:pb-28">
          <div className="mx-auto max-w-7xl">
            <div className="grid gap-5 lg:grid-cols-3">
              {MC_COLLECTIONS.map((collection) => (
                <CollectionCard
                  key={collection.id}
                  collection={collection}
                  reduce={reduce}
                  onOpenArmor={(title, pieces) => setArmorModal({ title, pieces, selected: 0 })}
                />
              ))}
            </div>
          </div>
        </section>
      ) : null}

      {/* AMULETI */}
      {showAmuleti ? (
        <section id="amuleti" className="scroll-mt-24 px-4 pb-20 sm:px-6 sm:pb-28">
          <div className="mx-auto max-w-6xl space-y-8">
            <div className="mx-auto max-w-xl">
              <PackCard pack={MC_AMULET_PACK} reduce={reduce} />
            </div>
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {MC_AMULETS.map((a) => (
                <li
                  key={a.id}
                  className="flex gap-3 border-4 border-[#1a1a1a] px-4 py-4"
                  style={{
                    background: stoneBg,
                    boxShadow:
                      "inset 3px 3px 0 rgba(255,255,255,0.08), inset -3px -3px 0 rgba(0,0,0,0.5)",
                  }}
                >
                  <ItemSlot stack={{ icon: a.icon, label: a.name, qty: 1 }} size="md" />
                  <div className="min-w-0">
                    <p className="mc-title text-[0.55rem] text-[var(--mc-emerald)] sm:text-[0.6rem]">{a.name}</p>
                    <p className="mc-ui mt-1.5 text-lg leading-snug text-[#b8d4ff]">{a.effect}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </section>
      ) : null}

      {/* GIFTCARD */}
      {showGift ? (
      <section id="giftcard" className="scroll-mt-24 px-4 pb-20 sm:px-6 sm:pb-28">
        <div className="mx-auto max-w-6xl">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {MC_GIFTCARDS.map((pack) => (
              <PackCard key={pack.id} pack={pack} reduce={reduce} />
            ))}
          </div>
          <MyMcGiftcards />
        </div>
      </section>
      ) : null}

      {!showHub ? (
      <section className="px-4 pb-28 sm:px-6">
        <div className="mx-auto max-w-3xl text-center">
          <h2 className="mc-title text-[clamp(0.8rem,2.2vw,1.2rem)] text-[var(--mc-gold)]">
            Pronto a salire di livello?
          </h2>
          <p className="mc-ui mt-3 text-xl text-[#b8d4ff]">
            Acquisto sul sito con PayPal o giftcard: lo staff consegna rank e pack in-game. Serve una mano? Scrivici su Discord.
          </p>
          <BuyLink
            label="Vai su Discord"
            className="mc-label mc-btn-grass group mt-8 inline-flex items-center gap-2 border-4 border-[#1a1a1a] px-7 py-3.5 text-[0.72rem] shadow-[inset_2px_2px_0_rgba(255,255,255,0.25),inset_-2px_-2px_0_rgba(0,0,0,0.25)] transition hover:brightness-110"
          />
        </div>
      </section>
      ) : null}
    </div>
  );
}

"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { motion } from "motion/react";
import { DonateBoard } from "@/components/donate/DonateBoard";
import { PageHero } from "@/components/PageHero";
import { useAuth } from "@/lib/auth";
import { markNavigation } from "@/lib/device-fx";
import { MINECRAFT_ORIGIN } from "@/lib/mc-site";
import { page } from "@/lib/site";
import { loadStaffAccess } from "@/lib/staff";
import { ShoppingBag } from "lucide-react";

const CUBE_COLORS = [
  "#7a5a3a",
  "#8b6914",
  "#5a8f3a",
  "#6b6b6b",
  "#8f8f8f",
  "#3d6e3d",
  "#a07848",
  "#4a4a4a",
  "#c6a15b",
  "#2f5d2f",
  "#5c4030",
  "#86b049",
];

type Shard = {
  id: number;
  col: number;
  row: number;
  color: string;
  rot: number;
  dx: number;
  dy: number;
  delay: number;
};

function buildShards(cols: number, rows: number): Shard[] {
  const out: Shard[] = [];
  let id = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const outwardX = (c - (cols - 1) / 2) / cols;
      const outwardY = (r - (rows - 1) / 2) / rows;
      out.push({
        id: id++,
        col: c,
        row: r,
        color: CUBE_COLORS[(c * 3 + r * 5 + (c + r) % 3) % CUBE_COLORS.length],
        rot: (Math.random() - 0.5) * 540,
        dx: outwardX * (220 + Math.random() * 380) + (Math.random() - 0.5) * 80,
        dy: outwardY * (160 + Math.random() * 280) + 120 + Math.random() * 260,
        delay: 0.12 + Math.random() * 0.28 + (r + c) * 0.008,
      });
    }
  }
  return out;
}

/** Griglia full-screen che resta un attimo, poi i cubetti esplodono. */
export function McBreakOverlay({ onDone }: { onDone: () => void }) {
  const cols = 14;
  const rows = 10;
  const shards = useMemo(() => buildShards(cols, rows), []);
  const doneRef = useRef(onDone);
  doneRef.current = onDone;
  const [phase, setPhase] = useState<"hold" | "break">("hold");

  useEffect(() => {
    const hold = window.setTimeout(() => setPhase("break"), 280);
    const done = window.setTimeout(() => doneRef.current(), 1450);
    return () => {
      window.clearTimeout(hold);
      window.clearTimeout(done);
    };
  }, []);

  const cellW = `${100 / cols}%`;
  const cellH = `${100 / rows}%`;

  return (
    <div className="fixed inset-0 z-[200] overflow-hidden" aria-hidden>
      <motion.div
        className="absolute inset-0 bg-[#0a0a0a]"
        initial={{ opacity: 0 }}
        animate={{ opacity: phase === "hold" ? 1 : 0.15 }}
        transition={{ duration: phase === "hold" ? 0.08 : 0.45 }}
      />
      {shards.map((s) => (
        <motion.span
          key={s.id}
          className="absolute box-border border border-black/50 shadow-[inset_2px_2px_0_rgba(255,255,255,0.22),inset_-2px_-2px_0_rgba(0,0,0,0.4)]"
          style={{
            left: `${(s.col / cols) * 100}%`,
            top: `${(s.row / rows) * 100}%`,
            width: cellW,
            height: cellH,
            background: s.color,
            imageRendering: "pixelated",
          }}
          initial={{ opacity: 1, scale: 1, x: 0, y: 0, rotate: 0 }}
          animate={
            phase === "hold"
              ? { opacity: 1, scale: 1, x: 0, y: 0, rotate: 0 }
              : {
                  opacity: 0,
                  scale: 0.2,
                  x: s.dx,
                  y: s.dy,
                  rotate: s.rot,
                }
          }
          transition={
            phase === "hold"
              ? { duration: 0 }
              : { duration: 0.95, delay: s.delay, ease: [0.2, 0.7, 0.25, 1] }
          }
        />
      ))}
    </div>
  );
}

export function JukeboxButton({
  onClick,
  label,
}: {
  onClick: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="fixed bottom-2 left-2 z-[70] size-28 touch-manipulation transition hover:scale-105 hover:brightness-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-caramel sm:bottom-3 sm:left-3 sm:size-32 md:size-36"
      aria-label={label}
      title={label}
    >
      <img
        src="/images/jukebox.png"
        alt=""
        width={144}
        height={144}
        className="size-full object-contain drop-shadow-[0_8px_18px_rgba(0,0,0,0.55)]"
        style={{ imageRendering: "pixelated" }}
        draggable={false}
        decoding="async"
      />
    </button>
  );
}

/** Jukebox easter egg: high staff → break MC → minecraft.vinili.xyz/store/. */
export function DonateMcPortal() {
  const { ready, token } = useAuth();
  const [canSee, setCanSee] = useState(false);
  const [breaking, setBreaking] = useState(false);

  useEffect(() => {
    if (!ready) return;
    let alive = true;
    void (async () => {
      if (!token) {
        if (alive) setCanSee(false);
        return;
      }
      const r = await loadStaffAccess(token);
      if (!alive) return;
      /* Stesso gate dello store: high staff (canManage è alias lato API). */
      setCanSee(Boolean(r.ok && (r.data.isHighStaff || r.data.canManage)));
    })();
    return () => {
      alive = false;
    };
  }, [ready, token]);

  const goStore = () => {
    if (!canSee || breaking) return;
    setBreaking(true);
  };

  return (
    <>
      {canSee ? <JukeboxButton onClick={goStore} label="Apri store Minecraft" /> : null}
      <PageHero
        icon={<ShoppingBag />}
        kicker="Negozio"
        title="Supporta"
        accent="il server"
        text="Le donazioni coprono quello che serve per tenere in piedi il server: i bot, il sito, i premi degli eventi. Anche pochi euro fanno la loro parte, e finiscono tutti lì."
      />
      <DonateBoard />
      {breaking ? (
        <McBreakOverlay
          onDone={() => {
            markNavigation();
            try {
              sessionStorage.setItem("vc-pwa-inapp-nav", String(Date.now()));
            } catch {
              /* ignore */
            }
            location.assign(`${MINECRAFT_ORIGIN}${page("/store/")}`);
          }}
        />
      ) : null}
    </>
  );
}

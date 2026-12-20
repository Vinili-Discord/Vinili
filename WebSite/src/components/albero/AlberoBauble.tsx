"use client";

import { forwardRef } from "react";
import { cn } from "@/lib/cn";
import type { AlberoOrnament } from "@/lib/albero";
import { AlberoBaubleVisual } from "@/components/albero/AlberoBaubleVisual";

type Props = {
  ornament: AlberoOrnament;
  size?: number;
  selected?: boolean;
  dragging?: boolean;
  dimmed?: boolean;
  showNick?: boolean;
  xPct?: number;
  yPct?: number;
  onPointerDown?: (e: React.PointerEvent<HTMLButtonElement>) => void;
  onClick?: () => void;
  className?: string;
  style?: React.CSSProperties;
};

export const AlberoBauble = forwardRef<HTMLButtonElement, Props>(function AlberoBauble(
  {
    ornament,
    size = 36,
    selected,
    dragging,
    dimmed,
    showNick = true,
    xPct,
    yPct,
    onPointerDown,
    onClick,
    className,
    style,
  },
  ref,
) {
  const anonymous = Boolean(ornament.anonymous) || ornament.displayName === "Anonimo";
  const nick = anonymous
    ? "Anonimo"
    : ornament.displayName.length > 10
      ? `${ornament.displayName.slice(0, 9).trimEnd()}…`
      : ornament.displayName;

  return (
    <button
      ref={ref}
      type="button"
      aria-label={`${anonymous ? "Anonimo" : ornament.displayName}: ${ornament.message}`}
      onPointerDown={onPointerDown}
      onClick={onClick}
      className={cn(
        "absolute overflow-visible touch-none select-none outline-none will-change-transform",
        "focus-visible:ring-2 focus-visible:ring-caramel/80 focus-visible:ring-offset-2 focus-visible:ring-offset-transparent",
        dragging ? "z-40 cursor-grabbing" : ornament.mine ? "z-20 cursor-grab" : "z-10 cursor-pointer",
        dimmed && "opacity-35",
        selected && "z-30",
        className,
      )}
      style={{
        width: size,
        height: size,
        left: xPct != null ? `${xPct * 100}%` : undefined,
        top: yPct != null ? `${yPct * 100}%` : undefined,
        ["--alb-size" as string]: `${size}px`,
        ...style,
        transform: `${style?.position === "relative" ? "" : "translate(-50%, -50%) "}rotate(${ornament.design?.baubleRotate || 0}deg) scale(${ornament.design?.baubleScale || 1})`,
      }}
    >
      <AlberoBaubleVisual
        color={ornament.color}
        design={ornament.design}
        displayName={ornament.displayName}
        avatarUrl={ornament.avatarUrl}
        anonymous={anonymous}
        selected={selected || dragging}
      />

      {showNick ? (
        <span
          className="pointer-events-none absolute left-1/2 top-[108%] max-w-[5.5rem] -translate-x-1/2 truncate rounded-full bg-espresso/70 px-1.5 py-px text-center text-[0.55rem] font-semibold leading-tight text-crema/90"
          title={ornament.displayName}
        >
          {nick}
        </span>
      ) : null}
    </button>
  );
});

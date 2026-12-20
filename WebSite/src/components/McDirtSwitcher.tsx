"use client";

import { useEffect, useState } from "react";
import { markNavigation } from "@/lib/device-fx";
import { useAuth } from "@/lib/auth";
import { useSitePathname } from "@/lib/locale-path";
import {
  MC_SERVER_IP,
  discordSiteOrigin,
  isMcExperience,
  mcHomeHref,
  mcSiteOrigin,
} from "@/lib/mc-site";
import { subscribeMcPageActive } from "@/lib/mc-page-active";
import { pressStart2p, silkscreen, vt323 } from "@/lib/fonts";
import { loadStaffAccess } from "@/lib/staff";
import { cn } from "@/lib/cn";

type Props = {
  /** Su sito Discord → apre landing MC (/play/); su sito MC → torna a www. */
  className?: string;
};

/**
 * Switcher ufficiale Discord ↔ sito Minecraft.
 * Su www (home Discord): blocco erba → MC.
 * Su esperienza MC (host o /play|/store|…): disco Vinili → sito Discord.
 * Solo high staff (per ora).
 */
export function McDirtSwitcher({ className }: Props) {
  const { ready, token } = useAuth();
  const pathname = useSitePathname() || "/";
  const [onMc, setOnMc] = useState(() =>
    typeof window !== "undefined" &&
    isMcExperience(window.location.hostname, window.location.pathname),
  );
  const [allowed, setAllowed] = useState(false);

  useEffect(() => {
    const sync = () =>
      setOnMc(isMcExperience(window.location.hostname, window.location.pathname));
    sync();
    return subscribeMcPageActive(sync);
  }, [pathname]);

  useEffect(() => {
    if (!ready) return;
    let alive = true;
    void (async () => {
      if (!token) {
        if (alive) setAllowed(false);
        return;
      }
      const r = await loadStaffAccess(token);
      if (!alive) return;
      setAllowed(Boolean(r.ok && r.data.isHighStaff));
    })();
    return () => {
      alive = false;
    };
  }, [ready, token]);

  if (!allowed) return null;

  const go = () => {
    markNavigation();
    try {
      sessionStorage.setItem("vc-pwa-inapp-nav", String(Date.now()));
    } catch {
      /* ignore */
    }
    if (onMc) {
      location.assign(`${discordSiteOrigin()}/`);
      return;
    }
    location.assign(`${mcSiteOrigin()}${mcHomeHref()}`);
  };

  const label = onMc ? "Torna al sito Discord" : `Sito Minecraft · ${MC_SERVER_IP}`;

  return (
    <button
      type="button"
      onClick={go}
      title={label}
      aria-label={label}
      className={cn(
        "group relative inline-flex size-10 shrink-0 items-center justify-center rounded-full transition active:scale-[0.96]",
        onMc
          ? "bg-transparent hover:bg-white/10"
          : cn(
              "mc-store bg-crema/8 ring-1 ring-crema/15 hover:bg-crema/15",
              pressStart2p.variable,
              vt323.variable,
              silkscreen.variable,
            ),
        className,
      )}
    >
      {onMc ? (
        <img
          src="/logo-disco-80.webp"
          alt=""
          width={28}
          height={28}
          className="size-7 object-contain drop-shadow-[0_0_8px_rgba(226,85,255,0.35)]"
          draggable={false}
          decoding="async"
        />
      ) : (
        <img
          src="/images/mc-grass-block.png?v=3"
          alt=""
          width={28}
          height={28}
          className="size-7 object-contain"
          style={{ imageRendering: "pixelated" }}
          draggable={false}
          decoding="async"
        />
      )}
    </button>
  );
}

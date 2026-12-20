"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { Heart } from "lucide-react";
import { McHighStaffGate } from "@/components/McHighStaffGate";
import { JukeboxButton, McBreakOverlay } from "@/components/donate/DonateMcPortal";
import { PageHero } from "@/components/PageHero";
import { McVoteBoard } from "@/components/vota/McVoteBoard";
import { useAuth } from "@/lib/auth";
import { isMcSiteHost, MINECRAFT_ORIGIN } from "@/lib/mc-site";
import { markNavigation } from "@/lib/device-fx";
import { loadStaffAccess } from "@/lib/staff";
import { page } from "@/lib/site";

const VoteBoard = dynamic(() => import("@/components/vote/VoteBoard").then((m) => m.VoteBoard), {
  loading: () => null,
});

/**
 * Su host MC: board voto liste Minecraft (gate high staff).
 * Su www: voto Discord (Discadia/Top.gg) + jukebox → minecraft.vinili.xyz/vota/.
 */
export function VotaMcPortal() {
  const { ready, token } = useAuth();
  const [canSee, setCanSee] = useState(false);
  const [mcHost, setMcHost] = useState(
    () => typeof window !== "undefined" && isMcSiteHost(window.location.hostname),
  );
  const [breaking, setBreaking] = useState(false);

  useEffect(() => {
    setMcHost(isMcSiteHost(location.hostname));
  }, []);

  useEffect(() => {
    if (!ready || mcHost) return;
    let alive = true;
    void (async () => {
      if (!token) {
        if (alive) setCanSee(false);
        return;
      }
      const r = await loadStaffAccess(token);
      if (!alive) return;
      setCanSee(Boolean(r.ok && r.data.isHighStaff));
    })();
    return () => {
      alive = false;
    };
  }, [ready, token, mcHost]);

  const goMcSite = () => {
    if (!canSee || breaking) return;
    setBreaking(true);
  };

  if (mcHost) {
    return (
      <McHighStaffGate
        deniedText="Il voto Minecraft è in preview per l’high staff."
        loginText="Accedi con Discord per aprire il voto Minecraft."
      >
        <McVoteBoard />
      </McHighStaffGate>
    );
  }

  return (
    <>
      {canSee ? <JukeboxButton onClick={goMcSite} label="Apri voto Minecraft" /> : null}
      <PageHero
        icon={<Heart />}
        kicker="Sostienici"
        title="Vota il"
        accent="server"
        text="Su Discadia si vota una volta ogni 24 ore, su Top.gg ogni 12. Ogni voto fa salire il server nelle liste dove lo trovano i nuovi membri, e a te porta un po' di EXP."
      />
      <VoteBoard initial={null} />
      {breaking ? (
        <McBreakOverlay
          onDone={() => {
            markNavigation();
            try {
              sessionStorage.setItem("vc-pwa-inapp-nav", String(Date.now()));
            } catch {
              /* ignore */
            }
            location.assign(`${MINECRAFT_ORIGIN}${page("/vota/")}`);
          }}
        />
      ) : null}
    </>
  );
}

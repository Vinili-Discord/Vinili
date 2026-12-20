"use client";

import { useEffect, useState } from "react";
import { Scale } from "lucide-react";
import { AppelliBoard } from "@/components/appelli/AppelliBoard";
import { McAppelliBoard } from "@/components/appelli/McAppelliBoard";
import { McHighStaffGate } from "@/components/McHighStaffGate";
import { JukeboxButton, McBreakOverlay } from "@/components/donate/DonateMcPortal";
import { PageHero } from "@/components/PageHero";
import { useAuth } from "@/lib/auth";
import { isMcSiteHost, MINECRAFT_ORIGIN } from "@/lib/mc-site";
import { markNavigation } from "@/lib/device-fx";
import { loadStaffAccess } from "@/lib/staff";
import { page } from "@/lib/site";

/** Su host MC: appelli MC gated. Su www: appelli Discord + jukebox → minecraft.vinili.xyz/appelli/. */
export function AppelliMcPortal() {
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
        deniedText="Gli appelli Minecraft sono in preview per l’high staff."
        loginText="Accedi con Discord per aprire gli appelli Minecraft."
      >
        <McAppelliBoard />
      </McHighStaffGate>
    );
  }

  return (
    <>
      {canSee ? <JukeboxButton onClick={goMcSite} label="Apri appelli Minecraft" /> : null}
      <PageHero
        icon={<Scale />}
        kicker="Richieste allo staff"
        title="Una seconda"
        accent="possibilità"
        text="Se sei stato bannato o silenziato e pensi di meritare un'altra possibilità, racconta cosa è successo. Lo staff legge ogni richiesta e decide caso per caso."
      />
      <AppelliBoard />
      {breaking ? (
        <McBreakOverlay
          onDone={() => {
            markNavigation();
            try {
              sessionStorage.setItem("vc-pwa-inapp-nav", String(Date.now()));
            } catch {
              /* ignore */
            }
            location.assign(`${MINECRAFT_ORIGIN}${page("/appelli/")}`);
          }}
        />
      ) : null}
    </>
  );
}

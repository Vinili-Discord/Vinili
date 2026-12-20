"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { Orbit } from "lucide-react";
import { McHighStaffGate } from "@/components/McHighStaffGate";
import { JukeboxButton, McBreakOverlay } from "@/components/donate/DonateMcPortal";
import { PageHero } from "@/components/PageHero";
import { BoardSkeleton } from "@/components/ui/EmptyState";
import { useAuth } from "@/lib/auth";
import { isMcSiteHost, MINECRAFT_ORIGIN } from "@/lib/mc-site";
import { markNavigation } from "@/lib/device-fx";
import { loadStaffAccess } from "@/lib/staff";
import { page } from "@/lib/site";

const CandidatureBoard = dynamic(
  () => import("@/components/candidature/CandidatureBoard").then((m) => m.CandidatureBoard),
  { loading: () => <BoardSkeleton className="mx-auto max-w-5xl px-6" /> },
);

const McCandidatureBoard = dynamic(
  () => import("@/components/candidature/McCandidatureBoard").then((m) => m.McCandidatureBoard),
  { loading: () => <BoardSkeleton className="mx-auto max-w-2xl px-6" /> },
);

/** Su host MC: board MC + gate. Su www: candidature Discord + jukebox → minecraft.vinili.xyz (navbar MC). */
export function CandidatureMcPortal() {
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
        deniedText="Le candidature Minecraft sono in preview per l’high staff."
        loginText="Accedi con Discord per aprire le candidature Minecraft."
      >
        <McCandidatureBoard />
      </McHighStaffGate>
    );
  }

  return (
    <>
      {canSee ? <JukeboxButton onClick={goMcSite} label="Apri candidature Minecraft" /> : null}
      <PageHero
        compact
        icon={<Orbit />}
        kicker="Candidature"
        title="Candidatura"
        accent="staff"
        text="Scegli il ruolo che ti somiglia e compila il modulo: lo staff legge ogni domanda."
      />
      <CandidatureBoard scope="discord" />
      {breaking ? (
        <McBreakOverlay
          onDone={() => {
            markNavigation();
            try {
              sessionStorage.setItem("vc-pwa-inapp-nav", String(Date.now()));
            } catch {
              /* ignore */
            }
            location.assign(`${MINECRAFT_ORIGIN}${page("/candidature/")}`);
          }}
        />
      ) : null}
    </>
  );
}

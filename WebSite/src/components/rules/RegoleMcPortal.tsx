"use client";

import { useEffect, useState } from "react";
import { ScrollText } from "lucide-react";
import { McHighStaffGate } from "@/components/McHighStaffGate";
import { JukeboxButton, McBreakOverlay } from "@/components/donate/DonateMcPortal";
import { PageHero } from "@/components/PageHero";
import { RulesBrowser } from "@/components/rules/RulesBrowser";
import { McRulesBoard } from "@/components/rules/McRulesBoard";
import { SmartLink } from "@/components/SmartLink";
import { useAuth } from "@/lib/auth";
import { isMcSiteHost, REGOLAMENTO_ORIGIN } from "@/lib/mc-site";
import { markNavigation } from "@/lib/device-fx";
import type { RulesData } from "@/lib/rules";
import { loadStaffAccess } from "@/lib/staff";
import { page } from "@/lib/site";

type Props = { initial: RulesData };

/**
 * Su host MC: regolamento Survival RPG (gate high staff, come le altre board MC).
 * Su www: regolamento Discord + jukebox → regolamento.vinili.xyz.
 */
export function RegoleMcPortal({ initial }: Props) {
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
        deniedText="Le regole Minecraft sono in preview per l’high staff."
        loginText="Accedi con Discord per aprire le regole Minecraft."
      >
        <McRulesBoard />
      </McHighStaffGate>
    );
  }

  return (
    <>
      {canSee ? <JukeboxButton onClick={goMcSite} label="Apri regole Minecraft" /> : null}
      <PageHero
        icon={<ScrollText />}
        kicker="Community"
        title="Il"
        accent="regolamento"
        text="Poche regole, scritte chiare. Sotto trovi il testo completo. In dubbio: chat o ticket."
      />
      <section className="mx-auto max-w-4xl px-6 pb-10">
        <p className="text-lg leading-relaxed text-crema/70">
          Rispetta le persone e l’atmosfera del server. Spam, molestie, truffe, contenuti illegali e roba che rovina le
          vocali non passano. Le sanzioni dipendono da cosa è successo e da quanto capita spesso: non c’è una tabella
          fissa. Domande?{" "}
          <SmartLink
            href={page("/faq/")}
            className="font-medium text-caramel underline decoration-caramel/40 underline-offset-4 hover:text-ember"
          >
            FAQ
          </SmartLink>{" "}
          o{" "}
          <SmartLink
            href={page("/tickets/")}
            className="font-medium text-caramel underline decoration-caramel/40 underline-offset-4 hover:text-ember"
          >
            ticket
          </SmartLink>
          .
        </p>
      </section>
      <RulesBrowser initial={initial} />
      {breaking ? (
        <McBreakOverlay
          onDone={() => {
            markNavigation();
            try {
              sessionStorage.setItem("vc-pwa-inapp-nav", String(Date.now()));
            } catch {
              /* ignore */
            }
            location.assign(`${REGOLAMENTO_ORIGIN}/`);
          }}
        />
      ) : null}
    </>
  );
}

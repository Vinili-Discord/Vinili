"use client";

import { useEffect, useState, type ReactNode } from "react";
import { McAppelliBoard } from "@/components/appelli/McAppelliBoard";
import { McHighStaffGate } from "@/components/McHighStaffGate";
import { McLanding, McPlayTitle } from "@/components/McLanding";
import { McRulesBoard } from "@/components/rules/McRulesBoard";
import { McVoteBoard } from "@/components/vota/McVoteBoard";
import { isMcAppealHost, isMcRegolamentoHost, isMcSiteHost, isMcVoteHost, mcHomeHref } from "@/lib/mc-site";

type McHomeMode = "web" | "landing" | "appeal" | "vote" | "regole";

function modeForHost(host: string): McHomeMode {
  if (!isMcSiteHost(host)) return "web";
  if (isMcAppealHost(host)) return "appeal";
  if (isMcVoteHost(host)) return "vote";
  if (isMcRegolamentoHost(host)) return "regole";
  return "landing";
}

/**
 * Su host MC: se il client finisce su `/` (home Discord), mostra la landing
 * (appelli / voto / regolamento) e riallinea l’URL senza soft-nav rotta.
 */
export function McHostHomeSwitch({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<McHomeMode>(() => {
    if (typeof window === "undefined") return "web";
    return modeForHost(window.location.hostname);
  });

  useEffect(() => {
    const sync = () => {
      const host = location.hostname;
      setMode(modeForHost(host));
      if (!isMcSiteHost(host)) return;
      const path = location.pathname.replace(/\/+$/, "") || "/";
      if (path === "/" || path === "") {
        const dest = mcHomeHref();
        try {
          window.history.replaceState(window.history.state, "", `${dest}${location.search}${location.hash}`);
        } catch {
          /* ignore */
        }
      }
    };
    sync();
    window.addEventListener("pageshow", sync);
    window.addEventListener("popstate", sync);
    return () => {
      window.removeEventListener("pageshow", sync);
      window.removeEventListener("popstate", sync);
    };
  }, []);

  if (mode === "web") return <>{children}</>;

  if (mode === "appeal") {
    return (
      <McHighStaffGate
        deniedText="Gli appelli Minecraft sono in preview per l’high staff."
        loginText="Accedi con Discord per aprire gli appelli Minecraft."
      >
        <McAppelliBoard />
      </McHighStaffGate>
    );
  }

  if (mode === "vote") {
    return <McVoteBoard />;
  }

  if (mode === "regole") {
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
      <McPlayTitle />
      <McLanding />
    </>
  );
}

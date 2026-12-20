"use client";

import { useEffect, type ReactNode } from "react";
import { McHighStaffGate } from "@/components/McHighStaffGate";
import { setClientIndexable } from "@/lib/clientSeo";
import { isDesktopApp } from "@/lib/desktop-app";
import { useAuth } from "@/lib/auth";
import { SITE_ORIGIN, isMcStoreHost } from "@/lib/site";

/** Store Minecraft in anteprima: solo high staff (anche con “vedi come”). */
export function McStoreGate({ children }: { children: ReactNode }) {
  const { ready, token } = useAuth();

  useEffect(() => {
    /* App desktop: se manca sessione su store/shop, usa www/store (cookie/IPC). */
    if (!ready || token) return;
    if (isDesktopApp() && isMcStoreHost(location.hostname)) {
      location.replace(`${SITE_ORIGIN}/store/${location.search || ""}`);
    }
  }, [ready, token]);

  useEffect(() => {
    setClientIndexable(false);
  }, []);

  return (
    <McHighStaffGate
      deniedText="Lo store Minecraft è in preview per l’high staff."
      loginText="Accedi con Discord per aprire lo store Minecraft."
    >
      {children}
    </McHighStaffGate>
  );
}

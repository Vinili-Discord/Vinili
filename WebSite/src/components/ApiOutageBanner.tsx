"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { WifiOff } from "lucide-react";

const EVT = "vc:api-outage";

/** Banner quando le /webhooks/ falliscono (502/503/504 o rete). */
export function ApiOutageBanner() {
  const [down, setDown] = useState(false);
  const [offline, setOffline] = useState(false);
  const clearTimer = useRef(0);

  useEffect(() => {
    const setOutage = (next: boolean) => {
      window.clearTimeout(clearTimer.current);
      if (next) {
        setDown(true);
        return;
      }
      clearTimer.current = window.setTimeout(() => setDown(false), 400);
    };

    const on = (e: Event) => {
      const d = (e as CustomEvent<{ down?: boolean }>).detail;
      setOutage(!!d?.down);
    };
    window.addEventListener(EVT, on as EventListener);

    const syncNav = () => {
      const off = navigator.onLine === false;
      setOffline(off);
      setOutage(off);
    };
    window.addEventListener("offline", syncNav);
    window.addEventListener("online", () => {
      setOffline(false);
      setOutage(false);
    });
    if (navigator.onLine === false) {
      setOffline(true);
      setDown(true);
    }

    const orig = window.fetch.bind(window);
    window.fetch = async (...args) => {
      try {
        const res = await orig(...args);
        const url = String(typeof args[0] === "string" ? args[0] : (args[0] as Request)?.url || "");
        if (url.includes("/webhooks/")) {
          const bad = res.status === 502 || res.status === 503 || res.status === 504;
          window.dispatchEvent(new CustomEvent(EVT, { detail: { down: bad } }));
        }
        return res;
      } catch (err) {
        const url = String(typeof args[0] === "string" ? args[0] : (args[0] as Request)?.url || "");
        const aborted = (err as { name?: string })?.name === "AbortError";
        if (!aborted && url.includes("/webhooks/")) {
          window.dispatchEvent(new CustomEvent(EVT, { detail: { down: true } }));
        }
        throw err;
      }
    };

    return () => {
      window.clearTimeout(clearTimer.current);
      window.removeEventListener(EVT, on as EventListener);
      window.removeEventListener("offline", syncNav);
      window.removeEventListener("online", syncNav);
      window.fetch = orig;
    };
  }, []);

  return (
    <AnimatePresence>
      {down ? (
        <motion.div
          /* niente translateY: finiva quasi tutta fuori viewport → solo una striscia */
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="fixed inset-x-0 top-[calc(var(--vc-titlebar-h,0px)+var(--vc-view-as-h,0px))] z-[90] flex min-h-11 items-center justify-center gap-2 bg-ember px-4 py-3 text-sm font-semibold leading-snug text-ink shadow-[0_10px_28px_rgba(0,0,0,0.35)]"
          role="status"
        >
          <WifiOff className="size-4 shrink-0 text-ink" aria-hidden />
          <span>
            {offline
              ? "Sei offline. Riprovo quando torna la connessione…"
              : "Servizi temporaneamente non raggiungibili. Riprovo…"}
          </span>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}

"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Download, X } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { SmartLink } from "@/components/SmartLink";
import { page } from "@/lib/site";
import {
  ensurePwaInstallCapture,
  fromOldPwa,
  promptHeldBip,
  rememberedPwaInstalled,
  subscribeBip,
  type BIPEvent,
} from "@/lib/pwa-install";

const SS_KEY = "vc_old_pwa";
const LS_KEY = "vc_old_pwa_notice_v1";

/**
 * Un'app installata dal telefono resta legata all'indirizzo da cui è stata installata: non si può spostare
 * sul nuovo dominio. Chi arriva col rinvio dal vecchio dominio: avviso (una volta) di installare quella nuova.
 * Non usa più solo ?app=vinili-caffe-react1: quella stringa c'era anche sulla PWA nuova in transizione.
 */
export function OldPwaNotice() {
  const { token, ready } = useAuth();
  const [show, setShow] = useState(false);
  const [evt, setEvt] = useState<BIPEvent | null>(null);

  useEffect(() => {
    if (!ready) return;
    try {
      if (fromOldPwa()) sessionStorage.setItem(SS_KEY, "1");
      else sessionStorage.removeItem(SS_KEY);
      if (sessionStorage.getItem(SS_KEY) !== "1") return;
      /* PWA già riconosciuta sul dominio nuovo: niente avviso «reinstalla» */
      if (localStorage.getItem(LS_KEY) || rememberedPwaInstalled()) return;
    } catch {
      return;
    }
    ensurePwaInstallCapture(token);
    const unsub = subscribeBip(setEvt);
    const t = window.setTimeout(() => setShow(true), 2500);
    return () => {
      unsub();
      window.clearTimeout(t);
    };
  }, [ready, token]);

  const close = () => {
    try {
      localStorage.setItem(LS_KEY, String(Date.now()));
    } catch {
      /* ignore */
    }
    setShow(false);
  };

  return (
    <AnimatePresence>
      {show && (
        <motion.div
          initial={{ opacity: 0, y: 24, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 24 }}
          transition={{ type: "spring", stiffness: 320, damping: 28 }}
          role="dialog"
          aria-label="App da reinstallare"
          className="fixed inset-x-3 bottom-3 z-[61] mx-auto max-w-sm overflow-hidden rounded-3xl bg-roast/95 p-4 shadow-[0_20px_50px_-20px_rgba(0,0,0,0.9),0_0_40px_-12px_var(--color-caramel)] ring-1 ring-caramel/30 backdrop-blur-xl sm:bottom-5"
        >
          <div aria-hidden className="pointer-events-none absolute -right-10 -top-12 size-36 rounded-full bg-caramel/25 blur-3xl" />
          <button type="button" onClick={close} aria-label="Chiudi" className="absolute right-3 top-3 rounded-full p-1 text-crema/45 hover:bg-crema/8 hover:text-crema">
            <X className="size-4" />
          </button>
          <div className="relative flex items-start gap-3 pr-6">
            { }
            <img src="/pwa-icon-192.png?v=20261210vinili1" alt="" className="size-12 shrink-0 rounded-2xl ring-1 ring-caramel/30" />
            <div className="min-w-0">
              <p className="font-display text-xl font-semibold leading-tight">Ci siamo trasferiti</p>
              <p className="mt-1 text-sm leading-relaxed text-crema/70">
                Questa app è legata al vecchio indirizzo e non si può spostare. Installa quella nuova di <strong className="text-crema">Vinili</strong>, poi elimina questa dalla schermata Home.
              </p>
              <SmartLink
                href={page("/app/")}
                onClick={close}
                className="mt-1.5 inline-block text-xs font-semibold text-caramel underline-offset-2 hover:underline"
              >
                Come si installa
              </SmartLink>
            </div>
          </div>
          {evt ? (
            <div className="relative mt-3 flex gap-2">
              <button
                type="button"
                onClick={async () => {
                  await promptHeldBip(token);
                  close();
                }}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-full bg-gradient-to-r from-caramel to-ember px-4 py-2.5 text-sm font-semibold text-ink"
              >
                <Download className="size-4" /> Installa la nuova
              </button>
              <button type="button" onClick={close} className="rounded-full px-4 py-2.5 text-sm font-semibold text-crema/70 ring-1 ring-sand/20 hover:bg-crema/8">
                Dopo
              </button>
            </div>
          ) : null}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

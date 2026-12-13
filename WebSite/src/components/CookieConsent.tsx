"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useSitePathname } from "@/lib/locale-path";
import { AnimatePresence, motion } from "motion/react";
import { Cookie } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { SmartLink } from "./SmartLink";
import {
  clearCookieConsent,
  hasAnalyticsConsent,
  hasCookieChoice,
  isCookieBannerSkippedPath,
  loadAnalyticsIfConsented,
  rememberCookieConsent,
  revokeAnalyticsConsent,
  type CookieConsentChoice,
} from "@/lib/cookie-consent";

/**
 * Banner consenso cookie + boot Google Analytics / Clarity / AdSense solo dopo «Accetta».
 * Chiave localStorage: `vc_cookie_consent` (+ cookie HTTP omonimo).
 * Rifiuto facile: niente login Discord / VIP.
 *
 * Reset test: `?vc_reset_consent=1` (pulisce LS/SS/cookie e ripropone il banner).
 */
export function CookieConsent() {
  const { t } = useI18n();
  const pathname = useSitePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const trackedPath = useRef<string | null>(null);

  const refresh = useCallback(() => {
    try {
      if (new URLSearchParams(window.location.search).get("vc_phone_preview") === "1") {
        setOpen(false);
        return;
      }
    } catch {
      /* ignore */
    }
    if (isCookieBannerSkippedPath(pathname)) {
      setOpen(false);
      return;
    }
    if (hasAnalyticsConsent()) {
      loadAnalyticsIfConsented();
      setOpen(false);
      return;
    }
    if (hasCookieChoice()) {
      setOpen(false);
      return;
    }
    setOpen(true);
  }, [pathname]);

  useEffect(() => {
    try {
      const sp = new URLSearchParams(window.location.search);
      if (sp.get("vc_reset_consent") === "1") {
        clearCookieConsent();
        sp.delete("vc_reset_consent");
        const q = sp.toString();
        const next = `${pathname}${q ? `?${q}` : ""}${window.location.hash || ""}`;
        router.replace(next);
        setOpen(!isCookieBannerSkippedPath(pathname));
        return;
      }
    } catch {
      /* ignore */
    }
    refresh();
  }, [pathname, refresh, router]);

  useEffect(() => {
    const onFocus = () => refresh();
    const onStorage = (e: StorageEvent) => {
      if (
        e.key === null ||
        e.key === "vc_cookie_consent" ||
        e.key === "vc_cookie_banner_ack_v3"
      ) {
        refresh();
      }
    };
    window.addEventListener("focus", onFocus);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("storage", onStorage);
    };
  }, [refresh]);

  useEffect(() => {
    if (!hasAnalyticsConsent()) {
      trackedPath.current = null;
      return;
    }
    loadAnalyticsIfConsented();
    if (trackedPath.current === null) {
      trackedPath.current = pathname;
      return;
    }
    if (trackedPath.current === pathname) return;
    /* il cambio pagina lo conta già Google Analytics da solo (cronologia del browser): mandarlo anche
       da qui lo contava due volte */
    trackedPath.current = pathname;
  }, [pathname]);

  function choose(choice: CookieConsentChoice) {
    rememberCookieConsent(choice);
    setOpen(false);
    if (choice === "accepted") {
      loadAnalyticsIfConsented();
      trackedPath.current = pathname;
      return;
    }
    revokeAnalyticsConsent();
    trackedPath.current = null;
  }

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="vc-cookie-consent"
          role="dialog"
          aria-modal="false"
          aria-label={t("cookie.aria")}
          initial={{ y: 24, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 16, opacity: 0 }}
          transition={{ duration: 0.24, ease: "easeOut" }}
          data-vc-cookie-banner
          data-vc-float-cover="cookie"
          className="vc-cookie-banner fixed inset-x-0 bottom-3 z-[70] flex justify-center px-3 sm:bottom-4"
        >
          <div
            className="w-full max-w-md rounded-2xl bg-roast/95 p-2.5 shadow-[0_12px_28px_-10px_rgba(0,0,0,0.55)] ring-1 ring-sand/25 backdrop-blur-md sm:max-w-lg sm:p-3"
            role="document"
          >
            <div className="flex items-start gap-2.5 sm:items-center">
              <span
                className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-caramel/15 text-ember ring-1 ring-caramel/25 sm:mt-0"
                aria-hidden
              >
                <Cookie className="size-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[0.65rem] font-semibold uppercase tracking-[0.18em] text-caramel">
                  {t("cookie.kicker")}
                </p>
                <div id="vc-cookie-consent-text" className="mt-0.5 text-xs leading-snug text-crema/90">
                  <p>
                    {t("cookie.body")}{" "}
                    <button
                      type="button"
                      className="font-semibold text-sand/85 underline decoration-sand/40 underline-offset-2 transition-colors hover:text-crema"
                      aria-expanded={detailsOpen}
                      onClick={() => setDetailsOpen((v) => !v)}
                    >
                      {detailsOpen ? t("cookie.less") : t("cookie.more")}
                    </button>
                  </p>
                  <AnimatePresence initial={false}>
                    {detailsOpen ? (
                      <motion.p
                        key="cookie-details"
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: "auto", opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.18, ease: "easeOut" }}
                        className="overflow-hidden pt-1 text-[0.7rem] leading-snug text-crema/75"
                      >
                        {t("cookie.details")}{" "}
                        <SmartLink
                          href="/cookie/"
                          className="font-medium text-sand underline decoration-sand/60 underline-offset-2 hover:text-crema"
                        >
                          {t("cookie.policy")}
                        </SmartLink>
                        .
                      </motion.p>
                    ) : null}
                  </AnimatePresence>
                </div>
              </div>
              <div className="flex shrink-0 flex-col gap-1.5 sm:flex-row sm:items-center">
                <button
                  type="button"
                  onClick={() => choose("rejected")}
                  className="rounded-full bg-crema/8 px-2.5 py-1.5 text-[0.7rem] font-semibold text-crema/90 ring-1 ring-sand/25 transition-[transform,background-color] duration-200 ease-out hover:bg-crema/12 active:scale-[0.97] sm:px-3"
                >
                  {t("cookie.reject")}
                </button>
                <button
                  type="button"
                  onClick={() => choose("accepted")}
                  className="rounded-full bg-gradient-to-r from-caramel to-ember px-3 py-1.5 text-[0.7rem] font-semibold text-ink shadow-[0_8px_18px_-10px_rgba(226,85,255,0.55)] transition-[transform,filter] duration-200 ease-out active:scale-[0.97]"
                >
                  {t("cookie.accept")}
                </button>
              </div>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

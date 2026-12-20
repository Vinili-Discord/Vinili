"use client";

import { FormEvent, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { X } from "lucide-react";
import { cn } from "@/lib/cn";
import { askVinny, loadVinnyHistory, saveVinnyHistory, type VinnyMessage } from "@/lib/vinny";
import { useDeviceFx } from "@/components/effects/DeviceFxProvider";
import { useAuth } from "@/lib/auth";
import { loadStaffAccess } from "@/lib/staff";
import { LegalProse } from "@/components/legal/LegalProse";

const VINNY_PNG = "/vinny/vinny.png";
const VINNY_GIF = "/vinny/vinny-saluto.gif";

const BOTTOM_CLEAR_SEL =
  "[data-vc-music-dock], .vc-cookie-banner, [data-vc-albero-toolbar]";

/** Quanto spazio lasciare dal fondo: sopra MusicDock / cookie / toolbar albero, non solo z-index. */
function measureBottomClearancePx() {
  if (typeof window === "undefined") return 96;
  const gap = 16;
  let need = 12 + gap;
  const nodes = document.querySelectorAll<HTMLElement>(BOTTOM_CLEAR_SEL);
  for (const el of nodes) {
    const cs = getComputedStyle(el);
    if (cs.display === "none" || cs.visibility === "hidden" || Number(cs.opacity) < 0.08) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 8 || r.height < 8) continue;
    /* UI in basso (fissa o absolute nel viewport): lascia spazio sopra */
    if (r.bottom < window.innerHeight - 48) continue;
    if (r.top > window.innerHeight - 4) continue;
    need = Math.max(need, Math.max(0, window.innerHeight - r.top) + gap);
  }
  return Math.min(Math.round(need), Math.floor(window.innerHeight * 0.42));
}

/** Film cinema/PiP, fullscreen, overlay a tutto schermo: la mascotte non deve stare sopra. */
function shouldHideVinnyForImmersive(): boolean {
  if (typeof document === "undefined") return false;
  if (document.fullscreenElement) return true;
  const html = document.documentElement;
  if (html.getAttribute("data-vc-cinema") === "1") return true;
  if (html.hasAttribute("data-vc-hide-vinny") || document.body.hasAttribute("data-vc-hide-vinny")) {
    return true;
  }
  const stages = document.querySelectorAll<HTMLElement>("[data-vc-film-stage], [data-vc-film-pip-chrome]");
  for (const el of stages) {
    const cs = getComputedStyle(el);
    if (cs.display === "none" || cs.visibility === "hidden" || Number(cs.opacity) < 0.08) continue;
    if (cs.position !== "fixed" && cs.position !== "absolute") continue;
    const r = el.getBoundingClientRect();
    if (r.width < 48 || r.height < 48) continue;
    /* cinema a tutto schermo o mini player in basso a destra */
    if (r.width * r.height > window.innerWidth * window.innerHeight * 0.35) return true;
    if (r.bottom > window.innerHeight - 24 && r.right > window.innerWidth - 24) return true;
  }
  return false;
}

/**
 * Assistente IA Vinny (solo High Staff, anteprima).
 * Portal su body: fisicamente sopra MusicDock/cookie (bottom dinamico).
 * z sotto dock/modali/film (niente 2e9 che copriva tutto).
 */
export function VinnyAssistant() {
  const { allowMotion } = useDeviceFx();
  const { token } = useAuth();
  const panelId = useId();
  const [allowed, setAllowed] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [messages, setMessages] = useState<VinnyMessage[]>([]);
  const [bottomPx, setBottomPx] = useState(96);
  const [immersiveHide, setImmersiveHide] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!mounted || !allowed) return;
    let raf = 0;
    const bump = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        setBottomPx(measureBottomClearancePx());
        setImmersiveHide(shouldHideVinnyForImmersive());
      });
    };
    bump();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(bump) : null;
    const watch = () => {
      document
        .querySelectorAll<HTMLElement>(
          `${BOTTOM_CLEAR_SEL}, [data-vc-film-stage], [data-vc-film-pip-chrome]`,
        )
        .forEach((el) => {
        try {
          ro?.observe(el);
        } catch {
          /* ignore */
        }
      });
    };
    watch();
    window.addEventListener("resize", bump);
    window.addEventListener("scroll", bump, { passive: true });
    document.addEventListener("fullscreenchange", bump);
    const mo = new MutationObserver(() => {
      watch();
      bump();
    });
    mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "style", "hidden", "aria-hidden", "data-vc-hide-vinny"] });
    mo.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-vc-hide-vinny", "data-vc-cinema"],
    });
    const t = window.setInterval(bump, 1200);
    return () => {
      cancelAnimationFrame(raf);
      window.clearInterval(t);
      window.removeEventListener("resize", bump);
      window.removeEventListener("scroll", bump);
      document.removeEventListener("fullscreenchange", bump);
      ro?.disconnect();
      mo.disconnect();
    };
  }, [mounted, allowed]);

  useEffect(() => {
    let alive = true;
    if (!token) {
      setAllowed(false);
      setOpen(false);
      return;
    }
    void loadStaffAccess(token).then((r) => {
      if (!alive) return;
      setAllowed(Boolean(r.ok && r.data.isHighStaff));
    });
    return () => {
      alive = false;
    };
  }, [token]);

  useEffect(() => {
    if (!allowed) return;
    setMessages(loadVinnyHistory());
  }, [allowed]);

  useEffect(() => {
    if (!allowed) return;
    saveVinnyHistory(messages);
  }, [messages, allowed]);

  useEffect(() => {
    if (immersiveHide) setOpen(false);
  }, [immersiveHide]);

  useEffect(() => {
    if (!open) return;
    const t = window.setTimeout(() => inputRef.current?.focus(), 80);
    return () => window.clearTimeout(t);
  }, [open]);

  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [messages, open, busy]);

  async function send(text: string) {
    const content = text.trim().slice(0, 1000);
    if (!content || busy || !token) return;
    setError(null);
    const next: VinnyMessage[] = [...messages, { role: "user", content }];
    setMessages(next);
    setInput("");
    setBusy(true);
    const res = await askVinny(next, token);
    setBusy(false);
    if (!res.ok) {
      setError(res.message);
      return;
    }
    setMessages((prev) => [...prev, { role: "assistant", content: res.reply }]);
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    void send(input);
  }

  if (!allowed || !mounted || immersiveHide) return null;

  const ui = (
    <div
      data-vc-vinny="1"
      style={{ bottom: bottomPx }}
      className="pointer-events-none fixed right-2 z-[50] flex flex-col items-end gap-2 sm:right-3"
    >
      <AnimatePresence>
        {open ? (
          <motion.section
            key="vinny-panel"
            id={panelId}
            role="dialog"
            aria-label="Chat con Vinny"
            initial={allowMotion ? { opacity: 0, y: 16, scale: 0.96 } : false}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={allowMotion ? { opacity: 0, y: 12, scale: 0.96 } : undefined}
            transition={{ type: "spring", stiffness: 380, damping: 28 }}
            className="pointer-events-auto mb-1 flex h-[min(32rem,70dvh)] w-[min(22.5rem,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-2xl border border-crema/15 bg-espresso/95 shadow-[0_18px_50px_rgba(0,0,0,0.55)] backdrop-blur-md"
          >
            <header className="flex items-center gap-3 border-b border-crema/10 px-3 py-2.5">
              <img
                src={VINNY_GIF}
                alt=""
                width={52}
                height={52}
                className="h-[52px] w-[52px] shrink-0 object-contain"
                draggable={false}
              />
              <div className="min-w-0 flex-1">
                <p className="truncate font-display text-base leading-tight text-crema">Vinny</p>
                <p className="truncate text-xs text-sand/80">Anteprima High Staff</p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-lg p-1.5 text-crema/70 transition hover:bg-crema/10 hover:text-crema"
                aria-label="Chiudi chat Vinny"
              >
                <X className="h-4 w-4" />
              </button>
            </header>

            <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto px-3 py-3">
              {messages.length === 0 && !busy ? (
                <div className="flex gap-2 rounded-xl bg-crema/5 px-3 py-2.5 text-sm text-sand">
                  <img src={VINNY_PNG} alt="" width={32} height={32} className="mt-0.5 h-8 w-8 object-contain" />
                  <p>
                    Ciao! Sono Vinny (solo High Staff). Posso imparare da voi: scrivi «ricorda che…», correggimi con «no, …» / «in realtà…», oppure «salva» dopo una risposta giusta.
                  </p>
                </div>
              ) : null}
              {messages.map((m, i) => (
                <div
                  key={`${m.role}-${i}-${m.content.slice(0, 12)}`}
                  className={cn("flex gap-2", m.role === "user" ? "justify-end" : "justify-start")}
                >
                  {m.role === "assistant" ? (
                    <img src={VINNY_PNG} alt="" width={28} height={28} className="mt-0.5 h-7 w-7 shrink-0 object-contain" />
                  ) : null}
                  <div
                    className={cn(
                      "max-w-[85%] rounded-2xl px-3 py-2 text-sm leading-relaxed",
                      m.role === "user" ? "bg-caramel/90 text-espresso whitespace-pre-wrap" : "bg-crema/10 text-crema",
                    )}
                  >
                    {m.role === "assistant" ? (
                      <LegalProse
                        text={m.content}
                        linkClassName="font-semibold text-ember underline decoration-ember/60 underline-offset-2 transition-colors hover:text-caramel"
                      />
                    ) : (
                      m.content
                    )}
                  </div>
                </div>
              ))}
              {busy ? (
                <div className="flex items-center gap-2 text-xs text-sand">
                  <img src={VINNY_GIF} alt="" width={28} height={28} className="h-7 w-7 object-contain" />
                  Vinny sta pensando…
                </div>
              ) : null}
              {error ? <p className="rounded-lg bg-red-500/15 px-2.5 py-2 text-xs text-red-200">{error}</p> : null}
            </div>

            <form onSubmit={onSubmit} className="border-t border-crema/10 p-2.5">
              <div className="flex gap-2">
                <input
                  ref={inputRef}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  maxLength={1000}
                  disabled={busy}
                  placeholder="Scrivi a Vinny…"
                  className="min-w-0 flex-1 rounded-xl border border-crema/15 bg-roast/80 px-3 py-2 text-sm text-crema outline-none placeholder:text-sand/60 focus:border-caramel/50"
                  autoComplete="off"
                />
                <button
                  type="submit"
                  disabled={busy || !input.trim()}
                  className="rounded-xl bg-caramel px-3 py-2 text-sm font-medium text-espresso transition enabled:hover:brightness-110 disabled:opacity-40"
                >
                  Invia
                </button>
              </div>
            </form>
          </motion.section>
        ) : null}
      </AnimatePresence>

      <motion.button
        type="button"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-label={open ? "Chiudi Vinny" : "Apri Vinny, assistente IA"}
        onClick={() => setOpen((v) => !v)}
        className="pointer-events-auto relative z-[1] h-24 w-24 overflow-visible bg-transparent p-0 shadow-none outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-caramel sm:h-28 sm:w-28"
        whileHover={allowMotion ? { scale: 1.08, y: -2 } : undefined}
        whileTap={allowMotion ? { scale: 0.96 } : undefined}
      >
        <img
          src={open ? VINNY_GIF : VINNY_PNG}
          alt=""
          width={112}
          height={112}
          className="h-full w-full object-contain drop-shadow-[0_12px_28px_rgba(0,0,0,0.55)]"
          draggable={false}
        />
      </motion.button>
    </div>
  );

  return createPortal(ui, document.body);
}

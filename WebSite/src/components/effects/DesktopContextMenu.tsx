"use client";

/**
 * Menu del tasto destro per tutti, nello stile del sito, al posto di quello del browser/di Windows
 * (che ha «Salva con nome» e «Stampa»; nel browser il blocco del sito lo toglieva del tutto).
 * - nei campi di testo resta quello normale (incolla, correttore)
 * - su telefono/tablet la pressione lunga resta com'era
 * - nel browser, chi ha il blocco del sito spento (proprietario) tiene il menu del browser
 * - nell'app per computer: per tutti (Maiusc + tasto destro = quello di Windows per il proprietario), e Ctrl+S bloccato
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, ArrowRight, Copy, ExternalLink, Link2, RotateCw, Share2 } from "lucide-react";
import { isDesktopApp } from "@/lib/desktop-app";

type Item = { id: string; label: string; icon: ReactNode; keys?: string; run: () => void };
type Group = Item[];
type MenuState = { x: number; y: number; groups: Group[] } | null;

function editable(t: EventTarget | null) {
  const el = t instanceof Element ? t : t instanceof Node ? t.parentElement : null;
  return Boolean(el?.closest('input,textarea,select,[contenteditable=""],[contenteditable="true"],[contenteditable="plaintext-only"]'));
}

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    /* niente */
  }
}

function buildGroups(target: EventTarget | null): Group[] {
  const el = target instanceof Element ? target : null;
  const groups: Group[] = [
    [
      { id: "back", label: "Indietro", keys: "Alt+←", icon: <ArrowLeft className="size-4" />, run: () => history.back() },
      { id: "forward", label: "Avanti", keys: "Alt+→", icon: <ArrowRight className="size-4" />, run: () => history.forward() },
      { id: "reload", label: "Aggiorna", keys: "Ctrl+R", icon: <RotateCw className="size-4" />, run: () => location.reload() },
    ],
  ];

  const selected = String(window.getSelection?.()?.toString() || "").trim();
  if (selected) {
    groups.push([{ id: "copy", label: "Copia", keys: "Ctrl+C", icon: <Copy className="size-4" />, run: () => void copyText(selected) }]);
  }

  const a = el?.closest("a[href]") as HTMLAnchorElement | null;
  const href = a?.href || "";
  if (href && /^https?:/i.test(href)) {
    groups.push([
      /* window.open: l'app tiene dentro il sito e apre il resto nel browser */
      {
        id: "open-link",
        label: "Apri link",
        icon: <ExternalLink className="size-4" />,
        /* nel sito: stessa scheda; fuori: scheda nuova (nell'app window.open apre il browser) */
        run: () => {
          if (new URL(href).origin === location.origin) location.assign(href);
          else window.open(href, "_blank", "noopener");
        },
      },
      { id: "copy-link", label: "Copia indirizzo del link", icon: <Link2 className="size-4" />, run: () => void copyText(href) },
    ]);
  }

  const page: Group = [
    { id: "copy-page", label: "Copia indirizzo della pagina", icon: <Link2 className="size-4" />, run: () => void copyText(location.href) },
  ];
  if (typeof navigator.share === "function") {
    page.push({
      id: "share",
      label: "Condividi",
      icon: <Share2 className="size-4" />,
      run: () => void navigator.share({ title: document.title, url: location.href }).catch(() => null),
    });
  }
  groups.push(page);
  return groups;
}

export function DesktopContextMenu() {
  const [menu, setMenu] = useState<MenuState>(null);
  const [pos, setPos] = useState<{ left: number; top: number; origin: string } | null>(null);
  const [active, setActive] = useState(-1);
  const box = useRef<HTMLDivElement>(null);

  const close = useCallback(() => {
    setMenu(null);
    setPos(null);
    setActive(-1);
  }, []);

  useEffect(() => {
    const onContext = (ev: MouseEvent) => {
      if (editable(ev.target)) return;
      /* /albero: tasto destro = pan 3D, niente menu del sito */
      try {
        const path = String(location.pathname || "").replace(/\/+$/, "") || "/";
        if (path === "/albero" || path.endsWith("/albero")) return;
      } catch {
        /* niente */
      }
      const app = isDesktopApp();
      if (!app) {
        /* telefono/tablet: la pressione lunga non apre questo menu */
        try {
          if (window.matchMedia("(pointer: coarse)").matches && !window.matchMedia("(any-pointer: fine)").matches) return;
        } catch {
          /* niente */
        }
        /* proprietario nel browser: menu del browser (serve per controllare il sito) */
        if (window.__vcSourceGuardOff) return;
      }
      /* Maiusc + tasto destro nell'app: il menu di Windows, solo per chi ha il blocco del sito spento (proprietario) */
      if (app && ev.shiftKey && window.__vcSourceGuardOff) return;
      ev.preventDefault();
      ev.stopPropagation();
      ev.stopImmediatePropagation();
      if (box.current?.contains(ev.target as Node)) return;
      setActive(-1);
      setPos(null);
      setMenu({ x: ev.clientX, y: ev.clientY, groups: buildGroups(ev.target) });
    };
    const onKey = (ev: KeyboardEvent) => {
      if (!isDesktopApp()) return;
      const key = String(ev.key || "").toLowerCase();
      /* niente «salva pagina» nell'app */
      if ((ev.ctrlKey || ev.metaKey) && !ev.altKey && key === "s") {
        ev.preventDefault();
        ev.stopPropagation();
      }
    };
    /* sulla finestra e in cattura: arriva prima del blocco del tasto destro del sito */
    window.addEventListener("contextmenu", onContext, true);
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("contextmenu", onContext, true);
      window.removeEventListener("keydown", onKey, true);
    };
  }, []);

  /* chiusura: clic fuori, Esc, scorrimento, finestra che cambia */
  useEffect(() => {
    if (!menu) return;
    const items = menu.groups.flat();
    const onDown = (ev: PointerEvent) => {
      if (!box.current?.contains(ev.target as Node)) close();
    };
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        ev.preventDefault();
        close();
      } else if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
        ev.preventDefault();
        ev.stopPropagation();
        setActive((i) => (ev.key === "ArrowDown" ? (i + 1) % items.length : (i - 1 + items.length) % items.length));
      } else if (ev.key === "Enter" && active >= 0) {
        ev.preventDefault();
        ev.stopPropagation();
        items[active]?.run();
        close();
      }
    };
    window.addEventListener("pointerdown", onDown, true);
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    window.addEventListener("blur", close);
    return () => {
      window.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
      window.removeEventListener("blur", close);
    };
  }, [menu, active, close]);

  /* dentro lo schermo: se non sta a destra o in basso, si apre dall'altra parte */
  useLayoutEffect(() => {
    if (!menu || !box.current) return;
    const r = box.current.getBoundingClientRect();
    const m = 8;
    const flipX = menu.x + r.width + m > window.innerWidth;
    const flipY = menu.y + r.height + m > window.innerHeight;
    const left = Math.max(m, flipX ? menu.x - r.width : menu.x);
    const top = Math.max(m, flipY ? menu.y - r.height : menu.y);
    setPos({ left, top, origin: `${flipY ? "bottom" : "top"} ${flipX ? "right" : "left"}` });
  }, [menu]);

  let n = -1;
  return (
    <AnimatePresence>
      {menu ? (
        <motion.div
          ref={box}
          key={`${menu.x}:${menu.y}`}
          role="menu"
          aria-label="Menu"
          data-vc-ui="context-menu"
          initial={{ opacity: 0, scale: 0.92, y: -4 }}
          animate={pos ? { opacity: 1, scale: 1, y: 0 } : { opacity: 0, scale: 0.92, y: -4 }}
          exit={{ opacity: 0, scale: 0.96, transition: { duration: 0.1 } }}
          transition={{ type: "spring", stiffness: 520, damping: 34 }}
          style={{
            left: pos?.left ?? menu.x,
            top: pos?.top ?? menu.y,
            transformOrigin: pos?.origin ?? "top left",
            visibility: pos ? "visible" : "hidden",
          }}
          className="fixed z-[2147483000] min-w-60 select-none overflow-hidden rounded-2xl bg-gradient-to-b from-[#22133f]/95 to-[#10091f]/95 p-1.5 text-[#f3ecff] shadow-[0_24px_60px_-18px_rgba(0,0,0,0.85),0_0_40px_-12px_rgba(95, 230, 255,0.35)] ring-1 ring-[#d9c8ff]/20 backdrop-blur-xl"
          onContextMenu={(e) => e.preventDefault()}
        >
          {/* bagliore caldo in alto, come una lampada sul bancone */}
          <span aria-hidden className="pointer-events-none absolute inset-x-6 -top-8 h-16 rounded-full bg-[#5fe6ff]/20 blur-2xl" />
          {menu.groups.map((group, gi) => (
            <div key={gi} className={gi > 0 ? "relative mt-1 border-t border-[#f3ecff]/10 pt-1" : "relative"}>
              {group.map((it) => {
                n += 1;
                const idx = n;
                const on = idx === active;
                return (
                  <button
                    key={it.id}
                    type="button"
                    role="menuitem"
                    onMouseEnter={() => setActive(idx)}
                    onMouseLeave={() => setActive(-1)}
                    onClick={() => {
                      it.run();
                      close();
                    }}
                    className={
                      "group flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm font-medium transition-colors " +
                      (on ? "bg-gradient-to-r from-[#e255ff]/30 to-[#e255ff]/10 text-[#eee5fe]" : "text-[#f3ecff]/85")
                    }
                  >
                    <span className={"transition-colors " + (on ? "text-[#5fe6ff]" : "text-[#d9c8ff]/60")}>{it.icon}</span>
                    <span className="flex-1">{it.label}</span>
                    {it.keys ? <span className="text-[0.7rem] font-semibold tracking-wide text-[#f3ecff]/35">{it.keys}</span> : null}
                  </button>
                );
              })}
            </div>
          ))}
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}

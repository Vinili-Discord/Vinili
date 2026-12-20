"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { Check, Download, Loader2, Share2, X } from "lucide-react";
import { cn } from "@/lib/cn";
import { desktopSaveFile } from "@/lib/desktop-app";
import { buildShareText, type WrappedPayload } from "@/lib/wrapped";
import type { StoryCard } from "@/lib/wrappedStories";
import {
  canShareFiles,
  buildWrappedShareCards,
  buildWrappedSlideCards,
  objectUrlFromCard,
  shareWrappedCard,
  type WrappedShareCard,
} from "@/lib/wrappedShareCard";

type Props = {
  open: boolean;
  data: WrappedPayload;
  onClose: () => void;
  /** se c'è: le immagini di questa sola schermata invece del riepilogo finale */
  slide?: { card: StoryCard; index: number } | null;
};

export function WrappedShareSheet({ open, data, onClose, slide }: Props) {
  const [cards, setCards] = useState<WrappedShareCard[] | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState(0);
  const [hint, setHint] = useState("");

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setError(null);
    setPicked(0);
    setHint("");
    setBusy(true);
    setCards(null);

    const onFirst = (first: WrappedShareCard) => {
      if (cancelled) return;
      setCards([first]);
      setBusy(false);
    };
    void (slide ? buildWrappedSlideCards(data, slide.card, slide.index, { onFirst }) : buildWrappedShareCards(data, { onFirst }))
      .then((list) => {
        if (cancelled) return;
        setCards(list);
        setBusy(false);
      })
      .catch(() => {
        if (cancelled) return;
        setError("Non riesco a preparare le immagini.");
        setBusy(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, data, slide]);

  const card = cards?.[picked] || cards?.[0] || null;
  /* telefono/tablet: dito al posto del mouse */
  const [touchDevice, setTouchDevice] = useState(false);
  useEffect(() => {
    try {
      setTouchDevice(window.matchMedia("(pointer: coarse)").matches);
    } catch {
      setTouchDevice(false);
    }
  }, []);
  const text = buildShareText(data);
  const stillBuilding = Boolean(busy && cards?.length === 1);

  /* Preview sempre da blob fresco: evita blob: URL già revocati dalla cache/prefetch. */
  useEffect(() => {
    if (!card) {
      setPreviewUrl(null);
      return;
    }
    const url = objectUrlFromCard(card);
    setPreviewUrl(url);
    return () => {
      try {
        URL.revokeObjectURL(url);
      } catch {
        /* ignore */
      }
    };
  }, [card]);

  async function onShare() {
    if (!card) return;
    setHint("");
    const result = await shareWrappedCard(card, text);
    if (result === "copied") setHint("Immagine copiata: Ctrl+V su Discord");
    else if (result === "shared") setHint("Condivisa");
    else if (result === "downloaded") setHint("Salvata");
    if (result !== "aborted") window.setTimeout(() => setHint(""), result === "copied" ? 2800 : 1600);
  }

  async function onDownload() {
    if (!card) return;
    setError(null);
    /* Su telefono il download «classico» non porta l'immagine in galleria (iPhone la mette in File,
       l'app installata e i browser di Discord/Instagram non scaricano proprio): si apre il menu del
       telefono con la sola immagine, dove c'è «Salva immagine». Senza testo, se no iPhone a volte
       quella voce non la mostra. */
    if (touchDevice && canShareFiles([card.file])) {
      try {
        await navigator.share({ files: [card.file] });
        setHint("Salvata");
        window.setTimeout(() => setHint(""), 1600);
        return;
      } catch (err) {
        if ((err as { name?: string })?.name === "AbortError") return;
        /* menu non disponibile: si prova col download */
      }
    }
    /* app per computer: lì il download normale non parte */
    const fromApp = await desktopSaveFile(card.blob, card.file.name);
    if (fromApp !== "unsupported") {
      if (fromApp === "aborted") return;
      setHint(fromApp === "copied" ? "Copiata negli appunti" : "Salvata");
      window.setTimeout(() => setHint(""), 2200);
      return;
    }
    const url = previewUrl || objectUrlFromCard(card);
    const a = document.createElement("a");
    a.href = url;
    a.download = card.file.name;
    a.rel = "noopener";
    document.body.appendChild(a);
    a.click();
    a.remove();
    if (!previewUrl) {
      try {
        URL.revokeObjectURL(url);
      } catch {
        /* ignore */
      }
    }
    setHint("Salvata");
    window.setTimeout(() => setHint(""), 1600);
  }

  async function onCopyText() {
    try {
      await navigator.clipboard.writeText(text);
      setHint("Testo copiato");
      window.setTimeout(() => setHint(""), 1600);
    } catch {
      setError("Impossibile copiare il testo.");
    }
  }

  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const sheet = (
    <AnimatePresence>
      {open ? (
        <motion.div
          /* portale su body + z alto: fuori dallo stacking del Rewind, così in app i clic arrivano ai pulsanti */
          className="fixed inset-0 z-[200] flex items-end justify-center sm:items-center"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <button type="button" className="absolute inset-0 bg-black/70 backdrop-blur-sm" aria-label="Chiudi" onClick={onClose} />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="Condividi Rewind"
            initial={{ y: 40, opacity: 0, scale: 0.98 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 24, opacity: 0, scale: 0.98 }}
            transition={{ type: "spring", stiffness: 320, damping: 28 }}
            className="relative z-10 max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-[1.75rem] bg-[#0f0b17] px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-4 shadow-2xl ring-1 ring-[#b7a3e6]/25 sm:rounded-[1.75rem]"
            onClick={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <p className="text-[0.65rem] font-semibold uppercase tracking-[0.22em] text-[#d9c8ff]/70">
                  {slide ? `Schermata ${slide.index + 1} · ${slide.card.kicker}` : "Pronte da condividere"}
                </p>
                <h2 className="font-display text-2xl font-semibold text-[#f3ecff]">{slide ? "Questa schermata" : "Le tue card"}</h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="inline-flex size-10 items-center justify-center rounded-full bg-[#f3ecff]/8 text-[#f3ecff] ring-1 ring-[#f3ecff]/12"
                aria-label="Chiudi"
              >
                <X className="size-4" />
              </button>
            </div>

            {busy && !cards ? (
              <div className="flex flex-col items-center gap-3 py-16 text-[#f3ecff]/70">
                <Loader2 className="size-7 animate-spin text-[#d9c8ff]" />
                <p className="text-sm">Preparazione…</p>
              </div>
            ) : error && !cards ? (
              <p className="py-10 text-center text-sm text-[#e07a6a]">{error}</p>
            ) : cards ? (
              <>
                <div className="flex gap-2">
                  {cards.map((c, i) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setPicked(i)}
                      className={cn(
                        "flex-1 rounded-full px-3 py-2 text-xs font-semibold uppercase tracking-[0.14em] ring-1 transition",
                        i === picked
                          ? "bg-[#e255ff]/25 text-[#f3ecff] ring-[#e255ff]/50"
                          : "bg-[#f3ecff]/5 text-[#f3ecff]/55 ring-[#f3ecff]/10",
                      )}
                    >
                      {c.label}
                    </button>
                  ))}
                  {stillBuilding ? (
                    <span className="inline-flex items-center gap-1.5 px-2 text-[0.65rem] uppercase tracking-[0.14em] text-[#d9c8ff]/60">
                      <Loader2 className="size-3 animate-spin" /> +1
                    </span>
                  ) : null}
                </div>

                {card && previewUrl ? (
                  <div className="mt-4 overflow-hidden rounded-2xl bg-black/40 ring-1 ring-[#b7a3e6]/20">
                    { }
                    <img src={previewUrl} alt={card.label} className="mx-auto max-h-[48dvh] w-full object-contain" />
                  </div>
                ) : card ? (
                  <div className="mt-4 flex items-center justify-center rounded-2xl bg-black/40 py-16 ring-1 ring-[#b7a3e6]/20">
                    <Loader2 className="size-6 animate-spin text-[#d9c8ff]" />
                  </div>
                ) : null}
                {card && previewUrl && touchDevice ? (
                  <p className="mt-2 text-center text-[0.7rem] text-[#f3ecff]/50">Se non si salva, tieni premuto sull&apos;immagine e scegli «Salva immagine».</p>
                ) : null}

                <div className="mt-4 grid gap-2">
                  <button
                    type="button"
                    onClick={() => void onShare()}
                    className="relative z-10 inline-flex h-12 items-center justify-center gap-2 rounded-2xl bg-[#e255ff] font-semibold text-[#140b28]"
                  >
                    {hint === "Condivisa" || hint === "Salvata" || hint === "Copiata negli appunti" ? <Check className="size-4" /> : <Share2 className="size-4" />}
                    {hint || "Condividi immagine"}
                  </button>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => void onDownload()}
                      className="relative z-10 inline-flex h-11 items-center justify-center gap-2 rounded-2xl bg-[#f3ecff]/8 text-sm font-semibold text-[#f3ecff] ring-1 ring-[#f3ecff]/12"
                    >
                      <Download className="size-4" /> Salva
                    </button>
                    <button
                      type="button"
                      onClick={() => void onCopyText()}
                      className="inline-flex h-11 items-center justify-center gap-2 rounded-2xl bg-[#f3ecff]/8 text-sm font-semibold text-[#f3ecff] ring-1 ring-[#f3ecff]/12"
                    >
                      Copia testo
                    </button>
                  </div>
                </div>
              </>
            ) : null}
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );

  if (!mounted) return null;
  return createPortal(sheet, document.body);
}

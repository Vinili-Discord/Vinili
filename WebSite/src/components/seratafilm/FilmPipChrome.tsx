"use client";

import { useEffect, useState } from "react";
import { Maximize2, Minimize2, X } from "lucide-react";
import {
  desktopCloseFilmPip,
  desktopDragFilmPip,
  desktopFilmPipIsLarge,
  desktopSetFilmPipSize,
  desktopToggleFilmPipSize,
} from "@/lib/desktop-app";

/**
 * Chrome tipico PiP nella finestra OS: maniglia, grande/piccolo, chiudi.
 * Sempre montato in ?filmPip=1 (niente gate isDesktopApp: il bridge arriva un attimo dopo).
 */
export function FilmPipChrome({ title, visible = true }: { title?: string; visible?: boolean }) {
  const [grande, setGrande] = useState(false);

  useEffect(() => {
    let alive = true;
    const sync = () => {
      void desktopFilmPipIsLarge().then((v) => {
        if (alive) setGrande(Boolean(v));
      });
    };
    sync();
    const id = window.setInterval(sync, 1500);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, []);

  return (
    <div
      className={
        "pointer-events-none absolute inset-x-0 top-0 z-[500] flex items-start justify-between gap-1.5 bg-gradient-to-b from-black/85 via-black/45 to-transparent p-1.5 transition-opacity duration-300 " +
        (visible ? "opacity-100" : "opacity-0")
      }
      data-vc-film-pip-chrome=""
      aria-hidden={!visible}
    >
      <button
        type="button"
        aria-label="Sposta finestra"
        title="Trascina per spostare"
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.preventDefault();
          e.stopPropagation();
          desktopDragFilmPip();
        }}
        className={
          "flex min-h-9 min-w-0 flex-1 cursor-grab items-center gap-2 rounded-md bg-black/70 px-2.5 py-1.5 text-left ring-1 ring-white/20 active:cursor-grabbing " +
          (visible ? "pointer-events-auto" : "pointer-events-none")
        }
      >
        <span className="grid grid-cols-2 gap-0.5" aria-hidden>
          <span className="size-1 rounded-full bg-white/60" />
          <span className="size-1 rounded-full bg-white/60" />
          <span className="size-1 rounded-full bg-white/60" />
          <span className="size-1 rounded-full bg-white/60" />
          <span className="size-1 rounded-full bg-white/60" />
          <span className="size-1 rounded-full bg-white/60" />
        </span>
        <span className="truncate text-[0.7rem] font-semibold text-white/95">{title || "Vinili Film"}</span>
      </button>
      <button
        type="button"
        aria-label={grande ? "Rimpicciolisci" : "Ingrandisci"}
        title={grande ? "Rimpicciolisci" : "Ingrandisci"}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          /* Misura esplicita: evita invertire se lo stato era fuori sync.
             ok===false (comando assente/fallito) NON aggiornare l’UI: altrimenti
             icona “piccolo” + finestra ancora grande → il click dopo la fa ancora più grande. */
          const next = !grande;
          void desktopSetFilmPipSize(next).then(async (ok) => {
            if (ok === true) {
              setGrande(next);
              /* conferma da Rust (fonte di verità) */
              setGrande(Boolean(await desktopFilmPipIsLarge()));
              return;
            }
            const now = await desktopToggleFilmPipSize();
            setGrande(Boolean(now));
          });
        }}
        className={
          "grid size-9 shrink-0 place-items-center rounded-md bg-black/70 text-white/95 ring-1 ring-white/20 transition hover:bg-white/15 " +
          (visible ? "pointer-events-auto" : "pointer-events-none")
        }
      >
        {grande ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
      </button>
      <button
        type="button"
        aria-label="Chiudi immagine nell'immagine"
        title="Chiudi"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          try {
            const v = document.querySelector("video.vc-film-video") as HTMLVideoElement | null;
            if (v) {
              localStorage.setItem(
                "vcFilmPip",
                JSON.stringify({ t: v.currentTime, playing: !v.paused, at: Date.now() }),
              );
            }
          } catch {
            /* ignore */
          }
          desktopCloseFilmPip();
        }}
        className={
          "grid size-9 shrink-0 place-items-center rounded-md bg-black/70 text-white/95 ring-1 ring-white/20 transition hover:bg-red-600 hover:text-white " +
          (visible ? "pointer-events-auto" : "pointer-events-none")
        }
      >
        <X className="size-4" />
      </button>
    </div>
  );
}

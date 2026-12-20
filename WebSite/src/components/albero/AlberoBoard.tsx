"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { ChevronLeft, ChevronRight, Download, Expand, Heart, Loader2, LogIn, Minus, Pause, Play, Plus, Share2, Sparkles, TreePine, X } from "lucide-react";
import { getVinylMusicApi, subscribeVinylMusic } from "@/lib/vinyl-music-bus";
import { AlberoBaubleEditor } from "@/components/albero/AlberoBaubleEditor";
import type { AlberoTree3DHandle } from "@/components/albero/AlberoTree3D";

const AlberoTree3D = dynamic(
  () => import("@/components/albero/AlberoTree3D").then((m) => m.AlberoTree3D),
  { ssr: false },
);
import { avatarUrl, useAuth } from "@/lib/auth";
import {
  ALBERO_MAX_LIKES,
  ALBERO_MAX_PER_USER,
  TREE_DEFAULT,
  baubleSizeForCount,
  deleteAlberoOrnament,
  emptyAlberoDesign,
  likeAlberoOrnament,
  loadAlbero,
  saveAlberoOrnament,
  snapToTree,
  type AlberoColor,
  type AlberoDesign,
  type AlberoOrnament,
} from "@/lib/albero";
import {
  downloadAlberoBaubleCard,
  renderAlberoBaubleShareCard,
  shareAlberoBaubleCard,
  type AlberoShareCard,
} from "@/lib/alberoBaubleShare";
import { cn } from "@/lib/cn";
import { page } from "@/lib/site";
import { isAlberoSeason } from "@/lib/site-effects";
import { subscribeSiteRealtime } from "@/lib/site-realtime";
import { loadStaffAccess } from "@/lib/staff";

type Draft = {
  message: string;
  color: AlberoColor;
  x: number;
  y: number;
  anonymous: boolean;
  design: AlberoDesign;
};

/** schermata a tutto schermo (attesa / errori), come la stanza */
function AlberoFrame({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <section className={cn("relative isolate min-h-[100dvh] w-full overflow-hidden bg-[#07040f] text-[#f3ecff]", className)}>
      {children}
    </section>
  );
}

function AlberoTitle({ count }: { count?: number }) {
  return (
    <>
      <p className="inline-flex items-center gap-2 rounded-full border border-[#f3ecff]/25 bg-black/20 px-3.5 py-1.5 text-[0.65rem] font-bold uppercase tracking-[0.24em] backdrop-blur-sm">
        <TreePine className="size-3.5 text-[#5fe6ff]" aria-hidden />
        Natale · Vinili
      </p>
      <h1 className="mt-4 font-display text-[clamp(2.4rem,5.5vw,4.6rem)] font-semibold leading-[0.9] tracking-tight drop-shadow-[0_4px_24px_rgba(0,0,0,0.6)]">
        L&apos;albero
        <br />
        <span className="italic text-[#5fe6ff]">della community</span>
      </h1>
      <p className="mt-3 max-w-xs text-sm leading-snug text-[#f3ecff]/80 drop-shadow">
        Scrivi un desiderio, appendi la tua palla e girati intorno all&apos;albero.
        {count ? <span className="mt-1 block font-semibold text-[#5fe6ff]">{count === 1 ? "1 palla appesa" : `${count} palle appese`}</span> : null}
      </p>
    </>
  );
}

function AlberoShell({ children, title, text }: { children: ReactNode; title?: string; text?: string }) {
  return (
    <AlberoFrame className="grid place-items-center">
      <div className="px-6 py-16 text-center">
        <TreePine className="mx-auto size-10 text-[#5fe6ff]" aria-hidden />
        {title ? <p className="mt-4 font-display text-3xl">{title}</p> : null}
        {text ? <p className="mt-2 text-sm text-[#f3ecff]/65">{text}</p> : null}
        {children}
      </div>
    </AlberoFrame>
  );
}

export function AlberoBoard() {
  const { ready, token, login, user } = useAuth();
  const router = useRouter();
  const stageRef = useRef<HTMLDivElement>(null);
  const treeRef = useRef<AlberoTree3DHandle>(null);
  const mineBtnRef = useRef<HTMLButtonElement>(null);
  const composerOpenRef = useRef(false);
  const draggingRef = useRef(false);
  const stageSizeRef = useRef({ w: 1, h: 1 });
  const dragRef = useRef<{
    pointerId: number;
    moved: boolean;
    x: number;
    y: number;
    message: string;
    color: AlberoColor;
    anonymous: boolean;
    design: AlberoDesign;
    raf: number | null;
  } | null>(null);

  const [ornaments, setOrnaments] = useState<AlberoOrnament[]>([]);
  const [mineList, setMineList] = useState<AlberoOrnament[]>([]);
  /** Pallina attiva in editor / bozza (una delle tue, o null se stai creandone una nuova). */
  const [mine, setMine] = useState<AlberoOrnament | null>(null);
  /** Avatar/nick server (non la foto profilo OAuth). */
  const [viewerAvatarUrl, setViewerAvatarUrl] = useState<string | null>(null);
  const [viewerDisplayName, setViewerDisplayName] = useState<string | null>(null);
  const [likesLeft, setLikesLeft] = useState(ALBERO_MAX_LIKES);
  const [liking, setLiking] = useState(false);
  const [sharing, setSharing] = useState(false);
  const shareCacheRef = useRef<{ id: string; card: AlberoShareCard } | null>(null);
  const [loading, setLoading] = useState(true);
  const [disabled, setDisabled] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>({
    message: "",
    color: "gold",
    x: TREE_DEFAULT.x,
    y: TREE_DEFAULT.y,
    anonymous: false,
    design: emptyAlberoDesign(),
  });
  const [composerOpen, setComposerOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [peek, setPeek] = useState<AlberoOrnament | null>(null);
  const [dragging, setDragging] = useState(false);
  /* scelta del ramo: la pallina d'anteprima si aggancia dove clicchi */
  const [placing, setPlacing] = useState(false);
  const [hint, setHint] = useState("");
  const [focusMessageKey, setFocusMessageKey] = useState(0);
  const [musicOn, setMusicOn] = useState(false);
  useEffect(() => {
    const sync = () => setMusicOn(Boolean(getVinylMusicApi()?.on));
    sync();
    const unsub = subscribeVinylMusic(sync);
    return () => {
      unsub();
    };
  }, []);
  /* cintura: nasconde il MusicDock flottante anche se VinylMusicRoot non ha ancora hideDock */
  useEffect(() => {
    const style = document.createElement("style");
    style.setAttribute("data-vc-albero-hide-dock", "1");
    style.textContent = '[data-vc-music-dock="1"]{display:none!important}';
    document.documentElement.appendChild(style);
    return () => {
      style.remove();
    };
  }, []);
  const [compact, setCompact] = useState(false);
  const [stageSize, setStageSize] = useState({ w: 1, h: 1 });

  /* Preload chunk Three.js in parallelo all’API. */
  useEffect(() => {
    void import("@/components/albero/AlberoTree3D");
  }, []);

  useEffect(() => {
    composerOpenRef.current = composerOpen;
  }, [composerOpen]);

  useEffect(() => {
    draggingRef.current = dragging;
  }, [dragging]);

  useEffect(() => {
    stageSizeRef.current = stageSize;
  }, [stageSize]);

  useEffect(() => {
    const sync = () => setCompact(window.innerWidth < 640);
    sync();
    window.addEventListener("resize", sync);
    return () => window.removeEventListener("resize", sync);
  }, []);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const measure = () => {
      const r = el.getBoundingClientRect();
      const next = { w: Math.max(1, r.width), h: Math.max(1, r.height) };
      stageSizeRef.current = next;
      setStageSize(next);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [loading, disabled]);

  const baubleSize = baubleSizeForCount(ornaments.length || 1, compact);
  const showNicks = ornaments.length < 12;

  const applyPayload = useCallback(
    (
      data: {
        ornaments: AlberoOrnament[];
        mine?: AlberoOrnament | null;
        mineList?: AlberoOrnament[];
        likesLeft?: number;
        viewerAvatarUrl?: string | null;
        viewerDisplayName?: string | null;
      },
      opts?: { soft?: boolean },
    ) => {
      setOrnaments(
        data.ornaments.map((o) => {
          const snapped = snapToTree(o.x, o.y);
          return snapped.x === o.x && snapped.y === o.y ? o : { ...o, ...snapped };
        }),
      );
      if (typeof data.likesLeft === "number") setLikesLeft(Math.max(0, data.likesLeft));
      if (data.viewerAvatarUrl !== undefined) {
        setViewerAvatarUrl(String(data.viewerAvatarUrl || "").trim() || null);
      }
      if (data.viewerDisplayName !== undefined) {
        setViewerDisplayName(String(data.viewerDisplayName || "").trim() || null);
      }
      const list = (data.mineList?.length ? data.mineList : data.mine ? [data.mine] : [])
        .map((o) => {
          const snapped = snapToTree(o.x, o.y);
          return snapped.x === o.x && snapped.y === o.y ? o : { ...o, ...snapped };
        });
      setMineList(list);
      if (opts?.soft && (draggingRef.current || composerOpenRef.current)) {
        if (!list.length) setMine(null);
        return;
      }
      setMine((cur) => {
        const keep = cur?.id ? list.find((o) => o.id === cur.id) : null;
        const next = keep || list[0] || null;
        if (next) {
          setDraft({
            message: next.message,
            color: next.color,
            x: next.x,
            y: next.y,
            anonymous: Boolean(next.anonymous),
            design: next.design ? emptyAlberoDesign(next.design) : emptyAlberoDesign(),
          });
        }
        return next;
      });
    },
    [],
  );

  const refresh = useCallback(async (tok?: string | null) => {
    const res = await loadAlbero(tok);
    if (res.status === "disabled") return { kind: "disabled" as const };
    if (res.status === "auth") return { kind: "auth" as const };
    if (res.status === "forbidden") return { kind: "forbidden" as const };
    if (res.status === "error") return { kind: "error" as const, message: res.message };
    return { kind: "ok" as const, data: res.data };
  }, []);

  useEffect(() => {
    if (!ready) return;
    let alive = true;

    const kickHome = () => {
      if (!alive) return;
      setDisabled(true);
      setLoading(false);
      router.replace(page("/"));
    };

    const run = async () => {
      /* Fuori stagione: solo high staff. Override test: localStorage vc_albero_force=1 */
      if (!isAlberoSeason()) {
        if (!token) {
          kickHome();
          return;
        }
        setLoading(true);
        const staff = await loadStaffAccess(token);
        if (!alive) return;
        if (!staff.ok || !staff.data.isHighStaff) {
          kickHome();
          return;
        }
      }

      setDisabled(false);
      setLoading(true);
      setError(null);
      const res = await refresh(token);
      if (!alive) return;
      setLoading(false);
      if (res.kind === "disabled") {
        kickHome();
        return;
      }
      if (res.kind === "ok") {
        applyPayload(res.data);
        return;
      }
      const open = await refresh(null);
      if (!alive) return;
      if (open.kind === "ok") {
        applyPayload(open.data);
        return;
      }
      if (open.kind === "disabled") {
        kickHome();
        return;
      }
      setError(open.kind === "error" ? open.message || "Errore." : "Accedi per continuare.");
    };

    void run();
    return () => {
      alive = false;
    };
  }, [ready, token, router, refresh, applyPayload]);

  useEffect(() => {
    if (!ready || disabled || loading) return;
    return subscribeSiteRealtime((ping) => {
      if (ping.type !== "albero_changed") return;
      void (async () => {
        const res = await refresh(token);
        if (res.kind !== "ok") return;
        applyPayload(res.data, { soft: true });
      })();
    });
  }, [ready, disabled, loading, token, refresh, applyPayload]);

  const clientPos = (clientX: number, clientY: number) => {
    const hit = treeRef.current?.hitMedia(clientX, clientY);
    if (hit) return snapToTree(hit.x, hit.y);
    return snapToTree(dragRef.current?.x ?? draft.x, dragRef.current?.y ?? draft.y);
  };

  const mergeSavedOrnament = (ornament: AlberoOrnament) => {
    setMine(ornament);
    setMineList((list) => {
      const rest = list.filter((o) => o.id !== ornament.id);
      return [...rest, ornament];
    });
    setDraft({
      message: ornament.message,
      color: ornament.color,
      x: ornament.x,
      y: ornament.y,
      anonymous: Boolean(ornament.anonymous),
      design: ornament.design ? emptyAlberoDesign(ornament.design) : emptyAlberoDesign(),
    });
    setOrnaments((list) => {
      const rest = list.filter((o) => o.id !== ornament.id);
      return [...rest, ornament];
    });
  };

  const persistPosition = async (
    x: number,
    y: number,
    message: string,
    color: AlberoColor,
    anonymous: boolean,
    design?: AlberoDesign | null,
  ) => {
    if (!token) return;
    setSaving(true);
    const out = await saveAlberoOrnament(token, {
      id: mine?.id || null,
      message,
      color,
      x,
      y,
      anonymous,
      design,
    });
    setSaving(false);
    if (!out.ok) {
      setHint(out.message);
      return;
    }
    mergeSavedOrnament(out.ornament);
  };

  useEffect(() => {
    if (!dragging) return;

    const onMove = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d || d.pointerId !== e.pointerId) return;
      e.preventDefault();
      const raw = clientPos(e.clientX, e.clientY);
      const snapped = snapToTree(raw.x, raw.y);
      d.moved = true;
      d.x = snapped.x;
      d.y = snapped.y;
      if (d.raf != null) return;
      d.raf = window.requestAnimationFrame(() => {
        const cur = dragRef.current;
        if (!cur) return;
        cur.raf = null;
        setDraft((prev) => (prev.x === cur.x && prev.y === cur.y ? prev : { ...prev, x: cur.x, y: cur.y }));
      });
    };

    const onUp = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d || d.pointerId !== e.pointerId) return;
      if (d.raf != null) {
        window.cancelAnimationFrame(d.raf);
        d.raf = null;
      }
      const moved = d.moved;
      const x = d.x;
      const y = d.y;
      const message = d.message;
      const color = d.color;
      const anonymous = d.anonymous;
      const design = d.design;
      dragRef.current = null;
      setDragging(false);
      setDraft((prev) => ({ ...prev, x, y }));
      setMine((m) => (m ? { ...m, x, y } : m));

      if (!moved) {
        setComposerOpen(true);
        return;
      }
      void persistPosition(x, y, message, color, anonymous, design);
    };

    window.addEventListener("pointermove", onMove, { passive: false });
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  }, [dragging, token]);

  /* Click sullo sfondo: solo chiude il peek. Nuove palline solo dal bottone «Crea». */
  const onStagePointerDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest("button")) return;
    if (peek) setPeek(null);
  };

  /* dall'editor: prima controllo la dedica, poi si sceglie il ramo */
  const startPlacing = () => {
    if (draft.message.trim().length < 2) {
      setHint("Manca la dedica: scrivila in «Dedica pubblica», è il testo che si legge cliccando la pallina.");
      setFocusMessageKey((k) => k + 1);
      return;
    }
    setHint("");
    setComposerOpen(false);
    setPeek(null);
    setPlacing(true);
    if (!mine) {
      const spot = treeRef.current?.frontSpot();
      if (spot) setDraft((d) => ({ ...d, x: spot.x, y: spot.y }));
    }
  };

  const confirmPlacing = async () => {
    if (mine) {
      await persistPosition(draft.x, draft.y, draft.message || mine.message, draft.color, draft.anonymous, draft.design);
    } else {
      await commitDraft();
    }
    setPlacing(false);
  };

  const cancelPlacing = () => {
    setPlacing(false);
    if (mine) setDraft((d) => ({ ...d, x: mine.x, y: mine.y }));
    else setComposerOpen(true);
  };

  const commitDraft = async () => {
    if (!token) return;
    const message = draft.message.trim();
    if (message.length < 2) {
      setHint("Manca la dedica: scrivila in «Dedica pubblica», è il testo che si legge cliccando la pallina.");
      setFocusMessageKey((k) => k + 1);
      return;
    }
    setSaving(true);
    const out = await saveAlberoOrnament(token, {
      id: mine?.id || null,
      message,
      color: draft.color,
      x: draft.x,
      y: draft.y,
      anonymous: draft.anonymous,
      design: draft.design,
    });
    setSaving(false);
    if (!out.ok) {
      setHint(out.message);
      return;
    }
    mergeSavedOrnament(out.ornament);
    setComposerOpen(false);
  };

  const selectMine = (o: AlberoOrnament) => {
    setMine(o);
    setDraft({
      message: o.message,
      color: o.color,
      x: o.x,
      y: o.y,
      anonymous: Boolean(o.anonymous),
      design: o.design ? emptyAlberoDesign(o.design) : emptyAlberoDesign(),
    });
  };

  const startCreateAnother = () => {
    if (mineList.length >= ALBERO_MAX_PER_USER) {
      setHint(`Puoi appendere al massimo ${ALBERO_MAX_PER_USER} palline. Modifica o togli una di quelle che hai già.`);
      return;
    }
    setMine(null);
    setDraft({
      message: "",
      color: "gold",
      x: TREE_DEFAULT.x,
      y: TREE_DEFAULT.y,
      anonymous: false,
      design: emptyAlberoDesign(),
    });
    setComposerOpen(true);
  };

  const removeMine = async () => {
    if (!token || !mine?.id) return;
    const removedId = mine.id;
    setRemoving(true);
    const out = await deleteAlberoOrnament(token, removedId);
    setRemoving(false);
    if (!out.ok) {
      setHint(out.message);
      return;
    }
    const nextList = mineList.filter((o) => o.id !== removedId);
    setMineList(nextList);
    setOrnaments((list) => list.filter((o) => o.id !== removedId));
    const next = nextList[0] || null;
    setMine(next);
    setDraft(
      next
        ? {
            message: next.message,
            color: next.color,
            x: next.x,
            y: next.y,
            anonymous: Boolean(next.anonymous),
            design: next.design ? emptyAlberoDesign(next.design) : emptyAlberoDesign(),
          }
        : {
            message: "",
            color: "gold",
            x: TREE_DEFAULT.x,
            y: TREE_DEFAULT.y,
            anonymous: false,
            design: emptyAlberoDesign(),
          },
    );
    setComposerOpen(false);
    setPeek(null);
  };

  const toggleLikePeek = async () => {
    if (!token || !peek || peek.mine || liking) return;
    const id = peek.id;
    if (!id) return;
    setLiking(true);
    const out = await likeAlberoOrnament(token, id);
    setLiking(false);
    if (!out.ok) {
      if (typeof out.likesLeft === "number") setLikesLeft(out.likesLeft);
      setHint(out.message);
      return;
    }
    setLikesLeft(out.likesLeft);
    setPeek(out.ornament);
    setOrnaments((list) => list.map((o) => (o.id === out.ornament.id ? out.ornament : o)));
  };

  const ensurePeekShareCard = async (o: AlberoOrnament) => {
    const key = `${o.id}:${o.updatedAt || ""}:${o.design ? JSON.stringify(o.design).length : 0}`;
    if (shareCacheRef.current?.id === key) return shareCacheRef.current.card;
    if (shareCacheRef.current?.card.objectUrl) {
      try {
        URL.revokeObjectURL(shareCacheRef.current.card.objectUrl);
      } catch {
        /* ignore */
      }
    }
    const card = await renderAlberoBaubleShareCard(o);
    shareCacheRef.current = { id: key, card };
    return card;
  };

  const onSharePeek = async () => {
    if (!peek || sharing) return;
    setSharing(true);
    setHint("");
    try {
      const card = await ensurePeekShareCard(peek);
      const out = await shareAlberoBaubleCard(card, peek);
      if (out === "copied") setHint("Immagine copiata: Ctrl+V su Discord.");
      else if (out === "downloaded") setHint("Immagine salvata.");
      else if (out === "shared") setHint("Condivisa.");
    } catch {
      setHint("Non riesco a generare l’immagine della pallina.");
    } finally {
      setSharing(false);
    }
  };

  const onDownloadPeek = async () => {
    if (!peek || sharing) return;
    setSharing(true);
    setHint("");
    try {
      const card = await ensurePeekShareCard(peek);
      const out = await downloadAlberoBaubleCard(card);
      if (out === "downloaded") setHint("Pallina scaricata.");
    } catch {
      setHint("Download non riuscito.");
    } finally {
      setSharing(false);
    }
  };

  if (!ready) {
    return (
      <AlberoShell text="Accendiamo le luci…">
        <div className="flex justify-center py-16">
          <Loader2 className="size-6 animate-spin text-caramel" />
        </div>
      </AlberoShell>
    );
  }

  if (disabled) return null;

  if (error && !ornaments.length && !loading) {
    return (
      <AlberoShell title="Non disponibile" text={error}>
        <div className="rounded-[1.75rem] bg-ink/40 px-6 py-8 text-center ring-1 ring-crema/10">
          <p className="text-sm text-crema/55">{error}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-6 inline-flex min-h-11 items-center rounded-full bg-caramel/90 px-6 text-sm font-semibold text-espresso"
          >
            Riprova
          </button>
        </div>
      </AlberoShell>
    );
  }

  return (
    <>
      {/*
        Un riquadro arrotondato (come /wrapped), staccato dalla navbar e centrato in altezza.
        Telefono: titolo e tasto sopra, poi la scena 16:9. Computer: la scena riempie il riquadro,
        titolo e tasto in alto a sinistra sopra la foto.
      */}
      <section className="relative isolate w-full overflow-hidden bg-[#07040f] text-[#f3ecff]">
        <div data-albero-stage className="relative">
          <div
            ref={stageRef}
            className="relative h-[100dvh] min-h-[32rem] w-full touch-none select-none overflow-hidden"
            onPointerDown={onStagePointerDown}
            onContextMenu={(e) => e.preventDefault()}
          >
            <AlberoTree3D
              ref={treeRef}
              ornaments={ornaments}
              mine={
                mine ??
                (placing
                  ? {
                      id: "bozza",
                      userId: user?.id || "bozza",
                      displayName: viewerDisplayName || user?.global_name || user?.username || "Tu",
                      /* Stesso avatar server che salva l’API (non la foto profilo OAuth). */
                      avatarUrl: viewerAvatarUrl || (user ? avatarUrl(user, 128) : null),
                      message: draft.message,
                      color: draft.color,
                      x: draft.x,
                      y: draft.y,
                      anonymous: draft.anonymous,
                      mine: true,
                      updatedAt: null,
                      design: draft.design,
                    }
                  : null)
              }
              placing={placing}
              onPick={(p) => setDraft((d) => ({ ...d, x: p.x, y: p.y }))}
              draft={{
                x: draft.x,
                y: draft.y,
                color: draft.color,
                message: draft.message,
                anonymous: draft.anonymous,
                design: draft.design,
              }}
              baubleSize={baubleSize}
              showNicks={showNicks}
              peekId={peek?.id || null}
              dragging={dragging}
              mineBtnRef={mineBtnRef}
              onBaubleClick={(o) => {
                if (o.mine) selectMine(o);
                setPeek((cur) => (cur?.id === o.id ? null : o));
              }}
            />

            {/* computer: titolo e tasto in alto a sinistra, con un'ombra per leggerli sulla foto.
                Spariscono mentre leggi un desiderio (si proietta sul camino, proprio lì) o sposti la tua palla. */}
            <div
              className={cn(
                "pointer-events-none absolute inset-x-0 top-0 z-30 h-[55%] bg-gradient-to-b from-black/75 via-black/30 to-transparent transition-opacity duration-300 sm:inset-y-0 sm:right-auto sm:h-auto sm:w-[44%] sm:bg-gradient-to-r sm:from-black/70 sm:via-black/35",
                (peek || dragging || placing) && "opacity-0",
              )}
            />
            <div
              aria-hidden={Boolean(peek || dragging || placing)}
              className={cn(
                "pointer-events-none absolute left-0 top-0 z-30 max-w-xl px-5 pb-6 pt-20 transition-[opacity,transform] duration-300 sm:top-1/2 sm:-translate-y-1/2 sm:p-10 lg:p-14",
                (peek || dragging || placing) && "opacity-0 [&_button]:pointer-events-none",
              )}
            >
              <AlberoTitle count={ornaments.length} />
              <div className="mt-6 flex flex-wrap gap-3">
                {!token ? (
                  <button
                    type="button"
                    onClick={login}
                    className="pointer-events-auto inline-flex min-h-12 items-center gap-2 rounded-full bg-[#5865f2] px-6 text-sm font-bold text-white shadow-[0_12px_36px_-10px_rgba(0,0,0,0.65)] transition hover:-translate-y-0.5"
                  >
                    <LogIn className="size-4" /> Accedi con Discord
                  </button>
                ) : mineList.length < ALBERO_MAX_PER_USER ? (
                  <button
                    type="button"
                    onClick={() => {
                      if (mineList.length === 0) {
                        setDraft((d) => ({ ...d, x: TREE_DEFAULT.x, y: TREE_DEFAULT.y }));
                        setComposerOpen(true);
                      } else {
                        startCreateAnother();
                      }
                    }}
                    className="pointer-events-auto inline-flex min-h-12 items-center gap-2 rounded-full bg-[#5fe6ff] px-6 text-sm font-bold text-[#10091f] shadow-[0_14px_40px_-12px_rgba(95,230,255,0.65)] transition hover:-translate-y-0.5"
                  >
                    <Sparkles className="size-4" />
                    {mineList.length === 0 ? "Crea la tua pallina" : "Aggiungi un’altra pallina"}
                  </button>
                ) : null}
              </div>
            </div>

            {/* come muoversi */}
            <p
              className={cn(
                "pointer-events-none absolute bottom-5 left-5 z-30 hidden max-w-md text-[0.7rem] leading-snug text-[#f3ecff]/55 drop-shadow transition-opacity sm:block lg:bottom-7 lg:left-7",
                (peek || placing) && "opacity-0",
              )}
            >
              Trascina per girarti · tasto destro per spostarti · rotella per avvicinarti · doppio clic per andare lì
            </p>
            <p
              className={cn(
                "pointer-events-none absolute inset-x-0 bottom-[4.25rem] z-30 px-4 text-center text-[0.65rem] text-[#f3ecff]/55 drop-shadow transition-opacity sm:hidden",
                (peek || placing) && "opacity-0",
              )}
            >
              Un dito per girarti · due dita per spostarti e avvicinarti · doppio tocco per andare lì
            </p>

            <div
              data-vc-albero-toolbar="1"
              className="pointer-events-none absolute bottom-4 right-4 z-30 flex gap-2 sm:bottom-6 sm:right-6"
            >
              <button
                type="button"
                data-vc-albero-music="1"
                className={cn(
                  "pointer-events-auto inline-flex size-10 items-center justify-center rounded-full bg-black/45 text-[#f3ecff] ring-1 ring-white/15 backdrop-blur-md hover:bg-black/60",
                  musicOn && "bg-[#e255ff]/35 ring-[#e255ff]/40 text-white",
                )}
                aria-label={musicOn ? "Pausa musica" : "Play musica"}
                aria-pressed={musicOn}
                title={musicOn ? "Pausa" : "Musica"}
                onClick={() => {
                  const api = getVinylMusicApi();
                  api?.warm?.();
                  /* se volume a 0 (muto desktop) al play non si sente nulla */
                  if (api && api.volume < 0.05) api.setVolume(0.5);
                  if (api && !api.on) api.setPlaying(true);
                  else api?.toggle();
                }}
              >
                {musicOn ? <Pause className="size-4 fill-current" /> : <Play className="size-4 fill-current" />}
              </button>
              <button
                type="button"
                className="pointer-events-auto inline-flex size-10 items-center justify-center rounded-full bg-black/45 text-[#f3ecff] ring-1 ring-white/15 backdrop-blur-md hover:bg-black/60"
                aria-label="Avvicinati"
                onClick={() => treeRef.current?.zoom(0.75)}
              >
                <Plus className="size-4" />
              </button>
              <button
                type="button"
                className="pointer-events-auto inline-flex size-10 items-center justify-center rounded-full bg-black/45 text-[#f3ecff] ring-1 ring-white/15 backdrop-blur-md hover:bg-black/60"
                aria-label="Allontanati"
                onClick={() => treeRef.current?.zoom(1.33)}
              >
                <Minus className="size-4" />
              </button>
              <button
                type="button"
                className="pointer-events-auto inline-flex size-10 items-center justify-center rounded-full bg-black/45 text-[#f3ecff] ring-1 ring-white/15 backdrop-blur-md hover:bg-black/60"
                aria-label="Ruota a sinistra"
                onClick={() => treeRef.current?.nudgeYaw(-0.45)}
              >
                <ChevronLeft className="size-4" />
              </button>
              <button
                type="button"
                className="pointer-events-auto inline-flex size-10 items-center justify-center rounded-full bg-black/45 text-[#f3ecff] ring-1 ring-white/15 backdrop-blur-md hover:bg-black/60"
                aria-label="Ruota a destra"
                onClick={() => treeRef.current?.nudgeYaw(0.45)}
              >
                <ChevronRight className="size-4" />
              </button>
              <button
                type="button"
                className="pointer-events-auto inline-flex size-10 items-center justify-center rounded-full bg-black/45 text-[#f3ecff] ring-1 ring-white/15 backdrop-blur-md hover:bg-black/60"
                aria-label="Torna all’albero"
                onClick={() => treeRef.current?.recenter()}
              >
                <TreePine className="size-4" />
              </button>
              <button
                type="button"
                className="pointer-events-auto inline-flex size-10 items-center justify-center rounded-full bg-black/45 text-[#f3ecff] ring-1 ring-white/15 backdrop-blur-md hover:bg-black/60"
                aria-label="Schermo intero"
                onClick={() => {
                  const el = stageRef.current;
                  if (!el) return;
                  if (document.fullscreenElement) void document.exitFullscreen();
                  else void el.requestFullscreen?.();
                }}
              >
                <Expand className="size-4" />
              </button>
            </div>

            {/* Pallina in primo piano: la camera ci vola davanti, qui il nome e la dedica */}
            <AnimatePresence>
              {peek ? (
                <div
                  key={peek.id || peek.userId}
                  className="pointer-events-none absolute inset-x-3 bottom-3 z-40 sm:inset-x-auto sm:bottom-auto sm:right-[5%] sm:top-1/2 sm:w-[min(24rem,36%)] sm:-translate-y-1/2"
                >
                  <motion.div
                    role="dialog"
                    aria-label={`Pallina di ${peek.anonymous ? "Anonimo" : peek.displayName}`}
                    initial={{ opacity: 0, y: 18 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 12 }}
                    transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1], delay: 0.18 }}
                    className="pointer-events-auto relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#1d1030]/90 via-[#150b22]/85 to-[#0c0614]/90 p-5 shadow-[0_30px_80px_-30px_rgba(0,0,0,0.9)] ring-1 ring-white/10 backdrop-blur-xl sm:p-8"
                  >
                    <span className="pointer-events-none absolute -right-16 -top-16 size-48 rounded-full bg-[#ffb468]/15 blur-3xl" aria-hidden />
                    <span className="pointer-events-none absolute -bottom-20 -left-10 size-48 rounded-full bg-[#9a5cff]/15 blur-3xl" aria-hidden />
                    <p className="relative text-[0.62rem] font-bold uppercase tracking-[0.28em] text-[#ffcf8a]/80">Appesa all’albero</p>
                    <h2 className="relative mt-2 font-display text-2xl leading-tight text-[#f3ecff] sm:text-4xl">
                      La pallina di <span className="italic text-[#ffd7a0]">{peek.anonymous ? "Anonimo" : peek.displayName}</span>
                    </h2>
                    <p className="relative mt-3 max-h-[22vh] overflow-y-auto whitespace-pre-line text-[0.9rem] sm:mt-4 sm:max-h-[40vh] sm:text-[0.95rem] leading-relaxed text-[#f3ecff]/80">
                      {peek.message}
                    </p>
                    <div className="relative mt-5 flex flex-wrap items-center gap-2">
                      {!peek.mine && token ? (
                        <button
                          type="button"
                          disabled={liking || (!peek.likedByMe && likesLeft <= 0)}
                          onClick={() => void toggleLikePeek()}
                          className={cn(
                            "inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-semibold ring-1 transition disabled:opacity-50",
                            peek.likedByMe
                              ? "bg-[#ff6b8a]/20 text-[#ffb3c1] ring-[#ff6b8a]/35 hover:bg-[#ff6b8a]/30"
                              : "bg-white/10 text-[#f3ecff] ring-white/15 hover:bg-white/15",
                          )}
                          title={
                            peek.likedByMe
                              ? "Togli mi piace"
                              : likesLeft <= 0
                                ? `Hai già usato i tuoi ${ALBERO_MAX_LIKES} mi piace`
                                : `Mi piace · te ne restano ${likesLeft}`
                          }
                        >
                          <Heart className={cn("size-3.5", peek.likedByMe && "fill-current")} />
                          {peek.likeCount || 0}
                          {!peek.likedByMe && likesLeft > 0 ? (
                            <span className="text-[0.65rem] font-medium text-[#f3ecff]/55">· {likesLeft} rimasti</span>
                          ) : null}
                        </button>
                      ) : (
                        <span className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white/5 px-3 text-xs font-semibold text-[#f3ecff]/65 ring-1 ring-white/10">
                          <Heart className="size-3.5" /> {peek.likeCount || 0}
                        </span>
                      )}
                      <button
                        type="button"
                        disabled={sharing}
                        onClick={() => void onSharePeek()}
                        className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white/10 px-4 text-xs font-semibold text-[#f3ecff] ring-1 ring-white/15 transition hover:bg-white/15 disabled:opacity-50"
                      >
                        {sharing ? <Loader2 className="size-3.5 animate-spin" /> : <Share2 className="size-3.5" />}
                        Condividi
                      </button>
                      <button
                        type="button"
                        disabled={sharing}
                        onClick={() => void onDownloadPeek()}
                        className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white/10 px-4 text-xs font-semibold text-[#f3ecff] ring-1 ring-white/15 transition hover:bg-white/15 disabled:opacity-50"
                      >
                        {sharing ? <Loader2 className="size-3.5 animate-spin" /> : <Download className="size-3.5" />}
                        Scarica
                      </button>
                    </div>
                    {peek.mine ? (
                      <div className="relative mt-4 flex flex-wrap gap-2">
                        <button
                          type="button"
                          className="inline-flex h-9 items-center rounded-full bg-white/10 px-4 text-xs font-semibold text-[#f3ecff] ring-1 ring-white/15 transition hover:bg-white/15"
                          onClick={() => {
                            selectMine(peek);
                            setPeek(null);
                            setComposerOpen(true);
                          }}
                        >
                          Modifica
                        </button>
                        <button
                          type="button"
                          className="inline-flex h-9 items-center rounded-full bg-white/10 px-4 text-xs font-semibold text-[#f3ecff] ring-1 ring-white/15 transition hover:bg-white/15"
                          onClick={() => {
                            selectMine(peek);
                            setPeek(null);
                            setPlacing(true);
                          }}
                        >
                          Sposta su un altro ramo
                        </button>
                        <button
                          type="button"
                          className="inline-flex h-9 items-center rounded-full px-4 text-xs font-semibold text-red-300/85 ring-1 ring-red-300/25 transition hover:bg-red-400/10"
                          disabled={removing}
                          onClick={() => void removeMine()}
                        >
                          Rimuovi
                        </button>
                      </div>
                    ) : null}
                    <button
                      type="button"
                      aria-label="Chiudi"
                      onClick={() => setPeek(null)}
                      className="absolute right-4 top-4 inline-flex size-8 items-center justify-center rounded-full bg-white/5 text-[#f3ecff]/70 ring-1 ring-white/10 transition hover:bg-white/10"
                    >
                      <X className="size-3.5" />
                    </button>
                  </motion.div>
                </div>
              ) : null}
            </AnimatePresence>

            {/* Scelta del ramo */}
            <AnimatePresence>
              {placing ? (
                <motion.div
                  key="scegli-ramo"
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 10 }}
                  transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                  className="pointer-events-none absolute inset-x-0 bottom-20 z-40 flex justify-center px-3 sm:bottom-6"
                >
                  <div className="pointer-events-auto flex max-w-full flex-col items-center gap-3 rounded-2xl bg-[#140b1f]/85 px-4 py-3 shadow-[0_20px_60px_-25px_rgba(0,0,0,0.9)] ring-1 ring-white/10 backdrop-blur-xl sm:flex-row sm:gap-4">
                    <p className="flex items-center gap-2 text-center text-xs text-[#f3ecff]/80">
                      <TreePine className="size-4 shrink-0 text-[#7cffb0]" />
                      Fai clic o tocca un ramo per appendere la pallina.
                    </p>
                    <div className="flex flex-wrap justify-center gap-2">
                      <button
                        type="button"
                        onClick={cancelPlacing}
                        className="inline-flex h-9 items-center rounded-full bg-white/10 px-3.5 text-xs font-semibold text-[#f3ecff] ring-1 ring-white/15 transition hover:bg-white/15"
                      >
                        {mine ? "Annulla" : "Torna all’editor"}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const spot = treeRef.current?.frontSpot();
                          if (spot) setDraft((d) => ({ ...d, x: spot.x, y: spot.y }));
                        }}
                        className="inline-flex h-9 items-center rounded-full bg-white/10 px-3.5 text-xs font-semibold text-[#f3ecff] ring-1 ring-white/15 transition hover:bg-white/15"
                      >
                        Scegli un ramo davanti
                      </button>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void confirmPlacing()}
                        className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#5fe6ff] px-4 text-xs font-bold text-[#10091f] shadow-[0_10px_30px_-10px_rgba(95,230,255,0.7)] transition hover:brightness-105 disabled:opacity-60"
                      >
                        {saving ? <Loader2 className="size-3.5 animate-spin" /> : <Sparkles className="size-3.5" />}
                        {mine ? "Conferma il nuovo ramo" : "Conferma e appendi"}
                      </button>
                    </div>
                  </div>
                </motion.div>
              ) : null}
            </AnimatePresence>
            {hint && (placing || !composerOpen) ? (
              <p className="pointer-events-none absolute inset-x-0 top-24 z-40 text-center text-sm font-semibold text-[#ffd7a0] drop-shadow">
                {hint}
              </p>
            ) : null}
          </div>
        </div>
      </section>


      <AlberoBaubleEditor
        open={composerOpen}
        draft={{
          message: draft.message,
          color: draft.color,
          anonymous: draft.anonymous,
          design: draft.design,
        }}
        displayName={viewerDisplayName || mine?.displayName || user?.global_name || user?.username || "Tu"}
        avatarUrl={viewerAvatarUrl || mine?.avatarUrl || (user ? avatarUrl(user, 128) : null)}
        saving={saving}
        removing={removing}
        isUpdate={Boolean(mine)}
        onChange={(next) => {
          if (hint && next.message.trim().length >= 2) setHint("");
          setDraft((d) => ({
            ...d,
            message: next.message,
            color: next.color,
            anonymous: next.anonymous,
            design: next.design,
          }));
        }}
        onClose={() => setComposerOpen(false)}
        onSave={() => (mine ? void commitDraft() : startPlacing())}
        onRemove={() => void removeMine()}
        hint={composerOpen ? hint : ""}
        focusMessageKey={focusMessageKey}
      />
    </>
  );
}

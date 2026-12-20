"use client";

import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { AlberoBauble } from "@/components/albero/AlberoBauble";
import { buildAlberoWorld, type AlberoHook } from "@/components/albero/alberoWorld";
import { assignHooks, hash01, hookIndexFor, mediaForHook } from "@/components/albero/alberoHooks";
import type { AlberoColor, AlberoDesign, AlberoOrnament } from "@/lib/albero";

export type AlberoTree3DHandle = {
  hitMedia: (clientX: number, clientY: number) => { x: number; y: number } | null;
  recenter: () => void;
  nudgeYaw: (delta: number) => void;
  /** un ramo libero ben visibile davanti alla camera (x,y da salvare) */
  frontSpot: () => { x: number; y: number } | null;
  /** avvicina (<1) o allontana (>1) */
  zoom: (factor: number) => void;
};

type Props = {
  ornaments: AlberoOrnament[];
  mine: AlberoOrnament | null;
  draft: { x: number; y: number; color: AlberoColor; message: string; anonymous: boolean; design: AlberoDesign };
  baubleSize: number;
  showNicks: boolean;
  peekId?: string | null;
  /** scelta del ramo: clic sull'albero = appendi qui */
  placing?: boolean;
  onPick?: (pos: { x: number; y: number }) => void;
  cine?: boolean;
  onCineDone?: () => void;
  onBaubleClick?: (o: AlberoOrnament) => void;
  /* compatibilità con la versione a trascinamento */
  dragging?: boolean;
  onMinePointerDown?: (e: React.PointerEvent<HTMLButtonElement>) => void;
  mineBtnRef?: React.Ref<HTMLButtonElement>;
};

const CINE_KEY = "vc-albero-cine-v1";
/* camera: gira attorno a un punto (all'inizio l'albero), che si può spostare per la stanza */
const HOME = { yaw: 0.02, pitch: -0.08, dist: 6.2, tx: 0, ty: 2.6, tz: 0 };
const PITCH_MIN = -0.45;
const PITCH_MAX = 1.25;
const DIST_MIN = 0.9;
const DIST_MAX = 7.6;
const ROOM_IN = 7.85;
/* le palline si disegnano grandi e si rimpiccioliscono: nitide anche da vicino */
const BASE = 160;
/* diametro "vero" della pallina nella stanza, per la prospettiva */
const WORLD_D = 0.3;
const FOV = 48;

const CAP_SEAT: Record<string, { top: number; lift: number }> = {
  sfera: { top: 0.18, lift: -0.74 },
  goccia: { top: 0.18, lift: -0.74 },
  diamante: { top: 0.18, lift: -0.74 },
  stella: { top: 0.18, lift: -0.74 },
  cuore: { top: 0.4, lift: -0.68 },
};

/** distanza (px, a grandezza BASE) dal bordo alto della pallina all'anello del cappuccio */
function ringOffset(design?: AlberoDesign | null) {
  const seat = CAP_SEAT[design?.shape || "sfera"] || CAP_SEAT.sfera;
  const capW = Math.min(44, Math.max(14.4, BASE * 0.23));
  const capH = capW * (46 / 40);
  const ring = seat.top * BASE + seat.lift * capH + (6 / 46) * capH;
  const bs = design?.baubleScale || 1;
  return BASE / 2 + (ring - BASE / 2) * bs;
}

function wantsReducedMotion() {
  if (typeof window === "undefined") return true;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

type Item = { o: AlberoOrnament; id: string; x: number; y: number; isMine: boolean };

export const AlberoTree3D = forwardRef<AlberoTree3DHandle, Props>(function AlberoTree3D(
  { ornaments, mine, draft, baubleSize, showNicks, peekId, placing, onPick, cine = true, onCineDone, onBaubleClick, mineBtnRef },
  ref,
) {
  const hostRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const hitRef = useRef<(cx: number, cy: number) => { x: number; y: number } | null>(() => null);
  const frontRef = useRef<() => { x: number; y: number } | null>(() => null);
  const itemsRef = useRef<Item[]>([]);
  const elsRef = useRef(new Map<string, HTMLDivElement>());
  const nickRef = useRef(new Map<string, HTMLSpanElement>());
  const peekRef = useRef<string | null>(null);
  const placingRef = useRef(false);
  const onPickRef = useRef(onPick);
  const sizeRef = useRef(baubleSize);
  const showNicksRef = useRef(showNicks);
  const [cineOn, setCineOn] = useState(false);
  const [cineText, setCineText] = useState("Natale · Vinili");
  const [webglOk, setWebglOk] = useState(true);
  const camRef = useRef({ ...HOME, intro: 1 });
  const skipCineRef = useRef<() => void>(() => {});
  const cineTextRef = useRef("Natale · Vinili");

  /* elenco palline: le tue restano; quella in bozza (mine) segue draft */
  const items: Item[] = [];
  const activeMineId = mine?.id || "";
  for (const o of ornaments) {
    if (activeMineId && o.id === activeMineId) continue;
    items.push({ o, id: o.id || o.userId, x: o.x, y: o.y, isMine: Boolean(o.mine) });
  }
  if (mine) {
    const mineView: AlberoOrnament = {
      ...mine,
      color: draft.color,
      message: draft.message || mine.message,
      anonymous: draft.anonymous,
      displayName: draft.anonymous ? "Anonimo" : mine.displayName,
      avatarUrl: draft.anonymous ? null : mine.avatarUrl,
      design: draft.design,
    };
    items.push({
      o: mineView,
      id: mineView.id || mineView.userId || "mine",
      x: draft.x,
      y: draft.y,
      isMine: true,
    });
  } else if (placing) {
    /* bozza nuova non ancora salvata */
    items.push({
      o: {
        id: "bozza",
        userId: "bozza",
        displayName: "Tu",
        avatarUrl: null,
        message: draft.message,
        color: draft.color,
        x: draft.x,
        y: draft.y,
        anonymous: draft.anonymous,
        mine: true,
        updatedAt: null,
        design: draft.design,
      },
      id: "bozza",
      x: draft.x,
      y: draft.y,
      isMine: true,
    });
  }
  itemsRef.current = items;
  peekRef.current = peekId || null;
  placingRef.current = Boolean(placing);
  onPickRef.current = onPick;
  sizeRef.current = baubleSize;
  showNicksRef.current = showNicks;

  useImperativeHandle(ref, () => ({
    hitMedia: (clientX, clientY) => hitRef.current(clientX, clientY),
    recenter: () => {
      Object.assign(camRef.current, HOME);
    },
    nudgeYaw: (delta) => {
      camRef.current.yaw += delta;
    },
    frontSpot: () => frontRef.current(),
    zoom: (factor) => {
      const c = camRef.current;
      c.dist = Math.min(DIST_MAX, Math.max(DIST_MIN, c.dist * factor));
    },
  }));

  const finishCine = useCallback(() => {
    setCineOn(false);
    camRef.current.intro = 0;
    try {
      sessionStorage.setItem(CINE_KEY, "1");
    } catch {
      /* ignore */
    }
    onCineDone?.();
  }, [onCineDone]);

  useEffect(() => {
    skipCineRef.current = finishCine;
  }, [finishCine]);

  useEffect(() => {
    const host = hostRef.current;
    const canvas = canvasRef.current;
    if (!host || !canvas) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: "high-performance" });
    } catch {
      setWebglOk(false);
      return;
    }
    const compact = host.clientWidth < 700;
    const reduced = wantsReducedMotion();
    let dpr = Math.min(1.5, window.devicePixelRatio || 1);
    renderer.setPixelRatio(dpr);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    /* Ombre dopo la prima paint: costose e non servono all’ingresso. */
    renderer.shadowMap.enabled = false;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.shadowMap.autoUpdate = false;

    const world = buildAlberoWorld({ compact, reduced, anisotropy: Math.min(4, renderer.capabilities.getMaxAnisotropy()) });
    const { scene, hitCone, occluder } = world;
    const hooks: AlberoHook[] = world.hooks;

    const camera = new THREE.PerspectiveCamera(FOV, 1, 0.08, 60);
    const clock = new THREE.Clock();
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const pv = new THREE.Vector3();
    const pv2 = new THREE.Vector3();
    const tmp = new THREE.Vector3();
    const dir = new THREE.Vector3();

    /* fili dorati: ramo → anello della pallina */
    const MAX_THREADS = 400;
    const threadPos = new Float32Array(MAX_THREADS * 6);
    const threadGeo = new THREE.BufferGeometry();
    threadGeo.setAttribute("position", new THREE.BufferAttribute(threadPos, 3));
    threadGeo.setDrawRange(0, 0);
    const threads = new THREE.LineSegments(threadGeo, new THREE.LineBasicMaterial({ color: 0xe2c27a, transparent: true, opacity: 0.85 }));
    threads.frustumCulled = false;
    scene.add(threads);

    let seenCine = false;
    try {
      seenCine = sessionStorage.getItem(CINE_KEY) === "1";
    } catch {
      seenCine = false;
    }
    const playCine = Boolean(cine) && !reduced && !seenCine;
    setCineOn(playCine);
    camRef.current.intro = playCine ? 1 : 0;
    world.setLightsOn(playCine ? 0 : 1);

    let W = 1;
    let H = 1;
    let wide = false;

    /* Prima frame senza PMREM/bloom (partono dopo, così la cinematica parte subito). */
    let composer: EffectComposer | null = null;
    let bloom: UnrealBloomPass | null = null;
    let envRT: THREE.WebGLRenderTarget | null = null;
    let fxReady = false;
    const armFx = () => {
      if (fxReady) return;
      fxReady = true;
      try {
        const pmrem = new THREE.PMREMGenerator(renderer);
        envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
        scene.environment = envRT.texture;
        scene.environmentIntensity = 0.22;
        pmrem.dispose();
      } catch {
        /* niente */
      }
      try {
        const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 0 });
        composer = new EffectComposer(renderer, rt);
        composer.addPass(new RenderPass(scene, camera));
        bloom = new UnrealBloomPass(new THREE.Vector2(Math.max(1, W / 2), Math.max(1, H / 2)), compact ? 0.7 : 0.85, 0.55, 1.05);
        composer.addPass(bloom);
        composer.addPass(new OutputPass());
        composer.setSize(W, H);
      } catch {
        composer = null;
        bloom = null;
      }
    };
    const fxTimer = window.setTimeout(armFx, playCine ? 900 : 120);
    const shadowTimer = window.setTimeout(() => {
      if (reduced) return;
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.needsUpdate = true;
    }, playCine ? 1600 : 400);

    const size = () => {
      W = Math.max(1, host.clientWidth);
      H = Math.max(1, host.clientHeight);
      wide = W >= 640 && W / H > 1.25;
      renderer.setSize(W, H, false);
      composer?.setSize(W, H);
      bloom?.resolution.set(Math.round(W / 2), Math.round(H / 2));
      camera.aspect = W / H;
      /* telefono in verticale: obiettivo più largo, l'albero ci sta tutto */
      camera.fov = W / H < 0.9 ? 76 : FOV;
      camera.updateProjectionMatrix();
    };
    size();
    const ro = new ResizeObserver(size);
    ro.observe(host);

    /* inquadratura: su computer il titolo sta a sinistra, quando leggi la scheda sta a destra */
    const applyViewOffset = (focusK: number) => {
      const base = wide ? -0.13 : 0;
      const focus = wide ? 0.2 : 0;
      const sx = base + (focus - base) * focusK;
      const sy = wide ? 0 : W / H < 0.9 ? -0.2 + 0.4 * focusK : 0.2 * focusK;
      if (Math.abs(sx) < 1e-4 && Math.abs(sy) < 1e-4) camera.clearViewOffset();
      else camera.setViewOffset(W, H, sx * W, sy * H, W, H);
    };

    hitRef.current = (clientX, clientY) => {
      const r = canvas.getBoundingClientRect();
      pointer.x = ((clientX - r.left) / r.width) * 2 - 1;
      pointer.y = -((clientY - r.top) / r.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObject(hitCone, false);
      if (!hits.length) return null;
      const p = hits[0].point;
      return { x: ((Math.atan2(p.x, p.z) / (Math.PI * 2) + 0.5) % 1 + 1) % 1, y: 0.16 + Math.min(1, Math.max(0, 1 - (p.y - 0.22) / 4.35)) * 0.56 };
    };

    /* ganci già occupati dagli altri (la mia pallina esclusa) */
    let hookMap = new Map<string, number>();
    let hookKey = "";
    const refreshHooks = () => {
      const others = itemsRef.current.filter((it) => !it.isMine);
      const key = others.map((it) => `${it.id}:${it.x.toFixed(4)}:${it.y.toFixed(4)}`).join("|");
      if (key === hookKey) return;
      hookKey = key;
      hookMap = assignHooks(hooks, others);
    };
    const takenByOthers = () => new Set(hookMap.values());

    /* clic sull'albero mentre scegli: il gancio libero più vicino, che si può salvare */
    const pickAt = (clientX: number, clientY: number) => {
      const hit = hitRef.current(clientX, clientY);
      if (!hit) return null;
      refreshHooks();
      const taken = takenByOthers();
      for (let tries = 0; tries < 40; tries++) {
        const i = hookIndexFor(hooks, hit.x, hit.y, taken);
        if (i < 0) return null;
        const m = mediaForHook(hooks, i);
        if (m) return m;
        taken.add(i);
      }
      return null;
    };

    frontRef.current = () => {
      refreshHooks();
      const taken = takenByOthers();
      const cands: number[] = [];
      for (let i = 0; i < hooks.length; i++) {
        if (taken.has(i)) continue;
        const h = hooks[i];
        if (h.p.y < 0.9 || h.p.y > 3.9) continue;
        tmp.set(h.p.x, 0, h.p.z).normalize();
        dir.copy(camera.position).sub(h.p).setY(0).normalize();
        if (tmp.dot(dir) < 0.8) continue;
        if (mediaForHook(hooks, i)) cands.push(i);
      }
      if (!cands.length) return null;
      return mediaForHook(hooks, cands[Math.floor(Math.random() * cands.length)]);
    };

    /* ── comandi: girare, spostarsi, avvicinarsi, doppio clic per andare lì ── */
    const pointers = new Map<number, { x: number; y: number }>();
    let mode: "none" | "orbit" | "pan" | "pinch" = "none";
    let downX = 0;
    let downY = 0;
    let moved = 0;
    let pinchD = 0;
    let pinchMx = 0;
    let pinchMy = 0;
    let lastTap = 0;
    let lastTapX = 0;
    let lastTapY = 0;
    const clampTarget = () => {
      const c = camRef.current;
      c.tx = Math.min(ROOM_IN - 0.6, Math.max(-ROOM_IN + 0.6, c.tx));
      c.tz = Math.min(ROOM_IN - 0.6, Math.max(-ROOM_IN + 0.6, c.tz));
      c.ty = Math.min(4.8, Math.max(0.3, c.ty));
    };
    const panBy = (dx: number, dy: number) => {
      const c = camRef.current;
      const k = Math.max(0.6, c.dist) * 0.0017;
      const cy = Math.cos(c.yaw);
      const sy = Math.sin(c.yaw);
      /* trascini la stanza: destra/sinistra di lato, su/giù avanti/indietro */
      c.tx -= cy * dx * k;
      c.tz += sy * dx * k;
      c.tx -= sy * dy * k;
      c.tz -= cy * dy * k;
      clampTarget();
    };
    /* doppio clic / doppio tocco: la camera va a guardare quel punto da vicino */
    const solids: THREE.Object3D[] = [];
    scene.traverse((o) => {
      const m = o as THREE.Mesh;
      const mat = m.material as THREE.Material | THREE.Material[] | undefined;
      if (!m.isMesh || !mat) return;
      const first = Array.isArray(mat) ? mat[0] : mat;
      if (first && first.visible !== false && !(first as THREE.Material).transparent) solids.push(m);
    });
    const flyTo = (clientX: number, clientY: number) => {
      const r = canvas.getBoundingClientRect();
      pointer.x = ((clientX - r.left) / r.width) * 2 - 1;
      pointer.y = -((clientY - r.top) / r.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(solids, false);
      if (!hits.length) return;
      const p = hits[0].point;
      const c = camRef.current;
      c.tx = p.x;
      c.tz = p.z;
      c.ty = Math.max(0.35, p.y);
      clampTarget();
      c.dist = Math.min(c.dist, 2.4);
      c.pitch = Math.max(c.pitch, 0.05);
    };
    const onDown = (e: PointerEvent) => {
      if (camRef.current.intro > 0.2) return;
      if ((e.target as HTMLElement).closest("[data-albero-bauble]")) return;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        /* ignore */
      }
      if (pointers.size === 2) {
        const [p1, p2] = [...pointers.values()];
        mode = "pinch";
        pinchD = Math.hypot(p1.x - p2.x, p1.y - p2.y);
        pinchMx = (p1.x + p2.x) / 2;
        pinchMy = (p1.y + p2.y) / 2;
        moved = 99;
        return;
      }
      mode = e.button === 2 || e.button === 1 || e.shiftKey || e.ctrlKey ? "pan" : "orbit";
      downX = e.clientX;
      downY = e.clientY;
      moved = 0;
    };
    const onMove = (e: PointerEvent) => {
      const prev = pointers.get(e.pointerId);
      if (!prev) return;
      const dx = e.clientX - prev.x;
      const dy = e.clientY - prev.y;
      prev.x = e.clientX;
      prev.y = e.clientY;
      if (peekRef.current) return;
      const c = camRef.current;
      if (mode === "pinch" && pointers.size >= 2) {
        const [p1, p2] = [...pointers.values()];
        const d = Math.hypot(p1.x - p2.x, p1.y - p2.y);
        const mx = (p1.x + p2.x) / 2;
        const my = (p1.y + p2.y) / 2;
        if (pinchD > 0 && d > 0) c.dist = Math.min(DIST_MAX, Math.max(DIST_MIN, c.dist * (pinchD / d)));
        panBy(mx - pinchMx, my - pinchMy);
        pinchD = d;
        pinchMx = mx;
        pinchMy = my;
        return;
      }
      moved = Math.max(moved, Math.hypot(e.clientX - downX, e.clientY - downY));
      if (mode === "orbit") {
        c.yaw -= dx * 0.005;
        c.pitch = Math.min(PITCH_MAX, Math.max(PITCH_MIN, c.pitch + dy * 0.004));
      } else if (mode === "pan") {
        panBy(dx, dy);
      }
    };
    const onUp = (e: PointerEvent) => {
      if (!pointers.has(e.pointerId)) return;
      pointers.delete(e.pointerId);
      const wasMode = mode;
      if (pointers.size === 0) mode = "none";
      else if (pointers.size === 1) {
        /* da due dita a una: continua a girare senza salti */
        mode = "orbit";
        moved = 99;
      }
      if (wasMode !== "orbit" || moved >= 7) return;
      if (placingRef.current) {
        const m = pickAt(e.clientX, e.clientY);
        if (m) onPickRef.current?.(m);
        return;
      }
      /* doppio tocco sul telefono */
      const now = performance.now();
      if (e.pointerType !== "mouse" && now - lastTap < 320 && Math.hypot(e.clientX - lastTapX, e.clientY - lastTapY) < 30) {
        lastTap = 0;
        flyTo(e.clientX, e.clientY);
        return;
      }
      lastTap = now;
      lastTapX = e.clientX;
      lastTapY = e.clientY;
    };
    const onCancel = (e: PointerEvent) => {
      pointers.delete(e.pointerId);
      if (pointers.size === 0) mode = "none";
    };
    const onWheel = (e: WheelEvent) => {
      if (camRef.current.intro > 0.2 || peekRef.current) return;
      e.preventDefault();
      const c = camRef.current;
      c.dist = Math.min(DIST_MAX, Math.max(DIST_MIN, c.dist * Math.exp(e.deltaY * 0.0012)));
    };
    const onDbl = (e: MouseEvent) => {
      if (camRef.current.intro > 0.2 || peekRef.current || placingRef.current) return;
      flyTo(e.clientX, e.clientY);
    };
    const onMenu = (e: Event) => e.preventDefault();
    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerup", onUp);
    canvas.addEventListener("pointercancel", onCancel);
    canvas.addEventListener("wheel", onWheel, { passive: false });
    canvas.addEventListener("dblclick", onDbl);
    canvas.addEventListener("contextmenu", onMenu);

    /* niente disegno quando la scheda è nascosta o la scena è fuori schermo */
    let visible = true;
    const io = new IntersectionObserver((entries) => {
      visible = entries.some((en) => en.isIntersecting);
    });
    io.observe(host);

    let cineT = 0;
    let raf = 0;
    let smoothYaw = camRef.current.yaw;
    let smoothPitch = camRef.current.pitch;
    let smoothDist = camRef.current.dist;
    const smoothT = new THREE.Vector3(camRef.current.tx, camRef.current.ty, camRef.current.tz);
    const orbitFor = (yaw: number, p: number, d: number, tgt: THREE.Vector3, out: THREE.Vector3) => {
      out.set(tgt.x + Math.sin(yaw) * Math.cos(p) * d, tgt.y + Math.sin(p) * d, tgt.z + Math.cos(yaw) * Math.cos(p) * d);
      /* la camera resta dentro la stanza */
      out.x = Math.min(ROOM_IN, Math.max(-ROOM_IN, out.x));
      out.z = Math.min(ROOM_IN, Math.max(-ROOM_IN, out.z));
      out.y = Math.min(6.0, Math.max(0.15, out.y));
      return out;
    };
    const cineStart = new THREE.Vector3(Math.sin(-0.85) * 1.6, 0.55, Math.cos(-0.85) * 1.6);
    const cineEnd = orbitFor(HOME.yaw, HOME.pitch, HOME.dist, new THREE.Vector3(HOME.tx, HOME.ty, HOME.tz), new THREE.Vector3());
    /* volo verso la pallina che stai leggendo */
    let focusK = 0;
    const focusPos = new THREE.Vector3();
    const focusLook = new THREE.Vector3();
    const orbitPos = new THREE.Vector3();
    const orbitLook = new THREE.Vector3(0, 2.6, 0);
    const lookNow = new THREE.Vector3(0, 2.6, 0);
    const centers = new Map<string, THREE.Vector3>();

    let perfFrames = 0;
    let perfTime = 0;
    let perfChecks = 0;

    const placeBaubles = (t: number) => {
      refreshHooks();
      const list = itemsRef.current;
      const els = elsRef.current;
      const nicks = nickRef.current;
      const pxPerUnit = H / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
      const worldD = WORLD_D * (sizeRef.current / 34);
      let n = 0;
      const takenMine = takenByOthers();
      for (const it of list) {
        const el = els.get(it.id);
        let hi = it.isMine ? hookIndexFor(hooks, it.x, it.y, takenMine) : hookMap.get(it.id) ?? -1;
        if (hi < 0 && it.isMine) hi = hookIndexFor(hooks, it.x, it.y);
        const h = hooks[hi];
        if (!h || !el) {
          if (el) el.style.opacity = "0";
          continue;
        }
        /* filo che oscilla piano */
        const seed = hash01(it.id);
        const L = 0.07 + seed * 0.05;
        const sway = (reduced ? 0 : Math.sin(t * (0.8 + seed * 0.5) + seed * 20) * 0.07) * (peekRef.current === it.id ? 0.3 : 1);
        const sideX = Math.cos(h.a);
        const sideZ = -Math.sin(h.a);
        const ex = h.p.x + sideX * Math.sin(sway) * L;
        const ey = h.p.y - Math.cos(sway) * L;
        const ez = h.p.z + sideZ * Math.sin(sway) * L;
        if (n < MAX_THREADS) {
          threadPos.set([h.p.x, h.p.y, h.p.z, ex, ey, ez], n * 6);
          n++;
        }
        /* centro della pallina e quanto è grande sullo schermo */
        const cx = ex + sideX * Math.sin(sway) * worldD * 0.5;
        const cy = ey - worldD * 0.5;
        const cz = ez + sideZ * Math.sin(sway) * worldD * 0.5;
        let c = centers.get(it.id);
        if (!c) {
          c = new THREE.Vector3();
          centers.set(it.id, c);
        }
        c.set(cx, cy, cz);
        pv.set(ex, ey, ez).project(camera);
        pv2.set(cx, cy, cz).project(camera);
        const dist = camera.position.distanceTo(c);
        const px = (worldD * pxPerUnit) / Math.max(0.2, dist);
        const k = px / BASE;
        const sxp = (pv.x * 0.5 + 0.5) * W;
        const syp = (-pv.y * 0.5 + 0.5) * H;
        const cxp = (pv2.x * 0.5 + 0.5) * W;
        const cyp = (-pv2.y * 0.5 + 0.5) * H;
        const rot = (-Math.atan2(cxp - sxp, cyp - syp) * 180) / Math.PI;
        /* dietro l'albero? allora non si vede e non si clicca */
        dir.copy(c).sub(camera.position).normalize();
        raycaster.set(camera.position, dir);
        raycaster.far = dist;
        const hit = raycaster.intersectObject(occluder, false);
        raycaster.far = Infinity;
        const hidden = pv.z > 1 || (hit.length > 0 && hit[0].distance < dist - worldD * 0.6);
        const op = hidden ? 0 : peekRef.current && peekRef.current !== it.id ? 0.1 : 1;
        el.style.transform = `translate3d(${sxp}px, ${syp}px, 0) rotate(${rot.toFixed(2)}deg)`;
        el.style.opacity = String(op);
        el.style.pointerEvents = hidden || placingRef.current ? "none" : "auto";
        el.style.zIndex = String(it.isMine ? 22 : 10 + Math.round((1 - Math.min(1, dist / 12)) * 10));
        const inner = el.firstElementChild as HTMLElement | null;
        if (inner) inner.style.transform = `scale(${k.toFixed(4)})`;
        const nick = nicks.get(it.id);
        if (nick) {
          const showN = (showNicksRef.current || it.isMine) && !hidden && px > 24 && !peekRef.current;
          nick.style.opacity = showN ? "1" : "0";
          nick.style.transform = `translate(-50%, ${(px + 6).toFixed(1)}px)`;
        }
      }
      threadGeo.setDrawRange(0, n * 2);
      threadGeo.attributes.position.needsUpdate = true;
    };

    const tick = () => {
      raf = window.requestAnimationFrame(tick);
      if (document.hidden || !visible) {
        clock.getDelta();
        return;
      }
      const rawDt = clock.getDelta();
      const dt = Math.min(0.05, rawDt);
      /* qualità che si adatta: se il computer fatica, meno pixel (l'aspetto resta quello) */
      if (perfChecks < 3) {
        perfFrames++;
        perfTime += rawDt;
        if (perfFrames >= 45) {
          const fps = perfFrames / perfTime;
          perfFrames = 0;
          perfTime = 0;
          perfChecks++;
          if (fps < 42 && dpr > 0.75) {
            dpr = Math.max(0.75, dpr - 0.25);
            renderer.setPixelRatio(dpr);
            composer?.setPixelRatio(dpr);
            size();
          }
        }
      }
      const t = clock.elapsedTime;
      world.update(t, dt);

      const cam = camRef.current;
      if (cam.intro > 0) {
        cineT += dt;
        const u = Math.min(1, cineT / 6.2);
        const e = 1 - Math.pow(1 - u, 3);
        const lookY = THREE.MathUtils.lerp(0.35, HOME.ty, e);
        camera.position.copy(cineStart).lerp(cineEnd, e);
        camera.lookAt(0, lookY, 0);
        applyViewOffset(0);
        camera.updateProjectionMatrix();
        world.setLightsOn(Math.max(0, (u - 0.3) / 0.35));
        const nextText = u > 0.62 ? "della community" : u > 0.28 ? "L’albero si accende" : "Natale · Vinili";
        if (nextText !== cineTextRef.current) {
          cineTextRef.current = nextText;
          setCineText(nextText);
        }
        if (u >= 1) {
          Object.assign(cam, HOME, { intro: 0 });
          smoothYaw = cam.yaw;
          smoothPitch = cam.pitch;
          smoothDist = cam.dist;
          smoothT.set(cam.tx, cam.ty, cam.tz);
          world.setLightsOn(1);
          skipCineRef.current();
        }
      } else {
        const k = 1 - Math.exp(-dt * 7);
        smoothYaw += (cam.yaw - smoothYaw) * k;
        smoothPitch += (cam.pitch - smoothPitch) * k;
        smoothDist += (cam.dist - smoothDist) * k;
        tmp.set(cam.tx, cam.ty, cam.tz);
        smoothT.lerp(tmp, k);
        const yaw = smoothYaw + Math.sin(t * 0.13) * 0.012;
        const p = Math.min(PITCH_MAX, Math.max(PITCH_MIN, smoothPitch + Math.sin(t * 0.17) * 0.006));
        const d = Math.min(DIST_MAX, Math.max(DIST_MIN, smoothDist));
        orbitFor(yaw, p, d, smoothT, orbitPos);
        orbitLook.copy(smoothT);

        /* volo verso la pallina scelta */
        const pid = peekRef.current;
        const target = pid ? centers.get(pid) : undefined;
        if (target) {
          tmp.set(target.x, 0, target.z);
          if (tmp.lengthSq() < 1e-4) tmp.set(0, 0, 1);
          tmp.normalize();
          /* stessa grandezza sullo schermo anche con l'obiettivo largo del telefono */
          const near = (1.05 * Math.tan(THREE.MathUtils.degToRad(FOV / 2))) / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
          focusPos.copy(target).addScaledVector(tmp, near).add(new THREE.Vector3(0, 0.06, 0));
          focusLook.copy(target);
        }
        const want = target ? 1 : 0;
        focusK += (want - focusK) * (1 - Math.exp(-dt * 3.2));
        if (Math.abs(focusK - want) < 0.001) focusK = want;
        const ease = focusK * focusK * (3 - 2 * focusK);
        camera.position.copy(orbitPos).lerp(focusPos, ease);
        lookNow.copy(orbitLook).lerp(focusLook, ease);
        camera.lookAt(lookNow);
        applyViewOffset(ease);
        camera.updateProjectionMatrix();
      }
      camera.updateMatrixWorld();

      placeBaubles(t);
      if (composer) composer.render(dt);
      else renderer.render(scene, camera);
    };
    tick();

    return () => {
      window.clearTimeout(fxTimer);
      window.clearTimeout(shadowTimer);
      window.cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointercancel", onCancel);
      canvas.removeEventListener("wheel", onWheel);
      canvas.removeEventListener("dblclick", onDbl);
      canvas.removeEventListener("contextmenu", onMenu);
      world.dispose();
      envRT?.dispose();
      composer?.dispose();
      renderer.dispose();
    };
  }, [cine]);

  if (!webglOk) {
    return (
      <div ref={hostRef} className="absolute inset-0 grid place-items-center bg-[#07040f] text-sm text-[#f3ecff]/70">
        Serve WebGL per l&apos;albero 3D.
      </div>
    );
  }

  return (
    <div ref={hostRef} className={`absolute inset-0 overflow-hidden bg-[#07040f] ${placing ? "cursor-crosshair" : ""}`}>
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full touch-none" />
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_50%_18%,transparent_55%,rgba(12,6,22,0.22))]" />

      {items.map((it) => {
        const ring = ringOffset(it.o.design);
        const selected = peekId === it.id;
        return (
          <div
            key={it.id}
            data-albero-bauble
            ref={(el) => {
              if (el) elsRef.current.set(it.id, el);
              else elsRef.current.delete(it.id);
            }}
            className="absolute left-0 top-0 size-0 transition-opacity duration-300"
            style={{ opacity: 0, pointerEvents: cineOn ? "none" : undefined }}
          >
            {/* la pallina appesa per l'anello: il punto (0,0) è la fine del filo */}
            <div
              className="absolute"
              style={{
                left: -BASE / 2,
                top: -ring,
                width: BASE,
                height: BASE,
                transformOrigin: `${BASE / 2}px ${ring}px`,
              }}
            >
              <AlberoBauble
                ref={it.isMine ? mineBtnRef : undefined}
                ornament={it.o}
                size={BASE}
                showNick={false}
                selected={selected}
                style={{ position: "relative" }}
                onClick={() => onBaubleClick?.(it.o)}
              />
            </div>
            <span
              ref={(el) => {
                if (el) nickRef.current.set(it.id, el);
                else nickRef.current.delete(it.id);
              }}
              className="pointer-events-none absolute left-0 top-0 max-w-[6rem] truncate rounded-full bg-black/55 px-1.5 py-px text-center text-[0.55rem] font-semibold leading-tight text-[#f3ecff]/90 opacity-0 transition-opacity"
            >
              {it.isMine ? "La tua" : it.o.anonymous ? "Anonimo" : it.o.displayName}
            </span>
          </div>
        );
      })}

      {cineOn ? (
        <div className="pointer-events-none absolute inset-0 z-40">
          <div className="absolute inset-x-0 top-0 h-[9%] bg-black" />
          <div className="absolute inset-x-0 bottom-0 h-[9%] bg-black" />
          <div className="absolute inset-0 flex flex-col items-center justify-end pb-[12%]">
            <p className="font-display text-3xl font-semibold tracking-wide text-[#f3ecff] sm:text-5xl">{cineText}</p>
            <p className="mt-2 text-[0.65rem] font-bold uppercase tracking-[0.28em] text-[#5fe6ff]/80">Vinili</p>
          </div>
          <button
            type="button"
            className="pointer-events-auto absolute right-5 top-[11%] rounded-full bg-black/40 px-4 py-2 text-xs font-semibold uppercase tracking-[0.18em] text-[#f3ecff]/80 ring-1 ring-white/15"
            onClick={finishCine}
          >
            Salta
          </button>
        </div>
      ) : null}
    </div>
  );
});

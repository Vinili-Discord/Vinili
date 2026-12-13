/**
 * Palline ↔ ganci sui rami.
 * Sul server ogni pallina ha ancora x,y (0–1, come prima): qui si sceglie il gancio vero
 * del ramo più vicino a quel punto, in modo identico per tutti.
 */
import { isLegacyFrontMedia, mediaToWorld, TREE3_H, TREE3_Y0, worldToMedia } from "@/lib/albero3d";
import type { AlberoHook } from "@/components/albero/alberoWorld";

function wrapAngle(a: number) {
  let x = a;
  while (x > Math.PI) x -= Math.PI * 2;
  while (x < -Math.PI) x += Math.PI * 2;
  return x;
}

/** gancio più vicino al punto x,y (salvato), saltando quelli in `taken` */
export function hookIndexFor(hooks: AlberoHook[], x: number, y: number, taken?: Set<number>) {
  const w = mediaToWorld(x, y);
  const A = Math.atan2(w.x, w.z);
  const R = Math.max(0.3, Math.hypot(w.x, w.z));
  let best = -1;
  let bestD = Infinity;
  for (let i = 0; i < hooks.length; i++) {
    if (taken?.has(i)) continue;
    const h = hooks[i];
    const dA = wrapAngle(h.a - A) * R;
    const dy = h.p.y - w.y;
    const d = dA * dA + dy * dy;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}

/** x,y da salvare perché la pallina finisca proprio su quel gancio (null se non si può) */
export function mediaForHook(hooks: AlberoHook[], i: number): { x: number; y: number } | null {
  const h = hooks[i];
  if (!h) return null;
  const m = worldToMedia(h.p.x, h.p.y, h.p.z);
  if (!isLegacyFrontMedia(m.x, m.y) && hookIndexFor(hooks, m.x, m.y) === i) return m;
  /* fascia "frontale" delle palline vecchie: mappa diversa, provo l'inversa */
  const t = Math.min(1, Math.max(0, 1 - (h.p.y - TREE3_Y0) / TREE3_H));
  const cx = 0.7 + t * 0.015;
  const half = Math.max(0.04, 0.04 + t * 0.115);
  if (Math.abs(h.a) <= 0.95) {
    const lx = cx + (h.a / 0.95) * half;
    if (isLegacyFrontMedia(lx, m.y) && hookIndexFor(hooks, lx, m.y) === i) return { x: lx, y: m.y };
  }
  return null;
}

/** ganci per tutte le palline: ordine fisso (per id) così tutti vedono la stessa cosa */
export function assignHooks(hooks: AlberoHook[], list: { id: string; x: number; y: number }[]) {
  const out = new Map<string, number>();
  const taken = new Set<number>();
  const sorted = list.slice().sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  for (const o of sorted) {
    let i = hookIndexFor(hooks, o.x, o.y, taken);
    if (i < 0) i = hookIndexFor(hooks, o.x, o.y);
    if (i >= 0) {
      taken.add(i);
      out.set(o.id, i);
    }
  }
  return out;
}

/** piccolo hash stabile per variare filo e oscillazione */
export function hash01(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 10000) / 10000;
}

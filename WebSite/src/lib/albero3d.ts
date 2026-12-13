/** Mappa palline 2D (x,y 0–1) ↔ superficie dell’albero 3D. */

export const TREE3_H = 4.35;
export const TREE3_Y0 = 0.22;
export const TREE3_R_TOP = 0.16;
export const TREE3_R_BOT = 1.62;

export function lerp(a: number, b: number, t: number) {
  return a + (b - a) * t;
}

export function clamp01(n: number) {
  return Math.min(1, Math.max(0, n));
}

function foliageT(y: number) {
  return clamp01((y - 0.16) / 0.56);
}

function radiusAt(t: number) {
  const s = t * t * 0.38 + t * 0.62;
  return lerp(TREE3_R_TOP, TREE3_R_BOT, s);
}

/** Palline vecchie (foto 16:9, x ~0.7) restano sul fronte; le nuove girano a 360°. */
export function isLegacyFrontMedia(x: number, y: number) {
  const t = foliageT(y);
  const cx = 0.7 + t * 0.015;
  const half = 0.04 + t * 0.115;
  return Math.abs(x - cx) <= half + 0.04;
}

export function mediaToWorld(x: number, y: number): { x: number; y: number; z: number } {
  const t = foliageT(y);
  const h = TREE3_Y0 + TREE3_H * (1 - t);
  const r = radiusAt(t) * 0.92;
  let angle: number;
  if (isLegacyFrontMedia(x, y)) {
    const cx = 0.7 + t * 0.015;
    const half = Math.max(0.04, 0.04 + t * 0.115);
    const nx = Math.min(1, Math.max(-1, (x - cx) / half));
    angle = nx * 0.95;
  } else {
    angle = (x - 0.5) * Math.PI * 2;
  }
  return {
    x: Math.sin(angle) * r,
    y: h,
    z: Math.cos(angle) * r,
  };
}

export function worldToMedia(px: number, py: number, pz: number): { x: number; y: number } {
  const t = clamp01(1 - (py - TREE3_Y0) / TREE3_H);
  const y = 0.16 + t * 0.56;
  const angle = Math.atan2(px, pz);
  const x = ((angle / (Math.PI * 2) + 0.5) % 1 + 1) % 1;
  return { x, y };
}

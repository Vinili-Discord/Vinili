/**
 * Salotto di Natale 3D per /albero/: stanza, albero, luci, fuoco.
 * Solo three.js (niente React): AlberoTree3D lo monta, gestisce camera, palline e intro.
 * Tutte le texture sono disegnate qui (canvas), nessun file da scaricare.
 */
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { TREE3_H, TREE3_R_BOT, TREE3_R_TOP, TREE3_Y0 } from "@/lib/albero3d";

export type AlberoHook = { p: THREE.Vector3; a: number };

export type AlberoWorld = {
  scene: THREE.Scene;
  /** superficie invisibile per sapere dove si posa la pallina */
  hitCone: THREE.Mesh;
  /** punti dei rami dove si può appendere una pallina */
  hooks: AlberoHook[];
  /** volume dell'albero che nasconde le palline dietro */
  occluder: THREE.Mesh;
  /** 0 = tutto spento (intro), 1 = luci accese */
  setLightsOn: (k: number) => void;
  update: (t: number, dt: number) => void;
  dispose: () => void;
};

type Opts = { compact: boolean; reduced: boolean; anisotropy: number };

/* ───────────── utilità ───────────── */

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ROOM = 8.2; /* metà lato della stanza */
const ROOM_H = 6.2;

function radiusAt(t: number) {
  const s = t * t * 0.38 + t * 0.62;
  return TREE3_R_TOP + (TREE3_R_BOT - TREE3_R_TOP) * s;
}
const yAt = (t: number) => TREE3_Y0 + TREE3_H * (1 - t);

function canvasTex(
  w: number,
  h: number,
  draw: (g: CanvasRenderingContext2D, w: number, h: number) => void,
  o: { repeat?: [number, number]; srgb?: boolean; aniso?: number } = {},
) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d");
  if (g) draw(g, w, h);
  const tex = new THREE.CanvasTexture(c);
  if (o.srgb !== false) tex.colorSpace = THREE.SRGBColorSpace;
  if (o.repeat) {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(o.repeat[0], o.repeat[1]);
  }
  tex.anisotropy = o.aniso ?? 4;
  tex.needsUpdate = true;
  return tex;
}

function glowTexture() {
  return canvasTex(128, 128, (g) => {
    const grd = g.createRadialGradient(64, 64, 0, 64, 64, 62);
    grd.addColorStop(0, "rgba(255,255,255,1)");
    grd.addColorStop(0.18, "rgba(255,255,255,0.85)");
    grd.addColorStop(0.45, "rgba(255,255,255,0.25)");
    grd.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grd;
    g.fillRect(0, 0, 128, 128);
  });
}

function blobShadowTexture() {
  return canvasTex(256, 256, (g) => {
    const grd = g.createRadialGradient(128, 128, 0, 128, 128, 126);
    grd.addColorStop(0, "rgba(0,0,0,0.85)");
    grd.addColorStop(0.5, "rgba(0,0,0,0.45)");
    grd.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = grd;
    g.fillRect(0, 0, 256, 256);
  });
}

/* ───────────── texture disegnate ───────────── */

function woodFloorTexture(aniso: number) {
  const r = rng(11);
  return canvasTex(
    512,
    512,
    (g, W, H) => {
      const rowH = 64;
      for (let y = 0; y < H; y += rowH) {
        let x = -Math.floor(r() * 400);
        while (x < W) {
          const len = 260 + Math.floor(r() * 420);
          const l = 15 + r() * 9;
          const hue = 22 + r() * 8;
          const drawPlank = (px: number) => {
            g.fillStyle = `hsl(${hue} 42% ${l}%)`;
            g.fillRect(px, y, len, rowH);
            /* venatura */
            for (let k = 0; k < 26; k++) {
              const gy = y + r() * rowH;
              g.strokeStyle = r() < 0.5 ? `rgba(20,8,2,${0.08 + r() * 0.12})` : `rgba(255,200,140,${0.03 + r() * 0.05})`;
              g.lineWidth = 0.6 + r() * 1.6;
              g.beginPath();
              g.moveTo(px, gy);
              const amp = 1 + r() * 3;
              const fr = 0.004 + r() * 0.01;
              for (let s = 0; s <= len; s += 16) g.lineTo(px + s, gy + Math.sin(s * fr + k) * amp);
              g.stroke();
            }
            /* nodi */
            if (r() < 0.35) {
              const kx = px + r() * len;
              const ky = y + rowH * (0.3 + r() * 0.4);
              const kg = g.createRadialGradient(kx, ky, 0, kx, ky, 9);
              kg.addColorStop(0, "rgba(25,10,3,0.7)");
              kg.addColorStop(1, "rgba(25,10,3,0)");
              g.fillStyle = kg;
              g.beginPath();
              g.ellipse(kx, ky, 14, 6, 0, 0, Math.PI * 2);
              g.fill();
            }
            g.fillStyle = "rgba(8,3,1,0.85)";
            g.fillRect(px, y, 2, rowH);
          };
          drawPlank(x);
          if (x + len > W) drawPlank(x - W);
          x += len;
        }
        g.fillStyle = "rgba(6,2,0,0.9)";
        g.fillRect(0, y, W, 2);
      }
    },
    { repeat: [3.2, 3.2], aniso },
  );
}

function wallpaperTexture(aniso: number) {
  return canvasTex(
    512,
    512,
    (g, W, H) => {
      g.fillStyle = "#26122e";
      g.fillRect(0, 0, W, H);
      for (let x = 0; x < W; x += 128) {
        g.fillStyle = "#2d1737";
        g.fillRect(x, 0, 64, H);
        g.fillStyle = "rgba(214,170,90,0.10)";
        g.fillRect(x + 62, 0, 3, H);
      }
      /* motivo damascato stilizzato */
      const motif = (cx: number, cy: number) => {
        g.save();
        g.translate(cx, cy);
        g.strokeStyle = "rgba(214,170,90,0.16)";
        g.fillStyle = "rgba(214,170,90,0.07)";
        g.lineWidth = 2;
        g.beginPath();
        g.moveTo(0, -46);
        g.bezierCurveTo(26, -30, 26, -6, 0, 0);
        g.bezierCurveTo(-26, -6, -26, -30, 0, -46);
        g.moveTo(0, 46);
        g.bezierCurveTo(26, 30, 26, 6, 0, 0);
        g.bezierCurveTo(-26, 6, -26, 30, 0, 46);
        g.fill();
        g.stroke();
        g.beginPath();
        g.arc(0, 0, 6, 0, Math.PI * 2);
        g.stroke();
        g.restore();
      };
      for (let y = 0; y <= H; y += 128) {
        for (let x = 0; x <= W; x += 128) {
          motif(x + 32, y + 64);
          motif(x + 96, y);
        }
      }
      /* grana della carta */
      const r = rng(5);
      for (let i = 0; i < 9000; i++) {
        g.fillStyle = r() < 0.5 ? "rgba(0,0,0,0.06)" : "rgba(255,255,255,0.025)";
        g.fillRect(r() * W, r() * H, 1.5, 1.5);
      }
    },
    { repeat: [5, 1.6], aniso },
  );
}

function chimneyTexture(aniso: number, openingUv: { x0: number; x1: number; y0: number; y1: number }) {
  const r = rng(21);
  return canvasTex(
    512,
    1024,
    (g, W, H) => {
      g.fillStyle = "#2b1813";
      g.fillRect(0, 0, W, H);
      const bw = 92;
      const bh = 34;
      for (let row = 0, y = 0; y < H; row++, y += bh) {
        const off = row % 2 ? -bw / 2 : 0;
        for (let x = off; x < W; x += bw) {
          const l = 20 + r() * 12;
          const hue = 8 + r() * 14;
          g.fillStyle = `hsl(${hue} ${38 + r() * 18}% ${l}%)`;
          g.fillRect(x + 3, y + 3, bw - 6, bh - 6);
          /* sfumatura del mattone */
          const gr = g.createLinearGradient(x, y, x + bw, y + bh);
          gr.addColorStop(0, "rgba(255,190,150,0.06)");
          gr.addColorStop(1, "rgba(0,0,0,0.18)");
          g.fillStyle = gr;
          g.fillRect(x + 3, y + 3, bw - 6, bh - 6);
          for (let k = 0; k < 14; k++) {
            g.fillStyle = `rgba(0,0,0,${r() * 0.18})`;
            g.fillRect(x + 3 + r() * (bw - 8), y + 3 + r() * (bh - 8), 2 + r() * 3, 2 + r() * 3);
          }
        }
      }
      /* fuliggine sopra la bocca del camino */
      const cx = ((openingUv.x0 + openingUv.x1) / 2) * W;
      const top = (1 - openingUv.y1) * H;
      const soot = g.createRadialGradient(cx, top, 10, cx, top, W * 0.42);
      soot.addColorStop(0, "rgba(5,2,1,0.85)");
      soot.addColorStop(0.5, "rgba(5,2,1,0.35)");
      soot.addColorStop(1, "rgba(5,2,1,0)");
      g.fillStyle = soot;
      g.fillRect(0, 0, W, H);
    },
    { aniso },
  );
}

function rugTexture(aniso: number) {
  return canvasTex(
    512,
    512,
    (g, W) => {
      const c = W / 2;
      const ring = (r0: number, color: string) => {
        g.fillStyle = color;
        g.beginPath();
        g.arc(c, c, r0, 0, Math.PI * 2);
        g.fill();
      };
      ring(512, "#d9c9a8");
      ring(496, "#5e1820");
      ring(430, "#d9c9a8");
      ring(420, "#2a1d44");
      ring(250, "#5e1820");
      ring(236, "#c9a24a");
      ring(228, "#2a1d44");
      ring(120, "#5e1820");
      /* motivi a rombo nella fascia */
      const motifRing = (rad: number, n: number, size: number, color: string) => {
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2;
          g.save();
          g.translate(c + Math.cos(a) * rad, c + Math.sin(a) * rad);
          g.rotate(a);
          g.fillStyle = color;
          g.beginPath();
          g.moveTo(0, -size);
          g.lineTo(size * 0.6, 0);
          g.lineTo(0, size);
          g.lineTo(-size * 0.6, 0);
          g.closePath();
          g.fill();
          g.restore();
        }
      };
      motifRing(463, 48, 20, "#c9a24a");
      motifRing(463, 48, 8, "#d9c9a8");
      motifRing(335, 24, 34, "#3d2a62");
      motifRing(335, 24, 14, "#c9a24a");
      motifRing(175, 12, 26, "#c9a24a");
      /* stella centrale */
      g.save();
      g.translate(c, c);
      g.fillStyle = "#d9c9a8";
      g.beginPath();
      for (let i = 0; i < 16; i++) {
        const rr = i % 2 ? 40 : 100;
        const a = (i / 16) * Math.PI * 2;
        g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      g.closePath();
      g.fill();
      g.restore();
      /* trama di lana */
      const r = rng(3);
      for (let i = 0; i < 60000; i++) {
        g.fillStyle = r() < 0.5 ? "rgba(0,0,0,0.08)" : "rgba(255,240,220,0.04)";
        g.fillRect(r() * W, r() * W, 2, 2);
      }
    },
    { aniso },
  );
}

function vinylTexture(label: string, labelColor: string, accent: string) {
  return canvasTex(512, 512, (g, W) => {
    const c = W / 2;
    g.fillStyle = "#0a090c";
    g.beginPath();
    g.arc(c, c, c, 0, Math.PI * 2);
    g.fill();
    /* solchi */
    for (let rr = c - 8; rr > 172; rr -= 5) {
      g.strokeStyle = `rgba(255,255,255,${0.018 + ((rr * 7.3) % 1) * 0.02})`;
      g.lineWidth = 2;
      g.beginPath();
      g.arc(c, c, rr, 0, Math.PI * 2);
      g.stroke();
    }
    /* riflesso dei solchi */
    const sheen = g.createConicGradient(0.6, c, c);
    sheen.addColorStop(0, "rgba(255,255,255,0.0)");
    sheen.addColorStop(0.08, "rgba(255,255,255,0.10)");
    sheen.addColorStop(0.16, "rgba(255,255,255,0.0)");
    sheen.addColorStop(0.5, "rgba(255,255,255,0.0)");
    sheen.addColorStop(0.58, "rgba(255,255,255,0.10)");
    sheen.addColorStop(0.66, "rgba(255,255,255,0.0)");
    sheen.addColorStop(1, "rgba(255,255,255,0.0)");
    g.fillStyle = sheen;
    g.beginPath();
    g.arc(c, c, c - 4, 0, Math.PI * 2);
    g.arc(c, c, 172, 0, Math.PI * 2, true);
    g.fill();
    /* etichetta */
    const lg = g.createRadialGradient(c, c - 40, 10, c, c, 165);
    lg.addColorStop(0, labelColor);
    lg.addColorStop(1, "#120a1c");
    g.fillStyle = lg;
    g.beginPath();
    g.arc(c, c, 165, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = accent;
    g.lineWidth = 4;
    g.beginPath();
    g.arc(c, c, 150, 0, Math.PI * 2);
    g.stroke();
    g.fillStyle = accent;
    g.font = "600 58px Georgia, serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(label, c, c - 62);
    g.font = "500 26px Georgia, serif";
    g.fillText("Buon Natale", c, c + 70);
    g.fillStyle = "#050405";
    g.beginPath();
    g.arc(c, c, 14, 0, Math.PI * 2);
    g.fill();
  });
}

function wrapTexture(kind: number) {
  const pal = [
    ["#9b1c2c", "#f3e6d0"],
    ["#1f2a5a", "#d9b25a"],
    ["#4a2373", "#e8c66a"],
    ["#14482f", "#b8263a"],
    ["#e8dcc8", "#a3202f"],
  ][kind % 5];
  return canvasTex(256, 256, (g, W) => {
    g.fillStyle = pal[0];
    g.fillRect(0, 0, W, W);
    g.fillStyle = pal[1];
    if (kind % 5 === 0) {
      for (let i = -W; i < W * 2; i += 40) {
        g.save();
        g.translate(i, 0);
        g.rotate(0.6);
        g.fillRect(0, -W, 14, W * 3);
        g.restore();
      }
    } else if (kind % 5 === 1) {
      for (let y = 16; y < W; y += 32) for (let x = (y / 32) % 2 ? 16 : 0; x < W; x += 32) {
        g.beginPath();
        g.arc(x, y, 5, 0, Math.PI * 2);
        g.fill();
      }
    } else if (kind % 5 === 2) {
      const star = (x: number, y: number, s: number) => {
        g.beginPath();
        for (let i = 0; i < 10; i++) {
          const rr = i % 2 ? s * 0.42 : s;
          const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
          g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
        }
        g.closePath();
        g.fill();
      };
      for (let y = 24; y < W; y += 52) for (let x = (y / 52) % 2 ? 30 : 4; x < W; x += 52) star(x, y, 10);
    } else if (kind % 5 === 3) {
      g.globalAlpha = 0.55;
      for (let x = 0; x < W; x += 48) g.fillRect(x, 0, 16, W);
      for (let y = 0; y < W; y += 48) g.fillRect(0, y, W, 16);
      g.globalAlpha = 0.3;
      g.fillStyle = "#e8c66a";
      for (let x = 22; x < W; x += 48) g.fillRect(x, 0, 3, W);
      g.globalAlpha = 1;
    } else {
      g.lineWidth = 3;
      g.strokeStyle = pal[1];
      for (let y = 0; y < W; y += 22) {
        g.beginPath();
        for (let x = 0; x <= W; x += 8) g.lineTo(x, y + Math.sin(x * 0.08) * 5);
        g.stroke();
      }
    }
  });
}

function artTexture(seed: number) {
  const r = rng(seed);
  return canvasTex(256, 320, (g, W, H) => {
    const hues = [280 + r() * 40, 190 + r() * 20, 20 + r() * 30];
    const bg = g.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, `hsl(${hues[0]} 45% 18%)`);
    bg.addColorStop(1, `hsl(${hues[1]} 40% 10%)`);
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);
    for (let i = 0; i < 5; i++) {
      g.fillStyle = `hsla(${hues[i % 3]} 60% ${40 + r() * 25}% / ${0.35 + r() * 0.4})`;
      g.beginPath();
      g.arc(r() * W, r() * H, 20 + r() * 70, 0, Math.PI * 2);
      g.fill();
    }
    g.strokeStyle = "rgba(255,230,180,0.5)";
    g.lineWidth = 2;
    g.beginPath();
    g.arc(W / 2, H / 2, 70, 0, Math.PI * 2);
    g.stroke();
  });
}

/* ───────────── shader ───────────── */

const NOISE_GLSL = `
  float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p){
    vec2 i = floor(p); vec2 f = fract(p);
    float a = hash(i); float b = hash(i + vec2(1.0, 0.0));
    float c = hash(i + vec2(0.0, 1.0)); float d = hash(i + vec2(1.0, 1.0));
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(a, b, u.x) + (c - a) * u.y * (1.0 - u.x) + (d - b) * u.x * u.y;
  }
  float fbm(vec2 p){ float v = 0.0; float a = 0.5; for (int i = 0; i < 4; i++){ v += a * noise(p); p *= 2.03; a *= 0.5; } return v; }
`;

function flameMaterial(seed: number, gain = 1) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: { uTime: { value: 0 }, uSeed: { value: seed }, uGain: { value: gain } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      varying vec2 vUv;
      uniform float uTime; uniform float uSeed; uniform float uGain;
      ${NOISE_GLSL}
      void main(){
        vec2 uv = vUv;
        float x = (uv.x - 0.5) * 2.0;
        float n = fbm(vec2(uv.x * 3.2 + uSeed, uv.y * 2.4 - uTime * 1.7));
        float n2 = fbm(vec2(uv.x * 7.0 - uSeed * 1.7, uv.y * 5.0 - uTime * 2.9));
        float w = 0.78 * pow(1.0 - uv.y, 0.85) + 0.04;
        float shape = 1.0 - smoothstep(w * 0.35, w, abs(x + (n - 0.5) * 0.65 * uv.y));
        float f = shape * smoothstep(0.0, 0.1, uv.y) * (1.0 - smoothstep(0.25, 0.95, uv.y + (n2 - 0.5) * 0.5));
        f = clamp(f * (0.55 + n * 1.1), 0.0, 1.0);
        vec3 c1 = vec3(0.55, 0.04, 0.0);
        vec3 c2 = vec3(1.0, 0.32, 0.02);
        vec3 c3 = vec3(1.0, 0.72, 0.22);
        vec3 c4 = vec3(1.0, 0.95, 0.78);
        vec3 col = mix(c1, c2, smoothstep(0.0, 0.3, f));
        col = mix(col, c3, smoothstep(0.3, 0.65, f));
        col = mix(col, c4, smoothstep(0.7, 1.0, f));
        gl_FragColor = vec4(col * (0.55 + 1.25 * f * f) * uGain, f * f);
      }
    `,
  });
}

function windowMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      varying vec2 vUv;
      uniform float uTime;
      ${NOISE_GLSL}
      void main(){
        vec2 uv = vUv;
        vec3 col = mix(vec3(0.09, 0.06, 0.2), vec3(0.012, 0.015, 0.055), smoothstep(0.15, 1.0, uv.y));
        /* stelle */
        vec2 sg = floor(uv * vec2(70.0, 90.0));
        float sh = hash(sg);
        float tw = 0.55 + 0.45 * sin(uTime * 2.0 + sh * 60.0);
        col += vec3(0.85, 0.9, 1.0) * step(0.986, sh) * tw * smoothstep(0.4, 0.7, uv.y) * 0.9;
        /* luna */
        vec2 mp = vec2(0.74, 0.8);
        float d = length((uv - mp) * vec2(1.0, 1.2));
        float craters = fbm(uv * 40.0) * 0.25;
        col += vec3(1.0, 0.95, 0.84) * smoothstep(0.07, 0.062, d) * (2.4 - craters);
        col += vec3(0.55, 0.6, 0.95) * exp(-d * 8.0) * 0.45;
        /* nuvole sottili */
        float cl = fbm(vec2(uv.x * 3.0 + uTime * 0.01, uv.y * 6.0));
        col += vec3(0.25, 0.22, 0.4) * smoothstep(0.55, 0.85, cl) * 0.25 * smoothstep(0.45, 0.8, uv.y);
        /* colline innevate */
        float hill = 0.26 + 0.05 * sin(uv.x * 5.0 + 1.3) + 0.025 * sin(uv.x * 15.0);
        if (uv.y < hill) {
          col = mix(vec3(0.16, 0.18, 0.3), vec3(0.42, 0.46, 0.66), smoothstep(hill - 0.12, hill, uv.y));
          /* pini lontani */
          float tx = fract(uv.x * 22.0);
          float ti = floor(uv.x * 22.0);
          float th = hill - 0.02 + hash(vec2(ti, 3.0)) * 0.06;
          float tree = step(abs(tx - 0.5) * 2.0 * (th - 0.12), (th - uv.y)) * step(hill - 0.14, uv.y) * step(0.45, hash(vec2(ti, 9.0)));
          col = mix(col, vec3(0.03, 0.05, 0.07), tree);
        }
        /* casette con finestre accese */
        float bx = floor(uv.x * 9.0);
        float roof = 0.15 + hash(vec2(bx, 1.0)) * 0.08;
        if (uv.y < roof) {
          col = vec3(0.025, 0.022, 0.045);
          vec2 wg = fract(uv * vec2(60.0, 64.0));
          vec2 wi = floor(uv * vec2(60.0, 64.0));
          float lit = step(0.74, hash(wi + 3.0));
          float win = step(0.25, wg.x) * step(wg.x, 0.75) * step(0.3, wg.y) * step(wg.y, 0.75) * step(uv.y, roof - 0.025);
          col += vec3(1.0, 0.62, 0.28) * win * lit * 2.2;
          col = mix(col, vec3(0.55, 0.6, 0.82), smoothstep(roof - 0.014, roof, uv.y));
        }
        /* neve che cade, tre profondità */
        for (int i = 0; i < 3; i++) {
          float fi = float(i);
          float sc = 14.0 + fi * 11.0;
          vec2 p = uv * vec2(sc, sc * 1.25);
          p.y += uTime * (0.55 + fi * 0.32);
          p.x += sin(p.y * 0.35 + fi * 2.0 + uTime * 0.3) * 0.35;
          vec2 cell = floor(p);
          vec2 f = fract(p) - 0.5;
          vec2 off = vec2(hash(cell + 1.3), hash(cell + 2.7)) - 0.5;
          float dd = length(f - off * 0.6);
          col += vec3(0.95, 0.97, 1.0) * smoothstep(0.09 - fi * 0.02, 0.0, dd) * step(0.5, hash(cell + fi * 7.0)) * (0.85 - fi * 0.22);
        }
        /* brina sugli angoli del vetro */
        vec2 q = abs(uv - 0.5) * 2.0;
        float frost = smoothstep(0.7, 1.0, max(q.x, q.y)) * (0.6 + 0.4 * fbm(uv * 24.0));
        col = mix(col, vec3(0.62, 0.68, 0.85) * 0.55, frost * 0.55);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

/* ───────────── albero ───────────── */

function tuftGeometry(needles: number, seed: number) {
  const r = rng(seed);
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const L = 0.18;
  for (let i = 0; i < needles; i++) {
    const z = (i / needles) * L + r() * 0.012;
    const phi = i * 2.399963 + r() * 0.5;
    const len = (0.042 + r() * 0.026) * (0.7 + 0.5 * Math.sin(Math.PI * Math.min(1, z / L) * 0.9 + 0.2));
    const dx = Math.cos(phi) * 0.8;
    const dy = Math.sin(phi) * 0.8 - 0.12;
    const dz = 0.62;
    const dl = Math.hypot(dx, dy, dz);
    const sx = -Math.sin(phi) * 0.0042;
    const sy = Math.cos(phi) * 0.0042;
    const tx = (dx / dl) * len;
    const ty = (dy / dl) * len;
    const tz = z + (dz / dl) * len;
    pos.push(-sx, -sy, z, sx, sy, z, tx, ty, tz);
    const n = new THREE.Vector3(Math.cos(phi), Math.sin(phi) + 0.25, 0.4).normalize();
    for (let k = 0; k < 3; k++) nor.push(n.x, n.y, n.z);
    col.push(0.35, 0.35, 0.35, 0.35, 0.35, 0.35, 0.95, 0.95, 0.95);
  }
  /* rametto */
  pos.push(-0.004, 0, 0, 0.004, 0, 0, 0, 0, L * 1.05);
  for (let k = 0; k < 3; k++) nor.push(0, 1, 0);
  col.push(0.5, 0.32, 0.2, 0.5, 0.32, 0.2, 0.5, 0.32, 0.2);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  return geo;
}

type TreeOut = {
  group: THREE.Group;
  bulbs: THREE.InstancedMesh;
  bulbBase: THREE.Color[];
  bulbPhase: Float32Array;
  star: THREE.Mesh;
  starGlow: THREE.Sprite;
  inner: THREE.PointLight[];
  hooks: AlberoHook[];
  starLight: THREE.PointLight;
};

function buildTree(o: Opts, glow: THREE.Texture): TreeOut {
  const r = rng(2024);
  const group = new THREE.Group();
  const density = o.reduced ? 0.32 : o.compact ? 0.48 : 0.72;

  /* tronco */
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.06, 0.13, TREE3_H + 0.35, 10),
    new THREE.MeshStandardMaterial({ color: 0x3a2214, roughness: 0.95 }),
  );
  trunk.position.y = (TREE3_H + 0.35) / 2;
  trunk.castShadow = true;
  group.add(trunk);

  /* volume interno scuro: niente buchi tra i rami */
  const innerMat = new THREE.MeshLambertMaterial({ color: 0x0a2216 });
  for (let i = 0; i < 9; i++) {
    const t0 = 0.05 + (i / 9) * 0.9;
    const t1 = Math.min(1, t0 + 0.16);
    const rr = radiusAt(t1) * 0.74;
    const h = yAt(t0) - yAt(t1) + 0.35;
    const cone = new THREE.Mesh(new THREE.ConeGeometry(rr, h, 18, 1, true), innerMat);
    cone.position.y = yAt(t1) + h / 2 - 0.12;
    cone.castShadow = true;
    group.add(cone);
  }

  /* rami: ciuffi di aghi lungo rami che scendono un po' */
  type T = { p: THREE.Vector3; d: THREE.Vector3; s: number; shade: number; tip: boolean };
  const tufts: T[] = [];
  const outer: THREE.Vector3[] = [];
  const hooks: AlberoHook[] = [];
  const whorls = o.compact ? 12 : 16;
  const v = new THREE.Vector3();
  const dv = new THREE.Vector3();
  for (let w = 0; w < whorls; w++) {
    const tw = w / (whorls - 1);
    const t = 0.03 + tw * 0.94;
    const h = yAt(t) + 0.06;
    const R = radiusAt(t) * 1.06;
    const nb = Math.max(5, Math.round((6 + R * 12) * (0.55 + 0.45 * density)));
    for (let b = 0; b < nb; b++) {
      const ang = (b / nb) * Math.PI * 2 + w * 0.73 + (r() - 0.5) * 0.35;
      const len = R * (0.88 + r() * 0.22);
      const lift = 0.2 - tw * 0.1;
      const droop = 0.12 + tw * 0.2 + r() * 0.06;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      const at = (s: number, out: THREE.Vector3) => {
        const rad = 0.05 + s * len;
        out.set(sa * rad, h + s * len * lift - s * s * len * (lift + droop), ca * rad);
        return out;
      };
      const tangent = (s: number, out: THREE.Vector3) => {
        out.set(sa * len, len * lift - 2 * s * len * (lift + droop), ca * len).normalize();
        return out;
      };
      /* ganci per le palline lungo la parte esterna del ramo */
      for (const hs of [0.64, 0.8, 0.93]) {
        const hp = at(hs, new THREE.Vector3());
        if (hp.y < TREE3_Y0 + 0.28 || hp.y > TREE3_Y0 + TREE3_H - 0.35) continue;
        hooks.push({ p: hp, a: Math.atan2(hp.x, hp.z) });
      }
      const step = 0.06 / density;
      for (let d = 0.1 * len; d <= len; d += step) {
        const s = d / len;
        tufts.push({
          p: at(s, new THREE.Vector3()),
          d: tangent(s, new THREE.Vector3()),
          s: 0.95 + 0.45 * Math.sin(Math.PI * Math.min(1, s * 0.9 + 0.1)),
          shade: 0.55 + s * 0.45,
          tip: s > 0.92,
        });
        if (s > 0.45) outer.push(at(s, new THREE.Vector3()));
      }
      /* punta nuova, più chiara */
      at(1.02, v);
      tangent(1, dv);
      tufts.push({ p: v.clone(), d: dv.clone().add(new THREE.Vector3(0, 0.25, 0)).normalize(), s: 0.85, shade: 1.15, tip: true });
      /* rametti laterali */
      for (let sd = 0.22; sd < 0.9; sd += 0.17 / Math.sqrt(density)) {
        const base = at(sd, new THREE.Vector3());
        const tan = tangent(sd, new THREE.Vector3());
        for (const side of [-1, 1]) {
          const dir = tan.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), side * (0.85 + r() * 0.3));
          dir.y -= 0.12 + r() * 0.1;
          dir.normalize();
          const bl = (1 - sd) * len * 0.42 + 0.06;
          for (let q = 0.05; q <= bl; q += step * 0.95) {
            const p = base.clone().addScaledVector(dir, q);
            p.y -= q * q * 0.25;
            tufts.push({ p, d: dir.clone(), s: 0.7 + 0.25 * (1 - q / bl), shade: 0.6 + sd * 0.4, tip: q + step > bl });
            if (sd > 0.4) outer.push(p);
          }
        }
      }
    }
  }

  const tuftGeo = tuftGeometry(o.compact ? 14 : 18, 7);
  const needleMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const needles = new THREE.InstancedMesh(tuftGeo, needleMat, tufts.length);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const roll = new THREE.Quaternion();
  const sc = new THREE.Vector3();
  const zAxis = new THREE.Vector3(0, 0, 1);
  const col = new THREE.Color();
  tufts.forEach((tf, i) => {
    q.setFromUnitVectors(zAxis, tf.d);
    roll.setFromAxisAngle(tf.d, r() * Math.PI * 2);
    q.premultiply(roll);
    const s = tf.s * (0.9 + r() * 0.25);
    sc.set(s, s, s);
    m.compose(tf.p, q, sc);
    needles.setMatrixAt(i, m);
    const l = (0.085 + r() * 0.04) * tf.shade;
    col.setHSL(0.39 + r() * 0.05, 0.55 + r() * 0.15, l);
    if (tf.tip) col.offsetHSL(-0.01, 0.05, 0.035);
    needles.setColorAt(i, col);
  });
  needles.castShadow = true;
  needles.receiveShadow = false;
  group.add(needles);

  /* ghirlanda di perline dorate a spirale */
  const beadPts: THREE.Vector3[] = [];
  const turns = 3.4;
  for (let u = 0; u <= 1; u += 0.0009) {
    const t = 0.1 + u * 0.86;
    const rad = radiusAt(t) * (0.97 + 0.05 * Math.sin(u * 140));
    const a = u * Math.PI * 2 * turns + 0.4;
    const y = yAt(t) - 0.04 - 0.05 * Math.abs(Math.sin(u * 70));
    beadPts.push(new THREE.Vector3(Math.sin(a) * rad, y, Math.cos(a) * rad));
  }
  const beadGeo = new THREE.SphereGeometry(0.016, 8, 6);
  const beadMat = new THREE.MeshStandardMaterial({ color: 0xe8b85a, metalness: 1, roughness: 0.22 });
  const beads = new THREE.InstancedMesh(beadGeo, beadMat, Math.floor(beadPts.length / 2));
  for (let i = 0; i < beads.count; i++) {
    m.makeTranslation(beadPts[i * 2].x, beadPts[i * 2].y, beadPts[i * 2].z);
    beads.setMatrixAt(i, m);
  }
  group.add(beads);

  /* nastro di velluto bordeaux, sull'altra spirale */
  const ribbonPos: number[] = [];
  const ribbonNor: number[] = [];
  const ribbonIdx: number[] = [];
  const RN = 420;
  for (let i = 0; i <= RN; i++) {
    const u = i / RN;
    const t = 0.16 + u * 0.8;
    const rad = radiusAt(t) * (0.99 + 0.04 * Math.sin(u * 90));
    const a = u * Math.PI * 2 * 2.6 + Math.PI + 0.4;
    const y = yAt(t) - 0.06 * Math.abs(Math.sin(u * 45));
    const out = new THREE.Vector3(Math.sin(a), 0.15, Math.cos(a)).normalize();
    const p = new THREE.Vector3(Math.sin(a) * rad, y, Math.cos(a) * rad);
    const wid = 0.028;
    ribbonPos.push(p.x, p.y + wid, p.z, p.x, p.y - wid, p.z);
    ribbonNor.push(out.x, out.y, out.z, out.x, out.y, out.z);
    if (i < RN) {
      const k = i * 2;
      ribbonIdx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
  }
  const ribbonGeo = new THREE.BufferGeometry();
  ribbonGeo.setAttribute("position", new THREE.Float32BufferAttribute(ribbonPos, 3));
  ribbonGeo.setAttribute("normal", new THREE.Float32BufferAttribute(ribbonNor, 3));
  ribbonGeo.setIndex(ribbonIdx);
  const ribbon = new THREE.Mesh(
    ribbonGeo,
    new THREE.MeshStandardMaterial({ color: 0x5a0c1e, roughness: 0.55, side: THREE.DoubleSide }),
  );
  group.add(ribbon);

  /* palline decorative di vetro e metallo (quelle della community sono sopra, in HTML) */
  const decorMats = [
    new THREE.MeshPhysicalMaterial({ color: 0x8e1426, metalness: 0.35, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05 }),
    new THREE.MeshPhysicalMaterial({ color: 0xd9a441, metalness: 1, roughness: 0.18 }),
    new THREE.MeshPhysicalMaterial({ color: 0x5b2a86, metalness: 0.55, roughness: 0.16, clearcoat: 1 }),
    new THREE.MeshPhysicalMaterial({ color: 0xc8ccd8, metalness: 1, roughness: 0.12 }),
    new THREE.MeshPhysicalMaterial({ color: 0x8e1426, metalness: 0.1, roughness: 0.55, sheen: 1, sheenColor: new THREE.Color(0xff8090) }),
  ];
  const decorN = 0; /* solo le palline della community */
  const sphere = new THREE.SphereGeometry(1, 24, 18);
  const capGeo = new THREE.CylinderGeometry(0.22, 0.26, 0.3, 12);
  const capMat = new THREE.MeshStandardMaterial({ color: 0xc9a24a, metalness: 1, roughness: 0.3 });
  const perMat: THREE.Matrix4[][] = decorMats.map(() => []);
  const caps: THREE.Matrix4[] = [];
  const picks = outer.slice().sort(() => r() - 0.5);
  let placed = 0;
  const used: THREE.Vector3[] = [];
  for (const p of picks) {
    if (placed >= decorN) break;
    if (p.y < 0.45 || p.y > TREE3_Y0 + TREE3_H - 0.3) continue;
    if (used.some((u) => u.distanceTo(p) < 0.42)) continue;
    used.push(p);
    const rad = 0.05 + r() * 0.03;
    const pp = p.clone();
    pp.y -= rad * 0.9;
    const mm = new THREE.Matrix4().compose(pp, new THREE.Quaternion(), new THREE.Vector3(rad, rad, rad));
    perMat[placed % decorMats.length].push(mm);
    caps.push(new THREE.Matrix4().compose(pp.clone().setY(pp.y + rad * 1.02), new THREE.Quaternion(), new THREE.Vector3(rad, rad, rad)));
    placed++;
  }
  decorMats.forEach((mat, i) => {
    if (!perMat[i].length) return;
    const im = new THREE.InstancedMesh(sphere, mat, perMat[i].length);
    perMat[i].forEach((mm, k) => im.setMatrixAt(k, mm));
    im.castShadow = true;
    group.add(im);
  });
  if (caps.length) {
    const ic = new THREE.InstancedMesh(capGeo, capMat, caps.length);
    caps.forEach((mm, k) => ic.setMatrixAt(k, mm));
    group.add(ic);
  }

  /* lucine: lampadine sulle punte dei rami */
  const bulbN = o.reduced ? 160 : o.compact ? 260 : 430;
  const bulbGeo = new THREE.SphereGeometry(0.019, 8, 6);
  bulbGeo.scale(1, 1.35, 1);
  const bulbs = new THREE.InstancedMesh(bulbGeo, new THREE.MeshBasicMaterial({ color: 0xffffff }), bulbN);
  const bulbBase: THREE.Color[] = [];
  const bulbPhase = new Float32Array(bulbN);
  const palette = [
    new THREE.Color(1, 0.72, 0.38),
    new THREE.Color(1, 0.72, 0.38),
    new THREE.Color(1, 0.82, 0.55),
    new THREE.Color(1, 0.62, 0.3),
    new THREE.Color(0.95, 0.35, 0.85),
    new THREE.Color(0.35, 0.85, 1),
  ];
  /* distribuite in modo uniforme sulla chioma (spirale aurea, densità per superficie) */
  for (let i = 0; i < bulbN; i++) {
    const u = (i + 0.5) / bulbN;
    const t = 0.05 + Math.sqrt(u) * 0.9;
    const ang = i * 2.399963;
    const rad = radiusAt(t) * 0.99 + 0.02;
    const p = new THREE.Vector3(Math.sin(ang) * rad, yAt(t) - 0.04, Math.cos(ang) * rad);
    m.makeTranslation(p.x, p.y, p.z);
    bulbs.setMatrixAt(i, m);
    /* quasi tutte bianco caldo, una ogni cinque colorata: stessa luminosità */
    const pick = i % 5 === 4 ? palette[4 + (Math.floor(i / 5) % 2)] : palette[i % 3 === 0 ? 2 : 0];
    const c = pick.clone().multiplyScalar(2.6);
    bulbBase.push(c);
    bulbs.setColorAt(i, c);
    bulbPhase[i] = r() * Math.PI * 2;
  }
  group.add(bulbs);

  /* stella in cima */
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const rr = i % 2 === 0 ? 0.26 : 0.11;
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
    if (i === 0) shape.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
    else shape.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  shape.closePath();
  const starGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.025, bevelSegments: 3 });
  starGeo.center();
  const star = new THREE.Mesh(
    starGeo,
    new THREE.MeshStandardMaterial({ color: 0xffe2a0, emissive: 0xffb43a, emissiveIntensity: 0.7, metalness: 0.8, roughness: 0.22 }),
  );
  star.position.y = TREE3_Y0 + TREE3_H + 0.3;
  star.scale.setScalar(0.95);
  group.add(star);
  const starGlow = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: glow, color: new THREE.Color(0.45, 0.32, 0.14), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }),
  );
  starGlow.scale.setScalar(0.9);
  starGlow.position.copy(star.position);
  group.add(starGlow);
  const starLight = new THREE.PointLight(0xffd890, 1.2, 3, 2);
  starLight.position.copy(star.position);

  /* calore dalle luci dentro i rami */
  const inner: THREE.PointLight[] = [];
  for (const y of [1.8]) {
    const pl = new THREE.PointLight(0xffb468, 3.2, 4.2, 2);
    pl.position.set(0, y, 0);
    group.add(pl);
    inner.push(pl);
  }

  return { group, bulbs, bulbBase, bulbPhase, star, starGlow, inner, starLight, hooks };
}

/* ───────────── regali ───────────── */

function buildGifts(o: Opts) {
  const group = new THREE.Group();
  const gold = new THREE.MeshStandardMaterial({ color: 0xd8b05a, metalness: 0.85, roughness: 0.3 });
  const satinRed = new THREE.MeshPhysicalMaterial({ color: 0xa3182c, roughness: 0.35, sheen: 1, sheenColor: new THREE.Color(0xff9aa8) });
  const satinWhite = new THREE.MeshPhysicalMaterial({ color: 0xf2e9da, roughness: 0.35, sheen: 1 });
  const ribbons = [gold, satinWhite, gold, satinRed, satinRed, gold, satinWhite, gold, satinRed];
  const specs: [number, number, number, number, number, number][] = [
    /* angolo, distanza, larghezza, altezza, profondità, motivo */
    [0.15, 1.45, 0.46, 0.34, 0.4, 0],
    [0.62, 1.7, 0.34, 0.5, 0.34, 2],
    [-0.42, 1.55, 0.38, 0.26, 0.52, 1],
    [1.15, 1.35, 0.3, 0.3, 0.3, 3],
    [-0.95, 1.4, 0.5, 0.22, 0.36, 4],
    [0.38, 2.05, 0.24, 0.22, 0.24, 1],
    [2.2, 1.45, 0.42, 0.36, 0.42, 2],
    [-2.0, 1.5, 0.36, 0.42, 0.36, 0],
    [3.1, 1.4, 0.44, 0.3, 0.44, 3],
  ];
  const count = o.compact ? 7 : specs.length;
  for (let i = 0; i < count; i++) {
    const [a, d, w, h, dd, k] = specs[i];
    const g = new THREE.Group();
    const box = new THREE.Mesh(
      new RoundedBoxGeometry(w, h, dd, 3, 0.018),
      new THREE.MeshStandardMaterial({ map: wrapTexture(k), roughness: 0.55, metalness: 0.05 }),
    );
    box.position.y = h / 2;
    box.castShadow = true;
    box.receiveShadow = true;
    g.add(box);
    const rm = ribbons[i % ribbons.length];
    const b1 = new THREE.Mesh(new THREE.BoxGeometry(w + 0.006, h + 0.006, 0.05), rm);
    b1.position.y = h / 2;
    g.add(b1);
    const b2 = new THREE.Mesh(new THREE.BoxGeometry(0.05, h + 0.006, dd + 0.006), rm);
    b2.position.y = h / 2;
    g.add(b2);
    /* fiocco */
    const loop = new THREE.TorusGeometry(0.055, 0.016, 8, 20);
    for (const side of [-1, 1]) {
      const l = new THREE.Mesh(loop, rm);
      l.position.set(side * 0.05, h + 0.035, 0);
      l.rotation.set(Math.PI / 2 - 0.5, 0, side * 0.5);
      l.scale.set(1, 0.75, 1);
      g.add(l);
    }
    const knot = new THREE.Mesh(new THREE.SphereGeometry(0.026, 10, 8), rm);
    knot.position.y = h + 0.02;
    g.add(knot);
    g.position.set(Math.sin(a) * d, 0, Math.cos(a) * d);
    g.rotation.y = a + (i % 3) * 0.35;
    group.add(g);
  }
  /* un vinile incartato, ovviamente */
  const sleeve = new THREE.Mesh(
    new RoundedBoxGeometry(0.42, 0.42, 0.03, 2, 0.01),
    new THREE.MeshStandardMaterial({ map: vinylTexture("VINILI", "#6b2fa0", "#f1d58a"), roughness: 0.35 }),
  );
  sleeve.position.set(Math.sin(-0.15) * 1.25, 0.2, Math.cos(-0.15) * 1.25);
  sleeve.rotation.set(-0.35, -0.15, 0.08);
  sleeve.castShadow = true;
  group.add(sleeve);
  return group;
}

/* ───────────── stanza ───────────── */

function buildRoom(o: Opts, glow: THREE.Texture, blob: THREE.Texture) {
  const group = new THREE.Group();
  const anim: ((t: number, dt: number) => void)[] = [];
  const aniso = o.anisotropy;

  const woodDark = new THREE.MeshStandardMaterial({ color: 0x2a170f, roughness: 0.55, metalness: 0.05 });
  const woodMid = new THREE.MeshStandardMaterial({ color: 0x4a2a18, roughness: 0.5, metalness: 0.05 });
  const brass = new THREE.MeshStandardMaterial({ color: 0xc9a24a, metalness: 1, roughness: 0.28 });
  const cream = new THREE.MeshStandardMaterial({ color: 0xe9dcc4, roughness: 0.7 });

  /* pavimento */
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(ROOM * 2, ROOM * 2),
    new THREE.MeshStandardMaterial({ map: woodFloorTexture(aniso), roughness: 0.55, metalness: 0.0, color: 0xc9a58a, envMapIntensity: 0.06 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  group.add(floor);

  /* soffitto con travi */
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(ROOM * 2, ROOM * 2), new THREE.MeshLambertMaterial({ color: 0x1a0f0c }));
  ceil.rotation.x = Math.PI / 2;
  ceil.position.y = ROOM_H;
  group.add(ceil);
  for (let i = -3; i <= 3; i++) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.22, ROOM * 2), woodDark);
    beam.position.set(i * 2.4, ROOM_H - 0.11, 0);
    group.add(beam);
  }

  /* pareti: carta da parati sopra, boiserie sotto, cornici */
  const wallpaper = wallpaperTexture(aniso);
  const wallMat = new THREE.MeshLambertMaterial({ map: wallpaper });
  const panelMat = new THREE.MeshStandardMaterial({ color: 0x2e1a12, roughness: 0.6, envMapIntensity: 0.1 });
  const panelInset = new THREE.MeshStandardMaterial({ color: 0x3a2216, roughness: 0.55 });
  const walls: { pos: THREE.Vector3; ry: number }[] = [
    { pos: new THREE.Vector3(0, 0, -ROOM), ry: 0 },
    { pos: new THREE.Vector3(0, 0, ROOM), ry: Math.PI },
    { pos: new THREE.Vector3(-ROOM, 0, 0), ry: Math.PI / 2 },
    { pos: new THREE.Vector3(ROOM, 0, 0), ry: -Math.PI / 2 },
  ];
  for (const w of walls) {
    const wg = new THREE.Group();
    wg.position.copy(w.pos);
    wg.rotation.y = w.ry;
    const upper = new THREE.Mesh(new THREE.PlaneGeometry(ROOM * 2, ROOM_H - 1.1), wallMat);
    upper.position.y = 1.1 + (ROOM_H - 1.1) / 2;
    upper.receiveShadow = true;
    wg.add(upper);
    const lower = new THREE.Mesh(new THREE.PlaneGeometry(ROOM * 2, 1.1), panelMat);
    lower.position.y = 0.55;
    lower.receiveShadow = true;
    wg.add(lower);
    for (let x = -ROOM + 0.7; x < ROOM - 0.5; x += 1.25) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.62, 0.03), panelInset);
      p.position.set(x + 0.47, 0.58, 0.015);
      wg.add(p);
    }
    const rail = new THREE.Mesh(new THREE.BoxGeometry(ROOM * 2, 0.07, 0.06), woodMid);
    rail.position.set(0, 1.12, 0.03);
    wg.add(rail);
    const base = new THREE.Mesh(new THREE.BoxGeometry(ROOM * 2, 0.16, 0.05), woodDark);
    base.position.set(0, 0.08, 0.025);
    wg.add(base);
    const crown = new THREE.Mesh(new THREE.BoxGeometry(ROOM * 2, 0.16, 0.12), woodDark);
    crown.position.set(0, ROOM_H - 0.08, 0.06);
    wg.add(crown);
    group.add(wg);
  }

  /* ── camino in mattoni (parete di fondo, a sinistra) ── */
  const FX = -4.7;
  const FZ = -ROOM;
  const breastW = 3.0;
  const breastD = 0.55;
  const opening = { w: 1.25, h: 1.0, y: 0.28 };
  const brick = new THREE.Mesh(
    new THREE.BoxGeometry(breastW, ROOM_H, breastD),
    [
      new THREE.MeshStandardMaterial({ color: 0x2b1813, roughness: 0.9 }),
      new THREE.MeshStandardMaterial({ color: 0x2b1813, roughness: 0.9 }),
      new THREE.MeshStandardMaterial({ color: 0x1a0f0c }),
      new THREE.MeshStandardMaterial({ color: 0x1a0f0c }),
      new THREE.MeshBasicMaterial({ visible: false }),
      new THREE.MeshStandardMaterial({ color: 0x1a0f0c }),
    ],
  );
  brick.position.set(FX, ROOM_H / 2, FZ + breastD / 2);
  group.add(brick);
  const front = FZ + breastD;
  /* facciata in mattoni con il buco della bocca */
  const faceShape = new THREE.Shape();
  faceShape.moveTo(-breastW / 2, 0);
  faceShape.lineTo(breastW / 2, 0);
  faceShape.lineTo(breastW / 2, ROOM_H);
  faceShape.lineTo(-breastW / 2, ROOM_H);
  faceShape.closePath();
  const hole = new THREE.Path();
  hole.moveTo(-opening.w / 2, opening.y);
  hole.lineTo(-opening.w / 2, opening.y + opening.h);
  hole.lineTo(opening.w / 2, opening.y + opening.h);
  hole.lineTo(opening.w / 2, opening.y);
  hole.closePath();
  faceShape.holes.push(hole);
  const faceGeo = new THREE.ShapeGeometry(faceShape);
  {
    const p = faceGeo.attributes.position as THREE.BufferAttribute;
    const uv = faceGeo.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + breastW / 2) / breastW, p.getY(i) / ROOM_H);
    uv.needsUpdate = true;
  }
  const face = new THREE.Mesh(
    faceGeo,
    new THREE.MeshStandardMaterial({
      map: chimneyTexture(aniso, {
        x0: 0.5 - opening.w / breastW / 2,
        x1: 0.5 + opening.w / breastW / 2,
        y0: opening.y / ROOM_H,
        y1: (opening.y + opening.h) / ROOM_H,
      }),
      roughness: 0.92,
    }),
  );
  face.position.set(FX, 0, front);
  face.receiveShadow = true;
  group.add(face);
  /* bocca del camino */
  const fireboxMat = new THREE.MeshStandardMaterial({ color: 0x0a0605, roughness: 1 });
  /* bocca aperta davanti: fondo, fianchi e cielo, il fuoco si vede */
  const fbDepth = 0.5;
  const fbBack = new THREE.Mesh(new THREE.PlaneGeometry(opening.w, opening.h), fireboxMat);
  fbBack.position.set(FX, opening.y + opening.h / 2, front - fbDepth);
  group.add(fbBack);
  for (const sx of [-1, 1]) {
    const side = new THREE.Mesh(new THREE.PlaneGeometry(fbDepth, opening.h), fireboxMat);
    side.position.set(FX + (sx * opening.w) / 2, opening.y + opening.h / 2, front - fbDepth / 2);
    side.rotation.y = -sx * Math.PI / 2;
    group.add(side);
  }
  const fbTop = new THREE.Mesh(new THREE.PlaneGeometry(opening.w, fbDepth), fireboxMat);
  fbTop.position.set(FX, opening.y + opening.h, front - fbDepth / 2);
  fbTop.rotation.x = Math.PI / 2;
  group.add(fbTop);
  const fbFloor = new THREE.Mesh(new THREE.PlaneGeometry(opening.w, fbDepth), new THREE.MeshStandardMaterial({ color: 0x1a0d08, emissive: 0x501404, emissiveIntensity: 0.6, roughness: 1 }));
  fbFloor.position.set(FX, opening.y + 0.002, front - fbDepth / 2);
  fbFloor.rotation.x = -Math.PI / 2;
  group.add(fbFloor);
  fireboxMat.side = THREE.DoubleSide;
  /* il muro di mattoni davanti alla bocca va bucato: una "cornice" nera ai bordi e via la faccia piena */
  /* cornice in pietra */
  const stone = new THREE.MeshStandardMaterial({ color: 0x5e4e42, roughness: 0.75 });
  const sideL = new THREE.Mesh(new THREE.BoxGeometry(0.26, opening.h + 0.25, 0.14), stone);
  sideL.position.set(FX - opening.w / 2 - 0.13, (opening.h + 0.25) / 2 + 0.05, front + 0.06);
  group.add(sideL);
  const sideR = sideL.clone();
  sideR.position.x = FX + opening.w / 2 + 0.13;
  group.add(sideR);
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(opening.w + 0.52, 0.24, 0.16), stone);
  lintel.position.set(FX, opening.y + opening.h + 0.12, front + 0.07);
  group.add(lintel);
  const hearthStone = new THREE.Mesh(new THREE.BoxGeometry(breastW + 0.3, 0.08, 0.85), stone);
  hearthStone.position.set(FX, 0.04, front + 0.38);
  hearthStone.receiveShadow = true;
  group.add(hearthStone);
  /* mensola */
  const mantle = new THREE.Mesh(new RoundedBoxGeometry(breastW + 0.35, 0.14, 0.5, 2, 0.03), woodMid);
  mantle.position.set(FX, opening.y + opening.h + 0.42, front + 0.17);
  mantle.castShadow = true;
  group.add(mantle);
  const mantleY = mantle.position.y + 0.07;

  /* ceppi e fuoco */
  const bark = new THREE.MeshStandardMaterial({ color: 0x2a170c, roughness: 0.95 });
  const ember = new THREE.MeshStandardMaterial({ color: 0x1a0a04, emissive: 0xff4a10, emissiveIntensity: 1.6, roughness: 0.9 });
  for (let i = 0; i < 4; i++) {
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.085, 0.95, 10), i === 3 ? ember : bark);
    log.rotation.z = Math.PI / 2;
    log.rotation.y = (i - 1.5) * 0.28;
    log.position.set(FX + (i - 1.5) * 0.06, opening.y + 0.1 + (i === 3 ? 0.13 : 0), front - 0.28 + (i % 2) * 0.12);
    group.add(log);
  }
  const fireMats: THREE.ShaderMaterial[] = [];
  for (let i = 0; i < 3; i++) {
    const fm = flameMaterial(i * 3.7, i === 1 ? 0.9 : 0.6);
    fireMats.push(fm);
    const fl = new THREE.Mesh(new THREE.PlaneGeometry(1.0 - i * 0.12, 0.95 - i * 0.1), fm);
    fl.position.set(FX + (i - 1) * 0.08, opening.y + 0.5 - i * 0.03, front - 0.25 + i * 0.03);
    fl.rotation.y = (i - 1) * 0.55;
    group.add(fl);
  }
  /* bagliore caldo sul pavimento davanti al camino */
  const floorGlow = new THREE.Mesh(
    new THREE.PlaneGeometry(4.2, 3.2),
    new THREE.MeshBasicMaterial({ map: glow, color: new THREE.Color(0.9, 0.35, 0.08), transparent: true, opacity: 0.32, blending: THREE.AdditiveBlending, depthWrite: false }),
  );
  floorGlow.rotation.x = -Math.PI / 2;
  floorGlow.position.set(FX, 0.09, front + 1.1);
  group.add(floorGlow);
  const fireLight = new THREE.PointLight(0xff7a30, 18, 13, 2);
  fireLight.position.set(FX, opening.y + 0.55, front + 0.5);
  group.add(fireLight);

  /* scintille */
  const emberN = o.reduced ? 0 : o.compact ? 26 : 48;
  const emberPos = new Float32Array(emberN * 3);
  const emberLife = new Float32Array(emberN);
  const emberVel = new Float32Array(emberN * 2);
  const resetEmber = (i: number, life = Math.random()) => {
    emberPos[i * 3] = FX + (Math.random() - 0.5) * 0.7;
    emberPos[i * 3 + 1] = opening.y + 0.2 + Math.random() * 0.2;
    emberPos[i * 3 + 2] = front - 0.2 + Math.random() * 0.15;
    emberLife[i] = life;
    emberVel[i * 2] = (Math.random() - 0.5) * 0.12;
    emberVel[i * 2 + 1] = 0.35 + Math.random() * 0.45;
  };
  for (let i = 0; i < emberN; i++) resetEmber(i);
  const emberGeo = new THREE.BufferGeometry();
  emberGeo.setAttribute("position", new THREE.BufferAttribute(emberPos, 3));
  const embers = new THREE.Points(
    emberGeo,
    new THREE.PointsMaterial({ map: glow, color: new THREE.Color(3, 1.1, 0.25), size: 0.05, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
  );
  if (emberN) group.add(embers);

  anim.push((t, dt) => {
    for (const fm of fireMats) fm.uniforms.uTime.value = t;
    const flick = 0.78 + Math.sin(t * 9.1) * 0.08 + Math.sin(t * 15.3 + 1.3) * 0.06 + Math.sin(t * 3.7) * 0.08;
    fireLight.intensity = 18 * flick;
    (floorGlow.material as THREE.MeshBasicMaterial).opacity = 0.26 + flick * 0.08;
    ember.emissiveIntensity = 1.3 + flick * 0.6;
    for (let i = 0; i < emberN; i++) {
      emberLife[i] += dt * 0.55;
      if (emberLife[i] > 1 || emberPos[i * 3 + 1] > opening.y + opening.h - 0.05) resetEmber(i, 0);
      emberPos[i * 3] += emberVel[i * 2] * dt + Math.sin(t * 3 + i) * 0.002;
      emberPos[i * 3 + 1] += emberVel[i * 2 + 1] * dt;
    }
    if (emberN) emberGeo.attributes.position.needsUpdate = true;
  });

  /* calze sul camino */
  const stockingShape = new THREE.Shape();
  stockingShape.moveTo(-0.09, 0);
  stockingShape.lineTo(0.09, 0);
  stockingShape.lineTo(0.09, -0.3);
  stockingShape.quadraticCurveTo(0.1, -0.42, 0.22, -0.44);
  stockingShape.quadraticCurveTo(0.29, -0.46, 0.27, -0.52);
  stockingShape.quadraticCurveTo(0.24, -0.58, 0.05, -0.56);
  stockingShape.quadraticCurveTo(-0.1, -0.54, -0.09, -0.38);
  stockingShape.closePath();
  const stockingGeo = new THREE.ExtrudeGeometry(stockingShape, { depth: 0.06, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.02, bevelSegments: 3 });
  const knit = [0x9b1c2c, 0x14482f, 0x4a2373, 0x9b1c2c];
  for (let i = 0; i < 4; i++) {
    const s = new THREE.Mesh(stockingGeo, new THREE.MeshStandardMaterial({ color: knit[i], roughness: 0.9 }));
    s.position.set(FX - 1.05 + i * 0.7, mantleY - 0.12, front + 0.4);
    s.rotation.z = (i % 2 ? 1 : -1) * 0.04;
    s.castShadow = true;
    group.add(s);
    const cuff = new THREE.Mesh(new RoundedBoxGeometry(0.24, 0.09, 0.12, 2, 0.03), cream);
    cuff.position.set(s.position.x, mantleY - 0.12, front + 0.43);
    group.add(cuff);
  }

  /* candele e ghirlanda sulla mensola */
  const candleMat = new THREE.MeshStandardMaterial({ color: 0xf1e6d0, roughness: 0.6, emissive: 0x402a10, emissiveIntensity: 0.3 });
  const flames: THREE.Sprite[] = [];
  const candleXs = [-1.3, -1.12, 1.15, 1.3];
  candleXs.forEach((dx, i) => {
    const h = 0.22 + (i % 2) * 0.12;
    const c = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.038, h, 14), candleMat);
    c.position.set(FX + dx, mantleY + h / 2, front + 0.2);
    group.add(c);
    const holder = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.03, 14), brass);
    holder.position.set(FX + dx, mantleY + 0.015, front + 0.2);
    group.add(holder);
    const f = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: glow, color: new THREE.Color(2.6, 1.5, 0.5), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }),
    );
    f.scale.set(0.07, 0.13, 1);
    f.position.set(FX + dx, mantleY + h + 0.055, front + 0.2);
    group.add(f);
    flames.push(f);
  });
  const candleLight = new THREE.PointLight(0xffb060, 2.2, 3.5, 2);
  candleLight.position.set(FX, mantleY + 0.5, front + 0.4);
  anim.push((t) => {
    flames.forEach((f, i) => {
      const k = 1 + Math.sin(t * 11 + i * 2.1) * 0.08 + Math.sin(t * 23 + i) * 0.05;
      f.scale.set(0.07 * k, 0.13 * (2 - k), 1);
    });
  });

  /* ghirlanda di abete sulla mensola, con lucine */
  const garlandPts: THREE.Vector3[] = [];
  for (let i = 0; i <= 60; i++) {
    const u = i / 60;
    const x = FX - breastW / 2 - 0.05 + u * (breastW + 0.1);
    const sag = Math.abs(Math.sin(u * Math.PI * 3)) * 0.16;
    garlandPts.push(new THREE.Vector3(x, mantleY + 0.04 - sag, front + 0.42));
  }
  const gTuft = tuftGeometry(16, 31);
  const gN = 260;
  const gMesh = new THREE.InstancedMesh(gTuft, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide }), gN);
  const gr = rng(77);
  const mm = new THREE.Matrix4();
  const qq = new THREE.Quaternion();
  const gc = new THREE.Color();
  for (let i = 0; i < gN; i++) {
    const p = garlandPts[Math.floor(gr() * garlandPts.length)].clone().add(new THREE.Vector3(0, (gr() - 0.5) * 0.08, (gr() - 0.5) * 0.08));
    const d = new THREE.Vector3(gr() - 0.5, gr() - 0.5, gr() * 0.6).normalize();
    qq.setFromUnitVectors(new THREE.Vector3(0, 0, 1), d);
    mm.compose(p, qq, new THREE.Vector3(0.8, 0.8, 0.8));
    gMesh.setMatrixAt(i, mm);
    gc.setHSL(0.36 + gr() * 0.04, 0.5, 0.14 + gr() * 0.06);
    gMesh.setColorAt(i, gc);
  }
  group.add(gMesh);

  /* corona sopra il camino */
  const wreathN = 180;
  const wreath = new THREE.InstancedMesh(gTuft, gMesh.material, wreathN);
  const WY = mantleY + 1.35;
  for (let i = 0; i < wreathN; i++) {
    const a = (i / wreathN) * Math.PI * 2 * 3 + gr();
    const rr = 0.36 + (gr() - 0.5) * 0.1;
    const p = new THREE.Vector3(FX + Math.cos(a) * rr, WY + Math.sin(a) * rr, front + 0.1 + gr() * 0.08);
    const d = new THREE.Vector3(-Math.sin(a), Math.cos(a), (gr() - 0.3) * 0.8).normalize();
    qq.setFromUnitVectors(new THREE.Vector3(0, 0, 1), d);
    mm.compose(p, qq, new THREE.Vector3(1, 1, 1));
    wreath.setMatrixAt(i, mm);
    gc.setHSL(0.36 + gr() * 0.04, 0.5, 0.13 + gr() * 0.06);
    wreath.setColorAt(i, gc);
  }
  group.add(wreath);
  const bowMat = new THREE.MeshPhysicalMaterial({ color: 0xa3182c, roughness: 0.4, sheen: 1, sheenColor: new THREE.Color(0xff9aa8) });
  for (const side of [-1, 1]) {
    const loop = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.025, 8, 20), bowMat);
    loop.position.set(FX + side * 0.08, WY - 0.36, front + 0.2);
    loop.rotation.z = side * 0.6;
    loop.scale.set(1, 0.7, 1);
    group.add(loop);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.22, 0.01), bowMat);
    tail.position.set(FX + side * 0.06, WY - 0.5, front + 0.2);
    tail.rotation.z = side * 0.25;
    group.add(tail);
  }
  const berries = new THREE.MeshStandardMaterial({ color: 0xb01020, roughness: 0.3, emissive: 0x300004 });
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), berries);
    b.position.set(FX + Math.cos(a) * 0.38, WY + Math.sin(a) * 0.38, front + 0.2);
    group.add(b);
  }

  /* ── finestra (parete di fondo, a destra) ── */
  const WX = 5.3;
  const winW = 2.5;
  const winH = 2.9;
  const winY = 2.55;
  const winMat = windowMaterial();
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(winW, winH), winMat);
  glass.position.set(WX, winY, -ROOM + 0.02);
  group.add(glass);
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x1c100b, roughness: 0.5 });
  const fw = 0.12;
  for (const [w, h, x, y] of [
    [winW + fw * 2, fw, 0, winH / 2 + fw / 2],
    [winW + fw * 2, fw * 1.6, 0, -winH / 2 - fw * 0.8],
    [fw, winH, -winW / 2 - fw / 2, 0],
    [fw, winH, winW / 2 + fw / 2, 0],
    [0.05, winH, 0, 0],
    [winW, 0.05, 0, winH * 0.18],
  ] as const) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.12), frameMat);
    b.position.set(WX + x, winY + y, -ROOM + 0.06);
    group.add(b);
  }
  const sill = new THREE.Mesh(new RoundedBoxGeometry(winW + 0.5, 0.07, 0.32, 2, 0.02), woodMid);
  sill.position.set(WX, winY - winH / 2 - 0.17, -ROOM + 0.16);
  group.add(sill);
  /* luce di luna che entra */
  const moonGlow = new THREE.Mesh(
    new THREE.PlaneGeometry(2.6, 3.6),
    new THREE.MeshBasicMaterial({ map: glow, color: new THREE.Color(0.25, 0.3, 0.6), transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false }),
  );
  moonGlow.rotation.x = -Math.PI / 2;
  moonGlow.position.set(WX - 0.3, 0.02, -ROOM + 2.0);
  group.add(moonGlow);
  /* tende di velluto con le pieghe */
  const curtainMat = new THREE.MeshStandardMaterial({ color: 0x431858, roughness: 0.8, side: THREE.DoubleSide });
  const mkCurtain = (x: number, flip: number) => {
    const geo = new THREE.PlaneGeometry(0.85, ROOM_H - 0.55, 40, 1);
    const p = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const px = p.getX(i);
      const py = p.getY(i);
      const gather = 0.65 + 0.35 * Math.min(1, Math.abs(py + 0.4) / 1.6);
      p.setZ(i, Math.sin((px + 0.425) * 22) * 0.06 + 0.07);
      p.setX(i, px * gather + flip * (1 - gather) * 0.3);
    }
    geo.computeVertexNormals();
    const c = new THREE.Mesh(geo, curtainMat);
    c.position.set(x, (ROOM_H - 0.55) / 2, -ROOM + 0.18);
    c.castShadow = true;
    group.add(c);
  };
  mkCurtain(WX - winW / 2 - 0.42, 1);
  mkCurtain(WX + winW / 2 + 0.42, -1);
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, winW + 1.9, 10), brass);
  rod.rotation.z = Math.PI / 2;
  rod.position.set(WX, ROOM_H - 0.5, -ROOM + 0.22);
  group.add(rod);
  anim.push((t) => {
    winMat.uniforms.uTime.value = t;
  });

  /* ── scaffale di vinili (parete sinistra) ── */
  const SX = -ROOM + 0.25;
  const shelf = new THREE.Group();
  const shelfW = 3.4;
  const shelfH = 2.5;
  const side1 = new THREE.Mesh(new THREE.BoxGeometry(0.42, shelfH, 0.05), woodMid);
  side1.position.set(0, shelfH / 2, -shelfW / 2);
  shelf.add(side1);
  const side2 = side1.clone();
  side2.position.z = shelfW / 2;
  shelf.add(side2);
  for (let i = 0; i < 4; i++) {
    const s = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.04, shelfW), woodMid);
    s.position.set(0, 0.1 + i * 0.75, 0);
    s.receiveShadow = true;
    shelf.add(s);
  }
  const sleeveGeo = new THREE.BoxGeometry(0.31, 0.31, 0.014);
  const sleeveN = 150;
  const sleeves = new THREE.InstancedMesh(sleeveGeo, new THREE.MeshStandardMaterial({ roughness: 0.6 }), sleeveN);
  const sr = rng(99);
  let si = 0;
  for (let lvl = 0; lvl < 3 && si < sleeveN; lvl++) {
    let z = -shelfW / 2 + 0.06;
    while (z < shelfW / 2 - 0.06 && si < sleeveN) {
      if (sr() < 0.06) {
        z += 0.25;
        continue;
      }
      const lean = 0;
      mm.compose(
        new THREE.Vector3(0.0, 0.12 + lvl * 0.75 + 0.155, z),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(lean, 0, 0)),
        new THREE.Vector3(1, 0.85 + sr() * 0.15, 1),
      );
      sleeves.setMatrixAt(si, mm);
      gc.setHSL(sr(), 0.1 + sr() * 0.3, sr() < 0.55 ? 0.03 + sr() * 0.04 : 0.08 + sr() * 0.1);
      sleeves.setColorAt(si, gc);
      si++;
      z += 0.024 + sr() * 0.012;
    }
  }
  sleeves.count = si;
  shelf.add(sleeves);
  /* copertine esposte in alto */
  for (let i = 0; i < 3; i++) {
    const cover = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.42, 0.42), [
      new THREE.MeshStandardMaterial({ map: artTexture(40 + i), roughness: 0.5 }),
      cream,
      cream,
      cream,
      cream,
      cream,
    ]);
    cover.position.set(0.05, 0.12 + 3 * 0.75 + 0.23, -1.05 + i * 1.05);
    cover.rotation.z = -0.08;
    shelf.add(cover);
  }
  shelf.position.set(SX, 0, -1.2);
  group.add(shelf);

  /* quadri */
  const mkFrame = (pos: THREE.Vector3, ry: number, w: number, h: number, seed: number) => {
    const g = new THREE.Group();
    const fr = new THREE.Mesh(new THREE.BoxGeometry(w + 0.12, h + 0.12, 0.05), brass);
    g.add(fr);
    const art = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: artTexture(seed), roughness: 0.65 }));
    art.position.z = 0.027;
    g.add(art);
    g.position.copy(pos);
    g.rotation.y = ry;
    group.add(g);
  };
  mkFrame(new THREE.Vector3(-ROOM + 0.04, 3.4, 2.3), Math.PI / 2, 0.9, 1.15, 7);
  mkFrame(new THREE.Vector3(-ROOM + 0.04, 3.2, 3.6), Math.PI / 2, 0.6, 0.75, 8);
  mkFrame(new THREE.Vector3(-2.2, 3.3, ROOM - 0.04), Math.PI, 1.2, 0.9, 9);
  mkFrame(new THREE.Vector3(2.4, 3.1, ROOM - 0.04), Math.PI, 0.8, 1.0, 10);

  /* ── divano di velluto (parete destra) ── */
  const velvet = new THREE.MeshPhysicalMaterial({ color: 0x3a1a55, roughness: 0.8, sheen: 1, sheenColor: new THREE.Color(0xb98cff), sheenRoughness: 0.45 });
  const sofa = new THREE.Group();
  const sb = new THREE.Mesh(new RoundedBoxGeometry(2.7, 0.42, 1.0, 4, 0.08), velvet);
  sb.position.y = 0.34;
  sofa.add(sb);
  for (let i = 0; i < 3; i++) {
    const seat = new THREE.Mesh(new RoundedBoxGeometry(0.82, 0.18, 0.86, 4, 0.08), velvet);
    seat.position.set(-0.86 + i * 0.86, 0.62, 0.06);
    sofa.add(seat);
    const back = new THREE.Mesh(new RoundedBoxGeometry(0.82, 0.62, 0.24, 4, 0.1), velvet);
    back.position.set(-0.86 + i * 0.86, 0.98, -0.36);
    back.rotation.x = -0.12;
    sofa.add(back);
  }
  for (const s of [-1, 1]) {
    const arm = new THREE.Mesh(new RoundedBoxGeometry(0.26, 0.62, 1.0, 4, 0.1), velvet);
    arm.position.set(s * 1.36, 0.6, 0);
    sofa.add(arm);
  }
  for (const [x, c] of [
    [-0.85, 0x9b1c2c],
    [0.75, 0xd8b05a],
  ] as const) {
    const pillow = new THREE.Mesh(
      new RoundedBoxGeometry(0.46, 0.42, 0.14, 4, 0.07),
      new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.7, sheen: 1, sheenColor: new THREE.Color(0xffffff) }),
    );
    pillow.position.set(x, 0.96, -0.16);
    pillow.rotation.set(-0.25, 0, x < 0 ? 0.18 : -0.12);
    sofa.add(pillow);
  }
  /* coperta a quadri sul bracciolo */
  const throwTex = wrapTexture(3);
  const thr = new THREE.Mesh(new RoundedBoxGeometry(0.5, 0.05, 1.04, 2, 0.02), new THREE.MeshStandardMaterial({ map: throwTex, roughness: 0.9 }));
  thr.position.set(1.36, 0.93, 0);
  sofa.add(thr);
  for (const l of [-1.2, 1.2]) for (const z of [-0.4, 0.4]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.025, 0.14, 8), brass);
    leg.position.set(l, 0.07, z);
    sofa.add(leg);
  }
  sofa.traverse((x) => {
    if ((x as THREE.Mesh).isMesh) {
      x.castShadow = true;
      x.receiveShadow = true;
    }
  });
  sofa.position.set(ROOM - 0.62, 0, 0.6);
  sofa.rotation.y = -Math.PI / 2;
  group.add(sofa);
  const sofaShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.6, 3.4),
    new THREE.MeshBasicMaterial({ map: blob, transparent: true, opacity: 0.55, depthWrite: false }),
  );
  sofaShadow.rotation.x = -Math.PI / 2;
  sofaShadow.position.set(ROOM - 0.62, 0.012, 0.6);
  group.add(sofaShadow);

  /* tavolino con giradischi accanto al divano */
  const tableX = ROOM - 0.55;
  const tableZ = -1.55;
  const top = new THREE.Mesh(new RoundedBoxGeometry(0.75, 0.06, 0.6, 2, 0.02), woodMid);
  top.position.set(tableX, 0.62, tableZ);
  top.castShadow = true;
  group.add(top);
  for (const lx of [-0.3, 0.3]) for (const lz of [-0.24, 0.24]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.018, 0.6, 8), woodDark);
    leg.position.set(tableX + lz, 0.3, tableZ + lx);
    group.add(leg);
  }
  const deck = new THREE.Mesh(new RoundedBoxGeometry(0.46, 0.09, 0.38, 2, 0.02), woodDark);
  deck.position.set(tableX, 0.695, tableZ);
  group.add(deck);
  const platter = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.012, 40), new THREE.MeshStandardMaterial({ color: 0x222226, metalness: 0.8, roughness: 0.3 }));
  platter.position.set(tableX, 0.745, tableZ + 0.04);
  group.add(platter);
  const record = new THREE.Mesh(
    new THREE.CircleGeometry(0.145, 48),
    new THREE.MeshPhysicalMaterial({ map: vinylTexture("VINILI", "#4a1f78", "#5fe6ff"), roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.2 }),
  );
  record.rotation.x = -Math.PI / 2;
  record.position.set(tableX, 0.753, tableZ + 0.04);
  group.add(record);
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.24, 6), brass);
  arm.rotation.set(Math.PI / 2, 0, 0.6);
  arm.position.set(tableX - 0.12, 0.77, tableZ - 0.06);
  group.add(arm);
  anim.push((t) => {
    record.rotation.z = -t * 3.49; /* 33 giri */
  });

  /* lampada da terra */
  const lampX = ROOM - 0.6;
  const lampZ = 2.55;
  const lampBase = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 0.04, 24), brass);
  lampBase.position.set(lampX, 0.02, lampZ);
  group.add(lampBase);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 1.75, 8), brass);
  pole.position.set(lampX, 0.9, lampZ);
  group.add(pole);
  const shade = new THREE.Mesh(
    new THREE.CylinderGeometry(0.2, 0.3, 0.36, 28, 1, true),
    new THREE.MeshStandardMaterial({ color: 0xf0dcc0, emissive: 0xffa860, emissiveIntensity: 1.3, roughness: 0.8, side: THREE.DoubleSide }),
  );
  shade.position.set(lampX, 1.85, lampZ);
  group.add(shade);
  const lampLight = new THREE.PointLight(0xffb878, 9, 7, 2);
  lampLight.position.set(lampX, 1.75, lampZ);
  group.add(lampLight);

  /* porta (parete davanti) */
  const doorG = new THREE.Group();
  const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(1.25, 2.45, 0.1), woodDark);
  doorFrame.position.y = 1.22;
  doorG.add(doorFrame);
  const door = new THREE.Mesh(new THREE.BoxGeometry(1.05, 2.3, 0.06), woodMid);
  door.position.set(0, 1.15, 0.03);
  doorG.add(door);
  for (const y of [0.6, 1.65]) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.75, 0.03), woodDark);
    p.position.set(0, y, 0.07);
    doorG.add(p);
  }
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 10), brass);
  knob.position.set(0.4, 1.1, 0.1);
  doorG.add(knob);
  doorG.position.set(4.6, 0, ROOM - 0.03);
  doorG.rotation.y = Math.PI;
  group.add(doorG);

  /* catene di lucine sotto il soffitto, a festoni */
  const strandBulbs: THREE.Vector3[] = [];
  const wirePts: THREE.Vector3[][] = [];
  const festoon = (a: THREE.Vector3, b: THREE.Vector3, swags: number, sag: number) => {
    const pts: THREE.Vector3[] = [];
    const N = swags * 24;
    for (let i = 0; i <= N; i++) {
      const u = i / N;
      const p = a.clone().lerp(b, u);
      p.y -= Math.sin(((u * swags) % 1) * Math.PI) * sag;
      pts.push(p);
      if (i % 4 === 2) strandBulbs.push(p.clone().add(new THREE.Vector3(0, -0.05, 0)));
    }
    wirePts.push(pts);
  };
  const yS = ROOM_H - 0.32;
  const inset = 0.18;
  festoon(new THREE.Vector3(-ROOM + inset, yS, -ROOM + inset), new THREE.Vector3(ROOM - inset, yS, -ROOM + inset), 7, 0.45);
  festoon(new THREE.Vector3(-ROOM + inset, yS, ROOM - inset), new THREE.Vector3(ROOM - inset, yS, ROOM - inset), 7, 0.45);
  festoon(new THREE.Vector3(-ROOM + inset, yS, -ROOM + inset), new THREE.Vector3(-ROOM + inset, yS, ROOM - inset), 7, 0.45);
  festoon(new THREE.Vector3(ROOM - inset, yS, -ROOM + inset), new THREE.Vector3(ROOM - inset, yS, ROOM - inset), 7, 0.45);
  const wireMat = new THREE.MeshBasicMaterial({ color: 0x0c0806 });
  for (const pts of wirePts) {
    const tube = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), pts.length, 0.006, 4, false), wireMat);
    group.add(tube);
  }
  const sbGeo = new THREE.SphereGeometry(0.035, 8, 6);
  sbGeo.scale(1, 1.4, 1);
  const strand = new THREE.InstancedMesh(sbGeo, new THREE.MeshBasicMaterial({ color: 0xffffff }), strandBulbs.length);
  const strandBase: THREE.Color[] = [];
  const strandCols = [new THREE.Color(1, 0.7, 0.35), new THREE.Color(1, 0.45, 0.25), new THREE.Color(0.9, 0.4, 1), new THREE.Color(0.4, 0.85, 1), new THREE.Color(1, 0.85, 0.5)];
  strandBulbs.forEach((p, i) => {
    mm.makeTranslation(p.x, p.y, p.z);
    strand.setMatrixAt(i, mm);
    const c = strandCols[i % strandCols.length].clone().multiplyScalar(2.6);
    strandBase.push(c);
    strand.setColorAt(i, c);
  });
  group.add(strand);

  /* tappeto e ombra sotto l'albero */
  const rug = new THREE.Mesh(new THREE.CircleGeometry(2.9, 96), new THREE.MeshLambertMaterial({ map: rugTexture(aniso) }));
  rug.rotation.x = -Math.PI / 2;
  rug.position.y = 0.012;
  rug.receiveShadow = true;
  group.add(rug);
  /* disco vero, con spessore: niente sfarfallio col tappeto */
  const skirt = new THREE.Mesh(
    new THREE.CylinderGeometry(1.0, 1.0, 0.025, 96),
    new THREE.MeshPhysicalMaterial({ map: vinylTexture("VINILI", "#5b2a86", "#f1d58a"), roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.15 }),
  );
  skirt.position.y = 0.0245;
  skirt.receiveShadow = true;
  group.add(skirt);
  const treeShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(4.4, 4.4),
    new THREE.MeshBasicMaterial({ map: blob, transparent: true, opacity: 0.6, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
  );
  treeShadow.rotation.x = -Math.PI / 2;
  treeShadow.position.y = 0.014;
  group.add(treeShadow);

  return {
    group,
    strand,
    strandBase,
    update: (t: number, dt: number) => anim.forEach((f) => f(t, dt)),
  };
}

/* ───────────── mondo ───────────── */

export function buildAlberoWorld(o: Opts): AlberoWorld {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0a0608);
  scene.fog = new THREE.FogExp2(0x0d0709, 0.028);

  const glow = glowTexture();
  const blob = blobShadowTexture();

  /* luci della stanza */
  const hemi = new THREE.HemisphereLight(0x46365e, 0x2a160c, 0.5);
  scene.add(hemi);
  const moon = new THREE.DirectionalLight(0x8ea4ff, 0.3);
  moon.position.set(5, 6, -12);
  scene.add(moon);
  /* faretto dal soffitto sull'albero: unica luce con ombre, calcolate una volta sola */
  const spot = new THREE.SpotLight(0xffd6a8, 20, 16, 0.6, 0.9, 2);
  spot.position.set(2.2, ROOM_H - 0.2, 4.2);
  spot.target.position.set(0, 1.6, 0);
  spot.castShadow = !o.reduced;
  spot.shadow.mapSize.set(o.compact ? 512 : 1024, o.compact ? 512 : 1024);
  spot.shadow.bias = -0.0004;
  spot.shadow.normalBias = 0.02;
  spot.shadow.radius = 6;
  scene.add(spot);
  scene.add(spot.target);
  const fill = new THREE.PointLight(0x9a7bff, 2.2, 8, 2);
  fill.position.set(-2.5, 1.6, 3.8);

  const room = buildRoom(o, glow, blob);
  scene.add(room.group);
  const tree = buildTree(o, glow);
  scene.add(tree.group);
  const gifts = buildGifts(o);
  scene.add(gifts);

  const hitCone = new THREE.Mesh(
    new THREE.ConeGeometry(TREE3_R_BOT * 0.98, TREE3_H, 24, 1, true),
    new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide }),
  );
  hitCone.position.y = TREE3_Y0 + TREE3_H * 0.5;
  scene.add(hitCone);
  const occluder = new THREE.Mesh(
    new THREE.ConeGeometry(TREE3_R_BOT * 0.8, TREE3_H * 0.98, 32, 1, false),
    new THREE.MeshBasicMaterial({ visible: false }),
  );
  occluder.position.y = TREE3_Y0 + TREE3_H * 0.49;
  occluder.updateMatrixWorld(true);
  scene.add(occluder);

  let lightsOn = 1;
  const bulbCol = new THREE.Color();
  const update = (t: number, dt: number) => {
    room.update(t, dt);
    tree.star.rotation.y = t * 0.35;
    const pulse = 1 + Math.sin(t * 2.2) * 0.06;
    tree.starGlow.scale.setScalar(0.6 * pulse * (0.2 + 0.8 * lightsOn));
    /* scintillio */
    const { bulbs, bulbBase, bulbPhase } = tree;
    for (let i = 0; i < bulbs.count; i++) {
      const tw = 0.9 + 0.1 * Math.sin(t * 1.4 + bulbPhase[i]);
      bulbCol.copy(bulbBase[i]).multiplyScalar(tw * lightsOn + 0.04);
      bulbs.setColorAt(i, bulbCol);
    }
    if (bulbs.instanceColor) bulbs.instanceColor.needsUpdate = true;
    const s = room.strand;
    for (let i = 0; i < s.count; i++) {
      const tw = 0.8 + 0.2 * Math.sin(t * 0.9 + i * 0.7);
      bulbCol.copy(room.strandBase[i]).multiplyScalar(tw * (0.25 + 0.75 * lightsOn));
      s.setColorAt(i, bulbCol);
    }
    if (s.instanceColor) s.instanceColor.needsUpdate = true;
  };

  /* riflessi: forti solo su metallo e vetro, quasi nulli su tessuti, legno e carta */
  scene.traverse((obj) => {
    const mat = (obj as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
    const list = Array.isArray(mat) ? mat : mat ? [mat] : [];
    for (const x of list) {
      const m = x as THREE.MeshStandardMaterial & { clearcoat?: number };
      if (!("envMapIntensity" in m)) continue;
      const shiny = (m.metalness ?? 0) > 0.5 || (m.clearcoat ?? 0) > 0.5;
      m.envMapIntensity = shiny ? 2.6 : Math.min(m.envMapIntensity ?? 1, 0.12);
    }
  });

  const setLightsOn = (k: number) => {
    lightsOn = Math.max(0, Math.min(1, k));
    tree.inner.forEach((l) => (l.intensity = 3.2 * lightsOn));
    tree.starLight.intensity = 1.2 * lightsOn;
    (tree.star.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.08 + 0.62 * lightsOn;
  };

  const dispose = () => {
    scene.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      const mat = m.material as THREE.Material | THREE.Material[] | undefined;
      const list = Array.isArray(mat) ? mat : mat ? [mat] : [];
      for (const x of list) {
        for (const v of Object.values(x)) if (v && (v as THREE.Texture).isTexture) (v as THREE.Texture).dispose();
        x.dispose();
      }
    });
    glow.dispose();
    blob.dispose();
  };

  return { scene, hitCone, hooks: tree.hooks, occluder, setLightsOn, update, dispose };
}

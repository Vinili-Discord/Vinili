"use client";

import type { ReactNode } from "react";
import type { AlberoStickerDef } from "@/lib/alberoStickerCatalog";
import { cn } from "@/lib/cn";

type Draw = () => ReactNode;

function starPts(cx: number, cy: number, r: number, n = 5) {
  const pts: string[] = [];
  for (let i = 0; i < n * 2; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / n;
    const rad = i % 2 === 0 ? r : r * 0.42;
    pts.push(`${cx + Math.cos(a) * rad},${cy + Math.sin(a) * rad}`);
  }
  return pts.join(" ");
}

const DRAW: Record<string, Draw> = {
  "abete-classico": () => (
    <>
      <path d="M50 14 L72 42 H62 L78 62 H60 L82 82 H18 L40 62 H22 L38 42 H28 Z" fill="#1f7a48" />
      <rect x="46" y="82" width="8" height="10" rx="1" fill="#6b3f1c" />
    </>
  ),
  "abete-innevato": () => (
    <>
      <path d="M50 14 L72 42 H62 L78 62 H60 L82 82 H18 L40 62 H22 L38 42 H28 Z" fill="#246b4a" />
      <path d="M28 42 L38 42 L50 22 L62 42 L72 42 L50 14 Z" fill="#eef6ff" />
      <path d="M22 62 L40 62 L50 46 L60 62 L78 62 L62 48 L50 58 L38 48 Z" fill="#f4f8ff" opacity={0.9} />
      <rect x="46" y="82" width="8" height="10" rx="1" fill="#6b3f1c" />
    </>
  ),
  "abete-luci": () => (
    <>
      <path d="M50 14 L72 42 H62 L78 62 H60 L82 82 H18 L40 62 H22 L38 42 H28 Z" fill="#17663c" />
      <rect x="46" y="82" width="8" height="10" rx="1" fill="#6b3f1c" />
      <circle cx="42" cy="40" r="3.2" fill="#ffd24a" />
      <circle cx="58" cy="48" r="3.2" fill="#ff5a5a" />
      <circle cx="36" cy="62" r="3.2" fill="#5ad0ff" />
      <circle cx="64" cy="68" r="3.2" fill="#ffd24a" />
      <circle cx="50" cy="74" r="3.2" fill="#ff7ad9" />
    </>
  ),
  "abete-rosa": () => (
    <>
      <path d="M50 14 L72 42 H62 L78 62 H60 L82 82 H18 L40 62 H22 L38 42 H28 Z" fill="#d46a9a" />
      <path d="M36 58 L50 38 L64 58 Z" fill="#f3b6d2" />
      <rect x="46" y="82" width="8" height="10" rx="1" fill="#8a4a62" />
    </>
  ),
  "abete-biscotto": () => (
    <>
      <path d="M50 16 L74 44 H64 L80 64 H62 L84 84 H16 L38 64 H20 L36 44 H26 Z" fill="#c9843a" />
      <circle cx="42" cy="50" r="3" fill="#fff4dc" />
      <circle cx="58" cy="58" r="3" fill="#e85a4a" />
      <circle cx="50" cy="70" r="3" fill="#fff4dc" />
      <rect x="46" y="84" width="8" height="8" rx="1" fill="#8a5420" />
    </>
  ),
  "ghirlanda-agrifoglio": () => (
    <>
      <circle cx="50" cy="52" r="26" fill="none" stroke="#1f7a48" strokeWidth="11" />
      <circle cx="50" cy="28" r="5.5" fill="#c23b4a" />
      <circle cx="28" cy="44" r="5" fill="#c23b4a" />
      <circle cx="72" cy="44" r="5" fill="#c23b4a" />
      <circle cx="36" cy="72" r="4.5" fill="#c23b4a" />
      <circle cx="64" cy="72" r="4.5" fill="#c23b4a" />
    </>
  ),
  "ghirlanda-stellata": () => (
    <>
      <circle cx="50" cy="52" r="26" fill="none" stroke="#1f7a48" strokeWidth="11" />
      <polygon points={starPts(50, 24, 8)} fill="#e8c45a" />
      <polygon points={starPts(26, 50, 6)} fill="#e8c45a" />
      <polygon points={starPts(74, 50, 6)} fill="#e8c45a" />
      <polygon points={starPts(50, 78, 6)} fill="#e8c45a" />
    </>
  ),
  "ramo-pino": () => (
    <>
      <path d="M22 70 C40 62 52 40 58 22" fill="none" stroke="#6b3f1c" strokeWidth="4" strokeLinecap="round" />
      <path d="M34 62 L22 50 M42 54 L28 40 M50 44 L38 28 M54 34 L46 18" stroke="#1f7a48" strokeWidth="3.5" strokeLinecap="round" />
    </>
  ),
  vischio: () => (
    <>
      <ellipse cx="38" cy="48" rx="16" ry="10" fill="#3d8a52" transform="rotate(-25 38 48)" />
      <ellipse cx="62" cy="48" rx="16" ry="10" fill="#2f7a44" transform="rotate(25 62 48)" />
      <circle cx="50" cy="54" r="4" fill="#c9d46a" />
      <circle cx="44" cy="58" r="3.5" fill="#d4de7a" />
      <circle cx="56" cy="58" r="3.5" fill="#d4de7a" />
    </>
  ),
  "luci-natalizie": () => (
    <>
      <path d="M16 38 C34 22 48 52 62 30 C74 14 86 40 90 28" fill="none" stroke="#3a2a18" strokeWidth="3" />
      <circle cx="22" cy="34" r="5" fill="#ff5a5a" />
      <circle cx="40" cy="30" r="5" fill="#ffd24a" />
      <circle cx="56" cy="40" r="5" fill="#4ad07a" />
      <circle cx="72" cy="24" r="5" fill="#5ad0ff" />
      <circle cx="86" cy="32" r="5" fill="#ff7ad9" />
    </>
  ),

  "pacco-rosso": () => (
    <>
      <rect x="24" y="40" width="52" height="42" rx="4" fill="#c23b4a" />
      <rect x="46" y="40" width="8" height="42" fill="#e8c45a" />
      <rect x="24" y="56" width="52" height="8" fill="#e8c45a" />
      <path d="M38 40 C38 28 50 30 50 40 C50 30 62 28 62 40" fill="none" stroke="#e8c45a" strokeWidth="4" />
    </>
  ),
  "pacco-kraft": () => (
    <>
      <rect x="22" y="38" width="56" height="44" rx="3" fill="#c4a06a" />
      <rect x="46" y="38" width="8" height="44" fill="#5a3a1c" />
      <path d="M36 38 C36 26 50 28 50 38 C50 28 64 26 64 38" fill="none" stroke="#5a3a1c" strokeWidth="3.5" />
    </>
  ),
  "regalo-innevato": () => (
    <>
      <rect x="24" y="44" width="52" height="38" rx="4" fill="#4a7fb8" />
      <rect x="46" y="44" width="8" height="38" fill="#eef6ff" />
      <path d="M24 50 C32 42 40 52 50 44 C60 36 70 50 76 44 L76 38 H24 Z" fill="#f4f8ff" />
    </>
  ),
  "pila-regali": () => (
    <>
      <rect x="30" y="58" width="44" height="26" rx="3" fill="#c23b4a" />
      <rect x="24" y="38" width="36" height="22" rx="3" fill="#2f7a55" />
      <rect x="42" y="20" width="28" height="20" rx="3" fill="#e8c45a" />
      <rect x="50" y="58" width="5" height="26" fill="#fff1bd" />
      <rect x="40" y="38" width="5" height="22" fill="#fff1bd" />
    </>
  ),
  "borsa-regali": () => (
    <>
      <path d="M28 40 H72 L68 84 H32 Z" fill="#c23b4a" />
      <path d="M40 40 C40 26 50 26 50 40" fill="none" stroke="#8a2a32" strokeWidth="4" />
      <path d="M60 40 C60 26 50 26 50 40" fill="none" stroke="#8a2a32" strokeWidth="4" />
      <rect x="46" y="52" width="8" height="22" fill="#e8c45a" />
    </>
  ),
  "pallina-righe": () => (
    <>
      <circle cx="50" cy="56" r="24" fill="#c23b4a" />
      <path d="M28 48 H72 M26 58 H74 M30 68 H70" stroke="#fff1bd" strokeWidth="4" />
      <rect x="46" y="24" width="8" height="10" rx="1" fill="#e8c45a" />
    </>
  ),
  "pallina-ghiaccio": () => (
    <>
      <circle cx="50" cy="56" r="24" fill="#7ec8e0" />
      <circle cx="42" cy="46" r="7" fill="#eef8ff" opacity={0.7} />
      <rect x="46" y="24" width="8" height="10" rx="1" fill="#c5e8f4" />
    </>
  ),
  "pallina-stellata": () => (
    <>
      <circle cx="50" cy="56" r="24" fill="#6a3a8a" />
      <polygon points={starPts(50, 54, 10)} fill="#e8c45a" />
      <polygon points={starPts(36, 44, 4)} fill="#fff1bd" />
      <polygon points={starPts(66, 62, 4)} fill="#fff1bd" />
      <rect x="46" y="24" width="8" height="10" rx="1" fill="#e8c45a" />
    </>
  ),
  "calza-natale": () => (
    <>
      <path d="M40 22 H60 V50 C60 50 78 54 78 66 C78 76 68 82 56 82 H40 Z" fill="#c23b4a" />
      <rect x="38" y="18" width="24" height="12" rx="3" fill="#f4f0e4" />
    </>
  ),
  "calza-righe": () => (
    <>
      <path d="M40 22 H60 V50 C60 50 78 54 78 66 C78 76 68 82 56 82 H40 Z" fill="#2f7a55" />
      <path d="M40 36 H60 M40 48 H60 M42 62 H70" stroke="#c23b4a" strokeWidth="4" />
      <rect x="38" y="18" width="24" height="12" rx="3" fill="#e8c45a" />
    </>
  ),
  "fiocco-raso": () => (
    <>
      <ellipse cx="32" cy="48" rx="16" ry="13" fill="#c23b4a" />
      <ellipse cx="68" cy="48" rx="16" ry="13" fill="#c23b4a" />
      <circle cx="50" cy="50" r="9" fill="#e8c45a" />
      <path d="M50 58 L40 82 L50 72 L60 82 Z" fill="#c23b4a" />
    </>
  ),
  festoni: () => (
    <>
      <path d="M12 36 C28 58 40 20 50 42 C60 64 74 22 90 40" fill="none" stroke="#c23b4a" strokeWidth="5" />
      <path d="M12 48 C30 70 42 32 54 52 C66 72 78 34 90 52" fill="none" stroke="#e8c45a" strokeWidth="5" />
      <circle cx="28" cy="48" r="4" fill="#2f7a55" />
      <circle cx="50" cy="38" r="4" fill="#4a7fb8" />
      <circle cx="72" cy="44" r="4" fill="#c23b4a" />
    </>
  ),

  "fiocco-neve": () => (
    <g stroke="#dceaf8" strokeWidth="3.2" strokeLinecap="round" fill="none">
      <path d="M50 18 V82 M22 50 H78 M30 30 L70 70 M70 30 L30 70" />
      <path d="M50 26 L44 34 M50 26 L56 34 M50 74 L44 66 M50 74 L56 66" />
    </g>
  ),
  "fiocco-dorato": () => (
    <g stroke="#e8c45a" strokeWidth="3.4" strokeLinecap="round" fill="none">
      <path d="M50 16 V84 M18 50 H82 M28 28 L72 72 M72 28 L28 72" />
      <circle cx="50" cy="50" r="5" fill="#fff1bd" stroke="none" />
    </g>
  ),
  "fiocco-rosa": () => (
    <g stroke="#e89ab8" strokeWidth="3.4" strokeLinecap="round" fill="none">
      <path d="M50 16 V84 M18 50 H82 M28 28 L72 72 M72 28 L28 72" />
      <circle cx="50" cy="50" r="6" fill="#f7c8de" stroke="none" />
    </g>
  ),
  "cristallo-ghiaccio": () => (
    <>
      <path d="M50 16 L70 50 L50 84 L30 50 Z" fill="#9ad4e8" />
      <path d="M50 16 L58 50 L50 84 L42 50 Z" fill="#e8f6ff" />
    </>
  ),
  "pupazzo-classico": () => (
    <>
      <circle cx="50" cy="70" r="16" fill="#eef2f6" stroke="#9aa8b4" strokeWidth="1.5" />
      <circle cx="50" cy="44" r="12" fill="#eef2f6" stroke="#9aa8b4" strokeWidth="1.5" />
      <circle cx="46" cy="42" r="1.8" fill="#2a1c12" />
      <circle cx="54" cy="42" r="1.8" fill="#2a1c12" />
      <path d="M50 46 L58 48 L50 50 Z" fill="#e07a3a" />
    </>
  ),
  "pupazzo-berretto": () => (
    <>
      <circle cx="50" cy="72" r="16" fill="#eef2f6" stroke="#9aa8b4" strokeWidth="1.5" />
      <circle cx="50" cy="48" r="12" fill="#eef2f6" stroke="#9aa8b4" strokeWidth="1.5" />
      <path d="M38 40 H62 L58 24 H42 Z" fill="#c23b4a" />
      <circle cx="58" cy="22" r="5" fill="#f4f0e4" />
      <rect x="36" y="62" width="28" height="6" rx="2" fill="#c23b4a" />
    </>
  ),
  "pupazzo-blu": () => (
    <>
      <circle cx="50" cy="70" r="16" fill="#c5dff5" stroke="#4a7fb8" strokeWidth="1.5" />
      <circle cx="50" cy="44" r="12" fill="#c5dff5" stroke="#4a7fb8" strokeWidth="1.5" />
      <circle cx="46" cy="42" r="1.8" fill="#1a2a40" />
      <circle cx="54" cy="42" r="1.8" fill="#1a2a40" />
      <path d="M50 46 L58 48 L50 50 Z" fill="#e07a3a" />
    </>
  ),
  "palla-vetro": () => (
    <>
      <circle cx="50" cy="52" r="26" fill="#8ecae6" opacity={0.55} />
      <circle cx="50" cy="52" r="26" fill="none" stroke="#cfe8f4" strokeWidth="3" />
      <circle cx="40" cy="42" r="6" fill="#ffffff" opacity={0.45} />
      <rect x="42" y="78" width="16" height="8" rx="2" fill="#6b3f1c" />
    </>
  ),
  pattini: () => (
    <>
      <path d="M28 48 H58 L70 62 H28 Z" fill="#c23b4a" />
      <path d="M28 64 H74" stroke="#c0c8d0" strokeWidth="4" strokeLinecap="round" />
      <path d="M34 64 V70 M50 64 V70 M66 64 V70" stroke="#c0c8d0" strokeWidth="3" />
    </>
  ),
  "slitta-neve": () => (
    <>
      <rect x="26" y="40" width="50" height="18" rx="3" fill="#c23b4a" />
      <path d="M22 62 C30 70 70 70 80 58" fill="none" stroke="#c0c8d0" strokeWidth="4" strokeLinecap="round" />
      <rect x="32" y="28" width="12" height="14" fill="#e8c45a" />
    </>
  ),

  "stella-cometa": () => (
    <>
      <path d="M18 62 C28 50 40 48 52 44" fill="none" stroke="#fff1bd" strokeWidth="5" strokeLinecap="round" />
      <path d="M16 48 C30 46 42 42 52 40" fill="none" stroke="#e8c45a" strokeWidth="3" strokeLinecap="round" />
      <polygon points={starPts(68, 38, 16)} fill="#e8c45a" />
    </>
  ),
  "stella-dorata": () => <polygon points={starPts(50, 50, 32)} fill="#e8c45a" />,
  "stella-ghiaccio": () => (
    <>
      <polygon points={starPts(50, 50, 32)} fill="#b8e0f0" />
      <polygon points={starPts(50, 50, 16)} fill="#eef8ff" />
    </>
  ),
  "scintilla-rossa": () => (
    <>
      <polygon points={starPts(50, 50, 14, 8)} fill="#ff5a5a" />
      <path d="M50 18 V30 M50 70 V82 M18 50 H30 M70 50 H82" stroke="#ff8a8a" strokeWidth="3" strokeLinecap="round" />
    </>
  ),
  "cielo-stelle": () => (
    <>
      <polygon points={starPts(32, 34, 8)} fill="#e8c45a" />
      <polygon points={starPts(68, 28, 6)} fill="#fff1bd" />
      <polygon points={starPts(54, 58, 10)} fill="#e8c45a" />
      <polygon points={starPts(28, 70, 5)} fill="#fff1bd" />
      <polygon points={starPts(76, 66, 7)} fill="#d4a24a" />
    </>
  ),
  "luna-vigilia": () => (
    <path d="M62 24 A26 26 0 1 0 62 76 A20 20 0 1 1 62 24 Z" fill="#e8c45a" />
  ),
  "notte-stellata": () => (
    <>
      <path d="M16 72 C28 54 40 78 52 58 C64 40 78 70 86 56 V84 H16 Z" fill="#3a2458" />
      <polygon points={starPts(30, 30, 5)} fill="#e8c45a" />
      <polygon points={starPts(62, 24, 4)} fill="#fff1bd" />
      <circle cx="74" cy="36" r="8" fill="#e8c45a" />
    </>
  ),
  aureola: () => (
    <>
      <ellipse cx="50" cy="28" rx="22" ry="8" fill="none" stroke="#e8c45a" strokeWidth="5" />
      <circle cx="50" cy="58" r="18" fill="#f0d9b8" />
      <circle cx="44" cy="56" r="2" fill="#2a1c12" />
      <circle cx="56" cy="56" r="2" fill="#2a1c12" />
    </>
  ),
  "angelo-natale": () => (
    <>
      <ellipse cx="28" cy="56" rx="14" ry="20" fill="#f4f0e4" />
      <ellipse cx="72" cy="56" rx="14" ry="20" fill="#f4f0e4" />
      <path d="M38 78 L50 42 L62 78 Z" fill="#fff1bd" />
      <circle cx="50" cy="36" r="10" fill="#f0d9b8" />
      <ellipse cx="50" cy="26" rx="12" ry="4" fill="#e8c45a" />
    </>
  ),
  "fuochi-festa": () => (
    <>
      <path d="M50 82 V48" stroke="#c0c8d0" strokeWidth="3" />
      <circle cx="50" cy="40" r="6" fill="#ffd24a" />
      <circle cx="36" cy="32" r="5" fill="#ff5a5a" />
      <circle cx="64" cy="30" r="5" fill="#5ad0ff" />
      <circle cx="42" cy="22" r="4" fill="#ff7ad9" />
      <circle cx="58" cy="20" r="4" fill="#4ad07a" />
    </>
  ),

  "bastoncino-zucchero": () => (
    <>
      <path d="M38 78 C26 62 28 36 50 30 C68 24 76 40 70 48" fill="none" stroke="#f4f0e4" strokeWidth="12" strokeLinecap="round" />
      <path d="M38 78 C26 62 28 36 50 30 C68 24 76 40 70 48" fill="none" stroke="#c23b4a" strokeWidth="12" strokeLinecap="round" strokeDasharray="7 8" />
    </>
  ),
  "bastoncino-vischio": () => (
    <>
      <circle cx="50" cy="38" r="18" fill="#c23b4a" />
      <circle cx="50" cy="38" r="18" fill="none" stroke="#f4f0e4" strokeWidth="6" strokeDasharray="8 7" />
      <rect x="46" y="54" width="8" height="30" rx="3" fill="#2f7a55" />
    </>
  ),
  "omino-zenzero": () => (
    <>
      <circle cx="50" cy="28" r="10" fill="#c9843a" />
      <rect x="42" y="36" width="16" height="28" rx="6" fill="#c9843a" />
      <rect x="28" y="40" width="16" height="8" rx="4" fill="#c9843a" />
      <rect x="56" y="40" width="16" height="8" rx="4" fill="#c9843a" />
      <rect x="40" y="60" width="8" height="18" rx="4" fill="#c9843a" />
      <rect x="52" y="60" width="8" height="18" rx="4" fill="#c9843a" />
      <circle cx="50" cy="46" r="2" fill="#f4f0e4" />
      <circle cx="50" cy="54" r="2" fill="#f4f0e4" />
    </>
  ),
  "omino-papillon": () => (
    <>
      <circle cx="50" cy="28" r="10" fill="#c9843a" />
      <rect x="42" y="36" width="16" height="28" rx="6" fill="#c9843a" />
      <path d="M42 40 L50 44 L58 40 L50 48 Z" fill="#c23b4a" />
      <rect x="28" y="42" width="16" height="8" rx="4" fill="#c9843a" />
      <rect x="56" y="42" width="16" height="8" rx="4" fill="#c9843a" />
      <rect x="40" y="60" width="8" height="18" rx="4" fill="#c9843a" />
      <rect x="52" y="60" width="8" height="18" rx="4" fill="#c9843a" />
    </>
  ),
  "biscotto-stella": () => (
    <>
      <polygon points={starPts(50, 50, 32)} fill="#c9843a" />
      <circle cx="50" cy="50" r="6" fill="#f4f0e4" />
    </>
  ),
  "caramella-menta": () => (
    <>
      <circle cx="50" cy="50" r="16" fill="#c23b4a" />
      <path d="M50 34 A16 16 0 0 1 66 50 L50 50 Z" fill="#f4f0e4" />
      <path d="M50 66 A16 16 0 0 1 34 50 L50 50 Z" fill="#f4f0e4" />
      <path d="M22 38 L34 46 L22 54 Z" fill="#2f7a55" />
      <path d="M78 38 L66 46 L78 54 Z" fill="#2f7a55" />
    </>
  ),
  "cioccolata-calda": () => (
    <>
      <path d="M28 40 H68 L64 82 H32 Z" fill="#f4f0e4" />
      <ellipse cx="48" cy="40" rx="20" ry="7" fill="#6b3f1c" />
      <path d="M68 48 C82 48 82 68 68 68" fill="none" stroke="#f4f0e4" strokeWidth="5" />
      <path d="M40 28 C40 20 56 20 54 32" fill="none" stroke="#dceaf8" strokeWidth="3" />
    </>
  ),
  "tazza-marshmallow": () => (
    <>
      <path d="M28 42 H68 L64 82 H32 Z" fill="#c23b4a" />
      <ellipse cx="48" cy="42" rx="20" ry="7" fill="#6b3f1c" />
      <rect x="38" y="28" width="10" height="10" rx="2" fill="#f4f0e4" />
      <rect x="50" y="26" width="10" height="10" rx="2" fill="#f4f0e4" />
      <path d="M68 50 C82 50 82 70 68 70" fill="none" stroke="#c23b4a" strokeWidth="5" />
    </>
  ),
  panettone: () => (
    <>
      <ellipse cx="50" cy="78" rx="26" ry="8" fill="#c9843a" />
      <path d="M24 78 C24 44 76 44 76 78" fill="#e0b060" />
      <circle cx="40" cy="58" r="3" fill="#c23b4a" />
      <circle cx="56" cy="52" r="3" fill="#c23b4a" />
      <circle cx="50" cy="64" r="3" fill="#2f7a55" />
    </>
  ),
  "casetta-zenzero": () => (
    <>
      <path d="M20 52 L50 22 L80 52 Z" fill="#c23b4a" />
      <rect x="28" y="52" width="44" height="30" fill="#c9843a" />
      <rect x="44" y="60" width="12" height="22" fill="#6b3f1c" />
      <circle cx="36" cy="62" r="4" fill="#5ad0ff" />
      <circle cx="64" cy="62" r="4" fill="#5ad0ff" />
    </>
  ),

  "renna-naso": () => (
    <>
      <path d="M28 28 L36 44 M24 36 L40 40 M72 28 L64 44 M76 36 L60 40" stroke="#6b3f1c" strokeWidth="3" strokeLinecap="round" />
      <ellipse cx="50" cy="58" rx="22" ry="18" fill="#8a5420" />
      <circle cx="50" cy="40" r="12" fill="#8a5420" />
      <circle cx="50" cy="48" r="4" fill="#c23b4a" />
      <circle cx="44" cy="38" r="2" fill="#2a1c12" />
      <circle cx="56" cy="38" r="2" fill="#2a1c12" />
    </>
  ),
  "renna-dorata": () => (
    <>
      <path d="M28 28 L36 44 M24 36 L40 40 M72 28 L64 44 M76 36 L60 40" stroke="#c9a24a" strokeWidth="3" strokeLinecap="round" />
      <ellipse cx="50" cy="58" rx="22" ry="18" fill="#e8c45a" />
      <circle cx="50" cy="40" r="12" fill="#e8c45a" />
      <circle cx="50" cy="48" r="4" fill="#c23b4a" />
    </>
  ),
  "volpe-sciarpa": () => (
    <>
      <ellipse cx="50" cy="60" rx="22" ry="16" fill="#e07a3a" />
      <path d="M28 40 L42 48 L36 28 Z" fill="#e07a3a" />
      <path d="M72 40 L58 48 L64 28 Z" fill="#e07a3a" />
      <circle cx="50" cy="50" r="12" fill="#e07a3a" />
      <rect x="36" y="56" width="28" height="7" rx="3" fill="#2f7a55" />
      <circle cx="50" cy="54" r="3" fill="#2a1c12" />
    </>
  ),
  "orso-polare": () => (
    <>
      <ellipse cx="50" cy="60" rx="24" ry="18" fill="#eef2f6" />
      <circle cx="50" cy="42" r="14" fill="#eef2f6" />
      <circle cx="34" cy="32" r="7" fill="#eef2f6" />
      <circle cx="66" cy="32" r="7" fill="#eef2f6" />
      <circle cx="44" cy="42" r="2" fill="#2a1c12" />
      <circle cx="56" cy="42" r="2" fill="#2a1c12" />
      <ellipse cx="50" cy="50" rx="5" ry="3" fill="#d8c4b0" />
    </>
  ),
  pinguino: () => (
    <>
      <ellipse cx="50" cy="58" rx="20" ry="26" fill="#1c2430" />
      <ellipse cx="50" cy="62" rx="12" ry="16" fill="#f4f0e4" />
      <circle cx="50" cy="32" r="12" fill="#1c2430" />
      <ellipse cx="50" cy="36" rx="7" ry="5" fill="#f4f0e4" />
      <path d="M44 36 L56 36 L50 44 Z" fill="#e07a3a" />
      <path d="M28 70 L18 78 M72 70 L82 78" stroke="#e07a3a" strokeWidth="5" strokeLinecap="round" />
    </>
  ),
  "gufo-inverno": () => (
    <>
      <ellipse cx="50" cy="58" rx="22" ry="24" fill="#8a5420" />
      <circle cx="40" cy="48" r="10" fill="#f4f0e4" />
      <circle cx="60" cy="48" r="10" fill="#f4f0e4" />
      <circle cx="40" cy="48" r="4" fill="#2a1c12" />
      <circle cx="60" cy="48" r="4" fill="#2a1c12" />
      <path d="M46 62 L50 70 L54 62 Z" fill="#e07a3a" />
    </>
  ),
  pettirosso: () => (
    <>
      <ellipse cx="52" cy="56" rx="20" ry="16" fill="#6b3f1c" />
      <circle cx="40" cy="44" r="12" fill="#6b3f1c" />
      <path d="M34 48 C40 62 56 62 58 50 C50 58 38 54 34 48 Z" fill="#c23b4a" />
      <path d="M68 52 L86 44 L70 58 Z" fill="#8a5420" />
      <circle cx="38" cy="42" r="2" fill="#2a1c12" />
    </>
  ),
  "gatto-natale": () => (
    <>
      <ellipse cx="50" cy="62" rx="22" ry="16" fill="#3a3040" />
      <circle cx="50" cy="44" r="14" fill="#3a3040" />
      <path d="M36 34 L40 18 L48 34 Z" fill="#3a3040" />
      <path d="M64 34 L60 18 L52 34 Z" fill="#3a3040" />
      <rect x="38" y="28" width="24" height="8" rx="2" fill="#c23b4a" />
      <circle cx="58" cy="24" r="4" fill="#f4f0e4" />
      <circle cx="44" cy="44" r="2" fill="#e8c45a" />
      <circle cx="56" cy="44" r="2" fill="#e8c45a" />
    </>
  ),
  "cane-cappello": () => (
    <>
      <ellipse cx="50" cy="64" rx="24" ry="16" fill="#c4a06a" />
      <circle cx="50" cy="46" r="14" fill="#c4a06a" />
      <ellipse cx="30" cy="50" rx="8" ry="12" fill="#8a5420" />
      <ellipse cx="70" cy="50" rx="8" ry="12" fill="#8a5420" />
      <path d="M36 36 H64 L60 22 H40 Z" fill="#c23b4a" />
      <circle cx="44" cy="46" r="2" fill="#2a1c12" />
      <circle cx="56" cy="46" r="2" fill="#2a1c12" />
    </>
  ),
  "coniglio-nevi": () => (
    <>
      <ellipse cx="50" cy="66" rx="20" ry="16" fill="#eef2f6" />
      <circle cx="50" cy="48" r="13" fill="#eef2f6" />
      <ellipse cx="40" cy="26" rx="5" ry="16" fill="#eef2f6" />
      <ellipse cx="60" cy="26" rx="5" ry="16" fill="#eef2f6" />
      <ellipse cx="40" cy="28" rx="2.5" ry="10" fill="#e8b0c0" />
      <ellipse cx="60" cy="28" rx="2.5" ry="10" fill="#e8b0c0" />
      <circle cx="46" cy="48" r="2" fill="#2a1c12" />
      <circle cx="54" cy="48" r="2" fill="#2a1c12" />
    </>
  ),

  "casetta-innevata": () => (
    <>
      <path d="M18 56 L50 24 L82 56 Z" fill="#c23b4a" />
      <path d="M18 56 L50 24 L82 56" fill="none" stroke="#eef6ff" strokeWidth="8" />
      <rect x="28" y="56" width="44" height="28" fill="#f0d9b8" />
      <rect x="44" y="64" width="12" height="20" fill="#6b3f1c" />
    </>
  ),
  "chalet-bosco": () => (
    <>
      <path d="M16 58 L50 18 L84 58 Z" fill="#6b3f1c" />
      <rect x="26" y="58" width="48" height="26" fill="#c4a06a" />
      <rect x="44" y="66" width="12" height="18" fill="#3a2410" />
      <path d="M70 78 L86 64 L90 78 Z" fill="#2f7a55" />
    </>
  ),
  "camino-acceso": () => (
    <>
      <rect x="22" y="36" width="56" height="50" rx="3" fill="#8a5420" />
      <rect x="34" y="52" width="32" height="34" fill="#1c1410" />
      <path d="M40 80 C42 64 50 60 50 70 C50 60 58 64 60 80 Z" fill="#e07a3a" />
      <path d="M44 74 C46 64 50 62 50 70 C50 62 54 64 56 74 Z" fill="#e8c45a" />
    </>
  ),
  "candela-rossa": () => (
    <>
      <rect x="40" y="40" width="20" height="44" rx="3" fill="#c23b4a" />
      <ellipse cx="50" cy="40" rx="10" ry="4" fill="#e07a7a" />
      <path d="M50 40 C50 28 58 30 50 18 C42 30 50 28 50 40 Z" fill="#e8c45a" />
    </>
  ),
  "candela-inverno": () => (
    <>
      <rect x="40" y="40" width="20" height="44" rx="3" fill="#4a7fb8" />
      <ellipse cx="50" cy="40" rx="10" ry="4" fill="#7aa8d4" />
      <path d="M50 40 C50 28 58 30 50 18 C42 30 50 28 50 40 Z" fill="#e8f4ff" />
    </>
  ),
  lanterna: () => (
    <>
      <rect x="32" y="34" width="36" height="44" rx="4" fill="#6b3f1c" />
      <rect x="38" y="40" width="24" height="32" fill="#e8c45a" />
      <rect x="44" y="22" width="12" height="12" fill="#6b3f1c" />
      <path d="M38 22 H62" stroke="#e8c45a" strokeWidth="4" strokeLinecap="round" />
    </>
  ),
  "finestra-luce": () => (
    <>
      <rect x="24" y="22" width="52" height="60" rx="3" fill="#6b3f1c" />
      <rect x="30" y="28" width="18" height="22" fill="#e8c45a" />
      <rect x="52" y="28" width="18" height="22" fill="#e8c45a" />
      <rect x="30" y="54" width="18" height="22" fill="#e8c45a" />
      <rect x="52" y="54" width="18" height="22" fill="#e8c45a" />
    </>
  ),
  maglione: () => (
    <>
      <path d="M22 34 L38 28 L42 38 H58 L62 28 L78 34 L84 52 L70 48 V82 H30 V48 L16 52 Z" fill="#c23b4a" />
      <path d="M42 50 H58 M42 60 H58 M42 70 H58" stroke="#e8c45a" strokeWidth="3" />
    </>
  ),
  "guanti-lana": () => (
    <>
      <path d="M28 36 H48 V70 C48 80 36 84 30 76 Z" fill="#2f7a55" />
      <ellipse cx="52" cy="52" rx="8" ry="12" fill="#2f7a55" />
      <path d="M54 36 H74 V70 C74 80 62 84 56 76 Z" fill="#c23b4a" />
      <ellipse cx="78" cy="52" rx="8" ry="12" fill="#c23b4a" />
    </>
  ),
  "sciarpa-vigilia": () => (
    <>
      <path d="M18 40 C36 22 64 22 82 40 C64 34 36 34 18 40 Z" fill="#c23b4a" />
      <rect x="62" y="38" width="14" height="40" rx="3" fill="#c23b4a" />
      <path d="M62 52 H76 M62 62 H76" stroke="#e8c45a" strokeWidth="3" />
    </>
  ),

  "babbo-natale": () => (
    <>
      <circle cx="50" cy="58" r="20" fill="#f0d9b8" />
      <path d="M30 52 C34 28 66 28 70 52 L50 42 Z" fill="#c23b4a" />
      <circle cx="70" cy="36" r="6" fill="#f4f0e4" />
      <path d="M32 62 Q50 78 68 62" fill="#f4f0e4" />
      <circle cx="44" cy="56" r="2.2" fill="#2a1c12" />
      <circle cx="56" cy="56" r="2.2" fill="#2a1c12" />
    </>
  ),
  "babbo-verde": () => (
    <>
      <circle cx="50" cy="58" r="20" fill="#f0d9b8" />
      <path d="M30 52 C34 28 66 28 70 52 L50 42 Z" fill="#2f7a55" />
      <circle cx="70" cy="36" r="6" fill="#f4f0e4" />
      <path d="M32 62 Q50 78 68 62" fill="#f4f0e4" />
    </>
  ),
  "cappello-babbo": () => (
    <>
      <path d="M22 70 L50 22 L78 70 Z" fill="#c23b4a" />
      <rect x="20" y="66" width="60" height="12" rx="4" fill="#f4f0e4" />
      <circle cx="50" cy="18" r="8" fill="#f4f0e4" />
    </>
  ),
  "berretto-elfo": () => (
    <>
      <path d="M24 72 L50 18 L76 72 Z" fill="#2f7a55" />
      <rect x="22" y="68" width="56" height="10" rx="3" fill="#c23b4a" />
      <circle cx="50" cy="16" r="7" fill="#e8c45a" />
    </>
  ),
  elfo: () => (
    <>
      <circle cx="50" cy="56" r="16" fill="#f0d9b8" />
      <path d="M32 50 L50 18 L68 50 Z" fill="#2f7a55" />
      <path d="M28 54 L18 48 L30 60 Z" fill="#f0d9b8" />
      <path d="M72 54 L82 48 L70 60 Z" fill="#f0d9b8" />
      <circle cx="50" cy="16" r="5" fill="#c23b4a" />
    </>
  ),
  "gnomo-innevato": () => (
    <>
      <circle cx="50" cy="62" r="16" fill="#f0d9b8" />
      <path d="M30 58 L50 16 L70 58 Z" fill="#c23b4a" />
      <path d="M32 62 Q50 78 68 62" fill="#f4f0e4" />
      <circle cx="70" cy="22" r="6" fill="#eef6ff" />
    </>
  ),
  "gnomo-bosco": () => (
    <>
      <circle cx="50" cy="62" r="16" fill="#f0d9b8" />
      <path d="M30 58 L50 16 L70 58 Z" fill="#2f7a55" />
      <path d="M32 62 Q50 78 68 62" fill="#d4e8c8" />
      <ellipse cx="28" cy="28" rx="10" ry="6" fill="#2f7a55" />
    </>
  ),
  "sacco-regali": () => (
    <>
      <path d="M28 40 C24 80 76 80 72 40 Z" fill="#c23b4a" />
      <ellipse cx="50" cy="40" rx="22" ry="8" fill="#a32a38" />
      <rect x="46" y="24" width="8" height="16" fill="#e8c45a" />
    </>
  ),
  "lettera-babbo": () => (
    <>
      <rect x="20" y="30" width="60" height="44" rx="3" fill="#f4f0e4" />
      <path d="M20 30 L50 54 L80 30" fill="none" stroke="#c23b4a" strokeWidth="4" />
      <rect x="58" y="48" width="16" height="12" fill="#c23b4a" />
    </>
  ),
  schiaccianoci: () => (
    <>
      <rect x="38" y="40" width="24" height="28" fill="#c23b4a" />
      <rect x="40" y="22" width="20" height="20" rx="3" fill="#f0d9b8" />
      <rect x="36" y="18" width="28" height="8" fill="#e8c45a" />
      <rect x="40" y="68" width="8" height="18" fill="#2a1c12" />
      <rect x="52" y="68" width="8" height="18" fill="#2a1c12" />
      <circle cx="46" cy="30" r="1.6" fill="#2a1c12" />
      <circle cx="54" cy="30" r="1.6" fill="#2a1c12" />
    </>
  ),

  "campana-dorata": () => (
    <>
      <path d="M50 22 C36 22 30 38 30 50 L30 62 H70 V50 C70 38 64 22 50 22 Z" fill="#e8c45a" />
      <rect x="28" y="62" width="44" height="7" rx="3" fill="#d4a24a" />
      <circle cx="50" cy="74" r="5" fill="#c23b4a" />
    </>
  ),
  "campana-ghiaccio": () => (
    <>
      <path d="M50 22 C36 22 30 38 30 50 L30 62 H70 V50 C70 38 64 22 50 22 Z" fill="#9ad4e8" />
      <rect x="28" y="62" width="44" height="7" rx="3" fill="#cfe8f4" />
      <circle cx="50" cy="74" r="5" fill="#eef8ff" />
    </>
  ),
  campanelle: () => (
    <>
      <path d="M34 28 C24 28 20 40 20 50 H48 V50 C48 40 44 28 34 28 Z" fill="#e8c45a" />
      <path d="M66 28 C56 28 52 40 52 50 H80 V50 C80 40 76 28 66 28 Z" fill="#e8c45a" />
      <circle cx="34" cy="58" r="4" fill="#c23b4a" />
      <circle cx="66" cy="58" r="4" fill="#c23b4a" />
    </>
  ),
  "tamburo-rosso": () => (
    <>
      <ellipse cx="50" cy="40" rx="28" ry="12" fill="#f4f0e4" />
      <path d="M22 40 V68 C22 76 78 76 78 68 V40" fill="#c23b4a" />
      <ellipse cx="50" cy="68" rx="28" ry="10" fill="#a32a38" />
      <path d="M30 44 L70 62 M70 44 L30 62" stroke="#e8c45a" strokeWidth="3" />
    </>
  ),
  spartito: () => (
    <>
      <rect x="24" y="20" width="52" height="64" rx="3" fill="#f4f0e4" />
      <path d="M32 36 H68 M32 48 H68 M32 60 H68 M32 72 H60" stroke="#2a1c12" strokeWidth="2" />
      <circle cx="40" cy="58" r="4" fill="#2a1c12" />
      <path d="M44 58 V40" stroke="#2a1c12" strokeWidth="2" />
    </>
  ),
  "note-oro": () => (
    <>
      <circle cx="36" cy="70" r="10" fill="#e8c45a" />
      <circle cx="66" cy="58" r="10" fill="#e8c45a" />
      <path d="M46 70 V28 L76 20 V58" fill="none" stroke="#e8c45a" strokeWidth="5" strokeLinejoin="round" />
    </>
  ),
  trombetta: () => (
    <>
      <path d="M18 58 H54 C70 58 78 40 88 36 L88 76 C78 72 70 58 54 58 H18 Z" fill="#e8c45a" />
      <circle cx="22" cy="58" r="8" fill="#d4a24a" />
    </>
  ),
  "vinile-natale": () => (
    <>
      <circle cx="50" cy="50" r="32" fill="#1c1410" />
      <circle cx="50" cy="50" r="10" fill="#c23b4a" />
      <circle cx="50" cy="50" r="4" fill="#e8c45a" />
      <circle cx="50" cy="50" r="24" fill="none" stroke="#3a3028" strokeWidth="2" />
    </>
  ),
  "cuffie-regalo": () => (
    <>
      <path d="M24 54 C24 28 76 28 76 54" fill="none" stroke="#c23b4a" strokeWidth="6" />
      <rect x="16" y="50" width="14" height="22" rx="6" fill="#e8c45a" />
      <rect x="70" y="50" width="14" height="22" rx="6" fill="#e8c45a" />
    </>
  ),

  "agrifoglio-rosso": () => (
    <>
      <ellipse cx="38" cy="52" rx="16" ry="22" fill="#1f7a48" transform="rotate(-30 38 52)" />
      <ellipse cx="62" cy="52" rx="16" ry="22" fill="#2f7a55" transform="rotate(30 62 52)" />
      <circle cx="48" cy="50" r="5" fill="#c23b4a" />
      <circle cx="56" cy="46" r="5" fill="#c23b4a" />
      <circle cx="54" cy="56" r="5" fill="#c23b4a" />
    </>
  ),
  "vischio-verde": () => (
    <>
      <path d="M50 22 V78" stroke="#6b3f1c" strokeWidth="3" />
      <ellipse cx="38" cy="40" rx="14" ry="8" fill="#3d8a52" />
      <ellipse cx="64" cy="48" rx="14" ry="8" fill="#2f7a44" />
      <ellipse cx="40" cy="62" rx="12" ry="7" fill="#3d8a52" />
      <circle cx="50" cy="52" r="3.5" fill="#d4de7a" />
    </>
  ),
  "pigne-dorate": () => (
    <>
      <ellipse cx="50" cy="54" rx="16" ry="28" fill="#c9a24a" />
      <path d="M38 40 H62 M36 50 H64 M38 60 H62 M40 70 H60" stroke="#8a6a20" strokeWidth="3" />
    </>
  ),
  "bacche-rosse": () => (
    <>
      <path d="M50 20 C40 40 30 48 28 70" fill="none" stroke="#1f7a48" strokeWidth="4" />
      <circle cx="42" cy="48" r="8" fill="#c23b4a" />
      <circle cx="58" cy="42" r="8" fill="#c23b4a" />
      <circle cx="52" cy="58" r="8" fill="#a32a38" />
    </>
  ),
  "stella-natale-fiore": () => (
    <>
      <polygon points={starPts(50, 50, 32, 8)} fill="#c23b4a" />
      <circle cx="50" cy="50" r="8" fill="#e8c45a" />
    </>
  ),
  "bosco-innevato": () => (
    <>
      <path d="M28 78 L40 40 L52 78 Z" fill="#1f7a48" />
      <path d="M48 78 L64 28 L80 78 Z" fill="#246b4a" />
      <path d="M28 78 L40 40 L52 78" fill="none" stroke="#eef6ff" strokeWidth="4" />
      <path d="M48 78 L64 28 L80 78" fill="none" stroke="#eef6ff" strokeWidth="4" />
    </>
  ),
  villaggio: () => (
    <>
      <rect x="16" y="52" width="24" height="28" fill="#f0d9b8" />
      <path d="M14 52 L28 36 L42 52 Z" fill="#c23b4a" />
      <rect x="44" y="46" width="22" height="34" fill="#e8d4b0" />
      <path d="M42 46 L55 28 L68 46 Z" fill="#6b3f1c" />
      <rect x="70" y="56" width="16" height="24" fill="#f0d9b8" />
      <path d="M68 56 L78 42 L88 56 Z" fill="#2f7a55" />
    </>
  ),
  montagne: () => (
    <>
      <path d="M8 82 L32 28 L56 82 Z" fill="#5a6a78" />
      <path d="M40 82 L64 22 L92 82 Z" fill="#3a4a58" />
      <path d="M26 40 L32 28 L40 44 Z" fill="#eef6ff" />
      <path d="M56 40 L64 22 L74 44 Z" fill="#eef6ff" />
    </>
  ),
  "strada-neve": () => (
    <>
      <path d="M8 82 C28 70 40 50 50 28 C60 50 72 70 92 82" fill="#4a5560" />
      <path d="M18 78 C34 68 44 52 50 34 C56 52 66 68 82 78" fill="#eef6ff" />
    </>
  ),
  trenino: () => (
    <>
      <rect x="18" y="50" width="28" height="22" rx="3" fill="#c23b4a" />
      <rect x="46" y="58" width="36" height="14" rx="2" fill="#e8c45a" />
      <rect x="24" y="36" width="14" height="16" fill="#4a7fb8" />
      <circle cx="28" cy="76" r="7" fill="#2a1c12" />
      <circle cx="54" cy="76" r="7" fill="#2a1c12" />
      <circle cx="74" cy="76" r="7" fill="#2a1c12" />
    </>
  ),
};

type Props = {
  sticker: AlberoStickerDef;
  className?: string;
  title?: string;
  framed?: boolean;
  placed?: boolean;
};

export function AlberoStickerIcon({ sticker, className, title, framed = false }: Props) {
  const draw = DRAW[sticker.id];
  return (
    <svg
      viewBox="0 0 100 100"
      className={cn("overflow-visible", className)}
      role="img"
      aria-label={title || sticker.label}
    >
      {framed ? <circle cx="50" cy="50" r="48" fill="none" stroke="#5fe6ff33" strokeWidth="2" /> : null}
      {draw ? draw() : <circle cx="50" cy="50" r="16" fill="#e8c45a" />}
    </svg>
  );
}

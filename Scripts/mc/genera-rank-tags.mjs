/**
 * Genera tag NxRanks (Java 24px, font provider height:4 ascent:4 → “17:4”).
 * Stile: icona a sinistra + badge testo a destra (come donator/vip/vip+).
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PNG } from "pngjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "../..");
const OUT_RUOLI = path.join(ROOT, "Grafica/Minecraft/ruoli");
const OUT_PUBLIC = path.join(ROOT, "WebSite/public/images/mc");
const OUT_TAGS = path.join(OUT_PUBLIC, "tags");

const H = 24;
const PAD = 2;
const ICON = 20; // area icona inclusa bordo
const GAP = 3;
const TEXT_PAD_X = 5;
const LETTER_GAP = 1;

/** Font pixel 5×7 (maiuscole) — stile chat MC / NxRanks Classic-ish. */
const FONT = {
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  B: ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
  C: ["01111", "10000", "10000", "10000", "10000", "10000", "01111"],
  D: ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  F: ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
  G: ["01111", "10000", "10000", "10111", "10001", "10001", "01111"],
  H: ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
  I: ["111", "010", "010", "010", "010", "010", "111"],
  J: ["00111", "00010", "00010", "00010", "00010", "10010", "01100"],
  K: ["10001", "10010", "10100", "11000", "10100", "10010", "10001"],
  L: ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
  M: ["10001", "11011", "10101", "10001", "10001", "10001", "10001"],
  N: ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
  O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  P: ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
  Q: ["01110", "10001", "10001", "10001", "10101", "10010", "01101"],
  R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
  S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
  U: ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
  V: ["10001", "10001", "10001", "10001", "10001", "01010", "00100"],
  W: ["10001", "10001", "10001", "10001", "10101", "11011", "10001"],
  X: ["10001", "10001", "01010", "00100", "01010", "10001", "10001"],
  Y: ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
  Z: ["11111", "00001", "00010", "00100", "01000", "10000", "11111"],
  "+": ["000", "010", "010", "111", "010", "010", "000"],
  " ": ["00", "00", "00", "00", "00", "00", "00"],
};

function hex(c) {
  const n = c.replace("#", "");
  return [
    parseInt(n.slice(0, 2), 16),
    parseInt(n.slice(2, 4), 16),
    parseInt(n.slice(4, 6), 16),
    n.length > 6 ? parseInt(n.slice(6, 8), 16) : 255,
  ];
}

function lerp(a, b, t) {
  return [
    Math.round(a[0] + (b[0] - a[0]) * t),
    Math.round(a[1] + (b[1] - a[1]) * t),
    Math.round(a[2] + (b[2] - a[2]) * t),
    255,
  ];
}

function shade(c, f) {
  return [
    Math.max(0, Math.min(255, Math.round(c[0] * f))),
    Math.max(0, Math.min(255, Math.round(c[1] * f))),
    Math.max(0, Math.min(255, Math.round(c[2] * f))),
    c[3] ?? 255,
  ];
}

function measureText(text) {
  let w = 0;
  for (const ch of text) {
    const g = FONT[ch] || FONT[" "];
    w += g[0].length + LETTER_GAP;
  }
  return Math.max(0, w - LETTER_GAP);
}

function textWidthBox(text) {
  return TEXT_PAD_X * 2 + measureText(text);
}

/** Rettangolo arrotondato 1px (angoli tagliati). */
function fillRoundRect(set, x0, y0, x1, y1, color, corner = 2) {
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const l = x - x0;
      const r = x1 - x;
      const t = y - y0;
      const b = y1 - y;
      if (l + t < corner - 1) continue;
      if (r + t < corner - 1) continue;
      if (l + b < corner - 1) continue;
      if (r + b < corner - 1) continue;
      set(x, y, color);
    }
  }
}

function strokeRoundRect(set, x0, y0, x1, y1, color, corner = 2) {
  const inside = (x, y) => {
    const l = x - x0;
    const r = x1 - x;
    const t = y - y0;
    const b = y1 - y;
    if (x < x0 || x > x1 || y < y0 || y > y1) return false;
    if (l + t < corner - 1) return false;
    if (r + t < corner - 1) return false;
    if (l + b < corner - 1) return false;
    if (r + b < corner - 1) return false;
    return true;
  };
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      if (!inside(x, y)) continue;
      const edge =
        !inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y - 1) || !inside(x, y + 1);
      if (edge) set(x, y, color);
    }
  }
}

/** Blit pattern stringhe (# = c, . = skip, altri hex locali via map). */
function blit(set, ox, oy, rows, colors) {
  for (let y = 0; y < rows.length; y++) {
    const row = rows[y];
    for (let x = 0; x < row.length; x++) {
      const ch = row[x];
      if (ch === "." || ch === " ") continue;
      const c = colors[ch];
      if (c) set(ox + x, oy + y, c);
    }
  }
}

const OUTLINE = hex("#1a1018");
const HI = hex("#ffffff");

/**
 * Oggetti musicali DENTRO il badge (ai lati del nome).
 * ~9–11px, silhouette chiara + outline scuro sul gradient.
 */
const SPRITES = {
  // microfono 5×11
  mic(set, x, y, head, stem) {
    blit(
      set,
      x,
      y,
      [
        ".OOO.",
        "O###O",
        "O#H#O",
        "O###O",
        "O###O",
        ".OOO.",
        "..O..",
        "..S..",
        "..S..",
        "..S..",
        ".OOO.",
      ],
      { "#": head, H: HI, S: stem, O: OUTLINE },
    );
  },
  // nota 5×10
  note(set, x, y, fill) {
    blit(
      set,
      x,
      y,
      [
        "O##..",
        "O#H#.",
        "O###.",
        "O##..",
        ".O#..",
        ".O#..",
        ".O#..",
        "OO#..",
        "O#O..",
        ".O...",
      ],
      { "#": fill, H: HI, O: OUTLINE },
    );
  },
  // vinile 9×9
  vinyl(set, x, y, disc, label) {
    blit(
      set,
      x,
      y,
      [
        "..OOOOO..",
        ".O#####O.",
        "O##...##O",
        "O#..L..#O",
        "O#.LLL.#O",
        "O#..L..#O",
        "O##...##O",
        ".O#####O.",
        "..OOOOO..",
      ],
      { "#": disc, L: label, O: OUTLINE },
    );
    set(x + 3, y + 2, HI);
  },
  // cuffie 9×8
  cans(set, x, y, band, cup) {
    blit(
      set,
      x,
      y,
      [
        "..OOOOO..",
        ".O#####O.",
        "O#.....#O",
        "O#.....#O",
        "OO.....OO",
        "C#.....C#",
        "C#.....C#",
        "CC.....CC",
      ],
      { "#": band, C: cup, O: OUTLINE },
    );
  },
  // chitarra 11×8
  guitar(set, x, y, body, neck) {
    blit(
      set,
      x,
      y,
      [
        "...OOOO....",
        "..O####O...",
        ".O######ONN",
        "O###H###ONN",
        ".O######ON.",
        "..O####O...",
        "...O##O....",
        "....OO.....",
      ],
      { "#": body, H: HI, N: neck, O: OUTLINE },
    );
  },
  // pick 5×7
  pick(set, x, y, fill) {
    blit(
      set,
      x,
      y,
      [".OOO.", "O###O", "O#H#O", "O###O", "O###O", ".O#O.", "..O.."],
      { "#": fill, H: HI, O: OUTLINE },
    );
  },
  // speaker 7×9
  speaker(set, x, y, body, cone) {
    blit(
      set,
      x,
      y,
      [
        "OOOOOOO",
        "O#####O",
        "O#...#O",
        "O#.C.#O",
        "O#CCC#O",
        "O#.C.#O",
        "O#...#O",
        "O#####O",
        "OOOOOOO",
      ],
      { "#": body, C: cone, O: OUTLINE },
    );
  },
  // sax 8×10
  sax(set, x, y, body, bell) {
    blit(
      set,
      x,
      y,
      [
        "...OO...",
        "...O#...",
        "...O#H..",
        "...O#...",
        "..O##...",
        ".O##O...",
        "O##.OB..",
        "O#...OB.",
        ".O....BB",
        "........",
      ],
      { "#": body, H: HI, B: bell, O: OUTLINE },
    );
  },
  // stella 9×9
  star(set, x, y, fill) {
    blit(
      set,
      x,
      y,
      [
        "....O....",
        "...O#O...",
        "..O#H#O..",
        "O#######O",
        ".O##H##O.",
        "..O###O..",
        ".O#O.O#O.",
        "O#O...O#O",
        ".........",
      ],
      { "#": fill, H: HI, O: OUTLINE },
    );
  },
  // teschio 9×9
  skull(set, x, y, bone, eye, horn) {
    blit(
      set,
      x,
      y,
      [
        "R.OOOOO.R",
        ".O#####O.",
        "O##...##O",
        "O#E...E#O",
        "O##...##O",
        ".O#####O.",
        "..O#H#O..",
        "..O#.#O..",
        "...O.O...",
      ],
      { "#": bone, E: eye, H: HI, R: horn || OUTLINE, O: OUTLINE },
    );
  },
  // ampli 7×7
  amp(set, x, y, body, grill) {
    blit(
      set,
      x,
      y,
      [
        "OOOOOOO",
        "O#####O",
        "O#GGG#O",
        "O#G.G#O",
        "O#GGG#O",
        "O#####O",
        "OOOOOOO",
      ],
      { "#": body, G: grill, O: OUTLINE },
    );
  },
};

/** Coppia di oggetti DENTRO il badge, a sinistra/destra del testo. */
const INNER_ORNS = {
  jazzista: {
    left: { w: 8, h: 10, draw: (s, x, y, c) => SPRITES.sax(s, x, y, c.hi, c.gold) },
    right: { w: 9, h: 9, draw: (s, x, y, c) => SPRITES.vinyl(s, x, y, c.deep, c.gold) },
  },
  popstar: {
    left: { w: 5, h: 11, draw: (s, x, y, c) => SPRITES.mic(s, x, y, HI, c.hi) },
    right: { w: 9, h: 9, draw: (s, x, y, c) => SPRITES.star(s, x, y, c.gold) },
  },
  rapper: {
    left: { w: 5, h: 11, draw: (s, x, y, c) => SPRITES.mic(s, x, y, HI, c.gold) },
    right: { w: 9, h: 8, draw: (s, x, y, c) => SPRITES.cans(s, x, y, c.gold, HI) },
  },
  rockstar: {
    left: { w: 11, h: 8, draw: (s, x, y, c) => SPRITES.guitar(s, x, y, c.hi, c.wood) },
    right: { w: 7, h: 7, draw: (s, x, y, c) => SPRITES.amp(s, x, y, c.deep, c.hi) },
  },
  trapper: {
    left: { w: 7, h: 9, draw: (s, x, y, c) => SPRITES.speaker(s, x, y, c.hi, c.deep) },
    right: { w: 9, h: 9, draw: (s, x, y, c) => SPRITES.vinyl(s, x, y, c.deep, c.gold) },
  },
  metalhead: {
    left: { w: 9, h: 9, draw: (s, x, y, c) => SPRITES.skull(s, x, y, HI, c.blood, c.blood) },
    right: { w: 11, h: 8, draw: (s, x, y, c) => SPRITES.guitar(s, x, y, c.blood, c.wood) },
  },
};

function ornColors(cfg, mid) {
  return {
    hi: hex(cfg.border),
    gold: hex("#ffe08a"),
    deep: shade(mid, 0.45),
    wood: hex("#c4a574"),
    blood: hex("#ff6b6b"),
  };
}

function drawText(set, text, ox, oy, fill, outline) {
  let x = ox;
  for (const ch of text) {
    const g = FONT[ch] || FONT[" "];
    for (let row = 0; row < g.length; row++) {
      for (let col = 0; col < g[row].length; col++) {
        if (g[row][col] !== "1") continue;
        const px = x + col;
        const py = oy + row;
        // outline 4-neigh
        for (const [dx, dy] of [
          [0, 1],
          [0, -1],
          [1, 0],
          [-1, 0],
        ]) {
          set(px + dx, py + dy, outline);
        }
      }
    }
    for (let row = 0; row < g.length; row++) {
      for (let col = 0; col < g[row].length; col++) {
        if (g[row][col] === "1") set(x + col, oy + row, fill);
      }
    }
    x += g[0].length + LETTER_GAP;
  }
}

/** Icone 12×12 tematizzate (disegnate in (ix,iy)). */
const ICONS = {
  jazzista(set, ix, iy, c) {
    // sax stilizzato / nota
    const gold = hex("#ffe08a");
    const dark = hex("#5a3a10");
    const body = c;
    // corpo sax
    for (let y = 2; y <= 9; y++) set(ix + 4, iy + y, body);
    for (let y = 3; y <= 8; y++) set(ix + 5, iy + y, shade(body, 1.15));
    set(ix + 3, iy + 9, body);
    set(ix + 2, iy + 10, body);
    set(ix + 1, iy + 10, dark);
    // campana
    set(ix + 6, iy + 8, gold);
    set(ix + 7, iy + 7, gold);
    set(ix + 8, iy + 6, gold);
    set(ix + 9, iy + 5, gold);
    set(ix + 9, iy + 4, shade(gold, 0.7));
    set(ix + 8, iy + 5, shade(gold, 0.85));
    // bocchino
    set(ix + 4, iy + 1, dark);
    set(ix + 5, iy + 1, dark);
    set(ix + 6, iy + 2, body);
    // chiavi
    set(ix + 6, iy + 4, dark);
    set(ix + 6, iy + 6, dark);
  },
  popstar(set, ix, iy, c) {
    // stella a 5 punte pixel
    const star = [
      "....#.....",
      "...###....",
      "#########.",
      ".#######..",
      "..#####...",
      ".##...##..",
      "##.....##.",
    ];
    for (let y = 0; y < star.length; y++) {
      for (let x = 0; x < star[y].length; x++) {
        if (star[y][x] === "#") {
          const bright = y < 3;
          set(ix + 1 + x, iy + 2 + y, bright ? shade(c, 1.2) : c);
        }
      }
    }
    set(ix + 5, iy + 3, hex("#ffffff"));
  },
  rapper(set, ix, iy, c) {
    // microfono
    const silver = hex("#e8eef5");
    const dark = hex("#2a2a32");
    // griglia mic
    for (let y = 1; y <= 6; y++) for (let x = 3; x <= 8; x++) set(ix + x, iy + y, silver);
    for (let y = 2; y <= 5; y++) {
      set(ix + 3, iy + y, dark);
      set(ix + 8, iy + y, dark);
    }
    set(ix + 4, iy + 1, dark);
    set(ix + 7, iy + 1, dark);
    set(ix + 4, iy + 6, dark);
    set(ix + 7, iy + 6, dark);
    // highlight
    set(ix + 5, iy + 2, hex("#ffffff"));
    set(ix + 6, iy + 2, hex("#ffffff"));
    // stelo
    for (let y = 7; y <= 10; y++) set(ix + 5, iy + y, c);
    for (let y = 7; y <= 10; y++) set(ix + 6, iy + y, shade(c, 0.75));
    set(ix + 4, iy + 10, dark);
    set(ix + 7, iy + 10, dark);
  },
  rockstar(set, ix, iy, c) {
    // chitarra elettrica stilizzata
    const neck = hex("#c4a574");
    const dark = hex("#1a1420");
    // body
    for (let y = 5; y <= 10; y++) for (let x = 1; x <= 6; x++) set(ix + x, iy + y, c);
    set(ix + 2, iy + 4, c);
    set(ix + 3, iy + 4, c);
    set(ix + 1, iy + 6, dark);
    set(ix + 6, iy + 9, dark);
    // cutaway
    set(ix + 6, iy + 5, [0, 0, 0, 0]);
    set(ix + 5, iy + 5, shade(c, 0.85));
    // pickup
    set(ix + 3, iy + 7, dark);
    set(ix + 4, iy + 7, dark);
    // neck
    for (let i = 0; i < 6; i++) {
      set(ix + 6 + i, iy + 4 - Math.floor(i / 2), neck);
      set(ix + 6 + i, iy + 5 - Math.floor(i / 2), shade(neck, 0.8));
    }
    // highlight
    set(ix + 2, iy + 6, hex("#ffffff"));
  },
  trapper(set, ix, iy, c) {
    // cassa verticale + equalizer
    const dark = hex("#0c0812");
    const rim = shade(c, 1.4);
    // cabinet
    for (let y = 1; y <= 10; y++) for (let x = 2; x <= 9; x++) set(ix + x, iy + y, c);
    for (let x = 3; x <= 8; x++) set(ix + x, iy + 1, rim);
    // big woofer (cerchio)
    for (let y = 3; y <= 7; y++) for (let x = 3; x <= 8; x++) {
      const dx = x - 5.5;
      const dy = y - 5;
      if (dx * dx + dy * dy <= 7.5) set(ix + x, iy + y, dark);
    }
    set(ix + 5, iy + 5, rim);
    set(ix + 6, iy + 5, rim);
    set(ix + 5, iy + 4, c);
    // EQ bars sotto
    set(ix + 3, iy + 9, dark);
    set(ix + 4, iy + 8, dark);
    set(ix + 4, iy + 9, dark);
    set(ix + 5, iy + 9, dark);
    set(ix + 6, iy + 7, dark);
    set(ix + 6, iy + 8, dark);
    set(ix + 6, iy + 9, dark);
    set(ix + 7, iy + 8, dark);
    set(ix + 7, iy + 9, dark);
    set(ix + 8, iy + 9, dark);
  },
  metalhead(set, ix, iy, c) {
    // skull con corna
    const bone = hex("#f5f2ea");
    const shadeBone = hex("#cfc8b8");
    const dark = hex("#120606");
    // cranium
    for (let y = 2; y <= 6; y++) for (let x = 3; x <= 8; x++) set(ix + x, iy + y, bone);
    set(ix + 2, iy + 3, bone);
    set(ix + 2, iy + 4, bone);
    set(ix + 9, iy + 3, bone);
    set(ix + 9, iy + 4, bone);
    // eyes (vuoti rossi)
    set(ix + 4, iy + 3, dark);
    set(ix + 4, iy + 4, c);
    set(ix + 7, iy + 3, dark);
    set(ix + 7, iy + 4, c);
    // nose
    set(ix + 5, iy + 5, dark);
    set(ix + 6, iy + 5, dark);
    // teeth / jaw
    for (let x = 3; x <= 8; x++) set(ix + x, iy + 7, bone);
    set(ix + 4, iy + 8, bone);
    set(ix + 5, iy + 8, dark);
    set(ix + 6, iy + 8, dark);
    set(ix + 7, iy + 8, bone);
    set(ix + 3, iy + 6, shadeBone);
    set(ix + 8, iy + 6, shadeBone);
    // horns
    set(ix + 1, iy + 2, c);
    set(ix + 1, iy + 1, shade(c, 0.8));
    set(ix + 0, iy + 0, shade(c, 0.55));
    set(ix + 2, iy + 2, shade(c, 0.7));
    set(ix + 10, iy + 2, c);
    set(ix + 10, iy + 1, shade(c, 0.8));
    set(ix + 11, iy + 0, shade(c, 0.55));
    set(ix + 9, iy + 2, shade(c, 0.7));
  },
};

/**
 * @param {{
 *  id: string, text: string,
 *  top: string, mid: string, bot: string,
 *  border: string, outline: string,
 *  iconBg: string, iconAccent: string,
 *  spikes?: boolean, gemBorder?: boolean
 * }} cfg
 */
function buildTag(cfg) {
  const orns = INNER_ORNS[cfg.id];
  const textW = measureText(cfg.text);
  const gap = 2;
  const edge = 3; // padding interno dal bordo
  const leftW = orns.left.w;
  const rightW = orns.right.w;
  const boxW = edge + leftW + gap + textW + gap + rightW + edge;
  const W = PAD + ICON + GAP + boxW + PAD;
  const png = new PNG({ width: W, height: H, colorType: 6 });
  const buf = png.data;
  buf.fill(0);

  const set = (x, y, rgba) => {
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    const i = (W * y + x) << 2;
    if ((rgba[3] ?? 255) === 0) {
      buf[i] = buf[i + 1] = buf[i + 2] = buf[i + 3] = 0;
      return;
    }
    buf[i] = rgba[0];
    buf[i + 1] = rgba[1];
    buf[i + 2] = rgba[2];
    buf[i + 3] = rgba[3] ?? 255;
  };

  const top = hex(cfg.top);
  const mid = hex(cfg.mid);
  const bot = hex(cfg.bot);
  const border = hex(cfg.border);
  const outline = hex(cfg.outline);
  const iconBg = hex(cfg.iconBg);
  const colors = ornColors(cfg, mid);

  // badge a tutta altezza utile (niente spill fuori)
  const iy0 = PAD;
  const iy1 = H - PAD - 1;
  const ix0 = PAD;
  const ix1 = PAD + ICON - 1;
  const tx0 = PAD + ICON + GAP;
  const tx1 = W - PAD - 1;

  // fill icon + text with vertical gradient
  for (let y = iy0; y <= iy1; y++) {
    const t = (y - iy0) / Math.max(1, iy1 - iy0);
    let col;
    if (t < 0.35) col = lerp(top, mid, t / 0.35);
    else if (t < 0.55) col = mid;
    else col = lerp(mid, bot, (t - 0.55) / 0.45);
    for (let x = ix0; x <= ix1; x++) set(x, y, col);
    for (let x = tx0; x <= tx1; x++) set(x, y, col);
  }

  // icon inner dark plate
  fillRoundRect(set, ix0 + 2, iy0 + 2, ix1 - 2, iy1 - 2, iconBg, 2);

  // gloss line
  for (let x = ix0 + 2; x <= ix1 - 2; x++) set(x, iy0 + 1, shade(top, 1.15));
  for (let x = tx0 + 2; x <= tx1 - 2; x++) set(x, iy0 + 1, shade(top, 1.15));

  // outer dark outline then colored border
  strokeRoundRect(set, ix0, iy0, ix1, iy1, outline, 2);
  strokeRoundRect(set, ix0 + 1, iy0 + 1, ix1 - 1, iy1 - 1, border, 2);
  strokeRoundRect(set, tx0, iy0, tx1, iy1, outline, 2);
  strokeRoundRect(set, tx0 + 1, iy0 + 1, tx1 - 1, iy1 - 1, border, 2);

  // icon art
  const drawIcon = ICONS[cfg.id];
  if (drawIcon) drawIcon(set, ix0 + 4, iy0 + 4, hex(cfg.iconAccent));

  // soft bottom shadow (prima degli oggetti)
  for (let x = tx0 + 2; x <= tx1 - 2; x++) {
    const i = (W * (iy1 - 1) + x) << 2;
    if (buf[i + 3] > 0) {
      buf[i] = Math.round(buf[i] * 0.72);
      buf[i + 1] = Math.round(buf[i + 1] * 0.72);
      buf[i + 2] = Math.round(buf[i + 2] * 0.72);
    }
  }

  // layout interno: [obj] testo [obj] — tutto DENTRO il rettangolo
  const leftX = tx0 + edge;
  const textX = leftX + leftW + gap;
  const rightX = textX + textW + gap;
  const textY = iy0 + Math.floor((iy1 - iy0 + 1 - 7) / 2);
  const leftY = iy0 + Math.floor((iy1 - iy0 + 1 - orns.left.h) / 2);
  const rightY = iy0 + Math.floor((iy1 - iy0 + 1 - orns.right.h) / 2);

  orns.left.draw(set, leftX, leftY, colors);
  drawText(set, cfg.text, textX, textY, HI, shade(outline, 0.85));
  orns.right.draw(set, rightX, rightY, colors);

  return { png, W, H };
}

const RANKS = [
  {
    id: "jazzista",
    text: "JAZZISTA",
    top: "#ffb3d9",
    mid: "#ff4fa0",
    bot: "#c4006b",
    border: "#ffd6ec",
    outline: "#16131d",
    iconBg: "#1a1218",
    iconAccent: "#ff6bb5",
  },
  {
    id: "popstar",
    text: "POPSTAR",
    top: "#ffd19a",
    mid: "#ff9f43",
    bot: "#d97706",
    border: "#ffe6c2",
    outline: "#1a140e",
    iconBg: "#1a120c",
    iconAccent: "#ffb347",
  },
  {
    id: "rapper",
    text: "RAPPER",
    top: "#ffe08a",
    mid: "#f0c64a",
    bot: "#b8860b",
    border: "#fff3c4",
    outline: "#16120a",
    iconBg: "#16120c",
    iconAccent: "#f5d76e",
  },
  {
    id: "rockstar",
    text: "ROCKSTAR",
    top: "#c7ecff",
    mid: "#38bdf8",
    bot: "#0284c7",
    border: "#e0f5ff",
    outline: "#0c141a",
    iconBg: "#0c141a",
    iconAccent: "#7dd3fc",
  },
  {
    id: "trapper",
    text: "TRAPPER",
    top: "#d4c4ff",
    mid: "#a78bfa",
    bot: "#6d28d9",
    border: "#ede9fe",
    outline: "#120e1a",
    iconBg: "#120e1a",
    iconAccent: "#c4b5fd",
  },
  {
    id: "metalhead",
    text: "METALHEAD",
    top: "#ff8a8a",
    mid: "#ef4444",
    bot: "#991b1b",
    border: "#fecaca",
    outline: "#140808",
    iconBg: "#140808",
    iconAccent: "#f87171",
  },
];

function writePng(file, png) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, PNG.sync.write(png));
}

function main() {
  const providers = [];
  const dims = {};

  for (const cfg of RANKS) {
    const { png, W } = buildTag(cfg);
    const name = `${cfg.id}.png`;
    writePng(path.join(OUT_RUOLI, name), png);
    writePng(path.join(OUT_PUBLIC, name), png);
    writePng(path.join(OUT_TAGS, name), png);
    dims[cfg.id] = { w: W, h: H };

    // Alias legacy: jazzista→donator, rapper→vip, metalhead→vip+/vip-plus
    if (cfg.id === "jazzista") {
      writePng(path.join(OUT_RUOLI, "donator.png"), png);
      writePng(path.join(OUT_PUBLIC, "donator.png"), png);
      writePng(path.join(OUT_TAGS, "donator.png"), png);
    }
    if (cfg.id === "rapper") {
      writePng(path.join(OUT_RUOLI, "vip.png"), png);
      writePng(path.join(OUT_PUBLIC, "vip.png"), png);
      writePng(path.join(OUT_TAGS, "vip.png"), png);
    }
    if (cfg.id === "metalhead") {
      writePng(path.join(OUT_RUOLI, "vip_plus.png"), png);
      writePng(path.join(OUT_PUBLIC, "vip-plus.png"), png);
      writePng(path.join(OUT_TAGS, "vip_plus.png"), png);
    }

    providers.push({
      type: "bitmap",
      file: `minecraft:ranks/${cfg.id}.png`,
      height: 4,
      ascent: 4,
      chars: [`TODO_${cfg.id.toUpperCase()}`],
    });

    console.log(`OK ${cfg.id} ${W}x${H} (ratio ${(W / H).toFixed(3)})`);
  }

  const meta = {
    note: "NxRanks Java = 24px altezza. Nel pack usa height:4 ascent:4 (scala 17:4 in chat).",
    height: H,
    fontProvider: { height: 4, ascent: 4 },
    dims,
    providersTemplate: providers,
  };
  fs.writeFileSync(
    path.join(OUT_RUOLI, "nxranks-font-17-4.json"),
    JSON.stringify(meta, null, 2) + "\n",
  );
  console.log("Wrote nxranks-font-17-4.json");
}

main();

/**
 * Rileva titoli di coda dal frame video (canvas piccolo):
 * sfondo scuro + pochi pixel chiari (testo) + poca “azione” tra un campione e l’altro.
 */

export type CreditsDetectConfig = {
  /** Non analizzare prima di questa frazione della durata (evita intro nere). */
  minProgress: number;
  /** Oppure non prima di duration − questo (secondi). */
  maxFromEndSeconds: number;
  /** Campioni consecutivi “crediti” prima di confermare. */
  confirmSamples: number;
  sampleEveryMs: number;
  canvasW: number;
  canvasH: number;
};

export const DEFAULT_CREDITS_DETECT: CreditsDetectConfig = {
  /* Finestra coda (Math.max sotto): ~ultimi 12–15 min, non mezz’ora prima. */
  minProgress: 0.88,
  maxFromEndSeconds: 15 * 60,
  confirmSamples: 3,
  sampleEveryMs: 700,
  canvasW: 192,
  canvasH: 108,
};

export type CreditsFrameStats = {
  meanLuma: number;
  darkRatio: number;
  brightRatio: number;
  motion: number;
  looksLikeCredits: boolean;
};

function luma(r: number, g: number, b: number) {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Analizza ImageData RGBA; `prev` = luminanze del campione precedente (stessa lunghezza). */
export function analyzeCreditsFrame(
  data: Uint8ClampedArray,
  prevLuma: Float32Array | null,
): CreditsFrameStats & { nextLuma: Float32Array } {
  const n = Math.floor(data.length / 4);
  const next = new Float32Array(n);
  let sum = 0;
  let dark = 0;
  let bright = 0;
  let mid = 0;
  let motionSum = 0;
  let motionN = 0;

  for (let i = 0, p = 0; i < n; i += 1, p += 4) {
    const y = luma(data[p], data[p + 1], data[p + 2]);
    next[i] = y;
    sum += y;
    if (y < 36) dark += 1;
    else if (y > 120) bright += 1;
    else mid += 1;
    if (prevLuma && prevLuma.length === n) {
      motionSum += Math.abs(y - prevLuma[i]);
      motionN += 1;
    }
  }

  const meanLuma = n ? sum / n : 0;
  const darkRatio = n ? dark / n : 0;
  const brightRatio = n ? bright / n : 0;
  const midRatio = n ? mid / n : 0;
  const motion = motionN ? motionSum / motionN : 0;

  /*
   * Titoli tipici: nero dominante, testo chiaro sparso, poco mid-tone “scena”.
   * Motion: scroll crediti ok (≤22); azione SW (laser/esplosioni) di solito sopra.
   */
  const looksLikeCredits =
    darkRatio >= 0.74 &&
    meanLuma <= 52 &&
    midRatio <= 0.24 &&
    brightRatio >= 0.003 &&
    brightRatio <= 0.24 &&
    (prevLuma == null || motion <= 22);

  return { meanLuma, darkRatio, brightRatio, motion, looksLikeCredits, nextLuma: next };
}

export function creditsDetectEarliestSeconds(duration: number, cfg: CreditsDetectConfig = DEFAULT_CREDITS_DETECT) {
  if (!Number.isFinite(duration) || duration < 60) return Number.POSITIVE_INFINITY;
  const byRatio = duration * cfg.minProgress;
  const byEnd = Math.max(0, duration - cfg.maxFromEndSeconds);
  /* max: serve entrambe le soglie (niente “salta coda” a metà film su scene nere). */
  return Math.max(byRatio, byEnd);
}

export type CreditsProbe = {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  prevLuma: Float32Array | null;
  streak: number;
  confirmed: boolean;
  lastSampleAt: number;
  /** Canvas sporcato / CORS: niente frame, solo fallback temporale. */
  blocked: boolean;
};

export function createCreditsProbe(cfg: CreditsDetectConfig = DEFAULT_CREDITS_DETECT): CreditsProbe | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = cfg.canvasW;
  canvas.height = cfg.canvasH;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  return { canvas, ctx, prevLuma: null, streak: 0, confirmed: false, lastSampleAt: 0, blocked: false };
}

/** Azzera streak/confirm (seek indietro / fuori zona titoli). */
export function resetCreditsProbe(probe: CreditsProbe) {
  probe.streak = 0;
  probe.prevLuma = null;
  probe.confirmed = false;
}

/**
 * Campiona il video. Ritorna true quando i titoli sono confermati.
 * `forceFallback` = siamo già nella coda temporale di sicurezza.
 * Se torni indietro nel film, confirmed si spegne (niente bottone “salta” fantasma).
 */
export function probeCreditsOnVideo(
  video: HTMLVideoElement,
  probe: CreditsProbe,
  cfg: CreditsDetectConfig = DEFAULT_CREDITS_DETECT,
  opts: { forceFallback?: boolean } = {},
): boolean {
  const dur = Number(video.duration);
  const t = Number(video.currentTime);
  if (!Number.isFinite(dur) || !Number.isFinite(t) || dur < 60) {
    resetCreditsProbe(probe);
    return false;
  }

  const earliest = creditsDetectEarliestSeconds(dur, cfg);
  /* Fuori dalla finestra titoli → bottone via subito (anche dopo un seek all’indietro). */
  if (t < earliest - 0.5) {
    resetCreditsProbe(probe);
    return false;
  }

  if (opts.forceFallback) {
    probe.confirmed = true;
    return true;
  }

  const now = performance.now();
  if (now - probe.lastSampleAt < cfg.sampleEveryMs) return probe.confirmed;
  probe.lastSampleAt = now;

  if (probe.blocked) {
    /* CORS: solo fallback temporale; senza fallback non tenere il bottone acceso */
    if (!opts.forceFallback) {
      probe.confirmed = false;
      return false;
    }
    return true;
  }

  try {
    const { ctx, canvas } = probe;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const stats = analyzeCreditsFrame(img.data, probe.prevLuma);
    probe.prevLuma = stats.nextLuma;
    if (stats.looksLikeCredits) {
      probe.streak += 1;
    } else {
      probe.streak = Math.max(0, probe.streak - 2);
      if (probe.streak === 0) probe.confirmed = false;
    }
    if (probe.streak >= cfg.confirmSamples) {
      probe.confirmed = true;
      return true;
    }
  } catch {
    probe.blocked = true;
    probe.prevLuma = null;
    probe.streak = 0;
    probe.confirmed = false;
  }
  return probe.confirmed;
}

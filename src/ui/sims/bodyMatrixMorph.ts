/**
 * Geometry-aligned Zero-Ghosting Body Matrix Morph Engine (7x5 matrix).
 * Combines:
 *  - Method 5: Continuous 7x5 bilinear float cursor
 *  - Method 1: Scanline horizontal span-correspondence warp (exact outer/inner rim lock)
 *  - Method 2: SDF zero-level-set clipping fallback on topology-split rows (armpit / crotch)
 *  - Method 6: Contour-stripped interior + unified rim re-stroke on split rows
 */

export const MATRIX_CANVAS_W = 768;
export const MATRIX_CANVAS_H = 1376;
export const MATRIX_LEG_Y_TOP_LOCK = 485;
export const MATRIX_LEG_Y_BOT_LOCK = 1227;

export interface MatrixSkinBrightSpec {
  id: string;
  tag: string;
  L_lit: number;
  dL_shd: number;
  dL_hi: number;
  c_mul: number;
}

export interface MatrixToneBiasSpec {
  id: string;
  label: string;
  da: number;
  db: number;
  d_sss: number;
  dot: string;
}

export interface MatrixPreparedBody {
  extBg: Uint8Array;
  edgeAlpha: Uint8Array;
  sdf: Int8Array;
  cleanLuma: Uint8Array;
  noLineLuma: Uint8Array;
  shorts: Uint8Array;
  shortsRgb: Uint8ClampedArray;
  yMinShorts: number;
  yMaxShorts: number;
  rowSpans: Float32Array[];
  yTop: number;
  yBot: number;
}

function smoothstep(x: number): number {
  const c = x < 0 ? 0 : x > 1 ? 1 : x;
  return c * c * (3 - 2 * c);
}

function oklabToSrgb(L: number, a: number, b: number): [number, number, number] {
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.291485548 * b;
  const l = l_ * l_ * l_;
  const m = m_ * m_ * m_;
  const s = s_ * s_ * s_;
  const r = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  const g = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  const bl = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;
  const enc = (u: number) => {
    const c = u < 0 ? 0 : u > 1 ? 1 : u;
    return Math.round(255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055));
  };
  return [enc(r), enc(g), enc(bl)];
}

/** Precomputes a 1024x3 Oklab LUT indexed by quantized luma [0..1023] (luma = q / 4). */
export function buildSkinLut(brightSpec: MatrixSkinBrightSpec, toneSpec: MatrixToneBiasSpec): Uint8Array {
  const lut = new Uint8Array(1024 * 3);
  const scaleT = 0.72 + 0.28 * Math.min(brightSpec.c_mul, 1.75);
  const aLit = 0.019 * brightSpec.c_mul + toneSpec.da * scaleT;
  const bLit = 0.031 * brightSpec.c_mul + toneSpec.db * scaleT;
  const lShd = brightSpec.L_lit - brightSpec.dL_shd;
  const aShd = aLit + (0.015 + toneSpec.d_sss) * (0.85 + 0.15 * brightSpec.c_mul);
  const bShd = bLit * 0.96;
  const lHi = Math.min(0.992, brightSpec.L_lit + brightSpec.dL_hi);
  const aHi = aLit * 0.76;
  const bHi = bLit * 0.82 + 0.004 * Math.min(brightSpec.c_mul, 1.5);
  const lLine = Math.max(0.155, lShd - 0.152);
  const aLine = aShd * 1.06 + 0.006;
  const bLine = bShd * 0.94;

  for (let q = 0; q < 1024; q++) {
    const luma = q * 0.25;
    const tShd = Math.max(0, Math.min(1, (231 - luma) / 26.8));
    const tLine = smoothstep((194 - luma) / 50.5);
    const tHi = smoothstep((luma - 232) / 17) * (1 - tLine);
    const Lb = brightSpec.L_lit * (1 - tShd) + lShd * tShd;
    const ab = aLit * (1 - tShd) + aShd * tShd;
    const bbv = bLit * (1 - tShd) + bShd * tShd;
    const L = (Lb * (1 - tHi) + lHi * tHi) * (1 - tLine) + lLine * tLine;
    const a = (ab * (1 - tHi) + aHi * tHi) * (1 - tLine) + aLine * tLine;
    const bc = (bbv * (1 - tHi) + bHi * tHi) * (1 - tLine) + bLine * tLine;
    const [sr, sg, sb] = oklabToSrgb(L, a, bc);
    const base = q * 3;
    lut[base] = sr;
    lut[base + 1] = sg;
    lut[base + 2] = sb;
  }
  return lut;
}

/** Extracts de-haloed luma, shorts mask, 2-3 Chamfer SDF, contour-stripped rim, and horizontal row spans. */
export function prepareMatrixBody(raw: Uint8ClampedArray): MatrixPreparedBody {
  const W = MATRIX_CANVAS_W;
  const H = MATRIX_CANVAS_H;
  const n = W * H;
  const extBg = new Uint8Array(n);
  const visited = new Uint8Array(n);
  const q = new Int32Array(n);

  const isCand = (p: number): boolean => {
    const i = p * 4;
    const r = raw[i];
    const g = raw[i + 1];
    const b = raw[i + 2];
    const l = 0.299 * r + 0.587 * g + 0.114 * b;
    const ch = Math.max(r, g, b) - Math.min(r, g, b);
    return l >= 248.5 && ch <= 6.5;
  };

  let head = 0;
  let tail = 0;
  const push = (p: number) => {
    if (!visited[p] && isCand(p)) {
      visited[p] = 1;
      extBg[p] = 1;
      q[tail++] = p;
    }
  };
  for (let x = 0; x < W; x++) {
    push(x);
    push((H - 1) * W + x);
  }
  for (let y = 0; y < H; y++) {
    push(y * W);
    push(y * W + W - 1);
  }
  while (head < tail) {
    const p = q[head++];
    const x = p % W;
    const y = (p - x) / W;
    if (x > 0) push(p - 1);
    if (x + 1 < W) push(p + 1);
    if (y > 0) push(p - W);
    if (y + 1 < H) push(p + W);
  }

  const isHoleCand = (p: number): boolean => {
    const i = p * 4;
    const r = raw[i];
    const g = raw[i + 1];
    const b = raw[i + 2];
    const l = 0.299 * r + 0.587 * g + 0.114 * b;
    const ch = Math.max(r, g, b) - Math.min(r, g, b);
    return l >= 253.5 && ch <= 3.0;
  };

  const holeVisited = new Uint8Array(n);
  for (let p0 = 0; p0 < n; p0++) {
    if (extBg[p0] || holeVisited[p0] || !isHoleCand(p0)) continue;
    let ch = 0;
    let ct = 0;
    holeVisited[p0] = 1;
    q[ct++] = p0;
    while (ch < ct) {
      const p = q[ch++];
      const x = p % W;
      const y = (p - x) / W;
      if (x > 0 && !extBg[p - 1] && !holeVisited[p - 1] && isHoleCand(p - 1)) { holeVisited[p - 1] = 1; q[ct++] = p - 1; }
      if (x + 1 < W && !extBg[p + 1] && !holeVisited[p + 1] && isHoleCand(p + 1)) { holeVisited[p + 1] = 1; q[ct++] = p + 1; }
      if (y > 0 && !extBg[p - W] && !holeVisited[p - W] && isHoleCand(p - W)) { holeVisited[p - W] = 1; q[ct++] = p - W; }
      if (y + 1 < H && !extBg[p + W] && !holeVisited[p + W] && isHoleCand(p + W)) { holeVisited[p + W] = 1; q[ct++] = p + W; }
    }
    if (ct >= 300) {
      for (let k = 0; k < ct; k++) extBg[q[k]] = 1;
    }
  }

  // Shorts mask & RGB strip
  const shortsCore = new Uint8Array(n);
  const yMinShorts = Math.floor(H * 0.38);
  const yMaxShorts = Math.floor(H * 0.60);
  for (let y = yMinShorts; y <= yMaxShorts; y++) {
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      const i = p * 4;
      const r = raw[i];
      const g = raw[i + 1];
      const b = raw[i + 2];
      const l = 0.299 * r + 0.587 * g + 0.114 * b;
      const ch = Math.max(r, g, b) - Math.min(r, g, b);
      if (l < 135 && ch < 22) shortsCore[p] = 1;
    }
  }

  const shorts = new Uint8Array(n);
  const shortsRows = yMaxShorts - yMinShorts + 1;
  const shortsRgb = new Uint8ClampedArray(shortsRows * W * 3);
  for (let y = yMinShorts; y <= yMaxShorts; y++) {
    const sRowOff = (y - yMinShorts) * W;
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      const ri = p * 4;
      const si = (sRowOff + x) * 3;
      shortsRgb[si] = raw[ri];
      shortsRgb[si + 1] = raw[ri + 1];
      shortsRgb[si + 2] = raw[ri + 2];
      if (shortsCore[p]) {
        shorts[p] = 255;
        continue;
      }
      let near = false;
      for (let dy = -2; dy <= 2 && !near; dy++) {
        const ny = y + dy;
        if (ny < yMinShorts || ny > yMaxShorts) continue;
        for (let dx = -2; dx <= 2; dx++) {
          const nx = x + dx;
          if (nx >= 0 && nx < W && shortsCore[ny * W + nx]) {
            near = true;
            break;
          }
        }
      }
      if (near && !extBg[p]) {
        const l = 0.299 * raw[ri] + 0.587 * raw[ri + 1] + 0.114 * raw[ri + 2];
        const w = Math.max(0, Math.min(1, (205 - l) / 65));
        shorts[p] = Math.round(w * 255);
      }
    }
  }

  // De-halo foreground rim pixels + compute edgeAlpha + cleanLuma
  const edgeAlpha = new Uint8Array(n);
  const cleanLuma = new Uint8Array(n);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      if (extBg[p]) continue;
      const i = p * 4;
      let luma = 0.299 * raw[i] + 0.587 * raw[i + 1] + 0.114 * raw[i + 2];
      const touchesExt =
        (x > 0 && extBg[p - 1]) ||
        (x + 1 < W && extBg[p + 1]) ||
        (y > 0 && extBg[p - W]) ||
        (y + 1 < H && extBg[p + W]);

      let alpha = 1.0;
      if (touchesExt && luma > 165) {
        let bestL = luma;
        let br = raw[i];
        let bgc = raw[i + 1];
        let bb = raw[i + 2];
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = x + dx;
            const ny = y + dy;
            if (nx >= 0 && nx < W && ny >= 0 && ny < H) {
              const np = ny * W + nx;
              if (!extBg[np]) {
                const ni = np * 4;
                const nl = 0.299 * raw[ni] + 0.587 * raw[ni + 1] + 0.114 * raw[ni + 2];
                if (nl < bestL) {
                  bestL = nl;
                  br = raw[ni];
                  bgc = raw[ni + 1];
                  bb = raw[ni + 2];
                }
              }
            }
          }
        }
        alpha = Math.max(0, Math.min(1, (255 - luma) / Math.max(12, 255 - bestL)));
        luma = bestL;
        if (y >= yMinShorts && y <= yMaxShorts) {
          const si = ((y - yMinShorts) * W + x) * 3;
          shortsRgb[si] = br;
          shortsRgb[si + 1] = bgc;
          shortsRgb[si + 2] = bb;
        }
      }
      edgeAlpha[p] = Math.round(alpha * 255);
      cleanLuma[p] = Math.max(0, Math.min(255, Math.round(luma)));
    }
  }

  // 2-3 Chamfer Signed Distance Transform + nearest-foreground index propagation
  const INF = 100000;
  const distIn = new Int32Array(n);
  const distOut = new Int32Array(n);
  const nearestFg = new Int32Array(n);
  nearestFg.fill(-1);

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      if (extBg[p]) {
        distIn[p] = 0;
        let fgN = -1;
        if (x > 0 && !extBg[p - 1]) fgN = p - 1;
        else if (x + 1 < W && !extBg[p + 1]) fgN = p + 1;
        else if (y > 0 && !extBg[p - W]) fgN = p - W;
        else if (y + 1 < H && !extBg[p + W]) fgN = p + W;
        if (fgN >= 0) {
          distOut[p] = 1;
          nearestFg[p] = fgN;
        } else {
          distOut[p] = INF;
        }
      } else {
        distOut[p] = 0;
        nearestFg[p] = p;
        const touchesOut =
          (x > 0 && extBg[p - 1]) ||
          (x + 1 < W && extBg[p + 1]) ||
          (y > 0 && extBg[p - W]) ||
          (y + 1 < H && extBg[p + W]);
        distIn[p] = touchesOut ? 1 : INF;
      }
    }
  }

  // Forward pass (distIn + distOut + nearestFg)
  for (let y = 0; y < H; y++) {
    const rowOff = y * W;
    for (let x = 0; x < W; x++) {
      const p = rowOff + x;
      if (extBg[p]) {
        let best = distOut[p];
        let bestN = nearestFg[p];
        if (x > 0) {
          const c = distOut[p - 1] + 2;
          if (c < best) { best = c; bestN = nearestFg[p - 1]; }
        }
        if (y > 0) {
          const c = distOut[p - W] + 2;
          if (c < best) { best = c; bestN = nearestFg[p - W]; }
          if (x > 0) {
            const c2 = distOut[p - W - 1] + 3;
            if (c2 < best) { best = c2; bestN = nearestFg[p - W - 1]; }
          }
          if (x + 1 < W) {
            const c3 = distOut[p - W + 1] + 3;
            if (c3 < best) { best = c3; bestN = nearestFg[p - W + 1]; }
          }
        }
        distOut[p] = best;
        nearestFg[p] = bestN;
      } else {
        let best = distIn[p];
        if (x > 0 && distIn[p - 1] + 2 < best) best = distIn[p - 1] + 2;
        if (y > 0) {
          if (distIn[p - W] + 2 < best) best = distIn[p - W] + 2;
          if (x > 0 && distIn[p - W - 1] + 3 < best) best = distIn[p - W - 1] + 3;
          if (x + 1 < W && distIn[p - W + 1] + 3 < best) best = distIn[p - W + 1] + 3;
        }
        distIn[p] = best;
      }
    }
  }

  // Backward pass
  for (let y = H - 1; y >= 0; y--) {
    const rowOff = y * W;
    for (let x = W - 1; x >= 0; x--) {
      const p = rowOff + x;
      if (extBg[p]) {
        let best = distOut[p];
        let bestN = nearestFg[p];
        if (x + 1 < W) {
          const c = distOut[p + 1] + 2;
          if (c < best) { best = c; bestN = nearestFg[p + 1]; }
        }
        if (y + 1 < H) {
          const c = distOut[p + W] + 2;
          if (c < best) { best = c; bestN = nearestFg[p + W]; }
          if (x + 1 < W) {
            const c2 = distOut[p + W + 1] + 3;
            if (c2 < best) { best = c2; bestN = nearestFg[p + W + 1]; }
          }
          if (x > 0) {
            const c3 = distOut[p + W - 1] + 3;
            if (c3 < best) { best = c3; bestN = nearestFg[p + W - 1]; }
          }
        }
        distOut[p] = best;
        nearestFg[p] = bestN;
      } else {
        let best = distIn[p];
        if (x + 1 < W && distIn[p + 1] + 2 < best) best = distIn[p + 1] + 2;
        if (y + 1 < H) {
          if (distIn[p + W] + 2 < best) best = distIn[p + W] + 2;
          if (x + 1 < W && distIn[p + W + 1] + 3 < best) best = distIn[p + W + 1] + 3;
          if (x > 0 && distIn[p + W - 1] + 3 < best) best = distIn[p + W - 1] + 3;
        }
        distIn[p] = best;
      }
    }
  }

  const sdf = new Int8Array(n);
  for (let p = 0; p < n; p++) {
    const val = extBg[p] ? distOut[p] : -distIn[p];
    sdf[p] = val < -127 ? -127 : val > 127 ? 127 : val;
  }

  // Method 6: Build contour-stripped noLineLuma near boundaries (distIn < 11) so topology split rows never double-outline
  const noLineLuma = new Uint8Array(cleanLuma);
  const rimSeed = new Int32Array(n);
  rimSeed.fill(-1);
  for (let p = 0; p < n; p++) {
    if (!extBg[p] && distIn[p] >= 11) {
      rimSeed[p] = p;
    }
  }
  for (let pass = 0; pass < 6; pass++) {
    for (let y = 1; y < H - 1; y++) {
      const rowOff = y * W;
      for (let x = 1; x < W - 1; x++) {
        const p = rowOff + x;
        if (extBg[p] || rimSeed[p] >= 0 || shorts[p] >= 128) continue;
        const cand =
          rimSeed[p - 1] >= 0 ? rimSeed[p - 1] :
          rimSeed[p + 1] >= 0 ? rimSeed[p + 1] :
          rimSeed[p - W] >= 0 ? rimSeed[p - W] :
          rimSeed[p + W] >= 0 ? rimSeed[p + W] : -1;
        if (cand >= 0) {
          rimSeed[p] = cand;
          noLineLuma[p] = Math.max(212, cleanLuma[cand]);
        }
      }
    }
  }
  for (let p = 0; p < n; p++) {
    if (!extBg[p] && distIn[p] < 11 && shorts[p] < 128 && rimSeed[p] < 0) {
      noLineLuma[p] = Math.max(216, cleanLuma[p]);
    }
  }

  // Extend foreground properties outward into extBg up to distOut <= 40 (~20px) for clean Case B boundary sampling
  for (let y = 0; y < H; y++) {
    const inShortsY = y >= yMinShorts && y <= yMaxShorts;
    const sRowOff = inShortsY ? (y - yMinShorts) * W : 0;
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      if (!extBg[p]) continue;
      const np = nearestFg[p];
      if (np < 0 || distOut[p] > 40) continue;
      cleanLuma[p] = cleanLuma[np];
      noLineLuma[p] = noLineLuma[np];
      shorts[p] = shorts[np];
      if (inShortsY) {
        const ny = (np / W) | 0;
        if (ny >= yMinShorts && ny <= yMaxShorts) {
          const dstSi = (sRowOff + x) * 3;
          const srcSi = ((ny - yMinShorts) * W + (np % W)) * 3;
          shortsRgb[dstSi] = shortsRgb[srcSi];
          shortsRgb[dstSi + 1] = shortsRgb[srcSi + 1];
          shortsRgb[dstSi + 2] = shortsRgb[srcSi + 2];
        }
      }
    }
  }

  // Method 1: Extract subpixel-accurate horizontal foreground spans per row
  const rowSpans: Float32Array[] = new Array(H);
  let yTop = H;
  let yBot = -1;
  const tmpSpans: number[] = [];
  for (let y = 0; y < H; y++) {
    tmpSpans.length = 0;
    const rowOff = y * W;
    let x = 0;
    while (x < W) {
      while (x < W && extBg[rowOff + x]) x++;
      if (x >= W) break;
      const xL = x;
      while (x < W && !extBg[rowOff + x]) x++;
      const xR = x - 1;
      if (xR - xL + 1 >= 3) {
        const aL = edgeAlpha[rowOff + xL] / 255;
        const aR = edgeAlpha[rowOff + xR] / 255;
        tmpSpans.push(xL + (1 - aL), xR + aR);
      }
    }
    if (tmpSpans.length > 0) {
      if (y < yTop) yTop = y;
      if (y > yBot) yBot = y;
      rowSpans[y] = new Float32Array(tmpSpans);
    } else {
      rowSpans[y] = new Float32Array(0);
    }
  }

  return {
    extBg,
    edgeAlpha,
    sdf,
    cleanLuma,
    noLineLuma,
    shorts,
    shortsRgb,
    yMinShorts,
    yMaxShorts,
    rowSpans,
    yTop,
    yBot,
  };
}

// Persistent zero-allocation scratch buffers
const skinnedBuf = new Uint8ClampedArray(MATRIX_CANVAS_W * MATRIX_CANVAS_H * 4);
const warpedBuf = new Uint8ClampedArray(MATRIX_CANVAS_W * MATRIX_CANVAS_H * 4);

export interface MorphCornerWeight {
  body: MatrixPreparedBody;
  w: number;
}

export interface RenderMatrixMorphOptions {
  corners: MorphCornerWeight[];
  skinLut: Uint8Array;
  legPct: number;
  heightCm: number;
  ctx: CanvasRenderingContext2D;
  offCanvas: HTMLCanvasElement;
  idPhotoCtx?: CanvasRenderingContext2D | null;
}

/**
 * Renders a single zero-ghosting frame from 1..4 prepared bodies.
 * Always writes a crisp single boundary Omega(t) with zero semi-alpha halo.
 */
export function renderMatrixMorphFrame(opts: RenderMatrixMorphOptions): void {
  const { corners, skinLut, legPct, heightCm, ctx, offCanvas, idPhotoCtx } = opts;
  const active = corners.filter((c) => c.w > 0.0005);
  if (active.length === 0) return;

  let wSum = 0;
  for (let i = 0; i < active.length; i++) wSum += active[i].w;
  const invSum = 1 / wSum;
  for (let i = 0; i < active.length; i++) active[i].w *= invSum;

  const W = MATRIX_CANVAS_W;
  const H = MATRIX_CANVAS_H;
  const octx = offCanvas.getContext('2d');
  if (!octx) return;

  skinnedBuf.fill(0);

  if (active.length === 1) {
    // Fast single-body path
    const body = active[0].body;
    const { extBg, edgeAlpha, cleanLuma, shorts, shortsRgb, yMinShorts, yMaxShorts, yTop, yBot } = body;
    for (let y = yTop; y <= yBot; y++) {
      const rowOff = y * W;
      const inShortsY = y >= yMinShorts && y <= yMaxShorts;
      const sRowOff = inShortsY ? (y - yMinShorts) * W : 0;
      const spans = body.rowSpans[y];
      for (let s = 0; s < spans.length; s += 2) {
        const x0 = Math.max(0, Math.floor(spans[s]));
        const x1 = Math.min(W - 1, Math.ceil(spans[s + 1]) - 1);
        for (let x = x0; x <= x1; x++) {
          const p = rowOff + x;
          if (extBg[p]) continue;
          const idx = p * 4;
          const sw = shorts[p] / 255;
          let r = 0;
          let g = 0;
          let b = 0;
          if (sw < 0.999) {
            const lutI = (cleanLuma[p] << 2) * 3;
            r = skinLut[lutI];
            g = skinLut[lutI + 1];
            b = skinLut[lutI + 2];
          }
          if (sw > 0.001 && inShortsY) {
            const si = (sRowOff + x) * 3;
            r = shortsRgb[si] * sw + r * (1 - sw);
            g = shortsRgb[si + 1] * sw + g * (1 - sw);
            b = shortsRgb[si + 2] * sw + b * (1 - sw);
          }
          skinnedBuf[idx] = r;
          skinnedBuf[idx + 1] = g;
          skinnedBuf[idx + 2] = b;
          skinnedBuf[idx + 3] = edgeAlpha[p];
        }
      }
    }
  } else {
    // Multi-corner interpolated geometry: Method 1 (Matched Spans) + Method 2/6 (SDF Rim Re-Stroke on split rows)
    const mCount = active.length;
    let yTop = H;
    let yBot = -1;
    for (let m = 0; m < mCount; m++) {
      if (active[m].body.yTop < yTop) yTop = active[m].body.yTop;
      if (active[m].body.yBot > yBot) yBot = active[m].body.yBot;
    }

    for (let y = yTop; y <= yBot; y++) {
      const rowOff = y * W;
      const firstSpans = active[0].body.rowSpans[y];
      const kLen = firstSpans.length;
      let allMatch = kLen > 0;
      let anyHas = kLen > 0;
      for (let m = 1; m < mCount; m++) {
        const sp = active[m].body.rowSpans[y];
        if (sp.length > 0) anyHas = true;
        if (sp.length !== kLen) allMatch = false;
      }
      if (!anyHas) continue;

      if (allMatch) {
        // CASE A (Method 1): Matched Span-Correspondence Warp (zero double outline, exact boundary lock)
        for (let k = 0; k < kLen; k += 2) {
          let fL = 0;
          let fR = 0;
          for (let m = 0; m < mCount; m++) {
            const sp = active[m].body.rowSpans[y];
            const w = active[m].w;
            fL += w * sp[k];
            fR += w * sp[k + 1];
          }
          const spanW = Math.max(1, fR - fL);
          const xStart = Math.max(0, Math.floor(fL));
          const xEnd = Math.min(W - 1, Math.ceil(fR) - 1);

          const covDeadzone = 1e-4;
          const covMin = 0;
          const covMax = 1;
          for (let x = xStart; x <= xEnd; x++) {
            const cov = covMin >= covMax - covDeadzone ? covMin : Math.min(covMax, Math.max(covMin, Math.min(x + 1 - fL, fR - x)));
            if (cov <= 0.004) continue;
            const sNorm = (x + 0.5 - fL) / spanW;

            let lumaMix = 0;
            let swMix = 0;
            let srR = 0;
            let srG = 0;
            let srB = 0;
            let swWeightSum = 0;

            for (let m = 0; m < mCount; m++) {
              const b = active[m].body;
              const w = active[m].w;
              const sp = b.rowSpans[y];
              const xmRaw = sp[k] + sNorm * (sp[k + 1] - sp[k]) - 0.5;
              const xm = xmRaw < 0 ? 0 : xmRaw > W - 1.001 ? W - 1.001 : xmRaw;
              const x0 = xm | 0;
              const fx = xm - x0;
              const p0 = rowOff + x0;
              const p1 = p0 + 1;

              lumaMix += w * (b.cleanLuma[p0] * (1 - fx) + b.cleanLuma[p1] * fx);
              const sh0 = b.shorts[p0];
              const sh1 = b.shorts[p1];
              const shVal = (sh0 * (1 - fx) + sh1 * fx) / 255;
              if (shVal > 0.001 && y >= b.yMinShorts && y <= b.yMaxShorts) {
                const si0 = ((y - b.yMinShorts) * W + x0) * 3;
                const si1 = si0 + 3;
                const shW = w * shVal;
                srR += shW * (b.shortsRgb[si0] * (1 - fx) + b.shortsRgb[si1] * fx);
                srG += shW * (b.shortsRgb[si0 + 1] * (1 - fx) + b.shortsRgb[si1 + 1] * fx);
                srB += shW * (b.shortsRgb[si0 + 2] * (1 - fx) + b.shortsRgb[si1 + 2] * fx);
                swWeightSum += shW;
              }
              swMix += w * shVal;
            }

            let r = 0;
            let g = 0;
            let bl = 0;
            if (swMix < 0.999) {
              const qLuma = Math.min(1023, Math.max(0, Math.round(lumaMix * 4)));
              const lutI = qLuma * 3;
              r = skinLut[lutI];
              g = skinLut[lutI + 1];
              bl = skinLut[lutI + 2];
            }
            if (swMix > 0.001 && swWeightSum > 0.0001) {
              const invSw = 1 / swWeightSum;
              r = (srR * invSw) * swMix + r * (1 - swMix);
              g = (srG * invSw) * swMix + g * (1 - swMix);
              bl = (srB * invSw) * swMix + bl * (1 - swMix);
            }
            const idx = (rowOff + x) * 4;
            skinnedBuf[idx] = r;
            skinnedBuf[idx + 1] = g;
            skinnedBuf[idx + 2] = bl;
            skinnedBuf[idx + 3] = Math.round(cov * 255);
          }
        }
      } else {
        // CASE B (Method 2 SDF Clip + Method 6 Rim Re-Stroke): Direct-space SDF prevents tip-to-thigh bridges
        let minL = W;
        let maxR = -1;
        for (let m = 0; m < mCount; m++) {
          const sp = active[m].body.rowSpans[y];
          if (sp.length === 0) continue;
          if (sp[0] < minL) minL = sp[0];
          const rEdge = sp[sp.length - 1];
          if (rEdge > maxR) maxR = rEdge;
        }
        if (maxR <= minL) continue;

        const xStart = Math.max(0, Math.floor(minL) - 2);
        const xEnd = Math.min(W - 1, Math.ceil(maxR) + 2);

        for (let x = xStart; x <= xEnd; x++) {
          const p = rowOff + x;
          let dMix = 0;
          for (let m = 0; m < mCount; m++) {
            dMix += active[m].w * active[m].body.sdf[p];
          }

          // Zero-level-set hard clip: strictly alpha=255 for d <= -1, alpha=0 for d >= 1
          if (dMix >= 1.0) continue;
          const cov = dMix <= -1.0 ? 1.0 : (1.0 - dMix) * 0.5;

          let lumaMix = 0;
          let swMix = 0;
          let srR = 0;
          let srG = 0;
          let srB = 0;
          let swWeightSum = 0;

          for (let m = 0; m < mCount; m++) {
            const b = active[m].body;
            const w = active[m].w;
            lumaMix += w * b.noLineLuma[p];
            const shVal = b.shorts[p] / 255;
            if (shVal > 0.001 && y >= b.yMinShorts && y <= b.yMaxShorts) {
              const si = ((y - b.yMinShorts) * W + x) * 3;
              const shW = w * shVal;
              srR += shW * b.shortsRgb[si];
              srG += shW * b.shortsRgb[si + 1];
              srB += shW * b.shortsRgb[si + 2];
              swWeightSum += shW;
            }
            swMix += w * shVal;
          }

          // Unified single rim re-stroke along the blended SDF boundary
          if (dMix > -5.5 && swMix < 0.5) {
            const rim = smoothstep((dMix + 5.5) / 5.5) * 0.72 * (1 - swMix);
            lumaMix = lumaMix * (1 - rim) + 128 * rim;
          }

          let r = 0;
          let g = 0;
          let bl = 0;
          if (swMix < 0.999) {
            const qLuma = Math.min(1023, Math.max(0, Math.round(lumaMix * 4)));
            const lutI = qLuma * 3;
            r = skinLut[lutI];
            g = skinLut[lutI + 1];
            bl = skinLut[lutI + 2];
          }
          if (swMix > 0.001 && swWeightSum > 0.0001) {
            const invSw = 1 / swWeightSum;
            r = (srR * invSw) * swMix + r * (1 - swMix);
            g = (srG * invSw) * swMix + g * (1 - swMix);
            bl = (srB * invSw) * swMix + bl * (1 - swMix);
          }
          const idx = (rowOff + x) * 4;
          skinnedBuf[idx] = r;
          skinnedBuf[idx + 1] = g;
          skinnedBuf[idx + 2] = bl;
          skinnedBuf[idx + 3] = Math.round(cov * 255);
        }
      }
    }
  }

  let sourceForScale = skinnedBuf;
  if (Math.abs(legPct) > 0.001) {
    warpedBuf.fill(0);
    const span = MATRIX_LEG_Y_BOT_LOCK - MATRIX_LEG_Y_TOP_LOCK;
    const dyTot = -(legPct / 100) * 480;
    for (let y = 0; y < H; y++) {
      let ys = y;
      if (y > MATRIX_LEG_Y_TOP_LOCK && y < MATRIX_LEG_Y_BOT_LOCK) {
        const deadzone = 1e-4;
        const minY = 0;
        const maxY = H - 1;
        const u = (y - MATRIX_LEG_Y_TOP_LOCK) / span;
        ys = minY >= maxY - deadzone ? minY : Math.max(minY, Math.min(maxY, y - dyTot * Math.pow(Math.sin(Math.PI * Math.pow(u, 0.65)), 2)));
      }
      const y0 = Math.floor(ys);
      const y1 = Math.min(H - 1, y0 + 1);
      const fr = ys - y0;
      const rowDst = y * W;
      const rowS0 = y0 * W;
      const rowS1 = y1 * W;
      for (let x = 0; x < W; x++) {
        const dst = (rowDst + x) * 4;
        const s0 = (rowS0 + x) * 4;
        const s1 = (rowS1 + x) * 4;
        const a0 = skinnedBuf[s0 + 3];
        const a1 = skinnedBuf[s1 + 3];
        if (a0 === 0 && a1 === 0) continue;
        warpedBuf[dst] = skinnedBuf[s0] * (1 - fr) + skinnedBuf[s1] * fr;
        warpedBuf[dst + 1] = skinnedBuf[s0 + 1] * (1 - fr) + skinnedBuf[s1 + 1] * fr;
        warpedBuf[dst + 2] = skinnedBuf[s0 + 2] * (1 - fr) + skinnedBuf[s1 + 2] * fr;
        warpedBuf[dst + 3] = a0 * (1 - fr) + a1 * fr;
      }
    }
    sourceForScale = warpedBuf;
  }

  octx.putImageData(new ImageData(sourceForScale, W, H), 0, 0);
  const scH = heightCm / 178;
  ctx.clearRect(0, 0, W, H);
  ctx.save();
  ctx.translate(W / 2, MATRIX_LEG_Y_BOT_LOCK);
  ctx.scale(scH, scH);
  ctx.translate(-W / 2, -MATRIX_LEG_Y_BOT_LOCK);
  ctx.drawImage(offCanvas, 0, 0);
  ctx.restore();

  if (idPhotoCtx) {
    idPhotoCtx.clearRect(0, 0, 224, 284);
    idPhotoCtx.drawImage(ctx.canvas, 234, 145, 300, 380, 0, 0, 224, 284);
  }
}

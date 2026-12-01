import {
  clampWithDeadzone,
  getCachedPreparedChibiAtlas,
  prepareChibiAtlasParts,
  type PreparedChibiAtlas,
  type SlicedPart,
} from './chibiSkeleton.ts';

export const C1_MASTER_SHEET_URL = new URL(
  '../../../../sandbox/chibi_rd/inputs/chibi_front_2d_master_c1.png',
  import.meta.url,
).href;

export const C1_MASTER_BACK_SHEET_URL = new URL(
  '../../../../sandbox/chibi_rd/inputs/chibi_back_2d_master_c1.png',
  import.meta.url,
).href;

export const PROTAG_S2_SHEET_URL = new URL(
  '../../../../sandbox/chibi_rd/outputs/flow_c1_costume_test/c1_b1_protag_costume_r2.png',
  import.meta.url,
).href;

export const PROTAG_V2_SHEET_URL = new URL(
  '../../../../sandbox/chibi_rd/outputs/flow_c1_v2_wireframe_4/c1_v2_protag_r2.png',
  import.meta.url,
).href;

export const PROTAG_V2_BACK_SHEET_URL = new URL(
  '../../../../sandbox/chibi_rd/outputs/flow_back_skin1_protag_v2/back_v2_protag_r2.png',
  import.meta.url,
).href;

export const UNCLE_V2_SHEET_URL = new URL(
  '../../../../sandbox/chibi_rd/outputs/flow_c1_v2_wireframe_4/c1_v2_uncle_r2.png',
  import.meta.url,
).href;

export const BLENDER_ORIG_SHEET_URL = new URL(
  '../../../../sandbox/chibi_rd/inputs/SMOKE_chibi_front_cutmask.png',
  import.meta.url,
).href;

export const BLENDER_BACK_ORIG_SHEET_URL = new URL(
  '../../../../sandbox/chibi_rd/inputs/SMOKE_chibi_back_cutmask.png',
  import.meta.url,
).href;

export const BLENDER_V3_FRONT_PLUGMASK_URL = new URL(
  '../../../../sandbox/chibi_rd/inputs/clean_v3/blender_v3_front_plugmask.png',
  import.meta.url,
).href;

export const BLENDER_V3_BACK_PLUGMASK_URL = new URL(
  '../../../../sandbox/chibi_rd/inputs/clean_v3/blender_v3_back_plugmask.png',
  import.meta.url,
).href;

export const V3_BASE_TOON_FRONT_SHEET_URL = new URL(
  '../../../../sandbox/chibi_rd/inputs/clean_v3/blender_v3_toon_front.png',
  import.meta.url,
).href;

export const V3_BASE_TOON_BACK_SHEET_URL = new URL(
  '../../../../sandbox/chibi_rd/inputs/clean_v3/blender_v3_toon_back.png',
  import.meta.url,
).href;

export const C1_V3_FRONT_SHEET_URL = new URL(
  '../../../../sandbox/chibi_rd/outputs/flow_v3_p2_turnaround_18/p2_c1v3_front_r3.png',
  import.meta.url,
).href;

export const C1_V3_BACK_SHEET_URL = new URL(
  '../../../../sandbox/chibi_rd/outputs/flow_v3_p2_turnaround_18/p2_c1v3_back_r2.png',
  import.meta.url,
).href;

export const PROTAG_V3_P1B_FRONT_SHEET_URL = new URL(
  '../../../../sandbox/chibi_rd/outputs/flow_v3_p1_direct_18/p1b_raw3d_to_front_r3.png',
  import.meta.url,
).href;

export const PROTAG_V3_P1B_BACK_SHEET_URL = new URL(
  '../../../../sandbox/chibi_rd/outputs/flow_v3_p1_direct_18/p1b_raw3d_to_back_r3.png',
  import.meta.url,
).href;

export const PROTAG_V3_P2_FRONT_SHEET_URL = new URL(
  '../../../../sandbox/chibi_rd/outputs/flow_v3_p2_turnaround_18/p2_step2_front_6in1_r1.png',
  import.meta.url,
).href;

export const PROTAG_V3_P2_BACK_SHEET_URL = new URL(
  '../../../../sandbox/chibi_rd/outputs/flow_v3_p2_turnaround_18/p2_step2_back_6in1_r2.png',
  import.meta.url,
).href;

export interface ArmAlphaPipelineParams {
  readonly alphaSharpness: number; // 180..248 (white threshold for sharp fg)
  readonly cutExpandPx: number;    // 0..8 px dilation around Blender CutPlane
  readonly enabled: boolean;       // toggle double-step arm cut on/off
}

export interface ArmStepCanvases {
  readonly original: HTMLCanvasElement;
  readonly blender: HTMLCanvasElement;
  readonly alphaMask: HTMLCanvasElement;
  readonly cutout: HTMLCanvasElement;
}

export interface HeadSkullAlignMeta {
  readonly headTargetScale: number;
  readonly headPivotX: number;
  readonly headPivotY: number;
}

export interface LivePipelineResult {
  readonly atlas: PreparedChibiAtlas;
  readonly nearArmSteps: ArmStepCanvases;
  readonly farArmSteps: ArmStepCanvases;
  readonly exprHeadAlign: HeadSkullAlignMeta;
}

function loadImg(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load ${url}`));
    img.src = url;
  });
}

function cropToCanvas(
  src: HTMLImageElement,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  dw: number,
  dh: number,
): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = dw;
  c.height = dh;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.drawImage(src, sx, sy, sw, sh, 0, 0, dw, dh);
  }
  return c;
}

/** Border flood-fill white background removal returning a crisp binary/sharp foreground mask. */
function floodFillFgMask(data: Uint8ClampedArray, w: number, h: number, whiteThresh: number): Uint8Array {
  const isWhite = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i += 1) {
    const idx = i * 4;
    if (data[idx] >= whiteThresh && data[idx + 1] >= whiteThresh && data[idx + 2] >= whiteThresh) {
      isWhite[i] = 1;
    }
  }
  const visited = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let head = 0;
  let tail = 0;

  const push = (p: number) => {
    if (isWhite[p] && !visited[p]) {
      visited[p] = 1;
      queue[tail++] = p;
    }
  };
  for (let x = 0; x < w; x += 1) {
    push(x);
    push((h - 1) * w + x);
  }
  for (let y = 0; y < h; y += 1) {
    push(y * w);
    push(y * w + (w - 1));
  }
  while (head < tail) {
    const p = queue[head++];
    const x = p % w;
    const y = (p - x) / w;
    if (x > 0) push(p - 1);
    if (x + 1 < w) push(p + 1);
    if (y > 0) push(p - w);
    if (y + 1 < h) push(p + w);
  }

  const fg = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i += 1) {
    fg[i] = visited[i] ? 0 : 1;
  }
  return fg;
}

/** Keep only the largest 4-connected foreground component (removes stray hair tips from adjacent cells). */
function keepLargestComponent(fg: Uint8Array, w: number, h: number): Uint8Array {
  const compId = new Int32Array(w * h);
  const sizes: number[] = [0];
  const queue = new Int32Array(w * h);
  let curId = 0;

  for (let i = 0; i < w * h; i += 1) {
    if (!fg[i] || compId[i] !== 0) continue;
    curId += 1;
    let head = 0;
    let tail = 0;
    compId[i] = curId;
    queue[tail++] = i;
    while (head < tail) {
      const p = queue[head++];
      const x = p % w;
      const y = (p - x) / w;
      if (x > 0 && fg[p - 1] && compId[p - 1] === 0) {
        compId[p - 1] = curId;
        queue[tail++] = p - 1;
      }
      if (x + 1 < w && fg[p + 1] && compId[p + 1] === 0) {
        compId[p + 1] = curId;
        queue[tail++] = p + 1;
      }
      if (y > 0 && fg[p - w] && compId[p - w] === 0) {
        compId[p - w] = curId;
        queue[tail++] = p - w;
      }
      if (y + 1 < h && fg[p + w] && compId[p + w] === 0) {
        compId[p + w] = curId;
        queue[tail++] = p + w;
      }
    }
    sizes.push(tail);
  }

  if (curId <= 1) return fg;
  let bestId = 1;
  for (let id = 2; id <= curId; id += 1) {
    if (sizes[id] > sizes[bestId]) bestId = id;
  }
  const out = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i += 1) {
    if (compId[i] === bestId) out[i] = 1;
  }
  return out;
}

function dilateMask(src: Uint8Array, w: number, h: number, rad: number, yLimit: number): Uint8Array {
  if (rad <= 0) return src;
  const out = new Uint8Array(w * h);
  const r2 = rad * rad;
  const maxY = Math.min(h - 1, yLimit + rad);
  for (let y = 0; y <= maxY; y += 1) {
    for (let x = 0; x < w; x += 1) {
      if (!src[y * w + x]) continue;
      for (let dy = -rad; dy <= rad; dy += 1) {
        const yy = y + dy;
        if (yy < 0 || yy >= h) continue;
        for (let dx = -rad; dx <= rad; dx += 1) {
          if (dx * dx + dy * dy > r2) continue;
          const xx = x + dx;
          if (xx >= 0 && xx < w) out[yy * w + xx] = 1;
        }
      }
    }
  }
  return out;
}

/** Read pure flat #FF0000 CutPlane+CutRim mask baked directly from Blender 4.5, dilated by expandPx. */
function buildCutPlaneMask(
  blenderData: Uint8ClampedArray,
  _origData: Uint8ClampedArray,
  w: number,
  h: number,
  _fgMask: Uint8Array,
  expandPx: number,
): Uint8Array {
  const rawCut = new Uint8Array(w * h);
  let maxCutY = 0;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const i = y * w + x;
      const idx = i * 4;
      if (blenderData[idx] > 160 && blenderData[idx + 1] < 80 && blenderData[idx + 2] < 80) {
        rawCut[i] = 1;
        if (y > maxCutY) maxCutY = y;
      }
    }
  }
  return dilateMask(rawCut, w, h, Math.max(0, Math.round(expandPx)), maxCutY + 2);
}

function maskBounds(mask: Uint8Array, w: number, h: number): { x0: number; y0: number; x1: number; y1: number; w: number; h: number } | null {
  let x0 = w;
  let y0 = h;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      if (mask[y * w + x]) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  if (x1 < x0 || y1 < y0) return null;
  return { x0, y0, x1, y1, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

/** Crop canvas to an explicit un-cut bounding box so targetH & pivotY never drift! */
function cropToBounds(canvas: HTMLCanvasElement, b: { x0: number; y0: number; w: number; h: number }): SlicedPart {
  const out = document.createElement('canvas');
  out.width = b.w;
  out.height = b.h;
  const octx = out.getContext('2d');
  octx?.drawImage(canvas, b.x0, b.y0, b.w, b.h, 0, 0, b.w, b.h);
  return { canvas: out, w: b.w, h: b.h };
}

/** Map Blender's CutPlane mask from blenderFg bbox onto origFg bbox so any Flow shift is compensated 1:1. */
function alignCutMaskToOrig(
  cutMask: Uint8Array,
  blenderFg: Uint8Array,
  origFg: Uint8Array,
  w: number,
  h: number,
): Uint8Array {
  const bb = maskBounds(blenderFg, w, h);
  const ob = maskBounds(origFg, w, h);
  if (!bb || !ob) return cutMask;

  const aligned = new Uint8Array(w * h);
  for (let y = ob.y0; y <= ob.y1; y += 1) {
    const v = (y - ob.y0) / Math.max(1, ob.h - 1);
    const by = clampWithDeadzone(Math.round(bb.y0 + v * (bb.h - 1)), 0, h - 1);
    for (let x = ob.x0; x <= ob.x1; x += 1) {
      const u = (x - ob.x0) / Math.max(1, ob.w - 1);
      const bx = clampWithDeadzone(Math.round(bb.x0 + u * (bb.w - 1)), 0, w - 1);
      if (cutMask[by * w + bx]) {
        aligned[y * w + x] = 1;
      }
    }
  }
  return aligned;
}

function getTopRowCropRect(
  w: number,
  h: number,
  kind: 'leftArm' | 'head' | 'rightArm',
  useCleanV3Mask: boolean,
): { x: number; y: number; w: number; h: number; coreX0: number; coreX1: number } {
  if (useCleanV3Mask) {
    const rightX = Math.round(w * (736 / 2240));
    const cellW = Math.round(w * (493 / 2240));
    const cellH = Math.round(h * (493 / 1260));
    const topY = Math.round(h * (84 / 1260));
    if (kind === 'leftArm') {
      return { x: rightX, y: topY, w: cellW, h: cellH, coreX0: rightX, coreX1: rightX + cellW };
    }
    if (kind === 'rightArm') {
      const x = rightX + cellW * 2;
      return { x, y: topY, w: cellW, h: cellH, coreX0: x, coreX1: x + cellW };
    }
    const padX = Math.round(cellW * 0.12);
    const padTop = Math.round(h * (40 / 1260));
    const padBot = Math.round(h * (20 / 1260));
    const coreX0 = rightX + cellW;
    const coreX1 = coreX0 + cellW;
    const x = Math.max(rightX, coreX0 - padX);
    const y = Math.max(0, topY - padTop);
    const x1 = Math.min(w, coreX1 + padX);
    const y1 = Math.min(h, topY + cellH + padBot);
    return { x, y, w: x1 - x, h: y1 - y, coreX0, coreX1 };
  }

  const rx0 = Math.round(w * 0.325);
  const rw = w - rx0;
  const rowH = Math.round(h * 0.57);
  if (kind === 'leftArm') {
    const cw = Math.round(rw * 0.30);
    return { x: rx0, y: 0, w: cw, h: rowH, coreX0: rx0, coreX1: rx0 + cw };
  }
  if (kind === 'rightArm') {
    const x0 = rx0 + Math.round(rw * 0.70);
    return { x: x0, y: 0, w: w - x0, h: rowH, coreX0: x0, coreX1: w };
  }
  const hx0 = rx0 + Math.round(rw * 0.23);
  const hx1 = rx0 + Math.round(rw * 0.77);
  return {
    x: hx0,
    y: 0,
    w: hx1 - hx0,
    h: rowH,
    coreX0: rx0 + Math.round(rw * 0.30),
    coreX1: rx0 + Math.round(rw * 0.70),
  };
}

function processArmDoubleStep(
  origSheet: HTMLImageElement,
  blenderSheet: HTMLImageElement,
  colIdx: 0 | 2,
  params: ArmAlphaPipelineParams,
  useCleanV3Mask: boolean,
): { steps: ArmStepCanvases; part: SlicedPart } {
  const ow = origSheet.naturalWidth;
  const oh = origSheet.naturalHeight;
  const bw = blenderSheet.naturalWidth;
  const bh = blenderSheet.naturalHeight;

  const armKind = colIdx === 0 ? 'leftArm' : 'rightArm';
  const rectO = getTopRowCropRect(ow, oh, armKind, useCleanV3Mask);
  const rectB = getTopRowCropRect(bw, bh, armKind, useCleanV3Mask);
  const cw = rectO.w;
  const ch = rectO.h;

  const origC = cropToCanvas(origSheet, rectO.x, rectO.y, rectO.w, rectO.h, cw, ch);
  const blenderC = cropToCanvas(blenderSheet, rectB.x, rectB.y, rectB.w, rectB.h, cw, ch);

  const oCtx = origC.getContext('2d')!;
  const bCtx = blenderC.getContext('2d')!;
  const oData = oCtx.getImageData(0, 0, cw, ch);
  const bData = bCtx.getImageData(0, 0, cw, ch);

  const origFg = keepLargestComponent(floodFillFgMask(oData.data, cw, ch, params.alphaSharpness), cw, ch);
  const blenderFg = keepLargestComponent(floodFillFgMask(bData.data, cw, ch, 236), cw, ch);
  const rawCutMask = params.enabled
    ? buildCutPlaneMask(bData.data, oData.data, cw, ch, blenderFg, params.cutExpandPx)
    : new Uint8Array(cw * ch);
  const cutMask = params.enabled ? alignCutMaskToOrig(rawCutMask, blenderFg, origFg, cw, ch) : rawCutMask;

  const alphaC = document.createElement('canvas');
  alphaC.width = cw;
  alphaC.height = ch;
  const aCtx = alphaC.getContext('2d')!;
  const aImg = aCtx.createImageData(cw, ch);

  const cutoutC = document.createElement('canvas');
  cutoutC.width = cw;
  cutoutC.height = ch;
  const cCtx = cutoutC.getContext('2d')!;
  const cImg = cCtx.createImageData(cw, ch);

  // Compute per-column nearest clothes/skin solid fill color right below the red CutPlane
  const colFillR = new Uint8Array(cw);
  const colFillG = new Uint8Array(cw);
  const colFillB = new Uint8Array(cw);
  const colHasFill = new Uint8Array(cw);
  const colCutTop = new Int32Array(cw).fill(-1);
  const colCutBot = new Int32Array(cw).fill(-1);

  for (let x = 0; x < cw; x += 1) {
    let topY = -1;
    let botY = -1;
    for (let y = 0; y < ch; y += 1) {
      if (cutMask[y * cw + x] && origFg[y * cw + x]) {
        if (topY === -1) topY = y;
        botY = y;
      }
    }
    if (topY === -1) continue;
    colCutTop[x] = topY;
    colCutBot[x] = botY;

    // Sample nearest non-ink, non-cutplane pixel below botY
    for (let sy = botY + 1; sy <= Math.min(ch - 1, botY + 18); sy += 1) {
      const si = sy * cw + x;
      if (!origFg[si] || cutMask[si]) continue;
      const sIdx = si * 4;
      const sr = oData.data[sIdx];
      const sg = oData.data[sIdx + 1];
      const sb = oData.data[sIdx + 2];
      const lum = (sr + sg + sb) / 3;
      // Skip dark ink outline (lum < 95)
      if (lum >= 95) {
        colFillR[x] = sr;
        colFillG[x] = sg;
        colFillB[x] = sb;
        colHasFill[x] = 1;
        break;
      }
    }
  }

  for (let y = 0; y < ch; y += 1) {
    for (let x = 0; x < cw; x += 1) {
      const i = y * cw + x;
      const idx = i * 4;
      const inFg = Boolean(origFg[i]);
      const inCut = Boolean(cutMask[i]);

      if (inCut && inFg) {
        aImg.data[idx] = 244;
        aImg.data[idx + 1] = 63;
        aImg.data[idx + 2] = 94;
        aImg.data[idx + 3] = 255;

        if (colHasFill[x]) {
          cImg.data[idx] = colFillR[x];
          cImg.data[idx + 1] = colFillG[x];
          cImg.data[idx + 2] = colFillB[x];
          // Smooth vertical alpha gradient from 0 at top edge -> 255 at bottom of red region
          const span = Math.max(1, colCutBot[x] - colCutTop[x]);
          const t = (y - colCutTop[x]) / span;
          cImg.data[idx + 3] = Math.round(clampWithDeadzone(t * 1.15, 0, 1) * 255);
        } else {
          cImg.data[idx] = oData.data[idx];
          cImg.data[idx + 1] = oData.data[idx + 1];
          cImg.data[idx + 2] = oData.data[idx + 2];
          cImg.data[idx + 3] = 0;
        }
      } else if (inFg) {
        aImg.data[idx] = 255;
        aImg.data[idx + 1] = 255;
        aImg.data[idx + 2] = 255;
        aImg.data[idx + 3] = 255;

        cImg.data[idx] = oData.data[idx];
        cImg.data[idx + 1] = oData.data[idx + 1];
        cImg.data[idx + 2] = oData.data[idx + 2];
        cImg.data[idx + 3] = 255;
      } else {
        aImg.data[idx] = 18;
        aImg.data[idx + 1] = 22;
        aImg.data[idx + 2] = 30;
        aImg.data[idx + 3] = 255;

        cImg.data[idx] = oData.data[idx];
        cImg.data[idx + 1] = oData.data[idx + 1];
        cImg.data[idx + 2] = oData.data[idx + 2];
        cImg.data[idx + 3] = 0;
      }
    }
  }
  aCtx.putImageData(aImg, 0, 0);
  cCtx.putImageData(cImg, 0, 0);

  const origBox = maskBounds(origFg, cw, ch) ?? { x0: 0, y0: 0, x1: cw - 1, y1: ch - 1, w: cw, h: ch };
  return {
    steps: { original: origC, blender: blenderC, alphaMask: alphaC, cutout: cutoutC },
    part: cropToBounds(cutoutC, origBox),
  };
}

const cachedBlenderSheets = new Map<string, HTMLImageElement>();
const cachedOrigSheets = new Map<string, HTMLImageElement>();

/** Remove/color-clamp the bottom dark outline of torso so it blends seamlessly into nearLeg & farLeg. */
function clampTorsoBottomSeam(torsoPart: SlicedPart): SlicedPart {
  const { canvas, w, h } = torsoPart;
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const ctx = out.getContext('2d');
  if (!ctx) return torsoPart;
  ctx.drawImage(canvas, 0, 0);
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;

  // Offset torso alpha mask upward to isolate the bottom rim strip (~7-9px) and force-fill with interior pants color
  const origAlpha = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i += 1) {
    origAlpha[i] = d[i * 4 + 3];
  }

  const offsetPx = Math.max(5, Math.round(h * 0.045));
  const startY = Math.floor(h * 0.72);
  const xMin = Math.floor(w * 0.14);
  const xMax = Math.ceil(w * 0.86);

  for (let x = xMin; x < xMax; x += 1) {
    let botY = -1;
    for (let y = h - 1; y >= startY; y -= 1) {
      if (origAlpha[y * w + x] > 32) {
        botY = y;
        break;
      }
    }
    if (botY < 0) continue;

    // Sample interior pants color safely above the dark outline
    let sr = -1;
    let sg = -1;
    let sb = -1;
    for (let probe = offsetPx + 3; probe <= offsetPx + 14; probe += 1) {
      const py = botY - probe;
      if (py < startY) break;
      const pIdx = (py * w + x) * 4;
      if (origAlpha[py * w + x] > 200) {
        const r = d[pIdx];
        const g = d[pIdx + 1];
        const b = d[pIdx + 2];
        if ((r + g + b) / 3 >= 52 && !(r - b > 10 && r < 80)) {
          sr = r;
          sg = g;
          sb = b;
          break;
        }
      }
    }
    if (sr < 0) continue;

    for (let y = Math.max(startY, botY - offsetPx); y <= botY; y += 1) {
      if (origAlpha[y * w + x] <= 20) continue;
      const idx = (y * w + x) * 4;
      d[idx] = sr;
      d[idx + 1] = sg;
      d[idx + 2] = sb;
      const distFromBot = botY - y;
      if (distFromBot <= 2) {
        d[idx + 3] = Math.round(origAlpha[y * w + x] * ((distFromBot + 0.5) / 3.0));
      }
    }
  }
  // Also replace any warm peach (#D6A896) shoulder-socket fill on torso's left/right armhole (y in 0.22..0.62*h)
  // with the adjacent shirt/skin color sampled inward so no dark/peach socket peeks through sleeves!
  const sockY0 = Math.floor(h * 0.22);
  const sockY1 = Math.floor(h * 0.62);
  const sockLeftX1 = Math.floor(w * 0.36);
  const sockRightX0 = Math.floor(w * 0.60);
  for (let y = sockY0; y < sockY1; y += 1) {
    // Sample nearest non-peach, non-dark shirt/skin pixel inward on the same row (from center band)
    let fillLeftR = -1;
    let fillLeftG = -1;
    let fillLeftB = -1;
    for (let sx = sockLeftX1; sx < Math.floor(w * 0.65); sx += 1) {
      const sIdx = (y * w + sx) * 4;
      if (d[sIdx + 3] < 200) continue;
      const sr = d[sIdx];
      const sg = d[sIdx + 1];
      const sb = d[sIdx + 2];
      const lum = (sr + sg + sb) / 3;
      if (lum >= 85 && !(sr - sb >= 30 && sr - sg >= 18)) {
        fillLeftR = sr;
        fillLeftG = sg;
        fillLeftB = sb;
        break;
      }
    }
    if (fillLeftR >= 0) {
      for (let x = 0; x < sockLeftX1; x += 1) {
        const idx = (y * w + x) * 4;
        if (d[idx + 3] < 20) continue;
        const r = d[idx];
        const g = d[idx + 1];
        const b = d[idx + 2];
        if (r >= 165 && r - b >= 28 && r - g >= 16) {
          d[idx] = fillLeftR;
          d[idx + 1] = fillLeftG;
          d[idx + 2] = fillLeftB;
        }
      }
    }

    let fillRightR = -1;
    let fillRightG = -1;
    let fillRightB = -1;
    for (let sx = sockRightX0; sx >= Math.floor(w * 0.35); sx -= 1) {
      const sIdx = (y * w + sx) * 4;
      if (d[sIdx + 3] < 200) continue;
      const sr = d[sIdx];
      const sg = d[sIdx + 1];
      const sb = d[sIdx + 2];
      const lum = (sr + sg + sb) / 3;
      if (lum >= 85 && !(sr - sb >= 30 && sr - sg >= 18)) {
        fillRightR = sr;
        fillRightG = sg;
        fillRightB = sb;
        break;
      }
    }
    if (fillRightR >= 0) {
      for (let x = sockRightX0; x < w; x += 1) {
        const idx = (y * w + x) * 4;
        if (d[idx + 3] < 20) continue;
        const r = d[idx];
        const g = d[idx + 1];
        const b = d[idx + 2];
        if (r >= 165 && r - b >= 28 && r - g >= 16) {
          d[idx] = fillRightR;
          d[idx + 1] = fillRightG;
          d[idx + 2] = fillRightB;
        }
      }
    }
  }

  ctx.putImageData(img, 0, 0);
  return { canvas: out, w, h };
}

const cachedExprParts = new Map<string, SlicedPart>();

export async function loadExpressionSlicedPart(url: string): Promise<SlicedPart> {
  const existing = cachedExprParts.get(url);
  if (existing) return existing;
  const img = await loadImg(url);
  const c = document.createElement('canvas');
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  const ctx = c.getContext('2d');
  if (ctx) ctx.drawImage(img, 0, 0);
  const part: SlicedPart = { canvas: c, w: c.width, h: c.height };
  cachedExprParts.set(url, part);
  return part;
}

function processHeadSkullAligned(
  origSheet: HTMLImageElement,
  blenderSheet: HTMLImageElement,
  isBack: boolean,
  params: ArmAlphaPipelineParams,
  useCleanV3Mask: boolean,
): { part: SlicedPart; headAlign: HeadSkullAlignMeta; exprHeadAlign: HeadSkullAlignMeta } {
  const ow = origSheet.naturalWidth;
  const oh = origSheet.naturalHeight;
  const bw = blenderSheet.naturalWidth;
  const bh = blenderSheet.naturalHeight;

  const rectO = getTopRowCropRect(ow, oh, 'head', useCleanV3Mask);
  const rectB = getTopRowCropRect(bw, bh, 'head', useCleanV3Mask);
  const cw = rectO.w;
  const ch = rectO.h;

  const origC = cropToCanvas(origSheet, rectO.x, rectO.y, rectO.w, rectO.h, cw, ch);
  const blenderC = cropToCanvas(blenderSheet, rectB.x, rectB.y, rectB.w, rectB.h, cw, ch);
  const oData = origC.getContext('2d')!.getImageData(0, 0, cw, ch);
  const bData = blenderC.getContext('2d')!.getImageData(0, 0, cw, ch);

  const origFg = keepLargestComponent(floodFillFgMask(oData.data, cw, ch, params.alphaSharpness), cw, ch);
  const skullFg = keepLargestComponent(floodFillFgMask(bData.data, cw, ch, 236), cw, ch);

  const headCutC = document.createElement('canvas');
  headCutC.width = cw;
  headCutC.height = ch;
  const hcCtx = headCutC.getContext('2d')!;
  const hcImg = hcCtx.createImageData(cw, ch);
  for (let y = 0; y < ch; y += 1) {
    for (let x = 0; x < cw; x += 1) {
      const i = y * cw + x;
      const idx = i * 4;
      hcImg.data[idx] = oData.data[idx];
      hcImg.data[idx + 1] = oData.data[idx + 1];
      hcImg.data[idx + 2] = oData.data[idx + 2];
      if (!origFg[i]) {
        hcImg.data[idx + 3] = 0;
        continue;
      }
      const touchesBg =
        (x > 0 && !origFg[i - 1]) ||
        (x + 1 < cw && !origFg[i + 1]) ||
        (y > 0 && !origFg[i - cw]) ||
        (y + 1 < ch && !origFg[i + cw]);
      const isWhiteFringe =
        touchesBg && oData.data[idx] > 225 && oData.data[idx + 1] > 225 && oData.data[idx + 2] > 225;
      hcImg.data[idx + 3] = isWhiteFringe ? 110 : 255;
    }
  }
  hcCtx.putImageData(hcImg, 0, 0);

  const nomPivX = isBack ? 0.5278 : 0.5282;
  const nomPivY = isBack ? 0.8379 : 0.7872;
  const defaultAlign: HeadSkullAlignMeta = { headTargetScale: 1, headPivotX: nomPivX, headPivotY: nomPivY };

  const origBox = maskBounds(origFg, cw, ch);
  const skullBox = maskBounds(skullFg, cw, ch);
  if (!origBox || !skullBox) {
    return {
      part: cropToBounds(headCutC, { x0: 0, y0: 0, w: cw, h: ch }),
      headAlign: defaultAlign,
      exprHeadAlign: defaultAlign,
    };
  }

  const padPx = skullBox.h * (4 / 552);
  const skX0 = skullBox.x0 - padPx;
  const skW = skullBox.w + padPx * 2;
  const skY0 = skullBox.y0 - padPx;
  const skH = skullBox.h + padPx * 2;
  const skullPivX = skX0 + nomPivX * skW;
  const skullPivY = skY0 + nomPivY * skH;

  const computeAlign = (box: { x0: number; y0: number; w: number; h: number }): HeadSkullAlignMeta => ({
    headTargetScale: box.h / Math.max(1, skH),
    headPivotX: (skullPivX - box.x0) / Math.max(1, box.w),
    headPivotY: (skullPivY - box.y0) / Math.max(1, box.h),
  });

  const exMinX = Math.max(0, rectO.coreX0 - rectO.x);
  const exMaxX = Math.min(cw - 1, rectO.coreX1 - rectO.x - 1);
  const exprFg = new Uint8Array(cw * ch);
  for (let y = 0; y < ch; y += 1) {
    for (let x = exMinX; x <= exMaxX; x += 1) {
      exprFg[y * cw + x] = origFg[y * cw + x];
    }
  }
  const exprBox = maskBounds(exprFg, cw, ch) ?? origBox;

  return {
    part: cropToBounds(headCutC, origBox),
    headAlign: computeAlign(origBox),
    exprHeadAlign: computeAlign(exprBox),
  };
}

export interface SheetOverlayData {
  canvas: HTMLCanvasElement;
  fgMask: Uint8Array;
  w: number;
  h: number;
}

const cachedOverlaySheets = new Map<string, SheetOverlayData>();

/** Normalize any 16:9 sheet to 1280x720 with outer white flood-filled away for crisp 1:1 overlap and IoU inspection. */
export async function loadTransparentSheetCanvas(
  sheetUrl: string,
  whiteThresh = 240,
): Promise<SheetOverlayData> {
  const key = `${sheetUrl}#${whiteThresh}`;
  const hit = cachedOverlaySheets.get(key);
  if (hit) return hit;

  const img = await loadImg(sheetUrl);
  const w = 1280;
  const h = 720;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.drawImage(img, 0, 0, w, h);
  const imgData = ctx.getImageData(0, 0, w, h);
  const fgMask = floodFillFgMask(imgData.data, w, h, whiteThresh);
  const px = imgData.data;
  for (let i = 0; i < w * h; i += 1) {
    if (!fgMask[i]) {
      px[i * 4 + 3] = 0;
    }
  }
  ctx.putImageData(imgData, 0, 0);
  const res: SheetOverlayData = { canvas: c, fgMask, w, h };
  cachedOverlaySheets.set(key, res);
  return res;
}

export async function buildLiveDoubleStepArmAtlas(
  origSheetUrl: string,
  baseAtlasUrl: string,
  params: ArmAlphaPipelineParams,
  viewSide: 'front' | 'back' = 'front',
  useCleanV3Mask = false,
): Promise<LivePipelineResult | null> {
  const isBack = viewSide === 'back';
  const blenderUrl = useCleanV3Mask
    ? isBack
      ? BLENDER_V3_BACK_PLUGMASK_URL
      : BLENDER_V3_FRONT_PLUGMASK_URL
    : isBack
      ? BLENDER_BACK_ORIG_SHEET_URL
      : BLENDER_ORIG_SHEET_URL;
  let blenderSheet = cachedBlenderSheets.get(blenderUrl);
  if (!blenderSheet) {
    blenderSheet = await loadImg(blenderUrl);
    cachedBlenderSheets.set(blenderUrl, blenderSheet);
  }
  let origSheet = cachedOrigSheets.get(origSheetUrl);
  if (!origSheet) {
    origSheet = await loadImg(origSheetUrl);
    cachedOrigSheets.set(origSheetUrl, origSheet);
  }

  let baseAtlas = getCachedPreparedChibiAtlas(baseAtlasUrl, isBack);
  if (!baseAtlas) {
    const baseImg = await loadImg(baseAtlasUrl);
    baseAtlas = prepareChibiAtlasParts(baseImg, isBack);
  }

  // In exploded_front: col 0 = nearArm, col 2 = farArm. In exploded_back: col 0 = farArm, col 2 = nearArm.
  const nearRes = processArmDoubleStep(origSheet, blenderSheet, isBack ? 2 : 0, params, useCleanV3Mask);
  const farRes = processArmDoubleStep(origSheet, blenderSheet, isBack ? 0 : 2, params, useCleanV3Mask);
  const headRes = processHeadSkullAligned(origSheet, blenderSheet, isBack, params, useCleanV3Mask);

  const atlas: PreparedChibiAtlas = {
    ...baseAtlas,
    ...(params.enabled
      ? {
          headOpen: headRes.part,
          headHalf: headRes.part,
          headClosed: headRes.part,
          ...headRes.headAlign,
        }
      : {}),
    torso: params.enabled ? clampTorsoBottomSeam(baseAtlas.torso) : baseAtlas.torso,
    nearArm: nearRes.part,
    farArm: farRes.part,
    nearArmPivotX: isBack ? 0.51 : 0.556,
    farArmPivotX: isBack ? 0.545 : 0.435,
    isClosedFist: true,
  };

  return {
    atlas,
    nearArmSteps: nearRes.steps,
    farArmSteps: farRes.steps,
    exprHeadAlign: headRes.exprHeadAlign,
  };
}

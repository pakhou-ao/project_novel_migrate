/**
 * Hardware WebGL Skeleton-Spine Capsule Warp + 2-Level Hierarchy
 * (Hierarchy 1: Global Scaling | Hierarchy 2: Auto-Mirrored Bone Spine + Span Segments)
 * + 2K Fat Texture Blender (F1 Shredded <-> F2 Standard <-> F3 Smooth, IoU = 1.0000).
 */

export const MORPH_ASPECT = 1584 / 2816; // 9:16 canvas aspect ratio
export const MORPH_CENTER_X = 0.502;

export interface CadPline {
  id: string;
  label: string;
  points: [number, number][];
  closed: boolean;
  mirror: boolean;
}

export const DEFAULT_BODY_PLINE: CadPline = {
  id: 'pline_1',
  label: 'PLINE 1',
  points: [
    [0.502, 0.1196],
    [0.5747, 0.1351],
    [0.5881, 0.1824],
    [0.5637, 0.2258],
    [0.6297, 0.2461],
    [0.6958, 0.2682],
    [0.7099, 0.3173],
    [0.7095, 0.3681],
    [0.7262, 0.4129],
    [0.7238, 0.4705],
    [0.7202, 0.5281],
    [0.6917, 0.5676],
    [0.635, 0.5682],
    [0.64, 0.5168],
    [0.6524, 0.4924],
    [0.6282, 0.4299],
    [0.6232, 0.4037],
    [0.617, 0.3786],
    [0.6089, 0.3999],
    [0.6133, 0.4201],
    [0.622, 0.4411],
    [0.6356, 0.4948],
    [0.6325, 0.5441],
    [0.6251, 0.6593],
    [0.6375, 0.7316],
    [0.6096, 0.8259],
    [0.653, 0.8957],
    [0.5202, 0.8985],
    [0.5158, 0.7972],
    [0.502, 0.7291],
    [0.5164, 0.667],
    [0.502, 0.6017],
  ],
  closed: false,
  mirror: true,
};

export interface BoneSpineSegment {
  id: string;
  label: string;
  /** Start joint (normalized 0..1; left side authored when mirror=true) */
  ax: number;
  ay: number;
  /** End joint (normalized 0..1) */
  bx: number;
  by: number;
  /** Capsule half-width (in normalized Y units, aspect-corrected) defining the limb/body area */
  span: number;
  /** Smooth falloff transition outside span */
  falloff: number;
  /** Perpendicular expansion/contraction from the spine (-0.06..+0.06), 0 = neutral */
  expand: number;
  /** Auto-mirror across x=0.5 (false for center torso spine) */
  mirror: boolean;
}

export const DEFAULT_SPINE_SEGMENTS: BoneSpineSegment[] = [
  {
    id: 'neck_traps',
    label: '斜方＋頸',
    ax: 0.478,
    ay: 0.222,
    bx: 0.365,
    by: 0.272,
    span: 0.024,
    falloff: 0.018,
    expand: 0,
    mirror: true,
  },
  {
    id: 'upper_arm',
    label: '上臂',
    ax: 0.352,
    ay: 0.278,
    bx: 0.334,
    by: 0.400,
    span: 0.026,
    falloff: 0.018,
    expand: 0,
    mirror: true,
  },
  {
    id: 'forearm',
    label: '前臂',
    ax: 0.334,
    ay: 0.400,
    bx: 0.320,
    by: 0.500,
    span: 0.020,
    falloff: 0.015,
    expand: 0,
    mirror: true,
  },
  {
    id: 'thigh',
    label: '大腿',
    ax: 0.436,
    ay: 0.525,
    bx: 0.441,
    by: 0.655,
    span: 0.034,
    falloff: 0.022,
    expand: 0,
    mirror: true,
  },
  {
    id: 'calf',
    label: '小腿',
    ax: 0.441,
    ay: 0.655,
    bx: 0.448,
    by: 0.850,
    span: 0.024,
    falloff: 0.018,
    expand: 0,
    mirror: true,
  },
  {
    id: 'torso',
    label: '軀幹',
    ax: 0.502,
    ay: 0.285,
    bx: 0.502,
    by: 0.485,
    span: 0.062,
    falloff: 0.026,
    expand: 0,
    mirror: false,
  },
];

export interface LoadedMorphAssets {
  glCanvas: HTMLCanvasElement;
  gl: WebGLRenderingContext;
  program: WebGLProgram;
  textures: Record<'F1' | 'F2' | 'F3', WebGLTexture>;
  posBuf: WebGLBuffer;
  uvBuf: WebGLBuffer;
  cols: number;
  rows: number;
  rawContour: [number, number][];
}

const VS_SRC = `
attribute vec2 a_pos;
attribute vec2 a_uv;
varying vec2 v_uv;
void main() {
  v_uv = a_uv;
  gl_Position = vec4(a_pos.x * 2.0 - 1.0, 1.0 - a_pos.y * 2.0, 0.0, 1.0);
}
`;

const FS_SRC = `
precision mediump float;
uniform sampler2D u_texF0;
uniform sampler2D u_texF1;
uniform float u_mixF;
varying vec2 v_uv;
void main() {
  vec4 c0 = texture2D(u_texF0, v_uv);
  vec4 c1 = texture2D(u_texF1, v_uv);
  vec4 blended = mix(c0, c1, u_mixF);
  gl_FragColor = blended;
}
`;

function compileShader(gl: WebGLRenderingContext, type: number, src: string): WebGLShader {
  const s = gl.createShader(type)!;
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    throw new Error(gl.getShaderInfoLog(s) || 'Shader compile failed');
  }
  return s;
}

function loadTex(gl: WebGLRenderingContext, url: string): Promise<{ tex: WebGLTexture; img: HTMLImageElement }> {
  return new Promise((resolve, reject) => {
    const im = new Image();
    im.onload = () => {
      const tex = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im);
      resolve({ tex, img: im });
    };
    im.onerror = reject;
    im.src = url;
  });
}

/**
 * Moore-neighbor outer contour extraction of non-transparent pixels.
 */
function extractRawContour(img: HTMLImageElement, sw = 396, sh = 704): [number, number][] {
  const c = document.createElement('canvas');
  c.width = sw;
  c.height = sh;
  const ctx = c.getContext('2d');
  if (!ctx) return [];
  ctx.drawImage(img, 0, 0, sw, sh);
  const data = ctx.getImageData(0, 0, sw, sh).data;
  const isOpaque = (x: number, y: number): boolean => {
    if (x < 0 || x >= sw || y < 0 || y >= sh) return false;
    return data[(y * sw + x) * 4 + 3] > 20;
  };

  let sx = -1;
  let sy = -1;
  outer: for (let y = 0; y < sh; y++) {
    for (let x = 0; x < sw; x++) {
      if (isOpaque(x, y)) {
        sx = x;
        sy = y;
        break outer;
      }
    }
  }
  if (sx < 0) return [];

  // 8-connected clockwise offsets starting from West (-1, 0)
  const dx = [-1, -1, 0, 1, 1, 1, 0, -1];
  const dy = [0, -1, -1, -1, 0, 1, 1, 1];
  const pts: [number, number][] = [];
  let cx = sx;
  let cy = sy;
  let backDir = 0; // entered from West
  const maxSteps = sw * sh;

  for (let step = 0; step < maxSteps; step++) {
    pts.push([cx / sw, cy / sh]);
    let found = false;
    for (let i = 0; i < 8; i++) {
      const dir = (backDir + 1 + i) % 8;
      const nx = cx + dx[dir];
      const ny = cy + dy[dir];
      if (isOpaque(nx, ny)) {
        backDir = (dir + 4) % 8;
        cx = nx;
        cy = ny;
        found = true;
        break;
      }
    }
    if (!found) break;
    if (step > 8 && cx === sx && cy === sy) break;
  }
  return pts;
}

function rdpOpen(pts: [number, number][], eps: number): [number, number][] {
  if (pts.length <= 2) return pts;
  const [ax, ay] = pts[0];
  const [bx, by] = pts[pts.length - 1];
  const abx = (bx - ax) * MORPH_ASPECT;
  const aby = by - ay;
  const len = Math.hypot(abx, aby);
  let maxD = -1;
  let idx = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const px = (pts[i][0] - ax) * MORPH_ASPECT;
    const py = pts[i][1] - ay;
    const d = len > 1e-8 ? Math.abs(px * aby - py * abx) / len : Math.hypot(px, py);
    if (d > maxD) {
      maxD = d;
      idx = i;
    }
  }
  if (maxD > eps) {
    const left = rdpOpen(pts.slice(0, idx + 1), eps);
    const right = rdpOpen(pts.slice(idx), eps);
    return [...left.slice(0, -1), ...right];
  }
  return [pts[0], pts[pts.length - 1]];
}

export function buildExpandFramePolylines(
  rawContour: [number, number][],
  epsNorm: number,
  smoothPasses: number,
  expandNorm: number
): { basePoly: [number, number][]; expandPoly: [number, number][] } {
  if (rawContour.length < 4) return { basePoly: [], expandPoly: [] };

  // Split closed loop at farthest pair (topmost vs bottommost) for clean RDP simplification
  let minY = 2;
  let maxY = -1;
  let iTop = 0;
  let iBot = 0;
  for (let i = 0; i < rawContour.length; i++) {
    if (rawContour[i][1] < minY) { minY = rawContour[i][1]; iTop = i; }
    if (rawContour[i][1] > maxY) { maxY = rawContour[i][1]; iBot = i; }
  }
  const ordered = [...rawContour.slice(iTop), ...rawContour.slice(0, iTop)];
  const botIdx = (iBot - iTop + rawContour.length) % rawContour.length;
  const half1 = rdpOpen(ordered.slice(0, botIdx + 1), epsNorm);
  const half2 = rdpOpen([...ordered.slice(botIdx), ordered[0]], epsNorm);
  let basePoly: [number, number][] = [...half1.slice(0, -1), ...half2.slice(0, -1)];

  // Chaikin closed-loop smoothing
  for (let p = 0; p < smoothPasses; p++) {
    const next: [number, number][] = [];
    const n = basePoly.length;
    for (let i = 0; i < n; i++) {
      const a = basePoly[i];
      const b = basePoly[(i + 1) % n];
      next.push([0.75 * a[0] + 0.25 * b[0], 0.75 * a[1] + 0.25 * b[1]]);
      next.push([0.25 * a[0] + 0.75 * b[0], 0.25 * a[1] + 0.75 * b[1]]);
    }
    basePoly = next;
  }

  // Signed area in aspect-corrected space to ensure outward normal
  let area2 = 0;
  const n = basePoly.length;
  for (let i = 0; i < n; i++) {
    const [x1, y1] = basePoly[i];
    const [x2, y2] = basePoly[(i + 1) % n];
    area2 += x1 * MORPH_ASPECT * y2 - x2 * MORPH_ASPECT * y1;
  }
  const sign = area2 >= 0 ? 1 : -1;

  const expandPoly: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const prev = basePoly[(i - 1 + n) % n];
    const curr = basePoly[i];
    const next = basePoly[(i + 1) % n];
    const e1x = (curr[0] - prev[0]) * MORPH_ASPECT;
    const e1y = curr[1] - prev[1];
    const l1 = Math.hypot(e1x, e1y) || 1;
    const e2x = (next[0] - curr[0]) * MORPH_ASPECT;
    const e2y = next[1] - curr[1];
    const l2 = Math.hypot(e2x, e2y) || 1;
    // Outward normal for (dx, dy) with sign
    const nx = sign * (e1y / l1 + e2y / l2);
    const ny = sign * (-e1x / l1 - e2x / l2);
    const nl = Math.hypot(nx, ny) || 1;
    expandPoly.push([
      curr[0] + ((nx / nl) * expandNorm) / MORPH_ASPECT,
      curr[1] + (ny / nl) * expandNorm,
    ]);
  }

  return { basePoly, expandPoly };
}

function smoothstep01(x: number): number {
  const deadzone = 1e-4;
  const minBound = 0;
  const maxBound = 1;
  const c = minBound >= maxBound - deadzone ? minBound : Math.max(minBound, Math.min(maxBound, x));
  return c * c * (3 - 2 * c);
}

function gauss(y: number, yc: number, sigma: number): number {
  const d = (y - yc) / sigma;
  return Math.exp(-0.5 * d * d);
}

function buildClosedCageFromPline(pline: CadPline): [number, number][] {
  if (pline.points.length < 3) return [];
  if (!pline.mirror) return pline.points;
  const right = pline.points;
  const left: [number, number][] = [];
  for (let i = right.length - 1; i >= 0; i--) {
    const [px, py] = right[i];
    if (Math.abs(px - MORPH_CENTER_X) < 1e-4 && (i === 0 || i === right.length - 1)) continue;
    left.push([2 * MORPH_CENTER_X - px, py]);
  }
  return [...right, ...left];
}

function pointInPoly(x: number, y: number, poly: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0];
    const yi = poly[i][1];
    const xj = poly[j][0];
    const yj = poly[j][1];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-12) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

function distToPoly(x: number, y: number, poly: [number, number][]): number {
  let minD = 1e9;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const ax = poly[j][0] * MORPH_ASPECT;
    const ay = poly[j][1];
    const bx = poly[i][0] * MORPH_ASPECT;
    const by = poly[i][1];
    const abx = bx - ax;
    const aby = by - ay;
    const lenSq = abx * abx + aby * aby;
    const t = lenSq > 1e-9 ? Math.max(0, Math.min(1, ((x * MORPH_ASPECT - ax) * abx + (y - ay) * aby) / lenSq)) : 0;
    const d = Math.hypot(x * MORPH_ASPECT - (ax + abx * t), y - (ay + aby * t));
    if (d < minD) minD = d;
  }
  return minD;
}

/**
 * Hierarchy 1: PLINE-Cage Body Scaling (head, hands & soles locked; background outside cage locked).
 */
function evalGlobalScaling(x: number, y: number, global01: number, cage: [number, number][]): number {
  if (y <= 0.226 || y >= 0.895) return 0;
  const u = (global01 - 0.5) * 2.0; // -1..+1
  if (Math.abs(u) < 1e-4) return 0;

  let cageMask = 1.0;
  if (cage.length >= 6) {
    if (!pointInPoly(x, y, cage)) {
      const d = distToPoly(x, y, cage);
      if (d >= 0.016) return 0;
      cageMask = 1.0 - smoothstep01(d / 0.016);
    }
  }

  const lockTop = smoothstep01((y - 0.226) / 0.025);
  const lockBot = smoothstep01((0.895 - y) / 0.035);
  const ax = Math.abs(x - MORPH_CENTER_X);
  const handFade = y > 0.495 && ax > 0.13 ? 1.0 - smoothstep01((y - 0.495) / 0.055) : 1.0;

  const kY =
    0.22 * gauss(y, 0.285, 0.045) +
    0.17 * gauss(y, 0.365, 0.06) +
    0.10 * gauss(y, 0.460, 0.065) +
    0.15 * gauss(y, 0.600, 0.08) +
    0.11 * gauss(y, 0.770, 0.06);

  return (x - MORPH_CENTER_X) * u * kY * lockTop * lockBot * handFade * cageMask;
}

/**
 * Hierarchy 2: Skeleton Spine Segment Capsule Warp (aspect-corrected distance from A->B).
 */
function evalSpineDisplacement(
  x: number,
  y: number,
  seg: BoneSpineSegment,
  muscleMul: number
): [number, number] {
  if (Math.abs(muscleMul) < 1e-4 || Math.abs(seg.expand) < 1e-5) return [0, 0];

  const span = Math.max(0.01, seg.span);
  const fall = Math.max(0.005, seg.falloff);
  const maxR = span + fall;
  let dxTot = 0;
  let dyTot = 0;

  const sides = seg.mirror ? [-1, 1] : [-1];
  for (let s = 0; s < sides.length; s++) {
    const mirrored = sides[s] > 0;
    const ax = mirrored ? 1.0 - seg.ax : seg.ax;
    const bx = mirrored ? 1.0 - seg.bx : seg.bx;
    const ay = seg.ay;
    const by = seg.by;

    // Aspect-corrected vector AB
    const abx = (bx - ax) * MORPH_ASPECT;
    const aby = by - ay;
    const abLenSq = abx * abx + aby * aby;
    const apx = (x - ax) * MORPH_ASPECT;
    const apy = y - ay;

    const t = abLenSq > 1e-7 ? Math.max(0, Math.min(1, (apx * abx + apy * aby) / abLenSq)) : 0;
    const cx = ax * MORPH_ASPECT + abx * t;
    const cy = ay + aby * t;

    const vx = x * MORPH_ASPECT - cx;
    const vy = y - cy;
    const dist = Math.hypot(vx, vy);
    if (dist <= 1e-6 || dist >= maxR) continue;

    // Smooth radial profile: rises from 0 on spine center to peak near span, falls to 0 at span + falloff
    const core = smoothstep01(dist / span);
    const outer = dist <= span ? 1.0 : 1.0 - smoothstep01((dist - span) / fall);
    const mag = seg.expand * core * outer * muscleMul;

    const nx = vx / dist;
    const ny = vy / dist;
    dxTot += (nx * mag) / MORPH_ASPECT;
    dyTot += ny * mag;
  }

  return [dxTot, dyTot];
}

export async function initMorphAssets(w: number, h: number): Promise<LoadedMorphAssets> {
  const glCanvas = document.createElement('canvas');
  glCanvas.width = w;
  glCanvas.height = h;
  const gl = glCanvas.getContext('webgl', { preserveDrawingBuffer: true, premultipliedAlpha: false })!;
  const vs = compileShader(gl, gl.VERTEX_SHADER, VS_SRC);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, FS_SRC);
  const program = gl.createProgram()!;
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  gl.useProgram(program);

  const [r1, r2, r3] = await Promise.all([
    loadTex(gl, '/sims-morph/F1_shredded.png'),
    loadTex(gl, '/sims-morph/F2_baseline.png'),
    loadTex(gl, '/sims-morph/F3_smooth.png'),
  ]);

  const rawContour = extractRawContour(r2.img, 396, 704);
  const posBuf = gl.createBuffer()!;
  const uvBuf = gl.createBuffer()!;
  return {
    glCanvas,
    gl,
    program,
    textures: { F1: r1.tex, F2: r2.tex, F3: r3.tex },
    posBuf,
    uvBuf,
    cols: 96,
    rows: 168,
    rawContour,
  };
}

export interface HierarchyWarpParams {
  global01: number;
  applyGlobal: boolean;
  muscleMul: number;
  segments: BoneSpineSegment[];
  plines?: CadPline[];
  fat01: number;
}

export function renderHierarchyWarpToCanvas(
  assets: LoadedMorphAssets,
  params: HierarchyWarpParams,
  targetCtx: CanvasRenderingContext2D
): void {
  const { gl, program, textures, posBuf, uvBuf, glCanvas, cols, rows } = assets;
  const deadzone = 1e-4;
  const minFat = 0;
  const maxFat = 1;
  const f = minFat >= maxFat - deadzone ? minFat : Math.max(minFat, Math.min(maxFat, params.fat01));
  const activePline = params.plines && params.plines.length > 0 ? params.plines[0] : DEFAULT_BODY_PLINE;
  const cage = buildClosedCageFromPline(activePline);

  const nTris = cols * rows * 2;
  const nVerts = nTris * 3;
  const posArr = new Float32Array(nVerts * 2);
  const uvArr = new Float32Array(nVerts * 2);

  const gx = new Float32Array((rows + 1) * (cols + 1));
  const gy = new Float32Array((rows + 1) * (cols + 1));
  const ux = new Float32Array((rows + 1) * (cols + 1));
  const uy = new Float32Array((rows + 1) * (cols + 1));

  for (let r = 0; r <= rows; r++) {
    const y = r / rows;
    for (let c = 0; c <= cols; c++) {
      const x = c / cols;
      const idx = r * (cols + 1) + c;
      let dx = params.applyGlobal ? evalGlobalScaling(x, y, params.global01, cage) : 0;
      let dy = 0;

      for (let k = 0; k < params.segments.length; k++) {
        const [ndx, ndy] = evalSpineDisplacement(x, y, params.segments[k], params.muscleMul);
        dx += ndx;
        dy += ndy;
      }

      gx[idx] = Math.max(0, Math.min(1, x + dx));
      gy[idx] = Math.max(0, Math.min(1, y + dy));
      ux[idx] = x;
      uy[idx] = y;
    }
  }

  let ptr = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const i00 = r * (cols + 1) + c;
      const i10 = i00 + 1;
      const i01 = i00 + (cols + 1);
      const i11 = i01 + 1;
      const quad = [i00, i10, i11, i00, i11, i01];
      for (let q = 0; q < 6; q++) {
        const vi = quad[q];
        posArr[ptr] = gx[vi];
        posArr[ptr + 1] = gy[vi];
        uvArr[ptr] = ux[vi];
        uvArr[ptr + 1] = uy[vi];
        ptr += 2;
      }
    }
  }

  gl.viewport(0, 0, glCanvas.width, glCanvas.height);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.useProgram(program);

  const locPos = gl.getAttribLocation(program, 'a_pos');
  gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
  gl.bufferData(gl.ARRAY_BUFFER, posArr, gl.DYNAMIC_DRAW);
  gl.enableVertexAttribArray(locPos);
  gl.vertexAttribPointer(locPos, 2, gl.FLOAT, false, 0, 0);

  const locUv = gl.getAttribLocation(program, 'a_uv');
  gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf);
  gl.bufferData(gl.ARRAY_BUFFER, uvArr, gl.DYNAMIC_DRAW);
  gl.enableVertexAttribArray(locUv);
  gl.vertexAttribPointer(locUv, 2, gl.FLOAT, false, 0, 0);

  const texF0 = f <= 0.5 ? textures.F1 : textures.F2;
  const texF1 = f <= 0.5 ? textures.F2 : textures.F3;
  const uf = f <= 0.5 ? f / 0.5 : (f - 0.5) / 0.5;

  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, texF0);
  gl.uniform1i(gl.getUniformLocation(program, 'u_texF0'), 0);
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D, texF1);
  gl.uniform1i(gl.getUniformLocation(program, 'u_texF1'), 1);
  gl.uniform1f(gl.getUniformLocation(program, 'u_mixF'), uf);

  gl.drawArrays(gl.TRIANGLES, 0, nVerts);
  targetCtx.clearRect(0, 0, targetCtx.canvas.width, targetCtx.canvas.height);
  targetCtx.drawImage(glCanvas, 0, 0, targetCtx.canvas.width, targetCtx.canvas.height);
}

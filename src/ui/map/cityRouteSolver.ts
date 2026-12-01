import mapLayoutJson from '../../../registry/map-layout.json' with { type: 'json' };

export interface RouteVenueAnchor {
  readonly u: number;
  readonly v: number;
  readonly pinU: number;
  readonly pinV: number;
  readonly streetEntryUv?: readonly [number, number];
  readonly holoBox: readonly [number, number, number, number];
  readonly holoPolys?: readonly (readonly (readonly [number, number])[])[];
  readonly holoFootprint?: readonly (readonly [number, number])[];
}

const DIORAMA_WIDTH = mapLayoutJson.width;
const DIORAMA_HEIGHT = mapLayoutJson.height;
const ISO_CAM = [192, 376, 192] as const;
const ISO_ORTHO_H = 164;
const ISO_ASPECT = DIORAMA_WIDTH / DIORAMA_HEIGHT;
const BLOCK_WORLD_SIZE = 5;
const ISO_R_VEC = [0.7071067811865476, 0, -0.7071067811865476] as const;
const ISO_U_VEC = [-0.5732559932521111, 0.5854529292787518, -0.5732559932521111] as const;

export function projectCityBlockToUv(
  bx: number,
  bz: number,
  yWorld = 0.148
): readonly [number, number] {
  const rx = bx * BLOCK_WORLD_SIZE - ISO_CAM[0];
  const ry = yWorld - ISO_CAM[1];
  const rz = bz * BLOCK_WORLD_SIZE - ISO_CAM[2];
  const px = rx * ISO_R_VEC[0] + ry * ISO_R_VEC[1] + rz * ISO_R_VEC[2];
  const py = rx * ISO_U_VEC[0] + ry * ISO_U_VEC[1] + rz * ISO_U_VEC[2];
  const u = (px / (ISO_ORTHO_H * ISO_ASPECT) + 1) * 50;
  const v = (1 - py / ISO_ORTHO_H) * 50;
  return [Number(u.toFixed(2)), Number(v.toFixed(2))];
}

type BlockPt = readonly [number, number];

interface DistrictRoadGridSpec {
  readonly id: string;
  readonly poly: readonly BlockPt[];
  readonly avePeriod: number;
  readonly xPhase: number;
  readonly zPhase: number;
  readonly seed: number;
  readonly gridMode: 'xz' | 'us';
}

/**
 * Exact procedural road grid source matching `procedural_road_network.py` (`_stamp_district_grid`).
 * Note: `us` mode aligns avenues at 45deg in `(bx, bz)` so they project cleanly vertical/horizontal on screen UV.
 */
const DISTRICT_ROAD_GRIDS: readonly DistrictRoadGridSpec[] = [
  {
    id: 'd1',
    poly: [
      [-0.8, 33.0],
      [-0.8, 4.6],
      [-7.6, -2.2],
      [-7.6, -6.0],
      [-9.8, -6.0],
      [-9.8, 4.0],
      [-5.2, 8.6],
      [-5.2, 33.0],
    ],
    avePeriod: 4.4,
    xPhase: -0.8,
    zPhase: 4.6,
    seed: 101,
    gridMode: 'xz',
  },
  {
    id: 'd2',
    poly: [
      [-22.5, -14.0],
      [-13.4, -14.0],
      [-13.4, -9.5],
      [-9.8, -9.5],
      [-9.8, -6.0],
      [-14.5, -6.0],
    ],
    avePeriod: 4.0,
    xPhase: -13.4,
    zPhase: -14.0,
    seed: 202,
    gridMode: 'xz',
  },
  {
    id: 'd3',
    poly: [
      [-26.0, -34.5],
      [-13.4, -21.9],
      [-13.4, -19.0],
      [-22.5, -19.0],
      [-26.0, -22.5],
    ],
    avePeriod: 3.8,
    xPhase: 1.2,
    zPhase: 0.5,
    seed: 303,
    gridMode: 'us',
  },
  {
    id: 'd4',
    poly: [
      [-16.8, -34.0],
      [-11.5, -34.0],
      [-3.7, -26.2],
      [-3.7, -18.2],
      [-6.3, -18.2],
      [-6.3, -23.5],
    ],
    avePeriod: 3.8,
    xPhase: 0.8,
    zPhase: 1.0,
    seed: 404,
    gridMode: 'us',
  },
  {
    id: 'd5',
    poly: [
      [-4.2, -13.2],
      [9.2, -13.2],
      [9.2, -1.2],
      [6.2, -1.2],
      [-0.4, -7.8],
      [-0.4, -9.4],
    ],
    avePeriod: 4.0,
    xPhase: 1.5,
    zPhase: 0.5,
    seed: 505,
    gridMode: 'us',
  },
  {
    id: 'd6a',
    poly: [
      [7.0, -34.0],
      [9.0, -34.0],
      [9.0, -18.2],
      [7.0, -18.2],
    ],
    avePeriod: 3.8,
    xPhase: 7.0,
    zPhase: -18.2,
    seed: 606,
    gridMode: 'xz',
  },
  {
    id: 'd6b',
    poly: [
      [1.2, -34.0],
      [3.2, -34.0],
      [3.2, -18.2],
      [1.2, -18.2],
    ],
    avePeriod: 3.8,
    xPhase: 1.2,
    zPhase: -18.2,
    seed: 607,
    gridMode: 'xz',
  },
];

interface RawRoadCorridor {
  readonly id: string;
  readonly kind: 'arterial' | 'bridge' | 'ferry' | 'foothill';
  readonly closed?: boolean;
  readonly pts: readonly BlockPt[];
}

const EXTRA_ROAD_CORRIDORS: readonly RawRoadCorridor[] = [
  {
    id: 'd1_park_loop',
    kind: 'arterial',
    closed: true,
    pts: [
      [-0.8, 26.8],
      [2.5, 26.8],
      [3.4, 27.7],
      [3.4, 30.5],
      [2.5, 31.4],
      [0.1, 31.4],
      [-0.8, 30.5],
    ],
  },
  {
    id: 'z04_loop',
    kind: 'arterial',
    pts: [
      [-14.5, -6.0],
      [-18.5, -6.0],
      [-18.5, 0.5],
      [-9.8, 0.5],
      [-9.8, -6.0],
    ],
  },
  { id: 'z04_mid', kind: 'arterial', pts: [[-14.5, -6.0], [-14.5, 0.5]] },
  { id: 'z01_trail', kind: 'foothill', pts: [[-24.8, -11.5], [-19.8, -8.2], [-18.5, -6.0]] },
  { id: 'z01_south', kind: 'foothill', pts: [[-21.0, -0.7], [-18.5, 0.5]] },
  { id: 'z01_lodge', kind: 'foothill', pts: [[-18.0, 3.3], [-18.5, 0.5]] },
  { id: 'd6_north', kind: 'arterial', pts: [[1.2, -34.0], [9.0, -34.0]] },
  { id: 'd6_south', kind: 'arterial', pts: [[1.2, -18.2], [9.0, -18.2]] },
  { id: 'z08_perim', kind: 'arterial', closed: true, pts: [[6.2, 6.0], [13.8, 6.0], [13.8, 13.2], [6.2, 13.2]] },
  { id: 'z08_x1', kind: 'arterial', pts: [[8.73, 6.0], [8.73, 13.2]] },
  { id: 'z08_x2', kind: 'arterial', pts: [[11.27, 6.0], [11.27, 13.2]] },
  { id: 'z08_z1', kind: 'arterial', pts: [[6.2, 8.4], [13.8, 8.4]] },
  { id: 'z08_z2', kind: 'arterial', pts: [[6.2, 10.8], [13.8, 10.8]] },
  { id: 'z09_perim', kind: 'arterial', closed: true, pts: [[5.0, 19.4], [5.0, 24.4], [6.4, 25.8], [9.6, 25.8], [9.6, 22.4], [6.6, 19.4]] },
  { id: 'z09_mid', kind: 'arterial', pts: [[5.0, 22.4], [9.6, 22.4]] },
  { id: 'z09_pier', kind: 'arterial', pts: [[5.8, 19.4], [5.8, 18.3]] },
  { id: 'z10_perim', kind: 'arterial', closed: true, pts: [[15.6, -2.6], [24.4, -2.6], [24.4, 0.2], [15.6, 0.2]] },
  { id: 'z10_spine', kind: 'arterial', pts: [[15.6, -1.2], [24.4, -1.2]] },
  { id: 'z10_c1', kind: 'arterial', pts: [[18.5, -2.6], [18.5, 0.2]] },
  { id: 'z10_c2', kind: 'arterial', pts: [[21.5, -2.6], [21.5, 0.2]] },
  { id: 'br_01', kind: 'bridge', pts: [[-20.5, -19.0], [-20.5, -14.0]] },
  { id: 'br_02', kind: 'bridge', pts: [[-15.0, -19.0], [-15.0, -14.0]] },
  { id: 'br_03', kind: 'bridge', pts: [[-13.4, -20.5], [-6.3, -20.5]] },
  { id: 'br_04', kind: 'bridge', pts: [[-3.2, 2.2], [3.2, -4.2]] },
  { id: 'br_05', kind: 'bridge', pts: [[-0.8, 4.6], [5.6, -1.8]] },
  { id: 'br_06', kind: 'bridge', pts: [[-3.7, -23.0], [1.2, -23.0]] },
  { id: 'br_07', kind: 'bridge', pts: [[-4.2, -18.2], [-4.2, -13.2]] },
  { id: 'br_08', kind: 'bridge', pts: [[2.2, -18.2], [2.2, -13.2]] },
  { id: 'br_09', kind: 'bridge', pts: [[8.0, -18.2], [8.0, -13.2]] },
  { id: 'br_10', kind: 'bridge', pts: [[-0.8, 8.4], [6.2, 8.4]] },
  { id: 'br_11', kind: 'bridge', pts: [[9.2, -1.2], [15.6, -1.2]] },
  { id: 'ferry_z09', kind: 'ferry', pts: [[-0.8, 16.5], [5.8, 18.3]] },
];

function pointInPoly2D(pt: BlockPt, poly: readonly BlockPt[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i, i += 1) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    const intersect =
      yi > pt[1] !== yj > pt[1] &&
      pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi || 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function segmentIntersectParam(
  a0: BlockPt,
  a1: BlockPt,
  b0: BlockPt,
  b1: BlockPt
): number | null {
  const dax = a1[0] - a0[0];
  const day = a1[1] - a0[1];
  const dbx = b1[0] - b0[0];
  const dby = b1[1] - b0[1];
  const denom = dax * dby - day * dbx;
  if (Math.abs(denom) < 1e-8) return null;
  const dx = b0[0] - a0[0];
  const dy = b0[1] - a0[1];
  const tA = (dx * dby - dy * dbx) / denom;
  const tB = (dx * day - dy * dax) / denom;
  if (tA >= -1e-4 && tA <= 1 + 1e-4 && tB >= -1e-4 && tB <= 1 + 1e-4) {
    return Math.max(0, Math.min(1, tA));
  }
  return null;
}

function clipSegmentToPolygon2D(
  p0: BlockPt,
  p1: BlockPt,
  poly: readonly BlockPt[]
): readonly (readonly [BlockPt, BlockPt])[] {
  const ts: number[] = [0, 1];
  for (let i = 0; i < poly.length; i += 1) {
    const e0 = poly[i];
    const e1 = poly[(i + 1) % poly.length];
    const t = segmentIntersectParam(p0, p1, e0, e1);
    if (t !== null) ts.push(t);
  }
  ts.sort((a, b) => a - b);

  const uniq: number[] = [];
  for (const t of ts) {
    if (uniq.length === 0 || t - uniq[uniq.length - 1] > 1e-4) {
      uniq.push(t);
    }
  }

  const out: (readonly [BlockPt, BlockPt])[] = [];
  for (let i = 0; i < uniq.length - 1; i += 1) {
    const t0 = uniq[i];
    const t1 = uniq[i + 1];
    if (t1 - t0 < 1e-3) continue;
    const midT = 0.5 * (t0 + t1);
    const midPt: BlockPt = [
      p0[0] + (p1[0] - p0[0]) * midT,
      p0[1] + (p1[1] - p0[1]) * midT,
    ];
    if (pointInPoly2D(midPt, poly)) {
      out.push([
        [p0[0] + (p1[0] - p0[0]) * t0, p0[1] + (p1[1] - p0[1]) * t0],
        [p0[0] + (p1[0] - p0[0]) * t1, p0[1] + (p1[1] - p0[1]) * t1],
      ]);
    }
  }
  return out;
}

function gridCoordsToBlk(c0: number, c1: number, mode: 'xz' | 'us'): BlockPt {
  if (mode === 'xz') return [c0, c1];
  return [(c0 + c1) * Math.SQRT1_2, (c1 - c0) * Math.SQRT1_2];
}

function blkToGridCoords(bx: number, bz: number, mode: 'xz' | 'us'): readonly [number, number] {
  if (mode === 'xz') return [bx, bz];
  return [(bx - bz) * Math.SQRT1_2, (bx + bz) * Math.SQRT1_2];
}

function buildDistrictRoadSegmentsUv(
  spec: DistrictRoadGridSpec
): readonly (readonly [BlockPt, BlockPt])[] {
  const segsUv: (readonly [BlockPt, BlockPt])[] = [];

  // 1. Perimeter closed loop
  const pUv = spec.poly.map(([bx, bz]) => projectCityBlockToUv(bx, bz, 0.148));
  for (let i = 0; i < pUv.length; i += 1) {
    segsUv.push([pUv[i], pUv[(i + 1) % pUv.length]]);
  }

  // Compute grid-space bounding box of district polygon
  let minC0 = Infinity;
  let maxC0 = -Infinity;
  let minC1 = Infinity;
  let maxC1 = -Infinity;
  for (const [bx, bz] of spec.poly) {
    const [c0, c1] = blkToGridCoords(bx, bz, spec.gridMode);
    if (c0 < minC0) minC0 = c0;
    if (c0 > maxC0) maxC0 = c0;
    if (c1 < minC1) minC1 = c1;
    if (c1 > maxC1) maxC1 = c1;
  }

  const ixMin = Math.floor((minC0 - spec.xPhase) / spec.avePeriod) - 1;
  const ixMax = Math.ceil((maxC0 - spec.xPhase) / spec.avePeriod) + 1;
  const izMin = Math.floor((minC1 - spec.zPhase) / spec.avePeriod) - 1;
  const izMax = Math.ceil((maxC1 - spec.zPhase) / spec.avePeriod) + 1;

  const pushClippedBlkSeg = (a: BlockPt, b: BlockPt) => {
    const clipped = clipSegmentToPolygon2D(a, b, spec.poly);
    for (const [s0, s1] of clipped) {
      segsUv.push([
        projectCityBlockToUv(s0[0], s0[1], 0.148),
        projectCityBlockToUv(s1[0], s1[1], 0.148),
      ]);
    }
  };

  // 2. Collector avenues (`c0 = xPhase + ix * period`, `c1 = zPhase + iz * period`)
  for (let ix = ixMin; ix <= ixMax; ix += 1) {
    const c0 = spec.xPhase + ix * spec.avePeriod;
    pushClippedBlkSeg(
      gridCoordsToBlk(c0, minC1 - 1, spec.gridMode),
      gridCoordsToBlk(c0, maxC1 + 1, spec.gridMode)
    );
  }
  for (let iz = izMin; iz <= izMax; iz += 1) {
    const c1 = spec.zPhase + iz * spec.avePeriod;
    pushClippedBlkSeg(
      gridCoordsToBlk(minC0 - 1, c1, spec.gridMode),
      gridCoordsToBlk(maxC0 + 1, c1, spec.gridMode)
    );
  }

  // 3. Deterministic midline local streets per `(ix, iz)` sector matching Python hash
  for (let ix = ixMin; ix <= ixMax; ix += 1) {
    for (let iz = izMin; iz <= izMax; iz += 1) {
      const hRaw = (ix * 73856093) ^ (iz * 19349663) ^ spec.seed;
      const h = ((hRaw % 20) + 20) % 20;
      const hasX = (h >= 7 && h <= 14) || h >= 18;
      const hasZ = h >= 15;
      const c0Start = spec.xPhase + ix * spec.avePeriod;
      const c0End = c0Start + spec.avePeriod;
      const c1Start = spec.zPhase + iz * spec.avePeriod;
      const c1End = c1Start + spec.avePeriod;
      if (hasX) {
        const c0Mid = 0.5 * (c0Start + c0End);
        pushClippedBlkSeg(
          gridCoordsToBlk(c0Mid, c1Start, spec.gridMode),
          gridCoordsToBlk(c0Mid, c1End, spec.gridMode)
        );
      }
      if (hasZ) {
        const c1Mid = 0.5 * (c1Start + c1End);
        pushClippedBlkSeg(
          gridCoordsToBlk(c0Start, c1Mid, spec.gridMode),
          gridCoordsToBlk(c0End, c1Mid, spec.gridMode)
        );
      }
    }
  }

  return segsUv;
}

function buildCorridorSegments(
  raw: RawRoadCorridor
): readonly (readonly [BlockPt, BlockPt])[] {
  const uvPts = raw.pts.map(([bx, bz]) => projectCityBlockToUv(bx, bz, 0.148));
  const segs: (readonly [BlockPt, BlockPt])[] = [];
  for (let i = 0; i < uvPts.length - 1; i += 1) {
    segs.push([uvPts[i], uvPts[i + 1]]);
  }
  if (raw.closed && uvPts.length >= 3) {
    segs.push([uvPts[uvPts.length - 1], uvPts[0]]);
  }
  return segs;
}

function distUv(a: BlockPt, b: BlockPt): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

function closestPointOnSegUv(
  p: BlockPt,
  a: BlockPt,
  b: BlockPt
): { readonly pt: BlockPt; readonly t: number; readonly dist: number } {
  const vx = b[0] - a[0];
  const vy = b[1] - a[1];
  const c2 = vx * vx + vy * vy;
  if (c2 < 1e-8) {
    return { pt: a, t: 0, dist: distUv(p, a) };
  }
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * vx + (p[1] - a[1]) * vy) / c2));
  const proj: BlockPt = [a[0] + vx * t, a[1] + vy * t];
  return { pt: proj, t, dist: distUv(p, proj) };
}

function segmentIntersectionT(
  a1: BlockPt,
  a2: BlockPt,
  b1: BlockPt,
  b2: BlockPt
): { readonly tA: number; readonly tB: number } | null {
  const dax = a2[0] - a1[0];
  const day = a2[1] - a1[1];
  const dbx = b2[0] - b1[0];
  const dby = b2[1] - b1[1];
  const denom = dax * dby - day * dbx;
  if (Math.abs(denom) < 1e-6) return null;
  const dx = b1[0] - a1[0];
  const dy = b1[1] - a1[1];
  const tA = (dx * dby - dy * dbx) / denom;
  const tB = (dx * day - dy * dax) / denom;
  if (tA >= -0.02 && tA <= 1.02 && tB >= -0.02 && tB <= 1.02) {
    return { tA: Math.max(0, Math.min(1, tA)), tB: Math.max(0, Math.min(1, tB)) };
  }
  return null;
}

interface RoadGraphEdge {
  readonly to: number;
  readonly weight: number;
}

interface BuiltRoadGraph {
  readonly nodes: readonly BlockPt[];
  readonly adj: readonly (readonly RoadGraphEdge[])[];
  readonly segments: readonly { readonly a: number; readonly b: number; readonly ferry: boolean }[];
}

const CITY_ROAD_GRAPH: BuiltRoadGraph = (() => {
  interface RawSeg {
    readonly p0: BlockPt;
    readonly p1: BlockPt;
    readonly ferry: boolean;
  }

  const rawSegs: RawSeg[] = [];
  for (const spec of DISTRICT_ROAD_GRIDS) {
    for (const [p0, p1] of buildDistrictRoadSegmentsUv(spec)) {
      rawSegs.push({ p0, p1, ferry: false });
    }
  }
  for (const c of EXTRA_ROAD_CORRIDORS) {
    const segs = buildCorridorSegments(c);
    for (const [p0, p1] of segs) {
      rawSegs.push({ p0, p1, ferry: c.kind === 'ferry' });
    }
  }

  const SNAP_EPS = 0.25;
  const splitTs: number[][] = rawSegs.map(() => [0, 1]);
  for (let i = 0; i < rawSegs.length; i += 1) {
    const sA = rawSegs[i];
    for (let j = i + 1; j < rawSegs.length; j += 1) {
      const sB = rawSegs[j];
      const hit = segmentIntersectionT(sA.p0, sA.p1, sB.p0, sB.p1);
      if (hit) {
        splitTs[i].push(hit.tA);
        splitTs[j].push(hit.tB);
      }
      for (const endPt of [sB.p0, sB.p1]) {
        const proj = closestPointOnSegUv(endPt, sA.p0, sA.p1);
        if (proj.dist < SNAP_EPS) splitTs[i].push(proj.t);
      }
      for (const endPt of [sA.p0, sA.p1]) {
        const proj = closestPointOnSegUv(endPt, sB.p0, sB.p1);
        if (proj.dist < SNAP_EPS) splitTs[j].push(proj.t);
      }
    }
  }

  const nodes: [number, number][] = [];
  const MERGE_EPS = 0.25;
  const getOrAddNode = (pt: BlockPt): number => {
    let bestIdx = -1;
    let bestD = MERGE_EPS;
    for (let i = 0; i < nodes.length; i += 1) {
      const d = distUv(nodes[i], pt);
      if (d < bestD) {
        bestD = d;
        bestIdx = i;
      }
    }
    if (bestIdx >= 0) return bestIdx;
    nodes.push([Number(pt[0].toFixed(2)), Number(pt[1].toFixed(2))]);
    return nodes.length - 1;
  };

  const adj: RoadGraphEdge[][] = [];
  const ensureAdj = (idx: number) => {
    while (adj.length <= idx) adj.push([]);
  };

  const segments: { readonly a: number; readonly b: number; readonly ferry: boolean }[] = [];
  const edgeKeys = new Set<string>();

  for (let i = 0; i < rawSegs.length; i += 1) {
    const s = rawSegs[i];
    const ts = Array.from(new Set(splitTs[i].map((t) => Number(t.toFixed(4))))).sort((a, b) => a - b);
    for (let k = 0; k < ts.length - 1; k += 1) {
      const t0 = ts[k];
      const t1 = ts[k + 1];
      if (t1 - t0 < 1e-4) continue;
      const pA: BlockPt = [
        s.p0[0] + (s.p1[0] - s.p0[0]) * t0,
        s.p0[1] + (s.p1[1] - s.p0[1]) * t0,
      ];
      const pB: BlockPt = [
        s.p0[0] + (s.p1[0] - s.p0[0]) * t1,
        s.p0[1] + (s.p1[1] - s.p0[1]) * t1,
      ];
      const na = getOrAddNode(pA);
      const nb = getOrAddNode(pB);
      if (na === nb) continue;
      ensureAdj(na);
      ensureAdj(nb);
      const key = na < nb ? `${na}_${nb}` : `${nb}_${na}`;
      if (edgeKeys.has(key)) continue;
      edgeKeys.add(key);
      const w = distUv(nodes[na], nodes[nb]) * (s.ferry ? 1.15 : 1);
      adj[na].push({ to: nb, weight: w });
      adj[nb].push({ to: na, weight: w });
      segments.push({ a: na, b: nb, ferry: s.ferry });
    }
  }

  return { nodes, adj, segments };
})();

function projectPointOntoRoadGraph(pt: BlockPt): {
  readonly snapped: BlockPt;
  readonly nodeA: number;
  readonly nodeB: number;
} {
  let bestDist = Infinity;
  let bestPt = pt;
  let bestA = 0;
  let bestB = 0;
  for (const seg of CITY_ROAD_GRAPH.segments) {
    const pA = CITY_ROAD_GRAPH.nodes[seg.a];
    const pB = CITY_ROAD_GRAPH.nodes[seg.b];
    const hit = closestPointOnSegUv(pt, pA, pB);
    if (hit.dist < bestDist) {
      bestDist = hit.dist;
      bestPt = hit.pt;
      bestA = seg.a;
      bestB = seg.b;
    }
  }
  return {
    snapped: [Number(bestPt[0].toFixed(2)), Number(bestPt[1].toFixed(2))],
    nodeA: bestA,
    nodeB: bestB,
  };
}

/**
 * Computes a street-faithful GPS polyline strictly along the procedural road/bridge centerlines
 * between two city venues (zero diagonal building cut-throughs).
 */
export function computeClippedCityRouteUv(
  fromId: string,
  toId: string,
  venuesMap: Readonly<Record<string, RouteVenueAnchor>>
): readonly BlockPt[] {
  if (fromId === toId) return [];
  const a = venuesMap[fromId];
  const b = venuesMap[toId];
  if (!a || !b) return [];

  const startLot: BlockPt = [a.u, a.v];
  const endLot: BlockPt = [b.u, b.v];
  const entryA = projectPointOntoRoadGraph(a.streetEntryUv ?? startLot);
  const entryB = projectPointOntoRoadGraph(b.streetEntryUv ?? endLot);

  const nCount = CITY_ROAD_GRAPH.nodes.length;
  const startTempIdx = nCount;
  const endTempIdx = nCount + 1;
  const totalNodes = nCount + 2;

  const extraAdj: RoadGraphEdge[][] = Array.from({ length: totalNodes }, (_, idx) =>
    idx < nCount ? [...CITY_ROAD_GRAPH.adj[idx]] : []
  );

  const linkTempNode = (tempIdx: number, pt: BlockPt, nA: number, nB: number) => {
    const dA = distUv(pt, CITY_ROAD_GRAPH.nodes[nA]);
    const dB = distUv(pt, CITY_ROAD_GRAPH.nodes[nB]);
    extraAdj[tempIdx].push({ to: nA, weight: dA }, { to: nB, weight: dB });
    extraAdj[nA].push({ to: tempIdx, weight: dA });
    extraAdj[nB].push({ to: tempIdx, weight: dB });
  };

  linkTempNode(startTempIdx, entryA.snapped, entryA.nodeA, entryA.nodeB);
  linkTempNode(endTempIdx, entryB.snapped, entryB.nodeA, entryB.nodeB);

  const sameEdge =
    (entryA.nodeA === entryB.nodeA && entryA.nodeB === entryB.nodeB) ||
    (entryA.nodeA === entryB.nodeB && entryA.nodeB === entryB.nodeA);
  if (sameEdge) {
    const dDirect = distUv(entryA.snapped, entryB.snapped);
    extraAdj[startTempIdx].push({ to: endTempIdx, weight: dDirect });
    extraAdj[endTempIdx].push({ to: startTempIdx, weight: dDirect });
  }

  // Dijkstra shortest street/bridge GPS route
  const dist = new Float64Array(totalNodes).fill(Infinity);
  const prev = new Int32Array(totalNodes).fill(-1);
  const visited = new Uint8Array(totalNodes);
  dist[startTempIdx] = 0;

  for (let step = 0; step < totalNodes; step += 1) {
    let u = -1;
    let best = Infinity;
    for (let i = 0; i < totalNodes; i += 1) {
      if (!visited[i] && dist[i] < best) {
        best = dist[i];
        u = i;
      }
    }
    if (u === -1 || u === endTempIdx) break;
    visited[u] = 1;
    for (const edge of extraAdj[u]) {
      const alt = dist[u] + edge.weight;
      if (alt < dist[edge.to]) {
        dist[edge.to] = alt;
        prev[edge.to] = u;
      }
    }
  }

  if (!Number.isFinite(dist[endTempIdx])) {
    return [entryA.snapped, entryB.snapped];
  }

  const nodeCoords = (idx: number): BlockPt => {
    if (idx === startTempIdx) return entryA.snapped;
    if (idx === endTempIdx) return entryB.snapped;
    return CITY_ROAD_GRAPH.nodes[idx];
  };

  const roadChain: BlockPt[] = [];
  let cur = endTempIdx;
  while (cur !== -1) {
    roadChain.push(nodeCoords(cur));
    cur = prev[cur];
  }
  roadChain.reverse();

  // Deduplicate near-coincident consecutive nodes while keeping strictly road-aligned vertices
  const cleaned: BlockPt[] = [];
  for (const pt of roadChain) {
    const last = cleaned[cleaned.length - 1];
    if (!last || distUv(last, pt) > 0.08) cleaned.push(pt);
  }
  return cleaned.length >= 2 ? cleaned : [entryA.snapped, entryB.snapped];
}

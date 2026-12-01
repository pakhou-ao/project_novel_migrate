import {
  BUILD_CUTAWAY_PREF_STORAGE_KEY,
  cellKey,
  DEFAULT_BUILD_CUTAWAY_PREF,
  deserializeBuildCutawayPreference,
  FLOOR_SWATCHES,
  loadBuildCutawayPreferenceFromStorage,
  resolveEffectiveGridBounds,
  resolveOpeningMeta,
  saveBuildCutawayPreferenceToStorage,
  serializeBuildCutawayPreference,
  WALL_SWATCHES,
  wallId,
  type BuildCutawayPreference,
  type BuildShadingSettings,
  type DetectedRoomRegion,
  type FloorMatId,
  type SimsBuildState,
  type WallMatId,
  type WallSegmentSpec,
} from './buildModeTypes.ts';

export {
  BUILD_CUTAWAY_PREF_STORAGE_KEY,
  DEFAULT_BUILD_CUTAWAY_PREF,
  deserializeBuildCutawayPreference,
  loadBuildCutawayPreferenceFromStorage,
  saveBuildCutawayPreferenceToStorage,
  serializeBuildCutawayPreference,
  type BuildCutawayPreference,
};

export interface ArchGeometryBuffers {
  /** Interleaved stride 13: pos(3), nrm(3), col(3), matParams(4: [kind, u, v, ao]) */
  visibleData: Float32Array;
  visibleVertCount: number;
  /** Interleaved shadow caster positions: pos(3) only for ultra-fast Shadow FBO draw */
  shadowData: Float32Array;
  shadowVertCount: number;
  /** Architectural wall boundary & structure lines: pos(3) */
  wallLineData: Float32Array;
  wallLineVertCount: number;
}

export const WALL_HALF_THICK = 0.09; // 0.18m total thickness
export const WALL_FULL_H = 3.1;
export const WALL_CUT_H = 0.42;
export const DOOR_TOP_Y = 2.35;

function hexToRgb01(hex: string): [number, number, number] {
  const c = hex.replace('#', '');
  const n = parseInt(c, 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

const WALL_COLOR_MAP: Record<WallMatId, { rgb: [number, number, number]; kind: number }> = (() => {
  const out = {} as Record<WallMatId, { rgb: [number, number, number]; kind: number }>;
  for (const sw of WALL_SWATCHES) {
    out[sw.id] = {
      rgb: hexToRgb01(sw.hex),
      kind: sw.id === 'hinoki_wainscot' ? 7 : 6,
    };
  }
  return out;
})();

const FLOOR_COLOR_MAP: Record<FloorMatId, { rgb: [number, number, number]; kind: number }> = {
  natural_oak: { rgb: hexToRgb01(FLOOR_SWATCHES[0].hex), kind: 1 },
  warm_hinoki: { rgb: hexToRgb01(FLOOR_SWATCHES[1].hex), kind: 2 },
  sento_slate: { rgb: hexToRgb01(FLOOR_SWATCHES[2].hex), kind: 3 },
  cream_terrazzo: { rgb: hexToRgb01(FLOOR_SWATCHES[3].hex), kind: 4 },
  coastal_tatami: { rgb: hexToRgb01(FLOOR_SWATCHES[4].hex), kind: 5 },
  walnut_parquet: { rgb: hexToRgb01(FLOOR_SWATCHES[5].hex), kind: 1 },
  travertine_warm: { rgb: hexToRgb01(FLOOR_SWATCHES[6].hex), kind: 3 },
  ash_herringbone: { rgb: hexToRgb01(FLOOR_SWATCHES[7].hex), kind: 2 },
};

const EXT_WALL_RGB: [number, number, number] = [0.875, 0.858, 0.824];
const TRIM_WOOD_RGB: [number, number, number] = [0.64, 0.52, 0.39];
const CAP_CUT_RGB: [number, number, number] = [0.76, 0.68, 0.56];
const CAP_FULL_RGB: [number, number, number] = [0.85, 0.83, 0.79];
const PLINTH_SLAB_RGB: [number, number, number] = [0.72, 0.74, 0.75];
const GROUND_LOT_RGB: [number, number, number] = [0.835, 0.865, 0.855];

class MeshWriter {
  private vis: number[] = [];
  private shd: number[] = [];
  private wLines: number[] = [];

  pushWallLine(
    ax: number, ay: number, az: number,
    bx: number, by: number, bz: number
  ): void {
    this.wLines.push(ax, ay, az, bx, by, bz);
  }

  pushVisTri(
    p0: [number, number, number],
    p1: [number, number, number],
    p2: [number, number, number],
    nrm: [number, number, number],
    col: [number, number, number],
    kind: number,
    u0: number,
    v0: number,
    u1: number,
    v1: number,
    u2: number,
    v2: number,
    ao0: number,
    ao1: number,
    ao2: number
  ): void {
    this.vis.push(
      p0[0], p0[1], p0[2], nrm[0], nrm[1], nrm[2], col[0], col[1], col[2], kind, u0, v0, ao0,
      p1[0], p1[1], p1[2], nrm[0], nrm[1], nrm[2], col[0], col[1], col[2], kind, u1, v1, ao1,
      p2[0], p2[1], p2[2], nrm[0], nrm[1], nrm[2], col[0], col[1], col[2], kind, u2, v2, ao2
    );
  }

  pushVisQuad(
    p0: [number, number, number],
    p1: [number, number, number],
    p2: [number, number, number],
    p3: [number, number, number],
    nrm: [number, number, number],
    col: [number, number, number],
    kind: number,
    u0: number,
    v0: number,
    u1: number,
    v1: number,
    ao = 1.0
  ): void {
    this.pushVisTri(p0, p1, p2, nrm, col, kind, u0, v0, u1, v0, u1, v1, ao, ao, ao);
    this.pushVisTri(p0, p2, p3, nrm, col, kind, u0, v0, u1, v1, u0, v1, ao, ao, ao);
  }

  pushShadowBox(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): void {
    const p = (x: number, y: number, z: number): [number, number, number] => [x, y, z];
    const quad = (a: [number, number, number], b: [number, number, number], c: [number, number, number], d: [number, number, number]) => {
      this.shd.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
      this.shd.push(a[0], a[1], a[2], c[0], c[1], c[2], d[0], d[1], d[2]);
    };
    quad(p(x0, y0, z0), p(x0, y0, z1), p(x0, y1, z1), p(x0, y1, z0)); // -X
    quad(p(x1, y0, z0), p(x1, y1, z0), p(x1, y1, z1), p(x1, y0, z1)); // +X
    quad(p(x0, y1, z0), p(x0, y1, z1), p(x1, y1, z1), p(x1, y1, z0)); // +Y
    quad(p(x0, y0, z0), p(x1, y0, z0), p(x1, y0, z1), p(x0, y0, z1)); // -Y
    quad(p(x0, y0, z0), p(x0, y1, z0), p(x1, y1, z0), p(x1, y0, z0)); // -Z
    quad(p(x0, y0, z1), p(x1, y0, z1), p(x1, y1, z1), p(x0, y1, z1)); // +Z
  }

  /** Push styled architectural box with distinct material colors per +/- X, +/- Z, and +Y cap faces. */
  pushStyledBox(
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    faces: {
      negX: { col: [number, number, number]; kind: number; ao?: number };
      posX: { col: [number, number, number]; kind: number; ao?: number };
      negZ: { col: [number, number, number]; kind: number; ao?: number };
      posZ: { col: [number, number, number]; kind: number; ao?: number };
      topY: { col: [number, number, number]; kind: number; ao?: number };
      botY?: { col: [number, number, number]; kind: number; ao?: number };
    },
    emitShadow: boolean,
    skipBot = true
  ): void {
    // -X face (`u = z`, `v = y`)
    this.pushVisQuad(
      [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0],
      [-1, 0, 0], faces.negX.col, faces.negX.kind, z0, y0, z1, y1, faces.negX.ao ?? 1.0
    );
    // +X face (`u = z`, `v = y`)
    this.pushVisQuad(
      [x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0],
      [1, 0, 0], faces.posX.col, faces.posX.kind, z0, y0, z1, y1, faces.posX.ao ?? 1.0
    );
    // -Z face (`u = x`, `v = y`)
    this.pushVisQuad(
      [x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0],
      [0, 0, -1], faces.negZ.col, faces.negZ.kind, x0, y0, x1, y1, faces.negZ.ao ?? 1.0
    );
    // +Z face (`u = x`, `v = y`)
    this.pushVisQuad(
      [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1],
      [0, 0, 1], faces.posZ.col, faces.posZ.kind, x0, y0, x1, y1, faces.posZ.ao ?? 1.0
    );
    // +Y cap
    this.pushVisQuad(
      [x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0],
      [0, 1, 0], faces.topY.col, faces.topY.kind, x0, z0, x1, z1, faces.topY.ao ?? 1.0
    );
    if (!skipBot && faces.botY) {
      this.pushVisQuad(
        [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1],
        [0, -1, 0], faces.botY.col, faces.botY.kind, x0, z0, x1, z1, faces.botY.ao ?? 0.9
      );
    }
    if (emitShadow) {
      this.pushShadowBox(x0, y0, z0, x1, y1, z1);
    }
  }

  finish(): ArchGeometryBuffers {
    return {
      visibleData: new Float32Array(this.vis),
      visibleVertCount: this.vis.length / 13,
      shadowData: new Float32Array(this.shd),
      shadowVertCount: this.shd.length / 3,
      wallLineData: new Float32Array(this.wLines),
      wallLineVertCount: this.wLines.length / 3,
    };
  }
}

/**
 * Resolves display height (`WALL_CUT_H = 0.42m` vs `WALL_FULL_H = 3.1m`) for a wall segment (`[原 #12]`).
 *
 * Hard-Lock Invariant:
 * - If the segment itself has `w.cutawayLocked === true`, it ALWAYS stays at `WALL_CUT_H` (`0.42m`).
 * - When `interiorCutaway === true` or `cutawayLocked === true`, cutaway-eligible walls
 *   (interior partition walls `hasNeg && hasPos` and front camera-facing walls `hasNeg && !hasPos`)
 *   are hard-locked to `WALL_CUT_H` (`0.42m`) and NEVER snap back to `WALL_FULL_H` (`3.1m`)
 *   even if `cutMode` switches to `'up'` (Full Wall mode) or the player switches build tools.
 */
export function resolveWallDisplayHeight(
  w: WallSegmentSpec,
  state: SimsBuildState,
  cutMode: BuildShadingSettings['wallCutaway'],
  interiorCutaway: boolean,
  cutawayLocked = false
): number {
  if (w.cutawayLocked) return WALL_CUT_H;
  if (cutMode === 'down') return WALL_CUT_H;

  const isLockedCutaway = interiorCutaway || cutawayLocked;
  const hasNeg =
    w.axis === 'x'
      ? state.floorCells.has(cellKey(w.c - 1, w.s))
      : state.floorCells.has(cellKey(w.s, w.c - 1));
  const hasPos =
    w.axis === 'x'
      ? state.floorCells.has(cellKey(w.c, w.s))
      : state.floorCells.has(cellKey(w.s, w.c));

  // Cutaway-locked interior partitions and front camera-facing walls never rebound on `cutMode === 'up'`
  if (isLockedCutaway && hasNeg) {
    return WALL_CUT_H;
  }

  if (cutMode === 'up') return WALL_FULL_H;

  // Auto cutaway (`cam = [+46, +44, +46]` looking `-X/-Z`):
  if (hasNeg && hasPos) return isLockedCutaway ? WALL_CUT_H : WALL_FULL_H;
  if (hasPos && !hasNeg) return WALL_FULL_H; // back-left (-X) / back-right (-Z) backdrop wall
  if (hasNeg && !hasPos) return WALL_CUT_H; // front-right / front-left camera-facing wall
  return WALL_FULL_H;
}

function getRoomFaceStyle(room: DetectedRoomRegion | undefined): { col: [number, number, number]; kind: number } {
  if (!room) return { col: EXT_WALL_RGB, kind: 6 };
  const entry = WALL_COLOR_MAP[room.wallMatId];
  return { col: entry.rgb, kind: entry.kind };
}

export function buildArchitectureGeometry(
  state: SimsBuildState,
  cellToRoom: Map<string, DetectedRoomRegion>,
  settings: BuildShadingSettings
): ArchGeometryBuffers {
  const writer = new MeshWriter();
  const cutawayLocked = Boolean(settings.cutawayLocked);

  // 1. Courtyard lot ground backdrop (`y = -0.18m`, extending 2.0m outside the active S/M/L build lot)
  const bounds = resolveEffectiveGridBounds(state);
  const gx0 = bounds.minX - 2.0;
  const gx1 = bounds.maxX + 2.0;
  const gz0 = bounds.minZ - 2.0;
  const gz1 = bounds.maxZ + 2.0;
  writer.pushVisQuad(
    [gx0, -0.18, gz0],
    [gx0, -0.18, gz1],
    [gx1, -0.18, gz1],
    [gx1, -0.18, gz0],
    [0, 1, 0],
    GROUND_LOT_RGB,
    0,
    gx0,
    gz0,
    gx1,
    gz1,
    1.0
  );

  // 2. Floor slabs per room cell (`y = 0.0` top surface + `-0.18..0.0` perimeter plinths)
  for (const ck of state.floorCells) {
    const [gx, gz] = ck.split(',').map(Number);
    const room = cellToRoom.get(ck);
    const fStyle = FLOOR_COLOR_MAP[room?.floorMatId ?? 'natural_oak'];

    // Subtle wall-contact AO weighting (`0.84` on edges adjacent to walls, `1.0` interior)
    const wNX = state.walls[wallId('x', gx, gz)] ? 0.84 : 1.0;
    const wPX = state.walls[wallId('x', gx + 1, gz)] ? 0.84 : 1.0;
    const wNZ = state.walls[wallId('z', gz, gx)] ? 0.84 : 1.0;
    const wPZ = state.walls[wallId('z', gz + 1, gx)] ? 0.84 : 1.0;

    const ao00 = Math.min(wNX, wNZ);
    const ao01 = Math.min(wNX, wPZ);
    const ao11 = Math.min(wPX, wPZ);
    const ao10 = Math.min(wPX, wNZ);

    writer.pushVisTri(
      [gx, 0.0, gz], [gx, 0.0, gz + 1], [gx + 1, 0.0, gz + 1],
      [0, 1, 0], fStyle.rgb, fStyle.kind,
      gx, gz, gx, gz + 1, gx + 1, gz + 1, ao00, ao01, ao11
    );
    writer.pushVisTri(
      [gx, 0.0, gz], [gx + 1, 0.0, gz + 1], [gx + 1, 0.0, gz],
      [0, 1, 0], fStyle.rgb, fStyle.kind,
      gx, gz, gx + 1, gz + 1, gx + 1, gz, ao00, ao11, ao10
    );

    // Outer slab skirt edges (`-0.18..0.0`) where neighbor cell has no floor
    if (!state.floorCells.has(cellKey(gx + 1, gz))) {
      writer.pushVisQuad(
        [gx + 1, -0.18, gz], [gx + 1, 0.0, gz], [gx + 1, 0.0, gz + 1], [gx + 1, -0.18, gz + 1],
        [1, 0, 0], PLINTH_SLAB_RGB, 6, gz, -0.18, gz + 1, 0.0, 0.92
      );
    }
    if (!state.floorCells.has(cellKey(gx - 1, gz))) {
      writer.pushVisQuad(
        [gx, -0.18, gz], [gx, -0.18, gz + 1], [gx, 0.0, gz + 1], [gx, 0.0, gz],
        [-1, 0, 0], PLINTH_SLAB_RGB, 6, gz, -0.18, gz + 1, 0.0, 0.88
      );
    }
    if (!state.floorCells.has(cellKey(gx, gz + 1))) {
      writer.pushVisQuad(
        [gx, -0.18, gz + 1], [gx + 1, -0.18, gz + 1], [gx + 1, 0.0, gz + 1], [gx, 0.0, gz + 1],
        [0, 0, 1], PLINTH_SLAB_RGB, 6, gx, -0.18, gx + 1, 0.0, 0.92
      );
    }
    if (!state.floorCells.has(cellKey(gx, gz - 1))) {
      writer.pushVisQuad(
        [gx, -0.18, gz], [gx, 0.0, gz], [gx + 1, 0.0, gz], [gx + 1, -0.18, gz],
        [0, 0, -1], PLINTH_SLAB_RGB, 6, gx, -0.18, gx + 1, 0.0, 0.88
      );
    }
  }

  // Track corner posts at grid vertices `(gx, gz)` to close 0.18m corner gaps seamlessly
  const cornerMaxVisH = new Map<string, number>();
  const cornerMaxShdH = new Map<string, number>();
  const cornerRoomStyle = new Map<string, { col: [number, number, number]; kind: number }>();

  const bumpCorner = (gx: number, gz: number, visH: number, shdH: number, style: { col: [number, number, number]; kind: number }) => {
    const k = cellKey(gx, gz);
    cornerMaxVisH.set(k, Math.max(cornerMaxVisH.get(k) ?? 0, visH));
    cornerMaxShdH.set(k, Math.max(cornerMaxShdH.get(k) ?? 0, shdH));
    if (!cornerRoomStyle.has(k)) cornerRoomStyle.set(k, style);
  };

  // 3. Walls, 2m Framed Doorways, and 2m Panoramic Windows
  const emitSegmentPass = (
    w: WallSegmentSpec,
    hVal: number,
    isShadowOnlyPass: boolean
  ) => {
    const negRoom = w.axis === 'x' ? cellToRoom.get(cellKey(w.c - 1, w.s)) : cellToRoom.get(cellKey(w.s, w.c - 1));
    const posRoom = w.axis === 'x' ? cellToRoom.get(cellKey(w.c, w.s)) : cellToRoom.get(cellKey(w.s, w.c));
    const negStyle = getRoomFaceStyle(negRoom);
    const posStyle = getRoomFaceStyle(posRoom);
    const capCol = hVal < 1.0 ? CAP_CUT_RGB : CAP_FULL_RGB;

    const pushWallPiece = (sStart: number, sEnd: number, y0: number, y1: number, overrideCol?: [number, number, number], overrideKind?: number) => {
      if (y1 <= y0 + 0.005 || sEnd <= sStart + 0.005) return;
      const thickPad = overrideCol ? 0.004 : 0.0;
      const x0 = w.axis === 'x' ? w.c - WALL_HALF_THICK - thickPad : sStart;
      const x1 = w.axis === 'x' ? w.c + WALL_HALF_THICK + thickPad : sEnd;
      const z0 = w.axis === 'x' ? sStart : w.c - WALL_HALF_THICK - thickPad;
      const z1 = w.axis === 'x' ? sEnd : w.c + WALL_HALF_THICK + thickPad;

      if (isShadowOnlyPass) {
        writer.pushShadowBox(x0, y0, z0, x1, y1, z1);
        return;
      }

      const nX = overrideCol ? { col: overrideCol, kind: overrideKind ?? 8 } : w.axis === 'x' ? negStyle : posStyle;
      const pX = overrideCol ? { col: overrideCol, kind: overrideKind ?? 8 } : w.axis === 'x' ? posStyle : posStyle;
      const nZ = overrideCol ? { col: overrideCol, kind: overrideKind ?? 8 } : w.axis === 'z' ? negStyle : posStyle;
      const pZ = overrideCol ? { col: overrideCol, kind: overrideKind ?? 8 } : w.axis === 'z' ? posStyle : negStyle;
      const top = overrideCol ? { col: overrideCol, kind: overrideKind ?? 8 } : { col: capCol, kind: 6 };

      writer.pushStyledBox(
        x0, y0, z0, x1, y1, z1,
        { negX: nX, posX: pX, negZ: nZ, posZ: pZ, topY: top },
        !settings.castCutawayFullShadow || hVal === WALL_FULL_H
      );
    };

    const opMeta = w.kind === 'solid' ? null : resolveOpeningMeta(w);
    if (w.kind === 'solid' || !opMeta) {
      pushWallPiece(w.s, w.s + 1.0, 0.0, hVal);
    } else if (w.kind === 'door') {
      if (hVal >= DOOR_TOP_Y + 0.1) {
        // Full height doorway header + timber door jambs (supports both 1m single and 2m double openings)
        pushWallPiece(w.s, w.s + 1.0, DOOR_TOP_Y, hVal);
        pushWallPiece(w.s, w.s + 1.0, DOOR_TOP_Y - 0.06, DOOR_TOP_Y, TRIM_WOOD_RGB, 8);
        if (opMeta.span === 1) {
          pushWallPiece(w.s, w.s + 0.07, 0.0, DOOR_TOP_Y, TRIM_WOOD_RGB, 8);
          pushWallPiece(w.s + 0.93, w.s + 1.0, 0.0, DOOR_TOP_Y, TRIM_WOOD_RGB, 8);
        } else if (w.openingPart === 0) {
          pushWallPiece(w.s, w.s + 0.07, 0.0, DOOR_TOP_Y, TRIM_WOOD_RGB, 8);
        } else {
          pushWallPiece(w.s + 0.93, w.s + 1.0, 0.0, DOOR_TOP_Y, TRIM_WOOD_RGB, 8);
        }
      } else {
        // Cutaway doorway: slim warm floor threshold strip
        pushWallPiece(w.s, w.s + 1.0, 0.0, 0.025, TRIM_WOOD_RGB, 8);
      }
    } else if (w.kind === 'window') {
      const sillY = opMeta.sillY;
      const topWinBoundY = opMeta.topY;
      if (hVal > sillY + 0.15) {
        pushWallPiece(w.s, w.s + 1.0, 0.0, sillY);
        pushWallPiece(w.s, w.s + 1.0, sillY, sillY + 0.055, TRIM_WOOD_RGB, 8);
        if (hVal > topWinBoundY + 0.05) {
          pushWallPiece(w.s, w.s + 1.0, topWinBoundY, hVal);
          pushWallPiece(w.s, w.s + 1.0, topWinBoundY - 0.055, topWinBoundY, TRIM_WOOD_RGB, 8);
        }
        const winHead = Math.min(hVal, topWinBoundY);
        if (opMeta.span === 1) {
          pushWallPiece(w.s, w.s + 0.065, sillY, winHead, TRIM_WOOD_RGB, 8);
          pushWallPiece(w.s + 0.935, w.s + 1.0, sillY, winHead, TRIM_WOOD_RGB, 8);
        } else if (w.openingPart === 0) {
          pushWallPiece(w.s, w.s + 0.065, sillY, winHead, TRIM_WOOD_RGB, 8);
          pushWallPiece(w.s + 0.975, w.s + 1.0, sillY, winHead, TRIM_WOOD_RGB, 8);
        } else {
          pushWallPiece(w.s, w.s + 0.025, sillY, winHead, TRIM_WOOD_RGB, 8);
          pushWallPiece(w.s + 0.935, w.s + 1.0, sillY, winHead, TRIM_WOOD_RGB, 8);
        }
      } else {
        pushWallPiece(w.s, w.s + 1.0, 0.0, hVal);
      }
    }
  };

  const segH = (axis: 'x' | 'z', c: number, s: number): number => {
    const seg = state.walls[wallId(axis, c, s)];
    if (!seg) return 0;
    const h = resolveWallDisplayHeight(seg, state, settings.wallCutaway, settings.interiorCutaway, cutawayLocked);
    return seg.kind === 'door' && h < 1.0 ? 0 : h;
  };
  const isCornerOrJunction = (gx: number, gz: number, refH: number): boolean => {
    const hNX = segH('z', gz, gx - 1);
    const hPX = segH('z', gz, gx);
    const hNZ = segH('x', gx, gz - 1);
    const hPZ = segH('x', gx, gz);
    const straightX = hNX === refH && hPX === refH && hNZ === 0 && hPZ === 0;
    const straightZ = hNZ === refH && hPZ === refH && hNX === 0 && hPX === 0;
    return !straightX && !straightZ;
  };

  for (const w of Object.values(state.walls)) {
    const visH = resolveWallDisplayHeight(w, state, settings.wallCutaway, settings.interiorCutaway, cutawayLocked);
    const shdH = settings.castCutawayFullShadow ? WALL_FULL_H : visH;

    emitSegmentPass(w, visH, false);
    if (settings.castCutawayFullShadow && shdH > visH + 0.05) {
      // Push full-height shadow occluder geometry cleanly when cutaway shadow toggle is ON
      emitSegmentPass(w, shdH, true);
    }

    // Architectural boundary & structure lines for this wall segment (trimmed cleanly at corners)
    if (visH > 0.05) {
      const pushSegLine = (cPos: number, yA: number, sA: number, cPosB: number, yB: number, sB: number) => {
        if (w.axis === 'x') {
          writer.pushWallLine(cPos, yA, sA, cPosB, yB, sB);
        } else {
          writer.pushWallLine(sA, yA, cPos, sB, yB, cPosB);
        }
      };
      const cornerStart =
        w.axis === 'x'
          ? isCornerOrJunction(w.c, w.s, visH)
          : isCornerOrJunction(w.s, w.c, visH);
      const cornerEnd =
        w.axis === 'x'
          ? isCornerOrJunction(w.c, w.s + 1, visH)
          : isCornerOrJunction(w.s + 1, w.c, visH);
      const sLine0 = w.s + (cornerStart ? WALL_HALF_THICK : 0);
      const sLine1 = w.s + 1.0 - (cornerEnd ? WALL_HALF_THICK : 0);

      const c0 = w.c - WALL_HALF_THICK - 0.006;
      const c1 = w.c + WALL_HALF_THICK + 0.006;
      const topY = visH + 0.005;
      const botY = 0.01;
      if (sLine1 > sLine0 + 0.01) {
        // Top cap outer & inner boundary lines
        pushSegLine(c0, topY, sLine0, c0, topY, sLine1);
        pushSegLine(c1, topY, sLine0, c1, topY, sLine1);
        // Floor-wall junction line (skip open doorway threshold)
        if (w.kind !== 'door' || visH < 1.0) {
          pushSegLine(c0, botY, sLine0, c0, botY, sLine1);
          pushSegLine(c1, botY, sLine0, c1, botY, sLine1);
        }
      }
      const opMetaLine = w.kind === 'solid' ? null : resolveOpeningMeta(w);
      if (w.kind === 'door' && opMetaLine && visH >= DOOR_TOP_Y + 0.1) {
        // Doorway header & inner jamb structure lines (4mm proud trim + 3mm line offset)
        const tc0 = w.c - WALL_HALF_THICK - 0.007;
        const tc1 = w.c + WALL_HALF_THICK + 0.007;
        pushSegLine(tc0, DOOR_TOP_Y - 0.003, w.s, tc0, DOOR_TOP_Y - 0.003, w.s + 1.0);
        pushSegLine(tc1, DOOR_TOP_Y - 0.003, w.s, tc1, DOOR_TOP_Y - 0.003, w.s + 1.0);
        if (opMetaLine.span === 1) {
          pushSegLine(tc0, botY, w.s + 0.07, tc0, DOOR_TOP_Y, w.s + 0.07);
          pushSegLine(tc1, botY, w.s + 0.07, tc1, DOOR_TOP_Y, w.s + 0.07);
          pushSegLine(tc0, botY, w.s + 0.93, tc0, DOOR_TOP_Y, w.s + 0.93);
          pushSegLine(tc1, botY, w.s + 0.93, tc1, DOOR_TOP_Y, w.s + 0.93);
        } else {
          const jambS = w.openingPart === 0 ? w.s + 0.07 : w.s + 0.93;
          pushSegLine(tc0, botY, jambS, tc0, DOOR_TOP_Y, jambS);
          pushSegLine(tc1, botY, jambS, tc1, DOOR_TOP_Y, jambS);
        }
      } else if (w.kind === 'window' && opMetaLine && visH > opMetaLine.sillY + 0.15) {
        // Window sill, lintel & mullion structure lines
        const sillY = opMetaLine.sillY;
        const topBoundY = opMetaLine.topY;
        const tc0 = w.c - WALL_HALF_THICK - 0.007;
        const tc1 = w.c + WALL_HALF_THICK + 0.007;
        pushSegLine(tc0, sillY + 0.003, w.s, tc0, sillY + 0.003, w.s + 1.0);
        pushSegLine(tc1, sillY + 0.003, w.s, tc1, sillY + 0.003, w.s + 1.0);
        const topWinY = Math.min(visH, topBoundY);
        if (visH > topBoundY + 0.05) {
          pushSegLine(tc0, topBoundY - 0.003, w.s, tc0, topBoundY - 0.003, w.s + 1.0);
          pushSegLine(tc1, topBoundY - 0.003, w.s, tc1, topBoundY - 0.003, w.s + 1.0);
        }
        if (opMetaLine.span === 1) {
          pushSegLine(tc0, sillY, w.s + 0.065, tc0, topWinY, w.s + 0.065);
          pushSegLine(tc1, sillY, w.s + 0.065, tc1, topWinY, w.s + 0.065);
          pushSegLine(tc0, sillY, w.s + 0.935, tc0, topWinY, w.s + 0.935);
          pushSegLine(tc1, sillY, w.s + 0.935, tc1, topWinY, w.s + 0.935);
        } else {
          const jambS = w.openingPart === 0 ? w.s + 0.065 : w.s + 0.935;
          const mulS = w.openingPart === 0 ? w.s + 0.975 : w.s + 0.025;
          pushSegLine(tc0, sillY, jambS, tc0, topWinY, jambS);
          pushSegLine(tc1, sillY, jambS, tc1, topWinY, jambS);
          pushSegLine(tc0, sillY, mulS, tc0, topWinY, mulS);
          pushSegLine(tc1, sillY, mulS, tc1, topWinY, mulS);
        }
      }
    }

    const negRoom = w.axis === 'x' ? cellToRoom.get(cellKey(w.c - 1, w.s)) : cellToRoom.get(cellKey(w.s, w.c - 1));
    const posRoom = w.axis === 'x' ? cellToRoom.get(cellKey(w.c, w.s)) : cellToRoom.get(cellKey(w.s, w.c));
    const cornerSt = getRoomFaceStyle(posRoom ?? negRoom);
    const endH = w.kind === 'door' && visH < 1.0 ? 0.0 : visH;
    const endShdH = w.kind === 'door' && shdH < 1.0 ? 0.0 : shdH;
    if (w.axis === 'x') {
      bumpCorner(w.c, w.s, endH, endShdH, cornerSt);
      bumpCorner(w.c, w.s + 1, endH, endShdH, cornerSt);
    } else {
      bumpCorner(w.s, w.c, endH, endShdH, cornerSt);
      bumpCorner(w.s + 1, w.c, endH, endShdH, cornerSt);
    }
  }

  // 4. Watertight Corner Posts (`0.18m x 0.18m`) where wall segments meet
  for (const [ck, cH] of cornerMaxVisH.entries()) {
    if (cH <= 0.05) continue;
    const [gx, gz] = ck.split(',').map(Number);
    const st = cornerRoomStyle.get(ck) ?? { col: EXT_WALL_RGB, kind: 6 };
    const capCol = cH < 1.0 ? CAP_CUT_RGB : CAP_FULL_RGB;
    writer.pushStyledBox(
      gx - WALL_HALF_THICK,
      0.0,
      gz - WALL_HALF_THICK,
      gx + WALL_HALF_THICK,
      cH,
      gz + WALL_HALF_THICK,
      {
        negX: st,
        posX: st,
        negZ: st,
        posZ: st,
        topY: { col: capCol, kind: 6 },
      },
      !settings.castCutawayFullShadow || cH === WALL_FULL_H
    );

    // Emit vertical & cap corner structure lines ONLY on actual geometric corners/outer edges (zero cross-overlap)
    const hNX = segH('z', gz, gx - 1);
    const hPX = segH('z', gz, gx);
    const hNZ = segH('x', gx, gz - 1);
    const hPZ = segH('x', gx, gz);
    const straightX = hNX === cH && hPX === cH && hNZ === 0 && hPZ === 0;
    const straightZ = hNZ === cH && hPZ === cH && hNX === 0 && hPX === 0;
    if (!straightX && !straightZ) {
      const x0 = gx - WALL_HALF_THICK - 0.006;
      const x1 = gx + WALL_HALF_THICK + 0.006;
      const z0 = gz - WALL_HALF_THICK - 0.006;
      const z1 = gz + WALL_HALF_THICK + 0.006;
      const topY = cH + 0.005;
      if ((hNX >= cH) === (hNZ >= cH)) writer.pushWallLine(x0, 0.01, z0, x0, topY, z0);
      if ((hPX >= cH) === (hNZ >= cH)) writer.pushWallLine(x1, 0.01, z0, x1, topY, z0);
      if ((hPX >= cH) === (hPZ >= cH)) writer.pushWallLine(x1, 0.01, z1, x1, topY, z1);
      if ((hNX >= cH) === (hPZ >= cH)) writer.pushWallLine(x0, 0.01, z1, x0, topY, z1);
      if (hNZ < cH) writer.pushWallLine(x0, topY, z0, x1, topY, z0);
      if (hPZ < cH) writer.pushWallLine(x0, topY, z1, x1, topY, z1);
      if (hNX < cH) writer.pushWallLine(x0, topY, z0, x0, topY, z1);
      if (hPX < cH) writer.pushWallLine(x1, topY, z0, x1, topY, z1);
    }
    const shdH = cornerMaxShdH.get(ck) ?? cH;
    if (settings.castCutawayFullShadow && shdH > cH + 0.05) {
      writer.pushShadowBox(
        gx - WALL_HALF_THICK,
        0.0,
        gz - WALL_HALF_THICK,
        gx + WALL_HALF_THICK,
        shdH,
        gz + WALL_HALF_THICK
      );
    }
  }

  return writer.finish();
}

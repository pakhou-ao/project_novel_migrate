/**
 * Isometric Stage UV <-> World Meter XZ Conversion, Exact 3D Prop Box Obstacle Grid & Doorway-Chain A*.
 * Uses the #32B orthographic camera basis and exported 3D `VenueNavGraph` geometry so walking Chibis
 * detour around every sofa, table, and wall with zero wall-crossing or premature doorway triggers.
 */
import type {
  PlacedPropInstance,
  VenueDoorwaySpec,
  VenueNavGraph,
} from '../bakedVenueManifest.ts';

export type IsoCardinalHeading = 'front_right' | 'front_left' | 'back_left' | 'back_right';

export type WorldBoxXZ = readonly [number, number, number, number];

export interface DoorwayHop {
  readonly door: VenueDoorwaySpec;
  readonly fromZoneId: string;
  readonly toZoneId: string;
  readonly intoSign: 1 | -1;
}

export interface TaggedPropBox {
  readonly instanceId: string;
  readonly box: WorldBoxXZ;
  readonly center: readonly [number, number];
  readonly blocksWalk: boolean;
}

export interface RoomNavGrid {
  readonly minX: number;
  readonly minZ: number;
  readonly cellSize: number;
  readonly cols: number;
  readonly rows: number;
  readonly blocked: Uint8Array;
  readonly clearance: Float32Array;
  readonly venueNav: VenueNavGraph | null;
  readonly propBoxesXZ: readonly TaggedPropBox[];
}

const CAM_X = 46.0;
const CAM_Y = 44.0;
const CAM_Z = 46.0;

const FWD = [-0.59072316, -0.54962933, -0.59072316] as const;
const RIGHT = [0.70710677, 0.0, -0.70710677] as const;
const UP = [-0.38864663, 0.8354087, -0.38864663] as const;

const CHIBI_WALL_CLEAR_M = 0.32;
const CHIBI_BACKWALL_HEADROOM_M = 0.48;
const CHIBI_PROP_CLEAR_M = 0.22;
const CHIBI_POOL_CLEAR_M = 0.2;

/** Maps stage UV `(u, v)` onto exact floor world-meter `(wx, wz)` at known `floorY`. */
export function stageUvToFloorXZ(
  u: number,
  v: number,
  floorY: number,
  orthoHeightUnits: number,
  aspectRatio: number,
): [number, number] {
  const cx = (u - 0.5) * orthoHeightUnits * aspectRatio;
  const cy = (0.5 - v) * orthoHeightUnits;
  const t = (floorY - CAM_Y - cy * UP[1]) / FWD[1];
  const wx = CAM_X + cx * RIGHT[0] + cy * UP[0] + t * FWD[0];
  const wz = CAM_Z + cx * RIGHT[2] + cy * UP[2] + t * FWD[2];
  return [wx, wz];
}

/** Projects world-meter `(wx, floorY, wz)` back onto exact stage UV `(u, v)`. */
export function floorXZToStageUv(
  wx: number,
  wz: number,
  floorY: number,
  orthoHeightUnits: number,
  aspectRatio: number,
): [number, number] {
  const rx = wx - CAM_X;
  const ry = floorY - CAM_Y;
  const rz = wz - CAM_Z;
  const cx = rx * RIGHT[0] + ry * RIGHT[1] + rz * RIGHT[2];
  const cy = rx * UP[0] + ry * UP[1] + rz * UP[2];
  const u = cx / (orthoHeightUnits * aspectRatio) + 0.5;
  const v = 0.5 - cy / orthoHeightUnits;
  return [u, v];
}

/** Resolves world `(dx, dz)` motion vector into one of 4 isometric headings (`+X`, `-X`, `+Z`, `-Z`). */
export function resolveIsoCardinalHeading(
  dx: number,
  dz: number,
  fallback: IsoCardinalHeading = 'front_right',
): IsoCardinalHeading {
  const ax = Math.abs(dx);
  const az = Math.abs(dz);
  if (ax < 1e-4 && az < 1e-4) return fallback;
  if (ax >= az) {
    return dx >= 0 ? 'front_right' : 'back_left';
  }
  return dz >= 0 ? 'front_left' : 'back_right';
}

export function headingToMirrorFacing(heading: IsoCardinalHeading): 1 | -1 {
  return heading === 'front_right' || heading === 'back_right' ? 1 : -1;
}

export function distPointToBoxXZ(
  px: number,
  pz: number,
  x0: number,
  z0: number,
  x1: number,
  z1: number,
): number {
  const dx = px < x0 ? x0 - px : px > x1 ? px - x1 : 0;
  const dz = pz < z0 ? z0 - pz : pz > z1 ? pz - z1 : 0;
  return Math.hypot(dx, dz);
}

export function isPointInRoomRects(
  wx: number,
  wz: number,
  rects: ReadonlyArray<WorldBoxXZ>,
  insetMeters = 0,
): boolean {
  for (const [x0, z0, x1, z1] of rects) {
    if (
      wx >= x0 + insetMeters &&
      wx <= x1 - insetMeters &&
      wz >= z0 + insetMeters &&
      wz <= z1 - insetMeters
    ) {
      return true;
    }
  }
  return false;
}

export function findRoomZoneAtXZ(
  venueNav: VenueNavGraph | null | undefined,
  wx: number,
  wz: number,
  insetMeters = 0,
): string | null {
  if (!venueNav) return null;
  for (const [zoneId, room] of Object.entries(venueNav.rooms)) {
    if (isPointInRoomRects(wx, wz, room.rects, insetMeters)) {
      return zoneId;
    }
  }
  return null;
}

export function findRoomZoneAtUv(
  venueNav: VenueNavGraph | null | undefined,
  u: number,
  v: number,
  floorY: number,
  orthoHeightUnits: number,
  aspectRatio: number,
  insetMeters = 0,
): string | null {
  if (!venueNav) return null;
  const [wx, wz] = stageUvToFloorXZ(u, v, floorY, orthoHeightUnits, aspectRatio);
  return findRoomZoneAtXZ(venueNav, wx, wz, insetMeters);
}

function resolveDoorIntoSign(
  venueNav: VenueNavGraph,
  door: VenueDoorwaySpec,
  toZoneId: string,
): 1 | -1 {
  const toRoom = venueNav.rooms[toZoneId];
  if (!toRoom || toRoom.rects.length === 0) return 1;
  const probePlusX = door.axis === 'x' ? door.thresholdC + 0.65 : door.cx;
  const probePlusZ = door.axis === 'z' ? door.thresholdC + 0.65 : door.cz;
  const probeMinusX = door.axis === 'x' ? door.thresholdC - 0.65 : door.cx;
  const probeMinusZ = door.axis === 'z' ? door.thresholdC - 0.65 : door.cz;
  if (isPointInRoomRects(probePlusX, probePlusZ, toRoom.rects, -0.05)) return 1;
  if (isPointInRoomRects(probeMinusX, probeMinusZ, toRoom.rects, -0.05)) return -1;

  let sumC = 0;
  for (const r of toRoom.rects) {
    sumC += door.axis === 'z' ? 0.5 * (r[1] + r[3]) : 0.5 * (r[0] + r[2]);
  }
  return sumC / toRoom.rects.length >= door.thresholdC ? 1 : -1;
}

/** Finds shortest room-to-room doorway chain via BFS across `venueNav.doorways`. */
export function findDoorwayChain(
  venueNav: VenueNavGraph | null | undefined,
  startZoneId: string,
  targetZoneId: string,
): DoorwayHop[] {
  if (!venueNav || startZoneId === targetZoneId) return [];
  const adj = new Map<string, Array<{ nextZoneId: string; door: VenueDoorwaySpec }>>();
  for (const door of venueNav.doorways) {
    const a = adj.get(door.fromZoneId) ?? [];
    a.push({ nextZoneId: door.toZoneId, door });
    adj.set(door.fromZoneId, a);

    const b = adj.get(door.toZoneId) ?? [];
    b.push({ nextZoneId: door.fromZoneId, door });
    adj.set(door.toZoneId, b);
  }

  const visited = new Set<string>([startZoneId]);
  const parent = new Map<string, { prevZoneId: string; door: VenueDoorwaySpec }>();
  const queue: string[] = [startZoneId];
  let found = false;

  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (cur === targetZoneId) {
      found = true;
      break;
    }
    for (const edge of adj.get(cur) ?? []) {
      if (visited.has(edge.nextZoneId)) continue;
      visited.add(edge.nextZoneId);
      parent.set(edge.nextZoneId, { prevZoneId: cur, door: edge.door });
      queue.push(edge.nextZoneId);
    }
  }

  if (!found) return [];

  const hops: DoorwayHop[] = [];
  let trace = targetZoneId;
  while (trace !== startZoneId) {
    const step = parent.get(trace);
    if (!step) break;
    hops.push({
      door: step.door,
      fromZoneId: step.prevZoneId,
      toZoneId: trace,
      intoSign: resolveDoorIntoSign(venueNav, step.door, trace),
    });
    trace = step.prevZoneId;
  }
  hops.reverse();
  return hops;
}

/**
 * Returns `true` ONLY after the actor physically steps at least `insetPastDoorM` meters past
 * the doorway threshold inside the destination room and completely out of the source room.
 */
export function hasPassedDoorwayIntoRoom(
  wx: number,
  wz: number,
  venueNav: VenueNavGraph,
  sourceZoneId: string,
  targetZoneId: string,
  entryHop: DoorwayHop | null,
  insetPastDoorM = 0.38,
): boolean {
  const sourceRoom = venueNav.rooms[sourceZoneId];
  const targetRoom = venueNav.rooms[targetZoneId];
  if (!targetRoom) return false;

  if (sourceRoom && isPointInRoomRects(wx, wz, sourceRoom.rects, -0.02)) {
    return false;
  }
  if (!isPointInRoomRects(wx, wz, targetRoom.rects, insetPastDoorM)) {
    return false;
  }
  if (entryHop && entryHop.toZoneId === targetZoneId) {
    const coord = entryHop.door.axis === 'z' ? wz : wx;
    if ((coord - entryHop.door.thresholdC) * entryHop.intoSign < insetPastDoorM) {
      return false;
    }
  }
  return true;
}

/** Resolves a prop's live 3D XZ footprint box, accounting for interactive dragging offsets in Lab mode. */
export function resolveLivePropBoxXZ(
  prop: PlacedPropInstance,
  orthoHeightUnits: number,
  aspectRatio: number,
): WorldBoxXZ {
  if (prop.worldBoxXZ && prop.worldPosXZ) {
    const [curX, curZ] = stageUvToFloorXZ(
      prop.uv[0],
      prop.uv[1],
      prop.floorY,
      orthoHeightUnits,
      aspectRatio,
    );
    const dx = curX - prop.worldPosXZ[0];
    const dz = curZ - prop.worldPosXZ[1];
    if (Math.hypot(dx, dz) < 0.02) {
      return prop.worldBoxXZ;
    }
    return [
      prop.worldBoxXZ[0] + dx,
      prop.worldBoxXZ[1] + dz,
      prop.worldBoxXZ[2] + dx,
      prop.worldBoxXZ[3] + dz,
    ];
  }
  const [px, pz] = stageUvToFloorXZ(
    prop.uv[0],
    prop.uv[1],
    prop.floorY,
    orthoHeightUnits,
    aspectRatio,
  );
  const r = Math.max(0.42, prop.shadowRadiusM * 1.02);
  return [px - r, pz - r, px + r, pz + r];
}

function blockBoxWithMargin(
  blocked: Uint8Array,
  cols: number,
  rows: number,
  minX: number,
  minZ: number,
  cellSize: number,
  box: WorldBoxXZ,
  marginM: number,
): void {
  const [x0, z0, x1, z1] = box;
  const gx0 = Math.max(0, Math.floor((x0 - marginM - minX) / cellSize));
  const gx1 = Math.min(cols - 1, Math.floor((x1 + marginM - minX) / cellSize));
  const gz0 = Math.max(0, Math.floor((z0 - marginM - minZ) / cellSize));
  const gz1 = Math.min(rows - 1, Math.floor((z1 + marginM - minZ) / cellSize));
  for (let gz = gz0; gz <= gz1; gz += 1) {
    const cz = minZ + (gz + 0.5) * cellSize;
    for (let gx = gx0; gx <= gx1; gx += 1) {
      const cx = minX + (gx + 0.5) * cellSize;
      if (distPointToBoxXZ(cx, cz, x0, z0, x1, z1) <= marginM) {
        blocked[gz * cols + gx] = 1;
      }
    }
  }
}

/**
 * Builds the deterministic 3D world-meter collision grid + BFS clearance transform
 * covering every room, doorway, wall, sunken pool, and live furniture piece (including non-interactables).
 */
export function buildActiveRoomNavGrid(
  activeCenterUv: readonly [number, number],
  activeRadiusUv: readonly [number, number],
  venueProps: readonly PlacedPropInstance[],
  floorY: number,
  orthoHeightUnits: number,
  aspectRatio: number,
  extraObstacleUvs?: ReadonlyArray<readonly [number, number]>,
  venueNav?: VenueNavGraph | null,
): RoomNavGrid {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  if (venueNav) {
    for (const rm of Object.values(venueNav.rooms)) {
      for (const [x0, z0, x1, z1] of rm.rects) {
        if (x0 < minX) minX = x0;
        if (x1 > maxX) maxX = x1;
        if (z0 < minZ) minZ = z0;
        if (z1 > maxZ) maxZ = z1;
      }
    }
    if (Number.isFinite(minX)) {
      minX -= 0.6;
      maxX += 0.6;
      minZ -= 0.6;
      maxZ += 0.6;
    }
  }

  if (!Number.isFinite(minX)) {
    const corners = [
      stageUvToFloorXZ(activeCenterUv[0] - activeRadiusUv[0] * 0.85, activeCenterUv[1], floorY, orthoHeightUnits, aspectRatio),
      stageUvToFloorXZ(activeCenterUv[0] + activeRadiusUv[0] * 0.85, activeCenterUv[1], floorY, orthoHeightUnits, aspectRatio),
      stageUvToFloorXZ(activeCenterUv[0], activeCenterUv[1] - activeRadiusUv[1] * 0.82, floorY, orthoHeightUnits, aspectRatio),
      stageUvToFloorXZ(activeCenterUv[0], activeCenterUv[1] + activeRadiusUv[1] * 0.82, floorY, orthoHeightUnits, aspectRatio),
    ];
    minX = Math.min(...corners.map((c) => c[0])) + 0.35;
    maxX = Math.max(...corners.map((c) => c[0])) - 0.35;
    minZ = Math.min(...corners.map((c) => c[1])) + 0.35;
    maxZ = Math.max(...corners.map((c) => c[1])) - 0.35;
  }

  const relevantProps = venueNav ? venueProps : venueProps.filter((p) => p.isActiveRoom);
  const propBoxesXZ: TaggedPropBox[] = relevantProps.map((p) => {
    const box = resolveLivePropBoxXZ(p, orthoHeightUnits, aspectRatio);
    if (!venueNav) {
      minX = Math.min(minX, box[0] - 0.9);
      maxX = Math.max(maxX, box[2] + 0.9);
      minZ = Math.min(minZ, box[1] - 0.9);
      maxZ = Math.max(maxZ, box[3] + 0.9);
    }
    return {
      instanceId: p.instanceId,
      box,
      center: [0.5 * (box[0] + box[2]), 0.5 * (box[1] + box[3])] as const,
      blocksWalk: p.blocksWalk !== false,
    };
  });

  if (extraObstacleUvs && extraObstacleUvs.length > 0) {
    for (let i = 0; i < extraObstacleUvs.length; i += 1) {
      const uv = extraObstacleUvs[i];
      const [ex, ez] = stageUvToFloorXZ(uv[0], uv[1], floorY, orthoHeightUnits, aspectRatio);
      const nearKnown = propBoxesXZ.some(
        (pb) => distPointToBoxXZ(ex, ez, pb.box[0], pb.box[1], pb.box[2], pb.box[3]) <= 0.55,
      );
      if (!nearKnown) {
        const halfM = 0.42;
        const box: WorldBoxXZ = [ex - halfM, ez - halfM, ex + halfM, ez + halfM];
        if (!venueNav) {
          minX = Math.min(minX, box[0] - 0.8);
          maxX = Math.max(maxX, box[2] + 0.8);
          minZ = Math.min(minZ, box[1] - 0.8);
          maxZ = Math.max(maxZ, box[3] + 0.8);
        }
        propBoxesXZ.push({
          instanceId: `extra_${i}`,
          box,
          center: [ex, ez],
          blocksWalk: true,
        });
      }
    }
  }

  const cellSize = venueNav ? 0.2 : 0.26;
  const maxGrid = venueNav ? 180 : 64;
  const cols = Math.max(8, Math.min(maxGrid, Math.ceil((maxX - minX) / cellSize) + 1));
  const rows = Math.max(8, Math.min(maxGrid, Math.ceil((maxZ - minZ) / cellSize) + 1));
  const total = cols * rows;
  const blocked = new Uint8Array(total);

  if (venueNav) {
    // 1. Exterior blocked by default; carve walkable floor polygons + doorway bridges
    blocked.fill(1);
    const allRects: WorldBoxXZ[] = [];
    for (const rm of Object.values(venueNav.rooms)) {
      allRects.push(...rm.rects);
    }
    const allWalkBoxes = venueNav.doorways.map((d) => d.walkBox);

    for (let gz = 0; gz < rows; gz += 1) {
      const wz = minZ + (gz + 0.5) * cellSize;
      for (let gx = 0; gx < cols; gx += 1) {
        const wx = minX + (gx + 0.5) * cellSize;
        if (
          isPointInRoomRects(wx, wz, allRects, CHIBI_WALL_CLEAR_M) ||
          isPointInRoomRects(wx, wz, allWalkBoxes, 0)
        ) {
          blocked[gz * cols + gx] = 0;
        }
      }
    }

    // 2. Block every solid 3D wall span with Chibi shoulder clearance
    for (const wallBox of venueNav.wallBoxes) {
      blockBoxWithMargin(blocked, cols, rows, minX, minZ, cellSize, wallBox, CHIBI_WALL_CLEAR_M);
    }

    // 3. Re-carve exact centered doorway channels so wall-jamb inflation never pinches portals shut
    for (const door of venueNav.doorways) {
      const centerMargin = Math.min(0.24, Math.max(0.08, 0.14 * (door.d1 - door.d0)));
      const clearMin = door.d0 + centerMargin;
      const clearMax = door.d1 - centerMargin;
      const [wx0, wz0, wx1, wz1] = door.walkBox;
      const cx0 = door.axis === 'z' ? clearMin : wx0;
      const cx1 = door.axis === 'z' ? clearMax : wx1;
      const cz0 = door.axis === 'z' ? wz0 : clearMin;
      const cz1 = door.axis === 'z' ? wz1 : clearMax;
      const gx0 = Math.max(0, Math.floor((cx0 - minX) / cellSize));
      const gx1 = Math.min(cols - 1, Math.floor((cx1 - minX) / cellSize));
      const gz0 = Math.max(0, Math.floor((cz0 - minZ) / cellSize));
      const gz1 = Math.min(rows - 1, Math.floor((cz1 - minZ) / cellSize));
      for (let gz = gz0; gz <= gz1; gz += 1) {
        const wz = minZ + (gz + 0.5) * cellSize;
        for (let gx = gx0; gx <= gx1; gx += 1) {
          const wx = minX + (gx + 0.5) * cellSize;
          if (wx >= cx0 && wx <= cx1 && wz >= cz0 && wz <= cz1) {
            blocked[gz * cols + gx] = 0;
          }
        }
      }
    }

    // 4. Block sunken bath basins
    for (const pool of venueNav.sunkenPools) {
      blockBoxWithMargin(blocked, cols, rows, minX, minZ, cellSize, pool, CHIBI_POOL_CLEAR_M);
    }
  }

  // 5. Block EVERY non-rug furniture piece in the venue (interactable AND non-interactable sofas/tables/counters)
  for (const pb of propBoxesXZ) {
    if (!pb.blocksWalk) continue;
    blockBoxWithMargin(blocked, cols, rows, minX, minZ, cellSize, pb.box, CHIBI_PROP_CLEAR_M);
  }

  // 6. Multi-source BFS clearance distance transform (cells from nearest wall or prop obstacle)
  const clearance = new Float32Array(total);
  clearance.fill(99);
  const queue = new Int32Array(total);
  let qHead = 0;
  let qTail = 0;
  for (let gz = 0; gz < rows; gz += 1) {
    for (let gx = 0; gx < cols; gx += 1) {
      const idx = gz * cols + gx;
      if (blocked[idx] !== 0 || gx === 0 || gz === 0 || gx === cols - 1 || gz === rows - 1) {
        clearance[idx] = blocked[idx] !== 0 ? 0 : 1;
        if (blocked[idx] !== 0) {
          queue[qTail++] = idx;
        }
      }
    }
  }
  while (qHead < qTail) {
    const cur = queue[qHead++];
    const cx = cur % cols;
    const cz = Math.floor(cur / cols);
    const nextD = clearance[cur] + 1;
    if (cx + 1 < cols && clearance[cur + 1] > nextD) {
      clearance[cur + 1] = nextD;
      queue[qTail++] = cur + 1;
    }
    if (cx - 1 >= 0 && clearance[cur - 1] > nextD) {
      clearance[cur - 1] = nextD;
      queue[qTail++] = cur - 1;
    }
    if (cz + 1 < rows && clearance[cur + cols] > nextD) {
      clearance[cur + cols] = nextD;
      queue[qTail++] = cur + cols;
    }
    if (cz - 1 >= 0 && clearance[cur - cols] > nextD) {
      clearance[cur - cols] = nextD;
      queue[qTail++] = cur - cols;
    }
  }

  return {
    minX,
    minZ,
    cellSize,
    cols,
    rows,
    blocked,
    clearance,
    venueNav: venueNav ?? null,
    propBoxesXZ,
  };
}

function worldToGrid(grid: RoomNavGrid, wx: number, wz: number): [number, number] {
  const gx = Math.max(0, Math.min(grid.cols - 1, Math.floor((wx - grid.minX) / grid.cellSize)));
  const gz = Math.max(0, Math.min(grid.rows - 1, Math.floor((wz - grid.minZ) / grid.cellSize)));
  return [gx, gz];
}

function gridToWorld(grid: RoomNavGrid, gx: number, gz: number): [number, number] {
  return [grid.minX + (gx + 0.5) * grid.cellSize, grid.minZ + (gz + 0.5) * grid.cellSize];
}

function findNearestFreeCell(grid: RoomNavGrid, gx0: number, gz0: number): [number, number] {
  if (grid.blocked[gz0 * grid.cols + gx0] === 0) return [gx0, gz0];
  let best: [number, number] = [gx0, gz0];
  let bestScore = Infinity;
  for (let gz = 0; gz < grid.rows; gz += 1) {
    for (let gx = 0; gx < grid.cols; gx += 1) {
      const idx = gz * grid.cols + gx;
      if (grid.blocked[idx] !== 0) continue;
      const clr = grid.clearance[idx];
      const d = Math.hypot(gx - gx0, gz - gz0) - Math.min(clr, 2) * 0.15;
      if (d < bestScore) {
        bestScore = d;
        best = [gx, gz];
      }
    }
  }
  return best;
}

/** Projects any stage UV onto the nearest unblocked walkable floor point. */
export function findNearestWalkableUv(
  uv: readonly [number, number],
  grid: RoomNavGrid,
  floorY: number,
  orthoHeightUnits: number,
  aspectRatio: number,
): [number, number] {
  const [wx, wz] = stageUvToFloorXZ(uv[0], uv[1], floorY, orthoHeightUnits, aspectRatio);
  const [gx0, gz0] = worldToGrid(grid, wx, wz);
  if (grid.blocked[gz0 * grid.cols + gx0] === 0) {
    return [uv[0], uv[1]];
  }
  const [fgx, fgz] = findNearestFreeCell(grid, gx0, gz0);
  const [fwx, fwz] = gridToWorld(grid, fgx, fgz);
  return floorXZToStageUv(fwx, fwz, floorY, orthoHeightUnits, aspectRatio);
}

function isPointBlocked(grid: RoomNavGrid, wx: number, wz: number): boolean {
  const gx = Math.floor((wx - grid.minX) / grid.cellSize);
  const gz = Math.floor((wz - grid.minZ) / grid.cellSize);
  if (gx < 0 || gx >= grid.cols || gz < 0 || gz >= grid.rows) return true;
  return grid.blocked[gz * grid.cols + gx] !== 0;
}

function cellClearance(grid: RoomNavGrid, wx: number, wz: number): number {
  const gx = Math.floor((wx - grid.minX) / grid.cellSize);
  const gz = Math.floor((wz - grid.minZ) / grid.cellSize);
  if (gx < 0 || gx >= grid.cols || gz < 0 || gz >= grid.rows) return 0;
  const idx = gz * grid.cols + gx;
  if (grid.blocked[idx] !== 0) return 0;
  return grid.clearance[idx];
}

function hasLineOfSight(
  grid: RoomNavGrid,
  ax: number,
  az: number,
  bx: number,
  bz: number,
  minInteriorClearance = 0,
): boolean {
  const dx = bx - ax;
  const dz = bz - az;
  const dist = Math.hypot(dx, dz);
  if (dist < 1e-4) return !isPointBlocked(grid, bx, bz);
  const px = (-dz / dist) * 0.22;
  const pz = (dx / dist) * 0.22;
  const steps = Math.max(4, Math.ceil(dist / (grid.cellSize * 0.42)));
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const cx = ax + dx * t;
    const cz = az + dz * t;
    if (isPointBlocked(grid, cx, cz)) return false;
    if (i > 0 && i < steps) {
      if (isPointBlocked(grid, cx + px, cz + pz)) return false;
      if (isPointBlocked(grid, cx - px, cz - pz)) return false;
      if (minInteriorClearance > 0 && i > 1 && i < steps - 1) {
        if (cellClearance(grid, cx, cz) < minInteriorClearance) return false;
      }
    }
  }
  return true;
}

/** Minimal binary min-heap for sub-millisecond A* over 20k+ nav cells. */
class MinHeap {
  private readonly nodes: number[] = [];
  private readonly priorities: number[] = [];

  get size(): number {
    return this.nodes.length;
  }

  push(node: number, priority: number): void {
    const i = this.nodes.length;
    this.nodes.push(node);
    this.priorities.push(priority);
    this.bubbleUp(i);
  }

  pop(): number {
    const top = this.nodes[0];
    const lastNode = this.nodes.pop()!;
    const lastPrio = this.priorities.pop()!;
    if (this.nodes.length > 0) {
      this.nodes[0] = lastNode;
      this.priorities[0] = lastPrio;
      this.sinkDown(0);
    }
    return top;
  }

  private bubbleUp(idx: number): void {
    let i = idx;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.priorities[i] >= this.priorities[p]) break;
      [this.nodes[i], this.nodes[p]] = [this.nodes[p], this.nodes[i]];
      [this.priorities[i], this.priorities[p]] = [this.priorities[p], this.priorities[i]];
      i = p;
    }
  }

  private sinkDown(idx: number): void {
    let i = idx;
    const n = this.nodes.length;
    while (true) {
      const l = i * 2 + 1;
      const r = l + 1;
      let smallest = i;
      if (l < n && this.priorities[l] < this.priorities[smallest]) smallest = l;
      if (r < n && this.priorities[r] < this.priorities[smallest]) smallest = r;
      if (smallest === i) break;
      [this.nodes[i], this.nodes[smallest]] = [this.nodes[smallest], this.nodes[i]];
      [this.priorities[i], this.priorities[smallest]] = [this.priorities[smallest], this.priorities[i]];
      i = smallest;
    }
  }
}

const ASTAR_DIRS: ReadonlyArray<readonly [number, number, number]> = [
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1, 1],
  [0, -1, 1],
  [1, 1, Math.SQRT2],
  [1, -1, Math.SQRT2],
  [-1, 1, Math.SQRT2],
  [-1, -1, Math.SQRT2],
];

function runWorldSegmentAStar(
  grid: RoomNavGrid,
  sx: number,
  sz: number,
  rawTx: number,
  rawTz: number,
): [number, number][] {
  const [sgx, sgz] = findNearestFreeCell(grid, ...worldToGrid(grid, sx, sz));
  const [rawGxT, rawGzT] = worldToGrid(grid, rawTx, rawTz);
  const goalWasBlocked = grid.blocked[rawGzT * grid.cols + rawGxT] !== 0;
  const [tgx, tgz] = findNearestFreeCell(grid, rawGxT, rawGzT);
  const [tx, tz] = goalWasBlocked ? gridToWorld(grid, tgx, tgz) : [rawTx, rawTz];

  if (Math.hypot(tx - sx, tz - sz) < 0.12) return [];

  if (
    !isPointBlocked(grid, sx, sz) &&
    !isPointBlocked(grid, tx, tz) &&
    hasLineOfSight(grid, sx, sz, tx, tz, 1)
  ) {
    return [[tx, tz]];
  }

  const total = grid.cols * grid.rows;
  const gScore = new Float32Array(total).fill(Infinity);
  const cameFrom = new Int32Array(total).fill(-1);
  const closed = new Uint8Array(total);
  const heap = new MinHeap();

  const startIdx = sgz * grid.cols + sgx;
  const goalIdx = tgz * grid.cols + tgx;
  gScore[startIdx] = 0;
  heap.push(startIdx, Math.hypot(tgx - sgx, tgz - sgz));

  let reached = false;
  let bestVisitedIdx = startIdx;
  let bestVisitedDist = Math.hypot(tgx - sgx, tgz - sgz);

  while (heap.size > 0) {
    const cur = heap.pop();
    if (closed[cur]) continue;
    if (cur === goalIdx) {
      reached = true;
      break;
    }
    closed[cur] = 1;
    const cx = cur % grid.cols;
    const cz = Math.floor(cur / grid.cols);

    const distToGoal = Math.hypot(tgx - cx, tgz - cz);
    if (distToGoal < bestVisitedDist) {
      bestVisitedDist = distToGoal;
      bestVisitedIdx = cur;
    }

    for (const [dx, dz, cost] of ASTAR_DIRS) {
      const nx = cx + dx;
      const nz = cz + dz;
      if (nx < 0 || nx >= grid.cols || nz < 0 || nz >= grid.rows) continue;
      const nIdx = nz * grid.cols + nx;
      if (closed[nIdx] || grid.blocked[nIdx] !== 0) continue;
      if (dx !== 0 && dz !== 0) {
        if (
          grid.blocked[cz * grid.cols + nx] !== 0 ||
          grid.blocked[nz * grid.cols + cx] !== 0
        ) {
          continue;
        }
      }
      // Clearance-weighted penalty keeps routes centered down aisles and through open doorways
      const clr = grid.clearance[nIdx];
      const roadPenalty = clr <= 1 ? 3.2 : clr <= 2 ? 1.5 : clr <= 4 ? 0.55 : 0;
      const candG = gScore[cur] + cost * (1 + roadPenalty);
      if (candG < gScore[nIdx]) {
        gScore[nIdx] = candG;
        cameFrom[nIdx] = cur;
        heap.push(nIdx, candG + Math.hypot(tgx - nx, tgz - nz));
      }
    }
  }

  // If goal was in a disconnected pocket, stop safely at the closest reachable A* node — NEVER cut through walls!
  const endIdx = reached ? goalIdx : bestVisitedIdx;
  if (endIdx === startIdx) {
    return [];
  }

  const rawWorldPts: [number, number][] = [];
  let trace = endIdx;
  while (trace !== -1 && trace !== startIdx) {
    rawWorldPts.push(gridToWorld(grid, trace % grid.cols, Math.floor(trace / grid.cols)));
    trace = cameFrom[trace];
  }
  rawWorldPts.reverse();
  if (rawWorldPts.length === 0) return [];

  // Replace quantized final cell center with exact continuous sub-cell goal if reachable
  if (reached && !goalWasBlocked && !isPointBlocked(grid, tx, tz)) {
    rawWorldPts[rawWorldPts.length - 1] = [tx, tz];
  }

  const [startWx, startWz] = isPointBlocked(grid, sx, sz)
    ? gridToWorld(grid, sgx, sgz)
    : [sx, sz];

  const smoothed: [number, number][] = [];
  let anchor: [number, number] = [startWx, startWz];
  let idx = 0;
  while (idx < rawWorldPts.length) {
    let far = idx;
    for (let j = rawWorldPts.length - 1; j > idx; j -= 1) {
      if (hasLineOfSight(grid, anchor[0], anchor[1], rawWorldPts[j][0], rawWorldPts[j][1], 1)) {
        far = j;
        break;
      }
    }
    const chosen = rawWorldPts[far];
    smoothed.push(chosen);
    anchor = chosen;
    idx = far + 1;
  }

  return smoothed;
}

function snapWorldPointToFree(
  grid: RoomNavGrid,
  wx: number,
  wz: number,
): [number, number] {
  const [gx, gz] = worldToGrid(grid, wx, wz);
  if (grid.blocked[gz * grid.cols + gx] === 0) return [wx, wz];
  const [fx, fz] = findNearestFreeCell(grid, gx, gz);
  return gridToWorld(grid, fx, fz);
}

/** Computes a multi-room doorway-centered A* path converted to stage UV waypoints (never cuts walls). */
export function computeWalkPathUv(
  startUv: readonly [number, number],
  goalUv: readonly [number, number],
  grid: RoomNavGrid,
  floorY: number,
  orthoHeightUnits: number,
  aspectRatio: number,
): [number, number][] {
  const [sx, sz] = stageUvToFloorXZ(startUv[0], startUv[1], floorY, orthoHeightUnits, aspectRatio);
  const [tx, tz] = stageUvToFloorXZ(goalUv[0], goalUv[1], floorY, orthoHeightUnits, aspectRatio);

  if (Math.hypot(tx - sx, tz - sz) < 0.12) return [];

  const nav = grid.venueNav;
  const startZone = nav ? findRoomZoneAtXZ(nav, sx, sz, -0.35) : null;
  const goalZone = nav ? findRoomZoneAtXZ(nav, tx, tz, -0.35) : null;

  let worldWaypoints: [number, number][] = [];

  if (nav && startZone && goalZone && startZone !== goalZone) {
    const chain = findDoorwayChain(nav, startZone, goalZone);
    if (chain.length > 0) {
      let curPt: [number, number] = [sx, sz];
      for (const hop of chain) {
        const preRaw: [number, number] =
          hop.door.axis === 'z'
            ? [hop.door.cx, hop.door.thresholdC - 0.54 * hop.intoSign]
            : [hop.door.thresholdC - 0.54 * hop.intoSign, hop.door.cz];
        const postRaw: [number, number] =
          hop.door.axis === 'z'
            ? [hop.door.cx, hop.door.thresholdC + 0.58 * hop.intoSign]
            : [hop.door.thresholdC + 0.58 * hop.intoSign, hop.door.cz];
        const preDoor = snapWorldPointToFree(grid, preRaw[0], preRaw[1]);
        const postDoor = snapWorldPointToFree(grid, postRaw[0], postRaw[1]);

        const toDoorSeg = runWorldSegmentAStar(grid, curPt[0], curPt[1], preDoor[0], preDoor[1]);
        worldWaypoints.push(...toDoorSeg);

        const lastBeforeDoor =
          worldWaypoints.length > 0 ? worldWaypoints[worldWaypoints.length - 1] : curPt;
        if (hasLineOfSight(grid, lastBeforeDoor[0], lastBeforeDoor[1], postDoor[0], postDoor[1], 0)) {
          worldWaypoints.push(postDoor);
        } else {
          const crossSeg = runWorldSegmentAStar(
            grid,
            lastBeforeDoor[0],
            lastBeforeDoor[1],
            postDoor[0],
            postDoor[1],
          );
          worldWaypoints.push(...crossSeg);
        }
        curPt = worldWaypoints.length > 0 ? worldWaypoints[worldWaypoints.length - 1] : postDoor;
      }

      const finalSeg = runWorldSegmentAStar(grid, curPt[0], curPt[1], tx, tz);
      worldWaypoints.push(...finalSeg);
    } else {
      worldWaypoints = runWorldSegmentAStar(grid, sx, sz, tx, tz);
    }
  } else {
    worldWaypoints = runWorldSegmentAStar(grid, sx, sz, tx, tz);
  }

  // Deduplicate adjacent waypoints closer than 0.08m
  const deduped: [number, number][] = [];
  for (const pt of worldWaypoints) {
    const prev = deduped[deduped.length - 1];
    if (!prev || Math.hypot(pt[0] - prev[0], pt[1] - prev[1]) >= 0.08) {
      deduped.push(pt);
    }
  }

  return deduped.map(([wx, wz]) => floorXZToStageUv(wx, wz, floorY, orthoHeightUnits, aspectRatio));
}

/** Resolves a walkable destination inside `targetZoneId` ~1.7m past the doorway from `sourceZoneId`. */
export function resolveRoomEntryGoalUv(
  venueNav: VenueNavGraph | null | undefined,
  sourceZoneId: string,
  targetZoneId: string,
  fallbackCenterUv: readonly [number, number],
  grid: RoomNavGrid,
  floorY: number,
  orthoHeightUnits: number,
  aspectRatio: number,
): [number, number] {
  if (!venueNav) {
    return findNearestWalkableUv(fallbackCenterUv, grid, floorY, orthoHeightUnits, aspectRatio);
  }
  const chain = findDoorwayChain(venueNav, sourceZoneId, targetZoneId);
  const entryHop = chain.length > 0 ? chain[chain.length - 1] : null;
  if (!entryHop) {
    return findNearestWalkableUv(fallbackCenterUv, grid, floorY, orthoHeightUnits, aspectRatio);
  }

  const [fbX, fbZ] = stageUvToFloorXZ(
    fallbackCenterUv[0],
    fallbackCenterUv[1],
    floorY,
    orthoHeightUnits,
    aspectRatio,
  );
  const inX = entryHop.door.axis === 'x' ? entryHop.door.thresholdC + 1.65 * entryHop.intoSign : entryHop.door.cx;
  const inZ = entryHop.door.axis === 'z' ? entryHop.door.thresholdC + 1.65 * entryHop.intoSign : entryHop.door.cz;

  // Blend slightly toward room interior center so Chibi finishes well clear of the doorway leaf
  const goalX = inX * 0.72 + fbX * 0.28;
  const goalZ = inZ * 0.72 + fbZ * 0.28;
  const [gx, gz] = findNearestFreeCell(grid, ...worldToGrid(grid, goalX, goalZ));
  const [fx, fz] = gridToWorld(grid, gx, gz);
  return floorXZToStageUv(fx, fz, floorY, orthoHeightUnits, aspectRatio);
}

/**
 * Resolves a clean perimeter standing spot outside any clicked furniture 3D box (never inside sofas/tables/counters)
 * so the Chibi stops facing the object without overlapping its mesh.
 */
export function resolveStandAnchorForTarget(
  targetUv: readonly [number, number],
  fromUv: readonly [number, number],
  grid: RoomNavGrid,
  floorY: number,
  orthoHeightUnits: number,
  aspectRatio: number,
  standDistM = 1.08,
  explicitPropBox?: WorldBoxXZ | null,
): { walkGoalUv: [number, number]; lookAtUv: [number, number] } {
  const [tx, tz] = stageUvToFloorXZ(targetUv[0], targetUv[1], floorY, orthoHeightUnits, aspectRatio);
  const [fx, fz] = stageUvToFloorXZ(fromUv[0], fromUv[1], floorY, orthoHeightUnits, aspectRatio);

  let matchedBox: WorldBoxXZ | null = explicitPropBox ?? null;
  if (!matchedBox) {
    let bestD = 0.55;
    for (const pb of grid.propBoxesXZ) {
      if (!pb.blocksWalk) continue;
      const d = distPointToBoxXZ(tx, tz, pb.box[0], pb.box[1], pb.box[2], pb.box[3]);
      if (d <= bestD) {
        bestD = d;
        matchedBox = pb.box;
      }
    }
  }

  const candidates: Array<[number, number]> = [];
  if (matchedBox) {
    const [bx0, bz0, bx1, bz1] = matchedBox;
    const pad = Math.max(0.5, CHIBI_PROP_CLEAR_M + 0.22);
    const cornerPad = pad * 0.85;
    for (const frac of [0.22, 0.5, 0.78]) {
      const sx = bx0 + (bx1 - bx0) * frac;
      const sz = bz0 + (bz1 - bz0) * frac;
      candidates.push([sx, bz1 + pad]); // +Z front
      candidates.push([bx1 + pad, sz]); // +X front
      candidates.push([sx, bz0 - pad]); // -Z back
      candidates.push([bx0 - pad, sz]); // -X back
    }
    candidates.push([bx1 + cornerPad, bz1 + cornerPad]);
    candidates.push([bx0 - cornerPad, bz1 + cornerPad]);
    candidates.push([bx1 + cornerPad, bz0 - cornerPad]);
    candidates.push([bx0 - cornerPad, bz0 - cornerPad]);
  } else {
    const r = Math.max(0.85, standDistM);
    candidates.push(
      [tx + r, tz],
      [tx, tz + r],
      [tx + r * 0.72, tz + r * 0.72],
      [tx - r, tz],
      [tx, tz - r],
      [tx - r * 0.72, tz + r * 0.72],
      [tx + r * 0.72, tz - r * 0.72],
      [tx - r * 0.72, tz - r * 0.72],
    );
  }

  const lookTargetX = matchedBox ? 0.5 * (matchedBox[0] + matchedBox[2]) : tx;
  const lookTargetZ = matchedBox ? 0.5 * (matchedBox[1] + matchedBox[3]) : tz;
  const startZone = grid.venueNav ? findRoomZoneAtXZ(grid.venueNav, fx, fz, -0.35) : null;

  let bestPos: [number, number] | null = null;
  let bestScore = Infinity;

  for (const [cx, cz] of candidates) {
    const [gx, gz] = worldToGrid(grid, cx, cz);
    const idx = gz * grid.cols + gx;
    if (grid.blocked[idx] !== 0) continue;
    const hasFreeNeighbor =
      (gx + 1 < grid.cols && grid.blocked[gz * grid.cols + (gx + 1)] === 0) ||
      (gx - 1 >= 0 && grid.blocked[gz * grid.cols + (gx - 1)] === 0) ||
      (gz + 1 < grid.rows && grid.blocked[(gz + 1) * grid.cols + gx] === 0) ||
      (gz - 1 >= 0 && grid.blocked[(gz - 1) * grid.cols + gx] === 0);
    if (!hasFreeNeighbor) continue;

    const sameRoomBonus =
      startZone && grid.venueNav && findRoomZoneAtXZ(grid.venueNav, cx, cz, -0.25) === startZone
        ? -2.0
        : 0;
    let backWallHeadroomPenalty = 0;
    if (grid.venueNav) {
      const candZone = findRoomZoneAtXZ(grid.venueNav, cx, cz, 0);
      const zoneRects = candZone ? grid.venueNav.rooms[candZone]?.rects : undefined;
      if (zoneRects) {
        for (const r of zoneRects) {
          if (cx >= r[0] && cx <= r[2] && cz >= r[1] && cz <= r[3]) {
            if (cx - r[0] < CHIBI_BACKWALL_HEADROOM_M || cz - r[1] < CHIBI_BACKWALL_HEADROOM_M) {
              backWallHeadroomPenalty = 1.15;
            }
            break;
          }
        }
      }
    }
    const distFromActor = Math.hypot(cx - fx, cz - fz);
    // Prefer camera-front (+X / +Z facing lookTarget) & open aisle clearance
    const frontBias = (cx - lookTargetX) + (cz - lookTargetZ) > 0 ? -0.38 : 0.25;
    const clrBonus = -Math.min(grid.clearance[idx], 3) * 0.14;
    const score = distFromActor + frontBias + clrBonus + sameRoomBonus + backWallHeadroomPenalty;
    if (score < bestScore) {
      bestScore = score;
      bestPos = [cx, cz];
    }
  }

  if (!bestPos) {
    const [gx, gz] = findNearestFreeCell(grid, ...worldToGrid(grid, tx, tz));
    bestPos = gridToWorld(grid, gx, gz);
  }

  return {
    walkGoalUv: floorXZToStageUv(bestPos[0], bestPos[1], floorY, orthoHeightUnits, aspectRatio),
    lookAtUv: floorXZToStageUv(lookTargetX, lookTargetZ, floorY, orthoHeightUnits, aspectRatio),
  };
}

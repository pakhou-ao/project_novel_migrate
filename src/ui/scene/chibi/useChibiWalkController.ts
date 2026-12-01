import { useCallback, useEffect, useRef } from 'react';
import type {
  PlacedPropInstance,
  ResolvedZoneRenderBundle,
  SiblingBoxUv,
} from '../bakedVenueManifest';
import {
  BOSS_RIG_ATLAS_URLS,
  CHIBI_RIG_CANVAS_H,
  CHIBI_RIG_CANVAS_W,
  GUEST_RIG_ATLAS_URLS,
  PROTAG_BACK_POSE_OVERRIDES,
  PROTAG_EXPR_BLINK_URL,
  PROTAG_EXPR_NORMAL_URL,
  PROTAG_FRONT_POSE_OVERRIDES,
} from './chibiRigAssets';
import {
  buildLiveDoubleStepArmAtlas,
  loadExpressionSlicedPart,
  PROTAG_V2_BACK_SHEET_URL,
  PROTAG_V2_SHEET_URL,
} from './chibiAlphaPipeline';
import {
  clampWithDeadzone,
  computeActorSeed,
  getCachedPreparedChibiAtlas,
  prewarmChibiAtlas,
  renderSolvedSkeletonToCanvas,
  solveChibiSkeleton,
  type ChibiActionClip,
  type ChibiGaitStyle,
  type ChibiIdleVariant,
  type ChibiPoseOverrides,
  type KframeViewSide,
  type PreparedChibiAtlas,
} from './chibiSkeleton';
import {
  buildActiveRoomNavGrid,
  computeWalkPathUv,
  findDoorwayChain,
  findNearestWalkableUv,
  findRoomZoneAtUv,
  hasPassedDoorwayIntoRoom,
  headingToMirrorFacing,
  resolveIsoCardinalHeading,
  resolveLivePropBoxXZ,
  resolveRoomEntryGoalUv,
  resolveStandAnchorForTarget,
  stageUvToFloorXZ,
  type DoorwayHop,
  type IsoCardinalHeading,
  type RoomNavGrid,
} from './chibiWalkNav';

export type ChibiActorId = 'boss' | 'guest';
export type ChibiFpsMode = 60 | 24 | 12;

export interface LiveChibiActorRuntime {
  id: ChibiActorId;
  uv: [number, number];
  heading: IsoCardinalHeading;
  facing: 1 | -1;
  viewSide: 'front' | 'back';
  action: ChibiActionClip;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D | null;
  frameVersion: number;
  ready: boolean;
  shadowScale: number;
  waypointsUv: Array<[number, number]>;
  pendingLookAtUv: [number, number] | null;
  pendingArriveCb: (() => void) | null;
  pendingRoomSwitch: {
    sourceZoneId: string;
    targetZoneId: string;
    entryHop: DoorwayHop | null;
    targetBox: SiblingBoxUv | null;
    targetCenterUv: [number, number];
    startDistUv: number;
    onTrigger: () => void;
    triggered: boolean;
  } | null;
  speedMps: number;
  stridePhase: number;
  stopAnim: {
    active: boolean;
    elapsed: number;
    stopStride: number;
  } | null;
  idleTimeSec: number;
  idleVariant: ChibiIdleVariant;
  gaitStyle: ChibiGaitStyle;
  roamCooldownSec: number;
  seed: number;
  frontAtlasUrl: string;
  backAtlasUrl: string;
}

export type LiveChibiFrameState = Record<ChibiActorId, LiveChibiActorRuntime>;

export interface UseChibiWalkControllerOptions {
  bundle: Pick<
    ResolvedZoneRenderBundle,
    | 'zoneId'
    | 'venueId'
    | 'buildingScaleRatio'
    | 'placedProps'
    | 'orthoHeightUnits'
    | 'aspectRatio'
    | 'floorY'
    | 'activeCenterUv'
    | 'activeRadiusUv'
    | 'bossUv'
    | 'guestUv'
    | 'venueNav'
  > | null;
  activeProps: ReadonlyArray<PlacedPropInstance>;
  extraObstacleUvs?: ReadonlyArray<readonly [number, number]>;
  fpsMode?: ChibiFpsMode;
  enableGuestRoam?: boolean;
  pauseGuestRoam?: boolean;
  showGizmos?: boolean;
  disabled?: boolean;
  poseDummy?: ChibiPoseDummyConfig | null;
  onFrameTick?: (state: LiveChibiFrameState) => void;
}

export interface ChibiPoseDummyConfig {
  readonly enabled: boolean;
  readonly actorId: ChibiActorId;
  readonly viewSide: KframeViewSide;
  readonly facing: 1 | -1;
  readonly clip: ChibiActionClip;
  readonly stridePhase: number;
  readonly overrides: ChibiPoseOverrides;
}

export interface ChibiWalkController {
  liveStateRef: React.RefObject<LiveChibiFrameState | null>;
  commandBossWalkToAnchor: (
    targetUv: readonly [number, number],
    targetRadiusM?: number,
    matchedProp?: PlacedPropInstance | null,
  ) => void;
  commandBossWalkToSpot: (u: number, v: number, onArrive?: () => void) => void;
  commandBossWalkToRoom: (
    targetZoneId: string,
    targetCenterUv: readonly [number, number],
    targetBox: SiblingBoxUv | null,
    onCrossThreshold: () => void,
  ) => void;
  resolveWalkableUv: (uv: readonly [number, number]) => [number, number];
  setPendingZoneEntryUv: (doorwayUv: readonly [number, number] | null) => void;
  turnGuestTowardBoss: () => void;
  setActorUvImmediate: (id: ChibiActorId, uv: readonly [number, number]) => void;
  cycleNextFurnitureAnchor: () => number;
}

const WALK_SPEED_MPS = 2.65;
const ACCEL_MPS2 = 10.5;
const SLOWDOWN_RADIUS_M = 0.75;
const ARRIVE_RADIUS_M = 0.08;
const STRIDE_RAD_PER_M = 3.2;
const STOP_SETTLE_SEC = 0.52;

function createOffscreenRigCanvas(): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D | null;
} {
  const canvas = document.createElement('canvas');
  canvas.width = CHIBI_RIG_CANVAS_W;
  canvas.height = CHIBI_RIG_CANVAS_H;
  const ctx = canvas.getContext('2d');
  return { canvas, ctx };
}

function makeActorRuntime(
  id: ChibiActorId,
  uv: readonly [number, number],
  frontAtlasUrl: string,
  backAtlasUrl: string,
  idleVariant: ChibiIdleVariant,
  gaitStyle: ChibiGaitStyle,
): LiveChibiActorRuntime {
  const { canvas, ctx } = createOffscreenRigCanvas();
  const initialHeading: IsoCardinalHeading = id === 'boss' ? 'front_right' : 'front_left';
  const facing = headingToMirrorFacing(initialHeading);
  return {
    id,
    uv: [uv[0], uv[1]],
    heading: initialHeading,
    facing,
    viewSide: 'front',
    action: 'idle',
    canvas,
    ctx,
    frameVersion: 0,
    ready: false,
    shadowScale: 1,
    waypointsUv: [],
    pendingLookAtUv: null,
    pendingArriveCb: null,
    pendingRoomSwitch: null,
    speedMps: 0,
    stridePhase: id === 'boss' ? 0 : 1.7,
    stopAnim: null,
    idleTimeSec: id === 'boss' ? 0.2 : 1.4,
    idleVariant,
    gaitStyle,
    roamCooldownSec: 3.5,
    seed: computeActorSeed(id === 'boss' ? 'boss-protagonist' : 'guest-nagi'),
    frontAtlasUrl,
    backAtlasUrl,
  };
}

function headingToViewSide(heading: IsoCardinalHeading): 'front' | 'back' {
  return heading === 'back_left' || heading === 'back_right' ? 'back' : 'front';
}

function orientActorTowardUv(
  actor: LiveChibiActorRuntime,
  targetUv: readonly [number, number],
  b: NonNullable<UseChibiWalkControllerOptions['bundle']>,
): void {
  const aXZ = stageUvToFloorXZ(actor.uv[0], actor.uv[1], b.floorY, b.orthoHeightUnits, b.aspectRatio);
  const tXZ = stageUvToFloorXZ(targetUv[0], targetUv[1], b.floorY, b.orthoHeightUnits, b.aspectRatio);
  const dx = tXZ[0] - aXZ[0];
  const dz = tXZ[1] - aXZ[1];
  if (Math.hypot(dx, dz) > 0.05) {
    actor.heading = resolveIsoCardinalHeading(dx, dz, actor.heading);
    actor.facing = headingToMirrorFacing(actor.heading);
    actor.viewSide = headingToViewSide(actor.heading);
  }
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export function useChibiWalkController(
  options: UseChibiWalkControllerOptions,
): ChibiWalkController {
  const {
    bundle,
    activeProps,
    extraObstacleUvs,
    fpsMode = 60,
    enableGuestRoam = true,
    pauseGuestRoam = false,
    showGizmos = false,
    disabled = false,
    poseDummy = null,
    onFrameTick,
  } = options;

  const liveStateRef = useRef<LiveChibiFrameState | null>(null);
  const navGridRef = useRef<RoomNavGrid | null>(null);
  const zoneIdRef = useRef<string>('');
  const venueIdRef = useRef<string>('');
  const anchorCycleIdxRef = useRef<number>(0);
  const pendingZoneEntryUvRef = useRef<[number, number] | null>(null);
  const protagLiveFrontAtlasRef = useRef<PreparedChibiAtlas | null>(null);
  const protagLiveBackAtlasRef = useRef<PreparedChibiAtlas | null>(null);

  const optsRef = useRef({
    bundle,
    activeProps,
    extraObstacleUvs,
    fpsMode,
    enableGuestRoam,
    pauseGuestRoam,
    showGizmos,
    disabled,
    poseDummy,
    onFrameTick,
  });
  optsRef.current = {
    bundle,
    activeProps,
    extraObstacleUvs,
    fpsMode,
    enableGuestRoam,
    pauseGuestRoam,
    showGizmos,
    disabled,
    poseDummy,
    onFrameTick,
  };

  if (typeof document !== 'undefined' && !liveStateRef.current && bundle) {
    liveStateRef.current = {
      boss: makeActorRuntime(
        'boss',
        bundle.bossUv,
        BOSS_RIG_ATLAS_URLS.frontAtlasUrl,
        BOSS_RIG_ATLAS_URLS.backAtlasUrl,
        'calm',
        'natural',
      ),
      guest: makeActorRuntime(
        'guest',
        bundle.guestUv,
        GUEST_RIG_ATLAS_URLS.frontAtlasUrl,
        GUEST_RIG_ATLAS_URLS.backAtlasUrl,
        'look',
        'subtle',
      ),
    };
  }

  // Sync zone/venue switch and synchronously rebuild exact 3D nav obstacle grid
  useEffect(() => {
    if (!bundle) {
      navGridRef.current = null;
      return;
    }

    const nextGrid = buildActiveRoomNavGrid(
      bundle.activeCenterUv,
      bundle.activeRadiusUv,
      bundle.venueNav ? bundle.placedProps : activeProps,
      bundle.floorY,
      bundle.orthoHeightUnits,
      bundle.aspectRatio,
      extraObstacleUvs,
      bundle.venueNav,
    );
    navGridRef.current = nextGrid;

    const safeBossGoal = findNearestWalkableUv(
      bundle.bossUv,
      nextGrid,
      bundle.floorY,
      bundle.orthoHeightUnits,
      bundle.aspectRatio,
    );
    const safeGuestStart = findNearestWalkableUv(
      bundle.guestUv,
      nextGrid,
      bundle.floorY,
      bundle.orthoHeightUnits,
      bundle.aspectRatio,
    );

    if (!liveStateRef.current && typeof document !== 'undefined') {
      liveStateRef.current = {
        boss: makeActorRuntime(
          'boss',
          safeBossGoal,
          BOSS_RIG_ATLAS_URLS.frontAtlasUrl,
          BOSS_RIG_ATLAS_URLS.backAtlasUrl,
          'calm',
          'natural',
        ),
        guest: makeActorRuntime(
          'guest',
          safeGuestStart,
          GUEST_RIG_ATLAS_URLS.frontAtlasUrl,
          GUEST_RIG_ATLAS_URLS.backAtlasUrl,
          'look',
          'subtle',
        ),
      };
    } else if (liveStateRef.current && (zoneIdRef.current !== bundle.zoneId || venueIdRef.current !== bundle.venueId)) {
      const state = liveStateRef.current;
      const sameVenue = venueIdRef.current === bundle.venueId;
      const entryDoor = pendingZoneEntryUvRef.current;
      pendingZoneEntryUvRef.current = null;

      if (sameVenue) {
        // Keep protagonist walking seamlessly into the new room without teleporting; leave dummy where she is
        state.boss.pendingRoomSwitch = null;
        if (state.boss.waypointsUv.length === 0 && entryDoor) {
          const walkInPath = computeWalkPathUv(
            state.boss.uv,
            safeBossGoal,
            nextGrid,
            bundle.floorY,
            bundle.orthoHeightUnits,
            bundle.aspectRatio,
          );
          state.boss.waypointsUv = walkInPath;
          if (walkInPath.length > 0) {
            state.boss.action = 'walk';
          }
        }
        // Zero guest teleportation across connected rooms in the same building
      } else {
        state.boss.uv = safeBossGoal;
        state.boss.waypointsUv = [];
        state.boss.pendingLookAtUv = null;
        state.boss.pendingArriveCb = null;
        state.boss.pendingRoomSwitch = null;
        state.boss.speedMps = 0;
        state.boss.stopAnim = null;
        state.boss.action = 'idle';

        state.guest.uv = safeGuestStart;
        state.guest.waypointsUv = [];
        state.guest.pendingLookAtUv = null;
        state.guest.pendingArriveCb = null;
        state.guest.pendingRoomSwitch = null;
        state.guest.speedMps = 0;
        state.guest.stopAnim = null;
        state.guest.action = 'idle';
        state.guest.roamCooldownSec = 3.5;
      }
    }

    zoneIdRef.current = bundle.zoneId;
    venueIdRef.current = bundle.venueId;
    anchorCycleIdxRef.current = 0;
  }, [bundle, activeProps, extraObstacleUvs]);

  // Prewarm all 4 6-slot atlases once (front + back keys) + live Protag V2 double-step & blink sprites
  useEffect(() => {
    let cancelled = false;
    const defaultAlphaParams = { alphaSharpness: 236, cutExpandPx: 4, enabled: true };
    void Promise.all([
      prewarmChibiAtlas(BOSS_RIG_ATLAS_URLS.frontAtlasUrl, false),
      prewarmChibiAtlas(BOSS_RIG_ATLAS_URLS.backAtlasUrl, true),
      prewarmChibiAtlas(GUEST_RIG_ATLAS_URLS.frontAtlasUrl, false),
      prewarmChibiAtlas(GUEST_RIG_ATLAS_URLS.backAtlasUrl, true),
      buildLiveDoubleStepArmAtlas(PROTAG_V2_SHEET_URL, BOSS_RIG_ATLAS_URLS.frontAtlasUrl, defaultAlphaParams, 'front'),
      buildLiveDoubleStepArmAtlas(PROTAG_V2_BACK_SHEET_URL, BOSS_RIG_ATLAS_URLS.backAtlasUrl, defaultAlphaParams, 'back'),
      loadExpressionSlicedPart(PROTAG_EXPR_NORMAL_URL),
      loadExpressionSlicedPart(PROTAG_EXPR_BLINK_URL),
    ]).then(([, , , , frontRes, backRes, normalExpr, blinkExpr]) => {
      if (cancelled) return;
      if (frontRes?.atlas) {
        protagLiveFrontAtlasRef.current = {
          ...frontRes.atlas,
          ...frontRes.exprHeadAlign,
          headOpen: normalExpr ?? frontRes.atlas.headOpen,
          headHalf: normalExpr ?? frontRes.atlas.headHalf,
          headClosed: blinkExpr ?? frontRes.atlas.headClosed,
        };
      }
      if (backRes?.atlas) {
        protagLiveBackAtlasRef.current = backRes.atlas;
      }
      const state = liveStateRef.current;
      if (!state) return;
      state.boss.frameVersion += 1;
      state.guest.frameVersion += 1;
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const commandActorToSpot = useCallback(
    (
      id: ChibiActorId,
      targetU: number,
      targetV: number,
      lookAtUv: [number, number] | null = null,
      onArrive: (() => void) | null = null,
    ) => {
      const state = liveStateRef.current;
      const grid = navGridRef.current;
      const b = optsRef.current.bundle;
      if (!state || !grid || !b) {
        onArrive?.();
        return;
      }
      const actor = state[id];
      const path = computeWalkPathUv(
        actor.uv,
        [targetU, targetV],
        grid,
        b.floorY,
        b.orthoHeightUnits,
        b.aspectRatio,
      );
      if (path.length === 0) {
        actor.pendingArriveCb = null;
        if (lookAtUv) {
          orientActorTowardUv(actor, lookAtUv, b);
          actor.frameVersion += 1;
          optsRef.current.onFrameTick?.(state);
        }
        onArrive?.();
        return;
      }
      actor.waypointsUv = path;
      actor.pendingLookAtUv = lookAtUv;
      actor.pendingArriveCb = onArrive;
      if (!onArrive) actor.pendingRoomSwitch = null;
      actor.stopAnim = null;
      actor.action = 'walk';
    },
    [],
  );

  const commandBossWalkToSpot = useCallback(
    (u: number, v: number, onArrive?: () => void) => {
      const state = liveStateRef.current;
      if (state) state.boss.pendingRoomSwitch = null;
      commandActorToSpot('boss', u, v, null, onArrive ?? null);
    },
    [commandActorToSpot],
  );

  const commandBossWalkToRoom = useCallback(
    (
      targetZoneId: string,
      targetCenterUv: readonly [number, number],
      targetBox: SiblingBoxUv | null,
      onCrossThreshold: () => void,
    ) => {
      const state = liveStateRef.current;
      const grid = navGridRef.current;
      const curB = optsRef.current.bundle;
      if (!state || !curB || !grid) {
        onCrossThreshold();
        return;
      }

      const detectedSource =
        findRoomZoneAtUv(
          curB.venueNav,
          state.boss.uv[0],
          state.boss.uv[1],
          curB.floorY,
          curB.orthoHeightUnits,
          curB.aspectRatio,
          -0.35,
        ) ?? curB.zoneId;

      const chain = curB.venueNav
        ? findDoorwayChain(curB.venueNav, detectedSource, targetZoneId)
        : [];
      const entryHop = chain.length > 0 ? chain[chain.length - 1] : null;
      const safeGoal = resolveRoomEntryGoalUv(
        curB.venueNav,
        detectedSource,
        targetZoneId,
        targetCenterUv,
        grid,
        curB.floorY,
        curB.orthoHeightUnits,
        curB.aspectRatio,
      );
      const startDistUv = Math.max(
        0.02,
        Math.hypot(safeGoal[0] - state.boss.uv[0], safeGoal[1] - state.boss.uv[1]),
      );
      const path = computeWalkPathUv(
        state.boss.uv,
        safeGoal,
        grid,
        curB.floorY,
        curB.orthoHeightUnits,
        curB.aspectRatio,
      );
      if (path.length === 0) {
        state.boss.pendingRoomSwitch = null;
        onCrossThreshold();
        return;
      }
      state.boss.pendingRoomSwitch = {
        sourceZoneId: detectedSource,
        targetZoneId,
        entryHop,
        targetBox,
        targetCenterUv: [safeGoal[0], safeGoal[1]],
        startDistUv,
        onTrigger: onCrossThreshold,
        triggered: false,
      };
      state.boss.pendingLookAtUv = null;
      state.boss.pendingArriveCb = null;
      state.boss.waypointsUv = path;
      state.boss.stopAnim = null;
      state.boss.action = 'walk';
    },
    [],
  );

  const setPendingZoneEntryUv = useCallback(
    (doorwayUv: readonly [number, number] | null) => {
      pendingZoneEntryUvRef.current = doorwayUv ? [doorwayUv[0], doorwayUv[1]] : null;
    },
    [],
  );

  const resolveWalkableUv = useCallback((uv: readonly [number, number]): [number, number] => {
    const grid = navGridRef.current;
    const b = optsRef.current.bundle;
    if (!grid || !b) return [uv[0], uv[1]];
    return findNearestWalkableUv(uv, grid, b.floorY, b.orthoHeightUnits, b.aspectRatio);
  }, []);

  const commandBossWalkToAnchor = useCallback(
    (
      targetUv: readonly [number, number],
      targetRadiusM?: number,
      matchedProp?: PlacedPropInstance | null,
    ) => {
      const state = liveStateRef.current;
      const grid = navGridRef.current;
      const b = optsRef.current.bundle;
      if (!state || !grid || !b) return;
      const propBox = matchedProp
        ? resolveLivePropBoxXZ(matchedProp, b.orthoHeightUnits, b.aspectRatio)
        : null;
      const standDistM = Math.max(
        1.06,
        ((matchedProp?.shadowRadiusM ?? targetRadiusM) ?? 0.56) + 0.48,
      );
      const { walkGoalUv, lookAtUv } = resolveStandAnchorForTarget(
        matchedProp?.uv ?? targetUv,
        state.boss.uv,
        grid,
        b.floorY,
        b.orthoHeightUnits,
        b.aspectRatio,
        standDistM,
        propBox,
      );
      state.boss.pendingRoomSwitch = null;
      commandActorToSpot('boss', walkGoalUv[0], walkGoalUv[1], lookAtUv);
    },
    [commandActorToSpot],
  );

  const turnGuestTowardBoss = useCallback(() => {
    const state = liveStateRef.current;
    const b = optsRef.current.bundle;
    if (!state || !b) return;
    const guest = state.guest;
    const boss = state.boss;
    orientActorTowardUv(guest, boss.uv, b);
    guest.waypointsUv = [];
    guest.pendingLookAtUv = null;
    guest.speedMps = 0;
    guest.stopAnim = null;
    guest.action = 'idle';
    guest.frameVersion += 1;
    optsRef.current.onFrameTick?.(state);
  }, []);

  const setActorUvImmediate = useCallback(
    (id: ChibiActorId, uv: readonly [number, number]) => {
      const state = liveStateRef.current;
      if (!state) return;
      const actor = state[id];
      actor.uv = [uv[0], uv[1]];
      actor.waypointsUv = [];
      actor.pendingLookAtUv = null;
      actor.pendingArriveCb = null;
      actor.pendingRoomSwitch = null;
      actor.speedMps = 0;
      actor.stopAnim = null;
      actor.action = 'idle';
      actor.frameVersion += 1;
      optsRef.current.onFrameTick?.(state);
    },
    [],
  );

  const cycleNextFurnitureAnchor = useCallback((): number => {
    const props = optsRef.current.activeProps;
    if (!props.length) return -1;
    const idx = anchorCycleIdxRef.current % props.length;
    anchorCycleIdxRef.current = (idx + 1) % props.length;
    const target = props[idx];
    commandBossWalkToAnchor(target.uv, target.shadowRadiusM, target);
    return idx;
  }, [commandBossWalkToAnchor]);

  // Unified 60fps / 24fps / 12fps animation & locomotion rAF loop
  useEffect(() => {
    if (disabled) return;
    let rafId = 0;
    let lastTimeMs = performance.now();
    let renderAccumSec = 0;

    const stepActor = (
      actor: LiveChibiActorRuntime,
      dt: number,
      b: NonNullable<UseChibiWalkControllerOptions['bundle']>,
      grid: RoomNavGrid | null,
      allowRoam: boolean,
    ): boolean => {
      let moved = false;
      actor.idleTimeSec += dt;

      if (actor.waypointsUv.length > 0) {
        const nextWp = actor.waypointsUv[0];
        const curXZ = stageUvToFloorXZ(
          actor.uv[0],
          actor.uv[1],
          b.floorY,
          b.orthoHeightUnits,
          b.aspectRatio,
        );
        const wpXZ = stageUvToFloorXZ(
          nextWp[0],
          nextWp[1],
          b.floorY,
          b.orthoHeightUnits,
          b.aspectRatio,
        );
        const finalWp = actor.waypointsUv[actor.waypointsUv.length - 1];
        const finalXZ = stageUvToFloorXZ(
          finalWp[0],
          finalWp[1],
          b.floorY,
          b.orthoHeightUnits,
          b.aspectRatio,
        );

        const dx = wpXZ[0] - curXZ[0];
        const dz = wpXZ[1] - curXZ[1];
        const distWp = Math.hypot(dx, dz);
        const distFinal = Math.hypot(finalXZ[0] - curXZ[0], finalXZ[1] - curXZ[1]);

        if (distWp <= ARRIVE_RADIUS_M) {
          actor.uv = [nextWp[0], nextWp[1]];
          actor.waypointsUv.shift();
          moved = true;
          if (actor.waypointsUv.length === 0) {
            actor.speedMps = 0;
            actor.action = 'stop';
            actor.stopAnim = {
              active: true,
              elapsed: 0,
              stopStride: actor.stridePhase,
            };
            if (actor.pendingLookAtUv) {
              orientActorTowardUv(actor, actor.pendingLookAtUv, b);
              actor.pendingLookAtUv = null;
            }
            if (actor.pendingArriveCb) {
              const cb = actor.pendingArriveCb;
              actor.pendingArriveCb = null;
              cb();
            }
            if (actor.pendingRoomSwitch && !actor.pendingRoomSwitch.triggered) {
              actor.pendingRoomSwitch.triggered = true;
              actor.pendingRoomSwitch.onTrigger();
            }
          }
        } else {
          const desiredSpeed =
            distFinal < SLOWDOWN_RADIUS_M
              ? WALK_SPEED_MPS * clamp(distFinal / SLOWDOWN_RADIUS_M, 0.28, 1)
              : WALK_SPEED_MPS;
          const speedDelta = ACCEL_MPS2 * dt;
          if (actor.speedMps < desiredSpeed) {
            actor.speedMps = Math.min(desiredSpeed, actor.speedMps + speedDelta);
          } else {
            actor.speedMps = Math.max(desiredSpeed, actor.speedMps - speedDelta);
          }

          const stepM = Math.min(distWp, actor.speedMps * dt);
          const frac = stepM / distWp;
          actor.uv = [
            actor.uv[0] + (nextWp[0] - actor.uv[0]) * frac,
            actor.uv[1] + (nextWp[1] - actor.uv[1]) * frac,
          ];
          actor.stridePhase += stepM * STRIDE_RAD_PER_M;
          actor.heading = resolveIsoCardinalHeading(dx, dz, actor.heading);
          actor.facing = headingToMirrorFacing(actor.heading);
          actor.viewSide = headingToViewSide(actor.heading);
          actor.action = 'walk';
          actor.stopAnim = null;
          moved = true;
        }

        // Post-doorway room blend trigger: fire MOVE_ZONE ONLY AFTER passing 0.38m past doorway into target room
        if (actor.pendingRoomSwitch && !actor.pendingRoomSwitch.triggered) {
          const prs = actor.pendingRoomSwitch;
          const [bu, bv] = actor.uv;
          let passedDoorway = false;
          if (b.venueNav) {
            const [bwx, bwz] = stageUvToFloorXZ(
              bu,
              bv,
              b.floorY,
              b.orthoHeightUnits,
              b.aspectRatio,
            );
            passedDoorway = hasPassedDoorwayIntoRoom(
              bwx,
              bwz,
              b.venueNav,
              prs.sourceZoneId,
              prs.targetZoneId,
              prs.entryHop,
              0.38,
            );
          } else {
            const box = prs.targetBox;
            passedDoorway = box
              ? bu >= box.minUv[0] && bu <= box.maxUv[0] && bv >= box.minUv[1] && bv <= box.maxUv[1]
              : Math.hypot(prs.targetCenterUv[0] - bu, prs.targetCenterUv[1] - bv) <= prs.startDistUv * 0.48;
          }
          if (passedDoorway) {
            prs.triggered = true;
            prs.onTrigger();
          }
        }
      } else if (actor.stopAnim?.active) {
        actor.stopAnim.elapsed += dt;
        actor.action = 'stop';
        if (actor.stopAnim.elapsed >= STOP_SETTLE_SEC) {
          actor.stopAnim = null;
          actor.action = 'idle';
        }
      } else {
        actor.action = 'idle';
        actor.speedMps = 0;

        const guestInActiveRoom = b.venueNav
          ? findRoomZoneAtUv(
              b.venueNav,
              actor.uv[0],
              actor.uv[1],
              b.floorY,
              b.orthoHeightUnits,
              b.aspectRatio,
              -0.35,
            ) === b.zoneId
          : Math.hypot(actor.uv[0] - b.activeCenterUv[0], actor.uv[1] - b.activeCenterUv[1]) <=
            Math.max(b.activeRadiusUv[0], b.activeRadiusUv[1]) * 1.18;
        if (allowRoam && guestInActiveRoom && grid && optsRef.current.activeProps.length > 0) {
          actor.roamCooldownSec -= dt;
          if (actor.roamCooldownSec <= 0) {
            const props = optsRef.current.activeProps;
            const pick = props[Math.floor(Math.random() * props.length)];
            const standDistM = Math.max(1.06, (pick.shadowRadiusM ?? 0.56) + 0.48);
            const pickBox = resolveLivePropBoxXZ(pick, b.orthoHeightUnits, b.aspectRatio);
            const { walkGoalUv, lookAtUv } = resolveStandAnchorForTarget(
              pick.uv,
              actor.uv,
              grid,
              b.floorY,
              b.orthoHeightUnits,
              b.aspectRatio,
              standDistM,
              pickBox,
            );
            const path = computeWalkPathUv(
              actor.uv,
              walkGoalUv,
              grid,
              b.floorY,
              b.orthoHeightUnits,
              b.aspectRatio,
            );
            if (path.length > 0) {
              actor.waypointsUv = path;
              actor.pendingLookAtUv = lookAtUv;
              actor.action = 'walk';
            }
            actor.roamCooldownSec = 7 + Math.random() * 5;
          }
        }
      }

      return moved;
    };

    const drawActorPose = (
      actor: LiveChibiActorRuntime,
      showSkeletonGizmos: boolean,
    ): boolean => {
      if (!actor.ctx) return false;
      const pd = optsRef.current.poseDummy;
      const isPoseActive = Boolean(pd?.enabled && pd.actorId === actor.id);
      const viewSide = isPoseActive && pd ? pd.viewSide : actor.viewSide;
      const facing = isPoseActive && pd ? pd.facing : actor.facing;
      const clip = isPoseActive && pd ? pd.clip : actor.action;
      const stridePhase = isPoseActive && pd ? pd.stridePhase : actor.stridePhase;
      const speedRatio = isPoseActive && pd
        ? (pd.clip === 'walk' ? 1 : 0)
        : clamp(actor.speedMps / WALK_SPEED_MPS, 0, 1);

      const isBackView = viewSide === 'back';
      const atlasUrl = isBackView ? actor.backAtlasUrl : actor.frontAtlasUrl;
      const liveProtagAtlas =
        actor.id === 'boss'
          ? (isBackView ? protagLiveBackAtlasRef.current : protagLiveFrontAtlasRef.current)
          : null;
      if (actor.id === 'boss' && !liveProtagAtlas) return false;
      const atlas: PreparedChibiAtlas | null = liveProtagAtlas ?? getCachedPreparedChibiAtlas(atlasUrl, isBackView);
      if (!atlas) return false;

      const skel = solveChibiSkeleton({
        clip,
        gait: actor.gaitStyle,
        timeSec: isPoseActive ? 0 : actor.idleTimeSec,
        stridePhase,
        speedRatio,
        accelLean: 0,
        actorSeed: actor.seed,
        canvasW: CHIBI_RIG_CANVAS_W,
        canvasH: CHIBI_RIG_CANVAS_H,
        torsoAspect: atlas.torsoAspect,
        isBackView,
        stopProgress: actor.stopAnim ? clamp(actor.stopAnim.elapsed / STOP_SETTLE_SEC, 0, 1) : 0,
        stopEntryPhase: actor.stopAnim?.stopStride ?? actor.stridePhase,
        idleVariant: actor.idleVariant,
        idleVariantEnvelope: !isPoseActive && actor.action === 'idle' ? 0.65 : 0,
      });

      const effectiveOverrides =
        isPoseActive && pd
          ? pd.overrides
          : actor.id === 'boss'
            ? (isBackView ? PROTAG_BACK_POSE_OVERRIDES : PROTAG_FRONT_POSE_OVERRIDES)
            : null;
      renderSolvedSkeletonToCanvas(
        actor.ctx,
        atlas,
        skel,
        viewSide,
        facing,
        showSkeletonGizmos,
        actor.id === 'boss' ? '#38bdf8' : '#fbbf24',
        effectiveOverrides,
      );
      actor.shadowScale = skel.groundShadowScale;
      actor.ready = true;
      actor.frameVersion += 1;
      return true;
    };

    const tick = (nowMs: number) => {
      const rawDt = clampWithDeadzone((nowMs - lastTimeMs) * 0.001, 0.001, 0.05);
      lastTimeMs = nowMs;

      const cur = optsRef.current;
      const state = liveStateRef.current;
      if (state && cur.bundle && !cur.disabled) {
        const allowGuestRoam = cur.enableGuestRoam && !cur.pauseGuestRoam;
        stepActor(state.boss, rawDt, cur.bundle, navGridRef.current, false);
        stepActor(state.guest, rawDt, cur.bundle, navGridRef.current, allowGuestRoam);

        const anyActive =
          state.boss.action !== 'idle' ||
          state.guest.action !== 'idle' ||
          state.boss.waypointsUv.length > 0 ||
          state.guest.waypointsUv.length > 0;
        const effectiveFps = anyActive ? cur.fpsMode : Math.min(cur.fpsMode, 20);
        const targetStep = 1 / Math.max(1, effectiveFps);
        renderAccumSec += rawDt;
        const shouldPoseRender =
          effectiveFps >= 60 ||
          renderAccumSec >= targetStep ||
          !state.boss.ready ||
          !state.guest.ready;

        if (shouldPoseRender) {
          if (effectiveFps < 60) {
            renderAccumSec = renderAccumSec % targetStep;
          } else {
            renderAccumSec = 0;
          }
          const bossOk = drawActorPose(state.boss, cur.showGizmos);
          const guestOk = drawActorPose(state.guest, cur.showGizmos);
          if (bossOk || guestOk || anyActive) {
            cur.onFrameTick?.(state);
          }
        }
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [disabled]);

  return {
    liveStateRef,
    commandBossWalkToAnchor,
    commandBossWalkToSpot,
    commandBossWalkToRoom,
    resolveWalkableUv,
    setPendingZoneEntryUv,
    turnGuestTowardBoss,
    setActorUvImmediate,
    cycleNextFurnitureAnchor,
  };
}

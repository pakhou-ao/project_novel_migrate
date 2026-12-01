/**
 * Deterministic Isometric Camera Rig & Bi-Stable Hysteresis Zoom Controller (`[原 #2, #11]`).
 *
 * Guarantees:
 * 1. Strict Focus Isolation (`syncCameraVenueZone`): Recomputes target anchor ONLY when
 *    `venueId` or `zoneId` string changes; Phone UI toggles, Moodlet updates, and popups
 *    produce strictly `0.0px` pan drift and `0.0` zoom drift.
 * 2. Bi-Stable Hysteresis Snap (`BUILDING_OVERVIEW` 1.0x <-> `ROOM_FOCUS` 1.55x):
 *    Applies a `±18%` cumulative zoom hysteresis deadzone (`HYSTERESIS_DEADZONE_RATIO = 0.18`).
 *    Sub-threshold jitter gently micro-deflects and snaps back to the active tier (`snapFlipCount === 0`);
 *    crossing `18%` engages a One-Way Commit Latch (`commitLatchTarget`) preventing mid-flight
 *    reversal, driven by an exact analytical critically damped spring (`zeta = 1.0`, zero overshoot)
 *    and target-coupled pan bounds (zero boundary ping-pong).
 * 3. Atmospheric Bright-Glass Debug SVG (`renderCameraDebugOverlaySvg`): Renders live anchor
 *    crosshair, pan bounds frame, `±18%` hysteresis deadzone rings, damping velocity vector,
 *    and latch telemetry using strictly light frosted-glass tokens (zero dark solid backgrounds).
 */

export type CameraZoomTier = 'BUILDING_OVERVIEW' | 'ROOM_FOCUS';

export type TransientUiEventKind =
  | 'phone_open'
  | 'phone_close'
  | 'moodlet_change'
  | 'modal_open'
  | 'modal_close'
  | 'toast_banner'
  | 'rerender';

export interface WorldBoxDims {
  w: number;
  h: number;
}

export interface PanBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

export interface CameraRigConfig {
  buildingOverviewZoom: number;
  roomFocusZoom: number;
  hysteresisDeadzoneRatio: number;
  springOmega: number;
  microDeflectGain: number;
  minZoom: number;
  maxZoom: number;
}

export interface CameraRigState {
  venueId: string;
  zoneId: string;
  anchorUv: [number, number];
  worldDims: WorldBoxDims;
  viewportDims: WorldBoxDims;

  buildingOverviewZoom: number;
  roomFocusZoom: number;
  hysteresisDeadzoneRatio: number;
  springOmega: number;
  microDeflectGain: number;

  panX: number;
  panY: number;
  targetPanX: number;
  targetPanY: number;
  velPanX: number;
  velPanY: number;

  zoom: number;
  targetZoom: number;
  velZoom: number;

  activeTier: CameraZoomTier;
  accumulatedZoomDeltaRatio: number;
  gestureActive: boolean;
  commitLatchTarget: CameraZoomTier | null;
  snapFlipCount: number;

  panBounds: PanBounds;
}

export const BUILDING_OVERVIEW_ZOOM = 1.0;
export const DEFAULT_ROOM_FOCUS_ZOOM = 1.55;
export const HYSTERESIS_DEADZONE_RATIO = 0.18;
export const CAMERA_SPRING_OMEGA = 14.0;
export const CAMERA_MIN_ZOOM = 0.82;
export const CAMERA_MAX_ZOOM = 2.25;

export const CAMERA_ZOOM_TIERS: Readonly<Record<CameraZoomTier, number>> = {
  BUILDING_OVERVIEW: BUILDING_OVERVIEW_ZOOM,
  ROOM_FOCUS: DEFAULT_ROOM_FOCUS_ZOOM,
};

export const DEFAULT_CAMERA_RIG_CONFIG: Readonly<CameraRigConfig> = {
  buildingOverviewZoom: BUILDING_OVERVIEW_ZOOM,
  roomFocusZoom: DEFAULT_ROOM_FOCUS_ZOOM,
  hysteresisDeadzoneRatio: HYSTERESIS_DEADZONE_RATIO,
  springOmega: CAMERA_SPRING_OMEGA,
  microDeflectGain: 0.32,
  minZoom: CAMERA_MIN_ZOOM,
  maxZoom: CAMERA_MAX_ZOOM,
};

const SNAP_POS_EPS = 1e-5;
const SNAP_VEL_EPS = 1e-4;
const LATCH_RELEASE_ZOOM_EPS = 1e-3;
const LATCH_RELEASE_VEL_EPS = 2e-3;

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function sanitizePositiveDim(v: number, fallback: number): number {
  return Number.isFinite(v) && v > 1 ? v : fallback;
}

function sanitizeUv(uv: readonly [number, number]): [number, number] {
  const u = Number.isFinite(uv[0]) ? clamp(uv[0], 0, 1) : 0.5;
  const v = Number.isFinite(uv[1]) ? clamp(uv[1], 0, 1) : 0.5;
  return [u, v];
}

/**
 * Computes deterministic pan bounds at a reference zoom level (`targetZoom`),
 * decoupling pan clamping from instantaneous mid-flight zoom values to prevent boundary ping-pong.
 */
export function computeCameraPanBounds(
  worldDims: WorldBoxDims,
  viewportDims: WorldBoxDims,
  referenceZoom: number
): PanBounds {
  const w = sanitizePositiveDim(worldDims.w, 1280);
  const h = sanitizePositiveDim(worldDims.h, 960);
  const vw = sanitizePositiveDim(viewportDims.w, w);
  const vh = sanitizePositiveDim(viewportDims.h, h);
  const z = Math.max(0.5, referenceZoom);

  const scaledW = w * z;
  const scaledH = h * z;
  const slackRatio = clamp((z - 1.0) / 0.55, 0, 1);
  const halfSpanX = Math.max((scaledW - vw) * 0.5, scaledW * 0.34 * slackRatio);
  const halfSpanY = Math.max((scaledH - vh) * 0.5, scaledH * 0.34 * slackRatio);

  return {
    minX: -halfSpanX,
    maxX: halfSpanX,
    minY: -halfSpanY,
    maxY: halfSpanY,
  };
}

export function computeAnchorPanTargetPx(
  anchorUv: readonly [number, number],
  worldDims: WorldBoxDims,
  zoom: number,
  tier: CameraZoomTier,
  panBounds: PanBounds
): { x: number; y: number } {
  if (tier === 'BUILDING_OVERVIEW') {
    return { x: 0, y: 0 };
  }
  const rawX = -((anchorUv[0] - 0.5) * worldDims.w * zoom);
  const rawY = -((anchorUv[1] - 0.5) * worldDims.h * zoom);
  return {
    x: clamp(rawX, panBounds.minX, panBounds.maxX),
    y: clamp(rawY, panBounds.minY, panBounds.maxY),
  };
}

export function getTierBaseZoom(rig: Pick<CameraRigState, 'buildingOverviewZoom' | 'roomFocusZoom'>, tier: CameraZoomTier): number {
  return tier === 'ROOM_FOCUS' ? rig.roomFocusZoom : rig.buildingOverviewZoom;
}

/**
 * Analytical closed-form critically damped harmonic oscillator (`zeta = 1.0`):
 * `x'' + 2 * omega * x' + omega^2 * (x - target) = 0`.
 * Enforces the critical approach velocity envelope (`|v0| <= omega * |e0|` when approaching target)
 * so the trajectory is strictly monotonic with mathematically zero overshoot (`overshoot === 0`)
 * for all positive `dtSec`.
 */
export function stepCriticallyDampedScalar(
  current: number,
  velocity: number,
  target: number,
  omega: number,
  dtSec: number
): { value: number; velocity: number } {
  if (!Number.isFinite(dtSec) || dtSec <= 0) {
    return { value: current, velocity };
  }
  const w = Math.max(1.0, omega);
  const e0 = current - target;
  if (Math.abs(e0) <= SNAP_POS_EPS && Math.abs(velocity) <= SNAP_VEL_EPS) {
    return { value: target, velocity: 0 };
  }

  // Clamp excess approach speed to critical damping envelope `|v| <= omega * |e0|` to prevent overshoot
  let v0 = velocity;
  if (e0 > 0 && v0 < -w * e0) {
    v0 = -w * e0;
  } else if (e0 < 0 && v0 > -w * e0) {
    v0 = -w * e0;
  } else if (e0 === 0) {
    return { value: target, velocity: 0 };
  }

  const wd = w * dtSec;
  const expFactor = Math.exp(-wd);
  const c2 = v0 + w * e0;
  const nextErr = (e0 + c2 * dtSec) * expFactor;
  const nextVel = (v0 - w * c2 * dtSec) * expFactor;

  // Guard against floating-point sign flip past zero
  if (nextErr * e0 <= 0 || (Math.abs(nextErr) <= SNAP_POS_EPS && Math.abs(nextVel) <= SNAP_VEL_EPS)) {
    return { value: target, velocity: 0 };
  }
  return {
    value: target + nextErr,
    velocity: nextVel,
  };
}

export interface CreateCameraRigOptions {
  venueId?: string;
  zoneId?: string;
  targetUv?: readonly [number, number];
  worldDims?: WorldBoxDims;
  viewportDims?: WorldBoxDims;
  initialTier?: CameraZoomTier;
  roomFocusZoom?: number;
  buildingOverviewZoom?: number;
  hysteresisDeadzoneRatio?: number;
  springOmega?: number;
}

export function createCameraRigState(opts: CreateCameraRigOptions = {}): CameraRigState {
  const venueId = opts.venueId ?? '';
  const zoneId = opts.zoneId ?? '';
  const anchorUv = sanitizeUv(opts.targetUv ?? [0.5, 0.5]);
  const worldDims: WorldBoxDims = {
    w: sanitizePositiveDim(opts.worldDims?.w ?? 1280, 1280),
    h: sanitizePositiveDim(opts.worldDims?.h ?? 960, 960),
  };
  const viewportDims: WorldBoxDims = {
    w: sanitizePositiveDim(opts.viewportDims?.w ?? worldDims.w, worldDims.w),
    h: sanitizePositiveDim(opts.viewportDims?.h ?? worldDims.h, worldDims.h),
  };
  const buildingOverviewZoom = clamp(
    opts.buildingOverviewZoom ?? DEFAULT_CAMERA_RIG_CONFIG.buildingOverviewZoom,
    CAMERA_MIN_ZOOM,
    CAMERA_MAX_ZOOM
  );
  const roomFocusZoom = clamp(
    opts.roomFocusZoom ?? DEFAULT_CAMERA_RIG_CONFIG.roomFocusZoom,
    Math.max(buildingOverviewZoom + 0.1, CAMERA_MIN_ZOOM),
    CAMERA_MAX_ZOOM
  );
  const hysteresisDeadzoneRatio = clamp(
    opts.hysteresisDeadzoneRatio ?? DEFAULT_CAMERA_RIG_CONFIG.hysteresisDeadzoneRatio,
    0.05,
    0.45
  );
  const springOmega = Math.max(2.0, opts.springOmega ?? DEFAULT_CAMERA_RIG_CONFIG.springOmega);
  const activeTier: CameraZoomTier = opts.initialTier ?? 'ROOM_FOCUS';
  const baseZoom = activeTier === 'ROOM_FOCUS' ? roomFocusZoom : buildingOverviewZoom;
  const panBounds = computeCameraPanBounds(worldDims, viewportDims, baseZoom);
  const centeredPan = computeAnchorPanTargetPx(anchorUv, worldDims, baseZoom, activeTier, panBounds);

  return {
    venueId,
    zoneId,
    anchorUv,
    worldDims,
    viewportDims,
    buildingOverviewZoom,
    roomFocusZoom,
    hysteresisDeadzoneRatio,
    springOmega,
    microDeflectGain: DEFAULT_CAMERA_RIG_CONFIG.microDeflectGain,
    panX: centeredPan.x,
    panY: centeredPan.y,
    targetPanX: centeredPan.x,
    targetPanY: centeredPan.y,
    velPanX: 0,
    velPanY: 0,
    zoom: baseZoom,
    targetZoom: baseZoom,
    velZoom: 0,
    activeTier,
    accumulatedZoomDeltaRatio: 0,
    gestureActive: false,
    commitLatchTarget: null,
    snapFlipCount: 0,
    panBounds,
  };
}

export interface SyncVenueZoneOptions {
  viewportDims?: WorldBoxDims;
  roomFocusZoom?: number;
  preserveTier?: boolean;
  instant?: boolean;
}

/**
 * Strict Focus Isolation (`[原 #2]`):
 * Recomputes target anchor ONLY when `venueId` or `zoneId` genuinely changes.
 * Opening/closing Phone OS, Moodlet updates, popups, or React re-renders with unchanged
 * `(venueId, zoneId)` NEVER mutate `panX`, `panY`, `zoom`, `targetPanX`, `targetPanY`, or `targetZoom`.
 */
export function syncCameraVenueZone(
  rig: CameraRigState,
  venueId: string,
  zoneId: string,
  targetUv: readonly [number, number],
  worldDims: WorldBoxDims,
  options?: SyncVenueZoneOptions
): CameraRigState {
  if (rig.venueId === venueId && rig.zoneId === zoneId) {
    return rig;
  }

  const wasUninitialized = rig.venueId === '' && rig.zoneId === '';
  const nextAnchorUv = sanitizeUv(targetUv);
  const nextWorldDims: WorldBoxDims = {
    w: sanitizePositiveDim(worldDims.w, rig.worldDims.w),
    h: sanitizePositiveDim(worldDims.h, rig.worldDims.h),
  };
  const nextViewportDims: WorldBoxDims = options?.viewportDims
    ? {
        w: sanitizePositiveDim(options.viewportDims.w, rig.viewportDims.w),
        h: sanitizePositiveDim(options.viewportDims.h, rig.viewportDims.h),
      }
    : rig.viewportDims;

  const nextRoomFocusZoom =
    options?.roomFocusZoom !== undefined
      ? clamp(options.roomFocusZoom, rig.buildingOverviewZoom + 0.1, CAMERA_MAX_ZOOM)
      : rig.roomFocusZoom;

  const nextTier: CameraZoomTier = options?.preserveTier ? rig.activeTier : 'ROOM_FOCUS';
  const nextTargetZoom = nextTier === 'ROOM_FOCUS' ? nextRoomFocusZoom : rig.buildingOverviewZoom;
  const nextPanBounds = computeCameraPanBounds(nextWorldDims, nextViewportDims, nextTargetZoom);
  const nextPanTarget = computeAnchorPanTargetPx(
    nextAnchorUv,
    nextWorldDims,
    nextTargetZoom,
    nextTier,
    nextPanBounds
  );

  const snapImmediately = Boolean(options?.instant) || wasUninitialized;

  return {
    ...rig,
    venueId,
    zoneId,
    anchorUv: nextAnchorUv,
    worldDims: nextWorldDims,
    viewportDims: nextViewportDims,
    roomFocusZoom: nextRoomFocusZoom,
    activeTier: nextTier,
    accumulatedZoomDeltaRatio: 0,
    gestureActive: false,
    commitLatchTarget: null,
    panBounds: nextPanBounds,
    targetZoom: nextTargetZoom,
    targetPanX: nextPanTarget.x,
    targetPanY: nextPanTarget.y,
    zoom: snapImmediately ? nextTargetZoom : rig.zoom,
    panX: snapImmediately ? nextPanTarget.x : rig.panX,
    panY: snapImmediately ? nextPanTarget.y : rig.panY,
    velZoom: snapImmediately ? 0 : rig.velZoom,
    velPanX: snapImmediately ? 0 : rig.velPanX,
    velPanY: snapImmediately ? 0 : rig.velPanY,
  };
}

/**
 * Explicit guard confirming transient UI overlays (Phone OS, Moodlet badges, popups, banners)
 * never disturb camera pan or zoom (`0.0px` drift).
 */
export function notifyCameraTransientUiEvent(
  rig: CameraRigState,
  _eventKind: TransientUiEventKind
): CameraRigState {
  return rig;
}

function commitSnapToTier(rig: CameraRigState, nextTier: CameraZoomTier): CameraRigState {
  const nextTargetZoom = getTierBaseZoom(rig, nextTier);
  const nextPanBounds = computeCameraPanBounds(rig.worldDims, rig.viewportDims, nextTargetZoom);
  const nextPanTarget = computeAnchorPanTargetPx(
    rig.anchorUv,
    rig.worldDims,
    nextTargetZoom,
    nextTier,
    nextPanBounds
  );
  const flipped = nextTier !== rig.activeTier;
  return {
    ...rig,
    activeTier: nextTier,
    commitLatchTarget: nextTier,
    accumulatedZoomDeltaRatio: 0,
    gestureActive: false,
    snapFlipCount: flipped ? rig.snapFlipCount + 1 : rig.snapFlipCount,
    panBounds: nextPanBounds,
    targetZoom: nextTargetZoom,
    targetPanX: nextPanTarget.x,
    targetPanY: nextPanTarget.y,
  };
}

/**
 * Applies an incremental relative zoom delta ratio (e.g. `+0.04` for +4% zoom-in, `-0.04` for -4% zoom-out).
 * - When `commitLatchTarget !== null`, reverse/jitter inputs are ignored (One-Way Commit Latch).
 * - Within `±18%` deadzone, smoothly micro-deflects `targetZoom` without changing `activeTier`.
 * - Once cumulative excursion crosses `±18%` toward the opposite tier, latches one-way and snaps cleanly.
 */
export function applyCameraZoomDelta(rig: CameraRigState, deltaRatio: number): CameraRigState {
  if (!Number.isFinite(deltaRatio) || deltaRatio === 0) {
    return rig;
  }
  if (rig.commitLatchTarget !== null) {
    return rig;
  }

  const deadzone = rig.hysteresisDeadzoneRatio;
  const nextAccum = clamp(rig.accumulatedZoomDeltaRatio + deltaRatio, -0.6, 0.6);

  if (rig.activeTier === 'BUILDING_OVERVIEW' && nextAccum >= deadzone) {
    return commitSnapToTier(rig, 'ROOM_FOCUS');
  }
  if (rig.activeTier === 'ROOM_FOCUS' && nextAccum <= -deadzone) {
    return commitSnapToTier(rig, 'BUILDING_OVERVIEW');
  }

  const baseZoom = getTierBaseZoom(rig, rig.activeTier);
  const boundedAccum = clamp(nextAccum, -deadzone, deadzone);
  const microTargetZoom = clamp(
    baseZoom * (1 + boundedAccum * rig.microDeflectGain),
    CAMERA_MIN_ZOOM,
    CAMERA_MAX_ZOOM
  );

  return {
    ...rig,
    gestureActive: true,
    accumulatedZoomDeltaRatio: nextAccum,
    targetZoom: microTargetZoom,
  };
}

/**
 * Evaluates a direct gesture excursion ratio (`offsetRatio` relative to active tier or critical midpoint)
 * such as pinch-zoom scale or high-frequency wheel oscillation around a threshold.
 * Sub-`±18%` excursions micro-adjust without flipping tier (`snapFlipCount === 0`);
 * crossing `±18%` toward the opposite tier engages the One-Way Commit Latch.
 */
export function applyCameraZoomExcursionRatio(
  rig: CameraRigState,
  excursionRatio: number
): CameraRigState {
  if (!Number.isFinite(excursionRatio)) {
    return rig;
  }
  if (rig.commitLatchTarget !== null) {
    return rig;
  }

  const deadzone = rig.hysteresisDeadzoneRatio;
  const clampedExcursion = clamp(excursionRatio, -0.6, 0.6);

  if (rig.activeTier === 'BUILDING_OVERVIEW' && clampedExcursion >= deadzone) {
    return commitSnapToTier(rig, 'ROOM_FOCUS');
  }
  if (rig.activeTier === 'ROOM_FOCUS' && clampedExcursion <= -deadzone) {
    return commitSnapToTier(rig, 'BUILDING_OVERVIEW');
  }

  const baseZoom = getTierBaseZoom(rig, rig.activeTier);
  const microTargetZoom = clamp(
    baseZoom * (1 + clamp(clampedExcursion, -deadzone, deadzone) * rig.microDeflectGain),
    CAMERA_MIN_ZOOM,
    CAMERA_MAX_ZOOM
  );

  return {
    ...rig,
    gestureActive: true,
    accumulatedZoomDeltaRatio: clampedExcursion,
    targetZoom: microTargetZoom,
  };
}

/**
 * Releases an active sub-threshold zoom gesture so the spring pulls cleanly back to the current tier's anchor zoom.
 */
export function releaseCameraZoomGesture(rig: CameraRigState): CameraRigState {
  if (rig.commitLatchTarget !== null) {
    return rig;
  }
  const baseZoom = getTierBaseZoom(rig, rig.activeTier);
  return {
    ...rig,
    gestureActive: false,
    accumulatedZoomDeltaRatio: 0,
    targetZoom: baseZoom,
  };
}

/**
 * Explicitly selects a zoom tier (`BUILDING_OVERVIEW` or `ROOM_FOCUS`) via HUD button,
 * engaging the One-Way Commit Latch for crisp critically damped transition.
 */
export function setCameraZoomTier(rig: CameraRigState, targetTier: CameraZoomTier): CameraRigState {
  if (rig.activeTier === targetTier && rig.commitLatchTarget === null) {
    const baseZoom = getTierBaseZoom(rig, targetTier);
    const panBounds = computeCameraPanBounds(rig.worldDims, rig.viewportDims, baseZoom);
    const panTarget = computeAnchorPanTargetPx(rig.anchorUv, rig.worldDims, baseZoom, targetTier, panBounds);
    return {
      ...rig,
      gestureActive: false,
      accumulatedZoomDeltaRatio: 0,
      panBounds,
      targetZoom: baseZoom,
      targetPanX: panTarget.x,
      targetPanY: panTarget.y,
    };
  }
  return commitSnapToTier(rig, targetTier);
}

/**
 * Applies user drag pan delta in screen pixels, clamped cleanly against `rig.panBounds`
 * without altering zoom tier or triggering boundary ping-pong.
 */
export function applyCameraPanDelta(rig: CameraRigState, deltaPxX: number, deltaPxY: number): CameraRigState {
  if (!Number.isFinite(deltaPxX) || !Number.isFinite(deltaPxY)) {
    return rig;
  }
  if (rig.commitLatchTarget !== null) {
    return rig;
  }
  const nextTargetX = clamp(rig.targetPanX + deltaPxX, rig.panBounds.minX, rig.panBounds.maxX);
  const nextTargetY = clamp(rig.targetPanY + deltaPxY, rig.panBounds.minY, rig.panBounds.maxY);
  return {
    ...rig,
    targetPanX: nextTargetX,
    targetPanY: nextTargetY,
  };
}

/**
 * Advances the camera rig forward by `dtSec` seconds using exact analytical critically damped
 * springs (`zeta = 1.0`). Automatically releases `commitLatchTarget` once zoom and pan converge.
 */
export function stepCameraRig(rig: CameraRigState, dtSec: number): CameraRigState {
  if (!Number.isFinite(dtSec) || dtSec <= 0) {
    return rig;
  }

  // When gesture is inactive and not latched, decay any residual sub-deadzone deflection back to base tier
  let desiredZoom = rig.targetZoom;
  let nextAccum = rig.accumulatedZoomDeltaRatio;
  if (!rig.gestureActive && rig.commitLatchTarget === null && nextAccum !== 0) {
    nextAccum = 0;
    desiredZoom = getTierBaseZoom(rig, rig.activeTier);
  }

  const steppedZoom = stepCriticallyDampedScalar(
    rig.zoom,
    rig.velZoom,
    desiredZoom,
    rig.springOmega,
    dtSec
  );
  const steppedPanX = stepCriticallyDampedScalar(
    rig.panX,
    rig.velPanX,
    rig.targetPanX,
    rig.springOmega,
    dtSec
  );
  const steppedPanY = stepCriticallyDampedScalar(
    rig.panY,
    rig.velPanY,
    rig.targetPanY,
    rig.springOmega,
    dtSec
  );

  // Outer monotonic envelope clamp prevents any pan boundary ping-pong during cross-tier transitions
  const envMinX = Math.min(rig.panX, rig.panBounds.minX);
  const envMaxX = Math.max(rig.panX, rig.panBounds.maxX);
  const envMinY = Math.min(rig.panY, rig.panBounds.minY);
  const envMaxY = Math.max(rig.panY, rig.panBounds.maxY);
  const nextPanX = clamp(steppedPanX.value, envMinX, envMaxX);
  const nextPanY = clamp(steppedPanY.value, envMinY, envMaxY);
  const nextVelPanX = nextPanX !== steppedPanX.value ? 0 : steppedPanX.velocity;
  const nextVelPanY = nextPanY !== steppedPanY.value ? 0 : steppedPanY.velocity;

  let nextLatch = rig.commitLatchTarget;
  if (nextLatch !== null) {
    const zoomSettled =
      Math.abs(steppedZoom.value - desiredZoom) <= LATCH_RELEASE_ZOOM_EPS &&
      Math.abs(steppedZoom.velocity) <= LATCH_RELEASE_VEL_EPS;
    const panSettled =
      Math.abs(nextPanX - rig.targetPanX) <= 0.05 &&
      Math.abs(nextPanY - rig.targetPanY) <= 0.05;
    if (zoomSettled && panSettled) {
      nextLatch = null;
    }
  }

  return {
    ...rig,
    targetZoom: desiredZoom,
    accumulatedZoomDeltaRatio: nextAccum,
    zoom: steppedZoom.value,
    velZoom: steppedZoom.velocity,
    panX: nextPanX,
    velPanX: nextVelPanX,
    panY: nextPanY,
    velPanY: nextVelPanY,
    commitLatchTarget: nextLatch,
  };
}

function escapeXml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function fmtNum(n: number, digits = 2): string {
  return Number.isFinite(n) ? n.toFixed(digits) : '0.00';
}

/**
 * Bright-Glass Visual Debug SVG Generator (`[原 #2, #11]`, `UI_STANDARD.md` Rule 5 & Rule 7):
 * Strictly uses atmospheric light frosted-glass colors (zero dark solid fills like `#0E1013` or `#171E1B`
 * and zero SaaS blue). Draws:
 * 1. Pan boundary box (`panBounds`)
 * 2. Current `anchorUv` screen-projected crosshair
 * 3. `±18%` Bi-Stable Hysteresis Deadzone concentric rings + excursion gauge arc
 * 4. Critically damped spring velocity vector arrow (`velPanX`, `velPanY`, `velZoom`)
 * 5. Compact lock & tier telemetry status pill
 */
export function renderCameraDebugOverlaySvg(
  rig: CameraRigState,
  viewportW: number,
  viewportH: number
): string {
  const vw = Math.max(240, Math.round(sanitizePositiveDim(viewportW, 1280)));
  const vh = Math.max(180, Math.round(sanitizePositiveDim(viewportH, 720)));
  const cx = vw * 0.5;
  const cy = vh * 0.5;

  // 1. Pan boundary frame around viewport center (scaled down slightly if huge so always visible)
  const boundLeft = clamp(cx + rig.panBounds.minX, 16, cx);
  const boundRight = clamp(cx + rig.panBounds.maxX, cx, vw - 16);
  const boundTop = clamp(cy + rig.panBounds.minY, 16, cy);
  const boundBottom = clamp(cy + rig.panBounds.maxY, cy, vh - 16);
  const boundW = Math.max(12, boundRight - boundLeft);
  const boundH = Math.max(12, boundBottom - boundTop);

  // 2. Projected anchor UV screen position
  const anchorScreenX = clamp(
    cx + (rig.anchorUv[0] - 0.5) * rig.worldDims.w * rig.zoom + rig.panX,
    20,
    vw - 20
  );
  const anchorScreenY = clamp(
    cy + (rig.anchorUv[1] - 0.5) * rig.worldDims.h * rig.zoom + rig.panY,
    20,
    vh - 20
  );

  // 3. ±18% Hysteresis Deadzone Rings centered at viewport center
  const baseRingR = Math.round(Math.min(vw, vh) * 0.14);
  const innerDeadzoneR = Math.max(16, Math.round(baseRingR * (1 - rig.hysteresisDeadzoneRatio)));
  const outerDeadzoneR = Math.round(baseRingR * (1 + rig.hysteresisDeadzoneRatio));
  const liveRatio = clamp(
    rig.accumulatedZoomDeltaRatio,
    -rig.hysteresisDeadzoneRatio,
    rig.hysteresisDeadzoneRatio
  );
  const liveProbeR = Math.max(12, baseRingR * (1 + liveRatio));

  // 4. Velocity vector (pan velocity + zoom rate indicator)
  const vecScale = 0.18;
  const rawVecX = rig.velPanX * vecScale;
  const rawVecY = rig.velPanY * vecScale - rig.velZoom * 42;
  const vecMag = Math.hypot(rawVecX, rawVecY);
  const maxVecLen = Math.min(vw, vh) * 0.22;
  const vecClampScale = vecMag > maxVecLen && vecMag > 1e-6 ? maxVecLen / vecMag : 1.0;
  const vx = rawVecX * vecClampScale;
  const vy = rawVecY * vecClampScale;
  const tipX = anchorScreenX + vx;
  const tipY = anchorScreenY + vy;

  let arrowHeadPath = '';
  if (vecMag > 0.75) {
    const ux = vx / vecMag;
    const uy = vy / vecMag;
    const headLen = 8;
    const headHalfW = 4.5;
    const bx = tipX - ux * headLen;
    const by = tipY - uy * headLen;
    const lx = bx - uy * headHalfW;
    const ly = by + ux * headHalfW;
    const rx = bx + uy * headHalfW;
    const ry = by - ux * headHalfW;
    arrowHeadPath = `<polygon points="${fmtNum(tipX, 1)},${fmtNum(tipY, 1)} ${fmtNum(lx, 1)},${fmtNum(ly, 1)} ${fmtNum(rx, 1)},${fmtNum(ry, 1)}" fill="#D4954A" fill-opacity="0.92" />`;
  }

  // 5. Telemetry status code (Bright-Glass palette: light frosted ivory/mint, sage/amber strokes)
  const latchCode = rig.commitLatchTarget ? `LATCH:${rig.commitLatchTarget}` : 'LATCH:IDLE';
  const deadzonePct = Math.round(rig.hysteresisDeadzoneRatio * 100);
  const statusLine1 = `${rig.activeTier} · Z:${fmtNum(rig.zoom, 2)}x -> ${fmtNum(rig.targetZoom, 2)}x · ${latchCode}`;
  const statusLine2 = `UV:(${fmtNum(rig.anchorUv[0], 3)},${fmtNum(rig.anchorUv[1], 3)}) · DZ:±${deadzonePct}% (${fmtNum(rig.accumulatedZoomDeltaRatio * 100, 1)}%) · FLIPS:${rig.snapFlipCount} · ζ=1.0`;

  const latchStroke = rig.commitLatchTarget ? '#D4954A' : '#4C9A8E';
  const latchBadgeFill = rig.commitLatchTarget ? '#FDF4E7' : '#EEF7F5';

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${vw}" height="${vh}" viewBox="0 0 ${vw} ${vh}" fill="none" data-overlay="nagi-camera-debug-bright-glass">`,
    `  <defs>`,
    `    <linearGradient id="nagiCamGlassBg" x1="0" y1="0" x2="0" y2="1">`,
    `      <stop offset="0%" stop-color="#FAFDFC" stop-opacity="0.88" />`,
    `      <stop offset="100%" stop-color="#EDF5F3" stop-opacity="0.82" />`,
    `    </linearGradient>`,
    `    <linearGradient id="nagiCamDeadzoneBand" x1="0" y1="0" x2="1" y2="1">`,
    `      <stop offset="0%" stop-color="#DDF0EC" stop-opacity="0.28" />`,
    `      <stop offset="100%" stop-color="#F6EFE2" stop-opacity="0.24" />`,
    `    </linearGradient>`,
    `  </defs>`,
    `  <!-- 1. Pan Bounds Frame -->`,
    `  <rect x="${fmtNum(boundLeft, 1)}" y="${fmtNum(boundTop, 1)}" width="${fmtNum(boundW, 1)}" height="${fmtNum(boundH, 1)}" rx="12" stroke="#76B3A8" stroke-width="1.5" stroke-dasharray="6 4" fill="#F4FAF8" fill-opacity="0.12" />`,
    `  <!-- 2. ±18% Bi-Stable Hysteresis Deadzone Rings -->`,
    `  <circle cx="${fmtNum(cx, 1)}" cy="${fmtNum(cy, 1)}" r="${outerDeadzoneR}" stroke="#7BB5AA" stroke-width="1.25" stroke-dasharray="4 3" fill="url(#nagiCamDeadzoneBand)" />`,
    `  <circle cx="${fmtNum(cx, 1)}" cy="${fmtNum(cy, 1)}" r="${baseRingR}" stroke="#4C9A8E" stroke-width="1.5" fill="none" />`,
    `  <circle cx="${fmtNum(cx, 1)}" cy="${fmtNum(cy, 1)}" r="${innerDeadzoneR}" stroke="#7BB5AA" stroke-width="1.25" stroke-dasharray="4 3" fill="#FAFDFC" fill-opacity="0.10" />`,
    `  <circle cx="${fmtNum(cx, 1)}" cy="${fmtNum(cy, 1)}" r="${fmtNum(liveProbeR, 1)}" stroke="${latchStroke}" stroke-width="2" fill="none" />`,
    `  <!-- 3. Current Anchor Crosshair -->`,
    `  <g data-element="anchor-crosshair">`,
    `    <circle cx="${fmtNum(anchorScreenX, 1)}" cy="${fmtNum(anchorScreenY, 1)}" r="10" stroke="#4C9A8E" stroke-width="1.75" fill="#F7FCFB" fill-opacity="0.72" />`,
    `    <line x1="${fmtNum(anchorScreenX - 16, 1)}" y1="${fmtNum(anchorScreenY, 1)}" x2="${fmtNum(anchorScreenX + 16, 1)}" y2="${fmtNum(anchorScreenY, 1)}" stroke="#4C9A8E" stroke-width="1.5" />`,
    `    <line x1="${fmtNum(anchorScreenX, 1)}" y1="${fmtNum(anchorScreenY - 16, 1)}" x2="${fmtNum(anchorScreenX, 1)}" y2="${fmtNum(anchorScreenY + 16, 1)}" stroke="#4C9A8E" stroke-width="1.5" />`,
    `  </g>`,
    `  <!-- 4. Critically Damped Spring Velocity Vector -->`,
    `  <g data-element="damping-velocity-vector">`,
    `    <line x1="${fmtNum(anchorScreenX, 1)}" y1="${fmtNum(anchorScreenY, 1)}" x2="${fmtNum(tipX, 1)}" y2="${fmtNum(tipY, 1)}" stroke="#D4954A" stroke-width="2.2" stroke-linecap="round" />`,
    arrowHeadPath ? `    ${arrowHeadPath}` : `    <circle cx="${fmtNum(anchorScreenX, 1)}" cy="${fmtNum(anchorScreenY, 1)}" r="2.5" fill="#D4954A" />`,
    `  </g>`,
    `  <!-- 5. Bright-Glass Telemetry Pill -->`,
    `  <g transform="translate(14, 14)" data-element="latch-status-pill">`,
    `    <rect x="0" y="0" width="${Math.min(vw - 28, 468)}" height="46" rx="12" fill="url(#nagiCamGlassBg)" stroke="${latchStroke}" stroke-width="1.25" />`,
    `    <rect x="10" y="9" width="8" height="28" rx="4" fill="${latchBadgeFill}" stroke="${latchStroke}" stroke-width="1" />`,
    `    <text x="26" y="21" fill="#46635F" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="11" font-weight="600">${escapeXml(statusLine1)}</text>`,
    `    <text x="26" y="36" fill="#64827E" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="10">${escapeXml(statusLine2)}</text>`,
    `  </g>`,
    `</svg>`,
  ].join('\n');
}

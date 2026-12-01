/**
 * Decoupled 6-Slot 2D+IK Chibi Skeleton Solver & Canvas Rasterizer (`src/ui/scene/chibi/`).
 * Ported cleanly from Project Nagi's validated 2-bone IK + 8-segment seamless limb skinning
 * without legacy DOM dependencies so frames composite directly into WebGL2 Pass 2 at 60fps.
 */
import { CHIBI_RIG_CANVAS_H, CHIBI_RIG_CANVAS_W } from './chibiRigAssets.ts';

export type ChibiActionClip = 'idle' | 'walk' | 'stop' | 'serve';
export type ChibiGaitStyle = 'natural' | 'bouncy' | 'subtle';
export type ChibiIdleVariant = 'calm' | 'look' | 'ponder' | 'stretch' | 'inspect';
export type ChibiPartId = 'farArm' | 'farLeg' | 'nearLeg' | 'torso' | 'nearArm' | 'head';
export type KframeViewSide = 'front' | 'back';

export interface SlicedPart {
  readonly canvas: HTMLCanvasElement;
  readonly w: number;
  readonly h: number;
}

export interface PreparedChibiAtlas {
  readonly headOpen: SlicedPart;
  readonly headHalf: SlicedPart;
  readonly headClosed: SlicedPart;
  readonly headTargetScale?: number;
  readonly headPivotX?: number;
  readonly headPivotY?: number;
  readonly torso: SlicedPart;
  readonly torsoAspect: number;
  readonly nearArm: SlicedPart;
  readonly farArm: SlicedPart;
  readonly nearLeg: SlicedPart;
  readonly farLeg: SlicedPart;
  readonly nearArmPivotX?: number;
  readonly farArmPivotX?: number;
  readonly isClosedFist?: boolean;
}

export interface JointNode {
  readonly x: number;
  readonly y: number;
  readonly worldDeg: number;
}

export interface SolvedSkeleton {
  readonly pelvis: JointNode;
  readonly spine: JointNode;
  readonly neck: JointNode;
  readonly head: JointNode;
  readonly nearShoulder: JointNode;
  readonly nearElbow: JointNode;
  readonly nearWrist: JointNode;
  readonly farShoulder: JointNode;
  readonly farElbow: JointNode;
  readonly farWrist: JointNode;
  readonly nearHip: JointNode;
  readonly nearKnee: JointNode;
  readonly nearAnkle: JointNode;
  readonly farHip: JointNode;
  readonly farKnee: JointNode;
  readonly farAnkle: JointNode;
  readonly nearKneeFlexDeg: number;
  readonly farKneeFlexDeg: number;
  readonly nearElbowFlexDeg: number;
  readonly farElbowFlexDeg: number;
  readonly nearFootWorldDeg: number;
  readonly farFootWorldDeg: number;
  readonly nearLegLift: number;
  readonly farLegLift: number;
  readonly chestBreathScale: number;
  readonly squashX: number;
  readonly stretchY: number;
  readonly groundY: number;
  readonly groundShadowScale: number;
  readonly blinkAmount: number;
}

export interface SkeletonSolveInput {
  readonly clip: ChibiActionClip;
  readonly gait: ChibiGaitStyle;
  readonly timeSec: number;
  readonly stridePhase: number;
  readonly speedRatio: number;
  readonly accelLean: number;
  readonly actorSeed: number;
  readonly canvasW: number;
  readonly canvasH: number;
  readonly torsoAspect?: number;
  readonly isBackView?: boolean;
  readonly stopProgress?: number;
  readonly stopEntryPhase?: number;
  readonly idleVariant?: ChibiIdleVariant;
  readonly idleVariantEnvelope?: number;
}

interface NominalPartPlacement {
  readonly anchorX: number;
  readonly anchorY: number;
  readonly targetH: number;
  readonly pivotX: number;
  readonly pivotY: number;
}

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
const PART_PAD = 4;

const GIZMO_COL_GOLD = '#B89066';
const GIZMO_COL_MUTED = '#5D707B';
const GIZMO_COL_INK = '#182232';

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function clampWithDeadzone(
  val: number,
  minB: number,
  maxB: number,
  deadzone = 0.0005
): number {
  if (minB >= maxB - deadzone) return minB;
  return Math.max(minB, Math.min(maxB, val));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / Math.max(1e-5, edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function computeActorSeed(id: string): number {
  let hash = 2166136261;
  for (let i = 0; i < id.length; i += 1) {
    hash ^= id.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return ((hash >>> 0) % 1000) / 1000;
}

export function computeBlinkAmount(timeSec: number, actorSeed: number): number {
  const t = Math.max(0, timeSec) + actorSeed * 7.3;
  const cycleLen = 4.8 + actorSeed * 1.8;
  const cycleIdx = Math.floor(t / cycleLen);
  const localT = t - cycleIdx * cycleLen;
  const jitter = (((Math.sin(cycleIdx * 12.9898 + actorSeed * 78.233) * 43758.5453) % 1) + 1) % 1;
  const blinkStart = 0.65 + jitter * 0.9;
  const singleDur = 0.15;

  const evalPulse = (dt: number): number => {
    if (dt < 0 || dt > singleDur) return 0;
    const u = dt / singleDur;
    if (u < 0.42) return smoothstep(0, 0.42, u);
    return 1 - smoothstep(0.42, 1, u);
  };

  let amount = evalPulse(localT - blinkStart);
  if (jitter > 0.76) {
    amount = Math.max(amount, evalPulse(localT - (blinkStart + 0.21)));
  }
  return clamp(amount, 0, 1);
}

export function getNominalPartPlacement(
  partId: ChibiPartId,
  viewSide: KframeViewSide,
  torsoAspect = 0.78,
  isClosedFist = false
): NominalPartPlacement {
  const isBack = viewSide === 'back';
  const extraX = torsoAspect > 0.9 ? 4 : 0;
  const extraY = torsoAspect > 0.9 ? 4 : 0;
  const pelvisX = CHIBI_RIG_CANVAS_W * 0.5;
  const pelvisY = isBack ? CHIBI_RIG_CANVAS_H - 131 : CHIBI_RIG_CANVAS_H - 136;
  const neckX = pelvisX;
  const neckY = pelvisY - (isBack ? 94 : 98);

  switch (partId) {
    case 'head':
      return {
        anchorX: neckX - 3,
        anchorY: neckY,
        targetH: isBack ? 220.6 : 237.8,
        pivotX: isBack ? 0.5278 : 0.5282,
        pivotY: isBack ? 0.8379 : 0.7872,
      };
    case 'torso':
      return {
        anchorX: pelvisX,
        anchorY: pelvisY,
        targetH: isBack ? 140.5 : 145.8,
        pivotX: isBack ? 0.4684 : 0.4691,
        pivotY: isBack ? 0.8373 : 0.8081,
      };
    case 'nearArm':
      return {
        anchorX: pelvisX + (isBack ? 18.5 + extraX : -30.5 - extraX),
        anchorY: neckY + (isBack ? 44 : 47) + extraY,
        targetH: isClosedFist ? (isBack ? 105.4 : 102.2) : isBack ? 124.0 : 121.5,
        pivotX: isBack ? 0.51 : 0.556,
        pivotY: isClosedFist ? 0.226 : isBack ? 0.192 : 0.19,
      };
    case 'farArm':
      return {
        anchorX: pelvisX + (isBack ? -27 - extraX : 24 + extraX),
        anchorY: neckY + (isBack ? 25 : 19) + extraY,
        targetH: isClosedFist ? (isBack ? 73.0 : 77.9) : isBack ? 74.5 : 91.5,
        pivotX: isBack ? 0.545 : 0.435,
        pivotY: isClosedFist ? (isBack ? 0.25 : 0.205) : isBack ? 0.245 : 0.175,
      };
    case 'nearLeg':
      return {
        anchorX: pelvisX + (isBack ? 24 : -15),
        anchorY: pelvisY + (isBack ? 11 : 16),
        targetH: isBack ? 116.0 : 115.4,
        pivotX: isBack ? 0.4827 : 0.4706,
        pivotY: isBack ? 0.1786 : 0.1771,
      };
    case 'farLeg':
      return {
        anchorX: pelvisX + (isBack ? -15 : 24),
        anchorY: pelvisY + (isBack ? -12 : -6),
        targetH: isBack ? 120.9 : 117.3,
        pivotX: isBack ? 0.4718 : 0.4825,
        pivotY: isBack ? 0.1948 : 0.1843,
      };
  }
}

function stepUpBone(parent: JointNode, length: number, localDeg: number): JointNode {
  const worldDeg = parent.worldDeg + localDeg;
  const rad = worldDeg * DEG_TO_RAD;
  return {
    x: parent.x + length * Math.sin(rad),
    y: parent.y - length * Math.cos(rad),
    worldDeg,
  };
}

function stepDownBone(originX: number, originY: number, length: number, worldDeg: number): JointNode {
  const rad = worldDeg * DEG_TO_RAD;
  return {
    x: originX - length * Math.sin(rad),
    y: originY + length * Math.cos(rad),
    worldDeg,
  };
}

function solveTwoBoneLegIK(
  hx: number,
  hy: number,
  tx: number,
  ty: number,
  l1: number,
  l2: number
): {
  thighWorldDeg: number;
  kneeFlexDeg: number;
  shinWorldDeg: number;
  knee: JointNode;
  ankle: JointNode;
} {
  const dx = tx - hx;
  const dy = Math.max(8, ty - hy);
  const dist = Math.hypot(dx, dy);
  const d = clamp(dist, Math.abs(l1 - l2) + 2, (l1 + l2) * 0.9994);
  const baseRad = Math.atan2(-dx, dy);
  const cosA = clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1);
  const cosK = clamp((l1 * l1 + l2 * l2 - d * d) / (2 * l1 * l2), -1, 1);
  const thighWorldDeg = (baseRad - Math.acos(cosA)) * RAD_TO_DEG;
  const kneeFlexDeg = Math.max(0, (Math.PI - Math.acos(cosK)) * RAD_TO_DEG);
  const shinWorldDeg = thighWorldDeg + kneeFlexDeg;
  const kneeBase = stepDownBone(hx, hy, l1, thighWorldDeg);
  const knee: JointNode = { x: kneeBase.x, y: kneeBase.y, worldDeg: shinWorldDeg };
  const ankle = stepDownBone(knee.x, knee.y, l2, shinWorldDeg);
  return { thighWorldDeg, kneeFlexDeg, shinWorldDeg, knee, ankle };
}

function evalCyclicFootTrajectory(
  phi: number,
  xFwd: number,
  xBack: number,
  liftH: number,
  isoSlope: number,
  baseAnkleY: number,
  nomHipX: number
): { tx: number; ty: number; swingBell: number } {
  const s = Math.sin(phi);
  const c = Math.cos(phi);
  const uX = clamp(s - 0.12 * Math.sin(2 * phi), -1, 1);
  const dx = 0.5 * (xFwd - xBack) - 0.5 * (xFwd + xBack) * uX;
  const v = clamp(-c, 0, 1);
  const swingBell = v * v * (2.2 - 1.2 * v) * (1 + 0.3 * s);
  const groundFollow = Math.tanh((dx * isoSlope) / 4.8) * 4.8;
  return {
    tx: nomHipX + dx,
    ty: baseAnkleY + groundFollow - swingBell * liftH,
    swingBell,
  };
}

function evalSmoothFootDeg(
  shinDeg: number,
  bell: number,
  sn: number,
  cn: number,
  gaitScale: number
): number {
  const bellClamped = clamp(bell, 0, 1);
  const frontReach = Math.pow(0.5 - 0.5 * sn, 2.2) * (0.5 + 0.5 * clamp(cn + 0.35, -1, 1));
  const dorsi = -12.0 * gaitScale * frontReach * (1 - bellClamped * 0.75);
  return shinDeg * (0.28 + 0.56 * bellClamped) + bell * (6.0 * gaitScale) + dorsi;
}

function dampedStopSurge(u: number, lag: number, freq: number, decay: number): number {
  const t = u - lag;
  if (t <= 0) return 0;
  return (
    Math.sin(t * freq) *
    Math.exp(-decay * t) *
    smoothstep(0, 0.14, t) *
    (1 - smoothstep(0.76, 1.0, u))
  );
}

function getCombo3ShoulderOffsets(isBackView: boolean, isWideSleeve: boolean) {
  const sleeveExtraX = isWideSleeve ? 4 : 0;
  const sleeveExtraY = isWideSleeve ? 4 : 0;
  return {
    nearShX: isBackView ? 18.5 + sleeveExtraX : -30.5 - sleeveExtraX,
    nearShY: (isBackView ? 44 : 47) + sleeveExtraY,
    farShX: isBackView ? -27 - sleeveExtraX : 24 + sleeveExtraX,
    farShY: (isBackView ? 25 : 19) + sleeveExtraY,
  };
}

function solveChibiStopSkeleton(input: SkeletonSolveInput): SolvedSkeleton {
  const { gait, timeSec, stridePhase, speedRatio, actorSeed, canvasH } = input;
  const isBackView = Boolean(input.isBackView);
  const isWideSleeve = (input.torsoAspect ?? 0.8) > 0.9;
  const u = clamp(input.stopProgress ?? stridePhase / (Math.PI * 2), 0, 1);
  const phi0 = input.stopEntryPhase ?? 1.15;
  const speedIn = clamp(speedRatio > 0 ? speedRatio : 1, 0.25, 1);
  const gaitScale = gait === 'bouncy' ? 1.18 : gait === 'subtle' ? 0.72 : 1.0;

  const walk0 = solveChibiSkeleton({ ...input, clip: 'walk', stridePhase: phi0, speedRatio: speedIn });
  const idle1 = solveChibiSkeleton({ ...input, clip: 'idle', stridePhase: 0, speedRatio: 0 });

  const nearIsAnchor = Math.cos(phi0) >= 0;
  const tAnchor = smoothstep(0, 0.38, u);
  const tGather = smoothstep(0, 0.54, u);
  const nearT = nearIsAnchor ? tAnchor : tGather;
  const farT = nearIsAnchor ? tGather : tAnchor;

  const nearDist = clamp(Math.hypot(walk0.nearAnkle.x - idle1.nearAnkle.x, walk0.nearAnkle.y - idle1.nearAnkle.y) / 22, 0, 1) * speedIn;
  const farDist = clamp(Math.hypot(walk0.farAnkle.x - idle1.farAnkle.x, walk0.farAnkle.y - idle1.farAnkle.y) / 22, 0, 1) * speedIn;
  const nearCatch = nearIsAnchor ? 0 : nearDist;
  const farCatch = nearIsAnchor ? farDist : 0;
  const stepArc = Math.pow(Math.sin(Math.PI * clamp(u / 0.54, 0, 1)), 1.5);

  const nearTargetX = lerp(walk0.nearAnkle.x, idle1.nearAnkle.x, nearT);
  const nearTargetY = lerp(walk0.nearAnkle.y, idle1.nearAnkle.y, nearT) - stepArc * nearCatch * (10.5 * gaitScale);
  const farTargetX = lerp(walk0.farAnkle.x, idle1.farAnkle.x, farT);
  const farTargetY = lerp(walk0.farAnkle.y, idle1.farAnkle.y, farT) - stepArc * farCatch * (9.5 * gaitScale);

  const cushion = Math.pow(Math.sin(Math.PI * clamp((u - 0.12) / 0.68, 0, 1)), 1.6) * speedIn;
  const fwdGlide = dampedStopSurge(u, 0.0, 5.2, 3.0) * (1.8 * gaitScale * speedIn);
  const groundY = canvasH - 22;

  const pelvisX = lerp(walk0.pelvis.x, idle1.pelvis.x, smoothstep(0, 0.62, u)) + fwdGlide;
  let pelvisY = lerp(walk0.pelvis.y, idle1.pelvis.y, smoothstep(0, 0.68, u)) + cushion * (1.4 * gaitScale);
  const squashX = lerp(walk0.squashX, idle1.squashX, smoothstep(0, 0.5, u));
  const stretchY = lerp(walk0.stretchY, idle1.stretchY, smoothstep(0, 0.5, u));

  const nearLegLift = walk0.nearLegLift * (1 - nearT) + stepArc * nearCatch * 0.55;
  const farLegLift = walk0.farLegLift * (1 - farT) + stepArc * farCatch * 0.55;
  const nearForeshorten = 1 - nearLegLift * 0.08;
  const farForeshorten = 1 - farLegLift * 0.08;

  const hipDecay = 1 - smoothstep(0, 0.5, u);
  const nearHipX = pelvisX + lerp(idle1.nearHip.x - idle1.pelvis.x, walk0.nearHip.x - walk0.pelvis.x, hipDecay);
  const farHipX = pelvisX + lerp(idle1.farHip.x - idle1.pelvis.x, walk0.farHip.x - walk0.pelvis.x, hipDecay);
  let nearHipY = pelvisY + lerp(idle1.nearHip.y - idle1.pelvis.y, walk0.nearHip.y - walk0.pelvis.y, hipDecay) - stepArc * nearCatch * (3.5 * gaitScale);
  let farHipY = pelvisY + lerp(idle1.farHip.y - idle1.pelvis.y, walk0.farHip.y - walk0.pelvis.y, hipDecay) - stepArc * farCatch * (3.5 * gaitScale);

  const nearThighLen = 39.5 * stretchY * nearForeshorten;
  const nearShinLen = 30.2 * stretchY * nearForeshorten;
  const farThighLen = 39.5 * stretchY * farForeshorten;
  const farShinLen = 30.5 * stretchY * farForeshorten;

  let nearIK = solveTwoBoneLegIK(nearHipX, nearHipY, nearTargetX, nearTargetY, nearThighLen, nearShinLen);
  let farIK = solveTwoBoneLegIK(farHipX, farHipY, farTargetX, farTargetY, farThighLen, farShinLen);

  const ankleOver = Math.max(nearIK.ankle.y, farIK.ankle.y) - groundY;
  if (ankleOver > 0) {
    pelvisY -= ankleOver;
    nearHipY -= ankleOver;
    farHipY -= ankleOver;
    nearIK = solveTwoBoneLegIK(nearHipX, nearHipY, nearTargetX, nearTargetY, nearThighLen, nearShinLen);
    farIK = solveTwoBoneLegIK(farHipX, farHipY, farTargetX, farTargetY, farThighLen, farShinLen);
  }

  const pelvisWorldDeg =
    lerp(walk0.pelvis.worldDeg, idle1.pelvis.worldDeg, smoothstep(0, 0.8, u)) +
    dampedStopSurge(u, 0.02, 5.4, 3.2) * (1.6 * gaitScale * speedIn);
  const spineRelDeg =
    lerp(walk0.spine.worldDeg - walk0.pelvis.worldDeg, idle1.spine.worldDeg - idle1.pelvis.worldDeg, smoothstep(0, 0.76, u)) +
    dampedStopSurge(u, 0.06, 5.6, 3.0) * (3.8 * gaitScale * speedIn);
  const neckRelDeg = -spineRelDeg * 0.35;
  const headRelDeg =
    lerp(walk0.head.worldDeg - walk0.neck.worldDeg, idle1.head.worldDeg - idle1.neck.worldDeg, smoothstep(0, 0.84, u)) +
    dampedStopSurge(u, 0.15, 5.6, 2.8) * (4.5 * gaitScale * speedIn);

  const pelvis: JointNode = { x: pelvisX, y: pelvisY, worldDeg: pelvisWorldDeg };
  const spineLen = isBackView ? 44 : 46;
  const neckLen = isBackView ? 50 : 52;
  const spine = stepUpBone(pelvis, spineLen * stretchY, spineRelDeg);
  const neck = stepUpBone(spine, neckLen * stretchY, neckRelDeg);
  const head = stepUpBone(neck, 16 * stretchY, headRelDeg);

  const pendCos = Math.cos(u * 5.8) * Math.exp(-3.4 * u) * (1 - smoothstep(0.75, 1.0, u));
  const nearUpperArmDeg =
    idle1.nearShoulder.worldDeg +
    (walk0.nearShoulder.worldDeg - idle1.nearShoulder.worldDeg) * pendCos -
    dampedStopSurge(u, 0.09, 5.4, 2.9) * (11.0 * gaitScale * speedIn);
  const farUpperArmDeg =
    idle1.farShoulder.worldDeg +
    (walk0.farShoulder.worldDeg - idle1.farShoulder.worldDeg) * pendCos -
    dampedStopSurge(u, 0.09, 5.4, 2.9) * (9.5 * gaitScale * speedIn);

  const elbDecay = 1 - smoothstep(0, 0.82, u);
  const elbowStopSurge = Math.max(0, dampedStopSurge(u, 0.18, 5.2, 2.7));
  const nearElbowFlexDeg = Math.min(
    0,
    lerp(idle1.nearElbowFlexDeg, walk0.nearElbowFlexDeg, elbDecay) -
      elbowStopSurge * (14.5 * gaitScale * speedIn)
  );
  const farElbowFlexDeg = Math.min(
    0,
    lerp(idle1.farElbowFlexDeg, walk0.farElbowFlexDeg, elbDecay) -
      elbowStopSurge * (12.5 * gaitScale * speedIn)
  );

  const shDecay = 1 - smoothstep(0, 0.65, u);
  const s0 = Math.sin(phi0);
  const surgeFwd = dampedStopSurge(u, 0.08, 5.4, 3.0) * (1.2 * speedIn);
  const shTwistX = -s0 * (1.5 * gaitScale) * speedIn * shDecay - surgeFwd;
  const shTwistY = -s0 * (isBackView ? -1.0 : 1.0) * gaitScale * speedIn * shDecay;
  const shOff = getCombo3ShoulderOffsets(isBackView, isWideSleeve);
  const spineNeckHeight = isBackView ? 94 : 98;
  const breathLiftY = lerp(
    0,
    idle1.nearShoulder.y - (idle1.pelvis.y + (shOff.nearShY - spineNeckHeight) * idle1.stretchY),
    smoothstep(0.6, 1.0, u)
  );
  const torsoRad = spine.worldDeg * DEG_TO_RAD;
  const shCos = Math.cos(torsoRad);
  const shSin = Math.sin(torsoRad);
  const armpitPinDx = isBackView ? -Math.max(0, -nearUpperArmDeg - 12) * 0.18 : Math.max(0, -nearUpperArmDeg) * 0.18;
  const armPinScale = lerp(0, 1, Math.min(1, speedIn)) * (1 - smoothstep(0.55, 1.0, u));
  const nearRelX = shOff.nearShX * squashX - shTwistX + armpitPinDx * armPinScale;
  const farRelX = shOff.farShX * squashX + shTwistX;
  const nearRelY = (shOff.nearShY - spineNeckHeight) * stretchY - shTwistY;
  const farRelY = (shOff.farShY - spineNeckHeight) * stretchY + shTwistY;
  const upperArmLen = 31 * stretchY;
  const forearmLen = 34 * stretchY;

  const nearShoulder: JointNode = {
    x: pelvis.x + nearRelX * shCos - nearRelY * shSin,
    y: pelvis.y + nearRelX * shSin + nearRelY * shCos + breathLiftY,
    worldDeg: nearUpperArmDeg,
  };
  const farShoulder: JointNode = {
    x: pelvis.x + farRelX * shCos - farRelY * shSin,
    y: pelvis.y + farRelX * shSin + farRelY * shCos + breathLiftY,
    worldDeg: farUpperArmDeg,
  };
  const nearElbowBase = stepDownBone(nearShoulder.x, nearShoulder.y, upperArmLen, nearUpperArmDeg);
  const farElbowBase = stepDownBone(farShoulder.x, farShoulder.y, upperArmLen, farUpperArmDeg);
  const nearElbow: JointNode = { x: nearElbowBase.x, y: nearElbowBase.y, worldDeg: nearUpperArmDeg + nearElbowFlexDeg };
  const farElbow: JointNode = { x: farElbowBase.x, y: farElbowBase.y, worldDeg: farUpperArmDeg + farElbowFlexDeg };
  const nearWrist = stepDownBone(nearElbow.x, nearElbow.y, forearmLen, nearElbow.worldDeg);
  const farWrist = stepDownBone(farElbow.x, farElbow.y, forearmLen, farElbow.worldDeg);

  return {
    pelvis,
    spine,
    neck,
    head,
    nearShoulder,
    nearElbow,
    nearWrist,
    farShoulder,
    farElbow,
    farWrist,
    nearHip: { x: nearHipX, y: nearHipY, worldDeg: nearIK.thighWorldDeg },
    nearKnee: nearIK.knee,
    nearAnkle: nearIK.ankle,
    farHip: { x: farHipX, y: farHipY, worldDeg: farIK.thighWorldDeg },
    farKnee: farIK.knee,
    farAnkle: farIK.ankle,
    nearKneeFlexDeg: nearIK.kneeFlexDeg,
    farKneeFlexDeg: farIK.kneeFlexDeg,
    nearElbowFlexDeg,
    farElbowFlexDeg,
    nearFootWorldDeg: lerp(walk0.nearFootWorldDeg, idle1.nearFootWorldDeg, nearT) + stepArc * nearCatch * 6.0,
    farFootWorldDeg: lerp(walk0.farFootWorldDeg, idle1.farFootWorldDeg, farT) + stepArc * farCatch * 6.0,
    nearLegLift,
    farLegLift,
    chestBreathScale: lerp(walk0.chestBreathScale, idle1.chestBreathScale, smoothstep(0.6, 1.0, u)),
    squashX,
    stretchY,
    groundY,
    groundShadowScale: clamp(1 - (nearCatch * stepArc + farCatch * stepArc) * 0.03, 0.78, 1.02),
    blinkAmount: isBackView ? 0 : computeBlinkAmount(timeSec, actorSeed),
  };
}

export function solveChibiSkeleton(input: SkeletonSolveInput): SolvedSkeleton {
  if (input.clip === 'stop') {
    return solveChibiStopSkeleton(input);
  }
  const { clip, gait, timeSec, stridePhase, speedRatio, accelLean, actorSeed, canvasW, canvasH } = input;
  const isBackView = Boolean(input.isBackView);
  const isWideSleeve = (input.torsoAspect ?? 0.8) > 0.9;
  const moveBlend = clip === 'walk' ? smoothstep(0, 1, clamp(speedRatio, 0, 1)) : 0;
  const idleBlend = 1 - moveBlend;
  const serveBlend = clip === 'serve' ? 1 - moveBlend : 0;
  const vEnv = clamp(input.idleVariantEnvelope ?? 0, 0, 1) * idleBlend * (1 - serveBlend);
  const idleVariant = input.idleVariant ?? 'calm';

  const breathPhase = timeSec * 1.45 + actorSeed * Math.PI * 2;
  const breathWave = Math.sin(breathPhase);
  const breathLag = Math.sin(breathPhase - 0.55);
  const swayWave =
    Math.sin(timeSec * 0.48 + actorSeed * 3.1) * 0.65 +
    Math.sin(timeSec * 0.23 + actorSeed * 1.7) * 0.35;

  let varPelvisX = 0;
  let varPelvisY = 0;
  let varPelvisDeg = 0;
  let varSpineDeg = 0;
  let varHeadDeg = 0;
  let varNearArmDeg = 0;
  let varFarArmDeg = 0;
  let varNearElbowDeg = 0;
  let varFarElbowDeg = 0;
  let varBreathLiftY = 0;

  if (vEnv > 1e-4) {
    if (idleVariant === 'look') {
      const lookWave = Math.sin(timeSec * 1.35 + actorSeed * 5.1);
      varPelvisX = Math.sin(timeSec * 0.9 + actorSeed * 3.7) * 2.2 * vEnv;
      varSpineDeg = lookWave * 1.1 * vEnv;
      varHeadDeg = lookWave * 4.8 * vEnv;
      varNearElbowDeg = -4.0 * vEnv;
    } else if (idleVariant === 'ponder') {
      varPelvisY = 1.4 * vEnv;
      varPelvisDeg = -0.8 * vEnv;
      varHeadDeg = (4.2 + Math.sin(timeSec * 1.5 + actorSeed * 2.9) * 0.9) * vEnv;
      varNearArmDeg = (isBackView ? 18 : -34) * vEnv;
      varFarArmDeg = (isBackView ? -4 : 6) * vEnv;
      varNearElbowDeg = -26 * vEnv;
    } else if (idleVariant === 'stretch') {
      const stretchPulse = 0.72 + 0.28 * Math.sin(timeSec * 2.1 + actorSeed * 4.3);
      varPelvisY = -2.3 * stretchPulse * vEnv;
      varSpineDeg = -2.6 * stretchPulse * vEnv;
      varHeadDeg = -2.9 * stretchPulse * vEnv;
      varBreathLiftY = -2.4 * stretchPulse * vEnv;
      varNearArmDeg = (isBackView ? 12 : -18) * stretchPulse * vEnv;
      varFarArmDeg = (isBackView ? -12 : 16) * stretchPulse * vEnv;
      varNearElbowDeg = -12 * vEnv;
      varFarElbowDeg = -10 * vEnv;
    } else if (idleVariant === 'inspect') {
      const inspectWave = Math.sin(timeSec * 2.4 + actorSeed * 4.1);
      varPelvisDeg = 1.6 * vEnv;
      varSpineDeg = 2.0 * vEnv;
      varHeadDeg = 2.2 * vEnv;
      varNearArmDeg = ((isBackView ? 12 : -26) + inspectWave * 4.5) * vEnv;
      varFarArmDeg = (isBackView ? -5 : 14) * vEnv;
      varNearElbowDeg = (-17 + inspectWave * 4.0) * vEnv;
    }
  }

  const gaitScale = gait === 'bouncy' ? 1.18 : gait === 'subtle' ? 0.72 : 1.0;
  const bounceAmp = gait === 'bouncy' ? 4.6 : gait === 'subtle' ? 2.2 : 3.6;
  const s = Math.sin(stridePhase);
  const c = Math.cos(stridePhase);

  const idlePelvisX = (swayWave * 1.9 + varPelvisX) * idleBlend;
  const idlePelvisY = (0.58 + breathWave * 0.34 + varPelvisY) * idleBlend;
  const walkPelvisBob = -(0.5 + 0.5 * Math.cos(2 * (stridePhase - 0.35))) * bounceAmp * moveBlend;
  const walkPelvisSway = Math.sin(stridePhase - 0.25) * 0.9 * moveBlend;

  const pelvisWorldDeg =
    lerp(swayWave * 0.65 + varPelvisDeg, (gait === 'bouncy' ? 1.8 : gait === 'subtle' ? 0.8 : 1.2) + accelLean * 1.0, moveBlend) *
      (1 - serveBlend) +
    1.6 * serveBlend;
  const spineRelDeg = lerp(-swayWave * 0.45 + breathWave * 0.55 + varSpineDeg, Math.sin(stridePhase - 0.48) * 1.0 + 0.9 + accelLean * 1.2, moveBlend);
  const neckRelDeg = -spineRelDeg * 0.35;
  const headRelDeg = lerp(swayWave * 1.8 + breathLag * 1.1 + varHeadDeg, Math.sin(stridePhase - 0.98) * 0.6 - 0.3 - accelLean * 0.4, moveBlend);

  // Temporarily disable jelly-like squash/stretch per user request
  const squashX = 1.0;
  const stretchY = 1.0;

  const cx = canvasW * 0.5;
  const groundY = canvasH - 22;
  const baseNearAnkleY = isBackView ? canvasH - 51 : canvasH - 50;
  const baseFarAnkleY = isBackView ? canvasH - 73 : canvasH - 72;
  const airborneLift = gait === 'bouncy' ? Math.max(0, Math.abs(s) - 0.55) * 3.2 * moveBlend : 0;

  const idlePelvisBaseY = isBackView ? canvasH - 131 : canvasH - 136;
  const pelvisX = cx + idlePelvisX + walkPelvisSway;
  let pelvisY = lerp(idlePelvisBaseY, idlePelvisBaseY + 1.5, moveBlend) + idlePelvisY + walkPelvisBob - airborneLift;

  const isoSlope = isBackView ? -0.26 : 0.28;
  const nearHipBaseX = (isBackView ? 24 : -15) * squashX;
  const farHipBaseX = (isBackView ? -15 : 24) * squashX;
  const hipTwistX = s * (3.0 * gaitScale) * moveBlend;
  const hipTwistY = s * (isBackView ? -1.8 : 1.8) * gaitScale * moveBlend;

  const walkNearFoot = evalCyclicFootTrajectory(
    stridePhase,
    (isBackView ? 21.0 : 17.0) * gaitScale,
    (isBackView ? 21.0 : 23.5) * gaitScale,
    19.5 * gaitScale * moveBlend,
    isoSlope,
    baseNearAnkleY,
    pelvisX + nearHipBaseX
  );
  const walkFarFoot = evalCyclicFootTrajectory(
    stridePhase + Math.PI,
    (isBackView ? 17.0 : 21.0) * gaitScale,
    (isBackView ? 23.5 : 21.0) * gaitScale,
    18.5 * gaitScale * moveBlend,
    isoSlope,
    baseFarAnkleY,
    pelvisX + farHipBaseX
  );

  const nearLegLift = clamp(walkNearFoot.swingBell, 0, 1.2) * moveBlend;
  const farLegLift = clamp(walkFarFoot.swingBell, 0, 1.2) * moveBlend;
  const nearTargetX = lerp(cx + nearHipBaseX + (isBackView ? 0 : 0.5), walkNearFoot.tx, moveBlend);
  const nearTargetY = lerp(baseNearAnkleY, walkNearFoot.ty, moveBlend);
  const farTargetX = lerp(cx + farHipBaseX + (isBackView ? 0 : -0.5), walkFarFoot.tx, moveBlend);
  const farTargetY = lerp(baseFarAnkleY, walkFarFoot.ty, moveBlend);

  const nearForeshorten = 1 - nearLegLift * 0.08;
  const farForeshorten = 1 - farLegLift * 0.08;
  const nearThighLen = 39.5 * stretchY * nearForeshorten;
  const nearShinLen = 30.2 * stretchY * nearForeshorten;
  const farThighLen = 39.5 * stretchY * farForeshorten;
  const farShinLen = 30.5 * stretchY * farForeshorten;

  let nearHipY = pelvisY + (isBackView ? 11 : 16) - nearLegLift * (7.5 * gaitScale) - hipTwistY;
  let farHipY = pelvisY + (isBackView ? -12 : -6) - farLegLift * (7.5 * gaitScale) + hipTwistY;
  const nearHipX = pelvisX + nearHipBaseX - hipTwistX;
  const farHipX = pelvisX + farHipBaseX + hipTwistX;

  let nearIK = solveTwoBoneLegIK(nearHipX, nearHipY, nearTargetX, nearTargetY, nearThighLen, nearShinLen);
  let farIK = solveTwoBoneLegIK(farHipX, farHipY, farTargetX, farTargetY, farThighLen, farShinLen);

  const ankleOver = Math.max(nearIK.ankle.y, farIK.ankle.y) - groundY;
  if (ankleOver > 0) {
    pelvisY -= ankleOver;
    nearHipY -= ankleOver;
    farHipY -= ankleOver;
    nearIK = solveTwoBoneLegIK(nearHipX, nearHipY, nearTargetX, nearTargetY, nearThighLen, nearShinLen);
    farIK = solveTwoBoneLegIK(farHipX, farHipY, farTargetX, farTargetY, farThighLen, farShinLen);
  }

  const pelvis: JointNode = { x: pelvisX, y: pelvisY, worldDeg: pelvisWorldDeg };
  const nearFootWorldDeg = lerp(0, evalSmoothFootDeg(nearIK.shinWorldDeg, nearLegLift, s, c, gaitScale), moveBlend);
  const farFootWorldDeg = lerp(0, evalSmoothFootDeg(farIK.shinWorldDeg, farLegLift, -s, -c, gaitScale), moveBlend);

  const nArmS = -s;
  const fArmS = s;
  const nearUpperArmDeg =
    lerp(
      (isBackView ? -16.5 : 13.5) + breathLag * 2.6 + swayWave * 1.5 + varNearArmDeg,
      (isBackView ? -12.5 : 7.5) + (isBackView ? 19.5 * nArmS + nArmS * nArmS : 24.5 * nArmS + 1.5 * nArmS * nArmS) * gaitScale,
      moveBlend
    ) *
      (1 - serveBlend) +
    (-13.0 + Math.sin(timeSec * 2.2 + actorSeed) * 2.5) * serveBlend;
  const farUpperArmDeg =
    lerp(
      (isBackView ? 19.5 : -30.0) - breathLag * 2.2 - swayWave * 1.3 + varFarArmDeg,
      (isBackView ? 14.0 : -18.0) + (isBackView ? 18.0 * fArmS + fArmS * fArmS : 22.0 * fArmS + fArmS * fArmS) * gaitScale,
      moveBlend
    ) *
      (1 - serveBlend) +
    (-5.0 + Math.cos(timeSec * 2.2 + actorSeed) * 1.5) * serveBlend;

  const nearElbowFlexDeg = Math.min(
    0,
    lerp(
      -6.5 - breathLag * 3.2 + varNearElbowDeg,
      -(isBackView ? 18.0 : 20.5) * gaitScale * Math.pow(0.5 + 0.5 * Math.sin(stridePhase - 0.78), 2.2),
      moveBlend
    ) *
      (1 - serveBlend) +
      (-18.0 + Math.sin(timeSec * 2.2 + actorSeed - 0.4) * 3.0) * serveBlend
  );
  const farElbowFlexDeg = Math.min(
    0,
    lerp(
      -6.0 - breathLag * 2.4 + varFarElbowDeg,
      -(isBackView ? 20.5 : 18.0) * gaitScale * Math.pow(0.5 - 0.5 * Math.sin(stridePhase - 0.78), 2.2),
      moveBlend
    ) *
      (1 - serveBlend) +
      -10.0 * serveBlend
  );

  const spineLen = isBackView ? 44 : 46;
  const neckLen = isBackView ? 50 : 52;
  const spine = stepUpBone(pelvis, spineLen * stretchY, spineRelDeg);
  const neck = stepUpBone(spine, neckLen * stretchY, neckRelDeg);
  const head = stepUpBone(neck, 16 * stretchY, headRelDeg);

  const breathLiftY = (-breathWave * 2.35 + varBreathLiftY) * idleBlend;
  const torsoRad = spine.worldDeg * DEG_TO_RAD;
  const shCos = Math.cos(torsoRad);
  const shSin = Math.sin(torsoRad);
  const shTwistX = -s * (1.5 * gaitScale) * moveBlend;
  const shTwistY = -s * (isBackView ? -1.0 : 1.0) * gaitScale * moveBlend;
  const shOff = getCombo3ShoulderOffsets(isBackView, isWideSleeve);
  const spineNeckHeight = isBackView ? 94 : 98;
  const armpitPinDx = isBackView ? -Math.max(0, -nearUpperArmDeg - 12) * 0.18 : Math.max(0, -nearUpperArmDeg) * 0.18;
  const nearRelX = shOff.nearShX * squashX - shTwistX + armpitPinDx * moveBlend;
  const farRelX = shOff.farShX * squashX + shTwistX;
  const nearRelY = (shOff.nearShY - spineNeckHeight) * stretchY - shTwistY;
  const farRelY = (shOff.farShY - spineNeckHeight) * stretchY + shTwistY;
  const upperArmLen = 31 * stretchY;
  const forearmLen = 34 * stretchY;

  const nearShoulder: JointNode = {
    x: pelvis.x + nearRelX * shCos - nearRelY * shSin,
    y: pelvis.y + nearRelX * shSin + nearRelY * shCos + breathLiftY,
    worldDeg: nearUpperArmDeg,
  };
  const farShoulder: JointNode = {
    x: pelvis.x + farRelX * shCos - farRelY * shSin,
    y: pelvis.y + farRelX * shSin + farRelY * shCos + breathLiftY,
    worldDeg: farUpperArmDeg,
  };

  const nearElbowBase = stepDownBone(nearShoulder.x, nearShoulder.y, upperArmLen, nearUpperArmDeg);
  const farElbowBase = stepDownBone(farShoulder.x, farShoulder.y, upperArmLen, farUpperArmDeg);
  const nearElbow: JointNode = { x: nearElbowBase.x, y: nearElbowBase.y, worldDeg: nearUpperArmDeg + nearElbowFlexDeg };
  const farElbow: JointNode = { x: farElbowBase.x, y: farElbowBase.y, worldDeg: farUpperArmDeg + farElbowFlexDeg };
  const nearWrist = stepDownBone(nearElbow.x, nearElbow.y, forearmLen, nearElbow.worldDeg);
  const farWrist = stepDownBone(farElbow.x, farElbow.y, forearmLen, farElbow.worldDeg);

  return {
    pelvis,
    spine,
    neck,
    head,
    nearShoulder,
    nearElbow,
    nearWrist,
    farShoulder,
    farElbow,
    farWrist,
    nearHip: { x: nearHipX, y: nearHipY, worldDeg: nearIK.thighWorldDeg },
    nearKnee: nearIK.knee,
    nearAnkle: nearIK.ankle,
    farHip: { x: farHipX, y: farHipY, worldDeg: farIK.thighWorldDeg },
    farKnee: farIK.knee,
    farAnkle: farIK.ankle,
    nearKneeFlexDeg: nearIK.kneeFlexDeg,
    farKneeFlexDeg: farIK.kneeFlexDeg,
    nearElbowFlexDeg,
    farElbowFlexDeg,
    nearFootWorldDeg,
    farFootWorldDeg,
    nearLegLift,
    farLegLift,
    chestBreathScale: 1.0,
    squashX,
    stretchY,
    groundY,
    groundShadowScale: clamp(1 - (airborneLift * 0.015 + (nearLegLift + farLegLift) * 0.04), 0.78, 1.02),
    blinkAmount: isBackView ? 0 : computeBlinkAmount(timeSec, actorSeed),
  };
}

// ---------------------------------------------------------------------------
// 3x2 Atlas Slicing, Matte Defringing, Socket Capping & Auto Eyelid Blink
// ---------------------------------------------------------------------------

type AtlasSocketCapMode = 'none' | 'backgroundSocket' | 'foregroundArmSocket';

function findAlphaBounds(data: Uint8ClampedArray, w: number, h: number) {
  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      if (data[(y * w + x) * 4 + 3] > 14) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < minX || maxY < minY) return { minX: 0, minY: 0, cw: w, ch: h };
  return { minX, minY, cw: maxX - minX + 1, ch: maxY - minY + 1 };
}

function defringeWhiteMatteEdges(data: Uint8ClampedArray, w: number, h: number): void {
  const total = w * h;
  for (let i = 0; i < total; i += 1) {
    const idx = i * 4;
    const a = data[idx + 3];
    if (a === 0 || a >= 248) continue;
    const r = data[idx];
    const g = data[idx + 1];
    const b = data[idx + 2];
    const minC = Math.min(r, g, b);
    if (minC > 155) {
      const matteW = (255 - a) / 255;
      const af = Math.max(0.18, a / 255);
      data[idx] = Math.round(clamp((r - 255 * matteW * 0.88) / af, 0, 255));
      data[idx + 1] = Math.round(clamp((g - 255 * matteW * 0.88) / af, 0, 255));
      data[idx + 2] = Math.round(clamp((b - 255 * matteW * 0.88) / af, 0, 255));
    }
    if (a < 36 && minC > 175) data[idx + 3] = Math.round(a * 0.25);
  }
}

function applyBackgroundSocketCap(data: Uint8ClampedArray, w: number, h: number): void {
  const capH = Math.floor(h * 0.14);
  if (capH <= 2) return;
  const rx = w * 0.48;
  const cx = w * 0.5;
  for (let y = 0; y < capH; y += 1) {
    const dy = (capH - y) / capH;
    const maxDx = rx * Math.sqrt(Math.max(0, 1 - dy * dy * 0.88));
    for (let x = 0; x < w; x += 1) {
      const outside = Math.abs(x - cx) - maxDx;
      if (outside > 0) {
        const idx = (y * w + x) * 4 + 3;
        data[idx] = Math.round(data[idx] * Math.max(0, 1 - outside / 4));
      }
    }
  }
}

function medianNumber(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

function applyForegroundArmSocketCap(data: Uint8ClampedArray, w: number, h: number, isBackView: boolean): void {
  if (h < 12 || w < 12) return;
  const inpaintEndY = Math.floor(h * 0.25);
  const coreEndY = Math.floor(h * 0.19);
  const refY0 = Math.max(0, Math.floor(h * 0.18));
  const refY1 = Math.min(h, Math.floor(h * 0.29));
  const marginX = Math.max(5, Math.round(w * 0.09));

  const refPixels: { r: number; g: number; b: number; lum: number }[] = [];
  for (let y = refY0; y < refY1; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const idx = (y * w + x) * 4;
      if (data[idx + 3] <= 200) continue;
      refPixels.push({
        r: data[idx],
        g: data[idx + 1],
        b: data[idx + 2],
        lum: 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2],
      });
    }
  }

  let cleanR = 200;
  let cleanG = 200;
  let cleanB = 200;
  let cleanLum = 200;
  if (refPixels.length > 20) {
    const medLum = medianNumber(refPixels.map((p) => p.lum));
    const clean = refPixels.filter((p) => p.lum >= medLum * 0.8);
    const pool = clean.length > 0 ? clean : refPixels;
    cleanR = medianNumber(pool.map((p) => p.r));
    cleanG = medianNumber(pool.map((p) => p.g));
    cleanB = medianNumber(pool.map((p) => p.b));
    cleanLum = 0.299 * cleanR + 0.587 * cleanG + 0.114 * cleanB;
  }

  const keepOuterStartY = Math.floor(h * 0.08);
  const rowOpaqueXs: number[] = [];
  const rowCleanSamples: { r: number; g: number; b: number; lum: number }[] = [];

  for (let y = 0; y < inpaintEndY; y += 1) {
    rowOpaqueXs.length = 0;
    for (let x = 0; x < w; x += 1) {
      if (data[(y * w + x) * 4 + 3] > 20) rowOpaqueXs.push(x);
    }
    if (rowOpaqueXs.length === 0) continue;
    const xl = rowOpaqueXs[0];
    const xr = rowOpaqueXs[rowOpaqueXs.length - 1];
    rowCleanSamples.length = 0;
    for (const x of rowOpaqueXs) {
      if (x < xl + marginX || x > xr - marginX) continue;
      const idx = (y * w + x) * 4;
      rowCleanSamples.push({
        r: data[idx],
        g: data[idx + 1],
        b: data[idx + 2],
        lum: 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2],
      });
    }

    let rowCleanR = cleanR;
    let rowCleanG = cleanG;
    let rowCleanB = cleanB;
    let rowCleanLum = cleanLum;
    if (rowCleanSamples.length >= 10) {
      const iMed = medianNumber(rowCleanSamples.map((p) => p.lum));
      const nonInk = rowCleanSamples.filter((p) => p.lum >= iMed * 0.8);
      if (nonInk.length > 0) {
        rowCleanR = medianNumber(nonInk.map((p) => p.r));
        rowCleanG = medianNumber(nonInk.map((p) => p.g));
        rowCleanB = medianNumber(nonInk.map((p) => p.b));
        rowCleanLum = 0.299 * rowCleanR + 0.587 * rowCleanG + 0.114 * rowCleanB;
      }
    }

    const yBlend = y < coreEndY ? 1.0 : 1.0 - (y - coreEndY) / Math.max(1, inpaintEndY - coreEndY);
    const outerProtect = y < keepOuterStartY ? 0 : smoothstep(keepOuterStartY, coreEndY, y);

    for (const x of rowOpaqueXs) {
      const idx = (y * w + x) * 4;
      const pr = data[idx];
      const pg = data[idx + 1];
      const pb = data[idx + 2];
      const pLum = 0.299 * pr + 0.587 * pg + 0.114 * pb;
      const onInnerRim = isBackView ? x - xl < marginX : xr - x < marginX;
      const onOuterRim = isBackView ? xr - x < marginX + 2 : x - xl < marginX + 2;
      const isDarkInk = pLum < rowCleanLum * 0.82;
      if (onInnerRim || onOuterRim || isDarkInk) {
        let localW = yBlend;
        if (onOuterRim) localW *= 1 - outerProtect;
        if (localW <= 0.01) continue;
        const tr = isDarkInk ? rowCleanR : pr * 0.3 + rowCleanR * 0.7;
        const tg = isDarkInk ? rowCleanG : pg * 0.3 + rowCleanG * 0.7;
        const tb = isDarkInk ? rowCleanB : pb * 0.3 + rowCleanB * 0.7;
        data[idx] = Math.round(clamp(pr * (1 - localW) + tr * localW, 0, 255));
        data[idx + 1] = Math.round(clamp(pg * (1 - localW) + tg * localW, 0, 255));
        data[idx + 2] = Math.round(clamp(pb * (1 - localW) + tb * localW, 0, 255));
      }
    }
  }

  const capH = Math.floor(h * 0.18);
  if (capH <= 2) return;
  const rx = w * 0.47;
  const cx = w * 0.5;
  const vertCut = Math.floor(h * 0.12);
  for (let y = 0; y < capH; y += 1) {
    const dy = (capH - y) / capH;
    const maxDx = rx * Math.sqrt(Math.max(0, 1 - dy * dy * 0.9));
    const vertApexFade = smoothstep(0, vertCut, y);
    const outerKeep = y < keepOuterStartY ? 0 : smoothstep(keepOuterStartY, capH, y);
    for (let x = 0; x < w; x += 1) {
      const distFromEdge = maxDx - Math.abs(x - cx);
      const isInnerSide = isBackView ? x <= cx : x >= cx;
      let fade: number;
      if (distFromEdge <= 0) {
        fade = Math.max(0, 1 + distFromEdge / 3);
      } else if (isInnerSide) {
        const featherW = 18 * Math.pow(dy, 0.7) + 4;
        fade = clamp(distFromEdge / featherW, 0, 1);
        fade = Math.min(fade, Math.max(fade * 0.3, vertApexFade));
      } else {
        const featherW = (12 * Math.pow(dy, 0.8) + 3) * (1 - outerKeep * 0.85);
        fade = clamp(distFromEdge / Math.max(1, featherW), 0, 1);
        fade = lerp(Math.min(fade, Math.max(fade * 0.3, vertApexFade)), fade, outerKeep);
      }
      const idx = (y * w + x) * 4 + 3;
      data[idx] = Math.round(data[idx] * fade);
    }
  }
}

function cropCanvasFromImageData(
  imgData: ImageData,
  minX: number,
  minY: number,
  cw: number,
  ch: number,
  capMode: AtlasSocketCapMode = 'none',
  isBackView = false
): SlicedPart {
  const tmp = document.createElement('canvas');
  tmp.width = imgData.width;
  tmp.height = imgData.height;
  tmp.getContext('2d')?.putImageData(imgData, 0, 0);

  const out = document.createElement('canvas');
  out.width = cw + PART_PAD * 2;
  out.height = ch + PART_PAD * 2;
  const outCtx = out.getContext('2d');
  if (outCtx) {
    outCtx.drawImage(tmp, minX, minY, cw, ch, PART_PAD, PART_PAD, cw, ch);
    const subData = outCtx.getImageData(PART_PAD, PART_PAD, cw, ch);
    defringeWhiteMatteEdges(subData.data, cw, ch);
    if (capMode === 'foregroundArmSocket') {
      applyForegroundArmSocketCap(subData.data, cw, ch, isBackView);
    } else if (capMode === 'backgroundSocket') {
      applyBackgroundSocketCap(subData.data, cw, ch);
    }
    outCtx.putImageData(subData, PART_PAD, PART_PAD);
  }
  return { canvas: out, w: out.width, h: out.height };
}

function detectFaceLandmarks(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  fallbackMaxX: number,
  fallbackMaxY: number,
  fallbackHeight: number
) {
  const cheekXs: number[] = [];
  const chinYs: number[] = [];
  const xMinSkin = Math.floor(w * 0.53);
  for (let y = 0; y < h; y += 1) {
    for (let x = xMinSkin; x < w; x += 1) {
      const idx = (y * w + x) * 4;
      if (data[idx + 3] > 200 && data[idx] > 140 && data[idx] - data[idx + 2] > 8) {
        cheekXs.push(x);
        chinYs.push(y);
      }
    }
  }
  if (cheekXs.length < 40) {
    return { faceRightX: fallbackMaxX, chinY: fallbackMaxY, scale: Math.max(0.25, fallbackHeight / 385) };
  }
  cheekXs.sort((a, b) => a - b);
  chinYs.sort((a, b) => a - b);
  return {
    faceRightX: cheekXs[Math.floor(cheekXs.length * 0.995)],
    chinY: chinYs[Math.floor(chinYs.length * 0.99)],
    scale: Math.max(0.25, fallbackHeight / 385),
  };
}

function bakeEyelidWarp(src: ImageData, faceRightX: number, chinY: number, scale: number, amount: number): ImageData {
  const { width: w, height: h, data: srcData } = src;
  const out = new ImageData(new Uint8ClampedArray(srcData), w, h);
  const outData = out.data;

  const eyes: readonly [number, number, number, number, number][] = [
    [faceRightX - 146 * scale, chinY - 77 * scale, 40 * scale, 19 * scale, -8],
    [faceRightX - 22 * scale, chinY - 101 * scale, 24 * scale, 20 * scale, -24],
  ];

  for (const [cx, cy, rx, ry, deg] of eyes) {
    const rad = deg * DEG_TO_RAD;
    const cosA = Math.cos(rad);
    const sinA = Math.sin(rad);
    const x0 = Math.max(0, Math.floor(cx - rx - 8));
    const x1 = Math.min(w - 1, Math.ceil(cx + rx + 8));
    const y0 = Math.max(0, Math.floor(cy - ry - 10));
    const y1 = Math.min(h - 1, Math.ceil(cy + ry + 8));
    const bot = 0.72 * ry;
    const topLid = -0.68 * ry;

    for (let py = y0; py <= y1; py += 1) {
      for (let px = x0; px <= x1; px += 1) {
        const pIdx = (py * w + px) * 4;
        if (srcData[pIdx + 3] < 40) continue;
        const dx = px - cx;
        const dy = py - cy;
        const lx = dx * cosA + dy * sinA;
        const ly = -dx * sinA + dy * cosA;
        const nx = lx / Math.max(1, rx);
        const ny = ly / Math.max(1, ry);
        if (nx * nx + ny * ny >= 1) continue;

        const wx = Math.max(0, 1 - nx * nx);
        const eff = amount * Math.pow(wx, 0.65);
        const curLid = topLid + (bot - topLid) * eff;
        const lySrc =
          ly <= curLid
            ? -ry + ((ly + ry) / Math.max(1e-3, curLid + ry)) * (topLid + ry)
            : topLid + ((ly - curLid) / Math.max(1e-3, ry - curLid)) * (ry - topLid);

        const sx = cx + lx * cosA - lySrc * sinA;
        const sy = cy + lx * sinA + lySrc * cosA;
        const ix = Math.floor(sx);
        const iy = Math.floor(sy);
        if (ix < 0 || ix >= w - 1 || iy < 0 || iy >= h - 1) continue;

        const fx = sx - ix;
        const fy = sy - iy;
        const i00 = (iy * w + ix) * 4;
        const i10 = (iy * w + ix + 1) * 4;
        const i01 = ((iy + 1) * w + ix) * 4;
        const i11 = ((iy + 1) * w + ix + 1) * 4;
        const w00 = (1 - fx) * (1 - fy);
        const w10 = fx * (1 - fy);
        const w01 = (1 - fx) * fy;
        const w11 = fx * fy;

        const alpha = srcData[i00 + 3] * w00 + srcData[i10 + 3] * w10 + srcData[i01 + 3] * w01 + srcData[i11 + 3] * w11;
        if (alpha > 120) {
          outData[pIdx] = Math.round(srcData[i00] * w00 + srcData[i10] * w10 + srcData[i01] * w01 + srcData[i11] * w11);
          outData[pIdx + 1] = Math.round(srcData[i00 + 1] * w00 + srcData[i10 + 1] * w10 + srcData[i01 + 1] * w01 + srcData[i11 + 1] * w11);
          outData[pIdx + 2] = Math.round(srcData[i00 + 2] * w00 + srcData[i10 + 2] * w10 + srcData[i01 + 2] * w01 + srcData[i11 + 2] * w11);
        }
      }
    }
  }
  return out;
}

function sliceCell(
  img: HTMLImageElement,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  capMode: AtlasSocketCapMode = 'none',
  isBackView = false
): { part: SlicedPart; rawAspect: number } {
  const tmp = document.createElement('canvas');
  tmp.width = sw;
  tmp.height = sh;
  const ctx = tmp.getContext('2d');
  if (!ctx) return { part: { canvas: tmp, w: sw, h: sh }, rawAspect: sw / Math.max(1, sh) };
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
  const imgData = ctx.getImageData(0, 0, sw, sh);
  const { minX, minY, cw, ch } = findAlphaBounds(imgData.data, sw, sh);
  return { part: cropCanvasFromImageData(imgData, minX, minY, cw, ch, capMode, isBackView), rawAspect: cw / Math.max(1, ch) };
}

function detectArmShoulderPivotX(part: SlicedPart, nominalPivotX: number): number {
  const ctx = part.canvas.getContext('2d');
  if (!ctx || part.w <= 2 || part.h <= 4) return nominalPivotX;
  const data = ctx.getImageData(0, 0, part.w, part.h).data;
  const y0 = Math.max(0, Math.floor(part.h * 0.08));
  const y1 = clampWithDeadzone(Math.ceil(part.h * 0.28), y0 + 1, part.h);
  let sumX = 0;
  let count = 0;
  for (let y = y0; y < y1; y += 1) {
    const row = y * part.w * 4;
    for (let x = 0; x < part.w; x += 1) {
      if (data[row + x * 4 + 3] > 28) {
        sumX += x;
        count += 1;
      }
    }
  }
  if (count < 8) return nominalPivotX;
  return clamp(sumX / count / Math.max(1, part.w - 1), nominalPivotX - 0.14, nominalPivotX + 0.14);
}

function detectClosedFistArm(part: SlicedPart): boolean {
  const ctx = part.canvas.getContext('2d');
  if (!ctx || part.w <= 8 || part.h <= 16) return false;
  const data = ctx.getImageData(0, 0, part.w, part.h).data;
  const y0 = Math.floor(part.h * 0.78);
  const y1 = Math.min(part.h, Math.floor(part.h * 0.96));
  let cleftRows = 0;
  for (let y = y0; y < y1; y += 1) {
    const row = y * part.w * 4;
    let segments = 0;
    let inSeg = false;
    let segStart = 0;
    let gapWidth = 0;
    let sawGapAfterSeg = false;
    for (let x = 0; x < part.w; x += 1) {
      const a = data[row + x * 4 + 3];
      if (a > 80) {
        if (!inSeg) {
          inSeg = true;
          segStart = x;
          gapWidth = 0;
          sawGapAfterSeg = false;
        }
      } else if (inSeg) {
        if (x - segStart >= 4) {
          segments += 1;
          sawGapAfterSeg = true;
        }
        inSeg = false;
        gapWidth = a < 30 ? 1 : 0;
      } else if (a < 30 && segments >= 1) {
        gapWidth += 1;
      }
      if (inSeg && sawGapAfterSeg && gapWidth >= 3) {
        // already reset
      }
    }
    if (inSeg && part.w - segStart >= 4) segments += 1;
    if (segments >= 2) cleftRows += 1;
  }
  return cleftRows < Math.max(3, Math.round(part.h * 0.02));
}

export function prepareChibiAtlasParts(img: HTMLImageElement, isBackView = false): PreparedChibiAtlas {
  const cw = Math.max(1, Math.floor(img.width / 3));
  const ch = Math.max(1, Math.floor(img.height / 2));

  const headTmp = document.createElement('canvas');
  headTmp.width = cw;
  headTmp.height = ch;
  const headCtx = headTmp.getContext('2d');
  let headOpen: SlicedPart;
  let headHalf: SlicedPart;
  let headClosed: SlicedPart;

  if (headCtx && !isBackView) {
    headCtx.drawImage(img, 0, 0, cw, ch, 0, 0, cw, ch);
    const headData = headCtx.getImageData(0, 0, cw, ch);
    const bounds = findAlphaBounds(headData.data, cw, ch);
    const { faceRightX, chinY, scale } = detectFaceLandmarks(
      headData.data,
      cw,
      ch,
      bounds.minX + bounds.cw - 1,
      bounds.minY + bounds.ch - 1,
      bounds.ch
    );
    headOpen = cropCanvasFromImageData(headData, bounds.minX, bounds.minY, bounds.cw, bounds.ch);
    headHalf = cropCanvasFromImageData(bakeEyelidWarp(headData, faceRightX, chinY, scale, 0.55), bounds.minX, bounds.minY, bounds.cw, bounds.ch);
    headClosed = cropCanvasFromImageData(bakeEyelidWarp(headData, faceRightX, chinY, scale, 0.94), bounds.minX, bounds.minY, bounds.cw, bounds.ch);
  } else {
    headOpen = sliceCell(img, 0, 0, cw, ch).part;
    headHalf = headOpen;
    headClosed = headOpen;
  }

  const torsoSliced = sliceCell(img, cw, 0, cw, ch, 'none', isBackView);
  const nearArmPart = sliceCell(img, cw * 2, 0, cw, ch, 'foregroundArmSocket', isBackView).part;
  const farArmPart = sliceCell(img, 0, ch, cw, ch, 'backgroundSocket', isBackView).part;
  const nominalNearArmPivotX = isBackView ? 0.51 : 0.556;
  const nominalFarArmPivotX = isBackView ? 0.545 : 0.435;

  return {
    headOpen,
    headHalf,
    headClosed,
    torso: torsoSliced.part,
    torsoAspect: torsoSliced.rawAspect,
    nearArm: nearArmPart,
    farArm: farArmPart,
    nearLeg: sliceCell(img, cw, ch, cw, ch, 'backgroundSocket', isBackView).part,
    farLeg: sliceCell(img, cw * 2, ch, cw, ch, 'backgroundSocket', isBackView).part,
    nearArmPivotX: detectArmShoulderPivotX(nearArmPart, nominalNearArmPivotX),
    farArmPivotX: detectArmShoulderPivotX(farArmPart, nominalFarArmPivotX),
    isClosedFist: detectClosedFistArm(nearArmPart),
  };
}

const preparedAtlasCache = new Map<string, PreparedChibiAtlas>();
const preparedAtlasInFlight = new Map<string, Promise<PreparedChibiAtlas | null>>();

export function getCachedPreparedChibiAtlas(url: string, isBackView = false): PreparedChibiAtlas | null {
  return preparedAtlasCache.get(`${isBackView ? 'back' : 'front'}::${url}`) ?? null;
}

export function prewarmChibiAtlas(url: string, isBackView = false): Promise<PreparedChibiAtlas | null> {
  if (typeof window === 'undefined' || !url) return Promise.resolve(null);
  const key = `${isBackView ? 'back' : 'front'}::${url}`;
  const hit = preparedAtlasCache.get(key);
  if (hit) return Promise.resolve(hit);
  const pending = preparedAtlasInFlight.get(key);
  if (pending) return pending;

  const job = new Promise<PreparedChibiAtlas | null>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const sliced = prepareChibiAtlasParts(img, isBackView);
        preparedAtlasCache.set(key, sliced);
        resolve(sliced);
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = url;
  }).finally(() => preparedAtlasInFlight.delete(key));

  preparedAtlasInFlight.set(key, job);
  return job;
}

function drawPartRigid(
  ctx: CanvasRenderingContext2D,
  part: SlicedPart,
  anchorX: number,
  anchorY: number,
  targetH: number,
  pivotRatioX: number,
  pivotRatioY: number,
  deg: number,
  scaleX = 1
): void {
  const scale = targetH / Math.max(1, part.h);
  const dw = part.w * scale * scaleX;
  const dh = targetH;
  ctx.save();
  ctx.translate(anchorX, anchorY);
  ctx.rotate(deg * DEG_TO_RAD);
  ctx.drawImage(part.canvas, -dw * pivotRatioX, -dh * pivotRatioY, dw, dh);
  ctx.restore();
}

function drawTexturedTriangle(
  ctx: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  p0x: number,
  p0y: number,
  p1x: number,
  p1y: number,
  p2x: number,
  p2y: number,
  a: number,
  b: number,
  c: number,
  d: number,
  e: number,
  f: number
): void {
  const cx = (p0x + p1x + p2x) / 3;
  const cy = (p0y + p1y + p2y) / 3;
  const expand = (px: number, py: number): readonly [number, number] => {
    const dx = px - cx;
    const dy = py - cy;
    const len = Math.hypot(dx, dy) || 1;
    const rx = (dx / len) * 1.8;
    const ry = (dy / len) * 1.8;
    const ox = dx === 0 ? 0 : Math.sign(dx) * Math.max(Math.abs(rx), 1.0);
    const oy = dy === 0 ? 0 : Math.sign(dy) * Math.max(Math.abs(ry), 1.0);
    return [px + ox, py + oy];
  };
  const [e0x, e0y] = expand(p0x, p0y);
  const [e1x, e1y] = expand(p1x, p1y);
  const [e2x, e2y] = expand(p2x, p2y);

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(e0x, e0y);
  ctx.lineTo(e1x, e1y);
  ctx.lineTo(e2x, e2y);
  ctx.closePath();
  ctx.clip();
  ctx.transform(a, b, c, d, e, f);
  ctx.drawImage(canvas, 0, 0);
  ctx.restore();
}

function drawSeamlessSkinnedLimb(
  ctx: CanvasRenderingContext2D,
  part: SlicedPart,
  root: JointNode,
  targetH: number,
  pivotRatioX: number,
  pivotRatioY: number,
  upperWorldDeg: number,
  lowerWorldDeg: number,
  footWorldDeg: number | null,
  squashX: number,
  liftForeshorten = 1
): void {
  const scale = targetH / Math.max(1, part.h);
  const dw = part.w * scale * squashX;
  const wLeft = dw * pivotRatioX;
  const wRight = dw * (1 - pivotRatioX);

  const vStops: readonly number[] =
    footWorldDeg !== null ? [0, 0.22, 0.38, 0.45, 0.52, 0.66, 0.71, 0.75, 1.0] : [0, 0.25, 0.41, 0.47, 0.54, 0.75, 1.0];

  const evalAngleAtV = (v: number): number => {
    if (footWorldDeg !== null) {
      const legAng = lerp(upperWorldDeg, lowerWorldDeg, smoothstep(0.4, 0.52, v));
      return lerp(legAng, footWorldDeg, smoothstep(0.67, 0.74, v));
    }
    return lerp(upperWorldDeg, lowerWorldDeg, smoothstep(0.42, 0.53, v));
  };

  const capH = pivotRatioY * targetH * (footWorldDeg !== null ? liftForeshorten : 1);
  const upperRad = upperWorldDeg * DEG_TO_RAD;
  let cx = root.x + capH * Math.sin(upperRad);
  let cy = root.y - capH * Math.cos(upperRad);

  const vertsLx: number[] = [];
  const vertsLy: number[] = [];
  const vertsRx: number[] = [];
  const vertsRy: number[] = [];

  for (let k = 0; k < vStops.length; k += 1) {
    const v = vStops[k];
    const rad = evalAngleAtV(v) * DEG_TO_RAD;
    const nx = Math.cos(rad);
    const ny = Math.sin(rad);
    vertsLx.push(cx - nx * wLeft);
    vertsLy.push(cy - ny * wLeft);
    vertsRx.push(cx + nx * wRight);
    vertsRy.push(cy + ny * wRight);
    if (k < vStops.length - 1) {
      const vNext = vStops[k + 1];
      const midRad = evalAngleAtV((v + vNext) * 0.5) * DEG_TO_RAD;
      const segScale = footWorldDeg !== null && v < 0.75 ? liftForeshorten : 1;
      const segH = (vNext - v) * targetH * segScale;
      cx -= segH * Math.sin(midRad);
      cy += segH * Math.cos(midRad);
    }
  }

  const sw = Math.max(1, part.w);
  const sh = Math.max(1, part.h);
  for (let k = 0; k < vStops.length - 1; k += 1) {
    const v0 = vStops[k] * sh;
    const v1 = vStops[k + 1] * sh;
    const dv = Math.max(1e-4, v1 - v0);
    const l0x = vertsLx[k], l0y = vertsLy[k], r0x = vertsRx[k], r0y = vertsRy[k];
    const l1x = vertsLx[k + 1], l1y = vertsLy[k + 1], r1x = vertsRx[k + 1], r1y = vertsRy[k + 1];

    const a1 = (r0x - l0x) / sw, b1 = (r0y - l0y) / sw, c1 = (l1x - l0x) / dv, d1 = (l1y - l0y) / dv;
    drawTexturedTriangle(ctx, part.canvas, l0x, l0y, r0x, r0y, l1x, l1y, a1, b1, c1, d1, l0x - c1 * v0, l0y - d1 * v0);

    const a2 = (r1x - l1x) / sw, b2 = (r1y - l1y) / sw, c2 = (r1x - r0x) / dv, d2 = (r1y - r0y) / dv;
    drawTexturedTriangle(ctx, part.canvas, r0x, r0y, r1x, r1y, l1x, l1y, a2, b2, c2, d2, r0x - a2 * sw - c2 * v0, r0y - b2 * sw - d2 * v0);
  }
}

export function drawSkeletonGizmos(ctx: CanvasRenderingContext2D, skel: SolvedSkeleton, accentColor: string): void {
  const links: readonly [JointNode, JointNode, string][] = [
    [skel.pelvis, skel.spine, GIZMO_COL_GOLD],
    [skel.spine, skel.neck, GIZMO_COL_GOLD],
    [skel.neck, skel.head, GIZMO_COL_GOLD],
    [skel.spine, skel.nearShoulder, accentColor],
    [skel.nearShoulder, skel.nearElbow, accentColor],
    [skel.nearElbow, skel.nearWrist, accentColor],
    [skel.spine, skel.farShoulder, GIZMO_COL_MUTED],
    [skel.farShoulder, skel.farElbow, GIZMO_COL_MUTED],
    [skel.farElbow, skel.farWrist, GIZMO_COL_MUTED],
    [skel.pelvis, skel.nearHip, accentColor],
    [skel.nearHip, skel.nearKnee, accentColor],
    [skel.nearKnee, skel.nearAnkle, accentColor],
    [skel.pelvis, skel.farHip, GIZMO_COL_MUTED],
    [skel.farHip, skel.farKnee, GIZMO_COL_MUTED],
    [skel.farKnee, skel.farAnkle, GIZMO_COL_MUTED],
  ];

  ctx.save();
  for (const [a, b, col] of links) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    if (len < 1) continue;
    const ux = dx / len, uy = dy / len;
    const wid = clampWithDeadzone(len * 0.11, 2.5, 5.5);
    const qx = a.x + ux * (len * 0.22), qy = a.y + uy * (len * 0.22);
    ctx.globalAlpha = 0.72;
    ctx.fillStyle = col;
    ctx.strokeStyle = GIZMO_COL_INK;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(qx - uy * wid, qy + ux * wid);
    ctx.lineTo(b.x, b.y);
    ctx.lineTo(qx + uy * wid, qy - ux * wid);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

export interface ChibiPartPoseOverride {
  readonly dx: number;
  readonly dy: number;
  readonly scaleX: number;
  readonly scaleY: number;
  readonly deg: number;
  readonly alpha?: number;
}

export type ChibiPoseOverrides = Partial<Record<ChibiPartId, ChibiPartPoseOverride>>;

/** Renders the complete 6-slot articulated Chibi onto a transparent `384x460` offscreen canvas. */
export function renderSolvedSkeletonToCanvas(
  ctx: CanvasRenderingContext2D,
  atlas: PreparedChibiAtlas,
  skel: SolvedSkeleton,
  viewSide: KframeViewSide,
  facing: 1 | -1,
  showGizmos = false,
  accentColor = '#456872',
  poseOverrides?: ChibiPoseOverrides | null
): void {
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  ctx.clearRect(0, 0, W, H);
  ctx.save();
  if (facing === -1) {
    ctx.translate(W, 0);
    ctx.scale(-1, 1);
  }

  const headPart = skel.blinkAmount >= 0.72 ? atlas.headClosed : skel.blinkAmount >= 0.26 ? atlas.headHalf : atlas.headOpen;
  const closedFist = Boolean(atlas.isClosedFist);
  const plFarArm = getNominalPartPlacement('farArm', viewSide, atlas.torsoAspect, closedFist);
  const plFarLeg = getNominalPartPlacement('farLeg', viewSide, atlas.torsoAspect, closedFist);
  const plNearLeg = getNominalPartPlacement('nearLeg', viewSide, atlas.torsoAspect, closedFist);
  const plTorso = getNominalPartPlacement('torso', viewSide, atlas.torsoAspect, closedFist);
  const plNearArm = getNominalPartPlacement('nearArm', viewSide, atlas.torsoAspect, closedFist);
  const plHead = getNominalPartPlacement('head', viewSide, atlas.torsoAspect, closedFist);

  const ov = (id: ChibiPartId): ChibiPartPoseOverride =>
    poseOverrides?.[id] ?? { dx: 0, dy: 0, scaleX: 1, scaleY: 1, deg: 0, alpha: 1 };
  const ovFarArm = ov('farArm');
  const ovFarLeg = ov('farLeg');
  const ovNearLeg = ov('nearLeg');
  const ovTorso = ov('torso');
  const ovNearArm = ov('nearArm');
  const ovHead = ov('head');

  const withAlpha = (a: number | undefined, fn: () => void) => {
    const val = a === undefined ? 1 : clampWithDeadzone(a, 0, 1);
    if (val <= 0.005) return;
    if (val >= 0.995) {
      fn();
      return;
    }
    ctx.save();
    ctx.globalAlpha *= val;
    fn();
    ctx.restore();
  };

  withAlpha(ovFarArm.alpha, () =>
    drawSeamlessSkinnedLimb(
      ctx,
      atlas.farArm,
      { ...skel.farShoulder, x: skel.farShoulder.x + ovFarArm.dx, y: skel.farShoulder.y + ovFarArm.dy },
      plFarArm.targetH * skel.stretchY * ovFarArm.scaleY,
      atlas.farArmPivotX ?? plFarArm.pivotX,
      plFarArm.pivotY,
      skel.farShoulder.worldDeg + ovFarArm.deg,
      skel.farElbow.worldDeg + ovFarArm.deg,
      null,
      skel.squashX * ovFarArm.scaleX
    )
  );
  withAlpha(ovFarLeg.alpha, () =>
    drawSeamlessSkinnedLimb(
      ctx,
      atlas.farLeg,
      { ...skel.farHip, x: skel.farHip.x + ovFarLeg.dx, y: skel.farHip.y + ovFarLeg.dy },
      plFarLeg.targetH * skel.stretchY * ovFarLeg.scaleY,
      plFarLeg.pivotX,
      plFarLeg.pivotY,
      skel.farHip.worldDeg + ovFarLeg.deg,
      skel.farKnee.worldDeg + ovFarLeg.deg,
      skel.farFootWorldDeg + ovFarLeg.deg,
      skel.squashX * ovFarLeg.scaleX,
      1 - skel.farLegLift * 0.1
    )
  );
  withAlpha(ovNearLeg.alpha, () =>
    drawSeamlessSkinnedLimb(
      ctx,
      atlas.nearLeg,
      { ...skel.nearHip, x: skel.nearHip.x + ovNearLeg.dx, y: skel.nearHip.y + ovNearLeg.dy },
      plNearLeg.targetH * skel.stretchY * ovNearLeg.scaleY,
      plNearLeg.pivotX,
      plNearLeg.pivotY,
      skel.nearHip.worldDeg + ovNearLeg.deg,
      skel.nearKnee.worldDeg + ovNearLeg.deg,
      skel.nearFootWorldDeg + ovNearLeg.deg,
      skel.squashX * ovNearLeg.scaleX,
      1 - skel.nearLegLift * 0.1
    )
  );
  withAlpha(ovTorso.alpha, () =>
    drawPartRigid(
      ctx,
      atlas.torso,
      skel.pelvis.x + ovTorso.dx,
      skel.pelvis.y + ovTorso.dy,
      plTorso.targetH * skel.stretchY * ovTorso.scaleY,
      plTorso.pivotX,
      plTorso.pivotY,
      skel.spine.worldDeg + ovTorso.deg,
      skel.squashX * skel.chestBreathScale * ovTorso.scaleX
    )
  );
  withAlpha(ovNearArm.alpha, () =>
    drawSeamlessSkinnedLimb(
      ctx,
      atlas.nearArm,
      { ...skel.nearShoulder, x: skel.nearShoulder.x + ovNearArm.dx, y: skel.nearShoulder.y + ovNearArm.dy },
      plNearArm.targetH * skel.stretchY * ovNearArm.scaleY,
      atlas.nearArmPivotX ?? plNearArm.pivotX,
      plNearArm.pivotY,
      skel.nearShoulder.worldDeg + ovNearArm.deg,
      skel.nearElbow.worldDeg + ovNearArm.deg,
      null,
      skel.squashX * ovNearArm.scaleX
    )
  );
  withAlpha(ovHead.alpha, () =>
    drawPartRigid(
      ctx,
      headPart,
      skel.neck.x - 3 + ovHead.dx,
      skel.neck.y + ovHead.dy,
      plHead.targetH * (atlas.headTargetScale ?? 1) * ovHead.scaleY,
      atlas.headPivotX ?? plHead.pivotX,
      atlas.headPivotY ?? plHead.pivotY,
      skel.head.worldDeg + ovHead.deg,
      skel.squashX * ovHead.scaleX
    )
  );

  if (showGizmos) {
    drawSkeletonGizmos(ctx, skel, accentColor);
  }
  ctx.restore();
}

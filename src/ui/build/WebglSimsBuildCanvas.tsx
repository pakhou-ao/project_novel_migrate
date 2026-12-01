import {
  useEffect,
  useRef,
  useState,
  type MutableRefObject,
  type PointerEvent as ReactPointerEvent,
  type ReactElement,
  type RefObject,
  type WheelEvent as ReactWheelEvent,
} from 'react';
import type { LiveChibiFrameState } from '../scene/chibi/useChibiWalkController.ts';
import {
  buildArchitectureGeometry,
  resolveWallDisplayHeight,
  type ArchGeometryBuffers,
} from './buildMeshGenerator.ts';
import {
  resolveSurfacePlacement,
} from './buildModeCoreTypes.ts';
import {
  canPlacePropAt,
  GRID_MAX,
  GRID_MIN,
  resolveCenteredOpeningSpan,
  resolveOpeningMeta,
  resolveOpeningPresetItem,
  resolveSpriteMeta,
  TIME_PRESET_LIGHTING,
  wallId,
  type BuildShadingSettings,
  type BuildToolKind,
  type DetectedRoomRegion,
  type OpeningPresetId,
  type PlacedBuildProp,
  type SimsBuildState,
} from './buildModeTypes.ts';

export interface BuildCameraState {
  panX: number;
  panZ: number;
  orthoHalfH: number;
}

export interface WallDragSegment {
  axis: 'x' | 'z';
  c: number;
  s0: number;
  s1: number;
}

export interface BuildWallRayHit {
  axis: 'x' | 'z';
  c: number;
  s: number;
  along: number;
  hitY: number;
  wallH: number;
}

export interface BuildOverlayCursor {
  gx: number;
  gz: number;
  vx: number;
  vz: number;
  wx: number;
  wz: number;
  edge?: { axis: 'x' | 'z'; c: number; s: number };
  wallHit?: BuildWallRayHit;
}

export interface BuildChibiActorSpec {
  id: 'boss' | 'guest';
  colorUrl: string;
  uv: [number, number];
}

export interface WebglSimsBuildCanvasProps {
  buildState: SimsBuildState;
  cellToRoom: Map<string, DetectedRoomRegion>;
  settings: BuildShadingSettings;
  activeTool: BuildToolKind;
  openingKind: 'door' | 'window';
  openingPresetId?: OpeningPresetId;
  selectedCatalogId: string;
  selectedYawDeg: 0 | 90 | 180 | 270;
  selectedPropId: string | null;
  selectedOpeningId?: string | null;
  selectedRoomId?: string | null;
  camera: BuildCameraState;
  onChangeCamera: (next: BuildCameraState) => void;
  hoverCursor: BuildOverlayCursor | null;
  roomDragBox: readonly [number, number, number, number] | null;
  pendingRoomBox?: readonly [number, number, number, number] | null;
  wallDragLines: ReadonlyArray<WallDragSegment>;
  onCanvasPointerMove: (cursor: BuildOverlayCursor | null, clientX: number, clientY: number) => void;
  onCanvasPointerDown: (cursor: BuildOverlayCursor, button: number, shiftKey: boolean) => boolean | void;
  onCanvasPointerUp: (cursor: BuildOverlayCursor | null, button: number) => void;
  captureSnapshotRef?: MutableRefObject<(() => string | null) | null>;
  lookY?: number;
  disableInternalPointer?: boolean;
  enableSelectEmptyPan?: boolean;
  chibiActors?: ReadonlyArray<BuildChibiActorSpec>;
  liveChibiStateRef?: RefObject<LiveChibiFrameState | null>;
  chibiHeightMeters?: number;
  selectedActorId?: 'boss' | 'guest' | null;
  redrawRefExternal?: MutableRefObject<(() => void) | null>;
  interactionMode?: 'edit' | 'game';
  outlineWidthMult?: number;
  liveGameCameraRef?: RefObject<BuildCameraState | null>;
  chibiUvOrthoHalfH?: number;
  chibiUvAspect?: number;
  className?: string;
}

function clampWithDeadzone(val: number, minB: number, maxB: number, deadzone = 0.001): number {
  if (minB >= maxB) return (minB + maxB) * 0.5;
  if (Math.abs(val - minB) < deadzone) return minB;
  if (Math.abs(val - maxB) < deadzone) return maxB;
  return Math.min(maxB, Math.max(minB, val));
}

const CAM_FWD: readonly [number, number, number] = [-0.59072316, -0.54962933, -0.59072316];
const CAM_RIGHT: readonly [number, number, number] = [0.70710677, 0.0, -0.70710677];
const CAM_UP: readonly [number, number, number] = [-0.38864663, 0.8354087, -0.38864663];
const SHADOW_RES = 2048;
const SUN_HALF_EXTENT = 16.5;
const MAX_BUILD_LIGHTS = 12;

export function pickBuildCursor(
  offsetX: number,
  offsetY: number,
  cssW: number,
  cssH: number,
  camera: BuildCameraState,
  buildState: SimsBuildState,
  settings: BuildShadingSettings,
  lookY = 0.8
): BuildOverlayCursor {
  const aspect = Math.max(0.25, cssW / Math.max(1, cssH));
  const ndcX = (offsetX / Math.max(1, cssW)) * 2.0 - 1.0;
  const ndcY = 1.0 - (offsetY / Math.max(1, cssH)) * 2.0;

  const vxScreen = ndcX * camera.orthoHalfH * aspect;
  const vyScreen = ndcY * camera.orthoHalfH;

  const r0x = camera.panX + CAM_RIGHT[0] * vxScreen + CAM_UP[0] * vyScreen;
  const r0y = lookY + CAM_UP[1] * vyScreen;
  const r0z = camera.panZ + CAM_RIGHT[2] * vxScreen + CAM_UP[2] * vyScreen;

  const tFloor = -r0y / CAM_FWD[1];
  const wx = r0x + CAM_FWD[0] * tFloor;
  const wz = r0z + CAM_FWD[2] * tFloor;

  const gx = Math.floor(wx);
  const gz = Math.floor(wz);
  const bounds = buildState.bounds;
  const gMinX = bounds ? bounds.minX : GRID_MIN;
  const gMaxX = bounds ? bounds.maxX : GRID_MAX;
  const gMinZ = bounds ? bounds.minZ : GRID_MIN;
  const gMaxZ = bounds ? bounds.maxZ : GRID_MAX;
  const vx = clampWithDeadzone(Math.round(wx), gMinX, gMaxX, 0.001);
  const vz = clampWithDeadzone(Math.round(wz), gMinZ, gMaxZ, 0.001);

  const rx = Math.round(wx);
  const rz = Math.round(wz);
  const dx = Math.abs(wx - rx);
  const dz = Math.abs(wz - rz);
  const edge =
    dx <= dz
      ? { axis: 'x' as const, c: rx, s: Math.floor(wz) }
      : { axis: 'z' as const, c: rz, s: Math.floor(wx) };

  // 3D Wall-Face Raycast so hovering/clicking anywhere on a 3.1m wall snaps directly to THAT wall!
  let wallHit: BuildWallRayHit | undefined;
  let bestT = Infinity;
  for (const w of Object.values(buildState.walls)) {
    const wallH = resolveWallDisplayHeight(w, buildState, settings.wallCutaway, settings.interiorCutaway);
    if (w.axis === 'x') {
      const tHit = (w.c - r0x) / CAM_FWD[0];
      const py = r0y + CAM_FWD[1] * tHit;
      const pz = r0z + CAM_FWD[2] * tHit;
      if (py >= -0.05 && py <= wallH + 0.08 && pz >= w.s - 0.04 && pz <= w.s + 1.04) {
        if (tHit < bestT) {
          bestT = tHit;
          wallHit = {
            axis: 'x',
            c: w.c,
            s: w.s,
            along: clampWithDeadzone(pz, w.s, w.s + 1.0, 0.001),
            hitY: clampWithDeadzone(py, 0, wallH, 0.001),
            wallH,
          };
        }
      }
    } else {
      const tHit = (w.c - r0z) / CAM_FWD[2];
      const py = r0y + CAM_FWD[1] * tHit;
      const px = r0x + CAM_FWD[0] * tHit;
      if (py >= -0.05 && py <= wallH + 0.08 && px >= w.s - 0.04 && px <= w.s + 1.04) {
        if (tHit < bestT) {
          bestT = tHit;
          wallHit = {
            axis: 'z',
            c: w.c,
            s: w.s,
            along: clampWithDeadzone(px, w.s, w.s + 1.0, 0.001),
            hitY: clampWithDeadzone(py, 0, wallH, 0.001),
            wallH,
          };
        }
      }
    }
  }

  // Fallback: snap to nearest existing wall within 1.15m of floor cursor if ray missed cutaway wall
  if (!wallHit) {
    let bestD = 1.15;
    for (const w of Object.values(buildState.walls)) {
      const dist =
        w.axis === 'x'
          ? Math.hypot(wx - w.c, wz - clampWithDeadzone(wz, w.s, w.s + 1, 0.001))
          : Math.hypot(wz - w.c, wx - clampWithDeadzone(wx, w.s, w.s + 1, 0.001));
      if (dist < bestD) {
        bestD = dist;
        const along =
          w.axis === 'x'
            ? clampWithDeadzone(wz, w.s, w.s + 1, 0.001)
            : clampWithDeadzone(wx, w.s, w.s + 1, 0.001);
        wallHit = {
          axis: w.axis,
          c: w.c,
          s: w.s,
          along,
          hitY: 0,
          wallH: resolveWallDisplayHeight(w, buildState, settings.wallCutaway, settings.interiorCutaway),
        };
      }
    }
  }

  return { gx, gz, vx, vz, wx, wz, edge, wallHit };
}

function computeSunBasis(azimuthDeg: number, elevationDeg: number) {
  const az = (azimuthDeg * Math.PI) / 180.0;
  const el = (clampWithDeadzone(elevationDeg, 12, 82, 0.001) * Math.PI) / 180.0;
  const cosEl = Math.cos(el);
  const sx = cosEl * Math.sin(az);
  const sy = Math.sin(el);
  const sz = cosEl * Math.cos(az);
  const slen = Math.hypot(sx, sy, sz) || 1.0;
  const sunDir: [number, number, number] = [sx / slen, sy / slen, sz / slen];
  const sunFwd: [number, number, number] = [-sunDir[0], -sunDir[1], -sunDir[2]];

  // Right = normalize(cross(sunFwd, upRef))
  const rx = sunFwd[2]; // cross(fwd, [0,1,0]) = [-fwd.z, 0, fwd.x] -> negate:
  const r0x = -sunFwd[2];
  const r0z = sunFwd[0];
  let rLen = Math.hypot(r0x, r0z);
  let sunRight: [number, number, number];
  if (rLen < 1e-4) {
    sunRight = [1, 0, 0];
  } else {
    sunRight = [r0x / rLen, 0, r0z / rLen];
  }
  // Up = cross(sunRight, sunFwd)
  const sunUp: [number, number, number] = [
    sunRight[1] * sunFwd[2] - sunRight[2] * sunFwd[1],
    sunRight[2] * sunFwd[0] - sunRight[0] * sunFwd[2],
    sunRight[0] * sunFwd[1] - sunRight[1] * sunFwd[0],
  ];
  // Unused var guard for lint cleanliness
  void rx;
  return { sunDir, sunFwd, sunRight, sunUp };
}

const SHADOW_VERT_SRC = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
uniform vec3 uOffset;
uniform vec3 uSunCenter;
uniform vec3 uSunOrigin;
uniform vec3 uSunRight;
uniform vec3 uSunUp;
uniform vec3 uSunFwd;
uniform float uSunHalfExtent;
out float vSunDepth;
void main() {
  vec3 wp = aPos + uOffset;
  vec3 relC = wp - uSunCenter;
  float x = dot(relC, uSunRight) / uSunHalfExtent;
  float y = dot(relC, uSunUp) / uSunHalfExtent;
  float d = dot(wp - uSunOrigin, uSunFwd) / 80.0;
  vSunDepth = clamp(d, 0.0, 1.0);
  gl_Position = vec4(x, y, d * 2.0 - 1.0, 1.0);
}
`;

const SHADOW_FRAG_SRC = `#version 300 es
precision highp float;
in float vSunDepth;
uniform float uCasterIdNorm;
out vec4 outCaster;
void main() {
  float u16 = floor(clamp(vSunDepth, 0.0, 1.0) * 65535.0 + 0.5);
  float hi = floor(u16 / 256.0) / 255.0;
  float lo = mod(u16, 256.0) / 255.0;
  outCaster = vec4(hi, lo, 0.0, uCasterIdNorm);
}
`;

const ARCH_VERT_SRC = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec3 aColor;
layout(location = 3) in vec4 aMatParams; // (kind, u, v, ao)

uniform vec3 uCamLook;
uniform vec3 uCamPos;
uniform vec3 uCamRight;
uniform vec3 uCamUp;
uniform vec3 uCamFwd;
uniform float uOrthoHalfH;
uniform float uAspect;

out vec3 vWorldPos;
out vec3 vNormal;
out vec3 vBaseCol;
out vec4 vMatParams;

void main() {
  vWorldPos = aPos;
  vNormal = aNormal;
  vBaseCol = aColor;
  vMatParams = aMatParams;
  vec3 rel = aPos - uCamLook;
  float vx = dot(rel, uCamRight);
  float vy = dot(rel, uCamUp);
  float camDist = dot(aPos - uCamPos, uCamFwd);
  float ndcZ = ((camDist - 20.0) / 80.0) * 2.0 - 1.0;
  gl_Position = vec4(vx / (uOrthoHalfH * uAspect), vy / uOrthoHalfH, ndcZ, 1.0);
}
`;

const ARCH_FRAG_SRC = `#version 300 es
precision highp float;

in vec3 vWorldPos;
in vec3 vNormal;
in vec3 vBaseCol;
in vec4 vMatParams;

uniform sampler2D uShadowMapTex;
uniform vec3 uSunCenter;
uniform vec3 uSunOrigin;
uniform vec3 uSunRight;
uniform vec3 uSunUp;
uniform vec3 uSunFwd;
uniform float uSunHalfExtent;
uniform float uShadowRes;

uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uAmbientColor;
uniform float uShadowStrength;
uniform float uLampScale;
uniform float uNightFactor;
uniform int uDebugView; // 0=final, 1=normals, 2=shadow, 3=sdf_rim

uniform int uLightCount;
uniform vec4 uLightPosRad[12];
uniform vec4 uLightColInten[12];

uniform vec4 uHoverCellRect; // (x0, z0, x1, z1), w-x check active
uniform float uHoverActive;
uniform vec4 uHoverTint;

out vec4 outColor;

float evalSunShadow(vec3 wp, vec3 nrm) {
  vec3 biased = wp + nrm * 0.045;
  vec3 relC = biased - uSunCenter;
  vec2 suv = vec2(
    dot(relC, uSunRight) / uSunHalfExtent * 0.5 + 0.5,
    dot(relC, uSunUp) / uSunHalfExtent * 0.5 + 0.5
  );
  if (suv.x < 0.002 || suv.x > 0.998 || suv.y < 0.002 || suv.y > 0.998) return 1.0;
  float curD = dot(biased - uSunOrigin, uSunFwd) / 80.0;
  float ndotl = max(0.0, dot(nrm, uSunDir));
  float bias = max(0.0016, 0.0042 * (1.0 - ndotl));

  vec2 texel = vec2(1.0 / uShadowRes);
  // 5-tap blocker distance estimate for distance-adaptive soft penumbra
  float blockerAcc = 0.0;
  float blockerCnt = 0.0;
  vec2 bOffs[5] = vec2[5](vec2(0.0), vec2(2.6, 0.0), vec2(-2.6, 0.0), vec2(0.0, 2.6), vec2(0.0, -2.6));
  for (int b = 0; b < 5; b++) {
    ivec2 bpx = clamp(ivec2(floor((suv + bOffs[b] * texel) * uShadowRes)), ivec2(0), ivec2(int(uShadowRes) - 1));
    vec4 bsm = texelFetch(uShadowMapTex, bpx, 0);
    float bCaster = floor(bsm.a * 255.0 + 0.5);
    float bDepth = (floor(bsm.r * 255.0 + 0.5) * 256.0 + floor(bsm.g * 255.0 + 0.5)) / 65535.0;
    if (bCaster > 0.5 && (curD - bias) > bDepth) {
      blockerAcc += max(0.0, (curD - bDepth) * 80.0);
      blockerCnt += 1.0;
    }
  }
  float avgDistM = blockerCnt > 0.0 ? (blockerAcc / blockerCnt) : 0.4;
  float penumbraPx = clamp(1.35 + avgDistM * 1.95, 1.35, 5.8);

  // 16-tap Rotated Vogel-Disk Soft Shadow
  float ign = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  float rot = ign * 6.2831853;
  float lit = 0.0;
  for (int i = 0; i < 16; i++) {
    float r = sqrt((float(i) + 0.5) / 16.0) * penumbraPx;
    float theta = float(i) * 2.3999632 + rot;
    vec2 sp = suv + vec2(cos(theta), sin(theta)) * r * texel;
    ivec2 ipx = clamp(ivec2(floor(sp * uShadowRes)), ivec2(0), ivec2(int(uShadowRes) - 1));
    vec4 sm = texelFetch(uShadowMapTex, ipx, 0);
    float mapD = (floor(sm.r * 255.0 + 0.5) * 256.0 + floor(sm.g * 255.0 + 0.5)) / 65535.0;
    float casterId = floor(sm.a * 255.0 + 0.5);
    bool occluded = (casterId > 0.5) && ((curD - bias) > mapD);
    lit += occluded ? 0.0 : 1.0;
  }
  return lit / 16.0;
}

void main() {
  vec3 nrm = normalize(vNormal);
  if (uDebugView == 1) {
    outColor = vec4(nrm * 0.5 + 0.5, 1.0);
    return;
  }
  if (uDebugView == 3) {
    outColor = vec4(vec3(0.08, 0.10, 0.12), 1.0);
    return;
  }

  float kind = floor(vMatParams.x + 0.5);
  float u = vMatParams.y;
  float v = vMatParams.z;
  float ao = vMatParams.w;

  vec3 srgbCol = vBaseCol;
  if (kind < 0.5) {
    // Ground lot grid lines (every 1.0m & bold 2.0m inside build zone)
    float gx = abs(fract(vWorldPos.x + 0.5) - 0.5);
    float gz = abs(fract(vWorldPos.z + 0.5) - 0.5);
    float line = 1.0 - smoothstep(0.014, 0.032, min(gx, gz));
    float inLot = step(-8.0, vWorldPos.x) * step(vWorldPos.x, 8.0) * step(-8.0, vWorldPos.z) * step(vWorldPos.z, 8.0);
    srgbCol = mix(srgbCol, vec3(0.71, 0.76, 0.76), line * mix(0.24, 0.55, inLot));
  } else if (kind < 2.5) {
    // Oak / Hinoki wood plank pattern
    float plankW = 0.24;
    float pIdx = floor(v / plankW);
    float seamV = 1.0 - smoothstep(0.008, 0.018, abs(fract(v / plankW) - 0.5) * plankW);
    float shiftU = mod(pIdx, 2.0) * 1.15;
    float seamU = 1.0 - smoothstep(0.010, 0.022, abs(fract((u + shiftU) / 2.2) - 0.5) * 2.2);
    float toneVar = sin(pIdx * 11.3 + floor((u + shiftU) / 2.2) * 5.7) * 0.028;
    float grain = sin(v * 28.0 + sin(u * 2.1) * 1.5) * 0.014;
    srgbCol = clamp(srgbCol * (1.0 + toneVar + grain) - vec3(max(seamV, seamU) * 0.055), 0.0, 1.0);
  } else if (kind < 3.5) {
    // Sento square slate tiles (0.6m x 0.6m)
    float tile = 0.60;
    float gu = abs(fract(u / tile) - 0.5) * tile;
    float gv = abs(fract(v / tile) - 0.5) * tile;
    float grout = 1.0 - smoothstep(0.010, 0.022, min(gu, gv));
    float tv = sin(floor(u / tile) * 9.1 + floor(v / tile) * 17.3) * 0.024;
    srgbCol = mix(srgbCol * (1.0 + tv), vec3(0.45, 0.50, 0.53), grout * 0.42);
  } else if (kind < 4.5) {
    // Cream terrazzo micro-speckle
    float sp = fract(sin(dot(floor(vec2(u, v) * 18.0), vec2(12.9898, 78.233))) * 43758.5453);
    srgbCol = sp > 0.91 ? mix(srgbCol, vec3(0.68, 0.63, 0.58), 0.45) : srgbCol;
  } else if (kind < 5.5) {
    // Coastal tatami mat (1.0m x 2.0m border)
    float bx = abs(fract(u) - 0.5);
    float bz = abs(fract(v * 0.5) - 0.5) * 2.0;
    float edge = 1.0 - smoothstep(0.012, 0.028, min(bx, bz));
    float weave = sin(u * 42.0) * 0.012;
    srgbCol = mix(srgbCol + vec3(weave), vec3(0.36, 0.44, 0.41), edge * 0.55);
  } else if (kind > 6.5 && kind < 7.5) {
    // Hinoki wainscot (v is world height Y): lower 0.94m vertical timber slats + molding rail
    if (v < 0.94) {
      float slat = 1.0 - smoothstep(0.008, 0.016, abs(fract(u / 0.18) - 0.5) * 0.18);
      vec3 woodCol = vec3(0.81, 0.69, 0.53);
      if (v > 0.89) woodCol = vec3(0.69, 0.57, 0.42);
      srgbCol = mix(woodCol, woodCol * 0.84, slat * 0.7);
    }
  } else if (kind < 6.5) {
    // Smooth plaster / stone subtle warmth + 0.08m floor baseboard strip on vertical walls
    if (abs(nrm.y) < 0.3 && vWorldPos.y > 0.0 && vWorldPos.y < 0.085) {
      srgbCol = mix(srgbCol, vec3(0.66, 0.58, 0.48), 0.72);
    }
  }

  float sh = evalSunShadow(vWorldPos, nrm);
  if (uDebugView == 2) {
    outColor = vec4(vec3(mix(0.22, 0.96, sh)), 1.0);
    return;
  }

  vec3 lin = pow(max(srgbCol, vec3(0.0)), vec3(2.2));
  float ndotl = max(0.0, dot(nrm, uSunDir));
  float effSh = mix(1.0, sh, uShadowStrength);
  float hemi = 0.84 + 0.16 * nrm.y;
  vec3 directSun = uSunColor * (ndotl * effSh * 1.15);
  vec3 hemiAmb = uAmbientColor * (0.95 * hemi);
  vec3 lit = lin * (hemiAmb + directSun) * ao;

  // Dynamic point lights from placed lamps
  for (int i = 0; i < 12; i++) {
    if (i >= uLightCount) break;
    vec3 lpos = uLightPosRad[i].xyz;
    float lrad = max(0.8, uLightPosRad[i].w);
    vec3 d = lpos - vWorldPos;
    float dist = length(d);
    if (dist < lrad) {
      float att = pow(1.0 - dist / lrad, 1.8);
      float lnd = max(0.18, dot(nrm, d / max(dist, 0.001)));
      lit += (lin + vec3(0.03)) * uLightColInten[i].rgb * (uLightColInten[i].a * uLampScale * att * lnd * mix(0.8, 1.55, uNightFactor));
    }
  }

  // Hover tool overlay highlight on floor
  vec3 perc = pow(max(lit, vec3(0.0001)), vec3(1.0 / 2.2));
  perc = clamp(perc * 1.02, 0.0, 1.0);
  if (uHoverActive > 0.5 && abs(nrm.y) > 0.85 && vWorldPos.y > -0.25) {
    if (
      vWorldPos.x >= uHoverCellRect.x && vWorldPos.x <= uHoverCellRect.z &&
      vWorldPos.z >= uHoverCellRect.y && vWorldPos.z <= uHoverCellRect.w
    ) {
      perc = mix(perc, uHoverTint.rgb, uHoverTint.a);
    }
  }

  outColor = vec4(perc, 1.0);
}
`;

const PROP_VERT_SRC = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aQuad; // [-1..1]
uniform vec3 uAnchorWorld;
uniform float uOrthoUnits;
uniform vec3 uCamLook;
uniform vec3 uCamRight;
uniform vec3 uCamUp;
uniform float uOrthoHalfH;
uniform float uAspect;
uniform float uAnchorV;

out vec2 vSpriteUv;

void main() {
  vSpriteUv = vec2(aQuad.x * 0.5 + 0.5, 0.5 - aQuad.y * 0.5);
  vec3 rel = uAnchorWorld - uCamLook;
  float ax = dot(rel, uCamRight);
  float ay = dot(rel, uCamUp);
  float vx = ax + (vSpriteUv.x - 0.5) * uOrthoUnits;
  float vy = ay + (uAnchorV - vSpriteUv.y) * uOrthoUnits;
  gl_Position = vec4(vx / (uOrthoHalfH * uAspect), vy / uOrthoHalfH, 0.0, 1.0);
}
`;

const PROP_FRAG_SRC = `#version 300 es
precision highp float;

in vec2 vSpriteUv;

uniform sampler2D uColorTex;
uniform sampler2D uNhTex;
uniform sampler2D uAuxTex;
uniform sampler2D uShadowMapTex;

uniform vec3 uAnchorWorld;
uniform float uOrthoUnits;
uniform vec3 uCamPos;
uniform vec3 uCamRight;
uniform vec3 uCamUp;
uniform vec3 uCamFwd;

uniform vec3 uSunCenter;
uniform vec3 uSunOrigin;
uniform vec3 uSunRight;
uniform vec3 uSunUp;
uniform vec3 uSunFwd;
uniform float uSunHalfExtent;
uniform float uShadowRes;

uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uAmbientColor;
uniform float uShadowStrength;
uniform float uRimMult;
uniform float uLampScale;
uniform float uNightFactor;
uniform float uMyCasterId;
uniform float uIsSelected;
uniform float uOutlineWidthMult;
uniform float uIsSimpleSprite;
uniform int uDebugView;

uniform int uLightCount;
uniform vec4 uLightPosRad[12];
uniform vec4 uLightColInten[12];

out vec4 outColor;

float evalPropShadow(vec3 wp, vec3 nrm) {
  vec3 biased = wp + nrm * 0.05;
  vec3 relC = biased - uSunCenter;
  vec2 suv = vec2(
    dot(relC, uSunRight) / uSunHalfExtent * 0.5 + 0.5,
    dot(relC, uSunUp) / uSunHalfExtent * 0.5 + 0.5
  );
  if (suv.x < 0.002 || suv.x > 0.998 || suv.y < 0.002 || suv.y > 0.998) return 1.0;
  float curD = dot(biased - uSunOrigin, uSunFwd) / 80.0;
  float bias = 0.0025;

  vec2 texel = vec2(1.0 / uShadowRes);
  float ign = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  float rot = ign * 6.2831853;
  float penumbraPx = 3.2;
  float lit = 0.0;
  for (int i = 0; i < 16; i++) {
    float r = sqrt((float(i) + 0.5) / 16.0) * penumbraPx;
    float theta = float(i) * 2.3999632 + rot;
    vec2 sp = suv + vec2(cos(theta), sin(theta)) * r * texel;
    ivec2 ipx = clamp(ivec2(floor(sp * uShadowRes)), ivec2(0), ivec2(int(uShadowRes) - 1));
    vec4 sm = texelFetch(uShadowMapTex, ipx, 0);
    float mapD = (floor(sm.r * 255.0 + 0.5) * 256.0 + floor(sm.g * 255.0 + 0.5)) / 65535.0;
    float casterId = floor(sm.a * 255.0 + 0.5);
    // Ignore self proxy caster id so low-poly proxy never self-acnes the furniture!
    bool otherCaster = (casterId > 0.5) && (abs(casterId - uMyCasterId) > 0.5);
    bool occluded = otherCaster && ((curD - bias) > mapD);
    lit += occluded ? 0.0 : 1.0;
  }
  return lit / 16.0;
}

void main() {
  vec4 colPremul = texture(uColorTex, vSpriteUv);
  float selMaxNbA = 0.0;
  vec2 selBestUv = vSpriteUv;
  if (uIsSelected > 0.5 && uOutlineWidthMult > 0.01) {
    vec2 stepUv = fwidth(vSpriteUv) * uOutlineWidthMult;
    const vec2 dirs[8] = vec2[8](
      vec2(1.0, 0.0), vec2(-1.0, 0.0), vec2(0.0, 1.0), vec2(0.0, -1.0),
      vec2(0.7071, 0.7071), vec2(-0.7071, 0.7071), vec2(0.7071, -0.7071), vec2(-0.7071, -0.7071)
    );
    for (int k = 0; k < 8; k++) {
      vec2 suv = clamp(vSpriteUv + dirs[k] * stepUv, vec2(0.001), vec2(0.999));
      float na = texture(uColorTex, suv).a;
      if (na > selMaxNbA) {
        selMaxNbA = na;
        selBestUv = suv;
      }
    }
  }

  if (colPremul.a < 0.04) {
    if (uIsSelected < 0.5 || uOutlineWidthMult <= 0.01) discard;
    float ringA = smoothstep(0.12, 0.45, selMaxNbA);
    if (ringA < 0.02) discard;
    if (uIsSimpleSprite > 0.5) {
      vec3 cWorld = uAnchorWorld + uCamUp * max(0.0, (0.944 - selBestUv.y) * uOrthoUnits);
      float cDist = dot(cWorld - uCamPos, uCamFwd) - 0.08;
      gl_FragDepth = clamp((cDist - 20.0) / 80.0, 0.0, 1.0);
    } else {
      ivec2 bSz = textureSize(uAuxTex, 0);
      ivec2 bPx = clamp(ivec2(floor(selBestUv * vec2(bSz))), ivec2(0), bSz - ivec2(1));
      vec4 bAux = texelFetch(uAuxTex, bPx, 0);
      float bU16 = floor(bAux.r * 255.0 + 0.5) * 256.0 + floor(bAux.g * 255.0 + 0.5);
      float bFwd = (bU16 / 65535.0) * 12.0 - 6.0;
      vec3 bWp = uAnchorWorld
        + uCamRight * ((selBestUv.x - 0.5) * uOrthoUnits)
        + uCamUp * ((0.65 - selBestUv.y) * uOrthoUnits)
        + uCamFwd * bFwd;
      vec3 bWpDepth = vec3(bWp.x, max(bWp.y, uAnchorWorld.y + 0.015), bWp.z);
      gl_FragDepth = clamp((dot(bWpDepth - uCamPos, uCamFwd) - 0.04 - 20.0) / 80.0, 0.0, 1.0);
    }
    outColor = vec4(vec3(0.995, 0.998, 1.0) * ringA, ringA);
    return;
  }

  vec3 albedoSrgb = colPremul.rgb / colPremul.a;

  if (uIsSimpleSprite > 0.5) {
    vec3 cWorld = uAnchorWorld + uCamUp * max(0.0, (0.944 - vSpriteUv.y) * uOrthoUnits);
    float cDist = dot(cWorld - uCamPos, uCamFwd) - 0.08;
    gl_FragDepth = clamp((cDist - 20.0) / 80.0, 0.0, 1.0);
    float cSh = evalPropShadow(cWorld, vec3(0.0, 1.0, 0.0));
    float effCSh = mix(1.0, cSh, uShadowStrength * 0.72);
    vec3 cLin = pow(max(albedoSrgb, vec3(0.0)), vec3(2.2));
    cLin *= mix(uAmbientColor * 1.15 + uSunColor * 0.45, vec3(1.0), 0.35) * mix(0.72, 1.04, effCSh);
    vec3 cOut = clamp(pow(max(cLin, vec3(0.0001)), vec3(1.0 / 2.2)), 0.0, 1.0);
    if (uIsSelected > 0.5 && uOutlineWidthMult > 0.01 && colPremul.a < 0.78) {
      float seam = (1.0 - smoothstep(0.12, 0.78, colPremul.a)) * smoothstep(0.25, 0.60, selMaxNbA);
      cOut = mix(cOut, vec3(0.995, 0.998, 1.0), seam * 0.9);
    }
    outColor = vec4(cOut * colPremul.a, colPremul.a);
    return;
  }

  ivec2 auxSz = textureSize(uAuxTex, 0);
  ivec2 auxPx = clamp(ivec2(floor(vSpriteUv * vec2(auxSz))), ivec2(0), auxSz - ivec2(1));
  vec4 auxRaw = texelFetch(uAuxTex, auxPx, 0);
  float u16 = floor(auxRaw.r * 255.0 + 0.5) * 256.0 + floor(auxRaw.g * 255.0 + 0.5);
  float sFwd = (u16 / 65535.0) * 12.0 - 6.0;

  vec3 worldPos =
    uAnchorWorld
    + uCamRight * ((vSpriteUv.x - 0.5) * uOrthoUnits)
    + uCamUp * ((0.65 - vSpriteUv.y) * uOrthoUnits)
    + uCamFwd * sFwd;

  // Lift floor-level rugs slightly away from z-fighting with y=0 slab
  vec3 wpDepth = vec3(worldPos.x, max(worldPos.y, uAnchorWorld.y + 0.015), worldPos.z);
  float camDist = dot(wpDepth - uCamPos, uCamFwd) - 0.03;
  gl_FragDepth = clamp((camDist - 20.0) / 80.0, 0.0, 1.0);

  vec4 nh = texture(uNhTex, vSpriteUv);
  float isEmit = nh.a > 0.90 ? 1.0 : 0.0;
  vec3 rawN = nh.rgb * 2.0 - 1.0;
  float nLen = length(rawN);
  vec3 nrm = nLen > 0.05 ? rawN / nLen : vec3(0.0, 1.0, 0.0);

  vec4 auxLin = texture(uAuxTex, vSpriteUv);
  float sdfNorm = auxLin.b;
  float cutGate = auxLin.a;

  if (uDebugView == 1) {
    outColor = vec4((nrm * 0.5 + 0.5) * colPremul.a, colPremul.a);
    return;
  }
  if (uDebugView == 3) {
    float tVis = sdfNorm > 0.004 ? clamp(1.0 - (1.0 - sdfNorm) * (2.25 / max(uRimMult, 0.01)), 0.0, 1.0) : 0.0;
    float vRim = (uRimMult > 0.01 ? pow(tVis, 1.32) * cutGate : 0.0);
    outColor = vec4(vec3(vRim) * colPremul.a, colPremul.a);
    return;
  }

  float sh = isEmit > 0.5 ? 1.0 : evalPropShadow(worldPos, nrm);
  if (uDebugView == 2) {
    outColor = vec4(vec3(mix(0.22, 0.96, sh)) * colPremul.a, colPremul.a);
    return;
  }

  vec3 lin = pow(max(albedoSrgb, vec3(0.0)), vec3(2.2));
  vec3 lit;
  if (isEmit > 0.5) {
    lit = lin * mix(1.05, 1.42, uNightFactor) * (0.75 + 0.25 * uLampScale);
  } else {
    float ndotl = max(0.0, dot(nrm, uSunDir));
    float effSh = mix(1.0, sh, uShadowStrength);
    float hemi = 0.82 + 0.18 * nrm.y;
    vec3 directSun = uSunColor * (ndotl * effSh * 0.65);
    vec3 amb = mix(vec3(0.74), uAmbientColor * 1.18, 0.65) * hemi;
    lit = lin * (amb + directSun);

    for (int i = 0; i < 12; i++) {
      if (i >= uLightCount) break;
      vec3 lpos = uLightPosRad[i].xyz;
      float lrad = max(0.8, uLightPosRad[i].w);
      vec3 d = lpos - worldPos;
      float dist = length(d);
      if (dist < lrad) {
        float att = pow(1.0 - dist / lrad, 1.8);
        float lnd = max(0.18, dot(nrm, d / max(dist, 0.001)));
        lit += (lin * 0.75 + vec3(0.025)) * uLightColInten[i].rgb * (uLightColInten[i].a * uLampScale * att * lnd * mix(0.65, 1.40, uNightFactor));
      }
    }
  }

  vec3 litSrgb = pow(max(lit, vec3(0.0001)), vec3(1.0 / 2.2));

  // Method ③ Soft Contact Silhouette Rim (Zero emissive damping + Cutoff-Clean gate)
  float lum = dot(litSrgb, vec3(0.299, 0.587, 0.114));
  vec3 baseInk = clamp(litSrgb * 0.16 + vec3(0.133, 0.149, 0.173) * 0.84, vec3(0.07), vec3(0.267));
  vec3 brightInk = vec3(0.165, 0.173, 0.188);
  vec3 inkRgb = mix(baseInk, brightInk, clamp((lum - 0.80) / 0.16, 0.0, 1.0));

  float tRim = sdfNorm > 0.004 ? clamp(1.0 - (1.0 - sdfNorm) * (2.25 / max(uRimMult, 0.01)), 0.0, 1.0) : 0.0;
  float peakA = clamp(0.72 + 0.04 * uRimMult, 0.0, 0.88);
  float wRim = (uRimMult > 0.01 ? pow(tRim, 1.32) * peakA * cutGate : 0.0);
  vec3 finalSrgb = mix(clamp(litSrgb, 0.0, 1.0), inkRgb, wRim);

  if (uIsSelected > 0.5 && uOutlineWidthMult > 0.01 && colPremul.a < 0.78) {
    float seam = (1.0 - smoothstep(0.12, 0.78, colPremul.a)) * smoothstep(0.25, 0.60, selMaxNbA);
    finalSrgb = mix(finalSrgb, vec3(0.995, 0.998, 1.0), seam * 0.9);
  }

  outColor = vec4(finalSrgb * colPremul.a, colPremul.a);
}
`;

const LINE_VERT_SRC = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
uniform vec3 uCamLook;
uniform vec3 uCamRight;
uniform vec3 uCamUp;
uniform vec3 uCamFwd;
uniform vec3 uCamPos;
uniform float uOrthoHalfH;
uniform float uAspect;
void main() {
  vec3 rel = aPos - uCamLook;
  float vx = dot(rel, uCamRight);
  float vy = dot(rel, uCamUp);
  float camDist = dot(aPos - uCamPos, uCamFwd) - 0.08;
  float ndcZ = ((camDist - 20.0) / 80.0) * 2.0 - 1.0;
  gl_Position = vec4(vx / (uOrthoHalfH * uAspect), vy / uOrthoHalfH, ndcZ, 1.0);
}
`;

const LINE_FRAG_SRC = `#version 300 es
precision highp float;
uniform vec4 uColor;
out vec4 outColor;
void main() {
  outColor = uColor;
}
`;

function compileProgram(gl: WebGL2RenderingContext, vsSrc: string, fsSrc: string): WebGLProgram | null {
  const compile = (type: number, src: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      console.error('Shader error:', gl.getShaderInfoLog(s));
      gl.deleteShader(s);
      return null;
    }
    return s;
  };
  const vs = compile(gl.VERTEX_SHADER, vsSrc);
  const fs = compile(gl.FRAGMENT_SHADER, fsSrc);
  if (!vs || !fs) return null;
  const p = gl.createProgram()!;
  gl.attachShader(p, vs);
  gl.attachShader(p, fs);
  gl.linkProgram(p);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    console.error('Program link error:', gl.getProgramInfoLog(p));
    gl.deleteProgram(p);
    return null;
  }
  return p;
}

interface PropTexSet {
  colorTex: WebGLTexture;
  nhTex: WebGLTexture;
  auxTex: WebGLTexture;
  proxyVao: WebGLVertexArrayObject;
  proxyVbo: WebGLBuffer;
  proxyEbo: WebGLBuffer;
  proxyCount: number;
  ready: boolean;
}

export function WebglSimsBuildCanvas({
  buildState,
  cellToRoom,
  settings,
  activeTool,
  openingKind,
  openingPresetId,
  selectedCatalogId,
  selectedYawDeg,
  selectedPropId,
  selectedOpeningId = null,
  selectedRoomId = null,
  camera,
  onChangeCamera,
  hoverCursor,
  roomDragBox,
  pendingRoomBox = null,
  wallDragLines,
  onCanvasPointerMove,
  onCanvasPointerDown,
  onCanvasPointerUp,
  captureSnapshotRef,
  lookY = 0.8,
  disableInternalPointer = false,
  enableSelectEmptyPan = false,
  chibiActors,
  liveChibiStateRef,
  chibiHeightMeters = 1.88,
  selectedActorId = null,
  redrawRefExternal,
  interactionMode = 'edit',
  outlineWidthMult,
  liveGameCameraRef,
  chibiUvOrthoHalfH = 12.0,
  chibiUvAspect = 1.25,
  className = '',
}: WebglSimsBuildCanvasProps): ReactElement {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);

  const latestRef = useRef({
    buildState,
    cellToRoom,
    settings,
    activeTool,
    openingKind,
    openingPresetId,
    selectedCatalogId,
    selectedYawDeg,
    selectedPropId,
    selectedOpeningId,
    selectedRoomId,
    camera,
    hoverCursor,
    roomDragBox,
    pendingRoomBox,
    wallDragLines,
    lookY,
    chibiActors,
    liveChibiStateRef,
    chibiHeightMeters,
    selectedActorId,
    interactionMode,
    outlineWidthMult,
    liveGameCameraRef,
    chibiUvOrthoHalfH,
    chibiUvAspect,
  });
  latestRef.current = {
    buildState,
    cellToRoom,
    settings,
    activeTool,
    openingKind,
    openingPresetId,
    selectedCatalogId,
    selectedYawDeg,
    selectedPropId,
    selectedOpeningId,
    selectedRoomId,
    camera,
    hoverCursor,
    roomDragBox,
    pendingRoomBox,
    wallDragLines,
    lookY,
    chibiActors,
    liveChibiStateRef,
    chibiHeightMeters,
    selectedActorId,
    interactionMode,
    outlineWidthMult,
    liveGameCameraRef,
    chibiUvOrthoHalfH,
    chibiUvAspect,
  };

  const targetCamRef = useRef<BuildCameraState | null>(null);
  const zoomRafRef = useRef<number>(0);

  const panStateRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    startPanX: number;
    startPanZ: number;
  }>({ active: false, startX: 0, startY: 0, startPanX: 0, startPanZ: 0 });
  const emptyPanCandidateRef = useRef<{
    active: boolean;
    pointerId: number;
    startX: number;
    startY: number;
    startPanX: number;
    startPanZ: number;
  }>({ active: false, pointerId: -1, startX: 0, startY: 0, startPanX: 0, startPanZ: 0 });
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchStateRef = useRef<{
    active: boolean;
    dist0: number;
    orthoHalfH0: number;
    midX0: number;
    midY0: number;
    panX0: number;
    panZ0: number;
  }>({ active: false, dist0: 1, orthoHalfH0: 9, midX0: 0, midY0: 0, panX0: 0, panZ0: 0 });

  const archBuffersRef = useRef<ArchGeometryBuffers | null>(null);
  const archDirtyRef = useRef(true);
  const redrawRef = useRef<() => void>(() => {});

  useEffect(() => {
    archBuffersRef.current = buildArchitectureGeometry(buildState, cellToRoom, settings);
    archDirtyRef.current = true;
    redrawRef.current();
  }, [buildState, cellToRoom, settings]);

  useEffect(() => {
    redrawRef.current();
  }, [
    camera,
    hoverCursor,
    roomDragBox,
    pendingRoomBox,
    wallDragLines,
    selectedPropId,
    selectedOpeningId,
    selectedRoomId,
    selectedCatalogId,
    selectedYawDeg,
    selectedActorId,
    outlineWidthMult,
    interactionMode,
    activeTool,
    openingKind,
    openingPresetId,
  ]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    if (!gl) {
      setWebglError('瀏覽器不支援 WebGL2');
      return;
    }

    const shadowProg = compileProgram(gl, SHADOW_VERT_SRC, SHADOW_FRAG_SRC);
    const archProg = compileProgram(gl, ARCH_VERT_SRC, ARCH_FRAG_SRC);
    const propProg = compileProgram(gl, PROP_VERT_SRC, PROP_FRAG_SRC);
    const lineProg = compileProgram(gl, LINE_VERT_SRC, LINE_FRAG_SRC);
    if (!shadowProg || !archProg || !propProg || !lineProg) {
      setWebglError('WebGL2 Shader 編譯失敗');
      return;
    }

    // Shadow Map FBO (2048x2048 Hardware Depth Renderbuffer + Packed RGBA8 Shadow/Caster Texture)
    const shadowFbo = gl.createFramebuffer()!;
    const shadowDepthRb = gl.createRenderbuffer()!;
    gl.bindRenderbuffer(gl.RENDERBUFFER, shadowDepthRb);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, SHADOW_RES, SHADOW_RES);

    const shadowMapTex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, shadowMapTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, SHADOW_RES, SHADOW_RES, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFbo);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, shadowDepthRb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, shadowMapTex, 0);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    // Hardware 4x MSAA Offscreen FBO (default canvas has samples === 0 due to antialias: false)
    const defaultSamples = Number(gl.getParameter(gl.SAMPLES) || 0);
    const maxSamples = defaultSamples === 0 ? Math.min(4, Number(gl.getParameter(gl.MAX_SAMPLES) || 0)) : 0;
    let msaaAllowed = maxSamples >= 2;
    let msaaFbo: WebGLFramebuffer | null = null;
    let msaaColRb: WebGLRenderbuffer | null = null;
    let msaaDepRb: WebGLRenderbuffer | null = null;
    let msaaW = 0;
    let msaaH = 0;

    let msaaCheckedOnce = false;

    const ensureMsaa = (w: number, h: number): boolean => {
      if (!msaaAllowed || maxSamples < 2) return false;
      if (msaaFbo && msaaW === w && msaaH === h) return true;
      if (msaaFbo) {
        gl.deleteFramebuffer(msaaFbo);
        if (msaaColRb) gl.deleteRenderbuffer(msaaColRb);
        if (msaaDepRb) gl.deleteRenderbuffer(msaaDepRb);
      }
      msaaFbo = gl.createFramebuffer()!;
      msaaColRb = gl.createRenderbuffer()!;
      msaaDepRb = gl.createRenderbuffer()!;
      gl.bindRenderbuffer(gl.RENDERBUFFER, msaaColRb);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, maxSamples, gl.RGBA8, w, h);
      gl.bindRenderbuffer(gl.RENDERBUFFER, msaaDepRb);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, maxSamples, gl.DEPTH_COMPONENT24, w, h);
      gl.bindFramebuffer(gl.FRAMEBUFFER, msaaFbo);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, msaaColRb);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, msaaDepRb);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.deleteFramebuffer(msaaFbo);
        gl.deleteRenderbuffer(msaaColRb);
        gl.deleteRenderbuffer(msaaDepRb);
        msaaFbo = null;
        return false;
      }
      msaaW = w;
      msaaH = h;
      msaaCheckedOnce = false;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      return true;
    };

    // VAOs & VBOs
    const archVao = gl.createVertexArray()!;
    const archVbo = gl.createBuffer()!;
    const archShdVao = gl.createVertexArray()!;
    const archShdVbo = gl.createBuffer()!;
    const wallLineVao = gl.createVertexArray()!;
    const wallLineVbo = gl.createBuffer()!;
    let archVisCount = 0;
    let archShdCount = 0;
    let wallLineCount = 0;

    const quadVao = gl.createVertexArray()!;
    const quadVbo = gl.createBuffer()!;
    gl.bindVertexArray(quadVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, quadVbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    const lineVao = gl.createVertexArray()!;
    const lineVbo = gl.createBuffer()!;
    gl.bindVertexArray(lineVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, lineVbo);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);

    const propCache = new Map<string, PropTexSet>();
    const chibiTexCache = new Map<string, { tex: WebGLTexture; ready: boolean }>();

    const getOrLoadSimpleTex = (url: string): { tex: WebGLTexture; ready: boolean } => {
      const hit = chibiTexCache.get(url);
      if (hit) return hit;
      const tex = makeTex(true, true, true);
      const slot = { tex, ready: false };
      chibiTexCache.set(url, slot);
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 1);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, img);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 0);
        slot.ready = true;
        scheduleDraw();
      };
      img.src = url;
      return slot;
    };

    const makeTex = (linear: boolean, mip: boolean, premul: boolean): WebGLTexture => {
      const t = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : linear ? gl.LINEAR : gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, linear ? gl.LINEAR : gl.NEAREST);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, premul ? 1 : 0);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 0]));
      return t;
    };

    const getOrLoadPropSet = (catalogId: string, yawDeg: number): PropTexSet | null => {
      const meta = resolveSpriteMeta(catalogId, yawDeg);
      if (!meta) return null;
      const hit = propCache.get(meta.spriteKey);
      if (hit) return hit;

      const colorTex = makeTex(true, true, true);
      const nhTex = makeTex(true, false, false);
      const auxTex = makeTex(true, false, false); // mip-0 texelFetch for RG sFwd + LINEAR B/A SDF/gate

      const proxyVao = gl.createVertexArray()!;
      gl.bindVertexArray(proxyVao);
      const proxyVbo = gl.createBuffer()!;
      gl.bindBuffer(gl.ARRAY_BUFFER, proxyVbo);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(meta.proxyVerts), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);

      const proxyEbo = gl.createBuffer()!;
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, proxyEbo);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(meta.proxyIndices), gl.STATIC_DRAW);
      gl.bindVertexArray(null);

      const slot: PropTexSet = {
        colorTex,
        nhTex,
        auxTex,
        proxyVao,
        proxyVbo,
        proxyEbo,
        proxyCount: meta.proxyIndices.length,
        ready: false,
      };
      propCache.set(meta.spriteKey, slot);

      let loaded = 0;
      const loadImg = (url: string, tex: WebGLTexture, premul: boolean, mip: boolean) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
          gl.bindTexture(gl.TEXTURE_2D, tex);
          gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, premul ? 1 : 0);
          gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, img);
          if (mip) gl.generateMipmap(gl.TEXTURE_2D);
          gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 0);
          loaded += 1;
          if (loaded === 3) {
            slot.ready = true;
            scheduleDraw();
          }
        };
        img.src = url;
      };
      loadImg(meta.urls.colorUrl, colorTex, true, true);
      loadImg(meta.urls.nhUrl, nhTex, false, false);
      loadImg(meta.urls.auxUrl, auxTex, false, false);

      return slot;
    };

    const locCache = new WeakMap<WebGLProgram, Map<string, WebGLUniformLocation | null>>();
    const uLoc = (p: WebGLProgram, n: string): WebGLUniformLocation | null => {
      let m = locCache.get(p);
      if (!m) {
        m = new Map();
        locCache.set(p, m);
      }
      if (m.has(n)) return m.get(n)!;
      const l = gl.getUniformLocation(p, n);
      m.set(n, l);
      return l;
    };

    let rafId = 0;
    const renderFrame = () => {
      rafId = 0;
      const cssW = canvas.clientWidth || 320;
      const cssH = canvas.clientHeight || 320;
      const dprDeadzone = 0.001;
      const effDpr = clampWithDeadzone(window.devicePixelRatio || 1, 1.5, 2.5, dprDeadzone);
      const rawW = Math.max(2, Math.floor(cssW * effDpr));
      const rawH = Math.max(2, Math.floor(cssH * effDpr));
      const maxDim = 3072;
      const maxRawDim = Math.max(rawW, rawH);
      const dimScale = maxRawDim <= maxDim ? 1 : maxDim / maxRawDim;
      const w = Math.max(2, Math.floor(rawW * dimScale));
      const h = Math.max(2, Math.floor(rawH * dimScale));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }

      if (archDirtyRef.current && archBuffersRef.current) {
        const buf = archBuffersRef.current;
        gl.bindVertexArray(archVao);
        gl.bindBuffer(gl.ARRAY_BUFFER, archVbo);
        gl.bufferData(gl.ARRAY_BUFFER, buf.visibleData, gl.DYNAMIC_DRAW);
        const stride = 13 * 4;
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
        gl.enableVertexAttribArray(1);
        gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 3 * 4);
        gl.enableVertexAttribArray(2);
        gl.vertexAttribPointer(2, 3, gl.FLOAT, false, stride, 6 * 4);
        gl.enableVertexAttribArray(3);
        gl.vertexAttribPointer(3, 4, gl.FLOAT, false, stride, 9 * 4);
        archVisCount = buf.visibleVertCount;

        gl.bindVertexArray(archShdVao);
        gl.bindBuffer(gl.ARRAY_BUFFER, archShdVbo);
        gl.bufferData(gl.ARRAY_BUFFER, buf.shadowData, gl.DYNAMIC_DRAW);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
        archShdCount = buf.shadowVertCount;

        gl.bindVertexArray(wallLineVao);
        gl.bindBuffer(gl.ARRAY_BUFFER, wallLineVbo);
        gl.bufferData(gl.ARRAY_BUFFER, buf.wallLineData, gl.DYNAMIC_DRAW);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
        wallLineCount = buf.wallLineVertCount;
        archDirtyRef.current = false;
      }

      const {
        buildState: st,
        settings: cfg,
        camera: propCam,
        activeTool: tool,
        openingKind: opKind,
        openingPresetId: opPresetId,
        selectedCatalogId: selCid,
        selectedYawDeg: selYaw,
        selectedPropId: selPropId,
        selectedOpeningId: selOpIdForGhost,
        selectedRoomId: selRoomIdForGhost,
        hoverCursor: hCur,
        roomDragBox: rBox,
        pendingRoomBox: pRoomBoxForGhost,
        wallDragLines: wLines,
        interactionMode: iMode,
        liveGameCameraRef: liveGameCamRef,
      } = latestRef.current;
      const cam = (iMode === 'game' && liveGameCamRef?.current) || propCam;

      const aspect = Math.max(0.25, w / Math.max(1, h));
      const lookTarget: [number, number, number] = [cam.panX, latestRef.current.lookY, cam.panZ];
      const camPos: [number, number, number] = [
        lookTarget[0] - CAM_FWD[0] * 60,
        lookTarget[1] - CAM_FWD[1] * 60,
        lookTarget[2] - CAM_FWD[2] * 60,
      ];

      const { sunDir, sunFwd, sunRight, sunUp } = computeSunBasis(cfg.sunAzimuthDeg, cfg.sunElevationDeg);
      const sunCenter: [number, number, number] = [0.0, 1.2, 0.0];
      const sunOrigin: [number, number, number] = [
        sunCenter[0] + sunDir[0] * 40.0,
        sunCenter[1] + sunDir[1] * 40.0,
        sunCenter[2] + sunDir[2] * 40.0,
      ];

      // Gather dynamic point lights from placed lamps (max 12)
      const lightPosRad = new Float32Array(MAX_BUILD_LIGHTS * 4);
      const lightColInten = new Float32Array(MAX_BUILD_LIGHTS * 4);
      let lightCount = 0;
      const loadedProps: Array<{ prop: PlacedBuildProp; slot: PropTexSet; meta: NonNullable<ReturnType<typeof resolveSpriteMeta>>; idx: number }> = [];
      st.props.forEach((prop, idx) => {
        const meta = resolveSpriteMeta(prop.catalogId, prop.yawDeg);
        const slot = getOrLoadPropSet(prop.catalogId, prop.yawDeg);
        if (!meta || !slot) return;
        loadedProps.push({ prop, slot, meta, idx });
        for (const l of meta.lights) {
          if (lightCount >= MAX_BUILD_LIGHTS) break;
          const off = lightCount * 4;
          lightPosRad[off] = prop.wx + l[0];
          lightPosRad[off + 1] = prop.floorY + l[1];
          lightPosRad[off + 2] = prop.wz + l[2];
          lightPosRad[off + 3] = l[6];
          lightColInten[off] = l[3];
          lightColInten[off + 1] = l[4];
          lightColInten[off + 2] = l[5];
          lightColInten[off + 3] = l[7];
          lightCount += 1;
        }
      });

      // -------- PASS 1: 2048x2048 Sun Shadow Map (Architecture + Decimated Prop Proxies) --------
      gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFbo);
      gl.viewport(0, 0, SHADOW_RES, SHADOW_RES);
      gl.disable(gl.BLEND);
      gl.disable(gl.CULL_FACE);
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(true);
      gl.depthFunc(gl.LESS);
      gl.clearColor(1.0, 1.0, 1.0, 0.0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

      gl.useProgram(shadowProg);
      gl.uniform3fv(uLoc(shadowProg, 'uSunCenter'), sunCenter);
      gl.uniform3fv(uLoc(shadowProg, 'uSunOrigin'), sunOrigin);
      gl.uniform3fv(uLoc(shadowProg, 'uSunRight'), sunRight);
      gl.uniform3fv(uLoc(shadowProg, 'uSunUp'), sunUp);
      gl.uniform3fv(uLoc(shadowProg, 'uSunFwd'), sunFwd);
      gl.uniform1f(uLoc(shadowProg, 'uSunHalfExtent'), SUN_HALF_EXTENT);

      if (archShdCount > 0) {
        gl.uniform3f(uLoc(shadowProg, 'uOffset'), 0, 0, 0);
        gl.uniform1f(uLoc(shadowProg, 'uCasterIdNorm'), 1.0 / 255.0);
        gl.bindVertexArray(archShdVao);
        gl.drawArrays(gl.TRIANGLES, 0, archShdCount);
      }

      for (const item of loadedProps) {
        if (item.slot.proxyCount <= 0) continue;
        const cidNorm = ((2 + item.idx) % 250) / 255.0;
        gl.uniform3f(uLoc(shadowProg, 'uOffset'), item.prop.wx, item.prop.floorY, item.prop.wz);
        gl.uniform1f(uLoc(shadowProg, 'uCasterIdNorm'), cidNorm);
        gl.bindVertexArray(item.slot.proxyVao);
        gl.drawElements(gl.TRIANGLES, item.slot.proxyCount, gl.UNSIGNED_SHORT, 0);
      }

      // -------- PASS 2: 4x MSAA Scene Pass (3D Arch -> 2D+Depth+SDF Props -> Interactive Gizmos) --------
      const usingMsaa = ensureMsaa(w, h);
      gl.bindFramebuffer(gl.FRAMEBUFFER, usingMsaa ? msaaFbo : null);
      gl.viewport(0, 0, w, h);
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(true);
      gl.depthFunc(gl.LESS);
      gl.disable(gl.BLEND);

      const preset = TIME_PRESET_LIGHTING[cfg.timePreset];
      const debugIdx = cfg.debugView === 'normals' ? 1 : cfg.debugView === 'shadow' ? 2 : cfg.debugView === 'sdf_rim' ? 3 : 0;
      const bg = debugIdx === 3 ? [18, 22, 28] : preset.bgRgb;
      gl.clearColor(bg[0] / 255, bg[1] / 255, bg[2] / 255, 1.0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, shadowMapTex);

      // Draw 3D Architecture
      if (archVisCount > 0) {
        gl.useProgram(archProg);
        gl.uniform3fv(uLoc(archProg, 'uCamLook'), lookTarget);
        gl.uniform3fv(uLoc(archProg, 'uCamPos'), camPos);
        gl.uniform3fv(uLoc(archProg, 'uCamRight'), CAM_RIGHT);
        gl.uniform3fv(uLoc(archProg, 'uCamUp'), CAM_UP);
        gl.uniform3fv(uLoc(archProg, 'uCamFwd'), CAM_FWD);
        gl.uniform1f(uLoc(archProg, 'uOrthoHalfH'), cam.orthoHalfH);
        gl.uniform1f(uLoc(archProg, 'uAspect'), aspect);

        gl.uniform1i(uLoc(archProg, 'uShadowMapTex'), 3);
        gl.uniform3fv(uLoc(archProg, 'uSunCenter'), sunCenter);
        gl.uniform3fv(uLoc(archProg, 'uSunOrigin'), sunOrigin);
        gl.uniform3fv(uLoc(archProg, 'uSunRight'), sunRight);
        gl.uniform3fv(uLoc(archProg, 'uSunUp'), sunUp);
        gl.uniform3fv(uLoc(archProg, 'uSunFwd'), sunFwd);
        gl.uniform1f(uLoc(archProg, 'uSunHalfExtent'), SUN_HALF_EXTENT);
        gl.uniform1f(uLoc(archProg, 'uShadowRes'), SHADOW_RES);

        gl.uniform3fv(uLoc(archProg, 'uSunDir'), sunDir);
        gl.uniform3fv(uLoc(archProg, 'uSunColor'), preset.sunRgb);
        gl.uniform3fv(uLoc(archProg, 'uAmbientColor'), preset.ambientRgb);
        gl.uniform1f(uLoc(archProg, 'uShadowStrength'), cfg.shadowStrengthPct / 100);
        gl.uniform1f(uLoc(archProg, 'uLampScale'), cfg.lampIntensityPct / 100);
        gl.uniform1f(uLoc(archProg, 'uNightFactor'), preset.nightFactor);
        gl.uniform1i(uLoc(archProg, 'uDebugView'), debugIdx);

        gl.uniform1i(uLoc(archProg, 'uLightCount'), lightCount);
        gl.uniform4fv(uLoc(archProg, 'uLightPosRad[0]'), lightPosRad);
        gl.uniform4fv(uLoc(archProg, 'uLightColInten[0]'), lightColInten);

        // Hover / drag / pending room / selected prop floor highlight box
        const pRoomBox = latestRef.current.pendingRoomBox;
        const activeRBox = rBox ?? pRoomBox;
        let hActive = 0.0;
        let hx0 = 0, hz0 = 0, hx1 = 0, hz1 = 0;
        let ht: [number, number, number, number] = [0.29, 0.58, 0.47, 0.25];
        if (activeRBox) {
          hActive = 1.0;
          [hx0, hz0, hx1, hz1] = activeRBox;
          ht = [0.29, 0.58, 0.47, 0.34];
        } else if (tool === 'place_prop' && hCur) {
          const gm = resolveSpriteMeta(selCid, selYaw);
          if (gm) {
            hActive = 1.0;
            const snx = Math.round(hCur.wx * 2) * 0.5;
            const snz = Math.round(hCur.wz * 2) * 0.5;
            hx0 = snx - gm.sizeX_m * 0.5;
            hx1 = snx + gm.sizeX_m * 0.5;
            hz0 = snz - gm.sizeZ_m * 0.5;
            hz1 = snz + gm.sizeZ_m * 0.5;
            const surfOk = resolveSurfacePlacement(st, selCid, selYaw, snx, snz, resolveSpriteMeta).valid;
            const ok = surfOk || canPlacePropAt(st, selCid, selYaw, snx, snz);
            ht = ok ? [0.29, 0.58, 0.47, 0.34] : [0.85, 0.42, 0.32, 0.38];
          }
        } else if (tool === 'room_paint' && hCur) {
          const room = latestRef.current.cellToRoom.get(`${hCur.gx},${hCur.gz}`);
          if (room) {
            hActive = 1.0;
            [hx0, hz0, hx1, hz1] = room.bounds;
            ht = [0.27, 0.41, 0.45, 0.22];
          }
        } else if (tool === 'demolish' && hCur && hCur.gx >= GRID_MIN && hCur.gx < GRID_MAX && hCur.gz >= GRID_MIN && hCur.gz < GRID_MAX) {
          hActive = 1.0;
          hx0 = hCur.gx;
          hz0 = hCur.gz;
          hx1 = hCur.gx + 1;
          hz1 = hCur.gz + 1;
          ht = [0.85, 0.42, 0.32, 0.32];
        } else if (iMode !== 'game' && tool === 'select' && selPropId) {
          const selItem = loadedProps.find((it) => it.prop.instanceId === selPropId);
          if (selItem) {
            hActive = 1.0;
            hx0 = selItem.prop.wx - selItem.meta.sizeX_m * 0.5;
            hx1 = selItem.prop.wx + selItem.meta.sizeX_m * 0.5;
            hz0 = selItem.prop.wz - selItem.meta.sizeZ_m * 0.5;
            hz1 = selItem.prop.wz + selItem.meta.sizeZ_m * 0.5;
            const surfOk =
              Boolean(selItem.prop.hostPropId) &&
              resolveSurfacePlacement(
                st,
                selItem.prop.catalogId,
                selItem.prop.yawDeg,
                selItem.prop.wx,
                selItem.prop.wz,
                resolveSpriteMeta,
                selItem.prop.instanceId
              ).valid;
            const ok =
              surfOk ||
              canPlacePropAt(
                st,
                selItem.prop.catalogId,
                selItem.prop.yawDeg,
                selItem.prop.wx,
                selItem.prop.wz,
                selItem.prop.instanceId
              );
            ht = ok ? [0.29, 0.58, 0.47, 0.34] : [0.90, 0.42, 0.45, 0.38];
          }
        } else if (iMode !== 'game' && tool === 'select' && selRoomIdForGhost && !selOpIdForGhost) {
          let selRm: DetectedRoomRegion | null = null;
          for (const r of latestRef.current.cellToRoom.values()) {
            if (r.id === selRoomIdForGhost) {
              selRm = r;
              break;
            }
          }
          if (selRm) {
            hActive = 1.0;
            [hx0, hz0, hx1, hz1] = selRm.bounds;
            ht = [0.42, 0.75, 0.83, 0.16];
          }
        }
        gl.uniform1f(uLoc(archProg, 'uHoverActive'), hActive);
        gl.uniform4f(uLoc(archProg, 'uHoverCellRect'), hx0, hz0, hx1, hz1);
        gl.uniform4fv(uLoc(archProg, 'uHoverTint'), ht);

        gl.bindVertexArray(archVao);
        gl.drawArrays(gl.TRIANGLES, 0, archVisCount);
      }

      // Draw Crisp Architectural Wall Boundary & Structure Lines (depth-tested, occluded by props)
      if (wallLineCount > 0 && debugIdx === 0) {
        gl.useProgram(lineProg);
        gl.uniform3fv(uLoc(lineProg, 'uCamLook'), lookTarget);
        gl.uniform3fv(uLoc(lineProg, 'uCamPos'), camPos);
        gl.uniform3fv(uLoc(lineProg, 'uCamRight'), CAM_RIGHT);
        gl.uniform3fv(uLoc(lineProg, 'uCamUp'), CAM_UP);
        gl.uniform3fv(uLoc(lineProg, 'uCamFwd'), CAM_FWD);
        gl.uniform1f(uLoc(lineProg, 'uOrthoHalfH'), cam.orthoHalfH);
        gl.uniform1f(uLoc(lineProg, 'uAspect'), aspect);
        gl.uniform4f(uLoc(lineProg, 'uColor'), 0.23, 0.28, 0.32, 0.44);
        gl.enable(gl.DEPTH_TEST);
        gl.depthFunc(gl.LEQUAL);
        gl.depthMask(false);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.bindVertexArray(wallLineVao);
        gl.drawArrays(gl.LINES, 0, wallLineCount);
        gl.depthMask(true);
      }

      // Draw Pre-Baked Furniture Quads with exact 3D Depth Reconstruction (`gl_FragDepth`) & 1.5x Rim
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(true);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(propProg);
      gl.uniform3fv(uLoc(propProg, 'uCamLook'), lookTarget);
      gl.uniform3fv(uLoc(propProg, 'uCamPos'), camPos);
      gl.uniform3fv(uLoc(propProg, 'uCamRight'), CAM_RIGHT);
      gl.uniform3fv(uLoc(propProg, 'uCamUp'), CAM_UP);
      gl.uniform3fv(uLoc(propProg, 'uCamFwd'), CAM_FWD);
      gl.uniform1f(uLoc(propProg, 'uOrthoHalfH'), cam.orthoHalfH);
      gl.uniform1f(uLoc(propProg, 'uAspect'), aspect);
      gl.uniform1i(uLoc(propProg, 'uColorTex'), 0);
      gl.uniform1i(uLoc(propProg, 'uNhTex'), 1);
      gl.uniform1i(uLoc(propProg, 'uAuxTex'), 2);
      gl.uniform1i(uLoc(propProg, 'uShadowMapTex'), 3);
      gl.uniform3fv(uLoc(propProg, 'uSunCenter'), sunCenter);
      gl.uniform3fv(uLoc(propProg, 'uSunOrigin'), sunOrigin);
      gl.uniform3fv(uLoc(propProg, 'uSunRight'), sunRight);
      gl.uniform3fv(uLoc(propProg, 'uSunUp'), sunUp);
      gl.uniform3fv(uLoc(propProg, 'uSunFwd'), sunFwd);
      gl.uniform1f(uLoc(propProg, 'uSunHalfExtent'), SUN_HALF_EXTENT);
      gl.uniform1f(uLoc(propProg, 'uShadowRes'), SHADOW_RES);
      gl.uniform3fv(uLoc(propProg, 'uSunDir'), sunDir);
      gl.uniform3fv(uLoc(propProg, 'uSunColor'), preset.sunRgb);
      gl.uniform3fv(uLoc(propProg, 'uAmbientColor'), preset.ambientRgb);
      gl.uniform1f(uLoc(propProg, 'uShadowStrength'), cfg.shadowStrengthPct / 100);
      gl.uniform1f(uLoc(propProg, 'uRimMult'), cfg.rimMult);
      gl.uniform1f(uLoc(propProg, 'uLampScale'), cfg.lampIntensityPct / 100);
      gl.uniform1f(uLoc(propProg, 'uNightFactor'), preset.nightFactor);
      gl.uniform1i(uLoc(propProg, 'uDebugView'), debugIdx);
      gl.uniform1i(uLoc(propProg, 'uLightCount'), lightCount);
      gl.uniform4fv(uLoc(propProg, 'uLightPosRad[0]'), lightPosRad);
      gl.uniform4fv(uLoc(propProg, 'uLightColInten[0]'), lightColInten);

      const effectiveOutlineMult =
        latestRef.current.outlineWidthMult !== undefined
          ? latestRef.current.outlineWidthMult
          : iMode === 'game'
            ? 2.0
            : 0.0;
      gl.uniform1f(uLoc(propProg, 'uOutlineWidthMult'), effectiveOutlineMult);

      gl.bindVertexArray(quadVao);
      const sortedProps = [...loadedProps].sort((a, b) => (a.prop.wx + a.prop.wz) - (b.prop.wx + b.prop.wz));
      for (const item of sortedProps) {
        if (!item.slot.ready) continue;
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, item.slot.colorTex);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, item.slot.nhTex);
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, item.slot.auxTex);

        gl.uniform3f(uLoc(propProg, 'uAnchorWorld'), item.prop.wx, item.prop.floorY, item.prop.wz);
        gl.uniform1f(uLoc(propProg, 'uOrthoUnits'), item.meta.orthoUnits);
        gl.uniform1f(uLoc(propProg, 'uAnchorV'), 0.65);
        gl.uniform1f(uLoc(propProg, 'uIsSimpleSprite'), 0.0);
        gl.uniform1f(uLoc(propProg, 'uMyCasterId'), (2 + item.idx) % 250);
        gl.uniform1f(uLoc(propProg, 'uIsSelected'), item.prop.instanceId === selPropId ? 1.0 : 0.0);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }

      // Draw Chibi Actors when mounted inside live game stage (`RoomSceneStage` 1-location test)
      const cActors = latestRef.current.chibiActors;
      if (cActors && cActors.length > 0) {
        const liveState = latestRef.current.liveChibiStateRef?.current;
        const cOrthoUnits = (latestRef.current.chibiHeightMeters / 0.8354087) / (873 / 1024);
        for (const actor of cActors) {
          const slot = getOrLoadSimpleTex(actor.colorUrl);
          if (!slot.ready) continue;
          const uv =
            liveState && actor.id === 'boss'
              ? liveState.boss.uv
              : liveState && actor.id === 'guest'
                ? liveState.guest.uv
                : actor.uv;
          // Map normalized bundle UV -> world XZ at y=0 (invariant to game camera pan/zoom)
          const uvHalfH = latestRef.current.chibiUvOrthoHalfH ?? 12.0;
          const uvAspect = latestRef.current.chibiUvAspect ?? 1.25;
          const vxU = (uv[0] - 0.5) * uvHalfH * 2.0 * uvAspect;
          const vyU = (0.5 - uv[1]) * uvHalfH * 2.0;
          const tU = -(lookTarget[1] + CAM_UP[1] * vyU) / CAM_FWD[1];
          const awx = CAM_RIGHT[0] * vxU + CAM_UP[0] * vyU + CAM_FWD[0] * tU;
          const awz = CAM_RIGHT[2] * vxU + CAM_UP[2] * vyU + CAM_FWD[2] * tU;

          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, slot.tex);
          gl.uniform3f(uLoc(propProg, 'uAnchorWorld'), awx, 0.0, awz);
          gl.uniform1f(uLoc(propProg, 'uOrthoUnits'), cOrthoUnits);
          gl.uniform1f(uLoc(propProg, 'uAnchorV'), 0.944);
          gl.uniform1f(uLoc(propProg, 'uIsSimpleSprite'), 1.0);
          gl.uniform1f(uLoc(propProg, 'uMyCasterId'), 250.0);
          gl.uniform1f(
            uLoc(propProg, 'uIsSelected'),
            actor.id === latestRef.current.selectedActorId ? 1.0 : 0.0
          );
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        }
      }

      // Draw 3D Translucent Ghost Boxes & Edge Frames (`draw_wall` / `opening` / `demolish`)
      const ghostBoxes: Array<{
        x0: number; y0: number; z0: number; x1: number; y1: number; z1: number;
        fillCol: [number, number, number, number];
        lineCol: [number, number, number, number];
      }> = [];

      if (pRoomBoxForGhost) {
        const [rx0, rz0, rx1, rz1] = pRoomBoxForGhost;
        const ghH = cfg.wallCutaway === 'down' ? 0.42 : 2.6;
        ghostBoxes.push({
          x0: rx0, y0: 0.0, z0: rz0, x1: rx1, y1: ghH, z1: rz1,
          fillCol: [0.42, 0.75, 0.83, 0.16],
          lineCol: [0.24, 0.60, 0.70, 0.94],
        });
      } else if (selOpIdForGhost) {
        const segs = Object.values(st.walls).filter((w) => w.openingId === selOpIdForGhost || w.id === selOpIdForGhost);
        if (segs.length > 0) {
          const w0 = segs[0];
          const opMeta = resolveOpeningMeta(w0);
          const sMin = Math.min(...segs.map((w) => w.s));
          const sMax = Math.max(...segs.map((w) => w.s)) + 1;
          const y0 = opMeta.sillY;
          const y1 = opMeta.topY;
          const x0 = w0.axis === 'x' ? w0.c - 0.14 : sMin;
          const x1 = w0.axis === 'x' ? w0.c + 0.14 : sMax;
          const z0 = w0.axis === 'x' ? sMin : w0.c - 0.14;
          const z1 = w0.axis === 'x' ? sMax : w0.c + 0.14;
          ghostBoxes.push({
            x0, y0, z0, x1, y1, z1,
            fillCol: [0.42, 0.75, 0.83, 0.30],
            lineCol: [0.18, 0.56, 0.66, 0.98],
          });
        }
      }

      if (wLines.length > 0) {
        const ghH = cfg.wallCutaway === 'down' ? 0.42 : 3.1;
        for (const wl of wLines) {
          const x0 = wl.axis === 'x' ? wl.c - 0.1 : wl.s0;
          const x1 = wl.axis === 'x' ? wl.c + 0.1 : wl.s1;
          const z0 = wl.axis === 'x' ? wl.s0 : wl.c - 0.1;
          const z1 = wl.axis === 'x' ? wl.s1 : wl.c + 0.1;
          ghostBoxes.push({
            x0, y0: 0.0, z0, x1, y1: ghH, z1,
            fillCol: [0.29, 0.58, 0.47, 0.36],
            lineCol: [0.16, 0.45, 0.36, 0.95],
          });
        }
      } else if (tool === 'draw_wall' && hCur) {
        const ghH = cfg.wallCutaway === 'down' ? 0.42 : 3.1;
        ghostBoxes.push({
          x0: hCur.vx - 0.11, y0: 0.0, z0: hCur.vz - 0.11,
          x1: hCur.vx + 0.11, y1: ghH, z1: hCur.vz + 0.11,
          fillCol: [0.29, 0.58, 0.47, 0.42],
          lineCol: [0.16, 0.45, 0.36, 0.98],
        });
      } else if (tool === 'opening' && hCur?.wallHit) {
        const hit = hCur.wallHit;
        const opSpec = resolveOpeningPresetItem(opPresetId ?? (opKind === 'door' ? 'door_2m' : 'win_2m'));
        const s0 = resolveCenteredOpeningSpan(st.walls, hit.axis, hit.c, hit.along, opSpec.span);
        const valid = s0 !== null;
        const segStart = s0 ?? hit.s;
        const segEnd = segStart + (valid ? opSpec.span : 1);
        const y0 = opSpec.sillY;
        const y1 = opSpec.topY;
        const x0 = hit.axis === 'x' ? hit.c - 0.13 : segStart;
        const x1 = hit.axis === 'x' ? hit.c + 0.13 : segEnd;
        const z0 = hit.axis === 'x' ? segStart : hit.c - 0.13;
        const z1 = hit.axis === 'x' ? segEnd : hit.c + 0.13;
        ghostBoxes.push({
          x0, y0, z0, x1, y1, z1,
          fillCol: valid ? [0.29, 0.58, 0.47, 0.42] : [0.85, 0.42, 0.32, 0.42],
          lineCol: valid ? [0.15, 0.48, 0.37, 0.98] : [0.78, 0.25, 0.20, 0.98],
        });
      } else if (tool === 'demolish' && hCur?.wallHit) {
        const hit = hCur.wallHit;
        const target = st.walls[wallId(hit.axis, hit.c, hit.s)];
        let s0 = hit.s;
        let s1 = hit.s + 1;
        if (target?.openingId) {
          const mates = Object.values(st.walls).filter((m) => m.openingId === target.openingId);
          if (mates.length > 0) {
            s0 = Math.min(...mates.map((m) => m.s));
            s1 = Math.max(...mates.map((m) => m.s)) + 1;
          }
        }
        const x0 = hit.axis === 'x' ? hit.c - 0.12 : s0;
        const x1 = hit.axis === 'x' ? hit.c + 0.12 : s1;
        const z0 = hit.axis === 'x' ? s0 : hit.c - 0.12;
        const z1 = hit.axis === 'x' ? s1 : hit.c + 0.12;
        ghostBoxes.push({
          x0, y0: 0.0, z0, x1, y1: hit.wallH, z1,
          fillCol: [0.85, 0.42, 0.32, 0.38],
          lineCol: [0.78, 0.25, 0.20, 0.95],
        });
      }

      if (ghostBoxes.length > 0) {
        gl.useProgram(lineProg);
        gl.uniform3fv(uLoc(lineProg, 'uCamLook'), lookTarget);
        gl.uniform3fv(uLoc(lineProg, 'uCamPos'), camPos);
        gl.uniform3fv(uLoc(lineProg, 'uCamRight'), CAM_RIGHT);
        gl.uniform3fv(uLoc(lineProg, 'uCamUp'), CAM_UP);
        gl.uniform3fv(uLoc(lineProg, 'uCamFwd'), CAM_FWD);
        gl.uniform1f(uLoc(lineProg, 'uOrthoHalfH'), cam.orthoHalfH);
        gl.uniform1f(uLoc(lineProg, 'uAspect'), aspect);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(false);
        gl.bindVertexArray(lineVao);
        gl.bindBuffer(gl.ARRAY_BUFFER, lineVbo);

        for (const b of ghostBoxes) {
          const tris = new Float32Array([
            b.x0, b.y0, b.z0, b.x0, b.y0, b.z1, b.x0, b.y1, b.z1,
            b.x0, b.y0, b.z0, b.x0, b.y1, b.z1, b.x0, b.y1, b.z0,
            b.x1, b.y0, b.z0, b.x1, b.y1, b.z0, b.x1, b.y1, b.z1,
            b.x1, b.y0, b.z0, b.x1, b.y1, b.z1, b.x1, b.y0, b.z1,
            b.x0, b.y0, b.z0, b.x0, b.y1, b.z0, b.x1, b.y1, b.z0,
            b.x0, b.y0, b.z0, b.x1, b.y1, b.z0, b.x1, b.y0, b.z0,
            b.x0, b.y0, b.z1, b.x1, b.y0, b.z1, b.x1, b.y1, b.z1,
            b.x0, b.y0, b.z1, b.x1, b.y1, b.z1, b.x0, b.y1, b.z1,
            b.x0, b.y1, b.z0, b.x0, b.y1, b.z1, b.x1, b.y1, b.z1,
            b.x0, b.y1, b.z0, b.x1, b.y1, b.z1, b.x1, b.y1, b.z0,
          ]);
          gl.uniform4fv(uLoc(lineProg, 'uColor'), b.fillCol);
          gl.bufferData(gl.ARRAY_BUFFER, tris, gl.DYNAMIC_DRAW);
          gl.drawArrays(gl.TRIANGLES, 0, 30);

          const edges = new Float32Array([
            b.x0, b.y0, b.z0, b.x1, b.y0, b.z0, b.x1, b.y0, b.z0, b.x1, b.y0, b.z1,
            b.x1, b.y0, b.z1, b.x0, b.y0, b.z1, b.x0, b.y0, b.z1, b.x0, b.y0, b.z0,
            b.x0, b.y1, b.z0, b.x1, b.y1, b.z0, b.x1, b.y1, b.z0, b.x1, b.y1, b.z1,
            b.x1, b.y1, b.z1, b.x0, b.y1, b.z1, b.x0, b.y1, b.z1, b.x0, b.y1, b.z0,
            b.x0, b.y0, b.z0, b.x0, b.y1, b.z0, b.x1, b.y0, b.z0, b.x1, b.y1, b.z0,
            b.x1, b.y0, b.z1, b.x1, b.y1, b.z1, b.x0, b.y0, b.z1, b.x0, b.y1, b.z1,
          ]);
          gl.uniform4fv(uLoc(lineProg, 'uColor'), b.lineCol);
          gl.bufferData(gl.ARRAY_BUFFER, edges, gl.DYNAMIC_DRAW);
          gl.drawArrays(gl.LINES, 0, 24);
        }
        gl.depthMask(true);
      }

      // Draw Crisp Footprint Grid Border Under Selected Item, or Perimeter Border Around Selected Room (`select` mode)
      if (iMode !== 'game' && tool === 'select' && selPropId) {
        const selItem = loadedProps.find((it) => it.prop.instanceId === selPropId);
        if (selItem) {
          const surfOk =
            Boolean(selItem.prop.hostPropId) &&
            resolveSurfacePlacement(
              st,
              selItem.prop.catalogId,
              selItem.prop.yawDeg,
              selItem.prop.wx,
              selItem.prop.wz,
              resolveSpriteMeta,
              selItem.prop.instanceId
            ).valid;
          const ok =
            surfOk ||
            canPlacePropAt(
              st,
              selItem.prop.catalogId,
              selItem.prop.yawDeg,
              selItem.prop.wx,
              selItem.prop.wz,
              selItem.prop.instanceId
            );
          const fx0 = selItem.prop.wx - selItem.meta.sizeX_m * 0.5;
          const fx1 = selItem.prop.wx + selItem.meta.sizeX_m * 0.5;
          const fz0 = selItem.prop.wz - selItem.meta.sizeZ_m * 0.5;
          const fz1 = selItem.prop.wz + selItem.meta.sizeZ_m * 0.5;
          const fy = selItem.prop.floorY + 0.015;
          const gridLines: number[] = [
            fx0, fy, fz0, fx1, fy, fz0,
            fx1, fy, fz0, fx1, fy, fz1,
            fx1, fy, fz1, fx0, fy, fz1,
            fx0, fy, fz1, fx0, fy, fz0,
          ];
          for (let gx = Math.ceil(fx0 * 2) * 0.5 + 0.5; gx < fx1 - 1e-4; gx += 0.5) {
            if (gx > fx0 + 1e-4) gridLines.push(gx, fy, fz0, gx, fy, fz1);
          }
          for (let gz = Math.ceil(fz0 * 2) * 0.5 + 0.5; gz < fz1 - 1e-4; gz += 0.5) {
            if (gz > fz0 + 1e-4) gridLines.push(fx0, fy, gz, fx1, fy, gz);
          }
          gl.useProgram(lineProg);
          gl.uniform3fv(uLoc(lineProg, 'uCamLook'), lookTarget);
          gl.uniform3fv(uLoc(lineProg, 'uCamPos'), camPos);
          gl.uniform3fv(uLoc(lineProg, 'uCamRight'), CAM_RIGHT);
          gl.uniform3fv(uLoc(lineProg, 'uCamUp'), CAM_UP);
          gl.uniform3fv(uLoc(lineProg, 'uCamFwd'), CAM_FWD);
          gl.uniform1f(uLoc(lineProg, 'uOrthoHalfH'), cam.orthoHalfH);
          gl.uniform1f(uLoc(lineProg, 'uAspect'), aspect);
          gl.enable(gl.BLEND);
          gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
          gl.depthMask(false);
          gl.bindVertexArray(lineVao);
          gl.bindBuffer(gl.ARRAY_BUFFER, lineVbo);
          if (ok) {
            gl.uniform4f(uLoc(lineProg, 'uColor'), 0.16, 0.55, 0.42, 0.92);
          } else {
            gl.uniform4f(uLoc(lineProg, 'uColor'), 0.86, 0.28, 0.34, 0.96);
          }
          gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(gridLines), gl.DYNAMIC_DRAW);
          gl.drawArrays(gl.LINES, 0, gridLines.length / 3);
          gl.depthMask(true);
        }
      } else if (iMode !== 'game' && latestRef.current.selectedRoomId && !selPropId && !latestRef.current.selectedOpeningId) {
        const selRmId = latestRef.current.selectedRoomId;
        let selRoom: DetectedRoomRegion | null = null;
        for (const r of latestRef.current.cellToRoom.values()) {
          if (r.id === selRmId) {
            selRoom = r;
            break;
          }
        }
        if (selRoom) {
          const rmLines: number[] = [];
          const ry = 0.02;
          for (const [gx, gz] of selRoom.cells) {
            if (!selRoom.cellKeys.has(`${gx - 1},${gz}`)) rmLines.push(gx + 0.1, ry, gz, gx + 0.1, ry, gz + 1);
            if (!selRoom.cellKeys.has(`${gx + 1},${gz}`)) rmLines.push(gx + 0.9, ry, gz, gx + 0.9, ry, gz + 1);
            if (!selRoom.cellKeys.has(`${gx},${gz - 1}`)) rmLines.push(gx, ry, gz + 0.1, gx + 1, ry, gz + 0.1);
            if (!selRoom.cellKeys.has(`${gx},${gz + 1}`)) rmLines.push(gx, ry, gz + 0.9, gx + 1, ry, gz + 0.9);
          }
          if (rmLines.length > 0) {
            gl.useProgram(lineProg);
            gl.uniform3fv(uLoc(lineProg, 'uCamLook'), lookTarget);
            gl.uniform3fv(uLoc(lineProg, 'uCamPos'), camPos);
            gl.uniform3fv(uLoc(lineProg, 'uCamRight'), CAM_RIGHT);
            gl.uniform3fv(uLoc(lineProg, 'uCamUp'), CAM_UP);
            gl.uniform3fv(uLoc(lineProg, 'uCamFwd'), CAM_FWD);
            gl.uniform1f(uLoc(lineProg, 'uOrthoHalfH'), cam.orthoHalfH);
            gl.uniform1f(uLoc(lineProg, 'uAspect'), aspect);
            gl.enable(gl.BLEND);
            gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
            gl.depthMask(false);
            gl.bindVertexArray(lineVao);
            gl.bindBuffer(gl.ARRAY_BUFFER, lineVbo);
            gl.uniform4f(uLoc(lineProg, 'uColor'), 0.25, 0.64, 0.74, 0.94);
            gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(rmLines), gl.DYNAMIC_DRAW);
            gl.drawArrays(gl.LINES, 0, rmLines.length / 3);
            gl.depthMask(true);
          }
        }
      }

      // Resolve Hardware 4x MSAA Color Buffer to Default Canvas (`NEAREST` required for same-size resolve)
      if (usingMsaa && msaaFbo) {
        if (!msaaCheckedOnce) {
          while (gl.getError() !== gl.NO_ERROR) {
            // clear pre-existing flags before checking first blit result
          }
        }
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, msaaFbo);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
        gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        if (!msaaCheckedOnce) {
          const blitErr = gl.getError();
          if (blitErr !== gl.NO_ERROR) {
            console.warn('MSAA blit fallback triggered:', blitErr);
            msaaAllowed = false;
            scheduleDraw();
          } else {
            msaaCheckedOnce = true;
          }
        }
      }
    };

    const scheduleDraw = () => {
      if (!rafId) rafId = window.requestAnimationFrame(renderFrame);
    };
    redrawRef.current = scheduleDraw;
    if (redrawRefExternal) redrawRefExternal.current = scheduleDraw;

    const ro = new ResizeObserver(() => scheduleDraw());
    ro.observe(canvas);
    scheduleDraw();

    if (captureSnapshotRef) {
      captureSnapshotRef.current = () => {
        renderFrame();
        return canvas.toDataURL('image/png');
      };
    }

    return () => {
      ro.disconnect();
      if (rafId) window.cancelAnimationFrame(rafId);
      if (captureSnapshotRef) captureSnapshotRef.current = null;
      propCache.forEach((s) => {
        gl.deleteTexture(s.colorTex);
        gl.deleteTexture(s.nhTex);
        gl.deleteTexture(s.auxTex);
        gl.deleteVertexArray(s.proxyVao);
        gl.deleteBuffer(s.proxyVbo);
        gl.deleteBuffer(s.proxyEbo);
      });
      chibiTexCache.forEach((s) => gl.deleteTexture(s.tex));
      gl.deleteFramebuffer(shadowFbo);
      gl.deleteRenderbuffer(shadowDepthRb);
      gl.deleteTexture(shadowMapTex);
      if (msaaFbo) gl.deleteFramebuffer(msaaFbo);
      if (msaaColRb) gl.deleteRenderbuffer(msaaColRb);
      if (msaaDepRb) gl.deleteRenderbuffer(msaaDepRb);
      gl.deleteBuffer(archVbo);
      gl.deleteBuffer(archShdVbo);
      gl.deleteBuffer(wallLineVbo);
      gl.deleteBuffer(quadVbo);
      gl.deleteBuffer(lineVbo);
      gl.deleteVertexArray(archVao);
      gl.deleteVertexArray(archShdVao);
      gl.deleteVertexArray(wallLineVao);
      gl.deleteVertexArray(quadVao);
      gl.deleteVertexArray(lineVao);
      gl.deleteProgram(shadowProg);
      gl.deleteProgram(archProg);
      gl.deleteProgram(propProg);
      gl.deleteProgram(lineProg);
    };
  }, [captureSnapshotRef]);

  const handlePointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointersRef.current.size === 2) {
      const pts = Array.from(activePointersRef.current.values());
      const dist0 = Math.max(12, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
      const midX0 = 0.5 * (pts[0].x + pts[1].x);
      const midY0 = 0.5 * (pts[0].y + pts[1].y);
      panStateRef.current.active = false;
      emptyPanCandidateRef.current.active = false;
      onCanvasPointerUp(null, 0);
      pinchStateRef.current = {
        active: true,
        dist0,
        orthoHalfH0: camera.orthoHalfH,
        midX0,
        midY0,
        panX0: camera.panX,
        panZ0: camera.panZ,
      };
      return;
    }

    if (e.button === 1 || e.button === 2 || e.altKey) {
      e.preventDefault();
      panStateRef.current = {
        active: true,
        startX: e.clientX,
        startY: e.clientY,
        startPanX: camera.panX,
        startPanZ: camera.panZ,
      };
      canvas.setPointerCapture(e.pointerId);
      return;
    }
    const rect = canvas.getBoundingClientRect();
    const { buildState: st, settings: cfg, lookY: ly } = latestRef.current;
    const cur = pickBuildCursor(e.clientX - rect.left, e.clientY - rect.top, rect.width, rect.height, camera, st, cfg, ly);
    const handled = onCanvasPointerDown(cur, e.button, e.shiftKey);
    if (enableSelectEmptyPan && activeTool === 'select' && e.button === 0 && handled === false) {
      emptyPanCandidateRef.current = {
        active: true,
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        startPanX: camera.panX,
        startPanZ: camera.panZ,
      };
    }
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (activePointersRef.current.has(e.pointerId)) {
      activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }
    const rect = canvas.getBoundingClientRect();

    if (pinchStateRef.current.active && activePointersRef.current.size >= 2) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.max(12, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
      const midX = 0.5 * (pts[0].x + pts[1].x);
      const midY = 0.5 * (pts[0].y + pts[1].y);
      const p0 = pinchStateRef.current;
      const panDeadzone = 0.001;
      const nextHalfH = clampWithDeadzone(p0.orthoHalfH0 * (p0.dist0 / dist), 3.6, 16.5, panDeadzone);
      const unitsPerPx = (nextHalfH * 2.0) / Math.max(1, rect.height);
      const du = -(midX - p0.midX0) * unitsPerPx;
      const dv = (midY - p0.midY0) * unitsPerPx;
      const dPanX = CAM_RIGHT[0] * du + CAM_UP[0] * dv;
      const dPanZ = CAM_RIGHT[2] * du + CAM_UP[2] * dv;
      onChangeCamera({
        panX: clampWithDeadzone(p0.panX0 + dPanX, -10, 10, panDeadzone),
        panZ: clampWithDeadzone(p0.panZ0 + dPanZ, -10, 10, panDeadzone),
        orthoHalfH: nextHalfH,
      });
      return;
    }

    if (
      emptyPanCandidateRef.current.active &&
      emptyPanCandidateRef.current.pointerId === e.pointerId &&
      Math.hypot(e.clientX - emptyPanCandidateRef.current.startX, e.clientY - emptyPanCandidateRef.current.startY) >= 6
    ) {
      panStateRef.current = {
        active: true,
        startX: emptyPanCandidateRef.current.startX,
        startY: emptyPanCandidateRef.current.startY,
        startPanX: emptyPanCandidateRef.current.startPanX,
        startPanZ: emptyPanCandidateRef.current.startPanZ,
      };
      emptyPanCandidateRef.current.active = false;
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // ignore synthetic test pointer capture failures
      }
    }

    if (panStateRef.current.active) {
      const dxPx = e.clientX - panStateRef.current.startX;
      const dyPx = e.clientY - panStateRef.current.startY;
      const unitsPerPx = (camera.orthoHalfH * 2.0) / Math.max(1, rect.height);
      const du = -dxPx * unitsPerPx;
      const dv = dyPx * unitsPerPx;
      const dPanX = CAM_RIGHT[0] * du + CAM_UP[0] * dv;
      const dPanZ = CAM_RIGHT[2] * du + CAM_UP[2] * dv;
      const panDeadzone = 0.001;
      onChangeCamera({
        ...camera,
        panX: clampWithDeadzone(panStateRef.current.startPanX + dPanX, -10, 10, panDeadzone),
        panZ: clampWithDeadzone(panStateRef.current.startPanZ + dPanZ, -10, 10, panDeadzone),
      });
      return;
    }
    const { buildState: st, settings: cfg, lookY: ly } = latestRef.current;
    const cur = pickBuildCursor(e.clientX - rect.left, e.clientY - rect.top, rect.width, rect.height, camera, st, cfg, ly);
    onCanvasPointerMove(cur, e.clientX, e.clientY);
  };

  const handlePointerUp = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    activePointersRef.current.delete(e.pointerId);
    if (emptyPanCandidateRef.current.pointerId === e.pointerId) {
      emptyPanCandidateRef.current.active = false;
    }
    if (pinchStateRef.current.active && activePointersRef.current.size < 2) {
      pinchStateRef.current.active = false;
      onCanvasPointerUp(null, e.button);
      return;
    }
    if (panStateRef.current.active) {
      panStateRef.current.active = false;
      try {
        canvas?.releasePointerCapture(e.pointerId);
      } catch {
        // ignore if not captured
      }
      return;
    }
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const { buildState: st, settings: cfg, lookY: ly } = latestRef.current;
    const cur = pickBuildCursor(e.clientX - rect.left, e.clientY - rect.top, rect.width, rect.height, camera, st, cfg, ly);
    onCanvasPointerUp(cur, e.button);
  };

  const handleWheel = (e: ReactWheelEvent<HTMLCanvasElement>) => {
    if (disableInternalPointer) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const ox = e.clientX - rect.left;
    const oy = e.clientY - rect.top;
    const cssW = Math.max(1, rect.width);
    const cssH = Math.max(1, rect.height);
    const aspect = Math.max(0.25, cssW / cssH);
    const ndcX = (ox / cssW) * 2.0 - 1.0;
    const ndcY = 1.0 - (oy / cssH) * 2.0;

    const baseCam = targetCamRef.current ?? camera;
    const factor = e.deltaY > 0 ? 1.12 : 0.88;
    const zoomDeadzone = 0.001;
    const nextH = clampWithDeadzone(baseCam.orthoHalfH * factor, 3.2, 18.0, zoomDeadzone);

    // Solve world floor point currently under cursor at `baseCam`
    const vx0 = ndcX * baseCam.orthoHalfH * aspect;
    const vy0 = ndcY * baseCam.orthoHalfH;
    const t0 = -(latestRef.current.lookY + CAM_UP[1] * vy0) / CAM_FWD[1];
    const wx0 = baseCam.panX + CAM_RIGHT[0] * vx0 + CAM_UP[0] * vy0 + CAM_FWD[0] * t0;
    const wz0 = baseCam.panZ + CAM_RIGHT[2] * vx0 + CAM_UP[2] * vy0 + CAM_FWD[2] * t0;

    // Solve new panX/panZ so `(wx0, wz0)` stays pinned under cursor at `nextH`
    const vx1 = ndcX * nextH * aspect;
    const vy1 = ndcY * nextH;
    const t1 = -(latestRef.current.lookY + CAM_UP[1] * vy1) / CAM_FWD[1];
    const nextPanX = clampWithDeadzone(wx0 - (CAM_RIGHT[0] * vx1 + CAM_UP[0] * vy1 + CAM_FWD[0] * t1), -10, 10, zoomDeadzone);
    const nextPanZ = clampWithDeadzone(wz0 - (CAM_RIGHT[2] * vx1 + CAM_UP[2] * vy1 + CAM_FWD[2] * t1), -10, 10, zoomDeadzone);

    targetCamRef.current = { panX: nextPanX, panZ: nextPanZ, orthoHalfH: nextH };
    if (!zoomRafRef.current) {
      const stepZoom = () => {
        const tgt = targetCamRef.current;
        if (!tgt) {
          zoomRafRef.current = 0;
          return;
        }
        const cur = latestRef.current.camera;
        const dh = tgt.orthoHalfH - cur.orthoHalfH;
        const dx = tgt.panX - cur.panX;
        const dz = tgt.panZ - cur.panZ;
        if (Math.abs(dh) < 0.006 && Math.abs(dx) < 0.004 && Math.abs(dz) < 0.004) {
          onChangeCamera(tgt);
          targetCamRef.current = null;
          zoomRafRef.current = 0;
          return;
        }
        onChangeCamera({
          panX: cur.panX + dx * 0.30,
          panZ: cur.panZ + dz * 0.30,
          orthoHalfH: cur.orthoHalfH + dh * 0.30,
        });
        zoomRafRef.current = window.requestAnimationFrame(stepZoom);
      };
      zoomRafRef.current = window.requestAnimationFrame(stepZoom);
    }
  };

  if (webglError) {
    return (
      <div className="w-full h-full flex items-center justify-center bg-slate-100 text-slate-700 font-semibold text-sm">
        {webglError}
      </div>
    );
  }

  return (
    <canvas
      ref={canvasRef}
      onPointerDown={disableInternalPointer ? undefined : handlePointerDown}
      onPointerMove={disableInternalPointer ? undefined : handlePointerMove}
      onPointerUp={disableInternalPointer ? undefined : handlePointerUp}
      onPointerCancel={disableInternalPointer ? undefined : handlePointerUp}
      onPointerLeave={disableInternalPointer ? undefined : () => onCanvasPointerMove(null, 0, 0)}
      onWheel={disableInternalPointer ? undefined : handleWheel}
      onContextMenu={(e) => e.preventDefault()}
      className={`${
        disableInternalPointer
          ? 'w-full h-full block pointer-events-none select-none'
          : activeTool === 'select'
            ? 'w-full h-full block touch-none select-none cursor-default'
            : activeTool === 'room_paint'
              ? 'w-full h-full block touch-none select-none cursor-pointer'
              : 'w-full h-full block touch-none select-none cursor-crosshair'
      } ${className}`}
    />
  );
}

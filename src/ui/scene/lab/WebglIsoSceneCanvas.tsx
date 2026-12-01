import {
  useEffect,
  useRef,
  useState,
  type MutableRefObject,
  type ReactElement,
  type RefObject,
} from 'react';
import type { SkyIcon, WeatherKind } from '../../../core/types.ts';
import {
  computeFloorCamDepthNorm,
  type PlacedPropInstance,
  type PropSpriteMeta,
} from '../bakedVenueManifest.ts';
import {
  CHIBI_RIG_ANCHOR_V,
  CHIBI_RIG_CANVAS_H,
  CHIBI_RIG_CANVAS_W,
  CHIBI_RIG_VISIBLE_FRAC,
} from '../chibi/chibiRigAssets.ts';
import type { LiveChibiFrameState } from '../chibi/useChibiWalkController.ts';
import {
  resolveSkyWeatherLighting,
  type NormalShadingMode,
  type SceneLabParams,
} from '../scene-stylization.ts';

export interface SceneChibiActorSpec {
  id: 'boss' | 'guest';
  colorUrl: string;
  uv: [number, number];
}

export interface SceneCanvasProps {
  layerMode: 'dual_baked' | 'single_cal';
  exteriorUrl?: string | null;
  colorUrl: string;
  nhzUrl?: string | null;
  depthUrl?: string | null;
  rawOccUrl?: string | null;
  aspectRatio: number;
  orthoHeightUnits: number;
  buildingScaleRatio: number;
  floorY: number;
  params: SceneLabParams;
  normalMode: NormalShadingMode;
  sky: SkyIcon;
  weather: WeatherKind;
  holdBeforeAfter: boolean;
  activeCenterUv: [number, number];
  activeRadiusUv: [number, number];
  selectedAdjCenterUv?: [number, number] | null;
  lanternUv: [number, number];
  lanternEnabled: boolean;
  showProps: boolean;
  showExterior?: boolean;
  showChibis: boolean;
  showOcc: boolean;
  highlightOcc: boolean;
  placedProps: ReadonlyArray<PlacedPropInstance>;
  propSpritesByKey: Readonly<Record<string, PropSpriteMeta>>;
  chibiActors: ReadonlyArray<SceneChibiActorSpec>;
  highlightedPropUv?: [number, number] | null;
  propPopPulse?: { uv: [number, number]; nonce: number } | null;
  selectedPropInstanceId?: string | null;
  selectedActorId?: 'boss' | 'guest' | null;
  outlineWidthMult?: number;
  liveChibiStateRef?: RefObject<LiveChibiFrameState | null>;
  redrawRef?: MutableRefObject<(() => void) | null>;
  onContextLostChange?: (lost: boolean) => void;
}

const CHIBI_VISIBLE_FRAC = 873 / 1024;
const ISO_VERT_COS = 0.8354087; // Exact #32B camera UP.y
const CHIBI_ANCHOR_V = 0.944;

const VERT_SRC = `#version 300 es
precision highp float;
in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = vec2(aPos.x * 0.5 + 0.5, 0.5 - aPos.y * 0.5);
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

const ENTITY_VERT_SRC = `#version 300 es
precision highp float;
in vec2 aPos;
uniform vec4 uQuadRectUv; // (minU, minV, maxU, maxV) in stage [0..1] top-left space
out vec2 vSpriteUv;
out vec2 vStageUv;
void main() {
  vSpriteUv = vec2(aPos.x * 0.5 + 0.5, 0.5 - aPos.y * 0.5);
  vStageUv = mix(uQuadRectUv.xy, uQuadRectUv.zw, vSpriteUv);
  gl_Position = vec4(vStageUv.x * 2.0 - 1.0, 1.0 - vStageUv.y * 2.0, 0.0, 1.0);
}
`;

const SCENE_FRAG_SRC = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 outColor;

uniform sampler2D uExtColorTex;
uniform sampler2D uColorTex;
uniform sampler2D uNhzTex;
uniform sampler2D uDepthTex;
uniform vec2 uExtTexelSize;
uniform vec2 uBldgTexelSize;
uniform float uAspectRatio;
uniform float uBldgScale; // 1.25 for dual_baked, 1.0 for single_cal
uniform int uLayerMode;   // 0=single_cal, 1=dual_baked
uniform int uShowExterior; // 1=composite exterior backdrop, 0=clean mist fallback
uniform int uNhzFormat;   // 0=none, 1=rgba_1x, 2=1to1_2x2_lossless
uniform int uNormalMode;  // 0=baked, 1=relief2d, 2=flat, 3=debug_normals, 4=debug_zones
uniform int uRawBypass;
uniform float uHighlightOcc;

uniform vec2 uActiveCenterUv;
uniform vec2 uActiveRadiusUv;
uniform vec2 uSelectedAdjCenterUv;
uniform float uSelectedAdjActive;
uniform vec2 uLanternUv;
uniform float uLanternEnabled;
uniform float uPropLanternIntensity;

// Up to 32 ground contact AO shadow discs: xy = (u, v), z = radiusUv, w = opacity weight
uniform int uShadowCount;
uniform vec4 uShadowData[32];
uniform float uChibiShadowStrength;

uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uAmbientColor;
uniform vec3 uMistColor;
uniform vec3 uVoidBlendColor;
uniform vec3 uShaftColor;
uniform float uNightFactor;
uniform float uWetFloorFactor;

uniform float uContrast;
uniform float uGamma;
uniform float uBrightness;
uniform float uSaturation;
uniform float uColorTemp;
uniform float uShadowSplitTint;
uniform float uShadowToe;
uniform float uAdjRoomDim;
uniform float uDoorwaySpill;
uniform float uExtMistMix;
uniform float uExtDesat;
uniform float uTiltShiftBlurPx;
uniform float uVoidMistBlend;
uniform float uNormalStrength;
uniform float uReliefScale;
uniform float uInteriorLamp;
uniform float uWindowShaft;
uniform float uRoomFadeAlpha;

float luma709(vec3 c) {
  return dot(c, vec3(0.2126, 0.7152, 0.0722));
}

vec3 srgbToLinear(vec3 c) {
  return pow(max(c, vec3(0.0)), vec3(2.2));
}

vec3 linearToSrgb(vec3 c) {
  return pow(max(c, vec3(0.0)), vec3(1.0 / 2.2));
}

vec3 sampleBlurredExt(vec2 uv, float radiusPx) {
  if (radiusPx <= 0.25) {
    return texture(uExtColorTex, uv).rgb;
  }
  float lod = clamp(log2(max(1.0, radiusPx)) * 0.65, 0.0, 3.2);
  vec3 sum = textureLod(uExtColorTex, uv, lod).rgb;
  const float GOLDEN = 2.39996323;
  for (int i = 0; i < 4; i++) {
    float fi = float(i) + 0.5;
    float r = sqrt(fi / 4.0) * radiusPx;
    float a = fi * GOLDEN;
    vec2 ofs = vec2(cos(a), sin(a)) * r * uExtTexelSize;
    sum += textureLod(uExtColorTex, clamp(uv + ofs, vec2(0.001), vec2(0.999)), lod).rgb;
  }
  return sum / 5.0;
}

vec2 isoScreenToWorldXZ(vec2 dUv, float aspect) {
  float du = dUv.x * aspect;
  float dv = dUv.y;
  return vec2(
    0.70710678 * du + 1.22474487 * dv,
   -0.70710678 * du + 1.22474487 * dv
  );
}

vec3 deriveScreenReliefNormal(sampler2D tex, vec2 uv, vec2 texelSz, float scale) {
  vec2 e1 = texelSz * 1.4;
  vec2 e2 = texelSz * 4.2;
  float lL1 = luma709(texture(tex, uv - vec2(e1.x, 0.0)).rgb);
  float lR1 = luma709(texture(tex, uv + vec2(e1.x, 0.0)).rgb);
  float lU1 = luma709(texture(tex, uv - vec2(0.0, e1.y)).rgb);
  float lD1 = luma709(texture(tex, uv + vec2(0.0, e1.y)).rgb);
  float lL2 = luma709(textureLod(tex, uv - vec2(e2.x, 0.0), 1.0).rgb);
  float lR2 = luma709(textureLod(tex, uv + vec2(e2.x, 0.0), 1.0).rgb);
  float lU2 = luma709(textureLod(tex, uv - vec2(0.0, e2.y), 1.0).rgb);
  float lD2 = luma709(textureLod(tex, uv + vec2(0.0, e2.y), 1.0).rgb);
  float gx = ((lR1 - lL1) * 0.65 + (lR2 - lL2) * 0.35) * scale * 2.2;
  float gy = ((lD1 - lU1) * 0.65 + (lD2 - lU2) * 0.35) * scale * 2.2;
  return normalize(vec3(-0.70710678 * gx + 0.81649658 * gy, 0.74, 0.70710678 * gx + 0.81649658 * gy));
}

void main() {
  vec2 bldgUv = (vUv - 0.5) * uBldgScale + 0.5;
  bool inBldgBounds = (bldgUv.x >= 0.0 && bldgUv.x <= 1.0 && bldgUv.y >= 0.0 && bldgUv.y <= 1.0);

  vec4 bldgPremul = inBldgBounds ? texture(uColorTex, bldgUv) : vec4(0.0);
  float bldgAlpha = uLayerMode == 1 ? bldgPremul.a : 1.0;
  vec3 bldgSrgb = bldgAlpha > 0.004 ? bldgPremul.rgb / bldgAlpha : vec3(0.0);

  vec2 dActive = (vUv - uActiveCenterUv) / max(uActiveRadiusUv, vec2(0.05));
  float activeEllip = length(dActive);

  if (uRawBypass == 1) {
    vec3 extRaw = uShowExterior == 1 ? texture(uExtColorTex, vUv).rgb : vec3(0.855, 0.886, 0.902);
    vec3 compRaw = uLayerMode == 1 ? mix(extRaw, bldgSrgb, bldgAlpha) : bldgSrgb;
    outColor = vec4(compRaw, uRoomFadeAlpha);
    return;
  }

  vec3 nrm = vec3(0.0, 1.0, 0.0);
  float heightNorm = 0.25;
  int zoneId = 3;
  float waterMask = 0.0;
  float emissiveMask = 0.0;
  float wallCapMask = 0.0;
  float frontOccMask = 0.0;

  if (uLayerMode == 1 && uNhzFormat == 2) {
    if (!inBldgBounds || bldgAlpha < 0.12) {
      zoneId = 1;
      nrm = uShowExterior == 1
        ? deriveScreenReliefNormal(uExtColorTex, vUv, uExtTexelSize, uReliefScale * 0.8)
        : vec3(0.0, 1.0, 0.0);
    } else {
      vec3 nSample = texture(uNhzTex, bldgUv).rgb;
      ivec2 nhzSz = textureSize(uNhzTex, 0);
      ivec2 nhzPx = clamp(ivec2(floor(bldgUv * vec2(nhzSz))), ivec2(0), nhzSz - ivec2(1));
      float tagByte = floor(texelFetch(uNhzTex, nhzPx, 0).a * 255.0 + 0.5);

      ivec2 depSz = textureSize(uDepthTex, 0);
      ivec2 depPx = clamp(ivec2(floor(bldgUv * vec2(depSz))), ivec2(0), depSz - ivec2(1));
      vec3 depVal = texelFetch(uDepthTex, depPx, 0).rgb;
      heightNorm = depVal.b;
      frontOccMask = (depVal.g > 0.25 && depVal.g < 0.75) ? 1.0 : 0.0;

      if (tagByte < 72.0) {
        zoneId = 1;
      } else if (tagByte < 112.0) {
        zoneId = 1;
        waterMask = tagByte >= 88.0 ? 1.0 : 0.0;
      } else if (tagByte < 160.0) {
        zoneId = 2;
      } else {
        zoneId = 3;
        if (tagByte >= 208.0 && tagByte < 240.0) {
          wallCapMask = 1.0;
        } else if (tagByte >= 240.0) {
          emissiveMask = 1.0;
        }
      }

      if (uNormalMode == 1) {
        nrm = deriveScreenReliefNormal(uColorTex, bldgUv, uBldgTexelSize, uReliefScale);
      } else {
        vec3 decoded = nSample * 2.0 - 1.0;
        float dLen = length(decoded);
        nrm = dLen > 0.05 ? decoded / dLen : vec3(0.0, 1.0, 0.0);
      }
    }
  } else if (uNhzFormat == 1) {
    vec4 nhz = texture(uNhzTex, vUv);
    float aByte = floor(nhz.a * 255.0 + 0.5);
    zoneId = int(clamp(floor(aByte / 64.0), 0.0, 3.0));
    heightNorm = mod(aByte, 64.0) / 63.0;
    if (uNormalMode == 1) {
      nrm = deriveScreenReliefNormal(uColorTex, vUv, uBldgTexelSize, uReliefScale);
    } else {
      vec3 decoded = nhz.rgb * 2.0 - 1.0;
      float dLen = length(decoded);
      nrm = dLen > 0.05 ? decoded / dLen : vec3(0.0, 1.0, 0.0);
    }
  } else {
    nrm = deriveScreenReliefNormal(uColorTex, vUv, uBldgTexelSize, uReliefScale);
    float rawLum = luma709(bldgSrgb);
    if (rawLum < 0.135 && activeEllip > 1.35) {
      zoneId = 0;
    } else if (activeEllip <= 0.96) {
      zoneId = 3;
    } else if (activeEllip <= 1.65 && rawLum < 0.56) {
      zoneId = 2;
    } else {
      zoneId = 1;
    }
  }

  if (uNormalMode == 3) {
    outColor = vec4(nrm * 0.5 + 0.5, 1.0);
    return;
  }

  if (uNormalMode == 4) {
    vec3 extC = uShowExterior == 1 ? texture(uExtColorTex, vUv).rgb : vec3(0.855, 0.886, 0.902);
    vec3 baseC = uLayerMode == 1 ? mix(extC, bldgSrgb, bldgAlpha) : bldgSrgb;
    vec3 zCol = vec3(0.76, 0.82, 0.86);
    if (zoneId == 1) zCol = vec3(0.42, 0.72, 0.65);
    else if (zoneId == 2) zCol = vec3(0.27, 0.41, 0.45);
    else if (zoneId == 3) zCol = vec3(0.89, 0.66, 0.34);
    outColor = vec4(mix(baseC, zCol, 0.62), 1.0);
    return;
  }

  // Dual-layer composite with peripheral tilt-shift DoF on exterior crossroad
  float extFactor = (zoneId == 1 || zoneId == 0) ? smoothstep(0.68, 1.50, activeEllip) : 0.0;
  float blurPx = uTiltShiftBlurPx * extFactor;
  vec3 extSrgb = uLayerMode == 1
    ? (uShowExterior == 1
      ? (blurPx > 0.25 ? sampleBlurredExt(vUv, blurPx) : texture(uExtColorTex, vUv).rgb)
      : vec3(0.855, 0.886, 0.902))
    : bldgSrgb;
  vec3 baseSrgb = uLayerMode == 1 ? mix(extSrgb, bldgSrgb, bldgAlpha) : (blurPx > 0.25 ? sampleBlurredExt(vUv, blurPx) : bldgSrgb);
  vec3 lin = srgbToLinear(baseSrgb);

  if (emissiveMask > 0.5) {
    float emitBoost = mix(1.04, 1.36, uNightFactor);
    lin *= vec3(1.06, 0.96, 0.82) * emitBoost;
  } else if (uNormalMode != 2 && uNormalStrength > 0.001) {
    float ndotl = max(0.0, dot(nrm, normalize(uSunDir)));
    float shadeScale = mix(1.0, 0.52 + 0.76 * ndotl, clamp(uNormalStrength, 0.0, 2.0) * 0.68);
    vec3 lightTint = mix(uAmbientColor * 1.45, uSunColor, ndotl);
    vec3 modulated = lin * mix(vec3(1.0), lightTint * shadeScale, 0.74);
    lin = mix(lin, modulated, clamp(uNormalStrength * 0.85, 0.0, 1.0));

    if ((waterMask > 0.5 || (uWetFloorFactor > 0.01 && zoneId == 1)) && nrm.y > 0.65) {
      vec3 halfVec = normalize(normalize(uSunDir) + vec3(0.35, 0.75, 0.35));
      float spec = pow(max(0.0, dot(nrm, halfVec)), 28.0);
      float wetWeight = waterMask > 0.5 ? (0.12 + 0.14 * uWetFloorFactor) : (uWetFloorFactor * 0.16);
      lin += uSunColor * spec * wetWeight;
    }
  } else {
    lin *= mix(vec3(1.0), uAmbientColor * 1.18 + uSunColor * 0.42, 0.45);
  }

  float roomDist = length((vUv - uActiveCenterUv) / max(uActiveRadiusUv * 1.25, vec2(0.08)));
  float interiorFalloff = exp(-roomDist * roomDist * 1.35);
  float nightBoost = mix(0.45, 1.45, uNightFactor);
  vec3 warmLampCol = srgbToLinear(vec3(1.0, 0.86, 0.65));

  if (zoneId == 3 && wallCapMask < 0.5) {
    float upBounce = 0.55 + 0.45 * max(0.0, nrm.y);
    lin += lin * warmLampCol * interiorFalloff * uInteriorLamp * nightBoost * 0.42 * upBounce;
    if (uWindowShaft > 0.01 && uNightFactor < 0.75) {
      float diag = (vUv.x - uActiveCenterUv.x) * 0.82 - (vUv.y - uActiveCenterUv.y) * 0.58;
      float beam1 = smoothstep(0.18, 0.0, abs(diag + 0.05));
      float beam2 = smoothstep(0.14, 0.0, abs(diag - 0.13));
      float shaftMask = (beam1 + beam2 * 0.7) * smoothstep(1.1, 0.15, roomDist);
      lin += srgbToLinear(uShaftColor) * shaftMask * uWindowShaft * 0.18 * (1.0 - uNightFactor);
    }
  } else if (zoneId == 2) {
    float spill = exp(-roomDist * roomDist * 2.2) * uDoorwaySpill;
    vec3 coolDimTint = srgbToLinear(vec3(0.24, 0.33, 0.39));
    float adjSelBoost = 0.0;
    if (uSelectedAdjActive > 0.005) {
      float selD = length((vUv - uSelectedAdjCenterUv) / vec2(0.15, 0.13));
      adjSelBoost = exp(-selD * selD * 1.8) * 0.58 * clamp(uSelectedAdjActive, 0.0, 1.0);
    }
    float dimWeight = clamp(uAdjRoomDim * (1.0 - spill * 0.7) * (1.0 - adjSelBoost * 0.65), 0.0, 0.88);
    lin = mix(lin, lin * 0.42 + coolDimTint * 0.06, dimWeight);
    lin += lin * warmLampCol * spill * 0.55;
    if (adjSelBoost > 0.01) {
      lin += lin * vec3(0.75, 0.92, 0.96) * adjSelBoost * 0.40;
    }
  }

  float roomScaleRef = max(uActiveRadiusUv.x / 0.16, 0.72);
  if (uLanternEnabled > 0.5 && uPropLanternIntensity > 0.01) {
    vec2 dXZ = isoScreenToWorldXZ(uLanternUv - vUv, uAspectRatio) / roomScaleRef;
    vec3 toLight3D = vec3(dXZ.x, 0.14 - heightNorm * 0.10, dXZ.y);
    float d2 = dot(toLight3D.xz, toLight3D.xz);
    float atten = exp(-d2 * 18.0);
    float nDotProp = (uNormalMode == 2) ? 0.82 : (0.35 + 0.65 * max(0.0, dot(nrm, normalize(toLight3D))));
    float zoneKeep = (zoneId == 3) ? 1.0 : (zoneId == 2 ? 0.55 : 0.18);
    vec3 lanternCol = srgbToLinear(vec3(1.0, 0.80, 0.48));
    lin += (lin * 0.75 + vec3(0.08)) * lanternCol * atten * nDotProp * uPropLanternIntensity * zoneKeep * 0.95;
  }

  // Dynamic Ground Contact AO under all rendered Chibis & unbaked 2D+NH props
  if (uChibiShadowStrength > 0.01 && nrm.y > 0.52 && (zoneId == 3 || zoneId == 2)) {
    float ao = 1.0;
    for (int i = 0; i < 32; i++) {
      if (i >= uShadowCount) break;
      vec4 sd = uShadowData[i];
      vec2 sXZ = isoScreenToWorldXZ(vUv - sd.xy, uAspectRatio) / max(sd.z, 0.008);
      float d2s = dot(sXZ, sXZ);
      ao *= 1.0 - sd.w * uChibiShadowStrength * exp(-d2s * 1.45);
    }
    lin *= ao;
  }

  vec3 mistLin = srgbToLinear(uMistColor);
  if (zoneId == 1) {
    float extL = luma709(lin);
    lin = mix(lin, vec3(extL), uExtDesat * (0.45 + 0.55 * extFactor));
    lin = mix(lin, mistLin, clamp(uExtMistMix * (0.35 + 0.65 * extFactor), 0.0, 0.90));
  } else if (zoneId == 0) {
    vec3 voidTarget = srgbToLinear(uVoidBlendColor);
    float edgeSoft = smoothstep(0.75, 1.75, activeEllip);
    lin = mix(lin, voidTarget, clamp(uVoidMistBlend * (0.45 + 0.55 * edgeSoft), 0.0, 0.96));
  }

  lin = max(lin, vec3(uShadowToe * 0.45));
  lin *= uBrightness;
  float ct = uColorTemp * 0.16;
  lin *= vec3(1.0 + ct, 1.0 + ct * 0.12, 1.0 - ct);
  lin = max(lin, vec3(0.0));

  vec3 perc = linearToSrgb(lin);
  perc = pow(max(perc, vec3(0.0001)), vec3(1.0 / max(uGamma, 0.4)));
  vec3 centered = perc - vec3(0.48);
  vec3 sCurved = clamp(vec3(0.48) + centered * uContrast - centered * centered * centered * (uContrast - 1.0) * 0.35, 0.0, 1.0);
  float pLum = luma709(sCurved);
  vec3 graded = mix(vec3(pLum), sCurved, uSaturation);

  if (uShadowSplitTint > 0.001) {
    float shMask = smoothstep(0.55, 0.08, pLum);
    float hiMask = smoothstep(0.45, 0.92, pLum);
    vec3 seaSlate = vec3(0.27, 0.41, 0.45);
    vec3 warmSand = vec3(0.84, 0.72, 0.56);
    graded = mix(graded, graded * 0.78 + seaSlate * 0.24, shMask * uShadowSplitTint * 0.42);
    graded = mix(graded, graded * 0.92 + warmSand * 0.10, hiMask * uShadowSplitTint * 0.24);
  }

  if (uHighlightOcc > 0.5 && frontOccMask > 0.5) {
    graded = mix(graded, vec3(0.72, 0.56, 0.40), 0.48);
  }

  outColor = vec4(clamp(graded, 0.0, 1.0), uRoomFadeAlpha);
}
`;

const PROP_FRAG_SRC = `#version 300 es
precision highp float;

in vec2 vSpriteUv;
in vec2 vStageUv;
out vec4 outColor;

uniform sampler2D uColorTex;
uniform sampler2D uNhTex;
uniform sampler2D uDepthTex;
uniform int uLayerMode;
uniform float uBldgScale;
uniform float uEntityDepthNorm;
uniform float uShowOcc;
uniform float uOccOpacity;
uniform int uNormalMode;
uniform int uRawBypass;
uniform int uIsEmissiveProp;
uniform float uIsActiveRoom;
uniform float uPropHighlight;

uniform vec2 uActiveCenterUv;
uniform vec2 uActiveRadiusUv;
uniform vec2 uSelectedAdjCenterUv;
uniform float uSelectedAdjActive;
uniform float uAdjRoomDim;
uniform float uDoorwaySpill;
uniform float uInteriorLamp;

uniform vec2 uPropUv;
uniform vec2 uLanternUv;
uniform float uAspectRatio;
uniform float uLanternEnabled;
uniform float uPropLanternIntensity;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uAmbientColor;
uniform float uNormalStrength;
uniform float uNightFactor;

uniform float uContrast;
uniform float uGamma;
uniform float uBrightness;
uniform float uSaturation;
uniform float uColorTemp;
uniform float uShadowSplitTint;
uniform float uShadowToe;
uniform float uIsSelected;
uniform float uOutlineWidthMult;

float luma709(vec3 c) {
  return dot(c, vec3(0.2126, 0.7152, 0.0722));
}

void main() {
  vec4 colPremul = texture(uColorTex, vSpriteUv);
  float selMaxNbA = 0.0;
  if (uIsSelected > 0.5 && uOutlineWidthMult > 0.01) {
    vec2 stepUv = fwidth(vSpriteUv) * uOutlineWidthMult;
    const vec2 dirs[8] = vec2[8](
      vec2(1.0, 0.0), vec2(-1.0, 0.0), vec2(0.0, 1.0), vec2(0.0, -1.0),
      vec2(0.7071, 0.7071), vec2(-0.7071, 0.7071), vec2(0.7071, -0.7071), vec2(-0.7071, -0.7071)
    );
    for (int k = 0; k < 8; k++) {
      vec2 suv = clamp(vSpriteUv + dirs[k] * stepUv, vec2(0.001), vec2(0.999));
      selMaxNbA = max(selMaxNbA, texture(uColorTex, suv).a);
    }
  }

  if (colPremul.a < 0.04) {
    if (uIsSelected < 0.5 || uOutlineWidthMult <= 0.01) discard;
    float ringA = smoothstep(0.18, 0.55, selMaxNbA);
    if (ringA < 0.02) discard;
    float visOcc = 1.0;
    if (uLayerMode == 1) {
      vec2 bldgUv = (vStageUv - 0.5) * uBldgScale + 0.5;
      if (bldgUv.x >= 0.0 && bldgUv.x <= 1.0 && bldgUv.y >= 0.0 && bldgUv.y <= 1.0) {
        ivec2 depSz = textureSize(uDepthTex, 0);
        ivec2 depPx = clamp(ivec2(floor(bldgUv * vec2(depSz))), ivec2(0), depSz - ivec2(1));
        vec3 dep = texelFetch(uDepthTex, depPx, 0).rgb;
        float depthBias = uIsActiveRoom > 0.5 ? (dep.g > 0.75 ? 0.034 : 0.016) : 0.020;
        if (uShowOcc > 0.5 && dep.g > 0.25 && dep.r < (uEntityDepthNorm - depthBias)) {
          if (dep.g > 0.75) discard;
          visOcc *= (1.0 - uOccOpacity);
          if (visOcc < 0.015) discard;
        }
      }
    }
    float outA = ringA * visOcc;
    outColor = vec4(vec3(0.995, 0.998, 1.0) * outA, outA);
    return;
  }
  vec3 colSrgb = colPremul.rgb / colPremul.a;

  // Per-pixel 1:1 wall occlusion test against 2560x2048 wall depth map
  float visAlpha = colPremul.a;
  if (uLayerMode == 1) {
    vec2 bldgUv = (vStageUv - 0.5) * uBldgScale + 0.5;
    if (bldgUv.x >= 0.0 && bldgUv.x <= 1.0 && bldgUv.y >= 0.0 && bldgUv.y <= 1.0) {
      ivec2 depSz = textureSize(uDepthTex, 0);
      ivec2 depPx = clamp(ivec2(floor(bldgUv * vec2(depSz))), ivec2(0), depSz - ivec2(1));
      vec3 dep = texelFetch(uDepthTex, depPx, 0).rgb;
      float depthBias = uIsActiveRoom > 0.5 ? (dep.g > 0.75 ? 0.034 : 0.016) : 0.020;
      if (uShowOcc > 0.5 && dep.g > 0.25 && dep.r < (uEntityDepthNorm - depthBias)) {
        if (dep.g > 0.75) {
          discard;
        }
        visAlpha *= (1.0 - uOccOpacity);
        if (visAlpha < 0.015) discard;
      }
    }
  }

  if (uRawBypass == 1) {
    outColor = vec4(colSrgb * visAlpha, visAlpha);
    return;
  }

  vec4 nh = texture(uNhTex, vSpriteUv);
  float isEmit = nh.a > 0.90 ? 1.0 : 0.0;
  vec3 rawN = nh.rgb * 2.0 - 1.0;
  float rLen = length(rawN);
  vec3 nrm = rLen > 0.05 ? rawN / rLen : vec3(0.0, 1.0, 0.0);

  if (uNormalMode == 3) {
    vec3 dbg = nrm * 0.5 + 0.5;
    outColor = vec4(dbg * visAlpha, visAlpha);
    return;
  }
  if (uNormalMode == 4) {
    vec3 zCol = uIsActiveRoom > 0.5 ? vec3(0.89, 0.66, 0.34) : vec3(0.27, 0.41, 0.45);
    outColor = vec4(mix(colSrgb, zCol, 0.52) * visAlpha, visAlpha);
    return;
  }

  vec3 lin = pow(max(colSrgb, vec3(0.0)), vec3(2.2));
  vec3 warmLampCol = pow(vec3(1.0, 0.86, 0.65), vec3(2.2));
  float roomScaleRef = max(uActiveRadiusUv.x / 0.16, 0.72);
  float roomDist = length((vStageUv - uActiveCenterUv) / max(uActiveRadiusUv * 1.25, vec2(0.08)));
  float act = clamp(uIsActiveRoom, 0.0, 1.0);

  if (isEmit > 0.5 && uIsEmissiveProp == 1) {
    float glowBoost = mix(1.02, 1.38, uNightFactor) * (0.7 + 0.3 * clamp(uPropLanternIntensity, 0.0, 2.0));
    lin *= vec3(1.06, 0.96, 0.80) * glowBoost;
  } else {
    float ndotl = (uNormalMode == 2) ? 0.72 : max(0.0, dot(nrm, normalize(uSunDir)));
    float shadeScale = mix(1.0, 0.52 + 0.76 * ndotl, clamp(uNormalStrength, 0.0, 2.0) * 0.65);
    vec3 lightTint = mix(uAmbientColor * 1.45, uSunColor, ndotl);
    lin = mix(lin, lin * lightTint * shadeScale, clamp(uNormalStrength * 0.85, 0.25, 1.0));

    if (act > 0.005) {
      float interiorFalloff = exp(-roomDist * roomDist * 1.35);
      float nightBoost = mix(0.45, 1.45, uNightFactor);
      float upBounce = 0.55 + 0.45 * max(0.0, nrm.y);
      lin += lin * warmLampCol * interiorFalloff * uInteriorLamp * nightBoost * 0.42 * upBounce * act;
    }

    if (uLanternEnabled > 0.5 && uPropLanternIntensity > 0.01) {
      vec2 dUv = uLanternUv - uPropUv;
      float du = dUv.x * uAspectRatio;
      float dv = dUv.y;
      vec2 dXZ = vec2(0.70710678 * du + 1.22474487 * dv, -0.70710678 * du + 1.22474487 * dv) / roomScaleRef;
      vec3 toLight3D = vec3(dXZ.x, 0.08, dXZ.y);
      float d2 = dot(toLight3D.xz, toLight3D.xz);
      float atten = exp(-d2 * 18.0);
      float nDotL = (uNormalMode == 2) ? 0.8 : max(0.08, dot(nrm, normalize(toLight3D)));
      float zoneKeep = mix(0.55, 1.0, act);
      lin += (lin * 0.7 + vec3(0.06)) * vec3(1.0, 0.78, 0.44) * atten * nDotL * uPropLanternIntensity * zoneKeep * 1.05;
    }
  }

  // Adjacent Inactive Room Sea-Slate Dimming + Doorway Warm Spill (continuous transition blend)
  if (act < 0.995) {
    float inact = 1.0 - act;
    float spill = exp(-roomDist * roomDist * 2.2) * uDoorwaySpill * inact;
    vec3 coolDimTint = pow(vec3(0.24, 0.33, 0.39), vec3(2.2));
    float adjSelBoost = 0.0;
    if (uSelectedAdjActive > 0.005) {
      float selD = length((vStageUv - uSelectedAdjCenterUv) / vec2(0.15, 0.13));
      adjSelBoost = exp(-selD * selD * 1.8) * 0.58 * clamp(uSelectedAdjActive, 0.0, 1.0) * inact;
    }
    float dimWeight = clamp(uAdjRoomDim * (1.0 - spill * 0.7) * (1.0 - adjSelBoost * 0.65), 0.0, 0.88) * inact;
    lin = mix(lin, lin * 0.42 + coolDimTint * 0.06, dimWeight);
    lin += lin * warmLampCol * spill * 0.55;
    if (adjSelBoost > 0.01) {
      lin += lin * vec3(0.75, 0.92, 0.96) * adjSelBoost * 0.40;
    }
  }

  lin = max(lin, vec3(uShadowToe * 0.45));
  lin *= 1.0 + uPropHighlight * 0.18;
  float ct = uColorTemp * 0.16;
  lin *= uBrightness * vec3(1.0 + ct, 1.0 + ct * 0.12, 1.0 - ct);
  vec3 perc = pow(max(lin, vec3(0.0001)), vec3(1.0 / 2.2));
  perc = pow(max(perc, vec3(0.0001)), vec3(1.0 / max(uGamma, 0.4)));
  vec3 centered = perc - vec3(0.48);
  vec3 sCurved = clamp(vec3(0.48) + centered * uContrast - centered * centered * centered * (uContrast - 1.0) * 0.35, 0.0, 1.0);
  float pLum = luma709(sCurved);
  vec3 graded = mix(vec3(pLum), sCurved, uSaturation);

  if (uShadowSplitTint > 0.001) {
    float shMask = smoothstep(0.55, 0.08, pLum);
    float hiMask = smoothstep(0.45, 0.92, pLum);
    graded = mix(graded, graded * 0.78 + vec3(0.27, 0.41, 0.45) * 0.24, shMask * uShadowSplitTint * 0.42);
    graded = mix(graded, graded * 0.92 + vec3(0.84, 0.72, 0.56) * 0.10, hiMask * uShadowSplitTint * 0.24);
  }

  vec3 propOut = clamp(graded, 0.0, 1.0);
  if (uIsSelected > 0.5 && uOutlineWidthMult > 0.01 && colPremul.a < 0.78) {
    float seam = (1.0 - smoothstep(0.12, 0.78, colPremul.a)) * smoothstep(0.25, 0.60, selMaxNbA);
    propOut = mix(propOut, vec3(0.995, 0.998, 1.0), seam * 0.9);
  }
  outColor = vec4(propOut * visAlpha, visAlpha);
}
`;

const CHIBI_FRAG_SRC = `#version 300 es
precision highp float;

in vec2 vSpriteUv;
in vec2 vStageUv;
out vec4 outColor;

uniform sampler2D uColorTex;
uniform sampler2D uDepthTex;
uniform int uLayerMode;
uniform float uBldgScale;
uniform float uEntityDepthNorm;
uniform float uShowOcc;
uniform float uOccOpacity;
uniform int uNormalMode;
uniform int uRawBypass;

uniform vec2 uActorUv;
uniform vec2 uLanternUv;
uniform vec2 uActiveRadiusUv;
uniform float uAspectRatio;
uniform float uLanternEnabled;
uniform float uPropLanternIntensity;
uniform float uInteriorLamp;

uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uAmbientColor;
uniform float uNightFactor;

uniform float uContrast;
uniform float uGamma;
uniform float uBrightness;
uniform float uSaturation;
uniform float uColorTemp;
uniform float uShadowSplitTint;

uniform float uChibiAmbientBlend;
uniform float uChibiBlackLift;
uniform float uChibiLightWrap;
uniform float uIsSelected;
uniform float uOutlineWidthMult;

float luma709(vec3 c) {
  return dot(c, vec3(0.2126, 0.7152, 0.0722));
}

void main() {
  vec4 colPremul = texture(uColorTex, vSpriteUv);
  float selMaxNbA = 0.0;
  if (uIsSelected > 0.5 && uOutlineWidthMult > 0.01) {
    vec2 stepUv = fwidth(vSpriteUv) * uOutlineWidthMult;
    const vec2 dirs[8] = vec2[8](
      vec2(1.0, 0.0), vec2(-1.0, 0.0), vec2(0.0, 1.0), vec2(0.0, -1.0),
      vec2(0.7071, 0.7071), vec2(-0.7071, 0.7071), vec2(0.7071, -0.7071), vec2(-0.7071, -0.7071)
    );
    for (int k = 0; k < 8; k++) {
      vec2 suv = clamp(vSpriteUv + dirs[k] * stepUv, vec2(0.001), vec2(0.999));
      selMaxNbA = max(selMaxNbA, texture(uColorTex, suv).a);
    }
  }

  if (colPremul.a < 0.04) {
    if (uIsSelected < 0.5 || uOutlineWidthMult <= 0.01) discard;
    float ringA = smoothstep(0.18, 0.55, selMaxNbA);
    if (ringA < 0.02) discard;
    float visOcc = 1.0;
    if (uLayerMode == 1) {
      vec2 bldgUv = (vStageUv - 0.5) * uBldgScale + 0.5;
      if (bldgUv.x >= 0.0 && bldgUv.x <= 1.0 && bldgUv.y >= 0.0 && bldgUv.y <= 1.0) {
        ivec2 depSz = textureSize(uDepthTex, 0);
        ivec2 depPx = clamp(ivec2(floor(bldgUv * vec2(depSz))), ivec2(0), depSz - ivec2(1));
        vec3 dep = texelFetch(uDepthTex, depPx, 0).rgb;
        if (uShowOcc > 0.5 && dep.g > 0.25 && dep.r < (uEntityDepthNorm - 0.012)) {
          if (dep.g > 0.75) {
            visOcc *= (1.0 - max(0.88, uOccOpacity));
          } else {
            visOcc *= (1.0 - uOccOpacity);
          }
          if (visOcc < 0.015) discard;
        }
      }
    }
    float outA = ringA * visOcc;
    outColor = vec4(vec3(0.995, 0.998, 1.0) * outA, outA);
    return;
  }
  vec3 colSrgb = colPremul.rgb / colPremul.a;

  // Per-pixel wall depth occlusion behind cutaway dwarf walls / partition walls
  float visAlpha = colPremul.a;
  if (uLayerMode == 1) {
    vec2 bldgUv = (vStageUv - 0.5) * uBldgScale + 0.5;
    if (bldgUv.x >= 0.0 && bldgUv.x <= 1.0 && bldgUv.y >= 0.0 && bldgUv.y <= 1.0) {
      ivec2 depSz = textureSize(uDepthTex, 0);
      ivec2 depPx = clamp(ivec2(floor(bldgUv * vec2(depSz))), ivec2(0), depSz - ivec2(1));
      vec3 dep = texelFetch(uDepthTex, depPx, 0).rgb;
      if (uShowOcc > 0.5 && dep.g > 0.25 && dep.r < (uEntityDepthNorm - 0.012)) {
        if (dep.g > 0.75) {
          visAlpha *= (1.0 - max(0.88, uOccOpacity));
        } else {
          visAlpha *= (1.0 - uOccOpacity);
        }
        if (visAlpha < 0.015) discard;
      }
    }
  }

  if (uRawBypass == 1) {
    outColor = vec4(colSrgb * visAlpha, visAlpha);
    return;
  }

  // Survey F1=(a): Procedural smooth 2.5D normal wrap preserving clean Chibi facial features
  float bodyX = clamp((vSpriteUv.x - 0.5) / 0.24, -1.0, 1.0);
  float bodyY = clamp((0.68 - vSpriteUv.y) / 0.34, -0.45, 0.72);
  vec3 procNrm = normalize(vec3(-0.7071 * bodyX * 0.62, 0.68 + 0.24 * bodyY, 0.7071 * bodyX * 0.62));
  float torsoWeight = smoothstep(0.28, 0.48, vSpriteUv.y);

  if (uNormalMode == 3) {
    vec3 dbg = mix(vec3(0.0, 1.0, 0.0), procNrm, torsoWeight) * 0.5 + 0.5;
    outColor = vec4(dbg * visAlpha, visAlpha);
    return;
  }

  vec3 rawLin = pow(max(colSrgb, vec3(0.0)), vec3(2.2));
  vec3 lin = rawLin;
  float rawLum = luma709(rawLin);

  float darkMask = smoothstep(0.24, 0.0, rawLum);
  vec3 shadowFloor = mix(vec3(0.055, 0.082, 0.095), uAmbientColor * 0.22, 0.55);
  lin = mix(lin, max(lin, shadowFloor), darkMask * uChibiBlackLift * 0.85);

  float ndotl = dot(procNrm, normalize(uSunDir));
  float nrmWrap = mix(0.96, clamp(0.76 + 0.28 * ndotl, 0.65, 1.15), torsoWeight);
  vec3 envTint = mix(uAmbientColor * 1.48, uSunColor, 0.5 + 0.42 * ndotl * torsoWeight);
  float nightDim = mix(1.0, 0.78 + 0.14 * uInteriorLamp, uNightFactor * uChibiAmbientBlend);
  lin = mix(lin, lin * mix(vec3(1.0), envTint, 0.44) * nrmWrap * nightDim, uChibiAmbientBlend);

  float footMask = smoothstep(0.54, 0.94, vSpriteUv.y);
  vec3 warmBounce = pow(vec3(0.95, 0.78, 0.56), vec3(2.2));
  lin += lin * warmBounce * footMask * uInteriorLamp * uChibiLightWrap * 0.26;

  float roomScaleRef = max(uActiveRadiusUv.x / 0.16, 0.72);
  vec2 dLantern = (uLanternUv - uActorUv);
  vec2 toLantern = vec2(dLantern.x * uAspectRatio, dLantern.y) / roomScaleRef;
  float lDist2 = dot(toLantern, toLantern);
  float lAtten = exp(-lDist2 * 18.0) * uLanternEnabled * uPropLanternIntensity;
  vec2 lDir2D = length(toLantern) > 0.001 ? normalize(toLantern) : vec2(0.0, -1.0);
  float lSide = 0.55 + 0.45 * clamp(bodyX * sign(lDir2D.x + 0.001), -1.0, 1.0);
  lin += (lin * 0.65 + vec3(0.04)) * vec3(1.0, 0.78, 0.46) * lAtten * lSide * uChibiAmbientBlend * 0.52;

  if (uChibiLightWrap > 0.01) {
    float sunScreenX = clamp(uSunDir.x * 0.85 - uSunDir.z * 0.52, -1.0, 1.0);
    vec2 sunDir2D = normalize(vec2(sunScreenX + 0.001, -0.65));
    float aSun = texture(uColorTex, clamp(vSpriteUv - sunDir2D * 0.008, 0.0, 1.0)).a;
    float rimSun = clamp(colPremul.a - aSun, 0.0, 1.0);
    lin += pow(uSunColor, vec3(2.2)) * rimSun * uChibiLightWrap * 0.42 * (1.0 - uNightFactor * 0.55);

    if (lAtten > 0.01) {
      float aLantern = texture(uColorTex, clamp(vSpriteUv - lDir2D * 0.010, 0.0, 1.0)).a;
      float rimLantern = clamp(colPremul.a - aLantern, 0.0, 1.0);
      lin += vec3(1.0, 0.74, 0.36) * rimLantern * lAtten * uChibiLightWrap * 0.90;
    }
  }

  float ct = uColorTemp * 0.15;
  vec3 gradedLin = lin * uBrightness * vec3(1.0 + ct, 1.0 + ct * 0.12, 1.0 - ct);
  vec3 perc = pow(max(gradedLin, vec3(0.0001)), vec3(1.0 / 2.2));
  perc = pow(max(perc, vec3(0.0001)), vec3(1.0 / max(uGamma, 0.4)));
  vec3 centered = perc - vec3(0.48);
  vec3 sCurved = clamp(vec3(0.48) + centered * uContrast - centered * centered * centered * (uContrast - 1.0) * 0.35, 0.0, 1.0);
  float pLum = luma709(sCurved);
  vec3 graded = mix(vec3(pLum), sCurved, uSaturation);

  if (uShadowSplitTint > 0.001) {
    float shMask = smoothstep(0.55, 0.08, pLum);
    graded = mix(graded, graded * 0.80 + vec3(0.27, 0.41, 0.45) * 0.22, shMask * uShadowSplitTint * 0.38);
  }

  vec3 outSrgb = clamp(mix(colSrgb, graded, uChibiAmbientBlend), 0.0, 1.0);
  if (uIsSelected > 0.5 && uOutlineWidthMult > 0.01 && colPremul.a < 0.78) {
    float seam = (1.0 - smoothstep(0.12, 0.78, colPremul.a)) * smoothstep(0.25, 0.60, selMaxNbA);
    outSrgb = mix(outSrgb, vec3(0.995, 0.998, 1.0), seam * 0.9);
  }
  outColor = vec4(outSrgb * visAlpha, visAlpha);
}
`;

const OVERLAY_OCC_FRAG_SRC = `#version 300 es
precision highp float;
in vec2 vSpriteUv;
out vec4 outColor;
uniform sampler2D uOccTex;
uniform float uOccOpacity;
uniform float uHighlightOcc;
void main() {
  vec4 colPremul = texture(uOccTex, vSpriteUv);
  if (colPremul.a < 0.015) discard;
  vec3 rgb = colPremul.rgb / colPremul.a;
  if (uHighlightOcc > 0.5) {
    rgb = mix(rgb, vec3(0.72, 0.56, 0.40), 0.45);
  }
  float a = colPremul.a * uOccOpacity;
  outColor = vec4(rgb * a, a);
}
`;

function compileShader(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader | null {
  const sh = gl.createShader(type);
  if (!sh) return null;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    gl.deleteShader(sh);
    return null;
  }
  return sh;
}

function createGlProgram(gl: WebGL2RenderingContext, vsSrc: string, fsSrc: string): WebGLProgram | null {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
  if (!vs || !fs) return null;
  const prog = gl.createProgram();
  if (!prog) return null;
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.bindAttribLocation(prog, 0, 'aPos');
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    gl.deleteProgram(prog);
    return null;
  }
  return prog;
}

const imgPromiseCache = new Map<string, Promise<HTMLImageElement>>();

function loadImg(url: string): Promise<HTMLImageElement> {
  const cached = imgPromiseCache.get(url);
  if (cached) return cached;
  const job = new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => {
      imgPromiseCache.delete(url);
      reject(new Error(`Failed to load ${url}`));
    };
    img.src = url;
  });
  imgPromiseCache.set(url, job);
  return job;
}

async function loadRawDataBitmap(url: string): Promise<ImageBitmap | HTMLImageElement> {
  try {
    const resp = await fetch(url);
    const blob = await resp.blob();
    if (typeof createImageBitmap === 'function') {
      return await createImageBitmap(blob, {
        premultiplyAlpha: 'none',
        colorSpaceConversion: 'none',
      });
    }
  } catch {
    // Fall back to HTMLImageElement if createImageBitmap options are unsupported
  }
  return loadImg(url);
}

function sourceWidth(src: ImageBitmap | HTMLImageElement): number {
  return src instanceof HTMLImageElement ? src.naturalWidth : src.width;
}

function sourceHeight(src: ImageBitmap | HTMLImageElement): number {
  return src instanceof HTMLImageElement ? src.naturalHeight : src.height;
}

function normalModeToInt(mode: NormalShadingMode): number {
  switch (mode) {
    case 'baked_normal':
      return 0;
    case 'screen_relief_2d':
      return 1;
    case 'flat_off':
      return 2;
    case 'debug_normals':
      return 3;
    case 'debug_zones':
      return 4;
  }
}

interface TexEntry {
  tex: WebGLTexture;
  w: number;
  h: number;
}

type TexCacheSlot =
  | { status: 'loading' }
  | { status: 'ready'; entry: TexEntry }
  | { status: 'error' };

interface SmoothLightingState {
  sunDir: [number, number, number];
  sunColor: [number, number, number];
  ambientColor: [number, number, number];
  mistColor: [number, number, number];
  voidBlendColor: [number, number, number];
  shaftColor: [number, number, number];
  nightFactor: number;
  wetFloorFactor: number;
}

interface RoomShaderSnap {
  colorUrl: string;
  layerMode: 'dual_baked' | 'single_cal';
  buildingScaleRatio: number;
  extW: number;
  extH: number;
  bldgW: number;
  bldgH: number;
  nhzFormat: number;
  activeCenterUv: [number, number];
  activeRadiusUv: [number, number];
  lanternUv: [number, number];
  activePropIds: Set<string>;
}

function dampVec3(
  cur: [number, number, number],
  tgt: readonly [number, number, number],
  k: number,
  normalize = false
): number {
  let maxDiff = 0;
  for (let i = 0; i < 3; i += 1) {
    const d = Math.abs(tgt[i] - cur[i]);
    if (d > maxDiff) maxDiff = d;
    cur[i] += (tgt[i] - cur[i]) * k;
  }
  if (normalize) {
    const len = Math.hypot(cur[0], cur[1], cur[2]) || 1;
    cur[0] /= len;
    cur[1] /= len;
    cur[2] /= len;
  }
  return maxDiff;
}

function computeAdaptiveCanvasDims(
  asp: number,
  maxTexSize: number
): [number, number] {
  const isMobile = typeof window !== 'undefined' && window.innerWidth < 768;
  const baseW = isMobile ? 1024 : 1440;
  const rawH = Math.max(640, Math.round(baseW / Math.max(0.5, asp)));
  const maxDim = Math.max(baseW, rawH);
  const clampS = maxDim <= maxTexSize ? 1 : maxTexSize / maxDim;
  return [Math.max(1, Math.round(baseW * clampS)), Math.max(1, Math.round(rawH * clampS))];
}

function cloneLighting(
  sky: SkyIcon,
  weather: WeatherKind,
  wetFactor: number
): SmoothLightingState {
  const s = resolveSkyWeatherLighting(sky, weather);
  return {
    sunDir: [s.sunDir[0], s.sunDir[1], s.sunDir[2]],
    sunColor: [s.sunColor[0], s.sunColor[1], s.sunColor[2]],
    ambientColor: [s.ambientColor[0], s.ambientColor[1], s.ambientColor[2]],
    mistColor: [s.mistColor[0], s.mistColor[1], s.mistColor[2]],
    voidBlendColor: [s.voidBlendColor[0], s.voidBlendColor[1], s.voidBlendColor[2]],
    shaftColor: [s.shaftColor[0], s.shaftColor[1], s.shaftColor[2]],
    nightFactor: s.nightFactor,
    wetFloorFactor: wetFactor,
  };
}

export function WebglIsoSceneCanvas({
  layerMode,
  exteriorUrl,
  colorUrl,
  nhzUrl,
  depthUrl,
  rawOccUrl,
  aspectRatio,
  orthoHeightUnits,
  buildingScaleRatio,
  floorY,
  params,
  normalMode,
  sky,
  weather,
  holdBeforeAfter,
  activeCenterUv,
  activeRadiusUv,
  selectedAdjCenterUv,
  lanternUv,
  lanternEnabled,
  showProps,
  showExterior = true,
  showChibis,
  showOcc,
  highlightOcc,
  placedProps,
  propSpritesByKey,
  chibiActors,
  highlightedPropUv = null,
  propPopPulse = null,
  selectedPropInstanceId = null,
  selectedActorId = null,
  outlineWidthMult = 2.0,
  liveChibiStateRef,
  redrawRef,
  onContextLostChange,
}: SceneCanvasProps): ReactElement {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [fallbackError, setFallbackError] = useState<string | null>(null);
  const [texReady, setTexReady] = useState<boolean>(false);
  const hasLoadedOnceRef = useRef<boolean>(false);

  const glStateRef = useRef<{
    gl: WebGL2RenderingContext;
    sceneProg: WebGLProgram;
    propProg: WebGLProgram;
    chibiProg: WebGLProgram;
    occProg: WebGLProgram;
    vao: WebGLVertexArrayObject;
    vbo: WebGLBuffer;
    extColorTex: WebGLTexture;
    bldgColorTex: WebGLTexture;
    nhzTex: WebGLTexture;
    depthTex: WebGLTexture;
    prevExtColorTex: WebGLTexture;
    prevBldgColorTex: WebGLTexture;
    prevNhzTex: WebGLTexture;
    prevDepthTex: WebGLTexture;
    occOverlayTex: WebGLTexture;
    texCache: Map<string, TexCacheSlot>;
    maxTexSize: number;
    extW: number;
    extH: number;
    bldgW: number;
    bldgH: number;
    nhzFormat: number;
    hasDepthTex: boolean;
    hasOccOverlayTex: boolean;
    loadedRoom: RoomShaderSnap | null;
    prevRoomSnap: RoomShaderSnap | null;
    hasPrevRoomTex: boolean;
    roomBlend: number;
    curLighting: SmoothLightingState;
    curSelAdj: { active: number; u: number; v: number };
    lastStepMs: number;
    transitionRafId: number;
    popTarget: { uv: [number, number]; startMs: number; nonce: number } | null;
    draw: () => void;
    ensureTransitionLoop: () => void;
    ensureSpriteTex: (url: string, mode: 'color_premul' | 'raw_nh') => TexEntry | null;
  } | null>(null);

  const latestPropsRef = useRef({
    colorUrl,
    layerMode,
    aspectRatio,
    orthoHeightUnits,
    buildingScaleRatio,
    floorY,
    params,
    normalMode,
    sky,
    weather,
    holdBeforeAfter,
    activeCenterUv,
    activeRadiusUv,
    selectedAdjCenterUv,
    lanternUv,
    lanternEnabled,
    showProps,
    showExterior,
    showChibis,
    showOcc,
    highlightOcc,
    placedProps,
    propSpritesByKey,
    chibiActors,
    highlightedPropUv,
    propPopPulse,
    selectedPropInstanceId,
    selectedActorId,
    outlineWidthMult,
    liveChibiStateRef,
  });
  latestPropsRef.current = {
    colorUrl,
    layerMode,
    aspectRatio,
    orthoHeightUnits,
    buildingScaleRatio,
    floorY,
    params,
    normalMode,
    sky,
    weather,
    holdBeforeAfter,
    activeCenterUv,
    activeRadiusUv,
    selectedAdjCenterUv,
    lanternUv,
    lanternEnabled,
    showProps,
    showExterior,
    showChibis,
    showOcc,
    highlightOcc,
    placedProps,
    propSpritesByKey,
    chibiActors,
    highlightedPropUv,
    propPopPulse,
    selectedPropInstanceId,
    selectedActorId,
    outlineWidthMult,
    liveChibiStateRef,
  };

  useEffect(() => {
    const st = glStateRef.current;
    if (st && propPopPulse) {
      st.popTarget = {
        uv: [propPopPulse.uv[0], propPopPulse.uv[1]],
        startMs: performance.now(),
        nonce: propPopPulse.nonce,
      };
      st.ensureTransitionLoop();
    }
  }, [propPopPulse]);

  useEffect(() => {
    if (!redrawRef) return;
    redrawRef.current = () => {
      glStateRef.current?.draw();
    };
    return () => {
      redrawRef.current = null;
    };
  }, [redrawRef]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      premultipliedAlpha: false,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    if (!gl) {
      setFallbackError('WebGL2 不可用，已降級顯示靜態圖');
      return;
    }

    const sceneProg = createGlProgram(gl, VERT_SRC, SCENE_FRAG_SRC);
    const propProg = createGlProgram(gl, ENTITY_VERT_SRC, PROP_FRAG_SRC);
    const chibiProg = createGlProgram(gl, ENTITY_VERT_SRC, CHIBI_FRAG_SRC);
    const occProg = createGlProgram(gl, ENTITY_VERT_SRC, OVERLAY_OCC_FRAG_SRC);
    const vao = gl.createVertexArray();
    const vbo = gl.createBuffer();
    if (!sceneProg || !propProg || !chibiProg || !occProg || !vao || !vbo) {
      setFallbackError('WebGL2 Shader 編譯失敗');
      return;
    }

    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    const makeDummyTex = (filterMode: 'mip' | 'linear' | 'nearest', fill: Uint8Array): WebGLTexture => {
      const t = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(
        gl.TEXTURE_2D,
        gl.TEXTURE_MIN_FILTER,
        filterMode === 'mip' ? gl.LINEAR_MIPMAP_LINEAR : filterMode === 'linear' ? gl.LINEAR : gl.NEAREST
      );
      gl.texParameteri(
        gl.TEXTURE_2D,
        gl.TEXTURE_MAG_FILTER,
        filterMode === 'nearest' ? gl.NEAREST : gl.LINEAR
      );
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, fill);
      return t;
    };

    const extColorTex = makeDummyTex('mip', new Uint8Array([228, 234, 236, 255]));
    const bldgColorTex = makeDummyTex('mip', new Uint8Array([0, 0, 0, 0]));
    // 1:1 NHZ uses LINEAR smooth normal sampling + texelFetch for integer semantic tags
    const nhzTex = makeDummyTex('linear', new Uint8Array([128, 255, 128, 192]));
    const depthTex = makeDummyTex('nearest', new Uint8Array([255, 0, 64, 255]));
    const prevExtColorTex = makeDummyTex('mip', new Uint8Array([228, 234, 236, 255]));
    const prevBldgColorTex = makeDummyTex('mip', new Uint8Array([0, 0, 0, 0]));
    const prevNhzTex = makeDummyTex('linear', new Uint8Array([128, 255, 128, 192]));
    const prevDepthTex = makeDummyTex('nearest', new Uint8Array([255, 0, 64, 255]));
    const occOverlayTex = makeDummyTex('linear', new Uint8Array([0, 0, 0, 0]));
    const texCache = new Map<string, TexCacheSlot>();
    const liveChibiTexMap = new Map<
      string,
      { tex: WebGLTexture; w: number; h: number; lastVersion: number }
    >();
    const maxTexSize = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE) || 4096);
    const locCache = new WeakMap<WebGLProgram, Map<string, WebGLUniformLocation | null>>();
    const getLoc = (prog: WebGLProgram, name: string): WebGLUniformLocation | null => {
      let map = locCache.get(prog);
      if (!map) {
        map = new Map();
        locCache.set(prog, map);
      }
      if (map.has(name)) return map.get(name)!;
      const loc = gl.getUniformLocation(prog, name);
      map.set(name, loc);
      return loc;
    };
    const shadowFlat = new Float32Array(32 * 4);

    const initP = latestPropsRef.current;
    const initWet = initP.weather === 'rain' ? (initP.params.weatherFxIntensity / 100) * 0.9 : 0.0;

    const syncDynamicCanvasTex = (
      id: string,
      srcCanvas: HTMLCanvasElement,
      frameVersion: number,
    ): TexEntry | null => {
      if (srcCanvas.width === 0 || srcCanvas.height === 0) return null;
      const existing = liveChibiTexMap.get(id);
      if (
        existing &&
        existing.w === srcCanvas.width &&
        existing.h === srcCanvas.height
      ) {
        if (existing.lastVersion !== frameVersion) {
          gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
          gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 1);
          gl.pixelStorei(
            gl.UNPACK_COLORSPACE_CONVERSION_WEBGL,
            gl.BROWSER_DEFAULT_WEBGL,
          );
          gl.bindTexture(gl.TEXTURE_2D, existing.tex);
          gl.texSubImage2D(
            gl.TEXTURE_2D,
            0,
            0,
            0,
            gl.RGBA,
            gl.UNSIGNED_BYTE,
            srcCanvas,
          );
          gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 0);
          existing.lastVersion = frameVersion;
        }
        return { tex: existing.tex, w: existing.w, h: existing.h };
      }

      if (existing) {
        gl.deleteTexture(existing.tex);
      }
      const tex = gl.createTexture();
      if (!tex) return null;
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 1);
      gl.pixelStorei(
        gl.UNPACK_COLORSPACE_CONVERSION_WEBGL,
        gl.BROWSER_DEFAULT_WEBGL,
      );
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA8,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        srcCanvas,
      );
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 0);
      liveChibiTexMap.set(id, {
        tex,
        w: srcCanvas.width,
        h: srcCanvas.height,
        lastVersion: frameVersion,
      });
      return { tex, w: srcCanvas.width, h: srcCanvas.height };
    };

    let rafScheduled = false;
    const scheduleRedraw = () => {
      if (rafScheduled) return;
      rafScheduled = true;
      window.requestAnimationFrame(() => {
        rafScheduled = false;
        glStateRef.current?.draw();
      });
    };

    const ensureSpriteTex = (url: string, mode: 'color_premul' | 'raw_nh'): TexEntry | null => {
      const key = `${mode}::${url}`;
      const existing = texCache.get(key);
      if (existing) {
        return existing.status === 'ready' ? existing.entry : null;
      }
      texCache.set(key, { status: 'loading' });

      const loader = mode === 'raw_nh' ? loadRawDataBitmap(url) : loadImg(url);
      loader
        .then((src) => {
          const stNow = glStateRef.current;
          if (!stNow || stNow.gl.isContextLost()) return;
          const tex = gl.createTexture();
          if (!tex) return;
          gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
          if (mode === 'color_premul') {
            gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 1);
            gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.BROWSER_DEFAULT_WEBGL);
          } else {
            gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 0);
            gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
          }
          gl.bindTexture(gl.TEXTURE_2D, tex);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
          gl.texParameteri(
            gl.TEXTURE_2D,
            gl.TEXTURE_MIN_FILTER,
            mode === 'color_premul' ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR
          );
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, src);
          if (mode === 'color_premul') {
            gl.generateMipmap(gl.TEXTURE_2D);
          }
          gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 0);
          gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.BROWSER_DEFAULT_WEBGL);
          const entry: TexEntry = { tex, w: sourceWidth(src), h: sourceHeight(src) };
          texCache.set(key, { status: 'ready', entry });
          if ('close' in src && typeof src.close === 'function') src.close();
          scheduleRedraw();
        })
        .catch(() => {
          texCache.set(key, { status: 'error' });
        });
      return null;
    };

    const draw = () => {
      const st = glStateRef.current;
      if (!st || st.gl.isContextLost()) return;
      const p = latestPropsRef.current;

      // Advance time/weather lighting damping, adjacent selection glow, and room crossfade blend
      const nowMs = performance.now();
      const elapsedMs = nowMs - st.lastStepMs;
      const dtDeadzone = 0.0001;
      const rawDt =
        elapsedMs > 120
          ? 0.016
          : elapsedMs <= 0
            ? dtDeadzone
            : Math.min(0.05, elapsedMs * 0.001);
      st.lastStepMs = nowMs;

      const skyTarget = resolveSkyWeatherLighting(p.sky, p.weather);
      const wetTarget = p.weather === 'rain' ? (p.params.weatherFxIntensity / 100) * 0.9 : 0.0;
      const kLight = rawDt > 0 ? 1 - Math.exp(-rawDt / 0.28) : 0;
      const kSel = rawDt > 0 ? 1 - Math.exp(-rawDt / 0.11) : 0;
      const curL = st.curLighting;

      let maxLightDiff = 0;
      maxLightDiff = Math.max(maxLightDiff, dampVec3(curL.sunDir, skyTarget.sunDir, kLight, true));
      maxLightDiff = Math.max(maxLightDiff, dampVec3(curL.sunColor, skyTarget.sunColor, kLight));
      maxLightDiff = Math.max(maxLightDiff, dampVec3(curL.ambientColor, skyTarget.ambientColor, kLight));
      maxLightDiff = Math.max(maxLightDiff, dampVec3(curL.mistColor, skyTarget.mistColor, kLight));
      maxLightDiff = Math.max(maxLightDiff, dampVec3(curL.voidBlendColor, skyTarget.voidBlendColor, kLight));
      maxLightDiff = Math.max(maxLightDiff, dampVec3(curL.shaftColor, skyTarget.shaftColor, kLight));
      const dNight = Math.abs(skyTarget.nightFactor - curL.nightFactor);
      const dWet = Math.abs(wetTarget - curL.wetFloorFactor);
      curL.nightFactor += (skyTarget.nightFactor - curL.nightFactor) * kLight;
      curL.wetFloorFactor += (wetTarget - curL.wetFloorFactor) * kLight;
      maxLightDiff = Math.max(maxLightDiff, dNight, dWet);

      const selTarget = p.selectedAdjCenterUv;
      const selActiveTarget = selTarget ? 1.0 : 0.0;
      const dSelA = Math.abs(selActiveTarget - st.curSelAdj.active);
      st.curSelAdj.active += (selActiveTarget - st.curSelAdj.active) * kSel;
      if (selTarget) {
        st.curSelAdj.u += (selTarget[0] - st.curSelAdj.u) * kSel;
        st.curSelAdj.v += (selTarget[1] - st.curSelAdj.v) * kSel;
      }

      if (st.hasPrevRoomTex && st.roomBlend < 1 && rawDt > 0) {
        st.roomBlend = Math.min(1, st.roomBlend + rawDt / 0.68);
        if (st.roomBlend >= 0.999) {
          st.roomBlend = 1;
          st.hasPrevRoomTex = false;
        }
      }
      const smoothRoomAlpha = st.roomBlend * st.roomBlend * (3 - 2 * st.roomBlend);

      const orthoH = p.orthoHeightUnits;
      const orthoW = orthoH * p.aspectRatio;
      const nMode = normalModeToInt(p.normalMode);
      const rawBypass = p.holdBeforeAfter ? 1 : 0;

      // Sync active snapshot to live props only when current textures match p.colorUrl (avoid 1-frame jump during async room load)
      if (st.loadedRoom && st.loadedRoom.colorUrl === p.colorUrl) {
        st.loadedRoom.layerMode = p.layerMode;
        st.loadedRoom.buildingScaleRatio = p.buildingScaleRatio;
        st.loadedRoom.activeCenterUv = [p.activeCenterUv[0], p.activeCenterUv[1]];
        st.loadedRoom.activeRadiusUv = [p.activeRadiusUv[0], p.activeRadiusUv[1]];
        st.loadedRoom.lanternUv = [p.lanternUv[0], p.lanternUv[1]];
      }
      const curSnap: RoomShaderSnap = st.loadedRoom ?? {
        colorUrl: p.colorUrl,
        layerMode: p.layerMode,
        buildingScaleRatio: p.buildingScaleRatio,
        extW: st.extW,
        extH: st.extH,
        bldgW: st.bldgW,
        bldgH: st.bldgH,
        nhzFormat: st.nhzFormat,
        activeCenterUv: [p.activeCenterUv[0], p.activeCenterUv[1]],
        activeRadiusUv: [p.activeRadiusUv[0], p.activeRadiusUv[1]],
        lanternUv: [p.lanternUv[0], p.lanternUv[1]],
        activePropIds: new Set(p.placedProps.filter((pp) => pp.isActiveRoom).map((pp) => pp.instanceId)),
      };
      const isDual = curSnap.layerMode === 'dual_baked';

      // Pre-allocated uniform contact shadow buffer (zero per-frame Float32Array allocation)
      shadowFlat.fill(0);
      let sCount = 0;
      const pushShadow = (u: number, v: number, radiusM: number, strength: number) => {
        if (sCount >= 32) return;
        shadowFlat[sCount * 4] = u;
        shadowFlat[sCount * 4 + 1] = v;
        shadowFlat[sCount * 4 + 2] = Math.max(0.012, radiusM / orthoH);
        shadowFlat[sCount * 4 + 3] = strength;
        sCount++;
      };
      if (p.showChibis) {
        const liveState = p.liveChibiStateRef?.current;
        for (const actor of p.chibiActors) {
          const liveActor = liveState?.[actor.id];
          const uv = liveActor ? liveActor.uv : actor.uv;
          const sScale = liveActor ? liveActor.shadowScale : 1.0;
          pushShadow(uv[0], uv[1], 0.56 * sScale, 0.36);
        }
      }
      if (p.showProps) {
        for (const prop of p.placedProps) {
          pushShadow(prop.uv[0], prop.uv[1], prop.shadowRadiusM * (p.params.propScalePct / 100), prop.isActiveRoom ? 0.30 : 0.20);
        }
      }

      const drawPass1Shell = (
        extT: WebGLTexture,
        bldgT: WebGLTexture,
        nhzT: WebGLTexture,
        depT: WebGLTexture,
        snap: RoomShaderSnap,
        fadeAlpha: number
      ) => {
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.useProgram(sceneProg);
        gl.bindVertexArray(vao);

        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, extT);
        gl.uniform1i(getLoc(sceneProg, 'uExtColorTex'), 0);

        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, bldgT);
        gl.uniform1i(getLoc(sceneProg, 'uColorTex'), 1);

        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, nhzT);
        gl.uniform1i(getLoc(sceneProg, 'uNhzTex'), 2);

        gl.activeTexture(gl.TEXTURE3);
        gl.bindTexture(gl.TEXTURE_2D, depT);
        gl.uniform1i(getLoc(sceneProg, 'uDepthTex'), 3);

        gl.uniform2f(getLoc(sceneProg, 'uExtTexelSize'), 1 / Math.max(1, snap.extW), 1 / Math.max(1, snap.extH));
        gl.uniform2f(getLoc(sceneProg, 'uBldgTexelSize'), 1 / Math.max(1, snap.bldgW), 1 / Math.max(1, snap.bldgH));
        gl.uniform1f(getLoc(sceneProg, 'uAspectRatio'), p.aspectRatio);
        gl.uniform1f(getLoc(sceneProg, 'uBldgScale'), snap.buildingScaleRatio);
        gl.uniform1i(getLoc(sceneProg, 'uLayerMode'), snap.layerMode === 'dual_baked' ? 1 : 0);
        gl.uniform1i(getLoc(sceneProg, 'uShowExterior'), p.showExterior !== false ? 1 : 0);
        gl.uniform1i(getLoc(sceneProg, 'uNhzFormat'), snap.nhzFormat);
        gl.uniform1i(getLoc(sceneProg, 'uNormalMode'), nMode);
        gl.uniform1i(getLoc(sceneProg, 'uRawBypass'), rawBypass);
        gl.uniform1f(getLoc(sceneProg, 'uHighlightOcc'), p.highlightOcc ? 1.0 : 0.0);

        gl.uniform2f(getLoc(sceneProg, 'uActiveCenterUv'), snap.activeCenterUv[0], snap.activeCenterUv[1]);
        gl.uniform2f(getLoc(sceneProg, 'uActiveRadiusUv'), snap.activeRadiusUv[0], snap.activeRadiusUv[1]);
        gl.uniform2f(getLoc(sceneProg, 'uSelectedAdjCenterUv'), st.curSelAdj.u, st.curSelAdj.v);
        gl.uniform1f(getLoc(sceneProg, 'uSelectedAdjActive'), st.curSelAdj.active);
        gl.uniform2f(getLoc(sceneProg, 'uLanternUv'), snap.lanternUv[0], snap.lanternUv[1]);
        gl.uniform1f(getLoc(sceneProg, 'uLanternEnabled'), p.lanternEnabled && p.showProps ? 1.0 : 0.0);
        gl.uniform1f(getLoc(sceneProg, 'uPropLanternIntensity'), p.params.propLanternIntensity / 100);

        gl.uniform1i(getLoc(sceneProg, 'uShadowCount'), sCount);
        gl.uniform4fv(getLoc(sceneProg, 'uShadowData'), shadowFlat);
        gl.uniform1f(getLoc(sceneProg, 'uChibiShadowStrength'), p.params.chibiShadowStrength / 100);

        gl.uniform3fv(getLoc(sceneProg, 'uSunDir'), curL.sunDir);
        gl.uniform3fv(getLoc(sceneProg, 'uSunColor'), curL.sunColor);
        gl.uniform3fv(getLoc(sceneProg, 'uAmbientColor'), curL.ambientColor);
        gl.uniform3fv(getLoc(sceneProg, 'uMistColor'), curL.mistColor);
        gl.uniform3fv(getLoc(sceneProg, 'uVoidBlendColor'), curL.voidBlendColor);
        gl.uniform3fv(getLoc(sceneProg, 'uShaftColor'), curL.shaftColor);
        gl.uniform1f(getLoc(sceneProg, 'uNightFactor'), curL.nightFactor);
        gl.uniform1f(getLoc(sceneProg, 'uWetFloorFactor'), curL.wetFloorFactor);

        gl.uniform1f(getLoc(sceneProg, 'uContrast'), p.params.contrastPct / 100);
        gl.uniform1f(getLoc(sceneProg, 'uGamma'), p.params.gamma);
        gl.uniform1f(getLoc(sceneProg, 'uBrightness'), p.params.brightnessPct / 100);
        gl.uniform1f(getLoc(sceneProg, 'uSaturation'), p.params.saturationPct / 100);
        gl.uniform1f(getLoc(sceneProg, 'uColorTemp'), p.params.colorTemp / 100);
        gl.uniform1f(getLoc(sceneProg, 'uShadowSplitTint'), p.params.shadowSplitTint / 100);
        gl.uniform1f(getLoc(sceneProg, 'uShadowToe'), p.params.shadowToe);
        gl.uniform1f(getLoc(sceneProg, 'uAdjRoomDim'), p.params.adjacentRoomDimPct / 100);
        gl.uniform1f(getLoc(sceneProg, 'uDoorwaySpill'), p.params.doorwaySpillPct / 100);
        gl.uniform1f(getLoc(sceneProg, 'uExtMistMix'), p.params.exteriorMistMix / 100);
        gl.uniform1f(getLoc(sceneProg, 'uExtDesat'), p.params.exteriorDesatPct / 100);
        gl.uniform1f(getLoc(sceneProg, 'uTiltShiftBlurPx'), p.params.tiltShiftBlurPx);
        gl.uniform1f(getLoc(sceneProg, 'uVoidMistBlend'), p.params.voidMistBlend / 100);
        gl.uniform1f(getLoc(sceneProg, 'uNormalStrength'), p.params.normalStrength / 100);
        gl.uniform1f(getLoc(sceneProg, 'uReliefScale'), p.params.reliefScale);
        gl.uniform1f(getLoc(sceneProg, 'uInteriorLamp'), p.params.interiorLampIntensity / 100);
        gl.uniform1f(getLoc(sceneProg, 'uWindowShaft'), p.params.windowShaftIntensity / 100);
        gl.uniform1f(getLoc(sceneProg, 'uRoomFadeAlpha'), fadeAlpha);

        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      };

      // Pass 1: Dual-Layer Empty Shell + Exterior Crossroad + Soft Double-Buffered Room Crossfade
      if (st.hasPrevRoomTex && st.prevRoomSnap && smoothRoomAlpha < 0.999) {
        gl.disable(gl.BLEND);
        drawPass1Shell(
          st.prevExtColorTex,
          st.prevBldgColorTex,
          st.prevNhzTex,
          st.prevDepthTex,
          st.prevRoomSnap,
          1.0
        );
        gl.enable(gl.BLEND);
        gl.blendEquation(gl.FUNC_ADD);
        gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        drawPass1Shell(
          st.extColorTex,
          st.bldgColorTex,
          st.nhzTex,
          st.depthTex,
          curSnap,
          smoothRoomAlpha
        );
        gl.disable(gl.BLEND);
      } else {
        gl.disable(gl.BLEND);
        drawPass1Shell(
          st.extColorTex,
          st.bldgColorTex,
          st.nhzTex,
          st.depthTex,
          curSnap,
          1.0
        );
      }

      let popProgress = -1;
      if (st.popTarget) {
        const elapsedPop = (nowMs - st.popTarget.startMs) / 280;
        if (elapsedPop >= 0 && elapsedPop < 1) {
          popProgress = elapsedPop;
        } else {
          st.popTarget = null;
        }
      }

      if (maxLightDiff > 4e-4 || dSelA > 4e-4 || (st.hasPrevRoomTex && st.roomBlend < 1) || popProgress >= 0) {
        st.ensureTransitionLoop();
      }

      // Pass 2: Depth-Sorted Real-Time 2D+NH Furniture Quads & High-Res Chibi Quads
      type DrawEntity =
        | {
            kind: 'prop';
            depthNorm: number;
            v: number;
            prop: PlacedPropInstance;
            meta: PropSpriteMeta;
            colTex: TexEntry;
            nhTex: TexEntry;
            highlightAmt: number;
            quad: [number, number, number, number];
          }
        | {
            kind: 'chibi';
            depthNorm: number;
            v: number;
            actor: SceneChibiActorSpec;
            colTex: TexEntry;
            quad: [number, number, number, number];
          };

      const entities: DrawEntity[] = [];
      if (p.showProps) {
        const basePropScale = p.params.propScalePct / 100;
        const hlUv = p.highlightedPropUv;
        const popUv = st.popTarget?.uv ?? null;
        for (const prop of p.placedProps) {
          const meta = p.propSpritesByKey[prop.spriteKey];
          if (!meta) continue;
          const colTex = ensureSpriteTex(meta.colorUrl, 'color_premul');
          const nhTex = ensureSpriteTex(meta.nhUrl, 'raw_nh');
          if (!colTex || !nhTex) continue;
          let propScale = basePropScale;
          if (popUv && popProgress >= 0 && Math.hypot(prop.uv[0] - popUv[0], prop.uv[1] - popUv[1]) < 0.065) {
            propScale *= 1 + 0.08 * Math.sin(Math.PI * popProgress) * (1 - 0.35 * popProgress);
          }
          const isHl = hlUv ? Math.hypot(prop.uv[0] - hlUv[0], prop.uv[1] - hlUv[1]) < 0.065 : false;
          const qw = (meta.orthoUnits * propScale) / orthoW;
          const qh = (meta.orthoUnits * propScale) / orthoH;
          const minU = prop.uv[0] - meta.anchorUv[0] * qw;
          const minV = prop.uv[1] - meta.anchorUv[1] * qh;
          const depthNorm = computeFloorCamDepthNorm(prop.uv[1], prop.floorY, orthoH);
          entities.push({
            kind: 'prop',
            depthNorm,
            v: prop.uv[1],
            prop,
            meta,
            colTex,
            nhTex,
            highlightAmt: isHl ? 1.0 : 0.0,
            quad: [minU, minV, minU + qw, minV + qh],
          });
        }
      }

      if (p.showChibis) {
        const liveState = p.liveChibiStateRef?.current;
        for (const actor of p.chibiActors) {
          const liveActor = liveState?.[actor.id];
          const useLiveRig = Boolean(liveActor?.ready && liveActor.canvas);
          const colTex = useLiveRig && liveActor
            ? syncDynamicCanvasTex(actor.id, liveActor.canvas, liveActor.frameVersion)
            : ensureSpriteTex(actor.colorUrl, 'color_premul');
          if (!colTex) continue;
          const actorUv = liveActor ? liveActor.uv : actor.uv;
          const visFrac = useLiveRig ? CHIBI_RIG_VISIBLE_FRAC : CHIBI_VISIBLE_FRAC;
          const anchV = useLiveRig ? CHIBI_RIG_ANCHOR_V : CHIBI_ANCHOR_V;
          const qAsp = useLiveRig ? CHIBI_RIG_CANVAS_W / CHIBI_RIG_CANVAS_H : 1.0;
          const chibiH = ((p.params.chibiHeightMeters * ISO_VERT_COS) / orthoH) / visFrac;
          const chibiW = (chibiH * qAsp) / p.aspectRatio;
          const minU = actorUv[0] - 0.5 * chibiW;
          const minV = actorUv[1] - anchV * chibiH;
          const depthNorm = computeFloorCamDepthNorm(actorUv[1], p.floorY, orthoH);
          entities.push({
            kind: 'chibi',
            depthNorm,
            v: actorUv[1],
            actor,
            colTex,
            quad: [minU, minV, minU + chibiW, minV + chibiH],
          });
        }
      }

      // Sort strictly back-to-front (largest camDepthNorm first = farthest from camera first)
      entities.sort((a, b) => (b.depthNorm !== a.depthNorm ? b.depthNorm - a.depthNorm : a.v - b.v));

      const occOpacity = rawBypass ? 0.85 : p.params.occluderOpacity / 100;
      const showOccFlag = p.showOcc ? 1.0 : 0.0;

      if (entities.length > 0) {
        gl.enable(gl.BLEND);
        gl.blendEquation(gl.FUNC_ADD);
        gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

        for (const ent of entities) {
          if (ent.kind === 'prop') {
            gl.useProgram(propProg);
            gl.bindVertexArray(vao);
            gl.uniform4f(
              getLoc(propProg, 'uQuadRectUv'),
              ent.quad[0],
              ent.quad[1],
              ent.quad[2],
              ent.quad[3]
            );
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, ent.colTex.tex);
            gl.uniform1i(getLoc(propProg, 'uColorTex'), 0);
            gl.activeTexture(gl.TEXTURE1);
            gl.bindTexture(gl.TEXTURE_2D, ent.nhTex.tex);
            gl.uniform1i(getLoc(propProg, 'uNhTex'), 1);
            gl.activeTexture(gl.TEXTURE2);
            gl.bindTexture(gl.TEXTURE_2D, st.depthTex);
            gl.uniform1i(getLoc(propProg, 'uDepthTex'), 2);

            const pendingAsyncRoomLoad = Boolean(st.loadedRoom && st.loadedRoom.colorUrl !== p.colorUrl);
            const blendingRoom = st.hasPrevRoomTex && st.prevRoomSnap && smoothRoomAlpha < 0.999;
            const prevAct = blendingRoom && st.prevRoomSnap!.activePropIds.has(ent.prop.instanceId) ? 1.0 : 0.0;
            const nextAct = pendingAsyncRoomLoad
              ? st.loadedRoom!.activePropIds.has(ent.prop.instanceId)
                ? 1.0
                : 0.0
              : ent.prop.isActiveRoom
                ? 1.0
                : 0.0;
            const actWeight = blendingRoom ? prevAct + (nextAct - prevAct) * smoothRoomAlpha : nextAct;
            const actCU = blendingRoom
              ? st.prevRoomSnap!.activeCenterUv[0] + (curSnap.activeCenterUv[0] - st.prevRoomSnap!.activeCenterUv[0]) * smoothRoomAlpha
              : curSnap.activeCenterUv[0];
            const actCV = blendingRoom
              ? st.prevRoomSnap!.activeCenterUv[1] + (curSnap.activeCenterUv[1] - st.prevRoomSnap!.activeCenterUv[1]) * smoothRoomAlpha
              : curSnap.activeCenterUv[1];
            const actRU = blendingRoom
              ? st.prevRoomSnap!.activeRadiusUv[0] + (curSnap.activeRadiusUv[0] - st.prevRoomSnap!.activeRadiusUv[0]) * smoothRoomAlpha
              : curSnap.activeRadiusUv[0];
            const actRV = blendingRoom
              ? st.prevRoomSnap!.activeRadiusUv[1] + (curSnap.activeRadiusUv[1] - st.prevRoomSnap!.activeRadiusUv[1]) * smoothRoomAlpha
              : curSnap.activeRadiusUv[1];

            gl.uniform1i(getLoc(propProg, 'uLayerMode'), isDual ? 1 : 0);
            gl.uniform1f(getLoc(propProg, 'uBldgScale'), curSnap.buildingScaleRatio);
            gl.uniform1f(getLoc(propProg, 'uEntityDepthNorm'), ent.depthNorm);
            gl.uniform1f(getLoc(propProg, 'uShowOcc'), showOccFlag);
            gl.uniform1f(getLoc(propProg, 'uOccOpacity'), occOpacity);
            gl.uniform1i(getLoc(propProg, 'uNormalMode'), nMode);
            gl.uniform1i(getLoc(propProg, 'uRawBypass'), rawBypass);
            gl.uniform1i(getLoc(propProg, 'uIsEmissiveProp'), ent.meta.isEmissive ? 1 : 0);
            gl.uniform1f(getLoc(propProg, 'uIsActiveRoom'), actWeight);
            gl.uniform1f(getLoc(propProg, 'uPropHighlight'), ent.highlightAmt);

            gl.uniform2f(getLoc(propProg, 'uActiveCenterUv'), actCU, actCV);
            gl.uniform2f(getLoc(propProg, 'uActiveRadiusUv'), actRU, actRV);
            gl.uniform2f(getLoc(propProg, 'uSelectedAdjCenterUv'), st.curSelAdj.u, st.curSelAdj.v);
            gl.uniform1f(getLoc(propProg, 'uSelectedAdjActive'), st.curSelAdj.active);
            gl.uniform1f(getLoc(propProg, 'uAdjRoomDim'), p.params.adjacentRoomDimPct / 100);
            gl.uniform1f(getLoc(propProg, 'uDoorwaySpill'), p.params.doorwaySpillPct / 100);
            gl.uniform1f(getLoc(propProg, 'uInteriorLamp'), p.params.interiorLampIntensity / 100);

            gl.uniform2f(getLoc(propProg, 'uPropUv'), ent.prop.uv[0], ent.prop.uv[1]);
            gl.uniform2f(getLoc(propProg, 'uLanternUv'), curSnap.lanternUv[0], curSnap.lanternUv[1]);
            gl.uniform1f(getLoc(propProg, 'uAspectRatio'), p.aspectRatio);
            gl.uniform1f(getLoc(propProg, 'uLanternEnabled'), p.lanternEnabled ? 1.0 : 0.0);
            gl.uniform1f(getLoc(propProg, 'uPropLanternIntensity'), p.params.propLanternIntensity / 100);
            gl.uniform3fv(getLoc(propProg, 'uSunDir'), curL.sunDir);
            gl.uniform3fv(getLoc(propProg, 'uSunColor'), curL.sunColor);
            gl.uniform3fv(getLoc(propProg, 'uAmbientColor'), curL.ambientColor);
            gl.uniform1f(getLoc(propProg, 'uNormalStrength'), p.params.normalStrength / 100);
            gl.uniform1f(getLoc(propProg, 'uNightFactor'), curL.nightFactor);

            gl.uniform1f(getLoc(propProg, 'uContrast'), p.params.contrastPct / 100);
            gl.uniform1f(getLoc(propProg, 'uGamma'), p.params.gamma);
            gl.uniform1f(getLoc(propProg, 'uBrightness'), p.params.brightnessPct / 100);
            gl.uniform1f(getLoc(propProg, 'uSaturation'), p.params.saturationPct / 100);
            gl.uniform1f(getLoc(propProg, 'uColorTemp'), p.params.colorTemp / 100);
            gl.uniform1f(getLoc(propProg, 'uShadowSplitTint'), p.params.shadowSplitTint / 100);
            gl.uniform1f(getLoc(propProg, 'uShadowToe'), p.params.shadowToe);
            gl.uniform1f(
              getLoc(propProg, 'uIsSelected'),
              ent.prop.instanceId === p.selectedPropInstanceId ? 1.0 : 0.0
            );
            gl.uniform1f(getLoc(propProg, 'uOutlineWidthMult'), p.outlineWidthMult ?? 2.0);

            gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
          } else {
            gl.useProgram(chibiProg);
            gl.bindVertexArray(vao);
            gl.uniform4f(
              getLoc(chibiProg, 'uQuadRectUv'),
              ent.quad[0],
              ent.quad[1],
              ent.quad[2],
              ent.quad[3]
            );
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, ent.colTex.tex);
            gl.uniform1i(getLoc(chibiProg, 'uColorTex'), 0);
            gl.activeTexture(gl.TEXTURE1);
            gl.bindTexture(gl.TEXTURE_2D, st.depthTex);
            gl.uniform1i(getLoc(chibiProg, 'uDepthTex'), 1);

            gl.uniform1i(getLoc(chibiProg, 'uLayerMode'), isDual ? 1 : 0);
            gl.uniform1f(getLoc(chibiProg, 'uBldgScale'), curSnap.buildingScaleRatio);
            gl.uniform1f(getLoc(chibiProg, 'uEntityDepthNorm'), ent.depthNorm);
            gl.uniform1f(getLoc(chibiProg, 'uShowOcc'), showOccFlag);
            gl.uniform1f(getLoc(chibiProg, 'uOccOpacity'), occOpacity);
            gl.uniform1i(getLoc(chibiProg, 'uNormalMode'), nMode);
            gl.uniform1i(getLoc(chibiProg, 'uRawBypass'), rawBypass);

            gl.uniform2f(getLoc(chibiProg, 'uActorUv'), ent.actor.uv[0], ent.actor.uv[1]);
            gl.uniform2f(getLoc(chibiProg, 'uLanternUv'), curSnap.lanternUv[0], curSnap.lanternUv[1]);
            gl.uniform2f(getLoc(chibiProg, 'uActiveRadiusUv'), curSnap.activeRadiusUv[0], curSnap.activeRadiusUv[1]);
            gl.uniform1f(getLoc(chibiProg, 'uAspectRatio'), p.aspectRatio);
            gl.uniform1f(getLoc(chibiProg, 'uLanternEnabled'), p.lanternEnabled && p.showProps ? 1.0 : 0.0);
            gl.uniform1f(getLoc(chibiProg, 'uPropLanternIntensity'), p.params.propLanternIntensity / 100);
            gl.uniform1f(getLoc(chibiProg, 'uInteriorLamp'), p.params.interiorLampIntensity / 100);

            gl.uniform3fv(getLoc(chibiProg, 'uSunDir'), curL.sunDir);
            gl.uniform3fv(getLoc(chibiProg, 'uSunColor'), curL.sunColor);
            gl.uniform3fv(getLoc(chibiProg, 'uAmbientColor'), curL.ambientColor);
            gl.uniform1f(getLoc(chibiProg, 'uNightFactor'), curL.nightFactor);

            gl.uniform1f(getLoc(chibiProg, 'uContrast'), p.params.contrastPct / 100);
            gl.uniform1f(getLoc(chibiProg, 'uGamma'), p.params.gamma);
            gl.uniform1f(getLoc(chibiProg, 'uBrightness'), p.params.brightnessPct / 100);
            gl.uniform1f(getLoc(chibiProg, 'uSaturation'), p.params.saturationPct / 100);
            gl.uniform1f(getLoc(chibiProg, 'uColorTemp'), p.params.colorTemp / 100);
            gl.uniform1f(getLoc(chibiProg, 'uShadowSplitTint'), p.params.shadowSplitTint / 100);

            gl.uniform1f(getLoc(chibiProg, 'uChibiAmbientBlend'), p.params.chibiAmbientBlend / 100);
            gl.uniform1f(getLoc(chibiProg, 'uChibiBlackLift'), p.params.chibiBlackLift / 100);
            gl.uniform1f(getLoc(chibiProg, 'uChibiLightWrap'), p.params.chibiLightWrap / 100);
            gl.uniform1f(
              getLoc(chibiProg, 'uIsSelected'),
              ent.actor.id === p.selectedActorId ? 1.0 : 0.0
            );
            gl.uniform1f(getLoc(chibiProg, 'uOutlineWidthMult'), p.outlineWidthMult ?? 2.0);

            gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
          }
        }
        gl.disable(gl.BLEND);
      }

      // Pass 3 (single_cal only): composite pre-rendered foreground dwarf wall occluder
      if (!isDual && p.showOcc && st.hasOccOverlayTex) {
        gl.enable(gl.BLEND);
        gl.blendEquation(gl.FUNC_ADD);
        gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.useProgram(occProg);
        gl.bindVertexArray(vao);
        gl.uniform4f(getLoc(occProg, 'uQuadRectUv'), 0.0, 0.0, 1.0, 1.0);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, occOverlayTex);
        gl.uniform1i(getLoc(occProg, 'uOccTex'), 0);
        gl.uniform1f(getLoc(occProg, 'uOccOpacity'), occOpacity);
        gl.uniform1f(getLoc(occProg, 'uHighlightOcc'), p.highlightOcc ? 1.0 : 0.0);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        gl.disable(gl.BLEND);
      }
    };

    const ensureTransitionLoop = () => {
      const st = glStateRef.current;
      if (!st || st.transitionRafId !== 0) return;
      const stepFrame = () => {
        const curSt = glStateRef.current;
        if (!curSt || curSt.gl.isContextLost()) {
          if (curSt) curSt.transitionRafId = 0;
          return;
        }
        curSt.transitionRafId = 0;
        curSt.draw();
      };
      st.transitionRafId = window.requestAnimationFrame(stepFrame);
    };

    glStateRef.current = {
      gl,
      sceneProg,
      propProg,
      chibiProg,
      occProg,
      vao,
      vbo,
      extColorTex,
      bldgColorTex,
      nhzTex,
      depthTex,
      prevExtColorTex,
      prevBldgColorTex,
      prevNhzTex,
      prevDepthTex,
      occOverlayTex,
      texCache,
      maxTexSize,
      extW: 1920,
      extH: 1536,
      bldgW: 2560,
      bldgH: 2048,
      nhzFormat: 0,
      hasDepthTex: false,
      hasOccOverlayTex: false,
      loadedRoom: null,
      prevRoomSnap: null,
      hasPrevRoomTex: false,
      roomBlend: 1,
      curLighting: cloneLighting(initP.sky, initP.weather, initWet),
      curSelAdj: {
        active: initP.selectedAdjCenterUv ? 1 : 0,
        u: initP.selectedAdjCenterUv?.[0] ?? 0.5,
        v: initP.selectedAdjCenterUv?.[1] ?? 0.5,
      },
      lastStepMs: performance.now(),
      transitionRafId: 0,
      popTarget: null,
      draw,
      ensureTransitionLoop,
      ensureSpriteTex,
    };

    const handleLost = (e: Event) => {
      e.preventDefault();
      onContextLostChange?.(true);
    };
    const handleRestored = () => {
      onContextLostChange?.(false);
      glStateRef.current?.draw();
    };
    canvas.addEventListener('webglcontextlost', handleLost);
    canvas.addEventListener('webglcontextrestored', handleRestored);

    return () => {
      canvas.removeEventListener('webglcontextlost', handleLost);
      canvas.removeEventListener('webglcontextrestored', handleRestored);
      const curSt = glStateRef.current;
      if (curSt && curSt.transitionRafId !== 0) {
        window.cancelAnimationFrame(curSt.transitionRafId);
        curSt.transitionRafId = 0;
      }
      gl.deleteTexture(curSt?.extColorTex ?? extColorTex);
      gl.deleteTexture(curSt?.bldgColorTex ?? bldgColorTex);
      gl.deleteTexture(curSt?.nhzTex ?? nhzTex);
      gl.deleteTexture(curSt?.depthTex ?? depthTex);
      gl.deleteTexture(curSt?.prevExtColorTex ?? prevExtColorTex);
      gl.deleteTexture(curSt?.prevBldgColorTex ?? prevBldgColorTex);
      gl.deleteTexture(curSt?.prevNhzTex ?? prevNhzTex);
      gl.deleteTexture(curSt?.prevDepthTex ?? prevDepthTex);
      gl.deleteTexture(occOverlayTex);
      for (const slot of texCache.values()) {
        if (slot.status === 'ready') gl.deleteTexture(slot.entry.tex);
      }
      texCache.clear();
      for (const dyn of liveChibiTexMap.values()) {
        gl.deleteTexture(dyn.tex);
      }
      liveChibiTexMap.clear();
      gl.deleteBuffer(vbo);
      gl.deleteVertexArray(vao);
      gl.deleteProgram(sceneProg);
      gl.deleteProgram(propProg);
      gl.deleteProgram(chibiProg);
      gl.deleteProgram(occProg);
      glStateRef.current = null;
    };
  }, [onContextLostChange]);

  // Upload scene textures whenever room/exterior/depth changes (seamless swap without black flash)
  useEffect(() => {
    let cancelled = false;
    if (!hasLoadedOnceRef.current) setTexReady(false);
    const st = glStateRef.current;
    const canvas = canvasRef.current;
    if (!st || !canvas) return;

    Promise.all([
      loadImg(colorUrl),
      exteriorUrl ? loadImg(exteriorUrl).catch(() => null) : Promise.resolve(null),
      nhzUrl ? loadRawDataBitmap(nhzUrl).catch(() => null) : Promise.resolve(null),
      depthUrl ? loadRawDataBitmap(depthUrl).catch(() => null) : Promise.resolve(null),
      rawOccUrl ? loadImg(rawOccUrl).catch(() => null) : Promise.resolve(null),
    ])
      .then(([bldgImg, extImg, nhzSrc, depthSrc, occImg]) => {
        if (cancelled || !glStateRef.current || st.gl.isContextLost()) return;
        const { gl, occOverlayTex, maxTexSize } = st;
        const lp = latestPropsRef.current;

        if (hasLoadedOnceRef.current && st.loadedRoom && st.loadedRoom.colorUrl !== colorUrl) {
          st.prevRoomSnap = {
            ...st.loadedRoom,
            activeCenterUv: [st.loadedRoom.activeCenterUv[0], st.loadedRoom.activeCenterUv[1]],
            activeRadiusUv: [st.loadedRoom.activeRadiusUv[0], st.loadedRoom.activeRadiusUv[1]],
            lanternUv: [st.loadedRoom.lanternUv[0], st.loadedRoom.lanternUv[1]],
            activePropIds: new Set(st.loadedRoom.activePropIds),
          };
          const tmpExt = st.extColorTex;
          const tmpBldg = st.bldgColorTex;
          const tmpNhz = st.nhzTex;
          const tmpDep = st.depthTex;
          st.extColorTex = st.prevExtColorTex;
          st.bldgColorTex = st.prevBldgColorTex;
          st.nhzTex = st.prevNhzTex;
          st.depthTex = st.prevDepthTex;
          st.prevExtColorTex = tmpExt;
          st.prevBldgColorTex = tmpBldg;
          st.prevNhzTex = tmpNhz;
          st.prevDepthTex = tmpDep;
          st.hasPrevRoomTex = true;
          st.roomBlend = 0;
        }

        const { extColorTex, bldgColorTex, nhzTex, depthTex } = st;

        const [nextW, nextH] = computeAdaptiveCanvasDims(lp.aspectRatio, maxTexSize);
        if (!hasLoadedOnceRef.current || Math.abs(canvas.width - nextW) > 128 || Math.abs(canvas.height - nextH) > 128) {
          canvas.width = nextW;
          canvas.height = nextH;
        }

        st.bldgW = bldgImg.naturalWidth || 2560;
        st.bldgH = bldgImg.naturalHeight || 2048;
        st.extW = extImg?.naturalWidth || st.bldgW;
        st.extH = extImg?.naturalHeight || st.bldgH;

        // 1. Upload Color Layers (premultiply RGBA so bilinear edges never bleed black)
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 1);
        gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.BROWSER_DEFAULT_WEBGL);

        gl.bindTexture(gl.TEXTURE_2D, bldgColorTex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, bldgImg);
        gl.generateMipmap(gl.TEXTURE_2D);

        gl.bindTexture(gl.TEXTURE_2D, extColorTex);
        if (extImg) {
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, extImg);
          gl.generateMipmap(gl.TEXTURE_2D);
        } else if (lp.layerMode === 'dual_baked') {
          const solidMist = new Uint8Array([
            218, 226, 230, 255, 218, 226, 230, 255,
            218, 226, 230, 255, 218, 226, 230, 255,
          ]);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 2, 2, 0, gl.RGBA, gl.UNSIGNED_BYTE, solidMist);
          gl.generateMipmap(gl.TEXTURE_2D);
        } else {
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, bldgImg);
          gl.generateMipmap(gl.TEXTURE_2D);
        }

        if (occImg) {
          gl.bindTexture(gl.TEXTURE_2D, occOverlayTex);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, occImg);
          st.hasOccOverlayTex = true;
        } else {
          st.hasOccOverlayTex = false;
        }

        // 2. Upload Exact Non-Premultiplied Data Textures (NHZ & Wall Depth)
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 0);
        gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);

        if (nhzSrc) {
          gl.bindTexture(gl.TEXTURE_2D, nhzTex);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, nhzSrc);
          const nhzW = sourceWidth(nhzSrc);
          const nhzH = sourceHeight(nhzSrc);
          st.nhzFormat = layerMode === 'dual_baked' && nhzW === st.bldgW && nhzH === st.bldgH ? 2 : 1;
          if ('close' in nhzSrc && typeof nhzSrc.close === 'function') nhzSrc.close();
        } else {
          st.nhzFormat = 0;
        }

        if (depthSrc) {
          gl.bindTexture(gl.TEXTURE_2D, depthTex);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, depthSrc);
          st.hasDepthTex = true;
          if ('close' in depthSrc && typeof depthSrc.close === 'function') depthSrc.close();
        } else {
          st.hasDepthTex = false;
        }

        st.loadedRoom = {
          colorUrl,
          layerMode: lp.layerMode,
          buildingScaleRatio: lp.buildingScaleRatio,
          extW: st.extW,
          extH: st.extH,
          bldgW: st.bldgW,
          bldgH: st.bldgH,
          nhzFormat: st.nhzFormat,
          activeCenterUv: [lp.activeCenterUv[0], lp.activeCenterUv[1]],
          activeRadiusUv: [lp.activeRadiusUv[0], lp.activeRadiusUv[1]],
          lanternUv: [lp.lanternUv[0], lp.lanternUv[1]],
          activePropIds: new Set(lp.placedProps.filter((pp) => pp.isActiveRoom).map((pp) => pp.instanceId)),
        };

        gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.BROWSER_DEFAULT_WEBGL);
        hasLoadedOnceRef.current = true;
        st.lastStepMs = performance.now();
        st.draw();
        if (st.hasPrevRoomTex && st.roomBlend < 1) {
          st.ensureTransitionLoop();
        }
        setTexReady(true);
      })
      .catch((err) => {
        if (!cancelled) setFallbackError(err instanceof Error ? err.message : '場景貼圖載入失敗');
      });

    return () => {
      cancelled = true;
    };
  }, [colorUrl, exteriorUrl, nhzUrl, depthUrl, rawOccUrl, layerMode]);

  const propsSig = placedProps.map((p) => `${p.instanceId}:${p.uv[0].toFixed(4)},${p.uv[1].toFixed(4)}`).join('|');
  const actorsSig = chibiActors.map((a) => `${a.id}:${a.uv[0].toFixed(4)},${a.uv[1].toFixed(4)}`).join('|');
  const selAdjX = selectedAdjCenterUv ? selectedAdjCenterUv[0] : -1;
  const selAdjY = selectedAdjCenterUv ? selectedAdjCenterUv[1] : -1;
  const hlPropX = highlightedPropUv ? highlightedPropUv[0] : -1;
  const hlPropY = highlightedPropUv ? highlightedPropUv[1] : -1;

  useEffect(() => {
    if (hasLoadedOnceRef.current) {
      glStateRef.current?.draw();
      glStateRef.current?.ensureTransitionLoop();
    }
  }, [
    layerMode,
    aspectRatio,
    orthoHeightUnits,
    buildingScaleRatio,
    floorY,
    params,
    normalMode,
    sky,
    weather,
    holdBeforeAfter,
    activeCenterUv[0],
    activeCenterUv[1],
    activeRadiusUv[0],
    activeRadiusUv[1],
    selAdjX,
    selAdjY,
    hlPropX,
    hlPropY,
    lanternUv[0],
    lanternUv[1],
    lanternEnabled,
    showProps,
    showExterior,
    showChibis,
    showOcc,
    highlightOcc,
    selectedPropInstanceId,
    selectedActorId,
    outlineWidthMult,
    propsSig,
    actorsSig,
  ]);

  if (fallbackError) {
    return (
      <div className="relative w-full h-full">
        <img src={colorUrl} alt="Scene Fallback" className="w-full h-full object-cover" />
        <div className="absolute bottom-2 left-2 px-2 py-0.5 rounded bg-rose-900/75 text-white text-[11px]">
          {fallbackError}
        </div>
      </div>
    );
  }

  return (
    <div className="relative w-full h-full">
      {!texReady && (
        <img
          src={exteriorUrl ?? colorUrl}
          alt=""
          className="absolute inset-0 w-full h-full object-fill pointer-events-none"
        />
      )}
      <canvas
        ref={canvasRef}
        className="w-full h-full block transition-opacity duration-150"
        style={{ imageRendering: 'auto', opacity: texReady ? 1 : 0 }}
      />
    </div>
  );
}

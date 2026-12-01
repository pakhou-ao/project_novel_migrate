import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactElement,
} from 'react';
import mapLayoutJson from '../../../registry/map-layout.json' with { type: 'json' };
import { calculateTravelPlan, getVenueOpeningWindow, isAlphaActiveVenue, isVenueOpenAt } from '../../core/clock.ts';
import type { GameAction, GameState, RegistryBundle, VenueDef } from '../../core/types.ts';
import {
  DEBUG_PLACEHOLDER_SLOTS,
  getCityMapL0PlaceholderUrl,
  getProtagonistPlaceholderUrls,
  type DebugPlaceholderSlot,
} from '../assets/assetResolver.ts';
import { ChibiHeadSticker } from '../primitives/GlassPrimitives.tsx';
import { CloseIcon, TransitSvg } from '../primitives/VectorIcons.tsx';
import { SceneWeatherParticlesCanvas } from '../scene/lab/IsoSceneActorsAndWeather.tsx';
import { resolveSkyWeatherLighting } from '../scene/scene-stylization.ts';
import { computeClippedCityRouteUv, type RouteVenueAnchor } from './cityRouteSolver.ts';

interface MapDistrictLayout {
  id: string;
  code: string;
  shortLabel: string;
  label: string;
  tone: string;
  venueIds: string[];
  svgPathD: string;
  center: [number, number];
  l2PlaceholderUrl: string;
  l2RectPct: [number, number, number, number];
  focusZoomRel: number;
}

interface MapVenueAnchor extends RouteVenueAnchor {
  u: number;
  v: number;
  pinU: number;
  pinV: number;
  streetEntryUv?: [number, number];
  holoBox: [number, number, number, number];
  holoPolys?: [number, number][][];
  holoFootprint?: [number, number][];
}

interface MapLayoutBundle {
  schemaVersion: number;
  width: number;
  height: number;
  districts: MapDistrictLayout[];
  venues: Record<string, MapVenueAnchor>;
}

const MAP_LAYOUT = mapLayoutJson as unknown as MapLayoutBundle;
const DIORAMA_W = MAP_LAYOUT.width;
const DIORAMA_H = MAP_LAYOUT.height;
const DEFAULT_VIEWPORT = { width: 388, height: 680 };
const MAX_REL_ZOOM = 5.4;
const ZOOM_SPRING_SMOOTH_TIME_S = 0.16;
// 4-Scale Auto-Snap Anchors (relZoom = zoom / minZoom)
const SCALE_L0A_REL = 1.0;
const SCALE_L0B_REL = 1.42;
const SCALE_L1A_REL = 2.35;
const SCALE_L1B_MIN_REL = 2.85;

function clampNumber(val: number, min: number, max: number): number {
  const deadzone = 1e-5;
  if (min >= max - deadzone) return min;
  return Math.max(min, Math.min(max, val));
}

function stepCriticallyDampedSpring1D(
  current: number,
  target: number,
  velocity: number,
  smoothTime: number,
  dt: number
): { value: number; velocity: number } {
  const safeSmooth = Math.max(0.01, smoothTime);
  const omega = 2 / safeSmooth;
  const x = omega * dt;
  const exp = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  const change = current - target;
  const temp = (velocity + omega * change) * dt;
  let nextVel = (velocity - omega * temp) * exp;
  let nextVal = target + (change + temp) * exp;
  if ((target - current) * (nextVal - target) > 0) {
    nextVal = target;
    nextVel = 0;
  }
  return { value: nextVal, velocity: nextVel };
}

function interpolatePolylineUv(
  points: readonly (readonly [number, number])[],
  t: number
): readonly [number, number] {
  if (points.length === 0) return [50, 50];
  if (points.length === 1) return points[0];
  const clamped = clampNumber(t, 0, 1);
  const segLengths: number[] = [];
  let total = 0;
  for (let i = 0; i < points.length - 1; i += 1) {
    const len = Math.hypot(points[i + 1][0] - points[i][0], points[i + 1][1] - points[i][1]);
    segLengths.push(len);
    total += len;
  }
  if (total <= 0.0001) return points[points.length - 1];
  let remain = clamped * total;
  for (let i = 0; i < segLengths.length; i += 1) {
    const len = segLengths[i];
    if (remain <= len || i === segLengths.length - 1) {
      const localT = len <= 0.0001 ? 1 : clampNumber(remain / len, 0, 1);
      return [
        points[i][0] + (points[i + 1][0] - points[i][0]) * localT,
        points[i][1] + (points[i + 1][1] - points[i][1]) * localT,
      ];
    }
    remain -= len;
  }
  return points[points.length - 1];
}

function fmtOpenWindow(openMin: number, closeMin: number): string {
  if (openMin === 0 && closeMin === 1440) return '24H';
  const fmt = (m: number) =>
    `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  return `${fmt(openMin)}–${fmt(closeMin)}`;
}

function getDistrictToneRgba(highlight: boolean, active: boolean): { fill: string; stroke: string; dot: string } {
  return {
    fill: active
      ? 'rgba(69, 104, 114, 0.13)'
      : highlight
        ? 'rgba(69, 104, 114, 0.08)'
        : 'transparent',
    stroke: active || highlight ? '#456872' : 'rgba(69, 104, 114, 0.34)',
    dot: active || highlight ? '#456872' : '#7D9299',
  };
}

type PinGlyphKind = 'bath' | 'cafe' | 'lounge' | 'gym' | 'shop' | 'leaf' | 'home';

const VENUE_TYPE_COLOR: Readonly<Record<PinGlyphKind, string>> = {
  bath: '#52B495',
  cafe: '#DF9C56',
  lounge: '#DC7A8E',
  gym: '#5CB2C7',
  shop: '#9A80BA',
  leaf: '#68B484',
  home: '#5BAAC0',
};

interface VenueShowcaseTheme {
  readonly cardGradient: string;
  readonly podGradient: string;
  readonly buttonGradient: string;
  readonly accentHex: string;
  readonly badgeBg: string;
  readonly badgeInk: string;
  readonly glowRgba: string;
}

const VENUE_SHOWCASE_THEMES: Readonly<Record<PinGlyphKind, VenueShowcaseTheme>> = {
  bath: {
    cardGradient: 'linear-gradient(150deg, rgba(246, 253, 250, 0.96) 0%, rgba(226, 246, 239, 0.95) 56%, rgba(212, 240, 230, 0.94) 100%)',
    podGradient: 'linear-gradient(155deg, #F9FEFB 0%, #D9F4EA 100%)',
    buttonGradient: 'linear-gradient(135deg, #74CFAF 0%, #50AD8D 100%)',
    accentHex: '#4FA98A',
    badgeBg: 'rgba(82, 180, 149, 0.14)',
    badgeInk: '#2F7D63',
    glowRgba: 'rgba(82, 180, 149, 0.22)',
  },
  cafe: {
    cardGradient: 'linear-gradient(150deg, rgba(255, 253, 248, 0.96) 0%, rgba(254, 243, 224, 0.95) 56%, rgba(251, 233, 204, 0.94) 100%)',
    podGradient: 'linear-gradient(155deg, #FFFDF9 0%, #FCEAD0 100%)',
    buttonGradient: 'linear-gradient(135deg, #F5C576 0%, #DE964D 100%)',
    accentHex: '#D8914B',
    badgeBg: 'rgba(223, 156, 86, 0.15)',
    badgeInk: '#9C5E23',
    glowRgba: 'rgba(223, 156, 86, 0.22)',
  },
  lounge: {
    cardGradient: 'linear-gradient(150deg, rgba(255, 249, 250, 0.96) 0%, rgba(253, 236, 240, 0.95) 56%, rgba(250, 223, 229, 0.94) 100%)',
    podGradient: 'linear-gradient(155deg, #FFFBFB 0%, #FBE1E7 100%)',
    buttonGradient: 'linear-gradient(135deg, #F497A6 0%, #DA6C80 100%)',
    accentHex: '#D46C81',
    badgeBg: 'rgba(220, 122, 142, 0.15)',
    badgeInk: '#9C4256',
    glowRgba: 'rgba(220, 122, 142, 0.22)',
  },
  gym: {
    cardGradient: 'linear-gradient(150deg, rgba(248, 253, 255, 0.96) 0%, rgba(229, 244, 249, 0.95) 56%, rgba(213, 236, 244, 0.94) 100%)',
    podGradient: 'linear-gradient(155deg, #FAFEFF 0%, #DCF1F7 100%)',
    buttonGradient: 'linear-gradient(135deg, #74C7D8 0%, #52A7BC 100%)',
    accentHex: '#52A7BC',
    badgeBg: 'rgba(92, 178, 199, 0.14)',
    badgeInk: '#357A8D',
    glowRgba: 'rgba(92, 178, 199, 0.22)',
  },
  shop: {
    cardGradient: 'linear-gradient(150deg, rgba(252, 250, 255, 0.96) 0%, rgba(241, 234, 249, 0.95) 56%, rgba(230, 220, 244, 0.94) 100%)',
    podGradient: 'linear-gradient(155deg, #FDFBFF 0%, #EAE1F6 100%)',
    buttonGradient: 'linear-gradient(135deg, #B6A0D2 0%, #8E76B0 100%)',
    accentHex: '#8E76B0',
    badgeBg: 'rgba(154, 128, 186, 0.15)',
    badgeInk: '#644E82',
    glowRgba: 'rgba(154, 128, 186, 0.22)',
  },
  leaf: {
    cardGradient: 'linear-gradient(150deg, rgba(248, 253, 249, 0.96) 0%, rgba(230, 246, 236, 0.95) 56%, rgba(217, 239, 225, 0.94) 100%)',
    podGradient: 'linear-gradient(155deg, #FAFDFA 0%, #DCF3E4 100%)',
    buttonGradient: 'linear-gradient(135deg, #7DCA9A 0%, #55A674 100%)',
    accentHex: '#55A674',
    badgeBg: 'rgba(104, 180, 132, 0.14)',
    badgeInk: '#367A51',
    glowRgba: 'rgba(104, 180, 132, 0.22)',
  },
  home: {
    cardGradient: 'linear-gradient(150deg, rgba(250, 253, 254, 0.96) 0%, rgba(232, 244, 247, 0.95) 56%, rgba(217, 235, 241, 0.94) 100%)',
    podGradient: 'linear-gradient(155deg, #FBFEFF 0%, #DEF0F5 100%)',
    buttonGradient: 'linear-gradient(135deg, #78C4D6 0%, #54A1B6 100%)',
    accentHex: '#54A1B6',
    badgeBg: 'rgba(91, 170, 192, 0.14)',
    badgeInk: '#367587',
    glowRgba: 'rgba(91, 170, 192, 0.22)',
  },
};

function VenueCustomIllustrationSvg({
  venueId,
  glyphKind,
  isUnlocked,
  size = 56,
}: {
  venueId: string;
  glyphKind: PinGlyphKind;
  isUnlocked: boolean;
  size?: number;
}): ReactElement {
  const uid = useId().replace(/:/g, '');
  if (!isUnlocked) {
    return (
      <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
        <defs>
          <linearGradient id={`vlock_${uid}`} x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#D3DCEF" />
            <stop offset="100%" stopColor="#A9B7D4" />
          </linearGradient>
        </defs>
        <circle cx="32" cy="32" r="26" fill={`url(#vlock_${uid})`} stroke="#FFFFFF" strokeWidth="2.5" />
        <path
          d="M25.5 24.5a6.5 6.5 0 1 1 11.4 4.2c-1.8 1.6-4.9 2.6-4.9 5.5v1.3"
          stroke="#FFFFFF"
          strokeWidth="3.6"
          strokeLinecap="round"
        />
        <circle cx="32" cy="42.8" r="2.6" fill="#FFFFFF" />
      </svg>
    );
  }

  if (venueId === 'spa_hq') {
    return (
      <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
        <defs>
          <linearGradient id={`vhq_${uid}`} x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#85DBBD" />
            <stop offset="100%" stopColor="#4FA98A" />
          </linearGradient>
        </defs>
        <rect x="8" y="24" width="48" height="30" rx="8" fill="#FFFFFF" />
        <path d="M5 26 32 10l27 16H5Z" fill={`url(#vhq_${uid})`} />
        <rect x="16" y="31" width="9" height="19" rx="2.5" fill="#B8EEDD" />
        <rect x="27.5" y="31" width="9" height="19" rx="2.5" fill={`url(#vhq_${uid})`} />
        <rect x="39" y="31" width="9" height="19" rx="2.5" fill="#B8EEDD" />
        <circle cx="48" cy="14" r="4.5" fill="#F9D697" />
      </svg>
    );
  }

  if (venueId === 'canal_sento' || glyphKind === 'bath') {
    return (
      <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
        <defs>
          <linearGradient id={`vbath_${uid}`} x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#7AD6B7" />
            <stop offset="100%" stopColor="#489E82" />
          </linearGradient>
        </defs>
        <path d="M10 31h44l-4 18a7 7 0 0 1-6.8 5.5H20.8A7 7 0 0 1 14 49l-4-18Z" fill={`url(#vbath_${uid})`} />
        <rect x="8" y="26.5" width="48" height="6.5" rx="3.2" fill="#FFFFFF" />
        <rect x="14" y="38.5" width="36" height="3.5" rx="1.7" fill="#D5F5E8" />
        <path d="M22 21c-2-3.5 2-6 0-9.5M32 20c-2-3.5 2-6 0-9.5M42 21c-2-3.5 2-6 0-9.5" stroke="#52B495" strokeWidth="2.8" strokeLinecap="round" />
      </svg>
    );
  }

  if (venueId === 'ginza_boss_loft' || glyphKind === 'home') {
    return (
      <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
        <defs>
          <linearGradient id={`vhome_${uid}`} x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#81CEE2" />
            <stop offset="100%" stopColor="#529EB4" />
          </linearGradient>
        </defs>
        <path d="M10 28 32 12l22 16v24a4 4 0 0 1-4 4H14a4 4 0 0 1-4-4V28Z" fill="#FFFFFF" />
        <path d="M7 29.5 32 11l25 18.5" stroke={`url(#vhome_${uid})`} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="32" cy="33" r="9.5" fill={`url(#vhome_${uid})`} />
        <circle cx="32" cy="33" r="3.2" fill="#FFFFFF" />
        <rect x="20" y="46" width="24" height="4.5" rx="2.2" fill="#CBEAF2" />
      </svg>
    );
  }

  if (glyphKind === 'cafe') {
    return (
      <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
        <defs>
          <linearGradient id={`vcafe_${uid}`} x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#F8CF87" />
            <stop offset="100%" stopColor="#DF9752" />
          </linearGradient>
        </defs>
        <path d="M15 26h26v14a12 12 0 0 1-12 12h-2a12 12 0 0 1-12-12V26Z" fill={`url(#vcafe_${uid})`} />
        <path d="M41 29h4.5a5 5 0 0 1 0 10H41" stroke="#DF9752" strokeWidth="3.8" strokeLinecap="round" />
        <rect x="13" y="51" width="32" height="4" rx="2" fill="#F3D8B6" />
        <path d="M23 20c-1.5-2.8 1.5-4.8 0-7.5M32 19c-1.5-2.8 1.5-4.8 0-7.5" stroke="#DF9752" strokeWidth="2.8" strokeLinecap="round" />
      </svg>
    );
  }

  if (glyphKind === 'lounge') {
    return (
      <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
        <defs>
          <linearGradient id={`vlounge_${uid}`} x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#F5A1B0" />
            <stop offset="100%" stopColor="#D46C81" />
          </linearGradient>
        </defs>
        <path d="M15 16h34L32 36 15 16Z" fill={`url(#vlounge_${uid})`} />
        <path d="M32 36v15M22 51h20" stroke="#D46C81" strokeWidth="4" strokeLinecap="round" />
        <circle cx="43" cy="14" r="5" fill="#F9D697" />
        <circle cx="29" cy="24" r="3" fill="#FFFFFF" fillOpacity="0.82" />
      </svg>
    );
  }

  if (glyphKind === 'gym') {
    return (
      <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
        <defs>
          <linearGradient id={`vgym_${uid}`} x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#7FD1E2" />
            <stop offset="100%" stopColor="#52A7BC" />
          </linearGradient>
        </defs>
        <rect x="11" y="21" width="8" height="22" rx="4" fill={`url(#vgym_${uid})`} />
        <rect x="45" y="21" width="8" height="22" rx="4" fill={`url(#vgym_${uid})`} />
        <rect x="19" y="28.5" width="26" height="7" rx="3.5" fill="#BEE8F2" />
        <circle cx="32" cy="15" r="4" fill="#F4BE58" />
      </svg>
    );
  }

  if (glyphKind === 'shop') {
    return (
      <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
        <defs>
          <linearGradient id={`vshop_${uid}`} x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#BEA9DA" />
            <stop offset="100%" stopColor="#8E76B0" />
          </linearGradient>
        </defs>
        <rect x="17" y="22" width="30" height="31" rx="9" fill={`url(#vshop_${uid})`} />
        <rect x="25" y="13" width="14" height="9" rx="3" fill="#FFFFFF" />
        <circle cx="32" cy="38" r="7" fill="#FFF7E2" />
        <circle cx="32" cy="38" r="3" fill="#8E76B0" />
      </svg>
    );
  }

  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id={`vleaf_${uid}`} x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#85D2A2" />
          <stop offset="100%" stopColor="#55A674" />
        </linearGradient>
      </defs>
      <rect x="12" y="16" width="40" height="5.5" rx="2.7" fill={`url(#vleaf_${uid})`} />
      <rect x="17" y="25" width="30" height="4" rx="2" fill="#9EDBB4" />
      <rect x="20" y="21" width="5" height="31" rx="2.5" fill={`url(#vleaf_${uid})`} />
      <rect x="39" y="21" width="5" height="31" rx="2.5" fill={`url(#vleaf_${uid})`} />
    </svg>
  );
}

function computeDistrictSmartFraming(
  dist: MapDistrictLayout,
  vp: { width: number; height: number },
  minZoomVal: number,
  unlockedSet: ReadonlySet<string>,
  venuesList: readonly VenueDef[]
): { centerU: number; centerV: number; targetRelZoom: number } {
  const alphaById = new Map(venuesList.filter(isAlphaActiveVenue).map((v) => [v.id, v]));
  const candidateIds = dist.venueIds.filter((vid) => {
    const anchor = MAP_LAYOUT.venues[vid];
    const vDef = alphaById.get(vid);
    if (!anchor || !vDef) return false;
    if (unlockedSet.has(vid)) return true;
    return vDef.accessTier !== 'private';
  });
  const activeIds =
    candidateIds.length > 0
      ? candidateIds
      : dist.venueIds.filter((vid) => Boolean(MAP_LAYOUT.venues[vid] && alphaById.has(vid)));

  if (activeIds.length === 0) {
    return {
      centerU: dist.center[0],
      centerV: dist.center[1],
      targetRelZoom: clampNumber(dist.focusZoomRel, 1.8, 3.35),
    };
  }

  const us: number[] = [];
  const vs: number[] = [];
  for (const vid of activeIds) {
    const a = MAP_LAYOUT.venues[vid];
    if (!a) continue;
    us.push(a.pinU, a.holoBox[0], a.holoBox[0] + a.holoBox[2]);
    vs.push(a.pinV, a.holoBox[1], a.holoBox[1] + a.holoBox[3]);
  }

  const minU = Math.min(...us) - 1.6;
  const maxU = Math.max(...us) + 1.6;
  const minV = Math.min(...vs) - 1.4;
  const maxV = Math.max(...vs) + 1.4;

  const centerU = (minU + maxU) * 0.5;
  const centerV = (minV + maxV) * 0.5;
  const spanW = Math.max(110, ((maxU - minU) / 100) * DIORAMA_W);
  const spanH = Math.max(130, ((maxV - minV) / 100) * DIORAMA_H);
  const availW = Math.max(160, vp.width - 96);
  const availH = Math.max(220, vp.height - 204);
  const fitZoom = Math.min(availW / spanW, availH / spanH);
  const targetRelZoom = clampNumber(fitZoom / Math.max(0.0001, minZoomVal), 2.05, 2.55);

  return { centerU, centerV, targetRelZoom };
}

function resolveVenueGlyph(venueId: string): PinGlyphKind {
  if (venueId.includes('sento') || venueId.includes('bath') || venueId.includes('sauna') || venueId.includes('onsen')) {
    return 'bath';
  }
  if (venueId.includes('cafe') || venueId.includes('yakiniku') || venueId.includes('kitchen') || venueId.includes('yokocho')) {
    return 'cafe';
  }
  if (venueId.includes('lounge') || venueId.includes('club') || venueId.includes('hotel') || venueId.includes('darkroom') || venueId.includes('cinema')) {
    return 'lounge';
  }
  if (venueId.includes('gym') || venueId.includes('locker') || venueId.includes('track') || venueId.includes('cage') || venueId.includes('lodge')) {
    return 'gym';
  }
  if (venueId.includes('boutique') || venueId.includes('salon') || venueId.includes('tailor') || venueId.includes('shop') || venueId.includes('pharmacy')) {
    return 'shop';
  }
  if (venueId.includes('shrine') || venueId.includes('greenhouse') || venueId.includes('plaza') || venueId.includes('promenade') || venueId.includes('bridge')) {
    return 'leaf';
  }
  return 'home';
}

function VenuePinGlyphSvg({ kind, color }: { kind: PinGlyphKind; color: string }): ReactElement {
  switch (kind) {
    case 'bath':
      return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M5 13h14v2a5 5 0 0 1-5 5h-4a5 5 0 0 1-5-5v-2Z" fill={color} />
          <path d="M9 5.5c-.8 1-.8 2 0 3M12 4.5c-.8 1-.8 2 0 3M15 5.5c-.8 1-.8 2 0 3" stroke={color} strokeWidth="1.9" strokeLinecap="round" />
        </svg>
      );
    case 'cafe':
      return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M5 9h10v5a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4V9Z" fill={color} />
          <path d="M15 10.5h2.2a1.8 1.8 0 0 1 0 3.6H15" stroke={color} strokeWidth="1.9" />
        </svg>
      );
    case 'lounge':
      return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M5.5 6h13L12 13.5 5.5 6Z" fill={color} />
          <path d="M12 13.5V19M8.5 19h7" stroke={color} strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
    case 'gym':
      return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M4.5 9.5v5M7.5 8v8M16.5 8v8M19.5 9.5v5M7.5 12h9" stroke={color} strokeWidth="2.1" strokeLinecap="round" />
        </svg>
      );
    case 'shop':
      return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M6.5 9h11l-1 10h-9l-1-10Z" fill={color} opacity="0.92" />
          <path d="M9.5 9V7.2a2.5 2.5 0 0 1 5 0V9" stroke={color} strokeWidth="1.9" />
        </svg>
      );
    case 'leaf':
      return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M18.5 5.5C11 6 6.5 10.5 6.5 17.5c6.5 0 11.5-4.5 12-12Z" fill={color} />
          <path d="M6 18.5c2.8-2.8 5.5-5.2 9-7.5" stroke="#FFFFFF" strokeWidth="1.5" strokeLinecap="round" opacity="0.7" />
        </svg>
      );
    default:
      return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M4.5 11.5 12 5l7.5 6.5V19h-5v-4.5h-5V19h-5v-7.5Z" fill={color} />
        </svg>
      );
  }
}

const VENUE_TYPE_GRADIENTS: Readonly<
  Record<
    PinGlyphKind,
    { readonly activeFrom: string; readonly activeTo: string; readonly softFrom: string; readonly softTo: string }
  >
> = {
  bath: { activeFrom: '#74D2B3', activeTo: '#47A384', softFrom: '#F5FDFA', softTo: '#D7F3E8' },
  cafe: { activeFrom: '#F7C87D', activeTo: '#DC924B', softFrom: '#FFFDF8', softTo: '#FDE8C9' },
  lounge: { activeFrom: '#F59CAE', activeTo: '#D3677E', softFrom: '#FFF9FB', softTo: '#FCDEE5' },
  gym: { activeFrom: '#77CAE0', activeTo: '#4FA3BA', softFrom: '#F7FCFE', softTo: '#D8F0F7' },
  shop: { activeFrom: '#BCA6DA', activeTo: '#8C72B0', softFrom: '#FCFAFF', softTo: '#E9DFF6' },
  leaf: { activeFrom: '#84CE9F', activeTo: '#52A170', softFrom: '#F7FCF9', softTo: '#DCF2E3' },
  home: { activeFrom: '#7EC8DA', activeTo: '#4E9CB2', softFrom: '#F7FCFD', softTo: '#DAEEF4' },
};

const DISTRICT_CARD_THEMES: Readonly<
  Record<
    string,
    {
      readonly cardGradient: string;
      readonly activeBorder: string;
      readonly glowRgba: string;
      readonly inkHex: string;
      readonly countBg: string;
      readonly watermarkHex: string;
    }
  >
> = {
  RURAL: {
    cardGradient: 'linear-gradient(135deg, #F5FCF7 0%, #D9F1E1 100%)',
    activeBorder: '#55A674',
    glowRgba: 'rgba(85, 166, 116, 0.24)',
    inkHex: '#254733',
    countBg: 'rgba(85, 166, 116, 0.16)',
    watermarkHex: '#55A674',
  },
  NEON: {
    cardGradient: 'linear-gradient(135deg, #FFF7F9 0%, #FBDDE4 100%)',
    activeBorder: '#DA6C80',
    glowRgba: 'rgba(218, 108, 128, 0.24)',
    inkHex: '#562934',
    countBg: 'rgba(218, 108, 128, 0.16)',
    watermarkHex: '#DA6C80',
  },
  SUMIDA: {
    cardGradient: 'linear-gradient(135deg, #F5FCFE 0%, #D7EFF6 100%)',
    activeBorder: '#52A7BC',
    glowRgba: 'rgba(82, 167, 188, 0.24)',
    inkHex: '#234752',
    countBg: 'rgba(82, 167, 188, 0.16)',
    watermarkHex: '#52A7BC',
  },
  PARK: {
    cardGradient: 'linear-gradient(135deg, #F4FCF9 0%, #D4F1E5 100%)',
    activeBorder: '#50AD8D',
    glowRgba: 'rgba(80, 173, 141, 0.24)',
    inkHex: '#224A3C',
    countBg: 'rgba(80, 173, 141, 0.16)',
    watermarkHex: '#50AD8D',
  },
  HILLS: {
    cardGradient: 'linear-gradient(135deg, #FAF8FE 0%, #E7DDF5 100%)',
    activeBorder: '#8E76B0',
    glowRgba: 'rgba(142, 118, 176, 0.24)',
    inkHex: '#3B2F4D',
    countBg: 'rgba(142, 118, 176, 0.16)',
    watermarkHex: '#8E76B0',
  },
  GINZA: {
    cardGradient: 'linear-gradient(135deg, #FFFBF3 0%, #FCE7C5 100%)',
    activeBorder: '#DE964D',
    glowRgba: 'rgba(222, 150, 77, 0.26)',
    inkHex: '#57391B',
    countBg: 'rgba(222, 150, 77, 0.16)',
    watermarkHex: '#DE964D',
  },
  BEACH: {
    cardGradient: 'linear-gradient(135deg, #F5FCFD 0%, #D8EFF4 100%)',
    activeBorder: '#54A1B6',
    glowRgba: 'rgba(84, 161, 182, 0.24)',
    inkHex: '#23444E',
    countBg: 'rgba(84, 161, 182, 0.16)',
    watermarkHex: '#54A1B6',
  },
  CBD: {
    cardGradient: 'linear-gradient(135deg, #F5FBFD 0%, #D9ECF2 100%)',
    activeBorder: '#5793A6',
    glowRgba: 'rgba(87, 147, 166, 0.24)',
    inkHex: '#253F48',
    countBg: 'rgba(87, 147, 166, 0.16)',
    watermarkHex: '#5793A6',
  },
  OPERA: {
    cardGradient: 'linear-gradient(135deg, #FEF8FA 0%, #F5DDE4 100%)',
    activeBorder: '#C27B8E',
    glowRgba: 'rgba(194, 123, 142, 0.24)',
    inkHex: '#4E2C37',
    countBg: 'rgba(194, 123, 142, 0.16)',
    watermarkHex: '#C27B8E',
  },
  PORT: {
    cardGradient: 'linear-gradient(135deg, #F6FAFC 0%, #DEEAF0 100%)',
    activeBorder: '#68909E',
    glowRgba: 'rgba(104, 144, 158, 0.24)',
    inkHex: '#2B3E46',
    countBg: 'rgba(104, 144, 158, 0.16)',
    watermarkHex: '#68909E',
  },
};

function DistrictWatermarkSvg({ code, color }: { code: string; color: string }): ReactElement {
  return (
    <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      {code === 'GINZA' ? (
        <>
          <path d="M5 20V8.5l5-2.5V20H5Z" fill={color} fillOpacity="0.92" />
          <path d="M12 20V5l7 3v12h-7Z" fill={color} fillOpacity="0.65" />
          <path d="M15.5 2.5v3" stroke={color} strokeWidth="1.6" strokeLinecap="round" />
        </>
      ) : code === 'RURAL' ? (
        <>
          <path d="M3 18.5 9.5 8l4 6 3-4.2 4.5 8.7H3Z" fill={color} fillOpacity="0.90" />
          <circle cx="17" cy="6.5" r="2.1" fill={color} fillOpacity="0.72" />
        </>
      ) : code === 'NEON' ? (
        <>
          <rect x="6" y="4.5" width="12" height="13" rx="2.5" stroke={color} strokeWidth="2" />
          <path d="M9.5 9h5M9.5 13h5M8 20h8" stroke={color} strokeWidth="2" strokeLinecap="round" />
        </>
      ) : code === 'SUMIDA' ? (
        <>
          <path d="M4 15.5c2-1.8 4-1.8 6 0s4 1.8 6 0 4-1.8 4 0" stroke={color} strokeWidth="2.1" strokeLinecap="round" />
          <path d="M5 11.5h14M7 11.5a5 5 0 0 1 10 0" stroke={color} strokeWidth="1.9" strokeLinecap="round" />
          <path d="M12 4.5V6.5" stroke={color} strokeWidth="1.8" strokeLinecap="round" />
        </>
      ) : code === 'PARK' ? (
        <>
          <circle cx="9.5" cy="9.5" r="4.5" fill={color} fillOpacity="0.92" />
          <circle cx="15" cy="11" r="3.6" fill={color} fillOpacity="0.68" />
          <path d="M9.5 14v5.5M15 14.6v4.9" stroke={color} strokeWidth="1.9" strokeLinecap="round" />
        </>
      ) : code === 'HILLS' ? (
        <path d="M12 3.8 14 9l5.5.8-4 3.8.9 5.4-4.4-2.4-4.4 2.4.9-5.4-4-3.8L10 9l2-5.2Z" fill={color} fillOpacity="0.92" />
      ) : code === 'BEACH' ? (
        <>
          <circle cx="15.5" cy="7.5" r="3" fill={color} fillOpacity="0.88" />
          <path d="M3.5 15.5c2.2-1.7 4.4-1.7 6.6 0s4.4 1.7 6.6 0 3.2-1.2 3.8-.5" stroke={color} strokeWidth="2" strokeLinecap="round" />
        </>
      ) : code === 'CBD' ? (
        <>
          <rect x="5" y="7" width="5.5" height="12.5" rx="1" fill={color} fillOpacity="0.72" />
          <rect x="12" y="4" width="7" height="15.5" rx="1" fill={color} fillOpacity="0.94" />
        </>
      ) : code === 'OPERA' ? (
        <>
          <path d="M5 17c1.2-6 4.5-10 9.5-11-1.5 4-1 7.8 1.5 11H5Z" fill={color} fillOpacity="0.92" />
          <path d="M13 17c1-3.8 3.2-6.5 6.2-7.5-.7 2.8-.4 5.2.8 7.5h-7Z" fill={color} fillOpacity="0.68" />
        </>
      ) : (
        <>
          <path d="M12 4.5v11.5M9 8h6M5.5 14a6.5 6.5 0 0 0 13 0" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="12" cy="4.5" r="1.5" fill={color} />
        </>
      )}
    </svg>
  );
}

interface VenueShowcaseCardProps {
  venue: VenueDef;
  district: MapDistrictLayout | undefined;
  anchor: MapVenueAnchor | null;
  isUnlocked: boolean;
  isHere: boolean;
  isOpenNow: boolean;
  openMin: number;
  closeMin: number;
  presentNpcs: DebugPlaceholderSlot[];
  zones: readonly VenueDef['zones'][number][];
  activeZoneId: string;
  transitModeIcon: 'walk' | 'train';
  transitMinutes: number;
  transitAvailable: boolean;
  taxiMinutes: number;
  taxiFare: number;
  cash: number;
  isTravelling: boolean;
  onSelectZone: (zoneId: string) => void;
  onMoveVenue: (useTaxi: boolean) => void;
  onClose: () => void;
}

/**
 * Custom Bespoke Gradient Venue Showcase Card with Availability Dot, In-Venue NPC Avatars,
 * and Mysterious `？？？ / 暫未對你開放` presentation for locked areas.
 */
function VenueMapShowcaseCard({
  venue,
  district,
  anchor,
  isUnlocked,
  isHere,
  isOpenNow,
  openMin,
  closeMin,
  presentNpcs,
  zones,
  activeZoneId,
  transitModeIcon,
  transitMinutes,
  transitAvailable,
  taxiMinutes,
  taxiFare,
  cash,
  isTravelling,
  onSelectZone,
  onMoveVenue,
  onClose,
}: VenueShowcaseCardProps): ReactElement {
  const uid = useId().replace(/:/g, '');
  const glyphKind = resolveVenueGlyph(venue.id);
  const theme = VENUE_SHOWCASE_THEMES[glyphKind];

  let cropStyle: { backgroundImage?: string; backgroundPosition?: string; backgroundSize?: string } = {};
  if (district && anchor) {
    const [rx, ry, rw, rh] = district.l2RectPct;
    const localU = clampNumber(((anchor.u - rx) / Math.max(0.01, rw)) * 100, 12, 88);
    const localV = clampNumber(((anchor.v - ry) / Math.max(0.01, rh)) * 100, 12, 88);
    cropStyle = {
      backgroundImage: `url(${district.l2PlaceholderUrl})`,
      backgroundPosition: `${localU.toFixed(1)}% ${localV.toFixed(1)}%`,
      backgroundSize: '360%',
    };
  }

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      className="nagi-pop-in absolute bottom-3 left-3 right-3 z-30 rounded-[24px] p-3 border overflow-hidden space-y-2.5"
      style={{
        background: isUnlocked
          ? theme.cardGradient
          : 'linear-gradient(150deg, rgba(244, 246, 252, 0.96) 0%, rgba(226, 232, 244, 0.95) 100%)',
        backdropFilter: 'blur(20px)',
        WebkitBackdropFilter: 'blur(20px)',
        borderColor: 'rgba(255, 255, 255, 0.96)',
        boxShadow: isUnlocked
          ? `0 18px 38px ${theme.glowRgba}, 0 6px 16px rgba(43, 58, 66, 0.12), inset 0 1px 0 rgba(255, 255, 255, 0.95)`
          : '0 18px 38px rgba(124, 140, 174, 0.20), 0 6px 16px rgba(43, 58, 66, 0.10)',
      }}
    >
      {/* Top-Right Decorative Pastel Cloud/Wave Backdrop */}
      <svg
        viewBox="0 0 180 70"
        fill="none"
        aria-hidden="true"
        className="absolute top-0 right-0 w-44 h-16 pointer-events-none opacity-60"
      >
        <defs>
          <linearGradient id={`vcard_wave_${uid}`} x1="0" y1="0" x2="180" y2="70" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.58" />
            <stop offset="100%" stopColor={isUnlocked ? theme.accentHex : '#9AA8C4'} stopOpacity="0.12" />
          </linearGradient>
        </defs>
        <path
          d="M42 0h138v62c-26-8-46 6-72-2-22-7-42-28-66-60Z"
          fill={`url(#vcard_wave_${uid})`}
        />
      </svg>

      <div className="relative z-10 flex items-center gap-3">
        {/* Custom SVG Emblem Showcase Pod */}
        <div
          className="relative w-[82px] h-[82px] shrink-0 rounded-[20px] overflow-hidden flex items-center justify-center border select-none"
          style={{
            background: isUnlocked
              ? theme.podGradient
              : 'linear-gradient(155deg, #F6F8FC 0%, #E1E7F4 100%)',
            borderColor: 'rgba(255, 255, 255, 0.98)',
            boxShadow: isUnlocked
              ? `0 10px 22px ${theme.glowRgba}, inset 0 1px 0 rgba(255,255,255,0.95)`
              : '0 8px 18px rgba(130, 144, 176, 0.16)',
          }}
        >
          {cropStyle.backgroundImage && (
            <div
              aria-hidden="true"
              className="absolute inset-0 pointer-events-none bg-no-repeat"
              style={{
                ...cropStyle,
                opacity: isUnlocked ? 0.34 : 0.18,
              }}
            />
          )}
          <div
            aria-hidden="true"
            className="absolute inset-0 pointer-events-none"
            style={{
              background: 'linear-gradient(180deg, rgba(255,255,255,0.22) 0%, rgba(255,255,255,0.72) 100%)',
            }}
          />

          <div className="relative z-10 nagi-item-levitate pointer-events-none">
            <VenueCustomIllustrationSvg
              venueId={venue.id}
              glyphKind={glyphKind}
              isUnlocked={isUnlocked}
              size={58}
            />
          </div>

          {/* Top-Right Availability Status Dot inside Card Pod */}
          <span
            aria-hidden="true"
            className="absolute top-1.5 right-1.5 z-20 w-2.5 h-2.5 rounded-full border border-white shadow-xs"
            style={{
              backgroundColor: !isUnlocked ? '#A3B1C6' : isOpenNow ? '#4EC198' : '#F4B97A',
            }}
          />
        </div>

        {/* Venue Header, Status Meta & Present Character Preview */}
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-start justify-between gap-1.5">
            <div className="min-w-0">
              <div className="text-[15.5px] font-extrabold truncate tracking-tight" style={{ color: 'var(--nagi-ink)' }}>
                {isUnlocked ? venue.name : '？？？'}
              </div>
              <div className="mt-1 flex items-center gap-1 flex-wrap">
                {district && (
                  <span
                    className="px-2 py-0.5 rounded-full text-[9.5px] font-bold"
                    style={{
                      backgroundColor: isUnlocked ? theme.badgeBg : 'rgba(130, 144, 176, 0.14)',
                      color: isUnlocked ? theme.badgeInk : '#5E6E8A',
                    }}
                  >
                    {district.shortLabel}
                  </span>
                )}
                {isUnlocked && isHere && (
                  <span
                    className="px-2 py-0.5 rounded-full text-[9.5px] font-bold"
                    style={{ backgroundColor: '#FFFFFF', color: '#46A685' }}
                  >
                    目前所在
                  </span>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="關閉"
              className="w-7 h-7 rounded-full flex items-center justify-center bg-white/75 hover:bg-white cursor-pointer shrink-0 transition border border-white/90"
              style={{ color: 'var(--nagi-ink-muted)' }}
            >
              <CloseIcon size={13} />
            </button>
          </div>

          {isUnlocked ? (
            <div className="flex items-center justify-between gap-2 pt-0.5">
              <div className="flex items-center gap-2 text-[11px] font-bold whitespace-nowrap min-w-0">
                <span
                  className="inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                  style={{ color: isOpenNow ? '#3D9C7A' : '#D46674' }}
                >
                  <span
                    className="w-1.5 h-1.5 rounded-full shrink-0"
                    style={{ backgroundColor: isOpenNow ? '#4EC198' : '#EC8D94' }}
                  />
                  {isOpenNow ? '營業開放' : '非開放時段'}
                </span>
                <span className="tabular-nums whitespace-nowrap shrink-0" style={{ color: 'var(--nagi-ink-secondary)' }}>
                  {fmtOpenWindow(openMin, closeMin)}
                </span>
              </div>

              {presentNpcs.length > 0 && (
                <div className="flex items-center -space-x-1.5 shrink-0">
                  {presentNpcs.slice(0, 3).map((npc) => (
                    <ChibiHeadSticker
                      key={npc.slotKey}
                      src={npc.isoUrl}
                      alt={npc.displayName}
                      title={npc.displayName}
                      size={30}
                    />
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="pt-1">
              <span
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border border-white"
                style={{
                  backgroundColor: 'rgba(255, 255, 255, 0.78)',
                  color: '#5E6E8A',
                }}
              >
                <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: '#9AA8C4' }} />
                暫未對你開放
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Zone Switcher / Transit Buttons (Only when Unlocked) */}
      {isUnlocked && (
        isHere ? (
          <div className="relative z-10 flex flex-wrap gap-1.5">
            {zones.slice(0, 4).map((z) => {
              const activeZone = activeZoneId === z.id;
              return (
                <button
                  key={z.id}
                  type="button"
                  disabled={activeZone}
                  onClick={() => onSelectZone(z.id)}
                  className="px-2.5 py-1 rounded-full text-[11px] font-bold transition cursor-pointer disabled:cursor-default border"
                  style={{
                    background: activeZone ? theme.buttonGradient : 'rgba(255, 255, 255, 0.80)',
                    borderColor: activeZone ? 'rgba(255,255,255,0.88)' : 'rgba(255,255,255,0.92)',
                    color: activeZone ? '#FFFFFF' : 'var(--nagi-ink-secondary)',
                  }}
                >
                  {z.label}
                </button>
              );
            })}
          </div>
        ) : (
          <div className="relative z-10 grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={isTravelling || !isOpenNow || !transitAvailable}
              onClick={() => onMoveVenue(false)}
              className="py-2 px-3 rounded-full text-[12px] font-bold flex items-center justify-center gap-1.5 border cursor-pointer transition hover:bg-white active:scale-[0.98] disabled:opacity-45 disabled:saturate-50"
              style={{
                backgroundColor: 'rgba(255, 255, 255, 0.84)',
                borderColor: 'rgba(255, 255, 255, 0.98)',
                color: 'var(--nagi-ink)',
              }}
            >
              <TransitSvg kind={transitModeIcon} size={14} />
              <span>
                {transitModeIcon === 'walk' ? '步行' : '電車'} {transitMinutes}m
              </span>
            </button>

            <button
              type="button"
              disabled={isTravelling || !isOpenNow || cash < taxiFare}
              onClick={() => onMoveVenue(true)}
              className="py-2 px-3 rounded-full text-[12px] font-extrabold text-white flex items-center justify-center gap-1.5 border cursor-pointer transition hover:brightness-105 active:scale-[0.98] disabled:opacity-45 disabled:saturate-50"
              style={{
                background: theme.buttonGradient,
                borderColor: 'rgba(255, 255, 255, 0.85)',
                boxShadow: `0 6px 14px ${theme.glowRgba}`,
              }}
            >
              <TransitSvg kind="taxi" size={14} />
              <span>
                計程車 {taxiMinutes}m · ¥{taxiFare}
              </span>
            </button>
          </div>
        )
      )}
    </div>
  );
}

/**
 * Seamless Dual-LOD SketchUp Maquette City Map (`L0` 全局 <-> `L2` 局部).
 * - Continuous single camera transform (`translate3d` + cubic-out `rAF` zoom/pan transitions).
 * - Crossfades L2 Z01-Z10 crops smoothly over `city_l0_su.webp` with 1x screen-space vectors & pins.
 * - Strictly driven by `registry/map-layout.json` & `registry/venues.json`; spoiler-safe on locked private venues.
 */
export function TokyoCityMapCanvas({
  state,
  registries,
  onDispatch,
  focusVenueId = null,
  focusNonce = 0,
  compact: _compact = false,
  onCloseModal,
  onTravelComplete,
}: {
  state: GameState;
  registries: RegistryBundle;
  onDispatch: (action: GameAction) => void;
  focusVenueId?: string | null;
  focusNonce?: number;
  compact?: boolean;
  onCloseModal?: () => void;
  onTravelComplete?: () => void;
}): ReactElement {
  const containerRef = useRef<HTMLDivElement>(null);
  const [viewport, setViewport] = useState<{ width: number; height: number }>(DEFAULT_VIEWPORT);

  const minZoom = useMemo(
    () => Number(Math.max(viewport.width / DIORAMA_W, viewport.height / DIORAMA_H).toFixed(4)),
    [viewport.width, viewport.height]
  );
  const maxZoom = useMemo(() => minZoom * MAX_REL_ZOOM, [minZoom]);

  const [zoom, setZoom] = useState<number>(() =>
    Number(Math.max(DEFAULT_VIEWPORT.width / DIORAMA_W, DEFAULT_VIEWPORT.height / DIORAMA_H).toFixed(4))
  );
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [hoveredDistrictId, setHoveredDistrictId] = useState<string | null>(null);
  const [previewDistrictId, setPreviewDistrictId] = useState<string | null>(null);
  const [activeDistrictId, setActiveDistrictId] = useState<string | null>(null);
  const [selectedVenueId, setSelectedVenueId] = useState<string | null>(focusVenueId ?? null);
  const worldLayerRef = useRef<HTMLDivElement | null>(null);
  const [activeTravel, setActiveTravel] = useState<{
    venue: VenueDef;
    useTaxi: boolean;
    pointsUv: readonly (readonly [number, number])[];
    progress: number;
  } | null>(null);

  const unlockedSet = useMemo(() => new Set(state.unlockedVenues), [state.unlockedVenues]);
  const alphaVenueById = useMemo(
    () => new Map(registries.venues.venues.filter(isAlphaActiveVenue).map((v) => [v.id, v])),
    [registries.venues.venues]
  );

  const zoomRef = useRef<number>(zoom);
  zoomRef.current = zoom;
  const panRef = useRef<{ x: number; y: number }>(pan);
  panRef.current = pan;
  const viewportRef = useRef(viewport);
  viewportRef.current = viewport;
  const minZoomRef = useRef<number>(minZoom);
  minZoomRef.current = minZoom;

  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchDistRef = useRef<number | null>(null);
  const pinchMidRef = useRef<{ x: number; y: number } | null>(null);
  const wasPinchingRef = useRef<boolean>(false);
  const dragDistRef = useRef<number>(0);
  const hasInteractedRef = useRef<boolean>(Boolean(focusVenueId));
  const animFrameRef = useRef<number | null>(null);
  const panRafRef = useRef<number | null>(null);
  const travelRafRef = useRef<number | null>(null);
  const travelFinishTimerRef = useRef<number | null>(null);
  const wheelSpringRef = useRef<{
    active: boolean;
    clearSelection: boolean;
    targetZoom: number;
    targetPanX: number;
    targetPanY: number;
    velZoom: number;
    velPanX: number;
    velPanY: number;
    lastTs: number;
    rafId: number | null;
  }>({
    active: false,
    clearSelection: false,
    targetZoom: zoom,
    targetPanX: 0,
    targetPanY: 0,
    velZoom: 0,
    velPanX: 0,
    velPanY: 0,
    lastTs: 0,
    rafId: null,
  });

  const applyMatrixTransform = useCallback((panX: number, panY: number, z: number) => {
    const el = worldLayerRef.current;
    if (el) {
      const s = z.toFixed(5);
      el.style.transform = `matrix3d(${s}, 0, 0, 0, 0, ${s}, 0, 0, 0, 0, 1, 0, ${panX.toFixed(2)}, ${panY.toFixed(2)}, 0, 1)`;
    }
  }, []);

  const stopWheelSpring = useCallback(() => {
    const ws = wheelSpringRef.current;
    ws.active = false;
    ws.velZoom = 0;
    ws.velPanX = 0;
    ws.velPanY = 0;
    if (ws.rafId !== null) {
      window.cancelAnimationFrame(ws.rafId);
      ws.rafId = null;
    }
  }, []);

  const stopAnimation = useCallback(() => {
    stopWheelSpring();
    if (animFrameRef.current !== null) {
      window.cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
    if (panRafRef.current !== null) {
      window.cancelAnimationFrame(panRafRef.current);
      panRafRef.current = null;
    }
  }, [stopWheelSpring]);

  useEffect(() => {
    return () => {
      if (travelRafRef.current !== null) window.cancelAnimationFrame(travelRafRef.current);
      if (travelFinishTimerRef.current !== null) window.clearTimeout(travelFinishTimerRef.current);
    };
  }, []);

  const clampPan = useCallback((rawX: number, rawY: number, targetZoom: number) => {
    const vp = viewportRef.current;
    const deadzone = 0.5;
    const worldW = DIORAMA_W * targetZoom;
    const worldH = DIORAMA_H * targetZoom;
    const maxPanX = worldW <= vp.width ? 0 : (worldW - vp.width) * 0.5;
    const maxPanY = worldH <= vp.height ? 0 : (worldH - vp.height) * 0.5;
    return {
      x: maxPanX <= deadzone ? 0 : clampNumber(rawX, -maxPanX, maxPanX),
      y: maxPanY <= deadzone ? 0 : clampNumber(rawY, -maxPanY, maxPanY),
    };
  }, []);

  const animateToView = useCallback(
    (targetZoomRaw: number, rawPanX: number, rawPanY: number, durationMs = 340) => {
      stopAnimation();
      const targetZoom = Number(
        clampNumber(targetZoomRaw, minZoomRef.current, minZoomRef.current * MAX_REL_ZOOM).toFixed(4)
      );
      const targetPan = clampPan(rawPanX, rawPanY, targetZoom);
      const startZoom = zoomRef.current;
      const startPan = panRef.current;
      if (
        Math.abs(targetZoom - startZoom) < 0.0005 &&
        Math.hypot(targetPan.x - startPan.x, targetPan.y - startPan.y) < 1
      ) {
        return;
      }
      const startTime = performance.now();

      const step = (now: number) => {
        const t = Math.min(1, (now - startTime) / durationMs);
        const ease = 1 - Math.pow(1 - t, 4);
        const nextZoom = startZoom + (targetZoom - startZoom) * ease;
        const nextX = startPan.x + (targetPan.x - startPan.x) * ease;
        const nextY = startPan.y + (targetPan.y - startPan.y) * ease;
        const clamped = clampPan(nextX, nextY, nextZoom);
        zoomRef.current = nextZoom;
        panRef.current = clamped;
        applyMatrixTransform(clamped.x, clamped.y, nextZoom);
        setZoom(nextZoom);
        setPan(clamped);
        if (t < 1) {
          animFrameRef.current = window.requestAnimationFrame(step);
        } else {
          animFrameRef.current = null;
        }
      };

      animFrameRef.current = window.requestAnimationFrame(step);
    },
    [applyMatrixTransform, clampPan, stopAnimation]
  );

  // Measure untransformed layout box (clientWidth/clientHeight) so Phone scale transitions never corrupt minZoom
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateSize = () => {
      const w = el.clientWidth || el.getBoundingClientRect().width;
      const h = el.clientHeight || el.getBoundingClientRect().height;
      if (w <= 16 || h <= 16) return;
      const nextVp = { width: w, height: h };
      viewportRef.current = nextVp;
      setViewport(nextVp);
      const nextMin = Number(Math.max(w / DIORAMA_W, h / DIORAMA_H).toFixed(4));
      minZoomRef.current = nextMin;
      setZoom((prevZoom) => {
        const nextMax = nextMin * MAX_REL_ZOOM;
        const nextZoom = !hasInteractedRef.current ? nextMin : clampNumber(prevZoom, nextMin, nextMax);
        zoomRef.current = nextZoom;
        const maxPanX = Math.max(0, (DIORAMA_W * nextZoom - w) / 2);
        const maxPanY = Math.max(0, (DIORAMA_H * nextZoom - h) / 2);
        setPan((prevPan) => {
          const nextPan = !hasInteractedRef.current
            ? { x: 0, y: 0 }
            : {
                x: clampNumber(prevPan.x, -maxPanX, maxPanX),
                y: clampNumber(prevPan.y, -maxPanY, maxPanY),
              };
          panRef.current = nextPan;
          return nextPan;
        });
        return nextZoom;
      });
    };

    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => {
      ro.disconnect();
      stopAnimation();
    };
  }, [stopAnimation]);

  const focusMapCoord = useCallback(
    (uPct: number, vPct: number, targetRelZoom: number, verticalBiasRatio = 0.46) => {
      hasInteractedRef.current = true;
      const vp = viewportRef.current;
      const targetZoom = minZoomRef.current * targetRelZoom;
      const worldOffsetX = ((uPct / 100 - 0.5) * DIORAMA_W) * targetZoom;
      const worldOffsetY = ((vPct / 100 - 0.5) * DIORAMA_H) * targetZoom;
      const rawPanX = -worldOffsetX;
      const rawPanY = (verticalBiasRatio - 0.5) * vp.height - worldOffsetY;
      animateToView(targetZoom, rawPanX, rawPanY, 320);
    },
    [animateToView]
  );

  const focusDistrict = useCallback(
    (dist: MapDistrictLayout) => {
      setPreviewDistrictId(null);
      setActiveDistrictId(dist.id);
      setSelectedVenueId(null);
      const { centerU, centerV, targetRelZoom } = computeDistrictSmartFraming(
        dist,
        viewportRef.current,
        minZoomRef.current,
        unlockedSet,
        registries.venues.venues
      );
      focusMapCoord(centerU, centerV, targetRelZoom, 0.535);
    },
    [focusMapCoord, registries.venues.venues, unlockedSet]
  );

  const resetToOverview = useCallback(() => {
    hasInteractedRef.current = false;
    setPreviewDistrictId(null);
    setActiveDistrictId(null);
    setSelectedVenueId(null);
    animateToView(minZoomRef.current, 0, 0, 320);
  }, [animateToView]);

  // Auto-fly smoothly to `focusVenueId` when triggered by TimeHintBanner Enter-target logo
  useEffect(() => {
    if (!focusVenueId || !alphaVenueById.has(focusVenueId)) return;
    const anchor = MAP_LAYOUT.venues[focusVenueId];
    const dist = MAP_LAYOUT.districts.find((d) => d.venueIds.includes(focusVenueId));
    setSelectedVenueId(focusVenueId);
    if (dist) setActiveDistrictId(dist.id);
    if (anchor) {
      focusMapCoord(anchor.pinU, anchor.pinV, SCALE_L1A_REL, 0.36);
    } else if (dist) {
      const framing = computeDistrictSmartFraming(
        dist,
        viewportRef.current,
        minZoomRef.current,
        unlockedSet,
        registries.venues.venues
      );
      focusMapCoord(framing.centerU, framing.centerV, framing.targetRelZoom, 0.535);
    }
  }, [alphaVenueById, focusVenueId, focusNonce, focusMapCoord, registries.venues.venues, unlockedSet]);

  const snapTimerRef = useRef<number | null>(null);

  const clearSnapTimer = useCallback(() => {
    if (snapTimerRef.current !== null) {
      window.clearTimeout(snapTimerRef.current);
      snapTimerRef.current = null;
    }
  }, []);

  const snapToNearestScale = useCallback(() => {
    const minZ = minZoomRef.current;
    const curZ = zoomRef.current;
    const rel = curZ / Math.max(0.0001, minZ);
    // L1b (rel >= SCALE_L1B_MIN_REL) is free custom zoom for appreciation only — do not snap
    if (rel >= SCALE_L1B_MIN_REL) return;

    let snapRel = SCALE_L1A_REL;
    if (rel < (SCALE_L0A_REL + SCALE_L0B_REL) * 0.5) {
      snapRel = SCALE_L0A_REL;
    } else if (rel < (SCALE_L0B_REL + SCALE_L1A_REL) * 0.5) {
      snapRel = SCALE_L0B_REL;
    }

    if (Math.abs(rel - snapRel) < 0.025) return;
    const targetZoom = minZ * snapRel;
    if (snapRel <= SCALE_L0A_REL + 0.01) {
      setActiveDistrictId(null);
      setSelectedVenueId(null);
      animateToView(targetZoom, 0, 0, 260);
      return;
    }
    const ratio = targetZoom / Math.max(0.0001, curZ);
    animateToView(targetZoom, panRef.current.x * ratio, panRef.current.y * ratio, 260);
  }, [animateToView]);

  // Continuous critically-damped spring wheel zooming anchored around cursor (`#2`)
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const ensureWheelSpringLoop = () => {
      const ws = wheelSpringRef.current;
      if (ws.rafId !== null) return;
      ws.lastTs = performance.now();
      const tick = (now: number) => {
        const dt = clampNumber((now - ws.lastTs) / 1000, 0.001, 0.05);
        ws.lastTs = now;
        if (ws.clearSelection) {
          ws.clearSelection = false;
          setActiveDistrictId(null);
          setSelectedVenueId(null);
          setPreviewDistrictId(null);
        }
        const resZ = stepCriticallyDampedSpring1D(
          zoomRef.current,
          ws.targetZoom,
          ws.velZoom,
          ZOOM_SPRING_SMOOTH_TIME_S,
          dt
        );
        const resX = stepCriticallyDampedSpring1D(
          panRef.current.x,
          ws.targetPanX,
          ws.velPanX,
          ZOOM_SPRING_SMOOTH_TIME_S,
          dt
        );
        const resY = stepCriticallyDampedSpring1D(
          panRef.current.y,
          ws.targetPanY,
          ws.velPanY,
          ZOOM_SPRING_SMOOTH_TIME_S,
          dt
        );
        ws.velZoom = resZ.velocity;
        ws.velPanX = resX.velocity;
        ws.velPanY = resY.velocity;
        const clampedZoom = clampNumber(resZ.value, minZoomRef.current, minZoomRef.current * MAX_REL_ZOOM);
        const clampedPan = clampPan(resX.value, resY.value, clampedZoom);
        zoomRef.current = clampedZoom;
        panRef.current = clampedPan;
        applyMatrixTransform(clampedPan.x, clampedPan.y, clampedZoom);
        setZoom(clampedZoom);
        setPan(clampedPan);

        const done =
          Math.abs(ws.targetZoom - clampedZoom) < 0.0008 &&
          Math.abs(ws.velZoom) < 0.003 &&
          Math.hypot(ws.targetPanX - clampedPan.x, ws.targetPanY - clampedPan.y) < 0.45;
        if (done) {
          const finalZ = clampNumber(ws.targetZoom, minZoomRef.current, minZoomRef.current * MAX_REL_ZOOM);
          const finalPan = clampPan(ws.targetPanX, ws.targetPanY, finalZ);
          zoomRef.current = finalZ;
          panRef.current = finalPan;
          applyMatrixTransform(finalPan.x, finalPan.y, finalZ);
          setZoom(finalZ);
          setPan(finalPan);
          ws.active = false;
          ws.velZoom = 0;
          ws.velPanX = 0;
          ws.velPanY = 0;
          ws.rafId = null;
          return;
        }
        ws.rafId = window.requestAnimationFrame(tick);
      };
      ws.rafId = window.requestAnimationFrame(tick);
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (Math.abs(e.deltaY) < 0.5) return;
      hasInteractedRef.current = true;
      if (animFrameRef.current !== null) {
        window.cancelAnimationFrame(animFrameRef.current);
        animFrameRef.current = null;
      }

      const ws = wheelSpringRef.current;
      const baseZ = ws.active ? ws.targetZoom : zoomRef.current;
      const baseX = ws.active ? ws.targetPanX : panRef.current.x;
      const baseY = ws.active ? ws.targetPanY : panRef.current.y;

      const deltaNorm = clampNumber(e.deltaY, -160, 160);
      const scaleMul = Math.exp(-deltaNorm * 0.0024);
      const minZ = minZoomRef.current;
      const maxZ = minZ * MAX_REL_ZOOM;
      const nextZoom = clampNumber(baseZ * scaleMul, minZ, maxZ);

      const rect = el.getBoundingClientRect();
      const dx = e.clientX - rect.left - rect.width * 0.5;
      const dy = e.clientY - rect.top - rect.height * 0.5;
      const ratio = nextZoom / Math.max(0.0001, baseZ);
      const isNearOverview = nextZoom <= minZ * 1.03;
      const anchoredPan = clampPan(
        isNearOverview ? 0 : dx - (dx - baseX) * ratio,
        isNearOverview ? 0 : dy - (dy - baseY) * ratio,
        nextZoom
      );
      if (isNearOverview) {
        ws.clearSelection = true;
      }

      ws.active = true;
      ws.targetZoom = nextZoom;
      ws.targetPanX = anchoredPan.x;
      ws.targetPanY = anchoredPan.y;
      ensureWheelSpringLoop();

      clearSnapTimer();
      snapTimerRef.current = window.setTimeout(() => {
        snapTimerRef.current = null;
        snapToNearestScale();
      }, 210);
    };

    el.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      el.removeEventListener('wheel', onWheel);
      clearSnapTimer();
      stopWheelSpring();
    };
  }, [applyMatrixTransform, clampPan, clearSnapTimer, snapToNearestScale, stopWheelSpring]);

  const relZoom = zoom / Math.max(0.0001, minZoom);
  // 4-Scale LOD thresholds: L0a (colored icon) -> L0b (expanded name rect) -> L1a (pins) -> L1b (appreciation)
  const isL0bExpanded = relZoom >= 1.18;
  const isL1bAppreciation = relZoom >= SCALE_L1B_MIN_REL;
  // TODO(L1b): Add extra micro-detail overlays (street/building labels & ambient props) when isL1bAppreciation is true.
  void isL1bAppreciation;
  const l2Alpha = clampNumber((relZoom - 1.55) / 0.42, 0, 1);
  const shouldMountL2 = relZoom >= 1.48;
  const inL2Interactive = relZoom >= 1.82;
  const l0PinAlpha = clampNumber(1 - (relZoom - 1.66) / 0.24, 0, 1);
  const l2PinAlpha = clampNumber((relZoom - 1.68) / 0.26, 0, 1);

  const projectToScreen = useCallback(
    (uPct: number, vPct: number) => ({
      sx: viewport.width * 0.5 + pan.x + ((uPct / 100 - 0.5) * DIORAMA_W) * zoom,
      sy: viewport.height * 0.5 + pan.y + ((vPct / 100 - 0.5) * DIORAMA_H) * zoom,
    }),
    [pan.x, pan.y, viewport.height, viewport.width, zoom]
  );

  // Premount only L2 tiles whose bounding box overlaps viewport (+padding)
  const visibleL2Districts = useMemo(() => {
    if (!shouldMountL2) return [];
    const padX = viewport.width * 0.35;
    const padY = viewport.height * 0.35;
    return MAP_LAYOUT.districts.filter((dist) => {
      if (dist.id === activeDistrictId || dist.id === hoveredDistrictId) return true;
      const [rx, ry, rw, rh] = dist.l2RectPct;
      const tl = projectToScreen(rx, ry);
      const br = projectToScreen(rx + rw, ry + rh);
      return br.sx >= -padX && tl.sx <= viewport.width + padX && br.sy >= -padY && tl.sy <= viewport.height + padY;
    });
  }, [activeDistrictId, hoveredDistrictId, projectToScreen, shouldMountL2, viewport.height, viewport.width]);

  const districtSmartCenters = useMemo(
    () =>
      MAP_LAYOUT.districts.map((dist) => {
        const { centerU, centerV } = computeDistrictSmartFraming(
          dist,
          viewport,
          minZoom,
          unlockedSet,
          registries.venues.venues
        );
        return { dist, centerU, centerV };
      }),
    [minZoom, registries.venues.venues, unlockedSet, viewport]
  );

  const handleDistrictTap = useCallback(
    (dist: MapDistrictLayout) => {
      clearSnapTimer();
      if (previewDistrictId === dist.id || activeDistrictId === dist.id) {
        focusDistrict(dist);
        return;
      }
      setPreviewDistrictId(dist.id);
      setSelectedVenueId(null);
    },
    [activeDistrictId, clearSnapTimer, focusDistrict, previewDistrictId]
  );

  const previewDistrict = useMemo(
    () => (previewDistrictId ? MAP_LAYOUT.districts.find((d) => d.id === previewDistrictId) ?? null : null),
    [previewDistrictId]
  );

  const cal = registries.gameplay.calendarAndTime;
  const currentVenue =
    registries.venues.venues.find((v) => v.id === state.location.venueId) ??
    registries.venues.venues[0];

  const selectedVenue: VenueDef | null = selectedVenueId
    ? alphaVenueById.get(selectedVenueId) ?? null
    : null;
  const isSelectedUnlocked = selectedVenue ? unlockedSet.has(selectedVenue.id) : true;

  const npcsByVenueId = useMemo(() => {
    const map = new Map<string, DebugPlaceholderSlot[]>();
    let idx = 0;
    for (const pres of Object.values(state.npcPresence)) {
      if (!pres) continue;
      const slot = DEBUG_PLACEHOLDER_SLOTS[idx % DEBUG_PLACEHOLDER_SLOTS.length];
      idx += 1;
      const list = map.get(pres.venueId) ?? [];
      list.push(slot);
      map.set(pres.venueId, list);
    }
    return map;
  }, [state.npcPresence]);

  const attentionVenueIds = useMemo(() => {
    const out = new Set<string>();
    if (state.openingPhase === 'bedroom_only') {
      out.add('ginza_boss_loft');
      out.add('spa_hq');
    }
    if (state.salon.unlockedRoomUpgrades.length === 0) {
      out.add('spa_hq');
    }
    const upcoming = state.appointments.find(
      (a) =>
        a.status === 'scheduled' &&
        a.startWorldMin >= state.worldMinutes - 15 &&
        a.startWorldMin <= state.worldMinutes + 120
    );
    if (upcoming) {
      out.add(upcoming.venueId);
    }
    if (state.phoneInbox.some((m) => m.status === 'pending')) {
      out.add('spa_hq');
    }
    return out;
  }, [state.appointments, state.openingPhase, state.phoneInbox, state.salon.unlockedRoomUpgrades.length, state.worldMinutes]);

  const isHere = selectedVenue?.id === currentVenue.id;
  const [openMin, closeMin] = selectedVenue
    ? getVenueOpeningWindow(selectedVenue, cal)
    : [0, 1440];
  const isOpenNow = selectedVenue
    ? isVenueOpenAt(selectedVenue, state.clock.minuteOfDay, cal)
    : true;
  const transitPlan = selectedVenue
    ? calculateTravelPlan(currentVenue, selectedVenue, state.clock, false, cal)
    : null;
  const taxiPlan = selectedVenue
    ? calculateTravelPlan(currentVenue, selectedVenue, state.clock, true, cal)
    : null;
  const transitModeIcon = currentVenue.districtId === selectedVenue?.districtId ? 'walk' : 'train';

  // Real GPS street/bridge route spline clipped cleanly outside origin & destination footprints
  const routeUvPoints = useMemo(() => {
    if (!selectedVenue || selectedVenue.id === currentVenue.id) return [];
    return computeClippedCityRouteUv(currentVenue.id, selectedVenue.id, MAP_LAYOUT.venues);
  }, [currentVenue.id, selectedVenue]);

  const routeScreenPoints = useMemo(
    () => routeUvPoints.map(([u, v]) => projectToScreen(u, v)),
    [projectToScreen, routeUvPoints]
  );

  const routePolylinePts = useMemo(() => {
    if (routeScreenPoints.length < 2) return '';
    return routeScreenPoints.map((p) => `${p.sx.toFixed(1)},${p.sy.toFixed(1)}`).join(' ');
  }, [routeScreenPoints]);

  // Selected building Z-buffer occluded outer silhouette (`外邊緣`) from pre-migration SU mesh
  const selectedAnchor = selectedVenue ? MAP_LAYOUT.venues[selectedVenue.id] : null;
  const selectedHoloPathD = useMemo(() => {
    const polys = selectedAnchor?.holoPolys;
    if (!polys || polys.length === 0) return '';
    return polys
      .map((poly) =>
        poly
          .map(([u, v], idx) => {
            const { sx, sy } = projectToScreen(u, v);
            return `${idx === 0 ? 'M' : 'L'}${sx.toFixed(1)},${sy.toFixed(1)}`;
          })
          .join(' ') + ' Z'
      )
      .join(' ');
  }, [projectToScreen, selectedAnchor]);

  const startVenueTravel = useCallback(
    (targetVenue: VenueDef, useTaxi: boolean) => {
      if (activeTravel) return;
      const origA = MAP_LAYOUT.venues[currentVenue.id];
      const destA = MAP_LAYOUT.venues[targetVenue.id];
      const fallbackPts: [number, number][] =
        origA && destA
          ? [
              [origA.pinU, origA.pinV],
              [destA.pinU, destA.pinV],
            ]
          : [
              [50, 50],
              [50, 50],
            ];
      const pathPts = routeUvPoints.length >= 2 ? routeUvPoints : fallbackPts;

      if (origA && destA) {
        const midU = (origA.pinU + destA.pinU) * 0.5;
        const midV = (origA.pinV + destA.pinV) * 0.5;
        const spanDeg = Math.hypot(origA.pinU - destA.pinU, origA.pinV - destA.pinV);
        const fitZoomRel = clampNumber(46 / Math.max(12, spanDeg), 1.45, 3.0);
        focusMapCoord(midU, midV, fitZoomRel, 0.44);
      }

      setActiveTravel({
        venue: targetVenue,
        useTaxi,
        pointsUv: pathPts,
        progress: 0,
      });

      const startMs = performance.now();
      const durationMs = useTaxi ? 760 : 940;
      const tick = (now: number) => {
        const rawT = clampNumber((now - startMs) / durationMs, 0, 1);
        const eased = rawT < 0.5 ? 4 * rawT * rawT * rawT : 1 - Math.pow(-2 * rawT + 2, 3) / 2;
        setActiveTravel((cur) => (cur ? { ...cur, progress: eased } : null));
        if (rawT < 1) {
          travelRafRef.current = window.requestAnimationFrame(tick);
        } else {
          travelRafRef.current = null;
          travelFinishTimerRef.current = window.setTimeout(() => {
            onDispatch({ type: 'MOVE_VENUE', targetVenueId: targetVenue.id, useTaxi });
            setActiveTravel(null);
            onTravelComplete?.();
          }, 180);
        }
      };
      travelRafRef.current = window.requestAnimationFrame(tick);
    },
    [activeTravel, currentVenue.id, focusMapCoord, onDispatch, onTravelComplete, routeUvPoints]
  );

  const venuePinScale = clampNumber(0.84 + (relZoom - 1.7) * 0.05, 0.84, 1.0);
  const protagonistUrls = useMemo(() => getProtagonistPlaceholderUrls(), []);
  const travelPointPx = useMemo(() => {
    if (!activeTravel) return null;
    const uv = interpolatePolylineUv(activeTravel.pointsUv, activeTravel.progress);
    return projectToScreen(uv[0], uv[1]);
  }, [activeTravel, projectToScreen]);

  // Live In-Game Sky / Weather Atmospheric Grading synchronized with `SceneStylization`
  const skyLighting = useMemo(
    () => resolveSkyWeatherLighting(state.clock.skyIcon, state.clock.weather),
    [state.clock.skyIcon, state.clock.weather]
  );
  const mapFilterCss = useMemo(() => {
    const isRainOrCloud = state.clock.weather === 'rain' || state.clock.weather === 'cloudy';
    if (state.clock.skyIcon === 'moon') {
      return `brightness(${isRainOrCloud ? 0.70 : 0.76}) contrast(1.07) saturate(0.84) sepia(0.08) hue-rotate(192deg)`;
    }
    if (state.clock.skyIcon === 'sunset') {
      return `brightness(${isRainOrCloud ? 0.88 : 0.96}) contrast(1.04) saturate(1.06) sepia(0.16)`;
    }
    if (state.clock.skyIcon === 'dawn') {
      return `brightness(0.98) contrast(1.02) saturate(0.95) sepia(0.08)`;
    }
    return isRainOrCloud
      ? 'brightness(0.94) contrast(1.01) saturate(0.84)'
      : 'brightness(1.03) saturate(0.93)';
  }, [state.clock.skyIcon, state.clock.weather]);
  const mapAtmosphericTint = useMemo(() => {
    if (state.clock.skyIcon === 'moon') {
      return 'linear-gradient(180deg, rgba(22, 34, 62, 0.28) 0%, rgba(16, 26, 48, 0.16) 100%)';
    }
    if (state.clock.skyIcon === 'sunset') {
      return 'linear-gradient(135deg, rgba(246, 168, 112, 0.20) 0%, rgba(168, 120, 152, 0.10) 100%)';
    }
    if (state.clock.skyIcon === 'dawn') {
      return 'linear-gradient(135deg, rgba(252, 206, 184, 0.16) 0%, rgba(182, 204, 228, 0.10) 100%)';
    }
    if (state.clock.weather === 'rain') {
      return 'linear-gradient(180deg, rgba(132, 162, 182, 0.16) 0%, rgba(112, 142, 164, 0.10) 100%)';
    }
    return 'none';
  }, [state.clock.skyIcon, state.clock.weather]);

  return (
    <div
      ref={containerRef}
      className="relative w-full h-full rounded-[24px] overflow-hidden border shadow-sm select-none touch-none"
      style={{
        borderColor: 'rgba(255,255,255,0.95)',
        backgroundColor: '#DCE9EE',
      }}
      onPointerDown={(e) => {
        stopAnimation();
        dragDistRef.current = 0;
        pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (pointersRef.current.size === 2) {
          wasPinchingRef.current = true;
          const pts = Array.from(pointersRef.current.values());
          pinchDistRef.current = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
          pinchMidRef.current = { x: (pts[0].x + pts[1].x) * 0.5, y: (pts[0].y + pts[1].y) * 0.5 };
        }
      }}
      onPointerMove={(e) => {
        const prev = pointersRef.current.get(e.pointerId);
        if (!prev) return;
        const dx = e.clientX - prev.x;
        const dy = e.clientY - prev.y;
        dragDistRef.current += Math.hypot(dx, dy);
        pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

        if (pointersRef.current.size === 2) {
          const pts = Array.from(pointersRef.current.values());
          const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
          const mid = { x: (pts[0].x + pts[1].x) * 0.5, y: (pts[0].y + pts[1].y) * 0.5 };
          const rect = containerRef.current?.getBoundingClientRect();
          if (pinchDistRef.current && pinchDistRef.current > 4 && rect) {
            hasInteractedRef.current = true;
            const prevZ = zoomRef.current;
            const nextZ = clampNumber(prevZ * (dist / pinchDistRef.current), minZoomRef.current, maxZoom);
            const ratio = nextZ / Math.max(0.0001, prevZ);
            const mdx = mid.x - rect.left - rect.width * 0.5;
            const mdy = mid.y - rect.top - rect.height * 0.5;
            const shiftX = pinchMidRef.current ? mid.x - pinchMidRef.current.x : 0;
            const shiftY = pinchMidRef.current ? mid.y - pinchMidRef.current.y : 0;
            const nextPan = clampPan(
              mdx - (mdx - panRef.current.x) * ratio + shiftX,
              mdy - (mdy - panRef.current.y) * ratio + shiftY,
              nextZ
            );
            zoomRef.current = nextZ;
            panRef.current = nextPan;
            applyMatrixTransform(nextPan.x, nextPan.y, nextZ);
            if (panRafRef.current === null) {
              panRafRef.current = window.requestAnimationFrame(() => {
                panRafRef.current = null;
                setZoom(zoomRef.current);
                setPan(panRef.current);
              });
            }
          }
          pinchDistRef.current = dist;
          pinchMidRef.current = mid;
          return;
        }

        if (pointersRef.current.size === 1) {
          if (dragDistRef.current > 2) hasInteractedRef.current = true;
          const nextPan = clampPan(panRef.current.x + dx, panRef.current.y + dy, zoomRef.current);
          panRef.current = nextPan;
          applyMatrixTransform(nextPan.x, nextPan.y, zoomRef.current);
          if (panRafRef.current === null) {
            panRafRef.current = window.requestAnimationFrame(() => {
              panRafRef.current = null;
              setZoom(zoomRef.current);
              setPan(panRef.current);
            });
          }
        }
      }}
      onPointerUp={(e) => {
        pointersRef.current.delete(e.pointerId);
        if (pointersRef.current.size < 2) {
          pinchDistRef.current = null;
          pinchMidRef.current = null;
          if (wasPinchingRef.current) {
            wasPinchingRef.current = false;
            snapToNearestScale();
          }
        }
      }}
      onPointerCancel={(e) => {
        pointersRef.current.delete(e.pointerId);
        pinchDistRef.current = null;
        pinchMidRef.current = null;
        wasPinchingRef.current = false;
      }}
      onClick={() => {
        if (dragDistRef.current > 6) return;
        if (selectedVenueId) setSelectedVenueId(null);
        if (previewDistrictId) setPreviewDistrictId(null);
      }}
    >
      {/* Unified Smooth Dual-LOD World Layer (L0 Always Mounted + Seamless L2 Crossfade) */}
      <div
        ref={worldLayerRef}
        className="absolute left-1/2 top-1/2 origin-center will-change-transform pointer-events-none"
        style={{
          width: DIORAMA_W,
          height: DIORAMA_H,
          marginLeft: -DIORAMA_W * 0.5,
          marginTop: -DIORAMA_H * 0.5,
          transformOrigin: '50% 50%',
          transform: `matrix3d(${zoom.toFixed(5)}, 0, 0, 0, 0, ${zoom.toFixed(5)}, 0, 0, 0, 0, 1, 0, ${pan.x.toFixed(2)}, ${pan.y.toFixed(2)}, 0, 1)`,
        }}
      >
        <img
          src={getCityMapL0PlaceholderUrl()}
          alt="東京全城立體地圖"
          draggable={false}
          className="absolute inset-0 w-full h-full object-cover pointer-events-none transition-[filter] duration-500"
          style={{ filter: mapFilterCss }}
        />

        {visibleL2Districts.map((dist) => {
          const [rx, ry, rw, rh] = dist.l2RectPct;
          return (
            <img
              key={`l2_${dist.id}`}
              src={dist.l2PlaceholderUrl}
              alt=""
              aria-hidden="true"
              draggable={false}
              className="absolute pointer-events-none select-none object-cover transition-[filter] duration-500"
              style={{
                left: `${rx}%`,
                top: `${ry}%`,
                width: `${rw}%`,
                height: `${rh}%`,
                opacity: l2Alpha,
                filter: mapFilterCss,
              }}
            />
          );
        })}
      </div>

      {/* Live Sky / Weather Atmospheric Grading & Rain/Snow Particles over City Map */}
      {mapAtmosphericTint !== 'none' && (
        <div
          aria-hidden="true"
          className="absolute inset-0 z-[5] pointer-events-none transition-all duration-500"
          style={{
            background: mapAtmosphericTint,
            mixBlendMode: skyLighting.nightFactor > 0.5 ? 'multiply' : 'soft-light',
          }}
        />
      )}
      <SceneWeatherParticlesCanvas weather={state.clock.weather} intensityPct={65} />

      {/* 1x Screen-Space SVG Layer: District Polygons (Overview) + Street Route Line */}
      <svg
        width={viewport.width}
        height={viewport.height}
        viewBox={`0 0 ${viewport.width} ${viewport.height}`}
        className="absolute inset-0 z-10"
        style={{ pointerEvents: inL2Interactive ? 'none' : 'auto' }}
      >
        {l2Alpha < 0.96 && (
          <g
            transform={`translate(${(viewport.width * 0.5 + pan.x).toFixed(2)}, ${(viewport.height * 0.5 + pan.y).toFixed(2)}) scale(${zoom.toFixed(5)}) translate(${-DIORAMA_W * 0.5}, ${-DIORAMA_H * 0.5})`}
            style={{ opacity: Math.max(0, 1 - l2Alpha * 0.9) }}
          >
            {MAP_LAYOUT.districts.map((dist) => {
              const isCurrent = dist.venueIds.includes(currentVenue.id);
              const isHovered = hoveredDistrictId === dist.id;
              const isPreview = previewDistrictId === dist.id;
              const isActive = activeDistrictId === dist.id;
              const { fill, stroke } = getDistrictToneRgba(isCurrent || isHovered || isPreview, isActive || isPreview);
              return (
                <path
                  key={dist.id}
                  d={dist.svgPathD}
                  fill={fill}
                  stroke={stroke}
                  strokeWidth={isCurrent || isActive || isPreview ? 2.2 : isHovered ? 1.6 : 1.05}
                  vectorEffect="non-scaling-stroke"
                  strokeLinejoin="round"
                  opacity={0.92}
                  className="cursor-pointer transition-opacity"
                  onPointerEnter={() => setHoveredDistrictId(dist.id)}
                  onPointerLeave={() => setHoveredDistrictId((cur) => (cur === dist.id ? null : cur))}
                  onClick={(e) => {
                    if (dragDistRef.current > 6 || inL2Interactive) return;
                    e.stopPropagation();
                    handleDistrictTap(dist);
                  }}
                />
              );
            })}
          </g>
        )}

        {/* Real GPS Street/Bridge Route Path (Always Continuous, Zero Flash) */}
        {routePolylinePts && (
          <g className="pointer-events-none">
            <polyline
              points={routePolylinePts}
              fill="none"
              stroke="rgba(255,255,255,0.92)"
              strokeWidth={activeTravel ? 5.6 : 4.6}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <polyline
              points={routePolylinePts}
              fill="none"
              stroke={activeTravel ? '#52B495' : '#456872'}
              strokeWidth={activeTravel ? 3.0 : 2.3}
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray="6 6"
              className="nagi-gps-flow"
            />
            {routeScreenPoints.length >= 2 && (
              <>
                <circle
                  cx={routeScreenPoints[0].sx}
                  cy={routeScreenPoints[0].sy}
                  r={3.5}
                  fill="#4A9379"
                  stroke="#FFFFFF"
                  strokeWidth={1.4}
                />
                <circle
                  cx={routeScreenPoints[routeScreenPoints.length - 1].sx}
                  cy={routeScreenPoints[routeScreenPoints.length - 1].sy}
                  r={3.5}
                  fill="#B89066"
                  stroke="#FFFFFF"
                  strokeWidth={1.4}
                />
              </>
            )}
          </g>
        )}

        {/* Selected Building Real 3D Outer Silhouette (`外邊緣`) */}
        {selectedHoloPathD && (
          <g className="pointer-events-none">
            <path
              d={selectedHoloPathD}
              fill="rgba(69, 104, 114, 0.08)"
              stroke="rgba(255, 255, 255, 0.85)"
              strokeWidth={4.4}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d={selectedHoloPathD}
              fill="none"
              stroke={isHere ? '#4A9379' : '#456872'}
              strokeWidth={2.0}
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity={0.95}
            />
          </g>
        )}
      </svg>

      {/* 1x Screen-Space Labels & Pins (Always Continuous: Zero Remount Flashing on Pan/Click) */}
      <div className="absolute inset-0 pointer-events-none z-20 overflow-hidden">
        {/* L0 Overview Full-Bleed Gradient District Cards + Enlarged Head Avatars (`#2`) */}
        {l0PinAlpha > 0.02 &&
          districtSmartCenters.map(({ dist, centerU, centerV }) => {
            const { sx, sy } = projectToScreen(centerU, centerV);
            if (sx < -82 || sx > viewport.width + 82 || sy < -48 || sy > viewport.height + 48) return null;
            const alphaDistVenueIds = dist.venueIds.filter((vid) => alphaVenueById.has(vid));
            const containsCurrent = alphaDistVenueIds.includes(currentVenue.id);
            const isActiveDist = activeDistrictId === dist.id;
            const isPreviewDist = previewDistrictId === dist.id;
            const unlockedList = alphaDistVenueIds.filter((vid) => unlockedSet.has(vid));
            const unlockedCount = unlockedList.length;
            const hasOpenVenue = unlockedList.some((vid) => {
              const vDef = alphaVenueById.get(vid);
              return vDef ? isVenueOpenAt(vDef, state.clock.minuteOfDay, cal) : false;
            });
            const hasAttention = alphaDistVenueIds.some((vid) => attentionVenueIds.has(vid));
            const dTheme = DISTRICT_CARD_THEMES[dist.code] ?? DISTRICT_CARD_THEMES.GINZA;

            return (
              <div
                key={`dpill_wrap_${dist.id}`}
                style={{
                  left: sx,
                  top: sy,
                  transform: 'translate(-50%, -50%)',
                  opacity: l0PinAlpha,
                  pointerEvents: l0PinAlpha > 0.35 ? 'auto' : 'none',
                }}
                className="absolute"
              >
                {hasAttention && (
                  <span
                    aria-hidden="true"
                    className="nagi-map-quest-beacon absolute left-1/2 top-1/2 w-12 h-12 rounded-full border-2 pointer-events-none"
                    style={{ borderColor: '#F4B97A' }}
                  />
                )}
                <button
                  type="button"
                  onClick={(e) => {
                    if (dragDistRef.current > 6 || inL2Interactive) return;
                    e.stopPropagation();
                    handleDistrictTap(dist);
                  }}
                  className={`relative border-[1.5px] flex items-center whitespace-nowrap cursor-pointer transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:scale-105 active:scale-95 overflow-visible ${
                    isL0bExpanded
                      ? 'px-2.5 py-1.5 rounded-[14px] gap-1.5'
                      : 'w-8 h-8 justify-center rounded-[11px]'
                  }`}
                  style={{
                    background: dTheme.cardGradient,
                    borderColor:
                      containsCurrent || isActiveDist || isPreviewDist
                        ? dTheme.activeBorder
                        : 'rgba(255, 255, 255, 0.96)',
                    boxShadow:
                      containsCurrent || isPreviewDist
                        ? `0 10px 22px ${dTheme.glowRgba}, 0 0 0 1.5px rgba(255,255,255,0.85)`
                        : `0 6px 16px rgba(43, 58, 66, 0.14)`,
                  }}
                >
                  {/* Top-Right Availability Status Dot */}
                  <span
                    aria-hidden="true"
                    className="absolute -top-1 -right-1 z-20 w-2.5 h-2.5 rounded-full border border-white shadow-xs"
                    style={{
                      backgroundColor: unlockedCount === 0 ? '#CBD5E1' : hasOpenVenue ? '#4EC198' : '#F4B97A',
                    }}
                  />
                  {/* Protagonist Chibi Head Sticker on Current District Marker */}
                  {containsCurrent && (
                    <span
                      aria-hidden="true"
                      className="absolute -bottom-2 -left-2.5 z-20 rounded-full p-[1.5px] pointer-events-none"
                      style={{
                        background: 'linear-gradient(135deg, #F4B97A 0%, #52B495 100%)',
                        boxShadow: '0 4px 10px rgba(82, 180, 149, 0.35)',
                      }}
                    >
                      <ChibiHeadSticker
                        src={protagonistUrls.isoUrl}
                        alt="店主"
                        size={28}
                      />
                    </span>
                  )}
                  {/* Colored Region Icon (Always visible in L0a & L0b) */}
                  <span aria-hidden="true" className="opacity-85 shrink-0">
                    <DistrictWatermarkSvg code={dist.code} color={dTheme.watermarkHex} />
                  </span>
                  {/* L0b: Smoothly expands to show ONLY the region name (no venue count, no extra text) */}
                  {isL0bExpanded && (
                    <span
                      className="text-[11.5px] font-extrabold tracking-tight leading-none pr-0.5"
                      style={{ color: dTheme.inkHex }}
                    >
                      {dist.shortLabel}
                    </span>
                  )}
                </button>
              </div>
            );
          })}

        {/* L2 Crisp Gradient Teardrop Venue Pins + Enlarged Head Avatars (`Q3` + `#2`, `#3` Zero-Flash + Zero Pin Overlap) */}
        {l2PinAlpha > 0.02 &&
          (() => {
            const visiblePins: Array<{
              vid: string;
              anchor: MapVenueAnchor;
              vDef: VenueDef;
              sx: number;
              sy: number;
              scale: number;
              isCurrent: boolean;
              isSelected: boolean;
              isUnlocked: boolean;
              hasAttention: boolean;
              pinNpcs: DebugPlaceholderSlot[];
              leftW: number;
              rightW: number;
              topH: number;
            }> = [];
            for (const [vid, anchor] of Object.entries(MAP_LAYOUT.venues)) {
              const vDef = alphaVenueById.get(vid);
              if (!vDef) continue;
              const isUnlocked = unlockedSet.has(vid);
              if (!isUnlocked && vDef.accessTier === 'private') continue;
              const { sx, sy } = projectToScreen(anchor.pinU, anchor.pinV);
              if (sx < 18 || sx > viewport.width - 18 || sy < 58 || sy > viewport.height - 8) continue;
              const isCurrent = state.location.venueId === vid;
              const isSelected = selectedVenueId === vid;
              const hasAttention = attentionVenueIds.has(vid);
              const pinNpcs = isUnlocked ? npcsByVenueId.get(vid) ?? [] : [];
              const scale = isSelected ? venuePinScale * 1.15 : isCurrent ? venuePinScale * 1.06 : venuePinScale;
              const leftW = (isCurrent ? 33 : hasAttention ? 27 : 23) * scale + 3;
              const rightW = (pinNpcs.length > 0 ? 33 : hasAttention ? 24 : 23) * scale + 3;
              const topH = (hasAttention ? 60 : 56) * scale + 3;
              visiblePins.push({
                vid,
                anchor,
                vDef,
                sx,
                sy,
                scale,
                isCurrent,
                isSelected,
                isUnlocked,
                hasAttention,
                pinNpcs,
                leftW,
                rightW,
                topH,
              });
            }
            // Deterministic 16-pass MTV pairwise AABB separation using per-pin asymmetric extents
            const pinDeadzone = 0.5;
            const clampPinCoords = (p: (typeof visiblePins)[number]) => {
              const minSx = p.leftW + 4;
              const maxSx = viewport.width - p.rightW - 4;
              const minSy = Math.max(58, p.topH + 8);
              const maxSy = viewport.height - 8;
              p.sx = clampNumber(p.sx, minSx, Math.max(minSx + pinDeadzone, maxSx));
              p.sy = clampNumber(p.sy, minSy, Math.max(minSy + pinDeadzone, maxSy));
            };
            for (const pin of visiblePins) {
              clampPinCoords(pin);
            }
            for (let pass = 0; pass < 16; pass += 1) {
              for (let i = 0; i < visiblePins.length; i += 1) {
                for (let j = i + 1; j < visiblePins.length; j += 1) {
                  const a = visiblePins[i];
                  const b = visiblePins[j];
                  const overlapX = Math.min(a.sx + a.rightW, b.sx + b.rightW) - Math.max(a.sx - a.leftW, b.sx - b.leftW);
                  const overlapY = Math.min(a.sy, b.sy) - Math.max(a.sy - a.topH, b.sy - b.topH);
                  if (overlapX > 0 && overlapY > 0) {
                    const separateHorizontal = overlapX <= overlapY * 1.15;
                    const sep = (separateHorizontal ? overlapX : overlapY) + 1.5;
                    const moveA = a.isSelected ? 0 : b.isSelected ? 1 : 0.5;
                    const moveB = 1 - moveA;
                    if (separateHorizontal) {
                      const dx = b.sx - a.sx;
                      const dir = dx > 0 ? 1 : dx < 0 ? -1 : i < j ? 1 : -1;
                      a.sx -= dir * sep * moveA;
                      b.sx += dir * sep * moveB;
                    } else {
                      const dy = b.sy - a.sy;
                      const dir = dy > 0 ? 1 : dy < 0 ? -1 : i < j ? 1 : -1;
                      a.sy -= dir * sep * moveA;
                      b.sy += dir * sep * moveB;
                    }
                    clampPinCoords(a);
                    clampPinCoords(b);
                  }
                }
              }
            }
            return visiblePins.map(({ vid, anchor, vDef, sx, sy, scale, isCurrent, isSelected, isUnlocked, hasAttention, pinNpcs }) => {
              const isOpenVenue = isVenueOpenAt(vDef, state.clock.minuteOfDay, cal);
              const glyphKind = resolveVenueGlyph(vid);
              const categoryColor = VENUE_TYPE_COLOR[glyphKind];
              const pinGrad = VENUE_TYPE_GRADIENTS[glyphKind];
              const pinGradId = `vpin_g_${vid}`;
              const activeLook = isSelected || isCurrent;
              const pinStroke = activeLook ? '#FFFFFF' : isUnlocked ? categoryColor : '#A9B7D4';
              const glyphColor = activeLook ? '#FFFFFF' : isUnlocked ? categoryColor : '#7E8DA8';

              return (
              <div
                key={`vpin_wrap_${vid}`}
                style={{
                  left: sx,
                  top: sy,
                  zIndex: isSelected ? 300 : isCurrent ? 250 : Math.round(sy),
                  transform: `translate(-50%, -100%) scale(${scale.toFixed(3)})`,
                  transformOrigin: '50% 100%',
                  opacity: l2PinAlpha * (isUnlocked ? 1 : 0.88),
                  pointerEvents: l2PinAlpha > 0.35 ? 'auto' : 'none',
                  transition: 'transform 180ms ease-out',
                }}
                className="absolute"
              >
                {hasAttention && (
                  <span
                    aria-hidden="true"
                    className="nagi-map-quest-beacon absolute left-1/2 top-[38%] w-12 h-12 rounded-full border-2 pointer-events-none"
                    style={{ borderColor: '#F4B97A' }}
                  />
                )}
                <button
                  type="button"
                  aria-label={isUnlocked ? vDef.name : '未開放地點'}
                  title={isUnlocked ? vDef.name : '？？？'}
                  onClick={(e) => {
                    if (dragDistRef.current > 6 || !inL2Interactive) return;
                    e.stopPropagation();
                    setPreviewDistrictId(null);
                    const nextZoomRel =
                      selectedVenueId === vid ? Math.max(3.6, relZoom) : Math.max(2.95, relZoom);
                    setSelectedVenueId(vid);
                    focusMapCoord(anchor.pinU, anchor.pinV, nextZoomRel, 0.38);
                  }}
                  style={{ transformOrigin: '50% 100%' }}
                  className="relative flex flex-col items-center border-0 bg-transparent p-0 cursor-pointer"
                >
                  {/* Top-Right Availability Status Dot */}
                  <span
                    aria-hidden="true"
                    className="absolute top-0.5 right-0.5 z-20 w-2.5 h-2.5 rounded-full border border-white shadow-xs"
                    style={{
                      backgroundColor: !isUnlocked ? '#A3B1C6' : isOpenVenue ? '#4EC198' : '#F4B97A',
                    }}
                  />

                  {/* Attention Star Badge */}
                  {hasAttention && (
                    <span
                      aria-hidden="true"
                      className="absolute -top-1 -left-1 z-20 w-4 h-4 rounded-full border border-white flex items-center justify-center text-[9px] text-white font-bold shadow-xs"
                      style={{ background: 'linear-gradient(135deg, #F6C577 0%, #EE836F 100%)' }}
                    >
                      ★
                    </span>
                  )}

                  {/* Enlarged In-Venue Chibi Head Sticker (`isoUrl`) */}
                  {pinNpcs.length > 0 && (
                    <ChibiHeadSticker
                      src={pinNpcs[0].isoUrl}
                      alt={pinNpcs[0].displayName}
                      size={28}
                      className="absolute bottom-1 -right-2.5 z-20"
                    />
                  )}

                  {/* Protagonist Chibi Head Sticker on Current Venue Pin (`isCurrent`) */}
                  {isCurrent && (
                    <span
                      aria-hidden="true"
                      className="absolute bottom-1 -left-2.5 z-20 rounded-full p-[1.5px] pointer-events-none"
                      style={{
                        background: 'linear-gradient(135deg, #F4B97A 0%, #52B495 100%)',
                        boxShadow: '0 4px 10px rgba(82, 180, 149, 0.38)',
                      }}
                    >
                      <ChibiHeadSticker
                        src={protagonistUrls.isoUrl}
                        alt="店主"
                        size={28}
                      />
                    </span>
                  )}
                  <svg width="46" height="56" viewBox="0 0 34 42" fill="none" className="drop-shadow-md">
                    <defs>
                      <linearGradient id={pinGradId} x1="4" y1="2" x2="30" y2="38" gradientUnits="userSpaceOnUse">
                        <stop
                          offset="0%"
                          stopColor={!isUnlocked ? '#EEF2FA' : activeLook ? pinGrad.activeFrom : pinGrad.softFrom}
                        />
                        <stop
                          offset="100%"
                          stopColor={!isUnlocked ? '#CBD6EA' : activeLook ? pinGrad.activeTo : pinGrad.softTo}
                        />
                      </linearGradient>
                    </defs>
                    <path
                      d="M17 40.5S31.5 26.8 31.5 16a14.5 14.5 0 1 0-29 0c0 10.8 14.5 24.5 14.5 24.5Z"
                      fill={`url(#${pinGradId})`}
                      stroke={pinStroke}
                      strokeWidth="2.2"
                    />
                    <circle
                      cx="17"
                      cy="15.8"
                      r="10.2"
                      fill={activeLook ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.55)'}
                    />
                    {isUnlocked ? (
                      <g transform="translate(9, 7.8)">
                        <VenuePinGlyphSvg kind={glyphKind} color={glyphColor} />
                      </g>
                    ) : (
                      <path
                        d="M14.5 13.4a2.5 2.5 0 1 1 4.2 1.8c-.7.7-1.7 1.1-1.7 2.2v.6"
                        stroke={glyphColor}
                        strokeWidth="2"
                        strokeLinecap="round"
                      />
                    )}
                  </svg>
                </button>
              </div>
              );
            });
          })()}

        {/* Animated Transit Traveller Pod During Route Flight (`#13`) */}
        {activeTravel && travelPointPx && (
          <div
            style={{
              left: travelPointPx.sx,
              top: travelPointPx.sy,
              transform: 'translate(-50%, -120%)',
              zIndex: 420,
            }}
            className="absolute pointer-events-none flex flex-col items-center gap-1"
          >
            {activeTravel.progress > 0.85 && (
              <span
                aria-hidden="true"
                className="nagi-travel-arrival-ring absolute top-full w-10 h-10 rounded-full border-2"
                style={{ borderColor: '#4EC198' }}
              />
            )}
            <div
              className="px-2 py-1 rounded-full border-2 border-white shadow-xl flex items-center gap-1.5"
              style={{
                background: 'linear-gradient(135deg, #6DC7D8 0%, #4EA58B 100%)',
                color: '#FFFFFF',
              }}
            >
              <ChibiHeadSticker
                src={protagonistUrls.isoUrl}
                alt="店主"
                size={28}
              />
              <TransitSvg kind={activeTravel.useTaxi ? 'taxi' : transitModeIcon} size={14} />
              <span className="text-[10.5px] font-extrabold pr-0.5 whitespace-nowrap">
                {activeTravel.useTaxi ? '前往中' : transitModeIcon === 'walk' ? '步行中' : '乘車中'}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Decluttered Top Floating Navigation Bar (`Q1`: Zero Redundant Stepper, L7 Viewfinder Reset, Single Optional Close ×) */}
      <div className="absolute top-3 left-3 right-3 z-30 flex items-center justify-between gap-2 pointer-events-none">
        <div className="flex items-center gap-1.5 pointer-events-auto">
          {relZoom > 1.35 ? (
            <button
              type="button"
              onClick={resetToOverview}
              aria-label="全局"
              className="w-8 h-8 rounded-full flex items-center justify-center shadow-sm border cursor-pointer transition hover:bg-white active:scale-95"
              style={{
                backgroundColor: 'rgba(255,255,255,0.92)',
                backdropFilter: 'blur(14px)',
                borderColor: 'rgba(69,104,114,0.22)',
                color: 'var(--nagi-ink)',
              }}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path
                  d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"
                  stroke="currentColor"
                  strokeWidth="2.1"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
          ) : null}
        </div>

        {onCloseModal && (
          <button
            type="button"
            onClick={onCloseModal}
            aria-label="關閉地圖"
            className="pointer-events-auto w-8 h-8 rounded-full flex items-center justify-center border shadow-sm cursor-pointer transition hover:bg-white"
            style={{
              backgroundColor: 'rgba(255,255,255,0.92)',
              backdropFilter: 'blur(14px)',
              borderColor: 'rgba(255,255,255,0.96)',
              color: 'var(--nagi-ink)',
            }}
          >
            <CloseIcon size={14} />
          </button>
        )}
      </div>

      {/* Custom Bottom Navigation HUD (Always Responsive & Animated Travel `#13`) */}
      {selectedVenue ? (
        <VenueMapShowcaseCard
          venue={selectedVenue}
          district={MAP_LAYOUT.districts.find((d) => d.venueIds.includes(selectedVenue.id))}
          anchor={selectedAnchor}
          isUnlocked={isSelectedUnlocked}
          isHere={isHere}
          isOpenNow={isOpenNow}
          openMin={openMin}
          closeMin={closeMin}
          presentNpcs={isSelectedUnlocked ? npcsByVenueId.get(selectedVenue.id) ?? [] : []}
          zones={selectedVenue.zones}
          activeZoneId={state.location.zoneId}
          transitModeIcon={transitModeIcon}
          transitMinutes={transitPlan?.minutes ?? 15}
          transitAvailable={Boolean(transitPlan?.available)}
          taxiMinutes={taxiPlan?.minutes ?? 10}
          taxiFare={taxiPlan?.fare ?? 0}
          cash={state.economy.cash}
          isTravelling={Boolean(activeTravel)}
          onSelectZone={(zoneId) => onDispatch({ type: 'MOVE_ZONE', targetZoneId: zoneId })}
          onMoveVenue={(useTaxi) => startVenueTravel(selectedVenue, useTaxi)}
          onClose={() => setSelectedVenueId(null)}
        />
      ) : previewDistrict && !inL2Interactive ? (
        (() => {
          const previewTheme = DISTRICT_CARD_THEMES[previewDistrict.code] ?? DISTRICT_CARD_THEMES.GINZA;
          return (
            <div className="absolute bottom-3 left-3 right-3 z-30 flex justify-center pointer-events-none">
              <div
                onClick={(e) => e.stopPropagation()}
                onPointerDown={(e) => e.stopPropagation()}
                className="nagi-pop-in pointer-events-auto h-10 pl-3 pr-1.5 rounded-full border shadow-lg flex items-center gap-2.5"
                style={{
                  background: previewTheme.cardGradient,
                  backdropFilter: 'blur(16px)',
                  WebkitBackdropFilter: 'blur(16px)',
                  borderColor: 'rgba(255, 255, 255, 0.98)',
                  boxShadow: `0 10px 24px ${previewTheme.glowRgba}`,
                }}
              >
                <DistrictWatermarkSvg code={previewDistrict.code} color={previewTheme.watermarkHex} />
                <span className="text-[13px] font-extrabold whitespace-nowrap" style={{ color: previewTheme.inkHex }}>
                  {previewDistrict.label}
                </span>
                <button
                  type="button"
                  aria-label="進入區域"
                  onClick={() => focusDistrict(previewDistrict)}
                  className="w-7 h-7 rounded-full flex items-center justify-center border border-white/90 text-white cursor-pointer transition hover:scale-105 active:scale-95"
                  style={{ backgroundColor: previewTheme.watermarkHex }}
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <path
                      d="M5 12h14M13 6l6 6-6 6"
                      stroke="currentColor"
                      strokeWidth="2.3"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </button>
              </div>
            </div>
          );
        })()
      ) : null}
    </div>
  );
}

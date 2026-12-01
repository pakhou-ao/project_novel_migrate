import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactElement,
} from 'react';
import type {
  GameAction,
  GameState,
  RegistryBundle,
  VenueDef,
  VenueZoneDef,
} from '../../core/types.ts';
import {
  getConciseVenueAlias,
  getProtagonistPlaceholderUrls,
  getRoomOccluderPlaceholderUrl,
  getRoomPlaceholderUrl,
  DEBUG_PLACEHOLDER_SLOTS,
} from '../assets/assetResolver.ts';
import {
  fmtNpcActivityLabel,
  type VenueNpcTrigger,
} from '../stage/VenueActionAndShopHud.tsx';
import {
  computeCenteredPanPx,
  computeWorldBoxDims,
  resolveZoneRenderBundle,
} from './bakedVenueManifest.ts';
import {
  ChibiInteractionCard,
  FurnitureActionPopover,
} from './ChibiInteractionCard.tsx';
import {
  buildSelfActivityHotspot,
  resolveVenueFurnitureHotspots,
} from './roomFurnitureHotspots.ts';
import {
  loadPersistedSceneParams,
  resolveSkyWeatherLighting,
  type SceneLabParams,
} from './scene-stylization.ts';
import {
  IsoSceneActorsAndWeather,
  SceneWeatherParticlesCanvas,
} from './lab/IsoSceneActorsAndWeather.tsx';
import { resolveReconstructedOccluderUrl } from './lab/occluderAtlasSpecs.ts';
import { WebglIsoSceneCanvas, type SceneChibiActorSpec } from './lab/WebglIsoSceneCanvas.tsx';
import { useChibiWalkController, type ChibiWalkController } from './chibi/useChibiWalkController.ts';
import { findRoomZoneAtUv } from './chibi/chibiWalkNav.ts';
import { ChibiEmotionBubble, type ChibiEmotionBurst } from './ChibiEmotionBubble.tsx';
import { playChibiGreeting } from '../audio/voiceCuePlayer.ts';
import { useTopBannerClearancePx } from './useTopBannerClearance.ts';
import {
  buildStateToGameHotspots,
  buildStateToGamePlacedProps,
  buildStateToVenueNav,
  propagateEssentialLocks,
  resolveSafeLoftSpawnXZ,
  skyToBuildTimePreset,
  worldXZToIsoUv,
} from '../build/buildGameBridge.ts';
import {
  DEFAULT_BUILD_SHADING,
  detectRoomsAndMaterials,
  TIME_PRESET_LIGHTING,
  type BuildShadingSettings,
  type SimsBuildState,
} from '../build/buildModeTypes.ts';
import { BuildHammerBadgeIcon } from '../build/buildModeIcons.tsx';
import {
  deserializeHomeBuildState,
  serializeHomeBuildState,
} from '../build/homeLoftPresets.ts';
import {
  InGameHomeBuildOverlay,
  useHomeBuildController,
  WallPreviewTogglePill,
} from '../build/InGameHomeBuildOverlay.tsx';
import {
  WebglSimsBuildCanvas,
  type BuildCameraState,
  type WallDragSegment,
} from '../build/WebglSimsBuildCanvas.tsx';

const EMPTY_WALL_DRAG_LINES: ReadonlyArray<WallDragSegment> = [];

const LazyIsoSceneLabRoot = lazy(() => import('./lab/IsoSceneLabRoot.tsx'));

function isSceneModeQueryActive(): boolean {
  if (typeof window === 'undefined') return false;
  return new URLSearchParams(window.location.search).get('mode') === 'scene';
}

function projectUvToStagePx(
  uv: readonly [number, number],
  stageSize: { w: number; h: number },
  worldDims: { w: number; h: number },
  panPx: { x: number; y: number },
  zoom: number
): { sx: number; sy: number } {
  const sx = stageSize.w * 0.5 + panPx.x + (uv[0] - 0.5) * worldDims.w * zoom;
  const sy = stageSize.h * 0.5 + panPx.y + (uv[1] - 0.5) * worldDims.h * zoom;
  return { sx, sy };
}

function computeLoftNativeGameCamera(
  stageSize: { w: number; h: number },
  worldDims: { w: number; h: number },
  orthoHeightUnits: number,
  panPx: { x: number; y: number },
  zoom: number
): BuildCameraState {
  const h0 = Math.max(1, orthoHeightUnits * 0.5);
  const safeWh = Math.max(1, worldDims.h);
  const safeSh = Math.max(1, stageSize.h);
  const safeZoom = Math.max(0.1, zoom);
  const orthoHalfH = (h0 * safeSh) / (safeWh * safeZoom);
  const pxPerMeter = (safeWh * safeZoom) / (2.0 * h0);
  const dvx = -panPx.x / pxPerMeter;
  const dvy = panPx.y / pxPerMeter;
  const panX = 0.5 * (dvx / 0.70710677 - dvy / 0.38864663);
  const panZ = 0.5 * (-dvx / 0.70710677 - dvy / 0.38864663);
  return { panX, panZ, orthoHalfH };
}

const SCENE_MIN_ZOOM = 1.08;
const SCENE_MAX_ZOOM = 2.6;
const CAM_SPRING_SMOOTH_TIME_S = 0.42;
const ZOOM_SPRING_SMOOTH_TIME_S = 0.16;
const CAM_SPRING_MAX_SPEED_PX = 920;

type CameraMode = 'manual_hold' | 'focus_target' | 'room_entry_follow';

function resolveSafeMinZoom(
  stageSize: { w: number; h: number },
  worldDims: { w: number; h: number }
): number {
  const coverX = worldDims.w > 1 ? stageSize.w / worldDims.w : 1;
  const coverY = worldDims.h > 1 ? stageSize.h / worldDims.h : 1;
  return Math.max(SCENE_MIN_ZOOM, coverX * 1.03, coverY * 1.03);
}

function clampWithDeadzone(val: number, minB: number, maxB: number, deadzone = 0.001): number {
  if (minB >= maxB) return minB;
  if (Math.abs(val - minB) < deadzone) return minB;
  if (Math.abs(val - maxB) < deadzone) return maxB;
  return Math.max(minB, Math.min(maxB, val));
}

function clampSceneZoom(
  rawZoom: number,
  stageSize: { w: number; h: number },
  worldDims: { w: number; h: number }
): number {
  const minZoom = resolveSafeMinZoom(stageSize, worldDims);
  return Number(clampWithDeadzone(rawZoom, minZoom, SCENE_MAX_ZOOM).toFixed(3));
}

function clampScenePanPx(
  panX: number,
  panY: number,
  stageSize: { w: number; h: number },
  worldDims: { w: number; h: number },
  zoom: number
): { x: number; y: number } {
  const scaledW = worldDims.w * zoom;
  const scaledH = worldDims.h * zoom;
  const edgeCushionX = Math.min(10, scaledW * 0.015);
  const edgeCushionY = Math.min(10, scaledH * 0.015);
  const maxX = Math.max(0, (scaledW - stageSize.w) * 0.5 - edgeCushionX);
  const maxY = Math.max(0, (scaledH - stageSize.h) * 0.5 - edgeCushionY);
  return {
    x: clampWithDeadzone(panX, -maxX, maxX, 0.25),
    y: clampWithDeadzone(panY, -maxY, maxY, 0.25),
  };
}

function stepCriticallyDampedSpring2D(
  cur: { x: number; y: number },
  target: { x: number; y: number },
  vel: { x: number; y: number },
  smoothTime: number,
  maxSpeed: number,
  dt: number
): { pos: { x: number; y: number }; vel: { x: number; y: number } } {
  const omega = 2 / Math.max(0.0001, smoothTime);
  const x = omega * dt;
  const exp = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  let changeX = cur.x - target.x;
  let changeY = cur.y - target.y;
  const maxChange = maxSpeed * smoothTime;
  const changeLen = Math.hypot(changeX, changeY);
  if (changeLen > maxChange && changeLen > 0.0001) {
    const scale = maxChange / changeLen;
    changeX *= scale;
    changeY *= scale;
  }
  const clampedTargetX = cur.x - changeX;
  const clampedTargetY = cur.y - changeY;
  const tempX = (vel.x + omega * changeX) * dt;
  const tempY = (vel.y + omega * changeY) * dt;
  let nextVelX = (vel.x - omega * tempX) * exp;
  let nextVelY = (vel.y - omega * tempY) * exp;
  let nextX = clampedTargetX + (changeX + tempX) * exp;
  let nextY = clampedTargetY + (changeY + tempY) * exp;
  const origToTargetX = target.x - cur.x;
  const origToTargetY = target.y - cur.y;
  const outMinusTargetX = nextX - target.x;
  const outMinusTargetY = nextY - target.y;
  if (origToTargetX * outMinusTargetX + origToTargetY * outMinusTargetY > 0) {
    nextX = target.x;
    nextY = target.y;
    nextVelX = 0;
    nextVelY = 0;
  }
  return {
    pos: { x: nextX, y: nextY },
    vel: { x: nextVelX, y: nextVelY },
  };
}

function stepCriticallyDampedSpring1D(
  cur: number,
  target: number,
  vel: number,
  smoothTime: number,
  dt: number
): { pos: number; vel: number } {
  const omega = 2 / Math.max(0.0001, smoothTime);
  const x = omega * dt;
  const exp = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  const change = cur - target;
  const temp = (vel + omega * change) * dt;
  let nextVel = (vel - omega * temp) * exp;
  let next = target + (change + temp) * exp;
  if ((target - cur) * (next - target) > 0) {
    next = target;
    nextVel = 0;
  }
  return { pos: next, vel: nextVel };
}

function computeMinimalSafePanForUv(
  uv: readonly [number, number],
  kind: 'furniture' | 'adj_room',
  stageSize: { w: number; h: number },
  worldDims: { w: number; h: number },
  curPan: { x: number; y: number },
  zoom: number,
  topOffsetPx: number
): { targetPan: { x: number; y: number }; needsMotion: boolean } {
  const { sx, sy } = projectUvToStagePx(uv, stageSize, worldDims, curPan, zoom);
  const padX = kind === 'furniture' ? 96 : 92;
  const safeMinX = Math.min(stageSize.w * 0.5, padX);
  const safeMaxX = Math.max(stageSize.w * 0.5, stageSize.w - padX);
  const rawMinY = kind === 'furniture' ? topOffsetPx + 128 : topOffsetPx + 78;
  const rawMaxY = kind === 'furniture' ? stageSize.h - 110 : stageSize.h - 86;
  const midY = (rawMinY + rawMaxY) * 0.5;
  const safeMinY = rawMinY <= rawMaxY ? rawMinY : midY;
  const safeMaxY = rawMinY <= rawMaxY ? rawMaxY : midY;
  const dx = sx < safeMinX ? safeMinX - sx : sx > safeMaxX ? safeMaxX - sx : 0;
  const dy = sy < safeMinY ? safeMinY - sy : sy > safeMaxY ? safeMaxY - sy : 0;
  const clamped = clampScenePanPx(curPan.x + dx, curPan.y + dy, stageSize, worldDims, zoom);
  const needsMotion = Math.hypot(clamped.x - curPan.x, clamped.y - curPan.y) > 14;
  return {
    targetPan: needsMotion ? clamped : curPan,
    needsMotion,
  };
}

/**
 * Primary Isometric Room Render Engine (High-DPI Dual-Layer Empty Shell + Real-Time 2D+NH Furniture + Chibis).
 * Supports both live gameplay (`/`) and the interactive Shader Tuner Lab (`/?mode=scene`).
 */
export function RoomSceneStage({
  state,
  registries,
  currentVenue,
  currentZone,
  adjacentZones,
  onDispatch,
  onPushToast,
  onJumpToMap,
  onJumpToMessages,
  onJumpToVnDice,
  onOpenShop,
  onOpenSaveModal,
  openSceneLabNonce = 0,
  onStartNpcChat,
  onStartOverlapEvent,
  onRecordActionAnchor,
  onPreviewAction,
  emotionBurst = null,
  skyOverride = null,
  isHomeBuildOpen = false,
  onChangeHomeBuildOpen,
  onCorridorQuickSwitch,
}: {
  state: GameState;
  registries: RegistryBundle;
  currentVenue: VenueDef;
  currentZone: VenueZoneDef;
  adjacentZones: VenueZoneDef[];
  onDispatch: (action: GameAction) => void;
  onPushToast: (text: string) => void;
  onJumpToMap: () => void;
  onJumpToMessages: () => void;
  onJumpToVnDice: () => void;
  onOpenShop?: () => void;
  onOpenSaveModal?: () => void;
  openSceneLabNonce?: number;
  onStartNpcChat?: (npc: VenueNpcTrigger) => void;
  onStartOverlapEvent?: (npc: VenueNpcTrigger) => void;
  onRecordActionAnchor?: (pct: { xPct: number; yPct: number }) => void;
  onPreviewAction?: (action: GameAction | null) => void;
  emotionBurst?: ChibiEmotionBurst | null;
  skyOverride?: 'sun' | 'dawn' | 'sunset' | 'moon' | null;
  isHomeBuildOpen?: boolean;
  onChangeHomeBuildOpen?: (open: boolean) => void;
  onCorridorQuickSwitch?: () => void;
}): ReactElement {
  const [labActive, setLabActive] = useState<boolean>(() => isSceneModeQueryActive());
  const [params, setParams] = useState<SceneLabParams>(() => loadPersistedSceneParams());
  const [selectedAdjZoneId, setSelectedAdjZoneId] = useState<string | null>(null);
  const [activeNpcId, setActiveNpcId] = useState<string | null>(null);
  const [activeHotspotId, setActiveHotspotId] = useState<string | null>(null);
  const [selfActive, setSelfActive] = useState<boolean>(false);
  const [isCameraFocusing, setIsCameraFocusing] = useState<boolean>(false);
  const [enteringZoneId, setEnteringZoneId] = useState<string | null>(null);
  const [propPopPulse, setPropPopPulse] = useState<{ uv: [number, number]; nonce: number } | null>(null);
  const entryTimerRef = useRef<number | null>(null);
  const enteringZoneIdRef = useRef<string | null>(null);
  enteringZoneIdRef.current = enteringZoneId;
  const beginEntryRef = useRef<(z: VenueZoneDef) => void>(() => {});
  const onPreviewActionRef = useRef(onPreviewAction);
  onPreviewActionRef.current = onPreviewAction;
  const hasAnyFloatingUiRef = useRef<boolean>(false);
  hasAnyFloatingUiRef.current = Boolean(
    selectedAdjZoneId || activeHotspotId || activeNpcId || selfActive
  );
  const suppressHotspotClickRef = useRef<boolean>(false);
  const prevZoneSyncRef = useRef<{ venueId: string; zoneId: string } | null>(null);

  const camRuntimeRef = useRef<{
    mode: CameraMode;
    targetPan: { x: number; y: number };
    vel: { x: number; y: number };
    targetZoom: number;
    zoomVel: number;
    zoomAnchor: { x: number; y: number } | null;
    rafId: number | null;
    lastMs: number;
  }>({
    mode: 'manual_hold',
    targetPan: { x: 0, y: 0 },
    vel: { x: 0, y: 0 },
    targetZoom: 1.6,
    zoomVel: 0,
    zoomAnchor: null,
    rafId: null,
    lastMs: 0,
  });

  const stopCameraSpring = useCallback(() => {
    const rt = camRuntimeRef.current;
    if (rt.rafId !== null) {
      window.cancelAnimationFrame(rt.rafId);
      rt.rafId = null;
      setZoom(zoomRef.current);
      setPanPx(panPxRef.current);
    }
    rt.vel = { x: 0, y: 0 };
    rt.zoomVel = 0;
    rt.zoomAnchor = null;
    rt.lastMs = 0;
  }, []);

  const dismissAllFloatingUi = useCallback(() => {
    onPreviewActionRef.current?.(null);
    setSelectedAdjZoneId(null);
    setActiveHotspotId(null);
    setActiveNpcId(null);
    setSelfActive(false);
    const rt = camRuntimeRef.current;
    if (rt.mode === 'focus_target') {
      stopCameraSpring();
      rt.mode = 'manual_hold';
      rt.targetPan = panPxRef.current;
    }
    setIsCameraFocusing(false);
  }, [stopCameraSpring]);

  const prevLabNonceRef = useRef<number>(openSceneLabNonce);
  useEffect(() => {
    if (openSceneLabNonce !== prevLabNonceRef.current) {
      prevLabNonceRef.current = openSceneLabNonce;
      if (openSceneLabNonce > 0) setLabActive(true);
    }
  }, [openSceneLabNonce]);

  const handleExitLab = useCallback(() => {
    setParams(loadPersistedSceneParams());
    setLabActive(false);
  }, []);

  const focusRafRef = useRef<number | null>(null);
  const clearFocusingRaf = useCallback(() => {
    if (focusRafRef.current !== null) return;
    focusRafRef.current = window.requestAnimationFrame(() => {
      focusRafRef.current = null;
      setIsCameraFocusing(false);
    });
  }, []);

  useEffect(() => {
    return () => {
      stopCameraSpring();
      suppressHotspotClickRef.current = false;
      if (focusRafRef.current !== null) {
        window.cancelAnimationFrame(focusRafRef.current);
        focusRafRef.current = null;
      }
      if (entryTimerRef.current !== null) {
        window.clearTimeout(entryTimerRef.current);
        entryTimerRef.current = null;
      }
    };
  }, [stopCameraSpring]);

  const fallbackBgUrl = getRoomPlaceholderUrl(currentZone.id);
  const fallbackOccUrl = getRoomOccluderPlaceholderUrl(currentZone.id);

  const canBuildVenue =
    currentVenue.id === 'ginza_boss_loft' ||
    currentVenue.isBuildable ||
    Boolean(state.godModeBuild);
  const serializedVenueBuild =
    currentVenue.id === 'ginza_boss_loft'
      ? state.homeBuild
      : state.venueBuilds?.[currentVenue.id];
  const hasVenueBuild =
    currentVenue.id === 'ginza_boss_loft' || Boolean(state.venueBuilds?.[currentVenue.id]);
  const isLive3dLoft = hasVenueBuild || (canBuildVenue && isHomeBuildOpen);
  const homeBuildActive = isLive3dLoft && isHomeBuildOpen;
  const persistedLoftState = useMemo(
    () =>
      propagateEssentialLocks(
        deserializeHomeBuildState(serializedVenueBuild),
        currentVenue.id
      ),
    [currentVenue.id, serializedVenueBuild]
  );
  const [draftLoftState, setDraftLoftState] = useState<SimsBuildState>(() => persistedLoftState);
  const [draftPresetId, setDraftPresetId] = useState<string>(
    serializedVenueBuild?.presetId ?? 'loft_standard'
  );
  const [homeBuildCam, setHomeBuildCam] = useState<BuildCameraState>({
    panX: 0.0,
    panZ: -0.3,
    orthoHalfH: 8.8,
  });
  const [buildShadingPatch, setBuildShadingPatch] = useState<Partial<BuildShadingSettings>>({});

  const activeLoftBuildState = homeBuildActive ? draftLoftState : persistedLoftState;
  const { rooms: loftRooms, cellToRoom: loftCellToRoom } = useMemo(
    () => detectRoomsAndMaterials(activeLoftBuildState),
    [activeLoftBuildState]
  );

  const homeBuildCtrl = useHomeBuildController({
    buildState: draftLoftState,
    rooms: loftRooms,
    cellToRoom: loftCellToRoom,
    onUpdateBuildState: setDraftLoftState,
    onChangePresetId: setDraftPresetId,
    venueId: currentVenue.id,
  });
  const resetHomeBuildHistoryRef = useRef(homeBuildCtrl.resetHistory);
  resetHomeBuildHistoryRef.current = homeBuildCtrl.resetHistory;

  const prevHomeBuildActiveRef = useRef<boolean>(false);
  useEffect(() => {
    const wasActive = prevHomeBuildActiveRef.current;
    prevHomeBuildActiveRef.current = homeBuildActive;
    if (homeBuildActive && !wasActive) {
      setDraftLoftState(persistedLoftState);
      setDraftPresetId(serializedVenueBuild?.presetId ?? 'loft_standard');
      setHomeBuildCam({ panX: 0.0, panZ: -0.3, orthoHalfH: 8.8 });
      resetHomeBuildHistoryRef.current();
    }
  }, [homeBuildActive, persistedLoftState, serializedVenueBuild?.presetId]);

  const rawBundle = useMemo(
    () =>
      resolveZoneRenderBundle(
        currentZone.id,
        currentVenue.name,
        currentZone.label,
        'current_game_zone',
        fallbackBgUrl,
        fallbackOccUrl
      ),
    [currentZone.id, currentVenue.name, currentZone.label, fallbackBgUrl, fallbackOccUrl]
  );

  const bundle = useMemo(() => {
    if (!isLive3dLoft) return rawBundle;
    const oh = 24.0;
    const ar = 1.25;
    const safeSpawn = resolveSafeLoftSpawnXZ(activeLoftBuildState);
    return {
      ...rawBundle,
      orthoHeightUnits: oh,
      buildingOrthoHeightUnits: oh,
      aspectRatio: ar,
      floorY: 0.0,
      roomZoom: 1.36,
      activeCenterUv: worldXZToIsoUv(0.0, -0.3, oh, ar),
      activeRadiusUv: [0.34, 0.30] as [number, number],
      bossUv: worldXZToIsoUv(safeSpawn[0], safeSpawn[1], oh, ar),
      guestUv: worldXZToIsoUv(3.5, 0.2, oh, ar),
      placedProps: buildStateToGamePlacedProps(activeLoftBuildState, loftCellToRoom, oh, ar),
      venueNav: buildStateToVenueNav(activeLoftBuildState, loftRooms, loftCellToRoom, currentVenue.id),
    };
  }, [activeLoftBuildState, currentVenue.id, isLive3dLoft, loftCellToRoom, loftRooms, rawBundle]);

  const stageRootRef = useRef<HTMLDivElement | null>(null);
  const stageAreaRef = useRef<HTMLDivElement | null>(null);
  const worldBoxRef = useRef<HTMLDivElement | null>(null);
  const topOffsetPx = useTopBannerClearancePx(stageRootRef);
  const topOffsetPxRef = useRef<number>(topOffsetPx);
  topOffsetPxRef.current = topOffsetPx;
  const [stageSize, setStageSize] = useState<{ w: number; h: number }>({ w: 412, h: 640 });
  const stageSizeRef = useRef<{ w: number; h: number }>(stageSize);
  stageSizeRef.current = stageSize;

  const worldBoxDims = useMemo(
    () => computeWorldBoxDims(stageSize.w, stageSize.h, bundle.aspectRatio),
    [stageSize.w, stageSize.h, bundle.aspectRatio]
  );
  const worldBoxDimsRef = useRef<{ w: number; h: number }>(worldBoxDims);
  worldBoxDimsRef.current = worldBoxDims;

  const [zoom, setZoom] = useState<number>(bundle.roomZoom);
  const [panPx, setPanPx] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const zoomRef = useRef<number>(zoom);
  zoomRef.current = zoom;
  const panPxRef = useRef<{ x: number; y: number }>(panPx);
  panPxRef.current = panPx;
  const [resolvedFallbackOccUrl, setResolvedFallbackOccUrl] = useState<string | null>(null);

  const bossBubbleDomRef = useRef<HTMLDivElement | null>(null);
  const guestBubbleDomRef = useRef<HTMLDivElement | null>(null);
  const walkCtrlRef = useRef<ChibiWalkController | null>(null);
  const glRedrawRef = useRef<(() => void) | null>(null);
  const liveLoftGameCamRef = useRef<BuildCameraState | null>(null);
  const isLive3dLoftRef = useRef<boolean>(isLive3dLoft);
  isLive3dLoftRef.current = isLive3dLoft;
  const bundleOrthoHeightRef = useRef<number>(bundle.orthoHeightUnits);
  bundleOrthoHeightRef.current = bundle.orthoHeightUnits;
  const bossUvFallbackRef = useRef<readonly [number, number]>(bundle.bossUv);
  bossUvFallbackRef.current = bundle.bossUv;
  const guestUvFallbackRef = useRef<readonly [number, number]>(bundle.guestUv);
  guestUvFallbackRef.current = bundle.guestUv;

  const applyWorldTransformDom = useCallback((pan: { x: number; y: number }, z: number) => {
    const el = worldBoxRef.current;
    if (el) {
      el.style.transform = `translate3d(${pan.x.toFixed(2)}px, ${pan.y.toFixed(2)}px, 0) scale(${z.toFixed(4)})`;
    }
    const curStage = stageSizeRef.current;
    const curWorld = worldBoxDimsRef.current;
    if (isLive3dLoftRef.current) {
      liveLoftGameCamRef.current = computeLoftNativeGameCamera(
        curStage,
        curWorld,
        bundleOrthoHeightRef.current,
        pan,
        z
      );
      glRedrawRef.current?.();
    }
    const bossEl = bossBubbleDomRef.current;
    if (bossEl) {
      const bUv = walkCtrlRef.current?.liveStateRef.current?.boss.uv ?? bossUvFallbackRef.current;
      const bp = projectUvToStagePx(bUv, curStage, curWorld, pan, z);
      bossEl.style.left = `${bp.sx.toFixed(1)}px`;
      bossEl.style.top = `${(bp.sy - 52).toFixed(1)}px`;
    }
    const guestEl = guestBubbleDomRef.current;
    if (guestEl) {
      const gUv = walkCtrlRef.current?.liveStateRef.current?.guest.uv ?? guestUvFallbackRef.current;
      const gp = projectUvToStagePx(gUv, curStage, curWorld, pan, z);
      guestEl.style.left = `${(gp.sx + 16).toFixed(1)}px`;
      guestEl.style.top = `${(gp.sy - 58).toFixed(1)}px`;
    }
  }, []);

  const ensureCamSpringLoop = useCallback(() => {
    const rt = camRuntimeRef.current;
    if (rt.rafId !== null) return;
    rt.lastMs = performance.now();

    const tick = (now: number) => {
      const dt = clampWithDeadzone((now - rt.lastMs) / 1000, 0.001, 0.05, 0.0001);
      rt.lastMs = now;
      const curStage = stageSizeRef.current;
      const curWorld = worldBoxDimsRef.current;

      const prevZoom = zoomRef.current;
      const safeTargetZoom = clampSceneZoom(rt.targetZoom, curStage, curWorld);
      rt.targetZoom = safeTargetZoom;
      const steppedZ = stepCriticallyDampedSpring1D(
        prevZoom,
        safeTargetZoom,
        rt.zoomVel,
        ZOOM_SPRING_SMOOTH_TIME_S,
        dt
      );
      const nextZoom = clampSceneZoom(steppedZ.pos, curStage, curWorld);
      rt.zoomVel = steppedZ.vel;

      let basePan = panPxRef.current;
      if (rt.zoomAnchor && Math.abs(nextZoom - prevZoom) > 0.00015) {
        const ratio = nextZoom / Math.max(0.0001, prevZoom);
        basePan = clampScenePanPx(
          rt.zoomAnchor.x - (rt.zoomAnchor.x - basePan.x) * ratio,
          rt.zoomAnchor.y - (rt.zoomAnchor.y - basePan.y) * ratio,
          curStage,
          curWorld,
          nextZoom
        );
        rt.targetPan = clampScenePanPx(
          rt.zoomAnchor.x - (rt.zoomAnchor.x - rt.targetPan.x) * ratio,
          rt.zoomAnchor.y - (rt.zoomAnchor.y - rt.targetPan.y) * ratio,
          curStage,
          curWorld,
          nextZoom
        );
      }

      const clampedTarget = clampScenePanPx(
        rt.targetPan.x,
        rt.targetPan.y,
        curStage,
        curWorld,
        nextZoom
      );
      rt.targetPan = clampedTarget;

      const stepped = stepCriticallyDampedSpring2D(
        basePan,
        clampedTarget,
        rt.vel,
        CAM_SPRING_SMOOTH_TIME_S,
        CAM_SPRING_MAX_SPEED_PX,
        dt
      );
      const nextPan = clampScenePanPx(
        stepped.pos.x,
        stepped.pos.y,
        curStage,
        curWorld,
        nextZoom
      );
      rt.vel = stepped.vel;
      zoomRef.current = nextZoom;
      panPxRef.current = nextPan;
      applyWorldTransformDom(nextPan, nextZoom);

      const panDist = Math.hypot(clampedTarget.x - nextPan.x, clampedTarget.y - nextPan.y);
      const panSpeed = Math.hypot(rt.vel.x, rt.vel.y);
      const zoomDist = Math.abs(safeTargetZoom - nextZoom);
      const zoomSpeed = Math.abs(rt.zoomVel);

      if (panDist <= 1.0 && panSpeed <= 5 && zoomDist <= 0.0008 && zoomSpeed <= 0.008) {
        zoomRef.current = safeTargetZoom;
        panPxRef.current = clampedTarget;
        rt.vel = { x: 0, y: 0 };
        rt.zoomVel = 0;
        rt.zoomAnchor = null;
        rt.rafId = null;
        if (rt.mode === 'focus_target') {
          rt.mode = 'manual_hold';
        }
        applyWorldTransformDom(clampedTarget, safeTargetZoom);
        setZoom(safeTargetZoom);
        setPanPx(clampedTarget);
        setIsCameraFocusing(false);
        return;
      }

      rt.rafId = window.requestAnimationFrame(tick);
    };

    rt.rafId = window.requestAnimationFrame(tick);
  }, [applyWorldTransformDom]);

  const nudgeCameraForTargetUv = useCallback(
    (uv: readonly [number, number], kind: 'furniture' | 'adj_room') => {
      const { targetPan, needsMotion } = computeMinimalSafePanForUv(
        uv,
        kind,
        stageSizeRef.current,
        worldBoxDimsRef.current,
        panPxRef.current,
        zoomRef.current,
        topOffsetPxRef.current
      );
      const rt = camRuntimeRef.current;
      if (!needsMotion) {
        stopCameraSpring();
        rt.mode = 'manual_hold';
        rt.targetPan = panPxRef.current;
        setIsCameraFocusing(false);
        return;
      }
      rt.mode = 'focus_target';
      rt.targetPan = targetPan;
      setIsCameraFocusing(true);
      ensureCamSpringLoop();
    },
    [ensureCamSpringLoop, stopCameraSpring]
  );

  const stepRoomEntryFollow = useCallback(
    (bossUv: readonly [number, number], isBossWalking: boolean) => {
      const rt = camRuntimeRef.current;
      if (rt.mode !== 'room_entry_follow' || !isBossWalking) return;
      const curStage = stageSizeRef.current;
      const curWorld = worldBoxDimsRef.current;
      const curZoom = zoomRef.current;
      const curTarget = rt.targetPan;
      const projected = projectUvToStagePx(bossUv, curStage, curWorld, curTarget, curZoom);
      const cx = curStage.w * 0.5;
      const cy = curStage.h * 0.5 + topOffsetPxRef.current * 0.25;
      const halfX = curStage.w * 0.16;
      const halfY = curStage.h * 0.13;
      const minX = cx - halfX;
      const maxX = cx + halfX;
      const minY = cy - halfY;
      const maxY = cy + halfY;
      const dx = projected.sx < minX ? minX - projected.sx : projected.sx > maxX ? maxX - projected.sx : 0;
      const dy = projected.sy < minY ? minY - projected.sy : projected.sy > maxY ? maxY - projected.sy : 0;
      if (Math.abs(dx) <= 0.5 && Math.abs(dy) <= 0.5) return;
      const nextTarget = clampScenePanPx(curTarget.x + dx, curTarget.y + dy, curStage, curWorld, curZoom);
      if (Math.hypot(nextTarget.x - curTarget.x, nextTarget.y - curTarget.y) <= 0.5) return;
      rt.targetPan = nextTarget;
      ensureCamSpringLoop();
    },
    [ensureCamSpringLoop]
  );

  useEffect(() => {
    if (labActive) return;
    const el = stageAreaRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const cr = entry.contentRect;
        if (cr.width > 0 && cr.height > 0) {
          setStageSize({ w: cr.width, h: cr.height });
        }
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [labActive]);

  useEffect(() => {
    if (labActive || homeBuildActive) return;
    const el = stageRootRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (Math.abs(e.deltaY) < 0.5) return;
      if (hasAnyFloatingUiRef.current) {
        dismissAllFloatingUi();
      }
      const rt = camRuntimeRef.current;
      rt.mode = 'manual_hold';
      if (focusRafRef.current === null) {
        focusRafRef.current = window.requestAnimationFrame(() => {
          focusRafRef.current = null;
          setIsCameraFocusing(false);
        });
      }
      const factor = clampWithDeadzone(Math.exp(-e.deltaY * 0.0016), 0.78, 1.28, 0.001);
      rt.targetZoom = clampSceneZoom(
        rt.targetZoom * factor,
        stageSizeRef.current,
        worldBoxDimsRef.current
      );
      const rect = el.getBoundingClientRect();
      rt.zoomAnchor = {
        x: e.clientX - rect.left - rect.width * 0.5,
        y: e.clientY - rect.top - rect.height * 0.5,
      };
      ensureCamSpringLoop();
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [dismissAllFloatingUi, ensureCamSpringLoop, homeBuildActive, labActive]);

  useLayoutEffect(() => {
    if (!homeBuildActive) {
      applyWorldTransformDom(panPxRef.current, zoomRef.current);
    }
  }, [applyWorldTransformDom, homeBuildActive]);

  const activeCenterU = bundle.activeCenterUv[0];
  const activeCenterV = bundle.activeCenterUv[1];
  useLayoutEffect(() => {
    suppressHotspotClickRef.current = false;
    onPreviewActionRef.current?.(null);
    setSelectedAdjZoneId(null);
    setActiveNpcId(null);
    setActiveHotspotId(null);
    setSelfActive(false);
    setEnteringZoneId(null);
    enteringZoneIdRef.current = null;
    if (entryTimerRef.current !== null) {
      window.clearTimeout(entryTimerRef.current);
      entryTimerRef.current = null;
    }

    const prev = prevZoneSyncRef.current;
    prevZoneSyncRef.current = { venueId: bundle.venueId, zoneId: bundle.zoneId };
    const isSameVenueRoomSwitch = Boolean(prev && prev.venueId === bundle.venueId && prev.zoneId !== bundle.zoneId);

    if (!isSameVenueRoomSwitch) {
      stopCameraSpring();
      camRuntimeRef.current.mode = 'manual_hold';
      setIsCameraFocusing(false);
      const safeZoom = clampSceneZoom(bundle.roomZoom, stageSizeRef.current, worldBoxDimsRef.current);
      const rawPan = computeCenteredPanPx(
        [activeCenterU, activeCenterV],
        worldBoxDimsRef.current,
        safeZoom
      );
      const clampedPan = clampScenePanPx(
        rawPan.x,
        rawPan.y,
        stageSizeRef.current,
        worldBoxDimsRef.current,
        safeZoom
      );
      zoomRef.current = safeZoom;
      panPxRef.current = clampedPan;
      camRuntimeRef.current.targetZoom = safeZoom;
      camRuntimeRef.current.targetPan = clampedPan;
      applyWorldTransformDom(clampedPan, safeZoom);
      setZoom(safeZoom);
      setPanPx(clampedPan);
      return;
    }

    setIsCameraFocusing(false);
    const curStage = stageSizeRef.current;
    const curWorld = worldBoxDimsRef.current;
    const curZoom = zoomRef.current;
    const curPan = panPxRef.current;
    const proj = projectUvToStagePx([activeCenterU, activeCenterV], curStage, curWorld, curPan, curZoom);
    const minX = curStage.w * 0.28;
    const maxX = curStage.w * 0.72;
    const rawMinY = topOffsetPxRef.current + 96;
    const rawMaxY = curStage.h - 96;
    const midY = (rawMinY + rawMaxY) * 0.5;
    const minY = rawMinY <= rawMaxY ? rawMinY : midY;
    const maxY = rawMinY <= rawMaxY ? rawMaxY : midY;
    const dx = proj.sx < minX ? minX - proj.sx : proj.sx > maxX ? maxX - proj.sx : 0;
    const dy = proj.sy < minY ? minY - proj.sy : proj.sy > maxY ? maxY - proj.sy : 0;
    if (Math.hypot(dx, dy) > 8) {
      const nextTarget = clampScenePanPx(curPan.x + dx, curPan.y + dy, curStage, curWorld, curZoom);
      camRuntimeRef.current.mode = 'focus_target';
      camRuntimeRef.current.targetPan = nextTarget;
      ensureCamSpringLoop();
    } else {
      camRuntimeRef.current.mode = 'manual_hold';
      camRuntimeRef.current.targetPan = curPan;
    }
  }, [activeCenterU, activeCenterV, applyWorldTransformDom, bundle.roomZoom, bundle.venueId, bundle.zoneId, ensureCamSpringLoop, stopCameraSpring]);

  useLayoutEffect(() => {
    const safeZoom = clampSceneZoom(zoomRef.current, stageSize, worldBoxDims);
    camRuntimeRef.current.targetZoom = clampSceneZoom(camRuntimeRef.current.targetZoom, stageSize, worldBoxDims);
    const clampedPan = clampScenePanPx(panPxRef.current.x, panPxRef.current.y, stageSize, worldBoxDims, safeZoom);
    const clampedTarget = clampScenePanPx(
      camRuntimeRef.current.targetPan.x,
      camRuntimeRef.current.targetPan.y,
      stageSize,
      worldBoxDims,
      safeZoom
    );
    camRuntimeRef.current.targetPan = clampedTarget;
    if (Math.abs(safeZoom - zoomRef.current) > 0.001) {
      zoomRef.current = safeZoom;
      setZoom(safeZoom);
    }
    if (Math.hypot(clampedPan.x - panPxRef.current.x, clampedPan.y - panPxRef.current.y) > 0.5) {
      panPxRef.current = clampedPan;
      setPanPx(clampedPan);
    }
  }, [stageSize, worldBoxDims]);

  useEffect(() => {
    if (bundle.layerMode === 'dual_baked' || !bundle.rawOccFallbackUrl) {
      setResolvedFallbackOccUrl(null);
      return;
    }
    let cancelled = false;
    resolveReconstructedOccluderUrl(currentZone.id, bundle.rawOccFallbackUrl)
      .then((url) => {
        if (!cancelled) setResolvedFallbackOccUrl(url);
      })
      .catch(() => {
        if (!cancelled) setResolvedFallbackOccUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [bundle.layerMode, bundle.rawOccFallbackUrl, currentZone.id]);

  // Present NPCs at current venue for ChibiInteractionCard
  const presentNpcs = useMemo<VenueNpcTrigger[]>(() => {
    const out: VenueNpcTrigger[] = [];
    for (const [npcId, pres] of Object.entries(state.npcPresence)) {
      if (!pres || pres.venueId !== currentVenue.id) continue;
      const npcMeta = registries.characters.npcs.find((n) => n.id === npcId);
      const slotIdx = out.length % DEBUG_PLACEHOLDER_SLOTS.length;
      const slot = DEBUG_PLACEHOLDER_SLOTS[slotIdx];
      out.push({
        npcId,
        displayName: npcMeta?.displayName ?? slot.displayName,
        slotKey: slot.slotKey,
        tachiUrl: slot.tachiUrl,
        activityLabel: fmtNpcActivityLabel(pres.activity),
      });
    }
    return out;
  }, [currentVenue.id, registries.characters.npcs, state.npcPresence]);

  const activeWindowAppt = useMemo(
    () =>
      currentVenue.id === 'spa_hq'
        ? state.appointments.find(
            (a) =>
              a.status === 'scheduled' &&
              state.worldMinutes >= a.startWorldMin - 15 &&
              state.worldMinutes < a.endWorldMin
          ) ?? null
        : null,
    [currentVenue.id, state.appointments, state.worldMinutes]
  );

  const hasCrossing = presentNpcs.length >= 2 && Boolean(activeWindowAppt);

  const baseFurnitureHotspots = useMemo(
    () =>
      resolveVenueFurnitureHotspots(state, currentVenue, currentZone, bundle, registries).filter(
        (hs) => hs.zoneId === currentZone.id || isLive3dLoft
      ),
    [bundle, currentVenue, currentZone, isLive3dLoft, registries, state]
  );

  const furnitureHotspots = useMemo(
    () =>
      isLive3dLoft
        ? buildStateToGameHotspots(activeLoftBuildState, baseFurnitureHotspots, bundle.orthoHeightUnits, bundle.aspectRatio)
        : baseFurnitureHotspots,
    [activeLoftBuildState, baseFurnitureHotspots, bundle.aspectRatio, bundle.orthoHeightUnits, isLive3dLoft]
  );

  const activeHotspot = useMemo(() => {
    const primary = furnitureHotspots.find((h) => h.id === activeHotspotId) ?? null;
    if (!primary) return null;
    const coLocated = furnitureHotspots.filter(
      (h) =>
        h.id !== primary.id &&
        Math.hypot(h.uv[0] - primary.uv[0], h.uv[1] - primary.uv[1]) < 0.045
    );
    if (coLocated.length === 0) return primary;
    const seenIds = new Set(primary.actions.map((a) => a.id));
    const mergedActions = [...primary.actions];
    for (const child of coLocated) {
      for (const act of child.actions) {
        if (!seenIds.has(act.id)) {
          seenIds.add(act.id);
          mergedActions.push(act);
        }
      }
    }
    return { ...primary, actions: mergedActions };
  }, [activeHotspotId, furnitureHotspots]);

  const effectiveNpcs = useMemo<VenueNpcTrigger[]>(
    () =>
      presentNpcs.length > 0
        ? presentNpcs
        : [
            {
              npcId: 'standin_guest',
              displayName: DEBUG_PLACEHOLDER_SLOTS[0].displayName,
              slotKey: DEBUG_PLACEHOLDER_SLOTS[0].slotKey,
              tachiUrl: DEBUG_PLACEHOLDER_SLOTS[0].tachiUrl,
              activityLabel: '店內休憩',
            },
          ],
    [presentNpcs]
  );

  const selectedNpc = useMemo(
    () => effectiveNpcs.find((n) => n.npcId === activeNpcId) ?? effectiveNpcs[0],
    [activeNpcId, effectiveNpcs]
  );

  // Survey H1=(a): Panning (from anywhere on stage, including over furniture hitboxes) AND direct adjacent-room click
  const handleStagePointerDown = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return;
      if ((e.target as HTMLElement).closest('[data-floating-ui="true"]')) return;
      const dismissedOnDown = suppressHotspotClickRef.current;
      const downX = e.clientX;
      const downY = e.clientY;
      const startX = e.clientX - panPxRef.current.x;
      const startY = e.clientY - panPxRef.current.y;
      let moved = false;

      const onMove = (ev: PointerEvent) => {
        if (!moved && Math.hypot(ev.clientX - downX, ev.clientY - downY) >= 6) {
          moved = true;
          suppressHotspotClickRef.current = true;
          if (hasAnyFloatingUiRef.current) {
            dismissAllFloatingUi();
          }
          stopCameraSpring();
          camRuntimeRef.current.mode = 'manual_hold';
          clearFocusingRaf();
          if (focusRafRef.current === null) {
            focusRafRef.current = window.requestAnimationFrame(() => {
              focusRafRef.current = null;
              setIsCameraFocusing(false);
            });
          }
        }
        if (moved) {
          const nextPan = clampScenePanPx(
            ev.clientX - startX,
            ev.clientY - startY,
            stageSizeRef.current,
            worldBoxDimsRef.current,
            zoomRef.current
          );
          panPxRef.current = nextPan;
          camRuntimeRef.current.targetPan = nextPan;
          applyWorldTransformDom(nextPan, zoomRef.current);
        }
      };

      const onUp = (ev: PointerEvent) => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);

        if (moved) {
          setPanPx(panPxRef.current);
          window.setTimeout(() => {
            suppressHotspotClickRef.current = false;
          }, 0);
          return;
        }

        if (dismissedOnDown) {
          return;
        }

        if (worldBoxRef.current) {
          const rect = worldBoxRef.current.getBoundingClientRect();
          if (!isLive3dLoftRef.current && rect.width > 1 && rect.height > 1) {
            const u = (ev.clientX - rect.left) / rect.width;
            const v = (ev.clientY - rect.top) / rect.height;
            let bestAz: VenueZoneDef | null = null;
            if (bundle.venueNav) {
              const floorZoneId = findRoomZoneAtUv(
                bundle.venueNav,
                u,
                v,
                bundle.floorY,
                bundle.orthoHeightUnits,
                bundle.aspectRatio,
                0,
              );
              if (floorZoneId !== currentZone.id) {
                if (floorZoneId) {
                  bestAz = adjacentZones.find((az) => az.id === floorZoneId) ?? null;
                }
                if (!bestAz) {
                  const midZoneId = findRoomZoneAtUv(
                    bundle.venueNav,
                    u,
                    v,
                    bundle.floorY + 1.0,
                    bundle.orthoHeightUnits,
                    bundle.aspectRatio,
                    0,
                  );
                  if (midZoneId && midZoneId !== currentZone.id) {
                    bestAz = adjacentZones.find((az) => az.id === midZoneId) ?? null;
                  }
                }
              }
            } else {
              const pad = 0.015;
              let bestDist = Infinity;
              for (const az of adjacentZones) {
                const box = bundle.siblingBoxes[az.id];
                if (!box) continue;
                if (
                  u >= box.minUv[0] - pad &&
                  u <= box.maxUv[0] + pad &&
                  v >= box.minUv[1] - pad &&
                  v <= box.maxUv[1] + pad
                ) {
                  const ctr = bundle.siblingCenters[az.id] ?? [
                    0.5 * (box.minUv[0] + box.maxUv[0]),
                    0.5 * (box.minUv[1] + box.maxUv[1]),
                  ];
                  const d = Math.hypot(u - ctr[0], v - ctr[1]);
                  if (d < bestDist) {
                    bestDist = d;
                    bestAz = az;
                  }
                }
              }
            }
            if (bestAz) {
              if (selectedAdjZoneId === bestAz.id) {
                beginEntryRef.current(bestAz);
                setSelectedAdjZoneId(null);
              } else {
                setSelectedAdjZoneId(bestAz.id);
                setActiveNpcId(null);
                setActiveHotspotId(null);
                setSelfActive(false);
                const ctrUv = bundle.siblingCenters[bestAz.id] ?? bundle.activeCenterUv;
                nudgeCameraForTargetUv(ctrUv, 'adj_room');
              }
              return;
            }
          }
          dismissAllFloatingUi();
        }
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    },
    [
      adjacentZones,
      applyWorldTransformDom,
      bundle.activeCenterUv,
      bundle.aspectRatio,
      bundle.floorY,
      bundle.orthoHeightUnits,
      bundle.siblingBoxes,
      bundle.siblingCenters,
      bundle.venueNav,
      currentZone.id,
      dismissAllFloatingUi,
      nudgeCameraForTargetUv,
      selectedAdjZoneId,
      stopCameraSpring,
    ]
  );

  const protagUrls = getProtagonistPlaceholderUrls();
  const slot1 = DEBUG_PLACEHOLDER_SLOTS[0];
  const chibiActors = useMemo<SceneChibiActorSpec[]>(
    () => [
      { id: 'boss', colorUrl: protagUrls.isoUrl, uv: bundle.bossUv },
      { id: 'guest', colorUrl: slot1.isoUrl, uv: bundle.guestUv },
    ],
    [protagUrls.isoUrl, slot1.isoUrl, bundle.bossUv, bundle.guestUv]
  );

  const actorDomRefs = useRef<Partial<Record<'boss' | 'guest', HTMLDivElement | null>>>({});
  const registerActorDomRef = useCallback(
    (id: 'boss' | 'guest', el: HTMLDivElement | null) => {
      actorDomRefs.current[id] = el;
    },
    [],
  );
  const activeRoomProps = useMemo(
    () => bundle.placedProps.filter((p) => p.isActiveRoom),
    [bundle.placedProps],
  );
  const hotspotObstacleUvs = useMemo(
    () => furnitureHotspots.map((hs) => hs.uv),
    [furnitureHotspots],
  );

  const walkCtrl = useChibiWalkController({
    bundle,
    activeProps: activeRoomProps,
    extraObstacleUvs: hotspotObstacleUvs,
    fpsMode: 60,
    enableGuestRoam: true,
    pauseGuestRoam: Boolean(activeNpcId || activeHotspotId || enteringZoneId),
    showGizmos: false,
    disabled: labActive,
    onFrameTick: (st) => {
      glRedrawRef.current?.();
      for (const id of ['boss', 'guest'] as const) {
        const el = actorDomRefs.current[id];
        if (!el) continue;
        el.style.left = `${(st[id].uv[0] * 100).toFixed(3)}%`;
        el.style.top = `${(st[id].uv[1] * 100).toFixed(3)}%`;
        el.style.zIndex = String(810 + Math.round(st[id].uv[1] * 100));
      }
      stepRoomEntryFollow(st.boss.uv, st.boss.waypointsUv.length > 0);
    },
  });
  walkCtrlRef.current = walkCtrl;

  const beginSmoothRoomEntry = useCallback(
    (targetZone: VenueZoneDef) => {
      if (enteringZoneId) return;
      const tgtCenter = bundle.siblingCenters[targetZone.id] ?? bundle.bossUv;
      const tgtBox = bundle.siblingBoxes[targetZone.id] ?? null;

      setActiveHotspotId(null);
      setActiveNpcId(null);
      setSelectedAdjZoneId(null);
      setSelfActive(false);
      setIsCameraFocusing(false);
      enteringZoneIdRef.current = targetZone.id;
      setEnteringZoneId(targetZone.id);

      camRuntimeRef.current.mode = 'room_entry_follow';
      camRuntimeRef.current.targetPan = panPxRef.current;

      let switched = false;
      const triggerZoneSwitch = () => {
        if (switched) return;
        switched = true;
        if (entryTimerRef.current !== null) {
          window.clearTimeout(entryTimerRef.current);
          entryTimerRef.current = null;
        }
        setEnteringZoneId(null);
        onDispatch({ type: 'MOVE_ZONE', targetZoneId: targetZone.id });
      };

      entryTimerRef.current = window.setTimeout(triggerZoneSwitch, 12000);
      walkCtrl.commandBossWalkToRoom(targetZone.id, tgtCenter, tgtBox, triggerZoneSwitch);
    },
    [
      bundle.bossUv,
      bundle.siblingBoxes,
      bundle.siblingCenters,
      enteringZoneId,
      onDispatch,
      walkCtrl,
    ],
  );
  beginEntryRef.current = beginSmoothRoomEntry;

  const activeSky = skyOverride ?? state.clock.skyIcon;
  const activeWeather = state.clock.weather;
  const skyPreset = resolveSkyWeatherLighting(activeSky, activeWeather);
  const selectedAdjCenterUv =
    selectedAdjZoneId && bundle.siblingCenters[selectedAdjZoneId]
      ? bundle.siblingCenters[selectedAdjZoneId]
      : null;
  const selectedAdjZone = selectedAdjZoneId
    ? adjacentZones.find((z) => z.id === selectedAdjZoneId) ?? null
    : null;
  const selectedAdjScreenPos =
    selectedAdjCenterUv && selectedAdjZone
      ? projectUvToStagePx(selectedAdjCenterUv, stageSize, worldBoxDims, panPx, zoom)
      : null;

  const bossUvLive = walkCtrl.liveStateRef.current?.boss.uv ?? bundle.bossUv;
  const bossScreenPos = projectUvToStagePx(bossUvLive, stageSize, worldBoxDims, panPx, zoom);
  const guestUvLive = walkCtrl.liveStateRef.current?.guest.uv ?? bundle.guestUv;
  const guestScreenPos = projectUvToStagePx(guestUvLive, stageSize, worldBoxDims, panPx, zoom);
  const hotspotScreenPos = activeHotspot
    ? projectUvToStagePx(activeHotspot.uv, stageSize, worldBoxDims, panPx, zoom)
    : null;

  const loftBuildSettings = useMemo<BuildShadingSettings>(() => {
    const preset = skyToBuildTimePreset(activeSky, state.clock.hour);
    const tp = TIME_PRESET_LIGHTING[preset];
    return {
      ...DEFAULT_BUILD_SHADING,
      timePreset: preset,
      sunAzimuthDeg: tp.sunAzimuthDeg,
      sunElevationDeg: tp.sunElevationDeg,
      ...buildShadingPatch,
    };
  }, [activeSky, buildShadingPatch, state.clock.hour]);

  const selectedLoftPropId = useMemo(() => {
    if (!isLive3dLoft || !activeHotspotId) return null;
    const idx = activeHotspotId.indexOf('__');
    return idx >= 0 ? activeHotspotId.slice(idx + 2) : null;
  }, [activeHotspotId, isLive3dLoft]);

  const selectedBakedPropInstanceId = useMemo(() => {
    if (isLive3dLoft || !activeHotspot) return null;
    let bestId: string | null = null;
    let bestDist = 0.11;
    for (const p of activeRoomProps) {
      const d = Math.hypot(p.uv[0] - activeHotspot.uv[0], p.uv[1] - activeHotspot.uv[1]);
      if (d < bestDist) {
        bestDist = d;
        bestId = p.instanceId;
      }
    }
    return bestId;
  }, [activeHotspot, activeRoomProps, isLive3dLoft]);

  const selectedActorId: 'boss' | 'guest' | null = activeNpcId
    ? 'guest'
    : selfActive
      ? 'boss'
      : null;

  const selfHotspot = useMemo(
    () =>
      selfActive
        ? buildSelfActivityHotspot(state, currentVenue, currentZone, registries, bossUvLive)
        : null,
    [bossUvLive, currentVenue, currentZone, registries, selfActive, state]
  );

  const loftBuildCamera = useMemo(
    () => computeLoftNativeGameCamera(stageSize, worldBoxDims, bundle.orthoHeightUnits, panPx, zoom),
    [bundle.orthoHeightUnits, panPx, stageSize, worldBoxDims, zoom]
  );
  liveLoftGameCamRef.current = loftBuildCamera;

  const noopBuild = useCallback(() => {}, []);

  const handleEnterHomeBuild = useCallback(() => {
    if (!canBuildVenue) return;
    dismissAllFloatingUi();
    stopCameraSpring();
    onChangeHomeBuildOpen?.(true);
  }, [canBuildVenue, dismissAllFloatingUi, onChangeHomeBuildOpen, stopCameraSpring]);

  const handleExitHomeBuild = useCallback(() => {
    const cleanState = homeBuildCtrl.prepareCleanStateForExit();
    const nextSerialized = serializeHomeBuildState(cleanState, draftPresetId);
    if (currentVenue.id === 'ginza_boss_loft') {
      onDispatch({ type: 'SAVE_HOME_BUILD', homeBuild: nextSerialized });
    } else {
      onDispatch({ type: 'SAVE_VENUE_BUILD', venueId: currentVenue.id, buildState: nextSerialized });
    }
    const safeXZ = resolveSafeLoftSpawnXZ(cleanState);
    walkCtrl.setActorUvImmediate(
      'boss',
      worldXZToIsoUv(safeXZ[0], safeXZ[1], bundle.orthoHeightUnits, bundle.aspectRatio)
    );
    onChangeHomeBuildOpen?.(false);
    onPushToast(currentVenue.id === 'ginza_boss_loft' ? '已儲存閣樓配置' : '已儲存場館配置');
  }, [
    bundle.aspectRatio,
    bundle.orthoHeightUnits,
    currentVenue.id,
    draftPresetId,
    homeBuildCtrl,
    onChangeHomeBuildOpen,
    onDispatch,
    onPushToast,
    walkCtrl,
  ]);

  if (labActive) {
    return (
      <Suspense
        fallback={
          <div className="w-full h-full flex items-center justify-center bg-[#EDF2F3] text-[#456872] text-[12px] font-bold">
            載入場景引擎...
          </div>
        }
      >
        <LazyIsoSceneLabRoot
          state={state}
          currentVenue={currentVenue}
          currentZone={currentZone}
          onPushToast={onPushToast}
          onExitLab={handleExitLab}
        />
      </Suspense>
    );
  }

  return (
    <div
      ref={stageRootRef}
      onPointerDownCapture={(e) => {
        if (e.button !== 0 || !hasAnyFloatingUiRef.current) return;
        if ((e.target as HTMLElement).closest('[data-floating-ui="true"]')) return;
        suppressHotspotClickRef.current = true;
        dismissAllFloatingUi();
        const clearSuppress = () => {
          window.setTimeout(() => {
            suppressHotspotClickRef.current = false;
          }, 0);
        };
        window.addEventListener('pointerup', clearSuppress, { once: true });
        window.addEventListener('pointercancel', clearSuppress, { once: true });
      }}
      className="relative w-full h-full overflow-hidden flex flex-col transition-colors duration-700 ease-out"
      data-sky={activeSky}
      data-weather={activeWeather}
      style={{
        backgroundColor: `rgb(${Math.round(skyPreset.voidBlendColor[0] * 255)}, ${Math.round(skyPreset.voidBlendColor[1] * 255)}, ${Math.round(skyPreset.voidBlendColor[2] * 255)})`,
      }}
    >
      <div
        ref={stageAreaRef}
        onPointerDown={homeBuildActive ? undefined : handleStagePointerDown}
        className={`relative flex-1 overflow-hidden flex items-center justify-center select-none ${
          homeBuildActive ? '' : 'cursor-grab active:cursor-grabbing'
        }`}
      >
        {isLive3dLoft && (
          <WebglSimsBuildCanvas
            className={homeBuildActive ? 'absolute inset-0 z-20' : 'absolute inset-0 z-0'}
            buildState={activeLoftBuildState}
            cellToRoom={loftCellToRoom}
            settings={loftBuildSettings}
            activeTool={homeBuildActive ? homeBuildCtrl.activeTool : 'select'}
            openingKind={homeBuildActive ? homeBuildCtrl.openingKind : 'window'}
            openingPresetId={homeBuildActive ? homeBuildCtrl.selectedOpeningPresetId : undefined}
            selectedCatalogId={homeBuildCtrl.selectedCatalogId}
            selectedYawDeg={homeBuildCtrl.selectedYawDeg}
            selectedPropId={homeBuildActive ? homeBuildCtrl.selectedPropId : selectedLoftPropId}
            camera={homeBuildActive ? homeBuildCam : loftBuildCamera}
            liveGameCameraRef={liveLoftGameCamRef}
            chibiUvOrthoHalfH={bundle.orthoHeightUnits * 0.5}
            chibiUvAspect={bundle.aspectRatio}
            onChangeCamera={homeBuildActive ? setHomeBuildCam : noopBuild}
            hoverCursor={homeBuildActive ? homeBuildCtrl.hoverCursor : null}
            roomDragBox={homeBuildActive ? homeBuildCtrl.roomDragBox : null}
            wallDragLines={homeBuildActive ? homeBuildCtrl.wallDragLines : EMPTY_WALL_DRAG_LINES}
            selectedOpeningId={homeBuildActive ? homeBuildCtrl.selectedOpeningId : null}
            selectedRoomId={homeBuildActive ? homeBuildCtrl.selectedRoomId : null}
            pendingRoomBox={homeBuildActive ? homeBuildCtrl.pendingRoomBox : null}
            onCanvasPointerMove={homeBuildActive ? homeBuildCtrl.handlePointerMove : noopBuild}
            onCanvasPointerDown={homeBuildActive ? homeBuildCtrl.handlePointerDown : noopBuild}
            onCanvasPointerUp={homeBuildActive ? homeBuildCtrl.handlePointerUp : noopBuild}
            lookY={1.2}
            disableInternalPointer={!homeBuildActive}
            enableSelectEmptyPan={homeBuildActive}
            interactionMode={homeBuildActive ? 'edit' : 'game'}
            chibiActors={homeBuildActive ? undefined : chibiActors}
            liveChibiStateRef={walkCtrl.liveStateRef}
            chibiHeightMeters={params.chibiHeightMeters}
            selectedActorId={homeBuildActive ? null : selectedActorId}
            redrawRefExternal={glRedrawRef}
          />
        )}

        <div
          ref={worldBoxRef}
          className={`relative z-10 shrink-0 will-change-transform ${homeBuildActive ? 'pointer-events-none' : ''}`}
          style={
            homeBuildActive
              ? {
                  width: stageSize.w,
                  height: stageSize.h,
                  transform: 'none',
                }
              : {
                  width: worldBoxDims.w,
                  height: worldBoxDims.h,
                  transform: `translate3d(${panPxRef.current.x.toFixed(2)}px, ${panPxRef.current.y.toFixed(2)}px, 0) scale(${zoomRef.current.toFixed(4)})`,
                  transformOrigin: 'center center',
                }
          }
        >
          {!isLive3dLoft && (
            <WebglIsoSceneCanvas
              layerMode={bundle.layerMode}
              exteriorUrl={bundle.exteriorUrl}
              colorUrl={bundle.colorUrl}
              nhzUrl={bundle.nhzUrl}
              depthUrl={bundle.depthUrl}
              rawOccUrl={resolvedFallbackOccUrl}
              aspectRatio={bundle.aspectRatio}
              orthoHeightUnits={bundle.orthoHeightUnits}
              buildingScaleRatio={bundle.buildingScaleRatio}
              floorY={bundle.floorY}
              params={params}
              normalMode={bundle.hasBakedNhz ? 'baked_normal' : 'screen_relief_2d'}
              sky={activeSky}
              weather={activeWeather}
              holdBeforeAfter={false}
              activeCenterUv={bundle.activeCenterUv}
              activeRadiusUv={bundle.activeRadiusUv}
              selectedAdjCenterUv={selectedAdjCenterUv}
              lanternUv={bundle.lanternUv}
              lanternEnabled
              showProps
              showChibis
              showOcc
              highlightOcc={false}
              placedProps={bundle.placedProps}
              propSpritesByKey={bundle.propSpritesByKey}
              chibiActors={chibiActors}
              highlightedPropUv={null}
              propPopPulse={propPopPulse}
              selectedPropInstanceId={selectedBakedPropInstanceId}
              selectedActorId={selectedActorId}
              liveChibiStateRef={walkCtrl.liveStateRef}
              redrawRef={glRedrawRef}
            />
          )}

          {!homeBuildActive && (
            <IsoSceneActorsAndWeather
              worldBoxRef={worldBoxRef}
              worldBoxDims={worldBoxDims}
              orthoHeightUnits={bundle.orthoHeightUnits}
              aspectRatio={bundle.aspectRatio}
              gridCenterUv={bundle.gridCenterUv}
              gridLookY={bundle.gridLookY}
              showScaleGrid={false}
              chibiHeightMeters={params.chibiHeightMeters}
              showChibis
              showProps
              allowEntityDrag={false}
              showActorBadges
              isGuestSelected={Boolean(activeNpcId)}
              guestDisplayName={selectedNpc.displayName}
              onClickGuest={() => {
                if (suppressHotspotClickRef.current) return;
                setSelectedAdjZoneId(null);
                setActiveHotspotId(null);
                setSelfActive(false);
                const guestUv = walkCtrl.liveStateRef.current?.guest.uv ?? bundle.guestUv;
                const opening = activeNpcId !== selectedNpc.npcId;
                if (opening) {
                  walkCtrl.turnGuestTowardBoss();
                  walkCtrl.commandBossWalkToAnchor(guestUv);
                  nudgeCameraForTargetUv(guestUv, 'furniture');
                  setActiveNpcId(selectedNpc.npcId);
                  playChibiGreeting(selectedNpc.npcId);
                } else {
                  dismissAllFloatingUi();
                }
              }}
              onClickBoss={() => {
                if (suppressHotspotClickRef.current) return;
                setSelectedAdjZoneId(null);
                setActiveHotspotId(null);
                setActiveNpcId(null);
                if (!selfActive) {
                  const bUv = walkCtrl.liveStateRef.current?.boss.uv ?? bundle.bossUv;
                  nudgeCameraForTargetUv(bUv, 'furniture');
                  setSelfActive(true);
                } else {
                  dismissAllFloatingUi();
                }
              }}
              chibiActors={chibiActors}
              placedProps={bundle.placedProps}
              liveChibiStateRef={walkCtrl.liveStateRef}
              registerActorDomRef={registerActorDomRef}
            />
          )}

          {/* Direct Clickable Furniture Objects (Zero Idle Buttons + Unified WebGL2 Thin Real Silhouette Boundary) */}
          {!homeBuildActive &&
            furnitureHotspots.map((hs) => {
            const isOpen = activeHotspotId === hs.id;
            let matchedProp = null as (typeof activeRoomProps)[number] | null;
            let bestPropDist = 0.11;
            for (const p of activeRoomProps) {
              const d = Math.hypot(p.uv[0] - hs.uv[0], p.uv[1] - hs.uv[1]);
              if (d < bestPropDist) {
                bestPropDist = d;
                matchedProp = p;
              }
            }
            const matchedMeta = matchedProp ? bundle.propSpritesByKey[matchedProp.spriteKey] : undefined;
            const hitW = Math.max(
              56,
              Math.min(
                148,
                matchedMeta
                  ? worldBoxDims.w * (matchedMeta.orthoUnits / (bundle.orthoHeightUnits * bundle.aspectRatio)) * 0.92
                  : 76,
              ),
            );
            const hitH = Math.max(
              48,
              Math.min(
                132,
                matchedMeta
                  ? worldBoxDims.h * (matchedMeta.orthoUnits / bundle.orthoHeightUnits) * 0.85
                  : 66,
              ),
            );
            const propRadiusM = matchedProp?.shadowRadiusM;

            return (
              <div key={hs.id} className="contents">
                <div
                  role="button"
                  tabIndex={0}
                  aria-label={hs.label}
                  title={hs.label}
                  data-onboarding-target={hs.iconKind === 'treatment_bed' ? 'hotspot-treatment-bed' : undefined}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (suppressHotspotClickRef.current) return;
                    setSelectedAdjZoneId(null);
                    setActiveNpcId(null);
                    setSelfActive(false);
                    setPropPopPulse({ uv: hs.uv, nonce: Date.now() });
                    if (isOpen) {
                      dismissAllFloatingUi();
                    } else {
                      walkCtrl.commandBossWalkToAnchor(matchedProp?.uv ?? hs.uv, propRadiusM, matchedProp);
                      setActiveHotspotId(hs.id);
                      nudgeCameraForTargetUv(hs.uv, 'furniture');
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      e.stopPropagation();
                      setSelectedAdjZoneId(null);
                      setActiveNpcId(null);
                      setSelfActive(false);
                      setPropPopPulse({ uv: hs.uv, nonce: Date.now() });
                      if (isOpen) {
                        dismissAllFloatingUi();
                      } else {
                        walkCtrl.commandBossWalkToAnchor(matchedProp?.uv ?? hs.uv, propRadiusM, matchedProp);
                        setActiveHotspotId(hs.id);
                        nudgeCameraForTargetUv(hs.uv, 'furniture');
                      }
                    }
                  }}
                  className="group absolute touch-none select-none cursor-pointer flex items-center justify-center"
                  style={{
                    left: `${(hs.uv[0] * 100).toFixed(2)}%`,
                    top: `${(hs.uv[1] * 100).toFixed(2)}%`,
                    width: hitW,
                    height: hitH,
                    transform: 'translate(-50%, -68%)',
                    zIndex: 760 + Math.round(hs.uv[1] * 100),
                  }}
                >
                  {hs.pulse === 'emerald' && (
                    <span
                      aria-hidden="true"
                      className="absolute bottom-1 w-10 h-3.5 rounded-full pointer-events-none animate-pulse blur-[3px]"
                      style={{ backgroundColor: 'rgba(74, 147, 121, 0.34)' }}
                    />
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <SceneWeatherParticlesCanvas weather={activeWeather} intensityPct={params.weatherFxIntensity} />
      </div>

      {/* Dynamic Thought Clouds & Popping Hearts above Chibi Heads */}
      {!homeBuildActive && (
        <ChibiEmotionBubble
          state={state}
          bossPos={bossScreenPos}
          guestPos={guestScreenPos}
          hasGuest={Boolean(selectedNpc || walkCtrl.liveStateRef.current?.guest)}
          burst={emotionBurst}
          stageW={stageSize.w}
          stageH={stageSize.h}
          topOffsetPx={topOffsetPx}
          bossBubbleDomRef={bossBubbleDomRef}
          guestBubbleDomRef={guestBubbleDomRef}
        />
      )}

      {/* Screen-Space Two-Stage inZOI Chibi Prompt & Subtle Paired Nameplate */}
      {!homeBuildActive && activeNpcId && !isCameraFocusing && (
        <div data-floating-ui="true" className="contents">
          {/* Ultra-Subtle 1x Screen-Space Name Tag Paired with Action Buttons */}
          <div
            className="nagi-pop-in absolute z-30 pointer-events-none -translate-x-1/2 whitespace-nowrap"
            style={{
              left: clampWithDeadzone(guestScreenPos.sx, 48, stageSize.w - 48, 0.5),
              top: clampWithDeadzone(guestScreenPos.sy + 4, topOffsetPx + 24, stageSize.h - 28, 0.5),
            }}
          >
            <div
              className="px-2 py-[2px] rounded-full border border-white/90 shadow-xs flex items-center gap-1"
              style={{
                backgroundColor: 'rgba(255, 253, 249, 0.78)',
                backdropFilter: 'blur(8px)',
                WebkitBackdropFilter: 'blur(8px)',
              }}
            >
              <span
                aria-hidden="true"
                className="w-1 h-1 rounded-full shrink-0"
                style={{ backgroundColor: '#4899AE' }}
              />
              <span
                className="text-[10px] font-bold tracking-wide leading-none"
                style={{ color: 'var(--nagi-ink)' }}
              >
                {selectedNpc.displayName}
              </span>
            </div>
          </div>

          <ChibiInteractionCard
            npc={selectedNpc}
            allPresentNpcs={effectiveNpcs}
            onSelectNpc={(cand) => setActiveNpcId(cand.npcId)}
            anchorSx={guestScreenPos.sx}
            anchorSy={guestScreenPos.sy - 36}
            stageW={stageSize.w}
            stageH={stageSize.h}
            topOffsetPx={topOffsetPx}
            venueName={getConciseVenueAlias(currentVenue.id, currentVenue.name)}
            state={state}
            registries={registries}
            hasCrossing={hasCrossing}
            activeWindowAppt={activeWindowAppt}
            fallbackSlot={slot1}
            onDispatch={onDispatch}
            onStartNpcChat={(npc) => (onStartNpcChat ?? (() => onJumpToVnDice()))(npc)}
            onStartOverlapEvent={(npc) => (onStartOverlapEvent ?? onStartNpcChat ?? (() => onJumpToVnDice()))(npc)}
            onJumpToMessages={onJumpToMessages}
            onClose={dismissAllFloatingUi}
          />
        </div>
      )}

      {/* Screen-Space Self Activity Popover & Ultra-Subtle Nameplate When Clicking Boss (`你`) */}
      {!homeBuildActive && selfActive && selfHotspot && !isCameraFocusing && (
        <div data-floating-ui="true" className="contents">
          <div
            className="nagi-pop-in absolute z-30 pointer-events-none -translate-x-1/2 whitespace-nowrap"
            style={{
              left: clampWithDeadzone(bossScreenPos.sx, 48, stageSize.w - 48, 0.5),
              top: clampWithDeadzone(bossScreenPos.sy + 4, topOffsetPx + 24, stageSize.h - 28, 0.5),
            }}
          >
            <div
              className="px-2 py-[2px] rounded-full border border-white/90 shadow-xs flex items-center gap-1"
              style={{
                backgroundColor: 'rgba(255, 253, 249, 0.78)',
                backdropFilter: 'blur(8px)',
                WebkitBackdropFilter: 'blur(8px)',
              }}
            >
              <span
                aria-hidden="true"
                className="w-1 h-1 rounded-full shrink-0"
                style={{ backgroundColor: '#DF9651' }}
              />
              <span
                className="text-[10px] font-bold tracking-wide leading-none"
                style={{ color: 'var(--nagi-ink)' }}
              >
                你
              </span>
            </div>
          </div>

          <FurnitureActionPopover
            hotspot={selfHotspot}
            anchorSx={bossScreenPos.sx}
            anchorSy={bossScreenPos.sy - 32}
            stageW={stageSize.w}
            stageH={stageSize.h}
            topOffsetPx={topOffsetPx}
            state={state}
            registries={registries}
            onDispatch={onDispatch}
            onOpenShop={onOpenShop ?? (() => onPushToast('商店未開啟'))}
            onOpenMap={onJumpToMap}
            onOpenSaveModal={onOpenSaveModal ?? (() => onPushToast('存檔面版未連接'))}
            onRecordActionAnchor={() => {
              onRecordActionAnchor?.({
                xPct: Math.max(18, Math.min(82, (bossScreenPos.sx / Math.max(1, stageSize.w)) * 100)),
                yPct: Math.max(14, Math.min(76, ((bossScreenPos.sy - 54) / Math.max(1, stageSize.h)) * 100)),
              });
            }}
            onPreviewAction={onPreviewAction}
            onClose={dismissAllFloatingUi}
          />
        </div>
      )}

      {/* Screen-Space Diegetic Furniture Action Popover (Pops Out After Minimal Safe-Box Shift Lands) */}
      {!homeBuildActive && activeHotspot && hotspotScreenPos && !isCameraFocusing && (
        <div data-floating-ui="true" className="contents">
          <FurnitureActionPopover
            hotspot={activeHotspot}
            anchorSx={hotspotScreenPos.sx}
            anchorSy={hotspotScreenPos.sy}
            stageW={stageSize.w}
            stageH={stageSize.h}
            topOffsetPx={topOffsetPx}
            state={state}
            registries={registries}
            onDispatch={onDispatch}
            onOpenShop={onOpenShop ?? (() => onPushToast('商店未開啟'))}
            onOpenMap={onJumpToMap}
            onOpenSaveModal={onOpenSaveModal ?? (() => onPushToast('存檔面版未連接'))}
            onRecordActionAnchor={() => {
              onRecordActionAnchor?.({
                xPct: Math.max(18, Math.min(82, (hotspotScreenPos.sx / Math.max(1, stageSize.w)) * 100)),
                yPct: Math.max(14, Math.min(76, ((hotspotScreenPos.sy - 54) / Math.max(1, stageSize.h)) * 100)),
              });
            }}
            onPreviewAction={onPreviewAction}
            onClose={dismissAllFloatingUi}
          />
        </div>
      )}

      {/* Wall Preview, Corridor Instant Switch & Home Build Entry (Top-left location text pill removed per 原 #3) */}
      {!homeBuildActive &&
        (currentVenue.id === 'ginza_boss_loft' || currentVenue.id === 'spa_hq' || canBuildVenue) && (() => {
          const isCorridorVenue =
            currentVenue.id === 'ginza_boss_loft' || currentVenue.id === 'spa_hq';
          const corridorLabel = currentVenue.id === 'ginza_boss_loft' ? '前往本店' : '前往私宅';
          return (
            <div
              className="absolute left-3 right-3 flex items-center justify-end gap-2 z-20 pointer-events-none transition-[top] duration-200"
              style={{ top: topOffsetPx }}
            >
              <div className="flex items-center gap-1.5 pointer-events-auto shrink-0">
                {isCorridorVenue && (
                  <button
                    type="button"
                    data-onboarding-target="corridor-switch"
                    onClick={() => {
                      if (onCorridorQuickSwitch) {
                        onCorridorQuickSwitch();
                      } else {
                        onDispatch({ type: 'SWITCH_HOME_SALON_CORRIDOR' });
                      }
                    }}
                    className="pointer-events-auto h-7 px-2.5 rounded-full flex items-center gap-1 border shadow-sm text-[11.5px] font-bold cursor-pointer transition hover:scale-105 active:scale-95 shrink-0 whitespace-nowrap"
                    style={{
                      backgroundColor: 'rgba(255, 253, 249, 0.90)',
                      backdropFilter: 'blur(12px)',
                      WebkitBackdropFilter: 'blur(12px)',
                      borderColor: 'rgba(74, 147, 121, 0.34)',
                      color: 'var(--nagi-ink)',
                    }}
                  >
                    <svg width="13" height="13" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                      <rect x="3" y="3" width="6.5" height="14" rx="1.4" stroke="#3F8D7B" strokeWidth="1.7" />
                      <path d="M11 10h6M14.5 7l2.5 3-2.5 3" stroke="#3F8D7B" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                    <span>{corridorLabel}</span>
                  </button>
                )}
                {canBuildVenue && isLive3dLoft && (
                  <WallPreviewTogglePill
                    compact
                    settings={loftBuildSettings}
                    onChangeSettings={(patch) => setBuildShadingPatch((prev) => ({ ...prev, ...patch }))}
                  />
                )}
                {canBuildVenue && (
                  <button
                    type="button"
                    data-enter-home-build="true"
                    onClick={handleEnterHomeBuild}
                    className="pointer-events-auto h-7 px-2.5 rounded-full flex items-center gap-1 border shadow-sm text-[11.5px] font-bold cursor-pointer transition hover:scale-105 active:scale-95 shrink-0 whitespace-nowrap"
                    style={{
                      backgroundColor: 'rgba(255, 253, 249, 0.88)',
                      backdropFilter: 'blur(12px)',
                      WebkitBackdropFilter: 'blur(12px)',
                      borderColor: 'rgba(255, 255, 255, 0.96)',
                      color: 'var(--nagi-ink)',
                    }}
                  >
                    <BuildHammerBadgeIcon size={13} />
                    <span>建造</span>
                  </button>
                )}
              </div>
            </div>
          );
        })()}

      {/* Mobile-First P2+ Stacked In-Game Home Build Overlay */}
      {homeBuildActive && (
        <InGameHomeBuildOverlay
          ctrl={homeBuildCtrl}
          presetId={draftPresetId}
          settings={loftBuildSettings}
          onChangeSettings={(patch) => setBuildShadingPatch((prev) => ({ ...prev, ...patch }))}
          camera={homeBuildCam}
          stageSize={stageSize}
          topOffsetPx={topOffsetPx}
          lookY={1.2}
          onExitBuildMode={handleExitHomeBuild}
          onDiscardAndExit={() => {
            setDraftLoftState(persistedLoftState);
            onChangeHomeBuildOpen?.(false);
          }}
        />
      )}

      {/* Screen-Space Floating "Enter Room" Prompt over Centered Adjacent Room (Post-Zoom Pop-Out) */}
      {!homeBuildActive && selectedAdjZone && selectedAdjScreenPos && !enteringZoneId && !isCameraFocusing && (
        <div
          data-floating-ui="true"
          style={{
            left: clampWithDeadzone(selectedAdjScreenPos.sx, 84, stageSize.w - 84, 0.5),
            top: clampWithDeadzone(selectedAdjScreenPos.sy, topOffsetPx + 74, stageSize.h - 76, 0.5),
            transform: 'translate(-50%, -50%)',
          }}
          className="absolute z-30 pointer-events-auto"
          onClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={() => beginSmoothRoomEntry(selectedAdjZone)}
            className="nagi-inzoi-bubble-pop h-10 pl-1.5 pr-3.5 rounded-full border-2 border-white flex items-center gap-1.5 cursor-pointer transition-transform hover:scale-105 active:scale-95 whitespace-nowrap"
            style={{
              backgroundColor: 'rgba(255, 253, 249, 0.96)',
              color: 'var(--nagi-ink)',
              boxShadow: '0 10px 22px rgba(43, 58, 66, 0.16), 0 0 0 1.5px rgba(117, 207, 178, 0.45)',
            }}
          >
            <span
              className="w-7 h-7 rounded-full flex items-center justify-center text-white shrink-0"
              style={{ background: 'linear-gradient(135deg, #75CFB2 0%, #53AF91 100%)' }}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path
                  d="M6.5 19.5V5.5h8.5v14M13.5 12h6m0 0-2.3-2.3M19.5 12l-2.3 2.3"
                  stroke="#FFFFFF"
                  strokeWidth="2.1"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </span>
            <span className="text-[12px] font-extrabold tracking-tight">
              進入 {selectedAdjZone.label}
            </span>
          </button>
        </div>
      )}
    </div>
  );
}

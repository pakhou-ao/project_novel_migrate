import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactElement,
} from 'react';
import type { GameState, SkyIcon, VenueDef, VenueZoneDef, WeatherKind } from '../../../core/types.ts';
import {
  DEBUG_PLACEHOLDER_SLOTS,
  getProtagonistPlaceholderUrls,
  getRoomOccluderPlaceholderUrl,
  getRoomPlaceholderUrl,
} from '../../assets/assetResolver.ts';
import {
  clampWithDeadzone,
  computeCenteredPanPx,
  computeWorldBoxDims,
  resolveZoneRenderBundle,
} from '../bakedVenueManifest.ts';
import {
  DEFAULT_SCENE_LAB_PARAMS,
  SCENE_STYLE_PRESETS,
  loadPersistedSceneParams,
  resolveSkyWeatherLighting,
  savePersistedSceneParams,
  type LabSceneSourceId,
  type NormalShadingMode,
  type SceneLabParams,
  type SceneStylePresetId,
} from '../scene-stylization.ts';
import { useTopBannerClearancePx } from '../useTopBannerClearance.ts';
import {
  IsoSceneActorsAndWeather,
  SceneWeatherParticlesCanvas,
} from './IsoSceneActorsAndWeather.tsx';
import { resolveReconstructedOccluderUrl } from './occluderAtlasSpecs.ts';
import { SceneStylizationTuner, type TunerDockMode } from './SceneStylizationTuner.tsx';
import { WebglIsoSceneCanvas, type SceneChibiActorSpec } from './WebglIsoSceneCanvas.tsx';
import {
  useChibiWalkController,
  type ChibiFpsMode,
} from '../chibi/useChibiWalkController.ts';

export default function IsoSceneLabRoot({
  state,
  currentVenue,
  currentZone,
  onPushToast,
  onExitLab,
}: {
  state: GameState;
  currentVenue: VenueDef;
  currentZone: VenueZoneDef;
  onPushToast: (text: string) => void;
  onExitLab: () => void;
}): ReactElement {
  const [dockMode, setDockMode] = useState<TunerDockMode>('bottom');
  const [sceneSource, setSceneSource] = useState<LabSceneSourceId>('current_game_zone');
  const [activePresetId, setActivePresetId] = useState<SceneStylePresetId | null>('coastal_airy');
  const [params, setParamsState] = useState<SceneLabParams>(() => loadPersistedSceneParams());
  const [normalMode, setNormalMode] = useState<NormalShadingMode>('baked_normal');
  const [skyOverride, setSkyOverride] = useState<SkyIcon | 'clock'>('clock');
  const [weatherOverride, setWeatherOverride] = useState<WeatherKind | 'clock'>('clock');
  const [holdBeforeAfter, setHoldBeforeAfter] = useState(false);

  const [showScaleGrid, setShowScaleGrid] = useState(false);
  const [showProps, setShowProps] = useState(true);
  const [showChibis, setShowChibis] = useState(true);
  const [showOcc, setShowOcc] = useState(true);
  const [highlightOcc, setHighlightOcc] = useState(false);
  const [chibiFps, setChibiFps] = useState<ChibiFpsMode>(60);
  const [showGizmos, setShowGizmos] = useState(false);

  const updateParams = useCallback((next: SceneLabParams) => {
    setParamsState(next);
    savePersistedSceneParams(next);
  }, []);

  const fallbackBgUrl = getRoomPlaceholderUrl(currentZone.id);
  const fallbackOccUrl = getRoomOccluderPlaceholderUrl(currentZone.id);

  const bundle = useMemo(
    () =>
      resolveZoneRenderBundle(
        currentZone.id,
        currentVenue.name,
        currentZone.label,
        sceneSource,
        fallbackBgUrl,
        fallbackOccUrl
      ),
    [currentZone.id, currentVenue.name, currentZone.label, sceneSource, fallbackBgUrl, fallbackOccUrl]
  );

  const [propUvOverrides, setPropUvOverrides] = useState<Record<string, [number, number]>>({});
  const [bossUv, setBossUv] = useState<[number, number]>(bundle.bossUv);
  const [guestUv, setGuestUv] = useState<[number, number]>(bundle.guestUv);
  const [zoom, setZoom] = useState<number>(bundle.roomZoom);
  const [panPx, setPanPx] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [resolvedFallbackOccUrl, setResolvedFallbackOccUrl] = useState<string | null>(null);

  const labRootRef = useRef<HTMLDivElement | null>(null);
  const stageAreaRef = useRef<HTMLDivElement | null>(null);
  const worldBoxRef = useRef<HTMLDivElement | null>(null);
  const wheelRafRef = useRef<number | null>(null);
  const wheelDeltaAccRef = useRef(0);
  const panRafRef = useRef<number | null>(null);
  const topOffsetPx = useTopBannerClearancePx(labRootRef);
  const [stageSize, setStageSize] = useState<{ w: number; h: number }>({ w: 412, h: 460 });

  const worldBoxDims = useMemo(
    () => computeWorldBoxDims(stageSize.w, stageSize.h, bundle.aspectRatio),
    [stageSize.w, stageSize.h, bundle.aspectRatio]
  );

  useEffect(() => {
    setPropUvOverrides({});
    setBossUv(bundle.bossUv);
    setGuestUv(bundle.guestUv);
    setZoom(bundle.roomZoom);
    setPanPx(computeCenteredPanPx(bundle.activeCenterUv, worldBoxDims, bundle.roomZoom));
  }, [bundle, worldBoxDims.w, worldBoxDims.h]);

  useEffect(() => {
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
  }, [dockMode]);

  useEffect(() => {
    const el = stageAreaRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      wheelDeltaAccRef.current += e.deltaY < 0 ? 0.12 : -0.12;
      if (wheelRafRef.current !== null) return;
      wheelRafRef.current = requestAnimationFrame(() => {
        wheelRafRef.current = null;
        const delta = wheelDeltaAccRef.current;
        wheelDeltaAccRef.current = 0;
        if (delta === 0) return;
        setZoom((z) => Number(clampWithDeadzone(z + delta, 0.55, 2.8).toFixed(2)));
      });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      el.removeEventListener('wheel', onWheel);
      if (wheelRafRef.current !== null) {
        cancelAnimationFrame(wheelRafRef.current);
        wheelRafRef.current = null;
      }
      if (panRafRef.current !== null) {
        cancelAnimationFrame(panRafRef.current);
        panRafRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (bundle.layerMode === 'dual_baked' || !bundle.rawOccFallbackUrl) {
      setResolvedFallbackOccUrl(null);
      return;
    }
    let cancelled = false;
    resolveReconstructedOccluderUrl(
      bundle.zoneId === 'smoke_clean_crossroad' ? null : bundle.zoneId,
      bundle.rawOccFallbackUrl
    )
      .then((url) => {
        if (!cancelled) setResolvedFallbackOccUrl(url);
      })
      .catch(() => {
        if (!cancelled) setResolvedFallbackOccUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [bundle.layerMode, bundle.rawOccFallbackUrl, bundle.zoneId]);

  const activeSky: SkyIcon = skyOverride === 'clock' ? state.clock.skyIcon : skyOverride;
  const activeWeather: WeatherKind = weatherOverride === 'clock' ? state.clock.weather : weatherOverride;
  const skyPreset = resolveSkyWeatherLighting(activeSky, activeWeather);

  const effectivePlacedProps = useMemo(
    () =>
      bundle.placedProps.map((p) => {
        const ov = propUvOverrides[p.instanceId];
        return ov ? { ...p, uv: ov } : p;
      }),
    [bundle.placedProps, propUvOverrides]
  );

  const effectiveLanternUv = useMemo<[number, number]>(() => {
    const activeLamp = effectivePlacedProps.find((p) => p.isActiveRoom && p.isLamp);
    const anyLamp = activeLamp ?? effectivePlacedProps.find((p) => p.isLamp);
    return anyLamp ? anyLamp.uv : bundle.lanternUv;
  }, [bundle.lanternUv, effectivePlacedProps]);

  const protagUrls = getProtagonistPlaceholderUrls();
  const slot1 = DEBUG_PLACEHOLDER_SLOTS[0];
  const chibiActors = useMemo<SceneChibiActorSpec[]>(
    () => [
      { id: 'boss', colorUrl: protagUrls.isoUrl, uv: bossUv },
      { id: 'guest', colorUrl: slot1.isoUrl, uv: guestUv },
    ],
    [protagUrls.isoUrl, slot1.isoUrl, bossUv, guestUv]
  );

  const glRedrawRef = useRef<(() => void) | null>(null);
  const actorDomRefs = useRef<Partial<Record<'boss' | 'guest', HTMLDivElement | null>>>({});
  const registerActorDomRef = useCallback(
    (id: 'boss' | 'guest', el: HTMLDivElement | null) => {
      actorDomRefs.current[id] = el;
    },
    [],
  );
  const activeRoomProps = useMemo(
    () => effectivePlacedProps.filter((p) => p.isActiveRoom),
    [effectivePlacedProps],
  );

  const labNavBundle = useMemo(
    () => ({ ...bundle, placedProps: effectivePlacedProps }),
    [bundle, effectivePlacedProps],
  );

  const walkCtrl = useChibiWalkController({
    bundle: labNavBundle,
    activeProps: activeRoomProps,
    fpsMode: chibiFps,
    enableGuestRoam: true,
    pauseGuestRoam: false,
    showGizmos,
    onFrameTick: (st) => {
      glRedrawRef.current?.();
      for (const id of ['boss', 'guest'] as const) {
        const el = actorDomRefs.current[id];
        if (!el) continue;
        el.style.left = `${(st[id].uv[0] * 100).toFixed(3)}%`;
        el.style.top = `${(st[id].uv[1] * 100).toFixed(3)}%`;
        el.style.zIndex = String(810 + Math.round(st[id].uv[1] * 100));
      }
    },
  });

  const handleMoveChibi = useCallback(
    (id: 'boss' | 'guest', uv: [number, number]) => {
      if (id === 'boss') setBossUv(uv);
      else setGuestUv(uv);
      walkCtrl.setActorUvImmediate(id, uv);
    },
    [walkCtrl],
  );

  const handleTriggerTestWalk = useCallback(() => {
    const idx = walkCtrl.cycleNextFurnitureAnchor();
    const target = idx >= 0 ? activeRoomProps[idx] : null;
    if (target) {
      onPushToast(`試走前往：${target.label}`);
    }
  }, [activeRoomProps, onPushToast, walkCtrl]);

  const handleWorldDoubleClick = useCallback(
    (e: ReactMouseEvent<HTMLDivElement>) => {
      if ((e.target as HTMLElement).closest('button,[role="button"]')) return;
      const box = worldBoxRef.current;
      if (!box) return;
      const r = box.getBoundingClientRect();
      if (r.width <= 1 || r.height <= 1) return;
      const u = clampWithDeadzone((e.clientX - r.left) / r.width, 0.06, 0.94);
      const v = clampWithDeadzone((e.clientY - r.top) / r.height, 0.06, 0.94);
      walkCtrl.commandBossWalkToSpot(u, v);
    },
    [walkCtrl],
  );

  const handleMoveProp = useCallback((instanceId: string, uv: [number, number]) => {
    setPropUvOverrides((prev) => ({ ...prev, [instanceId]: uv }));
  }, []);

  const handleBackgroundPanStart = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return;
      if ((e.target as HTMLElement).closest('button,[role="button"]')) return;
      const startX = e.clientX - panPx.x;
      const startY = e.clientY - panPx.y;
      const maxX = Math.max(320, worldBoxDims.w * zoom * 0.65);
      const maxY = Math.max(320, worldBoxDims.h * zoom * 0.65);
      let pendingPan: { x: number; y: number } | null = null;
      const onMove = (ev: PointerEvent) => {
        pendingPan = {
          x: clampWithDeadzone(ev.clientX - startX, -maxX, maxX),
          y: clampWithDeadzone(ev.clientY - startY, -maxY, maxY),
        };
        if (panRafRef.current !== null) return;
        panRafRef.current = requestAnimationFrame(() => {
          panRafRef.current = null;
          if (pendingPan) {
            setPanPx(pendingPan);
            pendingPan = null;
          }
        });
      };
      const onUp = () => {
        if (panRafRef.current !== null) {
          cancelAnimationFrame(panRafRef.current);
          panRafRef.current = null;
        }
        if (pendingPan) {
          setPanPx(pendingPan);
          pendingPan = null;
        }
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    },
    [panPx.x, panPx.y, worldBoxDims.h, worldBoxDims.w, zoom]
  );

  const handleFrameMode = useCallback(
    (mode: 'overview' | 'room') => {
      if (mode === 'overview') {
        const overviewZoom = sceneSource === 'smoke_clean_crossroad' ? 0.92 : 0.78;
        setZoom(overviewZoom);
        setPanPx({ x: 0, y: 0 });
      } else {
        setZoom(bundle.roomZoom);
        setPanPx(computeCenteredPanPx(bundle.activeCenterUv, worldBoxDims, bundle.roomZoom));
      }
    },
    [bundle.activeCenterUv, bundle.roomZoom, sceneSource, worldBoxDims]
  );

  const handleCopyJson = useCallback(() => {
    const payload = {
      sceneSource,
      zoneId: bundle.zoneId,
      normalMode,
      sky: activeSky,
      weather: activeWeather,
      presetId: activePresetId,
      params,
    };
    navigator.clipboard?.writeText(JSON.stringify(payload, null, 2));
    onPushToast('已複製場景 Shader JSON');
  }, [activePresetId, activeSky, activeWeather, bundle.zoneId, normalMode, onPushToast, params, sceneSource]);

  const handleResetAll = useCallback(() => {
    setActivePresetId('coastal_airy');
    updateParams(DEFAULT_SCENE_LAB_PARAMS);
    setSkyOverride('clock');
    setWeatherOverride('clock');
    setNormalMode(bundle.nhzUrl ? 'baked_normal' : 'screen_relief_2d');
    setPropUvOverrides({});
    setBossUv(bundle.bossUv);
    setGuestUv(bundle.guestUv);
    walkCtrl.setActorUvImmediate('boss', bundle.bossUv);
    walkCtrl.setActorUvImmediate('guest', bundle.guestUv);
    setZoom(bundle.roomZoom);
    setPanPx(computeCenteredPanPx(bundle.activeCenterUv, worldBoxDims, bundle.roomZoom));
    onPushToast('已還原預設場景參數');
  }, [bundle, onPushToast, updateParams, worldBoxDims]);

  return (
    <div
      ref={labRootRef}
      className="relative w-full h-full flex flex-col overflow-hidden transition-colors duration-700 ease-out"
      style={{
        backgroundColor: `rgb(${Math.round(skyPreset.voidBlendColor[0] * 255)}, ${Math.round(skyPreset.voidBlendColor[1] * 255)}, ${Math.round(skyPreset.voidBlendColor[2] * 255)})`,
      }}
    >
      {/* Top Minimal Floating Lab Pills */}
      <div
        className="absolute left-2.5 right-2.5 z-30 flex items-center justify-between gap-1.5 pointer-events-none transition-[top] duration-200"
        style={{ top: topOffsetPx }}
      >
        <div
          className="pointer-events-auto px-2.5 py-1 rounded-full text-[11px] font-bold flex items-center gap-1.5 shadow-sm"
          style={{
            backgroundColor: 'var(--nagi-glass-strong-bg)',
            backdropFilter: 'blur(var(--nagi-glass-blur))',
            border: '1px solid var(--nagi-glass-border)',
            color: 'var(--nagi-ink)',
          }}
        >
          <span
            className="w-2 h-2 rounded-full"
            style={{ backgroundColor: bundle.nhzUrl ? 'var(--nagi-positive)' : 'var(--nagi-warm)' }}
          />
          <span>
            {bundle.title} · {effectivePlacedProps.filter((p) => p.isActiveRoom).length} 件即時家具
          </span>
        </div>

        <button
          type="button"
          onClick={onExitLab}
          className="pointer-events-auto px-2.5 py-1 rounded-full text-[11px] font-bold cursor-pointer transition active:scale-95 shadow-sm"
          style={{
            backgroundColor: 'var(--nagi-glass-strong-bg)',
            backdropFilter: 'blur(var(--nagi-glass-blur))',
            border: '1px solid var(--nagi-glass-border)',
            color: 'var(--nagi-ink-secondary)',
          }}
        >
          遊戲視圖
        </button>
      </div>

      {/* Main WebGL2 Isometric Stage Viewport */}
      <div
        ref={stageAreaRef}
        onPointerDown={handleBackgroundPanStart}
        className="relative flex-1 overflow-hidden flex items-center justify-center cursor-grab active:cursor-grabbing select-none"
      >
        <div
          ref={worldBoxRef}
          onDoubleClick={handleWorldDoubleClick}
          className="relative shrink-0"
          style={{
            width: worldBoxDims.w,
            height: worldBoxDims.h,
            transform: `translate(${panPx.x.toFixed(1)}px, ${panPx.y.toFixed(1)}px) scale(${zoom})`,
            transformOrigin: 'center center',
          }}
        >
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
            normalMode={normalMode}
            sky={activeSky}
            weather={activeWeather}
            holdBeforeAfter={holdBeforeAfter}
            activeCenterUv={bundle.activeCenterUv}
            activeRadiusUv={bundle.activeRadiusUv}
            lanternUv={effectiveLanternUv}
            lanternEnabled={showProps}
            showProps={showProps}
            showChibis={showChibis}
            showOcc={showOcc}
            highlightOcc={highlightOcc}
            placedProps={effectivePlacedProps}
            propSpritesByKey={bundle.propSpritesByKey}
            chibiActors={chibiActors}
            liveChibiStateRef={walkCtrl.liveStateRef}
            redrawRef={glRedrawRef}
          />

          <IsoSceneActorsAndWeather
            worldBoxRef={worldBoxRef}
            worldBoxDims={worldBoxDims}
            orthoHeightUnits={bundle.orthoHeightUnits}
            aspectRatio={bundle.aspectRatio}
            gridCenterUv={bundle.gridCenterUv}
            gridLookY={bundle.gridLookY}
            showScaleGrid={showScaleGrid}
            chibiHeightMeters={params.chibiHeightMeters}
            showChibis={showChibis}
            showProps={showProps}
            allowEntityDrag
            guestDisplayName={slot1.displayName}
            chibiActors={chibiActors}
            placedProps={effectivePlacedProps}
            liveChibiStateRef={walkCtrl.liveStateRef}
            registerActorDomRef={registerActorDomRef}
            onMoveChibi={handleMoveChibi}
            onMoveProp={handleMoveProp}
          />
        </div>

        {!holdBeforeAfter && (
          <SceneWeatherParticlesCanvas weather={activeWeather} intensityPct={params.weatherFxIntensity} />
        )}

        {holdBeforeAfter && (
          <div
            className="absolute top-11 left-1/2 -translate-x-1/2 z-30 px-2.5 py-0.5 rounded-full text-[11px] font-bold text-white shadow pointer-events-none"
            style={{ backgroundColor: 'var(--nagi-warm)' }}
          >
            原始未調色對照
          </div>
        )}
      </div>

      <SceneStylizationTuner
        dockMode={dockMode}
        onChangeDockMode={setDockMode}
        sceneSource={sceneSource}
        onChangeSceneSource={(id) => {
          setSceneSource(id);
          setNormalMode('baked_normal');
        }}
        activePresetId={activePresetId}
        onSelectPreset={(pid) => {
          setActivePresetId(pid);
          updateParams({ ...SCENE_STYLE_PRESETS[pid].params });
        }}
        params={params}
        onChangeParams={(next) => {
          setActivePresetId(null);
          updateParams(next);
        }}
        normalMode={normalMode}
        onChangeNormalMode={setNormalMode}
        skyOverride={skyOverride}
        onChangeSkyOverride={setSkyOverride}
        weatherOverride={weatherOverride}
        onChangeWeatherOverride={setWeatherOverride}
        showChibis={showChibis}
        onToggleChibis={() => setShowChibis((v) => !v)}
        showProps={showProps}
        onToggleProps={() => setShowProps((v) => !v)}
        showOcc={showOcc}
        onToggleOcc={() => setShowOcc((v) => !v)}
        highlightOcc={highlightOcc}
        onToggleHighlightOcc={() => setHighlightOcc((v) => !v)}
        showScaleGrid={showScaleGrid}
        onToggleScaleGrid={() => setShowScaleGrid((v) => !v)}
        chibiFps={chibiFps}
        onChangeChibiFps={setChibiFps}
        showGizmos={showGizmos}
        onToggleGizmos={() => setShowGizmos((v) => !v)}
        onTriggerTestWalk={handleTriggerTestWalk}
        onResetPositions={() => {
          setPropUvOverrides({});
          setBossUv(bundle.bossUv);
          setGuestUv(bundle.guestUv);
          walkCtrl.setActorUvImmediate('boss', bundle.bossUv);
          walkCtrl.setActorUvImmediate('guest', bundle.guestUv);
        }}
        onFrameMode={handleFrameMode}
        holdBeforeAfter={holdBeforeAfter}
        onSetHoldBeforeAfter={setHoldBeforeAfter}
        onCopyJson={handleCopyJson}
        onResetAll={handleResetAll}
      />
    </div>
  );
}

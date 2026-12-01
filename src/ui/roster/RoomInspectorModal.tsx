import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactElement,
  type WheelEvent as ReactWheelEvent,
} from 'react';
import {
  DEBUG_PLACEHOLDER_SLOTS,
  getProtagonistPlaceholderUrls,
} from '../assets/assetResolver.ts';
import type { BakedRoomGalleryEntry } from '../scene/bakedVenueManifest.ts';
import {
  WebglIsoSceneCanvas,
  type SceneChibiActorSpec,
} from '../scene/lab/WebglIsoSceneCanvas.tsx';
import { loadPersistedSceneParams } from '../scene/scene-stylization.ts';
import { ROOM_THEME_META } from './furnitureLabelsZh.ts';

type RoomBufferMode = 'graded' | 'raw' | 'nhz' | 'depth';

export function RoomInspectorModal({
  rooms,
  activeIndex,
  onSelectIndex,
  onClose,
}: {
  rooms: readonly BakedRoomGalleryEntry[];
  activeIndex: number;
  onSelectIndex: (idx: number) => void;
  onClose: () => void;
}): ReactElement | null {
  const room = rooms[activeIndex] ?? null;
  const [viewMode, setViewMode] = useState<RoomBufferMode>('graded');
  const [showProps, setShowProps] = useState<boolean>(true);
  const [showExterior, setShowExterior] = useState<boolean>(true);
  const [showChibis, setShowChibis] = useState<boolean>(false);
  const [zoom, setZoom] = useState<number>(1.25);
  const [panPx, setPanPx] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const stageRef = useRef<HTMLDivElement | null>(null);
  const wheelRafRef = useRef<number | null>(null);
  const panRafRef = useRef<number | null>(null);
  const pendingZoomDeltaRef = useRef<number>(0);
  const pendingPanRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    return () => {
      if (wheelRafRef.current !== null) cancelAnimationFrame(wheelRafRef.current);
      if (panRafRef.current !== null) cancelAnimationFrame(panRafRef.current);
    };
  }, []);

  const sceneParams = useMemo(() => loadPersistedSceneParams(), []);
  const protagUrls = useMemo(() => getProtagonistPlaceholderUrls(), []);
  const slot1 = DEBUG_PLACEHOLDER_SLOTS[0];

  const chibiActors = useMemo<SceneChibiActorSpec[]>(() => {
    if (!room) return [];
    return [
      { id: 'boss', colorUrl: protagUrls.isoUrl, uv: room.bundle.bossUv },
      { id: 'guest', colorUrl: slot1.isoUrl, uv: room.bundle.guestUv },
    ];
  }, [protagUrls.isoUrl, room, slot1.isoUrl]);

  // Preload depth map so switching to `遮擋深度` is instantaneous
  useEffect(() => {
    if (!room?.bundle.depthUrl) return;
    const pre = new Image();
    pre.src = room.bundle.depthUrl;
  }, [room?.bundle.depthUrl]);

  // Center softly on active room whenever switching rooms
  useEffect(() => {
    if (!room) return;
    const box = stageRef.current;
    const w = box?.clientWidth ?? 880;
    const h = box?.clientHeight ?? 704;
    const initZoom = 1.25;
    setZoom(initZoom);
    setPanPx({
      x: -((room.bundle.activeCenterUv[0] - 0.5) * w * initZoom * 0.72),
      y: -((room.bundle.activeCenterUv[1] - 0.5) * h * initZoom * 0.72),
    });
  }, [room?.zoneId]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowLeft' && rooms.length > 1) {
        e.preventDefault();
        onSelectIndex((activeIndex - 1 + rooms.length) % rooms.length);
      } else if (e.key === 'ArrowRight' && rooms.length > 1) {
        e.preventDefault();
        onSelectIndex((activeIndex + 1) % rooms.length);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeIndex, onClose, onSelectIndex, rooms.length]);

  if (!room) return null;

  const { bundle } = room;
  const themeMeta = ROOM_THEME_META[room.theme];
  const bldgSizePct = (100 / Math.max(0.5, bundle.buildingScaleRatio)).toFixed(2);

  const clampBound = (val: number, minBound: number, maxBound: number): number => {
    const deadzone = 1e-4;
    if (minBound >= maxBound - deadzone) return minBound;
    return Math.max(minBound, Math.min(maxBound, val));
  };

  const handleWheel = (e: ReactWheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    pendingZoomDeltaRef.current += e.deltaY < 0 ? 0.16 : -0.16;
    if (wheelRafRef.current !== null) return;
    wheelRafRef.current = requestAnimationFrame(() => {
      wheelRafRef.current = null;
      const delta = pendingZoomDeltaRef.current;
      pendingZoomDeltaRef.current = 0;
      setZoom((z) => Number(clampBound(z + delta, 0.75, 2.8).toFixed(2)));
    });
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest('button')) return;
    const sx = e.clientX - panPx.x;
    const sy = e.clientY - panPx.y;
    const onMove = (ev: PointerEvent) => {
      pendingPanRef.current = {
        x: clampBound(ev.clientX - sx, -520, 520),
        y: clampBound(ev.clientY - sy, -440, 440),
      };
      if (panRafRef.current !== null) return;
      panRafRef.current = requestAnimationFrame(() => {
        panRafRef.current = null;
        if (pendingPanRef.current) setPanPx(pendingPanRef.current);
      });
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const handleResetView = () => {
    setZoom(1.0);
    setPanPx({ x: 0, y: 0 });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-slate-900/35 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        ref={stageRef}
        className="relative w-full max-w-[960px] aspect-[5/4] max-h-[88vh] rounded-3xl overflow-hidden shadow-2xl border border-white/70 bg-[#C7D3D9] select-none"
        onClick={(e) => e.stopPropagation()}
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
      >
        {/* Top Floating Info Pill + Close */}
        <div className="absolute top-3.5 left-3.5 right-3.5 z-20 flex items-center justify-between gap-2 pointer-events-none">
          <div
            className="pointer-events-auto px-3.5 py-1.5 rounded-full flex items-center gap-2 text-[13px] shadow-sm border border-white/75 backdrop-blur-md"
            style={{ backgroundColor: 'rgba(248, 250, 252, 0.88)', color: '#1F2937' }}
          >
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0 border border-black/10"
              style={{ backgroundColor: themeMeta.dot }}
            />
            <span className="font-bold">{room.zoneLabel}</span>
            <span className="text-[11px] font-semibold text-slate-500">{room.venueName}</span>
            <span className="text-[11px] font-medium text-slate-500 tabular-nums">
              {room.propCount} 件家具
            </span>
          </div>

          <button
            type="button"
            aria-label="關閉"
            onClick={onClose}
            className="pointer-events-auto w-9 h-9 rounded-full flex items-center justify-center text-[18px] font-semibold border border-white/75 shadow-sm backdrop-blur-md hover:scale-105 active:scale-95 transition cursor-pointer"
            style={{ backgroundColor: 'rgba(248, 250, 252, 0.88)', color: '#1F2937' }}
          >
            ×
          </button>
        </div>

        {/* Left / Right Room Navigation */}
        {rooms.length > 1 && (
          <>
            <button
              type="button"
              aria-label="上一間房間"
              onClick={() => onSelectIndex((activeIndex - 1 + rooms.length) % rooms.length)}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full flex items-center justify-center border border-white/75 shadow-sm backdrop-blur-md hover:scale-105 active:scale-95 transition cursor-pointer"
              style={{ backgroundColor: 'rgba(248, 250, 252, 0.84)', color: '#1F2937' }}
            >
              ‹
            </button>
            <button
              type="button"
              aria-label="下一間房間"
              onClick={() => onSelectIndex((activeIndex + 1) % rooms.length)}
              className="absolute right-3.5 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full flex items-center justify-center border border-white/75 shadow-sm backdrop-blur-md hover:scale-105 active:scale-95 transition cursor-pointer"
              style={{ backgroundColor: 'rgba(248, 250, 252, 0.84)', color: '#1F2937' }}
            >
              ›
            </button>
          </>
        )}

        {/* Zoomable / Pannable Scene Surface */}
        <div
          className="w-full h-full relative cursor-grab active:cursor-grabbing"
          style={{
            transform: `translate(${panPx.x.toFixed(1)}px, ${panPx.y.toFixed(1)}px) scale(${zoom})`,
            transformOrigin: 'center center',
          }}
        >
          {bundle.depthUrl && (
            <div
              className={
                viewMode === 'depth'
                  ? 'absolute inset-0 bg-[#182026] flex items-center justify-center z-10'
                  : 'absolute inset-0 bg-[#182026] flex items-center justify-center opacity-0 pointer-events-none -z-10'
              }
            >
              <img
                src={bundle.depthUrl}
                alt={`${room.zoneLabel} 遮擋深度圖`}
                loading="eager"
                decoding="sync"
                className="object-contain pointer-events-none"
                style={{
                  width: `${bldgSizePct}%`,
                  height: `${bldgSizePct}%`,
                }}
              />
            </div>
          )}
          <div className={viewMode === 'depth' && bundle.depthUrl ? 'w-full h-full invisible pointer-events-none' : 'w-full h-full'}>
            <WebglIsoSceneCanvas
              layerMode={bundle.layerMode}
              exteriorUrl={bundle.exteriorUrl}
              showExterior={showExterior}
              colorUrl={bundle.colorUrl}
              nhzUrl={bundle.nhzUrl}
              depthUrl={bundle.depthUrl}
              aspectRatio={bundle.aspectRatio}
              orthoHeightUnits={bundle.orthoHeightUnits}
              buildingScaleRatio={bundle.buildingScaleRatio}
              floorY={bundle.floorY}
              params={sceneParams}
              normalMode={viewMode === 'nhz' ? 'debug_normals' : 'baked_normal'}
              sky="sun"
              weather="cloudy"
              holdBeforeAfter={viewMode === 'raw'}
              activeCenterUv={bundle.activeCenterUv}
              activeRadiusUv={bundle.activeRadiusUv}
              lanternUv={bundle.lanternUv}
              lanternEnabled
              showProps={showProps}
              showChibis={showChibis}
              showOcc
              highlightOcc={false}
              placedProps={bundle.placedProps}
              propSpritesByKey={bundle.propSpritesByKey}
              chibiActors={chibiActors}
            />
          </div>
        </div>

        {/* Bottom Floating Single-Row Control Pill */}
        <div
          className="absolute bottom-3.5 left-1/2 -translate-x-1/2 z-20 flex flex-nowrap items-center justify-center gap-1 px-3 py-1.5 rounded-full border border-white/80 shadow-md backdrop-blur-md whitespace-nowrap"
          style={{ backgroundColor: 'rgba(248, 250, 252, 0.90)' }}
        >
          {(
            [
              { id: 'graded', label: '實機調光' },
              { id: 'raw', label: '烘焙原圖' },
              { id: 'nhz', label: '法線 NHZ' },
              { id: 'depth', label: '遮擋深度' },
            ] as const
          ).map((m) => {
            const active = viewMode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                aria-pressed={active}
                onClick={() => setViewMode(m.id)}
                className="px-2.5 py-1 rounded-full text-[12px] font-semibold cursor-pointer whitespace-nowrap"
                style={{
                  backgroundColor: active ? '#4A9379' : 'transparent',
                  color: active ? '#FFFFFF' : '#475569',
                }}
              >
                {m.label}
              </button>
            );
          })}

          {viewMode !== 'depth' && (
            <>
              <span className="w-px h-4 bg-slate-900/12 mx-0.5 shrink-0" />
              {[
                { key: 'props', label: '家具', active: showProps, toggle: () => setShowProps((v) => !v) },
                { key: 'ext', label: '外景', active: showExterior, toggle: () => setShowExterior((v) => !v) },
                { key: 'chibi', label: '小人', active: showChibis, toggle: () => setShowChibis((v) => !v) },
              ].map((t) => (
                <button
                  key={t.key}
                  type="button"
                  aria-pressed={t.active}
                  onClick={t.toggle}
                  className="px-2.5 py-1 rounded-full text-[12px] font-semibold cursor-pointer whitespace-nowrap"
                  style={{
                    backgroundColor: t.active ? 'rgba(74, 147, 121, 0.16)' : 'transparent',
                    color: t.active ? '#2F6855' : '#64748B',
                  }}
                >
                  {t.label}
                </button>
              ))}
            </>
          )}

          <span className="w-px h-4 bg-slate-900/12 mx-0.5 shrink-0" />

          <button
            type="button"
            onClick={handleResetView}
            className="px-2.5 py-1 rounded-full text-[12px] font-semibold text-slate-600 hover:bg-slate-900/6 cursor-pointer tabular-nums whitespace-nowrap"
          >
            1×
          </button>
        </div>
      </div>
    </div>
  );
}

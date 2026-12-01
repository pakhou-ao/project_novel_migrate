import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactElement } from 'react';
import { createPortal } from 'react-dom';
import type { SkyIcon, WeatherKind } from '../../../core/types.ts';
import { InfoCircleIcon } from '../../primitives/VectorIcons.tsx';
import { clampWithDeadzone } from '../bakedVenueManifest.ts';
import type { ChibiFpsMode } from '../chibi/useChibiWalkController.ts';
import {
  DEFAULT_SCENE_LAB_PARAMS,
  SCENE_LAB_SLIDER_GROUPS,
  SCENE_LAB_SLIDER_META,
  SCENE_STYLE_PRESETS,
  type LabSceneSourceId,
  type NormalShadingMode,
  type SceneLabParams,
  type SceneLabSliderGroup,
  type SceneStylePresetId,
} from '../scene-stylization.ts';

function HoverInfoBadge({
  tooltip,
  align = 'left',
}: {
  tooltip: string;
  align?: 'left' | 'center' | 'right';
}): ReactElement {
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number; flipBelow: boolean } | null>(null);

  const openTip = () => {
    const el = btnRef.current;
    if (!el || typeof window === 'undefined') return;
    const rect = el.getBoundingClientRect();
    const width = 212;
    let left =
      align === 'right'
        ? rect.right - width
        : align === 'center'
          ? rect.left + rect.width * 0.5 - width * 0.5
          : rect.left;
    left = clampWithDeadzone(left, 8, window.innerWidth - width - 8);
    const flipBelow = rect.top < 110;
    const top = flipBelow ? rect.bottom + 6 : rect.top - 6;
    setPos({ left, top, flipBelow });
  };

  return (
    <span
      className="relative inline-flex items-center"
      onMouseEnter={openTip}
      onMouseLeave={() => setPos(null)}
      onClick={() => (pos ? setPos(null) : openTip())}
    >
      <button
        ref={btnRef}
        type="button"
        onFocus={openTip}
        onBlur={() => setPos(null)}
        aria-label={tooltip}
        className="transition-colors cursor-help inline-flex items-center justify-center p-0.5 opacity-65 hover:opacity-100"
        style={{ color: 'var(--nagi-ink-secondary)' }}
      >
        <InfoCircleIcon size={15} />
      </button>
      {pos &&
        typeof document !== 'undefined' &&
        createPortal(
          <span
            role="tooltip"
            style={{
              position: 'fixed',
              left: pos.left,
              top: pos.top,
              transform: pos.flipBelow ? 'none' : 'translateY(-100%)',
              width: 212,
              zIndex: 9999,
              backgroundColor: 'rgba(255, 255, 255, 0.98)',
              border: '1px solid rgba(24, 34, 50, 0.14)',
              color: 'var(--nagi-ink)',
            }}
            className="rounded-xl px-3 py-2 text-[12px] leading-relaxed shadow-lg pointer-events-none"
          >
            {tooltip}
          </span>,
          document.body
        )}
    </span>
  );
}

export type TunerDockMode = 'bottom' | 'floating' | 'collapsed';

const SCENE_SOURCE_OPTIONS: ReadonlyArray<{ id: LabSceneSourceId; label: string }> = [
  { id: 'current_game_zone', label: '目前遊戲房間 (空房殼+即時家具)' },
  { id: 'smoke_clean_crossroad', label: '校準 2D 十字路' },
];

const NORMAL_MODE_OPTIONS: ReadonlyArray<{ id: NormalShadingMode; label: string }> = [
  { id: 'baked_normal', label: '烘焙法線' },
  { id: 'screen_relief_2d', label: '2D浮雕' },
  { id: 'flat_off', label: '關法線' },
  { id: 'debug_normals', label: '法線圖' },
  { id: 'debug_zones', label: '分區圖' },
];

const SKY_OPTIONS: ReadonlyArray<{ id: SkyIcon | 'clock'; label: string }> = [
  { id: 'clock', label: '時鐘' },
  { id: 'dawn', label: '清晨' },
  { id: 'sun', label: '白晝' },
  { id: 'sunset', label: '日落' },
  { id: 'moon', label: '夜晚' },
];

const WEATHER_OPTIONS: ReadonlyArray<{ id: WeatherKind | 'clock'; label: string }> = [
  { id: 'clock', label: '時鐘' },
  { id: 'clear', label: '晴' },
  { id: 'cloudy', label: '陰' },
  { id: 'rain', label: '雨' },
  { id: 'snow', label: '雪' },
];

export function SceneStylizationTuner({
  dockMode,
  onChangeDockMode,
  sceneSource,
  onChangeSceneSource,
  activePresetId,
  onSelectPreset,
  params,
  onChangeParams,
  normalMode,
  onChangeNormalMode,
  skyOverride,
  onChangeSkyOverride,
  weatherOverride,
  onChangeWeatherOverride,
  showChibis,
  onToggleChibis,
  showProps,
  onToggleProps,
  showOcc,
  onToggleOcc,
  highlightOcc,
  onToggleHighlightOcc,
  showScaleGrid,
  onToggleScaleGrid,
  chibiFps = 60,
  onChangeChibiFps,
  showGizmos = false,
  onToggleGizmos,
  onTriggerTestWalk,
  onResetPositions,
  onFrameMode,
  holdBeforeAfter,
  onSetHoldBeforeAfter,
  onCopyJson,
  onResetAll,
}: {
  dockMode: TunerDockMode;
  onChangeDockMode: (mode: TunerDockMode) => void;
  sceneSource: LabSceneSourceId;
  onChangeSceneSource: (id: LabSceneSourceId) => void;
  activePresetId: SceneStylePresetId | null;
  onSelectPreset: (id: SceneStylePresetId) => void;
  params: SceneLabParams;
  onChangeParams: (next: SceneLabParams) => void;
  normalMode: NormalShadingMode;
  onChangeNormalMode: (mode: NormalShadingMode) => void;
  skyOverride: SkyIcon | 'clock';
  onChangeSkyOverride: (sky: SkyIcon | 'clock') => void;
  weatherOverride: WeatherKind | 'clock';
  onChangeWeatherOverride: (weather: WeatherKind | 'clock') => void;
  showChibis: boolean;
  onToggleChibis: () => void;
  showProps: boolean;
  onToggleProps: () => void;
  showOcc: boolean;
  onToggleOcc: () => void;
  highlightOcc: boolean;
  onToggleHighlightOcc: () => void;
  showScaleGrid: boolean;
  onToggleScaleGrid: () => void;
  chibiFps?: ChibiFpsMode;
  onChangeChibiFps?: (fps: ChibiFpsMode) => void;
  showGizmos?: boolean;
  onToggleGizmos?: () => void;
  onTriggerTestWalk?: () => void;
  onResetPositions: () => void;
  onFrameMode: (mode: 'overview' | 'room') => void;
  holdBeforeAfter: boolean;
  onSetHoldBeforeAfter: (hold: boolean) => void;
  onCopyJson: () => void;
  onResetAll: () => void;
}): ReactElement {
  const [activeGroup, setActiveGroup] = useState<SceneLabSliderGroup>('grading');
  const [floatPos, setFloatPos] = useState<{ x: number; y: number }>({ x: 20, y: 56 });
  const floatDragRafRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (floatDragRafRef.current !== null) {
        cancelAnimationFrame(floatDragRafRef.current);
        floatDragRafRef.current = null;
      }
    };
  }, []);

  const startFloatDrag = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (dockMode !== 'floating') return;
    if ((e.target as HTMLElement).closest('button')) return;
    e.preventDefault();
    const startX = e.clientX - floatPos.x;
    const startY = e.clientY - floatPos.y;
    let pendingPos: { x: number; y: number } | null = null;
    const onMove = (ev: PointerEvent) => {
      pendingPos = {
        x: clampWithDeadzone(ev.clientX - startX, 8, window.innerWidth - 320),
        y: clampWithDeadzone(ev.clientY - startY, 8, window.innerHeight - 160),
      };
      if (floatDragRafRef.current !== null) return;
      floatDragRafRef.current = requestAnimationFrame(() => {
        floatDragRafRef.current = null;
        if (pendingPos) {
          setFloatPos(pendingPos);
          pendingPos = null;
        }
      });
    };
    const onUp = () => {
      if (floatDragRafRef.current !== null) {
        cancelAnimationFrame(floatDragRafRef.current);
        floatDragRafRef.current = null;
      }
      if (pendingPos) {
        setFloatPos(pendingPos);
        pendingPos = null;
      }
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  if (dockMode === 'collapsed') {
    return (
      <div className="absolute bottom-3 left-16 right-3 z-30 flex items-center justify-end gap-1.5 pointer-events-none">
        <button
          type="button"
          onClick={() => onChangeDockMode('bottom')}
          className="pointer-events-auto px-3 py-1.5 rounded-full text-[12px] font-bold shadow-md cursor-pointer transition active:scale-95"
          style={{
            backgroundColor: 'var(--nagi-glass-strong-bg)',
            backdropFilter: 'blur(var(--nagi-glass-blur))',
            border: '1px solid var(--nagi-glass-border)',
            color: 'var(--nagi-accent)',
          }}
        >
          調參面板
        </button>
        <button
          type="button"
          onPointerDown={() => onSetHoldBeforeAfter(true)}
          onPointerUp={() => onSetHoldBeforeAfter(false)}
          onPointerLeave={() => onSetHoldBeforeAfter(false)}
          className="pointer-events-auto px-3 py-1.5 rounded-full text-[12px] font-bold shadow-md cursor-pointer select-none"
          style={{
            backgroundColor: holdBeforeAfter ? 'var(--nagi-warm)' : 'var(--nagi-glass-strong-bg)',
            backdropFilter: 'blur(var(--nagi-glass-blur))',
            border: '1px solid var(--nagi-glass-border)',
            color: holdBeforeAfter ? '#FFFFFF' : 'var(--nagi-ink)',
          }}
        >
          按住原圖
        </button>
      </div>
    );
  }

  const slidersInGroup = SCENE_LAB_SLIDER_META.filter((m) => m.group === activeGroup);

  const panelBody = (
    <div
      className="flex flex-col overflow-hidden"
      style={{
        backgroundColor: 'var(--nagi-glass-strong-bg)',
        backdropFilter: 'blur(var(--nagi-glass-blur))',
        WebkitBackdropFilter: 'blur(var(--nagi-glass-blur))',
        border: '1px solid var(--nagi-glass-border)',
        boxShadow: 'var(--nagi-glass-shadow)',
        color: 'var(--nagi-ink)',
        borderRadius: dockMode === 'floating' ? 18 : '18px 18px 0 0',
        height: '100%',
      }}
    >
      {/* Header Bar */}
      <div
        onPointerDown={startFloatDrag}
        className={`px-3 py-2 border-b border-slate-900/10 flex items-center justify-between gap-1.5 shrink-0 ${
          dockMode === 'floating' ? 'cursor-move' : ''
        }`}
      >
        <div className="flex items-center gap-1.5">
          <span className="text-[12px] font-bold" style={{ color: 'var(--nagi-accent)' }}>
            場景實驗室
          </span>
          <HoverInfoBadge tooltip="獨立 WebGL2 等距場景風格實驗室：支援 2D+Normal 即時打光、十字路口外景空氣融合、可拖曳立燈與茶几測試。雙擊單項滑桿標籤可重置該項。" />
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onPointerDown={() => onSetHoldBeforeAfter(true)}
            onPointerUp={() => onSetHoldBeforeAfter(false)}
            onPointerLeave={() => onSetHoldBeforeAfter(false)}
            className="px-2 py-0.5 rounded-lg text-[11px] font-bold cursor-pointer select-none transition"
            style={{
              backgroundColor: holdBeforeAfter ? 'var(--nagi-warm)' : 'rgba(24,34,50,0.07)',
              color: holdBeforeAfter ? '#FFFFFF' : 'var(--nagi-ink)',
            }}
          >
            按住原圖
          </button>
          <button
            type="button"
            onClick={() => onChangeDockMode(dockMode === 'floating' ? 'bottom' : 'floating')}
            className="px-2 py-0.5 rounded-lg text-[11px] font-bold cursor-pointer transition"
            style={{ backgroundColor: 'rgba(24,34,50,0.07)', color: 'var(--nagi-ink)' }}
          >
            {dockMode === 'floating' ? '底嵌' : '浮窗'}
          </button>
          <button
            type="button"
            onClick={() => onChangeDockMode('collapsed')}
            className="px-2 py-0.5 rounded-lg text-[11px] font-bold cursor-pointer transition"
            style={{ backgroundColor: 'rgba(24,34,50,0.07)', color: 'var(--nagi-ink-secondary)' }}
          >
            收合
          </button>
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto nagi-scroll px-3 py-2.5 space-y-2.5">
        {/* 1. Scene Source + Framing */}
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-1">
            <div className="flex items-center gap-1">
              <span className="text-[11px] font-bold" style={{ color: 'var(--nagi-ink-secondary)' }}>
                測試場景
              </span>
              <HoverInfoBadge tooltip="切換新烘「十字路口＋室內」3D 測試景、舊版銀座本店街景對照，或現有暫存房間。" />
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => onFrameMode('overview')}
                className="px-1.5 py-0.5 rounded text-[11px] font-semibold cursor-pointer bg-slate-900/6 hover:bg-slate-900/12"
              >
                全景
              </button>
              <button
                type="button"
                onClick={() => onFrameMode('room')}
                className="px-1.5 py-0.5 rounded text-[11px] font-semibold cursor-pointer bg-slate-900/6 hover:bg-slate-900/12"
              >
                亮房
              </button>
            </div>
          </div>
          <div className="flex flex-wrap gap-1">
            {SCENE_SOURCE_OPTIONS.map((opt) => {
              const active = sceneSource === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeSceneSource(opt.id)}
                  className="px-2 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition"
                  style={{
                    backgroundColor: active ? 'var(--nagi-accent)' : 'rgba(24,34,50,0.06)',
                    color: active ? '#FFFFFF' : 'var(--nagi-ink)',
                  }}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* 2. Presets */}
        <div className="space-y-1 pt-1.5 border-t border-slate-900/8">
          <div className="flex items-center gap-1">
            <span className="text-[11px] font-bold" style={{ color: 'var(--nagi-ink-secondary)' }}>
              風格預設
            </span>
            <HoverInfoBadge tooltip="一鍵套用四組不同光影與調色取向，作為微調起點。" />
          </div>
          <div className="grid grid-cols-4 gap-1">
            {(Object.keys(SCENE_STYLE_PRESETS) as SceneStylePresetId[]).map((pid) => {
              const preset = SCENE_STYLE_PRESETS[pid];
              const active = activePresetId === pid;
              return (
                <button
                  key={pid}
                  type="button"
                  title={preset.tooltip}
                  onClick={() => onSelectPreset(pid)}
                  className="py-1 px-1 rounded-lg text-[11px] font-bold cursor-pointer transition truncate"
                  style={{
                    backgroundColor: active ? 'var(--nagi-warm)' : 'rgba(24,34,50,0.06)',
                    color: active ? '#FFFFFF' : 'var(--nagi-ink)',
                  }}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* 3. Sky & Weather Preview Override */}
        <div className="grid grid-cols-2 gap-2 pt-1.5 border-t border-slate-900/8">
          <div className="space-y-1">
            <div className="flex items-center gap-1">
              <span className="text-[11px] font-bold" style={{ color: 'var(--nagi-ink-secondary)' }}>
                時段光影
              </span>
              <HoverInfoBadge tooltip="即時切換清晨、白晝、日落與夜晚室內暖燈池（不更動遊戲時鐘）。" />
            </div>
            <div className="flex flex-wrap gap-1">
              {SKY_OPTIONS.map((opt) => {
                const active = skyOverride === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onChangeSkyOverride(opt.id)}
                    className="px-1.5 py-0.5 rounded text-[11px] font-bold cursor-pointer transition"
                    style={{
                      backgroundColor: active ? 'var(--nagi-accent)' : 'rgba(24,34,50,0.06)',
                      color: active ? '#FFFFFF' : 'var(--nagi-ink)',
                    }}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex items-center gap-1">
              <span className="text-[11px] font-bold" style={{ color: 'var(--nagi-ink-secondary)' }}>
                天氣氛圍
              </span>
              <HoverInfoBadge tooltip="即時預覽晴、陰、雨、雪氛圍與雨天路面反光／動態粒子。" align="right" />
            </div>
            <div className="flex flex-wrap gap-1">
              {WEATHER_OPTIONS.map((opt) => {
                const active = weatherOverride === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onChangeWeatherOverride(opt.id)}
                    className="px-1.5 py-0.5 rounded text-[11px] font-bold cursor-pointer transition"
                    style={{
                      backgroundColor: active ? 'var(--nagi-accent)' : 'rgba(24,34,50,0.06)',
                      color: active ? '#FFFFFF' : 'var(--nagi-ink)',
                    }}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* 4. Normal Mode & Interactive Layers */}
        <div className="space-y-1.5 pt-1.5 border-t border-slate-900/8">
          <div className="flex items-center gap-1">
            <span className="text-[11px] font-bold" style={{ color: 'var(--nagi-ink-secondary)' }}>
              法線與視圖模式
            </span>
            <HoverInfoBadge tooltip="對照「烘焙法線貼圖」vs「純 2D 自動浮雕法線」vs「關閉法線」，或檢視法線圖／室內外分區遮罩。" />
          </div>
          <div className="grid grid-cols-5 gap-1">
            {NORMAL_MODE_OPTIONS.map((opt) => {
              const active = normalMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeNormalMode(opt.id)}
                  className="py-1 px-0.5 rounded-lg text-[11px] font-bold cursor-pointer transition truncate"
                  style={{
                    backgroundColor: active ? 'var(--nagi-accent)' : 'rgba(24,34,50,0.06)',
                    color: active ? '#FFFFFF' : 'var(--nagi-ink)',
                  }}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-1 pt-0.5">
            {[
              { label: '1m比例尺', on: showScaleGrid, click: onToggleScaleGrid },
              { label: '可移道具', on: showProps, click: onToggleProps },
              { label: 'Q版小人', on: showChibis, click: onToggleChibis },
              { label: '前牆遮罩', on: showOcc, click: onToggleOcc },
              { label: '遮罩高亮', on: highlightOcc, click: onToggleHighlightOcc },
              ...(onToggleGizmos ? [{ label: '骨架線', on: showGizmos, click: onToggleGizmos }] : []),
            ].map((t) => (
              <button
                key={t.label}
                type="button"
                onClick={t.click}
                className="px-2 py-0.5 rounded-md text-[11px] font-semibold cursor-pointer transition"
                style={{
                  backgroundColor: t.on ? 'var(--nagi-accent-soft)' : 'rgba(24,34,50,0.05)',
                  color: t.on ? 'var(--nagi-accent)' : 'var(--nagi-ink-secondary)',
                  border: t.on ? '1px solid var(--nagi-accent-border)' : '1px solid transparent',
                }}
              >
                {t.label}
              </button>
            ))}
            {onTriggerTestWalk && (
              <button
                type="button"
                onClick={onTriggerTestWalk}
                className="px-2 py-0.5 rounded-md text-[11px] font-bold cursor-pointer transition"
                style={{
                  backgroundColor: 'var(--nagi-accent)',
                  color: '#FFFFFF',
                }}
              >
                試走
              </button>
            )}
            {onChangeChibiFps && (
              <div className="inline-flex items-center rounded-md overflow-hidden border border-slate-900/12">
                {([60, 24, 12] as const).map((fps) => {
                  const active = chibiFps === fps;
                  return (
                    <button
                      key={fps}
                      type="button"
                      onClick={() => onChangeChibiFps(fps)}
                      className="px-1.5 py-0.5 text-[10px] font-bold tabular-nums cursor-pointer transition"
                      style={{
                        backgroundColor: active ? 'var(--nagi-accent-soft)' : 'rgba(255,255,255,0.65)',
                        color: active ? 'var(--nagi-accent)' : 'var(--nagi-ink-secondary)',
                      }}
                    >
                      {fps}fps
                    </button>
                  );
                })}
              </div>
            )}
            <button
              type="button"
              onClick={onResetPositions}
              className="px-2 py-0.5 rounded-md text-[11px] font-semibold cursor-pointer bg-slate-900/6 hover:bg-slate-900/12"
            >
              重設位置
            </button>
          </div>
        </div>

        {/* 5. Grouped Sliders */}
        <div className="pt-1.5 border-t border-slate-900/8 space-y-2">
          <div className="grid grid-cols-4 gap-1 p-0.5 rounded-xl bg-slate-900/6">
            {SCENE_LAB_SLIDER_GROUPS.map((g) => {
              const active = activeGroup === g.id;
              return (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setActiveGroup(g.id)}
                  className="py-1 rounded-lg text-[11px] font-bold cursor-pointer transition"
                  style={{
                    backgroundColor: active ? 'var(--nagi-accent)' : 'transparent',
                    color: active ? '#FFFFFF' : 'var(--nagi-ink-secondary)',
                  }}
                >
                  {g.label}
                </button>
              );
            })}
          </div>

          <div className="space-y-2 pb-1">
            {slidersInGroup.map((meta) => {
              const val = params[meta.key];
              const defVal = DEFAULT_SCENE_LAB_PARAMS[meta.key];
              const isDefault = Math.abs(val - defVal) < 1e-4;
              return (
                <div key={meta.key} className="space-y-0.5">
                  <div className="flex items-center justify-between gap-1.5">
                    <div
                      className="flex items-center gap-1 cursor-pointer"
                      onDoubleClick={() =>
                        onChangeParams({ ...params, [meta.key]: defVal })
                      }
                    >
                      <span className="text-[11px] font-semibold" style={{ color: 'var(--nagi-ink)' }}>
                        {meta.label}
                      </span>
                      <HoverInfoBadge tooltip={meta.tooltip} />
                    </div>
                    <span
                      onDoubleClick={() =>
                        onChangeParams({ ...params, [meta.key]: defVal })
                      }
                      className="text-[11px] font-bold tabular-nums cursor-pointer"
                      style={{ color: isDefault ? 'var(--nagi-ink-secondary)' : 'var(--nagi-accent)' }}
                    >
                      {meta.step < 1 ? val.toFixed(meta.step < 0.01 ? 3 : 2) : val}
                      {meta.unit}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={meta.min}
                    max={meta.max}
                    step={meta.step}
                    value={val}
                    onChange={(e) =>
                      onChangeParams({
                        ...params,
                        [meta.key]: Number(e.target.value),
                      })
                    }
                    className="w-full cursor-pointer h-1.5"
                    style={{ accentColor: 'var(--nagi-accent)' }}
                  />
                </div>
              );
            })}
          </div>
        </div>
        {dockMode === 'bottom' && <div className="h-3" aria-hidden="true" />}
      </div>

      {/* Footer Actions (pad left & min-h when bottom-docked so MiniPhoneDockButton + badge never overlap) */}
      <div
        className={`py-2.5 border-t border-slate-900/10 flex items-center gap-2 shrink-0 ${
          dockMode === 'bottom' ? 'min-h-[76px] pl-[72px] pr-3' : 'px-3'
        }`}
      >
        <button
          type="button"
          onClick={onCopyJson}
          className="flex-1 py-1.5 rounded-xl text-[12px] font-bold text-white cursor-pointer transition active:scale-[0.99]"
          style={{ backgroundColor: 'var(--nagi-accent)' }}
        >
          複製參數 JSON
        </button>
        <button
          type="button"
          onClick={onResetAll}
          className="px-3 py-1.5 rounded-xl text-[12px] font-bold cursor-pointer transition"
          style={{ backgroundColor: 'rgba(24,34,50,0.08)', color: 'var(--nagi-ink)' }}
        >
          還原預設
        </button>
      </div>
    </div>
  );

  if (dockMode === 'floating' && typeof document !== 'undefined') {
    return createPortal(
      <div
        className="fixed z-50"
        style={{
          left: floatPos.x,
          top: floatPos.y,
          width: 316,
          height: 'min(680px, calc(100vh - 80px))',
        }}
      >
        {panelBody}
      </div>,
      document.body
    );
  }

  return (
    <div className="relative z-30 shrink-0 h-[44%] min-h-[260px] max-h-[370px] w-full">
      {panelBody}
    </div>
  );
}

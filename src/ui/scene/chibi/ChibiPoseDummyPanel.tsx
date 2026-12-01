import type { ReactElement } from 'react';
import { PROTAG_BACK_POSE_OVERRIDES, PROTAG_FRONT_POSE_OVERRIDES } from './chibiRigAssets.ts';
import type {
  ChibiActionClip,
  ChibiPartId,
  ChibiPartPoseOverride,
  ChibiPoseOverrides,
  KframeViewSide,
} from './chibiSkeleton.ts';
import type { ChibiActorId, ChibiPoseDummyConfig } from './useChibiWalkController.ts';

const PART_OPTIONS: ReadonlyArray<{ id: ChibiPartId; label: string }> = [
  { id: 'nearArm', label: 'NearArm' },
  { id: 'farArm', label: 'FarArm' },
  { id: 'torso', label: 'Torso' },
  { id: 'head', label: 'Head' },
  { id: 'nearLeg', label: 'NearLeg' },
  { id: 'farLeg', label: 'FarLeg' },
];

const DEFAULT_PART_OVERRIDE: ChibiPartPoseOverride = {
  dx: 0,
  dy: 0,
  scaleX: 1,
  scaleY: 1,
  deg: 0,
  alpha: 1,
};

export function createDefaultPoseDummyConfig(): ChibiPoseDummyConfig {
  return {
    enabled: false,
    actorId: 'boss',
    viewSide: 'front',
    facing: 1,
    clip: 'idle',
    stridePhase: 0,
    overrides: PROTAG_FRONT_POSE_OVERRIDES,
  };
}

export function ChibiPoseDummyPanel({
  config,
  selectedPart,
  onSelectPart,
  onChange,
  onResetPart,
  onResetAll,
  onCopyJson,
  onClose,
}: {
  config: ChibiPoseDummyConfig;
  selectedPart: ChibiPartId;
  onSelectPart: (part: ChibiPartId) => void;
  onChange: (next: ChibiPoseDummyConfig) => void;
  onResetPart: (part: ChibiPartId) => void;
  onResetAll: () => void;
  onCopyJson: () => void;
  onClose: () => void;
}): ReactElement {
  const cur: ChibiPartPoseOverride = config.overrides[selectedPart] ?? DEFAULT_PART_OVERRIDE;

  const updatePart = (patch: Partial<ChibiPartPoseOverride>) => {
    const nextPart: ChibiPartPoseOverride = { ...cur, ...patch };
    const nextOverrides: ChibiPoseOverrides = {
      ...config.overrides,
      [selectedPart]: nextPart,
    };
    onChange({ ...config, overrides: nextOverrides });
  };

  return (
    <div
      data-floating-ui="true"
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      className="absolute left-2.5 right-2.5 bottom-16 z-40 rounded-2xl border p-2.5 shadow-lg pointer-events-auto"
      style={{
        backgroundColor: 'rgba(255, 253, 249, 0.88)',
        backdropFilter: 'blur(14px)',
        WebkitBackdropFilter: 'blur(14px)',
        borderColor: 'rgba(255, 255, 255, 0.94)',
        color: 'var(--nagi-ink)',
      }}
    >
      {/* Header Row: Actor / View / Facing / Clip / Actions */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 mb-2">
        <div className="flex items-center gap-1">
          {(['boss', 'guest'] as const).map((aid: ChibiActorId) => (
            <button
              key={aid}
              type="button"
              onClick={() => onChange({ ...config, actorId: aid })}
              className="px-2 py-0.5 rounded-full text-[10.5px] font-bold border cursor-pointer"
              style={{
                backgroundColor: config.actorId === aid ? '#53AF91' : 'rgba(255,255,255,0.7)',
                color: config.actorId === aid ? '#FFFFFF' : 'var(--nagi-ink)',
                borderColor: 'rgba(0,0,0,0.08)',
              }}
            >
              {aid === 'boss' ? 'Boss' : 'Guest'}
            </button>
          ))}
          {(['front', 'back'] as const).map((vs: KframeViewSide) => (
            <button
              key={vs}
              type="button"
              onClick={() =>
                onChange({
                  ...config,
                  viewSide: vs,
                  overrides:
                    config.actorId === 'boss'
                      ? (vs === 'back' ? PROTAG_BACK_POSE_OVERRIDES : PROTAG_FRONT_POSE_OVERRIDES)
                      : config.overrides,
                })
              }
              className="px-2 py-0.5 rounded-full text-[10.5px] font-bold border cursor-pointer"
              style={{
                backgroundColor: config.viewSide === vs ? '#38BDF8' : 'rgba(255,255,255,0.7)',
                color: config.viewSide === vs ? '#FFFFFF' : 'var(--nagi-ink)',
                borderColor: 'rgba(0,0,0,0.08)',
              }}
            >
              {vs === 'front' ? 'Front' : 'Back'}
            </button>
          ))}
          <button
            type="button"
            onClick={() => onChange({ ...config, facing: config.facing === 1 ? -1 : 1 })}
            className="px-2 py-0.5 rounded-full text-[10.5px] font-bold border cursor-pointer bg-white/70"
            style={{ borderColor: 'rgba(0,0,0,0.08)' }}
          >
            {config.facing === 1 ? 'Face R' : 'Face L'}
          </button>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onResetPart(selectedPart)}
            className="px-2 py-0.5 rounded-full text-[10.5px] font-bold border cursor-pointer bg-white/80"
            style={{ borderColor: 'rgba(0,0,0,0.1)' }}
          >
            Reset Part
          </button>
          <button
            type="button"
            onClick={onResetAll}
            className="px-2 py-0.5 rounded-full text-[10.5px] font-bold border cursor-pointer bg-white/80"
            style={{ borderColor: 'rgba(0,0,0,0.1)' }}
          >
            Reset All
          </button>
          <button
            type="button"
            onClick={onCopyJson}
            className="px-2 py-0.5 rounded-full text-[10.5px] font-bold border cursor-pointer text-white"
            style={{ backgroundColor: '#2B3A42', borderColor: 'transparent' }}
          >
            Copy JSON
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-2 py-0.5 rounded-full text-[10.5px] font-bold border cursor-pointer bg-white/80"
            style={{ borderColor: 'rgba(0,0,0,0.1)' }}
          >
            ✕
          </button>
        </div>
      </div>

      {/* Clip & Walk Phase */}
      <div className="flex items-center gap-1.5 mb-2">
        {(['idle', 'walk', 'serve'] as const).map((clip: ChibiActionClip) => (
          <button
            key={clip}
            type="button"
            onClick={() => onChange({ ...config, clip })}
            className="px-2 py-0.5 rounded-md text-[10.5px] font-bold border cursor-pointer"
            style={{
              backgroundColor: config.clip === clip ? '#2B3A42' : 'rgba(255,255,255,0.65)',
              color: config.clip === clip ? '#FFFFFF' : 'var(--nagi-ink)',
              borderColor: 'rgba(0,0,0,0.08)',
            }}
          >
            {clip}
          </button>
        ))}
        {config.clip === 'walk' && (
          <label className="flex-1 flex items-center gap-1.5 text-[10.5px] font-semibold ml-1">
            <span>Phase</span>
            <input
              type="range"
              min={0}
              max={6.28}
              step={0.05}
              value={config.stridePhase}
              onChange={(e) => onChange({ ...config, stridePhase: Number(e.target.value) })}
              className="flex-1 accent-[#53AF91]"
            />
            <span className="w-8 text-right tabular-nums">{config.stridePhase.toFixed(2)}</span>
          </label>
        )}
      </div>

      {/* 6-Part Selector */}
      <div className="grid grid-cols-6 gap-1 mb-2">
        {PART_OPTIONS.map((pt) => {
          const active = selectedPart === pt.id;
          return (
            <button
              key={pt.id}
              type="button"
              onClick={() => onSelectPart(pt.id)}
              className="py-1 rounded-lg text-[10.5px] font-bold border cursor-pointer truncate"
              style={{
                backgroundColor: active ? '#53AF91' : 'rgba(255,255,255,0.72)',
                color: active ? '#FFFFFF' : 'var(--nagi-ink)',
                borderColor: active ? '#53AF91' : 'rgba(0,0,0,0.08)',
              }}
            >
              {pt.label}
            </button>
          );
        })}
      </div>

      {/* Simple X / Y Axis, Scale X / Scale Y, Angle Sliders */}
      <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px] font-semibold">
        <label className="flex items-center gap-1.5">
          <span className="w-10">X</span>
          <input
            type="range"
            min={-40}
            max={40}
            step={0.5}
            value={cur.dx}
            onChange={(e) => updatePart({ dx: Number(e.target.value) })}
            className="flex-1 accent-[#53AF91]"
          />
          <span className="w-9 text-right tabular-nums">{cur.dx.toFixed(1)}</span>
        </label>

        <label className="flex items-center gap-1.5">
          <span className="w-10">Y</span>
          <input
            type="range"
            min={-40}
            max={40}
            step={0.5}
            value={cur.dy}
            onChange={(e) => updatePart({ dy: Number(e.target.value) })}
            className="flex-1 accent-[#53AF91]"
          />
          <span className="w-9 text-right tabular-nums">{cur.dy.toFixed(1)}</span>
        </label>

        <label className="flex items-center gap-1.5">
          <span className="w-10">ScaleX</span>
          <input
            type="range"
            min={0.6}
            max={1.4}
            step={0.01}
            value={cur.scaleX}
            onChange={(e) => updatePart({ scaleX: Number(e.target.value) })}
            className="flex-1 accent-[#53AF91]"
          />
          <span className="w-9 text-right tabular-nums">{cur.scaleX.toFixed(2)}</span>
        </label>

        <label className="flex items-center gap-1.5">
          <span className="w-10">ScaleY</span>
          <input
            type="range"
            min={0.6}
            max={1.4}
            step={0.01}
            value={cur.scaleY}
            onChange={(e) => updatePart({ scaleY: Number(e.target.value) })}
            className="flex-1 accent-[#53AF91]"
          />
          <span className="w-9 text-right tabular-nums">{cur.scaleY.toFixed(2)}</span>
        </label>

        <label className="flex items-center gap-1.5">
          <span className="w-10">Deg</span>
          <input
            type="range"
            min={-60}
            max={60}
            step={1}
            value={cur.deg}
            onChange={(e) => updatePart({ deg: Number(e.target.value) })}
            className="flex-1 accent-[#53AF91]"
          />
          <span className="w-9 text-right tabular-nums">{cur.deg}°</span>
        </label>

        <label className="flex items-center gap-1.5">
          <span className="w-10">Alpha</span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={cur.alpha ?? 1}
            onChange={(e) => updatePart({ alpha: Number(e.target.value) })}
            className="flex-1 accent-sky-600"
          />
          <span className="w-9 text-right tabular-nums">{(cur.alpha ?? 1).toFixed(2)}</span>
        </label>
      </div>
    </div>
  );
}

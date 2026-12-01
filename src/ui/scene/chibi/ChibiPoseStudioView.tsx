import { useEffect, useRef, useState, type ReactElement } from 'react';
import {
  CHIBI_RIG_CANVAS_H,
  CHIBI_RIG_CANVAS_W,
  GUEST_RIG_ATLAS_URLS,
  LEGACY_BOSS_RIG_ATLAS_URLS,
  PROTAG_BACK_POSE_OVERRIDES,
  PROTAG_FRONT_POSE_OVERRIDES,
} from './chibiRigAssets.ts';
import {
  buildLiveDoubleStepArmAtlas,
  C1_MASTER_BACK_SHEET_URL,
  C1_MASTER_SHEET_URL,
  loadExpressionSlicedPart,
  PROTAG_S2_SHEET_URL,
  PROTAG_V2_BACK_SHEET_URL,
  PROTAG_V2_SHEET_URL,
  UNCLE_V2_SHEET_URL,
  type ArmAlphaPipelineParams,
  type ArmStepCanvases,
  type LivePipelineResult,
} from './chibiAlphaPipeline.ts';
import {
  getCachedPreparedChibiAtlas,
  prewarmChibiAtlas,
  renderSolvedSkeletonToCanvas,
  solveChibiSkeleton,
  type ChibiActionClip,
  type ChibiPartId,
  type ChibiPartPoseOverride,
  type ChibiPoseOverrides,
  type KframeViewSide,
  type SlicedPart,
} from './chibiSkeleton.ts';

const C1_MASTER_FRONT_ATLAS_URL = new URL(
  '../../../../sandbox/chibi_rd/outputs/chibi_c1_anim/chibi_front_c1_atlas.png',
  import.meta.url,
).href;

const C1_MASTER_BACK_ATLAS_URL = new URL(
  '../../../../sandbox/chibi_rd/outputs/chibi_c1_anim/chibi_back_c1_atlas.png',
  import.meta.url,
).href;

const PROTAG_S2_FRONT_ATLAS_URL = new URL(
  '../../../../sandbox/chibi_rd/outputs/flow_c1_costume_test/chibi_protag_s2_atlas.png',
  import.meta.url,
).href;

const PROTAG_V2_FRONT_ATLAS_URL = new URL(
  '../../../../sandbox/chibi_rd/outputs/flow_c1_v2_wireframe_4/chibi_protag_v2_atlas.png',
  import.meta.url,
).href;

const PROTAG_V2_BACK_ATLAS_URL = new URL(
  '../../../../sandbox/chibi_rd/outputs/flow_back_skin1_protag_v2/chibi_protag_v2_back_atlas.png',
  import.meta.url,
).href;

const UNCLE_V2_FRONT_ATLAS_URL = new URL(
  '../../../../sandbox/chibi_rd/outputs/flow_c1_v2_wireframe_4/chibi_uncle_v2_atlas.png',
  import.meta.url,
).href;

type ExprId =
  | 'normal'
  | 'blink_closed'
  | 'happy_smile'
  | 'shy_blush'
  | 'surprised'
  | 'annoyed_glare'
  | 'sweat_awkward'
  | 'concerned_sad';

const EXPR_URLS: Record<ExprId, string> = {
  normal: new URL('../../../../sandbox/chibi_rd/outputs/flow_head_expr_7/sliced/expr_00_normal.png', import.meta.url).href,
  blink_closed: new URL('../../../../sandbox/chibi_rd/outputs/flow_head_expr_7/sliced/expr_01_blink_neutral.png', import.meta.url).href,
  happy_smile: new URL('../../../../sandbox/chibi_rd/outputs/flow_head_expr_7/sliced/expr_02_happy_smile.png', import.meta.url).href,
  shy_blush: new URL('../../../../sandbox/chibi_rd/outputs/flow_head_expr_7/sliced/expr_03_shy_blush.png', import.meta.url).href,
  surprised: new URL('../../../../sandbox/chibi_rd/outputs/flow_head_expr_7/sliced/expr_04_surprised.png', import.meta.url).href,
  annoyed_glare: new URL('../../../../sandbox/chibi_rd/outputs/flow_head_expr_7/sliced/expr_05_annoyed_glare.png', import.meta.url).href,
  sweat_awkward: new URL('../../../../sandbox/chibi_rd/outputs/flow_head_expr_7/sliced/expr_06_sweat_awkward.png', import.meta.url).href,
  concerned_sad: new URL('../../../../sandbox/chibi_rd/outputs/flow_head_expr_7/sliced/expr_07_concerned_sad.png', import.meta.url).href,
};

const EXPR_LABELS: ReadonlyArray<{ id: ExprId; label: string }> = [
  { id: 'normal', label: 'Normal' },
  { id: 'blink_closed', label: 'Blink' },
  { id: 'happy_smile', label: 'Happy' },
  { id: 'shy_blush', label: 'Shy' },
  { id: 'surprised', label: 'Surprised' },
  { id: 'annoyed_glare', label: 'Annoyed' },
  { id: 'sweat_awkward', label: 'Sweat' },
  { id: 'concerned_sad', label: 'Concerned' },
];

type DummyPresetId = 'protag_v2' | 'uncle_v2' | 'protag_s2' | 'c1_master' | 'boss' | 'guest';

const PART_OPTIONS: ReadonlyArray<{ id: ChibiPartId; label: string }> = [
  { id: 'nearArm', label: 'NearArm' },
  { id: 'farArm', label: 'FarArm' },
  { id: 'torso', label: 'Torso' },
  { id: 'head', label: 'Head' },
  { id: 'nearLeg', label: 'NearLeg' },
  { id: 'farLeg', label: 'FarLeg' },
];

function StepCanvasPreview({
  src,
  title,
  subtitle,
  darkBg = false,
}: {
  src: HTMLCanvasElement | null;
  title: string;
  subtitle: string;
  darkBg?: boolean;
}): ReactElement {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c || !src) return;
    c.width = src.width;
    c.height = src.height;
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, c.width, c.height);
      ctx.drawImage(src, 0, 0);
    }
  }, [src]);

  return (
    <div className="flex flex-col items-center gap-1.5 rounded-xl border border-slate-200 p-2 bg-white">
      <div
        className={`w-full aspect-square rounded-lg flex items-center justify-center overflow-hidden border border-slate-100 ${
          darkBg ? 'bg-slate-900' : 'bg-white'
        }`}
      >
        <canvas ref={ref} className="max-w-full max-h-full object-contain" />
      </div>
      <div className="text-[11px] font-bold text-slate-800">{title}</div>
      <div className="text-[10px] text-slate-500 text-center leading-tight">{subtitle}</div>
    </div>
  );
}

const DEFAULT_PART: ChibiPartPoseOverride = {
  dx: 0,
  dy: 0,
  scaleX: 1,
  scaleY: 1,
  deg: 0,
  alpha: 1,
};

export function ChibiPoseStudioView(): ReactElement {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [preset, setPreset] = useState<DummyPresetId>('protag_v2');
  const [activeExpr, setActiveExpr] = useState<ExprId>('normal');
  const [exprParts, setExprParts] = useState<Partial<Record<ExprId, SlicedPart>>>({});
  const exprPartsRef = useRef(exprParts);
  exprPartsRef.current = exprParts;
  const activeExprRef = useRef(activeExpr);
  activeExprRef.current = activeExpr;
  const [viewSide, setViewSide] = useState<KframeViewSide>('front');
  const [facing, setFacing] = useState<1 | -1>(1);
  const [clip, setClip] = useState<ChibiActionClip>('walk');
  const [stridePhase, setStridePhase] = useState<number>(0);
  const [autoPlay, setAutoPlay] = useState<boolean>(false);
  const [showGizmos, setShowGizmos] = useState<boolean>(true);
  const [selectedPart, setSelectedPart] = useState<ChibiPartId>('nearArm');
  const [frontOverrides, setFrontOverrides] = useState<ChibiPoseOverrides>(PROTAG_FRONT_POSE_OVERRIDES);
  const [backOverrides, setBackOverrides] = useState<ChibiPoseOverrides>(PROTAG_BACK_POSE_OVERRIDES);
  const overrides = viewSide === 'back' ? backOverrides : frontOverrides;
  const setOverrides = viewSide === 'back' ? setBackOverrides : setFrontOverrides;
  const [copiedMsg, setCopiedMsg] = useState<string | null>(null);
  const [alphaParams, setAlphaParams] = useState<ArmAlphaPipelineParams>({
    alphaSharpness: 236,
    cutExpandPx: 4,
    enabled: true,
  });
  const [pipelineRes, setPipelineRes] = useState<LivePipelineResult | null>(null);
  const [pipelineArmTab, setPipelineArmTab] = useState<'nearArm' | 'farArm'>('nearArm');
  const livePipelineRef = useRef<LivePipelineResult | null>(null);
  livePipelineRef.current = pipelineRes;

  // Prewarm atlases & expression sprites
  useEffect(() => {
    prewarmChibiAtlas(PROTAG_V2_FRONT_ATLAS_URL, false);
    prewarmChibiAtlas(PROTAG_V2_BACK_ATLAS_URL, true);
    prewarmChibiAtlas(UNCLE_V2_FRONT_ATLAS_URL, false);
    prewarmChibiAtlas(PROTAG_S2_FRONT_ATLAS_URL, false);
    prewarmChibiAtlas(C1_MASTER_FRONT_ATLAS_URL, false);
    prewarmChibiAtlas(C1_MASTER_BACK_ATLAS_URL, true);
    prewarmChibiAtlas(LEGACY_BOSS_RIG_ATLAS_URLS.frontAtlasUrl, false);
    prewarmChibiAtlas(LEGACY_BOSS_RIG_ATLAS_URLS.backAtlasUrl, true);
    prewarmChibiAtlas(GUEST_RIG_ATLAS_URLS.frontAtlasUrl, false);
    prewarmChibiAtlas(GUEST_RIG_ATLAS_URLS.backAtlasUrl, true);

    void Promise.all(
      (Object.entries(EXPR_URLS) as Array<[ExprId, string]>).map(async ([k, u]) => [
        k,
        await loadExpressionSlicedPart(u),
      ] as const),
    ).then((entries) => {
      const next: Partial<Record<ExprId, SlicedPart>> = {};
      for (const [k, part] of entries) next[k] = part;
      setExprParts(next);
    });
  }, []);

  // Live double-step image -> alpha pipeline when preset, viewSide, or alphaParams change
  useEffect(() => {
    const isBack = viewSide === 'back';
    if (isBack && preset !== 'c1_master' && preset !== 'protag_v2') {
      setPipelineRes(null);
      return;
    }
    const sheetUrl = isBack
      ? (preset === 'protag_v2' ? PROTAG_V2_BACK_SHEET_URL : C1_MASTER_BACK_SHEET_URL)
      : preset === 'protag_v2'
        ? PROTAG_V2_SHEET_URL
        : preset === 'uncle_v2'
          ? UNCLE_V2_SHEET_URL
          : preset === 'protag_s2'
            ? PROTAG_S2_SHEET_URL
            : C1_MASTER_SHEET_URL;
    const atlasUrl = isBack
      ? (preset === 'protag_v2' ? PROTAG_V2_BACK_ATLAS_URL : C1_MASTER_BACK_ATLAS_URL)
      : preset === 'protag_v2'
        ? PROTAG_V2_FRONT_ATLAS_URL
        : preset === 'uncle_v2'
          ? UNCLE_V2_FRONT_ATLAS_URL
          : preset === 'protag_s2'
            ? PROTAG_S2_FRONT_ATLAS_URL
            : C1_MASTER_FRONT_ATLAS_URL;
    let cancelled = false;
    void buildLiveDoubleStepArmAtlas(sheetUrl, atlasUrl, alphaParams, viewSide).then((res) => {
      if (!cancelled && res) setPipelineRes(res);
    });
    return () => {
      cancelled = true;
    };
  }, [preset, alphaParams, viewSide]);

  // Animation / redraw loop
  useEffect(() => {
    let raf = 0;
    let lastMs = performance.now();
    let phaseAcc = stridePhase;

    const render = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastMs) * 0.001));
      lastMs = now;
      if (autoPlay && clip === 'walk') {
        phaseAcc = (phaseAcc + dt * 6.0) % (Math.PI * 2);
      } else {
        phaseAcc = stridePhase;
      }

      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (canvas && ctx) {
        const isBack = viewSide === 'back';
        const url =
          preset === 'protag_v2'
            ? (isBack ? PROTAG_V2_BACK_ATLAS_URL : PROTAG_V2_FRONT_ATLAS_URL)
            : preset === 'uncle_v2'
              ? (isBack ? GUEST_RIG_ATLAS_URLS.backAtlasUrl : UNCLE_V2_FRONT_ATLAS_URL)
              : preset === 'protag_s2'
                ? (isBack ? GUEST_RIG_ATLAS_URLS.backAtlasUrl : PROTAG_S2_FRONT_ATLAS_URL)
                : preset === 'c1_master'
                  ? (isBack ? C1_MASTER_BACK_ATLAS_URL : C1_MASTER_FRONT_ATLAS_URL)
                  : preset === 'boss'
                    ? (isBack ? LEGACY_BOSS_RIG_ATLAS_URLS.backAtlasUrl : LEGACY_BOSS_RIG_ATLAS_URLS.frontAtlasUrl)
                    : (isBack ? GUEST_RIG_ATLAS_URLS.backAtlasUrl : GUEST_RIG_ATLAS_URLS.frontAtlasUrl);

        const useLivePipeline =
          ((!isBack && (preset === 'protag_v2' || preset === 'uncle_v2' || preset === 'protag_s2' || preset === 'c1_master')) ||
            (isBack && (preset === 'c1_master' || preset === 'protag_v2'))) &&
          livePipelineRef.current !== null;
        let atlas = useLivePipeline
          ? livePipelineRef.current!.atlas
          : getCachedPreparedChibiAtlas(url, isBack);
        if (atlas && !isBack && (preset === 'protag_v2' || preset === 'protag_s2')) {
          const curEx = activeExprRef.current;
          const ep = exprPartsRef.current;
          const exprAlign = livePipelineRef.current?.exprHeadAlign;
          if (curEx === 'normal') {
            atlas = {
              ...atlas,
              ...(exprAlign ?? {}),
              headOpen: ep.normal ?? atlas.headOpen,
              headHalf: ep.normal ?? atlas.headHalf,
              headClosed: ep.blink_closed ?? atlas.headClosed,
            };
          } else if (ep[curEx]) {
            const chosen = ep[curEx]!;
            atlas = {
              ...atlas,
              ...(exprAlign ?? {}),
              headOpen: chosen,
              headHalf: chosen,
              headClosed: chosen,
            };
          }
        }
        if (atlas) {
          const skel = solveChibiSkeleton({
            clip,
            gait: 'natural',
            timeSec: autoPlay ? now * 0.001 : 0,
            stridePhase: phaseAcc,
            speedRatio: clip === 'walk' ? 1 : 0,
            accelLean: 0,
            actorSeed: 1,
            canvasW: CHIBI_RIG_CANVAS_W,
            canvasH: CHIBI_RIG_CANVAS_H,
            torsoAspect: atlas.torsoAspect,
            isBackView: isBack,
          });
          renderSolvedSkeletonToCanvas(
            ctx,
            atlas,
            skel,
            viewSide,
            facing,
            showGizmos,
            '#38bdf8',
            overrides,
          );
        }
      }
      raf = requestAnimationFrame(render);
    };

    raf = requestAnimationFrame(render);
    return () => cancelAnimationFrame(raf);
  }, [preset, viewSide, facing, clip, stridePhase, autoPlay, showGizmos, overrides]);

  const cur: ChibiPartPoseOverride = overrides[selectedPart] ?? DEFAULT_PART;
  const updatePart = (patch: Partial<ChibiPartPoseOverride>) => {
    setOverrides((prev) => ({
      ...prev,
      [selectedPart]: { ...(prev[selectedPart] ?? DEFAULT_PART), ...patch },
    }));
  };

  const handleCopyJson = () => {
    const payload = JSON.stringify(
      { preset, viewSide, facing, clip, stridePhase: Number(stridePhase.toFixed(2)), overrides },
      null,
      2,
    );
    navigator.clipboard?.writeText(payload);
    setCopiedMsg('Copied!');
    setTimeout(() => setCopiedMsg(null), 1500);
  };

  const activeSteps: ArmStepCanvases | null = pipelineRes
    ? pipelineArmTab === 'nearArm'
      ? pipelineRes.nearArmSteps
      : pipelineRes.farArmSteps
    : null;

  return (
    <div className="min-h-screen w-full bg-white text-slate-800 flex flex-col items-center justify-start gap-6 p-4 md:p-8">
      <div className="w-full max-w-5xl flex flex-col md:flex-row items-center md:items-start justify-center gap-6">
      {/* Left: Pure White Minimal Chibi Stage (Zero Overlap) */}
      <div className="flex flex-col items-center gap-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
          <canvas
            ref={canvasRef}
            width={CHIBI_RIG_CANVAS_W}
            height={CHIBI_RIG_CANVAS_H}
            className="block bg-white"
            style={{ width: 384, height: 460 }}
          />
        </div>
        <a
          href="/?tab=rooms"
          className="text-xs font-semibold text-slate-500 hover:text-slate-800 underline"
        >
          ← Back to Rooms
        </a>
      </div>

      {/* Right: Clean Non-Overlapping Pose Controls */}
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-sm flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <h1 className="text-base font-bold text-slate-900">Chibi Posing Dummy</h1>
          <div className="flex items-center gap-1.5">
            {copiedMsg && <span className="text-xs font-semibold text-emerald-600">{copiedMsg}</span>}
            <button
              type="button"
              onClick={handleCopyJson}
              className="px-3 py-1 rounded-lg text-xs font-bold bg-slate-900 text-white cursor-pointer hover:bg-slate-700"
            >
              Copy JSON
            </button>
          </div>
        </div>

        {/* Model / View / Facing / Gizmos */}
        <div className="flex flex-wrap gap-1.5">
          {([
            ['protag_v2', 'Protag V2'],
            ['uncle_v2', 'Uncle V2'],
            ['protag_s2', 'Protag S1'],
            ['c1_master', 'C1 Master'],
            ['boss', 'Boss'],
            ['guest', 'Guest'],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setPreset(id)}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold border cursor-pointer ${
                preset === id ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-slate-50 text-slate-700 border-slate-200'
              }`}
            >
              {label}
            </button>
          ))}
          {(['front', 'back'] as const).map((vs) => (
            <button
              key={vs}
              type="button"
              onClick={() => setViewSide(vs)}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold border cursor-pointer ${
                viewSide === vs ? 'bg-sky-600 text-white border-sky-600' : 'bg-slate-50 text-slate-700 border-slate-200'
              }`}
            >
              {vs === 'front' ? 'Front' : 'Back'}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setFacing((f) => (f === 1 ? -1 : 1))}
            className="px-2.5 py-1 rounded-lg text-xs font-bold border border-slate-200 bg-slate-50 cursor-pointer"
          >
            {facing === 1 ? 'Face R' : 'Face L'}
          </button>
          <button
            type="button"
            onClick={() => setShowGizmos((g) => !g)}
            className={`px-2.5 py-1 rounded-lg text-xs font-bold border cursor-pointer ${
              showGizmos ? 'bg-amber-500 text-white border-amber-500' : 'bg-slate-50 text-slate-700 border-slate-200'
            }`}
          >
            Gizmos
          </button>
        </div>

        {/* Clip & Phase */}
        <div className="flex items-center gap-2">
          {(['idle', 'walk', 'serve'] as const).map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setClip(c)}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold border cursor-pointer ${
                clip === c ? 'bg-slate-800 text-white border-slate-800' : 'bg-slate-50 text-slate-700 border-slate-200'
              }`}
            >
              {c}
            </button>
          ))}
          {clip === 'walk' && (
            <>
              <button
                type="button"
                onClick={() => setAutoPlay((p) => !p)}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold border cursor-pointer ${
                  autoPlay ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-slate-50 text-slate-700 border-slate-200'
                }`}
              >
                {autoPlay ? 'Pause' : 'Play'}
              </button>
              <input
                type="range"
                min={0}
                max={6.28}
                step={0.05}
                value={stridePhase}
                onChange={(e) => {
                  setAutoPlay(false);
                  setStridePhase(Number(e.target.value));
                }}
                className="flex-1 accent-emerald-600"
              />
            </>
          )}
        </div>

        {/* Expression Switcher (6-pack + Normal) */}
        {(preset === 'protag_v2' || preset === 'protag_s2') && (
          <div className="flex flex-wrap items-center gap-1">
            <span className="text-[11px] font-bold text-slate-500 mr-1">Expr:</span>
            {EXPR_LABELS.map((ex) => (
              <button
                key={ex.id}
                type="button"
                onClick={() => setActiveExpr(ex.id)}
                className={`px-2 py-0.5 rounded-md text-[11px] font-bold border cursor-pointer ${
                  activeExpr === ex.id
                    ? 'bg-rose-600 text-white border-rose-600'
                    : 'bg-slate-50 text-slate-700 border-slate-200'
                }`}
              >
                {ex.label}
              </button>
            ))}
          </div>
        )}

        {/* 6-Part Selector */}
        <div className="grid grid-cols-3 gap-1.5">
          {PART_OPTIONS.map((pt) => (
            <button
              key={pt.id}
              type="button"
              onClick={() => setSelectedPart(pt.id)}
              className={`py-1.5 rounded-lg text-xs font-bold border cursor-pointer ${
                selectedPart === pt.id ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-slate-50 text-slate-700 border-slate-200'
              }`}
            >
              {pt.label}
            </button>
          ))}
        </div>

        {/* Simple X / Y / ScaleX / ScaleY / Deg Sliders */}
        <div className="flex flex-col gap-2.5 text-xs font-semibold">
          <label className="flex items-center gap-2">
            <span className="w-12 text-slate-600">X</span>
            <input
              type="range"
              min={-40}
              max={40}
              step={0.5}
              value={cur.dx}
              onChange={(e) => updatePart({ dx: Number(e.target.value) })}
              className="flex-1 accent-emerald-600"
            />
            <span className="w-10 text-right tabular-nums">{cur.dx.toFixed(1)}</span>
          </label>
          <label className="flex items-center gap-2">
            <span className="w-12 text-slate-600">Y</span>
            <input
              type="range"
              min={-40}
              max={40}
              step={0.5}
              value={cur.dy}
              onChange={(e) => updatePart({ dy: Number(e.target.value) })}
              className="flex-1 accent-emerald-600"
            />
            <span className="w-10 text-right tabular-nums">{cur.dy.toFixed(1)}</span>
          </label>
          <label className="flex items-center gap-2">
            <span className="w-12 text-slate-600">ScaleX</span>
            <input
              type="range"
              min={0.6}
              max={1.4}
              step={0.01}
              value={cur.scaleX}
              onChange={(e) => updatePart({ scaleX: Number(e.target.value) })}
              className="flex-1 accent-emerald-600"
            />
            <span className="w-10 text-right tabular-nums">{cur.scaleX.toFixed(2)}</span>
          </label>
          <label className="flex items-center gap-2">
            <span className="w-12 text-slate-600">ScaleY</span>
            <input
              type="range"
              min={0.6}
              max={1.4}
              step={0.01}
              value={cur.scaleY}
              onChange={(e) => updatePart({ scaleY: Number(e.target.value) })}
              className="flex-1 accent-emerald-600"
            />
            <span className="w-10 text-right tabular-nums">{cur.scaleY.toFixed(2)}</span>
          </label>
          <label className="flex items-center gap-2">
            <span className="w-12 text-slate-600">Deg</span>
            <input
              type="range"
              min={-60}
              max={60}
              step={1}
              value={cur.deg}
              onChange={(e) => updatePart({ deg: Number(e.target.value) })}
              className="flex-1 accent-emerald-600"
            />
            <span className="w-10 text-right tabular-nums">{cur.deg}°</span>
          </label>
          <label className="flex items-center gap-2">
            <span className="w-12 text-slate-600">Alpha</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={cur.alpha ?? 1}
              onChange={(e) => updatePart({ alpha: Number(e.target.value) })}
              className="flex-1 accent-sky-600"
            />
            <span className="w-10 text-right tabular-nums">{(cur.alpha ?? 1).toFixed(2)}</span>
          </label>
        </div>

        <div className="flex items-center justify-end gap-2 pt-1 border-t border-slate-100">
          <button
            type="button"
            onClick={() =>
              setOverrides(viewSide === 'back' ? PROTAG_BACK_POSE_OVERRIDES : PROTAG_FRONT_POSE_OVERRIDES)
            }
            className="px-3 py-1 rounded-lg text-xs font-bold border border-emerald-200 bg-emerald-50 text-emerald-700 cursor-pointer hover:bg-emerald-100"
          >
            Load Preset
          </button>
          <button
            type="button"
            onClick={() => {
              const next = { ...overrides };
              delete next[selectedPart];
              setOverrides(next);
            }}
            className="px-3 py-1 rounded-lg text-xs font-bold border border-slate-200 bg-slate-50 cursor-pointer hover:bg-slate-100"
          >
            Reset Part
          </button>
          <button
            type="button"
            onClick={() => setOverrides({})}
            className="px-3 py-1 rounded-lg text-xs font-bold border border-slate-200 bg-slate-50 cursor-pointer hover:bg-slate-100"
          >
            Reset Zero
          </button>
        </div>
      </div>
      </div>

      {/* Bottom: 4-Step Image -> Alpha Pipeline Viewer (Original Blender CutPlane -> Sharp Alpha -> Cutout) */}
      <div className="w-full max-w-5xl rounded-2xl border border-slate-200 bg-white p-5 shadow-sm flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Image → Alpha Pipeline（雙步裁切：Blender 紅切面去暗面 ＋ 原圖輪廓保邊）
            </h2>
            <p className="text-xs text-slate-500">
              使用原始 Blender 分區圖（非新版）定位頂端 CutPlane 挖空，其餘部位嚴格跟隨原圖外框線
            </p>
          </div>
          <div className="flex items-center gap-2">
            {(['nearArm', 'farArm'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setPipelineArmTab(tab)}
                className={`px-3 py-1 rounded-lg text-xs font-bold border cursor-pointer ${
                  pipelineArmTab === tab ? 'bg-slate-900 text-white border-slate-900' : 'bg-slate-50 text-slate-700 border-slate-200'
                }`}
              >
                {tab}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setAlphaParams((p) => ({ ...p, enabled: !p.enabled }))}
              className={`px-3 py-1 rounded-lg text-xs font-bold border cursor-pointer ${
                alphaParams.enabled ? 'bg-rose-600 text-white border-rose-600' : 'bg-slate-50 text-slate-700 border-slate-200'
              }`}
            >
              {alphaParams.enabled ? 'Arm Cut: ON' : 'Arm Cut: OFF'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs font-semibold">
          <label className="flex items-center gap-2">
            <span className="w-28 text-slate-600">Alpha Sharpness</span>
            <input
              type="range"
              min={180}
              max={248}
              step={1}
              value={alphaParams.alphaSharpness}
              onChange={(e) => setAlphaParams((p) => ({ ...p, alphaSharpness: Number(e.target.value) }))}
              className="flex-1 accent-slate-800"
            />
            <span className="w-10 text-right tabular-nums">{alphaParams.alphaSharpness}</span>
          </label>
          <label className="flex items-center gap-2">
            <span className="w-28 text-slate-600">CutPlane Expand</span>
            <input
              type="range"
              min={0}
              max={8}
              step={1}
              value={alphaParams.cutExpandPx}
              onChange={(e) => setAlphaParams((p) => ({ ...p, cutExpandPx: Number(e.target.value) }))}
              className="flex-1 accent-rose-600"
            />
            <span className="w-10 text-right tabular-nums">{alphaParams.cutExpandPx}px</span>
          </label>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <StepCanvasPreview
            src={activeSteps?.original ?? null}
            title="1. Original Chibi"
            subtitle="C1 定案原圖（保邊基準）"
          />
          <StepCanvasPreview
            src={activeSteps?.blender ?? null}
            title="2. Original Blender"
            subtitle="原始紅切面圖（定位暗面）"
          />
          <StepCanvasPreview
            src={activeSteps?.alphaMask ?? null}
            title="3. Sharp Alpha Mask"
            subtitle="白=保留 / 紅=挖空 CutPlane"
            darkBg
          />
          <StepCanvasPreview
            src={activeSteps?.cutout ?? null}
            title="4. Final Cutout"
            subtitle="無暗面切口（同步預覽於上方）"
            darkBg
          />
        </div>
      </div>
    </div>
  );
}

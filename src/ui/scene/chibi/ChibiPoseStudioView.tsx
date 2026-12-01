import { useEffect, useRef, useState, type ReactElement } from 'react';
import {
  CHIBI_RIG_CANVAS_H,
  CHIBI_RIG_CANVAS_W,
  GUEST_RIG_ATLAS_URLS,
  LEGACY_BOSS_RIG_ATLAS_URLS,
  PROTAG_BACK_POSE_OVERRIDES,
  PROTAG_FRONT_POSE_OVERRIDES,
  V3_BACK_POSE_OVERRIDES,
} from './chibiRigAssets.ts';
import {
  buildLiveDoubleStepArmAtlas,
  C1_MASTER_BACK_SHEET_URL,
  C1_MASTER_SHEET_URL,
  C1_V3_BACK_SHEET_URL,
  C1_V3_FRONT_SHEET_URL,
  loadExpressionSlicedPart,
  loadTransparentSheetCanvas,
  PROTAG_S2_SHEET_URL,
  PROTAG_V2_BACK_SHEET_URL,
  PROTAG_V2_SHEET_URL,
  PROTAG_V3_P1B_BACK_SHEET_URL,
  PROTAG_V3_P1B_FRONT_SHEET_URL,
  PROTAG_V3_P2_BACK_SHEET_URL,
  PROTAG_V3_P2_FRONT_SHEET_URL,
  UNCLE_V2_SHEET_URL,
  V3_BASE_TOON_BACK_SHEET_URL,
  V3_BASE_TOON_FRONT_SHEET_URL,
  type ArmAlphaPipelineParams,
  type ArmStepCanvases,
  type LivePipelineResult,
  type SheetOverlayData,
} from './chibiAlphaPipeline.ts';
import {
  clampWithDeadzone,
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

const V3_BASE_TOON_FRONT_ATLAS_URL = new URL(
  '../../../../sandbox/chibi_rd/outputs/v3_studio_atlases/v3_base_toon_front.png',
  import.meta.url,
).href;

const V3_BASE_TOON_BACK_ATLAS_URL = new URL(
  '../../../../sandbox/chibi_rd/outputs/v3_studio_atlases/v3_base_toon_back.png',
  import.meta.url,
).href;

const C1_V3_FRONT_ATLAS_URL = new URL(
  '../../../../sandbox/chibi_rd/outputs/v3_studio_atlases/c1_v3_master_front.png',
  import.meta.url,
).href;

const C1_V3_BACK_ATLAS_URL = new URL(
  '../../../../sandbox/chibi_rd/outputs/v3_studio_atlases/c1_v3_master_back.png',
  import.meta.url,
).href;

const PROTAG_V3_P1B_FRONT_ATLAS_URL = new URL(
  '../../../../sandbox/chibi_rd/outputs/v3_studio_atlases/protag_v3_p1b_front.png',
  import.meta.url,
).href;

const PROTAG_V3_P1B_BACK_ATLAS_URL = new URL(
  '../../../../sandbox/chibi_rd/outputs/v3_studio_atlases/protag_v3_p1b_back.png',
  import.meta.url,
).href;

const PROTAG_V3_P2_FRONT_ATLAS_URL = new URL(
  '../../../../sandbox/chibi_rd/outputs/v3_studio_atlases/protag_v3_p2_front.png',
  import.meta.url,
).href;

const PROTAG_V3_P2_BACK_ATLAS_URL = new URL(
  '../../../../sandbox/chibi_rd/outputs/v3_studio_atlases/protag_v3_p2_back.png',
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

type DummyPresetId =
  | 'protag_v3_p1b'
  | 'protag_v3_p2'
  | 'c1_v3_master'
  | 'v3_base_toon'
  | 'protag_v2'
  | 'uncle_v2'
  | 'protag_s2'
  | 'c1_master'
  | 'boss'
  | 'guest';

type OverlayStageMode = 'rig' | 'sheet';
type OverlayBlendMode = 'normal' | 'red_tint' | 'multiply';

const SHEET_STAGE_W = 768;
const SHEET_STAGE_H = 432;

function isV3Preset(preset: DummyPresetId): boolean {
  return (
    preset === 'protag_v3_p1b' ||
    preset === 'protag_v3_p2' ||
    preset === 'c1_v3_master' ||
    preset === 'v3_base_toon'
  );
}

function resolvePresetAtlasUrl(preset: DummyPresetId, isBack: boolean): string {
  switch (preset) {
    case 'protag_v3_p1b':
      return isBack ? PROTAG_V3_P1B_BACK_ATLAS_URL : PROTAG_V3_P1B_FRONT_ATLAS_URL;
    case 'protag_v3_p2':
      return isBack ? PROTAG_V3_P2_BACK_ATLAS_URL : PROTAG_V3_P2_FRONT_ATLAS_URL;
    case 'c1_v3_master':
      return isBack ? C1_V3_BACK_ATLAS_URL : C1_V3_FRONT_ATLAS_URL;
    case 'v3_base_toon':
      return isBack ? V3_BASE_TOON_BACK_ATLAS_URL : V3_BASE_TOON_FRONT_ATLAS_URL;
    case 'protag_v2':
      return isBack ? PROTAG_V2_BACK_ATLAS_URL : PROTAG_V2_FRONT_ATLAS_URL;
    case 'uncle_v2':
      return isBack ? GUEST_RIG_ATLAS_URLS.backAtlasUrl : UNCLE_V2_FRONT_ATLAS_URL;
    case 'protag_s2':
      return isBack ? GUEST_RIG_ATLAS_URLS.backAtlasUrl : PROTAG_S2_FRONT_ATLAS_URL;
    case 'c1_master':
      return isBack ? C1_MASTER_BACK_ATLAS_URL : C1_MASTER_FRONT_ATLAS_URL;
    case 'boss':
      return isBack ? LEGACY_BOSS_RIG_ATLAS_URLS.backAtlasUrl : LEGACY_BOSS_RIG_ATLAS_URLS.frontAtlasUrl;
    case 'guest':
      return isBack ? GUEST_RIG_ATLAS_URLS.backAtlasUrl : GUEST_RIG_ATLAS_URLS.frontAtlasUrl;
  }
}

function resolvePresetSheetUrl(preset: DummyPresetId, isBack: boolean): string | null {
  switch (preset) {
    case 'protag_v3_p1b':
      return isBack ? PROTAG_V3_P1B_BACK_SHEET_URL : PROTAG_V3_P1B_FRONT_SHEET_URL;
    case 'protag_v3_p2':
      return isBack ? PROTAG_V3_P2_BACK_SHEET_URL : PROTAG_V3_P2_FRONT_SHEET_URL;
    case 'c1_v3_master':
      return isBack ? C1_V3_BACK_SHEET_URL : C1_V3_FRONT_SHEET_URL;
    case 'v3_base_toon':
      return isBack ? V3_BASE_TOON_BACK_SHEET_URL : V3_BASE_TOON_FRONT_SHEET_URL;
    case 'protag_v2':
      return isBack ? PROTAG_V2_BACK_SHEET_URL : PROTAG_V2_SHEET_URL;
    case 'c1_master':
      return isBack ? C1_MASTER_BACK_SHEET_URL : C1_MASTER_SHEET_URL;
    case 'uncle_v2':
      return isBack ? null : UNCLE_V2_SHEET_URL;
    case 'protag_s2':
      return isBack ? null : PROTAG_S2_SHEET_URL;
    default:
      return null;
  }
}

function getOrResizeCanvas(
  ref: { current: HTMLCanvasElement | null },
  w: number,
  h: number,
): HTMLCanvasElement {
  let c = ref.current;
  if (!c) {
    c = document.createElement('canvas');
    ref.current = c;
  }
  if (c.width !== w) c.width = w;
  if (c.height !== h) c.height = h;
  return c;
}

function compositeOverlayOnCanvas(
  dstCtx: CanvasRenderingContext2D,
  overlaySrc: HTMLCanvasElement,
  tintScratch: HTMLCanvasElement,
  dstW: number,
  dstH: number,
  opacityPct: number,
  blend: OverlayBlendMode,
): void {
  if (opacityPct <= 0) return;
  const alpha = clampWithDeadzone(opacityPct / 100, 0, 1);
  dstCtx.save();
  dstCtx.globalAlpha = alpha;
  if (blend === 'red_tint') {
    const tCtx = tintScratch.getContext('2d');
    if (tCtx) {
      tCtx.globalCompositeOperation = 'source-over';
      tCtx.clearRect(0, 0, dstW, dstH);
      tCtx.drawImage(overlaySrc, 0, 0, dstW, dstH);
      tCtx.globalCompositeOperation = 'source-in';
      tCtx.fillStyle = '#ef4444';
      tCtx.fillRect(0, 0, dstW, dstH);
      tCtx.globalCompositeOperation = 'source-over';
      dstCtx.globalCompositeOperation = 'source-over';
      dstCtx.drawImage(tintScratch, 0, 0, dstW, dstH);
    }
  } else {
    dstCtx.globalCompositeOperation = blend === 'multiply' ? 'multiply' : 'source-over';
    dstCtx.drawImage(overlaySrc, 0, 0, dstW, dstH);
  }
  dstCtx.restore();
}

function computeSheetOverlapStats(
  charFg: Uint8Array,
  baseFg: Uint8Array,
  w: number,
  h: number,
): { fullPct: number; partsPct: number } {
  let fullInter = 0;
  let fullUnion = 0;
  let partsInter = 0;
  let partsUnion = 0;
  const partsX0 = Math.round(w * (736 / 2240));
  for (let y = 0; y < h; y += 1) {
    const rowOff = y * w;
    for (let x = 0; x < w; x += 1) {
      const idx = rowOff + x;
      const a = charFg[idx] > 0;
      const b = baseFg[idx] > 0;
      if (a || b) {
        fullUnion += 1;
        if (a && b) fullInter += 1;
        if (x >= partsX0) {
          partsUnion += 1;
          if (a && b) partsInter += 1;
        }
      }
    }
  }
  return {
    fullPct: fullUnion > 0 ? (fullInter / fullUnion) * 100 : 100,
    partsPct: partsUnion > 0 ? (partsInter / partsUnion) * 100 : 100,
  };
}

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
        className={`w-full aspect-square rounded-lg flex items-center justify-center overflow-hidden border border-slate-200 ${
          darkBg ? 'bg-slate-200/80' : 'bg-white'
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
  const charOffscreenRef = useRef<HTMLCanvasElement | null>(null);
  const baseOffscreenRef = useRef<HTMLCanvasElement | null>(null);
  const tintScratchRef = useRef<HTMLCanvasElement | null>(null);
  const [preset, setPreset] = useState<DummyPresetId>('protag_v3_p1b');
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
  const [backOverrides, setBackOverrides] = useState<ChibiPoseOverrides>(V3_BACK_POSE_OVERRIDES);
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
  const [v3BasePipelineRes, setV3BasePipelineRes] = useState<LivePipelineResult | null>(null);
  const v3BasePipelineRef = useRef<LivePipelineResult | null>(null);
  v3BasePipelineRef.current = v3BasePipelineRes;

  // Explicit 素體 (Cel-Shading Base) Overlay state for checking 重合度
  const [overlayOpacity, setOverlayOpacity] = useState<number>(45);
  const [overlayBlend, setOverlayBlend] = useState<OverlayBlendMode>('red_tint');
  const [overlayMode, setOverlayMode] = useState<OverlayStageMode>('rig');
  const [stageZoom, setStageZoom] = useState<1 | 1.5 | 2>(1);
  const [syncOverlayOverrides, setSyncOverlayOverrides] = useState<boolean>(true);
  const [sheetOverlay, setSheetOverlay] = useState<{
    charSheet: SheetOverlayData | null;
    baseSheet: SheetOverlayData | null;
    iou: { fullPct: number; partsPct: number } | null;
  }>({ charSheet: null, baseSheet: null, iou: null });
  const sheetOverlayRef = useRef(sheetOverlay);
  sheetOverlayRef.current = sheetOverlay;

  const handleSelectPreset = (nextPreset: DummyPresetId) => {
    setPreset(nextPreset);
    setBackOverrides(isV3Preset(nextPreset) ? V3_BACK_POSE_OVERRIDES : PROTAG_BACK_POSE_OVERRIDES);
    if (!resolvePresetSheetUrl(nextPreset, viewSide === 'back') && overlayMode === 'sheet') {
      setOverlayMode('rig');
    }
  };

  // Prewarm atlases & expression sprites
  useEffect(() => {
    prewarmChibiAtlas(PROTAG_V3_P1B_FRONT_ATLAS_URL, false);
    prewarmChibiAtlas(PROTAG_V3_P1B_BACK_ATLAS_URL, true);
    prewarmChibiAtlas(PROTAG_V3_P2_FRONT_ATLAS_URL, false);
    prewarmChibiAtlas(PROTAG_V3_P2_BACK_ATLAS_URL, true);
    prewarmChibiAtlas(C1_V3_FRONT_ATLAS_URL, false);
    prewarmChibiAtlas(C1_V3_BACK_ATLAS_URL, true);
    prewarmChibiAtlas(V3_BASE_TOON_FRONT_ATLAS_URL, false);
    prewarmChibiAtlas(V3_BASE_TOON_BACK_ATLAS_URL, true);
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
    const baseSheetUrl = isBack ? V3_BASE_TOON_BACK_SHEET_URL : V3_BASE_TOON_FRONT_SHEET_URL;
    const baseAtlasUrl = isBack ? V3_BASE_TOON_BACK_ATLAS_URL : V3_BASE_TOON_FRONT_ATLAS_URL;
    let cancelled = false;

    void buildLiveDoubleStepArmAtlas(baseSheetUrl, baseAtlasUrl, alphaParams, viewSide, true).then((res) => {
      if (!cancelled && res) setV3BasePipelineRes(res);
    });

    const sheetUrl = resolvePresetSheetUrl(preset, isBack);
    if (!sheetUrl) {
      setPipelineRes(null);
      return () => {
        cancelled = true;
      };
    }
    const atlasUrl = resolvePresetAtlasUrl(preset, isBack);
    void buildLiveDoubleStepArmAtlas(sheetUrl, atlasUrl, alphaParams, viewSide, isV3Preset(preset)).then(
      (res) => {
        if (!cancelled && res) setPipelineRes(res);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [preset, alphaParams, viewSide]);

  // Load transparent 16:9 sheet + Clean V3 素體 for 1:1 Sheet Overlay & IoU readout
  useEffect(() => {
    const isBack = viewSide === 'back';
    const charSheetUrl = resolvePresetSheetUrl(preset, isBack);
    const baseSheetUrl = isBack ? V3_BASE_TOON_BACK_SHEET_URL : V3_BASE_TOON_FRONT_SHEET_URL;
    if (!charSheetUrl) {
      setSheetOverlay({ charSheet: null, baseSheet: null, iou: null });
      return;
    }
    let cancelled = false;
    void Promise.all([
      loadTransparentSheetCanvas(charSheetUrl, 240),
      loadTransparentSheetCanvas(baseSheetUrl, 240),
    ]).then(([charSheet, baseSheet]) => {
      if (cancelled) return;
      const iou = computeSheetOverlapStats(charSheet.fgMask, baseSheet.fgMask, baseSheet.w, baseSheet.h);
      setSheetOverlay({ charSheet, baseSheet, iou });
    });
    return () => {
      cancelled = true;
    };
  }, [preset, viewSide]);

  // Animation / redraw loop
  useEffect(() => {
    let raf = 0;
    let lastMs = performance.now();
    let phaseAcc = stridePhase;

    const render = (now: number) => {
      const dt = clampWithDeadzone((now - lastMs) * 0.001, 0.001, 0.05);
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
        if (overlayMode === 'sheet') {
          ctx.clearRect(0, 0, SHEET_STAGE_W, SHEET_STAGE_H);
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, SHEET_STAGE_W, SHEET_STAGE_H);
          const { charSheet, baseSheet } = sheetOverlayRef.current;
          if (charSheet) {
            ctx.drawImage(charSheet.canvas, 0, 0, SHEET_STAGE_W, SHEET_STAGE_H);
          }
          if (baseSheet && overlayOpacity > 0) {
            const tintScratch = getOrResizeCanvas(tintScratchRef, SHEET_STAGE_W, SHEET_STAGE_H);
            compositeOverlayOnCanvas(
              ctx,
              baseSheet.canvas,
              tintScratch,
              SHEET_STAGE_W,
              SHEET_STAGE_H,
              overlayOpacity,
              overlayBlend,
            );
          }
        } else {
          const url = resolvePresetAtlasUrl(preset, isBack);
          const hasSheet = resolvePresetSheetUrl(preset, isBack) !== null;
          const useLivePipeline = hasSheet && livePipelineRef.current !== null;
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
            const charCanvas = getOrResizeCanvas(charOffscreenRef, CHIBI_RIG_CANVAS_W, CHIBI_RIG_CANVAS_H);
            const charCtx = charCanvas.getContext('2d');
            if (charCtx) {
              renderSolvedSkeletonToCanvas(
                charCtx,
                atlas,
                skel,
                viewSide,
                facing,
                showGizmos,
                '#38bdf8',
                overrides,
              );
              ctx.clearRect(0, 0, CHIBI_RIG_CANVAS_W, CHIBI_RIG_CANVAS_H);
              ctx.fillStyle = '#ffffff';
              ctx.fillRect(0, 0, CHIBI_RIG_CANVAS_W, CHIBI_RIG_CANVAS_H);
              ctx.drawImage(charCanvas, 0, 0);
            }
            if (overlayOpacity > 0) {
              const v3BaseUrl = isBack ? V3_BASE_TOON_BACK_ATLAS_URL : V3_BASE_TOON_FRONT_ATLAS_URL;
              const baseAtlas = v3BasePipelineRef.current?.atlas ?? getCachedPreparedChibiAtlas(v3BaseUrl, isBack);
              if (baseAtlas) {
                const baseCanvas = getOrResizeCanvas(baseOffscreenRef, CHIBI_RIG_CANVAS_W, CHIBI_RIG_CANVAS_H);
                const baseCtx = baseCanvas.getContext('2d');
                const tintScratch = getOrResizeCanvas(tintScratchRef, CHIBI_RIG_CANVAS_W, CHIBI_RIG_CANVAS_H);
                if (baseCtx) {
                  const baseSkel = solveChibiSkeleton({
                    clip,
                    gait: 'natural',
                    timeSec: autoPlay ? now * 0.001 : 0,
                    stridePhase: phaseAcc,
                    speedRatio: clip === 'walk' ? 1 : 0,
                    accelLean: 0,
                    actorSeed: 1,
                    canvasW: CHIBI_RIG_CANVAS_W,
                    canvasH: CHIBI_RIG_CANVAS_H,
                    torsoAspect: baseAtlas.torsoAspect,
                    isBackView: isBack,
                  });
                  renderSolvedSkeletonToCanvas(
                    baseCtx,
                    baseAtlas,
                    baseSkel,
                    viewSide,
                    facing,
                    false,
                    '#ef4444',
                    syncOverlayOverrides ? overrides : {},
                  );
                  compositeOverlayOnCanvas(
                    ctx,
                    baseCanvas,
                    tintScratch,
                    CHIBI_RIG_CANVAS_W,
                    CHIBI_RIG_CANVAS_H,
                    overlayOpacity,
                    overlayBlend,
                  );
                }
              }
            }
          }
        }
      }
      raf = requestAnimationFrame(render);
    };

    raf = requestAnimationFrame(render);
    return () => cancelAnimationFrame(raf);
  }, [
    preset,
    viewSide,
    facing,
    clip,
    stridePhase,
    autoPlay,
    showGizmos,
    overrides,
    overlayMode,
    overlayOpacity,
    overlayBlend,
    syncOverlayOverrides,
  ]);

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

  const hasSheetForPreset = resolvePresetSheetUrl(preset, viewSide === 'back') !== null;
  const stageW = overlayMode === 'sheet' ? SHEET_STAGE_W : CHIBI_RIG_CANVAS_W;
  const stageH = overlayMode === 'sheet' ? SHEET_STAGE_H : CHIBI_RIG_CANVAS_H;

  return (
    <div className="min-h-screen w-full bg-white text-slate-800 flex flex-col items-center justify-start gap-6 p-4 md:p-8">
      <div className="w-full max-w-6xl flex flex-col md:flex-row items-center md:items-start justify-center gap-6">
      {/* Left: Pure White Minimal Chibi Stage (Zero Overlap) */}
      <div className="flex flex-col items-center gap-3 max-w-full">
        <div className="max-w-full overflow-auto rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
          <canvas
            ref={canvasRef}
            width={stageW}
            height={stageH}
            className="block bg-white"
            style={{ width: Math.round(stageW * stageZoom), height: Math.round(stageH * stageZoom) }}
          />
        </div>
        <div className="flex items-center gap-2 text-xs">
          <span className="font-semibold text-slate-500">Zoom:</span>
          {([1, 1.5, 2] as const).map((z) => (
            <button
              key={z}
              type="button"
              onClick={() => setStageZoom(z)}
              className={`px-2 py-0.5 rounded-md font-bold border cursor-pointer ${
                stageZoom === z ? 'bg-slate-800 text-white border-slate-800' : 'bg-slate-50 text-slate-700 border-slate-200'
              }`}
            >
              {z}×
            </button>
          ))}
          <a
            href="/?tab=rooms"
            className="ml-2 text-xs font-semibold text-slate-500 hover:text-slate-800 underline"
          >
            ← Back to Rooms
          </a>
        </div>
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
              className="px-3 py-1 rounded-lg text-xs font-bold bg-[#2F7487] text-white cursor-pointer hover:brightness-105"
            >
              Copy JSON
            </button>
          </div>
        </div>

        {/* Model / View / Facing / Gizmos */}
        <div className="flex flex-wrap gap-1.5">
          {([
            ['protag_v3_p1b', 'Protag V3 (P1-B)'],
            ['protag_v3_p2', 'Protag V3 (P2)'],
            ['c1_v3_master', 'C1 V3 白體'],
            ['v3_base_toon', 'V3 素體'],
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
              onClick={() => handleSelectPreset(id)}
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

        {/* Explicit 素體 (Cel-Shading Base) Overlay Comparison */}
        <div className="rounded-xl border border-rose-200 bg-rose-50/50 p-3 flex flex-col gap-2.5">
          <div className="flex flex-wrap items-center justify-between gap-1">
            <span className="text-xs font-bold text-rose-900">素體 Overlay 重合度對比</span>
            <div className="flex items-center gap-2">
              {sheetOverlay.iou && isV3Preset(preset) && (
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-white border border-rose-200 text-rose-700 tabular-nums">
                  全圖 IoU {sheetOverlay.iou.fullPct.toFixed(1)}% · 6部件 {sheetOverlay.iou.partsPct.toFixed(1)}%
                </span>
              )}
              <span className="text-xs font-bold text-rose-700 tabular-nums w-9 text-right">{overlayOpacity}%</span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <input
              aria-label="素體 Overlay 不透明度"
              type="range"
              min={0}
              max={100}
              step={1}
              value={overlayOpacity}
              onChange={(e) => setOverlayOpacity(Number(e.target.value))}
              className="flex-1 accent-rose-600"
            />
            {([0, 50, 100] as const).map((pct) => (
              <button
                key={pct}
                type="button"
                onClick={() => setOverlayOpacity(pct)}
                className={`px-2 py-0.5 rounded text-[11px] font-bold border cursor-pointer ${
                  overlayOpacity === pct
                    ? 'bg-rose-600 text-white border-rose-600'
                    : 'bg-white text-slate-700 border-slate-200'
                }`}
              >
                {pct}%
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            {([
              ['rig', 'Rig 骨架組裝'],
              ['sheet', 'Sheet 6合1 原圖直疊'],
            ] as const).map(([m, label]) => {
              const disabled = m === 'sheet' && !hasSheetForPreset;
              return (
                <button
                  key={m}
                  type="button"
                  disabled={disabled}
                  onClick={() => setOverlayMode(m)}
                  className={`px-2 py-1 rounded-md font-bold border ${
                    disabled
                      ? 'bg-slate-100 text-slate-400 border-slate-200 opacity-50 saturate-50'
                      : overlayMode === m
                        ? 'bg-[#2F7487] text-white border-[#2F7487] cursor-pointer'
                        : 'bg-white text-slate-700 border-slate-200 cursor-pointer'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="flex items-center gap-1">
              {([
                ['red_tint', '紅透描圖紙'],
                ['normal', '原色直疊'],
                ['multiply', 'Multiply 疊底'],
              ] as const).map(([b, label]) => (
                <button
                  key={b}
                  type="button"
                  onClick={() => setOverlayBlend(b)}
                  className={`px-2 py-0.5 rounded-md font-bold border cursor-pointer ${
                    overlayBlend === b
                      ? 'bg-rose-600 text-white border-rose-600'
                      : 'bg-white text-slate-700 border-slate-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            {overlayMode === 'rig' && (
              <label className="flex items-center gap-1 font-semibold text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={syncOverlayOverrides}
                  onChange={(e) => setSyncOverlayOverrides(e.target.checked)}
                  className="accent-rose-600"
                />
                素體跟隨微調
              </label>
            )}
          </div>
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
              setOverrides(
                viewSide === 'back'
                  ? isV3Preset(preset)
                    ? V3_BACK_POSE_OVERRIDES
                    : PROTAG_BACK_POSE_OVERRIDES
                  : PROTAG_FRONT_POSE_OVERRIDES,
              )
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
                  pipelineArmTab === tab ? 'bg-[#2F7487] text-white border-[#2F7487]' : 'bg-slate-50 text-slate-700 border-slate-200'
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

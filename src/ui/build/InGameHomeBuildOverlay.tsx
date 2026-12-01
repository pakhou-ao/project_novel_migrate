import {
  useCallback,
  useMemo,
  useRef,
  useState,
  type ReactElement,
} from 'react';
import { ChevronLeftIcon } from '../primitives/VectorIcons.tsx';
import {
  BUILD_CATALOG,
  canPlacePropAt,
  cellKey,
  commitCarvedRoomRect,
  demolishWholeRoom,
  FLOOR_SWATCHES,
  GRID_MAX,
  GRID_MIN,
  OPENING_CATALOG,
  resolveCenteredOpeningSpan,
  resolveOpeningMeta,
  resolveOpeningPresetItem,
  resolveSpriteMeta,
  WALL_SWATCHES,
  wallId,
  type BuildShadingSettings,
  type BuildToolKind,
  type DetectedRoomRegion,
  type FloorMatId,
  type MaterialPatternKind,
  type OpeningPresetId,
  type PlacedBuildProp,
  type SimsBuildState,
  type WallCutawayMode,
  type WallMatId,
  type WallSegmentSpec,
} from './buildModeTypes.ts';
import {
  CancelCloseIcon,
  ChairPropIcon,
  ConfirmCheckIcon,
  EditPencilIcon,
  HomePresetGridIcon,
  MoveDragIcon,
  OpeningDoorWindowIcon,
  PaintRollerIcon,
  RedoStepIcon,
  ResetArcIcon,
  RoomRectIcon,
  RotateCwIcon,
  SelectCursorIcon,
  SwapOpeningIcon,
  TrashRemoveIcon,
  UndoStepIcon,
  WallAutoIcon,
  WallDownIcon,
  WallPartitionIcon,
  WallUpIcon,
} from './buildModeIcons.tsx';
import {
  createHomeLoftPresetState,
  HOME_LOFT_PRESETS,
  type HomeLoftPresetId,
} from './homeLoftPresets.ts';
import type {
  BuildCameraState,
  BuildOverlayCursor,
  WallDragSegment,
} from './WebglSimsBuildCanvas.tsx';

export type MobileBuildTab = 'select' | 'room' | 'opening' | 'material' | 'furniture';

const MAIN_TABS: ReadonlyArray<{ id: MobileBuildTab; labelZh: string }> = [
  { id: 'select', labelZh: '選取' },
  { id: 'room', labelZh: '房間' },
  { id: 'opening', labelZh: '門窗' },
  { id: 'material', labelZh: '材質' },
  { id: 'furniture', labelZh: '家具' },
];

const SHORT_PROP_META: Readonly<
  Record<string, { shortLabel: string; costLabel: string; descZh: string }>
> = {
  f095_chesterfield_tufted_sofa_3seat: {
    shortLabel: '拉釦沙發',
    costLabel: '¥0 · 6×2m',
    descZh: '柔軟亞麻三座長沙發，提供居家小憩與就寢互動',
  },
  f003_hinoki_cold_plunge_barrel: {
    shortLabel: '檜木浴桶',
    costLabel: '¥0 · 4×4m',
    descZh: '雙人冷泉檜木泡湯桶，可舒緩身心、恢復清潔',
  },
  f054_hinoki_cypress_steam_bench: {
    shortLabel: '蒸氣長凳',
    costLabel: '¥0 · 4×2m',
    descZh: '雙層檜木蒸氣長凳，搭配湯屋打造沉靜休憩角',
  },
  f107_cashmere_throw_lounge_daybed: {
    shortLabel: '貴妃寢榻',
    costLabel: '¥0 · 4×2m',
    descZh: '羊絨披毯單人寢榻，支援夜間安心就寢恢復體力',
  },
  f243_cantilevered_arc_floor_lamp: {
    shortLabel: '弧形立燈',
    costLabel: '¥0 · 2×2m',
    descZh: '夜間自動亮起暖黃光暈，為室內柔和補光照明',
  },
};

const QUICK_ROOM_NAMES: ReadonlyArray<string> = ['起居廳', '主臥室', '湯浴間', '書房', '玄關'];

const CUTAWAY_OPTIONS: ReadonlyArray<{ id: WallCutawayMode; labelZh: string }> = [
  { id: 'down', labelZh: '全降' },
  { id: 'auto', labelZh: '自動' },
  { id: 'up', labelZh: '全升' },
];

function cloneBuildState(st: SimsBuildState): SimsBuildState {
  const walls: Record<string, WallSegmentSpec> = {};
  for (const [k, v] of Object.entries(st.walls)) walls[k] = { ...v };
  return {
    floorCells: new Set(st.floorCells),
    cellRoomIds: st.cellRoomIds ? { ...st.cellRoomIds } : undefined,
    roomNamesBySeed: st.roomNamesBySeed ? { ...st.roomNamesBySeed } : undefined,
    walls,
    roomStylesBySeed: { ...st.roomStylesBySeed },
    props: st.props.map((p) => ({ ...p })),
  };
}

function clampRectMin2x2(box: readonly [number, number, number, number]): [number, number, number, number] {
  let [x0, z0, x1, z1] = box;
  if (x1 - x0 < 2) {
    if (x0 + 2 <= GRID_MAX) x1 = x0 + 2;
    else x0 = x1 - 2;
  }
  if (z1 - z0 < 2) {
    if (z0 + 2 <= GRID_MAX) z1 = z0 + 2;
    else z0 = z1 - 2;
  }
  return [x0, z0, x1, z1];
}

function SwatchTextureSquareSvg({
  hex,
  accentHex,
  patternKind,
}: {
  hex: string;
  accentHex?: string;
  patternKind: MaterialPatternKind;
}): ReactElement {
  return (
    <svg viewBox="0 0 40 40" className="w-full h-full block rounded-[9px]" aria-hidden="true">
      <rect x="0" y="0" width="40" height="40" fill={hex} />
      {patternKind === 'wood' && (
        <g stroke="rgba(43,58,66,0.16)" strokeWidth="1.2">
          <line x1="0" y1="8" x2="40" y2="8" />
          <line x1="0" y1="16" x2="40" y2="16" />
          <line x1="0" y1="24" x2="40" y2="24" />
          <line x1="0" y1="32" x2="40" y2="32" />
          <line x1="14" y1="0" x2="14" y2="8" />
          <line x1="27" y1="8" x2="27" y2="16" />
          <line x1="10" y1="16" x2="10" y2="24" />
          <line x1="24" y1="24" x2="24" y2="32" />
        </g>
      )}
      {patternKind === 'slate' && (
        <g stroke="rgba(255,255,255,0.28)" strokeWidth="1.1" fill="none">
          <line x1="0" y1="20" x2="40" y2="20" />
          <line x1="20" y1="0" x2="20" y2="20" />
          <line x1="10" y1="20" x2="10" y2="40" />
          <line x1="30" y1="20" x2="30" y2="40" />
        </g>
      )}
      {patternKind === 'stone' && (
        <g stroke="rgba(255,255,255,0.24)" strokeWidth="1" fill="none">
          <rect x="3" y="4" width="16" height="14" rx="1.5" />
          <rect x="21" y="4" width="16" height="14" rx="1.5" />
          <rect x="3" y="21" width="21" height="15" rx="1.5" />
          <rect x="26" y="21" width="11" height="15" rx="1.5" />
        </g>
      )}
      {patternKind === 'terrazzo' && (
        <g>
          <circle cx="9" cy="11" r="2.1" fill="#B9A690" fillOpacity="0.65" />
          <circle cx="26" cy="9" r="1.6" fill="#7D98A1" fillOpacity="0.55" />
          <circle cx="19" cy="21" r="2.4" fill="#C79E7B" fillOpacity="0.55" />
          <circle cx="31" cy="26" r="2.0" fill="#8C978B" fillOpacity="0.6" />
          <circle cx="11" cy="30" r="1.7" fill="#9E9489" fillOpacity="0.6" />
        </g>
      )}
      {patternKind === 'tatami' && (
        <g stroke="rgba(54,70,58,0.18)" strokeWidth="1">
          <line x1="0" y1="6" x2="40" y2="6" />
          <line x1="0" y1="12" x2="40" y2="12" />
          <line x1="0" y1="18" x2="40" y2="18" />
          <line x1="0" y1="24" x2="40" y2="24" />
          <line x1="0" y1="30" x2="40" y2="30" />
          <rect x="0" y="34" width="40" height="6" fill="rgba(54,70,58,0.24)" stroke="none" />
        </g>
      )}
      {patternKind === 'wainscot' && (
        <g>
          <rect x="0" y="21" width="40" height="19" fill={accentHex ?? '#CFAF86'} />
          <line x1="0" y1="21" x2="40" y2="21" stroke="rgba(90,68,42,0.35)" strokeWidth="1.4" />
          <g stroke="rgba(90,68,42,0.22)" strokeWidth="1.1">
            <line x1="8" y1="22" x2="8" y2="40" />
            <line x1="16" y1="22" x2="16" y2="40" />
            <line x1="24" y1="22" x2="24" y2="40" />
            <line x1="32" y1="22" x2="32" y2="40" />
          </g>
        </g>
      )}
      {patternKind === 'plaster' && (
        <path
          d="M6 10h8M22 15h10M9 26h12M25 32h7"
          stroke="rgba(255,255,255,0.35)"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      )}
    </svg>
  );
}

function OpeningPresetThumbSvg({ presetId }: { presetId: OpeningPresetId }): ReactElement {
  const isDoor = presetId === 'door_1m' || presetId === 'door_2m';
  const isTwoWide = presetId === 'door_2m' || presetId === 'win_2m' || presetId === 'win_tall_2m';
  const x0 = isTwoWide ? 7 : 14;
  const w = isTwoWide ? 30 : 16;

  if (isDoor) {
    return (
      <svg viewBox="0 0 44 44" className="w-full h-full rounded-[9px]" aria-hidden="true">
        <rect width="44" height="44" rx="7" fill="#F6F3ED" />
        <rect x="2" y="34" width="40" height="8" rx="2" fill="#E3D2BA" />
        <rect x={x0} y="8" width={w} height="28" rx="1.6" fill="#B5916B" stroke="#7A5D41" strokeWidth="1.3" />
        <rect x={x0 + 2} y="10" width={w - 4} height="25.5" rx="1" fill="#FBF8F3" />
        {isTwoWide && <line x1="22" y1="10" x2="22" y2="35.5" stroke="#B5916B" strokeWidth="1.2" />}
        <circle cx={x0 + w - 4.2} cy="23.5" r="1.2" fill="#8C6D4F" />
        {isTwoWide && <circle cx={x0 + 4.2} cy="23.5" r="1.2" fill="#8C6D4F" />}
      </svg>
    );
  }

  const yTop = presetId === 'win_tall_2m' ? 7 : presetId === 'win_high_1m' ? 8 : 10;
  const h = presetId === 'win_tall_2m' ? 28 : presetId === 'win_high_1m' ? 12 : 20;

  return (
    <svg viewBox="0 0 44 44" className="w-full h-full rounded-[9px]" aria-hidden="true">
      <rect width="44" height="44" rx="7" fill="#F5F3EE" />
      <rect x="2" y="35" width="40" height="7" rx="2" fill="#E6DAC8" />
      <rect x={x0} y={yTop} width={w} height={h} rx="1.6" fill="#A98561" stroke="#7A5D41" strokeWidth="1.25" />
      <rect x={x0 + 2} y={yTop + 2} width={w - 4} height={h - 4} rx="1" fill="#D5E9F0" />
      <path
        d={`M${x0 + 3} ${yTop + h - 3} L${x0 + w - 4} ${yTop + 3}`}
        stroke="rgba(255,255,255,0.72)"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      {isTwoWide && <line x1="22" y1={yTop + 1.5} x2="22" y2={yTop + h - 1.5} stroke="#A98561" strokeWidth="1.35" />}
    </svg>
  );
}

export function WallPreviewTogglePill({
  settings,
  onChangeSettings,
  compact = false,
}: {
  settings: Pick<BuildShadingSettings, 'wallCutaway' | 'interiorCutaway'>;
  onChangeSettings: (patch: Partial<BuildShadingSettings>) => void;
  compact?: boolean;
}): ReactElement {
  const currentCutawayOption = CUTAWAY_OPTIONS.find((c) => c.id === settings.wallCutaway) ?? CUTAWAY_OPTIONS[1];
  const effectiveInteriorCutaway = settings.wallCutaway === 'auto' && settings.interiorCutaway;

  const handleCycleWallCutaway = () => {
    const idx = CUTAWAY_OPTIONS.findIndex((c) => c.id === settings.wallCutaway);
    const nextOpt = CUTAWAY_OPTIONS[(idx >= 0 ? idx + 1 : 0) % CUTAWAY_OPTIONS.length];
    onChangeSettings({ wallCutaway: nextOpt.id });
  };

  const handleToggleInteriorCutaway = () => {
    if (effectiveInteriorCutaway) {
      onChangeSettings({ interiorCutaway: false });
    } else {
      onChangeSettings({ wallCutaway: 'auto', interiorCutaway: true });
    }
  };

  const btnSize = compact ? 'w-6 h-6' : 'w-7 h-7';
  const pillH = compact ? 'h-7 px-0.5' : 'h-9 px-1';

  return (
    <div
      data-build-wall-preview-pill="true"
      onPointerDown={(e) => e.stopPropagation()}
      className={`${pillH} rounded-full border flex items-center gap-0.5 pointer-events-auto`}
      style={{
        backgroundColor: 'var(--nagi-glass-strong-bg)',
        backdropFilter: 'blur(var(--nagi-glass-blur))',
        WebkitBackdropFilter: 'blur(var(--nagi-glass-blur))',
        borderColor: 'var(--nagi-glass-border)',
        boxShadow: 'var(--nagi-glass-shadow)',
      }}
    >
      <button
        type="button"
        data-build-wall-cycle="true"
        data-wall-mode={settings.wallCutaway}
        aria-label={`牆體視角：${currentCutawayOption.labelZh}`}
        onClick={handleCycleWallCutaway}
        className={`${btnSize} rounded-full flex flex-col items-center justify-center gap-[1.5px] cursor-pointer transition active:scale-95 hover:bg-slate-900/6`}
        style={{ color: 'var(--nagi-ink)' }}
      >
        {settings.wallCutaway === 'down' ? (
          <WallDownIcon size={compact ? 12 : 13} />
        ) : settings.wallCutaway === 'up' ? (
          <WallUpIcon size={compact ? 12 : 13} />
        ) : (
          <WallAutoIcon size={compact ? 12 : 13} />
        )}
        <span className="flex items-center gap-[2px]" aria-hidden="true">
          {CUTAWAY_OPTIONS.map((opt, idx) => {
            const activeIdx = CUTAWAY_OPTIONS.findIndex((c) => c.id === settings.wallCutaway);
            const lit = idx <= (activeIdx >= 0 ? activeIdx : 1);
            return (
              <span
                key={opt.id}
                className="w-[3px] h-[3px] rounded-full transition-colors"
                style={{
                  backgroundColor: lit ? 'var(--nagi-positive)' : 'rgba(15,23,42,0.18)',
                }}
              />
            );
          })}
        </span>
      </button>
      <span className="w-[1px] h-3.5 bg-slate-900/10 shrink-0" />
      <button
        type="button"
        data-build-interior-cutaway="true"
        data-interior-active={effectiveInteriorCutaway ? 'true' : 'false'}
        aria-label={`隔間剖面：${effectiveInteriorCutaway ? '開' : '關'}`}
        onClick={handleToggleInteriorCutaway}
        className={`${btnSize} rounded-full flex items-center justify-center cursor-pointer transition active:scale-95 ${
          effectiveInteriorCutaway ? '' : 'hover:bg-slate-900/6'
        }`}
        style={{
          backgroundColor: effectiveInteriorCutaway ? 'var(--nagi-positive)' : 'transparent',
          color: effectiveInteriorCutaway ? '#FFFFFF' : 'var(--nagi-ink-secondary)',
        }}
      >
        <WallPartitionIcon size={compact ? 12.5 : 14} />
      </button>
    </div>
  );
}

export interface HomeBuildController {
  activeTab: MobileBuildTab;
  setActiveTab: (tab: MobileBuildTab) => void;
  activeTool: BuildToolKind;
  openingKind: 'door' | 'window';
  setOpeningKind: (kind: 'door' | 'window') => void;
  selectedOpeningPresetId: OpeningPresetId;
  setSelectedOpeningPresetId: (id: OpeningPresetId) => void;
  materialTarget: 'wall' | 'floor';
  setMaterialTarget: (t: 'wall' | 'floor') => void;
  paintWallMat: WallMatId;
  setPaintWallMat: (m: WallMatId) => void;
  paintFloorMat: FloorMatId;
  setPaintFloorMat: (m: FloorMatId) => void;
  selectedCatalogId: string;
  selectedYawDeg: 0 | 90 | 180 | 270;
  selectedPropId: string | null;
  selectedProp: PlacedBuildProp | null;
  isSelectedPropValid: boolean;
  selectedOpeningId: string | null;
  selectedOpeningMeta: {
    openingId: string;
    kind: 'door' | 'window';
    presetId: OpeningPresetId;
    span: 1 | 2;
    canToggleSpan: boolean;
    wx: number;
    wy: number;
    wz: number;
  } | null;
  selectedRoomId: string | null;
  selectedRoom: DetectedRoomRegion | null;
  pendingRoomBox: readonly [number, number, number, number] | null;
  rooms: ReadonlyArray<DetectedRoomRegion>;
  isMovingSelected: boolean;
  hoverCursor: BuildOverlayCursor | null;
  roomDragBox: readonly [number, number, number, number] | null;
  wallDragLines: ReadonlyArray<WallDragSegment>;
  canUndo: boolean;
  canRedo: boolean;
  handleUndo: () => void;
  handleRedo: () => void;
  resetHistory: () => void;
  applyPreset: (presetId: HomeLoftPresetId) => void;
  handleSelectCatalogItem: (catalogId: string) => void;
  handleRotateAction: () => void;
  handleToggleMoveMode: () => void;
  handleConfirmProp: () => void;
  handleDeleteSelectedProp: () => void;
  handleCancelProp: () => void;
  handleToggleOpeningKind: () => void;
  handleToggleOpeningSpan: () => void;
  handleDeleteSelectedOpening: () => void;
  handleConfirmOpening: () => void;
  handleConfirmRoomBox: () => void;
  handleCancelRoomBox: () => void;
  handleSelectRoom: (roomId: string) => void;
  handleRenameRoom: (seedKey: string, nextName: string) => void;
  handleDemolishSelectedRoom: () => void;
  handleApplyMaterialToRoom: (roomSeedKey?: string) => void;
  handleConfirmRoom: () => void;
  prepareCleanStateForExit: () => SimsBuildState;
  handlePointerDown: (cursor: BuildOverlayCursor, button: number, shiftKey: boolean) => boolean | void;
  handlePointerMove: (cursor: BuildOverlayCursor | null) => void;
  handlePointerUp: () => void;
}

export function useHomeBuildController({
  buildState,
  rooms,
  cellToRoom,
  onUpdateBuildState,
  onChangePresetId,
}: {
  buildState: SimsBuildState;
  rooms: ReadonlyArray<DetectedRoomRegion>;
  cellToRoom: Map<string, DetectedRoomRegion>;
  onUpdateBuildState: (updater: (prev: SimsBuildState) => SimsBuildState) => void;
  onChangePresetId?: (id: string) => void;
}): HomeBuildController {
  const [activeTab, setActiveTabState] = useState<MobileBuildTab>('select');
  const [activeTool, setActiveToolState] = useState<BuildToolKind>('select');
  const [selectedOpeningPresetId, setSelectedOpeningPresetId] = useState<OpeningPresetId>('door_1m');
  const openingKind = resolveOpeningPresetItem(selectedOpeningPresetId).kind;
  const setOpeningKind = useCallback((kind: 'door' | 'window') => {
    setSelectedOpeningPresetId(kind === 'door' ? 'door_2m' : 'win_2m');
  }, []);
  const [materialTarget, setMaterialTarget] = useState<'wall' | 'floor'>('wall');
  const [paintWallMat, setPaintWallMat] = useState<WallMatId>('oat_plaster');
  const [paintFloorMat, setPaintFloorMat] = useState<FloorMatId>('natural_oak');
  const [selectedCatalogId, setSelectedCatalogId] = useState<string>(BUILD_CATALOG[0]?.catalogId ?? '');
  const [selectedYawDeg, setSelectedYawDeg] = useState<0 | 90 | 180 | 270>(0);

  const [selectedPropId, setSelectedPropId] = useState<string | null>(null);
  const [selectedOpeningId, setSelectedOpeningId] = useState<string | null>(null);
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);
  const [pendingRoomBox, setPendingRoomBox] = useState<readonly [number, number, number, number] | null>(null);

  const [isMovingSelected, setIsMovingSelected] = useState<boolean>(false);
  const [hoverCursor, setHoverCursor] = useState<BuildOverlayCursor | null>(null);
  const [roomDragBox, setRoomDragBox] = useState<readonly [number, number, number, number] | null>(null);

  const [undoStack, setUndoStack] = useState<SimsBuildState[]>([]);
  const [redoStack, setRedoStack] = useState<SimsBuildState[]>([]);
  const propSeqRef = useRef<number>(30);
  const pendingSnapshotRef = useRef<{
    instanceId: string;
    isNew: boolean;
    wx: number;
    wz: number;
    yawDeg: 0 | 90 | 180 | 270;
  } | null>(null);

  const dragStartRef = useRef<{
    kind: 'room' | 'move_prop' | null;
    gx: number;
    gz: number;
    propId?: string;
    preDragState?: SimsBuildState;
  }>({ kind: null, gx: 0, gz: 0 });

  const buildStateRef = useRef(buildState);
  buildStateRef.current = buildState;

  const selectedProp = useMemo(
    () => buildState.props.find((p) => p.instanceId === selectedPropId) ?? null,
    [buildState.props, selectedPropId]
  );

  const isSelectedPropValid = useMemo(() => {
    if (!selectedProp) return true;
    return canPlacePropAt(
      buildState,
      selectedProp.catalogId,
      selectedProp.yawDeg,
      selectedProp.wx,
      selectedProp.wz,
      selectedProp.instanceId
    );
  }, [buildState, selectedProp]);

  const revertInvalidPendingProp = useCallback(
    (source: SimsBuildState = buildStateRef.current): SimsBuildState => {
      const snap = pendingSnapshotRef.current;
      if (!selectedPropId || !snap || snap.instanceId !== selectedPropId) return source;
      const cur = source.props.find((p) => p.instanceId === selectedPropId);
      if (!cur) return source;
      const ok = canPlacePropAt(source, cur.catalogId, cur.yawDeg, cur.wx, cur.wz, cur.instanceId);
      if (ok) return source;
      if (snap.isNew) {
        return { ...source, props: source.props.filter((p) => p.instanceId !== snap.instanceId) };
      }
      return {
        ...source,
        props: source.props.map((p) =>
          p.instanceId === snap.instanceId
            ? { ...p, wx: snap.wx, wz: snap.wz, yawDeg: snap.yawDeg }
            : p
        ),
      };
    },
    [selectedPropId]
  );

  const commitOrRevertPendingBeforeSwitch = useCallback(() => {
    if (selectedPropId && !isSelectedPropValid) {
      onUpdateBuildState((prev) => revertInvalidPendingProp(prev));
    }
    pendingSnapshotRef.current = null;
    setIsMovingSelected(false);
    setSelectedPropId(null);
  }, [isSelectedPropValid, onUpdateBuildState, revertInvalidPendingProp, selectedPropId]);

  const pushUndoSnapshot = useCallback((snap: SimsBuildState = buildStateRef.current) => {
    setUndoStack((prev) => [...prev.slice(-24), cloneBuildState(snap)]);
    setRedoStack([]);
  }, []);

  const resetHistory = useCallback(() => {
    setUndoStack([]);
    setRedoStack([]);
    setSelectedPropId(null);
    setSelectedOpeningId(null);
    setSelectedRoomId(null);
    setPendingRoomBox(null);
    setIsMovingSelected(false);
    pendingSnapshotRef.current = null;
    setActiveTabState('select');
    setActiveToolState('select');
  }, []);

  const handleUndo = useCallback(() => {
    setUndoStack((prev) => {
      if (prev.length === 0) return prev;
      const target = prev[prev.length - 1];
      setRedoStack((r) => [...r.slice(-24), cloneBuildState(buildStateRef.current)]);
      onUpdateBuildState(() => cloneBuildState(target));
      setSelectedPropId(null);
      setSelectedOpeningId(null);
      setSelectedRoomId(null);
      setPendingRoomBox(null);
      setIsMovingSelected(false);
      pendingSnapshotRef.current = null;
      return prev.slice(0, -1);
    });
  }, [onUpdateBuildState]);

  const handleRedo = useCallback(() => {
    setRedoStack((prev) => {
      if (prev.length === 0) return prev;
      const target = prev[prev.length - 1];
      setUndoStack((u) => [...u.slice(-24), cloneBuildState(buildStateRef.current)]);
      onUpdateBuildState(() => cloneBuildState(target));
      setSelectedPropId(null);
      setSelectedOpeningId(null);
      setSelectedRoomId(null);
      setPendingRoomBox(null);
      setIsMovingSelected(false);
      pendingSnapshotRef.current = null;
      return prev.slice(0, -1);
    });
  }, [onUpdateBuildState]);

  const setActiveTab = useCallback(
    (tab: MobileBuildTab) => {
      commitOrRevertPendingBeforeSwitch();
      setSelectedOpeningId(null);
      setPendingRoomBox(null);
      setActiveTabState(tab);
      if (tab === 'select') {
        setActiveToolState('select');
      } else if (tab === 'room') {
        setSelectedRoomId(null);
        setActiveToolState('draw_room');
      } else if (tab === 'opening') {
        setSelectedRoomId(null);
        setActiveToolState('opening');
      } else if (tab === 'material') {
        setActiveToolState('room_paint');
      } else if (tab === 'furniture') {
        setSelectedRoomId(null);
        setActiveToolState('place_prop');
      }
    },
    [commitOrRevertPendingBeforeSwitch]
  );

  const selectedOpeningMeta = useMemo(() => {
    if (!selectedOpeningId) return null;
    const segs = Object.values(buildState.walls).filter(
      (w) => w.kind !== 'solid' && (w.openingId === selectedOpeningId || w.id === selectedOpeningId)
    );
    if (segs.length === 0) return null;
    const f0 = segs[0];
    const resolved = resolveOpeningMeta(f0);
    const s0 = Math.min(...segs.map((w) => w.s));
    const s1 = Math.max(...segs.map((w) => w.s)) + 1;
    const mid = 0.5 * (s0 + s1);
    const span: 1 | 2 = segs.length >= 2 || resolved.span === 2 ? 2 : 1;
    const canExpand =
      span === 1 &&
      (buildState.walls[wallId(f0.axis, f0.c, f0.s + 1)]?.kind === 'solid' ||
        buildState.walls[wallId(f0.axis, f0.c, f0.s - 1)]?.kind === 'solid');
    return {
      openingId: selectedOpeningId,
      kind: f0.kind as 'door' | 'window',
      presetId: resolved.id,
      span,
      canToggleSpan: span === 2 ? segs.length >= 2 : canExpand,
      wx: f0.axis === 'x' ? f0.c : mid,
      wy: resolved.topY,
      wz: f0.axis === 'x' ? mid : f0.c,
    };
  }, [buildState.walls, selectedOpeningId]);

  const selectedRoom = useMemo(
    () => rooms.find((r) => r.id === selectedRoomId) ?? null,
    [rooms, selectedRoomId]
  );

  const hitTestProp = useCallback(
    (wx: number, wz: number): PlacedBuildProp | null => {
      for (let i = buildState.props.length - 1; i >= 0; i--) {
        const p = buildState.props[i];
        const meta = resolveSpriteMeta(p.catalogId, p.yawDeg);
        if (!meta) continue;
        const hx = Math.max(0.7, meta.sizeX_m * 0.5);
        const hz = Math.max(0.7, meta.sizeZ_m * 0.5);
        if (Math.abs(wx - p.wx) <= hx && Math.abs(wz - p.wz) <= hz) {
          return p;
        }
      }
      return null;
    },
    [buildState.props]
  );

  const applyPreset = useCallback(
    (presetId: HomeLoftPresetId) => {
      pushUndoSnapshot();
      const next = createHomeLoftPresetState(presetId);
      onUpdateBuildState(() => next);
      onChangePresetId?.(presetId);
      setSelectedPropId(null);
      setSelectedOpeningId(null);
      setSelectedRoomId(null);
      setPendingRoomBox(null);
      setIsMovingSelected(false);
      pendingSnapshotRef.current = null;
    },
    [onChangePresetId, onUpdateBuildState, pushUndoSnapshot]
  );

  const handleSelectCatalogItem = useCallback((catalogId: string) => {
    setSelectedCatalogId(catalogId);
    setSelectedPropId(null);
    setSelectedOpeningId(null);
    setSelectedRoomId(null);
    setIsMovingSelected(false);
    setActiveTabState('furniture');
    setActiveToolState('place_prop');
  }, []);

  // Requirement 3: ALWAYS allow rotation `+90°` even if invalid midway (lets user double-tap to 180°!)
  const handleRotateAction = useCallback(() => {
    if (activeTool === 'select' && selectedProp) {
      const nextYaw = (((selectedProp.yawDeg + 90) % 360) as 0 | 90 | 180 | 270);
      if (isSelectedPropValid) {
        pushUndoSnapshot();
      }
      onUpdateBuildState((prev) => ({
        ...prev,
        props: prev.props.map((p) =>
          p.instanceId === selectedProp.instanceId ? { ...p, yawDeg: nextYaw } : p
        ),
      }));
    } else {
      setSelectedYawDeg((y) => (((y + 90) % 360) as 0 | 90 | 180 | 270));
    }
  }, [activeTool, isSelectedPropValid, onUpdateBuildState, pushUndoSnapshot, selectedProp]);

  const handleToggleMoveMode = useCallback(() => {
    if (!selectedPropId) return;
    setIsMovingSelected((v) => !v);
  }, [selectedPropId]);

  const handleConfirmProp = useCallback(() => {
    if (!isSelectedPropValid) return;
    pendingSnapshotRef.current = null;
    setIsMovingSelected(false);
    setSelectedPropId(null);
  }, [isSelectedPropValid]);

  const handleDeleteSelectedProp = useCallback(() => {
    if (!selectedPropId) return;
    pushUndoSnapshot();
    onUpdateBuildState((prev) => ({
      ...prev,
      props: prev.props.filter((p) => p.instanceId !== selectedPropId),
    }));
    pendingSnapshotRef.current = null;
    setIsMovingSelected(false);
    setSelectedPropId(null);
  }, [onUpdateBuildState, pushUndoSnapshot, selectedPropId]);

  const handleCancelProp = useCallback(() => {
    const snap = pendingSnapshotRef.current;
    if (snap && snap.instanceId === selectedPropId) {
      if (snap.isNew) {
        onUpdateBuildState((prev) => ({
          ...prev,
          props: prev.props.filter((p) => p.instanceId !== snap.instanceId),
        }));
      } else {
        onUpdateBuildState((prev) => ({
          ...prev,
          props: prev.props.map((p) =>
            p.instanceId === snap.instanceId
              ? { ...p, wx: snap.wx, wz: snap.wz, yawDeg: snap.yawDeg }
              : p
          ),
        }));
      }
    }
    pendingSnapshotRef.current = null;
    setIsMovingSelected(false);
    setSelectedPropId(null);
  }, [onUpdateBuildState, selectedPropId]);

  // Requirement 2: Toggle kind, resize 1m<->2m span & Delete for selected Door/Window
  const handleToggleOpeningKind = useCallback(() => {
    if (!selectedOpeningId) return;
    pushUndoSnapshot();
    onUpdateBuildState((prev) => {
      const nextWalls = { ...prev.walls };
      for (const [k, w] of Object.entries(nextWalls)) {
        if (w.kind !== 'solid' && (w.openingId === selectedOpeningId || w.id === selectedOpeningId)) {
          const nextKind = w.kind === 'door' ? 'window' : 'door';
          const span = resolveOpeningMeta(w).span;
          const nextPreset: OpeningPresetId =
            nextKind === 'door' ? (span === 1 ? 'door_1m' : 'door_2m') : span === 1 ? 'win_1m' : 'win_2m';
          nextWalls[k] = { ...w, kind: nextKind, openingPresetId: nextPreset, openingSpan: span };
        }
      }
      return { ...prev, walls: nextWalls };
    });
    onChangePresetId?.('custom');
  }, [onChangePresetId, onUpdateBuildState, pushUndoSnapshot, selectedOpeningId]);

  const handleToggleOpeningSpan = useCallback(() => {
    if (!selectedOpeningId) return;
    pushUndoSnapshot();
    onUpdateBuildState((prev) => {
      const nextWalls = { ...prev.walls };
      const segs = Object.values(nextWalls)
        .filter((w) => w.kind !== 'solid' && (w.openingId === selectedOpeningId || w.id === selectedOpeningId))
        .sort((a, b) => a.s - b.s);
      if (segs.length === 0) return prev;
      const base = segs[0];
      const opKind = base.kind as 'door' | 'window';
      if (segs.length >= 2) {
        const shrinkPreset: OpeningPresetId = opKind === 'door' ? 'door_1m' : 'win_1m';
        nextWalls[base.id] = {
          ...base,
          openingId: selectedOpeningId,
          openingPart: 0,
          openingSpan: 1,
          openingPresetId: shrinkPreset,
        };
        for (let i = 1; i < segs.length; i++) {
          const rem = segs[i];
          nextWalls[rem.id] = { id: rem.id, axis: rem.axis, c: rem.c, s: rem.s, kind: 'solid' };
        }
        return { ...prev, walls: nextWalls };
      }

      const rightSeg = nextWalls[wallId(base.axis, base.c, base.s + 1)];
      const leftSeg = nextWalls[wallId(base.axis, base.c, base.s - 1)];
      const partner = rightSeg?.kind === 'solid' ? rightSeg : leftSeg?.kind === 'solid' ? leftSeg : null;
      if (!partner) return prev;
      const firstSeg = partner.s < base.s ? partner : base;
      const secondSeg = partner.s < base.s ? base : partner;
      const expandPreset: OpeningPresetId = opKind === 'door' ? 'door_2m' : 'win_2m';
      nextWalls[firstSeg.id] = {
        ...firstSeg,
        kind: opKind,
        openingId: selectedOpeningId,
        openingPart: 0,
        openingSpan: 2,
        openingPresetId: expandPreset,
      };
      nextWalls[secondSeg.id] = {
        ...secondSeg,
        kind: opKind,
        openingId: selectedOpeningId,
        openingPart: 1,
        openingSpan: 2,
        openingPresetId: expandPreset,
      };
      return { ...prev, walls: nextWalls };
    });
    onChangePresetId?.('custom');
  }, [onChangePresetId, onUpdateBuildState, pushUndoSnapshot, selectedOpeningId]);

  const handleDeleteSelectedOpening = useCallback(() => {
    if (!selectedOpeningId) return;
    pushUndoSnapshot();
    onUpdateBuildState((prev) => {
      const nextWalls = { ...prev.walls };
      for (const [k, w] of Object.entries(nextWalls)) {
        if (w.openingId === selectedOpeningId || w.id === selectedOpeningId) {
          nextWalls[k] = { id: w.id, axis: w.axis, c: w.c, s: w.s, kind: 'solid' };
        }
      }
      return { ...prev, walls: nextWalls };
    });
    setSelectedOpeningId(null);
    onChangePresetId?.('custom');
  }, [onChangePresetId, onUpdateBuildState, pushUndoSnapshot, selectedOpeningId]);

  const handleConfirmOpening = useCallback(() => {
    setSelectedOpeningId(null);
  }, []);

  // Requirement 4: Room preview confirm/cancel & whole-room demolish
  const handleConfirmRoomBox = useCallback(() => {
    if (!pendingRoomBox) return;
    pushUndoSnapshot();
    const { nextState } = commitCarvedRoomRect(buildStateRef.current, pendingRoomBox);
    onUpdateBuildState(() => nextState);
    onChangePresetId?.('custom');
    setPendingRoomBox(null);
    setActiveTabState('select');
    setActiveToolState('select');
  }, [onChangePresetId, onUpdateBuildState, pendingRoomBox, pushUndoSnapshot]);

  const handleCancelRoomBox = useCallback(() => {
    setPendingRoomBox(null);
  }, []);

  const handleSelectRoom = useCallback(
    (roomId: string) => {
      commitOrRevertPendingBeforeSwitch();
      setSelectedOpeningId(null);
      setPendingRoomBox(null);
      setSelectedRoomId(roomId);
      setActiveTabState('select');
      setActiveToolState('select');
    },
    [commitOrRevertPendingBeforeSwitch]
  );

  const handleRenameRoom = useCallback(
    (seedKey: string, nextName: string) => {
      const clean = nextName.trim().slice(0, 8);
      if (!clean) return;
      pushUndoSnapshot();
      onUpdateBuildState((prev) => ({
        ...prev,
        roomNamesBySeed: {
          ...(prev.roomNamesBySeed ?? {}),
          [seedKey]: clean,
        },
      }));
    },
    [onUpdateBuildState, pushUndoSnapshot]
  );

  const handleDemolishSelectedRoom = useCallback(() => {
    if (!selectedRoom || rooms.length <= 1) return;
    pushUndoSnapshot();
    onUpdateBuildState((prev) => demolishWholeRoom(prev, selectedRoom));
    setSelectedRoomId(null);
    onChangePresetId?.('custom');
  }, [onChangePresetId, onUpdateBuildState, pushUndoSnapshot, rooms.length, selectedRoom]);

  const handleApplyMaterialToRoom = useCallback(
    (roomSeedKey?: string) => {
      const target =
        (roomSeedKey ? rooms.find((r) => r.seedKey === roomSeedKey) : null) ??
        selectedRoom ??
        rooms[0];
      if (!target) return;
      pushUndoSnapshot();
      onUpdateBuildState((prev) => ({
        ...prev,
        roomStylesBySeed: {
          ...prev.roomStylesBySeed,
          [target.seedKey]: {
            wallMatId: materialTarget === 'wall' ? paintWallMat : target.wallMatId,
            floorMatId: materialTarget === 'floor' ? paintFloorMat : target.floorMatId,
          },
        },
      }));
      onChangePresetId?.('custom');
    },
    [materialTarget, onChangePresetId, onUpdateBuildState, paintFloorMat, paintWallMat, pushUndoSnapshot, rooms, selectedRoom]
  );

  const handleConfirmRoom = useCallback(() => {
    setSelectedRoomId(null);
  }, []);

  const prepareCleanStateForExit = useCallback((): SimsBuildState => {
    const cleaned = revertInvalidPendingProp(buildStateRef.current);
    if (cleaned !== buildStateRef.current) {
      onUpdateBuildState(() => cleaned);
    }
    pendingSnapshotRef.current = null;
    setSelectedPropId(null);
    setSelectedOpeningId(null);
    setSelectedRoomId(null);
    setPendingRoomBox(null);
    setIsMovingSelected(false);
    return cleaned;
  }, [onUpdateBuildState, revertInvalidPendingProp]);

  const handlePointerDown = useCallback(
    (cursor: BuildOverlayCursor, button: number, _shiftKey: boolean): boolean | void => {
      if (button !== 0) return;

      if (activeTool === 'select') {
        if (isMovingSelected && selectedPropId) {
          setIsMovingSelected(false);
          return true;
        }
        // Tier 1: Furniture Prop
        const hitProp = hitTestProp(cursor.wx, cursor.wz);
        if (hitProp) {
          if (selectedPropId && selectedPropId !== hitProp.instanceId && !isSelectedPropValid) {
            onUpdateBuildState((prev) => revertInvalidPendingProp(prev));
          }
          setSelectedOpeningId(null);
          setSelectedRoomId(null);
          if (pendingSnapshotRef.current?.instanceId !== hitProp.instanceId) {
            pendingSnapshotRef.current = {
              instanceId: hitProp.instanceId,
              isNew: false,
              wx: hitProp.wx,
              wz: hitProp.wz,
              yawDeg: hitProp.yawDeg,
            };
          }
          setSelectedPropId(hitProp.instanceId);
          setIsMovingSelected(false);
          dragStartRef.current = {
            kind: 'move_prop',
            gx: cursor.gx,
            gz: cursor.gz,
            propId: hitProp.instanceId,
            preDragState: cloneBuildState(buildState),
          };
          return true;
        }

        // Tier 2: Selectable Door or Window on wall
        if (cursor.wallHit) {
          const wh = cursor.wallHit;
          const wSeg = buildState.walls[wallId(wh.axis, wh.c, wh.s)];
          if (wSeg && wSeg.kind !== 'solid') {
            commitOrRevertPendingBeforeSwitch();
            setSelectedRoomId(null);
            setSelectedOpeningId(wSeg.openingId ?? wSeg.id);
            return true;
          }
        }

        // Tier 3: Whole Room Selection on floor click
        const rm = cellToRoom.get(cellKey(cursor.gx, cursor.gz));
        if (rm) {
          commitOrRevertPendingBeforeSwitch();
          setSelectedOpeningId(null);
          setSelectedRoomId((prev) => (prev === rm.id ? null : rm.id));
          return false; // still allows 1-finger drag pan on floor when dragging >= 6px
        }

        commitOrRevertPendingBeforeSwitch();
        setSelectedOpeningId(null);
        setSelectedRoomId(null);
        return false;
      }

      if (activeTool === 'place_prop') {
        const snx = Math.round(cursor.wx * 2) * 0.5;
        const snz = Math.round(cursor.wz * 2) * 0.5;
        if (canPlacePropAt(buildState, selectedCatalogId, selectedYawDeg, snx, snz)) {
          pushUndoSnapshot();
          propSeqRef.current += 1;
          const id = `prop_${Date.now().toString(36)}_${propSeqRef.current}`;
          onUpdateBuildState((prev) => ({
            ...prev,
            props: [
              ...prev.props,
              {
                instanceId: id,
                catalogId: selectedCatalogId,
                yawDeg: selectedYawDeg,
                wx: snx,
                wz: snz,
                floorY: 0.0,
              },
            ],
          }));
          pendingSnapshotRef.current = {
            instanceId: id,
            isNew: true,
            wx: snx,
            wz: snz,
            yawDeg: selectedYawDeg,
          };
          setIsMovingSelected(false);
          setSelectedPropId(id);
          setSelectedOpeningId(null);
          setSelectedRoomId(null);
          setActiveTabState('select');
          setActiveToolState('select');
          onChangePresetId?.('custom');
        }
        return true;
      }

      if (activeTool === 'draw_room') {
        setPendingRoomBox(null);
        const gx = Math.max(GRID_MIN, Math.min(GRID_MAX - 1, cursor.gx));
        const gz = Math.max(GRID_MIN, Math.min(GRID_MAX - 1, cursor.gz));
        dragStartRef.current = { kind: 'room', gx, gz, preDragState: cloneBuildState(buildState) };
        setRoomDragBox([gx, gz, gx + 1, gz + 1]);
        return true;
      }

      if (activeTool === 'opening') {
        const hit = cursor.wallHit;
        if (!hit) return true;
        const opItem = resolveOpeningPresetItem(selectedOpeningPresetId);
        const s0 = resolveCenteredOpeningSpan(buildState.walls, hit.axis, hit.c, hit.along, opItem.span);
        if (s0 === null) return true;
        pushUndoSnapshot();
        onUpdateBuildState((prev) => {
          const spanStart = resolveCenteredOpeningSpan(prev.walls, hit.axis, hit.c, hit.along, opItem.span);
          if (spanStart === null) return prev;
          const nextWalls = { ...prev.walls };
          const w0 = nextWalls[wallId(hit.axis, hit.c, spanStart)];
          if (!w0) return prev;
          const oid = `${opItem.id}_${Date.now()}`;
          if (opItem.span === 1) {
            nextWalls[w0.id] = {
              ...w0,
              kind: opItem.kind,
              openingId: oid,
              openingPart: 0,
              openingSpan: 1,
              openingPresetId: opItem.id,
            };
            return { ...prev, walls: nextWalls };
          }
          const w1 = nextWalls[wallId(hit.axis, hit.c, spanStart + 1)];
          if (!w1) return prev;
          nextWalls[w0.id] = {
            ...w0,
            kind: opItem.kind,
            openingId: oid,
            openingPart: 0,
            openingSpan: 2,
            openingPresetId: opItem.id,
          };
          nextWalls[w1.id] = {
            ...w1,
            kind: opItem.kind,
            openingId: oid,
            openingPart: 1,
            openingSpan: 2,
            openingPresetId: opItem.id,
          };
          return { ...prev, walls: nextWalls };
        });
        onChangePresetId?.('custom');
        return true;
      }

      if (activeTool === 'room_paint') {
        const rm = cellToRoom.get(cellKey(cursor.gx, cursor.gz));
        if (rm) {
          setSelectedRoomId(rm.id);
          handleApplyMaterialToRoom(rm.seedKey);
        }
        return true;
      }
    },
    [
      activeTool,
      buildState,
      cellToRoom,
      commitOrRevertPendingBeforeSwitch,
      handleApplyMaterialToRoom,
      hitTestProp,
      isMovingSelected,
      isSelectedPropValid,
      onChangePresetId,
      onUpdateBuildState,
      pushUndoSnapshot,
      revertInvalidPendingProp,
      selectedCatalogId,
      selectedOpeningPresetId,
      selectedPropId,
      selectedYawDeg,
    ]
  );

  const handlePointerMove = useCallback(
    (cursor: BuildOverlayCursor | null) => {
      setHoverCursor(cursor);
      if (!cursor) return;
      if (activeTool === 'select' && isMovingSelected && selectedPropId) {
        const snx = Math.round(cursor.wx * 2) * 0.5;
        const snz = Math.round(cursor.wz * 2) * 0.5;
        onUpdateBuildState((prev) => {
          const target = prev.props.find((p) => p.instanceId === selectedPropId);
          if (!target) return prev;
          if (!canPlacePropAt(prev, target.catalogId, target.yawDeg, snx, snz, target.instanceId)) {
            return prev;
          }
          if (Math.abs(target.wx - snx) < 1e-4 && Math.abs(target.wz - snz) < 1e-4) return prev;
          return {
            ...prev,
            props: prev.props.map((p) => (p.instanceId === selectedPropId ? { ...p, wx: snx, wz: snz } : p)),
          };
        });
        return;
      }

      const d = dragStartRef.current;
      if (d.kind === 'room') {
        const gx = Math.max(GRID_MIN, Math.min(GRID_MAX - 1, cursor.gx));
        const gz = Math.max(GRID_MIN, Math.min(GRID_MAX - 1, cursor.gz));
        setRoomDragBox([Math.min(d.gx, gx), Math.min(d.gz, gz), Math.max(d.gx, gx) + 1, Math.max(d.gz, gz) + 1]);
      } else if (d.kind === 'move_prop' && d.propId) {
        const snx = Math.round(cursor.wx * 2) * 0.5;
        const snz = Math.round(cursor.wz * 2) * 0.5;
        onUpdateBuildState((prev) => {
          const target = prev.props.find((p) => p.instanceId === d.propId);
          if (!target) return prev;
          if (!canPlacePropAt(prev, target.catalogId, target.yawDeg, snx, snz, target.instanceId)) {
            return prev;
          }
          if (Math.abs(target.wx - snx) < 1e-4 && Math.abs(target.wz - snz) < 1e-4) return prev;
          return {
            ...prev,
            props: prev.props.map((p) => (p.instanceId === d.propId ? { ...p, wx: snx, wz: snz } : p)),
          };
        });
      }
    },
    [activeTool, isMovingSelected, onUpdateBuildState, selectedPropId]
  );

  const handlePointerUp = useCallback(() => {
    const d = dragStartRef.current;
    if (d.kind === 'room' && roomDragBox) {
      setPendingRoomBox(clampRectMin2x2(roomDragBox));
    } else if (d.kind === 'move_prop' && d.propId && d.preDragState) {
      const before = d.preDragState.props.find((p) => p.instanceId === d.propId);
      const after = buildStateRef.current.props.find((p) => p.instanceId === d.propId);
      if (before && after && (Math.abs(before.wx - after.wx) > 1e-3 || Math.abs(before.wz - after.wz) > 1e-3)) {
        pushUndoSnapshot(d.preDragState);
      }
    }
    dragStartRef.current = { kind: null, gx: 0, gz: 0 };
    setRoomDragBox(null);
  }, [pushUndoSnapshot, roomDragBox]);

  return {
    activeTab,
    setActiveTab,
    activeTool,
    openingKind,
    setOpeningKind,
    selectedOpeningPresetId,
    setSelectedOpeningPresetId,
    materialTarget,
    setMaterialTarget,
    paintWallMat,
    setPaintWallMat,
    paintFloorMat,
    setPaintFloorMat,
    selectedCatalogId,
    selectedYawDeg,
    selectedPropId,
    selectedProp,
    isSelectedPropValid,
    selectedOpeningId,
    selectedOpeningMeta,
    selectedRoomId,
    selectedRoom,
    pendingRoomBox,
    rooms,
    isMovingSelected,
    hoverCursor,
    roomDragBox,
    wallDragLines: [],
    canUndo: undoStack.length > 0,
    canRedo: redoStack.length > 0,
    handleUndo,
    handleRedo,
    resetHistory,
    applyPreset,
    handleSelectCatalogItem,
    handleRotateAction,
    handleToggleMoveMode,
    handleConfirmProp,
    handleDeleteSelectedProp,
    handleCancelProp,
    handleToggleOpeningKind,
    handleToggleOpeningSpan,
    handleDeleteSelectedOpening,
    handleConfirmOpening,
    handleConfirmRoomBox,
    handleCancelRoomBox,
    handleSelectRoom,
    handleRenameRoom,
    handleDemolishSelectedRoom,
    handleApplyMaterialToRoom,
    handleConfirmRoom,
    prepareCleanStateForExit,
    handlePointerDown,
    handlePointerMove,
    handlePointerUp,
  };
}

function projectWorldToOverlayPx(
  wx: number,
  wy: number,
  wz: number,
  camera: BuildCameraState,
  stageSize: { w: number; h: number },
  topOffsetPx: number,
  lookY: number,
  bottomReservePx = 138
): { left: number; top: number } {
  const rx = wx - camera.panX;
  const ry = wy - lookY;
  const rz = wz - camera.panZ;
  const vx = 0.70710677 * rx - 0.70710677 * rz;
  const vy = -0.38864663 * rx + 0.8354087 * ry - 0.38864663 * rz;
  const aspect = Math.max(0.25, stageSize.w / Math.max(1, stageSize.h));
  const sxPx = stageSize.w * 0.5 + (vx / (camera.orthoHalfH * aspect)) * stageSize.w * 0.5;
  const syPx = stageSize.h * 0.5 - (vy / camera.orthoHalfH) * stageSize.h * 0.5;
  return {
    left: Math.max(108, Math.min(stageSize.w - 108, sxPx)),
    top: Math.max(topOffsetPx + 58, Math.min(stageSize.h - bottomReservePx, syPx)),
  };
}

export function InGameHomeBuildOverlay({
  ctrl,
  presetId,
  settings,
  onChangeSettings,
  camera,
  stageSize,
  topOffsetPx,
  lookY = 1.2,
  onExitBuildMode,
}: {
  ctrl: HomeBuildController;
  presetId: string;
  settings: BuildShadingSettings;
  onChangeSettings: (patch: Partial<BuildShadingSettings>) => void;
  camera: BuildCameraState;
  stageSize: { w: number; h: number };
  topOffsetPx: number;
  lookY?: number;
  onExitBuildMode: () => void;
}): ReactElement {
  const [openPopover, setOpenPopover] = useState<'rooms' | 'presets' | null>(null);
  const [editingRoomSeed, setEditingRoomSeed] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState<string>('');

  const bottomReservePx = ctrl.activeTab === 'material' || ctrl.activeTab === 'furniture' ? 214 : 138;

  const propPopoverPos = useMemo(() => {
    if (ctrl.activeTool !== 'select' || !ctrl.selectedProp) return null;
    return projectWorldToOverlayPx(
      ctrl.selectedProp.wx,
      1.45,
      ctrl.selectedProp.wz,
      camera,
      stageSize,
      topOffsetPx,
      lookY,
      bottomReservePx
    );
  }, [bottomReservePx, camera, ctrl.activeTool, ctrl.selectedProp, lookY, stageSize, topOffsetPx]);

  const openingPopoverPos = useMemo(() => {
    if (ctrl.activeTool !== 'select' || !ctrl.selectedOpeningMeta || ctrl.selectedProp) return null;
    return projectWorldToOverlayPx(
      ctrl.selectedOpeningMeta.wx,
      ctrl.selectedOpeningMeta.wy,
      ctrl.selectedOpeningMeta.wz,
      camera,
      stageSize,
      topOffsetPx,
      lookY,
      bottomReservePx
    );
  }, [bottomReservePx, camera, ctrl.activeTool, ctrl.selectedOpeningMeta, ctrl.selectedProp, lookY, stageSize, topOffsetPx]);

  const roomPopoverPos = useMemo(() => {
    if (ctrl.activeTool !== 'select' || !ctrl.selectedRoom || ctrl.selectedProp || ctrl.selectedOpeningMeta) return null;
    const [x0, z0, x1, z1] = ctrl.selectedRoom.bounds;
    return projectWorldToOverlayPx(
      0.5 * (x0 + x1),
      0.7,
      0.5 * (z0 + z1),
      camera,
      stageSize,
      topOffsetPx,
      lookY,
      bottomReservePx
    );
  }, [bottomReservePx, camera, ctrl.activeTool, ctrl.selectedOpeningMeta, ctrl.selectedProp, ctrl.selectedRoom, lookY, stageSize, topOffsetPx]);

  const pendingRoomPos = useMemo(() => {
    if (!ctrl.pendingRoomBox) return null;
    const [x0, z0, x1, z1] = ctrl.pendingRoomBox;
    return projectWorldToOverlayPx(
      0.5 * (x0 + x1),
      1.6,
      0.5 * (z0 + z1),
      camera,
      stageSize,
      topOffsetPx,
      lookY,
      bottomReservePx
    );
  }, [bottomReservePx, camera, ctrl.pendingRoomBox, lookY, stageSize, topOffsetPx]);

  const allRoomsConnected = ctrl.rooms.every((r) => r.hasDoorAccess);
  const badgeRoom = ctrl.selectedRoom ?? ctrl.rooms[0];

  const activeWallSwatch = WALL_SWATCHES.find((s) => s.id === ctrl.paintWallMat) ?? WALL_SWATCHES[0];
  const activeFloorSwatch = FLOOR_SWATCHES.find((s) => s.id === ctrl.paintFloorMat) ?? FLOOR_SWATCHES[0];
  const activeSwatch = ctrl.materialTarget === 'wall' ? activeWallSwatch : activeFloorSwatch;
  const materialTargetRoom = ctrl.selectedRoom ?? ctrl.rooms[0] ?? null;

  const activeCatalogMeta = SHORT_PROP_META[ctrl.selectedCatalogId] ?? {
    shortLabel: '家具物件',
    costLabel: '¥0 · 2×2m',
    descZh: '可自由擺放於私宅地板上的生活家具',
  };
  const activeOpeningMeta = resolveOpeningPresetItem(ctrl.selectedOpeningPresetId);

  const effectiveInteriorCutaway = settings.wallCutaway === 'auto' && settings.interiorCutaway;

  const handleToggleInteriorCutaway = () => {
    if (effectiveInteriorCutaway) {
      onChangeSettings({ interiorCutaway: false });
    } else {
      onChangeSettings({ wallCutaway: 'auto', interiorCutaway: true });
    }
  };

  return (
    <div className="pointer-events-none absolute inset-0 z-30 select-none">
      {openPopover && (
        <div
          className="pointer-events-auto fixed inset-0 z-20"
          onClick={() => {
            setOpenPopover(null);
            setEditingRoomSeed(null);
          }}
          aria-hidden="true"
        />
      )}

      {/* Top Sub-Bar: Left (< + Undo/Redo) | Right (Valid Rooms & Rename Capsule + View/Presets Icon) */}
      <div
        className="absolute left-3 right-3 z-40 flex items-center justify-between gap-2 pointer-events-none"
        style={{ top: topOffsetPx }}
      >
        <div
          className="pointer-events-auto h-9 px-1 rounded-full border flex items-center gap-0.5"
          style={{
            backgroundColor: 'var(--nagi-glass-strong-bg)',
            backdropFilter: 'blur(var(--nagi-glass-blur))',
            WebkitBackdropFilter: 'blur(var(--nagi-glass-blur))',
            borderColor: 'var(--nagi-glass-border)',
            boxShadow: 'var(--nagi-glass-shadow)',
          }}
        >
          <button
            type="button"
            data-build-exit="true"
            aria-label="完成"
            onClick={() => {
              setOpenPopover(null);
              onExitBuildMode();
            }}
            className="w-7 h-7 rounded-full flex items-center justify-center cursor-pointer transition active:scale-95 hover:bg-slate-900/6"
            style={{ color: 'var(--nagi-ink)' }}
          >
            <ChevronLeftIcon size={16} />
          </button>
          <span className="w-[1px] h-4 bg-slate-900/10" />
          <button
            type="button"
            data-build-undo="true"
            aria-label="復原"
            disabled={!ctrl.canUndo}
            onClick={ctrl.handleUndo}
            className="w-7 h-7 rounded-full flex items-center justify-center cursor-pointer transition disabled:opacity-35 hover:bg-slate-900/6"
            style={{ color: 'var(--nagi-ink)' }}
          >
            <UndoStepIcon size={14} />
          </button>
          <button
            type="button"
            data-build-redo="true"
            aria-label="重做"
            disabled={!ctrl.canRedo}
            onClick={ctrl.handleRedo}
            className="w-7 h-7 rounded-full flex items-center justify-center cursor-pointer transition disabled:opacity-35 hover:bg-slate-900/6"
            style={{ color: 'var(--nagi-ink)' }}
          >
            <RedoStepIcon size={14} />
          </button>
        </div>

        <div className="relative pointer-events-auto flex items-center gap-1.5">
          {/* Top-Right Valid Room List & Rename Trigger */}
          <button
            type="button"
            data-build-popover="rooms"
            onClick={() => {
              setEditingRoomSeed(null);
              setOpenPopover((p) => (p === 'rooms' ? null : 'rooms'));
            }}
            className="h-9 px-2.5 rounded-full border flex items-center gap-1.5 text-[11.5px] font-bold cursor-pointer transition active:scale-95 max-w-[122px]"
            style={{
              backgroundColor: openPopover === 'rooms' ? 'var(--nagi-accent)' : 'var(--nagi-glass-strong-bg)',
              backdropFilter: 'blur(var(--nagi-glass-blur))',
              WebkitBackdropFilter: 'blur(var(--nagi-glass-blur))',
              borderColor: 'var(--nagi-glass-border)',
              boxShadow: 'var(--nagi-glass-shadow)',
              color: openPopover === 'rooms' ? '#FFFFFF' : 'var(--nagi-ink)',
            }}
          >
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: allRoomsConnected ? '#52B495' : '#EEAD6B' }}
            />
            <span className="truncate">{badgeRoom?.labelZh ?? '無房間'}</span>
            <span className="text-[10.5px] opacity-75 tabular-nums shrink-0">({ctrl.rooms.length})</span>
          </button>

          {/* Sims-Style Quick Wall Cutaway Cycle + Interior Partition Cutaway On/Off */}
          <WallPreviewTogglePill settings={settings} onChangeSettings={onChangeSettings} />

          {/* Compact Presets & Cutaway Icon Popover Trigger */}
          <button
            type="button"
            data-build-popover="presets"
            aria-label="戶型與視角"
            onClick={() => {
              setEditingRoomSeed(null);
              setOpenPopover((p) => (p === 'presets' ? null : 'presets'));
            }}
            className="w-9 h-9 rounded-full border flex items-center justify-center cursor-pointer transition active:scale-95"
            style={{
              backgroundColor: openPopover === 'presets' ? 'var(--nagi-accent)' : 'var(--nagi-glass-strong-bg)',
              backdropFilter: 'blur(var(--nagi-glass-blur))',
              WebkitBackdropFilter: 'blur(var(--nagi-glass-blur))',
              borderColor: 'var(--nagi-glass-border)',
              boxShadow: 'var(--nagi-glass-shadow)',
              color: openPopover === 'presets' ? '#FFFFFF' : 'var(--nagi-ink)',
            }}
          >
            <HomePresetGridIcon size={15} />
          </button>

          {/* Popover 1: Valid Room List + Rename with 1-Tap Chips */}
          {openPopover === 'rooms' && (
            <div
              data-rooms-popover="true"
              className="nagi-dropdown-pop absolute right-0 top-10 z-40 w-60 rounded-2xl p-2 border space-y-1.5"
              style={{
                backgroundColor: 'var(--nagi-glass-strong-bg)',
                backdropFilter: 'blur(18px)',
                WebkitBackdropFilter: 'blur(18px)',
                borderColor: 'var(--nagi-glass-border)',
                boxShadow: 'var(--nagi-glass-shadow)',
                transformOrigin: 'top right',
              }}
            >
              <div className="px-1 flex items-center justify-between text-[11px] font-bold" style={{ color: 'var(--nagi-ink-muted)' }}>
                <span>有效房間 ({ctrl.rooms.length})</span>
                <span>{allRoomsConnected ? '連通正常' : '尚缺房門'}</span>
              </div>

              <div className="space-y-1 max-h-48 overflow-y-auto nagi-scroll">
                {ctrl.rooms.map((rm) => {
                  const selected = ctrl.selectedRoomId === rm.id;
                  const editing = editingRoomSeed === rm.seedKey;
                  return (
                    <div
                      key={rm.seedKey}
                      className="rounded-xl p-1.5 border transition"
                      style={{
                        backgroundColor: selected ? 'var(--nagi-card-selected)' : 'rgba(255,255,255,0.7)',
                        borderColor: selected ? 'var(--nagi-accent-border)' : 'var(--nagi-glass-hairline)',
                      }}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <button
                          type="button"
                          data-room-list-item={rm.id}
                          onClick={() => {
                            ctrl.handleSelectRoom(rm.id);
                            setOpenPopover(null);
                          }}
                          className="flex-1 min-w-0 flex items-center gap-1.5 text-left cursor-pointer"
                        >
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: rm.hasDoorAccess ? '#52B495' : '#EEAD6B' }}
                          />
                          <span className="text-[12px] font-bold truncate" style={{ color: 'var(--nagi-ink)' }}>
                            {rm.labelZh}
                          </span>
                          {!rm.hasDoorAccess && (
                            <span className="text-[10px] font-bold shrink-0" style={{ color: 'var(--nagi-warm)' }}>
                              缺門
                            </span>
                          )}
                        </button>

                        <button
                          type="button"
                          data-rename-room={rm.id}
                          aria-label="改名"
                          onClick={() => {
                            setEditingRoomSeed(editing ? null : rm.seedKey);
                            setRenameDraft(rm.labelZh);
                          }}
                          className="w-6 h-6 rounded-lg flex items-center justify-center cursor-pointer hover:bg-slate-900/6 shrink-0"
                          style={{ color: editing ? 'var(--nagi-accent)' : 'var(--nagi-ink-secondary)' }}
                        >
                          <EditPencilIcon size={12} />
                        </button>
                      </div>

                      {editing && (
                        <div className="mt-1.5 pt-1.5 border-t border-slate-900/8 space-y-1.5">
                          <div className="flex items-center gap-1">
                            <input
                              type="text"
                              data-room-name-input="true"
                              maxLength={8}
                              value={renameDraft}
                              onChange={(e) => setRenameDraft(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  ctrl.handleRenameRoom(rm.seedKey, renameDraft);
                                  setEditingRoomSeed(null);
                                }
                              }}
                              className="flex-1 min-w-0 h-7 px-2 rounded-lg text-[11.5px] font-bold border bg-white outline-none"
                              style={{
                                borderColor: 'var(--nagi-accent-border)',
                                color: 'var(--nagi-ink)',
                              }}
                            />
                            <button
                              type="button"
                              data-room-name-save="true"
                              aria-label="儲存名稱"
                              onClick={() => {
                                ctrl.handleRenameRoom(rm.seedKey, renameDraft);
                                setEditingRoomSeed(null);
                              }}
                              className="w-7 h-7 rounded-lg flex items-center justify-center text-white cursor-pointer shrink-0"
                              style={{ backgroundColor: 'var(--nagi-positive)' }}
                            >
                              <ConfirmCheckIcon size={13} />
                            </button>
                          </div>
                          <div className="flex flex-wrap gap-1">
                            {QUICK_ROOM_NAMES.map((presetNm) => (
                              <button
                                key={presetNm}
                                type="button"
                                onClick={() => {
                                  ctrl.handleRenameRoom(rm.seedKey, presetNm);
                                  setEditingRoomSeed(null);
                                }}
                                className="px-1.5 py-0.5 rounded-md text-[10px] font-bold cursor-pointer bg-slate-900/5 hover:bg-slate-900/10"
                                style={{ color: 'var(--nagi-ink-secondary)' }}
                              >
                                {presetNm}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Popover 2: Presets + Wall Cutaway Settings */}
          {openPopover === 'presets' && (
            <div
              className="nagi-dropdown-pop absolute right-0 top-10 z-40 w-44 rounded-2xl p-2 border space-y-2"
              style={{
                backgroundColor: 'var(--nagi-glass-strong-bg)',
                backdropFilter: 'blur(18px)',
                WebkitBackdropFilter: 'blur(18px)',
                borderColor: 'var(--nagi-glass-border)',
                boxShadow: 'var(--nagi-glass-shadow)',
                transformOrigin: 'top right',
              }}
            >
              <div className="grid grid-cols-3 gap-1 p-0.5 rounded-xl bg-slate-900/6">
                {CUTAWAY_OPTIONS.map((c) => {
                  const active = settings.wallCutaway === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      data-cutaway={c.id}
                      onClick={() => onChangeSettings({ wallCutaway: c.id })}
                      className="py-1 rounded-lg text-[10.5px] font-bold flex items-center justify-center gap-0.5 cursor-pointer"
                      style={{
                        backgroundColor: active ? 'var(--nagi-positive)' : 'transparent',
                        color: active ? '#FFFFFF' : 'var(--nagi-ink-secondary)',
                      }}
                    >
                      {c.id === 'down' ? (
                        <WallDownIcon size={11} />
                      ) : c.id === 'up' ? (
                        <WallUpIcon size={11} />
                      ) : (
                        <WallAutoIcon size={11} />
                      )}
                      <span>{c.labelZh}</span>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={handleToggleInteriorCutaway}
                className="w-full px-2.5 py-1 rounded-xl text-[11px] font-bold flex items-center justify-between cursor-pointer"
                style={{
                  backgroundColor: effectiveInteriorCutaway ? 'var(--nagi-accent-soft)' : 'rgba(15,23,42,0.04)',
                  color: effectiveInteriorCutaway ? 'var(--nagi-accent)' : 'var(--nagi-ink-secondary)',
                }}
              >
                <span className="flex items-center gap-1">
                  <WallPartitionIcon size={12} />
                  <span>隔間剖面</span>
                </span>
                <span>{effectiveInteriorCutaway ? '開' : '關'}</span>
              </button>

              <div className="h-[1px] bg-slate-900/8" />

              <div className="space-y-1">
                {HOME_LOFT_PRESETS.map((pr) => {
                  const active = presetId === pr.id;
                  return (
                    <button
                      key={pr.id}
                      type="button"
                      data-preset-id={pr.id}
                      onClick={() => {
                        ctrl.applyPreset(pr.id);
                        setOpenPopover(null);
                      }}
                      className="w-full px-2.5 py-1.5 rounded-xl text-[11.5px] font-bold flex items-center justify-between cursor-pointer transition"
                      style={{
                        backgroundColor: active ? 'var(--nagi-accent)' : 'transparent',
                        color: active ? '#FFFFFF' : 'var(--nagi-ink)',
                      }}
                    >
                      <span>{pr.labelZh}</span>
                      {active && <ConfirmCheckIcon size={12} />}
                    </button>
                  );
                })}
                <button
                  type="button"
                  data-preset-reset="true"
                  onClick={() => {
                    ctrl.applyPreset('loft_standard');
                    setOpenPopover(null);
                  }}
                  className="w-full px-2.5 py-1 rounded-xl text-[11px] font-bold flex items-center gap-1.5 cursor-pointer hover:bg-slate-900/5"
                  style={{ color: 'var(--nagi-ink-secondary)' }}
                >
                  <ResetArcIcon size={12} />
                  <span>重置預設</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Requirement 1 & 3: Toolbar-Style Floating Confirmation Pill Above Selected Prop */}
      {ctrl.selectedProp && propPopoverPos && (
        <div
          data-prop-popover={ctrl.selectedProp.instanceId}
          className="pointer-events-auto absolute z-30 flex items-center gap-1 p-1 rounded-full border whitespace-nowrap"
          style={{
            left: propPopoverPos.left,
            top: propPopoverPos.top,
            transform: 'translate(-50%, -100%)',
            backgroundColor: 'var(--nagi-glass-strong-bg)',
            backdropFilter: 'blur(18px)',
            WebkitBackdropFilter: 'blur(18px)',
            borderColor: 'var(--nagi-glass-border)',
            boxShadow: 'var(--nagi-glass-shadow)',
          }}
        >
          <button
            type="button"
            data-action="rotate-prop"
            aria-label="旋轉"
            onClick={ctrl.handleRotateAction}
            className="w-8 h-8 rounded-full flex items-center justify-center cursor-pointer transition hover:bg-slate-900/6"
            style={{ color: 'var(--nagi-ink)' }}
          >
            <RotateCwIcon size={15} />
          </button>
          <button
            type="button"
            data-action="move-prop"
            aria-label="移動"
            onClick={ctrl.handleToggleMoveMode}
            className="w-8 h-8 rounded-full flex items-center justify-center cursor-pointer transition"
            style={{
              backgroundColor: ctrl.isMovingSelected ? 'var(--nagi-accent)' : 'transparent',
              color: ctrl.isMovingSelected ? '#FFFFFF' : 'var(--nagi-ink)',
            }}
          >
            <MoveDragIcon size={15} />
          </button>
          <button
            type="button"
            data-action="delete-prop"
            aria-label="移除"
            onClick={ctrl.handleDeleteSelectedProp}
            className="w-8 h-8 rounded-full flex items-center justify-center cursor-pointer transition hover:bg-slate-900/6"
            style={{ color: 'var(--nagi-alert)' }}
          >
            <TrashRemoveIcon size={15} />
          </button>
          <span className="w-[1px] h-4 bg-slate-900/12 mx-0.5 shrink-0" />
          <button
            type="button"
            data-action="cancel-prop"
            aria-label="取消"
            onClick={ctrl.handleCancelProp}
            className="w-8 h-8 rounded-full flex items-center justify-center cursor-pointer transition hover:bg-slate-900/6"
            style={{ color: 'var(--nagi-ink-secondary)' }}
          >
            <CancelCloseIcon size={14} />
          </button>
          <button
            type="button"
            data-action="confirm-prop"
            disabled={!ctrl.isSelectedPropValid}
            onClick={ctrl.handleConfirmProp}
            className="h-8 px-2.5 rounded-full flex items-center gap-1 text-[11.5px] font-extrabold text-white cursor-pointer transition active:scale-95 disabled:opacity-35 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
            style={{
              backgroundColor: ctrl.isSelectedPropValid ? 'var(--nagi-positive)' : 'var(--nagi-alert)',
            }}
          >
            <ConfirmCheckIcon size={13} />
            <span>確認</span>
          </button>
        </div>
      )}

      {/* Requirement 2: Selectable Door / Window Confirmation Toolbar */}
      {ctrl.selectedOpeningMeta && openingPopoverPos && (
        <div
          data-opening-popover={ctrl.selectedOpeningMeta.openingId}
          className="pointer-events-auto absolute z-30 flex items-center gap-1 p-1 rounded-full border whitespace-nowrap"
          style={{
            left: openingPopoverPos.left,
            top: openingPopoverPos.top,
            transform: 'translate(-50%, -100%)',
            backgroundColor: 'var(--nagi-glass-strong-bg)',
            backdropFilter: 'blur(18px)',
            WebkitBackdropFilter: 'blur(18px)',
            borderColor: 'var(--nagi-glass-border)',
            boxShadow: 'var(--nagi-glass-shadow)',
          }}
        >
          <button
            type="button"
            data-action="toggle-opening-kind"
            onClick={ctrl.handleToggleOpeningKind}
            className="h-8 px-2.5 rounded-full flex items-center gap-1 text-[11.5px] font-bold cursor-pointer transition hover:bg-slate-900/6 whitespace-nowrap shrink-0"
            style={{ color: 'var(--nagi-ink)' }}
          >
            <SwapOpeningIcon size={13} />
            <span>{ctrl.selectedOpeningMeta.kind === 'door' ? '轉窗' : '轉門'}</span>
          </button>
          <button
            type="button"
            data-action="toggle-opening-span"
            disabled={!ctrl.selectedOpeningMeta.canToggleSpan}
            onClick={ctrl.handleToggleOpeningSpan}
            className="h-8 px-2 rounded-full flex items-center gap-0.5 text-[11px] font-bold cursor-pointer transition hover:bg-slate-900/6 disabled:opacity-35 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
            style={{ color: 'var(--nagi-accent)' }}
          >
            <span>{ctrl.selectedOpeningMeta.span === 2 ? '縮1格' : '擴2格'}</span>
          </button>
          <button
            type="button"
            data-action="delete-opening"
            aria-label="移除門窗"
            onClick={ctrl.handleDeleteSelectedOpening}
            className="w-8 h-8 rounded-full flex items-center justify-center cursor-pointer transition hover:bg-slate-900/6"
            style={{ color: 'var(--nagi-alert)' }}
          >
            <TrashRemoveIcon size={15} />
          </button>
          <span className="w-[1px] h-4 bg-slate-900/12 mx-0.5 shrink-0" />
          <button
            type="button"
            data-action="confirm-opening"
            onClick={ctrl.handleConfirmOpening}
            className="h-8 px-2.5 rounded-full flex items-center gap-1 text-[11.5px] font-extrabold text-white cursor-pointer transition active:scale-95 whitespace-nowrap shrink-0"
            style={{ backgroundColor: 'var(--nagi-positive)' }}
          >
            <ConfirmCheckIcon size={13} />
            <span>確認</span>
          </button>
        </div>
      )}

      {/* Requirement 4: Selected Room Toolbar (Material | Rename | Whole-Room Demolish | Confirm) */}
      {ctrl.selectedRoom && roomPopoverPos && (
        <div
          data-room-popover={ctrl.selectedRoom.id}
          className="pointer-events-auto absolute z-30 flex items-center gap-1 p-1 rounded-full border whitespace-nowrap"
          style={{
            left: roomPopoverPos.left,
            top: roomPopoverPos.top,
            transform: 'translate(-50%, -100%)',
            backgroundColor: 'var(--nagi-glass-strong-bg)',
            backdropFilter: 'blur(18px)',
            WebkitBackdropFilter: 'blur(18px)',
            borderColor: 'var(--nagi-glass-border)',
            boxShadow: 'var(--nagi-glass-shadow)',
          }}
        >
          <span className="pl-2 pr-1 text-[11px] font-extrabold whitespace-nowrap" style={{ color: 'var(--nagi-ink)' }}>
            {ctrl.selectedRoom.labelZh}
          </span>
          <button
            type="button"
            data-action="room-open-material"
            aria-label="換材質"
            onClick={() => ctrl.setActiveTab('material')}
            className="w-8 h-8 rounded-full flex items-center justify-center cursor-pointer transition hover:bg-slate-900/6"
            style={{ color: 'var(--nagi-accent)' }}
          >
            <PaintRollerIcon size={14} />
          </button>
          <button
            type="button"
            data-action="room-rename"
            aria-label="房間改名"
            onClick={() => {
              setOpenPopover('rooms');
              setEditingRoomSeed(ctrl.selectedRoom!.seedKey);
              setRenameDraft(ctrl.selectedRoom!.labelZh);
            }}
            className="w-8 h-8 rounded-full flex items-center justify-center cursor-pointer transition hover:bg-slate-900/6"
            style={{ color: 'var(--nagi-ink)' }}
          >
            <EditPencilIcon size={14} />
          </button>
          <button
            type="button"
            data-action="demolish-room"
            aria-label="拆除整間房"
            disabled={ctrl.rooms.length <= 1}
            onClick={ctrl.handleDemolishSelectedRoom}
            className="w-8 h-8 rounded-full flex items-center justify-center cursor-pointer transition disabled:opacity-30 hover:bg-slate-900/6"
            style={{ color: 'var(--nagi-alert)' }}
          >
            <TrashRemoveIcon size={15} />
          </button>
          <span className="w-[1px] h-4 bg-slate-900/12 mx-0.5 shrink-0" />
          <button
            type="button"
            data-action="confirm-room"
            onClick={ctrl.handleConfirmRoom}
            className="h-8 px-2.5 rounded-full flex items-center gap-1 text-[11.5px] font-extrabold text-white cursor-pointer transition active:scale-95 whitespace-nowrap shrink-0"
            style={{ backgroundColor: 'var(--nagi-positive)' }}
          >
            <ConfirmCheckIcon size={13} />
            <span>確認</span>
          </button>
        </div>
      )}

      {/* Requirement 1 & 4: Pending Room Carve Preview Confirmation Toolbar */}
      {ctrl.pendingRoomBox && pendingRoomPos && (
        <div
          data-pending-room-popover="true"
          className="pointer-events-auto absolute z-30 flex items-center gap-1 p-1 rounded-full border whitespace-nowrap"
          style={{
            left: pendingRoomPos.left,
            top: pendingRoomPos.top,
            transform: 'translate(-50%, -100%)',
            backgroundColor: 'var(--nagi-glass-strong-bg)',
            backdropFilter: 'blur(18px)',
            WebkitBackdropFilter: 'blur(18px)',
            borderColor: 'var(--nagi-glass-border)',
            boxShadow: 'var(--nagi-glass-shadow)',
          }}
        >
          <span className="pl-2 pr-1 text-[11.5px] font-extrabold tabular-nums whitespace-nowrap" style={{ color: 'var(--nagi-ink)' }}>
            {ctrl.pendingRoomBox[2] - ctrl.pendingRoomBox[0]}×{ctrl.pendingRoomBox[3] - ctrl.pendingRoomBox[1]}m
          </span>
          <button
            type="button"
            data-action="cancel-room-box"
            aria-label="取消新增房間"
            onClick={ctrl.handleCancelRoomBox}
            className="w-8 h-8 rounded-full flex items-center justify-center cursor-pointer transition hover:bg-slate-900/6"
            style={{ color: 'var(--nagi-ink-secondary)' }}
          >
            <CancelCloseIcon size={14} />
          </button>
          <button
            type="button"
            data-action="confirm-room-box"
            onClick={ctrl.handleConfirmRoomBox}
            className="h-8 px-2.5 rounded-full flex items-center gap-1 text-[11.5px] font-extrabold text-white cursor-pointer transition active:scale-95 whitespace-nowrap shrink-0"
            style={{ backgroundColor: 'var(--nagi-positive)' }}
          >
            <ConfirmCheckIcon size={13} />
            <span>建立</span>
          </button>
        </div>
      )}

      {/* Bottom 2-Tier Progressive Single-Focus Build Dock (`選取 | 房間 | 門窗 | 材質 | 家具`) */}
      <div className="pointer-events-none absolute bottom-3 left-3 right-3 z-30 flex flex-col gap-2">
        {/* Sims-Style Pure-Image Square Opening Variants (1m/2m Doors & Windows) + Fixed Right HUD */}
        {ctrl.activeTab === 'opening' && (
          <div
            data-build-substrip="opening"
            className="pointer-events-auto h-[132px] rounded-2xl p-2 border flex items-stretch gap-2.5"
            style={{
              backgroundColor: 'var(--nagi-glass-strong-bg)',
              backdropFilter: 'blur(var(--nagi-glass-blur))',
              WebkitBackdropFilter: 'blur(var(--nagi-glass-blur))',
              borderColor: 'var(--nagi-glass-border)',
              boxShadow: 'var(--nagi-glass-shadow)',
            }}
          >
            <div className="flex-1 min-w-0 grid grid-cols-3 gap-1.5 overflow-y-auto nagi-scroll pr-0.5 content-start">
              {OPENING_CATALOG.map((item) => {
                const isActive = ctrl.selectedOpeningPresetId === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-label={item.shortLabel}
                    data-opening-preset={item.id}
                    data-opening-kind={item.kind}
                    onClick={() => ctrl.setSelectedOpeningPresetId(item.id)}
                    className="aspect-square rounded-[11px] p-[2px] border cursor-pointer transition flex items-center justify-center hover:scale-[1.03]"
                    style={{
                      backgroundColor: isActive ? 'var(--nagi-card-selected)' : '#FFFFFF',
                      borderColor: isActive ? 'var(--nagi-positive)' : 'var(--nagi-glass-hairline)',
                      boxShadow: isActive ? '0 0 0 1.5px var(--nagi-positive)' : undefined,
                    }}
                  >
                    <OpeningPresetThumbSvg presetId={item.id} />
                  </button>
                );
              })}
            </div>

            <div
              data-opening-hud="true"
              className="w-[136px] shrink-0 pl-2.5 border-l border-slate-900/8 flex flex-col justify-between py-0.5"
            >
              <div className="space-y-1">
                <div className="text-[12px] font-extrabold truncate" style={{ color: 'var(--nagi-ink)' }}>
                  {activeOpeningMeta.shortLabel}
                </div>
                <div className="text-[10.5px] font-extrabold tabular-nums" style={{ color: 'var(--nagi-positive)' }}>
                  {activeOpeningMeta.costLabel}
                </div>
                <p className="text-[10px] font-medium leading-[1.35] line-clamp-3" style={{ color: 'var(--nagi-ink-secondary)' }}>
                  {activeOpeningMeta.descZh}
                </p>
              </div>
              <div
                className="h-6 px-2 rounded-lg text-[10px] font-bold flex items-center justify-center whitespace-nowrap"
                style={{
                  backgroundColor: 'var(--nagi-accent-soft)',
                  color: 'var(--nagi-accent)',
                }}
              >
                點牆面置入 · {activeOpeningMeta.span}格寬
              </div>
            </div>
          </div>
        )}

        {/* Sims-Style Pure-Image Square Texture Grid + Fixed Right Cost/Description HUD */}
        {ctrl.activeTab === 'material' && (
          <div
            data-build-substrip="material"
            className="pointer-events-auto h-[138px] rounded-2xl p-2 border flex items-stretch gap-2.5"
            style={{
              backgroundColor: 'var(--nagi-glass-strong-bg)',
              backdropFilter: 'blur(var(--nagi-glass-blur))',
              WebkitBackdropFilter: 'blur(var(--nagi-glass-blur))',
              borderColor: 'var(--nagi-glass-border)',
              boxShadow: 'var(--nagi-glass-shadow)',
            }}
          >
            <div className="flex-1 min-w-0 flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-1.5">
                <div className="flex items-center p-0.5 rounded-xl bg-slate-900/6">
                  {(['wall', 'floor'] as const).map((target) => {
                    const on = ctrl.materialTarget === target;
                    return (
                      <button
                        key={target}
                        type="button"
                        data-material-target={target}
                        onClick={() => ctrl.setMaterialTarget(target)}
                        className="px-2.5 py-0.5 rounded-lg text-[10.5px] font-bold cursor-pointer transition"
                        style={{
                          backgroundColor: on ? '#FFFFFF' : 'transparent',
                          color: on ? 'var(--nagi-ink)' : 'var(--nagi-ink-secondary)',
                        }}
                      >
                        {target === 'wall' ? '牆面' : '地板'}
                      </button>
                    );
                  })}
                </div>
                <span className="text-[10px] font-bold truncate" style={{ color: 'var(--nagi-ink-muted)' }}>
                  {materialTargetRoom?.labelZh ?? '點地板套用'}
                </span>
              </div>

              <div className="grid grid-cols-4 gap-1.5 overflow-y-auto nagi-scroll pr-0.5 flex-1">
                {ctrl.materialTarget === 'wall'
                  ? WALL_SWATCHES.map((sw) => {
                      const active = ctrl.paintWallMat === sw.id;
                      return (
                        <button
                          key={sw.id}
                          type="button"
                          aria-label={sw.labelZh}
                          data-wall-swatch={sw.id}
                          onClick={() => ctrl.setPaintWallMat(sw.id)}
                          className="relative aspect-square rounded-[11px] p-[2px] border cursor-pointer transition hover:scale-[1.03]"
                          style={{
                            backgroundColor: '#FFFFFF',
                            borderColor: active ? 'var(--nagi-accent)' : 'var(--nagi-glass-hairline)',
                            boxShadow: active ? '0 0 0 1.5px var(--nagi-accent)' : undefined,
                          }}
                        >
                          <SwatchTextureSquareSvg hex={sw.hex} accentHex={sw.accentHex} patternKind={sw.patternKind} />
                        </button>
                      );
                    })
                  : FLOOR_SWATCHES.map((sw) => {
                      const active = ctrl.paintFloorMat === sw.id;
                      return (
                        <button
                          key={sw.id}
                          type="button"
                          aria-label={sw.labelZh}
                          data-floor-swatch={sw.id}
                          onClick={() => ctrl.setPaintFloorMat(sw.id)}
                          className="relative aspect-square rounded-[11px] p-[2px] border cursor-pointer transition hover:scale-[1.03]"
                          style={{
                            backgroundColor: '#FFFFFF',
                            borderColor: active ? 'var(--nagi-positive)' : 'var(--nagi-glass-hairline)',
                            boxShadow: active ? '0 0 0 1.5px var(--nagi-positive)' : undefined,
                          }}
                        >
                          <SwatchTextureSquareSvg hex={sw.hex} accentHex={sw.accentHex} patternKind={sw.patternKind} />
                        </button>
                      );
                    })}
              </div>
            </div>

            <div
              data-material-hud="true"
              className="w-[132px] shrink-0 pl-2.5 border-l border-slate-900/8 flex flex-col justify-between py-0.5"
            >
              <div className="space-y-1">
                <div className="text-[12px] font-extrabold truncate" style={{ color: 'var(--nagi-ink)' }}>
                  {activeSwatch.labelZh}
                </div>
                <div className="text-[10.5px] font-extrabold tabular-nums" style={{ color: 'var(--nagi-positive)' }}>
                  {activeSwatch.costLabel}
                </div>
                <p className="text-[10px] font-medium leading-[1.35] line-clamp-3" style={{ color: 'var(--nagi-ink-secondary)' }}>
                  {activeSwatch.descZh}
                </p>
              </div>
              <button
                type="button"
                data-action="apply-material-room"
                disabled={!materialTargetRoom}
                onClick={() => ctrl.handleApplyMaterialToRoom()}
                className="h-7 px-2 rounded-xl text-[11px] font-extrabold text-white cursor-pointer transition active:scale-95 disabled:opacity-40"
                style={{ backgroundColor: ctrl.materialTarget === 'wall' ? 'var(--nagi-accent)' : 'var(--nagi-positive)' }}
              >
                套用至{materialTargetRoom?.labelZh.slice(0, 3) ?? '房間'}
              </button>
            </div>
          </div>
        )}

        {/* Matching Sims-Style Square Prop Grid + Fixed Right Cost/Description HUD */}
        {ctrl.activeTab === 'furniture' && (
          <div
            data-build-substrip="furniture"
            className="pointer-events-auto h-[132px] rounded-2xl p-2 border flex items-stretch gap-2.5"
            style={{
              backgroundColor: 'var(--nagi-glass-strong-bg)',
              backdropFilter: 'blur(var(--nagi-glass-blur))',
              WebkitBackdropFilter: 'blur(var(--nagi-glass-blur))',
              borderColor: 'var(--nagi-glass-border)',
              boxShadow: 'var(--nagi-glass-shadow)',
            }}
          >
            <div className="flex-1 min-w-0 grid grid-cols-3 gap-1.5 overflow-y-auto nagi-scroll pr-0.5 content-start">
              {BUILD_CATALOG.map((item) => {
                const yawShow = ctrl.selectedCatalogId === item.catalogId ? ctrl.selectedYawDeg : 0;
                const thumbMeta = resolveSpriteMeta(item.catalogId, yawShow);
                const isActive = ctrl.selectedCatalogId === item.catalogId;
                const shortLabel = SHORT_PROP_META[item.catalogId]?.shortLabel ?? item.labelZh.slice(0, 4);
                return (
                  <button
                    key={item.catalogId}
                    type="button"
                    aria-label={shortLabel}
                    data-catalog-id={item.catalogId}
                    onClick={() => ctrl.handleSelectCatalogItem(item.catalogId)}
                    className="aspect-square rounded-[11px] p-1 border cursor-pointer transition flex items-center justify-center"
                    style={{
                      backgroundColor: isActive ? 'var(--nagi-card-selected)' : '#FFFFFF',
                      borderColor: isActive ? 'var(--nagi-accent)' : 'var(--nagi-glass-hairline)',
                      boxShadow: isActive ? '0 0 0 1.5px var(--nagi-accent)' : undefined,
                    }}
                  >
                    {thumbMeta && (
                      <img
                        src={thumbMeta.urls.colorUrl}
                        alt={shortLabel}
                        className="w-full h-full object-contain rounded-lg"
                        style={{ backgroundColor: 'var(--nagi-card-subtle)' }}
                      />
                    )}
                  </button>
                );
              })}
            </div>

            <div
              data-furniture-hud="true"
              className="w-[136px] shrink-0 pl-2.5 border-l border-slate-900/8 flex flex-col justify-between py-0.5"
            >
              <div className="space-y-1">
                <div className="text-[12px] font-extrabold truncate" style={{ color: 'var(--nagi-ink)' }}>
                  {activeCatalogMeta.shortLabel}
                </div>
                <div className="text-[10.5px] font-extrabold tabular-nums" style={{ color: 'var(--nagi-positive)' }}>
                  {activeCatalogMeta.costLabel}
                </div>
                <p className="text-[10px] font-medium leading-[1.35] line-clamp-3" style={{ color: 'var(--nagi-ink-secondary)' }}>
                  {activeCatalogMeta.descZh}
                </p>
              </div>
              <button
                type="button"
                data-action="rotate-preview-prop"
                onClick={ctrl.handleRotateAction}
                className="h-7 px-2 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer text-white transition active:scale-95"
                style={{ backgroundColor: 'var(--nagi-accent)' }}
              >
                <RotateCwIcon size={12} />
                <span>朝向 {ctrl.selectedYawDeg}°</span>
              </button>
            </div>
          </div>
        )}

        {/* Permanent 5-Category Capsule Dock */}
        <div
          data-build-main-dock="true"
          className="pointer-events-auto h-11 rounded-[22px] p-1 border grid grid-cols-5 gap-1"
          style={{
            backgroundColor: 'var(--nagi-glass-strong-bg)',
            backdropFilter: 'blur(var(--nagi-glass-blur))',
            WebkitBackdropFilter: 'blur(var(--nagi-glass-blur))',
            borderColor: 'var(--nagi-glass-border)',
            boxShadow: 'var(--nagi-glass-shadow)',
          }}
        >
          {MAIN_TABS.map((t) => {
            const active = ctrl.activeTab === t.id;
            const icon =
              t.id === 'select' ? (
                <SelectCursorIcon size={13} />
              ) : t.id === 'room' ? (
                <RoomRectIcon size={13} />
              ) : t.id === 'opening' ? (
                <OpeningDoorWindowIcon size={13} />
              ) : t.id === 'material' ? (
                <PaintRollerIcon size={13} />
              ) : (
                <ChairPropIcon size={13} />
              );
            return (
              <button
                key={t.id}
                type="button"
                data-build-tab={t.id}
                onClick={() => ctrl.setActiveTab(t.id)}
                className="h-full rounded-[17px] text-[11px] font-bold flex items-center justify-center gap-0.5 cursor-pointer transition whitespace-nowrap"
                style={{
                  backgroundColor: active ? 'var(--nagi-accent)' : 'transparent',
                  color: active ? '#FFFFFF' : 'var(--nagi-ink-secondary)',
                }}
              >
                {icon}
                <span>{t.labelZh}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

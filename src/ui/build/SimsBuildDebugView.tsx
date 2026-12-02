import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
} from 'react';
import {
  BUILD_CATALOG,
  canPlacePropAt,
  cellKey,
  DEFAULT_BUILD_SHADING,
  detectRoomsAndMaterials,
  fillEnclosedFloorCells,
  FLOOR_SWATCHES,
  resolveCenteredOpeningPair,
  resolveEffectiveGridBounds,
  resolveSpriteMeta,
  TIME_PRESET_LIGHTING,
  WALL_SWATCHES,
  wallId,
  type BuildDebugViewMode,
  type BuildShadingSettings,
  type BuildToolKind,
  type FloorMatId,
  type PlacedBuildProp,
  type SimsBuildState,
  type TimeOfDayPreset,
  type WallCutawayMode,
  type WallMatId,
  type WallSegmentSpec,
} from './buildModeTypes.ts';
import { createHomeLoftPresetState, type HomeLoftPresetId } from './homeLoftPresets.ts';
import {
  WebglSimsBuildCanvas,
  type BuildCameraState,
  type BuildOverlayCursor,
  type WallDragSegment,
} from './WebglSimsBuildCanvas.tsx';
import { ChevronLeftIcon, CloseIcon } from '../primitives/VectorIcons.tsx';
import {
  CancelCloseIcon,
  ConfirmCheckIcon,
  DemolishHammerIcon,
  DoorPaneIcon,
  MoonNightIcon,
  MoveDragIcon,
  OpeningDoorWindowIcon,
  PaintRollerIcon,
  ResetArcIcon,
  RoomRectIcon,
  RotateCwIcon,
  SelectCursorIcon,
  ChairPropIcon,
  SlidersTuneIcon,
  SunNoonIcon,
  SunriseIcon,
  SunsetIcon,
  TrashRemoveIcon,
  WallAutoIcon,
  WallDownIcon,
  WallLineIcon,
  WallPartitionIcon,
  WallUpIcon,
  WindowPaneIcon,
} from './buildModeIcons.tsx';

export interface SimsBuildDebugViewProps {
  onBackToWorkbench: () => void;
}

const TOOL_TABS: ReadonlyArray<{ id: BuildToolKind; labelZh: string }> = [
  { id: 'select', labelZh: '選取' },
  { id: 'place_prop', labelZh: '擺家具' },
  { id: 'draw_room', labelZh: '拉房間' },
  { id: 'draw_wall', labelZh: '畫牆' },
  { id: 'opening', labelZh: '門窗' },
  { id: 'demolish', labelZh: '拆除' },
  { id: 'room_paint', labelZh: '換材質' },
];

function renderToolIcon(id: BuildToolKind): ReactElement {
  switch (id) {
    case 'select':
      return <SelectCursorIcon size={14} />;
    case 'place_prop':
      return <ChairPropIcon size={14} />;
    case 'draw_room':
      return <RoomRectIcon size={14} />;
    case 'draw_wall':
      return <WallLineIcon size={14} />;
    case 'opening':
      return <OpeningDoorWindowIcon size={14} />;
    case 'demolish':
      return <DemolishHammerIcon size={14} />;
    case 'room_paint':
      return <PaintRollerIcon size={14} />;
  }
}

function renderCutawayIcon(id: WallCutawayMode): ReactElement {
  switch (id) {
    case 'down':
      return <WallDownIcon size={14} />;
    case 'auto':
      return <WallAutoIcon size={14} />;
    case 'up':
      return <WallUpIcon size={14} />;
  }
}

function renderTimeIcon(id: TimeOfDayPreset): ReactElement {
  switch (id) {
    case 'morning':
      return <SunriseIcon size={14} />;
    case 'noon':
      return <SunNoonIcon size={14} />;
    case 'sunset':
      return <SunsetIcon size={14} />;
    case 'night':
      return <MoonNightIcon size={14} />;
  }
}

const CUTAWAY_TABS: ReadonlyArray<{ id: WallCutawayMode; labelZh: string }> = [
  { id: 'down', labelZh: '全降' },
  { id: 'auto', labelZh: '自動' },
  { id: 'up', labelZh: '全升' },
];

const TIME_TABS: ReadonlyArray<{ id: TimeOfDayPreset; labelZh: string }> = [
  { id: 'morning', labelZh: '晨光' },
  { id: 'noon', labelZh: '正午' },
  { id: 'sunset', labelZh: '夕照' },
  { id: 'night', labelZh: '夜間' },
];

const DEBUG_TABS: ReadonlyArray<{ id: BuildDebugViewMode; labelZh: string }> = [
  { id: 'final', labelZh: '實景' },
  { id: 'normals', labelZh: '法線' },
  { id: 'shadow', labelZh: '陰影' },
  { id: 'sdf_rim', labelZh: 'SDF' },
];

const DEBUG_PRESET_TABS: ReadonlyArray<{
  id: HomeLoftPresetId;
  labelZh: string;
  orthoHalfH: number;
}> = [
  { id: 'v2_salon_s', labelZh: 'S 沙龍', orthoHalfH: 8.8 },
  { id: 'v2_lounge_m', labelZh: 'M 酒廊', orthoHalfH: 12.4 },
  { id: 'v2_sento_l', labelZh: 'L 錢湯', orthoHalfH: 15.6 },
  { id: 'v2_pool_club_l', labelZh: 'L 泳池', orthoHalfH: 15.6 },
  { id: 'v2_gym_m', labelZh: 'M 重訓', orthoHalfH: 12.4 },
];

export function SimsBuildDebugView({
  onBackToWorkbench,
}: SimsBuildDebugViewProps): ReactElement {
  const [activePresetId, setActivePresetId] = useState<HomeLoftPresetId>('v2_salon_s');
  const [buildState, setBuildState] = useState<SimsBuildState>(() => createHomeLoftPresetState('v2_salon_s'));
  const [settings, setSettings] = useState<BuildShadingSettings>(DEFAULT_BUILD_SHADING);
  const [activeTool, setActiveTool] = useState<BuildToolKind>('select');
  const [openingKind, setOpeningKind] = useState<'door' | 'window'>('window');
  const [selectedCatalogId, setSelectedCatalogId] = useState<string>(BUILD_CATALOG[0]?.catalogId ?? '');
  const [selectedYawDeg, setSelectedYawDeg] = useState<0 | 90 | 180 | 270>(0);
  const [selectedPropId, setSelectedPropId] = useState<string | null>(null);
  const [isMovingSelected, setIsMovingSelected] = useState<boolean>(false);
  const [selectedRoomSeed, setSelectedRoomSeed] = useState<string>('-7,-5');
  const [paintWallMat, setPaintWallMat] = useState<WallMatId>('oat_plaster');
  const [paintFloorMat, setPaintFloorMat] = useState<FloorMatId>('natural_oak');
  const [tunerOpen, setTunerOpen] = useState<boolean>(true);
  const [camera, setCamera] = useState<BuildCameraState>({
    panX: 0.0,
    panZ: -0.4,
    orthoHalfH: 9.2,
  });

  const stageHostRef = useRef<HTMLDivElement | null>(null);
  const [stageSize, setStageSize] = useState<{ w: number; h: number }>({ w: 1440, h: 900 });
  const pendingSnapshotRef = useRef<{
    instanceId: string;
    isNew: boolean;
    wx: number;
    wz: number;
    yawDeg: 0 | 90 | 180 | 270;
  } | null>(null);

  useEffect(() => {
    const el = stageHostRef.current;
    if (!el) return;
    const updateSize = () => {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        setStageSize({ w: r.width, h: r.height });
      }
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const [hoverCursor, setHoverCursor] = useState<BuildOverlayCursor | null>(null);
  const [roomDragBox, setRoomDragBox] = useState<readonly [number, number, number, number] | null>(null);
  const [wallDragLines, setWallDragLines] = useState<ReadonlyArray<WallDragSegment>>([]);

  const dragStartRef = useRef<{
    kind: 'room' | 'wall' | 'move_prop' | null;
    gx: number;
    gz: number;
    vx?: number;
    vz?: number;
    straightOnly?: boolean;
    fallbackEdge?: { axis: 'x' | 'z'; c: number; s: number };
    propId?: string;
    origWx?: number;
    origWz?: number;
  }>({ kind: null, gx: 0, gz: 0 });
  const propSeqRef = useRef<number>(10);

  const { rooms, cellToRoom } = useMemo(() => detectRoomsAndMaterials(buildState), [buildState]);

  const activeRoom = useMemo(
    () => rooms.find((r) => r.seedKey === selectedRoomSeed) ?? rooms[0] ?? null,
    [rooms, selectedRoomSeed]
  );

  const selectedProp = useMemo(
    () => buildState.props.find((p) => p.instanceId === selectedPropId) ?? null,
    [buildState.props, selectedPropId]
  );

  const handleRotateAction = useCallback(() => {
    if (activeTool === 'select' && selectedProp) {
      const nextYaw = (((selectedProp.yawDeg + 90) % 360) as 0 | 90 | 180 | 270);
      setBuildState((prev) => ({
        ...prev,
        props: prev.props.map((p) =>
          p.instanceId === selectedProp.instanceId ? { ...p, yawDeg: nextYaw } : p
        ),
      }));
    } else {
      setSelectedYawDeg((y) => (((y + 90) % 360) as 0 | 90 | 180 | 270));
    }
  }, [activeTool, selectedProp]);

  const handleDeleteSelectedProp = useCallback(() => {
    if (!selectedPropId) return;
    setBuildState((prev) => ({
      ...prev,
      props: prev.props.filter((p) => p.instanceId !== selectedPropId),
    }));
    pendingSnapshotRef.current = null;
    setIsMovingSelected(false);
    setSelectedPropId(null);
  }, [selectedPropId]);

  const handleConfirmProp = useCallback(() => {
    if (
      selectedProp &&
      !canPlacePropAt(buildState, selectedProp.catalogId, selectedProp.yawDeg, selectedProp.wx, selectedProp.wz, selectedProp.instanceId)
    ) {
      return;
    }
    pendingSnapshotRef.current = null;
    setIsMovingSelected(false);
    setSelectedPropId(null);
  }, [buildState, selectedProp]);

  const handleCancelProp = useCallback(() => {
    const snap = pendingSnapshotRef.current;
    if (snap && snap.instanceId === selectedPropId) {
      if (snap.isNew) {
        setBuildState((prev) => ({
          ...prev,
          props: prev.props.filter((p) => p.instanceId !== snap.instanceId),
        }));
      } else {
        setBuildState((prev) => ({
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
  }, [selectedPropId]);

  const handleToggleMoveMode = useCallback(() => {
    if (!selectedPropId) return;
    setIsMovingSelected((v) => !v);
  }, [selectedPropId]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        handleRotateAction();
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        handleDeleteSelectedProp();
      } else if (e.key === 'Escape') {
        dragStartRef.current = { kind: null, gx: 0, gz: 0 };
        setRoomDragBox(null);
        setWallDragLines([]);
        setActiveTool('select');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleRotateAction, handleDeleteSelectedProp]);

  const hitTestProp = useCallback(
    (wx: number, wz: number): PlacedBuildProp | null => {
      const hits: PlacedBuildProp[] = [];
      for (const p of buildState.props) {
        const meta = resolveSpriteMeta(p.catalogId, p.yawDeg);
        if (!meta) continue;
        const hx = meta.sizeX_m * 0.52;
        const hz = meta.sizeZ_m * 0.52;
        if (wx >= p.wx - hx && wx <= p.wx + hx && wz >= p.wz - hz && wz <= p.wz + hz) {
          hits.push(p);
        }
      }
      if (hits.length === 0) return null;
      hits.sort((a, b) => b.wx + b.wz - (a.wx + a.wz));
      return hits[0];
    },
    [buildState.props]
  );

  const applyRoomPaint = useCallback(
    (roomSeedKey: string, patch: Partial<{ wallMatId: WallMatId; floorMatId: FloorMatId }>) => {
      setBuildState((prev) => {
        const cur = prev.roomStylesBySeed[roomSeedKey] ?? {
          wallMatId: paintWallMat,
          floorMatId: paintFloorMat,
        };
        return {
          ...prev,
          roomStylesBySeed: {
            ...prev.roomStylesBySeed,
            [roomSeedKey]: { ...cur, ...patch },
          },
        };
      });
    },
    [paintWallMat, paintFloorMat]
  );

  const handlePointerDown = useCallback(
    (cursor: BuildOverlayCursor, button: number, shiftKey: boolean) => {
      if (button !== 0) return;
      if (activeTool === 'select') {
        if (isMovingSelected && selectedPropId) {
          setIsMovingSelected(false);
          return;
        }
        const hit = hitTestProp(cursor.wx, cursor.wz);
        if (hit) {
          if (pendingSnapshotRef.current?.instanceId !== hit.instanceId) {
            pendingSnapshotRef.current = {
              instanceId: hit.instanceId,
              isNew: false,
              wx: hit.wx,
              wz: hit.wz,
              yawDeg: hit.yawDeg,
            };
          }
          setSelectedPropId(hit.instanceId);
          setIsMovingSelected(false);
          dragStartRef.current = {
            kind: 'move_prop',
            gx: cursor.gx,
            gz: cursor.gz,
            propId: hit.instanceId,
            origWx: hit.wx,
            origWz: hit.wz,
          };
        } else {
          pendingSnapshotRef.current = null;
          setIsMovingSelected(false);
          setSelectedPropId(null);
          const rm = cellToRoom.get(cellKey(cursor.gx, cursor.gz));
          if (rm) setSelectedRoomSeed(rm.seedKey);
        }
        return;
      }

      if (activeTool === 'place_prop') {
        const snx = Math.round(cursor.wx * 2) * 0.5;
        const snz = Math.round(cursor.wz * 2) * 0.5;
        if (canPlacePropAt(buildState, selectedCatalogId, selectedYawDeg, snx, snz)) {
          propSeqRef.current += 1;
          const id = `prop_${propSeqRef.current}`;
          setBuildState((prev) => ({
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
          setActiveTool('select');
        }
        return;
      }

      if (activeTool === 'draw_room') {
        const b = resolveEffectiveGridBounds(buildState);
        const gx = Math.max(b.minX, Math.min(b.maxX - 1, cursor.gx));
        const gz = Math.max(b.minZ, Math.min(b.maxZ - 1, cursor.gz));
        dragStartRef.current = { kind: 'room', gx, gz };
        setRoomDragBox([gx, gz, gx + 1, gz + 1]);
        return;
      }

      if (activeTool === 'draw_wall') {
        const b = resolveEffectiveGridBounds(buildState);
        dragStartRef.current = {
          kind: 'wall',
          gx: cursor.gx,
          gz: cursor.gz,
          vx: cursor.vx,
          vz: cursor.vz,
          straightOnly: shiftKey,
          fallbackEdge: cursor.edge,
        };
        if (cursor.edge) {
          const { axis, c, s } = cursor.edge;
          const cMax = axis === 'x' ? b.maxX : b.maxZ;
          const cMin = axis === 'x' ? b.minX : b.minZ;
          const sMax = axis === 'x' ? b.maxZ : b.maxX;
          const sMin = axis === 'x' ? b.minZ : b.minX;
          if (c >= cMin && c <= cMax && s >= sMin && s < sMax) {
            setWallDragLines([{ axis, c, s0: s, s1: s + 1 }]);
          }
        }
        return;
      }

      if (activeTool === 'opening') {
        const hit = cursor.wallHit;
        if (!hit) return;
        setBuildState((prev) => {
          const s0 = resolveCenteredOpeningPair(prev.walls, hit.axis, hit.c, hit.along);
          if (s0 === null) return prev;
          const nextWalls = { ...prev.walls };
          const w0 = nextWalls[wallId(hit.axis, hit.c, s0)];
          const w1 = nextWalls[wallId(hit.axis, hit.c, s0 + 1)];
          if (!w0 || !w1) return prev;
          const oid = `${openingKind}_${Date.now()}`;
          nextWalls[w0.id] = { ...w0, kind: openingKind, openingId: oid, openingPart: 0 };
          nextWalls[w1.id] = { ...w1, kind: openingKind, openingId: oid, openingPart: 1 };
          return { ...prev, walls: nextWalls };
        });
        return;
      }

      if (activeTool === 'demolish') {
        const hit = hitTestProp(cursor.wx, cursor.wz);
        if (hit) {
          setBuildState((prev) => ({
            ...prev,
            props: prev.props.filter((p) => p.instanceId !== hit.instanceId),
          }));
          if (selectedPropId === hit.instanceId) setSelectedPropId(null);
          return;
        }
        if (cursor.wallHit) {
          const wh = cursor.wallHit;
          const wid = wallId(wh.axis, wh.c, wh.s);
          if (buildState.walls[wid]) {
            setBuildState((prev) => {
              const nextWalls = { ...prev.walls };
              const target = nextWalls[wid];
              if (!target) return prev;
              if (target.kind !== 'solid') {
                const oid = target.openingId;
                for (const k of Object.keys(nextWalls)) {
                  if (k === wid || (oid && nextWalls[k].openingId === oid)) {
                    nextWalls[k] = {
                      ...nextWalls[k],
                      kind: 'solid',
                      openingId: undefined,
                      openingPart: undefined,
                    };
                  }
                }
              } else {
                delete nextWalls[wid];
              }
              return { ...prev, walls: nextWalls };
            });
            return;
          }
        }
        const ck = cellKey(cursor.gx, cursor.gz);
        if (buildState.floorCells.has(ck)) {
          setBuildState((prev) => {
            const nextCells = new Set(prev.floorCells);
            nextCells.delete(ck);
            return { ...prev, floorCells: nextCells };
          });
        }
        return;
      }

      if (activeTool === 'room_paint') {
        const rm = cellToRoom.get(cellKey(cursor.gx, cursor.gz));
        if (rm) {
          setSelectedRoomSeed(rm.seedKey);
          applyRoomPaint(rm.seedKey, { wallMatId: paintWallMat, floorMatId: paintFloorMat });
        }
      }
    },
    [
      activeTool,
      hitTestProp,
      cellToRoom,
      buildState,
      selectedCatalogId,
      selectedYawDeg,
      openingKind,
      selectedPropId,
      paintWallMat,
      paintFloorMat,
      applyRoomPaint,
      isMovingSelected,
    ]
  );

  const handlePointerMove = useCallback(
    (cursor: BuildOverlayCursor | null) => {
      setHoverCursor(cursor);
      if (!cursor) return;
      if (activeTool === 'select' && isMovingSelected && selectedPropId) {
        const snx = Math.round(cursor.wx * 2) * 0.5;
        const snz = Math.round(cursor.wz * 2) * 0.5;
        setBuildState((prev) => {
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
        const b = resolveEffectiveGridBounds(buildState);
        const gx = Math.max(b.minX, Math.min(b.maxX - 1, cursor.gx));
        const gz = Math.max(b.minZ, Math.min(b.maxZ - 1, cursor.gz));
        setRoomDragBox([Math.min(d.gx, gx), Math.min(d.gz, gz), Math.max(d.gx, gx) + 1, Math.max(d.gz, gz) + 1]);
      } else if (d.kind === 'wall' && d.vx !== undefined && d.vz !== undefined) {
        const dx = cursor.vx - d.vx;
        const dz = cursor.vz - d.vz;
        if (dx === 0 && dz === 0) {
          if (d.fallbackEdge) {
            const b = resolveEffectiveGridBounds(buildState);
            const { axis, c, s } = d.fallbackEdge;
            const cMin = axis === 'x' ? b.minX : b.minZ;
            const cMax = axis === 'x' ? b.maxX : b.maxZ;
            const sMin = axis === 'x' ? b.minZ : b.minX;
            const sMax = axis === 'x' ? b.maxZ : b.maxX;
            if (c >= cMin && c <= cMax && s >= sMin && s < sMax) {
              setWallDragLines([{ axis, c, s0: s, s1: s + 1 }]);
            }
          } else {
            setWallDragLines([]);
          }
          return;
        }
        const segs: WallDragSegment[] = [];
        if (d.straightOnly || dx === 0 || dz === 0) {
          if (Math.abs(dx) >= Math.abs(dz)) {
            segs.push({ axis: 'z', c: d.vz, s0: Math.min(d.vx, cursor.vx), s1: Math.max(d.vx, cursor.vx) });
          } else {
            segs.push({ axis: 'x', c: d.vx, s0: Math.min(d.vz, cursor.vz), s1: Math.max(d.vz, cursor.vz) });
          }
        } else if (Math.abs(dx) >= Math.abs(dz)) {
          // L-shaped wall: horizontal X leg first, then vertical Z corner leg
          segs.push({ axis: 'z', c: d.vz, s0: Math.min(d.vx, cursor.vx), s1: Math.max(d.vx, cursor.vx) });
          segs.push({ axis: 'x', c: cursor.vx, s0: Math.min(d.vz, cursor.vz), s1: Math.max(d.vz, cursor.vz) });
        } else {
          // L-shaped wall: vertical Z leg first, then horizontal X corner leg
          segs.push({ axis: 'x', c: d.vx, s0: Math.min(d.vz, cursor.vz), s1: Math.max(d.vz, cursor.vz) });
          segs.push({ axis: 'z', c: cursor.vz, s0: Math.min(d.vx, cursor.vx), s1: Math.max(d.vx, cursor.vx) });
        }
        setWallDragLines(segs);
      } else if (d.kind === 'move_prop' && d.propId) {
        const snx = Math.round(cursor.wx * 2) * 0.5;
        const snz = Math.round(cursor.wz * 2) * 0.5;
        setBuildState((prev) => {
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
    [activeTool, isMovingSelected, selectedPropId]
  );

  const handlePointerUp = useCallback(() => {
    const d = dragStartRef.current;
    if (d.kind === 'room' && roomDragBox) {
      const [x0, z0, x1, z1] = roomDragBox;
      setBuildState((prev) => {
        const nextCells = new Set(prev.floorCells);
        const nextWalls: Record<string, WallSegmentSpec> = { ...prev.walls };
        for (let gx = x0; gx < x1; gx++) {
          for (let gz = z0; gz < z1; gz++) {
            nextCells.add(cellKey(gx, gz));
            // Clear interior walls inside the newly drawn room footprint
            if (gx > x0) delete nextWalls[wallId('x', gx, gz)];
            if (gz > z0) delete nextWalls[wallId('z', gz, gx)];
          }
        }
        const addEdgeIfMissing = (axis: 'x' | 'z', c: number, s: number) => {
          const id = wallId(axis, c, s);
          if (!nextWalls[id]) nextWalls[id] = { id, axis, c, s, kind: 'solid' };
        };
        for (let gx = x0; gx < x1; gx++) {
          addEdgeIfMissing('z', z0, gx);
          addEdgeIfMissing('z', z1, gx);
        }
        for (let gz = z0; gz < z1; gz++) {
          addEdgeIfMissing('x', x0, gz);
          addEdgeIfMissing('x', x1, gz);
        }
        return { ...prev, floorCells: nextCells, walls: nextWalls };
      });
    } else if (d.kind === 'wall' && wallDragLines.length > 0) {
      setBuildState((prev) => {
        const nextWalls = { ...prev.walls };
        for (const seg of wallDragLines) {
          for (let s = seg.s0; s < seg.s1; s++) {
            const id = wallId(seg.axis, seg.c, s);
            nextWalls[id] = { id, axis: seg.axis, c: seg.c, s, kind: 'solid' };
          }
        }
        const nextCells = fillEnclosedFloorCells(prev.floorCells, nextWalls, resolveEffectiveGridBounds(prev));
        return { ...prev, floorCells: nextCells, walls: nextWalls };
      });
    }
    dragStartRef.current = { kind: null, gx: 0, gz: 0 };
    setRoomDragBox(null);
    setWallDragLines([]);
  }, [roomDragBox, wallDragLines]);

  const selectedPropPopoverPos = useMemo(() => {
    if (activeTool !== 'select' || !selectedProp) return null;
    const rx = selectedProp.wx - camera.panX;
    const ry = 1.45 - 0.8;
    const rz = selectedProp.wz - camera.panZ;
    const vx = 0.70710677 * rx - 0.70710677 * rz;
    const vy = -0.38864663 * rx + 0.8354087 * ry - 0.38864663 * rz;
    const aspect = stageSize.w / Math.max(1, stageSize.h);
    const sxPct = Math.max(12, Math.min(88, 50 + (vx / (camera.orthoHalfH * aspect)) * 50));
    const syPct = Math.max(15, Math.min(80, 50 - (vy / camera.orthoHalfH) * 50));
    return { sxPct, syPct };
  }, [activeTool, selectedProp, camera, stageSize]);

  return (
    <div ref={stageHostRef} className="relative h-dvh w-full overflow-hidden bg-[#DDE5E8] select-none">
      {/* Full-Bleed WebGL2 3D Architectural + 1.5x Pre-Baked Furniture Canvas (>80% viewport) */}
      <WebglSimsBuildCanvas
        buildState={buildState}
        cellToRoom={cellToRoom}
        settings={settings}
        activeTool={activeTool}
        openingKind={openingKind}
        selectedCatalogId={selectedCatalogId}
        selectedYawDeg={selectedYawDeg}
        selectedPropId={selectedPropId}
        camera={camera}
        onChangeCamera={setCamera}
        hoverCursor={hoverCursor}
        roomDragBox={roomDragBox}
        wallDragLines={wallDragLines}
        onCanvasPointerMove={handlePointerMove}
        onCanvasPointerDown={handlePointerDown}
        onCanvasPointerUp={handlePointerUp}
      />

      {/* Top Floating Porcelain-Glass Build Bar */}
      <div className="absolute top-3 left-3 right-3 z-20 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
        <div
          className="pointer-events-auto flex flex-wrap items-center gap-1.5 px-2.5 py-1.5 rounded-2xl border shadow-sm"
          style={{
            backgroundColor: 'rgba(255, 255, 255, 0.86)',
            backdropFilter: 'blur(14px)',
            borderColor: 'rgba(69, 104, 114, 0.16)',
          }}
        >
          <button
            type="button"
            onClick={onBackToWorkbench}
            aria-label="返回工作台"
            className="w-8 h-8 rounded-xl flex items-center justify-center cursor-pointer transition hover:bg-slate-900/5"
            style={{ color: 'var(--nagi-ink)' }}
          >
            <ChevronLeftIcon size={18} />
          </button>

          <div className="h-5 w-px bg-slate-900/10" />

          {TOOL_TABS.map((t) => {
            const active = activeTool === t.id;
            return (
              <button
                key={t.id}
                type="button"
                data-tool={t.id}
                onClick={() => {
                  setActiveTool(t.id);
                  if (t.id !== 'select') setIsMovingSelected(false);
                }}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[12px] font-bold cursor-pointer transition"
                style={{
                  backgroundColor: active ? 'var(--nagi-accent)' : 'transparent',
                  color: active ? '#FFFFFF' : 'var(--nagi-ink-secondary)',
                }}
              >
                {renderToolIcon(t.id)}
                <span>{t.labelZh}</span>
              </button>
            );
          })}

          {activeTool === 'opening' && (
            <div className="flex items-center gap-1 pl-1.5 ml-1 border-l border-slate-900/10">
              {(['window', 'door'] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setOpeningKind(k)}
                  className="flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold cursor-pointer"
                  style={{
                    backgroundColor: openingKind === k ? '#4A9379' : 'rgba(15,23,42,0.06)',
                    color: openingKind === k ? '#FFFFFF' : 'var(--nagi-ink-secondary)',
                  }}
                >
                  {k === 'window' ? <WindowPaneIcon size={13} /> : <DoorPaneIcon size={13} />}
                  <span>{k === 'window' ? '窗' : '門'}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div
          className="pointer-events-auto flex flex-wrap items-center gap-1.5 px-2.5 py-1.5 rounded-2xl border shadow-sm"
          style={{
            backgroundColor: 'rgba(255, 255, 255, 0.86)',
            backdropFilter: 'blur(14px)',
            borderColor: 'rgba(69, 104, 114, 0.16)',
          }}
        >
          {CUTAWAY_TABS.map((c) => {
            const active = settings.wallCutaway === c.id;
            return (
              <button
                key={c.id}
                type="button"
                data-cutaway={c.id}
                onClick={() => setSettings((s) => ({ ...s, wallCutaway: c.id }))}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[12px] font-bold cursor-pointer transition"
                style={{
                  backgroundColor: active ? '#4A9379' : 'transparent',
                  color: active ? '#FFFFFF' : 'var(--nagi-ink-secondary)',
                }}
              >
                {renderCutawayIcon(c.id)}
                <span>{c.labelZh}</span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setSettings((s) => ({ ...s, interiorCutaway: !s.interiorCutaway }))}
            className="flex items-center gap-1 px-2 py-1.5 rounded-xl text-[11px] font-bold cursor-pointer transition"
            style={{
              backgroundColor: settings.interiorCutaway ? 'var(--nagi-accent-soft)' : 'rgba(15,23,42,0.05)',
              color: settings.interiorCutaway ? 'var(--nagi-accent)' : 'var(--nagi-ink-secondary)',
            }}
          >
            <WallPartitionIcon size={13} />
            <span>隔間剖</span>
          </button>

          <div className="h-5 w-px bg-slate-900/10" />

          {TIME_TABS.map((tm) => {
            const active = settings.timePreset === tm.id;
            return (
              <button
                key={tm.id}
                type="button"
                data-time={tm.id}
                onClick={() => {
                  const p = TIME_PRESET_LIGHTING[tm.id];
                  setSettings((s) => ({
                    ...s,
                    timePreset: tm.id,
                    sunAzimuthDeg: p.sunAzimuthDeg,
                    sunElevationDeg: p.sunElevationDeg,
                  }));
                }}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[12px] font-bold cursor-pointer transition"
                style={{
                  backgroundColor: active ? 'var(--nagi-accent)' : 'transparent',
                  color: active ? '#FFFFFF' : 'var(--nagi-ink-secondary)',
                }}
              >
                {renderTimeIcon(tm.id)}
                <span>{tm.labelZh}</span>
              </button>
            );
          })}

          <div className="h-5 w-px bg-slate-900/10" />

          {DEBUG_PRESET_TABS.map((pt) => {
            const active = activePresetId === pt.id;
            return (
              <button
                key={pt.id}
                type="button"
                data-build-preset={pt.id}
                onClick={() => {
                  setActivePresetId(pt.id);
                  setBuildState(createHomeLoftPresetState(pt.id));
                  pendingSnapshotRef.current = null;
                  setIsMovingSelected(false);
                  setSelectedPropId(null);
                  setCamera({ panX: 0.0, panZ: -0.4, orthoHalfH: pt.orthoHalfH });
                }}
                className="flex items-center px-2.5 py-1.5 rounded-xl text-[12px] font-bold cursor-pointer transition"
                style={{
                  backgroundColor: active ? '#4A9379' : 'rgba(15,23,42,0.05)',
                  color: active ? '#FFFFFF' : 'var(--nagi-ink-secondary)',
                }}
              >
                <span>{pt.labelZh}</span>
              </button>
            );
          })}

          <div className="h-5 w-px bg-slate-900/10" />

          <button
            type="button"
            onClick={() => {
              const curTab = DEBUG_PRESET_TABS.find((t) => t.id === activePresetId) ?? DEBUG_PRESET_TABS[0];
              setBuildState(createHomeLoftPresetState(curTab.id));
              setSettings(DEFAULT_BUILD_SHADING);
              pendingSnapshotRef.current = null;
              setIsMovingSelected(false);
              setSelectedPropId(null);
              setCamera({ panX: 0.0, panZ: -0.4, orthoHalfH: curTab.orthoHalfH });
            }}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[12px] font-bold cursor-pointer bg-slate-900/5 hover:bg-slate-900/10"
            style={{ color: 'var(--nagi-ink)' }}
          >
            <ResetArcIcon size={14} />
            <span>重置</span>
          </button>
          <button
            type="button"
            onClick={() => setTunerOpen((v) => !v)}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[12px] font-bold cursor-pointer"
            style={{
              backgroundColor: tunerOpen ? 'var(--nagi-accent)' : 'rgba(15,23,42,0.06)',
              color: tunerOpen ? '#FFFFFF' : 'var(--nagi-ink)',
            }}
          >
            <SlidersTuneIcon size={14} />
            <span>光影</span>
          </button>
        </div>
      </div>

      {/* Sims-Style Floating Furniture Action Popover */}
      {selectedProp && selectedPropPopoverPos && (
        <div
          data-prop-popover={selectedProp.instanceId}
          className="absolute z-30 flex items-center gap-1 px-2 py-1.5 rounded-full border shadow-lg"
          style={{
            left: `${selectedPropPopoverPos.sxPct}%`,
            top: `${selectedPropPopoverPos.syPct}%`,
            transform: 'translate(-50%, -100%)',
            backgroundColor: 'rgba(255, 255, 255, 0.92)',
            backdropFilter: 'blur(16px)',
            borderColor: 'rgba(69, 104, 114, 0.2)',
          }}
        >
          <button
            type="button"
            data-action="confirm-prop"
            aria-label="確認"
            onClick={handleConfirmProp}
            className="w-8 h-8 rounded-full flex items-center justify-center cursor-pointer transition hover:scale-105 bg-[#4A9379] text-white shadow-xs"
          >
            <ConfirmCheckIcon size={15} />
          </button>
          <button
            type="button"
            data-action="rotate-prop"
            aria-label="旋轉"
            onClick={handleRotateAction}
            className="w-8 h-8 rounded-full flex items-center justify-center cursor-pointer transition hover:bg-slate-900/8"
            style={{ color: 'var(--nagi-ink)' }}
          >
            <RotateCwIcon size={15} />
          </button>
          <button
            type="button"
            data-action="move-prop"
            aria-label="移動"
            onClick={handleToggleMoveMode}
            className="w-8 h-8 rounded-full flex items-center justify-center cursor-pointer transition"
            style={{
              backgroundColor: isMovingSelected ? 'var(--nagi-accent)' : 'transparent',
              color: isMovingSelected ? '#FFFFFF' : 'var(--nagi-ink)',
            }}
          >
            <MoveDragIcon size={15} />
          </button>
          <button
            type="button"
            data-action="delete-prop"
            aria-label="移除"
            onClick={handleDeleteSelectedProp}
            className="w-8 h-8 rounded-full flex items-center justify-center cursor-pointer transition hover:bg-[#D96B52]/12 text-[#D96B52]"
          >
            <TrashRemoveIcon size={15} />
          </button>
          <button
            type="button"
            data-action="cancel-prop"
            aria-label="取消"
            onClick={handleCancelProp}
            className="w-8 h-8 rounded-full flex items-center justify-center cursor-pointer transition hover:bg-slate-900/8"
            style={{ color: 'var(--nagi-ink-secondary)' }}
          >
            <CancelCloseIcon size={15} />
          </button>
        </div>
      )}

      {/* Right Collapsible Real-Time Shading & Shadow Debug Panel */}
      {tunerOpen && (
        <aside
          className="absolute top-16 right-3 z-20 w-64 rounded-2xl border p-3 shadow-md flex flex-col gap-2.5"
          style={{
            backgroundColor: 'rgba(255, 255, 255, 0.88)',
            backdropFilter: 'blur(16px)',
            borderColor: 'rgba(69, 104, 114, 0.16)',
          }}
        >
          <div className="flex items-center justify-between">
            <span className="text-[13px] font-bold" style={{ color: 'var(--nagi-ink)' }}>
              即時光影
            </span>
            <button
              type="button"
              onClick={() => setTunerOpen(false)}
              aria-label="收起面板"
              className="w-6 h-6 rounded-lg flex items-center justify-center cursor-pointer hover:bg-slate-900/5"
              style={{ color: 'var(--nagi-ink-secondary)' }}
            >
              <CloseIcon size={14} />
            </button>
          </div>

          <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-slate-900/6">
            {DEBUG_TABS.map((d) => {
              const active = settings.debugView === d.id;
              return (
                <button
                  key={d.id}
                  type="button"
                  data-debug-view={d.id}
                  onClick={() => setSettings((s) => ({ ...s, debugView: d.id }))}
                  className="py-1 rounded-lg text-[11px] font-bold cursor-pointer transition"
                  style={{
                    backgroundColor: active ? 'var(--nagi-accent)' : 'transparent',
                    color: active ? '#FFFFFF' : 'var(--nagi-ink-secondary)',
                  }}
                >
                  {d.labelZh}
                </button>
              );
            })}
          </div>

          {[
            {
              key: 'sunAzimuthDeg' as const,
              label: '太陽方位',
              min: -180,
              max: 180,
              step: 2,
              disp: `${settings.sunAzimuthDeg}°`,
            },
            {
              key: 'sunElevationDeg' as const,
              label: '太陽仰角',
              min: 18,
              max: 76,
              step: 1,
              disp: `${settings.sunElevationDeg}°`,
            },
            {
              key: 'shadowStrengthPct' as const,
              label: '陰影強度',
              min: 0,
              max: 100,
              step: 2,
              disp: `${settings.shadowStrengthPct}%`,
            },
            {
              key: 'rimMult' as const,
              label: '家具描邊',
              min: 0,
              max: 2.0,
              step: 0.05,
              disp: `${settings.rimMult.toFixed(2)}×`,
            },
            {
              key: 'lampIntensityPct' as const,
              label: '暖燈強度',
              min: 0,
              max: 200,
              step: 5,
              disp: `${settings.lampIntensityPct}%`,
            },
          ].map((sl) => (
            <label key={sl.key} className="flex flex-col gap-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold" style={{ color: 'var(--nagi-ink-secondary)' }}>
                  {sl.label}
                </span>
                <span className="font-bold tabular-nums" style={{ color: 'var(--nagi-ink)' }}>
                  {sl.disp}
                </span>
              </div>
              <input
                type="range"
                aria-label={sl.label}
                min={sl.min}
                max={sl.max}
                step={sl.step}
                value={settings[sl.key]}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setSettings((s) => ({ ...s, [sl.key]: val }));
                }}
                className="w-full accent-[#4A9379] cursor-pointer h-1.5"
              />
            </label>
          ))}

          <button
            type="button"
            onClick={() =>
              setSettings((s) => ({ ...s, castCutawayFullShadow: !s.castCutawayFullShadow }))
            }
            className="mt-0.5 py-1.5 px-2.5 rounded-xl text-[11px] font-bold cursor-pointer transition text-center"
            style={{
              backgroundColor: settings.castCutawayFullShadow ? '#4A9379' : 'rgba(15,23,42,0.06)',
              color: settings.castCutawayFullShadow ? '#FFFFFF' : 'var(--nagi-ink-secondary)',
            }}
          >
            {settings.castCutawayFullShadow ? '降牆保留陰影' : '依可見牆投影'}
          </button>
        </aside>
      )}

      {/* Bottom Floating Contextual Bar (Furniture Tray OR Room Swatch Tray) */}
      <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 max-w-[95vw] pointer-events-none">
        {activeTool === 'room_paint' ? (
          <div
            className="pointer-events-auto px-3.5 py-2.5 rounded-2xl border shadow-md flex flex-col gap-2"
            style={{
              backgroundColor: 'rgba(255, 255, 255, 0.88)',
              backdropFilter: 'blur(16px)',
              borderColor: 'rgba(69, 104, 114, 0.16)',
            }}
          >
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[11px] font-bold px-2 py-0.5 rounded-lg bg-slate-900/6" style={{ color: 'var(--nagi-ink)' }}>
                {activeRoom ? activeRoom.labelZh : '點選房間'}
              </span>
              {WALL_SWATCHES.map((sw) => {
                const active = paintWallMat === sw.id;
                return (
                  <button
                    key={sw.id}
                    type="button"
                    data-wall-swatch={sw.id}
                    onClick={() => {
                      setPaintWallMat(sw.id);
                      if (activeRoom) applyRoomPaint(activeRoom.seedKey, { wallMatId: sw.id });
                    }}
                    className="flex items-center gap-1.5 px-2 py-1 rounded-xl text-[11px] font-bold cursor-pointer border transition"
                    style={{
                      backgroundColor: active ? 'var(--nagi-accent)' : '#FFFFFF',
                      color: active ? '#FFFFFF' : 'var(--nagi-ink)',
                      borderColor: active ? 'var(--nagi-accent)' : 'rgba(69,104,114,0.18)',
                    }}
                  >
                    <span
                      className="w-3.5 h-3.5 rounded-full border border-black/15 shrink-0"
                      style={{
                        background: sw.accentHex
                          ? `linear-gradient(180deg, ${sw.hex} 50%, ${sw.accentHex} 50%)`
                          : sw.hex,
                      }}
                    />
                    {sw.labelZh}
                  </button>
                );
              })}
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[11px] font-bold px-2 py-0.5 rounded-lg bg-slate-900/6" style={{ color: 'var(--nagi-ink-secondary)' }}>
                地板
              </span>
              {FLOOR_SWATCHES.map((sw) => {
                const active = paintFloorMat === sw.id;
                return (
                  <button
                    key={sw.id}
                    type="button"
                    data-floor-swatch={sw.id}
                    onClick={() => {
                      setPaintFloorMat(sw.id);
                      if (activeRoom) applyRoomPaint(activeRoom.seedKey, { floorMatId: sw.id });
                    }}
                    className="flex items-center gap-1.5 px-2 py-1 rounded-xl text-[11px] font-bold cursor-pointer border transition"
                    style={{
                      backgroundColor: active ? '#4A9379' : '#FFFFFF',
                      color: active ? '#FFFFFF' : 'var(--nagi-ink)',
                      borderColor: active ? '#4A9379' : 'rgba(69,104,114,0.18)',
                    }}
                  >
                    <span
                      className="w-3.5 h-3.5 rounded-full border border-black/15 shrink-0"
                      style={{ backgroundColor: sw.hex }}
                    />
                    {sw.labelZh}
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div
            className="pointer-events-auto px-2 py-1.5 rounded-2xl border shadow-md flex flex-wrap items-center justify-center gap-1.5"
            style={{
              backgroundColor: 'rgba(255, 255, 255, 0.88)',
              backdropFilter: 'blur(16px)',
              borderColor: 'rgba(69, 104, 114, 0.16)',
            }}
          >
            {BUILD_CATALOG.map((item) => {
              const yawShow = activeTool === 'place_prop' && selectedCatalogId === item.catalogId ? selectedYawDeg : 0;
              const thumbMeta = resolveSpriteMeta(item.catalogId, yawShow);
              const isActive =
                (activeTool === 'place_prop' && selectedCatalogId === item.catalogId) ||
                (activeTool === 'select' && selectedProp?.catalogId === item.catalogId);
              return (
                <button
                  key={item.catalogId}
                  type="button"
                  data-catalog-id={item.catalogId}
                  onClick={() => {
                    setSelectedCatalogId(item.catalogId);
                    setActiveTool('place_prop');
                  }}
                  className="flex items-center gap-1.5 pr-2 pl-1 py-1 rounded-xl border cursor-pointer transition shrink-0"
                  style={{
                    backgroundColor: isActive ? 'rgba(74, 147, 121, 0.12)' : '#FFFFFF',
                    borderColor: isActive ? '#4A9379' : 'rgba(69,104,114,0.14)',
                  }}
                >
                  {thumbMeta && (
                    <img
                      src={thumbMeta.urls.colorUrl}
                      alt={item.labelZh}
                      className="w-8 h-8 object-contain rounded-lg bg-[#F4F7F8]"
                    />
                  )}
                  <span className="text-[11px] font-bold whitespace-nowrap" style={{ color: 'var(--nagi-ink)' }}>
                    {item.labelZh}
                  </span>
                </button>
              );
            })}

            {activeTool === 'place_prop' && (
              <>
                <div className="h-6 w-px bg-slate-900/10 shrink-0" />
                <button
                  type="button"
                  data-action="rotate-preview-prop"
                  onClick={handleRotateAction}
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[12px] font-bold cursor-pointer shrink-0 transition"
                  style={{
                    backgroundColor: 'var(--nagi-accent)',
                    color: '#FFFFFF',
                  }}
                >
                  <RotateCwIcon size={14} />
                  <span>{selectedYawDeg}°</span>
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

import {
  useEffect,
  useRef,
  type PointerEvent as ReactPointerEvent,
  type ReactElement,
  type ReactNode,
  type RefObject,
} from 'react';
import type { WeatherKind } from '../../../core/types.ts';
import { clampWithDeadzone, type PlacedPropInstance } from '../bakedVenueManifest.ts';
import type { LiveChibiFrameState } from '../chibi/useChibiWalkController.ts';
import type { SceneChibiActorSpec } from './WebglIsoSceneCanvas.tsx';

const INV_SQRT2 = 1 / Math.SQRT2;
const INV_SQRT6 = 1 / Math.sqrt(6);
const ISO_VERT_COS = 0.8354087;
const CHIBI_VISIBLE_FRAC = 873 / 1024;

function clamp01(v: number): number {
  return clampWithDeadzone(v, 0.06, 0.94);
}

/** Projects a 3D world-meter point into [0..1000] normalized SVG viewBox coordinates. */
function projectMeterToSvg(
  wx: number,
  wy: number,
  wz: number,
  orthoHeightUnits: number,
  aspectRatio: number,
  centerUv: readonly [number, number],
  lookY: number
): [number, number] {
  const orthoWidthUnits = orthoHeightUnits * aspectRatio;
  const rx = (wx - wz) * INV_SQRT2;
  const ry = (-wx + 2 * (wy - lookY) - wz) * INV_SQRT6;
  const u = centerUv[0] + rx / orthoWidthUnits;
  const v = centerUv[1] - ry / orthoHeightUnits;
  return [u * 1000, v * 1000];
}

function ScaleCalibrationGridSvg({
  orthoHeightUnits,
  aspectRatio,
  centerUv,
  lookY,
  chibiHeightMeters,
}: {
  orthoHeightUnits: number;
  aspectRatio: number;
  centerUv: readonly [number, number];
  lookY: number;
  chibiHeightMeters: number;
}): ReactElement {
  const lines: Array<{ key: string; x1: number; y1: number; x2: number; y2: number; major?: boolean }> = [];
  for (let x = -3; x <= 3; x += 1) {
    const [x1, y1] = projectMeterToSvg(x, 0.01, -3, orthoHeightUnits, aspectRatio, centerUv, lookY);
    const [x2, y2] = projectMeterToSvg(x, 0.01, 2, orthoHeightUnits, aspectRatio, centerUv, lookY);
    lines.push({ key: `gx_${x}`, x1, y1, x2, y2, major: x === 0 });
  }
  for (let z = -3; z <= 2; z += 1) {
    const [x1, y1] = projectMeterToSvg(-3, 0.01, z, orthoHeightUnits, aspectRatio, centerUv, lookY);
    const [x2, y2] = projectMeterToSvg(3, 0.01, z, orthoHeightUnits, aspectRatio, centerUv, lookY);
    lines.push({ key: `gz_${z}`, x1, y1, x2, y2, major: z === 0 });
  }

  const poleX = -2.65;
  const poleZ = 1.95;
  const [pBotX, pBotY] = projectMeterToSvg(poleX, 0, poleZ, orthoHeightUnits, aspectRatio, centerUv, lookY);
  const [pTopX, pTopY] = projectMeterToSvg(poleX, 3.1, poleZ, orthoHeightUnits, aspectRatio, centerUv, lookY);
  const rawTicks = [
    { h: 0, label: '0m' },
    { h: 1.0, label: '1.0m' },
    { h: chibiHeightMeters, label: `${chibiHeightMeters.toFixed(2)}m人` },
    { h: 2.15, label: '2.15m門' },
    { h: 3.1, label: '3.10m牆' },
  ].map((t) => {
    const [tx, ty] = projectMeterToSvg(poleX, t.h, poleZ, orthoHeightUnits, aspectRatio, centerUv, lookY);
    return { ...t, tx, ty };
  });

  return (
    <svg
      viewBox="0 0 1000 1000"
      preserveAspectRatio="none"
      className="absolute inset-0 w-full h-full pointer-events-none select-none"
      style={{ zIndex: 840 }}
    >
      {lines.map((ln) => (
        <line
          key={ln.key}
          x1={ln.x1}
          y1={ln.y1}
          x2={ln.x2}
          y2={ln.y2}
          stroke={ln.major ? 'rgba(69, 104, 114, 0.72)' : 'rgba(69, 104, 114, 0.42)'}
          strokeWidth={ln.major ? 2.1 : 1.3}
          strokeDasharray={ln.major ? undefined : '4 3'}
        />
      ))}
      <line x1={pBotX} y1={pBotY} x2={pTopX} y2={pTopY} stroke="#B89066" strokeWidth={2.6} />
      {rawTicks.map((tk) => (
        <g key={tk.label}>
          <line x1={tk.tx - 6} y1={tk.ty} x2={tk.tx + 6} y2={tk.ty} stroke="#456872" strokeWidth={2} />
          <rect
            x={tk.tx + 8}
            y={tk.ty - 9}
            width={58}
            height={17}
            rx={5}
            fill="rgba(250, 253, 254, 0.90)"
            stroke="rgba(69, 104, 114, 0.35)"
            strokeWidth={1}
          />
          <text x={tk.tx + 12} y={tk.ty + 3} fontSize="11" fontWeight="700" fill="#1A252A">
            {tk.label}
          </text>
        </g>
      ))}
    </svg>
  );
}

/**
 * Lightweight vector overlay above WebglIsoSceneCanvas:
 * - Renders accessible hit-targets + character badges (`你` / `! 晴`) & NPC popover
 * - In `?mode=scene`, exposes drag handles for Chibis AND every active-room `#32A` furniture piece
 * - Renders optional `1m比例尺` SVG ruler (`showScaleGrid`)
 */
export function IsoSceneActorsAndWeather({
  worldBoxRef,
  worldBoxDims,
  orthoHeightUnits,
  aspectRatio,
  gridCenterUv,
  gridLookY,
  showScaleGrid,
  chibiHeightMeters,
  showChibis,
  showProps,
  allowEntityDrag = false,
  showActorBadges = false,
  isGuestSelected = false,
  guestDisplayName,
  onClickGuest,
  onClickBoss,
  guestPopover,
  chibiActors,
  placedProps,
  liveChibiStateRef,
  registerActorDomRef,
  onMoveChibi,
  onMoveProp,
}: {
  worldBoxRef: RefObject<HTMLDivElement | null>;
  worldBoxDims: { w: number; h: number };
  orthoHeightUnits: number;
  aspectRatio: number;
  gridCenterUv: [number, number];
  gridLookY: number;
  showScaleGrid: boolean;
  chibiHeightMeters: number;
  showChibis: boolean;
  showProps: boolean;
  allowEntityDrag?: boolean;
  showActorBadges?: boolean;
  isGuestSelected?: boolean;
  guestDisplayName: string;
  onClickGuest?: () => void;
  onClickBoss?: () => void;
  guestPopover?: ReactNode;
  chibiActors: ReadonlyArray<SceneChibiActorSpec>;
  placedProps: ReadonlyArray<PlacedPropInstance>;
  liveChibiStateRef?: RefObject<LiveChibiFrameState | null>;
  registerActorDomRef?: (id: 'boss' | 'guest', el: HTMLDivElement | null) => void;
  onMoveChibi?: (id: 'boss' | 'guest', uv: [number, number]) => void;
  onMoveProp?: (instanceId: string, uv: [number, number]) => void;
}): ReactElement {
  const chibiDisplayPx = Math.max(
    28,
    worldBoxDims.h * ((chibiHeightMeters * ISO_VERT_COS) / orthoHeightUnits) / CHIBI_VISIBLE_FRAC
  );
  const propHandlePx = Math.max(26, worldBoxDims.h * (2.6 / orthoHeightUnits));

  const startDrag = (
    initialUv: readonly [number, number],
    onChangeUv: (uv: [number, number]) => void,
    e: ReactPointerEvent<HTMLDivElement>
  ) => {
    e.stopPropagation();
    e.preventDefault();
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);

    const box = worldBoxRef.current;
    const rect0 = box?.getBoundingClientRect();
    let grabOffsetX = 0;
    let grabOffsetY = 0;
    if (rect0 && rect0.width > 1 && rect0.height > 1) {
      grabOffsetX = e.clientX - (rect0.left + initialUv[0] * rect0.width);
      grabOffsetY = e.clientY - (rect0.top + initialUv[1] * rect0.height);
    }

    const updatePos = (clientX: number, clientY: number) => {
      const b = worldBoxRef.current;
      if (!b) return;
      const r = b.getBoundingClientRect();
      if (r.width <= 1 || r.height <= 1) return;
      onChangeUv([
        clamp01((clientX - grabOffsetX - r.left) / r.width),
        clamp01((clientY - grabOffsetY - r.top) / r.height),
      ]);
    };

    const onMove = (ev: PointerEvent) => updatePos(ev.clientX, ev.clientY);
    const onUp = () => {
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointercancel', onUp);
    };

    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', onUp);
  };

  return (
    <>
      {/* Drag handles for active-room unbaked 2D+NH furniture items (Scene Lab only) */}
      {allowEntityDrag &&
        showProps &&
        onMoveProp &&
        placedProps
          .filter((prop) => prop.isActiveRoom)
          .map((prop) => (
            <div
              key={prop.instanceId}
              onPointerDown={(e) => startDrag(prop.uv, (uv) => onMoveProp(prop.instanceId, uv), e)}
              role="button"
              aria-label={`拖曳${prop.label}`}
              title={`拖曳移動「${prop.label}」${prop.isLamp ? ' (含即時 2.5D 點光)' : ''}`}
              className="absolute group touch-none select-none cursor-grab active:cursor-grabbing rounded-full"
              style={{
                left: `${(prop.uv[0] * 100).toFixed(3)}%`,
                top: `${(prop.uv[1] * 100).toFixed(3)}%`,
                width: propHandlePx,
                height: propHandlePx,
                transform: 'translate(-50%, -68%)',
                zIndex: 700 + Math.round(prop.uv[1] * 100),
              }}
            >
              <span className="opacity-0 group-hover:opacity-100 transition-opacity absolute -top-2 left-1/2 -translate-x-1/2 px-1.5 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap bg-white/92 border border-slate-300/80 text-[#182232] pointer-events-none shadow-sm">
                {prop.label}
              </span>
            </div>
          ))}

      {/* Accessible Chibi Hit-Targets, Grounded Name Pills & NPC Popover */}
      {showChibis &&
        chibiActors.map((actor) => {
          const isGuest = actor.id === 'guest';
          const label = isGuest ? guestDisplayName : '你';
          const clickHandler = isGuest ? onClickGuest : onClickBoss;
          const initialUv = liveChibiStateRef?.current?.[actor.id]?.uv ?? actor.uv;
          return (
            <div
              key={actor.id}
              ref={registerActorDomRef ? (el) => registerActorDomRef(actor.id, el) : undefined}
              onPointerDown={
                allowEntityDrag && onMoveChibi
                  ? (e) =>
                      startDrag(
                        liveChibiStateRef?.current?.[actor.id]?.uv ?? actor.uv,
                        (uv) => onMoveChibi(actor.id, uv),
                        e,
                      )
                  : clickHandler
                    ? (e) => e.stopPropagation()
                    : undefined
              }
              onClick={
                !allowEntityDrag && clickHandler
                  ? (e) => {
                      e.stopPropagation();
                      clickHandler();
                    }
                  : undefined
              }
              role="button"
              aria-label={allowEntityDrag ? `拖曳${label}` : label}
              title={
                allowEntityDrag
                  ? `拖曳移動「${label}」(${chibiHeightMeters.toFixed(2)}m)`
                  : label
              }
              className={`absolute group touch-none select-none ${
                allowEntityDrag
                  ? 'cursor-grab active:cursor-grabbing'
                  : clickHandler
                    ? 'cursor-pointer'
                    : 'pointer-events-none'
              }`}
              style={{
                left: `${(initialUv[0] * 100).toFixed(3)}%`,
                top: `${(initialUv[1] * 100).toFixed(3)}%`,
                width: chibiDisplayPx * 0.56,
                height: chibiDisplayPx * 0.94,
                transform: 'translate(-50%, -95%)',
                zIndex: 825 + Math.round(actor.uv[1] * 100),
              }}
            >
              {/* Subtle Overhead Speech-Bubble Text Box (`!`) for Interactable NPC */}
              {showActorBadges && isGuest && !isGuestSelected && (
                <div className="nagi-vn-continue-bob absolute -top-4 left-1/2 -translate-x-1/2 flex flex-col items-center pointer-events-none">
                  <div
                    className="px-1.5 py-[1px] rounded-[6px] border border-white/95 shadow-xs flex items-center justify-center leading-none"
                    style={{
                      background: 'linear-gradient(135deg, #F7CB88 0%, #DF9651 100%)',
                      color: '#FFFFFF',
                    }}
                  >
                    <span className="text-[8.5px] font-black leading-none">!</span>
                  </div>
                  <div
                    aria-hidden="true"
                    className="w-0 h-0 border-l-[3px] border-r-[3px] border-t-[3.5px] border-l-transparent border-r-transparent -mt-[1px]"
                    style={{ borderTopColor: '#DF9651' }}
                  />
                </div>
              )}

              {allowEntityDrag && (
                <span className="opacity-0 group-hover:opacity-100 transition-opacity absolute -top-2 left-1/2 -translate-x-1/2 px-1.5 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap bg-white/92 border border-slate-300/80 text-[#182232] pointer-events-none shadow-sm">
                  {label} · {chibiHeightMeters.toFixed(2)}m
                </span>
              )}

              {isGuest && guestPopover}
            </div>
          );
        })}

      {/* 1.0m Isometric Floor Grid & Vertical Height Calibration Ruler */}
      {showScaleGrid && (
        <ScaleCalibrationGridSvg
          orthoHeightUnits={orthoHeightUnits}
          aspectRatio={aspectRatio}
          centerUv={gridCenterUv}
          lookY={gridLookY}
          chibiHeightMeters={chibiHeightMeters}
        />
      )}
    </>
  );
}

/** Lightweight animated 2D atmospheric particles for Rain & Snow with soft exponential fade-in/out. */
export function SceneWeatherParticlesCanvas({
  weather,
  intensityPct,
}: {
  weather: WeatherKind;
  intensityPct: number;
}): ReactElement {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const targetRef = useRef({ weather, intensityPct });
  targetRef.current = { weather, intensityPct };

  const fadeRef = useRef({ rain: 0, snow: 0 });
  const rafRef = useRef<number>(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = 412;
    const h = 780;
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;

    const rainPts = Array.from({ length: 56 }, (_, i) => ({
      x: (i * 73) % w,
      y: (i * 137) % h,
      speed: 7.5 + (i % 5) * 1.4,
      len: 12 + (i % 7) * 2,
      drift: -1.8,
      alpha: 0.24 + (i % 4) * 0.06,
    }));
    const snowPts = Array.from({ length: 38 }, (_, i) => ({
      x: (i * 79) % w,
      y: (i * 149) % h,
      speed: 0.8 + (i % 4) * 0.35,
      len: 1.8 + (i % 3) * 0.9,
      drift: Math.sin(i) * 0.45,
      alpha: 0.42 + (i % 4) * 0.1,
    }));

    const wantsParticles =
      ((weather === 'rain' || weather === 'snow') && intensityPct > 5) ||
      fadeRef.current.rain > 0.004 ||
      fadeRef.current.snow > 0.004;
    if (!wantsParticles) {
      ctx.clearRect(0, 0, w, h);
      return;
    }

    let lastMs = performance.now();
    const tick = (nowMs: number) => {
      const rawDt = nowMs - lastMs;
      const dt = rawDt > 120 ? 0.016 : clampWithDeadzone(rawDt * 0.001, 0.001, 0.05);
      lastMs = nowMs;

      const tgt = targetRef.current;
      const normInt = tgt.intensityPct > 5 ? clampWithDeadzone(tgt.intensityPct / 100, 0, 1) : 0;
      const tgtRain = tgt.weather === 'rain' ? normInt : 0;
      const tgtSnow = tgt.weather === 'snow' ? normInt : 0;

      const k = 1 - Math.exp(-dt / 0.30);
      fadeRef.current.rain += (tgtRain - fadeRef.current.rain) * k;
      fadeRef.current.snow += (tgtSnow - fadeRef.current.snow) * k;
      if (tgtRain === 0 && fadeRef.current.rain < 0.004) fadeRef.current.rain = 0;
      if (tgtSnow === 0 && fadeRef.current.snow < 0.004) fadeRef.current.snow = 0;

      ctx.clearRect(0, 0, w, h);

      const rAlpha = fadeRef.current.rain;
      if (rAlpha > 0.004) {
        for (let i = 0; i < rainPts.length; i++) {
          const pt = rainPts[i];
          pt.x += pt.drift * (dt * 60);
          pt.y += pt.speed * (dt * 60);
          if (pt.y > h + 16) {
            pt.y = -16;
            pt.x = (pt.x + 193) % w;
          }
          if (pt.x < -16) pt.x += w + 16;
          if (pt.x > w + 16) pt.x -= w + 16;
          ctx.strokeStyle = `rgba(218, 232, 240, ${(pt.alpha * rAlpha).toFixed(3)})`;
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          ctx.moveTo(pt.x, pt.y);
          ctx.lineTo(pt.x + pt.drift * 1.6, pt.y + pt.len);
          ctx.stroke();
        }
      }

      const sAlpha = fadeRef.current.snow;
      if (sAlpha > 0.004) {
        for (let i = 0; i < snowPts.length; i++) {
          const pt = snowPts[i];
          pt.x += pt.drift * (dt * 60);
          pt.y += pt.speed * (dt * 60);
          if (pt.y > h + 16) {
            pt.y = -16;
            pt.x = (pt.x + 193) % w;
          }
          if (pt.x < -16) pt.x += w + 16;
          if (pt.x > w + 16) pt.x -= w + 16;
          ctx.fillStyle = `rgba(255, 255, 255, ${(pt.alpha * sAlpha).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, pt.len, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      if (rAlpha > 0.004 || sAlpha > 0.004 || tgtRain > 0 || tgtSnow > 0) {
        rafRef.current = window.requestAnimationFrame(tick);
      } else {
        rafRef.current = 0;
        ctx.clearRect(0, 0, w, h);
      }
    };

    if (rafRef.current) window.cancelAnimationFrame(rafRef.current);
    rafRef.current = window.requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = 0;
      }
    };
  }, [weather, intensityPct]);

  return (
    <canvas
      ref={canvasRef}
      className="absolute inset-0 w-full h-full pointer-events-none"
      style={{ zIndex: 25 }}
    />
  );
}

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactElement,
  type WheelEvent as ReactWheelEvent,
} from 'react';
import { getProtagonistPlaceholderUrls } from '../assets/assetResolver.ts';
import type { BakedFurnitureCatalogEntry } from '../scene/bakedVenueManifest.ts';
import {
  loadPersistedSceneParams,
  resolveSkyWeatherLighting,
} from '../scene/scene-stylization.ts';
import {
  resolveFurnitureLabelZh,
  ROOM_THEME_META,
} from './furnitureLabelsZh.ts';

type FurnitureRenderMode = 'graded' | 'raw' | 'nh';
type InspectorBackdropId = 'light' | 'dark' | 'checker';

const ISO_VERT_COS = 0.8354087;
const CHIBI_VISIBLE_FRAC = 873 / 1024;
const CHIBI_ANCHOR_V = 0.944;

function loadImageCached(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

function luma709(r: number, g: number, b: number): number {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export function FurnitureInspectorModal({
  items,
  activeIndex,
  onSelectIndex,
  onClose,
}: {
  items: readonly BakedFurnitureCatalogEntry[];
  activeIndex: number;
  onSelectIndex: (idx: number) => void;
  onClose: () => void;
}): ReactElement | null {
  const entry = items[activeIndex] ?? null;
  const [renderMode, setRenderMode] = useState<FurnitureRenderMode>('graded');
  const [backdrop, setBackdrop] = useState<InspectorBackdropId>('light');
  const [showScaleRef, setShowScaleRef] = useState<boolean>(true);
  const [zoom, setZoom] = useState<number>(1.0);
  const [panPx, setPanPx] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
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
  const skyLighting = useMemo(() => resolveSkyWeatherLighting('sun', 'cloudy'), []);
  const protagIsoUrl = useMemo(() => getProtagonistPlaceholderUrls().isoUrl, []);

  // Keyboard Close + Prev/Next
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowLeft' && items.length > 1) {
        e.preventDefault();
        onSelectIndex((activeIndex - 1 + items.length) % items.length);
      } else if (e.key === 'ArrowRight' && items.length > 1) {
        e.preventDefault();
        onSelectIndex((activeIndex + 1) % items.length);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeIndex, items.length, onClose, onSelectIndex]);

  // Reset pan/zoom slightly on item switch only if user zoomed very close
  useEffect(() => {
    setPanPx({ x: 0, y: 0 });
    setZoom(1.0);
  }, [entry?.spriteKey]);

  // Draw graded / raw / NH pixels onto `<canvas>` mirroring PROP_FRAG_SRC
  useEffect(() => {
    if (!entry) return;
    let cancelled = false;

    void Promise.all([
      loadImageCached(entry.colorUrl),
      renderMode !== 'raw' ? loadImageCached(entry.nhUrl) : Promise.resolve(null),
    ]).then(([colImg, nhImg]) => {
      if (cancelled || !colImg) return;
      const canvas = canvasRef.current;
      if (!canvas) return;
      const sz = entry.sizePx;
      if (canvas.width !== sz || canvas.height !== sz) {
        canvas.width = sz;
        canvas.height = sz;
      }
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;

      ctx.clearRect(0, 0, sz, sz);
      ctx.drawImage(colImg, 0, 0, sz, sz);

      if (renderMode === 'raw' || !nhImg) {
        return;
      }

      const colData = ctx.getImageData(0, 0, sz, sz);
      const colPx = colData.data;

      const nhC = document.createElement('canvas');
      nhC.width = sz;
      nhC.height = sz;
      const nhCtx = nhC.getContext('2d', { willReadFrequently: true });
      if (!nhCtx) return;
      nhCtx.clearRect(0, 0, sz, sz);
      nhCtx.drawImage(nhImg, 0, 0, sz, sz);
      const nhPx = nhCtx.getImageData(0, 0, sz, sz).data;

      const len = sz * sz;
      if (renderMode === 'nh') {
        for (let i = 0; i < len; i += 1) {
          const p4 = i * 4;
          const a = colPx[p4 + 3];
          const na = nhPx[p4 + 3];
          if (a < 4 || na < 8) {
            colPx[p4 + 3] = 0;
            continue;
          }
          // Un-premultiply Canvas2D RGB before visualizing unit normal
          colPx[p4] = Math.min(255, Math.round((nhPx[p4] * 255) / na));
          colPx[p4 + 1] = Math.min(255, Math.round((nhPx[p4 + 1] * 255) / na));
          colPx[p4 + 2] = Math.min(255, Math.round((nhPx[p4 + 2] * 255) / na));
        }
        ctx.putImageData(colData, 0, 0);
        return;
      }

      // Live WebGL2-equivalent shading (`PROP_FRAG_SRC`)
      const sunLen = Math.hypot(skyLighting.sunDir[0], skyLighting.sunDir[1], skyLighting.sunDir[2]) || 1;
      const sdx = skyLighting.sunDir[0] / sunLen;
      const sdy = skyLighting.sunDir[1] / sunLen;
      const sdz = skyLighting.sunDir[2] / sunLen;

      const normStr = sceneParams.normalStrength / 100;
      const shadeMix = clamp01(normStr * 0.85);
      const shadeWt = Math.max(0.25, shadeMix);
      const ambR = skyLighting.ambientColor[0] * 1.45;
      const ambG = skyLighting.ambientColor[1] * 1.45;
      const ambB = skyLighting.ambientColor[2] * 1.45;
      const sunR = skyLighting.sunColor[0];
      const sunG = skyLighting.sunColor[1];
      const sunB = skyLighting.sunColor[2];
      const invGamma = 1 / Math.max(sceneParams.gamma, 0.4);
      const contrast = sceneParams.contrastPct / 100;
      const sat = sceneParams.saturationPct / 100;
      const bright = sceneParams.brightnessPct / 100;
      const ct = (sceneParams.colorTemp / 100) * 0.16;
      const toe = sceneParams.shadowToe * 0.45;
      const split = sceneParams.shadowSplitTint / 100;
      const intLamp = (sceneParams.interiorLampIntensity / 100) * 0.28;
      const boostEmit = (1.02 + 0.36 * skyLighting.nightFactor) * (0.7 + 0.3 * clamp01(sceneParams.propLanternIntensity / 200));

      for (let i = 0; i < len; i += 1) {
        const p4 = i * 4;
        const aByte = colPx[p4 + 3];
        if (aByte < 4) continue;
        const aF = aByte / 255;

        // Recover straight sRGB from Canvas2D premultiplied buffer
        const sr = clamp01((colPx[p4] / 255) / aF);
        const sg = clamp01((colPx[p4 + 1] / 255) / aF);
        const sb = clamp01((colPx[p4 + 2] / 255) / aF);

        let lr = Math.pow(sr, 2.2);
        let lg = Math.pow(sg, 2.2);
        let lb = Math.pow(sb, 2.2);

        const na = nhPx[p4 + 3];
        let ny = 1.0;
        let ndotl = 0.72;
        if (na >= 16) {
          const rx = ((nhPx[p4] / na) * 2 - 1);
          const ry = ((nhPx[p4 + 1] / na) * 2 - 1);
          const rz = ((nhPx[p4 + 2] / na) * 2 - 1);
          const rl = Math.hypot(rx, ry, rz) || 1;
          const nx = rx / rl;
          ny = ry / rl;
          const nz = rz / rl;
          ndotl = Math.max(0, nx * sdx + ny * sdy + nz * sdz);
        }

        const isEmit = na > 230 && entry.isEmissive;
        if (isEmit) {
          lr *= 1.06 * boostEmit;
          lg *= 0.96 * boostEmit;
          lb *= 0.80 * boostEmit;
        } else {
          const shadeScale = 1.0 + ((0.52 + 0.76 * ndotl) - 1.0) * clamp01(normStr * 0.65);
          const lTintR = (ambR + (sunR - ambR) * ndotl) * shadeScale;
          const lTintG = (ambG + (sunG - ambG) * ndotl) * shadeScale;
          const lTintB = (ambB + (sunB - ambB) * ndotl) * shadeScale;
          lr = lr * (1 - shadeWt) + lr * lTintR * shadeWt;
          lg = lg * (1 - shadeWt) + lg * lTintG * shadeWt;
          lb = lb * (1 - shadeWt) + lb * lTintB * shadeWt;

          const upBounce = 0.55 + 0.45 * Math.max(0, ny);
          lr += lr * intLamp * upBounce;
          lg += lg * 0.72 * intLamp * upBounce;
          lb += lb * 0.39 * intLamp * upBounce;
        }

        lr = Math.max(lr, toe) * bright * (1 + ct);
        lg = Math.max(lg, toe) * bright * (1 + ct * 0.12);
        lb = Math.max(lb, toe) * bright * (1 - ct);

        let pr = Math.pow(Math.max(lr, 0.0001), 1 / 2.2);
        let pg = Math.pow(Math.max(lg, 0.0001), 1 / 2.2);
        let pb = Math.pow(Math.max(lb, 0.0001), 1 / 2.2);
        pr = Math.pow(Math.max(pr, 0.0001), invGamma);
        pg = Math.pow(Math.max(pg, 0.0001), invGamma);
        pb = Math.pow(Math.max(pb, 0.0001), invGamma);

        const cr = pr - 0.48;
        const cg = pg - 0.48;
        const cb = pb - 0.48;
        const srC = clamp01(0.48 + cr * contrast - cr * cr * cr * (contrast - 1) * 0.35);
        const sgC = clamp01(0.48 + cg * contrast - cg * cg * cg * (contrast - 1) * 0.35);
        const sbC = clamp01(0.48 + cb * contrast - cb * cb * cb * (contrast - 1) * 0.35);

        const pLum = luma709(srC, sgC, sbC);
        let gr = pLum + (srC - pLum) * sat;
        let gg = pLum + (sgC - pLum) * sat;
        let gb = pLum + (sbC - pLum) * sat;

        if (split > 0.001) {
          const shMask = clamp01((0.55 - pLum) / 0.47);
          const hiMask = clamp01((pLum - 0.45) / 0.47);
          const shMix = shMask * shMask * (3 - 2 * shMask) * split * 0.42;
          const hiMix = hiMask * hiMask * (3 - 2 * hiMask) * split * 0.24;
          gr = gr * (1 - shMix) + (gr * 0.78 + 0.27 * 0.24) * shMix;
          gg = gg * (1 - shMix) + (gg * 0.78 + 0.41 * 0.24) * shMix;
          gb = gb * (1 - shMix) + (gb * 0.78 + 0.45 * 0.24) * shMix;

          gr = gr * (1 - hiMix) + (gr * 0.92 + 0.84 * 0.10) * hiMix;
          gg = gg * (1 - hiMix) + (gg * 0.92 + 0.72 * 0.10) * hiMix;
          gb = gb * (1 - hiMix) + (gb * 0.92 + 0.56 * 0.10) * hiMix;
        }

        colPx[p4] = Math.round(clamp01(gr) * 255);
        colPx[p4 + 1] = Math.round(clamp01(gg) * 255);
        colPx[p4 + 2] = Math.round(clamp01(gb) * 255);
      }

      ctx.putImageData(colData, 0, 0);
    });

    return () => {
      cancelled = true;
    };
  }, [entry, renderMode, sceneParams, skyLighting]);

  if (!entry) return null;

  const titleZh = resolveFurnitureLabelZh(entry.catalogId);
  const themeMeta = ROOM_THEME_META[entry.theme];
  const chibiQuadHeightPct =
    ((sceneParams.chibiHeightMeters * ISO_VERT_COS) / CHIBI_VISIBLE_FRAC / entry.orthoUnits) * 100;
  const oneMeterPct = (ISO_VERT_COS / entry.orthoUnits) * 100;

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
      setZoom((z) => Number(clampBound(z + delta, 0.75, 3.5).toFixed(2)));
    });
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest('button')) return;
    const sx = e.clientX - panPx.x;
    const sy = e.clientY - panPx.y;
    const onMove = (ev: PointerEvent) => {
      pendingPanRef.current = {
        x: clampBound(ev.clientX - sx, -280, 280),
        y: clampBound(ev.clientY - sy, -280, 280),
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

  const backdropStyle =
    backdrop === 'dark'
      ? { backgroundColor: '#1E252B' }
      : backdrop === 'checker'
        ? {
            backgroundColor: '#EEF2F4',
            backgroundImage:
              'linear-gradient(45deg, rgba(148,163,184,0.16) 25%, transparent 25%), linear-gradient(-45deg, rgba(148,163,184,0.16) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, rgba(148,163,184,0.16) 75%), linear-gradient(-45deg, transparent 75%, rgba(148,163,184,0.16) 75%)',
            backgroundSize: '24px 24px',
            backgroundPosition: '0 0, 0 12px, 12px -12px, -12px 0',
          }
        : { backgroundColor: '#F4F7F8' };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-slate-900/35 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-[760px] aspect-square max-h-[88vh] rounded-3xl overflow-hidden shadow-2xl border border-white/70 select-none"
        style={backdropStyle}
        onClick={(e) => e.stopPropagation()}
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onDoubleClick={() => {
          setZoom(1.0);
          setPanPx({ x: 0, y: 0 });
        }}
      >
        {/* Top Info Pill + Close */}
        <div className="absolute top-3.5 left-3.5 right-3.5 z-20 flex items-center justify-between gap-2 pointer-events-none">
          <div
            className="pointer-events-auto px-3.5 py-1.5 rounded-full flex items-center gap-2 text-[13px] shadow-sm border border-white/75 backdrop-blur-md"
            style={{ backgroundColor: 'rgba(248, 250, 252, 0.86)', color: '#1F2937' }}
          >
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0 border border-black/10"
              style={{ backgroundColor: themeMeta.dot }}
            />
            <span className="font-bold">{titleZh}</span>
            <span className="text-[11px] font-semibold text-slate-500 tabular-nums">
              {entry.codeLabel}
            </span>
            {entry.dimensionsMeters && (
              <span className="text-[11px] font-medium text-slate-500 tabular-nums">
                {entry.dimensionsMeters[0].toFixed(1)}×{entry.dimensionsMeters[1].toFixed(1)}m
              </span>
            )}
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

        {/* Left / Right Item Navigation */}
        {items.length > 1 && (
          <>
            <button
              type="button"
              aria-label="上一個家具"
              onClick={() => onSelectIndex((activeIndex - 1 + items.length) % items.length)}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full flex items-center justify-center border border-white/75 shadow-sm backdrop-blur-md hover:scale-105 active:scale-95 transition cursor-pointer"
              style={{ backgroundColor: 'rgba(248, 250, 252, 0.84)', color: '#1F2937' }}
            >
              ‹
            </button>
            <button
              type="button"
              aria-label="下一個家具"
              onClick={() => onSelectIndex((activeIndex + 1) % items.length)}
              className="absolute right-3.5 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full flex items-center justify-center border border-white/75 shadow-sm backdrop-blur-md hover:scale-105 active:scale-95 transition cursor-pointer"
              style={{ backgroundColor: 'rgba(248, 250, 252, 0.84)', color: '#1F2937' }}
            >
              ›
            </button>
          </>
        )}

        {/* Interactive Stage */}
        <div
          className="w-full h-full flex items-center justify-center cursor-grab active:cursor-grabbing"
          style={{
            transform: `translate(${panPx.x}px, ${panPx.y}px) scale(${zoom})`,
            transformOrigin: 'center center',
          }}
        >
          <div className="relative w-[82%] h-[82%]">
            <canvas
              ref={canvasRef}
              className="w-full h-full object-contain pointer-events-none"
            />

            {showScaleRef && (
              <>
                <img
                  src={protagIsoUrl}
                  alt="1:1 比例參考"
                  className="absolute pointer-events-none select-none object-contain"
                  style={{
                    left: '16%',
                    top: `${entry.anchorUv[1] * 100}%`,
                    height: `${chibiQuadHeightPct.toFixed(2)}%`,
                    width: 'auto',
                    transform: `translate(-50%, -${CHIBI_ANCHOR_V * 100}%)`,
                    opacity: 0.9,
                  }}
                />
                {/* Crisp 1m height tick anchored on the ground line */}
                <div
                  className="absolute pointer-events-none flex items-end gap-1"
                  style={{
                    left: '7%',
                    top: `${entry.anchorUv[1] * 100}%`,
                    height: `${oneMeterPct.toFixed(2)}%`,
                    transform: 'translateY(-100%)',
                  }}
                >
                  <div
                    className="w-1.5 h-full border-l-2 border-t border-b"
                    style={{ borderColor: backdrop === 'dark' ? 'rgba(226,232,240,0.65)' : 'rgba(69,104,114,0.6)' }}
                  />
                  <span
                    className="text-[10px] font-bold tabular-nums leading-none"
                    style={{ color: backdrop === 'dark' ? 'rgba(226,232,240,0.75)' : 'rgba(69,104,114,0.75)' }}
                  >
                    1m
                  </span>
                </div>
              </>
            )}
          </div>
        </div>

        {/* Bottom Floating Single-Row Control Pill */}
        <div
          className="absolute bottom-3.5 left-1/2 -translate-x-1/2 z-20 flex flex-nowrap items-center justify-center gap-1.5 px-3 py-1.5 rounded-full border border-white/80 shadow-md backdrop-blur-md whitespace-nowrap"
          style={{ backgroundColor: 'rgba(248, 250, 252, 0.90)' }}
        >
          {(
            [
              { id: 'graded', label: '實機調光' },
              { id: 'raw', label: '原圖 1:1' },
              { id: 'nh', label: 'NH 法線' },
            ] as const
          ).map((m) => {
            const active = renderMode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                aria-pressed={active}
                onClick={() => setRenderMode(m.id)}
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

          <span className="w-px h-4 bg-slate-900/12 mx-0.5 shrink-0" />

          {(
            [
              { id: 'light', title: '淺白背景', bg: '#F4F7F8' },
              { id: 'dark', title: '深灰背景', bg: '#1E252B' },
              {
                id: 'checker',
                title: '棋盤背景',
                bg: 'repeating-conic-gradient(#cbd5e1 0% 25%, #f8fafc 0% 50%) 50% / 10px 10px',
              },
            ] as const
          ).map((sw) => (
            <button
              key={sw.id}
              type="button"
              aria-label={sw.title}
              aria-pressed={backdrop === sw.id}
              title={sw.title}
              onClick={() => setBackdrop(sw.id)}
              className="w-5 h-5 rounded-full border shrink-0 cursor-pointer"
              style={{
                background: sw.bg,
                borderColor: backdrop === sw.id ? '#4A9379' : 'rgba(15,23,42,0.2)',
                boxShadow: backdrop === sw.id ? '0 0 0 2px rgba(74, 147, 121, 0.28)' : 'none',
              }}
            />
          ))}

          <span className="w-px h-4 bg-slate-900/12 mx-0.5 shrink-0" />

          <button
            type="button"
            aria-pressed={showScaleRef}
            onClick={() => setShowScaleRef((v) => !v)}
            className="px-2.5 py-1 rounded-full text-[12px] font-semibold cursor-pointer whitespace-nowrap"
            style={{
              backgroundColor: showScaleRef ? 'rgba(74, 147, 121, 0.16)' : 'transparent',
              color: showScaleRef ? '#2F6855' : '#64748B',
            }}
          >
            小人 1:1
          </button>
        </div>
      </div>
    </div>
  );
}

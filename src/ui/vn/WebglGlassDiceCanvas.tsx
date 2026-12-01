import { useEffect, useId, useRef, useState, type ReactElement } from 'react';
import type { D4DieKind } from '../../core/socialCheck.ts';

export type DicePoolPhase = 'ready' | 'rolling' | 'done';

export interface D4PoolSlot {
  kind: D4DieKind;
  faces: [number, number, number, number];
  displayValue: number;
}

export interface WebglGlassDiceCanvasProps {
  slots: D4PoolSlot[];
  baseCount: number;
  visibleCount: number;
  lockedCount: number;
  injectedCount: number;
  phase: DicePoolPhase;
  thresholds: { pass: number; good: number; excellent: number };
  maxScore: number;
  onDiceClick?: () => void;
}

interface ProjectedDieOverlay {
  xPct: number;
  yPct: number;
  scale: number;
}

interface ActiveOrb {
  id: number;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  startMs: number;
  durationMs: number;
  color: string;
}

const VERT_SRC = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec3 aBary;

uniform mat4 uProj;
uniform mat4 uView;
uniform mat4 uModel;

out vec3 vWorldPos;
out vec3 vWorldNormal;
out vec3 vBary;

void main() {
  vec4 wp = uModel * vec4(aPos, 1.0);
  vWorldPos = wp.xyz;
  vWorldNormal = mat3(uModel) * aNormal;
  vBary = aBary;
  gl_Position = uProj * uView * wp;
}
`;

const FRAG_SRC = `#version 300 es
precision highp float;

in vec3 vWorldPos;
in vec3 vWorldNormal;
in vec3 vBary;

uniform vec3 uCamPos;
uniform vec3 uCoreColor;
uniform vec3 uRimColor;
uniform float uAlpha;
uniform float uGlowBoost;

out vec4 fragColor;

void main() {
  vec3 N = normalize(vWorldNormal);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(uCamPos - vWorldPos);

  float fresnel = pow(1.0 - max(dot(N, V), 0.0), 1.9);

  vec3 L1 = normalize(vec3(0.55, 0.92, 0.72));
  vec3 L2 = normalize(vec3(-0.70, 0.45, 0.55));
  vec3 H1 = normalize(L1 + V);
  vec3 H2 = normalize(L2 + V);

  float diff = max(dot(N, L1), 0.0) * 0.62 + max(dot(N, L2), 0.0) * 0.28 + 0.30;
  float spec = pow(max(dot(N, H1), 0.0), 38.0) * 0.95 + pow(max(dot(N, H2), 0.0), 24.0) * 0.45;

  float minBary = min(vBary.x, min(vBary.y, vBary.z));
  float edge = 1.0 - smoothstep(0.015, 0.085, minBary);

  vec3 glassCol = mix(uCoreColor * diff, uRimColor, fresnel * 0.52);
  glassCol += vec3(1.0) * (spec * 0.85 + edge * 0.75 + uGlowBoost * 0.14);

  float alpha = clamp(uAlpha + fresnel * 0.28 + edge * 0.30 + spec * 0.22, 0.32, 0.96);
  fragColor = vec4(glassCol, alpha);
}
`;

function compileShader(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader | null {
  const sh = gl.createShader(type);
  if (!sh) return null;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    gl.deleteShader(sh);
    return null;
  }
  return sh;
}

function buildPerspective(fovRad: number, aspect: number, near: number, far: number): Float32Array {
  const f = 1 / Math.tan(fovRad / 2);
  const nf = 1 / (near - far);
  return new Float32Array([
    f / aspect, 0, 0, 0,
    0, f, 0, 0,
    0, 0, (far + near) * nf, -1,
    0, 0, 2 * far * near * nf, 0,
  ]);
}

function buildLookAt(
  eye: [number, number, number],
  center: [number, number, number],
  up: [number, number, number]
): Float32Array {
  let zx = eye[0] - center[0];
  let zy = eye[1] - center[1];
  let zz = eye[2] - center[2];
  const zLen = Math.hypot(zx, zy, zz) || 1;
  zx /= zLen; zy /= zLen; zz /= zLen;

  let xx = up[1] * zz - up[2] * zy;
  let xy = up[2] * zx - up[0] * zz;
  let xz = up[0] * zy - up[1] * zx;
  const xLen = Math.hypot(xx, xy, xz) || 1;
  xx /= xLen; xy /= xLen; xz /= xLen;

  const yx = zy * xz - zz * xy;
  const yy = zz * xx - zx * xz;
  const yz = zx * xy - zy * xx;

  return new Float32Array([
    xx, yx, zx, 0,
    xy, yy, zy, 0,
    xz, yz, zz, 0,
    -(xx * eye[0] + xy * eye[1] + xz * eye[2]),
    -(yx * eye[0] + yy * eye[1] + yz * eye[2]),
    -(zx * eye[0] + zy * eye[1] + zz * eye[2]),
    1,
  ]);
}

function buildModelMatrix(
  tx: number,
  ty: number,
  tz: number,
  rx: number,
  ry: number,
  rz: number,
  scale: number
): Float32Array {
  const cx = Math.cos(rx); const sx = Math.sin(rx);
  const cy = Math.cos(ry); const sy = Math.sin(ry);
  const cz = Math.cos(rz); const sz = Math.sin(rz);

  const m00 = cy * cz * scale;
  const m01 = cy * sz * scale;
  const m02 = -sy * scale;

  const m10 = (sx * sy * cz - cx * sz) * scale;
  const m11 = (sx * sy * sz + cx * cz) * scale;
  const m12 = sx * cy * scale;

  const m20 = (cx * sy * cz + sx * sz) * scale;
  const m21 = (cx * sy * sz - sx * cz) * scale;
  const m22 = cx * cy * scale;

  return new Float32Array([
    m00, m01, m02, 0,
    m10, m11, m12, 0,
    m20, m21, m22, 0,
    tx, ty, tz, 1,
  ]);
}

function projectPoint(
  wx: number,
  wy: number,
  wz: number,
  view: Float32Array,
  proj: Float32Array
): { xPct: number; yPct: number } {
  const vx = view[0] * wx + view[4] * wy + view[8] * wz + view[12];
  const vy = view[1] * wx + view[5] * wy + view[9] * wz + view[13];
  const vz = view[2] * wx + view[6] * wy + view[10] * wz + view[14];
  const vw = view[3] * wx + view[7] * wy + view[11] * wz + view[15];

  const cx = proj[0] * vx + proj[4] * vy + proj[8] * vz + proj[12] * vw;
  const cy = proj[1] * vx + proj[5] * vy + proj[9] * vz + proj[13] * vw;
  const cw = proj[3] * vx + proj[7] * vy + proj[11] * vz + proj[15] * vw;

  const ndcX = cx / (cw || 1);
  const ndcY = cy / (cw || 1);
  return {
    xPct: (ndcX * 0.5 + 0.5) * 100,
    yPct: (-ndcY * 0.5 + 0.5) * 100,
  };
}

function buildTetrahedronGeometry(): Float32Array {
  const r = 0.74;
  const v0: [number, number, number] = [0, r * 1.18, 0];
  const baseY = -r * 0.42;
  const baseR = r * 1.05;
  const v1: [number, number, number] = [0, baseY, baseR];
  const v2: [number, number, number] = [baseR * Math.sin((2 * Math.PI) / 3), baseY, baseR * Math.cos((2 * Math.PI) / 3)];
  const v3: [number, number, number] = [baseR * Math.sin((4 * Math.PI) / 3), baseY, baseR * Math.cos((4 * Math.PI) / 3)];

  const faces: Array<[[number, number, number], [number, number, number], [number, number, number]]> = [
    [v0, v1, v2],
    [v0, v2, v3],
    [v0, v3, v1],
    [v1, v3, v2],
  ];

  const data: number[] = [];
  for (const [a, b, c] of faces) {
    const ux = b[0] - a[0]; const uy = b[1] - a[1]; const uz = b[2] - a[2];
    const vx = c[0] - a[0]; const vy = c[1] - a[1]; const vz = c[2] - a[2];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len; ny /= len; nz /= len;

    data.push(
      a[0], a[1], a[2], nx, ny, nz, 1, 0, 0,
      b[0], b[1], b[2], nx, ny, nz, 0, 1, 0,
      c[0], c[1], c[2], nx, ny, nz, 0, 0, 1
    );
  }
  return new Float32Array(data);
}

function clampWithDeadzone(val: number, minB: number, maxB: number, deadzone = 0.001): number {
  if (minB >= maxB) return minB;
  if (Math.abs(val - minB) < deadzone) return minB;
  if (Math.abs(val - maxB) < deadzone) return maxB;
  return Math.max(minB, Math.min(maxB, val));
}

function getStickerRangeLabel(kind: D4DieKind): string {
  if (kind === 'bonus_half') return '(0-1)';
  if (kind === 'bonus_sure') return '(1)';
  if (kind === 'penalty') return '(-1-0)';
  return '(1-4)';
}

function evalQuadBezier(p0: number, p1: number, p2: number, t: number): number {
  const u = 1 - t;
  return u * u * p0 + 2 * u * t * p1 + t * t * p2;
}

export function WebglGlassDiceCanvas({
  slots,
  baseCount,
  visibleCount,
  lockedCount,
  injectedCount,
  phase,
  thresholds,
  maxScore,
  onDiceClick,
}: WebglGlassDiceCanvasProps): ReactElement {
  const uid = useId().replace(/:/g, '');
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [projections, setProjections] = useState<ProjectedDieOverlay[]>([]);
  const [orbs, setOrbs] = useState<ActiveOrb[]>([]);
  const [orbNow, setOrbNow] = useState<number>(0);
  const [impactFlashPct, setImpactFlashPct] = useState<number | null>(null);

  const latestRef = useRef({
    slots,
    baseCount,
    visibleCount,
    lockedCount,
    phase,
  });
  latestRef.current = { slots, baseCount, visibleCount, lockedCount, phase };

  const rollStartRef = useRef<number>(0);
  const spawnTimeRef = useRef<Map<number, number>>(new Map());
  const prevLockedRef = useRef<number>(0);
  const prevInjectedRef = useRef<number>(0);
  const orbIdRef = useRef<number>(1);

  const barMax = Math.max(8, maxScore);
  const stackedScore = Math.max(
    0,
    slots.slice(0, phase === 'ready' ? 0 : injectedCount).reduce((sum, s) => sum + s.displayValue, 0)
  );
  const fillPct = Math.min(100, (stackedScore / barMax) * 100);
  const passPct = (thresholds.pass / barMax) * 100;
  const goodPct = (thresholds.good / barMax) * 100;
  const excPct = (thresholds.excellent / barMax) * 100;
  const unitMarks = Array.from({ length: Math.max(0, barMax - 1) }, (_, i) => ((i + 1) / barMax) * 100);

  useEffect(() => {
    if (phase === 'rolling') {
      rollStartRef.current = performance.now();
      prevLockedRef.current = 0;
      prevInjectedRef.current = 0;
      setOrbs([]);
      setImpactFlashPct(null);
    } else if (phase === 'ready') {
      rollStartRef.current = 0;
      prevLockedRef.current = 0;
      prevInjectedRef.current = 0;
      setOrbs([]);
      setImpactFlashPct(null);
    }
  }, [phase]);

  useEffect(() => {
    const now = performance.now();
    for (let i = 0; i < visibleCount; i++) {
      if (!spawnTimeRef.current.has(i)) {
        spawnTimeRef.current.set(i, now);
      }
    }
  }, [visibleCount]);

  // Spawn curved trajectory orb (彈道) each time a die lands & locks
  useEffect(() => {
    if (phase !== 'rolling') return;
    if (lockedCount <= prevLockedRef.current) return;

    const now = performance.now();
    const newOrbs: ActiveOrb[] = [];
    for (let idx = prevLockedRef.current; idx < lockedCount; idx++) {
      const slot = slots[idx];
      if (!slot || slot.displayValue === 0) continue;
      const p = projections[idx] ?? {
        xPct: ((idx + 0.5) / Math.max(1, visibleCount)) * 100,
        yPct: 48,
      };
      const nextSum = Math.max(
        0,
        slots.slice(0, idx + 1).reduce((sum, s) => sum + s.displayValue, 0)
      );
      const targetXPct = clampWithDeadzone((nextSum / barMax) * 100, 4, 98);
      const isAmber = idx >= baseCount || (slot.kind === 'base' && slot.displayValue >= 4);
      newOrbs.push({
        id: orbIdRef.current++,
        fromX: p.xPct,
        fromY: clampWithDeadzone(p.yPct, 25, 72),
        toX: targetXPct,
        toY: 96,
        startMs: now,
        durationMs: 320,
        color: slot.displayValue < 0 ? '#D16A6A' : isAmber ? '#DF9651' : '#4899AE',
      });
    }
    prevLockedRef.current = lockedCount;
    if (newOrbs.length > 0) {
      setOrbs((prev) => [...prev, ...newOrbs]);
    }
  }, [phase, lockedCount, slots, projections, visibleCount, barMax, baseCount]);

  // Trigger impact flash on the progress bar when an orb injects
  useEffect(() => {
    if (phase === 'ready') return;
    if (injectedCount > prevInjectedRef.current) {
      prevInjectedRef.current = injectedCount;
      setImpactFlashPct(fillPct);
      const tid = window.setTimeout(() => setImpactFlashPct(null), 320);
      return () => window.clearTimeout(tid);
    }
    return undefined;
  }, [phase, injectedCount, fillPct]);

  // Animate active trajectory orbs smoothly via rAF
  useEffect(() => {
    if (orbs.length === 0) return undefined;
    let raf = 0;
    const step = (now: number) => {
      setOrbNow(now);
      setOrbs((prev) => {
        const alive = prev.filter((o) => now - o.startMs < o.durationMs + 90);
        return alive.length === prev.length ? prev : alive;
      });
      raf = window.requestAnimationFrame(step);
    };
    raf = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(raf);
  }, [orbs.length]);

  // WebGL2 3D Glass Tetrahedron Renderer
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, premultipliedAlpha: false });
    if (!gl) return undefined;

    const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
    if (!vs || !fs) return undefined;

    const prog = gl.createProgram();
    if (!prog) return undefined;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return undefined;

    const vao = gl.createVertexArray();
    const vbo = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, buildTetrahedronGeometry(), gl.STATIC_DRAW);

    const stride = 9 * 4;
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 3 * 4);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 3, gl.FLOAT, false, stride, 6 * 4);

    const uProjLoc = gl.getUniformLocation(prog, 'uProj');
    const uViewLoc = gl.getUniformLocation(prog, 'uView');
    const uModelLoc = gl.getUniformLocation(prog, 'uModel');
    const uCamPosLoc = gl.getUniformLocation(prog, 'uCamPos');
    const uCoreLoc = gl.getUniformLocation(prog, 'uCoreColor');
    const uRimLoc = gl.getUniformLocation(prog, 'uRimColor');
    const uAlphaLoc = gl.getUniformLocation(prog, 'uAlpha');
    const uGlowLoc = gl.getUniformLocation(prog, 'uGlowBoost');

    let rafId = 0;
    const camPos: [number, number, number] = [0, 2.35, 5.35];
    const viewMat = buildLookAt(camPos, [0, 0.05, 0], [0, 1, 0]);

    const render = (now: number) => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = canvas.clientWidth || 320;
      const h = canvas.clientHeight || 132;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }

      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.enable(gl.CULL_FACE);

      const projMat = buildPerspective((36 * Math.PI) / 180, w / Math.max(1, h), 0.1, 30);
      gl.useProgram(prog);
      gl.bindVertexArray(vao);
      gl.uniformMatrix4fv(uProjLoc, false, projMat);
      gl.uniformMatrix4fv(uViewLoc, false, viewMat);
      gl.uniform3fv(uCamPosLoc, camPos);

      const { slots: curSlots, baseCount: curBase, visibleCount: curVis, lockedCount: curLocked, phase: curPhase } =
        latestRef.current;

      const count = Math.min(curVis, curSlots.length);
      const spacing = count >= 5 ? 1.38 : count === 4 ? 1.56 : 1.78;
      const startX = -((count - 1) * spacing) / 2;
      const nextProj: ProjectedDieOverlay[] = [];

      for (let i = 0; i < count; i++) {
        const slot = curSlots[i];
        const isBonus = i >= curBase;
        const isLocked = curPhase === 'done' || (curPhase === 'rolling' && i < curLocked);

        const baseX = startX + i * spacing;
        let wx = baseX;
        let wy = 0;
        const wz = 0;
        let rx = 0.16;
        let ry = i * 0.45;
        let rz = 0;
        let scale = count >= 5 ? 0.88 : 0.98;

        if (curPhase === 'ready') {
          const spawnAt = spawnTimeRef.current.get(i) ?? now;
          const age = Math.min(1, (now - spawnAt) / 520);
          const bounceDrop = isBonus ? (1 - age) * (1 - age) * 1.45 : 0;
          wy = bounceDrop + Math.sin(now * 0.0022 + i * 1.1) * 0.08;
          ry = now * 0.00075 + i * 0.65;
          scale *= isBonus ? 0.55 + 0.45 * age : 1.0;
        } else if (curPhase === 'rolling' && !isLocked) {
          const elapsed = Math.max(0, (now - rollStartRef.current) / 1000);
          const bouncePhase = (elapsed * 1.25 + i * 0.14) % 1;
          wy = Math.abs(Math.sin(bouncePhase * Math.PI)) * 0.88;
          wx = baseX + Math.sin(elapsed * 4.6 + i * 1.7) * 0.12;
          rx = elapsed * (5.2 + i * 0.55);
          ry = elapsed * (6.4 - i * 0.45);
          rz = elapsed * (3.6 + i * 0.38);
        } else if (isLocked) {
          wy = Math.sin(now * 0.0018 + i) * 0.03;
          rx = 0.2;
          ry = 0.0;
          rz = 0.0;
          if (slot.displayValue > 0) scale *= 1.06;
        }

        const modelMat = buildModelMatrix(wx, wy, wz, rx, ry, rz, scale);
        gl.uniformMatrix4fv(uModelLoc, false, modelMat);

        // Saturated Bright-Glass crystal tones (clear contrast on bright card)
        let core: [number, number, number] = [0.16, 0.58, 0.66]; // Vivid sea-glass teal
        let rim: [number, number, number] = [0.85, 0.98, 1.0];
        let alpha = 0.56;
        let glow = isLocked && slot.displayValue > 0 ? 0.75 : 0.2;

        if (slot.kind === 'penalty') {
          core = [0.82, 0.36, 0.36];
          rim = [1.0, 0.88, 0.88];
        } else if (isBonus || (isLocked && slot.kind === 'base' && slot.displayValue >= 4)) {
          core = [0.88, 0.50, 0.16]; // Rich warm amber-gold
          rim = [1.0, 0.94, 0.80];
          glow = isLocked ? 0.95 : 0.42;
        } else if (isLocked && slot.displayValue <= 0) {
          core = [0.58, 0.66, 0.72];
          alpha = 0.38;
          glow = 0.0;
        }

        gl.uniform3fv(uCoreLoc, core);
        gl.uniform3fv(uRimLoc, rim);
        gl.uniform1f(uAlphaLoc, alpha);
        gl.uniform1f(uGlowLoc, glow);

        gl.depthMask(false);
        gl.cullFace(gl.FRONT);
        gl.drawArrays(gl.TRIANGLES, 0, 12);
        gl.cullFace(gl.BACK);
        gl.drawArrays(gl.TRIANGLES, 0, 12);
        gl.depthMask(true);

        const projPt = projectPoint(wx, wy + 0.56, wz, viewMat, projMat);
        nextProj.push({ xPct: projPt.xPct, yPct: projPt.yPct, scale });
      }

      setProjections(nextProj);
      rafId = window.requestAnimationFrame(render);
    };

    rafId = window.requestAnimationFrame(render);
    return () => {
      window.cancelAnimationFrame(rafId);
      gl.deleteBuffer(vbo);
      gl.deleteVertexArray(vao);
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    };
  }, []);

  const shown = slots.slice(0, visibleCount);
  const clickable = phase === 'ready' || phase === 'done';

  const activeTier =
    phase === 'ready' || injectedCount === 0
      ? 'idle'
      : thresholds.pass < barMax && stackedScore >= thresholds.excellent
        ? 'excellent'
        : thresholds.pass < barMax && stackedScore >= thresholds.good
          ? 'good'
          : stackedScore >= thresholds.pass
            ? 'pass'
            : 'fail';

  const barGradient =
    activeTier === 'excellent'
      ? 'linear-gradient(90deg, #67C5C8 0%, #3EB489 50%, #DF9651 100%)'
      : activeTier === 'good'
        ? 'linear-gradient(90deg, #67C5C8 0%, #3EB489 100%)'
        : activeTier === 'pass'
          ? 'linear-gradient(90deg, #88D4DC 0%, #4899AE 100%)'
          : 'linear-gradient(90deg, #B9C7D2 0%, #8EA5B4 100%)';

  const doneHeadline =
    activeTier === 'excellent'
      ? '大成功！'
      : activeTier === 'pass' || activeTier === 'good'
        ? '通過！'
        : '未達標';

  return (
    <div className="relative space-y-2.5">
      {/* Trajectory Orb SVG Layer bridging Dice -> Progress Bar */}
      {orbs.length > 0 && (
        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-x-0 top-0 w-full h-[176px] z-30 overflow-visible"
          aria-hidden="true"
        >
          {orbs.map((orb) => {
            const rawT = Math.min(1, Math.max(0, (orbNow - orb.startMs) / orb.durationMs));
            const t = 1 - Math.pow(1 - rawT, 2.2);
            const ctrlX = (orb.fromX + orb.toX) * 0.5 + (orb.fromX < orb.toX ? -10 : 10);
            const ctrlY = Math.min(orb.fromY, orb.toY) - 18;
            const curX = evalQuadBezier(orb.fromX, ctrlX, orb.toX, t);
            const curY = evalQuadBezier(orb.fromY, ctrlY, orb.toY, t);
            const trailT = Math.max(0, t - 0.22);
            const prevX = evalQuadBezier(orb.fromX, ctrlX, orb.toX, trailT);
            const prevY = evalQuadBezier(orb.fromY, ctrlY, orb.toY, trailT);
            const fade = rawT >= 1 ? Math.max(0, 1 - (orbNow - orb.startMs - orb.durationMs) / 90) : 1;

            return (
              <g key={orb.id} opacity={fade}>
                <line
                  x1={prevX}
                  y1={prevY}
                  x2={curX}
                  y2={curY}
                  stroke={orb.color}
                  strokeWidth="2.6"
                  strokeLinecap="round"
                  opacity="0.55"
                />
                <circle cx={curX} cy={curY} r="2.8" fill={orb.color} />
                <circle cx={curX} cy={curY} r="1.4" fill="#FFFFFF" />
              </g>
            );
          })}
        </svg>
      )}

      {/* 3D WebGL2 Glass Dice Stage */}
      <div className="relative">
        <button
          type="button"
          onClick={clickable ? onDiceClick : undefined}
          disabled={!clickable}
          className={`relative w-full h-[132px] rounded-2xl border border-white/85 overflow-hidden transition-transform ${
            clickable ? 'cursor-pointer hover:scale-[1.01] active:scale-[0.985]' : 'cursor-default'
          }`}
          style={{
            background:
              'linear-gradient(180deg, rgba(255,255,255,0.58) 0%, rgba(232,245,248,0.44) 100%)',
            boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.9)',
          }}
          aria-label={phase === 'ready' ? 'Roll D4' : phase === 'done' ? 'Continue' : 'Rolling'}
        >
          <canvas ref={canvasRef} className="w-full h-full block" />

          {/* Projected 2D Stickers (Ready) & Number Popups (Rolling/Done) */}
          <div className="pointer-events-none absolute inset-0">
            {shown.map((slot, idx) => {
              const p = projections[idx] ?? {
                xPct: ((idx + 0.5) / Math.max(1, shown.length)) * 100,
                yPct: 36,
                scale: 1,
              };
              const isBonus = idx >= baseCount;
              const isLocked = phase === 'done' || (phase === 'rolling' && idx < lockedCount);
              const stickerLabel = getStickerRangeLabel(slot.kind);

              return (
                <div
                  key={idx}
                  className="absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center gap-0.5"
                  style={{ left: `${p.xPct}%`, top: `${clampWithDeadzone(p.yPct, 18, 78)}%` }}
                >
                  {phase === 'ready' && isBonus && (
                    <span
                      className="nagi-d8-bonus-spawn px-2 py-0.5 rounded-full text-[10px] font-black border border-white shadow-md whitespace-nowrap"
                      style={{
                        backgroundColor: slot.kind === 'penalty' ? '#D16A6A' : '#DF9651',
                        color: '#FFFFFF',
                      }}
                    >
                      {stickerLabel}
                    </span>
                  )}

                  {isLocked && (
                    <span
                      className="nagi-pop-in px-2.5 py-0.5 rounded-full text-[13px] font-black border-2 border-white shadow-lg tabular-nums"
                      style={{
                        backgroundColor:
                          slot.displayValue <= 0
                            ? 'rgba(130, 146, 158, 0.92)'
                            : isBonus || (slot.kind === 'base' && slot.displayValue >= 4)
                              ? '#DF9651'
                              : '#4899AE',
                        color: '#FFFFFF',
                      }}
                    >
                      {slot.displayValue > 0 ? `+${slot.displayValue}` : slot.displayValue}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </button>

        {phase === 'done' && (
          <div className="absolute top-2 inset-x-0 flex justify-center pointer-events-none">
            <div
              className="nagi-pop-in px-3.5 py-1 rounded-full border-2 border-white shadow-lg text-[14px] font-black tracking-wide"
              style={{
                background:
                  activeTier === 'excellent'
                    ? 'linear-gradient(135deg, #F5C787 0%, #DF9651 100%)'
                    : activeTier === 'pass' || activeTier === 'good'
                      ? 'linear-gradient(135deg, #6CD0B0 0%, #3E9E7D 100%)'
                      : 'rgba(248, 232, 234, 0.96)',
                color: activeTier === 'fail' || activeTier === 'idle' ? '#A84854' : '#FFFFFF',
              }}
            >
              {doneHeadline}
            </div>
          </div>
        )}
      </div>

      {/* Minimal Threshold Numbers + Crisp Dark-Ink Marker + Segmented Stacking Bar */}
      <div className="px-1 space-y-1">
        <div className="relative h-6 text-[11px] font-black tabular-nums">
          <span
            className="absolute left-0 bottom-0 -translate-x-0"
            style={{ color: 'var(--nagi-ink-soft)' }}
          >
            0
          </span>
          <div
            className="absolute bottom-0 -translate-x-1/2 flex flex-col items-center leading-none transition-transform duration-200"
            style={{
              left: `${passPct}%`,
              color: activeTier === 'pass' || activeTier === 'good' || activeTier === 'excellent' ? '#2F7487' : 'var(--nagi-ink-soft)',
              transform: activeTier === 'pass' ? 'scale(1.16)' : 'scale(1)',
            }}
          >
            <span>{thresholds.pass}</span>
            <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true" className="-mt-0.5">
              <path d="M8 12L3 5h10z" fill="#1E2E38" />
            </svg>
          </div>
          <span
            className="absolute bottom-0 -translate-x-1/2 transition-transform duration-200"
            style={{
              left: `${goodPct}%`,
              color: activeTier === 'good' || activeTier === 'excellent' ? '#257B5A' : 'var(--nagi-ink-soft)',
              transform: activeTier === 'good' ? 'scale(1.16)' : 'scale(1)',
            }}
          >
            {thresholds.good}
          </span>
          <span
            className="absolute bottom-0 -translate-x-1/2 transition-transform duration-200"
            style={{
              left: `${excPct}%`,
              color: activeTier === 'excellent' ? '#9A5414' : 'var(--nagi-ink-soft)',
              transform: activeTier === 'excellent' ? 'scale(1.18)' : 'scale(1)',
            }}
          >
            {thresholds.excellent}
          </span>
        </div>

        {/* Segmented Progress Track */}
        <div
          className="relative h-3.5 rounded-full overflow-hidden border border-white/95 shadow-inner"
          style={{ backgroundColor: 'rgba(226, 234, 240, 0.72)' }}
        >
          <div
            className="absolute inset-y-0 left-0"
            style={{ width: `${passPct}%`, backgroundColor: 'rgba(180, 194, 204, 0.22)' }}
          />
          <div
            className="absolute inset-y-0"
            style={{
              left: `${passPct}%`,
              width: `${goodPct - passPct}%`,
              backgroundColor: 'rgba(103, 197, 200, 0.16)',
            }}
          />
          <div
            className="absolute inset-y-0"
            style={{
              left: `${goodPct}%`,
              width: `${excPct - goodPct}%`,
              backgroundColor: 'rgba(62, 180, 137, 0.16)',
            }}
          />
          <div
            className="absolute inset-y-0 right-0"
            style={{ left: `${excPct}%`, backgroundColor: 'rgba(245, 195, 126, 0.22)' }}
          />

          <div
            className="relative h-full rounded-full transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
            style={{
              width: `${fillPct}%`,
              background: barGradient,
              boxShadow: '0 0 10px rgba(72, 153, 174, 0.32)',
            }}
          />

          {impactFlashPct !== null && (
            <span
              key={`${uid}-${injectedCount}`}
              className="nagi-d8-ripple pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-5 h-5 rounded-full border-2 border-white"
              style={{
                left: `${impactFlashPct}%`,
                backgroundColor: 'rgba(255, 255, 255, 0.65)',
              }}
            />
          )}

          {unitMarks.map((pct, i) => (
            <div
              key={`unit-${i}`}
              className="absolute inset-y-0 w-[1px] bg-white/45"
              style={{ left: `${pct}%` }}
            />
          ))}

          {[passPct, ...(thresholds.pass < barMax ? [goodPct, excPct] : [])].map((pct, i) => (
            <div
              key={i}
              className={`absolute inset-y-0 ${i === 0 ? 'w-[2.5px] bg-[#2F7487]/85' : 'w-[1.5px] bg-white/90'}`}
              style={{ left: `${pct}%` }}
            />
          ))}
        </div>

        {/* Clean Total Readout + Animated Triangle Continue Indicator (Zero Explanatory Text) */}
        <div className="flex items-center justify-between pt-0.5">
          <div className="flex items-center gap-1.5 text-[11px] font-extrabold tabular-nums">
            <span style={{ color: 'var(--nagi-ink-soft)' }}>累計點數</span>
            <span
              key={injectedCount}
              className={`px-2.5 py-0.5 rounded-full border border-white shadow-sm ${
                injectedCount > 0 ? 'nagi-d4-inject-pulse' : ''
              }`}
              style={{
                backgroundColor:
                  activeTier === 'excellent'
                    ? '#DF9651'
                    : activeTier === 'good'
                      ? '#3EB489'
                      : activeTier === 'pass'
                        ? '#4899AE'
                        : 'rgba(255,255,255,0.9)',
                color:
                  activeTier === 'idle' || activeTier === 'fail' ? 'var(--nagi-ink)' : '#FFFFFF',
              }}
            >
              {stackedScore}
            </span>
          </div>

          {phase === 'done' && (
            <button
              type="button"
              onClick={onDiceClick}
              aria-label="繼續"
              className="nagi-vn-continue-bob w-8 h-6 rounded-full border border-white shadow-sm flex items-center justify-center cursor-pointer transition-transform hover:scale-105 active:scale-95"
              style={{
                background: 'linear-gradient(135deg, #67C5C8 0%, #4899AE 100%)',
                color: '#FFFFFF',
              }}
            >
              <svg width="11" height="9" viewBox="0 0 11 9" fill="currentColor" aria-hidden="true">
                <polygon points="1,1 10,1 5.5,8" />
              </svg>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

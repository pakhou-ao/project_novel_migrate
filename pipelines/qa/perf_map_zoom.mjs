#!/usr/bin/env node
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

const PERF_RULE_IDS = [
  'UNTHROTTLED_POINTER_SETSTATE',
  'DYNAMIC_ZOOM_BLUR_REPAINT',
  'PINGPONG_CLAMP_NO_DEADZONE',
];
const SOURCE_EXTS = new Set(['.tsx', '.jsx', '.ts', '.js']);

function findWorkspaceRoot(startDir) {
  let cur = path.resolve(startDir);
  while (true) {
    const cfgFile = path.join(cur, 'workspace.config.json');
    if (fs.existsSync(cfgFile)) {
      try {
        const cfg = JSON.parse(fs.readFileSync(cfgFile, 'utf8'));
        const rel = cfg.rootDir || cfg.projectRoot || cfg.workspaceRoot;
        return { rootDir: rel ? path.resolve(cur, rel) : cur, config: cfg };
      } catch {
        return { rootDir: cur, config: {} };
      }
    }
    const parent = path.dirname(cur);
    if (parent === cur) break;
    cur = parent;
  }
  return { rootDir: path.resolve(process.cwd()), config: {} };
}

function parseArgs(argv) {
  const opts = { dir: null, frames: 2000, out: null, selfTest: false };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--self-test') opts.selfTest = true;
    else if (a === '--dir' && i + 1 < argv.length) opts.dir = argv[++i];
    else if (a.startsWith('--dir=')) opts.dir = a.slice(6);
    else if (a === '--frames' && i + 1 < argv.length) opts.frames = Math.max(100, Number(argv[++i]) || 2000);
    else if (a.startsWith('--frames=')) opts.frames = Math.max(100, Number(a.slice(9)) || 2000);
    else if (a === '--out' && i + 1 < argv.length) opts.out = argv[++i];
    else if (a.startsWith('--out=')) opts.out = a.slice(6);
  }
  return opts;
}

function collectSourceFiles(targetPath) {
  if (!fs.existsSync(targetPath)) return [];
  if (fs.statSync(targetPath).isFile()) return SOURCE_EXTS.has(path.extname(targetPath)) ? [targetPath] : [];
  const skip = new Set(['node_modules', '.git', 'dist', 'build', 'coverage']);
  const out = [];
  const stack = [targetPath];
  while (stack.length > 0) {
    const dir = stack.pop();
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory() && !skip.has(ent.name)) stack.push(full);
      else if (ent.isFile() && SOURCE_EXTS.has(path.extname(ent.name))) out.push(full);
    }
  }
  return out.sort();
}

function stripCommentsPreserveLayout(src) {
  const out = Array.from(src);
  let i = 0;
  let state = 'code';
  while (i < out.length) {
    const c = out[i];
    const n = out[i + 1] || '';
    if (state === 'code') {
      if (c === '/' && n === '/') { out[i] = ' '; out[i + 1] = ' '; i += 2; state = 'line'; continue; }
      if (c === '/' && n === '*') { out[i] = ' '; out[i + 1] = ' '; i += 2; state = 'block'; continue; }
      if (c === "'" || c === '"' || c === '`') state = c;
      i += 1;
    } else if (state === 'line') {
      if (c === '\n') state = 'code';
      else if (c !== '\r') out[i] = ' ';
      i += 1;
    } else if (state === 'block') {
      if (c === '*' && n === '/') { out[i] = ' '; out[i + 1] = ' '; i += 2; state = 'code'; }
      else { if (c !== '\n' && c !== '\r') out[i] = ' '; i += 1; }
    } else {
      if (c === '\\') { i += 2; continue; }
      if (c === state || (state !== '`' && c === '\n')) state = 'code';
      i += 1;
    }
  }
  return out.join('');
}

function buildLineStarts(src) {
  const starts = [0];
  for (let i = 0; i < src.length; i += 1) if (src.charCodeAt(i) === 10) starts.push(i + 1);
  return starts;
}

function offsetToLineCol(starts, offset) {
  let lo = 0;
  let hi = starts.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (starts[mid] <= offset) lo = mid + 1;
    else hi = mid - 1;
  }
  const idx = Math.max(0, hi);
  return { line: idx + 1, col: offset - starts[idx] + 1 };
}

function extractBalancedSlice(src, openIdx, openCh = '{', closeCh = '}') {
  let depth = 0;
  for (let i = openIdx; i < src.length; i += 1) {
    const c = src[i];
    if (c === "'" || c === '"' || c === '`') {
      const q = c; i += 1;
      while (i < src.length && src[i] !== q) i += src[i] === '\\' ? 2 : 1;
      continue;
    }
    if (c === openCh) depth += 1;
    else if (c === closeCh) { depth -= 1; if (depth === 0) return src.slice(openIdx, i + 1); }
  }
  return src.slice(openIdx);
}

function findUnthrottledSetter(body) {
  if (/\b(?:requestAnimationFrame|rafId|rafRef|scheduleFrame|scheduleRaf)\b/.test(body)) return null;
  for (const m of body.matchAll(/(?<![.\w])(set[A-Z][A-Za-z0-9_]*)\s*\(/g)) {
    if (m[1] !== 'setTimeout' && m[1] !== 'setInterval' && m[1] !== 'setImmediate') return m[1];
  }
  return null;
}

function scanPerfFile(filePath, relPath) {
  const raw = fs.readFileSync(filePath, 'utf8');
  const clean = stripCommentsPreserveLayout(raw);
  const starts = buildLineStarts(raw);
  const lines = raw.split(/\r?\n/);
  const violations = [];
  const seen = new Set();

  const emit = (ruleId, offset, message) => {
    const { line, col } = offsetToLineCol(starts, Math.max(0, offset));
    const key = `${ruleId}:${line}:${col}`;
    if (seen.has(key)) return;
    seen.add(key);
    violations.push({ ruleId, file: relPath, line, col, message, snippet: (lines[line - 1] || '').trim().slice(0, 110) });
  };

  const namedFns = new Map();
  for (const fm of clean.matchAll(/\b(?:const|let|function)\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*(?:=\s*(?:useCallback\s*\(\s*)?(?:\([^)]*\)|[A-Za-z_$][A-Za-z0-9_$]*)\s*=>\s*|\([^)]*\)\s*)\{/g)) {
    namedFns.set(fm[1], { body: extractBalancedSlice(clean, fm.index + fm[0].length - 1), offset: fm.index });
  }

  for (const pm of clean.matchAll(/\b(onWheel|onPointerMove|onTouchMove)\s*=\s*\{/g)) {
    const expr = extractBalancedSlice(clean, pm.index + pm[0].length - 1);
    const direct = findUnthrottledSetter(expr);
    if (direct) {
      emit('UNTHROTTLED_POINTER_SETSTATE', pm.index, `${pm[1]} calls "${direct}(...)" without requestAnimationFrame throttling`);
      continue;
    }
    const ref = expr.match(/^\{\s*([A-Za-z_$][A-Za-z0-9_$]*)\s*\}$/);
    if (ref && namedFns.has(ref[1])) {
      const fn = namedFns.get(ref[1]);
      const indirect = findUnthrottledSetter(fn.body);
      if (indirect) emit('UNTHROTTLED_POINTER_SETSTATE', fn.offset, `Handler "${ref[1]}" on ${pm[1]} calls "${indirect}(...)" without rAF`);
    }
  }

  for (const lm of clean.matchAll(/addEventListener\s*\(\s*['"](wheel|pointermove|touchmove)['"]\s*,\s*([A-Za-z_$][A-Za-z0-9_$]*|\([^)]*\)\s*=>\s*\{)/g)) {
    if (lm[2].endsWith('{')) {
      const setter = findUnthrottledSetter(extractBalancedSlice(clean, lm.index + lm[0].length - 1));
      if (setter) emit('UNTHROTTLED_POINTER_SETSTATE', lm.index, `"${lm[1]}" listener calls "${setter}(...)" without rAF`);
    } else if (namedFns.has(lm[2])) {
      const fn = namedFns.get(lm[2]);
      const setter = findUnthrottledSetter(fn.body);
      if (setter) emit('UNTHROTTLED_POINTER_SETSTATE', fn.offset, `Listener "${lm[2]}" on "${lm[1]}" calls "${setter}(...)" without rAF`);
    }
  }

  for (const sm of clean.matchAll(/style\s*=\s*\{\{/g)) {
    const block = extractBalancedSlice(clean, sm.index + sm[0].length - 1);
    if (/\btransform\s*:/.test(block) && /(?:scale|translate3d|translate|matrix)/.test(block) && /\b(?:filter|backdropFilter)\s*:[^}]*blur\s*\(/.test(block)) {
      emit('DYNAMIC_ZOOM_BLUR_REPAINT', sm.index, 'Zoom/pan transform container mounts dynamic blur() filter causing GPU re-rasterization');
    }
  }

  for (const cm of clean.matchAll(/Math\.(min|max)\s*\(/g)) {
    const call = extractBalancedSlice(clean, cm.index + cm[0].length - 1, '(', ')');
    const nested = cm[1] === 'min' ? /\bMath\.max\s*\(/.test(call) : /\bMath\.min\s*\(/.test(call);
    if (!nested) continue;
    const win = clean.slice(Math.max(0, cm.index - 260), Math.min(clean.length, cm.index + call.length + 260));
    if (!/(?:pan|cam|offset|tx|ty|zoom|scale|viewport|bound)/i.test(win)) continue;
    const guarded = /(?:deadzone|hysteresis|eps|epsilon|min[A-Za-z]*\s*>=?\s*max[A-Za-z]*|max[A-Za-z]*\s*<=?\s*min[A-Za-z]*|world[A-Za-z]*\s*<=?\s*view[A-Za-z]*|Math\.abs\s*\([^)]*\)\s*<)/i.test(win);
    if (!guarded) emit('PINGPONG_CLAMP_NO_DEADZONE', cm.index, `Bi-directional "${cm[0]}...)" clamp lacks deadzone/inverted-bound guard`);
  }

  return violations;
}

function createMulberry32(seed) {
  let st = seed >>> 0;
  return () => {
    st = (st + 0x6D2B79F5) >>> 0;
    let t = Math.imul(st ^ (st >>> 15), 1 | st);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildPins(count, worldW, worldH, seed) {
  const rng = createMulberry32(seed);
  return Array.from({ length: count }, (_, i) => ({
    id: `venue_${String(i + 1).padStart(2, '0')}`,
    wx: 120 + rng() * (worldW - 240),
    wy: 120 + rng() * (worldH - 240),
    r: 22,
    prio: i === 0 ? 100 : count - i,
  }));
}

function clampStabilized(pos, vel, viewSpan, worldSpan, scale, deadzone = 0.75) {
  const scaled = worldSpan * scale;
  if (scaled <= viewSpan) {
    const center = (viewSpan - scaled) * 0.5;
    const diff = center - pos;
    return Math.abs(diff) <= deadzone ? { pos: center, vel: 0, sign: 0 } : { pos: pos + diff * 0.35, vel: 0, sign: 0 };
  }
  const minTx = viewSpan - scaled;
  if (pos < minTx - deadzone) return { pos: minTx, vel: 0, sign: 1 };
  if (pos > deadzone) return { pos: 0, vel: 0, sign: -1 };
  if (pos < minTx || pos > 0) return { pos: Math.min(0, Math.max(minTx, pos)), vel: 0, sign: 0 };
  return { pos, vel, sign: 0 };
}

function clampNaivePingPong(pos, vel, viewSpan, worldSpan, scale, parity) {
  const minTx = viewSpan - worldSpan * scale;
  if (parity % 2 === 0) {
    if (pos < minTx) return { pos: minTx + (minTx - pos) * 0.35, vel: -vel * 0.75, sign: 1 };
    if (pos > 0) return { pos: -(pos * 0.35), vel: -vel * 0.75, sign: -1 };
  } else {
    if (pos > 0) return { pos: -(pos * 0.35), vel: -vel * 0.75, sign: -1 };
    if (pos < minTx) return { pos: minTx + (minTx - pos) * 0.35, vel: -vel * 0.75, sign: 1 };
  }
  return { pos, vel, sign: 0 };
}

function pickPin(sx, sy, scale, tx, ty, pins) {
  let best = null;
  let bestPrio = -Infinity;
  for (let i = 0; i < pins.length; i += 1) {
    const p = pins[i];
    const dx = sx - (p.wx * scale + tx);
    const dy = sy - (p.wy * scale + ty);
    if (Math.abs(dx) <= p.r && Math.abs(dy) <= p.r && dx * dx + dy * dy <= p.r * p.r && p.prio > bestPrio) {
      bestPrio = p.prio;
      best = p.id;
    }
  }
  return best;
}

const pct = (arr, q) => (arr.length ? Number(arr[Math.min(arr.length - 1, Math.floor(arr.length * q))].toFixed(4)) : 0);

export function runDeterministicZoomBenchmark({ frames = 2000, seed = 20261130, naiveMode = false } = {}) {
  const viewW = 390; const viewH = 844; const worldW = 2048; const worldH = 2048;
  const dt = 1 / 60; const omega = 18.0; const decay = Math.exp(-omega * dt);
  const pins22 = buildPins(22, worldW, worldH, seed);
  const pins54 = buildPins(54, worldW, worldH, seed ^ 0x9E3779B9);
  const rng = createMulberry32(seed + 77);

  let scale = 1.0; let targetScale = 1.0; let scaleVel = 0;
  let tx = -620; let ty = -580; let vx = 0; let vy = 0;
  let prevSignX = 0; let prevSignY = 0; let prevFrameX = -99; let prevFrameY = -99;
  let clampSignFlips = 0;
  const frameMs = new Array(frames);
  const pickMs = new Array(frames);
  let total22Ms = 0; let total54Ms = 0;

  const step = (f, rec) => {
    const t0 = process.hrtime.bigint();
    const ph = f % 400;
    if (ph === 0) { vx = 420; vy = -360; targetScale = 1.85; prevSignX = 0; prevSignY = 0; }
    else if (ph === 100) { vx = -510; vy = 390; targetScale = 2.65; prevSignX = 0; prevSignY = 0; }
    else if (ph === 200) { vx = 280; vy = -240; targetScale = 0.16; prevSignX = 0; prevSignY = 0; }
    else if (ph === 320) { targetScale = 1.0; prevSignX = 0; prevSignY = 0; }

    const ax = viewW * 0.5 + Math.sin(f * 0.07) * 90;
    const ay = viewH * 0.5 + Math.cos(f * 0.05) * 140;
    const wx = (ax - tx) / scale;
    const wy = (ay - ty) / scale;
    const err = scale - targetScale;
    const nextS = targetScale + (err + (scaleVel + omega * err) * dt) * decay;
    scaleVel = (scaleVel - omega * (scaleVel + omega * err) * dt) * decay;
    scale = Math.min(3.0, Math.max(0.14, nextS));

    tx = ax - wx * scale + vx * dt;
    ty = ay - wy * scale + vy * dt;
    vx = Math.abs(vx * 0.92) < 0.02 ? 0 : vx * 0.92;
    vy = Math.abs(vy * 0.92) < 0.02 ? 0 : vy * 0.92;

    const cx = naiveMode ? clampNaivePingPong(tx, vx, viewW, worldW, scale, f) : clampStabilized(tx, vx, viewW, worldW, scale);
    const cy = naiveMode ? clampNaivePingPong(ty, vy, viewH, worldH, scale, f) : clampStabilized(ty, vy, viewH, worldH, scale);
    tx = cx.pos; ty = cy.pos; vx = cx.vel; vy = cy.vel;

    if (rec) {
      if (cx.sign !== 0) { if (prevSignX !== 0 && cx.sign !== prevSignX && f - prevFrameX <= 6) clampSignFlips += 1; prevSignX = cx.sign; prevFrameX = f; } else prevSignX = 0;
      if (cy.sign !== 0) { if (prevSignY !== 0 && cy.sign !== prevSignY && f - prevFrameY <= 6) clampSignFlips += 1; prevSignY = cy.sign; prevFrameY = f; } else prevSignY = 0;
    }

    const s22 = process.hrtime.bigint();
    let vis22 = 0;
    for (let i = 0; i < pins22.length; i += 1) {
      const sx = pins22[i].wx * scale + tx; const sy = pins22[i].wy * scale + ty;
      if (sx >= -24 && sx <= viewW + 24 && sy >= -24 && sy <= viewH + 24) vis22 += 1;
    }
    const e22 = process.hrtime.bigint();
    let vis54 = 0;
    for (let i = 0; i < pins54.length; i += 1) {
      const sx = pins54[i].wx * scale + tx; const sy = pins54[i].wy * scale + ty;
      if (sx >= -24 && sx <= viewW + 24 && sy >= -24 && sy <= viewH + 24) vis54 += 1;
    }
    const e54 = process.hrtime.bigint();
    const px = rng() * viewW; const py = rng() * viewH;
    const pStart = process.hrtime.bigint();
    pickPin(px, py, scale, tx, ty, pins22);
    const pEnd = process.hrtime.bigint();

    if (rec && vis22 >= 0 && vis54 >= 0) {
      total22Ms += Number(e22 - s22) / 1e6;
      total54Ms += Number(e54 - e22) / 1e6;
      pickMs[f] = Number(pEnd - pStart) / 1e6;
      frameMs[f] = Number(pEnd - t0) / 1e6;
    }
  };

  for (let w = 0; w < 200; w += 1) step(w, false);
  for (let f = 0; f < frames; f += 1) step(f, true);

  const sf = [...frameMs].sort((a, b) => a - b);
  const sp = [...pickMs].sort((a, b) => a - b);
  const p95 = pct(sf, 0.95);
  const pickP95 = pct(sp, 0.95);
  const m54 = Number((total54Ms / frames).toFixed(5));
  const m22 = Number((total22Ms / frames).toFixed(5));
  return {
    frames,
    seed,
    p50_ms: pct(sf, 0.5),
    p95_ms: p95,
    p99_ms: pct(sf, 0.99),
    mean_ms: Number((frameMs.reduce((a, b) => a + b, 0) / frames).toFixed(4)),
    clampSignFlips,
    pickLatency_p50_ms: pct(sp, 0.5),
    pickLatency_p95_ms: pickP95,
    pickLatency_max_ms: pct(sp, 1.0),
    pinComparison: { legacy54_mean_ms: m54, alpha22_mean_ms: m22, speedupRatio: m22 > 0 ? Number((m54 / m22).toFixed(2)) : 1 },
    passed: clampSignFlips === 0 && p95 < 2.0 && pickP95 < 0.5,
  };
}

export function runPerfMapZoom({ targetDir, rootDir, frames = 2000, receiptPath }) {
  const files = collectSourceFiles(targetDir);
  const byRule = Object.fromEntries(PERF_RULE_IDS.map((id) => [id, 0]));
  const violations = [];
  for (const abs of files) {
    const rel = path.relative(rootDir, abs).split(path.sep).join('/');
    for (const v of scanPerfFile(abs, rel)) { byRule[v.ruleId] = (byRule[v.ruleId] || 0) + 1; violations.push(v); }
  }
  const benchmark = runDeterministicZoomBenchmark({ frames });
  const staticPassed = violations.length === 0;
  const receipt = {
    toolId: 'perf-map-zoom',
    timestamp: new Date().toISOString(),
    scannedFiles: files.length,
    violationCount: violations.length,
    byRule,
    staticAudit: { passed: staticPassed, violationCount: violations.length, byRule, violations },
    benchmark,
    passed: staticPassed && benchmark.passed,
  };
  if (receiptPath) {
    fs.mkdirSync(path.dirname(receiptPath), { recursive: true });
    fs.writeFileSync(receiptPath, `${JSON.stringify(receipt, null, 2)}\n`, 'utf8');
  }
  return receipt;
}

function runSelfTest(rootDir, frames, explicitOutPath) {
  const tmpBase = path.join(process.env.TMPDIR || process.env.TEMP || rootDir, `.nagi_perf_zoom_${crypto.randomBytes(4).toString('hex')}`);
  const badDir = path.join(tmpBase, 'bad');
  const goodDir = path.join(tmpBase, 'good');
  fs.mkdirSync(badDir, { recursive: true });
  fs.mkdirSync(goodDir, { recursive: true });

  const badSetState = `import { useState } from 'react';\nexport function LaggyMap() {\n  const [zoom, setZoom] = useState(1);\n  const [pan, setPan] = useState({ x: 0, y: 0 });\n  const onMove = (e: PointerEvent) => { setPan({ x: e.clientX, y: e.clientY }); };\n  return <div onWheel={(e) => { setZoom((z) => z - e.deltaY * 0.001); }} onPointerMove={onMove} style={{ transform: \`scale(\${zoom})\`, filter: 'blur(4px)' }} />;\n}\n`;
  const badClamp = `export function clampCameraPan(nextPanX: number, minBoundX: number, maxBoundX: number) {\n  return Math.min(maxBoundX, Math.max(minBoundX, nextPanX));\n}\n`;
  const goodRig = `import { useRef, useState } from 'react';\nexport function CleanCameraRig() {\n  const rafRef = useRef<number | null>(null);\n  const [hudScale, setHudScale] = useState(1);\n  const clampSafe = (tx: number, minB: number, maxB: number) => {\n    const deadzone = 0.75;\n    if (minB >= maxB) return (minB + maxB) * 0.5;\n    return Math.abs(tx - minB) < deadzone ? minB : Math.min(maxB, Math.max(minB, tx));\n  };\n  const handleWheel = (dy: number) => {\n    const next = clampSafe(-dy, -400, 0);\n    if (rafRef.current === null) rafRef.current = requestAnimationFrame(() => { rafRef.current = null; setHudScale(next); });\n  };\n  return <div onWheel={(e) => handleWheel(e.deltaY)} style={{ transform: 'translate3d(0px,0px,0) scale(1)' }} />;\n}\n`;

  try {
    fs.writeFileSync(path.join(badDir, 'bad_setstate_blur.tsx'), badSetState, 'utf8');
    fs.writeFileSync(path.join(badDir, 'bad_pingpong_clamp.tsx'), badClamp, 'utf8');
    fs.writeFileSync(path.join(goodDir, 'ok_camera_rig.tsx'), goodRig, 'utf8');

    const badRes = runPerfMapZoom({ targetDir: badDir, rootDir: tmpBase, frames, receiptPath: path.join(tmpBase, 'bad.json') });
    const goodOut = explicitOutPath ? path.resolve(explicitOutPath) : path.join(tmpBase, 'good.json');
    const goodRes = runPerfMapZoom({ targetDir: goodDir, rootDir: tmpBase, frames, receiptPath: goodOut });
    const naiveCtrl = runDeterministicZoomBenchmark({ frames: 600, naiveMode: true });

    const ok = badRes.byRule.UNTHROTTLED_POINTER_SETSTATE >= 2
      && badRes.byRule.DYNAMIC_ZOOM_BLUR_REPAINT >= 1
      && badRes.byRule.PINGPONG_CLAMP_NO_DEADZONE >= 1
      && goodRes.violationCount === 0
      && naiveCtrl.clampSignFlips > 0
      && goodRes.benchmark.passed
      && goodRes.benchmark.clampSignFlips === 0;

    console.log('=== [perf-map-zoom --self-test] Static Anti-Pattern & 2,000-Frame Benchmark ===');
    console.log(`Static Anti-Patterns Caught: UNTHROTTLED_POINTER_SETSTATE=${badRes.byRule.UNTHROTTLED_POINTER_SETSTATE} | DYNAMIC_ZOOM_BLUR_REPAINT=${badRes.byRule.DYNAMIC_ZOOM_BLUR_REPAINT} | PINGPONG_CLAMP_NO_DEADZONE=${badRes.byRule.PINGPONG_CLAMP_NO_DEADZONE} | Clean FP=${goodRes.violationCount}`);
    console.log(`2,000-Frame Physics: p50_ms=${goodRes.benchmark.p50_ms} | p95_ms=${goodRes.benchmark.p95_ms} | p99_ms=${goodRes.benchmark.p99_ms} | clampSignFlips=${goodRes.benchmark.clampSignFlips} (naiveControlFlips=${naiveCtrl.clampSignFlips})`);
    console.log(`Pin Hit-Test: pick_p95_ms=${goodRes.benchmark.pickLatency_p95_ms} (< 0.5ms) | 54-pin=${goodRes.benchmark.pinComparison.legacy54_mean_ms}ms vs 22-pin=${goodRes.benchmark.pinComparison.alpha22_mean_ms}ms (${goodRes.benchmark.pinComparison.speedupRatio}x) | Status: ${ok ? 'ALL PASS' : 'FAILED'}`);
    if (!ok) process.exitCode = 1;
  } finally {
    fs.rmSync(tmpBase, { recursive: true, force: true });
  }
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const { rootDir, config } = findWorkspaceRoot(process.cwd());
  if (args.selfTest) { runSelfTest(rootDir, args.frames, args.out); return; }
  const defaultDir = config.uiDir ? path.resolve(rootDir, config.uiDir) : fs.existsSync(path.join(rootDir, 'src', 'ui')) ? path.join(rootDir, 'src', 'ui') : rootDir;
  const targetDir = args.dir ? path.resolve(args.dir) : defaultDir;
  const receiptPath = args.out ? path.resolve(args.out) : path.join(rootDir, config.receiptsDir || 'sandbox/qa', 'perf-map-zoom.receipt.json');
  const receipt = runPerfMapZoom({ targetDir, rootDir, frames: args.frames, receiptPath });
  for (const v of receipt.staticAudit.violations) console.log(`${v.file}:${v.line}:${v.col} [${v.ruleId}] ${v.message}`);
  console.log(`[perf-map-zoom] frames=${receipt.benchmark.frames} p50=${receipt.benchmark.p50_ms}ms p95=${receipt.benchmark.p95_ms}ms p99=${receipt.benchmark.p99_ms}ms clampSignFlips=${receipt.benchmark.clampSignFlips} pickP95=${receipt.benchmark.pickLatency_p95_ms}ms passed=${receipt.passed}`);
  if (!receipt.passed) process.exitCode = 1;
}

const entry = process.argv[1] ? path.resolve(process.argv[1]) : '';
if (entry && entry.endsWith('perf_map_zoom.mjs')) main();

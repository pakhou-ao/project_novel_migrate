#!/usr/bin/env node
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

const RULE_IDS = [
  'FORBIDDEN_SAAS_BLUE',
  'FORBIDDEN_DARK_THEME',
  'HOVER_ONLY_TRAP',
  'BANNED_WEB_CURSOR_SELECT',
  'HARD_TEXT_CEILING',
  'DOUBLE_FLOATING_SHEET',
  'FIXED_MOBILE_OVERFLOW',
  'BUILD_ROOM_NAME_LEAK',
  'TOP_HUD_CLEARANCE_MISSING',
];
const SCANNABLE_EXTS = new Set(['.tsx', '.jsx', '.ts', '.js', '.css']);
const JSX_EXTS = new Set(['.tsx', '.jsx']);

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
  const opts = { dir: null, out: null, selfTest: false };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--self-test') opts.selfTest = true;
    else if (a === '--dir' && i + 1 < argv.length) opts.dir = argv[++i];
    else if (a.startsWith('--dir=')) opts.dir = a.slice(6);
    else if (a === '--out' && i + 1 < argv.length) opts.out = argv[++i];
    else if (a.startsWith('--out=')) opts.out = a.slice(6);
  }
  return opts;
}

function collectFiles(targetPath) {
  if (!fs.existsSync(targetPath)) return [];
  if (fs.statSync(targetPath).isFile()) return SCANNABLE_EXTS.has(path.extname(targetPath)) ? [targetPath] : [];
  const skip = new Set(['node_modules', '.git', 'dist', 'build', '.next', 'coverage']);
  const out = [];
  const stack = [targetPath];
  while (stack.length > 0) {
    const cur = stack.pop();
    for (const ent of fs.readdirSync(cur, { withFileTypes: true })) {
      const full = path.join(cur, ent.name);
      if (ent.isDirectory() && !skip.has(ent.name)) stack.push(full);
      else if (ent.isFile() && SCANNABLE_EXTS.has(path.extname(ent.name))) out.push(full);
    }
  }
  return out.sort();
}

function stripCommentsKeepOffsets(src) {
  const chars = Array.from(src);
  let i = 0;
  let mode = 'code';
  const tplBraces = [];
  while (i < chars.length) {
    const ch = chars[i];
    const nx = chars[i + 1] || '';
    if (mode === 'code') {
      if (ch === '/' && nx === '/') { chars[i] = ' '; chars[i + 1] = ' '; i += 2; mode = 'line'; continue; }
      if (ch === '/' && nx === '*') { chars[i] = ' '; chars[i + 1] = ' '; i += 2; mode = 'block'; continue; }
      if (ch === "'" || ch === '"' || ch === '`') mode = ch;
      else if (ch === '{' && tplBraces.length > 0) tplBraces[tplBraces.length - 1] += 1;
      else if (ch === '}' && tplBraces.length > 0) {
        tplBraces[tplBraces.length - 1] -= 1;
        if (tplBraces[tplBraces.length - 1] === 0) { tplBraces.pop(); mode = '`'; }
      }
      i += 1;
    } else if (mode === 'line') {
      if (ch === '\n') mode = 'code';
      else if (ch !== '\r') chars[i] = ' ';
      i += 1;
    } else if (mode === 'block') {
      if (ch === '*' && nx === '/') { chars[i] = ' '; chars[i + 1] = ' '; i += 2; mode = 'code'; }
      else { if (ch !== '\n' && ch !== '\r') chars[i] = ' '; i += 1; }
    } else if (mode === '`') {
      if (ch === '\\') i += 2;
      else if (ch === '$' && nx === '{') { tplBraces.push(1); mode = 'code'; i += 2; }
      else { if (ch === '`') mode = 'code'; i += 1; }
    } else {
      if (ch === '\\') i += 2;
      else { if (ch === mode || ch === '\n') mode = 'code'; i += 1; }
    }
  }
  return chars.join('');
}

function buildLineStarts(src) {
  const starts = [0];
  for (let i = 0; i < src.length; i += 1) if (src.charCodeAt(i) === 10) starts.push(i + 1);
  return starts;
}

function getLineCol(starts, offset) {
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

function skipBalancedBrace(src, openIdx) {
  let depth = 0;
  let i = openIdx;
  while (i < src.length) {
    const ch = src[i];
    if (ch === "'" || ch === '"' || ch === '`') {
      const q = ch;
      i += 1;
      while (i < src.length) {
        if (src[i] === '\\') { i += 2; continue; }
        if (q === '`' && src[i] === '$' && src[i + 1] === '{') { i = skipBalancedBrace(src, i + 1); continue; }
        if (src[i] === q) { i += 1; break; }
        i += 1;
      }
      continue;
    }
    if (ch === '{') depth += 1;
    else if (ch === '}') { depth -= 1; if (depth === 0) return i + 1; }
    i += 1;
  }
  return src.length;
}

function parseJsxAttributes(attrSlice, baseOffset) {
  const attrs = new Map();
  let i = 0;
  while (i < attrSlice.length) {
    while (i < attrSlice.length && /\s/.test(attrSlice[i])) i += 1;
    if (i >= attrSlice.length) break;
    if (attrSlice[i] === '{' && attrSlice.slice(i, i + 4) === '{...') { i = skipBalancedBrace(attrSlice, i); continue; }
    const nm = attrSlice.slice(i).match(/^([A-Za-z_:][A-Za-z0-9_.:-]*)/);
    if (!nm) { i += 1; continue; }
    const name = nm[1];
    const attrOffset = baseOffset + i;
    i += name.length;
    while (i < attrSlice.length && /\s/.test(attrSlice[i])) i += 1;
    if (attrSlice[i] !== '=') { attrs.set(name, { name, value: 'true', offset: attrOffset }); continue; }
    i += 1;
    while (i < attrSlice.length && /\s/.test(attrSlice[i])) i += 1;
    if (attrSlice[i] === '"' || attrSlice[i] === "'") {
      const q = attrSlice[i++];
      const st = i;
      while (i < attrSlice.length && attrSlice[i] !== q) i += attrSlice[i] === '\\' ? 2 : 1;
      attrs.set(name, { name, value: attrSlice.slice(st, i), offset: attrOffset });
      i += 1;
    } else if (attrSlice[i] === '{') {
      const end = skipBalancedBrace(attrSlice, i);
      attrs.set(name, { name, value: attrSlice.slice(i + 1, end - 1), offset: attrOffset });
      i = end;
    }
  }
  return attrs;
}

function extractJsxElements(cleanSrc) {
  const elements = [];
  const stack = [];
  let i = 0;
  while (i < cleanSrc.length) {
    if (cleanSrc[i] === '<') {
      if (cleanSrc[i + 1] === '/') {
        const cm = cleanSrc.slice(i).match(/^<\/\s*([A-Za-z_$][A-Za-z0-9_$.-]*)\s*>/);
        if (cm) {
          for (let s = stack.length - 1; s >= 0; s -= 1) {
            if (stack[s].tagName === cm[1]) {
              const opened = stack.splice(s, 1)[0];
              opened.innerRaw = cleanSrc.slice(opened.openEnd, i);
              break;
            }
          }
          i += cm[0].length;
          continue;
        }
      }
      const om = cleanSrc.slice(i).match(/^<([A-Za-z_$][A-Za-z0-9_$.-]*)(?=[\s/>])/);
      if (om) {
        const prev = cleanSrc.slice(Math.max(0, i - 24), i).trimEnd();
        const prevCh = prev ? prev[prev.length - 1] : '';
        if (!(/[A-Za-z0-9_$)\]]/.test(prevCh) && !/\breturn$/.test(prev))) {
          const tagName = om[1];
          const attrStart = i + 1 + tagName.length;
          let cur = attrStart;
          let end = -1;
          let selfClose = false;
          while (cur < cleanSrc.length) {
            const c = cleanSrc[cur];
            if (c === '"' || c === "'") {
              const q = c; cur += 1;
              while (cur < cleanSrc.length && cleanSrc[cur] !== q) cur += cleanSrc[cur] === '\\' ? 2 : 1;
              cur += 1; continue;
            }
            if (c === '{') { cur = skipBalancedBrace(cleanSrc, cur); continue; }
            if (c === '/' && cleanSrc[cur + 1] === '>') { selfClose = true; end = cur + 2; break; }
            if (c === '>') { end = cur + 1; break; }
            cur += 1;
          }
          if (end !== -1) {
            const raw = cleanSrc.slice(attrStart, selfClose ? end - 2 : end - 1);
            const el = { tagName, offset: i, openEnd: end, selfClose, attrs: parseJsxAttributes(raw, attrStart), innerRaw: '' };
            elements.push(el);
            if (!selfClose) stack.push(el);
            i = end;
            continue;
          }
        }
      }
    }
    i += 1;
  }
  return elements;
}

function extractVisibleButtonText(innerRaw) {
  const literals = [];
  let text = innerRaw.replace(/<svg\b[\s\S]*?<\/svg>/gi, ' ');
  text = text.replace(/\{([^{}]*)\}/g, (_, expr) => {
    for (const m of expr.matchAll(/(['"`])((?:\\.|(?!\1).)*)\1/g)) literals.push(m[2]);
    return ' ';
  });
  text = text.replace(/<\/?[A-Za-z_$][^>]*>/g, ' ');
  return `${text} ${literals.join(' ')}`.replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();
}

function scanSingleFile(filePath, relPath) {
  const rawSrc = fs.readFileSync(filePath, 'utf8');
  const cleanSrc = stripCommentsKeepOffsets(rawSrc);
  const lineStarts = buildLineStarts(rawSrc);
  const rawLines = rawSrc.split(/\r?\n/);
  const ext = path.extname(filePath);
  const isJsx = JSX_EXTS.has(ext);
  const elements = isJsx ? extractJsxElements(cleanSrc) : [];
  const violations = [];
  const seen = new Set();

  const record = (ruleId, offset, message) => {
    const { line, col } = getLineCol(lineStarts, Math.max(0, offset));
    const key = `${ruleId}:${line}:${col}`;
    if (seen.has(key)) return;
    seen.add(key);
    violations.push({ ruleId, file: relPath, line, col, message, snippet: (rawLines[line - 1] || '').trim().slice(0, 110) });
  };

  for (const m of cleanSrc.matchAll(/#(?:3B82F6|2563EB)\b/gi)) {
    record('FORBIDDEN_SAAS_BLUE', m.index, `Forbidden SaaS blue hex "${m[0]}" violates UI_STANDARD Rule 5/19`);
  }
  const twBlueRe = /(?:^|[\s"'`:])((?:[a-z0-9-]+:)*(?:bg|text|border|ring|from|via|to|fill|stroke|outline|shadow)-blue-(?:500|600|700)(?:\/[0-9]+)?)(?=$|[\s"'`;\}])/g;
  for (const m of cleanSrc.matchAll(twBlueRe)) {
    record('FORBIDDEN_SAAS_BLUE', m.index + m[0].lastIndexOf(m[1]), `Forbidden Tailwind token "${m[1]}" violates Rule 5`);
  }
  for (const el of elements) {
    const cls = el.attrs.get('className')?.value || '';
    const sty = el.attrs.get('style')?.value || '';
    if ((/\bbg-(?:blue|indigo)-[456789]00\b/.test(cls) || /#(?:3B82F6|2563EB)/i.test(`${cls} ${sty}`)) && /^(?:v|V|∨|▼)$/.test(extractVisibleButtonText(el.innerRaw))) {
      record('FORBIDDEN_SAAS_BLUE', el.offset, 'Forbidden blue-background "v" check threshold marker violates Rule 19');
    }
  }

  for (const m of cleanSrc.matchAll(/#(?:0E1013|141619|09090B|0B0D10|111318|0F172A|18181B)\b/gi)) {
    record('FORBIDDEN_DARK_THEME', m.index, `Forbidden dark/obsidian hex "${m[0]}" violates UI_STANDARD Rule 19`);
  }
  const darkBgRe = /(?:^|[\s"'`:])((?:[a-z0-9-]+:)*bg-(?:slate-900|slate-950|zinc-900|zinc-950|neutral-900|neutral-950|stone-900|stone-950|gray-900|gray-950|black)(?:\/([0-9]+))?)(?=$|[\s"'`;\}])/g;
  for (const m of cleanSrc.matchAll(darkBgRe)) {
    if ((m[2] !== undefined ? Number(m[2]) : 100) >= 50) {
      record('FORBIDDEN_DARK_THEME', m.index + m[0].lastIndexOf(m[1]), `Forbidden dark surface "${m[1]}" violates Rule 19`);
    }
  }

  for (const el of elements) {
    const hoverAttr = el.attrs.get('onMouseEnter') || el.attrs.get('onMouseOver');
    if (hoverAttr && !el.attrs.has('onClick') && !el.attrs.has('onPointerDown') && el.attrs.get('data-hover-decorative')?.value !== 'true') {
      record('HOVER_ONLY_TRAP', hoverAttr.offset, `<${el.tagName}> binds ${hoverAttr.name} without onClick/onPointerDown parity (Rule 18)`);
    }
  }

  for (const m of cleanSrc.matchAll(/\bcursor-not-allowed\b|cursor\s*:\s*['"]?not-allowed['"]?/g)) {
    record('BANNED_WEB_CURSOR_SELECT', m.index, `Banned "${m[0]}" forbidden cursor violates UI_STANDARD Rule 18`);
  }
  if (isJsx) {
    for (const el of elements) {
      const tag = el.tagName.toLowerCase();
      if (tag !== 'input' && tag !== 'textarea' && !el.attrs.has('contentEditable')) {
        const clsAttr = el.attrs.get('className');
        if (clsAttr && /\bselect-text\b/.test(clsAttr.value)) {
          record('BANNED_WEB_CURSOR_SELECT', clsAttr.offset, `Non-input <${el.tagName}> uses "select-text" violating Rule 18`);
        }
        const stAttr = el.attrs.get('style');
        if (stAttr && /(?:userSelect|user-select)\s*:\s*['"]?text['"]?/.test(stAttr.value)) {
          record('BANNED_WEB_CURSOR_SELECT', stAttr.offset, `Non-input <${el.tagName}> enables text selection violating Rule 18`);
        }
      }
    }
  } else if (ext === '.css') {
    const cssRuleRe = /([^{}]+)\{([^{}]*)\}/g;
    for (const ruleMatch of cleanSrc.matchAll(cssRuleRe)) {
      const selectorText = ruleMatch[1].trim();
      const bodyText = ruleMatch[2];
      const selectors = selectorText
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean);
      const isInputOnlyRule =
        selectors.length > 0 &&
        selectors.every((s) => /^(?:input|textarea|\[contenteditable(?:=[^\]]*)?\])(?:[:\s.#\[]|$)/.test(s));
      if (isInputOnlyRule) continue;
      const bodyStart = ruleMatch.index + ruleMatch[0].indexOf('{') + 1;
      for (const m of bodyText.matchAll(/\bselect-text\b|(?:^|[\s;])(?:-webkit-)?user-select\s*:\s*text\b/g)) {
        record('BANNED_WEB_CURSOR_SELECT', bodyStart + m.index, `Non-input CSS text selection "${m[0].trim()}" violates Rule 18`);
      }
    }
  } else {
    for (const m of cleanSrc.matchAll(/\bselect-text\b|user-select\s*:\s*text\b/g)) {
      record('BANNED_WEB_CURSOR_SELECT', m.index, `Non-input text selection "${m[0]}" violates Rule 18`);
    }
  }

  for (const m of cleanSrc.matchAll(/(?:<|&lt;|＜)\s*全局|←\s*桌面/g)) {
    record('HARD_TEXT_CEILING', m.index, `Banned navigation text "${m[0]}" violates UI_STANDARD Rule 3/4/18`);
  }
  const fileExempt = /(?:vn[-_]?choice|vn[-_]?stage|visual[-_]?novel|chat[-_]?room|phone[-_]?chat)/i.test(path.basename(filePath));
  for (const el of elements) {
    if (el.tagName === 'button') {
      const vis = extractVisibleButtonText(el.innerRaw);
      if (/返回/.test(vis)) record('HARD_TEXT_CEILING', el.offset, '<button> uses banned text "返回" instead of icon "<" (Rule 3/18)');
      const ctx = `${el.attrs.get('data-ui-context')?.value || ''} ${el.attrs.get('className')?.value || ''}`;
      if (!fileExempt && !/(?:vn-choice|vn-option|chat-bubble|chat-room|phone-chat)/i.test(ctx)) {
        const cjk = vis.match(/[\u4E00-\u9FFF\u3400-\u4DBF]/g) || [];
        if (cjk.length > 4) record('HARD_TEXT_CEILING', el.offset, `<button> has ${cjk.length} CJK chars ("${cjk.join('')}" > 4 limit, Rule 4)`);
      }
    }
  }

  for (const el of elements) {
    const clsAttr = el.attrs.get('className');
    if (clsAttr && /\bbottom-(?:3|4)\b/.test(clsAttr.value) && /\brounded-(?:2xl|3xl)\b/.test(clsAttr.value)) {
      record('DOUBLE_FLOATING_SHEET', clsAttr.offset, `<${el.tagName}> combines bottom-3/4 + rounded-2xl double-floating sheet (Rule 19)`);
    }
  }

  for (const m of cleanSrc.matchAll(/(?:^|[\s"'`])((?:([a-z0-9-]+):)?(?:min-w|w)-\[(\d+(?:\.\d+)?)px\])(?=$|[\s"'`;\}])/g)) {
    const prefix = (m[2] || '').split(':').pop() || '';
    const px = Number(m[3]);
    if (!/^(?:sm|md|lg|xl|2xl)$/.test(prefix) && px > 390) {
      record('FIXED_MOBILE_OVERFLOW', m.index + m[0].lastIndexOf(m[1]), `Unscoped width "${m[1]}" (${px}px > 390px) overflows mobile viewport`);
    }
  }
  for (const el of elements) {
    const stAttr = el.attrs.get('style');
    if (stAttr) {
      const hasMax = /maxWidth\s*:\s*['"](?:100%|100vw|calc\()/i.test(stAttr.value);
      for (const wm of stAttr.value.matchAll(/\b(minWidth|width)\s*:\s*(?:['"](\d+(?:\.\d+)?)px['"]|(\d+(?:\.\d+)?)\b)/g)) {
        const px = Number(wm[2] ?? wm[3]);
        if (px > 390 && (wm[1] === 'minWidth' || !hasMax)) {
          record('FIXED_MOBILE_OVERFLOW', stAttr.offset, `Inline "${wm[1]}: ${px}px" (> 390px) overflows mobile viewport`);
        }
      }
    }
  }
  if (ext === '.css') {
    for (const cm of cleanSrc.matchAll(/\b(min-width|width)\s*:\s*(\d+(?:\.\d+)?)px\b/g)) {
      if (Number(cm[2]) > 390) record('FIXED_MOBILE_OVERFLOW', cm.index, `CSS "${cm[0]}" (> 390px) overflows mobile viewport`);
    }
  }

  for (const m of cleanSrc.matchAll(/(?:客廳|臥室|浴室|玄關|走廊|休息室|接待廳|調理室)\s*(?:\(\s*(?:\d|\$\{|\{|['"`]\s*\+|$)|（\s*(?:\d|\$\{|\{))/g)) {
    record('BUILD_ROOM_NAME_LEAK', m.index, `Build counter leaks sub-room name "${m[0].trim()}" instead of "房間 (...)"`);
  }
  for (const m of cleanSrc.matchAll(/['"`](?:客廳|臥室|浴室|玄關)\s*\(['"`]/g)) {
    record('BUILD_ROOM_NAME_LEAK', m.index, `Build counter prefix ${m[0]} leaks sub-room name instead of "房間 ("`);
  }

  if (isJsx && elements.some((el) => el.tagName === 'header')) {
    for (const el of elements) {
      const cls = el.attrs.get('className')?.value || '';
      if (
        /\babsolute\b/.test(cls) &&
        /\btop-\[(?:4[4-9]|5[0-9]|60)px\]/.test(cls) &&
        !/\bz-50\b/.test(cls) &&
        !el.attrs.has('data-top-banner-clearance') &&
        !/data-top-banner-clearance\s*=\s*['"]true['"]/.test(el.innerRaw)
      ) {
        record(
          'TOP_HUD_CLEARANCE_MISSING',
          el.offset,
          `<${el.tagName}> protrudes below <header> without data-top-banner-clearance="true" (causes overlap with stage HUD)`
        );
      }
    }
  }

  return violations;
}

export function runUiAudit({ targetDir, rootDir, receiptPath }) {
  const files = collectFiles(targetDir);
  const byRule = Object.fromEntries(RULE_IDS.map((id) => [id, 0]));
  const violations = [];
  for (const abs of files) {
    const rel = path.relative(rootDir, abs).split(path.sep).join('/');
    for (const v of scanSingleFile(abs, rel)) {
      byRule[v.ruleId] = (byRule[v.ruleId] || 0) + 1;
      violations.push(v);
    }
  }
  const receipt = {
    toolId: 'ui-audit',
    timestamp: new Date().toISOString(),
    scannedFiles: files.length,
    violationCount: violations.length,
    byRule,
    passed: violations.length === 0,
    violations,
  };
  if (receiptPath) {
    fs.mkdirSync(path.dirname(receiptPath), { recursive: true });
    fs.writeFileSync(receiptPath, `${JSON.stringify(receipt, null, 2)}\n`, 'utf8');
  }
  return receipt;
}

function runSelfTest(rootDir, explicitOutPath) {
  const tmpBase = path.join(process.env.TMPDIR || process.env.TEMP || rootDir, `.nagi_ui_audit_${crypto.randomBytes(4).toString('hex')}`);
  const badDir = path.join(tmpBase, 'bad');
  const goodDir = path.join(tmpBase, 'good');
  fs.mkdirSync(badDir, { recursive: true });
  fs.mkdirSync(goodDir, { recursive: true });

  const badFixtures = [
    ['bad_01_saas_blue.tsx', 'FORBIDDEN_SAAS_BLUE', `export const S1 = () => <div className="border-blue-600"><span style={{ color: '#3B82F6' }}>12</span><span className="bg-blue-500">v</span></div>;\n`],
    ['bad_02_dark_obsidian.tsx', 'FORBIDDEN_DARK_THEME', `export const S2 = () => <section className="p-4 bg-slate-900" style={{ backgroundColor: '#0E1013' }}><span>90%</span></section>;\n`],
    ['bad_03_hover_trap.tsx', 'HOVER_ONLY_TRAP', `export const S3 = ({ fn }: { fn: () => void }) => <div className="w-8 h-8 select-none" onMouseEnter={fn}><svg viewBox="0 0 16 16" /></div>;\n`],
    ['bad_04_cursor_select.tsx', 'BANNED_WEB_CURSOR_SELECT', `export const S4 = () => <div className="select-text"><button type="button" className="cursor-not-allowed" onClick={() => {}}>鎖定</button></div>;\n`],
    ['bad_05_text_ceiling.tsx', 'HARD_TEXT_CEILING', `export const S5 = ({ fn }: { fn: () => void }) => <div><button onClick={fn}>{'< 全局'}</button><button onClick={fn}>立即確認升級包廂</button></div>;\n`],
    ['bad_06_double_sheet.tsx', 'DOUBLE_FLOATING_SHEET', `export const S6 = () => <div className="absolute inset-x-3 bottom-3 rounded-2xl bg-white/90 p-3"><span>×2</span></div>;\n`],
    ['bad_07_mobile_overflow.tsx', 'FIXED_MOBILE_OVERFLOW', `export const S7 = () => <aside className="w-[420px] min-w-[400px]" style={{ width: '450px' }}><span>¥15,000</span></aside>;\n`],
    ['bad_08_room_leak.tsx', 'BUILD_ROOM_NAME_LEAK', `export const S8 = ({ n }: { n: number }) => <div className="select-none"><span>客廳 ({n})</span></div>;\n`],
    ['bad_09_top_hud_overlap.tsx', 'TOP_HUD_CLEARANCE_MISSING', `export const S9 = () => <header className="relative h-10"><div className="absolute top-[52px] right-3 z-40"><span>14:30</span></div></header>;\n`],
  ];

  const goodFixtures = [
    ['ok_01_bright_hud_map.tsx', `export const G1 = ({ fn }: { fn: () => void }) => (\n  <header className="w-full md:w-[420px] h-9 px-3.5 rounded-full bg-white/85 ring-1 ring-black/5 select-none flex items-center">\n    <div className="hover:scale-[1.02]" onMouseEnter={fn} onClick={fn}><svg viewBox="0 0 20 20"><circle cx="10" cy="10" r="7" /></svg></div>\n    <button type="button" onClick={fn}><svg viewBox="0 0 24 24"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></svg></button>\n  </header>\n);\n`],
    ['ok_02_bright_glass_dice.tsx', `export const G2 = ({ roll }: { roll: () => void }) => (\n  <section className="w-full max-w-sm p-4 rounded-2xl bg-white/85 backdrop-blur-md select-none">\n    <svg viewBox="0 0 16 16"><path d="M8 12L3 5h10z" fill="var(--nagi-accent)" /></svg>\n    <button type="button" onClick={roll} className="px-4 py-2 rounded-xl opacity-50 saturate-50">擲骰</button>\n  </section>\n);\n`],
    ['ok_03_inzoi_card_and_bag.tsx', `export const G3 = ({ v, setV }: { v: string; setV: (s: string) => void }) => (\n  <div className="relative w-full h-full select-none">\n    <input value={v} onChange={(e) => setV(e.target.value)} className="w-full px-3 select-text bg-white/70 rounded-xl" />\n    <div className="absolute inset-x-0 bottom-0 rounded-t-2xl border-t bg-white/92 p-3"><button type="button" onClick={() => setV('')}>使用</button></div>\n  </div>\n);\n`],
    ['ok_04_vn_and_build_bar.tsx', `export const G4 = ({ n, fn }: { n: number; fn: () => void }) => (\n  <div className="w-full select-none">\n    <span>房間 ({n})</span>\n    <button type="button" data-ui-context="vn-choice" onClick={fn}>先請他在休息區稍候並遞上溫熱毛巾</button>\n    <button type="button" onClick={fn}>✓ 完成</button>\n  </div>\n);\n`],
  ];

  try {
    for (const [name, , code] of badFixtures) fs.writeFileSync(path.join(badDir, name), code, 'utf8');
    for (const [name, code] of goodFixtures) fs.writeFileSync(path.join(goodDir, name), code, 'utf8');

    const badOut = explicitOutPath ? path.resolve(explicitOutPath) : path.join(tmpBase, 'bad.receipt.json');
    const badRes = runUiAudit({ targetDir: badDir, rootDir: tmpBase, receiptPath: badOut });
    const goodRes = runUiAudit({ targetDir: goodDir, rootDir: tmpBase, receiptPath: path.join(tmpBase, 'good.receipt.json') });

    let ok = goodRes.violationCount === 0 && goodRes.passed && RULE_IDS.every((id) => badRes.byRule[id] >= 1);
    console.log('=== [ui-audit --self-test] Adversarial Matrix Report ===');
    console.log('Sample                      | Kind             | Expected Rule            | Hits | Loc  | Status');
    console.log('----------------------------+------------------+--------------------------+------+------+-------');
    for (const [name, rule] of badFixtures) {
      const hits = badRes.violations.filter((v) => v.file === `bad/${name}` && v.ruleId === rule);
      if (hits.length < 1) ok = false;
      const loc = hits[0] ? `${hits[0].line}:${hits[0].col}` : '-';
      console.log(`${name.padEnd(27)} | NEGATIVE_SAMPLE  | ${rule.padEnd(24)} | ${String(hits.length).padStart(4)} | ${loc.padStart(4)} | ${hits.length >= 1 ? 'PASS' : 'FAIL'}`);
    }
    for (const [name] of goodFixtures) {
      const hits = goodRes.violations.filter((v) => v.file === `good/${name}`);
      if (hits.length !== 0) ok = false;
      console.log(`${name.padEnd(27)} | BRIGHT_GLASS_OK  | ${'ZERO_VIOLATIONS'.padEnd(24)} | ${String(hits.length).padStart(4)} |    - | ${hits.length === 0 ? 'PASS' : 'FAIL'}`);
    }
    console.log('----------------------------+------------------+--------------------------+------+------+-------');
    console.log(`Recall: ${RULE_IDS.filter((r) => badRes.byRule[r] > 0).length}/${RULE_IDS.length} (100%) | False Positives: ${goodRes.violationCount}/${goodFixtures.length} (0%) | Status: ${ok ? 'ALL PASS' : 'FAILED'}`);
    if (!ok) process.exitCode = 1;
  } finally {
    fs.rmSync(tmpBase, { recursive: true, force: true });
  }
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const { rootDir, config } = findWorkspaceRoot(process.cwd());
  if (args.selfTest) { runSelfTest(rootDir, args.out); return; }
  const defaultDir = config.uiDir ? path.resolve(rootDir, config.uiDir) : fs.existsSync(path.join(rootDir, 'src', 'ui')) ? path.join(rootDir, 'src', 'ui') : rootDir;
  const targetDir = args.dir ? path.resolve(args.dir) : defaultDir;
  const receiptPath = args.out ? path.resolve(args.out) : path.join(rootDir, config.receiptsDir || 'sandbox/qa', 'ui-audit.receipt.json');
  const receipt = runUiAudit({ targetDir, rootDir, receiptPath });
  for (const v of receipt.violations) console.log(`${v.file}:${v.line}:${v.col} [${v.ruleId}] ${v.message}`);
  console.log(`[ui-audit] scanned=${receipt.scannedFiles} violations=${receipt.violationCount} passed=${receipt.passed} receipt=${path.relative(rootDir, receiptPath)}`);
  if (!receipt.passed) process.exitCode = 1;
}

const entry = process.argv[1] ? path.resolve(process.argv[1]) : '';
if (entry && entry.endsWith('ui_audit.mjs')) main();

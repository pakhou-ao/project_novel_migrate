import type { CSSProperties } from 'react';

export type PalettePresetId = 'milky_sorbet' | 'cream_vanilla' | 'macaron_p2';

export interface PalettePreset {
  id: PalettePresetId;
  code: 'A' | 'B' | 'C';
  name: string;
  canvasTop: string;
  canvasMid: string;
  canvasBottom: string;
  seaCanvas: string;
  glassRgb: [number, number, number];
  inkPrimary: string;
  inkSecondary: string;
  inkMuted: string;
  cardSubtle: string;
  cardSelected: string;
  cardGold: string;
  cardMint: string;
  cardRose: string;
  accent: string;
  warmAccent: string;
  positive: string;
  alert: string;
  needColors: {
    energy: string;
    satiety: string;
    hygiene: string;
    tension: string;
  };
}

export const PALETTE_PRESETS: Record<PalettePresetId, PalettePreset> = {
  milky_sorbet: {
    id: 'milky_sorbet',
    code: 'A',
    name: '奶霜雪酪・P2+ 極柔粉彩',
    canvasTop: '#FFFDFB',
    canvasMid: '#FBF7F2',
    canvasBottom: '#F2EBE2',
    seaCanvas: '#CFE7EE',
    glassRgb: [255, 253, 249],
    inkPrimary: '#2B3A42',
    inkSecondary: '#667B86',
    inkMuted: '#92A4AE',
    cardSubtle: '#F3EFEA',
    cardSelected: '#EDF7FA',
    cardGold: '#FFF4DF',
    cardMint: '#EAF8F2',
    cardRose: '#FFEFF0',
    accent: '#6CBFD4',
    warmAccent: '#EEAD6B',
    positive: '#6ECBAE',
    alert: '#EC8D94',
    needColors: {
      energy: '#7CCCE0',
      satiety: '#80D4B7',
      hygiene: '#8CD7D8',
      tension: '#F29FA7',
    },
  },
  cream_vanilla: {
    id: 'cream_vanilla',
    code: 'B',
    name: '香草雲朵・P2++ 霧白粉彩',
    canvasTop: '#FFFFFF',
    canvasMid: '#FDFBF7',
    canvasBottom: '#F5EFE7',
    seaCanvas: '#D9EDF3',
    glassRgb: [255, 254, 251],
    inkPrimary: '#314048',
    inkSecondary: '#738590',
    inkMuted: '#9BAAB3',
    cardSubtle: '#F6F2EC',
    cardSelected: '#F1F9FB',
    cardGold: '#FFF7E8',
    cardMint: '#EEFBF5',
    cardRose: '#FFF3F4',
    accent: '#82CADC',
    warmAccent: '#F3BA7D',
    positive: '#85D6BA',
    alert: '#F2A3AA',
    needColors: {
      energy: '#8ED4E6',
      satiety: '#94DEC5',
      hygiene: '#9EE1E2',
      tension: '#F5B0B8',
    },
  },
  macaron_p2: {
    id: 'macaron_p2',
    code: 'C',
    name: '奶油馬卡龍・P2 清透粉彩',
    canvasTop: '#FFFDF9',
    canvasMid: '#F8F6F1',
    canvasBottom: '#ECE8DF',
    seaCanvas: '#C6E2EC',
    glassRgb: [255, 253, 250],
    inkPrimary: '#25333B',
    inkSecondary: '#667B86',
    inkMuted: '#8FA0AA',
    cardSubtle: '#F1EEE8',
    cardSelected: '#EBF6F9',
    cardGold: '#FFF0CF',
    cardMint: '#E5F8F0',
    cardRose: '#FFECEF',
    accent: '#57B3CA',
    warmAccent: '#E6A263',
    positive: '#64C2A2',
    alert: '#E77B86',
    needColors: {
      energy: '#64BDD8',
      satiety: '#74CFAF',
      hygiene: '#6ED2D4',
      tension: '#F09098',
    },
  },
};

export const BRIGHT_PALETTE = {
  canvasMist: PALETTE_PRESETS.milky_sorbet.canvasMid,
  frostedMist: '#FFFDF9',
  pureWhite: '#FFFFFF',
  seaCanvas: PALETTE_PRESETS.milky_sorbet.seaCanvas,
  cardSubtle: PALETTE_PRESETS.milky_sorbet.cardSubtle,
  cardSelected: PALETTE_PRESETS.milky_sorbet.cardSelected,
  cardGold: PALETTE_PRESETS.milky_sorbet.cardGold,
  cardMint: PALETTE_PRESETS.milky_sorbet.cardMint,
  cardRose: PALETTE_PRESETS.milky_sorbet.cardRose,
  inkPrimary: PALETTE_PRESETS.milky_sorbet.inkPrimary,
  inkSecondary: PALETTE_PRESETS.milky_sorbet.inkSecondary,
  inkMuted: PALETTE_PRESETS.milky_sorbet.inkMuted,
  accentMain: PALETTE_PRESETS.milky_sorbet.accent,
  accentWarm: PALETTE_PRESETS.milky_sorbet.warmAccent,
  accentGold: '#F0B56E',
  questAmber: '#EEAD6B',
  accentMint: '#74CFAF',
  accentRose: '#F29FA7',
  accentViolet: '#A894C2',
} as const;

export interface UiVariantParams {
  homeHeroStyle: 'weather_card_a' | 'minimal_clock_b';
  homeLabels: 'labeled' | 'icon_only';
  calendarView: 'timeline_a' | 'month_grid_b';
  taskStyle: 'ema_plaque_a' | 'cinema_cut_b' | 'scroll_seal_c';
  taskArtMode: 'svg_keyart_a' | 'layered_comp_b';
  cardLayout: 'banner_a' | 'split_b';
  messagesFlow: 'two_level_a' | 'single_b';
  bookingCardStyle: 'crafted_ticket_a' | 'natural_text_b';
  collectionLayout: 'visual_grid_a' | 'compact_row_b';
  needIconsSet: 'set_a' | 'set_b';
}

export const DEFAULT_UI_VARIANTS: UiVariantParams = {
  homeHeroStyle: 'weather_card_a',
  homeLabels: 'labeled',
  calendarView: 'timeline_a',
  taskStyle: 'scroll_seal_c',
  taskArtMode: 'svg_keyart_a',
  cardLayout: 'banner_a',
  messagesFlow: 'two_level_a',
  bookingCardStyle: 'crafted_ticket_a',
  collectionLayout: 'visual_grid_a',
  needIconsSet: 'set_a',
};

export interface VisualShaderParams {
  paletteId: PalettePresetId;
  accentHueShiftDeg: number;
  accentSatScale: number;
  glassOpacity: number;
  glassBlurPx: number;
  borderRimAlpha: number;
  shadowSoftness: number;
  surfaceWarmth: number;
  adjRoomDimPct: number;
  roomBrightness: number;
  vnBackdropBlurPx: number;
}

export const DEFAULT_VISUAL_PARAMS: VisualShaderParams = {
  paletteId: 'milky_sorbet',
  accentHueShiftDeg: 0,
  accentSatScale: 100,
  glassOpacity: 0.84,
  glassBlurPx: 20,
  borderRimAlpha: 0.82,
  shadowSoftness: 0.11,
  surfaceWarmth: 0,
  adjRoomDimPct: 28,
  roomBrightness: 100,
  vnBackdropBlurPx: 10,
};

export interface VisualParamMeta {
  key: Exclude<keyof VisualShaderParams, 'paletteId'>;
  label: string;
  unit: string;
  min: number;
  max: number;
  step: number;
  tooltip: string;
}

export const VISUAL_PARAM_META: readonly VisualParamMeta[] = [
  {
    key: 'accentHueShiftDeg',
    label: '強調色相微調',
    unit: '°',
    min: -30,
    max: 30,
    step: 1,
    tooltip: '在目前選擇的調色盤上微調按鈕與強調色色相偏移 (-30° ~ +30°)',
  },
  {
    key: 'accentSatScale',
    label: '強調彩度比例',
    unit: '%',
    min: 70,
    max: 130,
    step: 2,
    tooltip: '微調強調色的鮮豔度與低飽和礦物感比例',
  },
  {
    key: 'glassOpacity',
    label: '玻璃不透明度',
    unit: '',
    min: 0.55,
    max: 0.96,
    step: 0.01,
    tooltip: '控制所有毛玻璃面板與手機卡片的白霧透光度',
  },
  {
    key: 'glassBlurPx',
    label: '玻璃模糊半徑',
    unit: 'px',
    min: 4,
    max: 32,
    step: 1,
    tooltip: '控制毛玻璃背後場景的磨砂模糊強度 (backdrop-filter blur)',
  },
  {
    key: 'borderRimAlpha',
    label: '白邊高光強度',
    unit: '',
    min: 0.2,
    max: 1.0,
    step: 0.02,
    tooltip: '控制毛玻璃外框 1px 純白高光邊線與內頂緣反光亮度',
  },
  {
    key: 'shadowSoftness',
    label: '投影柔和深度',
    unit: '',
    min: 0.04,
    max: 0.28,
    step: 0.01,
    tooltip: '控制浮層卡片與手機視窗的懸浮陰影濃度',
  },
  {
    key: 'surfaceWarmth',
    label: '玻璃冷暖色溫',
    unit: '',
    min: -20,
    max: 20,
    step: 1,
    tooltip: '微調玻璃表面色溫：負值偏冰霧、正值偏暖象牙白',
  },
  {
    key: 'adjRoomDimPct',
    label: '鄰房壓暗遮罩',
    unit: '%',
    min: 10,
    max: 65,
    step: 1,
    tooltip: '控制等距舞台中非當前所在連通子房的壓暗比例',
  },
  {
    key: 'roomBrightness',
    label: '房間底圖明度',
    unit: '%',
    min: 85,
    max: 115,
    step: 1,
    tooltip: '微調房間背景底圖明度以襯托前景毛玻璃',
  },
  {
    key: 'vnBackdropBlurPx',
    label: '對話景深模糊',
    unit: 'px',
    min: 2,
    max: 24,
    step: 1,
    tooltip: '控制進入對話 (VN) 時背後舞台的景深柔和模糊度',
  },
];

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const num = Number.parseInt(clean, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return [h * 60, s, l];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const hn = ((h % 360) + 360) % 360;
  if (s === 0) {
    const v = Math.round(l * 255);
    return [v, v, v];
  }
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((hn / 60) % 2) - 1));
  const m = l - c / 2;
  let r1 = 0;
  let g1 = 0;
  let b1 = 0;
  if (hn < 60) [r1, g1, b1] = [c, x, 0];
  else if (hn < 120) [r1, g1, b1] = [x, c, 0];
  else if (hn < 180) [r1, g1, b1] = [0, c, x];
  else if (hn < 240) [r1, g1, b1] = [0, x, c];
  else if (hn < 300) [r1, g1, b1] = [x, 0, c];
  else [r1, g1, b1] = [c, 0, x];
  return [
    Math.round((r1 + m) * 255),
    Math.round((g1 + m) * 255),
    Math.round((b1 + m) * 255),
  ];
}

function tuneHexRgb(hex: string, hueShift: number, satScalePct: number): [number, number, number] {
  const [r, g, b] = hexToRgb(hex);
  const [h, s, l] = rgbToHsl(r, g, b);
  const nextH = (h + hueShift + 360) % 360;
  const nextS = clamp(s * (satScalePct / 100), 0, 0.85);
  return hslToRgb(nextH, nextS, l);
}

export function computeTintedMistRgb(
  baseRgb: [number, number, number],
  warmth: number
): [number, number, number] {
  const w = clamp(warmth, -20, 20);
  const r = Math.round(clamp(baseRgb[0] + w * 0.45, 228, 255));
  const g = Math.round(clamp(baseRgb[1] + (w > 0 ? w * 0.12 : w * 0.08), 230, 254));
  const b = Math.round(clamp(baseRgb[2] - w * 0.55, 224, 255));
  return [r, g, b];
}

export function buildVisualCssVars(params: VisualShaderParams): CSSProperties {
  const preset = PALETTE_PRESETS[params.paletteId] ?? PALETTE_PRESETS.milky_sorbet;
  const [r, g, b] = computeTintedMistRgb(preset.glassRgb, params.surfaceWarmth);
  const strongAlpha = clamp(params.glassOpacity + 0.11, 0.72, 0.99);

  const [ar, ag, ab] = tuneHexRgb(
    preset.accent,
    params.accentHueShiftDeg,
    params.accentSatScale
  );
  const accentCss = `rgb(${ar}, ${ag}, ${ab})`;
  const accentSoftCss = `rgba(${ar}, ${ag}, ${ab}, 0.11)`;
  const accentBorderCss = `rgba(${ar}, ${ag}, ${ab}, 0.34)`;
  const accentShadowCss = `0 6px 16px rgba(${ar}, ${ag}, ${ab}, 0.20)`;

  return {
    ['--nagi-canvas-bg' as string]: preset.canvasMid,
    ['--nagi-canvas-gradient' as string]: `radial-gradient(circle at 20% 15%, ${preset.canvasTop} 0%, ${preset.canvasMid} 56%, ${preset.canvasBottom} 100%)`,
    ['--nagi-sea-canvas' as string]: preset.seaCanvas,
    ['--nagi-ink' as string]: preset.inkPrimary,
    ['--nagi-ink-secondary' as string]: preset.inkSecondary,
    ['--nagi-ink-muted' as string]: preset.inkMuted,
    ['--nagi-card-subtle' as string]: preset.cardSubtle,
    ['--nagi-card-selected' as string]: preset.cardSelected,
    ['--nagi-card-gold' as string]: preset.cardGold,
    ['--nagi-card-mint' as string]: preset.cardMint,
    ['--nagi-card-rose' as string]: preset.cardRose,
    ['--nagi-accent' as string]: accentCss,
    ['--nagi-accent-soft' as string]: accentSoftCss,
    ['--nagi-accent-border' as string]: accentBorderCss,
    ['--nagi-accent-shadow' as string]: accentShadowCss,
    ['--nagi-warm' as string]: preset.warmAccent,
    ['--nagi-positive' as string]: preset.positive,
    ['--nagi-alert' as string]: preset.alert,
    ['--nagi-need-energy' as string]: preset.needColors.energy,
    ['--nagi-need-satiety' as string]: preset.needColors.satiety,
    ['--nagi-need-hygiene' as string]: preset.needColors.hygiene,
    ['--nagi-need-tension' as string]: preset.needColors.tension,
    ['--nagi-glass-bg' as string]: `rgba(${r}, ${g}, ${b}, ${params.glassOpacity.toFixed(2)})`,
    ['--nagi-glass-strong-bg' as string]: `rgba(${r}, ${g}, ${b}, ${strongAlpha.toFixed(2)})`,
    ['--nagi-glass-blur' as string]: `${params.glassBlurPx}px`,
    ['--nagi-glass-border' as string]: `rgba(255, 255, 255, ${params.borderRimAlpha.toFixed(2)})`,
    ['--nagi-glass-hairline' as string]: `rgba(24, 34, 50, ${(params.borderRimAlpha * 0.11).toFixed(3)})`,
    ['--nagi-glass-shadow' as string]: `0 8px 24px rgba(15, 23, 42, ${params.shadowSoftness.toFixed(2)}), 0 1px 0 rgba(255, 255, 255, ${Math.min(1, params.borderRimAlpha + 0.1).toFixed(2)}) inset`,
    ['--nagi-adj-dim' as string]: `${(params.adjRoomDimPct / 100).toFixed(2)}`,
    ['--nagi-room-filter' as string]: `brightness(${params.roomBrightness}%)`,
    ['--nagi-vn-blur' as string]: `${params.vnBackdropBlurPx}px`,
  };
}

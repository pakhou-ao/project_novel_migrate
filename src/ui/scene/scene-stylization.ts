/**
 * Scene Stylization Tokens, Presets & WebGL2 Lab Parameters (`src/ui/scene/`).
 * Owned strictly by the Scene Stylization R&D track.
 */
import type { SkyIcon, WeatherKind } from '../../core/types.ts';

export interface SceneStylizationParams {
  contrastPct: number;
  saturationPct: number;
  brightnessPct: number;
  vignetteAlpha: number;
  adjacentRoomDimPct: number;
  ambientTintRgba: string;
}

export const DEFAULT_SCENE_STYLIZATION: SceneStylizationParams = {
  contrastPct: 100,
  saturationPct: 100,
  brightnessPct: 100,
  vignetteAlpha: 0.14,
  adjacentRoomDimPct: 28,
  ambientTintRgba: 'rgba(255, 255, 255, 0)',
};

export function buildSceneFilterCss(params: SceneStylizationParams): string {
  return `contrast(${params.contrastPct}%) saturate(${params.saturationPct}%) brightness(${params.brightnessPct}%)`;
}

export type NormalShadingMode =
  | 'baked_normal'
  | 'screen_relief_2d'
  | 'flat_off'
  | 'debug_normals'
  | 'debug_zones';

export type LabSceneSourceId =
  | 'current_game_zone'
  | 'smoke_clean_crossroad';

const SCENE_PARAMS_STORAGE_KEY = 'nagi_scene_engine_params_v5';

export function loadPersistedSceneParams(): SceneLabParams {
  if (typeof window === 'undefined') return { ...DEFAULT_SCENE_LAB_PARAMS };
  try {
    const raw = window.sessionStorage.getItem(SCENE_PARAMS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SCENE_LAB_PARAMS };
    const parsed = JSON.parse(raw) as Partial<SceneLabParams>;
    return { ...DEFAULT_SCENE_LAB_PARAMS, ...parsed };
  } catch {
    return { ...DEFAULT_SCENE_LAB_PARAMS };
  }
}

export function savePersistedSceneParams(params: SceneLabParams): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(SCENE_PARAMS_STORAGE_KEY, JSON.stringify(params));
  } catch {
    // Ignore storage quota errors in sandboxed frames
  }
}

export type SceneStylePresetId =
  | 'coastal_airy'
  | 'diorama_focus'
  | 'cinema_amber'
  | 'raw_neutral';

export type SceneLabSliderGroup = 'grading' | 'blending' | 'lighting' | 'depth_actors';

export interface SceneLabParams {
  // Grading
  contrastPct: number;
  gamma: number;
  brightnessPct: number;
  saturationPct: number;
  colorTemp: number;
  shadowSplitTint: number;
  shadowToe: number;
  // Interior-Exterior & Dark-Room Blending
  adjacentRoomDimPct: number;
  doorwaySpillPct: number;
  exteriorMistMix: number;
  exteriorDesatPct: number;
  tiltShiftBlurPx: number;
  voidMistBlend: number;
  // Normal & Sky/Weather Lighting
  normalStrength: number;
  reliefScale: number;
  interiorLampIntensity: number;
  propLanternIntensity: number;
  windowShaftIntensity: number;
  weatherFxIntensity: number;
  // Occluder, Scale & Chibi Integration
  occluderOpacity: number;
  chibiHeightMeters: number;
  propScalePct: number;
  chibiShadowStrength: number;
  chibiAmbientBlend: number;
  chibiBlackLift: number;
  chibiLightWrap: number;
}

export interface SceneLabSliderMeta {
  key: keyof SceneLabParams;
  group: SceneLabSliderGroup;
  label: string;
  unit: string;
  min: number;
  max: number;
  step: number;
  tooltip: string;
}

export const DEFAULT_SCENE_LAB_PARAMS: SceneLabParams = {
  // Grading (coastal_airy — user-calibrated baseline)
  contrastPct: 108,
  gamma: 0.95,
  brightnessPct: 102,
  saturationPct: 100,
  colorTemp: -90,
  shadowSplitTint: 100,
  shadowToe: 0.15,
  // Spatial Blending
  adjacentRoomDimPct: 65,
  doorwaySpillPct: 100,
  exteriorMistMix: 42,
  exteriorDesatPct: 32,
  tiltShiftBlurPx: 3.5,
  voidMistBlend: 75,
  // Normal & Lighting
  normalStrength: 115,
  reliefScale: 1.6,
  interiorLampIntensity: 95,
  propLanternIntensity: 125,
  windowShaftIntensity: 55,
  weatherFxIntensity: 80,
  // Depth, Scale & Actors
  occluderOpacity: 68,
  chibiHeightMeters: 1.88,
  propScalePct: 100,
  chibiShadowStrength: 65,
  chibiAmbientBlend: 78,
  chibiBlackLift: 48,
  chibiLightWrap: 56,
};

export const SCENE_STYLE_PRESETS: Record<
  SceneStylePresetId,
  { id: SceneStylePresetId; label: string; tooltip: string; params: SceneLabParams }
> = {
  coastal_airy: {
    id: 'coastal_airy',
    label: '海霧清透',
    tooltip: '貼合 coastal_nagi 亮色毛玻璃：外圍十字路口帶柔和晨霧退後感，室內木質清透溫潤。',
    params: { ...DEFAULT_SCENE_LAB_PARAMS },
  },
  diorama_focus: {
    id: 'diorama_focus',
    label: '微縮景深',
    tooltip: '強化 N·L 法線凹凸與外圍微縮模型模糊 (Tilt-Shift)，壓暗鄰房突顯舞台盒景感。',
    params: {
      ...DEFAULT_SCENE_LAB_PARAMS,
      contrastPct: 115,
      gamma: 0.91,
      saturationPct: 110,
      adjacentRoomDimPct: 52,
      doorwaySpillPct: 58,
      exteriorMistMix: 48,
      exteriorDesatPct: 44,
      tiltShiftBlurPx: 6.5,
      normalStrength: 145,
      interiorLampIntensity: 118,
      propLanternIntensity: 145,
      chibiShadowStrength: 78,
    },
  },
  cinema_amber: {
    id: 'cinema_amber',
    label: '暖木電影',
    tooltip: '電影感 S-Curve 反差、暖琥珀室內燈池與青灰冷暗部對比。',
    params: {
      ...DEFAULT_SCENE_LAB_PARAMS,
      contrastPct: 122,
      gamma: 0.89,
      brightnessPct: 99,
      saturationPct: 114,
      colorTemp: 24,
      shadowSplitTint: 46,
      shadowToe: 0.015,
      adjacentRoomDimPct: 48,
      doorwaySpillPct: 68,
      exteriorMistMix: 36,
      exteriorDesatPct: 38,
      tiltShiftBlurPx: 4.0,
      normalStrength: 138,
      interiorLampIntensity: 135,
      propLanternIntensity: 165,
      windowShaftIntensity: 78,
      chibiAmbientBlend: 86,
      chibiBlackLift: 54,
      chibiLightWrap: 68,
    },
  },
  raw_neutral: {
    id: 'raw_neutral',
    label: '原圖 1:1',
    tooltip: '還原接近未調色的 1:1 原始輸入質感，方便隨時做對比基準。',
    params: {
      contrastPct: 100,
      gamma: 1.0,
      brightnessPct: 100,
      saturationPct: 100,
      colorTemp: 0,
      shadowSplitTint: 0,
      shadowToe: 0.0,
      adjacentRoomDimPct: 0,
      doorwaySpillPct: 0,
      exteriorMistMix: 0,
      exteriorDesatPct: 0,
      tiltShiftBlurPx: 0,
      voidMistBlend: 0,
      normalStrength: 0,
      reliefScale: 1.0,
      interiorLampIntensity: 0,
      propLanternIntensity: 0,
      windowShaftIntensity: 0,
      weatherFxIntensity: 0,
      occluderOpacity: 75,
      chibiHeightMeters: 1.88,
      propScalePct: 100,
      chibiShadowStrength: 35,
      chibiAmbientBlend: 0,
      chibiBlackLift: 0,
      chibiLightWrap: 0,
    },
  },
};

export const SCENE_LAB_SLIDER_GROUPS: ReadonlyArray<{
  id: SceneLabSliderGroup;
  label: string;
}> = [
  { id: 'grading', label: '調色' },
  { id: 'blending', label: '室內外融合' },
  { id: 'lighting', label: '打光與法線' },
  { id: 'depth_actors', label: '遮擋與小人' },
];

export const SCENE_LAB_SLIDER_META: readonly SceneLabSliderMeta[] = [
  // Grading
  {
    key: 'contrastPct',
    group: 'grading',
    label: 'S-Curve 對比',
    unit: '%',
    min: 75,
    max: 140,
    step: 1,
    tooltip: '於線性色域套用柔和 S-Curve 對比，拉開立體層次且保護亮部細節不過曝。',
  },
  {
    key: 'gamma',
    group: 'grading',
    label: '中間調 Gamma',
    unit: '',
    min: 0.72,
    max: 1.35,
    step: 0.01,
    tooltip: '低於 1.0 可收斂淺灰底圖的粉霧感；高於 1.0 可提亮暗部細節。',
  },
  {
    key: 'brightnessPct',
    group: 'grading',
    label: '曝光明度',
    unit: '%',
    min: 75,
    max: 130,
    step: 1,
    tooltip: '線性曝光倍率，微調場景整體亮暗基準以襯托亮色毛玻璃 HUD。',
  },
  {
    key: 'saturationPct',
    group: 'grading',
    label: '色彩飽和度',
    unit: '%',
    min: 60,
    max: 145,
    step: 1,
    tooltip: '控制木質、榻榻米與植物彩度，避免過度搶奪角色立繪焦點。',
  },
  {
    key: 'colorTemp',
    group: 'grading',
    label: '冷暖色溫',
    unit: '',
    min: -100,
    max: 100,
    step: 2,
    tooltip: '負值偏海霧清冷藍青，正值偏檜木暖陽琥珀。',
  },
  {
    key: 'shadowSplitTint',
    group: 'grading',
    label: '暗部海霧青',
    unit: '%',
    min: 0,
    max: 100,
    step: 2,
    tooltip: '為陰影暗部注入低飽和海霧青灰補色，同時讓受光高光保持暖沙木色調。',
  },
  {
    key: 'shadowToe',
    group: 'grading',
    label: '暗部托底',
    unit: '',
    min: 0,
    max: 0.15,
    step: 0.005,
    tooltip: '柔和墊高最深暗部，防止夜晚或暗房出現生硬死黑塊。',
  },
  // Spatial Blending
  {
    key: 'adjacentRoomDimPct',
    group: 'blending',
    label: '鄰近暗房壓暗',
    unit: '%',
    min: 0,
    max: 80,
    step: 1,
    tooltip: '壓暗並柔化非當前所在的連通子房，突顯當前所在亮房舞台。',
  },
  {
    key: 'doorwaySpillPct',
    group: 'blending',
    label: '門縫暖光滲出',
    unit: '%',
    min: 0,
    max: 100,
    step: 2,
    tooltip: '模擬亮房燈光從連通門洞向鄰近暗房邊緣滲出的柔暈過渡。',
  },
  {
    key: 'exteriorMistMix',
    group: 'blending',
    label: '外景空氣霧化',
    unit: '%',
    min: 0,
    max: 85,
    step: 1,
    tooltip: '讓外圍十字路口與鄰棟街景融入天色空氣薄霧，消除室內外剪貼感。',
  },
  {
    key: 'exteriorDesatPct',
    group: 'blending',
    label: '外景降彩退後',
    unit: '%',
    min: 0,
    max: 80,
    step: 1,
    tooltip: '適度降低十字路口與街廓彩度，將玩家視覺重心自然鎖回室內房間。',
  },
  {
    key: 'tiltShiftBlurPx',
    group: 'blending',
    label: '外圍微縮景深',
    unit: 'px',
    min: 0,
    max: 10,
    step: 0.5,
    tooltip: '針對外圍十字路口與邊緣街廓套用微縮模型景深模糊 (Tilt-Shift DoF)。',
  },
  {
    key: 'voidMistBlend',
    group: 'blending',
    label: '黑底海霧柔化',
    unit: '%',
    min: 0,
    max: 100,
    step: 2,
    tooltip: '當底圖沒有外景街廓（如閣樓黑底）時，將生硬黑邊柔化為空氣海霧。',
  },
  // Normal & Lighting
  {
    key: 'normalStrength',
    group: 'lighting',
    label: 'N·L 法線受光',
    unit: '%',
    min: 0,
    max: 200,
    step: 2,
    tooltip: '控制天光與立燈對房間牆面、地板、道具法線方向 (N·L) 的立體明暗反差。',
  },
  {
    key: 'reliefScale',
    group: 'lighting',
    label: '2D 浮雕深度',
    unit: 'x',
    min: 0.5,
    max: 4.0,
    step: 0.1,
    tooltip: '切換為「2D自動浮雕」或一般底圖時，即時從像素明暗梯度推算法線的凹凸幅度。',
  },
  {
    key: 'interiorLampIntensity',
    group: 'lighting',
    label: '室內暖燈池',
    unit: '%',
    min: 0,
    max: 200,
    step: 2,
    tooltip: '當前亮房中央的柔和暖黃照明燈池（黃昏與夜晚會自動增強以保室內溫馨通透）。',
  },
  {
    key: 'propLanternIntensity',
    group: 'lighting',
    label: '可移立燈點光',
    unit: '%',
    min: 0,
    max: 220,
    step: 2,
    tooltip: '拖曳場上「和紙立燈」時，即時對周圍牆壁、地板法線與 Q 版小人打出的暖光強度。',
  },
  {
    key: 'windowShaftIntensity',
    group: 'lighting',
    label: '斜射窗光束',
    unit: '%',
    min: 0,
    max: 150,
    step: 2,
    tooltip: '清晨、晴晝與日落時透過窗格投進室內的斜射空氣光束濃度。',
  },
  {
    key: 'weatherFxIntensity',
    group: 'lighting',
    label: '天氣與濕地光',
    unit: '%',
    min: 0,
    max: 150,
    step: 2,
    tooltip: '控制雨絲／雪粒粒子、陰雨漫射霧氣與雨天地面微反光強度。',
  },
  // Depth & Actors
  {
    key: 'chibiHeightMeters',
    group: 'depth_actors',
    label: '小人等效身高',
    unit: 'm',
    min: 1.35,
    max: 2.15,
    step: 0.02,
    tooltip: '以物理公尺鎖定 Q 版小人身高，與 3.10m 牆高、2.15m 門框及 1.96m 調理床維持精準 1:1 比例。',
  },
  {
    key: 'propScalePct',
    group: 'depth_actors',
    label: '道具比例倍率',
    unit: '%',
    min: 80,
    max: 125,
    step: 1,
    tooltip: '微調場上可移動 2D+Normal 家具道具尺寸（100% 為嚴格物理公尺 1:1 對齊）。',
  },
  {
    key: 'occluderOpacity',
    group: 'depth_actors',
    label: '前牆半透遮擋',
    unit: '%',
    min: 0,
    max: 100,
    step: 2,
    tooltip: '控制前景矮牆與櫃台 (*_occ) 遮住小人與道具時的半透 X-Ray 比例。',
  },
  {
    key: 'chibiShadowStrength',
    group: 'depth_actors',
    label: '腳底接觸柔影',
    unit: '%',
    min: 0,
    max: 100,
    step: 2,
    tooltip: 'Q 版小人與可拖曳道具腳底的雙層 AO 暗影與天光偏移投射影濃度。',
  },
  {
    key: 'chibiAmbientBlend',
    group: 'depth_actors',
    label: '小人環境調色',
    unit: '%',
    min: 0,
    max: 100,
    step: 2,
    tooltip: '透過 WebGL2 將場景色溫、曝光、Gamma 與 S-Curve 調色同步套用於生成小人。',
  },
  {
    key: 'chibiBlackLift',
    group: 'depth_actors',
    label: '暗部黑線柔化',
    unit: '%',
    min: 0,
    max: 100,
    step: 2,
    tooltip: '墊高生成小人的深黑描線與深色服裝黑位，消除貼紙感並融入海霧陰影。',
  },
  {
    key: 'chibiLightWrap',
    group: 'depth_actors',
    label: '輪廓包覆反光',
    unit: '%',
    min: 0,
    max: 100,
    step: 2,
    tooltip: '依小人真實 Alpha 邊緣計算天光／行燈側邊包覆高光與腳底木地板暖反光。',
  },
];

export interface SkyLightingPreset {
  sunDir: [number, number, number];
  sunColor: [number, number, number];
  ambientColor: [number, number, number];
  mistColor: [number, number, number];
  voidBlendColor: [number, number, number];
  nightFactor: number;
  shaftColor: [number, number, number];
  actorTintRgba: string;
}

export function resolveSkyWeatherLighting(
  sky: SkyIcon,
  weather: WeatherKind
): SkyLightingPreset {
  let sunDir: [number, number, number] = [0.48, 0.78, 0.38];
  let sunColor: [number, number, number] = [1.0, 0.97, 0.91];
  let ambientColor: [number, number, number] = [0.56, 0.62, 0.68];
  let mistColor: [number, number, number] = [0.87, 0.91, 0.93];
  let voidBlendColor: [number, number, number] = [0.78, 0.84, 0.87];
  let nightFactor = 0.0;
  let shaftColor: [number, number, number] = [1.0, 0.96, 0.86];
  let actorTintRgba = 'rgba(244, 248, 250, 0.08)';

  if (sky === 'dawn') {
    sunDir = [0.68, 0.48, 0.54];
    sunColor = [1.02, 0.84, 0.78];
    ambientColor = [0.52, 0.56, 0.68];
    mistColor = [0.85, 0.87, 0.92];
    voidBlendColor = [0.72, 0.76, 0.84];
    nightFactor = 0.12;
    shaftColor = [1.0, 0.85, 0.78];
    actorTintRgba = 'rgba(252, 214, 198, 0.16)';
  } else if (sky === 'sunset') {
    sunDir = [-0.66, 0.44, 0.60];
    sunColor = [1.08, 0.74, 0.48];
    ambientColor = [0.46, 0.44, 0.58];
    mistColor = [0.84, 0.76, 0.74];
    voidBlendColor = [0.62, 0.56, 0.60];
    nightFactor = 0.25;
    shaftColor = [1.0, 0.74, 0.44];
    actorTintRgba = 'rgba(245, 174, 118, 0.22)';
  } else if (sky === 'moon') {
    sunDir = [-0.36, 0.74, -0.56];
    sunColor = [0.44, 0.56, 0.82];
    ambientColor = [0.22, 0.28, 0.42];
    mistColor = [0.28, 0.34, 0.46];
    voidBlendColor = [0.16, 0.21, 0.30];
    nightFactor = 1.0;
    shaftColor = [0.56, 0.70, 0.95];
    actorTintRgba = 'rgba(84, 112, 168, 0.26)';
  }

  // Weather modulation
  if (weather === 'cloudy') {
    sunColor = [sunColor[0] * 0.74, sunColor[1] * 0.78, sunColor[2] * 0.84];
    ambientColor = [ambientColor[0] * 1.08, ambientColor[1] * 1.09, ambientColor[2] * 1.12];
    mistColor = [
      mistColor[0] * 0.94 + 0.04,
      mistColor[1] * 0.95 + 0.04,
      mistColor[2] * 0.96 + 0.04,
    ];
  } else if (weather === 'rain') {
    sunColor = [sunColor[0] * 0.56, sunColor[1] * 0.63, sunColor[2] * 0.76];
    ambientColor = [ambientColor[0] * 0.92, ambientColor[1] * 0.98, ambientColor[2] * 1.12];
    mistColor = [mistColor[0] * 0.82, mistColor[1] * 0.88, mistColor[2] * 0.96];
    actorTintRgba = sky === 'moon' ? 'rgba(72, 104, 158, 0.30)' : 'rgba(130, 162, 182, 0.22)';
  } else if (weather === 'snow') {
    sunColor = [sunColor[0] * 0.84, sunColor[1] * 0.89, sunColor[2] * 0.98];
    ambientColor = [ambientColor[0] * 1.14, ambientColor[1] * 1.18, ambientColor[2] * 1.24];
    mistColor = [
      Math.min(0.96, mistColor[0] * 0.92 + 0.1),
      Math.min(0.97, mistColor[1] * 0.94 + 0.1),
      Math.min(0.99, mistColor[2] * 0.96 + 0.1),
    ];
    actorTintRgba = 'rgba(218, 232, 244, 0.20)';
  }

  return {
    sunDir,
    sunColor,
    ambientColor,
    mistColor,
    voidBlendColor,
    nightFactor,
    shaftColor,
    actorTintRgba,
  };
}

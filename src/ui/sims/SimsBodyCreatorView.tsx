import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { GlassCapsule } from '../primitives/GlassPrimitives.tsx';
import { ChevronLeftIcon } from '../primitives/VectorIcons.tsx';
import {
  buildSkinLut,
  prepareMatrixBody,
  renderMatrixMorphFrame,
  type MatrixPreparedBody,
} from './bodyMatrixMorph.ts';
import {
  buildExpandFramePolylines,
  DEFAULT_BODY_PLINE,
  DEFAULT_SPINE_SEGMENTS,
  initMorphAssets,
  renderHierarchyWarpToCanvas,
  type BoneSpineSegment,
  type CadPline,
  type LoadedMorphAssets,
} from './meshMorphEngine.ts';

const CANVAS_W = 768;
const CANVAS_H = 1376;
const MORPH_W = 1584;
const MORPH_H = 2816;
const CENTER_X = 0.502;
const PROXY_BASE = 'http://127.0.0.1:5185';

interface FatTierSpec {
  group: 'A' | 'B' | 'C' | 'D' | 'E';
  suffix: string;
  label: string;
  waistScale: number;
}

const FAT_TIERS: FatTierSpec[] = [
  { group: 'A', suffix: 'lean', label: '精實', waistScale: 0.78 },
  { group: 'B', suffix: 'standard', label: '標準', waistScale: 0.88 },
  { group: 'C', suffix: 'smooth', label: '平順', waistScale: 0.98 },
  { group: 'D', suffix: 'solid', label: '厚實', waistScale: 1.08 },
  { group: 'E', suffix: 'husky', label: '豐腴', waistScale: 1.2 },
];

type AnimalId = 'monkey' | 'sheep' | 'wolf' | 'fox' | 'tiger' | 'bear';

interface AnimalBodySpec {
  id: AnimalId;
  label: string;
  pillClass: string;
}

function getBodyAnimal(col: number, fatIdx: number): AnimalBodySpec {
  if (col <= 2 && fatIdx <= 2) {
    return { id: 'monkey', label: '靈猴型', pillClass: 'bg-amber-400/20 border-amber-500/50 text-amber-900' };
  }
  if (col <= 3 && fatIdx >= 3) {
    return { id: 'sheep', label: '軟羊型', pillClass: 'bg-rose-400/20 border-rose-400/50 text-rose-900' };
  }
  if (col >= 4 && fatIdx >= 3) {
    return { id: 'bear', label: '暖熊型', pillClass: 'bg-orange-800/15 border-amber-700/45 text-amber-950' };
  }
  if (col >= 6 && fatIdx <= 2) {
    return { id: 'tiger', label: '猛虎型', pillClass: 'bg-teal-500/15 border-teal-600/45 text-teal-950' };
  }
  if (col >= 3 && col <= 5 && fatIdx <= 1) {
    return { id: 'wolf', label: '孤狼型', pillClass: 'bg-sky-500/15 border-sky-500/45 text-sky-950' };
  }
  return { id: 'fox', label: '赤狐型', pillClass: 'bg-orange-400/20 border-orange-500/45 text-orange-950' };
}

function AnimalBodySvg({ id, className = 'w-5 h-5' }: { id: AnimalId; className?: string }): ReactElement {
  return (
    <svg viewBox="0 0 32 32" className={className} fill="none">
      {id === 'wolf' && (
        <>
          <path d="M6 15 L8 4 L14 10 Z" fill="#64748B" stroke="#334155" strokeWidth="1.4" strokeLinejoin="round" />
          <path d="M26 15 L24 4 L18 10 Z" fill="#64748B" stroke="#334155" strokeWidth="1.4" strokeLinejoin="round" />
          <path d="M8.5 13 L9.5 7 L12.5 10.5 Z" fill="#CBD5E1" />
          <path d="M23.5 13 L22.5 7 L19.5 10.5 Z" fill="#CBD5E1" />
          <ellipse cx="16" cy="18.5" rx="10" ry="8.5" fill="#94A3B8" stroke="#334155" strokeWidth="1.4" />
          <path d="M9 19 C11 16.5 14 17 16 19 C18 17 21 16.5 23 19 C23 23.5 20 26.5 16 26.5 C12 26.5 9 23.5 9 19 Z" fill="#F8FAFC" />
          <circle cx="12" cy="16.5" r="1.4" fill="#1E293B" />
          <circle cx="20" cy="16.5" r="1.4" fill="#1E293B" />
          <circle cx="10" cy="19.5" r="1.5" fill="#FDA4AF" opacity="0.75" />
          <circle cx="22" cy="19.5" r="1.5" fill="#FDA4AF" opacity="0.75" />
          <polygon points="14.5,19.5 17.5,19.5 16,21.4" fill="#1E293B" />
          <path d="M14.2 22.5 Q16 24 17.8 22.5" stroke="#334155" strokeWidth="1.2" strokeLinecap="round" />
        </>
      )}
      {id === 'bear' && (
        <>
          <circle cx="8" cy="9.5" r="4" fill="#B45309" stroke="#78350F" strokeWidth="1.4" />
          <circle cx="24" cy="9.5" r="4" fill="#B45309" stroke="#78350F" strokeWidth="1.4" />
          <circle cx="8" cy="9.5" r="2" fill="#FDE68A" />
          <circle cx="24" cy="9.5" r="2" fill="#FDE68A" />
          <ellipse cx="16" cy="18" rx="10.5" ry="9" fill="#D97706" stroke="#78350F" strokeWidth="1.4" />
          <ellipse cx="16" cy="20.5" rx="5.2" ry="4" fill="#FEF3C7" />
          <circle cx="11.8" cy="16" r="1.4" fill="#451A03" />
          <circle cx="20.2" cy="16" r="1.4" fill="#451A03" />
          <circle cx="9.2" cy="19" r="1.7" fill="#FDA4AF" opacity="0.8" />
          <circle cx="22.8" cy="19" r="1.7" fill="#FDA4AF" opacity="0.8" />
          <ellipse cx="16" cy="19.2" rx="1.8" ry="1.2" fill="#451A03" />
          <path d="M14 21.8 Q16 23.4 18 21.8" stroke="#78350F" strokeWidth="1.2" strokeLinecap="round" />
        </>
      )}
      {id === 'monkey' && (
        <>
          <circle cx="5.5" cy="17" r="3.6" fill="#F59E0B" stroke="#92400E" strokeWidth="1.3" />
          <circle cx="26.5" cy="17" r="3.6" fill="#F59E0B" stroke="#92400E" strokeWidth="1.3" />
          <circle cx="5.5" cy="17" r="1.8" fill="#FDE68A" />
          <circle cx="26.5" cy="17" r="1.8" fill="#FDE68A" />
          <ellipse cx="16" cy="17.5" rx="9.5" ry="9" fill="#D97706" stroke="#92400E" strokeWidth="1.4" />
          <path d="M14 8.5 Q16 5 18.5 8.5" stroke="#92400E" strokeWidth="1.5" strokeLinecap="round" />
          <path d="M9.5 16.5 C9.5 13 13 12 16 14 C19 12 22.5 13 22.5 16.5 C23 21.5 20 25 16 25 C12 25 9 21.5 9.5 16.5 Z" fill="#FEF3C7" />
          <circle cx="12.5" cy="16.5" r="1.4" fill="#451A03" />
          <circle cx="19.5" cy="16.5" r="1.4" fill="#451A03" />
          <circle cx="10.2" cy="19.5" r="1.5" fill="#FDA4AF" opacity="0.85" />
          <circle cx="21.8" cy="19.5" r="1.5" fill="#FDA4AF" opacity="0.85" />
          <path d="M13.6 21 Q16 23.2 18.4 21" stroke="#78350F" strokeWidth="1.3" strokeLinecap="round" />
        </>
      )}
      {id === 'fox' && (
        <>
          <path d="M5.5 15 L7.5 4.5 L14 10 Z" fill="#FB923C" stroke="#9A3412" strokeWidth="1.4" strokeLinejoin="round" />
          <path d="M26.5 15 L24.5 4.5 L18 10 Z" fill="#FB923C" stroke="#9A3412" strokeWidth="1.4" strokeLinejoin="round" />
          <path d="M8.2 12.5 L9.2 7.2 L12.2 10.2 Z" fill="#FFF7ED" />
          <path d="M23.8 12.5 L22.8 7.2 L19.8 10.2 Z" fill="#FFF7ED" />
          <ellipse cx="16" cy="18.5" rx="10" ry="8" fill="#FB923C" stroke="#9A3412" strokeWidth="1.4" />
          <path d="M7.5 19.5 Q12 18.5 16 21 Q20 18.5 24.5 19.5 Q22.5 26 16 26.5 Q9.5 26 7.5 19.5 Z" fill="#FFF7ED" />
          <circle cx="12" cy="16.5" r="1.4" fill="#431407" />
          <circle cx="20" cy="16.5" r="1.4" fill="#431407" />
          <circle cx="9.8" cy="19.4" r="1.5" fill="#FDA4AF" opacity="0.8" />
          <circle cx="22.2" cy="19.4" r="1.5" fill="#FDA4AF" opacity="0.8" />
          <polygon points="14.7,20 17.3,20 16,21.6" fill="#431407" />
          <path d="M14.4 22.8 Q16 24 17.6 22.8" stroke="#9A3412" strokeWidth="1.2" strokeLinecap="round" />
        </>
      )}
      {id === 'tiger' && (
        <>
          <circle cx="8" cy="10" r="3.6" fill="#F59E0B" stroke="#78350F" strokeWidth="1.4" />
          <circle cx="24" cy="10" r="3.6" fill="#F59E0B" stroke="#78350F" strokeWidth="1.4" />
          <ellipse cx="16" cy="18" rx="10.2" ry="8.8" fill="#FBBF24" stroke="#78350F" strokeWidth="1.4" />
          <path d="M14 11.5 L18 11.5 M16 10.5 L16 14 M14.2 13.5 L17.8 13.5" stroke="#78350F" strokeWidth="1.3" strokeLinecap="round" />
          <ellipse cx="16" cy="20.8" rx="4.8" ry="3.5" fill="#FEF3C7" />
          <circle cx="11.8" cy="16.5" r="1.4" fill="#451A03" />
          <circle cx="20.2" cy="16.5" r="1.4" fill="#451A03" />
          <circle cx="9.5" cy="19.3" r="1.6" fill="#FDA4AF" opacity="0.85" />
          <circle cx="22.5" cy="19.3" r="1.6" fill="#FDA4AF" opacity="0.85" />
          <polygon points="14.5,19.4 17.5,19.4 16,21" fill="#451A03" />
          <path d="M14 22 Q16 23.6 18 22" stroke="#78350F" strokeWidth="1.2" strokeLinecap="round" />
        </>
      )}
      {id === 'sheep' && (
        <>
          <ellipse cx="7" cy="17.5" rx="3.4" ry="4.5" transform="rotate(16 7 17.5)" fill="#F9A8D4" stroke="#9D174D" strokeWidth="1.3" />
          <ellipse cx="25" cy="17.5" rx="3.4" ry="4.5" transform="rotate(-16 25 17.5)" fill="#F9A8D4" stroke="#9D174D" strokeWidth="1.3" />
          <ellipse cx="16" cy="18.5" rx="9" ry="8" fill="#FFF1F2" stroke="#9D174D" strokeWidth="1.4" />
          <path d="M8.5 13 C8.5 9.5 12 8.5 14 10 C15 7.5 18.5 7.5 19.5 10 C21.5 8.5 24 10 23.5 13 C22.5 14.5 19.5 14.5 16 14.2 C12.5 14.5 9.5 14.5 8.5 13 Z" fill="#FFFFFF" stroke="#9D174D" strokeWidth="1.2" />
          <circle cx="12.5" cy="17.5" r="1.4" fill="#831843" />
          <circle cx="19.5" cy="17.5" r="1.4" fill="#831843" />
          <circle cx="10" cy="20" r="1.6" fill="#FDA4AF" opacity="0.9" />
          <circle cx="22" cy="20" r="1.6" fill="#FDA4AF" opacity="0.9" />
          <path d="M14.5 20.8 Q16 22.3 17.5 20.8" stroke="#9D174D" strokeWidth="1.2" strokeLinecap="round" />
        </>
      )}
    </svg>
  );
}

interface SkinBrightSpec {
  id: string;
  tag: string;
  L_lit: number;
  dL_shd: number;
  dL_hi: number;
  c_mul: number;
}

const SKIN_BRIGHTNESS: SkinBrightSpec[] = [
  { id: 'S01', tag: 'fair', L_lit: 0.968, dL_shd: 0.062, dL_hi: 0.02, c_mul: 0.48 },
  { id: 'S02', tag: 'fair', L_lit: 0.925, dL_shd: 0.072, dL_hi: 0.03, c_mul: 0.88 },
  { id: 'S03', tag: 'fair', L_lit: 0.878, dL_shd: 0.082, dL_hi: 0.04, c_mul: 1.12 },
  { id: 'S04', tag: 'natural', L_lit: 0.825, dL_shd: 0.09, dL_hi: 0.05, c_mul: 1.32 },
  { id: 'S05', tag: 'natural', L_lit: 0.765, dL_shd: 0.098, dL_hi: 0.062, c_mul: 1.5 },
  { id: 'S06', tag: 'tan', L_lit: 0.695, dL_shd: 0.104, dL_hi: 0.076, c_mul: 1.65 },
  { id: 'S07', tag: 'tan', L_lit: 0.615, dL_shd: 0.11, dL_hi: 0.092, c_mul: 1.72 },
  { id: 'S08', tag: 'bronze', L_lit: 0.528, dL_shd: 0.112, dL_hi: 0.108, c_mul: 1.62 },
  { id: 'S09', tag: 'bronze', L_lit: 0.438, dL_shd: 0.108, dL_hi: 0.126, c_mul: 1.42 },
];

const TONE_BIASES = [
  { id: 'T1', label: '冷調', da: -0.0025, db: -0.006, d_sss: -0.0015, dot: '#DCE8F5' },
  { id: 'T2', label: '中性', da: 0.0, db: 0.0, d_sss: 0.0, dot: '#F3DFCF' },
  { id: 'T3', label: '紅潤', da: 0.0032, db: -0.002, d_sss: 0.0025, dot: '#F4CFCB' },
  { id: 'T4', label: '暖金', da: -0.0005, db: 0.0058, d_sss: 0.0005, dot: '#F6DFB8' },
] as const;

const LOOKBOOK_BOOKS = [
  {
    id: 'book_urban',
    vol: 'VOL.01',
    title: '都會俐落',
    en: 'URBAN TAILORED',
    accent: '#0F766E',
    costumeIds: [
      'costume_01_white_shirt',
      'costume_02_camel_trench',
      'costume_07_navy_suit',
      'costume_12_charcoal_overcoat',
      'costume_18_plaid_blazer',
    ],
    stickers: [
      '/_temp_placeholders/items/gift_cedar_perfume.png',
      '/_temp_placeholders/items/gift_silk_pocket_square.png',
    ],
  },
  {
    id: 'book_japanese',
    vol: 'VOL.02',
    title: '日系質感',
    en: 'TOKYO RELAXED',
    accent: '#B45309',
    costumeIds: [
      'costume_03_linen_relaxed',
      'costume_05_preppy_vest',
      'costume_08_breton_stripe',
      'costume_10_barista_apron',
      'costume_15_mocha_cardigan',
    ],
    stickers: [
      '/_temp_placeholders/items/cons_herbal_tea.png',
      '/_temp_placeholders/items/gift_vintage_vinyl.png',
    ],
  },
  {
    id: 'book_street',
    vol: 'VOL.03',
    title: '街頭機能',
    en: 'STREET & TECH',
    accent: '#334155',
    costumeIds: [
      'costume_04_grey_hoodie',
      'costume_06_tech_cargo',
      'costume_09_varsity_bomber',
      'costume_14_denim_trucker',
      'costume_16_biker_moto',
    ],
    stickers: [
      '/_temp_placeholders/items/gift_single_malt.png',
      '/_temp_placeholders/items/prep_edge_ring.png',
    ],
  },
  {
    id: 'book_resort',
    vol: 'VOL.04',
    title: '居家渡假',
    en: 'RESORT & LOUNGE',
    accent: '#0369A1',
    costumeIds: [
      'costume_11_cuban_resort',
      'costume_13_gym_tank',
      'costume_17_modern_jinbei',
      'costume_19_windbreaker_track',
      'costume_20_satin_pajama',
    ],
    stickers: [
      '/_temp_placeholders/items/prep_bergamot_oil.png',
      '/_temp_placeholders/items/cons_omamori_charm.png',
    ],
  },
] as const;

const COSTUME_PRESETS = [
  { id: 'costume_01_white_shirt', label: '極簡白襯衫西褲', url: '/sims-costumes/costume_01_white_shirt.png', colors: ['#FFFFFF', '#363B42'] },
  { id: 'costume_02_camel_trench', label: '都會駝色風衣', url: '/sims-costumes/costume_02_camel_trench.png', colors: ['#C69C72', '#3B2B23'] },
  { id: 'costume_03_linen_relaxed', label: '日系寬鬆亞麻', url: '/sims-costumes/costume_03_linen_relaxed.png', colors: ['#E2DACB', '#CBBBA0'] },
  { id: 'costume_04_grey_hoodie', label: '街頭連帽衛衣', url: '/sims-costumes/costume_04_grey_hoodie.png', colors: ['#A7ACB2', '#1F242A'] },
  { id: 'costume_05_preppy_vest', label: '學院針織背心', url: '/sims-costumes/costume_05_preppy_vest.png', colors: ['#1E304F', '#9CC2E6'] },
  { id: 'costume_06_tech_cargo', label: '機能黑魂工裝', url: '/sims-costumes/costume_06_tech_cargo.png', colors: ['#1A1D21', '#4B5642'] },
  { id: 'costume_07_navy_suit', label: '深海雙排扣西裝', url: '/sims-costumes/costume_07_navy_suit.png', colors: ['#182438', '#5A232B'] },
  { id: 'costume_08_breton_stripe', label: '法式條紋海魂衫', url: '/sims-costumes/costume_08_breton_stripe.png', colors: ['#F5EFE2', '#22344D'] },
  { id: 'costume_09_varsity_bomber', label: '復古棒球夾克', url: '/sims-costumes/costume_09_varsity_bomber.png', colors: ['#264B37', '#F2E9D8'] },
  { id: 'costume_10_barista_apron', label: '咖啡師圍裙日常', url: '/sims-costumes/costume_10_barista_apron.png', colors: ['#4F5841', '#2B3C55'] },
  { id: 'costume_11_cuban_resort', label: '夏日渡假古巴領', url: '/sims-costumes/costume_11_cuban_resort.png', colors: ['#8CA38E', '#F6F3EC'] },
  { id: 'costume_12_charcoal_overcoat', label: '極地高領大衣', url: '/sims-costumes/costume_12_charcoal_overcoat.png', colors: ['#3B3F46', '#181A1E'] },
  { id: 'costume_13_gym_tank', label: '健身房運動背心', url: '/sims-costumes/costume_13_gym_tank.png', colors: ['#3E7C79', '#1B1E23'] },
  { id: 'costume_14_denim_trucker', label: '美式單寧牛仔組', url: '/sims-costumes/costume_14_denim_trucker.png', colors: ['#4B698B', '#B88450'] },
  { id: 'costume_15_mocha_cardigan', label: '溫柔開襟針織衫', url: '/sims-costumes/costume_15_mocha_cardigan.png', colors: ['#8D6E59', '#F7F1E3'] },
  { id: 'costume_16_biker_moto', label: '賽車皮衣酷帥風', url: '/sims-costumes/costume_16_biker_moto.png', colors: ['#16181C', '#C8CDD4'] },
  { id: 'costume_17_modern_jinbei', label: '極簡和風甚平', url: '/sims-costumes/costume_17_modern_jinbei.png', colors: ['#232F44', '#8E735B'] },
  { id: 'costume_18_plaid_blazer', label: '偵探格紋西裝', url: '/sims-costumes/costume_18_plaid_blazer.png', colors: ['#6E5340', '#1E2024'] },
  { id: 'costume_19_windbreaker_track', label: '輕機能運動套裝', url: '/sims-costumes/costume_19_windbreaker_track.png', colors: ['#A3C6E2', '#1D2C44'] },
  { id: 'costume_20_satin_pajama', label: '居家絲質睡衣組', url: '/sims-costumes/costume_20_satin_pajama.png', colors: ['#566473', '#F4EFE6'] },
] as const;

const SURVEY_STEPS = [
  { id: 1, tag: '建檔', question: '設定他的名字與年齡' },
  { id: 2, tag: '膚色', question: '選擇識別證膚色' },
  { id: 3, tag: '造型', question: '為他挑選服裝與髮型' },
  { id: 4, tag: '比例', question: '身高與腿長校準' },
  { id: 5, tag: '身形', question: '滑動觸控板調整體態' },
  { id: 6, tag: '個性', question: '貼上他的性格貼紙' },
  { id: 7, tag: '亮相', question: '角色檔案完成' },
] as const;

interface PsychOption {
  id: string;
  label: string;
  trait: string;
  img: string;
  tone: string;
  rot: string;
  eScore: number; // +1 E, -1 I
  fScore: number; // +1 F, -1 T
  nice: number;   // +1 Angel, -1 Devil/Mischief
}

const PSYCH_SURVEY: ReadonlyArray<{ q: string; options: readonly PsychOption[] }> = [
  {
    q: '週末午後他會待在哪？',
    options: [
      { id: 'sunny', label: '陽光咖啡廳', trait: '陽光開朗', img: '/_temp_placeholders/items/prep_bergamot_oil.png', tone: 'bg-amber-400/20 border-amber-500/50 text-amber-900', rot: '-3deg', eScore: 1, fScore: 1, nice: 1 },
      { id: 'calm', label: '安靜美術館', trait: '冷靜內斂', img: '/_temp_placeholders/items/gift_vintage_vinyl.png', tone: 'bg-slate-500/15 border-slate-500/40 text-slate-800', rot: '2deg', eScore: -1, fScore: -1, nice: 0 },
      { id: 'mysterious', label: '深夜爵士吧', trait: '神秘迷人', img: '/_temp_placeholders/items/gift_single_malt.png', tone: 'bg-indigo-500/15 border-indigo-500/45 text-indigo-900', rot: '-2deg', eScore: -1, fScore: 0, nice: -1 },
    ],
  },
  {
    q: '遇到突發狀況時他的反應？',
    options: [
      { id: 'steady', label: '冷靜擋在身前', trait: '沉穩可靠', img: '/_temp_placeholders/items/cons_omamori_charm.png', tone: 'bg-emerald-500/15 border-emerald-500/45 text-emerald-900', rot: '2.5deg', eScore: 0, fScore: -1, nice: 1 },
      { id: 'gentle', label: '先安撫你的情緒', trait: '溫柔體貼', img: '/_temp_placeholders/items/cons_herbal_tea.png', tone: 'bg-teal-500/15 border-teal-500/45 text-teal-900', rot: '-2.5deg', eScore: 0, fScore: 1, nice: 1 },
      { id: 'tsun', label: '嘴硬但默默解決', trait: '毒舌傲嬌', img: '/_temp_placeholders/items/gift_cedar_perfume.png', tone: 'bg-rose-500/15 border-rose-500/45 text-rose-900', rot: '3deg', eScore: -1, fScore: 0, nice: -1 },
    ],
  },
  {
    q: '他最吸引人的氣場是？',
    options: [
      { id: 'gentle', label: '春風般的包容', trait: '細膩包容', img: '/_temp_placeholders/items/gift_silk_pocket_square.png', tone: 'bg-teal-500/15 border-teal-500/45 text-teal-900', rot: '-2deg', eScore: -1, fScore: 1, nice: 1 },
      { id: 'sunny', label: '耀眼的自信魅力', trait: '耀眼自信', img: '/_temp_placeholders/items/gift_whey_pack.png', tone: 'bg-amber-400/20 border-amber-500/50 text-amber-900', rot: '2deg', eScore: 1, fScore: -1, nice: 0 },
      { id: 'mysterious', label: '讓人想探究的距離', trait: '若即若離', img: '/_temp_placeholders/items/prep_edge_ring.png', tone: 'bg-indigo-500/15 border-indigo-500/45 text-indigo-900', rot: '-3deg', eScore: -1, fScore: -1, nice: -1 },
    ],
  },
];

function clampBounded(value: number, minBound: number, maxBound: number, deadzone = 0.0001): number {
  if (minBound >= maxBound) return minBound;
  if (Math.abs(value - minBound) < deadzone) return minBound;
  return Math.max(minBound, Math.min(maxBound, value));
}

function computePersonalityProfile(answers: Array<PsychOption | null>): {
  mbti: string;
  alignTitle: string;
  angelPct: number;
} {
  let e = 0;
  let f = 0;
  let nice = 0;
  let count = 0;
  for (const a of answers) {
    if (!a) continue;
    e += a.eScore;
    f += a.fScore;
    nice += a.nice;
    count++;
  }
  const l1 = e >= 1 ? 'E' : 'I';
  const l2 = nice < 0 ? 'N' : 'S';
  const l3 = f >= 0 ? 'F' : 'T';
  const l4 = nice >= 1 ? 'J' : 'P';
  const mbti = `${l1}${l2}${l3}${l4}`;
  const angelPct = count === 0 ? 50 : clampBounded(Math.round(50 + (nice / Math.max(1, count)) * 42), 12, 96);
  const alignTitle =
    angelPct >= 75 ? '守序暖陽 · 天使系' : angelPct >= 50 ? '中立溫潤 · 治癒系' : angelPct >= 32 ? '危險迷人 · 傲嬌系' : '混亂魅惑 · 腹黑系';
  return { mbti, alignTitle, angelPct };
}

const STEP_CAMERA: ReadonlyArray<{ scale: number; originY: string; label: string }> = [
  { scale: 1.0, originY: '50%', label: '證件' },
  { scale: 1.0, originY: '50%', label: '證件' },
  { scale: 1.24, originY: '26%', label: '畫報' },
  { scale: 1.0, originY: '50%', label: '全身' },
  { scale: 1.95, originY: '30%', label: '2.0x' },
  { scale: 1.0, originY: '48%', label: '全身' },
  { scale: 1.0, originY: '48%', label: '亮相' },
];

type StageBackdrop = 'light' | 'mist' | 'dark';
type ZoomPreset = 'full' | 'body' | 'portrait';

const ZOOM_PRESETS: Record<ZoomPreset, { label: string; scale: number; originY: string }> = {
  full: { label: '全身', scale: 1, originY: '50%' },
  body: { label: '半身', scale: 1.75, originY: '31%' },
  portrait: { label: '特寫', scale: 2.65, originY: '16%' },
};
const ZOOM_ORDER: ZoomPreset[] = ['full', 'body', 'portrait'];

interface GeneratedCharItem {
  id: string;
  bodyId: string;
  label: string;
  facePrompt: string;
  clothesPrompt: string;
  url: string;
}

function oklabToSrgb(L: number, a: number, b: number): [number, number, number] {
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.291485548 * b;
  const l = l_ * l_ * l_;
  const m = m_ * m_ * m_;
  const s = s_ * s_ * s_;
  const r = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  const g = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  const bl = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;
  const enc = (u: number) => {
    const c = clampBounded(u, 0, 1);
    return Math.round(255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055));
  };
  return [enc(r), enc(g), enc(bl)];
}

function computeSwatchPair(sb: SkinBrightSpec, tb: (typeof TONE_BIASES)[number]): { lit: string; shd: string; hi: string } {
  const scaleT = 0.72 + 0.28 * Math.min(sb.c_mul, 1.75);
  const aLit = 0.019 * sb.c_mul + tb.da * scaleT;
  const bLit = 0.031 * sb.c_mul + tb.db * scaleT;
  const lShd = sb.L_lit - sb.dL_shd;
  const aShd = aLit + (0.015 + tb.d_sss) * (0.85 + 0.15 * sb.c_mul);
  const bShd = bLit * 0.96;
  const lHi = Math.min(0.992, sb.L_lit + sb.dL_hi);
  const hex = (tup: [number, number, number]) =>
    '#' + tup.map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase();
  return {
    lit: hex(oklabToSrgb(sb.L_lit, aLit, bLit)),
    shd: hex(oklabToSrgb(lShd, aShd, bShd)),
    hi: hex(oklabToSrgb(lHi, aLit * 0.76, bLit * 0.82 + 0.004 * Math.min(sb.c_mul, 1.5))),
  };
}

export function SimsBodyCreatorView({
  onBackToWorkbench,
  onApplyBodyProfile,
  embedded = false,
}: {
  onBackToWorkbench: () => void;
  onApplyBodyProfile?: (profile: { musclePct: number; fatPct: number; globalScalePct: number }) => void;
  embedded?: boolean;
}): ReactElement {
  const [stepIdx, setStepIdx] = useState(0);
  const [bodyMode] = useState<'discrete' | 'morph'>('discrete');
  const [morphTab, setMorphTab] = useState<'global' | 'muscle' | 'fat'>('global');
  const [globalScalePct, setGlobalScalePct] = useState(50);
  const [muscleStrengthPct, setMuscleStrengthPct] = useState(100);
  const [overlayGlobalInMuscle, setOverlayGlobalInMuscle] = useState(false);
  const [morphFatPct, setMorphFatPct] = useState(50);
  const [morphReady, setMorphReady] = useState(false);
  const [segments, setSegments] = useState<BoneSpineSegment[]>(() => DEFAULT_SPINE_SEGMENTS.map((s) => ({ ...s })));
  const [selSegId, setSelSegId] = useState<string>('thigh');
  const [dragJoint, setDragJoint] = useState<'a' | 'b'>('a');
  const [showHandles, setShowHandles] = useState(true);
  const [showBoundaryFrame, setShowBoundaryFrame] = useState(false);
  const boundaryEps = 0.0025;
  const boundaryExpand = 0.008;
  const [plineDrawMode, setPlineDrawMode] = useState(false);
  const [plines, setPlines] = useState<CadPline[]>(() => [
    { ...DEFAULT_BODY_PLINE, points: DEFAULT_BODY_PLINE.points.map(([x, y]) => [x, y]) },
  ]);
  const [selPlineId, setSelPlineId] = useState('pline_1');
  const [plineHover, setPlineHover] = useState<[number, number] | null>(null);
  const [dragPlineIdx, setDragPlineIdx] = useState<number | null>(null);
  const [copiedJson, setCopiedJson] = useState(false);
  const [fatIdx, setFatIdx] = useState(1);
  const [muscleCol, setMuscleCol] = useState(5);
  const [brightIdx, setBrightIdx] = useState(3);
  const [toneIdx, setToneIdx] = useState(1);
  const [heightCm, setHeightCm] = useState(178);
  const [legPct, setLegPct] = useState(0);
  const [backdrop, setBackdrop] = useState<StageBackdrop>('light');
  const [zoomPreset, setZoomPreset] = useState<ZoomPreset>('full');
  const [manualZoom, setManualZoom] = useState(false);
  const [readyKey, setReadyKey] = useState('');

  // All-in-One Prompts + Identity Card + Sticker Traits + Cost-Safe API Toggle
  const [charName, setCharName] = useState('凪 Nagi');
  const [ageNum, setAgeNum] = useState(24);
  const [selectedCostumeId, setSelectedCostumeId] = useState<string>(COSTUME_PRESETS[0].id);
  const [bookDrawerOpen, setBookDrawerOpen] = useState(false);
  const [blueprintOpen, setBlueprintOpen] = useState(false);
  const [atelierPart, setAtelierPart] = useState<'head' | 'upper' | 'lower' | 'shoes'>('upper');
  const [atelierDraft, setAtelierDraft] = useState({
    head: '銀髮狼尾、金色眼眸',
    upper: '都會駝色風衣、米白針織高領',
    lower: '深灰打摺西褲',
    shoes: '深棕切爾西靴、極簡銀錶',
  });
  const [psychIdx, setPsychIdx] = useState(0);
  const [psychAnswers, setPsychAnswers] = useState<Array<PsychOption | null>>([null, null, null]);
  const [lookDragX, setLookDragX] = useState(0);
  const lookDragStartRef = useRef<number | null>(null);
  const [, setPersonalityTags] = useState<string[]>(['溫柔體貼']);
  const [callApi, setCallApi] = useState(false);
  const [smoothZoom, setSmoothZoom] = useState<number | null>(null);
  const [padDragXY, setPadDragXY] = useState<[number, number] | null>(null);
  const [holoProgress, setHoloProgress] = useState(100);
  const [revealProgress, setRevealProgress] = useState(100);
  const [facePrompt, setFacePrompt] = useState('銀髮狼尾、金色眼眸');
  const [clothesPrompt, setClothesPrompt] = useState('白襯衫配深灰西褲');
  const [charList, setCharList] = useState<GeneratedCharItem[]>([]);
  const [activeCharUrl, setActiveCharUrl] = useState<string | null>(null);
  const [busyMsg, setBusyMsg] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [shareDrawerOpen, setShareDrawerOpen] = useState(false);
  const [shareCardUrl, setShareCardUrl] = useState<string | null>(null);
  const [copiedPresetCode, setCopiedPresetCode] = useState(false);
  const [redeemInput, setRedeemInput] = useState('');
  const [redeemBusy, setRedeemBusy] = useState(false);
  const [redeemStatus, setRedeemStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const prefetchedSigRef = useRef<string>('');
  const pointerRafRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (pointerRafRef.current !== null) {
        window.cancelAnimationFrame(pointerRafRef.current);
        pointerRafRef.current = null;
      }
    };
  }, []);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const idPhotoCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const offCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const decodeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const bodyRefSnapshotRef = useRef<string | undefined>(undefined);
  const cacheRef = useRef<Map<string, MatrixPreparedBody>>(new Map());
  const loadingSetRef = useRef<Set<string>>(new Set());
  const animUVRef = useRef<[number, number]>([4, 1]); // continuous float [0..6, 0..4] (default col=5, fat=1)
  const targetUVRef = useRef<[number, number]>([4, 1]);
  const morphRafRef = useRef<number | null>(null);
  const morphLastTimeRef = useRef<number>(0);
  const morphAssetsRef = useRef<LoadedMorphAssets | null>(null);

  const fatSpec = FAT_TIERS[fatIdx];
  const brightSpec = SKIN_BRIGHTNESS[brightIdx];
  const toneSpec = TONE_BIASES[toneIdx];
  const bodyId = `${fatSpec.group}_${String(muscleCol).padStart(2, '0')}`;
  const bodyAnimal = getBodyAnimal(muscleCol, fatIdx);
  const skinLut = useMemo(() => buildSkinLut(brightSpec, toneSpec), [brightSpec, toneSpec]);

  const swatches = useMemo(
    () => SKIN_BRIGHTNESS.map((sb) => computeSwatchPair(sb, toneSpec)),
    [toneSpec]
  );

  const getBodyKey = useCallback((col1to7: number, fat0to4: number) => {
    const col = clampBounded(col1to7, 1, 7);
    const fat = clampBounded(fat0to4, 0, 4);
    const fSpec = FAT_TIERS[fat];
    const key = `${fSpec.group}_${String(col).padStart(2, '0')}`;
    return { key, url: `/sims-bodies/${key}_${fSpec.suffix}.png`, col, fat };
  }, []);

  const loadBodyCell = useCallback(
    (col1to7: number, fat0to4: number) => {
      const { key, url } = getBodyKey(col1to7, fat0to4);
      if (cacheRef.current.has(key) || loadingSetRef.current.has(key)) return;
      loadingSetRef.current.add(key);
      const im = new Image();
      im.onload = () => {
        loadingSetRef.current.delete(key);
        if (cacheRef.current.has(key)) return;
        if (!decodeCanvasRef.current) {
          const c = document.createElement('canvas');
          c.width = CANVAS_W;
          c.height = CANVAS_H;
          decodeCanvasRef.current = c;
        }
        const dctx = decodeCanvasRef.current.getContext('2d', { willReadFrequently: true });
        if (!dctx) return;
        dctx.fillStyle = '#ffffff';
        dctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
        dctx.drawImage(im, 0, 0, CANVAS_W, CANVAS_H);
        const raw = new Uint8ClampedArray(dctx.getImageData(0, 0, CANVAS_W, CANVAS_H).data);
        cacheRef.current.set(key, prepareMatrixBody(raw));
        setReadyKey(key);
      };
      im.onerror = () => {
        loadingSetRef.current.delete(key);
      };
      im.src = url;
    },
    [getBodyKey]
  );

  const findNearestCached = useCallback(
    (targetCol: number, targetFat: number): MatrixPreparedBody | undefined => {
      const exactKey = getBodyKey(targetCol, targetFat).key;
      const exact = cacheRef.current.get(exactKey);
      if (exact) return exact;
      let bestDist = Infinity;
      let bestBody: MatrixPreparedBody | undefined;
      for (let f = 0; f < FAT_TIERS.length; f++) {
        for (let c = 1; c <= 7; c++) {
          const k = getBodyKey(c, f).key;
          const b = cacheRef.current.get(k);
          if (!b) continue;
          const dist = Math.abs(c - targetCol) + Math.abs(f - targetFat);
          if (dist < bestDist) {
            bestDist = dist;
            bestBody = b;
          }
        }
      }
      return bestBody;
    },
    [getBodyKey]
  );

  const renderAtUV = useCallback(
    (u: number, v: number) => {
      const cv = canvasRef.current;
      if (!cv) return;
      const ctx = cv.getContext('2d');
      if (!ctx) return;
      if (!offCanvasRef.current) {
        const c = document.createElement('canvas');
        c.width = CANVAS_W;
        c.height = CANVAS_H;
        offCanvasRef.current = c;
      }
      const cu = clampBounded(u, 0, 6);
      const cvPos = clampBounded(v, 0, 4);
      const c0 = Math.floor(cu);
      const c1 = Math.min(6, c0 + 1);
      const r0 = Math.floor(cvPos);
      const r1 = Math.min(4, r0 + 1);
      const tx = cu - c0;
      const ty = cvPos - r0;

      const rawCorners: Array<{ col: number; fat: number; w: number }> = [
        { col: c0 + 1, fat: r0, w: (1 - tx) * (1 - ty) },
        { col: c1 + 1, fat: r0, w: tx * (1 - ty) },
        { col: c0 + 1, fat: r1, w: (1 - tx) * ty },
        { col: c1 + 1, fat: r1, w: tx * ty },
      ];
      const corners: Array<{ body: MatrixPreparedBody; w: number }> = [];
      for (const rc of rawCorners) {
        if (rc.w <= 0.0005) continue;
        const { key } = getBodyKey(rc.col, rc.fat);
        let body = cacheRef.current.get(key);
        if (!body) {
          loadBodyCell(rc.col, rc.fat);
          body = findNearestCached(rc.col, rc.fat);
        }
        if (body) corners.push({ body, w: rc.w });
      }
      if (corners.length === 0) return;

      const idPhotoCtx = idPhotoCanvasRef.current?.getContext('2d') ?? null;
      renderMatrixMorphFrame({
        corners,
        skinLut,
        legPct,
        heightCm,
        ctx,
        offCanvas: offCanvasRef.current,
        idPhotoCtx,
      });
    },
    [findNearestCached, getBodyKey, heightCm, legPct, loadBodyCell, skinLut]
  );

  const renderAtUVRef = useRef(renderAtUV);
  renderAtUVRef.current = renderAtUV;

  const startMorphLoop = useCallback(() => {
    if (morphRafRef.current !== null) return;
    morphLastTimeRef.current = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - morphLastTimeRef.current) / 1000));
      morphLastTimeRef.current = now;
      const [au, av] = animUVRef.current;
      const [tu, tv] = targetUVRef.current;
      const du = tu - au;
      const dv = tv - av;
      const dist = Math.hypot(du, dv);
      if (dist < 0.002) {
        animUVRef.current = [tu, tv];
        renderAtUVRef.current(tu, tv);
        morphRafRef.current = null;
        return;
      }
      const maxStep = 15 * dt;
      const k = 1 - Math.exp(-dt * 20);
      let stepU = du * k;
      let stepV = dv * k;
      const stepLen = Math.hypot(stepU, stepV);
      if (stepLen > maxStep && stepLen > 0) {
        const s = maxStep / stepLen;
        stepU *= s;
        stepV *= s;
      }
      const nextU = au + stepU;
      const nextV = av + stepV;
      animUVRef.current = [nextU, nextV];
      renderAtUVRef.current(nextU, nextV);
      morphRafRef.current = requestAnimationFrame(tick);
    };
    morphRafRef.current = requestAnimationFrame(tick);
  }, []);

  useEffect(() => {
    return () => {
      if (morphRafRef.current !== null) {
        cancelAnimationFrame(morphRafRef.current);
        morphRafRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    fetch(`${PROXY_BASE}/api/sims/wardrobe`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.characters) setCharList(data.characters);
      })
      .catch(() => {});
  }, []);

  // Load currently selected cell immediately
  useEffect(() => {
    loadBodyCell(muscleCol, fatIdx);
  }, [muscleCol, fatIdx, loadBodyCell]);

  // Preload 7x5 matrix cells in background ordered by distance from active cell once Step >= 3
  useEffect(() => {
    if (stepIdx < 2) return;
    const queue: Array<{ col: number; fat: number; dist: number }> = [];
    for (let f = 0; f < FAT_TIERS.length; f++) {
      for (let c = 1; c <= 7; c++) {
        const { key } = getBodyKey(c, f);
        if (!cacheRef.current.has(key)) {
          queue.push({ col: c, fat: f, dist: Math.abs(c - muscleCol) + Math.abs(f - fatIdx) });
        }
      }
    }
    if (queue.length === 0) return;
    queue.sort((a, b) => a.dist - b.dist);
    let idx = 0;
    let timer = 0;
    let cancelled = false;
    const stepLoad = () => {
      if (cancelled || idx >= queue.length) return;
      const item = queue[idx++];
      loadBodyCell(item.col, item.fat);
      if (idx < queue.length) timer = window.setTimeout(stepLoad, 16);
    };
    timer = window.setTimeout(stepLoad, 16);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [stepIdx, muscleCol, fatIdx, getBodyKey, loadBodyCell]);

  // Keep targetUVRef synced when discrete grid state changes outside drag
  useEffect(() => {
    if (padDragXY) return;
    targetUVRef.current = [muscleCol - 1, fatIdx];
    startMorphLoop();
  }, [muscleCol, fatIdx, padDragXY, startMorphLoop]);

  useEffect(() => {
    if (bodyMode !== 'morph' || morphAssetsRef.current) return;
    let cancelled = false;
    initMorphAssets(MORPH_W, MORPH_H).then((assets) => {
      if (cancelled) return;
      morphAssetsRef.current = assets;
      setMorphReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, [bodyMode]);

  // Render live base dummy (geometry-aligned 7x5 matrix OR legacy 2K WebGL morph)
  useEffect(() => {
    if (bodyMode === 'morph') {
      if (!morphReady || !morphAssetsRef.current || !canvasRef.current) return;
      const applyGlobal = morphTab === 'muscle' ? overlayGlobalInMuscle : true;
      const warpParams = {
        global01: globalScalePct / 100,
        applyGlobal,
        muscleMul: muscleStrengthPct / 100,
        segments,
        plines,
        fat01: morphFatPct / 100,
      };
      const isDefaultSkinAndScale = brightIdx === 3 && toneIdx === 1 && heightCm === 178 && legPct === 0;
      if (isDefaultSkinAndScale) {
        const ctx = canvasRef.current.getContext('2d');
        if (ctx) {
          renderHierarchyWarpToCanvas(morphAssetsRef.current, warpParams, ctx);
          return;
        }
      }
      if (!offCanvasRef.current) {
        const c = document.createElement('canvas');
        c.width = CANVAS_W;
        c.height = CANVAS_H;
        offCanvasRef.current = c;
      }
      const mctx = offCanvasRef.current.getContext('2d', { willReadFrequently: true });
      const ctx = canvasRef.current.getContext('2d');
      if (!mctx || !ctx) return;
      mctx.fillStyle = '#ffffff';
      mctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
      renderHierarchyWarpToCanvas(morphAssetsRef.current, warpParams, mctx);
      const raw = new Uint8ClampedArray(mctx.getImageData(0, 0, CANVAS_W, CANVAS_H).data);
      const prep = prepareMatrixBody(raw);
      renderMatrixMorphFrame({
        corners: [{ body: prep, w: 1 }],
        skinLut,
        legPct,
        heightCm,
        ctx,
        offCanvas: offCanvasRef.current,
        idPhotoCtx: idPhotoCanvasRef.current?.getContext('2d') ?? null,
      });
      return;
    }

    const [au, av] = animUVRef.current;
    renderAtUV(au, av);
  }, [bodyMode, morphReady, morphTab, globalScalePct, overlayGlobalInMuscle, muscleStrengthPct, morphFatPct, segments, plines, readyKey, brightIdx, toneIdx, skinLut, heightCm, legPct, stepIdx, renderAtUV]);

  async function handleGenerateAllInOne(): Promise<void> {
    if (busyMsg || !callApi) return;
    setBusyMsg('正在為他完成整尊造型 (0s)...');
    setErrMsg(null);
    const t0 = Date.now();
    const timer = window.setInterval(() => {
      const sec = Math.floor((Date.now() - t0) / 1000);
      setBusyMsg(`正在為他完成整尊造型 (${sec}s)...`);
    }, 1000);
    const ac = new AbortController();
    const abortTimer = window.setTimeout(() => ac.abort(), 78000);
    try {
      // Export clean white-bg reference snapshot of current configured body + skin + height + leg proportion
      const refDataUrl = canvasRef.current ? canvasRef.current.toDataURL('image/png') : bodyRefSnapshotRef.current;
      const res = await fetch(`${PROXY_BASE}/api/sims/generate-character`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: ac.signal,
        body: JSON.stringify({
          facePrompt: facePrompt.trim(),
          clothesPrompt: clothesPrompt.trim(),
          bodyId,
          suffix: fatSpec.suffix,
          refDataUrl,
        }),
      });
      const data = await res.json();
      if (data?.ok && data.item) {
        setCharList((prev) => [data.item, ...prev]);
        setActiveCharUrl(data.item.url);
      } else {
        setActiveCharUrl((prev) => prev ?? charList[0]?.url ?? selectedCostume.url);
        setErrMsg(data?.error ?? '生成失敗（已顯示預設造型）');
      }
    } catch (e) {
      setActiveCharUrl((prev) => prev ?? charList[0]?.url ?? selectedCostume.url);
      const isAbort = e instanceof DOMException && e.name === 'AbortError';
      setErrMsg(isAbort ? '生成逾時（已顯示預設造型）' : '請先啟動本機 Proxy (5185)（已顯示預設造型）');
    } finally {
      window.clearInterval(timer);
      window.clearTimeout(abortTimer);
      setBusyMsg(null);
    }
  }

  const selectedCostume = COSTUME_PRESETS.find((c) => c.id === selectedCostumeId) ?? COSTUME_PRESETS[0];
  const personalityProfile = useMemo(() => computePersonalityProfile(psychAnswers), [psychAnswers]);
  const zoomIdx = ZOOM_ORDER.indexOf(zoomPreset);
  const baseCam = manualZoom ? ZOOM_PRESETS[zoomPreset] : STEP_CAMERA[stepIdx];
  const activeCam =
    smoothZoom !== null
      ? { scale: smoothZoom, originY: smoothZoom > 1.8 ? '18%' : smoothZoom > 1.25 ? '30%' : '50%', label: `${smoothZoom.toFixed(1)}x` }
      : baseCam;
  const stepZoom = (dir: -1 | 1) => {
    setManualZoom(true);
    setSmoothZoom((prev) => {
      const cur = prev ?? baseCam.scale;
      return clampBounded(Number((cur + dir * 0.35).toFixed(2)), 1, 2.6);
    });
  };
  const toggleZoom = () => {
    setManualZoom(true);
    setSmoothZoom(null);
    setZoomPreset((prev) => (prev === 'full' ? 'portrait' : 'full'));
  };

  const bodyPresetCode = `NAGI-BODY-${muscleCol}${fatIdx}-${brightIdx}${toneIdx}-${heightCm}`;

  const generateBodyShareCard = useCallback(() => {
    const card = document.createElement('canvas');
    card.width = 720;
    card.height = 960;
    const ctx = card.getContext('2d');
    if (!ctx) return;

    const grad = ctx.createLinearGradient(0, 0, 720, 960);
    grad.addColorStop(0, '#F5F9FA');
    grad.addColorStop(0.55, '#E9F2F5');
    grad.addColorStop(1, '#F9F3EA');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 720, 960);

    // Bright glass frame
    ctx.fillStyle = 'rgba(255,255,255,0.82)';
    ctx.beginPath();
    ctx.roundRect(36, 36, 648, 888, 36);
    ctx.fill();
    ctx.strokeStyle = 'rgba(69,104,114,0.22)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Header badge
    ctx.fillStyle = '#456872';
    ctx.font = 'bold 22px system-ui, sans-serif';
    ctx.fillText('NAGI · BODY LAB 塑形鏡', 68, 92);

    // Body snapshot from main canvas
    const srcCanvas = canvasRef.current;
    if (srcCanvas) {
      const drawW = 430;
      const drawH = Math.round((CANVAS_H / CANVAS_W) * drawW);
      const drawX = Math.round((720 - drawW) * 0.5);
      const drawY = 115;
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(drawX, drawY, drawW, Math.min(620, drawH), 24);
      ctx.clip();
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(drawX, drawY, drawW, 620);
      ctx.drawImage(srcCanvas, drawX, drawY, drawW, drawH);
      ctx.restore();
    }

    // Bottom spec panel
    ctx.fillStyle = '#1E2C34';
    ctx.font = 'bold 34px system-ui, sans-serif';
    ctx.fillText(charName || '凪 Nagi', 68, 792);

    ctx.fillStyle = '#456872';
    ctx.font = 'bold 22px system-ui, sans-serif';
    ctx.fillText(`${bodyAnimal.label} · ${fatSpec.label} · ${heightCm} cm · ${brightSpec.id}`, 68, 834);

    ctx.fillStyle = 'rgba(69,104,114,0.12)';
    ctx.beginPath();
    ctx.roundRect(68, 856, 584, 46, 14);
    ctx.fill();

    ctx.fillStyle = '#2B3A42';
    ctx.font = 'bold 20px ui-monospace, monospace';
    ctx.fillText(bodyPresetCode, 88, 886);

    setShareCardUrl(card.toDataURL('image/png'));
  }, [bodyAnimal.label, bodyPresetCode, brightSpec.id, charName, fatSpec.label, heightCm]);

  const handleOpenShareDrawer = () => {
    generateBodyShareCard();
    setCopiedPresetCode(false);
    setShareDrawerOpen(true);
  };

  const handleCopyPresetCode = async () => {
    try {
      await navigator.clipboard.writeText(bodyPresetCode);
      setCopiedPresetCode(true);
      window.setTimeout(() => setCopiedPresetCode(false), 1800);
    } catch {
      setCopiedPresetCode(false);
    }
  };

  const handleRedeemCode = async () => {
    const clean = redeemInput.trim().toUpperCase();
    if (!clean || redeemBusy) return;
    setRedeemBusy(true);
    setRedeemStatus(null);
    const endpoint = import.meta.env.DEV ? '/__atlas_lab/redeem-check' : '/api/ai-gate';
    const bodyPayload = import.meta.env.DEV
      ? { code: clean }
      : { action: 'redeem', code: clean };
    try {
      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bodyPayload),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        message?: string;
        error?: string;
        remaining?: number;
      };
      if (resp.ok && data.ok) {
        setRedeemStatus({
          ok: true,
          text: data.message ?? `兌換成功（剩餘 ${data.remaining ?? 0} 次）`,
        });
      } else {
        setRedeemStatus({
          ok: false,
          text: data.message ?? data.error ?? '兌換失敗',
        });
      }
    } catch {
      setRedeemStatus({ ok: false, text: '連線失敗' });
    } finally {
      setRedeemBusy(false);
    }
  };

  const stageBgClass =
    backdrop === 'dark'
      ? 'bg-gradient-to-b from-[#DCE6F0] to-[#C8D6E5]'
      : backdrop === 'mist'
      ? 'bg-gradient-to-b from-[#FAF8F5] to-[#EAEFF5]'
      : 'bg-white';

  const copyCodeBtnLabel = copiedPresetCode ? '已複製' : '複製代碼';
  const redeemBtnLabel = redeemBusy ? '驗證中' : '兌換';

  const { basePoly, expandPoly } = useMemo(() => {
    if (!morphReady || !morphAssetsRef.current) return { basePoly: [], expandPoly: [] };
    return buildExpandFramePolylines(morphAssetsRef.current.rawContour, boundaryEps, 2, boundaryExpand);
  }, [morphReady, boundaryEps, boundaryExpand]);

  const selSeg = segments.find((s) => s.id === selSegId) ?? segments[0];
  const updateSelSeg = (patch: Partial<BoneSpineSegment>) => {
    setSegments((prev) => prev.map((s) => (s.id === selSeg.id ? { ...s, ...patch } : s)));
  };
  const addCustomSegment = () => {
    const sid = `seg_${segments.length + 1}`;
    const next: BoneSpineSegment = {
      id: sid,
      label: `骨骼 ${segments.length + 1}`,
      ax: 0.40,
      ay: 0.35,
      bx: 0.36,
      by: 0.48,
      span: 0.036,
      falloff: 0.025,
      expand: 0,
      mirror: true,
    };
    setSegments((prev) => [...prev, next]);
    setSelSegId(sid);
  };
  const selPline = plines.find((p) => p.id === selPlineId) ?? plines[0];
  const updateSelPline = (patch: Partial<CadPline>) => {
    setPlines((prev) => prev.map((p) => (p.id === selPline.id ? { ...p, ...patch } : p)));
  };
  const addNewPline = () => {
    const pid = `pline_${plines.length + 1}`;
    setPlines((prev) => [
      ...prev,
      { id: pid, label: `PLINE ${plines.length + 1}`, points: [], closed: false, mirror: true },
    ]);
    setSelPlineId(pid);
    setPlineDrawMode(true);
  };
  const copyHandlesJson = () => {
    navigator.clipboard?.writeText(JSON.stringify({ globalScalePct, segments, plines }, null, 2));
    setCopiedJson(true);
    setTimeout(() => setCopiedJson(false), 1500);
  };

  // Prefetch (偷跑) All-in-One generation in Step 6; run hologram scan in Step 4; run 4.5s silhouette reveal in Step 7
  useEffect(() => {
    setManualZoom(false);
    setSmoothZoom(null);
    if (stepIdx === 3) {
      setHoloProgress(0);
      const t0 = performance.now();
      let raf = 0;
      const tick = (now: number) => {
        const pct = Math.min(100, ((now - t0) / 950) * 100);
        setHoloProgress(pct);
        if (pct < 100) raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
      return () => cancelAnimationFrame(raf);
    }
    if (stepIdx === 6) {
      if (!callApi && !activeCharUrl) {
        setActiveCharUrl(charList[0]?.url ?? selectedCostume.url);
      }
      setRevealProgress(0);
      const t0 = performance.now();
      let raf = 0;
      const tick = (now: number) => {
        const pct = Math.min(100, ((now - t0) / 4500) * 100);
        setRevealProgress(pct);
        if (pct < 100) raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
      return () => cancelAnimationFrame(raf);
    }
    if (stepIdx !== 5 || !callApi) return undefined;
    const sig = `${bodyId}_${fatSpec.suffix}_${brightSpec.id}_${toneSpec.id}_${heightCm}_${legPct}_${facePrompt}_${clothesPrompt}`;
    if (prefetchedSigRef.current === sig || busyMsg) return undefined;
    prefetchedSigRef.current = sig;
    void handleGenerateAllInOne();
    return undefined;
  }, [stepIdx, callApi]);

  const shell = (
      <div
        className={
          embedded
            ? `w-full h-full relative flex flex-col overflow-hidden ${stageBgClass}`
            : `w-full max-w-[392px] h-[100dvh] sm:h-[min(780px,94dvh)] sm:rounded-[36px] sm:border sm:border-white/90 sm:shadow-[0_24px_70px_rgba(43,58,66,0.16)] overflow-hidden relative flex flex-col ${stageBgClass}`
        }
        style={{ color: 'var(--nagi-ink)' }}
      >
        <style>{`
          @keyframes nagiDossierIn { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: translateY(0); } }
          @keyframes nagiFloatA { 0%,100% { transform: translate(0px, 0px) scale(1); } 50% { transform: translate(18px, -16px) scale(1.08); } }
          @keyframes nagiFloatB { 0%,100% { transform: translate(0px, 0px) scale(1); } 50% { transform: translate(-16px, 14px) scale(0.94); } }
          @keyframes nagiCamDrift { 0%,100% { transform: translateY(0px) scale(1); } 50% { transform: translateY(-6px) scale(1.04); } }
          @keyframes nagiPageFlip { from { opacity: 0; transform: perspective(900px) rotateY(-8deg) translateX(18px); } to { opacity: 1; transform: perspective(900px) rotateY(0deg) translateX(0); } }
          @keyframes nagiBgEnter { from { opacity: 0; transform: scale(1.1); } to { opacity: 0.45; transform: scale(1.03); } }
          @keyframes nagiTitleSlide { from { opacity: 0; transform: translateY(14px); } to { opacity: 1; transform: translateY(0); } }
          @keyframes nagiStickerStamp { 0% { opacity: 0; transform: scale(1.35) rotate(-14deg); } 70% { opacity: 1; transform: scale(0.95) rotate(-6deg); } 100% { opacity: 1; transform: scale(1) rotate(-6deg); } }
          @keyframes nagiBreathe { 0%,100% { transform: translateY(0px) scaleY(1); } 50% { transform: translateY(-1.5px) scaleY(1.008); } }
          @keyframes nagiScanLine { 0% { top: 14%; opacity: 0; } 15%,85% { opacity: 0.45; } 100% { top: 88%; opacity: 0; } }
          @keyframes nagiCalibIntro { 0% { top: 6%; opacity: 0; } 15%,80% { opacity: 0.9; } 100% { top: 92%; opacity: 0; } }
          @keyframes nagiSoftEnter { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: translateY(0); } }
        `}</style>

        {/* Tiny Top Progress Bar */}
        <div className="absolute top-0 left-0 right-0 z-40 h-[3px] bg-black/5 pointer-events-none">
          <div
            className="h-full bg-[var(--nagi-accent)] transition-all duration-500 ease-out"
            style={{ width: `${((stepIdx + 1) / SURVEY_STEPS.length) * 100}%` }}
          />
        </div>

        {/* TOP: Visual-Dominant Full-Height Character Stage (>= 72%) */}
        <div
          className="relative flex-1 min-h-0 flex flex-col items-center justify-center px-2 pt-11 pb-1 overflow-hidden"
          onWheel={(e) => {
            if (stepIdx <= 1) return;
            const dy = e.deltaY;
            if (pointerRafRef.current !== null) {
              window.cancelAnimationFrame(pointerRafRef.current);
            }
            pointerRafRef.current = window.requestAnimationFrame(() => {
              pointerRafRef.current = null;
              setManualZoom(true);
              setSmoothZoom((prev) => {
                const cur = prev ?? baseCam.scale;
                return clampBounded(Number((cur - Math.sign(dy) * 0.16).toFixed(2)), 1, 2.6);
              });
            });
          }}
        >
          {/* Moving Ambient Background Orbs (never dead/static) */}
          <div className="absolute inset-0 pointer-events-none overflow-hidden">
            <div
              className="absolute -top-10 -left-10 w-56 h-56 rounded-full blur-3xl opacity-35"
              style={{
                background: backdrop === 'dark' ? 'radial-gradient(circle, rgba(94,200,192,0.28), transparent 70%)' : 'radial-gradient(circle, rgba(94,200,192,0.34), transparent 70%)',
                animation: 'nagiFloatA 9s ease-in-out infinite',
              }}
            />
            <div
              className="absolute bottom-6 -right-10 w-64 h-64 rounded-full blur-3xl opacity-30"
              style={{
                background: backdrop === 'dark' ? 'radial-gradient(circle, rgba(246,196,146,0.20), transparent 70%)' : 'radial-gradient(circle, rgba(246,196,146,0.38), transparent 70%)',
                animation: 'nagiFloatB 11s ease-in-out infinite',
              }}
            />
          </div>

          {/* Step 4 (比例): Smooth Calibration Entrance + FIXED Height Ruler Wall */}
          {stepIdx === 3 && (() => {
            const feetY = 89.17;
            const span178 = feetY - 11.96;
            const yFixed = (cm: number) => feetY - (cm / 178) * span178;
            return (
              <div
                key="calib-wall"
                className="absolute inset-x-3 top-11 bottom-1 pointer-events-none z-0"
                style={{ animation: 'nagiSoftEnter 480ms ease-out' }}
              >
                {/* Intro Calibration Sweep Beam */}
                <div
                  className="absolute inset-x-0 h-[3px] bg-gradient-to-r from-transparent via-[var(--nagi-accent)] to-transparent shadow-[0_0_16px_rgba(94,200,192,0.8)] z-20"
                  style={{ animation: 'nagiCalibIntro 900ms cubic-bezier(0.22,1,0.36,1) forwards' }}
                />
                {[180, 160, 140, 120, 100, 80, 60, 40, 20, 0].map((cm) => (
                  <div
                    key={cm}
                    className="absolute inset-x-0 flex items-center"
                    style={{ top: `${yFixed(cm)}%` }}
                  >
                    <span className={`text-[9px] font-mono font-bold w-8 ${backdrop === 'dark' ? 'text-white/40' : 'text-black/30'}`}>
                      {`${cm}`}
                    </span>
                    <div className={`flex-1 border-t ${backdrop === 'dark' ? 'border-white/12' : 'border-black/8'}`} />
                    <span className={`text-[9px] font-mono font-bold w-8 text-right ${backdrop === 'dark' ? 'text-white/40' : 'text-black/30'}`}>
                      {`${cm}`}
                    </span>
                  </div>
                ))}
                {/* Live Height Indicator Line tracking scaled crown against FIXED ruler */}
                <div
                  className="absolute inset-x-7 border-t-2 border-dashed border-[var(--nagi-accent)] transition-all duration-150 flex justify-end"
                  style={{ top: `${yFixed(heightCm)}%` }}
                >
                  <span className="text-[9px] font-mono font-extrabold px-1.5 py-0.5 rounded bg-[var(--nagi-accent)] text-white -translate-y-1/2 shadow-xs">
                    {`${heightCm}cm`}
                  </span>
                </div>
              </div>
            );
          })()}

          {/* Steps 4 & 5 (比例/身形): Calibration Viewfinder Brackets */}
          {(stepIdx === 3 || stepIdx === 4) && (
            <div className="absolute inset-4 top-12 pointer-events-none z-10">
              <div className="absolute top-0 left-0 w-4 h-4 border-t-2 border-l-2 border-[var(--nagi-accent)]/60 rounded-tl-md" />
              <div className="absolute top-0 right-0 w-4 h-4 border-t-2 border-r-2 border-[var(--nagi-accent)]/60 rounded-tr-md" />
              <div className="absolute bottom-0 left-0 w-4 h-4 border-b-2 border-l-2 border-[var(--nagi-accent)]/60 rounded-bl-md" />
              <div className="absolute bottom-0 right-0 w-4 h-4 border-b-2 border-r-2 border-[var(--nagi-accent)]/60 rounded-br-md" />
              <span className="absolute bottom-1 right-2 text-[9px] font-mono font-bold tracking-[0.16em] px-2 py-0.5 rounded-full bg-[var(--nagi-accent)]/15 text-[var(--nagi-ink)]">
                CALIBRATION · 校準中
              </span>
            </div>
          )}

          <div className="absolute top-3 left-3 z-20 flex items-center gap-1.5">
            {!embedded && (
              <GlassCapsule onClick={onBackToWorkbench} className="w-9 h-9 justify-center">
                <ChevronLeftIcon className="w-4 h-4" />
              </GlassCapsule>
            )}
            <GlassCapsule className="h-9 px-1.5 gap-0.5">
              <button
                type="button"
                disabled={zoomIdx === 0}
                onClick={() => stepZoom(-1)}
                className="w-7 h-7 rounded-full flex items-center justify-center text-sm font-bold hover:bg-black/5 disabled:opacity-30 cursor-pointer"
                aria-label="Zoom Out"
              >
                −
              </button>
              <button
                type="button"
                onClick={toggleZoom}
                className="px-2 h-7 rounded-full text-[11px] font-bold hover:bg-black/5 cursor-pointer"
              >
                {activeCam.label}
              </button>
              <button
                type="button"
                disabled={zoomIdx === ZOOM_ORDER.length - 1}
                onClick={() => stepZoom(1)}
                className="w-7 h-7 rounded-full flex items-center justify-center text-sm font-bold hover:bg-black/5 disabled:opacity-30 cursor-pointer"
                aria-label="Zoom In"
              >
                +
              </button>
            </GlassCapsule>
          </div>

          <div className="absolute top-3.5 right-3 z-20 flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleOpenShareDrawer}
              className="h-6 px-2 rounded-full text-[10px] font-bold border bg-white/85 border-black/10 hover:bg-white transition cursor-pointer"
            >
              分享
            </button>
            <button
              type="button"
              onClick={() => setCallApi((v) => !v)}
              className={`h-6 px-2 rounded-full text-[10px] font-bold border transition cursor-pointer ${
                callApi
                  ? 'bg-emerald-500/20 border-emerald-600/50 text-emerald-900'
                  : 'bg-white/80 border-black/10 opacity-75'
              }`}
              title="切換是否呼叫付費 Seedream API"
            >
              {callApi ? 'API: 開' : 'API: 關'}
            </button>
            {([
              ['light', '#FFFFFF'],
              ['mist', 'linear-gradient(135deg,#FAF8F5,#E2E8F0)'],
              ['dark', 'linear-gradient(135deg,#DCE6F0,#C8D6E5)'],
            ] as const).map(([key, bg]) => (
              <button
                key={key}
                type="button"
                onClick={() => setBackdrop(key)}
                className={`w-6 h-6 rounded-full border transition-transform cursor-pointer ${
                  backdrop === key ? 'scale-110 ring-2 ring-[var(--nagi-accent)] border-white' : 'border-black/15 opacity-75'
                }`}
                style={{ background: bg }}
                aria-label={key}
              />
            ))}
          </div>

          {/* Steps 1 & 2 (建檔/膚色): Interactive Passport ID Card (removed on Steps 3+) */}
          {stepIdx <= 1 && (
          <div
            className="relative z-20 w-full max-w-[332px] transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
          >
            <div className="rounded-[26px] border border-white/95 bg-white/80 backdrop-blur-2xl shadow-[0_18px_48px_rgba(43,58,66,0.12)] p-4 flex flex-col gap-3">
              <div className="flex items-center justify-between border-b border-black/6 pb-2">
                <div className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-[var(--nagi-accent)] animate-pulse" />
                  <span className="text-[10px] font-extrabold tracking-[0.2em] uppercase opacity-70">
                    NAGI PASSPORT · 001
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-3.5">
                {/* Real Dummy Head & Bust Canvas Cropped Live */}
                <div className="w-[112px] h-[142px] rounded-2xl border border-white bg-gradient-to-b from-slate-100/80 to-slate-200/60 shadow-inner flex items-center justify-center shrink-0 overflow-hidden">
                  <canvas ref={idPhotoCanvasRef} width={224} height={284} className="w-full h-full object-cover" />
                </div>

                <div className="flex-1 min-w-0 flex flex-col gap-2.5">
                  <div>
                    <div className="text-[9px] font-bold uppercase tracking-wider opacity-45 mb-0.5">NAME</div>
                    <input
                      type="text"
                      value={charName}
                      onChange={(e) => setCharName(e.target.value)}
                      placeholder="點擊輸入名字..."
                      className="w-full text-lg font-extrabold bg-black/[0.04] hover:bg-black/[0.06] focus:bg-white rounded-lg px-2 py-0.5 outline-none border border-transparent focus:border-[var(--nagi-accent)] transition"
                    />
                  </div>
                  <div>
                    <div className="text-[9px] font-bold uppercase tracking-wider opacity-45 mb-1">AGE</div>
                    <div className="inline-flex items-center gap-1.5 bg-black/[0.04] rounded-xl p-1">
                      <button
                        type="button"
                        onClick={() => setAgeNum((a) => Math.max(18, a - 1))}
                        className="w-7 h-7 rounded-lg bg-white/90 shadow-xs text-sm font-extrabold flex items-center justify-center active:scale-90 transition cursor-pointer"
                        aria-label="Decrease Age"
                      >
                        −
                      </button>
                      <span className="w-8 text-center text-base font-extrabold font-mono">{ageNum}</span>
                      <button
                        type="button"
                        onClick={() => setAgeNum((a) => Math.min(45, a + 1))}
                        className="w-7 h-7 rounded-lg bg-white/90 shadow-xs text-sm font-extrabold flex items-center justify-center active:scale-90 transition cursor-pointer"
                        aria-label="Increase Age"
                      >
                        +
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-black/6 text-[9px] font-mono opacity-45">
                <span>|||| ||| || |||| ||| ||</span>
                <span>ATELIER VERIFIED</span>
              </div>
            </div>
          </div>
          )}

          {stepIdx === 2 ? (() => {
            const activeBookIdx = Math.max(
              0,
              LOOKBOOK_BOOKS.findIndex((b) => (b.costumeIds as readonly string[]).includes(selectedCostumeId))
            );
            const activeBook = LOOKBOOK_BOOKS[activeBookIdx];
            const pageIdx = Math.max(0, (activeBook.costumeIds as readonly string[]).indexOf(selectedCostumeId));
            const bgList = [
              '/_temp_placeholders/vn_bg/cycles_aroma_boutique.png',
              '/_temp_placeholders/vn_bg/cycles_ginza_lounge.png',
              '/_temp_placeholders/vn_bg/cycles_roastery_cafe.png',
              '/_temp_placeholders/vn_bg/cycles_ginza_boss_loft.png',
            ];
            const flipPage = (dir: -1 | 1) => {
              const len = activeBook.costumeIds.length;
              const nextPage = (pageIdx + dir + len) % len;
              const nextId = activeBook.costumeIds[nextPage];
              const next = COSTUME_PRESETS.find((c) => c.id === nextId) ?? COSTUME_PRESETS[0];
              setSelectedCostumeId(next.id);
              setClothesPrompt(next.label);
            };
            const switchBook = (bIdx: number) => {
              const targetBook = LOOKBOOK_BOOKS[bIdx];
              const firstId = targetBook.costumeIds[0];
              const next = COSTUME_PRESETS.find((c) => c.id === firstId) ?? COSTUME_PRESETS[0];
              setSelectedCostumeId(next.id);
              setClothesPrompt(next.label);
              setBookDrawerOpen(false);
            };
            const leadSticker = activeBook.stickers[pageIdx % activeBook.stickers.length];
            const secondarySticker = activeBook.stickers[(pageIdx + 1) % activeBook.stickers.length];
            return (
            <div
              className="relative z-10 h-full w-full flex flex-col items-center justify-center overflow-hidden select-none touch-pan-y"
              onPointerDown={(e) => {
                lookDragStartRef.current = e.clientX;
                setLookDragX(0);
              }}
              onPointerMove={(e) => {
                if (lookDragStartRef.current === null || e.buttons !== 1) return;
                const nextX = clampBounded(e.clientX - lookDragStartRef.current, -140, 140);
                if (pointerRafRef.current !== null) {
                  window.cancelAnimationFrame(pointerRafRef.current);
                }
                pointerRafRef.current = window.requestAnimationFrame(() => {
                  pointerRafRef.current = null;
                  setLookDragX(nextX);
                });
              }}
              onPointerUp={(e) => {
                if (lookDragStartRef.current === null) return;
                const dx = e.clientX - lookDragStartRef.current;
                lookDragStartRef.current = null;
                setLookDragX(0);
                if (Math.abs(dx) > 42) flipPage(dx < 0 ? 1 : -1);
              }}
              onPointerCancel={() => {
                lookDragStartRef.current = null;
                setLookDragX(0);
              }}
            >
              {/* Subtle Depth-of-Field VN Scene Background with smooth entrance */}
              <img
                key={`bg_${selectedCostume.id}`}
                src={bgList[(activeBookIdx + pageIdx) % bgList.length]}
                alt=""
                aria-hidden="true"
                className="absolute inset-0 w-full h-full object-cover blur-[2px] pointer-events-none"
                style={{ animation: 'nagiBgEnter 500ms ease-out forwards' }}
              />
              <div className="absolute inset-0 bg-gradient-to-b from-white/55 via-white/10 to-white/75 pointer-events-none" />

              {/* Level 1: Top-Left Expandable 4-Bookmark Magazine Book Selector */}
              <div className="absolute top-3 left-3 z-30 flex flex-col items-start gap-1.5" onPointerDown={(e) => e.stopPropagation()}>
                <button
                  type="button"
                  onClick={() => setBookDrawerOpen((v) => !v)}
                  className="h-8 pl-2.5 pr-3 rounded-full bg-white/88 backdrop-blur-xl border border-white shadow-sm flex items-center gap-1.5 cursor-pointer hover:bg-white transition"
                >
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: activeBook.accent }}
                  />
                  <span className="text-[10px] font-black tracking-[0.16em] uppercase opacity-60">{activeBook.vol}</span>
                  <span className="text-[11px] font-extrabold tracking-tight">{activeBook.title}</span>
                  <span className="text-[10px] opacity-55 ml-0.5">{bookDrawerOpen ? '▴' : '▾'}</span>
                </button>

                {bookDrawerOpen && (
                  <div
                    className="flex flex-col gap-1.5 p-1.5 rounded-2xl bg-white/92 backdrop-blur-2xl border border-white shadow-lg w-[206px]"
                    style={{ animation: 'nagiDossierIn 180ms ease-out' }}
                  >
                    {LOOKBOOK_BOOKS.map((book, bIdx) => {
                      const isCur = bIdx === activeBookIdx;
                      const thumb = COSTUME_PRESETS.find((c) => c.id === book.costumeIds[0]);
                      return (
                        <button
                          key={book.id}
                          type="button"
                          onClick={() => switchBook(bIdx)}
                          className={`flex items-center gap-2 p-1.5 rounded-xl border text-left cursor-pointer transition ${
                            isCur
                              ? 'bg-[var(--nagi-accent-soft)] border-[var(--nagi-accent)]'
                              : 'bg-white/70 border-black/5 hover:bg-white'
                          }`}
                        >
                          {thumb && (
                            <img src={thumb.url} alt={book.title} className="w-8 h-10 object-contain shrink-0 rounded-lg bg-black/[0.03]" />
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1">
                              <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: book.accent }} />
                              <span className="text-[9px] font-black tracking-widest uppercase opacity-60">{book.vol}</span>
                            </div>
                            <div className="text-xs font-extrabold truncate">{book.title}</div>
                            <div className="text-[9px] font-bold tracking-wider uppercase opacity-45 truncate">{book.en}</div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Top-Right Atelier Custom Request Trigger */}
              <button
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => setBlueprintOpen(true)}
                className="absolute top-3 right-3 z-30 h-8 px-3 rounded-full text-[11px] font-extrabold bg-white/88 backdrop-blur-xl border border-white shadow-sm hover:bg-white cursor-pointer transition"
              >
                + 訂製
              </button>

              {/* Bolder High-Fashion Magazine Typography Layouts with Staggered Entrance */}
              {pageIdx % 3 === 0 && (
                <div
                  key={`typo_${selectedCostume.id}`}
                  className="absolute inset-x-4 top-14 pointer-events-none select-none z-0 flex flex-col items-start"
                  style={{ animation: 'nagiTitleSlide 340ms cubic-bezier(0.22,1,0.36,1)' }}
                >
                  <div className="flex items-baseline gap-2">
                    <span className="text-[88px] font-black leading-[0.78] tracking-tighter text-black/[0.11]">
                      {String(pageIdx + 1).padStart(2, '0')}
                    </span>
                    <span
                      className="px-2 py-0.5 rounded text-[9px] font-black tracking-[0.26em] uppercase text-white"
                      style={{ backgroundColor: activeBook.accent }}
                    >
                      {activeBook.vol}
                    </span>
                  </div>
                  <span className="text-[28px] font-black tracking-tight uppercase text-black/[0.14] leading-none mt-1">
                    {activeBook.en}
                  </span>
                </div>
              )}
              {pageIdx % 3 === 1 && (
                <div
                  key={`typo_${selectedCostume.id}`}
                  className="absolute inset-x-3 top-14 pointer-events-none select-none z-0 flex flex-col items-center text-center"
                  style={{ animation: 'nagiTitleSlide 340ms cubic-bezier(0.22,1,0.36,1)' }}
                >
                  <span
                    className="px-3 py-0.5 rounded-full text-[9px] font-black tracking-[0.34em] uppercase text-white mb-1"
                    style={{ backgroundColor: activeBook.accent }}
                  >
                    {`NAGI EDITORIAL · ${String(pageIdx + 1).padStart(2, '0')}`}
                  </span>
                  <span className="text-[52px] font-black leading-[0.86] tracking-tighter uppercase text-black/[0.12]">
                    {activeBook.en.split(' ')[0]}
                  </span>
                  <span className="text-[11px] font-extrabold tracking-[0.42em] uppercase text-black/40 mt-1">
                    {activeBook.title}
                  </span>
                </div>
              )}
              {pageIdx % 3 === 2 && (
                <div
                  key={`typo_${selectedCostume.id}`}
                  className="absolute inset-x-4 top-14 pointer-events-none select-none z-0 flex flex-col items-end text-right"
                  style={{ animation: 'nagiTitleSlide 340ms cubic-bezier(0.22,1,0.36,1)' }}
                >
                  <span className="text-[84px] font-black leading-[0.78] tracking-tighter text-black/[0.11] italic">
                    {String(pageIdx + 1).padStart(2, '0')}
                  </span>
                  <div className="flex items-center gap-1.5 mt-1">
                    <span className="text-[11px] font-black tracking-[0.3em] uppercase text-black/50">{activeBook.en}</span>
                    <span className="w-6 h-1 rounded-full" style={{ backgroundColor: activeBook.accent }} />
                  </div>
                </div>
              )}

              {/* Inventory Sticker Collages (Die-Cut Lifestyle Props) */}
              <img
                key={`stk1_${selectedCostume.id}`}
                src={leadSticker}
                alt=""
                aria-hidden="true"
                className="absolute right-3 top-24 w-16 h-16 object-contain pointer-events-none z-20 drop-shadow-[0_8px_14px_rgba(0,0,0,0.16)]"
                style={{ animation: 'nagiStickerStamp 380ms cubic-bezier(0.22,1,0.36,1) 110ms both' }}
              />
              <img
                key={`stk2_${selectedCostume.id}`}
                src={secondarySticker}
                alt=""
                aria-hidden="true"
                className="absolute left-3 bottom-16 w-12 h-12 object-contain pointer-events-none z-20 opacity-90 drop-shadow-[0_6px_12px_rgba(0,0,0,0.14)]"
                style={{ animation: 'nagiStickerStamp 380ms cubic-bezier(0.22,1,0.36,1) 180ms both' }}
              />

              {/* Physical Drag-to-Swipe Transparent Costume Spread */}
              <div
                key={selectedCostume.id}
                className="relative h-full w-full flex items-center justify-center z-10"
                style={{
                  transform: `translateX(${lookDragX}px) rotate(${(lookDragX * 0.025).toFixed(2)}deg)`,
                  transition: lookDragStartRef.current !== null ? 'none' : 'transform 300ms cubic-bezier(0.22,1,0.36,1)',
                  animation: lookDragX === 0 ? 'nagiPageFlip 320ms ease-out' : undefined,
                }}
              >
                <img
                  src={selectedCostume.url}
                  alt={selectedCostume.label}
                  onClick={toggleZoom}
                  className="h-[90%] w-auto max-w-full object-contain select-none cursor-grab active:cursor-grabbing drop-shadow-[0_18px_28px_rgba(43,58,66,0.2)]"
                  style={{
                    transform: `scale(${activeCam.scale})`,
                    transformOrigin: `50% ${activeCam.originY}`,
                    animation: 'nagiCamDrift 9s ease-in-out infinite',
                  }}
                />
              </div>

              {/* Bold Editorial Corner Caption + Swatch Pills */}
              <div className="absolute bottom-3 left-3.5 right-3.5 flex items-end justify-between pointer-events-none z-20">
                <div className="bg-white/75 backdrop-blur-md px-2.5 py-1.5 rounded-xl border border-white shadow-xs">
                  <div className="text-[9px] font-black tracking-[0.22em] uppercase opacity-55">
                    {`${activeBook.vol} · LOOK ${String(pageIdx + 1).padStart(2, '0')}`}
                  </div>
                  <div className="text-base font-extrabold tracking-tight leading-tight">{selectedCostume.label}</div>
                </div>
                <div className="flex items-center gap-1 bg-white/85 backdrop-blur-md px-2 py-1 rounded-full border border-white shadow-xs">
                  {selectedCostume.colors.map((hex) => (
                    <span key={hex} className="w-3 h-3 rounded-full border border-black/15" style={{ backgroundColor: hex }} />
                  ))}
                </div>
              </div>
            </div>
            );
          })() : stepIdx === 6 ? (
            /* Step 7 (亮相): Independent Custom Lookbook Cover + 4.5s Silhouette Scan Reveal */
            <div
              className="relative z-20 w-full h-full flex flex-col items-center justify-center p-3 overflow-hidden"
              style={{ animation: 'nagiDossierIn 260ms ease-out' }}
            >
              {/* Subtle Atmospheric Backdrop */}
              <img
                src="/_temp_placeholders/vn_bg/cycles_aroma_boutique.png"
                alt=""
                aria-hidden="true"
                className="absolute inset-0 w-full h-full object-cover blur-[2px] opacity-30 pointer-events-none"
              />
              <div className="absolute inset-0 bg-gradient-to-b from-white/70 via-white/25 to-white/80 pointer-events-none" />

              {revealProgress < 100 ? (
                /* 4.5s Silhouette Scan Overlay */
                <div className="relative z-10 w-full h-full flex flex-col items-center justify-center">
                  <div className="relative h-[78%] aspect-[768/1376] flex items-center justify-center">
                    {/* Dark Frosted Silhouette */}
                    <img
                      src={activeCharUrl ?? selectedCostume.url}
                      alt=""
                      aria-hidden="true"
                      className="h-full w-full object-contain brightness-0 opacity-20 drop-shadow-[0_0_16px_rgba(14,165,233,0.35)] select-none pointer-events-none"
                    />
                    {/* Progressive Revealed Character */}
                    <img
                      src={activeCharUrl ?? selectedCostume.url}
                      alt={charName}
                      onError={() => {
                        if (activeCharUrl !== selectedCostume.url) setActiveCharUrl(selectedCostume.url);
                      }}
                      className="absolute inset-0 h-full w-full object-contain select-none pointer-events-none"
                      style={{ clipPath: `inset(0 0 ${Math.max(0, 100 - revealProgress)}% 0)` }}
                    />
                    {/* Laser Scan Beam */}
                    <div
                      className="absolute inset-x-2 h-[2px] bg-gradient-to-r from-transparent via-cyan-400 to-transparent shadow-[0_0_14px_rgba(34,211,238,0.9)] pointer-events-none"
                      style={{ top: `${revealProgress}%` }}
                    />
                  </div>
                  <div className="mt-2 px-3.5 py-1.5 rounded-full bg-white/88 backdrop-blur-xl border border-white shadow-sm flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-[var(--nagi-accent)] animate-ping" />
                    <span className="text-[11px] font-extrabold tracking-wide">
                      {revealProgress < 35
                        ? `校準 ${heightCm}cm · ${fatSpec.label} 比例`
                        : revealProgress < 72
                        ? `套用「${selectedCostume.label}」畫報剪裁`
                        : `注入 ${personalityProfile.mbti} · ${personalityProfile.alignTitle}`}
                    </span>
                    <span className="text-[10px] font-mono font-bold opacity-55">{`${Math.round(revealProgress)}%`}</span>
                  </div>
                </div>
              ) : (
                /* Finished Custom Lookbook Magazine Cover */
                <div
                  className="relative z-10 w-full h-full rounded-[24px] bg-white/75 backdrop-blur-md border border-white shadow-[0_12px_36px_rgba(43,58,66,0.12)] overflow-hidden flex flex-col justify-between p-3.5"
                  style={{ animation: 'nagiDossierIn 320ms ease-out' }}
                >
                  {/* Cover Masthead */}
                  <div className="flex items-start justify-between z-20">
                    <div>
                      <div className="text-[9px] font-black tracking-[0.28em] uppercase opacity-55">NAGI CUSTOM ISSUE</div>
                      <div className="text-xl font-black tracking-tight leading-none mt-0.5">{charName}</div>
                      <div className="flex items-center gap-1.5 mt-1">
                        <span className="text-[10px] font-bold opacity-60">{`${ageNum} 歲 · ${heightCm}cm`}</span>
                        <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full border text-[10px] font-extrabold ${bodyAnimal.pillClass}`}>
                          <AnimalBodySvg id={bodyAnimal.id} className="w-3.5 h-3.5" />
                          <span>{bodyAnimal.label}</span>
                        </span>
                      </div>
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      <span className="px-2.5 py-0.5 rounded-lg bg-[var(--nagi-accent)] text-white text-[11px] font-black tracking-widest">
                        {personalityProfile.mbti}
                      </span>
                      <span className="text-[10px] font-extrabold opacity-70">{`${personalityProfile.alignTitle} · 善意 ${personalityProfile.angelPct}%`}</span>
                    </div>
                  </div>

                  {/* Hero Character */}
                  <div className="relative flex-1 min-h-0 flex items-center justify-center my-1">
                    <img
                      src={activeCharUrl ?? selectedCostume.url}
                      alt={charName}
                      onError={() => {
                        if (activeCharUrl !== selectedCostume.url) setActiveCharUrl(selectedCostume.url);
                      }}
                      className="h-full w-auto max-w-full object-contain drop-shadow-[0_16px_26px_rgba(43,58,66,0.18)] select-none"
                    />
                  </div>

                  {/* Bottom Editorial Outfit Caption + Earned Personality Stickers */}
                  <div className="flex items-end justify-between gap-2 z-20">
                    <div className="px-2.5 py-1.5 rounded-xl bg-white/88 border border-black/8 shadow-xs max-w-[55%]">
                      <div className="text-[8px] font-black tracking-[0.2em] uppercase opacity-50">SIGNATURE LOOK</div>
                      <div className="text-xs font-extrabold truncate">{clothesPrompt || selectedCostume.label}</div>
                    </div>
                    <div className="flex items-center -space-x-1.5">
                      {[0, 1, 2].map((slotIdx) => {
                        const ans = psychAnswers[slotIdx];
                        if (!ans) return null;
                        return (
                          <div
                            key={slotIdx}
                            className={`w-9 h-9 rounded-xl border p-1 shadow-sm flex items-center justify-center ${ans.tone}`}
                            style={{ transform: `rotate(${ans.rot})` }}
                            title={ans.trait}
                          >
                            <img src={ans.img} alt={ans.trait} className="w-full h-full object-contain" />
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </div>
          ) : (() => {
            const hideBodyStage = stepIdx <= 1 || stepIdx === 5;
            return (
            <div
              className={`z-10 h-full max-h-full aspect-[768/1376] transition-all duration-500 ease-out ${
                hideBodyStage
                  ? 'absolute inset-0 m-auto translate-x-[120%] opacity-0 pointer-events-none'
                  : 'relative translate-x-0 opacity-100'
              }`}
              style={{
                transform: hideBodyStage ? 'translateX(120%)' : `scale(${activeCam.scale})`,
                transformOrigin: `50% ${activeCam.originY}`,
              }}
            >
              <div
                className="relative w-full h-full"
                style={{
                  animation: stepIdx === 3 || stepIdx === 4 ? 'nagiBreathe 3.6s ease-in-out infinite' : undefined,
                  transformOrigin: '50% 88%',
                }}
              >
                  <canvas
                    ref={canvasRef}
                    width={bodyMode === 'morph' ? MORPH_W : CANVAS_W}
                    height={bodyMode === 'morph' ? MORPH_H : CANVAS_H}
                    onClick={showHandles ? undefined : toggleZoom}
                    style={
                      stepIdx === 3 && holoProgress < 100
                        ? { clipPath: `inset(0 0 ${Math.max(0, 100 - holoProgress)}% 0)` }
                        : undefined
                    }
                    className={`relative w-full h-full object-contain select-none ${showHandles ? '' : 'cursor-zoom-in'}`}
                  />
                  {/* Step 4 Hologram Shader Entrance Overlay (Cyan Scanlines + Laser Beam) */}
                  {stepIdx === 3 && holoProgress < 100 && (
                    <div className="absolute inset-0 pointer-events-none z-20 overflow-hidden">
                      <div
                        className="absolute inset-0 opacity-40"
                        style={{
                          backgroundImage:
                            'repeating-linear-gradient(0deg, rgba(14,165,233,0.22) 0px, rgba(14,165,233,0.22) 1px, transparent 1px, transparent 4px)',
                          clipPath: `inset(${holoProgress}% 0 0 0)`,
                        }}
                      />
                      <div
                        className="absolute inset-x-4 h-[2px] bg-gradient-to-r from-transparent via-cyan-400 to-transparent shadow-[0_0_12px_rgba(34,211,238,0.95)]"
                        style={{ top: `${holoProgress}%` }}
                      />
                    </div>
                  )}
              </div>
              {(stepIdx === 3 || stepIdx === 4) && (
                <div
                  className="absolute inset-x-4 h-[1.5px] bg-gradient-to-r from-transparent via-[var(--nagi-accent)] to-transparent pointer-events-none"
                  style={{ animation: 'nagiScanLine 4.2s ease-in-out infinite' }}
                />
              )}
              {bodyMode === 'morph' && morphTab === 'muscle' && showHandles && (() => {
                const renderSeg = (seg: BoneSpineSegment, mirrored: boolean, isSel: boolean) => {
                  const ax = (mirrored ? 1 - seg.ax : seg.ax) * MORPH_W;
                  const ay = seg.ay * MORPH_H;
                  const bx = (mirrored ? 1 - seg.bx : seg.bx) * MORPH_W;
                  const by = seg.by * MORPH_H;
                  const spanDia = seg.span * 2 * MORPH_H;
                  const fallDia = (seg.span + seg.falloff) * 2 * MORPH_H;
                  const strokeCol = mirrored
                    ? 'rgba(20,184,166,0.55)'
                    : isSel
                    ? 'rgba(245,158,11,0.95)'
                    : 'rgba(20,184,166,0.72)';
                  const maskId = `cap-${seg.id}-${mirrored ? 'r' : 'l'}`;
                  return (
                    <g key={mirrored ? `${seg.id}_m` : seg.id}>
                      {isSel && (
                        <>
                          <defs>
                            <mask id={maskId}>
                              <rect x={0} y={0} width={MORPH_W} height={MORPH_H} fill="black" />
                              <line x1={ax} y1={ay} x2={bx} y2={by} stroke="white" strokeWidth={spanDia + 7} strokeLinecap="round" />
                              <line x1={ax} y1={ay} x2={bx} y2={by} stroke="black" strokeWidth={Math.max(2, spanDia - 7)} strokeLinecap="round" />
                            </mask>
                          </defs>
                          {/* Crisp capsule outline for Span (no muddy fill) */}
                          <rect
                            x={0}
                            y={0}
                            width={MORPH_W}
                            height={MORPH_H}
                            fill={mirrored ? 'rgba(20,184,166,0.55)' : 'rgba(245,158,11,0.88)'}
                            mask={`url(#${maskId})`}
                          />
                          {/* Subtle outer falloff ring */}
                          <line
                            x1={ax}
                            y1={ay}
                            x2={bx}
                            y2={by}
                            stroke={mirrored ? 'rgba(20,184,166,0.10)' : 'rgba(245,158,11,0.14)'}
                            strokeWidth={fallDia}
                            strokeLinecap="round"
                            fill="none"
                          />
                        </>
                      )}
                      {/* Spine Axis Line */}
                      <line
                        x1={ax}
                        y1={ay}
                        x2={bx}
                        y2={by}
                        stroke={strokeCol}
                        strokeWidth={isSel ? 6 : 3.5}
                        strokeLinecap="round"
                        fill="none"
                      />
                    </g>
                  );
                };
                return (
                  <div
                    className={`absolute inset-0 ${plineDrawMode ? 'pointer-events-auto cursor-crosshair' : 'pointer-events-none'}`}
                    onPointerMove={(e) => {
                      const rect = e.currentTarget.getBoundingClientRect();
                      const rawX = clampBounded((e.clientX - rect.left) / rect.width, 0.05, 0.95);
                      const rawY = clampBounded((e.clientY - rect.top) / rect.height, 0.05, 0.95);
                      const snapX = Math.abs(rawX - CENTER_X) < 0.012 ? CENTER_X : rawX;
                      const rx = Number(snapX.toFixed(4));
                      const ry = Number(rawY.toFixed(4));
                      const buttons = e.buttons;
                      if (pointerRafRef.current !== null) {
                        window.cancelAnimationFrame(pointerRafRef.current);
                      }
                      pointerRafRef.current = window.requestAnimationFrame(() => {
                        pointerRafRef.current = null;
                        if (plineDrawMode) {
                          setPlineHover([rx, ry]);
                          return;
                        }
                        if (buttons !== 1) return;
                        if (dragPlineIdx !== null) {
                          const nextPts = selPline.points.map((pt, idx) =>
                            idx === dragPlineIdx ? ([rx, ry] as [number, number]) : pt
                          );
                          updateSelPline({ points: nextPts });
                          return;
                        }
                        const maxX = selSeg.mirror ? 0.495 : 0.85;
                        const nx = clampBounded(rawX, 0.15, maxX);
                        const ny = clampBounded(rawY, 0.14, 0.90);
                        updateSelSeg(dragJoint === 'a' ? { ax: Number(nx.toFixed(3)), ay: Number(ny.toFixed(3)) } : { bx: Number(nx.toFixed(3)), by: Number(ny.toFixed(3)) });
                      });
                    }}
                    onPointerUp={() => setDragPlineIdx(null)}
                    onPointerLeave={() => setPlineHover(null)}
                    onClick={(e) => {
                      if (!plineDrawMode) return;
                      e.stopPropagation();
                      const rect = e.currentTarget.getBoundingClientRect();
                      const rawX = Math.max(0.05, Math.min(0.95, (e.clientX - rect.left) / rect.width));
                      const rawY = Math.max(0.05, Math.min(0.95, (e.clientY - rect.top) / rect.height));
                      const snapX = Math.abs(rawX - CENTER_X) < 0.012 ? CENTER_X : rawX;
                      const pt: [number, number] = [Number(snapX.toFixed(4)), Number(rawY.toFixed(4))];
                      updateSelPline({ points: [...selPline.points, pt] });
                    }}
                    onDoubleClick={(e) => {
                      if (!plineDrawMode) return;
                      e.stopPropagation();
                      setPlineDrawMode(false);
                      setPlineHover(null);
                    }}
                    onContextMenu={(e) => {
                      if (!plineDrawMode || selPline.points.length === 0) return;
                      e.preventDefault();
                      updateSelPline({ points: selPline.points.slice(0, -1) });
                    }}
                  >
                    <div className="absolute top-0 bottom-0 left-[50.2%] w-px bg-teal-400/50" />
                    <svg viewBox={`0 0 ${MORPH_W} ${MORPH_H}`} className="w-full h-full">
                      {showBoundaryFrame && basePoly.length > 2 && (
                        <>
                          <polygon
                            points={basePoly.map(([px, py]) => `${(px * MORPH_W).toFixed(1)},${(py * MORPH_H).toFixed(1)}`).join(' ')}
                            fill="none"
                            stroke="rgba(99,102,241,0.55)"
                            strokeWidth={2.5}
                            strokeDasharray="10 8"
                          />
                          <polygon
                            points={expandPoly.map(([px, py]) => `${(px * MORPH_W).toFixed(1)},${(py * MORPH_H).toFixed(1)}`).join(' ')}
                            fill="none"
                            stroke="rgba(244,63,94,0.65)"
                            strokeWidth={3}
                          />
                        </>
                      )}
                      {segments.map((s) => {
                        const isSel = s.id === selSeg.id;
                        return (
                          <g key={s.id}>
                            {renderSeg(s, false, isSel)}
                            {s.mirror && renderSeg(s, true, isSel)}
                          </g>
                        );
                      })}
                      {/* CAD PLINE Symmetric Polylines */}
                      {plines.map((pl) => {
                        const isSelPl = pl.id === selPline.id;
                        const ptsL = pl.points;
                        const ptsR = pl.mirror ? ptsL.map(([px, py]): [number, number] => [2 * CENTER_X - px, py]) : [];
                        const toSvgPts = (arr: [number, number][]) =>
                          arr.map(([px, py]) => `${(px * MORPH_W).toFixed(1)},${(py * MORPH_H).toFixed(1)}`).join(' ');
                        const lastL = ptsL.length > 0 ? ptsL[ptsL.length - 1] : null;
                        const lastR = ptsR.length > 0 ? ptsR[ptsR.length - 1] : null;
                        return (
                          <g key={pl.id}>
                            {ptsL.length >= 2 && (pl.closed ? (
                              <polygon
                                points={toSvgPts(ptsL)}
                                fill={isSelPl ? 'rgba(244,63,94,0.06)' : 'none'}
                                stroke={isSelPl ? 'rgba(244,63,94,0.95)' : 'rgba(244,63,94,0.5)'}
                                strokeWidth={isSelPl ? 4.5 : 3}
                              />
                            ) : (
                              <polyline
                                points={toSvgPts(ptsL)}
                                fill="none"
                                stroke={isSelPl ? 'rgba(244,63,94,0.95)' : 'rgba(244,63,94,0.5)'}
                                strokeWidth={isSelPl ? 4.5 : 3}
                              />
                            ))}
                            {pl.mirror && ptsR.length >= 2 && (pl.closed ? (
                              <polygon
                                points={toSvgPts(ptsR)}
                                fill={isSelPl ? 'rgba(14,165,233,0.05)' : 'none'}
                                stroke={isSelPl ? 'rgba(14,165,233,0.85)' : 'rgba(14,165,233,0.45)'}
                                strokeWidth={isSelPl ? 4 : 2.5}
                              />
                            ) : (
                              <polyline
                                points={toSvgPts(ptsR)}
                                fill="none"
                                stroke={isSelPl ? 'rgba(14,165,233,0.85)' : 'rgba(14,165,233,0.45)'}
                                strokeWidth={isSelPl ? 4 : 2.5}
                              />
                            ))}
                            {/* Live CAD rubber-band preview */}
                            {isSelPl && plineDrawMode && plineHover && lastL && (
                              <>
                                <line
                                  x1={lastL[0] * MORPH_W}
                                  y1={lastL[1] * MORPH_H}
                                  x2={plineHover[0] * MORPH_W}
                                  y2={plineHover[1] * MORPH_H}
                                  stroke="rgba(244,63,94,0.75)"
                                  strokeWidth={3}
                                  strokeDasharray="12 10"
                                />
                                {pl.mirror && lastR && (
                                  <line
                                    x1={lastR[0] * MORPH_W}
                                    y1={lastR[1] * MORPH_H}
                                    x2={(2 * CENTER_X - plineHover[0]) * MORPH_W}
                                    y2={plineHover[1] * MORPH_H}
                                    stroke="rgba(14,165,233,0.65)"
                                    strokeWidth={3}
                                    strokeDasharray="12 10"
                                  />
                                )}
                              </>
                            )}
                          </g>
                        );
                      })}
                    </svg>
                    {/* Draggable CAD PLINE Vertex Grips */}
                    {selPline.points.map(([px, py], idx) => (
                      <button
                        key={`pv_${idx}`}
                        type="button"
                        onPointerDown={(e) => {
                          if (plineDrawMode) return;
                          e.stopPropagation();
                          setDragPlineIdx(idx);
                        }}
                        className={`absolute -translate-x-1/2 -translate-y-1/2 w-2.5 h-2.5 border border-white transition ${
                          idx === 0 ? 'bg-emerald-500 ring-2 ring-emerald-400/50' : 'bg-rose-500'
                        } ${plineDrawMode ? 'pointer-events-none' : 'pointer-events-auto cursor-grab active:cursor-grabbing hover:scale-125'} z-30`}
                        style={{ left: `${px * 100}%`, top: `${py * 100}%` }}
                        title={`PLINE 點 #${idx + 1}`}
                      />
                    ))}
                    {!plineDrawMode && segments.map((s) => {
                      const active = s.id === selSeg.id;
                      return (
                        <div key={s.id}>
                          <button
                            type="button"
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              setSelSegId(s.id);
                              setDragJoint('a');
                            }}
                            className={`pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 rounded-full border transition cursor-grab active:cursor-grabbing ${
                              active
                                ? 'w-4 h-4 bg-amber-400 border-white ring-2 ring-amber-400/60 z-20'
                                : 'w-2.5 h-2.5 bg-teal-500/80 border-white/90 hover:scale-125 z-10'
                            }`}
                            style={{ left: `${s.ax * 100}%`, top: `${s.ay * 100}%` }}
                            title={`${s.label} 起點 A`}
                          />
                          <button
                            type="button"
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              setSelSegId(s.id);
                              setDragJoint('b');
                            }}
                            className={`pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 rounded-full border transition cursor-grab active:cursor-grabbing ${
                              active
                                ? 'w-3.5 h-3.5 bg-amber-300 border-white ring-2 ring-amber-400/50 z-20'
                                : 'w-2 h-2 bg-teal-500/75 border-white/90 hover:scale-125 z-10'
                            }`}
                            style={{ left: `${s.bx * 100}%`, top: `${s.by * 100}%` }}
                            title={`${s.label} 終點 B`}
                          />
                        </div>
                      );
                    })}
                  </div>
                );
              })()}
            </div>
            );
          })()}

          {/* Step 6 (個性): Full-Page Sims-Style Visual Trait Sticker Board + MBTI/Alignment Rating (No Body) */}
          {stepIdx === 5 && (
            <div
              className="relative z-20 w-full h-full flex flex-col items-center justify-center gap-4 px-3 pt-2"
              style={{ animation: 'nagiDossierIn 280ms ease-out' }}
            >
              {/* MBTI + Alignment Rating Card */}
              <div className="w-full max-w-[330px] rounded-2xl bg-white/82 backdrop-blur-xl border border-white p-3.5 shadow-sm flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="px-2.5 py-0.5 rounded-lg bg-[var(--nagi-accent)] text-white text-xs font-extrabold tracking-widest">
                      {personalityProfile.mbti}
                    </span>
                    <span className="text-xs font-extrabold">{personalityProfile.alignTitle}</span>
                  </div>
                  <span className="text-[11px] font-mono font-bold opacity-65">{`善意 ${personalityProfile.angelPct}%`}</span>
                </div>
                <div className="h-2 w-full rounded-full bg-rose-500/20 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-teal-400 to-amber-300 transition-all duration-500"
                    style={{ width: `${personalityProfile.angelPct}%` }}
                  />
                </div>
              </div>

              {/* 3 Large Real-Rendered Image Sticker Medallion Slots */}
              <div className="grid grid-cols-3 gap-2.5 w-full max-w-[330px]">
                {[0, 1, 2].map((slotIdx) => {
                  const ans = psychAnswers[slotIdx];
                  return (
                    <button
                      key={slotIdx}
                      type="button"
                      onClick={() => setPsychIdx(slotIdx)}
                      className={`aspect-square rounded-2xl border backdrop-blur-md p-2 flex flex-col items-center justify-center gap-1 transition-all duration-300 cursor-pointer ${
                        ans
                          ? `${ans.tone} shadow-md scale-100`
                          : psychIdx === slotIdx
                          ? 'bg-white/75 border-[var(--nagi-accent)] border-dashed scale-[1.03]'
                          : 'bg-white/45 border-dashed border-black/15 opacity-60'
                      }`}
                      style={{ transform: ans ? `rotate(${ans.rot})` : undefined }}
                    >
                      {ans ? (
                        <>
                          <img src={ans.img} alt={ans.trait} className="w-14 h-14 object-contain drop-shadow-sm" />
                          <span className="text-[10px] font-extrabold whitespace-nowrap">{ans.trait}</span>
                        </>
                      ) : (
                        <span className="text-xs font-mono font-bold opacity-45">{`SLOT 0${slotIdx + 1}`}</span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Cohesive Bright-Glass Atelier Custom Request Form Modal (White Dummy + Position Brainstormer + Dice) */}
          {blueprintOpen && (() => {
            const PARTS: Array<{
              key: 'head' | 'upper' | 'lower' | 'shoes';
              label: string;
              dotTop: string;
              badgeSide: 'left' | 'right';
              chips: string[];
            }> = [
              {
                key: 'head',
                label: '頭部 · 髮飾',
                dotTop: '13%',
                badgeSide: 'right',
                chips: ['銀髮狼尾', '細框金絲眼鏡', '黑色針織冷帽', '及肩黑長髮', '極簡耳骨夾', '復古報童帽'],
              },
              {
                key: 'upper',
                label: '上身 · 外套',
                dotTop: '33%',
                badgeSide: 'left',
                chips: ['駝色長風衣', '白襯衫捲袖', '落肩連帽衛衣', '米白寬鬆亞麻', '深海雙排扣西裝', '霧面賽車皮衣'],
              },
              {
                key: 'lower',
                label: '下身 · 褲裝',
                dotTop: '57%',
                badgeSide: 'right',
                chips: ['深灰打摺西褲', '機能多袋工裝褲', '直筒水洗單寧', '沙色寬鬆亞麻褲', '修身九分西褲', '炭黑運動棉褲'],
              },
              {
                key: 'shoes',
                label: '鞋履 · 配件',
                dotTop: '85%',
                badgeSide: 'left',
                chips: ['切爾西皮靴', '極簡德比皮鞋', '復古白球鞋', '厚底軍靴', '銀鍊與皮革腕錶', '帆布托特包'],
              },
            ];
            const curPart = PARTS.find((p) => p.key === atelierPart) ?? PARTS[1];
            const rollRandomOutfit = () => {
              const pick = (arr: string[]) => arr[Math.floor(Math.random() * arr.length)];
              const next = {
                head: pick(PARTS[0].chips),
                upper: pick(PARTS[1].chips),
                lower: pick(PARTS[2].chips),
                shoes: pick(PARTS[3].chips),
              };
              setAtelierDraft(next);
              setFacePrompt(next.head);
              setClothesPrompt(`${next.upper}、${next.lower}、${next.shoes}`);
            };
            const applyAtelier = () => {
              setFacePrompt(atelierDraft.head);
              setClothesPrompt(`${atelierDraft.upper}、${atelierDraft.lower}、${atelierDraft.shoes}`);
              setBlueprintOpen(false);
            };
            return (
            <div
              className="absolute inset-0 z-40 bg-white/92 backdrop-blur-2xl p-4 flex flex-col gap-2.5 overflow-hidden"
              style={{ animation: 'nagiDossierIn 220ms ease-out', color: 'var(--nagi-ink)' }}
            >
              {/* Header + Random Dice */}
              <div className="flex items-center justify-between border-b border-black/8 pb-2 shrink-0">
                <span className="text-[10px] font-extrabold tracking-[0.2em] uppercase opacity-70">ATELIER · 訂製人台</span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={rollRandomOutfit}
                    className="h-7 px-2.5 rounded-full text-[11px] font-extrabold bg-[var(--nagi-accent-soft)] border border-[var(--nagi-accent)] hover:brightness-95 cursor-pointer flex items-center gap-1 active:scale-95 transition"
                  >
                    <span>🎲</span>
                    <span>隨機靈感</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setBlueprintOpen(false)}
                    className="px-2.5 h-7 rounded-full text-[11px] font-bold bg-black/6 hover:bg-black/10 cursor-pointer"
                  >
                    ✕
                  </button>
                </div>
              </div>

              {/* Center White Atelier Dummy with 4 Position-Anchored Hotspots */}
              <div className="relative flex-1 min-h-0 rounded-2xl bg-gradient-to-b from-slate-50 to-white border border-black/6 overflow-hidden flex items-center justify-center">
                <img
                  src="/sims-posing/posing_05_casual_lean.png"
                  alt="Atelier White Dummy"
                  className="h-[92%] w-auto object-contain select-none pointer-events-none brightness-[1.45] contrast-[0.72] saturate-0 opacity-90 drop-shadow-[0_6px_14px_rgba(43,58,66,0.18)]"
                />
                {PARTS.map((part) => {
                  const active = part.key === atelierPart;
                  const val = atelierDraft[part.key];
                  return (
                    <button
                      key={part.key}
                      type="button"
                      onClick={() => setAtelierPart(part.key)}
                      style={{ top: part.dotTop }}
                      className={`absolute -translate-y-1/2 flex items-center gap-1.5 cursor-pointer transition-all z-10 ${
                        part.badgeSide === 'left' ? 'left-2.5 flex-row' : 'right-2.5 flex-row-reverse'
                      }`}
                    >
                      <span
                        className={`px-2 py-1 rounded-xl border text-left max-w-[122px] backdrop-blur-md shadow-xs transition ${
                          active
                            ? 'bg-[var(--nagi-accent-soft)] border-[var(--nagi-accent)] scale-[1.03]'
                            : 'bg-white/85 border-black/10 hover:bg-white'
                        }`}
                      >
                        <div className="text-[8px] font-black tracking-wider uppercase opacity-55 leading-none">{part.label}</div>
                        <div className="text-[10px] font-extrabold truncate mt-0.5">{val || '點擊填寫'}</div>
                      </span>
                      <span
                        className={`w-2.5 h-2.5 rounded-full border-2 border-white shadow-xs shrink-0 transition ${
                          active ? 'bg-[var(--nagi-accent)] scale-125' : 'bg-slate-400'
                        }`}
                      />
                    </button>
                  );
                })}
              </div>

              {/* Active Position Brainstormer: Quick Chips + Direct Input */}
              <div className="shrink-0 rounded-2xl bg-white border border-black/8 p-2.5 flex flex-col gap-2 shadow-xs">
                <div className="flex items-center justify-between gap-1">
                  {PARTS.map((p) => (
                    <button
                      key={p.key}
                      type="button"
                      onClick={() => setAtelierPart(p.key)}
                      className={`flex-1 h-6 rounded-lg text-[10px] font-extrabold transition cursor-pointer ${
                        p.key === atelierPart
                          ? 'bg-[var(--nagi-accent)] text-white'
                          : 'bg-black/[0.04] opacity-65 hover:opacity-100'
                      }`}
                    >
                      {p.label.split(' · ')[0]}
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap gap-1">
                  {curPart.chips.map((chip) => {
                    const selected = atelierDraft[atelierPart].includes(chip);
                    return (
                      <button
                        key={chip}
                        type="button"
                        onClick={() =>
                          setAtelierDraft((prev) => ({
                            ...prev,
                            [atelierPart]: selected ? prev[atelierPart] : chip,
                          }))
                        }
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold border cursor-pointer transition ${
                          selected
                            ? 'bg-[var(--nagi-accent-soft)] border-[var(--nagi-accent)]'
                            : 'bg-slate-50 border-black/8 hover:bg-white'
                        }`}
                      >
                        {chip}
                      </button>
                    );
                  })}
                </div>
                <input
                  type="text"
                  value={atelierDraft[atelierPart]}
                  onChange={(e) => setAtelierDraft((prev) => ({ ...prev, [atelierPart]: e.target.value }))}
                  placeholder={`輸入${curPart.label}靈感...`}
                  className="w-full h-8 rounded-xl bg-slate-50 border border-black/10 px-2.5 text-xs outline-none focus:border-[var(--nagi-accent)]"
                />
              </div>

              <button
                type="button"
                onClick={applyAtelier}
                className="shrink-0 h-9 px-3 rounded-full text-xs font-extrabold bg-[var(--nagi-accent-soft)] border border-[var(--nagi-accent)] cursor-pointer hover:brightness-95 transition"
              >
                套用靈感
              </button>
            </div>
            );
          })()}

          {activeCharUrl && (
            <div className="absolute bottom-2 left-1/2 -translate-x-1/2 z-20">
              <GlassCapsule onClick={() => setActiveCharUrl(null)} className="px-3 h-7 text-[11px] font-bold">
                回素體預覽
              </GlassCapsule>
            </div>
          )}
        </div>

        {/* BOTTOM HUD: Minimal floating Next on Step 1; clean minimal sheet on Steps 2–7 */}
        {stepIdx === 0 ? (
          <div className="shrink-0 z-30 px-4 pb-5 pt-2 flex items-center justify-end">
            <button
              type="button"
              onClick={() => setStepIdx(1)}
              className="h-10 px-6 rounded-full text-xs font-extrabold bg-[var(--nagi-accent-soft)] border border-[var(--nagi-accent)] shadow-sm hover:-translate-y-0.5 transition cursor-pointer"
            >
              下一步 →
            </button>
          </div>
        ) : (
        <div
          className="shrink-0 z-30 backdrop-blur-xl border-t border-white/90 rounded-t-[22px] shadow-[0_-8px_24px_rgba(43,58,66,0.08)] flex flex-col"
          style={{ background: 'rgba(255, 255, 255, 0.78)' }}
        >
          <div className={`px-3.5 pt-2.5 pb-2 ${stepIdx === 4 ? 'max-h-[33dvh]' : 'max-h-[27dvh]'} overflow-y-auto flex flex-col gap-2`}>
              <div key={`step-body-${stepIdx}`} style={{ animation: 'nagiDossierIn 240ms ease-out' }}>

              {stepIdx === 4 && (
                <div className="flex flex-col gap-2">

                  {bodyMode === 'morph' ? (
                    <div className="flex flex-col gap-3">
                      {/* 3 Separated Sub-Tabs: Hierarchy 1 (Global), Hierarchy 2 (Muscle Spine), Texture (Fat) */}
                      <div className="grid grid-cols-3 gap-1.5">
                        {([
                          ['global', '全局 Scaling'],
                          ['muscle', 'Muscle 骨架'],
                          ['fat', '體脂材質'],
                        ] as const).map(([key, label]) => (
                          <button
                            key={key}
                            type="button"
                            onClick={() => setMorphTab(key)}
                            className={`h-7 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                              morphTab === key
                                ? 'bg-[var(--nagi-accent-soft)] border-[var(--nagi-accent)]'
                                : 'bg-white/55 border-black/5'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>

                      {morphTab === 'global' && (
                        <div className="rounded-xl bg-white/55 p-3.5 border border-black/5 flex flex-col gap-2">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold" style={{ color: 'var(--nagi-ink-secondary)' }}>
                              第一層：全局骨架 Scaling
                            </span>
                            <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-black/5">{`${globalScalePct}%`}</span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={100}
                            step={1}
                            value={globalScalePct}
                            onChange={(e) => { setActiveCharUrl(null); setGlobalScalePct(Number(e.target.value)); }}
                            className="w-full accent-[var(--nagi-accent)] cursor-pointer"
                          />
                        </div>
                      )}

                      {morphTab === 'fat' && (
                        <div className="rounded-xl bg-white/55 p-3.5 border border-black/5 flex flex-col gap-2">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold" style={{ color: 'var(--nagi-ink-secondary)' }}>
                              純材質混合（體脂線條 · 2K）
                            </span>
                            <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-black/5">
                              {morphFatPct < 34 ? '精實刻畫' : morphFatPct > 66 ? '柔潤平滑' : '標準均衡'} · {`${morphFatPct}%`}
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={100}
                            step={1}
                            value={morphFatPct}
                            onChange={(e) => { setActiveCharUrl(null); setMorphFatPct(Number(e.target.value)); }}
                            className="w-full accent-[var(--nagi-accent)] cursor-pointer"
                          />
                        </div>
                      )}

                      {morphTab === 'muscle' && (() => {
                        const globalOverlayLabel = overlayGlobalInMuscle ? '疊加全局' : '暫停全局';
                        const handleToggleLabel = showHandles ? '藏骨架' : '顯骨架';
                        const segMirrorLabel = selSeg.mirror ? '鏡像開' : '鏡像關';
                        const plineDrawLabel = plineDrawMode ? '繪製中' : '繼續繪';
                        const plineMirrorLabel = selPline.mirror ? '對稱開' : '對稱關';
                        const plineClosedLabel = selPline.closed ? '已封閉' : '開放線';
                        const boundaryLabel = showBoundaryFrame ? '輪廓開' : '輪廓關';
                        return (
                        <div className="rounded-xl bg-white/55 p-3 border border-black/5 flex flex-col gap-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setOverlayGlobalInMuscle((v) => !v)}
                                className={`h-7 px-2.5 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                                  overlayGlobalInMuscle
                                    ? 'bg-[var(--nagi-accent-soft)] border-[var(--nagi-accent)]'
                                    : 'bg-amber-400/20 border-amber-500/60 text-amber-900'
                                }`}
                              >
                                {globalOverlayLabel}
                              </button>
                              <button
                                type="button"
                                onClick={() => setShowHandles((v) => !v)}
                                className={`h-7 px-2.5 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                                  showHandles ? 'bg-[var(--nagi-accent-soft)] border-[var(--nagi-accent)]' : 'bg-white/70 border-black/10'
                                }`}
                              >
                                {handleToggleLabel}
                              </button>
                            </div>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={addCustomSegment}
                                className="h-7 px-2 rounded-lg text-[11px] font-bold bg-white/75 border border-black/10 cursor-pointer"
                              >
                                + 骨骼
                              </button>
                              <button
                                type="button"
                                onClick={() => setSegments(DEFAULT_SPINE_SEGMENTS.map((s) => ({ ...s })))}
                                className="h-7 px-2 rounded-lg text-[11px] font-bold bg-white/75 border border-black/10 cursor-pointer"
                              >
                                重設
                              </button>
                              <button
                                type="button"
                                onClick={copyHandlesJson}
                                className="h-7 px-2 rounded-lg text-[11px] font-bold bg-white/75 border border-black/10 cursor-pointer"
                              >
                                {copiedJson ? '已複製 ✓' : 'JSON'}
                              </button>
                            </div>
                          </div>

                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-bold opacity-75 whitespace-nowrap">肌肉總強度</span>
                            <input
                              type="range"
                              min={0}
                              max={100}
                              step={1}
                              value={muscleStrengthPct}
                              onChange={(e) => { setActiveCharUrl(null); setMuscleStrengthPct(Number(e.target.value)); }}
                              className="flex-1 accent-[var(--nagi-accent)] cursor-pointer"
                            />
                            <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-black/5">{`${muscleStrengthPct}%`}</span>
                          </div>

                          {/* Spine Segment Selector Pills */}
                          <div className="flex flex-wrap gap-1">
                            {segments.map((s) => (
                              <button
                                key={s.id}
                                type="button"
                                onClick={() => setSelSegId(s.id)}
                                className={`px-2.5 h-6 rounded-full text-[11px] font-bold border cursor-pointer ${
                                  s.id === selSeg.id
                                    ? 'bg-amber-400/25 border-amber-500 text-amber-900'
                                    : 'bg-white/65 border-black/5'
                                }`}
                              >
                                {s.label}
                              </button>
                            ))}
                          </div>

                          {/* Key Sliders: Span (Area) & Expand (Stretch from Spine) */}
                          <div className="grid grid-cols-2 gap-2 text-[11px] pt-1 border-t border-black/5">
                            <label className="flex flex-col gap-0.5">
                              <span className="font-bold opacity-85">{`擴張 Expand (${selSeg.expand.toFixed(3)})`}</span>
                              <input
                                type="range"
                                min={-0.06}
                                max={0.06}
                                step={0.002}
                                value={selSeg.expand}
                                onChange={(e) => updateSelSeg({ expand: Number(e.target.value) })}
                                className="w-full accent-[var(--nagi-accent)]"
                              />
                            </label>
                            <label className="flex flex-col gap-0.5">
                              <span className="font-bold opacity-85">{`包覆半徑 Span (${selSeg.span.toFixed(3)})`}</span>
                              <input
                                type="range"
                                min={0.015}
                                max={0.14}
                                step={0.002}
                                value={selSeg.span}
                                onChange={(e) => updateSelSeg({ span: Number(e.target.value) })}
                                className="w-full accent-[var(--nagi-accent)]"
                              />
                            </label>
                            <label className="flex flex-col gap-0.5">
                              <span className="font-bold opacity-75">{`外圍過渡 Falloff (${selSeg.falloff.toFixed(3)})`}</span>
                              <input
                                type="range"
                                min={0.008}
                                max={0.08}
                                step={0.002}
                                value={selSeg.falloff}
                                onChange={(e) => updateSelSeg({ falloff: Number(e.target.value) })}
                                className="w-full accent-[var(--nagi-accent)]"
                              />
                            </label>
                            <div className="flex items-end">
                              <button
                                type="button"
                                onClick={() => updateSelSeg({ mirror: !selSeg.mirror })}
                                className={`w-full h-7 rounded-lg text-[11px] font-bold border cursor-pointer ${
                                  selSeg.mirror ? 'bg-[var(--nagi-accent-soft)] border-[var(--nagi-accent)]' : 'bg-white/70 border-black/10'
                                }`}
                              >
                                {segMirrorLabel}
                              </button>
                            </div>
                          </div>

                          {/* Spine Endpoint A & B Fine Coordinates */}
                          <div className="grid grid-cols-2 gap-2 text-[11px]">
                            <label className="flex flex-col gap-0.5">
                              <span className="font-bold opacity-75">{`起點 A (${selSeg.ax.toFixed(2)}, ${selSeg.ay.toFixed(2)})`}</span>
                              <div className="flex gap-1.5">
                                <input type="range" min={0.15} max={0.60} step={0.005} value={selSeg.ax} onChange={(e) => updateSelSeg({ ax: Number(e.target.value) })} className="w-1/2 accent-[var(--nagi-accent)]" />
                                <input type="range" min={0.14} max={0.90} step={0.005} value={selSeg.ay} onChange={(e) => updateSelSeg({ ay: Number(e.target.value) })} className="w-1/2 accent-[var(--nagi-accent)]" />
                              </div>
                            </label>
                            <label className="flex flex-col gap-0.5">
                              <span className="font-bold opacity-75">{`終點 B (${selSeg.bx.toFixed(2)}, ${selSeg.by.toFixed(2)})`}</span>
                              <div className="flex gap-1.5">
                                <input type="range" min={0.15} max={0.60} step={0.005} value={selSeg.bx} onChange={(e) => updateSelSeg({ bx: Number(e.target.value) })} className="w-1/2 accent-[var(--nagi-accent)]" />
                                <input type="range" min={0.14} max={0.90} step={0.005} value={selSeg.by} onChange={(e) => updateSelSeg({ by: Number(e.target.value) })} className="w-1/2 accent-[var(--nagi-accent)]" />
                              </div>
                            </label>
                          </div>

                          {/* CAD PLINE Symmetric Drawing Tool */}
                          <div className="flex flex-col gap-2 text-[11px] pt-1.5 border-t border-black/5">
                            <div className="flex items-center justify-between gap-1.5">
                              <span className="font-bold opacity-85">{`CAD PLINE 對稱繪圖 (${selPline.points.length} 點)`}</span>
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => setPlineDrawMode((v) => !v)}
                                  className={`px-2.5 h-6 rounded-md font-bold border cursor-pointer ${
                                    plineDrawMode
                                      ? 'bg-rose-500 text-white border-rose-600'
                                      : 'bg-white/75 border-black/10'
                                  }`}
                                >
                                  {plineDrawLabel}
                                </button>
                                <button
                                  type="button"
                                  onClick={addNewPline}
                                  className="px-2 h-6 rounded-md font-bold bg-white/75 border border-black/10 cursor-pointer"
                                >
                                  + PLINE
                                </button>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-1">
                              {plines.map((pl) => (
                                <button
                                  key={pl.id}
                                  type="button"
                                  onClick={() => setSelPlineId(pl.id)}
                                  className={`px-2 h-6 rounded-full font-bold border cursor-pointer ${
                                    pl.id === selPline.id
                                      ? 'bg-rose-500/15 border-rose-500 text-rose-900'
                                      : 'bg-white/65 border-black/5'
                                  }`}
                                >
                                  {`${pl.label} (${pl.points.length})`}
                                </button>
                              ))}
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => updateSelPline({ mirror: !selPline.mirror })}
                                className={`px-2.5 h-6 rounded-md font-bold border cursor-pointer ${
                                  selPline.mirror ? 'bg-[var(--nagi-accent-soft)] border-[var(--nagi-accent)]' : 'bg-white/75 border-black/10'
                                }`}
                              >
                                {plineMirrorLabel}
                              </button>
                              <button
                                type="button"
                                onClick={() => updateSelPline({ closed: !selPline.closed })}
                                className={`px-2.5 h-6 rounded-md font-bold border cursor-pointer ${
                                  selPline.closed ? 'bg-[var(--nagi-accent-soft)] border-[var(--nagi-accent)]' : 'bg-white/75 border-black/10'
                                }`}
                              >
                                {plineClosedLabel}
                              </button>
                              <button
                                type="button"
                                onClick={() => updateSelPline({ points: selPline.points.slice(0, -1) })}
                                disabled={selPline.points.length === 0}
                                className="px-2 h-6 rounded-md font-bold bg-white/75 border border-black/10 disabled:opacity-40 cursor-pointer"
                              >
                                復原點
                              </button>
                              <button
                                type="button"
                                onClick={() => updateSelPline({ points: [] })}
                                disabled={selPline.points.length === 0}
                                className="px-2 h-6 rounded-md font-bold bg-white/75 border border-black/10 disabled:opacity-40 cursor-pointer"
                              >
                                清空
                              </button>
                              <button
                                type="button"
                                onClick={() => setShowBoundaryFrame((v) => !v)}
                                className={`px-2 h-6 rounded-md font-bold border cursor-pointer ${
                                  showBoundaryFrame ? 'bg-indigo-500/15 border-indigo-500/60 text-indigo-800' : 'bg-white/70 border-black/10'
                                }`}
                              >
                                {boundaryLabel}
                              </button>
                            </div>
                          </div>
                        </div>
                        );
                      })()}
                    </div>
                  ) : (
                    <>
                  {/* True Square 180x180 7x5 Grid XY Pad + Compact Header Bar (Zero Scrollbar) */}
                  <div className="flex flex-col items-center gap-1.5">
                    <div className="w-full flex items-center justify-between px-1">
                      <span className="text-[10px] font-bold opacity-55">選擇體型 · 7×5 矩陣</span>
                      <div className={`flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border shadow-xs transition-colors ${bodyAnimal.pillClass}`}>
                        <AnimalBodySvg id={bodyAnimal.id} className="w-5 h-5 shrink-0" />
                        <span className="text-[11px] font-extrabold">{bodyAnimal.label}</span>
                        <span className="text-[10px] font-bold opacity-65">{`· ${fatSpec.label}`}</span>
                      </div>
                    </div>
                    <div className="flex items-center justify-center gap-2.5">
                      <div className="flex flex-col justify-between h-[180px] text-[9px] font-bold opacity-55 py-2">
                        <span>精實</span>
                        <span>體脂</span>
                        <span>豐腴</span>
                      </div>
                      <div className="flex flex-col items-center gap-1">
                        <div
                          className="relative w-[180px] h-[180px] rounded-2xl bg-gradient-to-br from-teal-50/80 via-white/90 to-amber-50/80 border border-black/10 cursor-crosshair select-none touch-none shadow-inner p-[16px]"
                          onPointerDown={(e) => {
                            e.currentTarget.setPointerCapture(e.pointerId);
                            setActiveCharUrl(null);
                            const rect = e.currentTarget.getBoundingClientRect();
                            const pad = 16;
                            const px = clampBounded((e.clientX - rect.left - pad) / (rect.width - pad * 2), 0, 1);
                            const py = clampBounded((e.clientY - rect.top - pad) / (rect.height - pad * 2), 0, 1);
                            setPadDragXY([px, py]);
                            setMuscleCol(clampBounded(Math.round(1 + px * 6), 1, 7));
                            setFatIdx(clampBounded(Math.round(py * 4), 0, 4));
                            targetUVRef.current = [px * 6, py * 4];
                            startMorphLoop();
                          }}
                          onPointerMove={(e) => {
                            if (e.buttons !== 1) return;
                            const rect = e.currentTarget.getBoundingClientRect();
                            const pad = 16;
                            const px = clampBounded((e.clientX - rect.left - pad) / (rect.width - pad * 2), 0, 1);
                            const py = clampBounded((e.clientY - rect.top - pad) / (rect.height - pad * 2), 0, 1);
                            const nextCol = clampBounded(Math.round(1 + px * 6), 1, 7);
                            const nextFat = clampBounded(Math.round(py * 4), 0, 4);
                            targetUVRef.current = [px * 6, py * 4];
                            startMorphLoop();
                            if (pointerRafRef.current !== null) {
                              window.cancelAnimationFrame(pointerRafRef.current);
                            }
                            pointerRafRef.current = window.requestAnimationFrame(() => {
                              pointerRafRef.current = null;
                              setActiveCharUrl(null);
                              setPadDragXY([px, py]);
                              setMuscleCol(nextCol);
                              setFatIdx(nextFat);
                            });
                          }}
                          onPointerUp={() => {
                            setPadDragXY(null);
                            targetUVRef.current = [muscleCol - 1, fatIdx];
                            startMorphLoop();
                          }}
                          onPointerCancel={() => {
                            setPadDragXY(null);
                            targetUVRef.current = [muscleCol - 1, fatIdx];
                            startMorphLoop();
                          }}
                        >
                          <div
                            className="relative w-full h-full rounded-lg pointer-events-none"
                            style={{
                              backgroundImage:
                                'linear-gradient(rgba(43,58,66,0.09) 1px, transparent 1px), linear-gradient(90deg, rgba(43,58,66,0.09) 1px, transparent 1px)',
                              backgroundSize: 'calc(100% / 6) calc(100% / 4)',
                            }}
                          >
                            <div className="absolute inset-x-0 top-1/2 border-t border-dashed border-black/15" />
                            <div className="absolute inset-y-0 left-1/2 border-l border-dashed border-black/15" />
                            <div
                              className={`absolute w-5 h-5 rounded-full bg-[var(--nagi-accent)] border-2 border-white shadow-md -translate-x-1/2 -translate-y-1/2 ${
                                padDragXY ? 'scale-110 transition-none' : 'transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]'
                              }`}
                              style={{
                                left: `${(padDragXY ? padDragXY[0] : (muscleCol - 1) / 6) * 100}%`,
                                top: `${(padDragXY ? padDragXY[1] : fatIdx / 4) * 100}%`,
                              }}
                            />
                          </div>
                        </div>
                        <div className="w-[180px] flex items-center justify-between text-[9px] font-bold opacity-55 px-1">
                          <span>纖細</span>
                          <span>骨架</span>
                          <span>壯碩</span>
                        </div>
                      </div>
                    </div>
                  </div>
                    </>
                  )}
                </div>
              )}

              {stepIdx === 1 && (
                <div className="flex flex-col gap-4">
                  <div className="flex items-center gap-2 flex-wrap">
                    {TONE_BIASES.map((tb, idx) => {
                      const active = idx === toneIdx;
                      return (
                        <button
                          key={tb.id}
                          type="button"
                          onClick={() => { setActiveCharUrl(null); setToneIdx(idx); }}
                          className={`h-8 px-3 rounded-full text-xs font-bold flex items-center gap-1.5 border transition cursor-pointer ${
                            active
                              ? 'bg-[var(--nagi-accent-soft)] border-[var(--nagi-accent)]'
                              : 'bg-white/50 border-black/5 hover:bg-white/80'
                          }`}
                        >
                          <span className="w-3 h-3 rounded-full border border-black/15" style={{ backgroundColor: tb.dot }} />
                          <span>{tb.label}</span>
                        </button>
                      );
                    })}
                  </div>
                  <div className="grid grid-cols-9 gap-2">
                    {SKIN_BRIGHTNESS.map((sb, idx) => {
                      const sw = swatches[idx];
                      const active = idx === brightIdx;
                      return (
                        <button
                          key={sb.id}
                          type="button"
                          onClick={() => { setActiveCharUrl(null); setBrightIdx(idx); }}
                          className={`flex flex-col items-center gap-1 py-1.5 rounded-xl transition cursor-pointer ${
                            active ? 'bg-white/85 ring-2 ring-[var(--nagi-accent)]' : 'hover:bg-white/50'
                          }`}
                        >
                          <span
                            className="w-8 h-8 rounded-full border border-black/15 shadow-inner"
                            style={{ background: `linear-gradient(135deg, ${sw.hi} 0%, ${sw.lit} 45%, ${sw.shd} 100%)` }}
                          />
                          <span className="text-[10px] font-bold opacity-70">{sb.id}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {stepIdx === 3 && (
                <div className="flex flex-col gap-2.5">
                  <div className="rounded-xl bg-white/65 p-2.5 border border-black/5">
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="text-xs font-bold" style={{ color: 'var(--nagi-ink-secondary)' }}>身高</span>
                      <span className="text-xs font-mono font-bold px-2 py-0.5 rounded-full bg-black/5">{`${heightCm} cm`}</span>
                    </div>
                    <div
                      className="relative h-7 rounded-lg bg-black/5 flex items-center justify-between px-2 cursor-ew-resize select-none touch-none"
                      onPointerDown={(e) => {
                        setActiveCharUrl(null);
                        const rect = e.currentTarget.getBoundingClientRect();
                        const pct = clampBounded((e.clientX - rect.left) / rect.width, 0, 1);
                        setHeightCm(Math.round(158 + pct * 40));
                      }}
                      onPointerMove={(e) => {
                        if (e.buttons !== 1) return;
                        const rect = e.currentTarget.getBoundingClientRect();
                        const pct = clampBounded((e.clientX - rect.left) / rect.width, 0, 1);
                        const nextHeight = Math.round(158 + pct * 40);
                        if (pointerRafRef.current !== null) {
                          window.cancelAnimationFrame(pointerRafRef.current);
                        }
                        pointerRafRef.current = window.requestAnimationFrame(() => {
                          pointerRafRef.current = null;
                          setActiveCharUrl(null);
                          setHeightCm(nextHeight);
                        });
                      }}
                    >
                      {[160, 170, 180, 190, 198].map((v) => (
                        <span key={v} className="text-[9px] font-mono opacity-40">{v}</span>
                      ))}
                      <div
                        className="absolute top-1 bottom-1 w-3 rounded-md bg-[var(--nagi-accent)] shadow-sm -translate-x-1/2 pointer-events-none"
                        style={{ left: `${((heightCm - 158) / 40) * 100}%` }}
                      />
                    </div>
                  </div>
                  <div className="rounded-xl bg-white/65 p-2.5 border border-black/5">
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="text-xs font-bold" style={{ color: 'var(--nagi-ink-secondary)' }}>腿長比例</span>
                      <span className="text-xs font-mono font-bold px-2 py-0.5 rounded-full bg-black/5">{`${legPct >= 0 ? '+' : ''}${legPct.toFixed(1)}%`}</span>
                    </div>
                    <div
                      className="relative h-7 rounded-lg bg-black/5 flex items-center justify-between px-2 cursor-ew-resize select-none touch-none"
                      onPointerDown={(e) => {
                        setActiveCharUrl(null);
                        const rect = e.currentTarget.getBoundingClientRect();
                        const pct = clampBounded((e.clientX - rect.left) / rect.width, 0, 1);
                        setLegPct(Math.round((-2.5 + pct * 5) * 2) / 2);
                      }}
                      onPointerMove={(e) => {
                        if (e.buttons !== 1) return;
                        const rect = e.currentTarget.getBoundingClientRect();
                        const pct = clampBounded((e.clientX - rect.left) / rect.width, 0, 1);
                        const nextLeg = Math.round((-2.5 + pct * 5) * 2) / 2;
                        if (pointerRafRef.current !== null) {
                          window.cancelAnimationFrame(pointerRafRef.current);
                        }
                        pointerRafRef.current = window.requestAnimationFrame(() => {
                          pointerRafRef.current = null;
                          setActiveCharUrl(null);
                          setLegPct(nextLeg);
                        });
                      }}
                    >
                      {['-2.5', '-1.0', '0', '+1.0', '+2.5'].map((v) => (
                        <span key={v} className="text-[9px] font-mono opacity-40">{v}</span>
                      ))}
                      <div
                        className="absolute top-1 bottom-1 w-3 rounded-md bg-[var(--nagi-accent)] shadow-sm -translate-x-1/2 pointer-events-none"
                        style={{ left: `${((legPct + 2.5) / 5) * 100}%` }}
                      />
                    </div>
                  </div>
                </div>
              )}

              {stepIdx === 2 && (() => {
                const activeBook =
                  LOOKBOOK_BOOKS.find((b) => (b.costumeIds as readonly string[]).includes(selectedCostumeId)) ?? LOOKBOOK_BOOKS[0];
                const pageIdx = Math.max(0, (activeBook.costumeIds as readonly string[]).indexOf(selectedCostumeId));
                const jumpToPage = (idx: number) => {
                  const len = activeBook.costumeIds.length;
                  const targetIdx = (idx + len) % len;
                  const targetId = activeBook.costumeIds[targetIdx];
                  const next = COSTUME_PRESETS.find((c) => c.id === targetId) ?? COSTUME_PRESETS[0];
                  setSelectedCostumeId(next.id);
                  setClothesPrompt(next.label);
                };
                return (
                  <div className="flex items-center justify-between gap-2 py-0.5">
                    <button
                      type="button"
                      aria-label="上一套"
                      onClick={() => jumpToPage(pageIdx - 1)}
                      className="w-9 h-8 rounded-full bg-white/85 border border-black/10 hover:bg-white flex items-center justify-center text-sm font-black cursor-pointer shrink-0 transition active:scale-95"
                    >
                      ‹
                    </button>
                    <div className="flex items-center justify-center gap-2 flex-1">
                      {activeBook.costumeIds.map((cid, idx) => {
                        const active = idx === pageIdx;
                        return (
                          <button
                            key={cid}
                            type="button"
                            aria-label={`第 ${idx + 1} 套`}
                            onClick={() => jumpToPage(idx)}
                            className={`h-2 rounded-full transition-all duration-300 cursor-pointer ${
                              active ? 'w-6 bg-[var(--nagi-accent)]' : 'w-2 bg-black/20 hover:bg-black/35'
                            }`}
                          />
                        );
                      })}
                    </div>
                    <button
                      type="button"
                      aria-label="下一套"
                      onClick={() => jumpToPage(pageIdx + 1)}
                      className="w-9 h-8 rounded-full bg-white/85 border border-black/10 hover:bg-white flex items-center justify-center text-sm font-black cursor-pointer shrink-0 transition active:scale-95"
                    >
                      ›
                    </button>
                  </div>
                );
              })()}

              {stepIdx === 5 && (() => {
                const curQ = PSYCH_SURVEY[psychIdx];
                const curAns = psychAnswers[psychIdx];
                return (
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold">{curQ.q}</span>
                      <div className="flex items-center gap-1 shrink-0">
                        {PSYCH_SURVEY.map((_, qi) => (
                          <button
                            key={qi}
                            type="button"
                            onClick={() => setPsychIdx(qi)}
                            className={`w-6 h-5 rounded-md text-[10px] font-bold border cursor-pointer ${
                              qi === psychIdx
                                ? 'bg-[var(--nagi-accent-soft)] border-[var(--nagi-accent)]'
                                : psychAnswers[qi]
                                ? 'bg-white border-black/15'
                                : 'bg-white/40 border-black/5 opacity-60'
                            }`}
                          >
                            {`Q${qi + 1}`}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {curQ.options.map((opt) => {
                        const active = curAns?.trait === opt.trait;
                        return (
                          <button
                            key={opt.trait}
                            type="button"
                            onClick={() => {
                              const next = [...psychAnswers];
                              next[psychIdx] = opt;
                              setPsychAnswers(next);
                              const traits = next.filter(Boolean).map((x) => x!.trait);
                              if (traits.length > 0) setPersonalityTags(traits);
                              if (psychIdx < PSYCH_SURVEY.length - 1) {
                                setTimeout(() => setPsychIdx(psychIdx + 1), 220);
                              }
                            }}
                            className={`py-2 px-1.5 rounded-xl border flex flex-col items-center gap-1 transition cursor-pointer active:scale-95 ${
                              active
                                ? `${opt.tone} ring-1 ring-[var(--nagi-accent)]`
                                : 'bg-white/70 border-black/8 hover:bg-white'
                            }`}
                          >
                            <img src={opt.img} alt={opt.label} className="w-10 h-10 object-contain drop-shadow-xs" />
                            <span className="text-[10px] font-bold text-center leading-tight">{opt.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}

              {stepIdx === 6 && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveCharUrl(null);
                      setStepIdx(2);
                    }}
                    className="h-10 px-3.5 rounded-xl text-xs font-bold bg-white/85 border border-black/10 hover:bg-white transition cursor-pointer shrink-0"
                  >
                    微調穿搭
                  </button>
                  {callApi && (
                    <button
                      type="button"
                      disabled={Boolean(busyMsg)}
                      onClick={() => void handleGenerateAllInOne()}
                      className="h-10 px-3 rounded-xl text-xs font-bold bg-white/85 border border-black/10 hover:bg-white transition cursor-pointer disabled:opacity-50 shrink-0"
                    >
                      {(() => busyMsg ?? (activeCharUrl ? '重繪' : '生成'))()}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      onApplyBodyProfile?.({
                        musclePct: Math.round(((muscleCol - 1) / 6) * 100),
                        fatPct: Math.round((fatIdx / 4) * 100),
                        globalScalePct,
                      });
                      onBackToWorkbench();
                    }}
                    className="flex-1 h-10 rounded-xl text-xs font-extrabold bg-[var(--nagi-accent-soft)] border border-[var(--nagi-accent)] hover:brightness-95 transition cursor-pointer"
                  >
                    完成套用
                  </button>
                  {errMsg && <div className="text-xs font-semibold text-rose-600">{errMsg}</div>}
                </div>
              )}
              </div>
            </div>

          {/* Ultra-Clean Navigation Bar (Prev / Next only) */}
          <div className="px-4 py-2 border-t border-black/5 flex items-center justify-between gap-2 bg-white/45">
            <button
              type="button"
              disabled={stepIdx === 0}
              onClick={() => setStepIdx((s) => Math.max(0, s - 1))}
              className="h-9 px-4 rounded-full text-xs font-bold bg-white/85 border border-black/8 disabled:opacity-30 cursor-pointer"
            >
              上一步
            </button>
            <button
              type="button"
              disabled={stepIdx === SURVEY_STEPS.length - 1}
              onClick={() => {
                if (canvasRef.current) {
                  bodyRefSnapshotRef.current = canvasRef.current.toDataURL('image/png');
                }
                setStepIdx((s) => {
                  const next = Math.min(SURVEY_STEPS.length - 1, s + 1);
                  if (next === 3) setHoloProgress(0);
                  if (next === 6) setRevealProgress(0);
                  return next;
                });
              }}
              className="h-9 px-5 rounded-full text-xs font-bold bg-[var(--nagi-accent-soft)] border border-[var(--nagi-accent)] disabled:opacity-30 cursor-pointer"
            >
              下一步
            </button>
          </div>
        </div>
        )}

        {/* Flush Share Card & NAGI-XXXX Redeem Code Drawer */}
        {shareDrawerOpen && (
          <>
            <div
              className="absolute inset-0 z-30"
              style={{ backgroundColor: 'rgba(24, 34, 50, 0.16)' }}
              onClick={() => setShareDrawerOpen(false)}
              aria-hidden="true"
            />
            <div
              className="absolute inset-x-0 bottom-0 z-40 rounded-t-2xl border-t bg-white/95 backdrop-blur-md p-3.5 shadow-[0_-10px_28px_rgba(24,34,50,0.14)] space-y-3"
              style={{ borderColor: 'rgba(69,104,114,0.18)' }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <span className="text-[13px] font-extrabold" style={{ color: 'var(--nagi-ink)' }}>
                  分享卡與兌換碼
                </span>
                <button
                  type="button"
                  onClick={() => setShareDrawerOpen(false)}
                  className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-black/5 hover:bg-black/10 cursor-pointer"
                >
                  關閉
                </button>
              </div>

              {shareCardUrl && (
                <div className="flex items-center gap-3 p-2 rounded-2xl border border-black/8 bg-white/75">
                  <img
                    src={shareCardUrl}
                    alt="塑形鏡分享卡"
                    className="w-16 h-21 rounded-xl object-cover border border-black/10 shrink-0"
                  />
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="text-[11px] font-mono font-bold truncate" style={{ color: 'var(--nagi-accent)' }}>
                      {bodyPresetCode}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleCopyPresetCode()}
                        className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-[var(--nagi-accent-soft)] border border-[var(--nagi-accent)] cursor-pointer"
                      >
                        {copyCodeBtnLabel}
                      </button>
                      <a
                        href={shareCardUrl}
                        download={`${bodyPresetCode}.png`}
                        className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-white border border-black/12 hover:bg-black/5"
                        style={{ color: 'var(--nagi-ink)' }}
                      >
                        下載卡圖
                      </a>
                    </div>
                  </div>
                </div>
              )}

              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={redeemInput}
                  onChange={(e) => setRedeemInput(e.target.value.toUpperCase())}
                  placeholder="輸入 NAGI-XXXX 兌換碼"
                  className="flex-1 min-w-0 h-9 px-3 rounded-xl border border-black/12 bg-white text-[12px] font-mono outline-none focus:border-[var(--nagi-accent)]"
                  style={{ color: 'var(--nagi-ink)' }}
                />
                <button
                  type="button"
                  disabled={!redeemInput.trim() || redeemBusy}
                  onClick={() => void handleRedeemCode()}
                  className="h-9 px-3.5 rounded-xl text-[12px] font-bold text-white cursor-pointer disabled:opacity-40 shrink-0"
                  style={{ backgroundColor: 'var(--nagi-accent)' }}
                >
                  {redeemBtnLabel}
                </button>
              </div>

              {redeemStatus && (
                <div
                  className={`text-[11px] font-bold px-2.5 py-1.5 rounded-xl ${
                    redeemStatus.ok ? 'bg-emerald-50 text-emerald-800' : 'bg-rose-50 text-rose-700'
                  }`}
                >
                  {redeemStatus.text}
                </div>
              )}
            </div>
          </>
        )}
      </div>
  );
  if (embedded) return shell;
  return (
    <div
      className="min-h-[100dvh] w-full sm:p-4 flex items-center justify-center"
      style={{
        background: 'linear-gradient(145deg, #F6F3EE 0%, #E9EEF4 55%, #F4EFEA 100%)',
        color: 'var(--nagi-ink)',
      }}
    >
      {shell}
    </div>
  );
}

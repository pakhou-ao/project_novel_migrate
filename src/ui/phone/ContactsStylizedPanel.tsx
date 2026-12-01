import { useState, type ReactElement } from 'react';
import { getVnCyclesBgPlaceholderUrl, type DebugPlaceholderSlot } from '../assets/assetResolver.ts';
import { SlidingSegmentedTabs } from '../primitives/GlassPrimitives.tsx';
import { CheckIcon } from '../primitives/VectorIcons.tsx';

const FALLBACK_SILHOUETTE_URL = '/_temp_placeholders/chars/ph_slot_1_tachi.webp';

function ContactPortraitImg({
  src,
  alt,
  className,
}: {
  src?: string | null;
  alt: string;
  className: string;
}): ReactElement {
  const [stage, setStage] = useState<'primary' | 'placeholder' | 'silhouette'>(() =>
    src && src.trim() ? 'primary' : 'placeholder'
  );

  if (stage === 'silhouette') {
    return (
      <div
        className={`${className} flex items-center justify-center`}
        style={{
          background: 'linear-gradient(180deg, rgba(220,235,240,0.88) 0%, rgba(242,248,250,0.92) 100%)',
        }}
        aria-label={alt}
      >
        <svg viewBox="0 0 64 76" className="w-[62%] h-[62%] opacity-65" fill="none" aria-hidden="true">
          <circle cx="32" cy="23" r="11" fill="#6D8D99" />
          <path
            d="M14 66c1.6-14.5 9.2-22 18-22s16.4 7.5 18 22H14Z"
            fill="#6D8D99"
          />
        </svg>
      </div>
    );
  }

  const resolvedSrc = stage === 'primary' && src ? src : FALLBACK_SILHOUETTE_URL;
  return (
    <img
      src={resolvedSrc}
      alt={alt}
      className={className}
      onError={() => {
        if (stage === 'primary' && resolvedSrc !== FALLBACK_SILHOUETTE_URL) {
          setStage('placeholder');
        } else {
          setStage('silhouette');
        }
      }}
    />
  );
}

type SensitivityLevel = 'sensitive' | 'like' | 'normal' | 'unknown';
type CodexDetailTab = 'zones' | 'tags' | 'relations';
type CodexRoleFilter = 'all' | '預約常客' | '熟客' | '街區常客';

const CODEX_ROLE_FILTERS: ReadonlyArray<{ id: CodexRoleFilter; label: string }> = [
  { id: 'all', label: '全部角色' },
  { id: '預約常客', label: '預約常客' },
  { id: '熟客', label: '熟客' },
  { id: '街區常客', label: '街區常客' },
];

interface BodyZoneCodexEntry {
  zoneId: 'neck_shoulder' | 'ear_nape' | 'back_waist' | 'chest_point' | 'glute_leg' | 'inner_thigh';
  zone: string;
  level: SensitivityLevel;
}

interface CodexProfileSpec {
  roleLabel: string;
  venueId: string;
  stamps: number;
  crest: number;
  traitNote: string;
  roleTag: string;
  buildTag: string;
  ageTag: string;
  personaTags: ReadonlyArray<{ label: string; revealed: boolean }>;
  spectra: ReadonlyArray<{ label: string; left: string; right: string; pct: number }>;
  zones: readonly BodyZoneCodexEntry[];
}

const CODEX_DATA_BY_SLOT: Record<number, CodexProfileSpec> = {
  0: {
    roleLabel: '預約常客',
    venueId: 'spa_hq',
    stamps: 2,
    crest: 3,
    traitNote: '先深層舒壓再慢撫',
    roleTag: '偏承接',
    buildTag: '勻稱精實',
    ageTag: '青年層',
    personaTags: [
      { label: '溫潤守禮', revealed: true },
      { label: '工作狂', revealed: true },
      { label: '壓抑克制', revealed: true },
      { label: '？？？', revealed: false },
    ],
    spectra: [
      { label: '觸覺偏好', left: '溫柔慢撫', right: '重手深壓', pct: 35 },
      { label: '外場親疏', left: '低調生疏', right: '公開熟絡', pct: 58 },
      { label: '卸防程度', left: '禮貌試探', right: '交託放鬆', pct: 64 },
    ],
    zones: [
      { zoneId: 'neck_shoulder', zone: '肩頸', level: 'like' },
      { zoneId: 'ear_nape', zone: '耳頸', level: 'sensitive' },
      { zoneId: 'back_waist', zone: '背腰', level: 'normal' },
      { zoneId: 'chest_point', zone: '胸前', level: 'unknown' },
      { zoneId: 'glute_leg', zone: '臀腿', level: 'unknown' },
      { zoneId: 'inner_thigh', zone: '大腿內側', level: 'unknown' },
    ],
  },
  1: {
    roleLabel: '熟客',
    venueId: 'ginza_boss_loft',
    stamps: 1,
    crest: 2,
    traitNote: '？？？',
    roleTag: '偏主導',
    buildTag: '厚實穩重',
    ageTag: '熟年層',
    personaTags: [
      { label: '沉穩內斂', revealed: true },
      { label: '反差敏銳', revealed: true },
      { label: '？？？', revealed: false },
    ],
    spectra: [
      { label: '觸覺偏好', left: '溫柔慢撫', right: '重手深壓', pct: 72 },
      { label: '外場親疏', left: '低調生疏', right: '公開熟絡', pct: 40 },
      { label: '卸防程度', left: '禮貌試探', right: '交託放鬆', pct: 45 },
    ],
    zones: [
      { zoneId: 'back_waist', zone: '背腰', level: 'like' },
      { zoneId: 'neck_shoulder', zone: '肩頸', level: 'normal' },
      { zoneId: 'ear_nape', zone: '耳頸', level: 'unknown' },
      { zoneId: 'chest_point', zone: '胸前', level: 'unknown' },
      { zoneId: 'glute_leg', zone: '臀腿', level: 'unknown' },
      { zoneId: 'inner_thigh', zone: '大腿內側', level: 'unknown' },
    ],
  },
  2: {
    roleLabel: '街區常客',
    venueId: 'canal_sento',
    stamps: 1,
    crest: 2,
    traitNote: '偏好俐落深壓',
    roleTag: '可切換',
    buildTag: '精壯運動',
    ageTag: '壯年層',
    personaTags: [
      { label: '直爽熱情', revealed: true },
      { label: '照顧型', revealed: true },
      { label: '？？？', revealed: false },
    ],
    spectra: [
      { label: '觸覺偏好', left: '溫柔慢撫', right: '重手深壓', pct: 80 },
      { label: '外場親疏', left: '低調生疏', right: '公開熟絡', pct: 76 },
      { label: '卸防程度', left: '禮貌試探', right: '交託放鬆', pct: 55 },
    ],
    zones: [
      { zoneId: 'glute_leg', zone: '臀腿', level: 'like' },
      { zoneId: 'neck_shoulder', zone: '肩頸', level: 'normal' },
      { zoneId: 'back_waist', zone: '背腰', level: 'unknown' },
      { zoneId: 'ear_nape', zone: '耳頸', level: 'unknown' },
      { zoneId: 'chest_point', zone: '胸前', level: 'unknown' },
      { zoneId: 'inner_thigh', zone: '大腿內側', level: 'unknown' },
    ],
  },
};

const REACTION_STYLE: Record<
  SensitivityLevel,
  {
    label: string;
    cardGradient: string;
    borderColor: string;
    barColor: string;
    iconBg: string;
    pillBg: string;
    pillInk: string;
    levelBars: number;
    dashed: boolean;
  }
> = {
  sensitive: {
    label: '敏感',
    cardGradient: 'linear-gradient(135deg, #FFF1F4 0%, #FDDFE6 100%)',
    borderColor: 'rgba(220, 82, 108, 0.30)',
    barColor: '#DC526C',
    iconBg: 'linear-gradient(135deg, #EE6B83 0%, #CB435D 100%)',
    pillBg: 'rgba(220, 82, 108, 0.14)',
    pillInk: '#B8334D',
    levelBars: 3,
    dashed: false,
  },
  like: {
    label: '喜歡',
    cardGradient: 'linear-gradient(135deg, #EDFAF4 0%, #D3F2E4 100%)',
    borderColor: 'rgba(54, 158, 120, 0.28)',
    barColor: '#369E78',
    iconBg: 'linear-gradient(135deg, #54C49B 0%, #328E6D 100%)',
    pillBg: 'rgba(54, 158, 120, 0.14)',
    pillInk: '#256F54',
    levelBars: 2,
    dashed: false,
  },
  normal: {
    label: '普通',
    cardGradient: 'linear-gradient(135deg, #F2F7FA 0%, #E1EDF3 100%)',
    borderColor: 'rgba(72, 122, 145, 0.22)',
    barColor: '#568AA0',
    iconBg: 'linear-gradient(135deg, #74A6BA 0%, #4C7C90 100%)',
    pillBg: 'rgba(72, 122, 145, 0.12)',
    pillInk: '#3A6273',
    levelBars: 1,
    dashed: false,
  },
  unknown: {
    label: '？？？',
    cardGradient: 'linear-gradient(135deg, rgba(255,255,255,0.68) 0%, rgba(238,243,246,0.52) 100%)',
    borderColor: 'rgba(69, 104, 114, 0.14)',
    barColor: '#B5C4CC',
    iconBg: 'linear-gradient(135deg, #B8C8D0 0%, #96A9B3 100%)',
    pillBg: 'rgba(24, 34, 50, 0.05)',
    pillInk: '#7E8E97',
    levelBars: 0,
    dashed: true,
  },
};

function ZoneAnatomySvg({
  zoneId,
  size = 18,
}: {
  zoneId: BodyZoneCodexEntry['zoneId'];
  size?: number;
}): ReactElement {
  switch (zoneId) {
    case 'neck_shoulder':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M9.5 4.5v3.2c0 1.4-2.2 2.4-5.5 3.6V19" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" />
          <path d="M14.5 4.5v3.2c0 1.4 2.2 2.4 5.5 3.6V19" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" />
          <circle cx="8" cy="12.8" r="1.6" fill="#FFE694" />
          <circle cx="16" cy="12.8" r="1.6" fill="#FFE694" />
        </svg>
      );
    case 'ear_nape':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path
            d="M8.5 11.5a4.8 4.8 0 0 1 9.4-1.5c.6 2.5-1.2 4.2-2.2 5.4-.8 1-1 2.2-1.8 3.1-.8.9-2.4.8-3-.3"
            stroke="#FFFFFF"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <path d="M11.5 10.5a2 2 0 0 1 3.4-.2" stroke="#FFE694" strokeWidth="1.7" strokeLinecap="round" />
          <path d="M5 16.5c1.5-.8 2.5-.8 4 0" stroke="#FFFFFF" strokeWidth="1.6" strokeLinecap="round" opacity="0.75" />
        </svg>
      );
    case 'back_waist':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M6.5 5c1.5 4.5 1.5 9.5 0 14M17.5 5c-1.5 4.5-1.5 9.5 0 14" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" />
          <path d="M12 5.5v13" stroke="#FFE694" strokeWidth="1.9" strokeLinecap="round" strokeDasharray="2.5 2.5" />
        </svg>
      );
    case 'chest_point':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M5 8.5c2 3.2 4.8 4.5 7 4.5s5-1.3 7-4.5" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" />
          <circle cx="8.2" cy="14.5" r="1.7" fill="#FFE694" />
          <circle cx="15.8" cy="14.5" r="1.7" fill="#FFE694" />
          <path d="M12 13v5.5" stroke="#FFFFFF" strokeWidth="1.6" strokeLinecap="round" opacity="0.7" />
        </svg>
      );
    case 'glute_leg':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M6.5 5.5C5 9 4.5 12 6.8 14.2c1.6 1.5 2 3 2 5.3" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" />
          <path d="M17.5 5.5c1.5 3.5 2 6.5-.3 8.7-1.6 1.5-2 3-2 5.3" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" />
          <path d="M12 11.5c-1.5 1.2-3 1.2-4 0M12 11.5c1.5 1.2 3 1.2 4 0" stroke="#FFE694" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );
    case 'inner_thigh':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M6 5l3 14M18 5l-3 14" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" />
          <path d="M10.2 8.5c1.2 1.8 1.2 4.2 0 6M13.8 8.5c-1.2 1.8-1.2 4.2 0 6" stroke="#FFE694" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );
  }
}

function ImpressionDiamondCrest({
  filledCount,
  light = false,
}: {
  filledCount: number;
  light?: boolean;
}): ReactElement {
  return (
    <div className="flex items-center gap-1" aria-hidden="true">
      {[0, 1, 2, 3].map((i) => (
        <svg key={i} width="9" height="9" viewBox="0 0 10 10" fill="none">
          <polygon
            points="5,0.5 9.5,5 5,9.5 0.5,5"
            fill={
              i < filledCount
                ? light
                  ? '#FFFFFF'
                  : 'var(--nagi-accent)'
                : light
                  ? 'rgba(255,255,255,0.35)'
                  : 'rgba(24,34,50,0.12)'
            }
          />
        </svg>
      ))}
    </div>
  );
}

function NagiWaveStampSvg({ stamped }: { stamped: boolean }): ReactElement {
  if (!stamped) {
    return (
      <div className="w-9 h-9 rounded-full border border-dashed border-slate-900/18 flex items-center justify-center">
        <span className="w-1 h-1 rounded-full bg-slate-900/15" />
      </div>
    );
  }
  return (
    <div
      className="w-9 h-9 rounded-full flex items-center justify-center border-[1.5px]"
      style={{
        borderColor: 'var(--nagi-warm)',
        backgroundColor: 'var(--nagi-card-gold)',
        color: 'var(--nagi-warm)',
      }}
    >
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M4 13.5c2.2-2.4 4.2-2.4 6.4 0 2.2 2.4 4.2 2.4 6.4 0 1.1-1.2 2.1-1.8 3.2-1.8"
          stroke="currentColor"
          strokeWidth="2.1"
          strokeLinecap="round"
        />
        <circle cx="12" cy="7.5" r="2.2" fill="currentColor" />
      </svg>
    </div>
  );
}

/**
 * Character Codex (`聯絡人 / 人物圖鑑`, `UI_STANDARD` Rules 1-17):
 * - First Class (`inspectIdx === null`): Arched Gallery Portrait Cards (no `NO.01` numbers)
 * - Second Class (`inspectIdx !== null`): 1 Eye-level Cycles BG + Closer Bust Tachi Layered Above It + 3-Tab Switcher + Zone HUD Cards
 */
export function ContactsStylizedPanel({
  slots,
  layoutVariant,
  selectedContactIdx: controlledIdx,
  onSelectContact: controlledOnSelect,
}: {
  slots: readonly DebugPlaceholderSlot[];
  layoutVariant: 'visual_grid_a' | 'compact_row_b';
  selectedContactIdx?: number | null;
  onSelectContact?: (idx: number | null) => void;
}): ReactElement {
  const [internalIdx, setInternalIdx] = useState<number | null>(null);
  const [detailTab, setDetailTab] = useState<CodexDetailTab>('zones');
  const [detailTabDir, setDetailTabDir] = useState<'10px' | '-10px'>('10px');
  const [roleFilter, setRoleFilter] = useState<CodexRoleFilter>('all');
  const [filterDropdownOpen, setFilterDropdownOpen] = useState(false);

  const DETAIL_TABS: ReadonlyArray<{ id: CodexDetailTab; label: string }> = [
    { id: 'zones', label: '敏感部位' },
    { id: 'tags', label: '特質標籤' },
    { id: 'relations', label: '相處傾向' },
  ];

  const handleChangeDetailTab = (next: CodexDetailTab) => {
    const curI = DETAIL_TABS.findIndex((t) => t.id === detailTab);
    const nextI = DETAIL_TABS.findIndex((t) => t.id === next);
    setDetailTabDir(nextI >= curI ? '10px' : '-10px');
    setDetailTab(next);
  };

  const inspectIdx = controlledIdx !== undefined ? controlledIdx : internalIdx;
  const setInspectIdx = (idx: number | null) => {
    setDetailTab('zones');
    setFilterDropdownOpen(false);
    if (controlledOnSelect) controlledOnSelect(idx);
    else setInternalIdx(idx);
  };

  const indexedSlots = slots.map((slot, origIdx) => ({ slot, origIdx }));
  const filteredEntries = indexedSlots.filter(
    ({ origIdx }) => roleFilter === 'all' || (CODEX_DATA_BY_SLOT[origIdx]?.roleLabel ?? '') === roleFilter
  );
  const activeFilterLabel = CODEX_ROLE_FILTERS.find((f) => f.id === roleFilter)?.label ?? '全部角色';

  const renderRoleFilterBar = (): ReactElement => (
    <div className="relative flex items-center justify-between pt-1 pb-0.5">
      <button
        type="button"
        onClick={() => setFilterDropdownOpen((v) => !v)}
        className="px-3 py-1.5 rounded-full text-[12px] font-bold inline-flex items-center gap-1.5 border shadow-xs cursor-pointer transition"
        style={{
          backgroundColor: 'rgba(255,255,255,0.88)',
          borderColor: 'rgba(255,255,255,0.96)',
          color: 'var(--nagi-ink)',
        }}
      >
        <span>{activeFilterLabel}</span>
        <span className="text-[11px] opacity-60 tabular-nums">({filteredEntries.length})</span>
        <span className="text-[10px] opacity-70">{filterDropdownOpen ? '▴' : '▾'}</span>
      </button>

      {filterDropdownOpen && (
        <>
          <div
            className="fixed inset-0 z-30"
            onClick={() => setFilterDropdownOpen(false)}
            aria-hidden="true"
          />
          <div
            className="nagi-dropdown-pop absolute left-0 top-10 z-40 w-40 rounded-2xl p-1.5 border shadow-lg space-y-0.5"
            style={{
              backgroundColor: 'rgba(255,255,255,0.96)',
              backdropFilter: 'blur(16px)',
              WebkitBackdropFilter: 'blur(16px)',
              borderColor: 'rgba(69,104,114,0.16)',
            }}
          >
            {CODEX_ROLE_FILTERS.map((opt) => {
              const active = roleFilter === opt.id;
              const count = indexedSlots.filter(
                ({ origIdx }) => opt.id === 'all' || (CODEX_DATA_BY_SLOT[origIdx]?.roleLabel ?? '') === opt.id
              ).length;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setRoleFilter(opt.id);
                    setFilterDropdownOpen(false);
                  }}
                  className="w-full px-2.5 py-1.5 rounded-xl text-left text-[12px] font-bold flex items-center justify-between cursor-pointer transition hover:bg-slate-900/5"
                  style={{
                    backgroundColor: active ? 'var(--nagi-accent-soft)' : 'transparent',
                    color: active ? 'var(--nagi-accent)' : 'var(--nagi-ink-secondary)',
                  }}
                >
                  <span>{opt.label}</span>
                  <span className="flex items-center gap-1 text-[11px] tabular-nums opacity-70">
                    <span>{count}</span>
                    {active && <CheckIcon size={12} />}
                  </span>
                </button>
              );
            })}
          </div>
        </>
      )}
    </div>
  );

  // SECOND CLASS: 1 EYE-LEVEL CYCLES BG + CLOSER CHARACTER TACHI ABOVE IT + MULTI-TAB HUD
  if (inspectIdx !== null) {
    const slot = slots[inspectIdx] ?? slots[0];
    const codex = CODEX_DATA_BY_SLOT[inspectIdx] ?? CODEX_DATA_BY_SLOT[0];
    const discoveredCount = codex.zones.filter((z) => z.level !== 'unknown').length;
    const bgUrl = getVnCyclesBgPlaceholderUrl(codex.venueId, 'raw');
    const zoneCardClip = 'polygon(0 0, calc(100% - 10px) 0, 100% 10px, 100% 100%, 0 100%)';

    return (
      <div className="pt-2 pb-4 space-y-3">
        {/* 1 Eye-Level Cycles BG + Closer Bust Tachi Framed Up-Close */}
        <div
          className="relative h-[212px] rounded-[24px] overflow-hidden border border-white shadow-sm"
          style={{ backgroundColor: '#1E2D36' }}
        >
          <img
            src={bgUrl}
            alt=""
            className="absolute inset-0 w-full h-full object-cover"
            style={{ filter: 'brightness(0.95) saturate(1.02)' }}
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(180deg, rgba(16,26,34,0.04) 0%, rgba(16,26,34,0.16) 50%, rgba(14,24,32,0.80) 100%)',
            }}
          />

          {/* Closer-Up Character Tachi Overlay (`object-top` zoomed bust framing) */}
          <ContactPortraitImg
            key={`det_${slot.slotKey}`}
            src={slot.tachiUrl}
            alt={slot.displayName}
            className="absolute right-0 top-2 w-[184px] h-[340px] object-cover object-top pointer-events-none drop-shadow-[0_10px_22px_rgba(0,0,0,0.32)]"
          />

          {/* Bottom-Left Character Header */}
          <div className="relative z-10 h-full p-4 flex flex-col justify-end max-w-[60%] text-white">
            <div className="flex items-center gap-1.5 mb-1.5">
              <span
                className="px-2 py-0.5 rounded-full text-[10px] font-bold"
                style={{ backgroundColor: 'rgba(255,255,255,0.22)', backdropFilter: 'blur(8px)' }}
              >
                {codex.roleLabel}
              </span>
              <span
                className="px-2 py-0.5 rounded-full text-[10px] font-semibold tabular-nums"
                style={{ backgroundColor: 'rgba(255,255,255,0.14)' }}
              >
                來訪 {codex.stamps} 回
              </span>
            </div>

            <div className="text-[24px] font-bold tracking-tight leading-none">
              {slot.displayName}
            </div>
            <div className="mt-2 flex items-center gap-2">
              <ImpressionDiamondCrest filledCount={codex.crest} light />
              <span className="text-[11px] font-semibold text-white/85 tabular-nums">
                {discoveredCount}/{codex.zones.length}
              </span>
            </div>
          </div>
        </div>

        {/* Dynamic Sliding 3-Tab Switcher (`敏感部位` / `特質標籤` / `相處傾向`) */}
        <SlidingSegmentedTabs
          tabs={DETAIL_TABS}
          active={detailTab}
          onChange={handleChangeDetailTab}
        />

        {/* Tab A: Custom Chamfered Body-Zone HUD Cards with Anatomical Icons & Reaction Gradients */}
        {detailTab === 'zones' && (
          <div
            key={`codex_zones_${inspectIdx}`}
            className="nagi-tab-content-glide space-y-2.5"
            style={{ ['--nagi-tab-dir' as string]: detailTabDir }}
          >
            <div className="flex items-center justify-between px-0.5">
              <div className="flex items-center gap-2.5 text-[10px] font-bold">
                <span className="inline-flex items-center gap-1" style={{ color: '#B8334D' }}>
                  <span className="w-2 h-2 rounded-full bg-[#DC526C]" /> 敏感
                </span>
                <span className="inline-flex items-center gap-1" style={{ color: '#256F54' }}>
                  <span className="w-2 h-2 rounded-full bg-[#369E78]" /> 喜歡
                </span>
                <span className="inline-flex items-center gap-1" style={{ color: '#3A6273' }}>
                  <span className="w-2 h-2 rounded-full bg-[#568AA0]" /> 普通
                </span>
              </div>
              <span className="text-[11px] font-semibold tabular-nums" style={{ color: 'var(--nagi-ink-muted)' }}>
                {discoveredCount}/{codex.zones.length}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {codex.zones.map((item) => {
                const st = REACTION_STYLE[item.level];
                return (
                  <div
                    key={item.zone}
                    className="p-[1px] transition"
                    style={{
                      clipPath: zoneCardClip,
                      backgroundColor: st.borderColor,
                    }}
                  >
                    <div
                      className="relative h-full p-2.5 flex flex-col justify-between gap-2"
                      style={{
                        clipPath: zoneCardClip,
                        background: st.cardGradient,
                      }}
                    >
                      <span
                        className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full"
                        style={{ backgroundColor: st.barColor, opacity: st.dashed ? 0.45 : 1 }}
                      />

                      <div className="pl-1.5 flex items-center justify-between gap-2">
                        <div
                          className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0 shadow-xs"
                          style={{ background: st.iconBg }}
                        >
                          <ZoneAnatomySvg zoneId={item.zoneId} size={18} />
                        </div>

                        <div className="min-w-0 flex-1">
                          <div
                            className="text-[13px] font-bold truncate leading-tight"
                            style={{ color: st.dashed ? 'var(--nagi-ink-muted)' : 'var(--nagi-ink)' }}
                          >
                            {item.zone}
                          </div>
                          <span
                            className="inline-block mt-0.5 px-1.5 py-0.2 rounded text-[10px] font-bold"
                            style={{ backgroundColor: st.pillBg, color: st.pillInk }}
                          >
                            {st.label}
                          </span>
                        </div>
                      </div>

                      <div className="pl-1.5 flex items-center gap-1">
                        {[0, 1, 2].map((seg) => (
                          <span
                            key={seg}
                            className="h-1 flex-1 rounded-full"
                            style={{
                              backgroundColor:
                                seg < st.levelBars ? st.barColor : 'rgba(24,34,50,0.09)',
                            }}
                          />
                        ))}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Tab B: Tags & Traits */}
        {detailTab === 'tags' && (
          <div
            key={`codex_tags_${inspectIdx}`}
            className="nagi-tab-content-glide space-y-2.5"
            style={{ ['--nagi-tab-dir' as string]: detailTabDir }}
          >
            <div
              className="rounded-2xl p-3.5 border space-y-2.5"
              style={{
                backgroundColor: 'rgba(255,255,255,0.86)',
                borderColor: 'rgba(255,255,255,0.96)',
              }}
            >
              <div className="text-[11px] font-bold" style={{ color: 'var(--nagi-ink-muted)' }}>
                基礎特徵
              </div>
              <div className="flex flex-wrap gap-1.5">
                {[
                  { k: '體位', v: codex.roleTag },
                  { k: '體態', v: codex.buildTag },
                  { k: '世代', v: codex.ageTag },
                ].map((b) => (
                  <span
                    key={b.k}
                    className="px-2.5 py-1 rounded-xl text-[12px] font-semibold inline-flex items-center gap-1.5"
                    style={{ backgroundColor: 'rgba(24,34,50,0.05)', color: 'var(--nagi-ink)' }}
                  >
                    <span className="text-[10px] opacity-60">{b.k}</span>
                    <span>{b.v}</span>
                  </span>
                ))}
              </div>
            </div>

            <div
              className="rounded-2xl p-3.5 border space-y-2.5"
              style={{
                backgroundColor: 'rgba(255,255,255,0.86)',
                borderColor: 'rgba(255,255,255,0.96)',
              }}
            >
              <div className="text-[11px] font-bold" style={{ color: 'var(--nagi-ink-muted)' }}>
                性格與反差標籤
              </div>
              <div className="flex flex-wrap gap-1.5">
                {codex.personaTags.map((tag, ti) => (
                  <span
                    key={`${tag.label}-${ti}`}
                    className="px-2.5 py-1 rounded-full text-[12px] font-bold"
                    style={
                      tag.revealed
                        ? {
                            background: 'linear-gradient(135deg, #E8F4F7 0%, #D7EAEF 100%)',
                            color: 'var(--nagi-accent)',
                          }
                        : {
                            backgroundColor: 'rgba(24,34,50,0.05)',
                            color: 'var(--nagi-ink-muted)',
                          }
                    }
                  >
                    {tag.label}
                  </span>
                ))}
              </div>
            </div>

            <div
              className="rounded-2xl px-3.5 py-3 border flex items-center justify-between text-[12px]"
              style={{
                background: 'linear-gradient(135deg, #FFFDF9 0%, #F7EFE2 100%)',
                borderColor: 'rgba(184,144,102,0.25)',
              }}
            >
              <span className="font-bold" style={{ color: '#7D5524' }}>
                調理節奏偏好
              </span>
              <span
                className="font-bold"
                style={{
                  color: codex.traitNote === '？？？' ? 'var(--nagi-ink-muted)' : 'var(--nagi-ink)',
                }}
              >
                {codex.traitNote}
              </span>
            </div>
          </div>
        )}

        {/* Tab C: Relationship Tendency & Visit Stamps */}
        {detailTab === 'relations' && (
          <div
            key={`codex_rel_${inspectIdx}`}
            className="nagi-tab-content-glide space-y-2.5"
            style={{ ['--nagi-tab-dir' as string]: detailTabDir }}
          >
            <div
              className="rounded-2xl p-3.5 border space-y-3"
              style={{
                backgroundColor: 'rgba(255,255,255,0.86)',
                borderColor: 'rgba(255,255,255,0.96)',
              }}
            >
              {codex.spectra.map((sp) => (
                <div key={sp.label} className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-bold" style={{ color: 'var(--nagi-ink)' }}>
                      {sp.label}
                    </span>
                    <span className="text-[10px] font-medium" style={{ color: 'var(--nagi-ink-muted)' }}>
                      {sp.left} · {sp.right}
                    </span>
                  </div>
                  <div className="relative h-2 rounded-full bg-slate-900/8 overflow-hidden">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${sp.pct}%`,
                        background: 'linear-gradient(90deg, #74A6BA 0%, var(--nagi-accent) 100%)',
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>

            <div
              className="rounded-2xl p-3.5 border flex items-center justify-between"
              style={{
                backgroundColor: 'rgba(255,255,255,0.86)',
                borderColor: 'rgba(255,255,255,0.96)',
              }}
            >
              <div>
                <div className="text-[12px] font-bold" style={{ color: 'var(--nagi-ink)' }}>
                  來訪印記
                </div>
                <div className="text-[11px] font-medium mt-0.5" style={{ color: 'var(--nagi-ink-muted)' }}>
                  累計完成 {codex.stamps} 次調理
                </div>
              </div>
              <div className="flex items-center gap-2">
                {[0, 1, 2].map((i) => (
                  <NagiWaveStampSvg key={i} stamped={i < codex.stamps} />
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // FIRST CLASS: RESTORED ARCHED PORTRAIT GALLERY CARDS (NO `NO.01` NUMBERS)
  if (layoutVariant === 'compact_row_b') {
    return (
      <div className="space-y-2.5 pt-1 pb-4">
        {renderRoleFilterBar()}
        <div key={`gallery_row_${roleFilter}`} className="nagi-tab-content-glide space-y-2.5">
        {filteredEntries.map(({ slot, origIdx }) => {
          const codex = CODEX_DATA_BY_SLOT[origIdx] ?? CODEX_DATA_BY_SLOT[0];
          const discovered = codex.zones.filter((z) => z.level !== 'unknown').length;
          return (
            <button
              key={slot.slotKey}
              type="button"
              onClick={() => setInspectIdx(origIdx)}
              className="w-full relative h-[86px] rounded-[20px] overflow-hidden flex items-center text-left shadow-sm border cursor-pointer transition hover:brightness-[1.01] active:scale-[0.99]"
              style={{
                background: 'linear-gradient(135deg, #FFFFFF 0%, #F4F8FA 100%)',
                borderColor: 'rgba(69, 104, 114, 0.14)',
              }}
            >
              <div className="flex-1 h-full px-3 flex items-center gap-3">
                <div
                  className="w-14 h-16 rounded-t-[28px] rounded-b-[10px] overflow-hidden shrink-0"
                  style={{ background: 'linear-gradient(180deg, #DCEBEF 0%, #F1F7F9 100%)' }}
                >
                  <ContactPortraitImg
                    key={`row_${slot.slotKey}`}
                    src={slot.tachiUrl}
                    alt={slot.displayName}
                    className="w-full h-full object-cover object-top"
                  />
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <span className="text-[15px] font-bold truncate block" style={{ color: 'var(--nagi-ink)' }}>
                    {slot.displayName}
                  </span>
                  <ImpressionDiamondCrest filledCount={codex.crest} />
                </div>
              </div>

              <div className="relative h-full flex flex-col items-center justify-between">
                <span className="w-3 h-3 -mt-1.5 rounded-full" style={{ backgroundColor: 'var(--nagi-canvas-bg)' }} />
                <span className="flex-1 border-l border-dashed border-slate-900/15 my-1" />
                <span className="w-3 h-3 -mb-1.5 rounded-full" style={{ backgroundColor: 'var(--nagi-canvas-bg)' }} />
              </div>

              <div className="w-16 h-full flex flex-col items-center justify-center shrink-0">
                <span className="text-[13px] font-bold tabular-nums" style={{ color: 'var(--nagi-accent)' }}>
                  {discovered}/{codex.zones.length}
                </span>
              </div>
            </button>
          );
        })}
        </div>
      </div>
    );
  }

  return (
    <div className="pt-1 pb-4 space-y-2.5">
      {renderRoleFilterBar()}
      <div key={`gallery_grid_${roleFilter}`} className="nagi-tab-content-glide grid grid-cols-2 gap-3">
        {filteredEntries.map(({ slot, origIdx }) => {
          const codex = CODEX_DATA_BY_SLOT[origIdx] ?? CODEX_DATA_BY_SLOT[0];
          const discovered = codex.zones.filter((z) => z.level !== 'unknown').length;
          return (
            <button
              key={slot.slotKey}
              type="button"
              onClick={() => setInspectIdx(origIdx)}
              className="rounded-[22px] overflow-hidden shadow-sm border flex flex-col text-left cursor-pointer group active:scale-[0.98] transition-transform"
              style={{
                background: 'linear-gradient(180deg, #FFFFFF 0%, #F4F8FA 100%)',
                borderColor: 'rgba(69, 104, 114, 0.14)',
              }}
            >
              <div className="w-full px-3 pt-2.5 pb-1 flex items-center justify-between">
                <span
                  className="text-[10px] font-semibold"
                  style={{ color: 'var(--nagi-ink-muted)' }}
                >
                  {codex.roleLabel}
                </span>
                <ImpressionDiamondCrest filledCount={codex.crest} />
              </div>

              <div
                className="relative mx-2 w-[calc(100%-16px)] h-36 rounded-t-[48px] rounded-b-[14px] overflow-hidden"
                style={{
                  background: 'linear-gradient(180deg, #D7E9EE 0%, #EDF5F7 100%)',
                }}
              >
                <svg
                  viewBox="0 0 140 144"
                  fill="none"
                  className="absolute inset-0 w-full h-full pointer-events-none"
                  aria-hidden="true"
                >
                  <circle cx="70" cy="64" r="46" stroke="#FFFFFF" strokeWidth="1.4" opacity="0.7" />
                </svg>
                <ContactPortraitImg
                  key={`grid_${slot.slotKey}`}
                  src={slot.tachiUrl}
                  alt={slot.displayName}
                  className="relative z-10 w-full h-full object-cover object-top transition-transform duration-300 group-hover:scale-[1.03]"
                />
              </div>

              <div className="w-full px-3 py-2.5 flex items-center justify-between gap-2">
                <span className="text-[14px] font-bold truncate" style={{ color: 'var(--nagi-ink)' }}>
                  {slot.displayName}
                </span>
                <span
                  className="text-[11px] font-semibold tabular-nums shrink-0"
                  style={{ color: 'var(--nagi-ink-muted)' }}
                >
                  {discovered}/{codex.zones.length}
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

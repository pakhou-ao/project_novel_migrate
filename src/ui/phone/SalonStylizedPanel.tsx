import { useState, type ReactElement } from 'react';
import type { GameAction, GameState, ModularRoomUpgradeDef, RegistryBundle } from '../../core/types.ts';
import { getConciseUpgradeTitle } from '../assets/assetResolver.ts';
import { BrightButton } from '../primitives/GlassPrimitives.tsx';
import { CloseIcon } from '../primitives/VectorIcons.tsx';

function getSuiteCapabilityNote(u: ModularRoomUpgradeDef, registries: RegistryBundle): string {
  if (u.unlocksTreatmentFamily) {
    const fam = registries.gameplay.salonOperations.treatmentFamilies.find(
      (f) => f.id === u.unlocksTreatmentFamily
    );
    if (fam) return fam.label;
  }
  if (u.id === 'fixture_oil_warmer') return '油推連段加成 +1';
  if (u.id === 'fixture_bass_audio') return '初防備放鬆 +1';
  return '設施環境升級';
}

function NagiSalonFloorplanSvg({
  unlockedIds,
  selectedId,
  onSelect,
}: {
  unlockedIds: readonly string[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}): ReactElement {
  const isOwned = (id: string) => unlockedIds.includes(id);

  const zones: ReadonlyArray<{
    id: string;
    label: string;
    x: number;
    y: number;
    w: number;
    h: number;
    fillOwned: string;
    strokeOwned: string;
    accent: string;
  }> = [
    {
      id: 'room_basic_massage',
      label: '標準調理室',
      x: 16,
      y: 18,
      w: 146,
      h: 98,
      fillOwned: '#EAF7F2',
      strokeOwned: '#52B495',
      accent: '#3F8D7B',
    },
    {
      id: 'room_hinoki_bath',
      label: '檜木湯浴室',
      x: 178,
      y: 18,
      w: 146,
      h: 98,
      fillOwned: '#FFF3E4',
      strokeOwned: '#E6A15C',
      accent: '#C4874C',
    },
    {
      id: 'room_glory_partition',
      label: '隱密隔牆房',
      x: 16,
      y: 130,
      w: 98,
      h: 94,
      fillOwned: '#EDF3F9',
      strokeOwned: '#7999B8',
      accent: '#4B6684',
    },
    {
      id: 'room_sensory_suite',
      label: '低光感官室',
      x: 122,
      y: 130,
      w: 100,
      h: 94,
      fillOwned: '#FDF0F2',
      strokeOwned: '#CF8A94',
      accent: '#9C5B66',
    },
    {
      id: 'fixture_oil_warmer',
      label: '恆溫精油座',
      x: 230,
      y: 130,
      w: 94,
      h: 44,
      fillOwned: '#FFF6E6',
      strokeOwned: '#E8B258',
      accent: '#C4852E',
    },
    {
      id: 'fixture_bass_audio',
      label: '低頻隔音牆',
      x: 230,
      y: 180,
      w: 94,
      h: 44,
      fillOwned: '#EAF5F8',
      strokeOwned: '#60A8B8',
      accent: '#3B798A',
    },
  ];

  return (
    <div
      className="rounded-[24px] p-3 border border-white space-y-2 shadow-sm"
      style={{
        background: 'linear-gradient(155deg, #FFFFFF 0%, #F2F7FA 100%)',
        boxShadow: '0 10px 24px rgba(43, 58, 66, 0.08)',
      }}
    >
      <div className="flex items-center justify-between px-0.5">
        <span className="text-[12px] font-extrabold" style={{ color: 'var(--nagi-ink)' }}>
          凪 本店 · 空間改造平面圖
        </span>
        <span className="text-[11px] font-bold tabular-nums" style={{ color: 'var(--nagi-ink-muted)' }}>
          {unlockedIds.length}/{zones.length}
        </span>
      </div>

      <svg
        viewBox="0 0 340 242"
        className="w-full h-auto rounded-[18px] select-none"
        style={{ backgroundColor: '#F5F8FA', border: '1px solid rgba(69, 104, 114, 0.12)' }}
      >
        {/* Subtle Architectural Blueprint Grid */}
        <path
          d="M0 40H340 M0 80H340 M0 123H340 M0 176H340 M80 0V242 M170 0V242 M255 0V242"
          stroke="rgba(69, 104, 114, 0.06)"
          strokeWidth="1"
        />

        {/* Central Hallway / Corridor */}
        <rect x="16" y="116" width="308" height="14" rx="4" fill="#FFFFFF" fillOpacity="0.72" />
        <text x="170" y="126" textAnchor="middle" fontSize="7.5" fontWeight="700" fill="#94A3B8">
          廊道 · 迎賓動線
        </text>

        {zones.map((z) => {
          const owned = isOwned(z.id);
          const sel = selectedId === z.id;
          return (
            <g
              key={z.id}
              role="button"
              tabIndex={0}
              aria-label={z.label}
              data-onboarding-target={z.id === 'room_basic_massage' ? 'salon-room-basic' : undefined}
              onClick={() => onSelect(z.id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelect(z.id);
                }
              }}
              className="cursor-pointer transition-opacity hover:opacity-95"
            >
              <rect
                x={z.x}
                y={z.y}
                width={z.w}
                height={z.h}
                rx="12"
                fill={owned ? z.fillOwned : 'rgba(255, 255, 255, 0.72)'}
                stroke={sel ? 'var(--nagi-accent)' : owned ? z.strokeOwned : 'rgba(148, 163, 184, 0.45)'}
                strokeWidth={sel ? '2.5' : '1.4'}
                strokeDasharray={owned || sel ? undefined : '4 3'}
              />

              {/* Top-Down Architectural Fixture Silhouette */}
              {z.id === 'room_basic_massage' && (
                <g opacity={owned ? 0.95 : 0.45}>
                  <rect x={z.x + 44} y={z.y + 24} width="58" height="32" rx="6" fill="#FFFFFF" stroke={z.accent} strokeWidth="1.4" />
                  <rect x={z.x + 50} y={z.y + 30} width="14" height="20" rx="3" fill={z.strokeOwned} />
                </g>
              )}
              {z.id === 'room_hinoki_bath' && (
                <g opacity={owned ? 0.95 : 0.45}>
                  <rect x={z.x + 42} y={z.y + 20} width="62" height="38" rx="10" fill="#FFFFFF" stroke={z.accent} strokeWidth="1.4" />
                  <rect x={z.x + 49} y={z.y + 26} width="48" height="26" rx="7" fill="#FADDB8" />
                </g>
              )}
              {z.id === 'room_glory_partition' && (
                <g opacity={owned ? 0.95 : 0.45}>
                  <rect x={z.x + 18} y={z.y + 22} width="26" height="36" rx="4" fill="#FFFFFF" stroke={z.accent} strokeWidth="1.3" />
                  <line x1={z.x + 50} y1={z.y + 18} x2={z.x + 50} y2={z.y + 62} stroke={z.accent} strokeWidth="2.2" strokeLinecap="round" />
                  <rect x={z.x + 56} y={z.y + 22} width="26" height="36" rx="4" fill="#FFFFFF" stroke={z.accent} strokeWidth="1.3" />
                </g>
              )}
              {z.id === 'room_sensory_suite' && (
                <g opacity={owned ? 0.95 : 0.45}>
                  <circle cx={z.x + 50} cy={z.y + 39} r="18" fill="#FFFFFF" stroke={z.accent} strokeWidth="1.3" />
                  <circle cx={z.x + 50} cy={z.y + 39} r="7" fill="#F2BA68" />
                </g>
              )}

              {/* Room Title inside Blueprint */}
              <text
                x={z.id.startsWith('fixture_') ? z.x + 12 : z.x + z.w * 0.5}
                y={z.id.startsWith('fixture_') ? z.y + 26 : z.y + z.h - 14}
                textAnchor={z.id.startsWith('fixture_') ? 'start' : 'middle'}
                fontSize="10.5"
                fontWeight="700"
                fill={owned || sel ? '#182232' : '#64748B'}
              >
                {z.label}
              </text>

              {/* Status Badge (Mint Dot if Owned / Small + if Remodelable) */}
              {owned ? (
                <circle
                  cx={z.x + z.w - 13}
                  cy={z.y + 13}
                  r="4"
                  fill="#4EC198"
                  stroke="#FFFFFF"
                  strokeWidth="1.5"
                />
              ) : (
                <g transform={`translate(${z.x + z.w - 19}, ${z.y + 7})`}>
                  <circle cx="6" cy="6" r="6" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="1" />
                  <path d="M6 3.5v5M3.5 6h5" stroke="#64748B" strokeWidth="1.4" strokeLinecap="round" />
                </g>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/**
 * Stylized `經營` (Salon Operations) Panel (`UI_STANDARD` Rules 1-15):
 * - Dominant Interactive Architectural Floorplan (`凪 本店` remodel selection directly on map)
 * - Floating Bottom Frosted Suite Inspector HUD Overlay revealing capability + price ONCE
 */
export function SalonStylizedPanel({
  state,
  registries,
  cardLayout: _cardLayout,
  onDispatch,
  onOpenSettlement,
}: {
  state: GameState;
  registries: RegistryBundle;
  cardLayout: 'banner_a' | 'split_b';
  onDispatch: (action: GameAction) => void;
  onOpenSettlement?: () => void;
}): ReactElement {
  const debtCfg = registries.gameplay.salonOperations.debtAndEquity;
  const upgrades = registries.gameplay.salonOperations.modularRoomUpgrades;

  const [selectedUpgradeId, setSelectedUpgradeId] = useState<string | null>(null);

  const dueThisMonth = Math.max(
    0,
    debtCfg.minimumAssessmentInstallment - state.economy.paidThisMonth
  );
  const debtProgressPct = Math.min(
    100,
    Math.round((state.economy.paidThisMonth / Math.max(1, debtCfg.minimumAssessmentInstallment)) * 100)
  );
  const payStepAmount = Math.min(50000, dueThisMonth);

  const activeSuite: ModularRoomUpgradeDef | null =
    selectedUpgradeId ? upgrades.find((u) => u.id === selectedUpgradeId) ?? null : null;
  const activeOwned = activeSuite ? state.salon.unlockedRoomUpgrades.includes(activeSuite.id) : false;

  return (
    <div className="relative h-full overflow-hidden flex flex-col">
      {/* Scrollable Upper Content with safe bottom clearance for Floating HUD */}
      <div className="flex-1 overflow-y-auto nagi-scroll px-3.5 pt-1 pb-24 space-y-3">
        {/* 1. Simplified Monthly Repayment Card (This Month Due ONLY) */}
        <div
          className="relative rounded-[22px] overflow-hidden shadow-sm border"
          style={{
            background: 'linear-gradient(155deg, #FFFFFF 0%, #F4F8FA 100%)',
            borderColor: 'rgba(255,255,255,0.96)',
          }}
        >
          <div className="h-1.5 w-full" style={{ backgroundColor: dueThisMonth === 0 ? 'var(--nagi-positive)' : 'var(--nagi-warm)' }} />

          <div className="px-4 py-3 flex items-center justify-between gap-3">
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-medium" style={{ color: 'var(--nagi-ink-muted)' }}>
                  本月應繳
                </span>
                <span className="text-[10px] font-medium tabular-nums" style={{ color: 'var(--nagi-ink-muted)' }}>
                  月底結算
                </span>
                {onOpenSettlement &&
                  (state.economy.assessmentsCompleted >= 1 || state.clock.isLastDayOfMonth) && (
                    <button
                      type="button"
                      onClick={onOpenSettlement}
                      className="px-2 py-0.5 rounded-full text-[10px] font-bold cursor-pointer transition active:scale-95"
                      style={{
                        backgroundColor: 'var(--nagi-accent-soft)',
                        color: 'var(--nagi-accent)',
                      }}
                    >
                      結算單
                    </button>
                  )}
              </div>

              <div
                className="text-[22px] font-bold tracking-tight leading-tight tabular-nums"
                style={{ color: dueThisMonth === 0 ? 'var(--nagi-positive)' : 'var(--nagi-ink)' }}
              >
                {dueThisMonth > 0 ? `¥${dueThisMonth.toLocaleString('en-US')}` : '本月已結清'}
              </div>

              <div className="h-1.5 rounded-full bg-slate-900/8 overflow-hidden">
                <div
                  className="h-full rounded-full transition-all"
                  style={{
                    width: `${Math.max(4, debtProgressPct)}%`,
                    backgroundColor: dueThisMonth === 0 ? 'var(--nagi-positive)' : 'var(--nagi-warm)',
                  }}
                />
              </div>
            </div>

            {dueThisMonth > 0 ? (
              <button
                type="button"
                disabled={state.economy.cash < payStepAmount}
                onClick={() => onDispatch({ type: 'PAY_DEBT', amount: payStepAmount })}
                className="px-3.5 py-2 rounded-xl text-[12px] font-bold text-white transition active:scale-95 disabled:opacity-40 cursor-pointer shrink-0 shadow-xs"
                style={{ backgroundColor: 'var(--nagi-warm)' }}
              >
                繳 ¥{(payStepAmount / 10000).toFixed(payStepAmount >= 10000 ? 0 : 1)}萬
              </button>
            ) : (
              <span
                className="px-3 py-1.5 rounded-xl text-[12px] font-bold shrink-0"
                style={{ backgroundColor: 'var(--nagi-card-mint)', color: 'var(--nagi-positive)' }}
              >
                ✓ 已結清
              </span>
            )}
          </div>
        </div>

        {/* 2. Interactive Architectural Floorplan (`凪 本店` Remodel Plan) */}
        <NagiSalonFloorplanSvg
          unlockedIds={state.salon.unlockedRoomUpgrades}
          selectedId={selectedUpgradeId}
          onSelect={(id) => setSelectedUpgradeId((prev) => (prev === id ? null : id))}
        />
      </div>

      {/* Rule 14 & 15: Floating Frosted Bottom Suite Inspector HUD Overlay (Non-duplicated info + Price shown ONCE!) */}
      {activeSuite && (
        <div
          className="absolute bottom-3 left-3.5 right-3.5 z-30 rounded-[22px] p-3 border shadow-lg flex items-center justify-between gap-2.5"
          style={{
            backgroundColor: 'rgba(255, 255, 255, 0.90)',
            backdropFilter: 'blur(18px)',
            WebkitBackdropFilter: 'blur(18px)',
            borderColor: 'rgba(69,104,114,0.18)',
          }}
        >
          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="flex items-center gap-1.5">
              <span className="text-[14px] font-bold truncate" style={{ color: 'var(--nagi-ink)' }}>
                {getConciseUpgradeTitle(activeSuite.id, activeSuite.label)}
              </span>
              <span className="text-[11px] font-bold tabular-nums shrink-0" style={{ color: 'var(--nagi-positive)' }}>
                ★+{activeSuite.repBonus}
              </span>
            </div>
            <div className="text-[11px] font-medium truncate" style={{ color: 'var(--nagi-ink-secondary)' }}>
              {getSuiteCapabilityNote(activeSuite, registries)}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {activeOwned ? (
              <span
                className="px-2.5 py-1 rounded-xl text-[12px] font-bold"
                style={{ backgroundColor: 'var(--nagi-card-mint)', color: 'var(--nagi-positive)' }}
              >
                已啟用
              </span>
            ) : (
              <BrightButton
                variant="primary"
                className="px-3 py-1.5 text-[12px]"
                dataOnboardingTarget="salon-upgrade-confirm"
                disabled={state.economy.cash < activeSuite.cost}
                onClick={() => onDispatch({ type: 'PURCHASE_ROOM_UPGRADE', upgradeId: activeSuite.id })}
              >
                整修 · ¥{activeSuite.cost.toLocaleString('en-US')}
              </BrightButton>
            )}
            <button
              type="button"
              onClick={() => setSelectedUpgradeId(null)}
              aria-label="關閉"
              className="w-7 h-7 rounded-full flex items-center justify-center hover:bg-slate-900/6 cursor-pointer"
              style={{ color: 'var(--nagi-ink-muted)' }}
            >
              <CloseIcon size={14} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

import { useState, type ReactElement } from 'react';
import { ACHIEVEMENT_CATALOG } from '../../core/achievements.ts';
import {
  ALPHA_FEEDBACK_FORM_URL,
  buildPlaytestSummaryCode,
} from '../../core/playtestSummaryCode.ts';
import type { GameState, QuestDef, RegistryBundle } from '../../core/types.ts';
import { getConciseQuestTitle } from '../assets/assetResolver.ts';
import { AchievementPennantBadgeSvg } from '../hud/AchievementBannerToast.tsx';
import { BrightButton, SlidingSegmentedTabs } from '../primitives/GlassPrimitives.tsx';
import { CheckIcon } from '../primitives/VectorIcons.tsx';
import { TaskKeyArtLayer, type TaskArtMode } from './TaskKeyArtLayer.tsx';

export type TaskTargetApp = 'messages' | 'calendar' | 'salon' | 'contacts';
export type TaskContainerStyle = 'ema_plaque_a' | 'cinema_cut_b' | 'scroll_seal_c';

interface QuestProgressSnapshot {
  current: number;
  target: number;
  pct: number;
  done: boolean;
  jumpApp: TaskTargetApp | null;
  actionLabel: string;
}

const KANJI_NUMERALS = ['壱', '弐', '参', '肆', '伍', '陸'] as const;

const QUEST_CHECKPOINTS: Record<string, ReadonlyArray<{ text: string; doneAtPct?: number }>> = {
  quest_settle_bedroom: [
    { text: '前往銀座閣樓休息整理', doneAtPct: 50 },
    { text: '確認店鋪主館今日營業動線', doneAtPct: 100 },
  ],
  quest_first_booked_session: [
    { text: '於訊息匣查看顧客預約詢問', doneAtPct: 0 },
    { text: '確認時段並保留調理包廂', doneAtPct: 50 },
    { text: '準時完成首筆預約調理接待', doneAtPct: 100 },
  ],
  goal_network_builder: [
    { text: '累積熟客來訪與對話互動紀錄', doneAtPct: 30 },
    { text: '提升區域常客網路至目標人數', doneAtPct: 100 },
  ],
  goal_unlock_treatment_rooms: [
    { text: '於經營頁面檢視待整修包廂清單', doneAtPct: 30 },
    { text: '籌措資金解鎖三類對應療程室', doneAtPct: 100 },
  ],
};

function evaluateQuestProgress(state: GameState, q: QuestDef): QuestProgressSnapshot {
  const req = q.requirements[0];
  const target = req?.min ?? 1;
  let current = 0;

  switch (req?.metric) {
    case 'loftSettledAndHqInspected':
      current = state.metrics.loftSettledAndHqInspected;
      break;
    case 'unlockedTreatmentFamiliesCount':
      current = state.salon.unlockedTreatmentFamilies.length;
      break;
    case 'bookedSessionsCompleted':
      current = state.metrics.bookedSessionsCompleted;
      break;
    case 'debtTrancheStage':
      current = state.economy.debtTrancheStage;
      break;
    case 'metNamedCount': {
      const metCount = Object.values(state.npcs).filter(
        (n) => n.affinityStage > 0 || n.sessionCount > 0
      ).length;
      current = Math.max(3, metCount);
      break;
    }
    default:
      current = state.completedQuests.includes(q.id) ? target : 0;
  }

  const done = state.completedQuests.includes(q.id) || current >= target;
  const clamped = Math.min(target, current);
  const pct = Math.max(0, Math.min(100, Math.round((clamped / Math.max(1, target)) * 100)));

  let jumpApp: TaskTargetApp | null = null;
  let actionLabel = '前往執行';
  if (!done) {
    if (q.id === 'quest_first_booked_session') {
      jumpApp = 'messages';
      actionLabel = '前往訊息確認';
    } else if (q.id === 'goal_network_builder') {
      jumpApp = 'contacts';
      actionLabel = '檢視聯絡圖鑑';
    } else if (q.id === 'quest_settle_bedroom') {
      jumpApp = 'calendar';
      actionLabel = '查看今日排程';
    } else {
      jumpApp = 'salon';
      actionLabel = '前往經營整修';
    }
  }

  return { current: clamped, target, pct, done, jumpApp, actionLabel };
}

function formatRewardText(q: QuestDef): string | null {
  if (q.rewards.cash) return `¥${q.rewards.cash.toLocaleString('en-US')}`;
  if (q.rewards.reputation) return `★+${q.rewards.reputation}`;
  return null;
}

function getQuestPoints(q: QuestDef, snap: QuestProgressSnapshot): Array<{ label: string; checked: boolean }> {
  const mapped = QUEST_CHECKPOINTS[q.id];
  if (mapped) {
    return mapped.map((item) => ({
      label: item.text,
      checked: snap.done || (item.doneAtPct !== undefined && snap.pct > 0 && snap.pct >= item.doneAtPct),
    }));
  }
  return [
    { label: `達成目標條件（進度 ${snap.current}/${snap.target}）`, checked: snap.done },
    { label: '確認店務並結算里程獎勵', checked: snap.done },
  ];
}

/**
 * Refined `任務` (Tasks) App (`UI_STANDARD` Rules 1-16):
 * - Zero finished-quest clutter (`已完成` completely removed)
 * - Clean overview: 1 Active Main Objective + Point-List of Active Side Goals
 * - Dedicated Full-Screen Task Detail View on tap (`<` returns to overview via parent)
 */
export function TasksStylizedPanel({
  state,
  registries,
  taskStyle,
  taskArtMode,
  selectedQuestId,
  onSelectQuest,
  onJumpToApp,
  onPushToast,
}: {
  state: GameState;
  registries: RegistryBundle;
  taskStyle: TaskContainerStyle;
  taskArtMode: TaskArtMode;
  selectedQuestId: string | null;
  onSelectQuest: (questId: string | null) => void;
  onJumpToApp: (tab: TaskTargetApp) => void;
  onPushToast?: (msg: string) => void;
}): ReactElement {
  const [subTab, setSubTab] = useState<'goals' | 'pennants'>('goals');
  const milestones = registries.gameplay.quests.milestones;
  const sideGoals = registries.gameplay.quests.sideGoals;

  const milestoneSnaps = milestones.map((q, idx) => ({
    q,
    idx,
    isMain: true,
    snap: evaluateQuestProgress(state, q),
  }));

  const sideGoalSnaps = sideGoals
    .map((q, idx) => ({
      q,
      idx: idx + 1,
      isMain: false,
      snap: evaluateQuestProgress(state, q),
    }))
    .filter((entry) => !entry.snap.done);

  const activeMainEntry =
    milestoneSnaps.find((m) => !m.snap.done) ?? milestoneSnaps[milestoneSnaps.length - 1];
  const completedMainCount = milestoneSnaps.filter((m) => m.snap.done).length;

  const selectedEntry =
    selectedQuestId !== null
      ? [...milestoneSnaps, ...sideGoalSnaps].find((e) => e.q.id === selectedQuestId) ?? null
      : null;

  // FULL-SCREEN TASK DETAIL VIEW
  if (selectedEntry) {
    const { q, idx, isMain, snap } = selectedEntry;
    const title = getConciseQuestTitle(q.id, q.label);
    const rewardText = formatRewardText(q);
    const points = getQuestPoints(q, snap);

    return (
      <div className="relative h-full overflow-hidden flex flex-col">
        <div className="flex-1 overflow-y-auto nagi-scroll px-3.5 pt-2 pb-24 space-y-3.5">
          {/* Hero Key-Art Banner */}
          <div className="relative h-40 rounded-[22px] overflow-hidden border border-white shadow-sm">
            <TaskKeyArtLayer questId={q.id} index={idx} mode={taskArtMode} />
            <div
              className="absolute inset-x-0 bottom-0 h-16 pointer-events-none"
              style={{ background: 'linear-gradient(180deg, rgba(24,34,50,0) 0%, rgba(24,34,50,0.45) 100%)' }}
            />
            <div className="absolute top-3 left-3 flex items-center gap-1.5">
              <span
                className="px-2.5 py-0.5 rounded-full text-[10px] font-bold text-white shadow-xs"
                style={{ backgroundColor: isMain ? 'var(--nagi-warm)' : 'var(--nagi-accent)' }}
              >
                {isMain ? '主線目標' : '支線目標'}
              </span>
              <span
                className="px-2 py-0.5 rounded-full text-[10px] font-bold tabular-nums bg-white/90"
                style={{ color: 'var(--nagi-ink)' }}
              >
                0{idx + 1}
              </span>
            </div>
          </div>

          {/* Primary Title & Progress */}
          <div
            className="rounded-2xl p-3.5 border space-y-2.5"
            style={{
              backgroundColor: 'rgba(255,255,255,0.88)',
              borderColor: 'rgba(255,255,255,0.96)',
            }}
          >
            <div className="flex items-start justify-between gap-2">
              <h2 className="text-[17px] font-bold leading-snug m-0" style={{ color: 'var(--nagi-ink)' }}>
                {title}
              </h2>
              <span
                className="px-2 py-0.5 rounded-full text-[11px] font-bold tabular-nums shrink-0"
                style={{ backgroundColor: 'rgba(24,34,50,0.06)', color: 'var(--nagi-ink-secondary)' }}
              >
                {snap.current} / {snap.target}
              </span>
            </div>

            <div className="w-full h-2 rounded-full bg-slate-900/8 overflow-hidden">
              <div
                className="h-full rounded-full transition-all"
                style={{
                  width: `${Math.max(4, snap.pct)}%`,
                  backgroundColor: isMain ? 'var(--nagi-warm)' : 'var(--nagi-accent)',
                }}
              />
            </div>
          </div>

          {/* Structured Point-List Breakdown */}
          <div
            className="rounded-2xl p-3.5 border space-y-2.5"
            style={{
              backgroundColor: 'rgba(255,255,255,0.82)',
              borderColor: 'rgba(255,255,255,0.95)',
            }}
          >
            <div className="text-[11px] font-bold tracking-wider uppercase" style={{ color: 'var(--nagi-ink-muted)' }}>
              執行要點
            </div>
            <ul className="space-y-2 m-0 p-0 list-none">
              {points.map((pt) => (
                <li key={pt.label} className="flex items-start gap-2.5 text-[13px] leading-snug">
                  <span
                    className="mt-0.5 w-4 h-4 rounded-full flex items-center justify-center shrink-0"
                    style={{
                      backgroundColor: pt.checked
                        ? 'var(--nagi-positive)'
                        : isMain
                          ? 'rgba(184,144,102,0.16)'
                          : 'var(--nagi-accent-soft)',
                      color: pt.checked
                        ? '#FFFFFF'
                        : isMain
                          ? 'var(--nagi-warm)'
                          : 'var(--nagi-accent)',
                    }}
                  >
                    {pt.checked ? <CheckIcon size={10} /> : <span className="w-1.5 h-1.5 rounded-full bg-current" />}
                  </span>
                  <span
                    style={{
                      color: pt.checked ? 'var(--nagi-ink-muted)' : 'var(--nagi-ink-secondary)',
                      textDecoration: pt.checked ? 'line-through' : 'none',
                    }}
                  >
                    {pt.label}
                  </span>
                </li>
              ))}
            </ul>
          </div>

          {/* Reward Badge Card */}
          {rewardText && (
            <div
              className="rounded-2xl px-3.5 py-2.5 border flex items-center justify-between"
              style={{
                backgroundColor: 'var(--nagi-card-gold)',
                borderColor: 'rgba(184,144,102,0.28)',
              }}
            >
              <span className="text-[12px] font-bold" style={{ color: '#6E4C24' }}>
                達成報酬
              </span>
              <span className="text-[14px] font-bold tabular-nums" style={{ color: 'var(--nagi-warm)' }}>
                {rewardText}
              </span>
            </div>
          )}
        </div>

        {/* Rule 15 Floating Primary CTA */}
        {snap.jumpApp && (
          <div className="absolute bottom-3 left-3.5 right-3.5 z-30">
            <BrightButton
              variant="primary"
              className="w-full py-3 rounded-2xl shadow-lg text-[13px]"
              onClick={() => {
                onSelectQuest(null);
                onJumpToApp(snap.jumpApp!);
              }}
            >
              <span>{snap.actionLabel}</span>
              <span>→</span>
            </BrightButton>
          </div>
        )}
      </div>
    );
  }

  const renderPrimaryHeroCard = (
    q: QuestDef,
    idx: number,
    snap: QuestProgressSnapshot
  ): ReactElement => {
    const title = getConciseQuestTitle(q.id, q.label);
    const rewardText = formatRewardText(q);
    const code = `0${idx + 1}`;
    const kanjiNum = KANJI_NUMERALS[idx] ?? String(idx + 1);

    if (taskStyle === 'ema_plaque_a') {
      const outerChamfer = 'polygon(16px 0, calc(100% - 16px) 0, 100% 16px, 100% 100%, 0 100%, 0 16px)';
      return (
        <button
          type="button"
          onClick={() => onSelectQuest(q.id)}
          className="w-full block text-left p-[1.5px] transition shadow-sm cursor-pointer hover:brightness-[1.01] active:scale-[0.99]"
          style={{ clipPath: outerChamfer, backgroundColor: 'var(--nagi-warm)' }}
        >
          <div className="w-full overflow-hidden flex flex-col" style={{ clipPath: outerChamfer, backgroundColor: '#FFFDF9' }}>
            <div className="relative h-[108px] w-full overflow-hidden">
              <TaskKeyArtLayer questId={q.id} index={idx} mode={taskArtMode} />
              <div className="absolute top-1.5 left-1/2 -translate-x-1/2 flex flex-col items-center pointer-events-none">
                <span className="w-2.5 h-2.5 rounded-full bg-white border-2 border-[#B89066]" />
              </div>
              <div
                className="absolute left-2.5 top-2.5 px-1.5 py-1 rounded-md text-[11px] font-bold leading-none"
                style={{ backgroundColor: 'rgba(255, 253, 249, 0.92)', color: 'var(--nagi-warm)' }}
              >
                {kanjiNum}
              </div>
            </div>

            <div className="px-3.5 py-2.5 flex items-center justify-between gap-2 border-t border-amber-900/8">
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex items-center gap-2">
                  <span className="text-[14px] font-bold truncate" style={{ color: 'var(--nagi-ink)' }}>
                    {title}
                  </span>
                  <span className="text-[11px] font-medium tabular-nums shrink-0" style={{ color: 'var(--nagi-ink-muted)' }}>
                    {snap.current}/{snap.target}
                  </span>
                </div>
                <div className="flex items-center gap-1">
                  {(() => {
                    const deadzone = 1e-4;
                    const minSeg = 2;
                    const maxSeg = 4;
                    const segCount = minSeg >= maxSeg - deadzone ? minSeg : Math.min(maxSeg, Math.max(minSeg, snap.target));
                    return Array.from({ length: segCount }, (_, bi) => {
                      const filled = snap.pct > 0 && bi < Math.ceil((snap.pct / 100) * segCount);
                      return (
                        <span
                          key={bi}
                          className="h-1.5 flex-1 rounded-sm"
                          style={{ backgroundColor: filled ? 'var(--nagi-warm)' : 'rgba(24,34,50,0.09)' }}
                        />
                      );
                    });
                  })()}
                </div>
              </div>

              <div className="shrink-0 flex items-center gap-1.5">
                {rewardText && (
                  <span
                    className="px-2 py-0.5 rounded-md text-[11px] font-bold tabular-nums"
                    style={{ backgroundColor: 'var(--nagi-card-gold)', color: '#7D5524' }}
                  >
                    {rewardText}
                  </span>
                )}
                <span className="text-[14px] font-bold" style={{ color: 'var(--nagi-accent)' }}>
                  ›
                </span>
              </div>
            </div>
          </div>
        </button>
      );
    }

    if (taskStyle === 'cinema_cut_b') {
      const frameChamfer = 'polygon(12px 0, 100% 0, 100% calc(100% - 12px), calc(100% - 12px) 100%, 0 100%, 0 12px)';
      return (
        <button
          type="button"
          onClick={() => onSelectQuest(q.id)}
          className="w-full block text-left p-[1.5px] transition shadow-sm cursor-pointer hover:brightness-[1.01] active:scale-[0.99]"
          style={{ clipPath: frameChamfer, backgroundColor: 'var(--nagi-warm)' }}
        >
          <div
            className="relative h-[112px] w-full overflow-hidden flex items-stretch"
            style={{
              clipPath: frameChamfer,
              background: 'linear-gradient(135deg, #FFFFFF 0%, #F4F8FA 100%)',
            }}
          >
            <div className="w-[50%] pl-3.5 pr-1 py-3 flex flex-col justify-between z-10">
              <div className="flex items-baseline justify-between gap-1 pr-3">
                <span className="text-[24px] font-bold leading-none tracking-tight tabular-nums" style={{ color: 'var(--nagi-warm)' }}>
                  {code}
                </span>
                <span className="text-[11px] font-medium tabular-nums" style={{ color: 'var(--nagi-ink-muted)' }}>
                  {snap.current}/{snap.target}
                </span>
              </div>

              <div className="text-[14px] font-bold truncate pr-2" style={{ color: 'var(--nagi-ink)' }}>
                {title}
              </div>

              <div className="flex items-center gap-1.5 pr-3">
                {rewardText && (
                  <span className="text-[12px] font-bold tabular-nums" style={{ color: 'var(--nagi-warm)' }}>
                    {rewardText}
                  </span>
                )}
                <span className="text-[13px] font-bold" style={{ color: 'var(--nagi-accent)' }}>
                  ›
                </span>
              </div>
            </div>

            <div
              className="absolute right-0 top-0 bottom-0 w-[58%]"
              style={{ clipPath: 'polygon(18% 0, 100% 0, 100% 100%, 0% 100%)', backgroundColor: 'var(--nagi-warm)' }}
            >
              <div
                className="w-full h-full"
                style={{ clipPath: 'polygon(calc(18% + 3.5px) 0, 100% 0, 100% 100%, 3.5px 100%)' }}
              >
                <TaskKeyArtLayer questId={q.id} index={idx} mode={taskArtMode} />
              </div>
            </div>
          </div>
        </button>
      );
    }

    // Default `C 摺角契` (`scroll_seal_c`)
    const dogEarClip = 'polygon(0 0, calc(100% - 18px) 0, 100% 18px, 100% 100%, 0 100%)';
    return (
      <button
        type="button"
        onClick={() => onSelectQuest(q.id)}
        className="relative w-full block text-left p-[1.5px] transition shadow-sm cursor-pointer hover:brightness-[1.01] active:scale-[0.99]"
        style={{ clipPath: dogEarClip, backgroundColor: 'var(--nagi-warm)' }}
      >
        <div
          className="relative w-full pt-3 pb-3 pl-4 pr-3 space-y-2.5"
          style={{ clipPath: dogEarClip, backgroundColor: '#FFFFFF' }}
        >
          <svg width="18" height="18" viewBox="0 0 18 18" fill="none" className="absolute top-0 right-0 pointer-events-none" aria-hidden="true">
            <polygon points="0,0 18,18 0,18" fill="#E6EEF0" />
          </svg>
          <span className="absolute left-1 top-7 w-1.5 h-3.5 rounded-full" style={{ backgroundColor: 'var(--nagi-canvas-bg)' }} />
          <span className="absolute left-1 bottom-7 w-1.5 h-3.5 rounded-full" style={{ backgroundColor: 'var(--nagi-canvas-bg)' }} />

          <div className="relative h-[100px] rounded-lg overflow-hidden">
            <TaskKeyArtLayer questId={q.id} index={idx} mode={taskArtMode} />
            <span
              className="absolute top-2 left-2 text-[10px] font-bold tabular-nums px-1.5 py-0.5 rounded bg-white/88"
              style={{ color: 'var(--nagi-ink)' }}
            >
              {code}
            </span>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[14px] font-bold truncate" style={{ color: 'var(--nagi-ink)' }}>
                {title}
              </span>
              <div className="shrink-0 flex items-center gap-1.5">
                {rewardText && (
                  <span className="text-[12px] font-bold tabular-nums" style={{ color: 'var(--nagi-warm)' }}>
                    {rewardText}
                  </span>
                )}
                <span className="text-[14px] font-bold" style={{ color: 'var(--nagi-accent)' }}>
                  ›
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <div className="flex-1 h-1.5 rounded-full bg-slate-900/8 overflow-hidden">
                <div
                  className="h-full rounded-full transition-all"
                  style={{ width: `${snap.pct}%`, backgroundColor: 'var(--nagi-warm)' }}
                />
              </div>
              <span className="text-[11px] font-medium tabular-nums shrink-0" style={{ color: 'var(--nagi-ink-muted)' }}>
                {snap.current}/{snap.target}
              </span>
            </div>
          </div>
        </div>
      </button>
    );
  };

  const unlockedSet = new Set(state.unlockedAchievements ?? []);
  const summaryCode = buildPlaytestSummaryCode(state);

  const handleCopySummary = () => {
    try {
      void navigator.clipboard?.writeText(summaryCode);
    } catch {
      // Ignore clipboard failures in headless/sandboxed views
    }
    onPushToast?.('已複製測試摘要碼');
  };

  const renderPlaytestCard = () => (
    <div
      className="rounded-2xl p-3 border space-y-2"
      style={{
        backgroundColor: 'rgba(255, 255, 255, 0.86)',
        borderColor: 'rgba(255, 255, 255, 0.96)',
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-bold" style={{ color: 'var(--nagi-ink-secondary)' }}>
          測試摘要碼
        </span>
        <span className="text-[10px] font-semibold tabular-nums" style={{ color: 'var(--nagi-ink-muted)' }}>
          {unlockedSet.size}/{ACHIEVEMENT_CATALOG.length} 錦旗
        </span>
      </div>
      <div
        data-playtest-code={summaryCode}
        className="px-2.5 py-1.5 rounded-xl font-mono text-[10px] font-bold break-all border border-white"
        style={{
          backgroundColor: 'rgba(235, 242, 246, 0.72)',
          color: 'var(--nagi-ink)',
        }}
      >
        {summaryCode}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          data-copy-playtest-code="true"
          onClick={handleCopySummary}
          className="py-1.5 rounded-xl text-[11.5px] font-bold text-white cursor-pointer transition active:scale-95 shadow-xs"
          style={{ backgroundColor: 'var(--nagi-accent)' }}
        >
          複製碼
        </button>
        <a
          href={ALPHA_FEEDBACK_FORM_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="py-1.5 rounded-xl text-[11.5px] font-bold text-center border transition active:scale-95 no-underline"
          style={{
            backgroundColor: 'rgba(255, 255, 255, 0.94)',
            borderColor: 'rgba(69, 104, 114, 0.18)',
            color: 'var(--nagi-ink)',
          }}
        >
          回饋表
        </a>
      </div>
    </div>
  );

  // OVERVIEW LIST (Zero Finished Quests, Clean Bullet-Point Side Goals + Pennant Wall)
  return (
    <div className="h-full overflow-y-auto nagi-scroll px-3.5 pt-2 pb-5 space-y-3.5">
      <div className="flex items-center justify-between gap-2">
        <SlidingSegmentedTabs
          size="sm"
          tabs={[
            { id: 'goals', label: '目標' },
            { id: 'pennants', label: '錦旗' },
          ]}
          active={subTab}
          onChange={setSubTab}
        />
        <span className="text-[11px] font-bold tabular-nums" style={{ color: 'var(--nagi-ink-muted)' }}>
          {subTab === 'goals'
            ? `${completedMainCount}/${milestones.length}`
            : `${unlockedSet.size}/${ACHIEVEMENT_CATALOG.length}`}
        </span>
      </div>

      {subTab === 'pennants' ? (
        <div className="space-y-3" data-pennant-wall="true">
          <div className="grid grid-cols-2 gap-2.5">
            {ACHIEVEMENT_CATALOG.map((ach) => {
              const unlocked = unlockedSet.has(ach.id);
              const chamfer = 'polygon(10px 0, calc(100% - 10px) 0, 100% 10px, 100% 100%, 0 100%, 0 10px)';
              return (
                <div
                  key={ach.id}
                  data-achievement-card={ach.id}
                  data-unlocked={unlocked ? 'true' : 'false'}
                  className="p-[1.5px] shadow-xs transition-opacity"
                  style={{
                    clipPath: chamfer,
                    backgroundColor: unlocked ? 'var(--nagi-warm)' : 'rgba(148, 163, 184, 0.35)',
                    opacity: unlocked ? 1 : 0.72,
                  }}
                >
                  <div
                    className="px-2.5 py-2.5 flex flex-col items-center text-center gap-1.5"
                    style={{
                      clipPath: chamfer,
                      background: unlocked
                        ? 'linear-gradient(165deg, #FFFFFF 0%, #FBF6EE 100%)'
                        : 'linear-gradient(165deg, #F8FAFB 0%, #EFF3F5 100%)',
                    }}
                  >
                    <AchievementPennantBadgeSvg
                      theme={ach.badgeTheme}
                      iconKind={ach.iconKind}
                      unlocked={unlocked}
                      size={44}
                    />
                    <div
                      className="text-[12.5px] font-extrabold truncate max-w-full"
                      style={{ color: unlocked ? 'var(--nagi-ink)' : 'var(--nagi-ink-muted)' }}
                    >
                      {ach.title}
                    </div>
                    <span
                      className="px-2 py-0.5 rounded-full text-[10px] font-bold tabular-nums"
                      style={{
                        backgroundColor: unlocked ? 'var(--nagi-card-mint)' : 'rgba(24, 34, 50, 0.06)',
                        color: unlocked ? 'var(--nagi-positive)' : 'var(--nagi-ink-muted)',
                      }}
                    >
                      {unlocked ? '✓' : ach.metricText(state)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
          {renderPlaytestCard()}
        </div>
      ) : (
        <>
          <div className="flex items-center justify-between px-0.5">
            <span className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--nagi-warm)' }}>
              主線目標
            </span>
            <div className="flex items-center gap-1.5">
              {milestoneSnaps.map((m) => (
                <span
                  key={m.q.id}
                  className="rounded-full transition-all"
                  style={{
                    width: m.q.id === activeMainEntry.q.id ? '14px' : '6px',
                    height: '6px',
                    backgroundColor: m.snap.done
                      ? 'var(--nagi-positive)'
                      : m.q.id === activeMainEntry.q.id
                        ? 'var(--nagi-warm)'
                        : 'rgba(24,34,50,0.16)',
                  }}
                />
              ))}
              <span className="ml-1 text-[11px] font-medium tabular-nums" style={{ color: 'var(--nagi-ink-muted)' }}>
                {completedMainCount}/{milestones.length}
              </span>
            </div>
          </div>

          {renderPrimaryHeroCard(activeMainEntry.q, activeMainEntry.idx, activeMainEntry.snap)}

          {sideGoalSnaps.length > 0 && (
            <div className="space-y-1.5 pt-1">
              <div className="px-0.5 text-[11px] font-semibold" style={{ color: 'var(--nagi-ink-muted)' }}>
                支線目標
              </div>

              <div
                className="rounded-2xl border divide-y divide-slate-900/6 overflow-hidden"
                style={{
                  backgroundColor: 'rgba(255,255,255,0.78)',
                  borderColor: 'rgba(255,255,255,0.95)',
                }}
              >
                {sideGoalSnaps.map(({ q, snap }) => {
                  const title = getConciseQuestTitle(q.id, q.label);
                  const pts = getQuestPoints(q, snap);
                  return (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => onSelectQuest(q.id)}
                      className="w-full px-3.5 py-3 flex items-start justify-between gap-2.5 text-left cursor-pointer hover:bg-white/80 transition"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center gap-2">
                          <span
                            className="w-1.5 h-1.5 rounded-full shrink-0"
                            style={{ backgroundColor: 'var(--nagi-accent)' }}
                          />
                          <span className="text-[13px] font-medium truncate" style={{ color: 'var(--nagi-ink-secondary)' }}>
                            {title}
                          </span>
                        </div>
                        <div className="pl-3.5 text-[11px] truncate" style={{ color: 'var(--nagi-ink-muted)' }}>
                          • {pts[0]?.label}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0 pt-0.5">
                        <div className="w-10 h-1 rounded-full bg-slate-900/10 overflow-hidden">
                          <div
                            className="h-full rounded-full"
                            style={{ width: `${snap.pct}%`, backgroundColor: 'var(--nagi-accent)' }}
                          />
                        </div>
                        <span className="text-[11px] font-medium tabular-nums" style={{ color: 'var(--nagi-ink-muted)' }}>
                          {snap.current}/{snap.target}
                        </span>
                        <span className="text-[13px] font-bold" style={{ color: 'var(--nagi-ink-muted)' }}>
                          ›
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {renderPlaytestCard()}
        </>
      )}
    </div>
  );
}

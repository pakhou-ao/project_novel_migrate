import { useEffect, useMemo, useState, type ReactElement } from 'react';
import type { GameAction, GameState } from '../../core/types.ts';
import { playCheckSuccessSfx } from '../audio/rewardSfx.ts';
import { loadSkipMiniGames } from '../phone/SettingsStylizedPanel.tsx';
import { CloseIcon } from '../primitives/VectorIcons.tsx';

export type ActionStageMode =
  | 'aroma_blend'
  | 'blind_recipe'
  | 'dream_flashback'
  | 'street_banter';

export interface ActionStagePayload {
  mode: ActionStageMode;
  title: string;
  hotspotId?: string;
  venueId?: string;
  npcId?: string;
  bonusLabel?: string;
  onCompleteAction?: GameAction;
}

interface StageOptionCard {
  id: string;
  label: string;
  tint: string;
  ink: string;
}

const AROMA_NOTES: readonly StageOptionCard[] = [
  { id: 'bergamot', label: '佛手柑', tint: '#FBE8C8', ink: '#8C5A1E' },
  { id: 'cedar', label: '冷杉木', tint: '#D7F1E8', ink: '#256B54' },
  { id: 'whitetea', label: '白茶葉', tint: '#DFF2F7', ink: '#2A6B7D' },
  { id: 'agarwood', label: '溫沉香', tint: '#EFE5F7', ink: '#604580' },
];

const RECIPE_INGREDIENTS: readonly StageOptionCard[] = [
  { id: 'genmai', label: '焙玄米', tint: '#FBF0DA', ink: '#865A22' },
  { id: 'hojicha', label: '炭焙茶', tint: '#E4EFE4', ink: '#2F6B48' },
  { id: 'ginger', label: '暖生薑', tint: '#FCE5E2', ink: '#943F3B' },
  { id: 'yuzu', label: '青柚皮', tint: '#FFF4C8', ink: '#85661B' },
];

const DREAM_SHARDS: readonly StageOptionCard[] = [
  { id: 'shard_1', label: '調香微光', tint: '#E2F1FA', ink: '#2E6280' },
  { id: 'shard_2', label: '深夜承諾', tint: '#F3E8FA', ink: '#61417D' },
  { id: 'shard_3', label: '溫柔輪廓', tint: '#FDE8ED', ink: '#8C4053' },
];

const BANTER_ROUNDS: ReadonlyArray<{
  prompt: string;
  choices: readonly StageOptionCard[];
}> = [
  {
    prompt: '「這條巷子今天倒是挺安靜的嘛。」',
    choices: [
      { id: 'b1_smile', label: '微笑應聲', tint: '#E1F6EE', ink: '#236E52' },
      { id: 'b1_chat', label: '順勢接話', tint: '#E0F2F7', ink: '#2A6A7C' },
      { id: 'b1_tease', label: '輕聲反問', tint: '#FCE9EC', ink: '#94434E' },
    ],
  },
  {
    prompt: '「剛才在櫃台挑的那支香，味道還滿特別。」',
    choices: [
      { id: 'b2_invite', label: '邀約試香', tint: '#FBF0DA', ink: '#84571F' },
      { id: 'b2_calm', label: '從容點頭', tint: '#E0F2F7', ink: '#2A6A7C' },
      { id: 'b2_banter', label: '打趣回應', tint: '#FCE9EC', ink: '#94434E' },
    ],
  },
  {
    prompt: '「下回有空再多聊幾句吧。」',
    choices: [
      { id: 'b3_agree', label: '爽快約定', tint: '#E1F6EE', ink: '#236E52' },
      { id: 'b3_bow', label: '目送致意', tint: '#EFEAF8', ink: '#5C4682' },
      { id: 'b3_wink', label: '留個懸念', tint: '#FCE9EC', ink: '#94434E' },
    ],
  },
];

const MODE_META: Record<
  ActionStageMode,
  { badge: string; accent: string; gradient: string; rewardText: string }
> = {
  aroma_blend: {
    badge: '精油調配',
    accent: '#4899AE',
    gradient: 'linear-gradient(135deg, #ECFAFC 0%, #FFFDF9 100%)',
    rewardText: '調香專注 · 下次調理增益',
  },
  blind_recipe: {
    badge: '盲食譜',
    accent: '#D68E45',
    gradient: 'linear-gradient(135deg, #FFF7E9 0%, #FFFDF9 100%)',
    rewardText: '暖胃茶點 · 舒緩恢復',
  },
  dream_flashback: {
    badge: '夢境閃回',
    accent: '#7D6EB0',
    gradient: 'linear-gradient(135deg, #F3EEFB 0%, #FFFDF9 100%)',
    rewardText: '記憶迴響 · 平靜沉澱',
  },
  street_banter: {
    badge: '街區過招',
    accent: '#3F9B7B',
    gradient: 'linear-gradient(135deg, #EAF9F3 0%, #FFFDF9 100%)',
    rewardText: '談吐應變 · 氣場提升',
  },
};

/**
 * Pluggable 2D Interactive Object Mini-Game Stage (`原 #30`):
 * ① Essential Oil Blending (`精油調配`)
 * ② Blind Recipe Cooking (`盲食譜`)
 * ③ Dream Flashback (`夢境閃回`)
 * ④ Street Banter (`街區過招`)
 * Includes `快速完成` mastery button & automatic `skipMiniGames` bypass.
 */
export function InteractiveObjectStageModal({
  payload,
  state: _state,
  onDispatch,
  onClose,
}: {
  payload: ActionStagePayload;
  state: GameState;
  onDispatch: (action: GameAction) => void;
  onClose: () => void;
}): ReactElement | null {
  const [pickedIds, setPickedIds] = useState<string[]>([]);
  const [banterStep, setBanterStep] = useState<number>(0);
  const [completed, setCompleted] = useState<boolean>(false);

  const finalizeStage = () => {
    if (completed) return;
    setCompleted(true);
    playCheckSuccessSfx();
    if (payload.onCompleteAction) {
      onDispatch(payload.onCompleteAction);
    }
    onClose();
  };

  useEffect(() => {
    if (loadSkipMiniGames()) {
      if (payload.onCompleteAction) {
        onDispatch(payload.onCompleteAction);
      }
      playCheckSuccessSfx();
      onClose();
    }
    // Run once on mount for bypass setting
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const meta = MODE_META[payload.mode];
  const targetSteps = 3;
  const currentSteps =
    payload.mode === 'street_banter' ? banterStep : pickedIds.length;
  const progressPct = Math.min(100, Math.round((currentSteps / targetSteps) * 100));

  const optionCards = useMemo(() => {
    if (payload.mode === 'aroma_blend') return AROMA_NOTES;
    if (payload.mode === 'blind_recipe') return RECIPE_INGREDIENTS;
    if (payload.mode === 'dream_flashback') return DREAM_SHARDS;
    return BANTER_ROUNDS[Math.min(banterStep, BANTER_ROUNDS.length - 1)].choices;
  }, [payload.mode, banterStep]);

  const handlePickOption = (optId: string) => {
    if (completed) return;
    if (payload.mode === 'street_banter') {
      const nextStep = banterStep + 1;
      setBanterStep(nextStep);
      if (nextStep >= BANTER_ROUNDS.length) {
        window.setTimeout(finalizeStage, 260);
      }
      return;
    }

    if (pickedIds.includes(optId) && payload.mode === 'dream_flashback') return;
    const next = [...pickedIds, optId].slice(0, targetSteps);
    setPickedIds(next);
    if (next.length >= targetSteps) {
      window.setTimeout(finalizeStage, 280);
    }
  };

  if (loadSkipMiniGames()) {
    return null;
  }

  return (
    <div
      className="absolute inset-0 z-50 flex items-center justify-center p-4 pointer-events-auto"
      style={{
        backgroundColor: 'rgba(30, 46, 56, 0.28)',
        backdropFilter: 'blur(6px)',
        WebkitBackdropFilter: 'blur(6px)',
      }}
      onClick={(e) => {
        e.stopPropagation();
        onClose();
      }}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="nagi-pop-in w-full max-w-[336px] rounded-[24px] border-2 border-white p-4 shadow-2xl space-y-3"
        style={{
          background: meta.gradient,
          boxShadow: '0 22px 48px rgba(30, 46, 56, 0.24)',
        }}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className="px-2.5 py-0.5 rounded-full text-[11px] font-extrabold text-white shrink-0"
              style={{ backgroundColor: meta.accent }}
            >
              {meta.badge}
            </span>
            <h3
              className="text-[14.5px] font-extrabold truncate m-0"
              style={{ color: 'var(--nagi-ink)' }}
            >
              {payload.title}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="關閉"
            className="w-7 h-7 rounded-full flex items-center justify-center bg-white/80 hover:bg-white cursor-pointer transition"
            style={{ color: 'var(--nagi-ink-muted)' }}
          >
            <CloseIcon size={13} />
          </button>
        </div>

        {/* Visual 2D Stage SVG Centerpiece */}
        <div
          className="relative h-[126px] rounded-[18px] border border-white/95 flex flex-col items-center justify-center px-3 overflow-hidden"
          style={{
            background: 'linear-gradient(180deg, rgba(255,255,255,0.88) 0%, rgba(242,248,250,0.75) 100%)',
          }}
        >
          {payload.mode === 'aroma_blend' && (
            <svg width="78" height="78" viewBox="0 0 80 80" fill="none" aria-hidden="true">
              <path
                d="M32 14h16v10l14 28a10 10 0 0 1-8.9 14.5H26.9A10 10 0 0 1 18 52l14-28V14Z"
                fill="#FFFFFF"
                stroke={meta.accent}
                strokeWidth="2.6"
                strokeLinejoin="round"
              />
              <path
                d={
                  currentSteps >= 3
                    ? 'M22 44h36l4 9a7 7 0 0 1-6.3 10H24.3A7 7 0 0 1 18 53l4-9Z'
                    : currentSteps === 2
                      ? 'M20 49h40l2 4a7 7 0 0 1-6.3 10H24.3A7 7 0 0 1 18 53l2-4Z'
                      : currentSteps === 1
                        ? 'M19 54h42a7 7 0 0 1-6.3 9H25.3A7 7 0 0 1 19 54Z'
                        : 'M26 61h28'
                }
                fill={currentSteps >= 3 ? '#F5C787' : currentSteps >= 1 ? '#76C9DA' : 'none'}
                opacity="0.82"
              />
              <rect x="29" y="10" width="22" height="5" rx="2.5" fill={meta.accent} />
            </svg>
          )}

          {payload.mode === 'blind_recipe' && (
            <svg width="84" height="76" viewBox="0 0 84 76" fill="none" aria-hidden="true">
              <path d="M16 36h52a24 24 0 0 1-48 0Z" fill="#FFF4E0" stroke="#D68E45" strokeWidth="2.5" />
              <rect x="28" y="58" width="28" height="5" rx="2.5" fill="#D68E45" />
              <circle cx="32" cy="30" r={currentSteps >= 1 ? 5 : 2} fill="#88C8A2" opacity={currentSteps >= 1 ? 0.9 : 0.25} />
              <circle cx="43" cy="27" r={currentSteps >= 2 ? 5.5 : 2} fill="#F2B272" opacity={currentSteps >= 2 ? 0.9 : 0.25} />
              <circle cx="53" cy="31" r={currentSteps >= 3 ? 4.8 : 2} fill="#E88490" opacity={currentSteps >= 3 ? 0.9 : 0.25} />
            </svg>
          )}

          {payload.mode === 'dream_flashback' && (
            <svg width="96" height="76" viewBox="0 0 96 76" fill="none" aria-hidden="true">
              <polygon
                points="24,14 34,36 24,58 14,36"
                fill={currentSteps >= 1 ? '#7FD0E2' : '#E2EAEF'}
                stroke="#FFFFFF"
                strokeWidth="2"
              />
              <polygon
                points="48,10 60,36 48,62 36,36"
                fill={currentSteps >= 2 ? '#B59CE2' : '#E2EAEF'}
                stroke="#FFFFFF"
                strokeWidth="2"
              />
              <polygon
                points="72,14 82,36 72,58 62,36"
                fill={currentSteps >= 3 ? '#F4A9B8' : '#E2EAEF'}
                stroke="#FFFFFF"
                strokeWidth="2"
              />
            </svg>
          )}

          {payload.mode === 'street_banter' && (
            <div className="text-center space-y-1.5 px-2">
              <div className="text-[11px] font-bold" style={{ color: meta.accent }}>
                回合 {Math.min(targetSteps, banterStep + 1)} / {targetSteps}
              </div>
              <p className="text-[13px] font-bold leading-snug m-0" style={{ color: 'var(--nagi-ink)' }}>
                {BANTER_ROUNDS[Math.min(banterStep, BANTER_ROUNDS.length - 1)].prompt}
              </p>
            </div>
          )}

          <div className="absolute bottom-2 inset-x-3 flex items-center gap-2">
            <div className="flex-1 h-1.5 rounded-full bg-slate-900/10 overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{ width: `${progressPct}%`, backgroundColor: meta.accent }}
              />
            </div>
            <span className="text-[10.5px] font-extrabold tabular-nums" style={{ color: meta.accent }}>
              {currentSteps}/{targetSteps}
            </span>
          </div>
        </div>

        {/* Interactive Option Chips */}
        <div className={`grid gap-2 ${optionCards.length === 4 ? 'grid-cols-2' : 'grid-cols-3'}`}>
          {optionCards.map((opt) => {
            const isPicked = pickedIds.includes(opt.id);
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => handlePickOption(opt.id)}
                className="h-9 px-2.5 rounded-2xl border border-white font-extrabold text-[12px] cursor-pointer transition-transform hover:scale-[1.02] active:scale-[0.97] shadow-xs"
                style={{
                  backgroundColor: isPicked ? meta.accent : opt.tint,
                  color: isPicked ? '#FFFFFF' : opt.ink,
                }}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        {/* Footer: Reward Hint + Mastery Quick-Complete Button (<= 4 CJK chars) */}
        <div className="flex items-center justify-between gap-2 pt-1">
          <span className="text-[11px] font-bold truncate" style={{ color: 'var(--nagi-ink-secondary)' }}>
            {payload.bonusLabel ?? meta.rewardText}
          </span>
          <button
            type="button"
            onClick={finalizeStage}
            className="h-8 px-3.5 rounded-full text-[12px] font-extrabold text-white cursor-pointer transition hover:brightness-105 active:scale-95 shrink-0"
            style={{
              background: `linear-gradient(135deg, ${meta.accent} 0%, #3E7F91 100%)`,
              boxShadow: '0 6px 14px rgba(43, 58, 66, 0.14)',
            }}
          >
            快速完成
          </button>
        </div>
      </div>
    </div>
  );
}

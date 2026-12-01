import { useEffect, useId, useState, type ReactElement } from 'react';
import type {
  GameAction,
  GameState,
  RegistryBundle,
  ScheduledAppointment,
} from '../../core/types.ts';
import {
  getCityMapL0PlaceholderUrl,
  getConciseItemTitle,
  getItemPlaceholderUrl,
  getRoomPlaceholderUrl,
  getVnCyclesBgPlaceholderUrl,
  type DebugPlaceholderSlot,
} from '../assets/assetResolver.ts';
import { playChibiGreeting } from '../audio/voiceCuePlayer.ts';
import { BUILD_PROP_URLS } from '../build/generatedBuildModeAssets.ts';
import { CharacterHeadAvatar } from '../primitives/GlassPrimitives.tsx';
import { InzoiQuickItemStrip } from '../primitives/StudioItemShowcase.tsx';
import {
  ChevronLeftIcon,
  CloseIcon,
  NeedGlyphSvg,
} from '../primitives/VectorIcons.tsx';
import type { VenueNpcTrigger } from '../stage/VenueActionAndShopHud.tsx';
import { PROTAG_EXPR_BLINK_URL, PROTAG_EXPR_NORMAL_URL } from './chibi/chibiRigAssets.ts';
import { PROP_SPRITE_URLS } from './generatedBakedUrls.ts';
import {
  InteractiveObjectStageModal,
  type ActionStagePayload,
} from './InteractiveObjectStageModal.tsx';
import type {
  FurnitureActionItem,
  FurnitureIconKind,
  FurnitureRewardChip,
  FurnitureRewardIcon,
  ResolvedFurnitureHotspot,
} from './roomFurnitureHotspots.ts';

function clampNum(v: number, minB: number, maxB: number, deadzone = 0.001): number {
  if (minB >= maxB) return minB;
  if (Math.abs(v - minB) < deadzone) return minB;
  if (Math.abs(v - maxB) < deadzone) return maxB;
  return Math.max(minB, Math.min(maxB, v));
}

export function FurniturePinIconSvg({
  kind,
  size = 15,
}: {
  kind: FurnitureIconKind;
  size?: number;
}): ReactElement {
  switch (kind) {
    case 'treatment_bed':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M4 13h16v4H4z" fill="currentColor" opacity="0.22" />
          <path d="M4 13h16M5 17v3M19 17v3M6 10.5h4.5a1.5 1.5 0 0 1 1.5 1.5v1H4.5v-1A1.5 1.5 0 0 1 6 10.5Z" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'sleep_bed':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M16.8 14.5a5.5 5.5 0 0 1-7-7 5.8 5.8 0 1 0 7 7Z" fill="currentColor" opacity="0.88" />
          <circle cx="17.5" cy="6.5" r="1.2" fill="currentColor" />
        </svg>
      );
    case 'bath':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M4.5 13h15v1.8a5.2 5.2 0 0 1-5.2 5.2H9.7a5.2 5.2 0 0 1-5.2-5.2V13Z" stroke="currentColor" strokeWidth="1.9" fill="currentColor" fillOpacity="0.16" />
          <path d="M8.5 5.5c-.7.9-.7 1.8 0 2.7M12 4.8c-.7.9-.7 1.8 0 2.7M15.5 5.5c-.7.9-.7 1.8 0 2.7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );
    case 'tea_bar':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M5.5 9.5h10v4.5a4.5 4.5 0 0 1-4.5 4.5h-1a4.5 4.5 0 0 1-4.5-4.5V9.5Z" stroke="currentColor" strokeWidth="1.9" fill="currentColor" fillOpacity="0.14" />
          <path d="M15.5 11h2a1.7 1.7 0 0 1 0 3.4h-2M8.5 5.8l.4 1.6M12.2 5.8l.4 1.6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );
    case 'shop_shelf':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M6.2 9h11.6l-1 10.5H7.2L6.2 9Z" stroke="currentColor" strokeWidth="1.9" fill="currentColor" fillOpacity="0.14" strokeLinejoin="round" />
          <path d="M9.5 9V7.3a2.5 2.5 0 0 1 5 0V9" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
        </svg>
      );
    case 'study_desk':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M5 6.5a2 2 0 0 1 2-2h10v14.5H7a2 2 0 0 0-2 2V6.5Z" stroke="currentColor" strokeWidth="1.9" fill="currentColor" fillOpacity="0.14" strokeLinejoin="round" />
          <path d="M8.5 9h5.5M8.5 12.5h4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );
    case 'door_exit':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M6.5 19.5V5.5h8.5v14M13.5 12h6m0 0-2.3-2.3M19.5 12l-2.3 2.3" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
  }
}

function resolveAmbientChibiLine(
  displayName: string,
  venueId: string,
  hasCrossing: boolean,
  hasReadyAppt: boolean
): string {
  if (hasCrossing) {
    return '剛剛門口那位也預約在附近時段嗎，氣氛稍微有點尷尬了呢。';
  }
  if (hasReadyAppt) {
    return `${displayName}已經換好寬鬆浴衣了，隨時可以帶位去包廂裡調理。`;
  }
  if (venueId === 'canal_sento') {
    return '木頭湯氣比平常還暖，剛泡完肩頸鬆了不少，你怎麼也來了？';
  }
  if (venueId === 'ginza_boss_loft') {
    return '這張黑膠的鼓點聽著特別安神，忙完要不要也坐下來喝一杯？';
  }
  if (venueId === 'roastery_cafe') {
    return '今天這支手沖帶點柑橘尾韻，剛坐下來就看見你進門了。';
  }
  return '這會兒正好有空，要不要趁客人還沒到先聊幾句？';
}

interface TurnReplyOption {
  id: string;
  playerLine: string;
  npcFallback: string;
}

const CHIBI_TURN_SETS: ReadonlyArray<ReadonlyArray<TurnReplyOption>> = [
  [
    { id: 't1_a', playerLine: '最近工作會不會太累？', npcFallback: '還好，忙完這陣子就能喘口氣了。' },
    { id: 't1_b', playerLine: '今天店裡氣氛還習慣嗎？', npcFallback: '很安靜，進門就覺得肩膀鬆了一半。' },
    { id: 't1_c', playerLine: '待會要不要再多留一會？', npcFallback: '好啊，剛好我也想再坐一下。' },
  ],
  [
    { id: 't2_a', playerLine: '幫你倒杯熱茶暖暖胃吧', npcFallback: '謝啦，你這裡的茶喝起來特別順口。' },
    { id: 't2_b', playerLine: '下次有空再提前跟我約時間', npcFallback: '沒問題，我排班確定就傳訊息給你。' },
    { id: 't2_c', playerLine: '看你氣色比前幾天好多了', npcFallback: '真的嗎？大概是最近睡得比較沉。' },
  ],
];

type ChatAttitudeTone = 'warm' | 'professional' | 'teasing';

const ATTITUDE_CARDS: ReadonlyArray<{
  tone: ChatAttitudeTone;
  label: string;
  gradient: string;
  borderHex: string;
  inkHex: string;
}> = [
  {
    tone: 'warm',
    label: '友善閒聊',
    gradient: 'linear-gradient(135deg, #ECFDF5 0%, #D1FAE5 100%)',
    borderHex: 'rgba(52, 168, 124, 0.36)',
    inkHex: '#1D6B4F',
  },
  {
    tone: 'professional',
    label: '專業交流',
    gradient: 'linear-gradient(135deg, #ECFEFF 0%, #D5F3F6 100%)',
    borderHex: 'rgba(72, 153, 174, 0.36)',
    inkHex: '#236173',
  },
  {
    tone: 'teasing',
    label: '曖昧試探',
    gradient: 'linear-gradient(135deg, #FFF1F2 0%, #FFE4E6 100%)',
    borderHex: 'rgba(214, 96, 114, 0.36)',
    inkHex: '#9A3D4D',
  },
];

/**
 * Single-Hand Friendly inZOI Rounded-Rectangle Two-Tier Character Menu & Turn-by-Turn Short Chat (`原 #19`):
 * - Tier 1 (`menu`, tier=1): Rounded-rectangle card with `對話` / `贈禮` / `排程` / `調理` (+ `圓場應對` if overlap).
 * - Tier 2 (`menu`, tier=2): Linear-gradient attitude cards (`友善` / `專業` / `曖昧`) + deep VN chat shortcut.
 * - Stage `'chat'` | `'gift'`: Compact P2+ card showing 1 active NPC line + 1-tap replies or gift strip.
 */
export function ChibiInteractionCard({
  npc,
  allPresentNpcs,
  onSelectNpc,
  anchorSx,
  anchorSy,
  stageW,
  stageH,
  topOffsetPx,
  venueName: _venueName,
  state,
  registries,
  hasCrossing,
  activeWindowAppt,
  fallbackSlot,
  onDispatch,
  onStartNpcChat,
  onStartOverlapEvent,
  onJumpToMessages,
  onClose,
}: {
  npc: VenueNpcTrigger;
  allPresentNpcs: readonly VenueNpcTrigger[];
  onSelectNpc: (npc: VenueNpcTrigger) => void;
  anchorSx: number;
  anchorSy: number;
  stageW: number;
  stageH: number;
  topOffsetPx: number;
  venueName?: string;
  state: GameState;
  registries: RegistryBundle;
  hasCrossing: boolean;
  activeWindowAppt: ScheduledAppointment | null;
  fallbackSlot: DebugPlaceholderSlot;
  onDispatch: (action: GameAction) => void;
  onStartNpcChat: (npc: VenueNpcTrigger) => void;
  onStartOverlapEvent: (npc: VenueNpcTrigger) => void;
  onJumpToMessages: () => void;
  onClose: () => void;
}): ReactElement {
  const [stage, setStage] = useState<'menu' | 'chat' | 'gift'>('menu');
  const [menuTier, setMenuTier] = useState<1 | 2>(1);
  const [chatTone, setChatTone] = useState<ChatAttitudeTone>('warm');
  const [activeNpcLine, setActiveNpcLine] = useState<string>('');
  const [lineNonce, setLineNonce] = useState<number>(0);
  const [turnIndex, setTurnIndex] = useState<number>(0);
  const [chatTurns, setChatTurns] = useState<number>(0);
  const [isWaitingReply, setIsWaitingReply] = useState<boolean>(false);
  const [hasDispatchedChat, setHasDispatchedChat] = useState<boolean>(false);
  const [giftThankText, setGiftThankText] = useState<string | null>(null);

  const initialAmbient = resolveAmbientChibiLine(
    npc.displayName || fallbackSlot.displayName,
    state.location.venueId,
    hasCrossing,
    Boolean(activeWindowAppt)
  );

  useEffect(() => {
    setStage('menu');
    setMenuTier(1);
    setChatTone('warm');
    setActiveNpcLine(initialAmbient);
    setLineNonce((n) => n + 1);
    setTurnIndex(0);
    setChatTurns(0);
    setIsWaitingReply(false);
    setHasDispatchedChat(false);
    setGiftThankText(null);
  }, [npc.npcId, state.location.venueId, initialAmbient]);

  const ownedGifts = registries.gameplay.items.catalog.filter(
    (it) => it.category === 'gift' && (state.inventory[it.id] ?? 0) > 0
  );

  const handleEnterToneChat = (tone: ChatAttitudeTone) => {
    setChatTone(tone);
    setStage('chat');
    playChibiGreeting(npc.npcId, tone);
  };

  const handlePickReply = (opt: TurnReplyOption) => {
    if (isWaitingReply) return;
    setIsWaitingReply(true);
    const nextTurns = chatTurns + 1;
    setChatTurns(nextTurns);

    if (!hasDispatchedChat) {
      const pres = state.npcPresence[npc.npcId];
      if (pres && pres.venueId === state.location.venueId) {
        onDispatch({ type: 'CHAT_WITH_NPC', npcId: npc.npcId, depth: 'quick', tone: chatTone });
      }
      setHasDispatchedChat(true);
    }

    window.setTimeout(() => {
      setActiveNpcLine(opt.npcFallback);
      setLineNonce((n) => n + 1);
      setTurnIndex((i) => (i + 1) % CHIBI_TURN_SETS.length);
      setIsWaitingReply(false);
    }, 240);
  };

  const handleDismissCard = () => {
    if (chatTurns > 0 && state.npcs[npc.npcId]) {
      const toneLabel =
        chatTone === 'professional' ? '專業交流' : chatTone === 'teasing' ? '輕鬆試探' : '友善閒聊';
      onDispatch({
        type: 'RECORD_FREE_CHAT_SUMMARY',
        npcId: npc.npcId,
        summary: `${toneLabel}（${activeNpcLine.slice(0, 22)}）`,
        turns: chatTurns,
      });
    }
    onClose();
  };

  const cardW = stage === 'menu' ? clampNum(stageW - 28, 224, 248) : clampNum(stageW - 24, 244, 278);
  const minLeft = 12;
  const maxLeft = Math.max(minLeft, stageW - cardW - 12);
  const cardLeft = clampNum(anchorSx - cardW * 0.5, minLeft, maxLeft);

  const estHeight =
    stage === 'menu'
      ? (menuTier === 2 ? 228 : hasCrossing ? 204 : 164)
      : stage === 'gift'
        ? 196
        : 238;
  const preferredBottom = anchorSy - 14;
  const minTop = topOffsetPx + 40;
  const maxBottom = stageH - 84;
  const placeBelow = preferredBottom - estHeight < minTop;
  const cardTop = placeBelow
    ? clampNum(anchorSy + 18, minTop, Math.max(minTop, maxBottom - estHeight))
    : clampNum(preferredBottom - estHeight, minTop, Math.max(minTop, maxBottom - estHeight));

  const tailOffsetX = clampNum(anchorSx - cardLeft, 26, cardW - 26);
  const replyChoices = CHIBI_TURN_SETS[turnIndex] ?? CHIBI_TURN_SETS[0];

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      className="nagi-polaroid-morph absolute z-30 pointer-events-auto"
      style={{
        left: cardLeft,
        top: cardTop,
        width: cardW,
      }}
    >
      <div
        className="relative rounded-[22px] overflow-hidden border shadow-2xl"
        style={{
          background:
            'linear-gradient(170deg, rgba(255,255,255,0.97) 0%, rgba(246,250,251,0.95) 100%)',
          backdropFilter: 'blur(20px)',
          WebkitBackdropFilter: 'blur(20px)',
          borderColor: 'rgba(255,255,255,0.98)',
          boxShadow: '0 18px 42px rgba(24, 34, 50, 0.22), 0 0 0 1px rgba(69,104,114,0.14)',
        }}
      >
        <div className="relative p-3 space-y-2.5">
          {/* Header Row: Enlarged Head Avatar + Name + Multi-NPC Switch + Tier Back/Close */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              {stage === 'menu' && menuTier === 2 ? (
                <button
                  type="button"
                  onClick={() => setMenuTier(1)}
                  aria-label="上一層"
                  className="w-8 h-8 rounded-full flex items-center justify-center bg-white border border-slate-900/8 cursor-pointer transition hover:bg-slate-50 shrink-0"
                  style={{ color: 'var(--nagi-ink-secondary)' }}
                >
                  <ChevronLeftIcon size={15} />
                </button>
              ) : (
                <CharacterHeadAvatar
                  src={npc.tachiUrl}
                  alt={npc.displayName}
                  size={34}
                />
              )}
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-[14px] font-extrabold truncate" style={{ color: 'var(--nagi-ink)' }}>
                    {npc.displayName}
                  </span>
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{
                      backgroundColor: hasCrossing
                        ? 'var(--nagi-warm)'
                        : activeWindowAppt
                          ? 'var(--nagi-positive)'
                          : '#56ACC0',
                    }}
                  />
                </div>
                <div className="text-[10.5px] font-semibold truncate" style={{ color: 'var(--nagi-ink-muted)' }}>
                  {stage === 'gift'
                    ? '贈送隨身禮品'
                    : stage === 'menu' && menuTier === 2
                      ? '選擇交流氛圍'
                      : npc.activityLabel}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {allPresentNpcs.length > 1 && (
                <div className="flex items-center -space-x-1 mr-0.5">
                  {allPresentNpcs.map((cand) => {
                    const active = cand.npcId === npc.npcId;
                    return (
                      <button
                        key={cand.npcId}
                        type="button"
                        onClick={() => onSelectNpc(cand)}
                        title={cand.displayName}
                        className={`rounded-full cursor-pointer transition ${
                          active ? 'ring-2 ring-[#456872] scale-105 z-10' : 'opacity-70 hover:opacity-100'
                        }`}
                      >
                        <CharacterHeadAvatar src={cand.tachiUrl} alt={cand.displayName} size={24} />
                      </button>
                    );
                  })}
                </div>
              )}

              <button
                type="button"
                onClick={handleDismissCard}
                aria-label="關閉"
                className="w-7 h-7 rounded-full flex items-center justify-center hover:bg-slate-900/6 cursor-pointer"
                style={{ color: 'var(--nagi-ink-muted)' }}
              >
                <CloseIcon size={14} />
              </button>
            </div>
          </div>

          {stage === 'menu' && menuTier === 1 && (
            <div className="space-y-1.5">
              {hasCrossing && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onStartOverlapEvent(npc);
                  }}
                  className="w-full h-9 px-3 rounded-[14px] border border-white text-[12.5px] font-extrabold flex items-center justify-between cursor-pointer transition hover:brightness-[0.98] active:scale-[0.98]"
                  style={{
                    background: 'linear-gradient(135deg, #FFF5E4 0%, #FFE4BA 100%)',
                    color: '#8C5619',
                  }}
                >
                  <span>圓場應對</span>
                  <span aria-hidden="true">›</span>
                </button>
              )}

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    playChibiGreeting(npc.npcId, 'warm');
                    setMenuTier(2);
                  }}
                  className="h-10 px-3 rounded-[14px] border border-white text-[12.5px] font-extrabold flex items-center justify-between cursor-pointer transition hover:brightness-[0.98] active:scale-[0.98]"
                  style={{
                    background: 'linear-gradient(135deg, #E8F8FB 0%, #D2EFF5 100%)',
                    color: '#236173',
                  }}
                >
                  <span>對話</span>
                  <span aria-hidden="true">›</span>
                </button>

                <button
                  type="button"
                  onClick={() => setStage('gift')}
                  className="h-10 px-3 rounded-[14px] border border-white text-[12.5px] font-extrabold flex items-center justify-between cursor-pointer transition hover:brightness-[0.98] active:scale-[0.98]"
                  style={{
                    background: 'linear-gradient(135deg, #FFF6E8 0%, #FCE6C5 100%)',
                    color: '#8A581E',
                  }}
                >
                  <span>贈禮</span>
                  <span aria-hidden="true">›</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onJumpToMessages();
                  }}
                  className="h-10 px-3 rounded-[14px] border border-white text-[12.5px] font-extrabold flex items-center justify-between cursor-pointer transition hover:brightness-[0.98] active:scale-[0.98]"
                  style={{
                    background: 'linear-gradient(135deg, #F1F5F9 0%, #E4ECF2 100%)',
                    color: 'var(--nagi-ink-secondary)',
                  }}
                >
                  <span>排程</span>
                  <span aria-hidden="true">›</span>
                </button>

                <button
                  type="button"
                  disabled={!activeWindowAppt}
                  onClick={() => {
                    if (!activeWindowAppt) return;
                    onClose();
                    onDispatch({
                      type: 'START_APPOINTMENT_SESSION',
                      appointmentId: activeWindowAppt.appointmentId,
                      prepItemIds: [],
                    });
                  }}
                  className="h-10 px-3 rounded-[14px] border border-white text-[12.5px] font-extrabold flex items-center justify-between cursor-pointer transition hover:brightness-[0.98] active:scale-[0.98] disabled:opacity-45 disabled:saturate-50"
                  style={{
                    background: 'linear-gradient(135deg, #ECFDF5 0%, #D1FAE5 100%)',
                    color: '#1E6B52',
                  }}
                >
                  <span>調理</span>
                  <span aria-hidden="true">›</span>
                </button>
              </div>
            </div>
          )}

          {stage === 'menu' && menuTier === 2 && (
            <div className="nagi-tab-content-glide space-y-1.5" style={{ ['--nagi-tab-dir' as string]: '10px' }}>
              {ATTITUDE_CARDS.map((card) => (
                <button
                  key={card.tone}
                  type="button"
                  onClick={() => handleEnterToneChat(card.tone)}
                  className="w-full h-9 px-3 rounded-[14px] border text-[12.5px] font-extrabold flex items-center justify-between cursor-pointer transition hover:scale-[1.01] active:scale-[0.98]"
                  style={{
                    background: card.gradient,
                    borderColor: card.borderHex,
                    color: card.inkHex,
                  }}
                >
                  <span>{card.label}</span>
                  <span aria-hidden="true">›</span>
                </button>
              ))}

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onStartNpcChat(npc);
                }}
                className="w-full h-8 px-3 rounded-[12px] border border-slate-900/8 text-[11.5px] font-bold flex items-center justify-between cursor-pointer transition hover:bg-white active:scale-[0.98]"
                style={{
                  backgroundColor: 'rgba(255, 255, 255, 0.85)',
                  color: 'var(--nagi-ink-secondary)',
                }}
              >
                <span>深度對談</span>
                <span aria-hidden="true">›</span>
              </button>
            </div>
          )}

          {stage === 'gift' && (
            <div className="space-y-2">
              {giftThankText && (
                <div
                  className="rounded-2xl px-3 py-2 text-[12px] leading-relaxed"
                  style={{
                    backgroundColor: 'rgba(255, 255, 255, 0.85)',
                    border: '1px solid rgba(69, 104, 114, 0.12)',
                    color: 'var(--nagi-ink)',
                  }}
                >
                  {giftThankText}
                </div>
              )}
              <InzoiQuickItemStrip
                items={ownedGifts}
                getCountBadge={(g) => `×${state.inventory[g.id] ?? 0}`}
                actionLabel="贈送"
                emptyLabel="無禮品"
                onSelectOrToggle={(gift) => {
                  onDispatch({ type: 'GIFT_ITEM_TO_NPC', npcId: npc.npcId, itemId: gift.id });
                  setGiftThankText(`謝謝，這份${getConciseItemTitle(gift.id, gift.label)}我很喜歡。`);
                }}
              />
            </div>
          )}

          {stage === 'chat' && (
            <>
              {/* Single Active NPC Line (`他一句` — Only Showing Once, Zero History Stack) */}
              <div
                key={`npc_line_${lineNonce}`}
                className="nagi-tab-content-glide rounded-2xl px-3 py-2.5 text-[12.5px] leading-relaxed min-h-[46px] flex items-center"
                style={{
                  ['--nagi-tab-dir' as string]: '8px',
                  backgroundColor: 'rgba(255, 255, 255, 0.90)',
                  border: '1px solid rgba(69, 104, 114, 0.12)',
                  color: 'var(--nagi-ink)',
                }}
              >
                {isWaitingReply ? (
                  <span className="inline-flex items-center gap-1 py-0.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-slate-400 animate-bounce" style={{ animationDelay: '0ms' }} />
                    <span className="w-1.5 h-1.5 rounded-full bg-slate-400 animate-bounce" style={{ animationDelay: '120ms' }} />
                    <span className="w-1.5 h-1.5 rounded-full bg-slate-400 animate-bounce" style={{ animationDelay: '240ms' }} />
                  </span>
                ) : (
                  <span>{activeNpcLine}</span>
                )}
              </div>

              {/* Player 1-Tap Turn Replies (`你一句`) */}
              <div className="space-y-1.5">
                {replyChoices.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={isWaitingReply}
                    onClick={() => handlePickReply(opt)}
                    className="w-full px-3 py-1.5 rounded-full text-left text-[11.5px] font-bold border flex items-center justify-between gap-2 cursor-pointer transition hover:bg-white active:scale-[0.98] disabled:opacity-45"
                    style={{
                      backgroundColor: 'rgba(255, 255, 255, 0.84)',
                      borderColor: 'rgba(86, 172, 192, 0.28)',
                      color: 'var(--nagi-ink-secondary)',
                    }}
                  >
                    <span className="truncate">{opt.playerLine}</span>
                    <span className="text-[11px] opacity-65 shrink-0" style={{ color: 'var(--nagi-accent)' }}>
                      ›
                    </span>
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Speech Bubble Pointer Arrow toward Chibi */}
      <div
        aria-hidden="true"
        className="absolute w-3.5 h-3.5 rotate-45 border"
        style={{
          left: tailOffsetX - 7,
          ...(placeBelow
            ? {
                top: -6,
                backgroundColor: 'rgba(255,255,255,0.95)',
                borderColor: 'rgba(255,255,255,0.98) transparent transparent rgba(255,255,255,0.98)',
              }
            : {
                bottom: -6,
                backgroundColor: 'rgba(246,250,251,0.95)',
                borderColor: 'transparent rgba(69,104,114,0.14) rgba(69,104,114,0.14) transparent',
              }),
        }}
      />
    </div>
  );
}

const HEADER_THEMES: Readonly<
  Record<FurnitureIconKind, { readonly from: string; readonly to: string; readonly accent: string }>
> = {
  treatment_bed: { from: '#76C9DA', to: '#56ACC0', accent: '#C6EDF5' },
  sleep_bed: { from: '#89B4D4', to: '#6794B8', accent: '#CFE4F4' },
  bath: { from: '#75CFB2', to: '#53AF91', accent: '#C9F2E4' },
  tea_bar: { from: '#F5C787', to: '#E2A35E', accent: '#FFE9C8' },
  shop_shelf: { from: '#B8A2D4', to: '#9179B2', accent: '#E4D8F3' },
  study_desk: { from: '#80B7C4', to: '#5E97A6', accent: '#CDE8EE' },
  door_exit: { from: '#7BC8A9', to: '#58A788', accent: '#C9EFE0' },
};

function resolveFurnitureActionPhotoUrl(
  venueId: string,
  hotspot: ResolvedFurnitureHotspot,
  act: FurnitureActionItem
): string {
  if (act.kind === 'open_map') {
    return getCityMapL0PlaceholderUrl();
  }
  if (hotspot.iconKind === 'bath') {
    return venueId === 'canal_sento'
      ? getVnCyclesBgPlaceholderUrl('canal_sento', 'alt')
      : (getRoomPlaceholderUrl(hotspot.zoneId) ?? getVnCyclesBgPlaceholderUrl(venueId, 'raw'));
  }
  if (hotspot.iconKind === 'tea_bar' && (act.id.includes('cafe') || act.id.includes('meal'))) {
    return venueId === 'canal_sento'
      ? getVnCyclesBgPlaceholderUrl('canal_sento', 'raw')
      : getVnCyclesBgPlaceholderUrl('roastery_cafe', 'raw');
  }
  if (hotspot.iconKind === 'shop_shelf') {
    return venueId === 'spa_hq'
      ? (getRoomPlaceholderUrl('spa_hq__aroma_vault') ?? getVnCyclesBgPlaceholderUrl('aroma_boutique', 'raw'))
      : getVnCyclesBgPlaceholderUrl(venueId, 'raw');
  }
  return getRoomPlaceholderUrl(hotspot.zoneId) ?? getVnCyclesBgPlaceholderUrl(venueId, 'raw');
}

interface DirectNeedDeltaEntry {
  id: 'energy' | 'satiety' | 'hygiene' | 'composure';
  label: string;
  before: number;
  after: number;
  delta: number;
  baseHex: string;
  gainHex: string;
  deductHex: string;
}

function resolveFurniture3dSpriteUrl(
  iconKind: FurnitureIconKind,
  hotspotId: string
): string | null {
  if (hotspotId.includes('vip_bed')) {
    return PROP_SPRITE_URLS.f476_spa_vip_double_canopy_bed__y0__oat_hinoki?.colorUrl ?? null;
  }
  switch (iconKind) {
    case 'treatment_bed':
      return (
        PROP_SPRITE_URLS.f476_spa_vip_double_canopy_bed__y0__oat_hinoki?.colorUrl ??
        BUILD_PROP_URLS.f107_cashmere_throw_lounge_daybed__y0__oat_hinoki?.colorUrl ??
        null
      );
    case 'sleep_bed':
      return (
        BUILD_PROP_URLS.f107_cashmere_throw_lounge_daybed__y0__oat_hinoki?.colorUrl ??
        BUILD_PROP_URLS.f095_chesterfield_tufted_sofa_3seat__y0__oat_hinoki?.colorUrl ??
        null
      );
    case 'bath':
      return (
        PROP_SPRITE_URLS.f497_spa_hq_hinoki_double_onsen_pool__y270__onsen_stone?.colorUrl ??
        BUILD_PROP_URLS.f003_hinoki_cold_plunge_barrel__y0__onsen_stone?.colorUrl ??
        null
      );
    case 'tea_bar':
      return (
        PROP_SPRITE_URLS.f250_tea_ceremony_mizuya_tansu__y90__oat_hinoki?.colorUrl ??
        PROP_SPRITE_URLS.f242_irori_charcoal_kettle_table__y0__sage_atelier?.colorUrl ??
        null
      );
    case 'shop_shelf':
      return PROP_SPRITE_URLS.f252_hinoki_essential_oil_rack_wall__y90__sage_atelier?.colorUrl ?? null;
    case 'study_desk':
      return PROP_SPRITE_URLS.f438_boss_loft_vinyl_listening_console__y0__oat_hinoki?.colorUrl ?? null;
    case 'door_exit':
      return PROP_SPRITE_URLS.f121_izakaya_noren_ticket_counter__y270__sage_atelier?.colorUrl ?? null;
    default:
      return null;
  }
}

function resolveStagePayloadForHotspot(
  hotspot: ResolvedFurnitureHotspot,
  state: GameState
): ActionStagePayload | null {
  if (hotspot.iconKind === 'shop_shelf') {
    return {
      mode: 'aroma_blend',
      title: '精油調配',
      hotspotId: hotspot.id,
      venueId: state.location.venueId,
      bonusLabel: '調香專注 · 練習手法',
      onCompleteAction: { type: 'PERFORM_VENUE_FREE_ACTION' },
    };
  }
  if (hotspot.iconKind === 'tea_bar') {
    return {
      mode: 'blind_recipe',
      title: '盲食譜',
      hotspotId: hotspot.id,
      venueId: state.location.venueId,
      bonusLabel: '特調暖茶 · 舒緩片刻',
      onCompleteAction: { type: 'WAIT_MINUTES', minutes: 15 },
    };
  }
  if (hotspot.iconKind === 'sleep_bed') {
    return {
      mode: 'dream_flashback',
      title: '夢境閃回',
      hotspotId: hotspot.id,
      venueId: state.location.venueId,
      bonusLabel: '片刻小憩 · 回復定力',
      onCompleteAction: state.location.venueId === 'ginza_boss_loft' || state.location.venueId === 'spa_hq'
        ? { type: 'SHORT_NAP' }
        : { type: 'WAIT_MINUTES', minutes: 15 },
    };
  }
  if (hotspot.iconKind === 'door_exit') {
    return {
      mode: 'street_banter',
      title: '街區過招',
      hotspotId: hotspot.id,
      venueId: state.location.venueId,
      bonusLabel: '門口寒暄 · 累積氣場',
      onCompleteAction: { type: 'WAIT_MINUTES', minutes: 15 },
    };
  }
  return null;
}

function computeDirectActionNeedDeltas(
  act: FurnitureActionItem,
  state: GameState,
  registries: RegistryBundle
): DirectNeedDeltaEntry[] {
  const needsCfg = registries.gameplay.protagonistNeeds;
  const { needs } = state;
  const clampPct = (v: number) => clampNum(Math.round(v), 0, 100);
  const beforeMap = {
    energy: clampPct(needs.energy),
    satiety: clampPct(needs.satiety),
    hygiene: clampPct(needs.hygiene),
    composure: clampPct(100 - needs.tension),
  };
  const afterMap = { ...beforeMap };
  const a = act.action;

  if (a) {
    switch (a.type) {
      case 'EAT_MEAL':
        afterMap.satiety = clampPct(beforeMap.satiety + needsCfg.satiety.mealGain);
        break;
      case 'SHOWER_AT_LOFT':
        afterMap.hygiene = clampPct(needsCfg.hygiene.showerSetTo);
        afterMap.composure = clampPct(beforeMap.composure + needsCfg.tension.showerRelief);
        break;
      case 'SOAK_AT_SENTO':
        afterMap.hygiene = clampPct(needsCfg.hygiene.bathSetTo);
        afterMap.energy = clampPct(beforeMap.energy + 12);
        afterMap.composure = clampPct(beforeMap.composure + needsCfg.tension.bathRelief);
        break;
      case 'SOLO_UNWIND':
        afterMap.composure = clampPct(beforeMap.composure + needsCfg.tension.soloUnwindRelief);
        afterMap.hygiene = clampPct(beforeMap.hygiene - 12);
        break;
      case 'SCROLL_PHONE':
        afterMap.composure = clampPct(beforeMap.composure + 4);
        break;
      case 'PRACTICE_TECHNIQUE':
        afterMap.energy = clampPct(beforeMap.energy - 8);
        break;
      case 'SHORT_NAP':
        afterMap.energy = clampPct(beforeMap.energy + needsCfg.energy.shortNapGain);
        break;
      case 'SLEEP_AT_VENUE':
        afterMap.energy = 100;
        break;
      case 'PERFORM_VENUE_FREE_ACTION': {
        const curVenue = registries.venues.venues.find((v) => v.id === state.location.venueId);
        if (curVenue?.freeAction?.effect.includes('recover_focus')) {
          afterMap.composure = clampPct(beforeMap.composure + 8);
        }
        break;
      }
      case 'USE_CONSUMABLE_ITEM': {
        const item = registries.gameplay.items.catalog.find((it) => it.id === a.itemId);
        if (item?.effects) {
          if (item.effects.energyGain) afterMap.energy = clampPct(beforeMap.energy + item.effects.energyGain);
          if (item.effects.satietyGain) afterMap.satiety = clampPct(beforeMap.satiety + item.effects.satietyGain);
          if (item.effects.hygieneGain) afterMap.hygiene = clampPct(beforeMap.hygiene + item.effects.hygieneGain);
          if (item.effects.tensionDelta) afterMap.composure = clampPct(beforeMap.composure - item.effects.tensionDelta);
        }
        break;
      }
    }
  }

  const meta: ReadonlyArray<{
    id: DirectNeedDeltaEntry['id'];
    label: string;
    baseHex: string;
    gainHex: string;
    deductHex: string;
  }> = [
    { id: 'energy', label: '體力', baseHex: '#84D2EC', gainHex: '#38C988', deductHex: '#F06A78' },
    { id: 'satiety', label: '飽足', baseHex: '#F4C185', gainHex: '#38C988', deductHex: '#F06A78' },
    { id: 'hygiene', label: '整潔', baseHex: '#80D8B8', gainHex: '#38C988', deductHex: '#F06A78' },
    { id: 'composure', label: '定力', baseHex: '#C2B0EA', gainHex: '#38C988', deductHex: '#F06A78' },
  ];

  const out: DirectNeedDeltaEntry[] = [];
  for (const m of meta) {
    const before = beforeMap[m.id];
    const after = afterMap[m.id];
    const delta = after - before;
    if (Math.abs(delta) >= 1) {
      out.push({
        id: m.id,
        label: m.label,
        before,
        after,
        delta,
        baseHex: m.baseHex,
        gainHex: m.gainHex,
        deductHex: m.deductHex,
      });
    }
  }
  return out;
}

function ActionOptionPreviewGlyphs({
  act,
  deltas,
}: {
  act: FurnitureActionItem;
  deltas: DirectNeedDeltaEntry[];
}): ReactElement | null {
  if (deltas.length > 0) {
    return (
      <span className="flex items-center gap-1 shrink-0">
        {deltas.slice(0, 2).map((d) => {
          const isGain = d.delta > 0;
          return (
            <span
              key={d.id}
              className="w-[18px] h-[18px] rounded-full flex items-center justify-center"
              style={{
                backgroundColor: isGain ? 'rgba(56, 201, 136, 0.16)' : 'rgba(240, 106, 120, 0.16)',
                color: isGain ? '#238F62' : '#C84856',
              }}
            >
              <NeedGlyphSvg id={d.id === 'composure' ? 'tension' : d.id} iconSet="set_b" size={10} />
            </span>
          );
        })}
      </span>
    );
  }
  const hasXp = act.rewards?.some((r) => r.icon === 'xp');
  const hasBuff = act.rewards?.some((r) => r.icon === 'buff');
  if (hasXp || hasBuff || act.kind !== 'dispatch') {
    const kindIcon: FurnitureRewardIcon = hasXp ? 'xp' : hasBuff ? 'buff' : 'info';
    return (
      <span
        className="w-[18px] h-[18px] rounded-full flex items-center justify-center shrink-0"
        style={{ backgroundColor: 'rgba(184, 144, 102, 0.15)', color: '#9C6834' }}
      >
        <RewardBadgeIconSvg icon={kindIcon} />
      </span>
    );
  }
  return null;
}

function RewardBadgeIconSvg({ icon }: { icon?: FurnitureRewardIcon }): ReactElement | null {
  if (!icon) return null;
  if (icon === 'energy' || icon === 'satiety' || icon === 'hygiene' || icon === 'tension') {
    return <NeedGlyphSvg id={icon} size={10} />;
  }
  if (icon === 'xp') {
    return (
      <svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="m12 3.5 2.3 5.7 6.2.5-4.7 4 1.4 6-5.2-3.2-5.2 3.2 1.4-6-4.7-4 6.2-.5L12 3.5Z" />
      </svg>
    );
  }
  if (icon === 'buff') {
    return (
      <svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="m12 4 6.5 8-6.5 8L5.5 12 12 4Z" />
      </svg>
    );
  }
  return (
    <svg width="10" height="10" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="8" stroke="currentColor" strokeWidth="2.2" />
      <circle cx="12" cy="12" r="2.2" fill="currentColor" />
    </svg>
  );
}

function ActionCardCornerSticker({
  hotspot,
  act,
  filterUrl,
}: {
  hotspot: ResolvedFurnitureHotspot;
  act: FurnitureActionItem;
  filterUrl: string;
}): ReactElement {
  const aType = act.action?.type;

  let itemId: string | null = null;
  if (aType === 'EAT_MEAL') {
    itemId =
      act.action.mealType === 'cafeMeal' || act.action.mealType === 'loungeMeal'
        ? 'food_herbal_tea'
        : 'food_bento_box';
  } else if (aType === 'PRACTICE_TECHNIQUE' || aType === 'START_APPOINTMENT_SESSION' || hotspot.iconKind === 'treatment_bed') {
    itemId = 'prep_bergamot_oil';
  } else if (aType === 'SOLO_UNWIND' || act.id.includes('vinyl') || hotspot.iconKind === 'study_desk') {
    itemId = 'gift_vintage_vinyl';
  } else if (aType === 'SETTLE_LOFT_AND_INSPECT_HQ' || act.id.includes('shrine')) {
    itemId = aType === 'SETTLE_LOFT_AND_INSPECT_HQ' ? 'key_spa_deed' : 'food_omamori_charm';
  } else if (act.kind === 'open_shop' || hotspot.iconKind === 'shop_shelf') {
    itemId = 'gift_cedar_perfume';
  } else if (aType === 'PERFORM_VENUE_FREE_ACTION') {
    itemId = 'food_herbal_tea';
  }

  if (itemId) {
    return (
      <img
        src={getItemPlaceholderUrl(itemId)}
        alt=""
        draggable={false}
        style={{ filter: filterUrl }}
        className="w-12 h-12 object-contain pointer-events-none select-none"
      />
    );
  }

  if (aType === 'SHOWER_AT_LOFT' || aType === 'SOAK_AT_SENTO' || hotspot.iconKind === 'bath') {
    return (
      <svg width="48" height="48" viewBox="0 0 64 64" fill="none" style={{ filter: filterUrl }} aria-hidden="true">
        <path d="M12 31h40l-4 20a6 6 0 0 1-5.9 4.8H21.9A6 6 0 0 1 16 51l-4-20Z" fill="#DFAA68" />
        <rect x="10" y="27" width="44" height="6.5" rx="3.2" fill="#F4C98B" />
        <circle cx="38" cy="21" r="8.5" fill="#FFE07D" />
        <circle cx="29" cy="24" r="6" fill="#FFE07D" />
        <path d="M45 20.5l5 1.8-5 2v-3.8Z" fill="#EE8F5B" />
        <circle cx="40.5" cy="19.5" r="1.4" fill="#3D4E58" />
      </svg>
    );
  }

  if (aType === 'SLEEP_AT_VENUE' || aType === 'SHORT_NAP' || hotspot.iconKind === 'sleep_bed') {
    return (
      <svg width="48" height="48" viewBox="0 0 64 64" fill="none" style={{ filter: filterUrl }} aria-hidden="true">
        <path d="M13 24c0-5 5-9 19-9s19 4 19 9c2 4 2 14 0 18-1 5-6 8-19 8s-18-3-19-8c-2-4-2-14 0-18Z" fill="#AED8EC" />
        <path d="M17 26c0-3.5 4-6.5 15-6.5s15 3 15 6.5c1.5 3 1.5 10 0 13-1 3.5-5 5.5-15 5.5s-14-2-15-5.5c-1.5-3-1.5-10 0-13Z" fill="#EAF7FC" />
        <path d="M44 12a6.5 6.5 0 1 0 7.5 8.5 5.2 5.2 0 0 1-7.5-8.5Z" fill="#FFE285" />
      </svg>
    );
  }

  if (act.kind === 'open_save') {
    return (
      <svg width="46" height="46" viewBox="0 0 64 64" fill="none" style={{ filter: filterUrl }} aria-hidden="true">
        <rect x="13" y="10" width="38" height="44" rx="8" fill="#F8D298" />
        <rect x="18" y="10" width="5" height="44" fill="#E3AE68" />
        <rect x="26" y="18" width="18" height="10" rx="3" fill="#FFFDF9" />
        <circle cx="43" cy="43" r="8" fill="#EE8E97" />
        <path d="m39.5 43.2 2.4 2.4 4.8-4.8" stroke="#FFFFFF" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }

  return (
    <svg width="46" height="46" viewBox="0 0 64 64" fill="none" style={{ filter: filterUrl }} aria-hidden="true">
      <rect x="10" y="20" width="44" height="26" rx="8" fill="#A8DCE5" />
      <rect x="14" y="24" width="36" height="18" rx="5" fill="#F5FCFD" />
      <circle cx="32" cy="33" r="6.5" fill="#6DC7D8" />
      <path d="m32 28.5 2 4.5-2 4.5-2-4.5 2-4.5Z" fill="#FFFFFF" />
    </svg>
  );
}

function getRewardChipStyle(tone: FurnitureRewardChip['tone']): { color: string; backgroundColor: string } {
  switch (tone) {
    case 'positive':
      return { color: '#2E7D63', backgroundColor: 'rgba(74, 147, 121, 0.14)' };
    case 'warm':
      return { color: '#9A6E3E', backgroundColor: 'rgba(184, 144, 102, 0.16)' };
    case 'cost':
      return { color: '#B84E59', backgroundColor: 'rgba(208, 92, 102, 0.14)' };
    default:
      return { color: '#456872', backgroundColor: 'rgba(69, 104, 114, 0.10)' };
  }
}

/**
 * Two-Stage Diegetic inZOI Furniture Pop-Up (`圓弧扇形氣泡` -> `HD 3D 家具 + 主角頭像實景卡`):
 * - Stage 1 (`enlargedActionId === null`): Floating inZOI arc-fan options right next to the selected furniture.
 * - Stage 2 (`enlargedActionId !== null`): Straight (`0deg`) Polaroid card pairing HD 3D furniture sprite
 *   with protagonist Chibi expression sticker, pastel rewards & single `執行` pill button (backdrop dismisses).
 */
export function FurnitureActionPopover({
  hotspot,
  anchorSx,
  anchorSy,
  stageW,
  stageH,
  topOffsetPx,
  state,
  registries,
  onDispatch,
  onOpenShop,
  onOpenMap,
  onOpenSaveModal,
  onOpenActionStage,
  onRecordActionAnchor,
  onPreviewAction,
  onClose,
}: {
  hotspot: ResolvedFurnitureHotspot;
  anchorSx: number;
  anchorSy: number;
  stageW: number;
  stageH: number;
  topOffsetPx: number;
  state: GameState;
  registries: RegistryBundle;
  onDispatch: (action: GameAction) => void;
  onOpenShop: () => void;
  onOpenMap: () => void;
  onOpenSaveModal: () => void;
  onOpenActionStage?: (payload: ActionStagePayload) => void;
  onRecordActionAnchor?: () => void;
  onPreviewAction?: (action: GameAction | null) => void;
  onClose: () => void;
}): ReactElement {
  const uid = useId().replace(/:/g, '');
  const diecutFilterId = `nagi_card_diecut_${uid}`;
  const diecutFilterUrl = `url(#${diecutFilterId})`;
  const [enlargedActionId, setEnlargedActionId] = useState<string | null>(null);
  const [hoveredActionId, setHoveredActionId] = useState<string | null>(null);
  const [selectedPrepIds, setSelectedPrepIds] = useState<string[]>([]);
  const [localStagePayload, setLocalStagePayload] = useState<ActionStagePayload | null>(null);

  useEffect(() => {
    setEnlargedActionId(null);
    setHoveredActionId(null);
    setSelectedPrepIds([]);
    setLocalStagePayload(null);
  }, [hotspot.id]);

  useEffect(() => {
    const targetAct =
      hotspot.actions.find((a) => a.id === (enlargedActionId ?? hoveredActionId)) ?? null;
    onPreviewAction?.(targetAct?.action ?? null);
  }, [enlargedActionId, hoveredActionId, hotspot.actions, onPreviewAction]);

  useEffect(() => {
    return () => {
      onPreviewAction?.(null);
    };
  }, [onPreviewAction]);

  const ownedPrepItems = hotspot.supportsSessionPrep
    ? registries.gameplay.items.catalog.filter(
        (it) => it.category === 'prep' && (state.inventory[it.id] ?? 0) > 0
      )
    : [];

  const activeWindowAppt =
    hotspot.supportsSessionPrep && state.location.venueId === 'spa_hq'
      ? state.appointments.find(
          (a) =>
            a.status === 'scheduled' &&
            state.worldMinutes >= a.startWorldMin - 15 &&
            state.worldMinutes < a.endWorldMin
        ) ?? null
      : null;

  const headerTheme = HEADER_THEMES[hotspot.iconKind];
  const stageMiniGamePayload = resolveStagePayloadForHotspot(hotspot, state);

  const togglePrep = (id: string) => {
    setSelectedPrepIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= registries.gameplay.items.maxSessionPrepSlots) return [...prev.slice(1), id];
      return [...prev, id];
    });
  };

  const launchActionStage = (payload: ActionStagePayload) => {
    if (onOpenActionStage) {
      onClose();
      onOpenActionStage(payload);
    } else {
      setLocalStagePayload(payload);
    }
  };

  const executeAction = (act: FurnitureActionItem) => {
    const cost = act.costYen ?? 0;
    if (cost > state.economy.cash) return;
    onRecordActionAnchor?.();
    onClose();
    if (act.kind === 'start_session' && activeWindowAppt) {
      onDispatch({
        type: 'START_APPOINTMENT_SESSION',
        appointmentId: activeWindowAppt.appointmentId,
        prepItemIds: selectedPrepIds,
      });
    } else if (act.kind === 'open_shop') {
      onOpenShop();
    } else if (act.kind === 'open_map') {
      onOpenMap();
    } else if (act.kind === 'open_save') {
      onOpenSaveModal();
    } else if (act.action) {
      onDispatch(act.action);
    }
  };

  if (localStagePayload) {
    return (
      <InteractiveObjectStageModal
        payload={localStagePayload}
        state={state}
        onDispatch={onDispatch}
        onClose={() => {
          setLocalStagePayload(null);
          onClose();
        }}
      />
    );
  }

  // Stage 1: inZOI Arc-Fan Action Options Right Next to Selected Furniture
  if (!enlargedActionId) {
    const minBx = 70;
    const maxBx = Math.max(minBx, stageW - 70);
    const minBy = topOffsetPx + 54;
    const maxBy = Math.max(minBy, stageH - 88);
    const isNearLeft = anchorSx < 135;
    const isNearRight = anchorSx > stageW - 135;
    const preferLower = anchorSy < topOffsetPx + 130;

    const actionPositions = hotspot.actions.map((_, idx) => {
      const n = hotspot.actions.length;
      if (isNearLeft || isNearRight) {
        const signX = isNearLeft ? 1 : -1;
        const dyList = n === 1 ? [0] : n === 2 ? [-26, 26] : [-44, 0, 44];
        const dy = dyList[idx] ?? 0;
        const dx = signX * (Math.abs(dy) < 10 ? 92 : 78);
        return {
          bx: clampNum(anchorSx + dx, minBx, maxBx),
          by: clampNum(anchorSy - 10 + dy, minBy, maxBy),
        };
      }
      const spreadX = n === 1 ? [0] : n === 2 ? [-60, 60] : [-76, 0, 76];
      const dx = spreadX[idx] ?? 0;
      const liftY = Math.abs(dx) < 10 ? 74 : 56;
      const dirY = preferLower ? 1 : -1;
      return {
        bx: clampNum(anchorSx + dx, minBx, maxBx),
        by: clampNum(anchorSy + dirY * liftY, minBy, maxBy),
      };
    });

    const rawMiniY = clampNum(anchorSy + (preferLower ? 108 : -106), minBy, maxBy);
    const overlapsAction = actionPositions.some(
      (p) => Math.abs(rawMiniY - p.by) < 42 && Math.abs(anchorSx - p.bx) < 118
    );
    const altMiniY = clampNum(anchorSy + (preferLower ? -68 : 72), minBy, maxBy);
    const miniStagePos = {
      bx: clampNum(anchorSx, minBx, maxBx),
      by: overlapsAction ? altMiniY : rawMiniY,
    };

    return (
      <div className="contents">
        {/* Radial Arc-Fan Option Pills (Clean Pill + Preview Micro-Icons) */}
        {hotspot.actions.map((act, idx) => {
          const pos = actionPositions[idx];
          const directDeltas = computeDirectActionNeedDeltas(act, state, registries);

          return (
            <div
              key={act.id}
              style={{ left: pos.bx, top: pos.by, transform: 'translate(-50%, -50%)' }}
              className="absolute z-30 pointer-events-auto"
              onClick={(e) => e.stopPropagation()}
              onPointerDown={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                data-onboarding-target={act.kind === 'start_session' ? 'popover-start-session' : undefined}
                onClick={() => setEnlargedActionId(act.id)}
                onPointerEnter={() => setHoveredActionId(act.id)}
                onPointerLeave={() => setHoveredActionId((prev) => (prev === act.id ? null : prev))}
                style={{
                  animationDelay: `${idx * 45}ms`,
                  backgroundColor: 'rgba(255, 253, 249, 0.96)',
                  borderColor: '#FFFFFF',
                  boxShadow: '0 10px 22px rgba(43, 58, 66, 0.14), 0 0 0 1px rgba(43, 58, 66, 0.06)',
                  color: 'var(--nagi-ink)',
                }}
                className="nagi-inzoi-bubble-pop h-9 px-3.5 rounded-full border-2 flex items-center gap-2 cursor-pointer transition-transform hover:scale-105 active:scale-95 whitespace-nowrap"
              >
                <span className="text-[12.5px] font-extrabold tracking-tight">{act.label}</span>
                <ActionOptionPreviewGlyphs act={act} deltas={directDeltas} />
              </button>
            </div>
          );
        })}

        {stageMiniGamePayload && (
          <div
            style={{ left: miniStagePos.bx, top: miniStagePos.by, transform: 'translate(-50%, -50%)' }}
            className="absolute z-30 pointer-events-auto"
            onClick={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => launchActionStage(stageMiniGamePayload)}
              style={{
                animationDelay: `${hotspot.actions.length * 45}ms`,
                background: 'linear-gradient(135deg, #FFF7EA 0%, #ECF9FA 100%)',
                borderColor: '#FFFFFF',
                boxShadow: '0 10px 22px rgba(43, 58, 66, 0.14), 0 0 0 1px rgba(72, 153, 174, 0.22)',
                color: '#2B5B6B',
              }}
              className="nagi-inzoi-bubble-pop h-8 px-3 rounded-full border-2 flex items-center gap-1.5 cursor-pointer transition-transform hover:scale-105 active:scale-95 whitespace-nowrap"
            >
              <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: '#DF9651' }} />
              <span className="text-[11.5px] font-extrabold">{stageMiniGamePayload.title}</span>
            </button>
          </div>
        )}
      </div>
    );
  }

  // Stage 2: Straight (0deg) Structured Polaroid Card with HD 3D Prop + Chibi Expression Sticker
  const enlargedAct =
    hotspot.actions.find((a) => a.id === enlargedActionId) ?? hotspot.actions[0];
  if (!enlargedAct) return <></>;

  const costYen = enlargedAct.costYen;
  const affordable = costYen === undefined || costYen <= state.economy.cash;
  const isAmber = enlargedAct.variant === 'amber';
  const btnFrom = isAmber ? '#F5C787' : headerTheme.from;
  const btnTo = isAmber ? '#E2A35E' : headerTheme.to;
  const photoUrl = resolveFurnitureActionPhotoUrl(state.location.venueId, hotspot, enlargedAct);
  const prop3dUrl = resolveFurniture3dSpriteUrl(hotspot.iconKind, hotspot.id);
  const protagExprUrl = state.needs.energy <= 35 ? PROTAG_EXPR_BLINK_URL : PROTAG_EXPR_NORMAL_URL;
  const directNeedDeltas = computeDirectActionNeedDeltas(enlargedAct, state, registries);
  const extraRewardChips = (enlargedAct.rewards ?? []).filter(
    (c) => c.icon !== 'energy' && c.icon !== 'satiety' && c.icon !== 'hygiene' && c.icon !== 'tension'
  );

  const cardW = clampNum(stageW - 24, 232, 258);
  const estCardH =
    264 +
    directNeedDeltas.length * 26 +
    (ownedPrepItems.length > 0 ? 78 : 0);
  const cardLeft = clampNum(anchorSx - cardW * 0.5, 12, Math.max(12, stageW - cardW - 12));
  const minTop = topOffsetPx + 40;
  const maxTop = Math.max(minTop, stageH - estCardH - 84);
  const preferBelow = anchorSy < topOffsetPx + estCardH + 24;
  const cardTop = preferBelow
    ? clampNum(anchorSy + 18, minTop, maxTop)
    : clampNum(anchorSy - estCardH - 12, minTop, maxTop);

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      style={{ left: cardLeft, top: cardTop, width: cardW }}
      className="nagi-polaroid-morph absolute z-30 pointer-events-auto"
    >
      <div
        className="rounded-[22px] p-2 pb-3 border"
        style={{
          backgroundColor: '#FFFDFB',
          borderColor: 'rgba(255, 255, 255, 0.98)',
          boxShadow: '0 20px 44px rgba(43, 58, 66, 0.22), 0 0 0 1px rgba(43, 58, 66, 0.08)',
        }}
      >
        {/* Brightened 16:9 Photo Frame + HD 3D Prop + Chibi Expression Sticker (Click Backdrop Dismisses) */}
        <svg width="0" height="0" className="absolute pointer-events-none" aria-hidden="true">
          <defs>
            <filter id={diecutFilterId} x="-32%" y="-32%" width="164%" height="164%">
              <feMorphology in="SourceAlpha" operator="dilate" radius="2.6" result="dilated" />
              <feFlood floodColor="#FFFFFF" floodOpacity="1" result="whiteFill" />
              <feComposite in="whiteFill" in2="dilated" operator="in" result="whiteBorder" />
              <feDropShadow dx="0" dy="3" stdDeviation="2.6" floodColor="#2B3A42" floodOpacity="0.22" result="shadowedBorder" />
              <feMerge>
                <feMergeNode in="shadowedBorder" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>
        </svg>

        <div className="relative mb-3">
          <div className="relative h-[128px] rounded-[15px] overflow-hidden bg-slate-100">
            <img
              src={photoUrl}
              alt={enlargedAct.label}
              draggable={false}
              className="w-full h-full object-cover"
              style={{
                filter: 'brightness(1.20) contrast(1.03) saturate(1.10)',
              }}
            />
            {prop3dUrl && (
              <img
                src={prop3dUrl}
                alt={hotspot.label}
                draggable={false}
                className="absolute right-3 top-2 w-24 h-24 object-contain pointer-events-none select-none"
                style={{
                  filter: 'drop-shadow(0 6px 12px rgba(24, 34, 46, 0.30))',
                }}
              />
            )}
            <div
              aria-hidden="true"
              className="absolute inset-0 pointer-events-none"
              style={{
                background:
                  'linear-gradient(180deg, rgba(255,250,242,0.06) 0%, rgba(24,34,46,0.04) 50%, rgba(24,34,46,0.62) 100%)',
              }}
            />

            {/* Protagonist Chibi Expression Sticker (Top-Left) */}
            <div className="absolute top-2 left-2 w-10 h-10 rounded-full border-2 border-white bg-white/90 overflow-hidden shadow-md pointer-events-none">
              <img
                src={protagExprUrl}
                alt=""
                draggable={false}
                className="w-full h-full object-cover scale-125"
              />
            </div>

            {/* Action Name Overlapping Image Bottom-Left (Clear of Bottom-Right Sticker) */}
            <div className="absolute bottom-2.5 left-3 right-16 pointer-events-none">
              <span className="text-[15.5px] font-extrabold tracking-tight text-white truncate block drop-shadow-sm">
                {enlargedAct.label}
              </span>
            </div>
          </div>

          {/* Restored Die-Cut Corner Sticker Overlapping Photo Bottom-Right Edge (`#12`) */}
          <div
            aria-hidden="true"
            className="nagi-item-levitate absolute -bottom-3 right-2.5 z-20 pointer-events-none"
          >
            <div className="-rotate-6">
              <ActionCardCornerSticker hotspot={hotspot} act={enlargedAct} filterUrl={diecutFilterUrl} />
            </div>
          </div>
        </div>

        {/* Structured Two-Line Time & Cost + Inline Animated Direct Need Bars */}
        <div className="px-1.5 space-y-2.5">
          <div className="space-y-1 text-[12px]">
            <div className="flex items-baseline">
              <span className="font-semibold shrink-0" style={{ color: 'var(--nagi-ink-muted)' }}>
                時間
              </span>
              <span className="flex-1 mx-2 border-b border-dotted border-slate-300/80" />
              <span className="font-extrabold tabular-nums shrink-0" style={{ color: 'var(--nagi-ink)' }}>
                {enlargedAct.durationLabel ?? '即時'}
              </span>
            </div>
            <div className="flex items-baseline">
              <span className="font-semibold shrink-0" style={{ color: 'var(--nagi-ink-muted)' }}>
                花費
              </span>
              <span className="flex-1 mx-2 border-b border-dotted border-slate-300/80" />
              <span
                className="font-extrabold tabular-nums shrink-0"
                style={{
                  color:
                    costYen === undefined || costYen === 0
                      ? '#2E8A6A'
                      : affordable
                        ? '#B8722C'
                        : '#C45864',
                }}
              >
                {costYen === undefined || costYen === 0
                  ? '免費'
                  : `¥${costYen.toLocaleString('en-US')}`}
              </span>
            </div>
          </div>

          {directNeedDeltas.length > 0 && (
            <div className="space-y-1.5 pt-1 border-t border-slate-900/6">
              {directNeedDeltas.map((d) => {
                const isGain = d.delta > 0;
                const keepPct = isGain ? d.before : d.after;
                const diffPct = Math.abs(d.delta);
                return (
                  <div key={d.id} className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] font-bold">
                      <span className="flex items-center gap-1" style={{ color: 'var(--nagi-ink-secondary)' }}>
                        <span style={{ color: d.baseHex }}>
                          <NeedGlyphSvg id={d.id === 'composure' ? 'tension' : d.id} iconSet="set_b" size={11} />
                        </span>
                        <span>{d.label}</span>
                      </span>
                      <span
                        className="tabular-nums font-extrabold"
                        style={{ color: isGain ? '#24996B' : '#D45262' }}
                      >
                        {isGain ? `+${d.delta}` : d.delta}
                      </span>
                    </div>
                    <div className="h-[7px] rounded-full bg-slate-900/8 overflow-hidden relative">
                      <div
                        className="absolute left-0 top-0 bottom-0 rounded-l-full"
                        style={{
                          width: `${keepPct}%`,
                          backgroundColor: d.baseHex,
                        }}
                      />
                      <div
                        className="nagi-need-delta-pulse absolute top-0 bottom-0 rounded-full"
                        style={{
                          left: `${keepPct}%`,
                          width: `${diffPct}%`,
                          backgroundColor: isGain ? d.gainHex : d.deductHex,
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {ownedPrepItems.length > 0 && (
            <InzoiQuickItemStrip
              items={ownedPrepItems}
              armedIds={selectedPrepIds}
              getCountBadge={(p) => `×${state.inventory[p.id] ?? 0}`}
              onSelectOrToggle={(p) => togglePrep(p.id)}
            />
          )}

          {extraRewardChips.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {extraRewardChips.map((chip, idx) => {
                const chipStyle = getRewardChipStyle(chip.tone);
                return (
                  <span
                    key={idx}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold leading-tight"
                    style={chipStyle}
                  >
                    <RewardBadgeIconSvg icon={chip.icon} />
                    <span>{chip.label}</span>
                  </span>
                );
              })}
            </div>
          )}

          <button
            type="button"
            disabled={!affordable}
            data-onboarding-target={enlargedAct.kind === 'start_session' ? 'popover-start-session' : undefined}
            onClick={() => executeAction(enlargedAct)}
            className="w-full h-9 rounded-full text-[13px] font-extrabold text-white flex items-center justify-center cursor-pointer transition hover:brightness-105 active:scale-[0.98] disabled:opacity-50 disabled:saturate-50"
            style={{
              background: affordable
                ? `linear-gradient(135deg, ${btnFrom} 0%, ${btnTo} 100%)`
                : '#94A3B8',
              boxShadow: affordable ? `0 6px 14px ${btnFrom}55` : undefined,
            }}
          >
            <span>{affordable ? '執行' : '缺金'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

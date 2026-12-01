import { useEffect, useState, type ReactElement } from 'react';
import { decomposeWorldMinutes } from '../../core/clock.ts';
import type { GameState, RegistryBundle } from '../../core/types.ts';
import type { DebugPlaceholderSlot } from '../assets/assetResolver.ts';
import { BrightButton, GlassPanel } from '../primitives/GlassPrimitives.tsx';
import { CheckIcon, ClockSlotIcon } from '../primitives/VectorIcons.tsx';
import { CraftedReservationTicketCard } from './PhoneAppLogos.tsx';

export interface ThreadPreviewSpec {
  slot: DebugPlaceholderSlot;
  time: string;
  snippet: string;
  secondSnippet: string;
  historySnippet: string;
  historyTime: string;
  unread: boolean;
  category: 'booking' | 'regular';
}

interface ExtraChatMsg {
  id: string;
  sender: 'player' | 'client';
  text: string;
  time: string;
}

type ThreadFilterKind = 'all' | 'unread' | 'booking' | 'regular';

const THREAD_FILTER_OPTIONS: ReadonlyArray<{ id: ThreadFilterKind; label: string }> = [
  { id: 'all', label: '全部對話' },
  { id: 'unread', label: '未讀訊息' },
  { id: 'booking', label: '預約洽談' },
  { id: 'regular', label: '熟客聯絡' },
];

type TopicBannerTheme = 'schedule' | 'care' | 'aroma';

interface TopicBannerOption {
  chip: string;
  theme: TopicBannerTheme;
  text: string;
  reply: string;
}

const QUICK_REPLIES_BY_THREAD: Record<number, ReadonlyArray<TopicBannerOption>> = {
  0: [
    {
      chip: '確認到店',
      theme: 'schedule',
      text: '大約 10 分鐘前過來就好',
      reply: '好，我會準時到！',
    },
    {
      chip: '問候近況',
      theme: 'care',
      text: '這幾天肩頸還會緊嗎？',
      reply: '有點僵，待會拜託你了',
    },
    {
      chip: '推薦精油',
      theme: 'aroma',
      text: '今天準備了佛手柑溫敷精油',
      reply: '太好了，這味道我很喜歡',
    },
  ],
  1: [
    {
      chip: '問候近況',
      theme: 'care',
      text: '最近工作還順利嗎？有空隨時過來',
      reply: '還行，週末有空再跟你約',
    },
    {
      chip: '推薦新湯',
      theme: 'aroma',
      text: '最近進了新的冷杉精油，下次試試？',
      reply: '聽起來不錯，幫我留一瓶',
    },
    {
      chip: '預約空檔',
      theme: 'schedule',
      text: '這週五傍晚還有完整包廂時段',
      reply: '收到，我看一下班表再回你',
    },
  ],
  2: [
    {
      chip: '約泡湯',
      theme: 'schedule',
      text: '我晚點九點左右也會去錢湯那邊',
      reply: '那待會在池邊碰面',
    },
    {
      chip: '問候近況',
      theme: 'care',
      text: '今天錢湯那邊水溫舒服嗎？',
      reply: '剛剛好，算滿安靜的',
    },
    {
      chip: '帶茶點',
      theme: 'aroma',
      text: '等等帶幾瓶冰涼漢方草茶過去',
      reply: '謝啦，泡完剛好解渴',
    },
  ],
};

const TOPIC_THEME_STYLE: Record<
  TopicBannerTheme,
  { gradient: string; accent: string; border: string }
> = {
  schedule: {
    gradient: 'linear-gradient(135deg, #E8F7FB 0%, #CEEBF3 100%)',
    accent: '#2B7D96',
    border: 'rgba(43, 125, 150, 0.24)',
  },
  care: {
    gradient: 'linear-gradient(135deg, #EAF8F1 0%, #CDEEE0 100%)',
    accent: '#348367',
    border: 'rgba(52, 131, 103, 0.24)',
  },
  aroma: {
    gradient: 'linear-gradient(135deg, #FEF4E4 0%, #F7DFBC 100%)',
    accent: '#A16826',
    border: 'rgba(161, 104, 38, 0.24)',
  },
};

function TopicBannerLogoSvg({ theme, size = 28 }: { theme: TopicBannerTheme; size?: number }): ReactElement {
  if (theme === 'schedule') {
    return (
      <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <rect x="2" y="2" width="28" height="28" rx="9" fill="#2B7D96" />
        <circle cx="16" cy="16" r="7.5" fill="#FFFFFF" />
        <path d="M16 12v4.3l3 1.8" stroke="#2B7D96" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  if (theme === 'care') {
    return (
      <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <rect x="2" y="2" width="28" height="28" rx="9" fill="#348367" />
        <path
          d="M10 19.5c0-5 4-9 10-9-1 5.8-4.5 9-10 9Z"
          fill="#FFFFFF"
        />
        <path d="M10.5 21.5c2.2-2.2 4.6-4.2 7.5-6" stroke="#348367" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <rect x="2" y="2" width="28" height="28" rx="9" fill="#C48336" />
      <path d="M16 8.5c-3.6 4.7-5.5 7.5-5.5 10.2a5.5 5.5 0 0 0 11 0c0-2.7-1.9-5.5-5.5-10.2Z" fill="#FFFFFF" />
      <circle cx="14.2" cy="18.2" r="1.4" fill="#F2B866" />
    </svg>
  );
}

function PaperPlaneSendSvg({ size = 15 }: { size?: number }): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path d="M3 9.5 17 3l-4.2 14-2.8-4.8L3 9.5Z" fill="currentColor" />
    </svg>
  );
}

function TypingDotsBubble(): ReactElement {
  return (
    <div
      className="inline-flex items-center gap-1 px-3.5 py-2.5 rounded-2xl rounded-tl-xs"
      style={{ backgroundColor: 'rgba(255,255,255,0.88)' }}
      aria-label="Typing"
    >
      <span className="w-1.5 h-1.5 rounded-full bg-slate-500/70 animate-bounce" style={{ animationDelay: '0ms' }} />
      <span className="w-1.5 h-1.5 rounded-full bg-slate-500/70 animate-bounce" style={{ animationDelay: '120ms' }} />
      <span className="w-1.5 h-1.5 rounded-full bg-slate-500/70 animate-bounce" style={{ animationDelay: '240ms' }} />
    </div>
  );
}

/**
 * Authentic 2-Way Boutique Chat App (`UI_STANDARD` Rules 1-16):
 * - Scalable Frosted Filter Dropdown for growing character roster + breathable top padding
 * - Crisp `以下為新訊息` unread divider line separating history from incoming messages
 * - `+` Designed Gradient+Logo Topic Banner Sheet; Send button unlocks only after topic selection
 */
export function MessagesStylizedPanel({
  state,
  registries,
  threads,
  messagesFlow,
  selectedThreadIdx,
  onSelectThread,
  bookingCardStyle,
  bookingReplyState,
  demoStartMin,
  typingReplayNonce,
  onAcceptBooking,
  onCounterBooking,
}: {
  state: GameState;
  registries: RegistryBundle;
  threads: ReadonlyArray<ThreadPreviewSpec>;
  messagesFlow: 'two_level_a' | 'single_b';
  selectedThreadIdx: number | null;
  onSelectThread: (idx: number | null) => void;
  bookingCardStyle: 'crafted_ticket_a' | 'natural_text_b';
  bookingReplyState: 'pending' | 'accepted' | 'countered';
  demoStartMin: number;
  typingReplayNonce: number;
  onAcceptBooking: () => void;
  onCounterBooking: (startMin: number, slotIdx: number) => void;
}): ReactElement {
  const [seenThreads, setSeenThreads] = useState<Record<number, boolean>>({});
  const [typingStage, setTypingStage] = useState<0 | 1 | 2>(2);
  const [counterEditOpen, setCounterEditOpen] = useState<boolean>(false);
  const [selectedOffsetSlot, setSelectedOffsetSlot] = useState<number>(0);
  const [extraByThread, setExtraByThread] = useState<Record<number, ExtraChatMsg[]>>({});
  const [replyTypingThread, setReplyTypingThread] = useState<number | null>(null);
  const [selectedTopicIdx, setSelectedTopicIdx] = useState<number | null>(null);
  const [draftText, setDraftText] = useState<string>('');
  const [phrasePopoverOpen, setPhrasePopoverOpen] = useState<boolean>(false);
  const [threadFilter, setThreadFilter] = useState<ThreadFilterKind>('all');
  const [filterDropdownOpen, setFilterDropdownOpen] = useState<boolean>(false);

  const cal = registries.gameplay.calendarAndTime;
  const heroRoomUrl = '/_temp_placeholders/rooms/spa_hq_main_2k.webp';

  const nextBaseMin = Math.ceil((state.worldMinutes + 90) / 60) * 60;
  const timelineSlots = Array.from({ length: 6 }, (_, i) => {
    const startMin = nextBaseMin + i * 60;
    const snap = decomposeWorldMinutes(startMin, state.seed, cal);
    return {
      startMin,
      label: snap.timeHHMM,
      hasOverlapRisk: i === 1 || i === 4,
      busyConflict: i === 2,
    };
  });

  const demoSnap = decomposeWorldMinutes(demoStartMin, state.seed, cal);
  const demoEndSnap = decomposeWorldMinutes(demoStartMin + 90, state.seed, cal);
  const displayStartTime =
    bookingReplyState === 'countered'
      ? timelineSlots[selectedOffsetSlot]?.label ?? demoSnap.timeHHMM
      : demoSnap.timeHHMM;
  const displayEndTime =
    bookingReplyState === 'countered'
      ? decomposeWorldMinutes((timelineSlots[selectedOffsetSlot]?.startMin ?? demoStartMin) + 90, state.seed, cal).timeHHMM
      : demoEndSnap.timeHHMM;

  useEffect(() => {
    if (typingReplayNonce > 0) {
      setSeenThreads({});
    }
  }, [typingReplayNonce, bookingCardStyle]);

  useEffect(() => {
    // Reset composer selection when switching chats so player starts fresh
    setSelectedTopicIdx(null);
    setDraftText('');
    setPhrasePopoverOpen(false);
  }, [selectedThreadIdx]);

  useEffect(() => {
    const threadKey = messagesFlow === 'two_level_a' ? selectedThreadIdx : 0;
    if (threadKey === null) return;
    if (seenThreads[threadKey]) {
      setTypingStage(2);
      return;
    }

    setTypingStage(0);
    const t1 = window.setTimeout(() => setTypingStage(1), 340);
    const t2 = window.setTimeout(() => {
      setTypingStage(2);
      setSeenThreads((prev) => ({ ...prev, [threadKey]: true }));
    }, 620);

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [selectedThreadIdx, messagesFlow, typingReplayNonce, bookingCardStyle, seenThreads]);

  const handleSendText = (threadIdx: number, rawText: string, fallbackReply = '好，我知道了！') => {
    const clean = rawText.trim();
    if (!clean || replyTypingThread === threadIdx) return;

    setPhrasePopoverOpen(false);
    setSelectedTopicIdx(null);
    setDraftText('');
    const msgId = `${threadIdx}-${Date.now()}`;
    const prevExtras = extraByThread[threadIdx] ?? [];
    const nextExtras: ExtraChatMsg[] = [
      ...prevExtras,
      { id: msgId, sender: 'player', text: clean, time: state.clock.timeHHMM },
    ];
    setExtraByThread((prev) => ({
      ...prev,
      [threadIdx]: nextExtras,
    }));
    setReplyTypingThread(threadIdx);

    window.setTimeout(() => {
      setReplyTypingThread((cur) => (cur === threadIdx ? null : cur));
      setExtraByThread((prev) => ({
        ...prev,
        [threadIdx]: [
          ...(prev[threadIdx] ?? []),
          { id: `${msgId}-r`, sender: 'client', text: fallbackReply, time: state.clock.timeHHMM },
        ],
      }));
    }, 320);
  };

  // LEVEL 1: THREAD LIST WITH SCALABLE FILTER DROPDOWN & BREATHABLE SPACING
  if (messagesFlow === 'two_level_a' && selectedThreadIdx === null) {
    const filteredThreads = threads
      .map((th, idx) => ({ th, idx }))
      .filter(({ th }) => {
        const isUnread = th.unread && bookingReplyState === 'pending';
        if (threadFilter === 'unread') return isUnread;
        if (threadFilter === 'booking') return th.category === 'booking';
        if (threadFilter === 'regular') return th.category === 'regular';
        return true;
      });

    const activeFilterLabel =
      THREAD_FILTER_OPTIONS.find((f) => f.id === threadFilter)?.label ?? '全部對話';

    return (
      <div className="h-full overflow-y-auto nagi-scroll px-3.5 pt-3 pb-4 space-y-3">
        {/* Compact Frosted Filter Dropdown */}
        <div className="relative flex items-center justify-between">
          <button
            type="button"
            onClick={() => setFilterDropdownOpen((v) => !v)}
            className="px-3 py-1.5 rounded-full text-[12px] font-bold inline-flex items-center gap-1.5 border shadow-xs cursor-pointer transition"
            style={{
              backgroundColor: 'rgba(255,255,255,0.86)',
              borderColor: 'rgba(255,255,255,0.96)',
              color: 'var(--nagi-ink)',
            }}
          >
            <span>{activeFilterLabel}</span>
            <span className="text-[11px] opacity-60 tabular-nums">({filteredThreads.length})</span>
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
                  borderColor: 'rgba(69,104,114,0.16)',
                }}
              >
                {THREAD_FILTER_OPTIONS.map((opt) => {
                  const active = threadFilter === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setThreadFilter(opt.id);
                        setFilterDropdownOpen(false);
                      }}
                      className="w-full px-2.5 py-1.5 rounded-xl text-left text-[12px] font-bold flex items-center justify-between cursor-pointer transition hover:bg-slate-900/5"
                      style={{
                        backgroundColor: active ? 'var(--nagi-accent-soft)' : 'transparent',
                        color: active ? 'var(--nagi-accent)' : 'var(--nagi-ink-secondary)',
                      }}
                    >
                      <span>{opt.label}</span>
                      {active && <CheckIcon size={12} />}
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>

        {filteredThreads.length === 0 ? (
          <div
            className="rounded-2xl py-8 flex items-center justify-center border border-dashed"
            style={{
              borderColor: 'rgba(69,104,114,0.16)',
              backgroundColor: 'rgba(255,255,255,0.45)',
              color: 'var(--nagi-ink-muted)',
            }}
          >
            <span className="text-[12px] font-bold">無符合對話</span>
          </div>
        ) : (
          <div key={`threads_${threadFilter}`} className="nagi-tab-content-glide space-y-1.5">
            {filteredThreads.map(({ th, idx }) => {
              const extras = extraByThread[idx] ?? [];
              const lastText = extras.length > 0 ? extras[extras.length - 1].text : th.snippet;
              const isUnread = th.unread && bookingReplyState === 'pending';

              return (
                <button
                  key={th.slot.slotKey}
                  type="button"
                  onClick={() => onSelectThread(idx)}
                  className="w-full px-3 py-2.5 rounded-2xl flex items-center gap-3 text-left transition active:scale-[0.99] cursor-pointer hover:bg-white/70"
                  style={{ backgroundColor: isUnread ? 'rgba(255,255,255,0.78)' : 'rgba(255,255,255,0.42)' }}
                >
                  <div className="relative shrink-0">
                    <img
                      src={th.slot.tachiUrl}
                      alt={th.slot.displayName}
                      className="w-12 h-12 rounded-full object-cover object-top bg-slate-200"
                    />
                    <span
                      className="absolute bottom-0 right-0 w-3 h-3 rounded-full border-2 border-white"
                      style={{ backgroundColor: isUnread ? 'var(--nagi-positive)' : 'rgba(24,34,50,0.22)' }}
                    />
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className="text-[14px]"
                        style={{
                          fontWeight: isUnread ? 700 : 500,
                          color: isUnread ? 'var(--nagi-ink)' : 'var(--nagi-ink-secondary)',
                        }}
                      >
                        {th.slot.displayName}
                      </span>
                      <span className="text-[11px] tabular-nums" style={{ color: 'var(--nagi-ink-muted)' }}>
                        {th.time}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 mt-0.5">
                      <span
                        className="text-[12px] truncate"
                        style={{
                          fontWeight: isUnread ? 600 : 400,
                          color: isUnread ? 'var(--nagi-ink)' : 'var(--nagi-ink-muted)',
                        }}
                      >
                        {lastText}
                      </span>
                      {isUnread && (
                        <span
                          className="min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold text-white flex items-center justify-center tabular-nums shrink-0"
                          style={{ backgroundColor: 'var(--nagi-alert)' }}
                        >
                          1
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  // LEVEL 2: INDIVIDUAL CHAT ROOM
  const activeIdx = messagesFlow === 'two_level_a' ? (selectedThreadIdx ?? 0) : 0;
  const activeThread = threads[activeIdx] ?? threads[0];
  const isBookingThread = activeIdx === 0;
  const extras = extraByThread[activeIdx] ?? [];
  const quickOptions = QUICK_REPLIES_BY_THREAD[activeIdx] ?? QUICK_REPLIES_BY_THREAD[0];
  const currentDraft = selectedTopicIdx !== null ? quickOptions[selectedTopicIdx] ?? null : null;

  const renderLeftBubble = (text: string, time: string, showAvatar: boolean, muted = false) => (
    <div className={`flex items-end gap-2 ${muted ? 'opacity-80' : ''}`}>
      {showAvatar ? (
        <img
          src={activeThread.slot.tachiUrl}
          alt={activeThread.slot.displayName}
          className="w-8 h-8 rounded-full object-cover object-top shrink-0"
        />
      ) : (
        <div className="w-8 shrink-0" />
      )}
      <div
        className="max-w-[72%] px-3.5 py-2 rounded-2xl rounded-tl-xs text-[13px] leading-relaxed"
        style={{ backgroundColor: 'rgba(255,255,255,0.92)', color: 'var(--nagi-ink)' }}
      >
        {text}
      </div>
      <span className="text-[10px] tabular-nums pb-0.5 shrink-0" style={{ color: 'var(--nagi-ink-muted)' }}>
        {time}
      </span>
    </div>
  );

  const renderRightPlayerBubble = (text: string, time: string) => (
    <div className="flex items-end justify-end gap-1.5">
      <div className="flex flex-col items-end text-[10px] leading-tight pb-0.5 shrink-0" style={{ color: 'var(--nagi-ink-muted)' }}>
        <span>已讀</span>
        <span className="tabular-nums">{time}</span>
      </div>
      <div
        className="max-w-[74%] px-3.5 py-2 rounded-2xl rounded-tr-xs text-[13px] leading-relaxed text-white shadow-xs"
        style={{ backgroundColor: 'var(--nagi-accent)' }}
      >
        {text}
      </div>
    </div>
  );

  const renderNewMessageDivider = () => (
    <div className="flex items-center gap-2.5 py-1.5 select-none">
      <span className="flex-1 h-[1px]" style={{ backgroundColor: 'rgba(69,104,114,0.18)' }} />
      <span
        className="px-2.5 py-0.5 rounded-full text-[10px] font-bold tracking-wide shrink-0"
        style={{
          backgroundColor: 'rgba(69,104,114,0.09)',
          color: 'var(--nagi-accent)',
        }}
      >
        以下為新訊息
      </span>
      <span className="flex-1 h-[1px]" style={{ backgroundColor: 'rgba(69,104,114,0.18)' }} />
    </div>
  );

  return (
    <div className="relative h-full overflow-hidden flex flex-col">
      {/* Scrollable Chat History with comfortable top padding (`pt-3`) and bottom clearance (`pb-24`) */}
      <div className="flex-1 overflow-y-auto nagi-scroll px-3.5 pt-3 pb-24 space-y-2.5">
        {/* Earlier Read History Bubble */}
        <div className="flex justify-center pb-0.5">
          <span
            className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold tabular-nums"
            style={{ backgroundColor: 'rgba(24,34,50,0.06)', color: 'var(--nagi-ink-muted)' }}
          >
            先前紀錄
          </span>
        </div>

        {renderLeftBubble(activeThread.historySnippet, activeThread.historyTime, true, true)}

        {/* New / Unread Message Divider Line (`分割線`) */}
        {renderNewMessageDivider()}

        <div className="flex justify-center pb-0.5">
          <span
            className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold tabular-nums"
            style={{ backgroundColor: 'rgba(24,34,50,0.06)', color: 'var(--nagi-ink-muted)' }}
          >
            Today · {state.clock.dateKey}
          </span>
        </div>

        {typingStage === 0 ? (
          <div className="flex items-start gap-2">
            <img
              src={activeThread.slot.tachiUrl}
              alt={activeThread.slot.displayName}
              className="w-8 h-8 rounded-full object-cover object-top shrink-0"
            />
            <TypingDotsBubble />
          </div>
        ) : (
          <>
            {renderLeftBubble(activeThread.snippet, activeThread.time, true)}

            {typingStage === 1 ? (
              <div className="pl-10">
                <TypingDotsBubble />
              </div>
            ) : (
              <>
                {!isBookingThread ? (
                  renderLeftBubble(activeThread.secondSnippet, activeThread.time, false)
                ) : (
                  <div className="space-y-2 pl-10">
                    {bookingCardStyle === 'natural_text_b' ? (
                      <div className="flex items-end gap-1.5">
                        <div
                          className="flex items-center gap-2.5 px-3 py-2 rounded-2xl text-[13px] leading-snug"
                          style={{ backgroundColor: 'rgba(255,255,255,0.92)', color: 'var(--nagi-ink)' }}
                        >
                          <img
                            src={heroRoomUrl}
                            alt="標準調理"
                            className="w-9 h-9 rounded-lg object-cover shrink-0"
                          />
                          <span>{activeThread.secondSnippet}</span>
                        </div>
                        <span className="text-[10px] tabular-nums pb-0.5 shrink-0" style={{ color: 'var(--nagi-ink-muted)' }}>
                          {activeThread.time}
                        </span>
                      </div>
                    ) : (
                      <CraftedReservationTicketCard
                        dateKey={demoSnap.dateKey}
                        startTime={displayStartTime}
                        endTime={displayEndTime}
                        serviceTitle="標準調理"
                        durationMin={90}
                        guestName={activeThread.slot.displayName}
                        guestAvatarUrl={activeThread.slot.tachiUrl}
                        status={bookingReplyState}
                      />
                    )}

                    {bookingReplyState === 'pending' && (
                      <div className="flex items-center gap-2">
                        <BrightButton variant="primary" className="flex-1 py-2" onClick={onAcceptBooking}>
                          <CheckIcon size={15} />
                          <span>接單</span>
                        </BrightButton>
                        <BrightButton
                          variant="soft"
                          className="px-3 py-2"
                          title="調整時段"
                          onClick={() => setCounterEditOpen((v) => !v)}
                        >
                          <ClockSlotIcon size={17} />
                        </BrightButton>
                      </div>
                    )}

                    {counterEditOpen && (
                      <GlassPanel strong className="p-2.5 space-y-2">
                        <div className="grid grid-cols-3 gap-1.5">
                          {timelineSlots.map((slot, idx) => {
                            const selected = selectedOffsetSlot === idx;
                            return (
                              <button
                                key={slot.startMin}
                                type="button"
                                disabled={slot.busyConflict}
                                onClick={() => setSelectedOffsetSlot(idx)}
                                className="px-2 py-1.5 rounded-xl text-[12px] font-bold tabular-nums border transition cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed flex items-center justify-center gap-1"
                                style={{
                                  backgroundColor: selected ? 'var(--nagi-accent)' : 'rgba(255,255,255,0.86)',
                                  color: selected ? '#FFFFFF' : 'var(--nagi-ink)',
                                  borderColor: selected ? 'var(--nagi-accent)' : 'rgba(24,34,50,0.1)',
                                }}
                              >
                                <span>{slot.label}</span>
                                {slot.hasOverlapRisk && <span className="text-[11px]">⚡</span>}
                              </button>
                            );
                          })}
                        </div>
                        <BrightButton
                          variant="primary"
                          className="w-full py-1.5"
                          onClick={() => {
                            const picked = timelineSlots[selectedOffsetSlot];
                            if (picked) {
                              onCounterBooking(picked.startMin, selectedOffsetSlot);
                              setCounterEditOpen(false);
                            }
                          }}
                        >
                          送出時段
                        </BrightButton>
                      </GlassPanel>
                    )}
                  </div>
                )}

                {isBookingThread && bookingReplyState !== 'pending' && (
                  <div className="space-y-2 pt-1">
                    {renderRightPlayerBubble(
                      bookingReplyState === 'accepted'
                        ? `好，今天 ${displayStartTime} 幫你留好房間了`
                        : `今天原本時段較滿，改約 ${displayStartTime} 可以嗎？`,
                      state.clock.timeHHMM
                    )}
                    {renderLeftBubble(
                      bookingReplyState === 'accepted' ? '太好了，待會見！' : '沒問題，就這個時間',
                      state.clock.timeHHMM,
                      true
                    )}
                  </div>
                )}

                {extras.map((ex) =>
                  ex.sender === 'player'
                    ? <div key={ex.id}>{renderRightPlayerBubble(ex.text, ex.time)}</div>
                    : <div key={ex.id}>{renderLeftBubble(ex.text, ex.time, true)}</div>
                )}

                {replyTypingThread === activeIdx && (
                  <div className="flex items-start gap-2">
                    <img
                      src={activeThread.slot.tachiUrl}
                      alt={activeThread.slot.displayName}
                      className="w-8 h-8 rounded-full object-cover object-top shrink-0"
                    />
                    <TypingDotsBubble />
                  </div>
                )}
              </>
            )}
          </>
        )}
      </div>

      {/* Designed Gradient + Vector Logo Topic Banner Sheet */}
      {phrasePopoverOpen && (
        <>
          <div
            className="fixed inset-0 z-30"
            onClick={() => setPhrasePopoverOpen(false)}
            aria-hidden="true"
          />
          <div
            className="absolute bottom-16 left-3.5 right-3.5 z-40 rounded-[22px] p-2.5 shadow-xl border space-y-2"
            style={{
              backgroundColor: 'rgba(255,255,255,0.95)',
              backdropFilter: 'blur(18px)',
              WebkitBackdropFilter: 'blur(18px)',
              borderColor: 'rgba(69,104,114,0.18)',
            }}
          >
            {quickOptions.map((opt, i) => {
              const tStyle = TOPIC_THEME_STYLE[opt.theme];
              const isPicked = selectedTopicIdx === i;
              return (
                <button
                  key={opt.chip}
                  type="button"
                  onClick={() => {
                    setSelectedTopicIdx(i);
                    setDraftText(opt.text);
                    setPhrasePopoverOpen(false);
                  }}
                  className="w-full rounded-2xl px-3 py-2.5 flex items-center gap-2.5 text-left border transition cursor-pointer hover:brightness-[0.99] active:scale-[0.99]"
                  style={{
                    background: tStyle.gradient,
                    borderColor: isPicked ? tStyle.accent : tStyle.border,
                    boxShadow: isPicked ? `0 0 0 1.5px ${tStyle.accent}` : 'none',
                  }}
                >
                  <TopicBannerLogoSvg theme={opt.theme} size={30} />
                  <div className="min-w-0 flex-1">
                    <div className="text-[12px] font-bold leading-tight" style={{ color: tStyle.accent }}>
                      {opt.chip}
                    </div>
                    <div className="text-[11px] truncate mt-0.5" style={{ color: 'var(--nagi-ink-secondary)' }}>
                      {opt.text}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </>
      )}

      {/* Rule 15: Floating Frosted Single-Line Bottom Composer HUD Overlay (Real Input + Topic Picker) */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const fallback = currentDraft?.reply ?? '好，我知道了！';
          handleSendText(activeIdx, draftText, fallback);
        }}
        className="absolute bottom-3 left-3.5 right-3.5 z-30 rounded-full p-1.5 border shadow-lg flex items-center gap-1.5"
        style={{
          backgroundColor: 'rgba(255,255,255,0.92)',
          backdropFilter: 'blur(18px)',
          WebkitBackdropFilter: 'blur(18px)',
          borderColor: 'rgba(255,255,255,0.96)',
        }}
      >
        <button
          type="button"
          onClick={() => setPhrasePopoverOpen((v) => !v)}
          aria-label="選擇話題"
          className="w-7 h-7 rounded-full flex items-center justify-center text-[15px] font-bold shrink-0 cursor-pointer transition"
          style={{
            backgroundColor: phrasePopoverOpen ? 'var(--nagi-accent)' : 'rgba(24,34,50,0.07)',
            color: phrasePopoverOpen ? '#FFFFFF' : 'var(--nagi-ink-secondary)',
          }}
        >
          +
        </button>

        <input
          type="text"
          value={draftText}
          onChange={(e) => {
            setDraftText(e.target.value);
            if (selectedTopicIdx !== null) setSelectedTopicIdx(null);
          }}
          disabled={replyTypingThread === activeIdx}
          placeholder="傳訊或點 + 選話題…"
          className="flex-1 min-w-0 bg-transparent px-2 py-1 text-[12px] outline-none placeholder:text-slate-400"
          style={{ color: 'var(--nagi-ink)' }}
        />

        <button
          type="submit"
          disabled={!draftText.trim() || replyTypingThread === activeIdx}
          aria-label="Send"
          className="w-7 h-7 rounded-full flex items-center justify-center text-white shrink-0 transition enabled:cursor-pointer enabled:active:scale-95 disabled:opacity-35 disabled:cursor-not-allowed"
          style={{
            backgroundColor: draftText.trim() ? 'var(--nagi-accent)' : 'rgba(24,34,50,0.35)',
          }}
        >
          <PaperPlaneSendSvg size={13} />
        </button>
      </form>
    </div>
  );
}

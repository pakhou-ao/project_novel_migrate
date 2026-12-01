import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type ReactElement } from 'react';
import type { CharacterMemoryState } from '../../core/characterMemory.ts';
import { decomposeWorldMinutes } from '../../core/clock.ts';
import type { GameAction, GameState, RegistryBundle } from '../../core/types.ts';
import type { UiVariantParams } from '../../design-system/visual-tokens.ts';
import { DEBUG_PLACEHOLDER_SLOTS, getRoomPlaceholderUrl } from '../assets/assetResolver.ts';
import { BrightButton, GlassPanel } from '../primitives/GlassPrimitives.tsx';
import {
  ChevronLeftIcon,
  CloseIcon,
  WeatherSvg,
  type PhoneAppIconKind,
} from '../primitives/VectorIcons.tsx';
import { CalendarStylizedPanel } from './CalendarStylizedPanel.tsx';
import { ContactsStylizedPanel } from './ContactsStylizedPanel.tsx';
import { HealthStylizedPanel } from './HealthStylizedPanel.tsx';
import { InventoryStylizedPanel } from './InventoryStylizedPanel.tsx';
import { MapStylizedPanel } from './MapStylizedPanel.tsx';
import { MessagesStylizedPanel, type ThreadPreviewSpec } from './MessagesStylizedPanel.tsx';
import {
  AppLogoSquircleSvg,
  BatteryMicroSvg,
  SignalBarsMicroSvg,
  WeatherClockHeroCard,
  WifiMicroSvg,
} from './PhoneAppLogos.tsx';
import { SalonStylizedPanel } from './SalonStylizedPanel.tsx';
import { SavesStylizedPanel } from './SavesStylizedPanel.tsx';
import { SettingsStylizedPanel } from './SettingsStylizedPanel.tsx';
import { TasksStylizedPanel } from './TasksStylizedPanel.tsx';
import { SimsBodyCreatorView } from '../sims/SimsBodyCreatorView.tsx';

export type PhoneAppTab =
  | 'home'
  | 'messages'
  | 'calendar'
  | 'salon'
  | 'inventory'
  | 'contacts'
  | 'tasks'
  | 'map'
  | 'health'
  | 'saves'
  | 'settings'
  | 'sims';

const PHONE_APPS: ReadonlyArray<{ id: Exclude<PhoneAppTab, 'home'>; label: string; icon: PhoneAppIconKind }> = [
  { id: 'messages', label: '訊息', icon: 'messages' },
  { id: 'calendar', label: '日曆', icon: 'calendar' },
  { id: 'salon', label: '經營', icon: 'salon' },
  { id: 'tasks', label: '任務', icon: 'tasks' },
  { id: 'map', label: '地圖', icon: 'map' },
  { id: 'inventory', label: '背包', icon: 'inventory' },
  { id: 'contacts', label: '聯絡人', icon: 'contacts' },
  { id: 'health', label: '狀態', icon: 'health' },
  { id: 'sims', label: '塑形鏡', icon: 'sims' },
  { id: 'saves', label: '存檔', icon: 'saves' },
  { id: 'settings', label: '設定', icon: 'settings' },
];

export function MiniPhoneDockButton({
  unreadCount,
  onOpen,
}: {
  unreadCount: number;
  onOpen: () => void;
}): ReactElement {
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label="手機"
      title="開啟隨身手機"
      data-onboarding-target="mini-phone-dock"
      className="group relative w-[44px] h-[72px] rounded-[13px] p-[3px] cursor-pointer transition-all duration-200 hover:-translate-y-1 hover:-rotate-2 active:scale-95 focus:outline-none"
      style={{
        background: 'linear-gradient(155deg, #EFF5F8 0%, #CBD7DF 54%, #AFC0CC 100%)',
        boxShadow:
          '0 10px 22px rgba(43, 58, 66, 0.18), 0 2px 5px rgba(43, 58, 66, 0.10), inset 0 1px 0 rgba(255, 255, 255, 0.85)',
      }}
    >
      {/* Side silver-ceramic power button */}
      <span
        aria-hidden="true"
        className="absolute -right-[2px] top-[19px] w-[2px] h-[11px] rounded-r-full"
        style={{ backgroundColor: '#B8C8D2' }}
      />

      {/* Illuminated Glass Screen */}
      <div
        className="relative w-full h-full rounded-[10px] overflow-hidden flex flex-col justify-between p-[4px]"
        style={{
          background: 'linear-gradient(160deg, #FFFDFB 0%, #EEF6FA 55%, #FAF2E6 100%)',
          boxShadow: 'inset 0 0 0 1px rgba(43, 58, 66, 0.12)',
        }}
      >
        {/* Dynamic Island Cutout */}
        <div className="mx-auto w-[14px] h-[3.5px] rounded-full bg-slate-600/45" />

        {/* Mini App Grid (2x2) */}
        <div className="grid grid-cols-2 gap-[3px] px-[2px] my-auto">
          <span
            className="h-[11px] rounded-[3.5px] flex items-center justify-center"
            style={{ background: 'linear-gradient(135deg, #74CFAF 0%, #52AE8E 100%)' }}
          >
            <span className="w-[4px] h-[3px] rounded-[1px] bg-white/95" />
          </span>
          <span
            className="h-[11px] rounded-[3.5px] flex items-center justify-center"
            style={{ background: 'linear-gradient(135deg, #F7CE8B 0%, #E6A263 100%)' }}
          >
            <span className="w-[4px] h-[4px] rounded-full bg-white/95" />
          </span>
          <span
            className="h-[11px] rounded-[3.5px] flex items-center justify-center"
            style={{ background: 'linear-gradient(135deg, #6ED2D4 0%, #4FA7BD 100%)' }}
          >
            <span className="w-[5px] h-[2px] rounded-full bg-white/95" />
          </span>
          <span
            className="h-[11px] rounded-[3.5px] flex items-center justify-center"
            style={{ background: 'linear-gradient(135deg, #F79E96 0%, #E17280 100%)' }}
          >
            <span className="w-[3.5px] h-[3.5px] rounded-full bg-white/95" />
          </span>
        </div>

        {/* Mini Dock & Home Indicator */}
        <div className="mx-auto w-[16px] h-[2px] rounded-full bg-slate-500/30" />

        {/* Diagonal Specular Glass Sheen */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'linear-gradient(125deg, rgba(255,255,255,0.44) 0%, rgba(255,255,255,0.06) 44%, transparent 45%)',
          }}
        />
      </div>

      {unreadCount > 0 && (
        <span
          className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full text-white text-[10.5px] font-bold flex items-center justify-center tabular-nums shadow-md border border-white"
          style={{ backgroundColor: 'var(--nagi-alert)' }}
        >
          {unreadCount}
        </span>
      )}
    </button>
  );
}

/**
 * Visual-First Bright-Glass Phone OS (`docs/UI_STANDARD.md` Rules 1-12).
 * Clean modular OS shell delegating each sub-app to its stylized progressive-disclosure panel.
 */
export function BrightPhoneOs({
  state,
  registries,
  activeApp,
  onChangeApp,
  variants,
  onChangeVariants,
  typingReplayNonce = 0,
  mapFocusVenueId = null,
  mapFocusNonce = 0,
  onDispatch,
  onLoadState,
  onPushToast,
  onClose,
  onTravelComplete,
  onApplyBodyProfile,
  onCommitFreeChatSummary,
  characterMemoryByNpc,
  onOpenSettlement,
  onStartNewOnboarding,
}: {
  state: GameState;
  registries: RegistryBundle;
  activeApp: PhoneAppTab;
  onChangeApp: (tab: PhoneAppTab) => void;
  variants: UiVariantParams;
  onChangeVariants?: (patch: Partial<UiVariantParams>) => void;
  typingReplayNonce?: number;
  mapFocusVenueId?: string | null;
  mapFocusNonce?: number;
  onDispatch: (action: GameAction) => void;
  onLoadState?: (nextState: GameState) => void;
  onPushToast?: (msg: string) => void;
  onClose?: () => void;
  onTravelComplete?: () => void;
  onApplyBodyProfile?: (profile: { musclePct: number; fatPct: number; globalScalePct: number }) => void;
  onCommitFreeChatSummary?: (npcId: string, summary: string, turns: number) => void;
  characterMemoryByNpc?: Record<string, CharacterMemoryState>;
  onOpenSettlement?: () => void;
  onStartNewOnboarding?: () => void;
}): ReactElement {
  const [selectedThreadIdx, setSelectedThreadIdx] = useState<number | null>(null);
  const [selectedQuestId, setSelectedQuestId] = useState<string | null>(null);
  const [selectedContactIdx, setSelectedContactIdx] = useState<number | null>(null);
  const [bookingReplyState, setBookingReplyState] = useState<'pending' | 'accepted' | 'countered'>('pending');

  const contentViewportRef = useRef<HTMLDivElement>(null);
  const leaveTimerRef = useRef<number | null>(null);
  const rafRefA = useRef<number | null>(null);
  const rafRefB = useRef<number | null>(null);
  const customOriginSetRef = useRef<boolean>(false);

  const [mountedApp, setMountedApp] = useState<Exclude<PhoneAppTab, 'home'> | null>(() =>
    activeApp === 'home' ? null : activeApp
  );
  const mountedAppRef = useRef<Exclude<PhoneAppTab, 'home'> | null>(mountedApp);
  mountedAppRef.current = mountedApp;
  const [appAnimPhase, setAppAnimPhase] = useState<'entering' | 'open' | 'leaving'>(() =>
    activeApp === 'home' ? 'leaving' : 'open'
  );
  const [launchOrigin, setLaunchOrigin] = useState<{ xPct: number; yPct: number }>({ xPct: 50, yPct: 52 });

  const resolveFallbackOrigin = (appId: Exclude<PhoneAppTab, 'home'>): { xPct: number; yPct: number } => {
    const idx = Math.max(0, PHONE_APPS.findIndex((a) => a.id === appId));
    const col = idx % 4;
    const row = Math.floor(idx / 4);
    return {
      xPct: 16 + col * 22.5,
      yPct: 40 + row * 17,
    };
  };

  useEffect(() => {
    if (leaveTimerRef.current !== null) {
      window.clearTimeout(leaveTimerRef.current);
      leaveTimerRef.current = null;
    }
    if (rafRefA.current !== null) {
      window.cancelAnimationFrame(rafRefA.current);
      rafRefA.current = null;
    }
    if (rafRefB.current !== null) {
      window.cancelAnimationFrame(rafRefB.current);
      rafRefB.current = null;
    }

    const curMounted = mountedAppRef.current;

    if (activeApp !== 'home') {
      if (!customOriginSetRef.current) {
        setLaunchOrigin(resolveFallbackOrigin(activeApp));
      }
      customOriginSetRef.current = false;
      if (curMounted !== activeApp) {
        setMountedApp(activeApp);
        setAppAnimPhase('entering');
        rafRefA.current = window.requestAnimationFrame(() => {
          rafRefB.current = window.requestAnimationFrame(() => {
            setAppAnimPhase('open');
          });
        });
      } else {
        setAppAnimPhase('open');
      }
    } else if (curMounted !== null) {
      setLaunchOrigin(resolveFallbackOrigin(curMounted));
      setAppAnimPhase('leaving');
      leaveTimerRef.current = window.setTimeout(() => {
        setMountedApp(null);
        leaveTimerRef.current = null;
      }, 245);
    }

    return () => {
      if (leaveTimerRef.current !== null) window.clearTimeout(leaveTimerRef.current);
      if (rafRefA.current !== null) window.cancelAnimationFrame(rafRefA.current);
      if (rafRefB.current !== null) window.cancelAnimationFrame(rafRefB.current);
    };
  }, [activeApp]);

  const handleLaunchFromHome = (
    appId: Exclude<PhoneAppTab, 'home'>,
    e: ReactMouseEvent<HTMLButtonElement>
  ) => {
    const vp = contentViewportRef.current;
    const btn = e.currentTarget;
    if (vp) {
      const vpRect = vp.getBoundingClientRect();
      const bRect = btn.getBoundingClientRect();
      if (vpRect.width > 0 && vpRect.height > 0) {
        const deadzone = 0.001;
        const minPct = 8;
        const maxPct = 92;
        const clampPct = (v: number) => {
          if (minPct >= maxPct) return minPct;
          if (Math.abs(v - minPct) < deadzone) return minPct;
          return Math.max(minPct, Math.min(maxPct, v));
        };
        setLaunchOrigin({
          xPct: clampPct(((bRect.left + bRect.width * 0.5 - vpRect.left) / vpRect.width) * 100),
          yPct: clampPct(((bRect.top + bRect.height * 0.5 - vpRect.top) / vpRect.height) * 100),
        });
        customOriginSetRef.current = true;
      }
    }
    setSelectedThreadIdx(null);
    setSelectedQuestId(null);
    setSelectedContactIdx(null);
    onChangeApp(appId);
  };

  const cal = registries.gameplay.calendarAndTime;
  const demoStartMin = state.worldMinutes + 180;
  const demoBookingTime = decomposeWorldMinutes(demoStartMin, state.seed, cal);

  const primaryInboxMsg =
    state.phoneInbox.find((m) => m.status === 'pending') ?? state.phoneInbox[0];

  useEffect(() => {
    if (primaryInboxMsg?.status === 'pending') {
      setBookingReplyState('pending');
    } else if (primaryInboxMsg?.status === 'accepted') {
      setBookingReplyState('accepted');
    } else if (primaryInboxMsg?.status === 'countered') {
      setBookingReplyState('countered');
    } else if (state.phoneInbox.length === 0) {
      setBookingReplyState('pending');
    }
  }, [primaryInboxMsg?.messageId, primaryInboxMsg?.status, state.phoneInbox.length]);

  const unreadBadgeCount =
    state.phoneInbox.length > 0
      ? state.unreadPhoneCount
      : bookingReplyState === 'pending'
        ? 1
        : 0;

  const slot0 = DEBUG_PLACEHOLDER_SLOTS[0];
  const slot1 = DEBUG_PLACEHOLDER_SLOTS[1];
  const slot2 = DEBUG_PLACEHOLDER_SLOTS[2];

  const threadPreviews: ThreadPreviewSpec[] = [
    {
      id: primaryInboxMsg?.messageId ?? 'demo_msg_ph_slot_1',
      messageId: primaryInboxMsg?.messageId,
      npcId: primaryInboxMsg?.npcId ?? slot0.slotKey,
      slot: slot0,
      time: '11:00',
      snippet: `請問今天 ${demoBookingTime.timeHHMM} 有位置嗎？`,
      secondSnippet: '想預約 90 分鐘標準調理',
      historySnippet: '上次路過銀座看到店面氣氛滿安靜的',
      historyTime: '昨日',
      unread: primaryInboxMsg ? primaryInboxMsg.unread : bookingReplyState === 'pending',
      category: 'booking',
    },
    {
      id: 'thread_ph_slot_2',
      npcId: slot1.slotKey,
      slot: slot1,
      time: '昨日',
      snippet: '上次按完肩膀鬆很多，謝啦',
      secondSnippet: '下週有空我再敲你約時間',
      historySnippet: '這陣子案子多，肩頸比較緊',
      historyTime: '週四',
      unread: false,
      category: 'regular',
    },
    {
      id: 'thread_ph_slot_3',
      npcId: slot2.slotKey,
      slot: slot2,
      time: '週五',
      snippet: '錢湯那邊今晚人好像不多',
      secondSnippet: '待會要不要過去泡一下？',
      historySnippet: '運河那邊新換了檜木水溫剛剛好',
      historyTime: '週三',
      unread: false,
      category: 'regular',
    },
  ];

  useEffect(() => {
    if (typingReplayNonce > 0 && variants.messagesFlow === 'two_level_a' && selectedThreadIdx === null) {
      setSelectedThreadIdx(0);
    }
  }, [typingReplayNonce, variants.messagesFlow, selectedThreadIdx]);

  useEffect(() => {
    if (activeApp !== 'tasks') setSelectedQuestId(null);
    if (activeApp !== 'contacts') setSelectedContactIdx(null);
  }, [activeApp]);

  const homeWallpaperUrl =
    getRoomPlaceholderUrl('spa_hq__courtyard_terrace') ?? '/_temp_placeholders/rooms/spa_hq_lobby_2k.webp';

  const handleBack = () => {
    if (activeApp === 'messages' && variants.messagesFlow === 'two_level_a' && selectedThreadIdx !== null) {
      setSelectedThreadIdx(null);
      return;
    }
    if (activeApp === 'tasks' && selectedQuestId !== null) {
      setSelectedQuestId(null);
      return;
    }
    if (activeApp === 'contacts' && selectedContactIdx !== null) {
      setSelectedContactIdx(null);
      return;
    }
    setSelectedThreadIdx(null);
    setSelectedQuestId(null);
    setSelectedContactIdx(null);
    onChangeApp('home');
  };

  const handleAcceptBooking = () => {
    const firstPending = state.phoneInbox.find((m) => m.status === 'pending');
    if (firstPending) {
      onDispatch({ type: 'ACCEPT_PHONE_BOOKING', messageId: firstPending.messageId });
    }
    setBookingReplyState('accepted');
  };

  const handleCounterBooking = (newStartWorldMin: number) => {
    const firstPending = state.phoneInbox.find((m) => m.status === 'pending');
    if (firstPending) {
      onDispatch({
        type: 'COUNTER_PROPOSE_BOOKING',
        messageId: firstPending.messageId,
        newStartWorldMin,
      });
    }
    setBookingReplyState('countered');
  };

  const isInChatThread =
    activeApp === 'messages' && (variants.messagesFlow !== 'two_level_a' || selectedThreadIdx !== null);
  const activeThread =
    threadPreviews[variants.messagesFlow === 'two_level_a' ? (selectedThreadIdx ?? 0) : 0] ?? threadPreviews[0];

  const centeredHeaderTitle = isInChatThread
    ? activeThread.slot.displayName
    : activeApp === 'tasks' && selectedQuestId !== null
      ? '委託詳情'
      : activeApp === 'contacts'
        ? selectedContactIdx !== null
          ? DEBUG_PLACEHOLDER_SLOTS[selectedContactIdx]?.displayName ?? '人物圖鑑'
          : '人物圖鑑'
        : activeApp === 'map'
          ? '地圖'
          : activeApp === 'health'
            ? '生理狀態'
            : activeApp === 'saves'
              ? '存檔紀錄'
              : activeApp === 'settings'
                ? '系統設定'
                : activeApp === 'sims'
                  ? '塑形鏡'
                  : null;

  const renderHomeLayer = (): ReactElement => {
    const appVisible = mountedApp !== null && appAnimPhase !== 'leaving';
    return (
      <div
        aria-hidden={appVisible}
        className={`absolute inset-0 overflow-y-auto nagi-scroll px-3.5 pb-4 flex flex-col justify-between pt-2 transition-[transform,opacity,filter] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          appVisible
            ? 'scale-[0.92] opacity-20 blur-[4px] pointer-events-none'
            : 'scale-100 opacity-100 blur-0'
        }`}
      >
        <div className="space-y-4">
          {variants.homeHeroStyle === 'minimal_clock_b' ? (
            <div className="flex flex-col items-center justify-center pt-5 pb-3 select-none">
              <div
                className="text-[52px] font-light tracking-tight leading-none tabular-nums"
                style={{ color: 'var(--nagi-ink)' }}
              >
                {state.clock.timeHHMM}
              </div>
              <div
                className="mt-2 flex items-center gap-1.5 text-[13px] font-medium"
                style={{ color: 'var(--nagi-ink-secondary)' }}
              >
                <span>{state.clock.dateKey}</span>
                <span>{state.clock.weekdayShort}</span>
                <WeatherSvg kind={state.clock.weather} size={15} />
              </div>
            </div>
          ) : (
            <WeatherClockHeroCard
              clock={state.clock}
              onOpenCalendar={() => onChangeApp('calendar')}
            />
          )}

          <div className="grid grid-cols-4 gap-y-3.5 gap-x-2.5 px-1 pt-0.5">
            {PHONE_APPS.map((app) => {
              const badge = app.id === 'messages' ? unreadBadgeCount : 0;
              return (
                <button
                  key={app.id}
                  type="button"
                  data-onboarding-target={`phone-app-${app.id}`}
                  onClick={(e) => handleLaunchFromHome(app.id, e)}
                  className="flex flex-col items-center gap-1.5 bg-transparent border-0 p-0 cursor-pointer group"
                  aria-label={app.label}
                >
                  <div className="relative rounded-[14px] transition-transform duration-150 group-hover:-translate-y-0.5 group-active:scale-90 shadow-[0_4px_10px_rgba(15,23,42,0.06)]">
                    <AppLogoSquircleSvg kind={app.icon} size={50} />
                    {badge > 0 && (
                      <span
                        className="absolute -top-1.5 -right-1.5 min-w-[19px] h-[19px] px-1 rounded-full text-white text-[11px] font-bold flex items-center justify-center tabular-nums shadow-sm"
                        style={{ backgroundColor: 'var(--nagi-alert)' }}
                      >
                        {badge}
                      </span>
                    )}
                  </div>
                  {variants.homeLabels === 'labeled' && (
                    <span
                      className="text-[11px] font-medium leading-none"
                      style={{ color: 'var(--nagi-ink)' }}
                    >
                      {app.label}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <div className="pt-4 flex justify-center pointer-events-none">
          <span className="w-28 h-1 rounded-full bg-slate-900/18" />
        </div>
      </div>
    );
  };

  return (
    <GlassPanel strong className="relative w-full h-full flex flex-col overflow-hidden">
      {/* Persistent Soft Luminous Wallpaper Behind Home & App Spring Layer */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden">
        <img
          src={homeWallpaperUrl}
          alt=""
          className="w-full h-full object-cover scale-110 blur-[20px] opacity-38"
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(180deg, rgba(255,255,255,0.62) 0%, rgba(255,255,255,0.36) 52%, rgba(255,255,255,0.68) 100%)',
          }}
        />
      </div>

      {/* Subtle Smartphone Top Speaker Slit */}
      <div className="relative z-20 flex justify-center pt-1.5 pointer-events-none">
        <span className="w-14 h-[3px] rounded-full bg-slate-900/12" />
      </div>

      {/* Rule 16: Uniform Height (`h-10`) Minimal Smartphone Status Strip */}
      <div className="relative z-10 h-10 px-4 flex items-center justify-between shrink-0">
        {activeApp === 'home' ? (
          <>
            <div className="flex items-center gap-1.5" style={{ color: 'var(--nagi-ink)' }}>
              <span className="text-[11px] font-bold tracking-wide opacity-80">Nagi</span>
              <SignalBarsMicroSvg size={13} />
              <WifiMicroSvg size={13} />
            </div>
            <div className="flex items-center gap-2" style={{ color: 'var(--nagi-ink)' }}>
              <BatteryMicroSvg size={20} />
              {onClose && (
                <BrightButton variant="ghost" onClick={onClose} title="收起" dataOnboardingTarget="phone-close-btn">
                  <CloseIcon size={16} />
                </BrightButton>
              )}
            </div>
          </>
        ) : (
          <>
            <div className="flex items-center">
              <button
                type="button"
                data-onboarding-target="phone-nav-back"
                onClick={handleBack}
                aria-label="Back"
                className="w-8 h-8 -ml-1.5 rounded-full flex items-center justify-center transition active:scale-95 cursor-pointer hover:bg-slate-900/6"
                style={{ color: 'var(--nagi-ink)' }}
              >
                <ChevronLeftIcon size={21} />
              </button>
            </div>

            {centeredHeaderTitle && (
              <span
                className="absolute left-1/2 -translate-x-1/2 text-[15px] font-bold tracking-tight truncate max-w-[48%] pointer-events-none"
                style={{ color: 'var(--nagi-ink)' }}
              >
                {centeredHeaderTitle}
              </span>
            )}

            <div className="flex items-center gap-2.5" style={{ color: 'var(--nagi-ink)' }}>
              {activeApp === 'salon' && (
                <span className="text-[12px] font-bold tabular-nums" style={{ color: 'var(--nagi-ink)' }}>
                  ¥{state.economy.cash.toLocaleString('en-US')}
                </span>
              )}
              <SignalBarsMicroSvg size={12} />
              <BatteryMicroSvg size={19} />
              {onClose && (
                <BrightButton variant="ghost" onClick={onClose} title="收起" dataOnboardingTarget="phone-close-btn">
                  <CloseIcon size={16} />
                </BrightButton>
              )}
            </div>
          </>
        )}
      </div>

      {/* Main Content Area: Persistent Home Layer + Icon-Anchored App Morph Layer (`#1`, `#11`) */}
      <div ref={contentViewportRef} className="relative z-10 flex-1 min-h-0 overflow-hidden">
        {renderHomeLayer()}

        {mountedApp !== null && (
          <div
            className={`absolute inset-0 z-10 overflow-hidden flex flex-col transition-[transform,opacity,border-radius] duration-[280ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
              appAnimPhase === 'open'
                ? 'scale-100 opacity-100 rounded-none'
                : 'scale-[0.22] opacity-0 rounded-[32px] pointer-events-none'
            }`}
            style={{
              transformOrigin: `${launchOrigin.xPct.toFixed(1)}% ${launchOrigin.yPct.toFixed(1)}%`,
              background:
                'linear-gradient(180deg, rgba(255,255,255,0.82) 0%, rgba(246,250,252,0.88) 100%)',
              backdropFilter: 'blur(20px)',
              WebkitBackdropFilter: 'blur(20px)',
            }}
          >
            {mountedApp === 'messages' && (
              <div
                key={isInChatThread ? `msg_t_${selectedThreadIdx}` : 'msg_list'}
                className="nagi-tab-content-glide h-full"
                style={{ ['--nagi-tab-dir' as string]: isInChatThread ? '16px' : '-16px' }}
              >
                <MessagesStylizedPanel
                  state={state}
                  registries={registries}
                  threads={threadPreviews}
                  messagesFlow={variants.messagesFlow}
                  selectedThreadIdx={selectedThreadIdx}
                  onSelectThread={setSelectedThreadIdx}
                  bookingCardStyle={variants.bookingCardStyle}
                  bookingReplyState={bookingReplyState}
                  demoStartMin={demoStartMin}
                  typingReplayNonce={typingReplayNonce}
                  onAcceptBooking={handleAcceptBooking}
                  onCounterBooking={(startMin) => handleCounterBooking(startMin)}
                  onDispatch={onDispatch}
                  onCommitFreeChatSummary={onCommitFreeChatSummary}
                  characterMemoryByNpc={characterMemoryByNpc}
                />
              </div>
            )}

            {mountedApp === 'calendar' && (
              <div className="h-full overflow-y-auto nagi-scroll px-3.5 pb-4">
                <CalendarStylizedPanel
                  state={state}
                  registries={registries}
                  calendarView={variants.calendarView}
                  onChangeCalendarView={(view) => onChangeVariants?.({ calendarView: view })}
                  bookingReplyState={bookingReplyState}
                  demoStartMin={demoStartMin}
                  onJumpToMessagesThread={(idx) => {
                    setSelectedThreadIdx(idx);
                    onChangeApp('messages');
                  }}
                  onDispatch={onDispatch}
                />
              </div>
            )}

            {mountedApp === 'salon' && (
              <SalonStylizedPanel
                state={state}
                registries={registries}
                cardLayout={variants.cardLayout}
                onDispatch={onDispatch}
                onOpenSettlement={onOpenSettlement}
              />
            )}

            {mountedApp === 'map' && (
              <MapStylizedPanel
                state={state}
                registries={registries}
                onDispatch={onDispatch}
                focusVenueId={mapFocusVenueId}
                focusNonce={mapFocusNonce}
                onTravelComplete={onTravelComplete}
              />
            )}

            {mountedApp === 'inventory' && (
              <InventoryStylizedPanel
                state={state}
                registries={registries}
                layoutVariant={variants.collectionLayout}
                onDispatch={onDispatch}
              />
            )}

            {mountedApp === 'contacts' && (
              <div
                key={selectedContactIdx !== null ? `codex_det_${selectedContactIdx}` : 'codex_list'}
                className="nagi-tab-content-glide h-full overflow-y-auto nagi-scroll px-3.5 pb-4"
                style={{ ['--nagi-tab-dir' as string]: selectedContactIdx !== null ? '16px' : '-16px' }}
              >
                <ContactsStylizedPanel
                  slots={DEBUG_PLACEHOLDER_SLOTS}
                  layoutVariant={variants.collectionLayout}
                  selectedContactIdx={selectedContactIdx}
                  onSelectContact={setSelectedContactIdx}
                />
              </div>
            )}

            {mountedApp === 'tasks' && (
              <div
                key={selectedQuestId ? `task_det_${selectedQuestId}` : 'task_list'}
                className="nagi-tab-content-glide h-full"
                style={{ ['--nagi-tab-dir' as string]: selectedQuestId ? '16px' : '-16px' }}
              >
                <TasksStylizedPanel
                  state={state}
                  registries={registries}
                  taskStyle={variants.taskStyle}
                  taskArtMode={variants.taskArtMode}
                  selectedQuestId={selectedQuestId}
                  onSelectQuest={setSelectedQuestId}
                  onJumpToApp={(tab) => {
                    if (tab === 'messages') setSelectedThreadIdx(0);
                    onChangeApp(tab);
                  }}
                  onPushToast={onPushToast}
                />
              </div>
            )}

            {mountedApp === 'health' && (
              <HealthStylizedPanel
                state={state}
                iconSet={variants.needIconsSet}
                onDispatch={onDispatch}
              />
            )}

            {mountedApp === 'saves' && (
              <SavesStylizedPanel
                state={state}
                registries={registries}
                onLoadState={onLoadState}
                onPushToast={onPushToast}
              />
            )}

            {mountedApp === 'settings' && (
              <SettingsStylizedPanel
                state={state}
                onDispatch={onDispatch}
                onStartNewOnboarding={onStartNewOnboarding}
              />
            )}

            {mountedApp === 'sims' && (
              <SimsBodyCreatorView
                embedded
                onApplyBodyProfile={onApplyBodyProfile}
                onBackToWorkbench={() => {
                  onChangeApp('home');
                  onPushToast?.('已套用塑形鏡體態設定');
                }}
              />
            )}
          </div>
        )}
      </div>
    </GlassPanel>
  );
}

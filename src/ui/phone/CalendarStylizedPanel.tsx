import { useState, type ReactElement } from 'react';
import { decomposeWorldMinutes } from '../../core/clock.ts';
import type { GameAction, GameState, RegistryBundle, SeasonId } from '../../core/types.ts';
import { DEBUG_PLACEHOLDER_SLOTS } from '../assets/assetResolver.ts';
import { SlidingSegmentedTabs } from '../primitives/GlassPrimitives.tsx';
import { ChatBubbleMiniIcon, ChevronLeftIcon } from '../primitives/VectorIcons.tsx';
import { CraftedReservationTicketCard } from './PhoneAppLogos.tsx';

function SakuraCrestSvg({ size = 14 }: { size?: number }): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="6.2" r="3.4" fill="#F294A8" />
      <circle cx="17.5" cy="10.2" r="3.4" fill="#F5A7B8" />
      <circle cx="15.4" cy="16.6" r="3.4" fill="#F294A8" />
      <circle cx="8.6" cy="16.6" r="3.4" fill="#F5A7B8" />
      <circle cx="6.5" cy="10.2" r="3.4" fill="#F294A8" />
      <circle cx="12" cy="12" r="2.2" fill="#FFE699" />
    </svg>
  );
}

function SunriseGlyphSvg({ size = 15 }: { size?: number }): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M4 17.5h16" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
      <path d="M7.5 14.5a4.5 4.5 0 0 1 9 0" fill="#F6C868" stroke="currentColor" strokeWidth="1.6" />
      <path d="M12 5v2.5M6.2 7.8l1.6 1.6M17.8 7.8l-1.6 1.6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function SeasonBannerArt({ season }: { season: SeasonId }): ReactElement {
  if (season === 'spring') {
    return (
      <svg
        viewBox="0 0 320 68"
        fill="none"
        className="absolute inset-0 w-full h-full pointer-events-none"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
      >
        <path
          d="M0 54c48-16 96-6 146 4 46 10 92-12 174-24v34H0V54Z"
          fill="#FADCE3"
          fillOpacity="0.45"
        />
        {/* Crisp stylized sakura cluster on left-center background */}
        <g transform="translate(110 8)" opacity="0.72">
          <circle cx="16" cy="12" r="4" fill="#F3A2B5" />
          <circle cx="22" cy="16.5" r="4" fill="#F7B7C6" />
          <circle cx="19.5" cy="23.5" r="4" fill="#F3A2B5" />
          <circle cx="12.5" cy="23.5" r="4" fill="#F7B7C6" />
          <circle cx="10" cy="16.5" r="4" fill="#F3A2B5" />
          <circle cx="16" cy="18" r="2.5" fill="#FFE69B" />
        </g>
        <ellipse cx="148" cy="42" rx="4.5" ry="2.2" transform="rotate(-24 148 42)" fill="#F39EB1" opacity="0.6" />
        <ellipse cx="92" cy="48" rx="3.8" ry="1.8" transform="rotate(18 92 48)" fill="#F7B7C6" opacity="0.65" />
      </svg>
    );
  }
  if (season === 'summer') {
    return (
      <svg viewBox="0 0 320 68" fill="none" className="absolute inset-0 w-full h-full pointer-events-none" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <path d="M0 48c55-18 110 8 170-4 58-12 96 10 150-6v30H0V48Z" fill="#BAE5F0" fillOpacity="0.48" />
        <circle cx="140" cy="20" r="10" fill="#FFE282" opacity="0.55" />
      </svg>
    );
  }
  if (season === 'autumn') {
    return (
      <svg viewBox="0 0 320 68" fill="none" className="absolute inset-0 w-full h-full pointer-events-none" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <path d="M0 52c60-14 120 4 185-8 50-10 92 8 135-6v30H0V52Z" fill="#F3D6B1" fillOpacity="0.48" />
        <path d="M126 16c6 0 11 5 11 11l-11 4-11-4c0-6 5-11 11-11Z" fill="#E39D4E" opacity="0.5" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 320 68" fill="none" className="absolute inset-0 w-full h-full pointer-events-none" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <path d="M0 52c65-10 130 6 195-6 48-8 85 4 125-4v26H0V52Z" fill="#D4E4F5" fillOpacity="0.55" />
      <circle cx="136" cy="20" r="3" fill="#FFFFFF" opacity="0.9" />
      <circle cx="152" cy="34" r="2.2" fill="#FFFFFF" opacity="0.85" />
    </svg>
  );
}

const SEASON_META: Record<SeasonId, { label: string; bg: string; pillBg: string; pillInk: string }> = {
  spring: {
    label: '春 · SPRING',
    bg: 'linear-gradient(135deg, #FFF7F9 0%, #EFF6F8 100%)',
    pillBg: 'rgba(235, 134, 156, 0.16)',
    pillInk: '#9C4256',
  },
  summer: {
    label: '夏 · SUMMER',
    bg: 'linear-gradient(135deg, #F0FAFD 0%, #E3F3F8 100%)',
    pillBg: 'rgba(72, 168, 198, 0.16)',
    pillInk: '#286E84',
  },
  autumn: {
    label: '秋 · AUTUMN',
    bg: 'linear-gradient(135deg, #FEF8EE 0%, #F8ECDC 100%)',
    pillBg: 'rgba(196, 134, 62, 0.16)',
    pillInk: '#7E4F1D',
  },
  winter: {
    label: '冬 · WINTER',
    bg: 'linear-gradient(135deg, #F4F8FD 0%, #E7F0FA 100%)',
    pillBg: 'rgba(104, 140, 184, 0.16)',
    pillInk: '#3D5B80',
  },
};

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

const ALARM_PRESETS: ReadonlyArray<{ min: number; label: string }> = [
  { min: 390, label: '06:30' },
  { min: 420, label: '07:00' },
  { min: 450, label: '07:30' },
  { min: 480, label: '08:00' },
  { min: 540, label: '09:00' },
];

const WEEKDAYS_MON_FIRST = ['一', '二', '三', '四', '五', '六', '日'] as const;
const WEEKDAYS_EN_MON_FIRST = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

const GRID_START_HOUR = 8;
const GRID_END_HOUR = 22;
const HOUR_ROW_PX = 42;
const GRID_HOURS = Array.from(
  { length: GRID_END_HOUR - GRID_START_HOUR + 1 },
  (_, idx) => GRID_START_HOUR + idx
);

function formatMinHHMM(minOfDay: number): string {
  const hh = String(Math.floor(minOfDay / 60)).padStart(2, '0');
  const mm = String(minOfDay % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

/**
 * Stylized Dual-Mode Salon Calendar (`UI_STANDARD` Rules 1-16):
 * - Seasonal Artwork Banner (`Spring` / `Summer` / `Autumn` / `Winter`) + Alarm Clock Popover
 * - Real 7-day paged week strip (`Mon..Sun` across full `01..30` month — zero awkward jumps)
 * - Fixed uniform hourly grid (`08:00..22:00`, `42px/hr`) with proportional event blocks & live time line
 */
export function CalendarStylizedPanel({
  state,
  registries,
  calendarView,
  onChangeCalendarView,
  bookingReplyState,
  demoStartMin,
  onJumpToMessagesThread,
  onDispatch,
}: {
  state: GameState;
  registries: RegistryBundle;
  calendarView: 'timeline_a' | 'month_grid_b';
  onChangeCalendarView: (view: 'timeline_a' | 'month_grid_b') => void;
  bookingReplyState: 'pending' | 'accepted' | 'countered';
  demoStartMin: number;
  onJumpToMessagesThread: (threadIdx: number) => void;
  onDispatch: (action: GameAction) => void;
}): ReactElement {
  const [selectedDay, setSelectedDay] = useState<number>(state.clock.dayOfMonth);
  const [alarmPopoverOpen, setAlarmPopoverOpen] = useState<boolean>(false);

  const cal = registries.gameplay.calendarAndTime;
  const debtCfg = registries.gameplay.salonOperations.debtAndEquity;
  const currentMonthDef = cal.months.find((m) => m.month === state.clock.month) ?? cal.months[3];
  const monthDaysCount = currentMonthDef.days;
  const monthFullName = MONTH_NAMES[state.clock.month - 1] ?? state.clock.monthShort;
  const seasonMeta = SEASON_META[state.clock.season];

  const demoSnap = decomposeWorldMinutes(demoStartMin, state.seed, cal);
  const demoEndSnap = decomposeWorldMinutes(demoStartMin + 90, state.seed, cal);
  const slot0 = DEBUG_PLACEHOLDER_SLOTS[0];
  const npcKeys = Object.keys(state.npcs);

  const apptsByDay = new Map<
    number,
    Array<{
      appointmentId: string;
      startTime: string;
      endTime: string;
      startMinuteOfDay: number;
      durationMin: number;
      guestIdx: number;
    }>
  >();

  state.appointments.forEach((a) => {
    const st = decomposeWorldMinutes(a.startWorldMin, state.seed, cal);
    const en = decomposeWorldMinutes(a.endWorldMin, state.seed, cal);
    if (st.month === state.clock.month) {
      const list = apptsByDay.get(st.dayOfMonth) ?? [];
      const keyIdx = npcKeys.indexOf(a.npcId);
      const guestIdx =
        a.sourceChannel === 'inbound_phone' || keyIdx <= 0
          ? 0
          : keyIdx % DEBUG_PLACEHOLDER_SLOTS.length;
      list.push({
        appointmentId: a.appointmentId,
        startTime: st.timeHHMM,
        endTime: en.timeHHMM,
        startMinuteOfDay: st.minuteOfDay,
        durationMin: Math.max(15, a.endWorldMin - a.startWorldMin),
        guestIdx,
      });
      apptsByDay.set(st.dayOfMonth, list);
    }
  });

  const hasPendingOnDay = (day: number): boolean =>
    bookingReplyState === 'pending' && demoSnap.month === state.clock.month && demoSnap.dayOfMonth === day;

  const holidayForDay = (day: number) =>
    cal.annualCalendarEvents.find((ev) => ev.month === state.clock.month && ev.day === day) ?? null;

  const isMonthEndDay = (day: number): boolean => day === monthDaysCount;

  const selectedAppts = apptsByDay.get(selectedDay) ?? [];
  const selectedHasPending = hasPendingOnDay(selectedDay);
  const selectedHoliday = holidayForDay(selectedDay);
  const selectedIsMonthEnd = isMonthEndDay(selectedDay);

  const dayStr = String(selectedDay).padStart(2, '0');
  const selectedDateKey = `${state.clock.monthShort} ${dayStr}`;
  const selectedWeekdayShort = WEEKDAYS_EN_MON_FIRST[(selectedDay - 1) % 7];

  // Real 7-day paged week strip (`Mon..Sun`, covers `01..30` without awkward jumps)
  const totalWeeks = Math.ceil(monthDaysCount / 7);
  const weekIdx = Math.floor((selectedDay - 1) / 7);
  const weekStartDay = weekIdx * 7 + 1;
  const weekEndDay = Math.min(monthDaysCount, weekStartDay + 6);
  const weekSlots = Array.from({ length: 7 }, (_, i) => weekStartDay + i);

  const gridTotalHeightPx = GRID_HOURS.length * HOUR_ROW_PX;
  const gridOriginMin = GRID_START_HOUR * 60;
  const clampGridTop = (minOfDay: number) =>
    Math.max(0, Math.min(gridTotalHeightPx - 24, ((minOfDay - gridOriginMin) / 60) * HOUR_ROW_PX));

  const isTodaySelected = selectedDay === state.clock.dayOfMonth;
  const nowInGrid =
    isTodaySelected &&
    state.clock.minuteOfDay >= gridOriginMin &&
    state.clock.minuteOfDay <= (GRID_END_HOUR + 1) * 60;
  const nowTopPx = ((state.clock.minuteOfDay - gridOriginMin) / 60) * HOUR_ROW_PX;

  const renderDayCards = () => {
    const hasAnything =
      selectedAppts.length > 0 || selectedHasPending || selectedHoliday !== null || selectedIsMonthEnd;

    if (!hasAnything) {
      return (
        <div
          className="rounded-2xl py-6 flex items-center justify-center border border-dashed"
          style={{
            borderColor: 'rgba(69, 104, 114, 0.18)',
            backgroundColor: 'rgba(255,255,255,0.45)',
            color: 'var(--nagi-ink-muted)',
          }}
        >
          <span className="text-[12px] font-bold">無排程</span>
        </div>
      );
    }

    return (
      <div className="space-y-2">
        {selectedAppts.map((ap) => {
          const guest = DEBUG_PLACEHOLDER_SLOTS[ap.guestIdx] ?? slot0;
          return (
            <CraftedReservationTicketCard
              key={ap.appointmentId}
              compact
              dateKey={`${selectedDateKey} ${selectedWeekdayShort}`}
              startTime={ap.startTime}
              endTime={ap.endTime}
              serviceTitle="標準調理"
              durationMin={ap.durationMin}
              guestName={guest.displayName}
              guestAvatarUrl={guest.tachiUrl}
              status="scheduled"
            />
          );
        })}

        {selectedHasPending && (
          <button
            type="button"
            onClick={() => onJumpToMessagesThread(0)}
            className="w-full rounded-2xl p-3 flex items-center justify-between gap-2.5 text-left border border-dashed cursor-pointer transition hover:brightness-[0.99] active:scale-[0.99]"
            style={{
              backgroundColor: 'rgba(255,255,255,0.72)',
              borderColor: 'var(--nagi-alert)',
            }}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <img
                src={slot0.tachiUrl}
                alt={slot0.displayName}
                className="w-9 h-9 rounded-full object-cover object-top shrink-0"
              />
              <div className="min-w-0">
                <div className="text-[13px] font-bold tabular-nums" style={{ color: 'var(--nagi-ink)' }}>
                  {demoSnap.timeHHMM} – {demoEndSnap.timeHHMM}
                </div>
                <div className="text-[12px] truncate" style={{ color: 'var(--nagi-ink-secondary)' }}>
                  {slot0.displayName} · 標準調理 90m
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <span
                className="px-2 py-0.5 rounded-full text-[11px] font-bold text-white"
                style={{ backgroundColor: 'var(--nagi-alert)' }}
              >
                待確認
              </span>
              <span style={{ color: 'var(--nagi-accent)' }}>
                <ChatBubbleMiniIcon size={15} />
              </span>
            </div>
          </button>
        )}

        {selectedHoliday && (
          <div
            className="rounded-2xl px-3.5 py-2.5 flex items-center justify-between border"
            style={{
              background: 'linear-gradient(90deg, #FCECEF 0%, #FFF7F8 100%)',
              borderColor: 'rgba(232, 122, 144, 0.25)',
            }}
          >
            <div className="flex items-center gap-2.5">
              <SakuraCrestSvg size={20} />
              <span className="text-[13px] font-bold" style={{ color: '#8A3B4C' }}>
                {selectedHoliday.label}
              </span>
            </div>
            <span className="text-[11px] font-bold tabular-nums" style={{ color: '#B45B6E' }}>
              {selectedDateKey}
            </span>
          </div>
        )}

        {selectedIsMonthEnd && (
          <div
            className="rounded-2xl px-3.5 py-2.5 flex items-center justify-between border"
            style={{
              background: 'linear-gradient(90deg, #FBF3E4 0%, #FFFDF9 100%)',
              borderColor: 'rgba(184, 144, 102, 0.35)',
            }}
          >
            <div className="flex items-center gap-2">
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <polygon points="8,1 15,8 8,15 1,8" fill="var(--nagi-warm)" />
              </svg>
              <span className="text-[13px] font-bold" style={{ color: '#6E4C24' }}>
                月底帳務結算
              </span>
            </div>
            <span className="text-[12px] font-bold tabular-nums" style={{ color: 'var(--nagi-warm)' }}>
              ¥{debtCfg.minimumAssessmentInstallment.toLocaleString('en-US')}
            </span>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-2.5 pt-1">
      {/* 1. Seasonal Top Header Banner + Rule-13 Alarm Clock Popover + Mode Switch */}
      <div className="relative">
        <div
          className="relative h-[60px] rounded-[22px] px-3.5 flex items-center justify-between gap-2 shadow-sm border overflow-hidden"
          style={{
            background: seasonMeta.bg,
            borderColor: 'rgba(255,255,255,0.96)',
          }}
        >
          <SeasonBannerArt season={state.clock.season} />

          <div className="relative z-10 flex flex-col justify-center min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-[20px] font-bold tracking-tight leading-none" style={{ color: 'var(--nagi-ink)' }}>
                {monthFullName}
              </span>
              <span
                className="px-2 py-0.5 rounded-full text-[10px] font-bold tracking-wide shrink-0"
                style={{ backgroundColor: seasonMeta.pillBg, color: seasonMeta.pillInk }}
              >
                {seasonMeta.label}
              </span>
            </div>
          </div>

          <div className="relative z-10 flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setAlarmPopoverOpen((v) => !v)}
              aria-label="起床鬧鐘"
              className="h-7 px-2 rounded-xl inline-flex items-center gap-1 text-[11px] font-bold tabular-nums cursor-pointer transition border"
              style={{
                backgroundColor: alarmPopoverOpen ? 'var(--nagi-card-gold)' : 'rgba(255,255,255,0.72)',
                borderColor: alarmPopoverOpen ? 'rgba(184,144,102,0.45)' : 'rgba(24,34,50,0.06)',
                color: alarmPopoverOpen ? '#7D5524' : 'var(--nagi-ink-secondary)',
              }}
            >
              <span style={{ color: 'var(--nagi-warm)' }}>
                <SunriseGlyphSvg size={13} />
              </span>
              <span>{formatMinHHMM(state.needs.alarmMinuteOfDay)}</span>
            </button>

            <SlidingSegmentedTabs
              size="sm"
              tabs={[
                { id: 'timeline_a', label: '日程' },
                { id: 'month_grid_b', label: '月曆' },
              ]}
              active={calendarView}
              onChange={(mode) => {
                setAlarmPopoverOpen(false);
                onChangeCalendarView(mode);
              }}
            />
          </div>
        </div>

        {/* Rule 13 Floating Alarm Popover */}
        {alarmPopoverOpen && (
          <div
            className="nagi-dropdown-pop absolute right-0 top-[66px] z-40 rounded-2xl p-2 shadow-lg border flex items-center gap-1"
            style={{
              backgroundColor: 'rgba(255, 255, 255, 0.96)',
              backdropFilter: 'blur(16px)',
              borderColor: 'rgba(69,104,114,0.18)',
            }}
          >
            {ALARM_PRESETS.map((p) => {
              const active = state.needs.alarmMinuteOfDay === p.min;
              return (
                <button
                  key={p.min}
                  type="button"
                  onClick={() => {
                    onDispatch({ type: 'SET_ALARM', alarmMinuteOfDay: p.min });
                    setAlarmPopoverOpen(false);
                  }}
                  className="px-2 py-1 rounded-lg text-[11px] font-bold tabular-nums cursor-pointer transition"
                  style={{
                    backgroundColor: active ? 'var(--nagi-warm)' : 'rgba(24,34,50,0.05)',
                    color: active ? '#FFFFFF' : 'var(--nagi-ink-secondary)',
                  }}
                >
                  {p.label}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* 2A. TIMELINE MODE */}
      {calendarView === 'timeline_a' ? (
        <div key="cal_timeline" className="nagi-tab-content-glide space-y-2.5">
          {/* Week Paging Micro-Bar + True 7-Day (`Mon..Sun`) Strip */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between px-1">
              <span className="text-[11px] font-bold tabular-nums" style={{ color: 'var(--nagi-ink-muted)' }}>
                第 {weekIdx + 1} 週 · {state.clock.monthShort} {String(weekStartDay).padStart(2, '0')}–
                {String(weekEndDay).padStart(2, '0')}
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={weekIdx === 0}
                  onClick={() => setSelectedDay(Math.max(1, (weekIdx - 1) * 7 + 1))}
                  aria-label="上一週"
                  className="w-6 h-6 rounded-full flex items-center justify-center bg-white/75 border border-white cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed transition hover:bg-white"
                  style={{ color: 'var(--nagi-ink-secondary)' }}
                >
                  <ChevronLeftIcon size={13} />
                </button>
                <button
                  type="button"
                  disabled={weekIdx >= totalWeeks - 1}
                  onClick={() => setSelectedDay(Math.min(monthDaysCount, (weekIdx + 1) * 7 + 1))}
                  aria-label="下一週"
                  className="w-6 h-6 rounded-full flex items-center justify-center bg-white/75 border border-white cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed transition hover:bg-white"
                  style={{ color: 'var(--nagi-ink-secondary)' }}
                >
                  <span className="rotate-180 inline-flex">
                    <ChevronLeftIcon size={13} />
                  </span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1">
              {weekSlots.map((day) => {
                const inMonth = day <= monthDaysCount;
                const wk = WEEKDAYS_EN_MON_FIRST[(day - 1) % 7];
                if (!inMonth) {
                  const overflowDay = day - monthDaysCount;
                  return (
                    <div
                      key={`over-${day}`}
                      className="py-1.5 rounded-2xl flex flex-col items-center gap-0.5 opacity-28 pointer-events-none"
                      style={{ backgroundColor: 'rgba(255,255,255,0.4)', color: 'var(--nagi-ink-muted)' }}
                    >
                      <span className="text-[9px] font-semibold">{wk}</span>
                      <span className="text-[13px] font-bold tabular-nums leading-tight">
                        {String(overflowDay).padStart(2, '0')}
                      </span>
                      <div className="h-2" />
                    </div>
                  );
                }

                const isSel = selectedDay === day;
                const hasAppt = (apptsByDay.get(day)?.length ?? 0) > 0;
                const hasPend = hasPendingOnDay(day);
                const hasHol = holidayForDay(day) !== null;
                const isEnd = isMonthEndDay(day);

                return (
                  <button
                    key={day}
                    type="button"
                    onClick={() => setSelectedDay(day)}
                    className="py-1.5 rounded-2xl flex flex-col items-center gap-0.5 cursor-pointer transition border"
                    style={{
                      backgroundColor: isSel
                        ? 'var(--nagi-accent)'
                        : isEnd
                          ? 'var(--nagi-card-gold)'
                          : 'rgba(255,255,255,0.82)',
                      borderColor: isSel
                        ? 'var(--nagi-accent)'
                        : isEnd
                          ? 'rgba(184, 144, 102, 0.35)'
                          : 'rgba(255,255,255,0.94)',
                      color: isSel ? '#FFFFFF' : isEnd ? '#6E4C24' : 'var(--nagi-ink)',
                    }}
                  >
                    <span className="text-[9px] font-semibold opacity-75">{wk}</span>
                    <span className="text-[13px] font-bold tabular-nums leading-tight">
                      {String(day).padStart(2, '0')}
                    </span>
                    <div className="h-2 flex items-center gap-0.5">
                      {hasPend && (
                        <span
                          className="w-1.5 h-1.5 rounded-full"
                          style={{ backgroundColor: isSel ? '#FFFFFF' : 'var(--nagi-alert)' }}
                        />
                      )}
                      {hasAppt && (
                        <span
                          className="w-1.5 h-1.5 rounded-full"
                          style={{ backgroundColor: isSel ? '#FFFFFF' : 'var(--nagi-positive)' }}
                        />
                      )}
                      {hasHol && (
                        <span
                          className="w-1.5 h-1.5 rounded-full"
                          style={{ backgroundColor: isSel ? '#FFFFFF' : '#E87A90' }}
                        />
                      )}
                      {isEnd && (
                        <span
                          className="text-[8px] leading-none"
                          style={{ color: isSel ? '#FFFFFF' : 'var(--nagi-warm)' }}
                        >
                          ◆
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Uniform Fixed-Interval Hourly Time Grid (`08:00` - `22:00`) */}
          <div
            className="rounded-[22px] p-3 space-y-2.5 border shadow-sm"
            style={{
              backgroundColor: 'rgba(255,255,255,0.86)',
              borderColor: 'rgba(255,255,255,0.96)',
            }}
          >
            {(selectedHoliday || selectedIsMonthEnd) && (
              <div className="space-y-1.5">
                {selectedHoliday && (
                  <div
                    className="rounded-xl px-3 py-2 flex items-center justify-between"
                    style={{ background: 'linear-gradient(90deg, #FCECEF 0%, #FFF7F8 100%)' }}
                  >
                    <div className="flex items-center gap-2">
                      <SakuraCrestSvg size={16} />
                      <span className="text-[12px] font-bold" style={{ color: '#8A3B4C' }}>
                        {selectedHoliday.label}
                      </span>
                    </div>
                    <span className="text-[11px] font-bold" style={{ color: '#B45B6E' }}>
                      全日
                    </span>
                  </div>
                )}

                {selectedIsMonthEnd && (
                  <div
                    className="rounded-xl px-3 py-2 flex items-center justify-between"
                    style={{ background: 'linear-gradient(90deg, #FBF3E4 0%, #FFFDF9 100%)' }}
                  >
                    <div className="flex items-center gap-2">
                      <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                        <polygon points="8,1 15,8 8,15 1,8" fill="var(--nagi-warm)" />
                      </svg>
                      <span className="text-[12px] font-bold" style={{ color: '#6E4C24' }}>
                        月底帳務結算
                      </span>
                    </div>
                    <span className="text-[12px] font-bold tabular-nums" style={{ color: 'var(--nagi-warm)' }}>
                      ¥{debtCfg.minimumAssessmentInstallment.toLocaleString('en-US')}
                    </span>
                  </div>
                )}
              </div>
            )}

            <div className="relative select-none" style={{ height: `${gridTotalHeightPx}px` }}>
              {/* Fixed Hour Rows (`08:00` .. `22:00`) */}
              {GRID_HOURS.map((hr, idx) => (
                <div
                  key={hr}
                  className="absolute left-0 right-0 flex items-start pointer-events-none"
                  style={{ top: `${idx * HOUR_ROW_PX}px`, height: `${HOUR_ROW_PX}px` }}
                >
                  <span
                    className="w-11 -mt-[7px] text-[10px] font-bold tabular-nums shrink-0"
                    style={{ color: 'var(--nagi-ink-muted)' }}
                  >
                    {String(hr).padStart(2, '0')}:00
                  </span>
                  <div className="flex-1 h-full border-t border-slate-900/8 relative">
                    {idx < GRID_HOURS.length - 1 && (
                      <div
                        className="absolute left-0 right-0 border-t border-dashed border-slate-900/[0.045]"
                        style={{ top: `${HOUR_ROW_PX / 2}px` }}
                      />
                    )}
                  </div>
                </div>
              ))}

              {/* Proportional Confirmed Appointments on Exact Fixed Grid */}
              {selectedAppts.map((ap) => {
                const guest = DEBUG_PLACEHOLDER_SLOTS[ap.guestIdx] ?? slot0;
                const topPx = clampGridTop(ap.startMinuteOfDay);
                const heightPx = Math.max(40, Math.round((ap.durationMin / 60) * HOUR_ROW_PX));
                return (
                  <div
                    key={ap.appointmentId}
                    className="absolute left-11 right-0 z-10 rounded-2xl px-2.5 py-1.5 flex items-center justify-between gap-2 border-l-4 shadow-xs"
                    style={{
                      top: `${topPx}px`,
                      height: `${heightPx}px`,
                      backgroundColor: 'var(--nagi-card-mint)',
                      borderLeftColor: 'var(--nagi-positive)',
                    }}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <img
                        src={guest.tachiUrl}
                        alt={guest.displayName}
                        className="w-8 h-8 rounded-full object-cover object-top shrink-0 border border-white"
                      />
                      <div className="min-w-0">
                        <div className="text-[12px] font-bold truncate leading-tight" style={{ color: 'var(--nagi-ink)' }}>
                          {guest.displayName} · 標準調理
                        </div>
                        <div className="text-[10px] font-semibold tabular-nums mt-0.5" style={{ color: 'var(--nagi-ink-secondary)' }}>
                          {ap.startTime} – {ap.endTime} · {ap.durationMin}m
                        </div>
                      </div>
                    </div>
                    <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: 'var(--nagi-positive)' }} />
                  </div>
                );
              })}

              {/* Proportional Pending Booking Inquiry */}
              {selectedHasPending && (
                <button
                  type="button"
                  onClick={() => onJumpToMessagesThread(0)}
                  className="absolute left-11 right-0 z-10 rounded-2xl px-2.5 py-1.5 flex items-center justify-between gap-2 border border-dashed text-left cursor-pointer transition hover:brightness-[0.99] active:scale-[0.99]"
                  style={{
                    top: `${clampGridTop(demoSnap.minuteOfDay)}px`,
                    height: `${Math.max(42, Math.round((90 / 60) * HOUR_ROW_PX))}px`,
                    backgroundColor: 'rgba(250, 240, 241, 0.88)',
                    borderColor: 'var(--nagi-alert)',
                  }}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <img
                      src={slot0.tachiUrl}
                      alt={slot0.displayName}
                      className="w-8 h-8 rounded-full object-cover object-top shrink-0 border border-white"
                    />
                    <div className="min-w-0">
                      <div className="text-[12px] font-bold truncate leading-tight" style={{ color: 'var(--nagi-ink)' }}>
                        {slot0.displayName} · 待確認預約
                      </div>
                      <div className="text-[10px] font-semibold tabular-nums mt-0.5" style={{ color: 'var(--nagi-ink-secondary)' }}>
                        {demoSnap.timeHHMM} – {demoEndSnap.timeHHMM} · 90m
                      </div>
                    </div>
                  </div>
                  <span style={{ color: 'var(--nagi-alert)' }}>
                    <ChatBubbleMiniIcon size={15} />
                  </span>
                </button>
              )}

              {/* Live Current-Time Laser Indicator Positioned Proportionally */}
              {nowInGrid && (
                <div
                  className="absolute left-0 right-0 z-20 flex items-center pointer-events-none"
                  style={{ top: `${Math.max(4, nowTopPx - 9)}px` }}
                >
                  <span
                    className="px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums text-white shrink-0 shadow-xs"
                    style={{ backgroundColor: 'var(--nagi-alert)' }}
                  >
                    {state.clock.timeHHMM}
                  </span>
                  <div className="flex-1 h-[1.5px] relative ml-1" style={{ backgroundColor: 'var(--nagi-alert)' }}>
                    <span
                      className="absolute -left-1 -top-[3px] w-2 h-2 rounded-full"
                      style={{ backgroundColor: 'var(--nagi-alert)' }}
                    />
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      ) : (
        /* 2B. MONTHLY 30-DAY STAMP GRID */
        <div
          key="cal_month"
          className="nagi-tab-content-glide space-y-2.5"
          style={{ ['--nagi-tab-dir' as string]: '-10px' }}
        >
          <div
            className="rounded-[22px] p-3 space-y-2 border shadow-sm"
            style={{
              backgroundColor: 'rgba(255,255,255,0.82)',
              borderColor: 'rgba(255,255,255,0.96)',
            }}
          >
            <div className="grid grid-cols-7 gap-1 text-center">
              {WEEKDAYS_MON_FIRST.map((w) => (
                <span key={w} className="text-[11px] font-bold py-0.5" style={{ color: 'var(--nagi-ink-muted)' }}>
                  {w}
                </span>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1">
              {Array.from({ length: monthDaysCount }, (_, idx) => {
                const day = idx + 1;
                const isSel = selectedDay === day;
                const hasAppt = (apptsByDay.get(day)?.length ?? 0) > 0;
                const hasPend = hasPendingOnDay(day);
                const hasHol = holidayForDay(day) !== null;
                const isEnd = isMonthEndDay(day);
                return (
                  <button
                    key={day}
                    type="button"
                    onClick={() => setSelectedDay(day)}
                    className="aspect-square rounded-xl flex flex-col items-center justify-center gap-0.5 cursor-pointer transition"
                    style={{
                      backgroundColor: isSel
                        ? 'var(--nagi-accent)'
                        : hasHol
                          ? '#FCECEF'
                          : isEnd
                            ? 'var(--nagi-card-gold)'
                            : 'rgba(24,34,50,0.03)',
                      color: isSel ? '#FFFFFF' : 'var(--nagi-ink)',
                    }}
                  >
                    <span className="text-[12px] font-bold tabular-nums leading-none">{day}</span>
                    <div className="h-2.5 flex items-center justify-center gap-0.5">
                      {hasHol && !isSel && <SakuraCrestSvg size={10} />}
                      {isEnd && !isSel && (
                        <span className="text-[9px] leading-none" style={{ color: 'var(--nagi-warm)' }}>
                          ◆
                        </span>
                      )}
                      {hasPend && (
                        <span
                          className="w-1.5 h-1.5 rounded-full"
                          style={{ backgroundColor: isSel ? '#FFFFFF' : 'var(--nagi-alert)' }}
                        />
                      )}
                      {hasAppt && (
                        <span
                          className="w-2.5 h-1 rounded-full"
                          style={{ backgroundColor: isSel ? '#FFFFFF' : 'var(--nagi-positive)' }}
                        />
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {renderDayCards()}
        </div>
      )}
    </div>
  );
}

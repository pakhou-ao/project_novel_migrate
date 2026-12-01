import { useState, type ReactElement } from 'react';
import type { GameAction, GameState } from '../../core/types.ts';
import { getProtagonistPlaceholderUrls } from '../assets/assetResolver.ts';
import { computeProtagonistMood } from '../hud/MoodBuffBar.tsx';
import { ClockSlotIcon, NeedGlyphSvg } from '../primitives/VectorIcons.tsx';

const ALARM_PRESETS = [
  { min: 390, label: '06:30' },
  { min: 420, label: '07:00' },
  { min: 450, label: '07:30' },
  { min: 480, label: '08:00' },
  { min: 540, label: '09:00' },
] as const;

function clampWithDeadzone(val: number, minB: number, maxB: number, deadzone = 0.001): number {
  if (minB >= maxB) return minB;
  if (Math.abs(val - minB) < deadzone) return minB;
  if (Math.abs(val - maxB) < deadzone) return maxB;
  return Math.max(minB, Math.min(maxB, val));
}

interface NeedDetailSpec {
  id: 'energy' | 'satiety' | 'hygiene';
  label: string;
  value: number;
  ringHex: string;
  softHex: string;
  badge: string;
  recoveryWay: string;
  alert: boolean;
}

function getNeedDetailMeta(id: NeedDetailSpec['id'], value: number): { badge: string; recoveryWay: string; alert: boolean } {
  switch (id) {
    case 'energy':
      if (value <= 25) return { badge: '疲憊', recoveryWay: '回居所就寢', alert: true };
      if (value <= 55) return { badge: '微倦', recoveryWay: '小憩或飲茶', alert: false };
      return { badge: '充沛', recoveryWay: '睡眠回復', alert: false };
    case 'satiety':
      if (value <= 25) return { badge: '飢餓', recoveryWay: '使用食飲', alert: true };
      if (value <= 55) return { badge: '微餓', recoveryWay: '便當或茶點', alert: false };
      return { badge: '舒適', recoveryWay: '飲食補充', alert: false };
    case 'hygiene':
      if (value <= 35) return { badge: '需清潔', recoveryWay: '錢湯沐浴', alert: true };
      if (value <= 65) return { badge: '普通', recoveryWay: '薄荷毛巾', alert: false };
      return { badge: '清爽', recoveryWay: '錢湯沐浴', alert: false };
  }
}

function GaugeArcCard({
  spec,
  iconSet,
}: {
  spec: NeedDetailSpec;
  iconSet: 'set_a' | 'set_b';
}): ReactElement {
  const r = 19;
  const circ = 2 * Math.PI * r;
  const pct = clampWithDeadzone(spec.value, 0, 100) / 100;
  const offset = circ * (1 - pct);

  return (
    <div
      className="rounded-2xl p-2.5 border flex flex-col items-center text-center gap-1.5 shadow-xs"
      style={{
        backgroundColor: spec.alert ? '#FFF6F7' : 'rgba(255,255,255,0.88)',
        borderColor: spec.alert ? 'rgba(229, 130, 142, 0.45)' : 'rgba(255,255,255,0.96)',
      }}
    >
      <div className="flex items-center justify-between w-full gap-1">
        <span className="text-[11.5px] font-bold" style={{ color: 'var(--nagi-ink-secondary)' }}>
          {spec.label}
        </span>
        {spec.alert && (
          <span
            className="w-2 h-2 rounded-full shrink-0"
            style={{ backgroundColor: '#E57A86' }}
            title={spec.badge}
          />
        )}
      </div>

      <div className="relative w-12 h-12 flex items-center justify-center shrink-0">
        <svg width="46" height="46" viewBox="0 0 46 46" className="-rotate-90" aria-hidden="true">
          <circle cx="23" cy="23" r={r} fill={spec.softHex} stroke="rgba(24,34,50,0.08)" strokeWidth="3.8" />
          <circle
            cx="23"
            cy="23"
            r={r}
            fill="none"
            stroke={spec.ringHex}
            strokeWidth="4"
            strokeDasharray={circ}
            strokeDashoffset={offset}
            strokeLinecap="round"
          />
        </svg>
        <span
          className="absolute inset-0 flex items-center justify-center"
          style={{ color: spec.ringHex }}
        >
          <NeedGlyphSvg id={spec.id} iconSet={iconSet} size={16} />
        </span>
      </div>

      <div className="min-w-0 w-full">
        <div className="text-[16px] font-extrabold tabular-nums leading-none" style={{ color: 'var(--nagi-ink)' }}>
          {Math.round(spec.value)}
        </div>
        <div className="mt-0.5 text-[10px] font-medium truncate" style={{ color: 'var(--nagi-ink-muted)' }}>
          {spec.recoveryWay}
        </div>
      </div>
    </div>
  );
}

/**
 * Dedicated Protagonist Health & Physiology Detail App (`狀態`).
 * Separates fast-draining daily needs (`體力/飽足/整潔`) from subtle positive composure & emotion.
 */
export function HealthStylizedPanel({
  state,
  iconSet = 'set_a',
  onDispatch,
}: {
  state: GameState;
  iconSet?: 'set_a' | 'set_b';
  onDispatch?: (action: GameAction) => void;
}): ReactElement {
  const [alarmExpanded, setAlarmExpanded] = useState<boolean>(false);
  const { needs } = state;
  const protagonist = getProtagonistPlaceholderUrls();
  const mood = computeProtagonistMood(state);
  const composure = clampWithDeadzone(Math.round(100 - needs.tension), 0, 100);

  const specs: NeedDetailSpec[] = [
    {
      id: 'energy',
      label: '體力',
      value: needs.energy,
      ringHex: '#6BC4E2',
      softHex: '#F2FAFD',
      ...getNeedDetailMeta('energy', needs.energy),
    },
    {
      id: 'satiety',
      label: '飽足',
      value: needs.satiety,
      ringHex: '#F2B272',
      softHex: '#FFF8F0',
      ...getNeedDetailMeta('satiety', needs.satiety),
    },
    {
      id: 'hygiene',
      label: '整潔',
      value: needs.hygiene,
      ringHex: '#6CD0B0',
      softHex: '#F1FBF7',
      ...getNeedDetailMeta('hygiene', needs.hygiene),
    },
  ];

  const wellnessScore = Math.round((needs.energy + needs.satiety + needs.hygiene + composure) / 4);
  const anyAlert = specs.some((s) => s.alert) || composure <= 25;
  const alarmHHMM = `${String(Math.floor(needs.alarmMinuteOfDay / 60)).padStart(2, '0')}:${String(
    needs.alarmMinuteOfDay % 60
  ).padStart(2, '0')}`;

  return (
    <div className="h-full overflow-y-auto nagi-scroll px-3.5 pt-2 pb-5 space-y-3">
      {/* Enlarged Protagonist Character Showcase Hero Stage */}
      <div
        className="relative h-[202px] rounded-[24px] overflow-hidden border shadow-xs flex items-stretch justify-between"
        style={{
          background: 'linear-gradient(145deg, #FFFFFF 0%, #EEF6F8 55%, #E7F2EF 100%)',
          borderColor: 'rgba(255,255,255,0.96)',
        }}
      >
        {/* Custom Studio Arch & Halo Backdrop SVG */}
        <svg
          viewBox="0 0 360 202"
          fill="none"
          className="absolute inset-0 w-full h-full pointer-events-none"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="nagi-health-arch" x1="88" y1="16" x2="88" y2="196" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#D6ECF3" stopOpacity="0.92" />
              <stop offset="100%" stopColor="#E9F5F2" stopOpacity="0.45" />
            </linearGradient>
            <linearGradient id="nagi-health-ribbon" x1="200" y1="20" x2="348" y2="184" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.72" />
              <stop offset="100%" stopColor="#D8ECEF" stopOpacity="0.18" />
            </linearGradient>
          </defs>
          <path
            d="M 24 202 L 24 92 C 24 44 54 18 88 18 C 122 18 152 44 152 92 L 152 202 Z"
            fill="url(#nagi-health-arch)"
          />
          <circle cx="88" cy="86" r="56" stroke="#FFFFFF" strokeWidth="1.6" strokeDasharray="5 5" opacity="0.85" />
          <circle cx="88" cy="86" r="42" stroke={mood.accentHex} strokeWidth="1.2" opacity="0.28" />
          <ellipse cx="88" cy="186" rx="52" ry="9" fill="#C9E1E8" opacity="0.42" />
          <path
            d="M 184 22 C 238 14 294 36 346 84 L 346 184 L 184 184 Z"
            fill="url(#nagi-health-ribbon)"
            opacity="0.65"
          />
          <circle cx="152" cy="40" r="4" fill="#FFFFFF" opacity="0.9" />
          <circle cx="34" cy="54" r="3" fill={mood.accentHex} opacity="0.35" />
        </svg>

        {/* Left Enlarged Half-Body Protagonist Stage */}
        <div className="relative z-10 w-[148px] h-full shrink-0 flex items-end justify-center pl-2">
          <img
            src={protagonist.tachiUrl}
            alt="店主狀態"
            className="w-[138px] h-[196px] object-cover object-top select-none pointer-events-none"
            style={{ filter: 'drop-shadow(0 8px 14px rgba(56, 84, 94, 0.14))' }}
          />
        </div>

        {/* Right Physiology Summary + Wellness Ring */}
        <div className="relative z-10 flex-1 min-w-0 p-3.5 pl-1 flex flex-col justify-between items-end text-right">
          <div className="flex flex-col items-end gap-1">
            <div className="flex items-center gap-1.5">
              {anyAlert && (
                <span
                  className="px-2 py-0.5 rounded-full text-[10px] font-bold"
                  style={{
                    backgroundColor: 'rgba(229, 130, 142, 0.16)',
                    color: '#C25866',
                  }}
                >
                  需休養
                </span>
              )}
              <span className="text-[15px] font-extrabold tracking-tight" style={{ color: 'var(--nagi-ink)' }}>
                生理狀態
              </span>
            </div>
            <span
              className="px-2.5 py-0.5 rounded-full text-[11px] font-bold border border-white/80"
              style={{ backgroundColor: mood.softBg, color: mood.accentHex }}
            >
              心情 · {mood.label}
            </span>
          </div>

          {/* Wellness Index Mini Ring */}
          <div className="flex items-center gap-2.5">
            <div className="text-right">
              <div className="text-[10px] font-semibold" style={{ color: 'var(--nagi-ink-muted)' }}>
                綜合指數
              </div>
              <div className="text-[24px] font-extrabold tabular-nums leading-none mt-0.5" style={{ color: 'var(--nagi-accent)' }}>
                {wellnessScore}
              </div>
            </div>
            <div className="relative w-12 h-12 shrink-0 flex items-center justify-center">
              <svg width="48" height="48" viewBox="0 0 48 48" className="-rotate-90" aria-hidden="true">
                <circle cx="24" cy="24" r="19" stroke="rgba(69,104,114,0.12)" strokeWidth="4.5" fill="rgba(255,255,255,0.72)" />
                <circle
                  cx="24"
                  cy="24"
                  r="19"
                  stroke="var(--nagi-accent)"
                  strokeWidth="4.5"
                  strokeLinecap="round"
                  fill="none"
                  strokeDasharray={2 * Math.PI * 19}
                  strokeDashoffset={2 * Math.PI * 19 * (1 - wellnessScore / 100)}
                />
              </svg>
              <span className="absolute text-[10px] font-extrabold tabular-nums" style={{ color: 'var(--nagi-accent)' }}>
                %
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setAlarmExpanded((v) => !v)}
            className="px-2.5 py-1 rounded-full text-[10.5px] font-bold tabular-nums border border-white/85 flex items-center gap-1 cursor-pointer transition hover:brightness-95"
            style={{
              backgroundColor: alarmExpanded ? 'var(--nagi-card-gold)' : 'rgba(255,255,255,0.78)',
              color: alarmExpanded ? '#7D5524' : 'var(--nagi-ink-muted)',
            }}
          >
            <ClockSlotIcon size={11} />
            <span>起床 {alarmHHMM}</span>
          </button>
        </div>
      </div>

      {alarmExpanded && (
        <div
          className="nagi-dropdown-pop rounded-[20px] p-3 border space-y-2 shadow-xs"
          style={{
            backgroundColor: 'rgba(255,255,255,0.9)',
            borderColor: 'rgba(184,144,102,0.32)',
          }}
        >
          <div className="flex items-center justify-between">
            <span className="text-[12px] font-bold flex items-center gap-1.5" style={{ color: 'var(--nagi-ink-secondary)' }}>
              <ClockSlotIcon size={13} />
              <span>起床鬧鐘設定</span>
            </span>
            <span className="text-[11px] font-extrabold tabular-nums" style={{ color: 'var(--nagi-warm)' }}>
              {alarmHHMM}
            </span>
          </div>
          <div className="grid grid-cols-5 gap-1.5">
            {ALARM_PRESETS.map((p) => {
              const active = needs.alarmMinuteOfDay === p.min;
              return (
                <button
                  key={p.min}
                  type="button"
                  onClick={() => {
                    onDispatch?.({ type: 'SET_ALARM', alarmMinuteOfDay: p.min });
                    setAlarmExpanded(false);
                  }}
                  className="py-1.5 rounded-xl text-[11px] font-bold tabular-nums cursor-pointer transition border"
                  style={{
                    backgroundColor: active ? 'var(--nagi-warm)' : 'rgba(24,34,50,0.04)',
                    borderColor: active ? 'var(--nagi-warm)' : 'transparent',
                    color: active ? '#FFFFFF' : 'var(--nagi-ink-secondary)',
                  }}
                >
                  {p.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* 3 Fast-Draining Daily Physiology Gauges */}
      <div className="grid grid-cols-3 gap-2">
        {specs.map((s) => (
          <GaugeArcCard key={s.id} spec={s} iconSet={iconSet} />
        ))}
      </div>

      {/* Subtle Emotion & Positive Composure Card (100 - tension: fuller = calmer) */}
      <div
        className="rounded-[20px] p-3.5 border space-y-2 shadow-xs"
        style={{
          backgroundColor: 'rgba(255,255,255,0.86)',
          borderColor: 'rgba(255,255,255,0.96)',
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span
              className="px-2.5 py-0.5 rounded-full text-[11.5px] font-extrabold"
              style={{ backgroundColor: mood.softBg, color: mood.accentHex }}
            >
              心情 · {mood.label}
            </span>
          </div>
          <div className="flex items-center gap-1.5 text-[12px] font-bold tabular-nums" style={{ color: 'var(--nagi-ink)' }}>
            <span className="text-[11px] font-semibold" style={{ color: 'var(--nagi-ink-muted)' }}>
              定力
            </span>
            <span>{composure}</span>
          </div>
        </div>

        <div className="h-2.5 rounded-full bg-slate-900/8 overflow-hidden">
          <div
            className="h-full rounded-full transition-all duration-300"
            style={{
              width: `${Math.max(4, composure)}%`,
              background: 'linear-gradient(90deg, #B69EE8 0%, #8FD6C0 100%)',
            }}
          />
        </div>
      </div>

      {/* Active Moodlets & Rhythm Card */}
      {needs.activeMoodlets.length > 0 && (
        <div
          className="rounded-2xl p-3.5 border space-y-2"
          style={{
            backgroundColor: 'rgba(255,255,255,0.78)',
            borderColor: 'rgba(255,255,255,0.94)',
          }}
        >
          <div className="flex items-center justify-between">
            <span className="text-[12px] font-semibold" style={{ color: 'var(--nagi-ink-secondary)' }}>
              狀態詞條
            </span>
            <span className="text-[11px] font-semibold tabular-nums" style={{ color: 'var(--nagi-ink-muted)' }}>
              {needs.activeMoodlets.length}
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {needs.activeMoodlets.map((m) => (
              <span
                key={m.id}
                className="px-2.5 py-1 rounded-full text-[11px] font-bold"
                style={{ backgroundColor: 'var(--nagi-card-gold)', color: '#7D5524' }}
              >
                {m.label}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

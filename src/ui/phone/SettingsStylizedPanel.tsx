import { useState, type ReactElement } from 'react';
import type { GameAction, GameState } from '../../core/types.ts';
import { SlidingSegmentedTabs } from '../primitives/GlassPrimitives.tsx';

export interface NagiAudioSettings {
  masterEnabled: boolean;
  voiceEnabled: boolean;
  bgmMuted?: boolean;
  sfxMuted?: boolean;
  voicePct: number;
  bgmPct: number;
  sfxPct: number;
}

type SettingsCategoryTab = 'audio' | 'graphics' | 'controls' | 'account';

const SETTINGS_TABS: ReadonlyArray<{ id: SettingsCategoryTab; label: string }> = [
  { id: 'audio', label: '聲音' },
  { id: 'graphics', label: '畫面' },
  { id: 'controls', label: '操作' },
  { id: 'account', label: '帳號' },
];

const STORAGE_KEY = 'nagi.audio_settings.v1';
const SKIP_MINIGAMES_KEY = 'nagi.skip_minigames.v1';

const DEFAULT_AUDIO_SETTINGS: NagiAudioSettings = {
  masterEnabled: true,
  voiceEnabled: true,
  bgmMuted: false,
  sfxMuted: false,
  voicePct: 85,
  bgmPct: 70,
  sfxPct: 80,
};

function clampPct(v: unknown, fallback: number): number {
  const minB = 0;
  const maxB = 100;
  const deadzone = 0.001;
  if (minB >= maxB) return minB;
  const n = typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : fallback;
  if (Math.abs(n - minB) < deadzone) return minB;
  return Math.max(minB, Math.min(maxB, n));
}

export function loadSkipMiniGames(): boolean {
  if (typeof window === 'undefined' || !window.localStorage) return false;
  try {
    return window.localStorage.getItem(SKIP_MINIGAMES_KEY) === '1';
  } catch {
    return false;
  }
}

export function persistSkipMiniGames(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage?.setItem(SKIP_MINIGAMES_KEY, enabled ? '1' : '0');
    window.dispatchEvent(new CustomEvent('nagi:gameplay-settings', { detail: { skipMiniGames: enabled } }));
  } catch {
    // Ignore storage quota errors in sandboxed iframes
  }
}

export function loadAudioSettings(): NagiAudioSettings {
  if (typeof window === 'undefined' || !window.localStorage) return DEFAULT_AUDIO_SETTINGS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_AUDIO_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<NagiAudioSettings>;
    return {
      masterEnabled: parsed.masterEnabled !== false,
      voiceEnabled: parsed.voiceEnabled !== false,
      bgmMuted: parsed.bgmMuted === true,
      sfxMuted: parsed.sfxMuted === true,
      voicePct: clampPct(parsed.voicePct, DEFAULT_AUDIO_SETTINGS.voicePct),
      bgmPct: clampPct(parsed.bgmPct, DEFAULT_AUDIO_SETTINGS.bgmPct),
      sfxPct: clampPct(parsed.sfxPct, DEFAULT_AUDIO_SETTINGS.sfxPct),
    };
  } catch {
    return DEFAULT_AUDIO_SETTINGS;
  }
}

function persistAudioSettings(next: NagiAudioSettings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage?.setItem(STORAGE_KEY, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent('nagi:audio-settings', { detail: next }));
  } catch {
    // Ignore storage quota errors in sandboxed iframes
  }
}

function ChannelIconSvg({
  channel,
  muted,
}: {
  channel: 'voice' | 'bgm' | 'sfx';
  muted: boolean;
}): ReactElement {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      {channel === 'voice' ? (
        <>
          <rect x="9.5" y="4" width="5" height="9.5" rx="2.5" fill="currentColor" />
          <path d="M6.5 11.5a5.5 5.5 0 0 0 11 0M12 17v3.2" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </>
      ) : channel === 'bgm' ? (
        <>
          <circle cx="9" cy="17" r="2.8" fill="currentColor" />
          <circle cx="17" cy="15.5" r="2.5" fill="currentColor" />
          <path d="M11.5 17V6.5l8-1.5v10.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </>
      ) : (
        <>
          <path d="M5.5 9.5h4l4.5-4v13l-4.5-4h-4v-5Z" fill="currentColor" />
          {!muted && (
            <path d="M17.2 8.5a5 5 0 0 1 0 7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          )}
        </>
      )}
      {muted && (
        <path d="M4.5 4.5 19.5 19.5" stroke="#D45262" strokeWidth="2.3" strokeLinecap="round" />
      )}
    </svg>
  );
}

function PastelSwitch({
  checked,
  accentHex,
  onToggle,
  label,
}: {
  checked: boolean;
  accentHex: string;
  onToggle: () => void;
  label: string;
}): ReactElement {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onToggle}
      className="relative w-11 h-6 rounded-full p-0.5 cursor-pointer transition-colors duration-200 shrink-0"
      style={{
        backgroundColor: checked ? accentHex : 'rgba(102, 123, 134, 0.24)',
      }}
    >
      <span
        className={`block w-5 h-5 rounded-full bg-white shadow-sm transition-transform duration-200 ${
          checked ? 'translate-x-5' : 'translate-x-0'
        }`}
      />
    </button>
  );
}

function SimpleMuteSliderRow({
  channel,
  title,
  value,
  muted,
  fillHex,
  softBg,
  onToggleMute,
  onChange,
}: {
  channel: 'voice' | 'bgm' | 'sfx';
  title: string;
  value: number;
  muted: boolean;
  fillHex: string;
  softBg: string;
  onToggleMute: () => void;
  onChange: (nextPct: number) => void;
}): ReactElement {
  const effectivePct = muted ? 0 : value;

  return (
    <div
      className="rounded-[20px] p-3 border border-white flex items-center gap-3"
      style={{
        backgroundColor: 'rgba(255, 255, 255, 0.88)',
        boxShadow: '0 6px 16px rgba(43, 58, 66, 0.06)',
      }}
    >
      {/* Left 1-Click Mute / Unmute Button */}
      <button
        type="button"
        onClick={onToggleMute}
        aria-label={muted ? `開啟${title}` : `靜音${title}`}
        title={muted ? '點擊開啟' : '點擊靜音'}
        className="w-10 h-10 rounded-[14px] flex items-center justify-center shrink-0 cursor-pointer transition-transform hover:scale-105 active:scale-95 border border-white shadow-xs"
        style={{
          backgroundColor: muted ? 'rgba(148, 163, 184, 0.16)' : softBg,
          color: muted ? '#94A3B8' : fillHex,
        }}
      >
        <ChannelIconSvg channel={channel} muted={muted} />
      </button>

      {/* Slider & Tabular Readout */}
      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span
            className="text-[13px] font-bold"
            style={{ color: muted ? 'var(--nagi-ink-muted)' : 'var(--nagi-ink)' }}
          >
            {title}
          </span>
          <span
            className="text-[11.5px] font-extrabold tabular-nums"
            style={{ color: muted ? '#94A3B8' : 'var(--nagi-ink-secondary)' }}
          >
            {muted ? '靜音' : `${value}%`}
          </span>
        </div>

        <div className="relative h-5 flex items-center">
          <div className="w-full h-2.5 rounded-full overflow-hidden bg-slate-900/8">
            <div
              className="h-full rounded-full transition-all duration-150"
              style={{
                width: `${effectivePct}%`,
                backgroundColor: fillHex,
              }}
            />
          </div>
          <span
            aria-hidden="true"
            className="absolute w-4 h-4 rounded-full bg-white border-2 pointer-events-none shadow-sm transition-all duration-150"
            style={{
              left: `calc(${effectivePct}% - ${Math.round((effectivePct / 100) * 16)}px)`,
              borderColor: muted ? '#CBD5E1' : fillHex,
            }}
          />
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={value}
            aria-label={title}
            onChange={(e) => onChange(Number(e.target.value))}
            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
          />
        </div>
      </div>
    </div>
  );
}

/**
 * 4-Tab Phone Settings App (`聲音 ｜ 畫面 ｜ 操作 ｜ 帳號`).
 * Strictly obeys UI_STANDARD Rules 1, 2, 4: clean sliders with left 1-tap mute, zero preset % buttons.
 */
export function SettingsStylizedPanel({
  state,
  onDispatch,
  onStartNewOnboarding,
}: {
  state?: GameState;
  onDispatch?: (action: GameAction) => void;
  onStartNewOnboarding?: () => void;
} = {}): ReactElement {
  const [activeTab, setActiveTab] = useState<SettingsCategoryTab>('audio');
  const [tabDir, setTabDir] = useState<'12px' | '-12px'>('12px');
  const [settings, setSettings] = useState<NagiAudioSettings>(() => loadAudioSettings());
  const [gfxHigh, setGfxHigh] = useState<boolean>(true);
  const [weatherFx, setWeatherFx] = useState<boolean>(true);
  const [fps120, setFps120] = useState<boolean>(false);
  const [zoomSensPct, setZoomSensPct] = useState<number>(65);
  const [hapticOn, setHapticOn] = useState<boolean>(true);
  const [skipMiniGames, setSkipMiniGames] = useState<boolean>(() => loadSkipMiniGames());
  const [localGodMode, setLocalGodMode] = useState<boolean>(() => Boolean(state?.godModeBuild));

  const godModeActive = state ? Boolean(state.godModeBuild) : localGodMode;

  const handleSelectTab = (next: SettingsCategoryTab) => {
    const curIdx = SETTINGS_TABS.findIndex((t) => t.id === activeTab);
    const nextIdx = SETTINGS_TABS.findIndex((t) => t.id === next);
    setTabDir(nextIdx >= curIdx ? '12px' : '-12px');
    setActiveTab(next);
  };

  const updateSettings = (patch: Partial<NagiAudioSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      persistAudioSettings(next);
      return next;
    });
  };

  return (
    <div className="h-full overflow-y-auto nagi-scroll px-3.5 pt-1 pb-5 space-y-3">
      {/* Top 4-Tab Dynamic Sliding Switcher */}
      <SlidingSegmentedTabs
        tabs={SETTINGS_TABS}
        active={activeTab}
        onChange={handleSelectTab}
      />

      {/* Tab 1: Simplified 3-Slider Audio Mixer with Left-Icon 1-Tap Mute */}
      {activeTab === 'audio' && (
        <div
          key="tab_audio"
          className="nagi-tab-content-glide space-y-2.5"
          style={{ ['--nagi-tab-dir' as string]: tabDir }}
        >
          <SimpleMuteSliderRow
            channel="voice"
            title="語音"
            value={settings.voicePct}
            muted={!settings.voiceEnabled}
            fillHex="#6CD0B0"
            softBg="rgba(108, 208, 176, 0.18)"
            onToggleMute={() => updateSettings({ voiceEnabled: !settings.voiceEnabled })}
            onChange={(voicePct) =>
              updateSettings({ voicePct, voiceEnabled: voicePct > 0 })
            }
          />
          <SimpleMuteSliderRow
            channel="bgm"
            title="配樂"
            value={settings.bgmPct}
            muted={Boolean(settings.bgmMuted)}
            fillHex="#6BC4E2"
            softBg="rgba(107, 196, 226, 0.20)"
            onToggleMute={() => updateSettings({ bgmMuted: !settings.bgmMuted })}
            onChange={(bgmPct) => updateSettings({ bgmPct, bgmMuted: bgmPct === 0 })}
          />
          <SimpleMuteSliderRow
            channel="sfx"
            title="音效"
            value={settings.sfxPct}
            muted={Boolean(settings.sfxMuted)}
            fillHex="#F2B272"
            softBg="rgba(242, 178, 114, 0.22)"
            onToggleMute={() => updateSettings({ sfxMuted: !settings.sfxMuted })}
            onChange={(sfxPct) => updateSettings({ sfxPct, sfxMuted: sfxPct === 0 })}
          />
        </div>
      )}

      {/* Tab 2: Display / Graphics Placeholder Settings */}
      {activeTab === 'graphics' && (
        <div
          key="tab_graphics"
          className="nagi-tab-content-glide space-y-2.5"
          style={{ ['--nagi-tab-dir' as string]: tabDir }}
        >
          <div
            className="rounded-[20px] p-3.5 border border-white flex items-center justify-between"
            style={{ backgroundColor: 'rgba(255, 255, 255, 0.88)' }}
          >
            <span className="text-[13px] font-bold" style={{ color: 'var(--nagi-ink)' }}>
              畫質精細
            </span>
            <SlidingSegmentedTabs
              size="sm"
              tabs={[
                { id: 'high', label: '高畫質' },
                { id: 'eco', label: '節電' },
              ]}
              active={gfxHigh ? 'high' : 'eco'}
              onChange={(id) => setGfxHigh(id === 'high')}
              pillBackground="linear-gradient(135deg, #79C8E6 0%, #52AACB 100%)"
            />
          </div>

          <div
            className="rounded-[20px] p-3.5 border border-white flex items-center justify-between"
            style={{ backgroundColor: 'rgba(255, 255, 255, 0.88)' }}
          >
            <span className="text-[13px] font-bold" style={{ color: 'var(--nagi-ink)' }}>
              天氣粒子
            </span>
            <PastelSwitch
              checked={weatherFx}
              accentHex="#6CD0B0"
              label="天氣粒子"
              onToggle={() => setWeatherFx((v) => !v)}
            />
          </div>

          <div
            className="rounded-[20px] p-3.5 border border-white flex items-center justify-between"
            style={{ backgroundColor: 'rgba(255, 255, 255, 0.88)' }}
          >
            <span className="text-[13px] font-bold" style={{ color: 'var(--nagi-ink)' }}>
              目標幀率
            </span>
            <SlidingSegmentedTabs
              size="sm"
              tabs={[
                { id: '60', label: '60' },
                { id: '120', label: '120' },
              ]}
              active={fps120 ? '120' : '60'}
              onChange={(id) => setFps120(id === '120')}
            />
          </div>
        </div>
      )}

      {/* Tab 3: Controls Placeholder Settings */}
      {activeTab === 'controls' && (
        <div
          key="tab_controls"
          className="nagi-tab-content-glide space-y-2.5"
          style={{ ['--nagi-tab-dir' as string]: tabDir }}
        >
          <div
            className="rounded-[20px] p-3.5 border border-white space-y-2"
            style={{ backgroundColor: 'rgba(255, 255, 255, 0.88)' }}
          >
            <div className="flex items-center justify-between text-[13px] font-bold">
              <span style={{ color: 'var(--nagi-ink)' }}>縮放靈敏</span>
              <span className="tabular-nums text-[11.5px]" style={{ color: 'var(--nagi-ink-secondary)' }}>
                {zoomSensPct}%
              </span>
            </div>
            <div className="relative h-5 flex items-center">
              <div className="w-full h-2.5 rounded-full bg-slate-900/8 overflow-hidden">
                <div className="h-full rounded-full transition-all duration-150" style={{ width: `${zoomSensPct}%`, backgroundColor: '#6DC7D8' }} />
              </div>
              <input
                type="range"
                min={20}
                max={100}
                value={zoomSensPct}
                aria-label="縮放靈敏"
                onChange={(e) => setZoomSensPct(Number(e.target.value))}
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
              />
            </div>
          </div>

          <div
            className="rounded-[20px] p-3.5 border border-white flex items-center justify-between"
            style={{ backgroundColor: 'rgba(255, 255, 255, 0.88)' }}
          >
            <span className="text-[13px] font-bold" style={{ color: 'var(--nagi-ink)' }}>
              觸覺震動
            </span>
            <PastelSwitch
              checked={hapticOn}
              accentHex="#F2B272"
              label="觸覺震動"
              onToggle={() => setHapticOn((v) => !v)}
            />
          </div>

          <div
            className="rounded-[20px] p-3.5 border border-white flex items-center justify-between"
            style={{ backgroundColor: 'rgba(255, 255, 255, 0.88)' }}
          >
            <span className="text-[13px] font-bold" style={{ color: 'var(--nagi-ink)' }}>
              略過互動小遊戲
            </span>
            <PastelSwitch
              checked={skipMiniGames}
              accentHex="#6CD0B0"
              label="略過互動小遊戲"
              onToggle={() => {
                setSkipMiniGames((prev) => {
                  const next = !prev;
                  persistSkipMiniGames(next);
                  return next;
                });
              }}
            />
          </div>

          <div
            className="rounded-[20px] p-3.5 border border-white flex items-center justify-between"
            style={{ backgroundColor: 'rgba(255, 255, 255, 0.88)' }}
          >
            <span className="text-[13px] font-bold" style={{ color: 'var(--nagi-ink)' }}>
              建造免費模式
            </span>
            <PastelSwitch
              checked={godModeActive}
              accentHex="#F2B272"
              label="建造免費模式"
              onToggle={() => {
                if (onDispatch) {
                  onDispatch({ type: 'TOGGLE_GOD_MODE_BUILD' });
                } else {
                  setLocalGodMode((v) => !v);
                }
              }}
            />
          </div>

          {onStartNewOnboarding && (
            <div
              className="rounded-[20px] p-3.5 border border-white flex items-center justify-between"
              style={{ backgroundColor: 'rgba(255, 255, 255, 0.88)' }}
            >
              <span className="text-[13px] font-bold" style={{ color: 'var(--nagi-ink)' }}>
                新手教學
              </span>
              <button
                type="button"
                onClick={onStartNewOnboarding}
                className="px-3 py-1.5 rounded-xl text-[12px] font-bold text-white cursor-pointer transition active:scale-95 shadow-xs"
                style={{ backgroundColor: 'var(--nagi-accent)' }}
              >
                新局引導
              </button>
            </div>
          )}
        </div>
      )}

      {/* Tab 4: Account & Version Placeholder */}
      {activeTab === 'account' && (
        <div
          key="tab_account"
          className="nagi-tab-content-glide space-y-2.5"
          style={{ ['--nagi-tab-dir' as string]: tabDir }}
        >
          <div
            className="rounded-[22px] p-4 border border-white space-y-2.5"
            style={{
              background: 'linear-gradient(135deg, #F5F7FD 0%, #FFFFFF 100%)',
              boxShadow: '0 8px 18px rgba(43, 58, 66, 0.06)',
            }}
          >
            <div className="flex items-center justify-between">
              <span className="text-[13px] font-bold" style={{ color: 'var(--nagi-ink)' }}>
                本機檔案
              </span>
              <span
                className="px-2.5 py-0.5 rounded-full text-[11px] font-bold"
                style={{ backgroundColor: 'rgba(108, 208, 176, 0.2)', color: '#2D8A6B' }}
              >
                已連動
              </span>
            </div>
            <div className="flex items-center justify-between text-[12px]">
              <span className="font-semibold" style={{ color: 'var(--nagi-ink-muted)' }}>
                版本
              </span>
              <span className="font-bold tabular-nums" style={{ color: 'var(--nagi-ink-secondary)' }}>
                v0.3.0
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

import { useEffect, useState, type ReactElement } from 'react';
import type { GameAction, GameState, WeatherKind } from '../../core/types.ts';
import { INITIAL_DEBUG_VENUES } from '../assets/assetResolver.ts';
import type { PhoneAppTab } from '../phone/BrightPhoneOs.tsx';
import { loadSkipMiniGames, persistSkipMiniGames } from '../phone/SettingsStylizedPanel.tsx';
import { BrightButton, GlassPanel } from '../primitives/GlassPrimitives.tsx';
import { CloseIcon } from '../primitives/VectorIcons.tsx';

export type WorkbenchFocusMode = 'playable' | 'phone_focus' | 'stage';
type CheatSidebarTab = 'world' | 'stats' | 'system';

const CHEAT_TABS: ReadonlyArray<{ id: CheatSidebarTab; label: string }> = [
  { id: 'world', label: '世界' },
  { id: 'stats', label: '數值' },
  { id: 'system', label: '系統' },
];

const PHONE_QUICK_TABS: ReadonlyArray<{ id: PhoneAppTab; label: string }> = [
  { id: 'home', label: '桌面' },
  { id: 'messages', label: '訊息' },
  { id: 'calendar', label: '日曆' },
  { id: 'salon', label: '經營' },
  { id: 'tasks', label: '任務' },
  { id: 'map', label: '地圖' },
  { id: 'inventory', label: '背包' },
  { id: 'contacts', label: '聯絡人' },
  { id: 'health', label: '狀態' },
  { id: 'saves', label: '存檔' },
  { id: 'settings', label: '設定' },
];

/**
 * Classified Left Column of Workbench (`UI_STANDARD` Rule 11 single-focus tabs):
 * - Tab 1 (`世界`): 時間、天氣、據點
 * - Tab 2 (`數值`): 現金與生理四維調整
 * - Tab 3 (`系統`): 運行模式、子工具、狀態重置
 */
export function CheatSidebar({
  state,
  workbenchMode,
  onChangeWorkbenchMode,
  phoneApp,
  onChangePhoneApp,
  onReplayTyping,
  onUnlockAllPublicVenues,
  onOpenSceneLab,
  onDispatch,
  onPatchCheat,
  onResetState,
  onCopySnapshot,
  onOpenRosterView,
  onOpenAtlasLab,
  onOpenBuildMode,
  onStartNewOnboarding,
  onOpenSettlement,
  onCollapse,
  embedded = false,
}: {
  state: GameState;
  workbenchMode: WorkbenchFocusMode;
  onChangeWorkbenchMode: (mode: WorkbenchFocusMode) => void;
  phoneApp: PhoneAppTab;
  onChangePhoneApp: (app: PhoneAppTab) => void;
  onReplayTyping: () => void;
  onTriggerTimeHint?: () => void;
  onUnlockAllPublicVenues?: () => void;
  onOpenSceneLab?: () => void;
  onDispatch: (action: GameAction) => void;
  onPatchCheat: (patch: {
    weather?: WeatherKind;
    cashDelta?: number;
    hygiene?: number;
    energy?: number;
    tension?: number;
    jumpToClock?: { targetHour: number; addDays?: number };
    jumpToMonthEnd?: boolean;
  }) => void;
  onResetState: () => void;
  onCopySnapshot: () => void;
  onOpenRosterView: () => void;
  onOpenAtlasLab?: () => void;
  onOpenBuildMode?: () => void;
  onStartNewOnboarding?: () => void;
  onOpenSettlement?: () => void;
  onCollapse?: () => void;
  embedded?: boolean;
}): ReactElement {
  const [activeTab, setActiveTab] = useState<CheatSidebarTab>('world');
  const [phoneMenuOpen, setPhoneMenuOpen] = useState<boolean>(false);
  const [skipMiniGames, setSkipMiniGames] = useState<boolean>(() => loadSkipMiniGames());

  useEffect(() => {
    const onSettingsSync = () => setSkipMiniGames(loadSkipMiniGames());
    window.addEventListener('nagi:gameplay-settings', onSettingsSync);
    return () => window.removeEventListener('nagi:gameplay-settings', onSettingsSync);
  }, []);

  const godModeLabel = state.godModeBuild ? '免費建造' : '正常建造';
  const miniGameLabel = skipMiniGames ? '略過互動' : '完整互動';

  const activePhoneLabel =
    PHONE_QUICK_TABS.find((t) => t.id === phoneApp)?.label ?? '桌面';

  const bodyContent = (
    <>
      {/* Header: Single Tier-1 Title + Icon-only Collapse */}
      <div className="flex items-center justify-between gap-2 shrink-0">
        <h2 className="text-[15px] font-bold m-0" style={{ color: 'var(--nagi-ink)' }}>
          除錯控制
        </h2>
        {onCollapse && !embedded && (
          <BrightButton variant="ghost" onClick={onCollapse} title="收起左欄">
            <CloseIcon size={16} />
          </BrightButton>
        )}
      </div>

      {/* 3-Tab Classified Switcher */}
      <div className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-slate-900/6 shrink-0">
        {CHEAT_TABS.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className="py-1.5 rounded-xl text-[12px] font-bold cursor-pointer transition"
              style={{
                backgroundColor: active ? 'var(--nagi-accent)' : 'transparent',
                color: active ? '#FFFFFF' : 'var(--nagi-ink-secondary)',
              }}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Scrollable Tab Body */}
      <div className={embedded ? 'space-y-3' : 'flex-1 min-h-0 overflow-y-auto nagi-scroll space-y-3 pr-0.5'}>
        {activeTab === 'world' && (
          <>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[12px] font-bold" style={{ color: 'var(--nagi-ink-secondary)' }}>
                  時間
                </span>
                <span className="text-[11px] font-bold tabular-nums" style={{ color: 'var(--nagi-ink-muted)' }}>
                  {state.clock.dateKey} {state.clock.timeHHMM}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <BrightButton variant="soft" onClick={() => onDispatch({ type: 'WAIT_MINUTES', minutes: 15 })}>
                  +15m
                </BrightButton>
                <BrightButton variant="soft" onClick={() => onDispatch({ type: 'WAIT_MINUTES', minutes: 60 })}>
                  +1h
                </BrightButton>
                <BrightButton variant="soft" onClick={() => onPatchCheat({ jumpToClock: { targetHour: 23 } })}>
                  23:00
                </BrightButton>
                <BrightButton variant="soft" onClick={() => onPatchCheat({ jumpToClock: { targetHour: 1, addDays: 1 } })}>
                  01:00
                </BrightButton>
              </div>
              <BrightButton variant="amber" className="w-full" onClick={() => onPatchCheat({ jumpToMonthEnd: true })}>
                月底結算
              </BrightButton>
            </div>

            <div className="space-y-1.5 pt-2.5 border-t border-slate-900/8">
              <div className="text-[12px] font-bold" style={{ color: 'var(--nagi-ink-secondary)' }}>
                天氣
              </div>
              <div className="grid grid-cols-4 gap-1">
                {(
                  [
                    { id: 'clear', label: '晴' },
                    { id: 'cloudy', label: '陰' },
                    { id: 'rain', label: '雨' },
                    { id: 'snow', label: '雪' },
                  ] as const
                ).map((w) => {
                  const active = state.clock.weather === w.id;
                  return (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => onPatchCheat({ weather: w.id })}
                      className="py-1.5 rounded-xl text-[12px] font-bold cursor-pointer transition"
                      style={{
                        backgroundColor: active ? 'var(--nagi-accent)' : 'rgba(24,34,50,0.06)',
                        color: active ? '#FFFFFF' : 'var(--nagi-ink)',
                      }}
                    >
                      {w.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5 pt-2.5 border-t border-slate-900/8">
              <div className="text-[12px] font-bold" style={{ color: 'var(--nagi-ink-secondary)' }}>
                據點
              </div>
              <div className="grid grid-cols-3 gap-1">
                {INITIAL_DEBUG_VENUES.map((vid) => {
                  const active = state.location.venueId === vid;
                  const shortVenue = vid === 'ginza_boss_loft' ? '閣樓' : vid === 'spa_hq' ? '本店' : '錢湯';
                  return (
                    <button
                      key={vid}
                      type="button"
                      onClick={() => onDispatch({ type: 'MOVE_VENUE', targetVenueId: vid, useTaxi: false })}
                      className="py-1.5 px-1 rounded-xl text-[12px] font-bold cursor-pointer truncate transition"
                      style={{
                        backgroundColor: active ? 'var(--nagi-accent)' : 'rgba(24,34,50,0.06)',
                        color: active ? '#FFFFFF' : 'var(--nagi-ink)',
                      }}
                    >
                      {shortVenue}
                    </button>
                  );
                })}
              </div>
              {onUnlockAllPublicVenues && (
                <BrightButton variant="soft" className="w-full text-[11px]" onClick={onUnlockAllPublicVenues}>
                  解鎖商店 ({state.unlockedVenues.length})
                </BrightButton>
              )}
            </div>
          </>
        )}

        {activeTab === 'stats' && (
          <>
            <div className="space-y-2">
              <div className="flex items-center justify-between text-[12px]">
                <span className="font-bold" style={{ color: 'var(--nagi-ink-secondary)' }}>
                  現金
                </span>
                <span className="font-bold tabular-nums" style={{ color: 'var(--nagi-ink)' }}>
                  ¥{state.economy.cash.toLocaleString('en-US')}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => onPatchCheat({ cashDelta: 100000 })}
                  className="py-1.5 rounded-xl bg-emerald-600/15 text-emerald-800 text-[12px] font-bold cursor-pointer hover:bg-emerald-600/20"
                >
                  +10萬
                </button>
                <button
                  type="button"
                  onClick={() => onPatchCheat({ cashDelta: -20000 })}
                  className="py-1.5 rounded-xl bg-rose-600/15 text-rose-800 text-[12px] font-bold cursor-pointer hover:bg-rose-600/20"
                >
                  -2萬
                </button>
              </div>
            </div>

            <div className="space-y-2.5 pt-2.5 border-t border-slate-900/8">
              <div className="text-[12px] font-bold" style={{ color: 'var(--nagi-ink-secondary)' }}>
                生理
              </div>

              <label className="block space-y-1">
                <div className="flex justify-between text-[12px] font-medium">
                  <span>體力</span>
                  <span className="tabular-nums">{Math.round(state.needs.energy)}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(state.needs.energy)}
                  onChange={(e) => onPatchCheat({ energy: Number(e.target.value) })}
                  className="w-full cursor-pointer"
                  style={{ accentColor: 'var(--nagi-need-energy)' }}
                />
              </label>

              <label className="block space-y-1">
                <div className="flex justify-between text-[12px] font-medium">
                  <span>整潔</span>
                  <span className="tabular-nums">{Math.round(state.needs.hygiene)}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(state.needs.hygiene)}
                  onChange={(e) => onPatchCheat({ hygiene: Number(e.target.value) })}
                  className="w-full cursor-pointer"
                  style={{ accentColor: 'var(--nagi-need-hygiene)' }}
                />
              </label>

              <label className="block space-y-1">
                <div className="flex justify-between text-[12px] font-medium">
                  <span>躁動</span>
                  <span className="tabular-nums">{Math.round(state.needs.tension)}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(state.needs.tension)}
                  onChange={(e) => onPatchCheat({ tension: Number(e.target.value) })}
                  className="w-full cursor-pointer"
                  style={{ accentColor: 'var(--nagi-need-tension)' }}
                />
              </label>
            </div>
          </>
        )}

        {activeTab === 'system' && (
          <>
            <div className="space-y-1.5">
              <div className="text-[12px] font-bold" style={{ color: 'var(--nagi-ink-secondary)' }}>
                檢視模式
              </div>
              <div className="grid grid-cols-3 gap-1">
                {(
                  [
                    { id: 'playable', label: '實機' },
                    { id: 'phone_focus', label: '手機' },
                    { id: 'stage', label: '舞台' },
                  ] as const
                ).map((m) => {
                  const active = workbenchMode === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => onChangeWorkbenchMode(m.id)}
                      className="py-1.5 px-1 rounded-xl text-[12px] font-bold cursor-pointer transition"
                      style={{
                        backgroundColor: active ? 'var(--nagi-accent)' : 'rgba(24,34,50,0.06)',
                        color: active ? '#FFFFFF' : 'var(--nagi-ink)',
                      }}
                    >
                      {m.label}
                    </button>
                  );
                })}
              </div>

              {workbenchMode === 'phone_focus' && (
                <div className="relative pt-1 flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setPhoneMenuOpen((v) => !v)}
                    className="flex-1 h-8 px-3 rounded-xl text-[12px] font-bold flex items-center justify-between border cursor-pointer bg-white/80"
                    style={{ borderColor: 'rgba(69,104,114,0.2)', color: 'var(--nagi-ink)' }}
                  >
                    <span>頁面：{activePhoneLabel}</span>
                    <span className="text-[10px] opacity-65">{phoneMenuOpen ? '▴' : '▾'}</span>
                  </button>
                  <BrightButton variant="soft" className="h-8 px-2.5 text-[11px]" onClick={onReplayTyping}>
                    重播打字
                  </BrightButton>

                  {phoneMenuOpen && (
                    <div
                      className="absolute left-0 top-10 z-30 w-40 rounded-2xl p-1 border shadow-xl space-y-0.5"
                      style={{
                        backgroundColor: 'rgba(255,255,255,0.96)',
                        backdropFilter: 'blur(16px)',
                        borderColor: 'rgba(69,104,114,0.16)',
                      }}
                    >
                      {PHONE_QUICK_TABS.map((t) => {
                        const active = phoneApp === t.id;
                        return (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => {
                              onChangePhoneApp(t.id);
                              setPhoneMenuOpen(false);
                            }}
                            className="w-full px-2.5 py-1 rounded-xl text-left text-[12px] font-bold cursor-pointer"
                            style={{
                              backgroundColor: active ? 'var(--nagi-accent-soft)' : 'transparent',
                              color: active ? 'var(--nagi-accent)' : 'var(--nagi-ink-secondary)',
                            }}
                          >
                            {t.label}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="space-y-1.5 pt-2.5 border-t border-slate-900/8">
              <div className="text-[12px] font-bold" style={{ color: 'var(--nagi-ink-secondary)' }}>
                便利開關
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => onDispatch({ type: 'TOGGLE_GOD_MODE_BUILD' })}
                  className="py-1.5 px-2 rounded-xl text-[12px] font-bold cursor-pointer transition border"
                  style={{
                    backgroundColor: state.godModeBuild ? 'var(--nagi-card-gold)' : 'rgba(24,34,50,0.06)',
                    borderColor: state.godModeBuild ? 'rgba(184,144,102,0.45)' : 'transparent',
                    color: state.godModeBuild ? '#7D5524' : 'var(--nagi-ink)',
                  }}
                >
                  {godModeLabel}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const next = !skipMiniGames;
                    persistSkipMiniGames(next);
                    setSkipMiniGames(next);
                  }}
                  className="py-1.5 px-2 rounded-xl text-[12px] font-bold cursor-pointer transition border"
                  style={{
                    backgroundColor: skipMiniGames ? 'var(--nagi-card-mint)' : 'rgba(24,34,50,0.06)',
                    borderColor: skipMiniGames ? 'rgba(74,147,121,0.42)' : 'transparent',
                    color: skipMiniGames ? '#2B6E56' : 'var(--nagi-ink)',
                  }}
                >
                  {miniGameLabel}
                </button>
              </div>
            </div>

            <div className="space-y-1.5 pt-2.5 border-t border-slate-900/8">
              <div className="text-[12px] font-bold" style={{ color: 'var(--nagi-ink-secondary)' }}>
                工具
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {onOpenSceneLab && (
                  <BrightButton variant="soft" className="text-[12px]" onClick={onOpenSceneLab}>
                    調光室
                  </BrightButton>
                )}
                <BrightButton variant="soft" className="text-[12px]" onClick={onOpenRosterView}>
                  資產表
                </BrightButton>
                {onOpenBuildMode && (
                  <BrightButton variant="primary" className="text-[12px]" onClick={onOpenBuildMode}>
                    建造室
                  </BrightButton>
                )}
                {onOpenAtlasLab && (
                  <BrightButton variant="soft" className="text-[12px]" onClick={onOpenAtlasLab}>
                    AI 測速
                  </BrightButton>
                )}
                {onStartNewOnboarding && (
                  <BrightButton variant="soft" className="text-[12px]" onClick={onStartNewOnboarding}>
                    新局引導
                  </BrightButton>
                )}
                {onOpenSettlement && (
                  <BrightButton variant="soft" className="text-[12px]" onClick={onOpenSettlement}>
                    結算單
                  </BrightButton>
                )}
              </div>
            </div>

            <div className="space-y-1.5 pt-2.5 border-t border-slate-900/8">
              <div className="text-[12px] font-bold" style={{ color: 'var(--nagi-ink-secondary)' }}>
                資料
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <BrightButton variant="primary" className="text-[12px]" onClick={onCopySnapshot}>
                  複製 JSON
                </BrightButton>
                <BrightButton variant="soft" className="text-[12px]" onClick={onResetState}>
                  重置
                </BrightButton>
              </div>
            </div>
          </>
        )}
      </div>
    </>
  );

  if (embedded) {
    return <aside className="w-full flex flex-col gap-3">{bodyContent}</aside>;
  }

  return (
    <aside className="w-68 shrink-0 h-full max-h-full flex flex-col overflow-hidden">
      <GlassPanel strong className="p-3.5 h-full flex flex-col gap-3 overflow-hidden">
        {bodyContent}
      </GlassPanel>
    </aside>
  );
}

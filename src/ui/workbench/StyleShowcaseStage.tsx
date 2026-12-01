import { useState, type ReactElement } from 'react';
import type { GameAction, GameState, RegistryBundle } from '../../core/types.ts';
import type { UiVariantParams } from '../../design-system/visual-tokens.ts';
import {
  DEBUG_PLACEHOLDER_SLOTS,
  getVnCyclesBgPlaceholderUrl,
} from '../assets/assetResolver.ts';
import { TokyoCityMapCanvas } from '../map/TokyoCityMapCanvas.tsx';
import { BrightPhoneOs, MiniPhoneDockButton, type PhoneAppTab } from '../phone/BrightPhoneOs.tsx';
import { BrightButton, GlassPanel } from '../primitives/GlassPrimitives.tsx';
import { DiceD8Icon } from '../primitives/VectorIcons.tsx';
import { RoomSceneStage } from '../scene/RoomSceneStage.tsx';
import { BUILD_CATALOG, resolveSpriteMeta } from '../build/buildModeTypes.ts';
import { CancelCloseIcon, MoveDragIcon } from '../build/buildModeIcons.tsx';

export type ShowcaseElementTab = 'room' | 'phone' | 'map' | 'vn_dice' | 'session';

/**
 * Renders all 5 core UI layers inside the single `412x892` bright-glass viewport,
 * proving every layer obeys one consistent design language and responds live to both
 * Left Cheat State & Right Visual Shader Sliders.
 */
export function StyleShowcaseStage({
  state,
  registries,
  activeTab,
  onSelectTab,
  variants,
  onChangeVariants,
  onDispatch,
  onPushToast,
  focusVenueId = null,
  focusNonce = 0,
  openSceneLabNonce = 0,
}: {
  state: GameState;
  registries: RegistryBundle;
  activeTab: ShowcaseElementTab;
  onSelectTab: (tab: ShowcaseElementTab) => void;
  variants: UiVariantParams;
  onChangeVariants?: (patch: Partial<UiVariantParams>) => void;
  onDispatch: (action: GameAction) => void;
  onPushToast: (text: string) => void;
  focusVenueId?: string | null;
  focusNonce?: number;
  openSceneLabNonce?: number;
}): ReactElement {
  const [phoneApp, setPhoneApp] = useState<PhoneAppTab>('home');
  const [diceRollResult, setDiceRollResult] = useState<number[] | null>([6, 8, 4]);
  const [sessionCompareMode, setSessionCompareMode] = useState<'pure_glass' | 'room_silhouette'>('pure_glass');
  const [sessionTensionHeat, setSessionTensionHeat] = useState<number>(6);
  const [awkwardStateDemo, setAwkwardStateDemo] = useState<boolean>(false);
  const [showOutlineBoard, setShowOutlineBoard] = useState<boolean>(false);
  const [outlineSampleId, setOutlineSampleId] = useState<string>(
    BUILD_CATALOG[0]?.catalogId ?? 'f095_chesterfield_tufted_sofa_3seat'
  );
  const [activeOutlinePreset, setActiveOutlinePreset] = useState<'1.5' | '2.0' | '2.5' | '0.0'>('2.0');

  const outlineSampleMeta =
    resolveSpriteMeta(outlineSampleId, 0) ??
    resolveSpriteMeta(BUILD_CATALOG[0]?.catalogId ?? '', 0);

  const currentVenue =
    registries.venues.venues.find((v) => v.id === state.location.venueId) ??
    registries.venues.venues[0];
  const currentZone =
    currentVenue.zones.find((z) => z.id === state.location.zoneId) ?? currentVenue.zones[0];
  const adjacentZones = currentVenue.zones.filter((z) => z.id !== currentZone.id).slice(0, 3);

  const vnBgUrl = getVnCyclesBgPlaceholderUrl(currentVenue.id, 'raw');
  const slot1 = DEBUG_PLACEHOLDER_SLOTS[0];
  const slot2 = DEBUG_PLACEHOLDER_SLOTS[1];

  return (
    <div className="relative w-full h-full flex flex-col overflow-hidden">
      {/* Main Interactive Viewport Content */}
      <div className="relative flex-1 overflow-hidden">
        {/* 1. ISOLATED ISOMETRIC ROOM STAGE (`src/ui/scene/RoomSceneStage.tsx`) */}
        {activeTab === 'room' && (
          <RoomSceneStage
            state={state}
            registries={registries}
            currentVenue={currentVenue}
            currentZone={currentZone}
            adjacentZones={adjacentZones}
            onDispatch={onDispatch}
            onPushToast={onPushToast}
            onJumpToMap={() => onSelectTab('map')}
            onJumpToMessages={() => {
              setPhoneApp('messages');
              onSelectTab('phone');
            }}
            onJumpToVnDice={() => onSelectTab('vn_dice')}
            onOpenSaveModal={() => {
              setPhoneApp('saves');
              onSelectTab('phone');
            }}
            openSceneLabNonce={openSceneLabNonce}
          />
        )}

        {/* 2. EXPANDABLE BRIGHT-GLASS PHONE OS */}
        {activeTab === 'phone' && (
          <div className="w-full h-full p-3" style={{ background: 'var(--nagi-canvas-gradient)' }}>
            <BrightPhoneOs
              state={state}
              registries={registries}
              activeApp={phoneApp}
              onChangeApp={setPhoneApp}
              variants={variants}
              onChangeVariants={onChangeVariants}
              mapFocusVenueId={focusVenueId}
              mapFocusNonce={focusNonce}
              onDispatch={onDispatch}
              onPushToast={onPushToast}
              onTravelComplete={() => onSelectTab('room')}
            />
          </div>
        )}

        {/* 3. DUAL-LOD TOKYO CITY MAP (`L0 <-> L2`) */}
        {activeTab === 'map' && (
          <div className="w-full h-full p-3" style={{ backgroundColor: 'var(--nagi-sea-canvas)' }}>
            <TokyoCityMapCanvas
              state={state}
              registries={registries}
              onDispatch={onDispatch}
              focusVenueId={focusVenueId}
              focusNonce={focusNonce}
              onTravelComplete={() => onSelectTab('room')}
            />
          </div>
        )}

        {/* 4. EYE-LEVEL CYCLES VN DIALOGUE + TACTILE D8 CHECK (`G09: A`, `G31`) */}
        {activeTab === 'vn_dice' && (
          <div className="relative w-full h-full overflow-hidden">
            <img
              src={vnBgUrl}
              alt={`${currentVenue.name} VN Cycles 背景`}
              className="w-full h-full object-cover transition-[filter] duration-200"
              style={{ filter: `blur(calc(var(--nagi-vn-blur) * 0.45)) brightness(1.03)` }}
            />

            {/* Center Stand-In Tachi (`filler_*` non-spoiler!) */}
            <div className="absolute inset-x-0 bottom-36 flex justify-center pointer-events-none">
              <img
                src={slot2.tachiUrl}
                alt={slot2.debugLabel}
                className="h-[390px] w-auto object-contain drop-shadow-xl"
              />
            </div>

            {/* Tactile Bright-Glass D8 Check Floating Card */}
            <GlassPanel strong className="mx-3 mt-3 relative z-20 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <DiceD8Icon size={20} />
                  <span className="text-[13px] font-bold text-[#182232]">D8 話術交涉檢定（難度：普通）</span>
                </div>
                <BrightButton
                  variant="primary"
                  onClick={() =>
                    setDiceRollResult([
                      Math.floor(Math.random() * 8) + 1,
                      Math.floor(Math.random() * 8) + 1,
                      Math.floor(Math.random() * 8) + 1,
                    ])
                  }
                >
                  點擊擲骰
                </BrightButton>
              </div>
              {diceRollResult && (
                <div className="flex items-center justify-between text-[12px]">
                  <div className="flex gap-1.5">
                    {diceRollResult.map((val, i) => (
                      <span
                        key={i}
                        className="w-7 h-7 rounded-lg font-bold tabular-nums flex items-center justify-center border"
                        style={
                          val >= 7
                            ? { backgroundColor: 'var(--nagi-accent)', color: '#FFFFFF', borderColor: 'var(--nagi-accent)' }
                            : { backgroundColor: 'rgba(255,255,255,0.85)', color: 'var(--nagi-ink-secondary)', borderColor: 'rgba(24,34,50,0.12)' }
                        }
                      >
                        {val}
                      </span>
                    ))}
                  </div>
                  <span className="font-bold" style={{ color: 'var(--nagi-accent)' }}>
                    命中 {diceRollResult.filter((v) => v >= 7).length} 顆（需 ≥ 7）
                  </span>
                </div>
              )}
            </GlassPanel>

            {/* Bright-Glass VN Dialogue Card (`[TEMP_SCRIPT]`) */}
            <GlassPanel strong className="absolute bottom-3 left-3 right-3 p-3.5 space-y-2 z-20">
              <div className="flex items-center justify-between">
                <span
                  className="px-2.5 py-0.5 rounded-full text-[12px] font-bold"
                  style={{ backgroundColor: 'var(--nagi-accent-soft)', color: 'var(--nagi-accent)' }}
                >
                  {slot2.debugLabel}
                </span>
                <span className="text-[12px] font-medium text-[#7B8BA3]">[TEMP_SCRIPT]</span>
              </div>
              <p className="text-[14px] leading-relaxed text-[#182232] m-0">
                「剛忙完手邊的事就趕過來了……等一下的調理時段，這裏光線這樣調還蠻讓人放鬆的。」
              </p>
              <div className="grid grid-cols-2 gap-2 pt-1">
                <BrightButton variant="primary" onClick={() => onPushToast('選擇了溫和應對')}>
                  為你調整燈光 [0m]
                </BrightButton>
                <BrightButton variant="soft" onClick={() => onPushToast('選擇了深入試探')}>
                  聊聊近況 [+15m]
                </BrightButton>
              </div>
            </GlassPanel>
          </div>
        )}

        {/* 5. SALON SESSION A/B PREVIEW + AWKWARD BOUNDARY STATE (`G28`, `G29`, `G30`) */}
        {activeTab === 'session' && (
          <div className="relative w-full h-full overflow-hidden p-3 space-y-3 bg-gradient-to-b from-[#E5EDF8] to-[#EEF2F7]">
            {sessionCompareMode === 'room_silhouette' && (
              <img
                src={vnBgUrl}
                alt="Treatment Room Backdrop"
                className="absolute inset-0 w-full h-full object-cover opacity-35"
                style={{ filter: 'blur(4px) var(--nagi-room-filter)' }}
              />
            )}

            <div className="relative z-10 space-y-2.5">
              {/* Toggle between Pure Glass Tactical vs Silhouette Backdrop (`G28`) */}
              <div className="flex items-center justify-between gap-2">
                <span className="text-[13px] font-bold text-[#182232]">包廂調理視覺對照</span>
                <div className="flex gap-1.5">
                  <BrightButton
                    variant={sessionCompareMode === 'pure_glass' ? 'primary' : 'soft'}
                    onClick={() => setSessionCompareMode('pure_glass')}
                  >
                    A 純毛玻璃
                  </BrightButton>
                  <BrightButton
                    variant={sessionCompareMode === 'room_silhouette' ? 'primary' : 'soft'}
                    onClick={() => setSessionCompareMode('room_silhouette')}
                  >
                    B 實景+剪影
                  </BrightButton>
                </div>
              </div>

              {/* Client Subtle Reaction Card (No exact release cap shown! `G29: A`) */}
              <GlassPanel strong className="p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <img
                      src={slot1.tachiUrl}
                      alt={slot1.debugLabel}
                      className="w-11 h-11 rounded-xl object-cover object-top bg-slate-200 border border-white"
                    />
                    <div>
                      <div className="text-[14px] font-bold text-[#182232]">{slot1.debugLabel} · 回合 3/7</div>
                      <div className="text-[12px] text-[#52627A]">防備已放鬆 · 隱含反應：呼吸微急促</div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAwkwardStateDemo((v) => !v)}
                    className={`px-2 py-1 rounded-lg text-[12px] font-bold cursor-pointer ${
                      awkwardStateDemo
                        ? 'bg-rose-500 text-white'
                        : 'bg-slate-900/8 text-[#52627A]'
                    }`}
                  >
                    {awkwardStateDemo ? '戒備' : '越界'}
                  </button>
                </div>

                {/* Blurred Heat Bar (exact ceiling hidden!) */}
                <div className="space-y-1">
                  <div className="flex justify-between text-[12px] text-[#52627A]">
                    <span>體感熱度（耐力臨界點未明）</span>
                    <span>{sessionTensionHeat >= 8 ? '接近極限徵兆' : '穩定升溫'}</span>
                  </div>
                  <div className="h-2.5 rounded-full bg-slate-900/10 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${sessionTensionHeat * 10}%`,
                        background: 'linear-gradient(90deg, var(--nagi-accent) 0%, var(--nagi-warm) 65%, var(--nagi-alert) 100%)',
                      }}
                    />
                  </div>
                </div>

                {awkwardStateDemo && (
                  <div className="rounded-xl p-2.5 bg-rose-50 border border-rose-200 text-[12px] text-rose-900 leading-relaxed">
                    <strong>強制越界觸發「尷尬戒備（Awkward）」</strong>：客人立刻收手起身離場、好感大幅下降；後續需道歉安撫或完成一次純放鬆調理才可化解心結。
                  </div>
                )}
              </GlassPanel>

              {/* Technique Cards (No premature lock — full freedom) */}
              <div className="grid grid-cols-2 gap-2">
                {registries.gameplay.sessionMechanics.actions.slice(0, 4).map((act) => (
                  <GlassPanel key={act.id} className="p-2.5 flex flex-col justify-between gap-1.5">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[13px] font-bold text-[#182232]">{act.label}</span>
                      <span
                        className="px-1.5 py-0.5 rounded text-[12px] font-bold"
                        style={
                          act.tier === 'intimate'
                            ? { backgroundColor: 'var(--nagi-card-rose)', color: 'var(--nagi-alert)' }
                            : { backgroundColor: 'var(--nagi-accent-soft)', color: 'var(--nagi-accent)' }
                        }
                      >
                        {act.tier === 'intimate' ? '親密' : '基礎'}
                      </span>
                    </div>
                    <BrightButton
                      variant="soft"
                      onClick={() => setSessionTensionHeat((h) => (h >= 9 ? 3 : h + 2))}
                    >
                      施作
                    </BrightButton>
                  </GlassPanel>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Persistent Mini Phone Dock & Outline Comparison Trigger strictly on Room Stage */}
        {activeTab === 'room' && (
          <>
            <div className="absolute bottom-3 left-3 z-30">
              <MiniPhoneDockButton
                unreadCount={Math.max(state.unreadPhoneCount, 1)}
                onOpen={() => onSelectTab('phone')}
              />
            </div>
            <div className="absolute bottom-3 right-3 z-30">
              <button
                type="button"
                data-outline-compare-toggle="true"
                onClick={() => setShowOutlineBoard((v) => !v)}
                className="h-9 px-3 rounded-full border text-[12px] font-bold cursor-pointer transition active:scale-95"
                style={{
                  backgroundColor: showOutlineBoard ? 'var(--nagi-accent)' : 'var(--nagi-glass-strong-bg)',
                  backdropFilter: 'blur(var(--nagi-glass-blur))',
                  WebkitBackdropFilter: 'blur(var(--nagi-glass-blur))',
                  borderColor: 'var(--nagi-glass-border)',
                  boxShadow: 'var(--nagi-glass-shadow)',
                  color: showOutlineBoard ? '#FFFFFF' : 'var(--nagi-ink)',
                }}
              >
                白邊對比
              </button>
            </div>
          </>
        )}

        {/* 4-Pane Selection Outline Width Comparison Board (`原 #18`: Game 1.5x / 2.0x / 2.5x vs Build 0x + 格線手把) */}
        {showOutlineBoard && (
          <div
            data-outline-compare-board="true"
            className="absolute inset-x-3 top-14 z-40 rounded-2xl p-2.5 border space-y-2"
            style={{
              backgroundColor: 'var(--nagi-glass-strong-bg)',
              backdropFilter: 'blur(18px)',
              WebkitBackdropFilter: 'blur(18px)',
              borderColor: 'var(--nagi-glass-border)',
              boxShadow: 'var(--nagi-glass-shadow)',
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12.5px] font-extrabold text-[#182232]">白邊粗細對比</span>
              <div className="flex items-center gap-1">
                {(
                  [
                    { id: 'f095_chesterfield_tufted_sofa_3seat', label: '沙發' },
                    { id: 'f003_hinoki_cold_plunge_barrel', label: '浴桶' },
                    { id: 'f243_cantilevered_arc_floor_lamp', label: '立燈' },
                  ] as const
                ).map((sample) => (
                  <button
                    key={sample.id}
                    type="button"
                    onClick={() => setOutlineSampleId(sample.id)}
                    className="h-6 px-2 rounded-full text-[10.5px] font-bold cursor-pointer transition"
                    style={{
                      backgroundColor: outlineSampleId === sample.id ? 'var(--nagi-accent)' : 'rgba(15,23,42,0.06)',
                      color: outlineSampleId === sample.id ? '#FFFFFF' : 'var(--nagi-ink-secondary)',
                    }}
                  >
                    {sample.label}
                  </button>
                ))}
                <button
                  type="button"
                  aria-label="關閉"
                  onClick={() => setShowOutlineBoard(false)}
                  className="w-6 h-6 rounded-full flex items-center justify-center cursor-pointer hover:bg-slate-900/6"
                  style={{ color: 'var(--nagi-ink-secondary)' }}
                >
                  <CancelCloseIcon size={13} />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { key: '1.5', title: 'Game 1.5x', tag: '細邊', radius: 1.4, isBuild: false },
                  { key: '2.0', title: 'Game 2.0x', tag: '預設', radius: 2.2, isBuild: false },
                  { key: '2.5', title: 'Game 2.5x', tag: '粗邊', radius: 3.1, isBuild: false },
                  { key: '0.0', title: 'Build 0x', tag: '格線手把', radius: 0, isBuild: true },
                ] as const
              ).map((pane) => {
                const selected = activeOutlinePreset === pane.key;
                const filterId = `nagi-outline-cmp-${pane.key.replace('.', '_')}`;
                return (
                  <button
                    key={pane.key}
                    type="button"
                    data-outline-pane={pane.key}
                    onClick={() => setActiveOutlinePreset(pane.key)}
                    className="rounded-xl p-1.5 border text-left cursor-pointer transition flex flex-col gap-1"
                    style={{
                      backgroundColor: selected ? 'var(--nagi-card-selected)' : 'rgba(255,255,255,0.78)',
                      borderColor: selected ? 'var(--nagi-accent)' : 'var(--nagi-glass-hairline)',
                      boxShadow: selected ? '0 0 0 1.5px var(--nagi-accent)' : undefined,
                    }}
                  >
                    <div
                      className="relative w-full h-[108px] rounded-lg overflow-hidden flex items-center justify-center"
                      style={{
                        background: pane.isBuild
                          ? 'linear-gradient(180deg, #E3DCD0 0%, #D3C7B4 100%)'
                          : 'linear-gradient(180deg, #CDD7DD 0%, #B8C4CC 100%)',
                      }}
                    >
                      {pane.isBuild && (
                        <svg viewBox="0 0 140 96" className="absolute inset-0 w-full h-full pointer-events-none" aria-hidden="true">
                          <polygon
                            points="70,22 118,48 70,74 22,48"
                            fill="rgba(41, 140, 107, 0.24)"
                            stroke="#298C6B"
                            strokeWidth="1.6"
                          />
                          <line x1="46" y1="35" x2="94" y2="61" stroke="#298C6B" strokeWidth="0.9" strokeOpacity="0.65" />
                          <line x1="94" y1="35" x2="46" y2="61" stroke="#298C6B" strokeWidth="0.9" strokeOpacity="0.65" />
                        </svg>
                      )}
                      {outlineSampleMeta && (
                        <svg viewBox="0 0 120 96" className="relative z-10 w-full h-full" aria-hidden="true">
                          {!pane.isBuild && (
                            <defs>
                              <filter id={filterId} x="-15%" y="-15%" width="130%" height="130%">
                                <feMorphology in="SourceAlpha" operator="dilate" radius={pane.radius} result="dilated" />
                                <feFlood floodColor="#FEFEFF" floodOpacity="0.96" result="white" />
                                <feComposite in="white" in2="dilated" operator="in" result="outline" />
                                <feMerge>
                                  <feMergeNode in="outline" />
                                  <feMergeNode in="SourceGraphic" />
                                </feMerge>
                              </filter>
                            </defs>
                          )}
                          <image
                            href={outlineSampleMeta.urls.colorUrl}
                            x="18"
                            y="8"
                            width="84"
                            height="80"
                            preserveAspectRatio="xMidYMid meet"
                            filter={pane.isBuild ? undefined : `url(#${filterId})`}
                          />
                        </svg>
                      )}
                      {pane.isBuild && (
                        <div
                          className="absolute z-20 w-7 h-7 rounded-full border flex items-center justify-center shadow-sm"
                          style={{
                            backgroundColor: 'rgba(255,255,255,0.92)',
                            borderColor: 'var(--nagi-accent)',
                            color: 'var(--nagi-accent)',
                          }}
                        >
                          <MoveDragIcon size={14} />
                        </div>
                      )}
                    </div>
                    <div className="flex items-center justify-between px-0.5 text-[10.5px] font-bold">
                      <span className="text-[#182232]">{pane.title}</span>
                      <span
                        className="px-1.5 py-0.2 rounded-full text-[9.5px]"
                        style={{
                          backgroundColor: pane.isBuild ? 'rgba(41,140,107,0.14)' : 'var(--nagi-accent-soft)',
                          color: pane.isBuild ? '#298C6B' : 'var(--nagi-accent)',
                        }}
                      >
                        {pane.tag}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Bottom Workbench Element Bar (Proving all 5 core UI layers align visually) */}
      <nav
        className="px-2 py-2 flex items-center justify-between gap-1 border-t shrink-0"
        style={{
          backgroundColor: 'var(--nagi-glass-strong-bg)',
          backdropFilter: 'blur(var(--nagi-glass-blur))',
          borderColor: 'var(--nagi-glass-border)',
        }}
      >
        {(
          [
            { id: 'room', label: '1.房間' },
            { id: 'phone', label: '2.手機' },
            { id: 'map', label: '3.地圖' },
            { id: 'vn_dice', label: '4.對話' },
            { id: 'session', label: '5.包廂' },
          ] as const
        ).map((item) => {
          const isOn = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className="flex-1 py-1.5 rounded-xl text-[12px] font-bold transition cursor-pointer"
              style={
                isOn
                  ? { backgroundColor: 'var(--nagi-accent)', color: '#FFFFFF', boxShadow: '0 2px 6px rgba(15,23,42,0.12)' }
                  : { color: 'var(--nagi-ink-secondary)' }
              }
            >
              {item.label}
            </button>
          );
        })}
      </nav>
    </div>
  );
}

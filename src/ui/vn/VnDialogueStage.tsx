import { useEffect, useRef, useState, type ReactElement } from 'react';
import { buildD4PreviewPool, resolveItemBoostDieKind } from '../../core/socialCheck.ts';
import type { GameState, RegistryBundle } from '../../core/types.ts';
import {
  formatVnText,
  getCurrentVnNode,
  resolveVnNodeText,
  type ActiveVnRuntimeState,
  type VnScriptsRegistry,
} from '../../core/vnEngine.ts';
import {
  DEBUG_PLACEHOLDER_SLOTS,
  getConciseItemTitle,
  getItemPlaceholderUrl,
  getProtagonistPlaceholderUrls,
  getVnCyclesBgPlaceholderUrl,
} from '../assets/assetResolver.ts';
import { playCheckSuccessSfx } from '../audio/rewardSfx.ts';
import { playVoiceCue, stopVoiceCue } from '../audio/voiceCuePlayer.ts';
import { BrightButton, GlassPanel } from '../primitives/GlassPrimitives.tsx';
import { ChevronLeftIcon, DiceD8Icon } from '../primitives/VectorIcons.tsx';
import {
  WebglGlassDiceCanvas,
  type D4PoolSlot,
  type DicePoolPhase,
} from './WebglGlassDiceCanvas.tsx';

function sanitizeChoiceLabel(raw: string): string {
  return raw
    .replace(/^\s*\d+[.、)\]]\s*/, '')
    .replace(/【[^】]*(?:劇透|spoiler)[^】]*】/gi, '')
    .replace(/\([^)]*(?:劇透|spoiler)[^)]*\)/gi, '')
    .trim();
}

function computeCharDelayMs(ch: string): number {
  if ('。！？…'.includes(ch)) return 85;
  if ('，、；：'.includes(ch)) return 45;
  return 20;
}

/**
 * Interactive Visual Novel Stage (`#4–#8` + `Q1, Q2`):
 * - Zero top-bar chrome buttons (`Q1`).
 * - Dual-stage real tachi (`boss_tachi` + NPC `tachiUrl`) with active-speaker spotlighting (`#8`).
 * - Centered choice modal & D8 check overlay with soft stage focus backdrop (`#5`).
 * - Strictly fixed bottom dialogue HUD height (`116px`) + floating game nameplate (`#7`) + dynamic `▼` indicator (`#6`).
 */
export function VnDialogueStage({
  vnState,
  scriptsReg,
  registries,
  venueId,
  protagonistStats,
  activeMoodlets,
  inventory,
  elapsedDays = 0,
  currentBodyId,
  onAdvanceLine,
  onChooseOption,
  onRollCheck,
  onClose,
}: {
  vnState: ActiveVnRuntimeState;
  scriptsReg: VnScriptsRegistry;
  registries: RegistryBundle;
  venueId: string;
  protagonistStats?: GameState['protagonistStats'];
  activeMoodlets?: GameState['needs']['activeMoodlets'];
  inventory?: GameState['inventory'];
  elapsedDays?: number;
  currentBodyId?: string;
  onAdvanceLine: () => void;
  onChooseOption: (choiceIdx: number) => void;
  onRollCheck: (boostItemId?: string) => void;
  onClose: () => void;
}): ReactElement {
  const activeScript = scriptsReg.scripts[vnState.scriptId];
  const node = getCurrentVnNode(vnState, scriptsReg);
  const bgUrl = getVnCyclesBgPlaceholderUrl(venueId, 'raw');
  const protagonist = getProtagonistPlaceholderUrls();
  const slot =
    DEBUG_PLACEHOLDER_SLOTS.find((s) => s.slotKey === vnState.contextSlotKey) ??
    DEBUG_PLACEHOLDER_SLOTS[0];
  const statKey = node?.stat ?? 'talk';
  const statLabel =
    registries.gameplay.socialCheck.stats.find((s) => s.id === statKey)?.label ??
    '話術';
  const moodBonus =
    activeMoodlets?.reduce(
      (sum, m) => sum + (m.checkBonusDelta ?? 0) + (m.statBonus?.[statKey] ?? 0),
      0
    ) ?? 0;

  const [selectedBoostItemId, setSelectedBoostItemId] = useState<string | null>(null);
  const boostItems = inventory
    ? registries.gameplay.items.catalog.filter(
        (it) => (inventory[it.id] ?? 0) > 0 && resolveItemBoostDieKind(it) !== null
      )
    : [];
  const selectedBoostItem =
    boostItems.find((it) => it.id === selectedBoostItemId) ?? null;
  const selectedBoostDieKind = resolveItemBoostDieKind(selectedBoostItem);

  const d4Preview = buildD4PreviewPool(
    protagonistStats?.[statKey]?.rank ?? 1,
    moodBonus,
    node?.difficulty ?? 'normal',
    selectedBoostDieKind,
    elapsedDays,
    registries.gameplay.socialCheck
  );
  const baseDiceCount = d4Preview.baseCount;
  const totalPreviewDice = d4Preview.specs.length;

  const [visibleChars, setVisibleChars] = useState<number>(0);
  const [dicePhase, setDicePhase] = useState<'idle' | DicePoolPhase>('idle');
  const [visibleDiceCount, setVisibleDiceCount] = useState<number>(baseDiceCount);
  const [showBonusPulse, setShowBonusPulse] = useState<boolean>(false);
  const [lockedCount, setLockedCount] = useState<number>(0);
  const [injectedCount, setInjectedCount] = useState<number>(0);
  const [lastChosenOptionLabel, setLastChosenOptionLabel] = useState<string | null>(null);
  const [rollingFaceIndices, setRollingFaceIndices] = useState<number[]>([0, 2, 1, 3, 0, 2, 1, 3]);

  const rollIntervalRef = useRef<number | null>(null);
  const rollTimersRef = useRef<number[]>([]);

  const rawSpeaker = node ? formatVnText(node.speaker, vnState).trim() : '';
  const speakerText = rawSpeaker === '[律]' ? '律' : rawSpeaker;
  const bodyText = node ? resolveVnNodeText(node, vnState, currentBodyId) : '';
  const totalChars = bodyText.length;
  const isTypingDone = visibleChars >= totalChars;
  const shownText = isTypingDone ? bodyText : bodyText.slice(0, visibleChars);

  const isDiceModalOpen =
    node?.kind === 'dice_check' || dicePhase === 'rolling' || dicePhase === 'done';
  const lastResult = vnState.lastDiceResult;

  // Reset typewriter and boost slot when node changes
  useEffect(() => {
    setVisibleChars(0);
    setSelectedBoostItemId(null);
  }, [vnState.currentNodeId, bodyText]);

  // Play optional node voiceCue (or harmonic fallback) and stop cleanly on node advance
  useEffect(() => {
    if (node?.voiceCue) {
      playVoiceCue(node.voiceCue.clipId, node.voiceCue.emotion);
    } else {
      stopVoiceCue();
    }
    return () => {
      stopVoiceCue();
    };
  }, [vnState.currentNodeId, node?.voiceCue?.clipId, node?.voiceCue?.emotion]);

  // Progressive punctuation-paced typewriter reveal (pauses while dice roll modal is active)
  useEffect(() => {
    if (!node || isDiceModalOpen || visibleChars >= totalChars) return undefined;
    const currentChar = bodyText[visibleChars] ?? '';
    const delay = computeCharDelayMs(currentChar);
    const tid = window.setTimeout(() => {
      setVisibleChars((c) => Math.min(totalChars, c + 1));
    }, delay);
    return () => window.clearTimeout(tid);
  }, [node, isDiceModalOpen, bodyText, visibleChars, totalChars]);

  const clearRollTimers = () => {
    if (rollIntervalRef.current !== null) {
      window.clearInterval(rollIntervalRef.current);
      rollIntervalRef.current = null;
    }
    for (const tid of rollTimersRef.current) {
      window.clearTimeout(tid);
    }
    rollTimersRef.current = [];
  };

  // Clear dice timers on unmount
  useEffect(() => {
    return () => {
      clearRollTimers();
    };
  }, []);

  // Enter 'ready' phase on dice_check node: show base dice first, then animate +modifier dice spawning
  useEffect(() => {
    if (node?.kind !== 'dice_check') return undefined;
    setDicePhase('ready');
    setLockedCount(0);
    setShowBonusPulse(false);
    const initialCount = Math.min(baseDiceCount, totalPreviewDice);
    setVisibleDiceCount(initialCount);

    if (totalPreviewDice <= initialCount) return undefined;
    const timers: number[] = [];
    const pulseTid = window.setTimeout(() => setShowBonusPulse(true), 220);
    timers.push(pulseTid);

    const extraCount = totalPreviewDice - initialCount;
    for (let i = 0; i < extraCount; i++) {
      const tid = window.setTimeout(() => {
        setVisibleDiceCount(initialCount + i + 1);
      }, 360 + i * 160);
      timers.push(tid);
    }
    return () => {
      for (const tid of timers) window.clearTimeout(tid);
    };
  }, [node?.kind, vnState.currentNodeId, baseDiceCount, totalPreviewDice]);

  // Staggered 3D Glass Die Lock-In + Orb Trajectory Injection timeline
  useEffect(() => {
    if (dicePhase !== 'rolling' || !lastResult || rollTimersRef.current.length > 0) return;
    const n = lastResult.dice.length;
    const windupMs = 850;
    const stepMs = 440;
    const orbFlightMs = 310;

    for (let i = 0; i < n; i++) {
      const landTid = window.setTimeout(() => {
        setLockedCount(i + 1);
      }, windupMs + i * stepMs);
      rollTimersRef.current.push(landTid);

      const injectTid = window.setTimeout(() => {
        setInjectedCount(i + 1);
      }, windupMs + i * stepMs + orbFlightMs);
      rollTimersRef.current.push(injectTid);
    }

    const doneTid = window.setTimeout(() => {
      clearRollTimers();
      setDicePhase('done');
      if (lastResult.outcome !== 'fail') {
        playCheckSuccessSfx();
      }
    }, windupMs + Math.max(0, n - 1) * stepMs + orbFlightMs + 260);
    rollTimersRef.current.push(doneTid);
  }, [dicePhase, lastResult]);

  if (!node) {
    return (
      <div className="relative w-full h-full flex items-center justify-center p-4">
        <BrightButton variant="primary" onClick={onClose} aria-label="關閉">
          <ChevronLeftIcon size={16} />
        </BrightButton>
      </div>
    );
  }

  const isPureNarration = speakerText === '';
  const isNarration =
    isPureNarration || speakerText === '旁白' || speakerText === '系統' || speakerText === '店長手札';
  const isProtagonist =
    speakerText === '律' || speakerText === '店主' || speakerText === '你' || speakerText === '自己';
  const hasNpc = Boolean(vnState.contextNpcId);
  const isNpcSpeaking = hasNpc && !isNarration && !isProtagonist;
  const showCenterModalFocus =
    (node.kind === 'choice' && Boolean(node.choices) && isTypingDone) || isDiceModalOpen;

  const nameplateGradient = isProtagonist
    ? 'linear-gradient(135deg, #F5C37E 0%, #DF9651 100%)'
    : isNarration
      ? 'linear-gradient(135deg, #8EA5B4 0%, #6B8393 100%)'
      : 'linear-gradient(135deg, #67C5C8 0%, #4899AE 100%)';

  const handleStageTap = () => {
    if (dicePhase === 'done') {
      setDicePhase('idle');
      setLockedCount(0);
      setInjectedCount(0);
      return;
    }
    if (isDiceModalOpen) return;
    if (!isTypingDone) {
      setVisibleChars(totalChars);
      return;
    }
    if (node.kind === 'line') {
      onAdvanceLine();
    } else if (node.kind === 'end') {
      onClose();
    }
  };

  const handleAnimatedRoll = () => {
    if (dicePhase !== 'ready') return;
    clearRollTimers();
    setLockedCount(0);
    setInjectedCount(0);
    setVisibleDiceCount(totalPreviewDice);
    setDicePhase('rolling');
    onRollCheck(selectedBoostItemId ?? undefined);

    rollIntervalRef.current = window.setInterval(() => {
      setRollingFaceIndices(
        Array.from({ length: 8 }, () => Math.floor(Math.random() * 4))
      );
    }, 52);
  };

  const handleConfirmDiceResult = () => {
    if (dicePhase !== 'done') return;
    clearRollTimers();
    setDicePhase('idle');
    setLockedCount(0);
    setInjectedCount(0);
  };

  const diceCardAnimClass =
    dicePhase === 'done' && lastResult?.outcome === 'fail' ? 'nagi-vn-shake' : '';

  return (
    <div
      onClick={handleStageTap}
      className={`relative w-full h-full overflow-hidden select-none ${
        !isTypingDone || node.kind === 'line' || node.kind === 'end' ? 'cursor-pointer' : ''
      }`}
    >
      {/* Eye-level Cycles Venue Backdrop (transform separated from filter:blur for GPU perf) */}
      <div
        className="w-full h-full transition-transform duration-500"
        style={{
          transform: showCenterModalFocus ? 'scale(1.03)' : 'scale(1)',
        }}
      >
        <img
          src={bgUrl}
          alt="VN Scene"
          className="w-full h-full object-cover transition-[filter] duration-500"
          style={{
            filter: showCenterModalFocus
              ? 'blur(calc(var(--nagi-vn-blur) * 0.65 + 2px)) brightness(0.9)'
              : 'blur(calc(var(--nagi-vn-blur) * 0.4)) brightness(1.01)',
          }}
        />
      </div>

      {/* Subtle Bottom Vignette for Dialogue HUD Readability */}
      <div
        aria-hidden="true"
        className="absolute inset-x-0 bottom-0 h-56 pointer-events-none"
        style={{
          background: 'linear-gradient(to top, rgba(43, 58, 66, 0.20) 0%, rgba(43, 58, 66, 0) 100%)',
        }}
      />

      {/* Real Character Tachi Stage (`#8` + `Q2`): Dual Stage when NPC Present, Solo Center when Boss Monologue */}
      {hasNpc ? (
        <div className="absolute inset-x-0 bottom-[104px] h-[420px] pointer-events-none overflow-hidden">
          {/* Left Stage: Protagonist */}
          <img
            src={protagonist.tachiUrl}
            alt="店主"
            draggable={false}
            className={`absolute -left-5 bottom-0 h-[405px] w-auto object-contain transition-all duration-300 ease-out drop-shadow-xl ${
              isProtagonist
                ? 'z-[14] brightness-100 scale-100 translate-y-0'
                : 'z-[11] brightness-[0.84] saturate-[0.9] scale-[0.94] translate-y-2'
            }`}
          />
          {/* Right Stage: NPC Guest */}
          <img
            src={slot.tachiUrl}
            alt={vnState.contextNpcDisplayName}
            draggable={false}
            className={`absolute -right-5 bottom-0 h-[405px] w-auto object-contain transition-all duration-300 ease-out drop-shadow-xl ${
              isNpcSpeaking
                ? 'nagi-vn-speak-bob z-[14] brightness-100 scale-100 translate-y-0'
                : 'z-[11] brightness-[0.84] saturate-[0.9] scale-[0.94] translate-y-2'
            }`}
          />
        </div>
      ) : (
        <div
          key={`boss_solo_${vnState.scriptId}`}
          className="nagi-vn-portrait-in absolute inset-x-0 bottom-[104px] flex justify-center pointer-events-none"
        >
          <img
            src={protagonist.tachiUrl}
            alt="店主"
            draggable={false}
            className={`h-[430px] w-auto object-contain drop-shadow-xl transition-all duration-300 ease-out ${
              isProtagonist ? 'brightness-100 scale-100' : 'brightness-[0.92] scale-[0.97]'
            }`}
          />
        </div>
      )}

      {/* Stage Focus Dimming Veil Behind Centered Options / D8 Check (`#5`) */}
      <div
        aria-hidden="true"
        className={`absolute inset-0 z-20 pointer-events-none transition-opacity duration-250 ${
          showCenterModalFocus ? 'opacity-100' : 'opacity-0'
        }`}
        style={{
          background: 'linear-gradient(180deg, rgba(20, 32, 42, 0.24) 0%, rgba(20, 32, 42, 0.38) 100%)',
          backdropFilter: showCenterModalFocus ? 'blur(2.5px)' : 'none',
          WebkitBackdropFilter: showCenterModalFocus ? 'blur(2.5px)' : 'none',
        }}
      />

      {/* Center-Screen Popping Choices (`#5` + `原 #31` Irreversible Check Emphasis, bounded safely above dialogue HUD) */}
      {node.kind === 'choice' && node.choices && isTypingDone && (
        <div
          className="absolute inset-x-5 top-3 bottom-[140px] z-30 flex flex-col justify-center pointer-events-none"
        >
          <div
            className="pointer-events-auto max-h-full overflow-y-auto nagi-scroll space-y-2.5 py-1"
            onClick={(e) => e.stopPropagation()}
          >
          {node.choices.map((ch, idx) => {
            const cleanLabel = sanitizeChoiceLabel(ch.label);
            const leadsToCheck = activeScript?.nodes[ch.nextNodeId]?.kind === 'dice_check';
            return (
              <button
                key={`${idx}_${ch.label}`}
                type="button"
                data-ui-context="vn-choice"
                onClick={() => {
                  setLastChosenOptionLabel(cleanLabel);
                  onChooseOption(idx);
                }}
                style={{
                  animationDelay: `${idx * 55}ms`,
                  background: leadsToCheck
                    ? 'linear-gradient(135deg, #FFF7E4 0%, #E6F6F9 100%)'
                    : idx === 0
                      ? 'linear-gradient(135deg, #6BC6D6 0%, #489AB0 100%)'
                      : 'rgba(255, 253, 249, 0.94)',
                  borderColor: leadsToCheck ? '#DF9651' : 'rgba(255, 255, 255, 0.96)',
                  color: leadsToCheck
                    ? '#1E2E38'
                    : idx === 0
                      ? '#FFFFFF'
                      : 'var(--nagi-ink)',
                  boxShadow: leadsToCheck
                    ? '0 14px 30px rgba(223, 150, 81, 0.28), 0 0 0 1.5px rgba(72, 153, 174, 0.35)'
                    : idx === 0
                      ? '0 14px 28px rgba(72, 154, 176, 0.34), inset 0 1px 0 rgba(255,255,255,0.45)'
                      : '0 12px 26px rgba(20, 32, 42, 0.18)',
                  backdropFilter: 'blur(16px)',
                  WebkitBackdropFilter: 'blur(16px)',
                }}
                className={`nagi-pop-in w-full border-2 font-extrabold flex items-center justify-between gap-2.5 cursor-pointer transition-transform hover:scale-[1.015] active:scale-[0.98] ${
                  leadsToCheck
                    ? 'px-4 py-3.5 rounded-[20px] text-[14px]'
                    : 'px-3.5 py-2.5 rounded-[18px] text-[13px]'
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  {leadsToCheck && (
                    <span className="shrink-0 inline-flex">
                      <DiceD8Icon size={18} />
                    </span>
                  )}
                  <span className="truncate">{cleanLabel}</span>
                </span>
                <span className="text-[13px] opacity-80 shrink-0" aria-hidden="true">
                  ›
                </span>
              </button>
            );
          })}
          </div>
        </div>
      )}

      {/* Centered Tactile D4 Tetrahedron Check Card: Ready (Base + Modifier Pulse) -> Rolling -> Stacking Range Bar -> Done */}
      {isDiceModalOpen && (
        <div className="absolute inset-x-4 top-3 bottom-[140px] z-30 flex flex-col justify-center pointer-events-none">
          <div
            className="pointer-events-auto max-h-full overflow-y-auto nagi-scroll rounded-[22px]"
            onClick={(e) => {
              e.stopPropagation();
              if (dicePhase === 'done') handleConfirmDiceResult();
            }}
          >
          <GlassPanel
            strong
            className={`nagi-pop-in p-4 space-y-3 shadow-2xl border-2 border-white ${diceCardAnimClass}`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={
                    dicePhase === 'rolling'
                      ? 'nagi-vn-dice-tumble inline-flex shrink-0'
                      : 'inline-flex shrink-0'
                  }
                >
                  <DiceD8Icon size={22} />
                </span>
                <span
                  className="text-[14px] font-extrabold truncate"
                  style={{ color: 'var(--nagi-ink)' }}
                >
                  {lastChosenOptionLabel ??
                    node.checkLabel?.replace(/^D[48]\s*/i, '').replace(/檢定$/i, '') ??
                    statLabel}
                </span>
              </div>

              {dicePhase === 'ready' && d4Preview.shiftLeftBoxes > 0 && (
                <span
                  className={`px-2 py-0.5 rounded-full text-[11px] font-black border border-white tabular-nums shrink-0 ${
                    showBonusPulse ? 'nagi-d8-bonus-pulse' : ''
                  }`}
                  style={{
                    backgroundColor: 'rgba(103, 197, 200, 0.25)',
                    color: '#2F7487',
                  }}
                >
                  -{d4Preview.shiftLeftBoxes}
                </span>
              )}
            </div>

            {/* Pre-Roll Selectable Inventory Booster Item Slots */}
            {dicePhase === 'ready' && boostItems.length > 0 && (
              <div className="flex items-center gap-1.5 overflow-x-auto nagi-scroll pb-0.5">
                {boostItems.map((it) => {
                  const armed = selectedBoostItemId === it.id;
                  const kind = resolveItemBoostDieKind(it);
                  const reliefBadge = kind === 'bonus_sure' ? '-2' : '-1';
                  return (
                    <button
                      key={it.id}
                      type="button"
                      data-ui-context="vn-choice"
                      onClick={() =>
                        setSelectedBoostItemId((cur) => (cur === it.id ? null : it.id))
                      }
                      className="h-8 pl-1.5 pr-2.5 rounded-full border flex items-center gap-1.5 shrink-0 cursor-pointer transition"
                      style={{
                        backgroundColor: armed ? 'rgba(255, 245, 224, 0.96)' : 'rgba(255, 255, 255, 0.84)',
                        borderColor: armed ? '#DF9651' : 'rgba(69, 104, 114, 0.16)',
                        color: armed ? '#8E5216' : 'var(--nagi-ink-secondary)',
                      }}
                    >
                      <img
                        src={getItemPlaceholderUrl(it.id)}
                        alt=""
                        draggable={false}
                        className="w-5 h-5 object-contain shrink-0"
                      />
                      <span className="text-[11px] font-bold whitespace-nowrap">
                        {getConciseItemTitle(it.id, it.label)}
                      </span>
                      <span
                        className="px-1.5 py-0.5 rounded-full text-[9.5px] font-black tabular-nums"
                        style={{
                          backgroundColor: armed ? '#DF9651' : 'rgba(72, 153, 174, 0.14)',
                          color: armed ? '#FFFFFF' : '#2F7487',
                        }}
                      >
                        {reliefBadge}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Real 3D WebGL2 Glass Dice Pool + Projected Stickers/Number Popups + Orb Injection + Range Bar */}
            <WebglGlassDiceCanvas
              slots={(() => {
                if (dicePhase === 'ready') {
                  return d4Preview.specs.map(
                    (s): D4PoolSlot => ({
                      kind: s.kind,
                      faces: s.faces,
                      displayValue: s.faces[3],
                    })
                  );
                }
                const pool = lastResult?.d4Pool ?? [];
                return pool.map(
                  (d, i): D4PoolSlot => ({
                    kind: d.kind,
                    faces: d.faces,
                    displayValue:
                      dicePhase === 'done' || i < lockedCount
                        ? d.rolled
                        : (d.faces[rollingFaceIndices[i] ?? 0] ?? d.faces[0]),
                  })
                );
              })()}
              baseCount={baseDiceCount}
              visibleCount={
                dicePhase === 'ready'
                  ? visibleDiceCount
                  : (lastResult?.d4Pool.length ?? totalPreviewDice)
              }
              lockedCount={
                dicePhase === 'done'
                  ? (lastResult?.d4Pool.length ?? totalPreviewDice)
                  : lockedCount
              }
              injectedCount={
                dicePhase === 'done'
                  ? (lastResult?.d4Pool.length ?? totalPreviewDice)
                  : injectedCount
              }
              phase={dicePhase === 'idle' ? 'ready' : dicePhase}
              thresholds={lastResult?.thresholds ?? d4Preview.thresholds}
              maxScore={lastResult?.maxScore ?? d4Preview.maxScore}
              onDiceClick={
                dicePhase === 'ready'
                  ? handleAnimatedRoll
                  : dicePhase === 'done'
                    ? handleConfirmDiceResult
                    : undefined
              }
            />
          </GlassPanel>
          </div>
        </div>
      )}

      {/* Compact Non-Blocking Outcome Chip After Check Resolves (Keeps Stage & Fixed HUD Clear) */}
      {!isDiceModalOpen && lastResult && (
        <div className="absolute bottom-[128px] right-3 z-20 pointer-events-none">
          <div
            className={`nagi-pop-in px-2.5 py-1 rounded-full border border-white/95 shadow-md flex items-center gap-1.5 text-[11px] font-extrabold ${diceCardAnimClass}`}
            style={{
              backgroundColor: 'rgba(255, 253, 249, 0.92)',
              backdropFilter: 'blur(12px)',
              color: lastResult.outcome === 'fail' ? 'var(--nagi-alert)' : 'var(--nagi-positive)',
            }}
          >
            <span>
              {lastResult.outcome === 'crit'
                ? '大成功'
                : lastResult.outcome === 'success'
                  ? '檢定成功'
                  : '檢定未過'}
            </span>
            <span className="tabular-nums opacity-80">
              ({lastResult.hits} 顆≥{lastResult.thresholdFace})
            </span>
          </div>
        </div>
      )}

      {/* Strictly Fixed Bottom Dialogue HUD (`#4` h-[116px] + `#7` Game Nameplate + `#6` Animated ▼) */}
      <div className="absolute bottom-3 left-3 right-3 z-30 h-[116px]">
        {/* Game-Style Overlapping Left-Edge Nameplate with Diamond Emblem (hidden on pure narration) */}
        {!isPureNarration && (
          <div
            className="absolute -top-3.5 left-4 z-10 h-7 px-3.5 rounded-tl-[12px] rounded-br-[12px] rounded-tr-[6px] rounded-bl-[6px] border-2 border-white shadow-md flex items-center gap-1.5 pointer-events-none"
            style={{
              background: nameplateGradient,
              color: '#FFFFFF',
            }}
          >
            <svg width="10" height="10" viewBox="0 0 12 12" fill="none" aria-hidden="true">
              <path d="M6 0.8 7.6 4.4 11.2 6 7.6 7.6 6 11.2 4.4 7.6 0.8 6 4.4 4.4 6 0.8Z" fill="#FFFFFF" />
            </svg>
            <span className="text-[12px] font-extrabold tracking-wide leading-none drop-shadow-xs">
              {speakerText}
            </span>
          </div>
        )}

        {/* Fixed-Height Milky Bright-Glass Box */}
        <div
          className="relative w-full h-full rounded-[22px] border border-white/95 pt-5 pb-3 px-4 overflow-hidden shadow-2xl"
          style={{
            backgroundColor: 'rgba(255, 253, 249, 0.94)',
            backdropFilter: 'blur(18px)',
            WebkitBackdropFilter: 'blur(18px)',
            boxShadow: '0 16px 36px rgba(24, 34, 50, 0.22), inset 0 1px 0 rgba(255,255,255,0.95)',
          }}
        >
          <p
            className="text-[13.5px] leading-[1.62] font-medium line-clamp-3 overflow-hidden m-0 pr-5"
            style={{ color: 'var(--nagi-ink)' }}
          >
            {shownText}
            {!isTypingDone && (
              <span
                aria-hidden="true"
                className="nagi-vn-cursor inline-block w-[2px] h-[15px] ml-0.5 align-middle rounded-full"
                style={{ backgroundColor: 'var(--nagi-accent)' }}
              />
            )}
          </p>

          {/* Animated Downward Continue Triangle `▼` (`#6` Replaces Continue/Done Text Buttons) */}
          {isTypingDone && (node.kind === 'line' || node.kind === 'end') && (
            <span
              aria-hidden="true"
              className="nagi-vn-continue-bob absolute bottom-3 right-3.5 pointer-events-none inline-flex"
              style={{
                color: isProtagonist ? '#DF9651' : 'var(--nagi-accent)',
                filter: 'drop-shadow(0 2px 4px rgba(72, 154, 176, 0.28))',
              }}
            >
              <svg width="13" height="12" viewBox="0 0 14 12" fill="none">
                <path d="M2.2 2.2h9.6L7 10.2 2.2 2.2Z" fill="currentColor" stroke="#FFFFFF" strokeWidth="1.2" strokeLinejoin="round" />
              </svg>
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

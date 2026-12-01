import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import appearanceJson from '../registry/appearance.json' with { type: 'json' };
import charactersJson from '../registry/characters.json' with { type: 'json' };
import gameplayJson from '../registry/gameplay-config.json' with { type: 'json' };
import tagsJson from '../registry/tags.json' with { type: 'json' };
import venuesJson from '../registry/venues.json' with { type: 'json' };
import vnScriptsJson from '../registry/vn-scripts.json' with { type: 'json' };
import type { CharacterMemoryState } from './core/characterMemory.ts';
import { decomposeWorldMinutes, isAlphaActiveVenue } from './core/clock.ts';
import { computeScaledActionAnimSpec, createInitialGameState, dispatchGameAction } from './core/engine.ts';
import { saveToSlot } from './core/saveManager.ts';
import type { GameAction, GameState, RegistryBundle, WeatherKind } from './core/types.ts';
import {
  advanceVnLine,
  chooseVnOption,
  rollVnDiceCheck,
  startVnScript,
  type ActiveVnRuntimeState,
  type VnScriptsRegistry,
} from './core/vnEngine.ts';
import {
  buildVisualCssVars,
  DEFAULT_UI_VARIANTS,
  DEFAULT_VISUAL_PARAMS,
  type UiVariantParams,
  type VisualShaderParams,
} from './design-system/visual-tokens.ts';
import { getRoomPlaceholderUrl } from './ui/assets/assetResolver.ts';
import { AchievementBannerToast } from './ui/hud/AchievementBannerToast.tsx';
import { EatingActionOverlay, type EatingVisualEvent } from './ui/hud/EatingActionOverlay.tsx';
import { MonthEndSettlementModal } from './ui/hud/MonthEndSettlementModal.tsx';
import { MoodBuffBar } from './ui/hud/MoodBuffBar.tsx';
import { NeedsDeltaToastLayer } from './ui/hud/NeedsDeltaToastLayer.tsx';
import { SpotlightOnboardingOverlay } from './ui/hud/SpotlightOnboardingOverlay.tsx';
import {
  deriveAmbientTimeHint,
  MiniPhonePeekBubble,
  translateEngineReasonToHint,
  type TimeHintSpec,
} from './ui/hud/TimeHintBanner.tsx';
import { TopBrightHud } from './ui/hud/TopBrightHud.tsx';
import { TokyoCityMapCanvas } from './ui/map/TokyoCityMapCanvas.tsx';
import { BrightPhoneOs, MiniPhoneDockButton, type PhoneAppTab } from './ui/phone/BrightPhoneOs.tsx';
import { GlassPanel, SlidingSegmentedTabs } from './ui/primitives/GlassPrimitives.tsx';
import { TapRippleLayer } from './ui/primitives/TapRippleLayer.tsx';
import { CheckIcon } from './ui/primitives/VectorIcons.tsx';
import { SimsBuildDebugView } from './ui/build/SimsBuildDebugView.tsx';
import { SimsBodyCreatorView } from './ui/sims/SimsBodyCreatorView.tsx';
import { RosterAndAssetsView } from './ui/roster/RosterAndAssetsView.tsx';
import type { ChibiEmotionBurst } from './ui/scene/ChibiEmotionBubble.tsx';
import { ChibiPoseStudioView } from './ui/scene/chibi/ChibiPoseStudioView.tsx';
import { RoomSceneStage } from './ui/scene/RoomSceneStage.tsx';
import { InteractiveSessionStage } from './ui/session/InteractiveSessionStage.tsx';
import { VenueActionAndShopHud } from './ui/stage/VenueActionAndShopHud.tsx';
import { VnDialogueStage } from './ui/vn/VnDialogueStage.tsx';
import { AtlasSpeedLabView } from './ui/workbench/AtlasSpeedLabView.tsx';
import { CheatSidebar, type WorkbenchFocusMode } from './ui/workbench/CheatSidebar.tsx';
import { StyleShowcaseStage, type ShowcaseElementTab } from './ui/workbench/StyleShowcaseStage.tsx';
import { VisualShaderSidebar } from './ui/workbench/VisualShaderSidebar.tsx';

const VN_SCRIPTS = vnScriptsJson as unknown as VnScriptsRegistry;

const REGISTRIES = {
  appearance: appearanceJson,
  tags: tagsJson,
  characters: charactersJson,
  venues: venuesJson,
  gameplay: gameplayJson,
} as unknown as RegistryBundle;

function getInitialViewParam(): 'workbench' | 'roster' | 'atlas' | 'build' | 'sims' | 'pose' {
  const params = new URLSearchParams(window.location.search);
  const view = params.get('view');
  if (view === 'pose' || params.get('pose') === '1') return 'pose';
  if (view === 'roster') return 'roster';
  if (view === 'atlas') return 'atlas';
  if (view === 'build') return 'build';
  if (view === 'sims' || window.location.pathname === '/sims') return 'sims';
  return 'workbench';
}

function getInitialSceneModeParam(): boolean {
  const params = new URLSearchParams(window.location.search);
  const tab = params.get('tab');
  return params.get('mode') === 'scene' || tab === 'rooms' || tab === 'room';
}

function getInitialOnboardingParam(): boolean {
  if (typeof window === 'undefined') return false;
  return new URLSearchParams(window.location.search).get('onboarding') === '1';
}

function createFreshOnboardingState(): GameState {
  return createInitialGameState(REGISTRIES, 20261129);
}

function createBootstrappedDebugState(): GameState {
  let st = createInitialGameState(REGISTRIES, 20261129);
  const step1 = dispatchGameAction(st, { type: 'SETTLE_LOFT_AND_INSPECT_HQ' }, REGISTRIES);
  if (step1.ok) st = step1.state;
  const step2 = dispatchGameAction(
    st,
    { type: 'PURCHASE_ROOM_UPGRADE', upgradeId: 'room_basic_massage' },
    REGISTRIES
  );
  if (step2.ok) st = step2.state;

  // Seed non-spoiler debug inventory & realistic cash for testing Phone UI cleanly
  st = structuredClone(st);
  st.economy.cash = Math.max(st.economy.cash, 85000);
  st.inventory = {
    ...st.inventory,
    food_herbal_tea: 2,
    food_bento_box: 1,
    food_menthol_towel: 2,
    gift_cedar_perfume: 1,
    gift_vintage_vinyl: 1,
    prep_bergamot_oil: 2,
    impl_velvet_cuff: 1,
    key_spa_deed: 1,
  };

  const firstNpcId = Object.keys(st.npcs)[0];
  if (firstNpcId) {
    if (st.phoneInbox.length === 0) {
      st.phoneInbox.push({
        messageId: 'debug_msg_01',
        kind: 'booking_request',
        npcId: firstNpcId,
        npcType: 'romanceable',
        unread: true,
        receivedAtMin: st.worldMinutes - 30,
        expiresAtMin: st.worldMinutes + 210,
        proposedStartMin: st.worldMinutes + 180,
        durationMin: 90,
        familyId: 'massage_therapy',
        status: 'pending',
      });
      st.unreadPhoneCount = 1;
    }
    if (st.appointments.length === 0) {
      st.appointments.push({
        appointmentId: 'debug_appt_01',
        venueId: 'spa_hq',
        npcId: firstNpcId,
        npcType: 'romanceable',
        startWorldMin: st.worldMinutes + 1440 + 360,
        endWorldMin: st.worldMinutes + 1440 + 450,
        familyId: 'massage_therapy',
        sourceChannel: 'inbound_phone',
        status: 'scheduled',
      });
    }
  }
  return st;
}

export default function App(): ReactElement {
  const initialSceneMode = getInitialSceneModeParam();
  const initialOnboarding = getInitialOnboardingParam();
  const [viewMode, setViewMode] = useState<'workbench' | 'roster' | 'atlas' | 'build' | 'sims' | 'pose'>(getInitialViewParam);
  const [workbenchMode, setWorkbenchMode] = useState<WorkbenchFocusMode>(
    initialSceneMode ? 'stage' : 'playable'
  );
  const [phoneApp, setPhoneApp] = useState<PhoneAppTab>('home');
  const [typingReplayNonce, setTypingReplayNonce] = useState<number>(0);
  const [onboardingActive, setOnboardingActive] = useState<boolean>(initialOnboarding);
  const [settlementOpen, setSettlementOpen] = useState<boolean>(false);
  const playableMainRef = useRef<HTMLElement | null>(null);

  // Playable Loop Overlays (Phone Drawer, L0-L2 Map Modal, Shop Modal, VN Runner)
  const [playablePhoneOpen, setPlayablePhoneOpen] = useState<boolean>(false);
  const [playableMapOpen, setPlayableMapOpen] = useState<boolean>(false);
  const [playableShopOpen, setPlayableShopOpen] = useState<boolean>(false);
  const [homeBuildOpen, setHomeBuildOpen] = useState<boolean>(false);
  const [sceneLabNonce, setSceneLabNonce] = useState<number>(0);
  const [activeVn, setActiveVn] = useState<ActiveVnRuntimeState | null>(null);
  const [eatingEvent, setEatingEvent] = useState<EatingVisualEvent | null>(null);
  const [emotionBurst, setEmotionBurst] = useState<ChibiEmotionBurst | null>(null);
  const lastActionAnchorRef = useRef<{ xPct: number; yPct: number } | null>(null);
  const burstSeqRef = useRef<number>(0);
  const burstTimerRef = useRef<number | null>(null);

  // Hideable & Stackable Workbench Panels + Rule 13 Single Corner Menu
  const [panelDockMode, setPanelDockMode] = useState<'split' | 'stacked_right'>('split');
  const [showLeftPanel, setShowLeftPanel] = useState<boolean>(true);
  const [showRightPanel, setShowRightPanel] = useState<boolean>(true);
  const [stackedTab, setStackedTab] = useState<'left' | 'right'>('right');
  const [workbenchMenuOpen, setWorkbenchMenuOpen] = useState<boolean>(false);
  const phoneResetTimerRef = useRef<number | null>(null);

  const openPlayablePhoneHome = useCallback(() => {
    if (phoneResetTimerRef.current !== null) {
      window.clearTimeout(phoneResetTimerRef.current);
      phoneResetTimerRef.current = null;
    }
    setPlayableMapOpen(false);
    setPhoneApp('home');
    setPlayablePhoneOpen(true);
  }, []);

  const openPlayablePhoneApp = useCallback((app: PhoneAppTab) => {
    if (phoneResetTimerRef.current !== null) {
      window.clearTimeout(phoneResetTimerRef.current);
      phoneResetTimerRef.current = null;
    }
    setPlayableMapOpen(false);
    setPhoneApp(app);
    setPlayablePhoneOpen(true);
  }, []);

  const closePlayablePhone = useCallback(() => {
    setPlayablePhoneOpen(false);
    if (phoneResetTimerRef.current !== null) {
      window.clearTimeout(phoneResetTimerRef.current);
    }
    phoneResetTimerRef.current = window.setTimeout(() => {
      setPhoneApp('home');
      phoneResetTimerRef.current = null;
    }, 280);
  }, []);

  const [gameState, setGameState] = useState<GameState>(() =>
    initialOnboarding ? createFreshOnboardingState() : createBootstrappedDebugState()
  );
  const [visualParams, setVisualParams] = useState<VisualShaderParams>(DEFAULT_VISUAL_PARAMS);
  const [uiVariants, setUiVariants] = useState<UiVariantParams>(DEFAULT_UI_VARIANTS);
  const [activeShowcaseTab, setActiveShowcaseTab] = useState<ShowcaseElementTab>(
    initialSceneMode ? 'room' : 'phone'
  );
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [displayWorldMinutes, setDisplayWorldMinutes] = useState<number | undefined>(undefined);
  const [skySweepOverride, setSkySweepOverride] = useState<'sun' | 'dawn' | 'sunset' | 'moon' | null>(null);
  const timeLapseRafRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timeLapseRafRef.current !== null) {
        window.cancelAnimationFrame(timeLapseRafRef.current);
      }
    };
  }, []);
  const [activeHintOverride, setActiveHintOverride] = useState<TimeHintSpec | null>(null);
  const [dismissedHintId, setDismissedHintId] = useState<string | null>(null);
  const [mapFocusTarget, setMapFocusTarget] = useState<{ venueId: string | null; nonce: number }>({
    venueId: null,
    nonce: 0,
  });

  const cssVars = useMemo(() => buildVisualCssVars(visualParams), [visualParams]);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((cur) => (cur === msg ? null : cur));
    }, 2200);
  }, []);

  const pushHint = useCallback((hint: TimeHintSpec) => {
    setDismissedHintId(null);
    setActiveHintOverride(hint);
  }, []);

  const triggerEmotionBurst = useCallback((target: 'boss' | 'guest', kind: ChibiEmotionBurst['kind']) => {
    burstSeqRef.current += 1;
    const id = burstSeqRef.current;
    setEmotionBurst({ id, target, kind });
    if (burstTimerRef.current !== null) {
      window.clearTimeout(burstTimerRef.current);
    }
    burstTimerRef.current = window.setTimeout(() => {
      setEmotionBurst((cur) => (cur?.id === id ? null : cur));
    }, 2100);
  }, []);

  const ambientHint = useMemo(() => deriveAmbientTimeHint(gameState, REGISTRIES), [gameState]);
  const visibleTimeHint =
    activeHintOverride ??
    (ambientHint && ambientHint.id !== dismissedHintId ? ambientHint : null);

  const gameStateRef = useRef<GameState>(gameState);
  gameStateRef.current = gameState;

  const handleDispatch = useCallback(
    (action: GameAction, baseState?: GameState) => {
      const prev = baseState ?? gameStateRef.current;
      const res = dispatchGameAction(prev, action, REGISTRIES);
      gameStateRef.current = res.state;
      setGameState(res.state);

      if (!res.ok && res.reason) {
        setDismissedHintId(null);
        setActiveHintOverride(translateEngineReasonToHint(res.reason, res.state));
      } else {
        setActiveHintOverride(null);
        const anchorPct = lastActionAnchorRef.current ?? undefined;
        lastActionAnchorRef.current = null;
        const satGain = Math.round(res.state.needs.satiety - prev.needs.satiety);
        const engGain = Math.round(res.state.needs.energy - prev.needs.energy);
        const tenDiff = Math.round(res.state.needs.tension - prev.needs.tension);

        if (action.type === 'EAT_MEAL') {
          const isDrink = action.mealType === 'cafeMeal' || action.mealType === 'loungeMeal';
          const title =
            action.mealType === 'cafeMeal'
              ? '手沖咖啡'
              : action.mealType === 'loungeMeal'
                ? '夜宵特調'
                : action.mealType === 'sentoBathAndMeal'
                  ? '湯屋套餐'
                  : '簡餐便當';
          burstSeqRef.current += 1;
          setEatingEvent({
            id: burstSeqRef.current,
            kind: isDrink ? 'drink' : 'meal',
            itemId: isDrink ? 'food_herbal_tea' : 'food_bento_box',
            title,
            badgeText: title,
            satietyGain: satGain > 0 ? satGain : undefined,
            energyGain: engGain > 0 ? engGain : undefined,
            anchorPct,
          });
          triggerEmotionBurst('boss', 'sparkles');
        } else if (action.type === 'USE_CONSUMABLE_ITEM') {
          const itemDef = REGISTRIES.gameplay.items.catalog.find((it) => it.id === action.itemId);
          if (itemDef?.category === 'food') {
            const isDrink = itemDef.id === 'food_herbal_tea';
            burstSeqRef.current += 1;
            setEatingEvent({
              id: burstSeqRef.current,
              kind: isDrink ? 'drink' : 'meal',
              itemId: itemDef.id,
              title: itemDef.label,
              badgeText: itemDef.label,
              satietyGain: satGain > 0 ? satGain : undefined,
              energyGain: engGain > 0 ? engGain : undefined,
              anchorPct,
            });
          }
          triggerEmotionBurst('boss', 'sparkles');
        } else if (action.type === 'SHOWER_AT_LOFT' || action.type === 'SOAK_AT_SENTO') {
          burstSeqRef.current += 1;
          setEatingEvent({
            id: burstSeqRef.current,
            kind: 'bath',
            title: action.type === 'SOAK_AT_SENTO' ? '檜木泡湯' : '清爽沖澡',
            badgeText: action.type === 'SOAK_AT_SENTO' ? '檜木泡湯' : '清爽沖澡',
            anchorPct,
          });
          triggerEmotionBurst('boss', 'bubbles');
        } else if (action.type === 'SLEEP_AT_VENUE' || action.type === 'SHORT_NAP') {
          burstSeqRef.current += 1;
          setEatingEvent({
            id: burstSeqRef.current,
            kind: 'sleep',
            title: action.type === 'SHORT_NAP' ? '小憩片刻' : '安心就寢',
            badgeText: action.type === 'SHORT_NAP' ? '小憩片刻' : '安心就寢',
            energyGain: engGain > 0 ? engGain : undefined,
            anchorPct,
          });
          triggerEmotionBurst('boss', 'zzz');
        } else if (action.type === 'PRACTICE_TECHNIQUE') {
          burstSeqRef.current += 1;
          setEatingEvent({
            id: burstSeqRef.current,
            kind: 'practice',
            title: '練習手法',
            badgeText: '精進手法',
            anchorPct,
          });
          triggerEmotionBurst('boss', 'sparkles');
        } else if (action.type === 'PERFORM_VENUE_FREE_ACTION') {
          const curV = REGISTRIES.venues.venues.find((v) => v.id === res.state.location.venueId);
          const vId = curV?.id ?? '';
          const freeKind =
            vId === 'ginza_boss_loft' || vId.includes('vinyl')
              ? 'vinyl'
              : vId.includes('shrine')
                ? 'shrine'
                : vId.includes('aroma') || vId.includes('gym')
                  ? 'practice'
                  : 'drink';
          const eff = curV?.freeAction?.effect ?? '';
          const freeBadge = eff.includes('xp_tech')
            ? '手法精進'
            : eff.includes('xp_talk')
              ? '談吐洗練'
              : eff.includes('xp_dom')
                ? '氣場沉穩'
                : tenDiff < 0
                  ? '舒緩放鬆'
                  : (curV?.freeAction?.label.slice(0, 4) ?? '心情舒暢');
          burstSeqRef.current += 1;
          setEatingEvent({
            id: burstSeqRef.current,
            kind: freeKind,
            title: curV?.freeAction?.label ?? '場館互動',
            badgeText: freeBadge,
            anchorPct,
          });
          triggerEmotionBurst('boss', 'sparkles');
        } else if (action.type === 'WAIT_MINUTES') {
          burstSeqRef.current += 1;
          setEatingEvent({
            id: burstSeqRef.current,
            kind: 'wait',
            title: '候客片刻',
            badgeText: `+${action.minutes}m`,
            anchorPct,
          });
        } else if (action.type === 'SETTLE_LOFT_AND_INSPECT_HQ') {
          burstSeqRef.current += 1;
          setEatingEvent({
            id: burstSeqRef.current,
            kind: 'shrine',
            itemId: 'key_spa_deed',
            title: '安頓開業',
            badgeText: '開業就緒',
            anchorPct,
          });
          triggerEmotionBurst('boss', 'sparkles');
        } else if (action.type === 'CHAT_WITH_NPC' || action.type === 'GIFT_ITEM_TO_NPC') {
          triggerEmotionBurst('guest', 'hearts');
        }

        if (action.type === 'MOVE_VENUE') {
          setHomeBuildOpen(false);
        }
        if (res.state.economy.assessmentsCompleted > prev.economy.assessmentsCompleted) {
          setSettlementOpen(true);
        }
        if (action.type === 'SLEEP_AT_VENUE' || action.type === 'SAVE_HOME_BUILD' || action.type === 'SAVE_VENUE_BUILD' || (prev.activeSession && !res.state.activeSession)) {
          saveToSlot('auto', res.state);
        }

        const deltaMinutes = res.state.worldMinutes - prev.worldMinutes;
        if (deltaMinutes >= 15) {
          const isSleep = action.type === 'SLEEP_AT_VENUE' || action.type === 'SHORT_NAP';
          const spec = computeScaledActionAnimSpec(deltaMinutes, action.type === 'SLEEP_AT_VENUE');
          if (spec.shouldAnimate) {
            if (timeLapseRafRef.current !== null) {
              window.cancelAnimationFrame(timeLapseRafRef.current);
              timeLapseRafRef.current = null;
            }
            const startMin = prev.worldMinutes;
            const endMin = res.state.worldMinutes;
            const t0 = performance.now();
            const stepAnim = (now: number) => {
              const p = Math.min(1, (now - t0) / Math.max(200, spec.durationMs));
              const eased = 1 - Math.pow(1 - p, 2);
              setDisplayWorldMinutes(Math.round(startMin + (endMin - startMin) * eased));
              if (spec.isOvernightSleep || isSleep) {
                if (p < 0.34) setSkySweepOverride('moon');
                else if (p < 0.72) setSkySweepOverride('sunset');
                else setSkySweepOverride('dawn');
              }
              if (p < 1) {
                timeLapseRafRef.current = window.requestAnimationFrame(stepAnim);
              } else {
                timeLapseRafRef.current = null;
                setDisplayWorldMinutes(undefined);
                setSkySweepOverride(null);
              }
            };
            timeLapseRafRef.current = window.requestAnimationFrame(stepAnim);
          }
        }

        if (
          workbenchMode === 'playable' &&
          prev.activeSession &&
          !res.state.activeSession &&
          !prev.activeSession.abortedByBoundary
        ) {
          setActiveVn(
            startVnScript('vn_post_session_afterglow', VN_SCRIPTS, {
              npcId: prev.activeSession.npcId,
              npcDisplayName: prev.activeSession.npcType === 'supporting' ? '健二' : '晴',
              slotKey: prev.activeSession.npcType === 'supporting' ? 'ph_slot_3' : 'ph_slot_1',
            })
          );
        }
      }
    },
    [workbenchMode, triggerEmotionBurst]
  );

  const characterMemoryByNpc = useMemo<Record<string, CharacterMemoryState>>(() => {
    const out: Record<string, CharacterMemoryState> = {};
    for (const [npcId, npc] of Object.entries(gameState.npcs)) {
      if (!npc.memory) continue;
      out[npcId] = {
        npcId,
        rawLedger: npc.memory.rawLedger.map((e, i) => ({
          id: `mem_${npcId}_${i}`,
          worldMinutes: e.worldMin,
          dateKey: decomposeWorldMinutes(e.worldMin, gameState.seed, REGISTRIES.gameplay.calendarAndTime).dateKey,
          kind: e.kind === 'free_chat' ? 'free_chat' : e.kind === 'gift' ? 'gift' : e.kind === 'session' ? 'session' : 'chat',
          venueId: e.venueId,
          summary: e.note,
        })),
        playerDigest: npc.memory.playerDigest,
        lastSynthesizedAtMin: gameState.worldMinutes,
      };
    }
    return out;
  }, [gameState.npcs, gameState.seed, gameState.worldMinutes]);

  const handleAutoLocateHint = useCallback(
    (hint: TimeHintSpec) => {
      if (!hint.targetVenueId) return;
      const alreadyAtTargetVenue = gameState.location.venueId === hint.targetVenueId;
      if (alreadyAtTargetVenue && hint.targetZoneId) {
        if (gameState.location.zoneId !== hint.targetZoneId) {
          handleDispatch({ type: 'MOVE_ZONE', targetZoneId: hint.targetZoneId });
        }
        if (workbenchMode === 'stage') {
          setActiveShowcaseTab('room');
        }
        setPlayableMapOpen(false);
        setPlayablePhoneOpen(false);
        setDismissedHintId(hint.id);
        setActiveHintOverride(null);
        showToast('鏡頭已移至目標區域');
        return;
      }

      setMapFocusTarget((prev) => ({
        venueId: hint.targetVenueId ?? null,
        nonce: prev.nonce + 1,
      }));
      if (workbenchMode === 'playable') {
        setPlayablePhoneOpen(false);
        setPlayableMapOpen(true);
      } else if (workbenchMode === 'phone_focus') {
        setPhoneApp('map');
      } else {
        setActiveShowcaseTab('map');
      }
      setDismissedHintId(hint.id);
      setActiveHintOverride(null);
    },
    [gameState.location.venueId, gameState.location.zoneId, workbenchMode, handleDispatch, showToast]
  );

  const handleUnlockAllPublicVenues = useCallback(() => {
    setGameState((prev) => {
      const next = structuredClone(prev);
      const merged = new Set(next.unlockedVenues);
      for (const v of REGISTRIES.venues.venues) {
        if (isAlphaActiveVenue(v) && v.accessTier !== 'private') merged.add(v.id);
      }
      next.unlockedVenues = [...merged];
      return next;
    });
    showToast('已解鎖全城公開商店與據點');
  }, [showToast]);

  const handlePatchCheat = useCallback(
    (patch: {
      weather?: WeatherKind;
      cashDelta?: number;
      hygiene?: number;
      energy?: number;
      tension?: number;
      jumpToClock?: { targetHour: number; addDays?: number };
      jumpToMonthEnd?: boolean;
    }) => {
      setGameState((prev) => {
        const next: GameState = structuredClone(prev);
        if (patch.weather) {
          next.clock = { ...next.clock, weather: patch.weather };
        }
        if (patch.cashDelta !== undefined) {
          next.economy.cash = Math.max(0, next.economy.cash + patch.cashDelta);
        }
        if (patch.hygiene !== undefined) next.needs.hygiene = patch.hygiene;
        if (patch.energy !== undefined) next.needs.energy = patch.energy;
        if (patch.tension !== undefined) next.needs.tension = patch.tension;

        if (patch.jumpToClock) {
          const curDayMin = next.clock.elapsedDays * 1440;
          const addDays = patch.jumpToClock.addDays ?? 0;
          next.worldMinutes = curDayMin + addDays * 1440 + patch.jumpToClock.targetHour * 60;
          next.clock = decomposeWorldMinutes(
            next.worldMinutes,
            next.seed,
            REGISTRIES.gameplay.calendarAndTime
          );
        }
        if (patch.jumpToMonthEnd) {
          next.worldMinutes = 29 * 1440 + 23 * 60 + 45;
          next.clock = decomposeWorldMinutes(
            next.worldMinutes,
            next.seed,
            REGISTRIES.gameplay.calendarAndTime
          );
        }
        return next;
      });
    },
    []
  );

  const switchToRoster = useCallback(() => {
    const url = new URL(window.location.href);
    url.searchParams.set('view', 'roster');
    window.history.replaceState({}, '', url);
    setViewMode('roster');
  }, []);

  const switchToAtlas = useCallback(() => {
    const url = new URL(window.location.href);
    url.searchParams.set('view', 'atlas');
    window.history.replaceState({}, '', url);
    setViewMode('atlas');
  }, []);

  const switchToBuild = useCallback(() => {
    const url = new URL(window.location.href);
    url.searchParams.set('view', 'build');
    window.history.replaceState({}, '', url);
    setViewMode('build');
  }, []);

  const switchToWorkbench = useCallback(() => {
    const url = new URL(window.location.href);
    url.searchParams.delete('view');
    window.history.replaceState({}, '', url);
    setViewMode('workbench');
  }, []);

  const handleCopyVisualJson = useCallback(() => {
    const payload = {
      paletteId: visualParams.paletteId,
      variants: uiVariants,
      shaderParams: visualParams,
    };
    navigator.clipboard?.writeText(JSON.stringify(payload, null, 2));
    showToast('已複製色票與版型 JSON');
  }, [visualParams, uiVariants, showToast]);

  const handleResetVisual = useCallback(() => {
    setVisualParams(DEFAULT_VISUAL_PARAMS);
    setUiVariants(DEFAULT_UI_VARIANTS);
    showToast('已還原預設色票與版型');
  }, [showToast]);

  const handleReplayTyping = useCallback(() => {
    setPhoneApp('messages');
    setTypingReplayNonce((n) => n + 1);
  }, []);

  const handleStartNewOnboarding = useCallback(() => {
    const fresh = createFreshOnboardingState();
    gameStateRef.current = fresh;
    setGameState(fresh);
    setActiveVn(null);
    setPlayableMapOpen(false);
    setPlayableShopOpen(false);
    setHomeBuildOpen(false);
    setPlayablePhoneOpen(false);
    setPhoneApp('home');
    setSettlementOpen(false);
    setWorkbenchMode('playable');
    setOnboardingActive(true);
  }, []);

  const handleCorridorQuickSwitch = useCallback(() => {
    const cur = gameStateRef.current;
    if (cur.openingPhase === 'bedroom_only') {
      const settled = dispatchGameAction(cur, { type: 'SETTLE_LOFT_AND_INSPECT_HQ' }, REGISTRIES);
      if (settled.ok) {
        handleDispatch({ type: 'SWITCH_HOME_SALON_CORRIDOR' }, settled.state);
        return;
      }
    }
    handleDispatch({ type: 'SWITCH_HOME_SALON_CORRIDOR' });
  }, [handleDispatch]);

  if (viewMode === 'roster') {
    return (
      <div style={cssVars}>
        <RosterAndAssetsView
          venuesReg={REGISTRIES.venues}
          onBackToWorkbench={switchToWorkbench}
        />
      </div>
    );
  }

  if (viewMode === 'atlas') {
    return (
      <div style={cssVars}>
        <TapRippleLayer />
        <AtlasSpeedLabView onBackToWorkbench={switchToWorkbench} />
      </div>
    );
  }

  if (viewMode === 'build') {
    return (
      <div style={cssVars}>
        <TapRippleLayer />
        <SimsBuildDebugView onBackToWorkbench={switchToWorkbench} />
      </div>
    );
  }

  if (viewMode === 'sims') {
    return (
      <div style={cssVars}>
        <TapRippleLayer />
        <SimsBodyCreatorView
          onApplyBodyProfile={({ musclePct, fatPct }) => {
            handleDispatch({ type: 'APPLY_BODY_CREATOR_PROFILE', musclePct, fatPct });
          }}
          onBackToWorkbench={() => {
            switchToWorkbench();
            showToast('已套用角色造型至實驗室體驗');
          }}
        />
      </div>
    );
  }
  if (viewMode === 'pose') {
    return (
      <>
        <TapRippleLayer />
        <ChibiPoseStudioView />
      </>
    );
  }

  const focusBackdropUrl =
    getRoomPlaceholderUrl(gameState.location.zoneId) ?? '/_temp_placeholders/rooms/spa_hq_lobby_2k.webp';

  const leftPanelEl = (embedded: boolean) => (
    <CheatSidebar
      state={gameState}
      workbenchMode={workbenchMode}
      onChangeWorkbenchMode={setWorkbenchMode}
      phoneApp={phoneApp}
      onChangePhoneApp={setPhoneApp}
      onReplayTyping={handleReplayTyping}
      onTriggerTimeHint={() =>
        pushHint({
          id: `preview-hint-${Date.now()}`,
          kind: 'venue_open',
          timeBadge: '14:00',
          title: '運河錢湯已開放',
          subtitle: '點右側進入鈕，可於地圖自動選定錢湯或切換鏡頭',
          targetVenueId: 'canal_sento',
          targetZoneId: 'canal_sento_bath',
        })
      }
      onUnlockAllPublicVenues={handleUnlockAllPublicVenues}
      onOpenSceneLab={() => setSceneLabNonce((n) => n + 1)}
      onDispatch={handleDispatch}
      onPatchCheat={handlePatchCheat}
      onResetState={() => {
        setGameState(createBootstrappedDebugState());
        setPhoneApp('home');
        setTypingReplayNonce((n) => n + 1);
        showToast('已重置測試狀態');
      }}
      onCopySnapshot={() => {
        navigator.clipboard?.writeText(JSON.stringify(gameState, null, 2));
        showToast('已複製 GameState JSON');
      }}
      onOpenRosterView={switchToRoster}
      onOpenAtlasLab={switchToAtlas}
      onOpenBuildMode={switchToBuild}
      onStartNewOnboarding={handleStartNewOnboarding}
      onOpenSettlement={() => setSettlementOpen(true)}
      onCollapse={() => setShowLeftPanel(false)}
      embedded={embedded}
    />
  );

  const rightPanelEl = (embedded: boolean) => (
    <VisualShaderSidebar
      params={visualParams}
      onChange={setVisualParams}
      variants={uiVariants}
      onChangeVariants={(next) => {
        setUiVariants(next);
        if (next.bookingCardStyle !== uiVariants.bookingCardStyle) {
          setTypingReplayNonce((n) => n + 1);
        }
      }}
      onReset={handleResetVisual}
      onCopyJson={handleCopyVisualJson}
      onCollapse={() => setShowRightPanel(false)}
      embedded={embedded}
    />
  );

  const togglePanelsLabel = !showLeftPanel && !showRightPanel ? '展開雙欄' : '純看畫面';
  const dockModeLabel = panelDockMode === 'stacked_right' ? '雙側分欄' : '單側疊加';

  return (
    <div
      className="h-dvh w-full overflow-hidden flex items-center justify-center p-0 sm:p-3 transition-colors duration-300"
      style={{
        ...cssVars,
        background: 'var(--nagi-canvas-gradient)',
      }}
    >
      <TapRippleLayer />
      {/* Compact Single Corner Workbench Icon Trigger & Popover (`Rule 13` + `Q1`, hidden on mobile portrait to never overlap Cash HUD) */}
      <div className="hidden sm:block fixed top-2.5 right-3 z-50">
        <button
          type="button"
          onClick={() => setWorkbenchMenuOpen((v) => !v)}
          aria-label="工作台選單"
          aria-expanded={workbenchMenuOpen}
          className="w-8 h-8 rounded-full flex items-center justify-center border border-white/90 shadow-sm cursor-pointer transition hover:scale-105 active:scale-95"
          style={{
            backgroundColor: workbenchMenuOpen ? 'var(--nagi-accent)' : 'var(--nagi-glass-strong-bg)',
            backdropFilter: 'blur(var(--nagi-glass-blur))',
            color: workbenchMenuOpen ? '#FFFFFF' : 'var(--nagi-ink)',
          }}
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M4 7h10M18 7h2M4 12h4M12 12h8M4 17h12M20 17h0" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" />
            <circle cx="16" cy="7" r="2" fill="currentColor" />
            <circle cx="10" cy="12" r="2" fill="currentColor" />
            <circle cx="18" cy="17" r="2" fill="currentColor" />
          </svg>
        </button>

        {workbenchMenuOpen && (
          <>
            <div
              className="fixed inset-0 z-40"
              onClick={() => setWorkbenchMenuOpen(false)}
              aria-hidden="true"
            />
            <div
              className="nagi-dropdown-pop absolute right-0 top-10 z-50 w-44 rounded-2xl p-1.5 border shadow-xl space-y-0.5"
              style={{
                backgroundColor: 'rgba(255, 255, 255, 0.96)',
                backdropFilter: 'blur(18px)',
                WebkitBackdropFilter: 'blur(18px)',
                borderColor: 'rgba(69, 104, 114, 0.16)',
                transformOrigin: 'top right',
              }}
            >
              <button
                type="button"
                onClick={() => {
                  setWorkbenchMenuOpen(false);
                  switchToAtlas();
                }}
                className="w-full px-2.5 py-1.5 rounded-xl text-left text-[12px] font-bold flex items-center justify-between cursor-pointer transition hover:bg-slate-900/5"
                style={{ color: 'var(--nagi-accent)' }}
              >
                <span>AI 測速</span>
                <span className="text-[11px] opacity-70">›</span>
              </button>

              {panelDockMode === 'split' && (
                <>
                  <button
                    type="button"
                    onClick={() => setShowLeftPanel((v) => !v)}
                    className="hidden lg:flex w-full px-2.5 py-1.5 rounded-xl text-left text-[12px] font-bold items-center justify-between cursor-pointer transition hover:bg-slate-900/5"
                    style={{
                      backgroundColor: showLeftPanel ? 'var(--nagi-accent-soft)' : 'transparent',
                      color: showLeftPanel ? 'var(--nagi-accent)' : 'var(--nagi-ink-secondary)',
                    }}
                  >
                    <span>除錯面板</span>
                    {showLeftPanel && <CheckIcon size={12} />}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowRightPanel((v) => !v)}
                    className="hidden lg:flex w-full px-2.5 py-1.5 rounded-xl text-left text-[12px] font-bold items-center justify-between cursor-pointer transition hover:bg-slate-900/5"
                    style={{
                      backgroundColor: showRightPanel ? 'var(--nagi-accent-soft)' : 'transparent',
                      color: showRightPanel ? 'var(--nagi-accent)' : 'var(--nagi-ink-secondary)',
                    }}
                  >
                    <span>視覺微調</span>
                    {showRightPanel && <CheckIcon size={12} />}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const allHidden = !showLeftPanel && !showRightPanel;
                      setShowLeftPanel(allHidden);
                      setShowRightPanel(allHidden);
                      setWorkbenchMenuOpen(false);
                    }}
                    className="hidden lg:flex w-full px-2.5 py-1.5 rounded-xl text-left text-[12px] font-bold items-center justify-between cursor-pointer transition hover:bg-slate-900/5"
                    style={{ color: 'var(--nagi-ink-secondary)' }}
                  >
                    <span>{togglePanelsLabel}</span>
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={() => {
                  setPanelDockMode((m) => (m === 'split' ? 'stacked_right' : 'split'));
                  setWorkbenchMenuOpen(false);
                }}
                className="hidden lg:flex w-full px-2.5 py-1.5 rounded-xl text-left text-[12px] font-bold items-center justify-between cursor-pointer transition hover:bg-slate-900/5"
                style={{ color: 'var(--nagi-ink-secondary)' }}
              >
                <span>{dockModeLabel}</span>
              </button>
            </div>
          </>
        )}
      </div>

      <div className="h-full max-h-[min(860px,calc(100dvh-24px))] flex items-stretch justify-center gap-4 w-full max-w-[1060px]">
        {/* Left Column (when Split mode & shown) */}
        {panelDockMode === 'split' && showLeftPanel && (
          <div className="hidden lg:flex h-full">{leftPanelEl(false)}</div>
        )}

        {/* Center Column: Playable Engine Loop (`playable`) / Phone Focus / Multi-Layer Stage */}
        {workbenchMode === 'playable' ? (
          (() => {
            const currentVenue =
              REGISTRIES.venues.venues.find((v) => v.id === gameState.location.venueId) ??
              REGISTRIES.venues.venues[0];
            const currentZone =
              currentVenue.zones.find((z) => z.id === gameState.location.zoneId) ??
              currentVenue.zones[0];
            const adjacentZones = currentVenue.zones
              .filter((z) => z.id !== currentZone.id)
              .slice(0, 3);

            const showScheduleSubrow =
              !(
                playablePhoneOpen ||
                playableMapOpen ||
                homeBuildOpen ||
                Boolean(activeVn) ||
                Boolean(gameState.activeSession)
              ) &&
              gameState.appointments.some(
                (a) => a.status === 'scheduled' && a.endWorldMin > gameState.worldMinutes
              );

            return (
              <main
                ref={playableMainRef}
                className="relative w-full sm:w-[396px] h-full sm:rounded-[34px] overflow-hidden flex flex-col shrink-0"
                style={{
                  backgroundColor: 'var(--nagi-canvas-bg)',
                  border: '1px solid rgba(255, 255, 255, 0.92)',
                  boxShadow: '0 20px 55px rgba(15, 23, 42, 0.16), 0 0 0 1px rgba(24, 34, 50, 0.08)',
                }}
              >
                {toastMsg && (
                  <div
                    className={`absolute ${
                      showScheduleSubrow ? 'top-[88px]' : 'top-14'
                    } left-1/2 -translate-x-1/2 z-50 px-3 py-1 rounded-full text-[11px] font-semibold border shadow-sm pointer-events-none whitespace-nowrap`}
                    style={{
                      backgroundColor: 'rgba(255,255,255,0.92)',
                      backdropFilter: 'blur(12px)',
                      borderColor: 'rgba(69,104,114,0.18)',
                      color: 'var(--nagi-ink)',
                    }}
                  >
                    {toastMsg}
                  </div>
                )}

                <div className="relative z-40 shrink-0">
                  <TopBrightHud
                    state={gameState}
                    needIconsSet={uiVariants.needIconsSet}
                    displayWorldMinutes={displayWorldMinutes}
                    onDispatch={handleDispatch}
                    onFastForward={(minutes) => handleDispatch({ type: 'WAIT_MINUTES', minutes })}
                    suppressFloatingSchedule={
                      playablePhoneOpen ||
                      playableMapOpen ||
                      homeBuildOpen ||
                      Boolean(activeVn) ||
                      Boolean(gameState.activeSession)
                    }
                  />
                </div>

                {/* Snappy Floating Need & Cash Delta Feedback Layer */}
                <div className="absolute inset-x-0 top-0 z-50 pointer-events-none">
                  <NeedsDeltaToastLayer
                    state={gameState}
                    hasScheduleSubrow={showScheduleSubrow}
                  />
                </div>

                {/* Main Live Stage Switcher: Active Session -> Active VN -> Live 2.5D Room + Actions */}
                <div className="relative flex-1 min-h-0 overflow-hidden">
                  {gameState.activeSession ? (
                    <InteractiveSessionStage
                      state={gameState}
                      session={gameState.activeSession}
                      registries={REGISTRIES}
                      onDispatch={handleDispatch}
                    />
                  ) : activeVn ? (
                    <VnDialogueStage
                      vnState={activeVn}
                      scriptsReg={VN_SCRIPTS}
                      registries={REGISTRIES}
                      venueId={currentVenue.id}
                      protagonistStats={gameState.protagonistStats}
                      activeMoodlets={gameState.needs.activeMoodlets}
                      inventory={gameState.inventory}
                      onAdvanceLine={() => {
                        const nextVn = advanceVnLine(activeVn, VN_SCRIPTS);
                        if (nextVn.completed) setActiveVn(null);
                        else setActiveVn(nextVn);
                      }}
                      onChooseOption={(idx) => {
                        const { nextVn, nextGameState, dispatchedAction } = chooseVnOption(
                          activeVn,
                          idx,
                          gameStateRef.current,
                          REGISTRIES,
                          VN_SCRIPTS
                        );
                        if (dispatchedAction) {
                          handleDispatch(dispatchedAction, nextGameState);
                        } else {
                          gameStateRef.current = nextGameState;
                          setGameState(nextGameState);
                        }
                        setActiveVn(nextVn.completed ? null : nextVn);
                      }}
                      onRollCheck={(boostItemId) => {
                        const { nextVn, nextGameState, dispatchedAction } = rollVnDiceCheck(
                          activeVn,
                          gameStateRef.current,
                          REGISTRIES,
                          VN_SCRIPTS,
                          Math.floor(performance.now()) & 0xff,
                          boostItemId
                        );
                        if (dispatchedAction) {
                          handleDispatch(dispatchedAction, nextGameState);
                        } else {
                          gameStateRef.current = nextGameState;
                          setGameState(nextGameState);
                        }
                        setActiveVn(nextVn.completed ? null : nextVn);
                      }}
                      onClose={() => setActiveVn(null)}
                    />
                  ) : (
                    <div className="relative w-full h-full overflow-hidden">
                      <RoomSceneStage
                        state={gameState}
                        registries={REGISTRIES}
                        currentVenue={currentVenue}
                        currentZone={currentZone}
                        adjacentZones={adjacentZones}
                        onDispatch={handleDispatch}
                        onPushToast={showToast}
                        onJumpToMap={() => setPlayableMapOpen(true)}
                        onJumpToMessages={() => openPlayablePhoneApp('messages')}
                        onJumpToVnDice={() =>
                          setActiveVn(
                            startVnScript('vn_opening_loft_awake', VN_SCRIPTS, {
                              npcId: null,
                            })
                          )
                        }
                        onOpenShop={() => setPlayableShopOpen(true)}
                        onOpenSaveModal={() => openPlayablePhoneApp('saves')}
                        openSceneLabNonce={sceneLabNonce}
                        emotionBurst={emotionBurst}
                        skyOverride={skySweepOverride}
                        isHomeBuildOpen={
                          homeBuildOpen &&
                          (currentVenue.id === 'ginza_boss_loft' ||
                            currentVenue.id === 'spa_hq' ||
                            Boolean(gameState.godModeBuild))
                        }
                        onChangeHomeBuildOpen={setHomeBuildOpen}
                        onCorridorQuickSwitch={handleCorridorQuickSwitch}
                        onRecordActionAnchor={(pt) => {
                          lastActionAnchorRef.current = pt;
                        }}
                        onStartNpcChat={(npc) =>
                          setActiveVn(
                            startVnScript(
                              currentVenue.id === 'canal_sento' ? 'vn_sento_steam_mingle' : 'vn_venue_casual_chat',
                              VN_SCRIPTS,
                              {
                                npcId: npc.npcId,
                                npcDisplayName: npc.displayName,
                                slotKey: npc.slotKey,
                              }
                            )
                          )
                        }
                        onStartOverlapEvent={(npc) =>
                          setActiveVn(
                            startVnScript('vn_lobby_overlap_crossing', VN_SCRIPTS, {
                              npcId: npc.npcId,
                              npcDisplayName: npc.displayName,
                              slotKey: npc.slotKey,
                            })
                          )
                        }
                      />

                      {/* Custom Playable Bottom-Left Dock: Ephemeral Peek Hint + Skeuomorphic Mini Phone */}
                      {!(
                        homeBuildOpen &&
                        (currentVenue.id === 'ginza_boss_loft' ||
                          currentVenue.id === 'spa_hq' ||
                          Boolean(gameState.godModeBuild))
                      ) && (
                        <div
                          className={`absolute bottom-3 left-3 z-30 flex flex-col items-start gap-2 transition-all duration-200 pointer-events-none ${
                            playablePhoneOpen ? 'opacity-0 scale-90' : 'opacity-100 scale-100'
                          }`}
                        >
                          {!playablePhoneOpen && (
                            <MiniPhonePeekBubble
                              hint={visibleTimeHint}
                              onAction={(h) => {
                                if (h.id.startsWith('inbox-')) {
                                  openPlayablePhoneApp('messages');
                                  setDismissedHintId(h.id);
                                  setActiveHintOverride(null);
                                } else {
                                  handleAutoLocateHint(h);
                                }
                              }}
                              onDismiss={(id) => {
                                setDismissedHintId(id);
                                setActiveHintOverride(null);
                              }}
                            />
                          )}
                          <div className={playablePhoneOpen ? 'pointer-events-none' : 'pointer-events-auto'}>
                            <MiniPhoneDockButton
                              unreadCount={gameState.unreadPhoneCount}
                              onOpen={openPlayablePhoneHome}
                            />
                          </div>
                        </div>
                      )}

                      {/* 2-Level P2+ Single-Emotion Sticker & 3-Orb Status Bar */}
                      {!(
                        homeBuildOpen &&
                        (currentVenue.id === 'ginza_boss_loft' ||
                          currentVenue.id === 'spa_hq' ||
                          Boolean(gameState.godModeBuild))
                      ) && (
                        <div className="absolute bottom-3 right-3 z-[35] flex flex-col items-end pointer-events-auto">
                          <MoodBuffBar
                            state={gameState}
                            iconSet={uiVariants.needIconsSet}
                            onDispatch={handleDispatch}
                          />
                        </div>
                      )}

                      <VenueActionAndShopHud
                        state={gameState}
                        registries={REGISTRIES}
                        open={playableShopOpen}
                        onClose={() => setPlayableShopOpen(false)}
                        onDispatch={handleDispatch}
                      />
                    </div>
                  )}

                  {/* Slide-Over Phone OS Modal (Always mounted while no activeSession for zero-flash spring glide) */}
                  {!gameState.activeSession && (
                    <div
                      aria-hidden={!playablePhoneOpen}
                      inert={!playablePhoneOpen}
                      className={`absolute inset-0 z-40 p-2.5 flex items-center justify-center ${
                        playablePhoneOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
                      }`}
                      style={{
                        backgroundColor: 'rgba(15, 23, 42, 0.24)',
                        backdropFilter: 'blur(8px)',
                        visibility: playablePhoneOpen ? 'visible' : 'hidden',
                        transition: playablePhoneOpen
                          ? 'opacity 280ms ease-out, visibility 0s linear 0s'
                          : 'opacity 280ms ease-out, visibility 0s linear 280ms',
                      }}
                    >
                      <div
                        className={`relative w-full h-full rounded-[28px] overflow-hidden shadow-2xl transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                          playablePhoneOpen
                            ? 'translate-y-0 scale-100 opacity-100'
                            : 'translate-y-8 scale-[0.84] opacity-0'
                        }`}
                        style={{ transformOrigin: '14% 94%' }}
                      >
                        <BrightPhoneOs
                          state={gameState}
                          registries={REGISTRIES}
                          activeApp={phoneApp}
                          onChangeApp={setPhoneApp}
                          variants={uiVariants}
                          onChangeVariants={(patch) => setUiVariants((prev) => ({ ...prev, ...patch }))}
                          typingReplayNonce={typingReplayNonce}
                          mapFocusVenueId={mapFocusTarget.venueId}
                          mapFocusNonce={mapFocusTarget.nonce}
                          onDispatch={handleDispatch}
                          onLoadState={(next) => {
                            gameStateRef.current = next;
                            setGameState(next);
                            setActiveVn(null);
                            setPlayableMapOpen(false);
                            closePlayablePhone();
                          }}
                          onPushToast={showToast}
                          onClose={closePlayablePhone}
                          onTravelComplete={closePlayablePhone}
                          onApplyBodyProfile={({ musclePct, fatPct }) => {
                            handleDispatch({ type: 'APPLY_BODY_CREATOR_PROFILE', musclePct, fatPct });
                          }}
                          onCommitFreeChatSummary={(npcId, summary, turns) => {
                            handleDispatch({ type: 'RECORD_FREE_CHAT_SUMMARY', npcId, summary, turns });
                          }}
                          characterMemoryByNpc={characterMemoryByNpc}
                          onOpenSettlement={() => setSettlementOpen(true)}
                          onStartNewOnboarding={handleStartNewOnboarding}
                        />
                        <button
                          type="button"
                          onClick={closePlayablePhone}
                          aria-label="收起手機"
                          title="收起手機"
                          className="absolute bottom-1 left-1/2 -translate-x-1/2 w-28 h-4 flex items-center justify-center cursor-pointer z-30 group"
                        >
                          <span className="w-16 h-1 rounded-full bg-slate-900/20 group-hover:bg-slate-900/40 transition-colors" />
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Full L0-L2 Tokyo City Map Modal (`Q1`: Single Right Close × Owned by Canvas) */}
                  {playableMapOpen && !gameState.activeSession && (
                    <div
                      className="absolute inset-0 z-40 p-2.5 flex flex-col"
                      style={{ backgroundColor: 'rgba(15, 23, 42, 0.28)', backdropFilter: 'blur(10px)' }}
                    >
                      <div className="relative flex-1 min-h-0">
                        <TokyoCityMapCanvas
                          state={gameState}
                          registries={REGISTRIES}
                          onDispatch={handleDispatch}
                          focusVenueId={mapFocusTarget.venueId}
                          focusNonce={mapFocusTarget.nonce}
                          onCloseModal={() => setPlayableMapOpen(false)}
                          onTravelComplete={() => {
                            setPlayableMapOpen(false);
                            closePlayablePhone();
                          }}
                        />
                      </div>
                    </div>
                  )}

                  {/* Universal Floating Die-Cut Sticker Action UX Overlay (`z-50` at clicked furniture or centered over Phone) */}
                  <EatingActionOverlay event={eatingEvent} onDone={() => setEatingEvent(null)} />
                </div>

                {/* Bright-Glass Achievement Banner Toast, 4-Step Spotlight Onboarding & Month-End Settlement Modal */}
                <AchievementBannerToast state={gameState} />
                <SpotlightOnboardingOverlay
                  active={onboardingActive && !homeBuildOpen && !playableMapOpen && !activeVn}
                  containerRef={playableMainRef}
                  state={gameState}
                  phoneOpen={playablePhoneOpen}
                  phoneApp={phoneApp}
                  onSkip={() => setOnboardingActive(false)}
                  onComplete={() => setOnboardingActive(false)}
                />
                <MonthEndSettlementModal
                  state={gameState}
                  open={settlementOpen}
                  onClose={() => setSettlementOpen(false)}
                  onPushToast={showToast}
                />
              </main>
            );
          })()
        ) : workbenchMode === 'phone_focus' ? (
          <main
            className="relative w-full sm:w-[396px] h-full sm:rounded-[34px] overflow-hidden flex flex-col shrink-0"
            style={{
              backgroundColor: 'var(--nagi-canvas-bg)',
              border: '1px solid rgba(255, 255, 255, 0.92)',
              boxShadow: '0 20px 55px rgba(15, 23, 42, 0.14), 0 0 0 1px rgba(24, 34, 50, 0.06)',
            }}
          >
            {/* Soft-focus ambient room backdrop behind Top HUD + Phone Bezel */}
            <div className="absolute inset-0 pointer-events-none overflow-hidden">
              <img
                src={focusBackdropUrl}
                alt=""
                className="w-full h-full object-cover scale-110 blur-[22px] opacity-30 transition-[filter] duration-200"
                style={{ filter: `blur(22px) var(--nagi-room-filter)` }}
              />
              <div
                className="absolute inset-0"
                style={{ background: 'linear-gradient(180deg, rgba(255,255,255,0.45) 0%, rgba(255,255,255,0.22) 100%)' }}
              />
            </div>

            {toastMsg && (
              <div
                className="absolute top-14 left-1/2 -translate-x-1/2 z-50 px-3 py-1 rounded-full text-[11px] font-semibold border shadow-sm pointer-events-none whitespace-nowrap"
                style={{
                  backgroundColor: 'rgba(255,255,255,0.92)',
                  backdropFilter: 'blur(12px)',
                  borderColor: 'rgba(69,104,114,0.18)',
                  color: 'var(--nagi-ink)',
                }}
              >
                {toastMsg}
              </div>
            )}

            {/* Top HUD Preview */}
            <div className="relative z-40 shrink-0">
              <TopBrightHud
                state={gameState}
                needIconsSet={uiVariants.needIconsSet}
                displayWorldMinutes={displayWorldMinutes}
                onDispatch={handleDispatch}
                onFastForward={(minutes) => handleDispatch({ type: 'WAIT_MINUTES', minutes })}
                suppressFloatingSchedule
              />
            </div>

            {/* Clean Isolated 392x780 Phone Bezel */}
            <div className="relative z-20 flex-1 flex items-center justify-center p-2.5 pb-4 overflow-hidden">
              <div
                className="w-full max-w-[392px] h-full max-h-[780px] rounded-[36px] p-1.5 shadow-2xl overflow-hidden flex flex-col"
                style={{
                  backgroundColor: 'rgba(255,255,255,0.68)',
                  border: '1.5px solid rgba(255,255,255,0.96)',
                  boxShadow: '0 24px 48px rgba(15, 23, 42, 0.16), 0 0 0 1px rgba(24, 34, 50, 0.08)',
                }}
              >
                <div className="w-full h-full rounded-[30px] overflow-hidden">
                  <BrightPhoneOs
                    state={gameState}
                    registries={REGISTRIES}
                    activeApp={phoneApp}
                    onChangeApp={setPhoneApp}
                    variants={uiVariants}
                    onChangeVariants={(patch) => setUiVariants((prev) => ({ ...prev, ...patch }))}
                    typingReplayNonce={typingReplayNonce}
                    mapFocusVenueId={mapFocusTarget.venueId}
                    mapFocusNonce={mapFocusTarget.nonce}
                    onDispatch={handleDispatch}
                    onLoadState={(next) => {
                      gameStateRef.current = next;
                      setGameState(next);
                    }}
                    onPushToast={showToast}
                    onApplyBodyProfile={({ musclePct, fatPct }) => {
                      handleDispatch({ type: 'APPLY_BODY_CREATOR_PROFILE', musclePct, fatPct });
                    }}
                    onCommitFreeChatSummary={(npcId, summary, turns) => {
                      handleDispatch({ type: 'RECORD_FREE_CHAT_SUMMARY', npcId, summary, turns });
                    }}
                    characterMemoryByNpc={characterMemoryByNpc}
                  />
                </div>
              </div>
            </div>
          </main>
        ) : (
          <main
            className="relative w-full sm:w-[396px] h-full sm:rounded-[34px] overflow-hidden flex flex-col shrink-0"
            style={{
              backgroundColor: 'var(--nagi-canvas-bg)',
              border: '1px solid rgba(255, 255, 255, 0.92)',
              boxShadow: '0 20px 55px rgba(15, 23, 42, 0.16), 0 0 0 1px rgba(24, 34, 50, 0.08)',
            }}
          >
            {toastMsg && (
              <div
                className="absolute top-14 left-1/2 -translate-x-1/2 z-50 px-3 py-1 rounded-full text-[11px] font-semibold border shadow-sm pointer-events-none whitespace-nowrap"
                style={{
                  backgroundColor: 'rgba(255,255,255,0.92)',
                  backdropFilter: 'blur(12px)',
                  borderColor: 'rgba(69,104,114,0.18)',
                  color: 'var(--nagi-ink)',
                }}
              >
                {toastMsg}
              </div>
            )}

            <div className="relative z-40 shrink-0">
              <TopBrightHud
                state={gameState}
                needIconsSet={uiVariants.needIconsSet}
                suppressFloatingSchedule
              />
            </div>

            <div className="flex-1 overflow-hidden">
              <StyleShowcaseStage
                state={gameState}
                registries={REGISTRIES}
                activeTab={activeShowcaseTab}
                onSelectTab={setActiveShowcaseTab}
                variants={uiVariants}
                onChangeVariants={(patch) => setUiVariants((prev) => ({ ...prev, ...patch }))}
                onDispatch={handleDispatch}
                onPushToast={showToast}
                focusVenueId={mapFocusTarget.venueId}
                focusNonce={mapFocusTarget.nonce}
                openSceneLabNonce={sceneLabNonce}
              />
            </div>
          </main>
        )}

        {/* Right Column: Split Visual Tuner OR Stacked Single-Sidebar combining Left & Right */}
        {panelDockMode === 'split' && showRightPanel && (
          <div className="hidden lg:flex h-full">{rightPanelEl(false)}</div>
        )}

        {panelDockMode === 'stacked_right' && (
          <aside className="hidden lg:flex w-72 shrink-0 flex-col h-full max-h-full overflow-hidden">
            <GlassPanel strong className="p-3.5 h-full flex flex-col gap-3 overflow-y-auto nagi-scroll">
              <SlidingSegmentedTabs
                size="sm"
                tabs={[
                  { id: 'right', label: '視覺微調' },
                  { id: 'left', label: '除錯控制' },
                ]}
                active={stackedTab}
                onChange={setStackedTab}
              />
              {stackedTab === 'right' ? rightPanelEl(true) : leftPanelEl(true)}
            </GlassPanel>
          </aside>
        )}
      </div>
    </div>
  );
}

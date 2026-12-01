import type {
  GameAction,
  GameState,
  RegistryBundle,
  ScheduledAppointment,
  VenueDef,
  VenueZoneDef,
} from '../../core/types.ts';
import type { ResolvedZoneRenderBundle } from './bakedVenueManifest.ts';

export type FurnitureIconKind =
  | 'treatment_bed'
  | 'sleep_bed'
  | 'bath'
  | 'tea_bar'
  | 'shop_shelf'
  | 'study_desk'
  | 'door_exit';

export type FurnitureRewardIcon = 'energy' | 'satiety' | 'hygiene' | 'tension' | 'xp' | 'buff' | 'info';

export interface FurnitureRewardChip {
  label: string;
  tone: 'positive' | 'warm' | 'cost' | 'neutral';
  icon?: FurnitureRewardIcon;
}

export interface FurnitureActionItem {
  id: string;
  label: string;
  variant: 'primary' | 'soft' | 'amber';
  kind: 'dispatch' | 'open_shop' | 'open_map' | 'open_save' | 'start_session';
  action?: GameAction;
  durationLabel?: string;
  costYen?: number;
  rewards?: FurnitureRewardChip[];
}

function fmtAlarmClock(minOfDay: number): string {
  const safe = ((Math.round(minOfDay) % 1440) + 1440) % 1440;
  const hh = String(Math.floor(safe / 60)).padStart(2, '0');
  const mm = String(safe % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

export interface ResolvedFurnitureHotspot {
  id: string;
  label: string;
  iconKind: FurnitureIconKind;
  uv: [number, number];
  zoneId: string;
  lockedEssential: boolean;
  pulse?: 'emerald' | 'amber' | null;
  supportsWakeAlarm?: boolean;
  supportsSessionPrep?: boolean;
  actions: FurnitureActionItem[];
}

export const ESSENTIAL_FURNITURE_ICON_KINDS: ReadonlySet<FurnitureIconKind> = new Set<FurnitureIconKind>([
  'treatment_bed',
  'bath',
  'shop_shelf',
  'study_desk',
  'door_exit',
]);

export function isEssentialFurnitureHotspot(
  kindOrHotspot: FurnitureIconKind | Pick<ResolvedFurnitureHotspot, 'iconKind'>
): boolean {
  const kind = typeof kindOrHotspot === 'string' ? kindOrHotspot : kindOrHotspot.iconKind;
  return ESSENTIAL_FURNITURE_ICON_KINDS.has(kind);
}

interface StaticZoneFurnitureSpec {
  id: string;
  zoneId: string;
  label: string;
  iconKind: FurnitureIconKind;
  uv: [number, number];
  lockedEssential?: boolean;
}

const VENUE_STATIC_FURNITURE: Readonly<Record<string, readonly StaticZoneFurnitureSpec[]>> = {
  spa_hq: [
    { id: 'hq_treat_bed', zoneId: 'spa_hq_main', label: '調理床', iconKind: 'treatment_bed', uv: [0.468, 0.332], lockedEssential: true },
    { id: 'hq_rest_bed', zoneId: 'spa_hq_main', label: '休憩臥榻', iconKind: 'sleep_bed', uv: [0.598, 0.415], lockedEssential: false },
    { id: 'hq_tea_nook', zoneId: 'spa_hq_main', label: '迎賓茶席', iconKind: 'tea_bar', uv: [0.488, 0.435], lockedEssential: false },
    { id: 'hq_vip_bath', zoneId: 'spa_hq_vip', label: '黑石湯池', iconKind: 'bath', uv: [0.705, 0.512], lockedEssential: true },
    { id: 'hq_vip_bed', zoneId: 'spa_hq_vip', label: '雙人調理榻', iconKind: 'treatment_bed', uv: [0.625, 0.495], lockedEssential: true },
    { id: 'hq_aroma_shelf', zoneId: 'spa_hq__aroma_vault', label: '香氛備品櫃', iconKind: 'shop_shelf', uv: [0.352, 0.405], lockedEssential: true },
    { id: 'hq_lobby_bar', zoneId: 'spa_hq_lobby', label: '茶吧櫃台', iconKind: 'tea_bar', uv: [0.268, 0.448], lockedEssential: false },
    { id: 'hq_front_door', zoneId: 'spa_hq_lobby', label: '玄關大門', iconKind: 'door_exit', uv: [0.215, 0.522], lockedEssential: true },
    { id: 'hq_terrace_tea', zoneId: 'spa_hq__courtyard_terrace', label: '露台茶席', iconKind: 'tea_bar', uv: [0.555, 0.635], lockedEssential: false },
  ],
  ginza_boss_loft: [
    { id: 'loft_bar', zoneId: 'ginza_boss_loft', label: '吧台廚房', iconKind: 'tea_bar', uv: [0.615, 0.432], lockedEssential: false },
    { id: 'loft_sofa', zoneId: 'ginza_boss_loft', label: '起居沙發', iconKind: 'sleep_bed', uv: [0.522, 0.438], lockedEssential: false },
    { id: 'loft_bed', zoneId: 'ginza_boss_loft__sleep_bath_pier', label: '私密寢榻', iconKind: 'sleep_bed', uv: [0.562, 0.595], lockedEssential: false },
    { id: 'loft_bath', zoneId: 'ginza_boss_loft__sleep_bath_pier', label: '居家浴池', iconKind: 'bath', uv: [0.452, 0.555], lockedEssential: true },
    { id: 'loft_desk', zoneId: 'ginza_boss_loft__vinyl_study', label: '書桌手札', iconKind: 'study_desk', uv: [0.692, 0.495], lockedEssential: true },
    { id: 'loft_door', zoneId: 'ginza_boss_loft__entry_corridor', label: '玄關大門', iconKind: 'door_exit', uv: [0.258, 0.530], lockedEssential: true },
  ],
  canal_sento: [
    { id: 'sento_main_bath', zoneId: 'canal_sento_bath', label: '檜木湯池', iconKind: 'bath', uv: [0.605, 0.495], lockedEssential: true },
    { id: 'sento_sauna', zoneId: 'canal_sento_sauna', label: '杉木乾蒸室', iconKind: 'bath', uv: [0.718, 0.535], lockedEssential: true },
    { id: 'sento_roten', zoneId: 'canal_sento__roten_deck', label: '露天風呂', iconKind: 'bath', uv: [0.522, 0.615], lockedEssential: true },
    { id: 'sento_tatami', zoneId: 'canal_sento_locker', label: '番台休憩榻', iconKind: 'tea_bar', uv: [0.445, 0.362], lockedEssential: false },
    { id: 'sento_counter', zoneId: 'canal_sento__genkan', label: '番台販賣處', iconKind: 'shop_shelf', uv: [0.326, 0.422], lockedEssential: true },
    { id: 'sento_door', zoneId: 'canal_sento__genkan', label: '暖簾大門', iconKind: 'door_exit', uv: [0.255, 0.495], lockedEssential: true },
  ],
};

function findActiveAppointment(state: GameState): ScheduledAppointment | null {
  if (state.location.venueId !== 'spa_hq') return null;
  return (
    state.appointments.find(
      (a) =>
        a.status === 'scheduled' &&
        state.worldMinutes >= a.startWorldMin - 15 &&
        state.worldMinutes < a.endWorldMin
    ) ?? null
  );
}

function findUpcomingAppointment(state: GameState): ScheduledAppointment | null {
  if (state.location.venueId !== 'spa_hq') return null;
  return (
    state.appointments.find(
      (a) =>
        a.status === 'scheduled' &&
        a.startWorldMin > state.worldMinutes &&
        a.startWorldMin - state.worldMinutes <= 60
    ) ?? null
  );
}

function deriveFreeActionRewards(effectStr: string): FurnitureRewardChip[] {
  const chips: FurnitureRewardChip[] = [];
  if (effectStr.includes('xp_tech')) chips.push({ label: '手法 ↑', tone: 'warm', icon: 'xp' });
  if (effectStr.includes('xp_talk')) chips.push({ label: '談吐 ↑', tone: 'warm', icon: 'xp' });
  if (effectStr.includes('xp_dom')) chips.push({ label: '氣場 ↑', tone: 'warm', icon: 'xp' });
  if (effectStr.includes('recover_focus')) chips.push({ label: '躁動 ↓', tone: 'positive', icon: 'tension' });
  return chips.length > 0 ? chips : [{ label: '場館互動', tone: 'neutral', icon: 'info' }];
}

function buildActionsForKind(
  spec: StaticZoneFurnitureSpec,
  state: GameState,
  currentVenue: VenueDef,
  registries: RegistryBundle,
  hasShopItems: boolean,
  activeAppt: ScheduledAppointment | null,
  soonAppt: ScheduledAppointment | null
): {
  actions: FurnitureActionItem[];
  pulse: 'emerald' | 'amber' | null;
  supportsWakeAlarm: boolean;
  supportsSessionPrep: boolean;
} {
  const actions: FurnitureActionItem[] = [];
  let pulse: 'emerald' | 'amber' | null = null;
  let supportsWakeAlarm = false;
  let supportsSessionPrep = false;
  const venueId = currentVenue.id;
  const cal = registries.gameplay.calendarAndTime;
  const dur = cal.durationsMinutes;
  const costs = cal.hospitalityCosts;

  switch (spec.iconKind) {
    case 'treatment_bed': {
      if (activeAppt) {
        pulse = 'emerald';
        supportsSessionPrep = true;
        actions.push({
          id: 'start_sess',
          label: '開始調理',
          variant: 'primary',
          kind: 'start_session',
          durationLabel: `${activeAppt.endWorldMin - activeAppt.startWorldMin}m`,
          rewards: [
            { label: '進入療程', tone: 'warm', icon: 'buff' },
            { label: '獲得報酬', tone: 'positive', icon: 'xp' },
          ],
        });
      } else if (soonAppt) {
        actions.push({
          id: 'wait_appt',
          label: '候客',
          variant: 'soft',
          kind: 'dispatch',
          action: { type: 'WAIT_MINUTES', minutes: 15 },
          durationLabel: '15m',
          rewards: [{ label: '推進時間', tone: 'neutral', icon: 'info' }],
        });
      }
      actions.push({
        id: 'practice_tech',
        label: '練習手法',
        variant: activeAppt ? 'soft' : 'primary',
        kind: 'dispatch',
        action: { type: 'PRACTICE_TECHNIQUE' },
        durationLabel: `${dur.selfPractice}m`,
        rewards: [
          { label: '手法 ↑', tone: 'warm', icon: 'xp' },
          { label: '體力 ↓', tone: 'cost', icon: 'energy' },
        ],
      });
      if (currentVenue.freeAction) {
        actions.push({
          id: 'free_act',
          label: currentVenue.freeAction.label.slice(0, 4),
          variant: 'soft',
          kind: 'dispatch',
          action: { type: 'PERFORM_VENUE_FREE_ACTION' },
          durationLabel: '15m',
          rewards: deriveFreeActionRewards(currentVenue.freeAction.effect),
        });
      }
      break;
    }

    case 'sleep_bed': {
      const wakeLabel = `至 ${fmtAlarmClock(state.needs.alarmMinuteOfDay)}`;
      if (currentVenue.sleepAllowed) {
        supportsWakeAlarm = true;
        actions.push({
          id: 'sleep_night',
          label: '就寢',
          variant: 'primary',
          kind: 'dispatch',
          action: { type: 'SLEEP_AT_VENUE', lodgingType: 'free_home' },
          durationLabel: wakeLabel,
          costYen: 0,
          rewards: [
            { label: '體力回滿', tone: 'positive', icon: 'energy' },
            { label: '自動存檔', tone: 'neutral', icon: 'info' },
          ],
        });
        actions.push({
          id: 'short_nap',
          label: '小憩',
          variant: 'soft',
          kind: 'dispatch',
          action: { type: 'SHORT_NAP' },
          durationLabel: `${dur.shortNap}m`,
          costYen: 0,
          rewards: [{ label: '體力 ↑↑', tone: 'positive', icon: 'energy' }],
        });
      } else {
        actions.push({
          id: 'capsule_sleep',
          label: '過夜休息',
          variant: 'primary',
          kind: 'dispatch',
          action: { type: 'SLEEP_AT_VENUE', lodgingType: 'capsuleSleep' },
          durationLabel: wakeLabel,
          costYen: costs.capsuleSleep,
          rewards: [
            { label: '體力回滿', tone: 'positive', icon: 'energy' },
            { label: '跨日休息', tone: 'neutral', icon: 'info' },
          ],
        });
      }
      break;
    }

    case 'bath': {
      if (venueId === 'canal_sento') {
        actions.push({
          id: 'soak_sento',
          label: '泡湯',
          variant: 'primary',
          kind: 'dispatch',
          action: { type: 'SOAK_AT_SENTO' },
          durationLabel: `${dur.sentoBathSoak}m`,
          costYen: 600,
          rewards: [
            { label: '整潔 ↑↑↑', tone: 'positive', icon: 'hygiene' },
            { label: '體力 ↑', tone: 'positive', icon: 'energy' },
            { label: '躁動 ↓↓', tone: 'positive', icon: 'tension' },
          ],
        });
      } else {
        actions.push({
          id: 'shower_loft',
          label: '沖澡',
          variant: 'primary',
          kind: 'dispatch',
          action: { type: 'SHOWER_AT_LOFT' },
          durationLabel: `${dur.loftShower}m`,
          costYen: 0,
          rewards: [
            { label: '整潔 ↑↑↑', tone: 'positive', icon: 'hygiene' },
            { label: '躁動 ↓↓', tone: 'positive', icon: 'tension' },
            { label: '清爽潔淨', tone: 'warm', icon: 'buff' },
          ],
        });
      }
      break;
    }

    case 'tea_bar': {
      const mealRewards: FurnitureRewardChip[] = [
        { label: '飽足 ↑↑', tone: 'positive', icon: 'satiety' },
        { label: '飽足滿足', tone: 'warm', icon: 'buff' },
      ];
      if (venueId === 'canal_sento') {
        actions.push({
          id: 'sento_meal',
          label: '湯屋餐食',
          variant: 'primary',
          kind: 'dispatch',
          action: { type: 'EAT_MEAL', mealType: 'sentoBathAndMeal' },
          durationLabel: `${dur.sitDownMeal}m`,
          costYen: costs.sentoBathAndMeal,
          rewards: mealRewards,
        });
      } else if (venueId === 'roastery_cafe') {
        actions.push({
          id: 'cafe_meal',
          label: '咖啡輕食',
          variant: 'primary',
          kind: 'dispatch',
          action: { type: 'EAT_MEAL', mealType: 'cafeMeal' },
          durationLabel: `${dur.sitDownMeal}m`,
          costYen: costs.cafeMeal,
          rewards: mealRewards,
        });
      } else if (venueId === 'ginza_lounge') {
        actions.push({
          id: 'lounge_meal',
          label: '調酒夜宵',
          variant: 'primary',
          kind: 'dispatch',
          action: { type: 'EAT_MEAL', mealType: 'loungeMeal' },
          durationLabel: `${dur.sitDownMeal}m`,
          costYen: costs.loungeMeal,
          rewards: mealRewards,
        });
      } else if (venueId === 'ginza_boss_loft' || venueId === 'spa_hq') {
        actions.push({
          id: 'hq_meal',
          label: '簡餐',
          variant: 'primary',
          kind: 'dispatch',
          action: { type: 'EAT_MEAL', mealType: 'hqMeal' },
          durationLabel: `${dur.sitDownMeal}m`,
          costYen: costs.hqMeal,
          rewards: mealRewards,
        });
      }
      if (currentVenue.freeAction) {
        actions.push({
          id: 'bar_free',
          label: currentVenue.freeAction.label.slice(0, 4),
          variant: 'soft',
          kind: 'dispatch',
          action: { type: 'PERFORM_VENUE_FREE_ACTION' },
          durationLabel: '15m',
          rewards: deriveFreeActionRewards(currentVenue.freeAction.effect),
        });
      }
      if (soonAppt && venueId === 'spa_hq') {
        actions.push({
          id: 'lobby_wait',
          label: '候客',
          variant: 'soft',
          kind: 'dispatch',
          action: { type: 'WAIT_MINUTES', minutes: 15 },
          durationLabel: '15m',
          rewards: [{ label: '推進時間', tone: 'neutral', icon: 'info' }],
        });
      }
      if (actions.length === 0) {
        actions.push({
          id: 'wait_15',
          label: '小坐片刻',
          variant: 'soft',
          kind: 'dispatch',
          action: { type: 'WAIT_MINUTES', minutes: 15 },
          durationLabel: '15m',
          rewards: [{ label: '推進時間', tone: 'neutral', icon: 'info' }],
        });
      }
      break;
    }

    case 'shop_shelf': {
      if (hasShopItems) {
        actions.push({
          id: 'open_shop',
          label: '店鋪採購',
          variant: 'amber',
          kind: 'open_shop',
          durationLabel: '即時',
          rewards: [{ label: '採購道具備品', tone: 'warm', icon: 'buff' }],
        });
      }
      if (venueId === 'spa_hq') {
        actions.push({
          id: 'practice_aroma',
          label: '練習手法',
          variant: 'soft',
          kind: 'dispatch',
          action: { type: 'PRACTICE_TECHNIQUE' },
          durationLabel: `${dur.selfPractice}m`,
          rewards: [
            { label: '手法 ↑', tone: 'warm', icon: 'xp' },
            { label: '體力 ↓', tone: 'cost', icon: 'energy' },
          ],
        });
      } else if (currentVenue.freeAction) {
        actions.push({
          id: 'shop_free',
          label: currentVenue.freeAction.label.slice(0, 4),
          variant: 'soft',
          kind: 'dispatch',
          action: { type: 'PERFORM_VENUE_FREE_ACTION' },
          durationLabel: '15m',
          rewards: deriveFreeActionRewards(currentVenue.freeAction.effect),
        });
      }
      break;
    }

    case 'study_desk': {
      actions.push({
        id: 'save_journal',
        label: '紀錄存檔',
        variant: 'primary',
        kind: 'open_save',
        durationLabel: '即時',
        rewards: [{ label: '開啟存讀檔', tone: 'neutral', icon: 'info' }],
      });
      if (venueId === 'ginza_boss_loft' || venueId === 'spa_hq') {
        actions.push({
          id: 'study_practice',
          label: '練習手法',
          variant: 'soft',
          kind: 'dispatch',
          action: { type: 'PRACTICE_TECHNIQUE' },
          durationLabel: `${dur.selfPractice}m`,
          rewards: [
            { label: '手法 ↑', tone: 'warm', icon: 'xp' },
            { label: '體力 ↓', tone: 'cost', icon: 'energy' },
          ],
        });
      }
      break;
    }

    case 'door_exit': {
      const hasCorridorLink = venueId === 'ginza_boss_loft' || venueId === 'spa_hq';
      if (hasCorridorLink) {
        const toSalon = venueId === 'ginza_boss_loft';
        actions.push({
          id: toSalon ? 'corridor_to_hq' : 'corridor_to_loft',
          label: toSalon ? '連廊直通本店' : '連廊直通私宅',
          variant: state.openingPhase === 'bedroom_only' ? 'soft' : 'primary',
          kind: 'dispatch',
          action: {
            type: 'SWITCH_HOME_SALON_CORRIDOR',
          },
          durationLabel: '即時 0m',
          costYen: 0,
          rewards: [
            {
              label: toSalon ? '前店連廊直達' : '後宅連廊直達',
              tone: 'positive',
              icon: 'info',
            },
          ],
        });
      }
      if (state.openingPhase === 'bedroom_only') {
        pulse = 'amber';
        actions.push({
          id: 'settle_hq',
          label: '安頓開業',
          variant: 'primary',
          kind: 'dispatch',
          action: { type: 'SETTLE_LOFT_AND_INSPECT_HQ' },
          durationLabel: '30m',
          rewards: [{ label: '解鎖全城公開場所', tone: 'warm', icon: 'buff' }],
        });
      }
      actions.push({
        id: 'exit_map',
        label: '外出地圖',
        variant: state.openingPhase === 'bedroom_only' || hasCorridorLink ? 'soft' : 'primary',
        kind: 'open_map',
        durationLabel: '即時',
        rewards: [{ label: '切換東京場所', tone: 'neutral', icon: 'info' }],
      });
      break;
    }
  }

  return { actions, pulse, supportsWakeAlarm, supportsSessionPrep };
}

/**
 * Resolves interactive diegetic furniture hotspots positioned in WebGL world-UV space
 * for the active building (`spa_hq`, `ginza_boss_loft`, `canal_sento`, or generic venues).
 */
export function resolveVenueFurnitureHotspots(
  state: GameState,
  currentVenue: VenueDef,
  currentZone: VenueZoneDef,
  bundle: ResolvedZoneRenderBundle,
  registries: RegistryBundle
): ResolvedFurnitureHotspot[] {
  const venueId = currentVenue.id;
  const activeAppt = findActiveAppointment(state);
  const soonAppt = activeAppt ? null : findUpcomingAppointment(state);
  const hasShopItems = registries.gameplay.items.catalog.some(
    (it) => it.price > 0 && it.shopVenues.includes(venueId)
  );

  const staticSpecs = VENUE_STATIC_FURNITURE[venueId];
  if (staticSpecs && staticSpecs.length > 0) {
    return staticSpecs.map((spec) => {
      const built = buildActionsForKind(
        spec,
        state,
        currentVenue,
        registries,
        hasShopItems,
        activeAppt,
        soonAppt
      );
      return {
        id: spec.id,
        label: spec.label,
        iconKind: spec.iconKind,
        uv: spec.uv,
        zoneId: spec.zoneId,
        lockedEssential: spec.lockedEssential ?? isEssentialFurnitureHotspot(spec.iconKind),
        pulse: built.pulse,
        supportsWakeAlarm: built.supportsWakeAlarm,
        supportsSessionPrep: built.supportsSessionPrep,
        actions: built.actions,
      };
    });
  }

  // Generic dynamic hotspots for any of the remaining public/feature venues
  const genericSpecs: StaticZoneFurnitureSpec[] = [];
  if (hasShopItems) {
    genericSpecs.push({
      id: `${venueId}_counter`,
      zoneId: currentZone.id,
      label: '櫃台商品',
      iconKind: 'shop_shelf',
      uv: bundle.tableUv,
      lockedEssential: true,
    });
  } else {
    genericSpecs.push({
      id: `${venueId}_table`,
      zoneId: currentZone.id,
      label:
        venueId === 'roastery_cafe'
          ? '手沖吧台'
          : venueId === 'ginza_lounge'
            ? '調酒吧台'
            : '休憩座位',
      iconKind: 'tea_bar',
      uv: bundle.tableUv,
      lockedEssential: false,
    });
  }

  if (currentVenue.freeAction || currentVenue.sleepAllowed || venueId.includes('bath') || venueId.includes('sauna')) {
    const spotKind: FurnitureIconKind = currentVenue.sleepAllowed
      ? 'sleep_bed'
      : venueId.includes('bath') || venueId.includes('sauna')
        ? 'bath'
        : 'treatment_bed';
    genericSpecs.push({
      id: `${venueId}_spot`,
      zoneId: currentZone.id,
      label: currentVenue.sleepAllowed ? '休憩榻' : currentVenue.freeAction ? currentVenue.freeAction.label.slice(0, 5) : '場內設備',
      iconKind: spotKind,
      uv: bundle.bedUv,
      lockedEssential: isEssentialFurnitureHotspot(spotKind),
    });
  }

  genericSpecs.push({
    id: `${venueId}_door`,
    zoneId: currentZone.id,
    label: '玄關外出',
    iconKind: 'door_exit',
    uv: [0.34, 0.56],
    lockedEssential: true,
  });

  return genericSpecs.map((spec) => {
    const built = buildActionsForKind(
      spec,
      state,
      currentVenue,
      registries,
      hasShopItems,
      activeAppt,
      soonAppt
    );
    return {
      id: spec.id,
      label: spec.label,
      iconKind: spec.iconKind,
      uv: spec.uv,
      zoneId: spec.zoneId,
      lockedEssential: spec.lockedEssential ?? isEssentialFurnitureHotspot(spec.iconKind),
      pulse: built.pulse,
      supportsWakeAlarm: built.supportsWakeAlarm,
      supportsSessionPrep: built.supportsSessionPrep,
      actions: built.actions,
    };
  });
}

/**
 * Build context-aware Self Activity actions when the player clicks the Boss (`你`).
 */
export function buildSelfActivityHotspot(
  state: GameState,
  currentVenue: VenueDef,
  currentZone: VenueZoneDef,
  registries: RegistryBundle,
  bossUv: readonly [number, number]
): ResolvedFurnitureHotspot {
  const cal = registries.gameplay.calendarAndTime;
  const dur = cal.durationsMinutes;
  const actions: FurnitureActionItem[] = [];

  if (currentVenue.id === 'ginza_boss_loft') {
    actions.push({
      id: 'self_solo_unwind',
      label: '獨處放鬆',
      variant: 'primary',
      kind: 'dispatch',
      action: { type: 'SOLO_UNWIND' },
      durationLabel: `${dur.soloUnwind}m`,
      rewards: [
        { label: '躁動 ↓↓', tone: 'positive', icon: 'tension' },
        { label: '整潔 ↓', tone: 'cost', icon: 'hygiene' },
      ],
    });
  }

  if (currentVenue.id === 'ginza_boss_loft' || currentVenue.id === 'spa_hq') {
    actions.push({
      id: 'self_practice_tech',
      label: '溫習手法',
      variant: actions.length === 0 ? 'primary' : 'soft',
      kind: 'dispatch',
      action: { type: 'PRACTICE_TECHNIQUE' },
      durationLabel: `${dur.selfPractice}m`,
      rewards: [
        { label: '手法 ↑', tone: 'warm', icon: 'xp' },
        { label: '體力 ↓', tone: 'cost', icon: 'energy' },
      ],
    });
  } else if (currentVenue.freeAction) {
    actions.push({
      id: 'self_free_act',
      label: currentVenue.freeAction.label.slice(0, 5),
      variant: 'primary',
      kind: 'dispatch',
      action: { type: 'PERFORM_VENUE_FREE_ACTION' },
      durationLabel: '15m',
      rewards: deriveFreeActionRewards(currentVenue.freeAction.effect),
    });
  }

  const ownedConsumable = registries.gameplay.items.catalog.find(
    (it) => it.category === 'food' && (state.inventory[it.id] ?? 0) > 0
  );
  if (ownedConsumable && actions.length < 3) {
    actions.push({
      id: `self_use_${ownedConsumable.id}`,
      label: `隨身・${ownedConsumable.label.slice(0, 4)}`,
      variant: 'soft',
      kind: 'dispatch',
      action: { type: 'USE_CONSUMABLE_ITEM', itemId: ownedConsumable.id },
      durationLabel: '即時',
      rewards: [{ label: '恢復狀態', tone: 'positive', icon: 'energy' }],
    });
  }

  if (actions.length < 3) {
    actions.push({
      id: 'self_scroll_phone',
      label: '滑手機放空',
      variant: 'soft',
      kind: 'dispatch',
      action: { type: 'SCROLL_PHONE' },
      durationLabel: `${dur.phoneScroll}m`,
      rewards: [{ label: '躁動 ↓', tone: 'positive', icon: 'tension' }],
    });
  }

  if (actions.length < 2) {
    actions.push({
      id: 'self_wait_breathe',
      label: '駐足調息',
      variant: 'soft',
      kind: 'dispatch',
      action: { type: 'WAIT_MINUTES', minutes: 15 },
      durationLabel: '15m',
      rewards: [{ label: '觀察周遭', tone: 'neutral', icon: 'info' }],
    });
  }

  return {
    id: '__self_boss__',
    label: '你',
    iconKind: 'tea_bar',
    uv: [bossUv[0], bossUv[1]],
    zoneId: currentZone.id,
    lockedEssential: false,
    actions: actions.slice(0, 3),
  };
}

import type { SocialCheckResult } from './socialCheck.ts';

/**
 * Canonical TypeScript domain types aligned strictly with registry/*.json (gameplay-config v4).
 * Zero abstract AP - all gameplay, travel, needs, presence, bookings, career gigs, agency fame,
 * 6-grid physique, and month-end billing derive from real-calendar `worldMinutes` in 15-minute increments.
 */

export interface AppearanceRegistry {
  schemaVersion: number;
  bodyTypes: {
    sourceCount: number;
    items: Record<string, { group: string; rank: number; file: string; buildTag: string }>;
  };
  skinTones: {
    sourceCount: number;
    items: Record<string, { rank: number; litHex: string; shdHex: string; skinTag: string; desc: string }>;
  };
}

export interface TagsRegistry {
  schemaVersion: number;
  categories: {
    pos: { values: string[] };
    ori: { values: string[] };
    age: { brackets: Array<{ id: string; min: number; max: number }> };
    persona: { values: string[] };
  };
}

export interface CharacterEntryBase {
  id: string;
  fullName: string | null;
  displayName: string | null;
  age?: number;
  heightCm?: number;
  appearance: {
    bodyId?: string;
    skinId?: string;
    visualDesc?: string;
    everydayDesc?: string;
    hasUniquePortrait?: boolean;
  };
  tags?: {
    pos: string;
    ori: string;
    persona: string[];
  };
  profile?: {
    primaryVenue?: string;
    domainRole?: string;
    socialRegister?: {
      relationToBoss?: string;
      speechLength?: string;
      formality?: string;
      occupationalHabit?: string;
    };
    bodyTruth?: {
      chronicTensionZones?: string[];
      highReactivityZones?: string[];
      staminaPacing?: string;
      physicalCauseNote?: string;
    };
  };
  revealLevel?: number;
}

export interface NamedNpcEntry extends CharacterEntryBase {
  npcType: 'romanceable' | 'supporting';
  fullName: string;
  displayName: string;
  age: number;
  heightCm: number;
}

export interface ExtraNpcTemplate extends CharacterEntryBase {
  npcType: 'extra';
}

export interface CharactersRegistry {
  schemaVersion: number;
  protagonist: CharacterEntryBase;
  npcs: Array<NamedNpcEntry | ExtraNpcTemplate>;
}

export interface VenueZoneDef {
  id: string;
  label: string;
  isDefault: boolean;
  isBuildable?: boolean;
  ambientOutfit?: string;
}

export interface VenueDef {
  id: string;
  name: string;
  subtitle: string;
  districtId: string;
  category: 'flagship' | 'living' | 'outdoor' | 'social' | 'underground' | 'workplace';
  isOutdoor: boolean;
  isBuildable: boolean;
  sleepAllowed: boolean;
  lodTier: number;
  accessTier: 'act1' | 'gated' | 'private' | 'public' | 'starter';
  alphaActive?: boolean;
  freeAction?: { label: string; effect: string } | null;
  zones: VenueZoneDef[];
}

export interface VenuesRegistry {
  schemaVersion: number;
  districts: Array<{ id: string; code: string; shortLabel: string; label: string }>;
  venues: VenueDef[];
}

export type SeasonId = 'spring' | 'summer' | 'autumn' | 'winter';
export type SkyIcon = 'dawn' | 'sun' | 'sunset' | 'moon';
export type WeatherKind = 'clear' | 'cloudy' | 'rain' | 'snow';
export type CareerStatId = 'tech' | 'talk' | 'dom';
export type PhysiqueMuscleBand = 'low' | 'mid' | 'high';
export type PhysiqueFatBand = 'lean' | 'thick';
export type PhysiqueFocusMode = 'weights' | 'cardio' | 'sculpt_stretch';

export interface HospitalityCosts {
  hqMeal: number;
  cafeMeal: number;
  sentoBathAndMeal: number;
  loungeMeal: number;
  capsuleSleep: number;
  hotelSleep: number;
}

export interface ModularRoomUpgradeDef {
  id: string;
  label: string;
  category: 'treatment_room' | 'room_fixture';
  cost: number;
  repBonus: number;
  unlocksTreatmentFamily?: string;
  effect?: string;
}

export interface TreatmentFamilyDef {
  id: string;
  label: string;
  unlockedByDefault: boolean;
  requiredRoomUpgradeId: string;
  regionalSkillSourceDistricts: string[];
}

export interface SessionActionDef {
  id: string;
  familyId: string;
  label: string;
  tier: 'basic' | 'intimate';
  tags: string[];
  effects: {
    defenseRelax: number;
    arousalDelta: number;
    grantsOil?: boolean;
    consumesOil?: boolean;
    grantsEdge?: boolean;
    consumesEdge?: boolean;
    revealsSpec?: boolean;
  };
}

export interface RelationshipSliderDef {
  id: string;
  label: string;
  lowLabel: string;
  highLabel: string;
  min: number;
  max: number;
  default: number;
}

export interface ItemCatalogDef {
  id: string;
  label: string;
  category: 'food' | 'gift' | 'prep' | 'implement' | 'key';
  price: number;
  dailyStock: number;
  shopVenues: string[];
  effects?: {
    energyGain?: number;
    tensionDelta?: number;
    satietyGain?: number;
    hygieneGain?: number;
    mealBuff?: boolean;
    checkBonusGain?: number;
    affinityGain?: number;
    preferredBonus?: number;
    grantsOil?: boolean;
    defenseRelaxBonus?: number;
    turnBonus?: number;
    boostTags?: string[];
    tipBonus?: number;
    grantsEdge?: boolean;
  };
}

export interface QuestDef {
  id: string;
  kind: 'milestone' | 'side';
  phase?: string;
  minDay?: number;
  venueId?: string;
  label: string;
  requirements: Array<{ metric: string; min: number }>;
  rewards: {
    cash?: number;
    reputation?: number;
    statXp?: { stat: string; xp: number };
  };
}

export interface CareerActionDef {
  id: string;
  label: string;
  tier: 'basic' | 'intimate';
  stat: CareerStatId;
  tags: string[];
  defenseRelax: number;
  arousalDelta: number;
  grantsCombo?: boolean;
  consumesCombo?: boolean;
  triggersDiceCheck?: boolean;
}

export interface CareerModuleDef {
  id: string;
  label: string;
  shortLabel: string;
  hiringVenueId: string;
  privateStudioRoomId: string;
  primaryStat: CareerStatId;
  secondaryStat: CareerStatId;
  interviewDifficulty: SocialDifficulty;
  shiftDurationMinutes: number;
  maxTurns: number;
  venueShareRatio: number;
  studioShareRatio: number;
  basePayoutRange: [number, number];
  energyCost: number;
  hygieneCost: number;
  tensionDelta: number;
  physiqueDelta: { muscleDelta: number; fatDelta: number };
  preferredBodyIds: string[];
  actions: CareerActionDef[];
}

export interface AgencyFameTierDef {
  tier: SalonStarRating;
  minPoints: number;
  label: string;
}

export interface AgencyFamePerkDef {
  id: string;
  label: string;
  minFameTier: SalonStarRating;
  costPoints: number;
  effect: string;
}

export interface AgencyBountyDef {
  id: string;
  label: string;
  careerId: string;
  preferredBodyIds: string[];
  minFameTier: SalonStarRating;
  rewardCash: number;
  rewardFame: number;
}

export interface PhysiqueArchetypeDef {
  id: string;
  muscleBand: PhysiqueMuscleBand;
  fatBand: PhysiqueFatBand;
  bodyId: string;
  label: string;
}

export interface PhysiqueTrainingModeDef {
  durationMinutes: number;
  energyCost: number;
  hygieneCost: number;
  muscleDelta: number;
  fatDelta: number;
  statXp?: { stat: CareerStatId; xp: number };
}

export interface PersonalStudioRoomDef {
  id: string;
  label: string;
  linkedCareerId: string;
  cost: number;
  minFameTier: SalonStarRating;
  repBonus: number;
}

export interface GameplayConfigRegistry {
  schemaVersion: number;
  presentationAndRuntime: {
    narrativePerspective: string;
    routineEncounterStyle: string;
    hudClockStyle: string;
    voiceMode: string;
    playAndDebugChannel: string;
  };
  calendarAndTime: {
    startMonth: number;
    startDay: number;
    startWeekdayIndex: number;
    startHour: number;
    startMinute: number;
    stepMinutes: number;
    minutesPerDay: number;
    progressionMode: string;
    initialUnlockedVenues: string[];
    months: Array<{ month: number; short: string; days: number; season: SeasonId }>;
    weatherWeightsBySeason: Record<SeasonId, Record<WeatherKind, number>>;
    annualCalendarEvents: Array<{ id: string; month: number; day: number; label: string }>;
    durationsMinutes: {
      sameBuildingRoomSwitch: number;
      sameDistrictWalk: number;
      adjacentDistrictTransit: number;
      farDistrictTransit: number;
      rushHourTransitPenalty: number;
      taxiSameOrAdjacent: number;
      taxiFarDistrict: number;
      quickGreetOrShop: number;
      coffeeChat: number;
      sitDownMeal: number;
      loftShower: number;
      sentoBathSoak: number;
      phoneScroll: number;
      selfPractice: number;
      shortNap: number;
      soloUnwind: number;
      supportingSession: number;
      romanceableSession: number;
      majorStoryScene: number;
      clientLobbyEarlyArrival: number;
      clientLobbyPostLinger: number;
    };
    transitAndTaxi: {
      trainCurfewStartMinute: number;
      trainCurfewEndMinute: number;
      weekdayRushHours: Array<[number, number]>;
      taxiDayFare: number;
      taxiNightFare: number;
    };
    venueHoursByCategory: Record<string, [number, number]>;
    hospitalityCosts: HospitalityCosts;
  };
  protagonistNeeds: {
    causesGameOver: boolean;
    defaultAlarmMinuteOfDay: number;
    defaultTargetSleepMinutes: number;
    preAppointmentWakeLeadMinutes: number;
    exhaustionPassOutMinuteOfDay: number;
    energy: {
      min: number;
      max: number;
      initial: number;
      decayPer15m: number;
      romanceableSessionCost: number;
      supportingSessionCost: number;
      sleepRecoveryPer60m: number;
      shortNapGain: number;
      lowThreshold: number;
    };
    satiety: {
      min: number;
      max: number;
      initial: number;
      decayPer15m: number;
      mealGain: number;
      snackGain: number;
      lowThreshold: number;
    };
    hygiene: {
      min: number;
      max: number;
      initial: number;
      decayPer15m: number;
      sessionSweatCost: number;
      showerSetTo: number;
      bathSetTo: number;
      lowThreshold: number;
    };
    tension: {
      min: number;
      max: number;
      initial: number;
      gainPer15m: number;
      intimateSessionGain: number;
      showerRelief: number;
      bathRelief: number;
      soloUnwindRelief: number;
      focusedRange: [number, number];
      highThreshold: number;
    };
  };
  bookingAndRoutines: {
    allowInstantStreetInviteTeleport: boolean;
    npcAutonomyScope: string;
    npcTimetableDriven: boolean;
    allowSlotCounterProposal: boolean;
    supportingNpcBookingMode: string;
    multiCharacterEventRule: string;
    salonBookingHours: string;
    appointmentGuardMode: string;
    phoneNotificationMode: string;
    phoneReplyWindowMinutes: number;
    scheduleJitterMinutes: number[];
    useVenuePoolRandomness: boolean;
    calendarSlotRules: {
      minLeadMinutes: number;
      bookingHorizonDaysMax: number;
      cancellationPenalties: { reputationDelta: number; affinityDelta: number };
    };
  };
  salonOperations: {
    startingCash: number;
    walkInVisitorsEnabled: boolean;
    staffRecruitmentEnabled: boolean;
    customDecorPlacementEnabled: boolean;
    baseSessionPayoutRange: [number, number];
    debtAndEquity: {
      totalPrincipal: number;
      assessmentSchedule: string;
      minimumAssessmentInstallment: number;
      monthlyFixedOverhead: number;
      missedAssessmentOutcome: string;
      causesGameOver: boolean;
      targetMinPayoffDays: number;
      tranches: Array<{ stage: number; id: string; amount: number; unlocks: string[] }>;
    };
    reputationRanks: number[];
    treatmentFamilies: TreatmentFamilyDef[];
    modularRoomUpgrades: ModularRoomUpgradeDef[];
  };
  sessionMechanics: {
    maxTurns: number;
    hintSubtlety: string;
    allowPrematureBoundaryAttempt: boolean;
    prematureBoundaryOutcome: string;
    defenseGauge: { poseFlipTurnCost: number; towelRemoveTurnCost: number };
    arousalGauge: {
      scaleMin: number;
      scaleMax: number;
      dynamicSweetBandWidth: number;
      releaseOnExceedingClientEnduranceCap: boolean;
      enduranceCapByTier: Record<string, number>;
    };
    secretExpectationPool: Array<{ id: string; label: string }>;
    comboBonuses: { oil: number; edge: number };
    domesticationRule: { sessionsPerStep: number; maxAutoTier: string };
    affinityTiers: Array<{ id: string; label: string; delta: number }>;
    somaticTags: Array<{ id: string; label: string; group: string }>;
    actions: SessionActionDef[];
  };
  socialCheck: {
    mode: string;
    dieSides: number;
    baseDiceCount?: number;
    dieFaces?: number;
    scaleMax?: number;
    initialBasePass?: number;
    minPassThreshold?: number;
    maxPassThreshold?: number;
    dayBaselineSteps?: Array<{ minElapsedDays: number; delta: number }>;
    stats: Array<{ id: string; label: string; initialRank: number }>;
    maxRank: number;
    rankXpThresholds: number[];
    difficultyTargets: Record<'easy' | 'normal' | 'hard', number>;
    critRule: { minSuccessFaces: number; orMinStatRank: number };
    outcomes: { crit: number; success: number; fail: number };
    bonusCaps: { wellFed: number; prayerLuck: number };
  };
  relationships: {
    sliderVisibility: 'hidden';
    pervasiveMicroShift: {
      enabled: boolean;
      microDeltaRange: [number, number];
      drivesFuturePlotTone: boolean;
    };
    stages: {
      maxStage: number;
      pointsPerStage: number;
      regularUnlockScore: number;
      crossroadsScore: number;
      favoriteThresholdCount: number;
      warmIntroCooldownMinutes: number;
    };
    interactionWeights: Record<string, number>;
    impactCaps: {
      bidirectionalElevatedCap: number;
      bidirectionalExtremeCap: number;
      unidirectionalNeutralAnchor: number;
      unidirectionalElevatedCap: number;
      unidirectionalExtremeCap: number;
      repeatDecayAfter: number;
    };
    sliders: RelationshipSliderDef[];
  };
  items: {
    maxSessionPrepSlots: number;
    dailyGiftLimitPerCharacter: number;
    categories: string[];
    catalog: ItemCatalogDef[];
  };
  quests: {
    milestones: QuestDef[];
    sideGoals: QuestDef[];
  };
  careerModules?: {
    allowConcurrentJobs: boolean;
    starterInterviewUnlockedVenues: string[];
    catalog: CareerModuleDef[];
  };
  agencyAndFame?: {
    hubVenueId: string;
    weeklyBountySlots: number;
    photoshootCost: number;
    photoshootDurationMinutes: number;
    photoshootFameGain: number;
    fameTiers: AgencyFameTierDef[];
    famePerks: AgencyFamePerkDef[];
    bountyPool: AgencyBountyDef[];
  };
  protagonistPhysique?: {
    initialMuscleMass: number;
    initialBodyFat: number;
    masterAnchorBodyId: string;
    muscleThresholds: { mid: number; high: number };
    fatThresholdThick: number;
    archetypes: PhysiqueArchetypeDef[];
    trainingModes: Record<PhysiqueFocusMode, PhysiqueTrainingModeDef>;
    mealFatDeltas: Record<string, number>;
  };
  personalStudio?: {
    hostVenueIds: string[];
    rooms: PersonalStudioRoomDef[];
  };
}

export interface RegistryBundle {
  appearance: AppearanceRegistry;
  tags: TagsRegistry;
  characters: CharactersRegistry;
  venues: VenuesRegistry;
  gameplay: GameplayConfigRegistry;
}

export type OpeningPhase = 'bedroom_only' | 'hq_inspected' | 'salon_open';
export type SocialDifficulty = 'easy' | 'normal' | 'hard';
export type SalonStarRating = 1 | 2 | 3 | 4 | 5;
export type OvernightLightingPhase = 'night' | 'sunset' | 'morning';

export interface SalonStarStatus {
  starRating: SalonStarRating;
  starScore: number;
  upgradeScore: number;
  decorScore: number;
}

export interface ScaledActionAnimSpec {
  seconds: number;
  durationMs: number;
  progressBeats: [number, number, number];
  lightingSequence: OvernightLightingPhase[];
  isOvernightSleep: boolean;
  shouldAnimate: boolean;
}

export interface CalendarSnapshot {
  worldMinutes: number;
  yearIndex: number;
  elapsedDays: number;
  dayNumber: number;
  month: number;
  monthShort: string;
  dayOfMonth: number;
  dateKey: string;
  weekdayIndex: number;
  weekdayShort: string;
  isWeekend: boolean;
  isLastDayOfMonth: boolean;
  minuteOfDay: number;
  hour: number;
  minute: number;
  timeHHMM: string;
  season: SeasonId;
  skyIcon: SkyIcon;
  weather: WeatherKind;
  holidayId: string | null;
}

export interface MoodletState {
  id: string;
  label: string;
  grantedAtMin: number;
  expiresAtMin: number;
  checkBonusDelta?: number;
  statBonus?: Partial<Record<'tech' | 'talk' | 'dom', number>>;
}

export interface ProtagonistNeedsState {
  energy: number;
  satiety: number;
  hygiene: number;
  tension: number;
  alarmMinuteOfDay: number;
  pendingExhaustionPopup: boolean;
  prayerLuckUntilMin: number | null;
  activeMoodlets: MoodletState[];
}

export interface NpcMemoryEntry {
  worldMin: number;
  venueId: string;
  kind: string;
  note: string;
}

export interface NpcMemoryState {
  rawLedger: NpcMemoryEntry[];
  playerDigest: string[];
}

export interface NpcRuntimeState {
  npcId: string;
  npcType: 'romanceable' | 'supporting';
  met: boolean;
  affinityPoints: number;
  affinityStage: number;
  sessionCount: number;
  lastWarmIntroMin: number | null;
  giftsGivenDayKey: string | null;
  giftsCountOnDay: number;
  hiddenSliders: Record<string, number>;
  sliderShiftCounts: Record<string, number>;
  somaticSensitivity: Record<string, string>;
  enduranceCap: number;
  memory?: NpcMemoryState;
}

export type NpcActivity =
  | 'work'
  | 'dining'
  | 'leisure'
  | 'home_rest'
  | 'commuting'
  | 'salon_arriving'
  | 'salon_in_session'
  | 'salon_departing';

export interface NpcPresenceEntry {
  venueId: string;
  zoneId: string;
  activity: NpcActivity;
}

export interface PhoneInboxItem {
  messageId: string;
  kind: 'booking_request' | 'system_notice';
  npcId?: string;
  npcType?: 'romanceable' | 'supporting';
  unread: boolean;
  receivedAtMin: number;
  expiresAtMin: number;
  proposedStartMin?: number;
  durationMin?: number;
  familyId?: string;
  status: 'pending' | 'accepted' | 'countered' | 'declined' | 'expired';
}

export interface ScheduledAppointment {
  appointmentId: string;
  venueId: string;
  npcId: string;
  npcType: 'romanceable' | 'supporting';
  startWorldMin: number;
  endWorldMin: number;
  familyId: string;
  sourceChannel: 'inbound_phone' | 'direct_propose' | 'counter_proposal';
  jointPartnerNpcId?: string;
  status: 'scheduled' | 'completed' | 'cancelled';
}

export interface SpatialSceneTrigger {
  triggerId: string;
  kind: 'entrance_crossing' | 'force_calendar_event' | 'character_approach';
  venueId: string;
  zoneId: string;
  npcIds: string[];
  mode: 'exclamation_approach' | 'mandatory_confrontation';
  createdAtMin: number;
  expiresAtMin: number;
}

export interface ActiveSessionState {
  appointmentId: string;
  npcId: string;
  npcType: 'romanceable' | 'supporting';
  familyId: string;
  turn: number;
  maxTurns: number;
  defense: number;
  arousal: number;
  enduranceCap: number;
  sweetSpotCenter: number;
  hasOil: boolean;
  hasEdge: boolean;
  prepItemIds: string[];
  secretExpectationId: string;
  releasedCount: number;
  deepReliefDone: boolean;
  cravedZoneTag: string;
  abortedByBoundary: boolean;
  lastReactionCue: string;
  finished: boolean;
}

export interface ProtagonistPhysiqueState {
  muscleMass: number;
  bodyFat: number;
  currentArchetypeId: string;
  currentBodyId: string;
  unlockedBodyIds: string[];
  portraitShotBodyIds: string[];
}

export interface ActiveAgencyBounty {
  bountyId: string;
  weekIndex: number;
  status: 'available' | 'accepted' | 'completed';
}

export interface ProtagonistAgencyState {
  tourStarted: boolean;
  primaryCareerId: string | null;
  hiredCareerIds: string[];
  famePoints: number;
  fameTier: SalonStarRating;
  unlockedPerkIds: string[];
  unlockedStudioRoomIds: string[];
  activeBountyWeek: number;
  weeklyBounties: ActiveAgencyBounty[];
}

export interface ActiveGigState {
  careerId: string;
  mode: 'venue_shift' | 'private_studio';
  venueId: string;
  npcId: string | null;
  npcType: 'romanceable' | 'supporting' | 'extra';
  turn: number;
  maxTurns: number;
  defense: number;
  arousal: number;
  enduranceCap: number;
  sweetSpotCenter: number;
  hasCombo: boolean;
  prepItemIds: string[];
  matchedPhysique: boolean;
  matchedBountyId: string | null;
  releasedCount: number;
  lastReactionCue: string;
  finished: boolean;
}

export interface SerializedHomeBuildState {
  version: 1;
  presetId: string;
  venueId?: string;
  gridTier?: 'S' | 'M' | 'L';
  floorCells: string[];
  cellRoomIds?: Record<string, string>;
  roomNamesBySeed?: Record<string, string>;
  walls: Record<
    string,
    {
      id: string;
      axis: 'x' | 'z';
      c: number;
      s: number;
      kind: 'solid' | 'door' | 'window';
      openingId?: string;
      openingPart?: 0 | 1;
      openingSpan?: 1 | 2;
      openingPresetId?: string;
    }
  >;
  roomStylesBySeed: Record<string, { wallMatId: string; floorMatId: string }>;
  props: Array<{
    instanceId: string;
    catalogId: string;
    yawDeg: 0 | 90 | 180 | 270;
    wx: number;
    wz: number;
    floorY: number;
    hostPropId?: string;
    surfaceKind?: 'counter_top' | 'table_top' | 'shelf_tier' | 'bed_top' | 'floor_rug';
    lockedEssential?: boolean;
  }>;
}

export interface EventLogPayoutBreakdown {
  basePay: number;
  sweetBandBonus: number;
  extraBonus: number;
  tipBonus: number;
}

export interface EventLogEntry {
  worldMinutes: number;
  dateKey: string;
  timeHHMM: string;
  code: string;
  detail?: Record<string, unknown>;
  payoutBreakdown?: EventLogPayoutBreakdown;
}

export interface GameState {
  seed: number;
  rngState: number;
  worldMinutes: number;
  clock: CalendarSnapshot;
  openingPhase: OpeningPhase;
  location: { venueId: string; zoneId: string };
  unlockedVenues: string[];
  needs: ProtagonistNeedsState;
  economy: {
    cash: number;
    reputation: number;
    remainingDebt: number;
    paidThisMonth: number;
    debtTrancheStage: number;
    assessmentsCompleted: number;
    missedAssessmentsCount: number;
  };
  salon: {
    unlockedRoomUpgrades: string[];
    unlockedTreatmentFamilies: string[];
    starRating: SalonStarRating;
    starScore: number;
  };
  physique: ProtagonistPhysiqueState;
  agency: ProtagonistAgencyState;
  activeGig: ActiveGigState | null;
  protagonistStats: Record<string, { rank: number; xp: number }>;
  inventory: Record<string, number>;
  shopPurchaseDayKey: string;
  shopDailyPurchases: Record<string, number>;
  npcs: Record<string, NpcRuntimeState>;
  npcPresence: Record<string, NpcPresenceEntry>;
  phoneInbox: PhoneInboxItem[];
  unreadPhoneCount: number;
  appointments: ScheduledAppointment[];
  activeTriggers: SpatialSceneTrigger[];
  activeSession: ActiveSessionState | null;
  homeBuild?: SerializedHomeBuildState;
  venueBuilds?: Record<string, SerializedHomeBuildState>;
  godModeBuild?: boolean;
  metrics: {
    loftSettledAndHqInspected: number;
    bookedSessionsCompleted: number;
    totalSliderMicroShifts: number;
    creditorWarningsTriggered: number;
    entranceCrossingsTriggered: number;
    appointmentGuardsTriggered: number;
    careerShiftsCompleted: number;
    agencyBountiesCompleted: number;
    physiquePortraitsCount: number;
  };
  completedQuests: string[];
  unlockedAchievements?: string[];
  eventLog: EventLogEntry[];
}

export type GameAction =
  | { type: 'SETTLE_LOFT_AND_INSPECT_HQ' }
  | { type: 'DISMISS_EXHAUSTION_POPUP' }
  | { type: 'SET_ALARM'; alarmMinuteOfDay: number }
  | { type: 'MOVE_ZONE'; targetZoneId: string }
  | { type: 'MOVE_VENUE'; targetVenueId: string; useTaxi?: boolean }
  | { type: 'SWITCH_HOME_SALON_CORRIDOR' }
  | { type: 'RETURN_TO_SALON_FOR_APPOINTMENT'; appointmentId: string }
  | { type: 'PERFORM_VENUE_FREE_ACTION' }
  | { type: 'EAT_MEAL'; mealType: keyof HospitalityCosts }
  | { type: 'SHOWER_AT_LOFT' }
  | { type: 'SOAK_AT_SENTO' }
  | { type: 'SOLO_UNWIND' }
  | { type: 'SLEEP_AT_VENUE'; lodgingType?: 'free_home' | 'capsuleSleep' | 'hotelSleep' }
  | { type: 'SCROLL_PHONE' }
  | { type: 'PRACTICE_TECHNIQUE' }
  | { type: 'SHORT_NAP' }
  | { type: 'WAIT_MINUTES'; minutes: number }
  | { type: 'PURCHASE_ROOM_UPGRADE'; upgradeId: string }
  | { type: 'BUY_ITEM'; itemId: string }
  | { type: 'USE_CONSUMABLE_ITEM'; itemId: string }
  | {
      type: 'CHAT_WITH_NPC';
      npcId: string;
      depth?: 'quick' | 'coffee';
      tone?: 'warm' | 'professional' | 'teasing';
      difficulty?: SocialDifficulty;
      boostItemId?: string;
    }
  | { type: 'GIFT_ITEM_TO_NPC'; npcId: string; itemId: string }
  | { type: 'MARK_PHONE_READ'; messageId: string }
  | { type: 'ACCEPT_PHONE_BOOKING'; messageId: string }
  | { type: 'COUNTER_PROPOSE_BOOKING'; messageId: string; newStartWorldMin: number; jointPartnerNpcId?: string }
  | { type: 'DECLINE_PHONE_BOOKING'; messageId: string }
  | { type: 'PROPOSE_APPOINTMENT'; npcId: string; startWorldMin: number; familyId: string; jointPartnerNpcId?: string }
  | { type: 'CANCEL_APPOINTMENT'; appointmentId: string }
  | { type: 'START_APPOINTMENT_SESSION'; appointmentId: string; prepItemIds?: string[] }
  | { type: 'PLAY_SESSION_ACTION'; actionId: string; implementItemId?: string }
  | { type: 'FINISH_VIGNETTE_SESSION'; tipChoice: 'attentive' | 'standard' }
  | { type: 'PAY_DEBT'; amount: number }
  | { type: 'SAVE_HOME_BUILD'; homeBuild: SerializedHomeBuildState }
  | { type: 'START_AGENCY_INTERVIEW_TOUR' }
  | { type: 'INTERVIEW_FOR_CAREER'; careerId: string; boostItemId?: string }
  | { type: 'SET_PRIMARY_CAREER'; careerId: string }
  | {
      type: 'START_CAREER_GIG';
      careerId: string;
      mode?: 'venue_shift' | 'private_studio';
      targetNpcId?: string;
      prepItemIds?: string[];
    }
  | { type: 'PLAY_CAREER_GIG_TURN'; actionId: string; boostItemId?: string }
  | { type: 'ACCEPT_AGENCY_BOUNTY'; bountyId: string }
  | { type: 'SHOOT_AGENCY_PORTRAIT'; boostItemId?: string }
  | { type: 'UNLOCK_FAME_PERK'; perkId: string }
  | { type: 'TRAIN_PHYSIQUE'; focus: PhysiqueFocusMode }
  | { type: 'UNLOCK_STUDIO_ROOM'; studioRoomId: string }
  | { type: 'APPLY_BODY_CREATOR_PROFILE'; musclePct: number; fatPct: number }
  | { type: 'TOGGLE_GOD_MODE_BUILD'; enabled?: boolean }
  | { type: 'SAVE_VENUE_BUILD'; venueId: string; buildState: SerializedHomeBuildState }
  | { type: 'RECORD_FREE_CHAT_SUMMARY'; npcId: string; summary: string; turns: number };

export interface ActionResult {
  state: GameState;
  ok: boolean;
  reason?: string;
  guardCode?: 'APPOINTMENT_WAITING_GUARD';
  appointmentId?: string;
  socialCheck?: SocialCheckResult;
}

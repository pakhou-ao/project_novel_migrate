import { useState, type ReactElement } from 'react';
import type { ActiveSessionState, GameAction, GameState, RegistryBundle, SessionActionDef } from '../../core/types.ts';
import {
  DEBUG_PLACEHOLDER_SLOTS,
  getSessionBodyCgUrl,
  getVnCyclesBgPlaceholderUrl,
} from '../assets/assetResolver.ts';
import { BrightButton, CharacterHeadAvatar, GlassPanel, SlidingSegmentedTabs } from '../primitives/GlassPrimitives.tsx';
import { InzoiQuickItemStrip } from '../primitives/StudioItemShowcase.tsx';

type BodyPose = 'back' | 'front';
type TowelCover = 'towel' | 'no_towel';
type BodyZoneKey =
  | 'ear_nape'
  | 'neck_shoulder'
  | 'back_waist'
  | 'glute_leg'
  | 'chest_point'
  | 'inner_thigh'
  | 'hand_work';

interface ZoneHotspotSpec {
  id: BodyZoneKey;
  label: string;
  pose: BodyPose;
  xPct: number;
  yPct: number;
  tags: string[];
  intimateZone?: boolean;
}

const ZONE_HOTSPOTS: ReadonlyArray<ZoneHotspotSpec> = [
  // Back (Prone)
  { id: 'ear_nape', label: '耳頸', pose: 'back', xPct: 50, yPct: 18, tags: ['ear_nape'] },
  { id: 'neck_shoulder', label: '肩頸', pose: 'back', xPct: 50, yPct: 29, tags: ['neck_shoulder'] },
  { id: 'back_waist', label: '背腰', pose: 'back', xPct: 50, yPct: 47, tags: ['back_waist', 'warm_soak'] },
  { id: 'glute_leg', label: '臀腿', pose: 'back', xPct: 50, yPct: 68, tags: ['glute_leg'] },
  // Front (Supine)
  { id: 'ear_nape', label: '耳頸', pose: 'front', xPct: 50, yPct: 18, tags: ['ear_nape'] },
  { id: 'chest_point', label: '貼近', pose: 'front', xPct: 50, yPct: 35, tags: ['close_friction', 'chest_point'], intimateZone: true },
  { id: 'hand_work', label: '感官', pose: 'front', xPct: 50, yPct: 56, tags: ['hand_work'], intimateZone: true },
  { id: 'inner_thigh', label: '腿內側', pose: 'front', xPct: 50, yPct: 72, tags: ['inner_thigh'] },
];

const REACTION_CUE_TEXT: Record<string, string> = {
  breathing_measured_guarded: '呼吸節奏均勻，肩線仍微帶戒備。',
  vignette_arrived_quiet: '對方靜靜在包廂內就位等待調理。',
  sharp_recoil_abrupt_exit: '對方忽然收緊身體並起身中斷本次調理。',
  sharp_exhale_involuntary_release: '壓抑不住急促吐息，身體微微顫動後泛起餘韻。',
  subtle_shoulder_drop_hitch_in_breath: '觸及關鍵部位瞬間呼吸一滯，肩頸跟著沉了下來。',
  muscles_taut_pulse_quickening: '肌理繃緊、脈搏明顯加快，已相當接近臨界。',
  posture_yielding_relaxed: '戒備已完全卸下，姿態順從地配合你的手勢節奏。',
  steady_guarded_sigh: '發出一聲輕嘆，緊繃感正一點一滴鬆開。',
};

function VectorBodyCgIllustration({
  pose,
  cover,
  selectedZone,
  defenseLocked,
  onSelectZone,
}: {
  pose: BodyPose;
  cover: TowelCover;
  selectedZone: BodyZoneKey;
  defenseLocked: boolean;
  onSelectZone: (zone: BodyZoneKey) => void;
}): ReactElement {
  const hotspots = ZONE_HOTSPOTS.filter((h) => h.pose === pose);

  return (
    <div className="relative w-full h-full flex items-center justify-center select-none">
      {/* Stylized Hinoki Treatment Table + Anatomical Client Silhouette (4-State Front/Back x Towel/NoTowel Placeholder CG) */}
      <svg
        viewBox="0 0 260 360"
        fill="none"
        className="h-full max-h-[370px] w-auto drop-shadow-[0_14px_28px_rgba(15,23,42,0.22)]"
        aria-label={`互動身體 CG (${pose === 'back' ? '背面' : '正面'} · ${cover === 'towel' ? '覆巾' : '褪巾'})`}
      >
        <defs>
          <linearGradient id="nagi-cg-table" x1="0" y1="0" x2="260" y2="360" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#F9F4EC" />
            <stop offset="100%" stopColor="#E9DEC9" />
          </linearGradient>
          <linearGradient id="nagi-cg-skin" x1="130" y1="30" x2="130" y2="330" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#F5D9C6" />
            <stop offset="100%" stopColor="#E6BBA2" />
          </linearGradient>
          <linearGradient id="nagi-cg-towel" x1="70" y1="150" x2="190" y2="310" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="100%" stopColor="#E5EEED" />
          </linearGradient>
        </defs>

        {/* Hinoki Bed Cushion */}
        <rect x="34" y="10" width="192" height="340" rx="28" fill="#C7A680" />
        <rect x="42" y="18" width="176" height="324" rx="22" fill="url(#nagi-cg-table)" />
        {/* Pillow / Face Cradle */}
        <rect x="86" y="28" width="88" height="36" rx="16" fill="#FFFFFF" stroke="#DDD4C6" strokeWidth="1.5" />

        {/* Body Silhouette */}
        {/* Head & Neck */}
        <ellipse cx="130" cy="48" rx="20" ry="23" fill={pose === 'back' ? '#36414B' : 'url(#nagi-cg-skin)'} />
        <rect x="119" y="65" width="22" height="22" rx="8" fill="url(#nagi-cg-skin)" />

        {/* Arms Resting Beside Torso */}
        <path
          d="M84 94c-14 6-18 26-18 58l4 64c0 6 4 10 9 10s9-4 9-10l2-66"
          fill="url(#nagi-cg-skin)"
          stroke="#D4A38A"
          strokeWidth="1.2"
        />
        <path
          d="M176 94c14 6 18 26 18 58l-4 64c0 6-4 10-9 10s-9-4-9-10l-2-66"
          fill="url(#nagi-cg-skin)"
          stroke="#D4A38A"
          strokeWidth="1.2"
        />

        {/* Torso & Shoulders */}
        <path
          d="M86 92c14-9 30-11 44-11s30 2 44 11c8 5 11 16 8 34l-9 64c-2 16 3 32 4 46H83c1-14 6-30 4-46l-9-64c-3-18 0-29 8-34Z"
          fill="url(#nagi-cg-skin)"
          stroke="#D4A38A"
          strokeWidth="1.3"
        />

        {/* Thighs */}
        <path
          d="M85 234h41l-4 98c0 6-6 10-16 10s-16-4-16-10l-5-98Z"
          fill="url(#nagi-cg-skin)"
          stroke="#D4A38A"
          strokeWidth="1.2"
        />
        <path
          d="M134 234h41l-5 98c0 6-6 10-16 10s-16-4-16-10l-4-98Z"
          fill="url(#nagi-cg-skin)"
          stroke="#D4A38A"
          strokeWidth="1.2"
        />

        {/* Pose Anatomical Detail Lines */}
        {pose === 'back' ? (
          <>
            <path d="M130 88v110" stroke="#D5A187" strokeWidth="1.5" strokeDasharray="4 4" strokeLinecap="round" />
            <path d="M98 112c10 10 18 14 24 14M162 112c-10 10-18 14-24 14" stroke="#D5A187" strokeWidth="1.4" strokeLinecap="round" />
            <path d="M94 228c14 8 28 8 36 0M130 228c8 8 22 8 36 0" stroke="#D1987D" strokeWidth="1.6" strokeLinecap="round" />
          </>
        ) : (
          <>
            {/* Hair crown when supine */}
            <path d="M111 42c2-11 9-16 19-16s17 5 19 16c-5-4-12-6-19-6s-14 2-19 6Z" fill="#36414B" />
            {/* Collarbone & Pectoral line */}
            <path d="M96 96c12 6 24 7 34 4M164 96c-12 6-24 7-34 4" stroke="#D5A187" strokeWidth="1.5" strokeLinecap="round" />
            <path d="M95 130c10 7 22 7 30 1M165 130c-10 7-22 7-30 1" stroke="#D1987D" strokeWidth="1.5" strokeLinecap="round" />
            <circle cx="130" cy="186" r="2" fill="#D1987D" />
          </>
        )}

        {/* Towel Layer (`cover === 'towel'`) */}
        {cover === 'towel' && (
          <g>
            <path
              d="M78 186c18-5 36-6 52-6s34 1 52 6l4 78c-18 4-38 5-56 5s-38-1-56-5l4-78Z"
              fill="url(#nagi-cg-towel)"
              stroke="#B7C8C6"
              strokeWidth="1.8"
            />
            <path d="M84 198h92" stroke="#456872" strokeWidth="2.4" strokeOpacity="0.35" />
            <path d="M84 252h92" stroke="#456872" strokeWidth="1.5" strokeOpacity="0.22" />
          </g>
        )}
      </svg>

      {/* Interactive Anatomical Zone Hitboxes Layered Over CG */}
      {hotspots.map((spot) => {
        const active = selectedZone === spot.id;
        const hiddenUnderTowel = cover === 'towel' && spot.id === 'hand_work';
        if (hiddenUnderTowel) return null;

        return (
          <button
            key={`${spot.pose}-${spot.id}`}
            type="button"
            onClick={() => onSelectZone(spot.id)}
            style={{ left: `${spot.xPct}%`, top: `${spot.yPct}%` }}
            className={`absolute -translate-x-1/2 -translate-y-1/2 px-3 py-1 rounded-full text-[11px] font-bold border shadow-md cursor-pointer transition-all ${
              active ? 'scale-110 z-20' : 'hover:scale-105 z-10'
            }`}
          >
            <span
              className="absolute inset-0 rounded-full -z-10"
              style={{
                backgroundColor: active
                  ? spot.intimateZone && defenseLocked
                    ? 'var(--nagi-alert)'
                    : 'var(--nagi-accent)'
                  : 'rgba(255,255,255,0.88)',
                border: active ? '1.5px solid #FFFFFF' : '1px solid rgba(69,104,114,0.28)',
              }}
            />
            <span style={{ color: active ? '#FFFFFF' : 'var(--nagi-ink)' }}>
              {spot.label}
              {spot.intimateZone && defenseLocked ? ' !' : ''}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/**
 * Phase 3 Interactive Body CG Session Stage (`src/ui/session/InteractiveSessionStage.tsx`).
 * Supports `front/back` × `towel/no_towel` states, zone hitbox actions, implements & boundary reading.
 */
export function InteractiveSessionStage({
  state,
  session,
  registries,
  onDispatch,
}: {
  state: GameState;
  session: ActiveSessionState;
  registries: RegistryBundle;
  onDispatch: (action: GameAction) => void;
}): ReactElement {
  const [pose, setPose] = useState<BodyPose>('back');
  const [cover, setCover] = useState<TowelCover>('towel');
  const [selectedZone, setSelectedZone] = useState<BodyZoneKey>('back_waist');
  const [armedImplementId, setArmedImplementId] = useState<string | undefined>(undefined);

  const bgUrl = getVnCyclesBgPlaceholderUrl('spa_hq', 'raw');
  const slot =
    session.npcType === 'supporting' ? DEBUG_PLACEHOLDER_SLOTS[2] : DEBUG_PLACEHOLDER_SLOTS[0];

  // Lightweight Type-2 Supporting Client Vignette
  if (session.npcType === 'supporting') {
    return (
      <div className="relative w-full h-full overflow-hidden">
        <img src={bgUrl} alt="包廂調理" className="w-full h-full object-cover" />
        <div
          className="absolute inset-0"
          style={{ background: 'linear-gradient(180deg, rgba(24,34,50,0.12) 0%, rgba(24,34,50,0.45) 100%)' }}
        />

        <div className="absolute inset-x-0 bottom-36 flex justify-center pointer-events-none">
          <img src={slot.tachiUrl} alt={slot.displayName} className="h-[360px] w-auto object-contain drop-shadow-xl" />
        </div>

        <GlassPanel strong className="absolute bottom-3 left-3 right-3 z-20 p-4 space-y-3 shadow-2xl">
          <div className="flex items-center justify-between">
            <span className="text-[15px] font-bold" style={{ color: 'var(--nagi-ink)' }}>
              {slot.displayName} · 預約調理結算
            </span>
            <span
              className="px-2.5 py-0.5 rounded-full text-[11px] font-bold"
              style={{ backgroundColor: 'var(--nagi-card-mint)', color: 'var(--nagi-positive)' }}
            >
              基礎療程
            </span>
          </div>
          <p className="text-[13px] m-0" style={{ color: 'var(--nagi-ink-secondary)' }}>
            完成常客身體放鬆調理，選擇本次應對步調：
          </p>
          <div className="grid grid-cols-2 gap-2">
            <BrightButton
              variant="primary"
              className="py-2.5"
              onClick={() => onDispatch({ type: 'FINISH_VIGNETTE_SESSION', tipChoice: 'attentive' })}
            >
              細心加壓 (+小費)
            </BrightButton>
            <BrightButton
              variant="soft"
              className="py-2.5"
              onClick={() => onDispatch({ type: 'FINISH_VIGNETTE_SESSION', tipChoice: 'standard' })}
            >
              標準流程
            </BrightButton>
          </div>
        </GlassPanel>
      </div>
    );
  }

  // Type-1 Investigative Interactive Body-CG Stage
  const cgOverrideUrl = getSessionBodyCgUrl(slot.slotKey, pose, cover);
  const unlockedSet = new Set(state.salon.unlockedTreatmentFamilies);
  const ownedImplements = registries.gameplay.items.catalog.filter(
    (it) => it.category === 'implement' && (state.inventory[it.id] ?? 0) > 0
  );

  const activeHotspot =
    ZONE_HOTSPOTS.find((h) => h.pose === pose && h.id === selectedZone) ??
    ZONE_HOTSPOTS.find((h) => h.pose === pose)!;

  const zoneTags = new Set(activeHotspot.tags);
  const matchingActions: SessionActionDef[] = registries.gameplay.sessionMechanics.actions.filter(
    (act) =>
      unlockedSet.has(act.familyId) &&
      act.tags.some((t) => zoneTags.has(t))
  );

  const arousalPct = Math.min(100, Math.round((session.arousal / Math.max(1, session.enduranceCap + 2)) * 100));
  const cueLine =
    REACTION_CUE_TEXT[session.lastReactionCue] ?? '細心觀察對方的呼吸與身體反應。';

  return (
    <div className="relative w-full h-full overflow-hidden flex flex-col justify-between p-3">
      {/* Cycles Treatment Room Atmosphere */}
      <img
        src={bgUrl}
        alt="包廂調理場景"
        className="absolute inset-0 w-full h-full object-cover"
        style={{ filter: 'blur(3px) brightness(0.96)' }}
      />
      <div
        className="absolute inset-0"
        style={{
          background:
            'linear-gradient(180deg, rgba(242,247,248,0.68) 0%, rgba(236,243,246,0.42) 55%, rgba(235,242,245,0.78) 100%)',
        }}
      />

      {/* 1. TOP READING HUD (Turns, Defense dots, Oil/Edge tags, Blurred Heat Bar) */}
      <GlassPanel strong className="relative z-20 p-2.5 space-y-2 shadow-md">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <CharacterHeadAvatar
              src={slot.tachiUrl}
              alt={slot.displayName}
              size={32}
              className="shrink-0"
            />
            <div className="min-w-0">
              <div className="text-[13px] font-bold truncate" style={{ color: 'var(--nagi-ink)' }}>
                {slot.displayName} · 回合 {session.turn}/{session.maxTurns}
              </div>
              <div className="flex items-center gap-1.5 mt-0.5">
                <span className="text-[10px] font-semibold" style={{ color: 'var(--nagi-ink-muted)' }}>
                  防備
                </span>
                {[0, 1, 2].map((di) => (
                  <span
                    key={di}
                    className="w-2 h-2 rounded-full"
                    style={{
                      backgroundColor: di < session.defense ? 'var(--nagi-warm)' : 'var(--nagi-positive)',
                    }}
                  />
                ))}
                {session.hasOil && (
                  <span className="px-1.5 py-0.2 rounded text-[10px] font-bold bg-amber-100 text-amber-800">
                    潤滑
                  </span>
                )}
                {session.hasEdge && (
                  <span className="px-1.5 py-0.2 rounded text-[10px] font-bold bg-rose-100 text-rose-800">
                    寸止
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* 4-State Pose x Towel Sliding Controls */}
          <div className="flex items-center gap-1.5 shrink-0">
            <SlidingSegmentedTabs
              size="sm"
              tabs={[
                { id: 'back', label: '背面' },
                { id: 'front', label: '正面' },
              ]}
              active={pose}
              onChange={(nextPose) => {
                setPose(nextPose);
                setSelectedZone(nextPose === 'back' ? 'back_waist' : 'chest_point');
              }}
            />
            <SlidingSegmentedTabs
              size="sm"
              tabs={[
                { id: 'towel', label: '覆巾' },
                { id: 'no_towel', label: '褪巾' },
              ]}
              active={cover}
              onChange={setCover}
              pillBackground={
                cover === 'no_towel' && session.defense > 0
                  ? 'linear-gradient(135deg, #EA8691 0%, #CC6370 100%)'
                  : 'linear-gradient(135deg, #6DC7D8 0%, #4D9FB4 100%)'
              }
            />
          </div>
        </div>

        {/* Subtle Heat Gauge (Ceiling Intentionally Masked) */}
        <div className="h-1.5 rounded-full bg-slate-900/10 overflow-hidden">
          <div
            className="h-full rounded-full transition-all duration-300"
            style={{
              width: `${Math.max(8, arousalPct)}%`,
              background: 'linear-gradient(90deg, var(--nagi-accent) 0%, var(--nagi-warm) 65%, var(--nagi-alert) 100%)',
            }}
          />
        </div>
      </GlassPanel>

      {/* 2. CENTER INTERACTIVE BODY CG STAGE */}
      <div className="relative z-10 flex-1 min-h-0 flex items-center justify-center py-1">
        {cgOverrideUrl ? (
          <img src={cgOverrideUrl} alt="Body CG" className="max-h-full w-auto object-contain" />
        ) : (
          <VectorBodyCgIllustration
            pose={pose}
            cover={cover}
            selectedZone={activeHotspot.id}
            defenseLocked={session.defense > 0}
            onSelectZone={setSelectedZone}
          />
        )}
      </div>

      {/* 3. BOTTOM REACTION CUE + SELECTED ZONE ACTION PILLS + IMPLEMENT BAR */}
      <GlassPanel strong className="relative z-20 p-3 space-y-2.5 shadow-xl">
        <div className="text-[12px] font-medium leading-snug" style={{ color: 'var(--nagi-ink-secondary)' }}>
          {cueLine}
        </div>

        {/* Action Buttons for Currently Selected Body Zone */}
        <div className="flex flex-wrap gap-1.5">
          {matchingActions.length > 0 ? (
            matchingActions.map((act) => (
              <BrightButton
                key={act.id}
                variant={act.tier === 'intimate' ? 'amber' : 'primary'}
                className="flex-1 py-2 text-[12px]"
                onClick={() =>
                  onDispatch({
                    type: 'PLAY_SESSION_ACTION',
                    actionId: act.id,
                    implementItemId: armedImplementId,
                  })
                }
              >
                <span>{act.label}</span>
                <span className="text-[10px] opacity-80">
                  {act.tier === 'intimate' ? '親密' : '基礎'}
                </span>
              </BrightButton>
            ))
          ) : (
            <span className="text-[11px]" style={{ color: 'var(--nagi-ink-muted)' }}>
              需先解鎖對應療程包廂
            </span>
          )}
        </div>

        {/* inZOI Quick-Pick Implement Strip */}
        {ownedImplements.length > 0 && (
          <div className="pt-1.5 border-t border-slate-900/8">
            <InzoiQuickItemStrip
              items={ownedImplements}
              armedIds={armedImplementId ? [armedImplementId] : []}
              getCountBadge={(imp) => `×${state.inventory[imp.id] ?? 0}`}
              onSelectOrToggle={(imp) =>
                setArmedImplementId(armedImplementId === imp.id ? undefined : imp.id)
              }
            />
          </div>
        )}
      </GlassPanel>
    </div>
  );
}

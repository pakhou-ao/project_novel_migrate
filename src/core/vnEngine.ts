import { applyPervasiveMicroShift } from './relationships.ts';
import { createRng } from './rng.ts';
import {
  grantStatXp,
  resolveItemBoostDieKind,
  rollSocialCheck,
  type BoostDieKind,
  type SocialCheckResult,
} from './socialCheck.ts';
import type { GameAction, GameState, RegistryBundle, SocialDifficulty } from './types.ts';

export type VnDispatchActionType =
  | 'SETTLE_LOFT_AND_INSPECT_HQ'
  | 'CHAT_WITH_NPC'
  | 'START_AGENCY_INTERVIEW_TOUR'
  | 'INTERVIEW_FOR_CAREER';

export type VnInteractionCategory = 'chat' | 'mingle' | 'joint_event' | 'session';

export interface VnVoiceCueDef {
  clipId?: string;
  textSpan?: string;
  emotion?: string;
}

export interface VnChoiceDef {
  label: string;
  nextNodeId: string;
  durationMinutes?: number;
  interactionCategory?: VnInteractionCategory;
  actionType?: VnDispatchActionType;
  careerId?: string;
  chatDepth?: 'quick' | 'coffee';
  chatTone?: 'warm' | 'professional' | 'teasing';
  microShift?: Record<string, number>;
}

export interface VnNodeDef {
  id: string;
  kind: 'line' | 'choice' | 'dice_check' | 'end';
  speaker: string;
  text: string;
  nextNodeId?: string;
  choices?: VnChoiceDef[];
  durationMinutes?: number;
  interactionCategory?: VnInteractionCategory;
  stat?: 'tech' | 'talk' | 'dom';
  difficulty?: SocialDifficulty;
  checkLabel?: string;
  critNodeId?: string;
  passNodeId?: string;
  failNodeId?: string;
  bodyVariants?: Partial<Record<string, string>>;
  voiceCue?: VnVoiceCueDef;
  actionType?: VnDispatchActionType;
  careerId?: string;
  chatDepth?: 'quick' | 'coffee';
  chatTone?: 'warm' | 'professional' | 'teasing';
  microShift?: Record<string, number>;
}

export interface VnScriptDef {
  id: string;
  title: string;
  entryNodeId: string;
  nodes: Record<string, VnNodeDef>;
}

export interface VnScriptsRegistry {
  schemaVersion: number;
  scripts: Record<string, VnScriptDef>;
}

export interface ActiveVnRuntimeState {
  scriptId: string;
  currentNodeId: string;
  contextNpcId: string | null;
  contextNpcDisplayName: string;
  contextSlotKey: 'ph_slot_1' | 'ph_slot_2' | 'ph_slot_3';
  lastDiceResult: SocialCheckResult | null;
  pendingDispatchAction: GameAction | null;
  completed: boolean;
}

export function startVnScript(
  scriptId: string,
  scriptsReg: VnScriptsRegistry,
  opts?: {
    npcId?: string | null;
    npcDisplayName?: string;
    slotKey?: 'ph_slot_1' | 'ph_slot_2' | 'ph_slot_3';
  }
): ActiveVnRuntimeState {
  const script = scriptsReg.scripts[scriptId];
  if (!script) {
    throw new Error(`Unknown VN script '${scriptId}'`);
  }
  return {
    scriptId,
    currentNodeId: script.entryNodeId,
    contextNpcId: opts?.npcId ?? null,
    contextNpcDisplayName: opts?.npcDisplayName ?? '來客',
    contextSlotKey: opts?.slotKey ?? 'ph_slot_1',
    lastDiceResult: null,
    pendingDispatchAction: null,
    completed: false,
  };
}

export function getCurrentVnNode(
  vnState: ActiveVnRuntimeState,
  scriptsReg: VnScriptsRegistry
): VnNodeDef | null {
  const script = scriptsReg.scripts[vnState.scriptId];
  return script?.nodes[vnState.currentNodeId] ?? null;
}

export function formatVnText(raw: string, vnState: ActiveVnRuntimeState): string {
  return raw.replace(/\{npcName\}/g, vnState.contextNpcDisplayName);
}

export function resolveVnNodeText(
  node: VnNodeDef,
  vnState: ActiveVnRuntimeState,
  currentBodyId?: string
): string {
  const chosen = (currentBodyId && node.bodyVariants?.[currentBodyId]) || node.text;
  return formatVnText(chosen, vnState);
}

function buildPendingActionFromNode(
  actionType: VnDispatchActionType | undefined,
  vnState: ActiveVnRuntimeState,
  depth?: 'quick' | 'coffee',
  tone?: 'warm' | 'professional' | 'teasing',
  careerId?: string
): GameAction | null {
  if (actionType === 'SETTLE_LOFT_AND_INSPECT_HQ') {
    return { type: 'SETTLE_LOFT_AND_INSPECT_HQ' };
  }
  if (actionType === 'START_AGENCY_INTERVIEW_TOUR') {
    return { type: 'START_AGENCY_INTERVIEW_TOUR' };
  }
  if (actionType === 'INTERVIEW_FOR_CAREER' && careerId) {
    return { type: 'INTERVIEW_FOR_CAREER', careerId };
  }
  if (actionType === 'CHAT_WITH_NPC' && vnState.contextNpcId) {
    return {
      type: 'CHAT_WITH_NPC',
      npcId: vnState.contextNpcId,
      depth: depth ?? 'quick',
      tone: tone ?? 'warm',
    };
  }
  return null;
}

export function advanceVnLine(
  vnState: ActiveVnRuntimeState,
  scriptsReg: VnScriptsRegistry
): ActiveVnRuntimeState {
  const node = getCurrentVnNode(vnState, scriptsReg);
  if (!node) return { ...vnState, completed: true };
  if (node.kind === 'end') {
    return { ...vnState, completed: true };
  }
  if (node.kind === 'line' && node.nextNodeId) {
    return {
      ...vnState,
      currentNodeId: node.nextNodeId,
      pendingDispatchAction: null,
    };
  }
  return vnState;
}

export function chooseVnOption(
  vnState: ActiveVnRuntimeState,
  choiceIdx: number,
  gameState: GameState,
  registries: RegistryBundle,
  scriptsReg: VnScriptsRegistry
): { nextVn: ActiveVnRuntimeState; nextGameState: GameState; dispatchedAction: GameAction | null } {
  const node = getCurrentVnNode(vnState, scriptsReg);
  if (!node || node.kind !== 'choice' || !node.choices?.[choiceIdx]) {
    return { nextVn: vnState, nextGameState: gameState, dispatchedAction: null };
  }

  const choice = node.choices[choiceIdx];
  let nextGame = gameState;

  if (choice.microShift && vnState.contextNpcId && gameState.npcs[vnState.contextNpcId]) {
    nextGame = structuredClone(gameState);
    const npcTarget = nextGame.npcs[vnState.contextNpcId];
    if (npcTarget) {
      const shifted = applyPervasiveMicroShift(
        npcTarget,
        choice.microShift,
        choice.interactionCategory ?? node.interactionCategory ?? 'chat',
        registries.gameplay.relationships
      );
      nextGame.metrics.totalSliderMicroShifts += shifted;
    }
  }

  const targetNode = scriptsReg.scripts[vnState.scriptId]?.nodes[choice.nextNodeId];
  const pendingAction =
    buildPendingActionFromNode(
      choice.actionType,
      vnState,
      choice.chatDepth,
      choice.chatTone,
      choice.careerId
    ) ??
    buildPendingActionFromNode(
      targetNode?.actionType,
      vnState,
      targetNode?.chatDepth,
      targetNode?.chatTone,
      targetNode?.careerId
    );

  return {
    nextVn: {
      ...vnState,
      currentNodeId: choice.nextNodeId,
      pendingDispatchAction: pendingAction,
    },
    nextGameState: nextGame,
    dispatchedAction: pendingAction,
  };
}

export function rollVnDiceCheck(
  vnState: ActiveVnRuntimeState,
  gameState: GameState,
  registries: RegistryBundle,
  scriptsReg: VnScriptsRegistry,
  saltOrOpts: number | string | { salt?: number; boostItemId?: string } = 0,
  boostItemIdArg?: string
): { nextVn: ActiveVnRuntimeState; nextGameState: GameState; result: SocialCheckResult; dispatchedAction: GameAction | null } {
  const node = getCurrentVnNode(vnState, scriptsReg);
  if (!node || node.kind !== 'dice_check') {
    throw new Error(`Current VN node '${vnState.currentNodeId}' is not a dice_check.`);
  }

  let salt = 0;
  let boostItemId = boostItemIdArg;
  if (typeof saltOrOpts === 'number') {
    salt = saltOrOpts;
  } else if (typeof saltOrOpts === 'string') {
    boostItemId = saltOrOpts;
  } else if (saltOrOpts && typeof saltOrOpts === 'object') {
    salt = saltOrOpts.salt ?? 0;
    boostItemId = saltOrOpts.boostItemId ?? boostItemIdArg;
  }

  let nextGame = gameState;
  let cloned = false;
  const ensureCloned = (): GameState => {
    if (!cloned) {
      nextGame = structuredClone(gameState);
      cloned = true;
    }
    return nextGame;
  };

  let boostDieKind: BoostDieKind | null = null;
  if (boostItemId && (gameState.inventory[boostItemId] ?? 0) > 0) {
    const itemDef = registries.gameplay.items.catalog.find((it) => it.id === boostItemId);
    boostDieKind = resolveItemBoostDieKind(itemDef);
    if (boostDieKind) {
      const targetState = ensureCloned();
      targetState.inventory[boostItemId] = Math.max(0, (targetState.inventory[boostItemId] ?? 0) - 1);
    }
  }

  const statKey = node.stat ?? 'talk';
  const statRank = nextGame.protagonistStats[statKey]?.rank ?? 1;
  const moodBonus = nextGame.needs.activeMoodlets.reduce(
    (sum, m) => sum + (m.checkBonusDelta ?? 0) + (m.statBonus?.[statKey] ?? 0),
    0
  );
  const rng = createRng((nextGame.rngState ^ (nextGame.worldMinutes * 2654435761) ^ salt) >>> 0);
  const result = rollSocialCheck(
    rng,
    statRank,
    moodBonus,
    node.difficulty ?? 'normal',
    registries.gameplay.socialCheck,
    boostDieKind,
    nextGame.clock.elapsedDays
  );

  const nextNodeId =
    result.outcome === 'crit'
      ? node.critNodeId ?? node.passNodeId ?? node.nextNodeId ?? node.id
      : result.outcome === 'fail'
        ? node.failNodeId ?? node.nextNodeId ?? node.id
        : node.passNodeId ?? node.nextNodeId ?? node.id;
  const targetNode = scriptsReg.scripts[vnState.scriptId]?.nodes[nextNodeId];

  if (result.outcome !== 'fail') {
    const targetState = ensureCloned();
    grantStatXp(
      targetState.protagonistStats,
      statKey,
      result.outcome === 'crit' ? 2 : 1,
      registries.gameplay.socialCheck
    );
  }

  if (targetNode?.microShift && vnState.contextNpcId && nextGame.npcs[vnState.contextNpcId]) {
    const targetState = ensureCloned();
    const npcTarget = targetState.npcs[vnState.contextNpcId];
    if (npcTarget) {
      const shifted = applyPervasiveMicroShift(
        npcTarget,
        targetNode.microShift,
        targetNode.interactionCategory ?? node.interactionCategory ?? 'chat',
        registries.gameplay.relationships
      );
      targetState.metrics.totalSliderMicroShifts += shifted;
    }
  }

  const pendingAction = buildPendingActionFromNode(
    targetNode?.actionType,
    vnState,
    targetNode?.chatDepth,
    targetNode?.chatTone,
    targetNode?.careerId
  );

  return {
    nextVn: {
      ...vnState,
      currentNodeId: nextNodeId,
      lastDiceResult: result,
      pendingDispatchAction: pendingAction,
    },
    nextGameState: nextGame,
    result,
    dispatchedAction: pendingAction,
  };
}

/**
 * Dual-Layer Character Memory (`RawMemoryEntry` Ledger + Deterministic Light-Novel `playerDigest`).
 * - Pure, spoiler-free, zero-LLM deterministic synthesizer for Phase A/B chat prompts.
 */

export type MemoryEntryKind =
  | 'session'
  | 'gift'
  | 'chat'
  | 'free_chat'
  | 'booking'
  | 'encounter';

export type MemorySentiment = 'warm' | 'playful' | 'guarded' | 'neutral';

export interface RawMemoryEntry {
  id: string;
  worldMinutes: number;
  dateKey: string;
  kind: MemoryEntryKind;
  venueId?: string;
  tags?: string[];
  summary: string;
  sentiment?: MemorySentiment;
}

export interface CharacterMemoryState {
  npcId: string;
  rawLedger: RawMemoryEntry[];
  playerDigest: string[];
  lastSynthesizedAtMin: number;
}

const MAX_LEDGER_DEFAULT = 48;
const MAX_DIGEST_BULLETS = 6;

const VENUE_IMPRESSION_LABELS: Readonly<Record<string, string>> = {
  spa_hq: '在沙龍本店度過安靜時光',
  ginza_boss_loft: '在閣樓空間聊過近況',
  canal_sento: '在運河錢湯碰面吹風',
  roastery_cafe: '在烘豆咖啡館順道小坐',
  aroma_boutique: '在香氛選物店挑過氣味',
  shibuya_gym: '在運動場館聊起體能調整',
  ginza_lounge: '在微醺酒廊聽過幾句心事',
  rural_shrine_stairs: '在山麓神社石階附近偶遇',
};

export function createInitialCharacterMemory(npcId: string): CharacterMemoryState {
  return {
    npcId,
    rawLedger: [],
    playerDigest: [],
    lastSynthesizedAtMin: 0,
  };
}

function sanitizeDigestPhrase(text: string): string {
  return text
    .replace(/[「」『』"']/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 28);
}

/**
 * Compresses repetitive ledger entries into natural Japanese-light-novel impression phrases.
 * Spoiler-free, deterministic, and strictly capped at 6 concise bullets.
 */
export function synthesizePlayerDigest(rawLedger: readonly RawMemoryEntry[]): string[] {
  if (rawLedger.length === 0) return [];

  const countsByKind: Record<MemoryEntryKind, number> = {
    session: 0,
    gift: 0,
    chat: 0,
    free_chat: 0,
    booking: 0,
    encounter: 0,
  };
  const sentimentCounts: Record<MemorySentiment, number> = {
    warm: 0,
    playful: 0,
    guarded: 0,
    neutral: 0,
  };
  const venueCounts = new Map<string, number>();
  const tagCounts = new Map<string, number>();

  for (const entry of rawLedger) {
    countsByKind[entry.kind] = (countsByKind[entry.kind] ?? 0) + 1;
    const sent = entry.sentiment ?? 'neutral';
    sentimentCounts[sent] = (sentimentCounts[sent] ?? 0) + 1;
    if (entry.venueId) {
      venueCounts.set(entry.venueId, (venueCounts.get(entry.venueId) ?? 0) + 1);
    }
    if (Array.isArray(entry.tags)) {
      for (const t of entry.tags) {
        const cleanTag = sanitizeDigestPhrase(t);
        if (cleanTag) tagCounts.set(cleanTag, (tagCounts.get(cleanTag) ?? 0) + 1);
      }
    }
  }

  const bullets: string[] = [];
  const pushUnique = (phrase: string) => {
    const clean = sanitizeDigestPhrase(phrase);
    if (!clean || bullets.includes(clean) || bullets.length >= MAX_DIGEST_BULLETS) return;
    bullets.push(clean);
  };

  if (countsByKind.session >= 3) {
    pushUnique('來店調理過好幾回，對彼此的呼吸節奏相當熟悉');
  } else if (countsByKind.session >= 1) {
    pushUnique('曾預約過店內調理，對店裡的安靜氛圍印象不錯');
  }

  if (countsByKind.free_chat >= 2 || countsByKind.chat >= 3) {
    pushUnique('偶爾會在手機訊息裡順口聊起日常瑣事');
  } else if (countsByKind.free_chat === 1 || countsByKind.chat >= 1) {
    pushUnique('私訊回覆不算頻繁，但語氣還算坦率自然');
  }

  if (countsByKind.gift >= 2) {
    pushUnique('收過幾樣很合心意的小禮物，記在心裡');
  } else if (countsByKind.gift === 1) {
    pushUnique('曾收過對方細心挑選的小心意');
  }

  if (sentimentCounts.warm >= 2) {
    pushUnique('相處時的距離感比初見面時柔和許多');
  } else if (sentimentCounts.playful >= 2) {
    pushUnique('對話間偶爾會帶點輕鬆的玩笑與默契');
  } else if (sentimentCounts.guarded >= 2 && sentimentCounts.warm === 0) {
    pushUnique('目前仍保持著客氣而禮貌的試探距離');
  }

  let topVenue: string | null = null;
  let topVenueCount = 0;
  for (const [vid, cnt] of venueCounts.entries()) {
    if (cnt > topVenueCount) {
      topVenue = vid;
      topVenueCount = cnt;
    }
  }
  if (topVenue && VENUE_IMPRESSION_LABELS[topVenue]) {
    pushUnique(VENUE_IMPRESSION_LABELS[topVenue]);
  }

  let topTag: string | null = null;
  let topTagCount = 0;
  for (const [tag, cnt] of tagCounts.entries()) {
    if (cnt > topTagCount) {
      topTag = tag;
      topTagCount = cnt;
    }
  }
  if (topTag && topTagCount >= 2) {
    pushUnique(`最近話題常繞著「${topTag}」轉`.replace(/[「」]/g, ''));
  }

  // Fill remaining slots (up to 6) with most recent distinct concise ledger summaries
  for (let i = rawLedger.length - 1; i >= 0 && bullets.length < MAX_DIGEST_BULLETS; i -= 1) {
    const s = sanitizeDigestPhrase(rawLedger[i].summary);
    if (s && !bullets.some((b) => b === s || b.includes(s))) {
      pushUnique(s);
    }
  }

  return bullets.slice(0, MAX_DIGEST_BULLETS);
}

/**
 * Appends a raw memory entry (deduplicating identical IDs) and refreshes `playerDigest`.
 */
export function appendMemoryLedger(
  memory: CharacterMemoryState | undefined,
  entry: RawMemoryEntry,
  maxEntries = MAX_LEDGER_DEFAULT
): CharacterMemoryState {
  const base = memory ?? createInitialCharacterMemory(entry.id.split(':')[0] || 'npc');
  const filtered = base.rawLedger.filter((item) => item.id !== entry.id);
  const cap = Math.max(6, maxEntries);
  const nextLedger = [...filtered, entry].slice(-cap);
  return {
    npcId: base.npcId,
    rawLedger: nextLedger,
    playerDigest: synthesizePlayerDigest(nextLedger),
    lastSynthesizedAtMin: entry.worldMinutes,
  };
}

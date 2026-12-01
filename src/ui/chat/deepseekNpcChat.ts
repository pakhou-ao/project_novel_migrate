export interface NpcChatHistoryItem {
  sender: 'player' | 'npc';
  text: string;
}

export interface NpcShortChatResult {
  ok: boolean;
  reply: string;
  viaLlm: boolean;
}

export interface NpcShortChatRequest {
  npcId?: string;
  npcName: string;
  roleLabel?: string;
  relationshipLabel?: string;
  moodHint?: string;
  playerDigest?: readonly string[];
  turnIndex?: number;
  maxTurns?: number;
  venueName?: string;
  mode?: 'in_person' | 'phone_text';
  history: readonly NpcChatHistoryItem[];
  userMessage: string;
  fallbackReply?: string;
}

/**
 * Deterministic, character-flavored SFW offline fallback reply when DeepSeek key or proxy is unavailable.
 */
export function buildOfflineCharacterFallbackReply({
  npcId = '',
  npcName,
  relationshipLabel = '熟客',
  moodHint = '平穩放鬆',
  turnIndex = 1,
  maxTurns = 10,
  userMessage,
  fallbackReply,
}: Pick<
  NpcShortChatRequest,
  'npcId' | 'npcName' | 'relationshipLabel' | 'moodHint' | 'turnIndex' | 'maxTurns' | 'userMessage' | 'fallbackReply'
>): string {
  if (fallbackReply && fallbackReply.trim()) {
    return fallbackReply.trim();
  }

  const msg = userMessage.trim();
  const isClosing = maxTurns > 0 && turnIndex >= maxTurns;
  if (isClosing) {
    if (npcId.includes('slot_2') || npcName.includes('蓮司')) {
      return '時間也差不多了，先忙你的吧，下次見面再細聊。';
    }
    if (npcId.includes('slot_3') || npcName.includes('健二')) {
      return '聊得挺順的，今天就先到這，有空再約去吹風。';
    }
    return '今天跟你聊完輕鬆不少，那我先去忙一下，回頭見。';
  }

  if (/累|忙|加班|工作|疲/.test(msg)) {
    return npcName.includes('蓮司')
      ? '最近案子確實有點趕，等這波結束我再去你那邊按一下。'
      : '辛苦了，別撐過頭，晚上記得早點泡個澡放鬆。';
  }
  if (/茶|喝|咖啡|吃|飯|酒/.test(msg)) {
    return npcName.includes('健二')
      ? '剛好我也想找點東西墊肚子，下次順路一起去喝一杯吧。'
      : '聽起來很不錯，下回有空的話我帶點小點心過去。';
  }
  if (/約|時段|時間|明天|週末|禮拜/.test(msg)) {
    return '我先記在行程裡，確定好空檔再傳訊息跟你敲時間。';
  }
  if (/謝|辛苦|讚|好/.test(msg)) {
    return relationshipLabel.includes('熟')
      ? '跟我不用這麼客氣啦，有什麼事直接傳訊息就好。'
      : '不會，能幫上一點忙我也滿開心的。';
  }

  const poolBySeed = [
    moodHint.includes('開心') || moodHint.includes('溫')
      ? '剛剛好我也正在滑手機，跟你聊幾句心情穩多了。'
      : '嗯嗯，我懂你的意思，這陣子步調慢一點其實比較舒服。',
    '哈哈，你這樣一講我倒是想到上次店裡那陣淡淡的精油味。',
    '沒事沒事，手邊事情告一段落我就比較有空回你了。',
    '說得也是，等天氣再涼一點，去街角散個步應該很不錯。',
  ];
  const hash = Array.from(`${npcId}:${npcName}:${msg}`).reduce(
    (acc, ch) => (acc * 31 + ch.charCodeAt(0)) >>> 0,
    turnIndex
  );
  return poolBySeed[hash % poolBySeed.length];
}

/**
 * Calls the local Vite dev-server DeepSeek proxy (`/__atlas_lab/npc-chat`) for real-time SFW short chat.
 * In production builds without local dev middleware, falls back cleanly to `/api/ai-gate` or deterministic offline reply.
 */
export async function requestNpcShortReply({
  npcId = 'npc_unknown',
  npcName,
  roleLabel = '熟客',
  relationshipLabel = '熟客',
  moodHint = '平穩放鬆',
  playerDigest = [],
  turnIndex = 1,
  maxTurns = 10,
  venueName = '凪 本店',
  mode = 'phone_text',
  history,
  userMessage,
  fallbackReply,
}: NpcShortChatRequest): Promise<NpcShortChatResult> {
  const offlineReply = buildOfflineCharacterFallbackReply({
    npcId,
    npcName,
    relationshipLabel,
    moodHint,
    turnIndex,
    maxTurns,
    userMessage,
    fallbackReply,
  });

  const endpoint = import.meta.env.DEV ? '/__atlas_lab/npc-chat' : '/api/ai-gate';
  const payload = import.meta.env.DEV
    ? {
        npcId,
        npcName,
        roleLabel,
        relationshipLabel,
        moodHint,
        playerDigest: playerDigest.slice(0, 6),
        turnIndex,
        maxTurns,
        venueName,
        mode,
        history: history.slice(-8),
        userMessage,
      }
    : {
        action: 'npc_chat',
        npcId,
        npcName,
        roleLabel,
        relationshipLabel,
        moodHint,
        playerDigest: playerDigest.slice(0, 6),
        turnIndex,
        maxTurns,
        venueName,
        mode,
        history: history.slice(-8),
        userMessage,
      };

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10500),
    });
    if (!res.ok) {
      return { ok: false, reply: offlineReply, viaLlm: false };
    }
    const data = (await res.json()) as { ok?: boolean; reply?: string; viaLlm?: boolean };
    const clean = typeof data.reply === 'string' ? data.reply.trim() : '';
    if (data.ok && clean) {
      return {
        ok: true,
        reply: clean,
        viaLlm: data.viaLlm !== false,
      };
    }
    return { ok: false, reply: offlineReply, viaLlm: false };
  } catch {
    return { ok: false, reply: offlineReply, viaLlm: false };
  }
}

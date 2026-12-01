export interface NpcChatHistoryItem {
  sender: 'player' | 'npc';
  text: string;
}

export interface NpcShortChatResult {
  ok: boolean;
  reply: string;
  viaLlm: boolean;
}

/**
 * Calls the local Vite dev-server DeepSeek proxy (`/__atlas_lab/npc-chat`) for real-time SFW short chat.
 * Falls back cleanly to a contextual in-character reply if running offline or without a key.
 */
export async function requestNpcShortReply({
  npcName,
  roleLabel = '熟客',
  venueName,
  mode,
  history,
  userMessage,
  fallbackReply,
}: {
  npcName: string;
  roleLabel?: string;
  venueName: string;
  mode: 'in_person' | 'phone_text';
  history: readonly NpcChatHistoryItem[];
  userMessage: string;
  fallbackReply: string;
}): Promise<NpcShortChatResult> {
  try {
    const res = await fetch('/__atlas_lab/npc-chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        npcName,
        roleLabel,
        venueName,
        mode,
        history: history.slice(-6),
        userMessage,
      }),
      signal: AbortSignal.timeout(10500),
    });
    if (!res.ok) {
      return { ok: false, reply: fallbackReply, viaLlm: false };
    }
    const data = (await res.json()) as { ok?: boolean; reply?: string };
    const clean = typeof data.reply === 'string' ? data.reply.trim() : '';
    if (data.ok && clean) {
      return { ok: true, reply: clean, viaLlm: true };
    }
    return { ok: false, reply: fallbackReply, viaLlm: false };
  } catch {
    return { ok: false, reply: fallbackReply, viaLlm: false };
  }
}

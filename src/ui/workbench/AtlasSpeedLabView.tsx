import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactElement,
} from 'react';
import { BrightButton, GlassPanel } from '../primitives/GlassPrimitives.tsx';
import { ChevronLeftIcon } from '../primitives/VectorIcons.tsx';

interface ChatModelOption {
  readonly id: string;
  readonly label: string;
}

interface ImageModelOption {
  readonly id: string;
  readonly label: string;
}

interface ChatMessageItem {
  readonly id: string;
  readonly role: 'user' | 'assistant';
  readonly text: string;
  readonly model?: string;
  readonly emotion?: string;
  readonly attitudeImpact?: string;
  readonly ttftMs?: number;
  readonly totalMs?: number;
  readonly tps?: number;
  readonly error?: string;
}

interface ChatBenchmarkPill {
  readonly id: string;
  readonly modelShort: string;
  readonly ttftMs: number | null;
  readonly totalMs: number;
  readonly tps: number | null;
  readonly mode: 'stream' | 'json';
}

interface ImageHistoryItem {
  readonly id: string;
  readonly model: string;
  readonly modelShort: string;
  readonly prompt: string;
  readonly imageUrl: string;
  readonly submitMs: number;
  readonly apiMs: number;
  readonly displayMs: number | null;
  readonly pollCount: number;
}

const CHAT_MODEL_PRESETS: readonly ChatModelOption[] = [
  { id: 'google:gemini-3.8-flash', label: 'Google 均衡 · Gemini 3.8 Flash' },
  { id: 'deepseek:deepseek-chat', label: 'DeepSeek 官方 · deepseek-chat' },
  { id: 'atlas:qwen/qwen3.6-35b-a3b', label: 'Atlas 極速 MoE · Qwen 3.6 35B-A3B' },
];

const IMAGE_MODEL_PRESETS: readonly ImageModelOption[] = [
  { id: 'atlas:bytedance/seedream-v5.5/edit', label: 'Atlas · Seedream 5.5 Edit · $0.016' },
  { id: 'google:gemini-3.1-flash-lite-image', label: 'Google 直連 · Gemini 3.1 Flash-Lite Image' },
];

interface DebugScenarioOption {
  readonly id: string;
  readonly label: string;
  readonly refLabels: readonly string[];
  readonly prompt: string;
}

const DEBUG_SCENARIOS: readonly DebugScenarioOption[] = [
  {
    id: 'mann_v4_spa_walkway',
    label: '實戰：Spa走道人偶v4',
    refLabels: ['背景', '3D導引', '角色A', '角色B'],
    prompt:
      "CRITICAL IMMUTABLE SCENE & FULL-BODY HEIGHT RULE: Use Image 1 (the quiet Japanese spa treatment room) as the 100% immutable background base. Keep every architectural element and piece of furniture in Image 1 — including the blinds window, left lantern side-table, wooden floorboards, right wall alcove, and especially the right-side massage bed — in their exact pixel positions and original proportions (do NOT move, resize, stretch, or duplicate the massage bed). Treat the two colored 3D geometric mannequins standing on the left open walkway in Image 2 ONLY as an invisible spatial pose, full-body height, eye-gaze, and volumetric placement guide.\nClean Dummy Replacement Rule: Completely replace both geometric mannequins in Image 2 with crisp, full-detail 2D anime characters matching Image 3 and Image 4 at their exact full-body standing heights, head-crown heights, and shoe positions on the floorboards. Render a 100% CLEAN illustration with ZERO cyan or amber-orange mannequin tint, ZERO 4-way wireframe lines, ZERO circular wrist spheres, ZERO boxy shoe blocks, and ZERO white borders.\nStyle Lock: Japanese 2D anime screenshot, crisp 2-value cel shading, smooth dark-charcoal/brown lineart, soft nighttime spa ambient lighting matching Image 1 (NO 3D render, NO plastic shine).\nWhite-Outlined Color-Coded Wrist -> Hand Ownership & Foot Refinement Rule: Every circular marker with a crisp WHITE OUTLINE in Image 2 marks a wrist anchor (手腕), and its INNER COLOR strictly tells which character owns that hand — synthesize refined five-fingered adult hands extending from those exact wrist positions matching the pose and owner:\n- WHITE-OUTLINED SKY-CYAN WRIST MARKERS belong exclusively to Takumi (replacing the sky-cyan mannequin on the right of the pair, Image 3): athletic tan adult man (tousled chestnut hair, amber-hazel eyes) in his casual open-collar blue-denim jacket over white tee and dark pants; his right hand (sky-cyan dot) reaches up beside his neck/nape with five articulated fingers lightly touching his neck/jaw, while his left arm hangs naturally at his left side (sky-cyan dot at hip level).\n- WHITE-OUTLINED TANGERINE-ORANGE WRIST MARKERS belong exclusively to Boss (replacing the tangerine-orange mannequin on the left of the pair, Image 4): adult man (dark-navy hair, teal eyes) in his tailored charcoal dress shirt, dark teal necktie, and dark dress trousers; turning his head slightly toward Takumi, his left hand (tangerine-orange dot) reaches across to rest five articulated fingers gently on Takumi's right shoulder, while his right hand (tangerine-orange dot) hangs relaxed at his right side.\n- Replace both sets of forward-pointing ±12° beveled shoe boxes cleanly with dark dress shoes (for Boss) and dark sneakers/boots (for Takumi) firmly planted flat on the wooden floorboards at those exact floor coordinates in the left walkway, completely clear of the massage bed on the right.",
  },
  {
    id: 'mann_v4_cafe_bar',
    label: '實戰：咖啡吧台人偶v4',
    refLabels: ['背景', '3D導引', '角色A', '角色B'],
    prompt:
      "CRITICAL IMMUTABLE SCENE & FULL-BODY HEIGHT RULE: Use Image 1 (the warm brick-walled espresso cafe at twilight) as the 100% immutable background base. Keep every architectural element and piece of furniture in Image 1 — including the brick walls, twilight window, pendant lamps, left round cafe table, espresso machine, right bar counter, and both wooden barstools — in their exact pixel positions and original sizes (do NOT move, resize, or alter any furniture). Treat the two colored 3D geometric mannequins in Image 2 ONLY as an invisible spatial pose, full-body height, eye-gaze, and volumetric placement guide.\nClean Dummy Replacement Rule: Completely replace both geometric mannequins in Image 2 with crisp, full-detail 2D anime characters matching Image 3 and Image 4 at their exact full-body standing heights, head-crown heights, and shoe positions on the floorboards. Render a 100% CLEAN illustration with ZERO cyan or amber-orange mannequin tint, ZERO 4-way wireframe lines, ZERO circular wrist spheres, ZERO boxy shoe blocks, and ZERO white borders.\nStyle Lock: Japanese 2D anime screenshot, crisp 2-value cel shading, smooth dark-charcoal/brown lineart, warm twilight cafe ambient lighting matching Image 1 (NO 3D render, NO plastic shine).\nWhite-Outlined Color-Coded Wrist -> Hand Ownership & Foot Refinement Rule: Every circular marker with a crisp WHITE OUTLINE in Image 2 marks a wrist anchor (手腕), and its INNER COLOR strictly tells which character owns that hand — synthesize refined five-fingered adult hands extending from those exact wrist positions matching the pose and owner:\n- WHITE-OUTLINED SKY-CYAN WRIST MARKERS belong exclusively to Baize (replacing the sky-cyan mannequin on the right of the pair in front of the bar counter, Image 3): slender fair-skinned adult man (parted indigo-black hair, silver half-rim glasses) wearing his crisp white dress shirt and dark tailored vest/trousers, leaning slightly forward with head angled down toward Boss; his right hand (sky-cyan dot on chest) rests cleanly over his own vest/lapel with five refined fingers, while his left arm hangs at his left side (sky-cyan dot).\n- WHITE-OUTLINED TANGERINE-ORANGE WRIST MARKERS belong exclusively to Boss (replacing the tangerine-orange mannequin on the left foreground beside the round table, Image 4): adult man (dark-navy hair, teal eyes) in his tailored charcoal dress shirt, dark teal necktie, and dark dress trousers, angled right toward Baize; his left hand (tangerine-orange dot gripping Baize's right elbow) wraps five natural fingers gently around Baize's right sleeve/forearm, while his right arm hangs relaxed at his side (tangerine-orange dot).\n- Replace both sets of forward-pointing ±12° beveled shoe boxes with tailored dark leather dress shoes firmly planted flat on the wooden floorboards at those exact positions and angles.",
  },
];

const CHAT_QUICK_PROMPTS: ReadonlyArray<{ label: string; text: string }> = [
  { label: '雨夜問候', text: '外頭雨下很大，你那邊還好嗎？要不要晚點再過來？' },
  { label: '臨時改期', text: '今天傍晚突然有急事，可以把時段往後延一小時嗎？' },
  { label: '曖昧試探', text: '你剛剛看我那一下是在笑什麼，說說看啊' },
  { label: '短句秒回', text: '到了，在門口等你' },
];

const IMAGE_QUICK_PROMPTS: ReadonlyArray<{ label: string; prompt: string }> = [
  {
    label: '雨夜街角咖啡',
    prompt:
      'Cozy rain-slicked Ginza side street corner cafe at dusk, warm amber window light reflecting on wet pavement, clean Japanese anime background illustration, bright atmospheric glass aesthetic',
  },
  {
    label: '暖光木質包廂',
    prompt:
      'Minimalist modern Japanese wellness salon private room interior, pale cedar wood, frosted shoji glass, soft daylight and warm indirect lamp glow, serene clean anime environment art',
  },
  {
    label: '吧台拿鐵特寫',
    prompt:
      'Overhead close-up of an iced matcha latte and ceramic cup on a clean light oak counter, soft morning sunlight shadows, crisp modern Japanese lifestyle illustration',
  },
  {
    label: 'Q版角色立牌',
    prompt:
      'Cute 2.5-head chibi cafe barista character holding a small tray with coffee, clean soft cel shading, pastel coastal teal apron, isolated on pure white background, crisp edges',
  },
];

function shortModelName(modelSpec: string, providerHint?: string): string {
  let prefix = '';
  let raw = modelSpec;
  if (raw.startsWith('google:')) {
    prefix = 'G·';
    raw = raw.slice(7);
  } else if (raw.startsWith('deepseek:')) {
    prefix = 'D·';
    raw = raw.slice(9);
  } else if (raw.startsWith('atlas:')) {
    prefix = 'A·';
    raw = raw.slice(6);
  } else if (providerHint === 'google') {
    prefix = 'G·';
  } else if (providerHint === 'deepseek') {
    prefix = 'D·';
  } else if (providerHint === 'atlas') {
    prefix = 'A·';
  }
  const clean = raw.replace(/\/text-to-image$/, '');
  const parts = clean.split('/');
  return `${prefix}${parts[parts.length - 1] || clean}`;
}

function getProviderFromSpec(modelSpec: string): 'google' | 'deepseek' | 'atlas' {
  const trimmed = modelSpec.trim();
  if (trimmed.startsWith('google:')) return 'google';
  if (trimmed.startsWith('deepseek:')) return 'deepseek';
  if (trimmed.startsWith('atlas:')) return 'atlas';
  if (!trimmed.includes('/') && trimmed.startsWith('deepseek-')) return 'deepseek';
  if (!trimmed.includes('/') && (trimmed.startsWith('gemini-') || trimmed.startsWith('nano-banana'))) {
    return 'google';
  }
  return 'atlas';
}

function estimateTokens(text: string): number {
  if (!text) return 0;
  let cjk = 0;
  let other = 0;
  for (const ch of text) {
    const code = ch.charCodeAt(0);
    if (code >= 0x4e00 && code <= 0x9fff) cjk += 1;
    else other += 1;
  }
  return Math.max(1, Math.round(cjk * 1.15 + other / 3.8));
}

function parseJsonReply(rawText: string): {
  reply: string;
  emotion?: string;
  attitudeImpact?: string;
} {
  const trimmed = rawText
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  try {
    const parsed = JSON.parse(trimmed) as Record<string, unknown>;
    if (typeof parsed.reply === 'string' && parsed.reply.trim()) {
      return {
        reply: parsed.reply.trim(),
        emotion: typeof parsed.emotion === 'string' ? parsed.emotion : undefined,
        attitudeImpact:
          typeof parsed.attitudeImpact === 'string' ? parsed.attitudeImpact : undefined,
      };
    }
  } catch {
    // Fallback to raw text if model did not strictly emit JSON
  }
  return { reply: rawText.trim() };
}

function buildNpcMessages(
  history: readonly ChatMessageItem[],
  userText: string,
  mode: 'stream' | 'json'
): Array<{ role: 'system' | 'user' | 'assistant'; content: string }> {
  const systemPersona =
    '你是東京銀座預約制療癒沙龍「凪」的同行夥伴。說話自然口語、簡短有溫度，絕不使用書面引號「」，也絕不出現 AI 客服腔調或系統解釋。每次回覆 1 到 3 句繁體中文日常傳訊短句。';

  const recent = history
    .filter((m) => !m.error && m.text.trim().length > 0)
    .slice(-8)
    .map((m) => ({
      role: m.role,
      content: m.text,
    }));

  const anchor =
    mode === 'json'
      ? '【即時狀態錨點】現在為微雨傍晚，好感階段為熟識微曖昧。請嚴格只輸出一段合法 JSON，不要 markdown 框線：{"reply":"口語回覆(禁用引號)","emotion":"calm|smile|teasing|shy|concerned","attitudeImpact":"warm_pull|playful_push|subtle_distance|reassure"}'
      : '【即時狀態錨點】現在為微雨傍晚，熟識微曖昧語氣。直接輸出真人手機傳訊短句，禁用「」引號，最多 2 到 3 句。';

  return [
    { role: 'system', content: systemPersona },
    ...recent,
    { role: 'system', content: anchor },
    { role: 'user', content: userText },
  ];
}

export function AtlasSpeedLabView({
  onBackToWorkbench,
}: {
  onBackToWorkbench: () => void;
}): ReactElement {
  const [hasAtlasKey, setHasAtlasKey] = useState<boolean>(false);
  const [hasGeminiKey, setHasGeminiKey] = useState<boolean>(false);
  const [hasDeepseekKey, setHasDeepseekKey] = useState<boolean>(false);
  const [atlasOverride, setAtlasOverride] = useState<string>('');
  const [geminiOverride, setGeminiOverride] = useState<string>('');
  const [deepseekOverride, setDeepseekOverride] = useState<string>('');
  const [keyPopoverOpen, setKeyPopoverOpen] = useState<boolean>(false);
  const [savedRunsCount, setSavedRunsCount] = useState<number>(0);

  // Chat bench state
  const [chatModel, setChatModel] = useState<string>(CHAT_MODEL_PRESETS[0].id);
  const [customChatModel, setCustomChatModel] = useState<string>('');
  const [chatMode, setChatMode] = useState<'stream' | 'json'>('stream');
  const [thinkingEnabled, setThinkingEnabled] = useState<boolean>(false);
  const [chatInput, setChatInput] = useState<string>(CHAT_QUICK_PROMPTS[0].text);
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [chatBusy, setChatBusy] = useState<boolean>(false);
  const [lastChatMetrics, setLastChatMetrics] = useState<{
    ttftMs: number | null;
    totalMs: number | null;
    tps: number | null;
  }>({ ttftMs: null, totalMs: null, tps: null });
  const [chatHistoryBench, setChatHistoryBench] = useState<ChatBenchmarkPill[]>([]);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);

  // Image bench state
  const [imageModel, setImageModel] = useState<string>(IMAGE_MODEL_PRESETS[0].id);
  const [customImageModel, setCustomImageModel] = useState<string>('');
  const [activeScenarioId, setActiveScenarioId] = useState<string | null>(null);
  const [imagePrompt, setImagePrompt] = useState<string>(IMAGE_QUICK_PROMPTS[0].prompt);
  const [imageBusy, setImageBusy] = useState<boolean>(false);
  const [imageLiveSec, setImageLiveSec] = useState<number>(0);
  const [imageError, setImageError] = useState<string | null>(null);
  const [imageHistory, setImageHistory] = useState<ImageHistoryItem[]>([]);
  const [activeImageId, setActiveImageId] = useState<string | null>(null);
  const imageGenStartPerfRef = useRef<number>(0);

  const activeChatModel = customChatModel.trim() || chatModel;
  const activeImageModel = customImageModel.trim() || imageModel;

  const atlasReady = Boolean(atlasOverride.trim()) || hasAtlasKey;
  const geminiReady = Boolean(geminiOverride.trim()) || hasGeminiKey;
  const deepseekReady = Boolean(deepseekOverride.trim()) || hasDeepseekKey;

  const chatProvider = getProviderFromSpec(activeChatModel);
  const imageProvider = getProviderFromSpec(activeImageModel);
  const chatKeyReady =
    chatProvider === 'google' ? geminiReady : chatProvider === 'deepseek' ? deepseekReady : atlasReady;
  const imageKeyReady = imageProvider === 'google' ? geminiReady : atlasReady;

  const activeScenario = useMemo(
    () => DEBUG_SCENARIOS.find((s) => s.id === activeScenarioId) ?? null,
    [activeScenarioId]
  );

  const activeImageItem = useMemo(
    () => imageHistory.find((item) => item.id === activeImageId) ?? imageHistory[0] ?? null,
    [imageHistory, activeImageId]
  );

  useEffect(() => {
    let alive = true;
    fetch('/__atlas_lab/status')
      .then((r) => r.json())
      .then(
        (d: {
          hasAtlasKey?: boolean;
          hasGeminiKey?: boolean;
          hasDeepseekKey?: boolean;
          savedRunsCount?: number;
        }) => {
          if (!alive) return;
          setHasAtlasKey(Boolean(d?.hasAtlasKey));
          setHasGeminiKey(Boolean(d?.hasGeminiKey));
          setHasDeepseekKey(Boolean(d?.hasDeepseekKey));
          if (typeof d?.savedRunsCount === 'number') setSavedRunsCount(d.savedRunsCount);
        }
      )
      .catch(() => {
        // ignore offline check
      });

    fetch('/__atlas_lab/history')
      .then((r) => r.json())
      .then(
        (d: {
          ok?: boolean;
          totalSaved?: number;
          chatRuns?: Array<{
            id: string;
            provider: string;
            model: string;
            mode?: 'stream' | 'json';
            ttftMs?: number;
            totalMs: number;
            tps?: number;
          }>;
          imageRuns?: Array<{
            id: string;
            provider: string;
            model: string;
            prompt: string;
            imageUrl: string;
            submitMs?: number;
            totalMs: number;
            pollCount?: number;
          }>;
        }) => {
          if (!alive || !d?.ok) return;
          if (typeof d.totalSaved === 'number') setSavedRunsCount(d.totalSaved);

          if (Array.isArray(d.chatRuns) && d.chatRuns.length > 0) {
            setChatHistoryBench(
              d.chatRuns.slice(0, 8).map((r) => ({
                id: r.id,
                modelShort: shortModelName(r.model, r.provider),
                ttftMs: typeof r.ttftMs === 'number' ? r.ttftMs : null,
                totalMs: r.totalMs,
                tps: typeof r.tps === 'number' ? r.tps : null,
                mode: r.mode === 'json' ? 'json' : 'stream',
              }))
            );
          }

          if (Array.isArray(d.imageRuns) && d.imageRuns.length > 0) {
            const restoredImgs: ImageHistoryItem[] = d.imageRuns.slice(0, 10).map((r) => ({
              id: r.id,
              model: `${r.provider}:${r.model}`,
              modelShort: shortModelName(r.model, r.provider),
              prompt: r.prompt,
              imageUrl: r.imageUrl,
              submitMs: r.submitMs ?? r.totalMs,
              apiMs: r.totalMs,
              displayMs: r.totalMs,
              pollCount: r.pollCount ?? 0,
            }));
            setImageHistory(restoredImgs);
            setActiveImageId(restoredImgs[0].id);
          }
        }
      )
      .catch(() => {
        // ignore
      });

    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (!chatScrollRef.current) return;
    chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
  }, [messages, chatBusy]);

  useEffect(() => {
    if (!imageBusy) return;
    const tStart = performance.now();
    setImageLiveSec(0);
    const id = window.setInterval(() => {
      setImageLiveSec((performance.now() - tStart) / 1000);
    }, 80);
    return () => window.clearInterval(id);
  }, [imageBusy]);

  const buildHeaders = useCallback((): Record<string, string> => {
    const h: Record<string, string> = { 'Content-Type': 'application/json' };
    if (atlasOverride.trim()) h['x-atlas-key'] = atlasOverride.trim();
    if (geminiOverride.trim()) h['x-gemini-key'] = geminiOverride.trim();
    if (deepseekOverride.trim()) h['x-deepseek-key'] = deepseekOverride.trim();
    return h;
  }, [atlasOverride, geminiOverride, deepseekOverride]);

  const runChatSend = useCallback(
    async (overrideText?: string) => {
      const text = (overrideText ?? chatInput).trim();
      if (!text || chatBusy) return;
      if (!overrideText) setChatInput('');

      const userId = `u-${Date.now()}`;
      const botId = `a-${Date.now() + 1}`;
      const modelUsed = activeChatModel;
      const modeUsed = chatMode;
      const snapshotHistory = messages;

      setMessages((prev) => [
        ...prev,
        { id: userId, role: 'user', text },
        { id: botId, role: 'assistant', text: '', model: modelUsed },
      ]);
      setChatBusy(true);

      const t0 = performance.now();
      let ttftMs: number | null = null;
      let usageCompletionTokens: number | null = null;
      let acc = '';

      try {
        const resp = await fetch('/__atlas_lab/chat', {
          method: 'POST',
          headers: buildHeaders(),
          body: JSON.stringify({
            model: modelUsed,
            messages: buildNpcMessages(snapshotHistory, text, modeUsed),
            stream: modeUsed === 'stream',
            mode: modeUsed,
            thinking: thinkingEnabled,
            max_tokens: 320,
          }),
        });

        if (!resp.ok) {
          let errMsg = `HTTP ${resp.status}`;
          try {
            const errJson = (await resp.json()) as { error?: string };
            if (errJson?.error) errMsg = errJson.error;
          } catch {
            // ignore
          }
          setMessages((prev) =>
            prev.map((m) => (m.id === botId ? { ...m, error: errMsg, text: '' } : m))
          );
          setSavedRunsCount((n) => n + 1);
          setChatBusy(false);
          return;
        }

        if (modeUsed === 'stream' && resp.body) {
          const reader = resp.body.getReader();
          const decoder = new TextDecoder();
          let buffer = '';

          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split('\n');
            buffer = lines.pop() ?? '';

            for (const rawLine of lines) {
              const line = rawLine.trim();
              if (!line || !line.startsWith('data:')) continue;
              const payload = line.slice(5).trim();
              if (payload === '[DONE]') continue;
              try {
                const parsed = JSON.parse(payload) as {
                  choices?: Array<{
                    delta?: { content?: string };
                    message?: { content?: string };
                  }>;
                  usage?: { completion_tokens?: number };
                };
                if (typeof parsed.usage?.completion_tokens === 'number') {
                  usageCompletionTokens = parsed.usage.completion_tokens;
                }
                const piece =
                  parsed.choices?.[0]?.delta?.content ??
                  parsed.choices?.[0]?.message?.content ??
                  '';
                if (piece) {
                  if (ttftMs === null) {
                    ttftMs = Math.round(performance.now() - t0);
                  }
                  acc += piece;
                  setMessages((prev) =>
                    prev.map((m) =>
                      m.id === botId ? { ...m, text: acc, ttftMs: ttftMs ?? undefined } : m
                    )
                  );
                }
              } catch {
                // Skip fragmented JSON lines
              }
            }
          }

          const totalMs = Math.round(performance.now() - t0);
          const tokCount = usageCompletionTokens ?? estimateTokens(acc);
          const genWindowSec = Math.max(0.05, (totalMs - (ttftMs ?? 0)) / 1000);
          const tps = Math.round(tokCount / genWindowSec);

          setLastChatMetrics({ ttftMs, totalMs, tps });
          setMessages((prev) =>
            prev.map((m) =>
              m.id === botId
                ? { ...m, text: acc.trim(), ttftMs: ttftMs ?? totalMs, totalMs, tps }
                : m
            )
          );
          setChatHistoryBench((prev) =>
            [
              {
                id: botId,
                modelShort: shortModelName(modelUsed),
                ttftMs,
                totalMs,
                tps,
                mode: modeUsed,
              },
              ...prev,
            ].slice(0, 8)
          );
          setSavedRunsCount((n) => n + 1);
        } else {
          const data = (await resp.json()) as {
            choices?: Array<{ message?: { content?: string } }>;
            usage?: { completion_tokens?: number };
          };
          const totalMs = Math.round(performance.now() - t0);
          const rawContent = data.choices?.[0]?.message?.content ?? '';
          const parsed = parseJsonReply(rawContent);
          const tokCount = data.usage?.completion_tokens ?? estimateTokens(rawContent);
          const tps = Math.round(tokCount / Math.max(0.05, totalMs / 1000));

          setLastChatMetrics({ ttftMs: totalMs, totalMs, tps });
          setMessages((prev) =>
            prev.map((m) =>
              m.id === botId
                ? {
                    ...m,
                    text: parsed.reply,
                    emotion: parsed.emotion,
                    attitudeImpact: parsed.attitudeImpact,
                    ttftMs: totalMs,
                    totalMs,
                    tps,
                  }
                : m
            )
          );
          setChatHistoryBench((prev) =>
            [
              {
                id: botId,
                modelShort: shortModelName(modelUsed),
                ttftMs: totalMs,
                totalMs,
                tps,
                mode: modeUsed,
              },
              ...prev,
            ].slice(0, 8)
          );
          setSavedRunsCount((n) => n + 1);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setMessages((prev) =>
          prev.map((m) => (m.id === botId ? { ...m, error: msg, text: '' } : m))
        );
      } finally {
        setChatBusy(false);
      }
    },
    [activeChatModel, buildHeaders, chatBusy, chatInput, chatMode, messages, thinkingEnabled]
  );

  const runImageGen = useCallback(
    async (overridePrompt?: string, overrideScenarioId?: string | null) => {
      const prompt = (overridePrompt ?? imagePrompt).trim();
      if (!prompt || imageBusy) return;

      const modelUsed = activeImageModel;
      const scenarioUsed =
        overrideScenarioId !== undefined ? overrideScenarioId : activeScenarioId;
      setImageBusy(true);
      setImageError(null);
      imageGenStartPerfRef.current = performance.now();

      try {
        const resp = await fetch('/__atlas_lab/image', {
          method: 'POST',
          headers: buildHeaders(),
          body: JSON.stringify({
            model: modelUsed,
            prompt,
            ...(scenarioUsed ? { scenarioId: scenarioUsed } : {}),
          }),
        });
        const data = (await resp.json()) as {
          ok?: boolean;
          provider?: string;
          imageUrl?: string;
          submitMs?: number;
          totalMs?: number;
          pollCount?: number;
          error?: string;
        };

        setSavedRunsCount((n) => n + 1);

        if (!resp.ok || !data.ok || !data.imageUrl) {
          setImageError(data.error || `HTTP ${resp.status}`);
          return;
        }

        const itemId = `img-${Date.now()}`;
        const entry: ImageHistoryItem = {
          id: itemId,
          model: modelUsed,
          modelShort: shortModelName(modelUsed, data.provider),
          prompt,
          imageUrl: data.imageUrl,
          submitMs: data.submitMs ?? 0,
          apiMs: data.totalMs ?? Math.round(performance.now() - imageGenStartPerfRef.current),
          displayMs: null,
          pollCount: data.pollCount ?? 0,
        };
        setImageHistory((prev) => [entry, ...prev].slice(0, 10));
        setActiveImageId(itemId);
      } catch (err) {
        setImageError(err instanceof Error ? err.message : String(err));
      } finally {
        setImageBusy(false);
      }
    },
    [activeImageModel, activeScenarioId, buildHeaders, imageBusy, imagePrompt]
  );

  const handleDualRace = useCallback(() => {
    void runChatSend();
    void runImageGen();
  }, [runChatSend, runImageGen]);

  const handleChatKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void runChatSend();
    }
  };

  return (
    <div
      className="h-dvh w-full overflow-hidden flex flex-col p-2.5 sm:p-4 gap-3"
      style={{ background: 'var(--nagi-canvas-gradient)', color: 'var(--nagi-ink)' }}
    >
      {/* Top Bar */}
      <GlassPanel
        strong
        className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 shrink-0 relative z-30"
      >
        <div className="flex flex-wrap items-center gap-2">
          <BrightButton variant="ghost" onClick={onBackToWorkbench} title="返回主工作台">
            <ChevronLeftIcon size={20} />
          </BrightButton>
          <h1 className="text-[16px] font-bold m-0" style={{ color: 'var(--nagi-ink)' }}>
            AI 極速測試
          </h1>

          <div className="relative">
            <button
              type="button"
              onClick={() => setKeyPopoverOpen((v) => !v)}
              className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full text-[11px] font-bold border cursor-pointer bg-white/75"
              style={{ borderColor: 'rgba(69,104,114,0.18)', color: 'var(--nagi-ink-secondary)' }}
            >
              <span className="inline-flex items-center gap-1">
                <span
                  className="w-2 h-2 rounded-full"
                  style={{
                    backgroundColor: geminiReady ? 'var(--nagi-accent)' : 'var(--nagi-warm)',
                  }}
                />
                <span>Google {geminiReady ? '✓' : '×'}</span>
              </span>
              <span className="opacity-35">·</span>
              <span className="inline-flex items-center gap-1">
                <span
                  className="w-2 h-2 rounded-full"
                  style={{
                    backgroundColor: deepseekReady ? 'var(--nagi-accent)' : 'var(--nagi-warm)',
                  }}
                />
                <span>DeepSeek {deepseekReady ? '✓' : '×'}</span>
              </span>
              <span className="opacity-35">·</span>
              <span className="inline-flex items-center gap-1">
                <span
                  className="w-2 h-2 rounded-full"
                  style={{
                    backgroundColor: atlasReady ? 'var(--nagi-accent)' : 'var(--nagi-warm)',
                  }}
                />
                <span>Atlas {atlasReady ? '✓' : '×'}</span>
              </span>
            </button>

            {keyPopoverOpen && (
              <div
                className="absolute left-0 top-9 z-40 w-76 rounded-2xl p-3 border shadow-xl space-y-2"
                style={{
                  backgroundColor: 'rgba(255,255,255,0.96)',
                  backdropFilter: 'blur(16px)',
                  borderColor: 'rgba(69,104,114,0.18)',
                }}
              >
                <input
                  type="password"
                  value={geminiOverride}
                  onChange={(e) => setGeminiOverride(e.target.value)}
                  placeholder="臨時 Gemini API Key（選填）"
                  className="w-full h-8 px-2.5 rounded-xl text-[12px] border bg-white/90 outline-none"
                  style={{ borderColor: 'rgba(69,104,114,0.2)', color: 'var(--nagi-ink)' }}
                />
                <input
                  type="password"
                  value={deepseekOverride}
                  onChange={(e) => setDeepseekOverride(e.target.value)}
                  placeholder="臨時 DeepSeek API Key（選填）"
                  className="w-full h-8 px-2.5 rounded-xl text-[12px] border bg-white/90 outline-none"
                  style={{ borderColor: 'rgba(69,104,114,0.2)', color: 'var(--nagi-ink)' }}
                />
                <input
                  type="password"
                  value={atlasOverride}
                  onChange={(e) => setAtlasOverride(e.target.value)}
                  placeholder="臨時 Atlas API Key（選填）"
                  className="w-full h-8 px-2.5 rounded-xl text-[12px] border bg-white/90 outline-none"
                  style={{ borderColor: 'rgba(69,104,114,0.2)', color: 'var(--nagi-ink)' }}
                />
                <div className="flex justify-end gap-1.5">
                  <BrightButton
                    variant="soft"
                    className="h-7 px-2.5 text-[11px]"
                    onClick={() => {
                      setGeminiOverride('');
                      setDeepseekOverride('');
                      setAtlasOverride('');
                    }}
                  >
                    清除
                  </BrightButton>
                  <BrightButton
                    variant="primary"
                    className="h-7 px-2.5 text-[11px]"
                    onClick={() => setKeyPopoverOpen(false)}
                  >
                    確定
                  </BrightButton>
                </div>
              </div>
            )}
          </div>

          <span
            className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-white/75 border"
            style={{ borderColor: 'rgba(69,104,114,0.14)', color: 'var(--nagi-ink-secondary)' }}
            title="自動背景存檔至 sandbox/ai_speed_lab/"
          >
            已存 {savedRunsCount} 筆
          </span>
        </div>

        <div className="flex items-center gap-2">
          <BrightButton
            variant="amber"
            disabled={chatBusy || imageBusy || !chatKeyReady || !imageKeyReady}
            onClick={handleDualRace}
            className="h-8 px-3.5 text-[12px]"
          >
            雙軌齊發
          </BrightButton>
        </div>
      </GlassPanel>

      {/* Main Split Stage: Chat Speed Bench + Image Speed Bench */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-2 gap-3">
        {/* Left: Chat Speed Bench */}
        <GlassPanel strong className="p-3.5 flex flex-col gap-2.5 min-h-0 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
            <span className="text-[14px] font-bold" style={{ color: 'var(--nagi-ink)' }}>
              即時對話測速
            </span>

            <div className="flex items-center gap-1.5">
              {(() => {
                const thinkLabel = thinkingEnabled ? '思考開' : '思考關';
                return (
                  <button
                    type="button"
                    onClick={() => setThinkingEnabled((v) => !v)}
                    className="px-2.5 py-1 rounded-full text-[11px] font-bold cursor-pointer transition border"
                    style={{
                      backgroundColor: thinkingEnabled ? 'var(--nagi-warm)' : 'rgba(255,255,255,0.82)',
                      borderColor: thinkingEnabled ? 'transparent' : 'rgba(69,104,114,0.18)',
                      color: thinkingEnabled ? '#FFFFFF' : 'var(--nagi-ink-secondary)',
                    }}
                    title="切換所有模型的 Thinking 開／關"
                  >
                    {thinkLabel}
                  </button>
                );
              })()}

              <div className="inline-flex p-0.5 rounded-full bg-slate-900/6">
                {(['stream', 'json'] as const).map((m) => {
                  const active = chatMode === m;
                  const modeLabel = m === 'stream' ? '串流' : '結構';
                  return (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setChatMode(m)}
                      className="px-2.5 py-1 rounded-full text-[11px] font-bold cursor-pointer transition"
                      style={{
                        backgroundColor: active ? 'var(--nagi-accent)' : 'transparent',
                        color: active ? '#FFFFFF' : 'var(--nagi-ink-secondary)',
                      }}
                    >
                      {modeLabel}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Model Selector + Custom Slug */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 shrink-0">
            <select
              value={chatModel}
              onChange={(e) => setChatModel(e.target.value)}
              className="h-8 px-2.5 rounded-xl text-[12px] font-medium border bg-white/85 outline-none"
              style={{ borderColor: 'rgba(69,104,114,0.2)', color: 'var(--nagi-ink)' }}
            >
              {CHAT_MODEL_PRESETS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={customChatModel}
              onChange={(e) => setCustomChatModel(e.target.value)}
              placeholder="自訂 google:... 或 atlas:..."
              className="h-8 px-2.5 rounded-xl text-[12px] border bg-white/75 outline-none"
              style={{ borderColor: 'rgba(69,104,114,0.16)', color: 'var(--nagi-ink)' }}
            />
          </div>

          {/* Telemetry Capsules */}
          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <span
              className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-white/80 border"
              style={{ borderColor: 'rgba(69,104,114,0.15)', color: 'var(--nagi-ink)' }}
            >
              TTFT {lastChatMetrics.ttftMs !== null ? `${lastChatMetrics.ttftMs} ms` : '—'}
            </span>
            <span
              className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-white/80 border"
              style={{ borderColor: 'rgba(69,104,114,0.15)', color: 'var(--nagi-ink)' }}
            >
              總計 {lastChatMetrics.totalMs !== null ? `${lastChatMetrics.totalMs} ms` : '—'}
            </span>
            <span
              className="px-2.5 py-1 rounded-full text-[11px] font-bold border"
              style={{
                backgroundColor: 'var(--nagi-accent-soft)',
                borderColor: 'rgba(69,104,114,0.18)',
                color: 'var(--nagi-accent)',
              }}
            >
              {lastChatMetrics.tps !== null ? `${lastChatMetrics.tps} tok/s` : '— tok/s'}
            </span>
          </div>

          {/* Benchmark Comparison Log */}
          {chatHistoryBench.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 shrink-0 nagi-scroll">
              {chatHistoryBench.map((b) => (
                <span
                  key={b.id}
                  className="px-2 py-0.5 rounded-full text-[10px] font-semibold whitespace-nowrap bg-slate-900/5"
                  style={{ color: 'var(--nagi-ink-secondary)' }}
                >
                  {b.modelShort} · {b.ttftMs ?? b.totalMs}ms · {b.tps ?? '-'}t/s
                </span>
              ))}
            </div>
          )}

          {/* Chat Transcript */}
          <div
            ref={chatScrollRef}
            className="flex-1 min-h-0 overflow-y-auto nagi-scroll rounded-2xl p-3 space-y-2.5 border"
            style={{
              backgroundColor: 'rgba(255,255,255,0.46)',
              borderColor: 'rgba(255,255,255,0.85)',
            }}
          >
            {messages.length === 0 && (
              <div
                className="h-full flex items-center justify-center text-[12px] font-medium"
                style={{ color: 'var(--nagi-ink-muted)' }}
              >
                選擇上方模型開始測速
              </div>
            )}

            {messages.map((m) => (
              <div
                key={m.id}
                className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
              >
                <div
                  className="max-w-[85%] rounded-2xl px-3 py-2 text-[13px] leading-relaxed shadow-xs"
                  style={
                    m.role === 'user'
                      ? {
                          backgroundColor: 'var(--nagi-accent)',
                          color: '#FFFFFF',
                        }
                      : {
                          backgroundColor: 'rgba(255,255,255,0.92)',
                          color: 'var(--nagi-ink)',
                          border: '1px solid rgba(69,104,114,0.12)',
                        }
                  }
                >
                  {m.error ? (
                    <span className="text-[12px]" style={{ color: 'var(--nagi-warm)' }}>
                      {m.error}
                    </span>
                  ) : m.text ? (
                    <span className="whitespace-pre-wrap">{m.text}</span>
                  ) : (
                    <span className="inline-flex gap-1 py-1 px-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-slate-400 animate-pulse" />
                      <span className="w-1.5 h-1.5 rounded-full bg-slate-400 animate-pulse [animation-delay:120ms]" />
                      <span className="w-1.5 h-1.5 rounded-full bg-slate-400 animate-pulse [animation-delay:240ms]" />
                    </span>
                  )}
                </div>

                {m.role === 'assistant' && !m.error && (m.emotion || m.totalMs) && (
                  <div className="flex flex-wrap items-center gap-1 mt-1 px-1">
                    {m.emotion && (
                      <span
                        className="px-1.5 py-0.5 rounded-full text-[10px] font-bold"
                        style={{
                          backgroundColor: 'var(--nagi-accent-soft)',
                          color: 'var(--nagi-accent)',
                        }}
                      >
                        {m.emotion}
                      </span>
                    )}
                    {m.attitudeImpact && (
                      <span
                        className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-slate-900/6"
                        style={{ color: 'var(--nagi-ink-secondary)' }}
                      >
                        {m.attitudeImpact}
                      </span>
                    )}
                    {m.totalMs && (
                      <span className="text-[10px]" style={{ color: 'var(--nagi-ink-muted)' }}>
                        {m.ttftMs ?? m.totalMs}ms / {m.totalMs}ms
                      </span>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* Quick Prompts + Input */}
          <div className="space-y-1.5 shrink-0">
            <div className="flex flex-wrap gap-1">
              {CHAT_QUICK_PROMPTS.map((qp) => (
                <button
                  key={qp.label}
                  type="button"
                  disabled={chatBusy || !chatKeyReady}
                  onClick={() => void runChatSend(qp.text)}
                  className="px-2.5 py-1 rounded-full text-[11px] font-bold cursor-pointer transition bg-white/80 hover:bg-white border disabled:opacity-45"
                  style={{ borderColor: 'rgba(69,104,114,0.16)', color: 'var(--nagi-ink-secondary)' }}
                >
                  {qp.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                onKeyDown={handleChatKeyDown}
                placeholder="輸入對話內容按 Enter..."
                className="flex-1 h-9 px-3 rounded-full text-[13px] border bg-white/90 outline-none"
                style={{ borderColor: 'rgba(69,104,114,0.2)', color: 'var(--nagi-ink)' }}
              />
              <BrightButton
                variant="soft"
                className="h-9 px-3 text-[12px]"
                onClick={() => setMessages([])}
              >
                清空
              </BrightButton>
              <BrightButton
                variant="primary"
                disabled={chatBusy || !chatInput.trim() || !chatKeyReady}
                onClick={() => void runChatSend()}
                className="h-9 px-4 text-[12px]"
              >
                送出
              </BrightButton>
            </div>
          </div>
        </GlassPanel>

        {/* Right: Image Speed Bench */}
        <GlassPanel strong className="p-3.5 flex flex-col gap-2.5 min-h-0 overflow-hidden">
          <div className="flex items-center justify-between gap-2 shrink-0">
            <span className="text-[14px] font-bold" style={{ color: 'var(--nagi-ink)' }}>
              極速生圖測速
            </span>

            <div className="flex items-center gap-1.5">
              <span
                className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-white/80 border"
                style={{ borderColor: 'rgba(69,104,114,0.15)', color: 'var(--nagi-ink)' }}
              >
                {imageBusy
                  ? `${imageLiveSec.toFixed(1)}s`
                  : activeImageItem
                    ? `API ${(activeImageItem.apiMs / 1000).toFixed(2)}s`
                    : '—'}
              </span>
              <span
                className="px-2.5 py-1 rounded-full text-[11px] font-bold border"
                style={{
                  backgroundColor: 'var(--nagi-accent-soft)',
                  borderColor: 'rgba(69,104,114,0.18)',
                  color: 'var(--nagi-accent)',
                }}
              >
                {activeImageItem?.displayMs != null
                  ? `顯示 ${(activeImageItem.displayMs / 1000).toFixed(2)}s`
                  : '顯示 —'}
              </span>
            </div>
          </div>

          {/* Model Selector + Custom Slug */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 shrink-0">
            <select
              value={imageModel}
              onChange={(e) => setImageModel(e.target.value)}
              className="h-8 px-2.5 rounded-xl text-[12px] font-medium border bg-white/85 outline-none"
              style={{ borderColor: 'rgba(69,104,114,0.2)', color: 'var(--nagi-ink)' }}
            >
              {IMAGE_MODEL_PRESETS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={customImageModel}
              onChange={(e) => setCustomImageModel(e.target.value)}
              placeholder="自訂 google:... 或 atlas:..."
              className="h-8 px-2.5 rounded-xl text-[12px] border bg-white/75 outline-none"
              style={{ borderColor: 'rgba(69,104,114,0.16)', color: 'var(--nagi-ink)' }}
            />
          </div>

          {/* Dominant Image Preview Surface (>= 65% visual height) */}
          <div
            className="flex-1 min-h-[260px] rounded-2xl overflow-hidden relative flex items-center justify-center border"
            style={{
              backgroundColor: 'rgba(255,255,255,0.52)',
              borderColor: 'rgba(255,255,255,0.9)',
            }}
          >
            {activeImageItem ? (
              <>
                <img
                  key={activeImageItem.id}
                  src={activeImageItem.imageUrl}
                  alt={activeImageItem.modelShort}
                  onLoad={() => {
                    const totalWithLoad = Math.round(
                      performance.now() - imageGenStartPerfRef.current
                    );
                    setImageHistory((prev) =>
                      prev.map((item) =>
                        item.id === activeImageItem.id && item.displayMs === null
                          ? { ...item, displayMs: totalWithLoad }
                          : item
                      )
                    );
                  }}
                  onError={() => {
                    setImageError(`圖片載入失敗：${activeImageItem.imageUrl}`);
                  }}
                  className="max-h-full max-w-full w-auto h-auto object-contain"
                />
                <div
                  className="absolute bottom-2.5 left-2.5 px-2.5 py-1 rounded-full text-[11px] font-bold backdrop-blur-md"
                  style={{
                    backgroundColor: 'rgba(255,255,255,0.88)',
                    color: 'var(--nagi-ink)',
                  }}
                >
                  {activeImageItem.modelShort} · {(activeImageItem.apiMs / 1000).toFixed(2)}s
                </div>
              </>
            ) : (
              <span className="text-[12px] font-medium" style={{ color: 'var(--nagi-ink-muted)' }}>
                點擊下方生成測試圖片速度
              </span>
            )}

            {imageBusy && (
              <div
                className="absolute inset-0 flex items-center justify-center backdrop-blur-[4px]"
                style={{ backgroundColor: 'rgba(255,255,255,0.52)' }}
              >
                <div
                  className="px-4 py-2 rounded-full text-[13px] font-bold shadow-md border"
                  style={{
                    backgroundColor: 'rgba(255,255,255,0.94)',
                    borderColor: 'rgba(69,104,114,0.2)',
                    color: 'var(--nagi-ink)',
                  }}
                >
                  生成中 {imageLiveSec.toFixed(1)}s
                </div>
              </div>
            )}
          </div>

          {imageError && (
            <div
              className="px-3 py-1.5 rounded-xl text-[11px] font-semibold bg-white/85 border shrink-0 truncate"
              style={{ borderColor: 'rgba(184,144,102,0.4)', color: 'var(--nagi-warm)' }}
              title={imageError}
            >
              {imageError}
            </div>
          )}

          {/* Filmstrip History Comparison */}
          {imageHistory.length > 0 && (
            <div className="flex items-center gap-2 overflow-x-auto pb-0.5 shrink-0 nagi-scroll">
              {imageHistory.map((item) => {
                const selected = item.id === activeImageItem?.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveImageId(item.id)}
                    className="relative w-14 h-14 rounded-xl overflow-hidden shrink-0 border-2 cursor-pointer transition bg-white/80"
                    style={{
                      borderColor: selected ? 'var(--nagi-accent)' : 'rgba(255,255,255,0.8)',
                    }}
                    title={`${item.modelShort} · ${(item.apiMs / 1000).toFixed(2)}s`}
                  >
                    <img
                      src={item.imageUrl}
                      alt={item.modelShort}
                      className="w-full h-full object-cover"
                    />
                    <span className="absolute bottom-0 inset-x-0 bg-white/88 backdrop-blur-xs text-[#182232] text-[9px] font-bold text-center py-0.5">
                      {(item.apiMs / 1000).toFixed(1)}s
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Active Multi-Reference Debug Scenario Strip */}
          {activeScenario && (
            <div
              className="flex items-center gap-2 px-2.5 py-1.5 rounded-2xl border shrink-0 bg-white/75"
              style={{ borderColor: 'rgba(69,104,114,0.18)' }}
            >
              <div className="flex items-center gap-1.5 flex-1 min-w-0 overflow-x-auto">
                {activeScenario.refLabels.map((lbl, idx) => (
                  <div
                    key={lbl}
                    className="relative w-10 h-10 rounded-lg overflow-hidden shrink-0 border"
                    style={{ borderColor: 'rgba(69,104,114,0.2)' }}
                    title={lbl}
                  >
                    <img
                      src={`/__atlas_lab/scenario-thumb/${activeScenario.id}/${idx}`}
                      alt={lbl}
                      className="w-full h-full object-cover"
                    />
                    <span className="absolute bottom-0 inset-x-0 bg-white/88 backdrop-blur-xs text-[#182232] text-[8px] font-bold text-center">
                      {lbl}
                    </span>
                  </div>
                ))}
                <span className="text-[11px] font-bold truncate" style={{ color: 'var(--nagi-accent)' }}>
                  {activeScenario.label}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setActiveScenarioId(null);
                  setImagePrompt(IMAGE_QUICK_PROMPTS[0].prompt);
                }}
                className="w-6 h-6 rounded-full flex items-center justify-center text-[12px] font-bold cursor-pointer hover:bg-slate-900/10"
                style={{ color: 'var(--nagi-ink-secondary)' }}
                title="取消參考圖場景"
              >
                ×
              </button>
            </div>
          )}

          {/* Quick Prompt Chips + Prompt Input */}
          <div className="space-y-1.5 shrink-0">
            <div className="flex flex-wrap gap-1">
              {DEBUG_SCENARIOS.map((sc) => {
                const selected = activeScenarioId === sc.id;
                return (
                  <button
                    key={sc.id}
                    type="button"
                    onClick={() => {
                      setActiveScenarioId(sc.id);
                      setImagePrompt(sc.prompt);
                      if (imageModel.endsWith('/text-to-image') && imageModel.includes('seedream')) {
                        setImageModel('atlas:bytedance/seedream-v5.5/edit');
                      }
                    }}
                    disabled={imageBusy}
                    className="px-2.5 py-1 rounded-full text-[11px] font-bold cursor-pointer transition border disabled:opacity-45"
                    style={{
                      backgroundColor: selected ? 'var(--nagi-accent)' : 'var(--nagi-accent-soft)',
                      borderColor: 'rgba(69,104,114,0.25)',
                      color: selected ? '#FFFFFF' : 'var(--nagi-accent)',
                    }}
                  >
                    {sc.label}
                  </button>
                );
              })}
              {IMAGE_QUICK_PROMPTS.map((qp) => (
                <button
                  key={qp.label}
                  type="button"
                  onClick={() => {
                    setActiveScenarioId(null);
                    setImagePrompt(qp.prompt);
                    void runImageGen(qp.prompt, null);
                  }}
                  disabled={imageBusy || !imageKeyReady}
                  className="px-2.5 py-1 rounded-full text-[11px] font-bold cursor-pointer transition bg-white/80 hover:bg-white border disabled:opacity-45"
                  style={{ borderColor: 'rgba(69,104,114,0.16)', color: 'var(--nagi-ink-secondary)' }}
                >
                  {qp.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={imagePrompt}
                onChange={(e) => setImagePrompt(e.target.value)}
                placeholder="輸入英文生圖提示詞..."
                className="flex-1 h-9 px-3 rounded-full text-[13px] border bg-white/90 outline-none"
                style={{ borderColor: 'rgba(69,104,114,0.2)', color: 'var(--nagi-ink)' }}
              />
              <BrightButton
                variant="primary"
                disabled={imageBusy || !imagePrompt.trim() || !imageKeyReady}
                onClick={() => void runImageGen()}
                className="h-9 px-4 text-[12px]"
              >
                生成
              </BrightButton>
            </div>
          </div>
        </GlassPanel>
      </div>
    </div>
  );
}

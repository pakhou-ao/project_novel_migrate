import fs from "node:fs";
import path from "node:path";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";
import { parseEnvFile } from "./tools/lib/config.mjs";
import { syncRegistryWorkspace } from "./tools/registry/index.mjs";

const ATLAS_CHAT_URL = "https://api.atlascloud.ai/v1/chat/completions";
const ATLAS_IMAGE_GEN_URL = "https://api.atlascloud.ai/api/v1/model/generateImage";
const ATLAS_IMAGE_POLL_URL = "https://api.atlascloud.ai/api/v1/model/prediction/";
const DEEPSEEK_CHAT_URL = "https://api.deepseek.com/v1/chat/completions";
const GOOGLE_INTERACTIONS_URL = "https://generativelanguage.googleapis.com/v1beta/interactions";
const GOOGLE_API_REVISION = "2026-05-20";

const LEGACY_ROOT = "D:/project_novel";
const DEBUG_SCENARIOS = {
  mann_v4_spa_walkway: {
    id: "mann_v4_spa_walkway",
    label: "Spa 走道人偶 v4",
    aspectRatio: "2:3",
    size: "848*1264",
    refs: [
      { label: "背景", path: `${LEGACY_ROOT}/flow-vault/backgrounds/vn_bg_spa_hq.png` },
      { label: "3D導引", path: `${LEGACY_ROOT}/concept-lab/outputs/sfw_3d_mannequin_v4/guides/comp_v3_01_spa_walkway.png` },
      { label: "角色A", path: `${LEGACY_ROOT}/flow-vault/characters/takumi_behindNeck_casual__neutral.png` },
      { label: "角色B", path: `${LEGACY_ROOT}/flow-vault/characters/boss_rightContra_work__neutral.png` },
    ],
  },
  mann_v4_cafe_bar: {
    id: "mann_v4_cafe_bar",
    label: "咖啡吧台人偶 v4",
    aspectRatio: "2:3",
    size: "848*1264",
    refs: [
      { label: "背景", path: `${LEGACY_ROOT}/flow-vault/backgrounds/vn_bg_roastery_cafe.png` },
      { label: "3D導引", path: `${LEGACY_ROOT}/concept-lab/outputs/sfw_3d_mannequin_v4/guides/comp_v3_03_cafe_bar.png` },
      { label: "角色A", path: `${LEGACY_ROOT}/flow-vault/characters/baize_adjustGlasses_work__neutral.png` },
      { label: "角色B", path: `${LEGACY_ROOT}/flow-vault/characters/boss_rightContra_work__neutral.png` },
    ],
  },
};

const SPEED_LAB_DIR = path.resolve("sandbox/ai_speed_lab");
const SPEED_LAB_IMAGES_DIR = path.join(SPEED_LAB_DIR, "images");
const RUNS_JSONL_PATH = path.join(SPEED_LAB_DIR, "runs.jsonl");
const SUMMARY_JSON_PATH = path.join(SPEED_LAB_DIR, "summary.json");

const MINIMAL_THINKING_MODELS = new Set([
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
  "gemini-3.6-flash",
  "gemini-3-flash-preview",
]);

const LOW_THINKING_MODELS = new Set([
  "gemini-3.8-flash",
  "gemini-2.5-flash",
  "gemini-4-carbon",
  "gemini-4-argon",
  "gemini-4-neon",
  "gemini-4-hydrogen",
]);

function resolveKeys(req) {
  const envMap = parseEnvFile(path.resolve(".env"));
  const atlasHeader = req.headers["x-atlas-key"];
  const geminiHeader = req.headers["x-gemini-key"];
  const deepseekHeader = req.headers["x-deepseek-key"];
  const atlasKey =
    typeof atlasHeader === "string" && atlasHeader.trim()
      ? atlasHeader.trim()
      : (envMap.ATLASCLOUD_API_KEY || process.env.ATLASCLOUD_API_KEY || "").trim();
  const geminiKey =
    typeof geminiHeader === "string" && geminiHeader.trim()
      ? geminiHeader.trim()
      : (envMap.GEMINI_API_KEY || process.env.GEMINI_API_KEY || "").trim();
  const deepseekKey =
    typeof deepseekHeader === "string" && deepseekHeader.trim()
      ? deepseekHeader.trim()
      : (envMap.DEEPSEEK_API_KEY || process.env.DEEPSEEK_API_KEY || "").trim();
  return { atlasKey, geminiKey, deepseekKey };
}

function redactSecrets(text, secrets) {
  let out = String(text ?? "");
  for (const s of secrets) {
    if (s && s.length >= 6) {
      out = out.split(s).join("[REDACTED]");
    }
  }
  return out;
}

function parseProviderAndModel(rawSpec) {
  const spec = String(rawSpec || "").trim();
  if (spec.startsWith("google:")) {
    return { provider: "google", model: spec.slice(7).trim() };
  }
  if (spec.startsWith("deepseek:")) {
    return { provider: "deepseek", model: spec.slice(9).trim() };
  }
  if (spec.startsWith("atlas:")) {
    return { provider: "atlas", model: spec.slice(6).trim() };
  }
  if (!spec.includes("/") && spec.startsWith("deepseek-")) {
    return { provider: "deepseek", model: spec };
  }
  if (!spec.includes("/") && (spec.startsWith("gemini-") || spec.startsWith("nano-banana"))) {
    return { provider: "google", model: spec };
  }
  return { provider: "atlas", model: spec };
}

function ensureSpeedLabDirs() {
  fs.mkdirSync(SPEED_LAB_IMAGES_DIR, { recursive: true });
}

function readAllRunRecords() {
  if (!fs.existsSync(RUNS_JSONL_PATH)) return [];
  const raw = fs.readFileSync(RUNS_JSONL_PATH, "utf8");
  const out = [];
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      out.push(JSON.parse(trimmed));
    } catch {
      // skip corrupted line
    }
  }
  return out;
}

function computeSummaryFromRuns(runs) {
  const buckets = new Map();
  for (const r of runs) {
    if (!r || !r.ok) continue;
    const key = `${r.provider}:${r.model}`;
    let b = buckets.get(key);
    if (!b) {
      b = {
        key,
        provider: r.provider,
        model: r.model,
        kind: r.kind,
        count: 0,
        ttfts: [],
        totals: [],
        tpsList: [],
        updatedAt: r.ts,
      };
      buckets.set(key, b);
    }
    b.count += 1;
    b.updatedAt = r.ts;
    if (typeof r.ttftMs === "number") b.ttfts.push(r.ttftMs);
    if (typeof r.totalMs === "number") b.totals.push(r.totalMs);
    if (typeof r.tps === "number") b.tpsList.push(r.tps);
  }
  const summary = {};
  for (const [key, b] of buckets.entries()) {
    const avg = (arr) =>
      arr.length ? Math.round((arr.reduce((s, v) => s + v, 0) / arr.length) * 10) / 10 : null;
    const min = (arr) => (arr.length ? Math.min(...arr) : null);
    summary[key] = {
      provider: b.provider,
      model: b.model,
      kind: b.kind,
      count: b.count,
      avgTtftMs: avg(b.ttfts),
      minTtftMs: min(b.ttfts),
      avgTotalMs: avg(b.totals),
      minTotalMs: min(b.totals),
      avgTps: avg(b.tpsList),
      updatedAt: b.updatedAt,
    };
  }
  return summary;
}

function appendRunRecord(record) {
  ensureSpeedLabDirs();
  fs.appendFileSync(RUNS_JSONL_PATH, JSON.stringify(record) + "\n", "utf8");
  const allRuns = readAllRunRecords();
  const summary = computeSummaryFromRuns(allRuns);
  fs.writeFileSync(SUMMARY_JSON_PATH, JSON.stringify(summary, null, 2) + "\n", "utf8");
}

function detectImageFormat(buf) {
  if (!buf || buf.length < 128) {
    throw new Error(`Invalid image buffer (too small: ${buf?.length ?? 0} bytes)`);
  }
  const headText = buf.subarray(0, 32).toString("utf8").trimStart();
  if (headText.startsWith("<") || headText.startsWith("{")) {
    throw new Error(`Upstream returned non-image payload: ${headText.slice(0, 120)}`);
  }
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    return { ext: "jpg", mimeType: "image/jpeg" };
  }
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return { ext: "png", mimeType: "image/png" };
  }
  if (
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return { ext: "webp", mimeType: "image/webp" };
  }
  if (buf.length > 256) {
    return { ext: "png", mimeType: "image/png" };
  }
  throw new Error("Unrecognized image binary format");
}

function saveImageBuffer(runId, buffer) {
  ensureSpeedLabDirs();
  const { ext, mimeType } = detectImageFormat(buffer);
  const safeId = String(runId).replace(/[^a-zA-Z0-9_-]/g, "_");
  const fileName = `${safeId}.${ext}`;
  fs.writeFileSync(path.join(SPEED_LAB_IMAGES_DIR, fileName), buffer);
  return {
    fileName,
    mimeType,
    bytes: buffer.length,
    localUrl: `/__atlas_lab/media/${fileName}`,
  };
}

async function extractAtlasOutputBuffer(outItem) {
  let candidateUrl = null;
  let candidateB64 = null;

  if (typeof outItem === "string") {
    const trimmed = outItem.trim();
    if (/^https?:\/\//i.test(trimmed)) candidateUrl = trimmed;
    else if (trimmed.startsWith("data:image/")) candidateB64 = trimmed.split(",")[1] || "";
    else candidateB64 = trimmed;
  } else if (outItem && typeof outItem === "object") {
    if (typeof outItem.url === "string") candidateUrl = outItem.url;
    else if (typeof outItem.image_url === "string") candidateUrl = outItem.image_url;
    else if (typeof outItem.uri === "string") candidateUrl = outItem.uri;
    else if (typeof outItem.b64_json === "string") candidateB64 = outItem.b64_json;
    else if (typeof outItem.data === "string") candidateB64 = outItem.data;
  }

  if (candidateUrl) {
    const imgResp = await fetch(candidateUrl, {
      headers: { "User-Agent": "Mozilla/5.0" },
    });
    if (!imgResp.ok) {
      throw new Error(`Failed downloading output image: HTTP ${imgResp.status}`);
    }
    return Buffer.from(await imgResp.arrayBuffer());
  }

  if (candidateB64) {
    const clean = candidateB64.includes(",") ? candidateB64.split(",")[1] : candidateB64;
    return Buffer.from(clean, "base64");
  }

  throw new Error(`Unsupported image output item: ${JSON.stringify(outItem).slice(0, 160)}`);
}

function estimateServerTokens(text) {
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

function buildGoogleChatRequest(model, messages, maxTokens, thinking = false) {
  const sysParts = [];
  const nonSys = [];
  for (const m of messages) {
    if (!m || typeof m.content !== "string") continue;
    if (m.role === "system") sysParts.push(m.content);
    else nonSys.push({ role: m.role, content: m.content });
  }

  let inputText = "";
  if (nonSys.length > 0) {
    const last = nonSys[nonSys.length - 1];
    inputText = last.content;
    const prior = nonSys.slice(0, -1);
    if (prior.length > 0) {
      const historyLines = prior.map(
        (m) => `${m.role === "user" ? "使用者" : "對方"}: ${m.content}`
      );
      sysParts.push(`【近期對話紀錄】\n${historyLines.join("\n")}`);
    }
  }

  const effectiveMaxTokens = thinking ? Math.max(1024, maxTokens) : maxTokens;
  const generationConfig = { max_output_tokens: effectiveMaxTokens };
  if (thinking) {
    if (model !== "gemini-2.5-flash-lite") {
      generationConfig.thinking_level = "medium";
    } else {
      generationConfig.thinking_level = "low";
    }
  } else if (MINIMAL_THINKING_MODELS.has(model)) {
    generationConfig.thinking_level = "minimal";
  } else if (LOW_THINKING_MODELS.has(model)) {
    generationConfig.thinking_level = "low";
  }

  const body = {
    model,
    input: inputText || "你好",
    generation_config: generationConfig,
  };
  if (sysParts.length > 0) {
    body.system_instruction = sysParts.join("\n\n");
  }
  return body;
}

function extractGoogleInteractionText(json) {
  if (typeof json?.output_text === "string" && json.output_text.trim()) {
    return json.output_text;
  }
  const chunks = [];
  if (Array.isArray(json?.steps)) {
    for (const step of json.steps) {
      if (step?.type === "model_output" && Array.isArray(step.content)) {
        for (const item of step.content) {
          if (item?.type === "text" && typeof item.text === "string") {
            chunks.push(item.text);
          }
        }
      }
    }
  }
  if (Array.isArray(json?.outputs)) {
    for (const item of json.outputs) {
      if (item?.type === "text" && typeof item.text === "string") {
        chunks.push(item.text);
      }
    }
  }
  return chunks.join("");
}

function extractGoogleInteractionImageB64(json) {
  if (typeof json?.output_image?.data === "string" && json.output_image.data) {
    return json.output_image.data;
  }
  if (Array.isArray(json?.steps)) {
    for (const step of json.steps) {
      if (Array.isArray(step?.content)) {
        for (const item of step.content) {
          if (item?.type === "image" && typeof item.data === "string" && item.data) {
            return item.data;
          }
        }
      }
    }
  }
  if (Array.isArray(json?.outputs)) {
    for (const item of json.outputs) {
      if (item?.type === "image" && typeof item.data === "string" && item.data) {
        return item.data;
      }
    }
  }
  const parts = json?.candidates?.[0]?.content?.parts;
  if (Array.isArray(parts)) {
    for (const p of parts) {
      if (typeof p?.inlineData?.data === "string" && p.inlineData.data) {
        return p.inlineData.data;
      }
    }
  }
  return null;
}

async function readJsonBody(req) {
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString("utf8").trim();
  return raw ? JSON.parse(raw) : {};
}

function sendJson(res, statusCode, payload) {
  res.statusCode = statusCode;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(payload));
}

function loadScenarioRefs(scenarioId) {
  const sc = DEBUG_SCENARIOS[scenarioId];
  if (!sc) return null;
  const loaded = [];
  for (const r of sc.refs) {
    if (!fs.existsSync(r.path)) {
      throw new Error(`Missing scenario ref file: ${r.path}`);
    }
    const b64 = fs.readFileSync(r.path).toString("base64");
    loaded.push({
      label: r.label,
      mimeType: "image/png",
      b64,
      dataUrl: `data:image/png;base64,${b64}`,
    });
  }
  return { ...sc, loaded };
}

function buildImagePayload(model, prompt, scenario) {
  if (scenario && scenario.loaded?.length) {
    const refUrls = scenario.loaded.map((r) => r.dataUrl);
    if (model.includes("seedream")) {
      return {
        model,
        prompt,
        reference_images: refUrls,
        size: scenario.size || "848*1264",
        output_format: "png",
        background: "opaque",
      };
    }
    if (model.includes("gpt-image")) {
      return {
        model,
        prompt,
        images: refUrls,
        quality: "low",
        size: "1024x1536",
        output_format: "jpeg",
        moderation: "low",
      };
    }
    if (model.includes("nano-banana")) {
      return {
        model,
        prompt,
        images: refUrls,
        aspect_ratio: scenario.aspectRatio || "2:3",
        resolution: "1k",
        ...(model.includes("2-lite") || model.includes("2.1") ? { thinking_level: "minimal" } : {}),
      };
    }
    return {
      model,
      prompt,
      images: refUrls,
      reference_images: refUrls,
    };
  }
  switch (model) {
    case "black-forest-labs/flux-schnell":
      return { model, prompt, size: "1024*1024", num_images: 1 };
    case "openai/gpt-image-2.5-flare/text-to-image":
      return { model, prompt, size: "1024x1024", quality: "low", output_format: "jpeg", n: 1 };
    case "krea-2-turbo/text-to-image":
      return { model, prompt, image_size: "square_hd", num_images: 1, output_format: "jpeg" };
    case "bytedance/seedream-v5.0-flash/text-to-image":
    case "bytedance/seedream-v5.5/text-to-image":
      return { model, prompt, size: "2048*2048", output_format: "jpeg" };
    case "google/nano-banana-2.1-developer/text-to-image":
      return { model, prompt, aspect_ratio: "1:1", resolution: "1k" };
    default:
      return { model, prompt };
  }
}

const devRedeemQuotas = new Map([
  ["NAGI-TEST", 5],
  ["NAGI-NAGI", 5],
  ["NAGI-BODY", 5],
  ["NAGI-2026", 5],
  ["NAGI-EMPTY", 0],
]);

function buildDevOfflineNpcReply({ npcId, npcName, relationshipLabel, moodHint, turnIndex, maxTurns, userMessage }) {
  const msg = String(userMessage || "").trim();
  if (Number(maxTurns) > 0 && Number(turnIndex) >= Number(maxTurns)) {
    if (String(npcId).includes("slot_2") || String(npcName).includes("蓮司")) {
      return "時間也差不多了，先忙你的吧，下次見面再細聊。";
    }
    if (String(npcId).includes("slot_3") || String(npcName).includes("健二")) {
      return "聊得挺順的，今天就先到這，有空再約去吹風。";
    }
    return "今天跟你聊完輕鬆不少，那我先去忙一下，回頭見。";
  }
  if (/累|忙|加班|工作|疲/.test(msg)) {
    return String(npcName).includes("蓮司")
      ? "最近案子確實有點趕，等這波結束我再去你那邊按一下。"
      : "辛苦了，別撐過頭，晚上記得早點泡個澡放鬆。";
  }
  if (/茶|喝|咖啡|吃|飯|酒/.test(msg)) {
    return String(npcName).includes("健二")
      ? "剛好我也想找點東西墊肚子，下次順路一起去喝一杯吧。"
      : "聽起來很不錯，下回有空的話我帶點小點心過去。";
  }
  if (/約|時段|時間|明天|週末|禮拜/.test(msg)) {
    return "我先記在行程裡，確定好空檔再傳訊息跟你敲時間。";
  }
  const pool = [
    String(moodHint || "").includes("溫")
      ? "剛剛好我也正在滑手機，跟你聊幾句心情穩多了。"
      : "嗯嗯，我懂你的意思，這陣子步調慢一點其實比較舒服。",
    `其實${String(relationshipLabel || "熟客")}這樣聊起來挺放鬆的，最近還順利嗎？`,
    "沒事沒事，手邊事情告一段落我就比較有空回你了。",
    "說得也是，等天氣再涼一點，去街角散個步應該很不錯。",
  ];
  const hash = Array.from(`${npcId}:${npcName}:${msg}`).reduce(
    (acc, ch) => (acc * 31 + ch.charCodeAt(0)) >>> 0,
    Number(turnIndex) || 1
  );
  return pool[hash % pool.length];
}

function atlasSpeedLabPlugin() {
  return {
    name: "nagi-atlas-speed-lab",
    configureServer(server) {
      server.middlewares.use("/__atlas_lab", async (req, res, next) => {
        const pathname = (req.url || "/").split("?")[0];
        const { atlasKey, geminiKey, deepseekKey } = resolveKeys(req);
        const allSecrets = [atlasKey, geminiKey, deepseekKey];

        if (req.method === "GET" && pathname === "/status") {
          const allRuns = readAllRunRecords();
          return sendJson(res, 200, {
            ok: true,
            hasEnvKey: Boolean(atlasKey || geminiKey || deepseekKey),
            hasAtlasKey: Boolean(atlasKey),
            hasGeminiKey: Boolean(geminiKey),
            hasDeepseekKey: Boolean(deepseekKey),
            savedRunsCount: allRuns.length,
          });
        }

        if (req.method === "POST" && pathname === "/redeem-check") {
          try {
            const body = await readJsonBody(req);
            const rawCode = String(body?.code || "").trim().toUpperCase();
            if (!/^NAGI-[A-Z0-9]{4,12}$/.test(rawCode)) {
              return sendJson(res, 400, {
                ok: false,
                error: "INVALID_CODE",
                message: "格式需為 NAGI-XXXX",
              });
            }
            const cur = devRedeemQuotas.has(rawCode) ? devRedeemQuotas.get(rawCode) : 3;
            if (cur <= 0) {
              return sendJson(res, 429, {
                ok: false,
                error: "QUOTA_EXHAUSTED",
                code: rawCode,
                remaining: 0,
                message: "此兌換碼次數已用盡",
              });
            }
            const nextRemaining = cur - 1;
            devRedeemQuotas.set(rawCode, nextRemaining);
            return sendJson(res, 200, {
              ok: true,
              code: rawCode,
              remaining: nextRemaining,
              tier: "body_lab_bonus",
              message: `兌換成功（剩餘 ${nextRemaining} 次）`,
            });
          } catch {
            return sendJson(res, 400, { ok: false, error: "BAD_REQUEST" });
          }
        }

        if (req.method === "POST" && pathname === "/npc-chat") {
          try {
            const body = await readJsonBody(req);
            const npcId = String(body?.npcId || "npc_unknown").slice(0, 32);
            const npcName = String(body?.npcName || "常客").slice(0, 24);
            const roleLabel = String(body?.roleLabel || "熟客").slice(0, 24);
            const relationshipLabel = String(body?.relationshipLabel || roleLabel || "熟客").slice(0, 24);
            const moodHint = String(body?.moodHint || "平穩放鬆").slice(0, 24);
            const playerDigest = Array.isArray(body?.playerDigest)
              ? body.playerDigest.filter((s) => typeof s === "string" && s.trim()).slice(0, 6)
              : [];
            const turnIndex = Math.max(1, Number(body?.turnIndex) || 1);
            const maxTurns = Math.max(1, Math.min(20, Number(body?.maxTurns) || 10));
            const venueName = String(body?.venueName || "凪 本店").slice(0, 32);
            const mode = body?.mode === "phone_text" ? "phone_text" : "in_person";
            const userMessage = String(body?.userMessage || "").trim().slice(0, 240);
            if (!userMessage) {
              return sendJson(res, 400, { ok: false, error: "EMPTY_MESSAGE" });
            }

            if (!deepseekKey) {
              const offline = buildDevOfflineNpcReply({
                npcId,
                npcName,
                relationshipLabel,
                moodHint,
                turnIndex,
                maxTurns,
                userMessage,
              });
              return sendJson(res, 200, {
                ok: true,
                reply: offline,
                viaLlm: false,
                model: "offline-fallback",
              });
            }

            const digestBlock =
              playerDigest.length > 0
                ? `你對對方的近期印象（自然記在心裡即可，切勿逐字背誦）：${playerDigest.join("；")}。`
                : "";
            const pacingHint =
              turnIndex >= maxTurns
                ? `這是本輪閒聊最後一句（第 ${turnIndex}/${maxTurns} 回），請自然地道別收尾。`
                : turnIndex >= maxTurns - 1
                  ? `已接近對話尾聲（第 ${turnIndex}/${maxTurns} 回），語氣可以稍微準備收尾。`
                  : `目前為自由閒聊第 ${turnIndex}/${maxTurns} 回。`;

            const rawHistory = Array.isArray(body?.history) ? body.history.slice(-8) : [];
            const messages = [
              {
                role: "system",
                content: [
                  `你是現代東京靜謐舒壓沙龍《凪》中的角色「${npcName}」（關係階段：${relationshipLabel}，此刻心境：${moodHint}）。`,
                  `目前場景：${venueName}；互動形式：${mode === "phone_text" ? "手機私訊傳訊息" : "現場面對面短聊"}。`,
                  digestBlock,
                  pacingHint,
                  "請用自然口語的繁體中文手機傳訊語氣回覆（1 到 2 句短句，合計不超過 48 個中文字）。",
                  "嚴禁使用書面引號「」『』\"\"、嚴禁旁白或動作描寫括號（）、嚴禁提及 AI、遊戲或系統字眼，內容保持清新日常（SFW / R17 安全線內）。",
                ]
                  .filter(Boolean)
                  .join("\n"),
              },
              ...rawHistory
                .filter((m) => m && typeof m.text === "string" && m.text.trim())
                .map((m) => ({
                  role: m.sender === "player" ? "user" : "assistant",
                  content: String(m.text).slice(0, 160),
                })),
              { role: "user", content: userMessage },
            ];

            const t0 = Date.now();
            const upstream = await fetch(DEEPSEEK_CHAT_URL, {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${deepseekKey}`,
              },
              body: JSON.stringify({
                model: "deepseek-chat",
                messages,
                max_tokens: 96,
                temperature: 0.82,
                stream: false,
              }),
              signal: AbortSignal.timeout(12000),
            });

            const data = await upstream.json().catch(() => ({}));
            if (!upstream.ok) {
              return sendJson(res, upstream.status, {
                ok: false,
                error: redactSecrets(data?.error?.message || `HTTP ${upstream.status}`, allSecrets),
              });
            }
            const rawReply = String(data?.choices?.[0]?.message?.content || "").trim();
            const cleanReply = rawReply.replace(/^["「『]+|["」』]+$/g, "").trim();
            return sendJson(res, 200, {
              ok: Boolean(cleanReply),
              reply: cleanReply || "剛剛有點走神，你再說一次？",
              viaLlm: true,
              model: "deepseek-chat",
              latencyMs: Date.now() - t0,
            });
          } catch (err) {
            return sendJson(res, 502, {
              ok: false,
              error: redactSecrets(err?.message || String(err), allSecrets),
            });
          }
        }

        if (req.method === "GET" && pathname.startsWith("/scenario-thumb/")) {
          const parts = pathname.slice("/scenario-thumb/".length).split("/");
          const sc = DEBUG_SCENARIOS[parts[0]];
          const idx = Number(parts[1]);
          const ref = sc?.refs?.[idx];
          if (!ref || !fs.existsSync(ref.path)) {
            res.statusCode = 404;
            res.end("Not found");
            return;
          }
          res.statusCode = 200;
          res.setHeader("Content-Type", "image/png");
          res.setHeader("Cache-Control", "public, max-age=3600");
          res.end(fs.readFileSync(ref.path));
          return;
        }

        if (req.method === "GET" && pathname === "/history") {
          const allRuns = readAllRunRecords();
          const summary = computeSummaryFromRuns(allRuns);
          const chatRuns = allRuns
            .filter((r) => r.kind === "chat" && r.ok)
            .slice(-12)
            .reverse();
          const imageRuns = allRuns
            .filter(
              (r) =>
                r.kind === "image" &&
                r.ok &&
                typeof r.savedFile === "string" &&
                fs.existsSync(path.join(SPEED_LAB_IMAGES_DIR, path.basename(r.savedFile)))
            )
            .slice(-12)
            .reverse();
          return sendJson(res, 200, {
            ok: true,
            totalSaved: allRuns.length,
            chatRuns,
            imageRuns,
            summary,
          });
        }

        if (req.method === "GET" && pathname.startsWith("/media/")) {
          const rawName = decodeURIComponent(pathname.slice("/media/".length));
          const safeName = path.basename(rawName);
          const filePath = path.join(SPEED_LAB_IMAGES_DIR, safeName);
          if (!safeName || !fs.existsSync(filePath)) {
            res.statusCode = 404;
            res.end("Not found");
            return;
          }
          const ext = path.extname(safeName).toLowerCase();
          const mime =
            ext === ".jpg" || ext === ".jpeg"
              ? "image/jpeg"
              : ext === ".webp"
                ? "image/webp"
                : "image/png";
          res.statusCode = 200;
          res.setHeader("Content-Type", mime);
          res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
          res.end(fs.readFileSync(filePath));
          return;
        }

        if (req.method === "POST" && pathname === "/chat") {
          const runId = `chat_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
          let provider = "atlas";
          let model = "";
          let mode = "stream";
          let userPrompt = "";
          const t0 = performance.now();

          try {
            const body = await readJsonBody(req);
            const parsed = parseProviderAndModel(body.model);
            provider = parsed.provider;
            model = parsed.model;
            const messages = Array.isArray(body.messages) ? body.messages : [];
            const stream = body.stream !== false;
            mode = body.mode || (stream ? "stream" : "json");
            const thinking = Boolean(body.thinking);
            const rawMaxTokens = Number(body.max_tokens) || 320;
            const maxTokens = thinking ? Math.max(1024, rawMaxTokens) : rawMaxTokens;

            const lastUser = [...messages].reverse().find((m) => m?.role === "user");
            userPrompt = typeof lastUser?.content === "string" ? lastUser.content : "";

            if (!model) {
              return sendJson(res, 400, { ok: false, error: "缺少模型名稱" });
            }

            if (provider === "google") {
              if (!geminiKey) {
                return sendJson(res, 400, { ok: false, error: "未設定 GEMINI_API_KEY" });
              }
              const googleBody = buildGoogleChatRequest(model, messages, maxTokens, thinking);
              googleBody.stream = stream;
              const endpoint = stream ? `${GOOGLE_INTERACTIONS_URL}?alt=sse` : GOOGLE_INTERACTIONS_URL;
              const upstream = await fetch(endpoint, {
                method: "POST",
                headers: {
                  "x-goog-api-key": geminiKey,
                  "Api-Revision": GOOGLE_API_REVISION,
                  "Content-Type": "application/json",
                },
                body: JSON.stringify(googleBody),
              });

              if (!upstream.ok) {
                const errText = redactSecrets((await upstream.text()).slice(0, 500), allSecrets);
                appendRunRecord({
                  id: runId,
                  ts: new Date().toISOString(),
                  kind: "chat",
                  provider,
                  model,
                  mode,
                  ok: false,
                  prompt: userPrompt,
                  error: errText,
                  totalMs: Math.round(performance.now() - t0),
                });
                return sendJson(res, upstream.status, { ok: false, error: errText });
              }

              if (stream && upstream.body) {
                res.statusCode = 200;
                res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
                res.setHeader("Cache-Control", "no-cache, no-transform");
                res.setHeader("Connection", "keep-alive");
                res.flushHeaders?.();

                const decoder = new TextDecoder();
                let sseBuf = "";
                let ttftMs = null;
                let fullReply = "";
                let usageTokens = null;

                for await (const chunk of upstream.body) {
                  sseBuf += decoder.decode(chunk, { stream: true });
                  const lines = sseBuf.split("\n");
                  sseBuf = lines.pop() ?? "";
                  for (const rawLine of lines) {
                    const line = rawLine.trim();
                    if (!line.startsWith("data:")) continue;
                    const payload = line.slice(5).trim();
                    if (!payload || payload === "[DONE]") continue;
                    try {
                      const ev = JSON.parse(payload);
                      let piece = "";
                      if (
                        ev?.event_type === "step.start" &&
                        ev?.step?.type === "model_output" &&
                        Array.isArray(ev?.step?.content)
                      ) {
                        for (const item of ev.step.content) {
                          if (item?.type === "text" && typeof item.text === "string") {
                            piece += item.text;
                          }
                        }
                      } else if (
                        ev?.event_type === "step.delta" &&
                        ev?.delta?.type === "text" &&
                        typeof ev?.delta?.text === "string"
                      ) {
                        piece = ev.delta.text;
                      } else if (
                        ev?.event_type === "interaction.completed" &&
                        typeof ev?.interaction?.usage?.total_output_tokens === "number"
                      ) {
                        usageTokens = ev.interaction.usage.total_output_tokens;
                      }

                      if (piece) {
                        if (ttftMs === null) ttftMs = Math.round(performance.now() - t0);
                        fullReply += piece;
                        res.write(
                          `data: ${JSON.stringify({ choices: [{ delta: { content: piece } }] })}\n\n`
                        );
                      }
                    } catch {
                      // skip partial line
                    }
                  }
                }

                const totalMs = Math.round(performance.now() - t0);
                const tokCount = usageTokens ?? estimateServerTokens(fullReply);
                const genWinSec = Math.max(0.05, (totalMs - (ttftMs ?? 0)) / 1000);
                const tps = Math.round(tokCount / genWinSec);

                if (usageTokens !== null) {
                  res.write(
                    `data: ${JSON.stringify({ choices: [], usage: { completion_tokens: usageTokens } })}\n\n`
                  );
                }
                res.write("data: [DONE]\n\n");
                res.end();

                appendRunRecord({
                  id: runId,
                  ts: new Date().toISOString(),
                  kind: "chat",
                  provider,
                  model,
                  mode,
                  ok: true,
                  prompt: userPrompt,
                  reply: fullReply.trim(),
                  ttftMs: ttftMs ?? totalMs,
                  totalMs,
                  tokens: tokCount,
                  tps,
                });
                return;
              }

              const json = await upstream.json();
              const totalMs = Math.round(performance.now() - t0);
              const fullReply = extractGoogleInteractionText(json);
              const tokCount =
                typeof json?.usage?.total_output_tokens === "number"
                  ? json.usage.total_output_tokens
                  : estimateServerTokens(fullReply);
              const tps = Math.round(tokCount / Math.max(0.05, totalMs / 1000));

              appendRunRecord({
                id: runId,
                ts: new Date().toISOString(),
                kind: "chat",
                provider,
                model,
                mode,
                ok: true,
                prompt: userPrompt,
                reply: fullReply.trim(),
                ttftMs: totalMs,
                totalMs,
                tokens: tokCount,
                tps,
              });

              return sendJson(res, 200, {
                ok: true,
                provider,
                serverElapsedMs: totalMs,
                choices: [{ message: { content: fullReply } }],
                usage: { completion_tokens: tokCount },
              });
            }

            // OpenAI-compatible provider: Atlas Cloud or DeepSeek Official
            const isDeepseek = provider === "deepseek";
            const chatApiKey = isDeepseek ? deepseekKey : atlasKey;
            const chatEndpoint = isDeepseek ? DEEPSEEK_CHAT_URL : ATLAS_CHAT_URL;
            if (!chatApiKey) {
              return sendJson(res, 400, {
                ok: false,
                error: isDeepseek ? "未設定 DEEPSEEK_API_KEY" : "未設定 ATLASCLOUD_API_KEY",
              });
            }
            const payload = {
              model,
              messages,
              stream,
              max_tokens: maxTokens,
            };
            if (!model.startsWith("google/gemini-3.") && !model.startsWith("google/gemini-4") && model !== "deepseek-reasoner") {
              payload.temperature = 0.75;
            }
            if (isDeepseek) {
              payload.thinking = { type: thinking ? "enabled" : "disabled" };
            } else if (model.startsWith("qwen/")) {
              payload.enable_thinking = thinking;
            }

            const upstream = await fetch(chatEndpoint, {
              method: "POST",
              headers: {
                Authorization: `Bearer ${chatApiKey}`,
                "Content-Type": "application/json",
              },
              body: JSON.stringify(payload),
            });

            if (!upstream.ok) {
              const errText = redactSecrets((await upstream.text()).slice(0, 500), allSecrets);
              appendRunRecord({
                id: runId,
                ts: new Date().toISOString(),
                kind: "chat",
                provider,
                model,
                mode,
                ok: false,
                prompt: userPrompt,
                error: errText,
                totalMs: Math.round(performance.now() - t0),
              });
              return sendJson(res, upstream.status, { ok: false, error: errText });
            }

            if (stream && upstream.body) {
              res.statusCode = 200;
              res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
              res.setHeader("Cache-Control", "no-cache, no-transform");
              res.setHeader("Connection", "keep-alive");
              res.flushHeaders?.();

              const decoder = new TextDecoder();
              let sseBuf = "";
              let ttftMs = null;
              let fullReply = "";
              let usageTokens = null;

              for await (const chunk of upstream.body) {
                res.write(chunk);
                sseBuf += decoder.decode(chunk, { stream: true });
                const lines = sseBuf.split("\n");
                sseBuf = lines.pop() ?? "";
                for (const rawLine of lines) {
                  const line = rawLine.trim();
                  if (!line.startsWith("data:")) continue;
                  const payloadStr = line.slice(5).trim();
                  if (!payloadStr || payloadStr === "[DONE]") continue;
                  try {
                    const ev = JSON.parse(payloadStr);
                    if (typeof ev?.usage?.completion_tokens === "number") {
                      usageTokens = ev.usage.completion_tokens;
                    }
                    const piece =
                      ev?.choices?.[0]?.delta?.content ??
                      ev?.choices?.[0]?.message?.content ??
                      "";
                    if (piece) {
                      if (ttftMs === null) ttftMs = Math.round(performance.now() - t0);
                      fullReply += piece;
                    }
                  } catch {
                    // ignore partial
                  }
                }
              }
              res.end();

              const totalMs = Math.round(performance.now() - t0);
              const tokCount = usageTokens ?? estimateServerTokens(fullReply);
              const genWinSec = Math.max(0.05, (totalMs - (ttftMs ?? 0)) / 1000);
              const tps = Math.round(tokCount / genWinSec);

              appendRunRecord({
                id: runId,
                ts: new Date().toISOString(),
                kind: "chat",
                provider,
                model,
                mode,
                ok: true,
                prompt: userPrompt,
                reply: fullReply.trim(),
                ttftMs: ttftMs ?? totalMs,
                totalMs,
                tokens: tokCount,
                tps,
              });
              return;
            }

            const data = await upstream.json();
            const totalMs = Math.round(performance.now() - t0);
            const fullReply = data?.choices?.[0]?.message?.content ?? "";
            const tokCount =
              typeof data?.usage?.completion_tokens === "number"
                ? data.usage.completion_tokens
                : estimateServerTokens(fullReply);
            const tps = Math.round(tokCount / Math.max(0.05, totalMs / 1000));

            appendRunRecord({
              id: runId,
              ts: new Date().toISOString(),
              kind: "chat",
              provider,
              model,
              mode,
              ok: true,
              prompt: userPrompt,
              reply: String(fullReply).trim(),
              ttftMs: totalMs,
              totalMs,
              tokens: tokCount,
              tps,
            });

            return sendJson(res, 200, {
              ok: true,
              provider,
              serverElapsedMs: totalMs,
              ...data,
            });
          } catch (err) {
            const msg = redactSecrets(err instanceof Error ? err.message : String(err), allSecrets);
            if (model) {
              appendRunRecord({
                id: runId,
                ts: new Date().toISOString(),
                kind: "chat",
                provider,
                model,
                mode,
                ok: false,
                prompt: userPrompt,
                error: msg,
                totalMs: Math.round(performance.now() - t0),
              });
            }
            return sendJson(res, 500, { ok: false, error: msg });
          }
        }

        if (req.method === "POST" && pathname === "/image") {
          const runId = `img_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
          let provider = "atlas";
          let model = "";
          let prompt = "";
          const t0 = performance.now();

          try {
            const body = await readJsonBody(req);
            const parsed = parseProviderAndModel(body.model);
            provider = parsed.provider;
            model = parsed.model;
            prompt = String(body.prompt || "").trim();
            const scenarioId = typeof body.scenarioId === "string" ? body.scenarioId.trim() : "";
            const scenario = scenarioId ? loadScenarioRefs(scenarioId) : null;
            if (!model || !prompt) {
              return sendJson(res, 400, { ok: false, error: "缺少模型名稱或提示詞" });
            }

            if (provider === "google") {
              if (!geminiKey) {
                return sendJson(res, 400, { ok: false, error: "未設定 GEMINI_API_KEY" });
              }
              const googleInput = scenario?.loaded?.length
                ? [
                    ...scenario.loaded.map((r) => ({
                      type: "image",
                      mime_type: r.mimeType,
                      data: r.b64,
                    })),
                    { type: "text", text: prompt },
                  ]
                : prompt;
              const googleBody = {
                model,
                input: googleInput,
                response_format: [
                  {
                    type: "image",
                    mime_type: "image/jpeg",
                    aspect_ratio: scenario?.aspectRatio || "1:1",
                  },
                ],
              };
              if (model === "gemini-3.1-flash-lite-image" || model === "gemini-3.1-flash-image") {
                googleBody.generation_config = { thinking_level: "minimal" };
              }

              const resp = await fetch(GOOGLE_INTERACTIONS_URL, {
                method: "POST",
                headers: {
                  "x-goog-api-key": geminiKey,
                  "Api-Revision": GOOGLE_API_REVISION,
                  "Content-Type": "application/json",
                },
                body: JSON.stringify(googleBody),
              });
              const apiMs = Math.round(performance.now() - t0);
              const rawText = await resp.text();
              let json;
              try {
                json = JSON.parse(rawText);
              } catch {
                json = { error: rawText };
              }

              if (!resp.ok) {
                const errMsg = redactSecrets(JSON.stringify(json).slice(0, 500), allSecrets);
                appendRunRecord({
                  id: runId,
                  ts: new Date().toISOString(),
                  kind: "image",
                  provider,
                  model,
                  ok: false,
                  prompt,
                  error: errMsg,
                  totalMs: apiMs,
                });
                return sendJson(res, resp.status, { ok: false, error: errMsg });
              }

              const b64 = extractGoogleInteractionImageB64(json);
              if (!b64) {
                const errMsg = redactSecrets(
                  `Google response had no image payload: ${JSON.stringify(json).slice(0, 320)}`,
                  allSecrets
                );
                appendRunRecord({
                  id: runId,
                  ts: new Date().toISOString(),
                  kind: "image",
                  provider,
                  model,
                  ok: false,
                  prompt,
                  error: errMsg,
                  totalMs: apiMs,
                });
                return sendJson(res, 502, { ok: false, error: errMsg });
              }

              const saved = saveImageBuffer(runId, Buffer.from(b64, "base64"));
              appendRunRecord({
                id: runId,
                ts: new Date().toISOString(),
                kind: "image",
                provider,
                model,
                ok: true,
                prompt,
                savedFile: saved.fileName,
                imageUrl: saved.localUrl,
                bytes: saved.bytes,
                submitMs: apiMs,
                totalMs: apiMs,
                pollCount: 0,
              });

              return sendJson(res, 200, {
                ok: true,
                provider,
                model,
                imageUrl: saved.localUrl,
                savedFile: saved.fileName,
                submitMs: apiMs,
                totalMs: apiMs,
                pollCount: 0,
              });
            }

            // Atlas provider
            if (!atlasKey) {
              return sendJson(res, 400, { ok: false, error: "未設定 ATLASCLOUD_API_KEY" });
            }

            const submitResp = await fetch(ATLAS_IMAGE_GEN_URL, {
              method: "POST",
              headers: {
                Authorization: `Bearer ${atlasKey}`,
                "Content-Type": "application/json",
              },
              body: JSON.stringify(buildImagePayload(model, prompt, scenario)),
            });
            const submitMs = performance.now() - t0;

            const submitRaw = await submitResp.text();
            let submitJson;
            try {
              submitJson = JSON.parse(submitRaw);
            } catch {
              submitJson = { error: submitRaw };
            }

            if (!submitResp.ok) {
              const errMsg = redactSecrets(JSON.stringify(submitJson).slice(0, 500), allSecrets);
              appendRunRecord({
                id: runId,
                ts: new Date().toISOString(),
                kind: "image",
                provider,
                model,
                ok: false,
                prompt,
                error: errMsg,
                totalMs: Math.round(performance.now() - t0),
              });
              return sendJson(res, submitResp.status, { ok: false, error: errMsg });
            }

            let finalOutput = null;
            let pollCount = 0;
            let apiMs = Math.round(performance.now() - t0);
            const data = submitJson?.data ?? submitJson;

            if (Array.isArray(data?.outputs) && data.outputs[0]) {
              finalOutput = data.outputs[0];
            } else {
              const pid = data?.id;
              if (!pid) {
                const errMsg = redactSecrets(
                  `Missing prediction id: ${JSON.stringify(submitJson).slice(0, 300)}`,
                  allSecrets
                );
                return sendJson(res, 502, { ok: false, error: errMsg });
              }

              const deadline = performance.now() + 90_000;
              while (performance.now() < deadline) {
                await new Promise((r) => setTimeout(r, 220));
                pollCount += 1;
                const pollResp = await fetch(`${ATLAS_IMAGE_POLL_URL}${encodeURIComponent(pid)}`, {
                  method: "GET",
                  headers: { Authorization: `Bearer ${atlasKey}` },
                });
                const pollRaw = await pollResp.text();
                let pollJson;
                try {
                  pollJson = JSON.parse(pollRaw);
                } catch {
                  pollJson = { error: pollRaw };
                }
                if (!pollResp.ok) {
                  const errMsg = redactSecrets(JSON.stringify(pollJson).slice(0, 500), allSecrets);
                  return sendJson(res, pollResp.status, { ok: false, error: errMsg });
                }

                const pollData = pollJson?.data ?? pollJson;
                const status = String(pollData?.status || "").toLowerCase();
                const outputs = Array.isArray(pollData?.outputs) ? pollData.outputs : [];
                if ((status === "completed" || status === "succeeded") && outputs[0]) {
                  apiMs = Math.round(performance.now() - t0);
                  finalOutput = outputs[0];
                  break;
                }
                if (["failed", "canceled", "cancelled", "error"].includes(status)) {
                  const errMsg = redactSecrets(
                    String(pollData?.error || JSON.stringify(pollData)).slice(0, 500),
                    allSecrets
                  );
                  appendRunRecord({
                    id: runId,
                    ts: new Date().toISOString(),
                    kind: "image",
                    provider,
                    model,
                    ok: false,
                    prompt,
                    error: errMsg,
                    totalMs: Math.round(performance.now() - t0),
                    pollCount,
                  });
                  return sendJson(res, 502, { ok: false, error: errMsg });
                }
              }

              if (!finalOutput) {
                return sendJson(res, 504, {
                  ok: false,
                  error: `Timeout after 90s (${pollCount} polls)`,
                });
              }
            }

            const imgBuf = await extractAtlasOutputBuffer(finalOutput);
            const saved = saveImageBuffer(runId, imgBuf);
            appendRunRecord({
              id: runId,
              ts: new Date().toISOString(),
              kind: "image",
              provider,
              model,
              ok: true,
              prompt,
              savedFile: saved.fileName,
              imageUrl: saved.localUrl,
              bytes: saved.bytes,
              submitMs: Math.round(submitMs),
              totalMs: apiMs,
              pollCount,
            });

            return sendJson(res, 200, {
              ok: true,
              provider,
              model,
              imageUrl: saved.localUrl,
              savedFile: saved.fileName,
              submitMs: Math.round(submitMs),
              totalMs: apiMs,
              pollCount,
            });
          } catch (err) {
            const msg = redactSecrets(err instanceof Error ? err.message : String(err), allSecrets);
            if (model) {
              appendRunRecord({
                id: runId,
                ts: new Date().toISOString(),
                kind: "image",
                provider,
                model,
                ok: false,
                prompt,
                error: msg,
                totalMs: Math.round(performance.now() - t0),
              });
            }
            return sendJson(res, 500, { ok: false, error: msg });
          }
        }

        next();
      });
    },
  };
}

function registryAutoSyncPlugin() {
  let timer = null;
  const triggerSync = (server) => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      const res = syncRegistryWorkspace();
      if (res.ok && server) {
        server.ws.send({ type: "full-reload" });
      }
    }, 60);
  };

  return {
    name: "nagi-registry-autosync",
    buildStart() {
      const res = syncRegistryWorkspace();
      if (!res.ok) {
        throw new Error(`Registry sync failed:\n${res.errors.join("\n")}`);
      }
    },
    configureServer(server) {
      const watchTargets = [
        path.resolve("registry"),
        path.resolve("public/characters"),
        path.resolve("assets-src/characters"),
      ];
      for (const dir of watchTargets) {
        fs.mkdirSync(dir, { recursive: true });
        server.watcher.add(dir);
      }
      server.watcher.on("change", (file) => {
        if (file.includes("roster-baseline.json") || file.includes("CHARACTER_ROSTER.md")) return;
        if (file.includes(path.sep + "registry" + path.sep) || file.includes(path.sep + "characters" + path.sep)) {
          triggerSync(server);
        }
      });
      server.watcher.on("add", (file) => {
        if (file.includes(path.sep + "characters" + path.sep)) triggerSync(server);
      });
      server.watcher.on("unlink", (file) => {
        if (file.includes(path.sep + "characters" + path.sep)) triggerSync(server);
      });
    },
  };
}

export default defineConfig({
  plugins: [registryAutoSyncPlugin(), atlasSpeedLabPlugin(), react(), tailwindcss()],
  server: {
    port: 5180,
    strictPort: true,
    watch: {
      ignored: ['**/public/sims-generated/**', '**/sandbox/**'],
    },
  },
});

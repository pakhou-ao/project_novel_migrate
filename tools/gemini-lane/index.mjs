import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { WORKSPACE_ROOT, loadWorkspaceConfig, parseEnvFile } from "../lib/config.mjs";
import { sha256File, writeReceipt } from "../lib/receipt.mjs";
import { resolveActiveHubRoot } from "../drive-hub/index.mjs";
import { syncRegistryWorkspace } from "../registry/index.mjs";

const __filename = fileURLToPath(import.meta.url);

const GOOGLE_INTERACTIONS_URL = "https://generativelanguage.googleapis.com/v1beta/interactions";
const GOOGLE_API_REVISION = "2026-05-20";
const DEEPSEEK_CHAT_URL = "https://api.deepseek.com/v1/chat/completions";

const NSFW_PATH_GUARD = /(^|[\\/._-])(vault|nsfw|r18|nude)([\\/._-]|$)|\.bin$/i;
const PACK_SPOILER_DENY = new Set(["registry/characters.json"]);
const PROTECTED_WRITE_EXACT = new Set([
  ".env",
  ".env.example",
  ".gitignore",
  "agents.md",
  "workspace.config.json",
  "package.json",
  "package-lock.json",
]);
const PROTECTED_PREFIXES = [
  ".git/",
  ".github/",
  ".vscode/",
  ".agents/",
  "node_modules/",
  "dist/",
  "tools/",
];
const STRIPPED_CHILD_ENV_KEYS = [
  "ATLASCLOUD_API_KEY",
  "DEEPSEEK_API_KEY",
  "GEMINI_API_KEY",
  "CIVITAI_API_TOKEN",
  "CF_PREVIEW_KEY",
  "NAGI_VAULT_KEY",
  "GH_TOKEN",
  "GITHUB_TOKEN",
];

const STATE_PATH = path.join(WORKSPACE_ROOT, "logs", "gemini-lane-state.json");
const BACKUPS_DIR = path.join(WORKSPACE_ROOT, "logs", "gemini-backups");
const WATCH_LOCK_PATH = path.join(WORKSPACE_ROOT, "logs", "gemini-watch.lock.json");
const LAST_QA_REPORT_PATH = path.join(WORKSPACE_ROOT, "logs", "LAST_QA_REPORT.md");
const LANE_ARCHIVE_DIR = path.join(WORKSPACE_ROOT, "logs", "lane-archive");
const EVENTS_PATH = path.join(WORKSPACE_ROOT, "logs", "pending-agent-events.json");
const APPLY_LOCK_DIR = path.join(WORKSPACE_ROOT, "logs", "gemini-apply.lock");

function stamp() {
  return new Date().toISOString().replace(/[-:]/g, "").replace(/\..+/, "").replace("T", "-");
}

function normRel(p) {
  return String(p || "").replace(/\\/g, "/").replace(/^\.\//, "").trim();
}

function sha256Text(text) {
  return crypto.createHash("sha256").update(String(text), "utf8").digest("hex");
}

function parseFlags(argv) {
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const eq = a.indexOf("=");
      if (eq !== -1) flags[a.slice(2, eq)] = a.slice(eq + 1);
      else if (i + 1 < argv.length && !argv[i + 1].startsWith("--")) flags[a.slice(2)] = argv[++i];
      else flags[a.slice(2)] = true;
    }
  }
  return flags;
}

function redactSecrets(text, extraSecrets = []) {
  const envMap = parseEnvFile(path.join(WORKSPACE_ROOT, ".env"));
  const secrets = [
    ...Object.values(envMap),
    ...STRIPPED_CHILD_ENV_KEYS.map((k) => process.env[k] || ""),
    ...extraSecrets,
  ];
  let out = String(text ?? "");
  for (const s of secrets) {
    if (typeof s === "string" && s.trim().length >= 6) {
      out = out.split(s.trim()).join("[REDACTED]");
    }
  }
  return out;
}

function validateWorkspaceRelPath(rawPath, mode = "write", rootDir = WORKSPACE_ROOT) {
  const input = String(rawPath || "").trim();
  if (!input) return { ok: false, reason: "Empty path" };
  if (/^[a-zA-Z]:[\\/]/.test(input) || input.startsWith("/") || input.startsWith("\\")) {
    return { ok: false, reason: `Absolute path forbidden: '${input}'` };
  }
  const abs = path.resolve(rootDir, input);
  const relRaw = path.relative(rootDir, abs);
  if (!relRaw || relRaw.startsWith("..") || path.isAbsolute(relRaw)) {
    return { ok: false, reason: `Path escapes workspace: '${input}'` };
  }
  const rel = relRaw.replace(/\\/g, "/");
  const lower = rel.toLowerCase();
  const baseName = path.posix.basename(lower);

  if (NSFW_PATH_GUARD.test(rel)) {
    return { ok: false, reason: `Blocked by SFW/NSFW guard: '${rel}'` };
  }
  if (lower.includes("project_novel_dsh") || lower.includes("d:/project_novel")) {
    return { ok: false, reason: `Blocked legacy/DSH reference: '${rel}'` };
  }
  if (baseName === ".env" || baseName.startsWith(".env")) {
    if (!(mode === "pack" && lower === ".env.example")) {
      return { ok: false, reason: `Secret .env access denied: '${rel}'` };
    }
  }
  if (mode === "pack" && PACK_SPOILER_DENY.has(lower)) {
    return { ok: false, reason: `Spoiler-protected registry blocked from Drive pack: '${rel}'` };
  }
  if (mode === "write") {
    if (PROTECTED_WRITE_EXACT.has(lower)) {
      return { ok: false, reason: `Protected system file cannot be overwritten: '${rel}'` };
    }
    for (const prefix of PROTECTED_PREFIXES) {
      if (lower.startsWith(prefix)) {
        return { ok: false, reason: `Protected system directory cannot be modified: '${rel}'` };
      }
    }
  }
  return { ok: true, rel, abs };
}

function loadState() {
  if (!fs.existsSync(STATE_PATH)) {
    return { appliedClipboardHashes: [], history: [], lastQa: null, lastBoards: [] };
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(STATE_PATH, "utf8"));
    return {
      appliedClipboardHashes: Array.isArray(parsed.appliedClipboardHashes) ? parsed.appliedClipboardHashes : [],
      history: Array.isArray(parsed.history) ? parsed.history : [],
      lastQa: parsed.lastQa || null,
      lastBoards: Array.isArray(parsed.lastBoards) ? parsed.lastBoards : [],
    };
  } catch {
    return { appliedClipboardHashes: [], history: [], lastQa: null, lastBoards: [] };
  }
}

function saveState(state) {
  fs.mkdirSync(path.dirname(STATE_PATH), { recursive: true });
  const trimmed = {
    appliedClipboardHashes: state.appliedClipboardHashes.slice(-60),
    history: state.history.slice(-30),
    lastQa: state.lastQa || null,
    lastBoards: (state.lastBoards || []).slice(-12),
  };
  fs.writeFileSync(STATE_PATH, JSON.stringify(trimmed, null, 2) + "\n", "utf8");
}

function loadEventsStore() {
  if (!fs.existsSync(EVENTS_PATH)) {
    return { events: [], acknowledgedPrKeys: [] };
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(EVENTS_PATH, "utf8"));
    return {
      events: Array.isArray(parsed.events) ? parsed.events : [],
      acknowledgedPrKeys: Array.isArray(parsed.acknowledgedPrKeys) ? parsed.acknowledgedPrKeys : [],
    };
  } catch {
    return { events: [], acknowledgedPrKeys: [] };
  }
}

function saveEventsStore(store) {
  fs.mkdirSync(path.dirname(EVENTS_PATH), { recursive: true });
  const trimmed = {
    events: (store.events || []).slice(-40),
    acknowledgedPrKeys: (store.acknowledgedPrKeys || []).slice(-60),
  };
  fs.writeFileSync(EVENTS_PATH, JSON.stringify(trimmed, null, 2) + "\n", "utf8");
}

function recordAgentEvent({ packetId, lane, status, prUrl = null, touched = [], reason = null }, flags = {}) {
  if (flags["hub-root"] && !flags["emit-events"]) return null;
  const store = loadEventsStore();
  const entry = {
    id: `${stamp()}_${packetId}`,
    ts: new Date().toISOString(),
    packetId,
    lane,
    status,
    prUrl: prUrl || null,
    touched: Array.isArray(touched) ? touched : [],
    reason: reason ? redactSecrets(String(reason)) : null,
    notifiedHook: false,
    handledBySteward: false,
  };
  store.events.push(entry);
  saveEventsStore(store);
  return entry;
}

async function withApplyLock(fn) {
  fs.mkdirSync(path.dirname(APPLY_LOCK_DIR), { recursive: true });
  const deadline = Date.now() + 5000;
  while (true) {
    try {
      fs.mkdirSync(APPLY_LOCK_DIR);
      break;
    } catch (err) {
      if (err?.code !== "EEXIST") throw err;
      try {
        const st = fs.statSync(APPLY_LOCK_DIR);
        if (Date.now() - st.mtimeMs > 5 * 60 * 1000) {
          fs.rmSync(APPLY_LOCK_DIR, { recursive: true, force: true });
          continue;
        }
      } catch {
        continue;
      }
      if (Date.now() >= deadline) {
        throw new Error("Timed out waiting for gemini-apply.lock");
      }
      await new Promise((r) => setTimeout(r, 150));
    }
  }
  try {
    return await fn();
  } finally {
    fs.rmSync(APPLY_LOCK_DIR, { recursive: true, force: true });
  }
}

function readSafeFileBlock(relPath) {
  const check = validateWorkspaceRelPath(relPath, "pack");
  if (!check.ok) return `> [BLOCKED: ${check.reason}]`;
  if (!fs.existsSync(check.abs)) return `> [MISSING: \`${check.rel}\`]`;
  const ext = path.extname(check.abs).slice(1) || "text";
  const content = fs.readFileSync(check.abs, "utf8");
  const hash = sha256File(check.abs);
  return [
    `### \`${check.rel}\` (sha256: \`${hash.slice(0, 16)}...\`, full: \`${hash}\`)`,
    "",
    `\`\`\`\`${ext}`,
    content.trimEnd(),
    "````",
    "",
  ].join("\n");
}

function walkFiles(dirRel) {
  const absDir = path.resolve(WORKSPACE_ROOT, dirRel);
  if (!fs.existsSync(absDir)) return [];
  const results = [];
  for (const entry of fs.readdirSync(absDir, { withFileTypes: true })) {
    const rel = normRel(path.join(dirRel, entry.name));
    if (entry.isDirectory()) {
      if (entry.name.startsWith(".") || entry.name === "__pycache__" || entry.name === "node_modules") continue;
      results.push(...walkFiles(rel));
    } else {
      const chk = validateWorkspaceRelPath(rel, "pack");
      if (chk.ok) results.push(chk.rel);
    }
  }
  return results.sort();
}

function buildShaIndexTable(relPaths) {
  const rows = ["| File | SHA-256 (copy into `baseSha256`) | Bytes |", "| :--- | :--- | ---: |"];
  for (const rel of relPaths) {
    const chk = validateWorkspaceRelPath(rel, "pack");
    if (!chk.ok || !fs.existsSync(chk.abs)) continue;
    const stat = fs.statSync(chk.abs);
    rows.push(`| \`${chk.rel}\` | \`${sha256File(chk.abs)}\` | ${stat.size} |`);
  }
  return rows.join("\n");
}

function resolveHubRootWithOverride(flags) {
  if (typeof flags["hub-root"] === "string" && flags["hub-root"].trim()) {
    const root = path.resolve(WORKSPACE_ROOT, flags["hub-root"].trim());
    for (const sub of [
      "00_smoke_temp",
      "01_mobile_review",
      "03_from_gemini_web",
      "04_flow_exchange",
      "05_art_vault",
    ]) {
      fs.mkdirSync(path.join(root, sub), { recursive: true });
    }
    return { root, mode: "test_override" };
  }
  return resolveActiveHubRoot();
}

function renderProtocolPack() {
  return [
    "# 00 — Project Nagi: Multi-Lane Gemini Web Protocol & Boundaries",
    "",
    `- Generated At: \`${new Date().toISOString()}\``,
    "- Purpose: Single-read rulebook enabling **multiple parallel Gemini Web chats** to work on distinct lanes without colliding or touching secrets.",
    "",
    "## 1. Execution Split: Gemini Web Linux Sandbox vs. Local Windows PC",
    "- **Inside Gemini Web (Linux Python Sandbox)**:",
    "  - USE IT FOR: validating JSON syntax/schemas, computing 3D procedural vertex/UV math (`buildMeshGenerator`), rendering PIL/matplotlib 3D wireframe pose mannequin prototypes, auditing `vn-scripts.json` branches, and dry-running layout algorithms.",
    "  - DO NOT USE IT FOR: running `npm install`, `vite`, Playwright, or calling external APIs (`api.deepseek.com`, `generativelanguage.googleapis.com`). Your sandbox has no `.env` keys and no connection to `localhost:5180`.",
    "- **On Local Windows PC (Antigravity `Nagi PR & Drive Steward` + `npm run inspect`)**:",
    "  - Automatically picks up `nagi_lane_packet_v1` JSON files dropped into `Nagi_Hub/03_from_gemini_web/` (no manual clipboard copy-paste needed), validates security guards & `baseSha256` / `patches` locks inside an isolated git worktree (`lane/<packetId>`), runs `registry validate` + `tsc --noEmit` + `qa-smoke` without touching `main`, auto-rolls back cleanly on `QA_FAIL`, or removes the relay file from Drive, pushes the branch, opens a GitHub PR, and Squash-Merges once `nagi-ci.yml` passes.",
    "",
    "## 2. Lane Isolation & Conflict Avoidance",
    "| Lane Name | Recommended Scope |",
    "| :--- | :--- |",
    "| `art-pipeline` | `pipelines/**`, `sandbox/art_*/**`, declarative `flow_pack` / `api_batch` / `board` specs |",
    "| `qa-audit` | `pipelines/qa/**`, `docs/**` |",
    "| `scene-3d` | `src/ui/build/**`, `src/ui/scene/**`, `jsonMerges` into `registry/venues.json` or `registry/map-layout.json` |",
    "| `vn-story` | `jsonMerges` into `registry/vn-scripts.json`, modular story scripts |",
    "| `core-ui` | `src/core/**`, `src/ui/**`, `registry/gameplay-config.json`, `docs/**` |",
    "",
    "- **Write Permissions**: `docs/**`, `pipelines/**` (including `pipelines/qa/**`), `registry/**`, `src/**`, and `sandbox/**` are writable by lane packets; `tools/**`, `.github/**`, `.vscode/**`, `.agents/**`, and `.env*` are strictly blocked.",
    "",
    "- **Editing existing files**: Prefer `patches` (`edits: [{ target, replacement }]`) or copy the target file's SHA-256 from your mounted GitHub repository into `baseSha256` (or leave `baseSha256: null` when using unique `patches` targets). If another lane updated that snippet meanwhile, local `apply` aborts atomically with `CONFLICT_STALE_BASE` (zero partial writes).",
    "- **Adding items to shared registries (`vn-scripts.json`, `venues.json`)**: Prefer `jsonMerges` with a RFC 6901 JSON Pointer (e.g., `\"/nodes/cafe_morning_01\"`) instead of rewriting the whole file so parallel chats never collide.",
    "",
    "## 3. Output Format: `nagi_lane_packet_v1` (Direct Drive Drop Only)",
    "Save your output directly as a `.json` file into Google Drive `Nagi_Hub/03_from_gemini_web/<lane>_<slug>.json` (do NOT ask the user to copy JSON to clipboard).",
    "",
    "````json",
    JSON.stringify(
      {
        format: "nagi_lane_packet_v1",
        packetId: "scene3d_cafe_counter_01",
        lane: "scene-3d",
        summary: "Add cedar counter preset and update venue room note",
        writes: [
          {
            path: "pipelines/sample_guide.py",
            baseSha256: null,
            content: "# file contents here\n",
          },
        ],
        jsonMerges: [
          {
            path: "registry/vn-scripts.json",
            pointer: "/nodes/example_node_01",
            value: { id: "example_node_01", title: "Example" },
          },
        ],
        jobs: [
          { kind: "flow_pack", specPath: "sandbox/flow_test/batch.json" },
          { kind: "api_batch", specPath: "sandbox/api_test/api_batch.json" },
          { kind: "board", specPath: "sandbox/api_test/board_spec.json", smoke: true },
        ],
      },
      null,
      2
    ),
    "````",
    "",
    "## 4. Security & Spoiler Rules (Non-Negotiable)",
    "- NEVER ask for `.env`, `GEMINI_API_KEY`, `DEEPSEEK_API_KEY`, or `ATLASCLOUD_API_KEY`. Local tools inject keys exclusively from local `.env` at execution time.",
    "- `ATLASCLOUD_API_KEY` and `dsh` are strictly reserved for NSFW pipelines on `D:/project_novel_dsh` and are NEVER callable via `gemini-lane`.",
    "- `registry/characters.json` is omitted from Drive packs to preserve blind-playthrough spoilers; reference only non-spoiler IDs from `public/generated/roster-baseline.json` (`@char:<id>` placeholders for pipelines).",
    "",
    "---",
    "",
    readSafeFileBlock("AGENTS.md"),
    readSafeFileBlock("docs/UI_STANDARD.md"),
    readSafeFileBlock(".env.example"),
  ].join("\n");
}

function renderRegistryPack() {
  syncRegistryWorkspace();
  return [
    "# 01 — Registry Single Source of Truth & Spoiler-Safe Baseline",
    "",
    `- Generated At: \`${new Date().toISOString()}\``,
    "> Note: `registry/characters.json` is excluded from Drive packs to prevent spoilers. Use `public/generated/roster-baseline.json` + `registry/characters.schema.json`.",
    "",
    readSafeFileBlock("registry/appearance.json"),
    readSafeFileBlock("registry/tags.json"),
    readSafeFileBlock("registry/characters.schema.json"),
    readSafeFileBlock("public/generated/roster-baseline.json"),
    readSafeFileBlock("registry/gameplay-config.schema.json"),
    readSafeFileBlock("registry/gameplay-config.json"),
    readSafeFileBlock("registry/venues.schema.json"),
  ].join("\n");
}

function renderArtPipelinePack() {
  const pipelineFiles = walkFiles("pipelines").filter((f) => /\.(py|mjs|js|ts|md|json)$/i.test(f));
  const pipelineBlocks = pipelineFiles.length
    ? pipelineFiles.map((f) => readSafeFileBlock(f)).join("\n")
    : "> *(No files in `pipelines/` yet — create new modular pipeline scripts here via `nagi_lane_packet_v1`.)*\n";

  const flowExample = {
    format: "nagi_flow_batch_v2",
    batchId: "outfit_swap_smoke_01",
    targetLocalDir: "sandbox/art_outfit_smoke",
    jobs: [
      {
        id: "base_pose",
        outFile: "01_base_pose.png",
        aspectRatio: "2:3",
        prompt: "Clean cel-shaded anime character pose reference...",
        refs: ["assets-src/characters/sample/base.png"],
      },
      {
        id: "outfit_apply",
        outFile: "02_outfit_applied.png",
        aspectRatio: "2:3",
        prompt: "Keep exact face and pose from @job:base_pose, dress in tailored salon uniform...",
        refs: ["@job:base_pose", "assets-src/outfits/salon_uniform.png"],
      },
    ],
  };

  const apiBatchExample = {
    format: "nagi_api_batch_v1",
    batchId: "chibi_proto_01",
    outDir: "sandbox/art_chibi_proto",
    autoBoard: true,
    tasks: [
      {
        id: "chibi_01",
        type: "gemini_image",
        model: "nano-banana-2-lite",
        prompt: "2.5-head chibi proportion full-body sprite on pure white #FFFFFF background...",
        refs: ["public/characters/boss/everyday.webp"],
        outFile: "chibi_01.png",
      },
      {
        id: "vn_draft_01",
        type: "deepseek_text",
        system: "You are writing concise Traditional Chinese dialogue for Project Nagi.",
        prompt: "Write a 4-line calm evening greeting at spa_hq_lobby.",
        outFile: "vn_draft_01.txt",
      },
    ],
  };

  const boardExample = {
    mode: "flow",
    title: "Pose CG Stability Matrix",
    environment: { model: "Nano Banana 2.1", aspect: "2:3", pipeline: "pose_cg_v1" },
    stage_labels: ["1. Char Ref", "2. 3D Mannequin", "3. Output CG"],
    out_base: "pose_cg_board",
    rows: [
      {
        row_label: "Shot #01",
        badge: "PASS",
        badge_tone: "ok",
        prompt: "Keep identity from Image 1, follow 3D camera & limb angle from Image 2, ==warm indoor tungsten lighting==.",
        stages: ["ref_char.png", "guide_3d.png", "out_01.png"],
      },
    ],
  };

  return [
    "# 02 — Artwork Pipelines Kit (換裝 / Chibi化 / Pose CG / VN Text Batch)",
    "",
    `- Generated At: \`${new Date().toISOString()}\``,
    "",
    "## Supported Local Pipeline Contracts",
    "1. **Google Flow DAG (`flow_pack` -> `nagi_flow_batch_v2`)**: Stages `batch.json` + local refs into `Nagi_Hub/04_flow_exchange/<batchId>/`. Supports `@job:<upstreamId>` chaining.",
    "2. **Budget-Capped SFW API Batch (`api_batch` -> `nagi_api_batch_v1`)**: Runs locally using `.env` (`GEMINI_API_KEY` / `DEEPSEEK_API_KEY` only, capped by default at `maxImages=4`, `maxText=8`). Automatically builds a 1-image `_phone.jpg` contact sheet and pushes it to `Nagi_Hub/00_smoke_temp/<packetId>/` so you can visually inspect results from Drive!",
    "3. **Matting (`remove_bg`)**: `tools/media/remove_bg.py --input <dir|file> --output <dir> [--preset v2_choke1px]`.",
    "4. **Review Board (`board`)**: `tools/board/one_image_board.py` (`gallery` / `flow` / `matrix` modes).",
    "",
    "### Schema Example: `nagi_flow_batch_v2`",
    "````json",
    JSON.stringify(flowExample, null, 2),
    "````",
    "",
    "### Schema Example: `nagi_api_batch_v1`",
    "````json",
    JSON.stringify(apiBatchExample, null, 2),
    "````",
    "",
    "### Schema Example: `one_image_board.py` (`flow` mode; also supports `gallery` and `matrix`)",
    "````json",
    JSON.stringify(boardExample, null, 2),
    "````",
    "",
    readSafeFileBlock("tools/manifest.json"),
    readSafeFileBlock("docs/SYSTEM_ARCHITECTURE.md"),
    "## Existing `pipelines/` Files",
    "",
    pipelineBlocks,
  ].join("\n");
}

function renderScene3dPack() {
  const buildFiles = walkFiles("src/ui/build");
  const sceneFiles = walkFiles("src/ui/scene");
  const coreSceneContracts = [
    "registry/venues.json",
    "src/ui/build/buildModeTypes.ts",
    "src/ui/build/buildMeshGenerator.ts",
    "src/ui/build/homeLoftPresets.ts",
    "src/ui/scene/roomFurnitureHotspots.ts",
    "src/ui/scene/bakedVenueManifest.ts",
    "src/ui/scene/chibi/chibiSkeleton.ts",
    "src/ui/sims/meshMorphEngine.ts",
  ];
  return [
    "# 03 — 3D Furniture, Isometric Scenes, Chibi Rig & Venues Pack",
    "",
    `- Generated At: \`${new Date().toISOString()}\``,
    "",
    "## File Inventory & SHA-256 Index (`src/ui/build/**` & `src/ui/scene/**`)",
    buildShaIndexTable([...buildFiles, ...sceneFiles]),
    "",
    "## Key Contracts & `registry/venues.json`",
    "",
    ...coreSceneContracts.map((f) => readSafeFileBlock(f)),
  ].join("\n");
}

function renderVnCorePack() {
  const coreFiles = walkFiles("src/core");
  const keyCoreFiles = [
    "registry/vn-scripts.json",
    "src/core/types.ts",
    "src/core/vnEngine.ts",
    "src/core/socialCheck.ts",
    "src/core/session.ts",
    "src/core/director.ts",
    "src/core/engine.ts",
  ];
  return [
    "# 04 — VN Scripts & Core Engine Pack",
    "",
    `- Generated At: \`${new Date().toISOString()}\``,
    "",
    "## File Inventory & SHA-256 Index (`src/core/**`)",
    buildShaIndexTable(coreFiles),
    "",
    "## Key Core Modules & `registry/vn-scripts.json`",
    "",
    ...keyCoreFiles.map((f) => readSafeFileBlock(f)),
  ].join("\n");
}

function renderLiveStatusPack(state, hubRoot) {
  const editableFiles = [
    ...new Set([
      ...walkFiles("docs"),
      ...walkFiles("registry").filter((f) => !PACK_SPOILER_DENY.has(f.toLowerCase())),
      ...walkFiles("pipelines"),
      ...walkFiles("src/core"),
      ...walkFiles("src/ui"),
    ]),
  ].sort();

  const qaSection = state.lastQa
    ? [
        `- Last QA Run: \`${state.lastQa.ts}\` (overall: **${state.lastQa.ok ? "PASS" : "FAIL"}**)`,
        ...state.lastQa.checks.map((c) =>
          [
            `### Check: \`${c.name}\` -> ${c.ok ? "PASS" : `FAIL (exit ${c.code})`}`,
            "````text",
            (c.output || "(no output)").trimEnd(),
            "````",
            "",
          ].join("\n")
        ),
      ].join("\n")
    : "- No `gemini-lane apply` QA run recorded yet.\n";

  const historyRows = state.history.length
    ? [
        "| Time | Packet ID | Lane | Status | Touched Files | PR / Note |",
        "| :--- | :--- | :--- | :--- | :--- | :--- |",
        ...state.history
          .slice(-15)
          .reverse()
          .map((h) => {
            const note = h.prUrl ? h.prUrl : h.reason ? redactSecrets(String(h.reason)).slice(0, 80) : "-";
            return `| \`${h.ts}\` | \`${h.packetId}\` | \`${h.lane}\` | **${h.status}** | ${h.touched?.map((t) => `\`${t}\``).join(", ") || "-"} | ${note} |`;
          }),
      ].join("\n")
    : "- *(No packets applied yet.)*";

  const boardRows = state.lastBoards?.length
    ? state.lastBoards
        .slice(-8)
        .reverse()
        .map((b) => `- \`${b.ts}\` · \`${b.packetId}\` -> \`${b.drivePath}\``)
        .join("\n")
    : "- *(No smoke review boards pushed yet.)*";

  return [
    "# 99 — Live Build, QA Log, Boards & File Base-SHA Index",
    "",
    `- Updated At: \`${new Date().toISOString()}\``,
    `- Active Drive Hub: \`${hubRoot.replace(/\\/g, "/")}\``,
    "",
    "## Latest QA Verification Output (`registry validate`, `tsc`, `qa-smoke`)",
    qaSection,
    "## Recent Smoke Review Boards (`00_smoke_temp/`)",
    boardRows,
    "",
    "## Recent Applied Lane Packets (Last 15)",
    historyRows,
    "",
    "## Current Editable File Base SHA-256 Table",
    "> Copy the exact 64-char SHA-256 into `baseSha256` when modifying an existing file.",
    "",
    buildShaIndexTable(editableFiles),
    "",
  ].join("\n");
}

function cmdSyncPacks(flags) {
  const { root: hubRoot, mode } = resolveHubRootWithOverride(flags);
  const packsDir = path.join(hubRoot, "02_to_gemini_web", "packs");
  fs.mkdirSync(packsDir, { recursive: true });
  const state = loadState();

  const packSpecs = [
    ["00_PROTOCOL_AND_LANES.md", renderProtocolPack()],
    ["01_REGISTRY_AND_SCHEMAS.md", renderRegistryPack()],
    ["02_ART_PIPELINE_KIT.md", renderArtPipelinePack()],
    ["03_SCENE_3D_FURNITURE_AND_VENUES.md", renderScene3dPack()],
    ["04_VN_AND_CORE_ENGINE.md", renderVnCorePack()],
    ["99_LIVE_STATUS_AND_QA_LOG.md", renderLiveStatusPack(state, hubRoot)],
  ];

  const written = [];
  for (const [name, body] of packSpecs) {
    const outPath = path.join(packsDir, name);
    fs.writeFileSync(outPath, redactSecrets(body), "utf8");
    written.push(outPath);
  }

  if (typeof flags.focus === "string" && typeof flags.files === "string") {
    const slug = flags.focus.replace(/[^a-zA-Z0-9_-]/g, "_");
    const list = flags.files.split(",").map((s) => s.trim()).filter(Boolean);
    const focusBody = [
      `# FOCUS — ${slug}`,
      "",
      `- Generated At: \`${new Date().toISOString()}\``,
      "",
      ...list.map((f) => readSafeFileBlock(f)),
    ].join("\n");
    const focusPath = path.join(packsDir, `FOCUS_${slug}.md`);
    fs.writeFileSync(focusPath, redactSecrets(focusBody), "utf8");
    written.push(focusPath);
  }

  const cfg = loadWorkspaceConfig();
  writeReceipt({
    outDir: cfg.resolvedPaths.logs,
    jobId: `gemini-packs-${stamp()}`,
    toolId: "gemini-lane",
    entryPath: __filename,
    inputs: [],
    outputs: written,
    metrics: { mode, packCount: written.length, packsDir },
  });

  console.log(`[gemini-lane sync-packs] Wrote ${written.length} pack(s) -> ${packsDir}`);
  return { packsDir, written };
}

function extractPacketObject(rawText) {
  const trimmed = String(rawText || "").trim();
  if (!trimmed) throw new Error("Empty packet payload");
  if (trimmed.startsWith("{")) {
    const obj = JSON.parse(trimmed);
    if (obj && typeof obj === "object" && obj.format === "nagi_lane_packet_v1") {
      return obj;
    }
  }
  const fenceRegex = /```(?:json)?\s*\r?\n([\s\S]*?)```/gi;
  let match;
  while ((match = fenceRegex.exec(trimmed)) !== null) {
    const block = match[1].trim();
    if (!block.includes("nagi_lane_packet_v1")) continue;
    try {
      const obj = JSON.parse(block);
      if (obj && typeof obj === "object" && obj.format === "nagi_lane_packet_v1") {
        return obj;
      }
    } catch {
      // Ignore prose or non-JSON fenced examples mentioning nagi_lane_packet_v1
    }
  }
  const firstBrace = trimmed.indexOf("{");
  const lastBrace = trimmed.lastIndexOf("}");
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    const slice = trimmed.slice(firstBrace, lastBrace + 1);
    if (slice.includes("nagi_lane_packet_v1")) {
      try {
        const obj = JSON.parse(slice);
        if (obj && typeof obj === "object" && obj.format === "nagi_lane_packet_v1") {
          return obj;
        }
      } catch {
        // Ignore prose containing stray braces
      }
    }
  }
  throw new Error("Could not find a JSON object containing 'nagi_lane_packet_v1'");
}

function tryExtractPacketObject(rawText) {
  try {
    const obj = extractPacketObject(rawText);
    return obj && typeof obj === "object" && obj.format === "nagi_lane_packet_v1" ? obj : null;
  } catch {
    return null;
  }
}

function applyJsonPointerSet(rootObj, pointer, value) {
  if (typeof pointer !== "string" || !pointer.startsWith("/")) {
    throw new Error(`Invalid JSON Pointer '${pointer}' (must start with '/')`);
  }
  const segments = pointer
    .slice(1)
    .split("/")
    .map((s) => s.replace(/~1/g, "/").replace(/~0/g, "~"));
  if (!segments.length || segments.some((s) => !s)) {
    throw new Error(`Empty segment in JSON Pointer '${pointer}'`);
  }
  for (const s of segments) {
    if (s === "__proto__" || s === "constructor" || s === "prototype") {
      throw new Error(`Forbidden JSON Pointer key '${s}'`);
    }
  }
  let cur = rootObj;
  for (let i = 0; i < segments.length - 1; i++) {
    const seg = segments[i];
    if (cur[seg] === undefined || cur[seg] === null || typeof cur[seg] !== "object" || Array.isArray(cur[seg])) {
      cur[seg] = {};
    }
    cur = cur[seg];
  }
  cur[segments[segments.length - 1]] = value;
  return rootObj;
}

function extractGoogleInteractionText(json) {
  if (typeof json?.output_text === "string" && json.output_text.trim()) return json.output_text;
  const chunks = [];
  if (Array.isArray(json?.steps)) {
    for (const step of json.steps) {
      if (step?.type === "model_output" && Array.isArray(step.content)) {
        for (const item of step.content) {
          if (item?.type === "text" && typeof item.text === "string") chunks.push(item.text);
        }
      }
    }
  }
  if (Array.isArray(json?.outputs)) {
    for (const item of json.outputs) {
      if (item?.type === "text" && typeof item.text === "string") chunks.push(item.text);
    }
  }
  return chunks.join("");
}

function extractGoogleInteractionImageB64(json) {
  if (typeof json?.output_image?.data === "string" && json.output_image.data) return json.output_image.data;
  if (Array.isArray(json?.steps)) {
    for (const step of json.steps) {
      if (Array.isArray(step?.content)) {
        for (const item of step.content) {
          if (item?.type === "image" && typeof item.data === "string" && item.data) return item.data;
        }
      }
    }
  }
  if (Array.isArray(json?.outputs)) {
    for (const item of json.outputs) {
      if (item?.type === "image" && typeof item.data === "string" && item.data) return item.data;
    }
  }
  const parts = json?.candidates?.[0]?.content?.parts;
  if (Array.isArray(parts)) {
    for (const p of parts) {
      if (typeof p?.inlineData?.data === "string" && p.inlineData.data) return p.inlineData.data;
    }
  }
  return null;
}

function resolveRefDataUrl(refSpec, producedById, targetRoot = WORKSPACE_ROOT) {
  if (typeof refSpec === "string" && refSpec.startsWith("@job:")) {
    const depId = refSpec.slice(5).trim();
    const depPath = producedById.get(depId);
    if (!depPath || !fs.existsSync(depPath)) {
      throw new Error(`Missing @job dependency '${depId}'`);
    }
    const ext = path.extname(depPath).toLowerCase();
    const mime = ext === ".jpg" || ext === ".jpeg" ? "image/jpeg" : ext === ".webp" ? "image/webp" : "image/png";
    return `data:${mime};base64,${fs.readFileSync(depPath).toString("base64")}`;
  }
  const chk = validateWorkspaceRelPath(refSpec, "pack", targetRoot);
  if (!chk.ok) throw new Error(chk.reason);
  let resolvedPath = chk.abs;
  if (!fs.existsSync(resolvedPath) && targetRoot !== WORKSPACE_ROOT) {
    const fallbackChk = validateWorkspaceRelPath(refSpec, "pack", WORKSPACE_ROOT);
    if (fallbackChk.ok && fs.existsSync(fallbackChk.abs)) {
      resolvedPath = fallbackChk.abs;
    }
  }
  if (!fs.existsSync(resolvedPath)) throw new Error(`Reference image not found: '${chk.rel}'`);
  const ext = path.extname(resolvedPath).toLowerCase();
  const mime = ext === ".jpg" || ext === ".jpeg" ? "image/jpeg" : ext === ".webp" ? "image/webp" : "image/png";
  return `data:${mime};base64,${fs.readFileSync(resolvedPath).toString("base64")}`;
}

async function runApiBatchJob(specRelPath, { packetId, maxImages, maxText, hubRoot, targetRoot = WORKSPACE_ROOT }) {
  const specCheck = validateWorkspaceRelPath(specRelPath, "write", targetRoot);
  if (!specCheck.ok) throw new Error(specCheck.reason);
  if (!fs.existsSync(specCheck.abs)) throw new Error(`api_batch spec missing: ${specCheck.rel}`);

  const spec = JSON.parse(fs.readFileSync(specCheck.abs, "utf8"));
  if (spec.format !== "nagi_api_batch_v1") {
    throw new Error(`Expected format 'nagi_api_batch_v1', got '${spec.format}'`);
  }
  const outDirCheck = validateWorkspaceRelPath(spec.outDir || `sandbox/api_batch_${packetId}`, "write", targetRoot);
  if (!outDirCheck.ok) throw new Error(outDirCheck.reason);
  if (!outDirCheck.rel.startsWith("sandbox/") && !outDirCheck.rel.startsWith("assets-src/")) {
    throw new Error(`api_batch outDir must be inside 'sandbox/' or 'assets-src/' (got '${outDirCheck.rel}')`);
  }

  const tasks = Array.isArray(spec.tasks) ? spec.tasks : [];
  if (!tasks.length) throw new Error("api_batch requires a non-empty tasks array");

  const imageCount = tasks.filter((t) => t.type === "gemini_image").length;
  const textCount = tasks.filter((t) => t.type === "deepseek_text" || t.type === "gemini_text").length;
  if (imageCount > maxImages) {
    throw new Error(`Budget cap exceeded: ${imageCount} image tasks > --max-images ${maxImages}`);
  }
  if (textCount > maxText) {
    throw new Error(`Budget cap exceeded: ${textCount} text tasks > --max-text ${maxText}`);
  }

  const envMap = parseEnvFile(path.join(WORKSPACE_ROOT, ".env"));
  const geminiKey = (envMap.GEMINI_API_KEY || process.env.GEMINI_API_KEY || "").trim();
  const deepseekKey = (envMap.DEEPSEEK_API_KEY || process.env.DEEPSEEK_API_KEY || "").trim();

  fs.mkdirSync(outDirCheck.abs, { recursive: true });
  const producedById = new Map();
  const imageOutputs = [];
  const results = [];

  for (const task of tasks) {
    const tid = String(task.id || "").trim();
    const outFileRel = normRel(task.outFile || "");
    if (!tid || !outFileRel || outFileRel.includes("..")) {
      throw new Error(`Invalid task id or outFile in api_batch: ${JSON.stringify(task)}`);
    }
    const targetPath = path.resolve(outDirCheck.abs, outFileRel);
    if (!targetPath.startsWith(outDirCheck.abs)) {
      throw new Error(`Task outFile escapes outDir: '${outFileRel}'`);
    }
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });

    if (task.type === "gemini_image") {
      if (!geminiKey) throw new Error("MISSING_GEMINI_API_KEY in local .env");
      const model = String(task.model || "nano-banana-2-lite").trim();
      const refs = Array.isArray(task.refs) ? task.refs.map((r) => resolveRefDataUrl(r, producedById, targetRoot)) : [];
      const payload = {
        model,
        input: String(task.prompt || ""),
        ...(refs.length ? { images: refs } : {}),
        ...(task.aspectRatio ? { aspect_ratio: task.aspectRatio } : {}),
      };
      const resp = await fetch(GOOGLE_INTERACTIONS_URL, {
        method: "POST",
        headers: {
          "x-goog-api-key": geminiKey,
          "Api-Revision": GOOGLE_API_REVISION,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(90000),
      });
      const json = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(redactSecrets(`gemini_image '${tid}' HTTP ${resp.status}: ${JSON.stringify(json).slice(0, 240)}`, [geminiKey]));
      }
      const b64 = extractGoogleInteractionImageB64(json);
      if (!b64) throw new Error(`gemini_image '${tid}' returned no image payload`);
      const buf = Buffer.from(b64.includes(",") ? b64.split(",")[1] : b64, "base64");
      fs.writeFileSync(targetPath, buf);
      producedById.set(tid, targetPath);
      imageOutputs.push({ id: tid, path: targetPath, model });
      results.push({ id: tid, type: task.type, ok: true, outPath: targetPath });
    } else if (task.type === "deepseek_text") {
      if (!deepseekKey) throw new Error("MISSING_DEEPSEEK_API_KEY in local .env");
      const messages = [];
      if (task.system) messages.push({ role: "system", content: String(task.system) });
      messages.push({ role: "user", content: String(task.prompt || "") });
      const resp = await fetch(DEEPSEEK_CHAT_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${deepseekKey}`,
        },
        body: JSON.stringify({
          model: String(task.model || "deepseek-chat"),
          messages,
          max_tokens: Number(task.maxTokens) || 600,
          temperature: typeof task.temperature === "number" ? task.temperature : 0.7,
        }),
        signal: AbortSignal.timeout(45000),
      });
      const json = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(redactSecrets(`deepseek_text '${tid}' HTTP ${resp.status}: ${JSON.stringify(json).slice(0, 240)}`, [deepseekKey]));
      }
      const text = String(json?.choices?.[0]?.message?.content || "").trim();
      fs.writeFileSync(targetPath, text + "\n", "utf8");
      results.push({ id: tid, type: task.type, ok: true, outPath: targetPath });
    } else if (task.type === "gemini_text") {
      if (!geminiKey) throw new Error("MISSING_GEMINI_API_KEY in local .env");
      const body = {
        model: String(task.model || "gemini-3.8-flash"),
        input: String(task.prompt || ""),
        generation_config: { max_output_tokens: Number(task.maxTokens) || 800 },
      };
      if (task.system) body.system_instruction = String(task.system);
      const resp = await fetch(GOOGLE_INTERACTIONS_URL, {
        method: "POST",
        headers: {
          "x-goog-api-key": geminiKey,
          "Api-Revision": GOOGLE_API_REVISION,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(45000),
      });
      const json = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(redactSecrets(`gemini_text '${tid}' HTTP ${resp.status}: ${JSON.stringify(json).slice(0, 240)}`, [geminiKey]));
      }
      const text = extractGoogleInteractionText(json).trim();
      fs.writeFileSync(targetPath, text + "\n", "utf8");
      results.push({ id: tid, type: task.type, ok: true, outPath: targetPath });
    } else {
      throw new Error(`Unsupported api_batch task type '${task.type}'`);
    }
  }

  let boardPushPath = null;
  if (spec.autoBoard !== false && imageOutputs.length > 0) {
    const boardSpecPath = path.join(outDirCheck.abs, "board_spec.json");
    const boardSpec = {
      mode: "gallery",
      title: String(spec.batchId || packetId).slice(0, 38),
      environment: {
        runner: "gemini-lane api_batch",
        model: imageOutputs[0].model,
        count: String(imageOutputs.length),
      },
      out_base: "auto_board",
      cols: Math.min(4, imageOutputs.length),
      cards: imageOutputs.map((img) => ({
        image: path.basename(img.path),
        title: img.id.slice(0, 36),
        subtitle: img.model,
        badge: "API",
        badge_tone: "info",
      })),
    };
    fs.writeFileSync(boardSpecPath, JSON.stringify(boardSpec, null, 2) + "\n", "utf8");
    const res = spawnSync(
      "python",
      [
        path.join(WORKSPACE_ROOT, "tools/board/one_image_board.py"),
        "--spec",
        boardSpecPath,
        "--push-drive",
        "--smoke",
        "--conv",
        packetId,
      ],
      { cwd: WORKSPACE_ROOT, encoding: "utf8" }
    );
    if (res.status === 0) {
      const smokeDir = path.join(hubRoot, "00_smoke_temp", packetId);
      if (fs.existsSync(smokeDir)) {
        const files = fs.readdirSync(smokeDir).sort();
        if (files.length) boardPushPath = `00_smoke_temp/${packetId}/${files[files.length - 1]}`;
      }
    }
  }

  return { ok: true, results, boardPushPath };
}

async function runWhitelistedJob(job, ctx) {
  const targetRoot = ctx.targetRoot || WORKSPACE_ROOT;
  const kind = String(job?.kind || "").trim();
  if (kind === "flow_pack") {
    const chk = validateWorkspaceRelPath(job.specPath, "write", targetRoot);
    if (!chk.ok) throw new Error(chk.reason);
    const res = spawnSync("python", [path.join(WORKSPACE_ROOT, "tools/flow/pack_job.py"), "--spec", chk.abs], {
      cwd: targetRoot,
      encoding: "utf8",
    });
    if (res.status !== 0) throw new Error(res.stderr || res.stdout || "flow_pack failed");
    return { kind, ok: true, detail: res.stdout.trim() };
  }
  if (kind === "remove_bg") {
    const inChk = validateWorkspaceRelPath(job.input, "pack", targetRoot);
    const outChk = validateWorkspaceRelPath(job.output, "write", targetRoot);
    if (!inChk.ok) throw new Error(inChk.reason);
    if (!outChk.ok) throw new Error(outChk.reason);
    let inAbs = inChk.abs;
    if (!fs.existsSync(inAbs) && targetRoot !== WORKSPACE_ROOT) {
      const fb = validateWorkspaceRelPath(job.input, "pack", WORKSPACE_ROOT);
      if (fb.ok && fs.existsSync(fb.abs)) inAbs = fb.abs;
    }
    const args = [path.join(WORKSPACE_ROOT, "tools/media/remove_bg.py"), "--input", inAbs, "--output", outChk.abs];
    if (job.preset) args.push("--preset", String(job.preset));
    const res = spawnSync("python", args, { cwd: targetRoot, encoding: "utf8" });
    if (res.status !== 0) throw new Error(res.stderr || res.stdout || "remove_bg failed");
    return { kind, ok: true, detail: res.stdout.trim() };
  }
  if (kind === "board") {
    const chk = validateWorkspaceRelPath(job.specPath, "write", targetRoot);
    if (!chk.ok) throw new Error(chk.reason);
    const args = [path.join(WORKSPACE_ROOT, "tools/board/one_image_board.py"), "--spec", chk.abs, "--push-drive"];
    if (job.smoke !== false) args.push("--smoke", "--conv", ctx.packetId);
    const res = spawnSync("python", args, { cwd: targetRoot, encoding: "utf8" });
    if (res.status !== 0) throw new Error(res.stderr || res.stdout || "board failed");
    return { kind, ok: true, detail: res.stdout.trim() };
  }
  if (kind === "python_script") {
    if (!ctx.allowPython) {
      return { kind, ok: true, skipped: true, detail: "Skipped python_script (pass --allow-python to execute)" };
    }
    const chk = validateWorkspaceRelPath(job.scriptPath, "write", targetRoot);
    if (!chk.ok) throw new Error(chk.reason);
    if (!chk.rel.startsWith("pipelines/") && !chk.rel.startsWith("sandbox/")) {
      throw new Error(`python_script allowed only under pipelines/ or sandbox/ (got '${chk.rel}')`);
    }
    const cleanEnv = { ...process.env };
    for (const k of STRIPPED_CHILD_ENV_KEYS) delete cleanEnv[k];
    const safeArgs = Array.isArray(job.args) ? job.args.map((a) => String(a)) : [];
    const res = spawnSync("python", [chk.abs, ...safeArgs], {
      cwd: targetRoot,
      env: cleanEnv,
      encoding: "utf8",
    });
    if (res.status !== 0) throw new Error(res.stderr || res.stdout || "python_script failed");
    return { kind, ok: true, detail: res.stdout.trim() };
  }
  if (kind === "api_batch") {
    return await runApiBatchJob(job.specPath, ctx);
  }
  throw new Error(`Unknown or disallowed job kind '${kind}'`);
}

function truncateTail(text, maxLines = 80) {
  const lines = String(text || "").split(/\r?\n/);
  if (lines.length <= maxLines) return lines.join("\n");
  return ["... (truncated) ...", ...lines.slice(-maxLines)].join("\n");
}

function resolveGhBinary() {
  const candidates = [
    "gh",
    path.join(process.env.LOCALAPPDATA || "", "Programs", "GitHubCLI", "bin", "gh.exe"),
    "C:\\Program Files\\GitHub CLI\\gh.exe",
  ].filter(Boolean);
  for (const bin of candidates) {
    if (bin !== "gh" && !fs.existsSync(bin)) continue;
    const probe = spawnSync(bin, ["--version"], { encoding: "utf8" });
    if (probe.status === 0) return bin;
  }
  return null;
}

function resolveExpectedGithubOwner(repoRoot = WORKSPACE_ROOT) {
  try {
    const cfg = loadWorkspaceConfig(fs.existsSync(path.join(repoRoot, "workspace.config.json")) ? repoRoot : WORKSPACE_ROOT);
    const cfgOwner = String(cfg?.github?.owner || "").trim();
    if (cfgOwner) return cfgOwner;
  } catch {
    // Ignore missing/invalid config and fall back to remote URL parsing
  }
  const remoteRes = runGit(["remote", "get-url", "origin"], repoRoot);
  if (remoteRes.ok) {
    const m = remoteRes.stdout.trim().match(/github\.com[:/]([^/]+)\//i);
    if (m && m[1]) return m[1].trim();
  }
  return "";
}

function getGhSpawnEnv(repoRoot = WORKSPACE_ROOT) {
  const env = { ...process.env };
  const ghBin = resolveGhBinary();
  if (!ghBin) return { ghBin: null, env, token: "" };
  let token = (env.GH_TOKEN || env.GITHUB_TOKEN || "").trim();
  if (!token) {
    const expectedOwner = resolveExpectedGithubOwner(repoRoot);
    if (expectedOwner) {
      const tokRes = spawnSync(ghBin, ["auth", "token", "-h", "github.com", "-u", expectedOwner], {
        env,
        encoding: "utf8",
      });
      if (tokRes.status === 0 && String(tokRes.stdout || "").trim()) {
        token = String(tokRes.stdout).trim();
        env.GH_TOKEN = token;
      }
      return { ghBin, env, token };
    }
    const authProbe = spawnSync(ghBin, ["auth", "status"], { env, encoding: "utf8" });
    if (authProbe.status !== 0) {
      const cred = spawnSync("git", ["credential", "fill"], {
        input: "protocol=https\nhost=github.com\n\n",
        encoding: "utf8",
      });
      const match = String(cred.stdout || "").match(/^password=(.+)$/m);
      if (match && match[1]) {
        token = match[1].trim();
        env.GH_TOKEN = token;
      }
    }
  }
  return { ghBin, env, token };
}

function runGit(args, cwd) {
  const res = spawnSync("git", args, { cwd, encoding: "utf8" });
  return {
    ok: res.status === 0,
    status: res.status ?? 1,
    stdout: String(res.stdout || ""),
    stderr: String(res.stderr || ""),
    output: redactSecrets([res.stdout, res.stderr].filter(Boolean).join("\n")),
  };
}

function runGh(args, cwd) {
  const { ghBin, env, token } = getGhSpawnEnv(cwd || WORKSPACE_ROOT);
  if (!ghBin) {
    return {
      ok: false,
      status: 127,
      stdout: "",
      stderr: "GitHub CLI (gh) is not installed or not found on PATH.",
      output: "GitHub CLI (gh) is not installed or not found on PATH.",
    };
  }
  const extras = token ? [token] : [];
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = spawnSync(ghBin, args, { cwd, env, encoding: "utf8" });
    const stdout = redactSecrets(String(res.stdout || ""), extras);
    const stderr = redactSecrets(String(res.stderr || ""), extras);
    const output = redactSecrets([res.stdout, res.stderr].filter(Boolean).join("\n"), extras);
    if (res.status === 0) {
      return { ok: true, status: 0, stdout, stderr, output };
    }
    const transient = /wsarecv|forcibly closed|connection reset|ECONNRESET|TLS handshake timeout|EOF/i.test(output);
    if (!transient || attempt === 2) {
      return { ok: false, status: res.status ?? 1, stdout, stderr, output };
    }
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1500 * (attempt + 1));
  }
}

function cleanupLaneWorktree({ repoRoot, worktreeDir, branchName, deleteBranch = true }) {
  if (worktreeDir && fs.existsSync(worktreeDir)) {
    runGit(["worktree", "remove", "--force", worktreeDir], repoRoot);
    fs.rmSync(worktreeDir, { recursive: true, force: true });
  }
  runGit(["worktree", "prune"], repoRoot);
  if (deleteBranch && branchName) {
    runGit(["branch", "-D", branchName], repoRoot);
  }
}

function runQaChecks(targetRoot = WORKSPACE_ROOT) {
  const tscBin = path.join(WORKSPACE_ROOT, "node_modules", "typescript", "bin", "tsc");
  const cmds = [
    { name: "registry validate", cmd: process.execPath, args: [path.join(targetRoot, "tools/registry/index.mjs"), "validate"] },
    {
      name: "tsc --noEmit",
      cmd: fs.existsSync(tscBin) ? process.execPath : "npx.cmd",
      args: fs.existsSync(tscBin)
        ? [tscBin, "-p", path.join(targetRoot, "tsconfig.json"), "--noEmit"]
        : ["tsc", "-p", "tsconfig.json", "--noEmit"],
      shell: !fs.existsSync(tscBin),
    },
    { name: "qa-smoke --self-test", cmd: process.execPath, args: [path.join(targetRoot, "tools/qa/smoke_core.mjs"), "--self-test"] },
  ];
  const checks = [];
  let allOk = true;
  for (const c of cmds) {
    const res = spawnSync(c.cmd, c.args, {
      cwd: targetRoot,
      encoding: "utf8",
      shell: Boolean(c.shell),
    });
    const ok = res.status === 0;
    if (!ok) allOk = false;
    const combined = redactSecrets([res.stdout, res.stderr].filter(Boolean).join("\n"));
    checks.push({ name: c.name, ok, code: res.status ?? 1, output: truncateTail(combined, 90) });
  }
  return { ts: new Date().toISOString(), ok: allOk, checks };
}

function writeLocalQaReport(state, hubRoot) {
  fs.mkdirSync(path.dirname(LAST_QA_REPORT_PATH), { recursive: true });
  fs.writeFileSync(LAST_QA_REPORT_PATH, redactSecrets(renderLiveStatusPack(state, hubRoot)), "utf8");
}

function finalizePostApplySync(state, hubRoot, flags) {
  writeLocalQaReport(state, hubRoot);
  if (flags["sync-packs"] && !flags["no-resync"]) {
    cmdSyncPacks(flags);
  }
}

function planPacketOperations(packet, targetRoot, { pathsOnly = false } = {}) {
  const packetId = String(packet.packetId || `pkt_${stamp()}`).replace(/[^a-zA-Z0-9_-]/g, "_");
  const lane = String(packet.lane || "general").replace(/[^a-zA-Z0-9_-]/g, "_");
  const writes = Array.isArray(packet.writes) ? packet.writes : [];
  const jsonMerges = Array.isArray(packet.jsonMerges) ? packet.jsonMerges : [];
  const patches = Array.isArray(packet.patches) ? packet.patches : [];
  const jobs = Array.isArray(packet.jobs) ? packet.jobs : [];

  const plannedWrites = [];
  for (const w of writes) {
    const chk = validateWorkspaceRelPath(w?.path, "write", targetRoot);
    if (!chk.ok) throw new Error(chk.reason);
    if (typeof w.content !== "string") throw new Error(`Missing string content for '${chk.rel}'`);
    if (!pathsOnly && typeof w.baseSha256 === "string" && w.baseSha256.trim()) {
      if (!fs.existsSync(chk.abs)) {
        return { conflict: { status: "CONFLICT_STALE_BASE", packetId, lane, reason: `Expected existing file '${chk.rel}' (baseSha256 provided) but file is missing.` } };
      }
      const curSha = sha256File(chk.abs);
      if (curSha !== w.baseSha256.trim()) {
        return {
          conflict: {
            status: "CONFLICT_STALE_BASE",
            packetId,
            lane,
            reason: `SHA mismatch on '${chk.rel}': expected ${w.baseSha256.trim()}, current ${curSha}`,
          },
        };
      }
    }
    plannedWrites.push({ ...chk, content: w.content });
  }

  const plannedMerges = [];
  for (const m of jsonMerges) {
    const chk = validateWorkspaceRelPath(m?.path, "write", targetRoot);
    if (!chk.ok) throw new Error(chk.reason);
    if (!pathsOnly && typeof m.baseSha256 === "string" && m.baseSha256.trim()) {
      if (!fs.existsSync(chk.abs)) {
        return { conflict: { status: "CONFLICT_STALE_BASE", packetId, lane, reason: `Expected existing JSON '${chk.rel}' but file is missing.` } };
      }
      const curSha = sha256File(chk.abs);
      if (curSha !== m.baseSha256.trim()) {
        return {
          conflict: {
            status: "CONFLICT_STALE_BASE",
            packetId,
            lane,
            reason: `SHA mismatch on '${chk.rel}': expected ${m.baseSha256.trim()}, current ${curSha}`,
          },
        };
      }
    }
    plannedMerges.push({ ...chk, pointer: m.pointer, value: m.value });
  }

  const plannedPatches = [];
  for (const p of patches) {
    const chk = validateWorkspaceRelPath(p?.path, "write", targetRoot);
    if (!chk.ok) throw new Error(chk.reason);
    const edits = Array.isArray(p.edits) ? p.edits : [];
    if (!edits.length) throw new Error(`Patch for '${chk.rel}' requires a non-empty edits array`);
    for (const e of edits) {
      if (typeof e?.target !== "string" || !e.target.length || typeof e?.replacement !== "string") {
        throw new Error(`Invalid patch edit entry for '${chk.rel}' (requires non-empty string target & string replacement)`);
      }
    }
    if (!pathsOnly) {
      if (!fs.existsSync(chk.abs)) {
        return { conflict: { status: "CONFLICT_STALE_BASE", packetId, lane, reason: `Patch target file missing: '${chk.rel}'` } };
      }
      if (typeof p.baseSha256 === "string" && p.baseSha256.trim()) {
        const curSha = sha256File(chk.abs);
        if (curSha !== p.baseSha256.trim()) {
          return {
            conflict: {
              status: "CONFLICT_STALE_BASE",
              packetId,
              lane,
              reason: `SHA mismatch on '${chk.rel}': expected ${p.baseSha256.trim()}, current ${curSha}`,
            },
          };
        }
      }
      let simulated = fs.readFileSync(chk.abs, "utf8");
      for (const e of edits) {
        if (!simulated.includes(e.target)) {
          return {
            conflict: {
              status: "CONFLICT_STALE_BASE",
              packetId,
              lane,
              reason: `Patch target snippet not found in '${chk.rel}': ${JSON.stringify(e.target.slice(0, 60))}`,
            },
          };
        }
        simulated = simulated.replace(e.target, e.replacement);
      }
    }
    plannedPatches.push({ ...chk, edits });
  }

  const touched = [
    ...new Set([
      ...plannedWrites.map((w) => w.rel),
      ...plannedMerges.map((m) => m.rel),
      ...plannedPatches.map((p) => p.rel),
    ]),
  ];
  return { packetId, lane, plannedWrites, plannedMerges, plannedPatches, jobs, touched };
}

async function applyPlannedOpsAndJobs({ plannedWrites, plannedMerges, plannedPatches = [], jobs, targetRoot, flags, packetId, hubRoot, state }) {
  for (const w of plannedWrites) {
    fs.mkdirSync(path.dirname(w.abs), { recursive: true });
    fs.writeFileSync(w.abs, w.content, "utf8");
  }
  for (const m of plannedMerges) {
    let baseObj = {};
    if (fs.existsSync(m.abs)) {
      baseObj = JSON.parse(fs.readFileSync(m.abs, "utf8"));
    }
    applyJsonPointerSet(baseObj, m.pointer, m.value);
    fs.mkdirSync(path.dirname(m.abs), { recursive: true });
    fs.writeFileSync(m.abs, JSON.stringify(baseObj, null, 2) + "\n", "utf8");
  }
  for (const p of plannedPatches) {
    let content = fs.readFileSync(p.abs, "utf8");
    for (const e of p.edits) {
      content = content.replace(e.target, e.replacement);
    }
    fs.writeFileSync(p.abs, content, "utf8");
  }

  const jobResults = [];
  const maxImages = Number(flags["max-images"]) || 4;
  const maxText = Number(flags["max-text"]) || 8;
  const runJobs = Boolean(flags["run-jobs"]);
  const allowPython = Boolean(flags["allow-python"]);

  if (jobs.length && !runJobs) {
    jobResults.push({ skipped: true, detail: `${jobs.length} job(s) deferred (pass --run-jobs to execute)` });
  } else if (jobs.length) {
    for (const job of jobs) {
      const jr = await runWhitelistedJob(job, { packetId, maxImages, maxText, allowPython, hubRoot, targetRoot });
      jobResults.push(jr);
      if (jr.boardPushPath) {
        state.lastBoards.push({ ts: new Date().toISOString(), packetId, drivePath: jr.boardPushPath });
      }
    }
  }
  return jobResults;
}

function resolveBaseBranchRef(repoRoot, flags) {
  const hasOrigin = runGit(["remote", "get-url", "origin"], repoRoot).ok;
  if (hasOrigin && !flags["no-fetch"]) {
    runGit(["fetch", "origin", "main"], repoRoot);
  }
  const hasOriginMain = runGit(["rev-parse", "--verify", "refs/remotes/origin/main"], repoRoot).ok;
  const hasLocalMain = runGit(["rev-parse", "--verify", "refs/heads/main"], repoRoot).ok;
  if (hasOriginMain && hasLocalMain) {
    const ancestor = runGit(["merge-base", "--is-ancestor", "refs/heads/main", "refs/remotes/origin/main"], repoRoot).ok;
    return { hasOrigin, baseRef: ancestor ? "origin/main" : "main" };
  }
  if (hasOriginMain) return { hasOrigin, baseRef: "origin/main" };
  if (hasLocalMain) return { hasOrigin, baseRef: "main" };
  return { hasOrigin, baseRef: "HEAD" };
}

function waitAndAutoMergePr({ prUrl, branchName, repoRoot }) {
  // Give GitHub Actions a short window to register workflow check runs before --watch
  for (let i = 0; i < 10; i++) {
    const view = runGh(["pr", "view", prUrl, "--json", "statusCheckRollup"], repoRoot);
    if (view.ok) {
      try {
        const parsed = JSON.parse(view.stdout);
        if (Array.isArray(parsed.statusCheckRollup) && parsed.statusCheckRollup.length > 0) break;
      } catch {
        // Retry until statusCheckRollup is populated
      }
    }
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 3000);
  }

  const checksRes = runGh(["pr", "checks", prUrl, "--watch", "--interval", "5"], repoRoot);
  if (!checksRes.ok) {
    return { ok: false, stage: "PR_CI_FAIL", reason: checksRes.output || "GitHub PR checks failed" };
  }

  const mergeRes = runGh(["pr", "merge", prUrl, "--squash", "--delete-branch"], repoRoot);
  if (!mergeRes.ok) {
    return { ok: false, stage: "PR_MERGE_FAIL", reason: mergeRes.output || "gh pr merge failed" };
  }

  runGit(["branch", "-D", branchName], repoRoot);
  runGit(["fetch", "origin", "main"], repoRoot);
  const curBranch = runGit(["rev-parse", "--abbrev-ref", "HEAD"], repoRoot).stdout.trim();
  const isClean = runGit(["status", "--porcelain"], repoRoot).stdout.trim() === "";
  if (curBranch === "main" && isClean) {
    runGit(["merge", "--ff-only", "origin/main"], repoRoot);
  }
  return { ok: true };
}

async function applySinglePacketLocalOnly({ packet, sourceLabel, flags, hubRoot, state }) {
  const plan = planPacketOperations(packet, WORKSPACE_ROOT);
  if (plan.conflict) return plan.conflict;
  const { packetId, lane, plannedWrites, plannedMerges, plannedPatches, jobs, touched } = plan;

  const backupEntries = [];
  for (const rel of touched) {
    const abs = path.resolve(WORKSPACE_ROOT, rel);
    const existed = fs.existsSync(abs);
    backupEntries.push({
      rel,
      existed,
      contentBase64: existed ? fs.readFileSync(abs).toString("base64") : null,
    });
  }
  const backupId = `${stamp()}_${packetId}`;
  const backupDir = path.join(BACKUPS_DIR, backupId);
  fs.mkdirSync(backupDir, { recursive: true });
  fs.writeFileSync(
    path.join(backupDir, "backup.json"),
    JSON.stringify({ backupId, packetId, lane, sourceLabel, createdAt: new Date().toISOString(), entries: backupEntries }, null, 2) + "\n",
    "utf8"
  );

  const jobResults = await applyPlannedOpsAndJobs({
    plannedWrites,
    plannedMerges,
    plannedPatches,
    jobs,
    targetRoot: WORKSPACE_ROOT,
    flags,
    packetId,
    hubRoot,
    state,
  });

  let qaOk = true;
  if (!flags["skip-qa"]) {
    state.lastQa = runQaChecks(WORKSPACE_ROOT);
    qaOk = state.lastQa.ok;
  }

  const status = qaOk ? "APPLIED_OK" : "APPLIED_QA_FAIL";
  state.history.push({ ts: new Date().toISOString(), packetId, lane, status, backupId, touched, jobResults });
  saveState(state);

  const cfg = loadWorkspaceConfig();
  writeReceipt({
    outDir: cfg.resolvedPaths.logs,
    jobId: `gemini-apply-${packetId}`,
    toolId: "gemini-lane",
    entryPath: __filename,
    inputs: [],
    outputs: touched.map((rel) => path.resolve(WORKSPACE_ROOT, rel)),
    metrics: { packetId, lane, backupId, touchedCount: touched.length, jobCount: jobs.length },
  });

  finalizePostApplySync(state, hubRoot, flags);

  return { status, packetId, lane, backupId, touched, jobResults };
}

async function applySinglePacketWorktreePr({ packet, sourceLabel, flags, hubRoot, state }) {
  const repoRoot = typeof flags["repo-root"] === "string" && flags["repo-root"].trim()
    ? path.resolve(WORKSPACE_ROOT, flags["repo-root"].trim())
    : WORKSPACE_ROOT;

  // Validate path rules upfront before touching git worktrees
  const preCheck = planPacketOperations(packet, repoRoot, { pathsOnly: true });
  const { packetId, lane } = preCheck;
  const branchName = `lane/${packetId}`;
  const worktreeDir = path.join(repoRoot, "logs", "lane-worktrees", `${stamp()}_${packetId}`);

  const { hasOrigin, baseRef } = resolveBaseBranchRef(repoRoot, flags);
  cleanupLaneWorktree({ repoRoot, worktreeDir, branchName, deleteBranch: true });

  const wtRes = runGit(["-c", "core.autocrlf=false", "worktree", "add", "-B", branchName, worktreeDir, baseRef], repoRoot);
  if (!wtRes.ok) {
    throw new Error(`Failed to create worktree '${branchName}': ${wtRes.output}`);
  }

  let keepBranchAfterCleanup = false;
  try {
    const plan = planPacketOperations(packet, worktreeDir);
    if (plan.conflict) {
      return plan.conflict;
    }

    const { plannedWrites, plannedMerges, plannedPatches, jobs, touched } = plan;
    const jobResults = await applyPlannedOpsAndJobs({
      plannedWrites,
      plannedMerges,
      plannedPatches,
      jobs,
      targetRoot: worktreeDir,
      flags,
      packetId,
      hubRoot,
      state,
    });

    const qaRes = flags["skip-qa"] ? { ts: new Date().toISOString(), ok: true, checks: [] } : runQaChecks(worktreeDir);
    state.lastQa = qaRes;

    if (!qaRes.ok) {
      cleanupLaneWorktree({ repoRoot, worktreeDir, branchName, deleteBranch: true });
      const failReason = "QA failed (registry validate / tsc / qa-smoke); worktree rolled back cleanly";
      state.history.push({
        ts: new Date().toISOString(),
        packetId,
        lane,
        status: "QA_FAIL",
        reason: failReason,
        touched,
        jobResults,
      });
      saveState(state);
      finalizePostApplySync(state, hubRoot, flags);
      recordAgentEvent({ packetId, lane, status: "QA_FAIL", touched, reason: failReason }, flags);
      return { status: "QA_FAIL", packetId, lane, touched, reason: failReason, jobResults };
    }

    runGit(["add", "-A"], worktreeDir);
    const wtStatus = runGit(["status", "--porcelain"], worktreeDir).stdout.trim();
    if (!wtStatus) {
      cleanupLaneWorktree({ repoRoot, worktreeDir, branchName, deleteBranch: true });
      state.history.push({
        ts: new Date().toISOString(),
        packetId,
        lane,
        status: "APPLIED_SANDBOX_ONLY",
        reason: "Only gitignored/sandbox outputs changed; no PR created",
        touched,
        jobResults,
      });
      saveState(state);
      finalizePostApplySync(state, hubRoot, flags);
      return { status: "APPLIED_SANDBOX_ONLY", packetId, lane, touched, jobResults };
    }

    const summaryText = String(packet.summary || "Apply Gemini lane packet").replace(/\r?\n/g, " ").trim();
    const commitTitle = `[${lane}] ${packetId}: ${summaryText}`.slice(0, 120);
    const commitRes = runGit(["commit", "-m", commitTitle], worktreeDir);
    if (!commitRes.ok) {
      throw new Error(`git commit failed in worktree: ${commitRes.output}`);
    }

    if (hasOrigin && !flags["no-push"]) {
      const pushRes = runGit(["push", "-u", "origin", branchName, "--force"], worktreeDir);
      if (!pushRes.ok) {
        throw new Error(`git push failed for '${branchName}': ${pushRes.output}`);
      }
    }

    cleanupLaneWorktree({ repoRoot, worktreeDir, branchName, deleteBranch: false });
    keepBranchAfterCleanup = !hasOrigin || Boolean(flags["no-pr"]);

    let prUrl = null;
    let finalStatus = "BRANCH_READY";
    let extraReason = null;

    if (hasOrigin && !flags["no-pr"]) {
      const listRes = runGh(["pr", "list", "--head", branchName, "--base", "main", "--state", "open", "--json", "number,url"], repoRoot);
      if (listRes.ok) {
        try {
          const existing = JSON.parse(listRes.stdout);
          if (Array.isArray(existing) && existing[0]?.url) prUrl = existing[0].url;
        } catch {
          // Proceed to pr create
        }
      }

      if (!prUrl) {
        const bodyLines = [
          `Automated Pull Request from **Gemini Lane** (\`${lane}\`).`,
          "",
          `- **Packet ID**: \`${packetId}\``,
          `- **Source**: \`${path.basename(String(sourceLabel || "packet"))}\``,
          `- **Touched Files (${touched.length})**: ${touched.map((t) => `\`${t}\``).join(", ") || "(none)"}`,
          "",
          "### Local Worktree QA Gate",
          ...qaRes.checks.map((c) => `- \`${c.name}\`: **${c.ok ? "PASS" : "FAIL"}**`),
        ];
        const bodyFile = path.join(WORKSPACE_ROOT, "logs", `_pr_body_${stamp()}_${packetId}.md`);
        fs.mkdirSync(path.dirname(bodyFile), { recursive: true });
        fs.writeFileSync(bodyFile, bodyLines.join("\n") + "\n", "utf8");
        try {
          const createRes = runGh(
            ["pr", "create", "--base", "main", "--head", branchName, "--title", commitTitle, "--body-file", bodyFile],
            repoRoot
          );
          if (!createRes.ok) {
            throw new Error(`gh pr create failed: ${createRes.output}`);
          }
          const urlMatch = createRes.stdout.match(/https:\/\/github\.com\/[^\s]+/);
          prUrl = urlMatch ? urlMatch[0].trim() : createRes.stdout.trim();
        } finally {
          fs.rmSync(bodyFile, { force: true });
        }
      }

      finalStatus = "PR_OPENED";
      if (flags["auto-merge"] && prUrl) {
        const mergeOutcome = waitAndAutoMergePr({ prUrl, branchName, repoRoot });
        if (mergeOutcome.ok) {
          finalStatus = "MERGED_PR";
        } else {
          finalStatus = mergeOutcome.stage;
          extraReason = mergeOutcome.reason;
        }
      } else {
        runGit(["branch", "-D", branchName], repoRoot);
      }
    }

    state.history.push({
      ts: new Date().toISOString(),
      packetId,
      lane,
      status: finalStatus,
      prUrl,
      reason: extraReason,
      touched,
      jobResults,
    });
    saveState(state);

    const cfg = loadWorkspaceConfig();
    writeReceipt({
      outDir: cfg.resolvedPaths.logs,
      jobId: `gemini-apply-${packetId}`,
      toolId: "gemini-lane",
      entryPath: __filename,
      inputs: [],
      outputs: touched.map((rel) => path.resolve(repoRoot, rel)),
      metrics: { packetId, lane, status: finalStatus, prUrl, touchedCount: touched.length, jobCount: jobs.length },
    });

    finalizePostApplySync(state, hubRoot, flags);
    if (["PR_OPENED", "MERGED_PR", "PR_CI_FAIL", "PR_MERGE_FAIL"].includes(finalStatus)) {
      recordAgentEvent({ packetId, lane, status: finalStatus, prUrl, touched, reason: extraReason }, flags);
    }

    return { status: finalStatus, packetId, lane, touched, prUrl, reason: extraReason, jobResults };
  } finally {
    cleanupLaneWorktree({ repoRoot, worktreeDir, branchName, deleteBranch: !keepBranchAfterCleanup });
  }
}

async function applySinglePacket({ rawText, sourceLabel, flags, hubRoot, state }) {
  const packet = extractPacketObject(rawText);
  if (packet.format !== "nagi_lane_packet_v1") {
    throw new Error(`Invalid packet format '${packet.format}'`);
  }
  if (flags["local-only"]) {
    return await applySinglePacketLocalOnly({ packet, sourceLabel, flags, hubRoot, state });
  }
  return await applySinglePacketWorktreePr({ packet, sourceLabel, flags, hubRoot, state });
}

function extractGdocId(gdocPath) {
  const raw = JSON.parse(fs.readFileSync(gdocPath, "utf8"));
  if (raw.doc_id) return raw.doc_id;
  if (raw.url) {
    const m = raw.url.match(/[-\w]{25,}/);
    if (m) return m[0];
  }
  return null;
}

function isFailStatus(status) {
  return status === "CONFLICT_STALE_BASE" || status === "APPLIED_QA_FAIL" || status === "QA_FAIL" || status === "PR_CI_FAIL" || status === "PR_MERGE_FAIL";
}

async function cmdApply(flags) {
  const { root: hubRoot } = resolveHubRootWithOverride(flags);
  const state = loadState();

  if (typeof flags.file === "string" && flags.file.trim()) {
    const abs = path.resolve(WORKSPACE_ROOT, flags.file.trim());
    if (!fs.existsSync(abs)) {
      console.error(`[gemini-lane apply] File not found: ${abs}`);
      process.exitCode = 1;
      return;
    }
    const rawText = fs.readFileSync(abs, "utf8");
    const res = await applySinglePacket({ rawText, sourceLabel: abs, flags, hubRoot, state });
    console.log(`[gemini-lane apply] ${res.packetId} -> ${res.status}`, res.prUrl || res.reason || res.touched || "");
    if (isFailStatus(res.status)) process.exitCode = 2;
    return;
  }

  if (flags.clipboard) {
    await withApplyLock(async () => {
      const freshState = loadState();
      const clip = spawnSync("powershell", ["-NoProfile", "-Command", "Get-Clipboard -Raw"], { encoding: "utf8" });
      const rawClip = String(clip.stdout || "");
      if (!rawClip.includes("nagi_lane_packet_v1")) {
        if (!flags.quiet) console.log("[gemini-lane apply] Clipboard does not contain nagi_lane_packet_v1.");
        return;
      }
      const clipHash = sha256Text(rawClip);
      if (freshState.appliedClipboardHashes.includes(clipHash)) {
        if (!flags.quiet) console.log("[gemini-lane apply] Clipboard packet already applied (deduped).");
        return;
      }
      const parsedClip = tryExtractPacketObject(rawClip);
      if (!parsedClip) {
        if (!flags.quiet) {
          console.log("[gemini-lane apply] Clipboard mentions nagi_lane_packet_v1 in prose, ignoring non-JSON text.");
        }
        return;
      }
      try {
        const res = await applySinglePacket({ rawText: rawClip, sourceLabel: "clipboard", flags, hubRoot, state: freshState });
        freshState.appliedClipboardHashes.push(clipHash);
        saveState(freshState);
        if (res.status === "CONFLICT_STALE_BASE") {
          recordAgentEvent({ packetId: res.packetId, lane: res.lane, status: "CONFLICT_STALE_BASE", reason: res.reason }, flags);
        }
        console.log(`[gemini-lane apply:clipboard] ${res.packetId} -> ${res.status}`, res.prUrl || res.reason || res.touched || "");
        if (isFailStatus(res.status)) process.exitCode = 2;
      } catch (err) {
        const errMsg = redactSecrets(err instanceof Error ? err.message : String(err));
        console.error(`[gemini-lane apply:clipboard] Error: ${errMsg}`);
        freshState.appliedClipboardHashes.push(clipHash);
        saveState(freshState);
        recordAgentEvent({ packetId: parsedClip.packetId || "clipboard", lane: parsedClip.lane || "error", status: "REJECTED_ERROR", reason: errMsg }, flags);
        process.exitCode = 1;
      }
    });
    return;
  }

  await withApplyLock(async () => {
    const freshState = loadState();
    const inboxDir = path.join(hubRoot, "03_from_gemini_web");
    const archiveDir = LANE_ARCHIVE_DIR;
    fs.mkdirSync(inboxDir, { recursive: true });
    fs.mkdirSync(archiveDir, { recursive: true });

    const archiveInboxFile = (srcPath, destName) => {
      fs.copyFileSync(srcPath, path.join(archiveDir, destName));
      fs.rmSync(srcPath, { force: true });
    };

    const entries = fs.readdirSync(inboxDir, { withFileTypes: true }).filter((e) => e.isFile()).sort((a, b) => a.name.localeCompare(b.name));
    if (!entries.length) {
      if (!flags.quiet) console.log(`[gemini-lane apply] Inbox empty (${inboxDir}).`);
      return;
    }

    for (const entry of entries) {
      const srcPath = path.join(inboxDir, entry.name);
      const s1 = fs.statSync(srcPath).size;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 120);
      const s2 = fs.statSync(srcPath).size;
      if (s1 !== s2) continue;

      let rawText = "";
      if (entry.name.toLowerCase().endsWith(".gdoc")) {
        const docId = extractGdocId(srcPath);
        if (!docId) continue;
        const tmpMd = path.join(WORKSPACE_ROOT, "logs", `_gdoc_${stamp()}.md`);
        const exp = spawnSync("gdrive", ["readonly", "export", docId, tmpMd, "--format", "md"], { encoding: "utf8", shell: true });
        if (exp.status !== 0 || !fs.existsSync(tmpMd)) continue;
        rawText = fs.readFileSync(tmpMd, "utf8");
        fs.rmSync(tmpMd, { force: true });
      } else {
        rawText = fs.readFileSync(srcPath, "utf8");
      }

      if (!rawText.includes("nagi_lane_packet_v1")) {
        continue;
      }

      try {
        const res = await applySinglePacket({ rawText, sourceLabel: entry.name, flags, hubRoot, state: freshState });
        const prefix = res.status === "CONFLICT_STALE_BASE" ? "CONFLICT_" : res.status === "QA_FAIL" ? "QA_FAIL_" : "";
        if (res.status === "CONFLICT_STALE_BASE") {
          freshState.history.push({
            ts: new Date().toISOString(),
            packetId: res.packetId,
            lane: res.lane,
            status: "CONFLICT_STALE_BASE",
            reason: res.reason,
            touched: [],
          });
          saveState(freshState);
          finalizePostApplySync(freshState, hubRoot, flags);
          recordAgentEvent({ packetId: res.packetId, lane: res.lane, status: "CONFLICT_STALE_BASE", reason: res.reason }, flags);
        }
        archiveInboxFile(srcPath, `${prefix}${stamp()}_${entry.name}`);
        console.log(`[gemini-lane apply:drive] ${entry.name} (${res.packetId}) -> ${res.status}`, res.prUrl || res.reason || res.touched || "");
      } catch (err) {
        const errMsg = redactSecrets(err instanceof Error ? err.message : String(err));
        console.error(`[gemini-lane apply:drive] Error in ${entry.name}: ${errMsg}`);
        freshState.history.push({
          ts: new Date().toISOString(),
          packetId: entry.name,
          lane: "error",
          status: "REJECTED_ERROR",
          reason: errMsg,
          touched: [],
        });
        saveState(freshState);
        archiveInboxFile(srcPath, `ERROR_${stamp()}_${entry.name}`);
        finalizePostApplySync(freshState, hubRoot, flags);
        recordAgentEvent({ packetId: entry.name, lane: "error", status: "REJECTED_ERROR", reason: errMsg }, flags);
        process.exitCode = 1;
      }
    }
  });
}

function cmdUndo(flags) {
  if (!fs.existsSync(BACKUPS_DIR)) {
    console.error("[gemini-lane undo] No backups directory found.");
    process.exitCode = 1;
    return;
  }
  const dirs = fs.readdirSync(BACKUPS_DIR, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort();
  if (!dirs.length) {
    console.error("[gemini-lane undo] No backups recorded.");
    process.exitCode = 1;
    return;
  }
  const targetId = !flags.id || flags.id === "latest" ? dirs[dirs.length - 1] : String(flags.id);
  const backupJsonPath = path.join(BACKUPS_DIR, targetId, "backup.json");
  if (!fs.existsSync(backupJsonPath)) {
    console.error(`[gemini-lane undo] Backup not found: ${backupJsonPath}`);
    process.exitCode = 1;
    return;
  }
  const backup = JSON.parse(fs.readFileSync(backupJsonPath, "utf8"));
  for (const entry of backup.entries || []) {
    const chk = validateWorkspaceRelPath(entry.rel, "write");
    if (!chk.ok) throw new Error(chk.reason);
    if (entry.existed) {
      fs.mkdirSync(path.dirname(chk.abs), { recursive: true });
      fs.writeFileSync(chk.abs, Buffer.from(entry.contentBase64, "base64"));
    } else if (fs.existsSync(chk.abs)) {
      fs.rmSync(chk.abs, { force: true });
    }
  }
  const state = loadState();
  state.history.push({
    ts: new Date().toISOString(),
    packetId: backup.packetId,
    lane: backup.lane,
    status: `UNDONE(${targetId})`,
    touched: (backup.entries || []).map((e) => e.rel),
  });
  saveState(state);
  finalizePostApplySync(state, resolveHubRootWithOverride(flags).root, flags);
  console.log(`[gemini-lane undo] Restored backup '${targetId}' (${backup.entries?.length || 0} file(s)).`);
}

function buildWatchForwardArgs(flags, { clipboard = false } = {}) {
  const args = [__filename, "apply", "--quiet"];
  if (clipboard) args.push("--clipboard");
  for (const boolFlag of ["run-jobs", "allow-python", "skip-qa", "auto-merge", "local-only", "sync-packs", "no-resync"]) {
    if (flags[boolFlag]) args.push(`--${boolFlag}`);
  }
  for (const valFlag of ["max-images", "max-text", "hub-root"]) {
    if (typeof flags[valFlag] === "string" || typeof flags[valFlag] === "number") {
      args.push(`--${valFlag}`, String(flags[valFlag]));
    }
  }
  return args;
}

async function cmdWatch(flags) {
  const intervalMs = Math.max(1000, Number(flags.interval) || 3000);
  const { root } = resolveHubRootWithOverride(flags);
  fs.mkdirSync(path.dirname(WATCH_LOCK_PATH), { recursive: true });
  fs.writeFileSync(
    WATCH_LOCK_PATH,
    JSON.stringify({ pid: process.pid, startedAt: new Date().toISOString() }, null, 2) + "\n",
    "utf8"
  );
  console.log(`[gemini-lane watch] PID ${process.pid} watching ${path.join(root, "03_from_gemini_web")}${flags.clipboard ? " + Windows Clipboard" : ""} every ${intervalMs}ms (hot-reload apply, Ctrl+C to stop)`);

  let busy = false;
  const tick = async () => {
    if (busy) return;
    busy = true;
    try {
      if (fs.existsSync(WATCH_LOCK_PATH)) {
        try {
          const lock = JSON.parse(fs.readFileSync(WATCH_LOCK_PATH, "utf8"));
          if (lock?.pid && lock.pid !== process.pid) {
            console.log(`[gemini-lane watch] Superseded by newer watcher PID ${lock.pid}; exiting.`);
            process.exit(0);
          }
        } catch {
          // Ignore transient lock read error
        }
      }

      const inboxDir = path.join(root, "03_from_gemini_web");
      const inboxHasWork =
        fs.existsSync(inboxDir) &&
        fs.readdirSync(inboxDir, { withFileTypes: true }).some((e) => e.isFile() && !e.name.startsWith("."));

      if (inboxHasWork) {
        spawnSync(process.execPath, buildWatchForwardArgs(flags, { clipboard: false }), {
          cwd: WORKSPACE_ROOT,
          stdio: "inherit",
        });
      }

      if (flags.clipboard) {
        const clip = spawnSync("powershell", ["-NoProfile", "-Command", "Get-Clipboard -Raw"], { encoding: "utf8" });
        const rawClip = String(clip.stdout || "");
        if (rawClip.includes("nagi_lane_packet_v1")) {
          const clipHash = sha256Text(rawClip);
          const state = loadState();
          if (!state.appliedClipboardHashes.includes(clipHash)) {
            spawnSync(process.execPath, buildWatchForwardArgs(flags, { clipboard: true }), {
              cwd: WORKSPACE_ROOT,
              stdio: "inherit",
            });
          }
        }
      }
    } catch (err) {
      console.error(`[gemini-lane watch] Non-fatal tick error: ${redactSecrets(err instanceof Error ? err.message : String(err))}`);
    } finally {
      busy = false;
    }
  };
  await tick();
  setInterval(tick, intervalMs);
}

function cmdAckEvents(flags) {
  const store = loadEventsStore();
  const hookOnly = Boolean(flags["hook-only"]);
  for (const ev of store.events) {
    ev.notifiedHook = true;
    if (!hookOnly) ev.handledBySteward = true;
  }
  if (!hookOnly && typeof flags["pr-key"] === "string" && flags["pr-key"].trim()) {
    for (const key of flags["pr-key"].split(",").map((s) => s.trim()).filter(Boolean)) {
      if (!store.acknowledgedPrKeys.includes(key)) {
        store.acknowledgedPrKeys.push(key);
      }
    }
  }
  saveEventsStore(store);
  console.log(JSON.stringify({ ok: true, hookOnly, eventsCount: store.events.length, acknowledgedPrKeysCount: store.acknowledgedPrKeys.length }));
}

async function cmdWaitEvent(flags) {
  const { root } = resolveHubRootWithOverride(flags);
  const inboxDir = path.join(root, "03_from_gemini_web");
  const maxWaitSec = Math.max(0, Number(flags["max-wait-sec"]) || 0);
  const startedAt = Date.now();
  const owner = resolveExpectedGithubOwner(WORKSPACE_ROOT);
  const cfg = loadWorkspaceConfig();
  const repoSlug = owner && cfg?.github?.repo ? `${owner}/${cfg.github.repo}` : "pakhou-ao/project_novel_migrate";

  for (let iter = 0; ; iter++) {
    const inboxHasWork =
      fs.existsSync(inboxDir) &&
      fs.readdirSync(inboxDir, { withFileTypes: true }).some((e) => e.isFile() && !e.name.startsWith("."));
    if (inboxHasWork) {
      await cmdApply({ ...flags, clipboard: false, quiet: true });
    }

    if (flags.clipboard) {
      const clip = spawnSync("powershell", ["-NoProfile", "-Command", "Get-Clipboard -Raw"], { encoding: "utf8" });
      const rawClip = String(clip.stdout || "");
      if (rawClip.includes("nagi_lane_packet_v1")) {
        const clipHash = sha256Text(rawClip);
        const state = loadState();
        if (!state.appliedClipboardHashes.includes(clipHash)) {
          await cmdApply({ ...flags, clipboard: true, quiet: true });
        }
      }
    }

    const store = loadEventsStore();
    const unhandled = store.events.filter((e) => !e.handledBySteward);
    if (unhandled.length > 0) {
      console.log(JSON.stringify({ wakeReason: "lane_event", events: unhandled }, null, 2));
      return;
    }

    if (iter % 15 === 0) {
      const prRes = runGh(
        ["pr", "list", "--repo", repoSlug, "--state", "open", "--json", "number,title,url,headRefName,updatedAt,statusCheckRollup"],
        WORKSPACE_ROOT
      );
      if (prRes.ok) {
        try {
          const openPrs = JSON.parse(prRes.stdout);
          const ready = (Array.isArray(openPrs) ? openPrs : []).filter((pr) => {
            const key = `${pr.number}:${pr.updatedAt}`;
            if (store.acknowledgedPrKeys.includes(key)) return false;
            const checks = Array.isArray(pr.statusCheckRollup) ? pr.statusCheckRollup : [];
            return checks.length === 0 || checks.every((c) => c.status === "COMPLETED");
          });
          if (ready.length > 0) {
            console.log(JSON.stringify({ wakeReason: "open_pr_ready", repo: repoSlug, openPrs: ready }, null, 2));
            return;
          }
        } catch {
          // Ignore malformed JSON from transient gh output
        }
      }
    }

    if (maxWaitSec > 0 && Date.now() - startedAt >= maxWaitSec * 1000) {
      console.log(JSON.stringify({ wakeReason: "timeout", elapsedMs: Date.now() - startedAt }));
      return;
    }

    await new Promise((r) => setTimeout(r, 3000));
  }
}

async function cmdSelfTest() {
  const tmpDir = path.join(WORKSPACE_ROOT, "sandbox", "_gemini_lane_selftest");
  const hubDir = path.join(tmpDir, "hub");
  const gitTestRoot = fs.mkdtempSync(path.join(os.tmpdir(), "nagi_lane_wt_"));
  const prevStateExisted = fs.existsSync(STATE_PATH);
  const prevStateRaw = prevStateExisted ? fs.readFileSync(STATE_PATH, "utf8") : null;
  const prevEventsExisted = fs.existsSync(EVENTS_PATH);
  const prevEventsRaw = prevEventsExisted ? fs.readFileSync(EVENTS_PATH, "utf8") : null;
  let backupCreated = null;

  try {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    fs.mkdirSync(hubDir, { recursive: true });

    // 1. sync-packs security & spoiler check
    const { packsDir } = cmdSyncPacks({ "hub-root": hubDir });
    const expectedPacks = [
      "00_PROTOCOL_AND_LANES.md",
      "01_REGISTRY_AND_SCHEMAS.md",
      "02_ART_PIPELINE_KIT.md",
      "03_SCENE_3D_FURNITURE_AND_VENUES.md",
      "04_VN_AND_CORE_ENGINE.md",
      "99_LIVE_STATUS_AND_QA_LOG.md",
    ];
    for (const p of expectedPacks) {
      const fp = path.join(packsDir, p);
      if (!fs.existsSync(fp)) throw new Error(`Missing expected pack: ${p}`);
      const content = fs.readFileSync(fp, "utf8");
      if (content.includes("### `registry/characters.json`") || content.includes('"primaryVenue"')) {
        throw new Error(`Spoiler leak detected inside pack ${p}`);
      }
    }
    if (validateWorkspaceRelPath("registry/characters.json", "pack").ok) {
      throw new Error("Pack spoiler guard failed to block registry/characters.json");
    }
    if (validateWorkspaceRelPath(".env", "pack").ok) {
      throw new Error("Pack secret guard failed to block .env");
    }
    if (tryExtractPacketObject("請輸出 nagi_lane_packet_v1 的 JSON 區塊 {not json}") !== null) {
      throw new Error("tryExtractPacketObject should return null for prose mentioning nagi_lane_packet_v1");
    }

    // 2. Write path guards: allow docs/** and pipelines/qa/**, block tools/** and .env*
    for (const allowedPath of ["docs/GEMINI_WEB_WORKFLOW.md", "pipelines/qa/ui_audit.mjs"]) {
      const chk = validateWorkspaceRelPath(allowedPath, "write");
      if (!chk.ok) throw new Error(`Expected write path '${allowedPath}' to be allowed: ${chk.reason}`);
    }
    const malicious = [
      { path: ".env", content: "HACK=1" },
      { path: ".env.production", content: "HACK=1" },
      { path: "../outside_nagi.txt", content: "escape" },
      { path: "tools/cli.mjs", content: "hijack" },
      { path: "tools/registry/index.mjs", content: "hijack" },
      { path: "tools/gemini-lane/index.mjs", content: "hijack" },
      { path: ".agents/hooks.json", content: "hijack" },
    ];
    for (const m of malicious) {
      const chk = validateWorkspaceRelPath(m.path, "write");
      if (chk.ok) throw new Error(`Security guard failed to block '${m.path}'`);
    }

    // 3. Apply writes + jsonMerges + conflict detection + undo (--local-only)
    const targetJsonRel = "sandbox/_gemini_lane_selftest/sample.json";
    const targetTxtRel = "sandbox/_gemini_lane_selftest/hello.txt";
    const targetJsonAbs = path.resolve(WORKSPACE_ROOT, targetJsonRel);
    fs.writeFileSync(targetJsonAbs, JSON.stringify({ existing: 1 }, null, 2) + "\n", "utf8");
    const initSha = sha256File(targetJsonAbs);

    const validPacketPath = path.join(tmpDir, "valid_packet.json");
    fs.writeFileSync(
      validPacketPath,
      JSON.stringify({
        format: "nagi_lane_packet_v1",
        packetId: "selftest_ok_01",
        lane: "qa",
        writes: [{ path: targetTxtRel, content: "ok\n" }],
        jsonMerges: [{ path: targetJsonRel, baseSha256: initSha, pointer: "/added/item", value: { score: 42 } }],
      }),
      "utf8"
    );

    const state = loadState();
    const res1 = await applySinglePacket({
      rawText: fs.readFileSync(validPacketPath, "utf8"),
      sourceLabel: "selftest",
      flags: { "hub-root": hubDir, "skip-qa": true, "no-resync": true, "local-only": true },
      hubRoot: hubDir,
      state,
    });
    if (res1.status !== "APPLIED_OK") throw new Error(`Expected APPLIED_OK, got ${res1.status}`);
    backupCreated = res1.backupId;

    const merged = JSON.parse(fs.readFileSync(targetJsonAbs, "utf8"));
    if (merged?.added?.item?.score !== 42 || merged?.existing !== 1) {
      throw new Error("jsonMerges failed to preserve existing keys or set pointer value");
    }

    const conflictRes = await applySinglePacket({
      rawText: JSON.stringify({
        format: "nagi_lane_packet_v1",
        packetId: "selftest_conflict_02",
        lane: "qa",
        writes: [{ path: targetJsonRel, baseSha256: initSha, content: "{\"clobbered\":true}\n" }],
      }),
      sourceLabel: "selftest_conflict",
      flags: { "hub-root": hubDir, "skip-qa": true, "no-resync": true, "local-only": true },
      hubRoot: hubDir,
      state,
    });
    if (conflictRes.status !== "CONFLICT_STALE_BASE") {
      throw new Error(`Expected CONFLICT_STALE_BASE, got ${conflictRes.status}`);
    }

    cmdUndo({ id: backupCreated, "no-resync": true });
    if (sha256File(targetJsonAbs) !== initSha) {
      throw new Error("Undo failed to restore sample.json");
    }
    if (fs.existsSync(path.resolve(WORKSPACE_ROOT, targetTxtRel))) {
      throw new Error("Undo failed to remove newly created hello.txt");
    }

    // 3b. Surgical patches + missing-target conflict guard
    const patchTargetRel = "sandbox/_gemini_lane_selftest/patch_me.txt";
    const patchTargetAbs = path.resolve(WORKSPACE_ROOT, patchTargetRel);
    fs.writeFileSync(patchTargetAbs, "line1: alpha\nline2: beta\n", "utf8");
    const patchSha = sha256File(patchTargetAbs);

    const patchRes = await applySinglePacket({
      rawText: JSON.stringify({
        format: "nagi_lane_packet_v1",
        packetId: "selftest_patch_03",
        lane: "qa",
        patches: [
          {
            path: patchTargetRel,
            baseSha256: patchSha,
            edits: [{ target: "line2: beta", replacement: "line2: gamma" }],
          },
        ],
      }),
      sourceLabel: "selftest_patch",
      flags: { "hub-root": hubDir, "skip-qa": true, "no-resync": true, "local-only": true },
      hubRoot: hubDir,
      state,
    });
    if (patchRes.status !== "APPLIED_OK") {
      throw new Error(`Expected APPLIED_OK for patches, got ${patchRes.status}`);
    }
    if (fs.readFileSync(patchTargetAbs, "utf8") !== "line1: alpha\nline2: gamma\n") {
      throw new Error("Patch edit did not apply replacement cleanly");
    }
    fs.rmSync(path.join(BACKUPS_DIR, patchRes.backupId), { recursive: true, force: true });

    const missingPatchRes = await applySinglePacket({
      rawText: JSON.stringify({
        format: "nagi_lane_packet_v1",
        packetId: "selftest_patch_miss_04",
        lane: "qa",
        patches: [
          {
            path: patchTargetRel,
            edits: [{ target: "nonexistent_snippet", replacement: "x" }],
          },
        ],
      }),
      sourceLabel: "selftest_patch_miss",
      flags: { "hub-root": hubDir, "skip-qa": true, "no-resync": true, "local-only": true },
      hubRoot: hubDir,
      state,
    });
    if (missingPatchRes.status !== "CONFLICT_STALE_BASE") {
      throw new Error(`Expected CONFLICT_STALE_BASE for missing patch target, got ${missingPatchRes.status}`);
    }

    // 4. Budget cap guard check (99 image tasks rejected before network)
    const budgetSpecRel = "sandbox/_gemini_lane_selftest/too_many.json";
    fs.writeFileSync(
      path.resolve(WORKSPACE_ROOT, budgetSpecRel),
      JSON.stringify({
        format: "nagi_api_batch_v1",
        batchId: "too_many",
        outDir: "sandbox/_gemini_lane_selftest/out",
        tasks: Array.from({ length: 99 }, (_, idx) => ({
          id: `t_${idx}`,
          type: "gemini_image",
          prompt: "test",
          outFile: `${idx}.png`,
        })),
      }),
      "utf8"
    );
    let budgetCaught = false;
    try {
      await runApiBatchJob(budgetSpecRel, { packetId: "budget_test", maxImages: 4, maxText: 8, hubRoot: hubDir });
    } catch (e) {
      if (String(e.message).includes("Budget cap exceeded")) budgetCaught = true;
    }
    if (!budgetCaught) throw new Error("api_batch failed to reject 99-image budget overflow");

    // 5. Git Worktree QA_FAIL clean rollback & PASS branch isolation self-test
    const bareRemote = path.join(gitTestRoot, "origin.git");
    const cloneDir = path.join(gitTestRoot, "repo");
    fs.mkdirSync(bareRemote, { recursive: true });
    fs.mkdirSync(cloneDir, { recursive: true });
    runGit(["init", "--bare", "--initial-branch=main"], bareRemote);
    runGit(["init", "--initial-branch=main"], cloneDir);
    runGit(["config", "user.name", "Nagi Selftest"], cloneDir);
    runGit(["config", "user.email", "selftest@nagi.local"], cloneDir);

    for (const relCopy of [
      "workspace.config.json",
      "tsconfig.json",
      "package.json",
      ".gitignore",
      "sandbox/build_mode_smoke/assets/build_mode_manifest.json",
      "sandbox/scene_stylization_handoff/smoke_assets/baked_venues_manifest.json",
    ]) {
      const dst = path.join(cloneDir, relCopy);
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      fs.copyFileSync(path.join(WORKSPACE_ROOT, relCopy), dst);
    }
    for (const dirCopy of ["registry", "tools", "src"]) {
      fs.cpSync(path.join(WORKSPACE_ROOT, dirCopy), path.join(cloneDir, dirCopy), { recursive: true });
    }
    fs.mkdirSync(path.join(cloneDir, "docs"), { recursive: true });
    fs.writeFileSync(path.join(cloneDir, "docs", "TEST_BASE.md"), "# Base\n", "utf8");
    fs.symlinkSync(path.join(WORKSPACE_ROOT, "node_modules"), path.join(cloneDir, "node_modules"), "junction");

    runGit(["add", "-A"], cloneDir);
    runGit(["commit", "-m", "init selftest repo"], cloneDir);
    runGit(["remote", "add", "origin", bareRemote], cloneDir);
    runGit(["push", "-u", "origin", "main"], cloneDir);

    const wtFailRes = await applySinglePacket({
      rawText: JSON.stringify({
        format: "nagi_lane_packet_v1",
        packetId: "selftest_wt_qafail",
        lane: "core-ui",
        summary: "Intentional TS error for rollback check",
        writes: [{ path: "src/core/broken_selftest.ts", content: "export const bad: number = 'not_a_number';\n" }],
      }),
      sourceLabel: "selftest_qafail",
      flags: { "hub-root": hubDir, "repo-root": cloneDir, "no-pr": true, "sync-packs": true },
      hubRoot: hubDir,
      state,
    });
    if (wtFailRes.status !== "QA_FAIL") {
      throw new Error(`Expected worktree QA_FAIL, got ${wtFailRes.status}`);
    }
    if (runGit(["status", "--porcelain"], cloneDir).stdout.trim() !== "") {
      throw new Error("main working tree was left dirty after QA_FAIL rollback");
    }
    if (fs.existsSync(path.join(cloneDir, "src/core/broken_selftest.ts"))) {
      throw new Error("Broken file leaked onto main after QA_FAIL rollback");
    }
    if (runGit(["branch", "--list", "lane/selftest_wt_qafail"], cloneDir).stdout.trim() !== "") {
      throw new Error("Failed lane branch was not deleted on QA_FAIL rollback");
    }
    const qaLogMd = fs.readFileSync(path.join(hubDir, "02_to_gemini_web", "packs", "99_LIVE_STATUS_AND_QA_LOG.md"), "utf8");
    if (!qaLogMd.includes("QA_FAIL") || !qaLogMd.includes("tsc --noEmit")) {
      throw new Error("99_LIVE_STATUS_AND_QA_LOG.md missing QA_FAIL report after rollback");
    }

    const wtPassRes = await applySinglePacket({
      rawText: JSON.stringify({
        format: "nagi_lane_packet_v1",
        packetId: "selftest_wt_pass",
        lane: "qa-audit",
        summary: "Valid docs note on isolated lane branch",
        writes: [{ path: "docs/SELFTEST_LANE_OK.md", content: "# Lane Pass\n" }],
      }),
      sourceLabel: "selftest_pass",
      flags: { "hub-root": hubDir, "repo-root": cloneDir, "no-pr": true, "no-resync": true },
      hubRoot: hubDir,
      state,
    });
    if (wtPassRes.status !== "BRANCH_READY") {
      throw new Error(`Expected BRANCH_READY, got ${wtPassRes.status}: ${JSON.stringify(state.lastQa)}`);
    }
    if (fs.existsSync(path.join(cloneDir, "docs/SELFTEST_LANE_OK.md"))) {
      throw new Error("Branch file leaked into main working directory");
    }
    if (!runGit(["rev-parse", "--verify", "refs/remotes/origin/lane/selftest_wt_pass"], cloneDir).ok) {
      throw new Error("Passing lane branch was not pushed to origin");
    }

    // 6. Event queue + ack-events roundtrip check
    saveEventsStore({ events: [], acknowledgedPrKeys: [] });
    recordAgentEvent({ packetId: "ev_test_01", lane: "qa", status: "PR_OPENED", prUrl: "https://github.com/pakhou-ao/project_novel_migrate/pull/999" });
    const beforeAck = loadEventsStore();
    if (beforeAck.events.length !== 1 || beforeAck.events[0].handledBySteward !== false) {
      throw new Error("recordAgentEvent failed to queue unhandled event");
    }
    cmdAckEvents({ "pr-key": "999:2026-12-01T00:00:00Z" });
    const afterAck = loadEventsStore();
    if (!afterAck.events[0].handledBySteward || !afterAck.acknowledgedPrKeys.includes("999:2026-12-01T00:00:00Z")) {
      throw new Error("cmdAckEvents failed to mark handledBySteward or store pr-key");
    }

    console.log(
      "[gemini-lane self-test] PASS (packs=6, guards=ok, patches=ok, conflict-lock=ok, undo=ok, api-budget-cap=ok, worktree-rollback=ok, worktree-branch=ok, events=ok)"
    );
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    fs.rmSync(gitTestRoot, { recursive: true, force: true });
    if (backupCreated) fs.rmSync(path.join(BACKUPS_DIR, backupCreated), { recursive: true, force: true });
    if (prevStateExisted && prevStateRaw !== null) fs.writeFileSync(STATE_PATH, prevStateRaw, "utf8");
    else if (!prevStateExisted && fs.existsSync(STATE_PATH)) fs.rmSync(STATE_PATH, { force: true });
    if (prevEventsExisted && prevEventsRaw !== null) fs.writeFileSync(EVENTS_PATH, prevEventsRaw, "utf8");
    else if (!prevEventsExisted && fs.existsSync(EVENTS_PATH)) fs.rmSync(EVENTS_PATH, { force: true });
  }
}

const [, , action, ...rest] = process.argv;
const flags = parseFlags(rest);

switch (action) {
  case "sync-packs":
    cmdSyncPacks(flags);
    break;
  case "apply":
    await cmdApply(flags);
    break;
  case "undo":
    cmdUndo(flags);
    break;
  case "watch":
    await cmdWatch(flags);
    break;
  case "wait-event":
    await cmdWaitEvent(flags);
    break;
  case "ack-events":
    cmdAckEvents(flags);
    break;
  case "self-test":
    await cmdSelfTest();
    break;
  default:
    console.log(
      "Usage: npm run tool -- gemini-lane <sync-packs|apply|watch|wait-event|ack-events|undo|self-test> [--file <p>] [--clipboard] [--auto-merge] [--sync-packs] [--local-only] [--run-jobs] [--allow-python] [--skip-qa] [--max-wait-sec <n>] [--pr-key <k>] [--hook-only]"
    );
    break;
}

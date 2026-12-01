# Project Nagi — Parallel Multi-Lane Gemini Web Workflow

> **Design Rule**: This document describes **architecture, security boundaries, and lane orchestration** for offloading bulk engineering/pipeline work to multiple parallel Gemini Web chats while keeping `.env` secrets, large binary art caches, and `localhost:5180` execution strictly local.

---

## 1. Dual-Track Cloud Architecture (Google Drive `Nagi_Hub` + Private GitHub PR Gate)

```mermaid
flowchart LR
  Repo["GitHub Private Repo + Local main<br/>(src / registry / docs / tools / pipelines)"] -->|"npm run gemini:sync"| Packs["6 Domain Packs (.md)<br/>G:/My Drive/Nagi_Hub/02_to_gemini_web/packs/"]
  Packs -->|"Read 1-2 Packs"| L1["Gemini Chat A<br/>(Art Pipeline: 換裝 / Chibi / Pose CG)"]
  Packs -->|"Read 1-2 Packs"| L2["Gemini Chat B<br/>(3D Furniture / Scenes / Venues)"]
  Packs -->|"Read 1-2 Packs"| L3["Gemini Chat C<br/>(VN Story / Core / UI / QA Audit)"]
  L1 & L2 & L3 -->|"nagi_lane_packet_v1<br/>(Drive Inbox or Clipboard)"| Gate["Local Gate: gemini-lane watch<br/>(Path Guard + baseSha256 + lane/<packetId> Worktree)"]
  Gate -->|"writes / jsonMerges"| WT["Isolated Worktree: lane/<packetId>"]
  WT -->|"Local QA Gate"| QA["registry validate + tsc --noEmit + qa-smoke"]
  QA -->|"QA_FAIL -> Auto-Rollback"| Packs
  QA -->|"PASS -> Push & gh pr create"| PR["GitHub PR -> .github/workflows/nagi-ci.yml"]
  PR -->|"--auto-merge (Squash after CI)"| Repo
  Gate -->|"budget-capped .env jobs"| LocalAPI["Local Runners<br/>(flow_pack / api_batch / board / remove_bg)"]
  LocalAPI -->|"1-image _phone.jpg"| Smoke["00_smoke_temp/<packetId>/"]
  Repo -->|"HMR"| Vite["localhost:5180"]
```

---

## 2. Why This Replaces Single-Zip Repo Packing

1. **Solves Drive Multi-File Slowness**: Instead of reading dozens of scattered TypeScript/JSON files over Google Drive, each Gemini Web chat reads only **1–2 consolidated Markdown Context Packs** under `Nagi_Hub/02_to_gemini_web/packs/`.
2. **Enables Parallel Multi-Chat Lanes with Worktree Isolation**: Different Gemini Web chats work simultaneously on separate domains (`docs/**`, `pipelines/qa/**`, `pipelines/**`, `registry/**`, `src/**`, `sandbox/**`) while `tools/**`, `.github/**`, `.vscode/**`, and `.env*` remain strictly blocked. Every packet is tested in an isolated `lane/<packetId>` worktree: `QA_FAIL` rolls back immediately leaving `main` 100% clean, while `PASS` pushes a branch and opens a GitHub PR.
3. **Zero-Key-Exposure Local API Execution**: `.env` never leaves the local Windows PC. Gemini Web emits declarative `nagi_flow_batch_v2` or `nagi_api_batch_v1` specs; the local runner injects `GEMINI_API_KEY` or `DEEPSEEK_API_KEY` at execution time under strict task-count budget caps (`--max-images`, `--max-text`) and pushes `_phone.jpg` review boards back to Drive. (`ATLASCLOUD_API_KEY` / `dsh` remain strictly isolated to NSFW local pipelines.)

---

## 3. Division of Labor: Gemini Web vs. Local Windows

| Task Type | Runs in Gemini Web (Linux Sandbox) | Runs Locally on Windows (`localhost:5180` + CLI) |
| :--- | :--- | :--- |
| **3D Furniture & Scene Math** | Compute procedural vertices/UVs, bounding boxes, and geometry sanity checks in Python | Live WebGL/HMR preview (`npm run inspect`), TypeScript compile (`tsc`) |
| **Artwork Pipelines (`換裝` / `chibi化` / `Pose CG`)** | Draft `pipelines/*.py` guides, `nagi_flow_batch_v2` DAG specs, `nagi_api_batch_v1` specs, PIL/matplotlib wireframe pose prototypes | Execute Flow packing (`flow-pack`), `api_batch`, `remove-bg`, and render `_phone.jpg` contact sheets |
| **Venues & VN Modules** | Design room options, hotspot coordinates, dialogue trees; emit `jsonMerges` | Schema/registry validation (`registry validate`) and `qa-smoke` deterministic run |
| **Core / UI / QA & Docs** | Author scoped `src/**`, `pipelines/qa/**`, or `docs/**` edits referencing `baseSha256` | Worktree QA + GitHub Actions CI (`nagi-ci.yml`) + HMR on `localhost:5180` |

---

## 4. Local Daily Commands

Keep two terminals running on Windows (VS Code also auto-starts `npm.cmd run gemini:watch` on folder open via `.vscode/tasks.json`):
1. `npm run inspect` — starts Vite dev server (`http://localhost:5180`) with HMR and `/__atlas_lab/*` local proxies.
2. `npm run gemini:watch` — polls `Nagi_Hub/03_from_gemini_web/` and Windows Clipboard, tests packets in `lane/<packetId>` worktrees, auto-rolls back on `QA_FAIL`, opens GitHub PRs on `PASS` (pass `--auto-merge` to squash-merge automatically after `nagi-ci.yml` passes), and refreshes `99_LIVE_STATUS_AND_QA_LOG.md`.

Useful recovery & targeted commands:
- `npm run gemini:sync` — manually refresh all 6 Drive packs (add `--focus <slug> --files <a,b>` for a temporary `FOCUS_<slug>.md`).
- `npm run tool -- gemini-lane apply --file <packet.json> --auto-merge` — apply a packet in an isolated worktree, open PR, wait for GitHub Actions CI, squash-merge into `main`, and resync packs.
- `npm run tool -- gemini-lane undo --id latest` — roll back the most recent `--local-only` applied packet from `logs/gemini-backups/`.

---

## 5. Ready-to-Paste Starter Prompts for Parallel Gemini Web Chats

### Prompt A — Artwork Pipeline (`換裝 / Chibi化 / 穩定 Pose CG`)
```text
請先讀取 Google Drive 中 Nagi_Hub/02_to_gemini_web/packs/ 內的：
1. 00_PROTOCOL_AND_LANES.md
2. 02_ART_PIPELINE_KIT.md
3. 99_LIVE_STATUS_AND_QA_LOG.md

本對話負責「art-pipeline」工作線。請使用你的 Python 沙盒協助設計／驗證純幾何或規格 JSON，並嚴格只輸出一個符合 nagi_lane_packet_v1 格式的 JSON（存到 Nagi_Hub/03_from_gemini_web/art_<slug>.json 或讓我一鍵複製）。
禁止要求讀取 .env 或任何 API Key；若需生圖測試，請產出 nagi_flow_batch_v2 或 nagi_api_batch_v1 規格檔並附上 jobs 宣告，由本地自動執行並回傳 00_smoke_temp/ 審閱拼圖。

本次任務目標：[在此填入：例如建立換裝 / chibi化 / 指定 pose 3D導引生圖 pipeline 與首輪 2 張 smoke test]
```

### Prompt B — 3D 家具 / 場景 / Venue 佈局
```text
請先讀取 Google Drive 中 Nagi_Hub/02_to_gemini_web/packs/ 內的：
1. 00_PROTOCOL_AND_LANES.md
2. 03_SCENE_3D_FURNITURE_AND_VENUES.md
3. 99_LIVE_STATUS_AND_QA_LOG.md

本對話負責「scene-3d」工作線。編輯現有檔案時請從 99_LIVE_STATUS_AND_QA_LOG.md 帶入完整 baseSha256；若要在 registry/venues.json 新增或調整局部資料，請優先使用 jsonMerges（JSON Pointer）避免與其他對話衝突。
輸出請嚴格使用單一 nagi_lane_packet_v1 JSON。

本次任務目標：[在此填入：例如設計某據點的 3D 家具網格與房間互動熱點佈局]
```

### Prompt C — VN 劇情與事件模組
```text
請先讀取 Google Drive 中 Nagi_Hub/02_to_gemini_web/packs/ 內的：
1. 00_PROTOCOL_AND_LANES.md
2. 01_REGISTRY_AND_SCHEMAS.md
3. 04_VN_AND_CORE_ENGINE.md
4. 99_LIVE_STATUS_AND_QA_LOG.md

本對話負責「vn-story」工作線。請遵守 AGENTS.md 的繁體中文口語與無劇透基準，優先使用 jsonMerges 寫入 registry/vn-scripts.json 的指定節點，不要整檔覆蓋。輸出單一 nagi_lane_packet_v1 JSON。

本次任務目標：[在此填入：例如新增某個日常據點的 VN 互動節點]
```

### Prompt D — 核心邏輯 / UI 修復（配合 localhost:5180 與 QA Log）
```text
請先讀取 Google Drive 中 Nagi_Hub/02_to_gemini_web/packs/ 內的：
1. 00_PROTOCOL_AND_LANES.md
2. 04_VN_AND_CORE_ENGINE.md（若需檢視特定 UI 檔，請讀取對應 FOCUS_*.md）
3. 99_LIVE_STATUS_AND_QA_LOG.md

本對話負責「core-ui」工作線。請遵守 UI_STANDARD.md 規範，修改檔案時務必帶入 99_LIVE_STATUS_AND_QA_LOG.md 的最新 baseSha256，並僅輸出單一 nagi_lane_packet_v1 JSON。

本次任務目標：[在此填入：例如根據 99_LIVE_STATUS_AND_QA_LOG.md 修復報錯或調整指定 UI 元件]
```

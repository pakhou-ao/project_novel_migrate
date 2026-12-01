# Project Nagi — Minimal 3-Track Cooperation Workflow

> **Architecture**: **GitHub (`pakhou-ao/project_novel_migrate`)** holds all code/registries/docs/pipelines and enforces PR CI; **Google Drive (`G:/My Drive/Nagi_Hub`)** handles visual/art handoff and temporary large-wave relays; **Local Windows PC** tests packets in isolated `lane/<packetId>` worktrees, opens/merges PRs, and executes `.env` art pipelines.

---

## 1. Track Responsibilities

```mermaid
flowchart LR
  GH["GitHub: pakhou-ao/project_novel_migrate<br/>(Code / Registry / Docs / Pipelines)"] -->|"Read-only snapshot"| GW["Gemini Web"]
  GH <-->|"Cloud-native PR (alt)"| Jules["Google Jules"]
  GW -->|"1-click Copy (patches/jsonMerges)<br/>or drop large wave in 03_from_gemini_web/"| Watch["Local PC: gemini:watch<br/>(Hot-reload + lane/<packetId> worktree)"]
  Watch -->|"QA_FAIL -> Rollback + logs/LAST_QA_REPORT.md"| Watch
  Watch -->|"QA_PASS -> Push + gh pr create"| PR["GitHub PR + nagi-ci.yml"]
  PR -->|"Review & Squash Merge"| GH
  GH -->|"git pull"| Local["Local PC (.env + localhost:5180)"]
  Local -->|"Art review & vault sync"| Drive["Google Drive: Nagi_Hub<br/>(00_smoke_temp / 01_mobile_review / 04_flow_exchange / 05_art_vault)"]
```

| Track | Owns | Why |
| :--- | :--- | :--- |
| **GitHub (`pakhou-ao/project_novel_migrate`)** | `src/**`, `registry/**`, `docs/**`, `tools/**`, `pipelines/**` | Single source of truth readable directly by Gemini Web; every PR runs `.github/workflows/nagi-ci.yml`. |
| **Minimal PR Relay (`gemini-lane`)** | `nagi_lane_packet_v1` (`patches` / `jsonMerges` / `writes`) | Gemini Web mounts private GitHub repos read-only; local `gemini:watch` relays packets into `lane/<packetId>` worktrees, tests QA, opens a GitHub PR, and deletes the relay file from Drive immediately. |
| **Google Drive (`Nagi_Hub`)** | `00_smoke_temp/`, `01_mobile_review/`, `04_flow_exchange/`, `05_art_vault/` | Zero `.md` code packs or archive clutter; purely for mobile/desktop art review, Flow DAG exchange, and `drive sync-art` backups. |
| **Local Windows PC** | `.env` API execution, `npm run inspect`, PR integration | Only environment with API keys, GPU/Python tooling, and write access to `pakhou-ao/project_novel_migrate`. |

---

## 2. Gemini Web Output Rules (`nagi_lane_packet_v1`)

1. **Read Code Directly from GitHub**: Do not ask for `02_to_gemini_web/packs/*.md`; inspect files directly from your mounted `pakhou-ao/project_novel_migrate` repository.
2. **Prefer Compact Diffs**:
   - Use **`patches`** (`path`, optional `baseSha256`, `edits: [{ target, replacement }]`) for surgical edits to existing TypeScript/Markdown files.
   - Use **`jsonMerges`** (RFC 6901 JSON Pointer) for localized edits in `registry/*.json`.
   - Use **`writes`** for new files or large wave rewrites.
3. **Delivery**:
   - **Small packets**: Print a single ````json ```` block with `"format": "nagi_lane_packet_v1"` for 1-click Copy into `gemini:watch --clipboard`.
   - **Large multi-file waves**: Save a `.json` file into `Nagi_Hub/03_from_gemini_web/<lane>_<slug>.json` (auto-archived locally to `logs/lane-archive/` and removed from Drive after processing).
4. **Security Boundaries**:
   - Writable: `src/**`, `registry/**`, `docs/**`, `pipelines/**` (including `pipelines/qa/**`), `sandbox/**`.
   - Blocked: `tools/**`, `.github/**`, `.vscode/**`, `.env*`.

---

## 3. Daily Local Commands

- `npm run inspect` — Start Vite HMR server (`http://localhost:5180`).
- `npm run gemini:watch` — Singleton hot-reloading watcher (polls Drive inbox & clipboard, runs isolated worktree QA, opens GitHub PRs).
- `npm run tool -- drive sync-art` — Incrementally mirror finalized SFW runtime art (`public/characters`, `game`, `scenes`, `items`) into `Nagi_Hub/05_art_vault/`.
- `npm run gemini:sync` — *(Optional legacy fallback)* Manually generate `02_to_gemini_web/packs/*.md` only if an offline chat without GitHub access needs them.

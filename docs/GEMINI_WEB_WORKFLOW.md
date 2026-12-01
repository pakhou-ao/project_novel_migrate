# Project Nagi — Minimal 3-Track Cooperation Workflow

> **Architecture**: **GitHub (`pakhou-ao/project_novel_migrate`)** holds all code/registries/docs/pipelines and enforces PR CI; **Google Drive (`G:/My Drive/Nagi_Hub`)** handles visual/art handoff and direct `.json` packet drops in `03_from_gemini_web/`; **Antigravity Standing Steward (`Nagi PR & Drive Steward`)** handles all Drive monitoring, worktree QA, GitHub PR creation, and safe Squash Merging automatically.

---

## 1. Track Responsibilities

```mermaid
flowchart LR
  GH["GitHub: pakhou-ao/project_novel_migrate<br/>(Code / Registry / Docs / Pipelines)"] -->|"Read-only snapshot"| GW["Gemini Web"]
  GW -->|"Save .json packet directly"| Inbox["Google Drive:<br/>Nagi_Hub/03_from_gemini_web/"]
  Inbox -->|"Zero-token wakeup"| Steward["Antigravity Steward<br/>(wait-event -> lane/<packetId> worktree)"]
  Steward -->|"QA_FAIL -> Rollback + alert"| User["User / Logs"]
  Steward -->|"QA_PASS -> Remove from Drive + gh pr create"| PR["GitHub PR + nagi-ci.yml"]
  PR -->|"CI PASS + Zero local overlap -> Squash Merge"| GH
  GH -->|"git merge --ff-only"| Local["Local PC (.env + localhost:5180)"]
  Local -->|"Art review & vault sync"| Drive["Google Drive: Nagi_Hub<br/>(00_smoke_temp / 01_mobile_review / 04_flow_exchange / 05_art_vault)"]
```

| Track | Owns | Why |
| :--- | :--- | :--- |
| **GitHub (`pakhou-ao/project_novel_migrate`)** | `src/**`, `registry/**`, `docs/**`, `tools/**`, `pipelines/**` | Single source of truth readable directly by Gemini Web; every PR runs `.github/workflows/nagi-ci.yml`. |
| **Google Drive (`Nagi_Hub`)** | `00_smoke_temp/`, `01_mobile_review/`, `04_flow_exchange/`, `05_art_vault/`, transient `03_from_gemini_web/` | Pure art/visual hub plus a clean dropbox (`03_from_gemini_web/`) for `nagi_lane_packet_v1` JSON files (auto-deleted from Drive once processed). |
| **Antigravity Standing Steward** | `gemini-lane wait-event`, PR review, `gh pr merge --squash` | Single unified monitor (zero duplicate background watchers, zero manual clipboard copy-paste). |
| **Local Windows PC (`start-nagi.bat`)** | `http://localhost:5180` Vite HMR + `.env` art execution | `start-nagi.bat` launches only Vite (`5180`) and the browser under normal user permissions. |

---

## 2. Gemini Web Output Rules (`nagi_lane_packet_v1`)

1. **Read Code Directly from GitHub**: Inspect files directly from your mounted `pakhou-ao/project_novel_migrate` repository. Do **not** ask for `02_to_gemini_web/packs/*.md` or `99_LIVE_STATUS_AND_QA_LOG.md`.
2. **Deliver Directly to Google Drive (No Clipboard Copy-Paste)**:
   - Save your output as a `.json` file directly into Google Drive `Nagi_Hub/03_from_gemini_web/<lane>_<slug>.json` with `"format": "nagi_lane_packet_v1"`.
   - Do **not** ask the user to copy JSON to the Windows clipboard or run manual apply commands.
3. **Prefer Compact Operations**:
   - Use **`patches`** (`path`, optional `baseSha256`, `edits: [{ target, replacement }]`) for surgical edits to existing TypeScript/Markdown files.
   - Use **`jsonMerges`** (RFC 6901 JSON Pointer) for localized edits in `registry/*.json`.
   - Use **`writes`** for new files or large wave rewrites (set `"baseSha256": null` if unknown, or compute exact SHA-256 from the mounted GitHub snapshot).
4. **Security Boundaries**:
   - Writable: `src/**`, `registry/**`, `docs/**`, `pipelines/**` (including `pipelines/qa/**`), `sandbox/**`.
   - Blocked: `tools/**`, `.github/**`, `.vscode/**`, `.agents/**`, `.env*`.

---

## 3. Daily Local Commands

- Double-click [`start-nagi.bat`](file:///d:/project_novel_migrate/start-nagi.bat) (or `npm run inspect`) — Starts Vite HMR server (`http://localhost:5180`) and opens the browser.
- `npm run tool -- drive sync-art` — Incrementally mirror finalized SFW runtime art (`public/characters`, `game`, `scenes`, `items`) into `Nagi_Hub/05_art_vault/`.
- Drive & PR monitoring runs continuously inside the pinned Antigravity **Nagi PR & Drive Steward** conversation via `node tools/cli.mjs gemini-lane wait-event --run-jobs`.

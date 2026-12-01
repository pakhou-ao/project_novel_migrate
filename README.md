# 《凪 Nagi》 (`project_novel_migrate`) — Global Workspace & Alpha Sprint Tracker

> **Single Source of Truth**: Code, registries, specs, and global sprint tracking live in this repository (`pakhou-ao/project_novel_migrate`); heavy visual review boards and Flow batches sync via Google Drive `Nagi_Hub`.

## 1. Quick Navigation (Global Docs & Registries)

| Document / Module | Purpose |
| :--- | :--- |
| **[docs/ALPHA_DEV_PLAN_AND_DEBUG_LEDGER.md](docs/ALPHA_DEV_PLAN_AND_DEBUG_LEDGER.md)** | **Global 7-Day + Post-Freeze Master Schedule (`S1–S8` × 5 Lanes, 40 tasks), 34-Item Debug Alignment Ledger (`#1–#34`), 31 Release Gates, and 2026-12-01 System & VN v3 Architecture Specs** |
| **[TODO.md](TODO.md)** | Outcome-driven (`What / When / Why`) feature & expansion backlog |
| **[docs/SYSTEM_ARCHITECTURE.md](docs/SYSTEM_ARCHITECTURE.md)** | Core 15-minute calendar, Agency & Fame (`1★–5★`), 3 moddable Career Modules, 6-Grid Protagonist Physique, Personal Studio, and Crystal Dice data flow |
| **[docs/UI_STANDARD.md](docs/UI_STANDARD.md)** | Mandatory Bright-Glass visual standard (Rules 1–20: `>= 65%` visual ratio, zero hint text, zero SaaS blue, zero dark/obsidian theme, zero hover-only traps) |
| **[docs/GEMINI_WEB_WORKFLOW.md](docs/GEMINI_WEB_WORKFLOW.md)** | Minimal 3-Track GitHub PR + Google Drive `Nagi_Hub` + `pr-steward` automation workflow |
| **[docs/VENUES_OVERVIEW.md](docs/VENUES_OVERVIEW.md)** | Spoiler-safe overview of 10 Tokyo districts and urban venues |

## 2. Commit Checkpoints (`CP-1` – `CP-5`)

- [ ] **`CP-1` (`alpha-cp1-foundation` · End of S2)** — CameraRig + 0m Home-Salon Corridor + Chibi Wall Margin + Map Pan/Zoom Perf (`perf_map_zoom.mjs`) + PG Portfolio #1
- [ ] **`CP-2` (`alpha-cp2-sim-ux` · End of S4)** — 16×16m Build Overhaul + Salon Star Milestone + Bright-Glass Crystal Dice + 1.5x Log Time Sweep + Devlog #1 + PG Portfolio #2
- [ ] **`CP-3` (`alpha-cp3-ai-session` · End of S5)** — 6-State R17 Body CG + Body Lab (`塑形鏡`) + CF Dual-Pool Anti-Abuse Gate + 10-Turn Dynamic NPC Chat + PG Portfolios #3 & #4
- [ ] **`CP-4` (`alpha-cp4-voice-onboarding` · End of S6)** — Half-Line Key TTS + Bright-Glass Banner Achievements + 4-Step Zero-Text Spotlight Onboarding + 1-Click-1-Screenshot Dependency Audit + Devlog #2
- [ ] **`CP-5` (`alpha-v1.0-public` · Post-Freeze S8)** — Cloudflare Protected Alpha Release + 30s/60s Remotion Promo Videos (PG13–R15) + Final PG Technical Portfolio Pack

## 3. Daily CLI & Global Progress Commands

```bash
# Print live global completion summary across S1-S8, Debug-34, QA Gates, and TODO.md
node pipelines/qa/dev_plan_status.mjs

# Start local Vite HMR workbench (http://localhost:5180)
npm run inspect

# Run PR/Drive hot-reloading lane watcher
npm run gemini:watch

# Run deterministic QA suite
npm run tool -- registry validate
npx tsc --noEmit
npm run tool -- qa-smoke --self-test
node pipelines/qa/ui_audit.mjs --self-test
node pipelines/qa/perf_map_zoom.mjs --self-test
```

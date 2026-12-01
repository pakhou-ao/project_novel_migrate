# Project Nagi — Workspace Guide

## 0. Communication & Intent Interpretation
- **Response Language**: Always reply in **Traditional Chinese (繁體中文)** regardless of the language or mixed-language shorthand used in the prompt. Keep code, CLI commands, file paths, and technical identifiers in English.
- **Intent Over Literalism**: Treat the user's phrasing, rough terminology, and concrete examples as **illustrative signals of underlying intent**, not literal specifications to hardcode. Prompts are often typed quickly on mobile—extract the core engineering or design principle rather than locking in offhand examples or sample numbers. When intent vs. literal requirement is ambiguous, ask for confirmation first.
- **Spoiler Avoidance**: Unless explicitly requested by the user, avoid spoilers—especially Type 1 (`romanceable`) character details, main storyline developments, monumental turning points, and NSFW content. Default to discussing mechanics, schemas, and aggregate distributions rather than exposing specific story or character content unprompted.

## 1. Focus Modes (Per-Chat Scope)
When the user specifies a mode in conversation, scope context and edits accordingly:
- `exec` — Run existing pipelines and Shared Utilities (`npm run tool -- list`). Do not edit `src/` or invent ad-hoc scripts.
- `rd` — Prototype new techniques in `sandbox/<topic>/` (`ephemeral`) or build parameterized utilities in `tools/<category>/` (`reusable`).
- `game` — Work on runtime code and `registry/*.json`. Skip loading art pipeline docs unless requested.
- `qa` — Run fast deterministic smoke logs for review; use Playwright only for targeted button checks and mobile screenshots.

## 2. Script & Smoke Output Discipline (`ephemeral` vs `reusable`)
- Always check `npm run tool -- list` (`tools/manifest.json`) before writing any helper script.
- **`ephemeral` (One-Off Probes & Smoke Outputs)**: Place temporary scripts strictly under `sandbox/<topic>/`. Store conversation-specific smoke test images in the conversation's isolated `scratch/` artifact directory (or push via `drive push-review --smoke --conv <id>` to `00_smoke_temp/`) so workspace and formal review folders stay unpolluted.
- **`reusable` (Shared Utilities)**: Place under `tools/<category>/`, accept explicit CLI flags, resolve paths via `workspace.config.json` (zero hardcoded paths), emit `receipt.json`, and register via `npm run tool -- register`.

## 3. Single Source of Truth & Documentation
- `registry/*.json` is the sole authority shared by TypeScript and Python for appearance, tags, characters, venues, and gameplay parameters.
- Markdown specs in `docs/` explain **system mechanics and architecture only**—never hand-copy volatile balance numbers or counts.
- [UI_STANDARD.md](file:///d:/project_novel_migrate/docs/UI_STANDARD.md) is the mandatory visual-dominance (`>= 65%` picture ratio), zero-hint-text, icon-only chrome, and atmospheric bright-glass palette standard for all frontend UI work.

## 4. Provider, Cost & Clean-Slate Art Boundaries
- **100% Clean-Slate Visuals**: All visual art, character palettes, shaders, and maps will be newly created via the clean pipeline. Do **not** copy or reuse any visual assets, shaders, or maps from `D:/project_novel` unless explicitly approved item-by-item by the user.
- **NSFW Paid Channel & In-Game Debug Chat**: `ATLASCLOUD_API_KEY` and `dsh` are reserved strictly for NSFW pipelines via `npm run tool -- dsh ...` (isolated in `D:/project_novel_dsh`). `DEEPSEEK_API_KEY` is additionally permitted for SFW real-time in-game debug NPC short chat exclusively through the local Vite dev-server proxy (`/__atlas_lab/npc-chat`, never bundled into client assets).
- **Cloud & Flow Channel**: Route review boards and debug bundles via Google Drive Desktop (`G:/My Drive/Nagi_Hub`); Google Flow uses single-folder DAG batch upload + V2 JSON export.
- **GitHub Repository & Account Pin**: Bind all Git remotes, commits, and PR workflows strictly to GitHub account `pakhou-ao` (`pakhou.ao@gmail.com`, `https://github.com/pakhou-ao/project_novel_migrate`). Never push to or use `Anthem22official` in this workspace.
- **Read-Only Legacy**: `D:/project_novel` is a frozen reference source—never create, edit, or delete files inside it.

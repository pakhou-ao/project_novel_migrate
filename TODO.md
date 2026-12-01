# Project Nagi — Project TODO & Deferred Milestones

> ## Authoring Format (Pinned Rule — Read Before Adding/Editing)
> Keep this file clean, searchable, and resilient to technical refactors:
> 1. **Outcome-Driven (`What`, NEVER `How`)**: Describe the target capability or player/user outcome to achieve—do **not** prescribe implementation details or code structures that may become obsolete.
> 2. **Trigger Condition (`When`)**: State the concrete milestone or prerequisite that must be true before starting this item.
> 3. **Background & Context (`Why`)**: Provide enough context on what problem this solves and why it was deferred so future sessions never lose track of intent.

---

## Global Sprint Plan & Live Progress
- **Active Master Schedule & 34-Item Debug Ledger**: Track day-by-day `S1–S8` sprint tasks, yesterday's 34 debug alignment items, 31 release gates, and newly aligned 3D/Event/VN-v3 specifications in **[docs/ALPHA_DEV_PLAN_AND_DEBUG_LEDGER.md](docs/ALPHA_DEV_PLAN_AND_DEBUG_LEDGER.md)** (run `node pipelines/qa/dev_plan_status.mjs` for live CLI progress).

---

## Gameplay & Pipeline Backlog

### [TODO-001] Save-Aligned Progressive Character Info Reveal
- **Outcome (What)**: Character views dynamically control how much profile information is visible per character (progressively unlocking occupation, frequented venues, traits, and deeper details) aligned with actual in-game progression/save state, rather than exposing spoilers upfront or hiding everything permanently.
- **Trigger Condition (When)**: Start **only after** the complete First-Month gameplay loop is playable and verified end-to-end.
- **Background & Context (Why)**: During early roster design and baseline face/name inspection, showing anything beyond name and a neutral clothed portrait spoils the blind playthrough experience. Data schemas already reserve `revealLevel`, while all human-facing views remain locked at baseline (`0` — `displayName`, `fullName`, and `everyday` clothed portrait only) until First-Month gameplay is finished.

### [TODO-002] Realistic Calendar Booking, Inbound Client Calls & Full-Cast Map Autonomy
- **Outcome (What)**: Eliminate instant street-to-salon invitation teleportation; all salon treatments happen at scheduled future calendar slots booked primarily via realistic inbound client calls/messages (or player-proposed reservation slots), while all registered named NPCs autonomously move across city venues/rooms by time period and trigger time-bound events.
- **Trigger Condition (When)**: During Game Runtime Core migration & refactor.
- **Background & Context (Why)**: The legacy engine unnaturally teleported both player and NPC straight to the salon on the spot, mislabeled spa call-ins as hangouts, and only ran map routines for 8 characters instead of the full registered cast.

### [TODO-003] Investigative Client-Reading Session & Expandable Implements/Techniques
- **Outcome (What)**: Transform salon sessions from static RPG-like skill clicking into an interactive client-reading experience where each client has an endurance-based release threshold, dynamic target zones, and subtle unspoken session desires/goals (such as preferring edging without finishing, avoiding early release, or quietly wanting a specific service), alongside support for learning extra techniques and using shop-bought or event-claimed implements (e.g., strokers/sleeves, dildos, restraints).
- **Trigger Condition (When)**: When building/upgrading the Salon Session runtime module.
- **Background & Context (Why)**: A fixed universal bar makes every client play identically; subtle reaction-reading plus implements and learnable regional techniques makes each session an authentic deduction of the client's preferences.

### [TODO-004] Protagonist Attribute & Social Check Depth Expansion
- **Outcome (What)**: Enhance the protagonist's core status/attribute system so stat growth and temporary states provide richer, more meaningful modifiers across social dice checks, dialogue options, and specialized treatment unlocks.
- **Trigger Condition (When)**: After baseline calendar, booking, and first-month salon loop are playable and smoke-tested.
- **Background & Context (Why)**: The core D8 dice check mechanic is preserved at baseline so protagonist status depth can be tuned holistically once playtest telemetry shows where checks need more texture.

### [TODO-005] Deep End-to-End Wiring of Hidden Pervasive Relationship Sliders
- **Outcome (What)**: Ensure all 10 relationship sliders remain completely invisible in the UI while nearly every meaningful player action (dialogue responses, phone replies, public discretion, gift/implement choices, and subtle in-session decisions) slightly adjusts the relevant sliders—and verify via deep scan/smoke telemetry that those accumulated hidden sliders actively drive future character plot branches and attitude shifts.
- **Trigger Condition (When)**: During Game Engine & Narrative Director integration, verified via automated multi-day Smoke Play logs before writing long-arc scripts.
- **Background & Context (Why)**: Unlike visible affinity stages, relationship sliders serve as an unseen behavioral record of how the player treats each character over time, driving personalized story progression without gamey visible bars.

### [TODO-006] Fixed Modular Treatment Rooms & Regional Skill Progression
- **Outcome (What)**: Tie salon progression strictly to unlocking fixed modular rooms/facilities (removing custom drag-and-drop furniture decoration and anonymous walk-in visitors), where unlocking facilities like a bath suite, partition/glory-hole booth, or sensory room unlocks a dedicated Treatment Family whose specialized techniques are learned across different city regions over the 180+ day debt arc.
- **Trigger Condition (When)**: During Salon Operations & Room Progression runtime build.
- **Background & Context (Why)**: Modular room upgrades keep spatial progression focused and clean without tedious furniture placement, while splitting treatments by room prevents skill bloat and anchors long-term economic/story pacing.

### [TODO-007] High-Precision Character Background Removal Evaluation
- **Outcome (What)**: Achieve clean, halo-free character cutouts superior to the legacy `isnetis.onnx` baseline by evaluating alternative generation/matting workflows—specifically comparing NanoBanana companion mask generation from original images, forced solid magenta (`#FF00FF`) background generation, and batch high-precision matting models on Google Colab.
- **Trigger Condition (When)**: During Character Artwork Pipeline R&D before mass-generating final character sprites.
- **Background & Context (Why)**: Current `isnetis.onnx` edge unmixing leaves noticeable artifacts on fine hair and light clothing; testing mask-pair, magenta-key, and Colab segmentation upfront prevents reworking hundreds of sprites later.

### [TODO-008] Deep Timetable Negotiation, Slot Conflicts & Multi-Client Event Triggers
- **Outcome (What)**: Build a deep appointment negotiation system grounded in each NPC's personal timetable—where NPCs propose slots based on their own free hours, and the player can counter-propose alternative times or suggest joint bookings, organically triggering curated multi-character (`3P`) sessions or jealousy/collision events when rescheduling or double-booking possessive characters.
- **Trigger Condition (When)**: Dedicated design pass prior to implementing the new Appointment & Narrative Trigger engine.
- **Background & Context (Why)**: Because scripts are authored rather than infinitely generated, bounding multi-character jealousy and `3P` triggers through concrete timetable overlaps and negotiation choices makes high-drama events feel earned, logical, and tightly controllable.

### [TODO-009] Sims-Style Situational Status Buffs (Moodlets)
- **Outcome (What)**: Grant meaningful temporary status buffs from everyday urban activities, venue visits (such as viewing an art gallery, soaking in a bath, or dining), items, and events so daily life choices actively feed into social checks, AP efficiency, and session performance.
- **Trigger Condition (When)**: After core daily time-slot movement and tired/fatigue notifications are running.
- **Background & Context (Why)**: Pairing non-lethal next-day tiredness with positive Sims-like activity buffs makes exploring city venues and managing inventory rewarding rather than purely punitive.

### [TODO-010] Spatial In-Scene Encounter Triggers (`!` Approach & Movement Lock)
- **Outcome (What)**: Replace jarring automatic full-screen VN popups during routine actions (like eating ramen) with natural in-scene spatial triggers—displaying an NPC with a `!` indicator walking toward the player (or two characters visibly posed in confrontation in the room) and locking scene exit until the player clicks/walks up to engage.
- **Trigger Condition (When)**: During Isometric Venue Scene & Interaction UI refactor.
- **Background & Context (Why)**: Auto-popping long VN scenes when the player only wanted a quick meal disrupts agency and pacing; spatial `!` encounters preserve Sims-like immersion while still guaranteeing mandatory story beats aren't missed.

### [TODO-011] Cost-Effective Session Visual Presentation & Placeholder Strategy
- **Outcome (What)**: Finalize a sustainable visual presentation standard for treatment rooms and sessions (balancing dedicated per-treatment-family base CGs, smart developmental placeholders, and reaction states) before commissioning expensive multi-variant interactive CGs.
- **Trigger Condition (When)**: Before starting CG art production for salon treatment rooms.
- **Background & Context (Why)**: Full interactive CG sets across multiple rooms and 20+ characters carry high generation cost; validating gameplay feel with clean placeholders or focused base compositions avoids wasted art spend.

### [TODO-012] Client Residence Outcall Treatments (上門調理服務)
- **Outcome (What)**: Expand booking beyond `spa_hq` so trusted clients or special event requests can schedule outcall sessions at the client's own private residence (`character_residence` venue), factoring in real transit time to their district and private-home atmosphere/events.
- **Trigger Condition (When)**: After core in-salon appointment loop, residence access rules, and Act 1 character progression are playable.
- **Background & Context (Why)**: While early operations center on `spa_hq` 24-hour bookings (`T11`), outcall home visits leverage the city district transit clock and character residence venues to create high-intimacy late-arc variety.

### [TODO-013] Interactive Art & Stage Shader Style Refinement Panel
- **Outcome (What)**: Provide an interactive in-app visual tuning panel allowing real-time adjustment and JSON preset export of isometric stage shading, adjacent-room dimming, color warmth/ramps, and frosted-glass shader parameters alongside art integration.
- **Trigger Condition (When)**: Ongoing alongside UI unification and whenever new clean-slate isometric rooms or character sprites are integrated into the stage.
- **Background & Context (Why)**: Direct visual calibration sliders eliminate guesswork back-and-forth when refining atmosphere, lighting contrast, and UI glass legibility on desktop and mobile.

### [TODO-014] Adaptive 3-Tier Venue Grid, Placeable Surfaces & Anti-Comb Furniture Silhouette Gate
- **Outcome (What)**: Scale auto-built venue grids across S/M/L tiers (giving bathhouses and gyms spacious layouts), support parent-child surface stacking (`placeableSurfaces`) with merged mobile action menus, enforce character interaction cell/doorway clearances, and reject jagged comb/fence-like 2D furniture alpha silhouettes automatically.
- **Trigger Condition (When)**: During S3 Build Mode & Venue Mesh/Asset Pipeline expansion.
- **Background & Context (Why)**: Fixed small room grids cramp large public venues like bathhouses and gyms, floor-only placement wastes tabletop density, and repetitive thin-slat furniture silhouettes create severe matting/outline artifacts.

### [TODO-015] Pluggable 2D Object Mini-Games, Top-Right Schedule Pill & Dual-Layer Character Memory
- **Outcome (What)**: Embed lightweight 2D interactive stages inside key object actions (essential oil blending, blind-recipe cooking, sleep dream flashes, and probing/conflict exchanges) with global skip and mastery 1-click quick-complete, pair auto-scheduled events with a cancellable top-right countdown pill (`Go Now?` on trigger), and separate detailed backend interaction logs (`rawLedger`) from natural player-facing impressions (`playerDigest`).
- **Trigger Condition (When)**: During S4–S5 Interactive Stage & Narrative Director integration.
- **Background & Context (Why)**: Pure text popups grow repetitive across multi-week play, whereas skippable 2D micro-interactions yield tactical buffs and dual-layer memory avoids robotic log dumps while preserving deep behavioral tracking.

### [TODO-016] Pure Natural-Language DeepSeek + Carbon Cross-Audit VN Pipeline & Corpus Numerical Balancer
- **Outcome (What)**: Generate all narrative drafts in pure natural language via DeepSeek (thinking off, zero JSON pollution) after selecting directions via DeepSeek + Gemini Subagent cross-rated probabilities and local RNG entropy, have Carbon audit plausibility and compile final VN JSON nodes (`<= 70` chars, narrator vs `[律]` box split), and enforce whole-corpus numerical balance across all 10 hidden sliders, 2D4 check difficulties, and time/cash/fame yields.
- **Trigger Condition (When)**: During S5–S6 VN Script Production & Narrative QA gate setup.
- **Background & Context (Why)**: Forcing JSON schemas onto the creative writer model pollutes prose quality, single-model probability picking risks repetitive tropes, and isolated scene authoring without a corpus-wide numerical balancer can skew slider reachability and 30-day economic pacing.

---

## Far-Future / Expansion Candidates

### [TODO-099] Partner Therapist Recruitment & Assisted Salon Shifts (Late / DLC)
- **Outcome (What)**: Allow inviting qualified characters to work alongside the protagonist in the salon for tandem treatments or special salon dynamics.
- **Trigger Condition (When)**: Post-launch or late expansion milestone after the solo-protagonist 180+ day main arc is complete.
- **Background & Context (Why)**: Keeping the core game focused strictly on the protagonist running the salon solo sharpens time/money tension; recruitment works best as a late-game or DLC expansion layer.

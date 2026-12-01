# Project Nagi — System Architecture & Mechanics Guide

> **Design Rule**: This specification describes **how systems interact and where rules live**—it intentionally contains **zero hardcoded balance numbers or spoiler content**. All live parameters, tag pools, formulas, and thresholds are read from `registry/*.json`.

---

## 1. Registry Architecture (Single Source of Truth)

Both TypeScript runtime code and Python offline pipelines read from five orthogonal JSON registries under `registry/`:

```mermaid
flowchart LR
  A["appearance.json<br/>(Body & Skin Sources)"] --> C["characters.json<br/>(Protagonist + Type 1/2/3 NPCs)"]
  T["tags.json<br/>(pos / ori / age* / build* / persona)"] --> C
  V["venues.json<br/>(Districts / Venues / Rooms)"] --> C
  G["gameplay-config.json<br/>(Calendar & 15m Clock / Needs / Booking / Salon / Session / Check / Sliders / Items / Quests)"] --> E["Game Engine & Simulators"]
  C --> E
  V --> E
```

| Registry File | Responsibility | Why Separated |
| :--- | :--- | :--- |
| [appearance.json](file:///d:/project_novel_migrate/registry/appearance.json) | Canonical body-frame matrix and skin-tone hex palette, mapped deterministically to derived build/skin tags. | Keeps character proportions locked to upstream art dummies without manual tag drift. |
| [tags.json](file:///d:/project_novel_migrate/registry/tags.json) | Character classification & persona tags (`pos`, `ori`, derived `age*`, derived `build*`, extensible `persona` pool). | Prevents unstructured free-text role strings and allows automated roster balance checks. |
| [characters.json](file:///d:/project_novel_migrate/registry/characters.json) | Protagonist + Type 1 (`romanceable`), Type 2 (`supporting`), and Type 3 (`extra` anonymous situational crowd templates). | Unifies character identity, voice metadata, and spoiler-safe `revealLevel` status in one place. |
| [venues.json](file:///d:/project_novel_migrate/registry/venues.json) | City districts, venue attributes (`accessTier`, `sleepAllowed`, `isBuildable`), and semantic connected rooms (`zones`). | Decouples human-readable world design from heavy 3D baked collision/UV geometry files. |
| [gameplay-config.json](file:///d:/project_novel_migrate/registry/gameplay-config.json) | All tunable gameplay loops: time/AP budget, appointment calendar, facility-unlocked treatment families, client-reading sessions, social checks, hidden sliders, items, and long-horizon debt/quests. | Allows changing tag counts, check modes, AP budgets, or debt pacing without refactoring code or rewriting docs. |

---

## 2. Core Gameplay Loop & Subsystem Data Flow

```mermaid
flowchart TD
  Slot["1. Real Calendar, 15m Clock & Needs<br/>(calendarAndTime + protagonistNeeds)"] --> Map["2. Weather, Open Hours & NPC Pools<br/>(venues.json + 29-NPC 15m Presence)"]
  Map --> Book["3. Non-Interrupting Phone & 24h Booking<br/>(bookingAndRoutines + Entrance Guard)"]
  Book --> Salon["4. Facility Rooms & Month-End Debt<br/>(salonOperations: treatmentFamilies & Debt)"]
  Salon --> Session["5. Investigative Client-Reading Session<br/>(sessionMechanics: Endurance + Secret Desires)"]
  Map --> Check["6. Social Checks, Implements & Sliders<br/>(socialCheck + items + Hidden Sliders)"]
  Session --> Check
  Check --> Slot
```

### 2.1 Real Calendar, `15-Minute` Action-Driven Clock & Autonomous Map Life (`calendarAndTime`, `protagonistNeeds`, `bookingAndRoutines`)
- **Single Source of Temporal Truth (`worldMinutes`)**: All calendar dates, weekdays, seasons, daily weather, holidays, venue opening hours, transit curfews, protagonist physiology, timed moodlets, and scheduled appointments derive deterministically from `worldMinutes` quantized in 15-minute steps under action-driven progression (`progressionMode`). The HUD renders visual calendar, sky-phase, and weather icons rather than wordy time-of-day prose.
- **Real Transit, Curfew & Step-by-Step Opening**: Play begins in a single sleeping loft (`initialUnlockedVenues`) before unlocking salon rooms. Abstract AP is abolished: switching rooms inside the same building is instant, walking/taking transit across districts advances real travel minutes (with weekday rush-hour slowdown and a late-night train curfew requiring taxi fares or local rest), and every city venue enforces category-appropriate opening hours.
- **Four-Bar Sims Physiology, Smart Alarm & Moodlets (`protagonistNeeds`)**: Tracks continuous `energy`, `satiety`, `hygiene`, and `tension` alongside timestamped Sims moodlets. Meals, loft showers, sento bath soaks, self-practice, phone breaks, naps, and solo unwinding shift these states smoothly; sleep supports preset alarms and automatic pre-appointment wake leads without lethal Game Over.
- **24h Booking, Reverse-Time Entrance Encounters, Appointment Guard & Non-Interrupting Phone (`bookingAndRoutines`)**:
  - Named NPCs follow realistic weekday/weekend/weather/dining routines with randomized venue pools and minor timing jitter, while `spa_hq` supports 24-hour scheduled appointments.
  - Inbound client requests arrive quietly in a non-interrupting unread phone inbox with a response window; counter-proposals validate personal timetables, joint overlaps, and back-to-back lobby arrival/departure buffers so overlapping guests naturally meet in `spa_hq_lobby`.
  - When a scheduled booking time arrives while the protagonist is away, the Appointment Guard prompts or routes the protagonist cleanly back to the salon instead of silently discarding the session; `Type 2` supporting NPCs continue to use lightweight SFW vignettes.

### 2.2 Fixed Modular Treatment Rooms & Month-End Debt (`salonOperations`)
- **Solo Therapist & Fixed Room Upgrades**: Both generic walk-ins (`walkInVisitorsEnabled: false`) and custom grid furniture dragging (`customDecorPlacementEnabled: false`) are disabled; the protagonist runs the salon solo (`staffRecruitmentEnabled: false`), unlocking fixed `modularRoomUpgrades` (basic massage room, bath suite, partition/glory-hole booth, sensory suite).
- **Tight Cashflow & Calendar Month-End Assessments (`debtAndEquity`)**:
  - Store buyout debt runs across multi-stage tranches with recurring assessments on the true last day of each calendar month (`assessmentSchedule: "month_end_last_day"`). Missing monthly overhead or minimum installment triggers creditor story events/penalties rather than hard Game Over, maintaining tight pacing across the 180+ day arc.

### 2.3 Investigative Client-Reading Sessions (`sessionMechanics`)
- Rather than playing like an RPG skill-spamming battle with a static universal target bar, each treatment session is an **interactive reading of the individual client**:
  - **Per-Client Endurance Climax Cap (`arousalGauge`)**: Stimulation runs on a granular scale where each client has a distinct release/overflow threshold governed by their endurance; exceeding that cap triggers climax/release.
  - **Hidden Session Desires (`secretExpectationPool`)**: Clients bring unspoken preferences or session goals (e.g., wanting prolonged edging without release, needing deep muscle relief before intimacy, disliking premature finishes, or quietly hoping for a specific zone, room facility, or implement). Observing subtle verbal/physical reactions to uncover and satisfy these hidden expectations determines session satisfaction and tips.
  - **Dynamic `somaticTags` & Modular `actions`**: Sensitivity tags and family-scoped techniques/implements interact dynamically and evolve over repeated sessions (`domesticationRule`).

### 2.4 Social Checks, Implements/Items & Hidden Pervasive Sliders (`socialCheck`, `items`, `relationships`)
- **Social Checks (`socialCheck`)**: Uses configurable dice-pool resolution (`mode: "dice"`) scaled by protagonist attributes (`tech`, `talk`, `dom`), expandable in future milestones.
- **Items & Session Implements (`items`)**: Organized across `food`, `gift`, `prep` (oils/incense), `implement` (reusable or unlockable adult/specialty tools acquired from shops or events), and `key` (generic access tokens).
- **Invisible Pervasive Sliders (`relationships`)**:
  - `sliderVisibility` is locked to `"hidden"`—unlike general rapport, the bipolar relationship sliders are **never displayed as UI bars**.
  - Under `pervasiveMicroShift`, nearly every player choice (chat attitude, phone replies, public discretion, session pacing, respecting or pushing boundaries) subtly shifts these hidden sliders, building an authentic psychological/relational state that steers future story branches and dialogue tone.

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
  G["gameplay-config.json<br/>(Calendar / Needs / Agency & Fame / Career Modules / 6-Grid Physique / Studio / Salon)"] --> E["Game Engine & Simulators"]
  C --> E
  V --> E
```

| Registry File | Responsibility | Why Separated |
| :--- | :--- | :--- |
| [appearance.json](file:///d:/project_novel_migrate/registry/appearance.json) | Canonical body-frame matrix and skin-tone hex palette, mapped deterministically to derived build/skin tags and the protagonist 6-grid physique anchors. | Keeps character proportions locked to upstream art dummies without manual tag drift. |
| [tags.json](file:///d:/project_novel_migrate/registry/tags.json) | Character classification & persona tags (`pos`, `ori`, derived `age*`, derived `build*`, extensible `persona` pool). | Prevents unstructured free-text role strings and allows automated roster balance checks. |
| [characters.json](file:///d:/project_novel_migrate/registry/characters.json) | Protagonist + Type 1 (`romanceable`), Type 2 (`supporting`), and Type 3 (`extra` anonymous situational crowd templates). | Unifies character identity, voice metadata, and spoiler-safe `revealLevel` status in one place. |
| [venues.json](file:///d:/project_novel_migrate/registry/venues.json) | City districts, venue attributes (`accessTier`, `sleepAllowed`, `isBuildable`), and semantic connected rooms (`zones`). | Decouples human-readable world design from heavy 3D baked collision/UV geometry files. |
| [gameplay-config.json](file:///d:/project_novel_migrate/registry/gameplay-config.json) | All tunable gameplay loops: 15m calendar, physiology, pluggable `careerModules`, `agencyAndFame` bounties/perks, 2-axis `protagonistPhysique`, `personalStudio` multi-room suites, salon sessions, social checks, hidden sliders, items, and quests. | Allows tuning parameters or plugging in Mod career modules via JSON without refactoring engine code. |

---

## 2. Core Gameplay Loop & Subsystem Data Flow

```mermaid
flowchart TD
  Slot["1. Real Calendar, 15m Clock & Needs<br/>(calendarAndTime + protagonistNeeds)"] --> Map["2. Urban Venues, Interviews & 29-NPC Presence<br/>(venues.json + careerModules)"]
  Map --> Agency["3. Agency Contract, VIP Bounties & Fame Tiers<br/>(agencyAndFame: 1★–5★ + Perks)"]
  Agency --> Gig["4. Multi-Career Shifts & Client Reading<br/>(gigEngine + sessionMechanics)"]
  Gig --> Body["5. Two-Axis 6-Grid Physique & Multi-Room Studio<br/>(protagonistPhysique + personalStudio)"]
  Body --> Check["6. Crystal Dice Checks & Hidden Sliders<br/>(socialCheck + relationships)"]
  Check --> Slot
```

### 2.1 Real Calendar, `15-Minute` Action-Driven Clock & Autonomous Map Life (`calendarAndTime`, `protagonistNeeds`, `bookingAndRoutines`)
- **Single Source of Temporal Truth (`worldMinutes`)**: All calendar dates, weekdays, seasons, daily weather, holidays, venue opening hours, transit curfews, protagonist physiology, timed moodlets, and scheduled appointments derive deterministically from `worldMinutes` quantized in 15-minute steps under action-driven progression (`progressionMode`).
- **Real Transit, Curfew & Step-by-Step Opening**: Play begins in a private sleeping loft (`initialUnlockedVenues`) before interviewing across city venues or opening private studio rooms. Switching rooms inside the same building is instant, walking/taking transit across districts advances real travel minutes (with weekday rush-hour slowdown and a late-night train curfew requiring taxi fares or local rest), and every city venue enforces category-appropriate opening hours.
- **Four-Bar Sims Physiology, Smart Alarm & Moodlets (`protagonistNeeds`)**: Tracks continuous `energy`, `satiety`, `hygiene`, and `tension` alongside timestamped moodlets without lethal Game Over.

### 2.2 Agency Guild Contract, Pluggable Career Modules & Multi-Room Personal Studio (`agencyAndFame`, `careerModules`, `personalStudio`)
- **Agency Onboarding & Contract Debt (`agencyAndFame`, `debtAndEquity`)**: The protagonist enters the city under an agency advance contract settled on calendar month-end assessment dates. The agency hub provides weekly rotating VIP bounties (matching career specialties and preferred protagonist physiques), promo portrait photoshoots, and a `1★–5★` Fame Tier ladder unlocking passive career perks and gated club networks.
- **Mod-Extensible Career Modules (`careerModules` + `gigEngine.ts`)**: Rather than hardcoding gameplay to a single storefront, `careerModules` defines pluggable urban careers (such as bathhouse bodywork therapist, gym personal fitness coach, and midnight club Go-Go performer, with open JSON schema hooks for future career Mods). Visiting hiring venues in person unlocks contracts and concurrent part-time shifts.
- **Single-Venue Multi-Room Personal Studio (`personalStudio` & `salonOperations`)**: External venue shifts apply a venue/agency revenue split, whereas advancing in Fame allows expanding the protagonist's home-connected studio into specialized private rooms (private bodywork room, closed-door personal training room, late-night VIP lounge, plus classic modular salon rooms) that retain full payout and deepen client trust.

### 2.3 Two-Axis 6-Grid Protagonist Physique (`protagonistPhysique`)
- **Muscle × Body-Fat Matrix**: Protagonist training (`TRAIN_PHYSIQUE`), career shifts, and meals shift continuous `muscleMass` and `bodyFat` axes, quantizing cleanly onto six canonical body-type anchors in `appearance.json` (`low/mid/high` muscle × `lean/thick` fat, centered on the standard athletic master anchor for downstream pose-CG compositing). Matching a client's or VIP bounty's preferred physique grants check bonuses and tip multipliers.

### 2.4 Investigative Sessions, Crystal Dice Checks & Hidden Sliders (`sessionMechanics`, `socialCheck`, `relationships`)
- **Interactive Client & Crowd Reading**: Both scheduled salon appointments and modular career gigs track defense relaxation, sweet-spot arousal/hype pacing, and per-character endurance thresholds.
- **Crystal Dice Checks & Invisible Sliders**: Attribute checks (`tech`, `talk`, `dom`) resolve via D4 + modifier crystal dice pools with optional prep/consumable boost items, while dialogue and session choices subtly shift hidden bipolar relationship sliders (`pervasiveMicroShift`).

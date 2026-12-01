# Project Nagi — Venue-by-Venue Architecture, Immovable Fixtures & XL Multi-Pool Guide

> **Scope**: Authoritative design, proportion, procedural geometry, and Build Mode runtime contracts for **venue-by-venue construction** (`registry/venues.json` zones -> bespoke clean-slate furniture kits -> `homeLoftPresets.ts` + live game verification).
> **Companion Specs**: [`UI_STANDARD.md`](./UI_STANDARD.md) (Bright-Glass palette & chrome rules), [`GEMINI_WEB_WORKFLOW.md`](./GEMINI_WEB_WORKFLOW.md) (`nagi_lane_packet_v1` packet workflow), [`VENUES_OVERVIEW.md`](./VENUES_OVERVIEW.md) (district & venue taxonomy).

---

## 1. Venue-by-Venue Cohesive Workflow

Generic shared props must never be scattered randomly across distinct venues. Every venue pack is built and verified as a single cohesive unit:

1. **Architectural Floorplan & Zone Mapping**:
   - Read exact zones from [`registry/venues.json`](../registry/venues.json) and grid bounds from [`src/ui/build/buildModeCoreTypes.ts`](../src/ui/build/buildModeCoreTypes.ts) (`BUILD_GRID_TIERS`: `S` `16×16m`, `M` `24×20m`, `L` `32×24m`).
   - Use purposeful **non-box layouts** (L-shapes, stepped terraces, divided service wings, wet/dry airlocks) rather than uniform single-box rectangles.
2. **Bright-Glass Swatch & Lighting Story**:
   - Select harmonized wall (`WALL_SWATCHES`) and floor (`FLOOR_SWATCHES`) finishes per zone in [`src/ui/build/buildModeCoreTypes.ts`](../src/ui/build/buildModeCoreTypes.ts).
   - Strictly obey [`UI_STANDARD.md`](./UI_STANDARD.md): luminous daylight mineral, travertine, hinoki, sage, and warm-chalk surfaces — **zero dark obsidian (`#080b12`), zero neon-purple nightclub fills, zero SaaS blue**.
3. **Bespoke Procedural Furniture Kit (`7–8` Items per Venue)**:
   - Author clean-slate procedural meshes in `pipelines/furniture_v2/` (`mesh_primitives.py`, `procedural_builders.py`, `catalog_v2.py`) and register contracts across `registry/furniture-v2.json` and [`src/ui/build/furnitureV2Contract.ts`](../src/ui/build/furnitureV2Contract.ts).
   - Pair signature hero/structural fixtures with movable equipment/seating and `1×1m` stackable surface props (`placeableSurfaces`).
4. **Preset Wiring & Automated Smoke QA**:
   - Wire the completed architectural layout + placed props into [`src/ui/build/homeLoftPresets.ts`](../src/ui/build/homeLoftPresets.ts), preserve hotspot parity in [`src/ui/build/buildGameBridge.ts`](../src/ui/build/buildGameBridge.ts), and pass all gates (`validate_furniture_v2.py --self-test`, `pipelines/qa/smoke_build_venue.mjs --self-test`, `npm run tool -- registry validate`, `npx tsc --noEmit`, `pipelines/qa/ui_audit.mjs`).

---

## 2. Structural Immovability Contract (`immovable: true`)

Previously, `lockedEssential: true` only prevented deletion while still allowing players to drag or rotate fixtures anywhere. For built-in architectural infrastructure—such as sunken swimming pools, stone bath basins, structural wet-bars, or tiered sauna decks—Build Mode must distinguish **Movable Essential Props** from **Immovable Structural Fixtures**:

| Property | Movable Essential (`lockedEssential: true`, `immovable: false`) | Immovable Structural (`immovable: true`) |
| :--- | :--- | :--- |
| **Examples** | Treatment bed, salon grand piano, squat rack, heavy bag stand | Sunken XL lap pool, hydro-spa basin, mizuburo cold plunge, built-in sauna deck, sunken wet-bar |
| **Deletion Blocked (`!godModeBuild`)** | Yes | Yes (`immovable: true` always implies `lockedEssential: true`) |
| **Move / Drag / Gizmo (`!godModeBuild`)** | Allowed | **Blocked** (hide Move gizmo & drag-reposition handles) |
| **Rotate `+90°` (`!godModeBuild`)** | Allowed | **Blocked** (disable rotate action on selected fixture) |
| **Clone (`!godModeBuild`)** | Allowed | **Blocked** (structural fixtures cannot be duplicated) |
| **Sub-Floor / Room Demolition** | Allowed if cleared | **Blocked** (`demolishWholeRoom` / floor cell removal must reject cells occupied by any `immovable` prop) |

### Runtime Propagation Targets
When implementing `immovable?: boolean`:
1. `registry/furniture-v2.json`, [`src/ui/build/buildModeCoreTypes.ts`](../src/ui/build/buildModeCoreTypes.ts) (`BuildSpriteCatalogEntry`, `PlacedBuildProp`), and [`src/ui/build/furnitureV2Contract.ts`](../src/ui/build/furnitureV2Contract.ts) (`FurnitureV2CatalogItem`).
2. [`src/ui/build/buildGameBridge.ts`](../src/ui/build/buildGameBridge.ts): `propagateEssentialLocks(...)` stamps `immovable: true` alongside `lockedEssential: true` from catalog definitions.
3. [`src/ui/build/buildModeTypes.ts`](../src/ui/build/buildModeTypes.ts): floor/room demolition guards reject modifying cells covered by `immovable` props when `!godModeBuild`.
4. [`src/ui/build/InGameHomeBuildOverlay.tsx`](../src/ui/build/InGameHomeBuildOverlay.tsx): hide or disable Move, Rotate, Clone, and Delete controls for `selectedProp.immovable && !godModeBuild`, leaving `canPlaceOrStackProp` intact for tabletop/rim stackable items on allowed surfaces.

---

## 3. XL Architectural Scale Tier (`tierClass: 'xl_architectural'`) & WebGL2 Invariants

Large pool clubs and super-bathhouses cannot be represented convincingly with `4×4m` buckets. Extend the procedural baker (`pipelines/furniture_v2/baker.py`) and TS contract with a third scale tier:

| `tierClass` | Footprint Range (`sizeX × sizeZ`) | Height Cap (`heightY`) | Triangle Budget | Shadow Proxy Max | Baker `ortho_units` | Sprite Resolution |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `'small'` | `1×1m` – `2×2m` | `<= 2.2m` | `180 – 600` tris | `<= 340` tris | `4.8m` | `480 × 480 px` |
| `'large'` | `2×2m` – `6×2m` / `4×4m` | `<= 2.8m` | `600 – 2,200` tris | `<= 340` tris | `6.4m` | `640 × 640 px` |
| `'xl_architectural'` | `6×4m`, `8×4m`, `8×6m`, `10×6m`, `8×8m`, up to `12×6m` | `<= 1.15m` | `1,200 – 3,400` tris | `<= 380` tris | `14.4m` | `768 × 768 px` (`2× SSAA`) |

### Zero-Shader-Break Depth Invariant (`[-6.0, +6.0]m`)
Under the shared isometric camera (`CAM_POS = [46, 44, 46]`, `CAM_LOOK = [0, 1.2, 0]`):
- Existing `aux` depth encoding (`pipelines/furniture_v2/baker.py`) and fragment reconstruction (`PROP_FRAG_SRC` in [`src/ui/build/WebglSimsBuildCanvas.tsx`](../src/ui/build/WebglSimsBuildCanvas.tsx)) quantize `sFwd` across `[-6.0, +6.0]m` into 16-bit `RG`.
- Any low-profile basin up to **`12×6m × 0.95m`** (`max |sFwd| ≈ 5.84m < 6.0m`) fits cleanly inside `[-6.0, +6.0]m` at `ortho_units = 14.4m`, **requiring zero changes to `WebglSimsBuildCanvas.tsx` shaders**.
- Still-larger water complexes must be composed of **multiple adjacent architectural basins** rather than exceeding `12×6m` in a single quad.

### Mandatory Baker & Anti-Comb Invariants
- All 3 `.webp` outputs (`color`, `nh`, `aux`) must save with `lossless=True, exact=True` so `nh` RGB normals are never wiped to `(0, 0, 0)` on `alpha == 0`.
- `nh.a` must remain `128` on opaque matte/water pixels, `250` on emissive light bands/waterline glow, and `0` on transparent background.
- Every `xl_architectural` yaw (`0°/90°/180°/270°`) must pass `anti_comb_gate.evaluate_silhouette` (`max_scanline_transitions <= 8`, `P_contour / P_convex_hull <= 1.65`, `3px binary_opening retention >= 0.985`). Use solid beveled coping curbs, thick corner steps, and terraced ledges — never thin floating rails or slatted grates.

---

## 4. Super-Bathhouse & Pool Club Proportion Rules (Tier `L` `32×24m`)

Any Tier `L` aquatic or bathing venue (`roppongi_pool_club`, `canal_sento`, `rural_bamboo_onsen`, `ueno_cruising_bath`) must satisfy these spatial ratios:

1. **Multi-Pool Complex Requirement (Zero Single Small Tubs)**:
   - Pair **1 Primary XL Pool (`10×6m` or `12×6m`, `immovable: true`)** with **1–2 Secondary Contrast Pools** (e.g., `6×4m` warm hydro-jet pool, `8×4m` outdoor rotenburo, and/or `4×4m` cold plunge), all marked `immovable: true`.
2. **Visual Dominance Water Ratio**:
   - Combined basin footprints must cover **`80–120 m²` (`~25%–38%` of the active wet-zone floor area)** so water architecture visibly anchors the hall at full zoom.
3. **Wet-Deck Circulation & Multi-Actor Anchors**:
   - Maintain **`>= 2.0m`** unobstructed non-slip stone deck around pool coping edges and **`>= 1.5m`** doorway clearance (`DOORWAY_CLEARANCE_M`) from all walls/doors.
   - Each `xl_architectural` pool defines **`4–6` perimeter `anchorOffsetsXZ`** (`poseKind: 'sit_soak'`) along inner entry steps and seated ledges so multiple Chibi actors can inhabit the water simultaneously without overlapping.

---

## 5. Clean-File & Submitter Guardrails (For Gemini Web Packets)

Per [`GEMINI_WEB_WORKFLOW.md`](./GEMINI_WEB_WORKFLOW.md):
- Deliver `nagi_lane_packet_v1` JSON directly to `Nagi_Hub/03_from_gemini_web/`.
- Allowed write targets for venue packets: `registry/furniture-v2.json`, `pipelines/furniture_v2/*`, `pipelines/qa/*`, `src/ui/build/buildModeCoreTypes.ts`, `src/ui/build/furnitureV2Contract.ts`, `src/ui/build/buildModeTypes.ts`, `src/ui/build/buildGameBridge.ts`, `src/ui/build/InGameHomeBuildOverlay.tsx`, `src/ui/build/homeLoftPresets.ts`, `src/ui/build/SimsBuildDebugView.tsx`, `docs/*`.
- **Do NOT touch** live renderers or unrelated dirty workspace files (`src/ui/build/WebglSimsBuildCanvas.tsx`, `src/ui/scene/*`, `src/App.tsx`, `tools/*`, `package.json`, `registry/gameplay-config.json`, `registry/vn-scripts.json`).

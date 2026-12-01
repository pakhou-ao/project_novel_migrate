import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { loadWorkspaceConfig } from "../lib/config.mjs";
import { writeReceipt } from "../lib/receipt.mjs";

const INITIAL_TEST_VENUES = ["ginza_boss_loft", "spa_hq", "canal_sento"];
const PUBLIC_SHOP_CYCLES_VENUES = [
  "aroma_boutique",
  "roastery_cafe",
  "shibuya_gym",
  "ginza_lounge",
  "ginza_fetish_boutique",
  "rural_shrine_stairs",
];
const FALLBACK_SUPPORTING_CANDIDATES = ["kenji", "sho", "tetsu", "noa"];
const SAFE_GENERIC_ITEM_FILES = [
  "cons_bento_box.png",
  "cons_herbal_tea.png",
  "cons_menthol_towel.png",
  "cons_omamori_charm.png",
  "gift_cedar_perfume.png",
  "gift_silk_pocket_square.png",
  "gift_single_malt.png",
  "gift_vintage_vinyl.png",
  "gift_whey_pack.png",
  "key_spa_deed.png",
  "prep_bergamot_oil.png",
  "prep_edge_ring.png",
  "prep_kampo_incense.png",
  "prep_velvet_cuff.png",
  "prep_warming_balm.png",
];

function parseFlags(argv) {
  const flags = {};
  const positional = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const eq = a.indexOf("=");
      if (eq !== -1) {
        flags[a.slice(2, eq)] = a.slice(eq + 1);
      } else if (i + 1 < argv.length && !argv[i + 1].startsWith("--")) {
        flags[a.slice(2)] = argv[++i];
      } else {
        flags[a.slice(2)] = true;
      }
    } else {
      positional.push(a);
    }
  }
  return { flags, positional };
}

function copySafe(src, dst, items, meta) {
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.copyFileSync(src, dst);
  const bytes = fs.statSync(dst).size;
  items.push({ ...meta, bytes });
  return bytes;
}

function cmdSync(cfg, legacyPublicDir) {
  if (!fs.existsSync(legacyPublicDir)) {
    throw new Error(`Read-only legacy public dir not found: ${legacyPublicDir}`);
  }

  const charsReg = JSON.parse(
    fs.readFileSync(path.join(cfg.resolvedPaths.registry, "characters.json"), "utf8")
  );
  const venuesReg = JSON.parse(
    fs.readFileSync(path.join(cfg.resolvedPaths.registry, "venues.json"), "utf8")
  );

  // Guard: collect ALL Type 1 romanceable IDs to assert zero Type 1 files are ever copied
  const forbiddenType1Ids = new Set(
    charsReg.npcs.filter((n) => n.npcType === "romanceable").map((n) => n.id.toLowerCase())
  );

  const outRoot = path.join(cfg.rootDir, "public", "_temp_placeholders");
  if (fs.existsSync(outRoot)) {
    fs.rmSync(outRoot, { recursive: true, force: true });
  }
  fs.mkdirSync(outRoot, { recursive: true });

  const items = [];
  let totalBytes = 0;

  // 1. City Map L0 + Z01..Z10 L2 + traffic cars (12 files)
  const mapFiles = [
    "city_l0_su.webp",
    "city_su_cars.webp",
    ...Array.from({ length: 10 }, (_, i) => `city_l2_z${String(i + 1).padStart(2, "0")}.webp`),
  ];
  for (const name of mapFiles) {
    const src = path.join(legacyPublicDir, "game", name);
    if (fs.existsSync(src)) {
      const dst = path.join(outRoot, "map", name);
      totalBytes += copySafe(src, dst, items, {
        id: name.replace(/\.webp$/, ""),
        category: "map",
        placeholderUrl: `/_temp_placeholders/map/${name}`,
        replaceTargetHint: `public/game/${name}`,
      });
    }
  }

  // 2. Rooms & occluders ONLY for the 3 unlocked debug venues
  const legacyGameDir = path.join(legacyPublicDir, "game");
  for (const venueId of INITIAL_TEST_VENUES) {
    const venue = venuesReg.venues.find((v) => v.id === venueId);
    if (!venue) continue;
    for (const z of venue.zones || []) {
      const primaryBg = path.join(legacyGameDir, `interior_${z.id}_2k.webp`);
      const fallbackBg = path.join(legacyGameDir, `interior_${venue.id}_2k.webp`);
      const srcBg = fs.existsSync(primaryBg) ? primaryBg : fallbackBg;
      if (fs.existsSync(srcBg)) {
        const dst = path.join(outRoot, "rooms", `${z.id}_2k.webp`);
        totalBytes += copySafe(srcBg, dst, items, {
          id: `room_${z.id}`,
          category: "room",
          venueId: venue.id,
          zoneId: z.id,
          placeholderUrl: `/_temp_placeholders/rooms/${z.id}_2k.webp`,
          replaceTargetHint: `public/scenes/rooms/${z.id}_2k.webp`,
        });
      }

      const srcOcc = path.join(legacyGameDir, `interior_${z.id}_occ.webp`);
      if (fs.existsSync(srcOcc)) {
        const dstOcc = path.join(outRoot, "rooms", `${z.id}_occ.webp`);
        totalBytes += copySafe(srcOcc, dstOcc, items, {
          id: `room_occ_${z.id}`,
          category: "room_occluder",
          venueId: venue.id,
          zoneId: z.id,
          placeholderUrl: `/_temp_placeholders/rooms/${z.id}_occ.webp`,
          replaceTargetHint: `public/scenes/rooms/${z.id}_occ.webp`,
        });
      }
    }
  }

  // 3. Minimal 3 debug NPC stand-ins + boss (strictly Type 2 filler_* ONLY, ZERO Type 1!)
  const tachiDir = path.join(legacyGameDir, "tachi");
  const inspDir = path.join(legacyPublicDir, "inspector");

  const slot3Candidate = FALLBACK_SUPPORTING_CANDIDATES.find(
    (cid) =>
      !forbiddenType1Ids.has(cid) &&
      fs.existsSync(path.join(tachiDir, `filler_${cid}_casual_neutral.webp`))
  );

  const charBindings = [
    {
      slotId: "boss",
      srcTachi: path.join(tachiDir, "boss_casual_neutral.webp"),
      srcIso: path.join(inspDir, "iso_standee_boss_v2.png"),
      roleNote: "Protagonist temporary baseline stand-in",
    },
    {
      slotId: "ph_slot_1",
      srcTachi: path.join(tachiDir, "filler_haru_casual_neutral.webp"),
      srcIso: path.join(inspDir, "iso_standee_haru_v2.png"),
      roleNote: "Debug Slot 1 (Type 2 filler stand-in; zero Type 1 spoilers)",
    },
    {
      slotId: "ph_slot_2",
      srcTachi: path.join(tachiDir, "filler_renji_casual_neutral.webp"),
      srcIso: path.join(inspDir, "iso_standee_renji_v2.png"),
      roleNote: "Debug Slot 2 (Type 2 filler stand-in; zero Type 1 spoilers)",
    },
  ];

  if (slot3Candidate) {
    charBindings.push({
      slotId: "ph_slot_3",
      srcTachi: path.join(tachiDir, `filler_${slot3Candidate}_casual_neutral.webp`),
      srcIso: path.join(inspDir, `iso_standee_${slot3Candidate}_v2.png`),
      roleNote: "Debug Slot 3 (Type 2 filler stand-in; zero Type 1 spoilers)",
    });
  }

  for (const cb of charBindings) {
    for (const t1Id of forbiddenType1Ids) {
      if (
        cb.srcTachi.toLowerCase().includes(t1Id) ||
        cb.srcIso.toLowerCase().includes(t1Id)
      ) {
        throw new Error(`SECURITY/SPOILER VIOLATION: Type 1 asset matched '${t1Id}'`);
      }
    }
    if (fs.existsSync(cb.srcTachi)) {
      const dstTachi = path.join(outRoot, "chars", `${cb.slotId}_tachi.webp`);
      totalBytes += copySafe(cb.srcTachi, dstTachi, items, {
        id: `${cb.slotId}_tachi`,
        category: "char_tachi",
        placeholderUrl: `/_temp_placeholders/chars/${cb.slotId}_tachi.webp`,
        replaceTargetHint: `public/characters/${cb.slotId}/everyday.webp`,
        note: cb.roleNote,
      });
    }
    if (fs.existsSync(cb.srcIso)) {
      const dstIso = path.join(outRoot, "chars", `${cb.slotId}_iso.png`);
      totalBytes += copySafe(cb.srcIso, dstIso, items, {
        id: `${cb.slotId}_iso`,
        category: "char_iso",
        placeholderUrl: `/_temp_placeholders/chars/${cb.slotId}_iso.png`,
        replaceTargetHint: `public/characters/${cb.slotId}/chibi.png`,
        note: cb.roleNote,
      });
    }
  }

  // 4. Generic non-spoiler item PNGs (explicit allowlist; strictly excludes key_home_*)
  const itemsDir = path.join(legacyGameDir, "items");
  for (const fileName of SAFE_GENERIC_ITEM_FILES) {
    assert(!fileName.startsWith("key_home_"), `Forbidden residence key matched: ${fileName}`);
    for (const t1Id of forbiddenType1Ids) {
      if (fileName.toLowerCase().includes(t1Id)) {
        throw new Error(`SECURITY/SPOILER VIOLATION: Type 1 asset matched '${t1Id}' in ${fileName}`);
      }
    }
    const srcItem = path.join(itemsDir, fileName);
    if (!fs.existsSync(srcItem)) {
      throw new Error(`Expected generic item PNG missing: ${srcItem}`);
    }
    const dstItem = path.join(outRoot, "items", fileName);
    totalBytes += copySafe(srcItem, dstItem, items, {
      id: `item_${fileName.replace(/\.png$/, "")}`,
      category: "item_icon",
      placeholderUrl: `/_temp_placeholders/items/${fileName}`,
      replaceTargetHint: `public/items/${fileName}`,
    });
  }

  // 5. Eye-level Cycles VN BGs ONLY for starter venues & non-spoiler public shops (`accessTier !== 'private'`)
  const cycles54Dir = path.resolve(legacyPublicDir, "..", "concept-lab", "outputs", "vn_bg_54_cycles");
  const camPosingDir = path.resolve(legacyPublicDir, "..", "concept-lab", "outputs", "cam_posing_cycles");
  const cyclesCandidates = [];

  for (const venueId of [...INITIAL_TEST_VENUES, ...PUBLIC_SHOP_CYCLES_VENUES]) {
    const venueMeta = venuesReg.venues.find((v) => v.id === venueId);
    if (venueMeta && venueMeta.accessTier === "private" && !INITIAL_TEST_VENUES.includes(venueId)) {
      throw new Error(`SECURITY/SPOILER VIOLATION: private residence venue not allowed: ${venueId}`);
    }
    cyclesCandidates.push({
      id: `vn_bg_${venueId}_cycles`,
      venueId,
      src: path.join(cycles54Dir, venueId, `cycles_${venueId}.png`),
      fileName: `cycles_${venueId}.png`,
    });
    if (INITIAL_TEST_VENUES.includes(venueId)) {
      cyclesCandidates.push({
        id: `vn_bg_${venueId}_l298`,
        venueId,
        src: path.join(cycles54Dir, venueId, `vn_bg_${venueId}_l298.png`),
        fileName: `vn_bg_${venueId}_l298.png`,
      });
    }
  }
  cyclesCandidates.push(
    {
      id: "vn_bg_spa_hq_window_alt",
      venueId: "spa_hq",
      src: path.join(camPosingDir, "spa_hq", "cycles_spa_hq__window_alt_vn.png"),
      fileName: "cycles_spa_hq__window_alt_vn.png",
    },
    {
      id: "vn_bg_canal_sento_water_low",
      venueId: "canal_sento",
      src: path.join(camPosingDir, "canal_sento", "cycles_canal_sento__water_low_front.png"),
      fileName: "cycles_canal_sento__water_low_front.png",
    }
  );

  for (const c of cyclesCandidates) {
    for (const t1Id of forbiddenType1Ids) {
      if (c.fileName.toLowerCase().includes(t1Id) || c.venueId.toLowerCase().includes(t1Id)) {
        throw new Error(`SECURITY/SPOILER VIOLATION: Type 1 asset matched '${t1Id}' in ${c.fileName}`);
      }
    }
    if (fs.existsSync(c.src)) {
      const dstVn = path.join(outRoot, "vn_bg", c.fileName);
      totalBytes += copySafe(c.src, dstVn, items, {
        id: c.id,
        category: "vn_cycles_bg",
        venueId: c.venueId,
        placeholderUrl: `/_temp_placeholders/vn_bg/${c.fileName}`,
        replaceTargetHint: `public/scenes/vn_bg/${c.fileName}`,
      });
    }
  }

  const manifestDoc = {
    schemaVersion: 1,
    quarantineDir: "public/_temp_placeholders",
    generatedAt: new Date().toISOString(),
    unlockedDebugVenues: INITIAL_TEST_VENUES,
    totalFiles: items.length,
    totalMB: Number((totalBytes / (1024 * 1024)).toFixed(2)),
    items,
  };

  const manifestPath = path.join(cfg.rootDir, "public", "generated", "temp-placeholders.manifest.json");
  fs.mkdirSync(path.dirname(manifestPath), { recursive: true });
  fs.writeFileSync(manifestPath, JSON.stringify(manifestDoc, null, 2) + "\n", "utf8");

  const receiptDir = path.join(cfg.resolvedPaths.logs, "temp_placeholders");
  writeReceipt({
    outDir: receiptDir,
    jobId: "temp-placeholders-sync",
    toolId: "temp-placeholders",
    entryPath: path.resolve(cfg.rootDir, "tools/media/stage_temp_placeholders.mjs"),
    inputs: [
      path.join(cfg.resolvedPaths.registry, "characters.json"),
      path.join(cfg.resolvedPaths.registry, "venues.json"),
    ],
    outputs: [manifestPath],
    metrics: { totalFiles: items.length, totalMB: manifestDoc.totalMB },
  });

  console.log(
    JSON.stringify({
      status: "ok",
      totalFiles: items.length,
      totalMB: manifestDoc.totalMB,
      manifestPath,
    })
  );
}

function cmdStatus(cfg) {
  const manifestPath = path.join(cfg.rootDir, "public", "generated", "temp-placeholders.manifest.json");
  if (!fs.existsSync(manifestPath)) {
    console.log("[temp-placeholders] Not synced yet.");
    return;
  }
  const doc = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  console.log(
    `[temp-placeholders] ${doc.totalFiles} isolated files (${doc.totalMB} MB) in ${doc.quarantineDir}`
  );
}

function cmdPurge(cfg) {
  const outRoot = path.join(cfg.rootDir, "public", "_temp_placeholders");
  const manifestPath = path.join(cfg.rootDir, "public", "generated", "temp-placeholders.manifest.json");
  if (fs.existsSync(outRoot)) fs.rmSync(outRoot, { recursive: true, force: true });
  if (fs.existsSync(manifestPath)) fs.rmSync(manifestPath, { force: true });
  console.log("[temp-placeholders] Purged public/_temp_placeholders/ cleanly.");
}

function runSelfTest() {
  assert.equal(INITIAL_TEST_VENUES.length, 3);
  assert(INITIAL_TEST_VENUES.includes("ginza_boss_loft"));
  assert(INITIAL_TEST_VENUES.includes("spa_hq"));
  assert(INITIAL_TEST_VENUES.includes("canal_sento"));
  console.log("[temp-placeholders --self-test] PASS");
}

function main() {
  const { flags, positional } = parseFlags(process.argv.slice(2));
  if (flags["self-test"]) {
    runSelfTest();
    return;
  }
  const cfg = loadWorkspaceConfig();
  const cmd = positional[0] ?? "status";
  const legacyPublic = String(flags["legacy-public"] ?? "D:/project_novel/public");

  if (cmd === "sync") {
    cmdSync(cfg, legacyPublic);
    return;
  }
  if (cmd === "status") {
    cmdStatus(cfg);
    return;
  }
  if (cmd === "purge") {
    cmdPurge(cfg);
    return;
  }
  console.error(`Unknown subcommand '${cmd}'. Use <sync|status|purge>.`);
  process.exitCode = 1;
}

main();

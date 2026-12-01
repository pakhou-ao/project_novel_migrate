import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { WORKSPACE_ROOT, loadWorkspaceConfig } from "../lib/config.mjs";
import { writeReceipt } from "../lib/receipt.mjs";

const __filename = fileURLToPath(import.meta.url);
const VALID_NPC_TYPES = new Set(["romanceable", "supporting", "extra"]);
const SPOILER_KEYS = [
  "pos",
  "ori",
  "persona",
  "primaryVenue",
  "domainRole",
  "visualDesc",
  "everydayDesc",
  "bodyId",
  "skinId",
  "socialRegister",
  "bodyTruth",
  "chronicTensionZones",
  "highReactivityZones",
  "staminaPacing",
  "physicalCauseNote",
];

function findForbiddenKeys(obj, regex, prefix = "") {
  const hits = [];
  if (!obj || typeof obj !== "object") return hits;
  for (const [k, v] of Object.entries(obj)) {
    const cur = prefix ? `${prefix}.${k}` : k;
    if (regex.test(k)) hits.push(cur);
    if (v && typeof v === "object") hits.push(...findForbiddenKeys(v, regex, cur));
  }
  return hits;
}

export function deriveAgeTag(age, brackets) {
  for (const b of brackets) {
    if (age >= b.min && age <= b.max) return b.id;
  }
  return null;
}

export function scanPipelineStatusForCharacter(charId, rootDir = WORKSPACE_ROOT) {
  const stages = {};
  const srcCharDir = path.join(rootDir, "assets-src", "characters", charId);
  if (fs.existsSync(srcCharDir)) {
    for (const entry of fs.readdirSync(srcCharDir, { withFileTypes: true })) {
      if (entry.isFile() && /\.(png|webp|jpg|jpeg)$/i.test(entry.name)) {
        const stem = entry.name.replace(/\.[^.]+$/, "");
        stages[stem] = true;
      }
    }
  }

  const publicCharDir = path.join(rootDir, "public", "characters", charId);
  let everydayRelUrl = null;
  for (const ext of ["webp", "png", "jpg"]) {
    const candidate = path.join(publicCharDir, `everyday.${ext}`);
    if (fs.existsSync(candidate)) {
      everydayRelUrl = `/characters/${charId}/everyday.${ext}`;
      stages.everyday_display = true;
      break;
    }
  }

  const everydayDisplayReady = Boolean(everydayRelUrl);
  const stageCount = Object.keys(stages).length;
  const stage = everydayDisplayReady
    ? "display_ready"
    : stageCount > 0
      ? "in_progress"
      : "pending";

  return {
    status: { stage, stages, everydayDisplayReady },
    everydayRelUrl,
  };
}

export function scanPipelineStatusForVenue(venue, rootDir = WORKSPACE_ROOT) {
  const bgCandidates = [
    path.join(rootDir, "public", "game", `vn_bg_${venue.id}.webp`),
    path.join(rootDir, "public", "scenes", `vn_bg_${venue.id}.webp`),
  ];
  const vnBgReady = bgCandidates.some((p) => fs.existsSync(p));
  let isoRoomCount = 0;
  for (const z of venue.zones || []) {
    const roomCandidates = [
      path.join(rootDir, "public", "game", `interior_${z.id}_2k.webp`),
      path.join(rootDir, "public", "scenes", `interior_${z.id}_2k.webp`),
    ];
    if (roomCandidates.some((p) => fs.existsSync(p))) isoRoomCount++;
  }
  return { vnBgReady, isoRoomCount };
}

export function validateAllRegistries(rootDir = WORKSPACE_ROOT) {
  const cfg = loadWorkspaceConfig(rootDir);
  const regDir = cfg.resolvedPaths.registry;
  const appearance = JSON.parse(fs.readFileSync(path.join(regDir, "appearance.json"), "utf8"));
  const tags = JSON.parse(fs.readFileSync(path.join(regDir, "tags.json"), "utf8"));
  const characters = JSON.parse(fs.readFileSync(path.join(regDir, "characters.json"), "utf8"));
  const venuesReg = JSON.parse(fs.readFileSync(path.join(regDir, "venues.json"), "utf8"));
  const gameplay = JSON.parse(fs.readFileSync(path.join(regDir, "gameplay-config.json"), "utf8"));

  const errors = [];

  // 1. Validate appearance catalog counts
  const bodyItems = appearance.bodyTypes?.items || {};
  const skinItems = appearance.skinTones?.items || {};
  if (Object.keys(bodyItems).length !== appearance.bodyTypes?.sourceCount) {
    errors.push(
      `appearance.json bodyTypes count mismatch: declared ${appearance.bodyTypes?.sourceCount}, actual ${Object.keys(bodyItems).length}`
    );
  }
  if (Object.keys(skinItems).length !== appearance.skinTones?.sourceCount) {
    errors.push(
      `appearance.json skinTones count mismatch: declared ${appearance.skinTones?.sourceCount}, actual ${Object.keys(skinItems).length}`
    );
  }

  // 2. Ensure zero legacy* or character-hardcoded config keys remain
  const legacyHits = findForbiddenKeys(characters, /legacy/i);
  if (legacyHits.length > 0) {
    errors.push(`Forbidden legacy fields in characters.json: ${legacyHits.join(", ")}`);
  }
  const hardcodedNpcConfigHits = findForbiddenKeys(gameplay, /takumi|kurokawa|baize|mika|rex|leo|luoyi|ajun/i);
  if (hardcodedNpcConfigHits.length > 0) {
    errors.push(`Character-hardcoded parameter names in gameplay-config.json: ${hardcodedNpcConfigHits.join(", ")}`);
  }

  // 3. Validate districts & venues
  const districtSet = new Set();
  for (const d of venuesReg.districts || []) {
    if (districtSet.has(d.id)) errors.push(`Duplicate districtId '${d.id}'`);
    districtSet.add(d.id);
  }
  const venueMap = new Map();
  const zoneSet = new Set();
  for (const v of venuesReg.venues || []) {
    if (venueMap.has(v.id)) errors.push(`Duplicate venueId '${v.id}'`);
    venueMap.set(v.id, v);
    if (!districtSet.has(v.districtId)) {
      errors.push(`Venue '${v.id}' references unknown districtId '${v.districtId}'`);
    }
    const defaults = (v.zones || []).filter((z) => z.isDefault);
    if (defaults.length !== 1) {
      errors.push(`Venue '${v.id}' must have exactly 1 default zone (got ${defaults.length})`);
    }
    for (const z of v.zones || []) {
      if (zoneSet.has(z.id)) errors.push(`Duplicate zoneId '${z.id}' on venue '${v.id}'`);
      zoneSet.add(z.id);
    }
  }

  // 4. Validate characters & cross-check primaryVenue -> venues.json
  const posSet = new Set(tags.categories.pos.values);
  const oriSet = new Set(tags.categories.ori.values);
  const personaSet = new Set(tags.categories.persona.values);
  const ageBrackets = tags.categories.age.brackets;

  const seenIds = new Set();
  const seenTokens = new Map();
  const distributions = { pos: {}, ori: {}, age: {}, build: {}, skin: {} };
  const bump = (bucket, key) => {
    if (!key) return;
    distributions[bucket][key] = (distributions[bucket][key] || 0) + 1;
  };

  const registerToken = (token, ownerId, field) => {
    if (!token) return;
    const prev = seenTokens.get(token);
    if (prev && prev !== ownerId) {
      errors.push(`Collision on '${token}' (${field}) between '${prev}' and '${ownerId}'`);
    } else {
      seenTokens.set(token, ownerId);
    }
  };

  const allEntries = [
    { ...characters.protagonist, _kind: "protagonist" },
    ...characters.npcs.map((n) => ({ ...n, _kind: n.npcType })),
  ];

  for (const entry of allEntries) {
    const id = entry.id;
    if (!id || !/^[a-z][a-z0-9_]*$/.test(id)) {
      errors.push(`Invalid character id '${id}'`);
      continue;
    }
    if (seenIds.has(id)) errors.push(`Duplicate character id '${id}'`);
    seenIds.add(id);

    if (entry._kind !== "protagonist" && !VALID_NPC_TYPES.has(entry.npcType)) {
      errors.push(`Invalid npcType '${entry.npcType}' on '${id}'`);
      continue;
    }

    if (entry._kind === "extra") {
      if (entry.fullName !== null || entry.displayName !== null || entry.voice !== null) {
        errors.push(`Extra '${id}' must keep fullName, displayName, and voice as null`);
      }
      if (entry.appearance?.hasUniquePortrait !== false) {
        errors.push(`Extra '${id}' must set appearance.hasUniquePortrait = false`);
      }
      for (const bId of entry.appearance?.bodyPool || []) {
        if (!bodyItems[bId]) errors.push(`Extra '${id}' references unknown bodyId '${bId}'`);
      }
      for (const sId of entry.appearance?.skinPool || []) {
        if (!skinItems[sId]) errors.push(`Extra '${id}' references unknown skinId '${sId}'`);
      }
      continue;
    }

    registerToken(entry.displayName, id, "displayName");
    registerToken(entry.fullName, id, "fullName");
    for (const alias of entry.speakerAliases || []) {
      registerToken(alias, id, "speakerAlias");
    }

    const bodySpec = bodyItems[entry.appearance?.bodyId];
    const skinSpec = skinItems[entry.appearance?.skinId];
    if (!bodySpec) errors.push(`'${id}' uses unregistered bodyId '${entry.appearance?.bodyId}'`);
    if (!skinSpec) errors.push(`'${id}' uses unregistered skinId '${entry.appearance?.skinId}'`);
    if (!entry.appearance?.everydayDesc) errors.push(`'${id}' missing spoiler-safe everydayDesc`);

    const primaryVenue = entry.profile?.primaryVenue;
    if (!primaryVenue || !venueMap.has(primaryVenue)) {
      errors.push(`'${id}' profile.primaryVenue '${primaryVenue}' is not registered in venues.json`);
    }

    const derivedAge = deriveAgeTag(entry.age, ageBrackets);
    if (!derivedAge) errors.push(`'${id}' age ${entry.age} did not map to any age bracket`);

    if (entry._kind === "protagonist" || entry._kind === "romanceable") {
      const { pos, ori, persona = [] } = entry.tags || {};
      if (!posSet.has(pos)) errors.push(`'${id}' has unregistered pos '${pos}'`);
      if (!oriSet.has(ori)) errors.push(`'${id}' has unregistered ori '${ori}'`);
      for (const pTag of persona) {
        if (!personaSet.has(pTag)) errors.push(`'${id}' has unregistered persona tag '${pTag}'`);
      }
      if (entry._kind === "romanceable") {
        bump("pos", pos);
        bump("ori", ori);
        bump("age", derivedAge);
        bump("build", bodySpec?.buildTag);
        bump("skin", skinSpec?.skinTag);
      }
    }
  }

  // 5. Cross-validate gameplay-config.json references
  const familySet = new Set();
  for (const tf of gameplay.salonOperations?.treatmentFamilies || []) {
    if (familySet.has(tf.id)) errors.push(`Duplicate treatmentFamily '${tf.id}'`);
    familySet.add(tf.id);
    for (const dId of tf.regionalSkillSourceDistricts || []) {
      if (!districtSet.has(dId)) {
        errors.push(`TreatmentFamily '${tf.id}' references unknown districtId '${dId}'`);
      }
    }
  }
  for (const prop of gameplay.salonOperations?.modularRoomUpgrades || []) {
    if (prop.unlocksTreatmentFamily && !familySet.has(prop.unlocksTreatmentFamily)) {
      errors.push(`Room upgrade '${prop.id}' unlocks unknown treatmentFamily '${prop.unlocksTreatmentFamily}'`);
    }
  }
  const somaticTagSet = new Set();
  for (const st of gameplay.sessionMechanics?.somaticTags || []) {
    if (somaticTagSet.has(st.id)) errors.push(`Duplicate somaticTag '${st.id}'`);
    somaticTagSet.add(st.id);
  }
  for (const act of gameplay.sessionMechanics?.actions || []) {
    if (!act.familyId || !familySet.has(act.familyId)) {
      errors.push(`Session action '${act.id}' references unregistered familyId '${act.familyId}'`);
    }
    for (const t of act.tags || []) {
      if (!somaticTagSet.has(t)) {
        errors.push(`Session action '${act.id}' references unregistered somaticTag '${t}'`);
      }
    }
  }
  const itemCatSet = new Set(gameplay.items?.categories || []);
  for (const item of gameplay.items?.catalog || []) {
    if (!itemCatSet.has(item.category)) {
      errors.push(`Item '${item.id}' uses unregistered category '${item.category}'`);
    }
    for (const sv of item.shopVenues || []) {
      if (!venueMap.has(sv)) {
        errors.push(`Item '${item.id}' shopVenue '${sv}' is not registered in venues.json`);
      }
    }
    for (const bt of item.effects?.boostTags || []) {
      if (!somaticTagSet.has(bt)) {
        errors.push(`Item '${item.id}' boostTag '${bt}' is not registered in somaticTags`);
      }
    }
  }
  for (const q of gameplay.quests?.milestones || []) {
    if (q.venueId && !venueMap.has(q.venueId)) {
      errors.push(`Quest '${q.id}' venueId '${q.venueId}' is not registered in venues.json`);
    }
  }

  return { errors, cfg, characters, appearance, tags, venuesReg, gameplay, distributions };
}

function renderSpoilerSafeMarkdown(baselineFeed) {
  const { summary, cards } = baselineFeed;
  const byCat = (cat) => cards.filter((c) => c.category === cat);
  const formatTable = (list) => [
    "| ID | Display Name | Full Name | Everyday Portrait | Stage |",
    "| :--- | :--- | :--- | :---: | :--- |",
    ...list.map(
      (c) =>
        `| \`${c.id}\` | **${c.displayName}** | ${c.fullName} | ${c.everydayDisplayReady ? "Ready" : "Pending"} | \`${c.stage}\` |`
    ),
  ];

  return [
    "# Character Baseline Roster (Spoiler-Safe `revealLevel: 0`)",
    "",
    "> **AUTO-GENERATED** by `tools/registry/index.mjs`. Locked to `revealLevel: 0` (see `TODO.md` `[TODO-001]`).",
    "",
    `- **Total Named Characters**: ${summary.totalNamed} (Protagonist: ${summary.protagonistCount}, Type 1: ${summary.romanceableCount}, Type 2: ${summary.supportingCount})`,
    `- **Type 3 Extra Templates**: ${summary.extraTemplateCount}`,
    `- **Everyday Display Portraits Ready**: ${summary.everydayReadyCount} / ${summary.totalNamed}`,
    "",
    "## Protagonist",
    "",
    ...formatTable(byCat("protagonist")),
    "",
    "## Type 1 NPCs",
    "",
    ...formatTable(byCat("romanceable")),
    "",
    "## Type 2 NPCs",
    "",
    ...formatTable(byCat("supporting")),
    "",
  ].join("\n");
}

function renderSpoilerSafeVenuesMarkdown(venuesReg) {
  const districts = venuesReg.districts || [];
  const venues = venuesReg.venues || [];
  const publicVenues = venues.filter((v) => v.accessTier === "starter" || v.accessTier === "act1" || v.accessTier === "public");
  const gatedCount = venues.filter((v) => v.accessTier === "gated").length;
  const privateCount = venues.filter((v) => v.accessTier === "private").length;
  const totalZones = venues.reduce((acc, v) => acc + (v.zones?.length || 0), 0);

  return [
    "# City Districts & Public Venues Overview (Spoiler-Safe)",
    "",
    "> **AUTO-GENERATED** from `registry/venues.json`. Gated and private character residences are summarized by count only to prevent spoilers.",
    "",
    `- **Total Districts**: ${districts.length}`,
    `- **Total Venues**: ${venues.length} (Public/Starter: ${publicVenues.length}, Gated: ${gatedCount}, Private Residences: ${privateCount})`,
    `- **Total Connected Rooms (\`zones\`)**: ${totalZones}`,
    "",
    "## 1. City Districts",
    "",
    "| District ID | Code | Name | Venues Count |",
    "| :--- | :--- | :--- | ---: |",
    ...districts.map((d) => {
      const cnt = venues.filter((v) => v.districtId === d.id).length;
      return `| \`${d.id}\` | \`${d.code}\` | **${d.shortLabel}** (${d.label}) | ${cnt} |`;
    }),
    "",
    "## 2. Starter & Public Urban Venues",
    "",
    "| Venue ID | District | Name | Category | Rooms | Sleep Allowed | Tier |",
    "| :--- | :---: | :--- | :--- | ---: | :---: | :--- |",
    ...publicVenues.map(
      (v) =>
        `| \`${v.id}\` | \`${v.districtId}\` | **${v.name}** | \`${v.category}\` | ${v.zones.length} | ${v.sleepAllowed ? "Yes" : "-"} | \`${v.accessTier}\` |`
    ),
    "",
  ].join("\n");
}

export function syncRegistryWorkspace(rootDir = WORKSPACE_ROOT) {
  const { errors, cfg, characters, venuesReg, gameplay, distributions } = validateAllRegistries(rootDir);
  if (errors.length > 0) {
    return { ok: false, errors };
  }

  const charsPath = path.join(cfg.resolvedPaths.registry, "characters.json");
  const venuesPath = path.join(cfg.resolvedPaths.registry, "venues.json");
  let charsMutated = false;
  let venuesMutated = false;

  const cards = [];
  let everydayReadyCount = 0;

  const processNamed = (entry, category) => {
    const { status, everydayRelUrl } = scanPipelineStatusForCharacter(entry.id, rootDir);
    if (JSON.stringify(entry.pipelineStatus) !== JSON.stringify(status)) {
      entry.pipelineStatus = status;
      charsMutated = true;
    }
    if (status.everydayDisplayReady) everydayReadyCount++;
    cards.push({
      id: entry.id,
      category,
      displayName: entry.displayName,
      fullName: entry.fullName,
      imageUrl: everydayRelUrl,
      everydayDisplayReady: status.everydayDisplayReady,
      stage: status.stage,
    });
  };

  processNamed(characters.protagonist, "protagonist");
  for (const n of characters.npcs) {
    if (n.npcType === "romanceable" || n.npcType === "supporting") {
      processNamed(n, n.npcType);
    }
  }

  for (const v of venuesReg.venues) {
    const vStatus = scanPipelineStatusForVenue(v, rootDir);
    if (JSON.stringify(v.pipelineStatus) !== JSON.stringify(vStatus)) {
      v.pipelineStatus = vStatus;
      venuesMutated = true;
    }
  }

  if (charsMutated) {
    fs.writeFileSync(charsPath, JSON.stringify(characters, null, 2) + "\n", "utf8");
  }
  if (venuesMutated) {
    fs.writeFileSync(venuesPath, JSON.stringify(venuesReg, null, 2) + "\n", "utf8");
  }

  const summary = {
    revealLevel: 0,
    totalNamed: cards.length,
    protagonistCount: 1,
    romanceableCount: cards.filter((c) => c.category === "romanceable").length,
    supportingCount: cards.filter((c) => c.category === "supporting").length,
    extraTemplateCount: characters.npcs.filter((n) => n.npcType === "extra").length,
    everydayReadyCount,
    districtsCount: venuesReg.districts.length,
    venuesCount: venuesReg.venues.length,
    zonesCount: venuesReg.venues.reduce((acc, v) => acc + v.zones.length, 0),
    somaticTagsCount: gameplay.sessionMechanics.somaticTags.length,
    updatedAt: new Date().toISOString(),
  };

  const baselineFeed = { summary, cards };
  const feedJson = JSON.stringify(baselineFeed, null, 2) + "\n";

  for (const key of SPOILER_KEYS) {
    if (feedJson.includes(`"${key}"`)) {
      return { ok: false, errors: [`Spoiler guard triggered: key '${key}' leaked into baseline feed`] };
    }
  }

  const outJsonPath = path.join(rootDir, "public", "generated", "roster-baseline.json");
  fs.mkdirSync(path.dirname(outJsonPath), { recursive: true });
  fs.writeFileSync(outJsonPath, feedJson, "utf8");

  const outDocPath = path.join(cfg.resolvedPaths.docs, "CHARACTER_ROSTER.md");
  const outVenuesDocPath = path.join(cfg.resolvedPaths.docs, "VENUES_OVERVIEW.md");
  fs.mkdirSync(path.dirname(outDocPath), { recursive: true });
  fs.writeFileSync(outDocPath, renderSpoilerSafeMarkdown(baselineFeed), "utf8");
  fs.writeFileSync(outVenuesDocPath, renderSpoilerSafeVenuesMarkdown(venuesReg), "utf8");

  writeReceipt({
    outDir: cfg.resolvedPaths.logs,
    jobId: "registry-sync",
    toolId: "registry",
    entryPath: __filename,
    inputs: [
      charsPath,
      venuesPath,
      path.join(cfg.resolvedPaths.registry, "gameplay-config.json"),
      path.join(cfg.resolvedPaths.registry, "appearance.json"),
      path.join(cfg.resolvedPaths.registry, "tags.json"),
    ],
    outputs: [outJsonPath, outDocPath, outVenuesDocPath],
    metrics: summary,
  });

  return { ok: true, summary, distributions, outJsonPath, outDocPath, outVenuesDocPath };
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)) {
  const action = process.argv[2] || "sync";
  if (action === "validate") {
    const { errors, venuesReg, gameplay, distributions } = validateAllRegistries();
    if (errors.length) {
      console.error("[registry] Validation FAILED:");
      for (const e of errors) console.error(`  - ${e}`);
      process.exitCode = 1;
    } else {
      const totalZones = venuesReg.venues.reduce((a, v) => a + v.zones.length, 0);
      console.log(
        `[registry] Validation OK -> 40 bodyTypes, 10 skinTones, ${venuesReg.districts.length} districts, ${venuesReg.venues.length} venues (${totalZones} rooms), ${gameplay.sessionMechanics.somaticTags.length} somaticTags, 0 collisions/orphans.`
      );
      console.log("[registry] Aggregate Type-1 Balance (Non-Spoiler):", JSON.stringify(distributions));
    }
  } else {
    const res = syncRegistryWorkspace();
    if (!res.ok) {
      console.error("[registry] Sync FAILED:");
      for (const e of res.errors) console.error(`  - ${e}`);
      process.exitCode = 1;
    } else {
      console.log(
        `[registry] Synced OK -> Characters: ${res.summary.totalNamed} (+${res.summary.extraTemplateCount} extras), Venues: ${res.summary.venuesCount} (${res.summary.zonesCount} rooms), SomaticTags: ${res.summary.somaticTagsCount}`
      );
    }
  }
}

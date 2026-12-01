import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { WORKSPACE_ROOT, loadWorkspaceConfig } from "../lib/config.mjs";
import { writeReceipt } from "../lib/receipt.mjs";
import { runSlopForensics } from "../lib/vn_forensics.mjs";
import { naturalizeCharacterS0, validateNeutralInput } from "../lib/vn_s0_naturalizer.mjs";

const __filename = fileURLToPath(import.meta.url);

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

function loadRegistries() {
  const cfg = loadWorkspaceConfig(WORKSPACE_ROOT);
  const regDir = cfg.resolvedPaths.registry;
  const readJson = (name) => JSON.parse(fs.readFileSync(path.join(regDir, name), "utf8"));
  return {
    cfg,
    appearance: readJson("appearance.json"),
    characters: readJson("characters.json"),
    gameplay: readJson("gameplay-config.json"),
    vnScripts: readJson("vn-scripts.json"),
  };
}

function checkScriptDag(script) {
  const errors = [];
  const nodes = script.nodes || {};
  if (!script.entryNodeId || !nodes[script.entryNodeId]) {
    errors.push(`Missing valid entryNodeId '${script.entryNodeId}'`);
    return errors;
  }

  const visited = new Set();
  const queue = [script.entryNodeId];
  let endCount = 0;

  while (queue.length > 0) {
    const nid = queue.shift();
    if (visited.has(nid)) continue;
    visited.add(nid);
    const node = nodes[nid];
    if (!node) continue;

    if (node.kind === "end") {
      endCount++;
      continue;
    }

    const targets = [];
    if (node.nextNodeId) targets.push(node.nextNodeId);
    if (node.passNodeId) targets.push(node.passNodeId);
    if (node.failNodeId) targets.push(node.failNodeId);
    if (node.critNodeId) targets.push(node.critNodeId);
    for (const ch of node.choices || []) {
      if (ch.nextNodeId) targets.push(ch.nextNodeId);
    }

    if (targets.length === 0) {
      errors.push(`Node '${nid}' (${node.kind}) has no outgoing transitions`);
    }
    for (const tid of targets) {
      if (!nodes[tid]) {
        errors.push(`Node '${nid}' references missing node '${tid}'`);
      } else if (!visited.has(tid)) {
        queue.push(tid);
      }
    }
  }

  for (const nid of Object.keys(nodes)) {
    if (!visited.has(nid)) {
      errors.push(`Orphan node '${nid}' unreachable from '${script.entryNodeId}'`);
    }
  }
  if (endCount === 0) {
    errors.push(`Script '${script.id}' has no reachable 'end' node`);
  }
  return errors;
}

export function lintVnScripts(scriptsReg, gameplayReg, charactersReg) {
  const errors = [];
  const warnings = [];
  const validSliders = new Set((gameplayReg.relationships?.sliders || []).map((s) => s.id));
  const t1Ids = new Set(
    (charactersReg.npcs || []).filter((n) => n.npcType === "romanceable").map((n) => n.id.toLowerCase())
  );

  if (scriptsReg.schemaVersion !== 2) {
    errors.push(`Expected vn-scripts schemaVersion === 2, got ${scriptsReg.schemaVersion}`);
  }

  const rawLower = JSON.stringify(scriptsReg).toLowerCase();
  for (const t1 of t1Ids) {
    if (rawLower.includes(t1)) {
      errors.push(`Spoiler guard: Type-1 ID '${t1}' leaked into vn-scripts.json`);
    }
  }

  const rollingTexts = [];
  const scripts = Object.values(scriptsReg.scripts || {});

  for (const script of scripts) {
    for (const dagErr of checkScriptDag(script)) {
      errors.push(`[${script.id}] ${dagErr}`);
    }

    const scriptProse = [];
    for (const node of Object.values(script.nodes || {})) {
      if (!["", "律", "{npcName}"].includes(node.speaker)) {
        errors.push(`[${script.id}.${node.id}] Invalid speaker '${node.speaker}' (must be "", "律", or "{npcName}")`);
      }

      const texts = [
        { label: "text", val: node.text || "" },
        ...Object.entries(node.bodyVariants || {}).map(([k, v]) => ({ label: `bodyVariants.${k}`, val: v })),
      ];

      for (const item of texts) {
        if (item.val.length > 70) {
          errors.push(`[${script.id}.${node.id}.${item.label}] Exceeds 70 chars (${item.val.length} chars)`);
        }
        if (/^[1-9][\.\、\)]/.test(item.val)) {
          errors.push(`[${script.id}.${node.id}.${item.label}] Forbidden numeric prefix in dialogue`);
        }
        scriptProse.push(item.val);
      }

      if (node.kind === "dice_check") {
        if (node.checkLabel && /D[48]|檢定/i.test(node.checkLabel)) {
          errors.push(`[${script.id}.${node.id}] checkLabel '${node.checkLabel}' contains mechanical spoiler prefix`);
        }
      }

      for (const ch of node.choices || []) {
        if (/^[1-9][\.\、\)]/.test(ch.label) || /\[[^\]]*(?:m|檢定|話術|手技|氣場)/i.test(ch.label)) {
          errors.push(`[${script.id}.${node.id}] Choice label '${ch.label}' contains index or bracket spoiler`);
        }
        if (ch.durationMinutes !== undefined && ch.durationMinutes % 15 !== 0) {
          errors.push(`[${script.id}.${node.id}] Choice '${ch.label}' durationMinutes (${ch.durationMinutes}) not multiple of 15`);
        }
        validateMicroShift(ch.microShift, `${script.id}.${node.id}.choice(${ch.label})`, validSliders, errors);
      }

      validateMicroShift(node.microShift, `${script.id}.${node.id}`, validSliders, errors);
    }

    const combined = scriptProse.join("\n");
    const forensics = runSlopForensics(combined, {
      allowTokens: ["律", "銀座", "凪", "檜木", "標準調理室"],
      rollingCorpus: rollingTexts,
      rollingDocThreshold: 2,
    });
    for (const iss of forensics.issues) {
      if (iss.code === "SLOPPY_ROLLING_WINDOW") {
        warnings.push(`[${script.id}] [${iss.code}] ${iss.matchedSpan}: ${iss.message}`);
      } else {
        errors.push(`[${script.id}] [${iss.code}] ${iss.matchedSpan}: ${iss.message}`);
      }
    }
    rollingTexts.push(combined);
  }

  return {
    passed: errors.length === 0,
    scriptCount: scripts.length,
    errors,
    warnings,
  };
}

function validateMicroShift(shiftObj, owner, validSliders, errors) {
  if (!shiftObj) return;
  const entries = Object.entries(shiftObj);
  if (entries.length > 3) {
    errors.push(`[${owner}] microShift touches ${entries.length} sliders (max 3 per node/choice)`);
  }
  for (const [k, v] of entries) {
    if (!validSliders.has(k)) {
      errors.push(`[${owner}] Unknown slider '${k}'`);
    }
    if (typeof v !== "number" || v < -3 || v > 3 || v === 0) {
      errors.push(`[${owner}] microShift '${k}' delta ${v} out of allowed [-3, +3] non-zero budget`);
    }
  }
}

export async function analyzeBalance(scriptsReg, gameplayReg) {
  const socialUrl = pathToFileURL(path.join(WORKSPACE_ROOT, "src/core/socialCheck.ts")).href;
  const { buildD4PreviewPool } = await import(socialUrl);

  const sliderStats = {};
  for (const s of gameplayReg.relationships?.sliders || []) {
    sliderStats[s.id] = { label: s.label, posCount: 0, negCount: 0, netDelta: 0 };
  }

  const statCheckCounts = { tech: 0, talk: 0, dom: 0 };
  const diffCounts = { easy: 0, normal: 0, hard: 0 };
  const categoryCounts = { chat: 0, mingle: 0, joint_event: 0, session: 0 };
  let totalChoiceMinutes = 0;
  let timedChoiceCount = 0;

  const tallyShift = (obj) => {
    if (!obj) return;
    for (const [k, v] of Object.entries(obj)) {
      if (!sliderStats[k]) continue;
      if (v > 0) sliderStats[k].posCount += 1;
      if (v < 0) sliderStats[k].negCount += 1;
      sliderStats[k].netDelta += v;
    }
  };

  for (const script of Object.values(scriptsReg.scripts || {})) {
    for (const node of Object.values(script.nodes || {})) {
      tallyShift(node.microShift);
      if (node.interactionCategory && categoryCounts[node.interactionCategory] !== undefined) {
        categoryCounts[node.interactionCategory] += 1;
      }
      if (node.kind === "dice_check") {
        const st = node.stat || "talk";
        const df = node.difficulty || "normal";
        statCheckCounts[st] = (statCheckCounts[st] || 0) + 1;
        diffCounts[df] = (diffCounts[df] || 0) + 1;
      }
      for (const ch of node.choices || []) {
        tallyShift(ch.microShift);
        if (typeof ch.durationMinutes === "number" && ch.durationMinutes > 0) {
          totalChoiceMinutes += ch.durationMinutes;
          timedChoiceCount += 1;
        }
        if (ch.interactionCategory && categoryCounts[ch.interactionCategory] !== undefined) {
          categoryCounts[ch.interactionCategory] += 1;
        }
      }
    }
  }

  // Verify fixed 2D4 (0-8) sliding baseline pass-box coverage matrix
  const matrix = [];
  let minSuccessBoxes = 99;
  for (const elapsedDays of [0, 7, 21]) {
    for (const difficulty of ["easy", "normal", "hard"]) {
      for (const statRank of [1, 3, 5]) {
        for (const boostKind of [null, "bonus_sure"]) {
          const pool = buildD4PreviewPool(
            statRank,
            0,
            difficulty,
            boostKind,
            elapsedDays,
            gameplayReg.socialCheck
          );
          const successBoxes = pool.maxScore - pool.thresholds.pass + 1;
          if (successBoxes < minSuccessBoxes) minSuccessBoxes = successBoxes;
          matrix.push({
            elapsedDays,
            difficulty,
            statRank,
            boostKind: boostKind || "none",
            diceCount: pool.specs.length,
            maxScore: pool.maxScore,
            baselinePass: pool.baselinePass,
            passAt: pool.thresholds.pass,
            successBoxes,
          });
        }
      }
    }
  }

  return {
    passed: minSuccessBoxes >= 1 && matrix.every((m) => m.diceCount === 2 && m.maxScore === 8),
    minSuccessBoxes,
    sliderStats,
    statCheckCounts,
    diffCounts,
    categoryCounts,
    avgChoiceMinutes: timedChoiceCount > 0 ? Math.round(totalChoiceMinutes / timedChoiceCount) : 0,
    baselineMatrixSample: matrix.filter((m) => m.boostKind === "none" && (m.statRank === 1 || m.statRank === 5)),
    fullMatrixCount: matrix.length,
  };
}

async function cmdS0Brief(flags) {
  const inputPath = flags.input;
  if (!inputPath) {
    throw new Error("s0-brief requires --input <debug_characters.json>");
  }
  const absInput = path.resolve(WORKSPACE_ROOT, inputPath);
  const outDir = path.resolve(WORKSPACE_ROOT, flags["out-dir"] || "sandbox/vn_s0_pilot/out");
  const force = Boolean(flags.force);

  const { cfg, appearance } = loadRegistries();
  const payload = JSON.parse(fs.readFileSync(absInput, "utf8"));
  const items = Array.isArray(payload) ? payload : payload.characters || [];
  if (!items.length) throw new Error(`No character entries found in ${inputPath}`);

  const rollingCorpus = [];
  const results = [];

  for (const item of items) {
    const charEntry = item.staticCharacter || item;
    const runtimeCtx = item.runtimeContext || {};
    const res = await naturalizeCharacterS0(charEntry, runtimeCtx, appearance, {
      outDir,
      rollingCorpus,
      force,
    });
    rollingCorpus.push(`${res.final.s1}\n${res.final.s3}`);
    results.push(res);
  }

  const allPassed = results.every((r) => r.forensicsReport?.passed);
  writeReceipt({
    outDir: cfg.resolvedPaths.logs,
    jobId: "vn-s0-brief",
    toolId: "vn",
    entryPath: __filename,
    inputs: [absInput],
    outputs: results.map((r) => r.jsonPath).filter(Boolean),
    metrics: {
      count: results.length,
      allPassed,
      cachedCount: results.filter((r) => r.cached).length,
      totalSurgicalPasses: results.reduce((s, r) => s + (r.surgicalPasses?.length || 0), 0),
    },
  });

  if (flags.json) {
    console.log(JSON.stringify({ allPassed, results }, null, 2));
  } else {
    for (const r of results) {
      console.log(`\n=== [${r.id}] ${r.displayName} (cached=${r.cached}, passed=${r.forensicsReport.passed}) ===`);
      console.log(
        `VS: ${r.verbalizedSampling.candidateCount} candidates | dropped max-prob=${r.verbalizedSampling.droppedStereotype.prob} (${r.verbalizedSampling.droppedStereotype.angle}) | selected prob=${r.verbalizedSampling.selected.prob} | surgicalPasses=${r.surgicalPasses.length}`
      );
      console.log(`S1: ${r.final.s1}`);
      console.log(`S3: ${r.final.s3}`);
      if (!r.forensicsReport.passed) {
        console.log("Remaining issues:", r.forensicsReport.issues);
      }
    }
  }

  if (!allPassed) {
    process.exitCode = 1;
  }
}

function cmdForensics(flags) {
  if (!flags.file) throw new Error("forensics requires --file <path>");
  const absFile = path.resolve(WORKSPACE_ROOT, flags.file);
  const text = fs.readFileSync(absFile, "utf8");
  const rollingCorpus = [];
  if (flags.rolling) {
    const rollDir = path.resolve(WORKSPACE_ROOT, flags.rolling);
    if (fs.existsSync(rollDir)) {
      for (const f of fs.readdirSync(rollDir)) {
        if (/\.(txt|md)$/i.test(f) && path.resolve(rollDir, f) !== absFile) {
          rollingCorpus.push(fs.readFileSync(path.join(rollDir, f), "utf8"));
        }
      }
    }
  }
  const allowTokens = flags.allow ? String(flags.allow).split(",").map((s) => s.trim()) : ["律"];
  const report = runSlopForensics(text, { allowTokens, rollingCorpus });
  console.log(JSON.stringify(report, null, 2));
  if (!report.passed) process.exitCode = 1;
}

async function cmdSelfTest() {
  const { cfg, gameplay, characters, vnScripts } = loadRegistries();
  const socialUrl = pathToFileURL(path.join(WORKSPACE_ROOT, "src/core/socialCheck.ts")).href;
  const rngUrl = pathToFileURL(path.join(WORKSPACE_ROOT, "src/core/rng.ts")).href;
  const { buildD4PreviewPool, rollSocialCheck } = await import(socialUrl);
  const { createRng } = await import(rngUrl);

  // 1. Slop forensics must catch all prior bad patterns
  const bad1 = runSlopForensics("大河表面氣氛輕鬆熱絡，實則心防仍緊。", { allowTokens: ["律", "大河"] });
  assert.equal(bad1.passed, false);
  assert(bad1.issues.some((i) => i.code === "RENWEI_ANTITHESIS_SLOP"));

  const bad2 = runSlopForensics("千尋嘴裡硬撐著逞強，身體卻誠實地軟下來，耳根發燙。", { allowTokens: ["律", "千尋"] });
  assert.equal(bad2.passed, false);
  assert(bad2.issues.some((i) => i.code === "RENWEI_ANTITHESIS_SLOP"));
  assert(bad2.issues.some((i) => i.code === "RENWEI_F2_TELL_EMOTION"));

  const bad3 = runSlopForensics("他身高195cm，體格為B_09，帶著一絲距離感。", { allowTokens: ["律"] });
  assert.equal(bad3.passed, false);
  assert(bad3.issues.some((i) => i.code === "MEASURE_OR_CODE_LEAK"));
  assert(bad3.issues.some((i) => i.code === "RENWEI_EURO_AND_SUMMARY_SLOP"));
  assert(bad3.issues.some((i) => i.code === "POPPET_UNFILMABLE_PSYCH_AND_GAN_SUFFIX"));

  // Upstream Sepia Reflection-Tail + Poppet Camera-Only + Meta-word regressions
  const badTail = runSlopForensics("他在意的是別讓場面亂掉，所以再熟也留著一條界線。", { allowTokens: ["律"] });
  assert.equal(badTail.passed, false);
  assert(badTail.issues.some((i) => i.code === "SEPIA_REFLECTION_TAIL_AND_CLEFT"));

  const badMeta = runSlopForensics("深夜的包廂裡，他與主角已往來數月，帶著某種邊界感。", { allowTokens: ["律"] });
  assert.equal(badMeta.passed, false);
  assert(badMeta.issues.some((i) => i.code === "META_ROLE_LEAK"));
  assert(badMeta.issues.some((i) => i.code === "POPPET_UNFILMABLE_PSYCH_AND_GAN_SUFFIX"));

  // Rolling window cross-doc dedup must catch repeated descriptive 3-grams without static prompt bans
  const badRolling = runSlopForensics("他肩背厚重結實，練完坐在旁邊休息。", {
    allowTokens: ["律"],
    rollingCorpus: ["前一位教練也是肩背厚重結實，剛結束課程。"],
    rollingDocThreshold: 1,
  });
  assert.equal(badRolling.passed, false);
  assert(badRolling.issues.some((i) => i.code === "SLOPPY_ROLLING_WINDOW"));

  // Clean plain Chinese observational text must pass
  const clean = runSlopForensics(
    "大河比律大幾歲，講話直白音量偏大。長期做大重量深蹲讓他斜方肌和下背偏僵，初期直接按壓容易緊縮。",
    { allowTokens: ["律", "大河"] }
  );
  assert.equal(clean.passed, true, `Expected clean text to pass, got: ${JSON.stringify(clean.issues)}`);

  // 2. Neutral input validator must reject coupled massage methods & pre-baked choreography
  assert.throws(() =>
    validateNeutralInput({
      id: "bad_method",
      profile: { bodyTruth: { note: "likes oil_glide" } },
    })
  );
  assert.throws(() =>
    validateNeutralInput({
      id: "bad_choreo",
      profile: { socialRegister: { habit: "緊張會找水喝" } },
    })
  );

  // 3. Fixed 2D4 (0-8) sliding baseline invariants (even under worst-case penalty + Day 30 hard)
  const extremePool = buildD4PreviewPool(1, -2, "hard", null, 30, gameplay.socialCheck);
  assert.equal(extremePool.specs.length, 2, "Never add extra dice");
  assert.equal(extremePool.maxScore, 8, "Scale locked to 0-8");
  assert.equal(extremePool.thresholds.pass, 8, "Hard-clamped to 8 so >=1 box (4+4=8) remains success");

  // Verify rolling 8 passes even when pass === 8
  const rng = createRng(12345);
  let saw8Pass = false;
  for (let i = 0; i < 400; i++) {
    const r = rollSocialCheck(rng, 1, -2, "hard", gameplay.socialCheck, null, 30);
    assert.equal(r.d4Pool.length, 2);
    assert.equal(r.maxScore, 8);
    if (r.totalScore === 8) {
      assert.notEqual(r.outcome, "fail");
      saw8Pass = true;
    }
  }
  assert.equal(saw8Pass, true, "Should hit 8 at least once in 400 2D4 rolls");

  // 4. Lint & Balance on live registry/vn-scripts.json
  const lintRes = lintVnScripts(vnScripts, gameplay, characters);
  assert.equal(lintRes.passed, true, `VN lint failed: ${lintRes.errors.join("; ")}`);

  const balRes = await analyzeBalance(vnScripts, gameplay);
  assert.equal(balRes.passed, true, "VN balance invariants failed");

  writeReceipt({
    outDir: cfg.resolvedPaths.logs,
    jobId: "vn-self-test",
    toolId: "vn",
    entryPath: __filename,
    inputs: [path.join(cfg.resolvedPaths.registry, "vn-scripts.json")],
    outputs: [],
    metrics: {
      lintScripts: lintRes.scriptCount,
      minSuccessBoxes: balRes.minSuccessBoxes,
      fullMatrixCount: balRes.fullMatrixCount,
    },
  });

  console.log(
    `[vn self-test] PASS -> forensics (5 traps caught, clean passed), 2D4 0-8 baseline (minSuccessBoxes=${balRes.minSuccessBoxes}, diceLocked=2), vn-scripts v2 lint (${lintRes.scriptCount} scripts).`
  );
}

async function main() {
  const [, , subcmd, ...rest] = process.argv;
  const { flags } = parseFlags(rest);
  const { cfg, characters, gameplay, vnScripts } = loadRegistries();

  switch (subcmd) {
    case "s0-brief":
      await cmdS0Brief(flags);
      break;
    case "forensics":
      cmdForensics(flags);
      break;
    case "lint": {
      const targetScripts = flags.file
        ? JSON.parse(fs.readFileSync(path.resolve(WORKSPACE_ROOT, flags.file), "utf8"))
        : vnScripts;
      const res = lintVnScripts(targetScripts, gameplay, characters);
      writeReceipt({
        outDir: cfg.resolvedPaths.logs,
        jobId: "vn-lint",
        toolId: "vn",
        entryPath: __filename,
        inputs: [path.join(cfg.resolvedPaths.registry, "vn-scripts.json")],
        outputs: [],
        metrics: { passed: res.passed, scriptCount: res.scriptCount, errors: res.errors.length },
      });
      console.log(JSON.stringify(res, null, 2));
      if (!res.passed) process.exitCode = 1;
      break;
    }
    case "balance": {
      const targetScripts = flags.file
        ? JSON.parse(fs.readFileSync(path.resolve(WORKSPACE_ROOT, flags.file), "utf8"))
        : vnScripts;
      const res = await analyzeBalance(targetScripts, gameplay);
      writeReceipt({
        outDir: cfg.resolvedPaths.logs,
        jobId: "vn-balance",
        toolId: "vn",
        entryPath: __filename,
        inputs: [path.join(cfg.resolvedPaths.registry, "vn-scripts.json")],
        outputs: [],
        metrics: { passed: res.passed, minSuccessBoxes: res.minSuccessBoxes },
      });
      console.log(JSON.stringify(res, null, 2));
      if (!res.passed) process.exitCode = 1;
      break;
    }
    case "self-test":
      await cmdSelfTest();
      break;
    default:
      console.log("Usage: npm run tool -- vn <s0-brief|forensics|lint|balance|self-test> [flags]");
      if (subcmd) process.exitCode = 1;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)) {
  main().catch((err) => {
    console.error(`[vn] Error: ${err?.message || err}`);
    process.exitCode = 1;
  });
}

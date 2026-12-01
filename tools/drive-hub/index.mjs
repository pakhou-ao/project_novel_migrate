import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { WORKSPACE_ROOT, loadWorkspaceConfig } from "../lib/config.mjs";
import { sha256File, writeReceipt } from "../lib/receipt.mjs";

const __filename = fileURLToPath(import.meta.url);
const HUB_SUBDIRS = [
  "00_smoke_temp",
  "01_mobile_review",
  "03_from_gemini_web",
  "04_flow_exchange",
  "05_art_vault",
];
const NSFW_PATH_GUARD = /(^|[\\/._-])(vault|nsfw|r18|nude)([\\/._-]|$)|\.bin$/i;

function parseFlags(argv) {
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const eq = a.indexOf("=");
      if (eq !== -1) flags[a.slice(2, eq)] = a.slice(eq + 1);
      else if (i + 1 < argv.length && !argv[i + 1].startsWith("--")) flags[a.slice(2)] = argv[++i];
      else flags[a.slice(2)] = true;
    }
  }
  return flags;
}

function detectMountedGoogleDriveRoot() {
  const candidates = [
    "G:/My Drive",
    "G:/我的雲端硬碟",
    "H:/My Drive",
    "H:/我的雲端硬碟",
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return null;
}

export function resolveActiveHubRoot(cfg = loadWorkspaceConfig()) {
  if (cfg.paths?.driveHub && fs.existsSync(path.dirname(path.resolve(WORKSPACE_ROOT, cfg.paths.driveHub)))) {
    const resolved = path.resolve(WORKSPACE_ROOT, cfg.paths.driveHub);
    ensureHubDirs(resolved);
    return { root: resolved, mode: "google_drive_desktop" };
  }
  const fallback = path.join(cfg.resolvedPaths.logs, "drive-staging", "Nagi_Hub");
  ensureHubDirs(fallback);
  return { root: fallback, mode: "local_staging_fallback" };
}

function ensureHubDirs(hubRoot) {
  fs.mkdirSync(hubRoot, { recursive: true });
  for (const sub of HUB_SUBDIRS) {
    fs.mkdirSync(path.join(hubRoot, sub), { recursive: true });
  }
}

function stamp() {
  return new Date().toISOString().replace(/[-:]/g, "").replace(/\..+/, "").replace("T", "-");
}

function cmdBind(flags) {
  let targetHub = flags.path ? path.resolve(flags.path) : null;
  if (!targetHub) {
    const detected = detectMountedGoogleDriveRoot();
    if (!detected) {
      console.error("Could not auto-detect mounted Google Drive (e.g. G:/My Drive). Pass --path <dir>.");
      process.exitCode = 1;
      return;
    }
    targetHub = path.join(detected, "Nagi_Hub");
  }
  ensureHubDirs(targetHub);

  const cfgPath = path.join(WORKSPACE_ROOT, "workspace.config.json");
  const rawCfg = JSON.parse(fs.readFileSync(cfgPath, "utf8"));
  rawCfg.paths.driveHub = targetHub.replace(/\\/g, "/");
  fs.writeFileSync(cfgPath, JSON.stringify(rawCfg, null, 2) + "\n", "utf8");

  console.log(`[drive bind] Connected Google Drive Hub -> ${rawCfg.paths.driveHub}`);
  for (const sub of HUB_SUBDIRS) {
    console.log(`  - ${sub}/`);
  }
}

function cmdStatus() {
  const { root, mode } = resolveActiveHubRoot();
  console.log(`=== Drive Hub Status (${mode}) ===`);
  console.log(`Hub Root: ${root}`);
  for (const sub of HUB_SUBDIRS) {
    const p = path.join(hubSub(root, sub));
    const count = fs.existsSync(p) ? fs.readdirSync(p).length : 0;
    console.log(`  - ${sub.padEnd(22)}: ${count} item(s)`);
  }
}

function hubSub(root, sub) {
  return path.join(root, sub);
}

function cmdPushReview(flags) {
  const srcRel = flags.file;
  if (!srcRel) {
    console.error("Usage: npm run tool -- drive push-review --file <path> [--name <filename>]");
    process.exitCode = 1;
    return;
  }
  const absSrc = path.resolve(WORKSPACE_ROOT, srcRel);
  if (!fs.existsSync(absSrc)) {
    console.error(`File not found: ${absSrc}`);
    process.exitCode = 1;
    return;
  }
  if (NSFW_PATH_GUARD.test(absSrc)) {
    console.error(`Blocked by SFW Cloud Safety Guard: '${srcRel}' looks like restricted/vault content. Never sync unencrypted NSFW assets to Google Drive.`);
    process.exitCode = 2;
    return;
  }

  const { root, mode } = resolveActiveHubRoot();
  const isSmoke = Boolean(flags.smoke);
  const convId = typeof flags.conv === "string" && flags.conv.trim() ? flags.conv.trim() : "general";
  const outName = flags.name || `${stamp()}_${path.basename(absSrc)}`;
  const destDir = isSmoke ? path.join(root, "00_smoke_temp", convId) : path.join(root, "01_mobile_review");
  fs.mkdirSync(destDir, { recursive: true });
  const destPath = path.join(destDir, outName);
  fs.copyFileSync(absSrc, destPath);

  const cfg = loadWorkspaceConfig();
  writeReceipt({
    outDir: cfg.resolvedPaths.logs,
    jobId: `drive-review-${stamp()}`,
    toolId: "drive",
    entryPath: __filename,
    inputs: [absSrc],
    outputs: [destPath],
    metrics: { mode, smoke: isSmoke, convId: isSmoke ? convId : null, sizeBytes: fs.statSync(destPath).size },
  });
  console.log(`[drive push-review] Synced (${isSmoke ? `smoke:${convId}` : "formal"}) -> ${destPath}`);
}

function cmdCleanSmoke(flags) {
  const { root } = resolveActiveHubRoot();
  const target = flags.conv
    ? path.join(root, "00_smoke_temp", String(flags.conv))
    : path.join(root, "00_smoke_temp");
  fs.rmSync(target, { recursive: true, force: true });
  fs.mkdirSync(path.join(root, "00_smoke_temp"), { recursive: true });
  console.log(`[drive clean-smoke] Cleared ${target}`);
}

function cmdPackGemini(flags) {
  const topic = (flags.topic || "bundle").replace(/[^a-zA-Z0-9_-]/g, "_");
  const csvFiles = [
    ...(flags.logs ? flags.logs.split(",") : []),
    ...(flags.files ? flags.files.split(",") : []),
  ]
    .map((s) => s.trim())
    .filter(Boolean);

  if (!csvFiles.length) {
    console.error("Usage: npm run tool -- drive pack-gemini --topic <slug> --files <f1,f2> [--logs <l1,l2>] [--prompt <text>]");
    process.exitCode = 1;
    return;
  }

  const absInputs = [];
  const sections = [
    `# Gemini Web Context Bundle — ${topic}`,
    "",
    `- Generated At: ${new Date().toISOString()}`,
    flags.prompt ? `- Review Goal: ${flags.prompt}` : null,
    "",
    "---",
    "",
  ].filter((x) => x !== null);

  for (const rel of csvFiles) {
    const abs = path.resolve(WORKSPACE_ROOT, rel);
    if (!fs.existsSync(abs)) {
      console.error(`Input file missing: ${rel}`);
      process.exitCode = 1;
      return;
    }
    if (NSFW_PATH_GUARD.test(abs)) {
      console.error(`Blocked by SFW Cloud Safety Guard: '${rel}'`);
      process.exitCode = 2;
      return;
    }
    absInputs.push(abs);
    const ext = path.extname(abs).slice(1) || "text";
    const normRel = path.relative(WORKSPACE_ROOT, abs).replace(/\\/g, "/");
    const content = fs.readFileSync(abs, "utf8");
    sections.push(`## File: \`${normRel}\``, "", `\`\`\`${ext}`, content.trimEnd(), "```", "");
  }

  const { root, mode } = resolveActiveHubRoot();
  const outPath = path.join(root, "02_to_gemini_web", `${stamp()}_${topic}.md`);
  fs.writeFileSync(outPath, sections.join("\n"), "utf8");

  const cfg = loadWorkspaceConfig();
  writeReceipt({
    outDir: cfg.resolvedPaths.logs,
    jobId: `drive-gemini-${topic}`,
    toolId: "drive",
    entryPath: __filename,
    inputs: absInputs,
    outputs: [outPath],
    metrics: { mode, bundledFileCount: absInputs.length, sizeBytes: fs.statSync(outPath).size },
  });
  console.log(`[drive pack-gemini] Bundled ${absInputs.length} file(s) -> ${outPath}`);
}

function extractGdocId(gdocPath) {
  const raw = JSON.parse(fs.readFileSync(gdocPath, "utf8"));
  if (raw.doc_id) return raw.doc_id;
  if (raw.url) {
    const m = raw.url.match(/[-\w]{25,}/);
    if (m) return m[0];
  }
  return null;
}

function cmdPullInbox(flags) {
  const destDir = path.resolve(WORKSPACE_ROOT, flags.dest || "sandbox/gemini_inbox");
  fs.mkdirSync(destDir, { recursive: true });

  const { root, mode } = resolveActiveHubRoot();
  const inboxDir = path.join(root, "03_from_gemini_web");
  const archiveDir = path.join(WORKSPACE_ROOT, "logs", "lane-archive");
  fs.mkdirSync(inboxDir, { recursive: true });
  fs.mkdirSync(archiveDir, { recursive: true });
  const entries = fs.readdirSync(inboxDir, { withFileTypes: true }).filter((e) => e.isFile());

  if (!entries.length) {
    console.log(`[drive pull-inbox] Inbox is empty (${inboxDir}).`);
    return;
  }

  const imported = [];
  for (const entry of entries) {
    const srcPath = path.join(inboxDir, entry.name);
    const s1 = fs.statSync(srcPath).size;
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 120);
    const s2 = fs.statSync(srcPath).size;
    if (s1 !== s2) {
      console.log(`[drive pull-inbox] Skipping still-syncing file: ${entry.name}`);
      continue;
    }

    if (entry.name.toLowerCase().endsWith(".gdoc")) {
      const docId = extractGdocId(srcPath);
      if (!docId) {
        console.warn(`[drive pull-inbox] Could not extract doc_id from ${entry.name}`);
        continue;
      }
      const baseStem = entry.name.replace(/\.gdoc$/i, "");
      const outMd = path.join(destDir, `${baseStem}.md`);
      const res = spawnSync("gdrive", ["readonly", "export", docId, outMd, "--format", "md"], {
        encoding: "utf8",
        shell: true,
      });
      if (res.status !== 0) {
        console.error(`[drive pull-inbox] gdrive export failed for ${docId}: ${res.stderr || res.stdout}`);
        continue;
      }
      imported.push(outMd);
    } else {
      const outFile = path.join(destDir, entry.name);
      fs.copyFileSync(srcPath, outFile);
      imported.push(outFile);
    }

    const archivedPath = path.join(archiveDir, `${stamp()}_${entry.name}`);
    fs.copyFileSync(srcPath, archivedPath);
    fs.rmSync(srcPath, { force: true });
  }

  const cfg = loadWorkspaceConfig();
  writeReceipt({
    outDir: cfg.resolvedPaths.logs,
    jobId: `drive-pull-${stamp()}`,
    toolId: "drive",
    entryPath: __filename,
    inputs: [],
    outputs: imported,
    metrics: { mode, importedCount: imported.length, hashes: imported.map((p) => sha256File(p)) },
  });
  console.log(`[drive pull-inbox] Pulled ${imported.length} item(s) -> ${destDir}`);
}

function walkArtFiles(absDir, relPrefix) {
  const found = [];
  if (!fs.existsSync(absDir)) return found;
  for (const entry of fs.readdirSync(absDir, { withFileTypes: true })) {
    const abs = path.join(absDir, entry.name);
    const rel = path.posix.join(relPrefix, entry.name);
    if (entry.isDirectory()) {
      found.push(...walkArtFiles(abs, rel));
    } else if (entry.isFile()) {
      if (NSFW_PATH_GUARD.test(abs)) continue;
      found.push({ abs, rel });
    }
  }
  return found;
}

function cmdSyncArt() {
  const { root, mode } = resolveActiveHubRoot();
  const vaultRoot = path.join(root, "05_art_vault");
  fs.mkdirSync(vaultRoot, { recursive: true });

  const artDirs = ["characters", "game", "scenes", "items"];
  const candidates = [];
  for (const sub of artDirs) {
    candidates.push(...walkArtFiles(path.join(WORKSPACE_ROOT, "public", sub), sub));
  }

  let copied = 0;
  let skipped = 0;
  const syncedOutputs = [];
  for (const item of candidates) {
    const dest = path.join(vaultRoot, item.rel);
    const srcStat = fs.statSync(item.abs);
    if (fs.existsSync(dest)) {
      const dstStat = fs.statSync(dest);
      if (dstStat.size === srcStat.size && Math.abs(dstStat.mtimeMs - srcStat.mtimeMs) < 2000) {
        skipped++;
        continue;
      }
    }
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(item.abs, dest);
    try {
      fs.utimesSync(dest, srcStat.atime, srcStat.mtime);
    } catch {
      // Ignore utimes restriction on virtual Drive mounts
    }
    copied++;
    syncedOutputs.push(dest);
  }

  const cfg = loadWorkspaceConfig();
  writeReceipt({
    outDir: cfg.resolvedPaths.logs,
    jobId: `drive-sync-art-${stamp()}`,
    toolId: "drive",
    entryPath: __filename,
    inputs: candidates.map((c) => c.abs),
    outputs: syncedOutputs,
    metrics: { mode, totalScanned: candidates.length, copied, skipped, vaultRoot },
  });
  console.log(`[drive sync-art] Scanned ${candidates.length} file(s): ${copied} copied/updated, ${skipped} unchanged -> ${vaultRoot}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)) {
  const [, , action, ...rest] = process.argv;
  const flags = parseFlags(rest);

  switch (action) {
    case "bind":
      cmdBind(flags);
      break;
    case "status":
      cmdStatus();
      break;
    case "push-review":
      cmdPushReview(flags);
      break;
    case "clean-smoke":
      cmdCleanSmoke(flags);
      break;
    case "pack-gemini":
      cmdPackGemini(flags);
      break;
    case "pull-inbox":
      cmdPullInbox(flags);
      break;
    case "sync-art":
      cmdSyncArt();
      break;
    default:
      console.log("Usage: npm run tool -- drive <bind|status|push-review|clean-smoke|pack-gemini|pull-inbox|sync-art> [options]");
      break;
  }
}

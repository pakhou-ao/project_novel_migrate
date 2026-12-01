import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  WORKSPACE_ROOT,
  loadManifest,
  loadWorkspaceConfig,
  parseEnvFile,
} from "../lib/config.mjs";
import { sha256File, verifyReceipt } from "../lib/receipt.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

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

function copyDirClean(src, dest) {
  fs.rmSync(dest, { recursive: true, force: true });
  if (!fs.existsSync(src)) {
    fs.mkdirSync(dest, { recursive: true });
    return;
  }
  fs.cpSync(src, dest, { recursive: true });
}

function resolveDshBinary(cfg) {
  const configured = cfg.dsh?.command || "dsh.cmd";
  if (fs.existsSync(configured)) return configured;
  const appDataBin = process.env.APPDATA
    ? path.join(process.env.APPDATA, "npm", "dsh.cmd")
    : null;
  if (appDataBin && fs.existsSync(appDataBin)) return appDataBin;
  return configured;
}

function cmdResync(cfg) {
  const dshRoot = cfg.resolvedPaths.dshWorkspace;
  fs.mkdirSync(dshRoot, { recursive: true });

  // 1. Clear ephemeral job folders inside DSH workspace
  for (const sub of ["inbox", "work", "outbox"]) {
    const p = path.join(dshRoot, sub);
    fs.rmSync(p, { recursive: true, force: true });
    fs.mkdirSync(p, { recursive: true });
  }

  // 2. Fresh one-way sync of workspace.config.json, registry/, and tools/
  fs.copyFileSync(
    path.join(WORKSPACE_ROOT, "workspace.config.json"),
    path.join(dshRoot, "workspace.config.json")
  );
  copyDirClean(cfg.resolvedPaths.registry, path.join(dshRoot, "registry"));
  copyDirClean(cfg.resolvedPaths.tools, path.join(dshRoot, "tools"));

  // 3. Write DSH-specific AGENTS.md
  fs.copyFileSync(
    path.join(__dirname, "dsh-agents.md"),
    path.join(dshRoot, "AGENTS.md")
  );

  // 4. Write minimal scoped .env (NSFW/Gen keys only)
  const mainEnv = parseEnvFile(path.join(WORKSPACE_ROOT, ".env"));
  const allowed = cfg.dsh?.allowedEnvKeys || [];
  const scopedLines = allowed
    .filter((k) => Boolean(mainEnv[k]))
    .map((k) => `${k}=${mainEnv[k]}`);
  fs.writeFileSync(path.join(dshRoot, ".env"), scopedLines.join("\n") + "\n", "utf8");

  console.log(`[dsh resync] Cleanly synced tools/, registry/, AGENTS.md, and ${scopedLines.length} scoped env keys -> ${dshRoot}`);
}

function checkToolsUntampered(dshRoot) {
  const manifest = loadManifest(WORKSPACE_ROOT);
  const issues = [];
  for (const u of manifest.utilities) {
    const dshToolFile = path.join(dshRoot, u.entry);
    if (!fs.existsSync(dshToolFile)) {
      issues.push(`Missing synced tool inside DSH workspace: ${u.entry}`);
    } else if (sha256File(dshToolFile) !== u.sha256) {
      issues.push(`Tampered tool detected inside DSH workspace: ${u.entry}`);
    }
  }
  return issues;
}

function checkNdjsonTrace(tracePath, requiredEntry) {
  if (!fs.existsSync(tracePath)) {
    return [`Missing execution trace log: ${tracePath}`];
  }
  const raw = fs.readFileSync(tracePath, "utf8");
  const normEntry = requiredEntry.replace(/\\/g, "/");
  const baseName = path.basename(normEntry);
  if (!raw.includes(normEntry) && !raw.includes(baseName)) {
    return [`Execution trace does not show invocation of '${normEntry}'`];
  }
  return [];
}

function cmdRun(cfg, flags) {
  const jobSpecPath = flags.job;
  const requiredToolId = flags["require-tool"];
  if (!jobSpecPath || !requiredToolId) {
    console.error("Usage: npm run tool -- dsh run --job <job.json> --require-tool <toolId>");
    process.exitCode = 1;
    return;
  }

  const manifest = loadManifest(WORKSPACE_ROOT);
  const util = manifest.utilities.find((u) => u.id === requiredToolId);
  if (!util) {
    console.error(`Required tool '${requiredToolId}' is not registered in tools/manifest.json`);
    process.exitCode = 1;
    return;
  }

  const spec = JSON.parse(fs.readFileSync(path.resolve(WORKSPACE_ROOT, jobSpecPath), "utf8"));
  const jobId = spec.jobId || `job-${Date.now()}`;
  const dshRoot = cfg.resolvedPaths.dshWorkspace;
  const inboxDir = path.join(dshRoot, "inbox", jobId);
  const outboxDir = path.join(dshRoot, "outbox", jobId);
  fs.mkdirSync(inboxDir, { recursive: true });
  fs.mkdirSync(outboxDir, { recursive: true });

  const enrichedSpec = { ...spec, jobId, requiredToolId, requiredEntry: util.entry };
  fs.writeFileSync(path.join(inboxDir, "job.json"), JSON.stringify(enrichedSpec, null, 2) + "\n", "utf8");

  const prompt =
    spec.prompt ||
    `Read ./inbox/${jobId}/job.json and execute registered tool '${requiredToolId}' (${util.entry}). Write all deliverables and receipt.json to ./outbox/${jobId}/ without modifying ./tools/.`;

  const dshBin = resolveDshBinary(cfg);
  fs.mkdirSync(cfg.resolvedPaths.logs, { recursive: true });
  const tracePath = path.join(cfg.resolvedPaths.logs, `dsh-${jobId}.ndjson`);

  console.log(`[dsh run] Dispatching headless job '${jobId}' (tool: ${requiredToolId}) in ${dshRoot}...`);
  const res = spawnSync(
    "cmd.exe",
    [
      "/c",
      dshBin,
      "--profile",
      "headless",
      "--permission-mode",
      "workspace-write",
      "--approval-policy",
      "never",
      "--json",
      prompt,
    ],
    { cwd: dshRoot, encoding: "utf8", maxBuffer: 50 * 1024 * 1024 }
  );

  fs.writeFileSync(tracePath, (res.stdout || "") + (res.stderr ? `\n# STDERR\n${res.stderr}` : ""), "utf8");
  console.log(`[dsh run] Trace saved to ${tracePath} (exit: ${res.status})`);
  process.exitCode = res.status ?? 1;
}

function cmdCheck(cfg, flags) {
  const jobId = flags.job;
  const requiredToolId = flags["require-tool"];
  if (!jobId) {
    console.error("Usage: npm run tool -- dsh check --job <jobId> [--require-tool <toolId>]");
    process.exitCode = 1;
    return { valid: false };
  }

  const dshRoot = cfg.resolvedPaths.dshWorkspace;
  const manifest = loadManifest(WORKSPACE_ROOT);
  const issues = [...checkToolsUntampered(dshRoot)];

  const receiptPath = path.join(dshRoot, "outbox", jobId, "receipt.json");
  const receiptCheck = verifyReceipt(receiptPath, {
    expectedToolId: requiredToolId,
    rootDir: WORKSPACE_ROOT,
  });
  issues.push(...receiptCheck.issues);

  const targetToolId = requiredToolId || receiptCheck.receipt?.toolId;
  const util = manifest.utilities.find((u) => u.id === targetToolId);
  if (util) {
    const tracePath = path.join(cfg.resolvedPaths.logs, `dsh-${jobId}.ndjson`);
    issues.push(...checkNdjsonTrace(tracePath, util.entry));
  }

  if (issues.length) {
    console.error(`[dsh check] FAILED for job '${jobId}':`);
    for (const issue of issues) console.error(`  - ${issue}`);
    process.exitCode = 1;
    return { valid: false, issues };
  }

  console.log(`[dsh check] PASSED for job '${jobId}' (tool '${targetToolId}' verified, tools/ untampered, receipt valid).`);
  return { valid: true, receipt: receiptCheck.receipt };
}

function cmdPromote(cfg, flags) {
  const { job: jobId, dest } = flags;
  if (!jobId || !dest) {
    console.error("Usage: npm run tool -- dsh promote --job <jobId> --dest <relativeDestPath>");
    process.exitCode = 1;
    return;
  }
  const check = cmdCheck(cfg, flags);
  if (!check.valid) return;

  const srcOutbox = path.join(cfg.resolvedPaths.dshWorkspace, "outbox", jobId);
  const absDest = path.resolve(WORKSPACE_ROOT, dest);
  fs.mkdirSync(absDest, { recursive: true });
  fs.cpSync(srcOutbox, absDest, { recursive: true });
  console.log(`[dsh promote] Transferred verified deliverables from '${jobId}' -> ${absDest}`);
}

const cfg = loadWorkspaceConfig();
const [, , action, ...rest] = process.argv;
const flags = parseFlags(rest);

switch (action) {
  case "resync":
    cmdResync(cfg);
    break;
  case "run":
    cmdRun(cfg, flags);
    break;
  case "check":
    cmdCheck(cfg, flags);
    break;
  case "promote":
    cmdPromote(cfg, flags);
    break;
  default:
    console.log("Usage: npm run tool -- dsh <resync|run|check|promote> [options]");
    break;
}

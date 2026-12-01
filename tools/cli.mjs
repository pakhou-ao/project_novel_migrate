import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import {
  WORKSPACE_ROOT,
  loadManifest,
  loadWorkspaceConfig,
   parseEnvFile,
  saveManifest,
} from "./lib/config.mjs";
import { sha256File } from "./lib/receipt.mjs";

function parseFlags(argv) {
  const flags = {};
  const positional = [];
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith("--")) {
      const eq = arg.indexOf("=");
      if (eq !== -1) {
        flags[arg.slice(2, eq)] = arg.slice(eq + 1);
      } else if (i + 1 < argv.length && !argv[i + 1].startsWith("--")) {
        flags[arg.slice(2)] = argv[++i];
      } else {
        flags[arg.slice(2)] = true;
      }
    } else {
      positional.push(arg);
    }
  }
  return { flags, positional };
}

function walkScripts(dirPath, ignoreDirs = new Set()) {
  const found = [];
  if (!fs.existsSync(dirPath)) return found;
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      if (ignoreDirs.has(entry.name) || entry.name.startsWith(".")) continue;
      found.push(...walkScripts(full, ignoreDirs));
    } else if (/\.(py|mjs|js|ps1|cmd)$/i.test(entry.name)) {
      found.push(full);
    }
  }
  return found;
}

function cmdList() {
  const manifest = loadManifest();
  if (!manifest.utilities.length) {
    console.log("No Shared Utilities registered in tools/manifest.json.");
    return;
  }
  console.log("=== Registered Shared Utilities (tools/manifest.json) ===");
  for (const u of manifest.utilities) {
    console.log(`- [${u.id}] (${u.category}) -> ${u.entry}`);
    console.log(`  Desc : ${u.description}`);
    if (u.usage) console.log(`  Usage: ${u.usage}`);
  }
}

function cmdRegister(argv) {
  const { flags } = parseFlags(argv);
  const { id, category, entry, desc, usage = "" } = flags;
  if (!id || !category || !entry || !desc) {
    console.error(
      "Usage: npm run tool -- register --id <id> --category <cat> --entry <tools/...> --desc <text> [--usage <example>]"
    );
    process.exitCode = 1;
    return;
  }
  const relEntry = entry.replace(/\\/g, "/");
  const absEntry = path.resolve(WORKSPACE_ROOT, relEntry);
  if (!fs.existsSync(absEntry)) {
    console.error(`Entry file does not exist: ${relEntry}`);
    process.exitCode = 1;
    return;
  }
  const manifest = loadManifest();
  const record = {
    id,
    category,
    entry: relEntry,
    description: desc,
    usage,
    sha256: sha256File(absEntry),
    updatedAt: new Date().toISOString(),
  };
  const idx = manifest.utilities.findIndex((u) => u.id === id);
  if (idx >= 0) {
    manifest.utilities[idx] = record;
  } else {
    manifest.utilities.push(record);
  }
  saveManifest(manifest);
  console.log(`Registered Shared Utility '${id}' (${record.sha256.slice(0, 12)}...)`);
}

function cmdSyncHashes() {
  const manifest = loadManifest();
  let updated = 0;
  for (const u of manifest.utilities) {
    const abs = path.resolve(WORKSPACE_ROOT, u.entry);
    if (fs.existsSync(abs)) {
      const nextHash = sha256File(abs);
      if (nextHash !== u.sha256) {
        u.sha256 = nextHash;
        u.updatedAt = new Date().toISOString();
        updated++;
      }
    }
  }
  saveManifest(manifest);
  console.log(`Manifest hashes refreshed (${updated} updated).`);
}

function cmdStatus() {
  const cfg = loadWorkspaceConfig();
  const manifest = loadManifest();
  const envPath = path.join(WORKSPACE_ROOT, ".env");
  const envKeys = Object.keys(parseEnvFile(envPath));

  console.log("=== Workspace Status Overview (Advisory / Non-Blocking) ===");
  console.log(`Workspace Root : ${WORKSPACE_ROOT}`);
  console.log(`.env Keys      : ${envKeys.length ? envKeys.join(", ") : "(none)"}`);
  console.log(`Drive Hub      : ${cfg.paths.driveHub || "(pending configuration in Step 1.4)"}`);
  console.log(`DSH Workspace  : ${cfg.resolvedPaths.dshWorkspace} (exists: ${fs.existsSync(cfg.resolvedPaths.dshWorkspace)})`);

  let staleHashes = 0;
  for (const u of manifest.utilities) {
    const abs = path.resolve(WORKSPACE_ROOT, u.entry);
    if (!fs.existsSync(abs) || sha256File(abs) !== u.sha256) staleHashes++;
  }
  console.log(
    `Shared Tools   : ${manifest.utilities.length} registered (${staleHashes ? `${staleHashes} hash out-of-date -> run 'tool sync-hashes'` : "all hashes verified"})`
  );

  // Check sandbox topics
  const sandboxDir = cfg.resolvedPaths.sandbox;
  const topics = fs.existsSync(sandboxDir)
    ? fs.readdirSync(sandboxDir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name)
    : [];
  console.log(`Sandbox Topics : ${topics.length ? topics.join(", ") : "(clean)"}`);

  // Check for unregistered scripts outside sandbox/ and tools/lib/
  const registeredSet = new Set(
    manifest.utilities.map((u) => path.resolve(WORKSPACE_ROOT, u.entry))
  );
  registeredSet.add(path.resolve(WORKSPACE_ROOT, "tools/cli.mjs"));
  const ignoreDirs = new Set(["node_modules", "sandbox", "dist", "logs", "src", "public"]);
  const allScripts = walkScripts(WORKSPACE_ROOT, ignoreDirs).filter((p) => {
    const rel = path.relative(WORKSPACE_ROOT, p).replace(/\\/g, "/");
    return !rel.startsWith("tools/lib/") && rel !== "vite.config.js";
  });
  const unregistered = allScripts.filter((p) => !registeredSet.has(path.resolve(p)));
  if (unregistered.length) {
    console.log("Advisory Note  : Unregistered scripts detected outside sandbox/:");
    for (const p of unregistered) {
      console.log(`  - ${path.relative(WORKSPACE_ROOT, p).replace(/\\/g, "/")}`);
    }
  } else {
    console.log("Script Hygiene : Clean (zero loose/unregistered scripts)");
  }
}

function dispatchUtility(toolId, forwardArgs) {
  const manifest = loadManifest();
  const util = manifest.utilities.find((u) => u.id === toolId);
  if (!util) {
    console.error(`Unknown command or toolId '${toolId}'. Run 'npm run tool -- list' to inspect registered utilities.`);
    process.exitCode = 1;
    return;
  }
  const absEntry = path.resolve(WORKSPACE_ROOT, util.entry);
  const isPython = absEntry.endsWith(".py");
  const runner = isPython ? "python" : process.execPath;
  const res = spawnSync(runner, [absEntry, ...forwardArgs], {
    cwd: WORKSPACE_ROOT,
    stdio: "inherit",
  });
  process.exitCode = res.status ?? 1;
}

const [, , subcmd, ...rest] = process.argv;
switch (subcmd) {
  case undefined:
  case "help":
  case "--help":
    console.log("Usage: npm run tool -- <list|status|register|sync-hashes|tool-id> [args...]");
    cmdList();
    break;
  case "list":
    cmdList();
    break;
  case "register":
    cmdRegister(rest);
    break;
  case "sync-hashes":
    cmdSyncHashes();
    break;
  case "status":
    cmdStatus();
    break;
  default:
    dispatchUtility(subcmd, rest);
    break;
}

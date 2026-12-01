import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const WORKSPACE_ROOT = path.resolve(__dirname, "../..");

export function loadWorkspaceConfig(rootDir = WORKSPACE_ROOT) {
  const cfgPath = path.join(rootDir, "workspace.config.json");
  const raw = JSON.parse(fs.readFileSync(cfgPath, "utf8"));
  const resolvedPaths = {};
  for (const [key, val] of Object.entries(raw.paths || {})) {
    resolvedPaths[key] = val ? path.resolve(rootDir, val) : null;
  }
  return { ...raw, rootDir, resolvedPaths };
}

export function parseEnvFile(envPath) {
  const env = {};
  if (!fs.existsSync(envPath)) return env;
  const content = fs.readFileSync(envPath, "utf8");
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let val = trimmed.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    env[key] = val;
  }
  return env;
}

export function loadManifest(rootDir = WORKSPACE_ROOT) {
  const manifestPath = path.join(rootDir, "tools", "manifest.json");
  if (!fs.existsSync(manifestPath)) {
    return { version: 1, utilities: [] };
  }
  return JSON.parse(fs.readFileSync(manifestPath, "utf8"));
}

export function saveManifest(manifest, rootDir = WORKSPACE_ROOT) {
  const manifestPath = path.join(rootDir, "tools", "manifest.json");
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + "\n", "utf8");
}

export function loadCharactersRegistry(rootDir = WORKSPACE_ROOT) {
  const cfg = loadWorkspaceConfig(rootDir);
  const p = path.join(cfg.resolvedPaths.registry, "characters.json");
  return JSON.parse(fs.readFileSync(p, "utf8"));
}

export function loadVenuesRegistry(rootDir = WORKSPACE_ROOT) {
  const cfg = loadWorkspaceConfig(rootDir);
  const p = path.join(cfg.resolvedPaths.registry, "venues.json");
  return JSON.parse(fs.readFileSync(p, "utf8"));
}

export function loadGameplayConfig(rootDir = WORKSPACE_ROOT) {
  const cfg = loadWorkspaceConfig(rootDir);
  const p = path.join(cfg.resolvedPaths.registry, "gameplay-config.json");
  return JSON.parse(fs.readFileSync(p, "utf8"));
}



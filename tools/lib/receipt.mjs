import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { WORKSPACE_ROOT, loadManifest } from "./config.mjs";

export function sha256File(filePath) {
  const buf = fs.readFileSync(filePath);
  return crypto.createHash("sha256").update(buf).digest("hex");
}

export function writeReceipt({
  outDir,
  jobId,
  toolId,
  entryPath,
  inputs = [],
  outputs = [],
  metrics = {},
  status = "ok",
}) {
  fs.mkdirSync(outDir, { recursive: true });
  const receipt = {
    schemaVersion: 1,
    jobId,
    toolId,
    toolSha256: sha256File(entryPath),
    createdAt: new Date().toISOString(),
    status,
    inputs: inputs.map((p) => ({
      path: path.basename(p),
      sha256: fs.existsSync(p) ? sha256File(p) : null,
    })),
    outputs: outputs.map((p) => ({
      path: path.relative(outDir, p).replace(/\\/g, "/"),
      sha256: fs.existsSync(p) ? sha256File(p) : null,
    })),
    metrics,
  };
  const receiptPath = path.join(outDir, "receipt.json");
  fs.writeFileSync(receiptPath, JSON.stringify(receipt, null, 2) + "\n", "utf8");
  return { receiptPath, receipt };
}

export function verifyReceipt(receiptPath, { expectedToolId, rootDir = WORKSPACE_ROOT } = {}) {
  const issues = [];
  if (!fs.existsSync(receiptPath)) {
    return { valid: false, issues: [`Missing receipt.json at ${receiptPath}`], receipt: null };
  }
  const receipt = JSON.parse(fs.readFileSync(receiptPath, "utf8"));
  const manifest = loadManifest(rootDir);
  const util = manifest.utilities.find((u) => u.id === receipt.toolId);

  if (expectedToolId && receipt.toolId !== expectedToolId) {
    issues.push(`Expected toolId '${expectedToolId}', got '${receipt.toolId}'`);
  }
  if (!util) {
    issues.push(`Tool '${receipt.toolId}' is not registered in tools/manifest.json`);
  } else if (util.sha256 !== receipt.toolSha256) {
    issues.push(`Tool SHA-256 mismatch for '${receipt.toolId}' (expected ${util.sha256}, got ${receipt.toolSha256})`);
  }
  if (receipt.status !== "ok") {
    issues.push(`Receipt status is '${receipt.status}' (expected 'ok')`);
  }

  const outDir = path.dirname(receiptPath);
  for (const out of receipt.outputs || []) {
    const target = path.resolve(outDir, out.path);
    if (!fs.existsSync(target)) {
      issues.push(`Declared output missing: ${out.path}`);
    } else if (out.sha256 && sha256File(target) !== out.sha256) {
      issues.push(`Output SHA-256 tampered/mismatch: ${out.path}`);
    }
  }

  return { valid: issues.length === 0, issues, receipt };
}

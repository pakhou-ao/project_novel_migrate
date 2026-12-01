/**
 * Declarative AES-256-GCM asset packer & verifier (compatible with [16B salt][12B iv][ciphertext][16B authTag]).
 * Zero hardcoded character lists, zero hardcoded paths, zero inline content strings.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { WORKSPACE_ROOT, parseEnvFile } from "../lib/config.mjs";
import { writeReceipt } from "../lib/receipt.mjs";

const __filename = fileURLToPath(import.meta.url);
const PBKDF2_ITERATIONS = 100000;
const KEY_BYTES = 32;
const SALT_BYTES = 16;
const IV_BYTES = 12;
const TAG_BYTES = 16;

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

function loadVaultKey(customKeyVar = "NAGI_VAULT_KEY") {
  if (process.env[customKeyVar]) return process.env[customKeyVar].trim();
  const env = parseEnvFile(path.join(WORKSPACE_ROOT, ".env"));
  if (env[customKeyVar]) return env[customKeyVar].trim();
  throw new Error(`Missing encryption key '${customKeyVar}' in environment or .env`);
}

export function encryptVaultBuffer(plainBuf, password, salt = crypto.randomBytes(SALT_BYTES)) {
  const iv = crypto.randomBytes(IV_BYTES);
  const key = crypto.pbkdf2Sync(password, salt, PBKDF2_ITERATIONS, KEY_BYTES, "sha256");
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const enc = Buffer.concat([cipher.update(plainBuf), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([salt, iv, enc, tag]);
}

export function decryptVaultBuffer(packedBuf, password) {
  if (packedBuf.length < SALT_BYTES + IV_BYTES + TAG_BYTES) {
    throw new Error("Vault binary buffer too short");
  }
  const salt = packedBuf.subarray(0, SALT_BYTES);
  const iv = packedBuf.subarray(SALT_BYTES, SALT_BYTES + IV_BYTES);
  const tag = packedBuf.subarray(packedBuf.length - TAG_BYTES);
  const ciphertext = packedBuf.subarray(SALT_BYTES + IV_BYTES, packedBuf.length - TAG_BYTES);
  const key = crypto.pbkdf2Sync(password, salt, PBKDF2_ITERATIONS, KEY_BYTES, "sha256");
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

function runSelfTest() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "nagi-vault-test-"));
  try {
    const sample = Buffer.from("nagi-vault-aes-256-gcm-roundtrip-ok", "utf8");
    const testKey = "unit-test-preview-key-2026";
    const packed = encryptVaultBuffer(sample, testKey);
    const binPath = path.join(tmpDir, "sample.bin");
    fs.writeFileSync(binPath, packed);

    const restored = decryptVaultBuffer(fs.readFileSync(binPath), testKey);
    if (!restored.equals(sample)) {
      throw new Error("Roundtrip payload mismatch");
    }

    // Tamper check
    const tampered = Buffer.from(packed);
    tampered[tampered.length - 1] ^= 0xff;
    let rejected = false;
    try {
      decryptVaultBuffer(tampered, testKey);
    } catch {
      rejected = true;
    }
    if (!rejected) throw new Error("GCM authTag failed to reject tampered payload");

    console.log(`[vault-pack --self-test] PASS (wire size=${packed.length}B, GCM auth verified).`);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

function cmdPackManifest(flags) {
  if (!flags.manifest || !flags["out-dir"]) {
    console.error("Usage: npm run tool -- vault-pack --manifest <vault-manifest.json> --out-dir <dir>");
    process.exitCode = 1;
    return;
  }
  const manifestPath = path.resolve(WORKSPACE_ROOT, flags.manifest);
  const outDir = path.resolve(WORKSPACE_ROOT, flags["out-dir"]);
  const password = loadVaultKey(flags["key-var"] || "NAGI_VAULT_KEY");
  const spec = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  const entries = spec.entries || [];

  fs.mkdirSync(outDir, { recursive: true });
  const sharedSalt = crypto.randomBytes(SALT_BYTES);
  const inputs = [manifestPath];
  const outputs = [];

  for (const item of entries) {
    const srcAbs = path.resolve(path.dirname(manifestPath), item.src);
    const destAbs = path.join(outDir, item.outName);
    const plain = fs.readFileSync(srcAbs);
    const packed = encryptVaultBuffer(plain, password, sharedSalt);
    fs.writeFileSync(destAbs, packed);
    inputs.push(srcAbs);
    outputs.push(destAbs);
    console.log(`[vault-pack] Packed ${item.outName} (${packed.length} bytes)`);
  }

  writeReceipt({
    outDir,
    jobId: `vault-pack-${Date.now()}`,
    toolId: "vault-pack",
    entryPath: __filename,
    inputs,
    outputs,
    metrics: { packedCount: outputs.length },
  });
}

function cmdVerifyBin(flags) {
  const target = path.resolve(WORKSPACE_ROOT, flags.verify);
  const password = loadVaultKey(flags["key-var"] || "NAGI_VAULT_KEY");
  const plain = decryptVaultBuffer(fs.readFileSync(target), password);
  console.log(`[vault-pack --verify] OK -> ${path.basename(target)} decrypted cleanly (${plain.length} plaintext bytes).`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)) {
  const flags = parseFlags(process.argv.slice(2));
  if (flags["self-test"]) {
    runSelfTest();
  } else if (flags.verify) {
    cmdVerifyBin(flags);
  } else if (flags.manifest) {
    cmdPackManifest(flags);
  } else {
    console.log("Usage: npm run tool -- vault-pack <--manifest <json> --out-dir <dir> | --verify <bin> | --self-test>");
  }
}

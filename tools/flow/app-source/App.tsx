import React, { useCallback, useMemo, useRef, useState } from 'react';
import { Flow } from 'flow-sdk';

// ============================================================================
// 1. Minimal Universal V2 Schema (JSON-Driven — Never Needs App Edits Again)
// ============================================================================

export type FlowAspectRatio = '1:1' | '3:4' | '4:3' | '2:3' | '3:2' | '9:16' | '16:9';

export const VALID_ASPECT_RATIOS: ReadonlySet<string> = new Set<FlowAspectRatio>([
  '1:1',
  '3:4',
  '4:3',
  '2:3',
  '3:2',
  '9:16',
  '16:9',
]);

export interface FlowJobSpec {
  id: string;
  outFile: string;
  aspectRatio: FlowAspectRatio;
  prompt: string;
  refs?: string[]; // Ordered [Image 1, Image 2, ...]: either "filename.png" or "@job:<upstreamId>"
  meta?: Record<string, unknown>;
}

export interface FlowBatchSettings {
  delayMs?: number;    // Default: 1800ms between jobs
  maxRetries?: number; // Default: 2 retries after initial attempt (total 3 tries)
}

export interface FlowBatchV2 {
  format: 'nagi_flow_batch_v2';
  batchId: string;
  targetLocalDir: string;
  settings?: FlowBatchSettings;
  jobs: FlowJobSpec[];
}

export type JobRunStatus = 'PENDING' | 'RUNNING' | 'DONE' | 'FAILED' | 'SKIPPED_UPSTREAM';

export interface SucceededExportItem {
  id: string;
  outFile: string;
  aspectRatio: FlowAspectRatio;
  prompt: string;
  refs: string[];
  mimeType: string;
  base64: string;
  meta?: Record<string, unknown>;
}

export interface FailedExportItem {
  id: string;
  outFile: string;
  status: 'FAILED' | 'SKIPPED_UPSTREAM';
  reason: string;
  attempts: number;
  blockedBy?: string;
}

export interface FlowExportPayloadV2 {
  format: 'nagi_flow_export_v2';
  batchId: string;
  targetLocalDir: string;
  partIndex: number;
  totalParts: number;
  exportedAt: string;
  summary: {
    totalJobs: number;
    succeededCount: number;
    failedCount: number;
    skippedCount: number;
  };
  succeeded: SucceededExportItem[];
  failures: FailedExportItem[];
}

export interface InMemoryRefFile {
  relPath: string;
  filename: string;
  mimeType: string;
  base64: string;
  mediaId?: string;
}

// ============================================================================
// 2. Flow Host SDK Bridge (Single Adapter Point for /workspace/ Environment)
// ============================================================================

export interface FlowRuntimeAdapter {
  uploadMedia: (params: { base64: string; mimeType: string; filename: string }) => Promise<string>;
  generateImage: (params: {
    prompt: string;
    aspectRatio: FlowAspectRatio;
    referenceImageMediaIds?: string[];
  }) => Promise<{ base64: string; mimeType?: string; mediaId?: string }>;
  sleep: (ms: number) => Promise<void>;
}

const defaultFlowAdapter: FlowRuntimeAdapter = {
  async uploadMedia({ base64, mimeType, filename }) {
    if (typeof Flow !== 'undefined' && typeof Flow.upload === 'function') {
      const validMime = (mimeType === 'image/jpeg' || mimeType === 'video/mp4') ? mimeType : 'image/png';
      const res = await Flow.upload({
        base64,
        mimeType: validMime,
        name: filename,
      });
      return typeof res === 'string' ? res : res.mediaId;
    }
    throw new Error('Flow media upload method not bound on global Flow object.');
  },
  async generateImage({ prompt, aspectRatio, referenceImageMediaIds }) {
    const res = await Flow.generate.image({
      prompt,
      aspectRatio,
      modelDisplayName: '🍌 Nano Banana 2.1',
      referenceImageMediaIds: referenceImageMediaIds && referenceImageMediaIds.length > 0 ? referenceImageMediaIds : undefined,
    });
    return {
      base64: res.base64 || '',
      mimeType: res.mimeType,
      mediaId: res.mediaId,
    };
  },
  sleep(ms: number) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  },
};

// ============================================================================
// 3. Pure DAG Precheck, Topological Ordering & Smart-Skip Runner
// ============================================================================

const JOB_REF_PREFIX = '@job:';

function normalizeRelPath(p: string): string {
  return p.replace(/\\/g, '/').replace(/^\.\//, '').trim();
}

export function validateAndOrderBatch(
  raw: unknown,
  availableFiles: ReadonlyMap<string, File | InMemoryRefFile>
): { batch: FlowBatchV2; orderedJobs: FlowJobSpec[]; requiredFileKeys: string[] } {
  if (!raw || typeof raw !== 'object') {
    throw new Error('batch.json root must be an object.');
  }
  const doc = raw as Partial<FlowBatchV2>;
  if (doc.format !== 'nagi_flow_batch_v2') {
    throw new Error(`Unsupported format '${String(doc.format)}' (expected 'nagi_flow_batch_v2').`);
  }
  const batchId = String(doc.batchId ?? '').trim();
  const targetLocalDir = String(doc.targetLocalDir ?? '').trim();
  if (!batchId) throw new Error("batch.json missing non-empty 'batchId'.");
  if (!targetLocalDir) throw new Error("batch.json missing non-empty 'targetLocalDir'.");
  if (!Array.isArray(doc.jobs) || doc.jobs.length === 0) {
    throw new Error("batch.json requires a non-empty 'jobs' array.");
  }

  const jobById = new Map<string, FlowJobSpec>();
  const seenOutFiles = new Set<string>();

  for (const j of doc.jobs) {
    const id = String(j?.id ?? '').trim();
    const outFile = normalizeRelPath(String(j?.outFile ?? ''));
    const aspectRatio = String(j?.aspectRatio ?? '') as FlowAspectRatio;
    const prompt = String(j?.prompt ?? '').trim();
    if (!id) throw new Error('Every job must have a non-empty string id.');
    if (jobById.has(id)) throw new Error(`Duplicate job id '${id}'.`);
    if (!outFile || outFile.startsWith('/') || outFile.includes('..')) {
      throw new Error(`Job '${id}' has invalid relative outFile '${outFile}'.`);
    }
    if (seenOutFiles.has(outFile.toLowerCase())) {
      throw new Error(`Duplicate outFile '${outFile}' across jobs.`);
    }
    seenOutFiles.add(outFile.toLowerCase());
    if (!VALID_ASPECT_RATIOS.has(aspectRatio)) {
      throw new Error(`Job '${id}' has unsupported aspectRatio '${aspectRatio}'.`);
    }
    if (!prompt) throw new Error(`Job '${id}' has an empty prompt.`);

    const refs = Array.isArray(j.refs) ? j.refs.map((r) => String(r).trim()).filter(Boolean) : [];
    jobById.set(id, { id, outFile, aspectRatio, prompt, refs, meta: j.meta });
  }

  const inDegree = new Map<string, number>();
  const dependents = new Map<string, string[]>();
  const requiredFilesSet = new Set<string>();

  for (const id of jobById.keys()) {
    inDegree.set(id, 0);
    dependents.set(id, []);
  }

  for (const job of jobById.values()) {
    const uniqueUpstream = new Set<string>();
    for (const ref of job.refs ?? []) {
      if (ref.startsWith(JOB_REF_PREFIX)) {
        const upId = ref.slice(JOB_REF_PREFIX.length).trim();
        if (!jobById.has(upId)) {
          throw new Error(`Job '${job.id}' references unknown upstream job '${ref}'.`);
        }
        if (upId === job.id) {
          throw new Error(`Job '${job.id}' cannot depend on itself.`);
        }
        uniqueUpstream.add(upId);
      } else {
        const key = normalizeRelPath(ref);
        if (!availableFiles.has(key)) {
          throw new Error(`Job '${job.id}' references missing file '${key}' in uploaded folder.`);
        }
        requiredFilesSet.add(key);
      }
    }
    inDegree.set(job.id, uniqueUpstream.size);
    for (const upId of uniqueUpstream) {
      dependents.get(upId)!.push(job.id);
    }
  }

  // Deterministic Kahn topological sort preserving original declaration order
  const orderIndex = new Map<string, number>();
  Array.from(jobById.keys()).forEach((id, idx) => orderIndex.set(id, idx));

  const ready: string[] = Array.from(jobById.keys()).filter((id) => inDegree.get(id) === 0);
  const orderedJobs: FlowJobSpec[] = [];

  while (ready.length > 0) {
    ready.sort((a, b) => (orderIndex.get(a) ?? 0) - (orderIndex.get(b) ?? 0));
    const curId = ready.shift()!;
    orderedJobs.push(jobById.get(curId)!);
    for (const depId of dependents.get(curId) ?? []) {
      const nextDeg = (inDegree.get(depId) ?? 1) - 1;
      inDegree.set(depId, nextDeg);
      if (nextDeg === 0) ready.push(depId);
    }
  }

  if (orderedJobs.length !== jobById.size) {
    const stuck = Array.from(jobById.keys()).filter((id) => (inDegree.get(id) ?? 0) > 0);
    throw new Error(`Dependency cycle detected among jobs: ${stuck.join(', ')}`);
  }

  return {
    batch: {
      format: 'nagi_flow_batch_v2',
      batchId,
      targetLocalDir,
      settings: doc.settings,
      jobs: orderedJobs,
    },
    orderedJobs,
    requiredFileKeys: Array.from(requiredFilesSet),
  };
}

export interface DagRunCallbacks {
  shouldStop?: () => boolean;
  onJobUpdate?: (
    jobId: string,
    patch: {
      status: JobRunStatus;
      attempts: number;
      error?: string;
      blockedBy?: string;
      previewDataUrl?: string;
    }
  ) => void;
  onProgress?: (succeeded: SucceededExportItem[], failures: FailedExportItem[]) => void;
}

export async function runFlowBatchDag(
  batch: FlowBatchV2,
  refFiles: Map<string, InMemoryRefFile>,
  adapter: FlowRuntimeAdapter = defaultFlowAdapter,
  callbacks: DagRunCallbacks = {}
): Promise<{ succeeded: SucceededExportItem[]; failures: FailedExportItem[]; stoppedEarly: boolean }> {
  const delayMs = Math.max(0, batch.settings?.delayMs ?? 1800);
  const maxRetries = Math.max(0, Math.min(5, batch.settings?.maxRetries ?? 2));

  const succeeded: SucceededExportItem[] = [];
  const failures: FailedExportItem[] = [];

  const completedOutputs = new Map<string, { base64: string; mimeType: string; mediaId?: string }>();
  const failedRootCause = new Map<string, string>(); // jobId -> root failed jobId
  let stoppedEarly = false;

  for (let idx = 0; idx < batch.jobs.length; idx++) {
    if (callbacks.shouldStop?.()) {
      stoppedEarly = true;
      break;
    }

    const job = batch.jobs[idx];
    const refs = job.refs ?? [];

    // 1. Check if any upstream @job:<id> failed or was skipped -> Smart-Skip ONLY this branch
    let blockedBy: string | undefined;
    for (const ref of refs) {
      if (ref.startsWith(JOB_REF_PREFIX)) {
        const upId = ref.slice(JOB_REF_PREFIX.length).trim();
        if (failedRootCause.has(upId)) {
          blockedBy = failedRootCause.get(upId)!;
          break;
        }
      }
    }

    if (blockedBy) {
      failedRootCause.set(job.id, blockedBy);
      const skipRec: FailedExportItem = {
        id: job.id,
        outFile: job.outFile,
        status: 'SKIPPED_UPSTREAM',
        reason: `Skipped because upstream job '${blockedBy}' failed.`,
        attempts: 0,
        blockedBy,
      };
      failures.push(skipRec);
      callbacks.onJobUpdate?.(job.id, {
        status: 'SKIPPED_UPSTREAM',
        attempts: 0,
        blockedBy,
        error: skipRec.reason,
      });
      callbacks.onProgress?.([...succeeded], [...failures]);
      continue;
    }

    // 2. Execute job with basic retry (NO fallbackPrompt mutation)
    let attempt = 0;
    let lastError = 'Unknown generation error';
    let jobDone = false;

    while (attempt <= maxRetries) {
      if (callbacks.shouldStop?.()) {
        stoppedEarly = true;
        break;
      }
      attempt++;
      callbacks.onJobUpdate?.(job.id, { status: 'RUNNING', attempts: attempt });

      try {
        // Resolve referenceImageMediaIds in exact [Image 1, Image 2...] order
        const mediaIds: string[] = [];
        for (const ref of refs) {
          if (ref.startsWith(JOB_REF_PREFIX)) {
            const upId = ref.slice(JOB_REF_PREFIX.length).trim();
            const upData = completedOutputs.get(upId);
            if (!upData) throw new Error(`Missing output in memory for upstream '${ref}'.`);
            if (!upData.mediaId) {
              upData.mediaId = await adapter.uploadMedia({
                base64: upData.base64,
                mimeType: upData.mimeType,
                filename: `${upId}.png`,
              });
            }
            mediaIds.push(upData.mediaId);
          } else {
            const key = normalizeRelPath(ref);
            const fileEntry = refFiles.get(key);
            if (!fileEntry) throw new Error(`Missing uploaded reference '${key}'.`);
            if (!fileEntry.mediaId) {
              fileEntry.mediaId = await adapter.uploadMedia({
                base64: fileEntry.base64,
                mimeType: fileEntry.mimeType,
                filename: fileEntry.filename,
              });
            }
            mediaIds.push(fileEntry.mediaId);
          }
        }

        const gen = await adapter.generateImage({
          prompt: job.prompt,
          aspectRatio: job.aspectRatio,
          referenceImageMediaIds: mediaIds.length > 0 ? mediaIds : undefined,
        });

        if (!gen || !gen.base64) {
          throw new Error('Flow returned empty image base64.');
        }

        const mimeType = gen.mimeType || 'image/png';
        completedOutputs.set(job.id, {
          base64: gen.base64,
          mimeType,
          mediaId: gen.mediaId,
        });

        const okItem: SucceededExportItem = {
          id: job.id,
          outFile: job.outFile,
          aspectRatio: job.aspectRatio,
          prompt: job.prompt,
          refs,
          mimeType,
          base64: gen.base64,
          meta: job.meta,
        };
        succeeded.push(okItem);
        callbacks.onJobUpdate?.(job.id, {
          status: 'DONE',
          attempts: attempt,
          previewDataUrl: `data:${mimeType};base64,${gen.base64}`,
        });
        callbacks.onProgress?.([...succeeded], [...failures]);
        jobDone = true;
        break;
      } catch (err) {
        lastError = err instanceof Error ? err.message : String(err);
        if (attempt <= maxRetries && !callbacks.shouldStop?.()) {
          await adapter.sleep(Math.max(1500, delayMs) * attempt);
        }
      }
    }

    if (stoppedEarly) break;

    if (!jobDone) {
      failedRootCause.set(job.id, job.id);
      const failRec: FailedExportItem = {
        id: job.id,
        outFile: job.outFile,
        status: 'FAILED',
        reason: lastError,
        attempts: attempt,
      };
      failures.push(failRec);
      callbacks.onJobUpdate?.(job.id, {
        status: 'FAILED',
        attempts: attempt,
        error: lastError,
      });
      callbacks.onProgress?.([...succeeded], [...failures]);
    }

    if (idx < batch.jobs.length - 1 && delayMs > 0 && !callbacks.shouldStop?.()) {
      await adapter.sleep(delayMs);
    }
  }

  return { succeeded, failures, stoppedEarly };
}

export function buildExportChunks(
  batch: FlowBatchV2,
  succeeded: SucceededExportItem[],
  failures: FailedExportItem[],
  maxChunkChars = 15_500_000
): string[] {
  const exportedAt = new Date().toISOString();
  const summary = {
    totalJobs: batch.jobs.length,
    succeededCount: succeeded.length,
    failedCount: failures.filter((f) => f.status === 'FAILED').length,
    skippedCount: failures.filter((f) => f.status === 'SKIPPED_UPSTREAM').length,
  };

  if (succeeded.length === 0) {
    const single: FlowExportPayloadV2 = {
      format: 'nagi_flow_export_v2',
      batchId: batch.batchId,
      targetLocalDir: batch.targetLocalDir,
      partIndex: 1,
      totalParts: 1,
      exportedAt,
      summary,
      succeeded: [],
      failures,
    };
    return [JSON.stringify(single)];
  }

  const buckets: SucceededExportItem[][] = [];
  let currentBucket: SucceededExportItem[] = [];
  let currentSize = 4096;

  for (const item of succeeded) {
    const approxLen = item.base64.length + item.prompt.length + 512;
    if (currentBucket.length > 0 && currentSize + approxLen > maxChunkChars) {
      buckets.push(currentBucket);
      currentBucket = [];
      currentSize = 4096;
    }
    currentBucket.push(item);
    currentSize += approxLen;
  }
  if (currentBucket.length > 0) buckets.push(currentBucket);

  const totalParts = buckets.length;
  return buckets.map((bucket, i) => {
    const payload: FlowExportPayloadV2 = {
      format: 'nagi_flow_export_v2',
      batchId: batch.batchId,
      targetLocalDir: batch.targetLocalDir,
      partIndex: i + 1,
      totalParts,
      exportedAt,
      summary,
      succeeded: bucket,
      // Attach full failures report on Part 1 so local flow-pull always logs & writes failure summary
      failures: i === 0 ? failures : [],
    };
    return JSON.stringify(payload);
  });
}

// ============================================================================
// 4. Browser Folder Reading Helpers (webkitdirectory + Recursive Drag & Drop)
// ============================================================================

interface FsEntry {
  isFile: boolean;
  isDirectory: boolean;
  name: string;
  fullPath: string;
}
interface FsFileEntry extends FsEntry {
  isFile: true;
  file: (ok: (f: File) => void, err?: (e: unknown) => void) => void;
}
interface FsDirReader {
  readEntries: (ok: (entries: FsEntry[]) => void, err?: (e: unknown) => void) => void;
}
interface FsDirEntry extends FsEntry {
  isDirectory: true;
  createReader: () => FsDirReader;
}

async function readDroppedEntries(dataTransfer: DataTransfer): Promise<Array<{ relPath: string; file: File }>> {
  const out: Array<{ relPath: string; file: File }> = [];

  async function walk(entry: FsEntry, prefix: string): Promise<void> {
    if (entry.isFile) {
      const f = await new Promise<File>((resolve, reject) => {
        (entry as FsFileEntry).file(resolve, reject);
      });
      out.push({ relPath: prefix ? `${prefix}/${f.name}` : f.name, file: f });
    } else if (entry.isDirectory) {
      const reader = (entry as FsDirEntry).createReader();
      // Drain in a while(true) loop because Chromium caps readEntries() at 100 items per call
      while (true) {
        const batch = await new Promise<FsEntry[]>((resolve, reject) => {
          reader.readEntries(resolve, reject);
        });
        if (!batch || batch.length === 0) break;
        const nextPrefix = prefix ? `${prefix}/${entry.name}` : entry.name;
        for (const child of batch) {
          await walk(child, nextPrefix);
        }
      }
    }
  }

  const items = Array.from(dataTransfer.items ?? []);
  const rootEntries: FsEntry[] = [];
  for (const item of items) {
    const maybeGet = (item as unknown as { webkitGetAsEntry?: () => FsEntry | null }).webkitGetAsEntry;
    if (typeof maybeGet === 'function') {
      const entry = maybeGet.call(item);
      if (entry) rootEntries.push(entry);
    }
  }

  if (rootEntries.length > 0) {
    for (const entry of rootEntries) {
      await walk(entry, '');
    }
    return out;
  }

  return Array.from(dataTransfer.files ?? []).map((f) => ({
    relPath: f.webkitRelativePath || f.name,
    file: f,
  }));
}

function fileToBase64(file: File): Promise<{ base64: string; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result ?? '');
      const comma = dataUrl.indexOf(',');
      if (comma === -1) {
        reject(new Error(`Invalid DataURL read for ${file.name}`));
        return;
      }
      const header = dataUrl.slice(0, comma);
      const mimeMatch = /^data:([^;]+);base64$/i.exec(header);
      resolve({
        base64: dataUrl.slice(comma + 1),
        mimeType: mimeMatch?.[1] || file.type || 'image/png',
      });
    };
    reader.onerror = () => reject(reader.error ?? new Error(`Failed reading ${file.name}`));
    reader.readAsDataURL(file);
  });
}

// ============================================================================
// 5. Minimal Dark UI Component
// ============================================================================

interface UiJobRow {
  spec: FlowJobSpec;
  status: JobRunStatus;
  attempts: number;
  error?: string;
  blockedBy?: string;
  previewDataUrl?: string;
}

export default function App(): React.ReactElement {
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const stopFlagRef = useRef<boolean>(false);

  const [batch, setBatch] = useState<FlowBatchV2 | null>(null);
  const [refMap, setRefMap] = useState<Map<string, InMemoryRefFile>>(new Map());
  const [rows, setRows] = useState<UiJobRow[]>([]);
  const [succeeded, setSucceeded] = useState<SucceededExportItem[]>([]);
  const [failures, setFailures] = useState<FailedExportItem[]>([]);
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [bannerMsg, setBannerMsg] = useState<{ tone: 'info' | 'ok' | 'err'; text: string } | null>(null);
  const [copiedPart, setCopiedPart] = useState<number | null>(null);

  const ingestFolderFiles = useCallback(async (rawEntries: Array<{ relPath: string; file: File }>) => {
    setBannerMsg({ tone: 'info', text: 'Validating folder and batch.json...' });
    setCopiedPart(null);

    try {
      if (rawEntries.length === 0) {
        throw new Error('No files received from folder selection.');
      }

      // Locate batch.json inside uploaded folder
      const batchEntry = rawEntries.find(
        (e) => normalizeRelPath(e.relPath).split('/').pop()?.toLowerCase() === 'batch.json'
      );
      if (!batchEntry) {
        throw new Error("Uploaded folder must contain 'batch.json'.");
      }

      const normBatchPath = normalizeRelPath(batchEntry.relPath);
      const rootSlash = normBatchPath.lastIndexOf('/');
      const rootPrefix = rootSlash >= 0 ? normBatchPath.slice(0, rootSlash + 1) : '';

      const indexedFiles = new Map<string, File>();
      for (const entry of rawEntries) {
        const norm = normalizeRelPath(entry.relPath);
        const rel = rootPrefix && norm.startsWith(rootPrefix) ? norm.slice(rootPrefix.length) : norm;
        if (rel.toLowerCase() === 'batch.json') continue;
        indexedFiles.set(rel, entry.file);
        const baseName = rel.split('/').pop()!;
        if (!indexedFiles.has(baseName)) {
          indexedFiles.set(baseName, entry.file);
        }
      }

      const batchText = await batchEntry.file.text();
      const parsedJson: unknown = JSON.parse(batchText);
      const { batch: validBatch, orderedJobs, requiredFileKeys } = validateAndOrderBatch(parsedJson, indexedFiles);

      // Load ONLY referenced image files into fresh memory (zero stale cache)
      const freshRefs = new Map<string, InMemoryRefFile>();
      for (const key of requiredFileKeys) {
        const fileObj = indexedFiles.get(key)!;
        const { base64, mimeType } = await fileToBase64(fileObj);
        freshRefs.set(key, {
          relPath: key,
          filename: fileObj.name,
          mimeType,
          base64,
        });
      }

      setBatch(validBatch);
      setRefMap(freshRefs);
      setSucceeded([]);
      setFailures([]);
      setRows(
        orderedJobs.map((spec) => ({
          spec,
          status: 'PENDING',
          attempts: 0,
        }))
      );
      setBannerMsg({
        tone: 'ok',
        text: `Loaded '${validBatch.batchId}' — ${orderedJobs.length} jobs (topologically sorted), ${freshRefs.size} reference images ready.`,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setBatch(null);
      setRefMap(new Map());
      setRows([]);
      setBannerMsg({ tone: 'err', text: `Folder check failed: ${msg}` });
    }
  }, []);

  const handleInputPick = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      // CRITICAL: Snapshot FileList synchronously BEFORE clearing e.target.value or awaiting!
      const picked = Array.from(e.target.files ?? []).map((f) => ({
        relPath: f.webkitRelativePath || f.name,
        file: f,
      }));
      e.target.value = '';
      if (picked.length > 0) {
        await ingestFolderFiles(picked);
      }
    },
    [ingestFolderFiles]
  );

  const handleDrop = useCallback(
    async (e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      if (isRunning) return;
      const dropped = await readDroppedEntries(e.dataTransfer);
      if (dropped.length > 0) {
        await ingestFolderFiles(dropped);
      }
    },
    [ingestFolderFiles, isRunning]
  );

  const handleStartQueue = useCallback(async () => {
    if (!batch || isRunning) return;
    stopFlagRef.current = false;
    setIsRunning(true);
    setCopiedPart(null);
    setSucceeded([]);
    setFailures([]);
    setRows(batch.jobs.map((spec) => ({ spec, status: 'PENDING', attempts: 0 })));
    setBannerMsg({ tone: 'info', text: `Running '${batch.batchId}'...` });

    const result = await runFlowBatchDag(batch, refMap, defaultFlowAdapter, {
      shouldStop: () => stopFlagRef.current,
      onJobUpdate: (jobId, patch) => {
        setRows((prev) =>
          prev.map((r) =>
            r.spec.id === jobId
              ? {
                  ...r,
                  status: patch.status,
                  attempts: patch.attempts,
                  error: patch.error,
                  blockedBy: patch.blockedBy,
                  previewDataUrl: patch.previewDataUrl ?? r.previewDataUrl,
                }
              : r
          )
        );
      },
      onProgress: (okList, failList) => {
        setSucceeded(okList);
        setFailures(failList);
      },
    });

    setIsRunning(false);
    const fCount = result.failures.filter((f) => f.status === 'FAILED').length;
    const sCount = result.failures.filter((f) => f.status === 'SKIPPED_UPSTREAM').length;
    if (result.stoppedEarly) {
      setBannerMsg({
        tone: 'info',
        text: `Stopped early: ${result.succeeded.length} succeeded, ${fCount} failed, ${sCount} skipped. Ready to copy export JSON.`,
      });
    } else if (fCount > 0) {
      setBannerMsg({
        tone: 'err',
        text: `Queue finished with partial failures: ${result.succeeded.length} succeeded, ${fCount} failed, ${sCount} skipped. Copy JSON includes failure report.`,
      });
    } else {
      setBannerMsg({
        tone: 'ok',
        text: `All ${result.succeeded.length} jobs completed cleanly. Click Copy Export JSON below.`,
      });
    }
  }, [batch, isRunning, refMap]);

  const exportChunks = useMemo(() => {
    if (!batch || (succeeded.length === 0 && failures.length === 0)) return [];
    return buildExportChunks(batch, succeeded, failures);
  }, [batch, succeeded, failures]);

  const handleCopyChunk = useCallback(
    async (index: number) => {
      const payload = exportChunks[index];
      if (!payload) return;
      try {
        await navigator.clipboard.writeText(payload);
        setCopiedPart(index);
        setBannerMsg({
          tone: 'ok',
          text:
            exportChunks.length === 1
              ? `Copied export JSON (${succeeded.length} images, ${failures.length} failed/skipped) to clipboard.`
              : `Copied Part ${index + 1}/${exportChunks.length} to clipboard.`,
        });
      } catch (err) {
        setBannerMsg({
          tone: 'err',
          text: `Clipboard write failed: ${err instanceof Error ? err.message : String(err)}`,
        });
      }
    },
    [exportChunks, failures.length, succeeded.length]
  );

  const webkitFolderProps = { webkitdirectory: '', directory: '' } as unknown as React.InputHTMLAttributes<HTMLInputElement>;

  return (
    <div
      style={{
        minHeight: '100vh',
        background: '#0f1115',
        color: '#f3f4f6',
        fontFamily: 'Inter, system-ui, -apple-system, sans-serif',
        padding: '24px',
        boxSizing: 'border-box',
      }}
    >
      <div style={{ maxWidth: 1120, margin: '0 auto' }}>
        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 }}>
          <div>
            <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700, letterSpacing: '-0.01em' }}>
              Nagi Flow DAG Runner <span style={{ color: '#7dd3fc', fontSize: 14 }}>v2-minimal</span>
            </h1>
            <div style={{ color: '#94a3b8', fontSize: 13, marginTop: 4 }}>
              Upload 1 folder (batch.json + refs) → Topological DAG generation → Smart-skip failures → Copy V2 JSON
            </div>
          </div>
          <input
            ref={folderInputRef}
            type="file"
            multiple
            {...webkitFolderProps}
            onChange={handleInputPick}
            style={{ display: 'none' }}
          />
          <button
            type="button"
            disabled={isRunning}
            onClick={() => folderInputRef.current?.click()}
            style={{
              background: isRunning ? '#1e293b' : '#e2e8f0',
              color: isRunning ? '#64748b' : '#0f1115',
              border: 'none',
              borderRadius: 8,
              padding: '10px 18px',
              fontSize: 14,
              fontWeight: 700,
              cursor: isRunning ? 'not-allowed' : 'pointer',
            }}
          >
            Select Job Folder
          </button>
        </div>

        {/* Dropzone */}
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={handleDrop}
          style={{
            border: '1px dashed #334155',
            borderRadius: 12,
            background: '#171a21',
            padding: '18px 20px',
            marginBottom: 16,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 16,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ fontSize: 14, color: '#cbd5e1' }}>
            {batch ? (
              <>
                <strong>Batch:</strong> <code style={{ color: '#7dd3fc' }}>{batch.batchId}</code> &nbsp;|&nbsp;{' '}
                <strong>Target:</strong> <code style={{ color: '#cbd5e1' }}>{batch.targetLocalDir}</code> &nbsp;|&nbsp;{' '}
                <strong>Refs Loaded:</strong> {refMap.size}
              </>
            ) : (
              'Drop a packed job folder here (containing batch.json and reference PNG/JPG files), or click Select Job Folder.'
            )}
          </div>

          {batch && (
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              {!isRunning ? (
                <button
                  type="button"
                  onClick={handleStartQueue}
                  style={{
                    background: '#22c55e',
                    color: '#052e16',
                    border: 'none',
                    borderRadius: 8,
                    padding: '9px 18px',
                    fontWeight: 700,
                    fontSize: 14,
                    cursor: 'pointer',
                  }}
                >
                  Run Queue ({batch.jobs.length})
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    stopFlagRef.current = true;
                  }}
                  style={{
                    background: '#ef4444',
                    color: '#ffffff',
                    border: 'none',
                    borderRadius: 8,
                    padding: '9px 18px',
                    fontWeight: 700,
                    fontSize: 14,
                    cursor: 'pointer',
                  }}
                >
                  Stop After Current
                </button>
              )}

              {exportChunks.map((_, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => handleCopyChunk(idx)}
                  style={{
                    background: copiedPart === idx ? '#1d4ed8' : '#38bdf8',
                    color: copiedPart === idx ? '#ffffff' : '#082f49',
                    border: 'none',
                    borderRadius: 8,
                    padding: '9px 16px',
                    fontWeight: 700,
                    fontSize: 14,
                    cursor: 'pointer',
                  }}
                >
                  {exportChunks.length === 1
                    ? `Copy Export JSON (${succeeded.length} ok / ${failures.length} fail)`
                    : `Copy Part ${idx + 1}/${exportChunks.length}`}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Status Banner */}
        {bannerMsg && (
          <div
            style={{
              padding: '12px 16px',
              borderRadius: 10,
              marginBottom: 16,
              fontSize: 14,
              background:
                bannerMsg.tone === 'ok' ? '#14532d' : bannerMsg.tone === 'err' ? '#7f1d1d' : '#1e293b',
              color:
                bannerMsg.tone === 'ok' ? '#bbf7d0' : bannerMsg.tone === 'err' ? '#fecaca' : '#e2e8f0',
              border: '1px solid rgba(255,255,255,0.08)',
            }}
          >
            {bannerMsg.text}
          </div>
        )}

        {/* Jobs Table */}
        {rows.length > 0 && (
          <div
            style={{
              background: '#171a21',
              border: '1px solid #2c3342',
              borderRadius: 12,
              overflow: 'hidden',
            }}
          >
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
              <thead>
                <tr style={{ background: '#1c212c', color: '#94a3b8', textAlign: 'left' }}>
                  <th style={{ padding: '10px 14px', width: 68 }}>Preview</th>
                  <th style={{ padding: '10px 14px', width: 130 }}>Status</th>
                  <th style={{ padding: '10px 14px', width: 220 }}>Job ID → outFile</th>
                  <th style={{ padding: '10px 14px', width: 72 }}>Aspect</th>
                  <th style={{ padding: '10px 14px', width: 190 }}>Refs (Ordered)</th>
                  <th style={{ padding: '10px 14px' }}>Prompt / Failure Reason</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const statusColors: Record<JobRunStatus, { bg: string; fg: string }> = {
                    PENDING: { bg: '#1e293b', fg: '#94a3b8' },
                    RUNNING: { bg: '#1e3a8a', fg: '#bfdbfe' },
                    DONE: { bg: '#14532d', fg: '#bbf7d0' },
                    FAILED: { bg: '#7f1d1d', fg: '#fecaca' },
                    SKIPPED_UPSTREAM: { bg: '#713f12', fg: '#fef08a' },
                  };
                  const badge = statusColors[row.status];
                  return (
                    <tr key={row.spec.id} style={{ borderTop: '1px solid #2c3342', verticalAlign: 'top' }}>
                      <td style={{ padding: '10px 14px' }}>
                        {row.previewDataUrl ? (
                          <img
                            src={row.previewDataUrl}
                            alt={row.spec.outFile}
                            style={{ width: 52, height: 52, objectFit: 'cover', borderRadius: 6, background: '#0f1115' }}
                          />
                        ) : (
                          <div
                            style={{
                              width: 52,
                              height: 52,
                              borderRadius: 6,
                              background: '#0f1115',
                              border: '1px solid #2c3342',
                            }}
                          />
                        )}
                      </td>
                      <td style={{ padding: '10px 14px' }}>
                        <span
                          style={{
                            display: 'inline-block',
                            padding: '3px 9px',
                            borderRadius: 999,
                            fontWeight: 700,
                            fontSize: 11,
                            background: badge.bg,
                            color: badge.fg,
                          }}
                        >
                          {row.status}
                        </span>
                        {row.attempts > 0 && (
                          <div style={{ color: '#64748b', fontSize: 11, marginTop: 4 }}>try #{row.attempts}</div>
                        )}
                      </td>
                      <td style={{ padding: '10px 14px' }}>
                        <div style={{ fontWeight: 700, color: '#f3f4f6' }}>{row.spec.id}</div>
                        <div style={{ color: '#7dd3fc', fontSize: 12, marginTop: 2 }}>{row.spec.outFile}</div>
                      </td>
                      <td style={{ padding: '10px 14px', color: '#cbd5e1', fontWeight: 600 }}>{row.spec.aspectRatio}</td>
                      <td style={{ padding: '10px 14px', color: '#94a3b8', fontSize: 12 }}>
                        {(row.spec.refs ?? []).length === 0
                          ? '—'
                          : (row.spec.refs ?? []).map((r, i) => (
                              <div key={i}>
                                {i + 1}. {r}
                              </div>
                            ))}
                      </td>
                      <td style={{ padding: '10px 14px' }}>
                        {row.error && (
                          <div
                            style={{
                              color: row.status === 'FAILED' ? '#fca5a5' : '#fde047',
                              fontWeight: 600,
                              marginBottom: 6,
                            }}
                          >
                            {row.error}
                          </div>
                        )}
                        <div
                          style={{
                            color: '#cbd5e1',
                            fontSize: 12,
                            lineHeight: 1.45,
                            maxHeight: 68,
                            overflow: 'hidden',
                          }}
                        >
                          {row.spec.prompt}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

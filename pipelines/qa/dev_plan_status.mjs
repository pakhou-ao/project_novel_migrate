#!/usr/bin/env node
/**
 * Zero-dependency Global Dev Plan & Checkbox Progress Reporter (`pipelines/qa/dev_plan_status.mjs`)
 * Parses `docs/ALPHA_DEV_PLAN_AND_DEBUG_LEDGER.md` and `README.md` to display live global progress
 * across S1-S8 Sprint Tasks, 34 Debug Alignment Items, and 31 Master Release Gates.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const ROOT = path.resolve(path.dirname(__filename), '..', '..');
const PLAN_REL = 'docs/ALPHA_DEV_PLAN_AND_DEBUG_LEDGER.md';

export function parsePlanCheckboxes(markdown) {
  const sprint = [];
  const debug34 = [];
  const gates = [];

  for (const rawLine of String(markdown || '').split(/\r?\n/)) {
    const line = rawLine.trim();
    const mSprint = line.match(/^- \[(x| )\] \*\*`\[(d\d+_[a-z0-9]+)\]` \(`([a-z0-9-]+)`\)\s+([^*]+)\*\*/i);
    if (mSprint) {
      sprint.push({
        done: mSprint[1].toLowerCase() === 'x',
        id: mSprint[2],
        lane: mSprint[3],
        title: mSprint[4].trim(),
      });
      continue;
    }
    const mDbg = line.match(/^- \[(x| )\] \*\*原 #(\d+)\*\* \(`([a-z0-9-]+)` · `(d\d+_[a-z0-9]+)`\)\s+\*\*([^*]+)\*\*/i);
    if (mDbg) {
      debug34.push({
        done: mDbg[1].toLowerCase() === 'x',
        num: Number(mDbg[2]),
        lane: mDbg[3],
        taskRef: mDbg[4],
        title: mDbg[5].trim(),
      });
      continue;
    }
    const mGate = line.match(/^- \[(x| )\] \*\*`\[(g\d+)\]`\*\*\s+(.+)$/i);
    if (mGate) {
      gates.push({
        done: mGate[1].toLowerCase() === 'x',
        id: mGate[2],
        label: mGate[3].trim(),
      });
    }
  }

  return { sprint, debug34, gates };
}

function pct(done, total) {
  if (!total) return '0%';
  return `${Math.round((done / total) * 100)}%`;
}

function runSelfTest() {
  const planPath = path.join(ROOT, PLAN_REL);
  if (!fs.existsSync(planPath)) {
    console.error(`[dev-plan-status] FAIL: Missing ${PLAN_REL}`);
    process.exit(1);
  }
  const parsed = parsePlanCheckboxes(fs.readFileSync(planPath, 'utf8'));
  if (parsed.sprint.length !== 40) {
    throw new Error(`Expected 40 S1-S8 sprint tasks, found ${parsed.sprint.length}`);
  }
  if (parsed.debug34.length !== 34) {
    throw new Error(`Expected 34 debug alignment items, found ${parsed.debug34.length}`);
  }
  if (parsed.gates.length !== 31) {
    throw new Error(`Expected 31 master release gates, found ${parsed.gates.length}`);
  }
  console.log(
    `[dev-plan-status --self-test] PASS`,
    JSON.stringify({
      sprintTasks: `${parsed.sprint.filter((x) => x.done).length}/${parsed.sprint.length}`,
      debug34: `${parsed.debug34.filter((x) => x.done).length}/${parsed.debug34.length}`,
      releaseGates: `${parsed.gates.filter((x) => x.done).length}/${parsed.gates.length}`,
    })
  );
}

function main() {
  const args = process.argv.slice(2);
  if (args.includes('--self-test')) {
    runSelfTest();
    return;
  }

  const planPath = path.join(ROOT, PLAN_REL);
  if (!fs.existsSync(planPath)) {
    console.error(`[dev-plan-status] Missing ${PLAN_REL}`);
    process.exit(1);
  }

  const { sprint, debug34, gates } = parsePlanCheckboxes(fs.readFileSync(planPath, 'utf8'));
  const sDone = sprint.filter((x) => x.done).length;
  const dDone = debug34.filter((x) => x.done).length;
  const gDone = gates.filter((x) => x.done).length;

  console.log('=== Project Nagi — Global Dev Plan & QA Tracker ===');
  console.log(`- Sprint Tasks (S1-S8): ${sDone}/${sprint.length} (${pct(sDone, sprint.length)})`);
  console.log(`- Yesterday Debug #1-#34: ${dDone}/${debug34.length} (${pct(dDone, debug34.length)})`);
  console.log(`- Master Release Gates: ${gDone}/${gates.length} (${pct(gDone, gates.length)})`);

  const lanes = ['core-ui', 'scene-3d', 'vn-story', 'art-pipeline', 'conductor'];
  const byLane = lanes.map((l) => {
    const sub = sprint.filter((t) => t.lane === l);
    const dn = sub.filter((t) => t.done).length;
    return `${l}: ${dn}/${sub.length}`;
  });
  console.log(`- By Lane: ${byLane.join(' | ')}`);
}

if (path.resolve(process.argv[1] || '') === __filename) {
  main();
}

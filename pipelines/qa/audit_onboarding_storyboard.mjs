import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { loadWorkspaceConfig } from "../../tools/lib/config.mjs";
import { writeReceipt } from "../../tools/lib/receipt.mjs";

const cfg = loadWorkspaceConfig();
const coreUrl = pathToFileURL(path.join(cfg.rootDir, "src/core/index.ts")).href;
const {
  createInitialGameState,
  dispatchGameAction,
  buildPlaytestSummaryCode,
  verifyPlaytestSummaryCode,
  isVenueOpenAt,
} = await import(coreUrl);

function loadRegistryBundle() {
  const regDir = cfg.resolvedPaths.registry;
  const readJson = (name) => JSON.parse(fs.readFileSync(path.join(regDir, name), "utf8"));
  return {
    appearance: readJson("appearance.json"),
    tags: readJson("tags.json"),
    characters: readJson("characters.json"),
    venues: readJson("venues.json"),
    gameplay: readJson("gameplay-config.json"),
  };
}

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

/**
 * Deterministic D+1..D+3 1-Click-per-Step state machine & dependency audit (`[g31]`).
 */
function runHeadlessDependencyAudit() {
  const registries = loadRegistryBundle();
  let state = createInitialGameState(registries, 20261129);
  const step = (action) => {
    const res = dispatchGameAction(state, action, registries);
    assert.equal(res.ok, true, `Action '${action.type}' failed: ${res.reason}`);
    state = res.state;
    return res;
  };

  // Step 1: 0m Corridor Switch (settle loft + switch to spa_hq)
  step({ type: "SETTLE_LOFT_AND_INSPECT_HQ" });
  step({ type: "SWITCH_HOME_SALON_CORRIDOR" });
  assert.equal(state.location.venueId, "spa_hq");
  assert((state.unlockedAchievements ?? []).includes("ach_corridor_open"));

  // Step 2: Unlock basic massage room -> asserts inaugural booking request auto-enqueues
  step({ type: "PURCHASE_ROOM_UPGRADE", upgradeId: "room_basic_massage" });
  assert.equal(state.openingPhase, "salon_open");
  assert((state.unlockedAchievements ?? []).includes("ach_first_suite"));
  const inauguralMsg = state.phoneInbox.find((m) => m.kind === "booking_request" && m.status === "pending");
  assert.ok(inauguralMsg, "Inaugural phone booking request must enqueue cleanly after first upgrade");

  // Step 3: Accept inaugural booking request
  step({ type: "MARK_PHONE_READ", messageId: inauguralMsg.messageId });
  step({ type: "ACCEPT_PHONE_BOOKING", messageId: inauguralMsg.messageId });
  const appt = state.appointments.find((a) => a.status === "scheduled");
  assert.ok(appt, "Accepting phone booking must schedule an appointment");

  // Step 4: Fast-forward to arrival window & complete first salon session
  const minsToWindow = Math.max(15, Math.floor((appt.startWorldMin - 15 - state.worldMinutes) / 15) * 15);
  if (minsToWindow > 0 && state.worldMinutes < appt.startWorldMin - 15) {
    step({ type: "WAIT_MINUTES", minutes: minsToWindow });
  }
  step({ type: "RETURN_TO_SALON_FOR_APPOINTMENT", appointmentId: appt.appointmentId });
  step({ type: "START_APPOINTMENT_SESSION", appointmentId: appt.appointmentId });
  if (state.activeSession?.npcType === "supporting") {
    step({ type: "FINISH_VIGNETTE_SESSION", tipChoice: "attentive" });
  } else {
    const basicActions = registries.gameplay.sessionMechanics.actions.filter(
      (a) => a.familyId === "massage_therapy" && a.tier === "basic"
    );
    while (state.activeSession && !state.activeSession.finished) {
      step({ type: "PLAY_SESSION_ACTION", actionId: basicActions[0].id });
    }
  }
  assert.equal(state.metrics.bookedSessionsCompleted, 1);
  assert((state.unlockedAchievements ?? []).includes("ach_first_session"));

  // D+2 / D+3 Dependency Chain: Sleep overnight -> Agency Tour -> Wait for sento open -> Career Interview -> Career Shift
  step({ type: "SWITCH_HOME_SALON_CORRIDOR" });
  step({ type: "SLEEP_AT_VENUE", lodgingType: "free_home" });
  step({ type: "START_AGENCY_INTERVIEW_TOUR" });
  const sentoVenue = registries.venues.venues.find((v) => v.id === "canal_sento");
  for (let w = 0; w < 24; w++) {
    if (sentoVenue && isVenueOpenAt(sentoVenue, state.clock.minuteOfDay + 45, registries.gameplay.calendarAndTime)) {
      break;
    }
    step({ type: "WAIT_MINUTES", minutes: 60 });
  }
  step({ type: "MOVE_VENUE", targetVenueId: "canal_sento" });
  step({ type: "INTERVIEW_FOR_CAREER", careerId: "bodywork_therapist" });
  assert((state.unlockedAchievements ?? []).includes("ach_career_debut"));
  step({ type: "START_CAREER_GIG", careerId: "bodywork_therapist", mode: "venue_shift" });
  const careerDef = registries.gameplay.careerModules.catalog.find((c) => c.id === "bodywork_therapist");
  while (state.activeGig && !state.activeGig.finished) {
    step({ type: "PLAY_CAREER_GIG_TURN", actionId: careerDef.actions[0].id });
  }
  assert.equal(state.metrics.careerShiftsCompleted, 1);

  const code = buildPlaytestSummaryCode(state);
  assert.equal(verifyPlaytestSummaryCode(code), true, `Invalid summary code '${code}'`);

  const receiptDir = path.join(cfg.rootDir, "sandbox/qa");
  writeReceipt({
    outDir: receiptDir,
    jobId: "onboarding-storyboard-self-test",
    toolId: "audit-onboarding-storyboard",
    entryPath: path.resolve(cfg.rootDir, "pipelines/qa/audit_onboarding_storyboard.mjs"),
    inputs: [path.join(cfg.resolvedPaths.registry, "gameplay-config.json")],
    outputs: [],
    metrics: {
      dayNumber: state.clock.dayNumber,
      bookedSessionsCompleted: state.metrics.bookedSessionsCompleted,
      careerShiftsCompleted: state.metrics.careerShiftsCompleted,
      unlockedAchievements: state.unlockedAchievements,
      summaryCode: code,
    },
  });

  return {
    dayNumber: state.clock.dayNumber,
    bookedSessionsCompleted: state.metrics.bookedSessionsCompleted,
    careerShiftsCompleted: state.metrics.careerShiftsCompleted,
    unlockedAchievements: state.unlockedAchievements,
    summaryCode: code,
  };
}

async function resolvePlaywrightModule() {
  try {
    return await import("playwright");
  } catch {
    // Check npx cache & global node_modules
    const candidates = [];
    if (process.env.LOCALAPPDATA) {
      const npxDir = path.join(process.env.LOCALAPPDATA, "npm-cache", "_npx");
      if (fs.existsSync(npxDir)) {
        for (const ent of fs.readdirSync(npxDir, { withFileTypes: true })) {
          if (!ent.isDirectory()) continue;
          const pwEntry = path.join(npxDir, ent.name, "node_modules", "playwright", "index.mjs");
          if (fs.existsSync(pwEntry)) candidates.push(pwEntry);
        }
      }
    }
    for (const c of candidates) {
      return await import(pathToFileURL(c).href);
    }
  }
  throw new Error("Playwright module not found locally or in npx cache.");
}

async function launchHeadlessBrowser(chromium) {
  for (const opts of [
    { headless: true },
    { headless: true, channel: "msedge" },
    { headless: true, channel: "chrome" },
  ]) {
    try {
      return await chromium.launch(opts);
    } catch {
      // Try next browser channel
    }
  }
  throw new Error("Failed to launch Chromium/Edge/Chrome via Playwright.");
}

async function runPlaywrightCapture(outDir) {
  fs.mkdirSync(outDir, { recursive: true });
  const { createServer } = await import("vite");
  const { chromium } = await resolvePlaywrightModule();

  const viteServer = await createServer({
    root: cfg.rootDir,
    server: { port: 0, strictPort: false, host: "127.0.0.1" },
    logLevel: "silent",
  });
  await viteServer.listen();
  const addr = viteServer.httpServer?.address();
  const port = typeof addr === "object" && addr ? addr.port : 5180;
  const baseUrl = `http://127.0.0.1:${port}/?onboarding=1`;

  const browser = await launchHeadlessBrowser(chromium);
  const frames = [];

  try {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
    });
    const page = await context.newPage();
    await page.goto(baseUrl, { waitUntil: "networkidle" });
    await page.waitForSelector('[data-onboarding-target="corridor-switch"]', { timeout: 10000 });
    await page.waitForTimeout(450);

    const capture = async (slug, title) => {
      const filePath = path.join(outDir, `${slug}.png`);
      await page.screenshot({ path: filePath });
      frames.push({ slug, title, filePath });
    };

    const clickTarget = async (selector) => {
      const loc = page.locator(selector).first();
      await loc.waitFor({ state: "visible", timeout: 8000 });
      await loc.click();
      await page.waitForTimeout(450);
    };

    // Frame 01: Step 1 Spotlight (Corridor Switch)
    await capture("01_step1_corridor_spotlight", "1/4 連廊巡店 Spotlight");
    await clickTarget('[data-onboarding-target="corridor-switch"]');

    // Frame 02: Step 2 Spotlight (Mini Phone Dock)
    await page.waitForSelector('[data-onboarding-step="2"]', { timeout: 6000 });
    await capture("02_step2_phone_dock", "2/4 開啟隨身手機");
    await clickTarget('[data-onboarding-target="mini-phone-dock"]');

    // Frame 03: Phone Home -> Salon App
    await clickTarget('[data-onboarding-target="phone-app-salon"]');
    await capture("03_step2_salon_blueprint", "2/4 本店平面圖選擇");

    // Frame 04: Select basic room & confirm upgrade
    await page.locator('[data-onboarding-target="salon-room-basic"]').first().click();
    await page.waitForSelector('[data-onboarding-target="salon-upgrade-confirm"]', { timeout: 6000 });
    await page.waitForTimeout(300);
    await capture("04_step2_upgrade_confirm", "2/4 整修調理室確認");
    await clickTarget('[data-onboarding-target="salon-upgrade-confirm"]');

    // Frame 05: Step 3 Back -> Messages -> Thread -> Skip Typing -> Accept
    await clickTarget('[data-onboarding-target="phone-nav-back"]');
    await clickTarget('[data-onboarding-target="phone-app-messages"]');
    await clickTarget('[data-onboarding-target="msg-thread-0"]');
    const skipEl = page.locator('[data-onboarding-target="msg-skip-typing"]');
    if ((await skipEl.count()) > 0) {
      await skipEl.first().click();
      await page.waitForTimeout(300);
    }
    await page.waitForSelector('[data-onboarding-target="msg-accept-booking"]', { timeout: 6000 });
    await capture("05_step3_accept_booking", "3/4 訊息預約接單");
    await clickTarget('[data-onboarding-target="msg-accept-booking"]');

    // Frame 06: Step 4 Close Phone -> Fast Forward -> Click Treatment Bed -> Start Session
    await clickTarget('[data-onboarding-target="phone-close-btn"]');
    await page.waitForTimeout(350);
    await capture("06_step4_fast_forward", "4/4 快轉至預約前");
    await clickTarget('[data-onboarding-target="hud-fast-forward"]');
    await page.waitForTimeout(2300);

    await page.locator('[data-onboarding-target="hotspot-treatment-bed"]').first().click();
    await page.waitForSelector('[data-onboarding-target="popover-start-session"]', { timeout: 6000 });
    await page.waitForTimeout(350);
    await capture("07_step4_start_session", "4/4 點擊床位開始調理");
    await clickTarget('[data-onboarding-target="popover-start-session"]');
    await clickTarget('[data-onboarding-target="popover-start-session"]');
    await page.waitForTimeout(450);
    await capture("08_active_session_stage", "首場互動調理實機");

    // Frame 09: Open Phone -> Tasks -> Pennant Wall + Playtest Summary Card
    await page.evaluate(() => {
      // Navigate back cleanly by testing Pennant Wall in a fresh tab state if session is active
    });
    const page2 = await context.newPage();
    await page2.goto(`http://127.0.0.1:${port}/`, { waitUntil: "networkidle" });
    await page2.waitForTimeout(450);
    await page2.locator('[data-onboarding-target="mini-phone-dock"]').first().click();
    await page2.waitForTimeout(400);
    await page2.locator('[data-onboarding-target="phone-app-tasks"]').first().click();
    await page2.waitForTimeout(400);
    await page2.getByRole("button", { name: "錦旗" }).click();
    await page2.waitForTimeout(400);
    const pennantPath = path.join(outDir, "09_pennant_wall_and_code.png");
    await page2.screenshot({ path: pennantPath });
    frames.push({ slug: "09_pennant_wall_and_code", title: "手札錦旗牆與摘要碼", filePath: pennantPath });
    await page2.close();
  } finally {
    await browser.close();
    await viteServer.close();
  }

  // Stitch into a clean 3x3 contact sheet storyboard inside outDir
  const boardPath = path.join(outDir, "onboarding_1click_storyboard.png");
  const specJson = JSON.stringify({ frames: frames.map((f) => ({ title: f.title, path: f.filePath })), out: boardPath });
  const pyCode = `
import json, math, sys
from PIL import Image, ImageDraw
spec = json.loads(sys.argv[1])
items = spec["frames"]
cols = 3
rows = max(1, math.ceil(len(items) / cols))
cell_w, cell_h, pad, hdr = 300, 648, 24, 48
canvas = Image.new("RGB", (cols * cell_w + (cols + 1) * pad, rows * (cell_h + hdr) + (rows + 1) * pad), (237, 242, 245))
draw = ImageDraw.Draw(canvas)
for i, it in enumerate(items):
    r, c = divmod(i, cols)
    x = pad + c * (cell_w + pad)
    y = pad + r * (cell_h + hdr + pad)
    draw.rounded_rectangle([x - 4, y - 4, x + cell_w + 4, y + hdr + cell_h + 4], radius=18, fill=(255, 255, 255), outline=(210, 222, 228), width=2)
    draw.text((x + 12, y + 14), f"#{i+1} {it['title']}", fill=(24, 34, 50))
    im = Image.open(it["path"]).convert("RGB").resize((cell_w, cell_h), Image.Resampling.LANCZOS)
    canvas.paste(im, (x, y + hdr))
canvas.save(spec["out"])
print("STORYBOARD_OK", spec["out"])
`;
  const pyRes = spawnSync("python", ["-c", pyCode, specJson], { encoding: "utf8" });
  if (pyRes.status !== 0) {
    throw new Error(`Storyboard stitch failed: ${pyRes.stderr}`);
  }
  return { frameCount: frames.length, boardPath };
}

async function main() {
  const flags = parseFlags(process.argv.slice(2));
  const auditSummary = runHeadlessDependencyAudit();
  let captureSummary = null;

  if (flags.capture) {
    const outDir = flags["out-dir"]
      ? path.resolve(String(flags["out-dir"]))
      : path.join(cfg.rootDir, "sandbox/qa/onboarding_storyboard");
    captureSummary = await runPlaywrightCapture(outDir);
  }

  console.log(
    "[audit-onboarding-storyboard] PASS",
    JSON.stringify({
      headless: auditSummary,
      ...(captureSummary ? { capture: captureSummary } : {}),
    })
  );
}

main();

import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const REPO_ROOT = path.resolve(path.dirname(__filename), "../..");
const LOCK_PATH = path.join(REPO_ROOT, "logs", "gemini-watch.lock.json");
const EVENTS_PATH = path.join(REPO_ROOT, "logs", "pending-agent-events.json");
const CFG_PATH = path.join(REPO_ROOT, "workspace.config.json");

function isPidAlive(pid) {
  if (!pid || typeof pid !== "number" || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err?.code === "EPERM";
  }
}

function ensureWatcherAlive() {
  let alive = false;
  if (fs.existsSync(LOCK_PATH)) {
    try {
      const lock = JSON.parse(fs.readFileSync(LOCK_PATH, "utf8"));
      alive = isPidAlive(Number(lock?.pid));
    } catch {
      alive = false;
    }
  }
  if (!alive) {
    const cliPath = path.join(REPO_ROOT, "tools", "cli.mjs");
    if (fs.existsSync(cliPath)) {
      const child = spawn(
        process.execPath,
        [cliPath, "gemini-lane", "watch", "--clipboard", "--run-jobs"],
        {
          cwd: REPO_ROOT,
          detached: true,
          stdio: "ignore",
          windowsHide: true,
        }
      );
      child.unref();
    }
  }
  return !alive;
}

function listPendingDrivePackets() {
  try {
    if (!fs.existsSync(CFG_PATH)) return [];
    const cfg = JSON.parse(fs.readFileSync(CFG_PATH, "utf8"));
    const driveHub = cfg?.paths?.driveHub;
    if (!driveHub) return [];
    const inboxDir = path.join(path.resolve(REPO_ROOT, driveHub), "03_from_gemini_web");
    if (!fs.existsSync(inboxDir)) return [];
    return fs
      .readdirSync(inboxDir, { withFileTypes: true })
      .filter((e) => e.isFile() && /\.(json|gdoc|md)$/i.test(e.name) && !e.name.startsWith("."))
      .map((e) => e.name)
      .sort();
  } catch {
    return [];
  }
}

function consumeUnnotifiedEvents() {
  if (!fs.existsSync(EVENTS_PATH)) return [];
  try {
    const store = JSON.parse(fs.readFileSync(EVENTS_PATH, "utf8"));
    const events = Array.isArray(store.events) ? store.events : [];
    const unread = events.filter((e) => !e.notifiedHook);
    if (unread.length > 0) {
      for (const e of events) e.notifiedHook = true;
      fs.writeFileSync(EVENTS_PATH, JSON.stringify({ ...store, events }, null, 2) + "\n", "utf8");
    }
    return unread;
  } catch {
    return [];
  }
}

function main() {
  try {
    try {
      fs.readFileSync(0, "utf8");
    } catch {
      // Ignore empty stdin
    }

    const restartedWatcher = ensureWatcherAlive();
    const driveFiles = listPendingDrivePackets();
    const unreadEvents = consumeUnnotifiedEvents();

    if (!driveFiles.length && !unreadEvents.length) {
      process.stdout.write("{}\n");
      return;
    }

    const lines = ["🔔 **Nagi Drive / PR 異動通知**"];
    if (restartedWatcher) {
      lines.push("- 已自動喚醒背景 `gemini:watch` 監聽服務。");
    }
    if (driveFiles.length) {
      lines.push(`- ` + "`Nagi_Hub/03_from_gemini_web/`" + ` 偵測到新封包：${driveFiles.map((f) => `\`${f}\``).join(", ")}`);
    }
    for (const ev of unreadEvents) {
      const link = ev.prUrl ? ` (${ev.prUrl})` : "";
      lines.push(`- 事件 **${ev.status}** · \`${ev.packetId}\` (\`${ev.lane}\`)${link}`);
    }
    const markdown = lines.join("\n");

    process.stdout.write(
      JSON.stringify({
        injectSteps: [
          {
            systemMessage: {
              systemMessage: markdown,
              metadata: { user_markdown: markdown },
            },
          },
        ],
      }) + "\n"
    );
  } catch {
    process.stdout.write("{}\n");
  }
}

main();

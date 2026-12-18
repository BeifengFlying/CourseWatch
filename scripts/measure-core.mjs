// Run after build:server. Only synthetic data in a disposable SQLite database.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Engine } from "../dist/server/packages/core/src/index.js";
import { Store } from "../dist/server/packages/storage/src/index.js";

const now = 1800000000000;
const items = Array.from({ length: 500 }, (_, i) => ({
  sourceId: String(i),
  namespace: "benchmark",
  title: "模拟作业 " + i,
  course: "课程 " + (i % 50),
  type: "homework",
  sourceStatus: "pending",
  deadline: { kind: "known", value: now + 96 * 3600000, raw: "test", timezone: "Asia/Shanghai" },
  startTime: { kind: "unknown" },
  publishTime: { kind: "unknown" },
}));
const scan = {
  platform: "ynjy",
  accountId: randomUUID(),
  outcome: "complete",
  discoveryComplete: true,
  partitions: [{
    key: "benchmark", outcome: "complete", paginationComplete: true,
    emptyConfirmed: false, items, issues: [],
  }],
  issues: [],
};

function medianMs(run, repetitions = 1) {
  run();
  const samples = Array.from({ length: 7 }, () => {
    const start = performance.now();
    for (let i = 0; i < repetitions; i++) run();
    return (performance.now() - start) / repetitions;
  });
  return Number(samples.sort((a, b) => a - b)[3].toFixed(4));
}

const dir = mkdtempSync(join(tmpdir(), "cw-benchmark-"));
const store = new Store(join(dir, "test.db"));
try {
  const engine = new Engine(store);
  engine.apply(scan, now);
  assert.equal(engine.visibleTasks().length, items.length);
  assert.equal(engine.courses().length, 50);
  let time = now;
  const metrics = {
    startupMs: medianMs(() => new Engine(store)),
    repeatScanMs: medianMs(() => engine.apply(scan, ++time)),
    visibleTasksMs: medianMs(() => engine.visibleTasks()),
    idleReminderMs: medianMs(() => engine.reminders(now), 100),
  };
  assert.equal(store.all("SELECT count(*) AS n FROM reminders")[0].n, items.length * 6);
  console.log(JSON.stringify(metrics));
} finally {
  store.close();
  rmSync(dir, { recursive: true, force: true });
}

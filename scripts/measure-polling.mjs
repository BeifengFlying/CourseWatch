// Compare an older built service with the current one using the same fixtures.
// No listening socket, credentials, real calendars or network requests.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const legacy = process.argv.includes("--legacy");
const root = resolve(process.cwd(), "dist/server");
const compiled = path => import(pathToFileURL(join(root, path)).href);
const { createServer } = await compiled("apps/local-service/src/server.js");
const { initialStudyStatus } = await compiled("packages/contracts/src/study.js");
const ipc = legacy ? null : await compiled("packages/study/src/model-delta.js");
const { ENERGY_METER } = process.env;
const energy = () => ENERGY_METER ? Number(execFileSync(ENERGY_METER, { encoding: "utf8" })) : null;

async function measure(run) {
  await run();
  const start = energy();
  const cpu = process.cpuUsage();
  const bytes = await run();
  const { user, system } = process.cpuUsage(cpu);
  const end = energy();
  return {
    bytes,
    cpuMs: (user + system) / 1000,
    energyMJ: end > start ? (end - start) / 1e6 : null,
  };
}

function stream() {
  const status = {
    ...initialStudyStatus(), phase: "running", requests: 1,
    progress: {
      observedAt: 1, course: "模拟课程", chapter: "第一节", chapterComplete: null,
      media: [], documents: [],
      chapters: Array.from({ length: 240 }, (_, id) => ({ id: String(id), name: "章节 " + id, complete: false })),
    },
    modelActivity: { question: 1, total: 3, phase: "requesting", reasoning: "", answer: "", updatedAt: 0 },
  };
  let bytes = 0;
  const transfer = message => {
    const data = JSON.stringify(message);
    bytes += Buffer.byteLength(data);
    return JSON.parse(data);
  };
  const receiver = transfer({ status }).status;
  for (let i = 1; i <= 300; i++) {
    const output = { reasoning: "模拟文本".repeat(i), answer: "" };
    if (legacy) {
      status.modelActivity = { ...status.modelActivity, ...output, phase: "thinking", updatedAt: i };
      Object.assign(receiver, transfer({ status }).status);
    } else {
      const message = transfer({ modelDelta: ipc.modelUpdate(status, output, i) });
      assert.ok(ipc.applyModelUpdate(receiver, message.modelDelta));
    }
  }
  assert.deepEqual(receiver, status);
  status.modelActivity.phase = "completed";
  transfer({ status });
  return bytes;
}

const dir = mkdtempSync(join(tmpdir(), "cw-polling-"));
const token = "local-benchmark-".repeat(5);
process.env.COURSEWATCH_NATIVE_TOKEN = token;
process.env.COURSEWATCH_NATIVE_NOTIFICATIONS = "1";
try {
  const { app, engine, store } = await createServer({ dir, test: true });
  try {
    const headers = { host: "127.0.0.1:17321", authorization: "Bearer " + token };
    const request = async url => {
      const res = await app.inject({ url, headers });
      assert.equal(res.statusCode, 200);
      return res;
    };
    const now = Date.now();
    for (let i = 0; i < 500; i++) {
      engine.saveSchedule({
        id: "s" + i, title: "模拟日程 " + i, note: "", dueAt: now + i * 60000,
        version: 1, updatedAt: now, done: false, important: false, reminderHours: null,
      });
    }
    async function rounds() {
      let bytes = 0;
      let applied;
      for (let i = 0; i < 100; i++) {
        const res = await request(legacy ? "/api/health" : "/api/native/pulse");
        bytes += res.rawPayload.length;
        const menu = res.json();
        if (!legacy) assert.match(menu.calendarRevision, /^[a-f0-9]{64}$/);
        if (legacy || applied !== menu.calendarRevision) {
          const calendar = await request("/api/native/calendar");
          applied = calendar.json().revision;
          bytes += calendar.rawPayload.length;
        }
      }
      return bytes;
    }
    const disabled = await measure(rounds);
    store.set("mobileNotifications", { calendar: { enabled: true } });
    const enabled = await measure(rounds);
    const streaming = await measure(stream);
    console.log(JSON.stringify({ legacy, disabled, enabled, streaming }));
  } finally {
    await app.close();
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}

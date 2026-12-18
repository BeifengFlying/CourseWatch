import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createServer } from "../apps/local-service/src/server.js";
import { AdapterManager } from "../packages/adapters/src/manager.js";
import type { PlatformState } from "../packages/adapters/src/index.js";
import { courseScanSlot } from "../packages/core/src/course-scan-clock.js";
import { Engine } from "../packages/core/src/index.js";
import { Store } from "../packages/storage/src/index.js";

let dir: string;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), "cw-perf-")); });
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.useRealTimers();
  rmSync(dir, { recursive: true, force: true });
});

const now = Date.parse("2026-12-18T12:29:00+08:00");

it("菜单栏轮询只返回日历版本；数据变化、跨越保留边界或时钟回退时更新版本", async () => {
  vi.useFakeTimers({ now, toFake: ["Date"] });
  const token = "native-menu-test-".repeat(4);
  vi.stubEnv("COURSEWATCH_NATIVE_TOKEN", token);
  const server = await createServer({ dir, test: true });
  const { app, store, engine } = server;
  const host = { host: "127.0.0.1:17321" };
  const headers = { ...host, authorization: "Bearer " + token };
  const pulse = async () => {
    const response = await app.inject({ url: "/api/native/pulse", headers });
    expect(response.statusCode).toBe(200);
    expect(response.json()).not.toHaveProperty("items");
    return response.json().calendarRevision;
  };
  try {
    const pair = await app.inject({
      url: "/api/pair", method: "POST", headers: host, payload: { code: server.pairingCode },
    });
    expect((await app.inject({
      url: "/api/native/pulse", headers: { ...host, authorization: "Bearer " + pair.json().token },
    })).statusCode).toBe(403);
    const off = await pulse();
    store.set("mobileNotifications", { calendar: { enabled: true } });
    const empty = await pulse();
    expect(empty).not.toBe(off);
    engine.saveSchedule({
      id: "edge", dueAt: now, title: "同步日程", note: "", done: false,
      version: 1, updatedAt: now, important: false, reminderHours: [1],
    });
    const full = (await app.inject({ url: "/api/native/calendar", headers })).json();
    const reads = vi.spyOn(engine, "schedules");
    expect(await pulse()).toBe(full.revision);
    expect(full.revision).not.toBe(empty);
    vi.setSystemTime(now + 30 * 86400000);
    expect(await pulse()).toBe(full.revision);
    expect(reads).toHaveBeenCalledTimes(1);
    vi.setSystemTime(now + 30 * 86400000 + 1);
    expect(await pulse()).toBe(empty);
    vi.setSystemTime(now);
    expect(await pulse()).toBe(full.revision);
    engine.deleteSchedule("edge");
    expect(await pulse()).toBe(empty);
    expect(reads).toHaveBeenCalledTimes(4);
  } finally { await app.close(); }
});
function snapshot(accountId: string) {
  const items = Array.from({ length: 20 }, (_, i) => ({
    namespace: "course:1:class:1",
    sourceId: String(i),
    course: "课程",
    title: "作业" + i,
    type: "homework",
    sourceStatus: "pending",
    deadline: { kind: "known", value: now + 96 * 3600000, raw: "test", timezone: "Asia/Shanghai" },
    startTime: { kind: "unknown" },
    publishTime: { kind: "unknown" },
  }));
  return {
    platform: "chaoxing", accountId, outcome: "complete", discoveryComplete: true,
    partitions: [{ key: "one", outcome: "complete", paginationComplete: true, emptyConfirmed: false, items, issues: [] }],
    issues: [],
  };
}

it("同键课程按账户隔离，重复采集不重写课程，回滚后重新读取选择状态", () => {
  const store = new Store(join(dir, "test.db"));
  try {
    const engine = new Engine(store);
    const account = randomUUID();
    engine.apply(snapshot(account), now);
    engine.apply(snapshot(randomUUID()), now);
    const course = engine.courses().find(c => c.accountId === account)!;
    engine.selectCourses("chaoxing", account, [course.id], now);
    const writes = vi.spyOn(store, "run");
    const reads = vi.spyOn(engine, "courses");
    const scan = snapshot(account);
    scan.partitions[0].items.reverse();
    engine.apply(scan, now + 1);
    expect(writes.mock.calls.some(([sql]) => sql.includes("INTO courses"))).toBe(false);
    const tasks = engine.visibleTasks();
    expect(reads).toHaveBeenCalledTimes(1);
    expect(tasks).toHaveLength(20);
    expect(tasks.every(t => t.accountId === account)).toBe(true);
    expect(store.all("SELECT id FROM history")).toHaveLength(40);

    expect(() => store.db.transaction(() => {
      engine.selectCourses("chaoxing", account, []);
      expect(engine.visibleTasks()).toHaveLength(0);
      throw new Error("rollback");
    })()).toThrow("rollback");
    expect(engine.visibleTasks()).toHaveLength(20);
  } finally { store.close(); }
});

it("空闲轮次只查到期索引，多条同时到期的规则每项只通知一次", () => {
  const store = new Store(join(dir, "test.db"));
  try {
    const engine = new Engine(store);
    const account = randomUUID();
    engine.apply(snapshot(account), now);
    engine.selectCourses("chaoxing", account, [engine.courses()[0].id], now);
    const all = vi.spyOn(store, "all");
    const first = vi.spyOn(store, "first");
    engine.reminders(now);
    expect(all).toHaveBeenCalledTimes(1);
    expect(all.mock.calls[0][0]).toContain("FROM reminders WHERE due_at<=?");
    expect(first).not.toHaveBeenCalled();

    const due = now + 96 * 3600000;
    engine.reminders(due);
    engine.reminders(due);
    expect(store.all("SELECT id FROM reminders")).toHaveLength(0);
    const queued = store.all<{ dedupe: string }>("SELECT dedupe FROM outbox WHERE kind='deadline'");
    expect(queued).toHaveLength(20);
    expect(queued.every(row => row.dedupe.includes(":rule:0:"))).toBe(true);
  } finally { store.close(); }
});

it("课程补查跳过已处理时段，半点遇到登录占用时按 30 秒重试", async () => {
  vi.useFakeTimers({ now, toFake: ["Date", "setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
  const login = vi.spyOn(AdapterManager.prototype, "activeLogin", "get").mockReturnValue(null);
  const scan = vi.spyOn(AdapterManager.prototype, "scan").mockImplementation(async p => ({
    platform: p.id, accountId: p.accountId, outcome: "partial",
    discoveryComplete: false, partitions: [], issues: [],
  }));
  const server = await createServer({ dir, updateRequest: async () => new Response("[]") });
  try {
    const { store } = server;
    store.set("appUpdateAutomatic", false);
    const p = store.get<PlatformState | null>("platform:unipus", null)!;
    store.set("platform:unipus", { ...p, enabled: true, added: true, nextScanAt: now + 86400000 });
    store.set("courseScanSlot:unipus", courseScanSlot(now));
    const reads = vi.spyOn(store, "get");
    await vi.advanceTimersByTimeAsync(59000);
    expect(reads.mock.calls.filter(([key]) => key === "courseScanSlot:unipus")).toHaveLength(1);
    login.mockReturnValue("unipus");
    await vi.advanceTimersByTimeAsync(1000);
    login.mockReturnValue(null);
    await vi.advanceTimersByTimeAsync(29999);
    expect(scan).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(scan).toHaveBeenCalledTimes(1);
    expect(store.get("courseScanSlot:unipus", -1)).toBe(courseScanSlot());
  } finally { await server.app.close(); }
});

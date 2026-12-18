import { EventEmitter } from "node:events";
import { afterEach, expect, it, vi } from "vitest";
import { initialStudyStatus, StudyConfig, type StudyStatus } from "../packages/contracts/src/study.js";
import { StudyManager } from "../packages/study/src/manager.js";
import { modelUpdate } from "../packages/study/src/model-delta.js";

const child = vi.hoisted(() => ({ current: null as EventEmitter | null }));
vi.mock("node:child_process", async original => ({
  ...await original<typeof import("node:child_process")>(),
  fork: () => {
    const emitter = new EventEmitter();
    child.current = emitter;
    return Object.assign(emitter, {
      connected: true,
      send({ action }: { action: string }, done?: () => void) {
        done?.();
        if (action === "stop") queueMicrotask(() => emitter.emit("exit", 0));
      },
    });
  },
}));

const course = { key: "course-1", name: "测试课程" };
const options = { course, operation: "play" as const, closeAfterMinutes: 0, background: true };
function initial(): StudyStatus {
  return {
    ...initialStudyStatus(), phase: "running", requests: 1,
    modelActivity: { question: 1, total: 2, reasoning: "", answer: "", updatedAt: 1, phase: "requesting" },
    progress: {
      course: course.name, courseKey: course.key, observedAt: 1, chapter: "第一节", chapterId: "one",
      chapterComplete: null, tabId: "a", chapters: [], media: [], documents: [],
      tasks: [{ id: "q", name: "练习", kind: "quiz", current: true, complete: null }],
    },
  };
}
function deliver(message: unknown) {
  // Simulate fork's JSON serialization rather than sharing object references.
  child.current!.emit("message", JSON.parse(JSON.stringify(message)));
}
afterEach(() => { vi.useRealTimers(); });

it.each(["chaoxing", "unipus"] as const)("%s 还原流式状态、重试清空及滑窗替换，暂停后忽略迟到增量", async platform => {
  vi.useFakeTimers();
  const remember = vi.fn();
  const notify = vi.fn();
  const manager = new StudyManager(platform, undefined, notify, remember);
  manager.start("/fixture", StudyConfig.parse({}), "", options);
  const status = initial();
  deliver({ status });
  for (const [reasoning, answer] of [
    ["思", ""], ["思考", "A"], ["思考", "AB"], ["", ""],
    ["a".repeat(24000), ""], ["a".repeat(23999) + "b", "示例"],
  ]) {
    vi.advanceTimersByTime(100);
    if (platform === "unipus") status.timing = { mediaSeconds: 5, readingSeconds: 4, targetSeconds: 60 };
    const modelDelta = modelUpdate(status, { reasoning, answer });
    expect(modelDelta).not.toHaveProperty("progress");
    if (answer === "AB") expect(modelDelta.answer).toEqual({ offset: 1, text: "B" });
    deliver({ modelDelta });
    const result = manager.status();
    expect(result.modelActivity).toEqual(status.modelActivity);
    expect(result.timing).toEqual(status.timing);
    expect(result.heartbeatAt).toBe(Date.now());
  }
  const late = modelUpdate(status, { reasoning: "", answer: "迟到" });
  deliver({ status: { ...manager.status(), phase: "paused", message: "暂停" } });
  const paused = manager.status();
  vi.advanceTimersByTime(100);
  deliver({ modelDelta: late });
  expect(manager.status()).toEqual(paused);
  expect(notify).toHaveBeenCalledTimes(1);
  expect(remember).toHaveBeenCalledTimes(1);
  await manager.stop();
});

it("续学位置保存失败时重试；任务变化、目录覆盖和新进程均重新保存", async () => {
  const remember = vi.fn().mockImplementationOnce(() => { throw new Error("write"); })
    .mockReturnValueOnce(false).mockReturnValue(true);
  const manager = new StudyManager("chaoxing", undefined, undefined, remember);
  const start = () => manager.start("/fixture", StudyConfig.parse({}), "", options);
  start();
  const status = initial();
  deliver({ status });
  deliver({ modelDelta: modelUpdate(status, { reasoning: "1", answer: "" }) });
  deliver({ status });
  status.progress!.observedAt++;
  status.progress!.media.push({ current: 5, duration: 10, kind: "video", paused: false, ended: false });
  deliver({ status });
  expect(remember).toHaveBeenCalledTimes(3);
  status.progress!.tasks![0].complete = true;
  deliver({ status });
  status.progress!.tabId = "b";
  deliver({ status });
  status.progress!.chapterId = "two";
  deliver({ status });
  expect(remember).toHaveBeenCalledTimes(6);
  manager.invalidatePosition();
  deliver({ status });
  expect(remember).toHaveBeenCalledTimes(7);
  const oldChild = child.current!;
  await manager.stop();
  start();
  oldChild.emit("message", { status });
  expect(remember).toHaveBeenCalledTimes(7);
  deliver({ status });
  expect(remember).toHaveBeenCalledTimes(8);
  await manager.stop();
});

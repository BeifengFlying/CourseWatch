import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createServer } from "../dist/server/apps/local-service/src/server.js";
const dir = mkdtempSync(join(tmpdir(), "cw-test-"));
const token = "polling-fixture-".repeat(5);
process.env.COURSEWATCH_NATIVE_TOKEN = token;
const server = await createServer({ dir, port: 17470, test: true });
let browser;
try {
  browser = await chromium.launch({ channel: "chromium", headless: true });
  const origin = "http://127.0.0.1:17470";
  await server.app.listen({ host: "127.0.0.1", port: 17470 });
  const response = await fetch(origin + "/coursewatch.svg");
  assert.equal(response.status, 200);
  assert.equal(
    await response.text(),
    readFileSync("apps/extension/public/coursewatch.svg", "utf8"),
  );
  const page = await browser.newPage({ viewport: { width: 1060, height: 720 } });
  await page.addInitScript(
    (token) => localStorage.setItem("coursewatch-client-token", token),
    token,
  );
  const urls = [];
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (req) => {
    if (req.url().includes("/api/")) urls.push(new URL(req.url()).pathname.slice(5));
  });
  await page.clock.install();
  await page.goto(origin, { waitUntil: "networkidle" });
  console.log("initial", urls);
  assert.equal(urls.length, 5);
  assert(!urls.some((u) => ["history", "logs", "notifications"].includes(u)));
  for (const [title, key] of [
    ["变化记录", "history"],
    ["检查日志", "logs"],
    ["通知中心", "notifications"],
  ]) {
    urls.length = 0;
    const received = page.waitForResponse((r) => r.url().endsWith("/api/" + key));
    await page.locator("nav button").filter({ hasText: title }).click();
    await received;
    await page.waitForLoadState("networkidle");
    assert.deepEqual(
      urls.filter((u) => ["history", "logs", "notifications"].includes(u)),
      [key],
    );
  }
  urls.length = 0;
  // Simulate visibility changes deterministically without waiting for real timers.
  const hidden = (flag) =>
    page.evaluate((flag) => {
      Object.defineProperty(document, "hidden", { configurable: true, value: flag });
      document.dispatchEvent(new Event("visibilitychange"));
    }, flag);
  await hidden(true);
  await page.clock.fastForward(60000);
  assert.equal(urls.length, 0);
  const resumed = page.waitForResponse((r) => r.url().endsWith("/api/notifications"));
  await hidden(false);
  await resumed;
  assert.equal(urls.filter((u) => u === "health").length, 1);
  assert.deepEqual(errors, []);
  console.log("SVG bytes, panels, hidden 60s, resume OK");
} finally {
  await browser?.close();
  await server.app.close();
  rmSync(dir, { recursive: true, force: true });
}

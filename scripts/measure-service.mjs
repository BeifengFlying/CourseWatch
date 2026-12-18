import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

// Each sample gets a fresh module cache and database, with no real accounts,
// remote update checks, scheduled tasks, browser sessions or listening port.
async function sample() {
  const dir = mkdtempSync(join(tmpdir(), "cw-service-"));
  try {
    const started = performance.now();
    const { createServer } = await import("../dist/server/apps/local-service/src/server.js");
    const { app } = await createServer({ dir, test: true });
    try {
      await app.ready();
      const readyMs = performance.now() - started;
      global.gc();
      const { rss, heapUsed } = process.memoryUsage();
      return { readyMs, rssMiB: rss / 1048576, heapMiB: heapUsed / 1048576 };
    } finally {
      await app.close();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

if (process.argv[2] === "--sample") {
  console.log(JSON.stringify(await sample()));
} else {
  const script = fileURLToPath(import.meta.url);
  const samples = Array.from({ length: 7 }, () =>
    JSON.parse(
      execFileSync(process.execPath, ["--expose-gc", script, "--sample"], { encoding: "utf8" }),
    ),
  );
  for (const key of Object.keys(samples[0])) {
    const sorted = samples.map((row) => row[key]).sort((a, b) => a - b);
    console.log(key, sorted[3].toFixed(2));
  }
}

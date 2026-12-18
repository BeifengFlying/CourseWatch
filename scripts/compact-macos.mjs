// Optional second pass over the staging directory left by npm run build:mac.
// The standard build stays untouched. Only --lean re-signs a separate local copy.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream, existsSync } from "node:fs";
import { cp, mkdtemp, readFile, readlink, rmdir, stat, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";

async function checksum(path) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest("hex");
}

function run(command, args) {
  execFileSync(command, args, { stdio: "inherit" });
}

function exportedSymbols(binary) {
  // Compare names rather than addresses: strip changes Mach-O offsets.
  return execFileSync("nm", ["-gjU", binary], { maxBuffer: 32 * 1024 * 1024 });
}

async function leanStage(build, source, arch, version) {
  const stage = await mkdtemp(join(build, "lean-"));
  const copy = join(stage, "CourseWatch.app");
  await cp(source, copy, { recursive: true, verbatimSymlinks: true });
  await symlink("/Applications", join(stage, "Applications"));
  const resources = join(copy, "Contents", "Resources");
  const node = join(resources, "node");
  const originalNode = join(source, "Contents", "Resources", "node");
  // Keep exported symbols for native modules, including better-sqlite3.
  run("strip", ["-x", node]);
  const symbols = exportedSymbols(originalNode);
  assert.ok(symbols.length && symbols.equals(exportedSymbols(node)), "Node 导出符号发生变化");
  run("codesign", ["--force", "--sign", "-", node]);
  run("codesign", ["--force", "--sign", "-", copy]);
  run("codesign", ["--verify", "--deep", "--strict", copy]);
  const appRoot = resolve(resources, "app");
  execFileSync(node, [resolve("scripts/check-desktop-bundle.mjs"), appRoot, arch, version, "system"], {
    cwd: appRoot, stdio: "inherit",
  });
  console.log(`Node：${(await stat(originalNode)).size} → ${(await stat(node)).size} 字节；副本：${copy}`);
  return stage;
}

assert.equal(process.platform, "darwin", "此脚本仅用于 macOS");
const args = process.argv.slice(2);
const lean = args.includes("--lean");
const [arch = process.arch, ...extra] = args.filter(arg => arg !== "--lean");
assert.ok(
  ["arm64", "x64"].includes(arch) && !extra.length,
  "用法：node scripts/compact-macos.mjs [arm64|x64] [--lean]",
);
run(process.execPath, ["scripts/verify-study-protection.mjs"]);
const { version, desktopBuild } = JSON.parse(await readFile("package.json", "utf8"));
const base = join("dist", `CourseWatch-${version}-mac-${arch}`);
const original = base + ".dmg";
const output = base + (lean ? "-lean-hfs.dmg" : "-hfs.dmg");
const build = resolve("build", "macos", `${arch}-build${desktopBuild}`);
const originalStage = join(build, "dmg");
const originalApp = join(originalStage, "CourseWatch.app");
assert.ok(!existsSync(output) && !existsSync(output + ".sha256"), "压缩包或校验文件已存在");
assert.ok(existsSync(original) && existsSync(originalApp), "请先完成对应架构的 macOS 标准构建");
const expected = (await readFile(original + ".sha256", "utf8")).trim().split(/\s+/)[0];
assert.equal(await checksum(original), expected, "原安装包校验失败");
assert.equal(await readlink(join(originalStage, "Applications")), "/Applications");
run("codesign", ["--verify", "--deep", "--strict", originalApp]);
const stage = lean ? await leanStage(build, originalApp, arch, version) : originalStage;
const app = join(stage, "CourseWatch.app");

run(".cache/dmg-env/bin/python", ["scripts/macos-dmg.py", stage, output]);
run("hdiutil", ["verify", output]);
const mount = await mkdtemp(join(tmpdir(), "cw-hfs-"));
try {
  run("hdiutil", ["attach", "-nobrowse", "-readonly", "-mountpoint", mount, output]);
  try {
    const mountedApp = join(mount, "CourseWatch.app");
    assert.equal(await readlink(join(mount, "Applications")), "/Applications");
    run("codesign", ["--verify", "--deep", "--strict", mountedApp]);
    run("diff", ["-qr", app, mountedApp]);
  } finally {
    run("hdiutil", ["detach", mount]);
  }
} finally {
  // rmdir only removes an empty directory; never recursively delete a mount.
  await rmdir(mount);
}
const sha = await checksum(output);
await writeFile(output + ".sha256", `${sha}  ${basename(output)}\n`, { flag: "wx" });
console.log(
  JSON.stringify({
    originalBytes: (await stat(original)).size,
    bytes: (await stat(output)).size,
    output,
    sha,
  }),
);

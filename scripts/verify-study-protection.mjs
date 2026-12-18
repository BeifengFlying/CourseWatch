// 严禁删除或修改：核心学习自动化、刷课刷时间与保活逻辑的删除、篡改和入口脱落检查。
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
const root = new URL('../', import.meta.url);
export const REQUIRED_PROTECTED_FILES = Object.freeze([
  'packages/study/src/video-quiz.ts',
  'packages/study/src/unipus-activity.ts',
  'packages/study/src/keep-open.ts',
  'packages/study/src/unipus-window.ts',
  'packages/study/src/worker.ts',
  'packages/study/src/page.ts',
  'packages/study/src/manager.ts',
  'packages/study/src/timing.ts',
  'packages/study/src/unipus-worker.ts',
  'packages/study/src/unipus-page.ts',
  'packages/study/src/unipus-launch.ts',
  'packages/study/src/unipus-official-duration.ts',
  'scripts/verify-study-protection.mjs',
  'tests/study-automation.test.ts',
  'tests/study-keep-open.test.ts',
  'tests/unipus-window.test.ts',
  'tests/study-lifecycle.test.ts',
  'tests/unipus-background-runtime.test.ts',
  'tests/unipus-study.test.ts',
  'tests/unipus-launch.test.ts',
  'tests/unipus-catalog.test.ts',
  'tests/study-browser.test.ts',
  'tests/study-tasks.test.ts',
  'tests/study-timing.test.ts',
  'tests/study-protection.test.ts',
]);
export function verifyStudyProtection(read = path => readFileSync(new URL(path, root), 'utf8')) {
  const manifest = JSON.parse(read('packages/study/study-protection.json'));
  if (manifest.version !== 1 || !manifest.files || !Array.isArray(manifest.wiring)) throw new Error('学习逻辑保护清单无效');
  for (const path of REQUIRED_PROTECTED_FILES) {
    if (!Object.hasOwn(manifest.files, path)) throw new Error(`保护清单缺少核心学习模块：${path}`);
  }
  for (const [path, hash] of Object.entries(manifest.files)) {
    let source;
    try { source = read(path); } catch { throw new Error(`严禁删除的学习模块或测试缺失：${path}`); }
    if (createHash('sha256').update(source).digest('hex') !== hash) throw new Error(`受保护学习逻辑发生变化：${path}；请核对行为并同步保护清单，禁止跳过检查`);
  }
  for (const path of REQUIRED_PROTECTED_FILES.filter(path => path.startsWith('packages/study/src/'))) {
    if (!read(path).startsWith('// 严禁删除或修改')) throw new Error(`受保护学习模块缺少严禁修改标记：${path}`);
  }
  for (const { file, required } of manifest.wiring) {
    const source = read(file);
    for (const snippet of required) if (!source.includes(snippet)) throw new Error(`受保护学习入口缺失：${file} → ${snippet}`);
  }
  return { protectedFiles: Object.keys(manifest.files).length, entryPoints: manifest.wiring.length };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) console.log(JSON.stringify(verifyStudyProtection()));

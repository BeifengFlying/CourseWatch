// Run against the built web UI with mocked study status and no platform account.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from '../apps/local-service/src/server.ts';
import { initialStudyStatus, StudyConfig, UNIPUS_STUDY_NOTICE_VERSION } from '../packages/contracts/src/study.ts';

const dir = mkdtempSync(join(tmpdir(), 'cw-window-ui-'));
const token = 'coursewatch-unipus-window-fixture-'.repeat(3);
process.env.COURSEWATCH_NATIVE_TOKEN = token;
const server = await createServer({ dir, port: 17413, test: true });
let browser;
try {
  const saved = server.store.get('platform:unipus', {});
  server.store.set('platform:unipus', { ...saved, added: true, loginStatus: 'logged_in' });
  server.engine.rememberCourse('unipus', saved.accountId, 'resource:test-duration', '模拟课程');
  const course = server.engine.courses().find(c => c.platform === 'unipus');
  server.engine.selectCourses('unipus', saved.accountId, [course.id]);
  const config = StudyConfig.parse({ enabled: true, noticeVersion: UNIPUS_STUDY_NOTICE_VERSION });
  server.store.set('studyConfig:unipus', config);
  await server.app.listen({ host: '127.0.0.1', port: 17413 });
  browser = await chromium.launch({ channel: 'chromium', headless: true });
  for (const width of [1060, 390, 320]) for (const colorScheme of ['light', 'dark']) {
    const context = await browser.newContext({ viewport: { width, height: 800 }, colorScheme });
    try {
      await context.addInitScript(token => localStorage.setItem('coursewatch-client-token', token), token);
      const page = await context.newPage();
      const state = { ...initialStudyStatus(), phase: 'starting', operation: 'keep-open', courseName: '模拟课程', message: '正在加载课程' };
      const failure = '未能打开运行窗口，任务保持暂停';
      const earlyExit = '保活进程提前退出，未到设定关闭时间';
      let showRequests = 0;
      await page.route('**/api/study/unipus/settings', r => r.fulfill({ json: { ...config, active: true, hasKey: false } }));
      await page.route('**/api/study/unipus/status', r => r.fulfill({ json: state }));
      await page.route('**/api/study/unipus/official-duration?*', r => {
        assert.equal(new URL(r.request().url()).searchParams.get('courseId'), course.id);
        return r.fulfill({ json: { reading: { seconds: colorScheme === 'dark' ? 0 : 13805, observedAt: Date.now() }, stale: colorScheme === 'dark', ...(colorScheme === 'dark' ? { error: '官网学时读取失败' } : {}) } });
      });
      await page.route('**/api/study/unipus/show', r => {
        showRequests++;
        state.message = failure;
        return r.fulfill({ status: 409, json: { error: failure } });
      });
      await page.goto('http://127.0.0.1:17413/?desktop=1');
      await page.getByRole('button', { name: 'U校园 AI 版', exact: true }).click();
      const show = page.getByRole('button', { name: '打开运行窗口', exact: true });
      await show.waitFor();
      const duration = page.locator('[aria-label="官网必修学习时长"]');
      await duration.getByText(colorScheme === 'dark' ? /00:00:00/ : /03:50:05/).waitFor();
      await duration.getByText(colorScheme === 'dark' ? /上次读数/ : /读取于/).waitFor();
      if (colorScheme === 'dark') await duration.getByText('官网学时读取失败', { exact: true }).waitFor();
      assert.ok(await show.isDisabled());
      assert.ok(await page.getByRole('button', { name: '停止', exact: true }).isEnabled());
      assert.equal(showRequests, 0);
      state.phase = 'paused';
      state.message = '打开官网前暂停';
      await show.click();
      await page.locator('.study-run-message').filter({ hasText: failure }).waitFor();
      assert.equal(showRequests, 1);
      assert.ok(await show.isEnabled());
      state.loginRequired = 'content';
      state.message = 'U校园课程内容页需要重新登录，请打开运行窗口处理';
      await page.getByRole('heading', { name: '课程内容页待登录', exact: true }).waitFor();
      await page.locator('.study-run-message').getByText(state.message, { exact: true }).waitFor();
      assert.ok(await show.isEnabled());
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      state.phase = 'failed';
      state.message = earlyExit;
      await page.getByRole('heading', { name: '运行失败', exact: true }).waitFor();
      await page.getByRole('button', { name: '导出系统日志', exact: true }).waitFor();
      assert.equal(await page.locator('.study-run-message').textContent(), earlyExit);
      await page.getByText('此处仅显示本机运行状态及页面进度，不代表官网学时。', { exact: true }).waitFor();
      assert.equal(await page.locator('.study-run').getByText(/暂无进度/).count(), 0);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    } finally { await context.close(); }
  }
  console.log('U校园窗口状态：1060 / 390 / 320 px，浅色和深色，共 6 组通过');
} finally {
  await browser?.close();
  await server.app.close();
  rmSync(dir, { recursive: true, force: true });
}

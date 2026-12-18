import { it, expect, vi } from 'vitest';
import type { BrowserContext, Page } from 'playwright';
import { initialStudyStatus, type StudyStatus } from '../packages/contracts/src/study.js';
import { KEEP_OPEN_PAGE_GRACE_MS, KEEP_OPEN_PROBE_MS, KEEP_OPEN_RETRY_MAX_MS, keepOpenBlock, keepOpenRetryDelay, keepPageOpen, pickKeepOpenPage } from '../packages/study/src/keep-open.js';

const studyURL = 'https://ucontent.unipus.cn/course/#/reading';
const loginURL = 'https://sso.unipus.cn/sso/login';
const homeURL = 'https://uai.unipus.cn/home';
const page = (url: string, closed = false) => ({ url: () => url, isClosed: () => closed }) as unknown as Page;

function harness(pages: Page[], connected = true) {
  const status: StudyStatus = { ...initialStudyStatus(), phase: 'running', message: 'U校园自动保活中；实际学时以官网记录为准' };
  let clock = 0, waits = 0;
  const messages: string[] = [], phases: string[] = [];
  const context = { pages: () => pages, browser: () => ({ isConnected: () => connected }) } as unknown as BrowserContext;
  const send = () => { messages.push(status.message); phases.push(status.phase); };
  return {
    status, messages, phases, context, send,
    get clock() { return clock; },
    async run(deps: Parameters<typeof keepPageOpen>[7] & { maxWaits: number }) {
      const { maxWaits, ...rest } = deps;
      await keepPageOpen(context, 'unipus', status, send, () => waits > maxWaits, undefined, undefined, {
        now: () => clock,
        wait: async ms => { clock += ms; waits += 1; },
        ...rest,
      });
    },
  };
}

it('普通失败不把保活停在暂停，按退避重试并在页面可用后恢复', async () => {
  const h = harness([page(studyURL)]);
  const inspect = vi.fn()
    .mockRejectedValueOnce(new Error('尚未进入 U校园学习内容页，请打开教程后继续'))
    .mockRejectedValueOnce(new Error('页面操作超时'))
    .mockResolvedValue(undefined);
  const keepAlive = vi.fn(async () => true);
  await h.run({ maxWaits: 40, inspect, keepAlive });

  expect(inspect.mock.calls.length).toBeGreaterThanOrEqual(3);
  expect(keepAlive.mock.calls.length).toBeGreaterThanOrEqual(1);
  expect(h.status.phase).toBe('running');
  expect(h.status.heartbeatAt).toBeTypeOf('number');
  expect(h.messages[0]).toContain('5 秒后重试');
  expect(h.messages.at(-1)).toBe('U校园自动保活中；实际学时以官网记录为准');
  // 失败期间不推进心跳，也不写入“已保活”消息。
  expect(h.messages.some(message => message.includes('10 秒后重试'))).toBe(true);
});

it('登录失效只暂停一次，按 60 秒间隔只读探查，恢复后自动继续', async () => {
  const h = harness([page(studyURL)]);
  const inspect = vi.fn()
    .mockRejectedValueOnce(new Error('U校园登录已失效，请在官方窗口处理'))
    .mockResolvedValue(undefined);
  const keepAlive = vi.fn(async () => true);
  await h.run({ maxWaits: 200, inspect, keepAlive });

  expect(h.status.phase).toBe('running');
  expect(h.phases.filter((phase, index) => phase === 'paused' && h.phases[index - 1] !== 'paused')).toHaveLength(1);
  expect(keepAlive.mock.calls.length).toBeGreaterThanOrEqual(1);
  expect(inspect.mock.calls.length).toBeGreaterThanOrEqual(2);
  // 暂停期间多次探查不重复发送“已暂停”。
  expect(h.messages.filter(message => message === 'U校园登录已失效，请在官方窗口处理')).toHaveLength(1);
});

it('用户主动暂停后不发活动，也不自动恢复', async () => {
  const h = harness([page(studyURL)]);
  h.status.phase = 'paused';
  h.status.message = '已暂停，浏览器保留供手动处理';
  const inspect = vi.fn(async () => undefined);
  const keepAlive = vi.fn(async () => true);
  await h.run({ maxWaits: 30, inspect, keepAlive });
  expect(inspect).not.toHaveBeenCalled();
  expect(keepAlive).not.toHaveBeenCalled();
  expect(h.status.phase).toBe('paused');
});

it('页面暂时不存在时保留任务与关闭倒计时，等页面恢复后继续保活', async () => {
  const pages: Page[] = [];
  const h = harness(pages);
  const inspect = vi.fn(async () => undefined);
  const keepAlive = vi.fn(async () => true);
  const run = h.run({ maxWaits: 12, inspect, keepAlive });
  await run;
  expect(inspect).not.toHaveBeenCalled();
  expect(h.status.phase).toBe('running');
  expect(h.status.message).toBe('未找到学习页面，正在等待页面恢复');
  expect(h.status.heartbeatAt).toBeUndefined();
});

it('页面持续缺失超过宽限时间才结束保活，浏览器断开立即结束', async () => {
  const missing = harness([]);
  await missing.run({ maxWaits: KEEP_OPEN_PAGE_GRACE_MS / 1000 + 5, inspect: vi.fn() as never, keepAlive: vi.fn() as never });
  expect(missing.status.message).toBe('学习页面已关闭，保活结束');

  const gone = harness([], false);
  await gone.run({ maxWaits: 10, inspect: vi.fn() as never, keepAlive: vi.fn() as never });
  expect(gone.messages).toHaveLength(0);
});

it('优先保活内容页，其次用登录页提示重新登录，不读最后打开的空白页', () => {
  expect(pickKeepOpenPage([page(homeURL), page(loginURL), page(studyURL)], 'unipus')?.url()).toBe(studyURL);
  expect(pickKeepOpenPage([page(homeURL), page(loginURL)], 'unipus')?.url()).toBe(loginURL);
  expect(pickKeepOpenPage([page(homeURL), page(studyURL, true)], 'unipus')?.url()).toBe(homeURL);
  expect(pickKeepOpenPage([], 'unipus')).toBeUndefined();
  expect(pickKeepOpenPage([page('https://mooc1.chaoxing.com/mycourse/studentstudy')], 'chaoxing')?.url()).toContain('studentstudy');
});

it('失败分类和重试间隔覆盖真实提示，退避上限 60 秒', () => {
  expect(keepOpenBlock(new Error('U校园登录已失效，请在官方窗口处理'))).toBe('login');
  expect(keepOpenBlock(new Error('平台要求人工验证，请在官方窗口处理后继续'))).toBe('verification');
  expect(keepOpenBlock(new Error('考试或测评页面不在自动学习范围内'))).toBe('exam');
  expect(keepOpenBlock(new Error('U校园超时提示没有唯一的继续按钮，请手动处理'))).toBe('manual');
  expect(keepOpenBlock(new Error('尚未进入 U校园学习内容页，请打开教程后继续'))).toBeUndefined();
  expect(keepOpenBlock(new Error('U校园窗口已关闭'))).toBeUndefined();
  expect(keepOpenRetryDelay(1)).toBe(5000);
  expect(keepOpenRetryDelay(3)).toBe(20000);
  expect(keepOpenRetryDelay(20)).toBe(KEEP_OPEN_RETRY_MAX_MS);
  expect(KEEP_OPEN_PROBE_MS).toBe(60000);
});

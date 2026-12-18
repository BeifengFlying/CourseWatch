import type { BrowserContext, Page } from 'playwright';
import { diagnosticErrorFacts, diagnosticLocation, diagnosticReason, type DiagnosticFacts } from '../../core/src/diagnostics.js';

export type BrowserDiagnosticReporter = (event: string, stage: string, reason?: string, facts?: DiagnosticFacts) => void;

// 断网时官网会每 5 秒重试同一接口。同一失败的重复记录按 60 秒窗口合并为一条
// 并附重复次数，避免本地日志被同类条目占满后丢失其他诊断。
export const DIAGNOSTIC_REPEAT_WINDOW_MS = 60_000;

export function watchBrowserDiagnostics(context: BrowserContext, report: BrowserDiagnosticReporter) {
  const recent = new Map<string, { at: number; repeated: number }>();
  const once = (event: string, reason: string | undefined, facts: DiagnosticFacts) => {
    const key = JSON.stringify([event, reason, facts.host, facts.endpoint, facts.networkError, facts.status, facts.type, facts.method]);
    const now = Date.now();
    const previous = recent.get(key);
    if (previous && now - previous.at < DIAGNOSTIC_REPEAT_WINDOW_MS) { previous.repeated += 1; return undefined; }
    const repeated = previous?.repeated ?? 0;
    recent.delete(key); recent.set(key, { at: now, repeated: 0 });
    if (recent.size > 200) for (const [name, entry] of recent) if (now - entry.at >= DIAGNOSTIC_REPEAT_WINDOW_MS) recent.delete(name);
    return repeated ? { ...facts, repeated } : facts;
  };
  context.on('requestfailed', request => {
    if (!['document','xhr','fetch','media'].includes(request.resourceType())) return;
    const error = new Error(request.failure()?.errorText);
    const facts = {
      ...diagnosticLocation(request.url()), ...diagnosticErrorFacts(error),
      type:request.resourceType(), method:request.method(),
    };
    const reason = diagnosticReason(error), merged = once('request-failed', reason, facts);
    if (merged) report('request-failed', 'browser', reason, merged);
  });
  context.on('response', response => {
    const request = response.request();
    if (response.status() < 400 || !['document','xhr','fetch','media'].includes(request.resourceType())) return;
    const facts = {
      ...diagnosticLocation(response.url()), status:response.status(), type:request.resourceType(), method:request.method(),
    };
    const merged = once('http-error', undefined, facts);
    if (merged) report('http-error', 'browser', undefined, merged);
  });
  const watchPage = (page: Page) => page.on('pageerror', error => report('page-script-error', 'browser', diagnosticReason(error), diagnosticErrorFacts(error)));
  context.pages().forEach(watchPage);
  context.on('page', watchPage);
}

export async function reportBrowserFailure(error: unknown, stage: string, page: Page | undefined, report: BrowserDiagnosticReporter) {
  report('operation-failed', stage, diagnosticReason(error), diagnosticErrorFacts(error));
  if (!page || page.isClosed()) return;
  const frames = page.frames().slice(0,25);
  for (const [frameIndex,frame] of frames.entries()) {
    try {
      let frameVisible = true;
      for (let current = frame; current.parentFrame(); current = current.parentFrame()!) {
        const element = await current.frameElement();
        try { if (!await element.isVisible()) frameVisible = false; }
        finally { await element.dispose(); }
      }
      const facts = await frame.evaluate(() => {
        const {visible,count} = {
          visible(n: Element) { return !!n.getClientRects().length && getComputedStyle(n).visibility !== 'hidden'; },
          count(selector: string) { return [...document.querySelectorAll(selector)].filter(visible).length; },
        };
        return {
          ready:document.readyState, videos:count('video'), questions:count('.TiMu,.singleQuesId,[data-questionid],.question-item,.question-common-abs-choice,.question-common-abs-fill-blank,.uls-sc__question'),
          videoPopups:count('.ans-videoquiz,.tkTopic,[data-video-quiz-root]'),
          dialogs:count('[role=dialog],.ucm-ant-modal-wrap,.el-dialog,.ant-modal'),
          passwordFields:count('input[type=password]'),
          verificationControls:count('.geetest_panel,.yidun_popup,.captcha-container,[data-captcha],.face-recognition,[data-face-verification]'),
          chapterNodes:document.querySelectorAll('.pc-slider-content-menu .pc-slider-menu-micro,.pc-slider-content-menu .pc-slider-menu-node,[role=tree] [role=treeitem],.posCatalog_select[id^=cur],h4[id^=cur]').length,
          visibleChapterNodes:count('.pc-slider-content-menu .pc-slider-menu-micro,.pc-slider-content-menu .pc-slider-menu-node,[role=tree] [role=treeitem],.posCatalog_select[id^=cur],h4[id^=cur]'),
          loadingIndicators:count('#root-loading,[aria-busy=true],.ant-spin-spinning'),
        };
      });
      report('page-state', stage, undefined, {...diagnosticLocation(frame.url()), frameIndex, topFrame:frame===page.mainFrame(), visible:frameVisible,...facts});
    } catch { /* Detached frames are expected during SSO navigation. */ }
  }
}

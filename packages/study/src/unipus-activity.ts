// 严禁删除或修改：用户要求保留 U校园每 1 分钟自动保活、普通超时确认及暂停保护。
// 受 study-protection.json 和 verify-study-protection.mjs 校验；修改须同步保护清单和行为测试。
import type { Page } from 'playwright';
import { unipusFrames } from './unipus-page.js';
import { unipusPageKind } from '../../contracts/src/study.js';

export const studyBrowserArgs = ['--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding'];
export const UNIPUS_KEEPALIVE_INTERVAL_MS = 60 * 1000;
const lastActivity = new WeakMap<Page, number>();
const idleButtonText = /^(继续学习|继续|确定|确认|我知道了|Continue|Resume)$/i;
export const idleDialogText = /长时间未操作|长时间未点击|长时间未学习|是否继续学习|继续学习|学习超时|学习已暂停|请点确定继续使用/i;
// 官网普通空闲提示用独立的段落和按钮容器，不带 dialog 语义。只匹配同时说明
// 长时间未操作并给出继续入口的文案，避免把课程正文中的相同词语当作提示。
export const idleNoticeText = /长时间未(?:操作|点击|学习)[\s\S]{0,60}?(?:请点(?:确定|继续)|请点击|(?:确定|继续)继续?使用|是否继续)/i;
const verificationText = /人脸|验证码|验证身份|身份验证|安全验证|本人|认证|captcha/i;
// 单个 frame 在页面重挂、SPA 换路由或窗口重建期间会短暂失效；这类错误留到下一轮，
// 不影响同一页其他 frame 的保活，也不把整轮保活判为暂停。
const transientFrameError = /context was destroyed|Execution context|Frame was detached|frame got detached|Target page, context or browser has been closed|Element is not attached|Element handle is disposed|Cannot find context|Target closed|navigat/i;
const transient = (error: unknown) => error instanceof Error && transientFrameError.test(error.message);

// Use the site's normal event handlers and continue button; never construct
// time-report requests, change scores, or alter authentication/verification.
export async function keepUnipusActive(page: Page, signal?: AbortSignal, now = performance.now()): Promise<boolean> {
  const guard = async () => { signal?.throwIfAborted(); if (page.isClosed()) throw new Error('U校园窗口已关闭'); };
  await guard();
  const frames = await unipusFrames(page, true);
  if (!frames.length) return false;
  let confirmed = false;
  for (const frame of [page.mainFrame(), ...frames.filter(f => f !== page.mainFrame())]) {
    await guard();
    let dialogs;
    try { dialogs = await frame.locator('[role="dialog"]:visible,.el-dialog:visible,.modal:visible,.ant-modal:visible').all(); }
    catch (error) { if (transient(error)) continue; throw error; }
    for (const dialog of dialogs) {
      await guard();
      let text: string;
      try { text = await dialog.innerText(); }
      catch (error) { if (transient(error)) continue; throw error; }
      if (verificationText.test(text) || !idleDialogText.test(text)) continue;
      try {
        const buttons = dialog.getByRole('button', { name: idleButtonText }).filter({ visible: true });
        if (await buttons.count() !== 1 || !await buttons.isEnabled()) throw new Error('U校园超时提示没有唯一的继续按钮，请手动处理');
        await guard();
        // DOM click invokes this verified native button without browser input
        // focusing/restoring the background window.
        await buttons.evaluate(node => (node as HTMLElement).click());
        await dialog.waitFor({ state: 'hidden', timeout: 3000 });
        confirmed = true;
      } catch (error) {
        if (transient(error)) continue;
        if (error instanceof Error && /没有唯一的继续按钮/.test(error.message)) throw error;
        // 点击后提示未关闭：可能仍在等待用户，保留人工处理，不重复点击。
        if (await dialog.isVisible().catch(() => false)) throw new Error('U校园超时提示未关闭，请手动处理');
      }
    }
    let notices;
    try { notices = await frame.locator('p:visible').filter({ hasText: idleNoticeText }).all(); }
    catch (error) { if (transient(error)) continue; throw error; }
    for (const notice of notices) {
      await guard();
      let text: string;
      try { text = await notice.innerText(); }
      catch (error) { if (transient(error)) continue; throw error; }
      if (verificationText.test(text) || !idleNoticeText.test(text)) continue;
      try {
        const container = notice.locator('xpath=ancestor::div[1]');
        // 官网空闲提示的按钮 id 以 _mask_notice_id_ 开头，不是 dialog 内的角色按钮。
        let buttons = container.locator('button[id^="_mask_notice_id_"]:visible');
        if (await buttons.count() !== 1) buttons = container.getByRole('button', { name: idleButtonText }).filter({ visible: true });
        if (await buttons.count() !== 1 || !await buttons.isEnabled()) throw new Error('U校园超时提示没有唯一的继续按钮，请手动处理');
        await guard();
        await buttons.evaluate(node => (node as HTMLElement).click());
        await notice.waitFor({ state: 'hidden', timeout: 3000 });
        confirmed = true;
      } catch (error) {
        if (transient(error)) continue;
        if (error instanceof Error && /没有唯一的继续按钮/.test(error.message)) throw error;
        if (await notice.isVisible().catch(() => false)) throw new Error('U校园超时提示未关闭，请手动处理');
      }
    }
  }
  if (confirmed) for (const frame of frames) {
    await guard();
    try { await frame.locator('video,audio').evaluateAll(nodes => nodes.forEach(n => delete (n as HTMLElement).dataset.coursewatchPlayed)); }
    catch (error) { if (!transient(error)) throw error; }
  }
  if (!confirmed && now - (lastActivity.get(page) ?? -Infinity) < UNIPUS_KEEPALIVE_INTERVAL_MS) return false;
  await guard();
  // Background U校园 runs headless. Do not emulate focus or activate a target;
  // keepalive only invokes the content page's existing activity handlers.
  // Dispatch an auto-clicker-style move/press/release/click sequence inside
  // the content frame. These DOM events never move the user's pointer.
  let dispatched = 0;
  for (const frame of frames) {
    await guard();
    if (unipusPageKind(frame.url()) !== 'study') continue;
    try {
      const sent = await frame.evaluate(() => {
        const target = document.body;
        if (!target) return false;
        const base = { bubbles: true, cancelable: true, view: window, clientX: 12, clientY: 12, button: 0 };
        target.dispatchEvent(new MouseEvent('mousemove', base));
        if (typeof PointerEvent === 'function') target.dispatchEvent(new PointerEvent('pointerdown', { ...base, pointerId: 1, pointerType: 'mouse', isPrimary: true, buttons: 1 }));
        target.dispatchEvent(new MouseEvent('mousedown', { ...base, buttons: 1 }));
        if (typeof PointerEvent === 'function') target.dispatchEvent(new PointerEvent('pointerup', { ...base, pointerId: 1, pointerType: 'mouse', isPrimary: true, buttons: 0 }));
        target.dispatchEvent(new MouseEvent('mouseup', base));
        target.dispatchEvent(new MouseEvent('click', { ...base, buttons: 0, detail: 1 }));
        return true;
      });
      if (sent) dispatched += 1;
    } catch (error) { if (!transient(error)) throw error; }
  }
  // 没有真正发出活动时不计入间隔，下一轮继续尝试，避免把失败当成保活成功。
  if (!dispatched) return false;
  lastActivity.set(page, now);
  return true;
}

export async function releaseUnipusActivity(page: Page) {
  lastActivity.delete(page);
}

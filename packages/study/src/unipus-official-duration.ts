// 严禁删除或修改：U校园官网学习时长的只读解析。
import type { Page } from 'playwright';
import { StudyError, UnipusLoginRequired } from './errors.js';
import { unipusPageKind } from '../../contracts/src/study.js';
import { UNIPUS_DETAIL_TIMEOUT_MS, unipusPasswordForm } from './unipus-launch.js';

async function assertPortalLogin(page: Page) {
  if (await unipusPasswordForm(page)) throw new UnipusLoginRequired('portal');
}

const onPortal = (url: string) => {
  try {
    const uri = new URL(url), kind = unipusPageKind(url);
    return uri.origin === 'https://uai.unipus.cn' && !uri.username && !uri.password && kind !== 'login' && kind !== 'exam';
  }
  catch { return false; }
};

// Only the summary card is eligible: the per-unit table repeats the same label.
// A missing, ambiguous or unrendered value must not be reported as zero.
export async function readUnipusDurationCard(page: Page): Promise<number | null> {
  if (!onPortal(page.url())) return null;
  const candidates = await page.getByText('必修学习时长', { exact: true }).filter({ visible: true }).evaluateAll(nodes => {
    const durations: string[] = [];
    for (const node of nodes) {
      if (node.closest('table, [role=table], [role=grid]')) continue;
      for (let parent = node.parentElement, depth = 0; parent && depth < 4; parent = parent.parentElement, depth++) {
        const text = parent.innerText?.replace(/\s+/g, ' ').trim() || '';
        const match = /^必修学习时长\s*[:：]?\s*(\d{1,5}:[0-5]\d:[0-5]\d)$/.exec(text);
        if (match) { durations.push(match[1]); break; }
      }
    }
    return durations;
  });
  if (candidates.length !== 1) return null;
  const [hours, minutes, seconds] = candidates[0].split(':').map(Number);
  return hours * 3600 + minutes * 60 + seconds;
}

// Navigate to the selected book's official record tab, never to its content
// player. Opening the tab through the site's controls leaves authorization to it.
export async function readUnipusOfficialDuration(page: Page, courseName: string, timeout?: number): Promise<number> {
  const controlTimeout = timeout ?? 12000;
  await assertPortalLogin(page);
  if (!onPortal(page.url())) throw new StudyError('U校园门户尚未加载，未读取官网学时');
  const book = page.getByText(courseName, { exact: true }).filter({ visible: true });
  await book.first().waitFor({ timeout: controlTimeout }).catch(async error => {
    await assertPortalLogin(page);
    throw error;
  });
  if (await book.count() !== 1) throw new StudyError('官网有多个同名教程，未读取学时');
  await book.click({ timeout: controlTimeout });
  const context = page.context(), deadline = Date.now() + (timeout ?? UNIPUS_DETAIL_TIMEOUT_MS);
  let recordPage: Page | undefined;
  do {
    const tabs = context.pages().filter(tab => !tab.isClosed());
    for (const tab of tabs) await assertPortalLogin(tab);
    const candidates = tabs.filter(tab => onPortal(tab.url()));
    for (const tab of candidates.reverse()) {
      const title = tab.getByText(courseName, { exact: true }).filter({ visible: true });
      const record = tab.getByText('学习记录', { exact: true }).filter({ visible: true });
      // The detail page can repeat the selected title (header and breadcrumb).
      // The course entry and the record tab, not those labels, must be unique.
      if (await title.count() === 0 || await record.count() !== 1) continue;
      await record.click({ timeout: Math.max(1, deadline - Date.now()) });
      recordPage = tab;
      break;
    }
    if (!recordPage) await new Promise(resolve => setTimeout(resolve, 250));
  } while (!recordPage && Date.now() < deadline);
  if (!recordPage) throw new StudyError('所选教程未显示“学习记录”，官网学时未读取');
  const valueDeadline = Date.now() + controlTimeout;
  do {
    const seconds = await readUnipusDurationCard(recordPage);
    if (seconds !== null) return seconds;
    if (recordPage.isClosed()) break;
    await assertPortalLogin(recordPage);
    if (!onPortal(recordPage.url())) break;
    await new Promise(resolve => setTimeout(resolve, 250));
  } while (Date.now() < valueDeadline);
  throw new StudyError('官网未显示可核对的必修学习时长');
}

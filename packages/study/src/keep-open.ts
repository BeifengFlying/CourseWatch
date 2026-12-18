// 严禁删除或修改：用户要求保留 U校园定时保留页面的自动保活、失败退避重试及暂停保护。
// 受 study-protection.json 和 verify-study-protection.mjs 校验；修改须同步保护清单和行为测试。
import type { BrowserContext, Page } from 'playwright';
import { studyPageKind, unipusPageKind, type StudyPlatform, type StudyStatus } from '../../contracts/src/study.js';
import { assertPageAllowed } from './page.js';
import { StudyError, UnipusLoginRequired } from './errors.js';
import { keepUnipusActive, releaseUnipusActivity } from './unipus-activity.js';
import { unipusContentReady } from './unipus-launch.js';
import { unipusFrames } from './unipus-page.js';
// A passive local status check. It sends no heartbeat, mouse/keyboard event,
// completion report or answer to the website, and never resumes paused media.
export async function inspectKeptPage(page: Page, platform: StudyPlatform, allowIdleConfirmation = false) {
  const kind=platform==='unipus'?unipusPageKind(page.url()):studyPageKind(page.url());
  if(kind==='login')throw new Error('登录已失效，请停止后在官方窗口登录');
  if(kind==='exam')throw new Error('考试或测评不在页面保留范围内');
  if(platform==='unipus') {
    if (!(await unipusFrames(page,allowIdleConfirmation)).length || !await unipusContentReady(page)) throw new StudyError('尚未进入 U校园学习内容页，请打开教程后继续');
  } else await assertPageAllowed(page);
}

export type KeepOpenBlock = 'login' | 'verification' | 'exam' | 'manual';
export const KEEP_OPEN_CHECK_MS = 5000;
export const KEEP_OPEN_RETRY_MS = 5000;
export const KEEP_OPEN_RETRY_MAX_MS = 60000;
export const KEEP_OPEN_PROBE_MS = 60000;
// 页面暂时不存在时先等待恢复；超过宽限时间仍无页面再结束任务，避免无限挂起。
export const KEEP_OPEN_PAGE_GRACE_MS = 120000;

// 页面暂时不可用（断网、加载慢、SPA 重挂、窗口重建）退避后自动重试；
// 登录失效、人工验证、考试测评和无法确认的弹窗留给用户处理，保持暂停。
export function keepOpenBlock(error: unknown): KeepOpenBlock | undefined {
  const text = error instanceof Error ? error.message : String(error ?? '');
  if (error instanceof UnipusLoginRequired) return 'login';
  if (/考试|测评/.test(text)) return 'exam';
  if (/本人|验证|captcha|人脸|安全验证/i.test(text)) return 'verification';
  if (/登录|session|auth|账号|密码/i.test(text)) return 'login';
  if (/请手动|手动确认/.test(text)) return 'manual';
  return undefined;
}

// 连续失败按 5、10、20、40、60 秒退避，避免离线时每 5 秒重复检查和写入诊断。
export function keepOpenRetryDelay(failures: number): number {
  const step = 2 ** Math.max(0, Math.min(failures - 1, 8));
  return Math.min(KEEP_OPEN_RETRY_MS * step, KEEP_OPEN_RETRY_MAX_MS);
}

// 后台窗口可能同时存在官网首页、登录页和内容页；优先保留内容页，
// 其次用登录页确认需要用户重新登录，避免误读最后打开的空白页或弹窗页。
export function pickKeepOpenPage(pages: Page[], platform: StudyPlatform): Page | undefined {
  const open = pages.filter(page => !page.isClosed());
  if (!open.length) return undefined;
  if (platform !== 'unipus') return open.at(-1);
  const kindOf = (page: Page) => unipusPageKind(page.url());
  const study = open.filter(page => kindOf(page) === 'study');
  if (study.length) return study.at(-1);
  const login = open.filter(page => kindOf(page) === 'login');
  if (login.length) return login.at(-1);
  return open.at(-1);
}

export interface KeepOpenDeps {
  inspect: (page: Page, platform: StudyPlatform, allowIdleConfirmation?: boolean) => Promise<unknown>;
  keepAlive: (page: Page, signal: AbortSignal | undefined) => Promise<unknown>;
  release: (page: Page) => Promise<unknown>;
  pick: (pages: Page[], platform: StudyPlatform) => Page | undefined;
  wait: (ms: number) => Promise<void>;
  now: () => number;
}

const wait = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
async function defaultKeepAlive(page: Page, signal: AbortSignal | undefined) { await keepUnipusActive(page,signal); }
async function defaultRelease(page: Page) { await releaseUnipusActivity(page); }

export async function keepPageOpen(context:BrowserContext|(()=>BrowserContext),platform:StudyPlatform,status:StudyStatus,send:()=>void,stopped:()=>boolean, signal?:()=>AbortSignal, onIteration?:(pending:Promise<void>|undefined)=>void, options: Partial<KeepOpenDeps> = {}) {
  const deps: KeepOpenDeps = { inspect: inspectKeptPage, keepAlive: defaultKeepAlive, release: defaultRelease, pick: pickKeepOpenPage, wait, now: () => Date.now(), ...options };
  let nextCheck=0, failures=0;
  // 只有本循环自己判定需要用户处理时才保持暂停；用户主动暂停时不自动恢复。
  let block: KeepOpenBlock | undefined, blockedUntil=0;
  let missingSince: number | undefined;
  while(!stopped()) {
    const browserContext = typeof context === 'function' ? context() : context;
    const page = deps.pick(browserContext.pages(), platform);
    if(!page) {
      // 页面重建或窗口暂时关闭时保留任务与关闭倒计时，不立刻结束整轮保活。
      if (browserContext.browser()?.isConnected() === false) break;
      missingSince ??= deps.now();
      if (deps.now() - missingSince >= KEEP_OPEN_PAGE_GRACE_MS) { status.message = '学习页面已关闭，保活结束'; send(); break; }
      if (deps.now() >= nextCheck) {
        failures += 1;
        status.message = '未找到学习页面，正在等待页面恢复';
        nextCheck = deps.now() + keepOpenRetryDelay(failures);
        send();
      }
      await deps.wait(1000);
      continue;
    }
    missingSince = undefined;
    if (status.phase === 'paused' && signal?.().aborted) block = undefined; // 用户暂停优先于自动重试
    if (status.phase === 'paused') {
      if (!block) { await deps.wait(1000); continue; }
      // 登录失效或等待人工验证：只读探查，恢复后自动继续保活，期间不发送活动。
      if (deps.now() < blockedUntil) { await deps.wait(1000); continue; }
    } else if (deps.now() < nextCheck) { await deps.wait(1000); continue; }
    let finish!:()=>void;
    onIteration?.(new Promise<void>(resolve=>{finish=resolve;}));
    try{
      if(platform==='unipus'){await deps.inspect(page,platform,true);await deps.keepAlive(page,signal?.());status.message='U校园自动保活中；实际学时以官网记录为准';}
      else{await deps.inspect(page,platform);status.message='页面已保留；按设定时间关闭，本机状态检查不会改变平台学时';}
      // 仅在页面可用并完成本轮检查后推进心跳和下一次检查。
      failures=0;block=undefined;blockedUntil=0;status.phase='running';status.heartbeatAt=deps.now();delete status.loginRequired;nextCheck=deps.now()+KEEP_OPEN_CHECK_MS;
    }
    catch(e){
      if(!stopped() && !signal?.().aborted){
        await deps.release(page);
        const kind=keepOpenBlock(e);
        if(kind){
          block=kind;blockedUntil=deps.now()+KEEP_OPEN_PROBE_MS;nextCheck=blockedUntil;
          if(status.phase!=='paused')status.phase='paused';
          status.message=(e as Error).message;
          if(e instanceof UnipusLoginRequired) status.loginRequired=e.scope;
        }else{
          failures+=1;const delay=keepOpenRetryDelay(failures);
          status.message=`保活检查未完成，${Math.round(delay/1000)} 秒后重试：${(e as Error).message}`;
          nextCheck=deps.now()+delay;
        }
      }
    }
    finally { finish?.(); onIteration?.(undefined); send(); }
    await deps.wait(1000);
  }
}

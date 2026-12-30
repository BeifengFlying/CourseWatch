import { afterAll, beforeAll, expect, it } from 'vitest';
import { chromium, type Browser } from 'playwright';
import { readUnipusCourseCatalog } from '../packages/study/src/catalog.js';
import { diagnosticErrorFacts } from '../packages/core/src/diagnostics.js';
import { readUnipusDurationCard, readUnipusOfficialDuration } from '../packages/study/src/unipus-official-duration.js';
import { UnipusLoginRequired } from '../packages/study/src/errors.js';

let browser: Browser;
beforeAll(async () => { browser = await chromium.launch({channel:'chromium',headless:true}); });
afterAll(async () => { await browser.close(); });
const course = {id:'book',name:'模拟教程',platform:'unipus' as const};
const card = `<div><a href="/app/cmgt/resource-detail/detail-id">模拟教程</a><p>已学任务：2/10</p><p>学习进度：20%</p></div>`;

it.each([false, true])('只到官网学习记录读取汇总学时，支持新窗口 %s', async popup => {
  const context = await browser.newContext();
  try {
    const requests: string[] = [];
    await context.route('**/*', route => {
      const path = new URL(route.request().url()).pathname;
      requests.push(route.request().method() + ' ' + path);
      return route.fulfill({ contentType: 'text/html; charset=utf-8', body: path === '/home'
        ? popup ? card.replace('<a ', '<a target="_blank" ') : card
        : `<h1>模拟教程</h1><button onclick="record.hidden=false">学习记录</button><a href="/learning">继续学习</a>
           <section id="record" hidden><article><div><span>必修学习时长</span><p>03:50:05</p></div></article>
           <table><tr><th>必修学习时长</th></tr><tr><td>01:02:03</td></tr></table></section>` });
    });
    const page = await context.newPage();
    await page.goto('https://uai.unipus.cn/home');
    expect(await readUnipusOfficialDuration(page, course.name, 3000)).toBe(13805);
    expect(requests).toEqual(['GET /home', 'GET /app/cmgt/resource-detail/detail-id']);
  } finally { await context.close(); }
});

it('区别官网明确的零时长、未渲染、无效时间、重复汇总与非官网域名', async () => {
  const page = await browser.newPage();
  try {
    await page.route('**/*', route => route.fulfill({contentType:'text/html',body:'<main></main>'}));
    await page.goto('https://uai.unipus.cn/home');
    const block = (time: string) => `<div><span>必修学习时长</span><span>${time}</span></div>`;
    for (const [html, expected] of [[block('00:00:00'), 0], [block('00:61:00'), null], [block('00:00:00') + block('00:01:00'), null], [`<section hidden>${block('00:00:00')}</section>`, null]] as const) {
      await page.locator('main').evaluate((node, html) => { node.innerHTML = html; }, html);
      expect(await readUnipusDurationCard(page)).toBe(expected);
    }
    await page.goto('https://other.example/home');
    await page.locator('main').evaluate((node, html) => { node.innerHTML = html; }, block('00:00:00'));
    expect(await readUnipusDurationCard(page)).toBeNull();
  } finally { await page.close(); }
});

it.each(['loading', 'callback', 'password'])('学时查询区分详情页未加载、无表单回调和真实密码页：%s', async condition => {
  const context = await browser.newContext();
  try {
    await context.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.hostname === 'sso.unipus.cn') return route.fulfill({ contentType: 'text/html', body: condition === 'password' ? '<input type=password>' : '<main>Callback</main>' });
      if (url.pathname === '/home') return route.fulfill({ contentType: 'text/html; charset=utf-8', body: card });
      return condition === 'loading' ? route.fulfill({ contentType: 'text/html', body: '<div id=root-loading>Loading</div>' })
        : route.fulfill({ contentType: 'text/html', body: "<script>location.href='https://sso.unipus.cn/sso/login'</script>" });
    });
    const page = await context.newPage();
    await page.goto('https://uai.unipus.cn/home');
    // Only the two missing-record cases need a short deadline. The password
    // case must finish the click and redirect before checking the form.
    const timeout = condition === 'password' ? 3000 : 700;
    const result = await readUnipusOfficialDuration(page, course.name, timeout).catch(error => error);
    if (condition === 'password') {
      expect(result).toBeInstanceOf(UnipusLoginRequired);
      expect(result).toHaveProperty('scope', 'portal');
    } else {
      expect(result).toBeInstanceOf(Error);
      expect(result).not.toBeInstanceOf(UnipusLoginRequired);
      expect(result.message).not.toContain('登录');
    }
  } finally { await context.close(); }
});

it.each([false,true])('从课程卡片进入教程读取延迟加载的章节，支持新窗口 %s', async popup => {
  const context = await browser.newContext();
  try {
    let writes = 0;
    await context.route('**/*', route => {
      if (route.request().method() !== 'GET') writes++;
      const path = new URL(route.request().url()).pathname;
      const body = path === '/home' ? card : path.includes('/resource-detail/')
        ? `<h1>模拟教程</h1><button onclick="${popup ? "window.open('https://uai.unipus.cn/learning')" : "location.href='https://uai.unipus.cn/learning'"}">继续学习</button>`
        : path === '/learning' ? '<iframe src="https://ucontent.unipus.cn/course/reading"></iframe>'
        : `<article class="reading-content">模拟正文</article><script>setTimeout(()=>document.body.insertAdjacentHTML('beforeend','<aside class="pc-slider-content-menu"><div class="pc-slider-menu-node" data-id="unit1"><span>Unit 1</span><div class="pc-slider-menu-micro active" data-id="reading" data-completed="true"><span class="pc-menu-node-name">Reading</span></div><div class="pc-slider-menu-micro locked" data-id="listen">Listening</div></div></aside>'),400)</script>`;
      return route.fulfill({contentType:'text/html; charset=utf-8',body});
    });
    const page = await context.newPage(); await page.goto('https://uai.unipus.cn/home');
    const progress = await readUnipusCourseCatalog(page,course,3000);
    expect(progress).toMatchObject({completed:2,total:10,percent:20,chapters:[
      {id:'reading',name:'Reading',complete:true,locked:false,path:[{id:'unit1',name:'Unit 1'}]},
      {id:'listen',name:'Listening',complete:null,locked:true},
    ]});
    expect(writes).toBe(0);
  } finally { await context.close(); }
});

it('正文已加载但没有目录时返回具体阶段，不以卡片进度作为目录成功', async () => {
  const page = await browser.newPage();
  try {
    await page.route('**/*', route => route.fulfill({contentType:'text/html; charset=utf-8',body:
      new URL(route.request().url()).pathname === '/home' ? card.replace('/app/cmgt/resource-detail/detail-id','https://ucontent.unipus.cn/course/reading') : '<article class="reading-content">模拟正文</article>'}));
    await page.goto('https://uai.unipus.cn/home');
    const error = await readUnipusCourseCatalog(page,course,350).catch(error => error);
    expect(error.message).toContain('章节目录未加载');
    expect(diagnosticErrorFacts(error)).toMatchObject({failureStage:'unipus-catalog',step:'read-chapter-directory'});
  } finally { await page.close(); }
});

it('教程登录失效或要求人工验证时保留失败，不返回空目录成功', async () => {
  for (const content of ['<input type="password">','<article class="reading-content">正文</article><div data-captcha>验证</div>']) {
    const page = await browser.newPage();
    try {
      await page.route('**/*', route => route.fulfill({contentType:'text/html; charset=utf-8',body:
        new URL(route.request().url()).pathname === '/home' ? card.replace('/app/cmgt/resource-detail/detail-id','https://ucontent.unipus.cn/course/reading') : content}));
      await page.goto('https://uai.unipus.cn/home');
      await expect(readUnipusCourseCatalog(page,course,350)).rejects.toThrow(content.includes('password') ? '重新登录' : '人工验证');
    } finally { await page.close(); }
  }
});

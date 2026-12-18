// 关闭时间持久化检查：切到其他设置分区或重新打开面板后，用户设定不被重置为默认 30 分钟。
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {chromium} from 'playwright';
import {createServer} from '../apps/local-service/src/server.ts';
import {StudyConfig,UNIPUS_STUDY_NOTICE_VERSION,initialStudyStatus} from '../packages/contracts/src/study.ts';
const dir=mkdtempSync(join(tmpdir(),'cw-close-minutes-')),port=17349,token='close-minutes-fixture-'.repeat(5);
process.env.COURSEWATCH_NATIVE_TOKEN=token;
const server=await createServer({dir,port,test:true});
const saved=server.store.get(`platform:unipus`,{});
server.store.set(`platform:unipus`,{...saved,added:true,loginStatus:'logged_in'});
server.engine.rememberCourse('unipus',saved.accountId,'resource:1','设置测试教程');
server.engine.selectCourses('unipus',saved.accountId,server.engine.courses().filter(c=>c.platform==='unipus').map(c=>c.id));
server.store.set('studyConfig:unipus',StudyConfig.parse({enabled:true,noticeVersion:UNIPUS_STUDY_NOTICE_VERSION}));
await server.app.listen({host:'127.0.0.1',port});
const browser=await chromium.launch({headless:true,channel:'chromium'});
try{
  const context=await browser.newContext({viewport:{width:1060,height:720}});
  await context.addInitScript(t=>localStorage.setItem('coursewatch-client-token',t),token);
  const page=await context.newPage(),starts=[];
  await page.route('**/api/study/unipus/start',r=>{starts.push(r.request().postDataJSON());return r.fulfill({json:{...initialStudyStatus(),phase:'running',operation:'keep-open',message:'U校园自动保活中'}});});
  await page.goto(`http://127.0.0.1:${port}/?desktop=1`);
  await page.getByRole('button',{name:'U校园 AI 版',exact:true}).click();
  const study=page.getByRole('region',{name:'U校园自动学习',exact:true});
  await study.getByRole('button',{name:'开始保活',exact:true}).waitFor();
  await study.locator('.study-launch-options summary').click();
  const input=study.getByLabel('自动关闭（分钟，0 为不设限）');
  await input.fill('600');
  await study.getByRole('button',{name:'开始保活',exact:true}).click();
  assert.equal(starts.at(-1).closeAfterMinutes,600);
  assert.equal(await input.inputValue(),'600');
  // 重新加载页面后重新打开面板：设定值仍为 600，而非默认 30。
  await page.reload();
  await page.getByRole('button',{name:'U校园 AI 版',exact:true}).click();
  const reopened=page.getByRole('region',{name:'U校园自动学习',exact:true});
  await reopened.getByRole('button',{name:'开始保活',exact:true}).waitFor();
  await reopened.locator('.study-launch-options summary').click();
  assert.equal(await reopened.getByLabel('自动关闭（分钟，0 为不设限）').inputValue(),'600');
  await reopened.getByRole('button',{name:'开始保活',exact:true}).click();
  assert.equal(starts.at(-1).closeAfterMinutes,600);
  console.log(JSON.stringify({closeAfterMinutes:600,persistedAfterReload:true}));
}finally{await browser.close();await server.app.close();rmSync(dir,{recursive:true,force:true});}

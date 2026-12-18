import { it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
// @ts-expect-error Node build gate is a standalone JavaScript module.
import { verifyStudyProtection, REQUIRED_PROTECTED_FILES } from '../scripts/verify-study-protection.mjs';
const read = (path: string) => readFileSync(path,'utf8');
const sha256 = (source: string) => createHash('sha256').update(source).digest('hex');
it('核心学习自动化与保活清单通过，删除、意外修改、缺少标记及移除入口均阻止构建',()=>{
 expect(verifyStudyProtection()).toMatchObject({protectedFiles:REQUIRED_PROTECTED_FILES.length});
 expect(()=>verifyStudyProtection((path:string)=>{if(path.endsWith('video-quiz.ts'))throw new Error('missing');return read(path);})).toThrow('缺失');
 expect(()=>verifyStudyProtection((path:string)=>read(path)+(path.endsWith('unipus-activity.ts')?'\n// changed':''))).toThrow('发生变化');
 expect(()=>verifyStudyProtection((path:string)=>path.endsWith('/manager.ts')?read(path).replace('const unplannedKeepOpenExit','const removedKeepOpenExit'):read(path))).toThrow('发生变化');
 expect(()=>verifyStudyProtection((path:string)=>{
  if(path==='packages/study/study-protection.json'){
   const manifest=JSON.parse(read(path));
   manifest.files['packages/study/src/manager.ts']=sha256(read('packages/study/src/manager.ts').replace('// 严禁删除或修改','// changed'));
   return JSON.stringify(manifest);
  }
  return path==='packages/study/src/manager.ts'?read(path).replace('// 严禁删除或修改','// changed'):read(path);
 })).toThrow('缺少严禁修改标记');
 expect(()=>verifyStudyProtection((path:string)=>{
  if(path!=='packages/study/study-protection.json')return read(path);
  const manifest=JSON.parse(read(path));delete manifest.files['packages/study/src/manager.ts'];return JSON.stringify(manifest);
 })).toThrow('保护清单缺少核心学习模块');
 expect(()=>verifyStudyProtection((path:string)=>{
  if(path!=='packages/study/study-protection.json')return path.endsWith('/worker.ts')?read(path).replace('await solveVideoQuizzes','await disabledVideoQuizzes'):read(path);
  const manifest=JSON.parse(read(path));manifest.files['packages/study/src/worker.ts']=sha256(read('packages/study/src/worker.ts').replace('await solveVideoQuizzes','await disabledVideoQuizzes'));return JSON.stringify(manifest);
 })).toThrow('入口缺失');
});

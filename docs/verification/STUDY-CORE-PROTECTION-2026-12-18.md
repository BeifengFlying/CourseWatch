# 核心学习自动化代码保护

日期：2026-12-18，Asia/Shanghai。基线为 0.2.44 源码快照。

## 保护范围

受保护实现模块由 4 个扩展到 12 个，连同校验脚本和 12 个行为测试，共 25 个文件按 SHA-256 固定：

- 原有：`video-quiz.ts`、`unipus-activity.ts`、`keep-open.ts`、`unipus-window.ts`。
- 学习通：`worker.ts`、`page.ts`。
- 共享调度与计时：`manager.ts`、`timing.ts`。
- U校园：`unipus-worker.ts`、`unipus-page.ts`、`unipus-launch.ts`、`unipus-official-duration.ts`。
- 校验脚本：`scripts/verify-study-protection.mjs`。
- 行为测试：`study-automation.test.ts`、`study-keep-open.test.ts`、`unipus-window.test.ts`、`study-lifecycle.test.ts`、`unipus-background-runtime.test.ts`、`unipus-study.test.ts`、`unipus-launch.test.ts`、`unipus-catalog.test.ts`、`study-browser.test.ts`、`study-tasks.test.ts`、`study-timing.test.ts`、`study-protection.test.ts`。

受保护实现文件首行均为“严禁删除或修改”注释。校验器内置核心文件清单，从保护清单删除任一核心文件或删除首行标记都会失败。校验器自身也按 SHA-256 固定。

## 入口与行为校验

`packages/study/study-protection.json` 固定 18 组入口或关键行为标记，覆盖：

- 学习通视频弹题调用、答案填写与提交、后台保留页面。
- U校园保活调用、1 分钟间隔、点击序列、空闲提示段落与 `_mask_notice_id_` 按钮确认。
- 定时关闭截止时间、关闭定时器、状态心跳、保活进程提前退出处理。
- U校园入口等待、官网学时读取及目录采集调用。
- 自动关闭时间持久化键、启动请求携带的 `closeAfterMinutes` 和契约中的 0–1440 分钟校验。
- 测试入口、服务端构建、macOS／Windows 打包前的保护校验。

## 验证

- `npm run check:study-protection`：25 个受保护文件、18 组入口通过。
- `npm run typecheck`：通过。
- `npm test -- --maxWorkers=2`：59 个测试文件、416 项测试通过。
- `tests/study-protection.test.ts` 验证：模块缺失、受保护文件改动、核心文件从清单移除、首行标记缺失或调用入口丢失均触发错误。

## 限制

- 未升级版本，未构建或安装新包；保护在 `pretest`、服务端编译和 macOS／Windows 打包入口执行。
- 有源码修改权限者仍可同时修改实现、校验脚本和清单，本机制不是不可篡改的访问控制。

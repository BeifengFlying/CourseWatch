# 0.2.44 打包验证

日期：2026-12-15，Asia/Shanghai。目标版本：0.2.44（内部构建字段 44）。本次只做 macOS arm64 打包，未发布、未替换本机已运行应用。

## 修改范围

- U校园保活周期由每 5 分钟改为每 1 分钟。
- 保活活动由单次合成 `mousemove` 改为连点器式序列：`mousemove`、`pointerdown`／`mousedown`、`pointerup`／`mouseup`、`click`。事件仍在官方内容 iframe 的 `document.body` 上分发，不调用 Playwright 鼠标输入、不移动系统指针、不请求窗口置前。
- 空闲提示识别增加普通段落容器：文案匹配 `长时间未操作／未点击／未学习` 并带继续入口时，从最近一级 `div` 中查找唯一的 `_mask_notice_id_` 按钮或继续／确定按钮，核对可用后通过 DOM click 确认。原有带 `role="dialog"` 等语义的提示路径保留。
- `idleDialogText` 和 `unipus-page.ts` 的提示文案增加 `长时间未点击`、`请点确定继续使用`。
- U校园开启说明同步为每 1 分钟模拟鼠标移动和点击；说明版本改为 `2026-12-15.u1`，更新后需重新阅读确认，模型配置和 Key 保留。

## 问题依据

- 本机诊断日志（`~/Library/Application Support/CourseWatch/diagnostics.jsonl`）：2026-12-15 10:08:08 启动 U校园保活，`closeAfterMinutes: 30`；10:38:09 退出，`elapsedMs: 1800044`，由父进程定时关闭结束。此前 2026-12-14 18:42:27 启动的保活配置为 600 分钟，运行至 21:54:16 由停止请求结束，持续 3 小时 11 分。最近一次 30 分钟结束对应设定的关闭时间，本机日志不支持“关闭时间超过 30 分钟被忽略”。
- 本机 0.2.43 服务端 `unipus-activity.js` 仍为 `UNIPUS_KEEPALIVE_INTERVAL_MS = 5 * 60 * 1000`，活动只分发 `mousemove`；提示识别只查询 `[role="dialog"]`、`.el-dialog`、`.modal`、`.ant-modal`。
- 公开的 U校园挂机脚本说明官网约每 30 分钟出现一次“长时间未操作／未点击”提示，提示正文为“由于你长时间未操作，请点确定继续使用。”，按钮 id 以 `_mask_notice_id_` 开头。该结构不带 dialog 角色时，原选择器不会识别；仅分发合成 `mousemove` 也不能确认官网是否将其计为用户活动。本轮按该结构增加提示容器识别和每分钟点击序列。

## 功能验证

- `tests/study-automation.test.ts`：验证 60 秒间隔（59999 毫秒不触发、60000 毫秒触发）、每分钟一次鼠标移动／按下／抬起／点击序列、不调用浏览器鼠标输入和置前接口、`role="dialog"` 超时提示确认、普通段落提示容器 `_mask_notice_id_` 确认、`长时间未点击` 提示确认，以及验证提示不自动点击。
- `tests/unipus-window.test.ts`：间隔断言同步为 60 秒；原页面请求 focus／popup 后仍只使用原后台浏览器的检查保持通过。
- `npm run typecheck`：通过。
- `npm test -- --maxWorkers=2`：59 个测试文件、416 项测试通过；`pretest` 的受保护学习逻辑校验为 7 个文件、10 个入口通过。
- 未运行界面脚本；本轮只修改 U校园说明文字和说明版本，未修改控件布局。

## 安装包

- 构建命令：`npm run build:mac`，arm64。
- 包内版本：`CFBundleShortVersionString` 为 0.2.44，`CFBundleVersion` 为 44。
- 包内服务端 `unipus-activity.js` 含 `UNIPUS_KEEPALIVE_INTERVAL_MS = 60 * 1000`、`idleNoticeText` 和 `_mask_notice_id_` 提示处理；网页产物包含更新后的 U校园说明文字。
- 上游原文件 284 个校验通过；运行时及 SQLite、更新检查、精简版、安装包集成检查通过。
- 签名：临时签名（adhoc），未通过 Apple 公证；`hdiutil verify` 通过。
- 界面依赖许可缺件（@css-render/plugin-bem、@css-render/vue3-ssr、css-render、vdirs）为既有事项，构建时继续提示需在分发前补齐，见 [许可核查](../legal/RELEASE_LICENSE_REVIEW.md)。
- 历史安装包 0.2.37–0.2.43 及校验文件保留未覆盖。

| 文件 | 字节数 | SHA-256 |
| --- | ---: | --- |
| `CourseWatch-0.2.44-mac-arm64.dmg` | 64621817 | `2a6617f3c18db0e0d6fc7cba64231310dba7c21c7cf9090ec8ec387544b510dd` |

## 未包含与未验证

- 本轮仅构建 Apple Silicon 包；Intel 包与 Windows 包未构建，Windows 下载入口保持留空。
- 未上传 GitHub Releases，未创建标签，未替换本机 `/Applications/CourseWatch.app`（当前运行 0.2.43）。
- 未在真实 U校园课程中做跨 30 分钟的长时间复测；合成 DOM 事件是否被官网统计为有效活动、提示容器是否与当前线上 DOM 完全一致、官网学时是否连续累计，均待安装后实际运行确认。
- 未提交 Git；工作区原有 0.2.38–0.2.43 未提交改动保持原状并随本次构建进入安装包。

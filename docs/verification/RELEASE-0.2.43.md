# 0.2.43 打包验证

日期：2026-12-14，Asia/Shanghai。目标版本：0.2.43（内部构建字段 43）。本次只做 macOS arm64 打包，未发布、未替换本机已安装应用。

## 修改范围

- 修复 U校园“自动关闭”分钟数未保存：此前面板重新加载、切换设置分区或重开窗口后关闭时间回到默认 30 分钟，600 分钟设定在再次启动时实际发送 30 分钟。
- 关闭时间按平台存入本机 `localStorage`（键 `coursewatch-study-close-minutes:<platform>`），仅接受 0–1440 的整数；重新打开面板后沿用该值并随启动请求提交，未保存过时保持默认 30 分钟。

## 问题依据

本机诊断日志（`~/Library/Application Support/CourseWatch/diagnostics.jsonl`）：

- 18:42:27 启动保活，`closeAfterMinutes: 600`；21:54:16 由停止请求结束（阶段 `stopping`，运行 3 小时 11 分），并非 600 分钟定时到期。
- 21:54:24 再次启动时记录的 `closeAfterMinutes: 30`，说明界面重新打开后把关闭时间重置为默认值；21:54:47 内容页跳转到 `sso.unipus.cn` 登录页后暂停。
- 用修复前的 0.2.42 网页产物复现：填入 600 并启动时请求为 600；刷新页面重新打开面板后输入框回到 30，启动请求也为 30。

## 功能验证

- 新增 `scripts/check-study-close-minutes.mjs`：在本地夹具服务与无头浏览器中填入 600 并启动，断言启动请求 `closeAfterMinutes: 600`；重新加载页面后再次打开面板，输入框仍为 600，启动请求仍为 600，输出 `{"closeAfterMinutes":600,"persistedAfterReload":true}`。修复前同一脚本在刷新后得到 30。
- `npm test`：59 个文件、414 项测试通过；`npm run typecheck` 通过；受保护学习逻辑 7 个文件、10 个入口校验通过。

## 安装包

- 构建命令：`npm run build:mac`，arm64。
- 包内版本：`CFBundleShortVersionString` 为 0.2.43，`CFBundleVersion` 为 43。
- 包内网页产物含 `coursewatch-study-close-minutes` 持久化逻辑；服务端 `keep-open.js` 仍含 `KEEP_OPEN_PAGE_GRACE_MS = 120000` 及 0.2.42 的退避重试。
- 第三方原文件 284 个校验通过；包内运行时与 SQLite、更新检查、精简版启动关闭、安装包集成检查通过。
- 签名：临时签名（adhoc），未通过 Apple 公证；DMG `hdiutil verify` 通过，只读挂载后卷根仅含应用与 Applications 快捷方式。
- 历史安装包 0.2.37–0.2.42 及校验文件保留未覆盖。

| 文件 | 字节数 | SHA-256 |
| --- | ---: | --- |
| `CourseWatch-0.2.43-mac-arm64.dmg` | 65994909 | `be25e58a18e74c8d6ee26d6de961fd4e563206f8fe9ca0ce2271db2a6459416c` |

## 未包含与未验证

- 本轮仅构建 Apple Silicon 包；Intel 包与 Windows 包未构建，Windows 下载入口保持留空。
- 未上传 GitHub Releases，未创建标签。
- 未替换本机 `/Applications/CourseWatch.app`（仍为 0.2.41）；600 分钟实机长时间运行未在本轮复测。
- 21:54:16 结束的 600 分钟任务由停止请求触发，本轮未改动停止逻辑；U校园登录过期后暂停、重新登录后自动继续的行为来自 0.2.42 的改动，本轮未实机复测。
- 本文件在打包完成后补录，不包含在 0.2.43 安装包内。

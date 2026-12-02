# collab-workflow

由宿主模型驱动的项目协作框架，适配 DSH、Codex 和 ZCode。插件提供技能；模型按项目规则与用户授权建立项目内 `.collab/`，复验默认关闭，可按重卡或阶段配置。

当前公开试用版 **0.3.5**，自有内容采用 [0BSD](LICENSE)，Copyright © 2026 Chxboy。第三方内容保留 MIT 许可，见 [声明](plugins/collab-workflow/THIRD_PARTY_NOTICES.md)。

0.3.5 处理 0.3.4 首次接入反馈：绝对路径/行尾/白名单前置、`ledgerBinding` 环境告警、checker 输出分列 `structure`/`runtime_verified`/`ledger_bound`；协议仍 0.1.0/schema2。发行说明见 [docs/RELEASE_0.3.5.md](docs/RELEASE_0.3.5.md)。

## 六个技能
- collab-onboard：新项目接入及已有项目续接。
- collab-upgrade：用户主动检查、升级、恢复或回退项目框架版本。
- collab-design：按问题选用设计方法，保留项目权威与授权。
- collab-completion-check：完成前核对范围和证据。
- collab-parallel-work：有授权与能力时分派独立子任务。
- collab-context-handoff：提供带文件锚和边界的交接。

## 安装与使用
从 GitHub Releases 下载 ZIP 并完整解压到稳定目录。Codex/ZCode 选择解压后的市场根目录；DSH 选择其中 `plugins/collab-workflow`。具体见 [宿主说明](docs/HOSTS.md)。
新项目说“在当前项目接入协作框架”；已有项目说“检查当前协作框架版本，只检查，不修改”。宿主插件更新不会自动迁移项目；明确请求升级后才应用计划。见 [升级说明](docs/UPGRADE.md)。

## 验证范围
0.3.0：DSH/ZCode 六技能原生发现与加载已由使用者回报通过；Codex 保留 0.1.0，0.3 系列原生加载未验证。0.3.1 增加公开许可、发布文档、0.3.0 升级兼容和可独立运行的测试夹具；本版原生加载尚未复验。
DSH 受限权限下旧账本读取助手有 EPERM 历史；完全访问下曾成功。跨宿主通信不属于验收范围。包检查不等于真实宿主验证，配置中的 scope/review 不构成运行时权限强制。

## 维护与测试
唯一源码在 `plugins/collab-workflow`；固定协议版本 0.1.0、项目 schema2。Node.js 22 或更新版本，无需安装运行依赖。
```text
node tools/build.mjs
node plugins/collab-workflow/scripts/check-package.mjs
node tests/upgrade.test.mjs <绝对路径：本仓.collab/testing/runs/唯一run/workspace/尚不存在的输出目录>
```
测试使用仓库内旧版脚本与安装记录夹具，固定资源由当前包提供并按可信指纹验证；输出与失败原件保留，不测试业务任务。自定义旧包也可依次作为额外参数传入。
发布快照按版本另建目录，不覆盖已安装旧包。`.collab/` 是本地私有证据与备份，不进入公开仓库。使用方式及维护边界见 [维护说明](docs/MAINTENANCE.md)。

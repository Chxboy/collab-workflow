# 协作框架技能插件 0.3.1
本版纳入设计路由与通用设计方法；旧发行快照保持原样。接入、委托设计与交接时按 [项目角色路由](references/role-routing.md) 选择项目实际采用的规则。
入口：启用插件后说“在当前项目初始化协作框架”，或调用 collab-onboard。宿主模型读取项目，再用原生文件工具建立 .collab；插件加载本身不会写项目。
0.3.1 含接入、主动升级、设计与三份协作方法，共六个 skill。协议仍为 0.1.0、配置 schema 仍为 2，22 件 resources 与旧 CLI 字节保留。插件加载不写项目，没有后台派工。
首次接入、已有项目续接的精确步骤都在 skills/collab-onboard/SKILL.md。设计方案、结构取舍或缺口评估按需用 [collab-design](skills/collab-design/SKILL.md)，方法按任务需要加载，不要求全部常驻。
兼容范围见 HOSTS.md，来源与取舍见 SKILL_SELECTION.md、THIRD_PARTY_NOTICES.md、ADAPTATIONS.md。
本插件不声称运行时强制scope或可选复验gate；工具能力与本任务授权须由模型核对。
自有内容采用 [0BSD](LICENSE)，Copyright © 2026 Chxboy；第三方内容按 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) 保留各自 MIT 许可。公开发行包含此许可；旧版快照保留原样。
包检查：node scripts/check-package.mjs；项目检查：node scripts/check-project.mjs ABSOLUTE_PROJECT_ROOT --initial。
固定payload在resources/，源码来源在payload.lock.json；包完整性在package.manifest.json。上游未改原件位于third_party，文件名SOURCE.md避免额外skill发现。

已有项目升级请主动调用 collab-upgrade。先执行 `node scripts/upgrade.mjs inspect ABSOLUTE_PROJECT_ROOT`，只读输出绑定项目与包指纹的计划。用户明确升级请求即允许无冲突地保存计划并 apply；仅检查请求停在输出，新增授权冲突才询问。支持可信 0.1.0、0.2.0 或 0.3.0 到 0.3.1：核对两份托管脚本，更新 checker 和 installation.json，ledger-read 字节保持；配置、账本、项目业务文件保留。恢复用 `resume PROJECT --transaction ID`，回退用 `rollback PROJECT --transaction ID`，恢复到实际来源版本；备份与隔离件保留在项目 `.collab/artifacts/upgrades/`。旧事务由原包处理。升级会调用包内可信检查器，不启动孙子进程；旧 ledger-read.mjs 的 DSH 限权行为沿袭。

新接入由宿主模型复制 installation.template.json 到 .collab/installation.json。该记录和项目实际文件一起核验；同版仍检查托管字节。构建命令 `node scripts/build-package.mjs` 只重建本包元数据，无需历史测试目录。0.3.1 的三宿主实机发现与加载尚未验证，0.1.0 历史范围见 HOSTS.md。

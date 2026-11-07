# 项目主动升级

更新宿主插件只提供新版skill；已有项目沿用自己的版本。用户在项目中说“检查当前协作框架版本”时只运行inspect，不写项目；明确说“升级当前项目”才应用检查所得计划。

0.3.1 支持可信 0.1.0、0.2.0 或 0.3.0、schema2 和协议 0.1.0；核对两份托管脚本，更新 checker 和 installation.json，ledger-read 字节保持。29 个已知文件及旧版 installation 按随包 compat 指纹识别；0.2.0 指纹直接取自冻结发行 project-release.json，未知/本地更改拒绝，不执行旧项目未核真的代码。用户配置、宿主绑定、非空账本、testing owner、交接和业务文件保留。

入口为collab-upgrade。inspect返回计划，apply前校验项目绑定、包指纹和全部before值。所有备份与暂存齐全后才替换；installation最后写。事务位置为.collab/artifacts/upgrades，属于文件操作记录，不是协作任务账本。

中断可显式 resume；只接受已知旧/新值，第三种内容拒绝。准备备份尚未完成时报告 PREPARATION_INCOMPLETE，保留目录人工核对，不猜测恢复。用户请求 rollback 时恢复真实来源版本：0.1.0 原先不存在的 installation 移入 quarantine；0.2.0/0.3.0 恢复原记录字节。不删除任何字节。回退后可再次升级并创建新代次事务。旧版已生成的事务仍由原包处理，不能拿新版助手重解释旧事务。

目标文件与transaction.json先写同目录唯一临时文件，核对完整字节后rename替换；中断留下的临时文件保留。此设计处理操作之间的进程中断，不承诺断电持久性。rolling_back只能继续rollback，不能resume反向升级；未知事务状态拒绝。单独check-project提供结构和自报哈希检查，发行身份由upgrade的固定可信发布清单认定。

该工具不提供自动并发锁或进程间调度；模型应确认没有其他会话同时改动框架托管文件再应用。文件哈希是完整性校验，不是数字签名或远端身份认证。DSH受限权限下旧ledger-read嵌套子进程问题沿袭；升级核验使用进程内checkProject。

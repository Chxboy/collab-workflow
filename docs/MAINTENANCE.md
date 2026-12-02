# 维护与发行

plugins/collab-workflow 是插件唯一维护源码；tools/build.mjs 根据 package.json 生成清单。resources 为固定协议/schema/CLI 载荷，compat 保存受支持旧版本的可信文件指纹，不从项目自报锁重建它。
发布前更新版本、兼容清单、检查器支持范围与对应测试；构建后检查包。宿主更新与项目主动升级分别验证。每个版本保持独立不可变目录，尤其保留 DSH 链接安装所依赖的旧目录。
发布或交接前的知识收尾检查见 [KNOWLEDGE_AUDIT.md](KNOWLEDGE_AUDIT.md)；机械部分运行 `node tools/check-knowledge.mjs`。
测试夹具放 tests/fixtures，生成数据放 .collab/testing/runs，后者不公开。已纳入本仓的自有旧版测试脚本也适用根 LICENSE；第三方许可按单独声明处理。
发布范围仅含源码、公开文档、测试、适配候选和许可。以显式文件列表暂存；公开前检查私有路径、凭据、个人记录及历史数据。项目进度和原始会话不随发行。
每个 Release 列明包级、隔离测试和实际宿主测试的分别范围；旧版宿主结果不自动继承为新版结果。

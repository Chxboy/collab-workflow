# 维护规则

先读 README.md 与 docs/MAINTENANCE.md。插件源码在 plugins/collab-workflow，固定 resources 与第三方原件保持指纹；授权变更时另行设计兼容迁移。
设计相关任务读 docs/DESIGN_ROUTING.md。项目现有明确规则与本次用户授权决定适用范围，不默认加载个人协作技能。
测试写本仓 .collab/testing/runs 下独立 run，保留失败原件，不删除文件。修改后构建并运行相关有限检查，报告实际验证范围。
项目升级由用户主动发起，保留配置、账本和证据。提交与发布遵守当前用户授权，明确路径暂存，不发布 .collab、个人记忆或宿主配置。

---
name: collab-context-handoff
description: 协作长会话需要压缩或交接时，生成带文件锚、授权边界和下一步的项目接续摘要；适配 context-compression。
---
# 可复算的接续摘要
来源：muratcankoylan/Agent-Skills-for-Context-Engineering，9ff0c99108b36d3b886defd825d8ac1f47dba374。MIT许可及原件见 ../../THIRD_PARTY_NOTICES.md。
恢复或编写交接前读 [项目角色路由](../../references/role-routing.md)，核定并记录项目实际采用的规则路径；仅有testing或skill可见性不能证明已接入。
读取项目现有handoff、授权交接索引与适用的当前账本。增量补充本轮变化，保持先前仍有效的限制和失败记录，避免每次重写丢失轨迹。
摘要包含：用户目标；当前授权；采用版本；账本指针；创建/修改/只读文件及锚；实际验证命令与范围；失败原件；已定决策及前提；未完成项和下一步。
已接入项目只更新获授权的 .collab/handoff.md；无合法实例时使用既有授权交接索引或直接返回摘要。不为交接初始化配置、另建任务账本、个人记忆或模型专属状态库。
完成后用三个问题自检：新会话能找到实际产物吗、知道哪些动作获授权吗、能从账本与证据继续剩余工作吗。未知事实明确标注，不用摘要推定完成。

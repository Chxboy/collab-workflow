# 最小记录模板 0.1.0
## 任务
task_id / project_id / 目标 / task_kind(light|heavy|stage) / 采用协议版本 / scope(read,write,protected) / authority_docs / 验收条件 / 产物位置 / 回写入口 / 实际执行者 / 本次授权依据 / 选用skill与指纹。
## 回单
task_id / 实际执行者 / 代录者 / code,verification,decision（三态与对应证据）/ verdict或REPORT / 结论范围 / 已验证分母 / commands+环境口径+exit / 原始日志与产物锚（显式副本路径＋修复前完整 sha256＋失效声明，缺一不通过）/ 未完成项。
## 复验委托
requestId / project_id / task_id / 冻结清单与交付指纹 / 协议版本 / 接收hostId+endpoint+transport / 当前binding / 本任务通信授权 / 验收判据 / 允许读写范围 / 项目内测试run / 返回位置 / 独立性说明。
事件依次记录 prepared、sent、acknowledged、result_received；缺确认保留缺口。结果记录 PASS_SCOPED/FAIL/未完成与具体证据，最终gate由裁决登记。
## 交接
采用版本与配置位置 / 当前账本入口 / 未完成任务 / 已有产物与复跑命令 / 缺失依赖 / 授权边界 / 已触发复验与消费状态 / 下一动作与责任人。
交接引用账本，不成为第二份状态机。

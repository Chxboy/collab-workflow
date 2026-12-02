# 外厂 CLI 的审计/调研边界

> 依据：2026-12-02 实测（`测试仓库/独立审计单元-审计侧测试.md`、`runs/audit-probe-1796199218/`）。外厂 CLI 指 agy、doubao、Codex 等非宿主自带执行器。

## 定位

外厂 CLI **只做独立审计/调研**，不做执行层或设计层权威。

- 执行层需要写权与 scope 机械保证；外厂 CLI 的沙箱挡不住外写/联网（`agy --sandbox` 实测可写 workspace 外、`curl.exe` 返回 200；豆包 `always_allow` 也可外写）。
- 设计层需要方向权威；外厂 CLI 只出评审/建议，方向仍归设计位与用户。
- 审计/调研输出是报告/证据，不是状态变更；可由裁决复核后使用。

## 审计单元

最小对象：

```
subject(repo/ref/files_sha256/frozen_at) + criteria(per_item|distribution)
+ scope(read, write=[], test_run) + backend(vendor/version/session)
+ independence(actor_id, separated_from, memory_base=off, shared_context=false)
+ artifacts(brief, evidence_pack, result) + result(verdict, findings[anchor,repro], unverified)
```

规则：

- 对象先冻结、前后哈希；审计不得改对象，`subject_unchanged` 必须为真。
- 只读、不写账本、不派生代理；clean-room 审计关记忆底座（relay MCP＋技能＋本机 relay 配置）。
- 结果只能是 `PASS_SCOPED / FAIL / incomplete`；发现必须带锚与复算命令；审计方不自裁，最终 gate 归裁决。
- 审计包必须自足：回单/失效声明/fixture/时间戳进包；缺件只能判 `UNVERIFIED`，不能补猜。
- 标注两类：`clean-room`（独立会话、记忆底座关）与 `context-assisted`（用了记忆底座/共享上下文）；后者不得自称独立审计。

## 调研侧

- 输出报告与来源，不改项目状态；记忆底座可用但需披露。
- 事实/推测分开；关键结论带来源锚。

## 硬隔离

- `--sandbox`、permission-mode 都不是安全边界；同机只能按“可信审计”处理并明示残余风险。
- 需要硬隔离时用 VM/Windows Sandbox/Linux 容器（`--network none`）/独立低权用户＋防火墙；本机无管理员时该项不可用。

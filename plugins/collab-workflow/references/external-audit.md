# 外厂 CLI 的审计/调研边界

> 依据：2026-12-02 实测（`测试仓库/独立审计单元-审计侧测试.md`、`runs/audit-probe-1796199218/`）。外厂 CLI 指 agy、doubao、Codex 等非宿主自带执行器。

## 定位

外厂 CLI **默认只做独立审计/调研**；在 OS 笼内且重测通过时，可当执行体（**仍不做设计权威**）。

- 执行层需要写权与 scope 机械保证。外厂 CLI 自带 `--sandbox`/permission-mode 挡不住外写/联网（`agy --sandbox` 实测可写 workspace 外、`curl.exe` 返回 200；豆包 `always_allow` 也可外写），所以**无笼不得当执行体**；有 OS 笼（见下「硬隔离」）才可。
- 设计层需要方向权威；外厂 CLI 只出评审/建议，方向仍归设计位与用户。
- 审计/调研输出是报告/证据，不是状态变更；可由裁决复核后使用。**审计/调研不需要 OS 笼，也不得因「没隔离」而跳过。**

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

## 硬隔离（执行体的充要条件）

- **审计/调研无须硬隔离，应照常调用**：审计/调研**不改被审对象**（`scope` 里 `write=[]`）；审计要执行 `test_run`——**「只读」指不改对象，不是不执行命令**。做法：冻结对象→在 scratch 副本上跑对象自带的验证命令→原对象前后哈希不变。**不得以「没隔离」为由跳过审计/调研**。`--sandbox`、permission-mode 不是安全边界，但「可信审计」不等于「不许用」。
- **执行体必须罩 OS 笼（必做前置）**：外厂 CLI 当执行体，前提是跑在 OS 级沙箱内且重测通过。`clause-008` 挡的是「无笼执行」，不是「外厂永不可用」；**立笼子是必做工作项，不是可选项**。
- **本机笼子（2026-12-06 实测可用）**：Windows 上用 Codex 的 OS 沙箱（受限令牌＋独立低权账户 `CodexSandboxOffline/Online`＋NTFS ACL＋防火墙，**非容器/VM**，开销≈一个进程）：
  - 调用：`测试仓库/tools/executor-cage.ps1 -WorkRoot <任务worktree> -Command "<cmd>" -HashPaths <保护对象>`
  - 内部：`codex sandbox -c sandbox_mode="workspace-write" -c sandbox_workspace_write.exclude_tmpdir_env_var=true -- cmd /c <cmd>`，cwd＝worktree，TEMP/TMP 重定向到 `<worktree>\.tmp`。
  - 实测：身份 `CodexSandboxOffline`；区内写可；**区外写拒**（含 `D:\Temp`）；`~/.relay` 写拒；**出网拒**（`NET:000`）；保护对象前后哈希不变。
- **LLM CLI 执行体的额外前提（未闭合）**：agy/zcode 等自身要出网连模型 API；实测 `CodexSandboxOffline` 与 `CodexSandboxOnline`（`network_access=true`）**均 `NET:000`**。故 **LLM 执行体在笼内当前不可用**——必须先配「域名白名单只放模型 API」，该档**未验**。脚本/离线执行体不受此限。
- **隔离单位＝「命令执行」，不是「整个 LLM 进程」（关键）**：脑（LLM CLI）在笼外正常联网，手（它发出的验证/执行命令）在笼内跑——Codex 就是这个模型（`codex sandbox` 罩的是命令）。这样笼内只需放行**命令自己的依赖**，**不必为模型后端开白名单**。只有把**整个 LLM CLI 进程**塞进笼子（如 agy 一体化 CLI）时，才需要模型后端白名单（见上条 S8）。
- **已知残留（不得宣称读隔离）**：读默认放开（含 `~/.relay` token）。故：① 执行体不给 relay；② 断网使 token 无法被使用；③ 写被限在 worktree，token 只可能经「写进 worktree→合并」外泄——**合并前必须做密钥扫描**，且主干只经终验合并。
- **无笼时**：退回「保护对象前后哈希＋越界 FAIL」的检测式约束，并**明改 `clause-008`**，不得静默。Linux 可用 Landlock/seccomp/bubblewrap（免 root）；或容器/VM/独立低权用户＋防火墙。

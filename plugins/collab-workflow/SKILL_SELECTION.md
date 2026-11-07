# 方法选择记录
## 0.1.0 上游方法选择（历史）
本轮在可读Codex、共享、ZCode技能目录按名称和职责核对，以下三项未检出；DSH可读目录未检出，但历史node_modules链接失效，无法穷尽其运行时。
| 上游 | 包内适配名 | 使用时机 |
|---|---|---|
| obra/superpowers verification-before-completion | collab-completion-check | 声称完成前检查对应版本和范围证据 |
| obra/superpowers dispatching-parallel-agents | collab-parallel-work | 同卡内有独立且获授权的子任务 |
| muratcankoylan/Agent-Skills-for-Context-Engineering context-compression | collab-context-handoff | 长会话需压缩或换届接续 |

requesting-code-review/receiving-code-review变体已在ZCode存在，本轮排除。writing-plans、systematic-debugging等已装方法不重复捆绑，也不成为本包必需依赖。
这是2026-11-07本机可读范围内的选择记录，不保证其他机器没有同类skill。名称加collab前缀明确适配身份，不能当上游未改版本。

## 0.3.0 通用设计方法
新增 collab-design，面向设计方案、结构取舍和设计缺口评估，使用条件化的方法支持项目判断。它是本框架整理的方法正文，不是某个上游 skill 的原样捆绑；不依赖个人画像、个人路径或旧 collab-designer。普通问答、已定单项修改和接入流程不强制调用。来源评估留在维护文档，运行时只需本包与项目实际规则。

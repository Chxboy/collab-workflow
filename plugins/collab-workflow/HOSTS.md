# 宿主入口与验证范围
| 宿主 | 入口 | 当前界限 |
|---|---|---|
| Codex | plugin.json 的 extensions.com.openai.onboardingSkill | 0.1.0 已原生安装启用与新会话接入；初始化多 Node 路径错误后固定单一路径补跑通过 |
| ZCode | .zcode-plugin/plugin.json skills目录；可调用commands/collab-init.md | 0.1.0 原生加载与空账本初始化通过 |
| DSH | package.json dsh.bundle.patch → cordis.patch.yml → index.js只读provider | 0.1.0 在 0.2.1-rc.2 已原生加载和初始化；ledger-read 完全访问通过，workspace-write 模式曾因 spawnSync EPERM 阻断 |

官方参考：https://developers.openai.com/plugins/build/plugins 、https://zcode.z.ai/en/docs/plugin 。
DSH一手参考：https://github.com/gtbwpkwjnb-alt/learn-skill （list/get与registerProvider合同）。
没有任意宿主通用的自动安装副作用。插件setup是把任务交给模型；模型依据当前用户授权、项目规则和工具能力操作。
Codex子任务使用任务代理能力，不自动创建用户侧聊天。DSH/ZCode只采用当前实际发现的能力，未确认填写unknown。

以上为 0.1.0 历史范围。已交付 0.2.0 增加第五个 skill 与主动升级脚本，三宿主实机发现/加载均未验证；包级 stub 仅说明 provider 接口形状。跨宿主通信按用户决定不测试，也不作为本次验收门槛。安装插件不等于升级已有项目：按安装版本核对可见 skill 后，由用户在目标项目主动发起。

0.3.0 纳入第六个 collab-design；DSH provider 明确注册六个身份，Codex/ZCode 沿用 skills 目录发现结构。0.3.0 的 DSH/ZCode 原生发现与加载已有使用者 6/6 回报，Codex 未更新；0.3.1 原生加载尚未复验。包级检查和模型消费分别报告。启用后以新会话可见目录与原生加载路径核对实际版本。

DSH 两轮工作目录存在差异，以上记录保留各自实测权限范围，不将结果归结为严格的权限单变量实验。

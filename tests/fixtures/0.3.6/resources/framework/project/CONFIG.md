# 项目接入配置 v2
项目入口为 .collab/README.md，便携配置为 .collab/project.json。使用 project.schema.json；旧v1不自动迁移。
所有便携路径均相对项目根。scope是目录/文件列表，没有glob语义；匹配目录须按边界，protected优先于write。read不授予write。
protocol.path固定 .collab/protocol/releases/0.1.0；manifest_sha256是该目录manifest.json原始字节的SHA256。manifest记录CORE/ROLES/TEMPLATES正文指纹，不是数字签名。
authority_docs引用项目设计或文档依据；ledger.path固定 .collab/ledger，workspace明确且不得_default。backend目前仅声明team-cli，未实现v2调用入口。
review.mode指定可选复验触发条件；hosts.policy/local分别固定 .collab/hosts/policy.json 和 .collab/hosts/local.json。allowed列出允许宿主，不代表其能力已可用。
acceptance.criteria写判定标准，commands记录executable/args/cwd。executable是本地绑定里的工具标识，cwd相对项目根；本包仅检查结构，不执行命令，不授予命令权限。
本地host-local.tools以{id,executable}数组保存工具绑定，id关联验收命令里的executable；具体可执行文件路径为null或机器绝对路径。host-local可保存端点地址，但不放凭据。不得把本地绑定复制为另一个项目的授权。
schema使用有限关键词集合，tools/config.mjs只实现并声明此子集；未知关键词拒绝，不宣称完整JSON Schema实现。校验示例仅验证结构，不证明项目引用目标已存在。

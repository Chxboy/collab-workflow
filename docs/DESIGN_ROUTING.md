# 维护设计依据

维护源码按当前任务合同、README 与包内协议确定依据。项目侧角色路由在 plugins/collab-workflow/references/role-routing.md，设计方法在 collab-design 技能。
宿主可见某个个人技能不代表项目采用它。有效项目配置优先使用自身 protocol.path、authority_docs 和 hosts；仅有 testing 目录不算项目接入。
host-adapters/zcode/collab-designer.md 是可选的只读代理候选，插件安装不会自动覆盖宿主全局代理。应用该候选前核对宿主真实插件包根、备份原代理文件；恢复时用备份，不改用户项目配置。

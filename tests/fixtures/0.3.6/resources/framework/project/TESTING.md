# 项目内测试归属
固定根 .collab/testing，无自定义项目外testRoot。每次独立运行：runs/<runId>/{input,workspace,evidence,tmp}。
input保存冻结输入；workspace保存夹具；evidence保存stdout/stderr/exit与结果；tmp保存临时文件并绑定TEMP/TMP/TMPDIR。
owner.json标项目身份与测试区身份；run.json标项目、owner、run、用途、状态、保留策略、相对路径与时间。默认keep，中断保持running。
搬迁保留相对路径与owner身份，重新绑定执行工具。不同项目同名不能共用测试区。未知或缺owner的历史运行只人工复核，不自动认领。
清理仅预览已通过且显式允许回收run的workspace/tmp。input/evidence/元数据/账本/项目代码和失败原件不列可清理。实际删除不在本包能力内。
路径检查须拒绝越界、符号链接/junction跨区、文件硬链接和损坏元数据。当前包只描述合同；前轮实验服务与其独立失败/修复证据保持原状，不能据此宣称本包已部署该服务。

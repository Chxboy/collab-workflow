#!/usr/bin/env node
// team-collab-cli — 状态机复用自 D:\KUKU\mcp\team-collab-engine（tools/state/store/constants 原样）
// CLI 薄壳：子命令 → handleTool → 退出码 0=成功 / 1=违规。
// 数据目录：TEAM_COLLAB_DATA_DIR 环境变量或默认 ../data/_default（与引擎一致）。

import fs from 'node:fs';
import { handleTool } from './tools.js';
import { allReceipts, loadReceipts, saveReceipts } from './store.js';

const USAGE = `team-collab-cli — 三层协作状态机（CLI 形态）

用法: node team.js <命令> [选项]

命令:
  init      --workspace <名>                     初始化工作区（数据隔离）
  dispatch  --layer <DESIGN|EXEC|USER> --title <一句话> [--content <卡正文>] [--scope <路径>...] [--deps <卡号>...] [--changes <变更>]
            （D6 纯新增：同 workspace 近 7 天内同标题卡（任意状态）命中 ⇒ 输出追加 duplicate_dispatch_warning
            列「疑似重复派卡」＋命中卡号；不阻断创建；窗口常量为 tools.js 追加段 D6_DISPATCH_DUP_WINDOW_DAYS）
  receipt   --card <卡号> --from <DESIGN|EXEC> --verdict <PASS|HOLD|REDESIGN|SKIP|REPORT>
            --conclusion <一句话> [--anchor <锚>...] [--three-state <code,verification,decision>] [--pending <事项>...]
            [--acceptance <验收项文本>...]   可重复；按提交顺序自动编号 A1、A2… 存入回单，
            verify 时须按编号逐项提交 --acceptance <编号>:<pass|fail>:<证据>
            （同卡重提回单合法——HOLD 返工流；但期望集为并集语义只增不减，会收到 duplicate_receipt_warning）
            [--by <实际回单方>]   主会话代填回单时必填（如 --by ARBITRATOR），与 --from 分开记
  gate      --card <卡号> --verdict <PASS|HOLD|REDESIGN|SKIP> [--reason <理由>]        （仅裁决口）
  verify    --card <卡号> --anchor <锚>:<pass|fail>:<证据>... [--acceptance <编号>:<pass|fail>:<证据>...]
            [--anchors-from <文件>]   D7 纯新增：锚清单文件通道，每行一条 <锚>:<pass|fail>:<证据>（与 --anchor 同语法）；
            '#' 开头注释行与空行忽略（行首空白先裁剪）；与 --anchor 混用取并集（同锚冲突时 --anchor 优先）；
            文件不存在/不可读或某行格式非法 ⇒ exit 1（非法行报行号）；不带该参数 ⇒ 行为与现状完全一致；
            实现＝team.js 参数管道（读文件展开并入 --anchor 序列），tools.js 判据逻辑零改动
            fail-closed：卡无任何非 REPORT 回单 ⇒ 拒绝（exit 1）；仅 REPORT 回单同理拒绝
            期望锚集＝该卡所有非 REPORT 回单登记锚的并集（只增不减，重提不得缩小）；
            complete＝期望集每条锚都提交且 pass，且登记并集中每个验收编号（A1、A2…）都提交且 pass
            （不传 --acceptance 而卡上登记了验收项 ⇒ missing_acceptance 列全，incomplete）
            旧格式回单（无 acceptance 字段）走仅锚路径并落 legacy_mode:true，不再静默
  supersede --card <卡号> [--superseded-by <新卡号>] --reason <理由>
  next      --layer <层>                                            层取下一张卡（FIFO）
  state     [--filter-status <状态>] [--card <卡号>]                 面板快照
  check-messages                                        拉未读回单
  mark-read --seq <回单序号>
  note      --category <info|warning|error|decision> --text <内容> [--ref <卡号>]
            [--supersedes <旧note seq>]   D6 纯新增：作废机制——新 note 落 supersedes:<旧seq>，旧 note 落
            superseded_by:<新seq>（正文不删不改）；仅 decision 可被作废；指向不存在/非 decision/已作废 seq ⇒ exit 1；
            不带该参数 ⇒ 行为与现状完全一致；collab-audit C8 跳过已作废 decision
  member    --id <成员> --role <角色> --status <idle|working|blocked|done>
  proposal  --topic <主题> --content <正文> [--recommend <推荐>] [--impact <影响面>]
  proposal-review --proposal-id <编号> --verdict <approved|rejected> [--reason <理由>]
  spawn     --id <worker> --role <角色> --card <卡号>
  dispose   --id <worker>

  collab-init --root <目录> [--apply]                    冲突盘点探针（D2 纯新增，不走状态机/不碰账本）：C1–C7＋project.json 校验，
                                                         生成 <root>\COLLAB_INIT_REPORT.md（生成物·可重建）；默认 dry-run 不动文件；
                                                         --apply 把判死冲突件（C1–C4 命中）移入 <root>\_collab_archive\<日期>\（只移动禁删除；
                                                         C5/C6 类「人裁/只报告」项永不自动移动）；exit 0=扫描完成（有无冲突均算），
                                                         exit 1=project.json 校验错误或移动失败
  collab-audit --root <目录>                             同一检查器轻量复检，只输出 stdout 不写文件（每批收口用；不支持 --apply）

  collab-hook --root <仓库>                              pre-commit 判据探针（D3 纯新增，不走状态机/不碰账本；实现在 collab.js 追加段）：
                                                         staged 三判据（a 新增记忆文件／b 新增协议副本（_collab_archive 豁免）／
                                                         c 开关字段变更无 approved 痕）＋冻结路径写入 ⇒ stderr 原因＋exit 1；干净 exit 0
  collab-hooks --root <仓库> [--force]                   安装 pre-commit shim（两行 sh：exec node "<team.js 绝对路径>" collab-hook --root <仓库>）；
                                                         目标已存在默认跳过并提示，--force 才覆盖

  collab-checklist --card <卡号> [--root <目录>]         卡面锚展开一跳审计（D4 纯新增；数据经 store.js 只读账本，不进状态机 handler）：
                                                         逐锚解析「路径[:行号]」记号做存在性核验（文件存在／行号≤实际行数／纯路径存在），
                                                         解析不出路径记号的锚（hash/纯文本类）标 UNPARSED 不计失败；
                                                         全部 OK（UNPARSED 中性）⇒ exit 0；任一 MISSING ⇒ exit 1

  freeze    --label <标签>                               批次冻结清单（D5 纯新增，实现在 tools.js 追加段）：账本三件套（cards/receipts/notes.json）
                                                         各自 SHA256＋字节数＋src/*.js 各自 SHA256（CLI 版本指纹）＋UTC 时间戳＋标签，
                                                         写 <data>/<workspace>/freeze/<标签>-<UTC时间戳>.json＋自动 note --category info
                                                         （引用冻结件文件名与账本 SHA 摘要）；账本三件套只读（冻结件与 note 是唯一写入）；
                                                         缺 --label ⇒ exit 1
  （collab-audit D5 起新增 --decay-days <N>：C8 决策锚衰减阈值（天），默认 45；C8 只列「⚠ 待复核」清单，
    不改变 audit 整体 exit 语义（exit 1 仅 project.json 校验错误）——实现在 collab.js 追加段 runCollabAuditCommand）

退出码: 0=成功, 1=违规/错误（stderr 给原因）
`;

function parseArgs(argv) {
  const args = { _: [] };
  let i = 0;
  while (i < argv.length) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      // --anchor / --scope / --acceptance 可重复（数组语义）
      if (key === 'anchor' || key === 'scope' || key === 'deps' || key === 'pending' || key === 'acceptance') {
        const val = argv[i + 1];
        if (val === undefined) throw new Error(`--${key} 缺值`);
        (args[key] = args[key] || []).push(val);
        i += 2;
      } else {
        const val = argv[i + 1];
        if (val === undefined || val.startsWith('--')) throw new Error(`--${key} 缺值`);
        args[key] = val;
        i += 2;
      }
    } else {
      args._.push(a);
      i += 1;
    }
  }
  return args;
}

function toToolArgs(cmd, a) {
  switch (cmd) {
    case 'init': return { workspace: a.workspace };
    case 'dispatch': return { layer: a.layer, title: a.title, content: a.content, scope: a.scope, deps: a.deps, changes: a.changes };
    case 'receipt': {
      let threeState;
      if (a['three-state']) {
        const parts = String(a['three-state']).split(',').map(s => s.trim());
        threeState = { code: parts.includes('code'), verification: parts.includes('verification'), decision: parts.includes('decision') };
      }
      return { card_id: a.card, from: a.from, verdict: a.verdict, conclusion: a.conclusion, anchors: a.anchor, threeState, pending: a.pending, acceptance: a.acceptance, by: a.by };
    }
    case 'gate': return { card_id: a.card, verdict: a.verdict, reason: a.reason };
    case 'verify': {
      // --anchor <锚>:<pass|fail>:<证据>  — 锚本身可含冒号（file:line），按最后一个和倒数第二个冒号切
      const anchors = (a.anchor || []).map(s => {
        const m = /^(.*):(pass|fail)(?::(.*))?$/.exec(String(s));
        if (!m) throw new Error(`--anchor 格式错误: "${s}"，应为 <锚>:<pass|fail>:<证据>`);
        return { anchor: m[1], pass: m[2] === 'pass', evidence: m[3] || '' };
      });
      // --acceptance <编号>:<pass|fail>:<证据> — 编号不含冒号（如 A1），按第一个冒号切
      const acceptanceResults = (a.acceptance || []).map(s => {
        const m = /^([^:]+):(pass|fail)(?::(.*))?$/.exec(String(s));
        if (!m) throw new Error(`--acceptance 格式错误: "${s}"，应为 <编号>:<pass|fail>:<证据>`);
        return { id: m[1], pass: m[2] === 'pass', evidence: m[3] || '' };
      });
      return { card_id: a.card, anchors, ...(acceptanceResults.length ? { acceptance_results: acceptanceResults } : {}) };
    }
    case 'supersede': return { card_id: a.card, superseded_by: a['superseded-by'], reason: a.reason };
    case 'state': return { filter_status: a['filter-status'], card_id: a.card };
    case 'check-messages': return {};
    case 'mark-read': return { seq: a.seq ? Number(a.seq) : undefined, all: a.all === 'true' || a.all === true };
    case 'note': return { category: a.category, text: a.text, ref: a.ref };
    case 'member': return { id: a.id, role: a.role, status: a.status, session_id: a['session-id'] };
    case 'next': return { layer: a.layer, stale_hours: a['stale-hours'] ? Number(a['stale-hours']) : undefined };
    case 'proposal': return { topic: a.topic, content: a.content, recommend: a.recommend, impact: a.impact };
    case 'proposal-review': return { proposal_id: a['proposal-id'], verdict: a.verdict, reason: a.reason };
    case 'spawn': return { id: a.id, role: a.role, card_id: a.card };
    case 'dispose': return { id: a.id };
    default: return {};
  }
}

async function main() {
  const argv = process.argv.slice(2);
  if (!argv.length || argv[0] === 'help' || argv[0] === '--help') {
    process.stdout.write(USAGE);
    process.exit(argv.length ? 0 : 1);
  }
  const cmd = argv[0];

  // —— D5 纯新增：collab-audit 路由升级（C8 决策锚衰减；实现在 collab.js 追加段 runCollabAuditCommand）——
  // 同 D2/D3/D4 注册模式：动态 import collab.js 追加段。本分支前置接管 collab-audit（下方 D2 分支条件中的
  // collab-audit 由此成为不可达路径，零改动保留；collab-init 仍走 D2 分支）。
  // C8 使 audit 对 env 账本 notes.json 有一次只读访问（契约 TASK_D5.md 件② 明授），不写任何账本文件。
  if (cmd === 'collab-audit') {
    try {
      const { runCollabAuditCommand } = await import('./collab.js');
      process.exitCode = runCollabAuditCommand(cmd, argv.slice(1)); // exitCode 而非 exit()，保 stdout/stderr 冲刷完整
    } catch (e) {
      process.stderr.write(`[team-collab-cli] ${cmd} 失败: ${e.message}\n`);
      process.exitCode = 1;
    }
    return;
  }

  // —— D2 纯新增：collab-init / collab-audit（D2 探针，不走状态机、不碰账本；实现在 src/collab.js）——
  // 动态 import：collab.js 有问题也不影响既有任何子命令；--apply 为无值布尔旗标，故不进通用 parseArgs。
  if (cmd === 'collab-init' || cmd === 'collab-audit') {
    try {
      const { runCollabCommand } = await import('./collab.js');
      process.exitCode = runCollabCommand(cmd, argv.slice(1)); // 用 exitCode 而非 exit()，保 stdout 管道冲刷完整
    } catch (e) {
      process.stderr.write(`[team-collab-cli] ${cmd} 失败: ${e.message}\n`);
      process.exitCode = 1;
    }
    return;
  }

  // —— D3 纯新增：collab-hook / collab-hooks（pre-commit 提交拦截探针与安装器，不走状态机、不碰账本）——
  // 同 D2 注册模式：动态 import collab.js 追加段（runCollabHookCommand），collab.js 有问题也不影响既有任何子命令。
  if (cmd === 'collab-hook' || cmd === 'collab-hooks') {
    try {
      const { runCollabHookCommand } = await import('./collab.js');
      process.exitCode = runCollabHookCommand(cmd, argv.slice(1)); // exitCode 而非 exit()，保 stderr/stdout 冲刷完整
    } catch (e) {
      process.stderr.write(`[team-collab-cli] ${cmd} 失败: ${e.message}\n`);
      process.exitCode = 1;
    }
    return;
  }

  // —— D4 纯新增：collab-checklist（卡面锚展开一跳审计；数据经 store.js 只读账本，不进状态机 handler）——
  // 同 D2/D3 注册模式：动态 import collab.js 追加段（runCollabChecklistCommand），不影响既有任何子命令。
  if (cmd === 'collab-checklist') {
    try {
      const { runCollabChecklistCommand } = await import('./collab.js');
      process.exitCode = runCollabChecklistCommand(cmd, argv.slice(1)); // exitCode 而非 exit()，保 stdout/stderr 冲刷完整
    } catch (e) {
      process.stderr.write(`[team-collab-cli] ${cmd} 失败: ${e.message}\n`);
      process.exitCode = 1;
    }
    return;
  }

  let a;
  try {
    a = parseArgs(argv.slice(1));
  } catch (e) {
    process.stderr.write(`[team-collab-cli] 参数错误: ${e.message}\n`);
    process.exit(1);
  }

  // CLI 守卫：team_gate 仅裁决口环境可调（TEAM_ROLE=ARBITRATOR）
  if (cmd === 'gate' && process.env.TEAM_ROLE !== 'ARBITRATOR') {
    process.stderr.write('[team-collab-cli] 拒绝: team_gate 仅裁决口可调（设置 TEAM_ROLE=ARBITRATOR）。层会话请用 team receipt 并等待 Gate。\n');
    process.exit(1);
  }
  // CLI 守卫：dispatch 必填项（原 MCP 版由 zod schema 拦截，CLI 需显式补）
  if (cmd === 'dispatch') {
    const missing = [];
    if (!a.layer) missing.push('--layer');
    if (!a.title) missing.push('--title');
    if (missing.length) {
      process.stderr.write(`[team-collab-cli] dispatch 缺必填项: ${missing.join(', ')}\n`);
      process.exit(1);
    }
  }
  if (cmd === 'note' && !a.text) {
    process.stderr.write('[team-collab-cli] note 缺必填项: --text（长文本须加引号，含空格/换行的文本必须整体引起来）\n');
    process.exit(1);
  }
  if (cmd === 'receipt' && !a.conclusion) {
    process.stderr.write('[team-collab-cli] receipt 缺必填项: --conclusion\n');
    process.exit(1);
  }

  // —— D5 纯新增：freeze（批次冻结清单；handler 在 tools.js 追加段 handlers.team_freeze）——
  // 注册形态：不走 toToolArgs（既有函数零改动），label 直接透传；缺 --label 由 handler 返回
  // isError（exit 1），「--label 无值」由上方通用 parseArgs 抛错（exit 1）。
  if (cmd === 'freeze') {
    const result = handleTool('team_freeze', { label: a.label });
    const text = result && result.content && result.content[0] ? result.content[0].text : JSON.stringify(result);
    process.stdout.write(text + '\n');
    process.exit(result && result.isError ? 1 : 0);
  }

  // —— D6 纯新增：note --supersedes <旧seq>（note 作废机制；实现在 tools.js 追加段 handlers.team_note_supersede）——
  // 仅当带 --supersedes 时接管（同 D5 freeze「不走 toToolArgs、既有函数零改动」注册先例）；
  // 不带该参数 ⇒ 落下方既有 toToolArgs→team_note 路径，行为与现状完全一致（契约 TASK_D6.md §二.件②）。
  // 缺 --text 仍由上方既有守卫先拦截（exit 1 语义不变）；category/ref 原样透传。
  // seq 寻址依赖 store.js addNote 附加盖章（契约 §四「store.js 如需加标记写入」明授）。
  if (cmd === 'note' && a.supersedes !== undefined) {
    const result = handleTool('team_note_supersede', { category: a.category, text: a.text, ref: a.ref, supersedes: a.supersedes });
    const text = result && result.content && result.content[0] ? result.content[0].text : JSON.stringify(result);
    process.stdout.write(text + '\n');
    process.exit(result && result.isError ? 1 : 0);
  }

  // brief：回单摘要（context 瘦身）——只出「序号/卡号/verdict/锚数/读否/结论前40字」，
  // 锚全文留在 receipts.json 与产物件里，核验时按需单取。避免 check-messages 全量锚进对话流。
  if (cmd === 'brief') {
    const unreadOnly = a.unread === 'true';
    const rs = allReceipts().filter(r => !unreadOnly || r.read === false).slice(-20);
    // D4 件①（卡 DISPATCH-EXEC-20261101-01，契约 TASK_D4.md §二.1）输出组装追加：
    // 卡的非 REPORT 回单中 verdict=HOLD 计数 ≥2 ⇒ 该卡回单行尾追加 ⚑HOLD×N（只读增强，不改任何判定）。
    // 注：brief 输出组装物理上在本文件（CLI 壳），非 tools.js——契约 (a) 所指「brief 输出组装处」即此处。
    const holdCounts = {};
    for (const r of allReceipts()) {
      if (r.verdict === 'HOLD') holdCounts[r.card_id] = (holdCounts[r.card_id] || 0) + 1;
    }
    for (const r of rs) {
      const c = String(r.conclusion || '').replace(/\s+/g, ' ').slice(0, 40);
      // 代填标记：by 与 from 不同即非本人交单，裁决口一眼可见（AGENTS §三点六）
      const sub = (r.by && r.by !== r.from) ? `(代:${r.by})` : '';
      const holdTag = (holdCounts[r.card_id] || 0) >= 2 ? ` ⚑HOLD×${holdCounts[r.card_id]}` : '';
      process.stdout.write(`${r.seq}\t${r.card_id}\t${r.verdict}\t${(r.anchors || []).length}锚\t${r.read ? '已读' : '未读'}${sub}\t${c}${holdTag}\n`);
    }
    process.stdout.write(`(共 ${rs.length} 条${unreadOnly ? '未读' : ''}；全文见 data/<工作区>/receipts.json)\n`);
    process.exit(0);
  }

  // mark-read --all：底层 tools.js 只认 seq（无 all 支持），故 CLI 层直接落盘实现。
  if (cmd === 'mark-read' && (a.all === 'true' || a.all === true)) {
    const data = loadReceipts();
    let n = 0;
    for (const r of data.receipts) if (r.read === false) { r.read = true; n += 1; }
    if (n) saveReceipts(data);
    process.stdout.write(JSON.stringify({ ok: true, marked: n }) + '\n');
    process.exit(0);
  }

  // —— D7 纯新增：verify --anchors-from <文件>（锚清单文件通道；纯参数层，tools.js 判据逻辑零改动）——
  // 读文件逐行展开，校验语法（与 --anchor 同式），把原始行串前置并入 a.anchor，复用既有 toToolArgs
  // 的 --anchor 解析（case 'verify' 分支，未改动），与手工 --anchor 走同一条管道，天然取并集。
  // 行首 BOM 剥离、CRLF/CR/LF 三种行尾均支持；行首尾空白裁剪后：空行跳过、'#' 开头注释行跳过。
  // 文件不存在/不可读 ⇒ stderr＋exit 1；某行格式非法 ⇒ stderr 报行号＋exit 1；不带该参数 ⇒ 下方路径与现状完全一致。
  // 同锚在两通道重复时文件行先入、--anchor 后入 ⇒ 既有 verify 合并语义（后者覆盖）下 --anchor 优先。
  if (cmd === 'verify' && a['anchors-from'] !== undefined) {
    const fp = a['anchors-from'];
    let raw;
    try {
      raw = fs.readFileSync(fp, 'utf8');
    } catch (e) {
      process.stderr.write(`[team-collab-cli] --anchors-from 文件不存在或不可读: "${fp}" (${e.code || e.message})\n`);
      process.exit(1);
    }
    const fromFile = [];
    const lines = raw.replace(/^\uFEFF/, '').split(/\r\n|\r|\n/);
    for (let li = 0; li < lines.length; li += 1) {
      const line = lines[li].trim();
      if (line === '' || line.startsWith('#')) continue;
      if (!/^(.*):(pass|fail)(?::(.*))?$/.test(line)) {
        process.stderr.write(`[team-collab-cli] --anchors-from "${fp}" 第 ${li + 1} 行格式非法: "${line}"，应为 <锚>:<pass|fail>:<证据>（同 --anchor 语法；'#' 注释行与空行忽略）\n`);
        process.exit(1);
      }
      fromFile.push(line);
    }
    a.anchor = fromFile.concat(a.anchor || []);
  }

  const toolArgs = toToolArgs(cmd, a);
  try {
    const toolName = 'team_' + cmd.replace(/-/g, '_');
    const result = handleTool(toolName, toolArgs);
    const isError = result && result.isError;
    const text = result && result.content && result.content[0] ? result.content[0].text : JSON.stringify(result);
    process.stdout.write(text + '\n');
    // 结构提醒（2026-09-15 漏发门铃事故）：派卡不自动投递到层会话，必须由调用方发门铃。
    // 走 stderr，不污染 stdout 的 JSON 面。
    if (!isError && cmd === 'dispatch') {
      try {
        const o = JSON.parse(text);
        if (o.card_id && o.status === 'dispatched') {
          process.stderr.write(`[门铃提醒] 卡 ${o.card_id} 已登记 dispatched——CLI 不自动投递到层会话，请立即 SendMessage 通知目标层（示例：卡 ${o.card_id} 就绪，用 next --layer <层> 取卡）。\n`);
        }
      } catch (e) { /* 输出非 JSON 时忽略 */ }
    }
    process.exit(isError ? 1 : 0);
  } catch (e) {
    process.stderr.write(`[team-collab-cli] ${cmd} 失败: ${e.message}\n`);
    process.exit(1);
  }
}

main();

// collab.js — D2 冲突盘点探针（卡 DISPATCH-EXEC-20261031-01，契约 TASK_D2.md，设计权威 插件开发方案.md §3.3/§3.4）
// 纯新增模块：不 import tools/state/store（不碰账本/状态机）；只读扫描＋（--apply 时）移动归档，禁删除。
// 入口：runCollabCommand(cmd, argv) → 返回进程退出码（0=扫描完成；1=project.json 校验错误/参数错误/移动失败）。
// 判据来源：TASK_D2.md §三（C1–C7 机械口径）、§四（project.json 校验规则）、§五（反例 F1–F9）。

import fs from 'node:fs';
import path from 'node:path';

// ---------- 常量 ----------
const ARCHIVE_DIR = '_collab_archive';            // 归档根（整体排除在扫描外，防已归档件回捞）
const REPORT_NAME = 'COLLAB_INIT_REPORT.md';      // collab-init 报告（生成物·可重建）
const SKIP_DIRS = new Set(['node_modules', '.git']); // 噪声目录（不扫描；限制记录于报告风险节）

const C3_DIR_NAMES = new Set(['.workbuddy', '.mimocode', '.mimosa', '.zcode']); // 前代工具残留目录名
const C5_KEYWORDS = ['gate', '三态', '锚'];       // 注入面机制关键词（契约 §三 C5）
const C5_MIN_LINES = 3;                            // 每处（每个文件×关键词）至少 N 行非指针正文

// 严重度与自动处置档（契约：C1/C3/C4 ✅全自动；C2 🟡人裁——裁决 2026-11-01：≥2 命中无法机械判唯一入口，
// 自动归档可能移走在用记忆件；C5 🟡人裁；C6 ❌只报告；C7 ✅提示骨架）
const SEVERITY = { C1: 'high', C2: 'medium', C3: 'medium', C4: 'high', C5: 'medium', C6: 'low', C7: 'info' };
const AUTO_MODE = {
  C1: 'auto-move（判死·--apply 归档）',
  C2: 'human-only（须人裁·--apply 不移动；唯一入口由人定）',
  C3: 'auto-move（判死·--apply 归档整目录）',
  C4: 'auto-move（判死·--apply 仅归档 _default 死账本）',
  C5: 'human-only（只列候选，交人裁；--apply 永不移动）',
  C6: 'report-only（只报告；--apply 永不移动）',
  C7: 'prompt-only（提示生成骨架；无可移动件）',
};

// ---------- 小工具 ----------
function toDisplay(p) { return String(p).split(path.sep).join('/'); } // 报告/stdout 统一 POSIX 风格
function baseName(rel) { return rel.slice(rel.lastIndexOf('/') + 1); }
function localDateStr() { // 归档子目录用本地日期 YYYY-MM-DD
  const d = new Date(); const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

// 遍历 root（排除 _collab_archive/node_modules/.git），返回 {files,dirs}，rel 为 POSIX 风格相对路径，逐层按名字排序（输出确定性⇒幂等可 diff）
function listTree(root) {
  const files = []; const dirs = [];
  const skip = (name) => SKIP_DIRS.has(name) || name === ARCHIVE_DIR;
  (function rec(dir, rel) {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; } // 无权限等：跳过不致命
    entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    for (const ent of entries) {
      const r = rel ? `${rel}/${ent.name}` : ent.name;
      const abs = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        if (skip(ent.name)) continue;
        dirs.push({ rel: r, abs, name: ent.name });
        rec(abs, r);
      } else if (ent.isFile()) {
        files.push({ rel: r, abs });
      }
    }
  })(root, '');
  return { files, dirs };
}

// ---------- C1 协议副本：RUNBOOK*.md／*角色卡*.md／roles/*层*.md，且不在 _collab_archive 下（契约 §三） ----------
function isC1Hit(f) {
  if (f.rel === REPORT_NAME) return false;               // 自身报告不算
  const base = baseName(f.rel);
  if (!/\.md$/i.test(base)) return false;
  if (/^runbook/i.test(base)) return true;               // RUNBOOK*.md
  if (base.includes('角色卡')) return true;              // *角色卡*.md
  const segs = f.rel.split('/');
  if (segs.length >= 2 && segs.slice(0, -1).some((s) => s.toLowerCase() === 'roles') && base.includes('层')) return true; // roles/*层*.md
  return false;
}

// ---------- C2 记忆多入口：MEMORY*.md／*记忆*.md／*经验*.md／preferences*.md（含目录名），≥2 个才算冲突 ----------
function isC2Match(f) {
  if (f.rel === REPORT_NAME) return false;
  const base = baseName(f.rel);
  if (!/\.md$/i.test(base)) return false;
  if (/^memory/i.test(base) || base.includes('记忆') || base.includes('经验') || /^preferences/i.test(base)) return true;
  return f.rel.split('/').slice(0, -1)
    .some((s) => /^memory/i.test(s) || s.includes('记忆') || s.includes('经验') || /^preferences/i.test(s)); // 含目录名
}

// ---------- C5 指针式行判定：以「见/参见/详见/另见/参考/see/refer to/ref」开头的行不算正文 ----------
const C5_POINTER_RE = /^(?:>\s*|#+\s*|[-*+]\s*|\d+[.)]\s*|`)*(?:参见?|详见|另见|参考|同上|(?:see|refer\s+to|ref)\b)/i;
function isPointerLine(line) { return C5_POINTER_RE.test(line.trim()); }

// ---------- project.json 校验器（契约 §四） ----------
const PJ_REQUIRED = ['project_name', 'ledger_workspace', 'repo_root', 'authority_docs', 'discipline_skill']; // R1 必填5
const PJ_SWITCHES = ['baseline', 'reflect_required', 'forbidden_paths'];                                    // R2 开关（永不自主）
const PJ_GUARDS = ['config_version', 'approved_by', 'approved_at'];                                         // R3 护栏
const PJ_PATH_LIST_FIELDS = ['authority_docs', 'readonly_sources'];                                         // string|string[]

// 校验 <root>/project.json；不存在 ⇒ {exists:false} 跳过（collab-init 对无 project.json 的仓库不报错）。
// 返回 {exists, errors[], warnings[], notices[]}：errors⇒exit 1；warnings/notices 不阻断。
export function validateProjectJson(root) {
  const res = { exists: false, errors: [], warnings: [], notices: [] };
  const p = path.join(root, 'project.json');
  if (!fs.existsSync(p) || !fs.statSync(p).isFile()) return res;
  res.exists = true;
  let cfg;
  try { cfg = JSON.parse(fs.readFileSync(p, 'utf8')); }
  catch (e) { res.errors.push(`project.json 解析失败: ${e.message}`); return res; }
  if (typeof cfg !== 'object' || cfg === null || Array.isArray(cfg)) {
    res.errors.push('project.json 顶层必须是 JSON 对象'); return res;
  }

  // R1 必填 5 字段，缺一即错；一次性列全
  const missing = PJ_REQUIRED.filter((k) => !(k in cfg));
  if (missing.length) res.errors.push(`缺少必填字段: ${missing.join(', ')}`);
  for (const k of PJ_REQUIRED) {
    if (!(k in cfg)) continue;
    const v = cfg[k];
    if (k === 'authority_docs') {
      const arr = Array.isArray(v) ? v : [v];
      if (!arr.length || arr.some((x) => typeof x !== 'string' || !x.trim())) {
        res.errors.push('authority_docs 须为非空字符串或非空字符串数组');
      }
    } else if (typeof v !== 'string' || !v.trim()) {
      res.errors.push(`必填字段 ${k} 为空或非字符串`);
    }
  }

  // R5 事实字段存在性锚：repo_root／authority_docs／readonly_sources／test_root 指向不存在路径 ⇒ exit 1
  const resolveP = (v) => (path.isAbsolute(v) ? v : path.join(root, v));
  const checkOne = (label, v) => {
    if (!fs.existsSync(resolveP(v))) res.errors.push(`${label} 指向不存在的路径: ${v}`);
  };
  if (typeof cfg.repo_root === 'string' && cfg.repo_root.trim()) checkOne('repo_root', cfg.repo_root);
  if (cfg.authority_docs !== undefined && cfg.authority_docs !== null) {
    for (const v of Array.isArray(cfg.authority_docs) ? cfg.authority_docs : [cfg.authority_docs]) {
      if (typeof v === 'string' && v.trim()) checkOne('authority_docs', v);
    }
  }
  if (cfg.readonly_sources !== undefined && cfg.readonly_sources !== null) {
    for (const v of Array.isArray(cfg.readonly_sources) ? cfg.readonly_sources : [cfg.readonly_sources]) {
      if (typeof v === 'string' && v.trim()) checkOne('readonly_sources', v);
    }
  }
  if (typeof cfg.test_root === 'string' && cfg.test_root.trim()) checkOne('test_root', cfg.test_root);

  // R2 开关字段：只认显式值或 null；null＝项目未就绪待人定（提示）；缺字段＝缺（提示，不代填）
  for (const k of PJ_SWITCHES) {
    if (!(k in cfg)) res.notices.push(`开关字段 ${k} 未配置（缺字段＝缺，不代填）`);
    else if (cfg[k] === null) res.notices.push(`开关字段 ${k}=null：项目未就绪，待人定`);
  }

  // R3 护栏缺 ⇒ warning（不阻断）
  const missingGuards = PJ_GUARDS.filter((k) => !(k in cfg) || cfg[k] === null || (typeof cfg[k] === 'string' && !cfg[k].trim()));
  if (missingGuards.length) res.warnings.push(`护栏字段缺失（不阻断）: ${missingGuards.join(', ')}`);

  // R4 开关有显式值但无 approved 记录（approved_by+approved_at 齐）⇒ warning「规则字段须人确认」
  // 注：开关「变了但无新 approved」的历史比对属 pre-commit 职责（方案 §3.3），本校验器只查登记存在性。
  const hasApproved = !!(cfg.approved_by && String(cfg.approved_by).trim() && cfg.approved_at && String(cfg.approved_at).trim());
  const valued = PJ_SWITCHES.filter((k) => (k in cfg) && cfg[k] !== null);
  if (valued.length && !hasApproved) {
    res.warnings.push(`规则字段须人确认: ${valued.join(', ')} 有显式值但无 approved_by/approved_at 记录`);
  }
  return res;
}

// ---------- 全量扫描（C1–C7；project.json 校验由调用方附加） ----------
export function scanRoot(root) {
  const { files, dirs } = listTree(root);

  const c1 = files.filter(isC1Hit).map((f) => f.rel);

  const c2All = files.filter(isC2Match).map((f) => f.rel);
  const c2 = c2All.length >= 2 ? c2All : []; // ≥2 个才算「多入口」冲突；恰 1 个＝合规单一入口

  // C3 前代工具残留目录；附浅层最近写入时间（信息项，不改变命中判定＝存在即命中）
  const c3 = dirs.filter((d) => C3_DIR_NAMES.has(d.name.toLowerCase())).map((d) => {
    let lastWrite = '';
    try {
      const st = fs.statSync(d.abs);
      lastWrite = st.mtime.toISOString().slice(0, 10);
    } catch { /* 忽略 */ }
    return { rel: d.rel, lastWrite };
  });

  // C4 账本冲突：data/ 下 ≥2 workspace 且其一为 _default；或 data/<ws>/_default 嵌套。可移动件＝死账本 _default
  const c4 = { hits: [], movables: [] };
  const dataDir = path.join(root, 'data');
  if (fs.existsSync(dataDir) && fs.statSync(dataDir).isDirectory()) {
    let ws = [];
    try {
      ws = fs.readdirSync(dataDir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort();
    } catch { /* 忽略 */ }
    if (ws.length >= 2 && ws.includes('_default')) {
      c4.hits.push({ detail: `data/ 下 ${ws.length} 个 workspace 且含 _default: ${ws.join(', ')}` });
      c4.movables.push('data/_default');
    }
    for (const n of ws) {
      if (n === '_default') continue;
      const nested = path.join(dataDir, n, '_default');
      if (fs.existsSync(nested) && fs.statSync(nested).isDirectory()) {
        c4.hits.push({ detail: `data/${n}/_default 嵌套账本` });
        c4.movables.push(`data/${n}/_default`);
      }
    }
  }

  // C5 注入面重复正文：AGENTS.md/CLAUDE.md 中同一关键词各有 ≥3 行非指针正文的位置 ≥2 处 ⇒ 候选（人裁）
  const c5 = { hits: [], facesScanned: [] };
  const faces = files.filter((f) => { const b = baseName(f.rel); return /^agents\.md$/i.test(b) || /^claude\.md$/i.test(b); });
  c5.facesScanned = faces.map((f) => f.rel);
  const byKw = {};
  for (const f of faces) {
    let text = '';
    try { text = fs.readFileSync(f.abs, 'utf8'); } catch { continue; }
    const lines = text.split(/\r?\n/).filter((l) => l.trim() && !isPointerLine(l));
    for (const kw of C5_KEYWORDS) {
      const cnt = lines.filter((l) => (kw === 'gate' ? l.toLowerCase().includes(kw) : l.includes(kw))).length;
      if (cnt >= C5_MIN_LINES) (byKw[kw] = byKw[kw] || []).push({ rel: f.rel, count: cnt });
    }
  }
  for (const kw of C5_KEYWORDS) {
    const arr = byKw[kw];
    if (arr && arr.length >= 2) c5.hits.push({ keyword: kw, faces: arr });
  }

  // C6 外部任务系统配置（只报告）
  const isC6 = (rel) => {
    const b = baseName(rel);
    const segs = rel.split('/');
    return /^\.jira/i.test(b) || /^linear.*\.ya?ml$/i.test(b) || (segs.includes('.github') && /^issue_/i.test(b));
  };
  const c6 = files.filter((f) => isC6(f.rel)).map((f) => f.rel)
    .concat(dirs.filter((d) => /^\.jira/i.test(d.name)).map((d) => `${d.rel}/`)).sort();

  // C7 纪律文件缺失：root 下无 AGENTS.md 且无 CLAUDE.md
  const c7 = [];
  if (!fs.existsSync(path.join(root, 'AGENTS.md')) && !fs.existsSync(path.join(root, 'CLAUDE.md'))) {
    c7.push({ detail: 'root 下无 AGENTS.md 且无 CLAUDE.md——建议生成纪律骨架（总则＋账本变量＋唯一入口表指针）' });
  }

  const total = c1.length + c2.length + c3.length + c4.hits.length + c5.hits.length + c6.length + c7.length;
  const byCode = { C1: c1.length, C2: c2.length, C3: c3.length, C4: c4.hits.length, C5: c5.hits.length, C6: c6.length, C7: c7.length };
  return { root, files, dirs, c1, c2, c2All, c3, c4, c5, c6, c7, total, byCode };
}

// ---------- --apply：把判死冲突件移入 <root>/_collab_archive/<日期>/（只移动禁删除；C5/C6/C7 永不移动） ----------
function applyArchive(root, scan) {
  const targets = [];
  scan.c1.forEach((rel) => targets.push({ kind: 'C1', rel }));
  // C2 不进移动目标集——裁决 2026-11-01：记忆唯一入口由人定，--apply 不自动归档 C2 命中件
  scan.c3.forEach((d) => targets.push({ kind: 'C3', rel: d.rel }));
  scan.c4.movables.forEach((rel) => targets.push({ kind: 'C4', rel }));
  const archiveRoot = path.join(root, ARCHIVE_DIR, localDateStr());
  const log = [];
  for (const t of targets) {
    const srcAbs = path.join(root, ...t.rel.split('/'));
    if (!fs.existsSync(srcAbs)) { log.push({ ...t, to: null, ok: false, why: '源已不存在（跳过，不报错）' }); continue; }
    try {
      fs.mkdirSync(archiveRoot, { recursive: true });
      let destAbs = path.join(archiveRoot, baseName(t.rel));
      let n = 1;
      while (fs.existsSync(destAbs)) { destAbs = path.join(archiveRoot, `${baseName(t.rel)}.${n}`); n += 1; } // 防覆盖：重名加序号，不删不覆
      fs.renameSync(srcAbs, destAbs);
      log.push({ ...t, to: toDisplay(path.relative(root, destAbs)), ok: true });
    } catch (e) {
      log.push({ ...t, to: null, ok: false, why: e.message });
    }
  }
  return log;
}

// ---------- 渲染 COLLAB_INIT_REPORT.md（确定性输出：无时间戳，两次 dry-run 逐字节一致 ⇒ F4 幂等） ----------
const CHECK_TITLES = {
  C1: '协议副本（第二权威）', C2: '记忆多入口', C3: '前代工具残留', C4: '账本冲突/嵌套',
  C5: '注入面重复正文（候选，交人裁）', C6: '外部任务系统并存', C7: '纪律文件缺失',
};
const SUGGEST = {
  C1: '协议唯一权威在外部 skill 源；仓库内副本＝第二权威，--apply 会移入归档（或人工确认后自行处理）',
  C2: '记忆须单一入口：人工择一保留为唯一入口，其余移出/并入该入口；--apply 永不自动移动（须人裁）',
  C3: '前代工具残留建议归档；--apply 会整目录移入归档',
  C4: '死账本 _default 建议归档；--apply 只移动 _default（及其嵌套），不动具名 workspace',
  C5: '候选件须人裁：确认唯一权威后手工删改其一；--apply 永不自动移动',
  C6: '外部任务系统与协作账本并存时须人判「任务真相」在哪边；本工具只报告不处置',
  C7: '建议生成 AGENTS.md 纪律骨架（本工具不代写，防未经人确认的规则落盘）',
};

function renderCheckSection(L, code, scan) {
  L.push(`### ${code} ${CHECK_TITLES[code]}　[严重度 ${SEVERITY[code]} · ${AUTO_MODE[code]}]`);
  L.push('');
  const item = (text, movable) => L.push(`- ${text}${movable && code !== 'C5' && code !== 'C6' && code !== 'C7' ? '　←--apply 将归档' : ''}`);
  if (code === 'C1') scan.c1.forEach((rel) => item(rel, true));
  if (code === 'C2') scan.c2.forEach((rel) => item(rel, false)); // C2 须人裁：不标「--apply 将归档」
  if (code === 'C3') scan.c3.forEach((d) => item(`${d.rel}${d.lastWrite ? `（目录 mtime ${d.lastWrite}）` : ''}`, true));
  if (code === 'C4') scan.c4.hits.forEach((h) => item(h.detail, true));
  if (code === 'C5') scan.c5.hits.forEach((h) => item(`关键词「${h.keyword}」在 ${h.faces.map((x) => `${x.rel}(${x.count}行)`).join(' 与 ')} 各有 ≥${C5_MIN_LINES} 行非指针正文`, false));
  if (code === 'C6') scan.c6.forEach((rel) => item(rel, false));
  if (code === 'C7') scan.c7.forEach((h) => item(h.detail, false));
  L.push(`- 建议: ${SUGGEST[code]}`);
  L.push('');
}

function renderReport(root, scan, pj, applyLog, postScan) {
  const L = [];
  L.push('# COLLAB_INIT_REPORT · 生成物·可重建');
  L.push('');
  L.push('> 本文件由 `collab-init` 自动生成，可用同一命令随时重建；勿手改、勿当权威引用、勿纳入派卡判据。');
  L.push('');
  L.push(`- root: ${toDisplay(root)}`);
  L.push(`- 模式: ${applyLog ? 'apply（已归档判死冲突件）' : 'dry-run（未动任何文件）'}`);
  L.push(`- 扫描排除: ${ARCHIVE_DIR}/、node_modules/、.git/`);
  L.push('');
  L.push('## 结论');
  L.push('');
  L.push(scan.total === 0 ? 'PASS（0 冲突）' : `${scan.total} 项冲突（${Object.entries(scan.byCode).filter(([, n]) => n > 0).map(([c, n]) => `${c}=${n}`).join(' ')}）`);
  L.push('');
  for (const code of ['C1', 'C2', 'C3', 'C4', 'C5', 'C6', 'C7']) {
    const has = code === 'C1' ? scan.c1.length : code === 'C2' ? scan.c2.length : code === 'C3' ? scan.c3.length
      : code === 'C4' ? scan.c4.hits.length : code === 'C5' ? scan.c5.hits.length : code === 'C6' ? scan.c6.length : scan.c7.length;
    if (has) renderCheckSection(L, code, scan);
  }
  // C2 恰 1 个记忆入口时补一条合规说明（防「为什么没列」疑问）
  if (scan.c2All.length === 1) { L.push(`> 备注 C2：检测到 1 个记忆入口（${scan.c2All[0]}），单一入口合规，不记冲突。`); L.push(''); }
  L.push('## project.json 校验');
  L.push('');
  if (!pj.exists) {
    L.push('未检测到 <root>/project.json——跳过校验（新项目可从 team-cli-v2/templates/project.template.json 复制骨架）。');
  } else {
    if (pj.errors.length) pj.errors.forEach((e) => L.push(`- ERROR: ${e}`));
    if (pj.warnings.length) pj.warnings.forEach((w) => L.push(`- WARNING: ${w}`));
    if (pj.notices.length) pj.notices.forEach((n) => L.push(`- NOTICE: ${n}`));
    if (!pj.errors.length && !pj.warnings.length && !pj.notices.length) L.push('- 校验通过：必填齐、事实字段有存在性锚、护栏齐、开关无待确认项。');
  }
  L.push('');
  if (applyLog) {
    L.push('## --apply 实录（移动前后路径对照；只移动，禁删除）');
    L.push('');
    if (!applyLog.length) L.push('无可归档的判死冲突件（C5/C6/C7 类永不自动移动）。');
    else {
      L.push('| 类别 | 原路径 | 归档路径 | 结果 |');
      L.push('|---|---|---|---|');
      applyLog.forEach((m) => L.push(`| ${m.kind} | ${m.rel} | ${m.to ?? '—'} | ${m.ok ? '已移动' : `失败: ${m.why}`} |`));
    }
    L.push('');
    L.push(`## apply 后复扫结论`);
    L.push('');
    L.push(postScan.total === 0 ? 'PASS（0 冲突）' : `${postScan.total} 项冲突残留（${Object.entries(postScan.byCode).filter(([, n]) => n > 0).map(([c, n]) => `${c}=${n}`).join(' ')}）——详见重新跑 dry-run 的报告`);
    L.push('');
  }
  L.push('## 检查口径（机械判据摘要）');
  L.push('');
  L.push('- C1 存在 RUNBOOK*.md／*角色卡*.md／roles/*层*.md 且不在 _collab_archive 下；C2 记忆类文件（含目录名匹配）≥2；C3 存在 .workbuddy/.mimocode/.mimosa/.zcode 目录；');
  L.push('- C4 data/ 下 ≥2 workspace 且其一为 _default，或 data/<ws>/_default 嵌套；C5 AGENTS.md/CLAUDE.md 同一关键词（gate/三态/锚）在 ≥2 处各有 ≥3 行非「见 X」指针正文；');
  L.push('- C6 存在 .jira*／linear*.yml／.github/ISSUE_* 配置；C7 root 下无 AGENTS.md 且无 CLAUDE.md。');
  L.push('- 已知限制：node_modules/.git 不扫描；C1 未做「三卡特征句」内容检测（按契约 §三 文件名口径）；C5 指针判定只识别行首「见/see」式写法。');
  L.push('');
  return L.join('\n');
}

// ---------- 参数解析（collab 专用，不走 team.js 通用 parseArgs——那边不认无值布尔旗标） ----------
// 返回 {ok:true, args}｜{ok:false, code, msg?}：help=0，参数错误=1
function parseCollabArgs(argv) {
  const out = { root: process.cwd(), apply: false };
  for (let i = 0; i < argv.length; i += 1) {
    const t = argv[i];
    if (t === '--root') {
      const v = argv[i + 1];
      if (v === undefined || v.startsWith('--')) return { ok: false, code: 1, msg: '[collab] --root 缺值' };
      out.root = v; i += 1;
    } else if (t.startsWith('--root=')) {
      out.root = t.slice('--root='.length);
    } else if (t === '--apply') {
      out.apply = true;
    } else if (t === '--help' || t === '-h') {
      process.stdout.write('用法: collab-init --root <目录> [--apply] | collab-audit --root <目录>\n  --apply 仅 collab-init 支持；默认 dry-run。\n');
      return { ok: false, code: 0 };
    } else {
      return { ok: false, code: 1, msg: `[collab] 未知参数: ${t}` };
    }
  }
  return { ok: true, args: out };
}

function findingsText(scan) { // stdout/audit 用的人类可读清单
  const L = [];
  const emit = (code, lines) => {
    L.push(`[${code}] ${CHECK_TITLES[code]} · 严重度 ${SEVERITY[code]} · ${AUTO_MODE[code]}`);
    lines.forEach((x) => L.push(`  ${x}`));
    L.push(`  建议: ${SUGGEST[code]}`);
  };
  if (scan.c1.length) emit('C1', scan.c1.map((r) => `- ${r}`));
  if (scan.c2.length) emit('C2', scan.c2.map((r) => `- ${r}`));
  if (scan.c3.length) emit('C3', scan.c3.map((d) => `- ${d.rel}${d.lastWrite ? `（mtime ${d.lastWrite}）` : ''}`));
  if (scan.c4.hits.length) emit('C4', scan.c4.hits.map((h) => `- ${h.detail}`));
  if (scan.c5.hits.length) emit('C5', scan.c5.hits.map((h) => `- 关键词「${h.keyword}」: ${h.faces.map((x) => `${x.rel}(${x.count}行)`).join(', ')}`));
  if (scan.c6.length) emit('C6', scan.c6.map((r) => `- ${r}`));
  if (scan.c7.length) emit('C7', scan.c7.map((h) => `- ${h.detail}`));
  return L.join('\n');
}

function pjText(pj) {
  if (!pj.exists) return 'project.json: 未检测到——跳过校验';
  const L = ['project.json 校验:'];
  pj.errors.forEach((e) => L.push(`  ERROR: ${e}`));
  pj.warnings.forEach((w) => L.push(`  WARNING: ${w}`));
  pj.notices.forEach((n) => L.push(`  NOTICE: ${n}`));
  if (!pj.errors.length && !pj.warnings.length && !pj.notices.length) L.push('  通过（无错误/警告/提示）');
  return L.join('\n');
}

function summaryLine(scan, pj) {
  const base = scan.total === 0 ? 'PASS（0 冲突）'
    : `${scan.total} 项冲突: ${Object.entries(scan.byCode).filter(([, n]) => n > 0).map(([c, n]) => `${c}=${n}`).join(' ')}`;
  // 扫描冲突与 project.json 校验是两回事：校验未过时显式注明，防「PASS」与 exit 1 并列被误读
  return pj && pj.errors.length ? `${base}（注意：project.json 校验未过，exit 1）` : base;
}

// ---------- 命令入口：返回退出码 ----------
export function runCollabCommand(cmd, argv) {
  const parsed = parseCollabArgs(argv);
  if (!parsed.ok) {
    if (parsed.msg) process.stderr.write(`${parsed.msg}\n`);
    return parsed.code;
  }
  const args = parsed.args;
  const root = path.resolve(args.root);
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) {
    process.stderr.write(`[collab] --root 不存在或不是目录: ${root}\n`);
    return 1;
  }
  if (cmd === 'collab-audit' && args.apply) {
    process.stderr.write('[collab] collab-audit 不支持 --apply（audit 只读 stdout，处置走 collab-init --apply）\n');
    return 1;
  }

  const pj = validateProjectJson(root);

  if (cmd === 'collab-audit') { // 轻量复检：只输出 stdout，不写任何文件
    const scan = scanRoot(root);
    process.stdout.write(`== collab-audit ==\nroot: ${toDisplay(root)}\n\n`);
    process.stdout.write(findingsText(scan));
    if (scan.total) process.stdout.write('\n');
    process.stdout.write(`\n${pjText(pj)}\n\n${summaryLine(scan, pj)}\n`);
    return pj.errors.length ? 1 : 0; // 校验错误 ⇒ exit 1（F6/F9）；冲突本身不影响退出码（契约 §二）
  }

  // collab-init
  let scan = scanRoot(root);
  let applyLog = null;
  if (args.apply) {
    applyLog = applyArchive(root, scan);   // 只移动判死件（C1/C2/C3/C4）；C5/C6/C7 永不移动
    scan = scanRoot(root);                 // 移动后复扫（post 状态）
  }
  const report = renderReport(root, scan, pj, applyLog, applyLog ? scan : null); // apply 时 scan 即 post 复扫结果
  const reportPath = path.join(root, REPORT_NAME);
  try {
    fs.writeFileSync(reportPath, report, 'utf8');
  } catch (e) {
    process.stderr.write(`[collab] 报告写入失败: ${e.message}\n`);
    return 1;
  }
  process.stdout.write(applyLog ? `${preApplySummary(scan, applyLog)}${pj.errors.length ? '（注意：project.json 校验未过，exit 1）' : ''}\n` : `${summaryLine(scan, pj)}\n`);
  if (applyLog) {
    const moved = applyLog.filter((m) => m.ok).length;
    const failed = applyLog.filter((m) => !m.ok).length;
    process.stdout.write(`--apply: 已移动 ${moved} 件${failed ? `，失败 ${failed} 件（详见报告实录表）` : ''}\n`);
    if (failed) return 1; // 有移动失败 ⇒ exit 1（处置未完成，须人工看）
  }
  process.stdout.write(`报告: ${toDisplay(reportPath)}（生成物·可重建）\n`);
  if (pj.errors.length) pj.errors.forEach((e) => process.stdout.write(`project.json ERROR: ${e}\n`));
  if (pj.warnings.length) pj.warnings.forEach((w) => process.stdout.write(`project.json WARNING: ${w}\n`));
  if (pj.notices.length) pj.notices.forEach((n) => process.stdout.write(`project.json NOTICE: ${n}\n`));
  return pj.errors.length ? 1 : 0; // 校验错误 ⇒ exit 1；纯冲突发现 ⇒ exit 0
}

// apply 模式下 stdout 的汇总行：以移动前口径计冲突（post 口径已在报告里），保证「归档了哪些」可对账
function preApplySummary(postScan, applyLog) {
  const kinds = {};
  applyLog.forEach((m) => { if (m.ok) kinds[m.kind] = (kinds[m.kind] || 0) + 1; });
  const restored = { ...postScan.byCode };
  for (const [k, n] of Object.entries(kinds)) restored[k] = (restored[k] || 0) + n;
  const total = Object.values(restored).reduce((a, b) => a + b, 0);
  if (total === 0) return 'PASS（0 冲突）';
  return `${total} 项冲突（apply 前）: ${Object.entries(restored).filter(([, n]) => n > 0).map(([c, n]) => `${c}=${n}`).join(' ')}`;
}

// ============================================================================
// D3 纯追加段（卡 DISPATCH-EXEC-20261101-01，契约 TASK_D3.md §二–§四；
// 设计权威＝插件开发方案.md §3.5 第三层「提交拦截」／§3.3 开关护栏、挂起待办 §14.3「挂 pre-commit」）
// 交付物：collab-hook（pre-commit 判据探针）＋ collab-hooks（安装器）。
// 纪律：D1b/D2 判据面冻结——上方既有函数/常量零改动，只读取复用（baseName/toDisplay/C3_DIR_NAMES/ARCHIVE_DIR）；
//       本段只新增；import 声明按 ESM 语义静态提升，置于段首以保「文件末尾纯追加」形态。
// ============================================================================

import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HOOK_NAME = 'pre-commit'; // 目标 hook 文件名（<git-dir>/hooks/pre-commit）

// 判据 c 的行级匹配：JSON 键形状（"键名":），只认 + 行（unified=0 下即本次新增/改写的行）
const PJ_HOOK_SWITCH_RE = /"(baseline|reflect_required|forbidden_paths)"\s*:/;
const PJ_HOOK_APPROVED_RE = /"(approved_by|approved_at|config_version)"\s*:/;

const HOOK_USAGE = '用法:\n'
  + '  collab-hook   --root <仓库>              pre-commit 判据探针（staged 三判据＋冻结路径写入）：命中 ⇒ stderr 原因＋exit 1；干净 exit 0\n'
  + '  collab-hooks  --root <仓库> [--force]    安装 pre-commit shim（两行 sh：exec node "<team.js>" collab-hook --root <仓库>）；目标已存在默认跳过，--force 才覆盖\n';

// ---------- 判据 a：staged 新增（A）记忆文件 ----------
// 契约 §三：MEMORY*／*记忆*.md／*经验*.md／preferences*.md。
// 裁决 2026-11-01（卡 DISPATCH-EXEC-20261101-01 复验）：MEMORY* 收敛为 MEMORY*.md——与 *记忆*.md/*经验*.md 对齐，
// 防 memory.js 等源码文件误拦；契约字面「不限扩展名」驳回。判据 c 口径同日采纳（+行含 approved 键即算更新）。
function isMemoryNewHit(rel) {
  const base = baseName(rel);
  if (!/\.md$/i.test(base)) return false; // 四模式统一要求 .md（裁决 2026-11-01）
  return /^memory/i.test(base) || base.includes('记忆') || base.includes('经验') || /^preferences/i.test(base);
}

// ---------- 判据 b：staged 新增（A）协议副本（_collab_archive/ 下豁免） ----------
function isUnderArchive(rel) { return rel === ARCHIVE_DIR || rel.startsWith(`${ARCHIVE_DIR}/`); }
function isProtocolNewHit(rel) { // 判据面与 D2 isC1Hit 同构，另加归档豁免
  if (isUnderArchive(rel)) return false;
  const base = baseName(rel);
  if (!/\.md$/i.test(base)) return false;
  if (/^runbook/i.test(base)) return true;
  if (base.includes('角色卡')) return true;
  const segs = rel.split('/');
  return segs.length >= 2 && segs.slice(0, -1).some((s) => s.toLowerCase() === 'roles') && base.includes('层');
}

// ---------- 冻结路径写入（契约 F6／方案 §3.5「写入冻结路径」） ----------
// 冻结集合复用 D2 的 C3_DIR_NAMES（前代工具残留目录，单一事实源）；删除（D）不拦——清理残留是合规动作。
const FROZEN_DIR_NAMES = C3_DIR_NAMES;
function isFrozenPathHit(rel) {
  return FROZEN_DIR_NAMES.has(rel.split('/')[0].toLowerCase());
}

// ---------- git 子进程（cwd 钉在 --root；git 缺失/失败统一收口） ----------
function gitRun(cwd, args) {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
  if (r.error) return { ok: false, code: -1, stdout: '', stderr: r.error.message };
  return { ok: r.status === 0, code: r.status, stdout: String(r.stdout || ''), stderr: String(r.stderr || '') };
}
function firstLine(s) { return String(s || '').split(/\r?\n/)[0].trim(); }

// ---------- 解析 git diff --cached --name-status -z ----------
// -z 实测字段序（git for windows，od 验证）：每字段 NUL 结尾——
//   常规：<status>\0<path>\0；R/C：<status>\0<new>\0<orig>\0（orig 独占下一段，跳过）。
function collectStaged(root) {
  const d = gitRun(root, ['diff', '--cached', '--name-status', '-z']);
  if (!d.ok) return { error: d };
  const fields = d.stdout.split('\0');
  const entries = [];
  for (let i = 0; i < fields.length; i += 1) {
    const f = fields[i];
    if (!f) continue;
    const tab = f.indexOf('\t');
    if (tab >= 0) { // 防御：个别版本同段 <status>\t<path> 形式
      entries.push({ status: f.slice(0, tab).trim(), rel: f.slice(tab + 1) });
      continue;
    }
    const status = f.trim();
    const rel = fields[i + 1] || '';
    i += 1;
    if (status[0] === 'R' || status[0] === 'C') i += 1; // orig path 段
    if (!rel) continue;
    entries.push({ status, rel });
  }
  return { entries };
}

// ---------- 判据 c：project.json 开关字段 staged 变更且同 diff 无 approved 更新行 ----------
function projectJsonHookHits(root, rels) {
  const hits = [];
  for (const rel of rels) {
    const d = gitRun(root, ['diff', '--cached', '--unified=0', '--', rel]);
    if (!d.ok) { hits.push({ kind: 'error', msg: `[collab-hook] git diff --cached 读取失败（${rel}）: ${firstLine(d.stderr)}` }); continue; }
    const added = d.stdout.split(/\r?\n/).filter((l) => l.startsWith('+') && !l.startsWith('+++'));
    if (!added.some((l) => PJ_HOOK_SWITCH_RE.test(l))) continue; // 本 diff 未触及开关字段 ⇒ 判据不适用
    if (!added.some((l) => PJ_HOOK_APPROVED_RE.test(l))) hits.push({ kind: 'c', rel });
  }
  return hits;
}

// ---------- collab-hook 探针主体 ----------
function runHookProbe(args) {
  if (args.force) { process.stderr.write('[collab-hook] 不支持 --force（--force 仅 collab-hooks 安装器使用）\n'); return 1; }
  const root = path.resolve(args.root);
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) {
    process.stderr.write(`[collab-hook] --root 不存在或不是目录: ${root}\n`);
    return 1;
  }
  const top = gitRun(root, ['rev-parse', '--show-toplevel']);
  if (!top.ok) {
    process.stderr.write(`[collab-hook] 非 git 仓库或 git 不可用: ${root}（${firstLine(top.stderr)}）\n`);
    process.stderr.write('[collab-hook] 已知边界：本探针只覆盖 git 仓库的 staged 内容（详见 D3_REPORT 已知绕过节）\n');
    return 1;
  }
  const staged = collectStaged(root);
  if (staged.error) {
    process.stderr.write(`[collab-hook] git diff --cached --name-status 失败: ${firstLine(staged.error.stderr)}\n`);
    return 1;
  }

  const hits = [];
  for (const e of staged.entries) {
    if (e.status === 'A' && isMemoryNewHit(e.rel)) {
      hits.push(`[collab-hook] 拒绝提交: 新增记忆文件 ${e.rel} — 记忆单一入口：走台账/权威位，不新建记忆文件（判据 a／方案 §3.5 第三层）`);
    }
  }
  for (const e of staged.entries) {
    if (e.status === 'A' && isProtocolNewHit(e.rel)) {
      hits.push(`[collab-hook] 拒绝提交: 新增协议副本 ${e.rel} — 协议唯一权威在外部源，仓库内禁止新增副本（判据 b；_collab_archive/ 下豁免）`);
    }
  }
  for (const e of staged.entries) {
    if (e.status !== 'D' && isFrozenPathHit(e.rel)) {
      hits.push(`[collab-hook] 拒绝提交: 冻结路径写入 ${e.rel} — 前代工具目录已冻结，禁止再写入（方案 §3.5「写入冻结路径」／契约 F6）`);
    }
  }
  const pjRels = [...new Set(staged.entries
    .filter((e) => e.status !== 'D' && baseName(e.rel) === 'project.json').map((e) => e.rel))];
  for (const h of projectJsonHookHits(root, pjRels)) {
    hits.push(h.kind === 'error' ? h.msg
      : `[collab-hook] 拒绝提交: ${h.rel} 的开关字段（baseline/reflect_required/forbidden_paths）有 staged 变更，但同 diff 内无 approved_by/approved_at/config_version 更新行 — 规则字段变更须人审留痕（判据 c／方案 §3.3）`);
  }

  if (hits.length) {
    process.stderr.write(`${hits.join('\n')}\n`);
    process.stderr.write(`[collab-hook] 命中 ${hits.length} 条 ⇒ exit 1（git commit 被拦截；--no-verify 可绕过，属已知边界）\n`);
    return 1;
  }
  process.stdout.write('[collab-hook] 干净：staged 内容未命中三判据与冻结路径（exit 0）\n');
  return 0;
}

// ---------- collab-hooks 安装器 ----------
function teamJsAbsPath() { // collab.js 与 team.js 同目录（src/），从模块 URL 推导，免受 cwd 影响
  return fileURLToPath(new URL('./team.js', import.meta.url));
}
function shimContent(teamJsAbs, repoAbs) { // 契约 §二.1：两行 sh
  // 路径统一 POSIX 斜杠：sh 双引号内安全；Windows node 同样接受 D:/ 风格
  return `#!/bin/sh\nexec node "${toDisplay(teamJsAbs)}" collab-hook --root "${toDisplay(repoAbs)}"\n`;
}
function printShim(content) {
  const l2 = content.split('\n')[1] || '';
  process.stdout.write(`  shim 内容: ${l2}\n`);
}

function runHookInstall(args) {
  const root = path.resolve(args.root);
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) {
    process.stderr.write(`[collab-hooks] --root 不存在或不是目录: ${root}\n`);
    return 1;
  }
  const g = gitRun(root, ['rev-parse', '--git-path', 'hooks']);
  if (!g.ok || !g.stdout.trim()) {
    process.stderr.write(`[collab-hooks] --root 不是 git 仓库: ${root}（${firstLine(g.stderr)}）\n`);
    return 1;
  }
  const gitPathOut = g.stdout.trim();
  const hooksDir = path.isAbsolute(gitPathOut) ? gitPathOut : path.resolve(root, gitPathOut);
  const hookPath = path.join(hooksDir, HOOK_NAME);
  const content = shimContent(teamJsAbsPath(), root);

  if (fs.existsSync(hookPath)) {
    if (!args.force) {
      process.stdout.write(`[collab-hooks] 目标已存在，跳过（--force 可覆盖）: ${hookPath}\n`);
      return 0;
    }
    try {
      fs.writeFileSync(hookPath, content, 'utf8');
    } catch (e) {
      process.stderr.write(`[collab-hooks] shim 覆盖失败: ${e.message}\n`);
      return 1;
    }
    process.stdout.write(`[collab-hooks] 已覆盖（--force）: ${hookPath}\n`);
    printShim(content);
    return 0;
  }
  try {
    fs.mkdirSync(hooksDir, { recursive: true });
    fs.writeFileSync(hookPath, content, 'utf8');
  } catch (e) {
    process.stderr.write(`[collab-hooks] shim 写入失败: ${e.message}\n`);
    return 1;
  }
  process.stdout.write(`[collab-hooks] 已安装 pre-commit shim: ${hookPath}\n`);
  printShim(content);
  return 0;
}

// ---------- D3 命令入口（team.js 注册 collab-hook/collab-hooks 时调用；返回进程退出码） ----------
export function runCollabHookCommand(cmd, argv) {
  const parsed = parseHookArgs(argv);
  if (!parsed.ok) {
    if (parsed.msg) process.stderr.write(`${parsed.msg}\n`);
    return parsed.code;
  }
  if (cmd === 'collab-hook') return runHookProbe(parsed.args);
  if (cmd === 'collab-hooks') return runHookInstall(parsed.args);
  process.stderr.write(`[collab] 未知命令: ${cmd}\n`);
  return 1;
}

// ---------- D3 参数解析（collab 专用第二解析器：--root／--force／--help；不改既有 parseCollabArgs） ----------
function parseHookArgs(argv) {
  const out = { root: process.cwd(), force: false };
  for (let i = 0; i < argv.length; i += 1) {
    const t = argv[i];
    if (t === '--root') {
      const v = argv[i + 1];
      if (v === undefined || v.startsWith('--')) return { ok: false, code: 1, msg: '[collab] --root 缺值' };
      out.root = v; i += 1;
    } else if (t.startsWith('--root=')) {
      out.root = t.slice('--root='.length);
    } else if (t === '--force') {
      out.force = true;
    } else if (t === '--help' || t === '-h') {
      process.stdout.write(HOOK_USAGE);
      return { ok: false, code: 0 };
    } else {
      return { ok: false, code: 1, msg: `[collab] 未知参数: ${t}` };
    }
  }
  return { ok: true, args: out };
}

// ============================================================================
// D4 纯追加段（卡 DISPATCH-EXEC-20261101-01，契约 TASK_D4.md §二.3／§三 F5）
// 交付物：collab-checklist --card <卡号> [--root <目录>] —— 卡面锚展开一跳审计。
// 与上方 D2 段「不 import store」边界的说明：本段按契约「数据经 store.js 读取（同 d1b 测试用法）」
// 只读账本（getCard／allReceipts），仍不进状态机 handler、不写任何账本文件。
// 纪律：D1b/D2/D3 判据面冻结——上方既有函数/常量零改动，只读取复用（toDisplay）。
// 锚解析口径（机械、保守）：锚字符串按空白分词，逐 token 试配「路径[:行号]」；
//   路径特征＝含 / 或 \ 或盘符前缀，或以 .扩展名 结尾；行号＝token 尾部 :<数字>（:n-m 区间取起点）。
//   解析不出路径记号的锚（hash 类／纯文本类）标 UNPARSED，不计失败（中性）。
// 核验口径：文件存在（纯路径＝文件或目录存在）；带行号时行号 ≤ 文件实际行数；任一 MISSING ⇒ exit 1。
// 期望集＝该卡非 REPORT 回单 anchors 并集（同 verify 口径，只读复算用于审计展示）。
// ============================================================================

import { getDataDir, getCard as getStoredCard, allReceipts as allStoredReceipts } from './store.js';

// 沙盒根＝src/ 上两级（collab.js 与 team.js 同目录）；相对路径兜底解析基准之一
const D4_SANDBOX_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

const CHECKLIST_USAGE = '用法: collab-checklist --card <卡号> [--root <目录>]\n'
  + '  卡面锚展开一跳审计（D4 纯新增；数据经 store.js 只读账本，不进状态机 handler、不写账本）。\n'
  + '  逐锚解析「路径[:行号]」记号做存在性核验：文件存在／行号 ≤ 实际行数／纯路径存在；\n'
  + '  解析不出路径记号的锚（hash 类／纯文本类）标 UNPARSED 不计失败（中性）；\n'
  + '  全部 OK（UNPARSED 中性）⇒ exit 0；任一 MISSING ⇒ exit 1。\n'
  + '  相对路径解析顺序：--root 优先 → cwd → 沙盒根（team-cli-v2 上级）。\n';

// ---------- D4 参数解析（第三解析器：--card 必填／--root 可选／--help；不改既有两个解析器） ----------
function parseChecklistArgs(argv) {
  const out = { root: null, card: null };
  for (let i = 0; i < argv.length; i += 1) {
    const t = argv[i];
    if (t === '--card') {
      const v = argv[i + 1];
      if (v === undefined || v.startsWith('--')) return { ok: false, code: 1, msg: '[collab-checklist] --card 缺值' };
      out.card = v; i += 1;
    } else if (t === '--root') {
      const v = argv[i + 1];
      if (v === undefined || v.startsWith('--')) return { ok: false, code: 1, msg: '[collab-checklist] --root 缺值' };
      out.root = v; i += 1;
    } else if (t.startsWith('--card=')) {
      out.card = t.slice('--card='.length);
    } else if (t.startsWith('--root=')) {
      out.root = t.slice('--root='.length);
    } else if (t === '--help' || t === '-h') {
      process.stdout.write(CHECKLIST_USAGE);
      return { ok: false, code: 0 };
    } else {
      return { ok: false, code: 1, msg: `[collab-checklist] 未知参数: ${t}` };
    }
  }
  if (!out.card) return { ok: false, code: 1, msg: '[collab-checklist] 缺必填项: --card <卡号>' };
  return { ok: true, args: out };
}

// ---------- 锚字符串 → { path, line|null }｜null（UNPARSED：解析不出路径记号） ----------
// 机械判据：空白分词后逐 token 试配 ^((?:盘符:)?[^:\s]*)(?::(\d+)(?:-\d+)?)?$；
// 路径特征＝含 / 或 \ 或盘符前缀，或以 .扩展名 结尾（裸词无路径特征 ⇒ UNPARSED，保守不误判）。
function parseAnchorPathToken(anchor) {
  const tokens = String(anchor).trim().split(/\s+/);
  for (const rawTok of tokens) {
    const tok = rawTok.replace(/[,，;；。）)」』]+$/u, ''); // 去尾部标点
    const m = /^((?:[A-Za-z]:)?[^:\s]*)(?::(\d+)(?:-\d+)?)?$/.exec(tok);
    if (!m) continue;
    const p = m[1];
    if (!p) continue;
    const isPathLike = /[\\/]/.test(p) || /^[A-Za-z]:/.test(p) || /\.[A-Za-z0-9]+$/.test(p);
    if (!isPathLike) continue;
    return { path: p, line: m[2] ? Number(m[2]) : null };
  }
  return null;
}

// ---------- 相对路径解析：--root 优先 → cwd → 沙盒根；都不存在时返回首个候选（供 MISSING 报告） ----------
function resolveAnchorPath(p, rootDir) {
  const segs = p.split(/[\\/]/);
  const candidates = [];
  if (rootDir) candidates.push(path.join(rootDir, ...segs));
  candidates.push(path.resolve(...segs));
  candidates.push(path.join(D4_SANDBOX_ROOT, ...segs));
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return candidates[0];
}

// ---------- 实际行数：按 \n 分段，末尾空段不计（"a\nb\n"＝2 行） ----------
function countFileLines(abs) {
  const text = fs.readFileSync(abs, 'utf8');
  const lines = text.split(/\r?\n/);
  if (lines.length && lines[lines.length - 1] === '') lines.pop();
  return lines.length;
}

// ---------- D4 命令入口（team.js 注册 collab-checklist 时调用；返回进程退出码） ----------
export function runCollabChecklistCommand(cmd, argv) {
  const parsed = parseChecklistArgs(argv);
  if (!parsed.ok) {
    if (parsed.msg) process.stderr.write(`${parsed.msg}\n`);
    return parsed.code;
  }
  const { card: cardId, root } = parsed.args;
  const rootDir = root ? path.resolve(root) : null;
  if (rootDir && (!fs.existsSync(rootDir) || !fs.statSync(rootDir).isDirectory())) {
    process.stderr.write(`[collab-checklist] --root 不存在或不是目录: ${rootDir}\n`);
    return 1;
  }

  const card = getStoredCard(cardId);
  if (!card) {
    process.stderr.write(`[collab-checklist] 卡不存在: ${cardId}（workspace=${process.env.TEAM_COLLAB_WORKSPACE || '_default'}，data=${getDataDir()}）\n`);
    return 1;
  }

  // 期望锚集＝该卡非 REPORT 回单 anchors 并集（同 verify 口径：只增不减；只读复算用于审计展示）
  const receipts = allStoredReceipts().filter(r => r.card_id === cardId && r.verdict !== 'REPORT');
  const expected = [];
  for (const r of receipts) {
    for (const a of (r.anchors || [])) {
      if (!expected.includes(a)) expected.push(a);
    }
  }
  // 验收项登记并集（同 verify 口径）＋卡面 verification 的通过状态
  const registered = [];
  const regIds = new Set();
  for (const r of receipts) {
    for (const item of (r.acceptance || [])) {
      if (item && item.id && !regIds.has(item.id)) { regIds.add(item.id); registered.push(item); }
    }
  }
  const ver = card.verification || null;
  const accRes = (ver && Array.isArray(ver.acceptance_results)) ? ver.acceptance_results : [];

  process.stdout.write(`== collab-checklist ==\ncard: ${cardId}\nworkspace: ${process.env.TEAM_COLLAB_WORKSPACE || '_default'}\nroot: ${rootDir ? toDisplay(rootDir) : '(未给 --root：按 cwd→沙盒根 解析相对路径)'}\n\nanchors:\n`);

  let okCount = 0;
  let missCount = 0;
  let unparsedCount = 0;
  let missingAny = false;
  for (const a of expected) {
    const parsedA = parseAnchorPathToken(a);
    if (!parsedA) {
      unparsedCount += 1;
      process.stdout.write(`  UNPARSED  ${a}（解析不出路径记号，中性不计失败）\n`);
      continue;
    }
    const abs = resolveAnchorPath(parsedA.path, rootDir);
    let st = 'OK';
    let why = '';
    if (!fs.existsSync(abs)) {
      st = 'MISSING';
      why = '路径不存在';
    } else if (parsedA.line != null) {
      let isFile = false;
      let lineCount = 0;
      try {
        isFile = fs.statSync(abs).isFile();
        lineCount = isFile ? countFileLines(abs) : 0;
      } catch { isFile = false; }
      if (!isFile) {
        st = 'MISSING';
        why = '非文件（无法按行核验）';
      } else if (parsedA.line > lineCount) {
        st = 'MISSING';
        why = `行号 ${parsedA.line} > 实际行数 ${lineCount}`;
      }
    }
    if (st === 'OK') {
      okCount += 1;
      process.stdout.write(`  OK        ${a}\n`);
    } else {
      missCount += 1;
      missingAny = true;
      process.stdout.write(`  MISSING   ${a}（${why}）\n`);
    }
  }
  if (expected.length === 0) process.stdout.write('  （该卡无非 REPORT 回单锚登记：0 条）\n');

  process.stdout.write('\nacceptance:\n');
  if (registered.length === 0) process.stdout.write('  （无验收项登记）\n');
  for (const it of registered) {
    const m = accRes.find(x => x.id === it.id);
    const passed = !!(m && m.pass === true);
    const txt = String(it.text || '').replace(/\s+/g, ' ').slice(0, 60);
    process.stdout.write(`  ${passed ? 'pass=true ' : 'pass=false'} ${it.id}${txt ? `  ${txt}` : ''}${m ? '' : '（未验）'}\n`);
  }

  process.stdout.write(`\nresult: ${expected.length} 锚（OK ${okCount} / MISSING ${missCount} / UNPARSED ${unparsedCount}）；验收项 ${registered.length} 条\n`);
  process.stdout.write(missingAny
    ? 'MISSING 命中 ⇒ exit 1（核验未过，锚引用与磁盘现状不符）\n'
    : '无 MISSING（UNPARSED 中性不计失败）⇒ exit 0\n');
  return missingAny ? 1 : 0;
}

// ============================================================================
// D5 纯追加段（卡 DISPATCH-EXEC-20261101-01，契约 TASK_D5.md §二.件②／§三 F4–F6）
// 交付物：C8 decision 锚衰减审计——扫描 notes 中 category=decision 且创建早于 N 天
//         （默认 45，--decay-days 可调）的条目，复用 D4 parseAnchorPathToken 提取正文中
//         「路径[:行号]」记号核存在性；失效 ⇒「⚠ 待复核」列表（卡/文件/哪条锚）；
//         新鲜条目跳过；全 OK ⇒ 该项 PASS；audit 整体 exit 语义不变（exit 1 仅 project.json 校验错误）。
// 纪律：D1b–D4 判据面冻结——上方既有函数/常量零改动，只读取复用
//       （parseAnchorPathToken/resolveAnchorPath/countFileLines/toDisplay/validateProjectJson/scanRoot/
//         findingsText/pjText/summaryLine/CHECK_TITLES）；本段只新增（新解析器 parseDecayArgs，
//         不改既有 parseCollabArgs/parseHookArgs/parseChecklistArgs）。
// 边界说明：C8 使 collab-audit 对 env 账本 notes.json 有一次只读访问（契约件② 明授；
//           同 D4 段先例——数据经 store.js 只读账本，不写任何账本文件）。import 按 ESM 静态提升置于段首。
// 保守口径：ts 缺失/不可解析的 decision 条目视为新鲜跳过（不误报）；无 ref 记「—」。
// ============================================================================

import { loadNotes } from './store.js';

const DECAY_USAGE = '用法: collab-audit --root <目录> [--decay-days <N>]\n'
  + '  C8 决策锚衰减（D5 纯新增）：扫描 notes 中 category=decision 且创建早于 N 天（默认 45）的条目，\n'
  + '  复用 parseAnchorPathToken 提取正文「路径[:行号]」记号核存在性；失效列「⚠ 待复核」（卡/文件/哪条锚）；\n'
  + '  新鲜条目跳过；全 OK ⇒ 该项 PASS。C8 不改变 audit 整体 exit 语义（exit 1 仅 project.json 校验错误）。\n';

// ---------- D5 参数解析（第四解析器：--root／--decay-days／--apply 拒绝／--help；不改既有三个解析器） ----------
function parseDecayArgs(argv) {
  const out = { root: process.cwd(), decayDays: 45 };
  const badDays = (v) => `[collab] --decay-days 须为正整数（天），实际: ${v}`;
  for (let i = 0; i < argv.length; i += 1) {
    const t = argv[i];
    if (t === '--root') {
      const v = argv[i + 1];
      if (v === undefined || v.startsWith('--')) return { ok: false, code: 1, msg: '[collab] --root 缺值' };
      out.root = v; i += 1;
    } else if (t.startsWith('--root=')) {
      out.root = t.slice('--root='.length);
    } else if (t === '--decay-days') {
      const v = argv[i + 1];
      if (v === undefined || v.startsWith('--')) return { ok: false, code: 1, msg: '[collab] --decay-days 缺值' };
      const n = Number(v);
      if (!Number.isInteger(n) || n <= 0) return { ok: false, code: 1, msg: badDays(v) };
      out.decayDays = n; i += 1;
    } else if (t.startsWith('--decay-days=')) {
      const v = t.slice('--decay-days='.length);
      const n = Number(v);
      if (!Number.isInteger(n) || n <= 0) return { ok: false, code: 1, msg: badDays(v) };
      out.decayDays = n;
    } else if (t === '--apply') {
      return { ok: false, code: 1, msg: '[collab] collab-audit 不支持 --apply（audit 只读 stdout，处置走 collab-init --apply）' };
    } else if (t === '--help' || t === '-h') {
      process.stdout.write(DECAY_USAGE);
      return { ok: false, code: 0 };
    } else {
      return { ok: false, code: 1, msg: `[collab] 未知参数: ${t}` };
    }
  }
  return { ok: true, args: out };
}

// ---------- C8 锚记号提取：正文 token → { path, line|null }｜null ----------
// 判定器＝D4 parseAnchorPathToken（零改动复用）；本函数只做「粘连剥离」的候选搜索：
// 先去常见前导包裹符，再从最长前缀起逐字符缩短，首个能被 parseAnchorPathToken 解析出路径记号的前缀即命中。
// 上下限：最短 4 字符（如 a.js），防极短误命中；找不到＝null（该 token 无锚记号，中性）。
function extractFirstAnchorToken(rawTok) {
  const tok0 = String(rawTok || '').replace(/^[（〔【"'「『〈《]+/, '');
  for (let end = tok0.length; end >= 4; end -= 1) {
    const cand = parseAnchorPathToken(tok0.slice(0, end));
    if (cand) return cand;
  }
  return null;
}

// ---------- C8 扫描器：decision note 锚衰减（只读，不写任何文件） ----------
// 返回 { totalNotes, decisionCount, staleCount, anchorsChecked, findings[] }；
// findings[]: { ref, ts, path, token, why } —— token＝「路径[:行号]」记号原文，path＝其中的文件路径。
function scanDecisionDecay(rootDir, decayDays) {
  // D6（契约 TASK_D6.md §二.件② 联动）：res 增计 skippedSuperseded（已被 supersede 而跳过的 decision 条数）
  const res = { totalNotes: 0, decisionCount: 0, staleCount: 0, anchorsChecked: 0, skippedSuperseded: 0, findings: [] };
  let notes;
  try {
    notes = loadNotes().notes || [];
  } catch {
    return res; // 账本不可读 ⇒ 按 0 条处理（不致命、不误报）
  }
  res.totalNotes = notes.length;
  const cutoffMs = Date.now() - decayDays * 24 * 60 * 60 * 1000;
  for (const n of notes) {
    if (!n || n.category !== 'decision' || !n.ts) continue;
    // D6（契约 TASK_D6.md §二.件② 联动）：已被 supersede 的 decision＝结论已作废，C8 不再核锚（跳过）。
    // 标记由 tools.js 追加段 team_note_supersede 写入（superseded_by:<新seq>）；无标记的 decision 照旧核验。
    if (n.superseded_by != null) { res.skippedSuperseded += 1; continue; }
    res.decisionCount += 1;
    const t = Date.parse(n.ts);
    if (!Number.isFinite(t) || t >= cutoffMs) continue; // 新鲜（或时间不可解析，保守）⇒ 跳过
    res.staleCount += 1;
    // 复用 D4 parseAnchorPathToken：正文逐空白 token 提取「路径[:行号]」记号。
    // 提取面比 D4 宽一处（自由文本 vs 单锚字符串）：正文记号常与标点/旁注粘连（如「…ghost.md:7（已失效）」），
    // 故对每个空白 token 做「最长前缀切片搜索」——每个候选前缀仍交 parseAnchorPathToken 判定（同一事实源），
    // 取首个（即最长）能解析出路径记号的前缀；判不正则/不像路径的结果与 D4 完全一致（保守不误判）。
    const seen = new Set();
    for (const rawTok of String(n.text || '').split(/\s+/)) {
      const tok = extractFirstAnchorToken(rawTok);
      if (!tok) continue;
      const key = `${tok.path}|${tok.line == null ? '' : tok.line}`;
      if (seen.has(key)) continue;
      seen.add(key);
      res.anchorsChecked += 1;
      const abs = resolveAnchorPath(tok.path, rootDir);
      let why = '';
      if (!fs.existsSync(abs)) {
        why = '路径不存在';
      } else if (tok.line != null) {
        let isFile = false;
        let lineCount = 0;
        try {
          isFile = fs.statSync(abs).isFile();
          lineCount = isFile ? countFileLines(abs) : 0;
        } catch { isFile = false; }
        if (!isFile) why = '非文件（无法按行核验）';
        else if (tok.line > lineCount) why = `行号 ${tok.line} > 实际行数 ${lineCount}`;
      }
      if (why) {
        res.findings.push({
          ref: n.ref || null,
          ts: n.ts,
          path: tok.path,
          token: tok.line != null ? `${tok.path}:${tok.line}` : tok.path,
          why,
        });
      }
    }
  }
  return res;
}

// ---------- C8 输出组装（audit stdout 用；仿 findingsText 段式） ----------
function decayText(decay, decayDays) {
  const L = [];
  L.push(`[C8] 决策锚衰减（decision note 锚存在性） · 严重度 low · report-only（衰减阈值 ${decayDays} 天，--decay-days 可调）`);
  // D6：行尾追加「supersede 跳过 N 条」观测位（契约 §二.件② 联动的可机械复算证据；既有片段零改动）
  L.push(`  扫描 notes ${decay.totalNotes} 条: decision ${decay.decisionCount} 条 / 超期 ${decay.staleCount} 条 / 核锚 ${decay.anchorsChecked} 个 / supersede 跳过 ${decay.skippedSuperseded || 0} 条`);
  for (const f of decay.findings) {
    L.push(`  ⚠ 待复核: 卡=${f.ref || '—'} 文件=${f.path} 锚=${f.token}（${f.why}）`);
  }
  L.push(decay.findings.length
    ? `  ⇒ ${decay.findings.length} 条待复核（C8 只列清单，不改变 audit exit 语义；复核与处置须人工/裁决）`
    : '  ⇒ PASS（0 条待复核）');
  L.push('  建议: 锚失效的旧 decision 人工复核后补发新 decision（或 supersede 原卡）；新鲜条目未到衰减期不列。');
  return L.join('\n') + '\n';
}

// ---------- D5 命令入口（team.js 注册路由 collab-audit 时调用；返回进程退出码） ----------
// 与 D2 runCollabCommand 的分工：C1–C7 判定全部原样复用（validateProjectJson/scanRoot 零改动），
// 输出组装复用 findingsText/pjText/summaryLine，仅在两者之间插入 C8 段；exit 语义不变（exit 1 仅 pj.errors）。
export function runCollabAuditCommand(cmd, argv) {
  const parsed = parseDecayArgs(argv);
  if (!parsed.ok) {
    if (parsed.msg) process.stderr.write(`${parsed.msg}\n`);
    return parsed.code;
  }
  const args = parsed.args;
  const root = path.resolve(args.root);
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) {
    process.stderr.write(`[collab] --root 不存在或不是目录: ${root}\n`);
    return 1;
  }

  const pj = validateProjectJson(root);
  const scan = scanRoot(root);
  const decay = scanDecisionDecay(root, args.decayDays); // C8（只读 env 账本 notes.json）

  process.stdout.write(`== collab-audit ==\nroot: ${toDisplay(root)}\n\n`);
  process.stdout.write(findingsText(scan));
  if (scan.total) process.stdout.write('\n');
  process.stdout.write(decayText(decay, args.decayDays));
  process.stdout.write(`\n${pjText(pj)}\n\n${summaryLine(scan, pj)}\n`);
  return pj.errors.length ? 1 : 0; // exit 语义不变（契约件②）：校验错误 ⇒ exit 1；C8 冲突不影响退出码
}

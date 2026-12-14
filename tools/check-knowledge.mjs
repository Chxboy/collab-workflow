#!/usr/bin/env node
// 知识收尾检查：借 neat-freak governance 的机械核对，按本仓边界裁剪。
// 用法：node tools/check-knowledge.mjs
// 检查：相对链接、记忆索引、版本一致、包边界、条文覆盖。退出码 0=全过，1=有问题。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const here = path.dirname(fileURLToPath(import.meta.url));
const maintenance = path.resolve(here, '..');
const root = path.resolve(maintenance, '..');
const failures = [];
const notes = [];

function checkLinks() {
  const files = [
    path.join(root, 'AGENTS.md'),
    path.join(root, 'README.md'),
    path.join(root, 'FRAMEWORK_MAINTENANCE.md'),
    path.join(maintenance, 'AGENTS.md'),
    ...fs.readdirSync(path.join(maintenance, 'docs')).filter((f) => f.endsWith('.md')).map((f) => path.join(maintenance, 'docs', f)),
    ...fs.readdirSync(path.join(maintenance, 'plugins/collab-workflow/references')).filter((f) => f.endsWith('.md')).map((f) => path.join(maintenance, 'plugins/collab-workflow/references', f)),
  ];
  let checked = 0;
  for (const f of files) {
    if (!fs.existsSync(f)) continue;
    const text = fs.readFileSync(f, 'utf8');
    for (const m of text.matchAll(/\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
      let target = m[1];
      if (/^(https?:|mailto:|#)/.test(target)) continue;
      if (target.startsWith('/') || /^[A-Za-z]:/.test(target)) continue;
      target = target.replace(/[?#].*$/, '');
      checked++;
      if (!fs.existsSync(path.resolve(path.dirname(f), target))) failures.push(`死链：${path.relative(root, f)} -> ${m[1]}`);
    }
  }
  notes.push(`相对链接 ${checked} 条`);
}

function checkMemory() {
  const dir = process.env.COLLAB_MEMORY_DIR;
  if (!dir) {
    notes.push('记忆检查跳过：COLLAB_MEMORY_DIR 未设');
    return;
  }
  const idx = path.join(dir, 'MEMORY.md');
  if (!fs.existsSync(idx)) {
    notes.push('记忆索引不存在（跳过）');
    return;
  }
  const links = [...fs.readFileSync(idx, 'utf8').matchAll(/\]\(([^)]+\.md)\)/g)].map((m) => m[1]);
  for (const l of links) if (!fs.existsSync(path.join(dir, l))) failures.push(`记忆索引指向缺失文件：${l}`);
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.md') && f !== 'MEMORY.md');
  const unindexed = files.filter((f) => !links.includes(f));
  if (unindexed.length) failures.push(`记忆文件未入索引：${unindexed.join('、')}`);
  notes.push(`记忆索引 ${links.length} 条 / 记忆文件 ${files.length} 个`);
}

function checkSkillPointer() {
  const home = process.env.USERPROFILE || process.env.HOME;
  const dir = process.env.COLLAB_SKILLS_DIR || (home ? path.join(home, '.zcode', 'skills') : null);
  if (!dir) {
    notes.push('技能漂移检查跳过：COLLAB_SKILLS_DIR 未设且无 HOME');
    return;
  }
  const card = path.join(dir, 'collab-executor', 'SKILL.md');
  if (!fs.existsSync(card)) {
    notes.push(`技能漂移检查跳过：${card} 不存在`);
    return;
  }
  const text = fs.readFileSync(card, 'utf8');
  const pointer = 'resources/framework/protocol/ROLES.md';
  if (!text.includes(pointer)) failures.push(`个人卡与协议真源漂移：${card} 缺指针 ${pointer}`);
  else notes.push('个人卡指向协议真源');
}

function checkVersions() {
  const read = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
  const pkg = read(path.join(maintenance, 'plugins/collab-workflow/package.json')).version;
  const plugin = read(path.join(maintenance, 'plugins/collab-workflow/plugin.json')).version;
  const market = read(path.join(maintenance, 'marketplace.json'));
  const marketVersion = market.plugins?.[0]?.version ?? market.plugins?.[0]?.plugin?.version;
  if (!(pkg === plugin && pkg === marketVersion)) failures.push(`版本不一致：package=${pkg} plugin=${plugin} marketplace=${marketVersion}`);
  notes.push(`版本 ${pkg}`);
}

function checkManifest() {
  const p = path.join(maintenance, 'plugins/collab-workflow/package.manifest.json');
  if (!fs.existsSync(p)) {
    notes.push('package.manifest.json 不存在（跳过）');
    return;
  }
  const m = JSON.parse(fs.readFileSync(p, 'utf8'));
  const bad = m.files.filter((f) => /^\.collab\/|^data\/|\.mimosa|^[A-Za-z]:/.test(f.path));
  if (bad.length) failures.push(`包清单含禁带路径：${bad.slice(0, 3).map((x) => x.path).join('、')}`);
  notes.push(`包清单 ${m.files.length} 件`);
}

function checkCoverage() {
  const script = path.join(root, '测试仓库/tools/check-coverage.mjs');
  if (!fs.existsSync(script)) {
    notes.push('条文覆盖脚本不存在（跳过）');
    return;
  }
  try {
    const out = execFileSync(process.execPath, [script], { cwd: path.dirname(script), encoding: 'utf8' });
    const line = out.split('\n').find((l) => l.startsWith('条文覆盖：')) ?? '条文覆盖：ok';
    notes.push(line.trim());
  } catch (e) {
    failures.push(`条文覆盖检查失败：${(e.stdout || e.message).trim().split('\n')[0]}`);
  }
}

checkLinks();
checkMemory();
checkSkillPointer();
checkVersions();
checkManifest();
checkCoverage();

console.log(notes.join('\n'));
if (failures.length) {
  console.error(`\n发现 ${failures.length} 个问题：`);
  for (const f of failures) console.error(`  - ${f}`);
  process.exit(1);
}
console.log('知识收尾机械检查全过。');

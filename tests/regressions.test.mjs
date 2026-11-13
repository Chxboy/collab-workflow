// 0.3.2 回归：账本绑定检查（可升级面）；同时记录 notes 容量截断的现状限制。
// 说明：notes 分类别保护需要改 runtime payload，而当前升级通道只替换 .collab/scripts/* 与 installation.json，
// 载荷字节不随升级替换（见 docs/RELEASE_0.3.2.md「已知限制」）。因此本文件把该行为固定为"现状断言"，
// 待载荷升级通道落地后再改为期望行为。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
const pkg = path.resolve(process.argv[2] || '.');
const cases = [];
const test = async (name, fn) => { try { await fn(); cases.push({name, pass: true}); } catch (e) { cases.push({name, pass: false, error: e.stack || e.message}); } };
const reimport = f => pathToFileURL(f).href + '?v=' + Math.random().toString(36).slice(2);

await test('notes cap today drops by order only (known limitation, fix needs payload upgrade)', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'notes-cap-'));
  process.env.TEAM_COLLAB_DATA_DIR = dir;
  process.env.TEAM_COLLAB_WORKSPACE = 'cap';
  const store = await import(reimport(path.join(pkg, 'resources/runtime/team-cli/src/store.js')));
  for (let i = 1; i <= 300; i++) store.addNote({category: 'decision', text: 'd' + i});
  for (let i = 1; i <= 300; i++) store.addNote({category: 'info', text: 'i' + i});
  const data = store.loadNotes();
  assert.equal(data.notes.length, 500, 'cap stays at 500');
  const decisions = data.notes.filter(n => n.category === 'decision').length;
  assert.ok(decisions < 300, 'known limitation: oldest entries drop regardless of category (100 decisions lost here)');
  assert.equal(store.loadNotes().notes_trimmed_total, undefined, 'no trim accounting exists yet');
});

await test('ledgerBinding rejects conflicting environment and accepts declared paths', async () => {
  const mod = await import(pathToFileURL(path.join(pkg, 'scripts/check-project.mjs')).href);
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'binding-'));
  const project = {ledger: {path: '.collab/ledger', workspace: 'demo'}};
  assert.equal(mod.ledgerBinding(root, project, {}).ok, true, 'unset env is fine');
  const okEnv = {TEAM_COLLAB_DATA_DIR: path.join(root, '.collab/ledger'), TEAM_COLLAB_WORKSPACE: 'demo'};
  assert.equal(mod.ledgerBinding(root, project, okEnv).ok, true, 'declared paths accept');
  assert.deepEqual(mod.ledgerBinding(root, project, {TEAM_COLLAB_DATA_DIR: path.join(root, 'elsewhere')}).conflicts, ['TEAM_COLLAB_DATA_DIR']);
  assert.deepEqual(mod.ledgerBinding(root, project, {TEAM_COLLAB_WORKSPACE: 'other'}).conflicts, ['TEAM_COLLAB_WORKSPACE']);
  fs.mkdirSync(path.join(root, '.collab/ledger/_default'), {recursive: true});
  assert.equal(mod.ledgerBinding(root, project, {}).warnings.length, 1, 'stray default ledger is reported');
});

await test('upgrade scope whitelist: runtime and scripts in, protocol and ledger out', async () => {
  const { upgradeScope } = await import(pathToFileURL(path.join(pkg, 'scripts/upgrade.mjs')).href);
  assert.equal(upgradeScope('.collab/resources/runtime/team-cli/src/store.js'), true);
  assert.equal(upgradeScope('.collab/scripts/check-project.mjs'), true);
  assert.equal(upgradeScope('.collab/installation.json'), true);
  assert.equal(upgradeScope('.collab/payload.lock.json'), true);
  assert.equal(upgradeScope('.collab/resources/framework/protocol/CORE.md'), false);
  assert.equal(upgradeScope('.collab/protocol/releases/0.1.0/CORE.md'), false);
  assert.equal(upgradeScope('.collab/resources/framework/project/CONFIG.md'), false);
  assert.equal(upgradeScope('.collab/ledger/demo/cards.json'), false);
});

const passed = cases.filter(c => c.pass).length;
const result = {status: passed === cases.length ? 'PASS_SCOPED' : 'FAIL', passed, total: cases.length, scope: 'isolated module behaviour; no host plugins, no real project ledger', cases};
console.log(JSON.stringify(result, null, 2));
process.exitCode = passed === cases.length ? 0 : 1;

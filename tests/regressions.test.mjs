// 0.3.2 回归：账本绑定检查（可升级面）；notes 容量截断按类别保护 decision（DISPATCH-EXEC-20261129-02）。
// 期望行为：超 500 时先丢最旧的非 decision，decision 全保留；此处按期望行为固定断言。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
const pkg = path.resolve(process.argv[2] || '.');
const cases = [];
const test = async (name, fn) => { try { await fn(); cases.push({name, pass: true}); } catch (e) { cases.push({name, pass: false, error: e.stack || e.message}); } };
const reimport = f => pathToFileURL(f).href + '?v=' + Math.random().toString(36).slice(2);

await test('notes cap keeps all decisions, dropping oldest non-decisions first', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'notes-cap-'));
  process.env.TEAM_COLLAB_DATA_DIR = dir;
  process.env.TEAM_COLLAB_WORKSPACE = 'cap';
  const store = await import(reimport(path.join(pkg, 'resources/runtime/team-cli/src/store.js')));
  for (let i = 1; i <= 300; i++) store.addNote({category: 'decision', text: 'd' + i});
  for (let i = 1; i <= 300; i++) store.addNote({category: 'info', text: 'i' + i});
  const data = store.loadNotes();
  assert.equal(data.notes.length, 500, 'cap stays at 500');
  const decisions = data.notes.filter(n => n.category === 'decision');
  assert.equal(decisions.length, 300, 'all 300 decisions are kept');
  assert.deepEqual(decisions.map(n => n.text), Array.from({length: 300}, (_, i) => 'd' + (i + 1)), 'decisions keep their seq order');
  const infos = data.notes.filter(n => n.category === 'info');
  assert.equal(infos.length, 200, 'only the oldest 100 infos are dropped');
  assert.deepEqual(infos.map(n => n.text), Array.from({length: 200}, (_, i) => 'i' + (i + 101)), 'latest 200 infos are kept');
  const seqs = data.notes.map(n => n.seq);
  assert.deepEqual(seqs, [...seqs].sort((a, b) => a - b), 'kept notes stay ordered by seq');
  assert.equal(data.notes_trimmed_total, undefined, 'no trim accounting field is added');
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
  const w = mod.ledgerBinding(root, project, {}).warnings;
  assert.equal(w.length, 3, 'unset env produces two warnings plus stray default');
  assert.ok(w.some(x => x.includes('stray default ledger')), 'stray default ledger is reported');
  assert.ok(w.some(x => x.includes('TEAM_COLLAB_WORKSPACE unset')), 'unset workspace warning present');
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

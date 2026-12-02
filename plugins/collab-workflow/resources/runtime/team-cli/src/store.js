import { readFileSync, writeFileSync, mkdirSync, existsSync, renameSync, unlinkSync, openSync, closeSync, writeSync } from 'fs';
import { join, dirname, basename } from 'path';
import { fileURLToPath } from 'url';
import { FILES } from './constants.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

// Data directory resolution:
// 1. TEAM_COLLAB_WORKSPACE env → base/workspace/ (per-project isolation)
// 2. TEAM_COLLAB_DATA_DIR env → direct path (backward compat)
// 3. Default → ../data/_default
let _dataDir = null;

function resolveDataDir() {
  if (_dataDir) return _dataDir;

  const workspace = process.env.TEAM_COLLAB_WORKSPACE;
  const baseDir = process.env.TEAM_COLLAB_DATA_DIR || join(__dirname, '..', 'data');

  if (workspace) {
    // Sanitize workspace name for filesystem
    const safeName = workspace.replace(/[<>:"/\\|?*]/g, '_').trim() || '_default';
    _dataDir = join(baseDir, safeName);
  } else {
    _dataDir = join(baseDir, '_default');
  }

  return _dataDir;
}

// Allow runtime workspace switching (called by team_init)
export function setWorkspace(name) {
  const baseDir = process.env.TEAM_COLLAB_DATA_DIR || join(__dirname, '..', 'data');
  const safeName = (name || '_default').replace(/[<>:"/\\|?*]/g, '_').trim() || '_default';
  _dataDir = join(baseDir, safeName);
  ensureDir();
  return _dataDir;
}

export function getDataDir() {
  return resolveDataDir();
}

function ensureDir() {
  const dir = resolveDataDir();
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
  }
}

function filePath(name) {
  return join(resolveDataDir(), name);
}

// File lock: prevent concurrent writes from corrupting JSON
function acquireLock(fp, timeoutMs = 2000) {
  const lockFp = fp + '.lock';
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      // O_EXCL = create exclusively, fails if exists
      const fd = openSync(lockFp, 'wx');
      writeSync(fd, String(process.pid));
      closeSync(fd);
      return lockFp;
    } catch {
      // Lock exists, wait and retry
      const elapsed = Date.now() - start;
      if (elapsed > timeoutMs - 50) break;
      // Busy wait ~10ms
      const waitUntil = Date.now() + 10;
      while (Date.now() < waitUntil) { /* spin */ }
    }
  }
  // Timeout: steal the lock (stale lock from crashed process)
  try { unlinkSync(lockFp); } catch { /* ignore */ }
  try {
    const fd = openSync(lockFp, 'wx');
    writeSync(fd, String(process.pid));
    closeSync(fd);
    return lockFp;
  } catch {
    return null; // proceed without lock
  }
}

function releaseLock(lockFp) {
  if (lockFp) {
    try { unlinkSync(lockFp); } catch { /* ignore */ }
  }
}

function readJSON(name, fallback) {
  const fp = filePath(name);
  if (!existsSync(fp)) return fallback;
  try {
    const raw = readFileSync(fp, 'utf-8');
    // Handle empty or truncated file (concurrent write race)
    if (!raw.trim()) return fallback;
    return JSON.parse(raw);
  } catch {
    // Corrupted JSON (likely concurrent write) — retry once after brief wait
    try {
      const waitUntil = Date.now() + 50;
      while (Date.now() < waitUntil) { /* spin */ }
      const raw = readFileSync(fp, 'utf-8');
      if (!raw.trim()) return fallback;
      return JSON.parse(raw);
    } catch {
      return fallback;
    }
  }
}

function writeJSON(name, data) {
  ensureDir();
  const fp = filePath(name);
  const lockFp = acquireLock(fp);
  try {
    // Atomic write: write to temp file, then rename
    const tmpFp = fp + '.tmp.' + process.pid;
    writeFileSync(tmpFp, JSON.stringify(data, null, 2), 'utf-8');
    // On Windows, renameSync overwrites existing files
    renameSync(tmpFp, fp);
  } finally {
    releaseLock(lockFp);
  }
}

// ---- Cards ----
export function loadCards() {
  return readJSON(FILES.CARDS, { cards: {} });
}

export function saveCards(data) {
  writeJSON(FILES.CARDS, data);
}

export function getCard(cardId) {
  const { cards } = loadCards();
  return cards[cardId] || null;
}

export function putCard(card) {
  const data = loadCards();
  data.cards[card.card_id] = card;
  saveCards(data);
  return card;
}

export function allCards() {
  const { cards } = loadCards();
  return Object.values(cards);
}

// ---- Receipts ----
export function loadReceipts() {
  return readJSON(FILES.RECEIPTS, { receipts: [], next_seq: 1 });
}

export function saveReceipts(data) {
  writeJSON(FILES.RECEIPTS, data);
}

export function addReceipt(receipt) {
  const data = loadReceipts();
  receipt.seq = data.next_seq++;
  data.receipts.push(receipt);
  saveReceipts(data);
  return receipt;
}

export function allReceipts() {
  return loadReceipts().receipts;
}

export function unreadReceipts() {
  return allReceipts().filter(r => !r.read);
}

export function markReceiptRead(seq) {
  const data = loadReceipts();
  const r = data.receipts.find(r => r.seq === seq);
  if (r) {
    r.read = true;
    saveReceipts(data);
  }
  return r || null;
}

// ---- Members ----
export function loadMembers() {
  return readJSON(FILES.MEMBERS, { members: {} });
}

export function saveMembers(data) {
  writeJSON(FILES.MEMBERS, data);
}

export function putMember(member) {
  const data = loadMembers();
  data.members[member.id] = { ...data.members[member.id], ...member, updated: new Date().toISOString() };
  saveMembers(data);
  return data.members[member.id];
}

export function allMembers() {
  const { members } = loadMembers();
  return Object.values(members);
}

// ---- Notes ----
// Capacity policy (DISPATCH-EXEC-20261129-02): when over the cap, drop the oldest
// non-decision notes first; decision notes are retained preferentially. If decisions
// alone reach the cap, keep only the latest cap decisions (append/seq order).
const NOTES_CAP = 500;

function capNotes(notes) {
  if (notes.length <= NOTES_CAP) return notes;
  const isDecision = n => n && n.category === 'decision';
  const decisionCount = notes.reduce((count, n) => count + (isDecision(n) ? 1 : 0), 0);
  if (decisionCount >= NOTES_CAP) return notes.filter(isDecision).slice(-NOTES_CAP);
  let dropNonDecisions = notes.length - NOTES_CAP;
  return notes.filter(n => {
    if (dropNonDecisions > 0 && !isDecision(n)) {
      dropNonDecisions -= 1;
      return false;
    }
    return true;
  });
}

export function loadNotes() {
  return readJSON(FILES.NOTES, { notes: [] });
}

export function addNote(note) {
  const data = loadNotes();
  note.ts = new Date().toISOString();
  // —— D6 附加式标记写入（卡 DISPATCH-EXEC-20261103-01，契约 TASK_D6.md §二.件②／§四）——
  // 每条新 note 盖稳定序号 seq（计数器 next_note_seq 与 notes 同文件持久化；旧账本无该键时按
  // 既有 note.seq 最大值+1 起算）。只增字段、不改既有读语义（既有读者按 category/text/ref/ts 读取不受影响），
  // 写语义仍走下方同一 writeJSON；五套回归为准（TASK_D6 §四「回归为准」）。
  // 用途：note --supersedes <seq> 以 seq 寻址旧 decision（superseded_by 标记由 tools.js 追加段写入）。
  if (note.seq == null) {
    const base = Number.isInteger(data.next_note_seq)
      ? data.next_note_seq
      : data.notes.reduce((m, n) => Math.max(m, (n && Number.isInteger(n.seq)) ? n.seq : 0), 0);
    note.seq = base + 1;
    data.next_note_seq = note.seq + 1;
  }
  data.notes.push(note);
  // keep at most 500 notes, protecting decision notes (DISPATCH-EXEC-20261129-02)
  if (data.notes.length > NOTES_CAP) data.notes = capNotes(data.notes);
  writeJSON(FILES.NOTES, data);
  return note;
}

export function recentNotes(limit = 20) {
  return loadNotes().notes.slice(-limit);
}

// ---- Proposals ----
export function loadProposals() {
  return readJSON(FILES.PROPOSALS, { proposals: {}, next_seq: 1 });
}

export function saveProposals(data) {
  writeJSON(FILES.PROPOSALS, data);
}

export function addProposal(proposal) {
  const data = loadProposals();
  proposal.proposal_id = `PROP-${String(data.next_seq++).padStart(4, '0')}`;
  proposal.created = new Date().toISOString();
  data.proposals[proposal.proposal_id] = proposal;
  saveProposals(data);
  return proposal;
}

export function getProposal(id) {
  const { proposals } = loadProposals();
  return proposals[id] || null;
}

export function updateProposal(id, updates) {
  const data = loadProposals();
  if (!data.proposals[id]) return null;
  Object.assign(data.proposals[id], updates, { updated: new Date().toISOString() });
  saveProposals(data);
  return data.proposals[id];
}

export function allProposals() {
  const { proposals } = loadProposals();
  return Object.values(proposals);
}

// ---- Workers ----
export function loadWorkers() {
  return readJSON(FILES.WORKERS, { workers: {} });
}

export function saveWorkers(data) {
  writeJSON(FILES.WORKERS, data);
}

export function addWorker(worker) {
  const data = loadWorkers();
  worker.created = new Date().toISOString();
  data.workers[worker.id] = worker;
  saveWorkers(data);
  return worker;
}

export function getWorker(id) {
  const { workers } = loadWorkers();
  return workers[id] || null;
}

export function updateWorker(id, updates) {
  const data = loadWorkers();
  if (!data.workers[id]) return null;
  Object.assign(data.workers[id], updates, { updated: new Date().toISOString() });
  saveWorkers(data);
  return data.workers[id];
}

export function allWorkers() {
  const { workers } = loadWorkers();
  return Object.values(workers);
}

// ---- Notes: D6 追加（supersede 标记写入；附加式，不改既有读写语义） ----
// 按 seq 定位一条 note（只读）；找不到（含旧账本无 seq 的历史条目）返回 null。
export function getNoteBySeq(seq) {
  return loadNotes().notes.find(n => n && n.seq === seq) || null;
}

// 按 seq 合并更新一条 note（superseded_by 标记写入用）；读取仍走 loadNotes、写入仍走 writeJSON
// （同一把文件锁＋原子 rename），既有 notes 读写路径零改动。找不到返回 null。
export function updateNoteBySeq(seq, updates) {
  const data = loadNotes();
  const n = data.notes.find(n => n && n.seq === seq);
  if (!n) return null;
  Object.assign(n, updates);
  writeJSON(FILES.NOTES, data);
  return n;
}

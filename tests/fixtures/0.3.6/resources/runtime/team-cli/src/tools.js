import {
  STATUS, VERDICT, LAYER, GATE_EFFECT,
  PROPOSAL_STATUS, WORKER_STATUS, PERSISTENT_ROLES,
} from './constants.js';
import {
  getCard, putCard, allCards, addReceipt, allReceipts,
  unreadReceipts, markReceiptRead, putMember, allMembers,
  addNote, recentNotes,
  addProposal, getProposal, updateProposal, allProposals,
  addWorker, getWorker, updateWorker, allWorkers,
  setWorkspace, getDataDir,
} from './store.js';
import {
  canTransition, checkDeps, validateReceipt, findDependents,
} from './state.js';

// ---- helpers ----
let dispatchCounter = 0;

function nextDispatchId(layer) {
  const d = new Date();
  const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  const existing = allCards().filter(c => c.card_id.includes(ymd) && c.card_id.includes(layer));
  const n = existing.length + 1;
  return `DISPATCH-${layer}-${ymd}-${String(n).padStart(2, '0')}`;
}

function now() {
  return new Date().toISOString();
}

function ok(data) {
  return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] };
}

function fail(message) {
  return { content: [{ type: 'text', text: JSON.stringify({ error: message }, null, 2) }], isError: true };
}

// ---- tool schemas ----

export const toolDefinitions = [
  {
    name: 'team_init',
    description: 'Initialize arbitrator session: set workspace for panel data isolation, returns current panel summary. Call this first during arbitrator initialization.',
    inputSchema: {
      type: 'object',
      properties: {
        workspace: { type: 'string', description: 'Project/workspace name for data isolation (e.g. "星星工厂", "mimo测试")' },
      },
      required: ['workspace'],
    },
  },
  {
    name: 'team_dispatch',
    description: 'Create a dispatch card (task). Enforces dependency gating: if deps are not all PASS, card is created as blocked. Auto-generates DISPATCH-ID.',
    inputSchema: {
      type: 'object',
      properties: {
        layer: { type: 'string', enum: ['DESIGN', 'EXEC', 'USER'], description: 'Target layer' },
        title: { type: 'string', description: 'Task title / description' },
        content: { type: 'string', description: 'Full card body (task details, steps, constraints). Long text goes here, not in changes.' },
        scope: { type: 'array', items: { type: 'string' }, description: 'Authorized file paths (hard boundary)' },
        deps: { type: 'array', items: { type: 'string' }, description: 'Card IDs this card depends on' },
        changes: { type: 'string', description: 'Changes since last dispatch (git / design / process)' },
      },
      required: ['layer', 'title'],
    },
  },
  {
    name: 'team_receipt',
    description: 'Register a receipt for a dispatched card. Validates format: anchors required (except REPORT), threeState all-true required for PASS. Rejects receipts for superseded or non-dispatched cards. Re-submitting a receipt for a card that already has non-REPORT receipts is allowed (HOLD-rework flow) but triggers a duplicate_receipt_warning: expected anchor/acceptance sets are UNION-only and cannot be shrunk.',
    inputSchema: {
      type: 'object',
      properties: {
        card_id: { type: 'string', description: 'The dispatch card ID' },
        from: { type: 'string', enum: ['DESIGN', 'EXEC'], description: 'Which layer is submitting' },
        by: { type: 'string', description: '实际回单方（缺省＝from 本人交单；主会话代填时必填，如 ARBITRATOR）' },
        verdict: { type: 'string', enum: ['PASS', 'HOLD', 'REDESIGN', 'SKIP', 'REPORT'] },
        conclusion: { type: 'string', description: 'One-line conclusion' },
        anchors: { type: 'array', items: { type: 'string' }, description: 'File:line / path / hash / counter references' },
        acceptance: { type: 'array', items: { type: 'string' }, description: '验收项文本（可重复）。按提交顺序自动编号 A1、A2… 存入回单记录；verify 时须按编号逐项提交结果' },
        threeState: {
          type: 'object',
          properties: {
            code: { type: 'boolean' },
            verification: { type: 'boolean' },
            decision: { type: 'boolean' },
          },
          description: 'Required for PASS: all three must be true',
        },
        pending: { type: 'array', items: { type: 'string' }, description: 'Questions needing user decision' },
      },
      required: ['card_id', 'from', 'verdict', 'conclusion'],
    },
  },
  {
    name: 'team_gate',
    description: 'ARBITRATOR ONLY. Apply a gate verdict after verifying artifacts. Layer sessions must NOT call this — submit team_receipt and wait. PASS requires team_verify complete. Unlocks/blocks dependents.',
    inputSchema: {
      type: 'object',
      properties: {
        card_id: { type: 'string' },
        verdict: { type: 'string', enum: ['PASS', 'HOLD', 'REDESIGN', 'SKIP'] },
        reason: { type: 'string', description: 'Gate reasoning (for audit)' },
      },
      required: ['card_id', 'verdict'],
    },
  },
  {
    name: 'team_supersede',
    description: 'Mark a card as SUPERSEDED (replaced by a newer card). Superseded cards reject all future receipts and cannot be dispatched. Immutable terminal state.',
    inputSchema: {
      type: 'object',
      properties: {
        card_id: { type: 'string' },
        superseded_by: { type: 'string', description: 'The new card ID that replaces this one' },
        reason: { type: 'string', description: 'Why this card is obsolete' },
      },
      required: ['card_id', 'reason'],
    },
  },
  {
    name: 'team_state',
    description: 'Query the current panel state. Returns all cards (optionally filtered), recent receipts, members, and notes.',
    inputSchema: {
      type: 'object',
      properties: {
        filter_status: { type: 'string', enum: ['ready', 'blocked', 'dispatched', 'done', 'superseded', 'skipped'], description: 'Filter cards by status' },
        card_id: { type: 'string', description: 'Get a specific card' },
      },
    },
  },
  {
    name: 'team_member',
    description: 'Register or update a team member status.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Member ID (e.g. design-1, executor-1)' },
        role: { type: 'string', description: 'Role (design, executor, coder, tester, worker)' },
        status: { type: 'string', enum: ['idle', 'working', 'blocked', 'done'], description: 'Current status' },
        session_id: { type: 'string', description: 'Associated session ID if applicable' },
      },
      required: ['id', 'role', 'status'],
    },
  },
  {
    name: 'team_note',
    description: 'Add a flow note (audit trail entry).',
    inputSchema: {
      type: 'object',
      properties: {
        category: { type: 'string', enum: ['info', 'warning', 'error', 'decision'], description: 'Note category' },
        text: { type: 'string', description: 'Note content' },
        ref: { type: 'string', description: 'Related card_id or receipt seq (optional)' },
      },
      required: ['category', 'text'],
    },
  },
  {
    name: 'team_check_messages',
    description: 'Pull unread receipts. Call this at idle points to check for new work. Returns unread receipts with full details.',
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'team_mark_read',
    description: 'Mark a receipt as read after processing.',
    inputSchema: {
      type: 'object',
      properties: {
        seq: { type: 'integer', description: 'Receipt sequence number' },
      },
      required: ['seq'],
    },
  },
  {
    name: 'team_next',
    description: 'Get the next actionable card for a layer (FIFO queue). Returns the oldest dispatched card, or null if queue is empty. Flags cards older than stale_hours as potentially stale. Call this before starting work.',
    inputSchema: {
      type: 'object',
      properties: {
        layer: { type: 'string', enum: ['DESIGN', 'EXEC', 'USER'], description: 'Your layer' },
        stale_hours: { type: 'number', description: 'Hours after which a card is flagged stale (default 24)' },
      },
      required: ['layer'],
    },
  },
  {
    name: 'team_verify',
    description: 'Register verification results per anchor on a dispatched card. Fail-closed: requires at least one non-REPORT receipt (receipt-less or REPORT-only cards are rejected). Expected anchor set = UNION of anchors across ALL non-REPORT receipts (only grows, never shrinks); complete requires every expected anchor submitted with pass=true (missing_anchors) plus every registered acceptance item (A1, A2... — union across receipts) submitted with pass=true (missing_acceptance, always emitted). Anchors/acceptance ids outside the expected sets are recorded as extra_*/extra_acceptance and do not block completion. Old-format receipts without an acceptance field are flagged legacy_mode=true. Gate PASS additionally rejects cards whose expected set grew after the last verify.',
    inputSchema: {
      type: 'object',
      properties: {
        card_id: { type: 'string' },
        anchors: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              anchor: { type: 'string' },
              pass: { type: 'boolean' },
              evidence: { type: 'string' },
            },
            required: ['anchor', 'pass'],
          },
          description: 'Per-anchor verification results',
        },
        acceptance_results: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string', description: '验收项编号，须与回单登记的 acceptance ID 一致（如 A1）' },
              pass: { type: 'boolean' },
              evidence: { type: 'string' },
            },
            required: ['id', 'pass'],
          },
          description: 'Per-acceptance-item results; only participates in completion when the receipt registered acceptance items',
        },
      },
      required: ['card_id', 'anchors'],
    },
  },
  {
    name: 'team_proposal',
    description: 'Submit a design proposal from the design layer. Creates a pending proposal for arbitrator review.',
    inputSchema: {
      type: 'object',
      properties: {
        topic: { type: 'string', description: 'Proposal topic' },
        content: { type: 'string', description: 'Proposal content / spec' },
        recommend: { type: 'string', description: 'Recommendation (optional)' },
        impact: { type: 'string', description: 'Impact scope (optional)' },
      },
      required: ['topic', 'content'],
    },
  },
  {
    name: 'team_proposal_review',
    description: 'Review a design proposal. approved: proceeds to normal dispatch. rejected: auto-notifies design layer via panel note.',
    inputSchema: {
      type: 'object',
      properties: {
        proposal_id: { type: 'string' },
        verdict: { type: 'string', enum: ['approved', 'rejected'] },
        reason: { type: 'string', description: 'Required for rejected' },
      },
      required: ['proposal_id', 'verdict'],
    },
  },
  {
    name: 'team_spawn',
    description: 'Register a one-time worker. Worker is bound to a card. Persistent roles (design/executor) cannot be spawned.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Worker unique ID' },
        role: { type: 'string', description: 'Worker role (coder, tester, reader, etc.)' },
        card_id: { type: 'string', description: 'Associated dispatch card' },
      },
      required: ['id', 'role', 'card_id'],
    },
  },
  {
    name: 'team_dispose',
    description: 'Dispose a one-time worker. Marks as done. Persistent roles (design/executor) cannot be disposed.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Worker ID to dispose' },
      },
      required: ['id'],
    },
  },
];

// ---- handlers ----

const handlers = {

  team_init(args) {
    const { workspace } = args;
    const dir = setWorkspace(workspace);

    // Return current panel summary for the new workspace
    const cards = allCards();
    const statusCounts = {};
    for (const c of cards) {
      statusCounts[c.status] = (statusCounts[c.status] || 0) + 1;
    }
    const members = allMembers();
    const unread = unreadReceipts();

    return ok({
      workspace,
      data_dir: dir,
      summary: {
        total_cards: cards.length,
        by_status: statusCounts,
        unread_receipts: unread.length,
      },
      members: members.map(m => ({ id: m.id, role: m.role, status: m.status, session_id: m.session_id })),
    });
  },

  team_dispatch(args) {
    const { layer, title, content, scope, deps, changes } = args;
    const cardId = nextDispatchId(layer);

    const depCheck = checkDeps(deps);
    // If deps are met, card goes straight to dispatched (ready for worker)
    // If deps are not met, card is blocked
    const status = depCheck.ok ? STATUS.DISPATCHED : STATUS.BLOCKED;

    const card = {
      card_id: cardId,
      layer,
      title,
      content: content || null,
      scope: scope || [],
      deps: deps || [],
      deps_status: {},
      status,
      superseded_by: null,
      supersede_reason: null,
      changes: changes || null,
      created: now(),
      history: [
        { event: 'created', at: now(), status },
        ...(depCheck.ok
          ? [{ event: 'dispatched', at: now(), note: 'deps met, auto-dispatched' }]
          : [{ event: 'blocked', at: now(), reason: `deps not ready: ${depCheck.unmet.join(', ')}` }]),
      ],
    };

    // Record dep statuses
    for (const depId of card.deps) {
      const dep = getCard(depId);
      card.deps_status[depId] = dep ? dep.status : 'not_found';
    }

    putCard(card);
    addNote({ category: 'info', text: `Dispatched ${cardId} (${status}): ${title}`, ref: cardId });

    return ok({
      card_id: cardId,
      status,
      deps_met: depCheck.ok,
      ...(depCheck.ok ? {} : { unmet_deps: depCheck.unmet }),
      scope: card.scope,
    });
  },

  team_receipt(args) {
    const { card_id, from, verdict, conclusion, anchors, threeState, pending, by, acceptance } = args;

    // Validate card_id format: DISPATCH-<LAYER>-<YYYYMMDD>-<NN..>
    // 裁决追加修复 2026-11-01（D3 卡 DISPATCH-EXEC-20261101-01 复验授权）：序号 \d{2} → \d{2,}，
    // 同日派卡过百即产生三位序号（nextDispatchId padStart(2) 天然输出 121 等），原恰两位校验致 receipt 全链被拒。
    // receipt 是唯一格式校验点（verify/gate/supersede 走 getCard 查找），此处放宽即全链一致；向后兼容两位序号。
    const cardIdPattern = /^DISPATCH-(DESIGN|EXEC|USER)-\d{8}-\d{2,}$/;
    if (!cardIdPattern.test(card_id)) {
      return fail(`Invalid card_id format: "${card_id}". Expected: DISPATCH-<DESIGN|EXEC|USER>-<YYYYMMDD>-<serial 2+ digits>`);
    }

    // 审计缺口修复（卡 DISPATCH-EXEC-20261129-01）：裁决口进程（TEAM_ROLE=ARBITRATOR）代填回单时
    // 必须显式声明 by；缺失即拒绝且不落账——禁止静默把 by 默认成 from 而丢失代填痕迹。
    // 执行位自交（无 TEAM_ROLE）缺省 by=from 行为不变；守卫只认 ARBITRATOR，其他 TEAM_ROLE 值不受影响。
    const hasExplicitBy = by !== undefined && by !== null && String(by).trim() !== '';
    if (process.env.TEAM_ROLE === 'ARBITRATOR' && !hasExplicitBy) {
      return fail('Receipt rejected (TEAM_ROLE=ARBITRATOR): 裁决口代填回单必须显式提供 --by <实际回单方>（如 --by ARBITRATOR），禁止静默默认 by=from。本条未落账（receipt 未登记）。');
    }

    const receipt = {
      card_id, from, verdict, conclusion,
      anchors: anchors || [],
      // 验收项：按提交顺序自动编号 A1、A2…（字符串自动编号，带 id 的对象原样保留）
      acceptance: (acceptance || []).map((t, i) => (typeof t === 'string' ? { id: `A${i + 1}`, text: t } : t)),
      threeState: threeState || null,
      pending: pending || [],
      // 实际回单方：缺省即 from 本人；主会话代填时必须显式给出（AGENTS §三点六「by 字段如实记录实际回单方」）
      by: hasExplicitBy ? String(by).trim() : from,
      read: false,
      ts: now(),
    };

    const validation = validateReceipt(receipt);
    if (!validation.ok) {
      addNote({ category: 'error', text: `Receipt rejected for ${card_id}: ${validation.errors.join('; ')}`, ref: card_id });
      return fail(`Receipt rejected:\n${validation.errors.map(e => `  - ${e}`).join('\n')}`);
    }

    const saved = addReceipt(receipt);

    // If REPORT, don't change card status
    if (verdict === 'REPORT') {
      return ok({
        receipt_seq: saved.seq, card_id, verdict,
        card_status: 'unchanged',
        note: 'REPORT logged. Card status unchanged. REPORT does not participate in acceptance criteria.',
      });
    }

    // R2 配套告警（D1b）：对已有非 REPORT 回单的卡重提回单，提示期望集为并集语义（只增不减）。
    const priorNonReport = allReceipts().filter(r => r.card_id === card_id && r.verdict !== 'REPORT' && r.seq !== saved.seq);
    return ok({
      receipt_seq: saved.seq,
      card_id,
      verdict,
      card_status: getCard(card_id)?.status || 'unknown',
      next_step: 'WAIT_FOR_GATE',
      ...(priorNonReport.length > 0 ? {
        duplicate_receipt_warning: `Card already has ${priorNonReport.length} non-REPORT receipt(s). Expected anchor/acceptance sets are UNION-only (只增不减): this receipt cannot shrink them; anchors/acceptance registered earlier stay registered.`,
      } : {}),
      note: `Receipt registered. Card status is still "${getCard(card_id)?.status}". ONLY the arbitrator should call team_gate — do NOT self-gate.`,
    });
  },

  team_gate(args) {
    const { card_id, verdict, reason } = args;

    // D4 件②（卡 DISPATCH-EXEC-20261101-01，契约 TASK_D4.md §二.2）输出组装追加：
    // gate 输出（PASS 与拒绝两路径都）附 checklist 对象。数据源＝卡面现状（非 REPORT 回单登记的锚/验收并集
    // ＋卡上 verification 结果），纯组装；以下所有 gate 判定条件、拒绝语义与共享 fail() 零改动。
    const buildChecklist = () => {
      const receipts = allReceipts().filter(r => r.card_id === card_id && r.verdict !== 'REPORT');
      const expected = [];
      for (const r of receipts) {
        for (const a of (r.anchors || [])) {
          if (!expected.includes(a)) expected.push(a);
        }
      }
      const registered = [];
      const regIds = new Set();
      for (const r of receipts) {
        for (const item of (r.acceptance || [])) {
          if (item && item.id && !regIds.has(item.id)) {
            regIds.add(item.id);
            registered.push(item);
          }
        }
      }
      const ver = (card && card.verification) || null;
      const results = (ver && Array.isArray(ver.results)) ? ver.results : [];
      const accRes = (ver && Array.isArray(ver.acceptance_results)) ? ver.acceptance_results : [];
      const anchors = expected.map(a => ({ anchor: a, pass: results.some(m => m.anchor === a && m.pass === true) }));
      const acceptance = registered.map(it => ({ id: it.id, pass: accRes.some(m => m.id === it.id && m.pass === true) }));
      return {
        anchors,
        acceptance,
        missing_anchors: anchors.filter(x => !x.pass).map(x => x.anchor),
        missing_acceptance: acceptance.filter(x => !x.pass).map(x => x.id),
      };
    };
    // gate 专用拒绝输出：在既有 fail 语义（isError＋error 文本，exit 1）上附 checklist；不改共享 fail()。
    const gateFail = (msg) => ({
      content: [{ type: 'text', text: JSON.stringify({ error: msg, checklist: buildChecklist() }, null, 2) }],
      isError: true,
    });

    const card = getCard(card_id);
    if (!card) return gateFail(`Card ${card_id} not found`);
    if (card.status !== STATUS.DISPATCHED) {
      return gateFail(`Card ${card_id} is ${card.status}, must be dispatched to gate`);
    }

    // PASS requires verification complete
    if (verdict === 'PASS') {
      // R3/R4 fail-closed（D1b）：无非 REPORT 回单（无回单或仅 REPORT）⇒ 不得 PASS。
      // REPORT 只入账不参与验收判据；此类卡只允许 HOLD/REDESIGN/SKIP 收场。
      const nonReportReceipts = allReceipts().filter(r => r.card_id === card_id && r.verdict !== 'REPORT');
      if (nonReportReceipts.length === 0) {
        return gateFail(`Gate PASS rejected: card ${card_id} has no non-REPORT receipt (fail-closed). Receipt-less or REPORT-only cards may only be closed via HOLD/REDESIGN/SKIP.`);
      }
      const ver = card.verification;
      if (!ver || ver.status !== 'complete') {
        return gateFail(`Gate PASS rejected: verification not complete for ${card_id}. Current status: ${ver ? ver.status : 'none'}. Use team_verify first.`);
      }
      // R2 配套守卫（D1b）：verify 之后又有新回单使期望集增长 ⇒ 旧 complete 已过期，
      // 须重新 verify。防止「先 verify complete、再加回单、跳过 verify 直接 gate」绕过只增不减。
      const currentExpected = [];
      for (const r of nonReportReceipts) {
        for (const a of (r.anchors || [])) {
          if (!currentExpected.includes(a)) currentExpected.push(a);
        }
      }
      const verifiedExpected = Array.isArray(ver.expected_anchors) ? ver.expected_anchors : null;
      const sameSet = verifiedExpected
        && verifiedExpected.length === currentExpected.length
        && currentExpected.every(a => verifiedExpected.includes(a));
      if (!sameSet) {
        return gateFail(`Gate PASS rejected: expected anchor set changed since last verify (${verifiedExpected ? verifiedExpected.length : 'none'} → ${currentExpected.length}) for ${card_id}. Re-run team_verify.`);
      }
    }

    const newStatus = GATE_EFFECT[verdict];
    if (!newStatus) return gateFail(`Unknown verdict: ${verdict}`);

    // Apply gate
    card.status = newStatus;
    card.history.push({ event: 'gate', at: now(), verdict, new_status: newStatus, reason: reason || null });
    putCard(card);

    // Handle dependents
    const dependents = findDependents(card_id);
    const dependentUpdates = [];

    if (verdict === 'PASS') {
      // Unlock dependents: blocked -> dispatched if all their deps are now met
      for (const dep of dependents) {
        if (dep.status === STATUS.BLOCKED) {
          const dc = checkDeps(dep.deps);
          if (dc.ok) {
            dep.status = STATUS.DISPATCHED;
            dep.history.push({ event: 'unblocked', at: now(), trigger: `${card_id} PASS`, new_status: STATUS.DISPATCHED });
            putCard(dep);
            dependentUpdates.push({ card_id: dep.card_id, new_status: STATUS.DISPATCHED });
          }
        }
      }
    } else if (verdict === 'HOLD' || verdict === 'REDESIGN') {
      // Block dependents
      for (const dep of dependents) {
        if (dep.status === STATUS.READY || dep.status === STATUS.DISPATCHED) {
          dep.status = STATUS.BLOCKED;
          dep.history.push({ event: 'blocked', at: now(), reason: `${card_id} ${verdict}` });
          putCard(dep);
          dependentUpdates.push({ card_id: dep.card_id, new_status: STATUS.BLOCKED });
        }
      }
    }

    addNote({ category: 'decision', text: `Gate ${card_id}: ${verdict} → ${newStatus}`, ref: card_id });

    return ok({
      card_id,
      verdict,
      new_status: newStatus,
      dependents_updated: dependentUpdates,
      // D4 件②：PASS 路径同样输出 checklist（纯组装，判定与原字段零改动）
      checklist: buildChecklist(),
    });
  },

  team_supersede(args) {
    const { card_id, superseded_by, reason } = args;

    const card = getCard(card_id);
    if (!card) return fail(`Card ${card_id} not found`);
    if (card.status === STATUS.DONE || card.status === STATUS.SUPERSEDED) {
      return fail(`Card ${card_id} is ${card.status}, cannot supersede`);
    }

    card.status = STATUS.SUPERSEDED;
    card.superseded_by = superseded_by || null;
    card.supersede_reason = reason;
    card.history.push({ event: 'superseded', at: now(), superseded_by, reason });
    putCard(card);

    // Block dependents
    const dependents = findDependents(card_id);
    for (const dep of dependents) {
      if (dep.status !== STATUS.DONE && dep.status !== STATUS.SUPERSEDED) {
        dep.status = STATUS.BLOCKED;
        dep.history.push({ event: 'blocked', at: now(), reason: `dependency ${card_id} superseded` });
        putCard(dep);
      }
    }

    addNote({ category: 'warning', text: `Superseded ${card_id}: ${reason}`, ref: card_id });

    return ok({ card_id, status: STATUS.SUPERSEDED, superseded_by, dependents_blocked: dependents.length });
  },

  team_state(args) {
    const { filter_status, card_id } = args || {};

    if (card_id) {
      const card = getCard(card_id);
      if (!card) return fail(`Card ${card_id} not found`);
      // D4 件①（卡 DISPATCH-EXEC-20261101-01，契约 TASK_D4.md §二.1）输出组装追加：
      // 卡的非 REPORT 回单中 verdict=HOLD 计数 ≥2 ⇒ escalation_hint 升级提示（文案含「建议升级用户/转设计」）。
      // 只读增强：不写卡面、不改状态机判定；未达阈值时无此键（防误报，契约 F2）。
      const holdCount = allReceipts().filter(r => r.card_id === card_id && r.verdict === 'HOLD').length;
      if (holdCount >= 2) {
        return ok({ ...card, escalation_hint: `该卡已累计 ${holdCount} 次 HOLD 回单，建议升级用户/转设计（Watchdog 提示：连续返工不应继续同层重派）。` });
      }
      return ok(card);
    }

    let cards = allCards();
    if (filter_status) {
      cards = cards.filter(c => c.status === filter_status);
    }

    const receipts = allReceipts();
    const members = allMembers();
    const notes = recentNotes(10);

    // Summary counts
    const statusCounts = {};
    for (const c of allCards()) {
      statusCounts[c.status] = (statusCounts[c.status] || 0) + 1;
    }

    return ok({
      summary: { total_cards: allCards().length, by_status: statusCounts, unread_receipts: unreadReceipts().length },
      cards,
      recent_receipts: receipts.slice(-5),
      members,
      recent_notes: notes,
    });
  },

  team_member(args) {
    const { id, role, status, session_id } = args;
    const member = putMember({ id, role, status, session_id });
    return ok(member);
  },

  team_note(args) {
    const { category, text, ref } = args;
    const note = addNote({ category, text, ref });
    return ok(note);
  },

  team_check_messages() {
    const unread = unreadReceipts();
    return ok({ unread_count: unread.length, receipts: unread });
  },

  team_mark_read(args) {
    const { seq } = args;
    const r = markReceiptRead(seq);
    if (!r) return fail(`Receipt seq ${seq} not found`);
    return ok({ seq, marked_read: true, card_id: r.card_id, verdict: r.verdict });
  },

  team_next(args) {
    const { layer, stale_hours } = args;
    const maxAgeMs = (stale_hours || 24) * 60 * 60 * 1000;
    const nowMs = Date.now();

    // Get all dispatched cards for this layer, sorted by creation time (FIFO)
    const dispatched = allCards()
      .filter(c => c.layer === layer && c.status === STATUS.DISPATCHED)
      .sort((a, b) => new Date(a.created) - new Date(b.created));

    if (dispatched.length === 0) {
      // Also show what's blocked for visibility
      const blocked = allCards()
        .filter(c => c.layer === layer && c.status === STATUS.BLOCKED);
      return ok({
        next: null,
        queue_length: 0,
        blocked_count: blocked.length,
        blocked_cards: blocked.map(c => ({ card_id: c.card_id, title: c.title, deps: c.deps })),
      });
    }

    const next = dispatched[0];
    const ageMs = nowMs - new Date(next.created).getTime();
    const ageHours = Math.round(ageMs / 3600000 * 10) / 10;
    const isStale = ageMs > maxAgeMs;

    // Build queue overview
    const queue = dispatched.map((c, i) => ({
      position: i + 1,
      card_id: c.card_id,
      title: c.title,
      age_hours: Math.round((nowMs - new Date(c.created).getTime()) / 3600000 * 10) / 10,
    }));

    return ok({
      next: {
        card_id: next.card_id,
        title: next.title,
        scope: next.scope,
        deps: next.deps,
        changes: next.changes,
        created: next.created,
        age_hours: ageHours,
        is_stale: isStale,
        ...(isStale ? { stale_warning: `STALE: card is ${ageHours}h old (threshold ${stale_hours || 24}h). Verify design hasn't changed before starting work.` } : {}),
      },
      queue_length: dispatched.length,
      queue,
    });
  },

  team_verify(args) {
    const { card_id, anchors, acceptance_results } = args;

    const card = getCard(card_id);
    if (!card) return fail(`Card ${card_id} not found`);
    if (card.status !== STATUS.DISPATCHED) {
      return fail(`Card ${card_id} is ${card.status}, verification only allowed on dispatched cards`);
    }

    // R3 fail-closed（D1b）：无任何非 REPORT 回单 ⇒ 直接拒绝。期望集合只能来自回单登记，
    // 不再回退到本次提交集合——空期望集合会 vacuous pass（合议已实证），故必须显式拒绝。
    const receipts = allReceipts().filter(r => r.card_id === card_id && r.verdict !== 'REPORT');
    if (receipts.length === 0) {
      return fail(`Verify rejected (fail-closed): card ${card_id} has no non-REPORT receipt — expected anchor set would be empty (vacuous pass). EXEC must submit team_receipt first.`);
    }

    // R2 只增不减（D1b）：期望锚集合＝该卡所有非 REPORT 回单 anchors 的并集（去重、保序）。
    // 重复/缩水回单不得缩小判据面；HOLD 返工重提是合法流，故取并集而非拒绝重复回单。
    const expectedUnique = [];
    for (const r of receipts) {
      for (const a of (r.anchors || [])) {
        if (!expectedUnique.includes(a)) expectedUnique.push(a);
      }
    }
    const expectedAnchorCount = expectedUnique.length;
    const expectedSet = new Set(expectedUnique);

    // R5 显式标记（D1b）：所有非 REPORT 回单都没有 acceptance 字段（D1 之前旧账本回单）
    // ⇒ 计数式（仅锚）路径，落 legacy_mode:true，不得静默。新回单一律携带 acceptance 键
    // （可为空数组），因此「旧卡没验收项」与「新卡登记过但为零项」数据可区分。
    const legacyMode = receipts.every(r => r == null || !('acceptance' in r));

    // R1 判据方向（D1b）：验收项登记面＝所有非 REPORT 回单 acceptance 的并集（按 id 只增不减），
    // 重提回单（acceptance 为空）不得清空先前登记的 A1/A2。
    const registeredAcceptance = [];
    const registeredIds = new Set();
    for (const r of receipts) {
      for (const item of (r.acceptance || [])) {
        if (item && item.id && !registeredIds.has(item.id)) {
          registeredIds.add(item.id);
          registeredAcceptance.push(item);
        }
      }
    }

    // Merge verification results
    const existing = card.verification?.results || [];
    const merged = [...existing];
    for (const a of anchors) {
      const idx = merged.findIndex(m => m.anchor === a.anchor);
      if (idx >= 0) {
        merged[idx] = a;
      } else {
        merged.push(a);
      }
    }

    // 集合一致性：期望集合中未提交或未 pass 的锚 → missing_anchors；
    // 提交了期望集合之外的锚照常记入 results，汇总为 extra_anchors（不参与判定）。
    const missingAnchors = expectedUnique.filter(name => {
      const m = merged.find(r => r.anchor === name);
      return !m || m.pass !== true;
    });
    const extraAnchors = merged.filter(r => !expectedSet.has(r.anchor)).map(r => r.anchor);

    // 验收项核对：登记并集中每个 id 都必须有 pass=true 结果；不传 acceptance_results ＝ 全缺，
    // 不存在「不传即跳过」的旁路。提交了未登记的编号记入 extra_acceptance（不参与判定）。
    const accExisting = card.verification?.acceptance_results || [];
    const acceptanceMerged = [...accExisting];
    for (const item of acceptance_results || []) {
      const idx = acceptanceMerged.findIndex(m => m.id === item.id);
      if (idx >= 0) {
        acceptanceMerged[idx] = item;
      } else {
        acceptanceMerged.push(item);
      }
    }
    const missingAcceptance = registeredAcceptance
      .filter(reg => {
        const m = acceptanceMerged.find(r => r.id === reg.id);
        return !m || m.pass !== true;
      })
      .map(reg => reg.id);
    const extraAcceptance = acceptanceMerged.filter(r => !registeredIds.has(r.id)).map(r => r.id);

    const passCount = merged.filter(a => a.pass).length;
    const status = (missingAnchors.length === 0 && missingAcceptance.length === 0) ? 'complete' : 'incomplete';

    card.verification = {
      status,
      legacy_mode: legacyMode,
      results: merged,
      pass_count: passCount,
      expected_count: expectedAnchorCount,
      // 快照：verify 时刻的期望集与依据回单，供 gate 判「验证是否过期」（见 team_gate）
      expected_anchors: expectedUnique,
      receipt_seqs: receipts.map(r => r.seq),
      acceptance_registered: registeredAcceptance.map(a => a.id),
      acceptance_results: acceptanceMerged,
      missing_anchors: missingAnchors,
      extra_anchors: extraAnchors,
      missing_acceptance: missingAcceptance,
      extra_acceptance: extraAcceptance,
      verified_at: now(),
    };
    putCard(card);

    addNote({
      category: 'info',
      text: `Verify ${card_id}: ${expectedUnique.length - missingAnchors.length}/${expectedUnique.length} expected anchors passed, missing=[${missingAnchors.join(', ')}], extra=[${extraAnchors.join(', ')}], missing_acceptance=[${missingAcceptance.join(', ')}], legacy_mode=${legacyMode}, status=${status}`,
      ref: card_id,
    });

    return ok({
      card_id,
      verification_status: status,
      pass_count: passCount,
      expected_count: expectedAnchorCount,
      expected_anchors: expectedUnique,
      missing_anchors: missingAnchors,
      extra_anchors: extraAnchors,
      acceptance_registered: registeredAcceptance.map(a => a.id),
      acceptance_results: acceptanceMerged,
      missing_acceptance: missingAcceptance,
      extra_acceptance: extraAcceptance,
      legacy_mode: legacyMode,
      receipt_seqs: receipts.map(r => r.seq),
      results: merged,
    });
  },

  team_proposal(args) {
    const { topic, content, recommend, impact } = args;

    const proposal = addProposal({
      topic,
      content,
      recommend: recommend || null,
      impact: impact || null,
      status: PROPOSAL_STATUS.PENDING,
      review_reason: null,
      reviewed_at: null,
    });

    addNote({ category: 'info', text: `Proposal submitted: ${proposal.proposal_id} — ${topic}`, ref: proposal.proposal_id });

    return ok({
      proposal_id: proposal.proposal_id,
      status: proposal.status,
      topic,
    });
  },

  team_proposal_review(args) {
    const { proposal_id, verdict, reason } = args;

    const proposal = getProposal(proposal_id);
    if (!proposal) return fail(`Proposal ${proposal_id} not found`);

    if (proposal.status !== PROPOSAL_STATUS.PENDING) {
      return fail(`Proposal ${proposal_id} is ${proposal.status}, can only review pending proposals`);
    }

    if (verdict === 'rejected' && !reason) {
      return fail(`Rejected proposals must include a reason`);
    }

    const updated = updateProposal(proposal_id, {
      status: verdict,
      review_reason: reason || null,
      reviewed_at: now(),
    });

    if (verdict === 'rejected') {
      addNote({
        category: 'warning',
        text: `Proposal ${proposal_id} REJECTED: ${reason}. Design layer should revise and resubmit.`,
        ref: proposal_id,
      });
    } else {
      addNote({
        category: 'decision',
        text: `Proposal ${proposal_id} APPROVED: ${proposal.topic}`,
        ref: proposal_id,
      });
    }

    return ok({
      proposal_id,
      status: verdict,
      reason: reason || null,
      ...(verdict === 'rejected' ? { note: 'Design layer notified via panel note' } : {}),
    });
  },

  team_spawn(args) {
    const { id, role, card_id } = args;

    if (PERSISTENT_ROLES.includes(role.toLowerCase())) {
      return fail(`Cannot spawn persistent role "${role}". Persistent layers (design/executor) are system-resident.`);
    }

    const existing = getWorker(id);
    if (existing && existing.status === WORKER_STATUS.WORKING) {
      return fail(`Worker ${id} already exists and is working. Dispose it first or use a different ID.`);
    }

    const worker = addWorker({
      id,
      role,
      card_id,
      status: WORKER_STATUS.WORKING,
    });

    addNote({ category: 'info', text: `Worker spawned: ${id} (${role}) for ${card_id}`, ref: card_id });

    return ok({ worker_id: id, role, card_id, status: worker.status });
  },

  team_dispose(args) {
    const { id } = args;

    const worker = getWorker(id);
    if (!worker) return fail(`Worker ${id} not found`);

    if (PERSISTENT_ROLES.includes(worker.role.toLowerCase())) {
      return fail(`Cannot dispose persistent worker "${id}" (role: ${worker.role}). Persistent layers cannot be disposed.`);
    }

    if (worker.status === WORKER_STATUS.DONE) {
      return fail(`Worker ${id} is already disposed`);
    }

    updateWorker(id, { status: WORKER_STATUS.DONE, disposed_at: now() });

    addNote({ category: 'info', text: `Worker disposed: ${id} (${worker.role})`, ref: worker.card_id });

    return ok({ worker_id: id, status: WORKER_STATUS.DONE });
  },
};

// ---- dispatch ----

export function handleTool(name, args) {
  const handler = handlers[name];
  if (!handler) {
    return fail(`Unknown tool: ${name}`);
  }
  return handler(args);
}

// ============================================================================
// D5 纯追加段（卡 DISPATCH-EXEC-20261101-01，契约 TASK_D5.md §二.件①／§三 F1–F3）
// 交付物：team_freeze（批次冻结清单）——账本三件套（cards/receipts/notes.json）各自 SHA256＋字节数
//         ＋src/*.js 各自 SHA256（CLI 自身版本指纹）＋UTC 时间戳＋标签；
//         写 <data>/<workspace>/freeze/<标签>-<UTC时间戳>.json ＋自动 note --category info
//         （text 引用冻结件文件名＋账本 SHA 摘要）；缺 --label ⇒ fail（CLI exit 1）。
// 只读边界：账本三件套按原始字节只读（SHA 直读磁盘，不经 store 写路径）；
//           本 handler 的唯一写入＝冻结件 JSON＋该条 info note（契约「冻结件与 note 是唯一写入」）。
// 纪律：D1b–D4 判据面冻结——上方既有函数/常量零改动，只读取复用（ok/fail/now/getDataDir/addNote）；
//       import 声明按 ESM 语义静态提升，置于段首以保「文件末尾纯追加」形态（同 collab.js D3 段先例）。
// 顺序语义（复算口径）：自动 seal note 先落、冻结件 ledger 取 seal 后磁盘状态——freeze 完成的瞬间，
//           「冻结件 SHA＝磁盘现状」直接成立，争议可按 SHA 复算（契约 §一）；
//           seal note 文本引用 cards/receipts 两件定值 SHA＋notes.json 的 pre-seal 值（显式标注「不含本条」；
//           notes.json 含本条后其 SHA 无法自引用，以冻结件 ledger 节为复算基准），两值并存皆可机械复算。
// ============================================================================

import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, mkdirSync, writeFileSync, existsSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FILES } from './constants.js';

const D5_SRC_DIR = dirname(fileURLToPath(import.meta.url)); // src/ 目录（tools.js 所在＝指纹基准）

function sha256FileBytes(abs) {
  const buf = readFileSync(abs);
  return { sha256: createHash('sha256').update(buf).digest('hex'), bytes: buf.length };
}

function snapshotLedgerFiles(dataDir) {
  const ledger = {};
  for (const name of [FILES.CARDS, FILES.RECEIPTS, FILES.NOTES]) {
    const fp = join(dataDir, name);
    if (existsSync(fp) && statSync(fp).isFile()) {
      ledger[name] = { exists: true, ...sha256FileBytes(fp) };
    } else {
      ledger[name] = { exists: false, sha256: null, bytes: 0 };
    }
  }
  return ledger;
}

handlers.team_freeze = function team_freeze(args) {
  const label = args && args.label != null ? String(args.label).trim() : '';
  if (!label) {
    return fail('freeze 缺必填项: --label <标签>（用法: freeze --label <标签>；缺 label 无法命名冻结件，拒绝执行）');
  }

  const dataDir = getDataDir();

  // ① 冻结件文件名先定：<标签>-<UTC时间戳>.json（时间戳含毫秒，防同秒同标签覆盖）
  const tsDate = new Date();
  const createdUtc = tsDate.toISOString();
  const stamp = tsDate.toISOString().replace(/[-:]/g, '').replace('.', ''); // YYYYMMDDTHHMMSSmmmZ
  const safeLabel = label.replace(/[<>:"/\\|?*]/g, '_').trim() || '_label'; // 文件系统安全化（同 store.js workspace 口径）
  const fileName = `${safeLabel}-${stamp}.json`;
  const freezeDir = join(dataDir, 'freeze');
  mkdirSync(freezeDir, { recursive: true });
  const freezePath = join(freezeDir, fileName);

  // ② pre-seal 快照（供 note 文本摘要）＋ seal note 先落（唯一第二写入；其自身计入冻结件 notes SHA）
  const pre = snapshotLedgerFiles(dataDir);
  const digest = `${FILES.CARDS}=${(pre[FILES.CARDS].sha256 || 'none').slice(0, 12)} `
    + `${FILES.RECEIPTS}=${(pre[FILES.RECEIPTS].sha256 || 'none').slice(0, 12)} `
    + `${FILES.NOTES}=${(pre[FILES.NOTES].sha256 || 'none').slice(0, 12)}（pre-seal，不含本条）`;
  const note = addNote({
    category: 'info',
    text: `Freeze [${label}]: 冻结件 ${fileName}（账本 SHA 摘要: ${digest}）`,
    ref: null,
  });

  // ③ 冻结件 ledger＝seal 后磁盘状态（复算口径：freeze 完成瞬间与磁盘一致）
  const ledger = snapshotLedgerFiles(dataDir);

  // ④ CLI 版本指纹：src/*.js 逐件 SHA256（动态枚举＋排序，输出确定性；当前恰六件，测试 F1 钉住数量）
  const srcFiles = readdirSync(D5_SRC_DIR).filter(f => f.endsWith('.js')).sort();
  const src = {};
  for (const f of srcFiles) {
    src[f] = sha256FileBytes(join(D5_SRC_DIR, f));
  }

  const freezeDoc = {
    type: 'freeze',
    tool: 'team_freeze',
    label,
    workspace: process.env.TEAM_COLLAB_WORKSPACE || '_default',
    data_dir: dataDir,
    created_utc: createdUtc,
    ledger, // 账本三件套只读快照（seal 后口径）
    seal_note_included: true,
    notes_pre_seal: { sha256: pre[FILES.NOTES].sha256, bytes: pre[FILES.NOTES].bytes },
    src,    // CLI 版本指纹
    src_file_count: srcFiles.length,
  };
  writeFileSync(freezePath, JSON.stringify(freezeDoc, null, 2), 'utf-8');

  return ok({
    ok: true,
    freeze_file: freezePath,
    label,
    created_utc: createdUtc,
    ledger,
    seal_note_included: true,
    notes_pre_seal: freezeDoc.notes_pre_seal,
    src,
    src_file_count: srcFiles.length,
    note,
  });
};

// ============================================================================
// D6 纯追加段（卡 DISPATCH-EXEC-20261103-01，契约 TASK_D6.md §一／§二.件②／§三 F1–F6）
// 件① dispatch 重复卡警告（契约 §一）：包装既有 handlers.team_dispatch（原函数零改动、只读复用）——
//     创建前检测同 workspace（store 已按 env 工作区隔离，allCards 天然同域）近
//     D6_DISPATCH_DUP_WINDOW_DAYS 天（常量可调，改本行即调窗口）内同标题（trim 后全等，大小写敏感，
//     最窄口径）的卡，任意状态；命中 ⇒ dispatch 输出追加 duplicate_dispatch_warning
//     （文案含「疑似重复派卡」＋命中卡号列表）；**不阻断创建**（仍返回新卡号）。
//     只动输出组装：命中时解析既有输出 JSON 追加一键后重组，既有键值零改动；
//     未命中 ⇒ 原对象逐字节原样返回（契约 F2「无 warning＝与现状完全一致」的机械口径）。
// 件② note --supersedes <旧seq>（契约 §二.件②）：新 handler team_note_supersede——
//     新 note 落 supersedes:<旧seq>，旧 note 落 superseded_by:<新seq>（updateNoteBySeq 只加标记，
//     正文不删不改、ts 不变）；旧 seq 不存在／非 decision／已作废（终态，防标记覆盖丢链路）⇒ fail（CLI exit 1）。
//     查看面：不加新命令（契约 §二）——标记随本 handler 返回值、notes.json、team_state recent_notes 可查；
//     C8 跳过已作废条目的联动实现在 collab.js D6 追加注释处。
//     team.js 侧仅新增一条「note 且带 --supersedes」路由分支（既有 toToolArgs/team_note 路径零改动；
//     同 D5 freeze 注册先例——不带该参数走原路径，行为与现状一致）。
// 纪律：D1b–D5 判据面冻结——上方既有函数/常量零改动，只读取复用；store.js 改动＝契约 §四 明授的
//       附加式标记写入（addNote 盖 seq＋本段用到的 getNoteBySeq/updateNoteBySeq 纯追加导出）。
// import 按 ESM 语义静态提升，置于段首（同 D5 段先例）。
// ============================================================================

import { getNoteBySeq, updateNoteBySeq } from './store.js';

// 近 N 天窗口（契约 §一「7 天（可调常量）」——调整即改此值）
const D6_DISPATCH_DUP_WINDOW_DAYS = 7;

// 创建前检测：同 workspace 内近窗口同标题卡（任意状态），按 created 升序；标题为空 ⇒ 不检测（不误报）
function d6FindDuplicateDispatchTargets(title) {
  const t = String(title || '').trim();
  if (!t) return [];
  const cutoffMs = Date.now() - D6_DISPATCH_DUP_WINDOW_DAYS * 24 * 60 * 60 * 1000;
  return allCards()
    .filter(c => c && String(c.title || '').trim() === t)
    .filter(c => {
      const ms = Date.parse(c.created || '');
      return Number.isFinite(ms) && ms >= cutoffMs; // created 缺失/不可解析 ⇒ 不计（保守不误报）
    })
    .sort((a, b) => new Date(a.created) - new Date(b.created));
}

const D6_prev_team_dispatch = handlers.team_dispatch;
handlers.team_dispatch = function team_dispatch_d6(args) {
  const dupHits = d6FindDuplicateDispatchTargets(args && args.title); // 创建前检测（此刻新卡尚未落盘，不会自命中）
  const result = D6_prev_team_dispatch(args); // 既有创建逻辑与判据零改动
  if (result && result.isError) return result; // 兜底：原创建路径报错 ⇒ 原样返回（不阻断语义不受影响）
  if (dupHits.length === 0) return result; // 无命中 ⇒ 输出与现状逐字节一致（F2）
  try {
    const data = JSON.parse(result.content[0].text);
    data.duplicate_dispatch_warning =
      `疑似重复派卡: 同 workspace 近 ${D6_DISPATCH_DUP_WINDOW_DAYS} 天内已存在 ${dupHits.length} 张同标题卡（任意状态）: `
      + `${dupHits.map(c => `${c.card_id}(${c.status})`).join('、')}；本卡仍已创建（不阻断），请确认是否同名不同事。`;
    return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] };
  } catch {
    return result; // 组装异常兜底：不阻断创建，原样返回
  }
};

// 件②：note --supersedes <旧seq> ⇒ 旧落 superseded_by、新落 supersedes；正文不删不改。
// category/text/ref 原样透传（与既有 team_note 一致，不擅自加工）；seq 由 store.addNote 附加盖章。
handlers.team_note_supersede = function team_note_supersede(args) {
  const { category, text, ref, supersedes } = args || {};
  const oldSeq = Number(supersedes);
  if (!Number.isInteger(oldSeq) || oldSeq <= 0) {
    return fail(`--supersedes 须为旧 decision note 的 seq（正整数），实际: ${JSON.stringify(supersedes ?? null)}`);
  }
  const old = getNoteBySeq(oldSeq);
  if (!old) {
    return fail(`--supersedes 指向的 note seq 不存在: ${oldSeq}（仅新写入的 note 带 seq；旧账本历史条目无 seq，不可作废，需人工处置）`);
  }
  if (old.category !== 'decision') {
    return fail(`--supersedes 指向的 seq ${oldSeq} 非 decision note（category=${old.category == null ? '（无）' : old.category}），仅 decision 结论可被作废`);
  }
  if (old.superseded_by != null) {
    return fail(`旧 decision seq ${oldSeq} 已被 seq ${old.superseded_by} 作废，不可重复作废（作废为终态，防覆盖丢作废链）`);
  }
  // ① 新 note 先落（addNote 盖章 seq＝新seq，并带 supersedes:<旧seq>）
  const created = addNote({ category, text, ref, supersedes: oldSeq });
  // ② 旧 note 只加标记（正文/时间戳/其余字段零改动；F4「正文未变」判据）
  const marked = updateNoteBySeq(oldSeq, { superseded_by: created.seq });
  if (!marked) {
    return fail(`作废标记写入失败: 旧 note seq ${oldSeq} 读写间隙消失（并发修改？），新 note seq ${created.seq} 已落 supersedes 标记，请人工核对 notes.json`);
  }
  return ok({
    seq: created.seq,
    category: created.category,
    text: created.text,
    ref: created.ref,
    ts: created.ts,
    supersedes: created.supersedes,
    old_note: {
      seq: marked.seq,
      category: marked.category,
      ts: marked.ts,
      ref: marked.ref || null,
      superseded_by: marked.superseded_by,
    },
    note: '旧 note 正文未删未改（仅追加 superseded_by 标记）；标记随 notes.json 与 state recent_notes 可查（契约 §二：不加新命令）；C8 将跳过该已作废 decision。',
  });
};

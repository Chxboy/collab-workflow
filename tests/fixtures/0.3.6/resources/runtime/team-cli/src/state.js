import { STATUS, TRANSITIONS, GATE_EFFECT } from './constants.js';
import { getCard, loadCards } from './store.js';

/**
 * Check if a status transition is legal.
 */
export function canTransition(from, to) {
  const allowed = TRANSITIONS[from] || [];
  return allowed.includes(to);
}

/**
 * Check if all dependencies of a card are PASS (done).
 * Returns { ok: boolean, unmet: string[] }
 */
export function checkDeps(deps) {
  if (!deps || deps.length === 0) return { ok: true, unmet: [] };
  const unmet = [];
  for (const depId of deps) {
    const dep = getCard(depId);
    if (!dep) {
      unmet.push(`${depId} (not found)`);
    } else if (dep.status !== STATUS.DONE) {
      unmet.push(`${depId} (${dep.status})`);
    }
  }
  return { ok: unmet.length === 0, unmet };
}

/**
 * Validate a receipt against format rules.
 * Returns { ok: boolean, errors: string[] }
 */
export function validateReceipt(receipt) {
  const errors = [];

  if (!receipt.card_id) errors.push('card_id is required');
  if (!receipt.from) errors.push('from (layer) is required');
  if (!receipt.verdict) errors.push('verdict is required');
  if (!receipt.conclusion) errors.push('conclusion (one-line) is required');

  const validVerdicts = ['PASS', 'HOLD', 'REDESIGN', 'SKIP', 'REPORT'];
  if (receipt.verdict && !validVerdicts.includes(receipt.verdict)) {
    errors.push(`verdict must be one of: ${validVerdicts.join(', ')}`);
  }

  if (receipt.verdict !== 'REPORT') {
    if (!receipt.anchors || !Array.isArray(receipt.anchors) || receipt.anchors.length === 0) {
      errors.push('anchors array is required for non-REPORT verdicts');
    } else {
      for (let i = 0; i < receipt.anchors.length; i++) {
        const a = receipt.anchors[i];
        if (typeof a !== 'string' || a.trim().length === 0) {
          errors.push(`anchors[${i}] must be a non-empty string`);
        }
      }
    }
  }

  if (receipt.verdict === 'PASS') {
    const ts = receipt.threeState;
    if (!ts) {
      errors.push('threeState is required for PASS verdict');
    } else {
      if (ts.code !== true) errors.push('threeState.code must be true for PASS');
      if (ts.verification !== true) errors.push('threeState.verification must be true for PASS');
      if (ts.decision !== true) errors.push('threeState.decision must be true for PASS');
    }
  }

  if (receipt.card_id && receipt.verdict !== 'REPORT') {
    const card = getCard(receipt.card_id);
    if (!card) {
      errors.push(`card ${receipt.card_id} not found`);
    } else if (card.status === STATUS.SUPERSEDED) {
      errors.push(`card ${receipt.card_id} is SUPERSEDED — receipt rejected`);
    } else if (card.status !== STATUS.DISPATCHED) {
      errors.push(`card ${receipt.card_id} is ${card.status}, must be dispatched to accept receipt`);
    }
  }

  return { ok: errors.length === 0, errors };
}

/**
 * Find all cards that depend on the given card.
 */
export function findDependents(cardId) {
  const { cards } = loadCards();
  return Object.values(cards).filter(c => (c.deps || []).includes(cardId));
}

/**
 * Compute the effect of a gate verdict on a card and its dependents.
 */
export function applyGate(cardId, verdict) {
  const card = getCard(cardId);
  if (!card) return null;

  const newStatus = GATE_EFFECT[verdict];
  if (!newStatus) return null;

  const dependents = findDependents(cardId);
  return { card, newStatus, dependents };
}

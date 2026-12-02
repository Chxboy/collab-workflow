// Card status enum
export const STATUS = {
  READY: 'ready',           // deps met, waiting to be dispatched
  BLOCKED: 'blocked',       // deps not met
  DISPATCHED: 'dispatched', // sent to worker, awaiting receipt
  DONE: 'done',             // gate PASS, closed
  SUPERSEDED: 'superseded', // replaced by newer card, immutable
  SKIPPED: 'skipped',       // gate SKIP, deferred
};

// Gate verdicts
export const VERDICT = {
  PASS: 'PASS',
  HOLD: 'HOLD',
  REDESIGN: 'REDESIGN',
  SKIP: 'SKIP',
  REPORT: 'REPORT',
};

// Card type (layer)
export const LAYER = {
  DESIGN: 'DESIGN',
  EXEC: 'EXEC',
  USER: 'USER',
};

// Valid status transitions
export const TRANSITIONS = {
  [STATUS.READY]:     [STATUS.DISPATCHED, STATUS.SUPERSEDED, STATUS.SKIPPED],
  [STATUS.BLOCKED]:   [STATUS.READY, STATUS.SUPERSEDED, STATUS.SKIPPED],
  [STATUS.DISPATCHED]: [STATUS.DONE, STATUS.BLOCKED, STATUS.READY, STATUS.SUPERSEDED],
  [STATUS.DONE]:      [], // terminal
  [STATUS.SUPERSEDED]: [], // terminal
  [STATUS.SKIPPED]:   [STATUS.READY], // can be unskipped
};

// Gate verdict -> effect on card
export const GATE_EFFECT = {
  [VERDICT.PASS]:     STATUS.DONE,
  [VERDICT.HOLD]:     STATUS.DISPATCHED, // back to same worker for rework
  [VERDICT.REDESIGN]: STATUS.BLOCKED,    // wait for design fix
  [VERDICT.SKIP]:     STATUS.SKIPPED,
};

// Receipt verdicts that require threeState
export const THREE_STATE_REQUIRED = [VERDICT.PASS];

// Proposal status
export const PROPOSAL_STATUS = {
  PENDING: 'pending',
  APPROVED: 'approved',
  REJECTED: 'rejected',
};

// Worker status
export const WORKER_STATUS = {
  WORKING: 'working',
  DONE: 'done',
};

// Roles that cannot be disposed (persistent layers)
export const PERSISTENT_ROLES = ['design', 'executor'];

// Data file names
export const FILES = {
  CARDS: 'cards.json',
  RECEIPTS: 'receipts.json',
  MEMBERS: 'members.json',
  NOTES: 'notes.json',
  PROPOSALS: 'proposals.json',
  WORKERS: 'workers.json',
};

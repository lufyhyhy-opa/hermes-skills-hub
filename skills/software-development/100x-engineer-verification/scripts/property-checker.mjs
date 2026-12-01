#!/usr/bin/env node
/**
 * property-checker.mjs — Zero-dependency bounded BFS formal state-space verifier
 * Adapted from DeadInternetStudios/100x-engineer-skill (MIT) for Hermes Agent.
 *
 * Usage (library):
 *   import { verifyStateMachine, verifySeam, appendLedger } from './property-checker.mjs';
 * Usage (CLI self-test):
 *   node property-checker.mjs --self-test
 */
import fs from 'node:fs';
import path from 'node:path';

export function verifyStateMachine({
  name = 'unnamed-block',
  initialState,
  actions,
  serialize = (s) => JSON.stringify(s),
  invariants = [],
  liveness = null,
  maxStates = 10000,
  maxDepth = 50,
}) {
  if (initialState === undefined) throw new Error('initialState is required');
  if (typeof actions !== 'function') throw new Error('actions(state) function is required');

  const startKey = serialize(initialState);
  const queue = [{ state: initialState, path: [], key: startKey }];
  const visited = new Map([[startKey, { state: initialState, path: [] }]]);
  const adj = new Map([[startKey, new Set()]]);
  let checkedTransitions = 0;
  let truncated = false;

  while (queue.length > 0) {
    const { state, path: trace, key } = queue.shift();

    for (const inv of invariants) {
      if (!inv.check(state)) {
        return {
          ok: false,
          block: name,
          failureType: 'invariant',
          failedProperty: inv.name,
          state,
          counterexample: trace,
          statesExplored: visited.size,
          transitionsChecked: checkedTransitions,
          invariantsCount: invariants.length,
          counterexamplesFound: 1,
        };
      }
    }

    if (trace.length >= maxDepth) {
      truncated = true;
      continue;
    }

    const outgoing = adj.get(key) || new Set();
    adj.set(key, outgoing);

    for (const action of actions(state)) {
      if (action.precondition && !action.precondition(state)) continue;
      const next = action.apply(state);
      checkedTransitions++;

      if (action.postcondition && !action.postcondition(state, next)) {
        return {
          ok: false,
          block: name,
          failureType: 'postcondition',
          failedProperty: action.name,
          prevState: state,
          nextState: next,
          counterexample: [...trace, action.name],
          statesExplored: visited.size,
          transitionsChecked: checkedTransitions,
          invariantsCount: invariants.length,
          counterexamplesFound: 1,
        };
      }

      const nextKey = serialize(next);
      outgoing.add(nextKey);
      if (!visited.has(nextKey)) {
        if (visited.size >= maxStates) {
          truncated = true;
          continue;
        }
        visited.set(nextKey, { state: next, path: [...trace, action.name] });
        adj.set(nextKey, new Set());
        queue.push({ state: next, path: [...trace, action.name], key: nextKey });
      }
    }
  }

  // Optional liveness: verify every explored state can reach a target state via reverse BFS
  if (liveness && typeof liveness.isTarget === 'function') {
    const revAdj = new Map();
    for (const k of visited.keys()) revAdj.set(k, new Set());
    for (const [u, outs] of adj.entries()) {
      for (const v of outs) {
        if (revAdj.has(v)) revAdj.get(v).add(u);
      }
    }
    const canReachTarget = new Set();
    const revQueue = [];
    for (const [k, entry] of visited.entries()) {
      if (liveness.isTarget(entry.state)) {
        canReachTarget.add(k);
        revQueue.push(k);
      }
    }
    while (revQueue.length > 0) {
      const cur = revQueue.shift();
      for (const prev of revAdj.get(cur) || []) {
        if (!canReachTarget.has(prev)) {
          canReachTarget.add(prev);
          revQueue.push(prev);
        }
      }
    }
    for (const [k, entry] of visited.entries()) {
      if (!canReachTarget.has(k)) {
        return {
          ok: false,
          block: name,
          failureType: 'liveness',
          failedProperty: liveness.name || 'liveness',
          stuckState: entry.state,
          counterexample: entry.path,
          statesExplored: visited.size,
          transitionsChecked: checkedTransitions,
          invariantsCount: invariants.length,
          counterexamplesFound: 1,
        };
      }
    }
  }

  return {
    ok: true,
    block: name,
    statesExplored: visited.size,
    transitionsChecked: checkedTransitions,
    invariantsCount: invariants.length,
    counterexamplesFound: 0,
    truncated,
  };
}

export function verifySeam({ name = 'unnamed-seam', samples, produceA, checkPreconditionB, roundTrip }) {
  let checked = 0;
  for (const sample of samples) {
    const outA = produceA(sample);
    checked++;
    if (checkPreconditionB && !checkPreconditionB(outA, sample)) {
      return { ok: false, seam: name, failureType: 'seam_precondition', sample, outA, checked };
    }
    if (roundTrip) {
      const restored = roundTrip(outA);
      if (JSON.stringify(restored) !== JSON.stringify(outA)) {
        return { ok: false, seam: name, failureType: 'roundtrip_mismatch', outA, restored, checked };
      }
    }
  }
  return { ok: true, seam: name, checked };
}

export function appendLedger(ledgerPath, result, commandRun = 'node property-checker.mjs') {
  const header = 'timestamp\tblock_name\tstates_explored\ttransitions_checked\tinvariants_count\tcounterexamples_found\tcommand_run\texit_code\n';
  fs.mkdirSync(path.dirname(ledgerPath), { recursive: true });
  if (!fs.existsSync(ledgerPath)) {
    fs.writeFileSync(ledgerPath, header, 'utf8');
  }
  const row = [
    new Date().toISOString(),
    result.block || result.seam || 'unknown',
    result.statesExplored ?? result.checked ?? 0,
    result.transitionsChecked ?? result.checked ?? 0,
    result.invariantsCount ?? 0,
    result.counterexamplesFound ?? (result.ok ? 0 : 1),
    commandRun.replace(/[\t\n\r]+/g, ' '),
    result.ok ? 0 : 1,
  ].join('\t');
  fs.appendFileSync(ledgerPath, row + '\n', 'utf8');
}

function runSelfTest() {
  // 1. Passing wallet escrow state machine
  const passRes = verifyStateMachine({
    name: 'self-test-escrow',
    initialState: { balance: 100, locked: 0 },
    serialize: (s) => `${s.balance}:${s.locked}`,
    actions: () => [
      { name: 'lock_25', precondition: (s) => s.balance >= 25, apply: (s) => ({ balance: s.balance - 25, locked: s.locked + 25 }), postcondition: (a, b) => a.balance + a.locked === b.balance + b.locked },
      { name: 'release_25', precondition: (s) => s.locked >= 25, apply: (s) => ({ balance: s.balance + 25, locked: s.locked - 25 }), postcondition: (a, b) => a.balance + a.locked === b.balance + b.locked },
    ],
    invariants: [
      { name: 'non_negative', check: (s) => s.balance >= 0 && s.locked >= 0 },
      { name: 'conservation', check: (s) => s.balance + s.locked === 100 },
    ],
    liveness: { name: 'can_unlock_all', isTarget: (s) => s.locked === 0 },
  });
  if (!passRes.ok || passRes.statesExplored !== 5) {
    console.error('FAIL: expected passing escrow check with 5 states', passRes);
    process.exit(1);
  }

  // 2. Deliberately buggy overdraft must produce shortest counterexample
  const bugRes = verifyStateMachine({
    name: 'self-test-buggy-overdraft',
    initialState: { balance: 20 },
    actions: () => [
      { name: 'withdraw_30', apply: (s) => ({ balance: s.balance - 30 }) },
    ],
    invariants: [{ name: 'non_negative', check: (s) => s.balance >= 0 }],
  });
  if (bugRes.ok || bugRes.failedProperty !== 'non_negative' || bugRes.counterexample.join(',') !== 'withdraw_30') {
    console.error('FAIL: expected counterexample for buggy overdraft', bugRes);
    process.exit(1);
  }

  // 3. Seam round-trip check
  const seamRes = verifySeam({
    name: 'self-test-json-seam',
    samples: [{ id: 1, coins: 500 }, { id: 2, coins: 0 }],
    produceA: (x) => ({ ...x, valid: x.coins >= 0 }),
    checkPreconditionB: (out) => out.valid === true && Number.isInteger(out.coins),
    roundTrip: (out) => JSON.parse(JSON.stringify(out)),
  });
  if (!seamRes.ok) {
    console.error('FAIL: seam check failed', seamRes);
    process.exit(1);
  }

  console.log(JSON.stringify({ selfTest: 'PASSED', passRes, caughtBug: bugRes.failedProperty, seamRes }, null, 2));
}

if (process.argv.includes('--self-test')) {
  runSelfTest();
}

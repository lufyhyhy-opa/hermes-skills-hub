# Formal Verification on Small Blocks

Do not attempt to prove an entire application at once. Isolate **critical blocks** (state machines, money/ledger math, web game economy, auth/permission transitions, retry/sync queues) and exhaustively verify each block plus the **seams** between blocks.

## The 6 Required Properties
Document all 6 in `.100x/SPEC.md` and in the verification test before coding:
1. **State:** Finite or bounded state schema (every field, type, valid range).
2. **Transitions:** Every legal action/event that mutates state.
3. **Preconditions:** Conditions that must hold BEFORE a transition is permitted.
4. **Postconditions:** Conditions that MUST hold immediately AFTER a transition.
5. **Invariants:** Properties that must hold in EVERY reachable state (e.g., `balance >= 0`, exact conservation of funds, no duplicate active IDs).
6. **Liveness:** Conditions that must eventually occur (no deadlocks, every pending job reaches `done | failed | cancelled`, recovery always possible).

## Running the Bundled BFS Checker
Import `verifyStateMachine`, `verifySeam`, and `appendLedger` from `scripts/property-checker.mjs`:
```js
import { verifyStateMachine, appendLedger } from './scripts/property-checker.mjs';

const res = verifyStateMachine({
  name: 'wallet-ledger',
  initialState: { balance: 100, pending: 0 },
  serialize: (s) => `${s.balance}:${s.pending}`,
  actions: (s) => [
    { name: 'reserve_30', precondition: (x) => x.balance >= 30, apply: (x) => ({ balance: x.balance - 30, pending: x.pending + 30 }) },
    { name: 'commit_30', precondition: (x) => x.pending >= 30, apply: (x) => ({ balance: x.balance, pending: x.pending - 30 }) },
    { name: 'refund_30', precondition: (x) => x.pending >= 30, apply: (x) => ({ balance: x.balance + 30, pending: x.pending - 30 }) },
  ],
  invariants: [
    { name: 'non_negative_balance', check: (s) => s.balance >= 0 && s.pending >= 0 },
    { name: 'capped_total', check: (s) => s.balance + s.pending <= 100 },
  ],
  liveness: {
    name: 'can_always_settle_pending',
    isTarget: (s) => s.pending === 0,
  },
});
```
- Always import and execute the **real production functions**, never a re-written model.
- If any invariant, postcondition, or liveness check fails, inspect `counterexample` (the shortest BFS action trace), fix the production code, and re-run.

## Seam Verification Checklist
Most bugs hide at boundaries between blocks:
- **Contract alignment:** Every postcondition of Block A satisfies Block B's preconditions.
- **Round-trip fidelity:** `deserialize(serialize(state))` equals `state` across JSON, SQLite, URL params, and `localStorage`.
- **Idempotency:** Replaying the same click, webhook, or event ID twice never double-charges or duplicates records.

## Must-Not-Break Stress Axes (Stage 5)
Pick the single most fatal axis for the project and write a dedicated stress test:
- **Financial / Game Economy:** Integer/cent math, conservation invariants, zero negative balances, idempotent purchases.
- **Consumer Web / Mobile UI:** 15-viewport layout sweep (`320px` to `1920px`), zero horizontal overflow, `>= 44px` tap targets.
- **Live Data Dashboard:** Fail-closed stale-data gating, zero `NaN` / `undefined` rendered to DOM.
- **Async Pipeline / Queue:** Crash-restart recovery, bounded retries, zero permanently stuck jobs.

## `.100x/ledger.tsv` Schema
Tab-separated columns (header required):
`timestamp	block_name	states_explored	transitions_checked	invariants_count	counterexamples_found	command_run	exit_code`

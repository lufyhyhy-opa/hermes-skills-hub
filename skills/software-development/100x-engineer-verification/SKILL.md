---
name: 100x-engineer-verification
description: Use when building production apps. Formal BFS & UI gate.
version: 1.0.0
upstream: https://github.com/DeadInternetStudios/100x-engineer-skill (v0.1.4, MIT)
metadata:
  hermes:
    tags: [100x, formal-verification, property-checker, playwright, visual-audit, finish-gate, code-review, harness]
    category: software-development
---

# 100x Engineer Verification & Build Pipeline

Adapted from `DeadInternetStudios/100x-engineer-skill` (`v0.1.4`, MIT) for Hermes Agent. Enforces formal verification on small blocks, multi-viewport Playwright DOM audits, second-model adversarial review, and a tamper-resistant finish gate.

## When to Use (and When Not To)
- **Use for:** Web apps, financial/crypto dashboards, web games (economy/state machines), SaaS workflows, and multi-screen interactive UIs where the last 10% determines production reliability.
- **Skip for:** Small bug fixes, single-file tweaks, or quick Q&A.
- **Default Budget Mode:** Use **`lite` preset** (1 polish pass + 2 review rounds) unless the user explicitly asks for full `standard` (3 polish + 5 review rounds) to avoid excessive token burn.

## Core 9-Stage Workflow (Stage 0 -> 8)
1. **Stage 0 — Open:** Expand brief into `.100x/SPEC.md` (rules, biggest risk, proof criteria) and `.100x/STATE.md`.
2. **Stage 1 — Core:** Build the single riskiest block first. Verify and screenshot it. Pivot at most twice if weak.
3. **Stage 2 — Build:** Build remaining blocks one by one. Formally verify critical blocks and block seams (`references/formal-verification.md`).
4. **Stage 3 — Depth:** Add empty/loading/error states, edge cases, and feature switches for extra variants.
5. **Stage 4 — Polish:** Run visual polish passes (`1` in `lite`, `3` in `standard`) using `node scripts/shots-audit.mjs` (`references/visual-shots-audit.md`).
6. **Stage 5 — Must Not Break:** Stress-test the single fatal failure axis (exact integer money math, 15-viewport layout, fail-closed data freshness, or queue liveness).
7. **Stage 6 — Second-Model Review:** Run adversarial review across Code, UI/UX, and Ship readiness (`references/pipeline-and-modes.md`). Log every finding in `.100x/decisions.tsv` as `accept`, `reject`, or `defer` with evidence.
8. **Stage 7 — Ship:** Preview deploy only if already configured. Never push to production without explicit user approval.
9. **Stage 8 — Finish Gate:** Run `node scripts/finish-gate.mjs` (plus `hermes-verify-harness --receipt "$TMPDIR/trust_pyramid_receipt.json"` so receipts never dirty the repo). Exit code MUST be `0` before reporting completion.

## Non-Negotiable Rules
- **Never fabricate evidence:** Every screenshot must have a SHA-256 hash in `.100x/shots/manifest.json`; every formal check must log real `states_explored > 0` and `exit_code = 0` in `.100x/ledger.tsv`.
- **Verify real production code:** Point `scripts/property-checker.mjs` directly at exported project functions — never at a simplified toy copy.
- **Log autonomous judgment calls:** Record every non-trivial decision made without asking the user in `.100x/decisions.tsv`.
- **No AI slop prose:** Strip cliché AI filler from UI strings, specs, and final reports.
- **Respect the Finish Gate:** If `scripts/finish-gate.mjs` fails (blank PNG, hash mismatch, unresolved review finding, missing ledger proof), fix the underlying defect — never bypass the gate.

## Bundled Executable Scripts (Node.js >= 22, Zero External Deps for Core Gates)
Always invoke scripts via `node` rather than bare executable paths (packagers/syncs may strip `+x` bits):
- `node scripts/property-checker.mjs` — Bounded BFS exhaustive state-space verifier + seam checker + `.100x/ledger.tsv` writer. Run with `--self-test` to validate.
- `node scripts/shots-audit.mjs` — Playwright multi-viewport screenshot capture + 6 automated DOM health checks + SHA-256 signed `manifest.json`.
- `node scripts/finish-gate.mjs` — Hard completion gate verifying screenshot hashes, non-blank PNGs, ledger proofs, and resolved review decisions. Run with `--self-test` to validate.

## References
- `references/formal-verification.md` — 6 properties, BFS pattern, seam checklist, ledger schema, must-not-break axes.
- `references/pipeline-and-modes.md` — Mode routing (`mockup`, `solo`, `judge`, `wrapup`, `overnight`, `continue`), presets, second-model review.
- `references/visual-shots-audit.md` — Viewport matrix, 6 DOM health checks, signed manifest format.

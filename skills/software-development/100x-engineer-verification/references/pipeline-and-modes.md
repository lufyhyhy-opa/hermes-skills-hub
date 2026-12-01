# Pipeline Modes, Presets & Second-Model Review

## Presets (Token & Time Control)
| Preset | Polish Passes | Review Rounds | Best For |
|---|---:|---:|---|
| `lite` (default) | 1 | 2 (Code + UI/Ship) | Day-to-day builds, medium budgets |
| `standard` | 3 | 5 (2 Code + 2 UI/UX + 1 Ship) | High-stakes launches, overnight runs |

## Mode Routing
| Mode | When to Use | What Changes |
|---|---|---|
| `100x` | Full production build | Runs Stages 0 -> 8 with preset polish & review |
| `100x-mockup` | Fast ~15 min clickable demo | Stage 0 (short) + Stage 1 Core + 1 shot pass; labeled `UNREVIEWED` |
| `100x-solo` | No second model available | Structured adversarial self-critique; explicitly labeled single-model |
| `100x-judge` | Audit existing repo/app | Stage 6 review + `shots-audit` + `decisions.tsv` only |
| `100x-wrapup` | Tight deadline | Harden primary user flow, gate unfinished extras behind feature switches |
| `100x-bakeoff` | Compare 2 competing designs | Build & verify 2 variants side-by-side with matching viewport screenshots |
| `100x-overnight` | Multi-brief unattended queue | Sequential runs with clock caps and watchdog recovery |
| `100x-continue` | Resume after interruption | Reads `.100x/STATE.md`, `SPEC.md`, `ledger.tsv`, `decisions.tsv` |
| `100x-status` | Quick progress report | Summarizes completed stages, verified blocks, open findings |

## Second-Model Adversarial Review (Stage 6)
A model reviewing its own output shares its own blind spots. When a second model family or isolated critic subagent is available:
- **Pass 1 (Code & Logic):** State bugs, race conditions, boundary inputs, security, error recovery.
- **Pass 2 (UI/UX & Visual):** Inspect real PNG screenshots from `scripts/shots-audit.mjs` for hierarchy, crowding, contrast, mobile ergonomics, and AI-slop copy.
- **Pass 3 (Ship Readiness):** Cross-check `.100x/SPEC.md` vs `.100x/ledger.tsv` vs real rendered app.

## `.100x/decisions.tsv` Schema
Every review finding and autonomous judgment call MUST be logged:
`timestamp	finding_id	source	severity	status	rationale	artifact_ref`
- Allowed `status`: `accept` (fixed + verified), `reject` (disproved with technical evidence), `defer` (explicitly tracked out-of-scope).
- Any `open` or missing finding fails `scripts/finish-gate.mjs`.

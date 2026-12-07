---
name: repokit-improve
description: Run a 3-iteration anti-bloat repository improvement evaluation by default (or 10 iterations for explicit deep analysis) and deliver concise improvement-roadmap.md and rejected-proposals.md in the conversation.
argument-hint: "[repository-path] [primary-goals] [hard-limits] [audit-input] [depth-or-iterations] [checkpoint]"
---

# Anti-Bloat Improvement Evaluation (3-Iter Default / 10-Iter Deep)

## Input Parameters

- **Repository Path:** Target repository path (default: current workspace root).
- **Primary Goals:** Speed, reliability, DX, or high-value features (default: speed, reliability, and DX).
- **Hard Limits:** Latency, memory, dependency, or API limits (default: preserve API stability and speed).
- **Audit Input (Optional):** In-conversation `repo-audit-report.md` or a user-saved path.
- **Depth / Iterations (Optional):** Default is **3 iterations**. Run `N` (`1..10`) if specified. Run **10 iterations** only for explicit `deep`, `deep analysis`, `full`, or `--deep`.
- **Resume Checkpoint (Optional):** `repokit-checkpoint.json` from conversation or a user-saved path.

## 1. Operating Rules

CAUTION: DO NOT CHANGE PRODUCTION FILES. BUILD ALL PROTOTYPES IN ISOLATED SANDBOXES.

CAUTION: DO NOT EXPOSE CREDENTIALS, CHANGE REMOTE REPOSITORIES, OR DAMAGE USER DATA.

1. Run in **one agent** in Default Mode (`3` iterations) to avoid subagent startup overhead.
2. Treat every change as bloat until experiments prove net positive value. Deletion often beats new code.
3. Do not add external dependencies when standard libraries or existing code work cleanly.
4. Run noisy benchmarks via `node scripts/isolate-repo.mjs run-log` so full logs stay in `os.tmpdir()`.
5. Mark unrunnable checks `BLOCKED` with the exact limit. Never invent metrics.
6. Read [../references/checkpoint-protocol.md](../references/checkpoint-protocol.md) only when chunking or resuming.
7. Read [../references/report-templates.md](../references/report-templates.md) only at the final step. Deliver concise outputs in the conversation only.

## 2. Baseline and Complexity Budget

1. Run `node scripts/isolate-repo.mjs snapshot --repo "<Repository Path>"` and `create --slot imp-base`.
2. Inspect architecture, entry points, hot paths, dependencies, and user workflows.
3. Record baseline LOC, file count, dependency count, startup time, test runtime, latency, and peak memory.
4. Define the core mission, non-goals, and complexity budget: added abstractions must pay for themselves.

## 3. Evaluation Loop (3 Iterations Default / 10 Iterations Deep)

Cycle: **Profile -> Hypothesize -> Filter -> Prototype in Isolation -> Measure -> Attack -> Score -> Prune**

#### Default Mode (3 Iterations)

Report sections `### Iteration 1` through `### Iteration 3` in `improvement-roadmap.md`:
- **Iteration 1 — Profiling, Gaps, Proposals & Anti-Bloat Gate:** Profile hot paths, link real friction to files, draft falsifiable proposals, and reject bloat immediately.
- **Iteration 2 — Isolated Prototyping, Benchmarks & Risk Check:** Prototype surviving ideas in `create --slot prop-N`, measure baseline vs prototype workloads, and check compatibility/security.
- **Iteration 3 — Counterfactual Challenge & Scoring:** Test **Option Zero (Do Nothing)** and **Option Minus (Simplify Instead)**, score with the matrix (`>= 70` required), and group into Tiers 1–3.

#### Deep Mode (10 Iterations — Explicit Deep Analysis Only)

Read [../references/deep-improve.md](../references/deep-improve.md) only when deep analysis is requested.

## 4. Proposal Statuses and Scoring Matrix

Statuses: `APPROVED`, `DEFERRED`, `REJECTED — BLOAT`, `REJECTED — PERFORMANCE`, `REJECTED — RISK`, `BLOCKED`.

Reject immediately (`REJECTED — BLOAT`) if a proposal adds a minor-convenience dependency, a single-use abstraction, knobs solvable by safe defaults, or duplicate toolchain behavior.

| Evaluation Dimension | Weight |
|---|---:|
| Verified user or system impact | 25% |
| Measured performance and efficiency gain | 20% |
| Net simplicity (bonus for reducing complexity) | 20% |
| Maintenance safety and low blast radius | 15% |
| Strength of experimental proof | 10% |
| Implementation effort efficiency (ROI) | 10% |
| Total | 100% |

Mark any proposal scoring below `70` overall as `DEFERRED` or `REJECTED`.

## 5. Required Outputs and Completion Gate

Deliver ONLY these 2 concise outputs in the conversation (never save to disk automatically):
1. **`improvement-roadmap.md`** — Baseline table, iteration summaries, and tiered approved proposals formatted via `report-templates.md` (`<= 10`-line excerpts).
2. **`rejected-proposals.md`** — All rejected, deferred, and blocked proposals with disqualifying data.

Before finishing, verify all gates:
1. All active iterations completed (`3` default, `10` deep, or custom `N`).
2. Approved proposals passed prototype benchmarks, the Anti-Bloat Gate, and Option Zero/Minus.
3. `node scripts/validate-outputs.mjs --type improve-report --depth <default|deep>` (or `--iterations N`) passes.
4. `node scripts/isolate-repo.mjs verify-clean` passes and `cleanup` removes all sandboxes.

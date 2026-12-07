---
name: repokit-fix
description: Run a 3-iteration bug optimization loop by default (or 12 iterations for explicit deep analysis) and deliver concise bug-solution-report.md and dry-run-verified implementation-guide.md in the conversation.
argument-hint: "[bug-id-or-title] [repository-path] [failure-description] [audit-evidence] [constraints] [depth-or-iterations] [checkpoint]"
---

# Bug Optimization and Guide (3-Iter Default / 12-Iter Deep)

## Input Parameters

- **Bug ID or Title:** `ISSUE-ID` from `issue-registry.json` or bug title (required).
- **Repository Path:** Target repository path (default: current workspace root).
- **Failure Description:** Symptoms, errors, or failing command (required unless in `issue-registry.json`).
- **Audit Evidence (Optional):** In-conversation `issue-registry.json` or a user-saved path.
- **Constraints:** Language, API, or performance limits (default: preserve existing contracts).
- **Depth / Iterations (Optional):** Default is **3 iterations**. Run `N` (`1..12`) if specified. Run **12 iterations** only for explicit `deep`, `deep analysis`, `full`, or `--deep`.
- **Resume Checkpoint (Optional):** `repokit-checkpoint.json` from conversation or a user-saved path.

NOTE: Pause to ask only if neither a bug description nor an `issue-registry.json` entry exists.

## 1. Operating Rules

CAUTION: DO NOT CHANGE PRODUCTION FILES. RUN ALL CANDIDATES AND DRY RUNS IN ISOLATED SANDBOXES.

CAUTION: DO NOT EXPOSE CREDENTIALS, CHANGE REMOTE REPOSITORIES, OR DAMAGE USER DATA.

1. Run in **one agent** in Default Mode (`3` iterations) to avoid subagent startup overhead.
2. Do not accept a patch without experimental proof. Fix the root cause, not the symptom.
3. Run noisy tests via `node scripts/isolate-repo.mjs run-log` so full logs stay in `os.tmpdir()`.
4. Mark unrunnable checks `BLOCKED` with the exact limit. Never invent outputs or numbers.
5. Complete all active iterations without asking for approval.
6. Read [../references/checkpoint-protocol.md](../references/checkpoint-protocol.md) only when chunking or resuming.
7. Read [../references/report-templates.md](../references/report-templates.md) only at the final step. Deliver concise outputs in the conversation only.

## 2. Bug Intake and Baseline

1. Run `node scripts/isolate-repo.mjs snapshot --repo "<Repository Path>"` and `create --slot baseline`.
2. Read the bug report, stack traces, and related source files. Record commit hash, OS, and runtime versions.
3. Run the current test suite via `run-log`. Write a minimal failing test and run it 3 times.
4. Measure baseline runtime, memory, and I/O on the affected path. Map all callers and data flows.

## 3. Optimization Loop (3 Iterations Default / 12 Iterations Deep)

Cycle: **Examine -> Hypothesize -> Design -> Apply in Isolation -> Test -> Measure -> Attack -> Compare -> Record**

#### Default Mode (3 Iterations)

Report sections `### Iteration 1` through `### Iteration 3` in `bug-solution-report.md`:
- **Iteration 1 — Root-Cause Isolation & Sibling Sweep:** Prove the root cause with a minimal test and sweep sibling files for twin bugs.
- **Iteration 2 — Multi-Candidate Testing, Benchmarks & Security:** Build 2–3 distinct candidates in isolated slots (`create --slot cand-N`). Run correctness, edge-case, regression, compatibility, benchmark, fault, and security checks.
- **Iteration 3 — Mutation Check, Selection & Guide Dry Run:** Run adversarial and mutation checks on the top candidate, score candidates, write `implementation-guide.md`, and run it literally inside `create --slot dry-run`.

#### Deep Mode (12 Iterations — Explicit Deep Analysis Only)

Read [../references/deep-fix.md](../references/deep-fix.md) only when deep analysis is requested.

## 4. Candidate Statuses and Scoring Matrix

Statuses: `SELECTED` (best verified), `VIABLE` (passes gates, lower score), `REJECTED` (fails correctness, regression, or security), `SUPERSEDED`, `BLOCKED`.

| Evaluation Dimension | Weight |
|---|---:|
| Root-cause completeness | 25% |
| Regression safety and compatibility | 20% |
| Performance and resource efficiency | 15% |
| Simplicity and maintainability | 15% |
| Security and fault resilience | 10% |
| Minimal blast radius and rollback safety | 10% |
| Verification and test strength | 5% |
| Total | 100% |

Base every score on recorded outputs or benchmarks. Reject any candidate that fails correctness or security.

## 5. Required Outputs and Completion Gate

Deliver ONLY these 2 concise outputs in the conversation (never save to disk automatically):
1. **`bug-solution-report.md`** — Baseline proof, sibling sweep, iteration summaries, candidate cards, benchmark table, mutation kill rate, and weighted scores formatted via `report-templates.md` (`<= 10`-line excerpts).
2. **`implementation-guide.md`** — Dry-run-verified 7-section step-by-step guide formatted via `report-templates.md` for `/repokit-apply`.

Before finishing, verify all gates:
1. All active iterations completed (`3` default, `12` deep, or custom `N`).
2. `implementation-guide.md` passed a literal dry run inside an isolated sandbox.
3. `node scripts/validate-outputs.mjs --type bug-report --depth <default|deep>` (or `--iterations N`) passes.
4. `node scripts/isolate-repo.mjs verify-clean` passes and `cleanup` removes all sandboxes.

---
name: repokit-analyze
description: Run a 3-iteration adversarial repository audit by default (or 12 iterations for explicit deep analysis) and deliver concise repo-audit-report.md and issue-registry.json in the conversation.
argument-hint: "[repository-path] [target-scope] [environment-constraints] [depth-or-iterations] [checkpoint]"
---

# Repository Audit (3-Iter Default / 12-Iter Deep)

## Input Parameters

- **Repository Path:** Target repository path (default: current workspace root).
- **Target Scope:** Full repository or specific modules (default: full repository).
- **Environment Constraints:** OS, runtime, or network limits (default: auto-detect limits).
- **Depth / Iterations (Optional):** Default is **3 iterations**. Run `N` (`1..12`) if specified. Run **12 iterations** only for explicit `deep`, `deep analysis`, `full`, or `--deep`.
- **Prior registry (optional)** Use `--baseline` with a prior registry file.
- **Resume Checkpoint (Optional):** `repokit-checkpoint.json` from conversation or a user-saved path.

## 1. Operating Rules

CAUTION: DO NOT CHANGE PRODUCTION FILES. RUN ALL TESTS IN ISOLATED SANDBOXES.

CAUTION: DO NOT EXPOSE CREDENTIALS, CHANGE REMOTE REPOSITORIES, OR DAMAGE USER DATA.

1. Run in **one agent** in Default Mode (`3` iterations) to avoid subagent startup overhead.
2. Do not assume code works because docs or tests exist. Trust only observed execution results.
3. Run noisy test commands through `node scripts/isolate-repo.mjs run-log` so full logs stay in `os.tmpdir()`.
4. Mark unrunnable checks `BLOCKED` with the exact technical limit. Never invent outputs.
5. Complete all active iterations without asking for approval.
6. Read [../references/checkpoint-protocol.md](../references/checkpoint-protocol.md) only when chunking or resuming.
7. Read [../references/report-templates.md](../references/report-templates.md) only at the final step. Deliver concise, signal-only outputs in the conversation only.

## 2. Discovery and Baseline

1. Run `node scripts/isolate-repo.mjs snapshot --repo "<Repository Path>"` and `create --slot audit-main`.
2. Inspect files, configs, entry points, trust boundaries, and dependency manifests.
3. Record commit hash, OS, runtime version, and dependency versions.
4. Run existing linters, type checkers, and tests inside `audit-main` via `run-log`. Record baseline results.

## 3. Audit Loop (3 Iterations Default / 12 Iterations Deep)

Use this sequence for each iteration. Inspect, form a hypothesis, run a check, repeat the check, and record the result.

In Iteration 1, run `node scripts/scan-hotspots.mjs --repo "<Repository Path>"` before you read full files.
Use the ranked results to select files for review. Record the limit if Git history is unavailable.

#### Default Mode (3 Iterations)

Report sections `### Iteration 1` through `### Iteration 3` in `repo-audit-report.md`:
- **Iteration 1 — Structure, Hotspots & Core Defects:** Check entry points, broken imports, high-churn files, pipeline boundaries, and core edge-case repros.
- **Iteration 2 — Security, Reliability, Performance & Configs:** Check concurrency/fault recovery, dependency/env traps, input validation and trust boundaries, hot-path scaling, and instruction/config conflicts.
- **Iteration 3 — Skeptical Review, Dependency Map & Scoring:** Merge duplicate root causes, map `blocking_ids`, run a skeptical pass, and score honestly.

#### Deep Mode (12 Iterations — Explicit Deep Analysis Only)

Read [../references/deep-analyze.md](../references/deep-analyze.md) only when deep analysis is requested.

## 4. Evidence Status and Severity

| Status | Meaning |
|---|---|
| CONFIRMED | Reproduced experimentally with verified evidence (3 runs + exact command) |
| INTERMITTENT | Reproduced inconsistently under recorded conditions |
| SUSPECTED | Credible concern without experimental reproduction |
| DISPROVED | Experiments proved the concern is not valid |
| BLOCKED | Environment or tool limit prevented testing |
| DUPLICATE | Shares the exact root cause of another confirmed issue |

Severities: `P0` (Critical), `P1` (High), `P2` (Medium), `P3` (Low), `P4` (Informational). Do not inflate severity.

## 5. Quantitative Scoring Matrix

| Evaluation Dimension | Weight |
|---|---:|
| Functional correctness | 20% |
| Reliability, concurrency, and recovery | 15% |
| Security and supply-chain safety | 10% |
| Architectural quality | 10% |
| Testing effectiveness and mutation kill rate | 10% |
| Performance and efficiency | 10% |
| Maintainability and code health | 5% |
| Compatibility and portability | 5% |
| Observability and diagnostics | 5% |
| Documentation accuracy | 5% |
| Usability | 5% |
| Total | 100% |

Do not give full marks to untested areas.

## 6. Check Reproduction and Compare Registries

Review the reproduction commands before execution. Use only commands that you trust to run in a disposable working copy.

```bash
node scripts/isolate-repo.mjs verify-repro --repo "$repo" --issues "$current" --run "$run" --tail 10
node scripts/triage-graph.mjs --issues "$current" --baseline "$prior" --format markdown
```

The reproduction gate runs each `CONFIRMED` or `REOPENED` issue in one temporary slot. A nonzero exit records a reproduction. Exit zero leaves the issue unverified.
Use `--run` to keep the slot and logs until cleanup. Omit `--run` to remove them after the gate records the results.
Use `--format json` for counts and issue IDs. A missing current entry alone gives no evidence that a fix passed.
If the user requests SARIF, run `node scripts/export-sarif.mjs --input "$current"`. Save the export only if the user requests a file.

## 7. Required Outputs and Completion Gate

Send these two files in the conversation. Save them to disk only if the user asks.

1. **`repo-audit-report.md`** Include the score, architecture summary, iteration summaries, active findings, and the Audit Coverage Ledger.
2. **`issue-registry.json`** Use the issue registry schema. Record evidence for active findings.

Use the ledger in [the report templates](../references/report-templates.md). Record scanned and total source files, each skipped path and its reason, executed commands, and `BLOCKED` commands.
Include the ledger in a checkpoint if you pause the audit.

Before you finish, check the following items.

1. Complete the active iterations.
2. Validate the report with `validate-outputs.mjs --type audit-report --depth <default|deep>` or use `--iterations N`.
3. Validate the registry with `validate-outputs.mjs --type issue-registry`.
4. Run `isolate-repo.mjs verify-clean` and `cleanup` for the temporary run.

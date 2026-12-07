---
name: repokit-pr
description: Run a read-only 2-iteration adversarial PR/diff audit by default (or 6 iterations for explicit deep analysis) and deliver concise pr-audit-report.md and pr-issue-registry.json in the conversation.
argument-hint: "[diff-target] [repository-path] [constraints] [depth-or-iterations] [checkpoint]"
---

# Adversarial PR and Diff Audit (2-Iter Default / 6-Iter Deep)

## Input Parameters

- **Diff Target:** Branch range (`main..HEAD`), commit range, or local diff (default: dirty diff, else `HEAD~1..HEAD` or `main..HEAD`).
- **Repository Path:** Target repository path (default: current workspace root).
- **Constraints:** Compatibility, performance, or security limits (default: preserve existing contracts).
- **Depth / Iterations (Optional):** Default is **2 iterations**. Run `N` (`1..6`) if specified. Run **6 iterations** only for explicit `deep`, `deep analysis`, `full`, or `--deep`.
- **Resume Checkpoint (Optional):** `repokit-checkpoint.json` from conversation or a user-saved path.

## 1. Operating Rules

CAUTION: DO NOT CHANGE PRODUCTION FILES. RUN ALL TESTS AND MUTATIONS IN ISOLATED SANDBOXES.

CAUTION: DO NOT EXPOSE CREDENTIALS, CHANGE REMOTE REPOSITORIES, OR DAMAGE USER DATA.

1. Run in **one agent** in Default Mode (`2` iterations) to avoid subagent startup overhead.
2. Execute real repros and diff checks; do not rely on static diff reading alone.
3. Every merge blocker requires `CONFIRMED` proof or quantified bloat/regression evidence.
4. Run noisy tests via `node scripts/isolate-repo.mjs run-log` so full logs stay in `os.tmpdir()`.
5. Read [../references/checkpoint-protocol.md](../references/checkpoint-protocol.md) only when chunking or resuming.
6. Read [../references/report-templates.md](../references/report-templates.md) only at the final step. Deliver concise outputs in the conversation only.

## 2. Diff Baseline and Isolation

1. Run `node scripts/isolate-repo.mjs snapshot --repo "<Repository Path>"` and `create --slot pr-main`.
2. Record base ref, head ref, commit hash, `git diff --stat`, and changed files/functions.
3. Run existing tests, linters, and type checkers inside `pr-main` via `run-log`.

## 3. PR Audit Loop (2 Iterations Default / 6 Iterations Deep)

Cycle: **Inspect Diff -> Hypothesize -> Attack -> Run in Isolation -> Reproduce -> Challenge -> Record**

#### Default Mode (2 Iterations)

Report sections `### Iteration 1` and `### Iteration 2` in `pr-audit-report.md`:
- **Iteration 1 — Blast Radius, Proof-of-Failure, Security & Anti-Bloat:** Check changed callers, edge-case repros, compatibility/faults, injection/secret/dependency diffs, and bloat rules (new convenience deps, single-use layers, redundant knobs, duplicate helpers).
- **Iteration 2 — Differential Mutation Check, Skeptical Review & Merge Verdict:** Inject faults on modified lines in `create --slot pr-mut`, challenge findings skeptically, and assign the merge verdict.

#### Deep Mode (6 Iterations — Explicit Deep Analysis Only)

Read [../references/deep-pr.md](../references/deep-pr.md) only when deep analysis is requested.

## 4. Merge Verdicts

- **`APPROVE`**: Zero `CONFIRMED` `P0`/`P1`/`P2` defects, no unmitigated bloat/regression, and mutation checks pass.
- **`REQUEST_CHANGES`**: Non-critical confirmed defects (`P2`/`P3`), mutation survival, or bloat requiring cleanup.
- **`BLOCK_MERGE`**: One or more `CONFIRMED` `P0`/`P1` defects, security regressions, or compatibility breaks.

## 5. Required Outputs and Completion Gate

Deliver ONLY these 2 concise outputs in the conversation (never save to disk automatically):
1. **`pr-audit-report.md`** — Merge verdict at top, diff baseline, iteration summaries, bloat/benchmark deltas, mutation kill rate, and active findings via `report-templates.md` (`<= 10`-line excerpts).
2. **`pr-issue-registry.json`** — Array matching `schemas/issue-registry.schema.json` (`source_command: "repokit-pr"`).

Before finishing, verify all gates:
1. All active iterations completed (`2` default, `6` deep, or custom `N`).
2. `node scripts/validate-outputs.mjs --type pr-report --depth <default|deep>` (or `--iterations N`) passes.
3. `node scripts/validate-outputs.mjs --type issue-registry` passes.
4. `node scripts/isolate-repo.mjs verify-clean` passes and `cleanup` removes all sandboxes.

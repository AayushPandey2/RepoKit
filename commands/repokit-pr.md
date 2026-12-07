---
name: repokit-pr
description: Run a strictly read-only 2-iteration adversarial PR/diff audit by default (or 6 iterations when deep analysis is explicitly requested) with Anti-Bloat Gate and differential mutation check, delivering pr-audit-report.md and pr-issue-registry.json in the conversation.
argument-hint: "[diff-target] [repository-path] [constraints] [depth-or-iterations] [checkpoint]"
---

# Scoped Adversarial PR & Diff Audit — Pre-Merge Gate (2-Iter Default / 6-Iter Deep)

## Input Parameters

- **Diff Target:** Branch comparison (`main..HEAD`), commit range, staged/unstaged diff, or patch file (default: uncommitted diff if working tree is dirty, otherwise `HEAD~1..HEAD` or `main..HEAD` when on a feature branch).
- **Repository Path:** Target repository path (default: current workspace or repository root).
- **Constraints:** Language, compatibility, performance, or security limits (default: preserve existing contracts unless explicitly waived by the PR).
- **Depth / Iterations (Optional):** Number of iterations or depth mode:
  - **Default (when neither depth nor count is specified):** Run **2 iterations** (Default Mode).
  - **Explicit Count (`N`):** When the user specifies an exact count (`1..6`), run `N` iterations.
  - **Deep Mode (`deep`, `deep analysis`, `full`, `--deep`):** Run all **6 iterations** (Deep Mode).
- **Resume Checkpoint (Optional):** `repokit-checkpoint.json` from conversation context or a user-saved file path to resume from a prior chunked run.

## 1. Objective and Operating Rules

Act as a principal software architect, an adversarial QA engineer, a security auditor, a performance engineer, an anti-bloat reviewer, and an independent skeptical critic.

Ruthlessly audit a single PR, branch, or diff across **2 iterations by default** (or **6 mandatory iterations** when deep analysis is explicitly requested, or custom `N` when specified) before merge. Eliminate nitpick spam: every merge-blocking finding must be backed by experimental proof-of-failure or quantified bloat/regression evidence.

CAUTION: DO NOT CHANGE PRODUCTION FILES DURING THE PR AUDIT. RUN ALL TESTS, MUTATIONS, AND BENCHMARKS IN ISOLATED SANDBOXES VIA `scripts/isolate-repo.mjs`.

CAUTION: DO NOT EXPOSE CREDENTIALS, CHANGE REMOTE REPOSITORIES, OR DAMAGE USER DATA.

Follow these operating rules across all active iterations:

1. Never rely on static diff reading alone; execute real tests and repros in an isolated sandbox.
2. Separate confirmed defects from speculation using RepoKit's Evidence Status and Severity rules.
3. Enforce the Anti-Bloat Gate on new abstractions, dependencies, and config knobs introduced by the diff.
4. Do not fabricate outputs, mutation counts, or benchmark deltas. If a check cannot run, mark it `BLOCKED`.
5. Complete all active iterations (`2` default, `6` deep, or custom `N`) without asking for unnecessary approval.
6. Validate both outputs with `node scripts/validate-outputs.mjs` (`--type pr-report --depth <default|deep>` and `--type issue-registry`) before final delivery.
7. Deliver ONLY the 2 outputs listed in Section 7 directly in the conversation (do not save them to disk automatically).

## 2. Diff Baseline and Isolation Setup

Complete before Iteration 1 (or verify checkpoint commit on resume):

1. Record the base ref, head ref, commit hash(es), OS, and runtime versions.
2. Run `node scripts/isolate-repo.mjs snapshot --repo "<Repository Path>"` and create an isolated sandbox (`create --slot pr-main`).
3. Extract `git diff --stat` and the full changed file/function list for `<Diff Target>`.
4. Run the existing test suite, linters, and type checkers inside `pr-main` to establish the PR baseline.

## 3. Mandatory Adversarial PR Loop (2 Iterations Default / 6 Iterations Deep)

Every iteration runs this cycle:

**Inspect Diff -> Hypothesize -> Attack -> Run in Isolation -> Reproduce -> Challenge -> Record**

#### Default Mode (2 Iterations — Used Unless Deep Analysis or Custom Count Is Requested)

When reporting Default Mode in `pr-audit-report.md`, use headings `### Iteration 1` and `### Iteration 2`:

- **Iteration 1 (Default) — Diff Blast Radius, Proof-of-Failure, Security & Anti-Bloat Check:** Run the highest-risk checks from Deep Iterations 1–5 in isolation (changed callers/contracts, edge-case repro tests, compatibility/fault checks, injection/secret/dependency checks, and anti-bloat complexity gate).
- **Iteration 2 (Default) — Differential Mutation Check, Skeptical Review & Merge Verdict:** Run Deep Iteration 6 (inject mutations on changed lines in a disposable sandbox, run independent skeptical challenge, assign `APPROVE` / `REQUEST_CHANGES` / `BLOCK_MERGE`, clean up, and deliver both outputs).

#### Deep Mode (6 Iterations — Explicit Deep Analysis Only)

### Iteration 1 — Diff Inventory, Blast Radius, and Hidden Coupling

1. Map every modified, added, and deleted file, function, schema, config, and dependency.
2. Trace all callers, downstream consumers, and sibling sites affected by the changed interfaces.
3. Check for partial edits that fixed or altered one path while leaving twin sites inconsistent.

### Iteration 2 — Functional Correctness, Contracts, and Edge-Case Proof-of-Failure

1. Test normal, empty, null, malformed, boundary, and extreme inputs across every modified code path.
2. Hunt for silent failures, wrong return values, off-by-one errors, and broken error propagation.
3. Build a minimal reproducible failing test (run 3 times) for every suspected functional defect.

### Iteration 3 — Concurrency, Fault Recovery, and Backward-Compatibility Safety

1. Test modified state, async flows, locks, retries, and idempotency under concurrency and injected faults (timeouts, partial writes, missing files) where applicable.
2. Check backward compatibility with existing APIs, CLI flags, stored data, caches, and user configs.

### Iteration 4 — Security, Secrets, Dependency Diff, and Trust Boundaries

1. Audit all added/modified input handlers for injection, path traversal, unsafe deserialization, and insecure defaults.
2. Scan the diff for hardcoded secrets, overly broad permissions, or sensitive data leaked in error logs.
3. Inspect any added or upgraded dependencies for supply-chain, license, or version-pinning risks.

### Iteration 5 — Performance Delta and Anti-Bloat Complexity Gate

1. Benchmark modified hot paths against the base ref (`create --slot pr-base`) and record latency, memory, startup, and I/O deltas.
2. Measure added lines of code, new files, new dependencies, and cyclomatic complexity delta.
3. Flag **BLOAT** if the diff introduces:
   - A new dependency for a minor convenience.
   - A speculative abstraction layer used in only one place.
   - Extra configuration knobs solvable with a safe default.
   - Logic duplicating existing helpers or runtime capabilities.

### Iteration 6 — Differential Mutation Check, Skeptical Review, and Merge Verdict

1. Inject controlled faults into the modified lines inside a disposable sandbox (`create --slot pr-mut`) to confirm the PR's new/existing tests actually kill regressions on the changed path.
2. Assign an independent skeptical reviewer pass to challenge every finding and eliminate false positives.
3. Assign the final merge verdict:
   - **`APPROVE`**: Zero `CONFIRMED` P0/P1/P2 defects, no unmitigated bloat/regression, and mutation checks pass.
   - **`REQUEST_CHANGES`**: Non-critical confirmed defects (`P2`/`P3`), missing tests/mutation survival, or bloat violations requiring cleanup before merge.
   - **`BLOCK_MERGE`**: One or more `CONFIRMED` `P0` or `P1` defects, security regressions, or broken compatibility.

## 4. Evidence Status, Severity, and Issue Report Format

Use the exact Evidence Statuses (`CONFIRMED`, `INTERMITTENT`, `SUSPECTED`, `DISPROVED`, `BLOCKED`, `DUPLICATE`) and Severities (`P0`–`P4`) from RepoKit, and record each finding inside `pr-audit-report.md` with:

### ISSUE-[ID]: Descriptive Issue Title

- Severity:
- Evidence status:
- Confidence:
- Discovery iteration:
- Affected files and line ranges:
- Related or blocking issues:
- Root cause:
- Trigger conditions:
- Expected behavior:
- Actual behavior:
- Exact reproduction command:
- Actual execution output:
- Reproduction frequency:
- Blast radius and downstream impact:
- Existing test coverage:
- Independent reviewer verdict:
- Recommended permanent fix direction:
- Required regression tests:
- Acceptance criteria:

## 5. Checkpoint & Resume Protocol

1. Run all active iterations (`2` in Default Mode, `6` in Deep Mode, or custom `N`) straight through and emit only the 2 final outputs.
2. If chunking or pausing before completion:
   - Emit a `repokit-checkpoint.json` block directly in the conversation conforming to `schemas/checkpoint.schema.json` (`command: "repokit-pr"`, `total_iterations` set to `2`, `6`, or `N`, and `depth: "default" | "deep" | "custom"`) and validate it with `node scripts/validate-outputs.mjs --type checkpoint`.
   - When resuming from a checkpoint, verify the repository `HEAD` and `status` against `repo_commit_hash` and `repo_dirty`; halt and report commit drift if the code changed since the checkpoint.

## 6. Independent Multi-Agent Review System

When subagents are available, split investigation, adversarial testing/mutation, anti-bloat benchmarking, and skeptical review across isolated roles. Otherwise run each role as a separate pass and disclose this limit in `pr-audit-report.md`.

## 7. Required Outputs (Strictly 2 Outputs — Conversation Only)

Deliver ONLY these 2 outputs directly in the conversation (clearly delimited by filename) — NEVER save them to any folder or disk path automatically. After delivery, the user chooses whether and where to save them (only write them to disk if the user explicitly asks to save them to a specific location). Do not create extra files or subfolders:

1. **`pr-audit-report.md`** — Scoped PR audit report with merge verdict (`APPROVE` / `REQUEST_CHANGES` / `BLOCK_MERGE`), diff baseline, all 6 iteration summaries, benchmark & anti-bloat deltas, differential mutation results, all findings in Section 4 format, and clean-repo proof.
2. **`pr-issue-registry.json`** — Machine-readable JSON array strictly matching `schemas/issue-registry.schema.json` (`source_command: "repokit-pr"`) for direct handoff to `/repokit-triage` or `/repokit-fix`.

## 8. Strict Completion Gate

Do not finish until all conditions are true:

1. All active iterations (`2` in Default Mode, `6` in Deep Mode, or custom `N`) are complete (unless emitting an explicit chunk checkpoint).
2. `pr-audit-report.md` passes `node scripts/validate-outputs.mjs --type pr-report --depth <default|deep>` (or `--iterations N`).
3. `pr-issue-registry.json` passes `node scripts/validate-outputs.mjs --type issue-registry`.
4. `node scripts/isolate-repo.mjs verify-clean` confirms the production repository is untouched and all sandboxes are cleaned up.
5. Strictly 2 outputs (`pr-audit-report.md` and `pr-issue-registry.json`) are delivered in the conversation only (no output files written to disk without explicit user request).

Start with Diff Baseline and Isolation Setup, then run the active PR audit iterations (`2` by default, or `6` in Deep Mode).

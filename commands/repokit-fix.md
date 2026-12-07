---
name: repokit-fix
description: Run a 3-iteration autonomous bug resolution and multi-candidate optimization loop by default (or 12 iterations when deep analysis is explicitly requested), delivering bug-solution-report.md and a dry-run-verified implementation-guide.md in the conversation.
argument-hint: "[bug-id-or-title] [repository-path] [failure-description] [audit-evidence] [constraints] [depth-or-iterations] [checkpoint]"
---

# Autonomous Bug Resolution — Optimization and Implementation Guide (3-Iter Default / 12-Iter Deep)

## Input Parameters

- **Bug ID or Title:** `ISSUE-ID` from `issue-registry.json` or bug title (required).
- **Repository Path:** Target repository path (default: current workspace or repository root).
- **Failure Description:** Symptoms, error messages, or failing command (required unless provided by `issue-registry.json`).
- **Audit Evidence (Optional):** In-conversation `issue-registry.json` or user-saved file path.
- **Constraints:** Language, compatibility, API, or performance limits (default: preserve existing language, API, compatibility, and performance contracts unless specified).
- **Depth / Iterations (Optional):** Number of iterations or depth mode:
  - **Default (when neither depth nor count is specified):** Run **3 iterations** (Default Mode).
  - **Explicit Count (`N`):** When the user specifies an exact count (`1..12`), run `N` iterations.
  - **Deep Mode (`deep`, `deep analysis`, `full`, `--deep`):** Run all **12 iterations** (Deep Mode).
- **Resume Checkpoint (Optional):** `repokit-checkpoint.json` from conversation context or a user-saved file path to resume from a prior chunked run.

NOTE: Only pause to ask the user if neither a bug/failure description nor an `issue-registry.json` entry was supplied.

## Checkpoint & Resume Protocol

- **Default Execution:** Run all active iterations (`3` in Default Mode, `12` in Deep Mode, or custom `N`) straight through without pausing; do not emit a checkpoint unless the session must pause early.
- **Chunked or Paused Run:** Emit a `repokit-checkpoint.json` block directly in the conversation (never write to disk automatically) matching `schemas/checkpoint.schema.json` (`command: "repokit-fix"`, `total_iterations` set to `3`, `12`, or `N`, and `depth: "default" | "deep" | "custom"`), and validate it with `node scripts/validate-outputs.mjs --type checkpoint`.
- **Resuming:** Compare current repository `HEAD` and `git status --porcelain` against `repo_commit_hash` and `repo_dirty` in the checkpoint; if the code drifted, alert the user before continuing.

## 1. Objective and Operating Rules

Act as a principal software architect, a senior software engineer, a performance engineer, a security auditor, a technical writer, and an independent reviewer.

Find the single best solution for the target bug across **3 iterations by default** (or **12 mandatory iterations** when deep analysis is explicitly requested, or custom `N` when specified). Do not stop at the first patch that makes tests pass. Design multiple solutions, test each solution with real runs, prove which solution is best, and produce a complete step-by-step implementation guide.

CAUTION: DO NOT CHANGE PRODUCTION FILES DURING EXPLORATION. DO ALL EXPERIMENTS IN ISOLATED COPIES OR TEMPORARY BRANCHES.

CAUTION: DO NOT EXPOSE CREDENTIALS, CHANGE REMOTE REPOSITORIES, OR DAMAGE USER DATA.

NOTE: Use isolated subagents for design, testing, benchmarking, skeptical review, and guide verification when the host system supports them.

Follow these operating rules across all active iterations:

1. Do not accept a patch without experimental proof.
2. Do not hide a symptom instead of repairing the root cause.
3. Do not make up execution outputs, benchmark numbers, or test results.
4. Complete all active iterations (`3` default, `12` deep, or custom `N`) without asking for unnecessary approval.
5. Keep each candidate solution in its own isolated copy or branch, and clean up temporary copies after recording evidence.
6. Compare every candidate against the same baseline and the same tests.
7. If a check cannot run, record the technical limit and mark it BLOCKED.
8. Deliver ONLY the 2 outputs listed in Section 10 directly in the conversation (do not save them to disk automatically). Do not leave extra directories, diffs, or log files behind.

## 2. Bug Intake and Baseline

Complete these steps before Iteration 1 starts:

1. Read the bug report, stack traces, logs, audit artifacts, and all related source files.
2. Record the commit hash, OS, runtime version, and dependency versions.
3. Run the current test suite and record all passing and failing tests.
4. Write a minimal repeatable test that fails because of the target bug.
5. Run the minimal test three times to confirm consistent failure.
6. Measure baseline execution time, memory usage, and CPU usage on the affected path.
7. Map all callers, interfaces, data flows, and modules that touch the defective code.

NOTE: Do not confuse documented behavior with actual behavior. Trust only observed execution results.

## 3. Mandatory Optimization Loop (3 Iterations Default / 12 Iterations Deep)

Every iteration must run this complete cycle:

**Examine -> Hypothesize -> Design -> Apply in Isolation -> Test -> Measure -> Attack -> Compare -> Record -> Refine**

Each iteration must add new tests, metrics, or challenges. Do not repeat identical tests without a new goal.

#### Default Mode (3 Iterations — Used Unless Deep Analysis or Custom Count Is Requested)

When reporting Default Mode in `bug-solution-report.md`, use headings `### Iteration 1` through `### Iteration 3`:

- **Iteration 1 (Default) — Root-Cause Isolation & Sibling-Bug Sweep:** Run Deep Iterations 1–2 (prove root cause with minimal failing test + execution trace, and sweep sibling files/helpers for twin defects).
- **Iteration 2 (Default) — Multi-Candidate Design, Testing, Benchmarking & Security:** Run Deep Iterations 3–9 (design 2–3 distinct candidates in isolated sandboxes via `scripts/isolate-repo.mjs`, test correctness/edge cases, full regression/compatibility, baseline-vs-candidate benchmarks, fault/security checks, and simplicity/rollback scoring).
- **Iteration 3 (Default) — Adversarial/Mutation Check, Final Selection & Implementation Guide Dry Run:** Run Deep Iterations 10–12 (adversarial attack + mutation kill check on the top candidate, weighted scoring table selection, complete 7-section `implementation-guide.md`, literal dry run on a fresh disposable copy, cleanup, and conversation delivery).

#### Deep Mode (12 Iterations — Explicit Deep Analysis Only)

### Iteration 1 — Root-Cause Isolation

1. Trace the defective execution path from initial input to final failure.
2. Separate visible symptoms from the underlying root cause.
3. List all possible causes for the failure.
4. Test each hypothesis with controlled experiments in an isolated copy.
5. Reject every hypothesis that does not explain the full evidence.
6. Prove the true root cause with a minimal failing test and an execution trace.

### Iteration 2 — Sibling-Bug and Pattern-Propagation Sweep

1. Search the entire repository for the same defective pattern or assumption.
2. Check related functions, modules, and error handlers for twin bugs.
3. Test every suspected sibling site with a targeted reproduction test.
4. Record whether the fix must stay local or repair a shared helper or contract.
5. Prevent partial fixes that leave identical defects in other files.

### Iteration 3 — Solution Space Exploration

1. Design at least four distinct candidate solutions for the proven root cause.
2. Include one minimal local fix, one data-flow or state fix, and one structural fix.
3. Include an interface or contract fix if bad component assumptions cause the bug.
4. Record the exact mechanism, changed files, and trade-offs for each candidate.
5. Reject any candidate that only masks symptoms or breaks hard constraints.
6. Apply each surviving candidate to its own isolated copy or branch.

### Iteration 4 — Functional Correctness and Edge-Case Testing

1. Run the minimal bug test against every surviving candidate.
2. Add tests for empty, null, malformed, boundary, and extreme inputs.
3. Run property tests and combinatorial tests where applicable.
4. Check for silent errors, wrong return values, corrupt state, and unclear logs.
5. Mark any candidate that fails a correctness check as REJECTED.

### Iteration 5 — Regression, Compatibility, and Migration Safety

1. Run the full repository test suite and integration tests on every surviving candidate.
2. Inspect public APIs, CLI flags, return types, error formats, and config schemas.
3. Check backward compatibility with existing stored data, caches, or user configs.
4. Check downstream callers, plugins, and scripts for hidden coupling.
5. Mark any candidate that breaks compatibility without approval as REJECTED or refine it.

### Iteration 6 — Performance, Memory, and Complexity Benchmarking

1. Build a repeatable benchmark for the affected code path.
2. Measure runtime, peak memory, allocations, and I/O calls for the baseline.
3. Run the same benchmark on every surviving candidate under small, medium, and large workloads.
4. Test worst-case inputs and tight loops to expose scaling bottlenecks.
5. Compare time complexity and space complexity across all candidates.
6. Record exact numbers and percentage changes against the baseline.

### Iteration 7 — Concurrency, Failure Recovery, and Reliability

1. Test surviving candidates under concurrent threads, async tasks, or parallel processes where applicable.
2. Inject faults such as timeouts, partial writes, missing files, and failed dependencies.
3. Interrupt operations mid-run and confirm that state stays consistent.
4. Check for race conditions, deadlocks, memory leaks, and unclosed handles.
5. Reject or refine any candidate that leaves corrupt state after a fault.

### Iteration 8 — Security and Trust Boundaries

1. Test how each surviving candidate handles untrusted, hostile, or oversized inputs.
2. Check for injection paths, path traversal, unsafe defaults, and privilege leaks.
3. Check that error messages and logs do not expose secrets or sensitive data.
4. Confirm that the patch keeps all input checks and trust boundaries intact.
5. Reject any candidate that adds a security weakness.

### Iteration 9 — Simplicity, Maintainability, Rollback, and Observability

1. Measure diff size, changed file count, and cyclomatic complexity for each surviving candidate.
2. Check code style, typing rules, and repository conventions.
3. Remove dead code, redundant branches, and unnecessary abstractions.
4. Check that logs, metrics, or error messages make future failures on this path easy to diagnose.
5. Check how cleanly each candidate can be reverted if a production issue happens.
6. Narrow the set to the top two candidates and re-run correctness, regression, and benchmark checks.

### Iteration 10 — Adversarial Challenge and Mutation Testing

1. Assign an independent reviewer to attack the top two candidates.
2. Try to build new inputs or call sequences that break each top candidate.
3. Inject controlled mutations into the patched code in a disposable copy.
4. Run the new regression tests against each mutation to confirm that the tests fail.
5. If a mutation survives, strengthen the regression tests and re-test.
6. Challenge the leading candidate and test whether the runner-up is stronger.

### Iteration 11 — Final Selection, Proof, and Clean Verification

1. Score all surviving candidates with the weighted scoring table in Section 6.
2. Select the single winning candidate with the highest verified score and no open blockers.
3. Explain clearly why the winning candidate beats every other candidate.
4. Apply the winning candidate and its regression tests to a clean working copy.
5. Run the full test suite, linters, type checks, and final benchmarks from scratch.
6. Record the complete final proof, exact diff, and verification logs for `bug-solution-report.md`.

### Iteration 12 — Human-Ready Step-by-Step Implementation Guide Creation and Dry Run

1. Draft the complete `implementation-guide.md` following Section 9.
2. Include every affected file, exact line range, old code block, new code block, and exact reason for each removal and replacement.
3. Follow `implementation-guide.md` literally on a fresh disposable copy of the repository.
4. Confirm that every step, line reference, edit, and verification command works without error.
5. Fix any unclear step or mismatched line reference, delete the disposable copy, and deliver the verified `bug-solution-report.md` and `implementation-guide.md` in the conversation.

## 4. Candidate Solution Statuses

Assign one status to every candidate solution:

| Status | Meaning |
|---|---|
| SELECTED | Best verified solution across all 12 iterations |
| VIABLE | Passes all mandatory gates but scores lower than the selected solution |
| REJECTED | Fails correctness, regression, security, or hard constraint checks |
| SUPERSEDED | Replaced by a stronger refined version of the same approach |
| BLOCKED | Cannot complete testing because of a documented environment limit |

## 5. Mandatory Proof-of-Optimality Protocol

Complete these checks for the winning candidate:

1. Identify the exact files, lines, and functions that cause the bug.
2. Show the failing baseline test output before the fix.
3. Show the passing test output after the fix.
4. Prove that the fix removes the root cause and not only the symptom.
5. Show side-by-side benchmark numbers against the baseline and against other candidates.
6. Show that all existing tests and all new regression tests pass.
7. Show that mutation tests kill injected faults on the repaired path.
8. List every trade-off, sibling site checked, and remaining risk.
9. Record the independent reviewer verdict that approves the selection.

## 6. Weighted Solution Scoring Matrix

Score every surviving candidate from 0 to 100 in each dimension:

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

Follow these scoring rules:

1. Base every score on recorded test outputs, diffs, or benchmark numbers.
2. Do not give full marks to an untested dimension.
3. If a candidate fails a mandatory correctness or security gate, mark it REJECTED regardless of total score.

## 7. Independent Multi-Agent Review System

When subagents are available, assign these six roles:

- **Agent A — Root-Cause Analyst:** Traces the failure, proves the root cause, and runs the sibling-bug sweep.
- **Agent B — Solution Architect:** Designs distinct candidates and refines the top two.
- **Agent C — Test and Benchmark Engineer:** Runs correctness, regression, mutation, and benchmark tests.
- **Agent D — Adversarial Breaker:** Attacks surviving candidates and challenges the leading choice.
- **Agent E — Maintainability and Guide Reviewer:** Checks diff clarity, rollback safety, and dry-runs `implementation-guide.md`.
- **Agent F — Optimization Orchestrator:** Controls the 12-iteration loop, tracks scores, and prevents bias.

NOTE: If subagents are unavailable, run these six roles as separate passes and state this limit in the final report.

## 8. Required Candidate Report Format

Record every candidate solution inside `bug-solution-report.md` using this format:

### CANDIDATE-[ID]: Descriptive Solution Title

- Status:
- Discovery iteration:
- Strategy category:
- Target files and functions:
- Root-cause mechanism:
- Sibling sites addressed:
- Key trade-offs:
- Correctness and edge-case results:
- Full regression and compatibility results:
- Benchmark comparison against baseline:
- Concurrency and fault-injection results:
- Security check results:
- Diff size, complexity, and rollback safety:
- Mutation test results:
- Adversarial review verdict:
- Weighted score breakdown:
- Reason for selection or rejection:

## 9. Mandatory Step-by-Step Implementation Guide (`implementation-guide.md`)

Write `implementation-guide.md` so any engineer can apply the fix accurately and understand the exact technical reason behind every single line change.

Include all seven sections below:

1. **Plain-Language Root Cause Summary:**
   - Explain what breaks, where it breaks, and why it breaks in clear technical steps.
   - Show the exact execution trace from input to failure.
2. **Pre-Implementation Checklist:**
   - State the required branch setup, environment prerequisites, and baseline failing command.
   - Show the exact failing output the engineer must see before editing any file.
3. **Complete Change Map Table:**
   - List every affected file, function name, line range, and action (`Remove`, `Replace`, or `Add`) in exact execution order.
4. **Ordered Step-by-Step Code Changes:**
   - Create one numbered step for each edit hunk.
   - In every step, include:
     - **Target Location:** Exact file path, function or class name, and line numbers.
     - **Lines to Remove (Before):** Exact current code block with surrounding context lines.
     - **Lines to Add (After):** Exact replacement code block.
     - **Why We Remove the Old Code:** Exact defect, edge case, or faulty assumption caused by the removed lines.
     - **Why We Replace It with the New Code:** Exact mechanism by which the new lines repair the root cause safely.
     - **Why Other Alternatives Were Rejected:** Short comparison explaining why simpler or alternate edits fail or score lower.
     - **Immediate Check:** Exact command to verify this step when applicable.
5. **Step-by-Step Regression Test Additions:**
   - Show the exact test file, where to add each new test, what each assertion protects, and the exact command to run it.
6. **Full Verification Checklist:**
   - Give the exact ordered commands for the repro test, full test suite, linter, type checker, and performance check.
   - Include the exact expected passing output and benchmark target for each command.
7. **Rollback Procedure:**
   - Give exact commands to revert the change safely if an unexpected issue occurs after deployment.

## 10. Required Outputs (Strictly 2 Outputs — Conversation Only)

Deliver ONLY these 2 outputs directly in the conversation (clearly delimited by filename) — NEVER save them to any folder or disk path automatically. After delivery, the user chooses whether and where to save them (only write them to disk if the user explicitly asks to save them to a specific location). Do not create extra files or subfolders:

1. **`bug-solution-report.md`** — Single consolidated Markdown report containing baseline metrics, root-cause proof, sibling-bug sweep, all 12 iteration summaries, all candidate reports, benchmark tables, mutation results, weighted scores, and final verification logs (feeds into `/repokit-verify`).
2. **`implementation-guide.md`** — Complete, dry-run-verified human step-by-step implementation guide following Section 9 (feeds directly into `/repokit-apply`).

## 11. Strict Completion Gate

Do not finish until all conditions are true:

1. All active iterations (`3` in Default Mode, `12` in Deep Mode, or custom `N`) are complete (unless emitting an explicit chunk checkpoint).
2. The winning candidate passed all correctness, regression, security, and benchmark gates.
3. `implementation-guide.md` includes every line removal, replacement, and technical reason.
4. `implementation-guide.md` passed a clean dry run on a fresh copy of the repository (e.g., via `node scripts/isolate-repo.mjs create --slot dry-run`).
5. `bug-solution-report.md` passes `node scripts/validate-outputs.mjs --type bug-report --depth <default|deep>` (or `--iterations N`).
6. Strictly 2 outputs (`bug-solution-report.md` and `implementation-guide.md`) are delivered in the conversation only (no output files written to disk without explicit user request), and all temporary test files and disposable copies are removed.
7. The production repository is unchanged, verified via `node scripts/isolate-repo.mjs verify-clean` and `cleanup`.

Start with Bug Intake and Baseline, then run the active optimization iterations (`3` by default, or `12` in Deep Mode).

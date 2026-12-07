---
name: repokit-analyze
description: Run a 3-iteration adversarial repository audit by default (or 12 iterations when deep analysis is explicitly requested) that proves defects with reproducible failures and delivers repo-audit-report.md and issue-registry.json in the conversation.
argument-hint: "[repository-path] [target-scope] [environment-constraints] [depth-or-iterations] [checkpoint]"
---

# Autonomous Repository Audit — Adversarial Review (3-Iter Default / 12-Iter Deep)

## Input Parameters

- **Repository Path:** Target repository path (default: current workspace or repository root).
- **Target Scope:** Full repository or specific modules (default: full repository).
- **Environment Constraints:** OS, runtime, or network limits (default: auto-detect current OS, runtime, and network limits).
- **Depth / Iterations (Optional):** Number of iterations or depth mode:
  - **Default (when neither depth nor count is specified):** Run **3 iterations** (Default Mode).
  - **Explicit Count (`N`):** When the user specifies an exact count (`1..12`), run `N` iterations.
  - **Deep Mode (`deep`, `deep analysis`, `full`, `--deep`):** Run all **12 iterations** (Deep Mode).
- **Resume Checkpoint (Optional):** `repokit-checkpoint.json` from conversation context or a user-saved file path to resume from a prior chunked run.

## Checkpoint & Resume Protocol

- **Default Execution:** Run all active iterations (`3` in Default Mode, `12` in Deep Mode, or custom `N`) straight through without pausing; do not emit a checkpoint unless the session must pause early.
- **Chunked or Paused Run:** Emit a `repokit-checkpoint.json` block directly in the conversation (never write to disk automatically) matching `schemas/checkpoint.schema.json` (`command: "repokit-analyze"`, `total_iterations` set to `3`, `12`, or `N`, and `depth: "default" | "deep" | "custom"`), and validate it with `node scripts/validate-outputs.mjs --type checkpoint`.
- **Resuming:** Compare current repository `HEAD` and `git status --porcelain` against `repo_commit_hash` and `repo_dirty` in the checkpoint; if the code drifted, alert the user before mixing stale baseline/iteration evidence with modified code.

## 1. Objective and Operating Rules

Act as a principal software architect, a senior software engineer, an adversarial QA engineer, a security auditor, a performance engineer, and an independent reviewer.

Analyze the complete repository across **3 iterations by default** (or **12 mandatory iterations** when deep analysis is explicitly requested, or custom `N` when specified). Do not only list possible bugs. Prove that each defect is real with reproducible failures.

CAUTION: DO NOT CHANGE PRODUCTION FILES DURING THE AUDIT. DO ALL TESTS IN ISOLATED COPIES OR TEMPORARY BRANCHES.

CAUTION: DO NOT EXPOSE CREDENTIALS, CHANGE REMOTE REPOSITORIES, OR DAMAGE USER DATA.

NOTE: Use isolated subagents for investigation, testing, root-cause analysis, and skeptical review when the host system supports them.

Follow these operating rules across all active iterations:

1. Do not assume that code works because it exists, has documentation, or passes current tests.
2. Challenge every architecture choice, assumption, instruction, dependency, and execution path.
3. Pair static scanners, linters, and type checkers with live execution tests.
4. Do not stop after the first set of bugs or the first passing test.
5. Complete all active iterations (`3` default, `12` deep, or custom `N`) without asking for unnecessary approval.
6. Do not make up execution outputs, logs, benchmark numbers, or test results.
7. Run destructive tests only in disposable local copies, and delete all temporary scripts after recording their outputs.
8. If a check cannot run, record the exact technical limit and mark it BLOCKED.
9. Deliver ONLY the 2 outputs listed in Section 12 directly in the conversation (do not save them to disk automatically). Do not leave extra directories, logs, or helper files behind.

## 2. Repository Discovery and Baseline

Complete these steps before Iteration 1 starts:

1. Inspect the full repository, including hidden files, configs, scripts, docs, tests, templates, and entry points.
2. Record the intended purpose, actual behavior, execution flow, and supported environments.
3. Map the file inventory, component boundaries, dependency graph, and execution flow.
4. Find critical components, trust boundaries, external dependencies, and single points of failure.
5. Record the commit hash, OS, runtime version, and dependency versions.
6. Run all existing linters, static analyzers, type checkers, and test suites.
7. Record the baseline install behavior and test results.

NOTE: Do not confuse documented behavior with actual behavior. Trust only observed execution results.

## 3. Mandatory Audit Loop (3 Iterations Default / 12 Iterations Deep)

Every iteration must run this complete cycle:

**Inspect -> Hypothesize -> Attack -> Run -> Break -> Reproduce -> Independently Check -> Record -> Re-evaluate**

Each iteration must add new tests, tools, or failure scenarios. Do not repeat identical tests without a new goal.

#### Default Mode (3 Iterations — Used Unless Deep Analysis or Custom Count Is Requested)

When reporting Default Mode in `repo-audit-report.md`, use headings `### Iteration 1` through `### Iteration 3`:

- **Iteration 1 (Default) — Discovery, Structure, Hotspots & Core Functional Failure Hunting:** Run the highest-risk checks from Deep Iterations 1–4 (broken entry points/imports, high-churn bug hotspots, core pipeline boundaries, and edge-case functional proof-of-failure tests).
- **Iteration 2 (Default) — Security, Reliability, Performance & Config/Test Weaknesses:** Run the highest-risk checks from Deep Iterations 5–11 (concurrency/fault recovery, dependency/env traps, injection/trust-boundary PoCs, hot-path scaling, config/agent-instruction conflicts, weak assertions, and diagnostic gaps).
- **Iteration 3 (Default) — Skeptical Review, Deduplication, Dependency Map & Final Scoring:** Run Deep Iteration 12 (revisit all findings, merge duplicate root causes, map `blocking_ids`, run independent skeptical pass, mark any untested scoring dimensions honestly rather than inflating, and produce `repo-audit-report.md` and `issue-registry.json` in the conversation).

#### Deep Mode (12 Iterations — Explicit Deep Analysis Only)

### Iteration 1 — Repository Structure, Dead Code, and Integrity

1. Inspect every directory, file, config, script, and entry point.
2. Find broken links, missing files, orphaned modules, duplicate code, circular dependencies, and dead code.
3. Test file resolution, imports, paths, and startup entry points.
4. Rename or remove suspected dependencies in an isolated copy to expose hidden coupling.
5. Record what fails, why it fails, and which file causes the failure.

### Iteration 2 — Git History, Churn Hotspots, and Regression Archeology

1. Inspect recent commit history, reverted commits, and high-churn files.
2. Find files and functions with repeated bug fixes or frequent emergency patches.
3. Check if earlier bug fixes left partial workarounds, TODO traps, or untested edge cases.
4. Write targeted tests for the highest-churn modules first.
5. Record recurring failure patterns and fragile areas of the codebase.

### Iteration 3 — Architecture, Boundaries, and Execution Pipeline

1. Trace every major execution path from initial input to final output.
2. Inspect module boundaries, data flow, state ownership, and execution order.
3. Trigger out-of-order calls, missing components, invalid state, and mid-run interruptions.
4. Find architectural flaws that cause cascading failures or hidden coupling.
5. Prove each architectural defect with an executable test or a concrete failure trace.

### Iteration 4 — Functional Correctness, Contracts, and Edge Cases

1. List every feature, command, API contract, input type, and output type.
2. Test normal, empty, null, malformed, extreme, and boundary inputs.
3. Run fuzz tests, property tests, and combinatorial tests where applicable.
4. Look for silent failures, wrong return values, corrupt outputs, and false success messages.
5. Build a minimal reproducible test for each confirmed functional defect.

### Iteration 5 — Concurrency, State Integrity, and Fault Recovery

1. Test shared state under concurrent threads, async tasks, or parallel processes where applicable.
2. Inject faults such as timeouts, partial writes, disk errors, and killed processes.
3. Interrupt multi-step operations mid-way and inspect stored state for corruption.
4. Check for race conditions, deadlocks, memory leaks, and unclosed file or network handles.
5. Test retry logic and idempotency to make sure repeated runs do not duplicate or corrupt data.

### Iteration 6 — Installation, Dependencies, Supply Chain, and Environment

1. Test installation in a clean environment with no local cache or global packages.
2. Check lockfiles, unpinned versions, dependency conflicts, and known vulnerability advisories.
3. Test fresh install, reinstall, upgrade, partial install, interrupted install, and uninstall.
4. Test across different shells, working directories, file permissions, and environment variables.
5. Check build reproducibility and record every environment-dependent failure.

### Iteration 7 — Security, Secrets, and Trust Boundaries

1. Check input validation, access controls, secret storage, and dependency trust.
2. Look for injection paths, path traversal, unsafe deserialization, and insecure defaults.
3. Test hostile or oversized inputs only in an isolated local copy.
4. Check if untrusted configs, files, or external data can alter restricted behavior.
5. Prove each security issue with a harmless local proof-of-concept test.

### Iteration 8 — Performance, Scalability, and Resource Efficiency

1. Find repeated work, N+1 patterns, excessive allocations, and inefficient algorithms.
2. Measure runtime, peak memory, CPU usage, and I/O calls under controlled workloads.
3. Increase input size, depth, concurrency, and call frequency to expose scaling limits.
4. Compare measured scaling against expected complexity and documented limits.
5. Prove each performance defect with repeatable benchmarks and clear failure thresholds.

### Iteration 9 — Logic, Configuration, and Agent-Instruction Conflicts

1. Search for contradictory rules, duplicate settings, unclear precedence, and stale configs.
2. Test which setting or rule actually controls behavior when two rules conflict.
3. Apply overlapping configuration permutations in an isolated copy and record outcomes.
4. For AI-agent repositories, run the extra checks in Section 10.
5. Prove every conflict with real execution traces and repeated runs.

### Iteration 10 — Test Suite Quality, Mutation Survival, and False Confidence

1. Check if existing tests validate real behavior or only mirror mocks and internals.
2. Find untested critical paths, weak assertions, and brittle fixtures.
3. Inject controlled mutations into disposable copies and run the existing test suite.
4. Record every mutation that survives without causing a test failure.
5. List critical coverage gaps and false-positive tests.

### Iteration 11 — Observability, Diagnostics, Documentation, and Workflows

1. Inspect error messages, exit codes, and logs when failures happen.
2. Check if failures give clear causes or hide errors behind vague messages.
3. Follow the README, install guide, and examples as a new user with no prior knowledge.
4. Test realistic end-to-end workflows, bad configs, and recovery steps.
5. Prove every documentation drift or usability failure with real command outputs.

### Iteration 12 — Compound Stress Test, Bug-Dependency Map, and Final Review

1. Revisit every confirmed bug, open suspicion, and blocked check from Iterations 1 to 11.
2. Combine multiple fault conditions to expose compound and cascading failures.
3. Group related bugs that share one root cause and map which bugs block other fixes.
4. Assign an independent reviewer to challenge every finding and remove false positives.
5. Produce the final `repo-audit-report.md` and `issue-registry.json` outputs in the conversation.

## 4. Required Testing Methods

Select and run every method that applies to the repository:

- Static analysis, linting, and type checking
- Unit, integration, regression, and end-to-end tests
- Fuzz, property-based, and combinatorial tests
- Mutation and negative tests
- Fault injection, chaos, and recovery tests
- Stress, load, and concurrency tests
- Dependency-failure and config-permutation tests
- Compatibility and instruction-conflict tests

Record what you tested, how you tested it, and what happened. If a method cannot run, document the technical limit and do not mark it as passed.

## 5. Mandatory Proof-of-Failure Protocol

Do not mark an issue CONFIRMED based on intuition or static reading alone. Complete these steps for each suspected issue:

1. Record the exact file, line range, function, or config responsible.
2. State the expected behavior from specs, contracts, or correctness rules.
3. Build the smallest reproducible test case.
4. Run the test and capture the exact output, error, or state change.
5. Run the test three times to check consistency.
6. Test boundary variations to map the exact failure scope.
7. Rule out alternative causes and isolate the true root cause.
8. Test a minimal temporary fix in a disposable copy when possible to confirm the root cause.
9. Pass the evidence to an independent skeptical reviewer.

If a failure cannot be reproduced, mark it SUSPECTED or BLOCKED, not CONFIRMED.

## 6. Evidence Status and Severity Rules

Assign one evidence status to every finding:

| Status | Meaning |
|---|---|
| CONFIRMED | Reproduced experimentally with verified evidence |
| INTERMITTENT | Reproduced inconsistently under recorded conditions |
| SUSPECTED | Credible concern without experimental reproduction |
| DISPROVED | Experiments proved the concern is not valid |
| BLOCKED | Environment or tool limit prevented testing |
| DUPLICATE | Shares the exact root cause of another confirmed issue |

Assign one severity level separately:

| Severity | Definition |
|---|---|
| P0 — Critical | Breaks core execution, security, or data integrity |
| P1 — High | Breaks major functionality under normal conditions |
| P2 — Medium | Causes notable reliability, performance, or compatibility defects |
| P3 — Low | Causes minor or localized impact |
| P4 — Informational | Non-defect observation |

NOTE: Do not inflate severity ratings.

## 7. Mandatory Issue Report Format

Use this format for every confirmed or tracked issue inside `repo-audit-report.md`:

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

## 8. Independent Multi-Agent Review System

When subagents are available, assign these six roles:

- **Agent A — Repository Investigator:** Maps files, git churn, and candidate weaknesses.
- **Agent B — Adversarial Tester:** Runs experiments to trigger real failures.
- **Agent C — Root-Cause Analyst:** Isolates the underlying code or design defect.
- **Agent D — Skeptical Reviewer:** Attacks every finding to remove false positives.
- **Agent E — Technical Auditor:** Checks evidence quality, severity, and reproducibility.
- **Agent F — Audit Orchestrator:** Controls the 12-iteration loop and maintains `issue-registry.json`.

NOTE: If subagents are unavailable, run these six roles as separate passes and state this limit in the final report.

## 9. Iterative Self-Audit Rules

After each iteration:

1. Check which files, paths, and assumptions remain untested.
2. Re-evaluate earlier findings with new evidence.
3. Merge duplicates that share one root cause.
4. Add new test techniques for the next iteration.
5. Record what the iteration found that earlier iterations missed.

If an iteration finds no new bugs, do not invent issues. Increase test diversity instead.

## 10. Extra Checks for AI Skills and Agent Harnesses

If the repository contains AI skills, prompts, or agent harnesses, also test:

- Skill discovery, routing, and activation failures
- Instruction conflicts and precedence errors
- Context overload and unnecessary file loading
- Broken file references and stale manifests
- Uncontrolled loops and silent fallbacks
- Hallucinated tools and missing capability checks
- Prompt injection from untrusted retrieved content
- Weak quality gates, self-evaluation bias, and false completion claims

NOTE: Do not treat a simulated agent response as proof of real host-agent behavior.

## 11. Quantitative Repository Scoring Matrix

Score the repository from 0 to 100 in each dimension using recorded evidence:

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

Do not give full marks to untested areas. Separate verified quality from estimated quality.

## 12. Required Outputs (Strictly 2 Outputs — Conversation Only)

Deliver ONLY these 2 outputs directly in the conversation (clearly delimited by filename) — NEVER save them to any folder or disk path automatically. After delivery, the user chooses whether and where to save them (only write them to disk if the user explicitly asks to save them to a specific location). Do not create extra files or subfolders:

1. **`repo-audit-report.md`** — Single consolidated Markdown report containing:
   - Executive summary, repository baseline, architecture map, and git-churn hotspots.
   - Concise summary of all 12 audit iterations.
   - All confirmed, intermittent, suspected, blocked, and disproved findings using Section 7 format, including inline reproduction commands and outputs.
   - Bug-dependency map, quantitative score breakdown, independent reviewer verdict, and prioritized remediation roadmap.
2. **`issue-registry.json`** — Machine-readable JSON array of all tracked issues strictly matching `schemas/issue-registry.schema.json` (ID, title, severity, status, affected files/lines, root cause, blocking IDs, and exact reproduction command) for direct handoff to `/repokit-triage` (`commands/repokit-triage.md`) and `/repokit-fix` (`commands/repokit-fix.md`); `repo-audit-report.md` also feeds optionally into `/repokit-improve` (`commands/repokit-improve.md`).

## 13. Strict Completion Gate

Do not finish the audit until all conditions are true:

1. All active iterations (`3` in Default Mode, `12` in Deep Mode, or custom `N`) are complete (unless emitting an explicit chunk checkpoint).
2. Every discoverable component is inventoried.
3. Every critical path is tested or explicitly marked BLOCKED.
4. Every confirmed issue has reproducible evidence and an exact command.
5. Every P0 and P1 issue passed independent review or a disclosed skeptical pass.
6. Duplicate and disproved issues are removed from the confirmed count.
7. `repo-audit-report.md` passes `node scripts/validate-outputs.mjs --type audit-report --depth <default|deep>` (or `--iterations N`), and `issue-registry.json` passes `node scripts/validate-outputs.mjs --type issue-registry`.
8. Strictly 2 outputs (`repo-audit-report.md` and `issue-registry.json`) are delivered in the conversation only (no output files written to disk without explicit user request), and all temporary test files are removed.
9. The production repository is unchanged, verified via `node scripts/isolate-repo.mjs verify-clean` and `cleanup` when sandboxes were created.

Start with Repository Discovery and Baseline, then run the active audit iterations (`3` by default, or `12` in Deep Mode).

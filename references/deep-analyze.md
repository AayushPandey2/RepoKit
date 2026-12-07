# Deep Mode Protocol — `/repokit-analyze` (12 Iterations)

Load this file only when deep analysis is requested for `/repokit-analyze`.

## Multi-Agent Roles (Deep Mode)

When the host supports subagents, assign these 6 roles and return a `<= 500`-token summary per role. Run mechanical discovery and test sweeps on a fast model when supported:
- **Agent A — Repository Investigator:** Maps files, git churn, and candidate weak spots.
- **Agent B — Adversarial Tester:** Runs experiments via `isolate-repo.mjs run-log` to trigger failures.
- **Agent C — Root-Cause Analyst:** Isolates the underlying code or design defect.
- **Agent D — Skeptical Reviewer:** Challenges every finding to remove false positives.
- **Agent E — Technical Auditor:** Checks evidence quality, severity, and reproducibility.
- **Agent F — Audit Orchestrator:** Controls the 12-iteration loop and builds `issue-registry.json`.

If subagents are not available, run in 4-iteration chunks (`1-4`, `5-8`, `9-12`) across fresh chats using `checkpoint-protocol.md`, or run each role as a separate pass and state this limit.

## Mandatory 12-Iteration Deep Audit Loop

Cycle: **Inspect -> Hypothesize -> Attack -> Run -> Break -> Reproduce -> Independently Check -> Record -> Re-evaluate**

Each iteration must add new tests, tools, or failure scenarios. Do not repeat identical tests without a new goal.

### Iteration 1 — Repository Structure, Dead Code, and Integrity

1. Inspect every directory, file, config, script, and entry point.
2. Find broken links, missing files, orphaned modules, duplicate code, circular dependencies, and dead code.
3. Test file resolution, imports, paths, and startup entry points.
4. Rename or remove suspected dependencies in an isolated copy to expose hidden coupling.
5. Record what fails, why it fails, and which file causes the failure.

### Iteration 2 — Git History, Churn Hotspots, and Regression Archeology

1. Inspect recent commit history, reverted commits, and high-churn files.
2. Find files and functions with repeated bug fixes or emergency patches.
3. Check if earlier fixes left partial workarounds, TODO traps, or untested edge cases.
4. Write targeted tests for the highest-churn modules first.
5. Record recurring failure patterns and fragile areas.

### Iteration 3 — Architecture, Boundaries, and Execution Pipeline

1. Trace every major execution path from initial input to final output.
2. Inspect module boundaries, data flow, state ownership, and execution order.
3. Trigger out-of-order calls, missing components, invalid state, and mid-run interruptions.
4. Find architectural flaws that cause cascading failures or hidden coupling.
5. Prove each architectural defect with an executable test or concrete failure trace.

### Iteration 4 — Functional Correctness, Contracts, and Edge Cases

1. List every feature, command, API contract, input type, and output type.
2. Test normal, empty, null, malformed, extreme, and boundary inputs.
3. Run fuzz, property, and combinatorial tests where applicable.
4. Check for silent failures, wrong return values, corrupt outputs, and false success messages.
5. Build a minimal reproducible test for each confirmed functional defect.

### Iteration 5 — Concurrency, State Integrity, and Fault Recovery

1. Test shared state under concurrent threads, async tasks, or parallel processes.
2. Inject faults such as timeouts, partial writes, disk errors, and killed processes.
3. Interrupt multi-step operations mid-way and inspect stored state for corruption.
4. Check for race conditions, deadlocks, memory leaks, and unclosed handles.
5. Test retry logic and idempotency so repeated runs do not duplicate or corrupt data.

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
2. Test which setting or rule controls behavior when two rules conflict.
3. Apply overlapping configuration permutations in an isolated copy and record outcomes.
4. For AI-agent repositories, run the extra checks in the AI-Skill section below.
5. Prove every conflict with real execution traces and repeated runs.

### Iteration 10 — Test Suite Quality, Mutation Survival, and False Confidence

1. Check if existing tests validate real behavior or mirror mocks and internals.
2. Find untested critical paths, weak assertions, and brittle fixtures.
3. Inject controlled mutations into disposable copies and run the test suite.
4. Record every mutation that survives without causing a test failure.
5. List critical coverage gaps and false-positive tests.

### Iteration 11 — Observability, Diagnostics, Documentation, and Workflows

1. Inspect error messages, exit codes, and logs when failures happen.
2. Check if failures give clear causes or hide errors behind vague messages.
3. Follow the README, install guide, and examples as a new user.
4. Test realistic end-to-end workflows, bad configs, and recovery steps.
5. Prove every documentation drift or usability failure with real command outputs.

### Iteration 12 — Compound Stress Test, Bug-Dependency Map, and Final Review

1. Revisit every confirmed bug, open suspicion, and blocked check from Iterations 1 to 11.
2. Combine fault conditions to expose compound and cascading failures.
3. Group related bugs that share one root cause and map which bugs block other fixes.
4. Challenge every finding in a skeptical review to remove false positives.
5. Produce concise `repo-audit-report.md` and `issue-registry.json` outputs in the conversation.

## Required Testing Methods

Run every method that applies: static analysis/linting/typing, unit/integration/E2E tests, fuzz/property/combinatorial tests, mutation/negative tests, fault/chaos/recovery tests, stress/load/concurrency tests, dependency/config-permutation tests, and instruction-conflict tests. Record limits and mark unrunnable methods `BLOCKED`.

## Mandatory Proof-of-Failure Protocol

Do not mark an issue `CONFIRMED` from static reading alone. Complete these steps:
1. Record the exact file, line range, function, or config responsible.
2. State expected behavior from specs or contracts.
3. Build the smallest reproducible test case.
4. Run the test and capture the exact output or state change.
5. Run the test three times to confirm consistency.
6. Test boundary variations to map failure scope.
7. Rule out alternative causes and isolate the true root cause.
8. Test a temporary fix in a disposable copy when possible.
9. Pass the evidence to an independent skeptical review.

## Extra Checks for AI Skills and Agent Harnesses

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

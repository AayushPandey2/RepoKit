# Deep Mode Protocol — `/repokit-fix` (12 Iterations)

Load this file only when deep analysis is requested for `/repokit-fix`.

## Multi-Agent Roles (Deep Mode)

When the host supports subagents, assign these 6 roles and return a `<= 500`-token summary per role. Run mechanical test suites and benchmarks on a fast model when supported:
- **Agent A — Root-Cause Analyst:** Traces the failure, proves the root cause, and sweeps sibling sites.
- **Agent B — Solution Architect:** Designs distinct candidates and refines the top two.
- **Agent C — Test and Benchmark Engineer:** Runs correctness, regression, mutation, and benchmark checks via `isolate-repo.mjs run-log`.
- **Agent D — Adversarial Breaker:** Attacks surviving candidates and challenges the leading choice.
- **Agent E — Maintainability and Guide Reviewer:** Checks diff clarity, rollback safety, and dry-runs `implementation-guide.md`.
- **Agent F — Optimization Orchestrator:** Controls the 12-iteration loop, tracks scores, and prevents bias.

If subagents are not available, run in 4-iteration chunks (`1-4`, `5-8`, `9-12`) across fresh chats using `checkpoint-protocol.md`, or run each role as a separate pass and state this limit.

## Mandatory 12-Iteration Deep Optimization Loop

Cycle: **Examine -> Hypothesize -> Design -> Apply in Isolation -> Test -> Measure -> Attack -> Compare -> Record -> Refine**

Each iteration must add new tests, metrics, or challenges. Do not repeat identical tests without a new goal.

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
6. Apply each surviving candidate to its own isolated slot (`create --slot cand-N`).

### Iteration 4 — Functional Correctness and Edge-Case Testing

1. Run the minimal bug test against every surviving candidate.
2. Add tests for empty, null, malformed, boundary, and extreme inputs.
3. Run property and combinatorial tests where applicable.
4. Check for silent errors, wrong return values, corrupt state, and unclear logs.
5. Mark any candidate that fails a correctness check as `REJECTED`.

### Iteration 5 — Regression, Compatibility, and Migration Safety

1. Run the full test suite and integration tests on every surviving candidate.
2. Inspect public APIs, CLI flags, return types, error formats, and config schemas.
3. Check backward compatibility with existing stored data, caches, or user configs.
4. Check downstream callers, plugins, and scripts for hidden coupling.
5. Mark any candidate that breaks compatibility without approval as `REJECTED` or refine it.

### Iteration 6 — Performance, Memory, and Complexity Benchmarking

1. Build a repeatable benchmark for the affected code path.
2. Measure runtime, peak memory, allocations, and I/O calls for the baseline.
3. Run the same benchmark on every surviving candidate under small, medium, and large workloads.
4. Test worst-case inputs and tight loops to expose scaling bottlenecks.
5. Compare time complexity and space complexity across all candidates.
6. Record exact numbers and percentage changes against the baseline.

### Iteration 7 — Concurrency, Failure Recovery, and Reliability

1. Test surviving candidates under concurrent threads, async tasks, or parallel processes.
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

1. Measure diff size, changed file count, and cyclomatic complexity for each candidate.
2. Check code style, typing rules, and repository conventions.
3. Remove dead code, redundant branches, and redundant abstractions.
4. Check that logs, metrics, or error messages make future failures easy to diagnose.
5. Check how cleanly each candidate can be reverted if a production issue happens.
6. Narrow the set to the top two candidates and re-run correctness, regression, and benchmark checks.

### Iteration 10 — Adversarial Challenge and Mutation Testing

1. Assign an independent reviewer pass to attack the top two candidates.
2. Build new inputs or call sequences that try to break each top candidate.
3. Inject controlled mutations into the patched code in a disposable copy.
4. Run the new regression tests against each mutation to confirm that tests fail.
5. If a mutation survives, strengthen the regression tests and re-test.
6. Challenge the leading candidate and test whether the runner-up is stronger.

### Iteration 11 — Final Selection, Proof, and Clean Verification

1. Score all surviving candidates with the weighted scoring table.
2. Select the single winning candidate with the highest verified score and no open blockers.
3. Explain clearly why the winning candidate beats every other candidate.
4. Apply the winning candidate and its regression tests to a clean working copy.
5. Run the full test suite, linters, type checks, and final benchmarks from scratch.
6. Record the final proof, exact diff, and summary logs for `bug-solution-report.md`.

### Iteration 12 — Human-Ready Implementation Guide Creation and Dry Run

1. Draft `implementation-guide.md` following the 7-section template in `report-templates.md`.
2. Include every affected file, exact line range, Before code, After code, and technical reasons.
3. Follow `implementation-guide.md` literally on a fresh disposable copy (`create --slot dry-run`).
4. Confirm that every step, line reference, edit, and verification command passes without error.
5. Fix any unclear step or mismatched line reference, delete sandboxes, and deliver both outputs in the conversation.

## Mandatory Proof-of-Optimality Protocol

Complete all 9 checks for the winning candidate:
1. Identify the exact files, lines, and functions that cause the bug.
2. Show the failing baseline excerpt before the fix (`<= 10` lines).
3. Show the passing test excerpt after the fix (`<= 10` lines).
4. Prove the fix removes the root cause, not only the symptom.
5. Show side-by-side benchmark numbers against baseline and other candidates.
6. Show all existing tests and new regression tests pass.
7. Show mutation tests kill injected faults on the repaired path.
8. List trade-offs, sibling sites checked, and remaining risks.
9. Record the independent reviewer verdict approving the selection.

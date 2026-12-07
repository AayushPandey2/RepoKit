# Deep Mode Protocol — `/repokit-pr` (6 Iterations)

Load this file only when deep analysis is requested for `/repokit-pr`.

## Multi-Agent Roles (Deep Mode)

When the host supports subagents, assign separate roles and return a `<= 500`-token summary per role:
- **Diff & Blast-Radius Analyst** (use a fast model for file/caller mapping).
- **Adversarial Tester & Mutation Engineer** (runs repros, faults, and diff mutations).
- **Security & Anti-Bloat Critic** (checks trust boundaries, deps, and complexity).
- **Skeptical Reviewer** (challenges findings and sets the merge verdict).

If subagents are not available, run each role as a separate pass or split into 3-iteration checkpoints.

## Mandatory 6-Iteration Deep PR Loop

Cycle: **Inspect Diff -> Hypothesize -> Attack -> Run in Isolation -> Reproduce -> Challenge -> Record**

### Iteration 1 — Diff Inventory, Blast Radius, and Hidden Coupling

1. List every changed, added, and deleted file, function, schema, config, and dependency.
2. Trace all callers, downstream consumers, and sibling sites touched by changed interfaces.
3. Find partial edits that alter one path while leaving twin sites inconsistent.

### Iteration 2 — Functional Correctness, Contracts, and Edge-Case Proof-of-Failure

1. Test normal, empty, null, malformed, boundary, and extreme inputs on modified paths.
2. Check for silent errors, wrong return values, off-by-one bugs, and broken error paths.
3. Build a minimal failing test (run 3 times) for each suspected functional defect.

### Iteration 3 — Concurrency, Fault Recovery, and Backward-Compatibility Safety

1. Test changed async flows, shared state, locks, retries, and idempotency under injected faults.
2. Check backward compatibility with existing APIs, CLI flags, stored data, caches, and configs.

### Iteration 4 — Security, Secrets, Dependency Diff, and Trust Boundaries

1. Check modified input handlers for injection, path traversal, unsafe parsing, and unsafe defaults.
2. Scan the diff for hardcoded secrets, broad permissions, or sensitive data in error logs.
3. Check added or upgraded dependencies for supply-chain, license, and unpinned-version risks.

### Iteration 5 — Performance Delta and Anti-Bloat Complexity Gate

1. Benchmark modified hot paths against the base ref (`create --slot pr-base`).
2. Measure added lines, new files, new dependencies, and complexity delta.
3. Flag **BLOAT** if the diff adds a minor-convenience dependency, a single-use abstraction, extra config knobs with a clear default, or duplicate helpers.

### Iteration 6 — Differential Mutation Check, Skeptical Review, and Merge Verdict

1. Inject controlled faults into changed lines inside `create --slot pr-mut` to confirm tests kill regressions.
2. Challenge every finding in a skeptical pass to remove false positives.
3. Assign `APPROVE`, `REQUEST_CHANGES`, or `BLOCK_MERGE` based strictly on confirmed evidence.

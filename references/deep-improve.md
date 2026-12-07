# Deep Mode Protocol — `/repokit-improve` (10 Iterations)

Load this file only when deep analysis is requested for `/repokit-improve`.

## Multi-Agent Roles (Deep Mode)

When the host supports subagents, assign these 5 roles and return a `<= 500`-token summary per role. Run profiling and benchmark sweeps on a fast model when supported:
- **Agent A — Profiler and Gap Analyst:** Measures baselines and finds real bottlenecks and friction.
- **Agent B — Proposal Architect:** Designs lean improvements, simplifications, and prototypes.
- **Agent C — Benchmark and Risk Engineer:** Runs performance, scaling, compatibility, and security checks via `isolate-repo.mjs run-log`.
- **Agent D — Anti-Bloat Critic:** Champions "Do Nothing" and "Simplify Instead" to block over-engineering.
- **Agent E — Improvement Orchestrator:** Controls the 10-iteration loop and enforces scoring gates.

If subagents are not available, run in 5-iteration or 4-iteration chunks across fresh chats using `checkpoint-protocol.md`, or run each role as a separate pass and state this limit.

## Mandatory 10-Iteration Deep Evaluation Loop

Cycle: **Profile -> Hypothesize -> Filter -> Prototype in Isolation -> Measure -> Stress-Test -> Attack -> Score -> Prune**

### Iteration 1 — Hot-Path Profiling and Waste Discovery

1. Profile the main user workflows and high-frequency execution paths.
2. Find wasted CPU cycles, redundant I/O, repeated parsing, excessive allocations, and slow startup paths.
3. Find dead code, over-engineered wrappers, and duplicate logic that slow development.
4. Record exact numeric measurements for every discovered hotspot.

### Iteration 2 — Real Friction and High-Impact Capability Gaps

1. Inspect error paths, CLI or API ergonomics, config pain points, and workflow bottlenecks.
2. Identify missing capabilities that unblock core users or remove manual workarounds.
3. Separate real evidence-backed needs from low-value wish-list ideas.
4. Link every gap to concrete files, execution traces, or workflow measurements.

### Iteration 3 — Candidate Proposal Generation

1. Generate proposals across four categories: Simplification/Deletion, Performance/Efficiency, Reliability/Ergonomics, and High-Value Features.
2. For each proposal, write a falsifiable hypothesis with a measurable target.
3. Define the exact failure condition that will reject the proposal.

### Iteration 4 — Anti-Bloat and Complexity-Budget Gate

1. Estimate added lines, new files, new branches, new config options, and new dependencies for each proposal.
2. Check whether the proposal increases cognitive load, API surface area, or module coupling.
3. Immediately mark a proposal `REJECTED — BLOAT` if it adds a minor-convenience dependency, a single-use abstraction layer, extra config knobs solvable with a safe default, or duplicate toolchain behavior.
4. Keep only lean, high-impact proposals for prototyping.

### Iteration 5 — Isolated Prototyping and Proof of Value

1. Build a minimal prototype patch for each surviving proposal in its own isolated slot (`create --slot prop-N`).
2. Run existing tests to confirm the prototype does not break core behavior.
3. Measure the exact change in code size, complexity, and workflow steps.
4. Reject any proposal whose prototype requires hacks or spreads across unrelated files.

### Iteration 6 — Performance, Memory, and Scaling Benchmark Gate

1. Run the exact baseline benchmarks on every surviving prototype.
2. Test under small, medium, and large workloads, plus worst-case input shapes.
3. Compare runtime, peak memory, startup time, bundle size, and I/O counts against baseline.
4. Mark a proposal `REJECTED — PERFORMANCE` if it slows hot paths or inflates memory without an approved trade-off.

### Iteration 7 — Compatibility, Security, and Maintenance Risk Audit

1. Check every prototype for breaking API changes, schema impacts, or upgrade friction.
2. Check whether the proposal widens the attack surface, adds untrusted input paths, or leaks sensitive data.
3. Test fault handling and edge cases on the prototype.
4. Estimate maintenance cost and test burden over the next 12 months.
5. Reject any proposal that introduces unmitigated security or stability risks.

### Iteration 8 — Adversarial "Do Nothing" and "Simplify Instead" Challenge

1. Assign an independent skeptical pass to argue against every surviving proposal.
2. Test **Option Zero (Do Nothing)** and **Option Minus (Delete or Simplify)** for each proposal.
3. Reject any proposal that does not decisively beat Option Zero and Option Minus with hard evidence.

### Iteration 9 — Value-to-Complexity Scoring and Priority Ordering

1. Score all surviving proposals with the weighted matrix (`< 70` overall must be `DEFERRED` or `REJECTED`).
2. Group approved proposals into Tier 1 (Quick Wins), Tier 2 (High-Impact Upgrades), and Tier 3 (Strategic Changes).
3. Map dependencies between proposals so they execute in a safe order.

### Iteration 10 — Final Proof Package and Rejection Log

1. Produce concise `improvement-roadmap.md` and `rejected-proposals.md` outputs in the conversation.
2. Verify all temporary sandboxes are deleted and the production repository is untouched.

## Mandatory Proof-of-Value Protocol

Do not approve any change unless all 7 proofs exist:
1. **Problem Proof:** Measured baseline data or trace showing the bottleneck or gap.
2. **Prototype Proof:** Working isolated implementation or patch.
3. **Performance Proof:** Side-by-side baseline vs prototype benchmark numbers.
4. **Complexity Proof:** Exact diff size, dependency delta, and complexity delta.
5. **Safety Proof:** Passing test suite, edge-case checks, and security review.
6. **Counterfactual Proof:** Explicit justification beating Option Zero and Option Minus.
7. **Rollback Proof:** Clear plan to revert or disable the change.

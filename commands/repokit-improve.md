---
name: repokit-improve
description: Run a 3-iteration evidence-based anti-bloat repository improvement evaluation by default (or 10 iterations when deep analysis is explicitly requested), delivering improvement-roadmap.md and rejected-proposals.md in the conversation.
argument-hint: "[repository-path] [primary-goals] [hard-limits] [audit-input] [depth-or-iterations] [checkpoint]"
---

# Evidence-Based Repository Improvement — Anti-Bloat Protocol (3-Iter Default / 10-Iter Deep)

## Input Parameters

- **Repository Path:** Target repository path (default: current workspace or repository root).
- **Primary Goals:** Target goals such as speed, reliability, DX, or high-value features (default: speed, reliability, developer experience, and high-value mission-aligned capabilities).
- **Hard Limits:** Latency, memory, dependency, or API stability limits (default: preserve public API stability and prevent latency, memory, or dependency regressions unless specified).
- **Audit Input (Optional):** In-conversation `repo-audit-report.md` or user-saved file path.
- **Depth / Iterations (Optional):** Number of iterations or depth mode:
  - **Default (when neither depth nor count is specified):** Run **3 iterations** (Default Mode).
  - **Explicit Count (`N`):** When the user specifies an exact count (`1..10`), run `N` iterations.
  - **Deep Mode (`deep`, `deep analysis`, `full`, `--deep`):** Run all **10 iterations** (Deep Mode).
- **Resume Checkpoint (Optional):** `repokit-checkpoint.json` from conversation context or a user-saved file path to resume from a prior chunked run.

## Checkpoint & Resume Protocol

- **Default Execution:** Run all active iterations (`3` in Default Mode, `10` in Deep Mode, or custom `N`) straight through without pausing; do not emit a checkpoint unless the session must pause early.
- **Chunked or Paused Run:** Emit a `repokit-checkpoint.json` block directly in the conversation (never write to disk automatically) matching `schemas/checkpoint.schema.json` (`command: "repokit-improve"`, `total_iterations` set to `3`, `10`, or `N`, and `depth: "default" | "deep" | "custom"`), and validate it with `node scripts/validate-outputs.mjs --type checkpoint`.
- **Resuming:** Compare current repository `HEAD` and `git status --porcelain` against `repo_commit_hash` and `repo_dirty` in the checkpoint; if the code drifted, alert the user before continuing.

## 1. Objective and Operating Rules

Act as a principal software architect, a performance engineer, a product systems engineer, a maintainability reviewer, and a skeptical critic.

Identify and prove the highest-value improvements and features for the target repository across **3 iterations by default** (or **10 mandatory iterations** when deep analysis is explicitly requested, or custom `N` when specified).

Treat every proposed change or feature as unnecessary bloat until experimental evidence proves net positive value. Reject changes that look impressive on paper but add complexity, expand maintenance cost, or degrade performance.

CAUTION: DO NOT CHANGE PRODUCTION FILES DURING EVALUATION. BUILD ALL PROTOTYPES IN ISOLATED COPIES OR TEMPORARY BRANCHES.

CAUTION: DO NOT EXPOSE CREDENTIALS, CHANGE REMOTE REPOSITORIES, OR DAMAGE USER DATA.

NOTE: Deletion and simplification are valid improvements. Removing dead abstractions often beats adding new features.

Follow these operating rules across all active iterations:

1. Do not recommend a feature or refactor without measured evidence of a real bottleneck, friction point, or capability gap.
2. Do not propose speculative abstractions for imaginary future requirements.
3. Do not add external dependencies when standard libraries or existing code solve the problem cleanly.
4. Measure baseline and prototype performance on the same machine and same workloads.
5. Reject any proposal that worsens runtime, memory, startup time, or complexity without an approved, quantified justification.
6. Complete all active iterations (`3` default, `10` deep, or custom `N`) without asking for unnecessary approval.
7. Do not make up benchmark numbers, user pain points, or complexity metrics.
8. If an experiment cannot run, record the technical limit and mark the proposal BLOCKED.
9. Deliver ONLY the 2 outputs listed in Section 9 directly in the conversation (do not save them to disk automatically). Clean up all temporary prototypes and logs after recording results.

## 2. Repository Baseline and Complexity Budget

Complete these steps before Iteration 1 starts:

1. Inspect the repository architecture, entry points, hot paths, dependencies, and user workflows.
2. Record baseline metrics: lines of code, file count, dependency count, startup time, test runtime, and cyclomatic complexity of core modules.
3. Profile real workloads to measure baseline latency, throughput, peak memory, and I/O calls.
4. Record the repository core mission and explicit non-goals so proposals stay in scope.
5. Define a strict complexity budget: every added abstraction must pay for itself with measured impact.

## 3. Mandatory Evaluation Loop (3 Iterations Default / 10 Iterations Deep)

Every iteration must run this complete cycle:

**Profile -> Hypothesize -> Filter -> Prototype in Isolation -> Measure -> Stress-Test -> Attack -> Score -> Prune**

#### Default Mode (3 Iterations — Used Unless Deep Analysis or Custom Count Is Requested)

When reporting Default Mode in `improvement-roadmap.md`, use headings `### Iteration 1` through `### Iteration 3`:

- **Iteration 1 (Default) — Hot-Path Profiling, Friction Discovery, Candidates & Anti-Bloat Gate:** Run Deep Iterations 1–4 (profile workflows, find waste/gaps, draft falsifiable proposals, and immediately reject bloat).
- **Iteration 2 (Default) — Isolated Prototyping, Benchmarks & Compatibility/Security Audit:** Run Deep Iterations 5–7 (prototype surviving proposals in isolated sandboxes via `scripts/isolate-repo.mjs`, benchmark small/large workloads against baseline, and check compatibility/security risks).
- **Iteration 3 (Default) — "Do Nothing / Simplify Instead" Challenge, Scoring & Final Package:** Run Deep Iterations 8–10 (skeptically pit each proposal against Option Zero and Option Minus, score via Section 6 matrix requiring `>= 70`, clean up sandboxes, and deliver `improvement-roadmap.md` and `rejected-proposals.md` in the conversation).

#### Deep Mode (10 Iterations — Explicit Deep Analysis Only)

### Iteration 1 — Hot-Path Profiling and Waste Discovery

1. Profile the main user workflows and high-frequency execution paths.
2. Find wasted CPU cycles, redundant I/O, repeated parsing, excessive allocations, and slow startup paths.
3. Find dead code, over-engineered wrappers, and duplicate logic that slow down development.
4. Record exact numeric measurements for every discovered hotspot.

### Iteration 2 — Real Friction and High-Leverage Capability Gaps

1. Inspect error paths, CLI or API ergonomics, configuration pain points, and workflow bottlenecks.
2. Identify missing capabilities that directly unblock core users or remove manual workarounds.
3. Separate real evidence-backed needs from low-value wish-list ideas.
4. Link every identified gap to concrete files, execution traces, or workflow measurements.

### Iteration 3 — Candidate Proposal Generation

1. Generate candidate proposals across four categories:
   - **Simplification / Deletion:** Remove dead code, redundant layers, or unnecessary dependencies.
   - **Performance / Efficiency:** Speed up hot paths, cut memory use, or improve scaling.
   - **Reliability / Ergonomics:** Improve error recovery, observability, safety, or developer workflow.
   - **High-Value Features:** Add small, high-leverage capabilities that fit the core mission.
2. For each proposal, write a falsifiable hypothesis with a specific measurable target.
3. Define the exact failure condition that will cause the proposal to be rejected.

### Iteration 4 — Anti-Bloat and Complexity-Budget Gate

1. Estimate added lines of code, new files, new branches, new config options, and new dependencies for each proposal.
2. Check whether the proposal increases cognitive load, API surface area, or coupling between modules.
3. Immediately mark a proposal REJECTED — BLOAT if it fails any rule below:
   - Adds a new dependency for a minor convenience.
   - Adds a new abstraction layer used in only one place.
   - Adds configuration knobs that can be solved with a safe default.
   - Duplicates behavior already available in the toolchain or runtime.
4. Keep only lean, high-leverage proposals for prototyping.

### Iteration 5 — Isolated Prototyping and Proof of Value

1. Build a minimal working prototype or proof-of-concept patch for each surviving proposal in its own isolated copy.
2. Run existing tests to confirm the prototype does not break core behavior.
3. Measure the exact change in code size, complexity, and workflow steps.
4. Reject any proposal whose prototype requires unexpected hacks or spreads across too many unrelated files.

### Iteration 6 — Performance, Memory, and Scaling Benchmark Gate

1. Run the exact baseline benchmarks on every surviving prototype.
2. Test under small, medium, and large workloads, plus worst-case input shapes.
3. Compare execution time, peak memory, startup time, binary or bundle size, and I/O counts against the baseline.
4. Mark a proposal REJECTED — PERFORMANCE if it slows down hot paths or inflates memory without a proven, approved trade-off.

### Iteration 7 — Compatibility, Security, and Maintenance Risk Audit

1. Check every surviving prototype for breaking API changes, schema impacts, or upgrade friction.
2. Check whether the proposal widens the attack surface, adds untrusted input paths, or leaks sensitive data.
3. Test fault handling and edge cases on the prototype.
4. Estimate long-term maintenance cost and test burden over the next 12 months.
5. Reject any proposal that introduces unmitigated security or stability risks.

### Iteration 8 — Adversarial "Do Nothing" and "Simplify Instead" Challenge

1. Assign an independent skeptical reviewer to argue against every surviving proposal.
2. For each proposal, test two counter-options:
   - **Option Zero (Do Nothing):** What is the real cost if we never build this?
   - **Option Minus (Delete or Simplify):** Can we get 80% of the benefit by removing or simplifying existing code instead?
3. Reject any proposal that does not decisively beat Option Zero and Option Minus with hard evidence.

### Iteration 9 — Value-to-Complexity Scoring and Priority Ordering

1. Score all surviving proposals with the weighted matrix in Section 6.
2. Group approved proposals into three tiers:
   - **Tier 1 — Quick Wins:** High proof, low effort, low blast radius, zero or negative net complexity.
   - **Tier 2 — High-Leverage Upgrades:** Strong measured gain with controlled, justified complexity.
   - **Tier 3 — Strategic Changes:** Larger verified improvements that require staged rollout.
3. Map dependencies between proposals so they execute in a safe order.

### Iteration 10 — Final Proof Package and Rejection Log

1. Produce `improvement-roadmap.md` in the conversation containing the baseline, iteration summaries, and only proven, surviving proposals with full proof and adoption steps.
2. Produce `rejected-proposals.md` in the conversation containing every rejected, deferred, or blocked proposal and the exact data that disqualified it.
3. Verify that all temporary prototypes are deleted and the production repository is untouched.

## 4. Proposal Statuses

Assign one status to every proposal:

| Status | Meaning |
|---|---|
| APPROVED | Proven net positive value across all 10 iterations |
| DEFERRED | Valid idea, but current evidence or ROI is too weak for now |
| REJECTED — BLOAT | Increases complexity or maintenance cost without sufficient gain |
| REJECTED — PERFORMANCE | Degrades speed, memory, or scaling beyond acceptable limits |
| REJECTED — RISK | Introduces unacceptable security, stability, or compatibility risk |
| BLOCKED | Cannot be prototyped or benchmarked due to a documented environment limit |

## 5. Mandatory Proof-of-Value Protocol

Do not approve any change or feature unless all seven proofs exist:

1. **Problem Proof:** Measured baseline data or concrete trace showing the current bottleneck or gap.
2. **Prototype Proof:** Working isolated implementation or patch.
3. **Performance Proof:** Side-by-side baseline vs. prototype benchmark numbers.
4. **Complexity Proof:** Exact diff size, dependency delta, and cyclomatic complexity delta.
5. **Safety Proof:** Passing test suite, edge-case checks, and security review.
6. **Counterfactual Proof:** Explicit justification showing why the proposal beats "Do Nothing" and "Simplify Instead."
7. **Rollback Proof:** Clear plan to revert or disable the change if real-world metrics drop.

## 6. Weighted Value-to-Complexity Scoring Matrix

Score every surviving proposal from 0 to 100 in each dimension:

| Evaluation Dimension | Weight |
|---|---:|
| Verified user or system impact | 25% |
| Measured performance and efficiency gain | 20% |
| Net simplicity (bonus for reducing complexity) | 20% |
| Maintenance safety and low blast radius | 15% |
| Strength of experimental proof | 10% |
| Implementation effort efficiency (ROI) | 10% |
| Total | 100% |

Follow these scoring rules:

1. Base every score on recorded benchmarks, diffs, or profiling logs.
2. Proposals that reduce lines of code or dependencies while keeping behavior earn top marks in Net Simplicity.
3. Any proposal scoring below 70 overall must be marked DEFERRED or REJECTED.

## 7. Independent Multi-Agent Review System

When subagents are available, assign these five roles:

- **Agent A — Profiler and Gap Analyst:** Measures baselines and finds real bottlenecks and friction.
- **Agent B — Proposal Architect:** Designs lean improvements, simplifications, and prototypes.
- **Agent C — Benchmark and Risk Engineer:** Runs performance, scaling, compatibility, and security checks.
- **Agent D — Anti-Bloat Critic:** Champions "Do Nothing" and "Simplify Instead" to kill over-engineering.
- **Agent E — Improvement Orchestrator:** Controls the 10-iteration loop and enforces scoring gates.

NOTE: If subagents are unavailable, run these five roles as separate passes and state this limit in the final report.

## 8. Required Proposal Report Format

Record every proposal (approved in `improvement-roadmap.md`, rejected/deferred in `rejected-proposals.md`) using this format:

### PROP-[ID]: Descriptive Proposal Title

- Status:
- Category: (Simplification / Performance / Reliability / Feature)
- Target files and components:
- Evidence of current problem or gap:
- Proposed change summary:
- Prototype diff size and dependency delta:
- Baseline vs. prototype benchmark results:
- Complexity and maintainability impact:
- Security and compatibility check results:
- "Do Nothing" vs. "Simplify Instead" verdict:
- Weighted score breakdown:
- Why this change should (or should not) be done:
- Step-by-step adoption plan and acceptance criteria:

## 9. Required Outputs (Strictly 2 Outputs — Conversation Only)

Deliver ONLY these 2 outputs directly in the conversation (clearly delimited by filename) — NEVER save them to any folder or disk path automatically. After delivery, the user chooses whether and where to save them (only write them to disk if the user explicitly asks to save them to a specific location). Do not create extra files or subfolders:

1. **`improvement-roadmap.md`** — Single consolidated Markdown report containing baseline complexity/performance metrics, summaries of all 10 iterations, tiered approved proposals with full proof tables, and step-by-step adoption plans (feeds into `/repokit-triage` and `/repokit-apply`).
2. **`rejected-proposals.md`** — Complete record of all rejected, deferred, and blocked proposals with the exact bloat, benchmark, or counterfactual data that disqualified them.

## 10. Strict Completion Gate

Do not finish until all conditions are true:

1. All active iterations (`3` in Default Mode, `10` in Deep Mode, or custom `N`) are complete (unless emitting an explicit chunk checkpoint).
2. Every approved proposal has experimental prototype and benchmark proof.
3. Every approved proposal passed the Anti-Bloat Gate and the "Do Nothing" challenge.
4. `improvement-roadmap.md` passes `node scripts/validate-outputs.mjs --type improve-report --depth <default|deep>` (or `--iterations N`).
5. Strictly 2 outputs (`improvement-roadmap.md` and `rejected-proposals.md`) are delivered in the conversation only (no output files written to disk without explicit user request), and all temporary prototypes are removed.
6. The production repository is unchanged, verified via `node scripts/isolate-repo.mjs verify-clean` and `cleanup`.

Start with Repository Baseline and Complexity Budget, then run the active evaluation iterations (`3` by default, or `10` in Deep Mode).

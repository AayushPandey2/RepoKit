<div align="center">

# RepoKit

Repository audits, reviews, benchmarks, and verification for coding agents.

[![Node.js](https://img.shields.io/badge/Node.js-18%2B-417E38?style=flat-square&logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![Dependencies](https://img.shields.io/badge/dependencies-0-64748B?style=flat-square)](package.json)
[![Commands](https://img.shields.io/badge/commands-10-2563EB?style=flat-square)](#command-reference)
[![License](https://img.shields.io/badge/license-MIT-64748B?style=flat-square)](package.json)
[![Stars](https://img.shields.io/github/stars/AayushPandey2/RepoKit?style=flat-square&color=D97706)](https://github.com/AayushPandey2/RepoKit/stargazers)

<br>

[**Quick Start**](#quick-start) · [**Commands**](#command-reference) · [**Workflow**](#the-repository-engineering-loop) · [**Architecture**](#architecture) · [**Safety**](#safety-model)

<br>

| 10 | 00 | 02–03 | 06 |
| :---: | :---: | :---: | :---: |
| Engineering Commands | External Dependencies | Default Iterations¹ | Verification Gates |

<sub>¹ Applies to iterative commands. Request Deep Mode to use more iterations.</sub>

</div>

---

## What is RepoKit?

RepoKit gives coding agents procedures for audits, pull request reviews, fixes, and improvement proposals.
The agent reproduces failures, compares solutions, measures changes, and verifies results.
The agent runs experiments in temporary copies. RepoKit checks report formats before delivery.

## Why RepoKit?

| A common agent failure | The RepoKit approach |
| --- | --- |
| Lists plausible bugs from static code alone | Requires observed, reproducible failures for confirmed defects |
| Stops at the first patch that passes a test | Compares competing solutions, benchmarks and mutation tests |
| Recommends impressive but unnecessary features | Measures value against complexity and simpler alternatives |
| Reviews a PR with generic suggestions | Audits the actual diff and returns an evidence-backed merge verdict |
| Fixes issues in an arbitrary order | Builds dependency waves and batches related changes |
| Edits the working tree during investigation | Runs experiments in isolated temporary repositories |
| Assumes a successful patch means the bug is gone | Runs an independent, six-gate differential verification |
| Produces unstructured, difficult-to-reuse findings | Delivers named reports and validated handoff artifacts |

---

## Quick Start

### 1. Install RepoKit

**Requirements**

- Node.js 18 or later
- Git
- npm, for convenience scripts
- A coding agent with workspace and command execution access

```bash
git clone https://github.com/AayushPandey2/RepoKit.git
cd RepoKit
npm run skill:install:all
```

No `npm install` is required. RepoKit uses only Node.js built-in modules.

Prefer installing to the default agent discovery directory?

```bash
npm run skill:install
```

### 2. Check the Installation

```bash
npm run skill:doctor -- --target all
```

Open the repository you want to investigate in your coding agent.

Reload the agent if it has not discovered the newly installed skills.

### 3. Start an Audit

Enter this command in the agent conversation.

```text
/repokit-analyze
```

For a more exhaustive investigation:

```text
/repokit-analyze --deep
```

For a focused investigation with a custom iteration count:

```text
/repokit-analyze Audit the authentication module in 5 iterations.
```

The agent returns:

- `repo-audit-report.md`
- `issue-registry.json`

No production code is modified during the audit.

---

## Built for Multiple Agents

RepoKit uses standard Markdown skill definitions and YAML frontmatter rather than host-specific tool syntax.

Its installer supports five user-level discovery roots.

| Target | Discovery Directory | Typical Host |
| --- | --- | --- |
| `agents` | `~/.agents/skills` | Compatible cross-agent hosts |
| `claude` | `~/.claude/skills` | Claude Code |
| `codex` | `~/.codex/skills` | Codex CLI |
| `gemini` | `~/.gemini/skills` | Gemini CLI |
| `github` | `~/.github/skills` | Compatible GitHub Copilot environments |

The installer registers the central `repokit` skill and ten standalone command wrappers.

Exact discovery behavior and invocation syntax depend on the host. Hosts without slash-command support can invoke the skill by name using a natural-language request.

When independent subagents are available, RepoKit uses them for specialist investigation and skeptical review. Otherwise, the agent runs separate review passes and discloses that limitation.

<details>
<summary><strong>Advanced Installation and Maintenance</strong></summary>

<br>

| Operation | Command |
| --- | --- |
| Install to default discovery root | `npm run skill:install` |
| Install to all five roots | `npm run skill:install:all` |
| Preview installation | `npm run skill:dry-run` |
| Preview installation to all roots | `npm run skill:dry-run -- --target all` |
| Install to a single host | `npm run skill:install -- --target claude` |
| Install using copies instead of symlinks | `npm run skill:install -- --mode copy` |
| Check all installations | `npm run skill:doctor -- --target all` |
| Refresh the default installation | `npm run skill:update` |
| Remove the default installation | `npm run skill:uninstall` |
| Remove all installations | `npm run skill:uninstall -- --target all` |

### Installation Modes

| Mode | Behavior |
| --- | --- |
| `symlink` | Links installed skills to the local RepoKit checkout |
| `copy` | Creates independent copies of the skill files |

The default installation mode is `symlink`.

Keep the cloned RepoKit directory available when using symlinks. Use `copy` if your environment cannot create symlinks or you prefer independent installed copies.

### Updating RepoKit

To update an existing clone and refresh all installations:

```bash
git pull --ff-only
npm run skill:update -- --target all
```

The update command refreshes skills from the local checkout. It does not fetch new repository commits by itself.

Add `--mode copy` again when refreshing a copy-based installation.

### Direct CLI Usage

The underlying CLI is also available directly, without npm:

```bash
node scripts/cli.mjs install --target all
node scripts/cli.mjs doctor --target all
```

</details>

---

## The Repository Engineering Loop

Ten commands cover the repository engineering workflow.

Each stage can also run independently when its required inputs are available.

```mermaid
flowchart TD
    A["ANALYZE · Full repository"] --> T["TRIAGE · Dependency waves"]
    P["PR · Scoped diff review"] --> T
    A --> I["IMPROVE · Prove net value"]
    I -. "Optional roadmap" .-> T
    T --> F["FIX · Compare candidates"]
    F --> G{"Explicit approval to apply"}
    I --> G
    G -->|Apply| W["APPLY · Dedicated local branch"]
    G -->|Do not apply| R["Keep reports for review"]
    W -->|Checks pass| V["VERIFY · Six-gate re-audit"]
    W -->|Checks fail| B["Automatic rollback"]
    V -->|Verified fixed| D["Verified local change"]
    V -->|Partial or reopened| T
    V -->|Blocked| E["Record environment limits"]
```

> [!NOTE]
> The arrows show supported handoffs, not automatic execution. RepoKit runs one command at a time unless you explicitly request a multi-stage workflow. Applying changes is always opt-in.

---

## Command Reference

| Command | Default / Deep | Purpose | Repository Access |
| --- | :---: | --- | --- |
| [`/repokit-analyze`](commands/repokit-analyze.md) | 3 / 12 | Prove defects across the repository | Read-only |
| [`/repokit-pr`](commands/repokit-pr.md) | 2 / 6 | Audit a PR, branch or diff before merge | Read-only |
| [`/repokit-triage`](commands/repokit-triage.md) | DAG | Prioritize dependencies and batch work | Read-only |
| [`/repokit-fix`](commands/repokit-fix.md) | 3 / 12 | Find and dry-run the best bug fix | Read-only |
| [`/repokit-improve`](commands/repokit-improve.md) | 3 / 10 | Prove improvements and reject bloat | Read-only |
| [`/repokit-apply`](commands/repokit-apply.md) | Guided | Apply approved changes with rollback | Opt-in local write |
| [`/repokit-verify`](commands/repokit-verify.md) | 6 Gates | Independently verify applied changes | Read-only |
| [`/repokit-sec`](commands/repokit-sec.md) | 3 / 8 | Audit repository security controls | Read-only |
| [`/repokit-bench`](commands/repokit-bench.md) | 2 / 6 | Compare performance and scaling between two revisions | Read-only |
| [`/repokit-bisect`](commands/repokit-bisect.md) | Git bisect | Find the first commit that causes a repeatable regression | Read-only |

<details open>
<summary><strong>01 — Analyze · Find defects and prove them</strong></summary>

<br>

### `/repokit-analyze`

Performs an adversarial repository audit across implementation, architecture, tests, security, performance and failure paths.

It combines static investigation with execution evidence, git-churn hotspots and quantitative scoring.

**Capabilities**

- Reproduce suspected defects with concrete commands and observed failures.
- Investigate edge cases and failure paths.
- Challenge architectural assumptions.
- Analyze security and performance risks.
- Distinguish confirmed findings from unproven hypotheses and blocked checks.
- Record root causes, severity, affected locations and remediation priorities.

**Usage**

```text
/repokit-analyze
```

```text
/repokit-analyze --deep
```

```text
/repokit-analyze Focus on the data processing module.
```

**Outputs**

| File | Purpose |
| --- | --- |
| `repo-audit-report.md` | Consolidated evidence-based audit report |
| `issue-registry.json` | Structured registry of tracked issues |

[Read the analyze protocol →](commands/repokit-analyze.md)

</details>

<details>
<summary><strong>02 — PR · Review changes before they merge</strong></summary>

<br>

### `/repokit-pr`

Narrows investigation to a diff, branch comparison, commit range or patch.

It checks regressions, compatibility, changed-line mutation coverage and unnecessary complexity.

**Capabilities**

- Require experimental evidence for merge-blocking findings.
- Investigate behavioral regressions introduced by the diff.
- Challenge new dependencies, abstractions and configuration options.
- Enforce the Anti-Bloat Gate.
- Perform differential mutation testing.
- Return an evidence-backed merge verdict.

**Possible Verdicts**

| Verdict | Meaning |
| --- | --- |
| `APPROVE` | Review requirements are satisfied |
| `REQUEST_CHANGES` | Identified issues require remediation |
| `BLOCK_MERGE` | Evidence indicates unacceptable risk |

These are review verdicts, not automatic GitHub actions.

**Usage**

```text
/repokit-pr main..HEAD
```

```text
/repokit-pr main..HEAD --deep
```

**Outputs**

| File | Purpose |
| --- | --- |
| `pr-audit-report.md` | Evidence-backed review and merge verdict |
| `pr-issue-registry.json` | Structured registry of PR findings |

[Read the PR protocol →](commands/repokit-pr.md)

</details>

<details>
<summary><strong>03 — Triage · Fix the right things in the right order</strong></summary>

<br>

### `/repokit-triage`

Converts an issue registry into a deterministic remediation plan using a dependency graph rather than subjective ordering alone.

**Capabilities**

- Calculate topological waves from `blocking_ids`.
- Identify dependency cycles.
- Calculate direct and transitive unblocking relationships.
- Group issues that share files or root causes.
- Flag file-disjoint batches as parallel-safe.
- Schedule overlapping bug fixes before optional improvements.

**Usage**

```text
/repokit-triage Use the issue registry from the previous audit.
```

```text
/repokit-triage Combine the issue registry and improvement roadmap.
```

**Outputs**

| File | Purpose |
| --- | --- |
| `triage-plan.md` | Dependency-aware remediation plan |
| `triage-queue.json` | Machine-readable execution queue |

[Read the triage protocol →](commands/repokit-triage.md)

</details>

<details>
<summary><strong>04 — Fix · Find the best solution, not the first solution</strong></summary>

<br>

### `/repokit-fix`

Investigates a specific failure, designs competing fixes and compares them using observed correctness, benchmark results, mutation testing and weighted selection.

**Capabilities**

- Establish the exact root cause.
- Generate and compare multiple candidate solutions.
- Preserve existing API and compatibility contracts.
- Evaluate correctness, performance and maintenance costs.
- Challenge candidates through adversarial review.
- Produce an exact, dry-run-verified implementation guide.

**Usage**

```text
/repokit-fix ISSUE-ID --deep
```

```text
/repokit-fix Investigate the crash when the input is empty.
```

Replace `ISSUE-ID` with an actual registry entry.

For a standalone bug, supply its failure description or reproduction command.

**Outputs**

| File | Purpose |
| --- | --- |
| `bug-solution-report.md` | Root-cause investigation and candidate comparison |
| `implementation-guide.md` | Exact, dry-run-verified implementation instructions |

[Read the fix protocol →](commands/repokit-fix.md)

</details>

<details>
<summary><strong>05 — Improve · Make the repository better, not bigger</strong></summary>

<br>

### `/repokit-improve`

Evaluates performance, reliability, developer experience, maintainability and mission-aligned feature opportunities.

Every proposal must justify its existence.

```mermaid
flowchart TD
    A["Measure baseline"] --> B["Identify real friction"]
    B --> C["Prototype candidate in isolation"]
    C --> D["Benchmark against baseline"]
    D --> E["Compare doing nothing and simplifying"]
    E --> F{"Anti-Bloat Gate: score >= 70 and other checks pass?"}
    F -->|Yes| G["Approved roadmap"]
    F -->|No| H["Rejected or deferred proposals"]
    C -->|Cannot test| I["Blocked: record limitation"]
```

**Capabilities**

- Identify measurable performance bottlenecks.
- Detect unnecessary abstractions and architectural complexity.
- Discover high-value capability gaps.
- Prototype proposed improvements in isolation.
- Compare baseline and prototype benchmarks.
- Evaluate maintenance burden, dependencies, compatibility and security risk.

### The Anti-Bloat Gate

Every proposal must compete against three alternatives:

| Alternative | Question |
| --- | --- |
| Do Nothing | Is the problem important enough to solve? |
| Simplify Instead | Can existing complexity be removed instead? |
| Proposed Change | Does the change deliver measurable net value? |

Approval requires a weighted score of at least **70/100**, in addition to the remaining proof and safety gates.

A proposal that looks impressive but increases complexity without sufficient value must be rejected or deferred.

Deletion and simplification are valid improvements.

**Usage**

```text
/repokit-improve --deep
```

```text
/repokit-improve Reduce latency and complexity without changing the public API.
```

**Outputs**

| File | Purpose |
| --- | --- |
| `improvement-roadmap.md` | Evidence-backed improvement proposals |
| `rejected-proposals.md` | Rejected, deferred and blocked proposals with justification |

[Read the improvement protocol →](commands/repokit-improve.md)

</details>

<details>
<summary><strong>06 — Apply · Controlled implementation, with a way back</strong></summary>

<br>

### `/repokit-apply`

The only RepoKit workflow permitted to modify the target repository.

It requires a previously prepared implementation guide or approved improvement proposal.

**Capabilities**

- Refuse dirty working trees.
- Verify expected source context verbatim before editing.
- Create a new dedicated local branch.
- Apply changes in a controlled sequence.
- Run per-hunk checks and the full verification checklist.
- Automatically roll back if any mandatory gate fails.
- Commit successful changes locally.

The default branch naming convention is:

```text
repokit/apply-<id>
```

> [!IMPORTANT]
> Apply never pushes to remotes or directly edits `main`, `master` or another existing branch.

**Usage**

```text
/repokit-apply Use the implementation guide from the previous fix run.
```

For an improvement roadmap, specify the approved proposal ID to apply.

**Outputs**

| File | Purpose |
| --- | --- |
| `apply-report.md` | Applied changes, verification results and local commit details |
| `rollback-plan.md` | Exact rollback and post-merge monitoring instructions |

[Read the apply protocol →](commands/repokit-apply.md)

</details>

<details>
<summary><strong>07 — Verify · Prove the fix actually fixed the problem</strong></summary>

<br>

### `/repokit-verify`

Performs an independent differential re-audit against the pre-fix baseline and the applied change.

### Six-Gate Verification

| Gate | Verification |
| :---: | --- |
| 01 | Run the original reproduction and new regression tests three times |
| 02 | Run differential mutation tests on changed lines |
| 03 | Inspect sibling paths and downstream blast radius |
| 04 | Compare pre-fix and post-fix benchmark results |
| 05 | Re-audit security boundaries and behavioral contracts |
| 06 | Perform skeptical review and update issue status |

### Issue Transitions

| Status | Meaning |
| --- | --- |
| `VERIFIED_FIXED` | Required verification gates passed |
| `PARTIAL` | The fix resolves only part of the problem |
| `REOPENED` | The defect remains or verification reveals a regression |
| `BLOCKED` | An environment or runtime limitation prevents verification |

**Usage**

```text
/repokit-verify Use the issue registry and apply report from this conversation.
```

**Outputs**

| File | Purpose |
| --- | --- |
| `verification-report.md` | Consolidated differential verification report |
| `issue-registry.json` | Updated issue statuses for further remediation |

[Read the verification protocol →](commands/repokit-verify.md)

</details>

---

## Fast by Default. Deep on Demand.

RepoKit keeps routine work focused while preserving an explicit path to exhaustive investigation.

| Mode | Analyze | PR | Fix | Improve | Sec | Bench |
| --- | :---: | :---: | :---: | :---: | :---: | :---: |
| Default | 3 | 2 | 3 | 3 | 3 | 2 |
| Deep | 12 | 6 | 12 | 10 | 8 | 6 |
| Custom | 1–12 | 1–6 | 1–12 | 1–10 | 1–8 | 1–6 |

### Default Mode

```text
/repokit-analyze
```

Consolidates the deeper protocol into fewer passes for routine engineering work.

### Deep Mode

```text
/repokit-analyze --deep
```

Activates the full investigation protocol.

Supported triggers:

- `deep`
- `deep analysis`
- `full`
- `--deep`

### Custom Mode

```text
/repokit-analyze Run exactly 8 iterations.
```

Runs the requested number of iterations within the command's supported range.

The iteration count is an execution budget, not a guarantee of runtime, token consumption or defect coverage.

### Pause and Resume

If a session must pause, iterative workflows can emit a validated:

```text
repokit-checkpoint.json
```

Resume using the checkpoint from the conversation or a user-saved file.

RepoKit checks the current `HEAD` and working-tree state before reusing prior evidence.

---

## The Evidence Contract

RepoKit separates observations from assumptions.

A test that was not executed cannot become a passing result. An unmeasured performance claim cannot become a benchmark.

| Engineering Claim | Required Evidence |
| --- | --- |
| A defect is confirmed | Reproduction command and observed failure |
| A candidate fix works | Regression tests, correctness checks and observed results |
| A change improves performance | Comparable baseline and prototype measurements |
| A proposal is worth building | Proof of value, complexity assessment and counterfactual comparison |
| A fix is verified | Differential re-audit with required gates satisfied |
| A check cannot run | `BLOCKED` status with the concrete environment limitation |

### Deterministic Validation

RepoKit's JSON and Markdown validators enforce:

- Output structure and schema contracts.
- Semantic proof requirements.
- Iteration ledgers.
- Weighted scoring arithmetic.
- Dependency integrity and cycle checks.
- Candidate selection gates.
- Improvement approval gates.

Validators enforce report contracts. They do not independently prove that an agent's reported runtime evidence is authentic.

Inspect important reproduction logs and benchmark results before accepting them.

---

## Conversation-First Deliverables

Each completed command produces exactly two named outputs.

The agent sends both files in the conversation.

| Command | Primary Deliverable | Companion Deliverable |
| --- | --- | --- |
| Analyze | `repo-audit-report.md` | `issue-registry.json` |
| PR | `pr-audit-report.md` | `pr-issue-registry.json` |
| Triage | `triage-plan.md` | `triage-queue.json` |
| Fix | `bug-solution-report.md` | `implementation-guide.md` |
| Improve | `improvement-roadmap.md` | `rejected-proposals.md` |
| Apply | `apply-report.md` | `rollback-plan.md` |
| Verify | `verification-report.md` | `issue-registry.json` (updated) |
| Sec | `security-audit-report.md` | `security-findings.json` |
| Bench | `benchmark-report.md` | `benchmark-results.json` |
| Bisect | `bisect-report.md` | `issue-registry.json` |

Save deliverables to disk only when explicitly requested.

A paused run may return a checkpoint instead of the final report pair. Temporary sandbox files are separate from final conversation deliverables.

---

## Safety Model

<div align="center">

**Nine commands use read-only repository access. Apply requires user authorization.**

</div>

```mermaid
flowchart TD
    A["Target repository"] --> S["Snapshot and SHA-256 checks"]
    S --> T["Disposable sandbox in os.tmpdir()"]
    T --> X["Tests, prototypes, mutations and benchmarks"]
    X --> C["Verify original repository is unchanged"]
    C --> R["Clean up sandbox and deliver reports"]
    A -->|Explicit apply request| P["Clean-tree and verbatim drift checks"]
    P --> W["New dedicated local branch"]
    W --> G{"Verification passes?"}
    G -->|Yes| L["Local commit only"]
    G -->|No| B["Rollback"]
```

| Guardrail | Behavior |
| --- | --- |
| Production Isolation | Read-only workflows perform mutations and experiments in disposable copies, not the original working tree |
| Remote Push Protection | RepoKit sets the sandbox Git push URL to `DISABLED_BY_REPOKIT`. Commands prohibit remote writes. |
| Integrity Verification | SHA-256 snapshots and `verify-clean` checks detect changes to the original repository |
| Dirty-Tree Protection | Apply refuses to begin with uncommitted changes |
| Drift Detection | Apply verifies exact expected source context before editing |
| Issue Blockers | Apply checks direct and transitive blockers before it creates a branch when the user supplies an issue registry |
| Branch Protection | Apply creates a fresh local branch and never directly edits an existing branch |
| Automatic Rollback | Failed mandatory application checks trigger rollback |
| Credential Protection | Workflows prohibit exposing credentials |
| Explicit Authorization | Repository changes require an explicit apply request |

> [!WARNING]
> RepoKit's repository sandboxes are disposable working copies, not OS-level security containers. They do not inherently restrict network access, filesystem access or arbitrary code execution. Run unfamiliar or untrusted repositories in an appropriately restricted environment.

---

## Architecture

RepoKit separates agent reasoning from deterministic tooling.

The agent investigates and evaluates. The Node.js scripts handle repeatable validation, graph computation, repository isolation and installation.

```mermaid
flowchart TD
    U["User request"] --> R["SKILL.md · Thin router"]
    R --> C["One active command protocol"]
    C --> A["Agent and independent review roles"]
    C --> T["Deterministic Node.js tools"]
    T --> I["Repository isolation"]
    T --> D["Dependency graph"]
    A --> V["Output validation"]
    T --> V
    S["JSON schemas and proof rules"] --> V
    V --> O["Two conversation deliverables"]
```

### Progressive Disclosure

RepoKit loads only what is necessary for the active command.

- The central router selects the appropriate protocol.
- Unrelated command files are not preloaded.
- Shared invariants remain centralized.
- Each command contains its own execution protocol.
- Explicitly chained workflows load the next protocol only when that stage begins.

This reduces unnecessary context consumption while keeping each workflow focused.

### Independent Review

When supported by the host agent, RepoKit delegates specialist roles to independent subagents.

These roles can include:

- Software architect
- Security auditor
- Performance engineer
- Adversarial QA engineer
- Implementation engineer
- Independent skeptical reviewer

When independent subagents are unavailable, the host performs separate review passes and discloses the limitation.

### Repository Layout

| Path | Responsibility |
| --- | --- |
| [`SKILL.md`](SKILL.md) | Central router, command selection, depth policy and shared invariants |
| [`commands/`](commands/) | Ten command procedures |
| [`skills/`](skills/) | Ten discovery wrappers |
| [`schemas/`](schemas/) | Draft 2020-12 JSON schemas |
| [`scripts/cli.mjs`](scripts/cli.mjs) | Multi-host installer, update, uninstall and doctor |
| [`scripts/isolate-repo.mjs`](scripts/isolate-repo.mjs) | Snapshot, sandbox creation, integrity checks, listing and cleanup |
| [`scripts/validate-outputs.mjs`](scripts/validate-outputs.mjs) | Deterministic schema and semantic output gates |
| [`scripts/triage-graph.mjs`](scripts/triage-graph.mjs) | Dependency DAG, cycle detection, waves and Mermaid plans |
| [`evaluations/`](evaluations/) | Four-layer offline evaluation and self-audit suite |
| [`.skills.json`](.skills.json) | Multi-host skill manifest |
| [`package.json`](package.json) | Node.js requirements, package metadata and npm commands |

### Analysis Tools

- Use `npm run scan -- --repo .` to rank files by commit count, length, and branch density.
- Use `npm run isolate -- verify-repro --repo . --issues issue-registry.json` to check trusted reproduction commands.
- Use `npm run triage -- --issues current.json --baseline prior.json` to compare issue registries.
- Use `npm run sarif -- --input issue-registry.json` to export SARIF 2.1.0.

### Schema Contracts

| Schema | Responsibility |
| --- | --- |
| [`issue-registry.schema.json`](schemas/issue-registry.schema.json) | Issue records, evidence and dependencies |
| [`triage-queue.schema.json`](schemas/triage-queue.schema.json) | Execution waves and remediation batches |
| [`checkpoint.schema.json`](schemas/checkpoint.schema.json) | Resumable iteration state |

---

## A Practical Session

Imagine an audit finds multiple related failures and an expensive hot path.

You want to fix the failures first, without introducing new complexity.

### Step 1 — Investigate

```text
/repokit-analyze --deep
```

### Step 2 — Evaluate Improvements

```text
/repokit-improve Focus on the hot path; preserve API compatibility.
```

### Step 3 — Prioritize

```text
/repokit-triage Use the issue registry and improvement roadmap.
```

### Step 4 — Design the Best Fix

```text
/repokit-fix Investigate the first confirmed issue in wave 1.
```

### Step 5 — Review and Apply

```text
/repokit-apply Use the implementation guide.
```

### Step 6 — Independently Verify

```text
/repokit-verify Use the registry, solution report and apply report.
```

These are separate agent requests.

For a PR-only review, use `/repokit-pr main..HEAD` instead.

For a known standalone bug, start directly with `/repokit-fix` and supply its failure description.

---

## Evaluation Suite

RepoKit includes an offline evaluation suite to check its own structural and deterministic contracts.

```bash
npm test
```

| Layer | Evaluation Coverage |
| --- | --- |
| 01 · Structural Contracts | Manifest parity, frontmatter, links, JSON schemas and iteration budgets |
| 02 · Script Integration | Validators, hostile inputs, dependency graphs, isolation and installer behavior |
| 03 · Routing | Command recognition, explicit chaining and negative trigger cases |
| 04 · Self-Audit | Context budgets, portability, stale references and executable scripts |

These exercise the skill infrastructure. They are not a guarantee of the quality or completeness of every audit performed by a host agent.

### Evaluation Source

- [`evaluations/run-evals.mjs`](evaluations/run-evals.mjs)
- [`evaluations/routing-cases.json`](evaluations/routing-cases.json)

---

## Design Principles

| Principle | Implementation |
| --- | --- |
| Evidence over assumptions | Require observed experimental results |
| Simplicity over bloat | Challenge proposals against simpler alternatives |
| Measurement over intuition | Compare baseline and prototype benchmarks |
| Safety over convenience | Isolate experiments and require opt-in writes |
| Determinism over guesswork | Validate outputs using reproducible rules |
| Focus over context overload | Load only the active command |
| Portability over vendor lock-in | Use standard Markdown, YAML and Node.js |
| Verification over premature completion | Independently re-audit applied changes |

---

## FAQ

<details>
<summary><strong>Does RepoKit automatically fix every issue it finds?</strong></summary>

<br>

No.

Analyze identifies issues, triage orders them, and fix prepares a tested solution.

Only an explicit apply request can modify the target repository.

</details>

<details>
<summary><strong>Do I need an API key, database or another service?</strong></summary>

<br>

RepoKit itself has no external npm dependencies or separate service requirements.

The coding agent and the target project's runtime, dependencies, tests or benchmarks may have their own requirements.

</details>

<details>
<summary><strong>Does RepoKit guarantee that it will find every bug or vulnerability?</strong></summary>

<br>

No.

Audit coverage depends on the target repository, available execution environment, scope and agent capability.

Unrunnable checks are reported as blocked rather than assumed to pass.

</details>

<details>
<summary><strong>Can I use RepoKit for small formatting or typo fixes?</strong></summary>

<br>

RepoKit is designed for rigorous repository engineering, not quick one-off edits.

Ordinary coding requests are better handled directly by the host agent.

</details>

<details>
<summary><strong>Will RepoKit modify my repository during an audit?</strong></summary>

<br>

Read-only workflows must perform experiments and mutations inside isolated temporary repositories.

Only `/repokit-apply` is permitted to modify the target repository.

</details>

<details>
<summary><strong>What happens if an improvement cannot be benchmarked?</strong></summary>

<br>

The proposal is marked `BLOCKED` with the concrete technical limitation.

RepoKit does not treat unmeasured performance claims as observed improvements.

</details>

<details>
<summary><strong>Does every improvement need to introduce a new feature?</strong></summary>

<br>

No.

Removing unnecessary code, simplifying abstractions, reducing dependencies and eliminating redundant execution are valid improvements.

</details>

<details>
<summary><strong>Are all ten commands required for every task?</strong></summary>

<br>

No.

Each command can operate independently when its required inputs are available.

RepoKit does not automatically execute the entire engineering lifecycle.

</details>

---

## Contributing

Contributions that strengthen evidence quality, portability, safety, deterministic validation or reduce unnecessary complexity are welcome.

Before proposing changes:

1. Understand the shared workflow invariants in [`SKILL.md`](SKILL.md).
2. Identify the problem your contribution addresses.
3. Avoid unnecessary abstractions and duplicated instructions.
4. Preserve existing contracts and cross-agent portability.
5. Include reproduction or benchmark evidence where relevant.
6. Run the evaluation suite.

```bash
npm test
```

Use [GitHub Issues](https://github.com/AayushPandey2/RepoKit/issues) to report defects or discuss proposals.

---

## License

The package declares the MIT license in [`package.json`](package.json).

---

<div align="center">

Built by [Aayush Pandey](https://github.com/AayushPandey2).

[![Star RepoKit](https://img.shields.io/badge/Star-RepoKit-181717?style=for-the-badge&logo=github&logoColor=white)](https://github.com/AayushPandey2/RepoKit)

</div>

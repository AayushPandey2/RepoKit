<div align="center">

<img src="assets/repokit-banner.jpg" alt="RepoKit — Precision Repository Auditing & Architecture" width="100%">

<br><br>

# RepoKit

**Precision repository auditing, bug optimization, security checks, and verification for coding agents.**

[![Version](https://img.shields.io/badge/version-2.1.0-0F172A?style=flat-square)](package.json)
[![Node.js](https://img.shields.io/badge/Node.js-18%2B-417E38?style=flat-square&logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![Dependencies](https://img.shields.io/badge/dependencies-0-64748B?style=flat-square)](package.json)
[![Commands](https://img.shields.io/badge/commands-10-2563EB?style=flat-square)](#commands)
[![License](https://img.shields.io/badge/license-MIT-64748B?style=flat-square)](package.json)
[![Stars](https://img.shields.io/github/stars/AayushPandey2/RepoKit?style=flat-square&color=D97706)](https://github.com/AayushPandey2/RepoKit/stargazers)

<br>

[**Install**](#install) · [**Workflow**](#the-engineering-loop) · [**Commands**](#commands) · [**Safety**](#safety--evidence) · [**CLI & Scripts**](#cli--utility-scripts)

<br>

| `10` | `0` | `2–3` / `6–12` | `6` |
| :---: | :---: | :---: | :---: |
| **Engineering Commands** | **External Dependencies** | **Default / Deep Iterations** | **Verification Gates** |

</div>

---

## Why RepoKit?

Most coding agents guess from static code, stop at the first passing test, and edit your working tree while investigating. **RepoKit** enforces an evidence-first engineering protocol:

| Without RepoKit | With RepoKit |
| :--- | :--- |
| Flags plausible bugs from static reads alone | Requires **reproducible failures** for confirmed defects |
| Stops at the first patch that compiles | Compares **competing fixes**, benchmarks, and mutation tests |
| Proposes over-engineered abstractions | Enforces the **Anti-Bloat Gate** against simpler alternatives |
| Gives generic PR comments | Audits the real diff and issues an **evidence-backed merge verdict** |
| Edits your working directory mid-audit | Runs experiments in **isolated temporary Git clones** |
| Assumes a green test means the bug is dead | Runs an independent **6-gate differential verification** |

---

## Install

**Requirements:** Node.js `18+`, Git, and a coding agent with workspace + shell access.  
No `npm install` needed — RepoKit runs purely on Node.js built-in modules.

```bash
git clone https://github.com/AayushPandey2/RepoKit.git
cd RepoKit
npm run skill:install:all
```

Verify the installation across all supported agent discovery roots:

```bash
npm run skill:doctor -- --target all
```

> [!TIP]
> Reload or restart your coding agent after installing so it picks up the newly registered skills, then run `/repokit-analyze` inside any repository.

<details>
<summary><strong>Supported Agents, Install Modes & Maintenance</strong></summary>

<br>

RepoKit installs the central `repokit` router skill plus all **10** standalone command skills into standard user-level discovery directories:

| Target | Discovery Path | Host Environment |
| :--- | :--- | :--- |
| `agents` | `~/.agents/skills` | Cross-agent compatible hosts *(default)* |
| `claude` | `~/.claude/skills` | Claude Code |
| `codex` | `~/.codex/skills` | Codex CLI |
| `gemini` | `~/.gemini/skills` | Gemini CLI |
| `github` | `~/.github/skills` | GitHub Copilot environments |

Pass `--target all` to install into all five discovery paths at once.

### Common Operations

| Action | Command |
| :--- | :--- |
| Install to default target (`agents`) | `npm run skill:install` |
| Install to a specific host | `npm run skill:install -- --target claude` |
| Preview install without writing files | `npm run skill:dry-run -- --target all` |
| Install as independent copies (no symlinks) | `npm run skill:install -- --target all --mode copy` |
| Update after `git pull --ff-only` | `npm run skill:update -- --target all` |
| Uninstall from all targets | `npm run skill:uninstall -- --target all` |

*Direct CLI without npm:* `node scripts/cli.mjs <install|update|uninstall|doctor> [--target <name|all>] [--mode <symlink|copy>] [--dry-run] [--json]`

</details>

---

## The Engineering Loop

RepoKit commands work standalone or chain together through validated JSON and Markdown handoffs:

```mermaid
flowchart LR
    A["/repokit-analyze<br/>Full Repo Audit"] --> T["/repokit-triage<br/>Dependency Waves"]
    P["/repokit-pr<br/>Diff Audit"] --> T
    S["/repokit-sec<br/>Security Audit"] --> T
    T --> F["/repokit-fix<br/>Optimize Fix"]
    A --> I["/repokit-improve<br/>Anti-Bloat Proposals"]
    F --> G{"Explicit Approval"}
    I --> G
    G -->|Approved| W["/repokit-apply<br/>Isolated Branch"]
    W -->|Pass| V["/repokit-verify<br/>6-Gate Re-Audit"]
    W -->|Fail| R["Auto Rollback"]
    V -->|Confirmed| D["Verified Change"]
    V -->|Reopened| T

    B["/repokit-bench<br/>Revision Perf"]
    X["/repokit-bisect<br/>Find Bad Commit"]
```

> [!IMPORTANT]
> **Read-only by default.** Nine of the ten commands never touch your working tree. Only `/repokit-apply` writes to a dedicated local branch—and only after explicit user approval, with automatic rollback if any check fails.

---

## Commands

| Command | Function | Default / Deep | Access |
| :--- | :--- | :---: | :--- |
| [`/repokit-analyze`](commands/repokit-analyze.md) | Adversarial repo audit with reproducible defect proof | `3` / `12` iters | Read-only |
| [`/repokit-pr`](commands/repokit-pr.md) | Pre-merge PR, branch, or diff audit + merge verdict | `2` / `6` iters | Read-only |
| [`/repokit-triage`](commands/repokit-triage.md) | Dependency-ordered wave planner from issue registries | DAG | Read-only |
| [`/repokit-fix`](commands/repokit-fix.md) | Compete candidate fixes and dry-run the best solution | `3` / `12` iters | Read-only |
| [`/repokit-improve`](commands/repokit-improve.md) | Benchmark improvements & reject unnecessary bloat | `3` / `10` iters | Read-only |
| [`/repokit-apply`](commands/repokit-apply.md) | Apply approved guides on a clean branch with rollback | Guided | Opt-in write |
| [`/repokit-verify`](commands/repokit-verify.md) | Independent 6-gate differential post-fix verification | `6` gates | Read-only |
| [`/repokit-sec`](commands/repokit-sec.md) | Trust-boundary & defensive security control audit | `3` / `8` iters | Read-only |
| [`/repokit-bench`](commands/repokit-bench.md) | Compare latency, memory & scaling across two commits | `2` / `6` iters | Read-only |
| [`/repokit-bisect`](commands/repokit-bisect.md) | Pinpoint the first bad commit via automated `git bisect` | Bisect | Read-only |

> [!NOTE]
> Hosts without slash commands can invoke any capability in natural language (e.g. *"Run a RepoKit PR audit on `main..HEAD`"*). Add `--deep` to any iterative command for exhaustive multi-pass coverage.

---

### 01 · `/repokit-analyze`

<details open>
<summary><strong>Full-repository adversarial audit — find defects and prove them</strong></summary>

<br>

**Function:** Scans git-churn hotspots, architecture, tests, error paths, and edge cases across a repository. Every confirmed issue must include an observed command and failure output in an isolated sandbox.

**Usage:**
```text
/repokit-analyze
/repokit-analyze --deep
/repokit-analyze Focus on the authentication and billing modules in 5 iterations
```

**Arguments:** `[repository-path] [target-scope] [environment-constraints] [depth-or-iterations] [checkpoint]`

**Deliverables:**
- `repo-audit-report.md` — Evidence-backed findings, root causes, and severity breakdown
- `issue-registry.json` — Validated machine-readable issue list for `/repokit-triage` and `/repokit-fix`

[Protocol spec →](commands/repokit-analyze.md)

</details>

### 02 · `/repokit-pr`

<details>
<summary><strong>Scoped PR & diff review — catch regressions and bloat before merge</strong></summary>

<br>

**Function:** Audits a diff, branch comparison, commit range, or patch for behavioral regressions, compatibility breaks, changed-line mutation coverage, and over-engineering via the Anti-Bloat Gate.

**Usage:**
```text
/repokit-pr
/repokit-pr origin/main..HEAD
/repokit-pr feature/auth-refactor --deep
```

**Arguments:** `[diff-target] [repository-path] [constraints] [depth-or-iterations] [checkpoint]`

**Verdicts:** `APPROVE` · `APPROVE_WITH_NOTES` · `REQUEST_CHANGES` · `BLOCKED`

**Deliverables:**
- `pr-audit-report.md` — Diff findings, mutation results, and merge verdict
- `pr-issue-registry.json` — Structured issue registry scoped to the change

[Protocol spec →](commands/repokit-pr.md)

</details>

### 03 · `/repokit-triage`

<details>
<summary><strong>Dependency DAG planner — order fixes and batch related work</strong></summary>

<br>

**Function:** Uses `scripts/triage-graph.mjs` to build a deterministic dependency graph from `issue-registry.json` (and optional `improvement-roadmap.md`), grouping independent work into parallelizable waves and flagging cycles.

**Usage:**
```text
/repokit-triage
/repokit-triage issue-registry.json improvement-roadmap.md
```

**Arguments:** `[issue-registry] [improvement-roadmap] [repository-path]`

**Deliverables:**
- `triage-plan.md` — Ordered remediation waves with rationale
- `triage-queue.json` — Schema-validated execution queue

[Protocol spec →](commands/repokit-triage.md)

</details>

### 04 · `/repokit-fix`

<details>
<summary><strong>Bug optimization loop — compare competing fixes before touching code</strong></summary>

<br>

**Function:** Reproduces a target bug in an isolated sandbox, designs multiple candidate fixes, benchmarks and mutation-tests them against each other, and produces a dry-run-verified implementation guide.

**Usage:**
```text
/repokit-fix ISSUE-014
/repokit-fix "Race condition in session refresh" --deep
```

**Arguments:** `[bug-id-or-title] [repository-path] [failure-description] [audit-evidence] [constraints] [depth-or-iterations] [checkpoint]`

**Deliverables:**
- `bug-solution-report.md` — Candidate comparison, benchmarks, and chosen root-cause fix
- `implementation-guide.md` — Step-by-step verified patch instructions ready for `/repokit-apply`

[Protocol spec →](commands/repokit-fix.md)

</details>

### 05 · `/repokit-improve`

<details>
<summary><strong>Anti-bloat improvement evaluator — prove value or reject complexity</strong></summary>

<br>

**Function:** Tests proposed refactors, performance upgrades, or features in isolated prototypes. Every proposal must pass the **Anti-Bloat Gate** (measurable gain vs. added complexity and simpler alternatives) or get explicitly rejected.

**Usage:**
```text
/repokit-improve Reduce cold-start latency under 200ms
/repokit-improve --deep
```

**Arguments:** `[repository-path] [primary-goals] [hard-limits] [audit-input] [depth-or-iterations] [checkpoint]`

**Deliverables:**
- `improvement-roadmap.md` — Proven, benchmarked proposals worth implementing
- `rejected-proposals.md` — Ideas cut by the Anti-Bloat Gate and why

[Protocol spec →](commands/repokit-improve.md)

</details>

### 06 · `/repokit-apply`

<details>
<summary><strong>Safe branch applicator — land verified changes with automatic rollback</strong></summary>

<br>

**Function:** Runs pre-flight drift checks, creates a clean local Git branch, applies an approved `implementation-guide.md` or `improvement-roadmap.md` hunk-by-hunk, runs required checks after each step, and rolls back automatically on failure.

**Usage:**
```text
/repokit-apply implementation-guide.md
/repokit-apply improvement-roadmap.md --branch feat/fast-parser
```

**Arguments:** `[guide-or-roadmap] [repository-path] [branch-name] [issue-or-proposal-id] [issue-registry]`

**Deliverables:**
- Clean local Git branch with verified commits (or clean rollback state on failure)
- Updated issue status for `/repokit-verify`

[Protocol spec →](commands/repokit-apply.md)

</details>

### 07 · `/repokit-verify`

<details>
<summary><strong>6-gate differential verification — prove the fix actually holds</strong></summary>

<br>

**Function:** Independently re-audits applied fixes in an isolated sandbox against a baseline ref using six strict gates:
1. **3× Reproduction** — Confirm the failure no longer reproduces across 3 runs
2. **Differential Mutation Testing** — Ensure tests catch injected faults on changed lines
3. **Sibling Sweep** — Check similar patterns elsewhere in the repo
4. **Regression Suite** — Run relevant existing and new tests
5. **Benchmark Delta** — Verify no unexpected performance regression
6. **Security & Hygiene Check** — Confirm no new attack surface or leftover artifacts

**Usage:**
```text
/repokit-verify
/repokit-verify . issue-registry.json bug-solution-report.md main
```

**Arguments:** `[repository-path] [issue-registry] [bug-solution-report] [base-ref]`

**Deliverables:**
- `verification-report.md` — Gate-by-gate pass/fail evidence
- Updated `issue-registry.json` with transitioned issue states

[Protocol spec →](commands/repokit-verify.md)

</details>

### 08 · `/repokit-sec`

<details>
<summary><strong>Security audit — map trust boundaries and test controls defensively</strong></summary>

<br>

**Function:** Maps entry points, untrusted inputs, privilege boundaries, and data stores. Audits auth, injection, path traversal, secret leaks, and dependency risks, then runs defensive sandbox tests with synthetic fixtures to separate `CONFIRMED` flaws from `SUSPECTED` risks.

**Usage:**
```text
/repokit-sec
/repokit-sec src/api --deep
```

**Arguments:** `[--repo PATH] [SCOPE] [--deep]`

**Deliverables:**
- `security-audit-report.md` — Trust boundaries, control gaps, and sandbox test evidence
- `security-findings.json` — Schema-validated findings (`source_command: repokit-sec`)

[Protocol spec →](commands/repokit-sec.md)

</details>

### 09 · `/repokit-bench`

<details>
<summary><strong>Revision benchmark — measure performance & scaling between two commits</strong></summary>

<br>

**Function:** Checks out `BASE` and `HEAD` in parallel isolated clone slots and runs identical small, medium, large, and worst-case workloads. It compares median latency, startup time, peak RSS, I/O, and output size against regression thresholds (`5%` warn, `15%` fail).

**Usage:**
```text
/repokit-bench main..HEAD "node bench/parse.mjs"
/repokit-bench v1.0.0..HEAD "npm run bench" --deep
```

**Arguments:** `[--repo PATH] BASE..HEAD WORKLOAD [--deep]`

**Verdicts:** `PASS` · `WARN_REGRESSION` · `FAIL_REGRESSION`

**Deliverables:**
- `benchmark-report.md` — Methodology, delta table, and `Regression verdict:`
- `benchmark-results.json` — Raw commit hashes, samples, units, and thresholds

[Protocol spec →](commands/repokit-bench.md)

</details>

### 10 · `/repokit-bisect`

<details>
<summary><strong>Regression localization — find the exact commit that broke it</strong></summary>

<br>

**Function:** Verifies that `GOOD_REF` passes and `HEAD` fails in an isolated clone. It then runs `git bisect run` with logged output to pinpoint the exact culprit commit and minimal diff.

**Usage:**
```text
/repokit-bisect v2.0.0 "node test/repro.mjs"
/repokit-bisect abc1234 "npm test -- --grep auth"
```

**Arguments:** `[--repo PATH] GOOD_REF REPRO_COMMAND`

**Verdicts:** `REPRODUCED` · `NOT_REPRODUCED` · `BLOCKED`

**Deliverables:**
- `bisect-report.md` — `Culprit commit:` hash, diff excerpt, and execution log summary
- `issue-registry.json` — Structured regression record (`source_command: repokit-bisect`)

[Protocol spec →](commands/repokit-bisect.md)

</details>

---

## Safety & Evidence

RepoKit separates **investigation** from **modification** and **proof** from **speculation**:

- **Isolated Sandboxes (`scripts/isolate-repo.mjs`)** — Audits, dry-runs, benchmarks, and bisects execute inside temporary clones so your working directory stays untouched.
- **Strict Claim Classification** — Every finding is tagged as `CONFIRMED` (observed failure), `SUSPECTED` (static evidence only), or `BLOCKED` (environment limit recorded).
- **Schema Validation (`scripts/validate-outputs.mjs`)** — Reports and JSON registries are checked against [`schemas/`](schemas/) before delivery.
- **Conversation-First Delivery** — Deliverables are returned directly in chat and written to disk only when you explicitly ask.
- **Checkpoint & Resume** — Long Deep Mode sessions can pause cleanly and resume without losing iteration state ([checkpoint protocol](references/checkpoint-protocol.md)).

### Deliverables by Command

| Command | Primary Report | Structured Artifact |
| :--- | :--- | :--- |
| Analyze | `repo-audit-report.md` | `issue-registry.json` |
| PR | `pr-audit-report.md` | `pr-issue-registry.json` |
| Triage | `triage-plan.md` | `triage-queue.json` |
| Fix | `bug-solution-report.md` | `implementation-guide.md` |
| Improve | `improvement-roadmap.md` | `rejected-proposals.md` |
| Verify | `verification-report.md` | `issue-registry.json` |
| Sec | `security-audit-report.md` | `security-findings.json` |
| Bench | `benchmark-report.md` | `benchmark-results.json` |
| Bisect | `bisect-report.md` | `issue-registry.json` |

---

## CLI & Utility Scripts

RepoKit ships zero-dependency Node.js utilities you can also run directly:

| Script | Command | Purpose |
| :--- | :--- | :--- |
| Installer & Doctor | `npm run skill:doctor -- --target all` | Verify installed skills across agent directories |
| Output Validator | `npm run validate` | Validate Markdown reports and JSON registries against schemas |
| Hotspot Scanner | `npm run scan` | Rank git-churn and complexity hotspots |
| Triage Graph | `npm run triage` | Compute deterministic dependency waves from an issue registry |
| SARIF Exporter | `npm run sarif` | Export `issue-registry.json` to SARIF for code-scanning tools |
| Sandbox Manager | `npm run isolate` | Create, inspect, and clean up isolated temporary repo clones |
| Evaluation Suite | `npm test` | Run RepoKit's routing and schema validation tests |

---

## Contributing

Contributions are welcome:

1. Keep `package.json` dependency-free (Node.js `18+` built-ins only).
2. Keep command wrappers (`commands/`), skill definitions (`skills/`), and JSON schemas (`schemas/`) aligned.
3. Run `npm test` before submitting a PR.

---

## License

Released under the [MIT License](package.json).

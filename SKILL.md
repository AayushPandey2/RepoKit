---
name: repokit
description: >-
  Orchestrate evidence-based multi-iteration repository engineering workflows
  via /repokit-analyze (3-iter default / 12-iter deep audit), /repokit-fix
  (3-iter default / 12-iter deep bug optimization), /repokit-improve (3-iter
  default / 10-iter deep anti-bloat evaluation), /repokit-pr (2-iter default /
  6-iter deep diff/PR audit), /repokit-triage (dependency wave planning),
  /repokit-apply (verified branch application), and /repokit-verify (6-gate
  post-fix verification). Use only for rigorous audits, optimization, triage,
  PR review, or verified fix application; do not use for quick one-off edits,
  typo fixes, formatting, or general coding questions.
---

# RepoKit

RepoKit orchestrates closed-loop, evidence-based repository auditing, dependency triage, bug optimization, anti-bloat improvement, safe branch application, and post-fix verification.

## Commands & Routing

| Command | Entrypoint | Purpose | Conversation Deliverables (Strictly 2) |
|---|---|---|---|
| `/repokit-analyze` | [commands/repokit-analyze.md](commands/repokit-analyze.md) | 3-iter default / 12-iter deep repository audit | `repo-audit-report.md` + `issue-registry.json` |
| `/repokit-pr` | [commands/repokit-pr.md](commands/repokit-pr.md) | 2-iter default / 6-iter deep diff/PR audit & anti-bloat gate | `pr-audit-report.md` + `pr-issue-registry.json` |
| `/repokit-triage` | [commands/repokit-triage.md](commands/repokit-triage.md) | Deterministic topological wave & conflict planner | `triage-plan.md` + `triage-queue.json` |
| `/repokit-fix` | [commands/repokit-fix.md](commands/repokit-fix.md) | 3-iter default / 12-iter deep bug optimization & dry run | `bug-solution-report.md` + `implementation-guide.md` |
| `/repokit-improve` | [commands/repokit-improve.md](commands/repokit-improve.md) | 3-iter default / 10-iter deep anti-bloat evaluation | `improvement-roadmap.md` + `rejected-proposals.md` |
| `/repokit-apply` | [commands/repokit-apply.md](commands/repokit-apply.md) | Drift-checked dedicated local branch application | `apply-report.md` + `rollback-plan.md` |
| `/repokit-verify` | [commands/repokit-verify.md](commands/repokit-verify.md) | 6-gate post-fix mutation & regression re-audit | `verification-report.md` + `issue-registry.json` |

## Progressive Disclosure, Depth & Chaining Rules

1. **Single-Command Loading:** Read ONLY the single command file matching the active request. Never preload unrelated command files into context.
2. **Iteration Depth Policy:** Run **2–3 iterations by default** (`analyze`: 3, `fix`: 3, `improve`: 3, `pr`: 2). Expand to full Deep Mode (`12 / 12 / 10 / 6`) ONLY when the user explicitly requests `deep analysis`, `deep`, `full`, or `--deep`, or run exact `N` iterations when specified.
3. **Single-Command Execution by Default:** Execute one command per request unless the user explicitly requests a multi-stage workflow.
4. **Explicit-Only Chaining:** When chaining (e.g., `analyze -> triage -> fix -> apply -> verify`), load each stage's command file only when that stage begins.

## Cross-Command Handoffs

- `/repokit-analyze` or `/repokit-pr` -> `/repokit-triage` -> `/repokit-fix` (using `issue-registry.json`).
- `/repokit-analyze` -> `/repokit-improve` (using `repo-audit-report.md`), and `improvement-roadmap.md` merges optionally into `/repokit-triage` and `/repokit-apply`.
- `/repokit-fix` (`implementation-guide.md`) or `/repokit-improve` (`improvement-roadmap.md`) -> `/repokit-apply` -> `/repokit-verify`.
- `/repokit-verify` transitions issues to `VERIFIED_FIXED`, `PARTIAL`, `REOPENED`, or `BLOCKED`; unresolved issues feed straight back into `/repokit-triage` or `/repokit-fix`.

## Tooling, Guardrails & Checkpoints

- **Isolation Guardrail:** [scripts/isolate-repo.mjs](scripts/isolate-repo.mjs) (`snapshot`, `create`, `verify-clean`, `cleanup`) runs read-only experiments in `os.tmpdir()` with push disabled (`DISABLED_BY_REPOKIT`).
- **Deterministic Validators:** [scripts/validate-outputs.mjs](scripts/validate-outputs.mjs) enforces [schemas/](schemas/issue-registry.schema.json), semantic proof rules, weighted scoring math, and iteration ledgers.
- **Triage Graph Engine:** [scripts/triage-graph.mjs](scripts/triage-graph.mjs) computes topological waves, cycles, and file-overlap batching ([triage-queue.schema.json](schemas/triage-queue.schema.json)).
- **Checkpoints:** Chunked runs emit a conversation-only `repokit-checkpoint.json` matching [checkpoint.schema.json](schemas/checkpoint.schema.json) with commit-drift protection on resume.

## Shared Hard Invariants

1. **Production Isolation:** Read-only commands (`analyze`, `pr`, `triage`, `fix`, `improve`, `verify`) must never modify production files; `/repokit-apply` is the sole opt-in writer and operates exclusively on a clean new local branch (`repokit/apply-*`), never `main`/`master` and never pushing.
2. **Safety Boundaries:** Never expose credentials, change remote repositories, push branches, or damage user data.
3. **Observed Evidence Only:** Trust only executed results; never fabricate outputs, logs, or benchmarks; mark unrunnable checks `BLOCKED`.
4. **Autonomous Completion:** Complete all requested iterations without unnecessary approval pauses.
5. **Independent Review Roles:** Use isolated subagents when supported; otherwise execute each role as a separate pass and disclose this limit.
6. **Conversation-Only Output Delivery:** Deliver strictly the 2 named report/registry outputs in the conversation only; never save report files to disk unless the user explicitly asks to save them.

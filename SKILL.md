---
name: repokit
description: >-
  Select a RepoKit command for repository audits, PR review, security review,
  benchmarks, regression localization, triage, fixes, improvements, and verification.
  Use the apply command when the user requests a verified branch change.
---

# RepoKit

RepoKit runs closed-loop repository auditing, triage, bug optimization, anti-bloat evaluation, branch application, and post-fix verification in ASD-STE100.

## Commands and Deliverables

| Command | Entrypoint | Default / Deep | Conversation Deliverables (Strictly 2) |
|---|---|---|---|
| `/repokit-analyze` | [commands/repokit-analyze.md](commands/repokit-analyze.md) | `3` / `12` iters | `repo-audit-report.md` + `issue-registry.json` |
| `/repokit-pr` | [commands/repokit-pr.md](commands/repokit-pr.md) | `2` / `6` iters | `pr-audit-report.md` + `pr-issue-registry.json` |
| `/repokit-triage` | [commands/repokit-triage.md](commands/repokit-triage.md) | Graph | `triage-plan.md` + `triage-queue.json` |
| `/repokit-fix` | [commands/repokit-fix.md](commands/repokit-fix.md) | `3` / `12` iters | `bug-solution-report.md` + `implementation-guide.md` |
| `/repokit-improve` | [commands/repokit-improve.md](commands/repokit-improve.md) | `3` / `10` iters | `improvement-roadmap.md` + `rejected-proposals.md` |
| `/repokit-apply` | [commands/repokit-apply.md](commands/repokit-apply.md) | Guided | `apply-report.md` + `rollback-plan.md` |
| `/repokit-verify` | [commands/repokit-verify.md](commands/repokit-verify.md) | `6` gates | `verification-report.md` + `issue-registry.json` |
| `/repokit-sec` | [commands/repokit-sec.md](commands/repokit-sec.md) | `3` / `8` iterations | `security-audit-report.md` + `security-findings.json` |
| `/repokit-bench` | [commands/repokit-bench.md](commands/repokit-bench.md) | `2` / `6` iterations | `benchmark-report.md` + `benchmark-results.json` |
| `/repokit-bisect` | [commands/repokit-bisect.md](commands/repokit-bisect.md) | Git bisect | `bisect-report.md` + `issue-registry.json` |

## Command Selection

- Use `/repokit-pr` to review the diff for one pull request, including a security review.
- Use `/repokit-sec` to audit security controls across a repository.
- Use `/repokit-improve` to assess proposals. Use `/repokit-bench` to measure changes between two revisions.
- Use `/repokit-fix` when the user gives the root cause and requests a fix. Use `/repokit-bisect` to find the first bad commit.
- Use RepoKit for the workflows in the table. Do quick edits and general questions outside RepoKit.

## 3-Level Progressive Disclosure (Anti-Context-Rot)

1. **Level 1 (`SKILL.md` / Wrapper):** Read only the router or matching wrapper first.
2. **Level 2 (`commands/repokit-*.md`):** Read only the 1 matching command file. Never preload other commands.
3. Read the linked Deep Mode reference only when the user requests Deep Mode.
   Read [the checkpoint procedure](references/checkpoint-protocol.md) only to pause or resume.
   Read [the report templates](references/report-templates.md) at the reporting step.
4. **Chaining:** Run 1 command per request unless the user explicitly asks to chain stages (`analyze -> triage -> fix -> apply -> verify`).

## Depth and Execution Rules

1. **Default Mode (`2-3` iterations):** Run in **one agent** to avoid subagent startup cost.
2. **Deep Mode (`6-12` iterations):** Run only when the user asks for `deep`, `deep analysis`, `full`, or `--deep` (or custom count `N`). Use isolated subagents with `<= 500`-token summaries (fast model for mechanical sweeps), or split into 4-iteration checkpoints across fresh chats on single-agent hosts.
3. **Sandbox Log Capture:** Run noisy commands via [scripts/isolate-repo.mjs](scripts/isolate-repo.mjs) `run-log` so full logs stay in `os.tmpdir()`.
4. **Concise Reports:** Deliver signal-only reports with `<= 10`-line excerpts. Never paste raw test dumps into the conversation.

## Shared Hard Invariants

1. **Production Isolation:** Read-only commands must never change production files. Only `/repokit-apply` writes code, and only on a clean new local branch (`repokit/apply-*`), never `main`/`master` and never pushing.
2. **Safety:** Never expose credentials, change remotes, or damage user data.
3. **Observed Evidence:** Trust only executed results. Mark unrunnable checks `BLOCKED`.
4. **Executable Gates:** Validate outputs with [scripts/validate-outputs.mjs](scripts/validate-outputs.mjs), graphs with [scripts/triage-graph.mjs](scripts/triage-graph.mjs), and sandboxes with [scripts/isolate-repo.mjs](scripts/isolate-repo.mjs) (`verify-clean` + `cleanup`).
5. **Conversation-Only Outputs:** Deliver strictly 2 outputs in the conversation only unless the user asks to save them to disk.

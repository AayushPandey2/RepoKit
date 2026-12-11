# RepoKit Signal-Only Report Templates

Load this file only at the final reporting step. Keep every report short and clear.

## Concise Output Rules

1. Put the verdict, score, or action table at the top.
2. Omit filler text and repeat summaries.
3. Keep each command output excerpt to 10 lines or fewer.
4. Keep full logs inside the sandbox temp directory.
5. In Default Mode, report only `CONFIRMED`, `INTERMITTENT`, and `BLOCKED` issues. Show only a 1-line count for `DISPROVED` items.

## 1. Issue Card (`repo-audit-report.md` and `pr-audit-report.md`)

````markdown
### ISSUE-[ID]: Short Issue Title
- Severity: P0 | P1 | P2 | P3 | P4
- Evidence status: CONFIRMED | INTERMITTENT | SUSPECTED | DISPROVED | BLOCKED | DUPLICATE
- Discovery iteration: N
- Affected files and lines: `path/file.ext:10-25`
- Related or blocking issues: ISSUE-X (or none)
- Root cause: One or two short sentences on the exact defect.
- Trigger and expected vs actual: Exact input, expected result, and observed result.
- Exact reproduction command: `command`
- Observed excerpt (<= 10 lines):
  ```text
  command exit code and key failing lines
  ```
- Blast radius and test coverage: Affected callers and missing tests.
- Fix direction and reviewer verdict: One-sentence fix direction and verdict.
````

## 2. Candidate Card (`bug-solution-report.md`)

```markdown
### CANDIDATE-[ID]: Short Solution Title
- Status: SELECTED | VIABLE | REJECTED | SUPERSEDED | BLOCKED
- Category and files: Category (`local` | `state` | `structural` | `contract`) and file list
- Root-cause mechanism: How the candidate removes the root cause.
- Correctness, regression, fault, and security results: Pass/fail summary with edge cases.
- Benchmark delta vs baseline: Runtime, memory, and I/O percent change.
- Diff size, complexity, mutation, and rollback: Lines changed, mutation kill rate, and revert note.
- Weighted score breakdown: Dimension scores and weighted total (0-100).
- Selection or rejection reason: One sentence backed by recorded evidence.
```

## 3. Implementation Guide (`implementation-guide.md`)

1. **Root Cause Trace:** Short trace from input to failure with file and function names.
2. **Pre-Implementation Check:** Branch setup, prerequisites, and exact baseline failing output (`<= 10` lines).
3. **Change Map Table:** File, function, line range, and action (`Remove` | `Replace` | `Add`).
4. **Ordered Code Changes:** For each numbered hunk, include:
   - **Target Location:** File path, function name, and line numbers.
   - **Lines to Remove (Before):** Exact current code with context.
   - **Lines to Add (After):** Exact new code.
   - **Why Remove Old Code:** Exact defect in one sentence.
   - **Why Add New Code:** Exact repair mechanism in one sentence.
   - **Why Alternatives Failed:** Short comparison.
   - **Immediate Check:** Exact verification command.
5. **Regression Tests:** Target test file, assertions, and run command.
6. **Full Verification Checklist:** Exact ordered commands and expected pass targets.
7. **Rollback Steps:** Exact revert commands.

## 4. Proposal Card (`improvement-roadmap.md` and `rejected-proposals.md`)

```markdown
### PROP-[ID]: Short Proposal Title
- Status: APPROVED | DEFERRED | REJECTED — BLOAT | REJECTED — PERFORMANCE | REJECTED — RISK | BLOCKED
- Category and tier: Simplification | Performance | Reliability | Feature (Tier 1 | 2 | 3)
- Target files and components: `path/file.ext`
- Problem proof: Measured baseline metric or trace.
- Proposed change and diff delta: Summary, added lines, and dependency delta.
- Benchmark delta: Baseline vs prototype latency, memory, and I/O.
- Safety and compatibility check: Test suite and security results.
- Option Zero / Option Minus verdict: Why change beats "Do Nothing" and "Simplify Instead".
- Weighted score breakdown: `total = N` (must be >= 70 for `APPROVED`).
- Adoption and rollback plan: Exact ordered steps and revert command.
```

## 5. Apply, Verify, and Triage Compact Layouts

- **`apply-report.md`:** Starting commit, new branch, commit hash (or rollback status), drift check (`PASS`/`ABORT`), per-hunk results, verification summary, and `git diff --stat`.
- **`rollback-plan.md`:** Exact `git reset` / `git branch -D` commands and post-revert test command.
- **`verification-report.md`:** Scope (`base..HEAD`), 3x repro table, differential mutation kill rate, sibling sweep, benchmark delta, security check, and skeptical verdict.
- **`triage-plan.md`:** Summary counts, cycle/conflict alerts, Mermaid `flowchart TD` graph, wave tables, and copy-paste `/repokit-fix` / `/repokit-apply` commands.

## Audit Coverage Ledger

Use this section in `repo-audit-report.md`. Add one row for each skipped path and command.

| Item | Path, command, or count | Result or reason |
| --- | --- | --- |
| Source files | Scanned count / total count | Scope used for both counts |
| Skipped path | Directory or file | Reason for exclusion |
| Executed command | Exact command | Observed exit code |
| Blocked command | Exact command | `BLOCKED` and cause |

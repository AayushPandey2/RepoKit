---
name: repokit-verify
description: Run a read-only 6-gate differential verification in an isolated sandbox after fixes are applied and deliver concise verification-report.md and updated issue-registry.json in the conversation.
argument-hint: "[repository-path] [issue-registry] [bug-solution-report] [base-ref]"
---

# Post-Fix Differential Verification (6 Gates)

## Input Parameters

- **Repository Path:** Target repository path with applied fixes (default: current workspace root).
- **Issue Registry:** `issue-registry.json` or `pr-issue-registry.json` from conversation or a user-saved path (required unless `bug-solution-report.md` lists IDs and repro commands).
- **Bug Solution Report (Optional):** `bug-solution-report.md` or `apply-report.md` for baseline benchmarks and sibling sites.
- **Prior registry (optional)** Use `--baseline` with the registry from before the fix.
- **Base Ref (Optional):** Base ref before fixes (default: `HEAD~1`, or inferred from `apply-report.md`).

NOTE: Pause to ask only if neither an issue registry nor a bug report with repro commands was supplied.

## 1. Operating Rules

CAUTION: DO NOT CHANGE PRODUCTION FILES. RUN ALL TESTS AND MUTATIONS IN ISOLATED SANDBOXES.

CAUTION: DO NOT EXPOSE CREDENTIALS, CHANGE REMOTE REPOSITORIES, OR DAMAGE USER DATA.

1. Trust only observed results inside sandboxes from `scripts/isolate-repo.mjs`.
2. Run noisy tests and mutations via `node scripts/isolate-repo.mjs run-log` so full logs stay in `os.tmpdir()`.
3. Complete all 6 gates without asking for approval. Mark unrunnable checks `BLOCKED`.
4. Read [../references/report-templates.md](../references/report-templates.md) only at the final step. Deliver concise outputs in the conversation only.

## 2. Intake and Baseline Isolation

1. Record current `HEAD` hash, branch name, OS, and runtime versions.
2. Inspect modified files and line ranges via `git diff --unified=0 <Base Ref>..HEAD`.
3. Run `node scripts/isolate-repo.mjs snapshot --repo "<Repository Path>"` and `create --slot verify-main`.

## 3. Six Differential Verification Gates

1. **Gate 1 — 3x Reproduction Check:** Run every target `reproduction_command` and new regression test 3 times inside `verify-main`. Any failure marks the issue `REOPENED` or `PARTIAL`.
2. **Gate 2 — Differential Mutation Test:** Create `create --slot verify-mut`. Inject controlled faults only into changed lines and functions. Confirm tests kill injected faults and record kill rate. Downgrade to `PARTIAL` if a critical fault survives.
3. **Gate 3 — Sibling & Caller Sweep:** Re-test sibling sites and downstream callers listed in `bug-solution-report.md`.
4. **Gate 4 — Benchmark Delta:** Re-run baseline benchmarks against `<Base Ref>` (`create --slot verify-base`) and flag latency, memory, or I/O regressions.
5. **Gate 5 — Differential Security & Contract Audit:** Check changed paths for weakened input checks, API/schema breaks, or secret leaks in logs.
6. **Gate 6 — Skeptical Review & Registry Transition:** Challenge every passing claim. Set each verified issue `status` to `VERIFIED_FIXED`, `PARTIAL`, `REOPENED`, or `BLOCKED`, add `verification_evidence`, and set `source_command: "repokit-verify"`.

## 4. Check Reproduction and Registry Status

Review the reproduction commands before execution. Use only commands that you trust to run in a disposable working copy.
Use the same checks that failed before the fix.

```bash
node scripts/isolate-repo.mjs verify-repro --repo "$repo" --issues "$prior" --run "$run" --tail 10
node scripts/triage-graph.mjs --issues "$current" --baseline "$prior" --format markdown
```

A nonzero exit records a reproduction. Confirm that the failure matches the original symptom. Exit zero leaves the original reproduction unverified.
Set `VERIFIED_FIXED` only after all required checks pass. Use the registry diff to summarize changes. Use `--format json` for counts and issue IDs.
Use `--run` to keep the slot and logs until cleanup. Omit `--run` to remove them after the gate records the results.

## 5. Required Outputs and Completion Gate

Deliver ONLY these 2 concise outputs in the conversation (never save to disk automatically):
1. **`verification-report.md`** — Compact 6-gate summary formatted via `report-templates.md` (`<= 10`-line excerpts).
2. **`issue-registry.json`** — Updated array matching `schemas/issue-registry.schema.json` for `/repokit-triage` or `/repokit-fix`.

Before finishing, verify all gates:
1. All 6 differential gates completed (or marked `BLOCKED` with exact technical limits).
2. `node scripts/validate-outputs.mjs --type issue-registry` passes on the updated JSON.
3. `node scripts/isolate-repo.mjs verify-clean` passes and `cleanup` removes all sandboxes.

---
name: repokit-apply
description: Apply an approved implementation-guide.md or improvement-roadmap.md proposal onto a clean dedicated local git branch with pre-flight drift checks, per-hunk verification, and auto-rollback.
argument-hint: "[guide-or-roadmap] [repository-path] [branch-name] [proposal-id]"
---

# Guided Branch Application

## Input Parameters

- **Guide or Roadmap:** `implementation-guide.md` or `improvement-roadmap.md` from conversation or a user-saved path (required).
- **Repository Path:** Target git repository path (default: current workspace root).
- **Branch Name (Optional):** New dedicated local branch name (default: `repokit/apply-<id>`).
- **Proposal ID (Optional):** Target `PROP-[ID]` when applying from `improvement-roadmap.md`.

NOTE: Pause to ask only if neither a guide nor a roadmap entry was supplied.

## 1. Operating Rules

CAUTION: NEVER EDIT `main`, `master`, OR AN EXISTING BRANCH DIRECTLY. NEVER APPLY OVER UNCOMMITTED CHANGES.

CAUTION: NEVER PUSH TO ANY REMOTE REPOSITORY, EXPOSE CREDENTIALS, OR MODIFY USER DATA OUTSIDE THE NEW BRANCH.

1. Refuse to start if `git status --porcelain` is non-empty.
2. Create and switch to `repokit/apply-<id>` before editing any file.
3. Verify every target file, line range, and `Lines to Remove (Before)` block verbatim before editing. Abort on drift.
4. For `improvement-roadmap.md` items without exact code hunks, build and verify an exact hunk map first. Abort if ambiguous.
5. Run every `Immediate Check` and full verification command. Do not skip or invent results.
6. Read [../references/report-templates.md](../references/report-templates.md) only at the final step. Deliver concise reports in the conversation only.

## 2. Pre-Flight Drift and Baseline Check

1. Confirm `<Repository Path>` is a valid git repository with a reachable `HEAD` commit.
2. Confirm `git status --porcelain` is empty. Record the starting branch name and `HEAD` hash.
3. Run `git checkout -b <Branch Name>`.
4. Compare every hunk's `Lines to Remove (Before)` block against the live files on `<Branch Name>`.
5. If any mismatch occurs, switch back to the starting branch, delete `<Branch Name>`, and report exact drift.
6. Run the guide's baseline failing command (or baseline benchmark) and confirm the expected behavior.

## 3. Hunk Application and Auto-Rollback

1. Apply each numbered code hunk (`Remove`, `Replace`, or `Add`) in exact order.
2. Run each hunk's `Immediate Check` right after the edit and record exit code and key output.
3. Add all regression tests from the guide or proposal. Inspect `git diff` for unintended changes.
4. Run the full verification checklist (repro test, full test suite, linter, type checker, benchmark check).
5. If **all** mandatory gates pass: commit only the intended files locally on `<Branch Name>`. Do not push or merge.
6. If **any** mandatory gate fails: run `git reset --hard HEAD`, clean untracked files from this run, switch back to the starting branch, and delete `<Branch Name>`.

## 4. Required Outputs and Completion Gate

Deliver ONLY these 2 concise outputs in the conversation (never save report files to disk automatically):
1. **`apply-report.md`** — Starting commit, branch name, commit hash (or rollback status), drift result, per-hunk results, verification summary, and `git diff --stat`.
2. **`rollback-plan.md`** — Exact revert and branch-cleanup commands plus post-revert verification check.

Before finishing, verify all gates:
1. Clean working tree and dedicated branch verified before any edit.
2. Pre-flight drift check passed verbatim (or aborted cleanly with zero edits).
3. Changes committed locally on `<Branch Name>` after passing all gates, or cleanly rolled back on failure.
4. No remote repository modified or pushed, and `main`/`master` untouched.

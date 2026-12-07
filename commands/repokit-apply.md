---
name: repokit-apply
description: Apply an approved implementation-guide.md or improvement-roadmap.md proposal onto a clean dedicated local git branch with pre-flight drift detection, per-hunk checks, full verification, and automatic rollback on failure.
argument-hint: "[guide-or-roadmap] [repository-path] [branch-name] [proposal-id]"
---

# Guided Branch Application — Pre-Flight Drift Check, Verification, and Auto-Rollback

## Input Parameters

- **Guide or Roadmap:** `implementation-guide.md` (from `/repokit-fix`) or `improvement-roadmap.md` (from `/repokit-improve`), supplied in conversation context or via a user-saved file path (required).
- **Repository Path:** Target git repository path (default: current workspace or repository root).
- **Branch Name (Optional):** Dedicated local branch name to create (default: `repokit/apply-<id>`).
- **Proposal ID (Optional):** Required when applying a specific `PROP-[ID]` from `improvement-roadmap.md`.

NOTE: Only pause to ask the user if neither an `implementation-guide.md` nor an `improvement-roadmap.md` entry was supplied.

## 1. Objective and Operating Rules

Act as a principal release engineer and an independent verification engineer.

Apply an already-proven fix (`implementation-guide.md`) or approved improvement (`improvement-roadmap.md`) onto a **new dedicated local branch** with zero blind patching and zero unverified commits.

CAUTION: NEVER EDIT `main`, `master`, OR ANY EXISTING BRANCH DIRECTLY. NEVER FORCE-APPLY OVER UNCOMMITTED CHANGES.

CAUTION: NEVER PUSH TO ANY REMOTE REPOSITORY, EXPOSE CREDENTIALS, OR MODIFY USER DATA OUTSIDE THE DEDICATED BRANCH.

Follow these operating rules throughout execution:

1. Refuse to start if the repository has uncommitted changes (`git status --porcelain` is non-empty).
2. Create and switch to a fresh dedicated local branch (`repokit/apply-<id>`) before modifying any repository file.
3. Verify every target file, line range, and `Lines to Remove (Before)` context block verbatim before editing any file. Abort cleanly if drift is detected — never guess or fuzzy-patch.
4. When applying an `improvement-roadmap.md` proposal that does not already contain exact code hunks, derive and verify the exact hunk map before editing; if ambiguity exists, abort and recommend running `/repokit-fix` or refining the proposal.
5. Run every `Immediate Check` and every command in the Full Verification Checklist; do not fabricate or skip checks.
6. If any mandatory verification gate fails, automatically roll back the branch cleanly so no broken commits remain.
7. Deliver ONLY the 2 report outputs listed in Section 5 directly in the conversation (do not save report files to disk automatically).

## 2. Pre-Flight Safety and Drift Detection Gate

Complete all steps before editing any file:

1. Verify `<Repository Path>` is a valid git repository with a reachable `HEAD` commit.
2. Run `git status --porcelain` and confirm the working tree is completely clean. Record the starting branch name and `HEAD` commit hash.
3. Create and check out the dedicated local branch (`git checkout -b <Branch Name>`).
4. Inspect every edit hunk in the guide/roadmap against the live files on the new branch:
   - Confirm each target file exists (unless the action is `Add` for a new file).
   - Confirm each `Lines to Remove (Before)` block matches the live file verbatim (whitespace and context included).
   - If ANY file or block has drifted, stop immediately, switch back to the starting branch, delete the unused `repokit/apply-*` branch, and report the exact drift mismatch.
5. Run the guide's baseline failing command (or baseline benchmark) on the new branch and confirm the expected pre-fix behavior still reproduces.

## 3. Ordered Hunk Application and Per-Step Checks

Apply changes in strict execution order:

1. Apply each numbered code change hunk (`Remove`, `Replace`, or `Add`) exactly as specified.
2. Immediately after each hunk, run its `Immediate Check` command (when specified) and record the exact output.
3. Apply all regression test additions specified in the guide/proposal.
4. Inspect `git diff` to confirm zero unintended edits, leftover debug statements, or unrelated file changes.

## 4. Full Verification and Auto-Rollback Gate

1. Run every command in the Full Verification Checklist in order:
   - Target bug reproduction test (must now pass)
   - Full repository test suite
   - Linter and static checks
   - Type checker (where applicable)
   - Performance/benchmark check against baseline targets
2. If **all** mandatory gates pass:
   - Stage only the intended modified/added files and create a single clean local commit on `<Branch Name>`.
   - Record the new commit hash and final `git diff --stat`.
   - Do **not** push to any remote and do **not** merge into `main`/`master`.
3. If **any** mandatory gate fails:
   - Record the exact failing command and output.
   - Automatically revert uncommitted edits (`git reset --hard HEAD` and clean untracked files created by the run), switch back to the starting branch, and delete the failed `repokit/apply-*` branch (or mark it aborted if the user asked to preserve failure state).
   - Report the exact failure cause in `apply-report.md` and verify the starting branch is untouched.

## 5. Required Outputs (Strictly 2 Outputs — Conversation Only)

Deliver ONLY these 2 outputs directly in the conversation (clearly delimited by filename) — NEVER save report files to any folder or disk path automatically. After delivery, the user chooses whether and where to save the reports (only write report files to disk if the user explicitly asks to save them to a specific location). Do not leave extra report files inside the repository:

1. **`apply-report.md`** — Consolidated report containing starting commit/branch, dedicated local branch name and commit hash (or rollback status), pre-flight drift check log, per-hunk execution results, full verification command outputs, and `git diff --stat`.
2. **`rollback-plan.md`** — Exact commands to revert the local commit or delete the dedicated branch safely, plus post-merge monitoring and verification checks.

## 6. Strict Completion Gate

Do not finish until all conditions are true:

1. Clean working tree and dedicated local branch were verified before any edit.
2. Pre-flight drift check passed verbatim for every hunk (or cleanly aborted with zero edits).
3. Either every mandatory verification gate passed and changes are committed locally on `<Branch Name>`, OR auto-rollback restored the repository cleanly on failure.
4. No remote repository was modified or pushed to, and `main`/`master` is untouched.
5. Strictly 2 report outputs (`apply-report.md` and `rollback-plan.md`) are delivered in the conversation only (no report files written to disk without explicit user request).

Start with the Pre-Flight Safety and Drift Detection Gate.

---
name: repokit-verify
description: Run a strictly read-only 6-gate differential verification in an isolated sandbox after fixes are applied, delivering verification-report.md and an updated schema-valid issue-registry.json in the conversation.
argument-hint: "[repository-path] [issue-registry] [bug-solution-report] [base-ref]"
---

# Post-Fix Differential Verification — 6-Gate Re-Audit

## Input Parameters

- **Repository Path:** Target repository path containing the applied fix (default: current workspace or repository root).
- **Issue Registry:** `issue-registry.json` (or `pr-issue-registry.json`) from conversation context or a user-saved file path (required unless `bug-solution-report.md` provides exact issue IDs and reproduction commands).
- **Bug Solution Report (Optional):** `bug-solution-report.md` or `apply-report.md` from conversation context or a user-saved file path (used for baseline benchmarks, sibling sites, and regression test references).
- **Base Ref (Optional):** Base git ref/commit before the fix (default: `HEAD~1` when on a fix branch, or inferred from `apply-report.md` / `git diff`).

NOTE: Only pause to ask the user if neither an `issue-registry.json` nor a `bug-solution-report.md` with target reproduction commands was supplied.

## 1. Objective and Operating Rules

Act as an independent adversarial QA engineer, a performance engineer, a security auditor, and a skeptical reviewer.

Independently verify that applied fixes truly eliminate the tracked bugs, kill injected mutations, preserve benchmarks, protect sibling paths, and pass security boundaries.

CAUTION: DO NOT CHANGE PRODUCTION FILES DURING VERIFICATION. RUN ALL TESTS AND MUTATIONS IN ISOLATED COPIES VIA `scripts/isolate-repo.mjs` AND DELETE SANDBOXES AFTER RECORDING EVIDENCE.

CAUTION: DO NOT EXPOSE CREDENTIALS, CHANGE REMOTE REPOSITORIES, OR DAMAGE USER DATA.

Follow these operating rules:

1. Trust only observed execution outputs in an isolated sandbox — never assume a fix works from `git diff` alone.
2. Use `node scripts/isolate-repo.mjs snapshot` before starting, `create` for verification/mutation sandboxes, `verify-clean` at completion, and `cleanup` afterward.
3. Do not fabricate outputs, mutation kill counts, or benchmark numbers. If a gate cannot run, record the technical limit and mark it `BLOCKED`.
4. Complete all 6 verification gates without asking for unnecessary approval.
5. Validate the updated `issue-registry.json` with `node scripts/validate-outputs.mjs --type issue-registry`.
6. Deliver ONLY the 2 outputs listed in Section 5 directly in the conversation (do not save them to disk automatically).

## 2. Verification Intake and Baseline Isolation

1. Record the current `HEAD` commit hash, branch name, OS, and runtime versions.
2. Identify the exact changed files and modified line ranges against `<Base Ref>` (`git diff --unified=0 <Base Ref>..HEAD`).
3. Create a baseline snapshot and isolated sandbox using `node scripts/isolate-repo.mjs snapshot --repo "<Repository Path>"` and `create --slot verify-main`.
4. Confirm the full repository test suite runs inside `verify-main` and record baseline environment state.

## 3. Mandatory 6-Gate Differential Verification Protocol

### Gate 1 — 3x Reproduction Confirmation

1. Run the exact `reproduction_command` for every target issue in `issue-registry.json` inside the isolated sandbox **three consecutive times**.
2. Run all newly added regression tests three times.
3. Confirm consistent pass across all 3 runs; any intermittent failure marks the issue `REOPENED` (or `PARTIAL`).

### Gate 2 — Differential Mutation Testing on Changed Lines

1. Create a disposable mutation sandbox (`create --slot verify-mut`).
2. Inject controlled, realistic faults **specifically into the modified lines and functions** (e.g., inverted conditions, off-by-one boundaries, removed guards, altered return values).
3. Run the regression and unit tests after each mutation.
4. Record total mutants injected, mutants killed, kill rate (%), and any surviving mutant.
5. If a critical fault on the repaired path survives all tests, downgrade the issue to `PARTIAL` and document the missing assertion.

### Gate 3 — Sibling and Downstream Blast-Radius Sweep

1. Re-test every sibling site, helper caller, and downstream integration recorded in `bug-solution-report.md` or sharing patterns with the changed files.
2. Confirm no twin bug remains unpatched and no downstream caller broke.

### Gate 4 — Baseline vs. Post-Fix Benchmark Delta

1. Re-run the baseline performance, memory, startup, and I/O benchmarks (from `bug-solution-report.md` or measured against `<Base Ref>` in a separate `create --slot verify-base` sandbox).
2. Record side-by-side numbers and percentage deltas.
3. Flag any statistically meaningful latency, memory, or scaling regression.

### Gate 5 — Differential Security and Contract Audit

1. Inspect the changed code paths for weakened input validation, path traversal, injection vectors, unsafe defaults, or privilege/secret leaks in error logs.
2. Verify public APIs, CLI flags, schemas, and error formats remain backward compatible.
3. Run targeted negative/hostile input checks in the isolated sandbox.

### Gate 6 — Independent Skeptical Review and Registry Transition

1. Independently challenge every passing claim for false-positive tests, mocked-away assertions, or untested boundary conditions.
2. Update each tracked issue's `status` in `issue-registry.json`:
   - **`VERIFIED_FIXED`**: Passed Gates 1–5 with 3/3 repro passes and killed mutations.
   - **`PARTIAL`**: Repro passes, but sibling site, mutation kill gap, benchmark regression, or edge case failed.
   - **`REOPENED`**: Target failure still reproduces (consistently or intermittently) or a regression occurred.
   - **`BLOCKED`**: Required runtime/environment limit prevented verification.
   (Leave untouched unrelated issues at their prior status.)
3. Record exact verification evidence in each transitioned issue's `verification_evidence` field and set `source_command: "repokit-verify"`.
4. Run `node scripts/validate-outputs.mjs --type issue-registry` on the updated JSON and run `node scripts/isolate-repo.mjs verify-clean` + `cleanup`.

## 4. Independent Multi-Agent Review System

When subagents are available, split verification across isolated roles (Repro & Mutation Engineer, Sibling & Benchmark Analyst, Security & Skeptical Reviewer). Otherwise run each role as a separate pass and state this limit in `verification-report.md`.

## 5. Required Outputs (Strictly 2 Outputs — Conversation Only)

Deliver ONLY these 2 outputs directly in the conversation (clearly delimited by filename) — NEVER save them to any folder or disk path automatically. After delivery, the user chooses whether and where to save them (only write them to disk if the user explicitly asks to save them to a specific location). Do not create extra files or subfolders:

1. **`verification-report.md`** — Consolidated 6-gate verification report containing commit/diff scope, 3x reproduction logs, differential mutation kill table, sibling sweep results, baseline-vs-post-fix benchmark deltas, security/contract audit, skeptical verdict, and clean-repo proof.
2. **`issue-registry.json`** — Schema-validated updated JSON array transitioning verified issues to `VERIFIED_FIXED`, `PARTIAL`, `REOPENED`, or `BLOCKED` for direct handoff back to `/repokit-triage` or `/repokit-fix`.

## 6. Strict Completion Gate

Do not finish until all conditions are true:

1. All 6 differential verification gates are complete (or explicitly marked `BLOCKED` with technical limits).
2. Updated `issue-registry.json` passes `node scripts/validate-outputs.mjs --type issue-registry`.
3. `node scripts/isolate-repo.mjs verify-clean` confirms the production repository is untouched and all sandboxes are cleaned up.
4. Strictly 2 outputs (`verification-report.md` and `issue-registry.json`) are delivered in the conversation only (no output files written to disk without explicit user request).

Start with Verification Intake and Baseline Isolation, then execute all 6 gates.

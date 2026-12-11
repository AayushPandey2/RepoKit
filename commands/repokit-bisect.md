---
name: repokit-bisect
description: Find the first bad commit with Git bisect and a repeatable test.
argument-hint: "[--repo PATH] GOOD_REF REPRO_COMMAND"
---

# Regression Localization

Use this command when the commit that caused a regression is unknown. Use `/repokit-fix` if the user gives the root cause and asks for a fix.

## Verify the Endpoints

1. Resolve the known good ref and `HEAD` to commit hashes. Check that the good ref is an ancestor of `HEAD`.
2. Use [the sandbox tool](../scripts/isolate-repo.mjs) to create a clone slot. Run all checkouts and tests in that slot.
3. Inspect the test command. Use fixed inputs and a test result that distinguishes the target regression from setup errors.
4. Run the same reproduction command at both endpoints with `run-log`. Start bisect only if the good ref passes and `HEAD` fails with the target symptom.
5. If the preflight fails, record `BLOCKED` and state which condition failed.

## Find the Commit

1. In the clone, run `git bisect start <HEAD_HASH> <GOOD_HASH>`.
2. Run `git bisect run` through `run-log` with the reviewed test command. Use exit 0 for good and exit 1 for the target failure.
3. Use exit 125 for a revision that cannot run the test. Stop if Git gives more than one possible first bad commit.
4. Verify the reported commit and its relevant parent with the same test. Record the log summary and the smallest diff excerpt that shows the cause.
5. Run `git bisect reset` in the clone. Read [the report templates](../references/report-templates.md) at the reporting step.

## Complete the Report

1. Put the commit, diff excerpt, and execution log summary in `bisect-report.md`. Limit excerpts to 10 lines.
2. On separate lines, enter the fields `Culprit commit:` and `Reproduction verdict:`. Use a Git commit hash of 7 to 40 hexadecimal characters for the culprit.
3. Use `REPRODUCED`, `NOT_REPRODUCED`, or `BLOCKED` for the verdict. If the search stops before it finds a commit, record the reason and omit the hash.
4. Put the issue in `issue-registry.json`. Set `source_command` to `repokit-bisect`. Use an empty array if the run yields no finding.
5. Validate the registry with `validate-outputs.mjs --type issue-registry`. Validate a completed localization with `validate-outputs.mjs --type bisect-report`.
6. Run `verify-clean` and `cleanup` for the temporary run.
7. Send the two files in the conversation. Save them to disk only if the user asks.

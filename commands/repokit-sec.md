---
name: repokit-sec
description: Audit repository trust boundaries and verify security control failures with defensive tests.
argument-hint: "[--repo PATH] [SCOPE] [--deep]"
---

# Security Audit

Use this command for a repository security audit. Use `/repokit-pr` if the scope is one pull request diff.

## Prepare the Audit

1. Use `--repo` or the current directory. Record the scope and the Git revision.
2. Use [the sandbox tool](../scripts/isolate-repo.mjs) to capture a snapshot and create a temporary slot.
3. Use test accounts, synthetic secrets, and local fixtures. Keep credentials and production data out of logs and reports.

#### Default Mode (3 Iterations)

### Iteration 1 — Trust Boundaries

Identify entry points, untrusted inputs, data stores, and changes in privilege.
Trace data from each entry point to operations that use it.
Record the expected security controls and the source files that implement them.

### Iteration 2 — Control Review

Check authentication and authorization. Check the controls that prevent injection and path traversal.
Check source, configuration, and logs for secret leaks.
Review dependency declarations and lockfiles for risks.

### Iteration 3 — Evidence Review

Run defensive tests of the expected controls in the sandbox.
Set `CONFIRMED` only if a test in the sandbox shows that a control fails.
Record the expected result, the actual result, and the command.
Use `SUSPECTED` for findings with source evidence only.
Use `BLOCKED` when an environment limit prevents a test. Record the limit.

#### Deep Mode (8 Iterations)

Read [the deep security procedure](../references/deep-sec.md) only when the user requests Deep Mode.
If a session must pause, read [the checkpoint procedure](../references/checkpoint-protocol.md).

## Complete the Audit

1. Put findings, affected boundaries, evidence, and skipped checks in `security-audit-report.md`. Include one section for each iteration.
2. Put issue records in `security-findings.json`. Follow [the issue registry schema](../schemas/issue-registry.schema.json). Set `source_command` to `repokit-sec`.
3. Validate the report with `validate-outputs.mjs --type sec-report`. Add `--depth deep` for Deep Mode.
4. Validate the registry with `validate-outputs.mjs --type issue-registry`.
5. Run `verify-clean` and `cleanup` for the temporary run.
6. Send the two files in the conversation. Save them to disk only if the user asks.

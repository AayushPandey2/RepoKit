---
name: repokit-bench
description: Measure performance and scaling changes between two Git revisions.
argument-hint: "[--repo PATH] BASE..HEAD WORKLOAD [--deep]"
---

# Performance Comparison

Use this command to measure a change between two revisions. Use `/repokit-improve` for a request to propose improvements.

## Prepare the Comparison

1. Resolve both refs in `base..head` to commit hashes. Use `--repo` or the current directory.
2. Use [the sandbox tool](../scripts/isolate-repo.mjs) to create two clone slots for one run. Check out one commit in each slot.
3. Use identical inputs, setup, runtime settings, hardware, and measurement tools for both slots.
4. Specify small, medium, large, and worst-case workloads. Record sizes and seeds.
5. Record regression thresholds before measurement. Use the user thresholds if available. Otherwise, use 5% for a warning and 15% for failure.

#### Default Mode (2 Iterations)

### Iteration 1 — Baseline

Check that both revisions produce the expected results.
Measure latency, startup time, peak RSS, I/O counts, and output size for each workload.
Record units, the run count, and any warm-up runs. Keep cold startup samples separate.
Repeat each measurement at least three times. Compare median values for each metric.

### Iteration 2 — Comparison

Measure both revisions under the same conditions. Alternate the order of the revisions.
Calculate the change for each metric. Use the recorded thresholds to set the verdict.
Use `FAIL_REGRESSION` if a measured increase reaches the failure threshold. Use `WARN_REGRESSION` for a warning or a blocked comparison.
Use `PASS` when all required measurements pass.
If a baseline is zero, report the absolute change. Use `WARN_REGRESSION` for an increase unless the user gives an absolute limit.
Record the reason if a metric is `BLOCKED`.

#### Deep Mode (6 Iterations)

Read [the deep benchmark procedure](../references/deep-bench.md) only when the user requests Deep Mode.
If a session must pause, read [the checkpoint procedure](../references/checkpoint-protocol.md).

## Complete the Comparison

1. Put the method, measured changes, and verdict in `benchmark-report.md`. Include one section for each iteration.
2. Put the two commit hashes, run settings, workloads, sample values, units, thresholds, and verdict in `benchmark-results.json`. Use `null` for missing measurements and state the reason.
3. Include the verdict on its own line in the report. Use the field `Regression verdict:` followed by the verdict value.
4. Validate the report with `validate-outputs.mjs --type bench-report`. Add `--depth deep` for Deep Mode.
5. Run `verify-clean` and `cleanup` for the temporary run.
6. Send the two files in the conversation. Save them to disk only if the user asks.

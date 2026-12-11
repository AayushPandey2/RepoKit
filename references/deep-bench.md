# Deep Performance Comparison

Use the workload, measurement, and verdict rules in the [benchmark command](../commands/repokit-bench.md).

### Iteration 1 — Setup

Resolve the revisions. Set thresholds, inputs, sample counts, and controls. Check the correctness of the outputs from both revisions.

### Iteration 2 — Small Workload

Measure both revisions with the same small input. Record the startup and steady-state results.

### Iteration 3 — Medium Workload

Repeat the comparison with the medium input. Record all required metrics and sample counts.

### Iteration 4 — Large Workload

Repeat the comparison with the large input. Check variation between runs and compare RSS and I/O counts.

### Iteration 5 — Worst-Case Workload

Repeat the comparison with the specified worst-case input. Record timeouts, resource limits, and incomplete samples.

### Iteration 6 — Evidence Review

Repeat measurements near the thresholds. Verify the calculation and record the verdict. List incomplete comparisons.

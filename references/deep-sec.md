# Deep Security Audit

Use the rules and report requirements in the [security audit command](../commands/repokit-sec.md).

### Iteration 1 — Scope

Record assets, entry points, trust boundaries, and privileges. Identify the control at each boundary.

### Iteration 2 — Input Handling

Trace untrusted input through decoding, validation, and parsing. Check malformed inputs with local fixtures.

### Iteration 3 — Authentication

Check how the code establishes identity and validates session state. Run tests with synthetic identities.

### Iteration 4 — Authorization

Check permission decisions for each role and resource. Use local test accounts to verify the expected decisions.

### Iteration 5 — Operation Boundaries

Check how APIs pass data to interpreters and file services. Verify that the code enforces the permitted operation and directory.

### Iteration 6 — Secrets

Check source, configuration, error handling, and logs. Use dummy values in tests. Remove secret values from evidence.

### Iteration 7 — Dependencies

Check declared and locked versions. Record the source and date for each dependency risk. Record unavailable evidence as `BLOCKED`.

### Iteration 8 — Evidence Review

Repeat the defensive control tests in the sandbox. Check the observed result against the stated control. Record skipped checks and validate both deliverables.

# RepoKit Checkpoint and Resume Protocol

Load this file only when chunking a long run or resuming from a checkpoint.

## 1. When to Use Checkpoints

- **Default Mode (`2-3` iterations):** Run all iterations in one session. Do not emit a checkpoint unless the session must pause early.
- **Deep Mode (`6-12` iterations) on single-agent hosts:** Split long runs into **4-iteration chunks** (`1-4`, `5-8`, `9-12`). Start each chunk in a new conversation to prevent context rot.
- **Deep Mode with subagents:** Keep the coordinator lean with `<= 500`-token subagent summaries. Emit a checkpoint only if a session limit stops the run.

## 2. Emitting a Checkpoint

1. Deliver `repokit-checkpoint.json` directly in the conversation. Do not write the file to disk automatically.
2. Follow `schemas/checkpoint.schema.json`:
   - `schema_version`: `"1.0"`
   - `command`: `"repokit-analyze"` | `"repokit-fix"` | `"repokit-improve"` | `"repokit-pr"`
   - `repo_path`: Target repository path.
   - `repo_commit_hash`: Output of `git rev-parse HEAD` (or empty string if not a git repo).
   - `repo_dirty`: Boolean from `git status --porcelain`.
   - `completed_iterations`: Sequential array `[1..N]`.
   - `next_iteration`: `N + 1`.
   - `total_iterations`: Total planned iterations (`1..12`).
   - `depth`: `"default"` | `"deep"` | `"custom"`.
   - `baseline_metrics`, `tracked_items`, `open_hypotheses`, `environment_limits`, `created_at`.
3. Validate the JSON before output:
   `node scripts/validate-outputs.mjs --type checkpoint`
4. Clean up all temporary sandboxes before ending the chunk:
   `node scripts/isolate-repo.mjs cleanup --run <runId>`

## 3. Resuming from a Checkpoint

1. Validate the supplied checkpoint JSON with `node scripts/validate-outputs.mjs --type checkpoint`.
2. Check for code drift before continuing:
   `node scripts/isolate-repo.mjs check-drift --repo "<Repository Path>" --checkpoint -`
3. If `check-drift` exits with code `1`, stop and report the exact `HEAD` or dirty-state change. Do not mix stale findings with modified code.
4. Load `baseline_metrics` and `tracked_items` from the checkpoint, create a fresh sandbox, and start at `next_iteration`.

---
name: repokit-triage
description: Compute a deterministic dependency-ordered remediation wave plan from issue-registry.json (and optional improvement-roadmap.md) and deliver concise triage-plan.md and triage-queue.json in the conversation.
argument-hint: "[issue-registry] [improvement-roadmap] [repository-path]"
---

# Deterministic Dependency Triage

## Input Parameters

- **Issue Registry:** `issue-registry.json` or `pr-issue-registry.json` from conversation or a user-saved path (required).
- **Improvement Roadmap (Optional):** `improvement-roadmap.md` from `/repokit-improve` to schedule approved proposals after overlapping bug fixes.
- **Repository Path (Optional):** Target repository path (default: current workspace root) for command formatting.

NOTE: Pause to ask only if no issue registry was supplied.

## 1. Operating Rules

CAUTION: DO NOT CHANGE ANY REPOSITORY FILES. `/repokit-triage` IS READ-ONLY.

1. Validate the input JSON via `node scripts/validate-outputs.mjs --type issue-registry` before computing waves.
2. Use `node scripts/triage-graph.mjs` to compute waves, cycles, unblock counts, and file-overlap batches. Never guess order by hand.
3. Read [../references/report-templates.md](../references/report-templates.md) only at the final step. Deliver concise outputs in the conversation only.

## 2. Triage Workflow

1. Validate input `issue-registry.json` via `node scripts/validate-outputs.mjs --type issue-registry`. Report any dangling IDs or missing repro commands.
2. Run `node scripts/triage-graph.mjs --issues <path|-> [--roadmap <path>] [--repo "<Repository Path>"] --format json` to build `triage-queue.json`.
3. Run the same command with `--format markdown` to build `triage-plan.md` (summary, Mermaid graph, waves, and commands).
4. Validate `triage-queue.json` via `node scripts/validate-outputs.mjs --type triage-queue`.

## 3. Required Outputs and Completion Gate

Deliver ONLY these 2 concise outputs in the conversation (never save to disk automatically):
1. **`triage-plan.md`** — Compact wave schedule, Mermaid graph, cycle alerts, and copy-paste `/repokit-fix` and `/repokit-apply` commands.
2. **`triage-queue.json`** — Machine-readable queue matching `schemas/triage-queue.schema.json`.

Before finishing, verify all gates:
1. Input registry checked via `validate-outputs.mjs --type issue-registry`.
2. Waves, cycles, and file-overlap batches computed via `scripts/triage-graph.mjs`.
3. `triage-queue.json` passes `node scripts/validate-outputs.mjs --type triage-queue`.
4. Production repository is unchanged.

---
name: repokit-triage
description: Compute a deterministic dependency-ordered remediation and improvement wave plan from issue-registry.json (and optional improvement-roadmap.md), delivering triage-plan.md and triage-queue.json in the conversation.
argument-hint: "[issue-registry] [improvement-roadmap] [repository-path]"
---

# Deterministic Dependency Triage — Wave Ordering, Batching, and Execution Queue

## Input Parameters

- **Issue Registry:** `issue-registry.json` or `pr-issue-registry.json` from conversation context or a user-saved file path (required).
- **Improvement Roadmap (Optional):** `improvement-roadmap.md` from `/repokit-improve` (in conversation context or a user-saved file path) to merge approved improvements safely after overlapping bug fixes.
- **Repository Path (Optional):** Target repository path (default: current workspace or repository root) used to format ready-to-run `/repokit-fix` and `/repokit-apply` invocations.

NOTE: Only pause to ask the user if no `issue-registry.json` (or `pr-issue-registry.json`) was supplied.

## 1. Objective and Operating Rules

Act as a principal engineering program lead and release orchestrator.

Transform raw tracked issues (and optional approved improvement proposals) into a **deterministic, conflict-free execution sequence** using RepoKit's graph engine — never by guessing dependency order manually.

CAUTION: DO NOT CHANGE ANY REPOSITORY FILES. `/repokit-triage` IS STRICTLY READ-ONLY.

Follow these operating rules:

1. Validate the input `issue-registry.json` via `node scripts/validate-outputs.mjs --type issue-registry` before building the graph.
2. Use `node scripts/triage-graph.mjs` to compute topological waves, cycle detection, `direct_unblocks`, `transitive_unblocks`, shared-file / shared-root-cause batching, and bug-before-improvement ordering.
3. Never ignore a dependency cycle; surface every cycle explicitly in a dedicated cycle-resolution wave.
4. Keep overlapping files in the same wave serialized inside one batch, and flag only genuinely file-disjoint batches as `parallel_safe: true`.
5. Validate the produced `triage-queue.json` via `node scripts/validate-outputs.mjs --type triage-queue`.
6. Deliver ONLY the 2 outputs listed in Section 3 directly in the conversation (do not save them to disk automatically).

## 2. Deterministic Triage Workflow

1. **Validate Input Registry:**
   - Pass the input `issue-registry.json` to `node scripts/validate-outputs.mjs --type issue-registry`.
   - If validation fails (dangling `blocking_ids`, duplicate IDs, missing repro command on `CONFIRMED` issues), surface the exact schema/semantic errors and resolve or note them clearly.
2. **Compute Graph & Waves:**
   - Run `node scripts/triage-graph.mjs --issues <path|-> [--roadmap <path>] [--repo "<Repository Path>"] --format json` to produce `triage-queue.json`.
   - Run `node scripts/triage-graph.mjs --issues <path|-> [--roadmap <path>] [--repo "<Repository Path>"] --format markdown` to generate the base `triage-plan.md` (with Mermaid `flowchart TD` DAG, waves, cycle/conflict alerts, and ready-to-run commands).
3. **Validate Queue & Enrich Plan:**
   - Validate `triage-queue.json` via `node scripts/validate-outputs.mjs --type triage-queue`.
   - Review the wave schedule, add concise engineering notes explaining why high-unblocking batches come first and how to run parallel-safe waves safely (e.g., separate branches/subagents), and keep zero production files modified.

## 3. Required Outputs (Strictly 2 Outputs — Conversation Only)

Deliver ONLY these 2 outputs directly in the conversation (clearly delimited by filename) — NEVER save them to any folder or disk path automatically. After delivery, the user chooses whether and where to save them (only write them to disk if the user explicitly asks to save them to a specific location). Do not create extra files or subfolders:

1. **`triage-plan.md`** — Human-ready execution roadmap with executive summary, Mermaid `flowchart TD` dependency DAG, cycle/overlap alerts, wave-by-wave batch tables, excluded/non-actionable issue breakdown, and copy-paste `/repokit-fix` and `/repokit-apply` commands.
2. **`triage-queue.json`** — Machine-readable JSON queue strictly matching `schemas/triage-queue.schema.json`.

## 4. Strict Completion Gate

Do not finish until all conditions are true:

1. Input `issue-registry.json` passed `validate-outputs.mjs --type issue-registry` (or exact input defects were reported).
2. Dependency waves, cycle checks, and file-overlap batching were computed via `scripts/triage-graph.mjs`.
3. Output `triage-queue.json` passed `node scripts/validate-outputs.mjs --type triage-queue`.
4. Strictly 2 outputs (`triage-plan.md` and `triage-queue.json`) are delivered in the conversation only (no output files written to disk without explicit user request).
5. The production repository is completely unchanged.

Start by validating the input registry and running `scripts/triage-graph.mjs`.

---
name: repokit-triage
description: Compute a deterministic dependency-ordered remediation and improvement wave plan from issue-registry.json (and optional improvement-roadmap.md), delivering triage-plan.md and triage-queue.json in the conversation. Use for /repokit-triage.
---

# `/repokit-triage`

Read [RepoKit invariants](../../SKILL.md) and [the complete triage protocol](../../commands/repokit-triage.md) before starting. Use `scripts/triage-graph.mjs` to compute waves, cycles, and file-overlap batches and deliver strictly `triage-plan.md` and `triage-queue.json` in the conversation.

## Example

```markdown
/repokit-triage issue-registry.json improvement-roadmap.md .
```

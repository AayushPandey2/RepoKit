---
name: repokit-improve
description: Run a 3-iteration anti-bloat repository improvement evaluation by default (or 10 iterations for explicit deep analysis) with isolated prototypes and benchmarks, delivering improvement-roadmap.md and rejected-proposals.md in the conversation. Use for /repokit-improve or evidence-based refactoring/feature evaluation; not for quick edits.
---

# `/repokit-improve`

Read [RepoKit invariants](../../SKILL.md) and [the complete improvement protocol](../../commands/repokit-improve.md) before starting. Run 3 iterations by default (or 10 when deep analysis is requested, or custom N), apply the Anti-Bloat Gate, and deliver strictly `improvement-roadmap.md` and `rejected-proposals.md` in the conversation.

## Example

```markdown
/repokit-improve . "latency and developer experience"
```

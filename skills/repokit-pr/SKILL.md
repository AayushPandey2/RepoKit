---
name: repokit-pr
description: Run a strictly read-only 2-iteration adversarial PR and diff audit by default (or 6 iterations for explicit deep analysis) with Anti-Bloat Gate and differential mutation check, delivering pr-audit-report.md and pr-issue-registry.json in the conversation. Use for /repokit-pr or pre-merge diff audits; not for full-repo audits.
---

# `/repokit-pr`

Read [RepoKit invariants](../../SKILL.md) and [the complete PR-audit protocol](../../commands/repokit-pr.md) before starting. Run 2 iterations by default (or 6 when deep analysis is requested, or custom N) in isolated sandboxes and deliver strictly `pr-audit-report.md` and `pr-issue-registry.json` in the conversation.

## Example

```markdown
/repokit-pr main..HEAD .
```

---
name: repokit-pr
description: Review one pull request diff in 2 iterations. Use 6 iterations when the user requests Deep Mode. Return pr-audit-report.md and pr-issue-registry.json in the conversation.
---

# `/repokit-pr`

Read [RepoKit invariants](../../SKILL.md) and [the PR-audit protocol](../../commands/repokit-pr.md) before starting. Run 2 iterations by default (or 6 for deep analysis) in isolated sandboxes. Deliver concise `pr-audit-report.md` and `pr-issue-registry.json` in the conversation.

## Example

```markdown
/repokit-pr main..HEAD .
```

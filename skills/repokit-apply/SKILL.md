---
name: repokit-apply
description: Apply an approved implementation-guide.md or improvement-roadmap.md proposal onto a clean dedicated local git branch with pre-flight drift detection, per-hunk checks, and auto-rollback on failure. Use for /repokit-apply; not for unverified ad-hoc edits.
---

# `/repokit-apply`

Read [RepoKit invariants](../../SKILL.md) and [the complete branch-application protocol](../../commands/repokit-apply.md) before starting. Verify clean tree and verbatim hunk match on a new dedicated local branch, never push, and deliver strictly `apply-report.md` and `rollback-plan.md` in the conversation.

## Example

```markdown
/repokit-apply implementation-guide.md . repokit/apply-issue-001
```

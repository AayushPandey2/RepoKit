---
name: repokit-apply
description: Apply an approved implementation-guide.md or improvement-roadmap.md proposal onto a clean dedicated local git branch with pre-flight drift checks, per-hunk verification, and auto-rollback on failure. Use for /repokit-apply; not for unverified ad-hoc edits.
---

# `/repokit-apply`

Read [RepoKit invariants](../../SKILL.md) and [the branch-application protocol](../../commands/repokit-apply.md) before starting. Check clean tree and verbatim hunks on a dedicated local branch. Deliver concise `apply-report.md` and `rollback-plan.md` in the conversation.

## Example

```markdown
/repokit-apply implementation-guide.md . repokit/apply-issue-001
```

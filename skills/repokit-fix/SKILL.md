---
name: repokit-fix
description: Run a 3-iteration root-cause bug optimization and dry-run-verified implementation guide workflow by default (or 12 iterations for explicit deep analysis), delivering bug-solution-report.md and implementation-guide.md in the conversation. Use for /repokit-fix or deep multi-candidate bug resolution; not for quick typo or one-line edits.
---

# `/repokit-fix`

Read [RepoKit invariants](../../SKILL.md) and [the complete bug-optimization protocol](../../commands/repokit-fix.md) before starting. Run 3 iterations by default (or 12 when deep analysis is requested, or custom N), dry-run the guide, and deliver strictly `bug-solution-report.md` and `implementation-guide.md` in the conversation.

## Example

```markdown
/repokit-fix ISSUE-001 .
```

---
name: repokit-analyze
description: Run a 3-iteration adversarial repository audit by default (or 12 iterations for explicit deep analysis) that proves defects with reproducible failures and delivers repo-audit-report.md and issue-registry.json in the conversation. Use for /repokit-analyze or full-repository defect audits; not for quick code explanations or single-PR diffs.
---

# `/repokit-analyze`

Read [RepoKit invariants](../../SKILL.md) and [the complete audit protocol](../../commands/repokit-analyze.md) before starting. Run 3 iterations by default (or 12 when deep analysis is requested, or custom N) in isolated sandboxes and deliver strictly `repo-audit-report.md` and `issue-registry.json` in the conversation.

## Example

```markdown
/repokit-analyze . full-repo
```

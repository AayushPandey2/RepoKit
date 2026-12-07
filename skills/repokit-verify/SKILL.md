---
name: repokit-verify
description: Run a strictly read-only 6-gate post-fix verification (3x repro, differential mutation testing, sibling sweep, benchmark delta, security audit) in an isolated sandbox, delivering verification-report.md and updated issue-registry.json in the conversation. Use for /repokit-verify.
---

# `/repokit-verify`

Read [RepoKit invariants](../../SKILL.md) and [the complete verification protocol](../../commands/repokit-verify.md) before starting. Run all 6 differential gates in isolated sandboxes and deliver strictly `verification-report.md` and updated `issue-registry.json` in the conversation.

## Example

```markdown
/repokit-verify . issue-registry.json bug-solution-report.md
```

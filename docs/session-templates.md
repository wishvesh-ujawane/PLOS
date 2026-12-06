> **Superseded (6 Dec 2026, ADL #40).** Agent sessions now start from `AGENTS.md` and the root source-of-truth documents. Kept for history only.

Type 1 — Build Session (most common)

Use when: you're building a milestone

Start of session prompt:
"Read AGENT.md. We are working on PLOS milestone [M x.x].
Read [relevant sub-agent].agent.md for context.
Do not touch any other module. Follow Think→Plan→Validate→Develop→Confirm→Push."
One milestone. One agent. One session. Done.


------

Type 2 — Audit + Sync Session (every 3–4 milestones)

Use when: multiple milestones are done, agents may be drifting

Start of session prompt:
"Read Agent Audit.agent.md. Run a full audit against the current codebase.
After the audit, apply all non-architectural updates to agent files directly.
Flag architectural decisions for my review. Update the Current Reality Snapshot.
Set the next audit trigger milestone."


-----


Type 3 — Test Session (before any milestone is marked complete)

Use when: a module or full flow needs verification

For module testing:
"Read Agent Test Module.agent.md. Run module tests for [module name].
Report pass/fail. Do not fix — only report. I will open a Build Session to fix."
---
For E2E testing:
"Read Agent Test E2E.agent.md. Run full E2E flow from login through [feature].
Report any broken flows with exact steps to reproduce."
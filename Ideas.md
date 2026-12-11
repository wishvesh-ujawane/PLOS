# Ideas backlog

| | |
|---|---|
| **Purpose** | Ideas to consider for PLOS. An idea is in scope only once it is scheduled |
| **Sources** | #1–#4: comparison with [LifeOS](https://github.com/danielmiessler/LifeOS) (Daniel Miessler's AI harness), 8 Dec 2026. #5–#24: "PLOS Autopilot" brainstorm, 11 Dec 2026 (owner wants the AI to create goals, routines and daily tasks and drive the day) |
| **Status values** | **New** = proposed for the next releases, waiting for the owner's review · **Backlog** = worth doing, parked for later · **Scheduled** = added to [PRD.md](PRD.md) and [docs/IMPLEMENTATION-PLAN.md](docs/IMPLEMENTATION-PLAN.md) · **Done** |

## Index

| # | Idea | Status | Suggested release |
|---|---|---|---|
| 1 | Checkable "done" criteria for goals | Done (F7) | — |
| 2 | Show the evidence behind every suggestion | Done (F8) | — |
| 3 | Learn from every weekly review | Done (F9) | — |
| 4 | "Doctor" System health page | Done (F10) | — |
| 5 | Goal planner: goal → milestones → weekly targets → tasks | Done (R2a, 11 Dec 2026) | R2a |
| 6 | Routine designer (AI proposes routine changes) | Done (R2a, 11 Dec 2026) | R2a |
| 7 | Habits for every pillar | Done (R2a, 11 Dec 2026) | R2a |
| 8 | Morning plan ready each day | New | R2b |
| 9 | Live "Now" prompts and Now card | New | R2b |
| 10 | Auto re-plan after a missed block | New | R2b |
| 11 | Weekly planning after the review | New | R2c |
| 12 | Learning loop: planned vs actual | New | R2c |
| 13 | Autonomy setting per pillar | New | R2c |
| 14 | Daily load cap (stop rushing) | New | R2c |
| 15 | Idea parking and one business focus | New | R2c |
| 16 | Sell before build | New | R2c |
| 17 | Bedtime guard | New | R2c |
| 18 | Big-purchase pause and weekly spending summary | Backlog | Later |
| 19 | Relationship rhythms | Backlog | Later |
| 20 | Exam study plan worked back from the date | Backlog | Later |
| 21 | Planning commands in chat | Backlog | Later |
| 22 | Daily plan score on the Board | Backlog | Later |
| 23 | Google Calendar sync (moved earlier) | Backlog | R3 |
| 24 | Android "Now" widget | Backlog | R3 |

**Suggested order:** R2a builds the plan (5–7), R2b drives the day (8–10), R2c closes the loop and adds guardrails (11–17), R3 adds calendar and phone (23–24). Ideas 18–22 can be picked up at any point.

---

## 1. Checkable "done" criteria for goals and business stages

**Status:** Done (F7, 9 Dec 2026)

**From LifeOS:** every project has an "ISA" document. It states what the ideal end state looks like, as a list of criteria that can each be marked verified or open (for example "3 of 5 verified").

**For PLOS:**
- Give each goal and each business stage an optional list of pass/fail criteria.
- Show progress as "criteria met / total" next to the existing progress value.
- When every criterion is met, nudge to mark the goal done or move the business to its next stage.

**Fits with:** PRD §7.5 Goals, §7.10 Businesses (stage checklist), §8.6 Business detector "stage checklist complete".

---

## 2. Show the evidence behind every suggestion

**Status:** Done (F8, 9 Dec 2026)

**From LifeOS:** "No evidence, no claim." Every result names the proof behind it.

**For PLOS:**
- Every Board item, nudge and AI suggestion links to the data that caused it. For example: the overdue task, the budget line at 92%, the last 7 nights of sleep.
- Add a "Why am I seeing this?" panel showing the ranking factors (urgency, importance, pillar neglect, time fit, effort).

**Fits with:** PRD §3 principle 4 "Show the evidence", §8.3 next-best-action ranking, §7.1 Life Board.

---

## 3. Learn from every weekly review

**Status:** Done (F9, 9 Dec 2026)

**From LifeOS:** "Learn from every run." Lessons from each run are written back into the system so the next one starts better.

**For PLOS:**
- When a weekly review is saved, the AI proposes lessons: what worked, what pulled you off track, and patterns across weeks.
- Lessons are stored as memories (PREFERENCE or CONTEXT, linked to a pillar) and follow the normal approval rules for sensitive items.
- Use these lessons when ranking actions and drafting the next weekly review.

**Fits with:** PRD §7.4 Weekly Review, §8.2 Memory (FR-AIM-02 extraction after a review save), Phase 10 (AI brain), Phase 11 (Reflect).

---

## 4. A "Doctor" health page for PLOS itself

**Status:** Done (F10, 9 Dec 2026)

**From LifeOS:** a `Doctor` tool checks each part of the system. Every failed check shows how to fix it. Features that are switched off are clearly labelled instead of failing silently.

**For PLOS:** a Settings → System health page with one row per check, each marked OK, warning or off, plus a fix hint:
- Finance Clarity import and Master Planner sync (how old the last data is)
- Scheduled jobs (last run of each job)
- AI gateway (Portkey reachable, last error)
- Email (Resend)
- Database backup age
- Pending approvals and memories waiting for review

**Fits with:** PRD §8.6 detectors "scheduled jobs not running", "last database backup >35 days ago", "stale import", Phase 12 (Notifications and scheduled jobs), Phase 13 (Settings completion and operations).

---

# PLOS Autopilot (11 Dec 2026)

**Owner wish:** "PLOS AI automatically creates my goals, routines and daily tasks, and drives my life: do this at this time to improve my life."

**Today (after MVP):** PLOS suggests and the owner decides. The AI can create tasks and ideas (tier 1, with undo), propose goals, Health habits, business steps, people and key dates (tier 2), and re-plan movable blocks. It **can't** break a goal into a plan, propose habits outside Health, change the routine (tier 3 "changing settings"), build the day by itself, or prompt when a block starts.

**The loop these ideas build** (the "propose, then you approve" rule and the PRD §8.4 tiers stay):

```
Profile + priorities + reviews
  → Goal plan (90-day focus → goals → milestones → weekly targets)      #5, #11
  → Routine (time blocks + habits)                                       #6, #7
  → Daily plan, ready at 6:30 AM, one-tap accept                         #8
  → Live prompts: "5:00 PM · 30-min walk · Done / Snooze / Skip"         #9, #10
  → Learn: what got done, when, how long it really took                  #12
  → Sunday review tunes next week                                        #11
```

---

## A. The Autopilot loop

## 5. Goal planner: goal → milestones → weekly targets → tasks

**Status:** Done (R2a, 11 Dec 2026; PRD FR-GOL-04). Weekly targets are repeating tasks linked to the goal rather than a new table.

**Idea:** the AI turns each goal into a plan: "done when" criteria, dated milestones, a weekly target (for example "3 study sessions") and the repeating tasks or habits that deliver it, each placed in a fitting routine slot.

**For PLOS:**
- "Plan this goal" on a goal, and automatically after a goal is approved. The plan is one proposal in Approvals; accept all or some.
- New weekly targets per goal (count or minutes), shown as "2 of 3 this week" on the goal and the pillar page.
- Example: "Pass CCAR-P by 31 Dec" → topics spread over the remaining weeks, sessions in the 10:00–11:30 PM slot.
- A goal with no plan or no weekly activity feeds the existing "stale goal" detector.

**Needs:** new action `goal.plan` (tier 2); a weekly-target table; goal measures use it. **Fits with:** PRD §7.5 (FR-GOL-01..03), §8.4, §8.6.

## 6. Routine designer (AI proposes routine changes)

**Status:** Done (R2a, 11 Dec 2026; PRD FR-PLN-11). Add or move only; never delete.

**Idea:** the AI proposes changes to the routine templates from the profile, priorities and what actually happens. For example: an Exercise block 5–6 PM on four weekdays, a family-time block, a hard stop for side projects before bedtime.

**For PLOS:**
- Proposals show a before/after of the template per work mode and go to Approvals.
- Only future days change (FR-PLN-03 stays).

**Needs:** a PRD §8.4 change: editing the **routine** moves from tier 3 ("changing settings") to tier 2. Every other setting stays tier 3. **Fits with:** PRD §7.20 FR-PLN-02, §8.4.

## 7. Habits for every pillar

**Status:** Done (R2a, 11 Dec 2026; PRD FR-HAB-02). Habits now have days of the week and a time of day; the "minimum version" for bad days is still open.

**Idea:** today the AI can only propose Health habits (`habit.step`). Let it propose a habit for any pillar, with days, time of day, a linked routine block and a **minimum version** for bad days (for example "10-minute walk" instead of the full workout).

**Examples from the profile:** drink water, call parents every 2 days, daily time with the kids, a weekly outreach session for the chosen business.

**Needs:** `habit.create` (tier 2; health/people wording keeps its approval group). **Fits with:** PRD §7.8 FR-HAB-01, §8.4.

## 8. Morning plan ready each day

**Status:** New

**Idea:** the 6:30 AM morning job also builds a **draft** of today's plan: the suggested One Thing, tasks picked from this week's targets (#5) and the ranking, already placed in blocks by the existing placement rules. "Plan your day" becomes a review: accept with one tap, or change it.

**Needs:** morning job writes a draft plan (nothing applied until accepted, unless #13 allows it). **Fits with:** PRD FR-PLN-06, FR-PLN-10, §8.5 morning brief.

## 9. Live "Now" prompts and Now card

**Status:** New

**Idea:** PLOS tells you what to do at that moment.
- A push notification when a block starts: "5:00 PM · Exercise · 30-minute walk", with **Done / Snooze 15 min / Skip** buttons in the notification.
- A "Now" card at the top of the Board: the current block, its first step, a start button and a timer.
- Quiet hours are respected; you choose which block types send prompts.

**Needs:** a new notification type (block start), notification actions in `public/sw.js`, an endpoint to mark a block done or snoozed from the notification. **Fits with:** PRD §7.18 Notifications, FR-PLN-07.

## 10. Auto re-plan after a missed block

**Status:** New

**Idea:** when a block is skipped or its time passes without "Done", the rest of the day is re-planned automatically: missed tasks move to the next fitting free slot, or to tomorrow if there's no room. Only movable blocks change; you get one notification with Undo.

**Needs:** reuse the re-plan rules (FR-PLN-06), as tier 1 with undo. **Fits with:** PRD FR-PLN-04/06, §8.4.

## 11. Weekly planning after the review

**Status:** New

**Idea:** when the Sunday review is finalised, the AI proposes next week: weekly targets per goal (#5), focus pillar tasks, and how they spread across the days. It checks the total against the **free hours the routine actually has**, and trims it if it doesn't fit.

**Fits with:** PRD §7.4 (FR-REV-03), F9 lessons, #14.

## 12. Learning loop: planned vs actual

**Status:** New

**Idea:** PLOS learns how you really work.
- Compares planned time with actual time (block done times, task estimates).
- Learns the best time of day per kind of work (for example deep work done late at night, exercise skipped on WFO days).
- Adjusts default estimates and the ranking's time fit, and writes findings to the profile's "How I work best" and "Patterns" sections (as AI revisions, FR-PRF-04).

**Fits with:** PRD §7.21, §8.3 (time fit), F9 lessons.

## 13. Autonomy setting per pillar

**Status:** New

**Idea:** Settings → AI: for each pillar choose **Suggest only** (today's behaviour), **Auto with undo** or **Autopilot** (morning plan applied automatically; re-plans applied without asking, with undo).

**Rules:** tier 3 never changes. Money, medical, people and goal changes always stay tier 2, whatever the setting. **Fits with:** PRD §8.4.

## B. Guardrails for the patterns that hold me back

These come from the profile (§14 "Patterns that hold me back" and §15 "How I want PLOS to help me").

## 14. Daily load cap (stop rushing)

**Status:** New

**Idea:** planned work for a day can't exceed free time minus a buffer (for example 20%). When it would, PLOS asks what to drop or move, instead of packing the day. One deep-work task at a time; no stacked focus blocks without a break.

**Fits with:** PRD FR-PLN-06/10; profile "Rushing" pattern.

## 15. Idea parking and one business focus

**Status:** New

**Idea:**
- A new idea (from chat, inbox or a new project) is **parked for 14 days** before it can become a project. After that, the AI asks once whether it still matters.
- One business is the 90-day focus. The AI pushes back on projects or tasks for other businesses and says why.

**Fits with:** PRD §7.7 Inbox (Parked), §7.10 Businesses, 90-day focus; profile "Shiny-object habit".

## 16. Sell before build

**Status:** New

**Idea:** for the focus business, marketing, user and sales tasks rank above building tasks, and the business coach proposes them first. A weekly "outreach done?" KPI shows on the business page and in the review.

**Fits with:** PRD §8.3 ranking, FR-BIZ coach, KPIs; profile "Build instead of sell".

## 17. Bedtime guard

**Status:** New

**Idea:** a wrap-up prompt 15 minutes before the target bedtime (11 PM); side-project blocks can't be planned past it; the sleep pattern shows in the review.

**Fits with:** PRD §7.11 Health, #9; profile "Late nights".

## C. Module extras

## 18. Big-purchase pause and weekly spending summary

**Status:** Backlog

**Idea:** a planned purchase over a set amount gets a 48-hour pause and a reminder before it's done; a short weekly "where the money went" summary by category versus budget. No product or investment advice (PRD §15.3).

**Fits with:** PRD §7.9 Finance detectors; profile "Money" pattern.

## 19. Relationship rhythms

**Status:** Backlog

**Idea:** a contact rhythm per person (parents every 2 days, a monthly visit to Salekasa) with a reminder when it's due, and prep tasks (gift, plan) a set number of days before each key date.

**Fits with:** PRD §7.12 Relationships ("out of touch" detector), key dates.

## 20. Exam study plan worked back from the date

**Status:** Backlog

**Idea:** for a certification with an exam or voucher date, the AI builds a study plan backwards from it (topics, mock tests, revision week) and places sessions in learning slots. Uses #5.

**Fits with:** PRD §7.13 Learning and Career (voucher and exam detectors).

## 21. Planning commands in chat

**Status:** Backlog

**Idea:** "Plan my week", "I have 45 free minutes, what should I do?", "Move my evening, I have a meeting at 7". Each answer is a plan or proposal you can accept in chat.

**Fits with:** PRD §7.15 Chat, FR-PLN-06.

## 22. Daily plan score on the Board

**Status:** Backlog

**Idea:** a small daily score: planned blocks done / planned, and the One Thing done or not, with a weekly trend. This is a **plan-completion** score, not the composite "life score" that PRD §15.3 keeps out of scope.

**Fits with:** PRD §7.1 Board, §16 "Planning" success metric.

## 23. Google Calendar sync (moved earlier)

**Status:** Backlog

**Idea:** read-only calendar sync so office meetings (for example the 7–8 PM calls) block the plan automatically and the AI never plans over them. Already listed under "Later" in PRD §15.2; this proposes moving it to R3.

## 24. Android "Now" widget

**Status:** Backlog

**Idea:** a home-screen widget showing the current block and next step, with Done / Snooze. Depends on the Expo mobile app (PRD §15.2 R3, ADL #39).

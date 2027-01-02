# PRD: PLOS v2 (Personal Life Operating System)

| | |
|---|---|
| **Document** | Product Requirements Document, the source of truth for coding agents |
| **Product** | PLOS v2: a rebuild of `C:\PLOS` that puts the Life Board front and centre |
| **Owner** | Wishvesh Ujawane |
| **Status** | Approved for build. All assumptions confirmed and decisions D1–D14 resolved by the owner on 6 Dec 2026 (§17–§18). D15 (Android app, §7.22) added by the owner on 17 Dec 2026, D16 (Enhancement V2) on 22 Dec 2026. What is built next is in `docs/USER-STORIES-V2.md` |
| **Labels** | **[A#]** = assumption · **[D#]** = decision needing approval · MUST / SHOULD = priority |
| **Precedence** | PRD (scope) → `docs/AGENT-ARCHITECT.md` ADLs (architecture) → module agent files. If code and this PRD disagree, the PRD wins until it is changed. |

---

## 1. Summary

PLOS v2 is a single AI-powered personal system that runs your life across **8 pillars** from one screen, the **Life Board**. It brings together data from the apps you already use: Finance Clarity for daily spending and the Master Financial Planner for investments and loans. It also keeps track of your businesses, health, relationships and goals. It remembers what matters about you, creates and ranks your todos, and tells you what to do next. Anything sensitive needs your approval first.

**Pillars (fixed set, renameable):** Health · Finance · Career · Business / Side income · Relationships / Family · Learning · Mind / Self · Home

---

## 2. Problem, value proposition and target users

### 2.1 Problem
- **Life data is spread across disconnected tools:**
  - Life-Board: a single HTML file that saves to one device
  - Finance Clarity: an Android app that keeps data on the phone
  - Master Financial Planner: saves to the browser only
  - PLOS v1: many modules, mostly used on their own

  None of these see each other's data.
- **Plans drift from reality, and nothing notices:**
  - Planned spending differs from actual spending.
  - Goals are written down but never measured.
  - Side projects have no revenue view.
  - Health has no routine.
- **Decisions are made in your head.** No tool answers "what should I do next, given everything?"
- **Context is lost.** Every AI chat starts from zero unless the context is pasted in by hand (for example, Life-Board's "Copy my week for AI").

### 2.2 Value proposition
**One board, one brain.** PLOS knows your goals, numbers, routine and people. Every day it gives you the few next actions that move every pillar forward, and it shows the evidence behind each one.

| Today | With PLOS v2 |
|---|---|
| 4 apps, no shared data | One Board fed by imports from the apps you already use |
| AI chat with no memory | AI with a persistent, reviewable memory of you |
| You decide what to do from scratch | A ranked "Do now / Today" list, with a reason for each item |
| Goals not measured | Goals linked to real money, habits, health and business numbers |
| Weekly review done by hand | A weekly review per pillar that the AI drafts and you confirm |

### 2.3 Target users
| User | Description | In MVP |
|---|---|---|
| **Primary: the owner** | Working professional in India (Asia/Kolkata, INR). Day job plus several side businesses, young family, finance goals. Uses Android phone + Windows desktop | Yes |
| Future: other individuals | Similar professionals, if PLOS is productised | No **[D3]** |

**[A1]** There is one real user. The data model stays strictly per-user, so multi-user remains possible later.

---

## 3. Product principles
1. **The Board comes first.** Every module feeds the Board. A feature that never shows up on the Board needs a reason to exist.
2. **Enter data once.** Spending is entered in Finance Clarity. Investments, assets and loans are entered in the Master Planner. PLOS imports them; it never asks you to type the same data twice.
3. **AI proposes, you decide.** AI may act on its own only for low-risk items, and you can always undo. Money, medical and personal matters always need your approval.
4. **Show the evidence.** Every suggestion, score and alert shows where it came from.
5. **Few items, high signal.** At most 3 "Do now" items and 5 "Today" items.
6. **No personal data in the repo.** Seeds, fixtures and docs use made-up example data. Real data lives only in the database or in user-held backup files.

---

## 4. Current-state module audit (PLOS v1)

| Module (v1) | v1 state | v2 decision |
|---|---|---|
| M00 Auth | Email/password, forgot/reset password, DB sessions | **Keep.** Sign-up closes once the owner account exists **[D3]** |
| M01 Dashboard | Stats, day timeline, nudge panel | **Replace** with the Board (§7.1) |
| M02 Tasks | CRUD, P1–P4, Today/Week/Overdue views, subtasks | **Keep.** Add pillar, source (MANUAL/AI/IMPORT), AI review state |
| M03 Projects | Personal/Official, status, milestones | **Keep.** Add Life-Board stages (Focus now / Live / Parked / Idea) and links to pillar and business |
| M04 Habits | Habits, rituals, logs, work-mode filters | **Keep.** Add pillar |
| M05 Planning | Time blocks, work-mode templates, AI re-plan, week review. **Not working in v1** | **Refactor, test thoroughly and rebuild in MVP** (§7.20) **[D6]** |
| M06 Goals | Category, horizon, progress, target/current value | **Keep.** Category becomes pillar; progress can be measured automatically (§7.5) |
| M07 Journal | Tiptap rich text per day + DailyPlan | **Merge** with Life-Board's daily journal (§7.6) |
| M08 Health | Logs: steps, sleep, water, workout, weight, mood | **Extend:** check-in, medicines, checkups; lab reports in R2 **[D13]** |
| M09 Learning | Courses/books/skills/certifications | **Keep.** Add pillar (Learning/Career), certification exam date and voucher expiry |
| M10 Ideas | Ideas inbox, promote to project | **Merge** with Life-Board capture inbox + parked list (§7.7) |
| M11 Settings | AI provider, memory UI | **Extend:** profile, pillars, notifications, imports, data export |
| M12 Chat | Personas (builder, coach, mentor, tactician), AI actions, sessions | **Keep.** Actions follow risk tiers (§8.4) |
| Backlog | Feature requests filed by the Builder persona | **Hide from the product's navigation; keep for development use only [D7]** |
| Finance (ADL #38) | Accounts, categories, transactions, budgets, month summary | **Rework into import-first** (§7.9) **[D4]** |
| Relations | Placeholder page ("Coming in Phase 3") | **Build** (§7.12) |
| Reviews | Placeholder page | **Build** as the weekly pillar review (§7.4) |
| AI providers | Ollama, Gemini, OpenAI, Anthropic, Groq; per-user selection | **Add a Portkey adapter and make it the only active provider.** Other adapters stay in the code, unused; the provider selector is hidden **[D5]** |
| Nudges | 5 rule-based detectors + optional AI rewording, scheduled job | **Keep + extend** detectors (§8.6) |
| AI Memory | Kinds, salience, pinned, manual + chat sources | **Keep + extend:** pillar, sensitivity, pending state, auto-extraction |
| Notion integration agent | Developer tooling | **Out of scope** |

**Rebuild approach [D1]:** refactor `C:\PLOS` in place, one module at a time.

**Framework versions [D2]:** upgrade to current Next.js / React / Prisma as the first step, before any feature work.

**Bug-fix pass (per module):**
- **Before:** before a module is extended, it gets an audit. Each defect found is logged with steps to reproduce, and fixed.
- **Tests:** the module gets unit tests plus end-to-end tests for its main flows.
- **Done:** a module is "done" only when its tests pass on the upgraded stack.
- **Order:** follow §15.1, starting with Auth.

---

## 5. Core user journeys

| ID | Journey | Trigger | Outcome |
|---|---|---|---|
| J1 | **First run** | First login | Old Life-Board data imported, `profile.md` turned into memories and key dates, 8 pillars set up, first Board shown |
| J2 | **Morning plan** | About 6:30 AM brief / opening the Board | Plan your day asks how long you slept; you see the One Thing, Do now (≤3), Today (≤5) and approvals; accept or snooze in under 2 minutes |
| J3 | **During the day** | Working | Tick tasks done, capture ideas into the inbox, chat with the AI; AI-created low-risk tasks appear with an undo option |
| J4 | **Evening check-in** | About 9 PM prompt | Mark the One Thing done or not; write what you did and what pulled you off track; quick health log (steps, workout, weight, mood, energy). Last night's sleep is asked in the morning (J2), not here (owner, 2 Jan 2027) |
| J5 | **Finance sync** | Weekly or after month end | Upload the Finance Clarity CSV, see a preview, confirm. In the Master Planner, press "Sync to PLOS" (file upload stays as a fallback). Budgets, net worth and goal funding refresh |
| J6 | **Business progress** | Weekly or after a work session | Update KPIs and the stage checklist; the AI gives the next 3 steps for the current stage, sized to your available time |
| J7 | **Weekly review** | Sunday | AI-drafted summary per pillar; you set scores (1–10) and now/target/next; you pick next week's focus; proposed tasks go to approvals |
| J8 | **Relationship moment** | 14, 7 or 1 days before a key date | A nudge with a suggested gift or plan task; log that you were in touch |
| J9 | **Health upkeep** | Medicine time or checkup due | Reminder; mark taken or booked; after a checkup, log values (R2: upload the lab report) |
| J10 | **Memory review** | Pending memories exist | Approve, edit or reject what the AI learned about you |

---

## 6. User stories

Format: *As the owner, I want … so that …* Acceptance criteria are in §7.

| ID | Story |
|---|---|
| US-01 | …one Board that shows every pillar's status, my One Thing and my top actions, so that I know where I stand in 10 seconds. |
| US-02 | …the AI to suggest my next best actions with a one-line reason, so that I don't have to plan from scratch. |
| US-03 | …the AI to create low-risk todos for me and let me undo them, so that planning takes almost no effort. |
| US-04 | …to approve or reject anything the AI wants to do about money, health or other people, so that I stay in control. |
| US-05 | …the AI to remember facts and preferences from my chats, journal and reviews, so that it knows me better over time. |
| US-06 | …to see, edit and delete every memory, so that the AI never holds something wrong or unwanted about me. |
| US-07 | …to import my Finance Clarity CSV without double-counting, so that spending shows up without re-entering it. |
| US-08 | …savings moves and credit-card bill payments not to count as spending, so that my numbers are true. |
| US-09 | …to import my Master Planner backup, so that net worth, investments, loans and goals stay current and build a history. |
| US-10 | …budget vs actual per planned line, so that I see where I overspend. |
| US-11 | …to track each business by stage, KPIs and profit, so that I know which one is moving toward ₹50K/month of second income. |
| US-12 | …stage-specific next steps from the AI for each business, so that I always know the next move. |
| US-13 | …a quick daily health check-in plus medicine and checkup reminders, so that I build a health routine. |
| US-14 | …reminders before family key dates, with a suggested action, so that I never miss an occasion. |
| US-15 | …a weekly review drafted from my real data, so that the review takes 10 minutes instead of 45. |
| US-16 | …to capture any idea in one tap and sort it later, so that nothing distracts me mid-task. |
| US-17 | …a 90-day focus with a reason why, and exactly one project in "Focus now", so that I don't spread myself thin. |
| US-18 | …a vision board with images and target dates, so that my long-term goals stay in front of me. |
| US-19 | …to export all my data at any time, so that I'm never locked in. |
| US-20 | …the Board to work well on my Android phone as an installed app, so that I use it daily. |

---

## 7. Features and functional requirements

### 7.1 Life Board (home, `/board`)
| ID | Requirement | Pri |
|---|---|---|
| FR-BRD-01 | Show, in this order: Alerts ("Needs your attention", N) → One Thing for today → Today's progress → Do now (≤3) → Today (≤5) → Your day (timeline) → Approvals (count + top 3) → 8 pillar cards → 90-day Focus → Vision board → Key dates in the next 14 days. On phones (<700 px), Do now comes directly after One Thing and Today's progress comes after Today (22 Dec 2026). The approvals shown are decided in place (FR-APR-03) (V2 Phase 1, 22 Dec 2026) | MUST |
| FR-BRD-02 | Pillar card shows: name, icon, latest score (1–10) with change since last week, one headline signal (e.g. "3 overdue", "Budget 92% used", "No workout in 5 days"), and the "Next" step. Tap opens the pillar page | MUST |
| FR-BRD-03 | **One Thing:** the single must-do for today; editable; tick when done. If it's empty, the AI suggests one from the top Do-now item | MUST |
| FR-BRD-04 | **Do now / Today** items come from the ranking engine (§8.3). Each shows title, pillar, reason, rough effort, and the actions Done / Snooze (choose a date) / Not relevant. **Do now never holds a goal**, or a reminder about one: it isn't something to do in the moment. Goals can appear under Today (owner's report U-04, ADL #66) | MUST |
| FR-BRD-05 | **90-day Focus:** focus text, why, start date, day X of 90 progress bar; alert when the 90 days are up | MUST |
| FR-BRD-06 | **Vision board:** cards with icon or image, title, target date; alert when the target date is ≤7 days away or has passed | MUST |
| FR-BRD-07 | **Alerts** are built from rules (nudges, §8.6) plus Life-Board's existing rules: one focus set, One Thing set, evening close-out after 8 PM, weekly review due, exactly one "Focus now" project, vision dates | MUST |
| FR-BRD-08 | Any "AI"-badged item undone within 24 hours is removed and the undo is recorded | MUST |
| FR-BRD-09 | A capture box is always visible on the Board, saving to the Inbox | MUST |
| FR-BRD-10 | **Today's progress:** tasks done today out of today's tasks, day-plan blocks done out of planned, habits done out of due (with the longest streak), overdue tasks, whether the One Thing is done, and habits done on each of the last 7 days | MUST |
| FR-BRD-11 | **Your day:** the whole day plan as a short list (time, type, title), with done blocks ticked, the current block marked "Now" and a "Now" line in free time. It opens at the current time and is read-only; changes are made on Planning | MUST |

### 7.2 Pillars (`/pillars/[slug]`)
| ID | Requirement | Pri |
|---|---|---|
| FR-PIL-01 | Exactly 8 pillars are created per user on first run. Name, icon and colour can be edited; pillars cannot be deleted. Order can be changed | MUST |
| FR-PIL-02 | Tasks, goals, habits, projects, businesses, memories, nudges and learning items each belong to at most one pillar | MUST |
| FR-PIL-03 | Pillar page shows: score history (weekly), now/target/next, active goals, habits with streaks, open tasks, related memories, the pillar's signals | MUST |
| FR-PIL-04 | Scores are **self-rated** during the weekly review. The AI shows the signals behind its suggestion but never sets the score itself | MUST |

### 7.3 Tasks and Projects
| ID | Requirement | Pri |
|---|---|---|
| FR-TSK-01 | Keep v1 task features: CRUD, P1–P4, due date, Today flag, subtasks, Today/Week/Overdue/Inbox/All/Done views | MUST |
| FR-TSK-02 | Add: pillar, `source` (MANUAL/AI/IMPORT/REVIEW), `aiState` (none / pending approval / auto-created, undo until a set time), optional estimate in minutes, optional link to business, goal or person | MUST |
| FR-PRJ-01 | Keep v1 project features. Add stage (Focus now / Live / Parked / Idea), pillar, optional business link | MUST |
| FR-PRJ-02 | Warn when the number of "Focus now" projects isn't exactly 1 | MUST |

### 7.4 Weekly Review (`/reviews`)
| ID | Requirement | Pri |
|---|---|---|
| FR-REV-01 | Becomes due 7 days after the last review; prompted on Sunday | MUST |
| FR-REV-02 | The AI drafts, per pillar: what got done, what slipped, the key numbers (task completion, habit %, budget vs actual, business KPI change, health averages), a suggested "next". Each statement links to its source data | MUST |
| FR-REV-03 | You set each pillar's score (1–10) and now/target/next, choose next week's focus pillar(s), and accept or reject proposed tasks (rejected ones aren't created) | MUST |
| FR-REV-04 | Saving the review stores a snapshot of it (read-only history, like Life-Board's "Past weekly checks") | MUST |
| FR-REV-05 | The review works without AI: it shows the raw numbers and empty fields if AI is unavailable | MUST |

### 7.5 Goals
| ID | Requirement | Pri |
|---|---|---|
| FR-GOL-01 | Keep v1 goals. The category field becomes pillar. Add an optional `measure` source: manual, linked finance goal (from the planner), linked business KPI, habit streak, or a health metric. Progress is calculated automatically when a measure is linked. A manual goal can have a **starting value**; with a target below it, progress measures the way down (80 kg to 70 kg, ADL #67). **Update progress** is one tap away on every open goal, on the Goals and pillar pages | MUST |
| FR-GOL-02 | A goal with a target date and progress shows status: On track / At risk / Off track (expected progress compared with actual) | SHOULD |
| FR-GOL-03 | **"Done when" criteria** (added 9 Dec 2026, owner request F7): a goal can have up to 20 criteria, each ticked met or open; the goal shows "criteria met / total" next to its progress, and when every criterion is met a nudge suggests marking it done. Existing goal milestones became open criteria | SHOULD |
| FR-GOL-04 | **Goal planner** (added 11 Dec 2026, Autopilot R2a, Ideas #5): "Plan this goal" (goal row menu), and automatically when the owner approves an AI-proposed goal. The AI proposes up to 5 "done when" criteria, 3 repeating tasks (daily, or weekly on a weekday, starting tomorrow), 2 supporting habits (days and a time) and 5 dated milestones between tomorrow and the target date (within a year without one). Each item waits in Approvals and is accepted on its own; what the goal already has is skipped; planning again replaces the undecided items. Without AI, a weekly "check progress" task is offered | SHOULD |

### 7.6 Daily entry and Journal (`/journal`)
| ID | Requirement | Pri |
|---|---|---|
| FR-JRN-01 | **Daily entry** (one per day): One Thing, done yes/no, what I did, what pulled me off track, mood (1–5), energy (1–5) | MUST |
| FR-JRN-02 | Optional free-form rich-text journal per day (keep Tiptap) | MUST |
| FR-JRN-03 | Days can be browsed (previous / today / next) with a recent-days strip, like Life-Board | MUST |
| FR-JRN-04 | Journal text may be used for memory extraction only if the "Let AI learn from journal" setting is on (default off) | MUST |

### 7.7 Inbox (capture, `/inbox`)
| ID | Requirement | Pri |
|---|---|---|
| FR-INB-01 | Capture from the Board, the top bar, the Inbox or chat: one line, or a long text of up to 100,000 characters kept word for word | MUST |
| FR-INB-02 | Sorting actions: → Task, → Project idea, → Library (FR-LIB-03), → Parked, → Delete. Parked items have their own list. An item over 500 characters can't become one task or project, because that would cut it | MUST |
| FR-INB-03 | Alert when items are waiting in the inbox and the weekly review is due | MUST |
| FR-INB-04 | **Speak a capture** (added 30 Dec 2026, V2 Phase 2; tested by the owner on the web, 2 Jan 2027): speech becomes text in the capture box, to check before saving. PLOS keeps only the text. The first use explains that the browser may send the audio to its maker. *Phone: Phase 6* | MUST |
| FR-INB-05 | **Import notes** (added 30 Dec 2026): Markdown, text and JSON files, including Google Keep, ChatGPT and WhatsApp exports. The number found is shown first; they go to Parked; a text already in the Inbox is skipped | SHOULD |
| FR-INB-06 | **Sort with AI** (added 30 Dec 2026): one note becomes suggested tasks, ideas, people, memories, notes and decisions. A note or decision is in the owner's own words: no reason the note doesn't give is added. The note itself never changes and every suggestion waits for approval. "Accept all" leaves out what needs a look first (money, health, people, and personal or sensitive memories): those stay waiting (V2 §9.1) | MUST |

### 7.7b Photos and PDFs (added 2 Jan 2027, V2 §9 "Files", decision 15)
The server part is built (story B-01). *Screens: stories B-02 (web) and B-08 (phone).*

| ID | Requirement | Pri |
|---|---|---|
| FR-ATT-01 | Photos (JPEG, PNG, WebP) and PDFs can be kept with an Inbox item or a Library item, opened and removed. "To Library" keeps an Inbox item's files; an item with files can't become a task or project, which can't show them | MUST |
| FR-ATT-02 | Limits: a picture or PDF up to 10 MB (a picture over 5 MB isn't read with AI), 10 files per item, 500 MB in total. The type is checked from the file's content, not its name | MUST |
| FR-ATT-03 | Files are in private storage: only the owner can open one, through a link that works for 1 hour. A file's name and content are never written to logs | MUST |
| FR-ATT-04 | Deleting a file, its item or the account removes the stored file; an upload that was never attached, or a removal that failed, is cleaned up after a day. The export lists the files (their contents are in the backup); a restore keeps a file's record only when the file is in the owner's own storage folder | MUST |
| FR-ATT-05 | The text inside a PDF is read on PLOS's server after it's attached, without any AI, so search can find it: at most the first 50 pages (the file then says so) and 200,000 characters. A broken or locked PDF says "Couldn't read this file" and stays; a scanned one says it has no text to read | MUST |
| FR-ATT-06 | The text of a photo is read only when the owner presses **Read the text** under it, which says the picture goes to the AI provider: never by itself, and never for an item with "Don't use with AI" | MUST |
| FR-ATT-07 | The text is shown under its file, closed until opened, marked "Read by a machine, may contain mistakes", and can be corrected. It is untrusted in every prompt: the chat gets only short excerpts from the files of Library items it may read, and none from Inbox items | MUST |

Reading text is on the web (story B-04); the Android app doesn't show it yet.

**On the web** (story B-02; DESIGN §8.34):
- Files are added while capturing (the capture popover and sheet, the boxes on the Board and in the Inbox), to a saved Inbox or Library item, and with a new Library item: with **Add file** (a phone browser offers the camera), by dragging them onto the box on a wide screen, or, in a capture box, by pasting a screenshot.
- A picture is redrawn in the browser before upload: upright, at most 2,400 px on its longest side, as a JPEG (a PNG or WebP stays a PNG when that is smaller, as for a screenshot), without any of the original's metadata, such as where it was taken. HEIC isn't accepted. A wrong type or size, or an 11th file, is refused before anything is uploaded.
- The item is saved first, then its files go up one at a time, with progress. A capture with files and no text is saved with their names as its text. A file that fails is marked "Not uploaded" with **Try again**; the item stays saved. Leaving while a file isn't uploaded asks first.
- Pictures show as small previews and open large; PDFs show name and size and open in a new tab. Removing a file asks first. Lists show how many files an item has.
- A server without Storage settings shows no **Add file** button.

### 7.7a Search (added 30 Dec 2026, V2 Phase 2)
| ID | Requirement | Pri |
|---|---|---|
| FR-SRC-01 | One text search over your own records, in the command palette. Every meaningful word must match (common words such as "the" are ignored); up to 5 results per kind, newest first, grouped by kind with the first three shown and "Show all" for the rest; each opens the record, or the page that holds it. Finished and archived records are found and marked; only active memories are searched; a finance result never shows an amount; if one kind can't be searched, the others still appear with a note that some are missing | MUST |
| FR-SRC-02 | Search covers everything you save: tasks, projects, goals, habits, inbox items, Library items, journal days, people, key dates, businesses, learning, weekly reviews, visions, focuses, life events, active memories, medicines, check-ups, transaction notes, chats and files (their names and the text read from them, FR-ATT-05..07). The Library's own search also finds an item by the text in its files | MUST |
| FR-SRC-03 | The same search on the phone, online: opened from the Board and from More, with the last five searches kept on the phone | MUST |
| FR-SRC-04 | Text search first. Semantic search only if real questions fail (D16) | — |

### 7.8 Habits
| ID | Requirement | Pri |
|---|---|---|
| FR-HAB-01 | Keep v1 habits (including rituals and work-mode filters). Add pillar | MUST |
| FR-HAB-02 | **Schedule and habits for every pillar** (added 11 Dec 2026, Autopilot R2a, Ideas #7): a habit can have days of the week (none = every day; combined with work modes, both must match) and a time of day. The AI can propose a habit for any pillar (chat, goal plans), with its days and time; it always waits in Approvals | SHOULD |

### 7.9 Finance (`/finance`)
PLOS **does not replace** Finance Clarity or the Master Planner. It imports from them and analyses the data.

| ID | Requirement | Pri |
|---|---|---|
| FR-FIN-01 | **Finance Clarity CSV import.** The import runs in three steps (upload → preview → confirm) and is all-or-nothing. The format version is detected from the header row (§7.9.1). **v2** is the main format; **v1** is still accepted for older exports | MUST |
| FR-FIN-01a | **Row validation** (any invalid row blocks the whole import; the preview lists each one with its row number and reason): date isn't a real `YYYY-MM-DD` date; amount isn't a positive number; `Type` isn't `income` / `expense`; `Savings correction` or `Payment method` has a value not in the allowed list (`card-purchase` is accepted as an alias for `credit-card`, confirmed by the owner); `Savings correction = increase` on a row that isn't `income`, or `spent` / `transfer` on a row that isn't `expense` (Finance Clarity always pairs them this way); a card payment method (`credit-card`, `credit-card-payment`) on an `income` row; unexpected or missing header columns | MUST |
| FR-FIN-01b | **Automatic class rules** apply before category mapping, in this order (first match wins):<ol><li>`Payment method = credit-card-payment` → `DEBT_PAYMENT` (card bill)</li><li>any `Savings correction` value → `RECONCILIATION`, with the correction type (`increase` / `spent` / `transfer`) kept on the transaction</li><li>v1 only: note rules (FR-FIN-03)</li><li>category mapping</li></ol>The preview shows how many rows each rule classified. Card purchases (`credit-card`) are normal spending, counted on the purchase date. Normal savings contributions (e.g. an "Emergency fund" category) are **not** savings corrections; they get `SAVING_TRANSFER` through category mapping | MUST |
| FR-FIN-01c | `Payment method` is kept on each transaction (`cash` / `bank` / `credit-card` / `credit-card-payment` / none) and is available as a filter. Card purchases are counted once (when purchased); card bill payments never count as spending | MUST |
| FR-FIN-01d | Rows with category `Unknown` (the category was deleted in Finance Clarity) are accepted. The preview flags them as "Unknown category", and they must be mapped like any other category | MUST |
| FR-FIN-01e | **Savings corrections:**<ul><li>Never counted as income, spending or goal contributions. Savings balances in PLOS come from Master Planner snapshots, so these rows don't change balances either.</li><li>The Finance Overview shows a "Savings corrections" line per month with totals by type.</li><li>Any `spent` correction raises the alert "Savings spent or lost without a record: review and log what it was for in Finance Clarity". It is a real money leak that can't be tied to a category or budget.</li></ul> | MUST |
| FR-FIN-02 | The preview shows: detected format version, total rows, new rows, duplicate rows (skipped), invalid rows (with row number and reason), rows classified automatically (per rule, FR-FIN-01b), income/spend/transfer/debt-payment totals, categories not yet mapped. Confirm is disabled until every category is mapped and there are no invalid rows | MUST |
| FR-FIN-03 | **Category mapping** (saved per user, edited inside the preview): each source category maps to a PLOS category **and** a default class: `SPEND`, `INCOME`, `SAVING_TRANSFER`, `DEBT_PAYMENT`, `RECONCILIATION`. The category's class applies only to rows not already classified by FR-FIN-01b. For **v1 files only**, note rules (e.g. a note containing "credit card … paid" → `DEBT_PAYMENT`) take priority over the category mapping, because v1 has no `Payment method` column | MUST |
| FR-FIN-04 | `SAVING_TRANSFER` and card-bill payments are left out of spending totals. `RECONCILIATION` rows are stored but left out of all analytics. **Refunds** (owner decision 22 Dec 2026): an income row in a `SPEND` category is subtracted from that category's spending, and an expense row in an `INCOME` category is subtracted from income. The same net rule applies to every finance total: overview, budgets, spending by category, business profit and loss, goal funding and the weekly review | MUST |
| FR-FIN-05 | Duplicate detection: a fingerprint of date + type + amount + category + note + payment method + which occurrence it is among identical rows in the file. Identical rows can't be told apart, so the order they appear in doesn't matter. Re-importing the same file creates 0 new rows; a later export that overlaps an earlier one imports only the new rows. A new row that only looks already imported (same date, amount, type and note, e.g. after a category was renamed or deleted in Finance Clarity) is listed in the preview and skipped unless you choose to include it. An applied import can be undone, which deletes its transactions | MUST |
| FR-FIN-06 | **Master Planner data:** creates a dated snapshot of assets, liabilities, holdings (current value, amount invested, monthly SIP), planned cash-flow lines (income/expense), planner goals, return assumptions. Two ways in: direct sync (FR-FIN-06a, main route) and JSON backup upload (fallback, same validation) | MUST |
| FR-FIN-06a | **Direct planner sync [A5]:**<ul><li>PLOS provides an ingest endpoint that accepts the planner's backup JSON. Access uses a personal access token with scope `import:planner` (§11).</li><li>The Master Planner (separate repo `master-financial-planner`) gets a "Sync to PLOS" action in *Privacy & backup*. It is opt-in, and the owner pastes the PLOS URL + token once.</li><li>PLOS:<ul><li>accepts requests only from the configured planner origin (`https://finance.wishveshujawane.in`);</li><li>validates the payload against the same schema as file upload;</li><li>ignores repeat syncs of identical content (same content hash = no new snapshot);</li><li>returns a result the planner shows to the user ("Synced. Snapshot saved." / an error with a code).</li></ul></li><li>The planner shows the last sync time.</li></ul> | MUST |
| FR-FIN-07 | **Net worth:** shown from the latest snapshot, with a trend line across snapshots; liquid vs illiquid split | MUST |
| FR-FIN-08 | **Budget vs actual:** each planned cash-flow line maps to one or more PLOS categories; the monthly view shows planned, actual and the difference | MUST |
| FR-FIN-09 | **Goal funding:** each planner goal shows target, saved so far, monthly amount needed vs actual contributions (from `SAVING_TRANSFER` rows mapped to that goal, less withdrawals; owner decision 22 Dec 2026) | MUST |
| FR-FIN-10 | **Loan view:** outstanding amount (from the planner), EMI, months left at the current pace; a simple prepayment what-if (one-off amount → new end date and interest saved). The planner stores only the outstanding amount, so **EMI and interest rate are entered once per loan in PLOS** (`liability_terms`, DATABASE §7.7) | SHOULD |
| FR-FIN-11 | **Data-quality alerts:** a month with no salary, a spike in unattributed categories, an import older than 7 days, a planner snapshot older than 30 days | MUST |
| FR-FIN-12 | **No manual transaction entry in PLOS [D4].** Spending is entered only in Finance Clarity. The chat's `log_expense` / `log_income` actions are removed. Direct sync from Finance Clarity to PLOS is **later work** (FR-FIN-14) | MUST |
| FR-FIN-13 | Business tag: a `#biz-<slug>` tag in a Finance Clarity note links the transaction to that business (§7.10) | MUST |
| FR-FIN-14 | **Later:** direct sync from Finance Clarity to PLOS (same ingest pattern as FR-FIN-06a with scope `import:finance`). This needs a matching change to Finance Clarity's own PRD, which currently forbids a backend and sync. Not in MVP | Later |

#### 7.9.1 Finance Clarity CSV format (contract)

**Header detection:**
| Version | Header row (exact, not quoted) |
|---|---|
| v2 (current) | `Date,Category,Amount,Note,Type,Savings correction,Payment method` |
| v1 (older exports) | `Date,Category,Amount,Note,Type,Savings correction` |

Any other header → the import is rejected: "This isn't a Finance Clarity CSV export."

**Columns:**
| Column | Values | PLOS handling |
|---|---|---|
| Date | `YYYY-MM-DD` | Stored as a date-only value (IST). Rows come newest first; PLOS doesn't depend on the order |
| Category | Category name; `Unknown` if it was deleted in Finance Clarity | Mapped per FR-FIN-03; `Unknown` per FR-FIN-01d |
| Amount | Positive number, e.g. `1250.5`; no currency symbol or thousands separator | Parsed as a decimal (2 places); `Type` gives the direction |
| Note | Free text; may be empty | Stored (max 500 characters; longer notes are cut off and flagged in the preview); `#biz-<slug>` tags extracted (FR-FIN-13) |
| Type | `income` / `expense` | Direction |
| Savings correction | Empty / `increase` (income rows) / `spent` / `transfer` (expense rows). Only on Finance Clarity's savings-reconciliation entries | `RECONCILIATION` per FR-FIN-01b and FR-FIN-01e. **PLOS accepts these rows.** (Finance Clarity's own import rejects them; that rule doesn't apply here) |
| Payment method (v2) | Empty / `cash` / `bank` / `credit-card` / `credit-card-payment`; card values only on `expense` rows | FR-FIN-01b, FR-FIN-01c |

**Encoding and quoting:**
- UTF-8; a leading byte-order mark (BOM) is accepted and removed.
- Line endings are `\n`. `\r\n` is also accepted, in case the file was re-saved by a spreadsheet app.
- The header row isn't quoted. Every data cell is wrapped in `"`; a `"` inside a cell is written as `""`. Cells may contain commas and line breaks inside the quotes.
- **Formula guard:** if a cell starts with `'` followed by `=`, `+`, `-`, `@`, a tab or a carriage return, PLOS removes the leading `'`. Any other leading `'` is kept as written.
- An empty final line is ignored.

**File names** (for information only; detection always uses the header):
- `financial-clarity-<period>.csv` (Transactions page export)
- `financial-clarity-all-<YYYY-MM-DD>.csv` (Backup & Restore, everything)

**Scope:** a CSV contains **transactions only**. It has no budgets, recurring rules, settings or category details. Budgets in PLOS come from the Master Planner (FR-FIN-08), not from Finance Clarity.

**Example (v2):**
```
Date,Category,Amount,Note,Type,Savings correction,Payment method
"2026-12-05","Groceries","1250.5","Weekly shopping","expense","","credit-card"
"2026-12-01","Salary","85000","","income","",""
"2026-11-28","Credit card bill","12000","","expense","","credit-card-payment"
"2026-11-25","Emergency fund","5000","","expense","",""
"2026-11-20","Savings correction","2000","Interest not logged","income","increase",""
```
Expected classes: SPEND (card purchase) · INCOME · DEBT_PAYMENT · SAVING_TRANSFER (through category mapping) · RECONCILIATION (savings correction).

**Resolved (6 Dec 2026):**
1. `card-purchase` is accepted as an alias for `credit-card`.
2. All savings corrections → `RECONCILIATION`, left out of income, spending and goal contributions; `spent` raises an alert (FR-FIN-01e).

### 7.10 Businesses (`/businesses`, `/businesses/[id]`)
In scope: Interview Prep SaaS, Apexoria Learning, the personal website, Journey 2 Salesforce, Trailhead Simplified (YouTube). (These are your data, entered after launch, not hard-coded.)

| ID | Requirement | Pri |
|---|---|---|
| FR-BIZ-01 | Business fields: name, slug, URL, type (SaaS / Education / Content / Services / Website), current stage, one-line pitch, north-star metric, monthly revenue target, status (Active / Paused / Stopped), linked projects | MUST |
| FR-BIZ-02 | **Stages:** Idea → Validate → Build → Launch → First revenue → Grow → Scale. Each stage has an editable exit checklist, pre-filled from a default template. Moving to the next stage needs your confirmation | MUST |
| FR-BIZ-03 | **KPIs:** up to 5 custom metrics per business (name, unit, target). Values are entered by hand per week. The chart shows them against the target | MUST |
| FR-BIZ-04 | **Profit and loss:** income and expenses from finance rows tagged `#biz-<slug>`, by month | MUST |
| FR-BIZ-05 | **AI business coach:** for the current stage, proposes the next 3 steps (each ≤2 hours, sized to weeknight/weekend slots), using the checklist, KPIs and recent tasks. Accepted steps become tasks linked to the business | MUST |
| FR-BIZ-06 | **Second-income tile** (on the Board's Business pillar card): business income over the last 30 days vs your monthly second-income target | MUST |
| FR-BIZ-07 | Alert when a business marked Active has had no task done and no KPI update for 14 days | MUST |

### 7.11 Health (`/health`)
| ID | Requirement | Pri |
|---|---|---|
| FR-HLT-01 | **Evening check-in** (one screen, ≤30 seconds): steps, workout minutes + type, weight (optional), mood 1–5, energy 1–5, water (optional). **Sleep hours are asked in the morning**, in Plan your day (FR-PLN-10); sleep alone doesn't count as the day's check-in (owner, 2 Jan 2027, ADL #66). | MUST |
| FR-HLT-02 | Trends: 7-day and 30-day averages per metric; streaks for workout days | MUST |
| FR-HLT-03 | **Medicines:** name, dose, schedule (times of day, days), start/end date, active flag. Reminders at the scheduled times; mark taken or skipped | MUST |
| FR-HLT-04 | **Checkups:** type (e.g. blood work, dental, eye), how often it repeats, last done, next due. Reminders 14 and 3 days before | MUST |
| FR-HLT-05 | **Health coach:** proposes small habit-building steps (e.g. a 20-minute walk after dinner 3× a week) based on your logs, goals and routine. It adjusts weekly based on what you actually logged | MUST |
| FR-HLT-06 | **Lab reports:** upload a PDF or photo → the AI extracts each test, value, unit and reference range → you confirm → stored and charted; out-of-range values become a "Discuss with doctor" task | **[D13]** (recommended: R2) |
| FR-HLT-07 | **Guardrail:** health output is general wellness guidance only. No diagnosis, no medication changes, no dosing advice. Out-of-range or worrying inputs always point you to a doctor | MUST |
| FR-HLT-08 | Each log has a source of MANUAL or DEVICE (DEVICE is reserved for future wearable sync) | MUST |

### 7.12 Relationships (`/relations`)
| ID | Requirement | Pri |
|---|---|---|
| FR-REL-01 | **Person:** name, relationship, city, notes, how often you want to be in touch (e.g. weekly, monthly), last contact date | MUST |
| FR-REL-02 | **Key dates:** title, date, repeats yearly (yes/no), linked person, reminder lead times (default 14/7/1 days) | MUST |
| FR-REL-03 | Reminders before key dates suggest a gift/plan task; this needs approval if it involves spending | MUST |
| FR-REL-04 | Quickly log being in touch ("called Dad today") from the Board or chat; this updates last contact | MUST |
| FR-REL-05 | Alert when someone's last contact is past their target frequency | SHOULD |
| FR-REL-06 | **Promises (V2 Phase 3):** a promise is a task linked to a person; there is no separate record. The person shows their open promises, soonest first, and the last five kept. A promise can be added with an optional date and ticked there, which completes the task everywhere; an overdue one is marked; the People list shows how many are open; logging a contact offers the open ones to tick, none ticked to begin with. On the phone too, offline included | MUST |

### 7.13 Learning and Career (`/learning`)
| ID | Requirement | Pri |
|---|---|---|
| FR-LRN-01 | Keep v1 learning items. Add pillar (Learning or Career), and for certifications: exam target date, voucher value, voucher expiry | MUST |
| FR-LRN-02 | Alert when a voucher expires within 30 days or an exam target date is within 14 days | MUST |
| FR-LRN-03 | Career goals (e.g. an architect path) are ordinary goals in the Career pillar linked to learning items; no separate career module | MUST |

### 7.13a Library (`/library`) (added 31 Dec 2026, V2 Phase 3, owner approval)
| ID | Requirement | Pri |
|---|---|---|
| FR-LIB-01 | **Library items:** notes, decisions and resources. Each has a title, text, and optionally a pillar; a resource can have a web link. They can be listed by kind, searched, edited and deleted | MUST |
| FR-LIB-02 | **Decisions** also record the other options, the reasoning, the expected outcome and a review date. From that date the item shows "Review due" and a reminder "Time to look back: <title>" opens it (§8.6). **Review it** asks what happened and whether you would decide the same again (yes, no or partly), and offers a new review date; earlier outcomes are kept. A reviewed decision is due again only on a newer date, and one without a date is never brought back | MUST |
| FR-LIB-03 | An Inbox item, including a long note, can be turned into a Library item. Its text is kept word for word | MUST |
| FR-LIB-04 | Library items are part of universal search and of data export and restore | MUST |
| FR-LIB-05 | Each item has a "Don't use with AI" switch. No AI feature may read an item with it on: not its title, text or files, nor the Inbox text it was made from (a later "To Library" of that same text starts with the switch on). One exception, said at the switch: what an earlier chat reply already quoted stays in that chat, and the AI can still see it there | MUST |

### 7.13b Related items (added 2 Jan 2027, V2 Phase 3)
| ID | Requirement | Pri |
|---|---|---|
| FR-LNK-01 | Any two of your records can be linked: tasks, projects, goals, people, businesses, Library items, journal days and Inbox items. A pair is linked once, whichever side adds it, and only your own records | MUST |
| FR-LNK-02 | The detail of a note, task, project, goal and person has a **Related** panel: your links, and what PLOS already knows (a task's project, goal and person; what came from an Inbox item, by "To Library" or accepted from "Sort with AI"), which can't be removed there. **Link something** uses universal search. A link can be removed, with Undo. At most 10 items show, then "Show all". The panel loads on its own, so it never slows opening an item | MUST |
| FR-LNK-03 | Deleting a record removes its links, never the other record. Exports include links; a restore leaves out links to records it doesn't restore. No graph view and no AI-suggested links | MUST |

### 7.14 Mind/Self and Home
- These pillars **reuse** goals, habits, tasks and the journal. No new modules. **[A2]**
- Home: recurring maintenance tasks use a repeat rule on tasks (FR-TSK-03 below).

| ID | Requirement | Pri |
|---|---|---|
| FR-TSK-03 | Repeating tasks (daily / weekly / monthly / yearly); the next one is created when the current one is completed | MUST |

### 7.15 Chat (`/chat`)
| ID | Requirement | Pri |
|---|---|---|
| FR-CHT-01 | Keep sessions, history, pinning and personas (coach, mentor, tactician; builder per **[D7]**), plus domain-expert personas: PLOS manager, Business coach, Fitness coach and Finance coach (owner decision 9 Dec 2026), Career coach (Career, Learning) and Family assistant (Relationships, Home; it never contacts anyone and keeps other people's details minimal). **New chats start with PLOS manager, the chief of staff** (owner decision 22 Dec 2026). A domain persona always works with its pillars' data; the wellness and no-product-advice rules apply to all personas | MUST |
| FR-CHT-02 | The assistant uses: your profile memories, memories relevant to the question, today's Board state, and pillar summaries (§8.1) | MUST |
| FR-CHT-03 | Actions from chat follow the risk tiers (§8.4); "Saved X" / "Needs approval" chips appear on the message | MUST |
| FR-CHT-04 | The assistant can answer questions about your own data (e.g. "how much did I spend on dining last month?") using read-only data tools on the server. Answers link to the PLOS page they come from and tell recorded facts from the AI's own inference. It can search the journal only while "Let AI learn from journal" is on. It can search the Library (FR-LIB-05 applies): asked what was decided about something, it gives the decision, the reason, the date and a link, and says so when nothing is saved about it instead of guessing | MUST |
| FR-CHT-05 | **Voice mode** (added 30 Dec 2026, web, ADL #65): PLOS sends what you say after a pause, reads the reply aloud with a voice from the browser, then listens again. Voice never approves anything | SHOULD |

### 7.16 Approvals (Board panel + `/approvals`)
| ID | Requirement | Pri |
|---|---|---|
| FR-APR-01 | Every Tier-2 AI action (§8.4) and every pending memory appears here: what it is, why it was proposed, where it came from, and Approve / Edit and approve / Reject | MUST |
| FR-APR-02 | Pending items expire after 7 days if not handled; the expiry is recorded | MUST |
| FR-APR-03 | **Decide on the Board:** each of the Board's top 3 approvals has Approve and Reject, with the same Undo as the Approvals page. Proposals about money, health or people have Review instead of Approve: they open in full on the Approvals page first (V2 Phase 1, 22 Dec 2026) | MUST |

### 7.17 Memory (`/settings/memory`)
| ID | Requirement | Pri |
|---|---|---|
| FR-MEM-01 | List, search and filter memories by pillar, kind, status and source; edit, pin, delete | MUST |
| FR-MEM-02 | "Never remember this": rejected content is stored as a blocked pattern so the AI doesn't propose it again | MUST |
| FR-MEM-03 | Each memory shows where it came from (chat message, journal date, review, import, profile) | MUST |
| FR-MEM-04 | **What a memory was, and where it was used:** its earlier versions with their dates (each can be deleted); when it was last used, how often, and the last five chats that used it. Under a chat reply, "Used 3 memories" lists them and opens each. A deleted memory leaves those lists; the reply stays. **Still true** records today as its last check, and a CONTEXT memory then lasts another 90 days | SHOULD |

### 7.18 Notifications
| ID | Requirement | Pri |
|---|---|---|
| FR-NOT-01 | Scheduled items: morning brief (default 6:30 AM), evening check-in (default 9 PM), weekly review (Sunday 6 PM), medicine reminders, checkup and key-date reminders, and approvals waiting more than 24 hours | MUST |
| FR-NOT-02 | Channels: in-app + email + **Web Push** (installed PWA and desktop browsers) **[D8]**. Each type can be turned on or off per channel, and each has a time setting. The Android app is another push device: it follows the same on/off and time settings (FR-MOB-08) | MUST |
| FR-NOT-05 | The browser's notification permission is requested only after you turn on a push notification type in Settings or onboarding, never when the page loads. If permission is denied or push fails, the notification falls back to email. You can see the push status for each device in Settings | MUST |
| FR-NOT-03 | Notification text never includes money amounts, health values, or other people's private details; it links into the app instead | MUST |
| FR-NOT-04 | Quiet hours (default 10:30 PM – 6:30 AM); nothing except medicine reminders is sent during them. A reminder set for a time inside them is sent when they end | MUST |

### 7.19 Onboarding and data portability
| ID | Requirement | Pri |
|---|---|---|
| FR-ONB-01 | First-run wizard: (1) set up pillars, (2) import the Life-Board JSON backup, (3) import a profile markdown file, (4) set the routine (wake time, work hours, side-project slots, quiet hours), (5) optional finance imports | MUST |
| FR-ONB-02 | **Life-Board import mapping:** areas → pillars (Health→Health, Job→Career, Side income→Business, Finances→Finance, Family→Relationships, Learning→Learning) with score, now, target and next; focus, why and start date → 90-day Focus; journal → daily entries; visions → vision board; projects (stage) → projects; inbox and parked lists → inbox; past reviews → review history. Vision photos aren't imported; you add them again on the Vision board (owner decision 10 Dec 2026) | MUST |
| FR-ONB-03 | **Profile import:** the AI turns the markdown into proposed memories, people, key dates and goals, all shown in Approvals for you to confirm. Routine times it finds pre-fill the wizard's Routine step, which you save yourself (changing settings is never an AI action, §8.4; owner decision 10 Dec 2026) | MUST |
| FR-DAT-01 | Export all of your data as one JSON file at any time; also import a full PLOS export (restore) | MUST |
| FR-DAT-02 | Delete account: removes all of your data after a typed confirmation | MUST |
| FR-OPS-01 | **System health** (Settings → System, added 9 Dec 2026, owner request F10): one row per part of PLOS (Finance Clarity import, Master Planner sync, scheduled jobs, backup, AI, email, approvals and memories waiting), each OK, needs attention or off, with a hint on how to fix it. A feature that isn't set up shows "Off", not an error | SHOULD |
| FR-OPS-02 | **Backup reminder** (owner decision 22 Dec 2026): when the last database backup is more than 7 days old, PLOS adds one task "Take a PLOS backup" due today, with the steps. It's ticked when the backup is recorded; there is never more than one open | MUST |

### 7.20 Planning: time-blocked day (`/planning`) [D6]
v1 Planning doesn't work. It is refactored, tested thoroughly and rebuilt in the MVP. Existing concepts are kept; the behaviour below is the contract.

| ID | Requirement | Pri |
|---|---|---|
| FR-PLN-01 | **Work modes:** WFH / WFO / Saturday / Sunday. Today's mode is chosen automatically (weekday default from settings, can be changed per day) | MUST |
| FR-PLN-02 | **Templates:** one default day template per work mode. Each block has a title, start, end, type (deep work, meeting, break, exercise, meal, commute, personal, ritual, admin, learning, sleep, flex), whether it can be moved, and optional links to a task, habit or project. Templates are edited in Settings → Routine (this is the "routine" used by the ranking engine, §8.3) | MUST |
| FR-PLN-03 | **Day plan:** opening a date creates that day's blocks from the template once; later edits to that day don't change the template. Changing the template affects only days that haven't been created yet | MUST |
| FR-PLN-04 | **Edit blocks:** create, move, resize, delete, mark done; locked blocks can't be moved by AI or by drag; overlapping blocks are flagged in `attention` and must be resolved before AI re-planning | MUST |
| FR-PLN-05 | **Schedule tasks:** drag a task (or use "Schedule" in its menu) into a free slot; this creates a block linked to the task; finishing either one completes both | MUST |
| FR-PLN-06 | **AI re-plan (propose, then review):** the AI proposes changes only to movable blocks for the chosen day(s), shown as a before/after comparison; you accept all, accept some, or reject. Nothing changes until you accept. If the AI is unavailable, a rule-based "fill free slots with Today tasks in ranking order" option is offered instead. Free time includes empty gaps and unlinked deep work, learning, admin and flex blocks; a task block placed fully inside one of those is shown inside it and isn't an overlap. **Where a task goes (10 Dec 2026, owner request):** a task goes in a block of its own kind first (a workout in the Exercise block, where it also isn't an overlap); a part of the day in its title ("morning walk") keeps it in that part of the day, else it's left unplaced; personal tasks (exercise, or a Health, Relationships, Home or Mind pillar) never go inside work or other focus blocks, only free gaps and flex time. **Waking hours (10 Dec 2026, owner request):** the fill and the AI re-plan use only waking hours — from the day's first block (or the end of quiet hours, if later) to the start of quiet hours; the AI is told these hours and each task's priority, due date and placement hints, its choices are checked against the same rules, and tasks it leaves out are placed by the rules | MUST |
| FR-PLN-07 | **Board link:** the Board's "Today" section shows the next 2 blocks ("Now: Deep work · until 1:00 PM"); "Do now" items get a time-fit boost from free slots (§8.3) | MUST |
| FR-PLN-08 | **Times** are stored as minutes from midnight in IST; a day runs from 00:00 to 23:59 (no blocks across midnight in MVP) | MUST |
| FR-PLN-09 | **Tests:** unit tests for creating days from templates, overlap detection, applying AI changes, and fixed-time/fixed-position rules; end-to-end tests for: create day → edit block → schedule task → AI re-plan → accept some → reload and verify | MUST |
| FR-PLN-10 | **Plan your day (added 8 Dec 2026):** the first time the app's home page is opened each day, a full-screen flow appears until it is finished or skipped: a short morning brief (day type, first fixed commitment, overdue tasks, habits due, key dates, top nudges), then confirm the day type → set the One Thing → pick Today's tasks (up to 5 pre-ticked, with estimates; 5 minutes if blank) → review where they're placed (in free gaps or inside unlinked deep work, learning, admin or flex blocks) and accept some or all → "Start my day". "Skip for today" is always available. Deep links to other pages are never redirected. The morning brief (FR-NOT-01) links here | MUST |
| FR-PLN-11 | **Routine suggestions** (added 11 Dec 2026, Autopilot R2a, Ideas #6): Settings → Profile & routine → "Suggest improvements". The AI proposes up to 6 changes to the day templates (add a block, or move one that isn't fixed; never delete), from the profile, goals and habits. A new block may sit inside a deep work, learning, admin or flex block; any other overlap is refused, and each change is checked again when approved. Each waits in Approvals; days already created keep their copy (FR-PLN-03). Without AI, habits with a time but no routine block get one on their days where it fits | SHOULD |

---

### 7.21 About me profile (`/profile`) (added 8 Dec 2026, owner request)
A living profile so PLOS knows you well. Facts come from your data (Phase 8); the AI writes and keeps the summary up to date (Phase 10). You can always review and change it as your life changes.

| ID | Requirement | Pri |
|---|---|---|
| FR-PRF-01 | **Sections:** Basics (routine, work week, day types); one per pillar (Health, Finance, Career, Business, Relationships, Learning, Mind, Home); How I work best (energy times, focus length, what helps); Goals and priorities; People and dates; Patterns over time (what derails me, streaks, spending habits) | MUST |
| FR-PRF-02 | **Facts from data:** each section lists facts computed by rules from the modules (for example: work week, current streaks, active goals, upcoming key dates, recent spending trend) and refreshed when the page opens | MUST |
| FR-PRF-03 | **AI summary:** the AI rewrites each section's summary every night and when you press "Refresh profile", using the facts, approved memories, life events and your notes. Health and Finance details are included (owner decision) through Portkey; money is rounded (§8.1) | MUST |
| FR-PRF-04 | **Applied automatically, with history:** every summary change is saved as a revision showing what changed and why; any earlier version can be restored (undo) | MUST |
| FR-PRF-05 | **Your edits win:** each section has "My notes" that only you write; you can also edit the summary. The AI treats your notes and edits as true and never removes them | MUST |
| FR-PRF-06 | **Life events:** add dated events (for example "Our second child was born", "Bought a home", "Changed jobs") with a kind and pillar. They appear in the profile at once, trigger an AI refresh of the affected sections, and the AI may propose follow-ups (routine, goals, tasks, key dates) through Approvals | MUST |
| FR-PRF-07 | **Used everywhere:** chat, ranking wording, the morning brief and the weekly review receive the profile as context (§8.1) | MUST |

### 7.22 Android app (added 17 Dec 2026, owner request) [D15]
A native Android app that works without a connection. It is a second way to use the same account and data: the web app and the installed PWA stay exactly as they are. The server remains the single source of truth.

| ID | Requirement | Pri |
|---|---|---|
| FR-MOB-01 | **Native Android app**, installed from a signed APK (no app store). Android only | MUST |
| FR-MOB-02 | **Same screens as the web app:** every MVP screen in §10 except the developer-only Backlog, and the Library (§7.13a), with the mobile navigation in §10 (Board · Today · Capture · Chat · More) | MUST |
| FR-MOB-03 | **Opens without a connection.** Every screen shows the copy of your data saved on the phone at the last sync, and says when that was. It refreshes by itself when the phone is online. The first sign-in needs a connection | MUST |
| FR-MOB-04 | **Changes offline.** These are applied on the phone at once and sent when the phone is next online, in the order you made them: tasks and subtasks, inbox capture and sorting, habit ticks, the daily check-in and journal, plan blocks (done, edit), health check-in, medicine doses, approving or rejecting, Library items (add, edit, delete), and edits to goals, projects, people, learning items and businesses. Sending a change twice never applies it twice | MUST |
| FR-MOB-05 | **Nothing is lost silently.** A change the server can't accept (the item changed or was deleted elsewhere, or the input is no longer valid) appears in a **Sync issues** list with the reason. You choose: keep mine, keep the server's, or discard. The app shows how many changes are still waiting | MUST |
| FR-MOB-06 | **Online only:** chat and every other AI feature, imports, data export and restore, account deletion, picture and PDF uploads, creating access tokens, and changes to finance settings, reviews, memory, the profile and settings. Offline, these are visible but switched off, with the reason | MUST |
| FR-MOB-07 | **Sign-in:** email and password. The app keeps its sign-in in Android's protected key storage. Signing out erases everything saved on the phone; if changes are still waiting, it warns first. Changing or resetting the password on the web signs the phone out | MUST |
| FR-MOB-08 | **Reminders:** the morning brief, evening check-in, weekly review, medicine, checkup and key-date reminders are scheduled on the phone, so they arrive without a connection. "Approvals waiting" and the test notification are sent from the server. FR-NOT-03 (neutral text), FR-NOT-04 (quiet hours) and FR-NOT-05 (ask permission only when a type is turned on; email when the phone can't be reached) all apply | MUST |
| FR-MOB-09 | **App updates:** when a newer version exists, the Board shows "Version X is available" with **Update** and **Later**; Settings → About shows the installed and latest versions, what's new, and "Check for updates". Update downloads the new version, checks it, and hands it to Android to install over the current one; sign-in, saved data and waiting changes are kept. An app too old for the server shows "Update required": saved data stays readable and changes keep waiting until you update | MUST |
| FR-MOB-10 | **App lock (optional):** unlock with fingerprint or face when the app opens and after it has been in the background. Off by default; set in Settings | SHOULD |
| FR-MOB-11 | **Share into PLOS:** text or a link shared from another app is saved to the Inbox (also offline). Photos (JPEG, PNG, WebP) and PDFs, one or several, open Capture with the files and an optional text, and are kept with one Inbox item (FR-ATT, online; Capture can also pick files itself). They can be opened from the phone's Inbox. A shared Finance Clarity CSV opens the import preview (online) | SHOULD |
| FR-MOB-12 | **Home-screen widget:** the One Thing, the current and next time block with their times, and when it was updated. Titles are hidden while app lock is on, unless the owner chooses to show them. Tapping it opens the app | SHOULD |
| FR-MOB-13 | **Privacy on the phone:** the saved copy is encrypted; no AI key or other server secret is inside the app; nothing from your data is written to logs; notification text follows FR-NOT-03 | MUST |

---

## 8. AI requirements

### 8.1 Context the AI receives
- **Always:** pinned memories, profile memories, the About me profile summaries (FR-PRF-07), today's date and time (IST), the routine, the 90-day focus, and pillar names with their latest scores.
- **Per question:** memories with the highest salience for the relevant pillar(s) (up to a set limit), plus summaries of the relevant module data. Raw data tables are never dumped into the prompt.
- **Data minimisation:** money is sent as rounded amounts and health values only when the question needs them. Lab files are never sent once their values have been extracted.

### 8.2 Memory
| ID | Requirement | Pri |
|---|---|---|
| FR-AIM-01 | Memory fields: kind (FACT/PREFERENCE/CONTEXT/GOAL), pillar, salience 1–5, sensitivity (NORMAL / PERSONAL / SENSITIVE), status (ACTIVE / PENDING / REJECTED / SUPERSEDED), source and source reference, pinned, expiry | MUST |
| FR-AIM-02 | Extraction runs after: a chat turn, a weekly review save, a profile import, and journal saves (only if the journal setting is on) | MUST |
| FR-AIM-03 | NORMAL memories become ACTIVE straight away (Tier 0). PERSONAL and SENSITIVE ones start as PENDING (Tier 2) | MUST |
| FR-AIM-04 | Duplicates: a proposed memory with the same text as an existing one refreshes it instead of creating a new one. One that says something different about an active memory **never overwrites it**: it waits for your approval as its replacement, showing what it replaces; once approved, the old text is kept as an earlier version you can delete | MUST |
| FR-AIM-05 | CONTEXT memories expire after 90 days unless pinned or confirmed again | SHOULD |
| FR-AIM-06 | **Lessons from every weekly review** (added 9 Dec 2026, owner request F9): when a review is finalised, the AI proposes up to 3 lessons from it and the recent reviews (what worked, what pulled you off track, patterns across weeks). They're saved as memories (PREFERENCE or CONTEXT, linked to a pillar) that **always wait for your approval**. Approved lessons are used in the next review draft, the wording of Board items and chat. Without AI, no lessons are proposed | SHOULD |
| — | Semantic search over memories (vector embeddings) is **out of MVP**; ranking by salience, pillar and recency is enough at single-user scale | — |

### 8.3 Next-best-action ranking
- **Candidates:** open tasks, goal gaps, nudges that ask for an action, business stage steps, health plan steps, key-date preparation, overdue reviews.
- **Score** = urgency (how close the due date is, or overdue) × importance (priority / goal weight) × pillar neglect (low score or no activity in the pillar for 7+ days) × time fit (fits the current or next free slot in the routine) ÷ effort.
- **Output:** Do now (≤3, never goals: FR-BRD-04) and Today (≤5), each with a reason under 15 words and a concrete first step.
- The rules compute the ranking; the AI only writes the wording (reason and first step). If the AI is unavailable, items show a reason generated from the rules.
- **Why am I seeing this?** (added 9 Dec 2026, owner request F8): each Do now / Today item can show the factors behind its place in plain words (for example "Overdue by 2 days", "P1 priority", "This pillar has had no activity for 7 days", "Fits your next free slot"), whether each raised or lowered it, and a link to the task, goal, key date or alert it came from (principle 4).
- **Feedback:** "Not relevant" lowers the score of similar candidates for 14 days; snoozed items are hidden until their snooze date.

### 8.4 AI action risk tiers
| Tier | Behaviour | Examples |
|---|---|---|
| 0: silent | Applied automatically, listed in the activity log | NORMAL memory, nudge creation, ranking |
| 1: automatic with undo | Created with an "AI" badge, undo available for 24 hours | Create a task or idea in a non-sensitive context; add to Today; a learning task |
| 2: needs approval | Goes to Approvals | Anything about spending, investing or borrowing; medical matters (medicines, labs, symptoms); actions about other people; creating or changing goals; business stage changes; PERSONAL or SENSITIVE memories; editing items you created; review-proposed tasks; coach next steps (business steps ≤2 hours, habit steps; owner decision 9 Dec 2026: you accept each one); goal plan items, new habits and routine changes (R2a, owner decision 11 Dec 2026); saving a note or decision to the Library (FR-INB-06), whatever its source |
| 3: never | Not available to the AI | Deleting data; contacting anyone; creating finance transactions; giving medical diagnosis or dosing; changing settings or permissions (the one exception: routine changes, proposed through Approvals, FR-PLN-11) |

Every AI action is stored with: tier, proposal content, source, resulting state, and who decided (auto or owner).

### 8.5 Scheduled AI jobs
| Job | When (IST) | Does |
|---|---|---|
| Morning brief | 6:30 AM daily | Detectors → ranking → One Thing suggestion → brief |
| Evening prompt | 9:00 PM daily | Prompts the check-in; recaps the One Thing |
| Weekly review draft | Sunday 5:00 PM | Drafts per-pillar summaries so they're ready at the prompt |
| Memory upkeep | Daily | Expire, merge duplicates |
| Profile refresh | Nightly (2:00 AM) and on "Refresh profile" | Rewrites the About me summaries that have new facts, memories, life events or notes (FR-PRF-03) |

All jobs are safe to re-run (running one twice produces no duplicates) and are triggered by a scheduler protected by a secret.

### 8.6 Rule-based detectors (nudges)
- **Kept from v1:** stale goal, broken streak, overdue tasks, empty plan, morning brief.
- **New:**

| Pillar | Detectors |
|---|---|
| All | Weekly review due; 90-day focus ended; no "Focus now" project, or more than one; vision date near or past; inbox waiting; last database backup >35 days ago; scheduled jobs not running (no tick for 30 min) |
| Finance | Budget line ≥90% used; month with no salary; unattributed spending spike; savings spent or lost without a record (FR-FIN-01e); stale import (>7 days); stale planner snapshot (>30 days); goal funding behind plan; emergency fund below target |
| Goals | All "done when" criteria of an open goal are met (suggest marking it done, FR-GOL-03) |
| Business | Inactive business (14 days); KPI behind target 3 weeks in a row; stage checklist complete (suggest moving to the next stage) |
| Health | No check-in for 3 days; no workout for 5 days; sleep average below target for 7 days; medicine missed; checkup due |
| Relationships | Key date approaching; out of touch with someone |
| Learning | Voucher expiring; exam date approaching |
| Library | Decision due for review (FR-LIB-02). The one nudge whose title holds your words: "Time to look back: <title>" is shown in the app only, never in a notification, and AI features get neutral words instead |

### 8.7 AI provider
- One gateway: **Perficient Portkey** (confirmed allowed by the owner), through an OpenAI-compatible client, following the existing pattern in `InterviewPrep/src/server/ai/portkey.ts`. The existing provider adapters (OpenAI, Anthropic, Gemini, Ollama) stay in the code behind the same interface but are switched off by configuration **[D5]**.
- **Request settings:** a trace ID and the feature name are sent as metadata; Portkey's do-not-track setting is always on; the client never retries (Portkey handles retries and fallbacks); timeout per request.
- **Model routing by feature** (set in configuration, not code): small model for extraction, ranking wording and the brief; larger model for chat, the weekly review and the business coach.
- **Pictures** go to the AI only when the owner presses **Read the text** on one (FR-ATT-06); the model must be able to read pictures.
- **Cost:** usage (tokens, estimated cost) is recorded for each call and shown in Settings → System → AI usage, for visibility only. **No budget cap [D10]** (single user).

---

## 9. Non-functional requirements

| Area | Requirement |
|---|---|
| Performance | Board first meaningful paint ≤2 s at p95 on mid-range Android over 4G. Board data from 1 aggregated request. Lists paginated at 50. AI never blocks Board render (AI parts load progressively) |
| Availability | Hosted (Vercel + Supabase). Short outages are acceptable (single user). Scheduled jobs log success/failure |
| Security | All data scoped to the user ID on the server for every query; auth checked in every route handler (middleware cookie check is not enough on its own). Scheduled jobs and import endpoints protected by a secret or session. Secure, HTTP-only cookies. Rate limiting on auth endpoints. Uploads checked for file type and size (CSV ≤4 MB and JSON ≤1 MB through the API; vision images ≤5 MB and attached pictures and PDFs ≤10 MB uploaded straight to private storage with signed URLs; ARCHITECTURE AD4) |
| Privacy | Sensitivity classes: S1 normal, S2 personal (journal, relationships), S3 sensitive (finance, health). Logs and error reports contain error codes and operation names only, never amounts, notes, health values, names or file contents. Raw import files are discarded after parsing (only the file hash and batch metadata are kept). No third-party analytics |
| Deleting | A deleted note, Inbox item, memory or file can't be found or fetched again: not by search, the chat's tools, related items or suggestions, not in the export's own tables and not in Storage. Suggestions waiting from a deleted Inbox item are withdrawn, and a deleted memory isn't proposed again from the same source (only a one-way hash of its words is kept, so a different wording isn't recognised; "Never remember this" blocks it from every source). A chat reply that quoted it stays, in the chat and in exports, until that chat is deleted; the delete dialogs say so. Restoring an export brings back what was in it, and the restore screen says so first. Backups keep old copies until they expire |
| AI safety | Health guardrail (FR-HLT-07); no financial product recommendations (the AI may model your own numbers but must not recommend specific securities); every AI statement about your data links to its source |
| Reliability | Imports are all-or-nothing and safe to repeat. Scheduled jobs are safe to re-run. **Database backups are manual:** an encrypted backup through CI, run by the owner weekly or monthly (ARCHITECTURE AD2 §16.5), plus an on-demand JSON export. Data written since the last backup can be lost if the database is lost (accepted risk) |
| Accessibility | WCAG 2.2 AA: keyboard navigation, visible focus, labelled inputs, contrast ≥4.5:1, no meaning conveyed by colour alone |
| Responsive / PWA | Mobile-first, built for a 360 px width up to desktop. Installable PWA (manifest, icons). Offline (web and PWA): show a clear offline banner; read-only cached Board is SHOULD; offline editing is out of scope. The Android app works offline (§7.22) |
| Localisation | English only. Time zone fixed to Asia/Kolkata on server and client (avoids hydration mismatch). Money shown as INR in en-IN grouping (₹1,85,000; lakh/crore abbreviations on charts). Dates shown as 6 Dec 2026 |
| Maintainability | Validation schemas at every boundary. Server data access by module (service layer); UI only calls APIs or hooks. One ADL per architectural decision |
| Testing | Unit tests for: import parsing and mapping (v1 and v2, quoting, `""` inside cells, line breaks inside cells, BOM, `\r\n`, formula-guard removal, every FR-FIN-01a validation rule, every FR-FIN-01b class rule), planner sync ingest, duplicate detection, ranking, risk tiering, detectors, Life-Board import, planning (FR-PLN-09). End-to-end tests for J1, J2, J4, J5, J7 and Planning. **Every v1 module that is kept gets a regression suite as part of its bug-fix pass (§4).** CI runs lint, type checking, unit tests, end-to-end tests and a build |
| Observability | Request IDs; AI usage table; job run log; import batch log |

---

## 10. Pages and screens

| Route | Screen | Key content | Release |
|---|---|---|---|
| `/login`, `/forgot`, `/reset` | Auth | Sign in; password reset; sign-up hidden after the owner exists **[D3]** | MVP |
| `/profile` | About me | Profile sections (facts, AI summary, my notes, history) and life events (§7.21) | MVP |
| `/onboarding` | First-run wizard | Pillars, Life-Board import, profile import, routine, finance imports | MVP |
| `/board` | Life Board (home) | §7.1 | MVP |
| `/pillars/[slug]` | Pillar detail | §7.2 | MVP |
| `/tasks` | Tasks | Views, filters by pillar/source, repeating tasks | MVP |
| `/projects`, `/projects/[id]` | Projects | Stages, Focus-now rule, linked tasks | MVP |
| `/goals` | Goals | By pillar, measure links, on-track status | MVP |
| `/habits` | Habits | Streaks, today's ticks | MVP |
| `/journal` | Daily entry + journal | §7.6 | MVP |
| `/inbox` | Capture inbox + parked | §7.7 | MVP |
| `/finance` | Finance overview | Tabs: Overview (net worth, month spend vs plan, goal funding) · Transactions (read-only list, filters) · Budgets · Investments and loans · Imports (history) | MVP |
| `/finance/import` | Import wizard | Upload → preview/mapping → confirm, for Finance Clarity CSV and Master Planner JSON | MVP |
| `/businesses`, `/businesses/[id]` | Businesses | List with stage/KPI/profit; detail with checklist, KPIs, profit, AI next steps | MVP |
| `/health` | Health | Check-in, trends, medicines, checkups (lab reports in R2) | MVP |
| `/relations` | People and key dates | People list, upcoming dates, log contact | MVP |
| `/learning` | Learning | Items, certifications, voucher/exam alerts | MVP |
| `/library` | Library | Notes, decisions and resources (§7.13a) | V2 |
| `/reviews`, `/reviews/[id]` | Weekly review | Draft → finalise; history | MVP |
| `/approvals` | Approvals | §7.16 | MVP |
| `/chat` | Chat | Sessions, personas, action chips | MVP |
| `/settings` | Settings | Profile & routine (incl. day templates) · Pillars · Notifications (incl. push per device) · Connections (personal access tokens, planner sync status) · Memory · System (`/settings/system`: System health, Success metrics, AI usage and AI model as tabs; their old addresses open it) · Imports & mappings · Data export/restore · Account (V2 Phase 1, 22 Dec 2026) | MVP |
| `/planning` | Time-block planner | Day view, templates, schedule tasks, AI re-plan review (§7.20) | MVP **[D6]** |
| `/backlog` | Backlog | Developer use only; not in navigation **[D7]** | Dev only |

**Navigation:**
- **Mobile:** bottom bar with Board · Today (tasks) · Capture (+) · Chat · More.
- **Desktop:** sidebar grouped as Board · Pillars · Do (Tasks, Planning, Projects, Habits, Inbox) · Life (Finance, Businesses, Health, Relations, Learning) · Reflect (Journal, Reviews, Library) · AI (Chat, Approvals) · Settings.
- The command palette is kept.
- **Android app (§7.22):** the same screens and the mobile navigation above.

---

## 11. Roles and permissions

| Role | Who | Can |
|---|---|---|
| Anonymous | Not signed in | Login, forgot/reset password, public landing page only |
| Owner | The signed-in user | Full create/read/update/delete on their own data; approve or reject AI actions; settings; export/delete account |
| AI agent | Server-side AI acting for the owner | Read the owner's data through server tools; write only according to the tiers in §8.4; never Tier 3 |
| Scheduler | Vercel Cron / local scheduler with `CRON_SECRET` | Run the jobs in §8.5; create nudges, briefs and drafts; no deletes; no Tier-2 actions without creating an approval |
| Integration token | Personal access token, created in Settings → Connections | Scoped: `import:planner` (MVP, Master Planner sync); later `import:finance` (Finance Clarity sync) and `read:*` (MCP server, R2). Can be revoked; shown once at creation; stored only as a hash; last-used time shown |

| Action | Owner | AI | Scheduler | Token |
|---|---|---|---|---|
| Read own data | ✔ | ✔ (through server tools) | ✔ (job scope) | ✔ (`read:*` scope, R2) |
| Create tasks/ideas | ✔ | Tier 1 | Via approval | ✘ |
| Create goals / stage changes | ✔ | Tier 2 | Via approval | ✘ |
| Import finance data | ✔ | ✘ | ✘ | ✔ (`import:*` scope) |
| Delete anything | ✔ | ✘ | ✘ | ✘ |
| Change settings/permissions | ✔ | ✘ | ✘ | ✘ |

---

## 12. Data requirements

### 12.1 Entities
> **The authoritative schema is `DATABASE.md`.** The list below is the product-level view written before the schema was designed. Where they differ, DATABASE.md wins. For example: pillar status is stored on `pillars`; budgets are calculated from planner plan lines, so there is no `Budget` table; finance accounts are removed; time-block templates are rows (`template_blocks`); mood and energy live on `daily_entries`.

**Existing (kept, with changes):**

| Entity | Changes |
|---|---|
| User, Account, Session, VerificationToken | + time zone (default Asia/Kolkata), routine settings, notification settings; `aiProvider` column kept but ignored while Portkey is the only provider **[D5]** |
| Project | + stage, pillar, business link |
| Task, SubTask | + pillar, source, AI review state, undo deadline, estimate in minutes, repeat rule, links to goal/business/person |
| Habit, HabitLog | + pillar |
| Journal | Unchanged (free-form rich text) |
| DailyPlan → **DailyEntry** | One Thing, one thing done, did, off track, mood, energy (replaces the morning/evening note fields) |
| Goal | Category → pillar; + measure type and measure reference |
| Idea → **InboxItem** | + state (NEW / PARKED / CONVERTED), conversion target |
| HealthLog | + types: WORKOUT_MIN, ENERGY; + source (MANUAL / DEVICE) |
| LearningItem | + pillar, exam date, voucher value, voucher expiry |
| ChatSession, ChatMessage | Unchanged |
| AiMemory | + pillar, sensitivity, status, source reference |
| Nudge | + pillar; new kinds per §8.6 |
| FinanceAccount, FinanceCategory, FinanceTransaction, Budget | + transaction class, import batch, fingerprint, business slug, planner-goal link |
| TimeBlock, TimeBlockTemplate | Refactored per §7.20; existing fields kept where they still fit **[D6]** |
| BacklogItem | Kept as-is (developer only) **[D7]** |

**New:**

| Entity | Key fields |
|---|---|
| Pillar | user, slug, name, icon, colour, order |
| PillarStatus | user, pillar, score, now, target, next, updated date (current values shown on the Board) |
| Review | user, week start, focus pillars, AI draft, finalised date |
| ReviewPillar | review, pillar, score, now, target, next, summary |
| Focus | user, text, why, start date, end date (start + 90 days), status |
| Vision | user, icon, image path, title, target date, order |
| Business | user, name, slug, URL, type, stage, pitch, north-star metric, revenue target, status |
| BusinessChecklistItem | business, stage, text, done, done date, order |
| BusinessKpi / KpiEntry | business, name, unit, target / KPI, week start, value |
| Person | user, name, relationship, city, notes, contact frequency, last contact date |
| KeyDate | user, person (optional), title, date, repeats yearly, reminder lead days |
| Medication / MedicationLog | user, name, dose, schedule, start, end, active / medication, scheduled time, status (taken/skipped/missed) |
| Checkup | user, type, repeat interval, last done, next due |
| LabReport / LabResult (R2) | user, file path, date, status / report, test, value, unit, reference low/high, confirmed |
| ImportBatch | user, source (FINANCE_CLARITY_CSV / PLANNER_JSON / PLANNER_SYNC / LIFEBOARD_JSON / PLOS_EXPORT / PROFILE_MD), format version, file/content hash, row counts, totals, status, error code |
| ApiToken | user, name, token hash, scopes, allowed origin, created, last used, revoked date |
| PushSubscription | user, device label, endpoint, keys, created, last success, failure count |
| CategoryMapping / NoteRule | user, source category → PLOS category + class / user, note pattern → class + category, priority |
| PlannerSnapshot | user, import batch, taken date, return assumptions (JSON) |
| Holding, Liability, PlanLine, PlannerGoal | snapshot, name, category/type, current value, amount invested, monthly SIP, outstanding, EMI, monthly amount, essential/flexible, target, target date |
| AiAction | user, tier, type, payload, reason, source reference, status (APPLIED / PENDING / APPROVED / REJECTED / EXPIRED / UNDONE), decided by, decision date |
| AiUsage | user, feature, model, input tokens, output tokens, estimated cost, created date |
| NotificationPref / NotificationLog | user, type, channel, enabled, time / user, type, channel, sent date, status |
| JobRun | job, started, finished, status, counts |

### 12.2 Data rules
- Money is stored as `Decimal(12,2)` and serialised as strings in the API. Currency is INR.
- Dates without a time are stored as date-only and treated as IST. Times of day are stored as minutes from midnight (the v1 convention).
- Every user-owned row has a user ID and is deleted when the user is deleted.
- Planner snapshots are never edited; each import adds a new one.
- Retention:
  - Chat and memories: kept until you delete them.
  - Nudges: expire after 14 days.
  - AI actions: kept for 12 months.
  - Raw import files: not kept.
  - Lab files (R2): kept until you delete them, in private storage.
- Seeds, fixtures and tests use made-up data only.

### 12.3 Migration
- **[A3]** Confirmed: the v1 production database contains only test data.
- **[D11] Start fresh.** The v1 data isn't migrated. The rebuilt schema is applied to a clean database, and real data comes from the Life-Board, profile and finance imports during onboarding.

---

## 13. Integrations

| Integration | Purpose | Direction | Method | Release |
|---|---|---|---|---|
| Perficient Portkey | All AI calls | Outbound | OpenAI-compatible API, server only; key in environment variables | MVP |
| Supabase Postgres | Primary database | — | Prisma; pooled + direct URLs | MVP |
| Supabase Storage | Vision images (MVP), lab files (R2) | — | Private bucket, short-lived signed links | MVP |
| Resend | Email for auth and notifications | Outbound | API key on the server | MVP |
| Web Push | Phone and desktop notifications without a native app **[D8]** | Outbound | Service worker + VAPID keys; subscriptions stored per device | MVP |
| Vercel Cron | Scheduled jobs | Inbound | `x-cron-secret` header | MVP |
| Finance Clarity | Transactions | Inbound (file) | CSV upload, v2 format (v1 also accepted), contract in §7.9.1 | MVP |
| Finance Clarity direct sync | Transactions without a file | Inbound (API) | Ingest endpoint + `import:finance` token; needs a Finance Clarity change | Later |
| Master Financial Planner | Assets, loans, holdings, plan, goals | Inbound (API + file) | "Sync to PLOS" → ingest endpoint with an `import:planner` token (FR-FIN-06a); JSON upload as fallback. Needs a change in the `master-financial-planner` repo | MVP |
| Life-Board (v1) | One-time migration | Inbound (file) | JSON backup upload (§7.19) | MVP |
| PWA Share Target | Share the Finance Clarity CSV from the Android share menu into PLOS | Inbound | Web manifest `share_target` | R2 |
| GitHub REST API | Business activity (commits/PRs per linked repo) | Inbound | Read-only token | R2 |
| YouTube Data API | Trailhead Simplified channel stats → KPIs | Inbound | API key | R2 |
| MCP server | Ask Copilot in VS Code about your PLOS data | Outbound (read) | Integration token, read-only | R2 |
| Android app (Expo) | The whole app on the phone, working offline (§7.22) | Both | PLOS API + its own sign-in session | R3, in build from 17 Dec 2026 **[D15]** |
| Firebase Cloud Messaging | Server-sent notifications to the Android app ("Approvals waiting", test) | Outbound | Service-account key on the server | R3 |
| GitHub Releases | Where each Android app version is published; the server reads it so the app can offer updates (FR-MOB-09) | Outbound (read) | Read-only token on the server | R3 |
| Wearables (Health Connect / Google Health API) | Device health data | Inbound | — | Future |

**Failure handling for every integration:**
- Errors are returned as a structured result with a code.
- You see a plain-language message saying what happened, whether your data is safe, and what to do next.
- Nothing is half-written.

### 13.1 Hosting and domain [D9, D14]
- **Final production domain:** `life.wishveshujawane.in`.
- **Until cutover:** that domain keeps serving the old Life-Board page. PLOS v2 runs on its current Vercel domain (`plos.cloud101.in`).
- **Cutover condition:** the MVP Board matches the Life-Board's features and the Life-Board data import has been checked against the backup.
- **At cutover:**
  1. Point `life.wishveshujawane.in` at the PLOS Vercel project.
  2. Redirect `plos.cloud101.in` to it permanently.
  3. Update the app URL setting (`APP_URL`), the Web Push origin and the PLOS URL configured in the planner at `finance.wishveshujawane.in`.
  4. Archive the Life-Board repo (keep its last backup).

---

## 14. Loading, empty and error states

### 14.1 Global patterns
| State | Pattern |
|---|---|
| Loading | Skeletons match the final layout; the top progress bar shows during navigation; no full-screen spinners. AI parts show "Thinking…" placeholders while the rest of the page is already usable |
| Empty | Each empty state explains what the area is for and offers one main action |
| Error | Plain-language message (what happened, whether data is safe, what to do next) + Retry. Never shows raw server text or data values |
| Offline | Top banner "You're offline. Changes can't be saved." Save buttons disabled |
| Session expired | Opening a page: `/login?reason=expired` with a banner, then back to the original page. While working: the page and everything typed stay, with "Sign in again" in a new tab |
| AI unavailable | Banner "AI is paused. Showing rule-based suggestions." Rule-based ranking, detectors, planning fill and reviews keep working |

### 14.2 Screen-specific states
| Screen | Empty | Error / edge case |
|---|---|---|
| Board (first run) | "Let's set up your board" → onboarding | If the summary request fails: show cached sections + Retry |
| Board: Do now | "Nothing urgent. Pick from Today or capture an idea." | Ranking fails → show overdue + Today-flagged tasks |
| Pillar | "No goals or habits yet for {pillar}." → Add goal | — |
| Finance (no imports) | "Import your Finance Clarity CSV and Planner backup to see your money." → Import | Stale data banner when an import is older than 7 days or the snapshot older than 30 days |
| Import preview | — | Wrong file type → "This isn't a Finance Clarity CSV or a Planner backup." Row errors list the row number + reason; nothing is imported. All rows duplicates → "Nothing new to import." Unmapped categories → confirm disabled, with mapping shown inline |
| Businesses | "Add your first business." | KPIs never entered → "Enter this week's numbers." |
| Health | "Do your first check-in (30 seconds)." | Value out of the plausible range (e.g. sleep >16 hours) → inline validation |
| Relations | "Add the people who matter and their key dates." | — |
| Approvals | "Nothing waiting for you." | Approving an item whose target was deleted → "This item no longer exists" and it is closed |
| Weekly review | — | AI draft failed → empty fields with the raw numbers; can still be finalised |
| Chat | Persona picker + example prompts | AI timeout → keep the user's message; Retry button; no duplicate message |
| Memory | "PLOS hasn't learned anything yet. Chat or import your profile." | — |
| Onboarding import | — | Life-Board JSON invalid → name the file and the problem; nothing written |

---

## 15. Scope

### 15.1 MVP (Release 1)
Build order: 0 → 7. Each step includes the bug-fix pass (§4) for the v1 modules it touches.

| Step | Contents |
|---|---|
| 0. Foundation | Framework upgrade **[D2]**; Portkey adapter (others off) **[D5]**; clean database **[D11]**; closed sign-up **[D3]**; Auth bug-fix pass + tests; CI with end-to-end tests |
| 1. Core model | Pillars, routine settings, key dates, AI action log, personal access tokens |
| 2. Board + onboarding | Board, pillar pages, About me profile (facts, notes, life events), 90-day focus, vision, Life-Board import, profile import |
| 3. Do | Tasks (repeating, AI review states), projects (stages), habits, inbox, daily entry + journal; **Planning refactor/rebuild [D6]** |
| 4. Finance | CSV import (v2 + v1, §7.9.1), planner direct sync + file fallback **[A5]**, mapping, net worth, budget vs actual, goal funding, loans, alerts |
| 5. AI brain | Memory extraction + approvals, AI-written About me profile, ranking engine, risk tiers, detectors, scheduled jobs, chat with data tools, weekly review |
| 6. Life modules | Businesses (stages, checklists, KPIs, profit and loss, coach); Health (check-in, trends, medicines, checkups, coach); Relationships; Learning/certifications; goal measures |
| 7. Notifications + release | In-app, email, Web Push **[D8]**; settings; data export/restore; account deletion; accessibility checks; domain cutover **[D9, D14]** |

### 15.2 Later releases
| Release | Items |
|---|---|
| R2 | Lab report extraction **[D13]**, PWA share target, GitHub + YouTube connectors, MCP server (`read:*` token), read-only offline Board |
| R3 | **Android app (§7.22) [D15]:** in build from 17 Dec 2026, ahead of R2 (owner decision). Native, works offline, every MVP screen, reminders, in-app updates, app lock, share into PLOS, widget (ADL #39, #55) |
| Later | Finance Clarity direct sync (FR-FIN-14) **[D4]** |
| **V2** | The phases in `docs/plos_enhancement_V2.md` **[D16]:** tablet layouts, universal capture and search, notes and decisions, orchestration, Google Calendar, Gmail and Drive, Health Connect, social accounts, voice. Each phase adds its requirements here when it's built |

### 15.3 Out of scope
- Multi-user, sharing, family accounts, teams.
- Bank linking, SMS reading, Account Aggregator, payments, trading execution.
- Specific investment, tax or insurance product recommendations; medical diagnosis or treatment advice.
- Re-creating Finance Clarity's entry UI or the Master Planner's planning maths inside PLOS.
- Multiple currencies; languages other than English; native iOS.
- Notion integration; Ollama/local models in use; per-user AI provider selection (the adapter code stays, switched off) **[D5]**.
- Offline editing on the web and the PWA (the Android app has it, §7.22); real-time collaboration.
- App-store distribution (Google Play); an on-phone copy of the whole database with its own rules (the phone keeps saved server answers and waiting changes only).
- Calculated composite "life score" (scores stay self-rated).
- Vector or semantic memory search.

---

## 16. Success criteria

Measured over the first 8 weeks after MVP launch, from the day the production account was created. Shown in **Settings → System → Success metrics** (IMPLEMENTATION-PLAN 14.8): each metric with its target, the current figure and whether it's on target; speed, privacy and quality are measured outside the app.

| Area | Metric | Target |
|---|---|---|
| Adoption | Days the Board is opened | ≥6 of 7 days, every week |
| Adoption | Evening check-ins completed | ≥5 of 7 days |
| Reflection | Weekly reviews finalised | 8 of 8 weeks |
| AI value | AI-suggested Do-now/Today items completed or accepted | ≥60% |
| AI value | Auto-created (Tier 1) items undone | ≤15% |
| AI value | Pending memories approved (sign the extraction is accurate) | ≥70% |
| Coverage | Pillars with at least 1 active goal or habit | 8 of 8 |
| Finance | Imported totals match the source CSV totals per class | Off by at most ₹1 for every import |
| Finance | Re-importing the same file | 0 duplicates |
| Business | Active businesses with a KPI update each week | 100% |
| Health | Weeks with ≥3 logged workout days | ≥6 of 8 |
| Relationships | Key dates with a reminder sent before the date | 100% |
| Performance | Board p95 load on mobile 4G | ≤2 s |
| Privacy | Sensitive values found in logs or notifications (by automated test + review) | 0 |
| Quality | Kept v1 modules passing their regression suites on the upgraded stack | 100% before release |
| Planning | Days with a plan created and ≥1 block marked done | ≥5 of 7 days |
| Finance | Planner syncs that create a duplicate snapshot for identical content | 0 |

---

## 17. Assumptions

| ID | Assumption | Status (6 Dec 2026) |
|---|---|---|
| A1 | There is one real user (the owner), in the Asia/Kolkata time zone, using INR | Confirmed |
| A2 | The Mind/Self and Home pillars need no special modules; goals, habits, tasks and the journal are enough | Confirmed |
| A3 | The v1 production database contains only test data | Confirmed |
| A4 | The Finance Clarity CSV format | Confirmed. v2 shared by the owner on 6 Dec 2026; contract in §7.9.1, including the alias and savings-correction handling |
| A5 | The Master Planner backup JSON structure is stable | Confirmed. Fed directly into PLOS through "Sync to PLOS" (FR-FIN-06a), with file upload as a fallback |
| A6 | Vercel + Supabase plans are enough for one user's data and jobs | Confirmed |
| A7 | Primary devices are Android (Chrome, installed PWA) and a Windows desktop browser | Confirmed |
| A8 | Perficient Portkey is allowed for this personal use | Confirmed |

## 18. Decisions (resolved)

| ID | Decision | Resolution |
|---|---|---|
| D1 | Rebuild approach | **Refactor `C:\PLOS` in place**, one module at a time, with a bug-fix pass and tests for every module (§4) |
| D2 | Framework versions | **Upgrade** first, before feature work |
| D3 | Sign-up | **Closed** after the owner account exists; per-user data scoping kept |
| D4 | Adding transactions by hand in PLOS | **Off.** The chat's `log_expense`/`log_income` are removed. Direct sync from Finance Clarity is later work (FR-FIN-14) |
| D5 | AI providers | **Portkey is the only active provider.** The other adapters' code stays, switched off; the selector UI is hidden |
| D6 | Time-block planner | **Not working in v1. Refactor, test thoroughly and rebuild in MVP** (§7.20) |
| D7 | Backlog + Builder persona | **Developer only**; hidden from navigation |
| D8 | Notifications | **Email + Web Push** (+ in-app) |
| D9 | Production domain | **`life.wishveshujawane.in`**; cutover per §13.1 |
| D10 | AI budget cap | **None** (single user). Usage tracked for visibility only |
| D11 | v1 data | **Start fresh** + imports |
| D12 | AI risk tiers | **As written** (§8.4) |
| D13 | Lab report extraction | **R2** |
| D14 | Retire the old Life-Board page | **After** the MVP matches its features and the import is verified (§13.1) |
| D15 | Android app (17 Dec 2026) | **Build R3 now** as a native Android app that works offline and syncs with the PLOS API (§7.22). Android only; a signed APK built by CI and installed by hand, with in-app updates; reminders scheduled on the phone plus Firebase for server events; the web app and PWA stay unchanged (ADL #55) |
| D16 | Enhancement V2 (22 Dec 2026) | **Approved.** Order, scope and owner decisions in `docs/plos_enhancement_V2.md`. It brings text search, calendar, mail, documents, social analytics and voice into scope, one phase at a time. Semantic search only if text search proves too weak; several currencies, family accounts and app stores stay out |

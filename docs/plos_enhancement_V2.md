# PLOS Enhancement V2: audit, decisions and plan

| | |
|---|---|
| **Date** | 22 Dec 2026 |
| **Audited** | Branch `stage` at `0383d13`, by reading the code, the CI history and running copies of the AI rule files. Nothing ran on a phone, a browser or a database |
| **Blueprint** | [PLOS_Personal_Operating_System_Product_Blueprint_v1.1.docx](PLOS_Personal_Operating_System_Product_Blueprint_v1.1.docx) (17 sections plus appendices) |
| **Status** | Approved by the owner on 22 Dec 2026. The decisions are in §2. **Progress (2 Jan 2027):** Phases 0 and 1 are in production; Phase 2 is mostly done on the web and not started on the phone; Phase 3 has its first step. Next work: [USER-STORIES-V2.md](USER-STORIES-V2.md) |
| **Rules** | The root documents still govern (AGENTS §1). A phase's requirements are added to PRD, DESIGN, ARCHITECTURE, DATABASE and API in the same change that builds them |

**Contents:** 1 North star · 2 Decisions · 3 Summary · 4 Architecture · 5 Features · 6 Blueprint matrix · 7 Bugs · 8 Pillars · 9 Second brain · 10 AI team and voice · 11 Devices and widgets · 12 Integrations · 13 Socials · 14 Roadmap · 15 How we work · 16 What the owner sets up · 17 Coverage · 18 Owner-reported issues · 19 Review of the Replit work

---

## 1. North star

> **Create an impact globally**, while living well: healthy, present with family, financially secure.

This is the owner's stated goal. PLOS keeps it in view instead of filing it away:
- It is the top **Vision**. 90-day focuses and goals can say how they serve it.
- The Chief of Staff uses it as a tie-breaker when two things compete for the same time.
- The 90-day review asks one question: *what did this cycle change for people beyond me?* Evidence comes from real records (learners taught, community members, content reach, product users), never from an invented score.
- It never outranks health, family or rest. Those stay protected time.

**Everything is connected.** No feature below is a separate app. Each item can link to any other, one search covers all of them, and the same AI team reads across them. A module that can't be linked, searched and reviewed isn't finished.

---

## 2. Owner decisions (22 Dec 2026)

| # | Decision | Answer |
|---|---|---|
| 1 | Phone app on production | Yes, but **not yet**. The owner tests everything on stage first |
| 2 | Pillars | Keep the 8 stored pillars; **show 6 groups** |
| 3 | Search, notes, decisions | In scope. Text search first; semantic search only if real questions fail |
| 4 | Google Calendar and Gmail | **Both**, with several Gmail accounts |
| 5 | Backups | **No automatic backup.** PLOS creates a "Take a PLOS backup" task when the last one is over a week old, and ticks it when the backup is recorded |
| 6 | AI provider | Stays on the Perficient gateway. If the owner leaves, he gets another API key. The provider stays replaceable by configuration |
| 7 | Refunds | Subtracted from that category's spending |
| 8 | Widget titles | Hidden when app lock is on, with a switch to override |
| 9 | Pushing | **Only when a phase is complete**; from 2 Jan 2027, when a *release* of the user stories is complete |
| 10 | APK | One after the bug fixes (0.1.11); one on request on 31 Dec 2026 (0.1.18). **The next one after Phase 2 is finished on the phone** (release B; changed by the owner, 2 Jan 2027), then after Phase 6 |
| 11 | Testing | Thorough, at phase boundaries; not a full run for every small feature |
| 12 | Design | UI and UX quality is never traded for speed |
| 13 | New scope | Drive for documents, several Gmail accounts, social accounts with a specialist, phone health data, brain dumps, a voice for every agent, one connected system |
| 14 | Sleep (2 Jan 2027) | Asked in the morning, never in the evening check-in |
| 15 | Photos and PDFs (2 Jan 2027) | In PLOS's private storage with size limits; large documents move to Google Drive in Phase 5 |
| 16 | Who works on `stage` (2 Jan 2027) | One tool at a time. Replit has stopped |
| 17 | Merging to production (2 Jan 2027) | After release A of the user stories, not before |

---

## 3. Summary of the audit

PLOS is a mature, well-built product: 61 tables, about 160 API routes, encrypted offline mobile sync, a risk-tiered approval system and green CI. The foundations stay.

Four things made it unsafe as the only system:
1. **Journal text could be lost**, on production, by coming back to a day.
2. **Phone and web hold different data**: the app only talks to stage (decision 1).
3. **Backups were unproven**: manual, kept 7 days, never restored, and a "production" backup could silently contain stage.
4. **The second brain is mostly missing**: no notes, resources, decisions, files or search; pinned memories could be dropped from AI prompts.

| Strengths | Weaknesses |
|---|---|
| Approvals, risk tiers and undo | Old screens and forms overwrote newer data |
| Sign-in, data isolation, row-level security on every table | No search or knowledge layer |
| Planning engine and planner sync | Goals aren't linked to projects |
| Rules shared between web and mobile | Almost no tablet layout |

---

## 4. Architecture map

| Layer | What exists |
|---|---|
| Web | Next.js on Vercel Hobby (Mumbai); installable; not usable offline |
| Android | Expo SDK 58, encrypted SQLite, ordered change queue, app lock, share, one widget; stage only |
| Backend | Services behind one route wrapper; Supabase Postgres and Storage |
| Jobs | Supabase calls PLOS every 15 minutes (production) |
| AI | One gateway → Portkey → one model; personas; read-only tools; approval pipeline |
| Integrations | Master Planner (live sync), Finance Clarity (CSV), email, web push, Firebase, GitHub Releases |

| Decision | What |
|---|---|
| **Retain** | One backend, one database, the Expo app, approval tiers, planner sync, the change queue |
| **Improve** | Send only changed fields; one shared list of what each change refreshes; honest AI cost |
| **Extend** | Notes, links, attachments and search in the existing Postgres |
| **Avoid** | Microservices, a graph database, a separate vector store, independent agents with their own memory |

---

## 5. Feature inventory (at audit)

| Module | Web | Android | Main gap |
|---|---|---|---|
| Sign-in | Verified | Verified | No device list |
| Board | Verified | Partial | Went stale; approvals can't be decided there |
| Tasks | Verified | Full | No goal, business or person picker |
| Projects | Verified | Full | Milestones are plain text |
| Habits | Verified | Full | Ignored a changed day type |
| Planning | Verified (strongest) | Partial | Touch scrolling moved blocks |
| Goals | Verified | Partial | No project link; stale stored progress |
| Journal | Data-loss bug | Data-loss bug | No search |
| Inbox | Verified | Full | Text only |
| Health | Verified | Partial | No records, appointments or device data |
| Learning | Verified | Partial | One notes field; no revision |
| Finance | Verified | Partial, online only | No accounts, insurance, recurring items or forecasts |
| Businesses | Verified | Partial | No leads or customers |
| Relations | Verified | Partial | No commitments |
| Reviews | Weekly only | Partial, lost input | No monthly, 90-day or annual review |
| Chat, Memory | Verified | Full or near | No sources in answers; weak recall |
| Approvals | Verified | Queues offline | Edits replaced the original proposal |
| Export/restore | Partial | Web only | D-10, D-11 |

---

## 6. Blueprint traceability

| Blueprint feature | Web | Mobile | Backend | Gap | Phase |
|---|---|---|---|---|---|
| §3 Pillars | Partial | Done | 8 pillars | Hidden in web navigation; groups | 0 |
| §4.1 Goal → project → milestone → task | Partial | Partial | Goal–task only | Project link, real milestones | 4 |
| §4.2 Calendar | Blocks | Blocks | No events | External calendar | 5 |
| §4.3 Life timeline | Missing | Missing | Life events only | Combined view | 9 |
| §4.4 Personal CRM | Partial | Partial | People, contacts, dates | Commitments | 3 |
| §4.5–4.7 Experiments, opportunities, annual report | Missing | Missing | Missing | — | 9 |
| §5.1 Universal capture | Text | Text, links, CSV | Text ≤500 characters | Long text, voice, photo, PDF, links | 2 |
| §5.2 Capture processing | Manual | Manual | Missing | AI sorting | 2 |
| §5.3 Notes, resources, decisions | Missing | Missing | Missing | Core of the second brain | 3 |
| §5.4–5.5 Memory rules | Partial | Partial | Good base | History, verified date, confidence | 0, 3 |
| §5.6 Search | Page names | Missing | Text match on memories | One search | 2 |
| §6.2 Specialist roles | 8 personas | Same | Shared context | Career, Family, Social | 0, 7 |
| §6.3 Four modes | Implicit | Implicit | Risk tiers | Make visible | 4 |
| §6.4 Approval safety | Mostly | Mostly | Strong | Original proposal, execution result | 0, 5 |
| §6.5 Briefings | Daily, weekly | Same | Partial | Monthly, 90-day | 4 |
| §7.1–7.2 Tablet | Icon rail | Portrait phone layout | — | Two-pane layouts | 1 |
| §7.3 Sync | Went stale | Incomplete | Partial | D-01 to D-07 | 0 |
| §7.5 Widgets | — | One, read-only | — | Freshness, privacy, capture | 0, 6 |
| §8 Routines | Daily, weekly | Same | Partial | Evening carry-forward | 4 |
| §9 Integrations | Missing | Missing | Missing | Google, health, socials | 5, 6, 7 |
| §10–11 Architecture, privacy | Strong | Strong | Strong | General audit log | 5 |
| §13 QA | Strong | Logic only | Strong | Tablet, multi-device, restore | 0, 1 |

**Blueprint §2.4 questions:** AI cost wasn't measured (always US$0). Expired approvals can't be approved. Editing an approval updates the same proposal. Journal persistence failed (D-01, D-02). Progress rules weren't consistent (D-19).

---

## 7. Bugs and risks

**Status:** *Fixed* means fixed in code with tests, on `stage` in Phase 0. What needs a phone or a browser is listed in the Phase 0 checklist (§14).

### Critical and high
| ID | What happened | Fix | Status |
|---|---|---|---|
| **D-01** | Web journal: coming back to a day showed a blank or old editor, and typing replaced the saved text. Two devices on an empty day did the same | Saved text goes into the cache; the server never replaces text for a save that names no version; a conflict keeps both texts | Fixed |
| **D-02** | Phone journal: an old copy was saved with the new version's number, so web edits were overwritten without a conflict | The version only moves together with the text on screen | Fixed |
| **D-03** | Text sent in the background was missing from the phone's saved copy; "Keep mine" could then lose it | Same document rules in the background; sent changes stay visible until fresh data arrives; "Keep mine" keeps both | Fixed |
| **D-04** | Phone health check-in: a blank offline form deleted values logged elsewhere | Only changed fields are sent | Fixed |
| **D-05** | Phone task editor reverted newer edits | Only changed fields are sent | Fixed |
| **D-06** | Phone screens didn't refresh on return, yet said "Last synced" | Refresh on return, on "Sync now", by pulling down, and on a new day | Fixed |
| **D-07** | An open web Board never showed phone changes or the new day | Refresh on focus and on a new day | Fixed |
| **D-08** | A production backup without its secret silently backed up stage | Each target uses only its own secrets and stops when one is missing | Fixed |
| **D-09** | A refund added to spending; screens disagreed | Refunds are subtracted, by one shared rule (decision 7) | Fixed |
| **D-10** | An export with a vision picture couldn't be restored into a new account | Foreign picture paths are left out and counted | Fixed |
| **D-11** | Exports over 4 MB, or from an earlier version, were refused | Compressed export and restore; earlier compatible versions accepted | Fixed |
| **D-12** | Renaming a category at the source re-imported old rows, with no undo | Likely duplicates are skipped by default; an import can be undone | Fixed |
| **D-13** | An unfinished P1 planned for yesterday vanished from the Board | A past plan counts as no plan | Fixed |
| **D-14** | With a full profile, AI features received 0 of 15 memories, pinned ones included | Memories have reserved room; the profile is trimmed by relevance | Fixed |
| **D-15** | Scrolling over a Planning block on touch moved and saved it | Long-press to drag | Fixed |
| **D-16** | Phone weekly review lost answers on Continue | Saved on Continue | Fixed |
| **D-17** | A reminder Android delivered late could be cancelled first | Reminders are compared, not wiped | Fixed, check on phone |
| **D-18** | The keyboard could cover fields and buttons on the phone | Handled in the shared sheet and screen | Fixed, check on phone |

### Medium
| ID | What happened | Status |
|---|---|---|
| D-19 | Several versions of goal progress; a weight goal could show 100% after its first log | Fixed |
| D-20 | AI cost was shown as US$0 although nothing measured it | Fixed: "Not measured" |
| D-21 | The AI could overwrite an approved memory with its opposite | Fixed: a change waits for approval, history is kept |
| D-22 | The safety filter replaced harmless answers ("500 ml of water") | Fixed |
| D-23 | The widget kept showing the plan after the session was ended remotely | Fixed |
| D-24 | "Now: …" stayed on the widget after the block ended | Fixed: block times and "Updated …" |
| D-25 | The same change could apply twice when sent twice at once, or after a day | Fixed: the key is claimed first and kept 7 days |
| D-26 | One change that always failed blocked everything after it; requests had no time limit | Fixed |
| D-27 | Any failure opening the phone's database deleted it with its unsent changes | Fixed: only when its key is lost, and the app says so |
| D-28 | A lost phone still counted as "reached", so no email was sent | Fixed |
| D-29 | Reminders set inside quiet hours never arrived | Fixed |
| D-30 | Finalising a review, or importing Life-Board again, reverted newer pillar text | Fixed |
| D-31 | A medicine added in the evening was "missed" that morning | Fixed |
| D-32 | Deleted tasks stayed on the Board; edited ones kept old AI reasons | Fixed |
| D-33 | Closing the tab, or an expired session, lost typed text | Fixed |
| D-34 | Monthly tasks on the 31st drifted to the 28th for good | Fixed |
| D-35 | A new push could cancel a running migration; APKs were published before their tests | Fixed |

**Found again by two independent reviews of the fixes** (all fixed, with tests): text typed while the phone's queue was sending could be dropped; "Try again" could bring back older text; leaving the web journal during a conflict dropped the typed text; a refresh while typing could hide that the same field had changed elsewhere.

**Closed in Phase 1:** plain edit forms (tasks, projects, people and so on) now name the version they were filled from. If the *same* field was changed on another device, PLOS asks which one to keep; other fields are saved without asking. This applies on the phone from the next APK. Quick actions (tick, move, reorder) still save directly. The edit forms of routine and planning blocks do the same since story A-07 (on the web; dragging and ticking a block still save directly).

**No bug found in:** cross-user access, session handling, planner sync, money arithmetic, IST day boundaries, or private data cached by the browser.

**Accepted risk (decision 6):** AI calls, including health and finance text, go through the employer's gateway. The gateway is one file; a new provider is a configuration change plus an adapter.

---

## 8. Pillars: 8 stored, 6 shown

| Group | Stored pillars |
|---|---|
| Financial | Finance |
| Career & Business | Career, Business |
| Health | Health |
| Family & Relationships | Relationships, Home |
| Learning & Growth | Learning |
| Mind & Personal | Mind |

- No data changes. An item keeps **one main pillar**; links say what else it relates to, so nothing is counted twice.
- Later (Phase 4): a **paused** state that silences a pillar's nudges and keeps its history.

---

## 9. Second brain

One system, built on what exists.

| Piece | Approach |
|---|---|
| **Capture** | The inbox gains source, link, file, long text and an AI suggestion |
| **Brain dumps** | See below |
| **Notes, resources, decisions** | One `notes` table with a type. Decisions add alternatives, reasoning, expected outcome and a review date |
| **Files** | One `attachments` table. Small files in private storage; documents in the owner's **Google Drive** (§12), with PLOS keeping the link, the extracted text and the summary |
| **Connections** | One `links` table between any two items, and a "Related" panel on every item |
| **Search** | One index over notes, journal, tasks, goals, people, memories, files, emails and events. Postgres text search first |
| **Memory** | Stays separate: short facts the AI may use. History, last-verified date, "used in" |

### 9.1 Brain dumps without the work
The owner has years of thoughts in his head, chats and apps, and **getting them in must not be a chore**. So PLOS takes them in any shape and does the sorting.

| Way in | Effort |
|---|---|
| **Talk:** hold the button and speak for as long as you like; it's written down and split into items | One press |
| **Paste a wall of text** (up to 100,000 characters) | One paste |
| **Share** from any phone app: text, links, screenshots, PDFs | Two taps |
| **Email it** to a Gmail label that PLOS reads | Forward |
| **Drop a Drive folder:** everything in "PLOS Inbox" on Drive is read | Drag files |
| **Import once:** Google Keep and ChatGPT exports, a WhatsApp chat export, Markdown files | One upload |
| **Two-minute interview:** the Chief of Staff asks one question a day about something it doesn't know | Answer aloud |

**Built so far (2 Jan 2027, web):** talk, paste, and import once. Sharing from the phone takes only text and links. Not built: photos and PDFs (B-01 to B-04), e-mail and the Drive folder (Phase 5), the interview question (Phase 4).

What happens then:
1. The original is always kept, word for word.
2. The AI splits it into notes, tasks, ideas, people, decisions and memories, each with a suggested pillar and links.
3. The owner sees one tidy card per dump: **Accept all**, or change single items. Sensitive items wait in Approvals as today: "Accept all" leaves them out.
4. Nothing blocks: an unsorted dump is searchable straight away.

---

## 10. The AI team and its voices

**One orchestrator with specialists, not separate bots.** They share the same memory, records, links and approvals, so they can't contradict each other.

| Specialist | Persona | Reads | Phase |
|---|---|---|---|
| **Chief of Staff** (default) | `manager` | Everything, in summary | 0 |
| Finance Coach | `finance` | Spending, plan, loans, goals | exists |
| Business Coach | `business` | KPIs, stages, profit and loss | exists |
| Career Coach | `career` | Learning, certifications, career goals | 0 |
| Fitness Coach | `fitness` | Check-ins, habits, device data | exists |
| Family Assistant | `family` | People, key dates, home tasks | 0 |
| Knowledge Manager | a search tool every specialist uses | Notes, files, emails | 2–3 |
| **Social Media Specialist** | `social` | All connected social accounts | 7 |
| Mentor, Coach, Tactician | exist | — | exists |

| Mode | How it's done |
|---|---|
| Observe | Read-only tools and detectors |
| Recommend | Ranking, nudges, briefings |
| Prepare | Pending approvals |
| Execute | Approved actions; low-risk ones with 24-hour undo |

**Never without the owner:** money moves, messages or posts to anyone, deletions, health decisions.

### 10.1 Voice
The goal: talk to PLOS the way one talks to Gemini, with a distinct voice per specialist.

| Step | What | Phase |
|---|---|---|
| 1. **Listen** | Speak instead of typing: capture, chat, journal, check-in. *Web: capture and chat are built, and the owner has tested capture* | 2 (web), 6 (phone) |
| 2. **Speak** | Read answers and the morning brief aloud. Each specialist has its own voice, pitch and pace, from the voices on the device: free, private, works offline. *Web: chat's voice mode is built, with one voice for every specialist* | 6 |
| 3. **Converse** | Real-time talk with interruptions, natural voices, and English, Hindi, Marathi or a mix | 8 |

- Step 3 needs an AI provider with a real-time voice model. Whether the current gateway offers one is checked at the start of Phase 8; if not, it needs its own key and a monthly limit.
- A voice request follows the same approval rules. Saying "yes" aloud never approves money, health or messages to other people; those need a tap.
- Audio is turned into text and then deleted, unless the owner keeps the recording.

---

## 11. Devices and widgets

| Device | Best for | Main work |
|---|---|---|
| Phone | Capture, ticking, check-ins, approvals, talking | Data safety, refresh, keyboard |
| Tablet | Planning, journal, reviews | Browser first: two panes from 700 px. Then the app in landscape |
| Desktop | Finance, business, library, bulk work | Search, list and detail side by side |

**Widget facts:** with `expo-widgets`, scheduled updates don't exist on Android (`updateTimeline` does nothing), and Android never redraws the widget by itself. So the widget states block times and when it was updated. Buttons that change data aren't reliable while the app is closed, so they open the app.

**Next (Phase 6):** Capture and Talk buttons and the approvals count on the same widget; then a habits widget if it earns its place.

---

## 12. Integrations

Common rules: tokens are encrypted and stay on the server; the narrowest access; a disconnect button that also offers to delete what was synced; last sync and errors in System health; imported items marked with their source; imported text is data, never instructions.

| Provider | Problem solved | Access | How it syncs | Phase |
|---|---|---|---|---|
| **Google Calendar** | Plans ignore real meetings | `calendar.events.readonly` | Changes only, on the 15-minute job; full re-sync when the marker expires | 5 |
| **Gmail, several accounts** | Bills, tickets, follow-ups, promises | Read-only per account | New mail only. Rules first (bills, travel, interviews, renewals), AI for the rest. Proposes, never replies | 5 |
| **Google Drive** | Important documents, and room to store them | `drive.file`: only files PLOS creates or the owner picks | Uploads go to a "PLOS" folder; PLOS keeps text, summary and links | 5 |
| **Phone health data** | Manual steps, sleep, workouts | Per type, on the phone | Android **Health Connect** → phone → PLOS as "device" data | 6 |
| **YouTube, Instagram, Facebook, LinkedIn** | See §13 | Read-only | Daily | 7 |
| **GitHub** | Progress on own products | Read-only token | Daily | 7 |
| **Finance Clarity direct sync** | Manual CSV | Existing token design | After D-09 and D-12 | 5 |
| **Master Planner** | Net worth, loans | Working | — | Done |

**Google sign-off.** A Google project set to user type **Personal** needs no verification and its access doesn't expire after 7 days, but it only works for the *one* Google account that created it. For several Gmail accounts there are two ways:

| Option | Trade-off |
|---|---|
| One Personal project per Gmail account | No warnings, never expires; a few minutes of setup per account |
| One External project "in production", unverified | One setup; each account sees Google's "unverified app" warning once; at most 100 users |

Default: the **External** project for Gmail and Calendar, tried with one account first. Work accounts are left out: company rules usually forbid it.

**Google Fit is closing** (supported until the end of 2026). Google's replacement on the phone is **Health Connect**: Google Fit, Samsung Health, Fitbit and most trackers write to it, and PLOS reads it from the Android app. There's no cloud API for it, so the phone sends the data.

---

## 13. Socials and the Social Media Specialist

| Account | What's officially possible | Needs |
|---|---|---|
| **YouTube** | Channel, videos, views, watch time, audience, comments | Google sign-in |
| **Instagram** | Posts, reach, saves, followers, audience | A **professional** (Business or Creator) account; it's free to switch |
| **Facebook** | **Pages** only: posts, reach, engagement. A personal profile has no analytics API | A Page and a Meta developer app |
| **LinkedIn** | Own posts: impressions, reach, reactions, comments, follower growth. Company page statistics | LinkedIn must approve the app for its Community Management API |
| **WhatsApp** | **Personal chats can't be read by any official API**, and unofficial tools risk a ban | Use Share or "Export chat" instead |

**Social Media Specialist** (`social`): works from real numbers, across all accounts at once.
- **Weekly:** what worked, what didn't and why, for each account and overall; the three best things to do next.
- **Ideas from your own life:** turns notes, lessons learned and finished projects into content ideas. The second brain feeds the content.
- **Drafts, never posts.** Posting stays with the owner.
- **Impact, not vanity:** tracks people helped, learners and community growth next to reach, and ties them to the north star.
- **Honest:** says when the numbers are too small to mean anything, and never recommends bought followers or engagement tricks.
- Numbers become **business KPIs automatically**, so the Business pillar and the weekly review use the same figures.

---

## 14. Roadmap

A phase starts only when the one before it meets its "done" line. Each phase ends with one push, the full CI run and a checklist for the owner.

### Phase 0: Trust
| Field | Detail |
|---|---|
| Objective | Nothing the owner writes is ever lost |
| Build | §7, backup task, pillar groups, Career and Family personas, Chief of Staff as default |
| Database | One additive migration, `202612221930_trust_fixes` |
| Done when | CI is green, the APK is built, and the owner has done the checks below |

**Owner's checks**
- [ ] Journal: write on the web, go to Tasks, come back, add a line. Then edit the same day on the phone and the web, and pick "Keep both".
- [ ] Phone in flight mode: tick tasks, write in the journal, log water; reconnect; everything is on the web once.
- [ ] Leave the phone app overnight; in the morning the Board shows today.
- [ ] Every form on the phone: the keyboard never covers the field or the button.
- [ ] A medicine reminder arrives.
- [ ] Planning on the phone browser: scrolling doesn't move blocks.
- [ ] Take a stage backup; the task ticks itself. Then do the **restore drill** (RUNBOOK §4.3).

### Phase 1: One PLOS on every screen
| Field | Detail |
|---|---|
| Reuse | Icon rail, command palette, shared rules |
| Build | A version check on every edit form (§7); tablet two-pane layouts (list and detail) for Tasks, Inbox, Journal, Approvals and People; faster, calmer Board with approvals decided in place; one Settings "System" page; phone app in landscape on tablets |
| Database / API | No server migration. `expectedUpdatedAt` is optional on the edit endpoints (API §3.5) |
| Tests | Tablet portrait and landscape, 320 px, keyboard, both themes |
| Done when | Every main journey works at phone, tablet and desktop width without stretched or clipped layouts |

**Owner's checks** (web, on stage)
- [ ] Open the same task on two devices. Change the title on both and save both: the second one asks which title to keep.
- [ ] On a tablet or a wide window, open Tasks, Inbox, Approvals and Relations: the list stays beside the open item. Type something, turn the tablet: the text is still there.
- [ ] With unsaved text, tap another item or press Back: PLOS asks first.
- [ ] Board: approve and reject a proposal, and undo a rejection. A money, health or people proposal shows Review.
- [ ] Settings, System: health, metrics, AI usage and AI model are on one page.

**Owner's checks** (phone, with APK 0.1.18 or later)
- [ ] Update with changes still waiting: they all arrive.
- [ ] In flight mode, change a task's title and notes, and change its title on the web; reconnect: the notes are saved and the title is asked about.
- [ ] Tablet: two panes in Tasks and Approvals, two columns on the Board, in both directions.

### Phase 2: Capture anything, find everything
| Field | Detail |
|---|---|
| Build | One capture box for text, long dumps, voice, photo, PDF and links; brain-dump sorting (§9.1); one search on web and phone; share images and files into PLOS |
| Database / API | Inbox fields, attachments, search index; capture, upload and search endpoints |
| Security | File type and size checks; captured text is untrusted |
| Done when | Any thought is in PLOS within 5 seconds, a long dump is sorted with one tap, and anything saved can be found |

**Progress (2 Jan 2027)**

| Part | Web | Phone |
|---|---|---|
| Long text, word for word | Done | Done (B-07) |
| Voice capture | Done, tested by the owner | Phase 6 |
| Import notes | Done | Not planned (a desktop job) |
| Sort with AI | Done: long notes, and notes and decisions too (A-03, B-09) | Suggestions appear in Approvals |
| Search | Everything saved, and the text in files (B-05, B-04) | The same, online (B-06) |
| Photos, PDFs, links | Done (B-01 to B-04) | Share or choose files; open them (B-08) |

**"Done when", answered:**
- *A thought within 5 seconds:* one box on every page; on the phone a share or the centre button. Not measured with a stopwatch: the owner's check.
- *A long dump with one tap:* Sort with AI, part by part up to 100,000 characters. Tested with a stand-in AI; the real one is the owner's check.
- *Anything saved can be found:* 21 kinds of record, files included. Scanned PDFs have no text to find, and a photo only after **Read the text**.

### Phase 3: Knowledge and memory
| Field | Detail |
|---|---|
| Build | Notes, resources and decisions; the Library; links and the Related panel; commitments on people; memory history and "used in"; answers with links to their sources |
| Database / API | Notes, links |
| Security | "Don't use with AI" per item |
| Done when | "What did I decide about X?" is answered with a link, and a deleted item never comes back |

**Progress (2 Jan 2027):** built: chat answers from the Library (C-01), related items (C-02), decision reviews (C-03), promises to people (C-04), a memory's past and use (C-05), the Library on the phone, offline too (C-06), and deletion that leaves no copies (C-07).

**"Done when", answered:**
- *"What did I decide about X?":* the decision, the reason, its date and a link, from the Library. Tested with a stand-in AI; ask the real one on stage.
- *A deleted item never comes back:* one test makes one of each, finds it in every place, deletes it and looks again. What stays on purpose: a chat reply that quoted it, backups until they expire, and answers kept 7 days so a resend isn't saved twice.

### Phase 4: Orchestration
| Field | Detail |
|---|---|
| Build | Goal–project link and real milestones; one progress rule; draft morning plan; evening carry-forward; daily load cap; monthly and 90-day reviews; north star in focuses and reviews; paused pillars; cross-pillar insights ("on days you sleep under 6 hours you finish half as much deep work") |
| Database / API | Milestones, project–goal link, review type, insights |
| Rule | An insight states its numbers and sample size, and is shown as a pattern, not a cause |
| Done when | A goal can be traced to today's plan, and every pillar's data feeds one weekly picture |

### Phase 5: Google and documents
| Field | Detail |
|---|---|
| Build | Calendar, then Gmail (several accounts), then Drive; Finance Clarity direct sync; an audit log of external access |
| Database / API | Connections, sync state, events, emails (headers, summary and link; not whole mailboxes) |
| Tests | Expired access, removed access, duplicates, provider outage |
| Done when | Meetings block the plan, bills become proposed tasks, documents live in Drive, and disconnecting is clean |

### Phase 6: The phone as companion → **APK**
| Field | Detail |
|---|---|
| Build | Health Connect; Done and Snooze in notifications; Capture and Talk on the widget; speaking voices for the specialists; health and spending trends |
| Tests | Real phone: battery, restart, denied permission |
| Done when | A day can be run from notifications, the widget and voice, and health data arrives by itself |

### Phase 7: Socials and impact
| Field | Detail |
|---|---|
| Build | YouTube, Instagram, Facebook Page and LinkedIn; the Social Media Specialist; GitHub; an Impact view |
| Order | YouTube first (no approval needed), then Instagram and Facebook, then LinkedIn (its approval can take time, so apply early) |
| Done when | One weekly report covers every account and leads to concrete next steps |

### Phase 8: Talk with PLOS
| Field | Detail |
|---|---|
| Build | Real-time conversation, one natural voice per specialist, handing over between them, English, Hindi and Marathi |
| Security | Tap to approve anything sensitive; monthly cost limit |
| Done when | The morning brief and the evening check-in can be done hands-free |

### Phase 9: Long-term
Life timeline, annual report, experiments, opportunities, semantic search, visual knowledge graph, forecasts. Each idea first passes the six questions: does it improve daily life, reduce mental load, connect pillars, save time, work on every device, and is it worth maintaining?

---

## 15. How we work

- **The work is written as user stories** in [USER-STORIES-V2.md](USER-STORIES-V2.md): releases A, B and C in full, Phases 4 to 8 in outline.
- **One tool on `stage` at a time**, starting from a fresh `git fetch`.
- **One push per phase, or per release of the stories.** CI may need a follow-up push if it finds something that can't be checked on the PC (there's no database here).
- **APK only on request.** `mobile.yml` builds one only when the pushed commit's message contains `[apk]`, or when it's run by hand.
- **Testing:** type checks and the affected unit tests while building; the full lint, types, unit, integration, build, browser and accessibility runs at the end of a phase.
- **Design:** every new screen follows DESIGN.md: tokens only, both themes, all states, keyboard and screen reader, phone, tablet and desktop.

## 16. What the owner sets up

| When | What |
|---|---|
| Phase 0 | Check where `DIRECT_URL_PROD` is stored (RUNBOOK §5.2), take a backup, do the restore drill |
| Before Phase 5 | A Google Cloud project; the list of Gmail accounts to connect (no passwords: sign-in happens on Google's page) |
| Before Phase 6 | Install Health Connect if the phone lacks it, and let Google Fit or the tracker's app write to it |
| Before Phase 7 | Switch Instagram to a professional account; a Facebook Page; Meta and LinkedIn developer apps. **Apply for LinkedIn access early** |
| Before Phase 8 | An AI key with a real-time voice model, if the gateway has none |

**Never send passwords, keys or tokens in chat or commit them.** They go into Vercel or GitHub settings.

## 17. Audit coverage

| Level | Areas |
|---|---|
| Read closely | Most server services, AI, memory, approvals, sign-in, jobs, mobile sync, widget, all mobile screens, main web screens, CI |
| Skimmed | About 140 simple route files, migrations, parts of the long documents, many test bodies, the custom agent files |
| Not inspected | Some web sub-screens (investments, KPI dialogs, person detail, several settings pages), nudge wording, seed data |
| Not verified | Anything on a real device, live hosting settings, performance, contrast |

---

## 18. Owner-reported issues (backlog)

Ongoing usability and functional issues noted by the owner on **23 Dec 2026** for future user stories.

| ID | Area | Issue / user need | Suggested phase | Status |
|---|---|---|---|---|
| **U-01** | Goals | Cannot update the progress of goals (both on the Goals screen and for goals created inside a Pillar). Need a clear, working way to log or edit goal progress | Phase 4 (or bug-fix pass) | Fixed 30 Dec 2026: "Update progress" on each goal and on pillar pages |
| **U-02** | Planning | Cannot update time blocks during "Plan my day" on the first attempt | Bug-fix pass | Changed 30 Dec 2026: blocks can be edited in Plan your day and the day-type buttons respond at once. No failing save could be reproduced; **the owner still has to confirm** |
| **U-03** | Morning briefing / Tasks | A task added earlier cannot be edited or updated during the Morning Briefing flow | Phase 4 (or bug-fix pass) | Fixed 30 Dec 2026: Edit on each task in Plan your day (web) |
| **U-04** | Board ("Do now") | Goals are appearing under the "Do now" section. A goal isn't directly doable in the moment; "Do now" should surface actionable tasks or next steps rather than raw goals | Phase 4 (Goal → task flow) | Fixed 30 Dec 2026: goals are never in Do now |
| **U-05** | Journal | Seven large, unlabeled rounded square boxes appear below the day navigator with only colour fills/borders and no day labels, dates or legend, making their purpose unclear. Redesign or label clearly (or remove if redundant) | UI polish / Phase 1–2 | Fixed 30 Dec 2026: weekday, date and colour key |
| **U-06** | Routines (Morning & Evening) | Sleep and morning-readiness questions ("how was my sleep", etc.) should be asked only in the Morning Briefing, not in the Evening Check-in. The Evening Check-in should focus on journaling and end-of-day reflection ("how was my day", etc.) | Phase 4 (Routines) | Fixed on the website 30 Dec 2026 and in the Android app 2 Jan 2027 (story A-05) |
| **U-07** | Pillars | Unclear how to make progress in a pillar: the screen only shows three inputs (*Now*, *Target*, *Next*) and a goal creator (whose progress cannot be updated, see U-01), while *Signal* and *Score history* have no clear explanation or obvious use. Make pillars more interactive, self-explanatory, and visibly connected to goals and daily actions | Phase 4 (Orchestration & Pillars) | Fixed 30 Dec 2026: add buttons, progress updates and explanations on pillar pages |

---

## 19. Review of the Replit work (2 Jan 2027)

Compared: `df20052` (end of Phase 1) with `928d401`, 12 commits and 107 files, by reading the code. Every CI run was green, and the web and Android checks also passed on the owner's PC. The problems below come from reading; none was reproduced in the running app.

**Worth keeping, all of it:** long notes, voice capture, note import, sorting with AI, search, the Library, voice mode in chat, goals that count down, and the fixes for U-01 to U-07.

| ID | Severity | Problem | Where | Story |
|---|---|---|---|---|
| R-01 | High | "Accept all" on a sorted note also approves people and personal or sensitive memories, against §9.1 | `features/inbox/SortSuggestions.tsx` | Fixed 2 Jan 2027 (A-01) |
| R-02 | High | The browser's Back button closes a Library item that is being edited, and the typed text is lost. Other dialogs have the same gap when Back leaves their page | `features/library/LibraryPage.tsx`, `components/ui/dialog.tsx` | Fixed 2 Jan 2027 (A-02) |
| R-03 | High | Sorting a long note can fail: more than 20 tasks, or an answer over 2,500 tokens, is refused, and the message only says that AI can't sort right now. The route sets no time limit, unlike the other long AI routes. Tests use a fake AI with short answers | `server/inbox/{sort,sort-rules}.ts` | Fixed 2 Jan 2027 (A-03) |
| R-04 | Medium | After a lost answer, a capture that was edited can't be saved again: the same request key with other text is refused. Older than the Replit work | `components/layout/CaptureForm.tsx`, two more forms | Fixed 2 Jan 2027 (A-04) |
| R-05 | Low | A Library item opens straight into a form; there is no reading view | `features/library/LibraryPage.tsx` | Fixed 2 Jan 2027 (A-06) |
| R-06 | Low | `server/ranking/rules.ts` cites FR-PRI-02, which doesn't exist (it is FR-BRD-04) | `server/ranking/rules.ts` | Fixed 2 Jan 2027 (A-07) |
| R-07 | Low | Documents behind the code (PRD, ARCHITECTURE, API §11, README) | — | Fixed 2 Jan 2027 |

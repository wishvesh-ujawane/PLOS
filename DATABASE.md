# DATABASE: PLOS v2

| | |
|---|---|
| **Document** | Complete data model: the source of truth for the schema, migrations and data rules |
| **Inputs** | `PRD.md` (requirements, data rules §12), `ARCHITECTURE.md` (stack, security model, jobs, backups) |
| **Precedence** | PRD → ARCHITECTURE → DATABASE. Schema changes update this file in the same pull request as the migration |
| **Scope** | MVP (Release 1). Items for later releases are listed in §20 and are **not** created in MVP migrations |

---

## 1. Technology

| Item | Choice |
|---|---|
| Database | PostgreSQL on Supabase (major version as provisioned, 15+), region `ap-south-1` (Mumbai) |
| Access | Prisma 7 (latest stable 7.x) with the `pg` driver adapter. **Prisma is the only way the app accesses the database** (ARCHITECTURE §6) |
| Connections | Runtime: Supabase pooler in transaction mode (`DATABASE_URL`). Migrations/backups: direct connection (`DIRECT_URL`) |
| Schema | `public` (Supabase Data API disabled for it, §14) |
| Extensions | `pg_cron`, `pg_net` (scheduler, ARCHITECTURE §16.4), plus Supabase Vault for the scheduler secret. **No other extensions in MVP** |

---

## 2. Conventions

| Topic | Rule |
|---|---|
| Naming | Prisma models in PascalCase singular; tables mapped to `snake_case` plural; columns mapped to `snake_case`; enums in PascalCase with UPPER_CASE values |
| Primary keys | `id text` with a `cuid()` default (collision-safe, URL-safe, not guessable, the v1 convention). Join and log tables follow the same rule unless stated |
| Ownership column | Every user-owned table has `user_id text NOT NULL` → `users.id` `ON DELETE CASCADE`, **including child tables** (e.g. `subtasks`). Every query can then be scoped by user without a join (ARCHITECTURE §3.3) |
| Timestamps | `timestamptz(3)` (Prisma `@db.Timestamptz(3)`). `created_at` defaults to `now()`; `updated_at` is maintained by Prisma `@updatedAt` |
| Calendar dates | `date`, meaning a calendar day in Asia/Kolkata (IST) |
| Times of day | `smallint` minutes from midnight, `0–1440` |
| Money | `numeric(12,2)`, INR, always ≥ 0 unless stated; direction comes from a separate column, never from the sign |
| Other numbers | Measurements `numeric(8,2)`; counts `integer`; scores/ratings `smallint` |
| Free text | `text`; lengths enforced by Zod at the API. The database enforces lengths only where the PRD sets a hard limit (transaction note ≤500) |
| JSON | `jsonb` only for: derived caches, immutable snapshots, AI payloads, rich-text documents and small settings objects. Each `jsonb` column has a named Zod schema in the code (listed per table). **Never** used for data that is filtered, joined or constrained |
| Soft delete | Only where the PRD needs history or restore (`archived_at`). Everything else is hard-deleted |
| Standard columns | Marked **[std]**: `id`, `user_id`, `created_at`, `updated_at`. Append-only tables use **[std-ro]**: `id`, `user_id`, `created_at` |
| Checks / partial indexes | Prisma can't declare `CHECK` constraints, so they're added as raw SQL inside the same migration (§11). Partial indexes are declared in `schema.prisma` with the `partialIndexes` preview feature (`where: raw(...)`), so drift checks cover them |

---

## 3. Enums

| Enum | Values |
|---|---|
| `PillarKey` | `HEALTH`, `FINANCE`, `CAREER`, `BUSINESS`, `RELATIONSHIPS`, `LEARNING`, `MIND`, `HOME` |
| `ThemePref` | `SYSTEM`, `LIGHT`, `DARK` |
| `WorkMode` | `WFH`, `WFO`, `SATURDAY`, `SUNDAY` |
| `TokenScope` | `IMPORT_PLANNER` (MVP), `IMPORT_FINANCE`, `READ_ALL` (later releases; defined now so tokens don't need a migration later) |
| `SessionKind` | `WEB` (cookie session), `MOBILE` (the Android app's bearer session, R3) |
| `FocusStatus` | `ACTIVE`, `COMPLETED`, `ABANDONED` |
| `ProjectType` | `OFFICIAL`, `PERSONAL` |
| `ProjectStage` | `IDEA`, `FOCUS`, `LIVE`, `PARKED`, `ARCHIVED` (replaces v1 `ProjectStatus`, §19) |
| `Priority` | `P1`, `P2`, `P3`, `P4` |
| `TaskSource` | `MANUAL`, `AI`, `IMPORT`, `REVIEW` |
| `RepeatRule` | `NONE`, `DAILY`, `WEEKLY`, `MONTHLY`, `YEARLY` |
| `RitualType` | `MORNING`, `EVENING` |
| `InboxState` | `NEW`, `PARKED`, `CONVERTED` |
| `GoalHorizon` | `SHORT`, `MEDIUM`, `LONG` |
| `GoalMeasure` | `MANUAL`, `PLANNER_GOAL`, `BUSINESS_KPI`, `HABIT_STREAK`, `HEALTH_METRIC` |
| `BlockKind` | `DEEP_WORK`, `MEETING`, `BREAK`, `EXERCISE`, `MEAL`, `COMMUTE`, `PERSONAL`, `RITUAL`, `ADMIN`, `LEARNING`, `SLEEP`, `FLEX` |
| `BlockSource` | `TEMPLATE`, `MANUAL`, `AI` |
| `ReviewStatus` | `DRAFT`, `FINAL` |
| `Direction` | `INCOME`, `EXPENSE` |
| `FinanceClass` | `SPEND`, `INCOME`, `SAVING_TRANSFER`, `DEBT_PAYMENT`, `RECONCILIATION` |
| `ClassSource` | `PAYMENT_METHOD`, `SAVINGS_CORRECTION`, `NOTE_RULE`, `CATEGORY` |
| `PaymentMethod` | `CASH`, `BANK`, `CREDIT_CARD`, `CREDIT_CARD_PAYMENT` |
| `SavingsCorrection` | `INCREASE`, `SPENT`, `TRANSFER` |
| `ImportSource` | `FINANCE_CLARITY_CSV`, `PLANNER_JSON`, `PLANNER_SYNC`, `LIFEBOARD_JSON`, `PROFILE_MD`, `PLOS_EXPORT` |
| `ImportStatus` | `PREVIEW`, `APPLIED`, `FAILED`, `EXPIRED` |
| `PlannerSection` | `ASSET`, `LIABILITY`, `INFLOW`, `OUTFLOW` |
| `BusinessType` | `SAAS`, `EDUCATION`, `CONTENT`, `SERVICES`, `WEBSITE` |
| `BusinessStage` | `IDEA`, `VALIDATE`, `BUILD`, `LAUNCH`, `FIRST_REVENUE`, `GROW`, `SCALE` |
| `BusinessStatus` | `ACTIVE`, `PAUSED`, `STOPPED` |
| `HealthMetric` | `SLEEP_HOURS`, `STEPS`, `WORKOUT_MIN`, `WEIGHT_KG`, `WATER_L` |
| `DataSource` | `MANUAL`, `DEVICE` (`DEVICE` reserved for future wearable sync) |
| `DoseStatus` | `TAKEN`, `SKIPPED`, `MISSED` |
| `LearningType` | `COURSE`, `BOOK`, `SKILL`, `CERTIFICATION` |
| `LearningStatus` | `ACTIVE`, `COMPLETED`, `PAUSED`, `DROPPED` |
| `ChatRole` | `USER`, `ASSISTANT` |
| `MemoryKind` | `FACT`, `PREFERENCE`, `CONTEXT`, `GOAL` |
| `Sensitivity` | `NORMAL`, `PERSONAL`, `SENSITIVE` |
| `MemoryStatus` | `ACTIVE`, `PENDING`, `REJECTED`, `SUPERSEDED` (replaced by a newer memory the owner approved; kept as history) |
| `SourceType` | `CHAT_MESSAGE`, `JOURNAL`, `DAILY_ENTRY`, `REVIEW`, `PROFILE_IMPORT`, `IMPORT_BATCH`, `JOB`, `MANUAL`, `LIFE_EVENT` (follow-ups proposed after a life event, Phase 10.9), `COACH` (next steps from a domain coach, Phase 11.3; always tier 2), `GOAL_PLAN` (goal planner items, source id = the goal; R2a, always tier 2), `ROUTINE` (routine suggestions; R2a, always tier 2), `INBOX` (sorted inbox note, source id = the item; V2 §9.1, always tier 2) |
| `AiActionStatus` | `APPLIED`, `PENDING`, `APPROVED`, `REJECTED`, `EXPIRED`, `UNDONE`, `FAILED` |
| `ProfileSectionKey` | `BASICS`, `PILLAR`, `WORK_STYLE`, `GOALS`, `PEOPLE`, `PATTERNS` |
| `ProfileAuthor` | `RULES`, `AI`, `OWNER` |
| `LifeEventKind` | `FAMILY`, `HOME`, `WORK`, `HEALTH`, `MONEY`, `EDUCATION`, `MOVE`, `OTHER` |
| `DecidedBy` | `AUTO`, `OWNER`, `SYSTEM` |
| `Severity` | `INFO`, `WARN`, `ALERT` |
| `NudgeSource` | `SYSTEM`, `AI` |
| `FeedbackKind` | `SNOOZE`, `NOT_RELEVANT` |
| `NotificationType` | `MORNING_BRIEF`, `EVENING_CHECKIN`, `WEEKLY_REVIEW`, `MEDICATION`, `CHECKUP`, `KEY_DATE`, `APPROVALS_WAITING`, `TEST` |
| `Channel` | `PUSH`, `EMAIL` |
| `PushKind` | `WEB_PUSH` (browser or PWA), `FCM` (the Android app, R3) |
| `DeliveryStatus` | `SENT`, `FAILED`, `SKIPPED` |
| `JobStatus` | `RUNNING`, `SUCCEEDED`, `FAILED` |
| `TextStatus` / `TextSource` | `NONE`, `DONE`, `FAILED` / `PDF`, `AI` (text read from an attached file) |
| `BacklogStatus` / `BacklogSource` | As v1 (developer-only module, PRD D7) |

**Open-ended codes stored as `text`, checked against a registry in code** (so new values don't need a migration):
- `nudges.kind` (detector names, PRD §8.6)
- `ai_actions.type` (action registry, ARCHITECTURE §9.5)
- `job_runs.job`
- `ai_usage.feature`

---

## 4. Entity–relationship overview

Grouped by domain. Every entity also belongs to `users` (`user_id`, cascade), except `rate_limits` and `job_runs`, where the user is optional. Those `user_id` links are left out of the diagram for readability.

```mermaid
erDiagram
  users ||--o{ sessions : has
  users ||--o{ password_reset_tokens : has
  users ||--o{ api_tokens : has
  users ||--|{ pillars : "has 8"

  pillars |o--o{ tasks : groups
  pillars |o--o{ goals : groups
  pillars |o--o{ habits : groups
  pillars |o--o{ projects : groups
  pillars |o--o{ learning_items : groups
  pillars |o--o{ ai_memories : groups
  pillars |o--o{ nudges : groups

  projects |o--o{ tasks : contains
  goals |o--o{ tasks : advances
  businesses |o--o{ tasks : drives
  businesses |o--o{ projects : includes
  people |o--o{ tasks : about
  tasks ||--o{ subtasks : has
  ai_actions |o--o{ tasks : created

  habits ||--o{ habit_logs : logs
  habits |o--o{ template_blocks : scheduled
  template_blocks |o--o{ time_blocks : generates
  tasks |o--o{ time_blocks : scheduled
  habits |o--o{ time_blocks : scheduled
  projects |o--o{ time_blocks : scheduled

  reviews ||--|{ review_pillars : contains
  pillars ||--o{ review_pillars : rated

  people ||--o{ contact_logs : has
  people |o--o{ key_dates : celebrates

  import_batches ||--o{ finance_transactions : created
  finance_categories ||--o{ finance_transactions : classifies
  finance_categories ||--o{ finance_category_aliases : "known as"
  businesses |o--o{ finance_transactions : "tagged #biz"
  import_batches ||--o| planner_snapshots : created
  planner_snapshots ||--o{ planner_holdings : contains
  planner_snapshots ||--o{ planner_line_items : contains
  planner_snapshots ||--o{ planner_goals : contains

  businesses ||--o{ business_checklist_items : has
  businesses ||--o{ business_kpis : tracks
  business_kpis ||--o{ kpi_entries : records
  business_kpis |o--o{ goals : measures
  habits |o--o{ goals : measures

  medications ||--o{ medication_doses : schedules

  chat_sessions ||--o{ chat_messages : contains

  users ||--o{ push_subscriptions : has
  users ||--o{ notification_prefs : sets
  users ||--o{ notification_logs : receives
```

**Polymorphic provenance** (by design, no foreign key):
- `ai_memories.source_*`, `ai_actions.source_*`, `ai_actions.target_*`, `nudges.entity_*`, `inbox_items.converted_*` and `notification_logs.ref_*` hold `(type, id)` pairs that point at different tables.
- They're used for traceability only. They're never joined for authorisation, and they're always read together with `user_id`.
- `links.from_*` and `links.to_*` (§6.15d) are `(type, id)` pairs too, without foreign keys: both are looked up with `user_id`, and every delete of a linkable record removes its links in the same transaction.

**Planner keys** (also no foreign key):
- `finance_categories.plan_line_key`, `finance_categories.planner_goal_key`, `goals.planner_goal_key` and `liability_terms.liability_key` point at the planner's own stable item `id`, not at one snapshot's row. The link therefore survives every new snapshot (§7.6).

---

## 5. Identity and access

### 5.1 `users`
| Column | Type | Null | Default / constraint | Notes |
|---|---|---|---|---|
| id | text | no | PK, cuid | |
| email | text | no | UNIQUE; CHECK `email = lower(email)` | Stored lower-cased |
| password_hash | text | no | | bcrypt (cost 12) |
| first_name, last_name | text | yes | | |
| time_zone | text | no | `'Asia/Kolkata'` | Fixed for MVP; the column allows multi-user later |
| theme | ThemePref | no | `SYSTEM` | DESIGN DD1 |
| quiet_start_min, quiet_end_min | smallint | no | 1350, 390; CHECK 0–1440 | Quiet hours (PRD FR-NOT-04) |
| ai_learn_from_journal | boolean | no | false | PRD FR-JRN-04 |
| second_income_target | numeric(12,2) | yes | CHECK ≥ 0 | Business tile (FR-BIZ-06) |
| work_mode_by_weekday | jsonb | no | `{"1":"WFO",…,"6":"SATURDAY","7":"SUNDAY"}` | Zod `WeekdayWorkModes` (FR-PLN-01) |
| onboarded_at | timestamptz | yes | | Set when the onboarding wizard finishes |
| ai_model | text | yes | CHECK 3–120 chars | Portkey model slug chosen in Settings → System → AI model (F1); NULL = the server's `AI_MODEL` |
| created_at, updated_at | timestamptz | no | | |

The "single owner" rule (sign-up only while there are 0 users) is enforced by the auth service inside a transaction that first takes a Postgres advisory lock, so concurrent sign-ups run one after another (ARCHITECTURE §7.5 #3). It isn't a database constraint, so the table stays multi-user-ready.

### 5.2 `sessions` [std-ro + last_seen]
| Column | Type | Null | Constraint | Notes |
|---|---|---|---|---|
| token_hash | text | no | UNIQUE | SHA-256 of the 256-bit token; the raw token is never stored |
| kind | SessionKind | no | `WEB` | `MOBILE` for the Android app (R3, ARCHITECTURE §7.1a). A session is accepted only the way its kind arrives: `WEB` as the cookie, `MOBILE` as a bearer |
| expires_at | timestamptz | no | | 30 days, renewed when <15 days remain |
| last_seen_at | timestamptz | no | default now() | Updated at most once per 10 minutes |
| user_agent | text | yes | | Cut to 200 characters; shown on a future "devices" list. The Android app sends its name, version and phone model |

### 5.3 `password_reset_tokens` [std-ro]
| Column | Type | Null | Constraint | Notes |
|---|---|---|---|---|
| token_hash | text | no | UNIQUE | SHA-256 |
| expires_at | timestamptz | no | | +30 min |
| used_at | timestamptz | yes | | Single use |

### 5.4 `api_tokens` [std]
| Column | Type | Null | Constraint | Notes |
|---|---|---|---|---|
| name | text | no | | e.g. "Master Planner" |
| secret_hash | text | no | | HMAC-SHA-256(secret, `APP_SECRET`). Looked up by `id` (the token format embeds the id) |
| scopes | TokenScope[] | no | CHECK cardinality ≥ 1 | |
| allowed_origin | text | yes | CHECK starts with `https://` | Required for `IMPORT_PLANNER` (app rule); e.g. `https://finance.wishveshujawane.in` |
| last_used_at | timestamptz | yes | | |
| revoked_at | timestamptz | yes | | Revoked tokens are kept for audit |

### 5.5 `rate_limits` (not user-owned)
| Column | Type | Null | Constraint | Notes |
|---|---|---|---|---|
| key | text | no | PK | e.g. `signin:email:<sha256(email)>`, `signin:ip:<ip>`. No raw email |
| window_start | timestamptz | no | | |
| count | integer | no | CHECK ≥ 0 | |

### 5.6 `idempotency_keys`
| Column | Type | Null | Constraint | Notes |
|---|---|---|---|---|
| user_id | text | no | PK part 1, FK cascade | |
| key | text | no | PK part 2 | From the `Idempotency-Key` header |
| request_hash | text | no | | Same key + a different body → `CONFLICT` |
| response_status | smallint | yes | | NULL while the first request with this key is still running (API §3.6) |
| response_body | jsonb | yes | | Zod: the API envelope; ≤64 KB |
| created_at | timestamptz | no | | Purged after 7 days |

---

## 6. Life structure, planning and reflection

### 6.1 `pillars` [std]
| Column | Type | Null | Constraint | Notes |
|---|---|---|---|---|
| key | PillarKey | no | UNIQUE (user_id, key) | Fixed set of 8 (FR-PIL-01); the colour comes from the key (DESIGN §3.3) |
| name | text | no | | Can be renamed |
| icon | text | no | | lucide icon name |
| sort_order | smallint | no | | |
| score | smallint | yes | CHECK 1–10 | Latest self-rated score (from the last final review) |
| now_text, target_text, next_text | text | yes | | Current status; autosaved |
| status_updated_at | timestamptz | yes | | |

Pillar status lives on the pillar row (it's always one-to-one), so no separate status table is needed. Score history comes from `review_pillars`.

### 6.2 `focuses` [std]
| Column | Type | Null | Constraint | Notes |
|---|---|---|---|---|
| text | text | no | | The 90-day focus |
| why | text | yes | | |
| start_date | date | no | | |
| end_date | date | no | CHECK end_date = start_date + 89 | Day 1 to day 90 |
| status | FocusStatus | no | `ACTIVE`; partial UNIQUE (user_id) WHERE status = 'ACTIVE' | At most one active focus |

### 6.3 `visions` [std]
| Column | Type | Null | Constraint | Notes |
|---|---|---|---|---|
| title | text | no | | |
| icon | text | yes | | User-chosen emoji |
| image_path | text | yes | | Storage path `{userId}/vision/{id}`; never a public URL |
| target_date | date | yes | | |
| sort_order | smallint | no | | |
| archived_at | timestamptz | yes | | |

### 6.4 `people` [std]
| Column | Type | Null | Constraint | Notes |
|---|---|---|---|---|
| name | text | no | | |
| relationship | text | yes | | e.g. "Wife", "Sister" |
| city | text | yes | | |
| notes | text | yes | | S2 personal |
| contact_every_days | smallint | yes | CHECK > 0 | Target contact frequency |
| archived_at | timestamptz | yes | | |

### 6.5 `contact_logs` [std-ro]
| Column | Type | Null | Constraint | Notes |
|---|---|---|---|---|
| person_id | text | no | FK people CASCADE | |
| contacted_on | date | no | | |
| note | text | yes | | |

The last contact date is `max(contacted_on)` per person (indexed). It isn't copied onto `people`.

### 6.6 `key_dates` [std]
| Column | Type | Null | Constraint | Notes |
|---|---|---|---|---|
| person_id | text | yes | FK people SET NULL | |
| title | text | no | | e.g. "Ekansh's birthday" |
| date | date | no | | For yearly dates the year is the first occurrence; month and day drive the reminder |
| repeats_yearly | boolean | no | true | A yearly 29 Feb date falls on 28 Feb in non-leap years |
| lead_days | smallint[] | no | `{14,7,1}`; CHECK not null, ≤5 values, each 0–60 | Prisma can't mark a list NOT NULL, so the CHECK enforces it; the default is declared with `dbgenerated` |

### 6.7 `projects` [std]
| Column | Type | Null | Constraint | Notes |
|---|---|---|---|---|
| pillar_id | text | yes | FK pillars SET NULL | |
| business_id | text | yes | FK businesses SET NULL | Added with the `businesses` table (task 11.2) |
| title | text | no | | |
| description, notes | text | yes | | |
| type | ProjectType | no | `PERSONAL` | |
| stage | ProjectStage | no | `IDEA` | "Exactly one FOCUS" is a nudge, not a constraint (PRD FR-PRJ-02) |
| milestones | text[] | no | `{}` | Kept from v1 |
| emoji | text | yes | | |

### 6.8 `tasks` [std]
| Column | Type | Null | Constraint | Notes |
|---|---|---|---|---|
| pillar_id | text | yes | FK pillars SET NULL | |
| project_id | text | yes | FK projects SET NULL | |
| goal_id | text | yes | FK goals SET NULL | |
| business_id | text | yes | FK businesses SET NULL | Added with the `businesses` table (task 11.2) |
| person_id | text | yes | FK people SET NULL | |
| title | text | no | | |
| notes | text | yes | | |
| priority | Priority | no | `P3` | |
| due_date | date | yes | | |
| planned_for | date | yes | | "Add to Today" for a given date; replaces v1 `todayFlag`, which went stale |
| estimate_min | smallint | yes | CHECK 1–1440 | |
| repeat_rule | RepeatRule | no | `NONE` | The next task is created when this one is completed (FR-TSK-03) |
| repeat_day | smallint | yes | CHECK 1–31 | Day of the month a MONTHLY or YEARLY task repeats on, so 31 stays 31 after a short month |
| system_key | text | yes | Unique with `user_id` | Set on tasks PLOS creates itself, one per key (`backup:2026-12-22`) |
| completed_at | timestamptz | yes | | Done = `completed_at IS NOT NULL` |
| sort_order | integer | no | 0 | |
| source | TaskSource | no | `MANUAL` | |
| ai_action_id | text | yes | FK ai_actions SET NULL | Set for AI-created tasks |
| undo_until | timestamptz | yes | CHECK (undo_until IS NULL OR ai_action_id IS NOT NULL) | Tier-1 undo window (24 h) |

Tier-2 (approval-needed) tasks **don't exist as rows** until they're approved. Their content waits in `ai_actions.payload`. Snooze and "not relevant" are stored in `ranking_feedback` (§9.7), not on the task.

### 6.9 `subtasks` [std]
| Column | Type | Null | Constraint |
|---|---|---|---|
| task_id | text | no | FK tasks CASCADE |
| title | text | no | |
| completed_at | timestamptz | yes | |
| sort_order | integer | no | 0 |

### 6.10 `habits` [std]
| Column | Type | Null | Constraint | Notes |
|---|---|---|---|---|
| pillar_id | text | yes | FK pillars SET NULL | |
| title | text | no | | |
| description | text | yes | | |
| work_modes | WorkMode[] | no | `{}` | Empty = every day |
| ritual_type | RitualType | yes | | NULL = normal habit (replaces v1 `isRitual` + `ritualType`) |
| days_of_week | smallint[] | yes | `{}`; CHECK ⊆ {1…7} | ISO weekdays the habit is for (1 = Monday); empty = every day. Combined with `work_modes`: both must match (FR-HAB-02, R2a) |
| time_min | smallint | yes | CHECK 0–1439 | Time of day, minutes from IST midnight (FR-HAB-02); used to place it in the routine (FR-PLN-11) |
| sort_order | integer | no | 0 | |
| archived_at | timestamptz | yes | | |

### 6.11 `habit_logs` [std-ro]
| Column | Type | Null | Constraint | Notes |
|---|---|---|---|---|
| habit_id | text | no | FK habits CASCADE; UNIQUE (habit_id, date) | A row means done that day |
| date | date | no | | |
| note | text | yes | | |

### 6.12 `inbox_items` [std]
| Column | Type | Null | Constraint | Notes |
|---|---|---|---|---|
| content | text | no | | ≤ 100,000 characters, checked by the app |
| state | InboxState | no | `NEW` | |
| converted_type | text | yes | CHECK (state = 'CONVERTED') = (converted_type IS NOT NULL) | `task` \| `project` \| `note` (CHECK) |
| converted_id | text | yes | | Provenance only. A `note` item is deleted with its note (C-07): it holds the same words and is out of sight |

### 6.13 `daily_entries` [std]
One row per day. It holds the daily journal (FR-JRN-01), the One Thing (FR-BRD-03), the day's work mode (FR-PLN-01) and the check-in's mood and energy (FR-HLT-01). Mood and energy are stored **only here**, not also in health logs.

| Column | Type | Null | Constraint | Notes |
|---|---|---|---|---|
| date | date | no | UNIQUE (user_id, date) | |
| one_thing | text | yes | | |
| one_thing_done_at | timestamptz | yes | | |
| did, off_track | text | yes | | S2 personal |
| mood, energy | smallint | yes | CHECK 1–5 | |
| work_mode | WorkMode | yes | | NULL = weekday default |
| plan_created_at | timestamptz | yes | | Set when the time blocks were created from the template (once, FR-PLN-03) |
| plan_edited_at | timestamptz | yes | | First manual change to that day's blocks; after it, a work-mode change needs a reset |
| day_started_at | timestamptz | yes | | "Plan your day" finished or skipped (FR-PLN-10) |
| day_start_skipped | boolean | no | false | |
| board_opened_at | timestamptz | yes | | First home-page open that day (success metrics, PRD §16, IMPLEMENTATION-PLAN 14.8). Written by the Board without touching `updated_at`; creating it creates the day's row |
| suggested_task_ids | text[] | yes | `{}` | Every task shown in Do now / Today that day (14.8). `daily_rankings` is overwritten when tasks change and kept only 30 days, so this keeps what was suggested. Plain ids, no FK: a deleted task counts as not done |

### 6.14 `journals` [std]
| Column | Type | Null | Constraint | Notes |
|---|---|---|---|---|
| date | date | no | UNIQUE (user_id, date) | |
| content_json | jsonb | no | | Tiptap document (Zod `TiptapDoc`); never HTML |
| content_text | text | no | `''` | Plain-text version for search and AI extraction (only when allowed) |

### 6.15 `goals` [std]
| Column | Type | Null | Constraint | Notes |
|---|---|---|---|---|
| pillar_id | text | yes | FK pillars SET NULL | |
| title | text | no | | |
| description | text | yes | | |
| horizon | GoalHorizon | no | `MEDIUM` | |
| target_date | date | yes | | |
| measure | GoalMeasure | no | `MANUAL` | |
| unit | text | yes | | For MANUAL |
| target_value, current_value | numeric(14,2) | yes | CHECK ≥ 0 | For MANUAL; for HEALTH_METRIC `current_value` is the starting value (NULL until the metric is first logged) |
| start_value | numeric(14,2) | yes | CHECK ≥ 0 | MANUAL only: where the number began; a target below it counts down |
| progress | smallint | no | 0; CHECK 0–100 | Calculated when the measure isn't MANUAL |
| planner_goal_key | text | yes | | Planner goal `id` (§7.6) |
| business_kpi_id | text | yes | FK business_kpis SET NULL | |
| habit_id | text | yes | FK habits SET NULL | |
| health_metric | HealthMetric | yes | | |
| completed_at, archived_at | timestamptz | yes | | |

CHECK: the reference matching `measure` is present and the others are NULL. For example, `measure = 'BUSINESS_KPI'` requires `business_kpi_id IS NOT NULL AND planner_goal_key IS NULL AND habit_id IS NULL AND health_metric IS NULL`.

### 6.15a `goal_criteria` [std]
"Done when" criteria of a goal (PRD FR-GOL-03, F7). At most 20 per goal (service rule).

| Column | Type | Null | Constraint | Notes |
|---|---|---|---|---|
| goal_id | text | no | FK goals CASCADE | |
| text | text | no | CHECK 1–200 characters | |
| met_at | timestamptz | yes | | Set when ticked met; NULL = open |
| sort_order | smallint | no | 0 | |

Adding, ticking or removing a criterion also sets `goals.updated_at` (activity on the goal).

### 6.15b `notes` [std]
Library items (PRD FR-LIB-01..05, V2 Phase 3).

| Column | Type | Null | Constraint | Notes |
|---|---|---|---|---|
| kind | NoteKind (`NOTE`, `DECISION`, `RESOURCE`) | no | `NOTE` | |
| title | text | no | | 1–200 characters (app rule) |
| body | text | no | `''` | ≤100,000 characters (app rule) |
| url | text | yes | | http(s) only (app rule) |
| pillar_id | text | yes | FK pillars SET NULL | |
| options, reasoning, expected | text | yes | | Decisions only |
| review_on | date | yes | | Decisions only |
| outcome | text | yes | | Decisions only: past reviews, newest first, each starting `Reviewed YYYY-MM-DD` and `Same again: Yes\|No\|Partly`. At most 100,000 characters: the oldest are left out to make room (app rule) |
| reviewed_at | timestamptz | yes | | Decisions only: the last review. Due again when `review_on` is later than that day (IST) and has come |
| use_with_ai | boolean | no | true | False: no AI feature reads the item |

Migrations `202612311200_library_notes`, `202701021830_decision_outcome`.

Index: `(user_id, updated_at DESC)`.

### 6.15c `attachments` [std]
Photos and PDFs kept with an Inbox or Library item (PRD FR-ATT-01..04, story B-01). The bytes are in Storage (§15.2).

| Column | Type | Null | Constraint | Notes |
|---|---|---|---|---|
| inbox_item_id | text | yes | FK inbox_items CASCADE | CHECK: exactly one of this and `note_id` is set |
| note_id | text | yes | FK notes CASCADE | "To Library" moves the row here |
| name | text | no | | 1–200 characters (app rule) |
| content_type | text | no | | From the first bytes: `image/jpeg`, `image/png`, `image/webp`, `application/pdf` |
| size_bytes | integer | no | CHECK > 0 | Of the stored object; pictures ≤5 MB, PDFs ≤10 MB, 500 MB per owner (app rules) |
| path | text | no | UNIQUE; CHECK under `{user_id}/files/` | Storage path `{userId}/files/{uuid}`; never a public URL |
| text | text | yes | CHECK: only with `text_status = 'DONE'`, 1–200,000 characters | Text inside the file (FR-ATT-05..07, story B-04); NULL when there is none. Longer text is cut, with a note |
| text_status | TextStatus | no | `NONE` | `NONE`: not read; `FAILED`: a PDF that can't be read |
| text_source | TextSource | yes | | Who read it. NULL before a read, and once the owner has corrected the text ("Corrected by you") |
| text_partial | boolean | no | false | Only the first 50 pages of a PDF were read |
| text_tries | smallint | no | 0 | Reads of a PDF started; after 3 it counts as `FAILED`, so a file that ends the function isn't tried for ever |

At most 10 per item (app rule). The limits are checked under a lock on the owner's `users` row, so two attaches at once can't pass them together.

Indexes: `(user_id)`, `(inbox_item_id)`, `(note_id)`. Text search over `text` needs none for one owner's files.

### 6.15d `links` [std-ro]
Links between any two of the owner's records (PRD FR-LNK-01..03, ADL #71). Migration `202701021820_links`.

| Column | Type | Null | Constraint | Notes |
|---|---|---|---|---|
| from_type, to_type | text | no | CHECK `task`, `project`, `goal`, `person`, `business`, `note`, `journal`, `inbox` | A new kind replaces both CHECKs |
| from_id, to_id | text | no | | The record's id; for `journal`, the day `YYYY-MM-DD`. No foreign keys |

- **One order per pair:** CHECK `from_type < to_type`, or the same type and `from_id < to_id`, compared with `COLLATE "C"`. With the unique key, a pair can't be stored twice from either side, or a record linked to itself.
- Unique `(user_id, from_type, from_id, to_type, to_id)`; index `(user_id, to_type, to_id)`.
- **Removal:** with either record, in the same transaction (`server/links/remove.ts`); a journal day is never deleted. Account deletion cascades. A restore leaves out links whose record isn't in the file.
- Relations stored elsewhere (a task's project, goal and person; `inbox_items.converted_*`) are **not** copied here.

### 6.16 `template_blocks` [std]
These are the routine (FR-PLN-02). Each row is a block in one work mode's default day. They replace v1 `TimeBlockTemplate.slots` JSON, so links to habits and projects are real foreign keys.

| Column | Type | Null | Constraint | Notes |
|---|---|---|---|---|
| work_mode | WorkMode | no | | |
| start_min, end_min | smallint | no | CHECK 0 ≤ start < end ≤ 1440 | |
| title | text | no | | |
| kind | BlockKind | no | | |
| movable | boolean | no | true | The AI may move it |
| locked | boolean | no | false | Never moved |
| habit_id | text | yes | FK habits SET NULL | |
| project_id | text | yes | FK projects SET NULL | |

### 6.17 `time_blocks` [std]
| Column | Type | Null | Constraint | Notes |
|---|---|---|---|---|
| date | date | no | | |
| start_min, end_min | smallint | no | CHECK 0 ≤ start < end ≤ 1440 | No blocks crossing midnight (FR-PLN-08) |
| title | text | no | | |
| kind | BlockKind | no | | |
| movable | boolean | no | true | |
| locked | boolean | no | false | CHECK NOT (locked AND movable) |
| done_at | timestamptz | yes | | |
| source | BlockSource | no | `MANUAL` | |
| template_block_id | text | yes | FK template_blocks SET NULL | |
| task_id | text | yes | FK tasks SET NULL | Finishing either the block or the task completes both (service rule) |
| habit_id, project_id | text | yes | FK SET NULL | |
| notes | text | yes | | |

Overlapping blocks are **allowed** and flagged by the app (FR-PLN-04), so there's no constraint against overlaps. A task block fully inside an unlinked focus block (deep work, learning, admin, flex) isn't an overlap: the app shows it inside that block. AI re-plan proposals are stored as `ai_actions` (type `planning.replan`), not as blocks.

### 6.18 `reviews` [std]
| Column | Type | Null | Constraint | Notes |
|---|---|---|---|---|
| week_start | date | no | UNIQUE (user_id, week_start) | Monday (IST) |
| status | ReviewStatus | no | `DRAFT` | |
| focus_pillars | PillarKey[] | no | `{}` | Next week's focus |
| ai_draft | jsonb | yes | | Zod `ReviewDraft`: `{ status: PENDING\|READY\|FAILED, requestedAt, generatedAt, pillars: [{ pillarKey, summary, next }], startedFrom?, finalStats? }`. `startedFrom` is each pillar's text when the review started, so finalising writes only what was changed in it; `requestedAt` stops an older generation overwriting a newer one; `finalStats` freezes the week's numbers when finalised (FR-REV-04) |
| finalised_at | timestamptz | yes | CHECK (status = 'FINAL') = (finalised_at IS NOT NULL) | |

### 6.19 `review_pillars` [std]
| Column | Type | Null | Constraint |
|---|---|---|---|
| review_id | text | no | FK reviews CASCADE; UNIQUE (review_id, pillar_id) |
| pillar_id | text | no | FK pillars CASCADE |
| score | smallint | yes | CHECK 1–10 |
| now_text, target_text, next_text, summary | text | yes | |

When a review is finalised, each pillar's `score`, `now_text`, `target_text` and `next_text` are copied to `pillars` in the same transaction.

---

## 7. Finance

### 7.1 `finance_categories` [std]
PLOS's own categories. Each one carries its class and its links to the planner, so budgets and goal funding need no separate budget table.

| Column | Type | Null | Constraint | Notes |
|---|---|---|---|---|
| name | text | no | UNIQUE (user_id, name) | |
| class | FinanceClass | no | | Default class for rows matched by category (FR-FIN-03) |
| plan_line_key | text | yes | | Planner OUTFLOW/INFLOW item `id` → budget vs actual (FR-FIN-08). Several categories can share one line |
| planner_goal_key | text | yes | CHECK (planner_goal_key IS NULL OR class = 'SAVING_TRANSFER') | Planner goal `id` → goal funding (FR-FIN-09) |
| archived_at | timestamptz | yes | | |

### 7.2 `finance_category_aliases` [std-ro]
Maps a **source** category name (as it appears in Finance Clarity, including `Unknown`) to a PLOS category. This is the saved mapping in the import wizard.

| Column | Type | Null | Constraint |
|---|---|---|---|
| source_name | text | no | UNIQUE (user_id, source_name) |
| category_id | text | no | FK finance_categories CASCADE |

### 7.3 `finance_note_rules` [std]
Only for v1-format CSV files (PRD FR-FIN-03).

| Column | Type | Null | Constraint | Notes |
|---|---|---|---|---|
| pattern | text | no | | Case-insensitive substring |
| class | FinanceClass | no | | |
| category_id | text | yes | FK finance_categories SET NULL | |
| priority | smallint | no | 0 | Lower runs first |

### 7.4 `import_batches` [std]
| Column | Type | Null | Constraint | Notes |
|---|---|---|---|---|
| source | ImportSource | no | | |
| format_version | text | yes | | e.g. `fc-csv-v2` |
| content_hash | text | no | | SHA-256 of the normalised content |
| status | ImportStatus | no | `PREVIEW` | An applied CSV import the owner undid is `EXPIRED` with `error_code` `UNDONE`; its transactions are deleted |
| preview | jsonb | yes | | Parsed rows + validation results (Zod `ImportPreview`). **Cleared** when the batch is APPLIED or EXPIRED (ARCHITECTURE §5.3) |
| expires_at | timestamptz | yes | | PREVIEW + 24 h |
| row_count, new_count, duplicate_count, invalid_count | integer | no | 0; CHECK ≥ 0 | |
| totals | jsonb | yes | | Zod `ImportTotals` (sum per class) |
| error_code | text | yes | | |
| applied_at | timestamptz | yes | | |

### 7.5 `finance_transactions` [std]
No manual entry (PRD D4). Every row comes from an import batch and is read-only in the UI. Rows can only be re-classified when their category is re-mapped.

| Column | Type | Null | Constraint | Notes |
|---|---|---|---|---|
| import_batch_id | text | no | FK import_batches RESTRICT | Provenance |
| occurred_on | date | no | | CSV `Date` |
| direction | Direction | no | | CSV `Type` |
| amount | numeric(12,2) | no | CHECK > 0 | |
| source_category | text | no | | Name as imported (audit, re-mapping) |
| category_id | text | no | FK finance_categories RESTRICT | Resolved through the alias |
| class | FinanceClass | no | | Final class |
| class_source | ClassSource | no | | `CATEGORY` rows are re-classified when their category's class changes |
| payment_method | PaymentMethod | yes | CHECK (payment_method NOT IN ('CREDIT_CARD','CREDIT_CARD_PAYMENT') OR direction = 'EXPENSE') | v2 only |
| savings_correction | SavingsCorrection | yes | CHECK (savings_correction IS NULL OR class = 'RECONCILIATION'); CHECK (savings_correction <> 'INCREASE' OR direction = 'INCOME'); CHECK (savings_correction NOT IN ('SPENT','TRANSFER') OR direction = 'EXPENSE') | FR-FIN-01a/01b/01e |
| note | varchar(500) | yes | | S3 sensitive |
| business_id | text | yes | FK businesses SET NULL | From a `#biz-<slug>` tag (FR-FIN-13). Added with the `businesses` table (task 11.2), which links existing rows by the tags kept in `note` |
| fingerprint | text | no | UNIQUE (user_id, fingerprint) | FR-FIN-05; duplicates are blocked by the database too |

`updated_at` changes only on re-classification.

### 7.6 Planner snapshots
The Master Planner's backup format has `holdings`, `assets`, `liabilities`, `inflows`, `outflows` (the last four share one shape: `{id, name, amount, group}`), `goals`, `assumptions` and `profile`, and every item has a stable `id` (PRD A5). Snapshots are **immutable**: each sync or upload with new content adds a snapshot, and nothing is updated in place.

#### `planner_snapshots` [std-ro]
| Column | Type | Null | Constraint | Notes |
|---|---|---|---|---|
| import_batch_id | text | no | FK import_batches RESTRICT; UNIQUE | |
| content_hash | text | no | INDEX (user_id, content_hash) | A sync identical to the **latest** snapshot adds nothing (FR-FIN-06a, API §8.1), checked under a per-user lock. Not unique, so returning to an earlier state (A → B → A) still records a new snapshot |
| taken_at | timestamptz | no | | Sync/upload time |
| total_assets, total_liabilities, liquid_assets | numeric(14,2) | no | CHECK ≥ 0 | Calculated once at import. A snapshot never changes, so these can't drift, and the net-worth trend reads only this table |
| profile | jsonb | no | | Zod `PlannerProfile` (age, monthly income/expenses) |
| assumptions | jsonb | no | | Zod `PlannerAssumptions` (class, expected return, short/medium/long weights) |

#### `planner_holdings` [std-ro]
| Column | Type | Null | Constraint | Notes |
|---|---|---|---|---|
| snapshot_id | text | no | FK planner_snapshots CASCADE; UNIQUE (snapshot_id, external_id) | |
| external_id | text | no | | Planner `id` |
| name | text | no | | |
| category | text | no | | e.g. "Mutual funds · Flexi cap" |
| current_value, invested | numeric(14,2) | no | CHECK ≥ 0 | |
| monthly_sip | numeric(12,2) | no | 0; CHECK ≥ 0 | |
| is_liquid | boolean | no | | Worked out at import from the category by a rule in code (cash, deposits, mutual funds, debt funds, gold ETF, crypto = liquid; jewellery = not) |

#### `planner_line_items` [std-ro]
One table for the four sections that share the same shape.

| Column | Type | Null | Constraint | Notes |
|---|---|---|---|---|
| snapshot_id | text | no | FK planner_snapshots CASCADE; UNIQUE (snapshot_id, section, external_id) | |
| section | PlannerSection | no | | ASSET / LIABILITY / INFLOW / OUTFLOW |
| external_id | text | no | | Planner `id` (used by `plan_line_key`, `liability_key`) |
| name | text | no | | |
| group_name | text | no | | Planner `group` (e.g. Essential, Flexible, Loan, Home & property) |
| amount | numeric(14,2) | no | CHECK ≥ 0 | Value / outstanding amount / monthly amount, depending on the section |

#### `planner_goals` [std-ro]
| Column | Type | Null | Constraint | Notes |
|---|---|---|---|---|
| snapshot_id | text | no | FK planner_snapshots CASCADE; UNIQUE (snapshot_id, external_id) | |
| external_id | text | no | | Used by `planner_goal_key` |
| name, priority | text | no | | |
| years | numeric(5,2) | no | CHECK ≥ 0 | Target date = `taken_at` + years |
| current_amount, target_amount | numeric(14,2) | no | CHECK ≥ 0 | |
| inflation_pct, step_up_pct | numeric(5,2) | no | CHECK ≥ 0 | |
| monthly_sip | numeric(12,2) | no | CHECK ≥ 0 | |

### 7.7 `liability_terms` [std]
The planner records only the outstanding amount of each liability. The loan view's "months left" and the prepayment what-if (FR-FIN-10) need the EMI and interest rate, so the owner enters them once in PLOS.

| Column | Type | Null | Constraint | Notes |
|---|---|---|---|---|
| liability_key | text | no | UNIQUE (user_id, liability_key) | Planner liability `id` |
| emi | numeric(12,2) | no | CHECK > 0 | |
| annual_rate_pct | numeric(5,2) | yes | CHECK 0–60 | Needed for the interest saved by prepaying |

Budgets, net worth, goal funding and loan views are **calculated**: from the latest snapshot plus `finance_transactions` plus `finance_categories` (plus `liability_terms`). There is no stored budget table; the v1 `Budget` and `FinanceAccount` tables are removed (§19).

---

## 8. Businesses, health and learning

### 8.1 `businesses` [std]
| Column | Type | Null | Constraint | Notes |
|---|---|---|---|---|
| name | text | no | | |
| slug | text | no | UNIQUE (user_id, slug); CHECK slug ~ `^[a-z0-9-]{2,40}$` | Matches `#biz-<slug>` tags |
| url | text | yes | | |
| type | BusinessType | no | | |
| stage | BusinessStage | no | `IDEA` | Stage changes go through approval when the AI proposes them (Tier 2) |
| pitch | text | yes | | One line |
| north_star_kpi_id | text | yes | FK business_kpis SET NULL | The KPI must belong to this business (service rule) |
| revenue_target | numeric(12,2) | yes | CHECK ≥ 0 | Monthly |
| status | BusinessStatus | no | `ACTIVE` | |
| archived_at | timestamptz | yes | | |

### 8.2 `business_checklist_items` [std]
| Column | Type | Null | Constraint | Notes |
|---|---|---|---|---|
| business_id | text | no | FK businesses CASCADE | |
| stage | BusinessStage | no | | Pre-filled from the default stage template in code |
| text | text | no | | |
| done_at | timestamptz | yes | | |
| sort_order | smallint | no | 0 | |

### 8.3 `business_kpis` [std]
| Column | Type | Null | Constraint | Notes |
|---|---|---|---|---|
| business_id | text | no | FK businesses CASCADE; UNIQUE (business_id, name) | Max 5 active per business (service rule, FR-BIZ-03) |
| name, unit | text | no | | |
| target | numeric(14,2) | yes | CHECK ≥ 0 | |
| sort_order | smallint | no | 0 | |
| archived_at | timestamptz | yes | | |

### 8.4 `kpi_entries` [std]
| Column | Type | Null | Constraint |
|---|---|---|---|
| kpi_id | text | no | FK business_kpis CASCADE; UNIQUE (kpi_id, week_start) |
| week_start | date | no | Monday (IST) |
| value | numeric(14,2) | no | CHECK ≥ 0 |

Business profit and loss is calculated from `finance_transactions` where `business_id` is set. The second-income tile is calculated from the same rows. Nothing about either is stored.

### 8.5 `health_logs` [std]
| Column | Type | Null | Constraint | Notes |
|---|---|---|---|---|
| date | date | no | UNIQUE (user_id, date, metric, source) | One value per metric, day and source; the check-in updates it in place |
| metric | HealthMetric | no | | Mood and energy live in `daily_entries` |
| value | numeric(8,2) | no | CHECK value ≥ 0 plus per-metric ranges: SLEEP_HOURS ≤ 24, STEPS ≤ 100000, WORKOUT_MIN ≤ 1440, WEIGHT_KG 20–300, WATER_L ≤ 15 | Plausibility (DESIGN §14.2) |
| workout_type | text | yes | CHECK (workout_type IS NULL OR metric = 'WORKOUT_MIN') | |
| source | DataSource | no | `MANUAL` | FR-HLT-08 |

### 8.6 `medications` [std]
| Column | Type | Null | Constraint | Notes |
|---|---|---|---|---|
| name | text | no | | S3 |
| dose | text | no | | Free text as prescribed; **PLOS never calculates or suggests doses** |
| times_min | smallint[] | no | CHECK cardinality ≥ 1; every value 0–1439 | Times of day |
| days_of_week | smallint[] | no | `{}`; every value 1–7 | Empty = daily |
| schedule_from | timestamptz | no | now() | Doses before this moment aren't expected or marked MISSED: when it was added, its times, days or start date last changed, or it was taken up again |
| start_date | date | no | | |
| end_date | date | yes | CHECK end_date ≥ start_date | |
| active | boolean | no | true | |
| notes | text | yes | | |

### 8.7 `medication_doses` [std-ro]
| Column | Type | Null | Constraint | Notes |
|---|---|---|---|---|
| medication_id | text | no | FK medications CASCADE; UNIQUE (medication_id, scheduled_for) | |
| scheduled_for | timestamptz | no | | |
| status | DoseStatus | no | | TAKEN/SKIPPED when the owner records it; MISSED written by the tick 2 h after the scheduled time |
| recorded_at | timestamptz | no | now() | |

### 8.8 `checkups` [std]
| Column | Type | Null | Constraint |
|---|---|---|---|
| type | text | no | e.g. "Blood work" |
| interval_months | smallint | yes | CHECK 1–120 |
| last_done_on | date | yes | |
| next_due_on | date | yes | Calculated from last done + interval when both are set; can be edited |
| notes | text | yes | |

### 8.9 `learning_items` [std]
| Column | Type | Null | Constraint | Notes |
|---|---|---|---|---|
| pillar_id | text | yes | FK pillars SET NULL | Learning or Career |
| title | text | no | | |
| type | LearningType | no | `COURSE` | |
| status | LearningStatus | no | `ACTIVE` | |
| provider, url, notes, level | text | yes | | |
| progress | smallint | no | 0; CHECK 0–100 | |
| total_units, done_units | integer | yes | CHECK done_units ≤ total_units | |
| started_on, completed_on | date | yes | | |
| exam_date | date | yes | CHECK (exam_date IS NULL OR type = 'CERTIFICATION') | FR-LRN-01 |
| voucher_value | numeric(10,2) | yes | CHECK ≥ 0 | |
| voucher_currency | char(3) | yes | CHECK IN ('INR','USD'); required when voucher_value is set | Vouchers can be in USD |
| voucher_expires_on | date | yes | | |
| archived_at | timestamptz | yes | | |

---

## 9. AI, memory, ranking and nudges

### 9.1 `chat_sessions` [std]
| Column | Type | Null | Constraint |
|---|---|---|---|
| title | text | no | `'New chat'` |
| persona | text | no | `'coach'` (persona ids live in code; new chats are created with `manager`, the default since 22 Dec 2026) |
| pinned | boolean | no | false |
| archived_at | timestamptz | yes | |

### 9.2 `chat_messages` [std-ro]
| Column | Type | Null | Constraint | Notes |
|---|---|---|---|---|
| session_id | text | no | FK chat_sessions CASCADE | |
| role | ChatRole | no | | |
| content | text | no | | S2/S3 depending on content |
| error_code | text | yes | | Assistant failures |
| memory_ids | text[] | yes | `'{}'` | The `ai_memories` the reply was given, in the context or by the memory search (FR-MEM-04). No foreign key: deleting a memory takes its id out in the same transaction, and ids that are gone are ignored when read |

Token usage is stored in `ai_usage` only. Action chips are read from `ai_actions` where `source_type = 'CHAT_MESSAGE'` and `source_id` is the message id. Neither is copied onto the message.

### 9.3 `ai_memories` [std]
| Column | Type | Null | Constraint | Notes |
|---|---|---|---|---|
| kind | MemoryKind | no | | |
| pillar_id | text | yes | FK pillars SET NULL | |
| content | text | no | | |
| salience | smallint | no | 3; CHECK 1–5 | |
| supersedes_id | text | yes | FK `ai_memories`, SET NULL | The memory this one replaces once approved |
| sensitivity | Sensitivity | no | `NORMAL` | Assigned by code rules; can only be raised (ARCHITECTURE §9.6) |
| status | MemoryStatus | no | | ACTIVE / PENDING (needs approval) / REJECTED (**also the "never remember this" list**, FR-MEM-02) |
| source_type | SourceType | no | | |
| source_id | text | yes | | Provenance (FR-MEM-03) |
| pinned | boolean | no | false | |
| expires_at | timestamptz | yes | | CONTEXT memories: +90 days unless pinned; PENDING memories: +7 days (FR-APR-02), then deleted by upkeep |
| last_used_at | timestamptz | yes | | |
| use_count | integer | no | 0 | |
| checked_at | timestamptz | yes | | When the owner last said it's still true (FR-MEM-04) |
| decided_at | timestamptz | yes | | When the owner approved or rejected it **as a PENDING proposal** (success metrics, 14.8). "Never remember this" on an ACTIVE memory doesn't set it |

Rejected memories are kept, so the extractor can skip near-duplicates of them. Deleting a memory removes the row and its earlier versions, and leaves a hash per source in `forgotten_memories` (§9.3a); "Never remember this" sets REJECTED (and removes earlier versions). A memory the owner replaced stays as SUPERSEDED, linked from the newer one's `supersedes_id`, and is shown only as its earlier version.

### 9.3a `forgotten_memories` [std-ro]
What is left of a deleted memory so it isn't proposed again from the same source (C-07, ADL #73). The same for a note or idea that "Sort with AI" suggested from an Inbox item and the owner then deleted. It never holds the words. Migration `202701021850_forgotten_memories`.

| Column | Type | Null | Constraint | Notes |
|---|---|---|---|---|
| source_type | SourceType | no | | The deleted memory's source |
| source_id | text | no | | Memories typed by hand have none and get no row |
| content_hash | text | no | CHECK 64 hex characters | SHA-256 of the words, lower-cased, without punctuation or extra spaces |

Unique `(user_id, source_type, source_id, content_hash)`. Kept until the account is deleted. Exported, so a restored or moved account doesn't learn them again; restoring an export replaces the rows with the file's, as the memories themselves.

### 9.4 `ai_actions` [std]
Records every AI write and every approval request (PRD §8.4; ARCHITECTURE §9.5). Tier-3 actions are never stored.

| Column | Type | Null | Constraint | Notes |
|---|---|---|---|---|
| type | text | no | | Action registry key, e.g. `task.create`, `goal.create`, `planning.replan`, `business.stage` |
| tier | smallint | no | CHECK 0–2 | Assigned by code |
| status | AiActionStatus | no | | |
| payload | jsonb | no | | Zod schema per action type; for PENDING actions this is the proposal shown in Approvals |
| proposed_payload | jsonb | yes | | What the AI proposed, kept when the owner approved an edited version |
| reason | text | yes | | "Why this?" |
| source_type | SourceType | no | | |
| source_id | text | yes | | |
| target_type, target_id | text | yes | | The entity created or changed |
| undo_data | jsonb | yes | | Zod schema per type; only for Tier 1 |
| undo_until | timestamptz | yes | CHECK (undo_until IS NULL OR tier = 1) | |
| expires_at | timestamptz | yes | CHECK (status <> 'PENDING' OR expires_at IS NOT NULL) | PENDING + 7 days |
| decided_by | DecidedBy | yes | | |
| decided_at | timestamptz | yes | | |
| error_code | text | yes | | When FAILED |

**When a record or source is deleted (C-07):** rows stay, the words go. Actions whose target is a deleted Library or Inbox item get `payload = {}` and no `proposed_payload`, `reason`, `undo_data` or `undo_until`. For a deleted Inbox item as the source, PENDING actions become EXPIRED, every action that made nothing gets the same emptying, and accepted ones keep only `payload`. A chat chip with an empty payload reads "(deleted)".

### 9.5 `nudges` [std]
| Column | Type | Null | Constraint | Notes |
|---|---|---|---|---|
| kind | text | no | | Detector name (registry) |
| pillar_id | text | yes | FK pillars SET NULL | |
| severity | Severity | no | `INFO` | |
| source | NudgeSource | no | `SYSTEM` | `AI` once the body was reworded by the AI (10.8): one sentence with no numbers, money amounts or health values. The title is always the detector's. An AI body is kept on later runs while the title is unchanged |
| title, body | text | no | | Neutral text; no money amounts or health values (they may appear in-app later, but titles stay neutral). One exception: `decision_review` titles name the decision (PRD §8.6); they're never sent in a notification or to an AI feature |
| link_url | text | yes | CHECK starts with `/` | Links inside the app only |
| entity_type, entity_id | text | yes | | |
| dedupe_key | text | no | Partial UNIQUE (user_id, dedupe_key) WHERE dismissed_at IS NULL AND acted_at IS NULL | `kind:entityId[:period]`; regenerating the nudge updates the open one |
| dismissed_at, acted_at, expires_at | timestamptz | yes | | |

A deleted Library item's nudges are deleted with it, and so are its entries in `daily_rankings.items` (C-07).

### 9.6 `daily_rankings` [std]
The ranked "Do now / Today" list stored for the day (ARCHITECTURE §9.7). It's a derived cache, so it's stored as `jsonb`. The morning job computes it; a read recomputes it when module data changed after `computed_at`.

| Column | Type | Null | Constraint | Notes |
|---|---|---|---|---|
| date | date | no | UNIQUE (user_id, date) | |
| items | jsonb | no | | Zod `RankedItems`: `[{candidateKey, kind, refId, pillarKey, score, reason, firstStep, reasonSource: RULE\|AI, ruleReason?}]`. Reused for at most an hour, and only while everything it lists still exists and is open |
| computed_at | timestamptz | no | | |
| brief | text | yes | | AI-written morning brief (Phase 10.6, owner decision 9 Dec 2026); null when the AI hasn't written one. Kept when the items are recomputed |

### 9.7 `ranking_feedback` [std-ro]
| Column | Type | Null | Constraint | Notes |
|---|---|---|---|---|
| candidate_key | text | no | | e.g. `task:<id>`, `goal-gap:<id>` |
| kind | FeedbackKind | no | | |
| until_date | date | no | | SNOOZE: the chosen date; NOT_RELEVANT: today + 14 |

### 9.8 `ai_usage` [std-ro, user optional]
| Column | Type | Null | Constraint | Notes |
|---|---|---|---|---|
| user_id | text | yes | FK users SET NULL | |
| feature | text | no | | Registry |
| model | text | no | | |
| tokens_in, tokens_out | integer | no | CHECK ≥ 0 | |
| cost_estimate | numeric(10,4) | yes | | USD, as reported by the provider; NULL = not measured |
| latency_ms | integer | no | CHECK ≥ 0 | |
| outcome | text | no | | `OK` or an error code (ARCHITECTURE §12.2) |

No prompts or outputs are stored here.

### 9.9 `profile_sections` [std]
The About me profile (PRD §7.21). One row per section; pillar sections carry `pillar_id`.

| Column | Type | Null | Constraint | Notes |
|---|---|---|---|---|
| key | ProfileSectionKey | no | | |
| pillar_id | text | yes | FK pillars CASCADE; CHECK (key = 'PILLAR') = (pillar_id IS NOT NULL) | |
| summary | text | yes | | Written by the AI (Phase 10) or edited by the owner |
| summary_author | ProfileAuthor | yes | | |
| summary_updated_at | timestamptz | yes | | |
| owner_notes | text | yes | | Only the owner writes these; the AI treats them as true (FR-PRF-05) |
| version | integer | no | 1 | Bumped on every summary or notes change; edits send the version they started from (409 when stale) |
| ai_inputs_hash | text | yes | | Hash of the facts, memories, life events and owner notes the last AI summary was written from; the AI rewrites a section only when they change (Phase 10.9) |

Partial unique indexes: `(user_id, key) WHERE pillar_id IS NULL` and `(user_id, pillar_id) WHERE key = 'PILLAR'`. Facts (FR-PRF-02) are computed when read, not stored.

### 9.10 `profile_revisions` [std-ro]
History and undo (FR-PRF-04).

| Column | Type | Null | Constraint | Notes |
|---|---|---|---|---|
| section_id | text | no | FK profile_sections CASCADE | |
| version | integer | no | UNIQUE (section_id, version) | The version this revision created |
| summary, owner_notes | text | yes | | Full text after the change |
| author | ProfileAuthor | no | | |
| reason | text | yes | | "What changed and why" (AI) or "Edited by you" / "Restored version N" |

### 9.11 `life_events` [std]
| Column | Type | Null | Constraint | Notes |
|---|---|---|---|---|
| date | date | no | | When it happened (or will) |
| title | text | no | | e.g. "Our second child was born" |
| kind | LifeEventKind | no | | |
| pillar_id | text | yes | FK pillars SET NULL | |
| notes | text | yes | | |
---

## 10. Notifications and operations

### 10.1 `notification_prefs` [std]
| Column | Type | Null | Constraint | Notes |
|---|---|---|---|---|
| type | NotificationType | no | UNIQUE (user_id, type, channel) | |
| channel | Channel | no | | |
| enabled | boolean | no | | |
| time_min | smallint | yes | CHECK 0–1439 | Scheduled types only (e.g. morning brief 390 = 6:30 AM) |

Created with defaults at sign-up (PRD FR-NOT-01): push on and email off for every type, at the default times in API §7.17. `MEDICATION` has no `time_min` (it follows the dose times).

### 10.2 `push_subscriptions` [std]
| Column | Type | Null | Constraint | Notes |
|---|---|---|---|---|
| kind | PushKind | no | `WEB_PUSH` | `FCM` for the Android app (R3) |
| endpoint | text | no | UNIQUE | `WEB_PUSH`: the push service URL. `FCM`: the device's registration token |
| p256dh, auth | text | yes | CHECK: both set when `kind = WEB_PUSH`, both NULL when `kind = FCM` | Subscription keys (S2: they allow sending pushes to the device) |
| device_label | text | no | | e.g. "Android · Chrome", "Android app · Pixel" |
| active | boolean | no | true | false after a 404/410 response (FCM: the token is no longer registered) |
| failure_count | smallint | no | 0 | |
| last_seen_at | timestamptz | yes | | FCM: when the app last said it's installed and signed in. Older than 7 days = the phone no longer counts as reached |
| last_success_at | timestamptz | yes | | |

An `FCM` device receives only `APPROVALS_WAITING` and `TEST` from the server; the Android app schedules the other types itself (ARCHITECTURE §19.6). The app registers a device only while it has Android's notification permission.

### 10.3 `notification_logs` [std-ro]
| Column | Type | Null | Constraint | Notes |
|---|---|---|---|---|
| key | text | no | UNIQUE | `type:refId:slot:channel`; this is what stops duplicate sends (ARCHITECTURE §5.7) |
| type | NotificationType | no | | |
| channel | Channel | no | | |
| ref_type, ref_id | text | yes | | |
| status | DeliveryStatus | no | | |
| attempts | smallint | no | 1; CHECK 1–3 | Email retries across ticks |
| error_code | text | yes | | `NO_DEVICE`, `HTTP_410`…; a `RETRY:` prefix means a later tick tries again |
| sent_at | timestamptz | yes | | |

### 10.4 `job_runs` (user optional)
| Column | Type | Null | Constraint | Notes |
|---|---|---|---|---|
| id | text | no | PK | |
| key | text | no | UNIQUE | e.g. `morning:{userId}:{date}`, `tick:{timestamp}`, `backup:{date}` |
| job | text | no | | Registry name, including `tick` and `backup` |
| user_id | text | yes | FK users CASCADE | |
| status | JobStatus | no | | |
| attempts | smallint | no | 1; CHECK 1–3 | |
| counts | jsonb | yes | | Zod `JobCounts` (no personal data) |
| error_code | text | yes | | |
| started_at | timestamptz | no | | |
| finished_at | timestamptz | yes | | |

"Last tick" and "last backup" (the PRD §8.6 alerts) are read from the latest `job_runs` row for `tick` and `backup`. No separate table is needed.

### 10.5 `backlog_items` [std] (developer only, PRD D7)
Same columns as v1, renamed to snake_case by the Phase 14 contract migration (rows kept): `title`, `description`, `area`, `status BacklogStatus`, `priority Priority`, `source BacklogSource`, `source_text`, `picked_at`, `shipped_at`. Included in the data export.

---

## 11. Constraints and validation

### 11.1 Layers of validation
| Layer | Enforces |
|---|---|
| Zod (API boundary) | Shape, lengths, formats, enum values, cross-field rules shown to the user as field errors |
| Database (this document) | Integrity that must hold whatever the code does: FKs, uniqueness (repeat-safety), `NOT NULL`, value ranges, cross-column `CHECK` rules |
| Services | Rules spanning rows or tables: one owner at sign-up, "≤5 active KPIs", "north-star KPI belongs to the same business", ownership of referenced ids (§13), AI tiers |

### 11.2 Database rules beyond FKs and NOT NULL
Written as raw SQL in the migration that creates the table, because Prisma can't express them:
- **Value-range CHECKs** listed in §5–§10: scores, mood/energy, minutes, progress, salience, amounts, health ranges.
- **Cross-column CHECKs:**
  - `goals` measure consistency
  - `inbox_items` conversion
  - `reviews` finalisation
  - `tasks` undo needs an AI action
  - `time_blocks` locked ⇒ not movable
  - `finance_transactions` payment method / savings correction vs direction and class
  - `finance_categories` goal key ⇒ SAVING_TRANSFER
  - `learning_items` exam/voucher rules
  - `ai_actions` undo/expiry rules
  - `push_subscriptions` keys match the kind (Web Push has keys, FCM has none)
  - `attachments` exactly one parent, and a path under the owner's files folder; text only when `DONE`, at most 200,000 characters
  - `links` pair in its one order (§6.15d)
- **Partial unique indexes** (declared in `schema.prisma` via the `partialIndexes` preview feature, not raw SQL):
  - `focuses` one ACTIVE per user
  - `nudges` one open per dedupe key
- `users.email` lower-case check.

### 11.3 Foreign-key delete behaviour
| Pattern | Rule |
|---|---|
| `user_id` → `users` | `CASCADE` everywhere (account deletion, PRD FR-DAT-02); `ai_usage.user_id` → `SET NULL` |
| Child → parent it belongs to (subtasks, habit_logs, contact_logs, review_pillars, checklist items, KPIs, KPI entries, doses, chat messages, planner snapshot children, aliases, attachments) | `CASCADE` |
| Optional link (pillar, project, goal, business, person, habit, task, template block, KPI, category on note rules) | `SET NULL` |
| Audit links (`finance_transactions.import_batch_id`, `finance_transactions.category_id`, `planner_snapshots.import_batch_id`) | `RESTRICT`. History can't be orphaned; a category is archived, not deleted, once it has transactions |

---

## 12. Indexes (based on actual queries)

Unique constraints listed in §5–§10 also serve as indexes and aren't repeated here. Every index starts with `user_id` where the query is per user.

| Query (where it's used) | Index |
|---|---|
| Session lookup on every request | `sessions(token_hash)` UNIQUE |
| Purge expired sessions / reset tokens / idempotency keys | `sessions(expires_at)`, `password_reset_tokens(expires_at)`, `idempotency_keys(created_at)` |
| Board: open tasks by due date, overdue | `tasks(user_id, due_date) WHERE completed_at IS NULL` |
| Board/Today: tasks planned for a date | `tasks(user_id, planned_for) WHERE completed_at IS NULL` |
| Tasks "Done" view | `tasks(user_id, completed_at DESC) WHERE completed_at IS NOT NULL` |
| Project / goal / business detail: linked tasks | `tasks(project_id)`, `tasks(goal_id)`, `tasks(business_id)` |
| Subtasks of a task | `subtasks(task_id, sort_order)` |
| Projects grouped by stage | `projects(user_id, stage)` |
| Habit streaks for a day range | `habit_logs(user_id, date)` |
| Inbox list | `inbox_items(user_id, state, created_at DESC)` |
| Files of an item; an owner's total size | `attachments(inbox_item_id)`, `attachments(note_id)`, `attachments(user_id)` |
| Goals by pillar (active) | `goals(user_id, pillar_id) WHERE archived_at IS NULL` |
| Goal criteria in order | `goal_criteria(goal_id, sort_order)` |
| Related items of a record, from either end | `links(user_id, from_type, from_id, …)` UNIQUE, `links(user_id, to_type, to_id)` |
| Planning day view | `time_blocks(user_id, date, start_min)` |
| Template for a work mode | `template_blocks(user_id, work_mode, start_min)` |
| Pillar score history | `review_pillars(user_id, pillar_id)` |
| Last contact per person / out-of-touch detector | `contact_logs(user_id, person_id, contacted_on DESC)` |
| Spending by month / category / class | `finance_transactions(user_id, occurred_on)`, `finance_transactions(user_id, category_id, occurred_on)` |
| Business profit and loss / second income | `finance_transactions(user_id, business_id, occurred_on) WHERE business_id IS NOT NULL` |
| Re-classify after a category re-map | `finance_transactions(category_id) WHERE class_source = 'CATEGORY'` |
| Import history; expire previews | `import_batches(user_id, created_at DESC)`, `import_batches(expires_at) WHERE status = 'PREVIEW'` |
| Latest planner snapshot; net-worth trend | `planner_snapshots(user_id, taken_at DESC)` |
| Business checklist by stage | `business_checklist_items(business_id, stage, sort_order)` |
| Health trends per metric | `health_logs(user_id, metric, date)` |
| Doses due / missed detector | `medication_doses(user_id, scheduled_for)`; `medications(user_id) WHERE active` |
| Checkups due | `checkups(user_id, next_due_on)` |
| Learning by status | `learning_items(user_id, status)` |
| Chat session list; messages in a session | `chat_sessions(user_id, updated_at DESC) WHERE archived_at IS NULL`; `chat_messages(session_id, created_at)` |
| Memory retrieval for context | `ai_memories(user_id, status, pinned DESC, salience DESC, updated_at DESC)`; `ai_memories(user_id, pillar_id) WHERE status = 'ACTIVE'` |
| Approvals inbox; expiry job | `ai_actions(user_id, expires_at) WHERE status = 'PENDING'` |
| Action chips / "why" for a source | `ai_actions(user_id, source_type, source_id)` |
| Open nudges (Board alerts) | `nudges(user_id, created_at DESC) WHERE dismissed_at IS NULL AND acted_at IS NULL` |
| Active ranking feedback | `ranking_feedback(user_id, until_date)` |
| AI usage view | `ai_usage(user_id, created_at DESC)` |
| Push devices | `push_subscriptions(user_id) WHERE active` |
| Diagnostics: last runs per job | `job_runs(job, started_at DESC)` |

**Deliberately not indexed in MVP:** text search (`ILIKE` over a single user's small tables is fast enough), JSONB contents, and `key_dates` (all of one user's dates are loaded and the next occurrence is worked out in code). Add an index only when a measured query needs one (ARCHITECTURE §17).

---

## 13. Ownership and authorisation in the data layer
- **One rule:** every user-owned row carries `user_id`; every repository query filters by the authenticated `user_id`; a row that exists but belongs to someone else is treated as not found (ARCHITECTURE §7.3).
- **References between rows:** when a request links rows (e.g. `task.project_id`, `goal.business_kpi_id`, `time_block.task_id`), the service checks that **every** referenced id belongs to the same user before writing.
  - Composite `(user_id, id)` foreign keys were considered and **rejected** for MVP: Prisma's `SET NULL` on composite keys would also null `user_id`.
  - The integration test suite covers this rule instead (another user's ids → `NOT_FOUND`).
- **Tables without a user:** `rate_limits` (keys contain hashes, not emails) and `job_runs` (`user_id` optional).
- **Token and cron access:** use the same services with the token owner's `user_id`; the scheduler iterates users and passes each `user_id` explicitly.
- **AI actions:** payloads hold ids only. Approving one re-checks ownership of every referenced id at that moment.

---

## 14. Row-level security
The app connects as the database owner through Prisma and enforces access in code (§13). RLS here is a **second barrier** against Supabase's automatically generated APIs, not the main access control.

| Control | Rule |
|---|---|
| RLS | `ENABLE ROW LEVEL SECURITY` on **every** table in `public`, with **no policies**. Roles that don't own the tables (`anon`, `authenticated`) can read and write nothing; the owner role used by Prisma isn't affected (RLS isn't forced) |
| Privileges | `REVOKE ALL` on all tables and sequences in `public` from `anon` and `authenticated`, plus default privileges so future tables are also revoked |
| Data API | Supabase Data API exposure of `public` turned off in project settings; the anon key isn't used by the app (ARCHITECTURE §6.4) |
| Enforcement | The baseline migration contains the statements above, and every later migration that creates a table includes its `ENABLE ROW LEVEL SECURITY`. A CI check queries the catalogue and **fails if any `public` table has RLS disabled** or grants privileges to `anon`/`authenticated` |
| Future (multi-user) | Per-user policies (`user_id = current_setting('app.user_id')`), set inside each Prisma transaction, would turn RLS into a real per-user barrier. Not needed for one owner |

---

## 15. Sensitive-data handling

### 15.1 Classification
| Class | Meaning | Tables / columns |
|---|---|---|
| **Secret** | Lets someone act as the owner | `users.password_hash`, `sessions.token_hash`, `password_reset_tokens.token_hash`, `api_tokens.secret_hash`, `push_subscriptions.p256dh/auth` (an FCM token in `endpoint` is not a secret by itself: sending needs the server's Firebase key) |
| **S3 sensitive** | Money and health | `finance_*`, `planner_*`, `liability_terms`, `health_logs`, `medications`, `medication_doses`, `checkups`, memories with `sensitivity = SENSITIVE`, AI payloads about money or health |
| **S2 personal** | Private life and other people | `daily_entries`, `journals`, `people`, `contact_logs`, `key_dates`, `chat_messages`, `ai_memories` (PERSONAL), `reviews`, `pillars` status text, `visions`, `attachments` |
| **S1 normal** | Everything else | Tasks, projects, habits, goals, learning, businesses, KPIs, settings, operational tables |

### 15.2 Rules
| Rule | Applies to |
|---|---|
| Hash, never store raw | Passwords (bcrypt), session and reset tokens (SHA-256), API token secrets (HMAC with `APP_SECRET`) |
| Encryption | At rest by Supabase (disk-level AES-256); in transit by TLS (`sslmode=require`). No column-level encryption in MVP: the only reader is the app, so the key would sit next to the data and add little. Reconsider if PLOS becomes multi-user |
| Minimum storage | Raw import files are never stored. `import_batches.preview` is cleared once the import is applied or expires. `rate_limits` keys use hashed emails. `sessions.user_agent` is cut short. No IP addresses are stored |
| No sensitive content in operational tables | `ai_usage`, `job_runs.counts`, `notification_logs` and `nudges.title` contain no amounts, health values, names or note text (except a decision's title in its own review nudge, §9.5) |
| Logs | Never log row contents from S2/S3/Secret tables (ARCHITECTURE §13) |
| Export | `/data/export` includes S1–S3 data but **excludes** every Secret column: `sessions`, `password_reset_tokens`, `api_tokens` and `push_subscriptions` aren't exported, nor the short-lived `idempotency_keys` and `job_runs`; from `users` only the settings travel |
| Files | Private bucket. Vision images `{userId}/vision/{id}`, removed with the row. Attachments `{userId}/files/{uuid}`, removed with their row, item or Library item; the daily clean-up removes any file there that's older than 24 hours and has no row. Account deletion removes everything under `{userId}/`. A file's name is never logged. The text read from a file (`attachments.text`) can hold anything, money and health included: it's treated as S3, never logged, and never in `ai_usage` |
| Test data | Seeds and fixtures contain only made-up data. Production data is never copied into development or test databases |

---

## 16. Data retention

| Data | Rule | Done by |
|---|---|---|
| `import_batches.preview` | Cleared on APPLIED; batch set to EXPIRED and preview cleared 24 h after creation | Daily upkeep |
| `sessions` | Deleted after `expires_at`; all of a user's sessions deleted on password reset | Daily upkeep / auth service |
| `password_reset_tokens` | Deleted 24 h after expiry or use | Daily upkeep |
| `idempotency_keys` | Deleted after 7 days | Daily upkeep |
| `rate_limits` | Deleted once older than their window | Daily upkeep |
| `nudges` | Deleted 14 days after expiry, dismissal or action; a dismissed or acted-on `decision_review` after a year, because a decision stays due until it is reviewed | Daily upkeep |
| `ai_actions` | PENDING → EXPIRED after 7 days; deleted after 12 months, except those that made a Library item from an Inbox item: they keep a private item's source text from the AI (FR-LIB-05) | Daily upkeep |
| `ai_memories` | CONTEXT memories expire after 90 days unless pinned; PENDING proposals are deleted after 7 days (the count is logged); near-duplicate ACTIVE memories are merged; REJECTED kept (blocked list); SUPERSEDED kept with the memory that replaced them, deleted with it | Daily upkeep |
| `forgotten_memories` | Kept until the account is deleted (hashes only) | — |
| `daily_rankings` | Kept 30 days | Daily upkeep |
| `ranking_feedback` | Deleted 30 days after `until_date` | Daily upkeep |
| `notification_logs`, `job_runs`, `ai_usage` | Kept 180 days | Daily upkeep |
| Files under `{userId}/files/` without an `attachments` row | Removed once older than 24 hours; skipped when the folder can't be listed completely | Daily upkeep |
| Attached PDFs not read yet | Read, up to 10 a run, when older than 10 minutes; `FAILED` after 3 tries | Daily upkeep |
| Everything else | Kept until the owner deletes it or the account | — |

---

## 17. Migration and seed strategy

### 17.1 Migrations
- **Fresh baseline (PRD D11, PD1):** v1 migrations are archived in `prisma/migrations-v1-archive` and replaced by `0001_baseline`: the v1 schema squashed into one migration, plus a hand-written SQL section that enables RLS on every table and applies the `REVOKE` / default privileges (§14). It runs on fresh databases only (CI, stage); no v1 data is migrated.
- **Reshaping per module (PD1):** each module task adds a migration that reshapes that module's tables to the v2 design in this document, with its CHECKs and partial indexes (drop + create is allowed; there's no data). A final contract migration in Phase 14 removes leftover v1 tables, after which the schema equals this document exactly. **Done (`202612112000_contract`, 11 Dec 2026):** drops `goals.milestones` (moved to `goal_criteria` by F7) and `users.ai_provider` (D5), and renames the v1 `BacklogItem` table to `backlog_items` with snake_case `timestamptz` columns, keeping its rows. It runs only after the build that matches it is live, because the previous build's Prisma client still selects the dropped columns.
- **One migration per change**, named `YYYYMMDDHHMM_<short_description>`, written in the same pull request as the code that needs it. `prisma db push` is never used against shared databases.
- **Expand → contract** for every production change (ARCHITECTURE §6.2): add nullable/defaulted columns or new tables first; backfill in a separate step if needed; remove or tighten only in a later release.
- **Order of application:** test database (CI) → staging (CI, before E2E smoke test) → production (CI job on merge to `main`).
- **Checks in CI after migrating:**
  1. `prisma migrate status` is clean.
  2. Every `public` table has RLS enabled and no `anon`/`authenticated` privileges.
  3. Every user-owned table has `user_id` NOT NULL with an FK to `users` and an index starting with `user_id`.
  4. The Prisma schema and the database have no drift.
- **Supabase scheduler objects** (`pg_cron` job, Vault secrets) are **not** in Prisma migrations; they hold environment-specific secrets. They're created by the runbook steps in ARCHITECTURE §16.4.

### 17.2 Seeds and fixtures
| Environment | What runs |
|---|---|
| Production | **No seed.** The first sign-up runs the same service functions as onboarding: it creates the 8 pillars, default notification preferences and default template blocks for each work mode |
| Local development | `prisma/seed.ts`: one fake owner (`owner@example.test`, password from `.env.local`), the 8 pillars through the same service function, and a small fake dataset across every module (tasks, a planner snapshot from a fake backup, a fake Finance Clarity CSV import, a business with KPIs, health logs, people and key dates) |
| Test | Each integration test file creates its own data through factories and is reset between files. E2E uses a fixed fake seed. Fixtures (`tests/fixtures`) contain fake CSV (v1 and v2, including invalid cases), fake planner JSON and fake Life-Board JSON |

Seeds and fixtures **never** contain real names, amounts or dates from the owner's life (PRD principle 6).

---

## 18. Backup and recovery

Follows ARCHITECTURE §16.5 (AD2: manual, encrypted backups run by the owner through CI).

| Topic | Rule |
|---|---|
| Scope | `pg_dump --format=custom --schema=public` (all app tables and data) + the Storage bucket `plos-private`, encrypted together with age on the CI runner |
| Not in the backup | `cron`/Vault objects and secrets (recreated from the runbook and the password manager). Vercel/GitHub configuration |
| Recovery point (RPO) | Time since the last manual backup. The Board warns after 35 days (`job_runs` `backup`) |
| Recovery time (RTO) target | ≤ 2 hours, following the runbook |
| Restore steps | 1. Decrypt locally.<br>2. Create a new Supabase project (or a local Postgres).<br>3. `pg_restore` the dump.<br>4. `prisma migrate status` must show the dump's migration level; then `prisma migrate deploy` for any newer migrations.<br>5. Run the RLS / privileges CI check against it.<br>6. Re-upload Storage objects.<br>7. Point `DATABASE_URL`/`DIRECT_URL` at it.<br>8. Recreate the `pg_cron` job and Vault secrets.<br>9. Smoke check |
| After a restore | Delete all `sessions` and `password_reset_tokens` (forces a fresh sign-in). Keep `api_tokens` if `APP_SECRET` is unchanged, otherwise re-create the planner token. Devices may need to re-enable push. Expire any leftover `PREVIEW` import batches |
| Drill | One full restore into a scratch project before go-live and after any major schema change; record the date in `docs/RUNBOOK.md` |
| Logical backup | The in-app JSON export (PRD FR-DAT-01) is a second copy; restore through `/data/restore` is all-or-nothing and accepts this schema version and the compatible earlier ones (`RESTORABLE_VERSIONS`; a migration that isn't purely additive removes the older ones) |
| Point-in-time recovery | Not available (AD2). Accepted risk, recorded in PRD §9 |

---

## 19. Changes from the v1 schema

The rebuild starts fresh (PRD D11), so this table is a guide for refactoring code, not a data migration.

| v1 | v2 | Reason |
|---|---|---|
| `Account`, `VerificationToken` (NextAuth) | Removed; `password_reset_tokens` added | In-house auth (AD3) |
| `Session` (NextAuth shape) | `sessions` with `token_hash` | Raw tokens never stored |
| `User.workMode`, `User.aiProvider` | `users.work_mode_by_weekday` + `daily_entries.work_mode`; `ai_provider` dropped in the Phase 14 contract migration | Per-day work mode; D5 |
| `Project.status` | `projects.stage` (IDEA/FOCUS/LIVE/PARKED/ARCHIVED) | One lifecycle field instead of two that overlapped. Mapping: ACTIVE → FOCUS/LIVE, PAUSED → PARKED, ARCHIVED/ABANDONED → ARCHIVED |
| `Task.todayFlag`, `Task.completed` | `planned_for`, `completed_at` | No stale flags; one source for "done" |
| `SubTask.projectId` | Removed (subtasks belong to tasks only) | Project milestones cover the need |
| `Habit.isRitual` + `ritualType` + `color` | `ritual_type` (nullable); colour removed (DESIGN tokens) | One field |
| `HabitLog.completed` | Removed (row = done) | No ambiguous states |
| `DailyPlan` | `daily_entries` | Merges the Life-Board journal, the One Thing, the work mode, mood and energy |
| `Idea` | `inbox_items` | Merged with the Life-Board inbox/parked list |
| `Goal.category` | `goals.pillar_id` + measure fields | Pillars |
| `HealthLog` types MOOD | Moved to `daily_entries.mood` | Stored once |
| `TimeBlockTemplate.slots` (JSON) | `template_blocks` rows | Real FKs to habits/projects |
| `ChatMessage` provider/model/tokens, `actionsJson` | `ai_usage`; `ai_actions` | No duplicated usage data; actions are auditable |
| `AiMemory` | + `pillar_id`, `sensitivity`, `status`, `source_type/id` | PRD §8.2 |
| `Nudge.kind` enum | `text` + `dedupe_key` | New detectors don't need migrations |
| `FinanceAccount`, `Budget` | Removed | Import-only finance (D4); budgets come from planner plan lines |
| `FinanceCategory`, `FinanceTransaction` | Reshaped (`class`, aliases, fingerprint, payment method, savings correction, business) | PRD §7.9 |

---

## 20. Later releases (not created in MVP migrations)

| Release | Tables / columns | Notes |
|---|---|---|
| R2 | `lab_reports` (file path, report date, status), `lab_results` (test, value, unit, reference low/high, confirmed) | S3; files in the private bucket |
| R2 | Connector settings (GitHub repo per business, YouTube channel id) as nullable columns on `businesses`; KPI `auto_source` | Only when connectors are built |
| Later | `finance_transactions` from Finance Clarity sync | Same table; new `ImportSource` value; token scope `IMPORT_FINANCE` already exists |
| Later | Embedding column on `ai_memories` (pgvector) | Only if structured retrieval proves inadequate |
| Later | `DEVICE` health logs | Enum value already exists; no schema change |
| R3 (in build, ADL #55) | Android app: `sessions.kind` (§5.2) and `push_subscriptions.kind` with nullable keys (§10.2) | Additive migrations, shipped with the code that needs them. The app's saved copy and waiting changes live only on the phone (ARCHITECTURE §19.5); no server table |

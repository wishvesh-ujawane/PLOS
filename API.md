# API: PLOS v2

| | |
|---|---|
| **Document** | How PLOS talks to its own clients and to external services: the contract for coding agents |
| **Inputs** | `PRD.md` (requirements), `ARCHITECTURE.md` (§5 data flow, §7 auth, §8 API architecture, §9 AI, §12 errors), `DATABASE.md` (resources) |
| **Precedence** | PRD → ARCHITECTURE → DATABASE → API for rules. **This file is authoritative for endpoint details** (paths, shapes, limits); ARCHITECTURE §8.3 is only a summary. An endpoint not listed here isn't built. A change to an endpoint updates this file in the same pull request |
| **Scope** | MVP. Later-release APIs are listed in §14 only |

---

## 1. API surfaces

| Surface | Base path | Caller | Auth | Versioned | CORS |
|---|---|---|---|---|---|
| **Internal API** | `/api/…` | PLOS web app (same origin); the Android app (R3) | Session cookie; the Android app sends a bearer session (§2.1) | No: the web client ships in the same deployment. The Android app is gated by a minimum version (§8.4) | None (same-origin only; the Android app isn't a browser) |
| **External API** | `/api/ext/v1/…` | Master Planner at `https://finance.wishveshujawane.in`; the Android app's sign-in and update endpoints (§8.4) | Personal access token; bearer session for §8.4 | Yes (`v1`) | Only for the token's allowed origin |
| **Job endpoints** | `/api/cron/…` | Supabase `pg_cron` (tick), GitHub Actions (backup record) | `CRON_SECRET` | No | None |
| **Auth endpoints** | `/api/auth/…` | Login pages | Public, rate-limited | No | None |
| **Status** | `/api/status` | Deploy smoke check | Public, rate-limited | No | None |

Server Actions and GraphQL aren't used. Every change of data goes through the endpoints below (ARCHITECTURE §3.2).

---

## 2. Authentication and authorisation

### 2.1 Caller types
| Caller | Credential | Where it's checked | Notes |
|---|---|---|---|
| Owner | `plos_session` cookie (`HttpOnly`, `Secure`, `SameSite=Lax`) | `requireUser()` in the route wrapper, on **every** internal endpoint not marked Public | Session = SHA-256 hash lookup in `sessions`; expired → 401 |
| Owner (Android app, R3) | `Authorization: Bearer plos_ms_<token>` + `X-PLOS-Client: android/<versionCode>` | The same wrapper, on the same endpoints | A `sessions` row with `kind = MOBILE`. A `MOBILE` token sent as the cookie, a `WEB` token sent as a bearer, or a cookie and a bearer together → 401. Too old or no client version → 426 (§8.4). No cookie is ever set on these responses |
| Master Planner | `Authorization: Bearer plos_pat_<tokenId>_<secret>` | `requireToken(scope)` | HMAC check of the secret; not revoked; scope present; `Origin` equals the token's `allowedOrigin`. **Cookies are ignored on token routes** |
| Scheduler / CI | `Authorization: Bearer <CRON_SECRET>` | `requireCron()` | Constant-time comparison. **Cookies and tokens are ignored** |
| Public | — | — | Only `/api/auth/*`, `/api/ext/v1/auth/sign-in` and `/api/status` |

### 2.2 Authorisation rules (server-side, always)
1. **Identity comes only from the credential.** A `userId` in a path, query or body is never accepted.
2. **Ownership:** every id in a path or body is looked up *together with* the caller's `userId`. Not owned or missing → `404 NOT_FOUND` (existence isn't revealed).
3. **Linked ids** (e.g. `projectId` on a task) are checked for ownership before writing (DATABASE §13).
4. **Origin check:** every cookie-authenticated request that isn't a `GET` must have `Origin` equal to `APP_URL`; otherwise `403 FORBIDDEN`. Bearer-session requests from the Android app aren't cookie-authenticated, so the check doesn't apply to them.
5. **AI permissions:** AI-initiated writes follow the tiers in ARCHITECTURE §9.5. Endpoints that *trigger* AI (chat, coach, re-plan, review draft, profile import) create **proposals** (`ai_actions`) or Tier 0/1 changes; they never perform Tier-2 changes directly.
6. **Token scopes:** `IMPORT_PLANNER` is the only MVP scope. Each external route declares its scope.
7. **Sign-up** is allowed only while the `users` table is empty (PRD D3).

---

## 3. Request and response conventions

### 3.1 Format
| Item | Rule |
|---|---|
| Protocol | HTTPS only (HSTS). JSON with UTF-8. `Content-Type: application/json`, except file uploads (`multipart/form-data`, field `file`) and chat streaming (`text/event-stream`) |
| Field names | `camelCase` in JSON (database columns are `snake_case`, DATABASE §2) |
| Money | Strings with 2 decimals: `"1250.50"`. INR unless a `currency` field is present (learning vouchers only) |
| Calendar dates | `"YYYY-MM-DD"` (IST calendar day) |
| Timestamps | ISO 8601 UTC: `"2026-12-06T15:30:00.000Z"` |
| Times of day | Integer minutes from midnight (`390` = 6:30 AM) |
| Months / weeks | `"YYYY-MM"`; a week is identified by its Monday (`weekStart`) |
| IDs | Opaque strings (cuid). Pillars can also be addressed by `key` (`HEALTH`, …) where stated |
| Enums | UPPER_CASE values from DATABASE §3 |
| Nulls | Fields that can be empty are present with `null`, never left out |
| Unknown fields | Rejected (`422 VALIDATION_FAILED`) |
| Caching | `Cache-Control: no-store` on every API response |
| Request id | Every response has an `X-Request-Id` header; error bodies repeat it |

### 3.2 Envelope
- **Success:** `{ "ok": true, "data": <resource | list | null>, "meta": { "nextCursor": "…" | null } }`. `meta` is present only on paginated lists.
- **Error:** `{ "ok": false, "error": { "code": "VALIDATION_FAILED", "message": "Safe, plain-language text", "fields": { "amount": "Enter an amount above ₹0" }, "requestId": "…" } }`. `fields` is present only for validation errors; the keys are dotted paths (`items.3.amount`).

### 3.3 Status codes
| Status | Used for |
|---|---|
| `200` | Read, update, action with a result |
| `201` | Resource created (`data` = the created resource) |
| `202` | Accepted; work continues in the background (tick, AI draft regeneration) |
| `204` | Not used: every response has the JSON envelope (`data: null`) |
| `4xx/5xx` | §5 |

### 3.4 Resource representation
- A resource's JSON is its DATABASE.md columns in `camelCase`, **excluding**:
  - `userId`;
  - every **Secret** column (DATABASE §15.1);
  - internal columns: `fingerprint`, `contentHash`, `preview` (exposed only through the import preview endpoint), `undoData`, `secretHash`, `tokenHash`, `p256dh`, `auth`.
- **Derived fields** added by the API are listed with their endpoint (e.g. `isOverdue`, `aiBadge`).
- Images are never public. Resources with a stored file return `imageUrl` as a signed URL valid for 1 hour.

### 3.5 Updates and concurrency
- `PATCH` = partial update: only the fields sent are changed. `PUT` = full replace or upsert for a resource identified by a natural key (e.g. a date).
- **Autosaved documents** (`daily-entries`, `journal`, pillar status, review pillars) accept an optional `expectedUpdatedAt`. If the stored `updatedAt` is different → `409 CONFLICT` ("This changed elsewhere. Reload"). Edits from two devices therefore never overwrite each other silently.
- **Edit forms** (V2 Phase 1, 22 Dec 2026): the `PATCH` of tasks, projects, goals, habits, people, key dates, learning items, businesses, KPIs, medicines, checkups, life events and visions (and, since story A-07, planning blocks and routine blocks) also accepts an optional `expectedUpdatedAt`: the `updatedAt` of the version the form was filled from. When the row has changed since → `409 CONFLICT` without `fields`, and nothing is saved. Left out, the change is applied as before (quick actions such as ticking, moving a stage or reordering never send it). The answer carries the new `updatedAt`. The web then loads the newest version: if none of the fields edited in the form changed there, it sends them once more on top of it; otherwise it asks which version to keep.

### 3.6 Repeat-safe requests (idempotency)
- Every `POST` that **creates** something accepts an optional `Idempotency-Key` header (any string up to 100 characters; the client uses a UUID per user action).
  - The same key with the same body within 7 days → the original response is returned again. The key is claimed before the change runs, so a second copy sent meanwhile gets `429` with `Retry-After` and never runs too (22 Dec 2026, D-25).
  - The same key with a different body → `409 CONFLICT`.
  - The key is stored in `idempotency_keys`.
- **From R3, every change on a session endpoint accepts it** (`POST`, `PATCH`, `PUT`, `DELETE`), so the Android app can re-send a waiting change after a dropped connection without applying it twice. Exceptions, where the header is ignored:
  - streamed replies (chat): nothing is stored, so re-sending runs the request again;
  - file uploads (`multipart/form-data`);
  - endpoints whose request or response carries a credential, because the stored copy would keep it for a day: `POST /api/me/password`, `POST /api/account/delete`, `POST /api/tokens`, `POST /api/uploads/sign`, and the vision endpoints that return signed image URLs (`POST /api/visions`, `PATCH /api/visions/:id`, `POST /api/visions/reorder`).

  The app never queues any of these (they are online-only).
- A response over 64 KB isn't stored, so re-sending that request runs it again. For an autosaved document that shows up as a `409`; the app then reads the document and drops its change if the server already has it (ARCHITECTURE §19.5).
- Imports, planner sync and jobs are repeat-safe by design (fingerprints, content hashes, `job_runs` keys) and don't need the header.

---

## 4. Validation

| Rule | Detail |
|---|---|
| Where | Every handler parses path params, query and body with the module's Zod schema (`features/<module>/schemas.ts`) **before** calling a service. Services validate again for rules that span rows (ownership, ≤5 KPIs, …) |
| Strings | Trimmed. Limits: titles/names ≤200; short text ≤500 (transaction note limit); long text (notes, journal text, now/target/next) ≤10,000; chat message ≤4,000 |
| Numbers | Finite. Money ≥ 0 with at most 2 decimals; scores 1–10; mood/energy 1–5; minutes 0–1440; health values within DATABASE §8.5 ranges |
| Dates | Real calendar dates; ranges are checked so that `from ≤ to` and they span ≤ 366 days unless stated |
| Arrays | Bounded (e.g. `ids` ≤ 100, `leadDays` ≤ 5 values) |
| Files | CSV ≤ 4 MB (`text/csv`, UTF-8); planner JSON ≤ 1 MB; Life-Board JSON ≤ 1 MB; PLOS export ≤ 4 MB as uploaded (`.json` or gzip `.json.gz`; ≤ 40 MB unpacked); images (`image/jpeg`, `image/png`, `image/webp`) ≤ 5 MB for a vision and ≤ 10 MB for an attachment, and for attachments PDFs ≤ 10 MB (`application/pdf`), through signed upload only. The type is checked from the content, not just the extension |
| Enums | Must match DATABASE §3 |

---

## 5. Error conventions

| Code | HTTP | When | Client behaviour (DESIGN §10) |
|---|---|---|---|
| `UNAUTHENTICATED` | 401 | No, invalid or expired session / token / cron secret | Pages → `/login?reason=expired`; planner shows "Reconnect PLOS" |
| `FORBIDDEN` | 403 | Origin check failed; sign-up closed; token scope or origin mismatch; token revoked | Inline notice |
| `NOT_FOUND` | 404 | Missing or not owned | "This item doesn't exist or was deleted" |
| `VALIDATION_FAILED` | 422 | Input invalid (`fields` set) | Field errors + summary |
| `CONFLICT` | 409 | Unique clash, stale `expectedUpdatedAt`, idempotency body mismatch, active focus exists | "This changed elsewhere. Reload" or a specific message |
| `RATE_LIMITED` | 429 | Over a limit (§11); a `Retry-After` header is set | "Try again in N minutes" |
| `PAYLOAD_TOO_LARGE` | 413 | Over the size limits in §4 | Inline file error |
| `UNSUPPORTED_MEDIA_TYPE` | 415 | Wrong content type | Inline file error |
| `IMPORT_INVALID_FORMAT` | 422 | Unrecognised header row or JSON shape | "This isn't a Finance Clarity CSV export / Planner backup" |
| `IMPORT_INVALID_ROWS` | 422 | One or more rows invalid (details in the preview) | Error list in the wizard |
| `IMPORT_UNMAPPED` | 422 | Confirm attempted with unmapped categories | Mapping step |
| `IMPORT_EXPIRED` | 422 | Preview older than 24 h or already applied | "Upload the file again" |
| `IMPORT_SAMPLE_DATA` | 422 | Planner data still has `sampleData: true` | "This is the planner's sample data. Enter your own numbers first" |
| `AI_UNAVAILABLE` | 503 | Provider/gateway down | Rule-based fallback + "AI is paused" banner |
| `AI_TIMEOUT` | 504 | AI call timed out | Same |
| `AI_INVALID_OUTPUT` | 502 | Output failed validation twice | Same |
| `STORAGE_FAILED` | 502 | Signing or Storage error | Inline retry |
| `UPGRADE_REQUIRED` | 426 | The Android app's `X-PLOS-Client` version is missing, malformed or below the server's minimum (§8.4) | "Update required" screen (DESIGN §17.5); saved data stays readable |
| `UPDATE_UNAVAILABLE` | 502 | The update file's download link couldn't be fetched from GitHub (§10.7) | "Couldn't download the update. Try again" + "Open download page" |
| `INTERNAL` | 500 | Anything unexpected | Region error state + Retry |

**Rules:**
- `message` is always safe to show to the user. It never contains stack traces, SQL, provider responses, money amounts, health values, names or file contents.
- Validation messages say how to fix the problem ("Enter an amount above ₹0").
- **AI endpoints never fail the whole request when only the AI part fails.** They return `200` with the rule-based result and `"aiStatus": "FALLBACK"`. The `AI_*` codes are returned only by endpoints whose *only* purpose is AI output (chat, coach, re-plan).

---

## 6. Pagination, filtering and sorting

| Item | Rule |
|---|---|
| Style | Cursor pagination on every list that can grow without limit (tasks, transactions, imports, chat messages, memories, approvals, reviews, notifications) |
| Parameters | `?limit=` (default 50, max 100) and `?cursor=` (opaque; from `meta.nextCursor`) |
| End of list | `meta.nextCursor = null` |
| Ordering | Fixed per endpoint (stated below), always with `id` as the final tie-breaker so pages are stable. An optional `sort` parameter is accepted only where listed |
| Filters | Explicit query parameters per endpoint. No generic filter language. Unknown parameters → `422` |
| Small lists | Pillars, visions, habits, people, key dates, businesses, KPIs, categories, templates, push devices and tokens are returned whole, without pagination (bounded per user) |

---

## 7. Internal endpoints

All endpoints in this section need an **owner session** unless marked **Public**: the web app's cookie, or the Android app's bearer session (§2.1). `:id` values are always checked for ownership (§2.2). Request and response fields refer to DATABASE.md resources (§3.4).

### 7.1 Auth (Public, rate-limited §11)
| Method & path | Purpose | Request | Response |
|---|---|---|---|
| `POST /api/auth/sign-up` | Create the owner account (only while there are 0 users) | `{ email, password, firstName?, lastName? }` | `201 { user }` + session cookie; `403 FORBIDDEN` once an owner exists |
| `POST /api/auth/sign-in` | Start a session | `{ email, password, callbackUrl? }` | `200 { user, redirectTo }` + cookie. `redirectTo` is a **same-site path only** (no open redirect). Wrong credentials → `401` with a generic message |
| `POST /api/auth/sign-out` | End the current session | — | `200 { data: null }`, cookie cleared |
| `POST /api/auth/forgot` | Send a reset email | `{ email }` | Always `200 { data: null }` (no account discovery) |
| `POST /api/auth/reset` | Set a new password with a reset token | `{ token, password }` | `200 { user }` + a new session; all other sessions deleted. Bad/expired/used token → `422` |

### 7.2 Account and settings
| Method & path | Purpose | Request | Response |
|---|---|---|---|
| `GET /api/me` | Current user + settings | — | `{ user }` (profile, theme, quiet hours, `aiLearnFromJournal`, `secondIncomeTarget`, `workModeByWeekday`, `onboardedAt`) |
| `PATCH /api/me` | Update profile/settings | Any of the fields above (except `onboardedAt`) | `{ user }` |
| `POST /api/me/password` | Change password | `{ currentPassword, newPassword }` | `200`; other sessions deleted |
| `POST /api/onboarding/complete` | Mark onboarding done | — | `{ user }`. Sets `onboardedAt` the first time only; `/onboarding` can still be opened again later. Until it's set, the Board shows "Let's set up your board" |
| `GET /api/diagnostics` | Owner System health (ARCHITECTURE §14, IMPLEMENTATION-PLAN F10) | — | `{ checks: [{ key, status: "OK"\|"WARN"\|"OFF", at, count }], lastTickAt, lastBackupAt, jobFailures: [{ job, errorCode, at }], aiUsageThisMonth: { calls, tokensIn, tokensOut, costEstimate, costMeasured } }`. `checks` has one row per key, in this order: `finance_import` (last applied Finance Clarity CSV; WARN after 7 days), `planner_sync` (last planner sync or JSON import; WARN after 30 days, as the stale-snapshot nudge), `scheduler` (last tick; WARN after 30 minutes or with job failures in 7 days, `count` = failures), `backup` (WARN after 35 days or none; OFF until ticks run), `ai` (OFF when not configured; WARN when the last call in 24 hours failed, Settings model checks excluded), `email` (OFF without Resend), `approvals` and `memories` (`count` waiting; WARN when >0). OFF means not set up, not failed. Dates and counts only |
| `GET /api/ai/model` · `PUT` | AI model (F1) | PUT `{ model: "@provider/model" \| null }` | `{ model, defaultModel, activeModel, configured }`. `model` is the owner's choice (overrides `AI_MODEL` for their calls), `null` = the default. A new slug must look like a Portkey model-catalog slug and is saved only after a short test call (feature `model_check`) answers; otherwise `422` with `fields.model` and the previous choice stays. `AI_UNAVAILABLE` when no AI provider is set up. Counts toward the AI rate limit (§11) |
| `GET /api/ai-usage` | AI usage by feature | `?month=YYYY-MM` (default: this IST month) | `{ month, rows: [{ feature, calls, tokensIn, tokensOut, costEstimate, costMeasured }] }` (`costEstimate` in US$ as a string; `costMeasured: false` = no call reported a cost, so it isn't a real 0 and screens show "Not measured") |
| `GET /api/metrics` | Success metrics, Settings → System (PRD §16, IMPLEMENTATION-PLAN 14.8) | — | `{ window: { start, end, today, week, finished }, metrics: [{ key, status: "ON_TARGET"\|"BELOW"\|"NO_DATA"\|"OUTSIDE", value, total, weeks?: [{ week, start, value, complete }], missing? }] }`. The window is the 8 weeks (56 days) from the IST day the account was created; `week` is null once it's over. One row per PRD §16 metric, in its order: `board_days`, `checkins`, `reviews`, `ai_suggestions`, `tier1_undone`, `memories_approved`, `pillar_coverage`, `finance_totals`, `finance_reimport`, `business_kpis`, `workouts`, `key_date_reminders`, `board_speed`, `privacy`, `regressions`, `planning_days`, `planner_duplicates`. Day counts use 7-day weeks from the start day; reviews and KPIs use the calendar weeks whose Sunday is in the window; only finished weeks are judged. `missing` = names of pillars without an active goal or habit. `OUTSIDE` = measured outside the app (speed, privacy test, CI). Counts and dates only |

### 7.3 Board and pillars
| Method & path | Purpose | Request | Response |
|---|---|---|---|
| `GET /api/board` | The single aggregated Board request (PRD NFR) | `?date=YYYY-MM-DD` (default today IST) | `{ date, alerts: Nudge[≤5] + alertCount, dailyEntry, oneThingSuggestion, doNow: RankedItem[≤3], today: RankedItem[≤5], dayBlocks: TimeBlock[] (the whole day in time order, task blocks included), progress: { tasks: { done, total }, overdue, blocks: { done, total }, habits: { done, due, longestStreak }, habitWeek: [{ date, done, due }] (7 days, oldest first) }, approvals: { count, top: Approval[≤3] }, pillars: PillarCard[8], focus, visions, keyDates: UpcomingKeyDate[], aiStatus: "OK"\|"FALLBACK", secondIncome: { last30Days, target }, jobsStopped, backupOverdue }`. `backupOverdue` is true when the scheduler runs and no backup was recorded in 35 days (PRD §8.6). `secondIncome` feeds the Business pillar card (FR-BIZ-06). `jobsStopped` is true when ticks had been running but none has run for 30 minutes (the Board shows "Scheduled jobs aren't running"; a setup with no scheduler yet shows nothing). Reasons are the stored ones (AI-worded when available, never waited for); `aiStatus` is `FALLBACK` when the AI is off or the owner's latest ranking-wording call in the last day failed (the client then shows "AI is paused") |
| `GET /api/pillars` | All 8 pillars | — | `Pillar[]` (with `score`, `nowText`, `targetText`, `nextText`) |
| `GET /api/pillars/:key` | Pillar detail | `:key` = `PillarKey` | `{ pillar, scoreHistory: [{ weekStart, score }], signals: Signal[], goals, habits (+ streak), openTasks (≤20), memories (≤10) }` |
| `PATCH /api/pillars/:id` | Rename / icon / status text | `{ name?, icon?, nowText?, targetText?, nextText?, expectedUpdatedAt? }` | `Pillar` |
| `POST /api/pillars/reorder` | Change the order | `{ ids: string[8] }` | `Pillar[]` |
| `GET /api/nudges` | Open, unexpired nudges (the Board's "See all" alerts) | `?limit` (≤50; severity desc, then newest) | `Nudge[]` + `meta.total` |
| `POST /api/nudges/:id/dismiss` | Hide a nudge; its dedupe key isn't recreated. Repeat-safe | — | `Nudge` |
| `POST /api/nudges/:id/act` | The owner followed the nudge's link. Repeat-safe | — | `Nudge` |

**About me profile (PRD §7.21):**

| Method & path | Purpose | Request | Response |
|---|---|---|---|
| `GET /api/profile` | All sections with facts, plus life events | — | `{ sections: ProfileSection[], lifeEvents: LifeEvent[], aiStatus }` |
| `PATCH /api/profile/sections/:id` | Edit the summary or "My notes" | `{ summary?, ownerNotes?, expectedVersion }` | `ProfileSection`; `409` if the version moved on. A notes-only edit isn't stale when the only newer versions are AI summary rewrites. A summary the owner wrote or edited is never rewritten by the AI (FR-PRF-05) |
| `GET /api/profile/sections/:id/revisions` | History | — | `ProfileRevision[]` (newest first, ≤50) |
| `POST /api/profile/sections/:id/revisions/:revisionId/restore` | Undo to an earlier version (a new revision) | — | `ProfileSection` |
| `POST /api/profile/refresh` | "Refresh profile" (FR-PRF-03) | — | `202 { aiStatus }`. With the AI on (`OK`), the sections whose inputs changed are rewritten after the response; `FALLBACK`: only the facts refresh. Shares the AI rate limit (§11) |
| `GET /api/life-events` · `POST` · `PATCH/DELETE /api/life-events/:id` | Life events (FR-PRF-06) | `{ date, title, kind, pillarId?, notes? }`; PATCH adds `expectedUpdatedAt?` (§3.5) | `LifeEvent` (with `updatedAt`) |

- `ProfileSection` = `{ id, key, pillarKey, title, facts: [{ code, text, link? }], summary, summaryAuthor, summaryUpdatedAt, ownerNotes, version }`
**Derived shapes:**
- `RankedItem` = `{ candidateKey, kind, refId, title, pillarKey, reason, firstStep, effortMin, reasonSource: "RULE"|"AI", dueDate?, linkUrl, why: [{ factor: "urgency"|"importance"|"neglect"|"time_fit"|"effort"|"feedback", text, effect: "up"|"down"|"neutral" }], aiBadge? }`. `why` (F8) explains the rule-based score in plain words; it's computed with the ranking, never by the AI, and is empty for rankings stored before F8 until they're recomputed. `ruleReason` is added to an item the AI worded: the rule's own reason, which the wording is kept for only while it, the title and the due date stay the same
- `PillarCard` = `{ key, name, icon, score, scoreDelta, headlineSignal, nextText }`
- `Signal` = `{ code, text, severity, link }`
- `Nudge` = `{ id, kind, pillarId, severity, source, title, body, linkUrl, entityType, entityId, dismissedAt, actedAt, expiresAt, createdAt }`

### 7.4 Focus, visions and uploads
| Method & path | Purpose | Request | Response |
|---|---|---|---|
| `GET /api/focus` | Active focus | — | `Focus \| null` with `dayNumber` |
| `POST /api/focus` | Start a 90-day focus | `{ text, why?, startDate }` | `201 Focus`; `409` if one is active (close it first) |
| `PATCH /api/focus/:id` | Edit / complete / abandon | `{ text?, why?, status? }` | `Focus` |
| `GET /api/visions` | Vision board | — | `Vision[]` (with signed `imageUrl`) |
| `POST /api/visions` | Add a vision | `{ title, icon?, imagePath?, targetDate? }` | `201 Vision` |
| `PATCH /api/visions/:id` · `DELETE /api/visions/:id` | Edit / remove (deleting also removes the image) | Partial fields + `expectedUpdatedAt?` (§3.5) | `Vision` / `null` |
| `POST /api/visions/reorder` | Change the order | `{ ids }` | `Vision[]` |
| `POST /api/uploads/sign` | Get a signed upload URL | `{ kind: "VISION_IMAGE"\|"ATTACHMENT", contentType, sizeBytes }` | `{ uploadUrl, path, expiresAt }` (60 s). The client `PUT`s the file straight to `uploadUrl` with its `Content-Type`, then sends `path` in `POST/PATCH /visions` (`<userId>/vision/…`) or `POST /attachments` (`<userId>/files/…`, §7.6c) |

**Implementation notes (6.7):**
- `Focus` adds `endDate` (start + 89 days), `dayNumber` (1–90; 0 if the start is in the future) and `ended` (day 90 has passed). Reopening a closed focus while another is active is also a `409`.
- `imagePath` must be the caller's own `<userId>/vision/…` path from `POST /api/uploads/sign`. Before saving, the server checks the object exists (`422` with `fields.imagePath` if not) and sniffs its first bytes: anything other than JPEG, PNG or WebP is deleted and refused with `415`. Replacing or clearing an image deletes the old one.
- `POST /api/uploads/sign` refuses other content types with `415` and files over the limit with `413` (a vision picture 5 MB; an `ATTACHMENT`, picture or PDF, 10 MB); limited to 60 per hour per user (§11). Without Storage settings it returns `502 STORAGE_FAILED`.
- `archived: true` in `PATCH /api/visions/:id` hides a vision from the board; `GET` lists unarchived visions only.
### 7.5 Tasks and ranking feedback
| Method & path | Purpose | Request | Response |
|---|---|---|---|
| `GET /api/tasks` | Task views | `?view=TODAY\|WEEK\|OVERDUE\|INBOX\|ALL\|DONE&pillarId&projectId&goalId&businessId&source&cursor&limit` (default `TODAY`). Order: DONE by `completedAt` desc; others by due date (no date last), then priority, then `sortOrder` | `Task[]` + `meta.nextCursor`; each task has `isOverdue`, `aiBadge` (`{ actionId, undoUntil }` or null), `subtaskCounts` (`{ done, total }`), `project` (`{ id, title }` or null) |
| `POST /api/tasks` | Create | `{ title, notes?, priority?, dueDate?, plannedFor?, estimateMin?, repeatRule?, pillarId?, projectId?, goalId?, businessId?, personId? }` | `201 Task` |
| `GET /api/tasks/:id` | Detail | — | `Task` + `subtasks` |
| `PATCH /api/tasks/:id` | Edit | Partial create fields + `sortOrder?`, `expectedUpdatedAt?` (§3.5) | `Task` |
| `DELETE /api/tasks/:id` | Delete | — | `null` |
| `POST /api/tasks/:id/complete` | Done (completes a linked time block; creates the next repeat) | — | `{ task, nextTask: Task \| null }` |
| `POST /api/tasks/:id/uncomplete` | Undo done | — | `Task` |
| `POST /api/tasks/reorder` | Reorder within a view | `{ ids }` | `{ data: null }` |
| `POST /api/tasks/:id/subtasks` · `PATCH /api/subtasks/:id` · `DELETE /api/subtasks/:id` | Subtasks | `{ title, completed?, sortOrder? }` | `Subtask` / `null` |
| `POST /api/ranking/feedback` | Snooze / not relevant (Board) | `{ candidateKey, kind: "SNOOZE"\|"NOT_RELEVANT", untilDate? }` (`untilDate` required for SNOOZE) | `201 { id }`; Board re-ranks |
| `DELETE /api/ranking/feedback/:id` | Undo snooze / not relevant | — | `null` |

**View rules** (open = not completed; days are IST; a plan for a past day has lapsed):

| View | Tasks |
|---|---|
| `TODAY` | Open, and due today or earlier, or planned for today |
| `WEEK` | Open, and due or planned within today + 6 days |
| `OVERDUE` | Open, due before today |
| `INBOX` | Open, no due date, no project, and not planned for today or later |
| `ALL` | Every open task |
| `DONE` | Completed |

Completing a repeating task creates the next one from the task's own date, skipping past dates (a long-overdue daily task's next one is tomorrow). A monthly or yearly task keeps the day of the month the owner gave it, clamped only in shorter months (31 Jan → 28 Feb → 31 Mar); changing its due date or repeat rule sets a new day. Completing twice, or again after "uncomplete", doesn't create a second repeat.

### 7.6 Projects, goals, habits and inbox
| Method & path | Purpose | Request | Response |
|---|---|---|---|
| `GET /api/projects` | List | `?stage&pillarId&businessId` (ordered FOCUS, LIVE, IDEA, PARKED, ARCHIVED, then by `updatedAt` desc) | `Project[]` (each with derived `taskCounts: { open, done }`) + `meta.focusCount` |
| `POST /api/projects` · `GET/PATCH/DELETE /api/projects/:id` | CRUD. `DELETE` keeps the tasks, without a project | `{ title, description?, notes?, type?, stage?, pillarId?, businessId?, milestones?, emoji? }`; PATCH adds `expectedUpdatedAt?` (§3.5) | `Project` (detail adds open `tasks` ≤50) |
| `GET /api/goals` | List | `?pillarId&includeArchived=false` | `Goal[]` with `status: ON_TRACK\|AT_RISK\|OFF_TRACK\|null`, `progress` |
| `POST /api/goals` · `GET/PATCH/DELETE /api/goals/:id` | CRUD (`archived: true` in PATCH archives the goal; `completed: true` completes it) | `{ title, description?, pillarId?, horizon?, targetDate?, measure, unit?, targetValue?, currentValue?, startValue?, progress?, plannerGoalKey?, businessKpiId?, habitId?, healthMetric?, criteria?, archived?, completed? }`; PATCH adds `expectedUpdatedAt?` (§3.5). `criteria` (create only, F7) is up to 20 strings of 1–200 characters that become open criteria; `milestones` is no longer accepted. The reference must match `measure`. A `MANUAL` goal with a `startValue` above its `targetValue` counts the way down (e.g. 80 to 70 kg); otherwise progress is `currentValue` out of `targetValue`. A `HEALTH_METRIC` goal (`healthMetric`, `targetValue` required) uses the latest weight or the 7-day average of the other metrics; its starting value is kept, so a goal below the start (e.g. weight) counts the way down. Set before anything was logged, it stays at 0% and starts from the metric's first check-in. A `PLANNER_GOAL` goal takes its current and target amounts from the latest planner snapshot (`404` if the key isn't in it). A `BUSINESS_KPI` goal takes its current value from the KPI's latest week and its target from `targetValue`, or else the KPI's target; deleting the KPI or its business (or a streak goal's habit) turns the goal `MANUAL` with the progress last calculated | `Goal` (adds `businessKpiId`; `criteria: [{ id, text, metAt }]` in order) |
| `POST /api/goals/:id/criteria` | Add a "done when" criterion (FR-GOL-03, F7) | `{ text }` (1–200 characters; at most 20 per goal, else `422` on `text`) | `201 { id, text, metAt }` |
| `POST /api/goals/:id/plan` | AI goal planner (FR-GOL-04, R2a) | — | `{ proposals: Approval[], aiStatus }`. Proposals are `ai_actions` with source `GOAL_PLAN` (source id = the goal), all waiting for approval: `goal_criterion.create` `{ goalId, title }`; `task.create` with `goalId`, `repeatRule` (`DAILY`\|`WEEKLY`), first `dueDate` and `estimateMin` (repeating) or a `dueDate` (milestone); `habit.create` (below). Asking again expires the undecided ones. `409` for a completed or archived goal. Without the AI: one weekly "check progress" task (`aiStatus: FALLBACK`). Approving an AI-proposed `goal.create` also plans the new goal after the response |
| `PATCH /api/goal-criteria/:id` · `DELETE /api/goal-criteria/:id` | Edit, tick (`met: true`) or untick, delete | `{ text?, met? }` | `{ id, text, metAt }` / `null` |
| `GET /api/habits` | Habits with streaks | `?includeArchived=false` | `Habit[]` + `streak`, `doneToday`, `dueToday` (false on days the habit's weekdays or work modes don't cover; streaks skip those days). A day's own work mode (`PUT /api/planning/days/:date/work-mode`) wins over the weekday's usual one |
| `POST /api/habits` · `PATCH/DELETE /api/habits/:id` | CRUD (`DELETE` removes the history; `archived: true` keeps it) | `{ title, description?, pillarId?, workModes?, ritualType?, daysOfWeek? (ISO 1–7, each once; [] = every day), timeMin? (0–1439 or null), sortOrder?, archived? }` (FR-HAB-02); PATCH adds `expectedUpdatedAt?` (§3.5) | `Habit` (with `daysOfWeek`, `timeMin`) |
| `GET /api/habits/logs` | Logs for a range | `?from&to` (≤ 92 days) | `[{ habitId, date }]` |
| `PUT /api/habits/:id/logs/:date` · `DELETE …` | Mark done / undone (repeat-safe; no future days) | `{ note? }` | `HabitLog` / `null` |
| `GET /api/inbox` | Inbox | `?state=NEW\|PARKED&cursor&limit` (`createdAt` desc) | `InboxItem[]`; `content` is at most the first 500 characters, with `truncated: true` when there is more. Every `InboxItem` answer has `attachmentCount` |
| `GET /api/inbox/:id` | One item with all of its text and its files | — | `InboxItem` + `attachments: [{ id, name, contentType, sizeBytes }]` (oldest first) |
| `POST /api/inbox` · `PATCH/DELETE /api/inbox/:id` | Capture / park / edit / delete (deleting also removes its files, withdraws the suggestions still waiting from it and empties the words of its AI actions, §7.16) | `{ content }` / `{ content?, state? }`. `content` ≤ 100,000 characters; multi-line or over 500 is kept exactly, a shorter single line is trimmed | `InboxItem` (preview, as in the list) |
| `POST /api/inbox/import` | Add a batch of notes read from exported files (V2 §9.1) | `{ items: string[] }` (1–50, each as for capture, ≤ 1,000,000 characters together) | `{ added, skipped }`. Added as `PARKED`; a text already in the inbox is skipped |
| `POST /api/inbox/:id/sort` | Ask the AI to sort one part of the note into suggestions (V2 §9.1) | `{ part? }` (from 1, default 1) | `{ suggestions, part, parts, more }`. A note over 20,000 characters has several parts, cut at a blank line, else a line end, else a space; ask for them one at a time (`422` on `part` past the last). `suggestions` is everything from the note still waiting: `[{ id, kind: "ACTION"\|"MEMORY", type, title, needsReview, noteKind? }]` (`noteKind`: `NOTE`\|`DECISION`, on `note.create` only). `needsReview` (FR-INB-06) is `true` for money, health and people proposals, for any proposal whose text the risk rules find sensitive, and for memories that aren't `NORMAL`: "Accept all" leaves these waiting. All wait for approval (source `INBOX`); the note is unchanged. Part 1 replaces the note's undecided actions, later parts add to them, and nothing already decided (or, after part 1, waiting) is suggested again. Up to 40 tasks, 20 ideas, 20 people, 20 memories, 10 notes and 10 decisions per part; `more` is `true` when one of those lists was full. A bad item is left out. A decision's `options`, `reasoning` and `expected` keep only the lines that are in the note, word for word (case, punctuation and spacing aside). `503 AI_UNAVAILABLE` or `504 AI_TIMEOUT` when the AI can't be reached, `502 AI_INVALID_OUTPUT` when its answer is unusable twice. Each part counts towards the AI rate limit (§11). `409` for an item already sorted into something, and for one that a Library item with "Don't use with AI" was made from (FR-LIB-05): its text isn't sent to the AI |
| `GET /api/inbox/:id/sort` | Suggestions from the note still waiting | — | `suggestions`, as above |
| `POST /api/inbox/:id/convert` | Convert to a task, project or Library item | `{ to: "TASK"\|"PROJECT"\|"NOTE", fields: <create body of the target> }` | `{ inboxItem, created: Task \| Project \| Note }`. `409` for an item over 500 characters or with files, except to `NOTE`, where its files move to the new note in the same transaction (all or nothing) |

### 7.6a Search
| Method & path | Purpose | Request | Response |
|---|---|---|---|
| `GET /api/search` | One text search across the owner's records (FR-SRC-01/02) | `?q` (2–100 characters) | `[{ type, id, title, excerpt, href, pillarKey, group, mark }]`, `meta: { partial }` |

- **Kinds**, in the order they are returned, with `group` (the heading) and the fields searched. Up to 5 per kind, newest first:

  | `type` | `group` | Searched | `href` |
  |---|---|---|---|
  | `task` | Tasks | title, notes | `/tasks?item=<id>` |
  | `project` | Projects | title, description, notes | `/projects/<id>` |
  | `goal` | Goals | title, description | `/goals?item=<id>` |
  | `habit` | Habits | title, description | `/habits` |
  | `inbox` | Inbox | content (not converted items) | `/inbox?item=<id>` |
  | `note` | Library | title, body, url, options, reasoning, expected | `/library?item=<id>` |
  | `file` | Files | name and the text read from it (`id` = the file) | `/library?item=<noteId>` or `/inbox?item=<inboxItemId>` |
  | `journal` | Journal | journal text, One Thing, did, off track (one result per day, `id` = the date) | `/journal?item=<date>` |
  | `person` | People | name, relationship, city, notes | `/relations/<id>` |
  | `key_date` | Key dates | title | `/relations/<personId>`, else `/relations` |
  | `business` | Businesses | name | `/businesses/<id>` |
  | `learning` | Learning | title, provider, notes, url | `/learning` |
  | `review` | Reviews | one pillar's summary, now, target, next (one result per review) | `/reviews/<id>` |
  | `vision` | Vision board | title | `/board` |
  | `focus` | Focus | text, why | `/board` |
  | `life_event` | Life events | title, notes | `/profile` |
  | `memory` | Memories | content (`ACTIVE` only) | `/settings/memory` |
  | `medicine` | Medicines | name, dose, notes | `/health` |
  | `checkup` | Check-ups | type, notes | `/health` |
  | `transaction` | Transactions | note, category name | `/finance?tab=transactions&month=<YYYY-MM>` |
  | `chat` | Chats | message text (one result per chat, `id` = the chat) | `/chat?s=<id>` |

- A reader treats `type` as a plain string: kinds may be added.
- Every word of `q` must appear in the record (for a review or a chat, in one pillar's answers or one message). Capitals don't matter; common English words are ignored; a Hindi or Marathi word is matched whole, with its vowel signs.
- `mark` is `null`, or why the record is no longer current: `Done`, `Completed`, `Archived`, `Abandoned` or `Stopped`. Show it as it is.
- A transaction result carries its note, category and date, **never an amount**.
- If one kind can't be searched the others are still returned, with `meta.partial: true`. If none can be, the request fails (`500 INTERNAL`).

### 7.6b Library
| Method & path | Purpose | Request | Response |
|---|---|---|---|
| `GET /api/notes` | List, newest change first (FR-LIB-01) | `?kind=NOTE\|DECISION\|RESOURCE&q&cursor&limit` | `{ items: Note[], nextCursor }`. `body` holds at most 300 characters, with `truncated`. Each word of `q` is found in the item or in the text of its files |
| `POST /api/notes` · `GET/PATCH/DELETE /api/notes/:id` | CRUD | `{ kind?, title, body?, url?, pillarId?, options?, reasoning?, expected?, reviewOn?, useWithAi? }`; PATCH adds `expectedUpdatedAt?` (§3.5). `options`, `reasoning`, `expected` and `reviewOn` are kept for decisions only, as are `outcome` and `reviewedAt`, which only a review writes | `Note`, with `outcome` and `reviewedAt` (`null` until reviewed). `POST` (and "To Library", `POST /api/inbox/:id/convert`) answers with a preview: `body`, `options`, `reasoning` and `expected` hold at most 300 characters, and `truncated` says something was cut, so the answer is small enough to be replayed (§3.6). Lists cut `outcome` too. `GET /:id` has all of it. Every `Note` has `attachmentCount`; `GET` and `PATCH /:id` add `attachments: [{ id, name, contentType, sizeBytes }]` (oldest first). `DELETE` also removes the files, the Inbox item it was filed from with "To Library", its review reminder, and the words of the AI action that made it (C-07) |
| `POST /api/notes/:id/review` | "Review it" on a decision (FR-LIB-02) | `{ outcome (1–10,000), sameAgain: "YES"\|"NO"\|"PARTLY", reviewOn?: a day after today \| null, expectedUpdatedAt? }` | `Note` as a preview (as `POST`). `outcome` gains an entry at the top: `Reviewed YYYY-MM-DD`, `Same again: Yes\|No\|Partly`, then the text; past 100,000 characters the oldest entries are left out. Without `reviewOn`, a date already reached stays and one still ahead is cleared. `409` for another kind of item, or a version that changed; `404` for another owner's id |

A decision is **due** when `reviewOn` is today or earlier (IST) and no review was made on or after that date. While it is, the hourly nudges include one of kind `decision_review` (`linkUrl: /library?item=<id>`); a review, a change to the item or deleting it updates that nudge at once.

### 7.6c Files on Inbox and Library items
Photos and PDFs (FR-ATT-01..04). The client signs an upload (`POST /api/uploads/sign` with `kind: "ATTACHMENT"`, §7.4), `PUT`s the file to the `uploadUrl` with its `Content-Type`, then attaches it.

| Method & path | Purpose | Request | Response |
|---|---|---|---|
| `POST /api/attachments` | Keep an uploaded file with an item | `{ path, name, inboxItemId }` or `{ path, name, noteId }` (exactly one; `name` 1–200 characters, trimmed) | `201 Attachment` |
| `GET /api/attachments/:id` | One file with its text (FR-ATT-07) | — | `Attachment` + `{ text, updatedAt }` (`text` null when there is none) |
| `PATCH /api/attachments/:id` | Correct the text | `{ text, expectedUpdatedAt? }` (§3.5; ≤200,000 characters, trimmed; empty removes it) | `Attachment` + `updatedAt`, without the text. `textSource` becomes null. `409` for a file not read yet |
| `POST /api/attachments/:id/read-text` | The owner asks the AI to read a picture (FR-ATT-06) | — | `Attachment` + `updatedAt`, without the text. `409` for a PDF, a picture already read, or an item with "Don't use with AI" (or an Inbox item a private Library item was made from). `503 AI_UNAVAILABLE`, `504 AI_TIMEOUT` or `502 AI_INVALID_OUTPUT` when the AI can't read it; `502 STORAGE_FAILED` when the file can't be fetched. Counts toward the AI rate limit (§11) |
| `GET /api/attachments/:id/url` | A fresh link to open it | — | `{ url }`, signed for 1 hour. The browser shows a PDF or picture; Storage can't give it the file's name without making it a download |
| `DELETE /api/attachments/:id` | Remove it | — | `null`. The record first, then the file; if Storage fails, the daily clean-up removes it later |

`Attachment` is `{ id, name, contentType, sizeBytes, textStatus, textSource, textPartial, hasText, canReadText }`, also in the `attachments` of `GET /api/inbox/:id` and `/api/notes/:id` (never the text there). `textStatus`: `NONE`, `DONE` or `FAILED`; `textSource`: `PDF`, `AI` or null (not read, or corrected); `textPartial`: only the first 50 pages were read; `canReadText`: a picture without text that may go to the AI.

A PDF's text is read after the attach reply (no AI; at most 50 pages and 200,000 characters, cut with a note). If that work is lost, the daily upkeep reads it; after 3 tries, or for a broken or locked file, it is `FAILED`. A scanned PDF is `DONE` with no text.

`POST /api/attachments` checks that `path` is the caller's own signed `<userId>/files/<uuid>` and the item is theirs (else `404`, and nothing is stored), that the item isn't already sorted and the file isn't already attached (`409`), that the file was uploaded (`422` on `path`), its type from the first bytes (`415`), its size (`413`: 10 MB) and the limits (`422` on `path`: 10 files per item, 500 MB in total; checked one attach at a time). A file refused with `413`, `415` or a limit is deleted, so a retry starts again from signing. Without Storage settings: `502 STORAGE_FAILED`.

### 7.6d Related items
| Method & path | Purpose | Request | Response |
|---|---|---|---|
| `GET /api/links` | What is related to one record (FR-LNK-02) | `?type&id` | `[{ id, type, itemId, title, group, href, mark, derived }]` |
| `POST /api/links` | Link two records (FR-LNK-01) | `{ fromType, fromId, toType, toId }` | `201`, the link as the `from` record sees it (the `to` item) |
| `DELETE /api/links/:id` | Unlink; both records stay | — | `null`; `404` for an unknown or another owner's link |

- `type`: `task`, `project`, `goal`, `person`, `business`, `note`, `journal` (`id` = the day `YYYY-MM-DD`) or `inbox`. A reader treats `type` in answers as a plain string: kinds may be added.
- **Ownership:** every record named is looked up with the owner, else `404`. A record can't be linked to itself (`422`).
- **One link per pair:** adding a pair that is already linked, from either side, answers with the existing link (`201`, same `id`).
- `GET` returns the stored links, newest first, then relations stored elsewhere with `derived: true` and `id: null` (no remove): a task's project, goal and person, seen from both ends (for a project, goal or person at most 50 tasks, open ones first), and what came from an Inbox item (turned into it, or accepted from "Sort with AI"), seen from both ends. An item that is both is returned once, as derived.
- `title`, `group`, `href` and `mark` are as in search (§7.6a); an Inbox item's title is its first line, a journal day's is its date.
- Deleting a record removes its links (also when an AI action is undone).

### 7.7 Daily entries and journal
| Method & path | Purpose | Request | Response |
|---|---|---|---|
| `GET /api/daily-entries` | Recent-days strip | `?from&to` (≤ 31 days) | `DailyEntry[]` (summary fields) |
| `GET /api/daily-entries/:date` | One day | — | `DailyEntry \| null` |
| `PUT /api/daily-entries/:date` | Autosave (creates the row on first save) | `{ oneThing?, oneThingDone?, did?, offTrack?, mood?, energy?, expectedUpdatedAt? }` | `DailyEntry` |
| `GET /api/journal/:date` · `PUT /api/journal/:date` | Rich-text journal | `{ contentJson, expectedUpdatedAt? }` (Tiptap JSON, ≤ 200 KB) | `Journal` |

Saving a journal entry triggers memory extraction in the background **only** when `aiLearnFromJournal` is on (built with the AI phase, Phase 10).

Both `PUT`s refuse future days (`422`). `content_text` is always derived on the server from the Tiptap JSON; the client never sends it.

### 7.8 Planning
| Method & path | Purpose | Request | Response |
|---|---|---|---|
| `GET /api/planning/days/:date` | Day plan; creates blocks from the template **once** (FR-PLN-03) | — | `{ date, workMode, blocks: TimeBlock[] (with overlap flags), unscheduledTasks: Task[≤20] }` |
| `PUT /api/planning/days/:date/work-mode` | Override today's work mode | `{ workMode }` | Day plan (blocks are re-created only if none have been edited; otherwise `409` with "Reset the day first") |
| `POST /api/planning/days/:date/reset` | Re-create the day from its template | — | Day plan |
| `POST /api/planning/days/:date/blocks` | Add a block | `{ startMin, endMin, title, kind, movable?, locked?, taskId?, habitId?, projectId?, notes? }` | `201 TimeBlock` |
| `PATCH /api/planning/blocks/:id` · `DELETE …` | Move / resize / edit / delete | Partial block fields, `done?`; PATCH adds `expectedUpdatedAt?` (§3.5; dragging, moving by 15 minutes and ticking don't send it) | `TimeBlock` (with `updatedAt`) / `null` |
| `POST /api/planning/blocks/:id/complete` | Done (also completes a linked task) | — | `TimeBlock` |
| `POST /api/planning/days/:date/schedule-task` | Put a task in a slot | `{ taskId, startMin, endMin }` | `201 TimeBlock` |
| `POST /api/planning/days/:date/replan` | AI re-plan proposal | `{ scope: "DAY" }` | `{ proposalId, changes: [{ type: "move"\|"place", changeId, blockId (move), taskId (place), before (move, else null), after, startMin, endMin, containerId, reason }], unplaced, aiStatus: "OK"\|"FALLBACK" }`. `409` if unresolved overlaps exist. Only movable, unlocked, not-done blocks that haven't started are moved; tasks are placed in free time with their own length. Everything stays within waking hours (first block or end of quiet hours → start of quiet hours) and follows the fill's placement rules; tasks the AI leaves out are added by the rule-based fill (`changeId` `c…`). AI down → `aiStatus: "FALLBACK"` with the rule-based fill proposal |
| `POST /api/planning/days/:date/fill` | Rule-based fill of free time with Today tasks | `{ tasks?: [{ taskId, minutes? }] }` (default: the Today view in order; `minutes` defaults to the estimate, else 5) | Same proposal shape + `unplaced: taskId[]` (stored as an `ai_actions` row of type `planning.fill`). Each task goes where it belongs (PRD FR-PLN-06): its own kind of block first, the part of the day its title names, personal tasks outside work and focus blocks; else the earliest free time |
| `GET /api/planning/days/:date/start` | "Plan your day" data (FR-PLN-10) | — | `{ date, started, skipped, workMode, brief: { firstFixed, overdueCount, habitsDue, keyDatesToday, nudges[≤3], summary }, oneThing, oneThingSuggestion, candidates: Task[≤20] }`. `summary` is the AI-written brief or `null`; when today's is missing it's written after the response |
| `POST /api/planning/days/:date/start` | Finish or skip "Plan your day" | `{ oneThing?, skip? }` | `{ started: true, skipped }`; sets `day_started_at` (idempotent) |
| `POST /api/planning/proposals/:proposalId/apply` | Apply the selected changes | `{ changeIds: string[] }` | Day plan; the proposal is set to APPROVED (or REJECTED if `changeIds` is empty). The same `changeIds` again → the same answer, nothing applied twice; other ones once decided → `409` |
| `GET /api/planning/templates` | Template blocks | `?workMode` | `TemplateBlock[]` |
| `POST /api/planning/templates/:workMode/blocks` · `PATCH/DELETE /api/planning/template-blocks/:id` | Edit the routine | Block fields (`startMin`, `endMin`, `title`, `kind`, `movable`, `locked`, `habitId?`, `projectId?`); PATCH adds `expectedUpdatedAt?` (§3.5) | `TemplateBlock` (with `updatedAt`) |
| `POST /api/planning/templates/suggest` | AI routine designer (FR-PLN-11, R2a) | — | `{ proposals: Approval[≤6], aiStatus }`. Proposals are `ai_actions` of type `routine.block` (`{ op: "add"\|"move", workMode, blockId? (move), title, kind, startMin, endMin, habitId? }`, source `ROUTINE`), always waiting for approval. Changes that clash with the routine or with each other are dropped; approving re-checks against the routine as it is then (`409` with the clash in plain words). Never deletes. Asking again expires the undecided ones. Without the AI: blocks for habits that have a time but no block (`aiStatus: FALLBACK`) |

**Planning rules:**
- Overlap flags ignore a task block that sits fully inside an unlinked, not-done `DEEP_WORK`, `LEARNING`, `ADMIN` or `FLEX` block (a "container"); the response marks it with `containerId`.
- Planning proposals (`planning.fill`, `planning.replan`) are reviewed inline on Planning and "Plan your day", so they don't appear in `GET /api/approvals`; they expire at the end of their day. `apply` re-checks each selected change and skips ones that are no longer valid (`skipped: changeId[]`).
- `PUT …/work-mode` re-creates the blocks only while `plan_edited_at` is empty.
- `aiStatus` is `RULES` for `fill`, and `OK` (or `FALLBACK` when the AI is down) for `replan`. Fill places tasks from the current time on today, and proposes nothing for past days (`proposalId: null`). `apply` moves a block only if it is still where the proposal found it.

### 7.9 Reviews
| Method & path | Purpose | Request | Response |
|---|---|---|---|
| `GET /api/reviews` | History | `?cursor&limit` (`weekStart` desc) | `Review[]` (summary) |
| `POST /api/reviews` | Start this week's review (or return the existing draft) | `{ weekStart }` | `201/200 Review` with `weekStats` (rule-based numbers per pillar). The AI draft is generated in the background if missing; `aiDraftStatus: PENDING\|READY\|FAILED` |
| `GET /api/reviews/:id` | Review + pillars + AI draft + proposed tasks (`ai_actions`) | — | `Review` |
| `POST /api/reviews/:id/draft` | Regenerate the AI draft | — | `202 { aiDraftStatus: "PENDING" }` |
| `PUT /api/reviews/:id/pillars/:pillarId` | Save one pillar step | `{ score?, nowText?, targetText?, nextText?, summary?, expectedUpdatedAt? }` | `ReviewPillar` |
| `PATCH /api/reviews/:id` | Next week's focus pillars | `{ focusPillars: PillarKey[] }` | `Review` |
| `POST /api/reviews/:id/finalise` | Finalise (copies scores, and the status text changed in the review, to `pillars`; text edited on the pillar since the review started stays) | — | `Review` (status FINAL); `409` if already final |

- **Weeks:** `weekStart` is a Monday (IST) no later than this week's. The Reviews page offers the current week from Friday to Sunday and the week just ended from Monday to Thursday.
- **`Review`** = `{ id, weekStart, weekEnd, status, focusPillars, finalisedAt, averageScore, aiDraftStatus, aiDraft: { generatedAt, pillars: [{ pillarKey, summary, next }] } | null, pillars: ReviewPillar[], weekStats, proposals }`. `weekStats` = `{ weekStart, weekEnd, through, overall: { tasksDone, tasksSlipped, habitsDone, habitsDue, oneThingSet, oneThingDone, journalDays }, pillars: [{ pillarId, pillarKey, tasksDone, tasksSlipped, habitsDone, habitsDue, metrics: [{ key, label, value, kind: count\|percent\|money }], doneTitles, slippedTitles, sources: [{ label, href }] }] }`; it is frozen when the review is finalised. `proposals` are the review's `task.create` actions (`Approval` + `status`), decided through §7.16.
- **AI off:** `aiDraftStatus` is `FAILED` at once and the review works on its numbers alone (FR-REV-05). `POST /draft` returns `FAILED` instead of `PENDING` in that case.
- **After finalising,** a pillar step, focus or draft change returns `409`. A stale `expectedUpdatedAt` returns `409` too.

---

### 7.10 Finance (read and configure; no manual transactions, PRD D4)
| Method & path | Purpose | Request | Response |
|---|---|---|---|
| `GET /api/finance/overview` | Overview tab | `?month=YYYY-MM` (default the current month) | `{ month, freshness: { lastCsvImportAt, lastPlannerSnapshotAt }, netWorth, liquidAssets, monthSpend, monthIncome, monthPlanned, emergencyFund: { current, target }, savingsCorrections: { increase, spent, transfer }, budgets: BudgetLine[], goalFunding: GoalFunding[], loans: LoanSummary[] }`. Planner-based values are `null` before the first snapshot. `monthPlanned` = the planner's outflow lines. All totals are net (owner decision, 22 Dec 2026): an income row in a spending category is a refund and lowers that spending, and an expense row in an income category lowers that income, so a total can be negative; `monthContributions` are less withdrawals. **Emergency fund** (owner decision, 9 Dec 2026): current = holdings whose category starts with "Cash & deposits"; target = 6 × the planner's monthly expenses. **GoalFunding** = `{ goalKey, name, target, saved, monthlyNeeded (the planner goal's monthly SIP, owner decision), monthContributions, behind }` |
| `GET /api/finance/transactions` | Transactions (read-only) | `?from&to&categoryId&class&businessId&paymentMethod&direction&cursor&limit` (`occurredOn` desc, then `id`) | `Transaction[]` + cursor; each row has `businessId` (from its `#biz-<slug>` tag) |
| `GET /api/finance/budgets` | Budget vs actual per planned line | `?month=YYYY-MM` | `[{ planLineKey, name, section: "INFLOW" \| "OUTFLOW", group, planned, actual, difference, categoryIds }]`. Actual = that month's rows in the line's categories, in the line's direction; card bill payments and savings corrections are left out (FR-FIN-04) |
| `GET /api/finance/net-worth` | Trend across snapshots | `?from&to` | `[{ takenAt, totalAssets, totalLiabilities, netWorth, liquidAssets }]` |
| `GET /api/finance/holdings` | Latest snapshot details | — | `{ snapshot: { id, takenAt }, holdings, assets, liabilities, inflows, outflows, goals }` |
| `GET /api/finance/loans` | Loan view | — | `[{ liabilityKey, name, outstanding, emi \| null, annualRatePct \| null, monthsLeft \| null }]` |
| `PUT /api/finance/loans/:liabilityKey/terms` · `DELETE …` | Enter EMI/rate (FR-FIN-10) | `{ emi, annualRatePct? }` | Loan row |
| `POST /api/finance/loans/:liabilityKey/prepay-preview` | Prepayment what-if (calculated, nothing saved) | `{ amount }` | `{ newEndDate, monthsSaved, interestSaved \| null }` |
| `GET /api/finance/categories` · `POST` · `PATCH /:id` | Categories (a class change re-classifies rows with `classSource = CATEGORY`) | `{ name, class, planLineKey?, plannerGoalKey?, archived? }` | `Category` (PATCH returns `reclassifiedCount`) |
| `GET /api/finance/aliases` · `POST` · `DELETE /:id` | Source-name mappings | `{ sourceName, categoryId }` (POST updates an existing alias for that name) | `Alias` |
| `GET /api/finance/note-rules` · `POST` · `PATCH/DELETE /:id` | v1 note rules | `{ pattern, class, categoryId?, priority? }` | `NoteRule` |

### 7.11 Imports (Finance Clarity CSV, planner file, Life-Board, PLOS restore)
All imports follow **preview → (map) → confirm** and are all-or-nothing (ARCHITECTURE §5.3). Previews expire after 24 h.

| Method & path | Purpose | Request | Response |
|---|---|---|---|
| `POST /api/imports/finance-clarity` | Upload + preview a CSV | `multipart/form-data`, `file` (≤ 4 MB) | `201 ImportPreview` |
| `POST /api/imports/planner` | Upload + preview a planner backup (fallback to direct sync) | `multipart` `file` (≤ 1 MB) | `201 ImportPreview` (planner shape: `{ id, source: "PLANNER_JSON", formatVersion, status, expiresAt, counts: { holdings, assets, liabilities, inflows, outflows, goals }, totals: { totalAssets, totalLiabilities, liquidAssets, netWorth }, notices }`; `status: "UNCHANGED"` and `id: null` when identical to the latest snapshot, nothing saved). Confirm returns `{ batchId, status: "CREATED" \| "UNCHANGED", snapshotId, takenAt }` |
| `POST /api/imports/lifeboard` | Upload + preview a Life-Board backup (onboarding, FR-ONB-02) | `multipart` `file` (≤ 1 MB) | `201` `{ id, source: "LIFEBOARD_JSON", formatVersion: "lifeboard-v1", status, expiresAt, counts: { pillars, focus, journalDays, visions, projects, inbox, reviews }, notices }`. Not a backup → `IMPORT_INVALID_FORMAT` naming the problem. Vision photos aren't imported (owner decision 10 Dec 2026): the wizard removes them before upload and a notice says how many to add again. Confirm returns `{ batchId, status: "APPLIED", created: <same counts> }`: items already in PLOS (same title, filled journal fields, an existing review week, an active focus) are kept, so importing the same backup twice adds nothing |
| `GET /api/imports/:id` | Current preview | — | `ImportPreview` |
| `PATCH /api/imports/:id/mappings` | Map source categories (CSV only) | `{ mappings: [{ sourceName, categoryId, class? } \| { sourceName, newCategory: { name, class } }] }` (`class` changes that category's class, as `PATCH /api/finance/categories/:id`) | Recomputed `ImportPreview`; aliases saved, all or none. A `newCategory` whose name exists already uses that category as it is |
| `POST /api/imports/:id/confirm` | Apply | `{ includeLikelyDuplicates? }` (CSV only; optional, default `false`: rows that look already imported are skipped) | `{ batchId, status: "APPLIED", newCount, duplicateCount, likelyDuplicateCount, totals }` (`duplicateCount` includes the skipped look-alikes, `likelyDuplicateCount` of them). `IMPORT_INVALID_ROWS` / `IMPORT_UNMAPPED` / `IMPORT_EXPIRED` → nothing written |
| `POST /api/imports/:id/undo` | Take back an applied Finance Clarity import: deletes its transactions, all or none; categories and mappings stay | — | `{ batchId, removedCount }`; the batch stays in the history as `EXPIRED` with `errorCode: "UNDONE"`. `409` for another source, or an import that isn't applied (any more) |
| `DELETE /api/imports/:id` | Discard a preview | — | `null` |
| `GET /api/imports` | History | `?source&cursor&limit` (`createdAt` desc) | `ImportBatch[]` (no preview data) |

`ImportPreview` = `{ id, source, formatVersion, status, expiresAt, counts: { rows, new, duplicate, likelyDuplicate, invalid }, likelyDuplicates: [{ row, occurredOn, amount, direction, note, sourceCategory, existingCategory }] (≤100), invalidRows: [{ row, column, reason }] (≤200), autoClassified: [{ rule, count }], unmappedSources: [{ sourceName, rowCount, isUnknownCategory }], sources: [{ sourceName, rowCount, isUnknownCategory, categoryId, categoryName, categoryClass, autoClassified: [{ rule, count }], mapped }] (unmapped first; the wizard's mapping step), totals: { SPEND, INCOME, SAVING_TRANSFER, DEBT_PAYMENT, RECONCILIATION } (new rows only), sample: Row[≤20], notices: string[] }` (e.g. the `card-purchase` alias notice). A **likely duplicate** has the same date, amount, direction and note as a stored transaction that isn't in the file, but another fingerprint: what a category renamed or deleted in Finance Clarity leaves behind. They're counted in `duplicate`, not in `new` or `totals`. Classes, mappings and duplicates are recomputed on every read, so a mapping saved elsewhere shows at once.

### 7.12 Businesses
| Method & path | Purpose | Request | Response |
|---|---|---|---|
| `GET /api/businesses` | List with summary | — | `Business[]` + `{ stage, northStar: { value, target }, profitLast30, lastActivityAt }`; plus `secondIncome: { last30Days, target }` |
| `POST /api/businesses` · `GET/PATCH/DELETE /api/businesses/:id` | CRUD (`archived` in PATCH). Detail adds checklist, KPIs with recent entries, profit and loss by month, linked projects/tasks | `{ name, slug, url?, type, pitch?, northStarKpiId?, revenueTarget?, status? }`; PATCH adds `expectedUpdatedAt?` (§3.5) | `Business` |
| `POST /api/businesses/:id/stage` | Move stage (owner action) | `{ stage }` | `Business` |
| `POST /api/businesses/:id/checklist` · `PATCH/DELETE /api/checklist-items/:id` | Checklist | `{ stage, text, done?, sortOrder? }` | `ChecklistItem` |
| `POST /api/businesses/:id/kpis` · `PATCH/DELETE /api/kpis/:id` | KPIs (≤5 active, else `409`) | `{ name, unit, target?, sortOrder?, archived? }`; PATCH adds `expectedUpdatedAt?` (§3.5) | `Kpi` (with `updatedAt`) |
| `PUT /api/kpis/:id/entries/:weekStart` · `GET /api/kpis/:id/entries?from&to` | Weekly values | `{ value }` | `KpiEntry` / `KpiEntry[]` |
| `POST /api/businesses/:id/next-steps` | AI business coach | — | `{ proposals: Approval[≤3], aiStatus }`. Proposals are `ai_actions` of type `business.step` (`{ businessId, title, firstStep?, effortMin ≤120, slot: WEEKNIGHT\|WEEKEND }`, source `COACH`), always waiting for approval (owner decision 9 Dec 2026); approving one through §7.16 creates a task linked to the business. Asking again expires the undecided ones. Without the AI: the next open items of the stage checklist (`aiStatus: FALLBACK`). Business detail adds `nextSteps` (the undecided ones) |

- **List:** `GET /api/businesses?archived=true` lists archived ones. Each item adds `northStar: { kpiId, name, unit, value, target, points: KpiEntry[] } | null`, `incomeLast30`, `profitLast30` and `lastActivityAt` (last task done or KPI value saved); `meta.secondIncome` = `{ last30Days, target }` (business income in the last 30 days vs `users.second_income_target`, set through `PATCH /api/me`).
- **Create:** a business starts at `IDEA` with that stage's default checklist, and existing transactions tagged `#biz-<slug>` are linked to it (also after a slug change). A slug already used by the owner → `409`. Imports link new rows by their first tag that names a business. Profit and loss uses `INCOME` rows as income and `SPEND` rows as expenses, both net of refunds (§7.10), for the last 6 months.
- **Stage:** any stage can be chosen (the UI asks first); a stage without checklist items gets its default checklist. An archived business → `409`.
- **KPIs:** values are numbers (2 decimals), not money strings. A name used by another of the business's KPIs → `409`; unarchiving past the limit → `409`; archiving clears the north star. Entries take a Monday `weekStart` no later than this week; saving again replaces the value. `GET …/entries` defaults to the last 12 weeks.
- **Delete:** the checklist, KPIs and values go; tasks, projects and transactions stay, unlinked.

### 7.13 Health
| Method & path | Purpose | Request | Response |
|---|---|---|---|
| `GET /api/health/check-in/:date` · `PUT …` | Daily check-in (one transaction: `health_logs` + mood/energy on `daily_entries`). The evening form leaves `sleepHours` out; Plan your day sends it on its own | `{ sleepHours?, steps?, workoutMin?, workoutType?, weightKg?, waterL?, mood?, energy? }` | `CheckIn` |
| `GET /api/health/trends` | Trends | `?metric&days=7\|30\|90` | `{ points: [{ date, value }], average, streak? }` |
| `GET /api/medications` · `POST` · `PATCH/DELETE /:id` | Medicines | `{ name, dose, timesMin[], daysOfWeek[], startDate, endDate?, active?, notes? }`; PATCH adds `expectedUpdatedAt?` (§3.5) | `Medication` (with `updatedAt`) |
| `GET /api/medications/doses` | Today's doses | `?date` | `[{ medicationId, name, scheduledFor, status \| null }]`. Times before the medicine was added, its schedule last changed or it was taken up again aren't expected: they're left out (unless recorded) and never become `MISSED` |
| `PUT /api/medications/:id/doses` | Record a dose | `{ scheduledFor, status: "TAKEN"\|"SKIPPED" }` | `Dose` |
| `GET /api/checkups` · `POST` · `PATCH/DELETE /:id` | Checkups | `{ type, intervalMonths?, lastDoneOn?, nextDueOn?, notes? }`; PATCH adds `expectedUpdatedAt?` (§3.5) | `Checkup` (with `updatedAt`) |
| `POST /api/checkups/:id/done` | Mark done; moves `nextDueOn` forward | `{ doneOn }` | `Checkup` |
| `GET /api/health/coach` · `POST /api/health/coach` | AI health coach suggestions (wellness only; guardrails ARCHITECTURE §9.8) | — | GET: `{ proposals }` waiting for a decision. POST: `{ proposals: Approval[≤3], aiStatus }`. Proposals are `habit.step` actions (`{ title, details?, timesPerWeek?, minutes? }`, source `COACH`, no source id) that wait for approval; approving one creates a Health habit. Steps touching medicines, doses or diagnoses are dropped. Without the AI, rules on the last 14 days suggest steps (`aiStatus: FALLBACK`) |

- **Check-in:** a field left out stays as it is; `null` clears it. Future days and values outside the plausible ranges (DATABASE §8.5) → `422`, nothing written. `CheckIn` = `{ date, sleepHours, steps, workoutMin, workoutType, weightKg, waterL, mood, energy, logged }`. `logged` is false when sleep is the only thing recorded.
- **Trends:** `days` defaults to 7; `streak` (days in a row with a workout, up to today or yesterday) is only returned for `WORKOUT_MIN`.
- **Doses:** `scheduledFor` must be one of the medicine's times on a day up to today (`422` otherwise); recording again replaces the status, including `MISSED`. The hourly `doses` job writes `MISSED` 2 hours after an unrecorded time.
- **Checkups:** without `nextDueOn`, it's last done + interval; changing either recomputes it. `done` sets `lastDoneOn` and moves `nextDueOn` on by the interval.

### 7.14 Relationships and learning
| Method & path | Purpose | Request | Response |
|---|---|---|---|
| `GET /api/people` · `POST` · `GET/PATCH/DELETE /api/people/:id` | People (detail adds key dates, contact history ≤50 and promises: the person's tasks, FR-REL-06). The list returns active people by name; `?archived=true` returns archived ones. `DELETE` removes their contact history; their key dates and tasks stay, unlinked | `{ name, relationship?, city?, notes?, contactEveryDays?, archived? }`; PATCH adds `expectedUpdatedAt?` (§3.5) | `Person` + `lastContactOn`, `dueToReachOut`, `openPromises`; detail adds `promises: { open, kept }` of `{ id, title, priority, dueDate, plannedFor, completedAt, source, createdAt }`. `open`: all open tasks, soonest first (due date, else a plan not yet past; none last). `kept`: the last 5 completed, newest first. The added fields are optional to the phone. Promises are added and ticked with the task endpoints (§7.5) |
| `POST /api/people/:id/contacts` · `DELETE /api/contacts/:id` | Log contact (`contactedOn` ≤ today) | `{ contactedOn, note? }` | `ContactLog` |
| `GET /api/key-dates` · `POST` · `PATCH/DELETE /:id` | Key dates | `{ title, date, repeatsYearly?, personId?, leadDays? }`; PATCH adds `expectedUpdatedAt?` (§3.5) | `KeyDate` + `nextOccurrence` |
| `GET /api/key-dates/upcoming` | Upcoming | `?days=14\|30` | `[{ keyDate, nextOccurrence, daysAway }]` |
| `GET /api/learning` · `POST` · `PATCH/DELETE /api/learning/:id` | Learning items | `?status&pillarId` / `{ title, type, status?, pillarId?, provider?, url?, notes?, level?, progress?, totalUnits?, doneUnits?, startedOn?, completedOn?, examDate?, voucherValue?, voucherCurrency?, voucherExpiresOn? }`; PATCH adds `expectedUpdatedAt?` (§3.5) | `LearningItem` |

**Implementation notes (6.8, learning):**
- `LearningItem` adds `examInDays` and `voucherExpiresInDays`: days left while inside the alert window (exam ≤14, voucher ≤30) for active or paused, unarchived items; otherwise `null`.
- `voucherValue` is a money string (`"150.00"`); `voucherCurrency` is `INR` or `USD` and is required with a value. `examDate` is only allowed for `CERTIFICATION`. `pillarId` must be the Learning or Career pillar. Each rule fails with `422` and a field error.
- `status: "COMPLETED"` sets `progress` to 100 and `completedOn` to today unless given; moving back to another status clears `completedOn`. `archived` in `PATCH` archives or restores; `GET` hides archived items unless `?includeArchived=true`.
### 7.15 Chat
| Method & path | Purpose | Request | Response |
|---|---|---|---|
| `GET /api/chat/sessions` · `POST` · `PATCH/DELETE /api/chat/sessions/:id` | Sessions | `{ title?, persona?, pinned?, archived? }` | `ChatSession` |
| `GET /api/chat/sessions/:id/messages` | History | `?cursor&limit` (`createdAt` desc) | `ChatMessage[]` + `actions` (chips from `ai_actions`) and `memories: [{ id, content }]` (FR-MEM-04): the memories the reply was given that still exist; empty for the owner's messages, failed replies and replies from before this was recorded |
| `POST /api/chat/sessions/:id/messages` | Send a message; streamed reply | `{ content }` (≤ 4,000 characters). Streams can't be replayed, so there's no `Idempotency-Key`: a failed reply is regenerated with `retry` instead of sending again | `text/event-stream` (below) |
| `POST /api/chat/messages/:id/retry` | Regenerate a failed assistant reply (no duplicate user message). `:id` is the failed assistant message; `409` if it didn't fail | — | `text/event-stream` |

Sessions list only open chats (not archived), pinned first, then the most recently used; `?archived=true` lists the archived ones (newest first), and `PATCH { archived: false }` restores one. A daily job archives chats unused for 120 days, except pinned ones (F2); nothing is deleted. A new chat's title is taken from its first message. Persona ids: `manager` (default since 22 Dec 2026), `coach`, `mentor`, `tactician`, and the domain personas `business`, `fitness`, `finance`, `career`, `family`; `builder` is developer-only (D7). `ChatSession` has `personaId` (the persona in use) and `persona`, which names an older one for `career` (`mentor`) and `family` (`coach`), because the first Android release refuses a list with an id it doesn't know. A domain persona always loads its pillars (Business; Health; Finance; Career and Learning; Relationships and Home) into the chat context, so the Fitness coach can always use `get_health_summary`. The same guardrails apply to every persona.

**Stream events** (SSE: each event is an `event: <name>` line and a `data:` line with JSON):

| Event | Payload |
|---|---|
| `message` | `{ userMessageId, assistantMessageId }` (first event) |
| `token` | `{ text }` (repeated). The reply's closing actions block (ARCHITECTURE §9.3) is never streamed |
| `tool` | `{ name }` (name only, shows "Looking up spending…"; no arguments or results) |
| `actions` | `{ actions: [{ id, type, tier, status, title, link, undoUntil }] }` |
| `done` | `{ finishReason: "stop" \| "stopped" \| "guardrail" }`. `guardrail`: the saved reply was replaced by safe wording (ARCHITECTURE §9.8); reload the history to show it |
| `error` | `{ code, message }`, then the stream closes. The user message is kept; the failed reply is saved with its `errorCode` so it can be retried |

Rate limit (§11) is applied before the model is called.

### 7.16 Approvals, AI actions and memories
| Method & path | Purpose | Request | Response |
|---|---|---|---|
| `GET /api/approvals` | Approvals inbox: pending `ai_actions` + pending memories | `?type=TASK\|GOAL\|MEMORY\|MONEY\|HEALTH\|PEOPLE\|PLANNING&cursor&limit` (`expiresAt` asc) | `Approval[]` = `{ id, kind: "ACTION"\|"MEMORY", type, title, proposal, reason, source: { type, id, link }, expiresAt }`. `cursor` is opaque and keeps working when its item is decided meanwhile. A memory that would replace another has the reason `Replaces: "<old text>"` |
| `GET /api/ai-actions/:id` | "Why this?" | — | `{ id, type, tier, status, reason, source, target, createdAt, undoUntil }` |
| `POST /api/ai-actions/:id/approve` | Approve (optionally edited). The payload is re-validated and ownership re-checked; after an edit the original proposal is kept (`proposed_payload`) | `{ editedPayload? }` | `{ action, target }` |
| `POST /api/ai-actions/:id/reject` | Reject | — | `{ action }` |
| `POST /api/ai-actions/:id/undo` | Undo a Tier-1 action within its window | — | `{ action }`; `409` if the window has passed or the owner edited the target or added a file to it |
| `POST /api/ai-actions/bulk` | Bulk decision | `{ ids (≤50), decision: "APPROVE"\|"REJECT" }` | `{ results: [{ id, ok, errorCode? }] }` (each item handled separately) |
| `GET /api/memories` | Search / filter | `?q&pillarId&kind&status&sourceType&cursor&limit` (pinned, then `updatedAt` desc). Without `status`, REJECTED ("never remember") memories are left out | `Memory[]`. `useCount`, `lastUsedAt` and `checkedAt` say how often and when it was given to the AI and when the owner last confirmed it; `replaces: { id, content } \| null` on a waiting change to an active memory; `history: [{ id, content, replacedAt }]` (newest first) when it has earlier versions. SUPERSEDED memories are never items of their own |
| `GET /api/memories/:id` | One memory, with where it was used (FR-MEM-04) | — | `Memory` (with `history`) + `chats: [{ id, title, usedAt }]`: the last 5 chats whose replies were given it, newest first. The id of an earlier version answers with the memory that replaced it |
| `POST /api/memories/:id/confirm` | "Still true" | — | `Memory`: `checkedAt` is now, and an unpinned `CONTEXT` memory lasts another 90 days. `409` unless it is `ACTIVE` |
| `POST /api/memories` | Add a memory by hand | `{ content, kind, pillarId?, salience?, pinned? }` | `201 Memory` (source MANUAL, ACTIVE) |
| `PATCH /api/memories/:id` · `DELETE /api/memories/:id` | Edit / pin / delete | `{ content?, kind?, pillarId?, salience?, pinned? }` | `Memory` / `null`. Deleting a memory deletes its earlier versions; an earlier version can be deleted by its own id, but changing or deciding it is a `409`. Deleting also takes the id out of every chat reply that used it, in the same transaction. The AI doesn't propose the same words again from the deleted memory's source (C-07); `reject` ("Never remember this") blocks them from every source |
| `POST /api/memories/:id/approve` · `POST /api/memories/:id/reject` | Decide a pending memory; `reject` also means "Never remember this" and works on ACTIVE memories too. Approving a replacement makes the old memory SUPERSEDED in the same transaction and keeps its pin | — | `Memory` |

Pending memories appear in `GET /api/approvals` as `kind: "MEMORY"`, `type: "memory.create"`. They are decided through the memory endpoints (edit first with `PATCH`, then approve); `ai-actions/bulk` takes AI action ids only.

Action type `note.create` (FR-INB-06), from sorting a note or from chat, always waits for approval (tier 2): `{ kind: "NOTE"\|"DECISION", title, body?, pillarKey?, options?, reasoning?, expected? }`, with the limits of §7.6b; the last three are kept for a decision only. Its `approvalType` is `PEOPLE` for the Relationships pillar, else `MONEY` or `HEALTH` when the pillar or words say so, else `TASK`. Approving creates the Library item (`target.type` is `note`); there is no undo, and it is deleted from the Library.

### 7.17 Notifications, push and tokens
| Method & path | Purpose | Request | Response |
|---|---|---|---|
| `GET /api/notifications/prefs` · `PUT` | Preferences (whole set) | `{ prefs: [{ type, channel, enabled, timeMin? }] }`: all 7 types × `PUSH`/`EMAIL` (14 rows, each once). Scheduled types need `timeMin` (0–1439), the same on both channels; `MEDICATION` has none (it follows the dose times) | Prefs (same shape). Defaults (created at sign-up, or on first read): push on, email off; morning brief 06:30, evening check-in 21:00, weekly review Sunday 18:00, checkups and key dates 09:00, approvals waiting 18:00 |
| `GET /api/push/subscriptions` | Devices | — | `[{ id, kind, deviceLabel, active, failureCount, lastSuccessAt, lastSeenAt }]` (`lastSeenAt`: Android app only) (keys and tokens are never returned). Status in Settings: inactive = Blocked, failures = Failing, else Active |
| `POST /api/push/subscriptions` | Register this browser after permission is granted; or register the Android app (R3) | Browser: `{ endpoint (https), keys: { p256dh, auth }, deviceLabel }`. Android app: `{ kind: "FCM", token, deviceLabel }` | `201 { id }` (same endpoint or token → updated and active again; for the app this also sets `lastSeenAt`) |
| `DELETE /api/push/subscriptions/:id` | Remove a device | — | `null` |
| `POST /api/notifications/test` | Send a test now (quiet hours don't apply) | `{ channel, subscriptionId? }` (push: that device, or every active one) | `{ status: SENT \| FAILED \| SKIPPED }` (`SKIPPED`: no active device) |

**Delivery (ARCHITECTURE §5.7):** a type is sent by push when push is on for it, and by email when email is on, **or** as the fallback when push is on but reached no device (none registered, `404/410`, or another failure; FR-NOT-05). Each send has a `notification_logs` row keyed `type:refId:slot:channel` (`refId` is the user for daily types, `medicationId@minutes` for a dose; `slot` is the IST date, or the week start for the weekly review). Scheduled types are due from their time for 3 hours, never in quiet hours (a time inside quiet hours waits for them to end, the next morning if need be). A window can run past midnight: ticks also check the day before, whose date stays the `slot`. The evening check-in is skipped once today's check-in is logged (sleep alone doesn't count) and the weekly review once it's final; checkups remind 14 and 3 days before and on the day; key dates on their lead days and the day; approvals once a day when one has waited over 24 hours. Medicine reminders are due for an hour from each unrecorded dose time, quiet hours or not.

**Android app devices (`kind: "FCM"`, R3):** the server sends them only `APPROVALS_WAITING` and `TEST` (§10.6). The other six types are scheduled on the phone from these same preferences and rules, so for those an active Android device **seen in the last 7 days** counts as reached: no push is sent to it and there's no email fallback because of it. One not seen for longer has no reminders left (they're planned a week ahead), so it doesn't count and the email fallback applies. Signing out of the app, and changing or resetting the password, deactivates the owner's Android devices until the app registers again. The `PUSH` log row is `SKIPPED` with `ON_DEVICE` when nothing was sent and such a device is registered. The app registers only while it has Android's notification permission and removes its device when that is withdrawn.
| `GET /api/tokens` | Personal access tokens | — | `[{ id, name, scopes, allowedOrigin, lastUsedAt, revokedAt, createdAt }]` |
| `POST /api/tokens` | Create a token | `{ name, scopes: ["IMPORT_PLANNER"], allowedOrigin }` (`https://` origin required for `IMPORT_PLANNER`) | `201 { token: { …metadata }, secret: "plos_pat_<id>_<secret>" }`. **The secret is returned once only** and never logged |
| `POST /api/tokens/:id/revoke` | Revoke | — | Token metadata |

### 7.18 Data rights
| Method & path | Purpose | Request | Response |
|---|---|---|---|
| `GET /api/data/export` | Download everything | — | `application/json` attachment `plos-export-YYYY-MM-DD.json`, or from 3 MB on `application/gzip` `plos-export-YYYY-MM-DD.json.gz` with the same JSON inside: `{ format: "plos-export", schemaVersion (the last migration), exportedAt, settings, tables: { <table>: rows[] } }`, read as one consistent snapshot. Every user table except sessions, reset tokens, access tokens, push devices, idempotency keys and job runs (DATABASE §15.2); `settings` never includes email or password. The text of a PDF isn't in it: it's read from the file again after a restore (a few a day), so the export stays small enough to restore |
| `POST /api/data/restore` | Restore from an export (replaces all data, all-or-nothing) | `multipart` `file` (JSON or gzip, told by its content; ≤ 4 MB, ≤ 40 MB unpacked, else `413`) + `confirmation: "RESTORE"` | `{ restoredCounts, picturesLeftOut }`; `picturesLeftOut` counts vision pictures stored under another account, which are left out, as are records of attached files outside the owner's `<userId>/files/`. Sessions other than the current one are deleted. `IMPORT_INVALID_FORMAT` (nothing changed) when the file isn't an export, comes from a schema version that isn't compatible (this one and those since `202612112100_autopilot_r2a` are; columns they lack take their defaults), has a row without an id, or has a reference to a row that isn't in the file (a file can't link to anything outside it). A link (§7.6d) whose record isn't in the file is left out instead |
| `POST /api/account/delete` | Delete the account and all data (incl. Storage files) | `{ password, confirmation: "DELETE" }` | `{ filesLeft }`, cookie cleared. Wrong password → `422` with `fields.password`. Everything stored under `{userId}/` is removed after the rows; if Storage fails twice, the deletion stands and `filesLeft` is `true`, so the owner can be told |

### 7.19 Onboarding helpers
| Method & path | Purpose | Request | Response |
|---|---|---|---|
| `POST /api/onboarding/profile` | Turn a profile markdown file into proposals (memories, people, key dates, goals) | `{ markdown }` (≤ 50 KB) | `{ proposals: Approval[], routine, aiStatus }`. Everything waits for approval (FR-ONB-03), memories included. Proposal types: `memory.create`, `person.create` (`{ name, relationship?, city?, notes? }`; approving one that already exists links to it), `key_date.create` (`{ title, date, repeatsYearly?, personName? }`, linked to that person if they're in People when approved), `goal.create`; source `PROFILE_IMPORT` (one import batch `PROFILE_MD`). A new import closes the earlier import's undecided proposals and skips people, key dates and goals already in PLOS. Invalid items in the AI's reply are dropped and longer lists are cut to 20 memories, 20 people, 20 key dates and 10 goals (most important first), so one bad item doesn't fail the import. `routine` (`{ wakeMin?, workStartMin?, workEndMin?, sideProjectWeekday?, sideProjectWeekend?, quietStartMin?, quietEndMin? }` or `null`) only pre-fills the wizard's Routine step: settings are never an AI action (PRD §8.4). AI-only: with the AI off or failing → `AI_*` (503/504/502), nothing proposed |
| `POST /api/onboarding/routine` | Save the routine step (FR-ONB-01 (4)) | `{ wakeMin, workStartMin, workEndMin, sideProjectWeekday: { startMin, endMin } \| null, sideProjectWeekend: … \| null, quietStartMin, quietEndMin }` (minutes of the day) | `{ user }`. Sets quiet hours and rebuilds the weekday templates (`WFH`, `WFO`): morning ritual, work hours (commutes on office days), the side-project slot and an evening ritual before quiet hours. Their other blocks (meals, workouts, breaks…) stay unless they overlap or fall outside waking hours (before wake-up or into quiet hours); a weekend slot is added to `SATURDAY`/`SUNDAY`. A slot overlapping morning, commute or work → `422`. Days already planned keep their blocks |

Life-Board import uses §7.11. First-run pillars, notification defaults and template blocks are created by `POST /api/auth/sign-up` (DATABASE §17.2).

### 7.20 Status (Public)
| Method & path | Purpose | Response |
|---|---|---|
| `GET /api/status` | Deploy smoke check | `{ ok: true, version, db: "up" }` or `503`. **No personal or configuration data** |

---

## 8. External API (v1)

### 8.1 `POST /api/ext/v1/ingest/planner`
Direct sync from the Master Planner (PRD FR-FIN-06a; ARCHITECTURE §5.4).

| Item | Contract |
|---|---|
| Caller | Master Planner SPA at `https://finance.wishveshujawane.in` ("Sync to PLOS" in *Privacy & backup*) |
| Auth | `Authorization: Bearer plos_pat_<tokenId>_<secret>` with scope `IMPORT_PLANNER`; the request `Origin` must equal the token's `allowedOrigin` |
| Request | `Content-Type: application/json`, ≤ 1 MB. Body = the planner's backup object exactly as exported: `{ sampleData, profile: { age, monthlyIncome, monthlyExpenses }, holdings: [{ id, name, category, value, invested, sip, note? }], assets \| liabilities \| inflows \| outflows: [{ id, name, amount, group }], goals: [{ id, name, priority, years, current, target, inflation, stepUp, sip }], assumptions: [{ className, expectedReturn, shortWeight, mediumWeight, longWeight }] }` |
| Validation | The same Zod schema as the file-upload path. All numbers must be finite and ≥ 0. Item `id`s must be unique within each section. `sampleData: true` → `422 IMPORT_SAMPLE_DATA` |
| Behaviour | Content hash equal to the latest snapshot → nothing is written. Otherwise, in one transaction: `import_batches` (source `PLANNER_SYNC`) + `planner_snapshots` and its children. Then background re-calculation (goal measures, budgets, detectors). The token's `lastUsedAt` is updated |
| Success | `200 { ok: true, data: { status: "CREATED" \| "UNCHANGED", snapshotId, takenAt } }` |
| Errors | `401` (bad/missing token), `403` (revoked, wrong scope, wrong origin), `413`, `415`, `422` (`VALIDATION_FAILED` with field paths, `IMPORT_SAMPLE_DATA`), `429`, `500` |
| Repeat safety | Built in (content hash). The planner may retry safely |

### 8.2 CORS for the external API
| Request | Response |
|---|---|
| `OPTIONS /api/ext/v1/ingest/planner` from an origin that is the `allowedOrigin` of an active `IMPORT_PLANNER` token | `204` with `Access-Control-Allow-Origin: <that origin>`, `Access-Control-Allow-Methods: POST`, `Access-Control-Allow-Headers: Authorization, Content-Type`, `Access-Control-Max-Age: 600`, `Vary: Origin` |
| Preflight from any other origin | `403`, no CORS headers |
| Actual `POST` | Same `Access-Control-Allow-Origin` (no credentials; cookies aren't used) |

### 8.4 Android app: sign-in, version gate and updates (R3, PRD §7.22)
None of these has CORS headers: the caller is the installed app, not a browser.

| Method & path | Auth | Request | Response |
|---|---|---|---|
| `POST /api/ext/v1/auth/sign-in` | Public, rate-limited like `POST /api/auth/sign-in` (§11) | `{ email, password }` | `200 { token, expiresAt, user }`. `token` is `plos_ms_…`, returned **once** and never logged; the session is `kind = MOBILE`. No cookie. Wrong credentials → `401` with the same generic message as the web |
| `POST /api/ext/v1/auth/sign-out` | Bearer session | — | `200 { data: null }`; the session row is deleted |
| `GET /api/ext/v1/app/android/latest` | Bearer session | — | `{ status: "OK", versionCode, versionName, notes, sizeBytes, sha256, publishedAt, minSupportedVersionCode }` for the newest release of this server's channel (stage or production). `{ status: "UNKNOWN", minSupportedVersionCode }` when GitHub can't be reached or the server has no valid token. `notes` is plain text, ≤ 2,000 characters |
| `GET /api/ext/v1/app/android/download` | Bearer session | `?versionCode=` | `{ url }`: GitHub's short-lived signed link to that APK (an `https` address on a GitHub file host). Unknown version → `404`. GitHub unreachable → `502 UPDATE_UNAVAILABLE` |

**Version gate.**
- The Android app sends `X-PLOS-Client: android/<versionCode>` on every request.
- A bearer-session request to an internal endpoint (§7) whose header is missing, malformed or below the server's minimum → `426 UPGRADE_REQUIRED`. The check runs before the session is looked up.
- Exempt: the four endpoints in this section. A too-old app can still sign in, fetch its update and sign out.
- The minimum is a constant in the server code. It's raised only in the change that removes something older apps need, and only after a newer APK has been released (ARCHITECTURE §19.4).

**Everything else the app does** uses the internal endpoints in §7 with its bearer session.

### 8.3 Planner-side contract (change in the `master-financial-planner` repo)
- **Settings** (stored in the planner's local storage): PLOS URL (`https://…`) and the token. The token is shown masked after saving and is never put in a URL or log.
- **Sync:** sends `POST` with a 15 s timeout.
  - On a network error or a `5xx`: one automatic retry after 2 s; then show "Couldn't reach PLOS. Your planner data is safe. Try again later."
  - No automatic retry on a `4xx`.
  - `401`/`403` → "Reconnect PLOS: the token is invalid or revoked."
  - `422` → show `error.message`.
- **Display:** the last sync time and result (`CREATED` → "Synced. Snapshot saved."; `UNCHANGED` → "Already up to date.").
- **Domain cutover** (PRD §13.1): update the PLOS URL in planner settings. The token doesn't need to change.

---

## 9. Job endpoints and inbound verification

PLOS receives **no third-party webhooks** in MVP: no Resend or push-service delivery callbacks. Email and push failures are detected from the synchronous send responses (§10). The only inbound machine calls are below. Each is verified with a shared secret.

| Endpoint | Caller | Verification | Behaviour | Response |
|---|---|---|---|---|
| `POST /api/cron/tick` | Supabase `pg_cron` + `pg_net`, every 15 min (ARCHITECTURE §16.4) | `Authorization: Bearer <CRON_SECRET>`, constant-time comparison; body ignored | Replies immediately, then runs due jobs in `after()`: briefs, prompts, review drafts, notification dispatch, upkeep, retries. Every job claims a unique `job_runs.key`, so repeated or overlapping ticks are harmless. Records a `tick` job run | `202 { data: { accepted: true } }`; `401` on a bad secret |
| `POST /api/cron/backup-recorded` | GitHub Actions `backup.yml` after a successful encrypted backup (ARCHITECTURE §16.5) | `Authorization: Bearer <CRON_SECRET>` (stored as the GitHub secret `CRON_SECRET_PROD`) | Body `{ sizeBytes? }`. Upserts the `job_runs` row `backup:{IST date}` (repeat-safe) with `counts: { sizeBytes }` | `200 { data: { recorded: true } }` |

**Rules for both:**
- Never return personal data.
- Never accept a session cookie or an access token.
- A missing `CRON_SECRET` on the server → `500` and a log line (fail closed).
- The secret is rotated per ARCHITECTURE §11.3.

---

## 10. Outbound integrations

All outbound calls are made **only from the server**. Credentials never reach the browser or the Android app (only `NEXT_PUBLIC_APP_URL` and `NEXT_PUBLIC_VAPID_PUBLIC_KEY` are public).

### 10.1 Perficient Portkey (AI)
| Item | Contract |
|---|---|
| Call | OpenAI-compatible `POST {PORTKEY_BASE_URL}/chat/completions` through the `openai` SDK (streaming for chat) |
| Headers | `x-portkey-api-key`; `x-portkey-trace-id = requestId`; `x-portkey-metadata = { "feature": "<feature>" }` (**no personal data**); `x-portkey-config` when `PORTKEY_CONFIG_ID` is set; Portkey's do-not-track setting (`x-portkey-debug: false`) on every call |
| Body | `model` from `AI_MODEL` (one model for every feature); minimised messages (ARCHITECTURE §9.4); `response_format: json_object` for structured features; read-only `tools` for chat (≤3 calls per turn); for **Read the text** only, one `image_url` part holding the picture as a base64 data URL (≤5 MB, never a link to the file; the model must read pictures) |
| Timeouts | Small 20 s; large 60 s; chat stream up to 120 s |
| Retries | The SDK doesn't retry (`maxRetries: 0`); Portkey's config handles retries and fallbacks. PLOS retries **once** only after invalid structured output (with the validation error) |
| Error mapping | Timeout → `AI_TIMEOUT`; 429 or 5xx after Portkey → `AI_UNAVAILABLE`; invalid output twice → `AI_INVALID_OUTPUT`. Every outcome is written to `ai_usage` |
| Fallback | Rule-based result + `aiStatus: "FALLBACK"` (§5) |

### 10.2 Resend (email)
| Item | Contract |
|---|---|
| Call | `POST https://api.resend.com/emails` through the `resend` SDK |
| Use | Password reset, notification emails, push fallback |
| Content | To: the owner's email only. Subject and body neutral: no money amounts, health values or other people's details; deep links to `APP_URL`. Plain text + minimal HTML template |
| Repeat safety | `Idempotency-Key` header = `notification_logs.key` (password reset: reset token id) |
| Timeout / retries | 10 s. Up to 3 attempts across ticks (tracked in `notification_logs.attempts`). `4xx` other than 429 → no retry, logged as `FAILED` |
| Local/test | Not sent; captured in memory or written to the console |

### 10.3 Web Push (VAPID)
| Item | Contract |
|---|---|
| Call | `web-push` library → each active subscription's `endpoint` (FCM, Mozilla, Apple) |
| Keys | `VAPID_PUBLIC_KEY` (public, also as `NEXT_PUBLIC_VAPID_PUBLIC_KEY`), `VAPID_PRIVATE_KEY` (server only), `VAPID_SUBJECT` (`mailto:`) |
| Payload | Encrypted; ≤ 2 KB JSON `{ title, body, url }`. Neutral text; `url` is a path inside the app |
| Options | `TTL` 4 h (medicine reminders 1 h); `urgency: high` for medicine reminders, `normal` otherwise; `topic` = notification type (newer replaces older on the device) |
| Responses | `201` → SENT. `404/410` → subscription set inactive. `413` → payload bug, logged. `429/5xx` → retried on the next tick (≤3 attempts). If push fails or there's no active device → email fallback (FR-NOT-05) |

### 10.4 Supabase Storage
| Item | Contract |
|---|---|
| Calls | `createSignedUploadUrl` (60 s) for `POST /api/uploads/sign`; a ranged object read when a file is attached to a vision or an item (type and size); a whole object read (bounded to the file's size limit) to read a PDF's text, or a picture's when the owner asks; `createSignedUrl` (1 h) when returning `imageUrl` or `GET /api/attachments/:id/url`; `remove` when a vision, attachment, item or account is deleted; `list` for account deletion and the daily clean-up of `{userId}/files/` |
| Auth | `SUPABASE_SERVICE_ROLE_KEY`, server only |
| Paths | `{userId}/vision/{visionId}` and `{userId}/files/{uuid}` in bucket `STORAGE_BUCKET` (private) |
| Checks | Content type and size are checked when signing; existence, type from the first bytes and stored size before saving `imagePath` or an attachment |
| Failure | `STORAGE_FAILED`; the vision is saved without an image only if the client chooses to. A failed removal is logged as a count (never a name) |

### 10.5 Supabase Postgres
Accessed only through Prisma (ARCHITECTURE §6). Connection failures map to `INTERNAL` with a safe message; nothing is half-written (transactions).

### 10.6 Firebase Cloud Messaging (Android app, R3)
| Item | Contract |
|---|---|
| Call | `POST https://fcm.googleapis.com/v1/projects/{FCM_PROJECT_ID}/messages:send`, with `fetch`, only from `server/notifications/fcm` |
| Auth | A short-lived Google access token for the scope `https://www.googleapis.com/auth/firebase.messaging`, obtained with a service-account assertion signed with `FCM_PRIVATE_KEY` (Node `crypto`; no Firebase SDK). Kept in memory until shortly before it expires |
| Use | `APPROVALS_WAITING` and `TEST` to devices of `kind = FCM` (§7.17) |
| Payload | `{ token, notification: { title, body }, data: { url }, android: { ttl, priority, collapse_key } }`. Neutral text (FR-NOT-03); `url` is a path inside the app; `collapse_key` = the notification type (newer replaces older) |
| Responses | `200` → SENT. `404` (the token is no longer registered) → device set inactive. Anything else, a timeout or a network error → counted as a failure on the device. As with Web Push, a push isn't retried: if no device was reached, the email fallback is used (FR-NOT-05) |
| Timeout | 10 s |
| Not configured | Without all three `FCM_*` variables nothing is sent to Android devices; the outcome is `PUSH_NOT_CONFIGURED`, and the device shows as Failing |
| Local/test | Not sent; captured in memory |

### 10.7 GitHub Releases (Android app updates, R3)
| Item | Contract |
|---|---|
| Calls | `GET https://api.github.com/repos/{owner}/{repo}/releases` (newest first) and `GET …/releases/assets/{id}` with `Accept: application/octet-stream` and redirects not followed (the `Location` is the signed link). With `fetch`, only from `server/app-updates` |
| Auth | `Authorization: Bearer GITHUB_RELEASES_TOKEN`: a fine-grained token limited to this repository, Contents: read-only |
| Data sent | Nothing personal |
| Release format | Tag `android-stage-v<versionCode>` or `android-v<versionCode>`; title = version name; body = notes; one `.apk` asset. Drafts are ignored. Other tags are ignored |
| Checks | The download link must be `https` on a GitHub file host before it's returned. The APK's SHA-256 is the `digest` GitHub records for the file; a release without one is never offered, and the app checks the download against it |
| Timeout / failure | 5 s. Unreachable, `401/403` (expired token), an unexpected answer or no matching release → `latest` answers `UNKNOWN`; `download` answers `UPDATE_UNAVAILABLE`. GitHub may answer a download with the file itself instead of a redirect; there's no link to pass on then, so that is `UPDATE_UNAVAILABLE` too and the app offers the download page |
| Local/test | Not called; a stub answers |

---

## 11. Rate limiting

Fixed-window counters in the `rate_limits` table (DATABASE §5.5). Keys are hashed where they contain an email address. An exceeded limit returns `429 RATE_LIMITED` with `Retry-After` (seconds).

| Scope | Endpoint(s) | Limit |
|---|---|---|
| Per (email, IP) | `POST /api/auth/sign-in`, `POST /api/ext/v1/auth/sign-in` (failures only; one shared counter) | 5 / 15 min |
| Per IP | `POST /api/auth/sign-in`, `sign-up`, `reset`, `POST /api/ext/v1/auth/sign-in` | 20 / 15 min |
| Per email · per IP | `POST /api/auth/forgot` | 3 / hour · 10 / hour |
| Per user | `POST /api/me/password` | 5 / hour |
| Per user | `POST /api/chat/sessions/:id/messages`, `…/retry` | 30 / 10 min |
| Per user | Other AI-triggering endpoints: `PUT ai/model`, `businesses/:id/next-steps`, `health/coach`, `planning/days/:date/replan`, `reviews/:id/draft`, `onboarding/profile`, `profile/refresh`, `goals/:id/plan`, `planning/templates/suggest`, `inbox/:id/sort`, `attachments/:id/read-text` | 20 / hour (combined) |
| Per user | `POST /api/imports/*` (uploads) | 30 / hour |
| Per token | `POST /api/ext/v1/ingest/planner` | 30 / hour |
| Per user | `POST /api/uploads/sign` | 60 / hour |
| Per user | `GET /api/data/export` · `POST /api/data/restore` · `POST /api/account/delete` | 5 / hour · 3 / day · 3 / day |
| Per user | `POST /api/notifications/test` | 5 / hour |
| Per user | `GET /api/ext/v1/app/android/latest` · `…/download` | 30 / hour · 10 / hour |
| Per IP | `GET /api/status` | 60 / min |
| Per user | All other internal endpoints | 600 / min (abuse guard only) |

`/api/cron/*` isn't rate-limited (secret-protected, repeat-safe).

---

## 12. Environment variables required by the API

Validated at startup (`lib/env.ts`); a missing required value stops the app from starting (ARCHITECTURE §11.2). **Only the two `NEXT_PUBLIC_*` values reach the browser.**

| Variable | Used by | Exposure |
|---|---|---|
| `DATABASE_URL`, `DIRECT_URL` | All endpoints (Prisma); migrations | Server |
| `APP_URL` | Origin check (§2.2), email links, sign-in `redirectTo` check | Server |
| `NEXT_PUBLIC_APP_URL` | Client-side links | **Public** |
| `APP_SECRET` | HMAC of access-token secrets (§2.1) | Server |
| `CRON_SECRET` | `/api/cron/*` verification (§9) | Server (also in Supabase Vault and as the GitHub secret `CRON_SECRET_PROD`) |
| `AI_PROVIDER` | AI gateway (`portkey` \| `fake`) | Server |
| `PORTKEY_API_KEY`, `PORTKEY_BASE_URL`, `PORTKEY_CONFIG_ID` (optional) | §10.1 | Server |
| `AI_MODEL` | §10.1 | Server |
| `RESEND_API_KEY`, `EMAIL_FROM` | §10.2 | Server |
| `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `VAPID_PUBLIC_KEY` | §10.3 | Server |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | Browser push subscription | **Public** (public key by design) |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `STORAGE_BUCKET` | §10.4 | Server |
| `FCM_PROJECT_ID`, `FCM_CLIENT_EMAIL`, `FCM_PRIVATE_KEY` | §10.6 | Server, optional (R3) |
| `GITHUB_RELEASES_TOKEN` | §10.7 | Server, optional (R3) |
| `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`, `OLLAMA_BASE_URL` (+ model vars) | Kept-but-unused adapters (PRD D5) | Server, optional |

---

## 13. Data privacy and failure handling

### 13.1 Privacy rules for every endpoint
| Rule | Detail |
|---|---|
| Least data | Responses include only the fields the screen needs (§3.4 exclusions). Lists return summaries; details load on demand |
| No secrets in responses | Password/session/reset/token hashes, push keys and service credentials are never returned. A new token's secret is returned once, at creation |
| No caching | `Cache-Control: no-store` on all API responses; the service worker never caches API responses (MVP) |
| Logging | One structured line per request: `requestId`, route template, method, status, duration, `userId`, error code. **Never** bodies, query strings, amounts, notes, health values, names, emails, tokens or file contents (ARCHITECTURE §13) |
| Third parties | Portkey: minimised context, do-not-track, no personal data in metadata. Resend/push: neutral text only. Storage: private, signed URLs |
| Uploads | Raw CSV/JSON files are parsed in memory and discarded; only hashes and parsed rows (preview, cleared after use) are kept |
| Exports | Owner-only, rate-limited, Secret columns excluded |
| Errors | Safe messages only (§5) |

### 13.2 Failure handling
| Failure | Server behaviour | Client behaviour |
|---|---|---|
| Validation | `422` with `fields`; nothing written | Field errors (DESIGN §9.3) |
| Database error mid-write | Transaction rolled back → `500 INTERNAL` | Region error + Retry; instant updates rolled back |
| AI down / slow / invalid | Rule-based fallback, `aiStatus: "FALLBACK"`; AI-only endpoints return `AI_*` | "AI is paused" banner; chat keeps the user's message and offers Retry |
| Import problem | Nothing applied; the preview explains row-level errors | Import wizard error states |
| Planner sync network failure | No partial snapshot (one transaction) | One retry, then a message in the planner (§8.3) |
| Email/push failure | `notification_logs` FAILED; retried on the next tick ≤3; push → email fallback | — |
| Storage failure | `STORAGE_FAILED`; no dangling `imagePath` | Inline retry |
| Tick missed / overlapping | Next tick catches up; `job_runs` keys stop duplicates; alert after 30 min without a tick | Board alert |
| Duplicate client submit | `Idempotency-Key` returns the original response | — |
| Concurrent edit | `409 CONFLICT` with `expectedUpdatedAt` | "Changed elsewhere. Reload" |

### 13.3 Client retry policy
| Request | Policy |
|---|---|
| `GET` | Up to 2 automatic retries with backoff (0.5 s, 2 s) on network errors and `5xx`; never on `4xx` |
| Mutations | No automatic retry; the user retries. Creates send `Idempotency-Key`, so a manual retry is safe |
| Chat stream | No automatic retry; "Retry" calls `POST /api/chat/messages/:id/retry` |
| `401` | Redirect to sign-in (pages); keep unsaved form input in memory until navigation |
| Android app: waiting changes | Re-sent automatically with the **same** `Idempotency-Key` on network errors, `429` and `5xx`, with backoff and in order. `409`, `404` and `422` are never retried: they go to Sync issues or are dropped (ARCHITECTURE §19.5) |

---

## 14. Later-release APIs (not built in MVP)

| Release | API | Notes |
|---|---|---|
| R2 | `POST /api/ext/v1/ingest/finance-clarity` (scope `IMPORT_FINANCE`) | Same pattern as §8.1; needs Finance Clarity's PRD to change (PRD FR-FIN-14) |
| R2 | Read-only MCP server endpoints under `/api/ext/v1/read/*` (scope `READ_ALL`) | For Copilot in VS Code |
| R2 | PWA share target `POST /share-target` (CSV from the Android share menu → import preview) | Uses the existing import endpoints |
| R2 | Lab reports: upload sign (`LAB_REPORT`), `POST /api/health/labs` (AI extraction → confirm) | DATABASE §20 |
| R2 | GitHub / YouTube connectors (outbound, read-only keys) | Business KPIs |
| R3 (in build, ADL #55) | Android app: bearer-session sign-in under `/api/ext/v1/auth/*`, the version gate and the update endpoints | Specified in §8.4; reuses `sessions` |

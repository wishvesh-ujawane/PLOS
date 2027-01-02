# PLOS Android app: build plan (R3)

| | |
|---|---|
| **What** | The native Android app in `plos-mobile/` (PRD §7.22, D15; ADL #55) |
| **Rules** | The root documents win: PRD §7.22, ARCHITECTURE §19, DESIGN §17, API §8.4, DATABASE §5.2 and §10.2, AGENTS.md. This file only orders the work |
| **Approach** | One phase = one group of commits on `stage`. Every phase from M2 on ends with an APK the owner installs and checks on the phone |
| **Checks** | AGENTS §14.4. Database-backed tests run in CI; the APK is built in CI; anything on a real phone is checked by the owner |

---

## Owner setup (needed before the phase shown)

| # | Item | Where | Needed for |
|---|---|---|---|
| A1 | Signing keystore, stored as four GitHub secrets, with an offline backup | RUNBOOK §8.2 | M2 (first APK) |
| A2 | Stage API address as the GitHub Actions variable `MOBILE_API_URL_STAGE` | RUNBOOK §8.2 | M2 |
| A3 | Read-only GitHub token as `GITHUB_RELEASES_TOKEN` on Vercel stage | RUNBOOK §8.3 | M2 (in-app update) |
| A4 | Firebase project; `google-services.json` as a GitHub secret; three `FCM_*` variables on Vercel stage | RUNBOOK §8.4 | M6 |
| A5 | Install the first APK by hand | RUNBOOK §8.5 | M2 |

---

## Phases

### M0: Documents and decisions
The root documents, ADL #55 and RUNBOOK §8 describe the app. No code.

**Done when:** the documents are on `stage`.

### M1: Server changes (`plos-app`)
| # | Task | Files | Done when |
|---|---|---|---|
| 1.1 | **Session kind and Android sign-in.** Migration adds `sessions.kind`. `POST /api/ext/v1/auth/sign-in` and `sign-out` | `prisma/`, `src/server/auth/`, `src/app/api/ext/v1/auth/` | ARCHITECTURE §7.5 cases 21, 22, 26 pass in CI |
| 1.2 | **Bearer sessions in the route wrapper.** A session is accepted only the way its kind arrives; the origin check stays for cookies | `src/lib/http.ts`, `src/server/auth/session.ts` | Cases 23, 24, 27 and the auth sweep pass |
| 1.3 | **Version gate.** `X-PLOS-Client`, the minimum-version constant, `UPGRADE_REQUIRED` | `src/lib/errors.ts`, `src/lib/http.ts` | Case 25 passes |
| 1.4 | **`Idempotency-Key` on every change** on session routes, except streams and uploads | `src/lib/http.ts`, route options | Replay, body mismatch and reuse on another route are tested |
| 1.5 | **Shared notification rules.** Move the pure timing rules into `lib/notifications` | `src/lib/notifications.ts`, `src/server/notifications/` | Existing notification tests pass unchanged |
| 1.6 | **Android push devices and FCM.** `push_subscriptions.kind`; device registration; FCM sender; dispatcher sends only server types to Android devices | `prisma/`, `src/server/notifications/`, `src/app/api/push/` | Captured-send tests cover sent, unregistered, retry, not configured, and the `ON_DEVICE` log row |
| 1.7 | **App-update endpoints.** `server/app-updates` and the two `app/android` routes | `src/server/app-updates/`, `src/app/api/ext/v1/app/android/` | Tests with GitHub stubbed: newest release, unreachable, expired token, unknown version, cookie session refused |
| 1.8 | **Security review** of 1.1–1.7 | — | Findings fixed or accepted by the owner |

### M2: App foundation (`plos-mobile`)
| # | Task | Done when |
|---|---|---|
| 2.1 | **Scaffold:** Expo, TypeScript strict, Expo Router, lint, format, unit tests, `package-lock.json` | `lint`, `typecheck`, `test` and `expo export` pass locally |
| 2.2 | **Shared-import bridge:** `@/*` to `plos-app/src`, `~/*` for the app, Metro settings, ESLint allow-list | A validator and a pure rule are imported and bundled; a forbidden import fails lint |
| 2.3 | **Theme and primitives:** tokens generated from `globals.css`; native DESIGN §8 components | The drift test passes; components cover every state |
| 2.4 | **Shell, API client, sign-in:** tabs and More sheet; client with bearer, version header, envelope and error handling; sign-in, forgot password, sign-out | Unit tests for the client; owner signs in on the phone |
| 2.5 | **Local store and sync engine:** encrypted database, saved copy, queue, id mapping, conflicts, offline registry, background task, Sync and Sync issues screens | Unit tests cover order, temporary ids, retries and each conflict outcome |
| 2.6 | **CI and first APK:** `mobile.yml` builds, signs and publishes a release, then checks that GitHub's recorded SHA-256 of the APK matches its own | The owner installs the APK from the release |
| 2.7 | **In-app update:** Board notice, Settings → About, download, checksum, installer, "Update required" | The owner updates from one build to the next on the phone |

### M3: Daily loop
Board · Today (Plan your day) · Tasks · Inbox and Capture · Planning · Habits · Daily check-in and Journal · Approvals.

**Done when:** each screen has loading, empty, error and offline states; its changes are in the offline registry; the owner completes J2, J3 and J4 on the phone, once online and once in flight mode.

### M4: Life modules
Health · Finance (read, budgets, import with the file picker) · Businesses · Relations · Learning · Goals · Projects · Pillar pages · Focus and visions.

**Done when:** as M3, for J5, J6, J8 and J9.

### M5: Reflect, AI and settings
Weekly review · Chat (streamed) · Memory · About me · every Settings section · Onboarding.

**Done when:** as M3, for J1, J7 and J10. AI screens show "Needs a connection" offline.

### M6: Notifications
On-phone reminders for the six timed types; FCM registration and handling; the permission flow; deep links; device status in Settings.

**Done when:** unit tests check reminder times against the shared rules; the owner receives a timed reminder in flight mode and the server's test notification online.

### M7: Native extras
App lock · share into PLOS · home-screen widget.

**Done when:** the owner confirms each on the phone. If the widget needs Kotlin, stop and ask first.

### M8: Hardening
TalkBack and font-size pass · Maestro journeys on a CI emulator · start-up time · final security review · RUNBOOK complete.

**Done when:** CI is green including the journeys, and the owner signs off the release.

---

## V2 Phase 1: One PLOS on every screen (docs/plos_enhancement_V2.md §14)
| # | Task | Where | Done when |
|---|---|---|---|
| V1.1 | **Version check on edit forms.** Tasks, projects, goals, people, learning and businesses (queued), and habits, medicines, checkups and life events (online) send `expectedUpdatedAt`. After a stale `409` the item is read again: fields nobody else changed are sent once more, a field changed elsewhere is asked about. Quick actions send no version. Key dates, KPIs and visions have no edit form in the app | `lib/sync/edit.ts`, `features/shared/use-save-edit.ts`, `ChangedElsewhere.tsx` | Unit tests cover each outcome |
| V1.2 | **The same rule in the queue.** A queued edit keeps what it was made on (`outbox.base`). Only the clashing fields go to Sync issues; the rest is saved. Two edits of one item follow each other. Edits queued by 0.1.11 are sent as before | `lib/sync/outbox.ts`, `saved-item.ts`, `lib/store/database.ts` | `outbox-edits.test.ts` passes |
| V1.3 | **Settings keep unsaved edits** on a refresh: notifications, quiet hours, work week | `features/settings/` | Unit test of the form |
| V1.4 | **Approvals decided on the Board**, with Review for money, health and people (FR-APR-03) | `features/board/ApprovalsCard.tsx`, `features/approvals/use-decisions.ts` | Unit test of the rule; the owner decides one of each on the phone |
| V1.5 | **Tablets, from 700 dp:** Tasks and Approvals with the open item beside the list; the Board in two columns. The bottom tabs stay (DESIGN §17.1). Below 700 dp nothing changes | `features/shell/SplitView.tsx` | The owner checks portrait, landscape and split screen |
| V1.6 | **Saving can't touch another form.** An answer counts only for the opening of the form it was sent from; while a save is under way its fields and closing wait, 60 s at most. A proposal is decided once, and never by the second tap of a double tap; its card says what it sets | `features/shared/save-gate.ts`, `features/approvals/decision-guard.ts` | Unit tests of both |

**Turning a tablet:** the app targets Android 16 (`targetSdk` 36), which ignores the portrait lock on screens from 600 dp. The activity handles the turn itself, so nothing typed or open is lost, and phones stay portrait. Tablets on Android 15 or older stay portrait: turning them needs `expo-screen-orientation` (a new package, owner's approval) or Kotlin.

**Deploy order:** the server first, then the APK. An older server refuses an edit that names a version.

---

## V2 stories on the phone (docs/USER-STORIES-V2.md)
| Story | What changed | Check on the phone |
|---|---|---|
| **A-05** Sleep is asked in the morning | Plan your day, step "Day type", asks "How long did you sleep last night?" (saved through the check-in's offline change, only when changed). The health check-in has no sleep field; a line shows last night's sleep and opens Plan your day. A check-in queued by an older version is still sent | Enter "7,5" and continue, then look at Health and the web; TalkBack reads the field and its unit; the evening reminder still comes when only sleep was logged |
| **B-06** Search on the phone | A search button on the Board and **Search** at the top of More open a full screen: Go to, Create, results grouped by kind and the last five searches. An Inbox result opens that item, a journal result that day; anything without a screen opens the website | Tap search on the Board: is the keyboard up? Search a word from a task, an inbox item and a journal day and open each; open a Library result (the app's Library, since C-06). Turn the network off: "Search needs a connection", with the recent searches; clear them; sign out and in again. TalkBack on the button, a result and the result count; dark and light; a tablet |
| **B-07** Long notes | Capture takes 100,000 characters (Enter starts a line, Capture saves) and never cuts a paste. A long note's row ends with "…" and opens its full text, saved once opened; it can't become a task or project. Waiting changes are named by the first 80 characters | Paste a very long note offline, send it and compare it on the web; open it with and without a connection; scroll and type in it; TalkBack on the row and its menu; a tablet |
| **B-08** Photos and PDFs | Sharing pictures or PDFs (one or several) opens Capture with the files, an optional text and **Add file**; the item is saved first, then the files, with **Try again** on a failure. Inbox items show their file count and open the files. An item with files can't become a task or project. Online only; no new permission or package. A new APK is needed (the share filters are in the manifest) | Is PLOS in the share list of Gallery, Files, Google Photos and a PDF viewer, for one and for several files? (Only a phone shows this.) Share a screenshot, then three photos together, then a PDF, and check them and the names on the web; share a file from the phone's own Files app and from Downloads. A CSV still opens the import; text and a link still work, offline too. Flight mode: share a photo ("Files need a connection"), then reconnect. Turn the connection off during an upload, then **Try again**; close the app during an upload and compare the Inbox with the web. A HEIC photo and a 12 MB PDF are refused with the reason. With App lock on, share and check nothing shows before unlocking. **Add file**, with App lock on too. Open a file from the Inbox. TalkBack on a file row, Remove and the progress; 200% font; both themes; a tablet |
| **C-04** Promises to people | A person's screen has "Promised": their open tasks and the last five kept, with **Add a promise** and ticking through the existing queued task changes, waiting ones laid over the saved answer (`features/relations/waiting.ts`). Log contact offers the open ones to tick. The People list shows how many are open | In flight mode add a promise, tick another and log a contact with one ticked; reconnect and compare with the web. TalkBack on a promise row and on the ticks in Log contact; both themes; Back with a typed promise asks before discarding |
| **C-06** The Library on the phone | More → **Library**: All, Notes, Decisions, Resources and search (offline it searches what is saved and says so). An item opens to be read with its formatting, files and related items; adding, editing and deleting work offline. A long item never opened shows its start and can't be edited until the whole text is loaded. **To Library** is in the Inbox (online). A Library search result now opens in the app. Side by side from 700 dp. No server change, new package or permission | Open the Library online, then in flight mode: read a short item and one opened before; open a long one never opened ("The rest needs a connection", Edit off). In flight mode add an item, edit it, add another and delete it; reconnect and compare with the web. Change one field of an item on the web and another on the phone offline (both kept); the same field (Sync issues asks). "To Library" with a short link, a long note and an item with a photo; check the text is complete on the web. Turn a tablet while editing; Back and another row with typed text ask. TalkBack on the list, headings, a link and the switch; 200% font; both themes |
| Review fixes (after C-06) | A share isn't taken again when Android brings the app back. Sheets with typed text ask before closing. A long checklist shows in parts. A converted long note only deletes. A bad link shows its field whatever the type | **Share once:** share a photo, capture it, then end PLOS (Developer options → "Don't keep activities", or leave it until Android ends it) and reopen it from Recents: Capture must not open again. Then share the same photo again: it must open. Also try a share while PLOS was ended in the background, and note whether Capture opens. Type in "Edit person" and one add sheet, press Back, swipe and tap outside: each asks. Open a long checklist from the Library and use Show more with TalkBack. Open a converted long note from Related |

---

## Not in R3
iOS · Google Play · Expo account services · on-device AI · an on-phone replica database · product features the web app doesn't have · a production build before the owner asks for it.

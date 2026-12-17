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

## Not in R3
iOS · Google Play · Expo account services · on-device AI · an on-phone replica database · product features the web app doesn't have · a production build before the owner asks for it.

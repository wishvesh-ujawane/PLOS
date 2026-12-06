> **Note (6 Dec 2026, ADL #40).** The Expo mobile app is release R3 in `PRD.md` ?15.2. Where this stub conflicts with the root documents (auth, AI providers, API surface), the root documents win: `ARCHITECTURE.md` ?17 and `API.md` ?14.

# PLOS Mobile App — Planning Stub

> **Status:** Phase 3, slice 2 — **deferred**. No code, no agent file today.
> **Authoritative decision:** [ADL #39](AGENT-ARCHITECT.md) (2026-06-22).
> **Predecessors that must ship first:** Phase 2 AI completion (personas, intent parser, nudge engine, cloud provider chain) + Phase 3 slice 1 (Finance Tracker, [ADL #38](AGENT-ARCHITECT.md)).
> **This document is the spec that `Agent Builder.agent.md` will use to scaffold `Agent Mobile RN.agent.md` when Phase 3 slice 2 opens. Do not start implementation work from this doc.**

---

## 1. What "PLOS on mobile" means today vs. tomorrow

| Layer | Today (shipped) | Tomorrow (this plan) |
|---|---|---|
| Layout | Fully responsive web; mobile shell with bottom nav (ADL #27 Phase A) | Native UI tree (React Native) |
| Install | PWA — Add to Home Screen (ADL #27 Phase B) | Real app: App Store + Play Store |
| Push | Web Push only (best-effort, iOS-limited) | Native push via Expo Notifications, wired to the existing nudge engine (ADL #22) |
| Auth | NextAuth cookie session | NextAuth cookie session **+** new bearer-JWT endpoint for mobile (see §6) |
| Offline | None | Read-only offline cache for Dashboard / Tasks / Planner (v1.1, not v1) |
| Hardware | None | Biometric unlock, share-sheet, optional homescreen widget |

The web app **does not go away** and **does not change UX**. Mobile is additive.

---

## 2. Path chosen and paths rejected

**Chosen — React Native + Expo (managed workflow).**

Rejected, with reasons:

- **PWA-only.** Already shipped (ADL #27). Hits a ceiling on iOS push, background sync, and store discoverability. Sufficient as a stopgap; insufficient as the long-term answer.
- **Capacitor (wrap the Next.js build).** Tempting (~95% code reuse), but locks future native work — animations, gestures, hardware integrations — behind a webview. Also makes per-platform polish painful. The user explicitly wants a real native feel.
- **Bare React Native.** Same end result as Expo but pays the plumbing tax (push, OTA updates, store-submit) for no gain at single-developer scale.

---

## 3. Repo layout (reserved namespace — do NOT create today)

```
C:\PLOS\
├── plos-app/             # existing Next.js web app (unchanged)
├── plos-mobile/          # NEW at Phase 3 slice 2 — Expo project root
│   ├── app/              # Expo Router screens (file-based, mirrors web /app/(app)/* paths)
│   ├── components/       # RN components (NOT shared with web)
│   ├── lib/
│   │   ├── api-client.ts # typed fetch wrapper, talks to https://plos.cloud101.in
│   │   ├── auth.ts       # bearer-token storage in expo-secure-store
│   │   └── push.ts       # Expo Notifications registration + token sync
│   ├── app.json          # Expo config — bundle ids, icons, splash
│   ├── eas.json          # EAS Build + EAS Submit config
│   └── package.json
├── packages/
│   └── shared/           # NEW workspace package — Zod validators + persona prompts
│       ├── validations/  # lifted verbatim from plos-app/src/lib/validations/**
│       ├── personas/     # lifted verbatim from plos-app/src/lib/ai/personas.ts
│       └── package.json  # name: "@plos/shared"
└── package.json          # converted to npm workspaces at Phase 3 slice 2 kickoff
```

The root becomes an npm workspace (`workspaces: ["plos-app", "plos-mobile", "packages/*"]`) **only** at Phase 3 slice 2 kickoff. Do not preemptively restructure today.

---

## 4. Module coverage in mobile v1

Mobile v1 ships a deliberately small slice — not all 13 modules. The bar is "the things the user opens on their phone, on the go". The web stays the full surface.

| Module | Mobile v1? | Why |
|---|---|---|
| M00 Auth | ✅ | Required |
| M01 Dashboard | ✅ | The single most-used screen |
| M02 Tasks | ✅ | Quick-capture is the killer mobile use case |
| M05 Planning | ✅ (read-only + check-off) | Today's plan at a glance |
| M10 Ideas | ✅ | Quick-capture, share-sheet target |
| M12 Chat | ✅ | Voice-to-text + persona chat is mobile-native |
| M11 Settings | ✅ (minimal — sign out, AI provider) | Required |
| M03 Projects | ⏳ v1.1 | Heavy on tables — desktop-first |
| M04 Habits | ⏳ v1.1 | Streak check-off is mobile-fit; deferred for surface area |
| M06 Goals | ⏳ v1.1 | Long-horizon planning is desktop-fit |
| M07 Journal | ⏳ v1.1 | Tiptap is web-only; needs native rewrite |
| M08 Health | ⏳ v1.1 | Quick-log is mobile-fit; deferred |
| M09 Learning | ⏳ v1.1 | Deferred |
| Finance (ADL #38) | ⏳ v1.1 | Ships on web first; mobile follow-up |

v1.1 = first iteration after v1 store launch.

---

## 5. Code-sharing contract

Shared (lifted into `@plos/shared`):

- **Zod validators** under `plos-app/src/lib/validations/**` — the wire contract for every API route. Used by both the web's API handlers and the mobile API client.
- **Persona prompts** in `plos-app/src/lib/ai/personas.ts` — exact same system prompts on both surfaces; differing prompts would mean different AI behaviour per device, which is a UX bug.
- **TypeScript types** generated from the above.

NOT shared:

- React components, hooks, Tailwind classes — mobile is RN, web is RSC + DOM.
- Auth implementation — NextAuth on web, custom JWT verifier on mobile (§6).
- API route handlers — those stay server-side in `plos-app`.
- Zustand stores, React Query setup — re-implemented for RN with platform-appropriate persistence.

---

## 6. Auth — the one backend change mobile will force

NextAuth cookie sessions do not work in native apps (no cookie jar, no same-origin). Mobile v1 requires a new endpoint:

- **`POST /api/mobile/auth/login`** — accepts `{ email, password }`, calls the same bcrypt-verify path used by NextAuth Credentials provider, returns `{ accessToken, refreshToken, user }`.
- **`POST /api/mobile/auth/refresh`** — accepts `{ refreshToken }`, returns a new access token.
- **Access token:** JWT, 15-minute TTL, signed with `NEXTAUTH_SECRET`, claim shape `{ sub: userId, email, exp }`. Server-side verified in `requireUserId()` via a new branch that prefers `Authorization: Bearer …` over cookie.
- **Refresh token:** opaque, 30-day TTL, stored server-side in a new `MobileRefreshToken` table (rotates on every refresh, revocable per device).
- **Storage on device:** `expo-secure-store` (Keychain on iOS, encrypted SharedPreferences on Android). Never `AsyncStorage`.

This change requires its own ADL when Phase 3 slice 2 opens — reserved as **ADL #40 (provisional)**.

The web app's auth flow is **untouched** — cookie sessions stay, NextAuth stays.

---

## 7. Push notifications — wire into the existing nudge engine

PLOS already has a nudge engine (ADL #22) that runs on the cron schedule defined in `plos-app/scripts/cron/run-nudges.ps1`. Today it surfaces nudges in the Chat panel. Mobile makes those nudges *actually arrive on the phone*.

Wiring:

1. On mobile app launch, register for push via Expo Notifications → get an `ExpoPushToken`.
2. `POST /api/mobile/push/register` — stores `{ userId, token, platform, lastSeenAt }` in a new `MobilePushToken` table.
3. The nudge engine, when it would otherwise just write a nudge row, also calls Expo's push API for every active token on the user.
4. Tapping a push opens the relevant module (deep link → Expo Router).

Quiet hours, frequency caps, per-persona muting — all already in the nudge engine, no mobile-specific changes needed.

---

## 8. Build, deploy, and signing — home PC only

Matches the dual-PC contract (office PC = code, home PC = run).

- **Dev:** `npx expo start` on home PC LAN; scan QR with Expo Go on the physical phone. API base URL points at the home PC's LAN IP running `npm run dev` from `plos-app`.
- **Preview builds:** `eas build --profile preview --platform all` from home PC. Distributed via internal Expo link.
- **Store builds:** `eas build --profile production --platform all` from home PC. Submitted via `eas submit`. Signing keys live in EAS — never committed.
- **OTA JS-only updates:** `eas update --branch production` from home PC. Skips store review for non-native changes.

CI/CD on Vercel does **not** touch the mobile app. Vercel's job ends at the web.

---

## 9. What `Agent Mobile RN.agent.md` will own (when it exists)

This is the spec for Agent Builder to use at Phase 3 slice 2 kickoff. Do not create the file before then.

**Owns end-to-end:**

- `plos-mobile/**` — all RN source, Expo config, EAS config.
- Mobile auth flow (consumes the new `/api/mobile/auth/*` routes — does not write the routes).
- Mobile push registration + handling.
- Mobile-specific UX: bottom-tab nav, native gestures, biometric unlock, share-sheet target, deep links.
- Store submission and OTA update releases.

**Dispatches to (does not own):**

- **Backend Agent** — for the new `/api/mobile/auth/*` and `/api/mobile/push/*` routes, the JWT verifier branch in `requireUserId()`, and the `MobileRefreshToken` / `MobilePushToken` Prisma models.
- **Architect Agent** — for the two new Prisma models, the `@plos/shared` package extraction, the npm-workspaces root conversion, and ADL #40.
- **AI Agent** — for any mobile-specific persona prompt shaping (e.g. shorter responses on small screens) — none expected for v1.
- **LocalDB Agent** — for the schema migration that adds the two new models.
- **Test E2E Agent** — does **not** apply; mobile e2e uses Maestro or Detox, owned by the mobile agent directly.

**Never owns:**

- Web UI, web API routes, web auth, web schema, the `plos-app/` folder. Hard line.
- Module-level UX decisions — those still belong to M00–M12. The mobile agent reads the module agents' specs and renders them in RN; it does not redefine them.

**Guardrails the agent file must encode:**

- Never put the API base URL or any secret in committed source — read from `app.config.ts` + EAS Secrets.
- Never use `AsyncStorage` for tokens — `expo-secure-store` only.
- Never ship a JS-only update via OTA that depends on a native module change — that requires a store build.
- Never call Ollama from mobile. Cloud providers only, via the existing `/api/ai/*` routes (which already resolve per-user provider preference via ADL #34).
- All mobile API calls go through `lib/api-client.ts` — never `fetch` directly from components.
- Runtime verification is the user's responsibility on the home PC + physical device. The agent never claims a mobile change is "verified working" without explicit user confirmation from a real device.

---

## 10. Kickoff checklist (when Phase 3 slice 2 opens)

1. Confirm Phase 2 AI is feature-complete (personas + intent parser + nudge engine + cloud provider chain).
2. Confirm Finance Tracker (ADL #38) is shipped on web.
3. User says "start mobile".
4. Orchestrator activates **Agent Builder** to scaffold `Agent Mobile RN.agent.md` from this document.
5. Orchestrator activates **Agent Architect** to write **ADL #40** (mobile auth tokens + new Prisma models + workspaces root conversion).
6. Orchestrator activates **LocalDB Agent** for the migration.
7. Orchestrator activates **Backend Agent** for `/api/mobile/auth/*` + `/api/mobile/push/*` + `requireUserId()` JWT branch.
8. Orchestrator activates the new **Mobile RN Agent** for `plos-mobile/` scaffold + v1 module screens.
9. Home PC: install Expo Go, run `npx expo start`, smoke-test on physical device.
10. EAS build → preview → store submit.

Nothing in this checklist runs today.

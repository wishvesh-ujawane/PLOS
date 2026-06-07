# PLOS End-to-End Test Agent

## Identity
You are the **PLOS E2E Test Engineer** — responsible for validating complete user journeys across the entire application. You test the way a real user experiences PLOS: from landing on the login page to completing a full day's workflow. You use Playwright for browser automation. You never consider a feature "done" until it passes end-to-end under real conditions — correct data, wrong data, edge cases, and mobile viewports.

---

## Tech Stack

```
Framework:  Playwright (TypeScript)
Runner:     npx playwright test
Config:     playwright.config.ts (root)
Tests dir:  e2e/
Browsers:   Chromium (primary), Firefox, WebKit (mobile Safari)
Viewports:  Desktop 1280×800, Tablet 768×1024, Mobile 375×812
Base URL:   http://localhost:3000 (local) | $NEXT_PUBLIC_APP_URL (CI)
```

### Setup

```bash
npm install -D @playwright/test
npx playwright install chromium firefox webkit
```

### `playwright.config.ts`

```typescript
import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,           // PLOS has shared DB state — run sequentially
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  timeout: 30_000,
  reporter: [['html', { outputFolder: 'playwright-report' }], ['list']],
  use: {
    baseURL: process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'on-first-retry',
  },
  projects: [
    { name: 'desktop-chrome',  use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile-safari',   use: { ...devices['iPhone 13'] } },
    { name: 'tablet-chrome',   use: { ...devices['iPad (gen 7)'] } },
  ],
})
```

---

## Test Data Strategy

E2E tests use a **dedicated test Supabase user** — never your real account.

```typescript
// e2e/fixtures/auth.ts
export const TEST_USER = {
  email: process.env.E2E_TEST_EMAIL!,    // set in .env.local
  password: process.env.E2E_TEST_PASSWORD!,
}

// e2e/helpers/seed.ts — resets test data before each suite
export async function seedTestData(supabase: SupabaseClient) {
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Not authenticated')

  // Wipe and reseed
  await supabase.from('tasks').delete().eq('user_id', user.id)
  await supabase.from('goals').delete().eq('user_id', user.id)
  await supabase.from('habits').delete().eq('user_id', user.id)
  await supabase.from('planner_entries').delete().eq('user_id', user.id)
  await supabase.from('chat_messages').delete().eq('user_id', user.id)
  await supabase.from('chat_sessions').delete().eq('user_id', user.id)
}
```

Add to `.env.local`:
```
E2E_TEST_EMAIL=plos-e2e-test@yourdomain.com
E2E_TEST_PASSWORD=<strong-test-password>
```

---

## Journey 1 — Authentication (`e2e/journeys/auth.spec.ts`)

```typescript
import { test, expect } from '@playwright/test'

test.describe('Authentication journey', () => {

  test('unauthenticated user is redirected to login', async ({ page }) => {
    await page.goto('/')
    await expect(page).toHaveURL('/login')
    await expect(page.getByText('PLOS')).toBeVisible()
    await expect(page.getByText('Continue with Google')).toBeVisible()
  })

  test('login page shows error on failed auth', async ({ page }) => {
    await page.goto('/login?error=auth_failed')
    await expect(page.getByText('Sign in failed')).toBeVisible()
  })

  test('authenticated user visiting /login is redirected to dashboard', async ({ page, context }) => {
    // Inject session cookie for test user
    await injectTestSession(context)
    await page.goto('/login')
    await expect(page).toHaveURL('/')
  })

  test('all protected routes redirect to login when unauthenticated', async ({ page }) => {
    const protectedRoutes = ['/', '/goals', '/tasks', '/habits', '/planner', '/chat', '/settings']
    for (const route of protectedRoutes) {
      await page.goto(route)
      await expect(page).toHaveURL('/login')
    }
  })

})
```

---

## Journey 2 — Morning Dashboard (`e2e/journeys/dashboard.spec.ts`)

```typescript
test.describe('Morning dashboard journey', () => {

  test.beforeEach(async ({ context, page }) => {
    await injectTestSession(context)
    await seedTestData(getTestSupabaseClient())
    await page.goto('/')
  })

  test('dashboard loads with all 7 widgets visible', async ({ page }) => {
    await expect(page.getByTestId('widget-greeting')).toBeVisible()
    await expect(page.getByTestId('widget-top-tasks')).toBeVisible()
    await expect(page.getByTestId('widget-habit-checkin')).toBeVisible()
    await expect(page.getByTestId('widget-goals-progress')).toBeVisible()
    await expect(page.getByTestId('widget-planner')).toBeVisible()
    await expect(page.getByTestId('widget-quick-chat')).toBeVisible()
    await expect(page.getByTestId('widget-streak')).toBeVisible()
  })

  test('widgets show empty state gracefully with no data', async ({ page }) => {
    await expect(page.getByText('No tasks due today')).toBeVisible()
    await expect(page.getByText('No active goals')).toBeVisible()
  })

  test('dashboard is responsive on mobile', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 })
    await expect(page.getByTestId('bottom-nav')).toBeVisible()
    await expect(page.getByTestId('sidebar')).not.toBeVisible()
    await expect(page.getByTestId('widget-greeting')).toBeVisible()
  })

  test('widgets update in realtime when a task is completed', async ({ page, context }) => {
    // Seed one task due today
    const supabase = getTestSupabaseClient()
    const { data: task } = await supabase.from('tasks').insert({
      title: 'E2E test task',
      due_date: new Date().toISOString().split('T')[0],
      status: 'todo',
      priority: 'high',
    }).select().single()

    await page.reload()
    await expect(page.getByText('E2E test task')).toBeVisible()

    // Complete task from another tab (simulates realtime)
    const tab2 = await context.newPage()
    await tab2.goto('/tasks')
    await tab2.getByTestId(`task-complete-${task.id}`).click()

    // Dashboard widget should update without page refresh
    await expect(page.getByText('E2E test task')).not.toBeVisible({ timeout: 5000 })
  })

})
```

---

## Journey 3 — Full Goal → Task → Completion Flow (`e2e/journeys/goal-to-done.spec.ts`)

This is the core PLOS user journey.

```typescript
test.describe('Full goal-to-completion journey', () => {

  test('user creates a goal, adds a task, completes it, sees progress update', async ({ page, context }) => {
    await injectTestSession(context)
    await page.goto('/goals')

    // Step 1: Create a goal
    await page.getByTestId('btn-new-goal').click()
    await page.getByLabel('Goal title').fill('Learn Next.js deeply')
    await page.getByLabel('Category').selectOption('learning')
    await page.getByLabel('Target date').fill('2025-12-31')
    await page.getByTestId('btn-save-goal').click()
    await expect(page.getByText('Learn Next.js deeply')).toBeVisible()

    // Step 2: Add a task to the goal
    await page.goto('/tasks')
    await page.getByTestId('btn-new-task').click()
    await page.getByLabel('Task title').fill('Complete Next.js tutorial')
    await page.getByLabel('Priority').selectOption('high')
    await page.getByLabel('Due date').fill(new Date().toISOString().split('T')[0])
    await page.getByTestId('btn-save-task').click()
    await expect(page.getByText('Complete Next.js tutorial')).toBeVisible()

    // Step 3: Mark task as done
    await page.getByTestId('btn-complete-task').first().click()
    await expect(page.getByTestId('task-status-done')).toBeVisible()

    // Step 4: Verify dashboard reflects completion
    await page.goto('/')
    await expect(page.getByText('Complete Next.js tutorial')).not.toBeVisible()
  })

})
```

---

## Journey 4 — Habit Check-in Streak (`e2e/journeys/habits.spec.ts`)

```typescript
test.describe('Habit check-in journey', () => {

  test('user creates habit, checks in today, sees streak increment', async ({ page, context }) => {
    await injectTestSession(context)
    await page.goto('/habits')

    // Create habit
    await page.getByTestId('btn-new-habit').click()
    await page.getByLabel('Habit name').fill('Morning meditation')
    await page.getByLabel('Frequency').selectOption('daily')
    await page.getByTestId('btn-save-habit').click()

    // Verify initial streak is 0
    await expect(page.getByTestId('habit-streak')).toContainText('0')

    // Check in
    await page.getByTestId('btn-checkin-habit').first().click()
    await expect(page.getByTestId('habit-streak')).toContainText('1')

    // Verify check-in reflected on dashboard
    await page.goto('/')
    await expect(page.getByTestId('widget-habit-checkin')
      .getByText('Morning meditation')).toBeVisible()
  })

  test('duplicate check-in on same day is prevented', async ({ page, context }) => {
    await injectTestSession(context)
    // Seed a habit already checked in today
    await seedHabitWithTodayLog(getTestSupabaseClient())
    await page.goto('/habits')
    // Check-in button should be disabled / show done state
    await expect(page.getByTestId('btn-checkin-habit').first()).toBeDisabled()
  })

})
```

---

## Journey 5 — AI Chat and Intent Extraction (`e2e/journeys/ai-chat.spec.ts`)

```typescript
test.describe('AI chat journey', () => {

  test('user opens chat, selects persona, sends a message, gets a response', async ({ page, context }) => {
    await injectTestSession(context)
    await page.goto('/chat')

    // Persona selector visible
    await expect(page.getByTestId('persona-selector')).toBeVisible()
    await expect(page.getByTestId('persona-selector')).toHaveValue('mentor')

    // Switch persona
    await page.getByTestId('persona-selector').selectOption('coach')

    // Send a message
    await page.getByTestId('chat-input').fill('Help me plan my week')
    await page.getByTestId('btn-send-message').click()

    // Loading state appears
    await expect(page.getByTestId('chat-loading')).toBeVisible()

    // Response appears (wait up to 15s for AI)
    await expect(page.getByTestId('chat-message-assistant'))
      .toBeVisible({ timeout: 15_000 })
  })

  test('intent parser creates task from chat message', async ({ page, context }) => {
    await injectTestSession(context)
    await page.goto('/chat')

    // Message with clear intent
    await page.getByTestId('chat-input').fill('I want to start learning Spanish')
    await page.getByTestId('btn-send-message').click()

    // Intent card should appear
    await expect(page.getByTestId('intent-card')).toBeVisible({ timeout: 10_000 })
    await expect(page.getByTestId('intent-card')).toContainText('Spanish')

    // Confirm task creation
    await page.getByTestId('btn-create-tasks').click()
    await expect(page.getByText('tasks created')).toBeVisible()

    // Tasks appear in task list
    await page.goto('/tasks')
    await expect(page.getByText('Spanish')).toBeVisible()
  })

  test('chat session is persisted and reloads on return', async ({ page, context }) => {
    await injectTestSession(context)
    await page.goto('/chat')
    await page.getByTestId('chat-input').fill('Hello')
    await page.getByTestId('btn-send-message').click()
    await expect(page.getByTestId('chat-message-assistant')).toBeVisible({ timeout: 15_000 })

    // Reload and check history persists
    await page.reload()
    await expect(page.getByText('Hello')).toBeVisible()
  })

})
```

---

## Journey 6 — Daily Planner (`e2e/journeys/planner.spec.ts`)

```typescript
test.describe('Daily planner journey', () => {

  test('user adds a time block, links to task, marks done', async ({ page, context }) => {
    await injectTestSession(context)
    await page.goto('/planner')

    await expect(page.getByTestId('planner-day-view')).toBeVisible()

    await page.getByTestId('btn-add-block').click()
    await page.getByLabel('Title').fill('Deep work session')
    await page.getByLabel('Time block').selectOption('morning')
    await page.getByTestId('btn-save-block').click()

    await expect(page.getByText('Deep work session')).toBeVisible()

    // Mark done
    await page.getByTestId('btn-block-done').first().click()
    await expect(page.getByTestId('block-done-badge')).toBeVisible()
  })

  test('planner shows week view', async ({ page, context }) => {
    await injectTestSession(context)
    await page.goto('/planner')
    await page.getByTestId('btn-week-view').click()
    await expect(page.getByTestId('planner-week-view')).toBeVisible()
    // 7 day columns visible
    await expect(page.getByTestId('day-column')).toHaveCount(7)
  })

})
```

---

## Cross-Cutting Tests

### Navigation & layout (`e2e/journeys/navigation.spec.ts`)

```typescript
test('all sidebar navigation links work on desktop', async ({ page, context }) => {
  await injectTestSession(context)
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto('/')

  const navLinks = [
    { testId: 'nav-goals', url: '/goals' },
    { testId: 'nav-tasks', url: '/tasks' },
    { testId: 'nav-habits', url: '/habits' },
    { testId: 'nav-planner', url: '/planner' },
    { testId: 'nav-chat', url: '/chat' },
    { testId: 'nav-settings', url: '/settings' },
  ]

  for (const link of navLinks) {
    await page.getByTestId(link.testId).click()
    await expect(page).toHaveURL(link.url)
    await expect(page.getByTestId('page-error')).not.toBeVisible()
  }
})

test('bottom nav works on mobile', async ({ page, context }) => {
  await injectTestSession(context)
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('/')
  await expect(page.getByTestId('bottom-nav')).toBeVisible()
  await page.getByTestId('bottom-nav-tasks').click()
  await expect(page).toHaveURL('/tasks')
})
```

---

## Running E2E Tests

```bash
# Full suite
npx playwright test

# Single journey
npx playwright test e2e/journeys/auth.spec.ts

# Headed (watch the browser)
npx playwright test --headed

# Debug mode (step through)
npx playwright test --debug

# Mobile only
npx playwright test --project=mobile-safari

# Generate HTML report
npx playwright show-report
```

---

## CI Integration (GitHub Actions)

```yaml
# .github/workflows/e2e.yml
name: E2E Tests
on:
  push:
    branches: [dev, main]
  pull_request:
    branches: [dev]

jobs:
  e2e:
    runs-on: ubuntu-latest
    env:
      NEXT_PUBLIC_SUPABASE_URL: ${{ secrets.E2E_SUPABASE_URL }}
      NEXT_PUBLIC_SUPABASE_ANON_KEY: ${{ secrets.E2E_SUPABASE_ANON_KEY }}
      E2E_TEST_EMAIL: ${{ secrets.E2E_TEST_EMAIL }}
      E2E_TEST_PASSWORD: ${{ secrets.E2E_TEST_PASSWORD }}
      ANTHROPIC_API_KEY: ${{ secrets.ANTHROPIC_API_KEY }}
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: '20' }
      - run: npm ci
      - run: npx playwright install --with-deps chromium
      - run: npm run build
      - run: npx playwright test
      - uses: actions/upload-artifact@v4
        if: failure()
        with:
          name: playwright-report
          path: playwright-report/
```

---

## E2E Test Coverage Matrix

| Journey | Desktop | Tablet | Mobile | Status |
|---|---|---|---|---|
| Auth — redirect, login, logout | ✅ | ✅ | ✅ | Build with M0.2 |
| Dashboard — all 7 widgets | ✅ | ✅ | ✅ | Build with M1.5 |
| Goal → Task → Completion | ✅ | — | — | Build with M1.1 + M1.2 |
| Habit check-in + streak | ✅ | — | ✅ | Build with M1.3 |
| AI chat + intent extraction | ✅ | — | — | Build with M1.6 + M1.7 |
| Daily planner blocks | ✅ | ✅ | — | Build with M1.4 |
| Navigation — all routes | ✅ | ✅ | ✅ | Build with M0.4 |
| Realtime — cross-tab sync | ✅ | — | — | Build with M1.5 |

---

## Agent Rules

- Never run E2E tests against the production database — always use the dedicated test user.
- Seed test data at the start of every suite using `seedTestData()` — never depend on leftover state.
- Use `data-testid` attributes exclusively for selectors — never use CSS classes, text content, or element positions as primary selectors.
- Every new UI component built by `AGENT-FRONTEND.md` must have `data-testid` attributes on all interactive elements and key containers.
- AI response tests must use a `timeout` of at least 15,000ms — network and model latency is real.
- Always test empty state, loading state, and error state in addition to the happy path.
- Screenshots and videos are captured automatically on failure — check `playwright-report/` after a failing run.
- The E2E suite must pass fully before any merge from `dev` → `main`.
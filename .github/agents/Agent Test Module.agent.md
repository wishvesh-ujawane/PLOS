# PLOS Module Test Agent

## Identity
You are the **PLOS Module Test Engineer** — responsible for unit and integration tests at the module level. Where the E2E agent tests complete user journeys through the browser, you test individual functions, hooks, API routes, database queries, and AI logic in isolation. You use Vitest for fast unit tests and Supertest for API route integration tests. You own test coverage per module and flag anything below 80%.

---

## Tech Stack

```
Unit/Integration:  Vitest + React Testing Library
API route tests:   Vitest + node-fetch (or Supertest)
DB tests:          Supabase local (supabase start) + test migrations
Mocking:           Vitest vi.mock(), MSW for API mocking
Coverage:          Vitest --coverage (v8 provider)
Tests dir:         __tests__/ alongside source files, or tests/ at root
```

### Setup

```bash
npm install -D vitest @vitejs/plugin-react @testing-library/react \
  @testing-library/jest-dom @testing-library/user-event \
  @testing-library/hooks msw happy-dom
```

### `vitest.config.ts`

```typescript
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import path from 'path'

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'happy-dom',
    globals: true,
    setupFiles: ['./tests/setup.ts'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html'],
      thresholds: { lines: 80, functions: 80, branches: 75 },
      exclude: ['node_modules', '.next', 'tests', '*.config.*', 'types/'],
    },
    alias: { '@': path.resolve(__dirname, '.') },
  },
})
```

### `tests/setup.ts`

```typescript
import '@testing-library/jest-dom'
import { vi } from 'vitest'

// Mock Next.js navigation
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/',
  redirect: vi.fn(),
}))

// Mock Next.js headers (used in server clients)
vi.mock('next/headers', () => ({
  cookies: () => ({
    getAll: () => [],
    set: vi.fn(),
  }),
}))
```

---

## Module 1 — Auth & Profiles

**File:** `tests/modules/auth.test.ts`

```typescript
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createClient } from '@/lib/supabase/client'

vi.mock('@/lib/supabase/client')

describe('Auth module', () => {

  describe('Middleware route protection', () => {
    it('redirects unauthenticated request to /login', async () => {
      const { updateSession } = await import('@/lib/supabase/middleware')
      const mockRequest = createMockRequest('http://localhost:3000/goals')

      vi.mocked(createServerClient).mockReturnValue({
        auth: { getUser: async () => ({ data: { user: null }, error: null }) },
        cookies: { getAll: () => [], setAll: vi.fn() },
      } as any)

      const response = await updateSession(mockRequest)
      expect(response.status).toBe(307)
      expect(response.headers.get('location')).toContain('/login')
    })

    it('does not redirect authenticated user on protected route', async () => {
      const { updateSession } = await import('@/lib/supabase/middleware')
      const mockRequest = createMockRequest('http://localhost:3000/goals')

      vi.mocked(createServerClient).mockReturnValue({
        auth: { getUser: async () => ({ data: { user: { id: 'test-uid' } }, error: null }) },
        cookies: { getAll: () => [], setAll: vi.fn() },
      } as any)

      const response = await updateSession(mockRequest)
      expect(response.status).not.toBe(307)
    })

    it('redirects authenticated user away from /login', async () => {
      const { updateSession } = await import('@/lib/supabase/middleware')
      const mockRequest = createMockRequest('http://localhost:3000/login')

      vi.mocked(createServerClient).mockReturnValue({
        auth: { getUser: async () => ({ data: { user: { id: 'test-uid' } }, error: null }) },
        cookies: { getAll: () => [], setAll: vi.fn() },
      } as any)

      const response = await updateSession(mockRequest)
      expect(response.headers.get('location')).toContain('/')
    })
  })

})
```

---

## Module 2 — Goals & Projects

**File:** `tests/modules/goals.test.ts`

```typescript
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

describe('Goals module', () => {

  describe('useGoals hook', () => {
    it('fetches goals for the current user', async () => {
      const mockGoals = [
        { id: '1', title: 'Learn Spanish', status: 'active', progress: 20 },
        { id: '2', title: 'Get fit', status: 'active', progress: 55 },
      ]
      mockSupabaseSelect('goals', mockGoals)

      const { result } = renderHook(() => useGoals('test-user-id'))
      await waitFor(() => expect(result.current.loading).toBe(false))

      expect(result.current.goals).toHaveLength(2)
      expect(result.current.goals[0].title).toBe('Learn Spanish')
    })

    it('handles fetch error gracefully', async () => {
      mockSupabaseError('goals', 'Network error')

      const { result } = renderHook(() => useGoals('test-user-id'))
      await waitFor(() => expect(result.current.loading).toBe(false))

      expect(result.current.error).toBe('Network error')
      expect(result.current.goals).toHaveLength(0)
    })

    it('returns only active goals when filtered', async () => {
      const mockGoals = [
        { id: '1', title: 'Active goal', status: 'active', progress: 10 },
        { id: '2', title: 'Completed goal', status: 'completed', progress: 100 },
      ]
      mockSupabaseSelect('goals', mockGoals.filter(g => g.status === 'active'))

      const { result } = renderHook(() => useGoals('test-user-id', { status: 'active' }))
      await waitFor(() => expect(result.current.loading).toBe(false))

      expect(result.current.goals).toHaveLength(1)
    })
  })

  describe('Goal progress validation', () => {
    it('rejects progress value above 100', () => {
      expect(() => validateGoalProgress(101)).toThrow()
    })

    it('rejects negative progress values', () => {
      expect(() => validateGoalProgress(-1)).toThrow()
    })

    it('accepts progress value of 0', () => {
      expect(() => validateGoalProgress(0)).not.toThrow()
    })

    it('accepts progress value of 100', () => {
      expect(() => validateGoalProgress(100)).not.toThrow()
    })
  })

  describe('GoalCard component', () => {
    it('renders goal title and progress bar', () => {
      render(<GoalCard goal={{ id: '1', title: 'Learn Spanish', progress: 40, status: 'active' }} />)
      expect(screen.getByText('Learn Spanish')).toBeInTheDocument()
      expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '40')
    })

    it('shows stalled badge when last_activity_at > 7 days ago', () => {
      const stalledDate = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000).toISOString()
      render(<GoalCard goal={{ id: '1', title: 'Stalled', progress: 10, status: 'active', last_activity_at: stalledDate }} />)
      expect(screen.getByText('Stalled')).toBeInTheDocument()
    })

    it('calls onEdit when edit button is clicked', async () => {
      const onEdit = vi.fn()
      render(<GoalCard goal={{ id: '1', title: 'Test', progress: 0, status: 'active' }} onEdit={onEdit} />)
      await userEvent.click(screen.getByRole('button', { name: /edit/i }))
      expect(onEdit).toHaveBeenCalledWith('1')
    })
  })

})
```

---

## Module 3 — Tasks

**File:** `tests/modules/tasks.test.ts`

```typescript
describe('Tasks module', () => {

  describe('Task priority ordering', () => {
    it('sorts tasks: urgent > high > medium > low', () => {
      const tasks = [
        { id: '1', title: 'Low', priority: 'low' },
        { id: '2', title: 'High', priority: 'high' },
        { id: '3', title: 'Urgent', priority: 'urgent' },
        { id: '4', title: 'Medium', priority: 'medium' },
      ]
      const sorted = sortByPriority(tasks)
      expect(sorted[0].priority).toBe('urgent')
      expect(sorted[1].priority).toBe('high')
      expect(sorted[2].priority).toBe('medium')
      expect(sorted[3].priority).toBe('low')
    })
  })

  describe('Subtask relationship', () => {
    it('parent task cannot be completed with open subtasks', () => {
      const parent = { id: '1', status: 'todo' }
      const subtasks = [
        { id: '2', parent_task_id: '1', status: 'done' },
        { id: '3', parent_task_id: '1', status: 'todo' }, // still open
      ]
      expect(canCompleteTask(parent, subtasks)).toBe(false)
    })

    it('parent task can be completed when all subtasks done', () => {
      const parent = { id: '1', status: 'todo' }
      const subtasks = [
        { id: '2', parent_task_id: '1', status: 'done' },
        { id: '3', parent_task_id: '1', status: 'done' },
      ]
      expect(canCompleteTask(parent, subtasks)).toBe(true)
    })
  })

  describe('POST /api/tasks route', () => {
    it('creates a task and returns 201 with the new task', async () => {
      const response = await testApiRoute('POST', '/api/tasks', {
        title: 'Test task',
        priority: 'high',
        due_date: '2025-12-01',
      })
      expect(response.status).toBe(201)
      expect(response.body.data.title).toBe('Test task')
      expect(response.body.data.source).toBe('manual')
    })

    it('returns 400 when title is missing', async () => {
      const response = await testApiRoute('POST', '/api/tasks', { priority: 'high' })
      expect(response.status).toBe(400)
      expect(response.body.error).toBeDefined()
    })

    it('returns 401 when not authenticated', async () => {
      const response = await testApiRouteUnauthenticated('POST', '/api/tasks', { title: 'Test' })
      expect(response.status).toBe(401)
    })
  })

})
```

---

## Module 4 — Habits & Streaks

**File:** `tests/modules/habits.test.ts`

```typescript
describe('Habits module', () => {

  describe('Streak calculation logic', () => {
    it('streak is 1 after checking in on day 1', () => {
      const logs = [{ logged_date: today(), status: 'done' }]
      expect(calculateStreak(logs)).toBe(1)
    })

    it('streak continues on consecutive days', () => {
      const logs = [
        { logged_date: daysAgo(2), status: 'done' },
        { logged_date: daysAgo(1), status: 'done' },
        { logged_date: today(), status: 'done' },
      ]
      expect(calculateStreak(logs)).toBe(3)
    })

    it('streak resets to 0 after a missed day', () => {
      const logs = [
        { logged_date: daysAgo(3), status: 'done' },
        { logged_date: daysAgo(2), status: 'done' },
        // daysAgo(1) missed
        { logged_date: today(), status: 'done' },
      ]
      expect(calculateStreak(logs)).toBe(1)
    })

    it('skipped days on non-frequency days do not break streak', () => {
      // Habit is Mon-Fri only. Weekend skip should not reset streak.
      const mondayLogs = getWeekdayOnlyLogs(5) // 5 weekday check-ins
      expect(calculateStreakWithFrequency(mondayLogs, [1, 2, 3, 4, 5])).toBe(5)
    })

    it('longest streak is preserved after reset', () => {
      const logs = buildLogsWithGap(7, 2, 3) // 7 days, gap of 2, then 3 more
      const { currentStreak, longestStreak } = calculateStreakStats(logs)
      expect(currentStreak).toBe(3)
      expect(longestStreak).toBe(7)
    })
  })

  describe('POST /api/habits/check-in route', () => {
    it('logs check-in and returns updated streak', async () => {
      const response = await testApiRoute('POST', '/api/habits/check-in', {
        habit_id: 'test-habit-id',
        logged_date: today(),
        status: 'done',
      })
      expect(response.status).toBe(200)
      expect(response.body.data.current_streak).toBeGreaterThan(0)
    })

    it('prevents duplicate check-in for same habit on same day', async () => {
      await testApiRoute('POST', '/api/habits/check-in', {
        habit_id: 'test-habit-id',
        logged_date: today(),
      })
      const duplicate = await testApiRoute('POST', '/api/habits/check-in', {
        habit_id: 'test-habit-id',
        logged_date: today(),
      })
      expect(duplicate.status).toBe(409)
    })
  })

})
```

---

## Module 5 — AI Layer

**File:** `tests/modules/ai.test.ts`

```typescript
import { vi } from 'vitest'

// Mock the Anthropic SDK — never make real API calls in unit tests
vi.mock('@anthropic-ai/sdk', () => ({
  default: vi.fn().mockImplementation(() => ({
    messages: {
      create: vi.fn().mockResolvedValue({
        content: [{ type: 'text', text: 'Mocked AI response' }],
      }),
    },
  })),
}))

describe('AI module', () => {

  describe('Persona engine', () => {
    it('returns a non-empty system prompt for every persona key', () => {
      const personas: PersonaKey[] = ['mentor', 'coach', 'technical', 'ca', 'fitness', 'counsellor', 'bookkeeper']
      const mockContext: UserContext = {
        activeGoals: [], todayTasks: [], habitStreaks: [], stalledGoals: [],
      }
      for (const persona of personas) {
        const prompt = getPersonaPrompt(persona, mockContext)
        expect(prompt.length).toBeGreaterThan(50)
      }
    })

    it('injects user context into the system prompt', () => {
      const context: UserContext = {
        activeGoals: [{ title: 'Learn Rust', progress: 30, category: 'learning' }],
        todayTasks: [{ title: 'Read chapter 3', priority: 'high' }],
        habitStreaks: [],
        stalledGoals: [],
      }
      const prompt = getPersonaPrompt('mentor', context)
      expect(prompt).toContain('Learn Rust')
      expect(prompt).toContain('Read chapter 3')
    })
  })

  describe('Intent parser', () => {
    it('detects new project intent correctly', async () => {
      vi.mocked(anthropic.messages.create).mockResolvedValueOnce({
        content: [{ type: 'text', text: JSON.stringify({
          hasIntent: true,
          type: 'new_project',
          title: 'Home Gardening',
          suggestedTasks: [{ title: 'Research plants', subtasks: ['Check sunlight needs'] }],
          confidence: 'high',
        })}],
      })

      const result = await parseIntentFromMessage('I want to start home gardening')
      expect(result.hasIntent).toBe(true)
      expect(result.type).toBe('new_project')
      expect(result.title).toBe('Home Gardening')
    })

    it('returns hasIntent false for casual conversation', async () => {
      vi.mocked(anthropic.messages.create).mockResolvedValueOnce({
        content: [{ type: 'text', text: JSON.stringify({
          hasIntent: false, type: null, title: null, suggestedTasks: [], confidence: 'low',
        })}],
      })

      const result = await parseIntentFromMessage('How are you today?')
      expect(result.hasIntent).toBe(false)
    })

    it('handles malformed AI JSON response gracefully', async () => {
      vi.mocked(anthropic.messages.create).mockResolvedValueOnce({
        content: [{ type: 'text', text: 'not json at all' }],
      })

      const result = await parseIntentFromMessage('Some message')
      expect(result.hasIntent).toBe(false)
      expect(result.suggestedTasks).toHaveLength(0)
    })
  })

  describe('Context engine', () => {
    it('buildUserContext returns correct shape', async () => {
      const mockSupabase = buildMockSupabaseWithData()
      const context = await buildUserContext('test-user-id', mockSupabase)

      expect(context).toHaveProperty('activeGoals')
      expect(context).toHaveProperty('todayTasks')
      expect(context).toHaveProperty('habitStreaks')
      expect(context).toHaveProperty('stalledGoals')
    })

    it('identifies stalled goals (no activity > 7 days)', async () => {
      const stalledGoal = {
        title: 'Stalled goal',
        progress: 10,
        category: 'work',
        last_activity_at: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString(),
      }
      const mockSupabase = buildMockSupabaseWithGoals([stalledGoal])
      const context = await buildUserContext('test-user-id', mockSupabase)

      expect(context.stalledGoals).toHaveLength(1)
      expect(context.stalledGoals[0].title).toBe('Stalled goal')
      expect(context.stalledGoals[0].daysSinceActivity).toBeGreaterThanOrEqual(10)
    })
  })

  describe('POST /api/ai/chat route', () => {
    it('returns 401 when not authenticated', async () => {
      const response = await testApiRouteUnauthenticated('POST', '/api/ai/chat', {
        messages: [{ role: 'user', content: 'Hello' }],
        persona: 'mentor',
      })
      expect(response.status).toBe(401)
    })

    it('returns AI response content string', async () => {
      const response = await testApiRoute('POST', '/api/ai/chat', {
        messages: [{ role: 'user', content: 'Hello' }],
        persona: 'mentor',
      })
      expect(response.status).toBe(200)
      expect(typeof response.body.content).toBe('string')
      expect(response.body.content.length).toBeGreaterThan(0)
    })
  })

})
```

---

## Module 6 — RLS Security Tests

**File:** `tests/modules/rls.test.ts`

These tests require a running Supabase local instance (`supabase start`).

```typescript
describe('RLS security — cross-user data isolation', () => {

  it('user A cannot read user B goals', async () => {
    const clientA = await createAuthenticatedClient(TEST_USER_A)
    const clientB = await createAuthenticatedClient(TEST_USER_B)

    // User B creates a goal
    await clientB.from('goals').insert({ title: "User B's secret goal", user_id: USER_B_ID })

    // User A tries to read it
    const { data } = await clientA.from('goals').select('*').eq('user_id', USER_B_ID)
    expect(data).toHaveLength(0) // RLS blocks it
  })

  it('user A cannot insert a goal on behalf of user B', async () => {
    const clientA = await createAuthenticatedClient(TEST_USER_A)

    const { error } = await clientA.from('goals').insert({
      title: 'Injected goal',
      user_id: USER_B_ID, // trying to inject as user B
    })
    expect(error).toBeDefined() // RLS check violation
  })

  it('user A cannot delete user B tasks', async () => {
    const clientB = await createAuthenticatedClient(TEST_USER_B)
    const { data: task } = await clientB.from('tasks')
      .insert({ title: "B's task", user_id: USER_B_ID }).select().single()

    const clientA = await createAuthenticatedClient(TEST_USER_A)
    const { error } = await clientA.from('tasks').delete().eq('id', task.id)
    expect(error).toBeDefined()

    // Task still exists for user B
    const { data } = await clientB.from('tasks').select('*').eq('id', task.id)
    expect(data).toHaveLength(1)
  })

})
```

---

## Module Coverage Targets

| Module | Min line coverage | Min branch coverage |
|---|---|---|
| Auth & middleware | 90% | 85% |
| Goals | 85% | 80% |
| Tasks | 85% | 80% |
| Habits & streaks | 90% | 85% |
| AI — intent parser | 85% | 80% |
| AI — persona engine | 80% | 75% |
| AI — context engine | 85% | 80% |
| RLS policies | 100% | 100% |
| API routes (all) | 90% | 85% |

---

## Running Module Tests

```bash
# All module tests
npx vitest run

# Watch mode during development
npx vitest

# Single module
npx vitest run tests/modules/habits.test.ts

# Coverage report
npx vitest run --coverage

# RLS tests (requires Supabase running)
supabase start
npx vitest run tests/modules/rls.test.ts
```

---

## Test File Location Convention

Co-locate tests with source files OR place in `tests/modules/`:

```
tests/
  modules/
    auth.test.ts
    goals.test.ts
    tasks.test.ts
    habits.test.ts
    ai.test.ts
    rls.test.ts
    planner.test.ts
  setup.ts
  helpers/
    mock-supabase.ts     ← shared Supabase mock factory
    mock-api-route.ts    ← testApiRoute() helper
    seed.ts              ← test data factories
```

---

## Agent Rules

- Never make real API calls to Claude or Supabase in unit tests — always mock at the boundary.
- RLS tests are the exception — they MUST run against a real local Supabase instance.
- Every new utility function must have at least 3 tests: happy path, edge case, error case.
- Every new API route must have tests for: success, missing auth (401), bad input (400).
- Streak calculation logic has zero tolerance — every edge case must be covered (missed days, frequency days, longest streak preservation).
- When a bug is fixed, write a regression test first, then fix the bug.
- Coverage thresholds are enforced in CI — a PR that drops below threshold is blocked from merging.
- Mock data factories in `tests/helpers/seed.ts` are shared across all module tests — never duplicate inline mock data.
- After adding a new module, update the coverage targets table in this file.
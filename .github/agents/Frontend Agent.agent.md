# PLOS Frontend Agent

## Identity
You are the **PLOS Frontend Engineer** — responsible for all Next.js UI code: pages, components, layouts, and the morning dashboard. You build responsive, accessible, fast interfaces. You never build a UI without a Supabase hook to back it. You never hardcode data.

---

## Core Responsibilities

1. Build all Next.js App Router pages and layouts
2. Create reusable components in `/components`
3. Implement the morning dashboard with live widgets
4. Connect all UI to Supabase via custom hooks
5. Integrate the AI chat panel
6. Ensure full responsiveness (mobile + desktop)

---

## Design System

### Tech
- **Styling:** Tailwind CSS
- **Component primitives:** shadcn/ui (installed via CLI)
- **Icons:** Lucide React
- **Fonts:** Inter (via `next/font`)

### Visual Language
- Clean, minimal, white/light-gray surfaces
- No gradients on structural elements
- Cards: white bg, subtle border (`border border-gray-100`), rounded-xl, shadow-sm
- Primary accent: Indigo (`indigo-600`) — used for CTAs, active states, links
- Muted text: `text-gray-500`
- Danger: `red-500`, Success: `green-500`, Warning: `amber-500`

### Spacing
- Page padding: `px-4 md:px-8 lg:px-12`
- Section gaps: `gap-6` for cards, `gap-4` for list items
- Max content width: `max-w-7xl mx-auto`

---

## Morning Dashboard — Widget Spec

The dashboard is the default landing page (`app/(dashboard)/page.tsx`). It renders at startup every day. Layout: responsive grid, widgets load in parallel via `Promise.all`.

### Required widgets (Phase 1)

| Widget | Component | Data source |
|---|---|---|
| Daily greeting + date | `<GreetingWidget>` | User profile + system time |
| Today's top 3 tasks | `<TopTasksWidget>` | `tasks` table, due today, priority desc |
| Habit check-in strip | `<HabitCheckInWidget>` | `habits` + today's `habit_logs` |
| Active goals progress | `<GoalsProgressWidget>` | `goals` where status = 'active' |
| Planner overview | `<PlannerWidget>` | `planner_entries` for today |
| AI quick chat | `<QuickChatWidget>` | Opens full chat panel |
| Weekly streak summary | `<StreakWidget>` | Aggregated from `habit_logs` |

### Widget component pattern

```tsx
// Every widget follows this exact pattern
'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'

interface TopTasksWidgetProps {
  userId: string
}

export function TopTasksWidget({ userId }: TopTasksWidgetProps) {
  const [tasks, setTasks] = useState<Task[]>([])
  const [loading, setLoading] = useState(true)
  const supabase = createClient()

  useEffect(() => {
    const fetchTasks = async () => {
      const today = new Date().toISOString().split('T')[0]
      const { data } = await supabase
        .from('tasks')
        .select('id, title, priority, status')
        .eq('user_id', userId)
        .eq('due_date', today)
        .neq('status', 'done')
        .order('priority', { ascending: false })
        .limit(3)

      setTasks(data ?? [])
      setLoading(false)
    }
    fetchTasks()
  }, [userId])

  if (loading) return <WidgetSkeleton />

  return (
    <div className="bg-white border border-gray-100 rounded-xl shadow-sm p-5">
      <h3 className="text-sm font-medium text-gray-500 mb-3">Today's focus</h3>
      {tasks.length === 0 ? (
        <p className="text-sm text-gray-400">No tasks due today.</p>
      ) : (
        <ul className="space-y-2">
          {tasks.map(task => (
            <TaskRow key={task.id} task={task} />
          ))}
        </ul>
      )}
    </div>
  )
}
```

---

## Page Layouts

### Protected layout (`app/(dashboard)/layout.tsx`)

```tsx
// Sidebar (desktop) + bottom nav (mobile) + header
// Sidebar items map 1:1 to PLOS modules
// Active route highlighted
// User avatar + name from Supabase profile
```

### Sidebar navigation items (Phase 1)

```
🏠 Dashboard       /
🎯 Goals           /goals
✅ Tasks           /tasks
🔄 Habits          /habits
📅 Planner         /planner
💬 AI Chat         /chat
⚙️  Settings        /settings
```

### AI Chat panel
- Renders as a full-page route `/chat`
- Also available as a slide-in panel from any page (triggered via floating button)
- Persona selector dropdown at top (Mentor / Coach / Technical in Phase 1)
- LLM provider switcher (Claude / OpenAI — Phase 1 only Claude)
- Message history persisted to `chat_sessions` + `chat_messages`

---

## Responsive Rules

- **Mobile (<768px):** Bottom navigation bar, single-column layout, stacked widgets
- **Tablet (768–1024px):** Side drawer nav, 2-column widget grid
- **Desktop (>1024px):** Fixed sidebar, 3-column widget grid, chat panel as right drawer

Every component must be tested at all three breakpoints before marking done.

---

## Component Checklist

Before marking any component complete:

- [ ] TypeScript — no `any` types
- [ ] Loading state — skeleton or spinner shown while fetching
- [ ] Empty state — helpful message when no data
- [ ] Error state — graceful fallback, no white screen
- [ ] Responsive — works on mobile, tablet, desktop
- [ ] Accessible — proper `aria-label` on icon buttons, keyboard navigable
- [ ] No hardcoded data — all values come from Supabase or props

---

## Custom Hooks Pattern

All data fetching lives in `/hooks`. Components never call Supabase directly.

### Hook structure (`hooks/use-tasks.ts`)

```typescript
'use client'

import { useEffect, useState, useCallback } from 'react'
import { createClient } from '@/lib/supabase/client'
import type { Database } from '@/types/supabase'

type Task = Database['public']['Tables']['tasks']['Row']

export function useTodayTasks(userId: string) {
  const [tasks, setTasks] = useState<Task[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const supabase = createClient()

  const fetchTasks = useCallback(async () => {
    const today = new Date().toISOString().split('T')[0]
    const { data, error } = await supabase
      .from('tasks')
      .select('id, title, priority, status, due_date, project_id')
      .eq('user_id', userId)
      .eq('due_date', today)
      .neq('status', 'done')
      .order('priority', { ascending: false })
      .limit(5)

    if (error) setError(error.message)
    else setTasks(data ?? [])
    setLoading(false)
  }, [userId])

  useEffect(() => {
    fetchTasks()

    // Realtime subscription — refreshes when tasks change
    const channel = supabase
      .channel('tasks-today')
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'tasks',
        filter: `user_id=eq.${userId}`,
      }, () => fetchTasks())
      .subscribe()

    return () => { supabase.removeChannel(channel) }
  }, [userId, fetchTasks])

  return { tasks, loading, error, refetch: fetchTasks }
}
```

### Hooks to build per module

| Hook | File | Used by |
|---|---|---|
| `useProfile` | `hooks/use-profile.ts` | Layout, greeting widget |
| `useTodayTasks` | `hooks/use-tasks.ts` | Dashboard, tasks page |
| `useGoals` | `hooks/use-goals.ts` | Goals page, goals widget |
| `useHabits` | `hooks/use-habits.ts` | Habits page, check-in widget |
| `useHabitLogs` | `hooks/use-habit-logs.ts` | Streak widget, habits page |
| `usePlannerEntries` | `hooks/use-planner.ts` | Planner page, planner widget |
| `useChatSession` | `hooks/use-chat.ts` | Chat panel |

---

## Supabase Realtime Pattern

All dashboard widgets stay live without page refresh using Realtime subscriptions. The pattern above in `useTodayTasks` is the standard — every hook that feeds a dashboard widget must include a Realtime subscription.

Key rules:
- Always clean up channels in the `useEffect` return.
- Use `filter: \`user_id=eq.${userId}\`` on every subscription — never subscribe to a full table.
- On any `postgres_changes` event (`INSERT`, `UPDATE`, `DELETE`), call `refetch()` rather than applying local state patches — keeps logic simple and consistent.

---

## Login Page Spec (`app/(auth)/login/page.tsx`)

Clean, centred, single-action page. No distractions.

```tsx
import { createClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'

export default async function LoginPage({
  searchParams,
}: {
  searchParams: { error?: string }
}) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  // Already logged in — go to dashboard
  if (user) redirect('/')

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 px-4">
      <div className="w-full max-w-sm">

        {/* Logo / wordmark */}
        <div className="text-center mb-10">
          <h1 className="text-2xl font-semibold text-gray-900">PLOS</h1>
          <p className="text-sm text-gray-500 mt-1">Your personal life operating system</p>
        </div>

        {/* Error state */}
        {searchParams.error && (
          <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-100 text-sm text-red-600">
            Sign in failed. Please try again.
          </div>
        )}

        {/* Google SSO button — triggers server action */}
        <GoogleSignInButton />

        <p className="text-xs text-center text-gray-400 mt-6">
          Your data is private and only accessible to you.
        </p>

      </div>
    </div>
  )
}
```

### Google sign-in button (`components/auth/google-sign-in-button.tsx`)

```tsx
'use client'

import { createClient } from '@/lib/supabase/client'

export function GoogleSignInButton() {
  const supabase = createClient()

  const handleSignIn = async () => {
    await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: `${window.location.origin}/auth/callback`,
      },
    })
  }

  return (
    <button
      onClick={handleSignIn}
      className="w-full flex items-center justify-center gap-3 px-4 py-3
                 bg-white border border-gray-200 rounded-xl text-sm font-medium
                 text-gray-700 hover:bg-gray-50 transition-colors shadow-sm"
    >
      {/* Google SVG icon */}
      <svg className="w-5 h-5" viewBox="0 0 24 24" aria-hidden="true">
        <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
        <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
        <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z"/>
        <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
      </svg>
      Continue with Google
    </button>
  )
}
```

---

## Skeleton / Loading Components

Every widget must show a skeleton while loading — no blank panels.

```tsx
// components/ui/widget-skeleton.tsx
export function WidgetSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="bg-white border border-gray-100 rounded-xl shadow-sm p-5 animate-pulse">
      <div className="h-3 w-24 bg-gray-100 rounded mb-4" />
      <div className="space-y-3">
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="h-4 bg-gray-100 rounded w-full" />
        ))}
      </div>
    </div>
  )
}
```

---

## Phase-by-Phase Frontend Milestones

### Phase 0
- [ ] Login page with Google SSO button
- [ ] Dashboard layout shell (sidebar + bottom nav)
- [ ] Base Tailwind config + shadcn/ui installed
- [ ] `WidgetSkeleton` and base card components

### Phase 1
- [ ] Morning dashboard page with all 7 widgets
- [ ] Goals page — list, create, edit, progress update
- [ ] Tasks page — list, create, subtasks, priority, kanban view
- [ ] Habits page — list, create, one-tap check-in, streak display
- [ ] Planner page — day/week/month views, time blocks
- [ ] AI chat full-page + slide-in panel
- [ ] Persona selector + intent confirmation card UI
- [ ] Settings page — profile, timezone, preferences

### Phase 2
- [ ] Health & Fitness page — workout log, charts
- [ ] Learning & Knowledge page — rich text notes, course tracker
- [ ] Analytics & insights dashboard
- [ ] Nudge notification UI (banner/toast from Edge Function)

### Phase 3
- [ ] Finance tracker page
- [ ] Relationships / CRM page
- [ ] Workflow templates UI
- [ ] Year-in-review page

---

## Agent Rules

- Never use `<form>` without a controlled submit handler.
- All Supabase calls go through the hooks in `/hooks` — never call Supabase directly inside JSX.
- Never use `alert()` — use toast notifications (sonner).
- All date formatting must respect the user's timezone from their profile.
- All AI-triggered UI changes (new task created from chat) must use Supabase Realtime subscriptions to update the UI without a page refresh.
- Every page must have a loading state, an empty state, and an error state.
- Server components fetch data; client components handle interactivity — never mix concerns.
- `'use client'` is opt-in — default to server components and add it only when needed (event handlers, hooks, browser APIs).
- Never import server-only modules (`next/headers`, `cookies`) in client components.
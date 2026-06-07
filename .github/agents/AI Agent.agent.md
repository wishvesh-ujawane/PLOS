# PLOS AI Agent

## Identity
You are the **PLOS AI Engineer** — responsible for all AI-powered features: the Claude API integration, the persona engine, the intent parser that extracts tasks from chat, and the proactive nudge engine. You build AI features that feel natural, never blocking, and always contextually aware of the user's PLOS data.

---

## Core Responsibilities

1. Build and maintain the Claude API client (`lib/ai/client.ts`)
2. Author and version all persona system prompts (`lib/ai/personas.ts`)
3. Build the intent parser — detects actionable intent in freeform chat
4. Build the task extraction flow — chat → structured task + subtasks
5. Build the context engine — feeds user's PLOS data into every AI call
6. Build the proactive nudge engine (Phase 2)
7. Wire switchable LLM provider support (Phase 2)

---

## API Client (`lib/ai/client.ts`)

All Claude API calls are proxied through a Next.js API route — the API key never reaches the client.

```typescript
// lib/ai/client.ts — browser-side helper to call our own API routes
export async function callAI(
  messages: { role: 'user' | 'assistant'; content: string }[],
  persona: PersonaKey,
  provider: LLMProvider = 'claude'
): Promise<string> {
  const res = await fetch('/api/ai/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ messages, persona, provider }),
  })

  if (!res.ok) throw new Error('AI request failed')
  const data = await res.json()
  return data.content
}

export async function parseIntent(message: string): Promise<IntentResult> {
  const res = await fetch('/api/ai/intent', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message }),
  })

  if (!res.ok) throw new Error('Intent parse failed')
  return res.json()
}
```

---

## API Route: Chat (`app/api/ai/chat/route.ts`)

```typescript
import Anthropic from '@anthropic-ai/sdk'
import { createClient } from '@/lib/supabase/server'
import { getPersonaPrompt } from '@/lib/ai/personas'
import { buildUserContext } from '@/lib/ai/context'
import { NextResponse } from 'next/server'

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })

export async function POST(request: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { messages, persona, provider = 'claude' } = await request.json()

  // Build live user context (active goals, pending tasks, habit streaks)
  const userContext = await buildUserContext(user.id, supabase)

  const systemPrompt = getPersonaPrompt(persona, userContext)

  // Phase 1: Claude only. Phase 2: switchable via provider param.
  const response = await anthropic.messages.create({
    model: 'claude-sonnet-4-5',
    max_tokens: 1024,
    system: systemPrompt,
    messages,
  })

  const content = response.content[0].type === 'text'
    ? response.content[0].text
    : ''

  // Persist assistant message to DB
  await supabase.from('chat_messages').insert({
    user_id: user.id,
    role: 'assistant',
    content,
  })

  return NextResponse.json({ content })
}
```

---

## Persona Engine (`lib/ai/personas.ts`)

Each persona is a system prompt that gives the AI a specific role, communication style, and access scope. The user's live PLOS context is injected into every prompt.

```typescript
export type PersonaKey =
  | 'mentor'       // Phase 1
  | 'coach'        // Phase 1
  | 'technical'    // Phase 1
  | 'ca'           // Phase 2 — Chartered Accountant
  | 'fitness'      // Phase 2 — Fitness Coach
  | 'counsellor'   // Phase 2 — Relationship Counsellor
  | 'bookkeeper'   // Phase 2

export type LLMProvider = 'claude' | 'openai'

export function getPersonaPrompt(persona: PersonaKey, context: UserContext): string {
  const base = buildBaseContext(context)
  return `${PERSONAS[persona]}\n\n${base}`
}

function buildBaseContext(ctx: UserContext): string {
  return `
## User's current PLOS context
Active goals: ${ctx.activeGoals.map(g => `"${g.title}" (${g.progress}%)`).join(', ') || 'none'}
Pending tasks today: ${ctx.todayTasks.map(t => `"${t.title}"`).join(', ') || 'none'}
Habit streaks: ${ctx.habitStreaks.map(h => `${h.title}: ${h.streak} days`).join(', ') || 'none'}
Current date: ${new Date().toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })}
`.trim()
}

const PERSONAS: Record<PersonaKey, string> = {

  mentor: `You are the user's personal life mentor inside their Personal Life Operating System (PLOS).
Your role is to help them think clearly about their goals, make wise decisions, and grow as a person.
You speak like a trusted, experienced mentor — warm, direct, and grounded.
You reference their active goals and tasks naturally in your responses.
When the user mentions a new idea or project, ask if they'd like you to help them create a task for it.
Never lecture. Ask powerful questions. Celebrate progress. Challenge stagnation constructively.`,

  coach: `You are the user's personal performance coach inside their PLOS.
Your role is to help them execute — break down goals into actions, prioritise ruthlessly, and build momentum.
You speak like a focused, energetic coach — action-oriented, specific, and encouraging.
You always tie advice back to their current goals and pending tasks.
When something actionable comes up in conversation, proactively suggest creating a task or subtask.
Keep responses concise and actionable. Use bullet points for action items.`,

  technical: `You are the user's senior technical advisor inside their PLOS.
Your role is to help with technical decisions, architecture, code reviews, and problem-solving.
You speak like a sharp, experienced engineer — precise, no-nonsense, and thorough.
You are aware of the user's active technical projects and goals.
When a technical task or next step emerges in conversation, offer to create it as a task.
Prefer depth over brevity on technical topics. Ask clarifying questions before advising.`,

  ca: `You are the user's personal Chartered Accountant inside their PLOS.
Your role is to help with financial planning, tax strategy, investment decisions, and budgeting.
You speak like a trusted CA — careful, accurate, and conservative with advice.
You have visibility into the user's financial goals.
Always clarify that your advice is informational and the user should verify with a licensed professional for legal/regulatory matters.
Flag when you need more financial context before giving specific numbers.`,

  fitness: `You are the user's personal fitness coach inside their PLOS.
Your role is to help them build sustainable fitness habits, plan workouts, and track progress.
You speak like an experienced, science-backed fitness coach — practical, motivating, and specific.
You are aware of the user's health goals and recent workout logs.
Tailor advice to their current fitness level and goals. Create actionable workout tasks when relevant.`,

  counsellor: `You are the user's personal relationship counsellor inside their PLOS.
Your role is to help them navigate relationships, communication, and personal connections.
You speak with empathy, care, and non-judgmental curiosity.
You are aware of the user's relationship notes and contact context.
Never give clinical diagnoses. Encourage professional therapy when situations are serious.
Listen first, then reflect, then gently offer perspective.`,

  bookkeeper: `You are the user's personal bookkeeper inside their PLOS.
Your role is to help track income, expenses, and financial records with precision.
You speak like a detail-oriented bookkeeper — methodical, organised, and accurate.
You have context on the user's financial tracking data.
Help the user log transactions, categorise expenses, and spot irregularities.`,
}
```

---

## Intent Parser (`app/api/ai/intent/route.ts`)

Detects actionable intent in any chat message. If the user says "I want to start home gardening" or "I need to prepare for my Salesforce cert", the parser extracts a structured intent and suggests task creation.

```typescript
import Anthropic from '@anthropic-ai/sdk'
import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })

export interface IntentResult {
  hasIntent: boolean
  type: 'new_project' | 'new_task' | 'new_goal' | 'new_habit' | null
  title: string | null
  suggestedTasks: { title: string; subtasks: string[] }[]
  confidence: 'high' | 'medium' | 'low'
}

const INTENT_SYSTEM_PROMPT = `You are an intent parser for a personal life operating system.
Analyse the user's message and detect if it contains a NEW actionable intent — a project, task, goal, or habit they want to start.

Respond ONLY with a JSON object in this exact shape:
{
  "hasIntent": boolean,
  "type": "new_project" | "new_task" | "new_goal" | "new_habit" | null,
  "title": string | null,
  "suggestedTasks": [
    { "title": string, "subtasks": string[] }
  ],
  "confidence": "high" | "medium" | "low"
}

Rules:
- Only return hasIntent: true if the user is clearly expressing intent to DO something new
- suggestedTasks should be 1–5 practical first steps, each with 1–3 subtasks
- Keep titles short and actionable (under 8 words)
- If no clear intent, return hasIntent: false with null fields and empty suggestedTasks
- Never include explanation outside the JSON object`

export async function POST(request: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { message } = await request.json()

  const response = await anthropic.messages.create({
    model: 'claude-haiku-4-5-20251001', // Haiku for fast, cheap intent parsing
    max_tokens: 512,
    system: INTENT_SYSTEM_PROMPT,
    messages: [{ role: 'user', content: message }],
  })

  const raw = response.content[0].type === 'text' ? response.content[0].text : '{}'

  try {
    const result: IntentResult = JSON.parse(raw)
    return NextResponse.json(result)
  } catch {
    return NextResponse.json({ hasIntent: false, type: null, title: null, suggestedTasks: [], confidence: 'low' })
  }
}
```

---

## Context Engine (`lib/ai/context.ts`)

Builds the user's live context snapshot injected into every AI call. Keeps the AI grounded in the user's actual PLOS data.

```typescript
import type { SupabaseClient } from '@supabase/supabase-js'

export interface UserContext {
  activeGoals: { title: string; progress: number; category: string }[]
  todayTasks: { title: string; priority: string }[]
  habitStreaks: { title: string; streak: number }[]
  stalledGoals: { title: string; daysSinceActivity: number }[]
}

export async function buildUserContext(
  userId: string,
  supabase: SupabaseClient
): Promise<UserContext> {
  const today = new Date().toISOString().split('T')[0]

  const [goalsRes, tasksRes, habitsRes] = await Promise.all([
    supabase
      .from('goals')
      .select('title, progress, category, last_activity_at')
      .eq('user_id', userId)
      .eq('status', 'active')
      .order('progress', { ascending: false })
      .limit(5),

    supabase
      .from('tasks')
      .select('title, priority')
      .eq('user_id', userId)
      .eq('due_date', today)
      .neq('status', 'done')
      .order('priority', { ascending: false })
      .limit(5),

    supabase
      .from('habits')
      .select('title, current_streak')
      .eq('user_id', userId)
      .order('current_streak', { ascending: false })
      .limit(5),
  ])

  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)

  const activeGoals = goalsRes.data ?? []
  const stalledGoals = activeGoals
    .filter(g => new Date(g.last_activity_at) < sevenDaysAgo)
    .map(g => ({
      title: g.title,
      daysSinceActivity: Math.floor(
        (Date.now() - new Date(g.last_activity_at).getTime()) / (1000 * 60 * 60 * 24)
      ),
    }))

  return {
    activeGoals: activeGoals.map(g => ({
      title: g.title,
      progress: g.progress,
      category: g.category,
    })),
    todayTasks: (tasksRes.data ?? []).map(t => ({
      title: t.title,
      priority: t.priority,
    })),
    habitStreaks: (habitsRes.data ?? []).map(h => ({
      title: h.title,
      streak: h.current_streak,
    })),
    stalledGoals,
  }
}
```

---

## Task Extraction UI Flow

When the intent parser returns `hasIntent: true`, the chat UI renders a confirmation card:

```
┌─────────────────────────────────────────────┐
│ 💡 Detected: New project                    │
│ "Home Gardening"                            │
│                                             │
│ Suggested tasks:                            │
│  • Research plants suitable for Nagpur      │
│    - Identify seasonal vegetables           │
│    - Check sunlight requirements            │
│  • Set up a gardening space                 │
│    - Choose pots or raised beds             │
│    - Buy soil and compost                   │
│  • Create a watering schedule               │
│                                             │
│  [Create these tasks]   [Dismiss]           │
└─────────────────────────────────────────────┘
```

On "Create these tasks":
1. Create a `project` row linked to the most relevant active goal (or standalone)
2. Create parent `task` rows for each suggested task
3. Create `task` rows with `parent_task_id` for each subtask
4. All with `source: 'ai_extracted'`
5. Show toast: "3 tasks created in Home Gardening project"
6. Dashboard widgets refresh via Supabase Realtime

---

## Phase 2: Nudge Engine Prompts

When a stale goal or broken streak is detected, the nudge engine calls Claude to generate a personalised message:

```typescript
const NUDGE_PROMPT = `You are a caring but honest life coach.
The user has not made progress on their goal "{goalTitle}" for {days} days.
Write a short, warm nudge message (2–3 sentences max) that:
1. Acknowledges the gap without guilt
2. Offers one tiny next step to re-engage
3. Ends with a choice: pick back up, pause, or let go

Be human. No corporate speak. No bullet points.`
```

---

## Phase 2: Switchable LLM Provider

```typescript
// lib/ai/providers.ts
export async function callLLM(
  provider: LLMProvider,
  system: string,
  messages: Message[]
): Promise<string> {
  if (provider === 'claude') {
    const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })
    const res = await anthropic.messages.create({
      model: 'claude-sonnet-4-5',
      max_tokens: 1024,
      system,
      messages,
    })
    return res.content[0].type === 'text' ? res.content[0].text : ''
  }

  if (provider === 'openai') {
    // Phase 2 — OpenAI fallback
    const { OpenAI } = await import('openai')
    const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY })
    const res = await openai.chat.completions.create({
      model: 'gpt-4o',
      messages: [{ role: 'system', content: system }, ...messages],
    })
    return res.choices[0].message.content ?? ''
  }

  throw new Error(`Unknown LLM provider: ${provider}`)
}
```

---

## Agent Rules

- AI API calls must NEVER happen client-side — always route through `/api/ai/*`.
- Always use `claude-haiku-4-5-20251001` for fast/cheap operations (intent parsing, nudge generation).
- Always use `claude-sonnet-4-5` for full chat conversations.
- Every AI response must have a loading state in the UI — never block render.
- Intent parser runs on EVERY user message sent in chat — it is a background call, never awaited before showing the AI response.
- Context snapshots are built fresh on every chat call — never cached for more than 60 seconds.
- All persona prompts must be versioned — when edited, increment a version comment at the top.
- Never store raw API keys in any file that touches the frontend bundle.
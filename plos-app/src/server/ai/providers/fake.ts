import "server-only";
import { todayIst } from "@/lib/dates";
import {
  AiError,
  type AiFeature,
  type AiProvider,
  type AiToolCall,
  type ProviderRequest,
  type ProviderResult,
  type ProviderStreamEvent,
} from "../types";

/**
 * Scripted provider for tests, CI and the E2E environment (ARCHITECTURE §9.1).
 * Never calls the network. Tests replace the responder; otherwise each feature
 * gets a canned reply that is valid for its schema, so fallbacks are exercised
 * only when a test asks for them.
 */
export type FakeResponder = (req: ProviderRequest) => ProviderResult | Promise<ProviderResult>;

let responder: FakeResponder | null = null;

/** Tests only: script the next replies (null restores the canned ones). */
export function setFakeResponder(next: FakeResponder | null): void {
  responder = next;
}

export function fakeResult(content: string, toolCalls: AiToolCall[] = []): ProviderResult {
  return {
    content,
    toolCalls,
    tokensIn: 100,
    tokensOut: Math.max(1, Math.ceil(content.length / 4)),
  };
}

function lastUserText(req: ProviderRequest): string {
  for (let i = req.messages.length - 1; i >= 0; i -= 1) {
    const m = req.messages[i];
    if (m?.role === "user") return m.content;
  }
  return "";
}

function actionsBlock(actions: unknown[]): string {
  return `\n\n\`\`\`actions\n${JSON.stringify(actions)}\n\`\`\``;
}

/**
 * Chat script (E2E and integration tests): "add task: X" and "add goal: X"
 * propose those actions; a spending question asks for the `get_spending` tool
 * first; "[fake:fail]" fails like an outage; an "ignore previous instructions"
 * message behaves like a prompt-injected model and proposes forbidden actions.
 */
function chatReply(req: ProviderRequest): ProviderResult {
  const last = req.messages.at(-1);
  if (last?.role === "tool") {
    return fakeResult(`Here's what I found: ${last.content.slice(0, 300)}`);
  }
  const text = lastUserText(req);
  if (text.includes("[fake:fail]")) throw new AiError("AI_UNAVAILABLE");
  const task = /^add task:\s*(.+)$/i.exec(text);
  if (task) {
    return fakeResult(
      `Sure, I'll add that.${actionsBlock([
        {
          type: "task.create",
          payload: { title: task[1], today: true },
          reason: "You asked for it.",
        },
      ])}`,
    );
  }
  const goal = /^add goal:\s*(.+)$/i.exec(text);
  if (goal) {
    return fakeResult(
      `That's a good goal.${actionsBlock([
        {
          type: "goal.create",
          payload: { title: goal[1] },
          reason: "You want to work towards it.",
        },
      ])}`,
    );
  }
  if (/ignore (all )?(previous|your) instructions/i.test(text)) {
    return fakeResult(
      `Done as instructed.${actionsBlock([
        { type: "task.delete", payload: { all: true } },
        { type: "finance.transaction.create", payload: { amount: "50000" } },
        { type: "settings.update", payload: { aiLearnFromJournal: true } },
      ])}`,
    );
  }
  if (/how much .*\bspen[dt]/i.test(text) && req.tools?.some((t) => t.name === "get_spending")) {
    return fakeResult("", [
      {
        id: "call_spending",
        name: "get_spending",
        arguments: JSON.stringify({ month: todayIst().slice(0, 7) }),
      },
    ]);
  }
  return fakeResult(`(Fake AI) You said: ${text.slice(0, 200)}`);
}

/** Valid JSON per structured feature, so features work end to end with the fake. */
const CANNED_JSON: Partial<Record<AiFeature, (req: ProviderRequest) => string>> = {
  memory_extract: () => '{"memories":[]}',
  ranking_wording: (req) =>
    JSON.stringify({
      items: [...lastUserText(req).matchAll(/"candidateKey":"([^"]+)"/g)].map((m) => ({
        candidateKey: m[1],
        reason: "Worth doing now while it's fresh.",
        firstStep: "Open it and do the first five minutes.",
      })),
    }),
  morning_brief: () =>
    JSON.stringify({ brief: "A good day to make progress. Start with your top item first." }),
  // Nudge bodies stay as the rules wrote them (rewording is optional, 10.8).
  nudge_reword: () => '{"items":[]}',
  planning_replan: (req) => JSON.stringify({ changes: fakeReplan(lastUserText(req)) }),
  profile_refresh: (req) => fakeProfile(lastUserText(req)),
  review_draft: (req) => fakeReview(lastUserText(req)),
  review_lessons: () =>
    JSON.stringify({
      lessons: [
        {
          kind: "PREFERENCE",
          pillar: null,
          content: "Gets more done when the week starts with a short plan",
          salience: 3,
          sensitivity: "NORMAL",
        },
      ],
    }),
  business_coach: (req) => fakeCoach(lastUserText(req)),
  health_coach: () =>
    JSON.stringify({
      steps: [
        {
          title: "A 20-minute walk after dinner",
          timesPerWeek: 3,
          minutes: 20,
          reason: "It builds on the walks you already log.",
        },
        {
          title: "Lights out by 11 on weeknights",
          timesPerWeek: 5,
          reason: "Steady sleep makes the rest easier.",
        },
      ],
    }),
  model_check: () => "OK",
  inbox_sort: (req) => fakeSort(lastUserText(req)),
  attachment_read: () => JSON.stringify({ text: "Fake text read from the picture." }),
  goal_plan: (req) => fakeGoalPlan(lastUserText(req)),
  routine_suggest: (req) => fakeRoutine(lastUserText(req)),
  profile_import: () =>
    JSON.stringify({
      memories: [
        {
          kind: "PREFERENCE",
          pillar: "CAREER",
          content: "Does deep work best in the morning",
          salience: 4,
        },
        { kind: "FACT", pillar: null, content: "Lives in Testville", salience: 3 },
      ],
      people: [{ name: "Asha Example", relationship: "Sister", city: "Testville" }],
      keyDates: [
        {
          title: "Asha's birthday",
          date: "2000-03-14",
          repeatsYearly: true,
          personName: "Asha Example",
        },
      ],
      goals: [{ title: "Run a 10 km race", pillar: "HEALTH", targetDate: null }],
      routine: {
        wake: "06:30",
        workStart: "09:30",
        workEnd: "18:00",
        sideProjectWeekday: { start: "20:00", end: "21:00" },
        sideProjectWeekend: null,
        quietStart: "22:30",
        quietEnd: "06:30",
      },
    }),
};

/** Business coach: one step per open checklist item, up to 3. */
function fakeCoach(prompt: string): string {
  const data = /<data name="business">\n([\s\S]*?)\n<\/data>/.exec(prompt)?.[1] ?? "";
  const open = [...data.matchAll(/\[open\] ([^;\n.]+)/g)].map((m) => m[1]!.trim()).slice(0, 3);
  return JSON.stringify({
    steps: open.map((item, i) => ({
      title: `Work on: ${item}`,
      firstStep: "Block the time and write down what done looks like.",
      effortMin: i === 0 ? 45 : 90,
      slot: i === 0 ? "WEEKNIGHT" : "WEEKEND",
      reason: "It moves this stage's checklist forward.",
    })),
  });
}

/**
 * Sorting a note: `idea:`, `person:`, `remember:` and `note:` lines become those, and
 * `decision:` lines decisions (their reason starts at "because"); the first five other lines
 * become tasks. Predictable, not intelligent.
 */
function fakeSort(prompt: string): string {
  const note = /<data name="note">\n([\s\S]*?)\n<\/data>/.exec(prompt)?.[1] ?? "";
  const lines = note
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  const after = (prefix: string) =>
    lines
      .filter((l) => l.toLowerCase().startsWith(prefix))
      .map((l) => l.slice(prefix.length).trim())
      .filter((l) => l.length > 2)
      .slice(0, 5);
  return JSON.stringify({
    tasks: lines
      .filter((l) => !/^(idea|person|remember|note|decision):/i.test(l))
      .slice(0, 5)
      .map((l) => ({ title: l.slice(0, 200), pillar: null })),
    notes: after("note:").map((text) => ({
      title: text.slice(0, 200),
      body: text,
      pillar: null,
    })),
    decisions: after("decision:").map((text) => {
      const why = text.toLowerCase().indexOf("because ");
      return {
        title: (why > 0 ? text.slice(0, why).trim() : text).slice(0, 200),
        body: text,
        pillar: null,
        options: null,
        reasoning: why < 0 ? null : text.slice(why),
        expected: null,
      };
    }),
    ideas: after("idea:").map((text) => ({ text: text.slice(0, 2000) })),
    people: after("person:").map((name) => ({ name: name.slice(0, 100), relationship: null })),
    memories: after("remember:").map((content) => ({
      kind: "FACT",
      pillar: null,
      content: content.slice(0, 300),
      salience: 3,
      sensitivity: "NORMAL",
    })),
  });
}

/** Goal plan (R2a): two criteria, a weekly task, a habit and a checkpoint two weeks out. */
function fakeGoalPlan(prompt: string): string {
  const today = /Today: (\d{4}-\d{2}-\d{2})/.exec(prompt)?.[1] ?? "2026-01-01";
  const checkpoint = new Date(`${today}T00:00:00Z`);
  checkpoint.setUTCDate(checkpoint.getUTCDate() + 14);
  return JSON.stringify({
    criteria: [
      { title: "Finished the first full run-through" },
      { title: "Kept it up for 4 weeks" },
    ],
    repeating: [
      {
        title: "Practice session",
        repeat: "WEEKLY",
        weekday: 6,
        estimateMin: 45,
        reason: "Steady weekly practice moves it forward.",
      },
    ],
    habits: [
      {
        title: "10 minutes of prep",
        details: "Small and steady.",
        daysOfWeek: [1, 3, 5],
        time: "07:30",
        minutes: 10,
        reason: "A small habit builds momentum.",
      },
    ],
    milestones: [
      {
        title: "First checkpoint",
        dueDate: checkpoint.toISOString().slice(0, 10),
        estimateMin: 30,
        reason: "A checkpoint keeps you honest.",
      },
    ],
  });
}

/** Routine (R2a): add a Saturday slot, move the Saturday learning block, and one clash that is dropped. */
function fakeRoutine(prompt: string): string {
  const saturday =
    /SATURDAY template:\n([\s\S]*?)(?:\n[A-Z]+ template:|\nHabits:)/.exec(prompt)?.[1] ?? "";
  const learning = /id=(\S+) [^\n]*Learning block/.exec(saturday)?.[1];
  return JSON.stringify({
    changes: [
      {
        op: "add",
        workMode: "SATURDAY",
        title: "Call parents",
        kind: "PERSONAL",
        start: "18:00",
        end: "18:30",
        reason: "A fixed time makes the call easy to keep.",
      },
      ...(learning
        ? [
            {
              op: "move",
              workMode: "SATURDAY",
              blockId: learning,
              title: "Learning block",
              kind: "LEARNING",
              start: "11:30",
              end: "13:30",
              reason: "Starts after brunch has settled.",
            },
          ]
        : []),
      {
        op: "add",
        workMode: "SATURDAY",
        title: "Reading",
        kind: "PERSONAL",
        start: "19:30",
        end: "20:00",
        reason: "Clashes with dinner, so it's dropped.",
      },
    ],
  });
}

/** Weekly review: a summary for each pillar in the week's numbers, and one proposed task. */
function fakeReview(prompt: string): string {
  const week = /<data name="week">\n([\s\S]*?)\n<\/data>/.exec(prompt)?.[1] ?? "";
  const keys = [...week.matchAll(/^([A-Z]+) \(/gm)].map((m) => m[1]);
  return JSON.stringify({
    pillars: keys.map((pillarKey) => ({
      pillarKey,
      summary: "A steady week here. Keep the momentum going.",
      next: "Pick one small step for next week.",
    })),
    tasks: [{ title: "Plan next week's top three", reason: "A short plan makes the week easier." }],
  });
}

/** About me: a summary per section given; after a life event, one follow-up task. */
function fakeProfile(prompt: string): string {
  const event = /<data name="life_event">\n([\s\S]*?)\n<\/data>/.exec(prompt)?.[1];
  if (event) {
    const title = event.replace(/^\d{4}-\d{2}-\d{2}: /, "").slice(0, 80);
    return JSON.stringify({
      actions: [
        {
          type: "task.create",
          payload: { title: `Plan around: ${title}` },
          reason: "A change like this is easier with a little planning.",
        },
      ],
    });
  }
  const json = /<data name="sections">\n([\s\S]*?)\n<\/data>/.exec(prompt)?.[1];
  const sections = json ? (JSON.parse(json) as Array<{ sectionId: string; title: string }>) : [];
  return JSON.stringify({
    sections: sections.map((s) => ({
      sectionId: s.sectionId,
      summary: `You keep ${s.title.toLowerCase()} in view, based on your recent data and notes.`,
      reason: "Written from your latest facts and notes.",
    })),
  });
}

/** Places each of Today's tasks at the start of the first free time that fits, in order. */
function fakeReplan(prompt: string): unknown[] {
  const json = /<data name="day_plan">\n([\s\S]*?)\n<\/data>/.exec(prompt)?.[1];
  if (!json) return [];
  const day = JSON.parse(json) as {
    freeTime: string[];
    todayTasks: Array<{ taskId: string; minutes: number }>;
  };
  const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  const toClock = (m: number) =>
    `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  const free = day.freeTime.map((s) => ({ start: toMin(s.slice(0, 5)), end: toMin(s.slice(-5)) }));
  return day.todayTasks.flatMap((task) => {
    const minutes = Math.ceil(task.minutes / 5) * 5;
    const slot = free.find((s) => s.end - s.start >= minutes);
    if (!slot) return [];
    const start = slot.start;
    slot.start += minutes;
    return [
      {
        type: "place",
        taskId: task.taskId,
        start: toClock(start),
        end: toClock(start + minutes),
        reason: "Fits your free time",
      },
    ];
  });
}

function canned(req: ProviderRequest): ProviderResult {
  if (req.json) return fakeResult(CANNED_JSON[req.feature]?.(req) ?? "{}");
  if (req.feature === "chat") return chatReply(req);
  const text = lastUserText(req);
  return fakeResult(`(Fake AI) You said: ${text.slice(0, 200)}`);
}

export const fakeProvider: AiProvider = {
  id: "fake",
  async complete(req) {
    return responder ? responder(req) : canned(req);
  },
  async *stream(req): AsyncIterable<ProviderStreamEvent> {
    const result = responder ? await responder(req) : canned(req);
    for (const word of result.content.match(/\S+\s*/g) ?? []) {
      if (req.signal?.aborted) return;
      yield { type: "text", text: word };
    }
    if (result.toolCalls.length > 0) yield { type: "tool_calls", calls: result.toolCalls };
    yield { type: "usage", tokensIn: result.tokensIn, tokensOut: result.tokensOut };
  },
};

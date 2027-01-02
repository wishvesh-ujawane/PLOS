import "server-only";
import { randomUUID } from "node:crypto";
import type { ChatSession } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { AppError, type ErrorCode } from "@/lib/errors";
import { runAfterResponse } from "@/lib/http";
import { logger } from "@/lib/logger";
import { buildContext } from "@/server/ai/context";
import { stream } from "@/server/ai/gateway";
import { guardAny } from "@/server/ai/guardrails";
import { MAX_TOOL_CALLS, runTool, toolSpecs } from "@/server/ai/tools";
import { AiError, type AiMessage, type AiToolCall } from "@/server/ai/types";
import { proposeAction } from "@/server/approvals/service";
import { extractMemories } from "@/server/memory/extract";
import { markMemoriesUsed } from "@/server/memory/retrieval";
import { ActionBlockSplitter, detectPillars, parseActionBlock } from "./envelope";
import { getPersona } from "./personas";
import { chatSystemPrompt } from "./prompt";
import { ownedSession, TITLE_LENGTH, toChip, type ActionChip } from "./service";

/**
 * One chat turn (ARCHITECTURE §5.5, API §7.15): the user message is saved
 * first; the reply streams with up to 3 read-only tool calls; a closing
 * actions block goes through the risk tiers; the reply is post-checked by the
 * guardrails and saved; memory extraction runs after the response.
 */
const HISTORY_MESSAGES = 12;
/** Tool rounds plus the final answer. */
const MAX_ROUNDS = MAX_TOOL_CALLS + 1;

export type ChatEvent =
  | { event: "message"; data: { userMessageId: string; assistantMessageId: string } }
  | { event: "token"; data: { text: string } }
  | { event: "tool"; data: { name: string } }
  | { event: "actions"; data: { actions: ActionChip[] } }
  | { event: "done"; data: { finishReason: "stop" | "stopped" | "guardrail" } }
  | { event: "error"; data: { code: string; message: string } };

export interface PreparedTurn {
  userId: string;
  session: ChatSession;
  userMessage: { id: string; content: string };
  assistantMessageId: string;
}

function titleFrom(content: string): string {
  const line = content.replace(/\s+/g, " ").trim();
  if (line.length <= TITLE_LENGTH) return line;
  const cut = line.slice(0, TITLE_LENGTH);
  return `${cut.slice(0, cut.lastIndexOf(" ") > 20 ? cut.lastIndexOf(" ") : TITLE_LENGTH)}…`;
}

/** Saves the user message (it's kept even if the reply fails). */
export async function startTurn(
  userId: string,
  sessionId: string,
  content: string,
): Promise<PreparedTurn> {
  const session = await ownedSession(userId, sessionId);
  const message = await prisma.chatMessage.create({
    data: { userId, sessionId, role: "USER", content },
  });
  const updated = await prisma.chatSession.update({
    where: { id: sessionId },
    data: session.title === "New chat" ? { title: titleFrom(content) } : { updatedAt: new Date() },
  });
  return {
    userId,
    session: updated,
    userMessage: { id: message.id, content },
    assistantMessageId: randomUUID(),
  };
}

/** Retry a failed reply: the failed message goes, the user's message stays (no duplicate). */
export async function startRetry(
  userId: string,
  assistantMessageId: string,
): Promise<PreparedTurn> {
  const failed = await prisma.chatMessage.findFirst({
    where: { id: assistantMessageId, userId, role: "ASSISTANT" },
  });
  if (!failed) throw new AppError("NOT_FOUND", "This reply doesn't exist.");
  if (!failed.errorCode) throw new AppError("CONFLICT", "Only a failed reply can be retried.");
  const userMessage = await prisma.chatMessage.findFirst({
    where: {
      sessionId: failed.sessionId,
      userId,
      role: "USER",
      createdAt: { lte: failed.createdAt },
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });
  if (!userMessage) throw new AppError("CONFLICT", "There's no message to reply to.");
  const session = await ownedSession(userId, failed.sessionId);
  await prisma.chatMessage.delete({ where: { id: failed.id } });
  return {
    userId,
    session,
    userMessage: { id: userMessage.id, content: userMessage.content },
    assistantMessageId: randomUUID(),
  };
}

async function history(turn: PreparedTurn): Promise<AiMessage[]> {
  const rows = await prisma.chatMessage.findMany({
    where: {
      sessionId: turn.session.id,
      userId: turn.userId,
      errorCode: null,
      id: { not: turn.userMessage.id },
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: HISTORY_MESSAGES,
    select: { role: true, content: true },
  });
  return rows
    .reverse()
    .map((m) =>
      m.role === "USER"
        ? { role: "user" as const, content: m.content }
        : { role: "assistant" as const, content: m.content },
    );
}

async function proposeChatActions(turn: PreparedTurn, block: string | null): Promise<ActionChip[]> {
  const chips: ActionChip[] = [];
  for (const action of parseActionBlock(block)) {
    try {
      const dto = await proposeAction(turn.userId, {
        type: action.type,
        payload: action.payload,
        reason: action.reason ?? null,
        sourceType: "CHAT_MESSAGE",
        sourceId: turn.assistantMessageId,
      });
      if (!dto) continue; // Tier 3 or unknown: dropped and logged by proposeAction.
      const row = await prisma.aiAction.findUniqueOrThrow({ where: { id: dto.id } });
      chips.push(toChip(row));
    } catch (error) {
      // An invalid proposal (bad payload, missing project) is skipped; the reply stands.
      if (!(error instanceof AppError)) throw error;
      logger.warn("chat_action_skipped", {
        userId: turn.userId,
        feature: action.type,
        errorCode: error.code,
      });
    }
  }
  return chips;
}

/** Streams the reply as API §7.15 events. Never throws: failures end with an `error` event. */
export async function* runTurn(
  turn: PreparedTurn,
  signal?: AbortSignal,
  now = new Date(),
): AsyncGenerator<ChatEvent> {
  yield {
    event: "message",
    data: { userMessageId: turn.userMessage.id, assistantMessageId: turn.assistantMessageId },
  };
  const splitter = new ActionBlockSplitter();
  let visible = "";
  try {
    const persona = getPersona(turn.session.persona);
    const pillarKeys = [
      ...new Set([...persona.pillars, ...detectPillars(turn.userMessage.content)]),
    ];
    // The memories the model is given, kept with the reply (FR-MEM-04).
    const inContext: string[] = [];
    const fromTools: string[] = [];
    const [context, past] = await Promise.all([
      buildContext(turn.userId, {
        feature: "chat",
        pillarKeys,
        includeHealth: pillarKeys.includes("HEALTH"),
        memoryIds: inContext,
        now,
      }),
      history(turn),
    ]);
    const messages: AiMessage[] = [
      { role: "system", content: chatSystemPrompt(persona, context) },
      ...past,
      { role: "user", content: turn.userMessage.content },
    ];
    let toolsUsed = 0;
    for (let round = 0; round < MAX_ROUNDS && !signal?.aborted; round += 1) {
      let roundText = "";
      let calls: AiToolCall[] = [];
      for await (const event of stream({
        feature: "chat",
        size: "large",
        userId: turn.userId,
        messages,
        ...(toolsUsed < MAX_TOOL_CALLS
          ? { tools: toolSpecs({ health: pillarKeys.includes("HEALTH") }) }
          : {}),
        ...(signal ? { signal } : {}),
      })) {
        if (event.type === "tool_calls") {
          calls = event.calls;
          continue;
        }
        roundText += event.text;
        const shown = splitter.push(event.text);
        if (shown) {
          visible += shown;
          yield { event: "token", data: { text: shown } };
        }
      }
      if (calls.length === 0) break;
      messages.push({ role: "assistant", content: roundText, toolCalls: calls });
      for (const call of calls) {
        if (toolsUsed >= MAX_TOOL_CALLS) {
          messages.push({
            role: "tool",
            toolCallId: call.id,
            content: JSON.stringify({
              error: "No more lookups this turn. Answer with what you have.",
            }),
          });
          continue;
        }
        toolsUsed += 1;
        yield { event: "tool", data: { name: call.name } };
        messages.push({
          role: "tool",
          toolCallId: call.id,
          content: await runTool(turn.userId, call, now, {
            health: pillarKeys.includes("HEALTH"),
            memoryIds: fromTools,
          }),
        });
      }
    }

    const { tail, block } = splitter.finish();
    if (tail) {
      visible += tail;
      yield { event: "token", data: { text: tail } };
    }
    const guarded = guardAny(visible.trim());
    await prisma.chatMessage.create({
      data: {
        id: turn.assistantMessageId,
        userId: turn.userId,
        sessionId: turn.session.id,
        role: "ASSISTANT",
        content: guarded.text,
        memoryIds: [...new Set([...inContext, ...fromTools])],
      },
    });
    // The context's own were marked as used when it was built.
    await markMemoriesUsed(
      turn.userId,
      fromTools.filter((id) => !inContext.includes(id)),
      now,
    );
    const chips = signal?.aborted ? [] : await proposeChatActions(turn, block);
    if (chips.length > 0) yield { event: "actions", data: { actions: chips } };
    await runAfterResponse(async () => {
      await extractMemories(turn.userId, {
        sourceType: "CHAT_MESSAGE",
        sourceId: turn.userMessage.id,
        label: "chat_message",
        text: turn.userMessage.content,
      });
    });
    yield {
      event: "done",
      data: {
        finishReason: guarded.replaced ? "guardrail" : signal?.aborted ? "stopped" : "stop",
      },
    };
  } catch (error) {
    const code: ErrorCode = error instanceof AiError ? error.code : "INTERNAL";
    if (!(error instanceof AiError)) {
      logger.error("chat_turn_failed", {
        userId: turn.userId,
        outcome: error instanceof Error ? error.name : typeof error,
      });
    }
    await prisma.chatMessage
      .create({
        data: {
          id: turn.assistantMessageId,
          userId: turn.userId,
          sessionId: turn.session.id,
          role: "ASSISTANT",
          content: visible,
          errorCode: code,
        },
      })
      .catch((err: unknown) =>
        logger.error("chat_failure_not_saved", {
          userId: turn.userId,
          outcome: err instanceof Error ? err.name : typeof err,
        }),
      );
    yield {
      event: "error",
      data: {
        code,
        message:
          code === "INTERNAL"
            ? "Couldn't finish the reply. Try again."
            : "AI is paused. Your message is saved. Try again in a moment.",
      },
    };
  }
}

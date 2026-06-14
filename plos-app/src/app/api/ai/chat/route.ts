/**
 * POST /api/ai/chat
 *
 * Streaming chat endpoint (Server-Sent Events).
 *
 * Body (JSON):
 *   { sessionId?: string, content: string, persona?: "builder" }
 *
 * Behaviour:
 *   1. If sessionId is omitted, creates a new ChatSession.
 *   2. Appends the user message to ChatMessage.
 *   3. Loads the full session history + user context block.
 *   4. Streams the assistant reply via SSE: data: {type:"token",delta:"..."}
 *   5. After stream completes, runs a second LLM call to extract structured
 *      actions, applies them, and emits a final SSE frame:
 *         data: {type:"done", sessionId, messageId, actions:[...], provider, model}
 *      followed by:  data: [DONE]
 *
 * Tenant isolation: all reads/writes scoped by requireUserId().
 */
import { NextRequest } from "next/server";
import { requireUserId, toErrorResponse, HttpError } from "@/lib/api";
import { prisma } from "@/lib/db";
import { chatSendSchema } from "@/lib/validations/chat";
import { completeStream, AiUnavailableError } from "@/lib/ai";
import { getPersona } from "@/lib/ai/personas";
import { buildUserContext, markMemoriesUsed } from "@/lib/ai/context";
import { extractActions } from "@/lib/ai/intent";
import { applyAction, type SavedAs } from "@/lib/ai/actions";
import type { AiMessage } from "@/lib/ai/types";
import type { Prisma } from "@prisma/client";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const HISTORY_TURNS = 30; // last N messages loaded into LLM context

function deriveTitle(text: string): string {
  const clean = text.trim().replace(/\s+/g, " ");
  return clean.length > 60 ? `${clean.slice(0, 57)}…` : clean || "New chat";
}

function sseEvent(payload: unknown): string {
  return `data: ${JSON.stringify(payload)}\n\n`;
}

export async function POST(req: NextRequest) {
  let userId: string;
  try {
    userId = await requireUserId();
  } catch (err) {
    return toErrorResponse(err);
  }

  let parsed: ReturnType<typeof chatSendSchema.parse>;
  try {
    const body = await req.json();
    parsed = chatSendSchema.parse(body);
  } catch (err) {
    return toErrorResponse(err);
  }

  const { content, persona: personaId } = parsed;
  let sessionId = parsed.sessionId;

  try {
    // 1. Ensure session
    if (sessionId) {
      const owned = await prisma.chatSession.findFirst({
        where: { id: sessionId, userId },
        select: { id: true },
      });
      if (!owned) throw new HttpError(404, "Session not found");
    } else {
      const created = await prisma.chatSession.create({
        data: {
          userId,
          title: deriveTitle(content),
          persona: personaId,
        },
        select: { id: true },
      });
      sessionId = created.id;
    }

    // 2. Persist user message
    await prisma.chatMessage.create({
      data: {
        sessionId,
        userId,
        role: "USER",
        content,
      },
    });

    // 3. Load history (most recent N, in chronological order) + context
    const [historyDesc, context] = await Promise.all([
      prisma.chatMessage.findMany({
        where: { sessionId },
        orderBy: { createdAt: "desc" },
        take: HISTORY_TURNS,
        select: { role: true, content: true },
      }),
      buildUserContext(userId),
    ]);
    const history = historyDesc.reverse();

    const persona = getPersona(personaId);
    const systemPrompt = `${persona.systemPrompt}\n\n${context.text}`;

    const messages: AiMessage[] = history.map((m) => ({
      role: m.role === "USER" ? "user" : m.role === "ASSISTANT" ? "assistant" : "system",
      content: m.content,
    }));

    // Bump memory usage in the background; don't block the response.
    void markMemoriesUsed(context.usedMemoryIds);

    // 4. Stream
    const sessionIdSafe = sessionId;
    const encoder = new TextEncoder();
    const aborter = new AbortController();
    req.signal.addEventListener("abort", () => aborter.abort());

    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        let assistantText = "";
        let provider = "";
        let model = "";

        // First event: session metadata so client can update URL immediately.
        controller.enqueue(
          encoder.encode(
            sseEvent({ type: "session", sessionId: sessionIdSafe }),
          ),
        );

        try {
          for await (const chunk of completeStream({
            system: systemPrompt,
            messages,
            temperature: 0.7,
            maxOutputTokens: 1024,
            signal: aborter.signal,
          })) {
            assistantText += chunk.delta;
            provider = chunk.provider;
            model = chunk.model;
            controller.enqueue(
              encoder.encode(sseEvent({ type: "token", delta: chunk.delta })),
            );
            if (aborter.signal.aborted) break;
          }
        } catch (err) {
          // Client aborted (navigation, Stop button, HMR, browser tab closed).
          // Don't persist a fake error row or push a 500 — the client is gone.
          const isAbort =
            (err instanceof Error && err.name === "AbortError") ||
            aborter.signal.aborted;
          if (isAbort) {
            try {
              controller.close();
            } catch {
              /* already closed */
            }
            return;
          }

          const status = err instanceof AiUnavailableError ? 503 : 500;
          const message = err instanceof Error ? err.message : String(err);
          // Persist the failure on the assistant row so history reflects it.
          await prisma.chatMessage.create({
            data: {
              sessionId: sessionIdSafe,
              userId,
              role: "ASSISTANT",
              content: assistantText || `(error: ${message})`,
              errorCode: String(status),
              provider: provider || null,
              model: model || null,
            },
          });
          controller.enqueue(
            encoder.encode(
              sseEvent({ type: "error", status, message }),
            ),
          );
          controller.enqueue(encoder.encode("data: [DONE]\n\n"));
          controller.close();
          return;
        }

        // 5. Persist assistant message + run intent extraction.
        let actions: SavedAs[] = [];
        let actionsJson: Prisma.JsonValue | null = null;
        try {
          const extracted = await extractActions({
            userMessage: content,
            assistantReply: assistantText,
          });
          for (const action of extracted) {
            const saved = await applyAction({
              userId,
              action,
              sourceText: content,
              sourceSessionId: sessionIdSafe,
            });
            actions.push(saved);
          }
          if (actions.length) actionsJson = actions as unknown as Prisma.JsonValue;
        } catch (err) {
          console.warn("[ai] action application failed:", err);
        }

        const savedAssistant = await prisma.chatMessage.create({
          data: {
            sessionId: sessionIdSafe,
            userId,
            role: "ASSISTANT",
            content: assistantText,
            provider: provider || null,
            model: model || null,
            actionsJson: actionsJson ?? undefined,
          },
          select: { id: true },
        });

        // Bump session updatedAt so it floats to the top of the sidebar.
        await prisma.chatSession.update({
          where: { id: sessionIdSafe },
          data: { updatedAt: new Date() },
        });

        controller.enqueue(
          encoder.encode(
            sseEvent({
              type: "done",
              sessionId: sessionIdSafe,
              messageId: savedAssistant.id,
              actions,
              provider,
              model,
              context: context.meta,
            }),
          ),
        );
        controller.enqueue(encoder.encode("data: [DONE]\n\n"));
        controller.close();
      },
      cancel() {
        aborter.abort();
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
      },
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}

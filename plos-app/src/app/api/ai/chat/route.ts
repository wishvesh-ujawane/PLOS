/**
 * POST /api/ai/chat
 *
 * Streaming chat endpoint (Server-Sent Events).
 *
 * Body (JSON):
 *   { sessionId?: string, content: string, persona?: "builder" }
 *
 * Behaviour (post chat-audit 2026-06-15):
 *   1. If sessionId is omitted, creates a new ChatSession.
 *   2. Appends the user message to ChatMessage.
 *   3. Loads the full session history + user context block.
 *   4. Streams the assistant reply via SSE: data: {type:"token",delta:"..."}
 *   5. PERSISTS the assistant ChatMessage row immediately when the stream
 *      ends (actionsJson = null), then emits:
 *         data: {type:"done", sessionId, messageId, actions:[], provider, model, context}
 *      This flips the UI out of `streaming: true` the instant the model
 *      stops yielding tokens. The connection stays open.
 *   6. Runs intent extraction in the background (15s hard timeout in
 *      lib/ai/intent.ts), applies actions, UPDATEs the assistant row with
 *      `actionsJson`, and emits:
 *         data: {type:"done-actions", messageId, actions}
 *      followed by:  data: [DONE]
 *      Then closes the controller.
 *   7. If the client disconnects between (5) and (6) we still finish
 *      extraction + persistence server-side â€” chips show on next refetch.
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
import { PLOS_TIMEZONE, todayIsoIst } from "@/lib/utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Last N messages loaded into LLM context. Trimmed from 30 â†’ 16 after the
// chat audit: llama3.1-class models stop reliably attending much past this,
// and the saved tokens are pure latency win.
const HISTORY_TURNS = 16;

function deriveTitle(text: string): string {
  const clean = text.trim().replace(/\s+/g, " ");
  return clean.length > 60 ? `${clean.slice(0, 57)}â€¦` : clean || "New chat";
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

    // 3. Load history (most recent N, in chronological order) + context + user preference
    const [historyDesc, context, userRow] = await Promise.all([
      prisma.chatMessage.findMany({
        where: { sessionId },
        orderBy: { createdAt: "desc" },
        take: HISTORY_TURNS,
        select: { role: true, content: true },
      }),
      buildUserContext(userId),
      prisma.user.findUnique({
        where: { id: userId },
        select: { aiProvider: true },
      }),
    ]);
    const history = historyDesc.reverse();
    // ADL #34: per-user provider override. NULL = use server chain.
    const userAiProvider = (userRow?.aiProvider ?? null) as
      | "ollama"
      | "gemini"
      | "openai"
      | "anthropic"
      | "groq"
      | null;

    const persona = getPersona(personaId);

    // Authoritative "today" injected at the top of the system prompt. Local
    // models (Llama 3.1, etc.) fall back to their training-data year when
    // asked for relative dates ("this Friday", "next week") unless we make
    // the current date impossible to ignore. The 7-day map disambiguates
    // common phrases without leaving the model to do calendar arithmetic.
    //
    // All dates are computed in IST (Asia/Kolkata, +5:30) — the user's home
    // timezone — so "tomorrow" doesn't drift to the wrong calendar day in
    // the 5h30m window after IST midnight when UTC is still on the prior day.
    const now = new Date();
    const todayIso = todayIsoIst(now);
    const istFmt = new Intl.DateTimeFormat("en-GB", {
      timeZone: PLOS_TIMEZONE,
      weekday: "long",
    });
    const weekdayLong = istFmt.format(now);
    const upcoming: string[] = [];
    for (let i = 1; i <= 7; i++) {
      const d = new Date(now.getTime() + i * 86_400_000);
      const iso = todayIsoIst(d);
      const dow = istFmt.format(d);
      const label = i === 1 ? "tomorrow" : `next ${dow}`;
      upcoming.push(`- ${dow} (${iso}) = ${label}`);
    }
    const currentYear = todayIso.slice(0, 4);
    const dateBlock =
      `=== CURRENT DATE (authoritative — override any other date you think it is) ===\n` +
      `Today is ${weekdayLong}, ${todayIso} (IST, Asia/Kolkata).\n` +
      `Upcoming 7 days:\n${upcoming.join("\n")}\n` +
      `When the user says "today", "tomorrow", "this <weekday>", "next <weekday>",\n` +
      `or "in N days", resolve against ${todayIso}. Never use a year older than\n` +
      `${currentYear} for new tasks or appointments. If you are unsure of\n` +
      `a date, ask the user instead of guessing.\n` +
      `=== END CURRENT DATE ===\n`;

    const systemPrompt = `${dateBlock}\n${persona.systemPrompt}\n\n${context.text}`;

    const messages: AiMessage[] = history.map((m) => ({
      role: m.role === "USER" ? "user" : m.role === "ASSISTANT" ? "assistant" : "system",
      content: m.content,
    }));

    // Bump memory usage in the background; don't block the response.
    void markMemoriesUsed(context.usedMemoryIds);

    // 4. Stream
    //
    // The Ollama generation is deliberately decoupled from the client
    // connection. If the user navigates away (or closes the tab) we want the
    // full reply to keep generating and be persisted, so it's there when they
    // come back to the session. Therefore we do NOT propagate `req.signal`
    // into the provider chain or abort on `cancel()`. The client's explicit
    // Stop button works by aborting the fetch on its side; the server is
    // already wired to swallow controller-closed errors below.
    const sessionIdSafe = sessionId;
    const encoder = new TextEncoder();
    const aborter = new AbortController(); // unused, kept for shape compat

    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        let assistantText = "";
        let provider = "";
        let model = "";
        let clientGone = false;

        // Safely write to the SSE controller. Once the client disconnects the
        // controller throws on enqueue â€” we flip a flag and stop trying so
        // generation + persistence can continue uninterrupted in the
        // background.
        const safeEnqueue = (bytes: Uint8Array) => {
          if (clientGone) return;
          try {
            controller.enqueue(bytes);
          } catch {
            clientGone = true;
          }
        };
        const safeClose = () => {
          if (clientGone) return;
          try {
            controller.close();
          } catch {
            /* already closed */
          }
        };

        // First event: session metadata so client can update URL immediately.
        safeEnqueue(
          encoder.encode(
            sseEvent({ type: "session", sessionId: sessionIdSafe }),
          ),
        );

        try {
          for await (const chunk of completeStream(
            {
              system: systemPrompt,
              messages,
              temperature: 0.7,
              maxOutputTokens: 1024,
              // No signal: keep generating even if the client disconnects.
            },
            userAiProvider,
          )) {
            assistantText += chunk.delta;
            provider = chunk.provider;
            model = chunk.model;
            safeEnqueue(
              encoder.encode(sseEvent({ type: "token", delta: chunk.delta })),
            );
          }
        } catch (err) {
          // Defensive: provider-level aborts shouldn't happen now that we
          // don't pass a signal, but keep the guard so a future change can't
          // silently start persisting fake error rows.
          const isAbort =
            (err instanceof Error && err.name === "AbortError") ||
            aborter.signal.aborted;
          if (isAbort) {
            safeClose();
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
          safeEnqueue(
            encoder.encode(
              sseEvent({ type: "error", status, message }),
            ),
          );
          safeEnqueue(encoder.encode("data: [DONE]\n\n"));
          safeClose();
          return;
        }

        // â”€â”€â”€ PHASE A â€” persist assistant row + emit `done` IMMEDIATELY â”€â”€â”€
        // Done BEFORE intent extraction so the UI flips out of streaming
        // state the instant the model stops yielding tokens. The actions
        // array starts empty and is updated by phase B's `done-actions`
        // event (or, if the client disconnects, by the next refetch).
        const savedAssistant = await prisma.chatMessage.create({
          data: {
            sessionId: sessionIdSafe,
            userId,
            role: "ASSISTANT",
            content: assistantText,
            provider: provider || null,
            model: model || null,
          },
          select: { id: true },
        });

        // Bump session updatedAt so it floats to the top of the sidebar.
        await prisma.chatSession.update({
          where: { id: sessionIdSafe },
          data: { updatedAt: new Date() },
        });

        safeEnqueue(
          encoder.encode(
            sseEvent({
              type: "done",
              sessionId: sessionIdSafe,
              messageId: savedAssistant.id,
              actions: [] as SavedAs[],
              provider,
              model,
              context: context.meta,
            }),
          ),
        );

        // â”€â”€â”€ PHASE B â€” background-ish intent extraction + actions â”€â”€â”€â”€â”€â”€â”€â”€
        // Same SSE connection stays open. Intent extraction has its own
        // 15s hard timeout (see lib/ai/intent.ts); a failure here NEVER
        // corrupts the already-persisted assistant row.
        const actions: SavedAs[] = [];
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
          if (actions.length) {
            actionsJson = actions as unknown as Prisma.JsonValue;
            await prisma.chatMessage.update({
              where: { id: savedAssistant.id },
              data: { actionsJson: actionsJson ?? undefined },
            });
          }
        } catch (err) {
          console.warn("[ai] action application failed:", err);
        }

        safeEnqueue(
          encoder.encode(
            sseEvent({
              type: "done-actions",
              messageId: savedAssistant.id,
              actions,
            }),
          ),
        );
        safeEnqueue(encoder.encode("data: [DONE]\n\n"));
        safeClose();
      },
      cancel() {
        // Client navigated away or closed the tab. Do NOT abort the provider
        // â€” we let the generation finish so the reply still gets persisted
        // and shows up next time the user opens the session. Phase B
        // (intent extraction) also continues server-side and updates the
        // assistant row's actionsJson; client sees chips on next refetch.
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


/**
 * POST /api/ai/chat
 *
 * Body:  { messages: ChatMessage[], persona?: "builder" }
 * Resp:  {
 *          reply: string,
 *          actions: Array<{ type, ...payload, savedAs?: { id, kind } }>,
 *          provider: "gemini",
 *          model: "gemini-1.5-flash",
 *          backlogSaved: number
 *        }
 *
 * Side-effects: persists feature_request actions into BacklogItem.
 * Tenant: requireUserId() — all BacklogItem writes are scoped.
 */
import { NextRequest, NextResponse } from "next/server";
import { requireUserId, toErrorResponse } from "@/lib/api";
import { prisma } from "@/lib/db";
import { chatRequestSchema } from "@/lib/validations/chat";
import { complete, AiUnavailableError } from "@/lib/ai";
import { getPersona } from "@/lib/ai/personas";
import { parseEnvelope } from "@/lib/ai/envelope";
import type { BacklogStatus, BacklogSource, Priority } from "@prisma/client";

const VALID_AREAS = new Set([
  "dashboard", "tasks", "projects", "habits", "goals", "planning",
  "journal", "ideas", "health", "learning", "finance", "relations",
  "chat", "backlog", "settings", "ai", "other",
]);

export async function POST(req: NextRequest) {
  try {
    const userId = await requireUserId();
    const body = await req.json();
    const { messages, persona: personaId } = chatRequestSchema.parse(body);

    // Last message must come from the user — sanity guard.
    if (messages[messages.length - 1].role !== "user") {
      return NextResponse.json(
        { error: "Last message must be from the user." },
        { status: 400 },
      );
    }

    const persona = getPersona(personaId);
    const userText = messages[messages.length - 1].content;

    let envelopeRaw: string;
    let providerId: string;
    let modelName: string;
    try {
      const result = await complete({
        system: persona.systemPrompt,
        messages,
        jsonMode: true,
        temperature: 0.7,
        maxOutputTokens: 1024,
      });
      envelopeRaw = result.text;
      providerId = result.provider;
      modelName = result.model;
    } catch (err) {
      if (err instanceof AiUnavailableError) {
        return NextResponse.json({ error: err.message }, { status: 503 });
      }
      throw err;
    }

    const envelope = parseEnvelope(envelopeRaw);

    // Persist feature_request actions into BacklogItem
    const saved: Array<{ id: string; kind: string }> = [];
    for (const action of envelope.actions) {
      if (action.type === "feature_request") {
        const area = VALID_AREAS.has(action.area) ? action.area : "other";
        const item = await prisma.backlogItem.create({
          data: {
            userId,
            title: action.title,
            description: action.description || null,
            area,
            priority: (action.priority as Priority) ?? "P3",
            status: "NEW" as BacklogStatus,
            source: "CHAT" as BacklogSource,
            sourceText: userText,
          },
          select: { id: true },
        });
        saved.push({ id: item.id, kind: "backlog" });
      }
    }

    return NextResponse.json({
      reply: envelope.reply,
      actions: envelope.actions.map((a, i) => ({ ...a, savedAs: saved[i] })),
      backlogSaved: saved.length,
      provider: providerId,
      model: modelName,
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}

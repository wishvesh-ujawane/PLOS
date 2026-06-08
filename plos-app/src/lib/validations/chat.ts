import { z } from "zod";

export const chatMessageSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().min(1).max(8000),
});

export const chatRequestSchema = z.object({
  // Full conversation history (client-side state). Last entry MUST be from user.
  messages: z.array(chatMessageSchema).min(1).max(40),
  persona: z.enum(["builder"]).optional().default("builder"),
});

export type ChatRequest = z.infer<typeof chatRequestSchema>;
export type ChatMessage = z.infer<typeof chatMessageSchema>;

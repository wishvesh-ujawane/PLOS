"use client";

import { useMutation } from "@tanstack/react-query";
import { api } from "@/lib/fetcher";
import type { ChatMessage } from "@/lib/validations/chat";

export interface ChatAction {
  type: "feature_request";
  title: string;
  description?: string;
  area?: string;
  priority?: "P1" | "P2" | "P3" | "P4";
  savedAs?: { id: string; kind: string };
}

export interface ChatResponse {
  reply: string;
  actions: ChatAction[];
  backlogSaved: number;
  provider: string;
  model: string;
}

export interface ChatRequest {
  messages: ChatMessage[];
  persona?: "builder";
}

export function useSendChat() {
  return useMutation<ChatResponse, Error, ChatRequest>({
    mutationFn: (input) =>
      api<ChatResponse>("/api/ai/chat", { method: "POST", body: input }),
  });
}

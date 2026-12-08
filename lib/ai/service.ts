/* eslint-disable @typescript-eslint/no-explicit-any */
import "server-only";

import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getCurrentUser } from "@/lib/supabase/server";
import { fetchPublishedProducts } from "@/lib/catalog";
import { getAIProvider } from "./provider";
import type { AIMessage, AIChatResponse, AISurface } from "./types";

export type ChatResult =
  | { ok: true; conversationId: string; reply: string; products: { id: string; name: string; reason: string }[]; disclaimer: string }
  | { ok: false; error: string };

export async function runChat(input: {
  surface: AISurface;
  message: string;
  conversationId?: string | null;
  guestToken?: string | null;
}): Promise<ChatResult> {
  const message = (input.message ?? "").trim();
  if (message.length < 1 || message.length > 2000) {
    return { ok: false, error: "Message must be between 1 and 2000 characters." };
  }

  const admin = createSupabaseAdminClient();
  if (!admin) return { ok: false, error: "AI service is not configured." };

  const user = await getCurrentUser();
  const userId = user?.id ?? null;

  // find or create conversation
  let conversationId = input.conversationId ?? null;
  if (conversationId) {
    const { data: conv } = await admin
      .from("ai_conversations")
      .select("id, user_id, guest_token, surface")
      .eq("id", conversationId)
      .maybeSingle();
    if (!conv || (userId && conv.user_id && conv.user_id !== userId) || (!userId && conv.guest_token && conv.guest_token !== input.guestToken)) {
      conversationId = null;
    }
  }

  if (!conversationId) {
    const { data: conv, error } = await admin
      .from("ai_conversations")
      .insert({
        surface: input.surface,
        user_id: userId,
        guest_token: userId ? null : (input.guestToken ?? null),
        status: "open",
      })
      .select("id")
      .single();
    if (error || !conv) return { ok: false, error: "Could not start conversation." };
    conversationId = conv.id;
  }

  // load history
  const { data: historyRows } = await admin
    .from("ai_messages")
    .select("role, content")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: true })
    .limit(40);
  const history: AIMessage[] = (historyRows ?? []).map((r: any) => ({ role: r.role, content: r.content }));

  // store user message
  await admin.from("ai_messages").insert({
    conversation_id: conversationId,
    role: "user",
    content: message,
  });

  const catalog = await fetchPublishedProducts();

  const provider = getAIProvider();
  const reqMessages: AIMessage[] = [...history, { role: "user", content: message }];
  const response: AIChatResponse = await provider.chat({
    surface: input.surface,
    messages: reqMessages,
    user: user ? { id: user.id, email: user.email } : null,
    guestToken: input.guestToken ?? null,
    locale: "en",
    catalog,
  });

  // store assistant message
  await admin.from("ai_messages").insert({
    conversation_id: conversationId,
    role: "assistant",
    content: response.text,
    product_ids: response.products.map((p) => p.id),
  });

  // log usage
  await admin.from("ai_usage").insert({
    conversation_id: conversationId,
    surface: input.surface,
    request_tokens: response.usage.requestTokens,
    response_tokens: response.usage.responseTokens,
    latency_ms: response.usage.latencyMs,
    status: "ok",
  });

  return {
    ok: true,
    conversationId: conversationId as string,
    reply: response.text,
    products: response.products,
    disclaimer: response.disclaimer,
  };
}

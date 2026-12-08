export type AISurface = "storefront" | "account" | "admin";

export type AIMessage = {
  role: "user" | "assistant" | "system";
  content: string;
};

export type AIProductRef = {
  id: string;
  slug?: string;
  name: string;
  reason: string;
};

/* eslint-disable @typescript-eslint/no-explicit-any */
export type AIChatRequest = {
  surface: AISurface;
  messages: AIMessage[];
  user?: { id: string; email?: string | null } | null;
  guestToken?: string | null;
  locale?: string;
};

export type AIChatResponse = {
  text: string;
  products: AIProductRef[];
  confidence: number;
  usage: { requestTokens: number; responseTokens: number; latencyMs: number };
  disclaimer: string;
};

export interface AIProvider {
  chat(request: AIChatRequest & { catalog: any[] }): Promise<AIChatResponse>;
}

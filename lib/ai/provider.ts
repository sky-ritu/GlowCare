import "server-only";
import type { AIProvider } from "./types";
import { MockAIProvider } from "./mock";

export function getAIProvider(): AIProvider {
  return new MockAIProvider();
}

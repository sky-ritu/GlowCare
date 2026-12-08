import { describe, it, expect } from "vitest";
import { getTrustedClientIp } from "@/lib/security/client-ip";
import { backoffSeconds, isRetryable } from "@/lib/outbox";

describe("getTrustedClientIp", () => {
  it("prefers vercel forwarded ip", () => {
    const h = new Map([["x-vercel-forwarded-for", "1.2.3.4, 5.6.7.8"]]);
    expect(getTrustedClientIp({ get: (n) => h.get(n) ?? null })).toBe("1.2.3.4");
  });
  it("uses cf connecting ip", () => {
    const h = new Map([["cf-connecting-ip", "9.9.9.9"]]);
    expect(getTrustedClientIp({ get: (n) => h.get(n) ?? null })).toBe("9.9.9.9");
  });
  it("ignores arbitrary x-forwarded-for", () => {
    const h = new Map([["x-forwarded-for", "10.0.0.1"]]);
    expect(getTrustedClientIp({ get: (n) => h.get(n) ?? null })).toBe("unknown");
  });
});

describe("outbox backoff", () => {
  it("increases with attempts", () => {
    expect(backoffSeconds(1)).toBeLessThan(backoffSeconds(3));
  });
  it("caps at 60 minutes", () => {
    expect(backoffSeconds(20)).toBeLessThanOrEqual(3600);
  });
  it("retryable until max", () => {
    expect(isRetryable(1, 5)).toBe(true);
    expect(isRetryable(5, 5)).toBe(false);
  });
});
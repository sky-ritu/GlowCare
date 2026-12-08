import { describe, it, expect } from "vitest";
import { validateUploadInput } from "@/lib/uploads";

describe("validateUploadInput", () => {
  it("accepts valid jpeg", () => {
    expect(validateUploadInput({ contentType: "image/jpeg", fileName: "a.jpg", size: 100 })).toEqual({ ok: true });
  });
  it("rejects bad extension", () => {
    const r = validateUploadInput({ contentType: "image/jpeg", fileName: "a.png", size: 100 });
    expect(r.ok).toBe(false);
  });
  it("rejects oversized", () => {
    const r = validateUploadInput({ contentType: "image/png", fileName: "a.png", size: 6 * 1024 * 1024 });
    expect(r.ok).toBe(false);
  });
  it("rejects unknown mime", () => {
    const r = validateUploadInput({ contentType: "application/pdf", fileName: "a.pdf", size: 100 });
    expect(r.ok).toBe(false);
  });
});
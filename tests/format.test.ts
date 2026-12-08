import { describe, it, expect } from "vitest";
import { formatBDT } from "@/lib/format";

describe("formatBDT", () => {
  it("formats whole taka", () => expect(formatBDT(125000)).toBe("৳1,250"));
  it("formats poisha", () => expect(formatBDT(125050)).toBe("৳1,250.5"));
});
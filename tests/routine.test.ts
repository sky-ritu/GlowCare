import { describe, it, expect } from "vitest";
import { buildRoutine } from "@/lib/products";

describe("buildRoutine", () => {
  it("does not exceed budget band", () => {
    const result = buildRoutine({ skin: "", budgetTaka: 3500, concerns: [], currentRoutine: "", preference: "", sensitivity: "" });
    for (const step of [...result.morning, ...result.evening]) {
      if (step.product) expect(step.product.priceMinor).toBeLessThanOrEqual(350000);
    }
  });

  it("omits steps when no affordable option instead of substituting", () => {
    const result = buildRoutine({ skin: "", budgetTaka: 1000, concerns: [], currentRoutine: "", preference: "", sensitivity: "" });
    expect(result.omitted.length).toBeGreaterThan(0);
  });

  it("excludes exfoliating acids for gentle sensitivity", () => {
    const result = buildRoutine({ skin: "", budgetTaka: 0, concerns: [], currentRoutine: "", preference: "", sensitivity: "gentle" });
    for (const step of [...result.morning, ...result.evening]) {
      if (step.product) {
        expect(step.product.ingredients.some((i) => /lactic acid/i.test(i))).toBe(false);
      }
    }
  });
});
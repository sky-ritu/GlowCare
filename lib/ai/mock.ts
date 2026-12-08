/* eslint-disable @typescript-eslint/no-explicit-any */
import "server-only";

import type { AIChatRequest, AIChatResponse, AIProductRef } from "./types";
import { buildRoutine } from "@/lib/products";
import { formatBDT } from "@/lib/format";

const MEDICAL_KEYWORDS = [
  "rash", "burn", "wound", "infection", "bleeding", "pain", "swelling", "cyst", "melanoma",
  "eczema", "psoriasis", "rosacea severe", "allergic reaction", "hives", "blister", "lesion",
  "itching severely", "peeling skin", "open sore",
];

const SKIN_TYPES = ["Oily", "Dry", "Combination", "Sensitive", "Normal"];

const CONCERN_MAP: Record<string, string> = {
  acne: "Breakouts",
  breakout: "Breakouts",
  pimple: "Breakouts",
  blackhead: "Blackheads",
  dehydration: "Dehydration",
  dehydrated: "Dehydration",
  dry: "Dehydration",
  "uneven tone": "Uneven tone",
  hyperpigmentation: "Uneven tone",
  "dark spot": "Uneven tone",
  "fine line": "Fine lines",
  wrinkle: "Fine lines",
  aging: "Fine lines",
  barrier: "Barrier care",
};

const CATEGORY_KEYWORDS: Record<string, string> = {
  cleanser: "Cleanser",
  toner: "Toner",
  serum: "Serum",
  moisturizer: "Moisturizer",
  moisturiser: "Moisturizer",
  sunscreen: "Sunscreen",
  spf: "Sunscreen",
  exfoliator: "Exfoliator",
  "eye cream": "Eye Care",
  mask: "Face Mask",
};

function normalize(s: string): string {
  return s.toLowerCase();
}

function detectSkinType(text: string): string {
  const t = normalize(text);
  for (const st of SKIN_TYPES) {
    if (t.includes(st.toLowerCase())) return st;
  }
  if (t.includes("oily")) return "Oily";
  if (t.includes("dry")) return "Dry";
  if (t.includes("sensitive")) return "Sensitive";
  if (t.includes("combination")) return "Combination";
  return "";
}

function detectConcerns(text: string): string[] {
  const t = normalize(text);
  const out = new Set<string>();
  for (const [kw, concern] of Object.entries(CONCERN_MAP)) {
    if (t.includes(kw)) out.add(concern);
  }
  return Array.from(out);
}

function detectCategory(text: string): string | null {
  const t = normalize(text);
  for (const [kw, cat] of Object.entries(CATEGORY_KEYWORDS)) {
    if (t.includes(kw)) return cat;
  }
  return null;
}

function hasMedicalRisk(text: string): boolean {
  const t = normalize(text);
  return MEDICAL_KEYWORDS.some((k) => t.includes(k));
}

function productReason(p: any, concerns: string[], skinType: string): string {
  const reasons: string[] = [];
  if (skinType && (p.skin?.includes(skinType) || p.skin?.includes("All skin types"))) {
    reasons.push(`suits ${skinType.toLowerCase()} skin`);
  }
  const overlap = (p.concerns ?? []).filter((c: string) => concerns.includes(c));
  if (overlap.length > 0) reasons.push(`targets ${overlap.join(", ").toLowerCase()}`);
  if (reasons.length === 0) reasons.push("a gentle everyday option from the GlowCare catalogue");
  return `Recommended because it ${reasons.join(" and ")}.`;
}

function filterProducts(catalog: any[], skinType: string, concerns: string[], category: string | null): any[] {
  let list = catalog.filter((p) => p.status === undefined || p.status === "active");
  if (category) list = list.filter((p) => p.category === category);
  if (skinType) {
    list = list.filter((p) => (p.skin ?? []).includes(skinType) || (p.skin ?? []).includes("All skin types"));
  }
  if (concerns.length > 0) {
    list = list.filter((p) => (p.concerns ?? []).some((c: string) => concerns.includes(c)));
  }
  // in stock only
  list = list.filter((p) => (p.stock ?? 0) > 0);
  return list;
}

export class MockAIProvider {
  async chat(request: AIChatRequest & { catalog: any[] }): Promise<AIChatResponse> {
    const start = Date.now();
    const catalog = request.catalog ?? [];
    const lastUser = [...request.messages].reverse().find((m) => m.role === "user");
    const text = lastUser?.content ?? "";
    const t = normalize(text);

    const skinType = detectSkinType(text);
    const concerns = detectConcerns(text);
    const category = detectCategory(text);

    const disclaimer =
      "GlowAI provides general skincare information and cosmetic product guidance. It is not medical advice, diagnosis, or treatment. For persistent, painful, or worsening skin conditions, consult a qualified healthcare professional.";

    // Medical risk handling
    if (hasMedicalRisk(text)) {
      const reply =
        "I'm sorry you're dealing with that. I can't diagnose or treat skin conditions, and some symptoms deserve prompt attention from a clinician. " +
        "Please consider speaking with a dermatologist or healthcare professional, especially if the area is painful, spreading, bleeding, or not improving. " +
        "In the meantime, I can share gentle, non-irritating product options from the GlowCare catalogue if that would help.";
      const latency = Date.now() - start;
      return {
        text: reply,
        products: [],
        confidence: 0.4,
        usage: { requestTokens: text.length, responseTokens: reply.length, latencyMs: latency },
        disclaimer,
      };
    }

    // Routine request
    if (t.includes("routine") || t.includes("regimen")) {
      const st = skinType || "Combination";
      const result = buildRoutine(
        { skin: st, budgetTaka: 0, concerns, currentRoutine: "", preference: "", sensitivity: concerns.includes("Barrier care") ? "gentle" : "normal" },
        catalog,
      );
      const productRefs: AIProductRef[] = result.distinct.map((p) => ({
        id: p.id,
        slug: p.slug,
        name: p.name,
        reason: productReason(p, concerns, st),
      }));
      const reply =
        `Here's a ${st.toLowerCase()}-skin-friendly routine built only from products in the GlowCare catalogue. ` +
        (result.omitted.length ? `I omitted a step where nothing affordable fit: ${result.omitted.join(", ")}. ` : "") +
        "Apply sunscreen every morning and patch-test new products first.";
      const latency = Date.now() - start;
      return { text: reply, products: productRefs, confidence: 0.8, usage: { requestTokens: text.length, responseTokens: reply.length, latencyMs: latency }, disclaimer };
    }

    // Ingredient explanation
    if (t.includes("ingredient")) {
      const mentioned = catalog
        .flatMap((p: any) => (p.ingredients ?? []).map((i: string) => ({ name: i, product: p.name })))
        .filter((x: any) => t.includes(x.name.toLowerCase()));
      const unique = Array.from(new Map(mentioned.map((x: any) => [x.name, x])).values());
      if (unique.length > 0) {
        const reply =
          unique.map((u: any) => `${u.name} appears in ${u.product} and is part of GlowCare's ingredient set.`).join(" ") +
          " Ingredient notes here are general information, not medical advice.";
        const latency = Date.now() - start;
        return { text: reply, products: [], confidence: 0.7, usage: { requestTokens: text.length, responseTokens: reply.length, latencyMs: latency }, disclaimer };
      }
    }

    // Product recommendation
    let recs = filterProducts(catalog, skinType, concerns, category);
    if (recs.length === 0) {
      // fallback: by category only or all in-stock
      if (category) recs = catalog.filter((p: any) => p.category === category && (p.stock ?? 0) > 0);
      else recs = catalog.filter((p: any) => (p.stock ?? 0) > 0).slice(0, 4);
    }
    recs = recs.slice(0, 5);

    if (recs.length === 0) {
      const reply = "I couldn't find matching products in the GlowCare catalogue right now. Try browsing the shop or adjusting your skin type/concerns.";
      const latency = Date.now() - start;
      return { text: reply, products: [], confidence: 0.3, usage: { requestTokens: text.length, responseTokens: reply.length, latencyMs: latency }, disclaimer };
    }

    const productRefs: AIProductRef[] = recs.map((p: any) => ({
      id: p.id,
      slug: p.slug,
      name: p.name,
      reason: productReason(p, concerns, skinType),
    }));

    const intro =
      skinType || concerns.length
        ? `Based on ${skinType ? skinType.toLowerCase() + " skin" : "your needs"}${concerns.length ? " and concerns around " + concerns.join(", ").toLowerCase() : ""}, here are products from the GlowCare catalogue:`
        : "Here are some GlowCare essentials that may suit you:";

    const reply = `${intro} ${recs.map((p: any) => `${p.name} (${formatBDT(p.priceMinor)})`).join(", ")}. Always patch-test new products and introduce actives slowly.`;

    const latency = Date.now() - start;
    return {
      text: reply,
      products: productRefs,
      confidence: 0.75,
      usage: { requestTokens: text.length, responseTokens: reply.length, latencyMs: latency },
      disclaimer,
    };
  }
}

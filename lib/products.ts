/**
 * GlowCare catalogue — Phase 1
 *
 * The 12 products below are the client's approved prototype catalogue,
 * copied verbatim (names, copy, sizes, ingredients, ratings, stock).
 *
 * Prices in the prototype are USD demo values. The storefront trades in BDT,
 * so they are converted once here at a documented demo rate. Real prices are
 * set by the client in the admin (Phase 7); change DEMO_BDT_PER_USD or the
 * `price` values and the whole site follows. No price is hardcoded in a component.
 */

export const DEMO_BDT_PER_USD = 120;

export type Tone = "sand" | "blue" | "green" | "pink" | "lav";

export type Product = {
  id: string;
  slug: string;
  brand: string;
  name: string;
  category: string;
  priceMinor: number;
  rating: number;
  reviews: number;
  skin: string[];
  concerns: string[];
  ingredients: string[];
  description: string;
  size: string;
  tone: Tone;
  tag: string;
  stock: number;
};

export function toSlug(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

export const PRODUCTS: Product[] = [];

export function setProducts(list: Product[]) {
  PRODUCTS.splice(0, PRODUCTS.length, ...list);
}

export function getProductBySlug(slug: string): Product | undefined {
  return PRODUCTS.find((p) => p.slug === slug);
}

export function getProductById(id: string): Product | undefined {
  return PRODUCTS.find((p) => p.id === id);
}

/* ------------------------------------------------------------------ */
/* Taxonomy — mirrors the approved design, corrected against the data  */
/* ------------------------------------------------------------------ */

export type CategoryDef = {
  name: string;
  /** product.category value */
  key: string;
  /** plural label used in tiles and filters */
  label: string;
  blurb: string;
};

/** Display order preserved from the prototype. */
export const CATEGORIES: CategoryDef[] = [
  { name: "Cleansers", key: "Cleanser", label: "Cleansers", blurb: "Explore the edit →" },
  { name: "Toners", key: "Toner", label: "Toners", blurb: "Explore the edit →" },
  { name: "Serums", key: "Serum", label: "Serums", blurb: "Explore the edit →" },
  { name: "Moisturizers", key: "Moisturizer", label: "Moisturizers", blurb: "Explore the edit →" },
  { name: "Sunscreens", key: "Sunscreen", label: "Sunscreens", blurb: "Explore the edit →" },
  { name: "Exfoliators", key: "Exfoliator", label: "Exfoliators", blurb: "" },
  { name: "Eye Care", key: "Eye Care", label: "Eye Care", blurb: "Explore the edit →" },
  { name: "Face Masks", key: "Face Mask", label: "Face Masks", blurb: "Explore the edit →" },
];

export const SKIN_TYPES = ["Oily", "Dry", "Combination", "Sensitive", "Normal"] as const;

export const CONCERN_PILLS: { label: string; concern: string }[] = [
  { label: "Acne & breakouts", concern: "Breakouts" },
  { label: "Dark spots", concern: "Uneven tone" },
  { label: "Hyperpigmentation", concern: "Uneven tone" },
  { label: "Uneven skin tone", concern: "Uneven tone" },
  { label: "Dehydration", concern: "Dehydration" },
  { label: "Fine lines", concern: "Fine lines" },
  { label: "Blackheads & whiteheads", concern: "Blackheads" },
  { label: "Skin barrier care", concern: "Barrier care" },
];

export function countInCategory(key: string): number {
  return PRODUCTS.filter((p) => p.category === key).length;
}

export function matchesSkin(product: Product, selected: string[]): boolean {
  if (selected.length === 0) return true;
  if (product.skin.includes("All skin types")) return true;
  return selected.some((s) => product.skin.includes(s));
}

export type SortKey = "featured" | "price-low" | "price-high" | "rating";

export type ProductQuery = {
  categories?: string[];
  skin?: string[];
  concern?: string;
  maxMinor?: number;
  q?: string;
  sort?: SortKey;
};

export function filterProducts(all: Product[], query: ProductQuery): Product[] {
  const { categories = [], skin = [], concern, maxMinor, q, sort = "featured" } = query;
  const needle = (q ?? "").trim().toLowerCase();

  const list = all.filter((p) => {
    if (categories.length > 0 && !categories.includes(p.category)) return false;
    if (!matchesSkin(p, skin)) return false;
    if (concern && !p.concerns.includes(concern)) return false;
    if (typeof maxMinor === "number" && p.priceMinor > maxMinor) return false;
    if (needle) {
      const haystack = [p.name, p.category, p.brand, ...p.ingredients, ...p.concerns]
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(needle)) return false;
    }
    return true;
  });

  switch (sort) {
    case "price-low":
      return list.sort((a, b) => a.priceMinor - b.priceMinor);
    case "price-high":
      return list.sort((a, b) => b.priceMinor - a.priceMinor);
    case "rating":
      return list.sort((a, b) => b.rating - a.rating);
    default:
      return list;
  }
}

/* ------------------------------------------------------------------ */
/* Routine finder — deterministic, budget-safe (Phase 1 client rules)  */
/* ------------------------------------------------------------------ */

// Bands must be reachable by the catalogue: the cheapest product is ৳2,640.
export const BUDGET_OPTIONS = [
  { label: "No preference", value: 0 },
  { label: "Under ৳3,500", value: 3500 },
  { label: "Under ৳4,000", value: 4000 },
  { label: "Under ৳6,000", value: 6000 },
];

export const ROUTINE_CONCERNS = [
  "Dehydration",
  "Uneven tone",
  "Breakouts",
  "Barrier care",
  "Fine lines",
] as const;

export type RoutineInput = {
  skin: string;
  budgetTaka: number;
  concerns: string[];
  currentRoutine: string;
  preference: string;
  sensitivity: string;
};

export type RoutineStep = { product: Product | null; label: string };

export type RoutineResult = {
  morning: RoutineStep[];
  evening: RoutineStep[];
  distinct: Product[];
  budgetTaka: number;
  skin: string;
  omitted: string[];
};

/**
 * Rules:
 *  - only products compatible with the chosen skin type (universal products always match)
 *  - never exceed the budget band; a step with no affordable option is omitted, never substituted
 *  - concern overlap raises a product's rank
 *  - "keep it gentle" excludes exfoliating acids
 */
export function buildRoutine(input: RoutineInput, catalog: Product[] = PRODUCTS): RoutineResult {
  const { skin, budgetTaka, concerns, sensitivity } = input;
  const budgetMinor = budgetTaka > 0 ? budgetTaka * 100 : Number.POSITIVE_INFINITY;

  const eligible = catalog.filter((p) => {
    const skinOk = skin === "" || p.skin.includes(skin) || p.skin.includes("All skin types");
    const budgetOk = p.priceMinor <= budgetMinor;
    const gentleOk =
      sensitivity !== "gentle" || !p.ingredients.some((i) => /lactic acid/i.test(i));
    return skinOk && budgetOk && gentleOk;
  });

  const score = (p: Product) => p.concerns.filter((c) => concerns.includes(c)).length;

  const pick = (category: string): Product | null => {
    const options = eligible.filter((p) => p.category === category);
    if (options.length === 0) return null;
    return [...options].sort((a, b) => score(b) - score(a) || b.rating - a.rating)[0];
  };

  const plan: { cat: string; label: string }[] = [
    { cat: "Cleanser", label: "Cleanse" },
    { cat: "Toner", label: "Tone" },
    { cat: "Serum", label: "Treat" },
    { cat: "Moisturizer", label: "Moisturise" },
    { cat: "Sunscreen", label: "Protect" },
  ];

  const eveningPlan: { cat: string; label: string }[] = [
    { cat: "Cleanser", label: "Cleanse" },
    { cat: "Serum", label: "Treat" },
    { cat: "Moisturizer", label: "Moisturise" },
  ];

  const morning = plan.map(({ cat, label }) => ({ label, product: pick(cat) }));
  const evening = eveningPlan.map(({ cat, label }) => ({ label, product: pick(cat) }));

  const distinct = [
    ...new Map(
      [...morning, ...evening]
        .map((s) => s.product)
        .filter((p): p is Product => Boolean(p))
        .map((p) => [p.id, p]),
    ).values(),
  ];

  const omitted = morning.filter((s) => !s.product).map((s) => s.label);

  return { morning, evening, distinct, budgetTaka, skin, omitted };
}

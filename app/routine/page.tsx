import type { Metadata } from "next";
import RoutineBuilder from "@/components/RoutineBuilder";
import { fetchPublishedProducts } from "@/lib/catalog";

export const metadata: Metadata = {
  title: "Routine finder — GlowCare",
  description:
    "Answer a few questions and build a simple morning and evening skincare routine from the GlowCare catalogue.",
};

export default async function RoutinePage() {
  const products = await fetchPublishedProducts().catch(() => []);
  return (
    <section className="view active" id="routineView">
      <RoutineBuilder products={products} />
    </section>
  );
}

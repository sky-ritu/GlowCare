import type { Metadata } from "next";
import { Suspense } from "react";
import ShopView from "@/components/ShopView";
import { fetchPublishedProducts } from "@/lib/catalog";

export const metadata: Metadata = {
  title: "Shop skincare — GlowCare",
  description:
    "Explore the GlowCare collection: cleansers, toners, serums, moisturisers, sunscreens and masks. Filter by category, skin type and price.",
};

export default async function ShopPage() {
  const products = await fetchPublishedProducts().catch(() => []);
  return (
    <section className="view active" id="shopView">
      <Suspense fallback={<div className="section" aria-hidden="true" />}>
        <ShopView products={products} />
      </Suspense>
    </section>
  );
}

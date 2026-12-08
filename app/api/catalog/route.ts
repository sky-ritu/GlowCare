import { NextResponse } from "next/server";
import { fetchPublishedProducts } from "@/lib/catalog";

export const revalidate = 60;

export async function GET() {
  try {
    const products = await fetchPublishedProducts();
    return NextResponse.json({ products });
  } catch (error) {
    return NextResponse.json(
      { products: [], error: error instanceof Error ? error.message : "Failed to load catalog" },
      { status: 500 }
    );
  }
}

"use server";

import { placeOrder, type PlaceOrderResult } from "@/lib/checkout";

export async function placeOrderAction(input: unknown): Promise<PlaceOrderResult> {
  return placeOrder(input);
}

export async function getShippingOptionsAction(input: { division: string; district: string }) {
  const { getShippingOptions } = await import("@/lib/checkout");
  return getShippingOptions(input);
}

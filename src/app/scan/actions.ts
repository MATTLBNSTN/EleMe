"use server";

import { redirect } from "next/navigation";
import { requireSession } from "@/lib/session";
import {
  createLookup,
  findCachedProduct,
  normalizeIdentifier,
  touchProductLastQueried,
} from "@/lib/products";

export type ScanState = { error?: string; lookupId?: number } | undefined;

export async function resolveIdentifier(
  _prev: ScanState,
  formData: FormData,
): Promise<ScanState> {
  const userId = await requireSession();
  const raw = formData.get("identifier")?.toString().trim();

  if (!raw) {
    return { error: "Enter a barcode or product name." };
  }

  const { type, value } = normalizeIdentifier(raw);

  // Cache short-circuit: if this product was already researched, go straight to details.
  const cached = findCachedProduct(value);
  if (cached) {
    touchProductLastQueried(cached.id);
    redirect(`/product/${cached.id}`);
  }

  // Miss: create a lookup job and show the loading screen while the LLM works.
  const lookupId = createLookup(userId, value, type);
  redirect(`/loading?id=${lookupId}`);
}

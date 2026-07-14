import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { getProfile } from "@/lib/users";
import { getV8Document } from "@/lib/product-v8";
import type { Recommendation } from "@/lib/product-v8";
import { parseProfile, isEmptyProfile } from "@/lib/agent/matchScore";
import {
  runRecommendationsAgent,
  type BootstrapResult,
} from "@/lib/agent/v8Pipeline";
import {
  getUserRecs,
  claimUserRecs,
  upsertUserRecs,
  failUserRecs,
} from "@/lib/agent/userRecs";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/**
 * GET /api/recommendations/[productId]
 *
 * Returns the logged-in user's personalized recommendations for a product.
 * On a cache miss it atomically claims the job (pending→running) and runs
 * agent 06 synchronously; concurrent polls see "pending" until it finishes.
 * Requires a v8 document for the product and a populated user profile.
 */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ productId: string }> },
) {
  // — Auth —
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ status: "error", error: "Not authenticated" }, { status: 401 });
  }
  const userId = session.userId;

  const { productId: productIdStr } = await params;
  const productId = Number(productIdStr);
  if (!Number.isInteger(productId) || productId <= 0) {
    return NextResponse.json(
      { status: "error", error: "Invalid product id" },
      { status: 400 },
    );
  }

  // — Profile gate —
  const profileRow = getProfile(userId);
  if (!profileRow) {
    return NextResponse.json({ status: "no-profile" });
  }
  const profile = parseProfile(profileRow);
  if (isEmptyProfile(profile)) {
    return NextResponse.json({ status: "no-profile" });
  }

  // — v8 document —
  const doc = getV8Document(productId);
  if (!doc) {
    return NextResponse.json(
      { status: "error", error: "Product not found" },
      { status: 404 },
    );
  }

  // — Cache check —
  const cached = getUserRecs(productId, userId);
  if (cached?.status === "done") {
    return NextResponse.json({ status: "done", recs: cached.recs });
  }
  if (cached?.status === "running") {
    // Another request owns the compute; client should poll.
    return NextResponse.json({ status: "pending" });
  }

  // — Claim —
  if (!claimUserRecs(productId, userId)) {
    // Someone else just claimed it (race) — treat as pending.
    return NextResponse.json({ status: "pending" });
  }

  // — Compute (synchronous, in this request) —
  try {
    const bootstrap: BootstrapResult = {
      brand: doc.brand,
      name: doc.name,
      size: doc.size,
      sku: doc.sku,
      category: doc.category,
      tagline: doc.tagline,
      imageUrl: doc.packshotImage ?? null,
      inciList: doc.ingredients.map((i) => ({
        inciName: i.inciName,
        concentration: i.concentration.value,
      })),
    };

    const recs: Recommendation[] = await runRecommendationsAgent(
      bootstrap,
      doc.ingredients,
      doc.pricing,
      profile,
      undefined,
    );

    upsertUserRecs(productId, userId, recs);
    return NextResponse.json({ status: "done", recs });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    failUserRecs(productId, userId, message);
    return NextResponse.json(
      { status: "error", error: "Could not generate recommendations right now." },
      { status: 500 },
    );
  }
}

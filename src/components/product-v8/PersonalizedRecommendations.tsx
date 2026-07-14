"use client";

import { useEffect, useRef, useState } from "react";
import RecommendationsPanel from "./RecommendationsPanel";
import type { Recommendation } from "@/lib/product-v8";

type RecStatus = "done" | "pending" | "no-profile" | "error";

/**
 * Wraps RecommendationsPanel so that, for logged-in users with a profile,
 * the neutral recs from the v8 document render immediately and are then
 * swapped for per-user personalized recs once the background route finishes.
 *
 * For anonymous users (no profile) the neutral recs render and stay — no
 * fetch is issued.
 */
export default function PersonalizedRecommendations({
  productId,
  neutralRecs,
  personalizedRecs,
  hasProfile,
}: {
  productId: number;
  neutralRecs: Recommendation[];
  personalizedRecs: Recommendation[] | null;
  hasProfile: boolean;
}) {
  // Server-rendered personalized recs (cache hit on the page) short-circuit.
  const [recs, setRecs] = useState<Recommendation[] | null>(personalizedRecs);
  const [status, setStatus] = useState<RecStatus>(
    personalizedRecs ? "done" : hasProfile ? "pending" : "no-profile",
  );
  const cancelledRef = useRef(false);

  useEffect(() => {
    cancelledRef.current = false;
    if (!hasProfile || personalizedRecs) return; // nothing to fetch

    let timer: ReturnType<typeof setTimeout> | undefined;
    const poll = async () => {
      if (cancelledRef.current) return;
      try {
        const res = await fetch(`/api/recommendations/${productId}`);
        const data = (await res.json()) as { status: string; recs?: Recommendation[] };
        if (cancelledRef.current) return;
        if (data.status === "done" && data.recs) {
          setRecs(data.recs);
          setStatus("done");
        } else if (data.status === "pending" || data.status === "running") {
          setStatus("pending");
          timer = setTimeout(poll, 1500);
        } else if (data.status === "no-profile") {
          setStatus("no-profile");
        } else {
          setStatus("error");
        }
      } catch {
        if (!cancelledRef.current) setStatus("error");
      }
    };
    poll();

    return () => {
      cancelledRef.current = true;
      if (timer) clearTimeout(timer);
    };
  }, [productId, hasProfile, personalizedRecs]);

  // While computing (or on error), show neutral recs as the base layer.
  const shown = recs ?? neutralRecs;
  return (
    <>
      {status === "pending" && (
        <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-muted mb-2">
          Personalizing for you…
        </p>
      )}
      <RecommendationsPanel recommendations={shown} />
    </>
  );
}

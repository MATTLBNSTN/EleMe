// Derive per-ingredient social chatter from the social agent's themes.
//
// The ingredients agent used to be asked to produce `chatter` (a per-ingredient
// social-buzz badge: HIGH CHATTER / TRENDING / etc. from mention volume), but
// the model has no social-listening access and correctly returned null for
// every ingredient in real runs (see execplans/ingredients-agent-slim.md,
// Surprises). Rather than ask the social agent to produce per-ingredient
// chatter (which would bloat that agent — the very failure mode we fixed for
// ingredients), we derive it here from the social agent's already-computed
// `themes[]`: if an ingredient name appears in a theme's text, that theme's
// mention volume drives the ingredient's chatter status.
//
// This is deliberately coarse — chatter is a coarse badge, not a metric. An
// ingredient matching multiple themes sums their mention counts. An
// ingredient matching no theme stays null (same as the model's prior
// always-null output — no regression).

import type { Ingredient, SocialIntelligence } from "@/lib/product-v8";

/** Chatter status thresholds, mirroring 01-ingredients-agent.md's table. */
function statusForMentions(count: number): {
  status: "high" | "trending" | "moderate" | "low";
  label: string;
} {
  if (count > 10_000) return { status: "high", label: "HIGH CHATTER" };
  if (count >= 3_000) return { status: "trending", label: "TRENDING" };
  return { status: "low", label: "LOW" };
  // Note: "moderate" (3k–10k stable) and "issues" (controversy) require
  // velocity/controversy signals the themes don't carry; we collapse 3k–10k
  // to "trending" and don't emit "issues" — acceptable for a coarse badge.
}

/**
 * Return a new ingredients array with `chatter` filled from social themes.
 * For each ingredient, sum mentionCount across themes whose text contains
 * the ingredient's inciName or commonName (case-insensitive). Does not mutate
 * the input. Returns the input unchanged if social is null/empty.
 */
export function deriveChatter(
  ingredients: Ingredient[],
  social: SocialIntelligence | null | undefined,
): Ingredient[] {
  const themes = social?.themes;
  if (!themes || themes.length === 0) return ingredients;

  return ingredients.map((ing) => {
    const needles = [ing.inciName, ing.commonName].filter((n): n is string => !!n && n.length > 2);
    if (needles.length === 0) return ing;

    let matched = 0;
    for (const t of themes) {
      const haystack = (t.theme ?? "").toLowerCase();
      if (needles.some((n) => haystack.includes(n.toLowerCase()))) {
        matched += t.mentionCount ?? 0;
      }
    }
    if (matched <= 0) return ing; // no theme mentions this ingredient

    const { status, label } = statusForMentions(matched);
    return {
      ...ing,
      chatter: { status, label, mentionCount: matched },
    };
  });
}

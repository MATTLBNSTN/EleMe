/* ===================================================================
   Match-score engine (agent 07) — pure TypeScript, no LLM.

   Implements the deterministic 4-subscore weighted scoring defined in
   research-prompts/07-match-score-agent.md:
     Ingredient quality  max 30  weight 30%  (product-intrinsic)
     Skin-type fit       max 25  weight 25%  (skin_type)
     Concern alignment   max 25  weight 25%  (concerns)
     Tolerance risk      max 20  weight 20%  (conditions/allergies/fitzpatrick/age/lifestyle)

   Caps: retinol + rosacea caps tolerance at 17; any allergy match caps
   the overall score at 40. Empty profile is handled by the caller
   (getMatchScore returns null) — this function assumes a real profile.

   The brief is the contract; the formulas below mirror its tables verbatim.
   =================================================================== */

import type {
  ProductDocument,
  Ingredient,
  ProfileSnapshot,
  MatchScore,
  MatchBreakdownItem,
  ProfileField,
  Source,
} from "@/lib/product-v8";

// ──────────────────────── helpers ────────────────────────

/** Lowercase haystack of an ingredient's names for keyword matching. */
function ingText(ing: Ingredient): string {
  return [ing.inciName, ing.commonName ?? "", ing.id].join(" ").toLowerCase();
}

/** True if any ingredient matches any keyword (substring, case-insensitive). */
function anyIngredientMatches(
  ingredients: Ingredient[],
  keywords: string[],
): Ingredient[] {
  const kws = keywords.map((k) => k.toLowerCase());
  return ingredients.filter((ing) => kws.some((k) => ingText(ing).includes(k)));
}

function hasRetinol(ingredients: Ingredient[]): boolean {
  return anyIngredientMatches(ingredients, [
    "retinol",
    "retinal",
    "retinoid",
    "retin-a",
    "retinoate",
  ]).length > 0;
}

/** Acid (AHA/BHA) at a concentration above the threshold. */
function acidAbovePct(ingredients: Ingredient[], threshold: number): boolean {
  return ingredients.some((ing) => {
    const t = ingText(ing);
    const isAcid =
      t.includes("salicylic acid") ||
      t.includes("glycolic acid") ||
      t.includes("lactic acid") ||
      t.includes("mandelic acid") ||
      t.includes(" aha") ||
      t.includes("bha") ||
      t.includes("azelaic acid");
    const dose = ing.concentration.value;
    return isAcid && dose != null && dose > threshold;
  });
}

function hasFragrance(ingredients: Ingredient[]): boolean {
  return anyIngredientMatches(ingredients, ["fragrance", "parfum", "parfumum"]).length > 0;
}

/** Ingredient names that match a user allergy entry (substring both ways). */
function allergyMatches(ingredients: Ingredient[], allergies: string[]): Ingredient[] {
  if (allergies.length === 0) return [];
  return ingredients.filter((ing) => {
    const t = ingText(ing);
    return allergies.some((a) => {
      const al = a.trim().toLowerCase();
      return al.length > 0 && (t.includes(al) || al.includes(t));
    });
  });
}

function splitList(value: string | null | undefined): string[] {
  if (!value) return [];
  return value
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

// ──────────────────────── profile parsing ────────────────────────

import type { ProfileRow } from "@/lib/users";

/**
 * Parse a `profiles` row into the frozen ProfileSnapshot the scoring
 * algorithm consumes. TEXT fields (concerns, conditions, allergies,
 * lifestyle) are split as comma-separated arrays; empty string → [].
 */
export function parseProfile(row: ProfileRow): ProfileSnapshot {
  return {
    skinType: row.skin_type ?? "",
    concerns: splitList(row.concerns),
    conditions: splitList(row.conditions),
    allergies: splitList(row.allergies),
    fitzpatrick: row.fitzpatrick ?? "",
    age: row.age,
    lifestyle: splitList(row.lifestyle),
  };
}

/** True if the profile has no meaningful data (all fields empty/null). */
export function isEmptyProfile(p: ProfileSnapshot): boolean {
  return (
    !p.skinType &&
    p.concerns.length === 0 &&
    p.conditions.length === 0 &&
    p.allergies.length === 0 &&
    !p.fitzpatrick &&
    p.age == null &&
    p.lifestyle.length === 0
  );
}

// ──────────────────────── subscores ────────────────────────

/** Ingredient quality (max 30) — product-intrinsic. */
function scoreIngredientQuality(ingredients: Ingredient[]): number {
  let s = 0;
  for (const ing of ingredients) {
    const isL3L4 = ing.level === "L3" || ing.level === "L4";
    if (isL3L4 && ing.evidenceLevel === "verified") s += 6;
    else if (isL3L4 && ing.evidenceLevel === "mixed") s += 4;
    else if (ing.level === "L2" && ing.evidenceLevel === "verified") s += 2;
    else if (ing.level === "L1") s += 1;
  }
  return Math.min(s, 30);
}

/** Map of skin type → matched-active keywords + penalized keywords. */
const SKIN_TYPE_MAP: Record<
  string,
  { matches: string[]; penalizes: string[] }
> = {
  oily: {
    matches: ["niacinamide", "salicylic acid"],
    penalizes: ["petrolatum", "mineral oil", "heavy oil"],
  },
  dry: {
    matches: ["ceramide", "hyaluronic", "ha", "panthenol", "squalane"],
    penalizes: ["alcohol denat", "sd alcohol", "denatured alcohol"],
  },
  combination: {
    matches: ["niacinamide", "hyaluronic", "ha", "retinol"],
    penalizes: [],
  },
  sensitive: {
    matches: ["centella", "panthenol", "cica"],
    penalizes: ["retinol", "salicylic acid", "glycolic acid"],
  },
  normal: { matches: [], penalizes: [] },
};

/** Skin-type fit (max 25). Start 10, +5 per matched active, -3 per penalized. */
function scoreSkinTypeFit(
  ingredients: Ingredient[],
  skinType: string,
): number {
  const map = SKIN_TYPE_MAP[skinType.toLowerCase()] ?? SKIN_TYPE_MAP.normal;
  const matched = anyIngredientMatches(ingredients, map.matches).length;
  const penalized = anyIngredientMatches(ingredients, map.penalizes).length;
  // Sensitive skin + acid at high % is an extra penalty (brief 07 tolerance rule
  // also references it, but the fit table penalizes "acids at high %" too).
  const acidHigh =
    skinType.toLowerCase() === "sensitive" && acidAbovePct(ingredients, 5);
  const s = 10 + matched * 5 - penalized * 3 - (acidHigh ? 3 : 0);
  return Math.max(0, Math.min(s, 25));
}

/** Concern alignment (max 25). +8 per addressed concern; no concerns → 15. */
const CONCERN_MAP: Record<string, string[]> = {
  "barrier-compromised": ["ceramide", "panthenol", "niacinamide"],
  dehydrated: ["hyaluronic", "ha", "glycerin", "squalane"],
  "fine-lines": ["peptide", "retinol", "vitamin c", "ascorbic"],
  hyperpigmentation: ["niacinamide", "vitamin c", "ascorbic", "azelaic acid"],
  acne: ["salicylic acid", "niacinamide", "retinol"],
  "redness/rosacea": ["azelaic acid", "centella", "niacinamide"],
  rosacea: ["azelaic acid", "centella", "niacinamide"],
  sensitivity: ["panthenol", "centella", "ceramide"],
};

function scoreConcernAlignment(
  ingredients: Ingredient[],
  concerns: string[],
): number {
  if (concerns.length === 0) return 15;
  const lower = concerns.map((c) => c.toLowerCase());
  let addressed = 0;
  for (const c of lower) {
    const kws = CONCERN_MAP[c] ?? CONCERN_MAP[c.split(/\s+/)[0] ?? ""] ?? [];
    if (kws.length > 0 && anyIngredientMatches(ingredients, kws).length > 0) {
      addressed++;
    }
  }
  return Math.min(addressed * 8, 25);
}

interface ToleranceResult {
  score: number;
  drivenBy: ProfileField[];
  retinolCapApplied: boolean;
  allergen?: string;
}

/** Tolerance risk (max 20). Start 20, subtract risk factors; floor 0. */
function scoreTolerance(
  doc: ProductDocument,
  profile: ProfileSnapshot,
): ToleranceResult {
  const { ingredients } = doc;
  const drivenBy = new Set<ProfileField>();
  let s = 20;
  let retinolCapApplied = false;
  let allergen: string | undefined;

  const retinol = hasRetinol(ingredients);
  const conditions = profile.conditions.map((c) => c.toLowerCase());
  const hasRosacea = conditions.some((c) => c.includes("rosacea"));
  const fitzLow = profile.fitzpatrick === "I" || profile.fitzpatrick === "II";

  if (retinol && hasRosacea) {
    s -= 8;
    drivenBy.add("conditions");
  }
  if (retinol && fitzLow) {
    s -= 4;
    drivenBy.add("fitzpatrick");
  }
  if (retinol && profile.age != null && (profile.age < 18 || profile.age > 65)) {
    s -= 3;
    drivenBy.add("age");
  }

  // Allergy match — hard penalty. Name the first matching allergen.
  const matched = allergyMatches(ingredients, profile.allergies);
  if (matched.length > 0) {
    s -= 10;
    drivenBy.add("allergies");
    allergen = matched[0].inciName;
  }

  if (
    acidAbovePct(ingredients, 5) &&
    profile.skinType.toLowerCase() === "sensitive"
  ) {
    s -= 5;
    drivenBy.add("skin_type");
  }

  if (
    retinol &&
    profile.lifestyle.some((l) => l.toLowerCase().includes("outdoor"))
  ) {
    s -= 2;
    drivenBy.add("lifestyle");
  }

  if (hasFragrance(ingredients) && profile.conditions.length > 0) {
    s -= 2;
    drivenBy.add("conditions");
  }

  s = Math.max(0, s);

  // Retinol tolerance cap: rosacea + retinol → cap tolerance at 17.
  if (retinol && hasRosacea) {
    if (s > 17) s = 17;
    retinolCapApplied = true;
  }

  return { score: s, drivenBy: [...drivenBy], retinolCapApplied, allergen };
}

// ──────────────────────── main ────────────────────────

/**
 * Compute the personalized MatchScore for a product + user profile.
 * Pure function; the caller (getMatchScore) handles caching.
 */
export function computeMatchScore(
  doc: ProductDocument,
  profile: ProfileSnapshot,
  userId: number,
): MatchScore {
  const { ingredients } = doc;

  const quality = scoreIngredientQuality(ingredients);
  const typeFit = scoreSkinTypeFit(ingredients, profile.skinType);
  const concern = scoreConcernAlignment(ingredients, profile.concerns);
  const tolerance = scoreTolerance(doc, profile);

  const breakdown: MatchBreakdownItem[] = [
    {
      name: "Ingredient quality",
      score: quality,
      maxScore: 30,
      weightPct: 30,
      barWidthPct: Math.round((quality / 30) * 100),
      drivenBy: [],
    },
    {
      name: "Skin-type fit",
      score: typeFit,
      maxScore: 25,
      weightPct: 25,
      barWidthPct: Math.round((typeFit / 25) * 100),
      drivenBy: ["skin_type"],
    },
    {
      name: "Concern alignment",
      score: concern,
      maxScore: 25,
      weightPct: 25,
      barWidthPct: Math.round((concern / 25) * 100),
      drivenBy: profile.concerns.length > 0 ? ["concerns"] : [],
    },
    {
      name: "Tolerance risk",
      score: tolerance.score,
      maxScore: 20,
      weightPct: 20,
      barWidthPct: Math.round((tolerance.score / 20) * 100),
      drivenBy: tolerance.drivenBy,
    },
  ];

  let score = quality + typeFit + concern + tolerance.score;

  // Allergy match caps the overall score at 40.
  let allergyCapped = false;
  if (tolerance.allergen && score > 40) {
    score = 40;
    allergyCapped = true;
  }

  const methodology = buildMethodology(profile, tolerance, allergyCapped);

  const source: Source = {
    id: `match-score-${doc.id}-user-${userId}`,
    type: "meta-analysis",
    title: "Personalized match score computation",
    retrievedAt: new Date().toISOString(),
    confidence: 0.85,
    notes: `Scoring weights: quality 30%, type-fit 25%, concerns 25%, tolerance 20%.${
      tolerance.retinolCapApplied ? " Retinol cap applied due to rosacea condition." : ""
    }${allergyCapped ? ` Allergy match capped score at 40 (allergen: ${tolerance.allergen}).` : ""}`,
  };

  return {
    productId: doc.id,
    userProfileId: userId,
    score,
    breakdown,
    methodology,
    profileSnapshot: profile,
    computedAt: new Date().toISOString(),
    source,
  };
}

function buildMethodology(
  profile: ProfileSnapshot,
  tolerance: ToleranceResult,
  allergyCapped: boolean,
): string {
  const concerns = profile.concerns.length > 0 ? profile.concerns.join(", ") : "none";
  const conditions =
    profile.conditions.length > 0 ? profile.conditions.join(", ") : "none";
  const flags: string[] = [];
  if (profile.conditions.length > 0) flags.push(`${conditions} flags present`);
  if (tolerance.retinolCapApplied) flags.push("Retinol level caps the tolerance subscore");

  let m =
    `Weighted sum: quality (30%) + type fit (25%) + concerns (25%) + inverse irritation risk (20%). ` +
    `Your profile: ${profile.skinType || "unspecified"}, concerns: ${concerns}.`;
  if (flags.length > 0) m += ` ${flags.join(". ")}.`;
  if (allergyCapped && tolerance.allergen) {
    m += ` Allergy match (${tolerance.allergen}) caps score at 40.`;
  }
  return m;
}

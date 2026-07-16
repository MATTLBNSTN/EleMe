/* Zod schemas — single source of truth for the v8 LLM output contract.
   The inferred types carry `| null` where the domain interfaces
   (product-v8.ts) use optionals; the coerce* helpers in v8Pipeline.ts bridge
   null → domain default at runtime. Emitted JSON schemas are OpenRouter
   strict-mode compatible (additionalProperties: false, all properties
   required, root is an object). */

import { z, toJSONSchema } from "zod";

/** Escape hatch: flip to false if the active model can't satisfy strict mode. */
export const STRICT = true;

/** Shape passed into chat() to drive response_format. */
export interface ResponseSchemaSpec {
  name: string;
  strict: boolean;
  schema: Record<string, unknown>;
}

// ──────────────────────── shared sub-schemas ────────────────────────

export const SourceTypeEnum = z.enum([
  "clinical-study",
  "ingredient-glossary",
  "social-listening",
  "brand-marketing",
  "retailer",
  "expert-review",
  "crowdsourced",
  "meta-analysis",
]);

export const SourceSchema = z.object({
  id: z.string(),
  type: SourceTypeEnum,
  title: z.string(),
  url: z.string().nullable(),
  retrievedAt: z.string(),
  confidence: z.number(),
  notes: z.string().nullable(),
});

export const MoneySchema = z.object({
  amount: z.number(),
  currency: z.string(),
  formatted: z.string(),
});

// ──────────────────────── bootstrap ────────────────────────

export const BootstrapResultSchema = z.object({
  brand: z.string(),
  name: z.string(),
  size: z.string(),
  sku: z.string(),
  category: z.string(),
  tagline: z.string(),
  imageUrl: z.string().nullable(),
  inciList: z.array(
    z.object({
      inciName: z.string(),
      concentration: z.number().nullable(),
    }),
  ),
});
export type BootstrapResultLlm = z.infer<typeof BootstrapResultSchema>;

// ──────────────────────── ingredients ────────────────────────

export const IngredientSchema = z.object({
  id: z.string(),
  inciName: z.string(),
  commonName: z.string().nullable(),
  level: z.enum(["L1", "L2", "L3", "L4"]),
  levelType: z.enum(["BASE", "ACTIVE", "HIGH"]),
  concentration: z.object({
    value: z.number().nullable(),
    unit: z.literal("%"),
  }),
  chatter: z.object({
    status: z.enum(["high", "trending", "moderate", "low", "issues"]).nullable(),
    label: z.string().nullable(),
    mentionCount: z.number().nullable(),
  }),
  positives: z.string(),
  negatives: z.string(),
  category: z.string().nullable(),
  benefits: z.array(z.string()).nullable(),
  evidenceLevel: z.enum(["verified", "claimed", "mixed"]),
  glossaryUrl: z.string().nullable(),
  imageUrl: z.string().nullable(),
  source: SourceSchema,
});
export type IngredientLlm = z.infer<typeof IngredientSchema>;

/** Strict-mode root must be an object, so wrap the array. */
export const IngredientsResponseSchema = z.object({
  items: z.array(IngredientSchema),
});

// ──────────────────────── pricing ────────────────────────

export const RetailerPriceSchema = z.object({
  retailer: z.string(),
  price: MoneySchema,
  url: z.string().nullable(),
  isBest: z.boolean().nullable(),
  inStock: z.boolean().nullable(),
  source: SourceSchema,
});

export const PricingBlockSchema = z.object({
  averageRetail: MoneySchema,
  bestPrice: MoneySchema,
  bestRetailer: z.string(),
  retailers: z.array(RetailerPriceSchema),
  source: SourceSchema,
});

// ──────────────────────── social intelligence ────────────────────────

export const SocialPlatformEnum = z.enum([
  "Instagram", "TikTok", "Reddit", "YouTube", "X", "other",
]);

export const ViralityThemeSchema = z.object({
  theme: z.string(),
  mentionCount: z.number(),
  mentionCountFormatted: z.string(),
  viralIndex: z.number(),
  polarity: z.enum(["good", "bad"]),
  source: SourceSchema,
});

export const SentimentSummarySchema = z.object({
  positivePct: z.number(),
  neutralPct: z.number(),
  negativePct: z.number(),
  headline: z.string(),
  description: z.string(),
  source: SourceSchema,
});

export const SocialPostSchema = z.object({
  quote: z.string(),
  author: z.string(),
  date: z.string(),
  platform: SocialPlatformEnum,
  likes: z.number(),
  likesFormatted: z.string(),
  postUrl: z.string().nullable(),
  source: SourceSchema,
});

export const SocialIntelligenceSchema = z.object({
  windowDays: z.number(),
  totalMentions: z.number(),
  totalMentionsFormatted: z.string(),
  themes: z.array(ViralityThemeSchema),
  sentiment: SentimentSummarySchema,
  topPosts: z.array(SocialPostSchema),
  source: SourceSchema,
});

// ──────────────────────── benefit profile ────────────────────────

export const BenefitDimensionSchema = z.object({
  name: z.string(),
  fullName: z.string(),
  verifiedScore: z.number(),
  claimedScore: z.number(),
  gap: z.number(),
  verifiedSource: SourceSchema,
  claimedSource: SourceSchema,
});

export const BenefitProfileSchema = z.object({
  dimensions: z.array(BenefitDimensionSchema),
  source: SourceSchema,
});

// ──────────────────────── recommendations ────────────────────────

export const RecommendationTypeEnum = z.enum([
  "alternative", "complementary", "budget",
]);

export const RecommendationItemSchema = z.object({
  productId: z.string().nullable(),
  name: z.string(),
  price: MoneySchema.nullable(),
  size: z.string().nullable(),
  matchPercentage: z.number().nullable(),
  savingsPct: z.number().nullable(),
  timing: z.enum(["AM", "PM"]).nullable(),
  rationale: z.string(),
  keyIngredientOverlap: z.array(z.string()).nullable(),
  source: SourceSchema,
});

export const RecommendationSchema = z.object({
  type: RecommendationTypeEnum,
  items: z.array(RecommendationItemSchema),
  source: SourceSchema,
});

/** Strict-mode root must be an object, so wrap the array. */
export const RecommendationsResponseSchema = z.object({
  items: z.array(RecommendationSchema),
});

// ──────────────────────── strict transform ────────────────────────

/**
 * Recursively enforce OpenRouter/OpenAI strict-mode rules on a JSON schema node:
 *  - every object gets additionalProperties: false
 *  - every object's `required` lists all its properties (so optionals, which
 *    we model as .nullable() in Zod, become required-nullable)
 *  - recurse into properties, array items, and anyOf/oneOf/allOf branches
 *    (nullable objects are emitted as anyOf by zod-to-json-schema).
 */
function enforceStrict(node: unknown): void {
  if (!node || typeof node !== "object") return;
  const n = node as Record<string, unknown>;
  if (n.type === "object" && n.properties && typeof n.properties === "object") {
    n.additionalProperties = false;
    n.required = Object.keys(n.properties as Record<string, unknown>);
    for (const child of Object.values(n.properties as Record<string, unknown>)) {
      enforceStrict(child);
    }
  }
  if (n.items) enforceStrict(n.items);
  for (const key of ["anyOf", "oneOf", "allOf"] as const) {
    if (Array.isArray(n[key])) (n[key] as unknown[]).forEach(enforceStrict);
  }
}

/** Convert a Zod schema to an OpenRouter strict-mode response_format spec.
 *  Uses zod v4's native toJSONSchema (flattens $refs; already emits
 *  additionalProperties:false + required). We strip the $schema key and
 *  re-run enforceStrict as a belt-and-suspenders guarantee. */
export function toStrictJsonSchema(
  zodSchema: z.ZodTypeAny,
  name: string,
): ResponseSchemaSpec {
  const raw = toJSONSchema(zodSchema) as Record<string, unknown>;
  delete raw.$schema;
  enforceStrict(raw);
  return { name, strict: STRICT, schema: raw };
}

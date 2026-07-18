/* ===================================================================
   v8 agent pipeline — orchestrator, bootstrap, and per-agent slices.

   Replaces the v1 BlockAGI loop + single synthesis call (runAgentResearch).
   Each LLM agent (ingredients, social, benefit, pricing, recommendations)
   runs its own short targeted research phase (Brave search + page fetch)
   followed by one synthesis LLM call with its domain brief. The two
   deterministic agents (personas, match-score) are pure TypeScript and
   live in personas.ts / matchScore.ts.

   Helpers (slugifyReport, pickContextPages, pickProductImage, today) were
   moved here from src/lib/productIntel.ts; that file is deleted in M6.
   =================================================================== */

import { braveSearch, fetchPageText, type BraveResult, type FetchedPage } from "@/lib/brave";
import { chatWithRetry, parseLlmJson } from "@/lib/agent/llm";
import type { ReasoningConfig } from "@/lib/openrouter";
import { withRole } from "@/lib/agent/runContext";
import { updateLlmCallParse } from "@/lib/agent/db";
import { lookupGlossary } from "@/lib/agent/glossary";
import { deriveChatter } from "@/lib/agent/ingredientChatter";
import { SHARED_SYSTEM_PROMPT, BRIEF_INGREDIENTS, BRIEF_SOCIAL, BRIEF_BENEFIT, BRIEF_PRICING, BRIEF_RECOMMENDATIONS } from "@/lib/agent/v8-prompts";
import {
  toStrictJsonSchema,
  BootstrapResultSchema,
  IngredientsResponseSchema,
  PricingBlockSchema,
  SocialIntelligenceSchema,
  BenefitProfileSchema,
  RecommendationsResponseSchema,
} from "@/lib/agent/schemas";
import type { ZodTypeAny } from "zod";
import type { Resource } from "@/lib/agent/schema";
import type { IdentifierType } from "@/lib/products";
import type {
  Ingredient,
  SocialIntelligence,
  BenefitProfile,
  PricingBlock,
  Recommendation,
  ProfileSnapshot,
  ProductDocument,
  ProductAttribute,
  SourceType,
} from "@/lib/product-v8";
import { computePersonas } from "@/lib/agent/personas";
import { persistV8Report } from "@/lib/mapper";

// ──────────────────────── moved helpers (from productIntel.ts) ────────────────────────

const PRIORITY_RETAILER_RE =
  /(sephora|ulta|boots|lookfantastic|cultbeauty|amazon|walmart|target|cerave|theordinary|paulaschoice|influenster|reddit|cosdna|skincarisma|ewg|spacenk|feelunique|harrods|cult beauty)/i;

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

/** Build a URL-safe slug from brand + name (+ size), with a fallback.
 *  If the name already begins with the brand, the brand is not duplicated. */
export function slugifyReport(
  brand: string | null,
  name: string | null,
  size: string | null,
  fallbackIdentifier: string,
): string {
  const b = (brand ?? "").trim();
  const n = (name ?? "").trim();
  const s = (size ?? "").trim();
  // Avoid "lumenis-lumenis-..." when the name begins with the brand.
  const nameStartsWithBrand =
    b.length > 0 && n.toLowerCase().startsWith(b.toLowerCase());
  const parts = (nameStartsWithBrand ? [n, s] : [b, n, s]).filter(
    (x) => x.length > 0,
  );
  const base = parts.length ? parts.join(" ") : fallbackIdentifier;
  return base
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

/** Pick the most authoritative fetched pages to feed the model. */
function pickContextPages(
  fetched: FetchedPage[],
  max = 4,
): FetchedPage[] {
  const seen = new Set<string>();
  const deduped = fetched.filter((p) => {
    if (seen.has(p.url)) return false;
    seen.add(p.url);
    return p.text.length > 0;
  });
  const ranked = [...deduped].sort((a, b) => {
    const ap = PRIORITY_RETAILER_RE.test(a.url) ? 0 : 1;
    const bp = PRIORITY_RETAILER_RE.test(b.url) ? 0 : 1;
    return ap - bp;
  });
  return ranked.slice(0, max);
}

/** Choose a product image (og:image) preferring priority retailers. */
function pickProductImage(fetched: FetchedPage[]): string | null {
  const withImg = fetched.filter((p) => p.image);
  if (withImg.length === 0) return null;
  return (
    withImg.find((p) => PRIORITY_RETAILER_RE.test(p.url))?.image ??
    withImg[0].image
  );
}

// ──────────────────────── shared types ────────────────────────

/** Progress callback shape — consumed by the status route's onProgress. */
export interface ProgressCb {
  (p: {
    step: string; // agent name / phase
    round: number; // agent index (1-based)
    log?: string;
    resource?: Resource;
    visitedUrl?: string;
  }): void;
}

export interface BootstrapResult {
  brand: string;
  name: string;
  size: string;
  sku: string;
  category: string;
  tagline: string;
  imageUrl: string | null;
  inciList: { inciName: string; concentration: number | null }[];
}

/** Neutral profile used for the product-scoped recommendations run. */
export const NEUTRAL_PROFILE: ProfileSnapshot = {
  skinType: "",
  concerns: [],
  conditions: [],
  allergies: [],
  fitzpatrick: "",
  age: null,
  lifestyle: [],
};

// ──────────────────────── runAgentSlice ────────────────────────

interface AgentSliceOpts {
  role: string;
  brief: string;
  input: unknown;
  onProgress?: ProgressCb;
  round: number;
  /** Seeded search queries; if omitted, the slice does no research phase. */
  seedQueries?: string[];
  /** Zod schema validating this slice's LLM output. */
  schema: ZodTypeAny;
  /** Name for the response_format json_schema. */
  schemaName: string;
  /** Shared page cache across agents in the same pipeline run. Eliminates
   *  redundant re-fetches when multiple agents hit the same URL (e.g. bootstrap
   *  and pricing both fetch the same retailer page). */
  pageCache?: Map<string, FetchedPage | null>;
  /** Cap on completion tokens for this agent's LLM call. */
  maxTokens?: number;
  /** Reasoning configuration forwarded to chatWithRetry. Ignored by
   *  non-reasoning models. Controls effort/budget for the LLM's internal
   *  reasoning trace. */
  reasoning?: ReasoningConfig;
  /** Per-attempt timeout in ms. Overrides chatWithRetry's default (120s).
   *  Set tighter for fast agents (pricing: 60s) to fail-fast on stalls. */
  timeoutMs?: number;
}

/**
 * The reusable agent unit: a short targeted research phase (Brave search +
 * page fetch, reported via onProgress) followed by one synthesis LLM call
 * with the shared system prompt + the domain brief + the structured input.
 * Validates the response against `schema` (structured outputs), falling back
 * to parseLlmJson on validation failure so coerce* can still rescue malformed
 * responses. Returns the parsed JSON slice, typed at the call site.
 */
export async function runAgentSlice<T>(opts: AgentSliceOpts): Promise<T> {
  const { role, brief, input, onProgress, round, seedQueries, schema, schemaName, pageCache, maxTokens, reasoning, timeoutMs } = opts;

  const fetched: FetchedPage[] = [];
  if (seedQueries && seedQueries.length > 0) {
    // Parallelize the Brave searches (was sequential for...of await).
    const searchResults = await Promise.all(
      seedQueries.slice(0, 4).map((q) => braveSearch(q, 5)),
    );
    const allResults = searchResults.flat();
    // Dedup by URL, fetch top pages.
    const seen = new Set<string>();
    const top: BraveResult[] = [];
    for (const r of allResults) {
      if (seen.has(r.url)) continue;
      seen.add(r.url);
      top.push(r);
      if (top.length >= 5) break;
    }
    for (const r of top) {
      onProgress?.({
        step: role,
        round,
        resource: { url: r.url, description: r.title, visited: false, content: null },
      });
    }
    const pages = await Promise.all(top.map((r) => fetchPageText(r.url, 4000, pageCache)));
    for (const page of pages) {
      if (page) {
        fetched.push(page);
        onProgress?.({ step: role, round, visitedUrl: page.url });
      }
    }
  }

  const context = pickContextPages(fetched);
  const contextBlock = context.length > 0
    ? context
        .map((p, i) => `--- SOURCE ${i + 1}: ${p.url} ---\nTitle: ${p.title}\n${p.text}`)
        .join("\n\n")
    : "(no fetched research context — rely on your own knowledge + the input)";

  const userMessage =
    `${brief}\n\n## INPUT\n${JSON.stringify(input, null, 2)}\n\n` +
    `Today: ${today()}\n\n## RESEARCH CONTEXT\n${contextBlock}\n\n` +
    `Return ONLY the JSON object/array matching your target interface. No prose, no markdown fences.`;

  const { content, llmCallId } = await withRole(role, () =>
    chatWithRetry({
      system: SHARED_SYSTEM_PROMPT,
      user: userMessage,
      json: true,
      temperature: 0.2,
      responseSchema: toStrictJsonSchema(schema, schemaName),
      maxTokens,
      reasoning,
      timeoutMs,
    }),
  );

  // Structured parse with regex fallback. safeParse failure falls through to
  // the raw parsed value so the coerce* safety nets can normalise it.
  let parseMethod: "direct" | "regex-fallback";
  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
    parseMethod = "direct";
  } catch {
    parsed = parseLlmJson(content); // throws if no JSON at all → propagates
    parseMethod = "regex-fallback";
    console.warn(`[agent:${role}] parse fallback to regex — model did not return clean JSON`);
  }
  let result = schema.safeParse(parsed);
  // Reasoning models sometimes return a bare array [...] when the schema
  // expects { items: [...] }. Wrap and re-validate before giving up.
  if (!result.success && Array.isArray(parsed)) {
    const wrapped = { items: parsed };
    const wrappedResult = schema.safeParse(wrapped);
    if (wrappedResult.success) {
      console.log(`[agent:${role}] schema rescued by wrapping bare array → { items: [...] }`);
      result = wrappedResult;
      parsed = wrapped;
    }
  }
  if (!result.success) {
    console.warn(
      `[agent:${role}] schema validation failed — ${JSON.stringify(result.error.issues.slice(0, 3))}`,
    );
  }
  updateLlmCallParse(llmCallId, {
    parseMethod,
    schemaValid: result.success,
    schemaErrors: result.success ? null : JSON.stringify(result.error.issues.slice(0, 5)),
  });
  return (result.success ? result.data : parsed) as T;
}

// ──────────────────────── bootstrap ────────────────────────

/**
 * Pre-step (not a briefed agent): resolve product identity (brand, name, size,
 * sku, category, tagline, image) and the raw INCI list with declared
 * concentrations. Feeds agent 01. Seeds context by fetching a pasted URL
 * directly, then Brave-searches the identifier.
 */
export async function bootstrapProduct(opts: {
  identifier: string;
  type: IdentifierType;
  onProgress?: ProgressCb;
  pageCache?: Map<string, FetchedPage | null>;
}): Promise<BootstrapResult> {
  const { identifier, type, onProgress, pageCache } = opts;
  const round = 0; // bootstrap is phase 0
  onProgress?.({ step: "bootstrap", round, log: `Resolving ${type}: ${identifier}` });

  const seeded: FetchedPage[] = [];
  let query = identifier;
  if (type === "url") {
    const page = await fetchPageText(identifier, 4000, pageCache);
    if (page) {
      seeded.push(page);
      if (page.title) query = `${page.title} skincare ingredients`;
    }
  }

  const results = type === "barcode"
    ? await braveSearch(identifier, 8)
    : await braveSearch(query, 8);

  const fetchedRaw = await Promise.all(results.slice(0, 6).map((r) => fetchPageText(r.url, 4000, pageCache)));
  const fetched = [...seeded, ...fetchedRaw.filter((p): p is FetchedPage => p !== null)];
  for (const f of fetched) onProgress?.({ step: "bootstrap", round, visitedUrl: f.url });

  const imageUrl = pickProductImage(fetched);
  const context = pickContextPages(fetched);
  if (context.length === 0) {
    throw new Error(
      "Could not fetch any usable product pages. Try a more specific name or a direct product URL.",
    );
  }
  const contextBlock = context
    .map((p, i) => `--- SOURCE ${i + 1}: ${p.url} ---\nTitle: ${p.title}\n${p.text}`)
    .join("\n\n");

  const userMessage =
    `Product identifier: ${identifier} (type: ${type})\nToday: ${today()}\n\n` +
    `## RESEARCH CONTEXT\n${contextBlock}\n\n` +
    `Extract the product identity and the FULL INCI ingredient list with declared concentrations (if disclosed).\n` +
    `Return JSON: { "brand", "name", "size", "sku", "category", "tagline", "imageUrl", "inciList": [{ "inciName", "concentration": number|null }] }.\n` +
    `If a field is unknown, use null (inciList concentration null when not disclosed). Copy ingredient names verbatim.\n` +
    `Return ONLY the JSON object.`;

  const { content, llmCallId } = await withRole("bootstrap", () =>
    chatWithRetry({
      system: SHARED_SYSTEM_PROMPT,
      user: userMessage,
      json: true,
      temperature: 0.1,
      responseSchema: toStrictJsonSchema(BootstrapResultSchema, "bootstrap"),
      maxTokens: 2000,
      // reasoning: omitted — deepseek/deepseek-v4-flash natively produces
    // reasoning tokens without the explicit parameter. Setting effort:"low"
    // causes stalls on large schemas (32-ingredient ingredients agent:
    // 4×120s timeouts). The parameter is retained on AgentSliceOpts for
    // future models where explicit reasoning control is needed.
      timeoutMs: 120_000,
    }),
  );

  // Structured parse with regex fallback (same pattern as runAgentSlice).
  let parseMethod: "direct" | "regex-fallback";
  let parsedRaw: unknown;
  try {
    parsedRaw = JSON.parse(content);
    parseMethod = "direct";
  } catch {
    parsedRaw = parseLlmJson(content);
    parseMethod = "regex-fallback";
    console.warn("[agent:bootstrap] parse fallback to regex — model did not return clean JSON");
  }
  const validated = BootstrapResultSchema.safeParse(parsedRaw);
  if (!validated.success) {
    console.warn(
      `[agent:bootstrap] schema validation failed — ${JSON.stringify(validated.error.issues.slice(0, 3))}`,
    );
  }
  updateLlmCallParse(llmCallId, {
    parseMethod,
    schemaValid: validated.success,
    schemaErrors: validated.success ? null : JSON.stringify(validated.error.issues.slice(0, 5)),
  });
  const parsed: BootstrapResult = (validated.success ? validated.data : parsedRaw) as BootstrapResult;
  // Defensive coercion — the bootstrap LLM can return null/missing for any
  // field, and the pipeline reads .length on several of them. Normalise to
  // safe defaults so a malformed response can't crash the run downstream.
  if (typeof parsed.brand !== "string") parsed.brand = "";
  if (typeof parsed.name !== "string") parsed.name = "";
  if (!parsed.tagline) parsed.tagline = "";
  if (!parsed.size) parsed.size = "";
  if (!parsed.category) parsed.category = "";
  if (!parsed.sku) parsed.sku = "";
  if (!Array.isArray(parsed.inciList)) parsed.inciList = [];
  // Prefer the og:image we extracted ourselves if the model didn't surface one.
  if (!parsed.imageUrl && imageUrl) parsed.imageUrl = imageUrl;
  return parsed;
}

// ──────────────────────── the 5 LLM agents ────────────────────────

/** Agent 01 — Ingredients → Ingredient[].
 *
 * Chunks the INCI list into batches of CHUNK_SIZE ingredients and runs
 * multiple LLM calls in parallel. The brief is per-ingredient (no
 * cross-ingredient dependencies), so each batch is independent. The
 * shared pageCache deduplicates page fetches across batches.
 *
 * For 25 INCI → 3 batches (~23s each, parallel) vs one 68s call.
 * Falls back to a single call when INCI ≤ CHUNK_SIZE. */
const INGREDIENTS_CHUNK_SIZE = 8;

export async function runIngredientsAgent(
  b: BootstrapResult,
  onProgress?: ProgressCb,
  pageCache?: Map<string, FetchedPage | null>,
): Promise<Ingredient[]> {
  const chunks: BootstrapResult["inciList"][] = [];
  for (let i = 0; i < b.inciList.length; i += INGREDIENTS_CHUNK_SIZE) {
    chunks.push(b.inciList.slice(i, i + INGREDIENTS_CHUNK_SIZE));
  }

  // Single chunk → no parallelism overhead.
  if (chunks.length <= 1) {
    return runIngredientsChunk(b, b.inciList, onProgress, pageCache);
  }

  onProgress?.({
    step: "ingredients",
    round: 1,
    log: `Splitting ${b.inciList.length} ingredients into ${chunks.length} parallel batches (${chunks.map(c => c.length).join("+")})`,
  });

  const results = await Promise.all(
    chunks.map((chunk) => runIngredientsChunk(b, chunk, onProgress, pageCache)),
  );
  return results.flat();
}

/** Per-batch LLM call for a subset of the INCI list. */
async function runIngredientsChunk(
  b: BootstrapResult,
  chunk: BootstrapResult["inciList"],
  onProgress?: ProgressCb,
  pageCache?: Map<string, FetchedPage | null>,
): Promise<Ingredient[]> {
  const input = {
    product: { name: b.name, brand: b.brand, sku: b.sku },
    ingredients: chunk.map((i) => ({
      inciName: i.inciName,
      concentration: { value: i.concentration, unit: "%" },
    })),
  };
  // Product-level query is redundant across batches but pageCache
  // deduplicates the page fetches; ingredient-specific queries target
  // clinical studies for the ingredients in this batch.
  const queries = [
    `${b.brand} ${b.name} ingredients INCI`,
    ...chunk.slice(0, 2).map((i) => `${i.inciName} clinical study skin`),
  ];
  const res = await runAgentSlice<{ items: unknown[] }>({
    role: "ingredients",
    brief: BRIEF_INGREDIENTS,
    input,
    onProgress,
    round: 1,
    seedQueries: queries,
    schema: IngredientsResponseSchema,
    schemaName: "ingredients",
    pageCache,
    maxTokens: 6000,
    // reasoning: omitted — deepseek/deepseek-v4-flash natively produces
    // reasoning tokens without the explicit parameter. Setting effort:"low"
    // causes stalls on large schemas (32-ingredient ingredients agent:
    // 4×120s timeouts). The parameter is retained on AgentSliceOpts for
    // future models where explicit reasoning control is needed.
    // 120s timeout: deepseek-v4-flash is a reasoning model that emits
    // thinking tokens before the JSON output. Some chunks with complex
    // clinical-study analysis need >90s; a 90s timeout caused timeout→retry
    // cycles that inflated a single chunk from ~30s to ~270s (run 6).
    // 6000 maxTokens: sweet spot between 4000 (caused source truncation)
    // and 8000 (caused 120s+ timeouts from excessive reasoning). 8 ingredients
    // × ~300 tokens JSON + ~2000 reasoning = ~4400, so 6000 leaves headroom.
    timeoutMs: 120_000,
  });
  return res.items as Ingredient[];
}

/** Agent 05 — Pricing → PricingBlock. */
export async function runPricingAgent(
  b: BootstrapResult,
  onProgress?: ProgressCb,
  pageCache?: Map<string, FetchedPage | null>,
): Promise<PricingBlock> {
  const input = { product: { name: b.name, brand: b.brand, sku: b.sku, size: b.size } };
  const queries = [
    `${b.brand} ${b.name} ${b.size} price`,
    `${b.brand} ${b.name} cult beauty space nk sephora boots`,
  ];
  return runAgentSlice<PricingBlock>({
    role: "pricing",
    brief: BRIEF_PRICING,
    input,
    onProgress,
    round: 2,
    seedQueries: queries,
    schema: PricingBlockSchema,
    schemaName: "pricing",
    pageCache,
    maxTokens: 2000,
    // reasoning: omitted — deepseek/deepseek-v4-flash natively produces
    // reasoning tokens without the explicit parameter. Setting effort:"low"
    // causes stalls on large schemas (32-ingredient ingredients agent:
    // 4×120s timeouts). The parameter is retained on AgentSliceOpts for
    // future models where explicit reasoning control is needed.
    timeoutMs: 90_000,
  });
}

/** Agent 02 — Social Intelligence → SocialIntelligence. */
export async function runSocialAgent(
  b: BootstrapResult,
  ingredients: Ingredient[],
  onProgress?: ProgressCb,
  pageCache?: Map<string, FetchedPage | null>,
): Promise<SocialIntelligence> {
  const seedNames = ingredients.slice(0, 4).map((i) => i.inciName);
  const input = {
    product: { name: b.name, brand: b.brand, sku: b.sku },
    ingredients: seedNames,
    windowDays: 30,
  };
  const queries = [
    `${b.brand} ${b.name} reddit review`,
    `${b.brand} ${b.name} tiktok instagram`,
  ];
  return runAgentSlice<SocialIntelligence>({
    role: "social",
    brief: BRIEF_SOCIAL,
    input,
    onProgress,
    round: 3,
    seedQueries: queries,
    schema: SocialIntelligenceSchema,
    schemaName: "social",
    pageCache,
    maxTokens: 6000,
    // reasoning: omitted — deepseek/deepseek-v4-flash natively produces
    // reasoning tokens without the explicit parameter. Setting effort:"low"
    // causes stalls on large schemas (32-ingredient ingredients agent:
    // 4×120s timeouts). The parameter is retained on AgentSliceOpts for
    // future models where explicit reasoning control is needed.
    timeoutMs: 120_000,
  });
}

/** Agent 03 — Benefit Profile → BenefitProfile. */
export async function runBenefitAgent(
  b: BootstrapResult,
  ingredients: Ingredient[],
  onProgress?: ProgressCb,
  pageCache?: Map<string, FetchedPage | null>,
): Promise<BenefitProfile> {
  const input = {
    product: { name: b.name, brand: b.brand, sku: b.sku },
    ingredients: ingredients.map((i) => ({
      inciName: i.inciName,
      level: i.level,
      evidenceLevel: i.evidenceLevel,
      positives: i.positives,
    })),
  };
  const queries = [
    `${b.brand} ${b.name} clinical study efficacy`,
    ...ingredients.slice(0, 2).map((i) => `${i.inciName} clinical study skin barrier`),
  ];
  return runAgentSlice<BenefitProfile>({
    role: "benefit",
    brief: BRIEF_BENEFIT,
    input,
    onProgress,
    round: 4,
    seedQueries: queries,
    schema: BenefitProfileSchema,
    schemaName: "benefit",
    pageCache,
    maxTokens: 6000,
    // reasoning: omitted — deepseek/deepseek-v4-flash natively produces
    // reasoning tokens without the explicit parameter. Setting effort:"low"
    // causes stalls on large schemas (32-ingredient ingredients agent:
    // 4×120s timeouts). The parameter is retained on AgentSliceOpts for
    // future models where explicit reasoning control is needed.
    // 120s timeout: benefit agent produces a large schema (dimensions,
    // benefits, evidence). With reasoning tokens, it can exceed 90s.
    // Run 7: timed out at 90s on attempt 0, succeeded at 121s on attempt 1.
    timeoutMs: 120_000,
  });
}

/** Agent 06 — Recommendations → Recommendation[] (3 types, 2 items each). */
export async function runRecommendationsAgent(
  b: BootstrapResult,
  ingredients: Ingredient[],
  pricing: PricingBlock,
  profile: ProfileSnapshot,
  onProgress?: ProgressCb,
  pageCache?: Map<string, FetchedPage | null>,
): Promise<Recommendation[]> {
  const input = {
    product: {
      name: b.name,
      brand: b.brand,
      sku: b.sku,
      size: b.size,
      pricing: {
        bestPrice: { amount: pricing.bestPrice.amount, currency: pricing.bestPrice.currency },
      },
    },
    ingredients: ingredients.map((i) => ({ id: i.id, inciName: i.inciName, benefits: i.benefits, level: i.level })),
    userProfile: profile,
  };
  const queries = [
    `${b.brand} ${b.name} alternative dupe similar serum`,
    `best ${b.category || "skincare"} budget alternative ${b.size}`,
  ];
  const res = await runAgentSlice<{ items: unknown[] }>({
    role: "recommendations",
    brief: BRIEF_RECOMMENDATIONS,
    input,
    onProgress,
    round: 6, // runs in the final phase (after personas)
    seedQueries: queries,
    schema: RecommendationsResponseSchema,
    schemaName: "recommendations",
    pageCache,
    maxTokens: 8000,
    // reasoning: omitted — deepseek/deepseek-v4-flash natively produces
    // reasoning tokens without the explicit parameter. Setting effort:"low"
    // causes stalls on large schemas (32-ingredient ingredients agent:
    // 4×120s timeouts). The parameter is retained on AgentSliceOpts for
    // future models where explicit reasoning control is needed.
    timeoutMs: 120_000,
  });
  return res.items as Recommendation[];
}

// ──────────────────────── orchestrator ────────────────────────

function hasFragranceIngredient(ingredients: Ingredient[]): boolean {
  const kws = ["fragrance", "parfum", "parfumum"];
  return ingredients.some((ing) =>
    kws.some((k) =>
      [ing.inciName, ing.commonName ?? "", ing.id].join(" ").toLowerCase().includes(k),
    ),
  );
}

/** Build the attributes array from bootstrap signals + ingredient analysis. */
function buildAttributes(b: BootstrapResult, ingredients: Ingredient[]): ProductAttribute[] {
  const attrs: ProductAttribute[] = [];
  if (b.size) attrs.push({ label: b.size, type: "size" });
  if (ingredients.length > 0 && !hasFragranceIngredient(ingredients)) {
    attrs.push({ label: "Fragrance-free", type: "feature" });
  }
  return attrs;
}

/**
 * Run the 7-agent pipeline for a lookup. Executes the dependency DAG
 * (bootstrap → ingredients ‖ pricing → social ‖ benefit → personas-fn ‖
 * recommendations), assembles a ProductDocument, and persists it via
 * persistV8Report (anchor upsert + upsertV8Document + lookup done).
 * The status route claims the lookup, calls this, then finalizeAgentRun.
 *
 * Agent 07 (match score) is NOT here — it is per-user, computed at view
 * time by getMatchScore.
 */
export async function runV8Pipeline(opts: {
  identifier: string;
  type: IdentifierType;
  lookupId: number;
  onProgress?: ProgressCb;
}): Promise<{ productId: number; slug: string; imageUrl: string | null; narrative: string }> {
  const { identifier, type, lookupId, onProgress } = opts;
  // Shared page cache — eliminates redundant re-fetches across agents in the
  // same pipeline run (e.g. bootstrap and pricing both hit the same retailer page).
  const pageCache = new Map<string, FetchedPage | null>();

  // 1. Bootstrap: identity + INCI + image.
  onProgress?.({ step: "agent-start", round: 0, log: "start: bootstrap" });
  const b = await bootstrapProduct({ identifier, type, onProgress, pageCache });
  onProgress?.({ step: "agent-end", round: 0, log: "end: bootstrap" });
  onProgress?.({ step: "bootstrap", round: 0, log: `Resolved: ${b.brand} ${b.name} (${b.inciList.length} INCI)` });

  // 2. Ingredients ‖ Pricing. Each branch is wrapped in an IIFE so its
  // start/end boundary events interleave correctly under parallelism — the
  // pair is matched by role name in getAgentTimings, not by ordering.
  const [rawIngredients, rawPricing] = await Promise.all([
    (async () => {
      onProgress?.({ step: "agent-start", round: 1, log: "start: ingredients" });
      try { return await runIngredientsAgent(b, onProgress, pageCache); }
      finally { onProgress?.({ step: "agent-end", round: 1, log: "end: ingredients" }); }
    })(),
    (async () => {
      onProgress?.({ step: "agent-start", round: 1, log: "start: pricing" });
      try { return await runPricingAgent(b, onProgress, pageCache); }
      finally { onProgress?.({ step: "agent-end", round: 1, log: "end: pricing" }); }
    })(),
  ]);
  // Coerce — an LLM slice can return null for a field the assemble/narrative
  // reads with .length / .map; normalise so a malformed response can't crash.
  let ingredients = coerceIngredients(rawIngredients);
  // Enrich with deterministic glossary lookups (category, commonName,
  // glossaryUrl). Pure TS, no LLM — runs before social so the social agent
  // can use glossary-normalised inciNames as search seeds.
  try {
    ingredients = enrichWithGlossary(ingredients);
  } catch (e) {
    onProgress?.({ step: "enrich-error", round: 1, log: `glossary: ${e instanceof Error ? e.message : String(e)}` });
  }
  const pricing = coercePricing(rawPricing, b);

  // 3. Social ‖ Benefit (both need ingredients). Same IIFE-wrap pattern;
  // the .catch() fallbacks stay inside so a failed agent still emits end.
  const [rawSocial, rawBenefit] = await Promise.all([
    (async () => {
      onProgress?.({ step: "agent-start", round: 2, log: "start: social" });
      try { return await runSocialAgent(b, ingredients, onProgress, pageCache).catch(() => emptySocial()); }
      finally { onProgress?.({ step: "agent-end", round: 2, log: "end: social" }); }
    })(),
    (async () => {
      onProgress?.({ step: "agent-start", round: 2, log: "start: benefit" });
      try { return await runBenefitAgent(b, ingredients, onProgress, pageCache).catch(() => emptyBenefit()); }
      finally { onProgress?.({ step: "agent-end", round: 2, log: "end: benefit" }); }
    })(),
  ]);
  const socialIntelligence = coerceSocial(rawSocial);
  const benefitProfile = coerceBenefit(rawBenefit);
  // Derive chatter (status + label) from social themes mapped onto ingredients
  // by name/category overlap. Pure TS, no LLM — runs after social coerce so it
  // can read the final social themes + sentiment.
  try {
    ingredients = deriveChatter(ingredients, socialIntelligence);
  } catch (e) {
    onProgress?.({ step: "enrich-error", round: 2, log: `chatter: ${e instanceof Error ? e.message : String(e)}` });
  }

  // 4. Personas (pure TS) ‖ Recommendations (LLM, neutral profile).
  const attributes = buildAttributes(b, ingredients);
  const partialId = slugifyReport(b.brand, b.name, b.size, identifier);
  const partialDoc = {
    id: partialId,
    name: b.name,
    brand: b.brand,
    category: b.category,
    size: b.size,
    sku: b.sku,
    attributes,
    ingredients,
    pricing,
  };
  const [rawPersonas, rawRecs] = await Promise.all([
    (async () => {
      onProgress?.({ step: "agent-start", round: 3, log: "start: personas" });
      try { return await Promise.resolve(computePersonas(partialDoc as unknown as ProductDocument)); }
      finally { onProgress?.({ step: "agent-end", round: 3, log: "end: personas" }); }
    })(),
    (async () => {
      onProgress?.({ step: "agent-start", round: 3, log: "start: recommendations" });
      try { return await runRecommendationsAgent(b, ingredients, pricing, NEUTRAL_PROFILE, onProgress, pageCache).catch(() => [] as Recommendation[]); }
      finally { onProgress?.({ step: "agent-end", round: 3, log: "end: recommendations" }); }
    })(),
  ]);
  const personas = Array.isArray(rawPersonas) ? rawPersonas : [];
  const recommendations = coerceRecommendations(rawRecs);

  // 5. Assemble the full ProductDocument.
  const now = new Date().toISOString();
  const doc: ProductDocument = {
    schemaVersion: "v8",
    id: partialId,
    name: b.name,
    brand: b.brand,
    tagline: b.tagline || `${b.brand} ${b.name}`,
    category: b.category,
    size: b.size,
    sku: b.sku,
    attributes,
    rating: {
      score: 0,
      reviewCount: 0,
      source: {
        id: `rating-${partialId}`,
        type: "retailer" as SourceType,
        title: "Aggregated retailer reviews",
        retrievedAt: now,
        confidence: 0.3,
        notes: "Rating not researched by any agent brief; defaulted to 0/0 pending a rating agent.",
      },
    },
    pricing,
    packshotImage: b.imageUrl ?? undefined,
    packshotCaption: b.imageUrl ? "Pack shot" : undefined,
    ingredients,
    socialIntelligence,
    benefitProfile,
    personas,
    recommendations,
    lastUpdated: now,
  };

  // 6. Persist (anchor upsert + v8 document + lookup done) in one transaction.
  const productId = persistV8Report(doc, partialId, identifier, type, lookupId, b.imageUrl);
  onProgress?.({ step: "done", round: 7, log: `Persisted v8 document for product ${productId}` });

  const narrative = buildNarrative(b, doc);
  return { productId, slug: partialId, imageUrl: b.imageUrl, narrative };
}

/** Short markdown summary of the run for finalizeAgentRun. Null-safe so a
 *  partially-coerced doc can't throw here. */
function buildNarrative(b: BootstrapResult, doc: ProductDocument): string {
  const pricing = doc.pricing;
  const social = doc.socialIntelligence;
  const benefit = doc.benefitProfile;
  return [
    `# ${b.brand || ""} ${b.name || ""}`.trim(),
    ``,
    `- Resolved ${(b.inciList ?? []).length} INCI entries; enriched ${(doc.ingredients ?? []).length} ingredients.`,
    `- Pricing: ${pricing?.retailers?.length ?? 0} retailers; best ${pricing?.bestPrice?.formatted ?? "—"} at ${pricing?.bestRetailer ?? "—"}.`,
    `- Social: ${social?.totalMentions ?? 0} mentions over ${social?.windowDays ?? 0}d; ${social?.themes?.length ?? 0} themes.`,
    `- Benefit profile: ${benefit?.dimensions?.length ?? 0} dimensions (verified vs claimed).`,
    `- Personas: ${(doc.personas ?? []).map((p) => `${p.id} ${p.matchPercentage}%`).join(", ")}.`,
    `- Recommendations: ${(doc.recommendations ?? []).map((r) => `${r.type} (${r.items?.length ?? 0})`).join(", ")}.`,
  ].join("\n");
}

function emptySocial(): SocialIntelligence {
  return {
    windowDays: 30,
    totalMentions: 0,
    totalMentionsFormatted: "0",
    themes: [],
    sentiment: {
      positivePct: 0,
      neutralPct: 0,
      negativePct: 0,
      headline: "no data",
      description: "No social-listening coverage for this product.",
      source: {
        id: "social-empty",
        type: "social-listening" as SourceType,
        title: "No social data",
        retrievedAt: new Date().toISOString(),
        confidence: 0.2,
        notes: "social agent failed or returned no data",
      },
    },
    topPosts: [],
    source: {
      id: "social-empty-root",
      type: "social-listening" as SourceType,
      title: "No social data",
      retrievedAt: new Date().toISOString(),
      confidence: 0.2,
    },
  };
}

function emptyBenefit(): BenefitProfile {
  return {
    dimensions: [],
    source: {
      id: "benefit-empty",
      type: "meta-analysis" as SourceType,
      title: "No benefit data",
      retrievedAt: new Date().toISOString(),
      confidence: 0.2,
      notes: "benefit agent failed or returned no data",
    },
  };
}

function emptyPricing(b: BootstrapResult): PricingBlock {
  const money = { amount: 0, currency: "GBP", formatted: "—" };
  return {
    averageRetail: money,
    bestPrice: money,
    bestRetailer: "—",
    retailers: [],
    source: {
      id: `pricing-empty-${b.sku || b.name}`,
      type: "retailer" as SourceType,
      title: "No pricing data",
      retrievedAt: new Date().toISOString(),
      confidence: 0.2,
      notes: "pricing agent failed or returned no data",
    },
  };
}

/**
 * Defence-in-depth: an LLM slice can return a well-shaped object with a null
 * array field (e.g. `themes: null`). These coerce* helpers normalise such
 * partial results in place — preserving whatever the agent DID return while
 * guaranteeing no null arrays/objects reach the assemble step, the narrative,
 * or the persisted v8 document (which the product page later maps over).
 */
function coerceSocial(s: SocialIntelligence | null | undefined): SocialIntelligence {
  if (!s) return emptySocial();
  if (!Array.isArray(s.themes)) s.themes = [];
  if (!Array.isArray(s.topPosts)) s.topPosts = [];
  if (!s.sentiment) s.sentiment = emptySocial().sentiment;
  return s;
}

function coerceBenefit(bp: BenefitProfile | null | undefined): BenefitProfile {
  if (!bp) return emptyBenefit();
  if (!Array.isArray(bp.dimensions)) bp.dimensions = [];
  // Filter out truncated dimensions (e.g. when the model ran out of tokens
  // mid-output, leaving dimensions[3] with only {name} but no verifiedScore).
  // A dimension needs at least name + verifiedScore + claimedScore to be useful.
  bp.dimensions = bp.dimensions.filter(
    (d) => d && typeof d.name === "string" && typeof d.verifiedScore === "number" && typeof d.claimedScore === "number",
  );
  return bp;
}

function coercePricing(
  p: PricingBlock | null | undefined,
  b: BootstrapResult,
): PricingBlock {
  if (!p || !p.bestPrice || !p.retailers) return emptyPricing(b);
  if (!Array.isArray(p.retailers)) p.retailers = [];
  return p;
}

function coerceIngredients(list: Ingredient[] | null | undefined): Ingredient[] {
  if (!Array.isArray(list)) return [];
  // Each ingredient's concentration/chatter must exist for the page render.
  return list.map((i) => ({
    ...i,
    concentration: i.concentration ?? { value: null, unit: "%" },
    chatter: i.chatter ?? { status: null, label: null },
    benefits: Array.isArray(i.benefits) ? i.benefits : [],
    level: i.level ?? "L2",
    levelType: i.levelType ?? "BASE",
    evidenceLevel: i.evidenceLevel ?? "claimed",
    positives: i.positives ?? "",
    negatives: i.negatives ?? "",
    source: i.source ?? {
      id: `ingredient-${i.inciName ?? "unknown"}`,
      type: "ingredient-database" as SourceType,
      title: "Ingredient data",
      retrievedAt: new Date().toISOString(),
      confidence: 0.3,
    },
  }));
}

/**
 * Enrich ingredients with deterministic glossary metadata (category, benefits,
 * glossaryUrl, imageUrl). Pure TS — no LLM. Only fills fields the LLM left
 * blank, so an agent-supplied value always wins. Source confidence for
 * glossary-looked-up fields is 0.5 (curated reference) vs. the 0.3 default
 * for agent-fabricated ingredient rows.
 *
 * Looks up by inciName first, then commonName — the glossary is keyed by
 * consumer-facing names ("Vitamin E", "Hyaluronic Acid") that often differ
 * from the scientific INCI name ("Tocopherol", "Sodium Hyaluronate").
 */
function enrichWithGlossary(ingredients: Ingredient[]): Ingredient[] {
  return ingredients.map((i) => {
    const entry = lookupGlossary(i.inciName) ?? lookupGlossary(i.commonName ?? "");
    if (!entry) return i;
    return {
      ...i,
      category: i.category ?? entry.category,
      benefits: Array.isArray(i.benefits) && i.benefits.length > 0 ? i.benefits : entry.benefits,
      glossaryUrl: i.glossaryUrl ?? entry.glossaryUrl,
      imageUrl: i.imageUrl ?? entry.imageUrl,
      source: {
        ...i.source,
        confidence: Math.max(i.source.confidence ?? 0, 0.5),
      },
    };
  });
}

function coerceRecommendations(
  recs: Recommendation[] | null | undefined,
): Recommendation[] {
  if (!Array.isArray(recs)) return [];
  return recs.map((r) => ({
    ...r,
    items: Array.isArray(r.items) ? r.items : [],
  }));
}

# Structured JSON Outputs for v8 Research Agents — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace in-prompt JSON instructions + regex-fallback parsing with OpenRouter `response_format: { type: "json_schema", strict: true }` driven by Zod schemas, for the 6 v8 LLM call sites.

**Architecture:** A new `src/lib/agent/schemas.ts` defines Zod schemas as the single source of truth for each agent's output contract. A `toStrictJsonSchema()` helper converts them to OpenRouter strict-mode JSON schemas. `chat()` gains a `responseSchema` option that sets `response_format`. `runAgentSlice` and `bootstrapProduct` validate responses with `schema.safeParse()`, falling back to the existing `parseLlmJson` + `coerce*` safety nets on failure.

**Tech Stack:** TypeScript, Next.js 16 (server-only lib modules — no app-router APIs), Zod, zod-to-json-schema, `tsx` for test scripts.

## Global Constraints

- **Next.js caveat (AGENTS.md):** "This is NOT the Next.js you know." Before touching any Next.js app-router construct (route handlers, server actions, layouts), read the relevant guide in `node_modules/next/dist/docs/`. The files in this plan are **server-only lib modules** (`src/lib/...`) that do not use app-router APIs, so this is unlikely to apply — but verify if a step touches `src/app/`.
- **Model:** configured via `OPENROUTER_MODEL` in `.env.local` (currently `deepseek/deepseek-v4-flash`); fallback `z-ai/glm-5`. Do not hardcode a model.
- **Safety nets preserved:** `parseLlmJson` (regex fallback) and all `coerce*` helpers in `v8Pipeline.ts` stay. They run only on the Zod-failure path.
- **Strict-mode conventions:** optionals use `.nullable()` (model emits `null`); all properties are required; root schema is always an object (array-returning agents use a `{ items: [...] }` wrapper).
- **No test framework** is installed. Tests are standalone `tsx` assertion scripts under `scripts/`, mirroring the existing `scripts/test-llm-json.mjs` pattern. They exit `0` on PASS, `1` on FAIL.
- **Path aliases:** `tsx` scripts use **relative** imports (`../src/lib/...`), not `@/` (the `@/*` alias is Next.js webpack resolution only). The `schemas.ts` module imports only `zod` + `zod-to-json-schema`, so it has no `@/` dependency chain.

---

## File Structure

- **Create:** `src/lib/agent/schemas.ts` — Zod schemas (shared sub-schemas + 6 agent response schemas) + `toStrictJsonSchema()` helper + `STRICT` flag.
- **Modify:** `src/lib/openrouter.ts` — add `responseSchema` option; extract pure `buildChatBody()` for testability.
- **Modify:** `src/lib/agent/llm.ts` — pass `responseSchema` through `chatWithRetry`.
- **Modify:** `src/lib/agent/v8Pipeline.ts` — `runAgentSlice` accepts a schema; the 5 agent functions pass theirs (array agents unwrap `.items`); `bootstrapProduct` uses `BootstrapResultSchema`.
- **Create:** `scripts/test-schemas.ts` — unit test for `toStrictJsonSchema` + `buildChatBody` (run via `npx tsx`).
- **Create:** `scripts/test-structured-outputs.ts` — integration test: one real OpenRouter call per agent schema, asserts `safeParse` succeeds.

---

### Task 1: Dependencies + `toStrictJsonSchema` helper + shared sub-schemas

**Files:**
- Create: `src/lib/agent/schemas.ts`
- Test: `scripts/test-schemas.ts`

**Interfaces:**
- Produces: `STRICT` flag, `SourceSchema`, `MoneySchema`, `SourceTypeEnum`, `toStrictJsonSchema(zodSchema, name) -> { name, strict, schema }`, and the `ResponseSchemaSpec` type.

- [ ] **Step 1: Install dependencies**

```bash
npm install zod zod-to-json-schema
```

- [ ] **Step 2: Write the failing test**

Create `scripts/test-schemas.ts`:

```ts
// Unit tests for the schema → strict-JSON-schema transform.
// Run: npx tsx scripts/test-schemas.ts
import { z } from "zod";
import { toStrictJsonSchema, STRICT } from "../src/lib/agent/schemas";

let failures = 0;
function assert(cond: boolean, msg: string) {
  if (cond) { console.log(`  ok — ${msg}`); }
  else { console.error(`  FAIL — ${msg}`); failures++; }
}

// Collect every object node in a schema tree.
function collectObjects(node: unknown, out: Record<string, unknown>[] = []): Record<string, unknown>[] {
  if (!node || typeof node !== "object") return out;
  const n = node as Record<string, unknown>;
  if (n.type === "object" && n.properties) out.push(n);
  if (n.properties && typeof n.properties === "object") {
    for (const c of Object.values(n.properties as Record<string, unknown>)) collectObjects(c, out);
  }
  if (n.items) collectObjects(n.items, out);
  if (Array.isArray(n.anyOf)) n.anyOf.forEach((c) => collectObjects(c, out));
  return out;
}

// ── toStrictJsonSchema ──
const dummy = z.object({ a: z.string(), nested: z.object({ b: z.number().nullable() }) });
const spec = toStrictJsonSchema(dummy, "dummy");

console.log("toStrictJsonSchema:");
assert(spec.name === "dummy", "name is set");
assert(spec.strict === STRICT, "strict flag matches STRICT");
assert((spec.schema as Record<string, unknown>).additionalProperties === false, "root additionalProperties false");
const objs = collectObjects(spec.schema);
assert(objs.every((o) => o.additionalProperties === false), "every object has additionalProperties false");
assert(objs.every((o) => Array.isArray(o.required)), "every object has required array");

// optionals-as-nullables: a nullable field must include "null" in its type
const nullableSpec = toStrictJsonSchema(
  z.object({ opt: z.string().nullable() }),
  "nullable",
);
const props = (nullableSpec.schema as Record<string, unknown>).properties as Record<string, unknown>;
const optType = (props.opt as Record<string, unknown>).type;
assert(Array.isArray(optType) && (optType as string[]).includes("null"), "nullable → type includes null");

// root must not be an array
assert((spec.schema as Record<string, unknown>).type === "object", "root is an object, not array");

if (failures === 0) { console.log("\nPASS"); process.exit(0); }
console.error(`\n${failures} failure(s)`); process.exit(1);
```

- [ ] **Step 3: Run test to verify it fails**

```bash
npx tsx scripts/test-schemas.ts
```
Expected: FAIL — module `../src/lib/agent/schemas` not found / `toStrictJsonSchema` undefined.

- [ ] **Step 4: Write the implementation**

Create `src/lib/agent/schemas.ts` (shared sub-schemas + helper only; agent schemas come in Task 2):

```ts
/* Zod schemas — single source of truth for the v8 LLM output contract.
   The inferred types carry `| null` where the domain interfaces
   (product-v8.ts) use optionals; the coerce* helpers in v8Pipeline.ts bridge
   null → domain default at runtime. Emitted JSON schemas are OpenRouter
   strict-mode compatible (additionalProperties: false, all properties
   required, root is an object). */

import { z } from "zod";
import { zodToJsonSchema } from "zod-to-json-schema";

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
 *  $refStrategy:"none" flattens $refs to plain nested objects (avoids
 *  strict-mode $defs edge cases). */
export function toStrictJsonSchema(
  zodSchema: z.ZodTypeAny,
  name: string,
): ResponseSchemaSpec {
  const raw = zodToJsonSchema(zodSchema, { $refStrategy: "none" }) as Record<string, unknown>;
  enforceStrict(raw);
  return { name, strict: STRICT, schema: raw };
}
```

- [ ] **Step 5: Run test to verify it passes**

```bash
npx tsx scripts/test-schemas.ts
```
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/lib/agent/schemas.ts scripts/test-schemas.ts package.json package-lock.json
git commit -m "feat(agent): add zod schemas + toStrictJsonSchema helper"
```

---

### Task 2: Agent response schemas

**Files:**
- Modify: `src/lib/agent/schemas.ts` (append the 6 agent schemas)
- Test: `scripts/test-schemas.ts` (extend with schema-shape assertions)

**Interfaces:**
- Produces: `BootstrapResultSchema`, `IngredientSchema`, `IngredientsResponseSchema`, `PricingBlockSchema`, `SocialIntelligenceSchema`, `BenefitProfileSchema`, `RecommendationSchema`, `RecommendationsResponseSchema` (and sub-schemas). Consumes: `SourceSchema`, `MoneySchema` from Task 1.

- [ ] **Step 1: Append the failing test cases**

Append to `scripts/test-schemas.ts` (before the final `if (failures === 0)` block):

```ts
import {
  BootstrapResultSchema,
  IngredientSchema,
  IngredientsResponseSchema,
  PricingBlockSchema,
  SocialIntelligenceSchema,
  BenefitProfileSchema,
  RecommendationSchema,
  RecommendationsResponseSchema,
} from "../src/lib/agent/schemas";

console.log("\nagent schemas:");
const agentSchemas: Array<[string, z.ZodTypeAny]> = [
  ["bootstrap", BootstrapResultSchema],
  ["ingredients", IngredientsResponseSchema],
  ["pricing", PricingBlockSchema],
  ["social", SocialIntelligenceSchema],
  ["benefit", BenefitProfileSchema],
  ["recommendations", RecommendationsResponseSchema],
];
for (const [name, schema] of agentSchemas) {
  const s = toStrictJsonSchema(schema, name);
  const objs = collectObjects(s.schema);
  assert((s.schema as Record<string, unknown>).type === "object", `${name} root is object`);
  assert(objs.every((o) => o.additionalProperties === false), `${name}: all objects additionalProperties false`);
  assert(objs.every((o) => Array.isArray(o.required) && (o.required as string[]).length > 0), `${name}: all objects have required`);
}
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npx tsx scripts/test-schemas.ts
```
Expected: FAIL — the named schemas are not exported yet.

- [ ] **Step 3: Append the agent schemas**

Append to `src/lib/agent/schemas.ts`:

```ts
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
```

- [ ] **Step 4: Run test to verify it passes**

```bash
npx tsx scripts/test-schemas.ts
```
Expected: PASS — all agent schemas produce well-formed strict JSON schemas.

- [ ] **Step 5: Commit**

```bash
git add src/lib/agent/schemas.ts scripts/test-schemas.ts
git commit -m "feat(agent): add v8 agent response schemas"
```

---

### Task 3: Wire `responseSchema` into `chat()` + `chatWithRetry`

**Files:**
- Modify: `src/lib/openrouter.ts:10-75`
- Modify: `src/lib/agent/llm.ts:7-29`
- Test: `scripts/test-schemas.ts` (extend with `buildChatBody` assertions)

**Interfaces:**
- Consumes: `ResponseSchemaSpec` from `src/lib/agent/schemas.ts`.
- Produces: `buildChatBody(opts) -> Record<string, unknown>` (pure, testable); `chat()` and `chatWithRetry()` accept an optional `responseSchema: ResponseSchemaSpec`.

- [ ] **Step 1: Append the failing test cases**

Append to `scripts/test-schemas.ts`:

```ts
import { buildChatBody } from "../src/lib/openrouter";

// buildChatBody needs env vars; set placeholders for the pure-function test.
process.env.OPENROUTER_API_KEY = "test-key";
process.env.OPENROUTER_MODEL = "test/model";

console.log("\nbuildChatBody:");
const withSchema = buildChatBody({
  system: "s", user: "u",
  responseSchema: { name: "n", strict: true, schema: { type: "object" } },
});
const rf = withSchema.response_format as Record<string, unknown>;
assert(rf?.type === "json_schema", "response_format set when schema provided");
const js = rf?.json_schema as Record<string, unknown>;
assert(js?.name === "n" && js?.strict === true, "json_schema name+strict propagated");

const noSchema = buildChatBody({ system: "s", user: "u" });
assert(noSchema.response_format === undefined, "response_format omitted when no schema");
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npx tsx scripts/test-schemas.ts
```
Expected: FAIL — `buildChatBody` is not exported.

- [ ] **Step 3: Rewrite `src/lib/openrouter.ts`**

Replace the entire file content with:

```ts
// OpenRouter chat client (OpenAI-compatible /chat/completions).

const BASE_URL = process.env.OPENROUTER_BASE_URL ?? "https://openrouter.ai/api/v1";

interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

/** Shape passed to chat() to drive OpenRouter structured outputs. */
export interface ResponseSchemaSpec {
  name: string;
  strict: boolean;
  schema: Record<string, unknown>;
}

export interface ChatOptions {
  system: string;
  user: string;
  /** Hint that the caller wants JSON (legacy no-op; response_schema is the
   *  real mechanism now). Retained to avoid touching unrelated callers. */
  json?: boolean;
  temperature?: number;
  /** When set, chat() sends response_format: json_schema (structured outputs). */
  responseSchema?: ResponseSchemaSpec;
}

interface OpenRouterMessage {
  content?: string | null;
  reasoning?: string | null;
  reasoning_details?: Array<{ text?: string }>;
}

/**
 * Build the /chat/completions request body. Pure + testable — reads env vars
 * for model + key, but does not perform I/O. Throws if the API key is unset.
 */
export function buildChatBody(opts: ChatOptions): Record<string, unknown> {
  const apiKey = process.env.OPENROUTER_API_KEY;
  const model = process.env.OPENROUTER_MODEL ?? "z-ai/glm-5";
  if (!apiKey) throw new Error("OPENROUTER_API_KEY is not set in .env.local");

  const messages: ChatMessage[] = [
    { role: "system", content: opts.system },
    { role: "user", content: opts.user },
  ];

  const body: Record<string, unknown> = {
    model,
    messages,
    temperature: opts.temperature ?? 0.2,
  };
  if (opts.responseSchema) {
    body.response_format = {
      type: "json_schema",
      json_schema: {
        name: opts.responseSchema.name,
        strict: opts.responseSchema.strict,
        schema: opts.responseSchema.schema,
      },
    };
  }
  return body;
}

/**
 * Call the configured OpenRouter model. Returns the assistant message content.
 * Falls back to `reasoning` for reasoning models that leave `content` null.
 * Throws on non-2xx or missing key.
 */
export async function chat(opts: ChatOptions): Promise<string> {
  const body = buildChatBody(opts);

  const res = await fetch(`${BASE_URL}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`,
      "Content-Type": "application/json",
      "HTTP-Referer": "http://localhost:3000",
      "X-Title": "ElementMe",
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`OpenRouter ${res.status}: ${text.slice(0, 300)}`);
  }
  const data = (await res.json()) as {
    choices?: Array<{ message?: OpenRouterMessage }>;
  };
  const msg = data.choices?.[0]?.message;
  const content = msg?.content ?? msg?.reasoning ?? msg?.reasoning_details?.[0]?.text ?? null;
  if (!content) throw new Error("OpenRouter returned no message content");
  return content;
}
```

- [ ] **Step 4: Pass `responseSchema` through `chatWithRetry`**

In `src/lib/agent/llm.ts`, add the field to `ChatOpts` and forward it:

```ts
import { chat, type ResponseSchemaSpec } from "@/lib/openrouter";

interface ChatOpts {
  system: string;
  user: string;
  json?: boolean;
  temperature?: number;
  responseSchema?: ResponseSchemaSpec;
}

export async function chatWithRetry(opts: ChatOpts, retries = 4): Promise<string> {
  let delay = 500;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await chat(opts);
    } catch (e) {
      if (attempt === retries) throw e;
      console.error(
        `[agent] LLM attempt ${attempt + 1} failed: ${e instanceof Error ? e.message : e}; retrying in ${delay}ms`,
      );
      await new Promise((resolve) => setTimeout(resolve, delay));
      delay *= 2;
    }
  }
  throw new Error("unreachable");
}
```

(The `parseLlmJson` function below it is unchanged.)

- [ ] **Step 5: Run test to verify it passes**

```bash
npx tsx scripts/test-schemas.ts
```
Expected: PASS — including the new `buildChatBody` assertions.

- [ ] **Step 6: Verify the build still type-checks**

```bash
npx tsc --noEmit
```
Expected: no errors.

- [ ] **Step 7: Commit**

```bash
git add src/lib/openrouter.ts src/lib/agent/llm.ts scripts/test-schemas.ts
git commit -m "feat(openrouter): support response_format json_schema in chat()"
```

---

### Task 4: Wire schemas into `runAgentSlice` + agent functions + bootstrap

**Files:**
- Modify: `src/lib/agent/v8Pipeline.ts:16-17` (imports), `:110-205` (BootstrapResult + runAgentSlice), `:286-420` (5 agent functions), `:207-282` (bootstrapProduct)

**Interfaces:**
- Consumes: `toStrictJsonSchema` + the 6 agent schemas + `ResponseSchemaSpec` from `src/lib/agent/schemas.ts`; `chatWithRetry` + `parseLlmJson` (unchanged signatures, new optional `responseSchema`).
- Produces: `runAgentSlice` now requires `schema: z.ZodTypeAny` + `schemaName: string`; the 5 agent functions and `bootstrapProduct` pass schemas internally (their public return types are unchanged).

- [ ] **Step 1: Update imports**

In `src/lib/agent/v8Pipeline.ts`, replace the import block at line 16 with:

```ts
import { chatWithRetry, parseLlmJson } from "@/lib/agent/llm";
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
```

- [ ] **Step 2: Add `schema` + `schemaName` to `AgentSliceOpts` and use it in `runAgentSlice`**

Replace the `AgentSliceOpts` interface and the `runAgentSlice` function (lines ~134-205) with:

```ts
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
  const { role, brief, input, onProgress, round, seedQueries, schema, schemaName } = opts;

  const fetched: FetchedPage[] = [];
  if (seedQueries && seedQueries.length > 0) {
    const allResults: BraveResult[] = [];
    for (const q of seedQueries.slice(0, 4)) {
      const r = await braveSearch(q, 5);
      allResults.push(...r);
    }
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
    const pages = await Promise.all(top.map((r) => fetchPageText(r.url)));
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

  const content = await chatWithRetry({
    system: SHARED_SYSTEM_PROMPT,
    user: userMessage,
    json: true,
    temperature: 0.2,
    responseSchema: toStrictJsonSchema(schema, schemaName),
  });

  // Structured parse with regex fallback. safeParse failure falls through to
  // the raw parsed value so the coerce* safety nets can normalise it.
  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch {
    parsed = parseLlmJson(content); // throws if no JSON at all → propagates
  }
  const result = schema.safeParse(parsed);
  return (result.success ? result.data : parsed) as T;
}
```

- [ ] **Step 3: Pass schemas in the 5 agent functions (array agents unwrap `.items`)**

Replace the five agent functions (lines ~286-420) with:

```ts
/** Agent 01 — Ingredients → Ingredient[]. */
export async function runIngredientsAgent(
  b: BootstrapResult,
  onProgress?: ProgressCb,
): Promise<Ingredient[]> {
  const input = {
    product: { name: b.name, brand: b.brand, sku: b.sku },
    ingredients: b.inciList.map((i) => ({
      inciName: i.inciName,
      concentration: { value: i.concentration, unit: "%" },
    })),
  };
  const queries = [
    `${b.brand} ${b.name} ingredients INCI`,
    ...b.inciList.slice(0, 3).map((i) => `${i.inciName} clinical study skin`),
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
  });
  return res.items as Ingredient[];
}

/** Agent 05 — Pricing → PricingBlock. */
export async function runPricingAgent(
  b: BootstrapResult,
  onProgress?: ProgressCb,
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
  });
}

/** Agent 02 — Social Intelligence → SocialIntelligence. */
export async function runSocialAgent(
  b: BootstrapResult,
  ingredients: Ingredient[],
  onProgress?: ProgressCb,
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
  });
}

/** Agent 03 — Benefit Profile → BenefitProfile. */
export async function runBenefitAgent(
  b: BootstrapResult,
  ingredients: Ingredient[],
  onProgress?: ProgressCb,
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
  });
}

/** Agent 06 — Recommendations → Recommendation[] (3 types, 2 items each). */
export async function runRecommendationsAgent(
  b: BootstrapResult,
  ingredients: Ingredient[],
  pricing: PricingBlock,
  profile: ProfileSnapshot,
  onProgress?: ProgressCb,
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
    round: 6,
    seedQueries: queries,
    schema: RecommendationsResponseSchema,
    schemaName: "recommendations",
  });
  return res.items as Recommendation[];
}
```

- [ ] **Step 4: Use the schema in `bootstrapProduct`**

In `src/lib/agent/v8Pipeline.ts`, replace the LLM call + parse block inside `bootstrapProduct` (the `const content = await chatWithRetry(...)` through `const parsed = parseLlmJson<BootstrapResult>(content);` block, ~lines 261-268) with:

```ts
  const content = await chatWithRetry({
    system: SHARED_SYSTEM_PROMPT,
    user: userMessage,
    json: true,
    temperature: 0.1,
    responseSchema: toStrictJsonSchema(BootstrapResultSchema, "bootstrap"),
  });

  // Structured parse with regex fallback (same pattern as runAgentSlice).
  let parsedRaw: unknown;
  try {
    parsedRaw = JSON.parse(content);
  } catch {
    parsedRaw = parseLlmJson(content);
  }
  const validated = BootstrapResultSchema.safeParse(parsedRaw);
  const parsed: BootstrapResult = (validated.success ? validated.data : parsedRaw) as BootstrapResult;
```

(The existing field-by-field coercion that follows — `if (typeof parsed.brand !== "string") ...` — stays unchanged; it is the safety net.)

- [ ] **Step 5: Verify the build type-checks**

```bash
npx tsc --noEmit
```
Expected: no errors.

- [ ] **Step 6: Verify lint passes**

```bash
npm run lint
```
Expected: no new errors.

- [ ] **Step 7: Commit**

```bash
git add src/lib/agent/v8Pipeline.ts
git commit -m "feat(v8Pipeline): validate agent LLM output via zod structured outputs"
```

---

### Task 5: Integration test against the real model

**Files:**
- Create: `scripts/test-structured-outputs.ts`

**Interfaces:**
- Consumes: the 6 agent schemas + `toStrictJsonSchema` from `src/lib/agent/schemas.ts`; the OpenRouter endpoint + key from `.env.local`. Mirrors the env-parsing pattern in `scripts/test-llm-json.mjs`.

- [ ] **Step 1: Write the integration test**

Create `scripts/test-structured-outputs.ts`:

```ts
/* Integration test: fires one real OpenRouter call per agent schema and
   asserts the model returns JSON that safeParse accepts.
   Run: npx tsx scripts/test-structured-outputs.ts
   Requires OPENROUTER_API_KEY in .env.local. Surfaces early whether the
   configured model supports response_format json_schema. */

import { readFileSync } from "fs";
import {
  toStrictJsonSchema,
  BootstrapResultSchema,
  IngredientsResponseSchema,
  PricingBlockSchema,
  SocialIntelligenceSchema,
  BenefitProfileSchema,
  RecommendationsResponseSchema,
} from "../src/lib/agent/schemas";

// Parse .env.local manually (the project doesn't depend on dotenv).
const envText = readFileSync(".env.local", "utf8");
for (const line of envText.split("\n")) {
  const m = line.match(/^([A-Z_]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}

const BASE_URL = process.env.OPENROUTER_BASE_URL ?? "https://openrouter.ai/api/v1";
const MODEL = process.env.OPENROUTER_MODEL ?? "z-ai/glm-5";
const API_KEY = process.env.OPENROUTER_API_KEY;
if (!API_KEY) { console.error("OPENROUTER_API_KEY not set in .env.local"); process.exit(1); }

const cases: Array<{ name: string; schema: typeof BootstrapResultSchema; prompt: string }> = [
  { name: "bootstrap", schema: BootstrapResultSchema, prompt: 'Return JSON for a skincare product: { "brand","name","size","sku","category","tagline","imageUrl","inciList":[{"inciName","concentration": number|null}] }. Use "CeraVe PM Facial Moisturizing Lotion".' },
  { name: "ingredients", schema: IngredientsResponseSchema, prompt: 'Return { "items": [<2 ingredients>] } for niacinamide + hyaluronic acid in a serum.' },
  { name: "pricing", schema: PricingBlockSchema, prompt: 'Return a PricingBlock for "CeraVe PM Facial Moisturizing Lotion" with 2 retailers.' },
  { name: "social", schema: SocialIntelligenceSchema, prompt: 'Return a SocialIntelligence object for "The Ordinary Niacinamide 10%",' },
  { name: "benefit", schema: BenefitProfileSchema, prompt: 'Return a BenefitProfile with 3 dimensions for a niacinamide serum.' },
  { name: "recommendations", schema: RecommendationsResponseSchema, prompt: 'Return { "items": [<3 recommendations: one alternative, one complementary, one budget>] } for "The Ordinary Niacinamide 10%".' },
];

let ok = 0;
for (const c of cases) {
  const spec = toStrictJsonSchema(c.schema, c.name);
  try {
    const res = await fetch(`${BASE_URL}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${API_KEY}`,
        "Content-Type": "application/json",
        "HTTP-Referer": "http://localhost:3000",
        "X-Title": "TheLook-StructuredTest",
      },
      body: JSON.stringify({
        model: MODEL,
        messages: [
          { role: "system", content: "You are a skincare research assistant. Respond ONLY with the JSON object matching the schema." },
          { role: "user", content: c.prompt },
        ],
        temperature: 0.2,
        response_format: { type: "json_schema", json_schema: spec },
      }),
    });
    if (!res.ok) {
      const text = await res.text();
      console.log(`${c.name}: HTTP ${res.status} — ${text.slice(0, 200)}`);
      continue;
    }
    const data = await res.json() as { choices?: Array<{ message?: { content?: string | null; reasoning?: string | null } }> };
    const msg = data.choices?.[0]?.message;
    const content = msg?.content ?? msg?.reasoning ?? null;
    if (!content) { console.log(`${c.name}: no message content`); continue; }
    const result = c.schema.safeParse(JSON.parse(content));
    if (result.success) { console.log(`${c.name}: OK`); ok++; }
    else { console.log(`${c.name}: parsed but schema failed — ${JSON.stringify(result.error.issues.slice(0, 3))}`); }
  } catch (e) {
    console.log(`${c.name}: FAILED — ${e instanceof Error ? e.message : e}`);
  }
}

console.log(`\nResults: ${ok}/${cases.length}`);
if (ok === cases.length) { console.log("PASS — model supports structured outputs for all agent schemas"); process.exit(0); }
console.log("FAIL — at least one schema did not validate (see above; may indicate the model lacks json_schema support)"); process.exit(1);
```

- [ ] **Step 2: Run the integration test**

```bash
npx tsx scripts/test-structured-outputs.ts
```
Expected: `PASS — model supports structured outputs for all agent schemas` (6/6). If it FAILS with HTTP 400 / "json_schema not supported", flip `STRICT = false` in `src/lib/agent/schemas.ts` and re-run; if still failing, stop and report the model error.

- [ ] **Step 3: Commit**

```bash
git add scripts/test-structured-outputs.ts
git commit -m "test(agent): integration test for structured outputs against real model"
```

---

### Task 6: End-to-end verification

**Files:**
- No new files. Verifies the full pipeline path.

- [ ] **Step 1: Confirm unit tests still pass**

```bash
npx tsx scripts/test-schemas.ts
```
Expected: PASS.

- [ ] **Step 2: Type-check + lint the whole project**

```bash
npx tsc --noEmit && npm run lint
```
Expected: no errors.

- [ ] **Step 3: Build**

```bash
npm run build
```
Expected: build succeeds.

- [ ] **Step 4: Smoke-test a real lookup (manual)**

Start the dev server (`npm run dev`) and trigger a product lookup (e.g. via the UI or the status route). Confirm the pipeline completes and the product page renders with populated ingredient/pricing/social/benefit/recommendation sections. Check the server logs for any `safeParse` fallback messages (there should be none on the happy path).

- [ ] **Step 5: Commit any final cleanup (if needed)**

Only commit if Step 4 surfaced changes. Otherwise this task is verification-only.

```bash
git add -A
git commit -m "chore: structured outputs rollout verification"
```

---

## Self-Review Notes

- **Spec coverage:** §1 (goal/scope) → Tasks 1-4; §2 (schemas module) → Tasks 1-2; §3 (toStrictJsonSchema) → Task 1; §4 (chat changes) → Task 3; §5 (runAgentSlice/bootstrap changes) → Task 4; §6 (data flow) → embodied in Task 4's parse logic; §7 (deps) → Task 1; §8 (testing) → Tasks 1-3 (unit) + Task 5 (integration); §9 (risks) → Task 5 step 2 includes the STRICT-flip escape hatch.
- **Nullable/optional bridging:** optionals are `.nullable()` in Zod (strict-mode friendly). At runtime, null may flow through to optional domain fields; this is benign (render code uses optional chaining/truthiness) and the existing `coerce*` helpers plus the `as T` cast at the slice boundary keep TypeScript happy. Full migration of domain interfaces to `z.infer` is explicitly out of scope.
- **Type consistency:** `ResponseSchemaSpec` is defined in `openrouter.ts` (Task 3) and imported by `llm.ts`; `toStrictJsonSchema` returns `ResponseSchemaSpec`. `runAgentSlice<T>` signature is consistent across all 5 agent callers. `schemaName` strings match the `name` used in tests.
- **Root-array constraint:** `IngredientsResponseSchema` / `RecommendationsResponseSchema` wrap in `{ items: [...] }`; agent functions unwrap `res.items`. Consistent across Task 2 (schema), Task 4 (callers), Task 5 (test prompts).

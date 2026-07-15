# Structured JSON Outputs for the v8 Research Agents

**Date:** 2026-07-15
**Status:** Approved
**Branch:** `feat/v8-product-page`

## 1. Goal & Scope

Replace the current "ask for JSON in the prompt + regex-fallback parse + `as T` cast"
pattern with OpenRouter's `response_format: { type: "json_schema", strict: true }`,
driven by **Zod schemas** as the single source of truth for the LLM output contract.

This cuts agent wall-clock time by eliminating parse failures (which today cannot be
retried — they throw *after* `chatWithRetry` returns) and adds real runtime validation
in place of the current `as T` cast.

### In scope
The 6 LLM call sites:
- `bootstrapProduct` → `BootstrapResult`
- `runAgentSlice` (shared by 5 agents): Ingredients (`Ingredient[]`), Pricing
  (`PricingBlock`), Social (`SocialIntelligence`), Benefit (`BenefitProfile`),
  Recommendations (`Recommendation[]`)

### Out of scope
- The deterministic agents (personas `src/lib/agent/personas.ts`, match-score
  `src/lib/agent/matchScore.ts`).
- The research / Brave-search phase (`src/lib/brave.ts`).
- The product page UI / persistence layer.
- Restructuring which fields are model-produced vs. derived (e.g. `formatted`,
  `mentionCountFormatted`). The schemas mirror what the model is *currently*
  asked to produce. Extracting derived fields into the coerce layer is a
  worthwhile future optimization but is deliberately out of scope here.

### Safety nets kept
The existing `coerce*` helpers (`v8Pipeline.ts`) and `parseLlmJson`
(`src/lib/agent/llm.ts`) are **kept**. They run only on the Zod-failure path, so
happy-path speed is untouched. The `content ?? reasoning ?? reasoning_details[0].text`
fallback chain in `chat()` is also kept — harmless when structured outputs work,
a lifesaver if a model misbehaves.

## 2. New module: `src/lib/agent/schemas.ts`

Defines Zod schemas mirroring the LLM-facing return shapes from
`product-v8.ts` / `v8Pipeline.ts`.

### Shared sub-schemas
- `SourceTypeEnum` — union of the `SourceType` values (`clinical-study`,
  `ingredient-glossary`, `social-listening`, `brand-marketing`, `retailer`,
  `expert-review`, `crowdsourced`, `meta-analysis`).
- `SourceSchema` — `id: string`, `type: SourceTypeEnum`, `title: string`,
  `url: string.nullable()`, `retrievedAt: string`, `confidence: number`,
  `notes: string.nullable()`.
- `MoneySchema` — `amount: number`, `currency: string`, `formatted: string`.

### Per-agent response schemas
- `BootstrapResultSchema` — `brand, name, size, sku, category, tagline` (string),
  `imageUrl: string.nullable()`, `inciList: z.array(z.object({ inciName: string,
  concentration: number.nullable() }))`.
- `IngredientSchema` — full `Ingredient` shape: enums `level` (`L1|L2|L3|L4`),
  `levelType` (`BASE|ACTIVE|HIGH`), `evidenceLevel` (`verified|claimed|mixed`),
  `chatter.status` (`high|trending|moderate|low|issues|null`); `concentration`
  object with `value: number.nullable()`, `unit: z.literal("%")`; `benefits`
  array; optionals (`commonName`, `category`, `glossaryUrl`, `imageUrl`) as
  `.nullable()`; embedded `SourceSchema`.
- `PricingBlockSchema` (+ `RetailerPriceSchema`).
- `SocialIntelligenceSchema` + `ViralityThemeSchema`, `SentimentSummarySchema`,
  `SocialPostSchema`, `SocialPlatformEnum`
  (`Instagram|TikTok|Reddit|YouTube|X|other`).
- `BenefitProfileSchema` + `BenefitDimensionSchema`.
- `RecommendationSchema` + `RecommendationItemSchema`, `RecommendationTypeEnum`
  (`alternative|complementary|budget`).

### Strict-mode conventions
- **Optional/unknown fields use `.nullable()`** (model emits `null` when it
  doesn't know — strict-mode friendly). The inferred types carry `| null`; the
  `coerce*` helpers bridge `null → domain default` (they already do this kind
  of normalisation, e.g. `i.concentration ?? { value: null, unit: "%" }`).
- **Enums** become `z.enum([...])`.
- **Root-must-be-object rule:** OpenAI/OpenRouter strict mode requires the root
  schema to be an object, never an array. The two array-returning agents get a
  wrapper object:
  - `IngredientsResponseSchema = z.object({ items: z.array(IngredientSchema) })`
  - `RecommendationsResponseSchema = z.object({ items: z.array(RecommendationSchema) })`

  The agent function unwraps `.items` before returning. Object-returning agents
  (Bootstrap, Pricing, Social, Benefit) use the schema directly as the root.

## 3. `toStrictJsonSchema(zodSchema, name)` helper (in `schemas.ts`)

1. `zodToJsonSchema(zodSchema, { $refStrategy: "none" })` — flattens `$ref`s to
   plain nested objects (avoids strict-mode `$defs` edge cases on OpenRouter).
2. Recursive walk: every `object` node gets `additionalProperties: false`; all
   property names are added to `required` (so optionals become required-nullables,
   as strict mode demands). `.nullable()` already emits
   `type: ["<baseType>","null"]` so nullability is preserved automatically.
3. Returns `{ name, strict: true, schema }` ready to drop into
   `response_format.json_schema`.

### Escape hatch
A `STRICT` flag at the top of `schemas.ts` lets us flip `strict: false` in one
place if the real model struggles with full strict mode. This is the agreed
fallback before any schema rework.

## 4. `chat()` changes (`src/lib/openrouter.ts`)

- Add `responseSchema?: { name: string; strict: boolean; schema: object }` to
  `ChatOptions`.
- When present, set `body.response_format = { type: "json_schema",
  json_schema: responseSchema }`.
- Keep the existing `content ?? reasoning ?? reasoning_details[0].text`
  fallback chain.
- The `json?: boolean` option stays (effectively a no-op now; retained for
  non-schema call sites and to avoid touching unrelated callers).

## 5. `runAgentSlice` / `bootstrapProduct` changes (`v8Pipeline.ts`)

- `runAgentSlice` gains a `schema: ZodType` + `schemaName: string` param. After
  `chatWithRetry` returns content:
  1. `JSON.parse(content)`.
  2. `schema.safeParse(parsed)`.
     - **success** → return `data`.
     - **failure** → fall back to `parseLlmJson(content)` and return that (coerce
       handles malformed shapes downstream). If `parseLlmJson` throws, it
       propagates (same as today — no retry on parse failure, by design, to
       avoid scope creep).
- Each agent function passes its response schema + name. Array agents unwrap
  `.items`.
- `bootstrapProduct` uses `BootstrapResultSchema`; its existing field-by-field
  coercion stays (it is the safety net).

### Retry semantics (unchanged)
`chatWithRetry` retries only on `chat()` exceptions (HTTP/network errors). Parse
and validation failures throw *after* `chatWithRetry` returns and are not retried.
This is unchanged from today. Moving validation inside the retry loop is a
possible future improvement but is out of scope.

## 6. Data flow

### Happy path
```
agent fn
  → runAgentSlice(schema)
  → chatWithRetry(responseSchema)
  → chat() sets response_format
  → model returns guaranteed-valid JSON
  → JSON.parse → Zod safeParse ✓
  → return typed data
  → coerce* (null→default, safety net)
  → assemble ProductDocument → persist
```

### Failure path
```
Zod safeParse ✗
  → parseLlmJson regex fallback
  → coerce* (normalises malformed shape)
  → assemble
```
Network/HTTP errors still retry via `chatWithRetry` (unchanged).

## 7. Dependencies

- Add `zod` + `zod-to-json-schema` (both currently missing from `package.json`).

## 8. Testing

- **Unit:** assert `toStrictJsonSchema` output has `additionalProperties: false`
  on every object, all props in `required`, no root array, and round-trips
  through `zod-to-json-schema` without `$ref`s.
- **Integration script** `scripts/test-structured-outputs.mjs` (mirrors the
  existing `scripts/test-llm-json.mjs` pattern): fires one real OpenRouter call
  per agent schema against the configured model, asserts `safeParse` succeeds
  and the shape matches. This validates that `deepseek/deepseek-v4-flash`
  actually supports `json_schema` before committing to the full rollout.

## 9. Risks

1. **Model-capability risk:** if `deepseek/deepseek-v4-flash` doesn't support
   `json_schema`, requests fail. The integration script (§8) surfaces this
   early; the `STRICT` flag (§3) + graceful fallback chain (§4) are our
   fallbacks.
2. **Root-array constraint** (§2) is a real OpenAI/OpenRouter strict-mode rule —
   wrapping Ingredients/Recommendations in `{ items: [...] }` is required, not
   optional.
3. **Schema drift:** the Zod schemas and the hand-written interfaces in
   `product-v8.ts` are two definitions. Mitigations: the `coerce*` layer
   surfaces mismatches at runtime; schemas are reviewed against the interfaces
   during implementation. Full migration of the domain interfaces to
   `z.infer` is a larger refactor left for later.

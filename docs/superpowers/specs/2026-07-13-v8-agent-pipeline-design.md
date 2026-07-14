# v8 Agent Pipeline & Match-Score Engine — Design Spec

**Date:** 2026-07-13
**Phase:** 2 (follows `2026-07-13-v8-product-page-integration-design.md`)
**Status:** For review

## 1. Goal

Replace the existing single-agent (BlockAGI loop → v1 `ProductReport`) research
path with a **7-agent specialized pipeline** that assembles a v8
`ProductDocument` (provenance-bearing, product-centric), and add a
**personalized match-score engine** computed per-user at view time. The v8
page (built in Phase 1) already renders a v8 document and a `MatchScore`; this
phase wires the production research + scoring behind those seams.

User-locked decisions (from clarifying questions):
- **A1 — specialized dependency-orchestrated agents** (not shared-loop).
- **Synchronous in the status route** (raise `maxDuration`).
- **v8-only** — remove the v1 research entry points (`runAgentResearch`,
  `runProductIntel`, `AGENT_RESEARCH_ENABLED`, `persistReport`). Keep the v1
  *display* path for already-researched legacy products.

## 2. Inputs / artifacts

- `research-prompts/00-shared-system-prompt.md` — system prompt every agent
  receives (provenance non-negotiable, confidence rubric, raw values, JSON-only).
- `research-prompts/01..07-*.md` — the 7 domain briefs (target interface,
  input, source hierarchy, field rules, edge cases).
- `src/lib/product-v8.ts` — the v8 types + `getV8Document`/`upsertV8Document`/
  `getMatchScore` (currently demo-seeded). `getMatchScore` body is replaced.
- Existing infra reused: `src/lib/agent/llm.ts` (`chatWithRetry`, `parseLlmJson`),
  `src/lib/brave.ts` (`braveSearch`, `fetchPageText`), `src/lib/openrouter.ts`,
  `src/lib/agent/db.ts` (progress writes), `slugifyReport` from
  `src/lib/productIntel.ts`.

## 3. Architecture

### 3.1 Dependency DAG

```
bootstrap (ingest: identity + raw INCI w/ concentrations + image)   [1 LLM]
   ├─ 01 Ingredients      → Ingredient[]            [LLM]   ┐ parallel
   └─ 05 Pricing           → PricingBlock            [LLM]   ┘
        ├─ 02 Social Intel → SocialIntelligence      [LLM]   ┐ parallel (need 01)
        └─ 03 Benefit      → BenefitProfile          [LLM]   ┘
             ├─ 04 Personas        → Persona[]        [pure TS] (need 01+05)
             └─ 06 Recommendations→ Recommendation[] [LLM]   (need 01+05, neutral profile)
→ assemble ProductDocument → persistV8Report → finalizeAgentRun
```

`07 Match Score` is **not** in the pipeline — it is per-user and computed at
view time (§3.5).

### 3.2 Bootstrap (ingest) step

Not a briefed agent — a research helper `bootstrapProduct(lookup)`:
1. `braveSearch` by identifier; if `type==="url"`, `fetchPageText` the URL
   directly (reuse `pickContextPages`/`pickProductImage` logic from
   `productIntel.ts`).
2. One LLM call (system = shared `00` prompt; user = "extract identity + raw
   INCI list with declared concentrations + tagline + category + packshot image
   URL") → JSON `{ brand, name, size, sku, category, tagline, imageUrl,
   inciList: [{inciName, concentration?: number|null}] }`.
3. Returns that object; feeds agent 01. Also provides identity for the anchor
   `product` row (`slug` via `slugifyReport`-equivalent on the resolved name).

If INCI cannot be resolved, the pipeline still proceeds — agent 01 falls back
to researching ingredients from search (its brief permits it; the INCI list is
the preferred input, not strictly required). A `source.notes` flag records the
gap.

### 3.3 Per-LLM-agent shape — `runAgentSlice`

A single reusable function for agents 01, 02, 03, 05, 06:

```ts
runAgentSlice({
  role,          // "ingredients" | "social" | "benefit" | "pricing" | "recommendations"
  brief,         // the brief text (v8-prompts.ts constant)
  input,         // structured JSON the brief expects (product/ingredients/etc.)
  onProgress,    // phase + log + resource callbacks → agent_logs/resources
  searches?,     // optional seeded queries derived from the brief's source hierarchy
}): Promise<unknown>   // the parsed JSON slice (typed at call site)
```

Internally:
1. **Targeted research** — 2–4 `braveSearch` calls (queries derived from the
   brief's source hierarchy + the product identity) + `fetchPageText` on the
   top 3–5 results. URLs added/visited are reported via `onProgress` so they
   land in `agent_resources` (reuses the resource-pool write path).
2. **Synthesis call** — `chatWithRetry({ system: SHARED_SYSTEM_PROMPT, user:
   brief + "\n## INPUT\n" + JSON.stringify(input) + "\n## RESEARCH CONTEXT\n"
   + contextBlock, json: true, temperature: 0.2 })`.
3. **Parse** — `parseLlmJson` (JSON.parse + regex fallback). Type-narrow at the
   call site (e.g. `as Ingredient[]`).

Each slice carries its own `Source` objects inline (the briefs mandate per-fact
provenance), so no separate source-backfill step is needed (unlike v1).

### 3.4 Deterministic agents (pure TS)

**04 Personas — `computePersonas(ingredients, pricing): Persona[]`**
Implements brief 04's explicit formulas: hype-skeptic (50 +8/verified +5/mixed
−5/claimed +3 if ≥4 actives, cap 99), high-roi (50 +6/L3-L4 +4 encapsulated
±price-deviation, cap 99), purist (50 +8 encapsulation +5 pH-band +5
fragrance-free −8 fragrance-allergen −5 filler, cap 99), time-poor (50 +8/concern
max +32 −10 layering-conflict, cap 99). `description` is templated from the
actual ingredient signals (e.g. "3 verified actives at efficacious dose;
encapsulated retinol signals formulation rigor."). `tags` and `avatar` are the
fixed per-persona values. `source.notes` records the arithmetic.

Persona ids follow brief 04: `hype-skeptic`, `high-roi`, `purist`, `time-poor`.
(The Phase-1 demo seed used longer ids — `buildDemoDocument` is updated to
match, minor.)

**07 Match Score — `computeMatchScore(doc, profile): MatchScore`**
Implements brief 07's 4-subscore weighted sum (quality 30 / type-fit 25 /
concerns 25 / tolerance 20), retinol-rosacea cap at 17, allergy-match cap at 40,
empty-profile → 50. `methodology` templated per the brief's spec string.
`profileSnapshot` frozen from the parsed `profiles` row. Pure TS, no LLM.

### 3.5 Personalized recommendations at view time (agent 06)

The v8 document stores **neutral** recommendations (computed during the
pipeline with an empty profile — retinol→SPF, barrier→cleanser are
product-derivable, so they remain sensible). When a logged-in user with a
profile views the product:

1. The page (SSR) renders the neutral recs immediately from the v8 doc.
2. A client island `PersonalizedRecommendations` checks the `user_recs` cache.
   If a `done` row exists → the SSR already rendered personalized recs (swap
   happens server-side, no flicker on repeat visits).
3. If no cached row → the island fires `GET /api/recommendations/[productId]`
   on mount. That route claims the (product,user) job atomically (mirrors the
   lookup status claim pattern), runs the personalized 06 LLM call
   synchronously (`maxDuration` ~120), stores the result in `user_recs`, and
   returns it. The client swaps the personalized recs in when the fetch
   resolves.
4. No profile → neutral recs only (no fetch, no swap).

This is "background" from the page-render perspective: SSR is non-blocking, the
personalized search + storage happens in a separate route after first paint,
and the swap is client-side. The route reuses the same atomic-claim guard as
the status route to prevent double-runs.

### 3.6 Match score at view time

`getMatchScore(productId, userId)` (in `product-v8.ts`) is rewritten:
1. If `userId == null` → return `null` (panel renders the "complete your
   profile" state).
2. Load the user's `profiles` row. If no row / all fields empty → return `null`
   (deviates from brief 07's empty-profile=50, for better UX — the panel's
   "coming soon" state already handles this).
3. Load the v8 doc (`getV8Document`). If no doc → `null`.
4. Check `match_scores` cache (by product_id+user_id); if present and
   `computedAt` within `MATCH_SCORE_TTL_HOURS` (env, default 168 = 7 days) →
   return cached.
5. Else `computeMatchScore(doc, profile)`, upsert into `match_scores`, return.

The Phase-1 demo seed (`getDemoMatchScore`) is removed — real computation
replaces it. The Lumenis demo product's `personas`/`recommendations` etc. remain
seeded by `seedDemoProduct`; only its match score becomes computed (when a
logged-in user with a profile views it).

### 3.7 Orchestration — `runV8Pipeline`

```ts
runV8Pipeline({ identifier, type, lookupId, runId, onProgress }): Promise<{
  productId: number; slug: string; imageUrl: string | null;
  narrative: string; // short markdown summary for AgentProcess
}>
```

Steps: bootstrap → (01 ‖ 05) → (02 ‖ 03) → (04-fn ‖ 06) → assemble
`ProductDocument` (identity from bootstrap, slices from agents, `lastUpdated`
now) → `persistV8Report` → `finalizeAgentRun(runId, productId, narrative)`.

`onProgress` emits the current agent as the step (`updateAgentRunStatus(runId,
agentName, agentIndex)`) + per-agent logs/resources. `agent_runs.agent_role=
"v8-pipeline"`, `iteration_count=7` so the loading UI's `round`/`totalRounds`
progress bar works unchanged.

### 3.8 Persistence

**`persistV8Report(doc, slug, identifier, type, lookupId, imageUrl): number`**
(in `mapper.ts`, replacing `persistReport`):
- Transaction: upsert anchor `product` row by `slug` (identity cols only:
  `product_name`, `sku_code`, `barcode`, `slug`, `image_url`, `identifier`,
  `identifier_type`, `brand`, `variant`, `size`, `category`, `created_at`,
  `last_queried_at`). Does **not** write v1 child tables (`ingredients`/
  `social`/`pricing`/`product_sources`) — the v8 document is the source of
  truth; legacy display reads those tables only for pre-existing v1 products.
- `upsertV8Document(productId, doc)`.
- Mark `lookups` done (`status='done'`, `product_id`, `finished_at`).
- Return `productId`.

## 4. DB changes

### 4.1 New table — `match_scores`

```sql
CREATE TABLE IF NOT EXISTS match_scores (
  product_id       INTEGER NOT NULL REFERENCES product(id) ON DELETE CASCADE,
  user_id          INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  score            INTEGER NOT NULL,
  breakdown_json   TEXT NOT NULL,
  methodology      TEXT NOT NULL,
  profile_snapshot_json TEXT NOT NULL,
  computed_at      TEXT NOT NULL,
  PRIMARY KEY (product_id, user_id)
);
```

Migration in `src/lib/db.ts` (`migrateMatchScoresTable`) — idempotent
`CREATE TABLE IF NOT EXISTS`.

### 4.2 New table — `user_recs`

```sql
CREATE TABLE IF NOT EXISTS user_recs (
  product_id        INTEGER NOT NULL REFERENCES product(id) ON DELETE CASCADE,
  user_id           INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  recommendations_json TEXT NOT NULL,   -- serialized Recommendation[]
  status            TEXT NOT NULL,      -- 'pending'|'done'|'error'
  error             TEXT,
  computed_at       TEXT NOT NULL,
  PRIMARY KEY (product_id, user_id)
);
```

Migration in `src/lib/db.ts` (`migrateUserRecsTable`) — idempotent
`CREATE TABLE IF NOT EXISTS`. Written by the `/api/recommendations/[productId]`
route; read by the SSR product page + the `PersonalizedRecommendations` island.

### 4.3 `agent_runs` — no schema change

The existing `current_step` column carries the current agent name
(`"bootstrap"`/`"ingredients"`/`"pricing"`/…), and `current_round` carries the
agent index (1–7). `iteration_count` is set to 7 (the agent count) so the
loading UI's `round`/`totalRounds` progress bar works unchanged. No new column
needed — avoids an ALTER migration.

### 4.4 `product_documents` — unchanged

Already created in Phase 1; `upsertV8Document` is the write target.

## 5. Wiring changes

### 5.1 Status route (`src/app/api/lookup/[id]/status/route.ts`)

- `maxDuration` 300 → **600**.
- Remove `useAgent`/`AGENT_RESEARCH_ENABLED` branch + v1 fallback. The claimed
  path always runs `runV8Pipeline`.
- Replace `createAgentRun(…, agentRole, iterationCount)` with
  `createAgentRun(lookupId, "v8-pipeline", 7)`; set initial objectives to the
  7 agent names (replaces `deriveObjectives`).
- `await runV8Pipeline({...})` → `persistV8Report` is called *inside* the
  pipeline (so the transaction can roll back on failure); the route receives
  `{ productId, slug, imageUrl, narrative }` and calls `finalizeAgentRun`.
- onProgress callback unchanged in shape (writes via `addAgentLog`,
  `updateAgentRunStatus`, `setAgentObjectives`, `addAgentResource`,
  `markResourceVisited`).
- Error path: `failAgentRun` + friendly error (unchanged).

### 5.2 New files

- `src/lib/agent/v8-prompts.ts` — `SHARED_SYSTEM_PROMPT` +
  `BRIEF_INGREDIENTS`/`SOCIAL`/`BENEFIT`/`PERSONAS`/`PRICING`/
  `RECOMMENDATIONS`/`MATCH_SCORE` as TS string literals (transcribed from
  `research-prompts/*.md`).
- `src/lib/agent/v8Pipeline.ts` — `runV8Pipeline` + `bootstrapProduct` +
  `runAgentSlice` + `slugifyReport` (moved) + `pickContextPages`/
  `pickProductImage` (moved from `productIntel.ts`).
- `src/lib/agent/personas.ts` — `computePersonas` (pure fn).
- `src/lib/agent/matchScore.ts` — `computeMatchScore` + profile parsing
  (`parseProfile(row): ProfileSnapshot`) + `getMatchScore` cache logic
  (re-exported from `product-v8.ts` or `product-v8.ts` imports it).
- `src/lib/agent/mapper.ts`-side: `persistV8Report` added to `mapper.ts`
  (replacing `persistReport`).
- `src/lib/agent/userRecs.ts` — `getUserRecs(productId, userId)` /
  `upsertUserRecs(productId, userId, recs)` / `claimUserRecs(productId, userId)`
  (atomic claim helper, mirrors the lookup status pattern).
- `src/lib/agent/recommendations.ts` — `runRecommendationsAgent(doc, profile)`
  — the personalized 06 LLM call (reuses `runAgentSlice` with the
  recommendations brief + doc + profile input). Called by both the pipeline
  (neutral profile) and the background route.
- `src/app/api/recommendations/[productId]/route.ts` — `GET` handler: auth,
  load profile, atomic `claimUserRecs`, `runRecommendationsAgent` (sync,
  `maxDuration` 120), `upsertUserRecs`, return JSON. 404/401 guards. Mirrors
  the status route's claim guard.
- `src/components/product-v8/PersonalizedRecommendations.tsx` — `"use client"`
  island: on mount, if no SSR-provided personalized recs, fetch
  `/api/recommendations/[productId]`; render neutral recs (from props) until
  the fetch resolves, then swap in the personalized recs. No-op for anonymous /
  no-profile users (server passes a flag).

### 5.3 Removed (v8-only cleanup)

- `src/lib/agent/runAgentResearch.ts` — deleted.
- `src/lib/agent/agentLoop.ts` — deleted (A1 doesn't use the BlockAGI loop).
- `src/lib/agent/objectives.ts` — deleted (`deriveObjectives` unused; v8 sets
  agent names as objectives).
- `src/lib/agent/tools.ts` — deleted (LLM-tool-call wrappers unused; A1 uses
  `braveSearch`/`fetchPageText` directly in `runAgentSlice`).
- `src/lib/productIntel.ts`: `runProductIntel` + `SYSTEM_PROMPT` deleted;
  `slugifyReport` moved to `src/lib/agent/v8Pipeline.ts` (or kept in a slim
  `slug.ts`). `pickContextPages`/`pickProductImage` helpers move to
  `v8Pipeline.ts` (reused by bootstrap).
- `mapper.ts`: `persistReport` deleted.
- Status route: `AGENT_RESEARCH_ENABLED`/`AGENT_ROLE`/`AGENT_ITERATION_COUNT`
  env reads removed (replaced by fixed `"v8-pipeline"` + agent count 7).

### 5.4 Kept (display) — legacy v1

- `src/components/ProductDetails.tsx` + the v1 data loaders (ingredients/social/
  pricing/product_sources reads) stay — legacy products (e.g. `/product/1`)
  continue to render via the existing `else` branch in
  `src/app/product/[id]/page.tsx` (v8 doc absent → v1 path).
- v1 child tables (`ingredients`, `social`, `pricing`, `product_sources`) stay
  in the schema (read by legacy display; no new writes).

## 6. Agent-by-agent notes

| # | Agent | Type | Input | Output | Notes |
|---|---|---|---|---|---|
| 00 | Bootstrap | LLM (helper) | identifier | identity + INCI + image | Not briefed; `bootstrapProduct` |
| 01 | Ingredients | LLM | identity + INCI | `Ingredient[]` | Source hierarchy: clinical→glossary→expert→social (chatter only). L1–L4. |
| 02 | Social | LLM | product + 01 | `SocialIntelligence` | 3–8 themes (≥1 good +1 bad), 3 top posts w/ real `postUrl`. Empty→mentions 0. |
| 03 | Benefit | LLM | product + 01 | `BenefitProfile` | 5 fixed dims; verified (clinical) vs claimed (brand). Let gaps stand. |
| 04 | Personas | pure TS | 01 + 05 | `Persona[]` | Brief 04 formulas. 4 fixed personas. |
| 05 | Pricing | LLM | identity + size | `PricingBlock` | Retailer→DTC→aggregator. `bestPrice`=lowest in-stock. |
| 06 | Recommendations | LLM | 01 + 05 + profile | `Recommendation[3]` | Pipeline run uses neutral profile (default recs in v8 doc); personalized per-user run via the background route (§3.5). |
| 07 | Match Score | pure TS (view-time) | doc + profile | `MatchScore` | Brief 07 formulas. Per-user, cached. |

## 7. Edge cases & integrity

- **Bootstrap can't resolve INCI** → agent 01 researches ingredients from
  search; `source.notes` flags the gap. Pipeline does not abort.
- **An LLM slice fails to parse** → `parseLlmJson` fallback; if still failing,
  that slice is `[]`/`null` (its panel renders the "no data" state already
  built in Phase 1) and the run continues. The `agent_logs` record the failure.
- **Brave API missing** (`BRAVE_SEARCH_API_KEY` unset) → `braveSearch` returns
  `[]` (existing behavior); slices rely on whatever context the bootstrap
  fetched. Pipeline degrades but does not crash.
- **No profile** → `getMatchScore` returns `null`; panel shows "complete your
  profile".
- **Allergy match** → `computeMatchScore` caps score at 40 and names the
  allergen in `methodology`.
- **Re-scan of an existing product** → `persistV8Report` upserts the anchor by
  slug + `upsertV8Document` overwrites the document (idempotent).

## 8. Forward compatibility

- `match_scores` table + `getMatchScore` cache seam supports a future
  LLM-assisted match-score agent without changing the page contract.
- `computePersonas`/`computeMatchScore` are isolated pure functions; their
  rules can be tuned without touching the pipeline.
- `runAgentSlice` is generic enough that a future agent 08 drops in as another
  DAG node.
- The v8 document remains the single product-scoped source of truth; per-user
  data stays in its own table (clean separation).

## 9. Open question

None remaining. Agent 06 personalization resolved (§3.5): neutral recs render
immediately, personalized recs computed in a background route and swapped in
client-side.

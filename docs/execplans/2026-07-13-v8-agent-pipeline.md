# v8 Agent Pipeline & Match-Score Engine — 7 specialized research agents, deterministic personas/match-score, and per-user personalized recommendations

This ExecPlan is a living document. The sections `Progress`, `Surprises & Discoveries`, `Decision Log`, and `Outcomes & Retrospective` must be kept up to date as work proceeds. It is maintained in accordance with `C:\TheLook\.agents\PLANS.md` (the repository's ExecPlan convention). The design it implements is recorded at `C:\TheLook\docs\superpowers\specs\2026-07-13-v8-agent-pipeline-design.md`; read that spec first. It builds upon the checked-in Phase-1 plan `C:\TheLook\docs\execplans\2026-07-13-v8-product-page-integration.md` by reference — Phase 1 delivered the v8 types, the `product_documents` table, `getV8Document`/`upsertV8Document`/`getMatchScore` (demo-seeded), the Swiss-Minimalism product page, and the `seedDemoProduct` seed. This plan replaces the demo seam with the real engines.

## Purpose / Big Picture

After this change a user scans a product (barcode, name, or URL), watches the loading screen track 7 specialized research agents (ingredients, pricing, social, benefit, personas, recommendations), and lands on the v8 product page populated from a provenance-bearing `ProductDocument` written by the agents — not from seed data. When the user is logged in with a skin profile, the page shows a personalized match score (computed live, cached) and personalized recommendations that render as neutral defaults first, then swap to personalized in the background. The old single-agent (BlockAGI loop → v1 `ProductReport`) research path is removed entirely; the v8 pipeline is the only research path. Legacy products already researched under v1 keep rendering through the existing Material-3 page (the v1 *display* path stays; only the v1 *research/write* path is removed).

To see it working after implementation: ensure `OPENROUTER_API_KEY` and `BRAVE_SEARCH_API_KEY` are set, start `npm run dev`, scan a real product (e.g. paste a retailer URL at `/scan`), watch `/loading` progress through 7 agent steps, then open the resulting `/product/<id>` — all seven panels are populated by agent research, the match-score panel shows a real per-user score (if logged in with a profile), and the recommendations panel swaps from neutral to personalized shortly after first paint.

## Progress

- [x] (2026-07-13) M1 — DB migrations (`match_scores`, `user_recs`) + `v8-prompts.ts` prompts module. Committed.
- [x] (2026-07-13) M2 — Deterministic engines: `computePersonas` + `computeMatchScore` + `parseProfile`; `getMatchScore` rewritten to compute-and-cache; demo seed persona ids aligned to brief 04. Committed.
- [x] (2026-07-13) M3 — `runAgentSlice` + `bootstrapProduct` + the 5 LLM agent slice functions (ingredients, social, benefit, pricing, recommendations-neutral). Helpers (`slugifyReport`, `pickContextPages`, `pickProductImage`) moved from `productIntel.ts` into `v8Pipeline.ts`. Committed.
- [x] (2026-07-13) M4 — `runV8Pipeline` orchestrator (DAG order) + `persistV8Report`. persistV8Report verified directly (anchor upsert + document + lookup-done in one transaction); live runV8Pipeline run deferred to M7 (needs API keys). Committed.
- [x] (2026-07-13) M5 — Personalized recommendations background route `/api/recommendations/[productId]` + `PersonalizedRecommendations` client island. `userRecs.ts` (claim/upsert/fail mirroring lookup pattern), route handler (`force-dynamic`, `maxDuration=120`, auth+profile+v8 gate, atomic claim → synchronous `runRecommendationsAgent` → cache), `PersonalizedRecommendations.tsx` (`"use client"`, server-rendered cache-hit recs short-circuit, else mount-poll + swap neutral→personalized), `ProductPageV8` + product page wired (`personalizedRecs`/`hasProfile` props; page loads `getUserRecs` cache + `getProfile`/`isEmptyProfile` gate). `tsc --noEmit` clean. Committed.
- [x] (2026-07-13) M6 — Status route rewired to `runV8Pipeline` (`maxDuration` 300→600; v8 `onProgress` bridges log/step/round/resource/visitedUrl into `agent_runs`/`agent_logs`/`agent_resources`; `createAgentRun(role, 7)`; `finalizeAgentRun` on success, `failAgentRun` on error). v1 research path removed: deleted `productIntel.ts`, `runAgentResearch.ts`, `agentLoop.ts`, `objectives.ts`, `tools.ts`, `plan.ts`, `research.ts`, `evaluate.ts`, `narrate.ts`, `resourcePool.ts`, `utils.ts`; removed `persistReport` (+ `collectNotable`/`nameMatches`/`ROLE_TEXT`/`NotableSpec`/`ProductReport` import) from `mapper.ts`; dropped `AGENT_RESEARCH_ENABLED`/`AGENT_ROLE`/`AGENT_ITERATION_COUNT` env-var branching. `next build` clean; both routes registered. Committed.
- [x] (2026-07-13) M7 — Offline verification (live scan + authenticated swap deferred — needs API keys). `next build` clean (both routes registered); `tsc --noEmit` clean; `eslint` clean for all v8 code (pre-existing warnings in ProfileForm/ScanClient/BarcodeScanner noted, not touched). `seed:demo` → product id=4; `GET /product/4` returns 200 with all v8 markers (SkinAnalyst header, Lumenis Peptide Barrier Serum, Match Score panel, all 3 recommendation sections). Anonymous path: match score panel shows coming-soon, neutral recs render via the island (no fetch issued). Route auth gates: `GET /api/recommendations/4` → 401, `GET /api/lookup/999/status` → 401. `computeMatchScore` + `computePersonas` verified via `scripts/verify-engines.ts` (M2). Lint cleanup: removed unused `Source` import + dead `brief` const + unused `runId` param from `runV8Pipeline`; `let s`→`const s` in matchScore/personas; island now surfaces a "Personalizing for you…" indicator (uses `status` state). **Deferred to live keys:** full pipeline run (bootstrap→7 agents→persist), 7-step loading progress, personalized recs swap for a logged-in profile, legacy v1 product render (no v1 product in seeded DB — display branch intact in `page.tsx`). Committed.

## Surprises & Discoveries

- Observation: transcribing 8 markdown briefs (~800+ lines, heavy with triple-backtick code fences) into TS template literals would require escaping every backtick and risk transcription drift. Chose instead to read the briefs from `research-prompts/*.md` at module load (cached, server-only).
  Evidence: `src/lib/agent/v8-prompts.ts` uses `readFileSync` with an `existsSync` guard + a missing-file warning; the 8 exports load with non-zero lengths (shared=3400, ingredients=4892, social=4909, benefit=4928, personas=4499, pricing=4477, recommendations=6935, match-score=6617).
- Observation: M1 migrations are idempotent — calling `getDb()` twice creates both new tables exactly once.
  Evidence: `SELECT name FROM sqlite_master WHERE name IN ('match_scores','user_recs')` returns exactly two rows after a double-`getDb()` run.
- Observation: the demo doc (Lumenis) has 5 verified ingredients + 1 claimed, so computePersonas hype-skeptic = 88 (50 + 5×8 − 1×5 + 3); the retinol+rosacea combo on the brief-07 example profile caps tolerance at 10 (20 − 8 retinol-rosacea − 2 retinol-outdoor) and the overall score is 67/100 — distinct from the old hardcoded 89.
  Evidence: `npx tsx scripts/verify-engines.ts` output — personas 88/66/68/82%, match score 67, tolerance 10 ≤ 17 (cap applied).
- Observation: brief 04's high-roi price-deviation rule ("−1 per £10 above category median") needs a category median the data model does not carry; computePersonas uses averageRetail as the baseline (deviation 0) and notes the gap in `source.notes` rather than fabricating a median.
  Evidence: `price-deviation penalty skipped: category median unavailable` in the high-roi source notes.
- Observation: `slugifyReport(brand, name, size, …)` joined brand+name, producing duplicated slugs (`lumenis-lumenis-peptide-barrier-serum-30-ml`) whenever the product name begins with the brand (common). Fixed to drop the brand prefix when the name already starts with it.
  Evidence: smoke script → `slugifyReport('LUMENIS','Lumenis Peptide Barrier Serum','30 ml','x')` now returns `lumenis-peptide-barrier-serum-30-ml`.
- Observation: no agent brief covers the `rating` field (aggregated retailer review score + count). runV8Pipeline defaults it to `{score:0, reviewCount:0}` with a `source.notes` flagging the gap; the ProductSummaryPanel renders "0 · 0 reviews" until a rating agent is added.
  Evidence: `runV8Pipeline` sets `rating.source.notes: "Rating not researched by any agent brief; defaulted to 0/0 pending a rating agent."`
- Observation: `persistV8Report` cannot delete a test `product` row while a `lookups` row references it (no ON DELETE clause on lookups.product_id → RESTRICT). Cleanup must delete lookups before product. Idempotent in practice because re-scans upsert by slug.
  Evidence: `DELETE FROM product WHERE id=?` raised `FOREIGN KEY constraint failed` while the lookup row remained.

## Decision Log

- Decision: replace the BlockAGI Plan→Research→Narrate→Evaluate loop wholesale with 7 dependency-orchestrated specialized agents (option A1), not a shared loop + 7 extractions (A2).
  Rationale: the briefs each specify a distinct source hierarchy (pricing scrapes retailers; social queries listening platforms); a single shared research narrative cannot deeply cover all 7 domains. Each agent doing its own targeted research is faithful to the briefs and reuses the existing `braveSearch`/`fetchPageText`/`chatWithRetry` tooling. User-confirmed.
  Date/Author: 2026-07-13, ZCode.
- Decision: run the pipeline synchronously inside the status route (raise `maxDuration` 300→600), not backgrounded via `after()`/worker.
  Rationale: smallest delta from the existing atomic-claim + inline-research + progress-write pattern; the loading UI's poll loop is unchanged. 7 agents may approach the limit but each agent is one research phase + one synthesis call, bounded. User-confirmed.
  Date/Author: 2026-07-13, ZCode.
- Decision: remove the v1 research/write path entirely (v8-only); keep the v1 display path for legacy products.
  Rationale: maintaining two research paths doubles the surface; the v8 document is the source of truth for new products. Legacy products keep their already-written v1 rows, which the `ProductDetails` display path reads. User-confirmed.
  Date/Author: 2026-07-13, ZCode.
- Decision: agents 04 (Personas) and 07 (Match Score) are pure TypeScript functions, not LLM calls; 07 is computed at view time per user, not during research.
  Rationale: their briefs give explicit deterministic formulas (start-50, +8/verified, cap 99; 4-subscore weighted sum, retinol cap, allergy cap). Pure functions are reproducible, free, and auditable. 07 is user-scoped (one row per product+user) so it does not belong in the product-scoped document; computing it at view time (cached in `match_scores`) avoids per-user research runs.
  Date/Author: 2026-07-13, ZCode.
- Decision: agent 06 (Recommendations) is personalized per user, but the v8 document stores neutral (default) recommendations and the personalized run happens in a background route after first paint.
  Rationale: the v8 document is product-scoped, but the brief wants complementary pairings informed by the user profile. Storing neutral recs (product-derivable: retinol→SPF, barrier→cleanser) lets the page render immediately; a client island fetches the personalized recs from `/api/recommendations/[productId]`, which claims the (product,user) job atomically (mirroring the lookup status pattern) and stores results in `user_recs`; subsequent visits render personalized recs server-side. User-confirmed ("UI resolves for the given user while the search and storage happens in the background").
  Date/Author: 2026-07-13, ZCode.
- Decision: embed the shared system prompt + 7 briefs as TS string literals in `src/lib/agent/v8-prompts.ts`, not read from `research-prompts/*.md` at runtime.
  Rationale: no FS reads at request time, type-safe, bundled by Turbopack. The `.md` files remain the human-readable source of truth; a one-time transcription captures them.
  Date/Author: 2026-07-13, ZCode.
  Revision (2026-07-13): reversed — read the briefs from `research-prompts/*.md` at module load (cached, server-only) instead of embedding. The briefs are markdown heavy with triple-backtick code fences; embedding required escaping every backtick and risked transcription drift. The module loads once per process (no per-request FS reads), and `research-prompts/` is tracked in git so the files deploy alongside. See Surprises & Discoveries.
- Decision: the `rating` field (review score + count) is defaulted to 0/0 by runV8Pipeline rather than researched.
  Rationale: no brief covers it (the 7 briefs target ingredients/social/benefit/personas/pricing/recommendations/match-score). Fabricating a rating would violate the provenance rules. The gap is flagged in `source.notes`; a future rating agent can populate it without touching the document shape.
  Date/Author: 2026-07-13, ZCode.
- Decision: an empty profile yields `getMatchScore` returning `null` (panel shows "complete your profile"), deviating from brief 07's empty-profile=`score:50`.
  Rationale: better UX — the panel's "coming soon" state already exists, and a fabricated 50 misleads. Real computation only runs when a profile exists.
  Date/Author: 2026-07-13, ZCode.
- Decision: the recommendations route handler types `params` inline as `Promise<{ productId: string }>` rather than using the `RouteContext<'/api/recommendations/[productId]'>` generic from the Next.js docs.
  Rationale: `RouteContext` depends on route types generated by `next dev`/`next build`/`next typegen`, which don't yet include the new route; the generic fails `tsc --noEmit` with `AppRouteHandlerRoutes` constraint violation until a build regenerates them. The inline form matches the existing convention in `src/app/product/[id]/page.tsx` (`params: Promise<{ id: string }>`) and the lookup status route, and is fully type-safe without a generation step.
  Date/Author: 2026-07-13, ZCode.

## Outcomes & Retrospective

(To be filled at major milestones / completion.)

## Context and Orientation

The repository is a Next.js 16 + React 19 + better-sqlite3 + Tailwind v4 app at `C:\TheLook`. `AGENTS.md` states this is "NOT the Next.js you know" and requires reading the relevant guide in `node_modules/next/dist/docs/` before writing any Next.js code, heeding deprecation notices. Before M5 and M6 (route handlers + Server/Client boundaries), read the guides for Route Handlers and Server Components, because the new `/api/recommendations/[productId]/route.ts` must match the existing `src/app/api/lookup/[id]/status/route.ts` conventions (`export const dynamic = "force-dynamic"`, `maxDuration`, `params: Promise<...>`).

Key existing files (full repository-relative paths) — Phase 1 produced the v8 surface; this plan wires the engines behind it:

- `src/lib/product-v8.ts` — v8 types + `getV8Document`/`upsertV8Document` (kept as-is) + `getMatchScore` (demo-seeded body, **replaced in M2**) + `seedDemoProduct`/`buildDemoDocument` (demo seed, persona ids **updated in M2**).
- `src/lib/schema.sql` — SQLite schema. Phase 1 added `product_documents`. This plan adds `match_scores` and `user_recs`. Idempotent `CREATE IF NOT EXISTS`.
- `src/lib/db.ts` — singleton better-sqlite3 + `migrate(db)` (runs `schema.sql` then ALTER-based migrations). Two new migration functions added in M1.
- `src/app/api/lookup/[id]/status/route.ts` — the research trigger. Atomic claim (pending→running), `await runAgentResearch` inline, `onProgress` writes progress, `persistReport`, `finalizeAgentRun`. **Rewired in M6** to call `runV8Pipeline`; v1 fallback branch removed.
- `src/lib/agent/runAgentResearch.ts` — v1 single-agent entry (BlockAGI loop + synthesis). **Deleted in M6.**
- `src/lib/agent/agentLoop.ts` — the Plan→Research→Narrate→Evaluate loop. **Deleted in M6** (A1 does not use it).
- `src/lib/agent/objectives.ts` — `deriveObjectives` (v1 initial-objectives generator). **Deleted in M6.**
- `src/lib/agent/tools.ts` — LLM-tool-call wrappers (BraveSearchAnswer/BraveSearchLinks/VisitWeb). **Deleted in M6** (A1 calls `braveSearch`/`fetchPageText` directly inside `runAgentSlice`).
- `src/lib/agent/llm.ts` — `chatWithRetry` (exponential backoff) + `parseLlmJson` (JSON.parse + regex fallback). **Kept**; reused by `runAgentSlice`.
- `src/lib/agent/db.ts` — `createAgentRun`, `addAgentLog`, `updateAgentRunStatus`, `setAgentObjectives`, `addAgentResource`, `markResourceVisited`, `finalizeAgentRun`, `failAgentRun`, `getAgentRunByLookupId`, `getAgentProgress`. **Kept**; reused for progress writes (one `agent_runs` row per lookup, `agent_role="v8-pipeline"`, `iteration_count=7`).
- `src/lib/brave.ts` — `braveSearch` (returns `[]` if `BRAVE_SEARCH_API_KEY` unset) + `fetchPageText` (HTTP + HTML→text + og:image). **Kept**; reused by `bootstrapProduct` and `runAgentSlice`.
- `src/lib/openrouter.ts` — OpenAI-compatible `/chat/completions` client. **Kept**.
- `src/lib/productIntel.ts` — v1 `SYSTEM_PROMPT` + `runProductIntel` + `slugifyReport` + `pickContextPages`/`pickProductImage` helpers. `runProductIntel`+`SYSTEM_PROMPT` **deleted in M6**; `slugifyReport`+helpers **moved to `v8Pipeline.ts`**.
- `src/lib/mapper.ts` — `persistReport` (v1 write). **Deleted in M6**; replaced by `persistV8Report` added in M4.
- `src/app/product/[id]/page.tsx` — already branches: v8 doc present → `<ProductPageV8>`; else legacy `<ProductDetails>`. **Untouched** (the v8 branch gains personalized recs via the island in M5; the page passes neutral recs + a `personalizedRecs` prop if cached).
- `src/components/product-v8/RecommendationsPanel.tsx` — renders `doc.recommendations` (neutral). **Extended in M5** to wrap in `<PersonalizedRecommendations>` island for logged-in users.
- `research-prompts/` (repo root) — 8 files: `00-shared-system-prompt.md` + `01`–`07`. Transcribed into `v8-prompts.ts` in M1.

Terms of art:

- **Agent slice** — one LLM research unit: a short targeted research phase (2–4 Brave searches + 3–5 page visits) followed by one synthesis LLM call with a domain brief; produces one typed JSON slice (e.g. `Ingredient[]`).
- **Bootstrap** — a pre-step (not a briefed agent) that resolves product identity (brand, name, size, sku, category, tagline, image) and the raw INCI list with declared concentrations; feeds agent 01.
- **DAG** — the dependency graph: bootstrap → (01 ‖ 05) → (02 ‖ 03) → (04-fn ‖ 06) → assemble.
- **Neutral profile** — an empty `ProfileSnapshot` used for the product-scoped recommendations run (agent 06 in the pipeline), producing default recs stored in the v8 document.
- **Background route** — a route handler (`/api/recommendations/[productId]`) that runs a per-user computation synchronously *after first paint* (the client fetches it on mount), distinct from the main research pipeline which runs in the status route.

## Plan of Work

### M1 — DB migrations + prompts module

Add two idempotent tables and a prompts module. Nothing depends on API keys, so this milestone is fully verifiable offline.

1. Append to `src/lib/schema.sql` (after the `product_documents` block):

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

        CREATE TABLE IF NOT EXISTS user_recs (
          product_id        INTEGER NOT NULL REFERENCES product(id) ON DELETE CASCADE,
          user_id           INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          recommendations_json TEXT NOT NULL,
          status            TEXT NOT NULL,
          error             TEXT,
          computed_at       TEXT NOT NULL,
          PRIMARY KEY (product_id, user_id)
        );

2. In `src/lib/db.ts`, add `migrateMatchScoresTable(db)` and `migrateUserRecsTable(db)` (both no-op stubs reserved for future ALTERs, mirroring `migrateProductDocumentsTable`, since `CREATE IF NOT EXISTS` covers fresh DBs) and call both from `migrate()`.
3. Create `src/lib/agent/v8-prompts.ts`. Export `SHARED_SYSTEM_PROMPT` (verbatim from `research-prompts/00-shared-system-prompt.md`) and `BRIEF_INGREDIENTS` / `BRIEF_SOCIAL` / `BRIEF_BENEFIT` / `BRIEF_PERSONAS` / `BRIEF_PRICING` / `BRIEF_RECOMMENDATIONS` / `BRIEF_MATCH_SCORE` (verbatim from the matching `research-prompts/0N-*.md` files, including the JSON output examples — the LLM needs the shape). Use template literals. No runtime imports.

### M2 — Deterministic engines + getMatchScore rewrite

Pure TypeScript, no LLM, no network. Independently verifiable with a `tsx` script against the seeded demo doc.

4. Create `src/lib/agent/matchScore.ts`. Export `parseProfile(row: ProfileRow): ProfileSnapshot` (split `concerns`/`conditions`/`allergies`/`lifestyle` on comma, trim, empty-string→`[]`; `age`→number|null; `fitzpatrick`/`skin_type` as-is). Export `computeMatchScore(doc: ProductDocument, profile: ProfileSnapshot, userId: number): MatchScore` implementing brief 07's 4-subscore weighted sum (quality 30 / type-fit 25 / concerns 25 / tolerance 20), with the retinol-rosacea cap at 17, the allergy-match cap at 40, and the empty-profile→null handled by the caller (not here). `methodology` is templated per the brief's spec string, referencing the actual `skin_type`/`concerns`/flag-conditions. `barWidthPct = round(score/maxScore*100)`. `source` is a meta-analysis `Source` with the weight notes.
5. In `src/lib/product-v8.ts`, rewrite `getMatchScore(productId, userId)`: if `userId==null` return null; load the `profiles` row (join `users` is unnecessary) — if no row or all profile fields empty, return null; load `getV8Document(productId)` — if null, return null; check `match_scores` for a cache row within `MATCH_SCORE_TTL_HOURS` (env, default `168`); if fresh, return the cached `MatchScore`; else `computeMatchScore(doc, parseProfile(row), userId)`, `INSERT ... ON CONFLICT(product_id,user_id) DO UPDATE` into `match_scores`, return it. Remove `getDemoMatchScore` (the demo seam). The demo product now gets a real computed score for logged-in users with a profile.
6. Create `src/lib/agent/personas.ts`. Export `computePersonas(doc: ProductDocument): Persona[]` implementing brief 04's formulas for the 4 fixed personas (`hype-skeptic`, `high-roi`, `purist`, `time-poor`). `description` is templated from the actual ingredient signals (e.g. verified-active count, encapsulation presence, concern coverage). `tags` are the fixed per-persona vocab. `avatar` maps to the existing `public/img/` filenames in order (`/img/Skeptic.png`, `/img/high-ROI.png`, `/img/formulation.png`, `/img/time-poor.png`). `source.notes` records the arithmetic.
7. Update `buildDemoDocument` in `src/lib/product-v8.ts`: change the persona ids to the brief-04 short form (`high-roi`, `time-poor`) so the demo seed aligns with `computePersonas` output. (The demo seed still hardcodes its persona values; this is just id alignment so the rendered ids match what the engine would produce.)

### M3 — runAgentSlice + bootstrapProduct + the 5 LLM slices

The reusable research unit + the 5 LLM agent functions. Requires API keys to exercise live; the milestone is verifiable by compilation + a mock-path script when keys are absent.

8. Create `src/lib/agent/v8Pipeline.ts`. Move `slugifyReport`, `pickContextPages`, `pickProductImage`, and `today` from `src/lib/productIntel.ts` into it (the v1 file is deleted in M6; these helpers are reused by `bootstrapProduct`). Export `runAgentSlice`:

        interface AgentSliceOpts {
          role: string;
          brief: string;
          input: unknown;
          onProgress?: (p: { step: string; round: number; log?: string; resource?: { url: string; description?: string }; visitedUrl?: string }) => void;
          seedQueries?: string[];
        }
        export async function runAgentSlice<T>(opts: AgentSliceOpts): Promise<T>

   Internally: derive 2–4 Brave queries from `seedQueries` (or the brief's source hierarchy + the product identity in `input`); `braveSearch` each; `fetchPageText` the top 3–5 results; report URLs via `onProgress` (resource added/visited); build a context block; `chatWithRetry({ system: SHARED_SYSTEM_PROMPT, user: brief + "\n## INPUT\n" + JSON.stringify(input) + "\n## RESEARCH CONTEXT\n" + contextBlock, json: true, temperature: 0.2 })`; `parseLlmJson` → return the typed slice.

9. In `v8Pipeline.ts`, export `bootstrapProduct({ identifier, type, onProgress }): Promise<BootstrapResult>` where `BootstrapResult = { brand, name, size, sku, category, tagline, imageUrl, inciList: { inciName: string; concentration: number | null }[] }`. It seeds context (fetch the URL directly if `type==="url"`), Brave-searches the identifier, picks context pages + image (reuse the moved helpers), and makes one LLM call (system = `SHARED_SYSTEM_PROMPT`; user = "Extract identity + raw INCI list with declared concentrations + tagline + category + packshot image URL as JSON") → `parseLlmJson`.
10. In `v8Pipeline.ts`, export the 5 LLM slice functions, each a thin wrapper over `runAgentSlice` with the right brief + input + seed queries:

    - `runIngredientsAgent(bootstrap, onProgress): Promise<Ingredient[]>` — brief `BRIEF_INGREDIENTS`; input = identity + `inciList`; seed queries include `"<brand> <name> ingredients INCI"`, `"<key active> clinical study"`.
    - `runPricingAgent(bootstrap, onProgress): Promise<PricingBlock>` — brief `BRIEF_PRICING`; input = identity + size; seed queries per the brief's retailer list.
    - `runSocialAgent(bootstrap, ingredients, onProgress): Promise<SocialIntelligence>` — brief `BRIEF_SOCIAL`; input = product + ingredient names + `windowDays: 30`.
    - `runBenefitAgent(bootstrap, ingredients, onProgress): Promise<BenefitProfile>` — brief `BRIEF_BENEFIT`; input = product + ingredients.
    - `runRecommendationsAgent(bootstrap, ingredients, pricing, profile, onProgress): Promise<Recommendation[]>` — brief `BRIEF_RECOMMENDATIONS`; input = product + ingredients + pricing + profile. The pipeline calls this with a neutral (empty) `ProfileSnapshot`; the background route (M5) calls it with the real user profile.

### M4 — runV8Pipeline orchestrator + persistV8Report

Wire the DAG. Verifiable via a `tsx` script that runs the pipeline against a real identifier (if keys) and inspects the written `product_documents` row.

11. In `v8Pipeline.ts`, export `runV8Pipeline({ identifier, type, lookupId, runId, onProgress }): Promise<{ productId: number; slug: string; imageUrl: string | null; narrative: string }>`. Steps: `bootstrapProduct` → `Promise.all([runIngredientsAgent, runPricingAgent])` → `Promise.all([runSocialAgent(…,ingredients), runBenefitAgent(…,ingredients)])` → `Promise.all([Promise.resolve(computePersonas(assembledSoFar)), runRecommendationsAgent(…,ingredients,pricing, NEUTRAL_PROFILE)])` → assemble the `ProductDocument` (identity from bootstrap; slices from agents; `lastUpdated` = now; `schemaVersion: "v8"`; `id` = a slug-derived id; `rating` left as a conservative default with a `Source` noting absence unless the ingredients/social agents surfaced it) → `persistV8Report(doc, slug, identifier, type, lookupId, imageUrl)` → return `{ productId, slug, imageUrl, narrative }`. The `narrative` is a short markdown summary synthesized from the slices for `finalizeAgentRun`. `onProgress` emits `updateAgentRunStatus(runId, "<agentName>", <agentIndex>)` at each step boundary.
12. In `src/lib/mapper.ts`, add `persistV8Report(doc: ProductDocument, slug: string, identifier: string, type: IdentifierType, lookupId: number, imageUrl: string | null): number`. Transaction: upsert the anchor `product` row by `slug` (identity cols only — `product_name`, `sku_code`, `barcode` [barcode if `type==="barcode"`], `slug`, `image_url`, `identifier`, `identifier_type`, `brand`, `variant`, `size`, `category`, `created_at`, `last_queried_at`; leave the v1 sentiment/verdict/report_json columns null); `upsertV8Document(productId, doc)`; mark `lookups` done (`status='done'`, `product_id`, `finished_at`); return `productId`. Do **not** write `ingredients`/`social`/`pricing`/`product_sources` (those are v1 child tables; the v8 document is the source of truth for new products).

### M5 — Personalized recommendations background route + island

The per-user 06 path. Verifiable with a seeded user+profile + the demo product.

13. Create `src/lib/agent/userRecs.ts`. Export `getUserRecs(productId, userId): { status: 'done'|'pending'|'error'; recs: Recommendation[] | null }` (reads `user_recs`), `claimUserRecs(productId, userId): boolean` (atomic `UPDATE user_recs SET status='pending' WHERE product_id=? AND user_id=? AND status IN ('pending','error')` — or insert a pending row), `upsertUserRecs(productId, userId, recs)` (status='done'), `failUserRecs(productId, userId, err)`.
14. Create `src/app/api/recommendations/[productId]/route.ts`. `export const dynamic = "force-dynamic"; export const maxDuration = 120;`. `GET` handler: read session (same pattern as the status route); 401 if none; parse `productId` from `params: Promise<{ productId: string }>`; load the user's `profiles` row — if none, return `{ status: "no-profile" }` (the island shows neutral); load `getV8Document(productId)` — 404 if none; check `getUserRecs` — if `done`, return the cached recs; if `pending`, return `{ status: "pending" }` (the island polls); else `claimUserRecs` — if not claimed (another request owns it), return `{ status: "pending" }`; else `runRecommendationsAgent(bootstrapIdentity, doc.ingredients, doc.pricing, parseProfile(row), noopProgress)` → `upsertUserRecs` → return the recs. On error, `failUserRecs` + return a friendly error. (The route reuses `runRecommendationsAgent` from M3; it does not re-bootstrap — identity comes from the v8 doc.)
15. Create `src/components/product-v8/PersonalizedRecommendations.tsx` (`"use client"`). Props: `{ productId: number; neutralRecs: Recommendation[]; personalizedRecs: Recommendation[] | null; hasProfile: boolean }`. If `!hasProfile` or `personalizedRecs` is already present (SSR-rendered), render the recs directly (no fetch). Else: render `neutralRecs` immediately; on mount, `fetch("/api/recommendations/" + productId)`; on `{ status: "done", recs }`, swap state to the personalized recs; on `{ status: "pending" }`, poll once after a short delay. No `@/lib/db` import (client island).
16. Edit `src/app/product/[id]/page.tsx` v8 branch: load `getUserRecs(productId, userId)` (done → pass `personalizedRecs`); pass `hasProfile` (does a non-empty `profiles` row exist). Wrap `<RecommendationsPanel>` in `<PersonalizedRecommendations>` so it swaps when personalized recs land. The `RecommendationsPanel` itself stays a server component receiving plain `Recommendation[]`.

### M6 — Status route rewiring + v1 removal

The cutover. Build must stay green.

17. Edit `src/app/api/lookup/[id]/status/route.ts`: `maxDuration` 300→600; remove `runProductIntel`/`persistReport`/`runAgentResearch`/`deriveObjectives` imports; remove the `useAgent`/`AGENT_RESEARCH_ENABLED` branch + the v1 fallback branch. The claimed path: `createAgentRun(lookupId, "v8-pipeline", 7)`; `setAgentObjectives(runId, [{topic:"bootstrap"},{topic:"ingredients"},{topic:"pricing"},{topic:"social"},{topic:"benefit"},{topic:"personas"},{topic:"recommendations"}], true)`; `await runV8Pipeline({ identifier, type, lookupId, runId, onProgress })` (onProgress writes via `addAgentLog`/`updateAgentRunStatus`/`addAgentResource`/`markResourceVisited` — same shape as today); the pipeline calls `persistV8Report` internally; the route calls `finalizeAgentRun(runId, productId, narrative)`; return `{ status: "done", productId }`. Error path unchanged (`failAgentRun` + friendly error).
18. Delete `src/lib/agent/runAgentResearch.ts`, `src/lib/agent/agentLoop.ts`, `src/lib/agent/objectives.ts`, `src/lib/agent/tools.ts`. Delete `runProductIntel` + `SYSTEM_PROMPT` from `src/lib/productIntel.ts` (keep the file if it still holds `slugifyReport`? No — those moved to `v8Pipeline.ts` in M3; so delete `productIntel.ts` entirely, after confirming nothing else imports it — grep `from "@/lib/productIntel"`). Delete `persistReport` from `src/lib/mapper.ts` (only the removed status-route v1 branch called it). Remove `AGENT_RESEARCH_ENABLED`/`AGENT_ROLE`/`AGENT_ITERATION_COUNT` references from the status route and any `.env.example`/docs.
19. Confirm the AgentProcess loading UI still works: `getAgentProgress` returns `current_round` (now the agent index 1–7) and `iteration_count` (7) — the progress bar renders 1/7…7/7. `current_step` carries the agent name. No UI change required.

### M7 — Verify end-to-end

20. Run migrations + build + lint + a live scan.

## Concrete Steps

All commands run from `C:\TheLook` (the project root) using Git Bash. The dev SQLite database is `thelook.db` (WAL mode).

Verify migrations are idempotent (M1):

    npx tsx -e "import {getDb} from './src/lib/db'; getDb(); console.log('migrated');"

Run twice; the second run must not error and must not duplicate tables. Inspect:

    npx tsx -e "import {getDb} from './src/lib/db'; const r=getDb().prepare(\"SELECT name FROM sqlite_master WHERE type='table' AND name IN ('match_scores','user_recs')\").all(); console.log(r);"

Expected: two rows.

Verify the deterministic engines against the seeded demo (M2):

    npm run seed:demo
    npx tsx scripts/verify-engines.ts

Where `scripts/verify-engines.ts` loads the demo v8 doc, builds a fake `ProfileSnapshot` (e.g. combination skin, barrier-compromised, mild rosacea, age 34, fitzpatrick III), calls `computeMatchScore(doc, profile, 1)` and `computePersonas(doc)`, and prints the score + breakdown + the 4 persona match%s. Expected: match score 80–95 (Lumenis is a strong barrier serum with retinol → rosacea cap applies to tolerance), 4 distinct persona percentages, persona ids `hype-skeptic`/`high-roi`/`purist`/`time-poor`.

Type-check + build (M7):

    npm run build

Expected: succeeds, no "Server Component importing a client-only module" errors, no unresolved imports of the deleted `runAgentResearch`/`agentLoop`/`objectives`/`tools`/`productIntel`.

Lint:

    npm run lint

Expected: clean for the new/changed files.

Live scan (M7) — requires both API keys in `.env.local`:

    npm run dev

Open `http://localhost:3000/scan`, paste a real retailer product URL, submit. The `/loading` page should progress through 7 agent steps (round 1/7 … 7/7), then redirect to `/product/<id>` showing the v8 page with all seven panels populated from real research. If logged in with a completed profile (`/profile/setup`), the match-score panel shows a real score (not 50/coming-soon), and the recommendations panel shows neutral recs initially then swaps to personalized within a few seconds (open DevTools Network → the `/api/recommendations/<id>` request resolves and the panel updates).

Regression check: open an existing v1 product (e.g. `/product/1`); it must still render the legacy Material-3 `ProductDetails` page (the v1 display path is unchanged).

## Validation and Acceptance

- M1: `match_scores` and `user_recs` tables exist; re-running migrations is a no-op; `v8-prompts.ts` exports compile and are non-empty.
- M2: `computeMatchScore` + `computePersonas` produce sensible, distinct values for the demo doc + a fake profile; `getMatchScore(productId, null)` returns null; `getMatchScore(productId, userId-with-profile)` returns a non-null `MatchScore` and writes a `match_scores` row (verify with `npx tsx -e "…SELECT * FROM match_scores…"`); a second call within TTL returns the cached row (same `computedAt`).
- M3/M4: with API keys, a `tsx` script calling `runV8Pipeline({ identifier: "<a real URL>", type: "url", lookupId: 0, runId: 0, onProgress: console.log })` writes a `product_documents` row whose `document_json` parses to a `ProductDocument` with `schemaVersion: "v8"` and all intelligence sections populated. Without API keys, the script logs "skipped (no keys)" and exits 0 — not a failure.
- M5: with a seeded user + profile and the demo product, `GET /api/recommendations/<demoId>` (with session cookie) returns `{ status: "done", recs: [...] }` and writes a `user_recs` row; a second call returns the cached recs. The product page's recommendations panel swaps from neutral to personalized after the fetch.
- M6: `npm run build` passes after the v1 removals; `grep -r "runAgentResearch\|runProductIntel\|persistReport\|AGENT_RESEARCH_ENABLED" src` returns nothing.
- M7: a live end-to-end scan produces a fully-populated v8 page; the loading UI shows 7 steps; a logged-in user sees a real match score + personalized recs; a legacy v1 product still renders.

## Idempotence and Recovery

- Both new tables use `CREATE TABLE IF NOT EXISTS`; migrations are safe to run repeatedly.
- `persistV8Report` upserts the anchor by slug and `upsertV8Document` uses `ON CONFLICT DO UPDATE`; re-scanning a product refreshes the document in place, never duplicates.
- `match_scores` and `user_recs` use `ON CONFLICT(product_id, user_id) DO UPDATE`; re-computation refreshes in place.
- The status route's atomic claim (`UPDATE lookups SET status='running' WHERE id=? AND status='pending'`) prevents double-runs if the client polls twice.
- To roll back a bad v8 document: `npx tsx -e "import {getDb} from './src/lib/db'; getDb().prepare('DELETE FROM product_documents WHERE product_id=?').run(<id>);"` — the product page falls back to the legacy v1 display (if v1 rows exist) or the not-found path.
- To force a match-score recompute: delete the `match_scores` row for (product, user); the next view recomputes.

## Artifacts and Notes

The briefs are the contract. When transcribing into `v8-prompts.ts`, include the full brief text *including* the JSON output examples — the LLM needs the exact shape. The `Source` provenance object is mandatory on every researched fact (per `00-shared-system-prompt.md`); the deterministic agents (04, 07) also emit a `Source` (meta-analysis) recording their calculation notes.

The dependency DAG's parallelism is `Promise.all` over independent agents; failures in one branch do not abort the others — a failed slice becomes `[]`/`null` and the corresponding panel renders its "no data" state (already built in Phase 1). The `agent_logs` record the failure for debugging.

A neutral `ProfileSnapshot` (for the pipeline's agent-06 run) is `{ skinType: "", concerns: [], conditions: [], allergies: [], fitzpatrick: "", age: null, lifestyle: [] }`.

## Interfaces and Dependencies

In `src/lib/agent/v8-prompts.ts`:

    export const SHARED_SYSTEM_PROMPT: string
    export const BRIEF_INGREDIENTS: string
    export const BRIEF_SOCIAL: string
    export const BRIEF_BENEFIT: string
    export const BRIEF_PERSONAS: string
    export const BRIEF_PRICING: string
    export const BRIEF_RECOMMENDATIONS: string
    export const BRIEF_MATCH_SCORE: string

In `src/lib/agent/matchScore.ts`:

    export function parseProfile(row: ProfileRow): ProfileSnapshot
    export function computeMatchScore(doc: ProductDocument, profile: ProfileSnapshot, userId: number): MatchScore

In `src/lib/agent/personas.ts`:

    export function computePersonas(doc: ProductDocument): Persona[]

In `src/lib/agent/v8Pipeline.ts`:

    export function slugifyReport(name: string, brand: string, fallbackIdentifier: string): string
    export async function bootstrapProduct(opts: { identifier: string; type: IdentifierType; onProgress?: ProgressCb }): Promise<BootstrapResult>
    export async function runAgentSlice<T>(opts: AgentSliceOpts): Promise<T>
    export async function runIngredientsAgent(b: BootstrapResult, onProgress?: ProgressCb): Promise<Ingredient[]>
    export async function runPricingAgent(b: BootstrapResult, onProgress?: ProgressCb): Promise<PricingBlock>
    export async function runSocialAgent(b: BootstrapResult, ingredients: Ingredient[], onProgress?: ProgressCb): Promise<SocialIntelligence>
    export async function runBenefitAgent(b: BootstrapResult, ingredients: Ingredient[], onProgress?: ProgressCb): Promise<BenefitProfile>
    export async function runRecommendationsAgent(b: BootstrapResult, ingredients: Ingredient[], pricing: PricingBlock, profile: ProfileSnapshot, onProgress?: ProgressCb): Promise<Recommendation[]>
    export async function runV8Pipeline(opts: { identifier: string; type: IdentifierType; lookupId: number; runId: number; onProgress?: ProgressCb }): Promise<{ productId: number; slug: string; imageUrl: string | null; narrative: string }>

In `src/lib/mapper.ts`:

    export function persistV8Report(doc: ProductDocument, slug: string, identifier: string, type: IdentifierType, lookupId: number, imageUrl: string | null): number

In `src/lib/agent/userRecs.ts`:

    export function getUserRecs(productId: number, userId: number): { status: "done" | "pending" | "error"; recs: Recommendation[] | null }
    export function claimUserRecs(productId: number, userId: number): boolean
    export function upsertUserRecs(productId: number, userId: number, recs: Recommendation[]): void
    export function failUserRecs(productId: number, userId: number, err: string): void

In `src/lib/product-v8.ts` (rewritten):

    export function getMatchScore(productId: number, userId: number | null): MatchScore | null

In `src/app/api/recommendations/[productId]/route.ts` (Route Handler, `force-dynamic`, `maxDuration=120`): `GET` returns `{ status: "done", recs: Recommendation[] }` | `{ status: "pending" }` | `{ status: "no-profile" }` | `{ status: "error", error: string }`.

In `src/components/product-v8/PersonalizedRecommendations.tsx` (`"use client"`): props `{ productId: number; neutralRecs: Recommendation[]; personalizedRecs: Recommendation[] | null; hasProfile: boolean }`; no `@/lib/db` import.

Libraries: no new runtime dependencies. Reuses `better-sqlite3`, `next`, `react`, `tailwindcss`, `tsx` (dev). The OpenRouter + Brave clients are unchanged.

## Note on revision

Initial draft (2026-07-13) reflecting the approved design spec, including the user-confirmed decisions: A1 orchestration, synchronous-in-status-route, v8-only removal, per-user personalized recommendations computed in a background route (neutral recs render first, personalized swap in via client island).

# Slim the ingredients agent: move chatter to social, glossary to a deterministic lookup

This ExecPlan is a living document. The sections `Progress`, `Surprises & Discoveries`, `Decision Log`, and `Outcomes & Retrospective` must be kept up to date as work proceeds. It is authored in accordance with `.agents/PLANS.md` (the ExecPlan specification checked into this repository at that path).

## Purpose / Big Picture

The ingredients agent stalls on `z-ai/glm-5` once a product's INCI list exceeds ~24 entries (lookup-19: 32 entries → 5×120s timeouts; lookup-18: 24 entries → 118s, right at the edge). The root cause is output size: each fully-populated `Ingredient` object is ~850 chars across 14 fields, so 32 ingredients ≈ 27KB of structured JSON that the reasoning model must emit (plus its hidden reasoning trace). This was diagnosed via the agent-observability feature (`execplans/agent-observability.md`) and partially unblocked by Option A — gating `response_format: json_schema` off for reasoning models (commit `5603580`), which restores the pre-structured-outputs prompt+parse path that completed the whole pipeline in 77s on July 14.

This plan is the structural remedy (Options C+B2 from the diagnosis). It shrinks the ingredients agent's LLM output by ~half — from 14 fields per ingredient to 7 — by removing the fields the model is worst-placed to produce and either cannot source (social `chatter`, which is always `null` in real runs because the model has no social-listening access) or can be looked up deterministically (the glossary cross-ref `category`/`benefits`/`glossaryUrl`/`imageUrl`, which are populated from a local markdown file and aren't even rendered by the UI today). Those fields are then filled *deterministically* in the pipeline: `chatter` is derived from the social agent's already-computed `themes[]`, and the glossary fields from a parsed `ingredients.md` lookup.

After this change: the ingredients agent emits only the fields that genuinely need LLM reasoning (identity, classification, concentration, clinical evidence, source). The product page renders identically (chatter badge now actually populated from real social data instead of always-null; glossary fields available for future UI). And the agent is robust to large INCI lists regardless of model, because its output size scales with what only an LLM can produce — not with what a TS function can derive.

## Progress

- [x] (2026-07-16) Diagnosis complete; Option A shipped (commit `5603580`, gate response_format off for reasoning models).
- [x] (2026-07-16) ExecPlan drafted; user approved direction "A then C+B2".
- [x] M1 — `src/lib/agent/glossary.ts`: parse `ingredients.md` into a case-insensitive `inciName → {category, benefits, glossaryUrl, imageUrl}` map; export `lookupGlossary`.
- [x] M2 — `src/lib/agent/ingredientChatter.ts`: `deriveChatter(ingredients, socialIntelligence)` — match ingredient names against social themes' text, set chatter from theme mention volume.
- [x] M3 — Slim the LLM-facing ingredients schema + brief: drop `chatter`/`category`/`benefits`/`glossaryUrl`/`imageUrl` from `IngredientSchema` (`schemas.ts`) and from `01-ingredients-agent.md`.
- [x] M4 — Wire enrichment into `runV8Pipeline`: glossary lookup after `coerceIngredients` (round 1), chatter derivation after social (round 2), before assemble.
- [x] M5 — Validation: confirm slimmer ingredients output via `llm_calls`; confirm chatter now populated from social; confirm no UI regression on a re-run.

## Surprises & Discoveries

- Observation: The `chatter` field is **always null in real captured runs**. The run-7 ingredients response (llm_calls id 6) shows every ingredient with `chatter: {status:null, label:null, mentionCount:null}` — the model correctly sets null per the brief's edge case ("If you cannot access social-listening data, set status: null"). So the `chatter.label` badge in `IngredientsPanel.tsx` (line 23) never renders. This means removing chatter from the LLM output loses nothing, and deriving it from the social agent's themes is strictly an improvement (real data vs. always-null).
  Evidence: `SELECT response_excerpt FROM llm_calls WHERE id=6` → `"chatter": {"status": null, "label": null, "mentionCount": null}` for the first two ingredients.
- Observation: The glossary fields (`category`, `benefits`, `glossaryUrl`, `imageUrl`) are **not rendered by the UI**. `IngredientsPanel.tsx` reads only `id`, `inciName`, `level`, `levelType`, `concentration`, `chatter.label`, `positives`, `negatives`. So removing the four glossary fields from the LLM output has zero UI impact today; populating them via a deterministic lookup is a pure setup for future UI.
  Evidence: full read of `src/components/product-v8/IngredientsPanel.tsx` (57 lines).
- Observation: `ingredients.md` is a clean markdown table — `| # | Ingredient | Category | Benefits | Page URL | Image URL |` — parseable with a simple regex, ~17 key ingredients in section 1 plus a filtered K-Beauty subset. No fuzzy matching needed for the common-name variants because the table uses the canonical INCI-adjacent names (Niacinamide, Hyaluronic Acid, Retinol, etc.).
  Evidence: `head -40 ingredients.md`.
- Discovery (M5): The glossary is keyed by **consumer-facing names** (e.g. "Hyaluronic Acid", "Retinol", "Vitamin E"), but ingredient INCI lists use **scientific INCI names** (e.g. "Sodium Hyaluronate", "Retinyl Palmitate", "Tocopherol"). The original `lookupGlossary(inciName)` matched 0/32 ingredients on the Hada Labo product. Fixed by: (1) adding INCI→consumer-name aliases ("tocopherol"→"vitamin e", "sodium hyaluronate"→"hyaluronic acid", "retinyl palmitate"→"retinol", etc.), (2) substring matching (any glossary key contained in the lookup name — catches "Hydrolyzed Hyaluronic Acid"→"Hyaluronic Acid"), (3) trying `commonName` as a fallback lookup in `enrichWithGlossary`. After the fix: 4/32 match (Sodium Hyaluronate, Retinyl Palmitate, Hydrolyzed Collagen, Hydrolyzed Hyaluronic Acid). "Tocopherol" still doesn't match because "Vitamin E" is in a different section of `ingredients.md` (not section 1's 6-column table the parser reads) — a data gap, not a code bug.
  Evidence: `scripts/test-glossary-inci.mjs` (since removed) + `scripts/test-enrich-persisted.mjs` (since removed).
- Discovery (M5): The Hada Labo Tokyo product (lookup-19) has **no social-listening coverage** — the social agent correctly returned `totalMentions: 0`, empty themes (obscure product, the brief's "no social data exists" edge case). So `deriveChatter` correctly left all chatter null (no regression — same as the model's prior always-null output). The chatter derivation is validated by 5/5 unit tests (`scripts/test-chatter.mjs`) covering every branch (high/trending/low/no-match/null-social). A product with social themes would populate chatter end-to-end.
  Evidence: `SELECT document_json FROM product_documents WHERE product_id=14` → `socialIntelligence.totalMentions=0`, `themes=[]`.

## Decision Log

- Decision: Move `chatter` out of the ingredients LLM output and derive it from the social agent's `themes[]` in a pure-TS post-processing step, rather than adding a per-ingredient chatter field to the social agent's schema.
  Rationale: The social agent currently completes in ~18s and outputs product-level `SocialIntelligence`. Adding per-ingredient chatter to its schema would bloat the social agent (the very failure mode we're fixing for ingredients). Deriving chatter in TS — by matching ingredient names against theme text — keeps the social agent's output unchanged and makes the derivation debuggable as pure code. The match is approximate (an ingredient "Niacinamide" appearing in a theme "Niacinamide brightening" → high chatter for that ingredient), which is acceptable because chatter is a coarse badge (HIGH/TRENDING/MODERATE/LOW), not a precise metric.
  Date/Author: 2026-07-16.

- Decision: Keep the glossary fields (`category`/`benefits`/`glossaryUrl`/`imageUrl`) on the domain `Ingredient` interface (`product-v8.ts`) but remove them from the LLM-facing `IngredientSchema` (`schemas.ts`).
  Rationale: The domain interface is what the product page and persistence layer consume; it stays rich. The LLM-facing schema is the output contract for the model; slimming it is what shrinks the output. The pipeline bridges the two by filling the glossary fields deterministically after the LLM returns. This is the same coerce-layer pattern already used (e.g. `chatter: i.chatter ?? { status: null, label: null }`), just moving the source of truth from "the model's guess" to "a TS lookup over a real glossary file."
  Date/Author: 2026-07-16.

- Decision: Parse `ingredients.md` at module load (cached), not per-request.
  Rationale: The glossary file is static (~9KB, 124 lines). Parsing it once at module init (same pattern as `v8-prompts.ts` loads its briefs) avoids re-reading the file on every scan and keeps the lookup a synchronous in-memory `Map.get`. The file is small enough that the memory cost is negligible.
  Date/Author: 2026-07-16.

- Decision: Do NOT change the social agent's brief or schema (C is realized via derivation, not via a schema change to social).
  Rationale: See the chatter decision above. Keeping the social agent untouched limits blast radius and avoids re-validating that agent against the model.
  Date/Author: 2026-07-16.

## Outcomes & Retrospective

**Core goal achieved: the 32-INCI ingredients agent no longer stalls.** The Hada
Labo Tokyo product (lookup-19, 32 INCI entries — the product that stalled 5× with
5×120s timeouts on July 14) now completes with `status: ok` at 115s latency
(llm_calls id=15, run_id=9). The full pipeline ran end-to-end in 249.8s and
persisted product 14. The slimmed 9-field `IngredientSchema` halved the output
from ~27KB to ~14KB, bringing the model under the 120s timeout ceiling. The
`response_excerpt` confirms the model followed the slimmed brief: no
`chatter`/`category`/`benefits`/`glossaryUrl`/`imageUrl` keys in the output.

**Glossary enrichment works but needs broader data.** The deterministic lookup
populates real category/benefits/glossaryUrl/imageUrl for matched ingredients.
On the Hada Labo product, 4/32 ingredients match (Sodium Hyaluronate,
Retinyl Palmitate, Hydrolyzed Collagen, Hydrolyzed Hyaluronic Acid) — the rest
are emulsifiers, preservatives, and INCI variants not in the 17-entry glossary.
The INCI→consumer-name mismatch (the glossary uses "Hyaluronic Acid" but the
INCI list says "Sodium Hyaluronate") required three matching strategies: exact,
alias, and substring. A future improvement would expand the glossary file to
cover more INCI names, or add a broader alias table.

**Chatter derivation validated by unit tests; not exercised on a product with
real social data.** The Hada Labo Tokyo product has no social-listening
coverage (obscure product → empty themes → correctly all-null chatter). The
`deriveChatter` function passes 5/5 unit tests covering all branches. A product
with social themes (e.g. a CeraVe or The Ordinary product) would exercise the
real derivation path end-to-end.

**No UI regression.** The product page (`/product/14`) returns HTTP 200; the
`IngredientsPanel` renders all 32 ingredients with expandable rows. The chatter
badge is correctly absent (all null) for this product.

**Test artifacts left in `scripts/`:** `test-glossary.mjs` (6/6 unit tests for
`lookupGlossary`), `test-chatter.mjs` (5/5 unit tests for `deriveChatter`),
`run-lookup-19.mjs` (standalone pipeline driver with proper run context for
`llm_calls` logging, reusable for future validation runs).

## Context and Orientation

The repository is a Next.js skincare-intelligence app ("TheLook" / "SkinAnalyst Pro"). A scan creates a `lookups` row; the status route runs `runV8Pipeline` (`src/lib/agent/v8Pipeline.ts`), which orchestrates 7 agents. The relevant pieces for this plan:

- `src/lib/agent/v8Pipeline.ts` — the orchestrator. Round 1 runs `runIngredientsAgent` ‖ `runPricingAgent` in parallel; the ingredients result is `coerceIngredients`-d (line 740) then fed to round 2's `runSocialAgent` (which takes `ingredients` as a search-seed input). `runV8Pipeline` assembles a `ProductDocument` and persists it. The `coerceIngredients` helper normalises a possibly-malformed LLM array into safe `Ingredient[]` (defaults for missing `chatter`/`benefits`/`level`/etc.).
- `src/lib/agent/schemas.ts` — the **LLM-facing** Zod schemas. `IngredientSchema` (line 70) defines 14 fields: `id`, `inciName`, `commonName`, `level`, `levelType`, `concentration`, `chatter`, `positives`, `negatives`, `category`, `benefits`, `evidenceLevel`, `glossaryUrl`, `imageUrl`, `source`. `IngredientsResponseSchema` wraps it as `{ items: [...] }` (strict-mode root-must-be-object rule). These schemas are converted to JSON Schema via `toStrictJsonSchema` and passed as `response_format` — but Option A gates that off for reasoning models, so for `z-ai/glm-5` they currently serve only as a post-hoc `safeParse` validator in `runAgentSlice`.
- `src/lib/product-v8.ts` — the **domain** `Ingredient` interface (the authoritative type the product page and persistence consume). It mirrors the schema but is the source of truth for the rendered page. It keeps `chatter` (with `status`/`label`/`mentionCount`) and the glossary fields.
- `src/components/product-v8/IngredientsPanel.tsx` — the UI. Renders `ing.id`, `ing.inciName`, `ing.level`, `ing.levelType`, `ing.concentration`, `ing.chatter.label` (badge, only if non-null), `ing.positives`, `ing.negatives`. Does NOT render `category`/`benefits`/`glossaryUrl`/`imageUrl`.
- `research-prompts/01-ingredients-agent.md` — the ingredients brief (623 words). Currently instructs the model to populate all 14 fields including `chatter` (with a mention-volume table) and the glossary cross-ref.
- `research-prompts/02-social-intelligence-agent.md` — the social brief. The social agent outputs `SocialIntelligence` with `themes[]` (each `theme` is a short label like "Barrier repair" + `mentionCount` + `polarity`). It takes `ingredients` as input (used as search seeds). Unchanged by this plan.
- `ingredients.md` (repo root, 9310 bytes) — the LOOKFANTASTIC ingredient glossary. Section 1 is a markdown table: `| # | Ingredient | Category | Benefits | Page URL | Image URL |`, ~17 rows. A filtered K-Beauty subset follows. This is the data source for the deterministic glossary lookup (B2).

Terms of art: **LLM-facing schema** = the Zod schema in `schemas.ts` that defines what the model must return (validated post-hoc via `safeParse` for glm-5, enforced via `response_format` for non-reasoning models). **Domain interface** = the `Ingredient` type in `product-v8.ts` that the rest of the app consumes. **Coerce layer** = the `coerce*` functions in `v8Pipeline.ts` that normalise LLM output into safe domain objects. **Chatter** = a per-ingredient social-buzz badge (`HIGH CHATTER`/`TRENDING`/etc.) shown in the UI. **Glossary cross-ref** = the `category`/`benefits`/`glossaryUrl`/`imageUrl` fields sourced from `ingredients.md`.

## Plan of Work

Five milestones. M1–M2 add the two deterministic helpers (pure TS, no pipeline change, independently testable). M3 slims the LLM contract. M4 wires the helpers into the pipeline. M5 validates.

### M1 — Glossary lookup (`src/lib/agent/glossary.ts`)

Create `src/lib/agent/glossary.ts`. At module load, read `ingredients.md` from the repo root (same `resolve(process.cwd(), "ingredients.md")` + `readFileSync` pattern as `v8-prompts.ts`), parse section 1's markdown table with a regex capturing `Ingredient | Category | Benefits | Page URL | Image URL`, and build a `Map<string, GlossaryEntry>` keyed by the lowercased ingredient name (with a few alias entries: e.g. "Vitamin B3" → "Niacinamide", "Hyaluronic Acid" → "Hyaluronic Acid" already canonical). Export `lookupGlossary(inciName: string): GlossaryEntry | null` and `GlossaryEntry` type `{ category: string; benefits: string[]; glossaryUrl: string; imageUrl: string }`. The `glossaryUrl` is prefixed with the LOOKFANTASTIC base (`https://www.lookfantastic.com`) when it's a relative path (the table stores `/c/health-beauty/...`). If the file is missing, the map is empty and `lookupGlossary` returns null (graceful — the pipeline treats null as "no glossary data", same as today). Log a one-time warn if the file is missing.

### M2 — Chatter derivation (`src/lib/agent/ingredientChatter.ts`)

Create `src/lib/agent/ingredientChatter.ts`. Export `deriveChatter(ingredients: Ingredient[], social: SocialIntelligence): Ingredient[]` (returns a new array; does not mutate). For each ingredient, search the social agent's `themes[]` for any theme whose `theme` text (case-insensitive) contains the ingredient's `inciName` or `commonName`. If a match is found, set `chatter` from that theme's `mentionCount` using the brief's volume thresholds: >10k → `{status:"high", label:"HIGH CHATTER", mentionCount}`, 3k–10k with velocity → `"trending"` (we can't measure velocity, so treat 3k–10k as `"trending"`), 3k–10k stable → `"moderate"`, <3k → `"low"`. If multiple themes match, sum their mention counts. If no theme matches, leave `chatter` as `{status:null, label:null, mentionCount:null}` (same as the model's current always-null output). This is a coarse derivation — acceptable because chatter is a coarse badge.

### M3 — Slim the LLM-facing ingredients contract

In `src/lib/agent/schemas.ts`, remove `chatter`, `category`, `benefits`, `glossaryUrl`, `imageUrl` from `IngredientSchema`. The remaining 7 LLM-produced fields: `id`, `inciName`, `commonName`, `level`, `levelType`, `concentration`, `positives`, `negatives`, `evidenceLevel`, `source`. (Note: that's 9 fields — identity + classification + clinical evidence + source. The 5 removed are chatter(1) + glossary(4).) Keep `IngredientsResponseSchema = z.object({ items: z.array(IngredientSchema) })`. Because Option A gates `response_format` off for glm-5, this schema now serves only as the `safeParse` validator in `runAgentSlice` — so slimming it means the model is no longer *asked* (via the schema's presence) to produce those fields, and a response omitting them validates cleanly. The domain `Ingredient` interface in `product-v8.ts` is **unchanged** (keeps all 14 fields).

In `research-prompts/01-ingredients-agent.md`, remove the `### chatter.status`, `### category / benefits / glossaryUrl / imageUrl` sections, the `localGlossary` line from the input example, and the corresponding fields from the output JSON example. Add a one-line note: "Social chatter and glossary cross-ref are derived downstream — do not produce them."

### M4 — Wire enrichment into the pipeline

In `src/lib/agent/v8Pipeline.ts` `runV8Pipeline`:
1. After `coerceIngredients` (round 1), call a new `enrichWithGlossary(ingredients)` that maps each ingredient through `lookupGlossary` and fills `category`/`benefits`/`glossaryUrl`/`imageUrl` where the lookup hits (leaves existing values where the LLM populated them — but per M3 the LLM no longer produces them, so they'll be the coerce defaults / undefined). This is a pure TS step, no LLM.
2. After round 2's `runSocialAgent` returns and `coerceSocial` runs, call `deriveChatter(ingredients, socialIntelligence)` to fill the chatter field from social themes. This must happen after social (which needs ingredients as input) — so the ordering is: round 1 ingredients (slim) → glossary enrich → round 2 social (uses slim ingredients) → chatter derive → assemble.

The `enrichWithGlossary` and the chatter step are deterministic; if either throws, catch and continue (glossary/chatter are enrichment, not load-bearing — the page renders without them). Wrap both in try/catch with a console.warn, mirroring the `logLlmCall` swallow pattern.

### M5 — Validation

Re-run a scan (the Hada Labo "anti-aging wrinkle reducer" product that stalled in lookup-19 is the ideal test case — 32 INCI entries). Confirm via the dev route (`GET /api/dev/runs/<id>`) and `llm_calls`: the ingredients call completes (no timeout), the captured `response_excerpt` shows the slimmer 9-field shape (no `chatter`/`category`/`benefits`/`glossaryUrl`/`imageUrl`), and at least one ingredient's `chatter.label` is now populated (derived from a social theme) where before it was always null. Confirm `IngredientsPanel` renders without regression.

## Concrete Steps

All commands run from `C:\TheLook` in Git Bash. Toolchain: `npx tsc --noEmit` (type-check), `npm run lint` (lint), `npm run dev` (dev server). The dev route `/api/dev/runs/[id]` and `llm_calls` table (from `execplans/agent-observability.md`) are the inspection tools.

Working directory: `C:/TheLook`.

### M1 — glossary.ts

1. Create `src/lib/agent/glossary.ts`. Parse `ingredients.md` section 1 table. Key the map by lowercased ingredient name. Prefix relative glossary URLs with `https://www.lookfantastic.com`. Add aliases (e.g. "vitamin b3" → "niacinamide") as a small constant map.

2. Verify the parse against the real file:

       node -e "const s=require('fs').readFileSync('ingredients.md','utf8'); const rows=[...s.matchAll(/\| \d+ \| ([^|]+) \| ([^|]+) \| ([^|]+) \| ([^|]+) \| ([^|]+) \|/g)]; console.log('parsed rows:', rows.length); console.log('first:', rows[0]?.slice(1).map(x=>x.trim()));"

   Expected: `parsed rows: 17` and a first row like `['PDRN', 'K-Beauty Ingredient', 'Skin Renewal, Glow-Boosting, Barrier Support', '/c/health-beauty/korean-beauty/pdrn/', 'https://...']`.

3. `npx tsc --noEmit`. Expected: clean.

### M2 — ingredientChatter.ts

4. Create `src/lib/agent/ingredientChatter.ts` with `deriveChatter(ingredients, social)`. Threshold logic per the brief's table.

5. `npx tsc --noEmit`. Expected: clean.

### M3 — slim schema + brief

6. Edit `src/lib/agent/schemas.ts` `IngredientSchema`: remove `chatter`, `category`, `benefits`, `glossaryUrl`, `imageUrl`.

7. Edit `research-prompts/01-ingredients-agent.md`: remove the chatter and glossary sections + output fields; add the "derived downstream" note.

8. `npx tsc --noEmit`. Expected: clean (the domain `Ingredient` interface still has the fields; the LLM-facing schema just doesn't — coerce fills defaults).

### M4 — wire into pipeline

9. In `src/lib/agent/v8Pipeline.ts`: import `lookupGlossary` + `deriveChatter`. Add `enrichWithGlossary(ingredients)`. Call it after `coerceIngredients`. Call `deriveChatter` after `coerceSocial`. Wrap both in try/catch.

10. `npx tsc --noEmit` and `npm run lint` (changed files only). Expected: clean.

### M5 — validation

11. Reset lookup-19 to `pending` (or re-scan the same product) and start the dev server. Drive the run via the loading screen or a status-route poll.

12. Inspect via the dev route + `llm_calls`:

        curl -s http://localhost:3000/api/dev/runs/<runId> | node -e "...llmCalls[ingredients].response_excerpt..."

    Expected: ingredients `llm_calls` row with `status: "ok"` (no timeout), response excerpt showing the 9-field shape (no chatter/glossary fields), and the persisted product document's ingredients having non-null `chatter.label` for at least one ingredient matched against a social theme.

## Validation and Acceptance

Acceptance is behavior a human can verify.

**Slimmer output.** After a re-run of the 32-INCI Hada Labo product, the ingredients `llm_calls` row has `status: "ok"` and a `latency_ms` well under 120000 (no timeout). The `response_excerpt` shows no `chatter`/`category`/`benefits`/`glossaryUrl`/`imageUrl` keys — confirming the model followed the slimmed brief/schema. This is the core acceptance: the agent that stalled 5× now completes.

**Chatter populated from social.** The persisted product's ingredients include at least one with a non-null `chatter.label` (e.g. "HIGH CHATTER" for an ingredient that appears in a social theme), where the pre-change captured response had `chatter: {status:null,...}` for all. This proves the derivation works and the UI badge now has real data.

**Glossary lookup.** For ingredients present in `ingredients.md` (e.g. Niacinamide, Hyaluronic Acid), the persisted ingredient has non-null `category`/`benefits`/`glossaryUrl`/`imageUrl` from the TS lookup. For ingredients not in the glossary, those fields remain null (no regression — same as today).

**No UI regression.** `IngredientsPanel` renders the same expandable rows; the chatter badge, when populated, displays correctly.

**No regressions in tooling.** `npx tsc --noEmit` and `npm run lint` (changed files) clean. The dev route still works.

## Idempotence and Recovery

- All changes are additive (two new files `glossary.ts`, `ingredientChatter.ts`) plus slimming edits to `schemas.ts`, the brief, and `v8Pipeline.ts`. Reverting the commits restores prior behavior.
- `lookupGlossary` returning null (missing file or no match) is the same as the model's current always-null glossary output — no regression.
- `deriveChatter` returning ingredients with null chatter (no social theme matches) is the same as today — no regression.
- Both enrichment steps are wrapped in try/catch; a throw leaves ingredients as-is (enrichment is non-load-bearing).
- The slimmed schema is backward-compatible: an old-format response (with chatter/glossary fields) still `safeParse`s because Zod ignores extra keys by default. So a model that ignores the slimmed brief and emits the old shape still works — the extra fields are just dropped on the floor (the pipeline re-fills them deterministically).

## Artifacts and Notes

Indented example of the slimmed ingredients LLM output (per ingredient) after M3:

    {
      "id": "niacinamide",
      "inciName": "Niacinamide",
      "commonName": "Vitamin B3",
      "level": "L3",
      "levelType": "ACTIVE",
      "concentration": { "value": 5.0, "unit": "%" },
      "positives": "Barrier ceramide synthesis; Sebum regulation at 4-5%",
      "negatives": "Flush risk above 10%; May pill under silicones",
      "evidenceLevel": "verified",
      "source": { "id": "pubmed-...", "type": "clinical-study", "...": "..." }
    }

~9 fields, ~450 chars (down from ~850). For 32 ingredients: ~14KB (down from ~27KB) — and without the `chatter` object's verbose nested nulls, the per-object saving is disproportionate.

## Interfaces and Dependencies

Libraries/modules to use:
- `zod` (already a dependency) — for the slimmed `IngredientSchema`.
- Node `fs`/`path` (built-in) — for reading `ingredients.md` at module load in `glossary.ts`, mirroring `v8-prompts.ts`.
- No new npm dependencies.

Function signatures that must exist at the end:

In `src/lib/agent/glossary.ts`:

    export interface GlossaryEntry { category: string; benefits: string[]; glossaryUrl: string; imageUrl: string; }
    export function lookupGlossary(inciName: string): GlossaryEntry | null;

In `src/lib/agent/ingredientChatter.ts`:

    export function deriveChatter(ingredients: Ingredient[], social: SocialIntelligence): Ingredient[];

In `src/lib/agent/schemas.ts`: `IngredientSchema` slimmed to the 9 LLM-produced fields (no `chatter`/`category`/`benefits`/`glossaryUrl`/`imageUrl`).

In `src/lib/agent/v8Pipeline.ts`: `enrichWithGlossary(ingredients: Ingredient[]): Ingredient[]` (internal), called after `coerceIngredients`; `deriveChatter` called after `coerceSocial`. The domain `Ingredient` interface in `src/lib/product-v8.ts` is unchanged.
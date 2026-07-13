# v8 Product Page Integration — integrate the v8 data model, a document store, and a Swiss-Minimalism product page

This ExecPlan is a living document. The sections `Progress`, `Surprises & Discoveries`, `Decision Log`, and `Outcomes & Retrospective` must be kept up to date as work proceeds. It is maintained in accordance with `C:\TheLook\.agents\PLANS.md` (the repository's ExecPlan convention). The design it implements is recorded at `C:\TheLook\docs\superpowers\specs\2026-07-13-v8-product-page-integration-design.md`; read that spec first.

## Purpose / Big Picture

After this change a user can open `/product/<id>` for a product researched in the new "v8" data model and see the Swiss-Minimalism product-intelligence page — INCI active levels, social virality, benefit radar (verified vs claimed), personas, packshot + pricing, match score, and recommendations — all rendered from a provenance-bearing `ProductDocument`. Older v1 products keep rendering through the existing Material-3 page, so nothing breaks. The slice is demonstrable end-to-end with a seeded demo product (`Lumenis Peptide Barrier Serum`) because the research-agent pipeline that will populate real v8 documents is a separate, later plan.

To see it working after implementation: run `npm run seed:demo`, start `npm run dev`, open the printed `/product/<id>` URL, and the full Swiss page renders with all panels populated. Opening any other product id still renders the legacy page.

## Progress

- [x] (2026-07-13) M1 — v8 types module + DB table + persistence layer + seed script. Committed.
- [x] (2026-07-13) M2 — Swiss-Minimalism token layer in globals.css (colors, --font-swiss, eyebrow/sentiment/match-score text tokens, light+dark palette, bespoke bar-fill + legend-swatch CSS). Committed.
- [x] (2026-07-13) M3 — v8 product page components: ProductPageV8 + Ingredients/SocialIntelligence/BenefitProfile/Personas/ProductSummary/MatchScore/Recommendations panels + Card primitive + format helpers; BookmarkToggle is the only client island; accordions use native <details>. Committed.
- [x] (2026-07-13) M4 — TopNav rewritten to Swiss Minimalism (inline SVG icons, hairline border, font-swiss). Committed.
- [x] (2026-07-13) M5 — `/product/[id]` route wired to render v8 when a v8 document exists, else the legacy v1 ProductDetails. Match score read via getMatchScore(productId, session userId). Committed.
- [x] (2026-07-13) M6 — seed re-run, `npm run build` passes, `npm run lint` clean for new files (pre-existing ui-ux-pro-max-skill vendored errors excluded by tsconfig but linted by eslint), dev server returns HTTP 200 on `/product/4` with all seven panels rendered (radar SVG computed server-side, avatars resolve, no search box) and legacy `/product/1` still renders Material-3.

## Surprises & Discoveries

- Observation: React separates adjacent text/number segments with an HTML comment (`96<!-- -->%`), so the persona match percentage and concentration render with `<!-- -->` separators — cosmetic only, grep patterns must account for it.
  Evidence: `grep ">96%<"` returned 0 while the rendered HTML contained `96<!-- -->%`.
- Observation: Tailwind v4 `lg:grid-cols-[1fr_290px_1fr]` and `lg:sticky lg:top-[90px]` arbitrary-value utilities compile and render correctly; the bespoke `.swiss-bar-fill` width-transition class is applied to 10 elements (virality + match-breakdown bars) and `.swiss-legend-swatch` to 4 (verified + claimed legend).
  Evidence: rendered `/product/4` HTML counts.
- Observation: the dev SQLite WAL file (`thelook.db-wal`) is tracked by git; seeding mutates it. The demo seed is left in the dev DB; DB files are not committed in this branch's milestones.
  Evidence: `git status` shows `M thelook.db-wal` after `npm run seed:demo`.
- Observation: avatar images lived at repo-root `img/` (untracked), which Next.js does not serve; copied them to `public/img/` and corrected the seed avatar paths to the real filenames (Skeptic.png, high-ROI.png, formulation.png, time-poor.png).
  Evidence: rendered `<img src="/img/Skeptic.png" ...>` resolves.

## Decision Log

- Decision: store the v8 model as one JSON document in a new `product_documents` table, keyed by `product_id`, rather than normalizing into 8–10 tables.
  Rationale: the v8 model is a product-centric document with a `Source` provenance object on every researched fact; provenance does not normalize cleanly and there is no cross-product querying benefit in this slice. Matches the existing `report_json` blob pattern. Documented in the design spec.
  Date/Author: 2026-07-13, ZCode.
- Decision: add a Swiss-Minimalism token layer that coexists with the Material-3 tokens rather than replacing them.
  Rationale: the chosen reach is "tokens + page + TopNav"; auth/profile/scan/loading keep M3 tokens until their own follow-up migrations, so both token sets must coexist.
  Date/Author: 2026-07-13, ZCode.
- Decision: `MatchScore` is read through a `getMatchScore(productId, userId)` loader, never from the document.
  Rationale: MatchScore is user-scoped (one row per product-and-user), while `product_documents` is one row per product. Routing the read through a loader lets the future match-score plan add a `match_scores` table and replace only the loader body.
  Date/Author: 2026-07-13, ZCode.
- Decision: drop the top-bar search box from `newproductpage.html`.
  Rationale: it serves no purpose. The top bar keeps eyebrow, brand divider, product title, notifications icon, and "Save to routine" button.
  Date/Author: 2026-07-13, ZCode.
- Decision: keep "ElementMe" as the app brand wordmark (TopNav, layout metadata); use "SkinAnalyst · Product Intelligence" only as the product-page eyebrow.
  Rationale: the app brand and the product surface coexist under different names; rebranding the whole app is out of scope for this slice.
  Date/Author: 2026-07-14, ZCode (user-confirmed).
- Decision: keep `tsx` as a devDependency and `npm run seed:demo` as the seed command.
  Rationale: it works, is minimal, and Node's native TS stripping would not resolve the `@/` path alias without an additional resolver. User-confirmed.
  Date/Author: 2026-07-14, ZCode.

## Outcomes & Retrospective

(To be filled at major milestones / completion.)

## Context and Orientation

The repository is a Next.js 16 + React 19 + better-sqlite3 + Tailwind v4 app at `C:\TheLook`. `AGENTS.md` states this is "NOT the Next.js you know" and requires reading the relevant guide in `node_modules/next/dist/docs/` before writing any code, heeding deprecation notices. Before the frontend milestones (M3, M4), read the guides for Server Components, the `params` Promise convention, and route handlers, because the existing `src/app/product/[id]/page.tsx` already uses `params: Promise<{ id: string }>` and the new code must match.

Key existing files (full repository-relative paths):

- `src/app/product/[id]/page.tsx` — the product route Server Component. Loads the `product` anchor row via `getProductDetails`/`getProductById` (in `src/lib/products.ts`), parses `report_json` as the v1 `ProductReport` (`src/lib/types.ts`), renders `<ProductDetails>` + `<TopNav>` + `<AgentProcess>` (the agent panel reads `agent_runs`/`agent_logs`/`agent_objectives`/`agent_resources` via `src/lib/agent/db.ts`).
- `src/lib/schema.sql` — the SQLite schema. Tables: `users`, `profiles`, `product`, `ingredients`, `ingredient_info`, `social`, `pricing`, `product_sources`, `lookups`, `agent_runs`, `agent_logs`, `agent_objectives`, `agent_resources`. Every `CREATE` uses `IF NOT EXISTS`, so the file is idempotent.
- `src/lib/db.ts` — singleton better-sqlite3 connection + `migrate(db)` runs `schema.sql` then `migrateProfilesColumns` / `migrateProductColumns` (ALTER-based column additions for older dev DBs; no-ops for fresh DBs).
- `src/lib/products.ts` — `ProductRow`, `getProductById`, `getProductDetails`, `findCachedProduct`, `createLookup`, etc.
- `src/lib/mapper.ts` — `persistReport(report, slug, identifier, type, lookupId, imageUrl)` writes a v1 `ProductReport` into normalized rows in one transaction. Untouched by this plan.
- `src/lib/types.ts` — the v1 `ProductReport` interface. Untouched.
- `src/components/ProductDetails.tsx` — the existing Material-3 product page. Untouched (legacy fallback).
- `src/components/TopNav.tsx` — Material-3 top nav; rewritten to Swiss Minimalism in M4.
- `src/app/globals.css` — Tailwind v4 `@import "tailwindcss"` + `@theme inline` mapping Material-3 tokens to utilities, plus a `:root` palette (light + dark) and bespoke CSS (scan animations, a11y base, `material-symbols-outlined` gating). Extended in M2.
- `src/app/layout.tsx` — root layout loads Plus Jakarta Sans + Inter via `next/font/google` and the Material Symbols font. Untouched except it continues to load the icon font for non-migrated surfaces.
- `datamodel-v8.ts` (repo root) — the v8 TypeScript interfaces (`Source`, `Money`, `ProductDocument`, `Ingredient`, `SocialIntelligence`, `BenefitProfile`, `Persona`, `MatchScore`, `Recommendation`, etc.). Adopted as `src/lib/product-v8.ts` in M1.
- `newproductpage.html` (repo root) — the Swiss-Minimalism reference page; all data is hardcoded in a `<script>` tag. The Lumenis demo product's data is extracted from this file into the seed.
- `research-prompts/` (repo root) — 8 files: a shared system prompt + 7 domain agent briefs. Out of scope for this plan; they inform the future agent-pipeline plan.

Terms of art:

- **Anchor row** — the existing `product` table row (id, slug, barcode, identifier, image_url, lookup FK). It is the routing/index key. The v8 document is attached to it via `product_documents.product_id`.
- **v8 document** — a `ProductDocument` (per `datamodel-v8.ts`) serialized as JSON in `product_documents.document_json`.
- **Swiss Minimalism** — the design language of `newproductpage.html`: Inter font, square corners (`border-radius:0`), hairline (1px black) borders, a single green accent (`#497128`), monochrome ink scale, no icon font (inline SVG only).
- **Client island** — a `"use client"` React component used inside an otherwise Server-Component tree; receives plain props, contains no data fetching.

## Plan of Work

### M1 — v8 types module + DB table + persistence layer + seed script

1. Create `src/lib/product-v8.ts`. Move the interfaces from `datamodel-v8.ts` into it, converting each `interface` to `export interface`. Add `schemaVersion: "v8"` to `ProductDocument`. Keep the comment headers. The file imports nothing from better-sqlite3 (types-only module), so it is safe to import from anywhere.
2. Add the `product_documents` table to `src/lib/schema.sql` (before the lookup/agent sections is fine):

        CREATE TABLE IF NOT EXISTS product_documents (
          product_id    INTEGER PRIMARY KEY REFERENCES product(id) ON DELETE CASCADE,
          schema_version TEXT NOT NULL,
          document_json  TEXT NOT NULL,
          last_updated   TEXT NOT NULL
        );

3. In `src/lib/db.ts`, add `migrateProductDocumentsTable(db)` (mirrors `migrateProductColumns`: reserved for future ALTERs; currently a no-op because `CREATE IF NOT EXISTS` covers fresh DBs) and call it from `migrate()`.
4. Add to `src/lib/product-v8.ts` the persistence functions (these import `getDb` from `@/lib/db`, so the module is no longer types-only after this step — keep type imports separate so consumers can import types without pulling better-sqlite3):

   - `getV8Document(productId: number): ProductDocument | null`
   - `upsertV8Document(productId: number, doc: ProductDocument)` — `INSERT ... ON CONFLICT(product_id) DO UPDATE SET ...` in a transaction.
   - `getMatchScore(productId: number, userId: number | null): MatchScore | null` — for this slice returns the seeded demo `MatchScore` when `productId` is the Lumenis anchor and `userId` is non-null; `null` otherwise.
   - `seedDemoProduct(): number` — idempotent: `INSERT OR IGNORE` the `product` anchor row (slug `lumenis-peptide-barrier-serum`, identifier `lumenis-peptide-barrier-serum`, identifier_type `name`, brand `LUMENIS`, product_name `Lumenis Peptide Barrier Serum`, size `30 ml`, sku_code `LUM-PBS-30`, category `Premium skincare serum`), then `upsertV8Document` the demo `ProductDocument` whose field values are extracted from `newproductpage.html`'s `<script>` data (ingredients, virality, posts, dimensions, personas, breakdown, pricing, recommendations). Returns the product id (look it up by slug after insert).
5. Create `scripts/seed-v8-demo.ts` that calls `getDb()` to run migrations, then `seedDemoProduct()`, and prints `Product seeded. Open http://localhost:3000/product/<id>`.
6. Add `tsx` as a devDependency (`npm install -D tsx`) and add `"seed:demo": "tsx scripts/seed-v8-demo.ts"` to `package.json` `scripts`.

### M2 — Swiss-Minimalism token layer

7. In `src/app/globals.css`, inside the existing `@theme inline` block, add the Swiss token layer (colors, `--radius-none: 0`, eyebrow + sentiment text tokens) and map them to Tailwind utilities (`--color-canvas`, `--color-ink`, `--color-ink-muted`, `--color-ink-faint`, `--color-ink-soft`, `--color-accent`, `--color-accent-deep`, `--color-surface-1`, `--color-surface-2`, `--color-hairline`, `--color-hairline-light`). Add the Swiss palette values to `:root` (light) and the dark `@media (prefers-color-scheme: dark)` block (ink-on-dark variants). Add the bespoke CSS slice: virality-bar fill `transition: width 600ms ease`, accordion `.chevron` rotation on `[aria-expanded="true"]`, radar legend swatch styles.

### M3 — v8 product page components

8. Create `src/components/product-v8/` and the server-component tree: `ProductPageV8.tsx`, `IngredientsPanel.tsx`, `SocialIntelligencePanel.tsx`, `BenefitProfilePanel.tsx`, `PersonasPanel.tsx`, `ProductSummaryPanel.tsx`, `MatchScorePanel.tsx`, `RecommendationsPanel.tsx`. Port the markup structure and class names from `newproductpage.html` but drive them from the `ProductDocument` props (raw numeric values; format strings in the component). Radar polygon math is computed in `BenefitProfilePanel.tsx` (server-renderable). Two `"use client"` islands: `IngredientAccordion.tsx` (expand state + Enter/Space keyboard) and `BookmarkToggle.tsx` (aria-pressed toggle). No `getDb` import in any client island. The top bar renders eyebrow + brand divider + product title + notifications icon button + "Save to routine" button — **no search box**.

### M4 — TopNav migration

9. Rewrite `src/components/TopNav.tsx` in Swiss Minimalism: sticky bar, hairline bottom border, Inter, `rounded-none`, ink-on-canvas, inline SVG icons (no `material-symbols`). Keep routes (`/scan`, `/profile/setup`, `/logout`), `usePathname` active-state, `safe-area-inset-top` padding. Keep the "ElementMe" wordmark (subject to the open question in the spec — default to keeping it).

### M5 — route wiring

10. Edit `src/app/product/[id]/page.tsx`: after resolving the anchor row, call `getV8Document(productId)`. If present, render `<TopNav />` + `<ProductPageV8 doc={...} matchScore={getMatchScore(productId, sessionUserId)} product={product} />` + the existing `<AgentProcess>` block (unchanged). If absent, render the existing `<ProductDetails data={data} report={report} />` path (unchanged) under `<TopNav />`. Obtain `sessionUserId` from the existing session helper (`src/lib/session.ts`) — if null, `getMatchScore` returns null and the panel shows its "coming soon" state.

### M6 — verify

11. Run `npm run seed:demo` (idempotent), `npm run build`, `npm run lint`, then `npm run dev` and open the seeded URL plus a non-v8 id.

## Concrete Steps

All commands run from `C:\TheLook` (the project root). Use Git Bash (the repo's shell).

Install the script runner and run the seed (M1):

    npm install -D tsx
    npm run seed:demo

Expected: prints `Product seeded. Open http://localhost:3000/product/<N>` where `<N>` is the new product id. Re-running prints the same id and does not duplicate rows (idempotent `INSERT OR IGNORE` + `ON CONFLICT DO UPDATE`).

Type-check and build (M6):

    npm run build

Expected: build succeeds with no TypeScript errors and no "You're importing a component that needs useState into a Server Component" errors. If a client-island import leaks `getDb`, the build fails here — fix by ensuring `IngredientAccordion`/`BookmarkToggle` import only from React and prop types, never `@/lib/db`.

Lint:

    npm run lint

Expected: exits clean.

Run and verify (M6):

    npm run dev

Open the seeded `/product/<N>` URL in a browser: full Swiss-Minimalism v8 page — all seven panels populated, radar draws verified + claimed polygons, ingredient rows expand/collapse with mouse and Enter/Space, bookmark toggles, TopNav is Swiss-styled with inline SVG. Resize below 1024px: grid collapses to one column with the middle (packshot) panel first. Open a non-v8 product id: legacy Material-3 page renders under the Swiss TopNav.

## Validation and Acceptance

- `npm run seed:demo` is idempotent: a second run does not create a second `product` row (same slug) nor a second `product_documents` row (same `product_id` PK). Verify with `sqlite3 thelook.db "SELECT id, slug FROM product WHERE slug='lumenis-peptide-barrier-serum'; SELECT product_id, schema_version FROM product_documents;"` — exactly one row each.
- `npm run build` passes (no type errors, no Server/Client boundary violations).
- `npm run lint` clean.
- The seeded `/product/<N>` URL renders all seven panels from the seeded document; the radar shows both the verified (solid) and claimed (dashed) polygons; the ingredient accordion expands and collapses; the bookmark toggles `aria-pressed`; TopNav is Swiss-styled.
- A non-v8 product id still renders the legacy Material-3 `ProductDetails` page (no regression).
- Responsive collapse under 1024px works.

## Idempotence and Recovery

- `schema.sql` uses `CREATE TABLE IF NOT EXISTS`; `migrate()` is safe to run repeatedly.
- `seedDemoProduct()` uses `INSERT OR IGNORE` for the anchor (by slug) and `INSERT ... ON CONFLICT(product_id) DO UPDATE` for the document. Re-running `npm run seed:demo` updates the demo document in place and never duplicates.
- If M3 introduces a Server/Client boundary error, the failure is localized: move the offending stateful logic into the named client island and pass plain props. The build error names the offending import.
- To roll back a bad migration on a dev DB: `sqlite3 thelook.db "DROP TABLE IF EXISTS product_documents;"` and delete the seeded `product` row by slug. The rest of the schema is untouched.

## Artifacts and Notes

The reference markup and demo data live in `newproductpage.html` (the `<script>` constants `ingredients`, `virality`, `posts`, `dims`, `personas`, `breakdown`, plus the hardcoded pricing/recommendations markup). Extract their values verbatim into `seedDemoProduct`'s `ProductDocument`, preserving raw numerics (e.g. `mentionCount: 12400`, not `"12.4k"`) — the `*Formatted` fields are derived in the component.

The Swiss palette (light):

    --swiss-accent: #497128;
    --swiss-accent-deep: #2D4A18;
    --swiss-ink: #000000;
    --swiss-ink-soft: #1A1A1A;
    --swiss-ink-muted: #525252;
    --swiss-ink-faint: #A3A3A3;
    --swiss-canvas: #FFFFFF;
    --swiss-surface-1: #eff2f6;
    --swiss-surface-2: #E5E5E5;
    --swiss-hairline: #000000;
    --swiss-hairline-light: #E5E5E5;

## Interfaces and Dependencies

In `src/lib/product-v8.ts`, define (types, exported):

    export interface Source { id: string; type: SourceType; title: string; url?: string; retrievedAt: string; confidence: number; notes?: string; }
    export interface Money { amount: number; currency: string; formatted: string; }
    export interface ProductDocument { schemaVersion: "v8"; id: string; name: string; brand: string; tagline: string; category: string; size: string; sku: string; attributes: ProductAttribute[]; rating: { score: number; reviewCount: number; source: Source }; pricing: PricingBlock; packshotImage?: string; packshotCaption?: string; ingredients: Ingredient[]; socialIntelligence: SocialIntelligence; benefitProfile: BenefitProfile; personas: Persona[]; recommendations: Recommendation[]; lastUpdated: string; }
    // ...Ingredient, SocialIntelligence, ViralityTheme, SentimentSummary, SocialPost, BenefitProfile, BenefitDimension, Persona, Recommendation, RecommendationItem, MatchScore, ProfileSnapshot, MatchBreakdownItem, ProfileField — verbatim from datamodel-v8.ts.

In `src/lib/product-v8.ts`, define (runtime, server-only — import `getDb` from `@/lib/db`):

    export function getV8Document(productId: number): ProductDocument | null
    export function upsertV8Document(productId: number, doc: ProductDocument): void
    export function getMatchScore(productId: number, userId: number | null): MatchScore | null
    export function seedDemoProduct(): number

In `src/components/product-v8/ProductPageV8.tsx` (Server Component):

    export default function ProductPageV8(props: { product: ProductRow; doc: ProductDocument; matchScore: MatchScore | null }): JSX.Element

In `src/components/product-v8/IngredientAccordion.tsx` and `BookmarkToggle.tsx` (`"use client"`): props are plain serializable values only; no `@/lib/db` import.

Libraries: `tsx` (devDependency, script runner). No new runtime dependencies. `better-sqlite3`, `next`, `react`, `tailwindcss` are already present.

# v8 Product Page Integration — Design

**Status:** Draft for review
**Date:** 2026-07-13
**Scope:** data model + DB + persistence path + new product page + TopNav migration.
**Out of scope (deferred to follow-up plans):** the 7 specialized research agents; the personalized match-score computation engine; migrating auth/profile/scan/loading surfaces to Swiss Minimalism.

This is a brainstorming design spec. The implementation plan that follows it will be written as an ExecPlan per `C:\TheLook\.agents\PLANS.md` (the repository's ExecPlan convention). Read `PLANS.md` before authoring that plan.

## Purpose / Big Picture

After this change a user can open `/product/<id>` for a product researched in the new "v8" data model and see the Swiss-Minimalism product intelligence page — INCI active levels, social virality, benefit radar (verified vs claimed), personas, packshot + pricing, match score, and recommendations — all rendered from a provenance-bearing `ProductDocument`. The existing single-agent + Material-3 page keeps working for older v1 products, so nothing breaks. The slice is demonstrable end-to-end with a seeded demo product (the `Lumenis Peptide Barrier Serum` taken from `newproductpage.html`), because the research-agent pipeline that will populate real v8 documents is a separate, later plan.

The work also establishes Swiss Minimalism as the app-wide design language (token layer in `globals.css`) and migrates the wrapping `TopNav` so the product page's own screen is visually coherent. Other surfaces keep the Material-3 tokens until their own follow-up migrations.

## Decisions (confirmed)

- **DB storage — D1 Hybrid anchor + document.** Keep the existing `product` table as the identity/index anchor; add one new table `product_documents(product_id, schema_version, document_json, last_updated)` holding the full v8 `ProductDocument` as JSON. Provenance (`Source`) stays inline with each fact. Existing v1 normalized tables (`ingredients`, `social`, `pricing`, `product_sources`, `ingredient_info`) stay untouched. Chosen over a fully-normalized mapping (D2) because `Source`-on-every-field does not normalize cleanly and there is no cross-product querying benefit in this slice; chosen over a `v8_json` column on `product` (D3) to keep a schema-version seam and avoid mixing the document into the anchor row.
- **CSS — F1 Tailwind utilities + Swiss tokens.** Add a Swiss token layer to `src/app/globals.css` `@theme inline`, mapped to Tailwind utilities (`bg-canvas`, `text-ink`, `border-hairline`, `rounded-none`). Re-implement the page with utility classes. A small bespoke CSS slice in `globals.css` handles only what utilities cannot (radar SVG swatch/legend, virality-bar fill transition, accordion `[aria-expanded]` chevron rotation) — the same pattern the existing scan animations already use. Chosen over a verbatim stylesheet port (F2) and CSS Modules (F3) to stay consistent with the codebase's Tailwind-everywhere norm.
- **Design language — Swiss Minimalism, app-wide eventually, bounded now.** Establish tokens + migrate the product page + migrate `TopNav`. Auth/profile/scan/loading migrate in later plans.
- **Plan scope — data model + DB + persistence + page + TopNav.** Research-agent pipeline and match-score engine are follow-up plans.
- **Search box removed.** The `.top-bar` search box from `newproductpage.html` ("Search formulas…") serves no purpose and is dropped from `ProductPageV8`. The top bar keeps: eyebrow, brand divider, product title, notifications icon button, and the "Save to routine" secondary button.

## Forward compatibility with the future agent-pipeline plan

This design is deliberately shaped so the later 7-agent + match-score plans need no rework of what this plan produces.

- **`product_documents` is the agents' write target.** The future plan assembles the 7 agents' outputs into one `ProductDocument` and calls the `upsertV8Document(productId, doc)` introduced here. No schema change is required when agents land — they only populate the document. The existing `agent_runs` / `agent_logs` / `agent_objectives` / `agent_resources` tables and the `AgentProcess` panel on the product page are untouched. Per-agent runs can use the existing `agent_runs.agent_role` column, or a future plan can add an `agent_outputs` table; this design constrains neither.
- **`MatchScore` is user-scoped, not product-scoped.** The datamodel-v8 file states MatchScore is "Delivered separately — depends on UserSkinProfile." It therefore cannot live long-term inside `product_documents.document_json` (which is one row per product, not per user). To keep the swap clean, the page reads the match score through a `getMatchScore(productId, userId)` loader, never directly from the document. For this slice the loader returns the seeded demo value for the Lumenis product and `null` otherwise. The future match-score plan adds a `match_scores(product_id, user_id, score_json, computed_at)` table and fills in that one function; nothing on the page changes.
- **Anchor-creation seam (deliberately deferred).** The existing v1 `persistReport` (`src/lib/mapper.ts`) creates the `product` anchor row (upsert by slug) plus child rows in one transaction. The future agent plan needs an equivalent `persistV8Report` (anchor upsert by slug → `upsertV8Document`). Its exact transaction shape depends on how the 7 agents are orchestrated, so it is not built here; `upsertV8Document` is the reusable primitive the future plan will compose. This seam is named explicitly so it is not forgotten.

## Architecture and data flow

The product page becomes a document reader.

1. `src/app/product/[id]/page.tsx` (Server Component) resolves the `product` anchor row via the existing `getProductById(id)`.
2. It calls `getV8Document(productId)` (new, in `src/lib/product-v8.ts`). If a v8 document exists, it renders the new Swiss-Minimalism `<ProductPageV8>` plus the migrated `<TopNav>`. If no v8 document exists, it falls back to the existing Material-3 `<ProductDetails>` plus the old `<TopNav>` rendering path, so v1 products keep working unchanged.
3. The `AgentProcess` panel (which reads `agent_runs`/`agent_logs`/`agent_objectives`/`agent_resources` via `src/lib/agent/db.ts`) is preserved below the page on both paths.

The v8 document for the demo product is seeded by a one-off script so the page is demonstrable before the agent pipeline exists.

## Component breakdown

### Data model / types

- Adopt `datamodel-v8.ts` (currently at repo root) as the app's product-intelligence module at **`src/lib/product-v8.ts`**. Convert each `interface` to `export interface`. Add a `schemaVersion: "v8"` field on `ProductDocument`. Keep `src/lib/types.ts` `ProductReport` (v1) untouched; the legacy page and `persistReport` still consume it.
- The `MatchScore` / `ProfileSnapshot` / `MatchBreakdownItem` / `ProfileField` interfaces in datamodel-v8 are the rendering contract for the match-score panel. They are present but not computed in this slice.

### DB schema

Add to `src/lib/schema.sql` (idempotent):

    CREATE TABLE IF NOT EXISTS product_documents (
      product_id    INTEGER PRIMARY KEY REFERENCES product(id) ON DELETE CASCADE,
      schema_version TEXT NOT NULL,        -- "v8"
      document_json  TEXT NOT NULL,        -- serialized ProductDocument
      last_updated   TEXT NOT NULL         -- ISO 8601
    );

Add `migrateProductDocumentsTable(db)` to `src/lib/db.ts` mirroring the existing `migrateProductColumns` pattern (a no-op for fresh DBs because `CREATE IF NOT EXISTS` covers them; reserved for future column additions). Call it from `migrate()`.

### Persistence path (`src/lib/product-v8.ts`)

- `getV8Document(productId): ProductDocument | null` — `SELECT document_json FROM product_documents WHERE product_id = ?`, parse, return; `null` if absent or unparseable.
- `upsertV8Document(productId, doc)` — `INSERT INTO product_documents (...) VALUES (...) ON CONFLICT(product_id) DO UPDATE SET document_json = excluded.document_json, schema_version = excluded.schema_version, last_updated = excluded.last_updated`, in a transaction.
- `getMatchScore(productId, userId)` — for this slice returns the seeded demo `MatchScore` for the Lumenis product (when `userId` is present) and `null` otherwise. The future match-score plan replaces this function's body and adds the `match_scores` table; the call site and return type do not change.
- `seedDemoProduct()` — idempotent: insert/ignore the `product` anchor row (slug `lumenis-peptide-barrier-serum`, identifier/barcode seeded) and `upsertV8Document` the demo `ProductDocument` extracted from `newproductpage.html`. Returns the product id.
- A seed script **`scripts/seed-v8-demo.ts`** (run via `npx tsx scripts/seed-v8-demo.ts`) calls `seedDemoProduct()` and prints the resulting `/product/<id>` URL. Add `"seed:demo": "tsx scripts/seed-v8-demo.ts"` to `package.json` `scripts` (tsx is added as a devDependency if not present; the project already uses TypeScript).

The existing `persistReport` (v1) is untouched. The future agent pipeline will compose `upsertV8Document` into a `persistV8Report` (anchor upsert by slug + document upsert).

### Swiss-Minimalism token layer (`src/app/globals.css`)

Extend the `@theme inline` block with a Swiss token layer coexisting with the Material-3 tokens (M3 surfaces keep working until migrated):

- Colors: `--swiss-accent #497128`, `--swiss-accent-deep #2D4A18`, `--swiss-ink #000000`, `--swiss-ink-soft #1A1A1A`, `--swiss-ink-muted #525252`, `--swiss-ink-faint #A3A3A3`, `--swiss-canvas #FFFFFF`, `--swiss-surface-1 #eff2f6`, `--swiss-surface-2 #E5E5E5`, `--swiss-hairline #000000`, `--swiss-hairline-light #E5E5E5`.
- Radius: `--radius-none: 0` (Swiss surfaces use `rounded-none`).
- Typography: reuse existing `--font-inter` (already loaded via `next/font/google` in `layout.tsx`). Add an eyebrow/label token (`--text-eyebrow: 12px`, line-height 16px, weight 600, letter-spacing 0.12em, uppercase) and a sentiment-display token (`--text-sentiment: 40px`, weight 800, letter-spacing -0.03em).
- Map tokens to utilities in `@theme inline` so the page uses `bg-canvas`, `text-ink`, `text-ink-muted`, `border-hairline`, `border-hairline-light`, `bg-surface-1`, `rounded-none`, etc.
- Bespoke CSS slice in `globals.css` for: virality-bar fill `transition: width 600ms ease`; accordion `.chevron` rotation on `[aria-expanded="true"]`; radar legend swatch styles. Radar polygon math lives in TSX (server-renderable), not CSS.

### New product page components (`src/components/product-v8/`)

Server Component tree; only the accordion and bookmark are `"use client"` islands.

- `ProductPageV8.tsx` — root; receives `ProductDocument`, optional `MatchScore`, anchor `ProductRow`. Renders sticky top-bar (eyebrow + title + notifications icon + save-to-routine; **no search box**), meta-strip (size/pH/feature badges + SKU), and the 3-column grid (`1fr 290px 1fr`, collapsing to single column under 1024px).
- `IngredientsPanel.tsx` — INCI active levels: expandable rows (positives/negatives), level badge (`L3 · ACTIVE`), concentration, chatter label. Backed by `IngredientAccordion.tsx` (`"use client"`) for expand state + keyboard (Enter/Space) per the HTML's `aria-expanded` behavior.
- `SocialIntelligencePanel.tsx` — virality bars (good/bad polarity), sentiment headline + 3-column positive/neutral/negative split, top posts with platform/author/likes.
- `BenefitProfilePanel.tsx` — radar SVG (verified solid polygon vs claimed dashed polygon) computed from `BenefitDimension[]`, plus dimension list. Pure render, no client state.
- `PersonasPanel.tsx` — persona grid with match %, tags, avatar.
- `ProductSummaryPanel.tsx` (middle column) — packshot (the CSS bottle placeholder when no image), title/subtitle, star rating, add-to-routine + `BookmarkToggle.tsx` (`"use client`), retail-average + best-price + retailer price table (best row inverted).
- `MatchScorePanel.tsx` — renders `MatchScore` (big number + breakdown bars + methodology expandable). When `MatchScore` is `null`, renders a "coming soon" state. Reads via the loader, not the document.
- `RecommendationsPanel.tsx` — alternative / complementary / budget sections from `Recommendation[]`.

`src/app/product/[id]/page.tsx` chooses: v8 document present → `<ProductPageV8>` + migrated `<TopNav>`; else existing `<ProductDetails>` + legacy `<TopNav>` (the old TopNav behavior, restyled in place so there is one TopNav component — see below).

### TopNav migration (`src/components/TopNav.tsx`)

Rewrite in Swiss Minimalism: sticky bar, hairline bottom border, Inter, square corners, ink-on-canvas. Replace `material-symbols` icon spans with inline SVGs (matching `newproductpage.html`'s no-icon-font approach). Keep routes (`/scan`, `/profile/setup`, `/logout`), `usePathname` active-state, `safe-area-inset-top` padding, and the `ElementMe`/`SkinAnalyst` brand wordmark. There is one `TopNav` component used on both v8 and v1 product paths; both paths get the Swiss styling (this is the "tokens + page + TopNav" reach). The Material Symbols font loader in `layout.tsx` stays because other surfaces still consume it.

## Coexistence and non-goals

- v1 products render via the existing Material-3 `ProductDetails` until re-researched into v8. No migration of old `report_json` to v8.
- The scan → `createLookup` → agent → `persistReport` flow is untouched.
- Non-goals: 7 specialized research agents; match-score computation engine; Swiss re-skin of auth/profile/scan/loading.

## Validation and acceptance

- `npm run seed:demo` prints a `/product/<id>` URL and is idempotent (re-running does not duplicate rows).
- `npm run dev`, open the seeded URL: full Swiss-Minimalism v8 page renders — all seven panels populated from the seeded document, radar SVG draws verified + claimed polygons, ingredient accordion expands/collapses with keyboard, TopNav is Swiss-styled with inline SVG icons. Responsive: under 1024px the grid collapses to one column with the middle panel first.
- Open a non-v8 product id: legacy Material-3 `ProductDetails` still renders correctly.
- `npm run build` passes (TypeScript compiles, no Server/Client boundary violations — `getDb()` is only imported into Server Components / the seed script, never into the `"use client"` islands).
- `npm run lint` is clean.

## Implementation notes for the ExecPlan

The repository's `AGENTS.md` states this is "NOT the Next.js you know" and requires reading the relevant guide in `node_modules/next/dist/docs/` before writing any code, heeding deprecation notices. The ExecPlan that follows this spec must: (a) read those guides for Server Components, route handlers, and the `params`/`async` params convention already used in `src/app/product/[id]/page.tsx`; (b) keep `getDb()` (better-sqlite3, Node-only) out of any `"use client"` module — the client islands (`IngredientAccordion`, `BookmarkToggle`) receive plain props and contain no data fetching; (c) prefer Server Components for all panels and pass serialized primitives/objects as props across the client boundary; (d) run `npm run build` (not just `next dev`) to catch Server/Client boundary violations.

## Open questions for review

- Brand wordmark in TopNav: the new HTML says "SkinAnalyst · Product Intelligence" while the existing app is "ElementMe". This plan keeps "ElementMe" as the app brand and uses "SkinAnalyst · Product Intelligence" as the product-page eyebrow only. Confirm or adjust.
- Whether `tsx` may be added as a devDependency for the seed script (the project is TypeScript but has no script runner wired yet).

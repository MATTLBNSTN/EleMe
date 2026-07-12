# TheLook — Phase 1 ExecPlan (living document)

This ExecPlan tracks phase 1 of TheLook: a Next.js + SQLite app that researches
cosmetics/skincare products via an OpenRouter LLM and renders a detailed report.
Maintained in accordance with `Planning.MD`. The approved design is captured in
the conversation that produced this file; this document records progress and
decisions made during implementation.

## Purpose / Big Picture

A user signs up, sets up a skin profile, scans (or types) a product identifier,
and gets an ingredients/pricing/sentiment report. Repeat scans of the same
identifier return instantly from a DB cache. When the LLM is needed, a loading
screen plays; on completion the route handler writes a full set of normalized
DB records (per the Excel outline) and the details page renders from them.

## Progress

- [x] (2026-07-07) M0 — Scaffolded Next.js 16 (TS, Tailwind v4, App Router, src/). Installed better-sqlite3, bcryptjs, iron-session, @zxing/browser. Ported both mockup palettes into globals.css via @theme + CSS vars (green default, blue `.theme-loading`). Fonts (Plus Jakarta Sans, Inter) + Material Symbols in layout. .env.local template. Build green.
- [x] (2026-07-07) M1 — DB singleton + migrate(schema.sql); password.ts (bcrypt); session.ts (iron-session sealed cookie, async cookies()); users.ts data access; signup/login/logout server actions + pages; home redirect. Validated E2E: user created, session round-trips, duplicate email rejected, redirect to /profile/setup when no profile.
- [x] (2026-07-07) M2 — Profile setup form (ProfileForm client component) + saveProfile action upserting profiles; /scan gated behind completed profile. Validated both gate directions (no profile → 307 /profile/setup; with profile → 200).
- [x] (2026-07-07) M3 — BarcodeScanner (@zxing/browser) + manual entry; ScanClient with useActionState; resolveIdentifier action normalizes identifier, cache short-circuit via findCachedProduct → /product/[id], miss → createLookup → /loading. Cache lookup validated (cachedProductId matches seeded product).
- [x] (2026-07-07) M4 — types.ts (Agent.MD JSON schema), openrouter.ts (chat client), brave.ts (Brave search + page fetch), productIntel.ts (search→fetch→LLM orchestration with embedded product-intel system prompt), mapper.ts (transactional normalized write). /api/lookup/[id]/status route: atomic pending→running claim, runs pipeline, persistReport in one tx, flips done/error. Validated: OpenRouter replies (z-ai/glm-5 → "pong"); mapper populates product/ingredients/ingredient_info/social/pricing/product_sources (counts 1/4/2/1/1/2); status route degrades to friendly error without BRAVE_SEARCH_API_KEY.
- [x] (2026-07-07) M5 — ProductDetails component ported from Product_Details.html bento layout, bound to normalized tables (snapshot, formula breakdown, positive/risk highlights, pricing table, social sentiment, review spotlight, ethical badges, verdict+confidence, sources). Page renders all bound data (validated: brand+name, verdict, pricing retailer, quote, Cruelty-Free badge).
- [x] (2026-07-07) M6 — LoadingAnimation component ports Loading_Screen.html (scan-ring SVG animation, rotating status text, progress bar) under .theme-loading; polls /api/lookup/[id]/status every 2s; redirects to /product/[id] on done, shows error+retry on error. Loading page done-redirect fast path validated (307 → /product/[id]). TopNav added to scan + product pages.
- [ ] Live end-to-end LLM research blocked on user-provided BRAVE_SEARCH_API_KEY (OpenRouter side works; Brave search returns [] without a key, so runProductIntel throws a friendly error). Once added to .env.local, the full scan→loading→details flow produces real reports.
- [x] (2026-07-07) Live validation — added BRAVE_SEARCH_API_KEY (from Brave.txt) to .env.local. Fixed openrouter.ts (z-ai/glm-5 is a reasoning model: response_format json_object routes the answer to `reasoning` and leaves `content` null; dropped response_format and added a `reasoning` fallback). Ran the full pipeline on "CeraVe PM Facial Moisturizing Lotion": Brave search + 6 page fetches + LLM → productId 3, real verdict/ingredients/pricing/sources written; product page renders. The LLM correctly refused to fabricate social quotes (social=0, integrity rule honored). Created test user test@thelook.app for the user.

## Surprises & Discoveries

- Observation: Next.js 16 makes `params` and `cookies` Promises (must be awaited). All route handlers and pages use `await params` / `await cookies()`.
  Evidence: `src/app/product/[id]/page.tsx`, `src/lib/session.ts`.
- Observation: React 19 `useActionState` binds server actions client-side; server actions are NOT invokable via plain curl (the form `action` is empty in static HTML and hydrated by React). Validated auth/scan logic via temporary route handlers instead.
  Evidence: form HTML showed `action=""` + `encType=multipart/form-data`; drove logic through `/api/*` smoke routes.
- Observation: Next.js treats directories starting with `_` as private (excluded from routing). A temp route placed in `app/api/_test_signup/` returned 404.
  Evidence: renamed to `app/api/smoke/` → 200.
- Observation: SQLite FK mismatch when a REFERENCES clause names a column that isn't the referenced table's PK. `ingredients.ingredient_info_id REFERENCES ingredient_info(id)` failed because `ingredient_info`'s PK is `ingredient_info_id`, not `id`.
  Evidence: `SqliteError: foreign key mismatch - "ingredients" referencing "ingredient_info"`. Fixed in schema.sql to `REFERENCES ingredient_info(ingredient_info_id)`.
- Observation: Tailwind v4 uses CSS-based `@theme` (no `tailwind.config.ts`). Mockup color palettes ported as CSS variables with `@theme inline` mapping them to utilities; `.theme-loading` scope overrides vars for the loading screen's blue palette.
  Evidence: `src/app/globals.css`.
- Observation: `z-ai/glm-5` (the configured OpenRouter model) is a reasoning model. With `response_format: {type:"json_object"}` it returns `content: null` and places the JSON in `message.reasoning` / `reasoning_details`. Without response_format, the answer lands in `content` (with chain-of-thought in `reasoning`).
  Evidence: raw OpenRouter probe — json mode: `content:null, reasoning:'{"hello":"world"}'`; no json mode: `content:'pong'`. Fixed openrouter.ts to drop response_format and fall back to `reasoning`.
- Observation: `create-next-app` refused the folder name "TheLook" (npm disallows capitals). Scaffolded into a temp subdir and moved files up.
  Evidence: scaffold log "name can no longer contain capital letters".

## Decision Log

- Decision: Use `iron-session` sealed cookies for sessions (not Auth.js).
  Rationale: Email+password-only phase 1; iron-session is one small dep, no OAuth complexity. Migrate to Auth.js later if needed.
  Date/Author: 2026-07-07, implementer.
- Decision: Persist the full LLM JSON in `product.report_json` AND normalize into ingredients/social/pricing/sources rows.
  Rationale: Normalized rows drive the details page and match the Excel outline; the blob is an audit fallback for fields not yet normalized (verdict, confidence, ethical flags).
  Date/Author: 2026-07-07, implementer.
- Decision: The status route claims lookups atomically (`UPDATE ... WHERE status='pending'`) and runs the pipeline inline on the claiming request.
  Rationale: Prevents double-runs when the client polls concurrently; no background job infra needed for phase 1.
  Date/Author: 2026-07-07, implementer.
- Decision: Backfill `report.sources` with the URLs actually fetched (contextUrls) when the model omits them.
  Rationale: The Agent.MD integrity rules require every fact to be cited; the fetched URLs are ground truth the model may drop.
  Date/Author: 2026-07-07, implementer.
- Decision: Keep the Excel's `product.ingredients_id` / `social_info_id` columns for parity but rely on `product_id` FKs on the child tables for rendering (one-to-many).
  Rationale: The outline's single-FK direction is less useful for rendering a list of ingredients/quotes; the child→parent FK is the practical relationship.
  Date/Author: 2026-07-07, implementer.
- Decision: Ignore the supplied `sqlite3.dll`; use `better-sqlite3` (ships Windows prebuilt, idiomatic for Next.js App Router).
  Rationale: User-approved during planning; native binding verified to load on Node 24/Win.
  Date/Author: 2026-07-07, implementer.

## Outcomes & Retrospective

Phase 1 is functionally complete and build-green. The full flow (sign-up →
profile → scan → loading → product details) is wired and validated end-to-end
with a seeded report AND with the live OpenRouter + Brave pipeline (real
CeraVe PM report produced, all normalized tables populated, integrity rules
honored — no fabricated quotes). The mapper transaction creates all
normalized records on LLM completion as required.

A test account is seeded for the user: `test@thelook.app` / `TheLook123!`
(created with the same bcrypt path the signup form uses, so UI login works).

Notes for the user:
- Start the server with `npm run dev` (runs on http://localhost:3000; if the port is taken, use `npm run dev -- -p 3001`).
- Test login: email `test@thelook.app`, password `TheLook123!`.
- The existing `openrouterdetails.txt` and `Brave.txt` contain live API keys in plaintext and are gitignored; their values were copied into `.env.local`. Consider deleting both files.
- Generate a real `SESSION_SECRET` (`openssl rand -base64 32`) and replace the dev placeholder in `.env.local`.
- Local dev DB is `thelook.db` (gitignored); delete it to reset all users/products.

## Note on this revision

Initial phase-1 implementation. All milestones M0–M6 complete; live LLM path
pending a Brave Search API key from the user. No deviations from the approved
plan.

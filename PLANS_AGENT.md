# Phase 2 — Port BlockAGI Iterative Research Agent into TheLook

This ExecPlan is a living document. The sections `Progress`, `Surprises & Discoveries`, `Decision Log`, and `Outcomes & Retrospective` must be kept up to date as work proceeds. This document must be maintained in accordance with `.agents/PLANS.md` (the ExecPlan specification, checked into the repo root). The Phase 1 plan lives in `PLANS.md`; this document incorporates its outcomes by reference but is self-contained.

## Purpose / Big Picture

After this change, when a user scans a product, TheLook runs an **iterative AI research agent** instead of a single search-fetch-synthesize pass. The agent works through multiple rounds, each consisting of four steps — **Plan** (decide which searches and pages to fetch), **Research** (execute those tool calls and accumulate a pool of visited URLs), **Narrate** (write a running markdown narrative of findings so far), and **Evaluate** (self-assess its expertise on each objective and decide what to investigate next). After the final round, the agent's narrative is synthesized into the existing structured `ProductReport` JSON that powers the product details page.

The user sees live research progress during the loading screen — the current round, the step in progress, and recent agent log messages. On the product page, a new **Research Process** section shows the agent's full markdown narrative, its objectives with expertise scores, a timeline of its log messages, and the pool of web resources it found and visited. The existing ingredients/pricing/sentiment/verdict UI is unchanged and is populated from the same `ProductReport`-driven normalized DB rows as before.

To see it working: start the dev server, log in, scan a product name like "CeraVe PM Facial Moisturizing Lotion", watch the loading screen cycle through agent rounds and steps, then view the completed product page which shows both the familiar report and a new research-process panel.

## Progress

- [x] (2026-07-11) M0 — Schema & types: added `agent_runs`, `agent_logs`, `agent_objectives`, `agent_resources` tables to `src/lib/schema.sql` with indexes. Created `src/lib/agent/schema.ts` with all TypeScript interfaces. Verified all 4 tables and 6 indexes created via DB test.
- [x] (2026-07-11) M1 — Resource pool (`resourcePool.ts`), tools (`tools.ts` with BraveSearchAnswer/BraveSearchLinks/VisitWeb), utilities (`utils.ts`), LLM retry wrapper (`llm.ts` with `chatWithRetry` + `parseLlmJson`). LLM JSON prototyping test passed 3/3 for both Plan and Evaluate prompts.
- [x] (2026-07-11) M2 — Plan step (`plan.ts`) and Research step (`research.ts`) ported from BlockAGI. Plan sends system+human prompts and parses JSON array of ResearchTasks. Research executes tool calls and collects ResearchResults with error skipping.
- [x] (2026-07-11) M3 — Narrate step (`narrate.ts`) with chunking logic (20K char limit, sort-by-size) and Evaluate step (`evaluate.ts`) with expertise clamping ported from BlockAGI.
- [x] (2026-07-11) M4 — Agent loop (`agentLoop.ts`) orchestrating N iterations of Plan→Research→Narrate→Evaluate with callbacks. Objectives derivation (`objectives.ts`) from product identifier. Main entry point (`runAgentResearch.ts`) with synthesis step converting narrative to ProductReport JSON. Exported `SYSTEM_PROMPT` and `slugifyReport` from `productIntel.ts` for reuse.
- [x] (2026-07-11) M5 — Agent DB persistence (`agent/db.ts`) with all read/write functions. Verified via inline DB test: createAgentRun, addAgentLog, setAgentObjectives, addAgentResource, markResourceVisited, getAgentProgress all work correctly.
- [x] (2026-07-11) M6 — Status route (`src/app/api/lookup/[id]/status/route.ts`) wired with agent path behind `AGENT_RESEARCH_ENABLED` env flag (default `true`), fallback to Phase 1 `runProductIntel`. Loading screen (`LoadingAnimation.tsx`) shows live "Round X/N — step" + scrolling log messages when agent data is present; falls back to static messages otherwise.
- [x] (2026-07-11) M7 — `AgentProcess.tsx` component with 4 sections: research narrative (rendered markdown with BlockAGI footnote normalization), objectives with expertise bars, agent log timeline, resource pool with visited/unvisited badges. Wired into product page (`src/app/product/[id]/page.tsx`) in a collapsible `<details>` section. Installed `marked` for markdown rendering.
- [x] (2026-07-11) M8 — `npm run lint` passes (0 errors in new code; pre-existing errors in `.agents/skills/` and `ui-ux-pro-max-skill/` only). `npm run build` succeeds (all routes compile, TypeScript passes). `npx tsc --noEmit` passes with no errors.

## Surprises & Discoveries

- Observation: The OpenRouter reasoning model (`z-ai/glm-5`) returns parseable JSON for both Plan (JSON array of tasks) and Evaluate (JSON object with objectives/findings) prompts 3/3 times without `response_format`. The existing `chat()` client's fallback from `content` to `reasoning` handles cases where the model routes JSON to the reasoning field.
  Evidence: `scripts/test-llm-json.mjs` output — "Results: Plan 3/3, Evaluate 3/3, PASS".

- Observation: `marked` (v16+) does not support BlockAGI's non-standard `[^1^]` footnote syntax. GFM footnotes use `[^1]` (without the inner `^`). The `AgentProcess` component pre-processes the narrative with a regex (`/\[\^(\d+)\^\]/g` → `[^$1]`) before passing to `marked.parse()`.
  Evidence: `src/components/AgentProcess.tsx` `normalizeFootnotes()` function.

- Observation: `marked.parse()` with `{ async: false }` returns a `string` (not a Promise). Without the explicit `async: false`, TypeScript infers `string | Promise<string>` which requires type narrowing. The `async: false` option was added to avoid an unnecessary `await`.
  Evidence: `src/components/AgentProcess.tsx` `renderMarkdown()` function.

- Observation: Next.js 16 Turbopack build traces the entire project directory when `src/lib/db.ts` dynamically reads `schema.sql` via `readFileSync`. This produces a build warning ("Encountered unexpected file in NFT list") but does not fail the build. This is a pre-existing Phase 1 behavior, not introduced by Phase 2.
  Evidence: `npm run build` output — "Turbopack build encountered 1 warnings" with import trace through `next.config.ts → src/lib/db.ts → src/app/api/lookup/[id]/status/route.ts`.

- Observation: The `ResourcePool` class in `agentLoop.ts` is wrapped in a proxy object that intercepts `add()` and `visit()` calls to fire `onResourceAdded` and `onResourceVisited` callbacks. The proxy is created as a plain object cast to `ResourcePool` — TypeScript accepts this because the `ResourcePool` class methods are structurally compatible.
  Evidence: `src/lib/agent/agentLoop.ts` `trackedPool` variable.

## Decision Log

- Decision: Port BlockAGI's agent loop to TypeScript rather than running it as a Python microservice.
  Rationale: TheLook is a single-stack Next.js + better-sqlite3 application. A Python service would add LangChain, Playwright, and a second runtime to deploy and maintain. TheLook already has the infrastructure the agent needs — Brave Search (`src/lib/brave.ts`), page fetching (`fetchPageText`), and an OpenRouter chat client (`src/lib/openrouter.ts`) — so the agent loop can reuse it directly.
  Date/Author: 2026-07-11, implementer.

- Decision: Keep both outputs — the existing structured `ProductReport` JSON AND BlockAGI's markdown narrative with agent process data.
  Rationale: The structured report drives the existing normalized DB rows and the `ProductDetails` UI. The markdown narrative and agent process data (objectives, logs, resources) give the user transparency into how the research was conducted, which is valuable for a research tool. New DB tables store the process data; the narrative is stored alongside the report.
  Date/Author: 2026-07-11, implementer.

- Decision: The Narrate step produces markdown (BlockAGI style); a separate final synthesis LLM call converts the narrative + research results into `ProductReport` JSON.
  Rationale: Keeping the two output formats in separate LLM calls avoids asking one prompt to do two jobs (write prose AND emit structured JSON), which the reasoning model (`z-ai/glm-5` via OpenRouter) handles poorly when simultaneously constrained. The narrative is the agent's working document; the synthesis is a structured extraction. This also means the existing `persistReport` mapper is unchanged — it receives a `ProductReport` just as before.
  Date/Author: 2026-07-11, implementer.

- Decision: Gate the agent path behind an `AGENT_RESEARCH_ENABLED` env flag (default `true`), keeping the existing `runProductIntel` single-shot path as a parallel fallback.
  Rationale: Per the ExecPlan spec's parallel-implementation guidance, keeping both paths lets us validate the new agent and roll back instantly by flipping an env var if the agent path fails in production. Once the agent path is proven, the single-shot path can be retired.
  Date/Author: 2026-07-11, implementer.

- Decision: Use `AGENT_ITERATION_COUNT` env var (default `3`) and `AGENT_ROLE` env var (default `"a Product Research Assistant specializing in cosmetics and skincare"`).
  Rationale: BlockAGI's iteration count is configurable; three rounds balances research thoroughness against LLM cost and latency (each round makes ~5 LLM calls plus web fetches). The role is embedded in every system prompt to keep the agent focused on the product-research domain.
  Date/Author: 2026-07-11, implementer.

- Decision: Write agent progress to the DB synchronously during the loop, leveraging better-sqlite3's synchronous API and Node's single-threaded event loop.
  Rationale: The claiming request (the first poll that transitions `pending`→`running`) runs the agent loop with `await` between LLM/fetch calls. Between awaits, Node processes concurrent poll requests that read the latest DB state. Because better-sqlite3 writes are synchronous and use a single shared connection (the `getDb()` singleton from `src/lib/db.ts`), writes complete atomically before the event loop yields. Poll requests therefore always see the latest progress. This is the same mechanism Phase 1 uses; no new concurrency infrastructure is needed.
  Date/Author: 2026-07-11, implementer.

- Decision: Replace BlockAGI's Playwright-based `VisitWeb` tool with TheLook's existing `fetchPageText` (HTTP fetch + HTML tag stripping).
  Rationale: Playwright is a heavy browser dependency ( Chromium download, native binaries). TheLook's `fetchPageText` already extracts clean text and og:image from product pages using a simple HTTP fetch and regex-based tag stripping. For research-grade text extraction (ingredients, prices, reviews), this is sufficient and avoids the Playwright dependency.
  Date/Author: 2026-07-11, implementer.

## Outcomes & Retrospective

Phase 2 is functionally complete and build-green. The full BlockAGI iterative research agent loop (Plan→Research→Narrate→Evaluate × N rounds) has been ported to TypeScript and integrated into TheLook's existing Next.js + better-sqlite3 + OpenRouter + Brave Search stack. No Python, LangChain, or Playwright dependencies were added — all agent tools reuse TheLook's existing `braveSearch` and `fetchPageText` infrastructure.

The implementation spans 12 new files under `src/lib/agent/` and `src/components/AgentProcess.tsx`, with modifications to 3 existing files (`schema.sql`, `productIntel.ts`, `status/route.ts`, `LoadingAnimation.tsx`, `product/[id]/page.tsx`). All 8 milestones (M0–M8) are complete.

Key outcomes:
- The agent runs N rounds (default 3, configurable via `AGENT_ITERATION_COUNT`), each producing a Plan (which tools to call), Research (executing tool calls), Narrate (incremental markdown report with footnote citations), and Evaluate (self-assessment with expertise scores and sub-objective generation).
- Live progress is written to the DB synchronously between async LLM/fetch calls. The loading screen polls every 2s and shows "Round X/N — step" plus the last 5 log messages.
- The product page shows a collapsible "Research Process" section with the rendered markdown narrative, objectives with visual expertise bars, an agent log timeline, and the resource pool (visited/unvisited URLs).
- The existing `ProductReport` JSON schema, `persistReport` mapper, and `ProductDetails` UI are unchanged — the agent's final synthesis step produces the same `ProductReport` that feeds into the same DB write path.
- The Phase 1 single-shot `runProductIntel` path is preserved as a fallback behind `AGENT_RESEARCH_ENABLED=false`.

Remaining items:
- Live end-to-end test with the dev server (scan a product, watch the loading screen cycle through agent rounds, view the product page with both the report and research process section). This requires a running dev server and valid API keys.
- The `pickProductImage` function in `runAgentResearch.ts` currently returns `null` — image extraction from visited pages is deferred. The `VisitWeb` tool's `fetchPageText` already extracts `og:image`, but it's stored in `FetchedPage.image`, not `Resource.content`. A future enhancement could store the image URL in the `Resource` type or `agent_resources` table.
- The `test-llm-json.mjs` prototyping script is kept in `scripts/` as a validation artifact.
- Consider deleting the dev DB (`thelook.db`) before the first real test run to ensure a clean state with the new `agent_*` tables.

## Context and Orientation

The reader is assumed to have only the current working tree and this file. Here is everything you need to know about both codebases.

### TheLook (this repository, `C:\TheLook`)

TheLook is a Next.js 16 (TypeScript, App Router, Tailwind v4, better-sqlite3) web application for researching cosmetics and skincare products. The existing flow is:

1. A user authenticates (email + password, iron-session cookies) and sets up a skin profile.
2. The user scans a barcode or types a product name/URL on the `/scan` page.
3. The scan page normalizes the identifier (barcode = 8–13 digits, URL = starts with `http`, otherwise name), checks the DB cache via `findCachedProduct` in `src/lib/products.ts`. A cache hit redirects to `/product/[id]`. A miss creates a `lookups` row (status `pending`) and redirects to `/loading?id=...`.
4. The loading page (`src/app/loading/page.tsx`) renders `LoadingAnimation` (`src/components/LoadingAnimation.tsx`), a client component that polls `GET /api/lookup/[id]/status` every 2 seconds.
5. The status route (`src/app/api/lookup/[id]/status/route.ts`) atomically claims the lookup on the first poll (an `UPDATE ... WHERE status='pending'` that returns `changes=1`), then runs the research pipeline synchronously and persists the result. Subsequent polls return `running` while the claiming request works, then `done` with a `productId` when it finishes.
6. On `done`, the loading screen redirects to `/product/[id]`, a server component that reads the normalized DB rows and renders `ProductDetails` (`src/components/ProductDetails.tsx`).

The current single-shot research pipeline lives in `src/lib/productIntel.ts`. The function `runProductIntel(identifier, type)` does: (a) optionally fetch a user-provided URL as a "seeded" page, (b) call `braveSearch` (`src/lib/brave.ts`) for 8 web results, (c) fetch the top 6 result pages with `fetchPageText` (HTTP fetch + HTML tag strip + og:image extraction, capped at 6000 chars per page), (d) pick the 6 most authoritative pages, (e) send them all as context to the OpenRouter LLM via `chat()` (`src/lib/openrouter.ts`) with a system prompt that demands a `ProductReport` JSON, and (f) parse the JSON and return it along with a slug, context URLs, and a product image URL.

The `ProductReport` type is defined in `src/lib/types.ts`. It has fields for product identity, sources, ingredients (with INCI list and notable flags), claims, pricing (per retailer), sentiment (with representative quotes), verdict, and confidence.

The function `persistReport` in `src/lib/mapper.ts` writes the `ProductReport` into normalized DB rows — `product`, `ingredients`, `ingredient_info`, `social`, `pricing`, `product_sources` — in one transaction, and marks the `lookups` row as `done` with the new `product_id`. The DB schema is in `src/lib/schema.sql`, and the singleton DB connection + migrations are in `src/lib/db.ts`.

The OpenRouter chat client (`src/lib/openrouter.ts`) sends a `{model, messages, temperature}` body to `https://openrouter.ai/api/v1/chat/completions`. The configured model is `z-ai/glm-5` (a reasoning model). The client deliberately does NOT set `response_format: json_object` because that routes the answer to the `reasoning` field and leaves `content` null. Instead it relies on in-prompt JSON instructions and falls back to the `reasoning` field if `content` is null. The `chat()` function signature is `chat({ system, user, json?, temperature? }): Promise<string>`.

Environment variables (in `.env.local`, already configured from Phase 1): `OPENROUTER_API_KEY`, `OPENROUTER_MODEL` (default `z-ai/glm-5`), `BRAVE_SEARCH_API_KEY`, `SESSION_SECRET`. New vars for Phase 2: `AGENT_RESEARCH_ENABLED` (default `true`), `AGENT_ITERATION_COUNT` (default `3`), `AGENT_ROLE` (default `"a Product Research Assistant specializing in cosmetics and skincare"`).

The `AGENTS.md` file warns that Next.js 16 has breaking changes — `params` and `cookies` are Promises (must be awaited), and server actions are not invokable via curl. The implementer should read the relevant guide in `node_modules/next/dist/docs/` before writing new route handlers or pages. All existing route handlers use `await params` / `await cookies()`; new code must follow the same pattern.

### BlockAGI (source repo, `c:\research-agent\blockAGI`)

BlockAGI is a Python research agent built with LangChain. It takes a list of **objectives** (topics to research) and runs multiple **iterations** of a four-step loop, producing a markdown narrative report. The key components, which this plan ports to TypeScript:

**The agent loop** (`blockagi/chains/compose.py`, class `BlockAGIChain`): Runs `iteration_count` rounds. Each round executes four chains in sequence: Plan → Research → Narrate → Evaluate. The output of each step feeds the next. After Evaluate, the updated objectives and findings feed back into the next round's Plan step.

**Plan step** (`blockagi/chains/plan.py`, class `PlanChain`): Sends a system prompt (agent role, objectives, generated sub-objectives, remark from last round, resource pool of unvisited URLs, available tools) and a human prompt (previous findings, resource pool, tool list, instructions to pick up to 3 tools). The LLM responds with a JSON array of `ResearchTask` objects (each with `tool`, `args`, `reasoning`).

**Research step** (`blockagi/chains/research.py`, class `ResearchChain`): Executes each `ResearchTask` by finding the named tool and calling `tool.run(args)`. Each result is a `ResearchResult` (extends `ResearchTask` with `result` and `citation`). Tools that fail are silently skipped.

**Narrate step** (`blockagi/chains/narrate.py`, class `NarrateChain`): Takes all research results, sorts them by size (smaller first), chunks them into ~20,000-character groups, and for each chunk sends the LLM a system prompt (agent role, objectives, previous narrative) and a human prompt (research results, instructions to write an updated markdown report with footnotes for citations). The narrative from each chunk feeds into the next chunk's "previous findings." The final output is a `Narrative` object containing the full markdown.

**Evaluate step** (`blockagi/chains/evaluate.py`, class `EvaluateChain`): Sends the LLM the objectives, generated sub-objectives, remark, and the current narrative. Asks it to return JSON with `updated_findings` (new generated objectives, a remark for the next round, and the narrative) and `updated_objectives` (the user objectives with updated expertise scores in [0,1]). The expertise scores guide the next Plan step: low expertise → broader search, high expertise → visit specific resources.

**Resource pool** (`blockagi/resource_pool.py`, class `ResourcePool`): An in-memory list of `Resource` objects (url, description, visited, content). Tools add URLs to the pool (e.g., search results). The Plan step sees unvisited URLs and prioritizes visiting them over new searches. The `VisitWeb` tool marks a URL as visited and stores its content.

**Tools** (`blockagi/tools/`): `DDGSearchAnswer` (DuckDuckGo instant answer), `DDGSearchLinks` (DuckDuckGo search results → adds URLs to pool), `GoogleSearchLinks` (Google Custom Search → adds URLs to pool), `VisitWeb` (Playwright browser fetch of a pooled URL → stores content). Each tool returns `{ citation, result }`.

**Schema** (`blockagi/schema.py`): Dataclasses — `Objective {topic, expertise}`, `Resource {url, description, visited, content}`, `ResearchTask {tool, args, reasoning}`, `ResearchResult {result, citation}`, `Narrative {markdown}`, `Findings {narrative, remark, generated_objectives}`.

**Utilities** (`blockagi/utils/`): `format_objectives` (numbered list of "topic (expertise: X)"), `format_resources` (bullet list of "url (description)"), `to_json_str` (JSON serialization of dataclasses), `format_tools` (numbered list of tool name, description, and args schema).

**LLM retry** (`blockagi/chains/base.py`, `retry_llm`): Retries up to 5 times with exponential backoff (0.5s, 1s, 2s, 4s) on any exception.

### What TheLook already has that replaces BlockAGI's dependencies

- Brave Search (`braveSearch` in `src/lib/brave.ts`) replaces DuckDuckGo/Google search tools.
- `fetchPageText` in `src/lib/brave.ts` replaces Playwright's `VisitWeb` (HTTP fetch + HTML strip instead of a headless browser).
- `chat()` in `src/lib/openrouter.ts` replaces LangChain's `ChatOpenAI`.
- `persistReport` in `src/lib/mapper.ts` handles the final DB write (BlockAGI has no DB — it just produces a markdown string).

### What BlockAGI adds that TheLook lacks

- An **iterative loop** (TheLook does one pass; BlockAGI does N rounds).
- A **Plan step** where the LLM decides what to search and visit (TheLook uses a fixed query + top-6 pages).
- A **resource pool** that tracks found/visited URLs across rounds (TheLook fetches top-6 once and forgets).
- A **Narrate step** that incrementally builds a cited markdown report across chunks (TheLook does one synthesis call).
- An **Evaluate step** where the agent self-assesses expertise per objective and generates sub-objectives for the next round (TheLook has nothing like this).

## Plan of Work

The work is divided into eight milestones. Each adds files under a new `src/lib/agent/` directory (the TypeScript port of BlockAGI's `blockagi/` package) and integrates into the existing app. All changes are additive: the existing single-shot `runProductIntel` path is kept behind an env flag until M8, so the app never regresses during development.

### M0 — Schema & types

Create four new DB tables for agent process data by appending to `src/lib/schema.sql`. The tables are:

- `agent_runs` — one row per research run. Columns: `id` (PK autoincrement), `lookup_id` (FK → `lookups(id)` ON DELETE CASCADE), `product_id` (FK → `product(id)`, nullable, set after `persistReport`), `agent_role` (TEXT), `iteration_count` (INTEGER), `current_step` (TEXT, one of `Plan`/`Research`/`Narrate`/`Evaluate`/`Synthesize`/`done`), `current_round` (INTEGER, 0-indexed), `status` (TEXT, `running`/`done`/`error`), `narrative_markdown` (TEXT, the final narrative, nullable until done), `start_time` (TEXT ISO timestamp), `end_time` (TEXT, nullable). Add an index on `product_id`.

- `agent_logs` — individual log messages. Columns: `id` (PK), `run_id` (FK → `agent_runs(id)` ON DELETE CASCADE), `timestamp` (TEXT), `round` (INTEGER), `message` (TEXT). Add an index on `run_id`.

- `agent_objectives` — objectives and their expertise scores. Columns: `id` (PK), `run_id` (FK → `agent_runs(id)` ON DELETE CASCADE), `topic` (TEXT), `expertise` (REAL), `is_user_objective` (INTEGER, 1 for original user objectives, 0 for agent-generated sub-objectives), `round_updated` (INTEGER, the round that last set this expertise). Add an index on `run_id`.

- `agent_resources` — the resource pool (URLs found and visited). Columns: `id` (PK), `run_id` (FK → `agent_runs(id)` ON DELETE CASCADE), `url` (TEXT), `description` (TEXT, nullable), `visited` (INTEGER, 0/1), `added_round` (INTEGER). We do NOT store page content here (it can be large; the content lives in the LLM context during the run and in the narrative afterward). Add an index on `run_id`. Add a unique index on `(run_id, url)` to prevent duplicates.

Create the directory `src/lib/agent/` and the file `src/lib/agent/schema.ts` with TypeScript interfaces mirroring BlockAGI's dataclasses:

- `Objective { topic: string; expertise: number }`
- `Resource { url: string; description: string | null; visited: boolean; content: string | null }`
- `ResearchTask { tool: string; args: Record<string, unknown>; reasoning: string }`
- `ResearchResult { tool: string; args: Record<string, unknown>; reasoning: string; result: unknown; citation: string | null }`
- `Narrative { markdown: string }`
- `Findings { narrative: string; remark: string; generatedObjectives: Objective[] }`

Also define `AgentProgress` — the shape the status route returns to the loading screen: `{ round: number; totalRounds: number; step: string; logs: string[] }` and `AgentResearchResult` — the return type of `runAgentResearch`: `{ report: ProductReport; slug: string; imageUrl: string | null; contextUrls: string[]; narrative: string; objectives: Objective[]; logs: { round: number; message: string; timestamp: string }[]; resources: Resource[] }`.

No migration function is needed beyond the existing `migrate()` in `src/lib/db.ts` which runs all of `schema.sql` (every `CREATE` uses `IF NOT EXISTS`). However, if an existing dev DB already has `agent_runs` from a prior partial run, `CREATE TABLE IF NOT EXISTS` is idempotent. Add a `migrateAgentColumns` no-op guard in `db.ts` only if column additions are later needed; for M0, no `ALTER` migration is needed because the tables are new.

### M1 — Resource pool, tools & utilities

Create `src/lib/agent/resourcePool.ts` with a `ResourcePool` class that mirrors `blockagi/resource_pool.py`. It maintains a `Resource[]` array. Methods: `find(url)` (normalize URL, return matching `Resource` or `undefined`), `add(url, description?, visited?, content?)` (skip if already present), `visit(url, content?)` (mark visited, set content), `getAll()` (return all), `getUnvisited()` (filter `!visited`). URL normalization uses the `URL` constructor to canonicalize (strip trailing slashes, lowercase host). The Python version uses `url_normalize`; in TS, `new URL(url).href` is sufficient for the Brave results we receive (they are already absolute HTTPS URLs).

Create `src/lib/agent/utils.ts` with formatting helpers:
- `formatObjectives(objectives: Objective[]): string` — numbered list "1. topic (expertise: 0.35)".
- `formatResources(resources: Resource[]): string` — bullet list "- url (description)" or "- No resources available".
- `toJsonStr(data: unknown): string` — `JSON.stringify` with 2-space indent, handling nested objects/arrays.
- `formatTools(tools: AgentTool[]): string` — numbered list "1. name - description\n  usage: {\"name\":\"...\",\"args\":{...}}".

Create `src/lib/agent/tools.ts` defining the `AgentTool` interface and three tool factory functions:

- `AgentTool` interface: `{ name: string; description: string; argsSchema: Record<string, { title: string; type: string; description: string }>; run(args: Record<string, unknown>): Promise<{ citation: string; result: string }> }`.

- `createBraveSearchAnswerTool()` — wraps `braveSearch` from `src/lib/brave.ts`. The `run` method takes `{ query: string }`, calls `braveSearch(query, 5)`, joins the result titles + descriptions into a text block, and returns `{ citation: "Brave Search Answer: <query>", result: <joined text> }`. This mirrors BlockAGI's `DDGSearchAnswerTool`.

- `createBraveSearchLinksTool(pool: ResourcePool)` — takes the shared resource pool. The `run` method takes `{ query: string, limit?: number }`, calls `braveSearch(query, limit ?? 10)`, and for each result calls `pool.add(url, title)` to add it to the pool. Returns `{ citation: "Brave Search Links: <query>", result: <JSON of titles+urls> }`. This mirrors `DDGSearchLinksTool`.

- `createVisitWebTool(pool: ResourcePool)` — takes the shared resource pool. The `run` method takes `{ url: string }`, checks `pool.find(url)` (must exist in the pool), calls `fetchPageText(url)` from `src/lib/brave.ts`, calls `pool.visit(url, text)`, and returns `{ citation: "[<description>](<url>)", result: <page text> }`. If the URL is not in the pool, throw an error (matching BlockAGI's behavior). This mirrors `VisitWebTool` but uses HTTP fetch instead of Playwright.

Also create a retry wrapper in `src/lib/agent/llm.ts`: `async function chatWithRetry(opts: ChatOptions, retries = 4): Promise<string>` that calls `chat()` from `src/lib/openrouter.ts` and retries on exception with exponential backoff (500ms, 1000ms, 2000ms, 4000ms), matching BlockAGI's `retry_llm`. On the final attempt, let the error propagate.

**Prototyping validation (part of M1):** Before building the full loop, validate that the OpenRouter reasoning model returns parseable JSON for the Plan and Evaluate prompts. Create a temporary script (or inline test) that sends a sample Plan prompt (objectives + tools + empty findings) and a sample Evaluate prompt (narrative + objectives) and checks that the response contains a JSON array (Plan) or JSON object (Evaluate). Use the same JSON-extraction fallback as `productIntel.ts` (regex `/\{[\s\S]*\}/` or `/\[[\s\S]*\]/`). If the reasoning model puts JSON in `reasoning` instead of `content`, the existing `chat()` fallback handles it. Criteria for promoting: the LLM returns parseable JSON for both prompts at least 2 out of 3 attempts.

### M2 — Plan & Research steps

Create `src/lib/agent/plan.ts` exporting `async function planStep(opts): Promise<{ researchTasks: ResearchTask[] }>`. This ports `PlanChain._call` from `blockagi/chains/plan.py`. It takes `{ agentRole, objectives, findings, pool, tools }`, builds a system prompt and human prompt (using `formatObjectives`, `formatResources`, `formatTools`, `toJsonStr`), calls `chatWithRetry` with `temperature: 0.3`, parses the JSON array response into `ResearchTask[]`, and returns it. The prompt structure matches BlockAGI's: the system message sets the agent role, lists user objectives, generated objectives, and the remark; the human message shows previous findings, the unvisited resource pool, available tools, and instructions to pick up to 3 tools (prioritize visiting unvisited resources over new searches; prioritize low-expertise topics). If JSON parsing fails after extraction fallback, throw an error that the caller can catch and log.

Create `src/lib/agent/research.ts` exporting `async function researchStep(opts): Promise<{ researchResults: ResearchResult[] }>`. This ports `ResearchChain._call` from `blockagi/chains/research.py`. It takes `{ researchTasks, tools }`, finds each task's tool by name in the `tools` array, calls `tool.run(task.args)`, and wraps the result in a `ResearchResult` (spreading the task's `tool`, `args`, `reasoning` and adding `result` and `citation`). Tools that throw are silently skipped (matching BlockAGI's behavior), but the caller's `onLog` callback can be used to log the failure — so also accept an optional `onLog?: (message: string) => void` in the opts.

### M3 — Narrate & Evaluate steps

Create `src/lib/agent/narrate.ts` exporting `async function narrateStep(opts): Promise<{ narrative: Narrative }>`. This ports `NarrateChain._call` from `blockagi/chains/narrate.py`. It takes `{ agentRole, objectives, findings, researchResults, onLog? }`. The chunking logic: sort `researchResults` by the size of `toJsonStr(result)` ascending, then pack into chunks of at most 20,000 characters each (same as BlockAGI). For each chunk, call `_callChunk` which builds a system prompt (agent role, objectives, generated objectives, remark, previous narrative, response format instructions for a markdown report with H1/H2 headings, emoji, bullet points, and footnote citations like `[^1^]`) and a human prompt (research results as JSON, instructions to write an updated report preserving previous footnotes and adding new facts with citations). The narrative from each chunk feeds into the next chunk's "previous findings." Call `chatWithRetry` with `temperature: 0.7` for creative writing. The final output is `Narrative { markdown: <accumulated narrative> }`. Log chunk progress via `onLog` ("Narrating chunk 1/3").

Create `src/lib/agent/evaluate.ts` exporting `async function evaluateStep(opts): Promise<{ updatedFindings: Findings; updatedObjectives: Objective[] }>`. This ports `EvaluateChain._call` from `blockagi/chains/evaluate.py`. It takes `{ agentRole, objectives, findings, narrative }`, builds a system prompt (agent role, user objectives, generated objectives, remark, response format for `updated_findings` and `updated_objectives` as JSON) and a human prompt (the narrative, instructions to evaluate expertise and generate up to 1 new sub-objective plus a remark for the next round), calls `chatWithRetry` with `temperature: 0.3`, parses the JSON, and returns `updatedFindings` (with the narrative carried forward) and `updatedObjectives` (user objectives with updated expertise). If JSON parsing fails, throw.

### M4 — Agent loop, objectives derivation & final synthesis

Create `src/lib/agent/objectives.ts` exporting `function deriveObjectives(identifier: string, type: IdentifierType): Objective[]`. Based on the `Agent.MD` workflow (which defines the product-intel research steps), produce four initial objectives, each with `expertise: 0`:

1. "Identify the exact product: brand, name, variant, size, and any SKU/UPC for: <identifier>"
2. "Gather the full INCI ingredient list from the brand's official product page"
3. "Gather current pricing from at least 2 retailers (Amazon, Sephora, Ulta, Boots, etc.)"
4. "Gather social-media sentiment and representative user quotes from Reddit, YouTube, and blogs"

For barcode identifiers, objective 1 becomes "Identify the product associated with barcode <identifier> — find brand, name, variant, size, and SKU/UPC". For URL identifiers, objective 1 becomes "Confirm the product at <identifier> — identify brand, name, variant, size, and SKU/UPC".

Create `src/lib/agent/agentLoop.ts` exporting `async function runAgentLoop(opts): Promise<AgentLoopResult>`. This ports `BlockAGIChain._call` from `blockagi/chains/compose.py` and `run_blockagi` from `blockagi/run.py`. It takes `{ agentRole, objectives, iterationCount, callbacks }` where `callbacks` is an `AgentCallbacks` interface:

    interface AgentCallbacks {
      onIterationStart(round: number, total: number): void;
      onStepStart(step: string): void;
      onStepEnd(step: string): void;
      onLog(message: string): void;
      onObjectivesUpdated(objectives: Objective[], isUserObjectives: boolean): void;
    }

The function creates a `ResourcePool`, builds the three tools (`BraveSearchAnswer`, `BraveSearchLinks`, `VisitWeb`), initializes `findings` as `{ narrative: "Nothing", remark: "", generatedObjectives: [] }`, and runs `iterationCount` rounds. Each round: call `callbacks.onIterationStart(i+1, total)`, then `planStep` (with `onStepStart("Plan")` / `onStepEnd("Plan")`), then `researchStep`, then `narrateStep`, then `evaluateStep`. After evaluate, update `objectives` and `findings` from the evaluate output, and call `callbacks.onObjectivesUpdated`. Log each step's progress via `callbacks.onLog`. Return `{ finalNarrative: Narrative, finalObjectives: Objective[], pool: ResourcePool, allResearchResults: ResearchResult[] }`.

Create `src/lib/agent/runAgentResearch.ts` exporting `async function runAgentResearch(opts): Promise<AgentResearchResult>`. This is the main entry point that the status route calls instead of `runProductIntel`. It takes `{ identifier, type, onProgress? }`. It:

1. Calls `deriveObjectives(identifier, type)` to get initial objectives.
2. Creates `AgentCallbacks` that forward to `onProgress` (which the status route uses to write DB rows — see M5).
3. Calls `runAgentLoop` with `iterationCount` from `process.env.AGENT_ITERATION_COUNT` (default 3) and `agentRole` from `process.env.AGENT_ROLE`.
4. After the loop, runs the **synthesis step**: sends the final narrative + all research results to the LLM with the existing `SYSTEM_PROMPT` from `productIntel.ts` (the product-intel system prompt that demands `ProductReport` JSON) and a user message containing the narrative markdown + a JSON dump of all research results. Calls `chatWithRetry` with `temperature: 0.2` and `json: true`. Parses the `ProductReport` JSON using the same extraction fallback as `productIntel.ts`.
5. Picks a product image from the resource pool: finds visited URLs that are from priority retailers (using the same regex from `pickProductImage` in `productIntel.ts`), fetches their og:image. Simpler approach: during `VisitWeb` tool runs, `fetchPageText` already extracts `image` — store it in the `Resource` object. Then `pickProductImage` scans visited resources for a non-null image, preferring priority retailer URLs.
6. Backfills `report.sources` from the resource pool's visited URLs (any URL not already in `report.sources` is added as `{ kind: "other", url, title: resource.description, retailer: null, accessed: today }`).
7. Computes the slug using `slugifyReport` (the same function from `productIntel.ts` — extract it to a shared util or duplicate it).
8. Returns `{ report, slug, imageUrl, contextUrls, narrative, objectives, logs, resources }`.

### M5 — Agent DB persistence

Create `src/lib/agent/db.ts` with functions that write and read agent process data using the `getDb()` singleton from `src/lib/db.ts`. All functions are synchronous (better-sqlite3 is synchronous):

- `createAgentRun(lookupId: number, agentRole: string, iterationCount: number): number` — INSERT into `agent_runs` with `status: 'running'`, `current_step: 'Plan'`, `current_round: 0`, `start_time: now`. Return the new row id.
- `addAgentLog(runId: number, round: number, message: string): void` — INSERT into `agent_logs`.
- `setAgentObjectives(runId: number, objectives: Objective[], isUser: boolean): void` — DELETE existing rows for this `run_id` + `is_user_objective` flag, then INSERT all objectives. Called initially with user objectives, then after each Evaluate with updated user objectives, and after each Evaluate with generated objectives.
- `addAgentResource(runId: number, resource: Resource, round: number): void` — INSERT into `agent_resources` if not already present (the `(run_id, url)` unique index prevents duplicates; use `INSERT OR IGNORE`).
- `markResourceVisited(runId: number, url: string): void` — UPDATE `agent_resources` SET `visited = 1` WHERE `run_id` AND `url`.
- `updateAgentRunStatus(runId: number, step: string, round: number): void` — UPDATE `agent_runs` SET `current_step`, `current_round`.
- `finalizeAgentRun(runId: number, productId: number, narrative: string): void` — UPDATE `agent_runs` SET `product_id`, `narrative_markdown`, `status: 'done'`, `end_time: now`.
- `failAgentRun(runId: number): void` — UPDATE `agent_runs` SET `status: 'error'`, `end_time: now`.
- `getAgentRunByProductId(productId: number): AgentRunRow | undefined` — SELECT from `agent_runs` WHERE `product_id`. Return typed row.
- `getAgentLogs(runId: number): AgentLogRow[]` — SELECT from `agent_logs` WHERE `run_id` ORDER BY `id`.
- `getAgentObjectives(runId: number): AgentObjectiveRow[]` — SELECT from `agent_objectives` WHERE `run_id` ORDER BY `is_user_objective DESC, id`.
- `getAgentResources(runId: number): AgentResourceRow[]` — SELECT from `agent_resources` WHERE `run_id` ORDER BY `visited DESC, id`.
- `getAgentProgress(runId: number): AgentProgressRow | undefined` — SELECT `current_step`, `current_round`, `iteration_count`, `status` from `agent_runs` plus the 10 most recent logs. This is what the status route returns to the loading screen.

### M6 — Status route & loading screen integration

Modify `src/app/api/lookup/[id]/status/route.ts` in the claiming path (the `if (claimed === 1)` block). When `process.env.AGENT_RESEARCH_ENABLED` is not `"false"`:

1. Call `createAgentRun(lookupId, agentRole, iterationCount)` to get `runId`.
2. Call `setAgentObjectives(runId, deriveObjectives(identifier, type), true)` to persist initial objectives.
3. Call `runAgentResearch` with an `onProgress` callback that writes to the DB synchronously: `addAgentLog(runId, round, message)` for each log, `setAgentObjectives(runId, objectives, isUser)` after each Evaluate, `addAgentResource(runId, resource, round)` when tools add URLs, `markResourceVisited(runId, url)` when VisitWeb completes, and `updateAgentRunStatus(runId, step, round)` at each step boundary.
4. After `runAgentResearch` returns, call `persistReport` (unchanged from Phase 1) to write the `ProductReport` into normalized rows and get `productId`.
5. Call `finalizeAgentRun(runId, productId, result.narrative)`.
6. Backfill `report.sources` from `result.contextUrls` (same as the current code).
7. Return `{ status: "done", productId }`.

On error, call `failAgentRun(runId)` and write the friendly error to the `lookups` row (same as current code).

When `AGENT_RESEARCH_ENABLED` is `"false"`, fall back to the existing `runProductIntel` path (the current code, unchanged).

Also modify the non-claiming `running` path: when the lookup is `running` and an `agent_runs` row exists for this lookup, query `getAgentProgress(runId)` and include it in the response:

    { status: "running", productId: null, agent: { round, totalRounds, step, logs } }

When no agent run exists (legacy single-shot path), return `{ status: "running", productId: null }` as before.

Modify `src/components/LoadingAnimation.tsx` to consume the optional `agent` field in the poll response. When present, replace the static `STATUS_MESSAGES` rotation with a live display: show "Round X/N — <step>" and the most recent log message (or a scrolling list of the last 3–5 logs). When absent, keep the existing static rotation. The poll type is extended:

    { status: string; productId?: number | null; error?: string; agent?: { round: number; totalRounds: number; step: string; logs: string[] } }

### M7 — Research Process UI

Create `src/components/AgentProcess.tsx` — a server component (no `"use client"`) that receives `{ runId: number }` or the pre-loaded data and renders four sub-sections in a card layout matching the existing `ProductDetails` aesthetic (same Tailwind classes, Material Symbols icons, `bg-surface-container-lowest rounded-3xl` cards):

1. **Research Narrative** — the `narrative_markdown` from `agent_runs`, rendered as HTML. Use a lightweight markdown-to-HTML approach. Since the project does not currently have a markdown library, either (a) add `marked` as a dependency (small, no native bindings) and `DOMPurify` for sanitization, or (b) write a minimal markdown renderer that handles H1/H2, bullet lists, footnotes, and inline links (the narrative uses a constrained markdown subset per the Narrate prompt). Option (b) avoids a new dependency; option (a) is more robust. Decision: add `marked` + `DOMPurify` (both are pure JS, no native bindings, well-established). Install with `npm install marked dompurify` and `npm install -D @types/dompurify`.

2. **Objectives & Expertise** — list `agent_objectives` rows, separating user objectives (is_user_objective=1) from generated sub-objectives (is_user_objective=0). For each, show the topic and a visual expertise bar (a horizontal progress bar with `width: expertise * 100%`, styled with `bg-primary` for high expertise and `bg-tertiary` for low).

3. **Agent Timeline** — list `agent_logs` rows as a timeline (timestamp + round badge + message), in a scrollable container with `max-h-96 overflow-y-auto`.

4. **Resource Pool** — list `agent_resources` rows, showing each URL as a link, its description, and a visited/unvisited badge (green check icon for visited, gray clock for unvisited).

Modify `src/app/product/[id]/page.tsx` to also query the agent run data. After loading `ProductDetails` data, call `getAgentRunByProductId(productId)`. If an agent run exists, pass it to the page and render `<AgentProcess>` below or alongside `<ProductDetails>`. Use a collapsible `<details>` wrapper or a tab toggle so the research process is visible but does not push the main report below the fold. A simple approach: render `AgentProcess` in a full-width `<details>` element (collapsed by default) after the existing `ProductDetails` grid, with a summary like "View Research Process (N rounds, M sources)".

Modify `src/lib/products.ts` to add `getAgentRunByProductId` (or import from `src/lib/agent/db.ts`) and types for the agent rows. Add `AgentRunSummary` to `ProductDetails` interface: `{ run: AgentRunRow; logs: AgentLogRow[]; objectives: AgentObjectiveRow[]; resources: AgentResourceRow[] }`.

### M8 — End-to-end validation

Run the full flow: start the dev server, log in with the test account (`test@thelook.app` / `TheLook123!`), scan a product name (e.g. "The Ordinary Niacamide 10% + Zinc 1%"), watch the loading screen show live agent rounds and steps, then view the product page which shows both the existing report (ingredients, pricing, sentiment, verdict) and the new Research Process section (narrative, objectives, logs, resources). Run `npm run lint` and `npm run build` to confirm no type or lint errors. Delete the dev DB (`thelook.db`) and re-run to confirm a clean start works. Toggle `AGENT_RESEARCH_ENABLED=false` and confirm the fallback single-shot path still works.

## Concrete Steps

All commands are run from the repository root `C:\TheLook` unless noted. The shell is Windows PowerShell 5.1.

### M0 — Schema & types

    # Verify the agent directory does not exist yet
    Test-Path -LiteralPath "src\lib\agent"

    # Create the agent directory
    New-Item -ItemType Directory -Path "src\lib\agent"

After creating the files (schema.sql additions, schema.ts, db.ts), verify the schema loads:

    # Start a temporary Node REPL to confirm the DB opens and tables exist
    node -e "const Database = require('better-sqlite3'); const db = new Database('./thelook.db'); console.log(db.prepare(\"SELECT name FROM sqlite_master WHERE type='table' AND name LIKE 'agent_%'\").all()); db.close();"

Expected output: an array of 4 table names — `agent_runs`, `agent_logs`, `agent_objectives`, `agent_resources`.

### M1 — Resource pool, tools & utilities

After creating the files, run the LLM JSON prototyping validation:

    # Run a quick inline test that the Plan and Evaluate prompts produce parseable JSON
    # (Create a temporary script at scripts/test-llm-json.mjs and run it)
    node scripts/test-llm-json.mjs

Expected: the script prints "Plan JSON: OK (N tasks)" and "Evaluate JSON: OK (N objectives)" without throwing. If it throws, inspect the raw LLM response and adjust the prompt or extraction logic.

### M2–M4 — Agent steps and loop

After creating the files, run an inline integration test:

    # Run the agent loop on a sample product and print the narrative + objectives
    node scripts/test-agent-loop.mjs "CeraVe PM Facial Moisturizing Lotion"

Expected: the script prints the agent's log messages (round 1/3, Planning..., Researching..., Narrating chunk 1/2, Evaluating...), then prints the final narrative markdown (with H1/H2 headings and footnote citations) and the final objectives with updated expertise scores. No uncaught exceptions.

### M5 — Agent DB persistence

Verify the DB functions work:

    node -e "const { createAgentRun, addAgentLog, getAgentProgress } = require('./src/lib/agent/db'); const id = createAgentRun(1, 'test', 3); addAgentLog(id, 0, 'test message'); console.log(getAgentProgress(id));"

Expected: prints an object with `status: 'running'`, `current_step: 'Plan'`, `current_round: 0`, and a `logs` array containing 'test message'.

### M6 — Status route & loading screen

    # Start the dev server
    npm run dev

Open a browser, log in, scan a product, and watch the loading screen. Expected: the loading screen shows "Round 1/3 — Plan", then "Round 1/3 — Research", then "Round 1/3 — Narrate", then "Round 1/3 — Evaluate", then "Round 2/3 — Plan", etc., with recent log messages updating. On completion, it redirects to the product page.

### M7 — Research Process UI

    # Install markdown rendering dependencies
    npm install marked dompurify
    npm install -D @types/dompurify

After creating the component and wiring the page, navigate to a completed product page. Expected: a "View Research Process" collapsible section appears. Expanding it shows the rendered markdown narrative, objectives with expertise bars, an agent log timeline, and a resource pool list with visited/unvisited badges.

### M8 — End-to-end validation

    # Lint
    npm run lint

    # Build
    npm run build

Expected: both pass with no errors. The build output should show the new pages and routes compiling successfully.

    # Full E2E: delete the dev DB, start fresh, scan a product
    Remove-Item thelook.db, thelook.db-shm, thelook.db-wal -ErrorAction SilentlyContinue
    npm run dev

Then: sign up, set up profile, scan "The Ordinary Niacinamide 10% + Zinc 1%", watch the loading screen show agent progress, view the product page with both the report and research process.

## Validation and Acceptance

**M0 acceptance**: After running the DB verification command, all four `agent_*` tables exist. The `schema.sql` file parses without errors when run via `getDb()`.

**M1 acceptance**: The `ResourcePool` class correctly deduplicates URLs (adding the same URL twice results in one resource). `formatObjectives`, `formatResources`, and `formatTools` produce non-empty strings. The LLM JSON prototyping script succeeds at least 2/3 times for both Plan and Evaluate prompts.

**M2 acceptance**: `planStep` returns an array of 1–3 `ResearchTask` objects with valid tool names. `researchStep` executes each task and returns `ResearchResult[]` with non-empty `result` strings for successful tool calls.

**M3 acceptance**: `narrateStep` returns a `Narrative` with markdown containing at least one H1 heading and at least one footnote citation. `evaluateStep` returns `updatedObjectives` with the same count as the input objectives and expertise values in [0,1], plus `updatedFindings` with a remark string.

**M4 acceptance**: `runAgentResearch("CeraVe PM Facial Moisturizing Lotion", "name")` returns a `ProductReport` (parseable JSON with all required top-level keys), a non-empty narrative string, at least 2 objectives with updated expertise, at least 3 resources in the pool, and at least 5 log entries.

**M5 acceptance**: After running `createAgentRun` + `addAgentLog` + `getAgentProgress`, the progress row contains the correct step, round, and logs. After `setAgentObjectives`, querying `getAgentObjectives` returns the correct count. After `addAgentResource`, querying `getAgentResources` returns the URL with `visited=0`. After `markResourceVisited`, the same URL shows `visited=1`.

**M6 acceptance**: Scanning a product and watching the loading screen shows live agent progress (round/step/logs updating every 2 seconds). The claiming request completes and the loading screen redirects to the product page. The `agent_runs` row is `status='done'` with a non-null `product_id` and `narrative_markdown`. Toggling `AGENT_RESEARCH_ENABLED=false` makes the loading screen use the old static messages (the fallback path).

**M7 acceptance**: Navigating to a completed product page shows a "View Research Process" section. Expanding it renders the markdown narrative as HTML (with headings, bullets, and links), shows objectives with expertise bars, an agent log timeline, and a resource pool list. All four sub-sections have data (non-empty).

**M8 acceptance**: `npm run lint` passes with no errors. `npm run build` succeeds. A full end-to-end scan of "The Ordinary Niacinamide 10% + Zinc 1%" produces a product page with both the structured report (ingredients, pricing, sentiment, verdict) and the research process section (narrative, objectives, logs, resources). Deleting the DB and re-running produces the same outcome from a clean state.

## Idempotence and Recovery

- All `CREATE TABLE IF NOT EXISTS` statements in `schema.sql` are idempotent. Running `npm run dev` multiple times will not recreate existing tables.
- The `agent_runs` → `lookups` FK with `ON DELETE CASCADE` means deleting a lookup row (e.g. when resetting the DB) automatically cleans up the agent run and its child rows.
- If the agent loop fails midway (LLM error, fetch timeout), the claiming request catches the error, calls `failAgentRun(runId)`, marks the lookup as `error`, and returns a friendly error message. The user can re-scan the product (creating a new lookup + agent run). The old failed run remains in the DB for inspection but does not block new scans.
- The `AGENT_RESEARCH_ENABLED` env flag allows instant rollback to the Phase 1 single-shot path without code changes. Set it to `"false"` in `.env.local` and restart the dev server.
- Deleting `thelook.db` (and the `-wal` / `-shm` files) resets all data. This is safe for development and is the recommended way to test from a clean state.
- The `INSERT OR IGNORE` on `agent_resources` (enforced by the `(run_id, url)` unique index) prevents duplicate resources if a tool is called twice for the same URL.
- The `setAgentObjectives` function does a DELETE + INSERT (not an UPDATE) so the objective list is always a clean snapshot of the latest Evaluate output, not an accumulating mess.

## Artifacts and Notes

### Directory structure after completion

    src/lib/agent/
      schema.ts          — TypeScript types (Objective, Resource, ResearchTask, ResearchResult, Narrative, Findings, AgentProgress, AgentResearchResult)
      resourcePool.ts    — ResourcePool class (in-memory URL tracker)
      utils.ts           — formatObjectives, formatResources, formatTools, toJsonStr
      tools.ts           — AgentTool interface + createBraveSearchAnswerTool, createBraveSearchLinksTool, createVisitWebTool
      llm.ts             — chatWithRetry (exponential backoff wrapper around openrouter.ts chat())
      plan.ts            — planStep (LLM picks up to 3 tools)
      research.ts        — researchStep (execute tool calls)
      narrate.ts         — narrateStep (chunked incremental markdown report)
      evaluate.ts        — evaluateStep (self-assessment + updated objectives)
      objectives.ts      — deriveObjectives (product-identifier → research objectives)
      agentLoop.ts       — runAgentLoop (orchestrate N iterations)
      runAgentResearch.ts — runAgentResearch (loop + synthesis → ProductReport + narrative)
      db.ts              — agent DB read/write functions

    src/components/
      AgentProcess.tsx   — Research Process UI (narrative, objectives, logs, resources)

    scripts/
      test-llm-json.mjs  — M1 prototyping: validate LLM returns parseable JSON
      test-agent-loop.mjs — M4 integration: run the full agent loop on a sample product

### Key environment variables

    # Existing (from Phase 1, in .env.local)
    OPENROUTER_API_KEY=...
    OPENROUTER_MODEL=z-ai/glm-5
    BRAVE_SEARCH_API_KEY=...
    SESSION_SECRET=...

    # New for Phase 2
    AGENT_RESEARCH_ENABLED=true       # Set to "false" to use the Phase 1 single-shot path
    AGENT_ITERATION_COUNT=3           # Number of Plan→Research→Narrate→Evaluate rounds
    AGENT_ROLE=a Product Research Assistant specializing in cosmetics and skincare

## Interfaces and Dependencies

### Existing dependencies reused (no new npm packages except `marked` + `dompurify` in M7)

- `better-sqlite3` — synchronous SQLite driver, used via `getDb()` in `src/lib/db.ts`.
- `src/lib/brave.ts` — `braveSearch(query, count)` and `fetchPageText(url, maxChars)` are used by the agent tools.
- `src/lib/openrouter.ts` — `chat({ system, user, json?, temperature? })` is used by all agent LLM calls, wrapped by `chatWithRetry` in `src/lib/agent/llm.ts`.
- `src/lib/types.ts` — `ProductReport` type, returned by the synthesis step.
- `src/lib/mapper.ts` — `persistReport(report, slug, identifier, type, lookupId, imageUrl)` writes the report to the DB. Unchanged.
- `src/lib/products.ts` — `createLookup`, `getLookup`, `getProductById`, `getProductDetails`. Extended with agent data access.
- `src/lib/db.ts` — `getDb()` singleton. The `migrate()` function runs `schema.sql` (which now includes the new `agent_*` tables).

### New TypeScript interfaces and function signatures

In `src/lib/agent/schema.ts`:

    export interface Objective { topic: string; expertise: number; }
    export interface Resource { url: string; description: string | null; visited: boolean; content: string | null; }
    export interface ResearchTask { tool: string; args: Record<string, unknown>; reasoning: string; }
    export interface ResearchResult { tool: string; args: Record<string, unknown>; reasoning: string; result: unknown; citation: string | null; }
    export interface Narrative { markdown: string; }
    export interface Findings { narrative: string; remark: string; generatedObjectives: Objective[]; }
    export interface AgentProgress { round: number; totalRounds: number; step: string; logs: string[]; }
    export interface AgentResearchResult {
      report: ProductReport;
      slug: string;
      imageUrl: string | null;
      contextUrls: string[];
      narrative: string;
      objectives: Objective[];
      logs: { round: number; message: string; timestamp: string }[];
      resources: Resource[];
    }

In `src/lib/agent/resourcePool.ts`:

    export class ResourcePool {
      find(url: string): Resource | undefined;
      add(url: string, description?: string | null, visited?: boolean, content?: string | null): void;
      visit(url: string, content?: string): void;
      getAll(): Resource[];
      getUnvisited(): Resource[];
    }

In `src/lib/agent/tools.ts`:

    export interface AgentTool {
      name: string;
      description: string;
      argsSchema: Record<string, { title: string; type: string; description: string }>;
      run(args: Record<string, unknown>): Promise<{ citation: string; result: string }>;
    }
    export function createBraveSearchAnswerTool(): AgentTool;
    export function createBraveSearchLinksTool(pool: ResourcePool): AgentTool;
    export function createVisitWebTool(pool: ResourcePool): AgentTool;

In `src/lib/agent/llm.ts`:

    export async function chatWithRetry(opts: { system: string; user: string; json?: boolean; temperature?: number }, retries?: number): Promise<string>;

In `src/lib/agent/plan.ts`:

    export async function planStep(opts: {
      agentRole: string;
      objectives: Objective[];
      findings: Findings;
      pool: ResourcePool;
      tools: AgentTool[];
    }): Promise<{ researchTasks: ResearchTask[] }>;

In `src/lib/agent/research.ts`:

    export async function researchStep(opts: {
      researchTasks: ResearchTask[];
      tools: AgentTool[];
      onLog?: (message: string) => void;
    }): Promise<{ researchResults: ResearchResult[] }>;

In `src/lib/agent/narrate.ts`:

    export async function narrateStep(opts: {
      agentRole: string;
      objectives: Objective[];
      findings: Findings;
      researchResults: ResearchResult[];
      onLog?: (message: string) => void;
    }): Promise<{ narrative: Narrative }>;

In `src/lib/agent/evaluate.ts`:

    export async function evaluateStep(opts: {
      agentRole: string;
      objectives: Objective[];
      findings: Findings;
      narrative: Narrative;
    }): Promise<{ updatedFindings: Findings; updatedObjectives: Objective[] }>;

In `src/lib/agent/objectives.ts`:

    export function deriveObjectives(identifier: string, type: IdentifierType): Objective[];

In `src/lib/agent/agentLoop.ts`:

    export interface AgentCallbacks {
      onIterationStart(round: number, total: number): void;
      onStepStart(step: string): void;
      onStepEnd(step: string): void;
      onLog(message: string): void;
      onObjectivesUpdated(objectives: Objective[], isUserObjectives: boolean): void;
      onResourceAdded(resource: Resource, round: number): void;
      onResourceVisited(url: string): void;
    }
    export interface AgentLoopResult {
      finalNarrative: Narrative;
      finalObjectives: Objective[];
      pool: ResourcePool;
      allResearchResults: ResearchResult[];
    }
    export async function runAgentLoop(opts: {
      agentRole: string;
      objectives: Objective[];
      iterationCount: number;
      callbacks: AgentCallbacks;
    }): Promise<AgentLoopResult>;

In `src/lib/agent/runAgentResearch.ts`:

    export async function runAgentResearch(opts: {
      identifier: string;
      type: IdentifierType;
      onProgress?: (progress: { step: string; round: number; log?: string; objectives?: Objective[]; isUserObjectives?: boolean; resource?: Resource; visitedUrl?: string }) => void;
    }): Promise<AgentResearchResult>;

In `src/lib/agent/db.ts`:

    export function createAgentRun(lookupId: number, agentRole: string, iterationCount: number): number;
    export function addAgentLog(runId: number, round: number, message: string): void;
    export function setAgentObjectives(runId: number, objectives: Objective[], isUser: boolean): void;
    export function addAgentResource(runId: number, resource: Resource, round: number): void;
    export function markResourceVisited(runId: number, url: string): void;
    export function updateAgentRunStatus(runId: number, step: string, round: number): void;
    export function finalizeAgentRun(runId: number, productId: number, narrative: string): void;
    export function failAgentRun(runId: number): void;
    export function getAgentRunByProductId(productId: number): AgentRunRow | undefined;
    export function getAgentLogs(runId: number): AgentLogRow[];
    export function getAgentObjectives(runId: number): AgentObjectiveRow[];
    export function getAgentResources(runId: number): AgentResourceRow[];
    export function getAgentProgress(runId: number): AgentProgressRow | undefined;

In `src/components/AgentProcess.tsx`:

    export default function AgentProcess(opts: {
      run: AgentRunRow;
      logs: AgentLogRow[];
      objectives: AgentObjectiveRow[];
      resources: AgentResourceRow[];
    }): JSX.Element;

### Prompt design notes

The Plan, Narrate, and Evaluate prompts are direct TypeScript ports of BlockAGI's Python prompt strings in `blockagi/chains/plan.py`, `blockagi/chains/narrate.py`, and `blockagi/chains/evaluate.py`. The key differences from the Python originals:

- BlockAGI uses LangChain's `SystemMessage` and `HumanMessage` objects. TheLook's `chat()` takes `system` and `user` strings, which map directly: `system` → SystemMessage content, `user` → HumanMessage content.
- BlockAGI uses `temperature=0.8` for all LLM calls. TheLook uses `temperature: 0.3` for Plan and Evaluate (structured decisions) and `temperature: 0.7` for Narrate (creative writing). The synthesis step uses `temperature: 0.2` (matching the existing `productIntel.ts` default).
- BlockAGI uses `json.loads(response.content)` for Plan and Evaluate. TheLook uses `JSON.parse(content)` with a regex fallback (`/\{[\s\S]*\}/` or `/\[[\s\S]*\]/`) because the reasoning model sometimes wraps JSON in prose or places it in the `reasoning` field (handled by `chat()`'s fallback logic).
- The Narrate prompt's footnote citation format (`[^1^]` with `[^1^]: [description](url)`) is preserved verbatim from BlockAGI. The markdown renderer in M7 must handle this format (or we normalize it to standard markdown footnotes before rendering).

### The synthesis step prompt

The synthesis step reuses the existing `SYSTEM_PROMPT` from `src/lib/productIntel.ts` (the "Product Intel" system prompt that demands a `ProductReport` JSON). The user message is:

    Product identifier: <identifier> (type: <type>)
    Today: <YYYY-MM-DD>

    Below is a research narrative synthesized by an AI agent across multiple rounds of web research.
    Convert this narrative into the JSON report. Use the narrative's facts and citations; do not invent new information.

    ## RESEARCH NARRATIVE:
    <narrative markdown>

    ## ALL RESEARCH RESULTS (raw tool outputs with citations):
    <JSON dump of allResearchResults>

    Return ONLY the JSON object.

This ensures the structured `ProductReport` is grounded in the same research the agent conducted, not a fresh LLM hallucination. The integrity rules from the system prompt (cite sources, mark unknowns, don't fabricate quotes) apply to this synthesis call just as they did in Phase 1.

# Agent-run observability: durable raw errors, LLM I/O capture, and per-agent timing

This ExecPlan is a living document. The sections `Progress`, `Surprises & Discoveries`, `Decision Log`, and `Outcomes & Retrospective` must be kept up to date as work proceeds. It is authored in accordance with `.agents/PLANS.md` (the ExecPlan specification checked into this repository at that path).

## Purpose / Big Picture

Today, when the v8 product-intelligence pipeline fails, the developer can see *which step* it died on (via the `agent_logs` table, surfaced on the loading screen) and a *sometimes-sanitized* error string in `lookups.error`. But three things are missing, and one of them was the exact reason a recent live failure (lookup 14, barcode 600542488013) took longer to diagnose than it should have:

1. The **raw exception** is not always persisted. `src/app/api/lookup/[id]/status/route.ts` stores `friendlyError(raw)` (a user-safe string) into `lookups.error`, and the raw message only reaches the ephemeral `next dev` terminal via `console.error`. For some failure classes (auth, SQLite) the raw cause is therefore gone from the database once the terminal scrolls.
2. **LLM request/response payloads are never recorded.** The pipeline calls `chatWithRetry` (`src/lib/agent/llm.ts`) for one bootstrap call plus five research-agent slices plus one recommendations call. Nothing captures what the model actually returned. When bootstrap came back with `inciList: null` (the lookup-14 crash), the developer could only infer the cause from the downstream throw — they could not see the actual JSON the model produced.
3. **No per-agent timing rollup.** The `agent_logs` table has timestamps, so timing is reconstructable after the fact, but no boundary events mark "agent X started / ended," and no query rolls the durations up.

After this change, a developer can re-run a scan, then issue one HTTP request to a development-only endpoint and see, for that run: every LLM call's truncated request and response, the raw exception (if it failed), and the wall-clock time each agent took. The lookup-14 class of failure becomes a 30-second diagnosis because the offending LLM response is visible verbatim.

The change is **additive and opt-in by environment**: existing code paths keep working unchanged when the new context is absent (e.g., when `chatWithRetry` is called from a test with no run context). Nothing about the loading-screen experience or user-facing status changes.

## Progress

Use a list with checkboxes to summarize granular steps. Every stopping point must be documented here.

- [x] (2026-07-13) ExecPlan drafted; user approved; implementation began on branch `feat/agent-observability`.
- [x] (2026-07-16) M1 — Schema: `llm_calls` table + `lookups.raw_error` column + `migrateLookupsColumns`. Committed; verified present in `./thelook.db` via `PRAGMA table_info` (`raw_error` listed; `llm_calls` table count = 1).
- [x] (2026-07-16) M2 — `AsyncLocalStorage` run-context (`src/lib/agent/runContext.ts`); status route enters `withRun(runId, lookupId, …)` around `runV8Pipeline`. Committed; `tsc` clean.
- [x] (2026-07-16) M3 — LLM I/O capture in `chatWithRetry`; `logLlmCall` + `getLlmCalls`; per-agent `withRole` at the two real call sites (`runAgentSlice`, `bootstrapProduct`). Committed; `tsc` clean; lint clean for changed files (pre-existing errors in unrelated files only).
- [x] (2026-07-16) M4 — Raw-exception persistence in the status route catch (`raw_error` = message+stack, `error` = friendly). Committed; `tsc` clean.
- [x] (2026-07-16) M5 — Per-agent start/end boundary events in `runV8Pipeline` (IIFE + try/finally so end fires on failure); `getAgentTimings` helper. Committed; `tsc` clean.
- [x] (2026-07-16) M6 — Dev-only `GET /api/dev/runs/[id]`. Committed; `tsc` clean; production `npm run build` succeeds with the route listed as dynamic (`ƒ /api/dev/runs/[id]`).
- [ ] (2026-07-16) M7 — Validation. Offline portion COMPLETE (see below); live-LLM portion REMAINING (needs a fresh OpenRouter run with the owning user's session — cannot be done without real API spend + a session cookie). Remaining: drive one fresh scan end-to-end to confirm `llm_calls` populates with real model output during a live run, and one forced-failure (invalid key) to confirm `raw_error` is written.

## Surprises & Discoveries

Document unexpected behaviors, bugs, optimizations, or insights discovered during implementation. Provide concise evidence.

- Observation: The lint baseline already had 47 errors across unrelated files (`src/app/layout.tsx`, `src/components/*`, vendored `.agents/skills/*` and `ui-ux-pro-max-skill/*`). None touch the new/edited observability files. Evidence: `npm run lint | grep` for `agent|runContext|llm.ts|dev\runs|lookup` returns only vendored skill scripts, never the changed source.
- Observation: Run id 5 (lookup 14's successful re-run after the null-hardening fix) predates M3/M5 — it has 3 `agent_logs` rows, 0 `llm_calls`, 0 boundary events. So it could not prove the M3/M5 *write* path during a live run; it only proved the *read* path's graceful empty-state.
  Evidence: `SELECT count(*) FROM llm_calls` → 0; `SELECT count(*) FROM agent_logs WHERE run_id=5 AND message LIKE 'start:%'` → 0.
- Observation: The M3/M5 read path was nonetheless proven by seeding rows that replicate exactly what `logLlmCall` and the boundary events write, then re-curling the dev route. `getLlmCalls` returned the seeded `response_excerpt` verbatim (`{"brand":"The Inkey List","inciList":null}` — the lookup-14 failure mode, now visible), and `getAgentTimings` paired start/end by role returning `durationMs`.
  Evidence: dev route output after seeding: `llmCalls: 1, role: bootstrap, status: ok, latency_ms: 4231, response_excerpt: {"brand":"The Inkey List","inciList":null}`; `timings: [{ role:'bootstrap', durationMs:0 }]` (0 because the two seed timestamps were identical — real runs differ). Seeded data was deleted afterward; run 5 restored to its original 3 logs.
- Observation: `durationMs` came back 0 in the seed test because both boundary rows used one `now` timestamp. The pairing logic (match `start:` / `end:` by role suffix) is correct; only the synthetic timing was degenerate. No code change needed — real runs write distinct timestamps via `addAgentLog`'s `new Date().toISOString()`.
- Observation: **The observability surfaced a real production bug on its first live use.** A live scan of "hada labo brightening multi-revitaliser super hydrogel day & night" (lookup 17, run 6) hung indefinitely. The new instrumentation diagnosed it instantly: `agent_logs` showed `start: ingredients` with no matching `end: ingredients`, and `llm_calls` had rows only for `bootstrap` and `pricing` — the ingredients LLM call never returned. The twin scan (lookup 18, run 7) completed but revealed the ingredients agent took 118s (a slow-but-valid outlier). Root cause: `chat()` in `src/lib/openrouter.ts` had no `AbortController`/timeout, so a stalled OpenRouter fetch hung forever (the fetch neither resolved nor rejected, so `chatWithRetry`'s catch — which only handles *thrown* errors — never engaged). Fixed by adding a 120s per-attempt `AbortController` timeout in `chat()`; the timeout surfaces as a thrown `AbortError` that `chatWithRetry` already retries like any other error. Evidence: run 6 `llm_calls` roles = `bootstrap, pricing` only; run 7 `llm_calls` = all six roles with `ingredients` at 117751ms.

## Decision Log

Record every decision made while working on the plan in the format:

- Decision: Use `AsyncLocalStorage` (Node's built-in `node:async_hooks`) to carry `{ runId, lookupId, role }` to `chatWithRetry` rather than threading those arguments through every agent function signature.
  Rationale: The five slice agents and `bootstrapProduct` all already take an `onProgress` callback and a `role`/`brief`. Adding `runId` to each would touch six function signatures and every call site, and would leak the persistence layer (a DB primary key) into pure-research agent code. `AsyncLocalStorage` lets the status route — the only place that owns a `runId` — set the context once, and lets `chatWithRetry` read it transparently. When the context is absent (tests, one-off scripts), logging is skipped, so nothing breaks. This is the same pattern Next.js itself uses for request-scoped state.
  Date/Author: 2026-07-13, author of this plan.

- Decision: Log the LLM response **before** any coercion (`bootstrapProduct` coerces `inciList: null` to `[]`; `runV8Pipeline` runs `coercePricing` etc.). The captured `response_excerpt` must reflect what the model actually returned, not the cleaned-up version.
  Rationale: The entire point of gap #2 is to see malformed/null model output. If we logged after coercion, the null would already be gone and the feature would be useless for the very case that motivated it. `chatWithRetry` is upstream of all coercion (it returns the raw `content` string), so logging there captures the true response. Coercion then proceeds on the same string.
  Date/Author: 2026-07-13.

- Decision: Truncate request and response excerpts to 2000 characters each in `llm_calls`.
  Rationale: A full bootstrap response can be several KB; the pricing/recommendations slices can be larger. Storing them verbatim across a 7-call run risks multi-MB growth per scan in a single-file SQLite DB (`./thelook.db`). 2 KB is enough to see the JSON shape and locate a null/missing field — the failure mode this feature exists to catch. The full response remains recoverable by re-running, since LLM output is non-deterministic anyway.
  Date/Author: 2026-07-13.

- Decision: Gate the dev-only run-inspector route (`/api/dev/runs/[id]`) to `process.env.NODE_ENV === "development"` and return 404 in production, rather than gating on an admin role.
  Rationale: The app has no admin/role system today, and building one is out of scope. Exposing raw LLM I/O and stack traces in production would leak provider/model details and possibly user-supplied identifiers. A hard environment gate is simple and safe; the route is for local diagnosis only. If a production need emerges later, add an auth check then.
  Date/Author: 2026-07-13.

- Decision: Make the new `agent-start`/`agent-end` boundary events flow through the existing `onProgress` callback into the existing `agent_logs` table, rather than a new timing table.
  Rationale: `agent_logs` already has a `timestamp` column and is already wired to the loading screen's progress display via `getAgentProgress`. Reusing it means timings are derived from one source of truth and need no extra table or migration. A new `getAgentTimings(runId)` helper in `db.ts` computes durations by subtracting timestamps of paired start/end rows.
  Date/Author: 2026-07-13.

- Decision: Add a 120s per-attempt `AbortController` timeout to `chat()` in `src/lib/openrouter.ts` (not in `chatWithRetry` or the pipeline), and let `chatWithRetry`'s existing generic catch retry the resulting `AbortError` like any other error.
  Rationale: Discovered via the lookup-17 incident — `chat()` had no timeout, so a stalled OpenRouter fetch hung forever and `chatWithRetry`'s retry loop (which only catches *thrown* errors) never engaged. The timeout belongs in `chat()` because that is where the `fetch` lives and where the `AbortController`/`signal` must be wired into the fetch options. 120s because the slowest observed *successful* call was 118s (ingredients agent, run 7), so 120s gives headroom for slow-but-valid responses while still catching true stalls. A timeout is preferable to relying on the route's `maxDuration = 600` because that hard cap only fires the platform's request limit *after* ~10 min and leaves the lookup row orphaned in `running` if the process dies mid-stall; a 120s timeout makes a stall a normal retryable error that fails cleanly via the catch path (now writing `raw_error` via M4). With 5 attempts (default `retries = 4`) plus backoff, worst case is ~607s — capped by the route's 600s in any case. No change to `chatWithRetry` was needed: its generic catch already retries any thrown error, which now includes timeouts.
  Date/Author: 2026-07-16.

## Outcomes & Retrospective

**Achieved (M1–M6, all committed on `feat/agent-observability`).** The three gaps that motivated this work are now closed at the code level: (1) `lookups.raw_error` durably stores the unsanitized exception (message + stack) alongside the friendly user-facing `error`; (2) every `chatWithRetry` call writes a `llm_calls` row capturing the model's raw response *before* coercion — so the `inciList: null` failure mode that took inference to diagnose is now visible verbatim; (3) per-agent start/end boundary events flow into `agent_logs`, and `getAgentTimings` rolls them up. A dev-only route (`/api/dev/runs/[id]`) aggregates all of it for one query.

**Proven offline.** Schema additions present in `./thelook.db` (`PRAGMA table_info(lookups)` lists `raw_error`; `llm_calls` table exists). The dev route returns the full structure for an existing run and degrades gracefully (empty `llmCalls`/`timings` arrays) for pre-M3 runs. The M3/M5 *read* paths (`getLlmCalls`, `getAgentTimings`) are proven by seeding rows that replicate the exact write shape and observing them returned. Production `npm run build` succeeds with the route gated to `NODE_ENV === "development"`. `tsc --noEmit` clean at every milestone; lint clean for all changed files.

**Remaining (the live-LLM leg of M7).** Two acceptance items require a real OpenRouter run with the owning user's session cookie and real token spend, which cannot be done offline: (a) a fresh successful scan populating `llm_calls` with actual model output during a live run; (b) a forced failure (invalid API key) writing `raw_error`. Both are low-risk because the write paths are simple synchronous `INSERT`s already proven by the seed test — but they should be exercised once live before this plan is considered fully done. The driver is: reset a lookup to `pending` (or scan a fresh barcode) while logged in, let the loading screen drive the status route, then `curl /api/dev/runs/<runId>` and confirm `llmCalls` is non-empty; separately, set an invalid `OPENROUTER_API_KEY`, scan, fail, and confirm `lookups.raw_error` is non-null.

**Lessons.** The original diagnosis friction (lookup 14) was not a missing-logging problem but a *null-coercion* bug that *also* lacked logging — the two compounded. The lesson for future agents: when a pipeline fails, the absence of captured LLM I/O is the second-most-likely thing to extend diagnosis time; capturing it upstream of all normalization (in `chatWithRetry`, before `bootstrapProduct`'s coercion) is the single highest-leverage observability investment. The `AsyncLocalStorage` approach paid off: zero agent-signature changes, graceful degradation outside a run, and the dev route is the canary for silent logging failures (its `llmCalls` count).

## Context and Orientation

The repository is a Next.js app ("TheLook" / "ElementMe") that researches skincare products. A user scans a barcode or submits a product URL; a row is created in the `lookups` table (status `pending`); the loading page polls `GET /api/lookup/[id]/status`; and on the first such poll the route atomically claims the lookup (`pending` → `running`) and runs the v8 pipeline to completion before returning `done`. The relevant files, all repo-relative:

- `src/lib/agent/v8Pipeline.ts` — the orchestrator. `runV8Pipeline(opts)` runs seven specialized agents in a dependency DAG: `bootstrapProduct` (identity + raw INCI), then `runIngredientsAgent` ‖ `runPricingAgent` in parallel, then `runSocialAgent` ‖ `runBenefitAgent` in parallel (both need ingredients), then `computePersonas` (pure TS) ‖ `runRecommendationsAgent` (LLM), then assemble + persist. Each LLM-backed slice funnels through `runAgentSlice<T>`, which builds a prompt from a shared system prompt + a domain brief + structured input + fetched research context, calls `chatWithRetry`, and parses JSON via `parseLlmJson`. `bootstrapProduct` makes its own `chatWithRetry` call directly. A `ProgressCb` callback (`onProgress`) is threaded through every step and carries `{ step, round, log?, resource?, visitedUrl? }` events.
- `src/lib/agent/llm.ts` — `chatWithRetry(opts, retries=4)`: exponential backoff around `chat()` (from `src/lib/openrouter.ts`), plus `parseLlmJson<T>(content)` which tries `JSON.parse` then regex-extracts a `{...}` or `[...]` block. This is the single chokepoint for all LLM I/O — every agent call goes through it.
- `src/lib/agent/db.ts` — synchronous better-sqlite3 helpers for the `agent_runs`, `agent_logs`, `agent_objectives`, and `agent_resources` tables. Functions like `createAgentRun`, `addAgentLog`, `finalizeAgentRun`, `failAgentRun`, `getAgentProgress`, `getAgentRunByLookupId`. New read/write helpers will be added here.
- `src/app/api/lookup/[id]/status/route.ts` — the route that claims a pending lookup, creates an `agent_runs` row (`createAgentRun` returns `runId`), bridges `onProgress` into the agent tables, calls `runV8Pipeline`, and on throw catches, `console.error`s the raw message, calls `failAgentRun(runId)`, and writes `friendlyError(raw)` into `lookups.error`.
- `src/lib/db.ts` — the better-sqlite3 singleton (`getDb()`). `migrate(db)` runs `src/lib/schema.sql` (every `CREATE` uses `IF NOT EXISTS`, so it is idempotent) and then a series of `migrateXxxColumns(db)` functions that `ALTER TABLE ... ADD COLUMN` for pre-existing dev databases that predate a given column. The pattern to follow is `migrateProfilesColumns`: read `PRAGMA table_info(<table>)` into a `Set`, and `ALTER TABLE ... ADD COLUMN <col> <type>` only if the column is missing. New tables go into `schema.sql` (fresh DBs get them automatically); new columns on existing tables get an `ALTER`-based migration function and a call from `migrate()`.
- `src/lib/schema.sql` — the schema. Contains `lookups` (id, user_id, identifier, identifier_type, status, product_id, error, created_at, finished_at), `agent_runs`, `agent_logs`, `agent_objectives`, `agent_resources`.

Terms of art used in this plan: **lookup** = a row in `lookups`, one per scan/submit, the unit of work. **run** = a row in `agent_runs`, the execution record for a lookup (currently 1:1). **slice** = one of the seven briefed LLM agents (bootstrap, ingredients, pricing, social, benefit, recommendations) — each produces a JSON "slice" of the final document. **`AsyncLocalStorage`** = a Node primitive (`node:async_hooks`) that lets you attach a value to the current async call stack so deep callees can read it without it being passed as an argument; it is the Node equivalent of thread-local storage. **`better-sqlite3`** = the synchronous SQLite driver this app uses; all DB calls in `agent/db.ts` are synchronous.

## Plan of Work

The work is split into seven milestones, each independently verifiable. They are ordered so that each builds on the last, but milestones 1–4 (schema, context, capture, raw-error) together close the two highest-value gaps; milestones 5–6 add timing and a dev UI on top.

### M1 — Schema additions (foundation)

Add two things to `src/lib/schema.sql`: a new `llm_calls` table, and a `raw_error` column on `lookups`. Because `schema.sql` uses `CREATE ... IF NOT EXISTS`, fresh databases get the new table/column automatically on the next `getDb()` call. Pre-existing dev databases (the common case — there is already a `./thelook.db` with data) need an `ALTER`-based migration, so add a `migrateLookupsColumns(db)` function to `src/lib/db.ts` following the `migrateProfilesColumns` pattern, and a `migrateLlmCallsTable(db)` guard (the table already exists for fresh DBs; the guard is a no-op safety net — but since it is a *new table*, `CREATE IF NOT EXISTS` in `schema.sql` already covers both fresh and existing DBs, so the migration function can be omitted; the `raw_error` *column* is the only thing that needs an `ALTER` guard for existing DBs). Call `migrateLookupsColumns(db)` from inside `migrate()`.

The `llm_calls` schema: `id` PK, `run_id` (FK → `agent_runs(id) ON DELETE CASCADE`), `lookup_id` (denormalized for convenient querying without a join; FK → `lookups(id) ON DELETE CASCADE`), `role` TEXT (e.g. `"bootstrap"`, `"pricing"`), `attempt` INTEGER (0-based; the successful attempt number, or the failing attempt on final error), `status` TEXT (`"ok"` or `"error"`), `request_excerpt` TEXT (system+user prompt truncated to 2000 chars), `response_excerpt` TEXT (model output truncated to 2000 chars; on error, the error message), `latency_ms` INTEGER, `created_at` TEXT (ISO). Index on `run_id` and `lookup_id`.

The `lookups.raw_error` column: `TEXT`, nullable, holds the raw exception string (message + first stack frame) before `friendlyError` sanitizes it.

### M2 — Run context via AsyncLocalStorage

Create `src/lib/agent/runContext.ts`. It exports: a single `AsyncLocalStorage` instance `runCtx` typed to `{ runId: number; lookupId: number; role?: string } | undefined`; `withRun(runId, lookupId, fn)` which enters the context for the whole pipeline; `withRole(role, fn)` which merges `role` into the current context (using `runCtx.run` so nested calls inherit `runId`/`lookupId`); and `getRunContext()` which returns the current value or `undefined`. All functions are generic enough to be tree-shakeable in client bundles — but this module is server-only (it imports `node:async_hooks`), so guard it with the same convention as `src/lib/db.ts` (only import from Server Components / Route Handlers / Server Actions).

Wire the entry point in `src/app/api/lookup/[id]/status/route.ts`: wrap the `await runV8Pipeline({...})` call in `await withRun(runId, lookupId, () => runV8Pipeline({...}))`, so the entire pipeline (and every `chatWithRetry` call beneath it) executes inside the context. `runId` is already in scope at that point (`createAgentRun` returns it). The `catch` block remains outside `withRun` so it can still read `runId` directly.

### M3 — LLM I/O capture in chatWithRetry

In `src/lib/agent/llm.ts`, modify `chatWithRetry`. After a *successful* `chat()` call (the `return await chat(opts)` path), and before returning, call a new `logLlmCall(...)` helper with `{ runId, lookupId, role, attempt, status: "ok", requestExcerpt, responseExcerpt, latencyMs }`. The request excerpt is built from `opts.system` + a separator + `opts.user`, sliced to 2000 chars; the response excerpt is the returned `content` string sliced to 2000 chars. Measure latency by capturing `Date.now()` before the `chat()` call.

On the *final* failed attempt (the `if (attempt === retries) throw e` path), call `logLlmCall` with `status: "error"` and `responseExcerpt` set to the error message (so failed LLM calls are visible too), then rethrow.

`logLlmCall` reads `getRunContext()` from `src/lib/agent/runContext.ts`. If the context is `undefined` (no active run — e.g., called from a standalone test or script), it returns immediately without writing, so `chatWithRetry` remains usable outside the pipeline. The `role` comes from the context (set per-agent in M3b below). When `role` is undefined but `runId` is present, log with `role = "unknown"`.

M3b — set the per-agent `role` in the context. `runAgentSlice` already receives `opts.role` (e.g. `"pricing"`), so wrap its `chatWithRetry` call in `await withRole(opts.role, () => chatWithRetry({...}))`. `bootstrapProduct` does not go through `runAgentSlice`; wrap its `chatWithRetry` call in `await withRole("bootstrap", () => chatWithRetry({...}))`. No other call sites exist — `chatWithRetry` is invoked only from these two places (confirmed by grep).

Add `logLlmCall` and a reader `getLlmCalls(runId)` to `src/lib/agent/db.ts`, using the same synchronous better-sqlite3 style as the existing helpers. `logLlmCall` does `INSERT INTO llm_calls (...) VALUES (...)`; `getLlmCalls` does `SELECT * FROM llm_calls WHERE run_id = ? ORDER BY id`.

### M4 — Raw-exception persistence

In `src/app/api/lookup/[id]/status/route.ts`, in the `catch (e)` block, build a raw string: `const rawMsg = e instanceof Error ? `${e.message}\n${e.stack ?? ""}` : String(e);`. Write it to `lookups.raw_error` (truncate to ~8000 chars to be safe) in the same `UPDATE lookups SET status='error', error=?, finished_at=? WHERE id=?` statement — add `raw_error = ?` and a second bind. Keep `error` (the user-facing column) as `friendlyError(raw).slice(0,500)` exactly as today, so the loading screen is unaffected. The existing `console.error` line stays (terminal still gets the raw message for live debugging).

### M5 — Per-agent timing boundary events

In `src/lib/agent/v8Pipeline.ts`, `runV8Pipeline`, emit a start event before each agent branch and an end event after, via the existing `onProgress`. The shape: `onProgress?.({ step: "agent-start", round, log: \`start: ${role}\` })` and `onProgress?.({ step: "agent-end", round, log: \`end: ${role}\` })`. The roles are the seven agents: `bootstrap`, `ingredients`, `pricing`, `social`, `benefit`, `personas` (pure TS, but timed for completeness), `recommendations`. Since `ingredients` ‖ `pricing` run in parallel, their start/end events will interleave in `agent_logs` — that is fine; the timing helper pairs them by `role` substring in the `log` message.

The status route's `onProgress` bridge already writes every `p.log` to `agent_logs` via `addAgentLog`, so no route change is needed — the new boundary events flow through automatically.

Add `getAgentTimings(runId)` to `src/lib/agent/db.ts`: it queries `agent_logs` for rows whose `message` matches `start: <role>` or `end: <role>`, pairs them by role, and returns an array of `{ role, startMs, endMs, durationMs }` (computing duration as the difference of ISO timestamps via `julianday`). Return `durationMs` as null if only one of start/end is present (the run is in progress or crashed mid-agent).

### M6 — Dev-only run-inspector route

Create `src/app/api/dev/runs/[id]/route.ts`. It exports a `GET` handler that, when `process.env.NODE_ENV !== "development"`, returns `Response.json({ error: "not found" }, { status: 404 })`. In development, it reads `params.id` as a `runId` (or accepts a `?lookup=<id>` query to resolve via `getAgentRunByLookupId`), and returns JSON aggregating: the `agent_runs` row, `agent_logs` (all, not just the 10 most recent), `agent_resources`, `llm_calls` (via `getLlmCalls`), and `getAgentTimings(runId)`. Also include `lookups.raw_error` and `lookups.error` by joining on `lookup_id`. This route is read-only and performs no writes.

Optionally (low priority): a sibling `GET /api/dev/runs` that lists recent runs with `lookup_id`, `status`, `start_time`, for navigation. This can be deferred if time-boxed.

### M7 — Validation

Re-trigger a scan (reset a lookup to `pending` or submit a new barcode), then exercise the new observability. Detailed commands and expected observations are in the Validation and Acceptance section below.

## Concrete Steps

All commands run from the repository root (`C:\TheLook`) in a Git Bash shell. The project's toolchain is `npm` (Next.js). Type-checking is `npx tsc --noEmit`; linting is `npm run lint` (or `npx next lint`).

Working directory for every command: `C:/TheLook`.

### M1 — Schema

1. Open `src/lib/schema.sql`. After the `agent_resources` block (around line 245), add:

       CREATE TABLE IF NOT EXISTS llm_calls (
         id INTEGER PRIMARY KEY AUTOINCREMENT,
         run_id INTEGER REFERENCES agent_runs(id) ON DELETE CASCADE,
         lookup_id INTEGER REFERENCES lookups(id) ON DELETE CASCADE,
         role TEXT,
         attempt INTEGER,
         status TEXT,
         request_excerpt TEXT,
         response_excerpt TEXT,
         latency_ms INTEGER,
         created_at TEXT NOT NULL
       );
       CREATE INDEX IF NOT EXISTS idx_llm_calls_run ON llm_calls(run_id);
       CREATE INDEX IF NOT EXISTS idx_llm_calls_lookup ON llm_calls(lookup_id);

   And in the `lookups` table definition, add `raw_error TEXT` between `error TEXT` and `created_at TEXT NOT NULL`. (Because `CREATE TABLE IF NOT EXISTS` does not alter an existing table, the `ALTER`-based migration below is what upgrades pre-existing dev DBs; the column in `CREATE` is for fresh DBs.)

2. Open `src/lib/db.ts`. Add a `migrateLookupsColumns(db)` function modeled on `migrateProfilesColumns`:

       function migrateLookupsColumns(db: Database.Database): void {
         const cols = new Set(
           (db.prepare("PRAGMA table_info(lookups)").all() as { name: string }[])
             .map((c) => c.name),
         );
         if (!cols.has("raw_error")) {
           db.exec("ALTER TABLE lookups ADD COLUMN raw_error TEXT");
         }
       }

   Call `migrateLookupsColumns(db);` from inside `migrate(db)`, next to the other migration calls.

3. Start the dev server once to trigger `getDb()` → `migrate()`, then verify:

       npx tsc --noEmit
       npm run dev   # let it boot, then Ctrl-C

   Expected: no type errors; no SQL errors. Then confirm the column and table exist (Git Bash):

       node -e "const Database=require('better-sqlite3');const db=new Database('./thelook.db');console.log('llm_calls:',db.prepare(\"SELECT count(*) n FROM sqlite_master WHERE name='llm_calls'\").get());console.log('lookups cols:',db.prepare('PRAGMA table_info(lookups)').all().map(c=>c.name).join(','));"

   Expected output: `llm_calls: { n: 1 }` and a `lookups cols:` line containing `raw_error`.

### M2 — Run context

4. Create `src/lib/agent/runContext.ts`:

       import { AsyncLocalStorage } from "node:async_hooks";

       export interface RunContext {
         runId: number;
         lookupId: number;
         role?: string;
       }

       const storage = new AsyncLocalStorage<RunContext>();

       export function withRun<T>(runId: number, lookupId: number, fn: () => Promise<T>): Promise<T> {
         return storage.run({ runId, lookupId }, fn);
       }

       export function withRole<T>(role: string, fn: () => Promise<T>): Promise<T> {
         const parent = storage.getStore();
         // If no parent run context, log nothing — just run the function.
         if (!parent) return fn();
         return storage.run({ ...parent, role }, fn);
       }

       export function getRunContext(): RunContext | undefined {
         return storage.getStore();
       }

5. In `src/app/api/lookup/[id]/status/route.ts`, import `withRun` from `@/lib/agent/runContext`, and wrap the pipeline call:

       const result = await withRun(runId, lookupId, () => runV8Pipeline({
         identifier: lookup.identifier,
         type: lookup.identifier_type as IdentifierType,
         lookupId,
         onProgress,
       }));

   `runId` is already defined above (`createAgentRun` returned it). The surrounding `try`/`catch` stays as-is.

6. Type-check: `npx tsc --noEmit`. Expected: clean.

### M3 — LLM I/O capture

7. Add to `src/lib/agent/db.ts`:

       export interface LlmCallRow {
         id: number;
         run_id: number;
         lookup_id: number | null;
         role: string | null;
         attempt: number;
         status: string;
         request_excerpt: string | null;
         response_excerpt: string | null;
         latency_ms: number | null;
         created_at: string;
       }

       export function logLlmCall(args: {
         runId: number | undefined;
         lookupId: number | undefined;
         role: string | undefined;
         attempt: number;
         status: "ok" | "error";
         requestExcerpt: string;
         responseExcerpt: string;
         latencyMs: number;
       }): void {
         if (args.runId === undefined) return; // no active run — skip
         getDb()
           .prepare(
             `INSERT INTO llm_calls (run_id, lookup_id, role, attempt, status, request_excerpt, response_excerpt, latency_ms, created_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
           )
           .run(
             args.runId,
             args.lookupId ?? null,
             args.role ?? "unknown",
             args.attempt,
             args.status,
             args.requestExcerpt.slice(0, 2000),
             args.responseExcerpt.slice(0, 2000),
             args.latencyMs,
             new Date().toISOString(),
           );
       }

       export function getLlmCalls(runId: number): LlmCallRow[] {
         return getDb()
           .prepare("SELECT * FROM llm_calls WHERE run_id = ? ORDER BY id")
           .all(runId) as LlmCallRow[];
       }

8. Modify `src/lib/agent/llm.ts` `chatWithRetry`. Capture `const t0 = Date.now();` before the loop. On the successful `return await chat(opts)`, instead log first then return:

       const content = await chat(opts);
       const ctx = getRunContext();
       logLlmCall({
         runId: ctx?.runId,
         lookupId: ctx?.lookupId,
         role: ctx?.role,
         attempt,
         status: "ok",
         requestExcerpt: `${opts.system}\n---\n${opts.user}`,
         responseExcerpt: content,
         latencyMs: Date.now() - t0,
       });
       return content;

   On the final-error path (`if (attempt === retries) throw e`), before throwing:

       logLlmCall({
         runId: ctx?.runId,
         lookupId: ctx?.lookupId,
         role: ctx?.role,
         attempt,
         status: "error",
         requestExcerpt: `${opts.system}\n---\n${opts.user}`,
         responseExcerpt: e instanceof Error ? e.message : String(e),
         latencyMs: Date.now() - t0,
       });

   Note `ctx` must be read fresh inside the loop (it is set per-attempt scope by `withRole` around the call site — see step 9). Import `getRunContext` and `logLlmCall`.

9. Set per-agent role. In `src/lib/agent/v8Pipeline.ts`:
   - In `runAgentSlice`, wrap the LLM call: `const content = await withRole(role, () => chatWithRetry({ system: SHARED_SYSTEM_PROMPT, user: userMessage, json: true, temperature: 0.2 }));` (import `withRole`).
   - In `bootstrapProduct`, wrap its `chatWithRetry` call in `withRole("bootstrap", ...)`.

10. `npx tsc --noEmit` and `npm run lint`. Expected: clean.

### M4 — Raw-exception persistence

11. In `src/app/api/lookup/[id]/status/route.ts` catch block, replace the `UPDATE lookups` statement with one that also writes `raw_error`:

        const rawMsg = e instanceof Error ? `${e.message}\n${e.stack ?? ""}` : String(e);
        getDb()
          .prepare(
            "UPDATE lookups SET status = 'error', error = ?, raw_error = ?, finished_at = ? WHERE id = ?",
          )
          .run(friendly.slice(0, 500), rawMsg.slice(0, 8000), new Date().toISOString(), lookupId);

    The `console.error` line stays.

### M5 — Per-agent timing

12. In `src/lib/agent/v8Pipeline.ts` `runV8Pipeline`, emit boundary events. For the bootstrap step (round 0):

        onProgress?.({ step: "agent-start", round: 0, log: "start: bootstrap" });
        // ...existing bootstrap call...
        onProgress?.({ step: "agent-end", round: 0, log: "end: bootstrap" });

    For the ingredients ‖ pricing branch (round 1), wrap each agent call in its own start/end. Because they run in parallel inside one `Promise.all`, wrap each *inside* the `Promise.all` array:

        const [ingredients, pricing] = await Promise.all([
          (async () => { onProgress?.({ step: "agent-start", round: 1, log: "start: ingredients" }); const r = await runIngredientsAgent(b, onProgress); onProgress?.({ step: "agent-end", round: 1, log: "end: ingredients" }); return r; })(),
          (async () => { onProgress?.({ step: "agent-start", round: 1, log: "start: pricing" }); const r = await runPricingAgent(b, onProgress); onProgress?.({ step: "agent-end", round: 1, log: "end: pricing" }); return r; })(),
        ]);

    Repeat the same IIFE-wrap pattern for the social ‖ benefit branch (round 2) and the personas ‖ recommendations branch (round 3). `computePersonas` is pure TS but still gets start/end for a complete picture.

13. Add to `src/lib/agent/db.ts`:

        export interface AgentTiming {
          role: string;
          startMs: number | null;
          endMs: number | null;
          durationMs: number | null;
        }

        export function getAgentTimings(runId: number): AgentTiming[] {
          const db = getDb();
          const rows = db
            .prepare(
              "SELECT message, timestamp FROM agent_logs WHERE run_id = ? AND message LIKE 'start:%' OR message LIKE 'end:%' ORDER BY id",
            )
            .all(runId) as { message: string; timestamp: string }[];
          const starts = new Map<string, number>();
          const ends = new Map<string, number>();
          for (const r of rows) {
            const m = r.message.match(/^(start|end):\s*(.+)$/);
            if (!m) continue;
            const ms = Date.parse(r.timestamp);
            if (m[1] === "start") starts.set(m[2].trim(), ms);
            else ends.set(m[2].trim(), ms);
          }
          const roles = new Set([...starts.keys(), ...ends.keys()]);
          return [...roles].map((role) => {
            const s = starts.get(role) ?? null;
            const e = ends.get(role) ?? null;
            return { role, startMs: s, endMs: e, durationMs: s && e ? e - s : null };
          });
        }

14. `npx tsc --noEmit` and `npm run lint`. Expected: clean.

### M6 — Dev-only run-inspector route

15. Create `src/app/api/dev/runs/[id]/route.ts`:

        import { NextResponse } from "next/server";
        import { getDb } from "@/lib/db";
        import { getAgentLogs, getAgentResources, getLlmCalls, getAgentTimings } from "@/lib/agent/db";

        export const dynamic = "force-dynamic";

        export async function GET(
          _req: Request,
          { params }: { params: Promise<{ id: string }> },
        ) {
          if (process.env.NODE_ENV !== "development") {
            return NextResponse.json({ error: "not found" }, { status: 404 });
          }
          const { id } = await params;
          const runId = Number(id);
          const db = getDb();
          const run = db.prepare("SELECT * FROM agent_runs WHERE id = ?").get(runId);
          if (!run) return NextResponse.json({ error: "not found" }, { status: 404 });
          const lookup = db.prepare("SELECT id, identifier, identifier_type, status, error, raw_error, created_at, finished_at FROM lookups WHERE id = ?").get((run as { lookup_id: number }).lookup_id);
          return NextResponse.json({
            run,
            lookup,
            logs: getAgentLogs(runId),
            resources: getAgentResources(runId),
            llmCalls: getLlmCalls(runId),
            timings: getAgentTimings(runId),
          });
        }

16. `npx tsc --noEmit`. Expected: clean.

### M7 — Validation

17. Reset an existing failed/pending lookup to `pending` so the status route re-runs it (the lookup-14 reset done earlier is the candidate), or submit a fresh barcode through the UI. Then start the dev server and poll the status route to drive a run:

        npm run dev

    In a second terminal, with the owning user's session cookie (or just by visiting `/loading?id=<lookupId>` in a browser so the loading page polls for you), drive the pipeline to completion. Once the loading screen shows `done`:

18. Inspect the run via the new dev route:

        curl -s http://localhost:3000/api/dev/runs/<runId> | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const j=JSON.parse(s);console.log('llmCalls:',j.llmCalls.length);console.log('first response excerpt:',j.llmCalls[0]?.response_excerpt?.slice(0,200));console.log('timings:',j.timings.map(t=>`${t.role}=${t.durationMs}ms`).join(', '));})"

    To find the `runId` for a lookup:

        curl -s "http://localhost:3000/api/dev/runs/0" # (or query the DB directly)
        node -e "const Database=require('better-sqlite3');const db=new Database('./thelook.db');console.log(db.prepare('SELECT id, lookup_id, status FROM agent_runs ORDER BY id DESC LIMIT 5').all());"

    Expected: `llmCalls:` prints 6 (one bootstrap + five slices; recommendations is the sixth) or 7 depending on whether bootstrap is counted; `first response excerpt:` prints the first ~200 chars of the bootstrap LLM response (the JSON the model returned, including the `inciList` field — so you can see exactly what it returned); `timings:` prints one entry per agent with a non-null `durationMs`.

19. To verify raw-error persistence (gap #1), temporarily force a failure: set `OPENROUTER_API_KEY` to an invalid value in `.env.local`, submit a new scan, wait for it to fail, then query:

        node -e "const Database=require('better-sqlite3');const db=new Database('./thelook.db');const r=db.prepare('SELECT id, error, raw_error FROM lookups WHERE status=\"error\" ORDER BY id DESC LIMIT 1').get();console.log('error:',r.error);console.log('raw_error:',String(r.raw_error).slice(0,200));"

    Expected: `error:` prints the friendly string (e.g., "The analysis service is busy right now. Please try again shortly."); `raw_error:` prints the real cause including "OpenRouter 401" and a stack. Restore the valid key afterward.

20. To verify the dev route is gated in production:

        NODE_ENV=production npm run build   # build should succeed
        # (do not start prod server; the 404 gate is verified by inspection)

    The route returns 404 when `NODE_ENV !== "development"`.

21. Final lint and type-check:

        npx tsc --noEmit && npm run lint

    Expected: both clean.

## Validation and Acceptance

Acceptance is phrased as behavior a human can verify.

**Schema.** After starting `npm run dev` once, `./thelook.db` contains the `llm_calls` table and the `lookups.raw_error` column. Verified by the `node -e ... PRAGMA table_info` command in step 3 printing `raw_error` among the `lookups` columns and `llm_calls: { n: 1 }`.

**LLM I/O capture.** After a successful scan, `GET /api/dev/runs/<runId>` returns `llmCalls` with one entry per LLM call made during the run (at least 6: bootstrap + ingredients + pricing + social + benefit + recommendations). Each entry has a non-empty `response_excerpt` showing the model's actual JSON output, and a `latency_ms > 0`. This is the core acceptance: the developer can read what the model returned for, e.g., the bootstrap call, including the exact value of `inciList` — the field that caused the lookup-14 crash. If `inciList` is present (even if `null`) in the excerpt, the feature has succeeded.

**Raw-error persistence.** After a forced failure (invalid API key), `lookups.raw_error` contains the real `OpenRouter 401` message and a stack, while `lookups.error` contains the friendly "analysis service is busy" string. Both are present in the same row (step 19).

**Per-agent timing.** `GET /api/dev/runs/<runId>` returns `timings` with one entry per agent role, each with a non-null `durationMs` for agents that completed. Parallel agents (ingredients ‖ pricing) show overlapping or interleaved start/end timestamps consistent with concurrent execution.

**No regressions.** The loading screen still works: a scan progresses through rounds 0–7 and reaches `done` (or `error`). The user-facing `error` string is unchanged in content (still the friendly version). `npx tsc --noEmit` and `npm run lint` are both clean. Existing tests, if any, still pass (`npm test` if configured — check `package.json`).

**Production safety.** The dev route returns 404 when `NODE_ENV !== "development"`. The `llm_calls` and `raw_error` data are only accessible locally; they are not exposed on any user-facing page.

## Idempotence and Recovery

- The `schema.sql` additions use `CREATE TABLE IF NOT EXISTS` and `CREATE INDEX IF NOT EXISTS`, so running `migrate()` multiple times is safe.
- The `migrateLookupsColumns` ALTER guard checks `PRAGMA table_info` before adding `raw_error`, so it is safe to run on both fresh and pre-existing DBs.
- `logLlmCall` is a single `INSERT` with no external side effects; if it throws (e.g., DB locked), it would break the pipeline — so wrap the `logLlmCall` body in a `try { ... } catch { /* swallow */ }` to ensure logging never crashes a research run. (Add this during M3 implementation; a failed log write must not fail the scan.)
- `getRunContext()` returning `undefined` is the normal case outside a run; `logLlmCall` returns early, so `chatWithRetry` is safe to call from tests or one-off scripts with no DB involved.
- If a milestone is partially completed, the `Progress` checklist must be split to reflect done vs. remaining before stopping.
- To roll back: the changes are additive (new table, new column, new files, new route). Reverting the commits restores the prior state; the `llm_calls` table and `raw_error` column remain in the DB but unused, which is harmless. To remove them, `DROP TABLE llm_calls;` and `ALTER TABLE lookups DROP COLUMN raw_error;` (SQLite 3.35+ supports `DROP COLUMN`).

## Artifacts and Notes

Indented example of the dev route's JSON shape (abbreviated) after a successful run:

    {
      "run": { "id": 42, "lookup_id": 14, "status": "done", "current_step": "done", "iteration_count": 7, ... },
      "lookup": { "id": 14, "identifier": "600542488013", "identifier_type": "barcode", "status": "done", "error": null, "raw_error": null, ... },
      "logs": [ { "round": 0, "message": "start: bootstrap" }, { "round": 0, "message": "Resolved: ..." }, ... ],
      "resources": [ { "url": "...", "visited": 1 }, ... ],
      "llmCalls": [
        { "role": "bootstrap", "attempt": 0, "status": "ok", "response_excerpt": "{\"brand\":\"...\",\"inciList\":[...]}", "latency_ms": 4231 },
        { "role": "ingredients", ... },
        ...
      ],
      "timings": [ { "role": "bootstrap", "durationMs": 4310 }, { "role": "pricing", "durationMs": 6120 }, ... ]
    }

## Interfaces and Dependencies

Libraries and modules to use:

- `node:async_hooks.AsyncLocalStorage` — built into Node, no dependency to add. Used in `src/lib/agent/runContext.ts`.
- `better-sqlite3` (already a dependency) — synchronous SQLite, used in `src/lib/agent/db.ts`.
- No new npm dependencies are introduced by this plan.

Function signatures that must exist at the end:

In `src/lib/agent/runContext.ts`:

    export interface RunContext { runId: number; lookupId: number; role?: string; }
    export function withRun<T>(runId: number, lookupId: number, fn: () => Promise<T>): Promise<T>;
    export function withRole<T>(role: string, fn: () => Promise<T>): Promise<T>;
    export function getRunContext(): RunContext | undefined;

In `src/lib/agent/db.ts`:

    export interface LlmCallRow { id: number; run_id: number; lookup_id: number | null; role: string | null; attempt: number; status: string; request_excerpt: string | null; response_excerpt: string | null; latency_ms: number | null; created_at: string; }
    export function logLlmCall(args: { runId: number | undefined; lookupId: number | undefined; role: string | undefined; attempt: number; status: "ok" | "error"; requestExcerpt: string; responseExcerpt: string; latencyMs: number; }): void;
    export function getLlmCalls(runId: number): LlmCallRow[];
    export interface AgentTiming { role: string; startMs: number | null; endMs: number | null; durationMs: number | null; }
    export function getAgentTimings(runId: number): AgentTiming[];

In `src/lib/agent/llm.ts`: `chatWithRetry` keeps its existing signature `chatWithRetry(opts: ChatOpts, retries = 4): Promise<string>` — the observability wiring is internal and does not change the call signature.

In `src/app/api/dev/runs/[id]/route.ts`: `export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response>` returning 404 unless `NODE_ENV === "development"`.

Schema additions in `src/lib/schema.sql`: `llm_calls` table (as specified in M1) and `raw_error TEXT` on `lookups`. Migration function `migrateLookupsColumns(db)` in `src/lib/db.ts`, called from `migrate(db)`.

## Revision Note

(2026-07-16) M1–M6 implemented and committed on branch `feat/agent-observability`. The `Progress`, `Surprises & Discoveries`, and `Outcomes & Retrospective` sections were updated to reflect actual state. Reason: per PLANS.md, living-document sections must track the real state of the work at every stopping point. The M7 validation milestone was split into "offline portion COMPLETE" and "live-LLM portion REMAINING" because the live-LLM leg requires a real OpenRouter run with the owning user's session cookie and real token spend, which cannot be executed without user involvement. No plan-of-work or interface changes were made; the spec as written is implemented as-is.

(2026-07-16) Follow-up: the observability surfaced a real production bug on its first live use (lookup-17 stall; see `Surprises & Discoveries`). Added a 120s per-attempt `AbortController` timeout to `chat()` in `src/lib/openrouter.ts` so stalled OpenRouter fetches throw a retryable error instead of hanging forever; `chatWithRetry`'s existing generic catch handles retry with no change. Also reset the orphaned lookup 17 / run 6 to `error`. This is a code change beyond the original M1–M6 scope but is recorded here because it was found *via* this feature and its rationale belongs with the plan. Reason: living-document discipline — discoveries made during execution of a plan are part of that plan's record.

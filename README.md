# TheLook — Skincare Product Intelligence

TheLook (brand name **ElementMe**) is a web app that lets you scan any skincare or cosmetics product — by barcode, name, or retailer URL — and get a deep, provenance-bearing intelligence report: ingredient analysis with evidence levels, pricing across retailers, social sentiment, benefit profiles, buyer-archetype personas, and a personalized match score against your clinical skin profile.

Under the hood, a **multi-agent LLM pipeline** (7 agents in a dependency DAG) runs live web research via Brave Search, then synthesizes each domain with a structured-output LLM call validated against Zod schemas. Two deterministic agents (personas + match score) are pure TypeScript.

## Features

- **Barcode / text / URL scan** — camera scanning via ZXing, or paste a product name / retailer link
- **Multi-agent research pipeline** — each agent does its own targeted Brave search + page fetch, then one synthesis LLM call with a domain-specific brief
- **Structured outputs** — all LLM calls use OpenRouter's `response_format: json_schema` (Zod-derived), so responses are schema-conformant by construction
- **Ingredient enrichment** — INCI list enriched with category, benefits, glossary links, and evidence levels (L1–L4) from a curated ingredient glossary
- **Social intelligence** — mention volume, sentiment, themes, and viral index with per-ingredient "chatter" badges
- **Benefit profile** — verified vs claimed efficacy scores across 5 fixed dimensions
- **Buyer personas** — 4 deterministic archetypes (hype-skeptic, high-ROI, purist, time-poor) with match percentages
- **Personalized match score** — 4-subscore weighted model (ingredient quality 30 / skin-type fit 25 / concern alignment 25 / tolerance risk 20) using your clinical profile, cached per product+user
- **Personalized recommendations** — alternative / complementary / budget picks re-computed with your profile
- **Observability** — every LLM call is logged with I/O excerpts and latency; the loading screen and product page show a live research narrative with fetched sources
- **Clinical profile** — Fitzpatrick phototype, skin type, concerns, conditions, allergies, lifestyle

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Framework | Next.js 16 (App Router) + React 19 |
| Language | TypeScript 5 |
| Database | SQLite via `better-sqlite3` (WAL mode) |
| LLM | OpenRouter (OpenAI-compatible API), default model `z-ai/glm-5` |
| Search | Brave Web Search API |
| Validation | Zod 4 (single source of truth for LLM output contracts) |
| Auth | `iron-session` (sealed cookies) + `bcryptjs` |
| Barcode | `@zxing/browser` + `@zxing/library` |
| Styling | Tailwind CSS v4 + Material Symbols |
| Markdown | `marked` (agent narrative rendering) |

## Getting Started

### Prerequisites

- Node.js 18+
- An OpenRouter API key ([get one here](https://openrouter.ai))
- A Brave Search API key ([get one here](https://brave.com/search/api/))

### Installation

```bash
git clone https://github.com/MATTLBNSTN/EleMe.git
cd EleMe
npm install
```

### Environment

Create a `.env.local` in the project root:

```env
OPENROUTER_API_KEY=sk-or-v1-...
OPENROUTER_BASE_URL=https://openrouter.ai/api/v1
OPENROUTER_MODEL=z-ai/glm-5
BRAVE_SEARCH_API_KEY=...
SESSION_SECRET=<32+ character random string>
DB_PATH=./thelook.db
```

### Run

```bash
npm run dev          # http://localhost:3000 (redirects to /scan or /login)
npm run seed:demo    # optional: seed a demo product ("Lumenis Peptide Barrier Serum")
npm run build        # production build
npm run start        # start production server
npm run lint         # eslint
```

## How It Works

### Scan → Research → Product Flow

1. **Scan** (`/scan`) — scan a barcode with the camera, or enter a product name / URL. If the product is already cached, you go straight to the product page. Otherwise a lookup row is created and you're redirected to the loading screen.

2. **Loading** (`/loading`) — polls `/api/lookup/:id/status` every 2s. The first poll atomically claims the lookup and runs the full v8 pipeline inline (up to 10 min). Progress events stream into the UI — agent steps, fetched sources, and logs.

3. **Product Page** (`/product/[id]`) — renders the v8 "Swiss Minimalism" page from the persisted `ProductDocument`: summary, ingredients, social intelligence, benefit profile, personas, match score, and recommendations. Includes a collapsible research-narrative panel showing every source the agents fetched.

### The 7-Agent Pipeline

| # | Agent | Type | Output | Depends on |
|---|-------|------|--------|------------|
| 0 | Bootstrap | LLM | Product identity + raw INCI list | — |
| 1 | Ingredients | LLM | Enriched `Ingredient[]` | Bootstrap |
| 2 | Pricing | LLM | `PricingBlock` (retailers, best price) | Bootstrap |
| 3 | Social Intelligence | LLM | `SocialIntelligence` (sentiment, themes, viral index) | Ingredients |
| 4 | Benefit Profile | LLM | `BenefitProfile` (verified vs claimed scores) | Ingredients |
| 5 | Personas | Pure TS | 4 buyer archetypes with match % | Ingredients, Pricing |
| 6 | Recommendations | LLM | `Recommendation[]` (alternative/complementary/budget) | All above |

Agents 1+2 run in parallel. Agents 3+4 run in parallel. Agent 06 runs last with a neutral profile during research; personalized recommendations are computed lazily at view time via the `/api/recommendations/:productId` route.

### Structured Outputs

Every LLM call sends a strict JSON schema (derived from Zod) via OpenRouter's `response_format: json_schema`, ensuring the model returns schema-conformant JSON. This eliminates the class of crashes caused by malformed/null LLM fields. A `parseLlmJson` regex fallback handles edge cases. Structured outputs are auto-disabled for reasoning models (o1/o3/o4, `-r1`, `z-ai/glm`) with a one-time warning.

### Match Score

Computed at view time (cached 7 days per product+user). Four weighted subscores:

- **Ingredient Quality** (30%) — evidence-level density of actives
- **Skin-Type Fit** (25%) — alignment with your declared skin type
- **Concern Alignment** (25%) — coverage of your specific skin concerns
- **Tolerance Risk** (20%) — penalty for known irritants / allergy conflicts

Hard caps: retinol + rosacea caps tolerance at 17; any allergy match caps the overall score at 40.

## Project Structure

```
src/
├── app/                    # Next.js App Router
│   ├── (auth)/             # login, signup, logout
│   ├── scan/               # barcode/text/URL entry point
│   ├── loading/            # polling + progress UI
│   ├── product/[id]/       # product intelligence page (v8 + legacy)
│   ├── profile/setup/      # clinical profile form
│   └── api/                # lookup status, recommendations, dev runs
├── components/
│   ├── product-v8/         # Swiss Minimalism panels (summary, ingredients, social, benefit, personas, match, recs)
│   └── ...                 # TopNav, BarcodeScanner, LoadingAnimation, AgentProcess, etc.
├── lib/
│   ├── agent/              # v8Pipeline, schemas, personas, matchScore, llm, runContext, glossary
│   ├── db.ts / schema.sql  # SQLite singleton + migrations
│   ├── product-v8.ts       # v8 data model + DB runtime
│   ├── mapper.ts           # pipeline → DB persistence
│   ├── openrouter.ts       # LLM client (structured outputs, timeouts)
│   ├── brave.ts            # web search + page fetch
│   ├── session.ts          # iron-session wrapper
│   └── users.ts            # auth + profile CRUD
└── research-prompts/       # 8 markdown briefs (source of truth for agent prompts)

scripts/                    # seed, test, mint-session utilities
docs/                       # ExecPlans + design specs
```

## Database

SQLite with WAL mode and foreign keys. Tables include:

- **`users` / `profiles`** — auth + clinical profile data
- **`product`** — anchor row per product (slug-keyed)
- **`product_documents`** — one JSON `ProductDocument` per product (v8, source of truth)
- **`match_scores`** — cached per-product+user match scores
- **`user_recs`** — cached per-product+user personalized recommendations
- **`lookups`** — scan lookup tracking (pending → running → done/error)
- **`agent_runs` / `agent_logs` / `agent_resources` / `agent_objectives`** — pipeline observability
- **`llm_calls`** — per-LLM-call I/O capture (request/response excerpts, latency)

Schema is in `src/lib/schema.sql`; migrations run automatically on first connect.

## License

Private project.

-- ElementMe schema. Core domain tables follow the Excel outline
-- (Database Tables Product App.xlsx): Product, Social, Ingredients, Ingredient_info.
-- Auth/profile/lookups/pricing/product_sources are additions for the app.

PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

-- Auth & user (additions)
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS profiles (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  display_name TEXT,
  skin_type TEXT,
  concerns TEXT,
  allergies TEXT,
  first_name TEXT,
  last_name TEXT,
  age INTEGER,
  region TEXT,
  gender TEXT,
  fitzpatrick TEXT,
  foundation TEXT,
  conditions TEXT,
  lifestyle TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
-- Columns beyond the original four (display_name..allergies) were added to
-- match the UserProfile.html clinical profile mockup. The matching ALTER
-- migration in src/lib/db.ts adds them to pre-existing dev databases.

-- Product (Excel "Product" table, extended)
CREATE TABLE IF NOT EXISTS product (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  product_name TEXT,
  sku_code TEXT,
  barcode TEXT,
  ingredients_id INTEGER,
  social_info_id INTEGER,
  short_description TEXT,
  long_description TEXT,
  slug TEXT UNIQUE,
  image_url TEXT,
  identifier TEXT,
  identifier_type TEXT,
  brand TEXT,
  variant TEXT,
  size TEXT,
  category TEXT,
  verdict TEXT,
  sentiment_consensus TEXT,
  positive_pct INTEGER,
  neutral_pct INTEGER,
  negative_pct INTEGER,
  praise_themes TEXT,
  complaint_themes TEXT,
  confidence_overall TEXT,
  confidence_gaps TEXT,
  report_json TEXT,
  created_at TEXT NOT NULL,
  last_queried_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_product_barcode ON product(barcode);
CREATE INDEX IF NOT EXISTS idx_product_identifier ON product(identifier);
CREATE INDEX IF NOT EXISTS idx_product_slug ON product(slug);

-- Ingredients (Excel "Ingredients" table, extended with product_id)
CREATE TABLE IF NOT EXISTS ingredients (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id INTEGER REFERENCES product(id) ON DELETE CASCADE,
  display_name TEXT,
  long_name TEXT,
  description TEXT,
  ingredient_info_id INTEGER REFERENCES ingredient_info(ingredient_info_id),
  is_notable INTEGER DEFAULT 0,
  role TEXT
);

CREATE INDEX IF NOT EXISTS idx_ingredients_product ON ingredients(product_id);

-- Ingredient info (Excel "Ingredient info" table)
CREATE TABLE IF NOT EXISTS ingredient_info (
  ingredient_info_id INTEGER PRIMARY KEY AUTOINCREMENT,
  text TEXT,
  source TEXT
);

-- Social (Excel "Social" table, extended with product_id and url)
CREATE TABLE IF NOT EXISTS social (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id INTEGER REFERENCES product(id) ON DELETE CASCADE,
  source TEXT,
  text TEXT,
  user_id TEXT,
  date_posted TEXT,
  date_collected TEXT,
  url TEXT
);

CREATE INDEX IF NOT EXISTS idx_social_product ON social(product_id);

-- Pricing (addition; one row per retailer)
CREATE TABLE IF NOT EXISTS pricing (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id INTEGER REFERENCES product(id) ON DELETE CASCADE,
  retailer TEXT,
  url TEXT,
  currency TEXT,
  price REAL,
  list_price REAL,
  size TEXT,
  price_per_ml REAL,
  in_stock INTEGER,
  checked TEXT
);

CREATE INDEX IF NOT EXISTS idx_pricing_product ON pricing(product_id);

-- Sources (addition; Agent.MD sources[])
CREATE TABLE IF NOT EXISTS product_sources (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id INTEGER REFERENCES product(id) ON DELETE CASCADE,
  kind TEXT,
  url TEXT,
  title TEXT,
  retailer TEXT,
  accessed TEXT
);

CREATE INDEX IF NOT EXISTS idx_product_sources_product ON product_sources(product_id);

-- v8 product documents: one JSON document per product, attached to the
-- product anchor row. Source/provenance stays inline in the JSON. The
-- research-agent pipeline (a later plan) writes here via upsertV8Document.
CREATE TABLE IF NOT EXISTS product_documents (
  product_id    INTEGER PRIMARY KEY REFERENCES product(id) ON DELETE CASCADE,
  schema_version TEXT NOT NULL,        -- "v8"
  document_json  TEXT NOT NULL,        -- serialized ProductDocument (src/lib/product-v8.ts)
  last_updated   TEXT NOT NULL         -- ISO 8601
);

-- v8 personalized match scores: one cached row per (product, user).
-- Computed at view time by computeMatchScore (pure TS, brief 07), not by
-- the research pipeline. Written by getMatchScore's cache path.
CREATE TABLE IF NOT EXISTS match_scores (
  product_id       INTEGER NOT NULL REFERENCES product(id) ON DELETE CASCADE,
  user_id          INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  score            INTEGER NOT NULL,
  breakdown_json   TEXT NOT NULL,        -- serialized MatchBreakdownItem[]
  methodology      TEXT NOT NULL,
  profile_snapshot_json TEXT NOT NULL,   -- frozen ProfileSnapshot
  computed_at      TEXT NOT NULL,        -- ISO 8601
  PRIMARY KEY (product_id, user_id)
);

-- v8 per-user personalized recommendations: one cached row per (product, user).
-- The v8 product document stores neutral (default) recommendations; this table
-- caches the personalized run produced by /api/recommendations/[productId]
-- (agent 06 with the user's profile). Reuses the atomic-claim pattern.
CREATE TABLE IF NOT EXISTS user_recs (
  product_id        INTEGER NOT NULL REFERENCES product(id) ON DELETE CASCADE,
  user_id           INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  recommendations_json TEXT NOT NULL,   -- serialized Recommendation[]
  status            TEXT NOT NULL,      -- 'pending' | 'done' | 'error'
  error             TEXT,
  computed_at       TEXT NOT NULL,      -- ISO 8601
  PRIMARY KEY (product_id, user_id)
);

-- Lookup jobs: the "create a record when LLM finishes" vehicle
CREATE TABLE IF NOT EXISTS lookups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  identifier TEXT,
  identifier_type TEXT,
  status TEXT,
  product_id INTEGER REFERENCES product(id),
  error TEXT,
  raw_error TEXT,
  created_at TEXT NOT NULL,
  finished_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_lookups_user ON lookups(user_id);
CREATE INDEX IF NOT EXISTS idx_lookups_status ON lookups(status);

-- Agent research runs (Phase 2 — iterative BlockAGI-style agent)
CREATE TABLE IF NOT EXISTS agent_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  lookup_id INTEGER REFERENCES lookups(id) ON DELETE CASCADE,
  product_id INTEGER REFERENCES product(id),
  agent_role TEXT,
  iteration_count INTEGER,
  current_step TEXT,
  current_round INTEGER,
  status TEXT,
  narrative_markdown TEXT,
  start_time TEXT NOT NULL,
  end_time TEXT
);

CREATE INDEX IF NOT EXISTS idx_agent_runs_product ON agent_runs(product_id);
CREATE INDEX IF NOT EXISTS idx_agent_runs_lookup ON agent_runs(lookup_id);

-- Individual agent log messages during a research run
CREATE TABLE IF NOT EXISTS agent_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  run_id INTEGER REFERENCES agent_runs(id) ON DELETE CASCADE,
  timestamp TEXT NOT NULL,
  round INTEGER,
  message TEXT
);

CREATE INDEX IF NOT EXISTS idx_agent_logs_run ON agent_logs(run_id);

-- Objectives and their expertise scores (user + agent-generated sub-objectives)
CREATE TABLE IF NOT EXISTS agent_objectives (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  run_id INTEGER REFERENCES agent_runs(id) ON DELETE CASCADE,
  topic TEXT,
  expertise REAL,
  is_user_objective INTEGER DEFAULT 1,
  round_updated INTEGER
);

CREATE INDEX IF NOT EXISTS idx_agent_objectives_run ON agent_objectives(run_id);

-- Resource pool: URLs found and visited during research
CREATE TABLE IF NOT EXISTS agent_resources (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  run_id INTEGER REFERENCES agent_runs(id) ON DELETE CASCADE,
  url TEXT,
  description TEXT,
  visited INTEGER DEFAULT 0,
  added_round INTEGER
);

CREATE INDEX IF NOT EXISTS idx_agent_resources_run ON agent_resources(run_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_agent_resources_run_url ON agent_resources(run_id, url);

-- LLM I/O capture for agent observability: one row per chatWithRetry call.
-- request_excerpt/response_excerpt are truncated to ~2KB (see logLlmCall).
-- Pre-run coercion (e.g. null inciList -> []) happens AFTER this is written,
-- so the excerpt reflects the model's true raw output.
-- model/structured_outputs are set at call time; parse_method/schema_valid/
-- schema_errors are filled in after parsing (updateLlmCallParse).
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
  created_at TEXT NOT NULL,
  model TEXT,
  structured_outputs INTEGER,
  parse_method TEXT,
  schema_valid INTEGER,
  schema_errors TEXT
);

CREATE INDEX IF NOT EXISTS idx_llm_calls_run ON llm_calls(run_id);
CREATE INDEX IF NOT EXISTS idx_llm_calls_lookup ON llm_calls(lookup_id);

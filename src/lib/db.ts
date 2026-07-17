import Database from "better-sqlite3";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

let dbInstance: Database.Database | null = null;

/**
 * Singleton better-sqlite3 connection. Uses DB_PATH from env (default ./thelook.db).
 * The native module is Node-only, so this file must only be imported from
 * Server Components, Route Handlers, or Server Actions (never sent to the client).
 */
export function getDb(): Database.Database {
  if (dbInstance) return dbInstance;
  const dbPath = resolve(process.cwd(), process.env.DB_PATH ?? "./thelook.db");
  const db = new Database(dbPath);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  migrate(db);
  dbInstance = db;
  return db;
}

/** Run schema.sql (idempotent — every CREATE uses IF NOT EXISTS). */
export function migrate(db: Database.Database): void {
  const schemaPath = resolve(process.cwd(), "src/lib/schema.sql");
  const sql = readFileSync(schemaPath, "utf8");
  db.exec(sql);
  migrateProfilesColumns(db);
  migrateProductColumns(db);
  migrateProductDocumentsTable(db);
  migrateMatchScoresTable(db);
  migrateUserRecsTable(db);
  migrateLookupsColumns(db);
  migrateLlmCallsColumns(db);
}

/**
 * v8 product documents table. Fresh databases already get it from schema.sql
 * (CREATE uses IF NOT EXISTS); this ALTER-based pass is reserved for future
 * column additions to pre-existing dev DBs. Currently a no-op.
 */
function migrateProductDocumentsTable(db: Database.Database): void {
  void db; // reserved for future ALTER additions
}

/**
 * v8 personalized match scores table. Fresh databases already get it from
 * schema.sql (CREATE uses IF NOT EXISTS); this ALTER-based pass is reserved
 * for future column additions to pre-existing dev DBs. Currently a no-op.
 */
function migrateMatchScoresTable(db: Database.Database): void {
  void db; // reserved for future ALTER additions
}

/**
 * v8 per-user personalized recommendations table. Same idempotent pattern as
 * the other v8 tables — fresh DBs get it from schema.sql; this stub is
 * reserved for future ALTERs. Currently a no-op.
 */
function migrateUserRecsTable(db: Database.Database): void {
  void db; // reserved for future ALTER additions
}

/**
 * Add the UserProfile.html clinical columns to a pre-existing `profiles`
 * table. Fresh databases already get them from schema.sql (CREATE uses
 * IF NOT EXISTS, so existing tables are NOT redefined), so this ALTER-based
 * pass is what actually upgrades an older dev DB in place.
 */
function migrateProfilesColumns(db: Database.Database): void {
  const cols = new Set(
    (
      db.prepare("PRAGMA table_info(profiles)").all() as { name: string }[]
    ).map((c) => c.name),
  );
  const additions: [string, string][] = [
    ["first_name", "TEXT"],
    ["last_name", "TEXT"],
    ["age", "INTEGER"],
    ["region", "TEXT"],
    ["gender", "TEXT"],
    ["fitzpatrick", "TEXT"],
    ["foundation", "TEXT"],
    ["conditions", "TEXT"],
    ["lifestyle", "TEXT"],
  ];
  for (const [col, type] of additions) {
    if (!cols.has(col)) {
      db.exec(`ALTER TABLE profiles ADD COLUMN ${col} ${type}`);
    }
  }
}

/**
 * Add `image_url` to a pre-existing `product` table (fresh databases already
 * get it from schema.sql). Same ALTER pattern as the profiles migration.
 */
function migrateProductColumns(db: Database.Database): void {
  const cols = new Set(
    (
      db.prepare("PRAGMA table_info(product)").all() as { name: string }[]
    ).map((c) => c.name),
  );
  if (!cols.has("image_url")) {
    db.exec("ALTER TABLE product ADD COLUMN image_url TEXT");
  }
}

/**
 * Add `raw_error` to a pre-existing `lookups` table (fresh databases already
 * get it from schema.sql). Holds the un-sanitized exception (message + stack)
 * so the real failure cause survives even when `error` holds the friendly
 * user-facing string. Same ALTER pattern as the profiles/product migrations.
 */
function migrateLookupsColumns(db: Database.Database): void {
  const cols = new Set(
    (
      db.prepare("PRAGMA table_info(lookups)").all() as { name: string }[]
    ).map((c) => c.name),
  );
  if (!cols.has("raw_error")) {
    db.exec("ALTER TABLE lookups ADD COLUMN raw_error TEXT");
  }
}

/**
 * Add observability columns to a pre-existing `llm_calls` table (fresh
 * databases already get them from schema.sql). These columns are filled in
 * two stages: model/structured_outputs at call time (logLlmCall), then
 * parse_method/schema_valid/schema_errors after parsing (updateLlmCallParse).
 */
function migrateLlmCallsColumns(db: Database.Database): void {
  const cols = new Set(
    (
      db.prepare("PRAGMA table_info(llm_calls)").all() as { name: string }[]
    ).map((c) => c.name),
  );
  const additions: [string, string][] = [
    ["model", "TEXT"],
    ["structured_outputs", "INTEGER"],
    ["parse_method", "TEXT"],
    ["schema_valid", "INTEGER"],
    ["schema_errors", "TEXT"],
  ];
  for (const [col, type] of additions) {
    if (!cols.has(col)) {
      db.exec(`ALTER TABLE llm_calls ADD COLUMN ${col} ${type}`);
    }
  }
}

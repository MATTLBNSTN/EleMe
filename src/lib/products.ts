import { getDb } from "@/lib/db";

export interface ProductRow {
  id: number;
  product_name: string | null;
  sku_code: string | null;
  barcode: string | null;
  ingredients_id: number | null;
  social_info_id: number | null;
  short_description: string | null;
  long_description: string | null;
  slug: string | null;
  image_url: string | null;
  identifier: string | null;
  identifier_type: string | null;
  brand: string | null;
  variant: string | null;
  size: string | null;
  category: string | null;
  verdict: string | null;
  sentiment_consensus: string | null;
  positive_pct: number | null;
  neutral_pct: number | null;
  negative_pct: number | null;
  praise_themes: string | null;
  complaint_themes: string | null;
  confidence_overall: string | null;
  confidence_gaps: string | null;
  report_json: string | null;
  created_at: string;
  last_queried_at: string | null;
}

export type IdentifierType = "barcode" | "name" | "url";

export function normalizeIdentifier(raw: string): {
  type: IdentifierType;
  value: string;
} {
  const value = raw.trim();
  if (/^\d{8,13}$/.test(value)) return { type: "barcode", value };
  if (/^https?:\/\//i.test(value)) return { type: "url", value };
  return { type: "name", value };
}

/** Cache lookup by barcode or identifier (name/url). Returns the product if already researched. */
export function findCachedProduct(identifier: string): ProductRow | undefined {
  return getDb()
    .prepare(
      "SELECT * FROM product WHERE barcode = ? OR identifier = ? ORDER BY id DESC LIMIT 1",
    )
    .get(identifier, identifier) as ProductRow | undefined;
}

export function getProductById(id: number): ProductRow | undefined {
  return getDb().prepare("SELECT * FROM product WHERE id = ?").get(id) as
    | ProductRow
    | undefined;
}

export function touchProductLastQueried(id: number): void {
  getDb()
    .prepare("UPDATE product SET last_queried_at = ? WHERE id = ?")
    .run(new Date().toISOString(), id);
}

export interface LookupRow {
  id: number;
  user_id: number;
  identifier: string;
  identifier_type: string;
  status: string;
  product_id: number | null;
  error: string | null;
  created_at: string;
  finished_at: string | null;
}

export function createLookup(
  userId: number,
  identifier: string,
  type: IdentifierType,
): number {
  const db = getDb();
  const info = db
    .prepare(
      "INSERT INTO lookups (user_id, identifier, identifier_type, status, created_at) VALUES (?, ?, ?, 'pending', ?)",
    )
    .run(userId, identifier, type, new Date().toISOString());
  return Number(info.lastInsertRowid);
}

export function getLookup(id: number): LookupRow | undefined {
  return getDb().prepare("SELECT * FROM lookups WHERE id = ?").get(id) as
    | LookupRow
    | undefined;
}

// ---- Product detail joins (for the details page) ----

export interface IngredientRow {
  id: number;
  product_id: number;
  display_name: string | null;
  long_name: string | null;
  description: string | null;
  ingredient_info_id: number | null;
  is_notable: number;
  role: string | null;
  info_text: string | null;
  info_source: string | null;
}

export interface SocialRow {
  id: number;
  product_id: number;
  source: string | null;
  text: string | null;
  user_id: string | null;
  date_posted: string | null;
  date_collected: string | null;
  url: string | null;
}

export interface PricingRow {
  id: number;
  product_id: number;
  retailer: string | null;
  url: string | null;
  currency: string | null;
  price: number | null;
  list_price: number | null;
  size: string | null;
  price_per_ml: number | null;
  in_stock: number | null;
  checked: string | null;
}

export interface SourceRow {
  id: number;
  product_id: number;
  kind: string | null;
  url: string | null;
  title: string | null;
  retailer: string | null;
  accessed: string | null;
}

export interface ProductDetails {
  product: ProductRow;
  ingredients: IngredientRow[];
  social: SocialRow[];
  pricing: PricingRow[];
  sources: SourceRow[];
}

export function getProductDetails(id: number): ProductDetails | undefined {
  const db = getDb();
  const product = getProductById(id);
  if (!product) return undefined;
  const ingredients = db
    .prepare(
      `SELECT i.*, ii.text AS info_text, ii.source AS info_source
       FROM ingredients i LEFT JOIN ingredient_info ii ON i.ingredient_info_id = ii.ingredient_info_id
       WHERE i.product_id = ? ORDER BY i.id`,
    )
    .all(id) as IngredientRow[];
  const social = db
    .prepare("SELECT * FROM social WHERE product_id = ? ORDER BY id")
    .all(id) as SocialRow[];
  const pricing = db
    .prepare("SELECT * FROM pricing WHERE product_id = ? ORDER BY id")
    .all(id) as PricingRow[];
  const sources = db
    .prepare("SELECT * FROM product_sources WHERE product_id = ? ORDER BY id")
    .all(id) as SourceRow[];
  return { product, ingredients, social, pricing, sources };
}

import { getDb } from "@/lib/db";
import type { IdentifierType } from "@/lib/products";
import type { ProductDocument } from "@/lib/product-v8";

/**
 * Persist a finished v8 ProductDocument as the anchor `product` row + the
 * `product_documents` JSON row + the lookup-done marker, in ONE transaction.
 * Unlike persistReport (v1, which writes normalized child rows), this stores
 * the whole document as JSON — the v8 document is the source of truth for
 * new products. The v1 child tables (ingredients/social/pricing/
 * product_sources) are NOT written; legacy products keep their already-written
 * v1 rows, which the ProductDetails display path still reads.
 *
 * @returns the new product id.
 */
export function persistV8Report(
  doc: ProductDocument,
  slug: string,
  identifier: string,
  type: IdentifierType,
  lookupId: number,
  imageUrl: string | null,
): number {
  const db = getDb();
  const now = new Date().toISOString();
  const json = JSON.stringify(doc);

  const tx = db.transaction(() => {
    // 1. Anchor product row — upsert by slug (a re-scan refreshes in place).
    const existing = db
      .prepare("SELECT id FROM product WHERE slug = ? LIMIT 1")
      .get(slug) as { id: number } | undefined;

    let productId: number;
    if (existing) {
      productId = existing.id;
      db.prepare(
        `UPDATE product SET
           product_name = ?, sku_code = ?, barcode = ?, short_description = ?,
           slug = ?, image_url = ?, identifier = ?, identifier_type = ?,
           brand = ?, size = ?, category = ?, last_queried_at = ?
         WHERE id = ?`,
      ).run(
        doc.name,
        doc.sku || null,
        type === "barcode" ? identifier : doc.sku || null,
        doc.tagline || null,
        slug,
        imageUrl,
        identifier,
        type,
        doc.brand,
        doc.size || null,
        doc.category || null,
        now,
        productId,
      );
    } else {
      const info = db
        .prepare(
          `INSERT INTO product (
             product_name, sku_code, barcode, short_description, long_description,
             slug, image_url, identifier, identifier_type, brand, variant, size, category,
             created_at, last_queried_at
           ) VALUES (?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?)`,
        )
        .run(
          doc.name,
          doc.sku || null,
          type === "barcode" ? identifier : doc.sku || null,
          doc.tagline || null,
          slug,
          imageUrl,
          identifier,
          type,
          doc.brand,
          doc.size || null,
          doc.category || null,
          now,
          now,
        );
      productId = Number(info.lastInsertRowid);
    }

    // 2. v8 document (insert-or-update).
    db.prepare(
      `INSERT INTO product_documents (product_id, schema_version, document_json, last_updated)
       VALUES (?, 'v8', ?, ?)
       ON CONFLICT(product_id) DO UPDATE SET
         schema_version = 'v8',
         document_json = excluded.document_json,
         last_updated = excluded.last_updated`,
    ).run(productId, json, now);

    // 3. Mark the lookup job done.
    db.prepare(
      "UPDATE lookups SET status = 'done', product_id = ?, finished_at = ? WHERE id = ?",
    ).run(productId, now, lookupId);

    return productId;
  });

  return tx();
}

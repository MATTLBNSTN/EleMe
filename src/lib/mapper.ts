import { getDb } from "@/lib/db";
import type { ProductReport } from "@/lib/types";
import type { IdentifierType } from "@/lib/products";
import type { ProductDocument } from "@/lib/product-v8";

const ROLE_TEXT: Record<string, string> = {
  active: "Flagged as an active ingredient.",
  irritant: "Flagged as a potential irritant.",
  comedogenic: "Flagged as potentially comedogenic.",
};

interface NotableSpec {
  name: string;
  role: "active" | "irritant" | "comedogenic";
}

function collectNotable(report: ProductReport): NotableSpec[] {
  const n = report.ingredients.notable;
  return [
    ...n.actives.map((name) => ({ name, role: "active" as const })),
    ...n.potential_irritants.map((name) => ({ name, role: "irritant" as const })),
    ...n.comedogenic_flags.map((name) => ({ name, role: "comedogenic" as const })),
  ];
}

function nameMatches(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

/**
 * Persist a finished LLM report as a full set of normalized rows in ONE
 * transaction (the "create a record when the LLM finishes" write path).
 * On any error the transaction rolls back, leaving no half-written rows.
 *
 * @returns the new product id.
 */
export function persistReport(
  report: ProductReport,
  slug: string,
  identifier: string,
  type: IdentifierType,
  lookupId: number,
  imageUrl: string | null,
): number {
  const db = getDb();
  const now = new Date().toISOString();
  const sourceUrl = report.ingredients.source_url;

  const tx = db.transaction(() => {
    const p = report.product;
    // 1. Product row — upsert by slug. A re-scan of the same product via a
    //    different identifier (or after its lookup row was deleted) must
    //    refresh the existing row in place, not violate product.slug's
    //    UNIQUE constraint. The scan-time cache check can't catch this because
    //    the slug is only known once the LLM has resolved brand/name/variant.
    const existing = db
      .prepare("SELECT id FROM product WHERE slug = ? LIMIT 1")
      .get(slug) as { id: number } | undefined;

    let productId: number;
    if (existing) {
      productId = existing.id;
      // Wipe stale child rows so the fresh analysis replaces them wholesale.
      db.prepare("DELETE FROM ingredients WHERE product_id = ?").run(productId);
      db.prepare("DELETE FROM social WHERE product_id = ?").run(productId);
      db.prepare("DELETE FROM pricing WHERE product_id = ?").run(productId);
      db.prepare("DELETE FROM product_sources WHERE product_id = ?").run(productId);
      db
        .prepare(
          `UPDATE product SET
             product_name = ?, sku_code = ?, barcode = ?, short_description = ?, long_description = ?,
             slug = ?, image_url = ?, identifier = ?, identifier_type = ?, brand = ?, variant = ?, size = ?, category = ?,
             verdict = ?, sentiment_consensus = ?, positive_pct = ?, neutral_pct = ?, negative_pct = ?,
             praise_themes = ?, complaint_themes = ?, confidence_overall = ?, confidence_gaps = ?,
             report_json = ?, last_queried_at = ?
           WHERE id = ?`,
        )
        .run(
          p.name,
          p.sku_or_upc,
          type === "barcode" ? identifier : p.sku_or_upc,
          report.claims.join("; ").slice(0, 300) || null,
          report.verdict,
          slug,
          imageUrl,
          identifier,
          type,
          p.brand,
          p.variant,
          p.size,
          p.category,
          report.verdict,
          report.sentiment.consensus,
          report.sentiment.positive_pct,
          report.sentiment.neutral_pct,
          report.sentiment.negative_pct,
          report.sentiment.praise_themes.join("|"),
          report.sentiment.complaint_themes.join("|"),
          report.confidence.overall,
          report.confidence.gaps.join("|"),
          JSON.stringify(report),
          now,
          productId,
        );
    } else {
      const productInfo = db
        .prepare(
          `INSERT INTO product (
             product_name, sku_code, barcode, short_description, long_description,
             slug, image_url, identifier, identifier_type, brand, variant, size, category,
             verdict, sentiment_consensus, positive_pct, neutral_pct, negative_pct,
             praise_themes, complaint_themes, confidence_overall, confidence_gaps,
             report_json, created_at, last_queried_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          p.name,
          p.sku_or_upc,
          type === "barcode" ? identifier : p.sku_or_upc,
          report.claims.join("; ").slice(0, 300) || null,
          report.verdict,
          slug,
          imageUrl,
          identifier,
          type,
          p.brand,
          p.variant,
          p.size,
          p.category,
          report.verdict,
          report.sentiment.consensus,
          report.sentiment.positive_pct,
          report.sentiment.neutral_pct,
          report.sentiment.negative_pct,
          report.sentiment.praise_themes.join("|"),
          report.sentiment.complaint_themes.join("|"),
          report.confidence.overall,
          report.confidence.gaps.join("|"),
          JSON.stringify(report),
          now,
          now,
        );
      productId = Number(productInfo.lastInsertRowid);
    }

    // 2. Ingredients (full INCI list) + notable flags + ingredient_info.
    for (const inci of report.ingredients.inci_full) {
      db.prepare(
        `INSERT INTO ingredients (product_id, display_name, long_name, is_notable, role)
         VALUES (?, ?, ?, 0, 'none')`,
      ).run(productId, inci, inci);
    }

    for (const spec of collectNotable(report)) {
      // Link to an existing INCI row if one matches by name.
      const existing = db
        .prepare(
          "SELECT id FROM ingredients WHERE product_id = ? AND display_name = ? LIMIT 1",
        )
        .get(productId, spec.name) as { id: number } | undefined;

      const info = db
        .prepare("INSERT INTO ingredient_info (text, source) VALUES (?, ?)")
        .run(ROLE_TEXT[spec.role], sourceUrl);
      const infoId = Number(info.lastInsertRowid);

      if (existing) {
        db.prepare(
          "UPDATE ingredients SET is_notable = 1, role = ?, ingredient_info_id = ? WHERE id = ?",
        ).run(spec.role, infoId, existing.id);
      } else {
        db.prepare(
          `INSERT INTO ingredients (product_id, display_name, long_name, is_notable, role, ingredient_info_id)
           VALUES (?, ?, ?, 1, ?, ?)`,
        ).run(productId, spec.name, spec.name, spec.role, infoId);
      }
    }

    // 3. Social quotes.
    for (const q of report.sentiment.representative_quotes) {
      db.prepare(
        `INSERT INTO social (product_id, source, text, user_id, date_posted, date_collected, url)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        productId,
        q.platform,
        q.quote,
        q.author,
        q.date,
        now,
        q.url,
      );
    }

    // 4. Pricing.
    for (const pr of report.pricing) {
      db.prepare(
        `INSERT INTO pricing (product_id, retailer, url, currency, price, list_price, size, price_per_ml, in_stock, checked)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        productId,
        pr.retailer,
        pr.url,
        pr.currency,
        pr.price,
        pr.list_price,
        pr.size,
        pr.price_per_ml,
        pr.in_stock === null ? null : pr.in_stock ? 1 : 0,
        pr.checked,
      );
    }

    // 5. Sources.
    for (const s of report.sources) {
      db.prepare(
        `INSERT INTO product_sources (product_id, kind, url, title, retailer, accessed)
         VALUES (?, ?, ?, ?, ?, ?)`,
      ).run(productId, s.kind, s.url, s.title, s.retailer ?? null, s.accessed);
    }

    // 6. Mark the lookup job done.
    db.prepare(
      "UPDATE lookups SET status = 'done', product_id = ?, finished_at = ? WHERE id = ?",
    ).run(productId, now, lookupId);

    return productId;
  });

  return tx();
}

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

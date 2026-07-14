/* ===================================================================
   Per-user personalized recommendations cache (agent 06, per-user run).

   The v8 product document stores neutral recommendations; this table caches
   the personalized run produced by /api/recommendations/[productId]. The
   claim pattern mirrors the lookup status route (atomic pending→running)
   to prevent double-runs when the client polls.
   =================================================================== */

import { getDb } from "@/lib/db";
import type { Recommendation } from "@/lib/product-v8";

export interface UserRecsRow {
  status: "pending" | "running" | "done" | "error";
  recs: Recommendation[] | null;
  error: string | null;
}

/** Read the cached per-user recommendations for a product. */
export function getUserRecs(productId: number, userId: number): UserRecsRow | null {
  const row = getDb()
    .prepare(
      "SELECT status, recommendations_json, error FROM user_recs WHERE product_id = ? AND user_id = ?",
    )
    .get(productId, userId) as
    | { status: string; recommendations_json: string; error: string | null }
    | undefined;
  if (!row) return null;
  return {
    status: row.status as UserRecsRow["status"],
    recs:
      row.status === "done"
        ? (JSON.parse(row.recommendations_json) as Recommendation[])
        : null,
    error: row.error,
  };
}

/**
 * Atomically claim a (product, user) recommendations job. Creates a pending
 * row if none exists, then tries to move it pending→running. Returns true
 * if THIS caller owns the computation; false if another request owns it or
 * it is already done.
 */
export function claimUserRecs(productId: number, userId: number): boolean {
  const db = getDb();
  const now = new Date().toISOString();
  // Insert a pending row if none exists (no-op if already present).
  db.prepare(
    `INSERT OR IGNORE INTO user_recs (product_id, user_id, recommendations_json, status, computed_at)
     VALUES (?, ?, '[]', 'pending', ?)`,
  ).run(productId, userId, now);
  // Atomic claim: pending → running. Only one caller wins.
  const claimed = db
    .prepare(
      "UPDATE user_recs SET status = 'running' WHERE product_id = ? AND user_id = ? AND status = 'pending'",
    )
    .run(productId, userId).changes;
  return claimed === 1;
}

/** Store a finished personalized recommendations set. */
export function upsertUserRecs(
  productId: number,
  userId: number,
  recs: Recommendation[],
): void {
  const now = new Date().toISOString();
  getDb()
    .prepare(
      `UPDATE user_recs SET
         recommendations_json = ?, status = 'done', error = NULL, computed_at = ?
       WHERE product_id = ? AND user_id = ?`,
    )
    .run(JSON.stringify(recs), now, productId, userId);
}

/** Mark a (product, user) job as errored. */
export function failUserRecs(
  productId: number,
  userId: number,
  error: string,
): void {
  const now = new Date().toISOString();
  getDb()
    .prepare(
      `UPDATE user_recs SET status = 'error', error = ?, computed_at = ?
       WHERE product_id = ? AND user_id = ?`,
    )
    .run(error.slice(0, 500), now, productId, userId);
}

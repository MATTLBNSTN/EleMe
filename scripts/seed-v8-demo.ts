/* One-off, idempotent seed of the v8 demo product (Lumenis Peptide Barrier
   Serum). Run with: npm run seed:demo
   Safe to re-run: INSERT OR IGNORE on the anchor + ON CONFLICT DO UPDATE on
   the document mean a second run updates the demo document in place and
   never duplicates rows. */

import { getDb } from "../src/lib/db";
import { seedDemoProduct } from "../src/lib/product-v8";

// Force migrations to run (creates product_documents if missing).
getDb();

const productId = seedDemoProduct();
const port = process.env.PORT ?? "3000";
console.log(`Product seeded (id=${productId}).`);
console.log(`Open http://localhost:${port}/product/${productId}`);

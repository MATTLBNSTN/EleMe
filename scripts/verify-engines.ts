/* M2 verification: exercise computeMatchScore + computePersonas against the
 * seeded Lumenis demo product. Run: npx tsx scripts/verify-engines.ts
 */
import { getDb } from "../src/lib/db";
import { seedDemoProduct, getV8Document } from "../src/lib/product-v8";
import { computeMatchScore, parseProfile, isEmptyProfile } from "../src/lib/agent/matchScore";
import { computePersonas } from "../src/lib/agent/personas";
import type { ProfileRow } from "../src/lib/users";

getDb();
const productId = seedDemoProduct();
const doc = getV8Document(productId);
if (!doc) {
  console.error("FAIL: no v8 document for demo product");
  process.exit(1);
}
console.log("doc:", doc.id, doc.name, `(${doc.ingredients.length} ingredients)`);

// Persona computation (pure).
const personas = computePersonas(doc);
console.log("\n— personas (brief 04) —");
for (const p of personas) {
  console.log(`  ${p.id.padEnd(14)} ${p.matchPercentage}%  ${p.description}`);
  console.log(`     notes: ${p.source.notes}`);
}

// Match score for a fake profile (combination skin, barrier-compromised,
// mild rosacea, age 34, fitzpatrick III — the brief 07 example user).
const fakeRow: ProfileRow = {
  user_id: 1,
  display_name: "Test",
  skin_type: "combination",
  concerns: "barrier-compromised, dehydrated",
  allergies: "",
  first_name: "T",
  last_name: "U",
  age: 34,
  region: null,
  gender: null,
  fitzpatrick: "III",
  foundation: null,
  conditions: "mild rosacea",
  lifestyle: "outdoor",
  created_at: "",
  updated_at: "",
};
const profile = parseProfile(fakeRow);
console.log("\n— match score (brief 07) —");
console.log("  empty profile?", isEmptyProfile(profile));
const ms = computeMatchScore(doc, profile, 1);
console.log(`  score: ${ms.score}/100`);
for (const b of ms.breakdown) {
  console.log(`  · ${b.name.padEnd(20)} ${b.score}/${b.maxScore} (w${b.weightPct}%, bar ${b.barWidthPct}%) drivenBy [${b.drivenBy.join(",")}]`);
}
console.log(`  methodology: ${ms.methodology}`);

// Edge: empty profile → caller returns null (simulate).
const emptyRow: ProfileRow = { ...fakeRow, skin_type: "", concerns: "", allergies: "", conditions: "", lifestyle: "", age: null, fitzpatrick: "" };
console.log("\n— empty profile —");
console.log("  isEmptyProfile:", isEmptyProfile(parseProfile(emptyRow)));

// Sanity: retinol + rosacea should trigger the tolerance cap (≤17).
const tolBreakdown = ms.breakdown.find((b) => b.name === "Tolerance risk")!;
console.log(`\n  tolerance score ${tolBreakdown.score}/20 (retinol+rosacea cap at 17 expected) → ${tolBreakdown.score <= 17 ? "PASS" : "NOTE: not capped"}`);

console.log("\nM2 verification complete.");

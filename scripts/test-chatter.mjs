// Quick validation that deriveChatter maps social themes onto ingredients.
// Run: npx tsx scripts/test-chatter.mjs
import { deriveChatter } from "../src/lib/agent/ingredientChatter";

// Synthetic ingredients + social that exercise every chatter branch.
const ingredients = [
  { id: "niacinamide", inciName: "Niacinamide", commonName: "Vitamin B3",
    chatter: { status: null, label: null } },
  { id: "hyaluronic", inciName: "Hyaluronic Acid",
    chatter: { status: null, label: null } },
  { id: "retinol", inciName: "Retinol",
    chatter: { status: null, label: null } },
  { id: "water", inciName: "Aqua",
    chatter: { status: null, label: null } }, // no matching theme → stays null
].map((i) => ({ ...i, level: "L2", levelType: "BASE", concentration: { value: null, unit: "%" },
  benefits: [], positives: "", negatives: "", evidenceLevel: "claimed",
  source: { id: i.id, type: "ingredient-database", title: "test", retrievedAt: "", confidence: 0.3 } }));

const social = {
  themes: [
    { theme: "Niacinamide brightening", mentionCount: 12000, polarity: "good" },        // >10k → high
    { theme: "Hyaluronic Acid hydration", mentionCount: 5000, polarity: "good" },      // 3k–10k → trending
    { theme: "Retinol irritation", mentionCount: 800, polarity: "bad" },               // <3k → low
  ],
  // rest of SocialIntelligence is irrelevant to deriveChatter
};

const out = deriveChatter(ingredients, social);

let pass = 0;
const checks = [
  ["Niacinamide", "high", "HIGH CHATTER", 12000],
  ["Hyaluronic Acid", "trending", "TRENDING", 5000],
  ["Retinol", "low", "LOW", 800],
];
for (const [name, wantStatus, wantLabel, wantCount] of checks) {
  const ing = out.find((i) => i.inciName === name);
  const ok = ing.chatter.status === wantStatus && ing.chatter.label === wantLabel && ing.chatter.mentionCount === wantCount;
  console.log(`${ok ? "PASS" : "FAIL"} ${name} → status=${ing.chatter.status} label="${ing.chatter.label}" count=${ing.chatter.mentionCount}`);
  if (ok) pass++;
}
const water = out.find((i) => i.inciName === "Aqua");
const waterOk = water.chatter.status === null && water.chatter.label === null;
console.log(`${waterOk ? "PASS" : "FAIL"} Aqua (no matching theme) → status=${water.chatter.status}`);
if (waterOk) pass++;

// Null social → unchanged
const nullOut = deriveChatter(ingredients, null);
const nullOk = nullOut.every((i) => i.chatter.status === null);
console.log(`${nullOk ? "PASS" : "FAIL"} null social → all chatter null`);
if (nullOk) pass++;

console.log(`\n${pass}/${checks.length + 2} passed`);
process.exit(pass === checks.length + 2 ? 0 : 1);

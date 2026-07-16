// Quick validation that glossary.ts parses ingredients.md and lookups work.
// Run: npx tsx scripts/test-glossary.mjs
import { lookupGlossary } from "../src/lib/agent/glossary";

const tests = [
  ["Niacinamide", true],
  ["Vitamin B3", true], // alias
  ["Hyaluronic Acid", true],
  ["Retinol", true],
  ["Madeup Ingredient", false],
  ["", false],
];

let pass = 0;
for (const [name, shouldFind] of tests) {
  const entry = lookupGlossary(name);
  const found = entry !== null;
  const ok = found === shouldFind;
  console.log(`${ok ? "PASS" : "FAIL"} lookupGlossary("${name}") → ${found ? "found" : "null"}`);
  if (entry) console.log(`  category="${entry.category}" benefits=[${entry.benefits.join(", ")}] url=${entry.glossaryUrl}`);
  if (ok) pass++;
}
console.log(`\n${pass}/${tests.length} passed`);
process.exit(pass === tests.length ? 0 : 1);

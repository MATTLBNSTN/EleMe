// Deterministic ingredient-glossary lookup.
//
// Parses the LOOKFANTASTIC glossary (ingredients.md at repo root) once at
// module load into a case-insensitive Map keyed by ingredient name. Used by
// the v8 pipeline (enrichWithGlossary) to fill the Ingredient glossary fields
// (category / benefits / glossaryUrl / imageUrl) deterministically instead
// of asking the LLM to produce them — part of slimming the ingredients agent
// output (see execplans/ingredients-agent-slim.md, M1/B2).
//
// The LLM is bad at these fields anyway: they come from a local file the
// model can't read, and they're not even rendered by IngredientsPanel today.
// A TS lookup is faster, free, and exact. When the file is missing or an
// ingredient isn't in the glossary, lookupGlossary returns null and the
// pipeline leaves the fields at their coerce defaults (no regression).
//
// Server-only: imports node:fs, mirrors v8-prompts.ts's load pattern.

import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";

const LF_BASE = "https://www.lookfantastic.com";

export interface GlossaryEntry {
  category: string;
  benefits: string[];
  glossaryUrl: string;
  imageUrl: string;
}

/** Common-name → canonical glossary-name aliases (lowercased on both sides).
 *  Covers INCI→consumer-name mappings so a lookup on the scientific INCI name
 *  (e.g. "Tocopherol") resolves to the glossary's consumer-facing entry
 *  ("Vitamin E"). */
const ALIASES: Record<string, string> = {
  "vitamin b3": "niacinamide",
  "vitamin c": "vitamin c", // already canonical, listed for clarity
  "vitamin e": "vitamin e",
  "hyaluronic acid": "hyaluronic acid",
  "centella": "centella asiatica",
  "cica": "centella asiatica",
  // INCI → consumer glossary name
  "tocopherol": "vitamin e",
  "sodium hyaluronate": "hyaluronic acid",
  "retinyl palmitate": "retinol",
  "retinol": "retinol",
  "ascorbic acid": "vitamin c",
  "panthenol": "provitamin b5",
  "niacinamide": "niacinamide",
};

let warnedMissing = false;

/** Parse section 1's 6-column table into a Map keyed by lowercased name. */
function buildGlossary(): Map<string, GlossaryEntry> {
  const path = resolve(process.cwd(), "ingredients.md");
  if (!existsSync(path)) {
    if (!warnedMissing) {
      warnedMissing = true;
      console.warn(`[glossary] ingredients.md not found at ${path}; lookup returns null`);
    }
    return new Map();
  }
  const text = readFileSync(path, "utf8");

  // Bound to section 1 (between '## 1.' and the next '## ' heading) so we
  // don't match the myth statements or filtered subsets later in the file.
  const start = text.indexOf("## 1.");
  const end = start === -1 ? -1 : text.indexOf("## ", start + 5);
  const section = start === -1 ? "" : text.slice(start, end === -1 ? undefined : end);

  const rowRe = /\|\s*\d+\s*\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|/g;
  const map = new Map<string, GlossaryEntry>();
  for (const m of section.matchAll(rowRe)) {
    const name = m[1].trim();
    const category = m[2].trim();
    const benefits = m[3].split(",").map((b) => b.trim()).filter(Boolean);
    let glossaryUrl = m[4].trim();
    const imageUrl = m[5].trim();
    if (glossaryUrl && glossaryUrl.startsWith("/")) glossaryUrl = LF_BASE + glossaryUrl;
    map.set(name.toLowerCase(), { category, benefits, glossaryUrl, imageUrl });
  }
  return map;
}

const glossary = buildGlossary();

/**
 * Look up an ingredient by INCI name (case-insensitive). Returns null if the
 * ingredient isn't in the glossary or the glossary file is missing. Tries, in
 * order: exact key match → common-name alias (e.g. "Tocopherol" → "Vitamin E")
 * → substring match (any glossary key contained in the input name, e.g.
 * "Hydrolyzed Hyaluronic Acid" matches "Hyaluronic Acid"). The substring pass
 * is O(n_keys) — fine for a ~17-entry glossary.
 */
export function lookupGlossary(inciName: string): GlossaryEntry | null {
  if (!inciName) return null;
  const key = inciName.toLowerCase();
  // 1. Exact + 2. alias
  const exact = glossary.get(key) ?? glossary.get(ALIASES[key] ?? "");
  if (exact) return exact;
  // 3. Substring: any glossary key contained in the ingredient name. Handles
  //    INCI variants like "Hydrolyzed Hyaluronic Acid" → "Hyaluronic Acid".
  for (const [glossKey, entry] of glossary) {
    if (key.includes(glossKey)) return entry;
  }
  return null;
}

/* ===================================================================
   Personas engine (agent 04) — pure TypeScript, no LLM.

   Implements the 4 fixed buyer-archetype match-percentage formulas from
   research-prompts/04-personas-agent.md. The 4 personas are fixed
   (hype-skeptic, high-roi, purist, time-poor); their tags, avatars, and
   ids are constants. Only the matchPercentage + a templated description
   (referencing the product's actual ingredient signals) vary.

   The brief is the contract; the formulas below mirror its tables.
   =================================================================== */

import type {
  ProductDocument,
  Ingredient,
  Persona,
  Source,
  SourceType,
} from "@/lib/product-v8";

// ──────────────────────── helpers ────────────────────────

function ingText(ing: Ingredient): string {
  return [ing.inciName, ing.commonName ?? "", ing.id].join(" ").toLowerCase();
}

function matches(ingredients: Ingredient[], keywords: string[]): Ingredient[] {
  const kws = keywords.map((k) => k.toLowerCase());
  return ingredients.filter((ing) => kws.some((k) => ingText(ing).includes(k)));
}

function hasRetinol(i: Ingredient[]): boolean {
  return matches(i, ["retinol", "retinal", "retinoid", "retin-a", "retinoate"]).length > 0;
}

function hasAcid(i: Ingredient[]): boolean {
  return (
    matches(i, ["salicylic acid", "glycolic acid", "lactic acid", "mandelic acid", " aha", "bha"]).length > 0
  );
}

function hasEncapsulation(i: Ingredient[]): boolean {
  return matches(i, ["encapsulated", "encapsulate"]).length > 0;
}

function hasMultiWeight(i: Ingredient[]): boolean {
  return matches(i, ["multi-weight", "multi weight", "multi-weight-ha"]).length > 0;
}

function hasFragrance(i: Ingredient[]): boolean {
  return matches(i, ["fragrance", "parfum", "parfumum"]).length > 0;
}

/** Silicone/filler in the top-N INCI positions. */
function fillerInTop(i: Ingredient[], n: number): boolean {
  const top = i.slice(0, n);
  return (
    matches(top, [
      "dimethicone",
      "cyclomethicone",
      "cyclopentasiloxane",
      "cyclohexasiloxane",
      "peg/ppg",
    ]).length > 0
  );
}

/** Parse a numeric pH from a "ph"-typed attribute label (e.g. "pH 5.4"). */
function phValue(doc: ProductDocument): number | null {
  const attr = doc.attributes.find((a) => a.type === "ph");
  if (!attr) return null;
  const m = attr.label.match(/(\d+(?:\.\d+)?)/);
  return m ? Number(m[1]) : null;
}

function hasFragranceFreeAttr(doc: ProductDocument): boolean {
  return doc.attributes.some(
    (a) => a.label.toLowerCase().includes("fragrance-free") || a.label.toLowerCase().includes("no fragrance"),
  );
}

function cap99(n: number): number {
  return Math.min(n, 99);
}

const nowIso = (): string => new Date().toISOString();

function src(id: string, notes: string): Source {
  return {
    id,
    type: "meta-analysis" as SourceType,
    title: "Persona match calculation",
    retrievedAt: nowIso(),
    confidence: 0.8,
    notes,
  };
}

// ──────────────────────── the 4 personas ────────────────────────

/** Savvy Hype-Skeptic — ingredient evidence density. */
function scoreHypeSkeptic(ingredients: Ingredient[]): { pct: number; note: string; desc: string } {
  // Count all ingredients by evidence level (the brief says "per ingredient").
  let verified = 0,
    mixed = 0,
    claimed = 0;
  for (const ing of ingredients) {
    if (ing.evidenceLevel === "verified") verified++;
    else if (ing.evidenceLevel === "mixed") mixed++;
    else if (ing.evidenceLevel === "claimed") claimed++;
  }
  const activeCount = ingredients.filter(
    (i) => i.level === "L2" || i.level === "L3" || i.level === "L4",
  ).length;
  let s = 50 + verified * 8 + mixed * 5 - claimed * 5;
  if (activeCount >= 4) s += 3;
  const pct = cap99(s);
  const note = `base 50 + ${verified} verified × 8 + ${mixed} mixed × 5 − ${claimed} claimed × 5${
    activeCount >= 4 ? ` + 3 (≥4 actives)` : ""
  } = ${s} → capped ${pct}`;
  const desc =
    verified >= 3
      ? `${verified} evidence-backed ingredients at efficacious dose; INCI transparency is high.`
      : `Few clinically backed actives (${verified} verified) — read the INCI before the marketing.`;
  return { pct, note, desc };
}

/** High-ROI Investor — active density vs price tier. */
function scoreHighRoi(doc: ProductDocument, ingredients: Ingredient[]): { pct: number; note: string; desc: string } {
  const l3l4 = ingredients.filter((i) => i.level === "L3" || i.level === "L4").length;
  const sophisticated = hasEncapsulation(ingredients) || hasMultiWeight(ingredients);
  const s = 50 + l3l4 * 6 + (sophisticated ? 4 : 0);
  // Price deviation vs category median — the brief requires a category median
  // which the data model does not carry. Use averageRetail as the baseline
  // (deviation 0 → no penalty) and note the gap. This avoids a fabricated median.
  const priceNote = "price-deviation penalty skipped: category median unavailable";
  const pct = cap99(s);
  const note = `base 50 + ${l3l4} L3/L4 × 6${sophisticated ? " + 4 (encapsulated/multi-weight)" : ""} = ${s} → capped ${pct}; ${priceNote}`;
  const desc = sophisticated
    ? `${l3l4} high-potency actives${hasEncapsulation(ingredients) ? " with encapsulation" : ""}; cost-per-result is defensible at this density.`
    : `${l3l4} high-potency actives; judge the premium against the active load.`;
  return { pct, note, desc };
}

/** Formulation Purist — vehicle, pH, encapsulation, absence of filler. */
function scorePurist(doc: ProductDocument, ingredients: Ingredient[]): { pct: number; note: string; desc: string } {
  const ph = phValue(doc);
  const phInBand = ph != null && ph >= 4.5 && ph <= 6.0;
  const fragFree = hasFragranceFreeAttr(doc) || !hasFragrance(ingredients);
  const fillerTop5 = fillerInTop(ingredients, 5);
  let s = 50;
  const parts: string[] = [];
  if (hasEncapsulation(ingredients)) { s += 8; parts.push("+8 encapsulation"); }
  if (phInBand) { s += 5; parts.push("+5 pH band"); }
  if (fragFree) { s += 5; parts.push("+5 fragrance-free"); }
  if (hasFragrance(ingredients)) { s -= 8; parts.push("−8 fragrance allergen"); }
  if (fillerTop5) { s -= 5; parts.push("−5 filler/silicone top-5"); }
  const pct = cap99(s);
  const note = `base 50 ${parts.join(" ")} = ${s} → capped ${pct}`;
  const desc =
    phInBand && fragFree
      ? `pH ${ph} in the therapeutic band${hasEncapsulation(ingredients) ? ", encapsulated delivery" : ""}; a clean clinical stack.`
      : `Check the vehicle${fillerTop5 ? " — filler in the top 5" : ""}${hasFragrance(ingredients) ? "; fragrance allergens present" : ""}.`;
  return { pct, note, desc };
}

/** Time-Poor Decision Maker — single-product concern coverage. */
function scoreTimePoor(ingredients: Ingredient[]): { pct: number; note: string; desc: string } {
  const coverage: { concern: string; kws: string[] }[] = [
    { concern: "barrier", kws: ["ceramide", "panthenol", "niacinamide"] },
    { concern: "hydration", kws: ["hyaluronic", "ha", "glycerin", "squalane"] },
    { concern: "anti-aging", kws: ["peptide", "retinol", "vitamin c", "ascorbic"] },
    { concern: "sebum", kws: ["niacinamide", "salicylic acid"] },
    { concern: "soothing", kws: ["centella", "panthenol", "allantoin", "cica"] },
  ];
  const addressed = coverage.filter((c) => matches(ingredients, c.kws).length > 0).length;
  let s = 50 + Math.min(addressed * 8, 32);
  const layeringConflict = hasRetinol(ingredients) && hasAcid(ingredients);
  if (layeringConflict) s -= 10;
  const pct = cap99(s);
  const note = `base 50 + ${addressed} concerns × 8 (capped +32)${layeringConflict ? " − 10 layering conflict" : ""} = ${s} → capped ${pct}`;
  const desc =
    addressed >= 3
      ? `One product covers ${addressed} concerns${layeringConflict ? " (but retinol+acid needs AM/PM layering)" : ""}; few bottles needed.`
      : `Covers ${addressed} concern${addressed === 1 ? "" : "s"} — a multi-step routine would fill the gaps.`;
  return { pct, note, desc };
}

// ──────────────────────── main ────────────────────────

/** Compute the 4 fixed personas for a product. Pure function. */
export function computePersonas(doc: ProductDocument): Persona[] {
  const { ingredients } = doc;

  const hype = scoreHypeSkeptic(ingredients);
  const roi = scoreHighRoi(doc, ingredients);
  const purist = scorePurist(doc, ingredients);
  const timePoor = scoreTimePoor(ingredients);

  const slug = doc.id;

  return [
    {
      id: "hype-skeptic",
      name: "The Savvy Hype-Skeptic",
      matchPercentage: hype.pct,
      description: hype.desc,
      tags: ["INCI-first", "Low FOMO"],
      avatar: "/img/Skeptic.png",
      source: src(`persona-score-hype-skeptic-${slug}`, hype.note),
    },
    {
      id: "high-roi",
      name: "The High-ROI Investor",
      matchPercentage: roi.pct,
      description: roi.desc,
      tags: ["Value density", "Premium OK"],
      avatar: "/img/high-ROI.png",
      source: src(`persona-score-high-roi-${slug}`, roi.note),
    },
    {
      id: "purist",
      name: "The Formulation Purist",
      matchPercentage: purist.pct,
      description: purist.desc,
      tags: ["Lab-minded", "pH-aware"],
      avatar: "/img/formulation.png",
      source: src(`persona-score-purist-${slug}`, purist.note),
    },
    {
      id: "time-poor",
      name: "The Time-Poor Decision Maker",
      matchPercentage: timePoor.pct,
      description: timePoor.desc,
      tags: ["One-step PM", "Low effort"],
      avatar: "/img/time-poor.png",
      source: src(`persona-score-time-poor-${slug}`, timePoor.note),
    },
  ];
}

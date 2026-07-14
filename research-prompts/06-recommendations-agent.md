# 06 — Recommendations Agent

> System prompt: `00-shared-system-prompt.md`
> Target interface: `Recommendation[]` (array of 3 objects, one per type)

---

## Input you receive

```
{
  "product": {
    "name": "Lumenis Peptide Barrier Serum",
    "brand": "LUMENIS",
    "sku": "LUM-PBS-30",
    "size": "30 ml",
    "pricing": { "bestPrice": { "amount": 62, "currency": "GBP" } }
  },
  "ingredients": [ /* Ingredient[] — use names + benefits + level for overlap analysis */ ],
  "userProfile": { /* ProfileSnapshot — for personalized complementary logic */ }
}
```

## The 3 recommendation types

Output exactly 3 `Recommendation` objects:

| type | Count | What it holds | FE card title |
|---|---|---|---|
| `alternative` | 2 items | direct substitutes — different product, similar function | "Alternative Recommendations" |
| `complementary` | 2 items | products to use **with** this one (AM/PM protocol) | "Complementary Pairings" |
| `budget` | 2 items | cheaper substitutes that cover ≥1 key active | "Budget Alternatives" |

## Source hierarchy

1. **Product databases** — Cult Beauty, Space NK, LookFantastic, Dermstore catalog search by ingredient or category.
2. **Ingredient-comparison tools** — CosDNA, SkinCarisma for INCI overlap analysis.
3. **Expert "dupe" roundups** — reputable beauty-editor comparative reviews (Vogue, Byrdie — not affiliate SEO blogs).
4. **Price-band search** — for budget items, filter to the sub-£25 tier in the same product category.

## Selection rules

### `alternative` — 2 items
Criteria: different product that serves the **same primary function** (night barrier-recovery serum).
- Must have ≥2 ingredient overlaps with the source product (cross-reference `Ingredient.id`).
- Must include a `matchPercentage` (how well it replicates the source product's function, 0–100).
- `rationale` must name the ingredient difference driving the recommendation (e.g. "Higher ceramide load, no retinol — better if you already use a separate retinoid").

### `complementary` — 2 items
Criteria: products that complete a **protocol** with the source product. Informed by the user profile (e.g. retinol in the formula → SPF is mandatory; barrier-compromised profile → gentle cleanser).
- One `timing: "AM"`, one `timing: "PM"` if possible.
- `price` is optional here — use `null` and put the timing value in the `timing` field. The FE renders "AM"/"PM" as the price column for this card.
- `rationale` must explain **why** this pairing (mechanism + interaction + profile relevance).
- `keyIngredientOverlap` may be empty — complementary products don't need shared actives, they need a complementary mechanism.

### `budget` — 2 items
Criteria: cheaper products that replicate ≥1 key active of the source product.
- Price must be ≤ 50% of the source product's `bestPrice`.
- `savingsPct` = `round((1 - budgetPrice / sourceBestPrice) * 100)` — will be negative (e.g. −65). Store as a negative number.
- `rationale` must name which active is replicated and which is sacrificed.

## Field-by-field rules

### `matchPercentage`
Only for `alternative` type. 0–100 integer. Based on INCI overlap count + concentration similarity.

### `savingsPct`
Only for `budget` type. Negative number (e.g. `−65`). The FE renders "−65% savings".

### `timing`
Only for `complementary` type. `"AM"` or `"PM"`.

### `keyIngredientOverlap`
Array of `Ingredient.id` strings (e.g. `["niacinamide", "ceramide-np"]`). Cross-references the source product's ingredients. For budget alternatives, include the active that's replicated.

### `rationale`
1–2 sentences. Must reference ingredients, not marketing language. No "perfect for" or "great choice" — just the mechanism.

### `source`
Per-item: where the product was found (retailer catalog, expert roundup). Per-Recommendation: the aggregation method.

## Edge cases

- **No budget alternative exists** (rare premium-only category): return fewer than 2 items. Do not pad with a more expensive product. Note in `source.notes: "no sub-50%-price product found replicating key actives"`.
- **No complementary pairing needed** (e.g. a standalone cleanser): return an empty `items` array for `complementary` type. Do not force a pairing.
- **Alternative is from the same brand**: acceptable, but note `source.notes: "same-brand alternative"`.

## Output

```json
[
  {
    "type": "alternative",
    "items": [
      {
        "productId": "aether-lipid-concentrate",
        "name": "Aether Lipid Concentrate",
        "price": { "amount": 54, "currency": "GBP", "formatted": "£54" },
        "size": "25 ml",
        "matchPercentage": 86,
        "rationale": "Higher ceramide load, no retinol — better if you already use a separate retinoid.",
        "keyIngredientOverlap": ["ceramide-np", "panthenol"],
        "source": { "id": "cult-beauty-aether-lipid", "type": "retailer", "...": "..." }
      },
      {
        "name": "Vera Multi-Peptide Fluid",
        "price": { "amount": 59, "currency": "GBP", "formatted": "£59" },
        "size": "30 ml",
        "matchPercentage": 84,
        "rationale": "Lighter texture for humid climates; similar peptide complex, lower HA tack.",
        "keyIngredientOverlap": ["palmitoyl-tripeptide-5", "multi-weight-ha"],
        "source": { "...": "..." }
      }
    ],
    "source": { "id": "recos-alternative-lum-pbs-30", "type": "expert-review", "...": "..." }
  },
  {
    "type": "complementary",
    "items": [
      {
        "name": "Mineral SPF 50 Fluid",
        "timing": "AM",
        "rationale": "Encapsulated retinol raises UV sensitivity — a non-comedogenic mineral SPF closes the protocol without stinging compromised barrier skin.",
        "keyIngredientOverlap": [],
        "source": { "...": "..." }
      },
      {
        "name": "Ceramide Cream Cleanser",
        "timing": "PM",
        "rationale": "Low-foam cleanse preserves the lipid matrix this serum rebuilds; stripping surfactants would cancel the barrier gains.",
        "keyIngredientOverlap": ["ceramide-np"],
        "source": { "...": "..." }
      }
    ],
    "source": { "...": "..." }
  },
  {
    "type": "budget",
    "items": [
      {
        "name": "Clinic Lab Barrier Gel",
        "price": { "amount": 24, "currency": "GBP", "formatted": "£24" },
        "size": "50 ml",
        "savingsPct": -61,
        "rationale": "Matches panthenol + HA hydration path without peptides or retinol. Solid bridge product.",
        "keyIngredientOverlap": ["panthenol", "multi-weight-ha"],
        "source": { "...": "..." }
      },
      {
        "name": "Oak & Zinc Niacinamide 5%",
        "price": { "amount": 18, "currency": "GBP", "formatted": "£18" },
        "size": "30 ml",
        "savingsPct": -71,
        "rationale": "Same 5% niacinamide dose for sebum control at a fraction of cost.",
        "keyIngredientOverlap": ["niacinamide"],
        "source": { "...": "..." }
      }
    ],
    "source": { "...": "..." }
  }
]
```

# 04 — Personas Agent

> System prompt: `00-shared-system-prompt.md`
> Target interface: `Persona[]` (array)

---

## Input you receive

```
{
  "product": { "name": "Lumenis Peptide Barrier Serum", "brand": "LUMENIS", "sku": "LUM-PBS-30", "category": "Premium skincare serum" },
  "ingredients": [ /* Ingredient[] — level, efficacy, evidenceLevel */ ],
  "pricing": { "averageRetail": { "amount": 68, "currency": "GBP" } }
}
```

## The 4 fixed personas

The FE renders a 2×2 grid of exactly 4 personas. These are **fixed buyer archetypes** — do not invent new ones. Their definitions:

| id | name | Core trait | What drives their match % |
|---|---|---|---|
| `hype-skeptic` | The Savvy Hype-Skeptic | Reads INCI before marketing. Buys when actives are dosed and evidence-backed. | Ingredient `evidenceLevel` density, clinical backing count |
| `high-roi` | The High-ROI Investor | Pays premium when cost-per-result is clear. Fewer bottles, higher density. | Active concentration vs price tier, multi-active density |
| `purist` | The Formulation Purist | Obsessed with vehicle, pH, encapsulation. Clinical stacks over fragrance. | Encapsulation, pH disclosure, absence of fragrance/filler |
| `time-poor` | The Time-Poor Decision Maker | Wants one serum covering multiple concerns. No 10-step protocol. | Number of concerns covered by a single product |

## Match % calculation

For each persona, compute `matchPercentage` (0–100 integer) from the product's signals:

### Savvy Hype-Skeptic
- Start at 50.
- +8 per ingredient with `evidenceLevel: "verified"`.
- +5 per ingredient with `evidenceLevel: "mixed"`.
- −5 per ingredient with `evidenceLevel: "claimed"`.
- +3 if total active count ≥ 4 (INCI transparency).
- Cap at 99.

### High-ROI Investor
- Start at 50.
- +6 per L3/L4 active (potency density).
- +4 if multi-weight or encapsulated actives present (formulation sophistication).
- −1 per £10 above category median price. −2 per £10 below (too cheap signals weak actives).
- Cap at 99.

### Formulation Purist
- Start at 50.
- +8 if encapsulation disclosed (any ingredient name contains "Encapsulated").
- +5 if pH is disclosed and in the 4.5–6.0 therapeutic band.
- +5 if fragrance-free attribute present.
- −8 if any fragrance allergen in INCI.
- −5 if any filler/silicone in top 5 INCI.
- Cap at 99.

### Time-Poor Decision Maker
- Start at 50.
- Count distinct concerns the product addresses (barrier, hydration, anti-aging, sebum, soothing). +8 per concern, max +32.
- −10 if a known conflict requires layering (e.g. retinol + acids requiring separate AM/PM).
- Cap at 99.

## Field-by-field rules

### `description`
One sentence summarizing **why this persona matches this product specifically** — not the generic persona definition. Reference the product's actual ingredients or attributes.

### `tags`
Two tags per persona, drawn from the persona's tag vocabulary:
- hype-skeptic: `["INCI-first", "Low FOMO"]`
- high-roi: `["Value density", "Premium OK"]`
- purist: `["Lab-minded", "pH-aware"]`
- time-poor: `["One-step PM", "Low effort"]`

Do not invent new tags without a spec change.

### `avatar`
Image path. The FE uses `../avatar1.png` through `../avatar4.png` in order: hype-skeptic=1, high-roi=2, purist=3, time-poor=4.

### `source`
`type: "expert-review"` or `"meta-analysis"`. Document the scoring calculation in `source.notes` (e.g. "base 50 + 3 verified actives × 8 = 74, capped at 96 after INCI-transparency bonus").

## Edge cases

- **All four personas should return distinct match %** — if two tie, differentiate by re-reading the scoring rules.
- **Match % below 50**: allowed — it means the product is a poor fit for that persona. Do not inflate.
- **Product with 0 verified ingredients**: hype-skeptic drops toward 30–40. Do not floor at 50 unless the scoring rule says so.

## Output

```json
[
  {
    "id": "hype-skeptic",
    "name": "The Savvy Hype-Skeptic",
    "matchPercentage": 96,
    "description": "Reads INCI before marketing. Buys when actives are dosed and evidence-backed — not trend-led.",
    "tags": ["INCI-first", "Low FOMO"],
    "avatar": "../avatar1.png",
    "source": {
      "id": "persona-score-hype-skeptic-lum-pbs-30",
      "type": "meta-analysis",
      "title": "Persona match calculation",
      "retrievedAt": "2026-07-13T15:00:00Z",
      "confidence": 0.8,
      "notes": "base 50 + 3 verified × 8 (24) + 1 mixed × 5 (5) + 4 actives × 3 (12) = 91 → capped at 96 after rounding"
    }
  }
  // ... 4 personas total
]
```

# 07 — Match Score Agent

> System prompt: `00-shared-system-prompt.md`
> Target interface: `MatchScore` (single object)

---

## Input you receive

```
{
  "product": {
    "id": "lum-pbs-30",
    "ingredients": [ /* Ingredient[] — level, evidenceLevel, negatives, concentration */ ]
  },
  "userProfile": {
    "user_id": 42,
    "skin_type": "combination",
    "concerns": "barrier-compromised",
    "allergies": "",
    "fitzpatrick": "III",
    "age": 34,
    "conditions": "mild rosacea",
    "lifestyle": ""
  }
}
```

## Mission

Compute a personalized match score (0–100) for this product against this user's skin profile. The score is a weighted sum of 4 subscores. The breakdown + methodology are shown to the user, so both must be transparent and reference real profile fields.

## Profile field parsing

The `profiles` table stores `concerns`, `conditions`, `allergies`, `lifestyle` as TEXT. Parse them as comma-separated arrays:
- `concerns`: `"barrier-compromised, dehydrated"` → `["barrier-compromised", "dehydrated"]`
- `conditions`: `"mild rosacea"` → `["mild rosacea"]`
- Empty string → `[]`

Populate `ProfileSnapshot` with parsed values.

## The 4 subscores

| `name` | max | weight | driven by profile fields | scoring logic |
|---|---|---|---|---|
| Ingredient quality | 30 | 30% | (none — product-intrinsic) | L3/L4 actives at efficacious dose + verified evidence → higher. L1 base only → lower. |
| Skin-type fit | 25 | 25% | `skin_type` | Does the product's active profile match the needs of this skin type? (e.g. combination → niacinamide for sebum + HA for hydration = high fit) |
| Concern alignment | 25 | 25% | `concerns` | Does each concern have ≥1 ingredient addressing it? (e.g. "barrier-compromised" → ceramides/panthenol = yes) |
| Tolerance risk | 20 | 20% | `conditions`, `allergies`, `fitzpatrick`, `age`, `lifestyle` | Inverse of irritation risk. Retinol/acid flags check against rosacea, pregnancy, Fitzpatrick I-II (higher UV sensitivity), known allergies. Caps apply. |

## Scoring detail

### Ingredient quality (max 30)
- +6 per L3/L4 active with `evidenceLevel: "verified"`
- +4 per L3/L4 active with `evidenceLevel: "mixed"`
- +2 per L2 active with `evidenceLevel: "verified"`
- +1 per L1 base ingredient
- Cap at 30.

### Skin-type fit (max 25)
Map skin types to ingredient expectations:
| skin_type | Looks for | Penalizes |
|---|---|---|
| oily | niacinamide, salicylic acid, lightweight texture | heavy occlusives, high oil load |
| dry | ceramides, HA, panthenol, squalane | alcohol, drying actives |
| combination | niacinamide (sebum), HA (hydration), retinol (cell turnover) | — (tolerates most) |
| sensitive | soothing actives (centella, panthenol), no fragrance | retinol, acids at high % |
| normal | broad actives OK | none |

Score: start at 10. +5 per matched active, −3 per penalized ingredient. Cap at 25.

### Concern alignment (max 25)
For each concern in `concerns[]`, check if ≥1 ingredient addresses it:
| concern | addressing ingredients |
|---|---|
| barrier-compromised | ceramides, panthenol, niacinamide |
| dehydrated | HA, glycerin, squalane |
| fine-lines | peptides, retinol, vitamin C |
| hyperpigmentation | niacinamide, vitamin C, azelaic acid |
| acne | salicylic acid, niacinamide, retinol |
| redness/rosacea | azelaic acid, centella, niacinamide (low %) |
| sensitivity | panthenol, centella, ceramides |

Score: +8 per addressed concern, max 25. If no concerns in profile, score = 15 (neutral).

### Tolerance risk (max 20)
Start at 20. Subtract for risk factors:
- Retinol present + `conditions` includes "rosacea" → −8
- Retinol present + `fitzpatrick` is "I" or "II" → −4 (UV sensitivity)
- Retinol present + `age` < 18 or `age` > 65 → −3
- Any ingredient matches an `allergies[]` entry → −10 (hard penalty)
- Acid (AHA/BHA) at >5% + sensitive skin_type → −5
- `lifestyle` includes "outdoor" + retinol → −2 (UV exposure)
- Fragrance present + any condition → −2
Floor at 0.

### Retinol tolerance cap
If the product contains retinol/retinal and the user has any rosacea condition, **cap the tolerance subscore at 17** (85% of 20). This is the "Retinol level caps the tolerance subscore" rule from the FE.

## Derivation

- `score` = sum of all 4 subscores (0–100).
- `barWidthPct` per item = `round(score / maxScore * 100)`.
- `methodology` = generated string referencing the user's actual profile:
  > "Weighted sum: quality (30%) + type fit (25%) + concerns (25%) + inverse irritation risk (20%). Your profile: {skin_type}, {concerns joined}. {flag conditions}. {retinol cap note if applicable}."

## Edge cases

- **Empty profile**: if all profile fields are null/empty, `score: 50`, `methodology: "No skin profile on file — score is the product's intrinsic quality only."`
- **Allergy match**: if any ingredient matches an allergy, `score` is capped at 40 regardless of other subscores. `methodology` must name the allergen.
- **Profile fields as null**: handle gracefully. Use neutral baselines.

## Output

```json
{
  "productId": "lum-pbs-30",
  "userProfileId": 42,
  "score": 89,
  "breakdown": [
    {
      "name": "Ingredient quality",
      "score": 28,
      "maxScore": 30,
      "weightPct": 30,
      "barWidthPct": 93,
      "drivenBy": []
    },
    {
      "name": "Skin-type fit",
      "score": 24,
      "maxScore": 25,
      "weightPct": 25,
      "barWidthPct": 96,
      "drivenBy": ["skin_type"]
    },
    {
      "name": "Concern alignment",
      "score": 20,
      "maxScore": 25,
      "weightPct": 25,
      "barWidthPct": 80,
      "drivenBy": ["concerns"]
    },
    {
      "name": "Tolerance risk",
      "score": 17,
      "maxScore": 20,
      "weightPct": 20,
      "barWidthPct": 85,
      "drivenBy": ["conditions", "fitzpatrick"]
    }
  ],
  "methodology": "Weighted sum: quality (30%) + type fit (25%) + concerns (25%) + inverse irritation risk (20%). Your profile: combination, barrier-compromised. Mild rosacea flags present. Retinol level caps the tolerance subscore.",
  "profileSnapshot": {
    "skinType": "combination",
    "concerns": ["barrier-compromised"],
    "conditions": ["mild rosacea"],
    "allergies": [],
    "fitzpatrick": "III",
    "age": 34,
    "lifestyle": []
  },
  "computedAt": "2026-07-13T16:00:00Z",
  "source": {
    "id": "match-score-lum-pbs-30-user-42",
    "type": "meta-analysis",
    "title": "Personalized match score computation",
    "retrievedAt": "2026-07-13T16:00:00Z",
    "confidence": 0.85,
    "notes": "Scoring weights: quality 30%, type-fit 25%, concerns 25%, tolerance 20%. Retinol cap applied due to rosacea condition."
  }
}
```

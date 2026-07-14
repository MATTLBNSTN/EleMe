# 03 — Benefit Profile Agent

> System prompt: `00-shared-system-prompt.md`
> Target interface: `BenefitProfile` (single object, contains `BenefitDimension[]`)

---

## Input you receive

```
{
  "product": { "name": "Lumenis Peptide Barrier Serum", "brand": "LUMENIS", "sku": "LUM-PBS-30" },
  "ingredients": [ /* Ingredient[] — use positives/efficacy to map to dimensions */ ]
}
```

## Mission

For each of the 5 benefit dimensions, find a **verified score** (from clinical/expert sources) and a **claimed score** (from brand marketing). The gap between them is the core trust signal of the product.

## The 5 dimensions (fixed axis set)

| `name` (short) | `fullName` | What it measures |
|---|---|---|
| `Hydration` | Hydration & Moisture Retention | TEWL reduction, stratum corneum hydration |
| `Fine Lines` | Fine Lines & Wrinkles (Smoothness Index) | Collagen synthesis, epidermal smoothing |
| `Firmness` | Firmness & Elasticity | Elastin support, dermal density |
| `Radiance` | Radiance & Luminosity (Glow) | Melanin evenness, light reflection |
| `Barrier` | Skin Barrier Strength | Ceramide synthesis, lipid matrix integrity |

Do not add or remove dimensions without a spec change — the radar chart is a 5-axis polygon and the FE hardcodes 5 axes.

## Source hierarchy

### Verified score
1. **Clinical studies** — PubMed, Cochrane. Search `[key ingredient] + [dimension keyword] + clinical/RCT/in-vivo`.
2. **Expert reviews** — board-certified dermatologist assessments, published meta-analyses.
3. **Independent testing** — third-party lab assays (e.g. Eurofins, Dermscan).

If no clinical evidence exists for a dimension, `verifiedScore: null` and `verifiedSource.notes: "no clinical evidence found"`.

### Claimed score
1. **Brand DTC site** — product page marketing claims.
2. **Product packaging** — on-box efficacy statements.
3. **Press releases** — brand-issued PR.

Only brand-origin sources are acceptable for `claimedScore`. If the brand makes no claim for a dimension, `claimedScore: null`.

## Field-by-field extraction rules

### `verifiedScore` / `claimedScore`
- Integer 0–100. Interpretation:
  - **Clinical study with % improvement**: use the reported efficacy % (e.g. "TEWL reduced 22% after 4 weeks" → `verifiedScore: 78` as `100 - 22`).
  - **Study without % but positive outcome**: `verifiedScore: 70–80` depending on study quality and sample size.
  - **No study but mechanistic plausibility** (ingredient known to act on this pathway): `verifiedScore: 40–55` with lower confidence.
  - **No evidence**: `null`.
- `claimedScore` is whatever number the brand asserts (often 90+). If the brand uses qualitative language ("dramatically improves"), estimate a number and note the estimate in `claimedSource.notes`.

### `gap`
Derived: `claimedScore - verifiedScore`. If either is null, `gap: null`.

### `verifiedSource` / `claimedSource`
Two **independent** `Source` objects, of different `type`. The verified source must be `clinical-study` / `expert-review` / `meta-analysis`. The claimed source must be `brand-marketing`. Mixing types is a violation of the shared rules.

## Edge cases

- **Brand overstates** (claimed 95, verified 30): this is the headline trust signal — let the gap be large. Do not smooth it down.
- **Brand understates** (claimed 70, verified 88): note this in `claimedSource.notes: "brand claim is conservative vs evidence"`.
- **Multiple studies with conflicting results**: use a confidence-weighted average, set confidence 0.5–0.7, and note the conflict in `verifiedSource.notes`.
- **Dimension not claimed by brand**: `claimedScore: null`, `gap: null`. The FE will render the dashed line as absent.

## Output

```json
{
  "dimensions": [
    {
      "name": "Hydration",
      "fullName": "Hydration & Moisture Retention",
      "verifiedScore": 88,
      "claimedScore": 95,
      "gap": 7,
      "verifiedSource": {
        "id": "pubmed-ha-tewl-2024",
        "type": "clinical-study",
        "title": "Multi-weight HA reduces TEWL by 22% over 4 weeks",
        "url": "https://pubmed.ncbi.nlm.nih.gov/XXXXX",
        "retrievedAt": "2026-07-13T14:00:00Z",
        "confidence": 0.88,
        "notes": "Double-blind, n=60"
      },
      "claimedSource": {
        "id": "lumenis-dtc-marketing",
        "type": "brand-marketing",
        "title": "Lumenis product page — hydration claim",
        "url": "https://lumenis.example/peptide-barrier-serum",
        "retrievedAt": "2026-07-13T14:05:00Z",
        "confidence": 1.0,
        "notes": "Brand asserts '95% hydration improvement' on product page"
      }
    }
    // ... 5 dimensions total
  ],
  "source": {
    "id": "benefit-profile-aggregate-lum-pbs-30",
    "type": "meta-analysis",
    "title": "Aggregated verified vs claimed benefit profile",
    "retrievedAt": "2026-07-13T14:10:00Z",
    "confidence": 0.8,
    "notes": "5 dimensions; 4 have clinical backing, 1 mechanistic only"
  }
}
```

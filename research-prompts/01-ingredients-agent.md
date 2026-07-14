# 01 — Ingredients Agent

> System prompt: `00-shared-system-prompt.md`
> Target interface: `Ingredient[]` (array)

---

## Input you receive

```
{
  "product": { "name": "Lumenis Peptide Barrier Serum", "brand": "LUMENIS", "sku": "LUM-PBS-30" },
  "ingredients": [
    { "inciName": "Niacinamide", "concentration": { "value": 5.0, "unit": "%" } }
    // ... the full INCI list with declared concentrations
  ],
  "localGlossary": "C:\\design\\lookfantastic-ingredients.md"  // cross-reference for category + benefits + URL
}
```

## Source hierarchy (consult in order)

1. **Clinical studies** — PubMed, Cochrane, Dermatology journals. Search `[ingredient] + "skin" + RCT/clinical/efficacy`.
2. **Ingredient glossaries** — `lookfantastic-ingredients.md` (local), Paula's Choice ingredient dictionary, FDA/EMA monographs, CosDNA.
3. **Expert reviews** — board-certified dermatologist content (not influencers).
4. **Social-listening aggregate** — for `chatter.status` only (mention volume determines the status key).

## Field-by-field extraction rules

### `inciName` / `commonName`
- `inciName` from the input INCI list.
- `commonName`: the consumer-facing name (e.g. Niacinamide → "Vitamin B3"). Source: glossary.

### `level` / `levelType`
Classification of the ingredient's role in this formula:
- `L1 BASE` — vehicle/base ingredients (water, glycerin, ceramides at maintenance dose)
- `L2 ACTIVE` — active at efficacious dose (peptides, HA)
- `L3 ACTIVE` — high-efficacy active (niacinamide 4–5%)
- `L4 HIGH` — potent/flagged active requiring caution (retinol, acids, hydroquinone)

Determine from concentration vs published efficacious range. If concentration is below efficacious range, demote one level.

### `concentration`
From the input INCI list. If the brand does not disclose concentration, search for third-party assays (CosDNA, independent lab tests). If unsourced, `{ "value": null, "unit": "%" }` and `source.notes: "concentration not disclosed by brand; no third-party assay found"`.

### `chatter.status` (and `label`)
Derived from social-listening mention volume for this ingredient over 30 days:
| mentionCount | status | label |
|---|---|---|
| > 10k | high | HIGH CHATTER |
| 3k–10k + velocity up | trending | TRENDING |
| 3k–10k stable | moderate | MODERATE |
| < 3k | low | LOW |
| controversy cluster present | issues | KNOWN ISSUES |

If you cannot access social-listening data, set `status: null`, `label: null`, `source.notes: "social-listening data unavailable"`.

### `positives` / `negatives`
- Each must cite a clinical study or reputable glossary in `source`.
- `positives`: evidence-backed benefits at this concentration. Include the efficacious dose if known (e.g. "Sebum regulation at 4–5%").
- `negatives`: known risks, contraindications, formulation interactions. Include threshold doses (e.g. "Flush risk above 10%").
- One to three semicolon-separated clauses each. No marketing language.

### `evidenceLevel`
- `"verified"` — at least one clinical study supports efficacy at this concentration.
- `"claimed"` — only brand/glossary claims exist, no clinical backing.
- `"mixed"` — some claims verified, others not. Explain in `source.notes`.

### `category` / `benefits` / `glossaryUrl` / `imageUrl`
Cross-reference `lookfantastic-ingredients.md`. If the ingredient appears in the glossary, populate from that row. If not, leave null.

### `source`
The single most authoritative source for this ingredient's efficacy claims. Prefer the clinical study; fall back to glossary.

## Edge cases

- **Ingredient not in glossary**: leave `category`/`benefits`/`glossaryUrl` null. Do not guess.
- **Concentration unknown**: set `concentration.value: null`, explain in notes. Still populate `positives`/`negatives` from the ingredient's general efficacy literature.
- **Retinol/retinal/retinoid**: always flag pregnancy contraindication and photosensitivity in `negatives` regardless of dose.
- **Known allergens** (fragrance, essential oils): always set `evidenceLevel: "verified"` with an allergy-registry source.

## Output

```json
[
  {
    "id": "niacinamide",
    "inciName": "Niacinamide",
    "commonName": "Vitamin B3",
    "level": "L3",
    "levelType": "ACTIVE",
    "concentration": { "value": 5.0, "unit": "%" },
    "chatter": { "status": "high", "label": "HIGH CHATTER", "mentionCount": 14800 },
    "positives": "Barrier ceramide synthesis; Sebum regulation at 4–5%",
    "negatives": "Flush risk above 10%; May pill under silicones",
    "category": "Key Ingredient",
    "benefits": ["Brightening", "Barrier-Supporting", "Pore-Refining"],
    "evidenceLevel": "verified",
    "glossaryUrl": "/c/health-beauty/face/niacinamide/",
    "imageUrl": "https://static.thcdn.com/widgets/95-en/19/original-Niacinamide-133219.jpg",
    "source": { "id": "...", "type": "clinical-study", "...": "..." }
  }
  // ... one object per ingredient
]
```

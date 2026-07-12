# ElementMe Luxury Skincare UI Specification

**Source:** Derived from `The Global Luxury Skincare Ecosyste.txt` (consumer discourse, manufacturer positioning, regional divergence)
**Purpose:** Define the perfect user interface for the ElementMe product-intelligence app when the scanned product belongs to the **global luxury skincare** category. This document specifies the UX, the required data points, the summarization logic, the on-screen display strategy, and the exact UI controls — specific enough to hand to a front-end implementation agent.
**Benchmark:** `ui-ux-pro-max` skill — design-system + `ux` / `chart` / `style` domain searches for a luxury skincare / scanner context.
**Date:** 2026-07-09

---

## 0. Executive Summary

The source document describes a market in transition from **symbolic luxury** (prestige-by-logo) to **functional luxury** (evidence-driven, clinically validated outcomes). The dominant user is the **"skintellectual"** — a highly educated consumer who distrusts marketing mythology, demands independent clinical substantiation, scrutinises INCI lists, and is regionally bifurcated:

- **European:** clinical preservation, minimalist 3–4 step routines, barrier-first, clean/organic.
- **Far Eastern:** active transformation, 6–12 step maximalist rituals, glass-skin, Hanbang / ferments / anti-glycation, device-integrated.

The ElementMe UI must therefore be a **trust-first intelligence dossier**, not a marketing page. Every screen must surface *evidence* (clinical data, INCI, peer-reviewed sourcing) ahead of *narrative*, expose marketing mythology as a flagged risk, and adapt its interpretation to the user's regional profile (collected during onboarding). This spec defines **7 data domains**, **6 summarisation rules**, **5 screen regions**, and **24 UI controls** to deliver that.

---

## 1. Design Foundation (from the skill)

### 1.1 Design system (`--design-system` for "luxury skincare cosmetics beauty wellness premium")
- **Pattern:** Hero-Centric + Social Proof (hero → features → CTA). *Adapted here as: Product identity hero → evidence panels → action bar.*
- **Recommended style:** **Soft UI Evolution** — subtle depth, improved shadows, accessibility-focused, WCAG AA+. Light ✓ Full / Dark ✓ Full.
- **Supporting style:** **Editorial Grid / Magazine** (print-inspired, asymmetric grid, pull quotes, large imagery) — matches the "skintellectual" reading model where information density is a trust signal (Xiaohongshu pattern).
- **Supporting style:** **Trust & Authority** (certification badges, expert credentials, before/after, security badges) — directly maps to the document's demand for clinical substantiation.
- **Typography:** Playfair Display (headings) + Inter (body) — "elegant, luxury, sophisticated, editorial."
- **Chart guidance:** Radar/Spider for multi-variable comparison (max 5–8 axes, grouped-bar fallback); Horizontal bar for rankings; raw-data-table fallback mandatory for a11y.

### 1.2 Why these styles map to the document
- The document's consumer is **skeptical and data-hungry** → Soft UI Evolution's calm, non-shouty surfaces + Editorial Grid's information density reward scrutiny instead of obscuring it.
- The document's #1 consumer grievance is **"longevity-washing"** (proprietary complexes without independent validation) → the Trust & Authority pattern's badge/certificate grid is the literal anti-dote: only show a badge when third-party evidence exists, and show *nothing* (or an explicit "unverified" marker) when it doesn't. Empty-badge honesty is the trust signal.

### 1.3 Design dials for this context
```bash
python .agents/skills/ui-ux-pro-max/scripts/search.py \
  "luxury skincare clinical evidence editorial" --design-system \
  --variance 3 --motion 3 --density 6
```
- `--variance 3` → minimal/centered (clinical calm, no brutalist noise).
- `--motion 3` → subtle micro-interactions only (this is a reading surface, not a marketing reel).
- `--density 6` → mid-density: enough information density to satisfy the skintellectual without becoming a dashboard.

---

## 2. Data Model: 7 Data Domains

The document's themes map to seven data domains that the LLM research pipeline must extract and that the UI must render. Each domain is traced to the source text so an implementation agent can verify coverage.

| # | Data Domain | Source theme | Core question it answers |
|---|---|---|---|
| D1 | **Product Identity & Brand Context** | "objets d'art", packaging, scarcity marketing, brand family | *What is this, who makes it, and where does it sit in the brand's portfolio?* |
| D2 | **Formulation & Ingredient Intelligence (INCI)** | "Skintellectual", INCI dissection, exosomes/liposomal delivery, ferments | *What's in it, what's the actives' concentration & delivery, and what's notable/risky?* |
| D3 | **Clinical Evidence & Efficacy** | "longevity-washing", independent clinical data, Pitera/TFC8 scrutiny | *Is there independent, peer-reviewed proof — or only in-house perception surveys?* |
| D4 | **Marketing Narrative vs Mythology** | proprietary complexes, scarcity claims, "the ritual", Skin Intelligence | *What is the brand claiming, and is the claim substantiated or marketing mythology?* |
| D5 | **Regional Relevance & Cultural Fit** | Europe clinical-preservation vs Far East active-transformation; Hanbang/ceramides/anti-glycation; Early C Late A | *Does this fit my regional skin philosophy and barrier biology?* |
| D6 | **Sustainability & Ethics** | EU clean-beauty (23% natural/organic), refillable packaging (42% of brands), cruelty-free, reformulation backlash | *Is it clean, ethical, and reformulation-safe?* |
| D7 | **Pricing & Retail Intelligence** | price-sensitivity, derma-cosmetics outcompeting heritage, Xiaohongshu/livestream commerce, device pairings | *What's the value proposition across retailers, and is the premium justified by evidence?* |

### 2.1 Detailed Data Points per Domain

**D1 — Product Identity & Brand Context**
- `brand`, `product_name`, `variant`, `size`, `category`, `subcategory` (e.g. "essence", "serum", "barrier cream")
- `brand_origin_region` (EU / KR / JP / CN / US) — drives D5 regional interpretation
- `brand_positioning` — one of: `dermatological_science`, `heritage_luxury`, `fashion_house_beauty`, `hanbang_herbal`, `biotech_longevity`, `device_paired`
- `proprietary_complex_name` (e.g. TFC8, Pitera, Ginseng Berry SR™, Mitopure) + `trademark_symbol`
- `packaging_notes` — refillable / objet_d_art / minimal / gold_legacy
- `application_ritual` — brand's prescribed application steps (e.g. Clé de Peau "press palms cheeks to temple ×3")
- `image_url`, `brand_logo_url`

**D2 — Formulation & Ingredient Intelligence (INCI)**
- Full `inci_list[]` = `{ rank, inci_name, display_name, role, concentration_pct, is_notable, info_text }`
  - `role` ∈ `{active, hydrator, emollient, barrier_repair, exfoliant, preservative, fragrance, colorant, surfactant, solvent, irritant, comedogenic, ph_adjuster}`
  - `delivery_system` on the active (e.g. `liposomal`, `encapsulated`, `time_released_multilayer`, `none`)
- `notable_actives[]` — the 3–5 star ingredients with claimed mechanism (e.g. "Syringaresinol — controls autophagy; reduces collagen-degrading enzymes")
- `risk_ingredients[]` — irritants, comedogenic (rating >3), potential allergens, fragrance/essential-oil flags
- `actives_concentration_verdict` — `high`, `clinical`, `cosmetic`, `homeopathic` (per the document's "high concentrations alone insufficient without delivery")
- `barrier_impact_score` (0–100) — derived: does this support or stress the barrier (matters for Asian thin-barrier biology)
- `contains_fragrance` (bool), `contains_essential_oils` (bool), `contains_alcohol_denat` (bool)
- `ph_range` (if known)

**D3 — Clinical Evidence & Efficacy**
- `independent_clinical_studies[]` = `{ title, journal, year, n_subjects, design, outcome_measure, result_summary, doi_url }`
- `in_house_surveys[]` = `{ claim, sample_size, result_pct }` — *always shown but visually demoted*
- `evidence_grade` ∈ `{ A: independent peer-reviewed, B: independent but industry-funded, C: in-house only, D: marketing claim only, F: no data }`
- `efficacy_scores{}` per outcome dimension: `hydration`, `barrier_integrity`, `anti_aging`, `brightening`, `soothing`, `texture_refinement` (each 0–100 or null)
- `claimed_mechanism` (e.g. "mitophagy via Mitopure", "TFC8 guides nutrients to cells")
- `peer_skepticism_summary` — summarised forum discourse (e.g. "PTT6 exosomes widely praised; Pitera debated as sake-yeast marketing")

**D4 — Marketing Narrative vs Mythology**
- `brand_claims[]` = `{ claim_text, claim_type, substantiation_status }`
  - `claim_type` ∈ `{ longevity, cellular_senescence, skin_intelligence, scarcity, ritual, ecosystem_dependency, other }`
  - `substantiation_status` ∈ `{ substantiated, partially_substantiated, unsubstantiated, contradicted }`
- `scarcity_metrics` — e.g. "600,000g raw → 1g active", "1,000-day cultivation", "15-stage extraction"
- `longevity_washing_flag` (bool) — true when premium price + proprietary complex + no independent data + heavy longevity vocabulary
- `ecosystem_dependency_flag` (bool) — brand claims product only works with sibling products
- `cash_grab_flag` (bool) — for fashion-house beauty (Chanel/Dior/Guerlain) without dermo focus

**D5 — Regional Relevance & Cultural Fit**
- `regional_fit_scores{}` = `{ EU: 0–100, KR: 0–100, JP: 0–100, CN: 0–100 }` — how well this product matches each region's philosophy
- `region_alignment_tags[]` — e.g. `["clinical_preservation", "barrier_first"]` for EU-friendly, or `["hanbang", "glass_skin", "maximalist_routine"]` for KR-friendly
- `regional_ingredient_notes{}` — per region (e.g. KR: "contains ferments aligned with Hanbang"; JP: "anti-glycation active present"; CN: "Early C/Late A compatible")
- `device_pairings[]` — at-home devices the product is engineered for: `LED`, `RF`, `microcurrent`, `HIFU`, `none` (per Medicube/Nuon Medical trend)
- `routine_fit` — `minimalist_3_4_step` | `maximalist_6_12_step` | `hybrid_one_and_done`

**D6 — Sustainability & Ethics**
- `cruelty_free` (bool + cert body)
- `vegan` (bool)
- `fragrance_free` (bool)
- `refillable_packaging` (bool)
- `clean_beauty_certs[]` (e.g. COSMOS, Ecocert, EU eco-label)
- `reformulation_history` — `{ last_reformulation_date, what_changed, community_backlash }` (per Biologique Recherche P50 case)
- `banned_substance_compliance` — EU banned-list status, China registration status
- `sourcing_transparency` ∈ `high` | `medium` | `low`

**D7 — Pricing & Retail Intelligence**
- `pricing[]` per retailer = `{ retailer, region, price, currency, per_ml, size, in_stock, url, last_checked }`
- `price_band` — `mass` | `premium` | `luxury` | `ultra_luxury`
- `value_for_evidence_score` (0–100) — derived: price ÷ evidence_grade weighting (the document's core "is the premium justified by science" question)
- `xohs_virality` (China) — Xiaohongshu mention volume / sentiment if available
- `livestream_availability` (bool) — China livestream-commerce channels

---

## 3. Summarisation Strategy (6 Rules)

The document's consumers are information-dense readers (Xiaohongshu rewards density) but also suffer "prestige fatigue" and dopamine-loop exhaustion. Therefore: **summarise aggressively at the top, disclose fully below.** Every summary must be auditable — tapping it expands to the underlying data.

### Summarisation rules

**S1 — One-line Verdict (the "is it worth it" answer).**
A single 140-char verdict that answers the document's central question — *"is the premium justified by science or sustained by marketing mythology?"* — using a four-state tag:
- `EVIDENCE-BACKED` — independent peer-reviewed proof exists (grade A/B).
- `PROMISING-BUT-UNVERIFIED` — strong claims, in-house data only (grade C).
- `LONGEVITY-WASHING` — proprietary complex + premium price + no independent data + heavy longevity vocabulary (the document's #1 grievance).
- `CASH-GRAB` — fashion-house beauty without dermo focus (Chanel/Dior/Guerlain pattern).
The verdict line is shown at the very top, above the fold, with the tag colour-coded (green / amber / orange / red) and a confidence score (0–100) for the LLM's certainty.

**S2 — Evidence-First Ordering.**
Within every domain, render in this order: (1) independent clinical data → (2) in-house surveys (visually demoted) → (3) brand narrative claims (tagged). Never let brand narrative precede evidence. This operationalises the consumer's "differentiate between marketing terminology and peer-reviewed clinical data."

**S3 — Substantiation Tag on Every Claim.**
Every brand claim (D4) carries a `substantiation_status` chip. Empty chips ("unsubstantiated") are *not* hidden — visible emptiness is the trust signal (per the document's "when a brand cannot point to published independent research, consumers dismiss the complex as longevity-washing").

**S4 — Regional Adaptation.**
The user's profile region (collected at onboarding) primes: (a) which `regional_fit_score` is highlighted; (b) which `region_alignment_tags` are surfaced first; (c) the verdict's framing (e.g. for an EU user, "barrier-first clinical preservation"; for a KR user, "active transformation, glass-skin aligned"). Users can switch region context manually.

**S5 — Risk-Over-Benefit Asymmetry.**
Risks (irritants, comedogenic, fragrance, reformulation backlash, ecosystem dependency) are summarised *before* benefits — the document's consumers treat undisclosed risk as betrayal. Risk summary is a 1-line "Watch outs" callout with a count ("3 watch-outs") that expands to the full list.

**S6 — Scannable Density (Xiaohongshu rule).**
Default to dense, labelled, tabular disclosure (the document: "Xiaohongshu's algorithm rewards information density"). Use tables for INCI & pricing, radar for efficacy, chips for tags. Avoid long prose paragraphs for anything except the Verdict and the Peer-Skepticism summary. Long-form brand narrative collapses under a `<details>` disclosure by default.

---

## 4. UX: User Journey & Screen Architecture

### 4.1 User journey (post-scan)
1. **Scan** barcode / type name → resolve (existing flow).
2. **Loading** screen (existing, themed) — labelled stages now reflect the dossier being built: "Cross-referencing INCI…", "Validating clinical evidence…", "Assessing marketing claims…", "Mapping regional fit…", "Compiling pricing…".
3. **Product Dossier** screen (the focus of this spec) — the 5-region layout below.
4. Optional **Compare** mode — overlay two products' radar charts + verdict tags.
5. Optional **Deep-Dive** modals per domain (full INCI list, full study list, full claims audit).

### 4.2 Product Dossier screen — 5 regions (top → bottom)

```
┌─────────────────────────────────────────────────────────────┐
│ R1. IDENTITY HERO          [EVIDENCE-BACKED · conf 88]      │
│  brand · name · variant · brand positioning · origin        │
│  [scarcity chip] [refillable chip] [device-paired chip]     │
├─────────────────────────────────────────────────────────────┤
│ R2. VERDICT BAR  — one-line verdict + confidence + value-  │
│  for-evidence score  +  "3 watch-outs" expandable           │
├─────────────────────────────────────────────────────────────┤
│ R3. EVIDENCE GRID  (3-col on lg, stacked on mobile)         │
│  ┌─ D3 Clinical Evidence ─┐ ┌─ D2 Formula Breakdown ─┐     │
│  │ evidence_grade badge   │ │ notable actives (3–5)   │     │
│  │ efficacy RADAR chart   │ │ risk ingredients list   │     │
│  │ studies (top 3)        │ │ full INCI <details>     │     │
│  └────────────────────────┘ └─────────────────────────┘     │
│  ┌─ D4 Claims Audit ──────────────────────────────────┐     │
│  │ brand_claim chips w/ substantiation_status        │     │
│  │ longevity-washing / cash-grab flags if present     │     │
│  └───────────────────────────────────────────────────┘     │
├─────────────────────────────────────────────────────────────┤
│ R4. REGIONAL & CULTURAL  — regional_fit bar (EU/KR/JP/CN),  │
│  alignment tags, routine_fit, device pairings               │
├─────────────────────────────────────────────────────────────┤
│ R5. RETAIL & ETHICS  — pricing table (per_ml sortable),     │
│  value-for-evidence score, sustainability badges,           │
│  reformulation history, sources                             │
└─────────────────────────────────────────────────────────────┘
```

### 4.3 Reading model
- **Skim path** (prestige-fatigued user): R1 → R2 (verdict) → bail or buy. ~5 seconds.
- **Skintellectual path**: R1 → R2 → R3 radar + studies → D2 INCI `<details>` → D4 claims audit → R5 sources. ~2 minutes.
- **Regional shopper path**: R1 → R4 → R5 (Xiaohongshu virality / livestream if CN).

The layout serves all three because R1/R2 are always visible, and R3–R5 progressively disclose.

---

## 5. UI Controls Specification (24 controls)

Each control is specified with: **purpose**, **data binding** (which domain/field), **component type**, **a11y/UX requirements**, and **implementation notes** for the front-end agent. Naming uses a `Lux*` prefix to namespace from the existing `ProductDetails` components.

### R1 — Identity Hero

| # | Control | Data | Type | Specs |
|---|---|---|---|---|
| 1 | `LuxProductImage` | D1 image_url, brand_logo_url | `<img>` w/ onError → `spa` glyph fallback (reuse existing `ProductImage`) | `h-48 object-cover`; `referrerPolicy="no-referrer"`; `loading="lazy"`; `alt` = brand + name |
| 2 | `LuxVerdictTag` | S1 verdict state + confidence | Colored pill (4 states) | `rounded-full px-md py-xs font-label-md uppercase tracking-wider`; colors: evidence=primary, promising=tertiary, longevity-wash=secondary, cash-grab=error; `aria-label` includes confidence % |
| 3 | `LuxIdentityBlock` | D1 brand, name, variant, brand_origin_region | Headline stack | `font-display-lg` for name, `font-body-lg text-on-surface-variant` for brand + variant; region shown as `text-label-sm uppercase` chip |
| 4 | `LuxPositioningChip` | D1 brand_positioning | Single chip | Maps each positioning to an icon + label (e.g. `science` → "Biotech longevity", `spa` → "Hanbang", `verified` → "Dermatological science", `warning` → "Fashion-house beauty"); 6 variants |
| 5 | `LuxContextChipRow` | D1 packaging_notes, device_pairings, scarcity_metrics | Inline chip list | e.g. "Refillable", "Objet d'art", "Device-paired: LED, RF", "Scarcity: 1g / 600kg raw"; each chip `bg-primary-container text-on-primary-container rounded-full px-md py-xs font-label-sm`; overflow wraps |

### R2 — Verdict Bar

| # | Control | Data | Type | Specs |
|---|---|---|---|---|
| 6 | `LuxOneLineVerdict` | S1 verdict text | `<p>` headline | `font-headline-md text-headline-md`; max 140 chars; `role="status"`; precede with screen-reader hint "Overall verdict:" |
| 7 | `LuxConfidenceMeter` | S1 confidence 0–100 | Inline horizontal meter | `role="meter" aria-valuenow={n} aria-valuemin={0} aria-valuemax={100} aria-label="Verdict confidence"`; bar `bg-surface-container-high` fill `bg-primary` `w-[n%]`; numeric label to the right |
| 8 | `LuxValueForEvidenceScore` | D7 value_for_evidence_score | Stat card | `bg-surface-container-lowest rounded-2xl p-md`; big number `font-headline-lg text-primary`; subtitle "value-for-evidence"; tooltip explaining formula (price ÷ evidence_grade) |
| 9 | `LuxWatchoutsCallout` | D2 risk_ingredients count, D4 ecosystem_dependency_flag | Expandable alert | Collapsed: `bg-secondary-container text-on-secondary-container rounded-2xl px-lg py-md` "⚠ N watch-outs" (no emoji — use `warning` Material Symbol / Phosphor `Warning`); expanded lists risks; `role="alert"` when expanded |

### R3 — Evidence Grid

| # | Control | Data | Type | Specs |
|---|---|---|---|---|
| 10 | `LuxEvidenceGradeBadge` | D3 evidence_grade A–F | Letter badge | 5 variants; `w-12 h-12 rounded-full flex items-center justify-center font-headline-md`; A=primary/B=primary-container/C=tertiary-container/D=secondary-container/F=error-container; `aria-label="Evidence grade A: independent peer-reviewed"` |
| 11 | `LuxEfficacyRadar` | D3 efficacy_scores{} | Radar/spider chart | 5–8 axes max (hydration, barrier, anti-aging, brightening, soothing, texture); library: Recharts or Chart.js; single dataset `--primary` at 20% fill; **mandatory grouped-bar fallback toggle** (a11y per skill: radar a11y grade B → must provide alt); `<canvas>` wrapped with `aria-label="Efficacy scores across 6 dimensions"` + adjacent `LuxEfficacyTable` (raw data, `visually-hidden` until toggled) |
| 12 | `LuxStudiesList` | D3 independent_clinical_studies[] | Ordered list, top 3 | Each item: title (link to DOI), journal+year, n_subjects, design badge (RCT / open-label / split-face), result_summary (≤200 chars); "View all N" expands; each `<li>` `border-b border-outline-variant py-md` |
| 13 | `LuxInHouseSurveys` | D3 in_house_surveys[] | Visually demoted list | Rendered in `bg-surface-container-low` with `opacity-80` and a "in-house — not independent" `LuxSubstantiationChip` (status `unsubstantiated`); always shown, never hidden |
| 14 | `LuxNotableActives` | D2 notable_actives[] | Card grid 3–5 items | Each: icon (`water_drop` for hydrator, `eco` for active, `science` for biotech), display_name `font-label-md`, claimed mechanism `font-body-sm`, `delivery_system` chip (liposomal / encapsulated / none); `bg-primary-container rounded-full p-sm` for icon |
| 15 | `LuxRiskIngredients` | D2 risk_ingredients[] | Tagged list | Each: `warning`/`dangerous` icon + name + role + comedogenic-rating number if >3; `bg-secondary-container/50` tinted; `aria-label` per item includes role |
| 16 | `LuxFullInciDisclosure` | D2 inci_list[] | Collapsible ordered list in `<details>` | Existing pattern from `ProductDetails.tsx:119-135` — keep; chevron `expand_more` rotates; numbered list with tabular-nums; notable items flagged with `star` icon-fill; `max-h-64 overflow-y-auto` |
| 17 | `LuxClaimsAudit` | D4 brand_claims[] | Claim chips with substantiation tag | Each chip: claim_text + `LuxSubstantiationChip` (substantiated=primary check_circle, partially=tertiary info, unsubstantiated=secondary warning, contradicted=error close); `claim_type` shown as small label; `longevity_washing_flag` & `ecosystem_dependency_flag` render as full-width alert banners above the chips |
| 18 | `LuxSubstantiationChip` | (shared sub-control) | Mini pill | 4 states (substantiated/partially/unsubstantiated/contradicted); icon + status word; `font-label-sm uppercase tracking-wider`; never renders empty text — empty state = explicit "unverified" |

### R4 — Regional & Cultural

| # | Control | Data | Type | Specs |
|---|---|---|---|---|
| 19 | `LuxRegionalFitBar` | D5 regional_fit_scores{EU,KR,JP,CN} | 4-segment horizontal bar | Each segment width = score%; segment colored by region (EU=primary, KR=tertiary, JP=primary-fixed-dim, CN=secondary); labels under each; clicking a segment reorders R3/R4 to that region's emphasis; `role="tablist"` w/ tabs |
| 20 | `LuxAlignmentTagRow` | D5 region_alignment_tags[], routine_fit | Inline tag list | e.g. "clinical preservation", "barrier-first", "glass-skin", "maximalist 6–12", "one-and-done hybrid"; `bg-primary-container/10 text-primary font-label-sm`; `routine_fit` shown as a separate emphasised chip |
| 21 | `LuxDevicePairings` | D5 device_pairings[] | Icon chip row | Icons: LED=`lightbulb`/`sun_max`, RF=`broadcast`, microcurrent=`bolt`, HIFU=`graphic_eq`; "Not device-paired" shown as muted if empty; tooltip per device |

### R5 — Retail & Ethics

| # | Control | Data | Type | Specs |
|---|---|---|---|---|
| 22 | `LuxPricingTable` | D7 pricing[] | Responsive table (mobile→stacked cards) | Reuse existing pattern from `ProductDetails.tsx:152-221` — mobile stacked `< sm`, table `sm+`; columns: retailer, size, price, per_ml, stock, checked; **add sort-by per_ml** (descending); retailer link `target="_blank" rel="noopener noreferrer"`; `caption.visually-hidden`; right-edge scroll-affordance gradient |
| 23 | `LuxSustainabilityBadgeRow` | D6 cruelty_free, vegan, fragrance_free, refillable, clean_beauty_certs | Icon badge row | Reuse existing `ProductDetails.tsx:281-300` pattern — circular badges `w-20 h-20`; icons: `cruelty_free`/`forest`/`air_freshener`/`recycling`/`verified`; only render badges that are true (empty = honest absence); `aria-label` per badge includes cert body |
| 24 | `LuxReformulationHistory` | D6 reformulation_history | Disclosure callout | Only renders if `last_reformulation_date` exists; `bg-tertiary-container/30`; shows what changed + community backlash summary; `details`/`summary`; flag icon `history`; ties to the Biologique Recherche P50 risk pattern |
| 25 | `LuxSourcesFooter` | all domains' source URLs | 2-col link grid | Reuse `ProductDetails.tsx:322-337`; each link `target="_blank" rel="noopener noreferrer"`; `kind` label; separate "peer-reviewed" sources visually (primary) from "brand/marketing" sources (muted) — this separation is itself a trust signal |

*(25 controls total; originally listed 24, `LuxSubstantiationChip` is a shared sub-component adding one.)*

---

## 6. Interaction & Behaviour Spec

| Behaviour | Spec |
|---|---|
| **Default disclosure** | All `<details>` (full INCI, full studies, full claims, reformulation history) **collapsed** on load. Summaries (S1–S6) visible. Tapping expands inline. |
| **Loading stages** | The existing `LoadingAnimation.tsx` STATUS_MESSAGES array should be re-themed to the dossier stages: `["Cross-referencing INCI…","Validating clinical evidence…","Auditing marketing claims…","Mapping regional fit…","Compiling pricing & sourcing…"]`. |
| **Region switch** | `LuxRegionalFitBar` segments act as tabs — selecting KR reorders D3 (Hanbang ferments first) and re-renders `LuxAlignmentTagRow` with KR tags; URL param `?region=KR` for shareability. |
| **Compare mode** | A "Compare" action in R1 opens a modal with two product radars overlaid + side-by-side verdict tags. Radar legend uses brand color per dataset. |
| **Reduced motion** | All chart reveals and chip entrances respect `prefers-reduced-motion` (existing `globals.css` block already handles this; new chart libs must opt out of entrance animations under the media query). |
| **Touch targets** | All chips, badges, tabs, disclosure summaries ≥44×44pt hit area (existing `min-h-[44px]` pattern). |
| **Dark mode** | All controls consume the existing Material-3 tokens (`bg-primary`, `text-on-surface-variant`, etc.) so the dark palette added in `globals.css` adapts automatically. **Do not** hardcode hex. |
| **Source trust separation** | `LuxSourcesFooter` visually separates peer-reviewed (primary color, `verified` icon) from brand/marketing (muted, `info` icon) — operationalises the document's "differentiate marketing terminology from peer-reviewed clinical data." |

---

## 7. Data-Point → Control → Screen-Region Matrix

This is the table to hand to the implementation agent. It proves every domain field has a home.

| Domain | Field | Control | Screen Region |
|---|---|---|---|
| D1 | image_url, brand_logo_url | `LuxProductImage` | R1 |
| D1 | brand, product_name, variant, brand_origin_region | `LuxIdentityBlock` | R1 |
| D1 | brand_positioning | `LuxPositioningChip` | R1 |
| D1 | packaging_notes, device_pairings, scarcity_metrics | `LuxContextChipRow` | R1 |
| D1 | proprietary_complex_name | `LuxContextChipRow` (chip) | R1 |
| D1 | application_ritual | (deferred to deep-dive modal) | — |
| D2 | inci_list[] | `LuxFullInciDisclosure` | R3 |
| D2 | notable_actives[] | `LuxNotableActives` | R3 |
| D2 | risk_ingredients[] | `LuxRiskIngredients` + `LuxWatchoutsCallout` | R3 / R2 |
| D2 | actives_concentration_verdict, delivery_system | (within `LuxNotableActives`) | R3 |
| D2 | barrier_impact_score | `LuxEfficacyRadar` (axis) | R3 |
| D2 | contains_fragrance, contains_essential_oils | `LuxRiskIngredients` (auto) | R3 |
| D3 | evidence_grade | `LuxEvidenceGradeBadge` | R3 |
| D3 | efficacy_scores{} | `LuxEfficacyRadar` + `LuxEfficacyTable` (a11y) | R3 |
| D3 | independent_clinical_studies[] | `LuxStudiesList` | R3 |
| D3 | in_house_surveys[] | `LuxInHouseSurveys` | R3 |
| D3 | claimed_mechanism | (within `LuxNotableActives`/`LuxClaimsAudit`) | R3 |
| D3 | peer_skepticism_summary | (within deep-dive modal / `LuxStudiesList` note) | R3+ |
| D4 | brand_claims[] | `LuxClaimsAudit` + `LuxSubstantiationChip` | R3 |
| D4 | scarcity_metrics | `LuxContextChipRow` (R1) + cross-ref in `LuxClaimsAudit` | R1 / R3 |
| D4 | longevity_washing_flag, ecosystem_dependency_flag, cash_grab_flag | Alert banners in `LuxClaimsAudit` | R3 |
| D5 | regional_fit_scores{} | `LuxRegionalFitBar` | R4 |
| D5 | region_alignment_tags[], routine_fit | `LuxAlignmentTagRow` | R4 |
| D5 | regional_ingredient_notes{} | (within `LuxAlignmentTagRow` tooltips) | R4 |
| D5 | device_pairings[] | `LuxDevicePairings` | R4 |
| D6 | cruelty_free, vegan, fragrance_free, refillable, clean_beauty_certs | `LuxSustainabilityBadgeRow` | R5 |
| D6 | reformulation_history | `LuxReformulationHistory` | R5 |
| D6 | banned_substance_compliance, sourcing_transparency | (chips in `LuxSustainabilityBadgeRow` or deep-dive) | R5 |
| D7 | pricing[] | `LuxPricingTable` | R5 |
| D7 | price_band | (chip in R1 `LuxContextChipRow`) | R1 |
| D7 | value_for_evidence_score | `LuxValueForEvidenceScore` | R2 |
| D7 | xohs_virality, livestream_availability | (chips in `LuxContextChipRow`, CN-region only) | R1 |
| — | verdict state + confidence | `LuxVerdictTag` + `LuxOneLineVerdict` + `LuxConfidenceMeter` | R1 / R2 |
| all | source URLs | `LuxSourcesFooter` | R5 |

---

## 8. Implementation Hand-off Notes

### 8.1 File structure (proposed)
```
src/components/luxury/
  LuxProductImage.tsx          (extends existing ProductImage)
  LuxVerdictTag.tsx
  LuxIdentityBlock.tsx
  LuxPositioningChip.tsx
  LuxContextChipRow.tsx
  LuxOneLineVerdict.tsx
  LuxConfidenceMeter.tsx
  LuxValueForEvidenceScore.tsx
  LuxWatchoutsCallout.tsx
  LuxEvidenceGradeBadge.tsx
  LuxEfficacyRadar.tsx          (+ LuxEfficacyTable.tsx a11y fallback)
  LuxStudiesList.tsx
  LuxInHouseSurveys.tsx
  LuxNotableActives.tsx
  LuxRiskIngredients.tsx
  LuxFullInciDisclosure.tsx     (refactor from ProductDetails.tsx:119-135)
  LuxClaimsAudit.tsx
  LuxSubstantiationChip.tsx
  LuxRegionalFitBar.tsx
  LuxAlignmentTagRow.tsx
  LuxDevicePairings.tsx
  LuxPricingTable.tsx           (refactor from ProductDetails.tsx:152-221)
  LuxSustainabilityBadgeRow.tsx (refactor from ProductDetails.tsx:281-300)
  LuxReformulationHistory.tsx
  LuxSourcesFooter.tsx          (refactor from ProductDetails.tsx:322-337)
src/components/luxury/ProductDossier.tsx   (the R1–R5 composition)
```

### 8.2 Type additions (`src/lib/types.ts`)
Add a `LuxuryReport` interface mirroring the D1–D7 fields above (each field nullable — the LLM may not find everything; null fields must render as "data not collected" rather than break the layout). The existing `ProductReport` can be extended or `LuxuryReport` wrapped alongside.

### 8.3 Mapping (`src/lib/mapper.ts`)
Extend `persistReport` to populate the new D1–D7 columns. The LLM system prompt (already referenced in `Specifications.txt`) must be updated to demand: independent studies with DOIs, in-house surveys separated, evidence_grade, substantiation_status per claim, regional_fit_scores, device_pairings, reformulation_history, value_for_evidence_score, and the four-state verdict.

### 8.4 Routing
When the scanned product's `category` resolves to a luxury-skincare subcategory, render `ProductDossier` (this spec) instead of the generic `ProductDetails`. A `brand_positioning` of `fashion_house_beauty` or `biotech_longevity` is a strong trigger; falling back to the generic view for non-luxury categories keeps the existing flow intact.

### 8.5 Accessibility acceptance criteria
- Radar chart always has a grouped-bar / raw-table fallback toggled by a "Show as table" button (skill: radar a11y grade B → mandatory alternative).
- Every `LuxSubstantiationChip` state has a non-color indicator (icon + word) — color is never the only signal (WCAG 1.4.1).
- `LuxVerdictTag` color + icon + word; `aria-label` includes confidence.
- `LuxConfidenceMeter` is a real `role="meter"` with `aria-valuenow/min/max`.
- All `<details>` summaries keyboard-operable; the existing global `:focus-visible` ring covers them.
- Pricing table retains `<caption class="visually-hidden">` + `<th scope="col">`.

### 8.6 Reuse from current codebase
The existing `ProductDetails.tsx` already implements correct primitives for: product image with fallback (`ProductImage`), INCI `<details>` disclosure, responsive pricing table with mobile-stacked cards, sustainability badge row, and sources footer. The luxury spec refactors these into `src/components/luxury/` with the new data bindings; **do not rebuild from scratch** — lift and rebind. The new work is: verdict bar, evidence grid (radar + studies + claims audit), regional fit bar.

---

## 9. Acceptance — "Done" looks like

A skintellectual user scans a bottle of Augustinus Bader The Rich Soothing Cream and within one screen sees, in order:
1. The product identity + a `LONGEVITY-WASHING` verdict tag (because Bader = proprietary TFC8 + premium price + no independent peer-reviewed studies, per the document) with confidence 72.
2. The one-line verdict: *"Premium proprietary complex; efficacy claims rest on in-house perception surveys, not independent trials."*
3. The value-for-evidence score (low) and a "2 watch-outs" callout (fragrance, ecosystem-dependency).
4. The evidence grid: grade C badge, efficacy radar (mostly null because no independent data), an empty `LuxStudiesList` with an honest "No independent peer-reviewed studies found" state, the demoted in-house surveys, and the claims audit with every Bader claim tagged `unsubstantiated`.
5. The regional fit bar showing low EU-fit (heavy texture ok for EU but the longevity-washing undercuts trust) and the sources footer separating brand sources (muted) from any independent ones (primary).

Scanning Sulwhasoo Ultimate S Cream instead surfaces: `EVIDENCE-BACKED` (if independent data exists) or `PROMISING-BUT-UNVERIFIED`, scarcity chips ("1g / 600kg raw, 1,000-day cultivation"), Hanbang alignment tags, KR-fit highlighted, device pairings if applicable, and the reformulation history callout empty.

This is the document made operational.

---

*Generated from `The Global Luxury Skincare Ecosyste.txt` using the `ui-ux-pro-max` skill. Run `python .agents/skills/ui-ux-pro-max/scripts/search.py "luxury skincare clinical evidence editorial" --design-system --variance 3 --motion 3 --density 6` to regenerate the benchmark, or `--domain chart "comparison radar"` / `--domain style "trust authority"` to refresh the supporting guidance.*

# User Profile — Swiss-Minimalism Restyle: 5 Variations

> Goal: bring the **user profile page** in line with the **product details page (v8)** styling and theme, without touching the existing TypeScript application. Each variation is a standalone HTML mockup plus a shared design rationale.

---

## 1. The target design language — "Swiss Minimalism"

The product details page (`src/components/product-v8/*`, reference `newproductpage.html`) is built on a strict Swiss-minimalist system. Every variation below adopts the same system so the two pages read as one product.

| Dimension | Rule |
|---|---|
| **Color** | Monochrome ink (`#000`) on canvas (`#FFF`); single accent green `#497128` reserved for the primary CTA, active match/score numerals, and verified-state fills. No second accent, no pastels. |
| **Surfaces** | Flat. No shadows, no gradients, no glassmorphism, no blur. Structure is carried entirely by 1px borders. |
| **Corners** | Square everywhere (`border-radius: 0`). The global reset `* { border-radius: 0 }` is reasserted in each mockup. |
| **Borders** | Outer card borders = `1px solid var(--hairline)` (`#000`). Inner row/divider borders = `1px solid var(--hairline-light)` (`#E5E5E5`). |
| **Type** | Inter, weights 400 / 600 / 700 / 800 / 900. Eyebrows = 12px / 600 / uppercase / `letter-spacing: 0.12em`. Card titles = 20px / 700 / `-0.01em`. Big numerals (match score) = 72px / 900 / `-0.06em`, accent green. |
| **Icons** | Inline stroke SVG only, `stroke-width: 2`, matched to a 24px box. No emoji, no Material Symbols, no raster. |
| **Buttons** | Primary = `bg-accent text-white`, 48px tall, 12px/600/uppercase/`0.12em`. Secondary = canvas/ink/hairline, **hover inverts** to `bg-ink text-canvas`. Icon buttons = 44×44 hairline, hover-invert. |
| **Bars** | Track `h-2 bg-surface-2` (`#E5E5E5`), fill `bg-ink` (or `bg-ink-muted` for friction), `transition: width 600ms ease`. |
| **Accordions** | Native `<details>`/`<summary>`; marker hidden; chevron SVG rotates on `group-open`. |
| **Motion** | Minimal. Bar-width transitions only (600ms ease). Chevron rotate. `prefers-reduced-motion` zeroes all transitions. |
| **Dark mode** | Ink ↔ canvas invert; accent shifts to `#7fb58a`; hairline stays. Tested independently. |
| **Accessibility** | Every input has a `<label>`; `:focus-visible` ring = `2px solid var(--accent)`; touch targets ≥ 44px; contrast ≥ 4.5:1 body / 3:1 secondary. |

### Shared token block (inlined in every mockup)

```css
:root {
  --accent: #497128;
  --accent-deep: #2D4A18;
  --ink: #000000;
  --ink-soft: #1A1A1A;
  --ink-muted: #525252;
  --ink-faint: #A3A3A3;
  --canvas: #FFFFFF;
  --surface-1: #eff2f6;
  --surface-2: #E5E5E5;
  --hairline: #000000;
  --hairline-light: #E5E5E5;
  --t: 200ms;
  --e: ease;
}
@media (prefers-color-scheme: dark) {
  :root {
    --accent: #7fb58a;
    --accent-deep: #5a8a64;
    --ink: #FDFBF7;
    --ink-soft: #E8E6E0;
    --ink-muted: #B5B5B0;
    --ink-faint: #6F6F6A;
    --canvas: #1a1c1a;
    --surface-1: #232623;
    --surface-2: #2E322E;
    --hairline: #FDFBF7;
    --hairline-light: #2E322E;
  }
}
* { margin:0; padding:0; box-sizing:border-box; border-radius:0; }
body { font-family: Inter, system-ui, sans-serif; color: var(--ink); background: var(--canvas); }
```

### Profile content carried over from the existing form

All five variations render the same data the live `ProfileForm.tsx` collects, so they're drop-in candidates:

1. **Identity / Demographics** — first name, last name, age, region, gender
2. **Skin Profile** — Fitzpatrick type (I–VI persona selector), foundation preference, skin type
3. **Clinical Data** — known-conditions toggle + Acne / Hyperpigmentation / Rosacea / Eczema
4. **Environmental & Lifestyle** — Sun exposure, Cold/dry, Pollution, Humidity
5. **Skin Concerns** — 10 chips (Fine Lines, Wrinkles, Dark Spots, Uneven Tone, Dullness, Texture, Pores, Redness, Dryness, Oiliness)
6. **Allergies & Sensitivities** — 32 ingredient toggles
7. **Action bar** — Scan / Cancel / Update

---

## 2. The five variations

Each is a distinct *layout strategy*, not just a re-skin. They share the token block above; they differ in information architecture, density, and interaction model.

### V1 — Canonical Swiss (three-column grid)
**File:** `profile-v1-canonical-swiss.html`

The most faithful mirror of the product page. Same sticky top bar (`SkinAnalyst · Profile Intelligence` + name + action buttons), same meta strip, same `grid-cols-[1fr_290px_1fr]` three-column shell. Left column = read-only "dossier" (skin type, concerns, lifestyle); middle column = the primary identity card with a CSS Fitzpatrick avatar and the match-style "Profile Completeness" numeral; right column = editable clinical + allergy panels with expandable `<details>` rows. Hover-invert everywhere. This is the **baseline** — the lowest-risk, highest-fidelity alignment.

**Best for:** users who move between product and profile frequently; parity of mental model.

---

### V2 — Editorial Dossier (single-column long-scroll)
**File:** `profile-v2-editorial-dossier.html`

Abandons the grid for a centered long-form column (`max-width: 720px`) that reads like a personal case file. Big eyebrow + a `product-title`-sized name header, then sections separated by full-bleed hairlines with sticky two-letter section numerals (01, 02, …) in the margin. A sticky left rail table-of-contents mirrors the product page's left-panel accordion. Inputs are borderless-into-hairline (underline-on-focus) to keep the editorial rhythm. The least "app-like", the most typographic.

**Best for:** a premium, content-first feel; print/export-friendly profile.

---

### V3 — Bento Dashboard (asymmetric grid)
**File:** `profile-v3-bento-dashboard.html`

A dense asymmetric bento grid (`grid-template-columns: repeat(6, 1fr)`) that treats the profile as a control panel. A large hero identity cell (avatar + name + Fitzpatrick badge + completeness numeral spanning 4 cols), then small bordered cells for each dimension: skin type, concerns (chips), allergies (chips), lifestyle (icon+label), clinical (toggle list). Match-score-style big numerals for "completeness" and "concerns tracked". Compact, info-dense, 8px-gap rhythm.

**Best for:** returning users who want to scan/edit at a glance; power users.

---

### V4 — Split Pane (master–detail)
**File:** `profile-v4-split-pane.html`

App-like two-pane shell. Left pane (290px) = a scrollable section index that mirrors the product page's ingredient-row list — each section is an expandable row with a hairline divider, hover-inverts, and shows a 2-letter code + title + a summary chip. Right pane = the active section rendered as a single bordered card with its form fields. The product page's top bar is reproduced verbatim. Most "tool-like", best for lots of fields without overwhelming.

**Best for:** a growing field set; keeps the screen calm as the profile schema expands.

---

### V5 — Stepwise Wizard (one card per step)
**File:** `profile-v5-stepwise-wizard.html`

One bordered card visible at a time, with a progress meter built from hairline-bordered step chips in the meta-strip position (mirrors the product page's badge row). Each step is one logical group (Identity → Skin Profile → Clinical → Lifestyle → Concerns → Allergies → Review). Prev = secondary (hover-invert), Next/Update = primary accent. A running "completeness" numeral in the header updates per step. Best for onboarding and re-onboarding; reduces first-time friction.

**Best for:** first-time setup and guided re-entry; lowest cognitive load.

---

## 3. How to choose

| If you want… | Pick |
|---|---|
| Maximum parity with the product page, lowest risk | **V1** |
| A premium, editorial, export-friendly feel | **V2** |
| A scannable, power-user control panel | **V3** |
| A calm, scalable app shell for a growing schema | **V4** |
| Guided onboarding / lowest first-time friction | **V5** |

## 4. What does NOT change across variations

- The token block (colors, type, radii, borders, motion).
- The icon set (inline stroke SVG, `stroke-width: 2`).
- The button grammar (primary accent / secondary hover-invert / icon 44×44).
- The data model (same six profile groups + action bar).
- Accessibility contract (labels on every input, `focus-visible` ring, ≥44px targets, reduced-motion, dark-mode parity).

## 5. Notes on implementation (for later, not in these mockups)

- The live app uses Tailwind v4 CSS-first theming (`globals.css` `@theme inline`); the Swiss tokens already exist there (`--swiss-*`). A real port would reuse `src/components/product-v8/Card.tsx` and the `text-eyebrow` / `text-card-title` font-size tokens rather than the ad-hoc CSS in these mockups.
- The Material-3 tokens (`--primary`, `--secondary-container`, …) and `rounded-full`/`shadow-*` classes on the current profile page would be replaced with `bg-canvas border border-hairline rounded-none` and Inter — no new tokens needed.
- The fixed bottom action bar (`Scan`/`Cancel`/`Update`) is retained in every variation but restyled to Swiss button grammar (square, hairline, hover-invert; primary in accent green).

# TheLook / ElementMe — UI Audit Report

**Audited:** `C:\TheLook` — Next.js 16 / React 19 / Tailwind v4 web app
**App:** ElementMe — cosmetics/skincare product intelligence (scan barcode → AI research → product report)
**Scope:** Interaction & UX patterns · Light/Dark contrast & theming · Layout & spacing / responsive · Icons & visual elements
**Method:** Static code review of all pages in `src/app/**` and components in `src/components/**`, benchmarked against the `ui-ux-pro-max` skill database (design-system + `ux` / `color` / `typography` / `web` domain searches for a "product intelligence / scanner tool" profile).
**Date:** 2026-07-08

> **Platform note:** The skill's interaction/layout/contrast rules are written for App UI (iOS/Android/React Native). This app is a **mobile-web** Next.js app, so I applied the rules that translate to the web (touch targets, safe areas, reduced motion, contrast, token theming) and flagged the RN-only ones as N/A.

---

## 1. Executive Summary & Scorecard

The implementation is **above average** for an early-phase product. The team has clearly already internalized several of the skill's rules: a Material-3 token system in CSS variables, deliberate WCAG-AA darkening of `--primary`/`--secondary`, a global `:focus-visible` ring, a skip link, `prefers-reduced-motion` handling, `aria-busy`/`disabled` double-submit prevention, and `role="alert"`/`aria-live"` on form errors. The 4/8dp spacing scale and adaptive gutters are clean.

The biggest gaps are: **(1) no dark mode at all** (the benchmark expects full dark support and the skill treats dual-theme contrast as a rule), **(2) hardcoded hex colors in the loading screen and one product card that bypass the token system**, **(3) no safe-area insets** so fixed chrome collides with the iOS notch / Android home indicator, and **(4) icon-system drift** — Material Symbols icon font instead of the skill's default Phosphor, with arbitrary per-use sizes and no `--icon-*` tokens.

| Dimension | Score | Critical | High | Medium | Low |
|---|---|---|---|---|---|
| Interaction & UX patterns | B | 0 | 1 | 4 | 4 |
| Light/Dark contrast & theming | C+ | 0 | 1 | 3 | 1 |
| Layout & spacing / responsive | B− | 0 | 1 | 1 | 3 |
| Icons & visual elements | C+ | 0 | 0 | 3 | 1 |
| **Total** | **B−** | **0** | **3** | **11** | **9** |

Issue IDs below use the convention `INT-#` (interaction), `THEME-#` (theming/contrast), `LAY-#` (layout), `ICON-#` (icons).

---

## 2. Design-System Benchmark (from the skill)

Generated with `search.py "product intelligence barcode scanner cosmetics skincare tool" --design-system`:

- **Pattern:** Product Demo + Features (video/mockup center, CTA right/bottom)
- **Recommended style:** Exaggerated Minimalism — bold minimalism, oversized typography, high contrast, negative space. **Light ✓ Full / Dark ✓ Full**, WCAG AA.
- **Recommended palette (Scanner & Document Manager):** Primary `#1E293B`, Accent `#2563EB`, Background `#F8FAFC`, Foreground `#0F172A`, Muted `#64748B`, Border `#E4E5E7`, Destructive `#DC2626`.
- **Recommended typography:** Rubik (heading) + Nunito Sans (body) — "e-commerce clean"; or Plus Jakarta Sans (single-family) for SaaS.
- **Pre-delivery must-haves:** no emojis as icons, `cursor-pointer` on clickables, hover transitions 150–300ms, light-mode text 4.5:1, visible focus states, `prefers-reduced-motion` respected, responsive at 375/768/1024/1440.

**How the app aligns:** The app's chosen palette (Material-3 green `#356b4a` + warm secondary `#9c5238`) is a defensible brand-driven deviation from the skill's neutral-grey scanner palette — and the team already did the WCAG darkening the skill would have asked for. Typography choice (Plus Jakarta Sans + Inter) maps exactly to the skill's "Friendly SaaS" / "Modern Professional" pairing. The biggest benchmark miss is the **"Dark ✓ Full"** expectation — the app is light-only.

---

## 3. Findings — Interaction & UX Patterns

### ✅ Doing well
- **Double-submit prevention & loading feedback:** every submit uses `disabled={pending}` + `aria-busy={pending}` + label morph ("Looking up…", "Please wait…", "Updating…") — `AuthForm.tsx:45-49`, `ScanClient.tsx:53-61`, `ProfileForm.tsx:369-376`. Matches skill rule `Loading Buttons` (High).
- **Async status announced to AT:** `LoadingAnimation.tsx:139` uses `role="status" aria-live="polite"` for the rotating status text (skill `Dynamic Updates`).
- **Form errors are assertive:** `role="alert" aria-live="assertive"` on error `<p>` in `AuthForm.tsx:38-42`, `ScanClient.tsx:48-52`, `ProfileForm.tsx:344-348`.
- **Reduced motion respected:** `globals.css:345-360` disables `scan-ring-*`, `pulse-core`, `animate-spin`, `fade-*` and clamps all transitions to 0.01ms under `prefers-reduced-motion` (skill `Reduced Motion`, Critical).
- **Camera cleanup on unmount:** `BarcodeScanner.tsx:21-26` stops the camera stream.
- **Error recovery paths:** `LoadingAnimation.tsx:97-117` offers "Try again" + "Edit profile" on analysis failure.
- **Touch targets mostly ≥44pt:** TopNav links `min-w-[44px] min-h-[44px]` (`TopNav.tsx:20,28,36`); action buttons `min-h-[44px]` (`ProfileForm.tsx:355,365,373`, `LoadingAnimation.tsx:107,113`); Fitzpatrick swatches 64×64 (`ProfileForm.tsx:204`).

### ⚠️ Issues

| ID | Sev | Issue | Evidence | Fix |
|---|---|---|---|---|
| **INT-1** | **High** | **Profile toggle touch target fails 44pt minimum height.** The "Known Conditions" toggle is `w-12 h-6` (48×24px) — only 24px tall. The `<label>` wraps only the toggle, so the tappable area is 48×24px. | `ProfileForm.tsx:251-265` | Grow the track to `h-12 w-16` (or wrap the `<label>` around the whole "Known Conditions" row so the entire row is the tap target) and add `role="switch" aria-checked={showConditions}` to the input. |
| **INT-2** | Medium | **Layout-shifting press state.** TopNav logo uses `active:scale-95 transition-transform` — the skill says use color/opacity/elevation for press states without changing layout bounds. | `TopNav.tsx:9` | Replace with `active:opacity-70 transition-opacity`. |
| **INT-3** | Medium | **Inconsistent press feedback across the top nav.** The logo has an `active:scale-95` press; the three nav icon-links have only `hover:text-primary` and no pressed/active state. Touch users get no feedback on the icon links. | `TopNav.tsx:18-41` | Add `active:opacity-70` (and ideally `aria-current="page"` on the active route) to all three nav links. |
| **INT-4** | Medium | **`<select>` affordance removed, not replaced.** Region select uses `appearance-none` but no custom chevron, so mobile users lose the visual cue that it's a dropdown. | `ProfileForm.tsx:143` | Add an absolutely-positioned `expand_more` Material Symbol inside a relative wrapper, or drop `appearance-none`. |
| **INT-5** | Medium | **Camera error not announced.** `BarcodeScanner.tsx:88` renders the error in a plain `<p>` with no `role`/`aria-live`, unlike the form-error pattern used elsewhere. | `BarcodeScanner.tsx:87-89` | Add `role="alert"` (or `aria-live="polite"`) to the error `<p>`. |
| **INT-6** | Medium | **Misleading progressbar value.** The analysis progress bar is indeterminate (it just pulses) but declares `aria-valuenow={67}`. Screen readers will announce "67%" that never changes. | `LoadingAnimation.tsx:144-146` | Omit `aria-valuenow` (and `aria-valuemin`/`aria-valuemax`) for an indeterminate bar, or drive `aria-valuenow` from real progress. |
| INT-7 | Low | Hover `transition-shadow duration-500` on profile cards exceeds the 150–300ms micro-interaction guideline (hover-only, so low impact on touch). | `ProfileForm.tsx:91,182,246,307` | Drop to `duration-300`. |
| INT-8 | Low | Toggle switch semantics: native `<input type="checkbox">` is styled as a switch but has no `role="switch"`/`aria-checked`. Knob `top-[-2px]` (28px knob in 24px track) overflows vertically. | `ProfileForm.tsx:251-265` | Add `role="switch"`; fix knob geometry. |
| INT-9 | Low | Camera scanner has no aiming reticle/frame overlay — users don't know where to point the camera. | `BarcodeScanner.tsx:82-86` | Overlay a bordered reticle on the `<video>`. |
| INT-10 | Low | `Cancel` on the loading screen navigates to `/scan` but does **not** abort the server-side research (the claimed lookup keeps running to completion and persists). | `LoadingAnimation.tsx:147-152` | Acceptable for v1; consider a cancel endpoint later. |

---

## 4. Findings — Light/Dark Contrast & Theming

### ✅ Doing well
- **Token-driven theming:** all colors flow through Material-3 CSS variables in `globals.css:145-197` and are mapped via `@theme inline` to Tailwind utilities (`bg-primary`, `text-on-surface-variant`, etc.). Almost no per-screen hardcoded color *outside the loading screen*.
- **Deliberate WCAG darkening:** `globals.css:10-13` documents that `--primary`/`--secondary` were darkened from the mockup pastels so white-on-color meets AA — exactly the skill's `color-accessible-pairs` practice.
- **Global focus indicator:** `globals.css:308-312` — `:where(a, button, input, select, textarea, summary):focus-visible { outline: 2px solid var(--primary); outline-offset: 2px }`. Satisfies WCAG 2.4.7 without per-element work.
- **Verified contrast passes (light mode):**
  - `--on-surface-variant #5c5c5c` on `--surface #FDFBF7` ≈ **6.4:1** ✓ AA
  - `--on-surface-variant #5c5c5c` on `--surface-container #f0eee7` ≈ **5.8:1** ✓ AA
  - `--primary #356b4a` on white ≈ **5.8:1** ✓ AA
  - `--secondary #9c5238` on white ≈ **7.1:1** ✓ AA
  - `--on-primary-container #1d2b21` on `--primary-container #dceae0` ≈ **12:1** ✓ AAA

### ⚠️ Issues

| ID | Sev | Issue | Evidence | Fix |
|---|---|---|---|---|
| **THEME-1** | **High** | **No dark mode at all.** No `prefers-color-scheme`, no `.dark` class, no theme toggle. The skill treats dual-theme contrast as a rule ("Both themes tested before delivery"; "Primary text contrast ≥4.5:1 in both light and dark mode") and the benchmark explicitly expects "Dark ✓ Full". The whole app forces light. | `grep dark:\|prefers-color-scheme\|.dark` → no matches in `src/` | Define a `.dark` (or `@media (prefers-color-scheme: dark)`) token block in `globals.css` mirroring `:root` with inverted surfaces (`--background`/`--surface` ≈ `#1a1c1a`, `--on-surface` ≈ `#e6e3dc`, etc.) and verify each palette pair for ≥4.5:1. Even an OS-following dark theme (no toggle) closes the rule. |
| **THEME-2** | Medium | **Hardcoded hex colors bypass the token system** and will not adapt to any future theme. The loading screen (which already has a `.theme-loading` scope) ignores its own tokens and inlines the default theme's green. | `LoadingAnimation.tsx:84,85,93,126,129,130,145`; `ProductDetails.tsx:261` (spotlight shadow `rgba(141,170,145,0.2)`) | Replace `text-[#356b4a]`, `bg-[#dceae0]`, `text-[#1d2b21]`, `bg-[#356b4a]` with `text-primary`, `bg-primary-container`, `text-on-primary-container`, `bg-primary`; replace the spotlight shadow color with `rgb(var(--primary-rgb) / 0.2)` or a token. |
| **THEME-3** | Medium | **`--outline` token misused as text/icon color → contrast failure.** `--outline #9e9e9e` is a Material-3 *border* role (~2.7:1 on white). It's used for the INCI ordinal numbers and the `info` glyph in confidence gaps — both fail 4.5:1 (text) and 3:1 (UI glyph). | `ProductDetails.tsx:127` (`text-outline font-label-sm tabular-nums`); `ProductDetails.tsx:313` (`material-symbols-outlined text-outline text-[16px]` `info`) | Switch to `text-on-surface-variant` (≈6.4:1) for the ordinal numbers, and `text-on-surface-variant` or `text-primary` for the `info` icon. Reserve `--outline` for borders only. |
| **THEME-4** | Medium | **`.theme-loading` palette is internally inconsistent.** Primary is blue (`#004ac6`), `primary-fixed-dim` is blue (`#b4c5ff`), but `--secondary` is green (`#006c49`) and `--secondary-container` is mint (`#6cf8bb`). Mixing green secondary into a blue theme is why the component falls back to hardcoded green (THEME-2). | `globals.css:199-247` | Either commit to a blue-secondary loading palette or drop `.theme-loading` and reuse `:root` so the loading screen inherits the app's green identity consistently. |
| **THEME-5** | Low | **Default (green) `:root` palette leaks blue tokens.** `--surface-dim #cbdbf5`, `--surface-container-high #dce9ff`, `--surface-container-highest #d3e4fe`, `--primary-fixed-dim #b4c5ff`, `--surface-tint #0053db`, `--inverse-*` are all blue — leftovers from the loading-screen palette. Unused by current components, but will render as blue if referenced. | `globals.css:151,152,158,162,163,189-194` | Sweep `:root` so every token is green-tinted (or remove unused tokens). |
| **THEME-6** | Low | Border/divider visibility in a *future* dark theme is not yet testable (THEME-1). Flagged here so it isn't forgotten: separators (`border-outline-variant #d4d4d4`) and `shadow-[0_4px_32px_rgba(0,0,0,0.02)]` on TopNav are tuned for light only. | `globals.css:195`, `TopNav.tsx:5` | Re-tune border alpha and shadow alpha for dark surfaces when dark mode lands. |

---

## 5. Findings — Layout & Spacing / Responsive

### ✅ Doing well
- **Clean 4/8dp spacing scale:** `--spacing-xs:4, sm:8, md:16, lg:24, xl:32, 2xl:48, 3xl:64` (`globals.css:75-84`). Every gap/padding in the app is a multiple of 4.
- **Consistent content width:** `max-w-container-max: 1280px` reused on every page (`scan/page.tsx:13`, `profile/setup/page.tsx:16`, `product/[id]/page.tsx:42`, `LoadingAnimation.tsx:90`, auth pages `:7`).
- **Adaptive gutters by breakpoint:** `px-md md:px-gutter` everywhere (e.g. `profile/setup/page.tsx:16`, `product/[id]/page.tsx:42`, `TopNav.tsx:6`).
- **Scroll/fixed coexistence handled:** `ProfileForm` page reserves `pb-[200px]` so the fixed bottom action bar can't hide the last form card (`profile/setup/page.tsx:17`).
- **Readable text measure:** long paragraphs capped at `max-w-[28rem]`/`[36rem]`/`[400px]`/`[500px]` (`LoadingAnimation.tsx:103`, `profile/setup/page.tsx:22`, `ProductDetails.tsx:110,232,285`).
- **Responsive grids:** ProductDetails `grid-cols-1 md:grid-cols-2 lg:grid-cols-3` with col-span rules (`ProductDetails.tsx:57`); pricing switches stacked-list `< sm:table` (`ProductDetails.tsx:162-221`).
- **Accessible table:** `<caption className="visually-hidden">` + `<th scope="col">` (`ProductDetails.tsx:187-196`).

### ⚠️ Issues

| ID | Sev | Issue | Evidence | Fix |
|---|---|---|---|---|
| **LAY-1** | **High** | **No `env(safe-area-inset-*)` anywhere.** On mobile web (iOS Safari notch/status bar, Android gesture bar), the sticky TopNav (`TopNav.tsx:5` `sticky top-0`) sits under the status bar, and the fixed bottom action bar on ProfileForm (`ProfileForm.tsx:351` `fixed bottom-0`) sits in the home-indicator zone — both are tappable content colliding with OS chrome. The skill rule `Safe Area Insets` (High) maps directly to mobile web via `env()`. | `grep safe-area-inset` → 0 | Add `padding-top: env(safe-area-inset-top)` to the header and `padding-bottom: env(safe-area-inset-bottom)` to the fixed bottom bar (and `padding-left/right: env(safe-area-inset-*)` in landscape). Add `<meta name="viewport" content="viewport-fit=cover">` if not present. |
| **LAY-2** | Medium | **ProfileForm fixed bottom bar has no safe-area bottom padding**, so the Scan/Cancel/Update buttons (the only `min-h-[44px]` guarantees) sit in the gesture area. (Subset of LAY-1, called out because it's the worst case.) | `ProfileForm.tsx:351` | `className="... pb-[max(1rem,env(safe-area-inset-bottom))]"`. |
| **LAY-3** | Low | **Spotlight quote uses off-scale type.** `font-headline-md text-[22px] leading-[32px] font-medium` is arbitrary — the app otherwise defines a `--text-*` scale (`globals.css:112-141`). | `ProductDetails.tsx:263` | Use `text-headline-md` (24/32) or add a `--text-headline-sm` token. |
| **LAY-4** | Low | **Pricing table horizontal-scroll has no affordance.** `overflow-x-auto` on `sm+` (`ProductDetails.tsx:185`) gives no visual cue that the table scrolls on narrow viewports. | `ProductDetails.tsx:185` | Add a subtle right-edge fade or a `scroll-px` hint. |
| **LAY-5** | Low | **Landscape with the fixed bottom bar** eats vertical space; no landscape-specific handling. | `ProfileForm.tsx:351` | Consider `sm:` dismissing the fixed bar to in-flow when viewport is short. |

---

## 6. Findings — Icons & Visual Elements

### ✅ Doing well
- **Vector-only icons** via Material Symbols Outlined (icon font, scalable). No raster PNG icons in `src/`. No emojis used as structural icons anywhere in the code.
- **Decorative icons hidden from AT:** `aria-hidden="true"` is consistently applied to every `<span className="material-symbols-outlined">` that's purely decorative.
- **Icon-text alignment:** icons paired with text via `flex items-center gap-sm` throughout (`TopNav.tsx:7-16`, `ScanClient.tsx:58`, `ProductDetails.tsx:81`, `ProfileForm.tsx:330-338`).
- **Native disclosure used for the INCI list:** `<details>/<summary>` with a rotating `expand_more` chevron (`ProductDetails.tsx:119-135`) — accessible by default.

### ⚠️ Issues

| ID | Sev | Issue | Evidence | Fix |
|---|---|---|---|---|
| **ICON-1** | Medium | **Icon library deviates from the skill default.** Skill default is **Phosphor (`@phosphor-icons/react`)**, Heroicons as fallback. The app uses **Material Symbols Outlined** loaded via a remote Google Fonts `<link>` in `<head>` (`layout.tsx:36-40`). Costs: (a) render-blocking external request; (b) the font ships ~2,000 glyphs even though ~25 are used — large payload; (c) ligature failure mode — if the font is blocked/offline, the raw text `barcode_scanner`, `clinical_notes`, `progress_activity` renders as literal words. | `layout.tsx:36-40` | Either (a) keep Material Symbols but self-host and subset to only the glyphs used (e.g. via `fonttools` subset) and add a CSS fallback that hides the ligature text until the font loads (`font-size: 0` → `1rem` on `.font-loaded`), or (b) migrate to `@phosphor-icons/react` which tree-shakes and ships as SVG React components (no font, no ligature risk). |
| **ICON-2** | Medium | **No `--icon-*` size tokens; 8+ arbitrary sizes used.** The skill says "Define icon sizes as design tokens (icon-sm, icon-md = 24pt, icon-lg)". The app uses `text-[14px]`, `[16px]`, `[18px]`, `[20px]`, `[24px]`, `[28px]`, `[32px]`, `[40px]`, `[48px]` ad-hoc. | `TopNav.tsx:12` (`24`), `signup/page.tsx:9` & `scan/page.tsx:15` (`48`), `BarcodeScanner.tsx:69,78` (`18`), `LoadingAnimation.tsx:84,126,130,140` (`28/40/40/18`), `ProductDetails.tsx:66,81,92,106,121,130,229,241,251,273,293,313` (`16/18/20/14/32`), `ProfileForm.tsx:332` (`24`) | Define `--icon-sm: 16px`, `--icon-md: 24px`, `--icon-lg: 32px`, `--icon-xl: 48px` in `@theme` (and maybe `--icon-xs: 14px`) and collapse the arbitrary values to those 4–5 steps. |
| **ICON-3** | Medium | **Filled vs outline mixed for the same semantic icon.** `verified` appears as `.icon-fill` in the ProductDetails "Verified" badge (`ProductDetails.tsx:66`) but as outline in the review spotlight (`ProductDetails.tsx:273`). The skill rule `Filled vs Outline Discipline` says use one style per hierarchy level. | `ProductDetails.tsx:66` vs `:273` | Pick one `verified` style for both card-context uses (recommend `icon-fill` since it's a positive trust signal). Also audit `science` (outline header vs outline items — consistent, OK) and `star` (`.icon-fill` via inline style on `:130` — fine, it's a "notable" marker). |
| **ICON-4** | Low | **`text-outline` icon contrast failure** — the `info` glyph in confidence gaps is `text-outline #9e9e9e` on white ≈ **2.7:1**, below the 3:1 minimum for UI glyphs. (Same root cause as THEME-3.) | `ProductDetails.tsx:313` | Change to `text-on-surface-variant` (≈6.4:1) or `text-primary`. |

---

## 7. Pre-Delivery Checklist (skill, web-applicable subset)

| Item | Status | Notes |
|---|---|---|
| No emojis used as icons | ✅ | None found. |
| Icons from a consistent family/style | ⚠️ | One family (Material Symbols), but filled/outline mixed (ICON-3) and not the skill default (ICON-1). |
| Pressed-state visuals don't shift layout | ❌ | TopNav logo `active:scale-95` shifts bounds (INT-2). |
| Semantic theme tokens used consistently | ⚠️ | Token system is good, but LoadingAnimation + one ProductDetails shadow hardcode hex (THEME-2). |
| Tappable elements give pressed feedback | ⚠️ | Logo yes; the three nav icon-links have hover only (INT-3). |
| Touch targets ≥44×44pt | ❌ | Profile toggle is 48×24 (INT-1). |
| Micro-interactions 150–300ms | ⚠️ | One `duration-500` hover (INT-7). |
| Disabled states clear & non-interactive | ✅ | `disabled:opacity-60` + `disabled={pending}` everywhere. |
| Screen-reader focus order matches visual | ✅ | Logical DOM order throughout. |
| Gesture regions avoid conflicts | ✅ | No nested tap/drag conflicts. |
| Primary text contrast ≥4.5:1 (light) | ✅ | Verified. |
| Primary text contrast ≥4.5:1 (dark) | ❌ | No dark mode (THEME-1). |
| Secondary text contrast ≥3:1 (both themes) | ✅ light / ❌ dark | `--on-surface-variant` ≈6.4:1 light; dark untested. |
| Dividers/borders visible in both themes | ⚠️ | Light only (THEME-6). |
| Modal/drawer scrim legibility | N/A | No modals/dialogs in the app. |
| Safe areas respected | ❌ | No `env(safe-area-inset-*)` (LAY-1). |
| Scroll content not hidden behind fixed bars | ✅ | `pb-[200px]` on profile setup clears the fixed bar. |
| Verified on small/large/tablet, portrait+landscape | ⚠️ | Responsive grids present; no landscape-specific handling (LAY-5). |
| Gutters adapt by device/orientation | ✅ | `px-md md:px-gutter`. |
| 4/8dp spacing rhythm | ✅ | Clean scale in `globals.css`. |
| Long-form text readable on larger devices | ✅ | `max-w-*` caps everywhere. |
| Meaningful images/icons have a11y labels | ✅ | `aria-hidden` on decorative; product `<img alt>` provided. |
| Form fields have labels/hints/errors | ✅ | `<label htmlFor>` + `role="alert"` errors. (Group captions use `<span>` not `<fieldset>/<legend>` — minor.) |
| Color is not the only indicator | ✅ | Conditions use icons + text + bg tint. |
| Reduced-motion & dynamic type supported | ✅ motion / N/A type | `prefers-reduced-motion` handled; web has no Dynamic Type equivalent. |
| Accessibility roles/states announced | ⚠️ | Toggle switch missing `role="switch"` (INT-8); progressbar `aria-valuenow` misleading (INT-6). |

---

## 8. Prioritized Remediation Plan

### Sprint 1 — Compliance & correctness (do first)
1. **THEME-1 — Add dark mode.** Even an OS-following `@media (prefers-color-scheme: dark)` token block in `globals.css` (no toggle needed for v1) closes the single biggest benchmark gap. Verify every `--on-*`/`--surface-*` pair for ≥4.5:1.
2. **THEME-3 + ICON-4 — Fix `--outline` misuse.** Swap `text-outline` → `text-on-surface-variant` on `ProductDetails.tsx:127` and `:313`. One-line change, removes a real WCAG failure.
3. **LAY-1 + LAY-2 — Add safe-area insets.** `padding: env(safe-area-inset-*)` on `TopNav.tsx:5` (top) and `ProfileForm.tsx:351` (bottom); add `viewport-fit=cover` to the viewport meta.
4. **INT-1 — Fix profile toggle target.** Enlarge the toggle to ≥44pt height (or make the whole "Known Conditions" row the tap target) and add `role="switch"`.

### Sprint 2 — Token hygiene & icon system
5. **THEME-2 — Remove hardcoded hex.** Replace the loading-screen `#356b4a` / `#dceae0` / `#1d2b21` literals with `text-primary` / `bg-primary-container` / `text-on-primary-container`; replace the spotlight `rgba(141,170,145,0.2)` with a token-driven shadow.
6. **THEME-4 / THEME-5 — Clean up the loading palette.** Either commit to a blue loading theme (drop the green `--secondary`) or delete `.theme-loading` and let the loading screen inherit `:root`; sweep the blue tokens out of `:root`.
7. **ICON-2 — Add `--icon-*` size tokens** and collapse the 8 arbitrary sizes to 4–5 steps.
8. **ICON-1 — Decide on the icon system.** Either self-host + subset Material Symbols (with a ligature-failure fallback), or migrate to `@phosphor-icons/react` to match the skill default and avoid the external render-blocking fetch.

### Sprint 3 — Polish
9. **INT-2 / INT-3** — Replace `active:scale-95` with `active:opacity-70`; add pressed feedback + `aria-current` to the three TopNav icon-links.
10. **INT-4** — Add a chevron to the Region `<select>` (or drop `appearance-none`).
11. **INT-5** — Add `role="alert"` to the BarcodeScanner error `<p>`.
12. **INT-6** — Remove the hardcoded `aria-valuenow={67}` from the indeterminate progressbar.
13. **ICON-3** — Pick one `verified` style (recommend `icon-fill`) for both ProductDetails uses.
14. **INT-7 / INT-8 / LAY-3 / LAY-4 / LAY-5** — Minor cleanups (hover duration, switch role, spotlight type scale, scroll affordance, landscape bar).

---

## 9. What's Already Strong (keep doing this)

- Material-3 CSS-variable token system with `@theme inline` mapping — the right foundation for the theming work above.
- Documented WCAG-AA darkening of brand colors (`globals.css:10-13`) — shows the team knows the rule.
- Global `:focus-visible` ring + skip link + `prefers-reduced-motion` block — the accessibility base layer is in place.
- `useActionState` + `aria-busy` + `disabled={pending}` + `role="alert"` error pattern is consistent across all three forms — a model for future forms.
- `pb-[200px]` to clear the fixed action bar — the scroll/fixed-coexistence rule already respected.
- `<caption visually-hidden>` + `<th scope="col">` + external-link `rel="noopener noreferrer"` — table a11y and security hygiene done right.
- Native `<details>/<summary>` for the INCI disclosure — the right primitive.

---

*Generated by the `ui-ux-pro-max` skill. Re-run `python .agents/skills/ui-ux-pro-max/scripts/search.py "product intelligence scanner tool" --design-system -f markdown` to refresh the benchmark, and `--domain ux "animation accessibility"` for a UX validation pass after Sprint 1.*

# Restyle the profile setup page as the V2 Editorial Dossier

This ExecPlan is a living document. The sections `Progress`, `Surprises & Discoveries`, `Decision Log`, and `Outcomes & Retrospective` must be kept up to date as work proceeds.

This document must be maintained in accordance with `.agents/PLANS.md` (repository root).

## Purpose / Big Picture

The profile setup page at `/profile/setup` is currently styled with the app's older Material-3 design language (rounded pill inputs, soft 32px-radius cards, Plus Jakarta Sans headings). The rest of the app's newer surfaces — the v8 product page and the global `TopNav` — use a "Swiss Minimalism" editorial language: square corners, 1px black hairline borders, Inter throughout, a single green accent. This change converts the profile page to the "V2 Editorial Dossier" design captured in the static mockup `examples/profile-v2-editorial-dossier.html`, so the profile reads like a printed case file: a large hero with the user's name, six numbered sections with a sticky table-of-contents rail on desktop, underline-style inputs, flat Fitzpatrick swatches, chip selectors, inline condition switches, live selection counts, and a fixed bottom action bar.

After this change, a signed-in user visiting `/profile/setup` sees the dossier layout, can edit every field exactly as before (the saved data format is unchanged), watches the hero meta and the concern/allergen counts update as they edit, and saves via the same server action as today. Verification: run the dev server, sign in, open `http://localhost:3000/profile/setup`, and observe the dossier layout; change a field and watch the hero meta update; save and confirm the values persist (the page redirects to `/scan`, and revisiting `/profile/setup` shows the saved values).

## Progress

- [x] (2026-07-17 10:00Z) Researched the mockup, the current form (`src/components/ProfileForm.tsx`), the page (`src/app/profile/setup/page.tsx`), the server action (`src/app/profile/setup/actions.ts`), the data layer (`src/lib/users.ts`), and the Swiss token layer in `src/app/globals.css`.
- [x] (2026-07-17 10:05Z) Confirmed against `node_modules/next/dist/docs/01-app/02-guides/forms.md` that the existing `useActionState` + `<form action={formAction}>` pattern is correct for this Next.js version (Next 16.2.10, React 19.2.4). No framework-level changes needed.
- [x] (2026-07-17 10:10Z) Resolved the four open design decisions with the user (see Decision Log).
- [x] (2026-07-17 10:15Z) Authored this ExecPlan.
- [x] (2026-07-17 21:40Z) Rewrote `src/components/ProfileForm.tsx` as the editorial dossier (hero, TOC rail with scrollspy, six reordered sections, live counts, dossier rows, fixed action bar).
- [x] (2026-07-17 21:45Z) Slimmed down `src/app/profile/setup/page.tsx` to a thin shell passing defaults + server-formatted `updatedLabel`. Added the `--swiss-on-accent` token to `src/app/globals.css` (see Decision Log).
- [x] (2026-07-17 21:50Z) `npm run build` passes (✓ Compiled successfully, TypeScript clean, `/profile/setup` in route list).
- [x] (2026-07-17 22:10Z) Browser verification on the already-running dev server (port 3000) with a session minted via `npx tsx scripts/mint-session.ts 11`: dossier layout at 1280px and 375px, TOC scrollspy, live hero meta (name/age/region/Fitzpatrick), live pull-stats (concerns 3, allergens 2 during edits), Fitzpatrick tooltip on real hover, dossier-row expand/collapse, Cancel restore, save round-trip (redirect to `/scan`, age + lifestyle persisted), dark mode via emulated `prefers-color-scheme`. All passed.
- [x] (2026-07-18 00:05Z) `npm run lint` reports 0 errors (6 pre-existing warnings elsewhere) after excluding vendored skill bundles (`ui-ux-pro-max-skill/**`, `.agents/skills/**`) from `eslint.config.mjs` at the user's request, and fixing one `react/no-unescaped-entities` apostrophe in the Concerns lede.

## Surprises & Discoveries

- Observation: The project warns in `AGENTS.md` that "this is NOT the Next.js you know" and to read `node_modules/next/dist/docs/` first. The forms guide there confirms the pattern this page already uses (Client Component + `useActionState` + server action receiving `FormData`) is the documented approach for Next 16 — no migration needed for a restyle.
  Evidence: `node_modules/next/dist/docs/01-app/02-guides/forms.md` sections "Validation errors" and "Pending states".
- Observation: Tailwind v4 named max-width utilities are broken in this repo by design collision — `--spacing-sm/md/lg/...` tokens make `max-w-sm` resolve to 8px. The globals.css comment explicitly says to use arbitrary values like `max-w-[720px]`.
  Evidence: comment block in `src/app/globals.css` lines 84-92.
- Observation: A `<button type="reset">` does not reset React controlled inputs. The current form is uncontrolled (uses `defaultValue`/`defaultChecked`), so its Cancel button works via native reset. The dossier needs controlled state (for live hero meta and counts), so Cancel must become an explicit "restore defaults" handler in React state.
  Evidence: standard React behavior; the current `ProfileForm.tsx` action bar relies on native reset today.
- Observation: The Swiss token layer already exists and maps 1:1 to the mockup's CSS variables (`--swiss-accent: #497128` equals the mockup's `--accent`, ink scale, hairlines, surfaces, and a dark-mode inversion via `prefers-color-scheme`). One gap was found during implementation: white text on the dark-mode accent (`#7fb58a`) is ~2:1 contrast, so a single `--swiss-on-accent` companion token was added (see Decision Log). Everything else came for free from the existing utilities.
  Evidence: `src/app/globals.css` lines 155-198 (token mapping) and 258-271 / 336-348 (light/dark values).
- Observation: The previous form had a latent data-loss bug: hiding the "Known conditions" list unmounted the condition checkboxes, so submitting with the list collapsed silently wiped the saved `conditions` column (unmounted inputs don't post). The rewrite fixes it — when the list is collapsed, the current selections are mirrored into `type="hidden"` inputs so they still submit. Selections are preserved; they are only cleared by explicitly untoggling a switch.
  Evidence: pre-rewrite `ProfileForm.tsx` rendered `{showConditions && (...checkboxes...)}` with no fallback; the rewrite's `{!showConditions && Array.from(conditions).map(v => <input type="hidden" .../>)}`.
- Observation: The repo's `.agents/skills/` and `ui-ux-pro-max-skill/` directories are vendored skill bundles with their own scripts; they produced all 46 pre-existing lint errors. Excluding them in `eslint.config.mjs` (user request) took `npm run lint` from 46 errors to 0.
  Evidence: lint output before/after; remaining 6 warnings are pre-existing in app code (`ScanClient.tsx`, `BarcodeScanner.tsx`, `layout.tsx`).
- Observation: Verifying the save round-trip surfaced that `scripts/mint-session.ts` defaults to user id 1, which does not exist in this database — `upsertProfile` then fails with `SqliteError: FOREIGN KEY constraint failed` and the dev server returns a 500 for the action. Minting a session for the real user (id 11) made the round-trip pass. Note: the round-trip test set that profile's age to 35 and toggled on the "sun" lifestyle factor; restore by hand in the UI if those weren't the prior values.
  Evidence: browser console log `SqliteError: FOREIGN KEY constraint failed at upsertProfile`; `SELECT id, email FROM users` returned only id 11.

## Decision Log

- Decision: Fitzpatrick selector uses the mockup's flat color swatch strip (six square cells, Roman numerals) but keeps the existing hover/focus clinical tooltip (skin color, sunburn, tanning, cancer-risk rows) from the current implementation.
  Rationale: User choice. The mockup look is the goal of the conversion, but the tooltip is a documented accessibility/clinical feature (FITZ-1) worth preserving; it adapts cleanly to square cells.
  Date/Author: 2026-07-17 / MATTLBNSTN + agent
- Decision: Keep the global Swiss `TopNav`; do not build the mockup's dossier top bar (no "case file" title, no bell icon, no duplicate Update button).
  Rationale: User choice. One consistent app-wide navigation; the dossier design starts at the hero below the nav.
  Date/Author: 2026-07-17 / MATTLBNSTN + agent
- Decision: Hero meta (age, region, Fitzpatrick) and the section pull-stats ("N tracked concerns", "N flagged allergens") update live as the user edits; the mockup's "Completeness 86/100" stat is dropped.
  Rationale: User choice. No completeness metric exists in the product, and inventing one was not wanted; live counts require converting the form from uncontrolled to controlled inputs.
  Date/Author: 2026-07-17 / MATTLBNSTN + agent
- Decision: Follow the mockup's section order and layout exactly: 01 Identity, 02 Skin Profile, 03 Concerns, 04 Lifestyle, 05 Clinical, 06 Allergies. Gender and Skin Type render as "dossier rows" (a compact key/value row reading "Tap to change") that expand an inline chip picker when activated.
  Rationale: User choice, "follow mockup exactly".
  Date/Author: 2026-07-17 / MATTLBNSTN + agent
- Decision: Keep the app's data vocabularies, not the mockup's demo values. Region stays the five region codes (AMER, LATAM, SSA, EU, APAC), lifestyle keeps its four stored slugs with existing labels, concerns keep the ten stored slugs, allergies keep the 32 ingredient names that match scanned-product ingredient rows, conditions keep the four clinical slugs.
  Rationale: The stored strings are matched against product data elsewhere (e.g. allergy flagging matches `ingredients.display_name`); changing labels/values would silently break matching and existing saved profiles.
  Date/Author: 2026-07-17 / agent (derived from comments in `ProfileForm.tsx`)
- Decision: Condition switches keep their one-line clinical descriptions under the label, using the mockup's `desc` slot that its inline-toggle component already supports (the mockup's master toggle shows a description).
  Rationale: The descriptions carry real safety guidance ("avoid heavy oils…"); the mockup component has a designed place for them, so keeping them is faithful to the design and safer for users.
  Date/Author: 2026-07-17 / agent
- Decision: Swatch colors come from the mockup (`#f7e0c8 … #5a3418`), not the app's older FITZPATRICK hex values; the tooltip text content stays the app's clinical copy.
  Rationale: Design fidelity for colors, content stability for clinical text.
  Date/Author: 2026-07-17 / agent
- Decision: Added one companion token, `--swiss-on-accent` (light: `#FFFFFF`; dark: `#0F1A0C`), mapped to the `text-on-accent` / `bg-on-accent` utilities, used for text and switch knobs on accent fills.
  Rationale: The dark-mode accent lightens to `#7fb58a`, where white text/knobs drop to ~2:1 contrast. The mockup itself has this flaw in dark mode; rather than ship an illegible dark palette, the token flips on-accent content to a deep green-ink (~9:1) only in dark mode. Light mode is pixel-faithful to the mockup. This revises the plan's earlier "no new color tokens" note.
  Date/Author: 2026-07-17 / agent
- Decision: The "Scan product" action-bar link is icon-only below the `sm` breakpoint (text label renders from `sm` up); its accessible name stays "Scan product".
  Rationale: At 375px the mockup's three full-width labeled buttons overflow the action bar by ~65px. Icon-only scan preserves all three actions with no horizontal scroll (verified: `document.documentElement.scrollWidth === clientWidth` at 375px).
  Date/Author: 2026-07-17 / agent
- Decision: Excluded `ui-ux-pro-max-skill/**` and `.agents/skills/**` from ESLint via `globalIgnores` in `eslint.config.mjs`.
  Rationale: User request — those are vendored skill bundles, not app code, and their pre-existing errors made `npm run lint` fail on every run regardless of app-code quality.
  Date/Author: 2026-07-18 / MATTLBNSTN

## Outcomes & Retrospective

Completed 2026-07-18. The profile setup page at `/profile/setup` now renders the V2 Editorial Dossier design end to end: hero with live name/meta and a server-formatted "Updated" eyebrow, sticky TOC rail with scrollspy on desktop, six numbered sections in the mockup's order, underline inputs, flat Fitzpatrick swatches with the preserved clinical tooltip and a dynamic description line, Gender and Skin Type as expanding dossier rows, live concern/allergen pull-stats, condition switches (with a hidden-input safeguard that fixes the old form's conditions-wipe bug), and a fixed Swiss action bar. All of it runs on the existing Swiss tokens plus one new `--swiss-on-accent` companion, so dark mode works with passing contrast.

Verification evidence: `npm run build` compiled with clean TypeScript; `npm run lint` reports 0 errors (6 pre-existing warnings in unrelated app files); in-browser checks on the dev server confirmed live updates (typing "Elena Marsh" updated the hero immediately; pull-stats tracked chip selections 0→3 and 0→2), the tooltip on real hover, dossier-row expansion, Cancel restoring saved values, a full save round-trip (submit → redirect to `/scan` → values persisted on revisit), mobile 375px layout without horizontal overflow, and dark mode.

What remains / known trade-offs: (1) The TOC rail can sit close to the section numbers at viewport widths 1024–1160px, a geometry inherited from the mockup itself. (2) The mockup's "Completeness 86/100" stat was dropped per decision; if a completeness metric is ever wanted, the controlled form state makes it easy to compute. (3) Foundation "Best for / Finish" descriptions and lifestyle icons were dropped to match the mockup's label-only chips; the stored values are unchanged. Lesson worth reusing: when converting an uncontrolled form to controlled inputs, audit every show/hide path for unmounted inputs — that is where the conditions-wipe bug was hiding.

## Context and Orientation

Repository: a Next.js 16.2.10 (App Router) + React 19.2.4 + Tailwind CSS v4 app called "TheLook" / "ElementMe", a skincare product scanner. Styling uses two design-token layers defined in `src/app/globals.css`: an older Material-3 layer (`bg-surface`, `text-on-surface`, `rounded-full` pills — used by the current profile form) and a newer "Swiss Minimalism" layer (`bg-canvas`, `text-ink`, `text-ink-muted`, `text-ink-faint`, `text-accent`, `bg-accent`, `border-hairline`, `border-hairline-light`, `bg-surface-1`, `font-swiss` — used by `src/components/TopNav.tsx` and the v8 product page). The dossier design uses the Swiss layer exclusively. Both layers flip to dark palettes via `prefers-color-scheme` in the same file, so using Swiss utilities yields dark mode without extra work.

Key files:

- `examples/profile-v2-editorial-dossier.html` — the target design. A static HTML/CSS mockup. Its structure: sticky top bar (dropped per decision), fixed left TOC rail with scrollspy (six anchor links), a 720px-centered "shell" containing a hero (eyebrow line, huge name, sub-copy, meta row of Age/Region/Fitzpatrick/Completeness) and six numbered `<section>`s, and a fixed bottom action bar (Scan product / Cancel / Update profile).
- `src/app/profile/setup/page.tsx` — server component. Calls `requireSession()`, `getProfile(userId)`, renders `TopNav` + heading + `ProfileForm` with a `defaults` object and the `saveProfile` action.
- `src/components/ProfileForm.tsx` — the client component being rewritten. Exports `ProfileDefaults` (twelve string/number fields) and the default form component. Today it is uncontrolled (`defaultValue`/`defaultChecked`) and Material-3 styled.
- `src/app/profile/setup/actions.ts` — the server action `saveProfile(prev, formData)`. Reads exactly these `FormData` keys: `first_name`, `last_name`, `age`, `region`, `gender`, `fitzpatrick`, `foundation`, `skin_type` (single values) and `conditions`, `lifestyle`, `concerns`, `allergies` (via `getAll`, joined with commas). Validates age 0-150, upserts, redirects to `/scan`. **The rewritten form must submit exactly these field names so this file stays untouched.**
- `src/lib/users.ts` — `ProfileRow` includes `updated_at` (ISO string). Used for the hero eyebrow "Updated 14 Jul 2026" line.
- `src/components/TopNav.tsx` — global Swiss nav, kept as-is.

Data vocabularies that must be preserved verbatim in the rewrite (they are the stored/matched values): `REGIONS = ["AMER","LATAM","SSA","EU","APAC"]`; `GENDERS = ["Male","Female","Mixed"]`; Fitzpatrick values `"I"`..`"VI"` with their clinical tooltip copy; `FOUNDATIONS` Liquid/Powder/Serum/Cream; `CONDITIONS` acne/hyperpigmentation/rosacea/eczema with descriptions; `LIFESTYLE` sun/ac/dust/hardwater with labels; `SKIN_TYPES` ""/oily/dry/combination/sensitive/normal; `CONCERNS` ten slug/label pairs; `ALLERGY_INGREDIENTS` 32 display names.

Terms used below: a "dossier row" is the mockup's compact key/value row (small uppercase key on the left, bold value on the right with a "Tap to change" sub-line, separated by hairlines). A "chip" is a small square bordered toggle button; selected chips are filled with the accent color. The "fitz strip" is the row of six square skin-tone swatches. "Pull stat" is the oversized accent numeral (e.g. "3" in "3 tracked concerns").

## Plan of Work

Two files change. No dependencies are added; no server code changes; `actions.ts` and the database are untouched.

**Milestone 1 — Rewrite `src/components/ProfileForm.tsx`.** The component stays a client component receiving `action` and `defaults`, plus one new optional prop `updatedLabel: string` (pre-formatted on the server to avoid any locale/timezone hydration drift). The form becomes fully controlled: string state for `first_name`, `last_name`, `age`, `region`, `gender`, `fitzpatrick`, `foundation`, `skin_type`, and `Set<string>` state for `conditions`, `lifestyle`, `concerns`, `allergies`, all initialized from `defaults`. UI-only state: `showConditions` (master toggle, default true), `fitzTip` (which swatch tooltip is visible), `openRow` (`"gender" | "skin_type" | null` for the expanding dossier rows), and `activeSection` (scrollspy). Every input keeps its exact `name` from the contract above; multi-value groups render one checkbox per option so `getAll` works unchanged.

The returned markup, in order: a `<nav aria-label="Profile sections">` TOC rail (fixed, `hidden lg:flex`, six anchor links to `#s1`..`#s6` with an IntersectionObserver scrollspy in a `useEffect`, rootMargin `-30% 0px -60% 0px`, mirroring the mockup's script); then the `<form>` containing a shell `div` (`mx-auto max-w-[720px] px-6 pt-12 pb-[160px] lg:px-8 lg:pt-16`), inside which sit: the hero (eyebrow "Profile · {updatedLabel}", `h1` with the live `first_name last_name` or "Your Profile", the mockup's sub-copy, and a meta row with live Age / Region / Fitzpatrick showing an em-dash when empty); then the six sections in mockup order; then the fixed action bar.

Section content mapping: 01 Identity holds the four underline inputs in a two-column grid (`first_name`, `last_name`, `age` as `type="number"`, `region` as a `<select>` with the mockup's inline SVG chevron via inline `style` background-image) plus the Gender dossier row. 02 Skin Profile holds the fitz strip (flat swatches, mockup hex colors, single-select radios, tooltip preserved, and a dynamic one-line description under the strip composed from the selected type's clinical copy) plus Foundation as single-select chips plus the Skin Type dossier row. 03 Concerns: pull stat with the live count, lede, ten multi-select chips. 04 Lifestyle: four multi-select chips (text only, no icons, per mockup). 05 Clinical: the master "Known conditions" inline toggle (UI-only show/hide) then four condition switches, each a real checkbox named `conditions` styled as the mockup's square switch, with the description line kept. 06 Allergies: pull stat with live count, lede, 32 multi-select chips.

Styling is Tailwind arbitrary values over Swiss tokens, matching the mockup's measurements: hero title `text-[40px] lg:text-[56px] font-extrabold tracking-[-0.03em] leading-[1.05]`; section titles `text-[28px] font-bold`; eyebrows `text-[12px] font-semibold uppercase tracking-[0.12em] text-ink-muted`; section numbers `lg:absolute lg:-left-14 lg:top-[50px] text-[12px] text-ink-faint`; underline inputs `h-11 w-full border-b border-hairline-light bg-transparent px-0 py-2 text-[16px] focus:border-b-2 focus:border-accent` (the global `:focus-visible` outline from globals.css stays — no `focus:outline-none`, per the repo's accessibility rule); chips `border border-hairline px-3 py-2 text-[11px] font-semibold uppercase tracking-[0.08em]` with `bg-accent text-white border-accent` when selected and `hover:bg-ink hover:text-canvas` when not; switches 44x24 square track with an 18px knob translating 20px when on; pull stat `text-[64px] font-black tracking-[-0.06em] text-accent`. The action bar is `fixed bottom-0 inset-x-0 z-50 border-t border-hairline bg-canvas` with a `max-w-[720px]` inner row: "Scan product" as a `Link` to `/scan` (secondary style, mockup grid SVG inline), "Cancel" as `type="button"` calling `handleReset` (restores all state from `defaults`), spacer, "Update profile" as the submit (`disabled={pending}`, label flips to "Updating…"). The error paragraph (`role="alert"`) stays above the bar.

Accessibility carries over or improves: fitz strip keeps `role="radiogroup"`, tooltips keep `role="tooltip"` and `aria-describedby` wiring plus Escape-to-dismiss; condition switches use `role="switch"` semantics via real checkboxes with `aria-checked` implicit; dossier-row buttons get `aria-expanded`; sections get `scroll-mt-24` so anchor jumps clear the sticky `TopNav`.

**Milestone 2 — Slim down `src/app/profile/setup/page.tsx`.** Remove the Material-3 heading block and container classes. Render `TopNav`, then `<main id="main" className="flex-1 w-full bg-canvas font-swiss text-ink">` wrapping only `<ProfileForm action={saveProfile} defaults={...} updatedLabel={...} />`. `updatedLabel` is computed server-side: `profile ? \`Updated ${new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(profile.updated_at))}\` : "New dossier"`. The `defaults` mapping is unchanged.

**Milestone 3 — Validate.** Build, lint, and a manual browser pass including a save round-trip and dark-mode check (detailed in Validation and Acceptance).

## Concrete Steps

All commands run from the repository root `C:\TheLook` (Git Bash on Windows).

1. Implement Milestone 1 and 2 (file edits; no commands).
2. Type-check and build: `npm run build`. Expect `✓ Compiled successfully` and no type errors; the route `/profile/setup` should appear in the route list.
3. Lint: `npm run lint`. Expect no errors (warnings pre-existing elsewhere are acceptable but none should reference the two edited files).
4. Manual run: `npm run dev`, then browse to `http://localhost:3000/profile/setup` (sign in first if needed; the demo seed script is `npm run seed:demo` if the local DB has no user).

## Validation and Acceptance

Automated: `npm run build` exits 0; `npm run lint` reports no issues in the edited files.

Manual, in the browser at `/profile/setup`:

- The page shows the dossier hero (large name or "Your Profile", eyebrow with the updated date, meta row) and six numbered sections in the order Identity, Skin Profile, Concerns, Lifestyle, Clinical, Allergies. On a viewport ≥1024px the TOC rail is visible at the left and its active link follows scroll; below 1024px the rail is hidden and section numbers sit above each eyebrow.
- Editing first/last name updates the hero title immediately; editing age/region updates the hero meta immediately; selecting a Fitzpatrick swatch updates the hero meta and the description line under the strip. Hovering or keyboard-focusing a swatch shows the clinical tooltip; Escape dismisses it.
- Selecting concern chips changes the "N tracked concerns" numeral immediately; same for allergy chips and "N flagged allergens".
- The Gender and Skin Type dossier rows expand their chip pickers on click (and via keyboard), show the chosen value in the row, and `aria-expanded` reflects state.
- Condition rows toggle as switches; the master "Known conditions" switch hides/shows the list without clearing selections.
- Cancel restores every field to the values present on page load; Update profile submits, the button shows "Updating…" while pending, and the app redirects to `/scan`. Revisiting `/profile/setup` shows the saved values (proves the `FormData` field-name contract held).
- With the OS in dark mode, the page renders the inverted Swiss palette (dark canvas, light ink, lighter green accent) with no unreadable text.
- With `prefers-reduced-motion` or simply by inspection, no element has rounded corners; the focus-visible outline appears on interactive elements when tabbing.

## Idempotence and Recovery

All edits are ordinary file rewrites under `src/`; the work tree is a git repository on branch `feat/agent-observability` with unrelated modified files, so recovery is per-file: `git checkout -- src/components/ProfileForm.tsx src/app/profile/setup/page.tsx` restores the previous implementation. No database migrations, no dependency changes, no generated artifacts; steps can be re-run in any order. The mockup file `examples/profile-v2-editorial-dossier.html` is read-only reference material and is not modified.

## Artifacts and Notes

Field-name contract with `src/app/profile/setup/actions.ts` (must not change): single-value inputs `first_name`, `last_name`, `age`, `region`, `gender`, `fitzpatrick`, `foundation`, `skin_type`; multi-value checkbox groups `conditions`, `lifestyle`, `concerns`, `allergies`.

Mockup measurements worth pinning (from the `<style>` block of the example): shell `max-width:720px`, section padding `48px 0 24px` with a `1px` hairline bottom border between sections, section number at `left:-56px; top:50px`, fitz strip `grid-template-columns:repeat(6,1fr); gap:4px` with square cells and a 2px accent outline on the selected cell, chips `padding:8px 12px`, switch track `44x24` with an `18px` knob, pull stat `64px/900`, action bar height driven by `48px` buttons with `12px 24px` bar padding.

## Interfaces and Dependencies

`src/components/ProfileForm.tsx` exports, unchanged in spirit:

    export interface ProfileDefaults {
      first_name: string; last_name: string; age: number | null;
      region: string; gender: string; fitzpatrick: string; foundation: string;
      conditions: string; lifestyle: string; skin_type: string;
      concerns: string; allergies: string;
    }
    export default function ProfileForm(props: {
      action: (prev: ProfileState, formData: FormData) => Promise<ProfileState>;
      defaults?: ProfileDefaults;
      updatedLabel: string; // new, required; formatted server-side
    }): JSX.Element;

`ProfileState` stays imported from `@/app/profile/setup/actions`. No new npm dependencies. Only `next/link`, `react` (`useState`, `useEffect`, `useActionState`), and existing project modules are used.

---

Revision note (2026-07-18): post-implementation pass. Filled in Progress/Outcomes to reflect completion; added the `--swiss-on-accent` token decision (dark-mode contrast gap found during implementation, revising the earlier "no new tokens" claim); recorded the conditions-wipe bug discovery and its hidden-input fix, the icon-only mobile Scan button, the mint-session foreign-key pitfall, and the user-requested ESLint exclusions for vendored skill bundles (`ui-ux-pro-max-skill/**`, `.agents/skills/**`) — `eslint.config.mjs` is therefore a third changed file beyond the two originally planned, alongside `src/app/globals.css` receiving the single token.

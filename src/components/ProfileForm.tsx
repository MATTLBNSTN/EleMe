"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useActionState } from "react";
import type { ProfileState } from "@/app/profile/setup/actions";

/*
  V2 Editorial Dossier profile form. Restyles the profile setup page to match
  examples/profile-v2-editorial-dossier.html: a printed-dossier aesthetic on
  the Swiss Minimalism token layer (bg-canvas / text-ink / border-hairline /
  bg-accent, see globals.css) — square corners, hairline rules, numbered
  sections, a sticky TOC rail with scrollspy on desktop, underline inputs,
  flat Fitzpatrick swatches, chip selectors, inline condition switches, live
  selection counts, and a fixed bottom action bar.

  The form is fully controlled so the hero meta (name, age, region,
  Fitzpatrick) and the concern/allergen pull-stats update live as the user
  edits. The FormData field-name contract with app/profile/setup/actions.ts
  is unchanged (first_name, last_name, age, region, gender, fitzpatrick,
  foundation, skin_type + multi-value conditions, lifestyle, concerns,
  allergies), so the server action and the stored data format are untouched.
*/

const REGIONS = ["AMER", "LATAM", "SSA", "EU", "APAC"];
const GENDERS = ["Male", "Female", "Mixed"];

// Fitzpatrick skin-tone swatches. Swatch colors come from the dossier mockup
// (examples/profile-v2-editorial-dossier.html); the clinical copy (skin color,
// sunburn, tanning, cancer-risk) is unchanged from the previous persona-photo
// selector and is sourced verbatim from the Fitzpatrick scale reference table.
// It drives both the hover/focus tooltip (FITZ-1) and the one-line description
// rendered under the strip for the selected type.
const FITZPATRICK: {
  value: string;
  color: string;
  skinType: string;
  skinColor: string;
  sunburn: string;
  tanning: string;
  cancerRisk: string;
}[] = [
  { value: "I", color: "#f7e0c8", skinType: "Skin Type I", skinColor: "Light, pale white", sunburn: "Always burns", tanning: "Never tans", cancerRisk: "Greatest risk" },
  { value: "II", color: "#f0c8a0", skinType: "Skin Type II", skinColor: "White, fair", sunburn: "Usually burns", tanning: "Tans with difficulty", cancerRisk: "High risk" },
  { value: "III", color: "#e0a878", skinType: "Skin Type III", skinColor: "Medium, white to olive", sunburn: "Sometimes mild burns", tanning: "Gradually tans to olive", cancerRisk: "High risk" },
  { value: "IV", color: "#c8855a", skinType: "Skin Type IV", skinColor: "Beige olive, moderate brown", sunburn: "Rarely burns", tanning: "Easy tans to moderate brown", cancerRisk: "At risk" },
  { value: "V", color: "#8a5530", skinType: "Skin Type V", skinColor: "Brown, dark brown", sunburn: "Very rarely burns", tanning: "Tans very easily", cancerRisk: "Relatively rare" },
  { value: "VI", color: "#5a3418", skinType: "Skin Type VI", skinColor: "Very dark brown to black", sunburn: "Never burns", tanning: "Always tans", cancerRisk: "Relatively rare" },
];

// Foundation preference. Stored as the bare label; the previous card layout's
// "Best for / Finish" descriptions were dropped to match the mockup's
// label-only chips.
const FOUNDATIONS = ["Liquid", "Powder", "Serum", "Cream"];

const CONDITIONS: { value: string; label: string; desc: string }[] = [
  { value: "acne", label: "Acne", desc: "Needs sebum regulation. Avoid heavy oils (comedogenic rating > 3) and pore-clogging silicones." },
  { value: "hyperpigmentation", label: "Hyperpigmentation", desc: "Requires tyrosinase inhibitors (Vitamin C, Kojic Acid) and strict UV protection formulation." },
  { value: "rosacea", label: "Rosacea", desc: "Needs anti-inflammatory agents. Avoid vasodilators, strong acids, and fragranced components." },
  { value: "eczema", label: "Eczema", desc: "Requires barrier repair (ceramides, cholesterol). Avoid essential oils and harsh surfactants." },
];

// Lifestyle factors. The old Material-3 layout showed a Material Symbols icon
// per factor; the dossier mockup's chips are text-only, so icons are dropped.
const LIFESTYLE: { value: string; label: string }[] = [
  { value: "sun", label: "High Sun Exposure" },
  { value: "ac", label: "Frequent Air Conditioning" },
  { value: "dust", label: "Dust / Industrial Environments" },
  { value: "hardwater", label: "Hard Water Usage" },
];

const SKIN_TYPES = ["", "oily", "dry", "combination", "sensitive", "normal"];

// Concerns sourced from concerns.txt (10 ageing/skin concerns). Stored as
// short slugs in the `concerns` column — separate from `conditions`, which
// holds clinical conditions like acne/rosacea. Labels are intentionally
// consumer-friendly (reviewed with the user group); the `value` slugs stay
// clinical/stable so existing profiles, persistence, and the match-score
// CONCERN_MAP logic are unaffected by label rewording.
const CONCERNS: { value: string; label: string }[] = [
  { value: "facial-volume-loss", label: "Loss of plumpness & fullness" },
  { value: "micro-wrinkles", label: "Fine lines & wrinkles" },
  { value: "firmness-loss", label: "Sagging & loss of bounce" },
  { value: "environmental-damage", label: "Damage from pollution & daily stress" },
  { value: "barrier-impairment", label: "Sensitive, easily irritated skin" },
  { value: "sluggish-turnover", label: "Dull, lacklustre skin" },
  { value: "hyperpigmentation", label: "Dark spots & uneven tone" },
  { value: "radiance-loss", label: "Loss of glow & radiance" },
  { value: "rough-texture", label: "Rough or uneven texture" },
  { value: "dehydration", label: "Dry, dehydrated skin" },
];

// Allergy candidates sourced from ingredients.md (A–Z ingredient index).
// Stored as the raw ingredient name so a scanned product's ingredient rows
// (ingredients.display_name) match directly to flag reactions.
const ALLERGY_INGREDIENTS: string[] = [
  "AHA & BHA", "Aloe Vera", "Amino Acids", "Azelaic Acid", "Bakuchiol", "Centella",
  "Caffeine", "Ceramides", "Collagen", "Ectoin", "Ginseng", "Glycolic Acid",
  "Heartleaf", "Hyaluronic Acid", "Jojoba Oil", "Lactic Acid", "Mandelic Acid",
  "Niacinamide", "PDRN", "Peptides", "Retinal", "Retinol", "Rice", "Rosehip Oil",
  "Salicylic Acid", "Shea Butter", "Snail Mucin", "Squalane", "Urea", "Vitamin C",
  "Vitamin E", "Witch Hazel",
];

// TOC rail + section anchors, in mockup order.
const SECTIONS = [
  { id: "s1", num: "01", label: "Identity" },
  { id: "s2", num: "02", label: "Skin Profile" },
  { id: "s3", num: "03", label: "Concerns" },
  { id: "s4", num: "04", label: "Lifestyle" },
  { id: "s5", num: "05", label: "Clinical" },
  { id: "s6", num: "06", label: "Allergies" },
];

export interface ProfileDefaults {
  first_name: string;
  last_name: string;
  age: number | null;
  region: string;
  gender: string;
  fitzpatrick: string;
  foundation: string;
  conditions: string;
  lifestyle: string;
  skin_type: string;
  concerns: string;
  allergies: string;
}

/* Shared class strings, mirroring the mockup's <style> block measurements. */

const eyebrowClass =
  "text-[12px] font-semibold uppercase tracking-[0.12em] text-ink-muted";
const labelClass =
  "text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-muted";
const inputClass =
  "h-11 w-full border-b border-hairline-light bg-transparent px-0 py-2 text-[16px] text-ink placeholder:text-ink-faint transition-colors focus:border-b-2 focus:border-accent focus:pb-[7px]";
const fieldClass = "mb-6 flex flex-col gap-1.5";
const sectionClass =
  "relative scroll-mt-24 border-b border-hairline pb-6 pt-12 last:border-b-0";
const sectionNumClass =
  "mb-2 block text-[12px] font-semibold tracking-[0.12em] text-ink-faint lg:absolute lg:-left-14 lg:top-[50px] lg:mb-0";
const secTitleClass = "mb-1.5 text-[28px] font-bold tracking-[-0.01em] text-ink";
const secLedeClass = "mb-7 max-w-[36rem] text-[15px] leading-[1.6] text-ink-muted";

// Chips. Selected state is state-driven (the form is controlled); the
// peer-focus-visible outline keeps a keyboard focus ring on the visual chip
// since the real input is sr-only.
const chipBaseClass =
  "inline-flex cursor-pointer items-center border px-3 py-2 text-[11px] font-semibold uppercase tracking-[0.08em] transition-colors peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent";
const chipSelectedClass = "border-accent bg-accent text-on-accent hover:bg-accent-deep";
const chipIdleClass = "border-hairline bg-transparent text-ink hover:bg-ink hover:text-canvas";

const btnPrimaryClass =
  "inline-flex h-12 items-center justify-center gap-2 bg-accent px-4 text-[12px] font-semibold uppercase tracking-[0.12em] text-on-accent transition-colors hover:bg-accent-deep disabled:opacity-60 sm:px-6";
const btnSecondaryClass =
  "inline-flex h-12 items-center justify-center gap-2 border border-hairline bg-canvas px-4 text-[12px] font-semibold uppercase tracking-[0.12em] text-ink transition-colors hover:bg-ink hover:text-canvas sm:px-6";

// Mockup's select chevron: an inline SVG data-URI (appearance-none removes the
// native arrow). Kept as inline style so no extra CSS file is needed.
const SELECT_CHEVRON_STYLE = {
  backgroundImage:
    "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%23525252' stroke-width='2'%3E%3Cpolyline points='6 9 12 15 18 9'/%3E%3C/svg%3E\")",
  backgroundRepeat: "no-repeat",
  backgroundPosition: "right 0 center",
} as const;

function toSet(csv?: string): Set<string> {
  return new Set((csv ?? "").split(",").filter(Boolean));
}

function toggleInSet(
  setter: React.Dispatch<React.SetStateAction<Set<string>>>,
  value: string,
) {
  setter((prev) => {
    const next = new Set(prev);
    if (next.has(value)) next.delete(value);
    else next.add(value);
    return next;
  });
}

function RadioChip({
  name,
  value,
  checked,
  onSelect,
  children,
}: {
  name: string;
  value: string;
  checked: boolean;
  onSelect: () => void;
  children: React.ReactNode;
}) {
  return (
    <label>
      <input
        type="radio"
        name={name}
        value={value}
        checked={checked}
        onChange={onSelect}
        className="peer sr-only"
      />
      <span className={`${chipBaseClass} ${checked ? chipSelectedClass : chipIdleClass}`}>
        {children}
      </span>
    </label>
  );
}

function CheckboxChip({
  name,
  value,
  checked,
  onToggle,
  children,
}: {
  name: string;
  value: string;
  checked: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  return (
    <label>
      <input
        type="checkbox"
        name={name}
        value={value}
        checked={checked}
        onChange={onToggle}
        className="peer sr-only"
      />
      <span className={`${chipBaseClass} ${checked ? chipSelectedClass : chipIdleClass}`}>
        {children}
      </span>
    </label>
  );
}

// Dossier row: the mockup's compact key/value row that expands an inline
// picker ("Tap to change"). Used for Gender and Skin Type.
function DossierRow({
  label,
  value,
  open,
  onToggle,
  pickerLabel,
  children,
}: {
  label: string;
  value: string;
  open: boolean;
  onToggle: () => void;
  pickerLabel: string;
  children: React.ReactNode;
}) {
  return (
    <div className="border-b border-hairline-light">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex w-full items-baseline justify-between gap-4 py-3.5 text-left"
      >
        <span className={labelClass}>{label}</span>
        <span className="text-right text-[16px] font-semibold text-ink transition-colors hover:text-accent">
          {value}
          <span className="mt-0.5 block text-[12px] font-normal text-ink-muted">
            {open ? "Tap to close" : "Tap to change"}
          </span>
        </span>
      </button>
      {open && (
        <div role="radiogroup" aria-label={pickerLabel} className="flex flex-wrap gap-1.5 pb-4">
          {children}
        </div>
      )}
    </div>
  );
}

// Square switch track + knob from the mockup. `on` drives the visuals (the
// underlying input is sr-only); `onAccent` text tokens keep the knob legible
// on the accent track in both light and dark palettes.
function SwitchTrack({ on }: { on: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`relative h-6 w-11 shrink-0 border transition-colors peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent ${
        on ? "border-accent bg-accent" : "border-hairline bg-canvas"
      }`}
    >
      <span
        className={`absolute left-[2px] top-[2px] h-[18px] w-[18px] transition-transform ${
          on ? "translate-x-5 bg-on-accent" : "bg-ink"
        }`}
      />
    </span>
  );
}

export default function ProfileForm({
  action,
  defaults,
  updatedLabel,
}: {
  action: (prev: ProfileState, formData: FormData) => Promise<ProfileState>;
  defaults?: ProfileDefaults;
  updatedLabel: string;
}) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const errorId = "profile-form-error";

  // Controlled field state, initialized from the saved profile. The hero meta
  // and the pull-stats read from this state so they update live as the user
  // edits (before any save happens).
  const [firstName, setFirstName] = useState(defaults?.first_name ?? "");
  const [lastName, setLastName] = useState(defaults?.last_name ?? "");
  const [age, setAge] = useState(defaults?.age != null ? String(defaults.age) : "");
  const [region, setRegion] = useState(defaults?.region ?? "");
  const [gender, setGender] = useState(defaults?.gender ?? "");
  const [fitzpatrick, setFitzpatrick] = useState(defaults?.fitzpatrick ?? "");
  const [foundation, setFoundation] = useState(defaults?.foundation ?? "");
  const [skinType, setSkinType] = useState(defaults?.skin_type ?? "");
  const [conditions, setConditions] = useState<Set<string>>(() => toSet(defaults?.conditions));
  const [lifestyle, setLifestyle] = useState<Set<string>>(() => toSet(defaults?.lifestyle));
  const [concerns, setConcerns] = useState<Set<string>>(() => toSet(defaults?.concerns));
  const [allergies, setAllergies] = useState<Set<string>>(() => toSet(defaults?.allergies));

  // Clinical-data master toggle — UI-only affordance; selected conditions are
  // what actually persist. Defaults to "on" so the list is visible.
  const [showConditions, setShowConditions] = useState(true);

  // FITZ-1: which Fitzpatrick swatch is currently hovered or keyboard-focused.
  // Drives the per-swatch reference tooltip (skin type / color / sunburn /
  // tanning / cancer-risk). Null = no tooltip shown.
  const [fitzTip, setFitzTip] = useState<string | null>(null);

  // Which dossier-row picker is expanded ("gender" | "skin_type" | null).
  const [openRow, setOpenRow] = useState<string | null>(null);

  // Scrollspy: id of the section currently in view, drives the TOC rail.
  const [activeSection, setActiveSection] = useState<string>("s1");

  useEffect(() => {
    const sections = SECTIONS.map((s) => document.getElementById(s.id)).filter(
      (el): el is HTMLElement => el !== null,
    );
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) setActiveSection(entry.target.id);
        });
      },
      // Same band as the mockup's scrollspy: a section counts as "current"
      // when it crosses the upper-middle of the viewport.
      { rootMargin: "-30% 0px -60% 0px" },
    );
    sections.forEach((s) => observer.observe(s));
    return () => observer.disconnect();
  }, []);

  // Cancel restores every field to the values the page loaded with. Native
  // type="reset" can't do this — it doesn't touch React controlled state.
  const handleReset = () => {
    setFirstName(defaults?.first_name ?? "");
    setLastName(defaults?.last_name ?? "");
    setAge(defaults?.age != null ? String(defaults.age) : "");
    setRegion(defaults?.region ?? "");
    setGender(defaults?.gender ?? "");
    setFitzpatrick(defaults?.fitzpatrick ?? "");
    setFoundation(defaults?.foundation ?? "");
    setSkinType(defaults?.skin_type ?? "");
    setConditions(toSet(defaults?.conditions));
    setLifestyle(toSet(defaults?.lifestyle));
    setConcerns(toSet(defaults?.concerns));
    setAllergies(toSet(defaults?.allergies));
    setShowConditions(true);
    setOpenRow(null);
  };

  const fullName = [firstName.trim(), lastName.trim()].filter(Boolean).join(" ");
  const fitz = FITZPATRICK.find((f) => f.value === fitzpatrick);
  const skinTypeLabel = skinType
    ? skinType.charAt(0).toUpperCase() + skinType.slice(1)
    : "Prefer not to say";

  return (
    <>
      {/* Sticky TOC rail with scrollspy (desktop only, per mockup) */}
      <nav
        aria-label="Profile sections"
        className="fixed left-6 top-24 z-40 hidden w-[140px] flex-col gap-0.5 border-l border-hairline-light pl-4 lg:flex"
      >
        {SECTIONS.map((s) => (
          <a
            key={s.id}
            href={`#${s.id}`}
            className={`py-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] transition-colors ${
              activeSection === s.id ? "text-ink" : "text-ink-muted hover:text-ink"
            }`}
          >
            <span className="mr-2 text-ink-faint">{s.num}</span>
            {s.label}
          </a>
        ))}
      </nav>

      <form
        action={formAction}
        aria-describedby={state?.error ? errorId : undefined}
        className="w-full"
      >
        <div className="mx-auto w-full max-w-[720px] px-6 pb-[160px] pt-12 lg:px-8 lg:pt-16">
          {/* HERO */}
          <div className={`${eyebrowClass} mb-6 flex items-center gap-3`}>
            <span aria-hidden="true" className="h-px w-8 bg-hairline" />
            Profile · {updatedLabel}
          </div>
          <h1 className="text-[40px] font-extrabold leading-[1.05] tracking-[-0.03em] text-ink lg:text-[56px]">
            {fullName || "Your Profile"}
          </h1>
          <p className="mt-4 max-w-[36rem] text-[18px] leading-[1.6] text-ink-muted">
            A living dossier of your skin. Every field below sharpens the
            recommendations you see across the catalogue — adjust anything, in
            any order.
          </p>
          <div className="mt-8 flex flex-wrap gap-6 border-t border-hairline pt-6">
            <div className="flex flex-col gap-0.5">
              <span className={labelClass}>Age</span>
              <span className="text-[15px] font-semibold text-ink">{age || "—"}</span>
            </div>
            <div className="flex flex-col gap-0.5">
              <span className={labelClass}>Region</span>
              <span className="text-[15px] font-semibold text-ink">{region || "—"}</span>
            </div>
            <div className="flex flex-col gap-0.5">
              <span className={labelClass}>Fitzpatrick</span>
              <span className="text-[15px] font-semibold text-ink">
                {fitzpatrick ? `Type ${fitzpatrick}` : "—"}
              </span>
            </div>
          </div>

          {/* 01 IDENTITY */}
          <section id="s1" className={sectionClass}>
            <span className={sectionNumClass}>01</span>
            <div className={`${eyebrowClass} mb-2`}>Section One</div>
            <h2 className={secTitleClass}>Identity</h2>
            <p className={secLedeClass}>
              The basics. We keep these visible across the app so
              recommendations reflect who you are.
            </p>
            <div className="grid grid-cols-1 lg:grid-cols-2 lg:gap-x-6">
              <div className={fieldClass}>
                <label htmlFor="field-first_name" className={labelClass}>
                  First name
                </label>
                <input
                  id="field-first_name"
                  name="first_name"
                  type="text"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  placeholder="Jane"
                  className={inputClass}
                />
              </div>
              <div className={fieldClass}>
                <label htmlFor="field-last_name" className={labelClass}>
                  Last name
                </label>
                <input
                  id="field-last_name"
                  name="last_name"
                  type="text"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  placeholder="Doe"
                  className={inputClass}
                />
              </div>
              <div className={fieldClass}>
                <label htmlFor="field-age" className={labelClass}>
                  Age
                </label>
                <input
                  id="field-age"
                  name="age"
                  type="number"
                  min={0}
                  max={150}
                  inputMode="numeric"
                  value={age}
                  onChange={(e) => setAge(e.target.value)}
                  placeholder="30"
                  className={inputClass}
                />
              </div>
              <div className={fieldClass}>
                <label htmlFor="field-region" className={labelClass}>
                  Region
                </label>
                <select
                  id="field-region"
                  name="region"
                  value={region}
                  onChange={(e) => setRegion(e.target.value)}
                  className={`${inputClass} appearance-none pr-6`}
                  style={SELECT_CHEVRON_STYLE}
                >
                  <option value="">Select Region</option>
                  {REGIONS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <DossierRow
              label="Gender"
              value={gender || "—"}
              open={openRow === "gender"}
              onToggle={() => setOpenRow(openRow === "gender" ? null : "gender")}
              pickerLabel="Gender"
            >
              {GENDERS.map((g) => (
                <RadioChip
                  key={g}
                  name="gender"
                  value={g}
                  checked={gender === g}
                  onSelect={() => setGender(g)}
                >
                  {g}
                </RadioChip>
              ))}
            </DossierRow>
          </section>

          {/* 02 SKIN PROFILE */}
          <section id="s2" className={sectionClass}>
            <span className={sectionNumClass}>02</span>
            <div className={`${eyebrowClass} mb-2`}>Section Two</div>
            <h2 className={secTitleClass}>Skin Profile</h2>
            <p className={secLedeClass}>
              Your baseline skin character — type, sun response, and the finish
              you prefer in foundation.
            </p>
            <div className={`${labelClass} mb-1`}>Fitzpatrick Type</div>
            <div
              role="radiogroup"
              aria-label="Fitzpatrick skin tone"
              className="my-4 grid grid-cols-6 gap-1"
            >
              {FITZPATRICK.map((f) => {
                const selected = fitzpatrick === f.value;
                const tipId = `tip-fitz-${f.value}`;
                const showTip = fitzTip === f.value;
                return (
                  <label
                    key={f.value}
                    className="relative cursor-pointer"
                    onMouseEnter={() => setFitzTip(f.value)}
                    onMouseLeave={() => setFitzTip(null)}
                    // React focus events bubble up from the sr-only input, so
                    // keyboard users get the tooltip on focus and lose it on blur.
                    onFocus={() => setFitzTip(f.value)}
                    onBlur={() => setFitzTip(null)}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") setFitzTip(null);
                    }}
                  >
                    <input
                      type="radio"
                      name="fitzpatrick"
                      value={f.value}
                      checked={selected}
                      onChange={() => setFitzpatrick(f.value)}
                      aria-label={`Fitzpatrick type ${f.value}`}
                      aria-describedby={showTip ? tipId : undefined}
                      className="peer sr-only"
                    />
                    <span
                      className={`flex aspect-square items-center justify-center border border-hairline peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent ${
                        selected
                          ? "-outline-offset-2 shadow-[0_0_0_2px_var(--color-accent)] outline-2 outline-accent"
                          : ""
                      }`}
                      style={{ background: f.color }}
                    >
                      <span className="text-[13px] font-bold text-white mix-blend-difference [text-shadow:0_1px_2px_rgba(0,0,0,0.5)]">
                        {f.value}
                      </span>
                    </span>
                    {showTip && (
                      <span
                        role="tooltip"
                        id={tipId}
                        // Position above the swatch, centered. pointer-events-none
                        // keeps the transient panel from swallowing hover/focus
                        // as the pointer travels between swatch and tooltip.
                        className="pointer-events-none absolute bottom-full left-1/2 z-50 mb-2 w-[280px] max-w-[280px] -translate-x-1/2 border border-hairline bg-canvas p-4 shadow-[0_8px_32px_rgba(0,0,0,0.12)]"
                      >
                        <span className={`${labelClass} block`}>
                          Fitzpatrick {f.value}
                        </span>
                        <span className="mb-3 block text-[18px] font-bold text-ink">
                          {f.skinType}
                        </span>
                        <dl className="flex flex-col gap-1">
                          <div className="flex items-baseline gap-4">
                            <dt className={`${labelClass} w-[92px] shrink-0`}>Skin color</dt>
                            <dd className="text-[14px] text-ink">{f.skinColor}</dd>
                          </div>
                          <div className="flex items-baseline gap-4">
                            <dt className={`${labelClass} w-[92px] shrink-0`}>Sunburn</dt>
                            <dd className="text-[14px] text-ink">{f.sunburn}</dd>
                          </div>
                          <div className="flex items-baseline gap-4">
                            <dt className={`${labelClass} w-[92px] shrink-0`}>Tanning</dt>
                            <dd className="text-[14px] text-ink">{f.tanning}</dd>
                          </div>
                          <div className="flex items-baseline gap-4">
                            <dt className={`${labelClass} w-[92px] shrink-0`}>Cancer risk</dt>
                            <dd className="text-[14px] text-ink">{f.cancerRisk}</dd>
                          </div>
                        </dl>
                      </span>
                    )}
                  </label>
                );
              })}
            </div>
            <p className="mb-6 text-[13px] text-ink-muted">
              {fitz
                ? `${fitz.skinType} — ${fitz.sunburn}; ${fitz.tanning}. Skin color: ${fitz.skinColor}.`
                : "Select the type that best matches your skin."}
            </p>
            <div className={`${labelClass} mb-2`}>Foundation Preference</div>
            <div
              role="radiogroup"
              aria-label="Foundation preference"
              className="mb-2 flex flex-wrap gap-1.5"
            >
              {FOUNDATIONS.map((f) => (
                <RadioChip
                  key={f}
                  name="foundation"
                  value={f}
                  checked={foundation === f}
                  onSelect={() => setFoundation(f)}
                >
                  {f}
                </RadioChip>
              ))}
            </div>
            <DossierRow
              label="Skin type"
              value={skinTypeLabel}
              open={openRow === "skin_type"}
              onToggle={() => setOpenRow(openRow === "skin_type" ? null : "skin_type")}
              pickerLabel="Skin type"
            >
              {SKIN_TYPES.map((t) => (
                <RadioChip
                  key={t || "unspecified"}
                  name="skin_type"
                  value={t}
                  checked={skinType === t}
                  onSelect={() => setSkinType(t)}
                >
                  {t ? t.charAt(0).toUpperCase() + t.slice(1) : "Prefer not to say"}
                </RadioChip>
              ))}
            </DossierRow>
          </section>

          {/* 03 CONCERNS */}
          <section id="s3" className={sectionClass}>
            <span className={sectionNumClass}>03</span>
            <div className={`${eyebrowClass} mb-2`}>Section Three</div>
            <h2 className={secTitleClass}>Skin Concerns</h2>
            <div className="mb-6 mt-4 flex items-baseline gap-3">
              <span className="text-[64px] font-black leading-none tracking-[-0.06em] text-accent">
                {concerns.size}
              </span>
              <span className={eyebrowClass}>tracked concerns</span>
            </div>
            <p className={secLedeClass}>
              Select what you&rsquo;d like to improve. We prioritise actives
              and ingredient flags against this list.
            </p>
            <div className="flex flex-wrap gap-1.5">
              {CONCERNS.map((c) => (
                <CheckboxChip
                  key={c.value}
                  name="concerns"
                  value={c.value}
                  checked={concerns.has(c.value)}
                  onToggle={() => toggleInSet(setConcerns, c.value)}
                >
                  {c.label}
                </CheckboxChip>
              ))}
            </div>
          </section>

          {/* 04 LIFESTYLE */}
          <section id="s4" className={sectionClass}>
            <span className={sectionNumClass}>04</span>
            <div className={`${eyebrowClass} mb-2`}>Section Four</div>
            <h2 className={secTitleClass}>Environmental &amp; Lifestyle</h2>
            <p className={secLedeClass}>
              The conditions your skin lives in. These adjust how we weigh
              barrier-support ingredients.
            </p>
            <div className="flex flex-wrap gap-1.5">
              {LIFESTYLE.map((l) => (
                <CheckboxChip
                  key={l.value}
                  name="lifestyle"
                  value={l.value}
                  checked={lifestyle.has(l.value)}
                  onToggle={() => toggleInSet(setLifestyle, l.value)}
                >
                  {l.label}
                </CheckboxChip>
              ))}
            </div>
          </section>

          {/* 05 CLINICAL */}
          <section id="s5" className={sectionClass}>
            <span className={sectionNumClass}>05</span>
            <div className={`${eyebrowClass} mb-2`}>Section Five</div>
            <h2 className={secTitleClass}>Clinical Data</h2>
            <p className={secLedeClass}>
              Diagnosed conditions, self-reported. We never share these; they
              only tune safety warnings.
            </p>
            <button
              type="button"
              role="switch"
              aria-checked={showConditions}
              onClick={() => setShowConditions((v) => !v)}
              className="flex w-full items-center gap-3 border-b border-t border-b-hairline-light border-t-hairline py-3.5 text-left"
            >
              <span className="flex-1">
                <span className="block text-[15px] font-medium text-ink">Known conditions</span>
                <span className="mt-0.5 block text-[12px] text-ink-muted">
                  Track diagnosed skin conditions
                </span>
              </span>
              <SwitchTrack on={showConditions} />
            </button>
            {showConditions ? (
              CONDITIONS.map((c) => (
                <label
                  key={c.value}
                  className="flex cursor-pointer items-center gap-3 border-b border-hairline-light py-3.5 last:border-b-0"
                >
                  <input
                    type="checkbox"
                    name="conditions"
                    value={c.value}
                    checked={conditions.has(c.value)}
                    onChange={() => toggleInSet(setConditions, c.value)}
                    className="peer sr-only"
                  />
                  <span className="flex-1">
                    <span className="block text-[15px] font-medium text-ink">{c.label}</span>
                    <span className="mt-0.5 block text-[12px] text-ink-muted">{c.desc}</span>
                  </span>
                  <SwitchTrack on={conditions.has(c.value)} />
                </label>
              ))
            ) : (
              <>
                {/*
                  Hidden inputs carry the current selections while the list is
                  collapsed. Without them, submitting with the list hidden would
                  wipe the saved conditions (unmounted checkboxes don't post).
                */}
                {Array.from(conditions).map((v) => (
                  <input key={v} type="hidden" name="conditions" value={v} />
                ))}
                <p className="mt-4 text-[13px] text-ink-muted">
                  Turn on “Known Conditions” to record skin conditions for analysis.
                </p>
              </>
            )}
          </section>

          {/* 06 ALLERGIES */}
          <section id="s6" className={sectionClass}>
            <span className={sectionNumClass}>06</span>
            <div className={`${eyebrowClass} mb-2`}>Section Six</div>
            <h2 className={secTitleClass}>Allergies &amp; Sensitivities</h2>
            <div className="mb-6 mt-4 flex items-baseline gap-3">
              <span className="text-[64px] font-black leading-none tracking-[-0.06em] text-accent">
                {allergies.size}
              </span>
              <span className={eyebrowClass}>flagged allergens</span>
            </div>
            <p className={secLedeClass}>
              Ingredients you react to. Flagged items raise a warning on any
              product that contains them.
            </p>
            <div className="flex flex-wrap gap-1.5">
              {ALLERGY_INGREDIENTS.map((name) => (
                <CheckboxChip
                  key={name}
                  name="allergies"
                  value={name}
                  checked={allergies.has(name)}
                  onToggle={() => toggleInSet(setAllergies, name)}
                >
                  {name}
                </CheckboxChip>
              ))}
            </div>
          </section>

          {state?.error && (
            <p
              id={errorId}
              role="alert"
              aria-live="assertive"
              className="mt-8 text-[14px] text-error"
            >
              {state.error}
            </p>
          )}
        </div>

        {/* Fixed bottom action bar */}
        <div className="fixed inset-x-0 bottom-0 z-50 border-t border-hairline bg-canvas px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6">
          <div className="mx-auto flex w-full max-w-[720px] items-center gap-2">
            {/*
              Scan link is icon-only below sm so all three actions fit a 375px
              viewport; the accessible name stays "Scan product".
            */}
            <Link href="/scan" aria-label="Scan product" className={btnSecondaryClass}>
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                aria-hidden="true"
              >
                <rect x="3" y="3" width="7" height="7" />
                <rect x="14" y="3" width="7" height="7" />
                <rect x="3" y="14" width="7" height="7" />
                <rect x="14" y="14" width="7" height="7" />
              </svg>
              <span className="hidden sm:inline">Scan product</span>
            </Link>
            <button type="button" onClick={handleReset} className={btnSecondaryClass}>
              Cancel
            </button>
            <div className="flex-1" />
            <button
              type="submit"
              disabled={pending}
              aria-busy={pending}
              className={btnPrimaryClass}
            >
              {pending ? "Updating…" : "Update profile"}
            </button>
          </div>
        </div>
      </form>
    </>
  );
}

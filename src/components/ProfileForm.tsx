"use client";

import { useState } from "react";
import Link from "next/link";
import { useActionState } from "react";
import type { ProfileState } from "@/app/profile/setup/actions";

const REGIONS = ["AMER", "LATAM", "SSA", "EU", "APAC"];
const GENDERS = ["Male", "Female", "Mixed"];

// Fitzpatrick skin-tone swatches (hex from UserProfile.html). Each entry
// carries the reference-card detail rows shown in the hover/focus tooltip
// (FITZ-1): skin type, skin color, sunburn reaction, tanning reaction, and
// skin-cancer risk. Sourced verbatim from the Fitzpatrick scale reference
// table so the panel reads as clinical reference, not marketing copy.
const FITZPATRICK: {
  value: string;
  label: string;
  color: string;
  image: string;
  skinType: string;
  skinColor: string;
  sunburn: string;
  tanning: string;
  cancerRisk: string;
}[] = [
  { value: "I", label: "Type I", color: "#F4D0B5", image: "/img/newfitz1.jpg", skinType: "Skin Type I", skinColor: "Light, pale white", sunburn: "Always burns", tanning: "Never tans", cancerRisk: "Greatest risk" },
  { value: "II", label: "Type II", color: "#E2B997", image: "/img/newfitz2.jpg", skinType: "Skin Type II", skinColor: "White, fair", sunburn: "Usually burns", tanning: "Tans with difficulty", cancerRisk: "High risk" },
  { value: "III", label: "Type III", color: "#C89B7B", image: "/img/Fitz3.jpg", skinType: "Skin Type III", skinColor: "Medium, white to olive", sunburn: "Sometimes mild burns", tanning: "Gradually tans to olive", cancerRisk: "High risk" },
  { value: "IV", label: "Type IV", color: "#A37050", image: "/img/Fitz4.jpg", skinType: "Skin Type IV", skinColor: "Beige olive, moderate brown", sunburn: "Rarely burns", tanning: "Easy tans to moderate brown", cancerRisk: "At risk" },
  { value: "V", label: "Type V", color: "#6C422C", image: "/img/Fitz5.jpg", skinType: "Skin Type V", skinColor: "Brown, dark brown", sunburn: "Very rarely burns", tanning: "Tans very easily", cancerRisk: "Relatively rare" },
  { value: "VI", label: "Type VI", color: "#372318", image: "/img/Fitz6b.jpg", skinType: "Skin Type VI", skinColor: "Very dark brown to black", sunburn: "Never burns", tanning: "Always tans", cancerRisk: "Relatively rare" },
];

const FOUNDATIONS: { value: string; desc: string }[] = [
  { value: "Liquid", desc: "Best for: Normal/Dry skin. Finish: Dewy/Natural" },
  { value: "Powder", desc: "Best for: Oily/Combo skin. Finish: Matte" },
  { value: "Serum", desc: "Best for: Mature/Dry skin. Finish: Radiant/Sheer" },
  { value: "Cream", desc: "Best for: Dry/Textured skin. Finish: Satin/Full coverage" },
];

const CONDITIONS: { value: string; label: string; desc: string }[] = [
  { value: "acne", label: "Acne", desc: "Needs sebum regulation. Avoid heavy oils (comedogenic rating > 3) and pore-clogging silicones." },
  { value: "hyperpigmentation", label: "Hyperpigmentation", desc: "Requires tyrosinase inhibitors (Vitamin C, Kojic Acid) and strict UV protection formulation." },
  { value: "rosacea", label: "Rosacea", desc: "Needs anti-inflammatory agents. Avoid vasodilators, strong acids, and fragranced components." },
  { value: "eczema", label: "Eczema", desc: "Requires barrier repair (ceramides, cholesterol). Avoid essential oils and harsh surfactants." },
];

const LIFESTYLE: { value: string; label: string; icon: string }[] = [
  { value: "sun", label: "High Sun Exposure", icon: "sunny" },
  { value: "ac", label: "Frequent Air Conditioning", icon: "ac_unit" },
  { value: "dust", label: "Dust / Industrial Environments", icon: "factory" },
  { value: "hardwater", label: "Hard Water Usage", icon: "water_drop" },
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

const inputClass =
  "w-full bg-surface border border-outline-variant rounded-full px-5 py-3 text-body-md text-on-surface focus:border-primary focus:ring-2 focus:ring-primary/10 transition-all shadow-sm";
const labelClass =
  "block font-label-md text-label-md text-on-surface-variant mb-2 uppercase tracking-wider";
const cardClass =
  "bg-surface-container-lowest rounded-[32px] p-xl shadow-[0_8px_32px_rgba(0,0,0,0.03)]";
const sectionTitleClass =
  "font-headline-md text-headline-md text-on-surface mb-lg";

export default function ProfileForm({
  action,
  defaults,
}: {
  action: (prev: ProfileState, formData: FormData) => Promise<ProfileState>;
  defaults?: ProfileDefaults;
}) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const errorId = "profile-form-error";

  const savedConditions = defaults?.conditions
    ? new Set(defaults.conditions.split(",").filter(Boolean))
    : new Set<string>();
  const savedLifestyle = defaults?.lifestyle
    ? new Set(defaults.lifestyle.split(",").filter(Boolean))
    : new Set<string>();
  const savedConcerns = defaults?.concerns
    ? new Set(defaults.concerns.split(",").filter(Boolean))
    : new Set<string>();
  const savedAllergies = defaults?.allergies
    ? new Set(defaults.allergies.split(",").filter(Boolean))
    : new Set<string>();

  // Clinical-data master toggle — UI-only affordance; selected conditions are
  // what actually persist. Defaults to "on" so the list is visible.
  const [showConditions, setShowConditions] = useState(true);

  // FITZ-1: which Fitzpatrick swatch is currently hovered or keyboard-focused.
  // Drives the per-swatch reference tooltip (skin type / color / sunburn /
  // tanning / cancer-risk). Null = no tooltip shown.
  const [fitzTip, setFitzTip] = useState<string | null>(null);

  return (
    <form
      action={formAction}
      aria-describedby={state?.error ? errorId : undefined}
      className="flex flex-col gap-xl w-full"
    >
      {/* Demographics */}
      <section className={`${cardClass} hover:shadow-[0_16px_48px_rgba(0,0,0,0.05)] transition-shadow duration-300`}>
        <h2 className={sectionTitleClass}>Demographics</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-lg">
          <div>
            <label htmlFor="field-first_name" className={labelClass}>
              First Name
            </label>
            <input
              id="field-first_name"
              name="first_name"
              type="text"
              defaultValue={defaults?.first_name}
              placeholder="Jane"
              className={inputClass}
            />
          </div>
          <div>
            <label htmlFor="field-last_name" className={labelClass}>
              Last Name
            </label>
            <input
              id="field-last_name"
              name="last_name"
              type="text"
              defaultValue={defaults?.last_name}
              placeholder="Doe"
              className={inputClass}
            />
          </div>
          <div>
            <label htmlFor="field-age" className={labelClass}>
              Age
            </label>
            <input
              id="field-age"
              name="age"
              type="number"
              min={0}
              max={150}
              defaultValue={defaults?.age ?? undefined}
              placeholder="30"
              className={inputClass}
            />
          </div>
          <div>
            <label htmlFor="field-region" className={labelClass}>
              Region
            </label>
            <div className="relative">
              <select
                id="field-region"
                name="region"
                defaultValue={defaults?.region ?? ""}
                className={`${inputClass} appearance-none pr-12`}
              >
                <option value="">Select Region</option>
                {REGIONS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
              <span
                className="material-symbols-outlined pointer-events-none absolute right-5 top-1/2 -translate-y-1/2 text-on-surface-variant text-icon-sm"
                aria-hidden="true"
              >
                expand_more
              </span>
            </div>
          </div>
          <div className="md:col-span-2">
            <span className={labelClass}>Gender</span>
            <div className="flex flex-wrap gap-lg mt-sm">
              {GENDERS.map((g) => {
                const id = `field-gender-${g.toLowerCase()}`;
                return (
                  <label
                    key={g}
                    htmlFor={id}
                    className="flex items-center gap-sm cursor-pointer hover:bg-surface-container-low p-2 rounded-full transition-colors"
                  >
                    <input
                      id={id}
                      name="gender"
                      type="radio"
                      value={g}
                      defaultChecked={defaults?.gender === g}
                      className="w-5 h-5 accent-[var(--primary)]"
                    />
                    <span className="font-body-md text-body-md text-on-surface">{g}</span>
                  </label>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Skin Profile */}
      <section className={`${cardClass} hover:shadow-[0_16px_48px_rgba(0,0,0,0.05)] transition-shadow duration-300`}>
        <h2 className={sectionTitleClass}>Skin Profile</h2>
        <div className="mb-2xl">
          <span className={`${labelClass} mb-lg`}>Fitzpatrick Skin Tone</span>
          <div role="radiogroup" aria-label="Fitzpatrick skin tone" className="grid grid-cols-3 md:grid-cols-6 gap-md">
            {FITZPATRICK.map((f) => {
              const id = `field-fitz-${f.value}`;
              const tipId = `tip-fitz-${f.value}`;
              const showTip = fitzTip === f.value;
              return (
                <label
                  key={f.value}
                  htmlFor={id}
                  className="relative flex flex-col items-center gap-sm cursor-pointer group"
                  onMouseEnter={() => setFitzTip(f.value)}
                  onMouseLeave={() => setFitzTip(null)}
                  // React focus events bubble up from the hidden <input>, so
                  // keyboard users get the tooltip on focus and lose it on blur.
                  onFocus={() => setFitzTip(f.value)}
                  onBlur={() => setFitzTip(null)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") setFitzTip(null);
                  }}
                >
                  <input
                    id={id}
                    name="fitzpatrick"
                    type="radio"
                    value={f.value}
                    defaultChecked={defaults?.fitzpatrick === f.value}
                    aria-describedby={showTip ? tipId : undefined}
                    className="sr-only peer"
                  />
                  {/*
                    FITZ-2: persona icon (public/img/FitzN.jpg) replaces the
                    flat color swatch. Plain <img> (not next/image) matches
                    the project's ProductImage/PersonasPanel convention and
                    avoids remotePatterns config for these local assets.
                    alt="" — decorative: the "Type N" label + the hover/focus
                    tooltip already convey the skin type to AT users, so a
                    redundant alt would double-announce. w-20 (80px) is a
                    touch larger than the old 16 (64px) swatch so the face
                    detail stays visible; object-cover + rounded-full keep the
                    circular look and the selection border/scale feedback.
                  */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={f.image}
                    alt=""
                    className="w-20 h-20 rounded-full border-2 border-transparent object-cover group-hover:border-primary transition-all shadow-sm peer-checked:border-primary peer-checked:scale-105 peer-checked:shadow-md"
                  />
                  <span className="font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider peer-checked:text-on-surface peer-checked:font-bold">
                    {f.label}
                  </span>
                  {showTip && (
                    <span
                      role="tooltip"
                      id={tipId}
                      // Position above the swatch, centered. pointer-events-none
                      // keeps the transient panel from swallowing hover/focus
                      // as the pointer travels between swatch and tooltip.
                      className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 z-50 w-[280px] max-w-[280px] bg-surface-container-lowest border border-outline-variant rounded-[16px] shadow-[0_8px_32px_rgba(0,0,0,0.12)] p-md pointer-events-none"
                    >
                      <span className="block font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider">
                        Fitzpatrick {f.value}
                      </span>
                      <span className="block font-body-lg text-body-lg text-on-surface font-bold mb-md">
                        {f.skinType}
                      </span>
                      <dl className="flex flex-col gap-1">
                        <div className="flex gap-md items-baseline">
                          <dt className="font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider w-[92px] shrink-0">Skin color</dt>
                          <dd className="font-body-sm text-body-sm text-on-surface">{f.skinColor}</dd>
                        </div>
                        <div className="flex gap-md items-baseline">
                          <dt className="font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider w-[92px] shrink-0">Sunburn</dt>
                          <dd className="font-body-sm text-body-sm text-on-surface">{f.sunburn}</dd>
                        </div>
                        <div className="flex gap-md items-baseline">
                          <dt className="font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider w-[92px] shrink-0">Tanning</dt>
                          <dd className="font-body-sm text-body-sm text-on-surface">{f.tanning}</dd>
                        </div>
                        <div className="flex gap-md items-baseline">
                          <dt className="font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider w-[92px] shrink-0">Cancer risk</dt>
                          <dd className="font-body-sm text-body-sm text-on-surface">{f.cancerRisk}</dd>
                        </div>
                      </dl>
                    </span>
                  )}
                </label>
              );
            })}
          </div>
        </div>
        <div>
          <span className={`${labelClass} mb-lg`}>Foundation Preference</span>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-lg">
            {FOUNDATIONS.map((f) => {
              const id = `field-foundation-${f.value.toLowerCase()}`;
              return (
                <label
                  key={f.value}
                  htmlFor={id}
                  className="border border-outline-variant rounded-[24px] p-lg flex items-start gap-md cursor-pointer hover:bg-surface-container-low transition-all duration-300 peer-checked:border-primary peer-checked:bg-surface-container-low peer-checked:shadow-sm has-[:checked]:border-primary has-[:checked]:bg-surface-container-low has-[:checked]:shadow-sm"
                >
                  <input
                    id={id}
                    name="foundation"
                    type="radio"
                    value={f.value}
                    defaultChecked={defaults?.foundation === f.value}
                    className="mt-1 w-5 h-5 accent-[var(--primary)]"
                  />
                  <div>
                    <span className="block font-body-lg text-body-lg text-on-surface mb-1">{f.value}</span>
                    <span className="block font-body-sm text-body-sm text-on-surface-variant">{f.desc}</span>
                  </div>
                </label>
              );
            })}
          </div>
        </div>
        <div className="mt-2xl">
          <label htmlFor="field-skin_type" className={labelClass}>
            Skin Type
          </label>
          <select
            id="field-skin_type"
            name="skin_type"
            defaultValue={defaults?.skin_type ?? ""}
            className={`${inputClass} appearance-none`}
          >
            {SKIN_TYPES.map((t) => (
              <option key={t} value={t}>
                {t ? t.charAt(0).toUpperCase() + t.slice(1) : "Prefer not to say"}
              </option>
            ))}
          </select>
        </div>
      </section>

      {/* Clinical Data */}
      <section className={`${cardClass} hover:shadow-[0_16px_48px_rgba(0,0,0,0.05)] transition-shadow duration-300`}>
        <div className="flex items-center justify-between mb-lg pb-md border-b border-surface-variant gap-md">
          <h2 className={`${sectionTitleClass} mb-0`}>Clinical Data</h2>
          <label
            htmlFor="conditions-toggle"
            className="flex items-center gap-md cursor-pointer rounded-full px-sm min-h-[44px] hover:bg-surface-container-low transition-colors"
            aria-label="Show known conditions list"
          >
            <span className="font-body-md text-body-md text-on-surface-variant">Known Conditions</span>
            <span className="relative inline-block w-12 h-7">
              <input
                id="conditions-toggle"
                type="checkbox"
                role="switch"
                aria-checked={showConditions}
                checked={showConditions}
                onChange={(e) => setShowConditions(e.target.checked)}
                className="peer sr-only"
              />
              <span className="block overflow-hidden h-7 rounded-full bg-surface-variant border border-outline-variant transition-colors peer-checked:bg-primary/20 peer-checked:border-primary" />
              <span className="pointer-events-none absolute top-1 left-1 w-5 h-5 rounded-full bg-white border-4 border-outline-variant transition-transform peer-checked:translate-x-5 peer-checked:border-primary" />
            </span>
          </label>
        </div>
        {showConditions && (
          <div className="space-y-md mt-lg">
            {CONDITIONS.map((c) => {
              const id = `field-condition-${c.value}`;
              return (
                <label
                  key={c.value}
                  htmlFor={id}
                  className={`flex items-start gap-md p-lg rounded-[24px] border transition-all cursor-pointer ${
                    savedConditions.has(c.value)
                      ? "bg-secondary-container/50 border-secondary-container"
                      : "border-outline-variant hover:bg-surface-container-low"
                  }`}
                >
                  <input
                    id={id}
                    name="conditions"
                    type="checkbox"
                    value={c.value}
                    defaultChecked={savedConditions.has(c.value)}
                    className="mt-1 w-5 h-5 accent-[var(--secondary)]"
                  />
                  <div>
                    <span className="block font-body-lg text-body-lg text-on-surface mb-1">{c.label}</span>
                    <span className="block font-body-sm text-body-sm text-on-surface-variant">{c.desc}</span>
                  </div>
                </label>
              );
            })}
          </div>
        )}
        {!showConditions && (
          <p className="font-body-sm text-body-sm text-on-surface-variant mt-lg">
            Turn on “Known Conditions” to record skin conditions for analysis.
          </p>
        )}
      </section>

      {/* Environmental & Lifestyle Factors */}
      <section className={`${cardClass} hover:shadow-[0_16px_48px_rgba(0,0,0,0.05)] transition-shadow duration-300`}>
        <h2 className={sectionTitleClass}>Environmental &amp; Lifestyle Factors</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-lg">
          {LIFESTYLE.map((l) => {
            const id = `field-lifestyle-${l.value}`;
            const checked = savedLifestyle.has(l.value);
            return (
              <label
                key={l.value}
                htmlFor={id}
                className={`flex items-center gap-md p-lg border rounded-[24px] cursor-pointer transition-all ${
                  checked
                    ? "bg-surface-container-low border-primary shadow-sm"
                    : "border-outline-variant hover:bg-surface-container-low"
                }`}
              >
                <input
                  id={id}
                  name="lifestyle"
                  type="checkbox"
                  value={l.value}
                  defaultChecked={checked}
                  className="w-5 h-5 accent-[var(--primary)]"
                />
                <span
                  className={`material-symbols-outlined text-[24px] ${checked ? "text-primary" : "text-on-surface-variant"}`}
                  aria-hidden="true"
                >
                  {l.icon}
                </span>
                <span className="font-body-md text-body-md text-on-surface">{l.label}</span>
              </label>
            );
          })}
        </div>
      </section>

      {/* Skin Concerns (from concerns.txt) */}
      <section className={`${cardClass} hover:shadow-[0_16px_48px_rgba(0,0,0,0.05)] transition-shadow duration-300`}>
        <h2 className={sectionTitleClass}>Skin Concerns</h2>
        <p className="font-body-sm text-body-sm text-on-surface-variant mb-lg">
          Select any concerns you'd like the analysis to weigh.
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-md">
          {CONCERNS.map((c) => {
            const id = `field-concern-${c.value}`;
            const checked = savedConcerns.has(c.value);
            return (
              <label
                key={c.value}
                htmlFor={id}
                className={`flex items-center gap-sm p-md border rounded-[20px] cursor-pointer transition-all ${
                  checked
                    ? "bg-surface-container-low border-primary shadow-sm"
                    : "border-outline-variant hover:bg-surface-container-low"
                }`}
              >
                <input
                  id={id}
                  name="concerns"
                  type="checkbox"
                  value={c.value}
                  defaultChecked={checked}
                  className="w-5 h-5 accent-[var(--primary)]"
                />
                <span className="font-body-sm text-body-sm text-on-surface">{c.label}</span>
              </label>
            );
          })}
        </div>
      </section>

      {/* Allergies & Sensitivities (ingredient list from ingredients.md) */}
      <section className={`${cardClass} hover:shadow-[0_16px_48px_rgba(0,0,0,0.05)] transition-shadow duration-300`}>
        <h2 className={sectionTitleClass}>Allergies &amp; Sensitivities</h2>
        <p className="font-body-sm text-body-sm text-on-surface-variant mb-lg">
          Tap any ingredient you react to. We'll flag products that contain it.
        </p>
        <div className="flex flex-wrap gap-sm">
          {ALLERGY_INGREDIENTS.map((name) => {
            const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
            const id = `field-allergy-${slug}`;
            const checked = savedAllergies.has(name);
            return (
              <label
                key={name}
                htmlFor={id}
                className={`flex items-center gap-xs px-md py-sm border rounded-full cursor-pointer transition-all ${
                  checked
                    ? "bg-secondary-container/50 border-secondary text-on-secondary-container"
                    : "border-outline-variant text-on-surface-variant hover:bg-surface-container-low"
                }`}
              >
                <input
                  id={id}
                  name="allergies"
                  type="checkbox"
                  value={name}
                  defaultChecked={checked}
                  className="w-4 h-4 accent-[var(--secondary)]"
                />
                <span className="font-label-sm text-label-sm">{name}</span>
              </label>
            );
          })}
        </div>
      </section>

      {state?.error && (
        <p id={errorId} role="alert" aria-live="assertive" className="text-error font-body-sm text-body-sm">
          {state.error}
        </p>
      )}

      {/* Fixed bottom action bar */}
      <div className="fixed bottom-0 left-0 w-full bg-surface shadow-[0_-4px_32px_rgba(0,0,0,0.04)] z-50 rounded-t-[32px] p-lg pb-[max(1rem,env(safe-area-inset-bottom))] flex flex-col gap-md">
        <div className="max-w-container-max mx-auto w-full flex flex-col gap-md">
          <Link
            href="/scan"
            className="bg-primary text-on-primary font-label-md text-label-md uppercase tracking-wider py-4 rounded-full hover:opacity-90 transition-opacity shadow-sm flex items-center justify-center gap-sm w-full min-h-[44px]"
          >
            <span className="material-symbols-outlined text-on-primary text-icon-md" aria-hidden="true">
              barcode_scanner
            </span>
            Scan
          </Link>
          <div className="flex gap-md">
            <button
              type="reset"
              className="flex-1 border border-outline-variant text-on-surface-variant font-label-md text-label-md uppercase tracking-wider py-3 rounded-full hover:bg-surface-container-low transition-colors min-h-[44px]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={pending}
              aria-busy={pending}
              className="flex-1 bg-primary-container text-on-primary-container font-label-md text-label-md uppercase tracking-wider py-3 rounded-full hover:opacity-90 transition-opacity shadow-sm disabled:opacity-60 min-h-[44px]"
            >
              {pending ? "Updating…" : "Update"}
            </button>
          </div>
        </div>
      </div>
    </form>
  );
}

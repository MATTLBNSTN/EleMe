"use client";

import { useState } from "react";
import Link from "next/link";
import { useActionState } from "react";
import type { ProfileState } from "@/app/profile/setup/actions";

const REGIONS = ["AMER", "LATAM", "SSA", "EU", "APAC"];
const GENDERS = ["Male", "Female", "Mixed"];

// Fitzpatrick skin-tone swatches (hex from UserProfile.html).
const FITZPATRICK: { value: string; label: string; color: string }[] = [
  { value: "I", label: "Type I", color: "#F4D0B5" },
  { value: "II", label: "Type II", color: "#E2B997" },
  { value: "III", label: "Type III", color: "#C89B7B" },
  { value: "IV", label: "Type IV", color: "#A37050" },
  { value: "V", label: "Type V", color: "#6C422C" },
  { value: "VI", label: "Type VI", color: "#372318" },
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

  // Clinical-data master toggle — UI-only affordance; selected conditions are
  // what actually persist. Defaults to "on" so the list is visible.
  const [showConditions, setShowConditions] = useState(true);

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
              return (
                <label
                  key={f.value}
                  htmlFor={id}
                  className="flex flex-col items-center gap-sm cursor-pointer group"
                >
                  <input
                    id={id}
                    name="fitzpatrick"
                    type="radio"
                    value={f.value}
                    defaultChecked={defaults?.fitzpatrick === f.value}
                    className="sr-only peer"
                  />
                  <div
                    className="w-16 h-16 rounded-full border-2 border-transparent group-hover:border-primary transition-all shadow-sm peer-checked:border-primary peer-checked:scale-105 peer-checked:shadow-md"
                    style={{ backgroundColor: f.color }}
                  />
                  <span className="font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider peer-checked:text-on-surface peer-checked:font-bold">
                    {f.label}
                  </span>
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
                  className={`material-symbols-outlined text-icon-md ${checked ? "text-primary" : "text-on-surface-variant"}`}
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

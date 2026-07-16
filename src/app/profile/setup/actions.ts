"use server";

import { redirect } from "next/navigation";
import { requireSession } from "@/lib/session";
import { upsertProfile } from "@/lib/users";

export type ProfileState = { error?: string } | undefined;

/**
 * Save the clinical profile. Every field is optional — the user can scan
 * without ever setting anything. The only validation is a sanity check on
 * age (a number, if provided) so a stray typo can't poison the INTEGER column.
 */
export async function saveProfile(
  _prev: ProfileState,
  formData: FormData,
): Promise<ProfileState> {
  const userId = await requireSession();

  const first_name = formData.get("first_name")?.toString().trim() ?? "";
  const last_name = formData.get("last_name")?.toString().trim() ?? "";

  const ageRaw = formData.get("age")?.toString().trim() ?? "";
  let age: number | null = null;
  if (ageRaw) {
    const n = Number(ageRaw);
    if (!Number.isFinite(n) || n < 0 || n > 150) {
      return { error: "Please enter a valid age (0–150), or leave it blank." };
    }
    age = Math.trunc(n);
  }

  const region = formData.get("region")?.toString() ?? "";
  const gender = formData.get("gender")?.toString() ?? "";
  const fitzpatrick = formData.get("fitzpatrick")?.toString() ?? "";
  const foundation = formData.get("foundation")?.toString() ?? "";
  const conditions = formData
    .getAll("conditions")
    .map((v) => v.toString())
    .filter(Boolean)
    .join(",");
  const lifestyle = formData
    .getAll("lifestyle")
    .map((v) => v.toString())
    .filter(Boolean)
    .join(",");
  const skin_type = formData.get("skin_type")?.toString() ?? "";
  const concerns = formData
    .getAll("concerns")
    .map((v) => v.toString())
    .filter(Boolean)
    .join(",");
  const allergies = formData
    .getAll("allergies")
    .map((v) => v.toString())
    .filter(Boolean)
    .join(",");

  upsertProfile(userId, {
    first_name,
    last_name,
    age,
    region,
    gender,
    fitzpatrick,
    foundation,
    conditions,
    lifestyle,
    skin_type,
    concerns,
    allergies,
  });
  redirect("/scan");
}

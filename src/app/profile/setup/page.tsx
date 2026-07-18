import { requireSession } from "@/lib/session";
import { getProfile } from "@/lib/users";
import ProfileForm from "@/components/ProfileForm";
import { saveProfile } from "./actions";
import TopNav from "@/components/TopNav";

export default async function ProfileSetupPage() {
  const userId = await requireSession();
  const profile = getProfile(userId);

  // Hero eyebrow ("Profile · Updated 14 Jul 2026"). Formatted on the server in
  // UTC so the label can't drift between server render and client hydration.
  const updatedLabel = profile
    ? `Updated ${new Intl.DateTimeFormat("en-GB", {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "UTC",
      }).format(new Date(profile.updated_at))}`
    : "New dossier";

  return (
    <>
      <TopNav />
      <main id="main" className="w-full flex-1 bg-canvas font-swiss text-ink">
        <ProfileForm
          action={saveProfile}
          updatedLabel={updatedLabel}
          defaults={
            profile
              ? {
                  first_name: profile.first_name ?? "",
                  last_name: profile.last_name ?? "",
                  age: profile.age ?? null,
                  region: profile.region ?? "",
                  gender: profile.gender ?? "",
                  fitzpatrick: profile.fitzpatrick ?? "",
                  foundation: profile.foundation ?? "",
                  conditions: profile.conditions ?? "",
                  lifestyle: profile.lifestyle ?? "",
                  skin_type: profile.skin_type ?? "",
                  concerns: profile.concerns ?? "",
                  allergies: profile.allergies ?? "",
                }
              : undefined
          }
        />
      </main>
    </>
  );
}

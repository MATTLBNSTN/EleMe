import { requireSession } from "@/lib/session";
import { getProfile } from "@/lib/users";
import ProfileForm from "@/components/ProfileForm";
import { saveProfile } from "./actions";
import TopNav from "@/components/TopNav";

export default async function ProfileSetupPage() {
  const userId = await requireSession();
  const profile = getProfile(userId);

  return (
    <>
      <TopNav />
      <main
        id="main"
        className="flex-1 flex flex-col w-full max-w-container-max mx-auto px-md md:px-gutter pt-lg pb-[200px]"
      >
        <div className="mb-3xl text-center md:text-left">
          <h1 className="font-display-lg text-headline-lg-mobile md:text-display-lg text-on-surface">
            User Profile Setup
          </h1>
          <p className="font-body-lg text-body-lg text-on-surface-variant mt-sm max-w-[36rem] mx-auto md:mx-0">
            Complete your clinical profile for accurate dermatological analysis.
            Every field is optional — skip straight to scanning anytime.
          </p>
        </div>
        <ProfileForm
          action={saveProfile}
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

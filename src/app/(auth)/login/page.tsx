import Link from "next/link";
import AuthForm from "@/components/AuthForm";
import { login } from "./actions";

export default function LoginPage() {
  return (
    <main id="main" className="flex-1 flex flex-col items-center p-gutter w-full max-w-container-max mx-auto">
      <div className="w-full max-w-[24rem] flex flex-col items-center text-center my-auto py-2xl">
        <span className="material-symbols-outlined text-primary text-icon-xl icon-fill mb-sm" aria-hidden="true">
          clinical_notes
        </span>
        <h1 className="font-headline-lg text-headline-lg text-on-surface mb-xs">
          Welcome back
        </h1>
        <p className="font-body-md text-body-md text-on-surface-variant mb-xl">
          Log in to your ElementMe account.
        </p>
        <AuthForm
          action={login}
          submitLabel="Log In"
          fields={[
            { name: "email", label: "Email", type: "email", autoComplete: "email" },
            { name: "password", label: "Password", type: "password", autoComplete: "current-password" },
          ]}
          footer={
            <p className="font-body-sm text-body-sm text-on-surface-variant text-center mt-sm">
              Need an account?{" "}
              <Link href="/signup" className="text-primary hover:opacity-80">
                Sign up
              </Link>
            </p>
          }
        />
      </div>
    </main>
  );
}

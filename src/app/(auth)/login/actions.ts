"use server";

import { redirect } from "next/navigation";
import { verifyPassword } from "@/lib/password";
import { setSession } from "@/lib/session";
import { getUserByEmail, hasProfile } from "@/lib/users";
import type { AuthState } from "@/app/(auth)/signup/actions";

export async function login(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const email = formData.get("email")?.toString().trim();
  const password = formData.get("password")?.toString();

  if (!email || !password) {
    return { error: "Enter your email and password." };
  }

  const user = getUserByEmail(email);
  if (!user) {
    return { error: "No account found for that email." };
  }
  const ok = await verifyPassword(password, user.password_hash);
  if (!ok) {
    return { error: "Incorrect password." };
  }

  await setSession(user.id);
  redirect(hasProfile(user.id) ? "/scan" : "/profile/setup");
}

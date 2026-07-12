"use server";

import { redirect } from "next/navigation";
import { hashPassword } from "@/lib/password";
import { setSession } from "@/lib/session";
import { createUser, getUserByEmail } from "@/lib/users";

export type AuthState = { error?: string } | undefined;

export async function signup(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const email = formData.get("email")?.toString().trim();
  const password = formData.get("password")?.toString();

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { error: "Please enter a valid email address." };
  }
  if (!password || password.length < 8) {
    return { error: "Password must be at least 8 characters." };
  }

  if (getUserByEmail(email)) {
    return { error: "An account with that email already exists." };
  }

  const hash = await hashPassword(password);
  const id = createUser(email, hash);
  await setSession(id);
  redirect("/profile/setup");
}

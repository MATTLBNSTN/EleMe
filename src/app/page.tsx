import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";

/**
 * Root entry. Profile setup is presented once after signup (the signup
 * action redirects there directly), but it is entirely optional, so a
 * returning user — whether or not they filled it in — lands on /scan.
 */
export default async function Home() {
  const session = await getSession();
  if (!session) redirect("/login");
  redirect("/scan");
}

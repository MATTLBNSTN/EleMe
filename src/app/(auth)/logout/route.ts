import { redirect } from "next/navigation";
import { destroySession, getSession } from "@/lib/session";

export async function GET() {
  if (await getSession()) {
    await destroySession();
  }
  redirect("/login");
}

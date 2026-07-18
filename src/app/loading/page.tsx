import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { getLookup } from "@/lib/products";
import TopNav from "@/components/TopNav";
import LoadingAnimation from "@/components/LoadingAnimation";

export default async function LoadingPage({
  searchParams,
}: {
  searchParams: Promise<{ id?: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/login");

  const { id } = await searchParams;
  const lookupId = Number(id);
  if (!Number.isInteger(lookupId) || lookupId <= 0) redirect("/scan");

  const lookup = getLookup(lookupId);
  if (!lookup || lookup.user_id !== session.userId) redirect("/scan");

  // Already finished — skip the animation.
  if (lookup.status === "done" && lookup.product_id) {
    redirect(`/product/${lookup.product_id}`);
  }

  // TopNav replaces LoadingAnimation's old custom header (same shell as the
  // scan page); LoadingAnimation renders the <main id="main"> below it.
  return (
    <>
      <TopNav />
      <LoadingAnimation lookupId={lookupId} identifier={lookup.identifier} />
    </>
  );
}

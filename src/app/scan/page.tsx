import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import TopNav from "@/components/TopNav";
import ScanClient from "./ScanClient";

export default async function ScanPage() {
  const session = await getSession();
  if (!session) redirect("/login");

  return (
    <>
      <TopNav />
      <main id="main" className="flex-1 flex flex-col items-center p-gutter w-full max-w-container-max mx-auto text-center">
        <div className="w-full flex flex-col items-center my-auto py-2xl">
          <span className="material-symbols-outlined text-primary text-icon-xl icon-fill mb-sm" aria-hidden="true">
            barcode_scanner
          </span>
          <h1 className="font-headline-lg text-headline-lg text-on-surface mb-xs">
            Scan a product
          </h1>
          <p className="font-body-md text-body-md text-on-surface-variant mb-xl">
            Scan a barcode with your camera, or type a product name to look it up.
          </p>
          <ScanClient />
        </div>
      </main>
    </>
  );
}

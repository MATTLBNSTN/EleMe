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
      <main id="main" className="w-full flex-1 bg-canvas font-swiss text-ink">
        {/*
          Swiss Minimalism scan page (examples/design.md). Same editorial
          header grammar as the profile dossier: eyebrow with dash rule,
          extrabold tight-tracking title, muted lede — then a single narrow
          column for the scanner + manual lookup form.
        */}
        <div className="mx-auto flex w-full max-w-[24rem] flex-col px-6 pb-24 pt-12 lg:pt-16">
          <div className="mb-6 flex items-center gap-3 text-[12px] font-semibold uppercase tracking-[0.12em] text-ink-muted">
            <span aria-hidden="true" className="h-px w-8 bg-hairline" />
            ElementMe · Scan
          </div>
          <h1 className="text-[40px] font-extrabold leading-[1.05] tracking-[-0.03em] text-ink">
            Scan a product
          </h1>
          <p className="mb-10 mt-4 text-[15px] leading-[1.6] text-ink-muted">
            Scan a barcode with your camera, or type a product name to look it
            up.
          </p>
          <ScanClient />
        </div>
      </main>
    </>
  );
}

import type { ProductDocument } from "@/lib/product-v8";
import { formatMoney, formatStars } from "./format";
import BookmarkToggle from "./BookmarkToggle";

function Bottle({ brand, product, size }: { brand: string; product: string; size: string }) {
  return (
    <div className="w-[120px] h-[240px] relative">
      <div className="w-[50px] h-6 bg-ink mx-auto" />
      <div className="w-[64px] h-2 bg-ink-soft mx-auto" />
      <div className="w-[120px] h-[208px] bg-canvas border border-ink flex flex-col items-center justify-center p-4">
        <div className="text-center">
          <div className="text-sm font-black tracking-[0.12em] text-ink">{brand}</div>
          <div className="text-[9px] text-ink-muted my-1.5 uppercase tracking-[0.12em]">{product}</div>
          <div className="text-[11px] font-semibold text-ink">{size}</div>
        </div>
      </div>
    </div>
  );
}

export default function ProductSummaryPanel({ doc }: { doc: ProductDocument }) {
  const { pricing, rating } = doc;
  // Strip a leading brand word from the name for the bottle's product line
  // (e.g. "Lumenis Peptide Barrier Serum" → "Peptide Barrier Serum").
  const productShort = doc.name.replace(
    new RegExp(`^${doc.brand.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*`, "i"),
    "",
  ).trim() || doc.name;

  return (
    <section className="bg-canvas border border-hairline p-6">
      <div className="aspect-[3/4] bg-surface-1 border border-hairline flex items-center justify-center mb-4">
        {doc.packshotImage ? (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img src={doc.packshotImage} alt={doc.name} className="max-w-full" />
        ) : (
          <Bottle brand={doc.brand} product={productShort} size={doc.size} />
        )}
      </div>
      <p className="text-[11px] uppercase tracking-[0.12em] text-ink-muted -mt-2 mb-4">{doc.packshotCaption ?? "Pack shot"}</p>
      <h2 className="text-product-title text-ink mb-1">{doc.name}</h2>
      <p className="text-[13px] text-ink-muted mb-4">{doc.tagline}</p>
      <div className="flex items-center gap-2 mb-4">
        <span className="text-ink text-base tracking-[2px]">{formatStars(rating.score)}</span>
        <span className="text-[13px] text-ink-muted">
          {rating.score} · {rating.reviewCount.toLocaleString()} reviews
        </span>
      </div>
      <div className="flex gap-2 my-4">
        <button
          type="button"
          className="bg-accent text-white border-none px-8 h-12 text-[12px] font-semibold uppercase tracking-[0.12em] transition-colors duration-200 ease-out hover:bg-accent-deep rounded-none shrink-0 flex-1"
        >
          Add to routine
        </button>
        <BookmarkToggle />
      </div>
      <div className="flex items-baseline justify-between mt-6 pb-2 border-b border-hairline-light">
        <span className="text-sm font-bold text-ink">Retail · avg</span>
        <span className="text-xl font-extrabold tracking-[-0.03em] text-ink">{formatMoney(pricing.averageRetail)}</span>
      </div>
      <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink my-3">
        Best {pricing.bestRetailer} {formatMoney(pricing.bestPrice)}
      </div>
      <div className="border border-hairline">
        {pricing.retailers.map((r) => {
          const best = r.isBest === true;
          return (
            <div
              key={r.retailer}
              className={`flex justify-between px-3.5 py-3 text-[13px] border-b border-hairline-light last:border-b-0 ${
                best ? "bg-ink text-canvas font-bold" : ""
              }`}
            >
              <span>{r.retailer}</span>
              <span>{formatMoney(r.price)}</span>
            </div>
          );
        })}
      </div>
    </section>
  );
}

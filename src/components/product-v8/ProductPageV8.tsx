import type { ProductDocument, MatchScore, ProductRow, Recommendation } from "@/lib/product-v8";
import IngredientsPanel from "./IngredientsPanel";
import SocialIntelligencePanel from "./SocialIntelligencePanel";
import BenefitProfilePanel from "./BenefitProfilePanel";
import PersonasPanel from "./PersonasPanel";
import ProductSummaryPanel from "./ProductSummaryPanel";
import MatchScorePanel from "./MatchScorePanel";
import PersonalizedRecommendations from "./PersonalizedRecommendations";

interface Props {
  product: ProductRow;
  doc: ProductDocument;
  matchScore: MatchScore | null;
  /** Per-user recs from the background route's cache, if present on first paint. */
  personalizedRecs: Recommendation[] | null;
  /** Whether the logged-in user has a profile (enables the personalized fetch). */
  hasProfile: boolean;
}

export default function ProductPageV8({
  product: _product,
  doc,
  matchScore,
  personalizedRecs,
  hasProfile,
}: Props) {
  void _product;
  const productId = _product.id;
  return (
    <main id="main" className="font-swiss text-ink bg-canvas">
      {/* Page header (product title bar). No search box — deliberately removed. */}
      <header className="bg-canvas border-b border-hairline flex items-center gap-4 px-6 py-3 min-h-16">
        <span className="text-eyebrow text-ink whitespace-nowrap">SkinAnalyst · Product Intelligence</span>
        <span className="w-px h-5 bg-hairline shrink-0" />
        <span className="text-[15px] font-bold flex-1 whitespace-nowrap overflow-hidden text-ellipsis">{doc.name}</span>
        <button
          type="button"
          aria-label="Notifications"
          className="inline-flex items-center justify-center w-11 h-11 bg-canvas border border-hairline text-ink transition-colors duration-200 ease-out hover:bg-ink hover:text-canvas rounded-none shrink-0"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
            <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
            <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
          </svg>
        </button>
        <button
          type="button"
          className="bg-canvas text-ink border border-hairline px-8 h-12 text-[12px] font-semibold uppercase tracking-[0.12em] transition-colors duration-200 ease-out hover:bg-ink hover:text-canvas rounded-none shrink-0"
        >
          Save to routine
        </button>
      </header>

      <div className="flex items-center gap-2 px-6 py-3 bg-surface-1 border-b border-hairline flex-wrap">
        {doc.attributes.map((a) => (
          <span
            key={a.label}
            className="px-2.5 py-1.5 border border-hairline text-[11px] font-semibold uppercase tracking-[0.12em] bg-canvas text-ink"
          >
            {a.label}
          </span>
        ))}
        <span className="ml-auto text-[12px] text-ink-muted uppercase tracking-[0.08em]">SKU · {doc.sku}</span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[1fr_290px_1fr] gap-2 p-6 max-w-[1600px] mx-auto items-start">
        {/* Left panel */}
        <div className="flex flex-col gap-2">
          <IngredientsPanel ingredients={doc.ingredients} />
          <SocialIntelligencePanel si={doc.socialIntelligence} />
          <BenefitProfilePanel bp={doc.benefitProfile} />
          <PersonasPanel personas={doc.personas} />
        </div>

        {/* Middle panel — sticky on large screens, first on mobile */}
        <div className="lg:sticky lg:top-[90px] order-first lg:order-none">
          <ProductSummaryPanel doc={doc} />
        </div>

        {/* Right panel */}
        <div className="flex flex-col gap-2">
          <MatchScorePanel matchScore={matchScore} />
          <PersonalizedRecommendations
            productId={productId}
            neutralRecs={doc.recommendations}
            personalizedRecs={personalizedRecs}
            hasProfile={hasProfile}
          />
        </div>
      </div>
    </main>
  );
}

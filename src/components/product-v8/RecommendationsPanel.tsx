import type { Recommendation } from "@/lib/product-v8";
import { formatMoney } from "./format";
import { Card } from "./Card";

const TITLES: Record<string, string> = {
  alternative: "Alternative Recommendations",
  complementary: "Complementary Pairings",
  budget: "Budget Alternatives",
};

function RecoRow({
  name,
  priceLabel,
  badge,
  rationale,
}: {
  name: string;
  priceLabel: string;
  badge?: string;
  rationale: string;
}) {
  return (
    <div
      className="flex gap-4 py-4 border-b border-hairline-light last:border-b-0 cursor-pointer hover:bg-surface-1 transition-colors duration-200 ease-out items-start"
    >
      <div className="w-12 h-12 bg-surface-1 border border-hairline shrink-0" />
      <div className="flex-1">
        <div className="flex justify-between items-baseline">
          <span className="text-sm font-bold text-ink">{name}</span>
          <span className="text-[13px] text-ink-muted font-semibold whitespace-nowrap">{priceLabel}</span>
        </div>
        {badge && (
          <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink mt-1.5">{badge}</div>
        )}
        <p className="text-[12px] text-ink-muted leading-relaxed mt-1">{rationale}</p>
      </div>
    </div>
  );
}

export default function RecommendationsPanel({ recommendations }: { recommendations: Recommendation[] }) {
  return (
    <>
      {recommendations.map((rec) => {
        const title = TITLES[rec.type] ?? "Recommendations";
        return (
          <Card key={rec.type} title={title}>
            {rec.items.map((item, i) => {
              if (rec.type === "budget") {
                return (
                  <RecoRow
                    key={i}
                    name={item.name}
                    priceLabel={item.size ? `${formatMoney(item.price)} · ${item.size}` : formatMoney(item.price)}
                    badge={item.savingsPct != null ? `${item.savingsPct}% savings` : undefined}
                    rationale={item.rationale}
                  />
                );
              }
              if (rec.type === "complementary") {
                return (
                  <RecoRow
                    key={i}
                    name={item.name}
                    priceLabel={item.timing ?? ""}
                    rationale={item.rationale}
                  />
                );
              }
              return (
                <RecoRow
                  key={i}
                  name={item.name}
                  priceLabel={item.size ? `${formatMoney(item.price)} · ${item.size}` : formatMoney(item.price)}
                  badge={item.matchPercentage != null ? `${item.matchPercentage}% match` : undefined}
                  rationale={item.rationale}
                />
              );
            })}
          </Card>
        );
      })}
    </>
  );
}

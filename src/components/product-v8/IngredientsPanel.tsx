import type { Ingredient } from "@/lib/product-v8";
import { formatConcentration } from "./format";
import { Card } from "./Card";

/** INCI · Active Levels — expandable rows (positives/negatives) per ingredient. */
export default function IngredientsPanel({ ingredients }: { ingredients: Ingredient[] }) {
  return (
    <Card title="INCI · Active Levels" meta={`${ingredients.length} ingredients`}>
      {ingredients.map((ing, i) => (
        <details
          key={`${ing.id}-${i}`}
          open={i === 0}
          className="group border-b border-hairline-light last:border-b-0 hover:bg-surface-1 transition-colors duration-200 ease-out"
        >
          <summary className="swiss-trigger flex items-center gap-3 px-2 py-4 cursor-pointer list-none min-h-11 [&::-webkit-details-marker]:hidden">
            <span className="flex-1 text-sm font-semibold text-ink">{ing.inciName}</span>
            <span className="px-2 py-1 border border-hairline text-[11px] font-semibold uppercase tracking-[0.08em] bg-canvas text-ink whitespace-nowrap">
              {ing.level} · {ing.levelType}
            </span>
            <span className="text-[13px] text-ink-muted whitespace-nowrap font-mono">
              {formatConcentration(ing.concentration.value, ing.concentration.unit)}
            </span>
            {ing.chatter.label && (
              <span className="px-2 py-1 border border-hairline text-[10px] font-semibold uppercase tracking-[0.08em] bg-canvas text-ink whitespace-nowrap">
                {ing.chatter.label}
              </span>
            )}
            <svg
              className="transition-transform group-open:rotate-180 text-ink"
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
            >
              <polyline points="6 9 12 15 18 9" />
            </svg>
          </summary>
          <div className="px-4 py-4 mt-2 border-l-[3px] border-hairline bg-surface-1">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-0 border border-hairline">
              <div className="p-4 sm:border-r sm:border-hairline">
                <h4 className="text-[11px] font-semibold uppercase tracking-[0.12em] mb-2 text-ink">+ Positives</h4>
                <p className="text-[13px] leading-relaxed text-ink-soft">{ing.positives}</p>
              </div>
              <div className="p-4">
                <h4 className="text-[11px] font-semibold uppercase tracking-[0.12em] mb-2 text-ink">− Negatives</h4>
                <p className="text-[13px] leading-relaxed text-ink-soft">{ing.negatives}</p>
              </div>
            </div>
          </div>
        </details>
      ))}
    </Card>
  );
}
